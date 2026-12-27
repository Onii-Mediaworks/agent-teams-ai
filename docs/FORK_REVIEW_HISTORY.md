# Historical upstream review refs

This fork's live development baseline is the 15 December owner-owned source.
Older upstream review branches are not release branches. Their exact Git
history is valuable, but mutually incompatible source experiments and
hardcoded review workflows are not interchangeable with current behavior.

The editor tab language classifier was recovered from
`776a38e5f665475d3a09e7c9abf23b30f10d46de` as the compatible cherry-pick
`95211c03584f826ad19402cd7a3da209c18780a5`: the original function and output
labels are unchanged; metadata imports no longer load CodeMirror syntax
catalogs. The original review regression is retained.

## Retained historical diagnostic workflows

The following exact November review tips contain only a review-specific
workflow as their final commit. Their parents are already ancestors of the
listed still-inspected source candidates. Each workflow targets a pinned old
upstream SHA, creates no product functionality, and triggers on its own
temporary review branch. The current fork no longer carries the legacy
provider Host package these lanes were designed to qualify. Restoring these
workflow files into the active tree would add obsolete automatic builds and
would not establish current qualification. These exact commits are retained
as Git ancestry (not asserted to be current implemented behavior).

| Exact review tip | Specific evidence | Parent source preserved in |
| --- | --- | --- |
| `4863d37deb2dd74e029bbb53fc273d7f74cc9ae0` | H6 non-mutating merge-conflict inspection | `17164b9e04` |
| `69599da6b75d4476e88b9447fb0f818f8c4f8617` | H6 exact TS7/index-control diagnostic | `17164b9e04` |
| `b512ad023b62c8984583f772d93c883b42e4de6d` | earlier exact TS7/index-control diagnostic | `17164b9e04` |
| `2f06dce97e5f6f42badfb1345169e3d9686394b8` | H7 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `8e0f09f3b84e3c9c1e75e19ca58b786b3d4d6401` | H2 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `a1de1b4febf9804ba07f0cb0fd59d78e8f3112fa` | H6 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `78de5c815dbcad39b1040efd1e0c065b79d9bddc` | H8 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `41587997128915e73f3b9aee0682dfbfac6ff8a4` | H3 original Darwin Review diagnostic lane only | `776a38e5f6` |

The independent source candidates and other historical hosted-web/current
provider implementation alternatives remain under source-aware inspection.
No wholesale merge of the removed legacy agent Host, old pinned vendor
catalog, WorkSync SQL import architecture, or alternative hosted-web
activation flow is implied by retaining this evidence.
