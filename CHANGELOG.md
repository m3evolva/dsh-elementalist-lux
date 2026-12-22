# Changelog

## v0.1.1 — 2026-12-23

### Fixed

- R36: intermittent skirt twitching during idle attention turns. The original
  additive TurnL/TurnR cloth deltas are Gaussian-smoothed (11 taps, sigma 60ms),
  played once time-scaled, and applied through an eased envelope with peak gain
  0.34. Original mesh/skeleton/PBR/base clips are unchanged.
- Real native presented-frame diagnostics: peak effective skirt angle falls
  from 68.455° to 21.789° and peak angular velocity from 494.5°/s to
  180.3°/s. Native selftests15/15 and real turn/window-vision regressions pass.
- Downloader package moves to0.1.1 and downloads only checksummed R36 parts.


## v0.1.0 — 2026-12-23

First GitHub-facing release label for the sealed Windows x64 production bundle.
Application internal version is 1.2.2; production revision is R35.

### Added

- One-click **Desk → 注视当前窗口** active-window attention: local window
  thumbnail, Windows OCR, local Qwen understanding, whole-sentence speech and
  native facing toward the window for 15 seconds. No periodic capture/upload.
- R35 PBR material upgrade: 1024² enhanced BaseColor and packed tangent detail
  normal / roughness / metallic maps for all ten forms; GGX/Schlick shading
  and DXR visibility. Original geometry/skeleton model packs are unchanged.
- Reproducible source snapshot, selected verification evidence and checksummed
  release assets.

### Fixed / changed

- R33: rolled back the audibly slower R31 voice candidates to the natural R30
  production baseline; whole sentences are shown at playback start instead of
  an incremental character-by-character bubble.
- R32: restored the canonical DeepSeek Harness task lifecycle. `thinking`
  starts Reading; `complete`, `interrupted`, `problem` and host stop end only
  task-owned Reading and return to native `Idle1`.
- Earlier private production revisions R12–R31 included native rendering,
  reading, VFX, movement and voice work. R31's selective voice deployment was
  evaluated but rolled back for R33 and is not active in this release.

### Known limitations

- Windows x64 only; tested on Windows 11 with RTX 5090 D. DXR requires capable
  hardware/driver; proprietary runtime binaries and model weights are excluded
  from this source snapshot.
- Synthesized voice is an approximation, not a reproduction of an original
  performance. R31 identity gains were rolled back because of pacing.
- PBR normals are procedural texture-detail bakes from original painted maps,
  and roughness/metallic values are authoring estimates.
- Screen look reads OCR text only and is manual; it does not recognize arbitrary
  images, faces or charts and is not enabled for ambient screen recording.
- This is an unofficial private fan project; no public redistribution license.
