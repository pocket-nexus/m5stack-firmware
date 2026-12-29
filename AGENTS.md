# Engineering conventions

These rules bind every change to this repository, by people and by agents.
Architecture and implementation notes belong in `docs/`, not here.

## Scope of the repository

- This repository owns six M5Stack firmware applications (`apps/`): factory
  demo recreations for Tab5, StopWatch, CoreP4X and AtomS3/AtomS3R, the
  StickS3 hardware demos (`apps/sticks3-demos`) and a factory firmware of its
  own design for PaperMono (`apps/papermono-factory`). There is no launcher of
  installable packages, no Applet packaging and no pocket-shell integration.
- Board BSPs, the shared ESP-IDF host (`pocket_app`, `pocket_app_aot`),
  board host contracts and reusable peripheral modules live upstream in
  `@pocketjs/targets` (`https://github.com/pocket-nexus/pocket-targets`),
  pinned in `package.json`.
- PocketJS is `third_party/pocketjs`, pinned to `397d9577` or later (the
  `Gray8Class` render target of the PaperMono).
- Every application except AtomS3 builds in two modes controlled by
  `POCKET_MODE` (`js` default, `aot` for MicroTS AOT). Application sources stay
  inside the MicroTS admission subset (`site/content/docs/microts-solid.md` in
  the submodule).
- AtomS3 has 512 KB SRAM and no PSRAM, so `m5stackAtomS3` supports AOT mode
  only.

## Commits and pull requests

- Commit messages use Conventional Commits: `type(scope): summary`. Types:
  `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`,
  `style`, `revert`. The `commit-msg` hook runs commitlint with
  `commitlint.config.mjs`.
- The scope names the directory the change touches: an app (`tab5-factory`,
  `stopwatch-factory`, `sticks3-demos`, `atoms3-factory`, `corep4x-factory`,
  `papermono-factory`), `tests`, `tools`, `docs`, `ci` or `deps`. Omit the
  scope only for repository-wide changes.
- The header is at most 72 characters; the summary is imperative, lower case,
  without a trailing period.
- Commit when a complete feature works and builds: one logical change per
  commit. Formatting-only changes to existing code go in their own `style`
  commit.
- A `third_party/pocketjs` bump is its own commit,
  `build(deps): bump pocketjs to <short-sha>`, with the upstream commit range
  in the body.
- `main` keeps a linear history: no merge commits. Squash merge is the
  preferred way to merge a pull request; its title becomes the commit header
  and follows the rules above. Use a rebase merge only when the commits of
  the pull request must stay separate on `main`.

## Formatting

- C and C++ sources are formatted by the clang-format version pinned in
  `package.json` (`clang-format-node`) with the root `.clang-format`. Do not
  reformat with another clang-format binary.
- The `pre-commit` hook formats staged C and C++ files and stages the result.
  Do not bypass hooks (`--no-verify`, `LEFTHOOK=0`). Run `bun run format:check`
  before pushing.
- Wrap large static tables (lookup tables, generated data) in
  `// clang-format off` and `// clang-format on`. The markers enclose the
  table and nothing else.
- Files copied from M5Stack or Espressif sources are reformatted with the
  repository style when they are imported.

## Tooling

- `bun install` installs JavaScript dependencies (`@pocketjs/targets`,
  `solid-js`) and the git hooks. `lefthook.yml` is the only hook definition; do
  not add scripts to `.git/hooks`.
- Use the Bun version in `.bun-version` and ESP-IDF `>=6.0,<6.3`. Build and
  flash firmware through `bun run pocket build --config apps/<app>/pocket.host.config.ts`.

## Dependencies and third-party code

- `third_party/pocketjs` is a pinned submodule. Do not edit files in it from
  this repository; land changes upstream, then bump the submodule. Build output
  written inside the submodule is ignored and excluded from commits.
- Changes to board BSPs, `pocket_app`, `pocket_app_aot` or shared peripheral
  modules land in `pocket-nexus/pocket-targets`; bump `@pocketjs/targets` in
  `package.json` and `bun.lock` afterward.
- ESP-IDF registry dependencies for app-local plugins are declared with exact
  versions in `apps/<app>/native/<plugin>/idf_component.yml`.
- Code derived from third-party sources keeps its original copyright and
  `SPDX-License-Identifier` lines.

## Directory placement

- Applications: `apps/<board>-factory/` (StickS3: `apps/sticks3-demos/`).
- Host configuration: `apps/<app>/pocket.host.config.ts` imports its board
  target from `@pocketjs/targets/<board>` and composes modules via `.compose()`.
- Product-local native plugins (code specific to one application, not reusable
  as a board BSP): `apps/<app>/native/<component>/`, registered via
  `defineNativeModule()` in `pocket.host.config.ts`.
- Font checks and fixtures: `tests/fonts/`.
- Build, formatting, screenshot and profiler scripts: `tools/`.

## C code (app-local plugins)

- Every app-local ESP-IDF component calls `pocket_strict_warnings(${COMPONENT_LIB})`
  from `pocket_app` so `-Wunused-parameter`, `-Wsign-compare`,
  `-Wenum-conversion` and `-Werror=extra` are enforced. Fix warnings; do not
  silence them with pragmas or casts that hide a defect.
- Public plugin headers live under `include/`; private headers stay in `src/`.
- Guard build-time asset commands (`target_add_binary_data`,
  `spiffs_create_partition_image`) with `if(NOT CMAKE_BUILD_EARLY_EXPANSION)`
  so ESP-IDF's early expansion pass succeeds.

## Build output and validation

- Never commit `build/`, `sdkconfig`, `managed_components/`, `node_modules/`,
  `target/`, `gen/`, `*.pkb` or `.pocket-build/`.
- Keep device logs, screenshots, captures and receipts in ignored
  `.pocket-build/validation/<task>/<run>/`.
- A change states how it was validated: commands run, results, and for device
  runs the board revision. A firmware build, a simulator screenshot or a
  host-side test is not device validation; say which one was done.

## Documentation

- Reference documentation (`README.md`, `docs/`, app READMEs) is in English.
  It states the mechanism and the concrete facts (pins, sizes, limits,
  versions) without slogans or intensifiers.
- Each application README lists the factory screens it reproduces and every
  known difference from the factory firmware. The StickS3 demo README lists
  each demo, its controls, the hardware it uses and its limits.
- When a change alters a documented behaviour, pin, limit or command, update
  that documentation in the same commit.
