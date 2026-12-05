#include <napi.h>

#include <cerrno>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <utility>
#include <vector>

#ifdef _WIN32
#include <windows.h>
#include <fileapi.h>
#include <winternl.h>
#else
#include <dirent.h>
#include <fcntl.h>
#include <stdio.h>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __linux__
#include <sys/syscall.h>
#endif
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

// Safe-write handles deliberately have no unlink or overwrite operation.
constexpr size_t kMaxFileBytes = 16 * 1024 * 1024;
constexpr size_t kMaxEntries = 4096;

bool sameIdentity(Identity left, Identity right) {
  return left.dev == right.dev && left.ino == right.ino;
}

Napi::Object identityValue(Napi::Env env, Identity identity) {
  Napi::Object result = Napi::Object::New(env);
  result.Set("dev", Napi::BigInt::New(env, identity.dev));
  result.Set("ino", Napi::BigInt::New(env, identity.ino));
  return result;
}

enum class Effect { None, Applied, Unknown };

void setEffect(Napi::Error& error, Effect effect) {
  error.Set("applied", Napi::Boolean::New(error.Env(), effect == Effect::Applied));
  error.Set("mayHaveApplied", Napi::Boolean::New(error.Env(), effect != Effect::None));
}

[[noreturn]] void safeError(Napi::Env env, const char* code,
                          const char* operation, Effect effect = Effect::None,
                          uint32_t nativeCode = 0) {
  Napi::Error error = errorWithCode(env, code, operation);
  error.Set("operation", Napi::String::New(env, operation));
  error.Set("nativeCode", Napi::Number::New(env, nativeCode));
  setEffect(error, effect);
  throw error;
}

[[noreturn]] void safeOsError(Napi::Env env, const char* operation,
                            uint32_t code, Effect effect = Effect::None) {
#ifdef _WIN32
  const char* name = winCode(code);
  if (code == ERROR_NOT_SUPPORTED || code == ERROR_INVALID_FUNCTION ||
      code == ERROR_CALL_NOT_IMPLEMENTED) name = "ENOTSUP";
  if (code == ERROR_NOT_SAME_DEVICE) name = "EXDEV";
  if (code == ERROR_DISK_FULL || code == ERROR_HANDLE_DISK_FULL) name = "ENOSPC";
  if (code == ERROR_SHARING_VIOLATION) name = "EBUSY";
#else
  const char* name = errnoCode(static_cast<int>(code));
  if (code == ENOSYS || code == ENOTSUP || code == EINVAL) name = "ENOTSUP";
  if (code == EXDEV) name = "EXDEV";
  if (code == ENOSPC) name = "ENOSPC";
  if (code == EDQUOT) name = "EDQUOT";
  if (code == EFBIG) name = "EFBIG";
#endif
  safeError(env, name, operation, effect, code);
}

std::string safeString(Napi::Env env, const Napi::Value& value,
                       const char* operation, size_t maximum = 32768) {
  if (!value.IsString()) safeError(env, "EINVAL", operation);
  size_t length = 0;
  if (napi_get_value_string_utf16(env, value, nullptr, 0, &length) != napi_ok || length > maximum)
    safeError(env, "EINVAL", operation);
  const auto text = value.As<Napi::String>().Utf16Value();
  for (size_t index = 0; index < text.size(); ++index) {
    const char16_t unit = text[index];
    if (unit == 0) safeError(env, "EINVAL", operation);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      if (++index == text.size() || text[index] < 0xdc00 || text[index] > 0xdfff)
        safeError(env, "EINVAL", operation);
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      safeError(env, "EINVAL", operation);
    }
  }
  return value.As<Napi::String>().Utf8Value();
}

std::string safeBasename(Napi::Env env, const Napi::Value& value,
                         const char* operation) {
  const std::string name = safeString(env, value, operation, 255);
  if (name.empty() || name.size() > 255 || name == "." || name == ".." ||
      name.back() == '.' || name.back() == ' ')
    safeError(env, "EINVAL", operation);
  for (const unsigned char character : name) {
    if (character < 32 || character == 127 ||
        std::strchr("/\\:<>\"|?*", character) != nullptr)
      safeError(env, "EINVAL", operation);
  }
  std::string stem = name.substr(0, name.find('.'));
  while (!stem.empty() && stem.back() == ' ') stem.pop_back();
  for (char& character : stem)
    if (character >= 'a' && character <= 'z') character -= 'a' - 'A';
  const bool port = stem.compare(0, 3, "COM") == 0 || stem.compare(0, 3, "LPT") == 0;
  if (stem == "CON" || stem == "PRN" || stem == "AUX" || stem == "NUL" ||
      stem == "CONIN$" || stem == "CONOUT$" || stem == "CLOCK$" ||
      (port && ((stem.size() == 4 && stem[3] >= '1' && stem[3] <= '9') ||
                stem.substr(3) == "\xc2\xb9" || stem.substr(3) == "\xc2\xb2" ||
                stem.substr(3) == "\xc2\xb3")))
    safeError(env, "EINVAL", operation);
  return name;
}

size_t safeLimit(Napi::Env env, const Napi::Value& value, size_t maximum,
                 const char* operation, size_t minimum = 0) {
  if (!value.IsNumber()) safeError(env, "EINVAL", operation);
  const double number = value.As<Napi::Number>().DoubleValue();
  if (!std::isfinite(number) || number < static_cast<double>(minimum) ||
      number > static_cast<double>(maximum) || std::floor(number) != number)
    safeError(env, "EINVAL", operation);
  return static_cast<size_t>(number);
}

class Resource {
 public:
#ifdef _WIN32
  using Value = HANDLE;
  Value value = INVALID_HANDLE_VALUE;
#else
  using Value = int;
  Value value = -1;
#endif
  Resource() = default;
  explicit Resource(Value input) : value(input) {}
  Resource(const Resource&) = delete;
  Resource& operator=(const Resource&) = delete;
  Resource(Resource&& other) noexcept { std::swap(value, other.value); }
  Resource& operator=(Resource&& other) noexcept {
    if (this != &other) { close(); std::swap(value, other.value); }
    return *this;
  }
  ~Resource() { close(); }
  bool valid() const {
#ifdef _WIN32
    return value != INVALID_HANDLE_VALUE && value != nullptr;
#else
    return value >= 0;
#endif
  }
  uint32_t close() {
    if (!valid()) return 0;
#ifdef _WIN32
    if (CloseHandle(value)) {
      value = INVALID_HANDLE_VALUE;
      return 0;
    }
    const DWORD error = GetLastError();
    if (error == ERROR_INVALID_HANDLE) value = INVALID_HANDLE_VALUE;
    return error;
#else
    const int fd = std::exchange(value, -1);
    // Never retry close: Linux/Darwin release the descriptor even on EINTR.
    return ::close(fd) == 0 ? 0 : static_cast<uint32_t>(errno);
#endif
  }
};

struct HandleInfo {
  Identity identity{0, 0};
  uint64_t size = 0;
  uint64_t modified = 0;
  uint64_t changed = 0;
};

HandleInfo inspectHandle(Napi::Env env, const Resource& resource, bool directory,
                          const char* operation) {
  if (!resource.valid()) safeError(env, "EBADF", operation);
  HandleInfo result;
#ifdef _WIN32
  BY_HANDLE_FILE_INFORMATION info{};
  FILE_ATTRIBUTE_TAG_INFO tag{};
  if (!GetFileInformationByHandle(resource.value, &info) ||
      !GetFileInformationByHandleEx(resource.value, FileAttributeTagInfo, &tag, sizeof(tag)))
    safeOsError(env, operation, GetLastError());
  if ((tag.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 ||
      ((tag.FileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) != directory ||
      GetFileType(resource.value) != FILE_TYPE_DISK)
    safeError(env, "ESTALE", operation);
  result.identity = {static_cast<uint64_t>(info.dwVolumeSerialNumber),
                     (static_cast<uint64_t>(info.nFileIndexHigh) << 32) | info.nFileIndexLow};
  result.size = (static_cast<uint64_t>(info.nFileSizeHigh) << 32) | info.nFileSizeLow;
  result.modified = (static_cast<uint64_t>(info.ftLastWriteTime.dwHighDateTime) << 32) |
                    info.ftLastWriteTime.dwLowDateTime;
#else
  struct stat info{};
  if (fstat(resource.value, &info) != 0) safeOsError(env, operation, errno);
  if (directory ? !S_ISDIR(info.st_mode) : !S_ISREG(info.st_mode))
    safeError(env, "ESTALE", operation);
  if (info.st_size < 0) safeError(env, "EFBIG", operation);
  result.identity = {static_cast<uint64_t>(info.st_dev), static_cast<uint64_t>(info.st_ino)};
  result.size = static_cast<uint64_t>(info.st_size);
#ifdef __APPLE__
  result.modified = static_cast<uint64_t>(info.st_mtimespec.tv_sec) * 1000000000ULL + info.st_mtimespec.tv_nsec;
  result.changed = static_cast<uint64_t>(info.st_ctimespec.tv_sec) * 1000000000ULL + info.st_ctimespec.tv_nsec;
#else
  result.modified = static_cast<uint64_t>(info.st_mtim.tv_sec) * 1000000000ULL + info.st_mtim.tv_nsec;
  result.changed = static_cast<uint64_t>(info.st_ctim.tv_sec) * 1000000000ULL + info.st_ctim.tv_nsec;
#endif
#endif
  if (result.identity.ino == 0) safeError(env, "ENOTSUP", operation);
  return result;
}

#ifdef _WIN32
using NtSetInformationFileFn = NTSTATUS(NTAPI*)(HANDLE, PIO_STATUS_BLOCK, PVOID, ULONG, ULONG);
using NtQueryDirectoryFileFn = NTSTATUS(NTAPI*)(HANDLE, HANDLE, PVOID, PVOID, PIO_STATUS_BLOCK,
                                               PVOID, ULONG, ULONG, BOOLEAN, PUNICODE_STRING, BOOLEAN);
using NtWriteFileFn = NTSTATUS(NTAPI*)(HANDLE, HANDLE, PVOID, PVOID, PIO_STATUS_BLOCK,
                                      PVOID, ULONG, PLARGE_INTEGER, PULONG);

template <typename Function>
Function ntFunction(Napi::Env env, const char* name, const char* operation) {
  const auto function = reinterpret_cast<Function>(GetProcAddress(GetModuleHandleW(L"ntdll.dll"), name));
  if (!function) safeError(env, "ENOTSUP", operation);
  return function;
}

Resource relativeOpen(Napi::Env env, const Resource& parent, const std::string& name,
                       bool directory, bool create, bool source, const char* operation) {
  const auto function = ntCreateFile();
  if (!function) safeError(env, "ENOTSUP", operation);
  const std::wstring text = wide(name);
  if (text.empty() || text.size() * sizeof(wchar_t) > 65534)
    safeError(env, "EINVAL", operation);
  UNICODE_STRING objectName{};
  objectName.Buffer = const_cast<PWSTR>(text.data());
  objectName.Length = static_cast<USHORT>(text.size() * sizeof(wchar_t));
  objectName.MaximumLength = objectName.Length;
  OBJECT_ATTRIBUTES attributes{};
  InitializeObjectAttributes(&attributes, &objectName, OBJ_CASE_INSENSITIVE, parent.value, nullptr);
  IO_STATUS_BLOCK statusBlock{};
  HANDLE handle = INVALID_HANDLE_VALUE;
  // Explicit rights including SYNCHRONIZE match the successful result-07 probe.
  const ACCESS_MASK access = FILE_READ_DATA | FILE_WRITE_DATA | FILE_READ_ATTRIBUTES |
      FILE_WRITE_ATTRIBUTES | SYNCHRONIZE | (directory ? FILE_APPEND_DATA : 0) |
      (source ? DELETE : 0);
  const NTSTATUS status = function(
      &handle, access,
      &attributes, &statusBlock, nullptr, directory ? FILE_ATTRIBUTE_DIRECTORY : FILE_ATTRIBUTE_NORMAL,
      FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, create ? FILE_CREATE : FILE_OPEN,
      (directory ? FILE_DIRECTORY_FILE : FILE_NON_DIRECTORY_FILE) |
          FILE_OPEN_REPARSE_POINT | FILE_SYNCHRONOUS_IO_NONALERT, nullptr, 0);
  Resource result(handle);
  if (status < 0) safeOsError(env, operation, ntError(status), create ? Effect::Unknown : Effect::None);
  if (!result.valid()) safeError(env, "EIO", operation, create ? Effect::Unknown : Effect::None);
  return result;
}
#else
constexpr int kOpenFlags = O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK;

Resource relativeOpen(Napi::Env env, const Resource& parent, const std::string& name,
                       bool directory, bool create, bool source, const char* operation) {
  (void)source;
  const int flags = directory ? O_RDONLY | O_DIRECTORY :
                    create ? O_RDWR | O_CREAT | O_EXCL | O_APPEND : O_RDONLY;
  Resource result(openat(parent.value, name.c_str(), flags | kOpenFlags, 0600));
  if (!result.valid()) safeOsError(env, operation, errno, create ? Effect::Unknown : Effect::None);
  return result;
}
#endif

struct RetainedDirectory {
  Resource resource;
  Identity identity{0, 0};
  std::shared_ptr<RetainedDirectory> parent;
  std::string name;
  size_t depth = 0;
  bool revoked = false;
};

void verifyDirectory(Napi::Env env, const std::shared_ptr<RetainedDirectory>& directory,
                      const char* operation) {
  if (!directory || directory->revoked || !directory->resource.valid()) safeError(env, "EBADF", operation);
  if (!sameIdentity(inspectHandle(env, directory->resource, true, operation).identity, directory->identity))
    safeError(env, "ESTALE", operation);
  if (!directory->parent) return;
  verifyDirectory(env, directory->parent, operation);
#ifdef _WIN32
  Resource current = relativeOpen(env, directory->parent->resource, directory->name, true, false, false, operation);
  const Identity identity = inspectHandle(env, current, true, operation).identity;
#else
  struct stat info{};
  if (fstatat(directory->parent->resource.value, directory->name.c_str(), &info, AT_SYMLINK_NOFOLLOW) != 0)
    safeOsError(env, operation, errno);
  if (!S_ISDIR(info.st_mode)) safeError(env, "ESTALE", operation);
  const Identity identity{static_cast<uint64_t>(info.st_dev), static_cast<uint64_t>(info.st_ino)};
#endif
  if (!sameIdentity(identity, directory->identity)) safeError(env, "ESTALE", operation);
}

struct RetainedFile {
  Resource resource;
  Identity identity{0, 0};
  std::shared_ptr<RetainedDirectory> parent;
  bool owned = false;
  bool writeStarted = false;
  bool poisoned = false;
  bool closed = false;
};

struct SafeSeed {
  std::shared_ptr<RetainedDirectory> directory;
  std::unique_ptr<RetainedFile> file;
};

struct SafeModuleData { Napi::FunctionReference constructor; };
const napi_type_tag kSafeHandleTag{0x71b48a9839a3481bULL, 0x8a4e56916ad9b26cULL};

class SafeHandle : public Napi::ObjectWrap<SafeHandle> {
 public:
  static void Init(Napi::Env env) {
    auto data = std::make_unique<SafeModuleData>();
    // Member accessor dispatch unwraps before the receiver can be validated.
    const napi_property_descriptor identityAccessor =
        Napi::PropertyDescriptor::Accessor<&SafeHandle::identity>("identity");
    data->constructor = Napi::Persistent(DefineClass(env, "SafeStoreHandle", {
        identityAccessor,
        InstanceMethod("openChild", &SafeHandle::openChild),
        InstanceMethod("createChild", &SafeHandle::createChild),
        InstanceMethod("createExclusive", &SafeHandle::createExclusive),
        InstanceMethod("readNoFollow", &SafeHandle::readNoFollow),
        InstanceMethod("moveNoReplace", &SafeHandle::moveNoReplace),
        InstanceMethod("entries", &SafeHandle::entries),
        InstanceMethod("syncNamespace", &SafeHandle::syncNamespace),
        InstanceMethod("read", &SafeHandle::read),
        InstanceMethod("writeAll", &SafeHandle::writeAll),
        InstanceMethod("append", &SafeHandle::append),
        InstanceMethod("sync", &SafeHandle::sync),
        InstanceMethod("close", &SafeHandle::close)}));
    env.SetInstanceData(data.get());
    data.release();
  }

  static Napi::Object New(Napi::Env env, SafeSeed seed) {
    return env.GetInstanceData<SafeModuleData>()->constructor.New({Napi::External<SafeSeed>::New(env, &seed)});
  }

  explicit SafeHandle(const Napi::CallbackInfo& info) : Napi::ObjectWrap<SafeHandle>(info) {
    if (info.Length() != 1 || !info[0].IsExternal()) safeError(info.Env(), "EINVAL", "construct");
    info.This().As<Napi::Object>().TypeTag(&kSafeHandleTag);
    SafeSeed* seed = info[0].As<Napi::External<SafeSeed>>().Data();
    directory_ = std::move(seed->directory);
    file_ = std::move(seed->file);
  }

 private:
  std::shared_ptr<RetainedDirectory> directory_;
  std::unique_ptr<RetainedFile> file_;

  std::shared_ptr<RetainedDirectory> directory(Napi::Env env, const char* operation) {
    verifyDirectory(env, directory_, operation);
    return directory_;
  }

  HandleInfo fileInfo(Napi::Env env, const char* operation) {
    if (!file_ || file_->closed) safeError(env, "EBADF", operation);
    verifyDirectory(env, file_->parent, operation);
    const HandleInfo current = inspectHandle(env, file_->resource, false, operation);
    if (!sameIdentity(current.identity, file_->identity)) safeError(env, "ESTALE", operation);
    return current;
  }

  static Napi::Value identity(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    const Napi::Value receiver = info.This();
    bool tagged = false;
    if (!receiver.IsObject() ||
        napi_check_object_type_tag(env, receiver, &kSafeHandleTag, &tagged) != napi_ok || !tagged)
      safeError(env, "EINVAL", "identity");
    const SafeHandle* handle = SafeHandle::Unwrap(receiver.As<Napi::Object>());
    if (!handle) safeError(env, "EINVAL", "identity");
    return identityValue(env, handle->directory_ ? handle->directory_->identity : handle->file_->identity);
  }

  Napi::Value child(const Napi::CallbackInfo& info, bool create) {
    const char* operation = create ? "createChild" : "openChild";
    Napi::Env env = info.Env();
    if (info.Length() != (create ? 1u : 3u)) safeError(env, "EINVAL", operation);
    const std::string name = safeBasename(env, info[0], operation);
    Identity expected{0, 0};
    if (!create && (!readIdentity(info[1], &expected.dev) || !readIdentity(info[2], &expected.ino)))
      safeError(env, "EINVAL", operation);
    const auto parent = directory(env, operation);
    if (parent->depth >= 64) safeError(env, "ELOOP", operation);
    auto result = std::make_shared<RetainedDirectory>();
    result->parent = parent;
    result->name = name;
    result->depth = parent->depth + 1;
    bool applied = false;
    try {
#ifndef _WIN32
      if (create) {
        if (mkdirat(parent->resource.value, name.c_str(), 0700) != 0)
          safeOsError(env, operation, errno, Effect::Unknown);
        applied = true;
      }
      result->resource = relativeOpen(env, parent->resource, name, true, false, false, operation);
#else
      result->resource = relativeOpen(env, parent->resource, name, true, create, false, operation);
      applied = create;
#endif
      result->identity = inspectHandle(env, result->resource, true, operation).identity;
      if ((!create && !sameIdentity(result->identity, expected)) || result->identity.dev != parent->identity.dev)
        safeError(env, "ESTALE", operation);
      verifyDirectory(env, result, operation);
      return New(env, {result, nullptr});
    } catch (Napi::Error& error) {
      if (applied) setEffect(error, Effect::Applied);
      throw;
    }
  }

  Napi::Value openChild(const Napi::CallbackInfo& info) { return child(info, false); }
  Napi::Value createChild(const Napi::CallbackInfo& info) { return child(info, true); }

  Napi::Value createExclusive(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    const char* operation = "createExclusive";
    if (info.Length() != 1) safeError(env, "EINVAL", operation);
    const std::string name = safeBasename(env, info[0], operation);
    const auto parent = directory(env, operation);
    auto result = std::make_unique<RetainedFile>();
    result->parent = parent;
    result->owned = true;
    result->resource = relativeOpen(env, parent->resource, name, false, true, false, operation);
    try {
      result->identity = inspectHandle(env, result->resource, false, operation).identity;
      verifyDirectory(env, parent, operation);
      return New(env, {nullptr, std::move(result)});
    } catch (Napi::Error& error) {
      setEffect(error, Effect::Applied);
      throw;
    }
  }

  Napi::Object readSnapshot(Napi::Env env, size_t limit) {
    const HandleInfo before = fileInfo(env, "read");
    if (before.size > limit) safeError(env, "EFBIG", "read");
    std::vector<uint8_t> bytes(static_cast<size_t>(before.size) + 1);
    size_t total = 0;
#ifdef _WIN32
    LARGE_INTEGER zero{};
    if (!SetFilePointerEx(file_->resource.value, zero, nullptr, FILE_BEGIN)) safeOsError(env, "read", GetLastError());
#endif
    while (total < bytes.size()) {
#ifdef _WIN32
      DWORD count = 0;
      if (!ReadFile(file_->resource.value, bytes.data() + total, static_cast<DWORD>(bytes.size() - total), &count, nullptr)) {
        const DWORD error = GetLastError();
        if (error == ERROR_HANDLE_EOF) break;
        safeOsError(env, "read", error);
      }
#else
      const ssize_t count = pread(file_->resource.value, bytes.data() + total, bytes.size() - total, static_cast<off_t>(total));
      if (count < 0) {
        if (errno == EINTR) continue;
        safeOsError(env, "read", errno);
      }
#endif
      if (count == 0) break;
      total += static_cast<size_t>(count);
    }
    const HandleInfo after = fileInfo(env, "read");
    if (total > limit || after.size > limit) safeError(env, "EFBIG", "read");
    if (before.size != after.size || after.size != total || before.modified != after.modified || before.changed != after.changed)
      safeError(env, "ESTALE", "read");
    Napi::Object result = Napi::Object::New(env);
    result.Set("identity", identityValue(env, after.identity));
    result.Set("bytes", Napi::Buffer<uint8_t>::Copy(env, bytes.data(), total));
    return result;
  }

  Napi::Value read(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() != 1) safeError(env, "EINVAL", "read");
    return readSnapshot(env, safeLimit(env, info[0], kMaxFileBytes, "read"));
  }

  Napi::Value readNoFollow(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() != 2) safeError(env, "EINVAL", "readNoFollow");
    const std::string name = safeBasename(env, info[0], "readNoFollow");
    const size_t limit = safeLimit(env, info[1], kMaxFileBytes, "readNoFollow");
    const auto parent = directory(env, "readNoFollow");
    auto file = std::make_unique<RetainedFile>();
    file->parent = parent;
    file->resource = relativeOpen(env, parent->resource, name, false, false, false, "readNoFollow");
    file->identity = inspectHandle(env, file->resource, false, "readNoFollow").identity;
    Napi::Object handle = New(env, {nullptr, std::move(file)});
    try {
      Napi::Object result = SafeHandle::Unwrap(handle)->readSnapshot(env, limit);
      verifyDirectory(env, parent, "readNoFollow");
      result.Set("file", handle);
      return result;
    } catch (...) {
      SafeHandle::Unwrap(handle)->file_->resource.close();
      throw;
    }
  }

  Napi::Value write(const Napi::CallbackInfo& info, bool append) {
    Napi::Env env = info.Env();
    const char* operation = append ? "append" : "writeAll";
    if (info.Length() != 1 || !info[0].IsBuffer()) safeError(env, "EINVAL", operation);
    const auto bytes = info[0].As<Napi::Buffer<uint8_t>>();
    const HandleInfo before = fileInfo(env, operation);
    if (!file_->owned || file_->poisoned || (!append && (file_->writeStarted || before.size != 0)))
      safeError(env, "EPERM", operation);
    if (before.size > kMaxFileBytes || bytes.Length() > kMaxFileBytes - before.size)
      safeError(env, "EFBIG", operation);
#ifdef _WIN32
    const auto function = ntFunction<NtWriteFileFn>(env, "NtWriteFile", operation);
#endif
    file_->writeStarted = true;
    size_t total = 0;
    try {
      while (total < bytes.Length()) {
#ifdef _WIN32
        LARGE_INTEGER end{};
        end.QuadPart = -1;  // FILE_WRITE_TO_END_OF_FILE, including every short write.
        IO_STATUS_BLOCK statusBlock{};
        const NTSTATUS status = function(file_->resource.value, nullptr, nullptr, nullptr, &statusBlock,
            bytes.Data() + total, static_cast<ULONG>(bytes.Length() - total), &end, nullptr);
        if (status < 0) safeOsError(env, operation, ntError(status), Effect::Unknown);
        const size_t count = static_cast<size_t>(statusBlock.Information);
#else
        const ssize_t count = ::write(file_->resource.value, bytes.Data() + total, bytes.Length() - total);
        if (count < 0) {
          if (errno == EINTR) continue;
          safeOsError(env, operation, errno, Effect::Unknown);
        }
#endif
        if (count == 0 || static_cast<size_t>(count) > bytes.Length() - total)
          safeError(env, "EIO", operation, Effect::Unknown);
        total += static_cast<size_t>(count);
      }
      if (fileInfo(env, operation).size != before.size + bytes.Length())
        safeError(env, "ESTALE", operation, Effect::Unknown);
    } catch (Napi::Error& error) {
      file_->poisoned = true;
      setEffect(error, total == bytes.Length() ? Effect::Applied : Effect::Unknown);
      error.Set("bytesWritten", Napi::Number::New(env, total));
      throw;
    }
    return env.Undefined();
  }

  Napi::Value writeAll(const Napi::CallbackInfo& info) { return write(info, false); }
  Napi::Value append(const Napi::CallbackInfo& info) { return write(info, true); }

  Napi::Value moveNoReplace(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    const char* operation = "moveNoReplace";
    if (info.Length() != 3 || !info[1].IsObject() ||
        !info[1].As<Napi::Object>().CheckTypeTag(&kSafeHandleTag))
      safeError(env, "EINVAL", operation);
    const std::string from = safeBasename(env, info[0], operation);
    const std::string to = safeBasename(env, info[2], operation);
    const auto source = directory(env, operation);
    const auto target = SafeHandle::Unwrap(info[1].As<Napi::Object>())->directory(env, operation);
    if (source->identity.dev != target->identity.dev) safeError(env, "EXDEV", operation);
    if (sameIdentity(source->identity, target->identity) && from == to) safeError(env, "EINVAL", operation);
#ifdef _WIN32
    const auto function = ntFunction<NtSetInformationFileFn>(env, "NtSetInformationFile", operation);
#elif defined(__linux__) && !defined(SYS_renameat2)
    safeError(env, "ENOTSUP", operation);
#elif !defined(__linux__) && !defined(__APPLE__)
    safeError(env, "ENOTSUP", operation);
#endif
    Resource original = relativeOpen(env, source->resource, from, false, false, true, operation);
    const Identity originalIdentity = inspectHandle(env, original, false, operation).identity;
    bool applied = false;
    try {
#ifdef _WIN32
    const std::wstring name = wide(to);
    struct RenameInformation { BOOLEAN replace; HANDLE root; ULONG length; WCHAR name[1]; };
    const size_t size = sizeof(RenameInformation) + name.size() * sizeof(wchar_t);
    std::vector<uint8_t> storage(size, 0);
    auto* rename = reinterpret_cast<RenameInformation*>(storage.data());
    rename->replace = FALSE;
    rename->root = target->resource.value;
    rename->length = static_cast<ULONG>(name.size() * sizeof(wchar_t));
    std::memcpy(rename->name, name.data(), rename->length);
    IO_STATUS_BLOCK statusBlock{};
    const NTSTATUS status = function(original.value, &statusBlock, rename, static_cast<ULONG>(size), 10);
    if (status < 0) safeOsError(env, operation, ntError(status), Effect::Unknown);
#elif defined(__linux__) && defined(SYS_renameat2)
    if (syscall(SYS_renameat2, source->resource.value, from.c_str(), target->resource.value, to.c_str(), 1 /* RENAME_NOREPLACE */) != 0)
      safeOsError(env, operation, errno, Effect::Unknown);
#elif defined(__APPLE__) && defined(RENAME_EXCL)
    if (renameatx_np(source->resource.value, from.c_str(), target->resource.value, to.c_str(), RENAME_EXCL) != 0)
      safeOsError(env, operation, errno, Effect::Unknown);
#else
    safeError(env, "ENOTSUP", operation);
#endif
      applied = true;
      verifyDirectory(env, source, operation);
      verifyDirectory(env, target, operation);
      Resource moved = relativeOpen(env, target->resource, to, false, false, false, operation);
      const Identity movedIdentity = inspectHandle(env, moved, false, operation).identity;
      if (!sameIdentity(movedIdentity, originalIdentity) ||
          !sameIdentity(inspectHandle(env, original, false, operation).identity, originalIdentity))
        safeError(env, "ESTALE", operation);
      return identityValue(env, movedIdentity);
    } catch (Napi::Error& error) {
      if (applied) setEffect(error, Effect::Applied);
      error.Set("sourceIdentity", identityValue(env, originalIdentity));
      throw;
    }
  }

  Napi::Value entries(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    const char* operation = "entries";
    if (info.Length() != 1) safeError(env, "EINVAL", operation);
    const size_t limit = safeLimit(env, info[0], kMaxEntries, operation, 1);
    const auto parent = directory(env, operation);
    std::vector<std::string> names;
#ifdef _WIN32
    const auto function = ntFunction<NtQueryDirectoryFileFn>(env, "NtQueryDirectoryFile", operation);
    bool restart = true;
    for (size_t scanned = 0; ; ++scanned) {
      if (scanned > limit + 2) safeError(env, "E2BIG", operation);
      alignas(8) uint8_t storage[4096]{};
      IO_STATUS_BLOCK statusBlock{};
      const NTSTATUS status = function(parent->resource.value, nullptr, nullptr, nullptr, &statusBlock,
          storage, sizeof(storage), 12 /* FileNamesInformation */, TRUE, nullptr, restart ? TRUE : FALSE);
      restart = false;
      if (status == static_cast<NTSTATUS>(0x80000006UL)) break;  // STATUS_NO_MORE_FILES
      if (status < 0) safeOsError(env, operation, ntError(status));
      struct NameInformation { ULONG next; ULONG index; ULONG length; WCHAR name[1]; };
      const auto* entry = reinterpret_cast<const NameInformation*>(storage);
      if (statusBlock.Information < offsetof(NameInformation, name) || statusBlock.Information > sizeof(storage) ||
          entry->next != 0 || entry->length % sizeof(wchar_t) != 0 ||
          entry->length > statusBlock.Information - offsetof(NameInformation, name))
        safeError(env, "EIO", operation);
      const std::wstring text(entry->name, entry->length / sizeof(wchar_t));
      if (text == L"." || text == L"..") continue;
      const int length = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, text.data(), static_cast<int>(text.size()), nullptr, 0, nullptr, nullptr);
      if (length <= 0 || length > 1020) safeError(env, "EINVAL", operation);
      std::string name(static_cast<size_t>(length), '\0');
      if (WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, text.data(), static_cast<int>(text.size()), name.data(), length, nullptr, nullptr) != length)
        safeOsError(env, operation, GetLastError());
      names.push_back(std::move(name));
      if (names.size() > limit) safeError(env, "E2BIG", operation);
    }
#else
    Resource descriptor = relativeOpen(env, parent->resource, ".", true, false, false, operation);
    DIR* raw = fdopendir(descriptor.value);
    if (!raw) safeOsError(env, operation, errno);
    descriptor.value = -1;
    const std::unique_ptr<DIR, int(*)(DIR*)> stream(raw, closedir);
    size_t scanned = 0;
    for (;;) {
      errno = 0;
      const dirent* entry = readdir(stream.get());
      if (!entry) {
        if (errno != 0) safeOsError(env, operation, errno);
        break;
      }
      if (++scanned > limit + 3) safeError(env, "E2BIG", operation);
      const std::string name(entry->d_name);
      if (name == "." || name == "..") continue;
      if (name.size() > 255 || Napi::String::New(env, name).Utf8Value() != name)
        safeError(env, "EINVAL", operation);
      names.push_back(name);
      if (names.size() > limit) safeError(env, "E2BIG", operation);
    }
#endif
    verifyDirectory(env, parent, operation);
    Napi::Array result = Napi::Array::New(env, names.size());
    for (size_t index = 0; index < names.size(); ++index) result.Set(static_cast<uint32_t>(index), names[index]);
    return result;
  }

  Napi::Value barrier(const Napi::CallbackInfo& info, bool directoryBarrier) {
    Napi::Env env = info.Env();
    const char* operation = directoryBarrier ? "syncNamespace" : "sync";
    if (info.Length() != 0) safeError(env, "EINVAL", operation);
    const Resource* resource;
    if (directoryBarrier) resource = &directory(env, operation)->resource;
    else { fileInfo(env, operation); resource = &file_->resource; }
#ifdef _WIN32
    if (!FlushFileBuffers(resource->value)) safeOsError(env, operation, GetLastError(), Effect::Unknown);
#else
    if (fsync(resource->value) != 0) safeOsError(env, operation, errno, Effect::Unknown);
#ifdef __APPLE__
    if (!directoryBarrier) {
#ifdef F_FULLFSYNC
      if (fcntl(resource->value, F_FULLFSYNC) != 0) safeOsError(env, operation, errno, Effect::Unknown);
#else
      safeError(env, "ENOTSUP", operation, Effect::Unknown);
#endif
    }
#endif
#endif
    try {
      if (directoryBarrier) verifyDirectory(env, directory_, operation);
      else fileInfo(env, operation);
    } catch (Napi::Error& error) { setEffect(error, Effect::Applied); throw; }
    return env.Undefined();
  }

  Napi::Value sync(const Napi::CallbackInfo& info) { return barrier(info, false); }
  Napi::Value syncNamespace(const Napi::CallbackInfo& info) { return barrier(info, true); }

  Napi::Value close(const Napi::CallbackInfo& info) {
    if (info.Length() != 0) safeError(info.Env(), "EINVAL", "close");
    if (directory_) directory_->revoked = true;
    else file_->closed = true;
    const uint32_t error = directory_ ? directory_->resource.close() : file_->resource.close();
    if (error != 0) safeOsError(info.Env(), "close", error, Effect::Unknown);
    return info.Env().Undefined();
  }
};

Napi::Value openSafeDirectory(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  const char* operation = "openSafeDirectory";
  if (info.Length() != 3) safeError(env, "EINVAL", operation);
  const std::string path = safeString(env, info[0], operation);
  Identity expected{0, 0};
  if (path.empty() || path.size() > 32768 ||
      !readIdentity(info[1], &expected.dev) || !readIdentity(info[2], &expected.ino))
    safeError(env, "EINVAL", operation);
  auto result = std::make_shared<RetainedDirectory>();
#ifdef _WIN32
  const std::wstring text = wide(path);
  if (text.size() < 3 || !((text[1] == L':' && (text[2] == L'\\' || text[2] == L'/')) ||
      (text[0] == L'\\' && text[1] == L'\\' && text[2] != L'.' && text[2] != L'?')))
    safeError(env, "EINVAL", operation);
  result->resource = Resource(CreateFileW(text.c_str(), GENERIC_READ | GENERIC_WRITE | SYNCHRONIZE,
      FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING,
      FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  if (!result->resource.valid()) safeOsError(env, operation, GetLastError());
#else
  if (path.front() != '/' || (path.size() > 1 && path.back() == '/'))
    safeError(env, "EINVAL", operation);
  result->resource = Resource(::open(path.c_str(), O_RDONLY | O_DIRECTORY | kOpenFlags));
  if (!result->resource.valid()) safeOsError(env, operation, errno);
#endif
  result->identity = inspectHandle(env, result->resource, true, operation).identity;
  if (!sameIdentity(result->identity, expected)) safeError(env, "ESTALE", operation);
#ifdef _WIN32
  // The existing dev/ino contract cannot represent ReFS's 128-bit file IDs.
  wchar_t filesystem[32]{};
  if (!GetVolumeInformationByHandleW(result->resource.value, nullptr, 0, nullptr,
                                     nullptr, nullptr, filesystem, 32))
    safeOsError(env, operation, GetLastError());
  if (lstrcmpiW(filesystem, L"NTFS") != 0) safeError(env, "ENOTSUP", operation);
#endif
  return SafeHandle::New(env, {result, nullptr});
}

}  // namespace

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  DirectoryHandle::Init(env, exports);
  SafeHandle::Init(env);
  exports.Set("openDirectory", Napi::Function::New(env, openDirectory));
  exports.Set("openSafeDirectory", Napi::Function::New(env, openSafeDirectory));
  return exports;
}

NODE_API_MODULE(store_cleanup, Init)
