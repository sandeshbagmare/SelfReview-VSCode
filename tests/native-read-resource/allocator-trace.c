#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <execinfo.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

#if !defined(__linux__) || !defined(__GLIBC__)
#error "This test interposer requires Linux glibc"
#endif

extern void *__libc_malloc(size_t size);

static __thread int tracing __attribute__((tls_model("initial-exec")));
static int trace_fd = -1;
static char module_path[PATH_MAX];
static const char *phase;
static volatile unsigned char *active;

static void fatal(void) __attribute__((noreturn));
static void fatal(void) {
  static const char message[] = "SETUP: native allocation tracer failed\n";
  size_t sent = 0;
  while (sent < sizeof(message) - 1) {
    const ssize_t count = write(STDERR_FILENO, message + sent,
        sizeof(message) - 1 - sent);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) break;
    sent += (size_t)count;
  }
  _exit(86);
}

static void emit(const char *key, size_t value) {
  char line[160];
  const int length = snprintf(line, sizeof(line),
      "{\"phase\":\"%s\",\"%s\":%zu}\n", phase, key, value);
  if (length <= 0 || (size_t)length >= sizeof(line)) fatal();
  size_t sent = 0;
  while (sent < (size_t)length) {
    const ssize_t count = write(trace_fd, line + sent, (size_t)length - sent);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) fatal();
    sent += (size_t)count;
  }
}

__attribute__((constructor)) static void start_trace(void) {
  tracing = 1;
  const char *requested_phase = getenv("SELFREVIEW_RESOURCE_PHASE");
  const char *output = getenv("SELFREVIEW_RESOURCE_TRACE");
  const char *module = getenv("SELFREVIEW_RESOURCE_MODULE");
  const char *scope = getenv("SELFREVIEW_RESOURCE_SCOPE");
  if (!requested_phase || !output || !module || !scope || scope[0] != '/' || output[0] != '/' ||
      module[0] != '/' || strlen(module) >= sizeof(module_path)) fatal();
  if (strcmp(requested_phase, "positive") == 0) phase = "positive";
  else if (strcmp(requested_phase, "tiny") == 0) phase = "tiny";
  else fatal();
  memcpy(module_path, module, strlen(module) + 1);
  trace_fd = open(output, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0600);
  if (trace_fd < 0) fatal();
  const int scope_fd = open(scope, O_RDONLY | O_CLOEXEC);
  struct stat scope_info;
  if (scope_fd < 0 || fstat(scope_fd, &scope_info) != 0 ||
      !S_ISREG(scope_info.st_mode) || scope_info.st_size != 1) fatal();
  void *mapped = mmap(NULL, 1, PROT_READ, MAP_SHARED, scope_fd, 0);
  if (mapped == MAP_FAILED || close(scope_fd) != 0) fatal();
  active = mapped;
  if (*active != 0) fatal();
  /* Resolve the unwinder before observing the addon, without tracing recursion. */
  void *warmup[8];
  if (backtrace(warmup, 8) <= 0) fatal();
  emit("ready", 1);
  tracing = 0;
}

void *malloc(size_t size) {
  void *result = __libc_malloc(size);
  const int saved_errno = errno;
  if (result && !tracing && trace_fd >= 0 && active && *active == 1) {
    tracing = 1;
    void *frames[96];
    const int count = backtrace(frames, 96);
    if (count <= 0 || count == 96) fatal();
    for (int index = 1; index < count; ++index) {
      Dl_info info;
      if (dladdr(frames[index], &info) && info.dli_fname &&
          strcmp(info.dli_fname, module_path) == 0) {
        emit("bytes", size);
        break;
      }
    }
    tracing = 0;
  }
  errno = saved_errno;
  return result;
}

__attribute__((destructor)) static void finish_trace(void) {
  if (trace_fd < 0) fatal();
  tracing = 1;
  emit("done", 1);
  if (close(trace_fd) != 0) fatal();
  trace_fd = -1;
  if (munmap((void *)active, 1) != 0) fatal();
  active = NULL;
}
