# Official compatibility probe

Uses the unchanged official Button, Input, Select and Dialog with the NSH version
in the repository's `.nsh-version`. This is a build probe, not a product route.

From this directory, run `nsh check` and `nsh build`. The CLI generates `.nsh/types`
and the dependency lock. Source and results are recorded in the active OpenSpec
change's `compatibility.md`; generated `.nsh/` contents are ignored.
