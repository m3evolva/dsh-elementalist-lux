# GPU compatibility and quality controls (1.2.1 development)

This document records implemented behavior, not marketing capability claims. 1.2.1 is not publishable yet.

## Renderer

The production character and VFX output is WebGL2 only (no Canvas2D fallback). On Windows Electron uses ANGLE over D3D11; the shaders are GLSL ES 3.00 and do not use vendor-only extensions. The original GLB textures and HDR/ribbon/sprite/mesh paths are uploaded to the selected process GPU.

## GPU preference

Settings → Desktop exposes `GPU preference`:

- `Auto`
- `High performance / discrete` → Electron `force_high_performance_gpu`
- `Low power / AMD iGPU` → Electron `force_low_power_gpu` (only the AMD integrated adapter is in validation scope)

The choice is persisted in `<userData>/gpu-preference.json`. Electron reads it before app readiness and passes the native DXGI preference switch. Chromium/DXGI selects a process-wide adapter, so a running context cannot be moved safely: after changing the setting the UI shows `restart to apply` and a `Restart ElemeLux to apply GPU preference` button. A stale renderer preference is synchronized from the main-process requested value after restart. Windows per-app graphics settings can override the requested preference.

The renderer exposes actual diagnostics on `#stage.dataset`: `gpuRenderer`, `gpuVendor`, `gpuPower` (active process preference), `gpuScale`, `gpuBuffer`. `window.luxHost.gpuInfo()` exposes the adapter inventory and Chromium feature status. The UI displays the actual ANGLE renderer string.

### Verified on this host (Round 55)

| Setting | Actual process adapter | Physical ids | Result |
| --- | --- | --- | --- |
| High performance | NVIDIA GeForce RTX 5090 D, ANGLE D3D11 | vendor 4318 / device 11143 | WebGL2 render + settings/scale tests pass, GL error0 |
| Low power | AMD Radeon(TM) Graphics (integrated), ANGLE D3D11 | vendor 4098 / device 5710 | production pure-WebGL2 app 8/8 pass, GL error0 |
| Auto | host default selected NVIDIA RTX 5090 D | — | initial and restored Auto states pass |

Validation and support scope is **NVIDIA + AMD only**. Intel GPUs are explicitly excluded and are not a target, supported configuration or pending validation item. The host has physical NVIDIA and AMD adapters, both with actual process restart evidence. See `evidence/gpu-settings-round55.json`, `evidence/process-high-round55-runtime.json`, `evidence/process-low-round55-runtime.json`, and `evidence/pure-webgl-round55-amd-runtime.json`.

## Render scale (vendor-neutral supersampling)

Settings → Desktop → `Internal render scale` cycles 100% / 125% / 150%. CSS remains 440×440 while the WebGL2 drawing buffer grows:

- 100% → 650×650
- 125% → 813×813
- 150% → 975×975

This is internal supersampling/downsampling for cleaner edges; it is **not** NVIDIA DLSS, AMD FSR, any other vendor SDK upscaler or hardware ray tracing. It was exercised through the live settings UI on NVIDIA with nonzero animated pixels and GL error0 at each size. 150% increases GPU fill-rate and HDR target memory proportionally. Evidence: `evidence/gpu-settings-round55.json` plus `evidence/gpu-render-scale-125-round55.png` / `-150-round55.png`.

## Realtime spatial upscaler (implemented, app-authored)

Settings→Desktop `Realtime spatial upscale` renders at 75/67/50% internal resolution and resolves to the full output via a 4×4 Lanczos2 kernel in linear HDR, then tonemaps while preserving alpha. Actual Electron tests on the production backend show output650 with internal488/436/325 respectively, GLerror0, continued animation and no exceptions (`evidence/realtime-upscale-round61.json`). The standalone transparent shell also accepts launch-time `LUX_GPU_SCALE=.5` and passed its8-check suite with half-size internal unit scale (`evidence/shell-upscale-round72.json`).

This is a single-frame realtime spatial upscaler implemented in this project, independent of vendor SDKs and not DLSS or FSR. It is not temporal reconstruction and not a hardware ray-tracing feature.

## Not implemented / not claimed

- **Hardware ray tracing:** not supported by WebGL2 and not yet rendered by the app. An RTX GPU being present does not make the WebGL2 renderer a ray tracer. Following explicit user permission in Round 56, a native D3D12/DXR capability probe now exists and confirms DXR on the host's NVIDIA and AMD adapters, but no native ray-traced renderer is integrated yet. See `NATIVE-RT-BACKEND.md`; it must not be advertised as supported until an actual frame path exists.
- **Vendor SDK upscalers (DLSS / FSR):** cannot be called from standard WebGL2. No claim of support is made. The project implements its own internal supersampling and realtime Lanczos2 spatial upscaler.
- **High-resolution capture:** "super-resolution capture" has not been implemented; this round adds live internal render scaling only and needs clarification if separate high-resolution screenshot/video capture is required.
- **Intel GPUs:** removed from scope by user request. No Intel support, validation or regression item is claimed. The regression matrix is NVIDIA + AMD only.
- Wave now has a complete companion-authored GPU pose on original Idle1 (model-space torso motions, head attention, left-arm analytic IK/hand wave and camera; non-stand-in, not an original game-client Wave clip). Bow/trace/listen/spin also have companion-authored GPU poses. Remaining prop/pose pastimes keep explicit `gpuClipStandin=true` authored-clip routes in `gpu-actions.js`. The six persistent Fire/Dark `i_wings` `VfxPrimitiveArbitraryTrail` records now render as original-data per-point GPU ribbons (audited from both KR/CN clients). Light's provoked/angry Final Spark now uses its own WebGL2 path (axis camera fit, GPU axial beam projection, depth magnification, front-centred impact, circular heat haze), and Light R warning/release beams now apply their authored `texDiv`/`texDivMult` flipbook-cell transforms with independent base/mask UVs. Other trail-kind usage, global flipbook-cell support, general Idle1-only additive details, remaining original VFX (skin overlays, secondary wing UVs) and GPU ports/parity work are tracked in `WEBGL2-REWRITE.md`.
