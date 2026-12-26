# Source snapshot — Elementalist Lux DSH

> **R47 / v0.2.1 update (2026-12-26):** current release assets are v0.2.1; R47 fixes mixed zh/en reference routing, normal R canonical Spell4 cast orientation, and strictly post-Play voice→action synchronization. Native SHA-256 `d4475a52113adca89d5e4fc6c685a522aa211c95a0cb50435f244a85ebf608d9`. See CHANGELOG and docs/evidence/r47-verification.json. The v0.2.0 release remains historical.

This directory is the authored-source snapshot for **v0.2.0**, production
revision **R46 (2026-12-26)**, still for application version 1.2.2. The
`v0.1.0` and `v0.1.1` tags remain historical snapshots for production
revisions R35 and R36. **v0.2.0 is the R46 release:** its GitHub Release
attachments include the small DSH downloader and checksummed parts of the
authorized full Windows runtime. Those binaries, weights and original media
remain outside Git; this tree is still the authored-source snapshot only.

## What is here

- `lib/`, `src/`, `desktop/`, `tools/`: DeepSeek Harness plugin, native desktop
  bridge, overlay, local speech/persona integration, OCR look, extraction and
  PBR texture-authoring code.
- `native/runtime/`, `native/test/`: native D3D12/DXR C++ runtime and smoke
  tests. All ten original model packs use the same runtime.
- `native/SKIN07-CLIENT-GAPS.md`: first-hand Skin7 mechanism audit and the
  distinction between implemented behavior, intentional product approximations
  and remaining gaps.
- `GITHUB-SOURCE.md`, `CHANGELOG.md`, `NOTICE.md`, `PRODUCTION.md` and the
  other root Markdown files: build/verification context and credits.
- `docs/evidence/`: selected small JSON reports produced by real regressions.
- `docs/media/`: screenshots of the final PBR render and a release banner.

The exact file list is in the release-kit `SOURCE-MANIFEST.json`.

## What is intentionally not here

This is a private, unofficial fan companion. The source repository does not
grant redistribution rights and is intended for a private repository or a
recipient authorized by the rights holders. In particular it does not contain:

- Riot/League of Legends character models, voice recordings, extracted game
  binaries, or other third-party media.
- The original Riot HUD art (including `art/forms/avatar-*.png` and
  `art/forms/element-*.png`), portrait expressions and other provisioned
  companion art. The R46 UI code and asset manifest are here, but the original
  textures are intentionally absent from this public source snapshot.
- The local Qwen3.5-4B GGUF, OpenAudio S1-mini/ONNX weights, Electron/Chromium
  binaries, llama.cpp binaries, or native compiled objects/executables.
- The large captured-frame/voice evidence corpus or user profile/log data.

These are provisioned through the private binary release parts. Missing them
means this snapshot is **not runnable standalone**. It documents, reproduces
and audits the authored code without turning a private fan build into an
open-source redistribution.

## Reproducing the release

1. Start from an authorized full Windows package matching the target revision
   on Windows 11 x64. Verify its archive against the release checksums. The
   `v0.1.1` tag corresponds to R36 and its historical installer downloads only
   R36. `v0.2.0` corresponds to R46; use its own `dsh-elementalist-lux-0.2.0.tgz`
   downloader, not the historical v0.1.1 installer.
2. Provision the Node dependencies described by `package.json`, plus the
   bundled Windows x64 Electron/llama.cpp/S1-mini runtimes. Model and runtime
   binaries are not downloaded by this source archive.
3. Native runtime: run `native/build-native-runtime.ps1` with the Visual Studio
   C++ x64 workload and Windows SDK/D3D12 headers. The verified local R46
   executable is 1,196,544 bytes, SHA-256
   `bbd615ceb3b5fed36b731974c3fedcd2b8caa724ac45e2212eca43fabf950207`.
   DXR needs a compatible GPU/driver; the final validation machine used
   Windows 11 and an NVIDIA RTX 5090 D.
4. Regenerate the 1024² enhanced BaseColor and packed normal/roughness/metallic
   maps with `tools/bake-pbr-textures.py` from the original per-form atlases.
   This never writes mesh, skeleton, animation or pose binaries. Normal detail
   is baked from painted-atlas luminance, not recovered artist/high-poly data.
5. Run the relevant native and real-window regressions (`native/test/` and the
   native `--selftest-*` modes); test scripts write evidence to
   `native/evidence/`. R46 adds `--selftest-event-instances` and
   `native/test/form-icons-smoke.cjs`; `graph-sfx-smoke.cjs` also requires the
   provisioned SFX pack. Tests needing omitted media are audit tools for an
   authorized full package, not standalone demos.

## Rights and privacy

Lux and League of Legends assets/performances belong to their rights holders.
See `NOTICE.md` and `RAW-SOURCES.md`. No license is granted for public
redistribution. The required screen-look path is manual/local and the release
does not upload screenshots. Do not commit local profiles, API keys, personal
screenshots, OCR logs or chat transcripts to the repository.

## R36 / v0.1.1

The R36/v0.1.1 snapshot fixes intermittent skirt twitching by stabilizing the additive TurnL/R cloth layer only. Measured native presented-frame peak skirt angle is 21.789° (raw 68.455°) and peak angular speed 180.3°/s (raw 494.5°/s). Mesh, skeleton, PBR and all prior features are unchanged. The R36 installer downloads only v0.1.1 assets.

## Installing v0.2.0

The v0.2.0 Release provides a small DSH downloader
(`dsh-elementalist-lux-0.2.0.tgz`, 32,707 bytes) plus three checksummed parts
of `dsh-elementalist-lux-v0.2.0-Windows-x64.zip` (3,368,713,069 bytes total).
On first activation the downloader fetches those parts from the same Release,
verifies every part and the reassembled ZIP, extracts with Windows `tar.exe`,
checks **2,193 files / 3,935,954,089 bytes**, writes the completion marker and
loads the runtime. The clean runtime includes models, local LLM/speech
resources, Electron, the original HUD avatars/emblems, original graph SFX and
the R46 executable; development captures and build intermediates are excluded.
The full ZIP SHA-256 is
`88da51d1a2c273eef6447e7bd302dad668612deda24c8ecf8f3951587c4e3110`.
`SHA256SUMS-full.txt`, `reassemble-full.ps1` and `FINAL-QA-v0.2.0.json` are
attached for verification. This downloader and runtime are distributed as
release assets, not Git objects in this source snapshot.

## R37–R46 / main update

The public source snapshot now carries the changes through R46. Its
`installer/` code is updated to v0.2.0/R46; the historical v0.1.1 tag and its
installer assets remain unchanged and do not download an R46 build.

- R37–R44: Windows SMTC music auto-dance and ownership fixes, restored original
  action/VFX behavior and Idle1 staff drift root-cause fix, client-first Skin7
  audit, original Skin7 animation blend table, and native/window edge fixes.
- R45: original Skin7 graph SFX playback through native event timing and an
  overlay WebAudio sink. The 121 Opus assets come from the supplied client and
  are intentionally excluded from this source repository.
- R46: complete particle/visibility event-instance lifecycle on the native
  window path (loop-first/carry-over, loop re-fire, end frame, kill/kill=false,
  zero-length start/end, fading-source events, persistent visibility) plus the
  original element-emblem and form-avatar UI. The public source includes code,
  tests, icon manifest and selected text evidence; original Riot HUD textures
  remain outside the repository under `art/forms/` of an authorized package.
- `native/evidence/` and the full audit corpus remain local. Selected small R46
  reports are copied to `docs/evidence/` for review. v0.2.0 Release assets
  contain the verified downloader and full runtime parts; the Git tree itself
  keeps only source, metadata and selected text evidence.
