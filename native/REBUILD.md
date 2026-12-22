# Elementalist Lux 1.2.2 · native D3D12 final debug handoff

[Reading with the Elementalist Ward](READING.md) · [Ten-form Reading gallery](evidence/reading/index.html) · [Native motion and frame comparisons](evidence/rebuild/index.html) · [Build and asset hashes](evidence/runtime/build-info.json) · [Next companion production brief](../../NEXT-COMPANION-HANDOFF.md)

**Status: debug complete for the project-local 1.2.2 build.** The verified runtime is `build/lux-native-runtime.exe`, SHA-256 `4aa57ef0114362bd0e94e055bbb8ab8a8553476f7782f54e0c24f97a61dd5757`. The full project snapshot and archive are in [`../backup/`](../../backup/). The installed 1.2.0 companion and both game clients were left unchanged.

> **Production update (2026-12-22):** this page and the frozen backup describe the debug baseline above. The live installed runtime is now the reviewed Codex optics build with SHA-256 `fa1ad945d7ba255b9a3d86d360e54e7147e881ff6f49de5faa2418c430658034` (free-flight Idle4 orb, original additive glow, corrected camera orientation, fixed-stage/no-auto-pan, raised-sine airborne Angry R zoom, default FXAA, and original-client two-ghost Dance rendering). The interactive overlay/dragging/S1-mini production handoff is [PRODUCTION.md](../PRODUCTION.md), with fresh tests under `evidence/production/`.

## Launch the verified build

| What | Entry | What it does |
| --- | --- | --- |
| Open the native companion window | [`Start Elementalist Lux 1.2.2.cmd`](../../Start%20Elementalist%20Lux%201.2.2.cmd) → [wrapper](open-companion.cmd) | Starts the rebuilt 1.2.2 D3D12 window as Storm, `Idle1`, mounted effects, 640 × 640. Right-click for Zoom (50–200%), Element, W, R, Angry R, Reading, Idle and Close. Escape closes it. |
| Check manual zoom and Angry R | [`Preview Angry R 1.2.2.cmd`](../../Preview%20Angry%20R%201.2.2.cmd) → [preview-angry-r.cmd](preview-angry-r.cmd) | Scripted 17-second Storm window: Angry R, W, R, 125% manual zoom, Angry R at that lens, then reset to 100%. |
| Read the supplied ward book | [`Preview Reading 1.2.2.cmd`](../../Preview%20Reading%201.2.2.cmd) → [preview-reading.cmd](preview-reading.cmd) | 25-second ten-form Reading cycle with the page turn, grip, staff stow and form-coloured ward light. |
| Replay the other comparisons | [preview-light-dark.cmd](preview-light-dark.cmd), [preview-fire.cmd](preview-fire.cmd) | Light → Dark 41-second sequence and the 24-second Fire action sequence. |

These root entries launch the **project-local native visual companion**. They do not replace the installed DeepSeek Harness plugin entry. The native window test and the real host-command bridge passed against the rebuilt runtime; packaging the new runtime into the installed companion is the first production task in the [next-phase brief](../../NEXT-COMPANION-HANDOFF.md).

## Final debug changes

- **Prismatic Light.** The original prismatic layers now animate at the radiant collar and both staff ends. The test holds the body pose and isolates the collar and upper/lower staff regions, requiring colour change independently of character motion.
- **Staff ornament alignment.** Dark, Nature, Ice and Mystic ornaments follow their own tip sockets, rotation and scale. The old world-up orientation is gone. All 160 staff-tip checks and 128 crystal-orientation checks pass on both GPUs. The physical tip sockets are also used while Final Spark shrinks the staff.
- **W · Prismatic Barrier.** The shield uses one analytic sphere radius (`69 × unit`) with per-pixel front/back intersection. The outer coverage, belt and bubble highlights share that surface and fade continuously instead of drawing a faceted shell plus a second smaller circle. The outgoing projectile scales up toward the viewer; the return scales up away from the camera and comes back toward Lux. All ten forms pass the 20 sphere checks and ten viewer-throw checks.
- **R · Final Spark.** The heat mask contributes only alpha distortion, never white RGB. The beam, rune rings, aperture disc and heat pass stay on the captured release line after the staff begins to recover. Both aiming and firing masks measure zero RGB contribution; release endpoints stay within `1.34e-7` of the cast line. Magma ground cracks use the corrected stage projection.
- **Storm collar.** The source `i_collar / Lightning` sprite floats above her head after the native collar change; it is filtered from mounted playback. The fitted `TentLightning` armor/staff layer and weapon effects remain. The raw source record is retained for audit.
- **Camera.** The native right-click menu exposes manual zoom from 50% to 200%, and the control stream accepts `zoom <percent>`. Angry R gets its own eased push-in, holds the close-up through the flash and restores the selected manual lens. Measured live peaks are 2.55× at 100% and 2.70× at 125%; ordinary R does not inherit that move.

The earlier Reading replacement is retained: the supplied Skin69 book and light sphere are the only reading props. The planted support mesh, old journal, crystal, glasses, bread, cake, drink and their actions remain removed.

## Verification

| Check | Final result |
| --- | --- |
| [Acceptance log](evidence/runtime/acceptance-runs.json) | **53 runs passed, 1 skipped.** The skip is the documented Radeon DXR device-hang safeguard, not a failed raster run. |
| [NVIDIA parity](evidence/runtime/runtime-parity-selftest.json) | 820 checks passed on RTX 5090 D; pause comparison required and observed exact zero-pixel equality. |
| [AMD parity](evidence/runtime-amd/runtime-parity-selftest.json) | 820 checks passed on Radeon raster; DXR remains gated off for `1002:164e`. |
| [AMD Air pause stress](evidence/runtime-amd/air-repeat.json) | 300 fresh-process runs passed: 281 exact, 19 within the bounded Radeon raster-jitter rule; worst tolerated result was 20 changed pixels and summed RGBA delta 561 against budgets 64 / 8192. |
| [Animation samples](evidence/runtime/runtime-animation-selftest.json) | All 650 clips moved and produced a lit frame; 3,172 of 3,250 samples were lit. |
| [Live VFX](evidence/runtime/runtime-vfx-selftest.json) | 456 systems across 3,002 rendered frames. All 2,823 drawable emitters produced geometry, overlay or material output; 105 zero-alpha and 13 textureless entries have no direct draw. |
| [Pause and recovery](evidence/runtime/window-action-pause.json) | 272 presented frames; W produced two child systems; animation returned to idle after 0.75 s paused. |
| [Host bridge](evidence/runtime/electron-native-window.json) · [Reading host](evidence/reading/host.json) | The real plugin-command path launched Electron and switched to the native window. Verified commands: desktop, zoom 125%, Angry R, zoom reset, read, Fire, idle. |
| [Light/Dark window](evidence/rebuild/light-dark-preview.json) | 2,463 frames at 60.02 fps; W, R, Reading, pause/resume and both manual zoom levels exercised through the live DX12 window. |
| [Storm window](evidence/rebuild/storm-preview.json) | 1,022 frames at 60.04 fps; 394 Angry R frames, live peak 2.70× at the 125% setting, restored to 1.00×. |
| [Fire window](evidence/rebuild/fire-preview.json) | 1,442 frames at 60.03 fps; 511 spell frames, two simultaneous shoulder child systems, no window readbacks. |
| [Reading preview](evidence/reading/preview.json) · [Reading tests](evidence/reading/reading-tests.json) · [cycles](evidence/reading/cycles.json) | 1,502 frames at 60.03 fps; book and ward sphere rendered together in all 1,369 Reading frames. 236 frames for each of ten forms; pose, clearance, grip and page-return tests passed. |
| [Motion gallery metadata](evidence/rebuild/motion.json) · [captures](evidence/rebuild/captures.json) | Regenerated for runtime `4aa57ef0…`: 11 native animations totaling 1,721 frames and 70 comparison captures. |

### Radeon pause regression: finding and closure

The former intermittent `Air pause stability` failure was not a frozen-clock or slot-state bug. On a mismatch, Codex and this pass observed identical compiled VFX vertex/draw hashes, identical animation time, zero newly spawned slots and an identical CPU skin palette. The remaining difference is small non-deterministic floating-point output from the integrated Radeon raster path: repeated submissions of the same frame can disagree at a handful of pixels. The trace is recorded in [air-repeat.json](evidence/runtime-amd/air-repeat.json).

The parity regression therefore keeps the original **exact zero-pixel** requirement on deterministic devices, including NVIDIA and the functional DXR path. Only for Radeon `1002:164e` raster may it accept a difference when the animation clock is unchanged, `slotVfxSpawned == 0`, the CPU skin palette is byte-identical and the image drift is bounded by **64 changed pixels and 8,192 summed absolute RGBA levels**. The clean rebuilt binary passed 300/300 stress runs. This closes the validation failure without claiming the GPU itself is bit-deterministic.

## Known boundaries

- The Radeon integrated device `1002:164e` uses D3D12 rasterization for all frames. Its DXR smoke caused `DXGI_ERROR_DEVICE_HUNG`; the DXR check is explicitly excluded and NVIDIA DXR passed. Minor bounded raster floating-point jitter remains as described above.
- These are native-companion captures and synthetic regressions, not a claim of live in-game pixel parity. Camera motion, environment lighting, some particle orientation/randomness and target interactions remain artistic or analytical approximations. The VFX sweep reports 90 overlay material misses on the loaded forms; unavailable materials are skipped.
- Hand placement, hand-held light socket offset, page-turn cadence and the zoom pivot are companion adaptations. No game installation is modified or required at runtime.
- The source tree is not a Git repository; the verified rollback unit is the hash-manifested full backup created alongside this handout.

## Reproduce in this directory

Run from `native/` on the Windows host with the bundled Node.js:

```powershell
node extract-client-relationships.mjs --verify
node extract-client-emission.mjs --verify
node import-ward-book.mjs --verify
.\build-native-runtime.ps1
node test/accept-relationships.mjs
node test/air-pause-repeat.mjs --runs 300
node test/check-retired-props.mjs
node test/check-reading.mjs
node test/check-reading-host.mjs
node test/preview-reading.mjs --metrics
node test/reading-cycle.mjs
node test/preview-mounts.mjs --metrics
node test/preview-mounts.mjs --fire --metrics
node test/preview-mounts.mjs --storm --metrics
node test/mount-motion.mjs
node test/build-parity-gallery.mjs
node test/reading-gallery.mjs
.\write-runtime-build-info.ps1
node test/verify-relationships.mjs
```

The offline galleries are [evidence/rebuild/index.html](evidence/rebuild/index.html), [evidence/reading/index.html](evidence/reading/index.html) and [evidence/rebuild/captures.json](evidence/rebuild/captures.json). For isolated native captures:

```powershell
.\build\lux-native-runtime.exe --capture --form Fire --clip Idle1 --time 0.5 --vfx i_wings --out build\fire.ppm
.\build\lux-native-runtime.exe --capture --form Storm --clip Spell4 --time 1.12 --vfx mounted --angry-r --zoom 1.25 --width 640 --height 640 --out build\storm-angry.ppm
```

Use `--vfx none` for character guides alone, `--vfx mounted` for persistent tips/collar effects, `--particle-kind 2` for mesh particles and `--particle-kind 3` for trails. Interactive window options include `--zoom 1.25`, `--angry-r` and `--stdin-control`.
