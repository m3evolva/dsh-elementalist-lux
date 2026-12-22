// Native DXR visibility pass: primary rays from the live camera hit the skinned
// Lux triangles in the TLAS; a shadow ray and four hemisphere occlusion rays
// produce a per-pixel lighting/occlusion factor consumed by the D3D12 raster
// character shader. This is a real ray-traced effect, not a capability probe.
RaytracingAccelerationStructure gScene : register(t0);
StructuredBuffer<uint> gIdx : register(t1);
StructuredBuffer<float3> gPos : register(t2);
RWTexture2D<float> gOut : register(u0);

cbuffer FrameCB : register(b0) {
    row_major float4x4 gViewProj;
    row_major float4x4 gInvViewProj;
    float4 gCameraPos;
    float4 gViewport;
    float4 gLightDir;   // xyz = normalized direction from surface toward light
    float4 gLightColor;
    float4 gParams;
    float4 gParams2;
};

struct PrimaryPayload { float3 hitPos; float3 hitN; float hit; };
struct ShadowPayload { float hit; };

[shader("raygeneration")]
void RayGen() {
    uint2 idx = DispatchRaysIndex().xy;
    float2 dims = DispatchRaysDimensions().xy;
    if (idx.x >= (uint)dims.x || idx.y >= (uint)dims.y) return;
    float2 ndc = float2((idx.x + 0.5) / dims.x * 2.0 - 1.0, 1.0 - (idx.y + 0.5) / dims.y * 2.0);
    float4 pn = mul(gInvViewProj, float4(ndc, 0.0, 1.0));
    float4 pf = mul(gInvViewProj, float4(ndc, 1.0, 1.0));
    pn /= pn.w; pf /= pf.w;
    RayDesc ray;
    ray.Origin = gViewProj[3][3] == 1.0 ? pn.xyz : gCameraPos.xyz; // parallel portrait rays start on the near plane
    ray.Direction = normalize(pf.xyz - pn.xyz);
    ray.TMin = 0.001;
    ray.TMax = 50.0;
    PrimaryPayload p = {float3(0, 0, 0), float3(0, 0, 0), 0.0};
    TraceRay(gScene, RAY_FLAG_FORCE_OPAQUE, 0xFF, 0, 0, 0, ray, p);
    if (p.hit < 0.5) { gOut[idx] = 1.0; return; }

    float3 L = normalize(gLightDir.xyz);
    RayDesc sr;
    sr.Origin = p.hitPos + p.hitN * 0.008;
    sr.Direction = L;
    sr.TMin = 0.001;
    sr.TMax = 25.0;
    ShadowPayload sp = {0.0};
    TraceRay(gScene, RAY_FLAG_FORCE_OPAQUE | RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH, 0xFF, 1, 0, 1, sr, sp);
    float vis = sp.hit > 0.5 ? 0.0 : 1.0;

    float3 up = abs(p.hitN.y) < 0.9 ? float3(0, 1, 0) : float3(1, 0, 0);
    float3 tx = normalize(cross(up, p.hitN));
    float3 ty = cross(p.hitN, tx);
    static const float2 K[4] = { float2(0.42, 0.10), float2(-0.35, 0.32), float2(-0.16, -0.46), float2(0.22, -0.30) };
    int open = 0;
    for (int k = 0; k < 4; ++k) {
        float3 d = normalize(p.hitN + tx * K[k].x + ty * K[k].y);
        RayDesc ar;
        ar.Origin = p.hitPos + p.hitN * 0.008;
        ar.Direction = d;
        ar.TMin = 0.001;
        ar.TMax = 0.60;
        ShadowPayload ap = {0.0};
        TraceRay(gScene, RAY_FLAG_FORCE_OPAQUE | RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH, 0xFF, 1, 0, 1, ar, ap);
        if (ap.hit < 0.5) ++open;
    }
    float ao = float(open) / 4.0;
    float outv = saturate(lerp(0.55, 1.0, vis) * lerp(0.80, 1.0, ao));
    gOut[idx] = outv;
}

[shader("closesthit")]
void PrimaryClosestHit(inout PrimaryPayload p, in BuiltInTriangleIntersectionAttributes attr) {
    uint tri = PrimitiveIndex();
    uint i0 = gIdx[tri * 3 + 0];
    uint i1 = gIdx[tri * 3 + 1];
    uint i2 = gIdx[tri * 3 + 2];
    float3 p0 = gPos[i0], p1 = gPos[i1], p2 = gPos[i2];
    float b0 = 1.0 - attr.barycentrics.x - attr.barycentrics.y;
    p.hitPos = p0 * b0 + p1 * attr.barycentrics.x + p2 * attr.barycentrics.y;
    float3 n = normalize(cross(p1 - p0, p2 - p0));
    if (dot(n, WorldRayDirection()) > 0.0) n = -n;
    p.hitN = n;
    p.hit = 1.0;
}

[shader("miss")]
void PrimaryMiss(inout PrimaryPayload p) { p.hit = 0.0; }

[shader("closesthit")]
void ShadowClosestHit(inout ShadowPayload p, in BuiltInTriangleIntersectionAttributes attr) { p.hit = 1.0; }

[shader("miss")]
void ShadowMiss(inout ShadowPayload p) { p.hit = 0.0; }
