# C++ and ESPHome projects

Two ecosystems, because many ESPHome projects have no C++ of their own:

| Ecosystem | Declare it when | Rules |
|---|---|---|
| `esphome` | the repository holds ESPHome device files | [`ESPH-001..008`](../rules/generated/esph.md) |
| `cpp` | the repository holds C or C++ code, also ESPHome `includes:` or external components | [`CPP-001..004`](../rules/generated/cpp.md) |

All are `proposed` ([ADR 11](adr/0011-measured-rules-are-must.md)). They come from the review of a private ESPHome
project whose firmware may only read from the device it is wired to. Three findings shaped the rules: a missing linker
option built a firmware without its read-only filter and without an error, the `stable` image tag had already moved on
from the tested version, and the setup hotspot accepts a firmware upload without the OTA key.

## Adopt it

1. `baseline.json`: `"ecosystems": ["esphome"]`, plus `"cpp"` if there is C++, and a topology (usually `local-only`).
2. Copy `templates/esphome/` next to the device files. `versions.conf` pins ESPHome, `build.sh` compiles with it.
   `device.yaml` shows the settings that the rules ask for.
3. For C++, copy `templates/cpp/.clang-format` to the repo root and `templates/cpp/run-tests.sh` to the test folder.
   Host tests need no board: put small stand-ins for the ESP-IDF and ESPHome headers on the include path with
   `-isystem`.
4. Run both scripts in CI for every pull request.

`test/cpp-esphome-rules.test.js` requires that a project built from the templates passes every rule, and that each
automatic rule fails when its setting is removed.

## Safeguards that must not go missing (ESPH-008)

A checker cannot know what your firmware must never do, so this rule is manual. What to look for in a review:

- **The build fails without the safeguard.** With the linker's `--wrap=f`, let code that always runs refer to `__real_f`.
  That name only exists with the option, so the link fails without it. Two traps: a reference in a file that nothing
  calls is dropped together with the file, and the compiler folds `&f != nullptr` to `true` and drops the reference. Store
  the address in a `volatile` variable and call the function from `on_boot`.
- **Every way out is covered.** `--wrap` does not affect calls inside the file that defines the function. Wrap each
  public function that leads to the same place.
- **The logic is tested on the host,** with every input class, not on the board while it is connected.
- **CI proves the negative:** a build without the option has to fail, and for the expected reason.

## Known limits

- The checks read text, not merged configuration. `ESPH-001` and `ESPH-002` only look at files with `esphome: name:`, so
  that a shared package fragment is not asked for the key of the device that includes it. An `api:` or `ota:` block
  that exists only in a fragment is not checked.
- `ESPH-003` finds a literal `password:` or `key:` in files that have an `esphome:`, `wifi:` or `ota:` block, not every
  secret.
- `ESPH-006` finds a `ref:` that is no commit and `github://` without a commit. It does not find a git source without
  any `ref:`, or a clone that is kept next to the project.
- `CPP-001`, `CPP-002`, `ESPH-005` and `ESPH-007` pass when one file in the repository matches. They do not prove that
  every target is covered or that CI runs the script.
- `CPP-003` also matches inside comments.
