# WebGL2 effects-engine rewrite

The legacy Canvas2D renderer remains the shipping fallback while the native GPU engine is built. `src/gl-effects.js` is the first isolated stage: a WebGL2 RGBA8 premultiplied pipeline with:

- background/scene textures and an FBO render target (same size as the portrait canvas);
- additive sprite batches (`ONE, ONE`) and standard premultiplied source-over (`ONE, ONE_MINUS_SRC_ALPHA`);
- real triangle-mesh VBOs with per-corner UV and alpha, Euler model matrices and a texture-sampled mesh fragment shader;
- a separate final distortion/refraction pass which samples the scene texture with radial + animated displacement;
- no dependency on Canvas2D compositing for the GL effects themselves.

## Not yet wired / required for completion

This is not yet connected to `app.js` or the emitted profile. It must not be advertised as active. Completing the rewrite needs:

1. GPU particle compiler: convert each native emitter into sprite/mesh draw records using authored curves, textures, blend enum, frame/scroll/spin/velocity, and scene-time state.
2. GPU skinned character renderer or final composite path so distortion can refract the model as well as VFX. Current stage accepts a CPU-rendered background texture and can include it in the FBO scene.
3. Run data for W/dance avatars/R rings; particle trails require ribbon geometry (current core supports oriented quads and mesh VBOs, not ribbons yet).
4. Desktop transparent output validation in Electron with premultiplied canvas alpha; FBO round-trip must not create double-alpha edges over the desktop.
5. Side-by-side regression against the supplied game capture using the same viewport/crop. Do not claim pixel identity without this test.

## Stage 2 — native profile compiler (verified offline)

`src/gl-compile.js` now turns actual extracted native systems into GPU draw records:

- `compileSystem(system(form,key), t, {x,y,scale,...})` follows authored delay, lifetime, rate/count, colour curves, size curves, location/velocity and blend selection;
- ordinary emitters become premultiplied sprite quads; model emitters with a real mesh become triangle-mesh draw records (position/UV/alpha buffer + Euler model matrix); trails become oriented quads with authored velocity direction;
- no arbitrary 1.85 gain or sqrt(count) brightening is applied by this new compiler;
- sample counts on real profiles: Fire r_cas t=.4 → 3 sprites + 3 meshes; Light q_mis t=.25 → 102 sprites; Air e_tar_aoe_green t=.7 → 47 sprites + 2 meshes; Dark i_weapon t=2 → 12 sprites + 1 mesh.

The renderer was also corrected to issue six-vertex fullscreen passes (copies/distortion) and to bind each mesh VBO explicitly before draw. Both modules pass Node syntax checks and the compiler produced records from real effect-data; **neither is imported by `app.js` yet**. The active portable app is still Canvas2D, so the rewrite must be treated as in progress rather than delivered.

## Stage 3 — attempted opt-in Q/E integration (rolled back from shipping app)

An adapter was temporarily wired: hidden WebGL canvas, CPU portrait uploaded as background, Q/E compiled to native GPU draw records while Canvas skipped Q/E. Shader linking was fixed (`pDistort` incorrectly referenced missing VS_DISTORT; fullscreen passes now draw 6 vertices; mesh VBO attributed explicitly). In Electron, WebGL initialized and rendered without JS exceptions, but copying the transparent 2D Canvas into a texture through FBO round-trip did not preserve the complete model pixels (only bright emissive fragments appeared). Changing texture Y orientation/alpha premultiplication did not resolve it. Because a broken visible companion is unacceptable, all app/light/style wiring and `gl-adapter.js` were removed; `app.js`, `light.js`, `style.css`, rebuilt lib and running host were restored to the Canvas2D fallback. `gl-effects.js` and `gl-compile.js` remain isolated, syntax-tested prototypes only. Next attempt should render the character directly into the GL scene (or use a deliberately double-buffered visible Canvas readback pipeline) instead of uploading the CSS-transparent 2D canvas.
