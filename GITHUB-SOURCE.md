# Source snapshot — Elementalist Lux DSH v0.1.0

This directory is the reproducible authored-source snapshot for the release
tag `v0.1.0` (production revision R35, application version 1.2.2).

## What is here

- `lib/`, `src/`, `desktop/`, `tools/`: DeepSeek Harness plugin, native desktop
  bridge, overlay, local speech/persona integration, OCR look, extraction and
  PBR texture-authoring code.
- `native/runtime/`, `native/test/`: native D3D12/DXR C++ runtime and smoke
  tests. All ten original model packs use the same runtime.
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
- The local Qwen3.5-4B GGUF, OpenAudio S1-mini/ONNX weights, Electron/Chromium
  binaries, llama.cpp binaries, or native compiled objects/executables.
- The large captured-frame/voice evidence corpus or user profile/log data.

These are provisioned through the private binary release parts. Missing them
means this snapshot is **not runnable standalone**. It documents, reproduces
and audits the authored code without turning a private fan build into an
open-source redistribution.

## Reproducing the release

1. Start from an authorized full R35 package (`1.2.2` production, revision 35)
   on Windows 11 x64. Verify its archive against the release checksums.
2. Provision the Node dependencies described by `package.json`, plus the
   bundled Windows x64 Electron/llama.cpp/S1-mini runtimes. Model and runtime
   binaries are not downloaded by this source archive.
3. Native runtime: run `native/build-native-runtime.ps1` with the Visual Studio
   C++ x64 workload and Windows SDK/D3D12 headers. The final R35 executable is
   1,144,320 bytes, SHA-256
   `179a0cc3a57d7d08ca5336fbc658581d302d6cc1cc5c58c4179c22c33534c5b8`.
   DXR needs a compatible GPU/driver; the final validation machine used
   Windows 11 and an NVIDIA RTX 5090 D.
4. Regenerate the 1024² enhanced BaseColor and packed normal/roughness/metallic
   maps with `tools/bake-pbr-textures.py` from the original per-form atlases.
   This never writes mesh, skeleton, animation or pose binaries. Normal detail
   is baked from painted-atlas luminance, not recovered artist/high-poly data.
5. Run the tests named by `GITHUB-RELEASE.md`; test scripts write evidence to
   `native/evidence/`. The final sealed binary is not modified by this source
   checkout.

## Rights and privacy

Lux and League of Legends assets/performances belong to their rights holders.
See `NOTICE.md` and `RAW-SOURCES.md`. No license is granted for public
redistribution. The required screen-look path is manual/local and the release
does not upload screenshots. Do not commit local profiles, API keys, personal
screenshots, OCR logs or chat transcripts to the repository.

## R36 / v0.1.1

This snapshot fixes intermittent skirt twitching by stabilizing the additive TurnL/R cloth layer only. Measured native presented-frame peak skirt angle is 21.789° (raw 68.455°) and peak angular speed 180.3°/s (raw 494.5°/s). Mesh, skeleton, PBR and all prior features are unchanged. The R36 installer downloads only v0.1.1 assets.
