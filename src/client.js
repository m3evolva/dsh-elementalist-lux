// Elementalist Lux 1.2.2: the in-page visual stage is retired.
// The production companion is the independent native D3D12/DXR transparent
// window launched by the Node host. This client entry intentionally creates no
// canvas, WebGL context, 2D context, sprite, or DOM visual stage.
window.__ModuleLoader__.load({
  id: 'dsh-elementalist-lux',
  factory: () => ({
    name: 'elementalistLux',
    inject: ['connection'],
    apply () { /* native-only: no browser visual stage to mount */ }
  })
})
