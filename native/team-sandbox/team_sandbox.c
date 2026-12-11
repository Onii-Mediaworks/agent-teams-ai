/*
 * team-sandbox: runs a program, and everything it starts, inside a Fibrewall
 * sandbox. It can reach only the paths named on the command line and, when
 * network rules are given, only the destinations they allow.
 *
 *   team-sandbox [--ro PATH] [--rw PATH] [--protect PATH] [--deny PATH]
 *                [--net RULE] [--log FILE] -- PROGRAM [ARGS...]
 *
 * With --switch first, the sandbox can be turned up and down while the
 * program runs: see switch_mode.c.
 *
 * Paths that do not exist are skipped, except --protect's: that path is
 * read-only whether or not it exists yet, for settings inside a writable
 * folder that the program must not create or change.
 *
 * Without --net the internet is open. Unix sockets are always limited to the
 * granted paths: D-Bus or systemd would otherwise run programs outside.
 *
 * To the program, what it may not read does not exist: tools search parent
 * folders for their settings and carry on past a missing file, but stop on a
 * refused one. Writing outside its folders is refused as such.
 */
#define _GNU_SOURCE
#include "sbx.h"
#include "switch_mode.h"

#include <errno.h>
#include <fcntl.h>
#include <libgen.h>
#include <limits.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

static int log_fd = 2;
static volatile sig_atomic_t confined_pid;

/* Stopping the launcher stops the program. */
static void pass_on(int signal_number) {
    if (confined_pid > 0) kill((pid_t) confined_pid, signal_number);
}

static void audit(void *context, const struct sbx_access *access, int result) {
    (void) context;
    /* Missing files are ordinary; only refusals are worth recording. */
    if (result != -EACCES && result != -EPERM) return;
    dprintf(log_fd, "team-sandbox: refused %s %s%s%s\n", access->op, access->asked,
            access->net_rule ? " by network rule: " : "", access->net_rule ? access->net_rule : "");
}

/* Answers a refused read or lookup with "no such file". It never allows anything. */
static int hide(void *context, const struct sbx_access *access) {
    (void) context;
    if (access->rule_verdict == 0 || (access->need & SBX_WRITE)) return SBX_KEEP;
    static const char *const lookups[] = {"open", "stat", "access", "readlink", "statfs", "chdir"};
    for (size_t i = 0; i < sizeof(lookups) / sizeof(lookups[0]); i++) {
        if (strcmp(access->op, lookups[i]) == 0) {
            dprintf(log_fd, "team-sandbox: hid %s %s\n", access->op, access->asked);
            return -ENOENT;
        }
    }
    return SBX_KEEP;
}

static void die(const char *what, int error) {
    fprintf(stderr, "team-sandbox: %s%s%s\n", what, error ? ": " : "", error ? strerror(error) : "");
    exit(125);
}

static void add_path(struct sbx_policy *policy, const char *path, unsigned mode) {
    if (access(path, F_OK) != 0) return;
    int result = sbx_policy_add(policy, path, mode);
    if (result != 0) die(path, -result);
}

/* PROGRAM as given, or the first match on PATH. */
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

int main(int argc, char **argv) {
    if (argc > 1 && strcmp(argv[1], "--switch") == 0) return run_switchable(argc, argv);
    struct sbx_policy *policy = sbx_policy_new();
    if (!policy) die("out of memory", 0);
    int filtered = 0;
    int i = 1;
    for (; i < argc && strcmp(argv[i], "--") != 0; i += 2) {
        if (i + 1 >= argc) die("option without a value", 0);
        const char *option = argv[i], *value = argv[i + 1];
        if (strcmp(option, "--ro") == 0) {
            add_path(policy, value, SBX_READ);
        } else if (strcmp(option, "--rw") == 0) {
            add_path(policy, value, SBX_READ | SBX_WRITE);
        } else if (strcmp(option, "--protect") == 0) {
            int result = sbx_policy_add(policy, value, SBX_READ);
            if (result != 0) die(value, -result);
        } else if (strcmp(option, "--deny") == 0) {
            add_path(policy, value, SBX_DENY);
        } else if (strcmp(option, "--net") == 0) {
            int result = sbx_policy_net_rule(policy, value);
            if (result != 0) die(value, -result);
            filtered = 1;
        } else if (strcmp(option, "--log") == 0) {
            log_fd = open(value, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, 0600);
            if (log_fd < 0) die(value, errno);
        } else {
            die("unknown option", 0);
        }
    }
    if (i + 1 >= argc) die("usage: team-sandbox [options] -- program [args]", 0);
    char **command = &argv[i + 1];

    /* sbx-exec and libsbx_child.so are installed beside this program. */
    char self[PATH_MAX];
    ssize_t length = readlink("/proc/self/exe", self, sizeof(self) - 1);
    if (length < 0) die("cannot find itself", errno);
    self[length] = '\0';
    const char *folder = dirname(self);
    static char helper[PATH_MAX], library[PATH_MAX];
    snprintf(helper, sizeof(helper), "%s/sbx-exec", folder);
    snprintf(library, sizeof(library), "%s/libsbx_child.so", folder);
    add_path(policy, helper, SBX_READ);
    add_path(policy, library, SBX_READ);
    sbx_policy_set_audit(policy, audit, NULL);
    sbx_policy_set_decider(policy, hide, NULL);

    /* Never SBX_LOCK_SOCKETS, which reaches every socket the user can. */
    unsigned flags = (SBX_LOCK_CONTAIN & ~SBX_LOCK_SOCKETS) | SBX_LOCK_FAIL_CLOSED;
    if (filtered) {
        flags |= SBX_LOCK_NET_BROKERED | SBX_LOCK_NET_FILTER;
        /* The broker answers DNS over TCP only. */
        setenv("RES_OPTIONS", "use-vc", 1);
    } else {
        flags |= SBX_LOCK_UNIX | SBX_LOCK_INET;
        sbx_policy_set_net(policy, SBX_NET_CONNECT | SBX_NET_LISTEN);
    }

    int pair[2];
    if (socketpair(AF_UNIX, SOCK_SEQPACKET, 0, pair) != 0) die("socketpair", errno);
    int result = sbx_broker_start(policy, pair[0]);
    if (result != 0) die("cannot start the broker", -result);

    /*
     * With network filtering the program cannot replace this descriptor, so it
     * must not sit on a low number that a shell or Node wants for itself.
     */
    int connection = fcntl(pair[1], F_DUPFD, 500);
    if (connection < 0) die("cannot place the broker's descriptor", errno);
    close(pair[1]);

    struct sbx_spawn_spec spec = {
        .path = find_program(command[0]),
        .argv = command,
        .envp = environ,
    };
    struct sbx_lockdown_options options = {.flags = flags, .exec_helper = helper, .child_library = library};
    pid_t pid = 0;
    result = sbx_spawn_confined(&spec, connection, &options, &pid);
    if (result != 0) die("cannot start the program confined", -result);
    close(connection);
    confined_pid = pid;
    struct sigaction forward;
    memset(&forward, 0, sizeof(forward));
    forward.sa_handler = pass_on;
    sigaction(SIGTERM, &forward, NULL);
    sigaction(SIGINT, &forward, NULL);
    sigaction(SIGHUP, &forward, NULL);

    int status = 0;
    while (waitpid(pid, &status, 0) < 0) {
        if (errno != EINTR) die("waitpid", errno);
    }
    return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
}
