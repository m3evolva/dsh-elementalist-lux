#include "lux_vfx.h"
#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstring>

namespace luxvfx {

static const float kPi = 3.14159265358979323846f;
static const float kGolden = 2.399963229728653f;
static float clamp01(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
static float fractf(float x) { return x - std::floor(x); }
static float deg2rad(float x) { return x * kPi / 180.0f; }

float4Like evalCurve4(const VfxPack& pack, uint32_t curveIndex, float t) {
    if (curveIndex >= pack.h->curveCount) return {1, 1, 1, 1};
    const VfxCurve& c = pack.curves[curveIndex];
    if (c.keyCount == 0) return {1, 1, 1, 1};
    const VfxCurveKey* k = pack.curveKeys + c.keyStart;
    auto get = [&](uint32_t i) { return float4Like{k[i].v[0], k[i].v[1], k[i].v[2], k[i].v[3]}; };
    if (t <= k[0].time) return get(0);
    if (t >= k[c.keyCount - 1].time) return get(c.keyCount - 1);
    uint32_t lo = 0, hi = c.keyCount - 1;
    while (lo + 1 < hi) {
        uint32_t mid = (lo + hi) >> 1;
        if (k[mid].time <= t) lo = mid; else hi = mid;
    }
    float a = (t - k[lo].time) / std::max(1e-9f, k[hi].time - k[lo].time);
    auto A = get(lo), B = get(hi);
    return {A.x + (B.x - A.x) * a, A.y + (B.y - A.y) * a, A.z + (B.z - A.z) * a, A.w + (B.w - A.w) * a};
}

static VfxGpuVertex makeVertex(const Vec3f& p, const float col[4], float u, float v, float mu, float mv) {
    VfxGpuVertex out{};
    out.pos[0] = p.x; out.pos[1] = p.y; out.pos[2] = p.z;
    out.color[0] = clamp01(col[0]); out.color[1] = clamp01(col[1]); out.color[2] = clamp01(col[2]); out.color[3] = clamp01(col[3]);
    out.uv[0] = u; out.uv[1] = v; out.maskUv[0] = mu; out.maskUv[1] = mv;
    return out;
}

static void appendQuad(CompiledVfx& out, const Vec3f& center, const Vec3f& right, const Vec3f& down,
                       const float col[4], const float uv[4], const float muv[4]) {
    VfxDrawRec r;
    r.firstVertex = uint32_t(out.vertices.size());
    r.vertexCount = 6;
    Vec3f p[4] = {center - right - down, center + right - down, center - right + down, center + right + down};
    float uu[4] = {uv[0], uv[2], uv[0], uv[2]};
    float vv[4] = {uv[1], uv[1], uv[3], uv[3]};
    float mu[4] = {muv[0], muv[2], muv[0], muv[2]};
    float mv[4] = {muv[1], muv[1], muv[3], muv[3]};
    int idx[6] = {0, 1, 2, 1, 3, 2};
    for (int q = 0; q < 6; ++q) {
        int i = idx[q];
        out.vertices.push_back(makeVertex(p[i], col, uu[i], vv[i], mu[i], mv[i]));
    }
    out.draws.push_back(r);
}

struct QuadUv { float uv[4], muv[4]; };

static QuadUv spriteUv(const VfxPack& pack, const VfxEmitter& e, float ageUV) {
    QuadUv q{};
    float offU = e.offset[0] + e.scroll[0] * ageUV;
    float offV = e.offset[1] + e.scroll[1] * ageUV;
    float sx = e.scale[0], sy = e.scale[1];
    float du = std::fabs(sx) > 1e-6f ? 1.0f / sx : 1.0f;
    float dv = std::fabs(sy) > 1e-6f ? 1.0f / sy : 1.0f;
    q.uv[0] = offU; q.uv[1] = offV; q.uv[2] = offU + du; q.uv[3] = offV + dv;

    float moU = e.offset2[0] + e.scroll2[0] * ageUV;
    float moV = e.offset2[1] + e.scroll2[1] * ageUV;
    float mx = e.scale2[0], my = e.scale2[1];
    float mu = std::fabs(mx) > 1e-6f ? 1.0f / mx : 1.0f;
    float mv = std::fabs(my) > 1e-6f ? 1.0f / my : 1.0f;
    q.muv[0] = moU; q.muv[1] = moV; q.muv[2] = moU + mu; q.muv[3] = moV + mv;

    int frames = std::max(1, int(std::lround(double(e.frames))));
    float cols = std::fabs(e.scale[0]), rows = std::fabs(e.scale[1]);
    bool integral = cols >= 1.0f && rows >= 1.0f && std::round(cols) == cols && std::round(rows) == rows && cols * rows > 1.0f;
    if (frames > 1 && integral) {
        bool flipU = e.scale[0] < 0, flipV = e.scale[1] < 0;
        int frame = int(std::floor(double(e.first) + double(e.fps) * ageUV));
        frame %= frames; if (frame < 0) frame += frames;
        int col = frame % int(cols), row = (frame / int(cols)) % int(rows);
        float gu = fractf(offU), gv = fractf(offV);
        float cu = (col + gu) / cols, cv = (row + gv) / rows;
        float su = 1.0f / cols, sv = 1.0f / rows;
        if (flipU) { cu += su; su = -su; }
        if (flipV) { cv += sv; sv = -sv; }
        q.uv[0] = cu; q.uv[1] = cv; q.uv[2] = cu + su; q.uv[3] = cv + sv;

        float mc = e.scale2[0], mr = e.scale2[1];
        if (e.mask >= 0 && mc >= 1.0f && mr >= 1.0f && std::round(mc) == mc && std::round(mr) == mr) {
            int mf = frame % (int(mc) * int(mr));
            int mcol = mf % int(mc), mrow = (mf / int(mc)) % int(mr);
            float mgu = fractf(moU), mgv = fractf(moV);
            float mcu = (mcol + mgu) / mc, mcv = (mrow + mgv) / mr;
            q.muv[0] = mcu; q.muv[1] = mcv; q.muv[2] = mcu + 1.0f / mc; q.muv[3] = mcv + 1.0f / mr;
        }
    }
    return q;
}

static Vec3f scatterXY(float x, float y, float ang) {
    float c = std::cos(ang), s = std::sin(ang);
    return {x * c + y * s, y * c - x * s, 0}; // world +Y is up, screen dy is down
}

static void setRecordCommon(VfxDrawRec& r, int eidx, int srcFx, const VfxEmitter& e, float depth, int kind) {
    r.texture = e.texture; r.mask = e.mask; r.blend = e.blend; r.kind = kind;
    r.emitterIndex = eidx; r.sourceFx = srcFx; r.depth = depth;
}

// W_Sheild is a latitude belt. The legacy fireball has uneven radii.
// Retain both UV layouts and the authored scroll, masks and envelopes.
// The quad only bounds shader work. Each pixel intersects the actual sphere.
static bool appendShield(CompiledVfx& out,const VfxPack& pack,const VfxCompileOptions& opt,
                         const VfxCompileCamera& camera,const VfxEmitter& e,int idx,int sys,
                         const float color[4],const QuadUv& uv,Vec3f x,Vec3f y){
    SpellSurface s;
    if(e.kind==KIND_MESH){
        const auto mesh=pack.meshName(e.model);
        if(mesh=="W_Sheild")s.kind=SpellSurface::Belt;
        else if(mesh.rfind("fireball",0)==0)s.kind=SpellSurface::Globe;
        else return false;
    }else if(e.kind==KIND_SPRITE){
        const auto name=pack.emitterName(idx);
        if(name.rfind("distort",0)==0)s.kind=SpellSurface::Lens;
        else if(name.rfind("Bubble",0)==0 && name!="BubbleConstant")s.kind=SpellSurface::Bubble;
        else if(name.rfind("Glow",0)==0||name.rfind("Skin",0)==0)s.kind=SpellSurface::Aura;
        else return false;
    }else return false;
    s.center=opt.anchor; s.radius=opt.shieldRadius;
    s.x=normalized(x); s.y=normalized(y); s.z=normalized(cross(s.x,s.y));
    const float half=s.radius*1.55f;
    appendQuad(out,s.center,camera.right*half,camera.up*(-half),color,uv.uv,uv.muv);
    auto& r=out.draws.back(); r.surface=s;
    setRecordCommon(r,idx,sys,e,length(s.center-camera.pos),e.kind);
    return true;
}

static void appendTrail(CompiledVfx& out, const VfxPack& pack, const VfxEmitter& e, int eidx, int srcFx,
                        const VfxCompileCamera& camera, const VfxCompileOptions& opt,
                        const Vec3f& anchor, const float col[4], float widthUnits, float ageUV, float dt,
                        int slot, float u, const float* velOverride = nullptr) {
    (void)slot;
    const float U = opt.unitScale;
    float w = std::max(0.0f, widthUnits) * U;
    if (w <= 1e-6f) return;
    // All emitter-local vectors come from the raw League authoring space.
    // Its forward/depth axis is opposite the native model world's +Z axis.
    // Reflect Z at the boundary; X/Y and all authored magnitudes stay raw.
    Vec3f start = anchor + Vec3f(e.location[0], e.location[1], -e.location[2]) * U;
    Vec3f vel = velOverride ? Vec3f{velOverride[0], velOverride[1], velOverride[2]} : Vec3f{e.velocity[0], e.velocity[1], e.velocity[2]};
    Vec3f end = start + Vec3f(vel.x, vel.y, -vel.z) * (dt * U);
    if (length(end - start) < 1e-5f) end = start + Vec3f(0, 0.04f * w > 1e-4f ? w : 1e-4f, 0);
    Vec3f dir = normalized(end - start);
    Vec3f mid = (start + end) * 0.5f;
    Vec3f side = cross(camera.pos - mid, dir);
    if (length(side) < 1e-6f) side = camera.right;
    side = normalized(side) * (w * 0.5f);

    float offU = e.offset[0] + e.scroll[0] * ageUV;
    float offV = e.offset[1] + e.scroll[1] * ageUV;
    float moU = e.offset2[0] + e.scroll2[0] * ageUV;
    float moV = e.offset2[1] + e.scroll2[1] * ageUV;
    Vec3f tangent = dir * (length(end - start) / 10.0f);

    VfxDrawRec rec;
    rec.firstVertex = uint32_t(out.vertices.size());
    rec.vertexCount = 60; // 10 segments * 2 triangles * 3
    for (int s = 0; s < 10; ++s) {
        float t0 = float(s) / 10.0f, t1 = float(s + 1) / 10.0f;
        Vec3f a = start + (end - start) * t0, b = start + (end - start) * t1;
        VfxGpuVertex L0 = makeVertex(a + side, col, offU + 0.0f, offV + t0, moU + 0.0f, moV + t0);
        VfxGpuVertex R0 = makeVertex(a - side, col, offU + 1.0f, offV + t0, moU + 1.0f, moV + t0);
        VfxGpuVertex L1 = makeVertex(b + side, col, offU + 0.0f, offV + t1, moU + 0.0f, moV + t1);
        VfxGpuVertex R1 = makeVertex(b - side, col, offU + 1.0f, offV + t1, moU + 1.0f, moV + t1);
        out.vertices.push_back(L0); out.vertices.push_back(R0); out.vertices.push_back(L1);
        out.vertices.push_back(R0); out.vertices.push_back(R1); out.vertices.push_back(L1);
    }
    setRecordCommon(rec, eidx, srcFx, e, length(mid - camera.pos), KIND_TRAIL);
    out.draws.push_back(rec);
    (void)u;
}

// Normal (side-view) path in gl-character-view.js setCamera and gl-light-r.js.
PortraitCast computeCast(float time,int width,int height,const Mat4f& weapon,const Mat4f& body,bool angry,float pixelsPerUnit) {
    PortraitCast out;
    auto ease=[](float t){t=clamp01(t);return t*t*(3-2*t);};
    const float turn=ease(time/.19f)*ease((3.3f-time)/.65f);
    const float yaw=.38f+((angry?0:1.14f)-.38f)*turn, pitch=-.13f+(angry?.13f:.26f)*turn;
    // Unframed probes reproduce the 500px source portrait. The companion
    // keeps its standing scale as the shot swings to the side or front.
    const bool desktop=pixelsPerUnit>0;
    const float focus=1-(angry?.06f:.26f)*turn;
    const float scale=desktop?pixelsPerUnit:width/3.12f*focus;
    const float cx=width*.5f+(angry?.02f:(desktop?-.61f:-.91f))*turn*scale;
    const float lift=ease((2.f-time)/.48f)*turn;
    const float base=desktop?height*.90f+.115f*lift*scale
                            :height*.923f-(angry?.05f:.27f)*turn*scale;
    Mat4f cam=rotationEulerDeg(-pitch*180/kPi,yaw*180/kPi,0);
    Mat4f p;
    p.m[0]=2*scale/width; p.m[5]=2*scale/height;
    p.m[3]=2*cx/width-1; p.m[7]=1-2*base/height;
    p.m[10]=-.125f; p.m[11]=.5f; // D3D depth 0..1
    out.viewProj=mul(p,cam);
    out.camera.right={cam.m[0],cam.m[1],cam.m[2]};
    out.camera.up={cam.m[4],cam.m[5],cam.m[6]};
    out.camera.forward={-cam.m[8],-cam.m[9],-cam.m[10]};
    out.camera.pos=out.camera.forward*(-4);
    out.origin=transformPoint(weapon,{}); out.body=transformPoint(body,{});
    Vec3f normal{0,0,1},spin=normalized(Vec3f{-weapon.m[0],-weapon.m[4],-weapon.m[8]});
    out.shrink=length({weapon.m[1],weapon.m[5],weapon.m[9]});
    if(time>.085f&&time<.955f&&spin.z>.985f){normal=spin;out.spin=true;}
    out.normal=transformPoint(cam,normal);
    out.direction=std::atan2(-out.normal.y,out.normal.x);
    out.compression=std::fabs(out.normal.z);
    float c=std::cos(out.direction),s=std::sin(out.direction);
    out.axis=out.camera.right*c-out.camera.up*s;
    out.across=out.camera.right*s+out.camera.up*c;
    out.unit=desktop?height/(500.f*scale):width/(500.f*scale);
    float x=250*(1+transformPoint(out.viewProj,out.origin).x);
    out.range=std::max(0.f,(492.f-x)/std::max(.15f,c))*(width/(500.f*scale));
    out.enter=clamp01((time-.064f)/.082f);
    out.ringScale=focus/3.12f*2.86f;
    if(angry){
        // Face the viewer. Use the full circular cross-section of the
        // aperture. There is no sideways projection of the shot.
        out.angry=true;out.spin=false;out.compression=1;out.range=0;out.direction=0;
        out.axis=out.camera.right;out.across=out.camera.up;out.normal={0,0,1};
        out.magnification=1.f/(1.f-.89f*clamp01((time-1.f)/.23f));
    }
    return out;
}
Vec3f castPlane(const PortraitCast& a,Vec3f v) {
    // castPlaneMatrix = [c*k,s*k,0; -s,c,0; 0,0,1] column-major in screen space.
    return a.axis*(v.x*a.compression)-a.across*v.y-a.camera.forward*v.z;
}

// ---- External raw motion-data (native port of the audited motion evaluator) ----
static void motionVecCurveAt(const MotionPack& mp, uint32_t curveIndex, float f, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (curveIndex == UINT32_MAX || curveIndex >= mp.h->curveCount) return;
    const MotionCurve& c = mp.curves[curveIndex];
    if (c.keyCount == 0) return;
    const MotionKey* k = mp.keys + c.keyStart;
    float x = clamp01(f);
    if (x <= k[0].time) { out[0] = k[0].v[0]; out[1] = k[0].v[1]; out[2] = k[0].v[2]; return; }
    for (uint32_t i = 1; i < c.keyCount; ++i) {
        if (x <= k[i].time) {
            float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
            for (int ch = 0; ch < 3; ++ch) out[ch] = k[i - 1].v[ch] + (k[i].v[ch] - k[i - 1].v[ch]) * a;
            return;
        }
    }
    uint32_t last = c.keyCount - 1;
    out[0] = k[last].v[0]; out[1] = k[last].v[1]; out[2] = k[last].v[2];
}

static float motionProbCurveAt(const MotionPack& mp, uint32_t curveIndex, float r) {
    if (curveIndex == UINT32_MAX || curveIndex >= mp.h->curveCount) return 1.0f;
    const MotionCurve& c = mp.curves[curveIndex];
    if (c.keyCount == 0) return 1.0f;
    const MotionKey* k = mp.keys + c.keyStart;
    float x = clamp01(r);
    if (x <= k[0].time) return k[0].v[0];
    for (uint32_t i = 1; i < c.keyCount; ++i) {
        if (x <= k[i].time) {
            float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
            return k[i - 1].v[0] + (k[i].v[0] - k[i - 1].v[0]) * a;
        }
    }
    return k[c.keyCount - 1].v[0];
}

static float motionDeterministicUnit(const char* ref, const char* field, int particle, int channel) {
    // Matches the audited JS FNV-1a + 32-bit avalanche draw exactly.
    uint32_t h = 2166136261u;
    std::string s = std::string(ref) + "|" + field + "|" + std::to_string(particle) + "|" + std::to_string(channel);
    for (unsigned char ch : s) { h ^= uint32_t(ch); h *= 16777619u; }
    h ^= h >> 13; h *= 1274126177u;
    return float((h ^ (h >> 16))) / 4294967296.0f;
}

static float motionProbability(const MotionPack& mp, const MotionDesc& md, uint32_t eidx, int field, int channel, int particle) {
    if (!(md.flags & (1u << 12))) return 1.0f;
    static const char* names[4] = {"birthVelocity", "birthDrag", "birthAcceleration", "worldAcceleration"};
    uint32_t ci = md.probability[field * 3 + channel];
    if (ci == UINT32_MAX) return 1.0f;
    float r = motionDeterministicUnit(mp.ref(eidx), names[field], particle, channel);
    return motionProbCurveAt(mp, ci, r);
}

static void motionVelocityCurveDisplacement(const MotionPack& mp, uint32_t curveIndex, float dt, float life, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (curveIndex == UINT32_MAX || curveIndex >= mp.h->curveCount || !(dt > 0.0f) || !(life > 0.0f)) return;
    const MotionCurve& c = mp.curves[curveIndex];
    if (c.keyCount == 0) return;
    const MotionKey* k = mp.keys + c.keyStart;
    uint32_t len = c.keyCount;
    float f = std::min(1.0f, dt / life);
    for (int ch=0;ch<3;++ch)out[ch]=k[0].v[ch]*std::max(0.f,std::min(f,k[0].time));
    for (uint32_t i = 0; i + 1 < len; ++i) {
        float t0 = k[i].time, t1 = k[i + 1].time;
        if (t0 >= f) break; if (t1 <= t0) continue;
        float end = std::min(f, t1), w = end - t0, a = w / (t1 - t0);
        for (int ch = 0; ch < 3; ++ch) out[ch] += (k[i].v[ch] + (k[i + 1].v[ch] - k[i].v[ch]) * a * 0.5f) * w;
    }
    float last = k[len - 1].time;
    if (f > last) for (int ch = 0; ch < 3; ++ch) out[ch] += k[len - 1].v[ch] * (f - last);
    for (int ch = 0; ch < 3; ++ch) out[ch] *= life;
}

static void motionWorldAccelerationCurveDisplacement(const MotionPack& mp, uint32_t curveIndex, float dt, float life, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (curveIndex == UINT32_MAX || curveIndex >= mp.h->curveCount || !(dt > 0.0f) || !(life > 0.0f)) return;
    const MotionCurve& c = mp.curves[curveIndex];
    if (c.keyCount == 0) return;
    const MotionKey* k = mp.keys + c.keyStart;
    uint32_t len = c.keyCount;
    float f = std::min(1.0f, dt / life);
    float a0 = k[0].time;
    if (f <= a0) { for (int ch=0;ch<3;++ch) out[ch]=k[0].v[ch]*dt*dt; return; }
    auto add = [&](uint32_t i0, uint32_t i1, float t0, float t1, float end) {
        float d = end - t0; if (d <= 0.0f) return;
        float inv = t1 > t0 ? 1.0f / (t1 - t0) : 0.0f;
        for (int ch = 0; ch < 3; ++ch) {
            float v0 = k[i0].v[ch], v1 = k[i1].v[ch], b = (v1 - v0) * inv;
            out[ch] += 2.0f * (v0 * (f * d - (end * end - t0 * t0) * 0.5f) + b * ((f - t0) * d * d * 0.5f - d * d * d / 3.0f));
        }
    };
    if (a0 > 0.0f) add(0, 0, 0.0f, a0, std::min(f, a0));
    for (uint32_t i = 0; i + 1 < len; ++i) {
        float t0 = k[i].time, t1 = k[i + 1].time;
        if (t0 >= f) break; if (t1 <= t0) continue;
        add(i, i + 1, t0, t1, std::min(f, t1));
    }
    float last = k[len - 1].time;
    if (f > last) add(len - 1, len - 1, last, last, f);
    for (int ch = 0; ch < 3; ++ch) out[ch] *= life * life;
}

static void motionBirthVector(const MotionPack& mp, const MotionDesc& md, uint32_t eidx, int particle, float age, float dt, float life,
                              int vecIndex, uint32_t flagBit, int dynIndex, uint32_t dynBit, int probField, float out[3]) {
    bool hasDyn = (md.flags & (1u << dynBit)) && md.dynamics[dynIndex] != UINT32_MAX;
    if (hasDyn && life > 0.0f) motionVecCurveAt(mp, md.dynamics[dynIndex], fractf((age - dt) / life), out);
    else if (md.flags & (1u << flagBit)) { for (int ch = 0; ch < 3; ++ch) out[ch] = md.vec[vecIndex * 3 + ch]; }
    else out[0] = out[1] = out[2] = 0.0f;
    if (!(md.flags & (1u << 12))) return;
    for (int ch = 0; ch < 3; ++ch) out[ch] *= motionProbability(mp, md, eidx, probField, ch, particle);
}

static void motionDisplacement(const MotionPack& mp, const MotionDesc& md, uint32_t eidx, int particle, float age, float dt, float life, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (!(dt > 0.0f) || !(life > 0.0f)) return;
    float bv[3], bd[3], ba[3];
    motionBirthVector(mp, md, eidx, particle, age, dt, life, 0, 0, 0, 7, 0, bv);
    motionBirthVector(mp, md, eidx, particle, age, dt, life, 1, 1, 2, 9, 1, bd);
    motionBirthVector(mp, md, eidx, particle, age, dt, life, 3, 3, 4, 11, 2, ba);
    float waDyn[3] = {0, 0, 0};
    bool hasWaDyn = (md.flags & (1u << 10)) && md.dynamics[3] != UINT32_MAX;
    if (hasWaDyn) motionWorldAccelerationCurveDisplacement(mp, md.dynamics[3], dt, life, waDyn);
    for (int ch = 0; ch < 3; ++ch) {
        float ef = std::exp(-bd[ch] * dt);
        float add = bd[ch] > 0.0f ? (bv[ch] / bd[ch]) * (1.0f - ef) + (ba[ch] / bd[ch]) * (dt - (1.0f - ef) / bd[ch])
                                   : bv[ch] * dt + 0.5f * ba[ch] * dt * dt;
        float wa = hasWaDyn ? waDyn[ch] : ((md.flags & (1u << 2)) ? md.vec[6 + ch] * dt * dt : 0.0f);
        wa *= motionProbability(mp, md, eidx, 3, ch, particle);
        out[ch] = add + wa;
    }
    if ((md.flags & (1u << 8)) && md.dynamics[1] != UINT32_MAX) {
        float vd[3]; motionVelocityCurveDisplacement(mp, md.dynamics[1], dt, life, vd);
        for (int ch = 0; ch < 3; ++ch) out[ch] += vd[ch];
    }
}

static void motionTrailVelocity(const MotionPack& mp, const MotionDesc& md, uint32_t eidx, int particle, float age, float dt, float life,
                                const float baseVel[3], float out[3]) {
    bool hasCvs = (md.flags & (1u << 5)) != 0, addVel = (md.flags & (1u << 6)) != 0;
    for (int ch = 0; ch < 3; ++ch) {
        if (hasCvs) out[ch] = addVel ? baseVel[ch] + md.vec[15 + ch] : md.vec[15 + ch];
        else out[ch] = addVel ? baseVel[ch] : 0.0f;
    }
    if (!(dt > 0.0f)) return;
    float bv[3], bd[3], ba[3];
    motionBirthVector(mp, md, eidx, particle, age, dt, life, 0, 0, 0, 7, 0, bv);
    motionBirthVector(mp, md, eidx, particle, age, dt, life, 1, 1, 2, 9, 1, bd);
    motionBirthVector(mp, md, eidx, particle, age, dt, life, 3, 3, 4, 11, 2, ba);
    float waDyn[3] = {0, 0, 0};
    bool hasWaDyn = (md.flags & (1u << 10)) && md.dynamics[3] != UINT32_MAX;
    if (hasWaDyn) motionWorldAccelerationCurveDisplacement(mp, md.dynamics[3], dt, life, waDyn);
    for (int ch = 0; ch < 3; ++ch) {
        float ef = std::exp(-bd[ch] * dt);
        float disp = bd[ch] > 0.0f ? (bv[ch] / bd[ch]) * (1.0f - ef) + (ba[ch] / bd[ch]) * (dt - (1.0f - ef) / bd[ch])
                                   : bv[ch] * dt + 0.5f * ba[ch] * dt * dt;
        float wa = hasWaDyn ? waDyn[ch] / dt : ((md.flags & (1u << 2)) ? md.vec[6 + ch] * dt : 0.0f);
        wa *= motionProbability(mp, md, eidx, 3, ch, particle);
        out[ch] += disp / dt + wa;
    }
    if ((md.flags & (1u << 8)) && md.dynamics[1] != UINT32_MAX) {
        float vd[3]; motionVelocityCurveDisplacement(mp, md.dynamics[1], dt, life, vd);
        for (int ch = 0; ch < 3; ++ch) out[ch] += vd[ch] / dt;
    }
}

// ---- Raw persistent-emitter attribute probability tables (direct-semantics subset) ----
static const char* kProbFieldNames[13] = {
    "particleLifetime", "birthVelocity", "birthScale0", "birthColor", "birthRotation0",
    "birthRotationalVelocity0", "birthUvScrollRate", "birthOrbitalVelocity", "rate",
    "birthUVOffset", "worldAcceleration", "birthDrag", "uvScale"
};
static const int kProbFieldStart[13] = {0, 1, 4, 7, 11, 14, 17, 19, 22, 23, 25, 28, 31};

static float probabilityCurveAt(const ProbabilityPack& pp, uint32_t curveIndex, float r) {
    if (curveIndex == UINT32_MAX || curveIndex >= pp.h->curveCount) return 1.0f;
    const MotionCurve& c = pp.curves[curveIndex];
    if (c.keyCount == 0) return 1.0f;
    const MotionKey* k = pp.keys + c.keyStart;
    float x = clamp01(r);
    if (x <= k[0].time) return k[0].v[0];
    for (uint32_t i = 1; i < c.keyCount; ++i) {
        if (x <= k[i].time) {
            float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
            return k[i - 1].v[0] + (k[i].v[0] - k[i - 1].v[0]) * a;
        }
    }
    return k[c.keyCount - 1].v[0];
}

static float probabilityFactor(const ProbabilityPack& pp, const ProbabilityDesc& pd, uint32_t eidx, int field, int channel, int particle) {
    uint32_t ci = pd.curves[kProbFieldStart[field] + channel];
    if (ci == UINT32_MAX) return 1.0f;
    float r = motionDeterministicUnit(pp.ref(eidx), kProbFieldNames[field], particle, channel);
    return probabilityCurveAt(pp, ci, r);
}

// ---- Persistent spawnShape / orbital / uvScaleInfo evaluators ----
struct ProbQuat { float x = 0, y = 0, z = 0, w = 1; };
static ProbQuat qMul(const ProbQuat& a, const ProbQuat& b) {
    return {a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
            a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
            a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
            a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z};
}
static ProbQuat qAxisAngle(float ax, float ay, float az, float rad) {
    float len = std::sqrt(ax * ax + ay * ay + az * az);
    if (len < 1e-9f) return {};
    float s = std::sin(rad * 0.5f) / len;
    return {ax * s, ay * s, az * s, std::cos(rad * 0.5f)};
}
static void qRotate(const ProbQuat& q, float v[3]) {
    float tx = 2.0f * (q.y * v[2] - q.z * v[1]);
    float ty = 2.0f * (q.z * v[0] - q.x * v[2]);
    float tz = 2.0f * (q.x * v[1] - q.y * v[0]);
    float x = v[0] + q.w * tx + (q.y * tz - q.z * ty);
    float y = v[1] + q.w * ty + (q.z * tx - q.x * tz);
    float z = v[2] + q.w * tz + (q.x * ty - q.y * tx);
    v[0] = x; v[1] = y; v[2] = z;
}
static ProbQuat qEulerYXZ(float ax, float ay, float az) {
    ProbQuat qx = qAxisAngle(1, 0, 0, ax), qy = qAxisAngle(0, 1, 0, ay), qz = qAxisAngle(0, 0, 1, az);
    return qMul(qMul(qy, qx), qz);
}
static void qToMat3(const ProbQuat& q, float m[9]) {
    float xx = q.x * q.x, yy = q.y * q.y, zz = q.z * q.z;
    float xy = q.x * q.y, xz = q.x * q.z, yz = q.y * q.z, wx = q.w * q.x, wy = q.w * q.y, wz = q.w * q.z;
    m[0] = 1 - 2 * (yy + zz); m[1] = 2 * (xy - wz); m[2] = 2 * (xz + wy);
    m[3] = 2 * (xy + wz); m[4] = 1 - 2 * (xx + zz); m[5] = 2 * (yz - wx);
    m[6] = 2 * (xz - wy); m[7] = 2 * (yz + wx); m[8] = 1 - 2 * (xx + yy);
}
static void mat4LeftMultiplyQuat(const ProbQuat& q, Mat4f& R) {
    float Q[9]; qToMat3(q, Q);
    float old[9] = {R.m[0], R.m[1], R.m[2], R.m[4], R.m[5], R.m[6], R.m[8], R.m[9], R.m[10]};
    float out[9];
    for (int r = 0; r < 3; ++r) for (int c = 0; c < 3; ++c) out[r * 3 + c] = Q[r * 3] * old[c] + Q[r * 3 + 1] * old[3 + c] + Q[r * 3 + 2] * old[6 + c];
    R.m[0] = out[0]; R.m[1] = out[1]; R.m[2] = out[2];
    R.m[4] = out[3]; R.m[5] = out[4]; R.m[6] = out[5];
    R.m[8] = out[6]; R.m[9] = out[7]; R.m[10] = out[8];
}
static float shapeScalarCurveAt(const ProbabilityShapePack& sp, uint32_t ci, float f) {
    if (ci == UINT32_MAX || ci >= sp.h->curveCount) return 0.0f;
    const MotionCurve& c = sp.curves[ci];
    if (c.keyCount == 0) return 0.0f;
    const MotionKey* k = sp.keys + c.keyStart;
    float x = clamp01(f);
    if (x <= k[0].time) return k[0].v[0];
    for (uint32_t i = 1; i < c.keyCount; ++i) {
        if (x <= k[i].time) {
            float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
            return k[i - 1].v[0] + (k[i].v[0] - k[i - 1].v[0]) * a;
        }
    }
    return k[c.keyCount - 1].v[0];
}
static void shapeVectorCurveAt(const ProbabilityShapePack& sp, uint32_t ci, float f, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (ci == UINT32_MAX || ci >= sp.h->curveCount) return;
    const MotionCurve& c = sp.curves[ci];
    if (c.keyCount == 0) return;
    const MotionKey* k = sp.keys + c.keyStart;
    float x = clamp01(f);
    if (x <= k[0].time) { out[0] = k[0].v[0]; out[1] = k[0].v[1]; out[2] = k[0].v[2]; return; }
    for (uint32_t i = 1; i < c.keyCount; ++i) {
        if (x <= k[i].time) {
            float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
            for (int ch = 0; ch < 3; ++ch) out[ch] = k[i - 1].v[ch] + (k[i].v[ch] - k[i - 1].v[ch]) * a;
            return;
        }
    }
    uint32_t last = c.keyCount - 1; out[0] = k[last].v[0]; out[1] = k[last].v[1]; out[2] = k[last].v[2];
}
struct SpawnEval { bool valid = false, rotated = false; float pos[3] = {0, 0, 0}; ProbQuat q; };
static SpawnEval evaluateSpawnShape(const ProbabilityShapePack& sp, const ProbabilityPack& pp, uint32_t eidx, const SpawnShapeDesc& s,
                                    int particle, float phase, const float loc[3]) {
    SpawnEval r; const char* ref = pp.ref(eidx);
    if (s.type == 1) { // point
        r.valid = true;
        if (s.hasBase) for (int ch = 0; ch < 3; ++ch) r.pos[ch] = s.base[ch];
        else for (int ch = 0; ch < 3; ++ch) r.pos[ch] = loc[ch];
    } else if (s.type == 4) { // box
        if (!(s.flags & 1u)) return r;
        r.valid = true;
        for (int ch = 0; ch < 3; ++ch) r.pos[ch] = (2.0f * motionDeterministicUnit(ref, "spawnShapeBox", particle, ch) - 1.0f) * s.size[ch];
    } else if (s.type == 2) { // sphere
        r.valid = true; r.rotated = true;
        float radial = (s.flags & 1u) ? s.radius * motionDeterministicUnit(ref, "spawnShapeRadial", particle, 0) : s.radius;
        r.q = qMul(qAxisAngle(0, 1, 0, 2 * kPi * motionDeterministicUnit(ref, "spawnShapeTurn", particle, 0)), r.q);
        r.q = qMul(qAxisAngle(0, 0, 1, 2 * kPi * motionDeterministicUnit(ref, "spawnShapeTurn", particle, 1)), r.q);
        float off[3] = {radial, 0, 0}; qRotate(r.q, off); for (int ch = 0; ch < 3; ++ch) r.pos[ch] = off[ch];
    } else if (s.type == 3) { // cylinder
        r.valid = true; r.rotated = true;
        float u = motionDeterministicUnit(ref, "spawnShapeRadial", particle, 0);
        float radial = (s.flags & 1u) ? (2.0f * u - 1.0f) * s.radius : s.radius;
        float py = motionDeterministicUnit(ref, "spawnShapeHeight", particle, 0) * s.height;
        r.q = qAxisAngle(0, 1, 0, 2 * kPi * motionDeterministicUnit(ref, "spawnShapeTurn", particle, 0));
        float off[3] = {radial, py, 0}; qRotate(r.q, off); for (int ch = 0; ch < 3; ++ch) r.pos[ch] = off[ch];
    } else if (s.type == 5) { // legacy
        r.valid = true; float u = clamp01(phase);
        float base[3] = {s.base[0], s.base[1], s.base[2]};
        if (s.valueCurve != UINT32_MAX) shapeVectorCurveAt(sp, s.valueCurve, u, base);
        float factors[3] = {1, 1, 1};
        for (int ch = 0; ch < 3; ++ch) if (s.tableCurve[ch] != UINT32_MAX)
            factors[ch] = shapeScalarCurveAt(sp, s.tableCurve[ch], motionDeterministicUnit(ref, "spawnShapeOffset", particle, ch));
        float off[3] = {base[0] * factors[0], base[1] * factors[1], base[2] * factors[2]};
        r.q = ProbQuat{};
        for (uint32_t k = 0; k < s.angleCount; ++k) {
            const SpawnAngleDesc& a = sp.angles[s.angleStart + k];
            float deg = a.curve != UINT32_MAX ? shapeScalarCurveAt(sp, a.curve, u) : 0.0f;
            if (a.tableCurve != UINT32_MAX) deg *= shapeScalarCurveAt(sp, a.tableCurve, motionDeterministicUnit(ref, "spawnShapeAngle", particle, int(k)));
            if (std::fabs(deg) > 1e-7f) r.q = qMul(qAxisAngle(a.axis[0], a.axis[1], a.axis[2], deg2rad(deg)), r.q);
        }
        r.rotated = s.angleCount > 0;
        qRotate(r.q, off);
        for (int ch = 0; ch < 3; ++ch) r.pos[ch] = off[ch];
    }
    if (s.hasBase && (s.type == 2 || s.type == 3 || s.type == 4))
        for (int ch = 0; ch < 3; ++ch) r.pos[ch] += s.base[ch];
    return r;
}
struct OrbitalEval { bool valid = false; float angles[3] = {0, 0, 0}; ProbQuat q; };
static OrbitalEval evaluateOrbital(const ProbabilityShapePack& sp, const ProbabilityPack& pp, uint32_t eidx, const OrbitalDesc& od,
                                   const ProbabilityDesc* pd, int particle, float dt, float life) {
    OrbitalEval r;
    if (!(dt > 0.0f)) return r;
    float base[3] = {od.base[0], od.base[1], od.base[2]};
    if (od.valueCurve != UINT32_MAX) shapeVectorCurveAt(sp, od.valueCurve, dt / std::max(1e-6f, life), base);
    for (int ch = 0; ch < 3; ++ch) {
        float f = 1.0f;
        if (od.tableCurve[ch] != UINT32_MAX)
            f = shapeScalarCurveAt(sp, od.tableCurve[ch], motionDeterministicUnit(pp.ref(eidx), "birthOrbitalVelocity", particle, ch));
        else if (pd && pd->curves[19 + ch] != UINT32_MAX)
            f = probabilityCurveAt(pp, pd->curves[19 + ch], motionDeterministicUnit(pp.ref(eidx), "birthOrbitalVelocity", particle, ch));
        r.angles[ch] = base[ch] * f * dt;
    }
    r.q = qEulerYXZ(r.angles[0], r.angles[1], r.angles[2]);
    r.valid = true;
    return r;
}

// ---- VfxPrimitiveArbitraryTrail (audited trail-kind metadata, six persistent records) ----
static float trailRand(float x) { return fractf(std::sin(x * 34.63f + 7.0f) * 45378.251f); }
static float trailKindScalarAt(const TrailKindPack& tp, uint32_t ci, float f) {
    if (ci == UINT32_MAX || ci >= tp.h->curveCount) return 0.0f;
    const MotionCurve& c = tp.curves[ci]; if (c.keyCount == 0) return 0.0f;
    const MotionKey* k = tp.keys + c.keyStart; float x = clamp01(f);
    if (x <= k[0].time) return k[0].v[0];
    for (uint32_t i = 1; i < c.keyCount; ++i) if (x <= k[i].time) {
        float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
        return k[i - 1].v[0] + (k[i].v[0] - k[i - 1].v[0]) * a;
    }
    return k[c.keyCount - 1].v[0];
}
static void trailKindVecAt(const TrailKindPack& tp, uint32_t ci, float f, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (ci == UINT32_MAX || ci >= tp.h->curveCount) return;
    const MotionCurve& c = tp.curves[ci]; if (c.keyCount == 0) return;
    const MotionKey* k = tp.keys + c.keyStart; float x = clamp01(f);
    if (x <= k[0].time) { out[0] = k[0].v[0]; out[1] = k[0].v[1]; out[2] = k[0].v[2]; return; }
    for (uint32_t i = 1; i < c.keyCount; ++i) if (x <= k[i].time) {
        float a = (x - k[i - 1].time) / std::max(1e-9f, k[i].time - k[i - 1].time);
        for (int ch = 0; ch < 3; ++ch) out[ch] = k[i - 1].v[ch] + (k[i].v[ch] - k[i - 1].v[ch]) * a;
        return;
    }
    uint32_t last = c.keyCount - 1; out[0] = k[last].v[0]; out[1] = k[last].v[1]; out[2] = k[last].v[2];
}
static void trailKindVelocityDisplacement(const TrailKindPack& tp, uint32_t ci, float f, float out[3]) {
    out[0] = out[1] = out[2] = 0.0f;
    if (ci == UINT32_MAX || ci >= tp.h->curveCount) return;
    const MotionCurve& c = tp.curves[ci]; if (c.keyCount < 2) return;
    const MotionKey* k = tp.keys + c.keyStart; float fmax = clamp01(f), at = 0.0f;
    for (uint32_t i = 1; i < c.keyCount && at < fmax; ++i) {
        float start = k[i - 1].time, end = std::min(fmax, k[i].time), span = k[i].time - start;
        if (span <= 0.0f || end <= start) continue;
        float a = (end - start) / span, half = (end - start) * 0.5f;
        for (int ch = 0; ch < 3; ++ch) out[ch] += half * (2.0f * k[i - 1].v[ch] + (k[i].v[ch] - k[i - 1].v[ch]) * a);
        at = end;
    }
}
// Sample the actual path of the parent socket. A seek has no earlier samples.
static Vec3f historyAt(const VfxCompileOptions& opt,float t) {
    if(!opt.history||opt.history->empty())return opt.anchor;
    const auto& h=*opt.history;
    auto b=std::lower_bound(h.begin(),h.end(),t,[](auto& x,float y){return x.first<y;});
    if(b==h.begin())return b->second;
    if(b==h.end())return h.back().second;
    auto a=b-1;
    return a->second+(b->second-a->second)*clamp01((t-a->first)/std::max(1e-6f,b->first-a->first));
}
static void buildTrailKindRibbon(CompiledVfx& out, const TrailKindPack& tp, const TrailKindRecord& tr, const VfxEmitter& e,
                                 int eidx, int fxIndex, const VfxCompileCamera& camera, const VfxCompileOptions& opt, float time, int slot,bool innerTrail) {
    if (e.texture < 0) return;
    float life = tr.particleLifetime > 0.0f ? tr.particleLifetime : 1.0f;
    float rate = std::max(0.05f, tr.rate > 0.0f ? tr.rate : 1.0f);
    if (time < e.delay) return;
    if (!(e.flags & 1u) && e.until > 0.0f && time >= e.until + life) return;
    float localTime = time - e.delay;
    int count = std::max(2, std::min(12, int(std::ceil(rate * life))));
    float U = opt.unitScale;
    // Preserve the old fixed-phase sampler for stateless reference renders.
    int seed = (slot + 1) * 19 + slot * 331;
    float phase0 = fractf(localTime * rate / float(count) + trailRand(float(seed)));
    std::vector<float> ages; ages.reserve(count);
    for (int j = 0; j < count; ++j) ages.push_back(fractf(phase0 + float(j) / float(count)) * life);
    std::sort(ages.begin(), ages.end());
    if(opt.shoulder || opt.darkWings || (opt.history && opt.history->size()>1)) {
        const float span=std::clamp(localTime,0.f,life);
        ages.clear();
        for(int i=0;i<=count;++i)ages.push_back(span*i/count);
    }
    Mat4f rot = rotationEulerDeg(tr.birthRotation0[0], tr.birthRotation0[1], tr.birthRotation0[2]);
    Vec3f vx{rot.m[0], rot.m[4], rot.m[8]};
    float sx = dot(vx, camera.right), sy = dot(vx, camera.up), sl = std::sqrt(sx * sx + sy * sy);
    Vec3f axisDir = sl > 1e-5f ? Vec3f{camera.right.x * sx + camera.up.x * sy, camera.right.y * sx + camera.up.y * sy, camera.right.z * sx + camera.up.z * sy} * (1.0f / sl) : camera.right;
    const auto* guide=opt.shoulder?&opt.shoulder[tr.spawnOffset[0]<0?1:0]:nullptr;
    auto travel=[&](const float v[3],float t){
        const float x=v[0]*life+(tr.birthVelocity[0]+.5f*tr.birthAcceleration[0]*t)*t;
        const float y=v[1]*life+(tr.birthVelocity[1]+.5f*tr.birthAcceleration[1]*t)*t;
        return std::hypot(x,y);
    };
    float pathScale=0;
    const DarkWings::Guide* feather=nullptr;
    if(opt.darkWings){
        // All four Dark trails have the same X spawn offset. Their integrated
        // motion has opposite signs. Mirror X just as for the skinned body.
        float end[3];trailKindVelocityDisplacement(tp,tr.velocityCurve,1,end);
        int side=end[0]<0?1:0;
        feather=innerTrail?&opt.darkWings->inner[side]:&opt.darkWings->outer[side];
        pathScale=(innerTrail?1.26f:1.29f)/std::max(1e-4f,travel(end,life));
    }else if(guide && guide->valid()){
        // Use the original integrated displacement to advance through the
        // guides. A billboard projected onto camera.right crosses the neck.
        float end[3];trailKindVelocityDisplacement(tp,tr.velocityCurve,1,end);
        pathScale=1.22f/std::max(1e-4f,travel(end,life));
        axisDir=guide->across;
    }
    size_t startVertex = out.vertices.size();
    Vec3f prevAxis=axisDir;
    bool havePrev = false; Vec3f prevPos{}; float prevHalf = 0.0f, prevU = 0.0f; float prevCol[4] = {0, 0, 0, 0};
    Vec3f midSum{0, 0, 0}; int segCount = 0;
    for (float age : ages) {
        float u = clamp01(age / life);
        float disp[3]; trailKindVelocityDisplacement(tp, tr.velocityCurve, u, disp);
        const float weight=opt.emission?opt.emission->styles[eidx].binding(u):1.f;
        Vec3f p = opt.anchor+(historyAt(opt,time-age)-opt.anchor)*(1.f-weight) + Vec3f{
            (tr.spawnOffset[0] + tr.birthVelocity[0] * age + 0.5f * tr.birthAcceleration[0] * age * age + disp[0] * life) * U,
            (tr.spawnOffset[1] + tr.birthVelocity[1] * age + 0.5f * tr.birthAcceleration[1] * age * age + disp[1] * life) * U,
            (tr.spawnOffset[2] + tr.birthVelocity[2] * age + 0.5f * tr.birthAcceleration[2] * age * age + disp[2] * life) * U};
        float sc = 1.0f; if (tr.scale0Curve != UINT32_MAX) { float sv[3]; trailKindVecAt(tp, tr.scale0Curve, u, sv); sc = sv[0]; }
        float halfW = std::max(1e-5f, std::fabs(tr.birthScale0[0] * sc) * U);
        if(feather){
            auto section=feather->at(travel(disp,age)*pathScale);
            p=section.center+section.normal*(feather->width*.27f+disp[2]*life*U*.34f);
            // Let a thin strip rotate about its 3D tangent as a shoulder
            // turns edge-on. Neither its path nor its roots move with the camera.
            Vec3f tangent=cross(section.normal,section.across);
            Vec3f facing=cross(tangent,normalized(camera.pos-p));
            axisDir=normalized(section.across+facing*std::clamp(3.f*dot(facing,section.across),-1.3f,1.3f));
            // Fit the authored strip to the moving feather width, pinching
            // the root so neither edge bridges the gap across the neck.
            float taper=.32f+.68f*std::sin(kPi*u);
            halfW=std::min(halfW*.5f,feather->width*(innerTrail?1.12f:1.4f)*std::abs(sc))*taper;
        }else if(pathScale>0.f){
            p=guide->at(travel(disp,age)*pathScale)
                +normalized(cross(guide->across,guide->tip-guide->base))*(disp[2]*life*U);
            halfW*=.5f; // authored width spans both sides of the strip
        }
        float rgb[3] = {1, 1, 1}, alpha = 1.0f;
        if (tr.colorRgbCurve != UINT32_MAX) trailKindVecAt(tp, tr.colorRgbCurve, u, rgb);
        if (tr.colorACurve != UINT32_MAX) alpha = trailKindScalarAt(tp, tr.colorACurve, u);
        float col[4] = {clamp01(rgb[0] * tr.birthColor[0]), clamp01(rgb[1] * tr.birthColor[1]), clamp01(rgb[2] * tr.birthColor[2]), clamp01(alpha * tr.birthColor[3])};
        if(feather)col[3]*=clamp01(u*6.f);
        float uCoord = tr.birthUVOffset[0] + age * tr.birthUvScrollRate[0] + localTime * tr.emitterUvScrollRate[0];
        if (havePrev) {
            Vec3f L0 = prevPos + prevAxis * prevHalf, R0 = prevPos - prevAxis * prevHalf;
            Vec3f L1 = p + axisDir * halfW, R1 = p - axisDir * halfW;
            out.vertices.push_back(makeVertex(L0, prevCol, prevU, 0.0f, 0.0f, 0.0f));
            out.vertices.push_back(makeVertex(R0, prevCol, prevU, 1.0f, 0.0f, 1.0f));
            out.vertices.push_back(makeVertex(L1, col, uCoord, 0.0f, 0.0f, 0.0f));
            out.vertices.push_back(makeVertex(R0, prevCol, prevU, 1.0f, 0.0f, 1.0f));
            out.vertices.push_back(makeVertex(R1, col, uCoord, 1.0f, 0.0f, 1.0f));
            out.vertices.push_back(makeVertex(L1, col, uCoord, 0.0f, 0.0f, 0.0f));
            midSum = midSum + (prevPos + p) * 0.5f; ++segCount;
        }
        havePrev = true; prevPos = p; prevAxis=axisDir; prevHalf = halfW; prevU = uCoord; for (int ch = 0; ch < 4; ++ch) prevCol[ch] = col[ch];
    }
    if (out.vertices.size() == startVertex) return;
    VfxDrawRec rec;
    rec.firstVertex = uint32_t(startVertex); rec.vertexCount = uint32_t(out.vertices.size() - startVertex);
    rec.texture = e.texture; rec.mask = -1; rec.blend = tr.blendMode == 1 ? 1 : (tr.blendMode == 2 ? 2 : 4);
    rec.kind = KIND_TRAIL; rec.emitterIndex = eidx; rec.sourceFx = fxIndex;
    rec.depth = length((segCount ? midSum * (1.0f / float(segCount)) : prevPos) - camera.pos);
    out.draws.push_back(rec);
}

CompiledVfx compileSystem(const VfxPack& pack, uint32_t fxIndex, float time,
                          const VfxCompileCamera& camera, const VfxCompileOptions& opt,
                          const MotionPack* motionPack, const ProbabilityPack* probabilityPack, const ProbabilityShapePack* probabilityShapePack,
                          const TrailKindPack* trailKindPack) {
    CompiledVfx out;
    if (fxIndex >= pack.h->fxCount) return out;
    const VfxFx& sys = pack.fx[fxIndex];
    const float U = opt.unitScale;
    for (uint32_t slot = 0; slot < sys.emitterCount; ++slot) {
        int eidx = int(sys.emitterStart + slot);
        const VfxEmitter& e = pack.emitters[eidx];
        int kind = e.kind;
        if (opt.excludeKindsMask & (1u << kind)) continue;
        if(opt.stormCollar && kind==KIND_SPRITE && pack.emitterName(eidx)=="Lightning")continue;
        const MotionDesc* md = (motionPack && eidx < int(motionPack->h->emitterCount) && motionPack->descs[eidx].flags != 0) ? &motionPack->descs[eidx] : nullptr;
        const ProbabilityDesc* pd = (probabilityPack && eidx < int(probabilityPack->h->emitterCount) && probabilityPack->descs[eidx].flags != 0) ? &probabilityPack->descs[eidx] : nullptr;
        const ProbabilityShapeDesc* sd = (probabilityShapePack && eidx < int(probabilityShapePack->h->emitterCount) && probabilityShapePack->hasEntry(eidx)) ? &probabilityShapePack->descs[eidx] : nullptr;
        const TrailKindRecord* trailKind = (trailKindPack && kind == KIND_TRAIL) ? trailKindPack->recordFor(uint32_t(eidx)) : nullptr;
        if (e.texture < 0) { ++out.skippedNoTexture; continue; }
        float age = time - e.delay;
        if (age < 0.0f) { ++out.skippedLifecycle; continue; }
        bool once = (e.flags & 1u) != 0;
        // Original client sentinel (checked against both raw archives and the
        // VfxEmitterDefinitionData semantics): particleLifetime=-1 means
        // "live until the emitter stops". With isSingleParticle=1 the one
        // particle is persistent even after its one-second emission window.
        // This is the Dance_Loop dance_avatar case: lifetime=1 is only how
        // long the emitter spawns, NOT how long the two ghosts remain.
        // Without single-particle, -1 still follows the emitter and dies.
        const bool permanent=once && e.life<0.f;
        float life = permanent ? 1e16f : (e.life<0 ? e.until-e.delay : (e.life>0 ? e.life:1.f));
        if (once && age >= life) { ++out.skippedLifecycle; continue; }
        if (!once && e.until > 0.0f && time >= e.until + life) { ++out.skippedLifecycle; continue; }
        float u = life > 0 ? fractf(age / life) : 0.0f;
        float4Like colCurve = evalCurve4(pack, e.colorsCurve, u);
        float col[4] = {colCurve.x * e.birth[0], colCurve.y * e.birth[1], colCurve.z * e.birth[2], colCurve.w * e.birth[3]};

        if (kind == KIND_MATERIAL) {
            // Raw MatOverride emitter: consumed by the character material-animation pass, never as a sprite.
            // Keep a zero-geometry record so coverage/selftests can account for the original emitter slot.
            out.draws.push_back(VfxDrawRec{0, 0, e.texture, e.mask, e.blend, KIND_MATERIAL, eidx, int(fxIndex), 0});
            continue;
        }
        if (kind == KIND_SKIN) {
            if (!opt.includeSkin) continue;
            float uu = life > 0.0f ? fractf(age / life) : 0.5f;
            int cycle = 0;
            if (life > 0.0f) {
                cycle = std::max(0, int(std::floor(age / life)));
                // Raw persistent skin particleLifetime table: variable-duration renewal cycles.
            if (!permanent && pd && probabilityPack && opt.usePersistentEmission && pd->curves[0] != UINT32_MAX) {
                    float elapsed = std::max(0.0f, time - e.delay);
                    float start = 0.0f;
                    for (cycle = 0; cycle < 100000; ++cycle) {
                        float lf = probabilityCurveAt(*probabilityPack, pd->curves[0],
                            motionDeterministicUnit(probabilityPack->ref(eidx), "particleLifetime", cycle, 0));
                        float duration = std::max(0.05f, life * lf);
                        if (elapsed < start + duration) { uu = (elapsed - start) / duration; break; }
                        start += duration;
                    }
                }
            }
            using Layer=VfxSkinRec::LightLayer;
            Layer layer=Layer::Other;
            if(opt.lightCollar){
                const auto name=pack.emitterName(eidx);
                if(name=="gem_sparkle_rainbow")layer=Layer::Glint;
                if(name=="gem_sparkle_rainbow5")layer=Layer::Spectrum;
            }
            const bool collarEdge=opt.lightCollar && layer==Layer::Other;
            auto emitSkin=[&](int particle,float phase,float slideAge){
                float4Like cc = evalCurve4(pack, e.colorsCurve, phase);
                VfxSkinRec r; r.light=layer;
                r.texture = e.texture; r.mask = e.mask; r.blend = e.blend;
                r.emitterIndex = eidx; r.sourceFx = int(fxIndex);
                // Dance_avatar is the original client's pair of spectral dancer
                // copies. Their authored location (+/-70,0,-75) is a second
                // skinned render of the character, not a texture overlay on
                // the primary body. Preserve the raw offset for the renderer.
                r.ghost = pack.fxName(fxIndex)=="dance_avatar" && (e.location[0]!=0.f||e.location[1]!=0.f||e.location[2]!=0.f);
            if(r.ghost){
                // R38: lolmodelviewer confirms both spectral dancers are
                // BEHIND Lux. The authored raw locations are (+/-70,0,-75).
                // Native character space uses negative Z behind (toward +Z
                // is in front of the model); do not flip these avatar
                // locations. Earlier R24 generic-handness flip moved both in
                // front. Keep x lateral, y up, z authored: both at local -Z.
                r.ghostOffset[0]=e.location[0]*U;r.ghostOffset[1]=e.location[1]*U;r.ghostOffset[2]=e.location[2]*U;
            }
                r.color[0] = clamp01(cc.x * e.birth[0]); r.color[1] = clamp01(cc.y * e.birth[1]);
                r.color[2] = clamp01(cc.z * e.birth[2]); r.color[3] = clamp01(cc.w * e.birth[3]);
                // Edges1 and Edges2 sit on opposite sides of the source
                // collar. The native surface is two-sided and shared by both.
                if(collarEdge)r.color[3]*=.5f;
                r.uvScale[0] = e.scale[0]; r.uvScale[1] = e.scale[1];
                float pOff0 = 1.0f, pOff1 = 1.0f, pScr0 = 1.0f, pScr1 = 1.0f;
                if (pd) {
                    pOff0 = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 9, 0, particle);
                    pOff1 = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 9, 1, particle);
                    pScr0 = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 6, 0, particle);
                    pScr1 = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 6, 1, particle);
                }
                r.uvOffset[0] = e.offset[0] * pOff0 + e.scroll[0] * pScr0 * slideAge;
                r.uvOffset[1] = e.offset[1] * pOff1 + e.scroll[1] * pScr1 * slideAge;
                if (sd && pd && probabilityShapePack && sd->uvScaleIndex != UINT32_MAX) {
                    const UvScaleDesc& us = probabilityShapePack->uvScales[sd->uvScaleIndex];
                    float b[3] = {us.base[0], us.base[1], 0.0f};
                    if (us.valueCurve != UINT32_MAX) shapeVectorCurveAt(*probabilityShapePack, us.valueCurve, phase, b);
                    int step = int(std::max(0.0f, std::floor(time * 60.0f)));
                    float fs0 = pd->curves[31] != UINT32_MAX ? probabilityCurveAt(*probabilityPack, pd->curves[31], motionDeterministicUnit(probabilityPack->ref(eidx), "uvScale", step, 0)) : 1.0f;
                    float fs1 = pd->curves[32] != UINT32_MAX ? probabilityCurveAt(*probabilityPack, pd->curves[32], motionDeterministicUnit(probabilityPack->ref(eidx), "uvScale", step, 1)) : 1.0f;
                    float s0 = b[0] * fs0, s1 = b[1] * fs1;
                    r.uvOffset[0] += 0.5f * (1.0f - s0); r.uvOffset[1] += 0.5f * (1.0f - s1);
                    r.uvScale[0] *= s0; r.uvScale[1] *= s1;
                }
                r.maskScale[0] = e.scale2[0]; r.maskScale[1] = e.scale2[1];
                r.maskOffset[0] = e.offset2[0] + e.scroll2[0] * slideAge;
                r.maskOffset[1] = e.offset2[1] + e.scroll2[1] * slideAge;
                r.targetStart = e.targetStart; r.targetCount = e.targetCount;
                out.skin.push_back(r);
                out.draws.push_back(VfxDrawRec{0, 0, e.texture, e.mask, e.blend, KIND_SKIN, eidx, int(fxIndex), 0});
            };
            if((layer==Layer::Spectrum||collarEdge) && !once && e.rate>0 && !permanent){
                // Light_Ring emits every 2 s and fades over 3 s. Its UV scroll
                // starts at each birth. Keep both bands during their overlap.
                int last=int(std::floor(age*e.rate));
                int first=std::max(0,int(std::floor((age-life)*e.rate))+1);
                for(int birth=first;birth<=last;++birth){
                    float elapsed=age-birth/e.rate;
                    emitSkin(birth,clamp01(elapsed/life),elapsed);
                }
            }else emitSkin(cycle,uu,age);
            continue;
        }
        if (!opt.includeParticles) continue;

        if (kind == KIND_BEAM) {
            float4Like ss = evalCurve4(pack, e.sizesCurve, u);
            float sw = std::fabs(e.size[0] * ss.x) * U;
            float sh = std::fabs((std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]) * ss.y) * U;
            if (sh < 1e-5f) sh = 0.005f;

            Mat4f R = rotationEulerDeg(e.angle[0] + e.spin[0] * age, e.angle[1] + e.spin[1] * age, e.angle[2] + e.spin[2] * age);
            Vec3f center = opt.anchor + Vec3f(e.location[0], e.location[1], -e.location[2]) * U;
            Vec3f right = Vec3f(R.m[0], R.m[4], R.m[8]) * (sw * 0.5f);
            Vec3f down = Vec3f(R.m[1], R.m[5], R.m[9]) * (sh * 0.5f);
            if(opt.cast){
                const auto& a=*opt.cast;
                // layoutBeam uses the projected length, not the authored Y thickness.
                center=a.origin+a.axis*(a.range*.5f);
                right=a.across*(.5f*.255f*sw*a.unit/U);
                down=a.axis*(.5f*a.range);
                if(a.angry){
                    float radius=.5f*std::min(458.f*a.unit,.29f*sw*a.magnification);
                    right=camera.right*radius;down=camera.up*(-radius);
                }
                col[3]*=a.enter;
            }
            // In the portrait quad U is transverse, V runs from ring to tip.
            // Scroll the source along the shaft and keep the independent
            // mask centered. Crosswise scrolling wraps the core at the edges.
            VfxEmitter strip=e;
            if(opt.cast && e.scroll[0]!=0 && e.scroll[1]==0){
                strip.scroll[1]=strip.scroll[0];strip.scroll[0]=0;
            }
            QuadUv uv = spriteUv(pack, strip, age);
            size_t before = out.vertices.size();
            appendQuad(out, center, right, down, col, uv.uv, uv.muv);
            VfxDrawRec& r = out.draws.back();
            setRecordCommon(r, eidx, int(fxIndex), e, length(center - camera.pos), KIND_BEAM);
            bool heat=pack.emitterName(eidx)=="heatbeam";
            if(opt.cast && opt.cast->angry)r.surface.kind=heat?SpellSurface::FrontHeat:SpellSurface::Front;
            else if(heat)r.surface.kind=SpellSurface::Heat;
            else if(opt.cast)r.surface.kind=SpellSurface::Beam;
            r.firstVertex = uint32_t(before);

            continue;
        }

        if (kind == KIND_TRAIL && trailKind && trailKindPack && e.birth[3] > 0.0001f) {
            bool innerTrail=false;
            if(opt.darkWings){
                const auto name=pack.emitterName(eidx);
                innerTrail=name=="Temp_Trail8"||name=="Temp_Trail7";
            }
            buildTrailKindRibbon(out, *trailKindPack, *trailKind, e, eidx, int(fxIndex), camera, opt, time, slot, innerTrail);
            continue;
        }

        // Raw persistent emission tables: rate is drawn once per emitter slot, lifetime per particle slot.
        bool emissionAvailable = pd && probabilityPack && opt.usePersistentEmission && !once && e.life > 0.0f;
        float rateFactor = 1.0f;
        if (emissionAvailable && pd->curves[22] != UINT32_MAX)
            rateFactor = probabilityCurveAt(*probabilityPack, pd->curves[22], motionDeterministicUnit(probabilityPack->ref(eidx), "rate", slot, 0));
        bool emissionTables = emissionAvailable && (pd->curves[22] != UINT32_MAX || pd->curves[0] != UINT32_MAX);
        float effectiveRate = e.rate * rateFactor;
        int count = 1;
        if (!(once || permanent || life <= 0.0f)) {
            float rateForCount = emissionTables ? effectiveRate : e.rate;
            int cap = emissionTables ? 10 : int(opt.maxParticles);
            count = std::max(1, std::min(cap, int(std::ceil(rateForCount * life))));
        }
        for (int j = 0; j < count; ++j) {
            float particleLife = life;
            float phase = u;
            if (emissionAvailable && pd->curves[0] != UINT32_MAX) {
                float lifeFactor = probabilityCurveAt(*probabilityPack, pd->curves[0],
                    motionDeterministicUnit(probabilityPack->ref(eidx), "particleLifetime", j, 0));
                particleLife = std::max(0.05f, life * lifeFactor);
                phase = fractf(age / particleLife);
            }
            float step = count == 1 ? phase : fractf(phase + float(j) / float(count));
            float dt = particleLife > 0 ? step * particleLife : age;
            if (dt > age + 0.001f) continue;
            if (!once && e.until > 0.0f && time - dt > e.until + 1e-4f) continue;
            float ageUV = count > 1 ? dt : age;
            float4Like cc = evalCurve4(pack, e.colorsCurve, step);
            float c4[4] = {cc.x * e.birth[0], cc.y * e.birth[1], cc.z * e.birth[2], cc.w * e.birth[3]};
            VfxEmitter ep = e;
            float probScaleX = 1.0f, probScaleY = 1.0f;
            if (pd && (kind == KIND_SPRITE || kind == KIND_MESH || kind == KIND_GROUND)) {
                float fc[4], fa[3], fsp[3], fsc[2], fof[2];
                for (int ch = 0; ch < 4; ++ch) fc[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 3, ch, j);
                for (int ch = 0; ch < 3; ++ch) {
                    fa[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 4, ch, j);
                    fsp[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 5, ch, j);
                    ep.angle[ch] *= fa[ch]; ep.spin[ch] *= fsp[ch];
                }
                for (int ch = 0; ch < 2; ++ch) {
                    fsc[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 6, ch, j);
                    fof[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 9, ch, j);
                    ep.scroll[ch] *= fsc[ch]; ep.offset[ch] *= fof[ch];
                }
                for (int ch = 0; ch < 4; ++ch) c4[ch] *= fc[ch];
                probScaleX = std::fabs(probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 2, 0, j));
                probScaleY = std::fabs(probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 2, 1, j));
            }
            if (c4[3] < 0.003f) continue;
            float4Like ss = evalCurve4(pack, e.sizesCurve, step);
            float wUnits = std::fabs(e.size[0] * ss.x) * probScaleX;
            float hUnits = std::fabs((std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]) * ss.y) * probScaleY;

            float angScatter = count > 1 ? (float(j) * kGolden + float(slot) * 0.71f) : 0.0f;
            float baseAge = count == 1 ? (dt > 0 ? dt : 0.0f) : dt;
            float motionDisp[3] = {0.0f, 0.0f, 0.0f};
            if (md) motionDisplacement(*motionPack, *md, uint32_t(eidx), j, age, dt, particleLife, motionDisp);
            SpawnEval spawn; OrbitalEval orbital; bool hasSpawn = false, hasOrb = false;
            if (sd && probabilityShapePack && (kind == KIND_SPRITE || kind == KIND_MESH || kind == KIND_GROUND)) {
                if (sd->spawnIndex != UINT32_MAX) {
                    spawn = evaluateSpawnShape(*probabilityShapePack, *probabilityPack, uint32_t(eidx), probabilityShapePack->spawns[sd->spawnIndex], j, step, e.location);
                    hasSpawn = spawn.valid;
                }
                if (sd->orbitalIndex != UINT32_MAX) {
                    orbital = evaluateOrbital(*probabilityShapePack, *probabilityPack, uint32_t(eidx), probabilityShapePack->orbitals[sd->orbitalIndex], pd, j, dt, particleLife);
                    hasOrb = orbital.valid;
                }
            }
            if (hasSpawn && spawn.rotated) qRotate(spawn.q, motionDisp);
            float addMul = (md && !(md->flags & (1u << 6))) ? 0.0f : 1.0f;
            float cvx = (md && (md->flags & (1u << 5))) ? md->vec[15] : e.velocity[0];
            float cvy = (md && (md->flags & (1u << 5))) ? md->vec[16] : e.velocity[1];
            float cvz = (md && (md->flags & (1u << 5))) ? md->vec[17] : e.velocity[2];
            float bx = hasSpawn ? spawn.pos[0] : e.location[0];
            float by = hasSpawn ? spawn.pos[1] : e.location[1];
            float bz = hasSpawn ? spawn.pos[2] : e.location[2];
            float mx = bx + baseAge * addMul * cvx + motionDisp[0];
            float my = by + baseAge * addMul * cvy + motionDisp[1];
            float mz = bz + baseAge * addMul * cvz + motionDisp[2];
            Vec3f off = scatterXY(mx, my, angScatter);
            if (hasOrb) {
                float vv[3] = {off.x, off.y, mz}; qRotate(orbital.q, vv);
                off.x = vv[0]; off.y = vv[1]; mz = vv[2];
            }
            // R26: raw League authoring has -Z toward the character front;
            // native world has +Z toward camera. R24 special-cased only the
            // two Dance systems. Reflect every emitter-local particle offset
            // at this common boundary (motion, spawn shapes, orbitals and
            // authored location all feed mx/my/mz here).
            Vec3f center = opt.anchor + Vec3f(off.x, off.y, -mz) * U;
            if(opt.darkWings){
                if(kind==KIND_SPRITE)opt.darkWings->drift(e,dt,U,center,opt.anchor,wUnits,hUnits);
                if(kind==KIND_MESH && e.wings==1)center=opt.darkWings->outer[e.location[0]>0?1:0].mid;
            }

            if (kind == KIND_MESH && e.model >= 0 && uint32_t(e.model) < pack.h->meshCount) {
                const VfxMesh& mesh = pack.meshes[e.model];
                if (mesh.vertexCount == 0) continue;
                float sizeZ = std::fabs(e.size[2]) > 1e-6f ? e.size[2] : (std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]);
                float sz[3] = {ss.x, ss.y, ss.z};
                Vec3f sc{
                    e.size[0] * sz[0] * U * probScaleX,
                    (std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]) * sz[1] * U * probScaleY,
                    sizeZ * sz[2] * U};
                Mat4f R = rotationEulerDeg(ep.angle[0] + ep.spin[0] * ageUV, ep.angle[1] + ep.spin[1] * ageUV, ep.angle[2] + ep.spin[2] * ageUV);
                if (hasOrb) mat4LeftMultiplyQuat(orbital.q, R);
                if(opt.shieldRadius>0 && appendShield(out,pack,opt,camera,e,eidx,int(fxIndex),c4,spriteUv(pack,ep,ageUV),
                   {R.m[0],R.m[4],R.m[8]},{R.m[1],R.m[5],R.m[9]}))continue;
                if(opt.staff && e.model==opt.staff->mesh)R=mul(opt.staff->basis,R);
                VfxDrawRec rec;
                rec.firstVertex = uint32_t(out.vertices.size());
                rec.vertexCount = mesh.vertexCount;
                // Sample the source ANMD pose strip at particle age. The source has
                // no playback controller, so wrapping and inter-frame interpolation are approximate.
                float f=mesh.frames>1 ? std::fmod(dt/mesh.frameTime,float(mesh.frames-1)) : 0.f;
                uint32_t frame=uint32_t(f), next=std::min(frame+1,mesh.frames-1);
                for (uint32_t v = 0; v < mesh.vertexCount; ++v) {
                    VfxMeshVertex mv = pack.meshVertices[mesh.vertexStart+frame*mesh.vertexCount+v];
                    if(next!=frame){
                        const auto& b=pack.meshVertices[mesh.vertexStart+next*mesh.vertexCount+v];
                        for(int k=0;k<3;k++)mv.p[k]+=(b.p[k]-mv.p[k])*(f-frame);
                    }
                    Vec3f q{mv.p[0] * sc.x, mv.p[1] * sc.y, mv.p[2] * sc.z};
                    Vec3f wp{
                        center.x + R.m[0] * q.x + R.m[1] * q.y + R.m[2] * q.z,
                        center.y + R.m[4] * q.x + R.m[5] * q.y + R.m[6] * q.z,
                        center.z + R.m[8] * q.x + R.m[9] * q.y + R.m[10] * q.z};
                    // Raw VFX mesh-local Z is authored in the same reflected
                    // client space as emitter offsets. Reflect the complete
                    // raw-local result about the reflected emitter center.
                    // Staff/cast/dark/shoulder helpers below synthesize native
                    // geometry from posed character sockets and are excluded.
                    if(!opt.staff && !(opt.darkWings && e.wings==1))wp.z=2.f*center.z-wp.z;

                    if(opt.darkWings && e.wings==1){
                        wp=opt.darkWings->meshPoint(e.location[0]>0?1:0,v);
                        mv.a*=clamp01(mv.uv[1]*6.f);
                    }
                    if(opt.cast && opt.castMeshes) {
                        const auto& a=*opt.cast;
                        const float shrink=pack.emitterName(eidx)=="spire_center2"?std::max(.12f,a.shrink):1.f;
                        // Reference r_cas meshes are anchored at the staff, not at the model origin.
                        Vec3f dir{R.m[0]*mv.p[0]+R.m[1]*mv.p[1]+R.m[2]*mv.p[2],
                                  R.m[4]*mv.p[0]+R.m[5]*mv.p[1]+R.m[6]*mv.p[2],
                                  R.m[8]*mv.p[0]+R.m[9]*mv.p[1]+R.m[10]*mv.p[2]};
                        wp=a.origin+castPlane(a,dir)*(wUnits*a.ringScale*shrink*a.unit);
                    }
                    float du = std::fabs(e.scale[0]) > 1e-6f ? 1.0f / e.scale[0] : 1.0f;
                    float dv = std::fabs(e.scale[1]) > 1e-6f ? 1.0f / e.scale[1] : 1.0f;
                    float cellU = du, cellV = dv, offCellU = 0.0f, offCellV = 0.0f;
                    int frames = std::max(1, int(std::lround(double(e.frames))));
                    float cols = std::fabs(e.scale[0]), rows = std::fabs(e.scale[1]);
                    bool flipbook = frames > 1 && cols >= 1 && rows >= 1 && std::round(cols) == cols && std::round(rows) == rows && cols * rows > 1.0f;
                    if (flipbook) {
                        bool flipU = e.scale[0] < 0, flipV = e.scale[1] < 0;
                        int frame = int(std::floor(double(e.first) + double(e.fps) * ageUV));
                        frame %= frames; if (frame < 0) frame += frames;
                        int ccol = frame % int(cols), crow = (frame / int(cols)) % int(rows);
                        cellU = 1.0f / cols; cellV = 1.0f / rows;
                        offCellU = ccol * cellU; offCellV = crow * cellV;
                        if (flipU) { cellU = -cellU; offCellU += 1.0f / cols; }
                        if (flipV) { cellV = -cellV; offCellV += 1.0f / rows; }
                    }
                    float uBase = ep.offset[0] + ep.scroll[0] * ageUV;
                    float vBase = ep.offset[1] + ep.scroll[1] * ageUV;
                    float uTex = mv.uv[0] * cellU + offCellU + uBase;
                    float vTex = mv.uv[1] * cellV + offCellV + vBase;
                    float mScaleU = std::fabs(e.scale2[0]) > 1e-6f ? 1.0f / e.scale2[0] : 1.0f;
                    float mScaleV = std::fabs(e.scale2[1]) > 1e-6f ? 1.0f / e.scale2[1] : 1.0f;
                    float mOffU = e.offset2[0] + e.scroll2[0] * ageUV;
                    float mOffV = e.offset2[1] + e.scroll2[1] * ageUV;
                    float mu = mv.uv[0] * mScaleU + mOffU;
                    float mvuv = mv.uv[1] * mScaleV + mOffV;
                    float cAlpha[4] = {c4[0], c4[1], c4[2], clamp01(c4[3] * mv.a * (opt.castMeshes && opt.cast ? opt.cast->enter : 1.f))};
                    out.vertices.push_back(makeVertex(wp, cAlpha, uTex, vTex, mu, mvuv));
                }
                setRecordCommon(rec, eidx, int(fxIndex), e, length(center - camera.pos), KIND_MESH);
                out.draws.push_back(rec);
                continue;
            }

            if (kind == KIND_TRAIL) {
                float trailVel[3] = {e.velocity[0], e.velocity[1], e.velocity[2]};
                if (md) motionTrailVelocity(*motionPack, *md, uint32_t(eidx), j, age, dt, particleLife, e.velocity, trailVel);
                appendTrail(out, pack, e, eidx, int(fxIndex), camera, opt, opt.anchor, c4, wUnits, ageUV, dt, j, step, trailVel);
                continue;
            }

            bool isGround = kind == KIND_GROUND;
            if (isGround && hUnits < 1.5f) hUnits = wUnits;
            QuadUv uv = spriteUv(pack, ep, ageUV);

            Vec3f right, down;
            float angle = deg2rad(ep.angle[0] + ep.spin[0] * ageUV);
            if (hasOrb) angle += orbital.angles[2];
            if (isGround) {
                Mat4f R = rotationEulerDeg(ep.angle[0] + ep.spin[0] * ageUV, ep.angle[1] + ep.spin[1] * ageUV, ep.angle[2] + ep.spin[2] * ageUV);
                if (hasOrb) mat4LeftMultiplyQuat(orbital.q, R);
                right = Vec3f(R.m[0], R.m[4], R.m[8]) * (wUnits * U * 0.5f);
                down = Vec3f(R.m[1], R.m[5], R.m[9]) * (hUnits * U * 0.5f);
            } else {
                float cs = std::cos(angle), sn = std::sin(angle);
                right = (camera.right * cs - camera.up * sn) * (wUnits * U * 0.5f);
                down = (camera.right * (-sn) - camera.up * cs) * (hUnits * U * 0.5f);
            }
            if(opt.cast){
                const auto& a=*opt.cast;
                const auto name=pack.emitterName(eidx);
                if(opt.castMeshes){
                    c4[3]*=a.enter;
                    // Portrait space represents 2000 source units along the beam.
                    // Project motion and box spawns too. Sending -Z down the
                    // camera depth axis puts fast comets behind the caster.
                    const float crossScale=.255f*a.unit, alongScale=a.range/2000.f;
                    if(name=="CenterFlare"||name=="CenterFlare1"||name.rfind("Flame_Shockwave",0)==0||
                       name.rfind("Temp_GroundGlow",0)==0){
                        center=a.origin;
                    }else if(a.angry){
                        if(name=="Cracks_Alpha"||name=="Cracks_Add")continue;
                        center=a.origin+(camera.right*off.x+camera.up*off.y)*crossScale;
                        right=camera.right*(wUnits*.5f*crossScale);down=camera.up*(-hUnits*.5f*crossScale);
                    }else if(name=="Cracks_Alpha"||name=="Cracks_Add"){
                        center=a.origin+a.axis*(a.range*.5f)-camera.up*(28*a.unit);
                        // Scorched ground runs vertically on the source tile.
                        // Scale the footprint in the same 2000-unit plane
                        // as its length. Foreshorten its transverse extent.
                        right=a.across*(.5f*hUnits*alongScale*a.compression);
                        down=a.axis*(.5f*std::min(wUnits*.3f*a.unit,a.range));
                    }else{
                        float along=std::clamp(-mz*alongScale,0.f,a.range);
                        center=a.origin+a.axis*along+a.across*(off.x*crossScale)+camera.up*(off.y*crossScale);
                        if(isGround && e.velocity[2]<-1000.f){
                            // The R_Bullet texture has a vertical streak.
                            right=a.across*(.5f*hUnits*crossScale);
                            down=a.axis*(.5f*wUnits*alongScale);
                        }else if(!isGround){
                            right=right*(crossScale/U);
                            down=down*(crossScale/U);
                        }
                    }
                }
                else if(name=="WIDTH_Refraction_L"||name=="WIDTH_Refraction_R"||name=="Burnt"||name=="Burnt1"){
                    if(a.angry)continue;
                    center=a.origin+a.axis*(a.range*.5f)+a.across*(e.location[0]*a.unit*.255f);
                    right=a.across*(std::max(1.2f*a.unit,wUnits*a.unit*.255f)*.5f);
                    down=a.axis*(a.range*.5f);
                }else if(name.rfind("END_Beam_",0)==0){
                    center=a.origin;
                    float rot=name=="END_Beam_ROTATING"?angle:a.direction;
                    float w=wUnits*a.ringScale*a.unit;
                    float h=name=="END_Beam_"?w:hUnits*a.ringScale*a.unit*.58f;
                    right=(camera.right*std::cos(rot)-camera.up*std::sin(rot))*(w*.5f);
                    down=(camera.right*(-std::sin(rot))-camera.up*std::cos(rot))*(h*.5f);
                    c4[3]*=std::clamp((1-a.shrink)*1.45f,0.f,1.f);
                }else if(name.rfind("END_Ground_",0)==0){
                    center=a.origin+a.axis*a.range;
                    right=camera.right*(wUnits*a.unit*.5f);
                    down=camera.up*(-hUnits*a.unit*.5f);
                    c4[3]*=a.enter;
                }else if(name.rfind("Stars_Disperse",0)==0){
                    center=a.origin+a.axis*(clamp01(mz/2000.f)*a.range)+a.across*(off.x*.255f*a.unit);
                    right=right*.255f;down=down*.255f;
                }
            }
            if(opt.shieldRadius>0 && appendShield(out,pack,opt,camera,e,eidx,int(fxIndex),c4,uv,right,down))continue;
            size_t before = out.vertices.size();
            appendQuad(out, center, right, down, c4, uv.uv, uv.muv);
            VfxDrawRec& rec = out.draws.back();
            setRecordCommon(rec, eidx, int(fxIndex), e, length(center - camera.pos), isGround ? KIND_GROUND : KIND_SPRITE);
            if(opt.cast && !opt.castMeshes && pack.emitterName(eidx).rfind("END_Ground_",0)==0)
                rec.surface.kind=SpellSurface::Impact;
            rec.firstVertex = uint32_t(before);
        }
    }
    out.recordCount = uint32_t(out.draws.size());
    return out;
}

void sortFarToNear(CompiledVfx& compiled, const Vec3f& cameraPos) {
    (void)cameraPos;
    std::stable_sort(compiled.draws.begin(), compiled.draws.end(), [](const VfxDrawRec& a, const VfxDrawRec& b) {
        if (a.kind == KIND_SKIN || b.kind == KIND_SKIN) {
            if (a.kind == KIND_SKIN && b.kind == KIND_SKIN) return false;
            return a.kind != KIND_SKIN;
        }
        return a.depth > b.depth;
    });
}

} // namespace luxvfx
using namespace luxvfx;

void VfxSlotRuntime::reset() {
    slots.clear(); histories.clear(); instances.clear(); pending.clear();
    stats={}; nextChild=0x80000000u; frame=0;
}
void VfxSlotRuntime::beginFrame() {
    ++frame; stats={}; pending.clear();
}
void VfxSlotRuntime::endFrame() {
    // Releasing a parent, action or form also releases its child slots and trails.
    for(auto it=slots.begin();it!=slots.end();)
        if(it->second.lastFrame!=frame)it=slots.erase(it);else ++it;
    for(auto it=histories.begin();it!=histories.end();)
        if(it->second.frame!=frame)it=histories.erase(it);else ++it;
    for(auto it=instances.begin();it!=instances.end();)
        if(it->second.frame!=frame)it=instances.erase(it);else ++it;
}
uint32_t VfxSlotRuntime::childId(uint32_t parent,const ChildInstance& c) {
    auto& entry=instances[{parent,c.emitter,c.seed,c.edge}];
    if(!entry.id)entry.id=nextChild++;
    entry.frame=frame;
    return entry.id;
}
void VfxSlotRuntime::sampleAnchor(VfxCompileOptions& opt,float age) {
    auto& h=histories[opt.instance]; h.frame=frame;
    auto& a=h.samples;
    if(!a.empty() && age<a.back().first)a.clear();
    if(!a.empty() && age==a.back().first)a.back().second=opt.anchor;
    else a.emplace_back(age,opt.anchor);
    while(a.size()>2 && (a.size()>256 || a[1].first<age-3.f))a.erase(a.begin());
    opt.history=&a;
}
static float seedUnit(uint32_t seed) {
    seed^=seed>>16;seed*=0x7feb352du;seed^=seed>>15;seed*=0x846ca68bu;seed^=seed>>16;
    return float(seed>>8)*(1.f/16777216.f);
}

// Evaluate one live, identified particle. This is the stateful counterpart of the stateless
// particle loop above: position, probability attributes, colour/size curves, motion, shape/orbital,
// ANM mesh pose and UV/flipbook use the same first-hand raw fields and the particle's stable seed
// and birth/life, but the particle list itself is persistent across frames.
static void emitSlotParticle(VfxSlotRuntime& rt, CompiledVfx& out, const VfxPack& pack, const VfxEmitter& e, int eidx, int srcFx,
                             const VfxSlotParticle& p, float localEmitterAge, const VfxCompileCamera& camera,
                             const VfxCompileOptions& opt, const MotionPack* motionPack,
                             const ProbabilityPack* probabilityPack, const ProbabilityShapePack* probabilityShapePack) {
    const int kind = e.kind;
    const float U = opt.unitScale;
    const int particle = int(p.seed);
    const EmitterStyle style = opt.emission ? opt.emission->styles[eidx] : EmitterStyle{};
    const float dt = localEmitterAge - p.birth; // particle age
    const float life = p.life > 0.0f ? p.life : 1.0f;
    const float step = clamp01(dt / life);
    const float ageUV = dt;
    if (dt < 0.0f || dt > life + 1e-4f) return;
    const MotionDesc* md = (motionPack && eidx < int(motionPack->h->emitterCount) && motionPack->descs[eidx].flags != 0) ? &motionPack->descs[eidx] : nullptr;
    const ProbabilityDesc* pd = (probabilityPack && eidx < int(probabilityPack->h->emitterCount) && probabilityPack->descs[eidx].flags != 0) ? &probabilityPack->descs[eidx] : nullptr;
    const ProbabilityShapeDesc* sd = (probabilityShapePack && probabilityShapePack->hasEntry(uint32_t(eidx))) ? &probabilityShapePack->descs[eidx] : nullptr;
    float4Like cc = evalCurve4(pack, e.colorsCurve, step);
    float c4[4] = {cc.x * e.birth[0], cc.y * e.birth[1], cc.z * e.birth[2], cc.w * e.birth[3]};
    VfxEmitter ep = e;
    float probScaleX = 1.0f, probScaleY = 1.0f;
    if (pd && (kind == KIND_SPRITE || kind == KIND_MESH || kind == KIND_GROUND)) {
        float fc[4], fa[3], fsp[3], fsc[2], fof[2];
        for (int ch = 0; ch < 4; ++ch) fc[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 3, ch, particle);
        for (int ch = 0; ch < 3; ++ch) {
            fa[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 4, ch, particle);
            fsp[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 5, ch, particle);
            ep.angle[ch] *= fa[ch]; ep.spin[ch] *= fsp[ch];
        }
        for (int ch = 0; ch < 2; ++ch) {
            fsc[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 6, ch, particle);
            fof[ch] = probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 9, ch, particle);
            ep.scroll[ch] *= fsc[ch]; ep.offset[ch] *= fof[ch];
        }
        for (int ch = 0; ch < 4; ++ch) c4[ch] *= fc[ch];
        probScaleX = std::fabs(probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 2, 0, particle));
        probScaleY = std::fabs(probabilityFactor(*probabilityPack, *pd, uint32_t(eidx), 2, 1, particle));
    }
    const bool draw=e.texture>=0 && c4[3]>=.003f;
    if(!draw && !style.childCount)return;
    if(style.flags&EmitterStyle::Uniform)probScaleY=probScaleX;
    if(ep.frames>1){
        if(style.flags&EmitterStyle::RandomFrame)
            ep.first+=int(seedUnit(p.seed)*ep.frames);
        else if(ep.fps==0 && e.life>0)
            ep.fps=float(ep.frames)/life;
    }
    float4Like ss = evalCurve4(pack, e.sizesCurve, step);
    float wUnits = std::fabs(e.size[0] * ss.x) * probScaleX;
    float hUnits = std::fabs((std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]) * ss.y) * probScaleY;
    float motionDisp[3] = {0, 0, 0};
    if (md) motionDisplacement(*motionPack, *md, uint32_t(eidx), particle, localEmitterAge, dt, life, motionDisp);
    SpawnEval spawn; OrbitalEval orbital; bool hasSpawn = false, hasOrb = false;
    if (sd && probabilityShapePack && (kind == KIND_SPRITE || kind == KIND_MESH || kind == KIND_GROUND)) {
        if (sd->spawnIndex != UINT32_MAX) {
            spawn = evaluateSpawnShape(*probabilityShapePack, *probabilityPack, uint32_t(eidx), probabilityShapePack->spawns[sd->spawnIndex], particle, step, e.location);
            hasSpawn = spawn.valid;
        }
        if (sd->orbitalIndex != UINT32_MAX) {
            orbital = evaluateOrbital(*probabilityShapePack, *probabilityPack, uint32_t(eidx), probabilityShapePack->orbitals[sd->orbitalIndex], pd, particle, dt, life);
            hasOrb = orbital.valid;
        }
    }
    if (hasSpawn && spawn.rotated) qRotate(spawn.q, motionDisp);
    const float addMul = (md && !(md->flags & (1u << 6))) ? 0.0f : 1.0f;
    const float cvx = (md && (md->flags & (1u << 5))) ? md->vec[15] : e.velocity[0];
    const float cvy = (md && (md->flags & (1u << 5))) ? md->vec[16] : e.velocity[1];
    const float cvz = (md && (md->flags & (1u << 5))) ? md->vec[17] : e.velocity[2];
    const float bx = hasSpawn ? spawn.pos[0] : e.location[0];
    const float by = hasSpawn ? spawn.pos[1] : e.location[1];
    const float bz = hasSpawn ? spawn.pos[2] : e.location[2];
    float mx = bx + dt * addMul * cvx + motionDisp[0];
    float my = by + dt * addMul * cvy + motionDisp[1];
    float mz = bz + dt * addMul * cvz + motionDisp[2];
    if (hasOrb) { float vv[3] = {mx, my, mz}; qRotate(orbital.q, vv); mx = vv[0]; my = vv[1]; mz = vv[2]; }
    // A bind weight of one follows the live bone. Zero retains the birth position.
    const float binding=style.binding(step);
    if(binding>0)++rt.stats.boundParticles;
    const Vec3f pivot=binding==1.f?opt.anchor:p.anchor+(opt.anchor-p.anchor)*binding;
        // Persistent sprite/ground/mesh emitters use the same raw→native
        // reflection as the stateless path above.
        Vec3f center = pivot + Vec3f(mx, my, -mz) * U;
    if(opt.darkWings){
        if(kind==KIND_SPRITE)opt.darkWings->drift(e,dt,U,center,pivot,wUnits,hUnits);
        if(kind==KIND_MESH && e.wings==1)center=opt.darkWings->outer[e.location[0]>0?1:0].mid;
    }
    // Ground quads on missile FX carry an offset for the full-size map
    // missile. Place those that would be underground on the preview floor.
    bool floorQuad=opt.onStage && kind==KIND_GROUND && e.location[1]<0 && center.y<.03f;
    if(floorQuad){
        // Project the ground footprint onto the same shorter stage as the flight.
        center=pivot+(center-pivot)*opt.floorScale;
        center.y=.01f;
        wUnits*=opt.floorScale; hUnits*=opt.floorScale;
    }
    auto children=[&](const Mat4f& basis,Vec3f scale,bool rawClientSpace) {
        for(uint32_t i=0;i<style.childCount;++i){
            uint32_t edge=style.firstChild+i;
            auto& c=opt.emission->children[edge];
            if(seedUnit(p.seed+edge+101)>=c.chance(seedUnit(p.seed+edge+37)))continue;
            Vec3f local{c.socket.x*scale.x,c.socket.y*scale.y,c.socket.z*scale.z};
            Vec3f socketOffset=transformPoint(basis,local);
            if(rawClientSpace)socketOffset.z=-socketOffset.z; // raw emitter-local children
            rt.pending.push_back({uint32_t(eidx),p.seed,edge,center+socketOffset,dt});
        }
    };
    if(kind!=KIND_MESH && style.childCount)children(Mat4f{},Vec3f{1,1,1},true);
    if(!draw && kind!=KIND_MESH)return;
    if (kind == KIND_MESH && e.model >= 0 && uint32_t(e.model) < pack.h->meshCount) {
        const VfxMesh& mesh = pack.meshes[e.model];
        if (mesh.vertexCount == 0) return;
        float sizeZ = std::fabs(e.size[2]) > 1e-6f ? e.size[2] : (std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]);
        float sz[3] = {ss.x, ss.y, ss.z};
        Vec3f sc{e.size[0] * sz[0] * U * probScaleX, (std::fabs(e.size[1]) > 1e-6f ? e.size[1] : e.size[0]) * sz[1] * U * probScaleY, sizeZ * sz[2] * U};
        Mat4f R = rotationEulerDeg(ep.angle[0] + ep.spin[0] * ageUV, ep.angle[1] + ep.spin[1] * ageUV, ep.angle[2] + ep.spin[2] * ageUV);
        if (hasOrb) mat4LeftMultiplyQuat(orbital.q, R);
        if(opt.shieldRadius>0 && appendShield(out,pack,opt,camera,e,eidx,srcFx,c4,spriteUv(pack,ep,ageUV),
           {R.m[0],R.m[4],R.m[8]},{R.m[1],R.m[5],R.m[9]}))return;
        if(opt.staff && e.model==opt.staff->mesh)R=mul(opt.staff->basis,R);
        if(opt.shoulder && e.wings==1){
            const auto& g=opt.shoulder[e.location[0]>0?1:0];
            if(g.valid()){
                // Register the SCB sheet to the two animated prongs in 3D.
                // The source root and tip are the V=1 and V=0 edge midpoints.
                // A rigid change of basis and uniform scale preserve the
                // original curved mesh, UVs, mask, scroll and vertex alpha.
                auto source=[&](float u,float v){
                    auto& pt=pack.meshVertices[mesh.vertexStart];
                    const VfxMeshVertex* best=&pt;
                    float err=1e6f;
                    for(uint32_t k=0;k<mesh.vertexCount;++k){
                        const auto& m=pack.meshVertices[mesh.vertexStart+k];
                        float d=std::fabs(m.uv[0]-u)+std::fabs(m.uv[1]-v);
                        if(d<err){err=d;best=&m;}
                    }
                    return transformPoint(R,{best->p[0]*sc.x,best->p[1]*sc.y,best->p[2]*sc.z});
                };
                auto root=(source(0,1)+source(1,1))*.5f;
                auto tip=(source(0,0)+source(1,0))*.5f;
                auto y=normalized(tip-root),x=source(1,.31f)-source(0,.31f);
                x=normalized(x-y*dot(y,x));
                auto z=cross(x,y);
                auto X=g.across,Y=normalized(g.tip-g.base),Z=cross(X,Y);
                float scale=1.23f*length(g.tip-g.base)/std::max(.001f,length(tip-root));
                Mat4f basis;
                for(int k=0;k<3;++k){
                    auto a=k==0?x:k==1?y:z;
                    basis.m[4*k]=a.x; basis.m[4*k+1]=a.y; basis.m[4*k+2]=a.z;
                }
                Mat4f target;
                target.m[0]=X.x; target.m[1]=Y.x; target.m[2]=Z.x;
                target.m[4]=X.y; target.m[5]=Y.y; target.m[6]=Z.y;
                target.m[8]=X.z; target.m[9]=Y.z; target.m[10]=Z.z;
                auto fit=mul(target,basis);
                center=g.base-transformPoint(fit,root)*scale;
                R=mul(fit,R);sc=sc*scale;
            }
        }
        const bool rawMeshTransform=!(opt.darkWings && e.wings==1) && !(opt.staff && e.model==opt.staff->mesh) && !(opt.shoulder && e.wings==1);
        if(style.childCount)children(R,sc,rawMeshTransform);
        if(!draw)return;
        VfxDrawRec rec; rec.firstVertex = uint32_t(out.vertices.size()); rec.vertexCount = mesh.vertexCount;
        float f = mesh.frames > 1 ? std::fmod(dt / mesh.frameTime, float(mesh.frames - 1)) : 0.0f;
        uint32_t frame = uint32_t(f), next = std::min(frame + 1, mesh.frames - 1);
        for (uint32_t v = 0; v < mesh.vertexCount; ++v) {
            VfxMeshVertex mv = pack.meshVertices[mesh.vertexStart + frame * mesh.vertexCount + v];
            if (next != frame) {
                const auto& b = pack.meshVertices[mesh.vertexStart + next * mesh.vertexCount + v];
                for (int k = 0; k < 3; ++k) mv.p[k] += (b.p[k] - mv.p[k]) * (f - frame);
            }
            Vec3f q{mv.p[0] * sc.x, mv.p[1] * sc.y, mv.p[2] * sc.z};
            Vec3f wp{center.x + R.m[0] * q.x + R.m[1] * q.y + R.m[2] * q.z,
                     center.y + R.m[4] * q.x + R.m[5] * q.y + R.m[6] * q.z,
                     center.z + R.m[8] * q.x + R.m[9] * q.y + R.m[10] * q.z};
            if(!opt.staff && !(opt.darkWings && e.wings==1) && !(opt.shoulder && e.wings==1))wp.z=2.f*center.z-wp.z;
            if(opt.darkWings && e.wings==1){
                wp=opt.darkWings->meshPoint(e.location[0]>0?1:0,v);
                mv.a*=clamp01(mv.uv[1]*6.f);
            }
            float du = std::fabs(e.scale[0]) > 1e-6f ? 1.0f / e.scale[0] : 1.0f;
            float dv = std::fabs(e.scale[1]) > 1e-6f ? 1.0f / e.scale[1] : 1.0f;
            float cellU = du, cellV = dv, offCellU = 0.0f, offCellV = 0.0f;
            int frames = std::max(1, int(std::lround(double(e.frames))));
            float cols = std::fabs(e.scale[0]), rows = std::fabs(e.scale[1]);
            bool flipbook = frames > 1 && cols >= 1 && rows >= 1 && std::round(cols) == cols && std::round(rows) == rows && cols * rows > 1.0f;
            if (flipbook) {
                bool flipU = e.scale[0] < 0, flipV = e.scale[1] < 0;
                int fno = int(std::floor(double(ep.first) + double(ep.fps) * ageUV));
                fno %= frames; if (fno < 0) fno += frames;
                int ccol = fno % int(cols), crow = (fno / int(cols)) % int(rows);
                cellU = 1.0f / cols; cellV = 1.0f / rows; offCellU = ccol * cellU; offCellV = crow * cellV;
                if (flipU) { cellU = -cellU; offCellU += 1.0f / cols; }
                if (flipV) { cellV = -cellV; offCellV += 1.0f / rows; }
            }
            float uTex = mv.uv[0] * cellU + offCellU + ep.offset[0] + ep.scroll[0] * ageUV;
            float vTex = mv.uv[1] * cellV + offCellV + ep.offset[1] + ep.scroll[1] * ageUV;
            float mScaleU = std::fabs(e.scale2[0]) > 1e-6f ? 1.0f / e.scale2[0] : 1.0f;
            float mScaleV = std::fabs(e.scale2[1]) > 1e-6f ? 1.0f / e.scale2[1] : 1.0f;
            float mu = mv.uv[0] * mScaleU + e.offset2[0] + e.scroll2[0] * ageUV;
            float mvuv = mv.uv[1] * mScaleV + e.offset2[1] + e.scroll2[1] * ageUV;
            float cAlpha[4] = {c4[0], c4[1], c4[2], clamp01(c4[3] * mv.a)};
            out.vertices.push_back(makeVertex(wp, cAlpha, uTex, vTex, mu, mvuv));
        }
        setRecordCommon(rec, eidx, srcFx, e, length(center - camera.pos), KIND_MESH);
        out.draws.push_back(rec);
        return;
    }
    if (kind != KIND_SPRITE && kind != KIND_GROUND) return;
    bool isGround = kind == KIND_GROUND;
    if (isGround && hUnits < 1.5f) hUnits = wUnits;
    QuadUv uv = spriteUv(pack, ep, ageUV);
    Vec3f right, down;
    float angle = deg2rad(ep.angle[0] + ep.spin[0] * ageUV);
    if (hasOrb) angle += orbital.angles[2];
    if((style.flags&EmitterStyle::Direction) && !isGround){
        // The derivative of the motion curve supplies the projected long axis.
        float past[3]={}; float delta=std::min(.005f,dt);
        if(md && delta>0)motionDisplacement(*motionPack,*md,uint32_t(eidx),particle,localEmitterAge-delta,dt-delta,life,past);
        if(hasSpawn && spawn.rotated)qRotate(spawn.q,past);
        Vec3f dir{motionDisp[0]-past[0]+delta*cvx*addMul,motionDisp[1]-past[1]+delta*cvy*addMul,motionDisp[2]-past[2]+delta*cvz*addMul};
        if(length(dir)>1e-5f)angle+=std::atan2(dot(dir,camera.right),dot(dir,camera.up));
    }
    if(floorQuad){
        const float yaw=deg2rad(ep.angle[1]+ep.angle[2]+(ep.spin[1]+ep.spin[2])*dt);
        float cs=std::cos(yaw),sn=std::sin(yaw);
        right=Vec3f{cs,0,-sn}*(wUnits*U*.5f);
        down=Vec3f{sn,0,cs}*(hUnits*U*.5f);
    }else if (isGround) {
        Mat4f R = rotationEulerDeg(ep.angle[0] + ep.spin[0] * ageUV, ep.angle[1] + ep.spin[1] * ageUV, ep.angle[2] + ep.spin[2] * ageUV);
        if (hasOrb) mat4LeftMultiplyQuat(orbital.q, R);
        right = Vec3f(R.m[0], R.m[4], R.m[8]) * (wUnits * U * 0.5f);
        down = Vec3f(R.m[1], R.m[5], R.m[9]) * (hUnits * U * 0.5f);
    } else {
        float cs = std::cos(angle), sn = std::sin(angle);
        right = (camera.right * cs - camera.up * sn) * (wUnits * U * 0.5f);
        down = (camera.right * (-sn) - camera.up * cs) * (hUnits * U * 0.5f);
    }
    if(opt.shieldRadius>0 && appendShield(out,pack,opt,camera,e,eidx,srcFx,c4,uv,right,down))return;
    size_t before = out.vertices.size();
    appendQuad(out, center, right, down, c4, uv.uv, uv.muv);
    if(style.uvSpin!=0){
        float theta=deg2rad(style.uvSpin*dt),c=std::cos(theta),s=std::sin(theta);
        float cx=(uv.uv[0]+uv.uv[2])*.5f,cy=(uv.uv[1]+uv.uv[3])*.5f;
        for(size_t k=before;k<out.vertices.size();++k){
            auto t=out.vertices[k].uv; float u=t[0]-cx,v=t[1]-cy;
            t[0]=cx+c*u-s*v;t[1]=cy+s*u+c*v;
        }
    }
    VfxDrawRec& rec = out.draws.back();
    setRecordCommon(rec, eidx, srcFx, e, length(center - camera.pos), isGround ? KIND_GROUND : KIND_SPRITE);
    rec.firstVertex = uint32_t(before);
}

void VfxSlotRuntime::advanceAndAppend(const VfxPack& pack, uint32_t fxIndex, float age, const Vec3f& anchor,
                                      const VfxCompileCamera& camera, const VfxCompileOptions& opt,
                                      const MotionPack* motionPack, const ProbabilityPack* probabilityPack,
                                      const ProbabilityShapePack* probabilityShapePack, CompiledVfx& out) {
    if (fxIndex >= pack.h->fxCount) return;
    const VfxFx& sys = pack.fx[fxIndex];
    const uint32_t instance=opt.instance==UINT32_MAX?fxIndex:opt.instance;
    ++stats.systems;
    for(uint32_t i=0;i<sys.emitterCount;++i) {
        const uint32_t idx=sys.emitterStart+i;
        const auto& e=pack.emitters[idx];
        const auto& style=opt.emission?opt.emission->styles[idx]:EmitterStyle{};
        const bool owned=e.kind==KIND_SPRITE||e.kind==KIND_GROUND||e.kind==KIND_MESH;
        if(!owned && !style.childCount)continue;
        if(opt.stormCollar && e.kind==KIND_SPRITE && pack.emitterName(idx)=="Lightning")continue;
        if((e.texture<0||e.birth[3]<=.0001f) && !style.childCount)continue;
        auto& slot=slots[(uint64_t(instance)<<32)|idx];
        ++stats.slots;
        float local=age-e.delay;
        if(slot.initialized && local<slot.lastLocal){
            slot={};++stats.restarts;
        }
        slot.lastFrame=frame;
        const auto* pd=probabilityPack && probabilityPack->descs[idx].flags ? &probabilityPack->descs[idx]:nullptr;
        const bool once=(e.flags&1u)!=0;
        const float stop=e.until>0?std::max(0.f,e.until-e.delay):1e16f;
        const bool permanent=e.life<0;
        const float life=permanent?stop:(e.life>0?e.life:1.f);
        float rate=e.rate;
        if(pd && opt.usePersistentEmission && pd->curves[22]!=UINT32_MAX)
            rate*=probabilityFactor(*probabilityPack,*pd,idx,8,0,int(i));
        rate=std::max(0.f,rate);
        // Emit on an absolute schedule. A short frame, a hitch and an initial
        // seek to the same age must address the same seeds and birth times.
        const uint64_t limit=std::clamp(opt.maxParticles,1u,256u);
        uint64_t due=0;
        if(local>=0.f){
            if(once)due=uint64_t(std::clamp(std::round(rate),1.f,float(limit)));
            else if(rate>0.f && stop>0.f){
                due=1+uint64_t(std::floor(double(local)*rate+1e-6));
                if(stop<1e15f)due=std::min(due,uint64_t(std::ceil(double(stop)*rate-1e-6)));
            }
        }
        auto& live=slot.live;
        live.erase(std::remove_if(live.begin(),live.end(),[&](auto& p){return local-p.birth>=p.life;}),live.end());
        const uint64_t first=std::max(slot.nextBirth,due>limit?due-limit:0);
        for(uint64_t k=first;k<due;++k){
            const float birth=once?0.f:float(double(k)/rate);
            const uint32_t seed=(idx*131u+7u+uint32_t(k))&0x7fffffffu;
            float lifetime=permanent ? stop-birth : life;
            if(!permanent && pd && pd->curves[0]!=UINT32_MAX)
                lifetime=std::max(.05f,life*probabilityFactor(*probabilityPack,*pd,idx,0,0,int(seed)));
            if(lifetime<=0 || local-birth>=lifetime)continue;
            const float u=slot.initialized&&local>slot.lastLocal?clamp01((birth-slot.lastLocal)/(local-slot.lastLocal)):1.f;
            Vec3f atBirth=(!slot.initialized || u>=1.f)?anchor:slot.lastAnchor+(anchor-slot.lastAnchor)*u;
            if(opt.onStage && opt.history && opt.history->size()>1)atBirth=historyAt(opt,e.delay+birth);
            if(live.size()>=limit)live.erase(live.begin());
            live.push_back({birth,lifetime,seed,atBirth});++stats.spawned;
            if(!slot.initialized)++stats.prewarmed;
        }
        slot.nextBirth=due;slot.lastAnchor=anchor;slot.lastLocal=local;slot.initialized=true;
        slot.active=local>=0 && !once && local<stop;
        if(!live.empty()||slot.active)++stats.activeSlots;
        for(auto& p:live){
            emitSlotParticle(*this,out,pack,e,idx,fxIndex,p,local,camera,opt,motionPack,probabilityPack,probabilityShapePack);
            ++stats.parentAnchoredParticles;
        }
        stats.liveParticles+=int(live.size());
    }
    out.recordCount=uint32_t(out.draws.size());
}
