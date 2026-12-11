/*
 * A team whose sandbox can be turned up and down while it runs:
 *
 *   team-sandbox --switch FILE [--protect PATH] [--hide PATH]
 *                [--restrict-deny PATH] [--restrict-ro PATH] [--restrict-rw PATH]
 *                [--log FILE] -- PROGRAM [ARGS...]
 *
 * FILE holds "idle" or "active" and is read while the program runs. Idle, the
 * program is limited only by --protect (read-only) and --hide (gone). Active,
 * the --restrict options apply too. Anything but "idle" counts as active, so
 * a missing or damaged file never loosens the sandbox.
 *
 * Paths that do not exist are skipped.
 */
#define _GNU_SOURCE
#include "sbx_switch.h"
#include "switch_mode.h"

#include <errno.h>
#include <fcntl.h>
#include <libgen.h>
#include <limits.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define PATHS_MAX 128

extern char **environ;

static volatile sig_atomic_t pending_signal;
static int finished;
static int exit_status = 125;

static void remember(int signal_number) { pending_signal = signal_number; }

static void die(const char *what, int error) {
    fprintf(stderr, "team-sandbox: %s%s%s\n", what, error ? ": " : "", error ? strerror(error) : "");
    exit(125);
}

static int wanted_active(const char *file) {
    char text[16] = {0};
    int fd = open(file, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return 1;
    ssize_t n = read(fd, text, sizeof(text) - 1);
    close(fd);
    if (n <= 0) return 1;
    text[strcspn(text, " \r\n")] = '\0';
    return strcmp(text, "idle") != 0;
}

static void *wait_for_program(void *context) {
    int status = 0;
    if (sbx_switch_wait(context, &status) == 0) exit_status = status;
    __atomic_store_n(&finished, 1, __ATOMIC_RELEASE);
    return NULL;
}

static const char *find_program(const char *name) {
    if (strchr(name, '/')) return name;
    const char *path = getenv("PATH");
    char *copy = strdup(path ? path : "/usr/bin:/bin");
    for (char *save = NULL, *folder = strtok_r(copy, ":", &save); folder; folder = strtok_r(NULL, ":", &save)) {
        static char candidate[PATH_MAX];
        snprintf(candidate, sizeof(candidate), "%s/%s", folder, name);
        if (access(candidate, X_OK) == 0) return candidate;
    }
    die(name, ENOENT);
    return NULL;
}

int run_switchable(int argc, char **argv) {
    static const char *protect[PATHS_MAX], *hide[PATHS_MAX];
    static struct sbx_restriction restrictions[PATHS_MAX];
    size_t protects = 0, hides = 0, restricted = 0;
    const char *control = NULL, *log_file = NULL;

    int i = 1;
    for (; i < argc && strcmp(argv[i], "--") != 0; i += 2) {
        if (i + 1 >= argc) die("option without a value", 0);
        const char *option = argv[i], *value = argv[i + 1];
        if (strcmp(option, "--switch") == 0) {
            control = value;
            continue;
        }
        if (strcmp(option, "--log") == 0) {
            log_file = value;
            continue;
        }
        unsigned mode = 0;
        int restriction = 1;
        if (strcmp(option, "--restrict-deny") == 0) {
            mode = SBX_DENY;
        } else if (strcmp(option, "--restrict-ro") == 0) {
            mode = SBX_READ;
        } else if (strcmp(option, "--restrict-rw") == 0) {
            mode = SBX_READ | SBX_WRITE;
        } else if (strcmp(option, "--protect") == 0 || strcmp(option, "--hide") == 0) {
            restriction = 0;
        } else {
            die("unknown option", 0);
        }
        if (access(value, F_OK) != 0) continue;
        if (restriction) {
            if (restricted == PATHS_MAX) die("too many restrictions", 0);
            restrictions[restricted].path = value;
            restrictions[restricted++].mode = mode;
        } else if (strcmp(option, "--protect") == 0) {
            if (protects == PATHS_MAX) die("too many protected paths", 0);
            protect[protects++] = value;
        } else {
            if (hides == PATHS_MAX) die("too many hidden paths", 0);
            hide[hides++] = value;
        }
    }
    if (!control || i + 1 >= argc) die("usage: team-sandbox --switch file [options] -- program [args]", 0);
    char **command = &argv[i + 1];

    /* sbx-exec and libsbx_child.so are installed beside this program. */
    char self[PATH_MAX];
    ssize_t length = readlink("/proc/self/exe", self, sizeof(self) - 1);
    if (length < 0) die("cannot find itself", errno);
    self[length] = '\0';
    const char *folder = dirname(self);
    static char helper[PATH_MAX + 32], library[PATH_MAX + 32];
    snprintf(helper, sizeof(helper), "%s/sbx-exec", folder);
    snprintf(library, sizeof(library), "%s/libsbx_child.so", folder);

    int active = wanted_active(control);
    struct sbx_switch_config config = {
        .protect = protect,
        .protect_count = protects,
        .hide = hide,
        .hide_count = hides,
        .restrictions = restrictions,
        .restriction_count = restricted,
        .backend = SBX_SWITCH_AUTO,
        .start_active = active,
        .exec_helper = helper,
        .child_library = library,
    };
    struct sbx_spawn_spec spec = {.path = find_program(command[0]), .argv = command, .envp = environ};

    struct sigaction note;
    memset(&note, 0, sizeof(note));
    note.sa_handler = remember;
    sigaction(SIGTERM, &note, NULL);
    sigaction(SIGINT, &note, NULL);
    sigaction(SIGHUP, &note, NULL);

    struct sbx_switch *sandbox = NULL;
    int result = sbx_switch_spawn(&config, &spec, &sandbox);
    if (result != 0) die("cannot start the program confined", -result);

    int log_fd = log_file ? open(log_file, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, 0600) : -1;
    int out = log_fd >= 0 ? log_fd : 2;
    const char *how = sbx_switch_backend(sandbox) == SBX_SWITCH_VIEW ? "filesystem view" : "broker";
    dprintf(out, "team-sandbox: started %s (%s)\n", active ? "active" : "idle", how);

    pthread_t waiter;
    int error = pthread_create(&waiter, NULL, wait_for_program, sandbox);
    if (error) die("cannot watch the program", error);
    while (!__atomic_load_n(&finished, __ATOMIC_ACQUIRE)) {
        usleep(200 * 1000);
        int signal_number = pending_signal;
        if (signal_number) {
            pending_signal = 0;
            sbx_switch_signal(sandbox, signal_number);
        }
        int now = wanted_active(control);
        if (now == active) continue;
        result = sbx_switch_set(sandbox, now);
        /* A failed switch stops the program, so there is nothing to retry. */
        if (result == 0) active = now;
        dprintf(out, "team-sandbox: %s %s%s%s\n", result == 0 ? "switched to" : "could not switch to",
                now ? "active" : "idle", result ? ": " : "", result ? strerror(-result) : "");
    }
    pthread_join(waiter, NULL);
    sbx_switch_free(sandbox);
    return exit_status;
}
