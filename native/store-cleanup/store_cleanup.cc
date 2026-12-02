#include <napi.h>

#include <cerrno>
#include <cstdint>
#include <cstring>
#include <string>

#ifdef _WIN32
#include <windows.h>
#include <fileapi.h>
#include <winternl.h>
#else
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace {

struct Identity {
  uint64_t dev;
  uint64_t ino;
};

bool readIdentity(const Napi::Value& value, uint64_t* result) {
  if (!value.IsBigInt()) return false;
  bool lossless = false;
  *result = value.As<Napi::BigInt>().Uint64Value(&lossless);
  return lossless;
}

Napi::Value throwError(Napi::Env env, const char* code, const char* message) {
  Napi::Error error = Napi::Error::New(env, message);
  error.Set("code", Napi::String::New(env, code));
  error.ThrowAsJavaScriptException();
  return env.Null();
}

Napi::Error errorWithCode(Napi::Env env, const char* code,
                          const char* message) {
  Napi::Error error = Napi::Error::New(env, message);
  error.Set("code", Napi::String::New(env, code));
  return error;
}

#ifndef _WIN32
const char* errnoCode(int value) {
  switch (value) {
    case ENOENT:
      return "ENOENT";
    case EACCES:
      return "EACCES";
    case EEXIST:
      return "EEXIST";
    case EBUSY:
      return "EBUSY";
    case ELOOP:
      return "ELOOP";
    case ENOTDIR:
      return "ENOTDIR";
    case EPERM:
      return "EPERM";
    default:
      return "EIO";
  }
}

Napi::Value throwErrno(Napi::Env env, const char* operation) {
  return throwError(env, errnoCode(errno), operation);
}

bool statIdentity(const struct stat& info, Identity* result) {
  if (!S_ISDIR(info.st_mode)) return false;
  result->dev = static_cast<uint64_t>(info.st_dev);
  result->ino = static_cast<uint64_t>(info.st_ino);
  return true;
}

bool missingPathError(int value) {
  return value == ENOENT || value == ENOTDIR || value == ELOOP;
}
#else

std::wstring wide(const std::string& value) {
  if (value.empty()) return {};
  const int length = MultiByteToWideChar(
      CP_UTF8, MB_ERR_INVALID_CHARS, value.data(), static_cast<int>(value.size()),
      nullptr, 0);
  if (length <= 0) return {};
  std::wstring result(static_cast<size_t>(length), L'\0');
  if (MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, value.data(),
                          static_cast<int>(value.size()), result.data(),
                          length) != length)
    return {};
  return result;
}

const char* winCode(DWORD value) {
  switch (value) {
    case ERROR_FILE_NOT_FOUND:
    case ERROR_PATH_NOT_FOUND:
      return "ENOENT";
    case ERROR_ACCESS_DENIED:
      return "EACCES";
    case ERROR_FILE_EXISTS:
    case ERROR_ALREADY_EXISTS:
      return "EEXIST";
    case ERROR_BUSY:
      return "EBUSY";
    default:
      return "EIO";
  }
}

Napi::Value throwLastError(Napi::Env env, const char* operation) {
  return throwError(env, winCode(GetLastError()), operation);
}

bool fileIdentity(HANDLE handle, Identity* result) {
  BY_HANDLE_FILE_INFORMATION info{};
  if (!GetFileInformationByHandle(handle, &info)) return false;
  result->dev = static_cast<uint64_t>(info.dwVolumeSerialNumber);
  result->ino = (static_cast<uint64_t>(info.nFileIndexHigh) << 32) |
                static_cast<uint64_t>(info.nFileIndexLow);
  return true;
}

bool missingPathError(DWORD value) {
  return value == ERROR_FILE_NOT_FOUND || value == ERROR_PATH_NOT_FOUND ||
         value == ERROR_CANT_ACCESS_FILE || value == ERROR_CANT_RESOLVE_FILENAME;
}

bool isReparse(HANDLE handle) {
  FILE_ATTRIBUTE_TAG_INFO info{};
  return GetFileInformationByHandleEx(handle, FileAttributeTagInfo, &info,
                                      sizeof(info)) &&
         (info.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
}

using NtCreateFileFn = NTSTATUS(NTAPI*)(
    PHANDLE, ACCESS_MASK, POBJECT_ATTRIBUTES, PIO_STATUS_BLOCK, PLARGE_INTEGER,
    ULONG, ULONG, ULONG, ULONG, PVOID, ULONG);

NtCreateFileFn ntCreateFile() {
  static NtCreateFileFn function = reinterpret_cast<NtCreateFileFn>(
      GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtCreateFile"));
  return function;
}

DWORD ntError(NTSTATUS status) {
  using RtlNtStatusToDosErrorFn = ULONG(WINAPI*)(NTSTATUS);
  static auto function = reinterpret_cast<RtlNtStatusToDosErrorFn>(
      GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlNtStatusToDosError"));
  return function ? function(status) : ERROR_GEN_FAILURE;
}

#endif

class DirectoryHandle : public Napi::ObjectWrap<DirectoryHandle> {
 public:
  static Napi::Object Init(Napi::Env env, Napi::Object exports) {
    Napi::Function function = DefineClass(
        env, "StoreDirectoryHandle",
        {InstanceMethod("unlink", &DirectoryHandle::unlink),
         InstanceMethod("close", &DirectoryHandle::close)});
    constructor = Napi::Persistent(function);
    constructor.SuppressDestruct();
    return exports;
  }

  static Napi::Object NewInstance(Napi::Env env, const std::string& path,
                                  Identity expected) {
    return constructor.New({Napi::String::New(env, path),
                            Napi::BigInt::New(env, expected.dev),
                            Napi::BigInt::New(env, expected.ino)});
  }

  DirectoryHandle(const Napi::CallbackInfo& info)
      : Napi::ObjectWrap<DirectoryHandle>(info),
        path_(info[0].As<Napi::String>().Utf8Value()),
        expected_{0, 0},
        closed_(false)
#ifndef _WIN32
        , fd_(-1)
#else
        , handle_(INVALID_HANDLE_VALUE)
#endif
  {
    Napi::Env env = info.Env();
    if (info.Length() != 3 || !info[0].IsString() ||
        !readIdentity(info[1], &expected_.dev) ||
        !readIdentity(info[2], &expected_.ino)) {
      throw Napi::TypeError::New(env, "invalid store directory handle");
    }
#ifndef _WIN32
    fd_ = ::open(path_.c_str(), O_RDONLY | O_DIRECTORY | O_NOFOLLOW
#ifdef O_CLOEXEC
                     | O_CLOEXEC
#endif
                 );
    if (fd_ < 0) {
      const int error = errno;
      throw errorWithCode(env, errnoCode(error), "store directory open failed");
    }
    struct stat directoryInfo{};
    if (fstat(fd_, &directoryInfo) != 0) {
      const int error = errno;
      ::close(fd_);
      fd_ = -1;
      throw errorWithCode(env, errnoCode(error), "store directory stat failed");
    }
    if (!statIdentity(directoryInfo, &actual_) ||
        actual_.dev != expected_.dev || actual_.ino != expected_.ino) {
      ::close(fd_);
      fd_ = -1;
      throw errorWithCode(env, "ESTALE", "store directory identity changed");
    }
#else
    const std::wstring name = wide(path_);
    if (name.empty()) throw Napi::Error::New(env, "invalid store directory path");
    handle_ = CreateFileW(
        name.c_str(), FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr,
        OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
        nullptr);
    if (handle_ == INVALID_HANDLE_VALUE) {
      const DWORD error = GetLastError();
      throw errorWithCode(env, winCode(error), "store directory open failed");
    }
    if (isReparse(handle_)) {
      CloseHandle(handle_);
      handle_ = INVALID_HANDLE_VALUE;
      throw errorWithCode(env, "ESTALE", "store directory is a reparse point");
    }
    if (!fileIdentity(handle_, &actual_)) {
      const DWORD error = GetLastError();
      CloseHandle(handle_);
      handle_ = INVALID_HANDLE_VALUE;
      throw errorWithCode(env, winCode(error), "store directory stat failed");
    }
    if (actual_.dev != expected_.dev || actual_.ino != expected_.ino) {
      CloseHandle(handle_);
      handle_ = INVALID_HANDLE_VALUE;
      throw errorWithCode(env, "ESTALE", "store directory identity changed");
    }
#endif
  }

  ~DirectoryHandle() override { closeNative(); }

 private:
  static Napi::FunctionReference constructor;
  std::string path_;
  Identity expected_;
  Identity actual_{0, 0};
  bool closed_;
#ifndef _WIN32
  int fd_;
#else
  HANDLE handle_;
#endif

  void closeNative() {
    if (closed_) return;
    closed_ = true;
#ifndef _WIN32
    if (fd_ >= 0) {
      ::close(fd_);
      fd_ = -1;
    }
#else
    if (handle_ != INVALID_HANDLE_VALUE) {
      CloseHandle(handle_);
      handle_ = INVALID_HANDLE_VALUE;
    }
#endif
  }

  Napi::Value close(const Napi::CallbackInfo& info) {
    closeNative();
    return info.Env().Undefined();
  }

  Napi::Value unlink(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (closed_ || info.Length() != 3 || !info[0].IsString())
      return throwError(env, "EINVAL", "invalid store cleanup handle");
    const std::string name = info[0].As<Napi::String>().Utf8Value();
    if (name.empty() || name.find('/') != std::string::npos ||
        name.find('\\') != std::string::npos || name.find('\0') != std::string::npos)
      return throwError(env, "EINVAL", "invalid store cleanup name");
    Identity expectedFile{0, 0};
    if (!readIdentity(info[1], &expectedFile.dev) ||
        !readIdentity(info[2], &expectedFile.ino))
      return throwError(env, "EINVAL", "invalid store cleanup identity");

#ifndef _WIN32
    struct stat parent{};
    if (lstat(path_.c_str(), &parent) != 0) {
      const int error = errno;
      if (missingPathError(error)) return Napi::Boolean::New(env, false);
      return throwError(env, errnoCode(error), "store parent stat failed");
    }
    Identity currentParent{0, 0};
    if (!statIdentity(parent, &currentParent) ||
        currentParent.dev != actual_.dev || currentParent.ino != actual_.ino)
      return Napi::Boolean::New(env, false);
    struct stat leaf{};
    if (fstatat(fd_, name.c_str(), &leaf, AT_SYMLINK_NOFOLLOW) != 0) {
      const int error = errno;
      if (missingPathError(error)) return Napi::Boolean::New(env, false);
      return throwError(env, errnoCode(error), "store leaf stat failed");
    }
    if (S_ISLNK(leaf.st_mode) ||
        static_cast<uint64_t>(leaf.st_dev) != expectedFile.dev ||
        static_cast<uint64_t>(leaf.st_ino) != expectedFile.ino)
      return Napi::Boolean::New(env, false);
    if (unlinkat(fd_, name.c_str(), 0) != 0) return throwErrno(env, "store unlink failed");
    return Napi::Boolean::New(env, true);
#else
    const std::wstring parentName = wide(path_);
    HANDLE current = CreateFileW(
        parentName.c_str(), FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr,
        OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
        nullptr);
    if (current == INVALID_HANDLE_VALUE) {
      const DWORD error = GetLastError();
      if (missingPathError(error)) return Napi::Boolean::New(env, false);
      return throwError(env, winCode(error), "store parent stat failed");
    }
    Identity currentParent{0, 0};
    const bool parentOkay = !isReparse(current) && fileIdentity(current, &currentParent) &&
                            currentParent.dev == actual_.dev &&
                            currentParent.ino == actual_.ino;
    CloseHandle(current);
    if (!parentOkay) return Napi::Boolean::New(env, false);
    const std::wstring leafName = wide(name);
    if (leafName.empty()) return throwError(env, "EINVAL", "invalid store cleanup name");
    UNICODE_STRING objectName{};
    objectName.Buffer = const_cast<PWSTR>(leafName.c_str());
    objectName.Length = static_cast<USHORT>(leafName.size() * sizeof(wchar_t));
    objectName.MaximumLength = objectName.Length;
    OBJECT_ATTRIBUTES attributes{};
    InitializeObjectAttributes(&attributes, &objectName, OBJ_CASE_INSENSITIVE,
                               handle_, nullptr);
    IO_STATUS_BLOCK statusBlock{};
    HANDLE leaf = INVALID_HANDLE_VALUE;
    const auto create = ntCreateFile();
    if (!create) return throwError(env, "ENOTSUP", "store relative open unavailable");
    const NTSTATUS status = create(
        &leaf, DELETE | FILE_READ_ATTRIBUTES | SYNCHRONIZE, &attributes,
        &statusBlock, nullptr, FILE_ATTRIBUTE_NORMAL,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, FILE_OPEN,
        FILE_NON_DIRECTORY_FILE | FILE_OPEN_REPARSE_POINT |
            FILE_SYNCHRONOUS_IO_NONALERT,
        nullptr, 0);
    if (status < 0) {
      const DWORD error = ntError(status);
      if (missingPathError(error)) return Napi::Boolean::New(env, false);
      SetLastError(error);
      return throwLastError(env, "store relative open failed");
    }
    Identity currentFile{0, 0};
    if (isReparse(leaf) || !fileIdentity(leaf, &currentFile) ||
        currentFile.dev != expectedFile.dev || currentFile.ino != expectedFile.ino) {
      CloseHandle(leaf);
      return Napi::Boolean::New(env, false);
    }
    FILE_DISPOSITION_INFO disposition{TRUE};
    const bool deleted = SetFileInformationByHandle(
        leaf, FileDispositionInfo, &disposition, sizeof(disposition)) != FALSE;
    const DWORD error = GetLastError();
    CloseHandle(leaf);
    if (!deleted) {
      SetLastError(error);
      return throwLastError(env, "store unlink failed");
    }
    return Napi::Boolean::New(env, true);
#endif
  }
};

Napi::FunctionReference DirectoryHandle::constructor;

Napi::Value openDirectory(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() != 3 || !info[0].IsString())
    return throwError(env, "EINVAL", "invalid store directory request");
  Identity expected{0, 0};
  if (!readIdentity(info[1], &expected.dev) || !readIdentity(info[2], &expected.ino))
    return throwError(env, "EINVAL", "invalid store directory identity");
  try {
    return DirectoryHandle::NewInstance(env, info[0].As<Napi::String>().Utf8Value(), expected);
  } catch (const Napi::Error& error) {
    const Napi::Value code = error.Value().Get("code");
    if (code.IsString()) {
      const std::string value = code.As<Napi::String>().Utf8Value();
      if (value == "ESTALE" || value == "ENOENT" || value == "ENOTDIR" ||
          value == "ELOOP")
        return env.Null();
    }
    error.ThrowAsJavaScriptException();
    return env.Null();
  }
}

}  // namespace

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  DirectoryHandle::Init(env, exports);
  exports.Set("openDirectory", Napi::Function::New(env, openDirectory));
  return exports;
}

NODE_API_MODULE(store_cleanup, Init)
