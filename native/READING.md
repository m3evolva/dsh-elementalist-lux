# Reading with the Elementalist Ward

[Play the native preview](preview-reading.cmd) · [Compare all ten forms](evidence/reading/index.html) · [Watch Fire](evidence/reading/Fire-turn.webp) · [See the hand placement](evidence/reading/view-below.png) · [Final debug handoff](REBUILD.md)

## Use the companion

In the 1.2.2 desktop companion, use `/lux read` to open the book. Change forms with `/lux Fire`, `/lux Storm` or another form. Use `/lux idle` to put the book away and restore the staff. If the companion is closed, `/lux desktop` starts it. Restart any 1.2.2 window that predates this build. The [host test](evidence/reading/host.json) exercises the real plugin command handler, Electron process and native renderer with local registration hooks.

For the project-local verified build, [`Preview Reading 1.2.2.cmd`](../../Preview%20Reading%201.2.2.cmd) starts the same native preview directly, and [`Start Elementalist Lux 1.2.2.cmd`](../../Start%20Elementalist%20Lux%201.2.2.cmd) opens the persistent native window. Right-click → Zoom exposes 50–200%; the selected lens is restored after Angry R. The installed 1.2.0 companion is intentionally unchanged until the next production packaging step.

[preview-reading.cmd](preview-reading.cmd) opens an independent, 25-second transparent DX12 window. It cycles through ten forms, pauses once, then returns to idle. Press Escape to close it early. The [offline gallery](evidence/reading/index.html) has animated close-ups and matching stills with and without the light. The gallery plays recordings from the native renderer.

## Book and animation

The five production [inputs](inputs/ward/) came from the supplied [Elementalist Ward package](../../Elementalist_Ward_Assets/README.md). The SKN, SKL, main TEX, Idle and Spawn ANM files match both the CN 16.23 and KR 16.8 extracts byte for byte. The original extraction stays untouched. The importer uses the standalone files and needs no game installation.

The [import record](evidence/reading/book.json) lists the source hashes, original socket, mounted socket and animation adjustments. The 512 × 512 texture is shared across all five retained joints. The importer keeps 177 vertices and 206 triangles on the spine, two covers and two leaves. The other 628 triangles include the pedestal and surround. The companion uses none of the ward's support mesh.

Idle establishes the book's open orientation. The page motion comes from 46 keys in the second half of Spawn at 30 Hz. The reader holds the settled covers steady. Nine deployment keys would pass through the underside when viewed from below. The importer limits those rotations at the resting page angle. It also collapses four thin, hidden keys on the second leaf. The pages retain their own hinge rotations and timing. The companion adds a reading pause and smooth return between turns, making a 4.72-second cycle.

Lux uses Idle1 with an additional head and arm pose. Both hands reach for the cover edges, the fingers support the underside and the thumbs wrap over the edges. Storm has a small wrist adjustment for its thicker glove mesh. The staff, its effects and its DXR occluders disappear while she reads. Fire's shoulder guides follow the resulting skinned pose.

The standing ward's light socket would sit against Lux's chest in the handheld pose. The importer offsets it toward the far page margin and keeps its animated motion. The native renderer selects the active form's ward effect and derives local fill light from the emitted particles. The book shares the character's lighting and depth passes. Only the character contributes to the DXR acceleration structure. The handheld pose, socket offset, camera and loop timing are companion adaptations. A frame-by-frame in-game visual match has not been established.

## Verification

| Check | Result |
| --- | --- |
| [Native preview](evidence/reading/preview.json) | 1,502 frames at 60.03 fps on the RTX 5090 D. All 1,369 Reading frames drew the book and sphere. No window readbacks. |
| [Full cycles](evidence/reading/cycles.json) | 236 frames per form at 50 Hz. All 2,360 frames contained both the book and the form effect. Finger pad contact was measured on each hand against the cover triangles. |
| [Mesh and playback](evidence/reading/reading-tests.json) | 736 interpolated poses, including the loop transition. All 28,846 sampled leaf vertices projected over the covers or spine stayed above the underside. Overhanging vertices were counted separately. |
| [Repeated turns](evidence/reading/reading-tests.json) | With camera, character and effects held fixed, NVIDIA DXR and AMD raster captures both returned to identical open-book pixels. Pause preserved the turn across all ten forms. |
| [Old props](evidence/reading/retired-props.json) | Both preview bundles matched their rebuilt contents. The former journal, glass, crystal, bread, cake, drink and associated actions are absent. All 650 character clips remain. |

The Radeon integrated device 1002:164e uses D3D12 rasterization following a DXR device hang. The full [acceptance log](evidence/runtime/acceptance-runs.json) lists that skipped DXR check separately. The RTX 5090 D uses DXR. The final rebuild passed the Reading checks and the [host test](evidence/reading/host.json) at runtime `4aa57ef0…`; see [REBUILD.md](REBUILD.md) for that runtime's pause-jitter finding and full verification.

## Rebuild from the native directory

The importer reads one set in `inputs/ward/`. A single rigged GLB with an embedded texture and Spawn or PageTurn animation can replace the standalone set. Keep the original book, page, cover and socket names. The importer uses Three.js, @napi-rs/canvas and the local texture decoder. Set `LUX_DEV_DIR` to the directory containing `texture.mjs` if the developer tools move.

```powershell
node import-ward-book.mjs
node import-ward-book.mjs --verify
.\build-native-runtime.ps1
node test/check-reading.mjs
node test/check-reading-host.mjs
node test/preview-reading.mjs --metrics
node test/reading-cycle.mjs
node test/reading-gallery.mjs
```

The native runtime reads `assets/runtime/lux-ward.bin`. The native control stream supports `action read`, `action idle`, `pause`, `resume` and `reading-state`. Still captures support `--clip Reading` and the optional `--reading-view` values `pages`, `below`, `left`, `right`, `front` and `detail`. See [the full verification sequence](REBUILD.md) for the branch-wide tests and asset hashes.
