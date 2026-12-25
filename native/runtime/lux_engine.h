#pragma once
#include "lux_animation.h"
#include "lux_assets.h"
#include "lux_vfx.h"
#include <d3d12.h>
#include <dxgi1_6.h>
#include <wrl/client.h>
#include <memory>
#include <string>
#include <vector>

struct CapturedFrame {
    int width = 0, height = 0;
    std::vector<uint8_t> ldrRgba;
    std::vector<float> hdrRgba; // decoded RGBA16F scene values when requested
    std::vector<float> additiveHdrRgba; // independent additive-light RGBA16F buffer (alpha stores the distortion field)
    int litPixels = 0, semiTransparent = 0, opaquePixels = 0;
    uint32_t centerRgba[4] = {0, 0, 0, 0};
    uint32_t maxLdr[4] = {0, 0, 0, 0};
    double meanLuminance = 0.0;
    float maxLdrRgb = 0.0f, maxHdrRgb = 0.0f, maxHdrR = 0.0f;
    float maxAdditiveHdrRgb = 0.0f;
    int hdrAboveOnePixels = 0;
    float centerHdr[4] = {0, 0, 0, 0};
    float dxrMin = 1.0f, dxrMax = 1.0f, dxrMean = 1.0f;
    int dxrSamples = 0, dxrOccludedPixels = 0;
    std::vector<float> dxrValues;
};

struct AttachmentSample {
    uint32_t fx;
    int node;
    Vec3f origin;
    float time;
    bool event;
};
struct RenderFrameDesc {
    ID3D12Resource* backBuffer=nullptr; // borrowed composition target, PRESENT on entry and exit
    float readingTime=-1.f; // elapsed Reading seconds, independent of Idle1 loops
    float pageTime=-1.f; // optional independent animation seek for captures
    float readingWeight=1.f;
    bool wardOrb=true;
    std::string readingView; // optional inspection camera for stills
    bool snapshot=false; // optional diagnostic copy on GPU, mapped only at shutdown
    std::vector<uint32_t>* emitted = nullptr; // optional audit of the actual compiled draw stream
    CompiledVfx* inspectGeometry = nullptr; // optional QA readout before upload
    int isolateSkinEmitter = -1; // optional QA isolation for skinned overlays
    int isolateSurface = -1; // optional QA isolation of sphere and heat passes
    int particleKind = -1; // optional isolation of a particle family in QA captures
    bool rawEmitters = false; // inspect source layers before desktop visibility filters
    bool clientEvents = false; // opt into action playback separately from manual VFX probes
    bool portrait = true,angryR = false;
    float zoom = 1; // manual lens multiplier, separate from timed effects
    bool frameCharacter = true;
    bool childEffects = true;
    bool showcase = false; // local preview with a target, independent of raw graph probes
    bool lighting = true;
    float mountTime = -1.f; // negative means use the caller's VFX clock
    bool vfxEnabled = true;
    bool materialOverrides = true; // MatOverride material-animation pass on character submeshes
    bool statefulVfx = true; // persistent emitter slots/live particle lists for sprite/ground/mesh VFX
    bool eventInstances = false; // R46 live Skin7 particle/visibility instance state machine (window path)
    const std::vector<uint32_t>* vfxFx = nullptr;
    float vfxTime = 0.0f;
    float exposure = 1.0f;
    float bloomStrength = 0.85f;
    float bloomThreshold = 1.0f;
    float vfxSoftness = 0.10f;
    float vfxGain = 1.15f;
    bool useBindPose = false;
    float globalTime = 0.0f;
    bool dxrEnabled = true;
    float dxrStrength = 0.70f;
    bool disableAngryZoom = false; // offline raw-camera inspection only; window playback keeps the authored gesture
    bool antialias = true; // full-resolution FXAA resolve of the tone-mapped RGBA output
    float facingYaw = 0.f; // additional character yaw in degrees; 0 faces camera, + turns screen-right
};

struct RenderStats {
    bool pbrMaterial=false; // R35 auxiliary albedo/normal/roughness/metallic maps active
    bool actorRootAnchored=false; // R38 stationary presentation action Root translation pinned
    bool danceGhostOffsetRecorded=false;
    float danceGhostLocalZ=0.f; // negative is behind in native character space (R38)
    float danceGhostWorldZ=0.f; // after facing yaw, diagnostic only
    float weaponHandGap=0.f; // R40 staff-socket/right-hand rigid grip diagnostic (world units)
    int actionFx = 0, missingFx = 0, unboundBones = 0, activeSounds = 0, mountInstances = 0, hiddenPrimitives = 0, portraitBeams = 0, portraitMeshes = 0;
    int eventAlive = 0, eventRendered = 0, eventStartsTotal = 0, eventStopsTotal = 0, eventHiddenBits = 0;
    uint32_t eventVisibilityMask = 0;
    int bookTriangles=0,wardFx=-1,wardDraws=0;
    float pageFrame=-1.f,gripError=0;
    Vec3f wardAnchor{},wardTint{};
    float coverContact[2]={}; // captures only, signed as fractions of the open width
    bool measuredContact=false;
    int characterDraws = 0, characterIndices = 0;
    int overlayDraws = 0;
    int materialOverridePrimitives = 0, materialOverrideDraws = 0, materialOverrideRecords = 0;
    int slotVfxSystems = 0, slotVfxSlots = 0, slotVfxActiveSlots = 0, slotVfxLiveParticles = 0, slotVfxSpawned = 0, slotVfxRestarts = 0;
    int overlayTargetMisses = 0, overlayTargetMatchedRecords = 0;
    int vfxDraws = 0, vfxVertices = 0, vfxSkinRecords = 0;
    int danceGhostDraws = 0, danceGhostLeftDraws = 0, danceGhostRightDraws = 0;
    int danceGhostFrames = 0; // frames where original action-event skin layers actually drew dancers
    int vfxRecordsCompiled = 0; // includes every record emitted from original systems
    int vfxSystems = 0;
    double cpuCompileMs = 0.0;
    float maxHdr = 0.0f;
    int spellSystems=0, childSystems=0, childSockets=0, boundParticles=0, rimDraws=0;
    int playOrbDraws=0, playOrbVertices=0; // upper mount on a free-flight track
    bool playOrb=false;
    float pixelsPerUnit=0;
    float stageAnchorX=0, stageAnchorY=0; // projected cameraTarget in normalized device coordinates
    // Tight projected bounds of the actual skinned character vertices for this
    // frame (normalized frame coordinates, origin top-left). Interactive UI and
    // OS hit-testing follow the character, never the large transparent stage.
    bool characterBoundsValid=false;
    float characterLeft=0.f,characterTop=0.f,characterRight=1.f,characterBottom=1.f;
    float rootY=0, pelvisY=0; // un-framed skeleton height diagnostics (metres in model/world space)
    bool antialias=false;
    float facingYaw=0.f, footLX=0.f, footLY=0.f, footLZ=0.f, footRX=0.f, footRY=0.f, footRZ=0.f;
    // Rendered-space gait diagnostics: ankle origin plus actual lowest skinned
    // sole vertices, both in fixed camera pixels (native physical width).
    float footLScreenPx[2]={}, footRScreenPx[2]={}, soleL[3]={}, soleR[3]={}, soleLScreenPx[2]={}, soleRScreenPx[2]={};
    int soleLVertex=-1, soleRVertex=-1;
    // R27 raw toe-tip anchors: actual skinned vertices dominated by the native
    // L_Toe / R_Toe joint, choosing the most forward authored vertex in bind
    // pose. Tracked in the same oriented rendered space as ankles/soles.
    float toeL[3]={}, toeR[3]={}, toeLScreenPx[2]={}, toeRScreenPx[2]={};
    int toeLVertex=-1, toeRVertex=-1;
    float cameraFit=1.0f, cameraZoom=1.0f;
    bool dxrDispatched = false;
    int dxrWidth = 0, dxrHeight = 0;
};

struct VfxFrameStats {
    CompiledVfx compiled;
    RenderStats render;
};

struct EngineConfig {
    int width = 512, height = 512;
    std::string assetsDir,bookPath;
    bool wardProbe=false;
    std::string adapterPreference; // "auto"/empty, "nvidia", or "amd"
    bool debugLayer = false;
    bool verbose = false;
};

// R46: one fired ParticleEventData pair. `instance` is the persistent VfxSlotRuntime key;
// bornWall is the animator wall clock at spawn. Natural lifetime is derived from raw emitters.
enum ParticleEventStopReason : uint8_t { ParticleEventAlive=0, ParticleEventEndFrame=1, ParticleEventLoopEnd=2, ParticleEventClipStop=3, ParticleEventNaturalEnd=4 };
struct ParticleEventInstance {
    uint32_t instance=0;
    uint64_t generation=0,eventIndex=0;
    int clip=-1,fx=-1,node=-1;
    uint32_t eventId=0,trackHash=0,flags=0;
    double bornWall=0.0,endedWall=-1.0,lastAge=0.0;
    bool alive=true,anchored=false;
    Vec3f birthAnchor{};
    uint8_t stopReason=ParticleEventAlive;
};
struct EventRuntimeStats {
    uint64_t starts=0,endFrameStops=0,loopStops=0,clipStops=0,naturalEnds=0,unresolvedStarts=0,visibilityStarts=0,instancesCompiled=0;
    uint32_t visibilityMask=0;
};

class NativeEngine {
public:
    NativeEngine();
    ~NativeEngine();
    NativeEngine(const NativeEngine&) = delete;
    NativeEngine& operator=(const NativeEngine&) = delete;

    void init(const EngineConfig& config);
    void loadForm(const std::string& form);
    void renderFrame(const RenderFrameDesc& desc, CapturedFrame* capture = nullptr, bool wantHdrReadback = false);
    void readWindowSnapshot(CapturedFrame& frame);
    void waitIdle();
    ID3D12Device* d3dDevice() const;
    ID3D12CommandQueue* commandQueue() const;

    bool readingAvailable() const;
    AnimationPlayer animator;
    ModelPack model;
    ActionPack actions;
    MaterialPack materialPack;
    EmissionPack emission;
    AnimationBlendTable animationBlends; // R39 original Skin7 graph blend rules
    VfxSlotRuntime slotRuntime;
    std::vector<ParticleEventInstance> eventParticles; // live only
    std::vector<ParticleEventInstance> eventHistory;   // bounded retired audit trail
    uint32_t eventVisibilityMask=0;
    uint32_t nextEventInstance=0x50000000u;
    EventRuntimeStats eventRuntimeStats;
    void syncEventInstances();
    ShoulderGuide fireShoulders[2];
    DarkWings darkWings;
    std::vector<AttachmentSample> attachments;
    std::vector<uint32_t> globalIndices;
    std::vector<Mat4f> world;
    PortraitCast lastCast;
    bool usedPortrait = false;
    VfxPack vfx;
    MotionPack motion;
    ProbabilityPack probabilityPack;
    ProbabilityShapePack probabilityShapePack;
    TrailKindPack trailKindPack;
    PalettePack palettePack;
    AtlasPack atlas;
    bool emitterPalettesEnabled = true;
    bool emitterWingPalettesEnabled = true;
    std::string currentForm;
    EngineConfig cfg;
    std::string adapterName;
    uint32_t vendorId = 0, deviceId = 0;
    int raytracingTier = 0;
    bool raytracingSupported = false;
    // Hardware support and permission to dispatch are different on the
    // integrated adapter that repeatedly returned DXGI_ERROR_DEVICE_HUNG.
    bool dxrDispatchBlocked() const {return vendorId==0x1002&&deviceId==0x164e;}
    bool dxrFunctional = false;
    std::string dxrStatus;
    uint64_t frameCounter = 0;
    RenderStats lastStats;
    Vec3f cameraPos{0.0f, 1.50f, 3.75f};
    Vec3f cameraTarget{0.0f, 0.95f, 0.0f};
    Vec3f camRight{1, 0, 0}, camUp{0, 1, 0}, camForward{0, 0, 1};
    Mat4f view, proj, viewProj, invViewProj, lastFrameVP;

    struct Impl;
private:
    std::unique_ptr<Impl> impl;
};
