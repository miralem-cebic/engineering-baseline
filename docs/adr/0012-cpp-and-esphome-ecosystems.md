# 12. C++ and ESPHome ecosystems, and rules scoped to what an ecosystem has

Date: 2026-12-31 · Status: accepted · Extends [ADR 5](0005-profiles.md) and the list of rules below `must` in
[ADR 11](0011-measured-rules-are-must.md)

## Context

The review of a private ESPHome project found gaps that no rule covered: a safeguard that could drop out of the firmware
without an error, a floating image tag, a hotspot that accepts firmware uploads. Part of that project is C++, but many
ESPHome projects are only YAML.

`GEN-014` (a lock file is committed) was `must` for every project. ESPHome, C++ and Delphi have no lock file that the
rule knows, so such a project could never pass, and ADR 11 leaves no waiver.

## Decision

- **Two ecosystems, `esphome` and `cpp`.** A project with both declares both. They do not build on each other the way
  `supabase` builds on `postgres`: an ESPHome project without C++ has nothing for the C++ rules to check.
- **The checks read text and use the existing check types.** No YAML parser is added: that would be a runtime dependency
  (ADR 3), and ESPHome's `!include`, `!secret` and packages need ESPHome itself to be resolved. The price is long
  patterns and the limits listed in [docs/esphome.md](../esphome.md).
- **`GEN-014` names the ecosystems that have a lock file.** Rejected: `proposed` for all, which weakens the rule where it
  works, and a `skip` when no lock file is found, which is the silent pass that [ADR 8](0008-fail-closed.md) removed.
- **All new automatic rules are `proposed`** until a fleet run covers a project that uses them (ADR 11). `ESPH-008` is
  manual, because a checker cannot know what a firmware must never do.

## Consequences

- A new ecosystem with a lock file has to be added to `GEN-014`, or the rule silently does not apply to it.
- A profile that names only databases or Delphi no longer gets `GEN-014`. Databases are declared next to a language
  (ADR 9), so no known project loses the rule.
- `SEC-001` (dependency audit) and `SEC-002` (SBOM) still apply to every project, although a pure ESPHome project has no
  tool that `SEC-001` accepts and that knows its dependencies. They stay unchanged until a fleet run shows what such a
  project can do.
- A pattern that needs to understand YAML structure beyond this is a reason to add a check type, not a longer pattern.
