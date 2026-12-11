/* The launcher's switchable mode: see switch_mode.c. */
#ifndef SWITCH_MODE_H
#define SWITCH_MODE_H

/* argv as the launcher got it, starting with "--switch FILE". Does not return on a setup failure. */
int run_switchable(int argc, char **argv);

#endif
