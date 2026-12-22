# Renderer backend boundary

Round 57 adds the first real renderer abstraction requested after native DXR smoke validation did not succeed. The production UI no longer imports `gl-character-view.js` and no longer reads `.gl` from the returned renderer. It calls `createRenderBackend()` in `src/render-backend.js` and consumes only the backend-neutral API below.

## Contract (version 1)

| Member | Meaning |
| --- | --- |
| `id` | `webgl2` for the implemented backend |
| `apiVersion` | integer contract version |
| `clips` | available authored clip names |
| `duration(name)` | clip duration in seconds |
| `renderFrame(name,t,fx,useRim,useDistort,usePersistent,clock)` | draw one frame |
| `adapterInfo()` | backend/renderer/vendor/version/error/capabilities summary for diagnostics |
| `capabilities` | read-only advertised capabilities; currently HDR true, hardware RT false, realtime upscaling false |
| `diagnostics` | read-only counters/last-frame data used by validation |
| `destroy()` | release this backend's GPU resources |

Renderer creation request:

```js
await createRenderBackend({
  backend: 'webgl2', // only implemented backend
  canvas, arrayBuffer, image, form,
  powerPreference: 'default' | 'high-performance' | 'low-power'
})
```

The WebGL2 implementation lives in `gl-character-view.js` and is adapted by `WebGL2Backend` in `render-backend.js`. It remains the only integrated renderer. `RENDER_BACKENDS` explicitly reports `opengl`, `vulkan` and `d3d12` as `implemented:false`; requesting them throws rather than silently falling back to WebGL.

## Planned independent backends

1. **WebGL2 encapsulation (this round):** stable UI boundary, no functional change to renderer output.
2. **OpenGL backend:** separate implementation/adapter behind the same contract; likely a native helper or ANGLE/native OpenGL process, with its own capability probe and GPU resource lifetime. No OpenGL implementation is claimed yet.
3. **Vulkan backend:** independent implementation with explicit physical-device selection, validation layers during development and its own shader/pipeline cache. Optional Vulkan ray tracing belongs inside this backend only if implemented and tested. No Vulkan implementation is claimed yet.
4. D3D12/DXR remains an investigated native option, not a working renderer. The earlier smoke attempt failed; work is paused per user direction rather than downgrading the compiler.

The UI must not branch on backend-specific shader state. A backend may be selected only if its entry in `RENDER_BACKENDS` is implemented and its runtime capability probe succeeds. Unsupported hardware must keep the current WebGL2 backend. Release acceptance needs actual per-backend and per-vendor tests; this document is a roadmap, not evidence of delivery.

## Round 58 independent native wrappers

First independent wrappers now exist under `native/` and are reachable through Electron's diagnostics-only `luxHost.nativeGpuProbes()`:

- `lux-gl-probe.exe` creates a real WGL OpenGL4.6 context on the host NVIDIA adapter and passes a native clear/swap/readback smoke.
- `lux-vulkan-probe.exe` uses a dynamically loaded Vulkan loader and current Khronos headers to enumerate both NVIDIA and AMD devices plus ray-tracing extensions/features. It does not create a logical device or render a frame yet.
- `lux-dxr-probe.exe` remains capability-only.

These are **probes/wrappers, not registered rendering backends**. `RENDER_BACKENDS.opengl.implemented` and `.vulkan.implemented` remain false. The next step is an offscreen OpenGL renderer matching the contract (not just `glClear`), then integration/harness parity and independent Vulkan work. See `native/README.md`.
