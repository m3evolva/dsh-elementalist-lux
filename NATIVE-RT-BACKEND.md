# Native ray-tracing backend decision (1.2.1, started Round 56)

The user explicitly allowed adding a native D3D12/Vulkan backend and clarified that real-time rendering super-resolution is wanted. This permits a real hardware ray-tracing path in principle. Nothing in this document means the production app already renders with ray tracing; the current WebGL2 renderer remains the only integrated renderer.

## Round 57 direction update — do not downgrade DXC; WebGL boundary first

The user instructed: do not use an older compiler version; if native smoke still fails, first encapsulate WebGL behind a renderer boundary, then build independent OpenGL and Vulkan backends.

- Current Windows SDK DXC **1.9.2602.17** compiled the smoke library, but `ID3D12StateObject` collection creation rejected it with `E_INVALIDARG`. A small diagnostic D3D12/DXR smoke was attempted; it did not produce a frame and was removed from the active tree. No verified native ray-traced output exists.
- An older DXC release was briefly downloaded for a compatibility test, per the investigation before this instruction. The user then explicitly prohibited old versions. It was not used for a successful build or production artifact and the downloaded directory was deleted. Production/build scripts must not fall back to old DXC.
- Per user direction, the next planned work is **WebGL2 encapsulation first** (`RENDER-BACKENDS.md`, `src/render-backend.js`), then independent **OpenGL**, then **Vulkan** backends behind that contract. The D3D12/DXR smoke and backend integration are paused rather than downgrading the toolchain. The reachable native D3D12/DXR *capability probe* from Round 56 remains as diagnostic tooling only.
- Hardware ray tracing and real-time upscaling remain not implemented. No release claim changes.

## Chosen primary backend: Windows D3D12 + DXR

1. D3D12/DXR is the primary candidate because the app is Electron on Windows and the validated vendors expose a D3D12 path: NVIDIA RTX and AMD RDNA2+. Intel Arc is excluded from the target matrix by user request. The app already chooses adapters through DXGI/Chromium.
2. DXR 1.1 is the minimum integration target. Tier 1.2 is detected when a driver reports it but is not required. Non-RT adapters and software WARP must be excluded from hardware-RT advertisement and continue using the WebGL2 raster path.
3. Vulkan RT is not implemented in this round. It remains a possible optional backend later; writing D3D12/DXR first avoids maintaining two unfinished RT stacks.
4. The native backend must be optional and capability-gated. Default WebGL2 rendering and the stable 1.2.0 installation remain untouched.

## Implemented foundation: native D3D12/DXR capability probe

`native/lux-dxr-probe.cpp` is a read-only native helper. It enumerates DXGI adapters, creates a D3D12 device on each, queries D3D12 options5 ray-tracing tier, options7 mesh-shader tier and UMA architecture, and prints one JSON object. It does not render the pet, does not read game files and does not alter driver settings.

Build with MSVC and Windows SDK 10.0.26100:

```powershell
.\native\build-dxr-probe.ps1
.\native\build\lux-dxr-probe.exe
```

Host result (`evidence/dxr-probe-round56.json`):

| DXGI index | Adapter | Vendor/Device | D3D12 feature level | DXR tier | Hardware RT | Mesh shader | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | NVIDIA GeForce RTX 5090 D | 4318 / 11143 | 12_0 | 1.2 | true | 1 | discrete, ~33.7 GB dedicated |
| 1 | AMD Radeon(TM) Graphics | 4098 / 5710 | 12_0 | 1.1 | true | 1 | integrated UMA |
| 2 | NVIDIA GeForce RTX 5090 D | 4318 / 11143 | 12_0 | 1.2 | true | 1 | duplicate DXGI enumeration |
| 3 | Microsoft Basic Render Driver | 5140 / 140 | 12_0 | 1.1 | false | 1 | software WARP; must not count as hardware RT |

The probe found hardware DXR capability on both physical adapters. This is a capability result only: **no ray-traced frame has been rendered or integrated yet**. Validation scope is NVIDIA + AMD only; Intel is excluded and no longer a pending matrix item.

## Integration plan (not yet done)

1. Native DXR smoke renderer: a tiny native-only test scene producing a known output, validating acceleration structures, state-object pipeline, SBT and readback on NVIDIA and AMD.
2. Decide the cross-API handoff. The realistic Electron integration is an isolated native render process producing a transparent RGBA layer, with GPU readback/shared-memory transfer to the WebGL2 compositor; avoid pretending cross-API shared textures are trivial. Measure latency and bandwidth before selecting the final handoff.
3. Add a backend setting: `WebGL2 raster` (default) / `D3D12 DXR (experimental)` with capability gating. A native backend may cover ray-traced lighting/reflections initially; calling it a full replacement before character, animation, ten-form VFX and effects are present would be false.
4. Real-time upscaling: an internal vendor-neutral realtime Lanczos2 spatial upscaler is implemented in the WebGL2 raster path with per-frame upscaled output; 100/125/150% internal scale is separate supersampling. DLSS/FSR2/3 must not be claimed without actual native SDK integration. No vendor SDK upscaler is implemented or claimed.
5. Only after both rendering paths and quality gates exist can the app advertise hardware ray tracing and real-time super-resolution.

## Status

- Native D3D12/DXR probing: implemented and run on NVIDIA + AMD; WARP classified separately.
- Hardware ray-traced rendering: **not implemented**.
- Vulkan RT: **not implemented**.
- Real-time super-resolution: **not implemented** (only internal supersampling exists).
- Production renderer: still pure WebGL2 raster. 1.2.1 remains not publishable.
