# Changelog

## v0.2.1 — R47 · mixed-language prompt, original R cast direction, post-Play action sync (2026-12-26)

- **Mixed zh/en voice routing:** pure Chinese keeps zh_<Form>; Han+Latin mixed lines use the same form adapter with its original en_<Form> reference. Whole-sentence single-call synthesis is unchanged. Real installed Electron+S1-mini selected s1mini-en_Light, synthesisCalls=1; routing test passes 10 forms. Ten-form fixed-seed ASR probe: middleware+bug both recovered 0/10→5/10 in the diagnostic sentence; uncommon long terms on some forms remain a model limit.
- **Original R cast direction:** client raw graph LuxR/LuxRMis both map only Spell4; normal R now canonicalizes facing yaw0 before first frame after arbitrary turn, preserves angryR screen branch, and applies facingYaw to release-pose weapon cache. Installed window test: prior turns 90/180/270 → 790/790 Spell4 frames facing0; canonical pixels unchanged.
- **Voice starts before action:** SoundPlayer.Play async starts, 35ms settle, then LUX_AUDIO_START; speaking state publishes before onStart action. Model-chosen persona actions/facing queue until post-Play; TTS failure cancels ordinary motion instead of silent-action fallback. Real UI castR accepted 1ms and first native frame 21ms after actual post-Play signal; real Qwen greeting+Idle2 path passed.
- **Runtime:** 1,197,056 bytes, SHA-256 d4475a52113adca89d5e4fc6c685a522aa211c95a0cb50435f244a85ebf608d9; selftest-all 15/15. Installer v0.2.1 runtime: 2,198 files / 3,935,994,375 bytes, ZIP SHA-256 f699a6eeeaa0eed9b0becafab165e2d21347c6aa2ef43bc1193e83fc035f5420.

## v0.2.0 — R46 · DSH downloader + full runtime (2026-12-26)

This release delivers production revision R46 and application internal version
1.2.2 as a small DeepSeek Harness downloader plus a checksummed full Windows
x64 runtime. The v0.1.0/v0.1.1 tags and their historical R35/R36 installer and
binary assets remain unchanged. Original media/binaries are Release assets and
are not committed to the public source tree.

### Added

- **v0.2.0 DSH downloader and full runtime package.** The npm-packed
  `dsh-elementalist-lux-0.2.0.tgz` (32,707 bytes, SHA-256
  `b594b9117aba6c0e409a27ce2501b748f124122147f87ac3944557109ef09559`)
  downloads three same-Release parts totaling 3,368,713,069 bytes, verifies
  each part and the reassembled ZIP SHA-256
  `88da51d1a2c273eef6447e7bd302dad668612deda24c8ecf8f3951587c4e3110`,
  extracts with Windows `tar.exe`, then verifies 2,193 files /
  3,935,954,089 bytes before activation. Downloader code and versioned archive
  constants are updated from v0.1.1/R36; `SHA256SUMS-full.txt`,
  `reassemble-full.ps1` and `FINAL-QA-v0.2.0.json` are attached.
- R46: Skin7 particle and SubmeshVisibility event-instance state machine on the
  live native window path. It separates per-pass instances, preserves
  `mIsLoop=false` effects across wraps, stops and respawns `mIsLoop=true`
  effects at the authored start frame, honors end frames and `kill=true` on
  clip stop/replacement/fade completion, lets `kill=false` tails finish
  naturally, handles zero-duration start/end events in one update, delivers
  events from a fading source clip, and persists visibility masks until the
  model reloads.
- R46: original ten-form element emblem and circular avatar UI. Original HUD
  textures are provisioned locally under `art/forms/` and intentionally not
  included in this public source repository; code, asset metadata and a real
  overlay smoke test are included.
- R45: original Skin7 graph SoundEventData playback. The LXAC exporter now
  represents omitted default-true loop/kill flags, native emits serialized
  play/stop cues at authored event times, and the overlay mixes original audio
  through WebAudio with a persisted Desk toggle. Audio assets stay in the
  authorized binary package.
- R39: validated original Skin7 animation blend table (62 entries: 42 time
  blends and 20 transition clips) with explicit/inferred timing classified.
- R37–R44: Windows media-session driven music auto-dance and ownership fixes,
  restored original action/VFX behavior, original pose/turn diagnostics, and
  idle staff-drift root-cause repair. See `PRODUCTION.md` for per-revision
  evidence and `native/SKIN07-CLIENT-GAPS.md` for audit boundaries.

### Verification

- R46 native `--selftest-event-instances`: 9/9 passing, including
  dance_avatar surviving a full wrap, Q/Ice-R `kill=false` tails, fade-source
  delivery, default-true loop re-fire, zero-length instant events, persistent
  visibility, and previous-pass count under fade.
- R46 candidate `--selftest-all`: all existing checks passing; real-window R39
  blend regression, graph-SFX smoke (121 decoded original files) and overlay
  icon test passing on the locally installed runtime.
- Installed R46 native executable: 1,196,544 bytes, SHA-256
  `bbd615ceb3b5fed36b731974c3fedcd2b8caa724ac45e2212eca43fabf950207`.
- v0.2.0 downloader end-to-end install test from the npm-packed `.tgz`:
  downloaded the three release-identical parts over loopback HTTP with curl,
  verified all hashes, reassembled, extracted with `tar.exe`, measured the
  runtime, and confirmed the completion marker and second-activation reuse.
  The installed runtime passed R46 `--selftest-event-instances` (9/9) and the
  real Electron overlay avatar/icon smoke test.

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
