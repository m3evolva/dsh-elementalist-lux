#pragma once
#include "lux_assets.h"
#include "lux_math.h"
#include "lux_emission.h"
#include "lux_dark_wings.h"
#include <map>
#include <array>
#include <cstdint>
#include <vector>
#include <unordered_map>

struct VfxGpuVertex {
    float pos[3];
    float color[4];
    float uv[2];
    float maskUv[2];
};

// Only these spell passes use analytic coverage. The sphere stores a
// world-space center/radius and the emitter's local texture axes.
struct SpellSurface {
    enum Kind { Regular, Globe, Belt, Bubble, Aura, Lens, Beam, Heat, Impact, Front, FrontHeat };
    Kind kind=Regular;
    Vec3f center{},x{},y{},z{};
    float radius=0;
};
struct VfxDrawRec {
    uint32_t firstVertex = 0, vertexCount = 0;
    int texture = -1, mask = -1, blend = 3;
    int kind = 0;
    int emitterIndex = -1;
    int sourceFx = -1;
    float depth = 0.0f;
    float paletteRow = -1.0f;   // >= 0: sample original gradient palette at this normalized row
    SpellSurface surface;
    bool collarGlow=false;
};

struct VfxSkinRec {
    enum class LightLayer { Other, Glint, Spectrum };
    LightLayer light=LightLayer::Other;
    int texture = -1, mask = -1, blend = 1;
    int emitterIndex = -1, sourceFx = -1;
    bool ghost = false; // original dance_avatar dancer copied at its authored skeletal offset
    float ghostOffset[3] = {0, 0, 0}; // world-space offset in metres (raw location * compile unitScale)
    float color[4] = {1, 1, 1, 1};
    float uvScale[2] = {1, 1};
    float uvOffset[2] = {0, 0};
    float maskScale[2] = {1, 1};
    float maskOffset[2] = {0, 0};
    uint32_t targetStart = 0, targetCount = 0;
};

struct CompiledVfx {
    std::vector<VfxGpuVertex> vertices;
    std::vector<VfxDrawRec> draws;
    std::vector<VfxSkinRec> skin;
    uint32_t recordCount = 0, skippedNoTexture = 0, skippedLifecycle = 0, skippedAlpha = 0;
};

struct VfxCompileCamera {
    Vec3f pos{0, 1.5f, 3.75f};
    Vec3f right{1, 0, 0};
    Vec3f up{0, 1, 0};
    Vec3f forward{0, 0, 1};
};

// Orthographic portrait camera for the requested R pass. World-space vertices
// feed the same native HDR, depth, and DXR paths as the rest of the scene.
struct PortraitCast {
    Mat4f viewProj;
    VfxCompileCamera camera;
    Vec3f origin, body, axis, across, normal;
    float range=0, direction=0, compression=0, unit=0, enter=0, ringScale=0, shrink=1;
    bool spin=false,angry=false;
    float magnification=1;
};
namespace luxvfx {
PortraitCast computeCast(float time,int width,int height,const Mat4f& weapon,const Mat4f& body,bool angry=false,float pixelsPerUnit=0);
Vec3f castPlane(const PortraitCast& cast, Vec3f local);
}

// Actual animated Fire_Body vertices along the inner and outer collar prongs.
struct ShoulderGuide {
    Vec3f base,mid,tip,across;
    bool valid() const {return length(tip-base)>1e-4f && length(across)>.1f;}
    Vec3f at(float t)const{
        Vec3f bend=mid-(base+tip)*.5f;
        return base+(tip-base)*t+bend*(4*t*std::max(0.f,1-t));
    }
};
// Only persistent Staff_Orbs meshes inherit the end piece's transform.
// Keep glows, leaves and lightning on their own billboard/orbit rules.
struct StaffEnd {
    int socket=-1, tipNode=-1, joint=-1, mesh=-1;
    Mat4f basis;
    void pose(const std::vector<float>& palette){
        std::copy_n(palette.data()+16*joint,16,basis.m);
        basis.m[3]=basis.m[7]=basis.m[11]=0; // socket already provides position
    }
};
struct VfxCompileOptions {
    const StaffEnd* staff=nullptr;
    float shieldRadius=0;
    bool lightCollar=false,stormCollar=false;
    const DarkWings* darkWings=nullptr;
    const ShoulderGuide* shoulder=nullptr; // paired, in the same order as the mirrored SKN
    const PortraitCast* cast = nullptr;
    bool castMeshes = false;
    bool onStage = false;
    float floorScale = 1.f;
    Vec3f anchor{0, 0, 0};
    // All ten packed models have the same measured SKN-to-model scale.
    float unitScale = 0.008075f;
    uint32_t instance = UINT32_MAX;
    const EmissionPack* emission = nullptr;
    const std::vector<std::pair<float,Vec3f>>* history = nullptr;
    uint32_t maxParticles = 256;
    bool includeSkin = true;
    bool includeParticles = true;
    bool usePersistentEmission = true;
    uint32_t excludeKindsMask = 0; // bit N excludes KIND_* N from the stateless compiler (stateful slot path owns them)
};

// Persistent stateful emitter-slot runtime (native D3D12 path).
// Unlike compileSystem(time), these slots keep emitter age, restart generation, live particle lists,
// per-particle birth/lifetime/seed and the parent-bone world anchor sampled at birth.
struct VfxSlotParticle {
    float birth = 0.0f;       // emitter-local birth time
    float life = 1.0f;
    uint32_t seed = 0;        // stable particle seed for raw probability/motion tables
    Vec3f anchor{0.0f, 0.0f, 0.0f}; // parent-bone world transform sampled when the particle was born
};
struct VfxEmitterSlot {
    bool initialized=false, active=false;
    float lastLocal=0;
    uint64_t nextBirth=0;
    Vec3f lastAnchor{};
    std::vector<VfxSlotParticle> live;
    uint64_t lastFrame=0;
};
struct VfxSlotStats {
    int systems=0, slots=0, activeSlots=0, liveParticles=0, spawned=0, restarts=0;
    int prewarmed=0, parentAnchoredParticles=0, paletteDraws=0, boundParticles=0;
    int children=0, childSockets=0, cycleSkips=0;
};
struct ChildInstance {
    uint32_t emitter, seed, edge;
    Vec3f position;
    float age;
};
struct VfxSlotRuntime {
    std::unordered_map<uint64_t,VfxEmitterSlot> slots;
    std::vector<ChildInstance> pending;
    struct TrailHistory { uint64_t frame=0; std::vector<std::pair<float,Vec3f>> samples; };
    std::unordered_map<uint32_t,TrailHistory> histories;
    struct ChildId { uint32_t id; uint64_t frame; };
    std::map<std::array<uint32_t,4>,ChildId> instances;
    uint32_t nextChild=0x80000000u;
    uint64_t frame=0;
    VfxSlotStats stats;
    void reset();
    void beginFrame();
    void endFrame();
    void sampleAnchor(VfxCompileOptions& opt,float age);
    uint32_t childId(uint32_t parent,const ChildInstance& child);
    // Advance one active FX instance and append geometry for raw sprite/ground/mesh emitters.
    // Other kinds are left to compileSystem with excludeKindsMask set by the caller.
    void advanceAndAppend(const VfxPack& pack, uint32_t fxIndex, float age, const Vec3f& anchor,
                          const VfxCompileCamera& camera, const VfxCompileOptions& opt,
                          const MotionPack* motionPack, const ProbabilityPack* probabilityPack,
                          const ProbabilityShapePack* probabilityShapePack, CompiledVfx& out);
};

struct float4Like { float x = 1, y = 1, z = 1, w = 1; };

namespace luxvfx {
constexpr float kUnit = 0.01f;
constexpr int KIND_SPRITE = 0, KIND_GROUND = 1, KIND_MESH = 2, KIND_TRAIL = 3, KIND_BEAM = 4, KIND_SKIN = 5, KIND_MATERIAL = 6;

float4Like evalCurve4(const VfxPack& pack, uint32_t curveIndex, float t);
CompiledVfx compileSystem(const VfxPack& pack, uint32_t fxIndex, float time,
                          const VfxCompileCamera& camera,
                          const VfxCompileOptions& options = {},
                          const MotionPack* motionPack = nullptr,
                          const ProbabilityPack* probabilityPack = nullptr,
                          const ProbabilityShapePack* probabilityShapePack = nullptr,
                          const TrailKindPack* trailKindPack = nullptr);
void sortFarToNear(CompiledVfx& compiled, const Vec3f& cameraPos);
}
