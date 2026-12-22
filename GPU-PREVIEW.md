# WebGL2 desktop preview and pure-WebGL2 production path (1.2.1)

## Round 278 — ambient 0.7 + VFX emissive gain 2

Ambient default is now `[.7,.7,.7]`. A code audit confirmed `studioRadiance` already computes `baseHDR*inverseExposure + added`: ambient/direct lighting and VFX light are added in the same shader, not separate alternate paths. `VFX_EMISSIVE_GAIN=2` is exported by `gl-vfx-lights.js`; 3D quad/mesh/ribbon shaders scale emitted premultiplied RGB by 2 (alpha and black masking unchanged) and VFX light color gets the same gain. Matrix (500 shots) passes on the final rebuilt bundle; see `evidence/round278/`. This remains an unpublished candidate.

This is the first production-facing Electron entry for the WebGL2 rewrite. The
standalone shell below remains available for preview; Round 51 also replaced
the hybrid production app path with pure WebGL2 as documented further down.
Neither is a publishable release. The stable 1.2.0 directory is not modified.

## Round 277 — luminance tint fixes dark VFX; ambient 0.8; no hard clipping

Ambient is restored to `[.8,.8,.8]`. Read-only comparison with stable 1.2.0's
Canvas2D `tint()+screen` showed the WebGL3D darkening source: prepared
normalised-chroma RGB was multiplied by authored tint. The 3D shaders now
derive brightness from `max(r,g,b)` and use authored tint as emission chroma
(palette/gradient branches keep palette RGB); black still emits nothing. The
light compiler matches that max-RGB premultiplied brightness. Hard VFX
character-depth clipping was removed to stop visible “穿模” until soft depth
fade is implemented. Evidence `evidence/round277/`; 500-shot matrix and light
probe pass. Stable 1.2.0 was only read, never launched or written.

## Round 276 — RGB VFX light sources and ambient 0.5

The 3D VFX path now takes RGB brightness as the source of light. The shader
outputs premultiplied `RGB * alpha`, and `gl-vfx-lights.js` computes the same
mean emitted RGB: black texels are off, bright RGB emits more, with no peak
normalisation or artificial floor. Additive and normal/source-over bright VFX
now cast light (subtractive layers excluded), and light depth prefers the new
world-space `viewZ` records. `VFX_AMBIENT` default is reduced from
`[.80,.82,.86]` to **`[.5,.5,.5]`**; both character and prop shaders receive
it. Gain stays 24 and radius factor .8. Evidence: `evidence/round276/` —
16-check emission contract, 15-check light probe, 60/60 lit 3D frames across
all ten forms, 500-shot matrix, nine core regressions and
`before-after-ambient.png`. This remains an unpublished candidate with the
Round 275 client-parity caveats and no human art sign-off.

## Round 275 — 3D VFX production core

Round 275 switches the shipped WebGL2 entry path from screen-space VFX
batches to `src/gl-vfx-3d.js`: GPU-instanced world-space quads, real 3D mesh
particles with raw Euler orientation, world-space ribbons and shared
camera/depth-tested HDR draws. `src/gl-character-view.js` imports only the new
3D core; the old sprite/mesh/ribbon/axial batch modules remain only as
unreferenced legacy A/B files. A metafile build confirms they are not in the
production bundles. `gl-compile.js` now emits `viewZ` and arbitrary-quad
`orientation3`; Q/W/E/R/persistent anchors carry camera-space depth and the
Q/E `FLAT_XZ` mesh projection hacks are gone. The 500-shot ten-form matrix
(including repeats), a synthetic world-space instancing/depth proof, existing
Light Q/E/R probes, nine core emission/UV/outfit/water regressions and
production pure-WebGL checks pass.

This is **not** full client-equivalent VFX and not publishable: the scene
camera is still the portrait orthographic camera, soft particles from depth
buffer, full VFX_Uber texture/parameter set, structured-buffer per-particle
data, material overrides, full post-processing and mesh/ribbon instancing are
not implemented. Details and evidence: `evidence/round275/round275-summary.json`
and the Round 275 section of `WEBGL2-REWRITE.md`. No human art approval or
release approval is inferred.

## Round 272 candidate status

Round 272 corrects the VFX-light emission model and rebalances its manual gain
on top of the Round 271 lighting pass, without changing the Round 269 renderer
architecture or the 44-route production envelope. It
remains an unpublished candidate: the 38 aggregated reports contain 280
passing checks, but there has been no human art acceptance or release approval.
The desktop app and preview both use `createRenderBackend`; 500 deterministic
backend readbacks cover 44 action routes per form, including all 18 companion
actions, native gait clips, transforms and Dance. Separate fresh-profile
Electron runs exercised the shipped desktop entry, pointer gaze, synthesized
speech, props, procedural actions, the desktop-lighting UI toggle and native
transparent capture.

- **Shared character/prop illumination.** Character and handheld-prop fragment
  shaders now call the same `studioRadiance` function. The final default
  `VFX_AMBIENT` is `[.80,.82,.86]`. The fixed studio environment has source
  colour `[.5,.5,.5]`, level `.5`, relative RGB `[1.24,1.24,1.24]` and key
  direction `[-.35553063,.58267520,.73081296]`; the shader receives ambient
  `[.992,1.0168,1.0664]`. `VFX_LIGHT_GAIN=24` (rebalanced in Round 272 from
  the old peak-normalised model's 4), `VFX_RADIUS_FACTOR=.8`; HDR
  exposure is `.72` with effects and `1` plain. The base lighting includes a
  cool sky fill, a warm key term and a small view-edge term, a `.76/.225` soft
  shoulder, and a shared HDR headroom guard. In the fixed-studio exploratory
  check all ten forms became brighter without clipping a single sampled opaque
  studio pixel: mean opaque luminance rose from 20.34-82.99 to 37.08-161.77
  (1.68-2.09x). This is a measured brightness correction, not proof of final
  artistic parity.
- **VFX light emission follows texture brightness.** The 184-entry atlas was
  re-audited after the follow-up correction. Raw additive sheets are not flat
  tints: the prepared runtime canvas normalises chroma into RGB and folds the
  source max-channel brightness times alpha into the alpha channel; the
  shaders emit `normalizedRGB * textureAlpha * tintRGB * tintAlpha * mask`.
  Round 271's peak normalisation plus `sqrt(peak/(peak+.04))` coverage turned
  a sparse 1/16-bright texture into 78% of full brightness; that was wrong.
  Round 272 now uses the mean emitted texture RGB directly (8×8 cell/mask
  sampling, mean vertex alpha for meshes, no peak division). The focused
  contract went from 2/11 to 11/11: a half-alpha sheet is 0.251 instead of
  0.929, a one-bright-of-16 sheet is 0.0625 instead of 0.781, and halving
  texture alpha halves energy. Median folded emission is 0.123 (p10 0.036,
  p90 0.628); peak normalisation overstated the median by 7.05×. Selection still
  weighs emitted energy against distance to live receiver bones and the mesh
  light depth uses the already-scaled depth. All 120 sampled form/frame pairs
  replay deterministically with unchanged alpha and zero GL error.
  After the correction, gain 4 reduced the aggregate light-on/off footprint
  from 359,438 to 147,231 pixels (signed channel-threshold metric); the new
  manual default **gain 24** restores it to 342,708 px (95.3%) with peak-delta
  sum 1109 vs 1081 (102.6%) while preserving the texture-weighted ordering.
  Per-form contributions shift toward genuinely brighter sources; this is an
  exploratory rebalance pending art review. See [texture-energy audit and gain sweep](evidence/round272/vfx-brightness-summary.json),
  [lighting audit](evidence/round272/lighting-audit.json) and
  [VFX-light before/after sheet](evidence/round272/lighting-vfx-before-after.png).
- **Local desktop ambient, opt-in to disable.** The production desktop app
  starts a bundled `AmbientLight.exe` child for its own window handle. At most
  20 points around the window (outside the window, inside the current monitor
  work area) produce only average RGB and left/right plus top/bottom luminance
  contrast; no screenshot or individual sample is sent. The renderer maps a
  display-referred sample to level `0.2126r+0.7152g+0.0722b`, intensity
  `1.24+0.46*(level-.5)`, channel tint `intensity*(1+.20*(channel-level))` and
  key `normalize([-.36+.78*horizontal,.59+.46*vertical,.74])`. Fades use a
  360 ms time constant with a 120 ms step cap. Polling is 400 ms; a 2.5 s
  watchdog falls back to studio, retrying after 15 s. The Desk preference
  **Match desktop lighting / 跟随桌面光照** persists and stops the helper
  when disabled; the preview shell keeps the fixed studio environment.
  [Production probe](evidence/round272/ambient-production.json) exercised the
  real UI toggle: desktop sample -> helper exit/studio fallback -> new helper
  process/desktop sample, with no warnings.
- **Fade contract fix.** During an environment fade, `createEnvironmentFollower`
  returned the previous goal's `level`, `rgb` and `key` even while its colour
  was changing (the raw view happened to recompute them, hiding the stale API
  values). The follower now recomputes every derived field on each
  intermediate sample. The focused contract test changed from 11/12 to 12/12;
  the rebuilt production bundles were exercised end to end.
- **Window scale and context recovery.** A fresh production run at
  `devicePixelRatio=1.25` changed the native window from 440 to 540 DIP: the
  single WebGL2 canvas scaled its CSS box to 540 while keeping its 650×650
  drawing buffer and nonzero output. It restored to 440 DIP, then deliberately
  lost the `WEBGL_lose_context`; the app exposed `gpuContext='lost'` and
  replaced the canvas with a new WebGL2 context (`gpuContext='ok'`, 650×650,
  nonzero output, GL error 0) while retaining desktop environment diagnostics.
  The native capture metadata records scale factor 1.25 and a 550×550 PNG.
  [Recovery probe](evidence/round272/recovery-production.json) · [Native alpha](evidence/round272/transparent-output.json)

[Round 272 candidate evidence](evidence/final-candidate-round272.json) ·
[VFX texture-energy audit](evidence/round272/vfx-brightness-summary.json) ·
[Exploratory five-environment sheet](evidence/round272/lighting-environments.png) ·
[Historical Round 271 candidate](evidence/final-candidate-round271.json) ·
[Historical Round 269 candidate](evidence/final-candidate-round269.json) ·
[Round 269 Idle and spells](evidence/round269/contact-sheet.png) ·
[Round 269 additional spell and Dance samples](evidence/round269/contact-sheet-more.png)

### What the renderer supports

- The common native compiler already selected sprite and mesh flipbook
  cells. Round 269 fixes the separate case of a mesh with a signed or
  fractional `texDiv` and no animated sheet. It also retains negative
  `texDivMult` axes. All 28 base transforms and three signed mask transforms
  in the affected skill set pass. The existing flipbook tests cover 607
  sprite records and 172 mesh records. Coverage is sampled and does not
  imply exact replication of every client effect.
- The unlit character pass uses up to five ordered layers with per-material
  target bits. It now applies the first layer's actual alpha, an independent
  texture mask, offset, scroll and scale on each masked layer, and the
  static 2×2 crop on Ice R. No mask is borrowed from another material.
  Secondary UV probability tables remain outside this pass. Water's
  `Water_FX_Mat` has no matching packed primitive. Its fountain overlays
  stay filtered. The gradient dancers still lack Water's targeted edges.
- Fire and Dark wing meshes already use separate UV transforms for the
  base and mask. The two archives agree on all 294 UV pairs in the single
  SCB stream. No second coordinate stream was found. The six dedicated
  wing ribbons are distinct from skill trails. Across the audited systems,
  80 of 88 trail descriptors specify positive birth tiling. General trail
  mode, tiling and cutoff behavior remain approximate. In particular,
  Water `waterA/B/C` still use persistent sprites despite raw trail metadata.
- Normal Water R now distributes its two direction-oriented smoke emitters
  over their own source boxes along the portrait beam. Negative local Z
  maps onto the existing 2,000-unit strip. This projection is a renderer
  choice. At 1.55 s ten particles have ten centers instead of one. Smoke
  reaches the right edge at 1.70 and 1.82 s. Check that framing during art
  review. The front-facing angry variant retains its separate projection.

### Timing and limits

`deterministicUnit` still keys draws by emitter reference, field, particle
index and channel. For positive-life continuous persistent sprites and
meshes, rate is sampled per mount and lifetime per slot, with 1–10 slots
based on the effective rate times base lifetime. Each slot cycles at its own
phase. Sprite draws use slot indices, while mesh birth attributes use a
derived cycle and slot index. Acceleration-only sprites retain the spread
heuristic plus analytic displacement. The current data includes seven such
definitions across Fire, Storm, Water and Ice. These are steady-state
approximations. Static property graphs and the local deterministic oracles
do not establish the engine's random stream, spawn cadence or update order.

Storm's `TentLightning` now advances beyond the old 4,096-cycle limit
(1,411.117 s on this surrogate). A per-definition cursor and sparse
checkpoints allow deterministic backward seeks. A simulated 24-hour clock
reached cycle 250,484. First visits to a distant time still compute unseen
lifetimes. This is a clock test, not a day-long soak.

All visual checks are exploratory. Human art sign-off and release approval
remain open. This WebGL2 candidate is unpublished. Native RT is out of scope.

## Launch

From this project directory, with the bundled Electron runtime present:

```powershell
npm run gpu-preview
npm run gpu-preview -- --form Magma
```

The launcher (`tools/gpu-preview.cjs`) finds the bundled Electron runtime,
clears `ELECTRON_RUN_AS_NODE`, and opens `desktop/gpu-main.cjs`.

The window is a 520×520 frameless, transparent, borderless, always-on-top
BrowserWindow. The WebGL2 canvas retains a 650×650 drawing buffer. At the
verified Windows scale the physical capture is 650×650 RGBA.

## Controls

| Input | Action |
| --- | --- |
| `1` … `9`, `0` | Light, Magma, Dark, Nature, Fire, Mystic, Storm, Water, Ice, Air |
| `q` / `w` / `e` / `r` | Play Spell1 / Spell2 / Spell3 / Spell4, then return to Idle1 |
| `d` | Play Dance: native Dance_Intro then Dance_Loop with the two GPU gradient dancers, then return to Idle1 |
| `Space` | Return to the looping Idle1 animation with persistent effects |
| `Esc` | Close the preview shell |

The renderer listens for keys and uses the same live GPU preview object as the
rewrite harness. There is deliberately no Canvas2D character or effects surface
in this window.

## Pure WebGL2 production app (Round 51 correction)

The classic `src/app.js` / `lib/desktop.js` / `lib/client.js` application is now
**WebGL2-only by default**. There is no `pref.gpu` toggle and no Canvas2D
portrait/effect fallback. The shadow stage has exactly one canvas (`#gpu`,
650×650 buffer, WebGL2 context); the old 2D canvas and separate angry-impact
canvas were removed, and `app.js` no longer imports or calls `paint`,
`rig.frame`, `beginPoseFade` or any 2D drawing context. A stale persisted
`gpu:false` value is ignored and is not saved again. `makeRig` is no longer
called. After unpacking metadata, the app passes the GLB to
`createRenderBackend`, which wraps `mountCharacterPreview`. If WebGL2 cannot be created there is no alternate renderer.

The renderer uses the original authored native clips mapped from production actions:

| App action | GPU clip |
| --- | --- |
| `idle` / `idle_out` | `Idle1` (looped, persistent effects on unless Quiet is enabled) |
| `idle_in` | `Idle_In` |
| `castQ` / `castW` / `castE` / `castR` | `Spell1` / `Spell2` / `Spell3` / `Spell4` (angry R also stays on GPU) |
| `look` / `play` / `flourish` | `Idle3` / `Idle4` / `Idle4` (looped while active) |
| `laugh` / `taunt` / `joke` / `strike` | `Laugh` / `Taunt` / `Joke` / `Attack1` |
| `run` / `drag` | `Run_Base` / `Run_Homeguard_Loop` |
| `dance` | full `Dance` = patched original `Dance_Intro` + `Dance_Loop`, with two gradient dancers and native summon bursts |
| `arrive` | the current form's original transform clip (e.g. `Transform_Fire`, `Transform_End`, `transform_End_Dark`) |

**Companion-authored GPU actions:** all 14 stable1.2.0 companion-authored
actions now run as real GPU pose/IK/camera/prop ports on their original `Idle1`
base and report `gpuClipStandin=false`: `wave`, `ponder`, `share`, `rest`,
`nap`, `wake`, `read`, `study`, `search`, `curious`, `inspect`, `eat`, `cake`
and `drink`. None is claimed as a recovered original game-client pastime clip.
The four extra companion gestures `bow`, `trace`, `listen` and `spin` also run
on `Idle1`. Their authored durations override the Idle1 clip length, and
`GPU_STANDIN_ACTIONS` is now empty for normal models (the runtime flag remains
only for a missing-clip fallback).

Round 235 ported `ponder`/`share` head attention plus left-arm IK, and
`rest`/`nap`/`wake` body, skirt and leg pose, two-hand cheek IK, authored Weapon
stow and rolled action camera. Round 236 ports the full `interact()` for the
eight handheld pastimes: `procedural-props.js` carries the authored journal,
page, lens, crystal, bread/cake and mana-vial geometry/colours; `gl-action-props.js`
draws them in WebGL2 with stable prop shading and the character depth buffer;
`gl-character.js` applies closed-eye/open-mouth/smile vertex bases before GPU
skinning. `idle_out` is the explicit non-stand-in return to the real `Idle1`
clip.

The old cross-dissolve and separate angry-only impact overlay are retired;
angry R now uses its own production WebGL2 path (Round 154): level camera fit,
unit cast plane, GPU-generated axial beam cross-sections from the original
texture/mask data, depth-magnified `.29×` diameters capped at 458 logical
units, front-centred impact, circular heat-haze field and no normal-variant
ground scorch rails. Normal R keeps its existing lengthwise-beam/ground path.

**VFX lighting (intermediate, zero-frame-delay native lights):** active
additive original VFX draw records are compiled by `gl-vfx-lights.js` into up
to four view-space point lights per frame (raw premultiplied colour × alpha,
projected position, radius from record size × manual factor and manual gain).
Persistent
outfit glow is compiled from the current persistent frame; native skill VFX is
now built before character lighting and the same built frame is drawn later,
so the former one-frame native-light delay is removed and no previous-frame
light survives a clip/Idle transition. The character fragment shader uses
those lights with the calibrated manual `VFX_AMBIENT=[.80,.82,.86]`; the GPU prop batch also
receives the same ambient/light list. Round 243 replaces the fixed `.15` depth
for persistent mount lights with the live mount-bone view-space `z` (exposed on
`computeMountAnchors`/records as `lightZ`; `gl-vfx-lights.js` marks these
`depthSource:'mount-anchor'`). Round 250 additionally uses the native record's
own `z` divided by the current camera scale (`r.z/camera.scale`,
`depthSource:'native-record'`) when finite. Round 252 resolves a record without
z from the same-name sibling in the same frame whose area is closest (log
area ratio), marking it `depthSource:'native-sibling-record'`; only when no
such sibling exists does `.15/default` remain.
The toggle `setVfxNativeDepthEnabled` exposes the old default-depth behaviour.
Measured prop lit vertices at read/search/curious/eat rose 0→750, 0→89,
420→449 and 18→606 versus the fixed depth baseline. Round 248 exposes
`setVfxLightTuning({gain,radiusFactor})` and sweeps gain .72–48 / radius .55–.8
on all four prop actions plus character Idle/Q. The selected defaults are gain
**4** and radiusFactor **.8** (from the measured mid-range: at gain 3/.8 prop
lit vertices were 1632/900/642/742 and max dynamic light .148/.154/.196/.270;
character lights-on/off changed 4752 Idle and 15948 Q pixels). With final gain
4/.8 the lighting test reports prop lit vertices 1632/900/642/747, max light
.197/.205/.262/.360, and visible prop pixels 133/84/126/6 at the final ambient
— versus 0/0/67/4 at the old .72/.55 and ambient .84/.84/.88. Round 249 exposes
`setVfxAmbient` and sweeps nine ambient candidates across Light Idle/Q/W/E/R.
The selected `[.80,.82,.86]` lowers Idle mean alpha-covered luminance from
71.94 to 70.53 with zero clipped (max channel ≥250) pixels in all five sampled
frames, keeps a cool R<G<B ambient tint, and slightly strengthens dynamic light
contrast after the gain increase. Ambient tuning is now logged and applied.
Native-record depth audit: across five Q/W/E/R sample frames the top lights
are 12 `native-record`, 2 `native-sibling-record`, 6 `mount-anchor`, and 0
fallback `default` records. All 12 direct z values equal raw record z/camera.scale (for
example Q Core2 z=0, Temp_GroundGlow2 raw -71.76/208.33=-.34445). Turning the
raw depth off back to .15 changes real lighting in 4/5 sampled frames (Q.5
11,784 pixels/max delta 50, W.8 7,048/62, E1.2 682/30, R1.1 3,244/38; Q1.0 is
unchanged) with zero clipped pixels; raw depth generally dims the lighting
(Q.5 mean alpha-covered luminance 64.80→62.99). Round 252's two sibling
resolutions are R Temp_GroundGlow1 z=-36.303026/154.166667=-.235479 (closest
raw sibling area 16,232.6 vs record 49,799.1) and Temp_GroundGlow z=0 (areas
35,151.6 vs 33,327.1), both matching the closest raw sibling exactly; the R
sampled lighting delta stays 3,244 px/38 because those two lights contribute
no direct pixel change. Final art-direction acceptance
is still open, so this is not a finished visual
result.

**Transparent production Electron output (Round 251):** `desktop/main.cjs`
keeps the production BrowserWindow `frame:false`, `transparent:true`,
`backgroundColor:'#00000000'`, `hasShadow:false` and adds
`webPreferences.backgroundThrottling:false` so the live pet keeps its full
frame cadence when unfocused/occluded. A test-only `LUX_CAPTURE_PATH` hook
(inert unless that env var is set) calls `win.webContents.capturePage().toPNG()`
after the renderer's ready message. The real Electron native capture for the
default 440-DIP window at scaleFactor 1.25 is 550×550 RGBA: 178,303 alpha-0
pixels, 97,819 partial-alpha, 26,378 opaque, all 256 alpha values, all four
corners (0,0,0,0), non-transparent bbox [23,6,526,518] with no edge clipping;
6/6 alpha checks pass (`evidence/transparent-output-round251.json`,
  `evidence/transparent-native-window-round251.png`). The production CDP
  screenshot also carries RGBA alpha. Round 267 reruns the same native
  `capturePage().toPNG()` audit on the Round 265 bundles: 550×550 RGBA,
  178,264 alpha-0, 97,785 partial-alpha, 26,451 opaque, all 256 alpha values,
  four corners (0,0,0,0), bbox [23,6,526,518] with positive margin on every
  side and 6/6 alpha checks; metadata confirms transparent=true,
  backgroundColor #00000000, hasShadow=false, backgroundThrottling=false
  (`evidence/transparent-output-round267.json`,
  `evidence/transparent-native-window-round267.png`). These remaining gaps mean 1.2.1 is still
not publishable.

To run the desktop host against an isolated test profile, set
`LUX_USER_DATA` to a temporary directory. This is only a test isolation hook;
normal launches still use the standard `DSH Elementalist Lux` app-data folder.
See `evidence/pure-webgl-round51-runtime.json` and
`evidence/classic-gpu-round51-alpha.json`.

## Entry chain

1. `tools/gpu-preview.cjs` launches the bundled Electron runtime.
2. `desktop/gpu-main.cjs` creates the transparent BrowserWindow and serves an
   allowlisted form's GLB over `lux-gpu:model`; the sender is validated.
3. `desktop/gpu-preload.cjs` exposes only `model`, `ready`, and `close` through
   the context bridge.
4. `desktop/gpu.html` loads one canvas and `lib/gl-desktop.js`.
5. `src/gl-desktop.js` loads the GLB, creates the bitmap, mounts
   `src/gl-character-view.js`, drives Idle1/Q/W/E/R, and cleans up when changing
   forms or closing.
6. `src/build.mjs` now builds `src/gl-desktop.js` as an additional entry next
   to the two classic entries.

The shell runs with `contextIsolation:true`, `nodeIntegration:false`,
`sandbox:true`, a strict CSP, and `backgroundThrottling:false`.

## Verified in Round 45

- A real Chromium window screenshot (`Page.captureScreenshot` from the shell's
  own CDP port) is RGBA. Idle1 Light: 375,234 fully transparent pixels, 47,116
  partial-alpha pixels, 150 opaque pixels; all four corners are `(0,0,0,0)`.
  Transparent idleness, opaque character pixels, bright W shield/grid, and
  Magma R emission all survive the desktop compositor capture.
- Live Idle1 advanced from `fxCalls` 29,333 at t=1.152 to 30,896 at t=2.752,
  with 17 persistent records per frame, GL error 0, context not lost, HDR
  target `RGBA16F`.
- CDP keyboard input `w`: Light W with 42 spell records + 17 persistent = 59,
  3 shield sprites, 2 meshes, 14 ribbons, GL error 0. After the cast it returns
  to Idle1 with persistent records and no active spell.
- CDP keyboard input `2`: real form switch to Magma, 34 persistent records,
  ready, no error. Then `r` at t≈1.19: Magma R with 104 spell + 5 persistent
  records, 6 beams, 3 meshes, 22 impact sprites, `Edges1` rim, GL error 0.
- `tools/gpu-preview.cjs --form Fire` (through the documented launcher) also
  produced `ready:true`, `form:"Fire"`, 51 persistent records and no error.
- Raw window captures and checkerboard composites for inspection:
  `evidence/gpu-shell-round45-*.png`. Machine-readable alpha statistics and
  runtime assertions are in `evidence/gpu-shell-round45-alpha.json` and
  `evidence/gpu-shell-round45-runtime.json`.

Round 46 adds and verifies `d`: at t≈3.99 the real transparent shell reported
two active gradient dancers (4 body draws), rise 1.0, alpha .72, and its
650×650 RGBA capture has alpha bounds `[52,195,510,595]` with 339,865 alpha-0
and 82,635 partial-alpha pixels. After the full 8.967s sequence + return delay,
the shell reports zero ghosts and the normal Idle1 persistent layer again.
Evidence: `evidence/gpu-shell-round46-dance-checker.png` and
`evidence/gpu-shell-round46-dance-runtime.json`.

Round 48 adds the original dance summon layers to that `d` sequence: native
`GroundBurst_L/R` from each form's `dance_avatar` profile, plus Light's
`dance_burst` and paired `dance_burstchild` emitters. A real transparent-shell
capture at loop t≈0.102s recorded `spell:"Dance"`, compiler `nativeGround:2`,
`childSprites:16`, total 23 = 5 persistent + 18 summon records, GL error0.
The RGBA window capture has alpha bounds `[12,63,646,650]`, 196,091 fully
transparent and 225,271 partial-alpha pixels. Evidence:
`evidence/gpu-shell-round48-dance-summon-checker.png`.

## Implementation history and remaining limits

- The main product app renders only WebGL2. All 14 stable1.2.0 companion-authored
  actions and the four extra gestures `bow`, `trace`, `listen`, `spin` use real
  GPU pose/IK/camera/prop routes on the original Idle1 base; they are not
  claimed as recovered game-client gesture animations. `gpu-actions.js` retains
  the `gpuClipStandin` diagnostic only for a missing-clip fallback. The retired
  Canvas2D prop/pose rig, cross-dissolve and old angry-only overlay are not
  revived as a CPU fallback. Production telemetry exposes `gpuPropRecords`,
  `gpuPropVertices` and `gpuExpression` for the active props/face morphs.
- `play` (play with the light) is the exception restored with original data:
  it plays the original Idle4 clip and stable1.2.0's play-only modulation of
  the original `i_weapon` emitters (size1.38, alpha1.75). No synthetic orb or
  extra particle is drawn; `stage.dataset.gpuNativeEmitterBoost` reports the
  active original-i_weapon mode.
- The original GPU clips plus the patched Dance_Intro are exposed here;
  production travel now routes all original gait clips (Run_Slow, Run_Base,
  Run_Haste, Run_Homeguard_IN, Run_Homeguard_Loop) from the re-injected full
  client animation set. Each GLB exposes 65 animations plus 13 runtime
  aliases. Production uses GPU expression bases, speech articulation and
  speed-dependent gait controls. The standalone shell has no speech or
  travel UI. Water’s targeted dancer edge overlays remain open.
- No Windows click-through/region hit testing, tray/menu, persisted placement,
  signed installer, or final release validation is present in this shell.
- Round 238 captures raw client probability tables for persistent outfit
  emitters (`src/persistent-probability-data.json`: 110 emitter instances with
  meaningful tables, 579 meaningful channels across 13 fields). Persistent
  *sprite* records sample per-particle/channel `birthScale0`, `birthColor`,
  `birthRotation0`, `birthRotationalVelocity0`, `birthUvScrollRate` and
  `birthUVOffset` using the deterministic uniform surrogate already used for
  native motion. At Idle1 t=1 this affects 296/397 sprite records across ten
  forms. Round 239 extends the same direct tables to persistent **mesh**
  records (scale/colour/three-axis angle+spin/UV scroll; 14/22 mesh records at
  that sample) and **skin** layers (UV offset/scroll per loop cycle; 8/20 active
  layers). Round 240 adds raw analytic persistent motion: sprite and mesh
  emitters with authored `birthVelocity` (or its dynamics) use
  `motionDisplacement` for birth velocity/drag/acceleration,
  worldAcceleration and velocityDynamics, including their raw probability
  tables (154 records across nine forms at Idle1 t=1; 49,830 changed pixels
  versus the old velocity-spread heuristic). Round 241 adds raw acceleration
  displacement to acceleration-only persistent sprites (Fire/Storm/Water)
  while keeping their bounded spread seed; all ten forms now show raw
  persistent motion (266 records at Idle1 t=1; 156 carry motion probability
  factors). Round 242 applies sprite `rate` (sampled per emitter instance) and
  `particleLifetime` (sampled per particle slot, driving that slot's loop
  clock) tables: 210 records/38 refs observed, with count changes in four forms
  and 74,643 changed pixels in the A/B check. This is a steady-state
  approximation, not a restored engine emission scheduler. Round 244 captures
  raw `birthOrbitalVelocity` bases/dynamics and rotates persistent local
  positions and mesh rotation matrices by the per-particle probability-scaled
  rate×age quaternion (Z-then-X-then-Y order; sprite screen rotation also gets
  the orbital Z angle). GPU audit: 72 records (69 sprites, 3 meshes), 17 refs
  across seven forms, 216 factor + 216 angle checks, 72 position checks and
  3/3 mesh matrices, all zero mismatch; 5,919 changed pixels in six forms.
  Sprite orbital motion stays a camera-facing 2D projection of the raw 3D
  rotation. Round 245 applies raw mesh `birthUVOffset` probability tables to
  the prepared birth UV offset in `uvCell.zw` (main UV transform; scale xy and
  scroll unchanged): six mesh records/five refs at the Idle1 sample, 12 factor
  checks and 18 UV-cell checks zero mismatch, 16,275 changed pixels across
  Dark/Fire/Air in the toggle A/B. Round 246 applies the one remaining skin
  pair: Storm `TentLightning` `particleLifetime` (sequential per-cycle
  steady-state lifetime schedule; cycle 2 at t=1 gives base .3s × factor
  1.2462 = .37386s, matching an independent raw-table schedule check) and raw
  `uvScale` about the documented default center (.5,.5), sampled on particle
  age and redrawn on deterministic 1/60s steps. The latter changes 18,373
  Storm pixels in its A/B; disabling the UV scale removes its fields. Round
  247 adds mesh `rate`/`particleLifetime` tables and multi-slot mesh emission:
  raw base rate now produces up to 10 mesh slots (e.g. Storm Lightning2 five
  slots per weapon mount), rate is drawn per emitter and lifetime per slot,
  each slot gets its own phase/age/lifetime and motion/orbital/probability
  seeds. GPU audit: 20 mesh emission records over six refs (Nature/Storm/Air),
  40 factor + 120 derived-math checks zero mismatch; toggling mesh emission
  changes 24,256 pixels (Nature 597, Storm 16,525, Air 7,134), and Air mesh
  count changes 14 vs 12 with rate draws. Round 253 captures the raw
  `VfxShapeLegacy.emitOffset` for all 21 persistent legacy-shape emitters
  (16 with probability tables) and replaces prepared base `location` with the
  sampled offset: base/dynamics curve sampled by particle age plus per-channel
  spawnShapeOffset draws. GPU audit: 96 sprite records/16 refs across nine forms,
  288 factor + 288 base-curve checks zero mismatch; 73/96 screen positions
  change, 17,027 pixels change across seven forms (Light1625, Dark5425,
  Fire3813, Mystic2006, Storm4061, Ice11, Air86 max deltas up to151). Legacy
  shape rotations: Round 254 captures raw `emitRotationAngles` + matching axes
  (20/21 captured legacy emitters have angle descriptors), samples each
  ValueFloat base/dynamics and its raw probability table, and composes sequential
  axis-angle quaternion turns in order. The turn rotates both the sampled
  spawn offset and the birth-motion displacement (`motionDispRaw`→`motionDisp`);
  `setPersistentSpawnRotationEnabled` isolates rotation from offset sampling.
  GPU audit: 91 records with rotation applied, 94 angle checks and 91 quaternion
  offset checks zero mismatch; 31/91 screen positions and 27/87 motion records
  change; pixels change in five forms (Dark5816, Storm2433, Water313, Air1526,
  Magma6; total10,094, max delta159). Round 255 adds raw `VfxShapeBox`
  volume-fill sampling (flags bit 0x1 → x/y uniform within Size half-extents,
  z uniform through depth, no random quarter-turn) for the six persistent box
  emitters (Nature Petals, Mystic Butterfly, Ice ForecastDust/snow_flake/
  sparks/sparkles; sprite AND mesh paths). GPU audit: 20 records (18 sprites,
  2 meshes), 6 refs, 60 offset-math checks zero mismatch, all 20 screen
  positions change. Combined spawn-shape toggle now changes 31,368 pixels
  across all ten forms (Ice9216, Dark6719, Storm5053, Fire3813, Mystic2164,
  Light1625, Air1528, Nature931, Water313, Magma6). Round 256 implements raw
  `VfxShapeSphere` (radius along X, volume uniform 0..radius for flags&1 or
  boundary radius, full random turns about Y then Z) and `VfxShapeCylinder`
  (x uniform ±radius and y uniform 0..height for flags&1, full random Y turn);
  the same random turn quaternion rotates spawn offset and birth-motion
  displacement, including the mesh path. GPU audit: 78 sphere + 1 cylinder
  records (61 sprites/18 meshes), 18 refs, 553 math checks zero mismatch, 79/79
  screen positions change, 61/61 motion records turn; spawn-shape toggle now
  changes 58,219 pixels across all ten forms (Light1625, Magma2382, Dark9010,
  Nature1411, Fire3813, Mystic2477, Storm15381, Water313, Ice13077, Air8730).
  Round 258 explicitly captures 26 point (`ee39916f`) descriptors in active
  units and audits all 45 raw persistent point shapes: every base equals the
  prepared `location` exactly and none has dynamics or probability tables, so
  `spawnShapeOffset` now returns the point base explicitly (zero behavioral
  change). Exact engine PRNG and per-step lifetime/rate sampling semantics
  remain uncalibrated. Round 258 also records a manual visual QA contact sheet
  of all ten forms at Idle1 t=1 and Spell1 Q t=.62 (20 tiles): all forms show
  their expected palette/silhouette/staff/persistent decoration and Q pose;
  no blank tile, missing form or obvious broken alpha silhouette was spotted.
  This is QA evidence, not final human art sign-off. Round 266 adds a second
  exploratory contact sheet for W/E/R at t=1.05/1.25/1.55 across all ten forms
  (30 tiles, `evidence/visual-contact-sheet-wer-round266.png`): every tile is
  non-empty with the expected form colour, W shield/swirl, E staff/aura and R
  crouched cast pose/rays; no blank tile, missing form or obvious alpha
  failure was found, no capture exceptions and all sampled GL errors zero.
  `evidence/visual-contact-sheet-wer-review-round266.json` records the
  per-form/action coverage; final human art sign-off remains open.
- The six persistent Fire/Dark `i_wings` `VfxPrimitiveArbitraryTrail` records
  (`Temp_Trail5/7` for Fire; `Temp_Trail10/9/8/7` for Dark) now render as real
  per-point GPU ribbons from the dual-client-audited raw curves, colours, taper,
  local-X width axis and UV scroll. This is a dedicated source-driven pass, not
  the retired procedural fan. Skill trail tiling and
  per-form video calibration remain open. See Round 269 above for current
  skin mask and wing UV coverage. Round 257 ports the stable
  rig's general Idle1-only additive breathing/pointer-gaze/neck sway into the
  GPU clip sampler for plain/`idle` Idle1: Spine3 X `sin(clock*2.36)*.011`,
  Head Y `gaze.x*.37*(1-k)`, Head X `gaze.y*.22*(1-k)-breath`, Neck Z
  `.035*sin(clock*1.25)` composed as model-space motions in the same queue as
  procedural motions. The app feeds its smoothed pointer gaze via
  `gpu.setIdleGaze(x,y)`; `setIdleSwayEnabled` isolates it and `localPose` /
  `worldPose` diagnostics expose joint quats. GPU analytic audit: 10 clock/
  gaze cases, max world-quaternion angular error 5.96e-8 rad; gaze changes
  2,251 pixels at t=0, breath/neck changes 8,776 pixels at t=.4. Round 263
  extends the idle-sway guard to all procedural actions
  (`PROCEDURAL_ACTIONS.has(action)`): the same model-space
  Spine3/Head/Neck idle motions now compose after the procedural routine
  motions, with gaze terms attenuated by `(1-k)`. Stable oracle regenerated
  with the same idle extras: 5 prop-free procedural actions (ponder/share/
  rest/nap/wake), 38 clock rows, maxPositionDelta 4.57e-6, maxQuatOneMinusDot
  2.57e-5 (0.822°), max camera delta 0, grip deltas ≤1.01e-5, zero bone
  mismatches -> 12/12 checks including poseOracleParity and endpoint return
  (plain comparison now uses the same raw clock); lighting 15/15 (prop pixels
  137/84/126/7), Light R13/13, E9/9, Wave13/13 (the old test explicitly
  disabled the then-experimental idle overlay), production props 9/9 and
  procedural 7/7 stay green. Round 264 enables the plain-idle overlay in the
  wave path too and regenerates the read-only stable wave oracle with
  `WAVE_IDLE=1`: Wave 13/13, maxPositionDelta 2.98e-6, maxQuatOneMinusDot
  5.79e-7, maxGripErrorDelta 5.88e-6, maxCameraDelta 2.22e-16, and plain/wave
  hashes match at both endpoints. Round 265 converts the remaining companion
  overlays bow/trace/listen/spin from direct local-R edits to per-bone
  model-space overlay quaternions merged after the idle motion (`existing *
  overlay`, matching stable's shared move() map order: idle then overlay).
  Their stable oracle with idle extras (`overlay-reference.mjs`) gives 29
  rows/4 actions: maxPositionDelta 3.32e-7, maxQuatOneMinusDot 3.06e-6,
  maxCameraRiseDelta 0, all finite, zero warnings. Regressions: Wave idle
  13/13, procedural idle 12/12, lighting 15/15 (prop pixels 137/84/126/7),
  Light R13/13, E9/9, production props 9/9 and procedural 7/7 pass; every
  action overlay sampled on Idle1 (procedural, wave, bow, trace, listen, spin)
  now shares the Idle1 breathing/neck/gaze overlay. Round 259 wires
  the existing stable `thoughts.js`
  `articulation(audio,levels)` mouth-energy interpolation into the GPU
  expression path: `setSpeechMouth(v)` (clamped 0...86) feeds the
  `uExprMouth` uniform and is maxed with the procedural action's mouthOpen;
  app.js calls it each tick from `speaking` + decoded audio levels. GPU audit:
  8/8 checks, idle mouth 0/.2/.5/.86 changes 0/77/97/111 pixels (max delta
  up to59), speech 0.5×base keeps procedural mouth at base .6015 while
  speech base+.2 raises it to .8015; stable articulation interpolation tested
  to return 15/39 at t=.5 and 0 when paused/ended/absent. Round 260 exposes
  production diagnostics `stage.dataset.gpuIdleGaze` and
  `stage.dataset.gpuSpeechMouth` from `getIdleGaze()`/`getSpeechMouth()`; the
  fresh production page was observed with `gpuIdleGaze=0.000,0.000`,
  `gpuSpeechMouth=0`, `gpuClip=Idle1`. Round 261 found why the production
  page did not reflect Round257/259 setters: the `render-backend.js`
  `WebGL2Backend` adapter did not forward `setIdleGaze/getIdleGaze`,
  `setSpeechMouth/getSpeechMouth`, `setIdleSwayEnabled/getIdleSwayEnabled`,
  `localPose` or `worldPose`; optional chaining silently skipped the calls.
  The adapter now delegates these methods/getters to the raw view. Production
  synthetic-pointer end-to-end audit (real PointerEvents carrying client
  coordinates): pointermove delivered, `goal=0.555,-0.311`, app smoothed
  gaze `0.521,-0.298`, GPU getter and immediate post-setter getter both
  `0.521,-0.298`; a second hit-target event moved app/GPU gaze to
  `-0.336,0.757` with goal `-0.355,0.780`. `stage.dataset.gpuGazeGoal` and
  `gpuGazeApp`/`gpuGazeImmediate` expose the diagnostic chain; this closes
  the production pointer-gaze wiring bug. Round 262 verifies speech mouth
  end-to-end in that same production page with the real UI button
  `试听合成语音`: after synthesis the app entered listen/idle with the
  synthesized audio, `stage.dataset.gpuSpeechMouth` went nonzero for 12 sampled
  frames between t=5.8s and 8.6s (values 0.01557...0.86, max 0.86), and
  `gpuExpression` mouth matched every sampled value exactly (e.g.
  0.071745 -> 0.072, 0.637590 -> 0.638, 0.86 -> 0.860). No warnings occurred.
  This confirms the decoded-audio articulation now drives the production GPU
  mouth uniform, not just the direct-view harness.
  Light R's `r_mis_beam` warning/release layers now also honour their authored
  `texDiv`/`texDivMult` flipbook-cell transforms and independent mask UVs;
  Light E target `sparks` now selects a single authored cell from its 2×2
  sheet. Rounds 157–186 extended sprite and mesh UV support across forms.
  Round 269 covers static mesh divisors and signed native mask axes.

**Historical candidate evidence index (Round 268)**
`evidence/final-candidate-round268.json` records the earlier build with
17 reports all `passed=true`, including Idle1 sway/gaze analytic audit,
point-shape audit, Idle/Q and W/E/R exploratory visual QA, speech-mouth GPU
and production end-to-end runs, production pointer-gaze end-to-end run,
procedural/wave/companion idle-overlay stable parity, lighting/R/E regressions,
fresh production pure-WebGL2 8/8, production props 9/9 and procedural 7/7,
plus the Round 267 native transparent-output audit. It also records the exact
`lib/client.js`, `lib/desktop.js`, `lib/gl-desktop.js`, `lib/host.js` sizes and
SHA-256 hashes and its state audit (stable changed=0, mirror
different=0). The report is explicitly `published:false` and
`goalPhase:'active'`: 1.2.1 remains a release candidate, not a release, with
exact engine PRNG/emission scheduling, final human art sign-off, native
Vulkan/RT and final release approval still open.
