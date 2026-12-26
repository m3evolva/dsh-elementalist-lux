#define NOMINMAX
#include "lux_engine.h"
#include "lux_showcase.h"
#include "lux_reading.h"
#include <d3dcompiler.h>
#include <d3d12sdklayers.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <limits>
#include <stdexcept>

using Microsoft::WRL::ComPtr;

static const UINT SRV_ATLAS_BASE = 0;
static const UINT SRV_ATLAS_CAPACITY = 224; // atlas tiles occupy [0,223]; current atlas has 219 tiles
static const UINT SRV_BLANK = SRV_ATLAS_CAPACITY;
static const UINT SRV_CHAR = SRV_BLANK + 1;
static const UINT SRV_DEPTH = SRV_BLANK + 2;
static const UINT SRV_SCENE_HDR = SRV_BLANK + 3;
static const UINT SRV_BRIGHT = SRV_BLANK + 4;
static const UINT SRV_BLUR_A = SRV_BLANK + 5;
static const UINT SRV_BLUR_B = SRV_BLANK + 6;
static const UINT SRV_PALETTE = SRV_BLANK + 7;
static const UINT SRV_CHAR_TABLE = SRV_BLANK + 8; // contiguous [character texture t0, palette t1]
static const UINT SRV_PALETTE_ALT = SRV_BLANK + 9;
static const UINT SRV_SPRITE_PALETTE = SRV_BLANK + 10;
static const UINT SRV_ADDITIVE_HDR = SRV_BLANK + 11; // independent additive RGB light, never window coverage
static const UINT SRV_RT_OUT = SRV_BLANK + 12;
static const UINT SRV_RT_AS = SRV_BLANK + 13;
static const UINT SRV_RT_IDX = SRV_BLANK + 14;
static const UINT SRV_RT_POS = SRV_BLANK + 15;
static const UINT UAV_RT_OUT = SRV_BLANK + 16;
static const UINT SRV_WARD_TABLE = SRV_BLANK + 17; // book albedo + palette
static const UINT SRV_LDR = SRV_BLANK + 19; // tone-mapped RGBA input for the final FXAA resolve (243; ward table uses 241/242)
static const UINT SRV_CHAR_PBR = SRV_BLANK + 20; // R35 per-form tangent detail normal XY + roughness + metallic
static const UINT SRV_PBR_NEUTRAL = SRV_BLANK + 21; // neutral PBR for original book pass sharing character PSO
static const UINT SRV_HEAP_COUNT = 256;
static const UINT DXR_W = 256, DXR_H = 256;

// Identical skinning for the depth-writing surface and both equal-depth passes.
// All materials and lighting are evaluated in linear space.
static const std::string kSurface = R"HLSL(
cbuffer FrameCB : register(b0) {
    row_major float4x4 gViewProj; row_major float4x4 gInvViewProj;
    float4 gCameraPos; float4 gViewport; float4 gLightDir; float4 gLightColor; float4 gParams; float4 gParams2;
    float4 gWardPos; float4 gWardTint;
};
#ifdef ATTACHED_OVERLAY
StructuredBuffer<float4> gBones : register(t2);
cbuffer OverlayOffset : register(b2) { float4 gGhostOffset; };
#else
StructuredBuffer<float4> gBones : register(t1);
#endif
SamplerState gSampler : register(s0);
struct VSIn { float3 p : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; uint4 ji : JOINTS0; float4 wt : WEIGHTS0; };
struct VSOut { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; float3 N : TEXCOORD1; float3 world : TEXCOORD2; };
float4x4 boneMatrix(uint j) {
    return float4x4(gBones[j*4],gBones[j*4+1],gBones[j*4+2],gBones[j*4+3]);
}
float3 unitVector(float3 n) { return n*rsqrt(max(dot(n,n),1e-12)); }
VSOut VSMain(VSIn i) {
    float4x4 skin=i.wt.x*boneMatrix(i.ji.x)+i.wt.y*boneMatrix(i.ji.y)
                 +i.wt.z*boneMatrix(i.ji.z)+i.wt.w*boneMatrix(i.ji.w);
    VSOut o;
    o.world=mul(skin,float4(i.p,1)).xyz;
#ifdef ATTACHED_OVERLAY
    o.world+=gGhostOffset.xyz;
#endif
    o.pos=mul(gViewProj,float4(o.world,1));
    // Cofactors implement the inverse transpose up to a scalar. Zero-scale
    // bones are used to hide props, so avoid division by a determinant.
    float3 a=skin[0].xyz,b=skin[1].xyz,c=skin[2].xyz;
    float3x3 normalMatrix=float3x3(cross(b,c),cross(c,a),cross(a,b));
    o.N=unitVector(mul(normalMatrix,i.n));
    o.uv=i.uv;
    return o;
}
float3 viewVector(VSOut i) {
    return gViewProj[3][3]==1 ? unitVector(gCameraPos.xyz) : unitVector(gCameraPos.xyz-i.world);
}
float3 shade(VSOut i,float3 base,float visibility) {
    float3 N=unitVector(i.N), V=viewVector(i);
    N*=dot(N,V)<0?-1:1;
    // A broad key and cool hemisphere fill retain the painted shadows.
    float3 ambient=lerp(float3(.68,.65,.68),float3(.84,.88,.98),N.y*.5+.5);
    float wrap=saturate((dot(N,gLightDir.xyz)+.32)/1.32);
    float3 key=gLightColor.rgb*wrap*.36;
    float rim=pow(1-saturate(dot(N,V)),3)*saturate(N.y*.6+.5);
    float3 lit=base*(ambient+key)+(.035+.045*base)*float3(.75,.90,1)*rim;
    if(gWardPos.w>0){
        float3 delta=gWardPos.xyz-i.world;
        float d2=dot(delta,delta);
        float wrapLight=saturate(.25+.75*dot(N,unitVector(delta)));
        float fade=saturate(1-d2*gWardPos.w);
        lit+=gWardTint.rgb*(base+.035)*wrapLight*fade*fade/(1+24*d2);
    }
    return lerp(base,lit,gLightDir.w)*lerp(1,visibility,saturate(gParams.w));
}
)HLSL";
static const std::string kHlslChar=kSurface+R"HLSL(
Texture2D gAlbedo : register(t0);
Texture2D gPbr : register(t3);
Texture2D<float> gDxrVisibility : register(t2);
float4 PSMain(VSOut i) : SV_TARGET {
    float4 t=gAlbedo.Sample(gSampler,i.uv);
    float vis=gDxrVisibility.Sample(gSampler,i.pos.xy*gViewport.zw).r;
    float3 original=shade(i,t.rgb,vis);
    float4 material=gPbr.Sample(gSampler,i.uv);
    // R35 PBR: albedo, micro-detail normal, roughness and metallic are separate
    // maps. No vertex/index/bone data changes: the tangent frame comes from
    // world-position and UV screen derivatives for the already-skinned mesh.
    float3 N=unitVector(i.N),V=viewVector(i);
    N*=dot(N,V)<0?-1:1;
    float2 enc=material.rg*2-1;
    float nz=sqrt(saturate(1-dot(enc,enc)));
    float3 dp1=ddx(i.world),dp2=ddy(i.world);
    float2 du1=ddx(i.uv),du2=ddy(i.uv);
    float det=du1.x*du2.y-du2.x*du1.y;
    if(abs(det)>1e-9){
        float3 T=dp1*du2.y-dp2*du1.y;
        float3 B=dp2*du1.x-dp1*du2.x;
        T=unitVector(T-N*dot(N,T)); B=unitVector(B-N*dot(N,B));
        N=unitVector(T*enc.x+B*enc.y+N*nz);
    }
    float roughness=clamp(material.b,.08,1), metallic=saturate(material.a);
    float NoL=saturate(dot(N,gLightDir.xyz)),NoV=saturate(dot(N,V));
    float3 L=unitVector(gLightDir.xyz),H=unitVector(L+V);
    float NoH=saturate(dot(N,H)),VoH=saturate(dot(V,H));
    float alpha=max(roughness*roughness,.004),a2=alpha*alpha;
    float denom=NoH*NoH*(a2-1)+1;
    float D=a2/(3.14159265*denom*denom);
    float k=(roughness+1)*(roughness+1)/8;
    float G=(NoL/(NoL*(1-k)+k))*(NoV/(NoV*(1-k)+k));
    float3 F0=lerp(float3(.04,.04,.04),t.rgb,metallic),F=F0+(1-F0)*pow(1-VoH,5);
    float3 spec=D*G*F/(4*NoL*NoV+.001);
    float3 ambient=lerp(float3(.68,.65,.68),float3(.84,.88,.98),N.y*.5+.5);
    float wrap=saturate((dot(N,L)+.32)/1.32);
    float3 key=gLightColor.rgb*.36;
    float3 diffuse=t.rgb*(1-metallic);
    float3 lit=diffuse*(ambient*(1-.18*metallic)+key*wrap);
    lit+=spec*key*NoL*1.15;
    // Energy-conserving conductor response with a broad studio/hemisphere
    // reflection lobe. This keeps gold and silver richly lit instead of
    // blackening metals when their diffuse term is removed.
    lit+=ambient*F0*(1-roughness*.68)*(1.05+.42*metallic)*(.67+.33*pow(1-NoV,5));
    lit+=F0*key*metallic*(1-roughness)*wrap*.65;
    float rim=pow(1-NoV,3)*saturate(N.y*.6+.5);
    lit+=(.025+.025*t.rgb+F0*.025)*float3(.75,.90,1)*rim;
    float3 pbr=lerp(t.rgb,lit,gLightDir.w);
    // Ray-traced visibility occludes both diffuse and specular PBR energy.
    pbr*=lerp(1,vis,saturate(gParams.w));
    // Preserve original additive glow/material animation on transparent painted
    // tips. Opaque cloth, skin, gem and metal receive full PBR shading.
    float solid=smoothstep(.35,.88,t.a);
    return float4(lerp(original,pbr,solid)*t.a,t.a);
}
)HLSL";
static const std::string kHlslMatOverride=kSurface+R"HLSL(
cbuffer MatCB : register(b1) { float4 gMat; };
Texture2D gAlbedo : register(t0);
Texture2D gDest : register(t2);
Texture2D gBlend : register(t3);
Texture2D<float> gDxrVisibility : register(t4);
float4 PSMain(VSOut i) : SV_TARGET {
    float4 base=gAlbedo.Sample(gSampler,i.uv);
    float vis=gDxrVisibility.Sample(gSampler,i.pos.xy*gViewport.zw).r;
    float3 dest=pow(saturate(gDest.Sample(gSampler,i.uv).rgb),2.2);
    float mask=gBlend.Sample(gSampler,i.uv).r;
    float amount=gMat.z>.5?1:saturate(mask*gMat.y*gMat.x);
    float3 rgb=lerp(base.rgb,dest,amount);
    return float4(shade(i,rgb,vis)*base.a,base.a);
}
)HLSL";
static const std::string kHlslOverlay=std::string("#define ATTACHED_OVERLAY 1\n")+kSurface+R"HLSL(
cbuffer OverlayCB : register(b1) { float4 gColor; float4 gUv; float4 gMaskUv; float4 gRim; float4 gTint; float gLightLayer; };
Texture2D gTex : register(t0);
Texture2D gMask : register(t1);
float4 PSMain(VSOut i) : SV_TARGET {
    float4 t=gTex.Sample(gSampler,i.uv*gUv.xy+gUv.zw);
    float4 mask=gMask.Sample(gSampler,i.uv*gMaskUv.xy+gMaskUv.zw);
    // These two atlas tiles are painted in display space. Decode before
    // adding their light to HDR, so dark texels do not bleach the spectrum.
    if(gLightLayer>.5){
        float3 linearRGB=lerp(t.rgb/12.92,pow((t.rgb+.055)/1.055,2.4),step(.04045,t.rgb));
        t.rgb=linearRGB*(gLightLayer>1.5?1.65:1.0);
    }
    float4 c=t*gColor*mask;
    // Authored white cubemap reflection. Approximate the original shader's
    // grazing-angle response with its Fresnel amount and RGBA tint.
    if(gRim.x>.5){
        float nv=saturate(abs(dot(unitVector(i.N),viewVector(i))));
        float edge=pow(saturate(1-nv),max(.5,1-gRim.z));
        c.rgb*=gTint.rgb;
        c.a*=gTint.a*saturate(edge*(1+gRim.w)*(.5+gRim.y));
    }
    return float4(c.rgb*saturate(c.a),saturate(c.a));
}
)HLSL";

static const char* kHlslVfx = R"HLSL(
cbuffer FrameCB : register(b0) {
    row_major float4x4 gViewProj; row_major float4x4 gInvViewProj;
    float4 gCameraPos; float4 gViewport; float4 gLightDir; float4 gLightColor; float4 gParams; float4 gParams2;
};
cbuffer VfxCB : register(b1) {
    float4 gVfx; float4 gPaletteChannels; float4 gSphere;
    float4 gX; float4 gY; float4 gZ; float4 gST; float4 gMaskST;
};
Texture2D gTex : register(t0);
Texture2D gMask : register(t1);
Texture2D<float> gDepth : register(t2);
Texture2D gPalette : register(t3);
SamplerState gSampler : register(s0);
SamplerState gDepthSampler : register(s1);
struct VSIn { float3 p : POSITION; float4 c : COLOR0; float2 uv : TEXCOORD0; float2 muv : TEXCOORD1; };
struct VSOut {
    float4 pos : SV_POSITION; float2 uv : TEXCOORD0; float2 muv : TEXCOORD1; float4 c : COLOR0;
    float viewZ : TEXCOORD2;
    float2 quad : TEXCOORD3;
};
VSOut VSMain(VSIn i,uint id : SV_VertexID) {
    VSOut o;
    o.quad=float2(id==1||id==3||id==4,id==2||id==4||id==5);
    float4 cp = mul(gViewProj, float4(i.p, 1.0)); o.pos = cp; o.viewZ = gViewProj[3][3] == 1.0 ? cp.z * 8.0 : cp.w; o.uv = i.uv; o.muv = i.muv; o.c = i.c; return o;
}
)HLSL"
#include "shaders/lux_spell_surfaces.inl"
;

static const char* kHlslPost = R"HLSL(
cbuffer FrameCB : register(b0) {
    row_major float4x4 gViewProj; row_major float4x4 gInvViewProj;
    float4 gCameraPos; float4 gViewport; float4 gLightDir; float4 gLightColor; float4 gParams; float4 gParams2;
};
cbuffer PostCB : register(b1) { float4 gPost; float4 gPost2; };
Texture2D gT0 : register(t0);
Texture2D gT1 : register(t1);
Texture2D gT2 : register(t2);
SamplerState gSampler : register(s0);
struct VSOut { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };
VSOut VSMain(uint id : SV_VertexID) {
    float2 p = float2(float((id << 1) & 2), float(id & 2));
    VSOut o; o.pos = float4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); o.uv = p; return o;
}
float3 display(float3 x) {
    // Unity gain through the midtones, with a continuous highlight shoulder.
    x=max(x,0);
    float3 shoulder=max(x-.72,0);
    x=min(x,.72)+shoulder/(1+shoulder/.28);
    return saturate(lerp(12.92*x,1.055*pow(x,1.0/2.4)-.055,step(.0031308,x)));
}
float4 PSMain(VSOut i) : SV_TARGET {
    int passId = int(gPost.x + 0.5);
    if (passId == 0) {
        // Scene RGB is premultiplied surface/normal-VFX color; additive light lives in its own RT.
        float3 c = max(gT0.Sample(gSampler, i.uv).rgb, 0.0) + max(gT1.Sample(gSampler, i.uv).rgb, 0.0);
        float intensity=max(c.r,max(c.g,c.b));
        float3 b=c*saturate((intensity-gPost.w)/max(intensity,1e-5));
        return float4(b, 1.0);
    }
    if (passId == 1 || passId == 2) {
        float2 dir = passId == 1 ? float2(gPost.y, 0.0) : float2(0.0, gPost.z);
        float w[5] = {0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216};
        float3 sum = gT0.Sample(gSampler, i.uv).rgb * w[0];
        for (int k = 1; k < 5; ++k) sum += (gT0.Sample(gSampler, i.uv + dir * k).rgb + gT0.Sample(gSampler, i.uv - dir * k).rgb) * w[k];
        return float4(sum, 1.0);
    }
    if (passId == 4) {
        // FXAA 3.11-style console resolve on the tone-mapped, premultiplied
        // RGBA output. This is a separate full-resolution post pass, so
        // silhouette, cloth trim, staff filigree and VFX edges all receive
        // the same antialiasing without altering HDR lighting or bloom.
        float2 uv=i.uv,px=gPost.yz;
        float4 m=gT0.Sample(gSampler,uv);
        if(gPost.w>.5)return m; // un-filtered reference for A/B quality verification
        const float3 lumaW=float3(.299,.587,.114);
        float lumaM=dot(m.rgb,lumaW);
        float lumaNW=dot(gT0.Sample(gSampler,uv+px*float2(-1,-1)).rgb,lumaW);
        float lumaNE=dot(gT0.Sample(gSampler,uv+px*float2( 1,-1)).rgb,lumaW);
        float lumaSW=dot(gT0.Sample(gSampler,uv+px*float2(-1, 1)).rgb,lumaW);
        float lumaSE=dot(gT0.Sample(gSampler,uv+px*float2( 1, 1)).rgb,lumaW);
        float lumaMin=min(lumaM,min(min(lumaNW,lumaNE),min(lumaSW,lumaSE)));
        float lumaMax=max(lumaM,max(max(lumaNW,lumaNE),max(lumaSW,lumaSE)));
        if(lumaMax-lumaMin<max(.0312,lumaMax*.125))return m;
        float2 dir=float2(-((lumaNW+lumaNE)-(lumaSW+lumaSE)),(lumaNW+lumaSW)-(lumaNE+lumaSE));
        float reduce=max((lumaNW+lumaNE+lumaSW+lumaSE)*.25*.125,1.0/128.0);
        dir=clamp(dir/max(min(abs(dir.x),abs(dir.y)),reduce),float2(-8,-8),float2(8,8))*px;
        float4 a=.5*(gT0.Sample(gSampler,uv+dir*float2(1.0/3.0-.5,1.0/3.0-.5))+
                     gT0.Sample(gSampler,uv+dir*float2(2.0/3.0-.5,2.0/3.0-.5)));
        float4 b=a*.5+.25*(gT0.Sample(gSampler,uv-dir*.5)+gT0.Sample(gSampler,uv+dir*.5));
        float lumaB=dot(b.rgb,lumaW);
        return (lumaB<lumaMin||lumaB>lumaMax)?a:b;
    }
    // Distortion writes only the unused alpha channel of the additive
    // buffer. Warp coverage and RGB at the same location on the final pass.
    float heat=gT2.SampleLevel(gSampler,i.uv,0).a;
    if(heat>0){
        float2 p=i.pos.xy*500*gViewport.w;
        float t=gParams2.w;
        float2 ripple=float2(sin(p.y*.22+t*12+p.x*.031),sin(p.x*.094-t*15+p.y*.12));
        i.uv=clamp(i.uv+ripple*saturate(heat)*float2(.0018,.0028),.5*gViewport.zw,1-.5*gViewport.zw);
    }
    float4 sc = gT0.Sample(gSampler, i.uv);
    // Resolve high-contrast edges in premultiplied space. This also softens
    // the silhouette on a transparent swap chain without inventing black RGB.
    float2 dx=float2(gViewport.z,0),dy=float2(0,gViewport.w);
    float4 nearX=gT0.Sample(gSampler,i.uv+dx)+gT0.Sample(gSampler,i.uv-dx);
    float4 nearY=gT0.Sample(gSampler,i.uv+dy)+gT0.Sample(gSampler,i.uv-dy);
    float4 average=(nearX+nearY)*.25;
    float edge=saturate(abs(sc.a-average.a)*3);
    sc=lerp(sc,average,.46*edge);
    float3 bloom = max(gT1.Sample(gSampler, i.uv).rgb, 0.0);
    float3 addLight = max(gT2.Sample(gSampler, i.uv).rgb, 0.0);
    float coverage = saturate(sc.a);
    float3 light=(addLight+bloom*gPost2.y)*gPost2.x;
    float3 base=coverage>1e-4?max(sc.rgb,0)/coverage:float3(0,0,0);
    // Resolve covered and uncovered samples separately. Applying coverage
    // twice turns low-intensity colored glows black on transparent desktops.
    float3 lit=display(base*gPost2.x+light);
    float3 glow=display(light)*smoothstep(0,.025,max(light.r,max(light.g,light.b)));
    float lightAlpha=max(glow.r,max(glow.g,glow.b));
    return float4(lerp(glow,lit,coverage),lerp(lightAlpha,1,coverage));
}
)HLSL";

struct FrameConstants {
    float viewProj[16];
    float invViewProj[16];
    float cameraPos[4];
    float viewport[4];
    float lightDir[4];
    float lightColor[4];
    float params[4];  // near, far, exposure, bloomStrength
    float params2[4]; // threshold, softness, gain, time
    float wardPos[4],wardTint[4];
};
static_assert(sizeof(FrameConstants) == 256, "FrameConstants size");

struct EngineConfig;

static std::string hrString(HRESULT hr) {
    char b[32]; std::snprintf(b, sizeof(b), "0x%08X", unsigned(hr)); return b;
}
static void check(HRESULT hr, const char* what) {
    if (FAILED(hr)) throw std::runtime_error(std::string(what) + " failed " + hrString(hr));
}
static D3D12_HEAP_PROPERTIES heapProps(D3D12_HEAP_TYPE type) {
    D3D12_HEAP_PROPERTIES h{}; h.Type = type; h.CreationNodeMask = 1; h.VisibleNodeMask = 1; return h;
}
static D3D12_RESOURCE_DESC bufferDesc(uint64_t bytes, D3D12_RESOURCE_FLAGS flags = D3D12_RESOURCE_FLAG_NONE) {
    D3D12_RESOURCE_DESC d{}; d.Dimension = D3D12_RESOURCE_DIMENSION_BUFFER; d.Alignment = 0;
    d.Width = (UINT64)std::max<uint64_t>(bytes, 4); d.Height = 1; d.DepthOrArraySize = 1; d.MipLevels = 1;
    d.Format = DXGI_FORMAT_UNKNOWN; d.SampleDesc.Count = 1; d.Layout = D3D12_TEXTURE_LAYOUT_ROW_MAJOR; d.Flags = flags; return d;
}
static D3D12_RESOURCE_DESC texDesc(DXGI_FORMAT format, uint64_t width, uint64_t height, D3D12_RESOURCE_FLAGS flags = D3D12_RESOURCE_FLAG_NONE) {
    D3D12_RESOURCE_DESC d{}; d.Dimension = D3D12_RESOURCE_DIMENSION_TEXTURE2D; d.Alignment = 0;
    d.Width = width; d.Height = (UINT)height; d.DepthOrArraySize = 1; d.MipLevels = 1; d.Format = format;
    d.SampleDesc.Count = 1; d.Layout = D3D12_TEXTURE_LAYOUT_UNKNOWN; d.Flags = flags; return d;
}
static D3D12_RESOURCE_BARRIER barrierTransition(ID3D12Resource* res, D3D12_RESOURCE_STATES before, D3D12_RESOURCE_STATES after) {
    D3D12_RESOURCE_BARRIER b{}; b.Type = D3D12_RESOURCE_BARRIER_TYPE_TRANSITION; b.Transition.pResource = res;
    b.Transition.Subresource = D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
    b.Transition.StateBefore = before; b.Transition.StateAfter = after; return b;
}
static void compileShader(const char* src, const char* entry, const char* target, ComPtr<ID3DBlob>& out) {
    ComPtr<ID3DBlob> err;
    HRESULT hr = D3DCompile(src, std::strlen(src), "lux-native-hlsl", nullptr, nullptr, entry, target,
                            D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &out, &err);
    if (FAILED(hr)) {
        std::string msg = "HLSL compile failed (" + std::string(entry) + "/" + target + "): " + hrString(hr);
        if (err) msg += "\n" + std::string((const char*)err->GetBufferPointer(), err->GetBufferSize());
        throw std::runtime_error(msg);
    }
}
static D3D12_BLEND_DESC blendDesc(int mode, bool enable = true) {
    D3D12_BLEND_DESC d{};
    auto& rt = d.RenderTarget[0];
    rt.BlendEnable = enable ? TRUE : FALSE;
    rt.RenderTargetWriteMask = D3D12_COLOR_WRITE_ENABLE_ALL;
    rt.BlendOp = rt.BlendOpAlpha = D3D12_BLEND_OP_ADD;
    if (mode == 1 || mode == 5 || mode == 0) { rt.SrcBlend = rt.SrcBlendAlpha = D3D12_BLEND_ONE; rt.DestBlend = rt.DestBlendAlpha = D3D12_BLEND_INV_SRC_ALPHA; }
    else if (mode == 2) { rt.SrcBlend = D3D12_BLEND_ZERO; rt.DestBlend = D3D12_BLEND_INV_SRC_COLOR; rt.SrcBlendAlpha = D3D12_BLEND_ZERO; rt.DestBlendAlpha = D3D12_BLEND_ONE; }
    else {
        // Additive: accumulate RGB only. Dest alpha is coverage and must never be increased by light.
        rt.SrcBlend = D3D12_BLEND_ONE; rt.DestBlend = D3D12_BLEND_ONE;
        rt.SrcBlendAlpha = D3D12_BLEND_ZERO; rt.DestBlendAlpha = D3D12_BLEND_ONE;
    }
    return d;
}
static D3D12_RASTERIZER_DESC rasterizerDesc() {
    D3D12_RASTERIZER_DESC r{}; r.FillMode = D3D12_FILL_MODE_SOLID; r.CullMode = D3D12_CULL_MODE_NONE; return r;
}
static D3D12_DEPTH_STENCILOP_DESC defaultStencilOp() {
    D3D12_DEPTH_STENCILOP_DESC s{}; s.StencilFailOp = s.StencilDepthFailOp = s.StencilPassOp = D3D12_STENCIL_OP_KEEP;
    s.StencilFunc = D3D12_COMPARISON_FUNC_ALWAYS; return s;
}
static D3D12_DEPTH_STENCIL_DESC depthDesc(bool test, bool write, D3D12_COMPARISON_FUNC func) {
    D3D12_DEPTH_STENCIL_DESC d{}; d.DepthEnable = test ? TRUE : FALSE; d.DepthWriteMask = write ? D3D12_DEPTH_WRITE_MASK_ALL : D3D12_DEPTH_WRITE_MASK_ZERO;
    d.DepthFunc = func; d.StencilEnable = FALSE; return d;
}

static float halfToFloat(uint16_t h) {
    uint32_t sign = (uint32_t(h) & 0x8000u) << 16;
    uint32_t exp = (h >> 10) & 0x1f, mant = h & 0x3ff;
    uint32_t bits;
    if (exp == 0) {
        if (mant == 0) bits = sign;
        else { exp = 127 - 15 + 1; while ((mant & 0x400) == 0) { mant <<= 1; --exp; } mant &= 0x3ff; bits = sign | (exp << 23) | (mant << 13); }
    } else if (exp == 31) bits = sign | 0x7f800000u | (mant << 13);
    else bits = sign | ((exp + 127 - 15) << 23) | (mant << 13);
    float f; std::memcpy(&f, &bits, 4); return f;
}

struct NativeEngine::Impl {
    ComPtr<ID3D12Device> device;
    ComPtr<ID3D12Device5> device5;
    ComPtr<ID3D12CommandQueue> queue;
    ComPtr<ID3D12CommandAllocator> alloc;
    ComPtr<ID3D12GraphicsCommandList> list;
    ComPtr<ID3D12GraphicsCommandList4> list4;
    ComPtr<ID3D12Fence> fence;
    HANDLE fenceEvent = nullptr;
    UINT64 fenceValue = 0;

    ComPtr<ID3D12DescriptorHeap> srvHeap, rtvHeap, dsvHeap;
    UINT srvInc = 1, rtvInc = 1, dsvInc = 1;
    D3D12_CPU_DESCRIPTOR_HANDLE rtvScene{}, rtvLdr{}, rtvBright{}, rtvBlurA{}, rtvBlurB{}, rtvAdditive{}, dsvDepth{};

    ComPtr<ID3D12RootSignature> rsChar, rsMat, rsOverlay, rsVfx, rsPost;
    ComPtr<ID3D12RootSignature> rsRt;
    ComPtr<ID3D12StateObject> dxrState;
    ComPtr<ID3D12StateObjectProperties> dxrProps;
    ComPtr<ID3D12Resource> sbtBuf;
    ComPtr<ID3D12Resource> rtOut;
    ComPtr<ID3D12Resource> rtReadback;
    D3D12_PLACED_SUBRESOURCE_FOOTPRINT rtFootprint{};
    bool rtOutIsSrv = false;
    ComPtr<ID3D12Resource> rtPositionsUpload;
    float* rtPositionsMapped = nullptr;
    ComPtr<ID3D12Resource> blas, tlas, blasScratch, tlasScratch, rtInstanceBuf;
    D3D12_RAYTRACING_INSTANCE_DESC* rtInstanceMapped = nullptr;
    bool rtReadyForForm = false;
    std::string dxrError;
    ComPtr<ID3D12PipelineState> psoChar, psoMatOverride, psoOverlay[3], psoVfx[4], psoPostBloom, psoPostComposite, psoPostWindow;

    ComPtr<ID3D12Resource> sceneHdr, additiveHdr, depthTex, ldrTex, brightTex, blurA, blurB, fxaaOut;
    ComPtr<ID3D12Resource> hdrReadback, additiveHdrReadback, ldrReadback;
    D3D12_PLACED_SUBRESOURCE_FOOTPRINT ldrFootprint{}, hdrFootprint{};
    uint64_t ldrReadbackBytes = 0, hdrReadbackBytes = 0;
    bool hdrIsSrv = false, additiveIsSrv = false, depthIsSrv = false;
    bool brightIsSrv = false, blurAIsSrv = false, blurBIsSrv = false, ldrIsCopySource = false, ldrIsSrv = false, fxaaIsCopySource = false;
    bool snapshotReady = false;

    ComPtr<ID3D12Resource> frameCb;
    FrameConstants* frameMapped = nullptr;

    ComPtr<ID3D12Resource> vfxVb;
    VfxGpuVertex* vfxMapped = nullptr;
    uint32_t vfxVbCapacity = 0;

    ComPtr<ID3D12Resource> paletteBuf;
    float* paletteMapped = nullptr;
    uint32_t paletteCapacityFloats = 0;

    reading::Book book;
    ComPtr<ID3D12Resource> bookVertices,bookSkin,bookIndices,bookTexture;
    ComPtr<ID3D12Resource> charVertexBuf, charSkinBuf, charIndexBuf;
    std::vector<ComPtr<ID3D12Resource>> atlasTextures;
    std::vector<ComPtr<ID3D12Resource>> initStaging;
    ComPtr<ID3D12Resource> blankTex, charTex, spritePaletteTex, charPbrTex, pbrNeutralTex;
    uint32_t charPbrWidth=0,charPbrHeight=0;
    bool pbrMaterial=false;

    Vec3f cameraPos{0.0f, 1.50f, 3.75f};
    Vec3f cameraTarget{0.0f, 0.95f, 0.0f};
    Vec3f camRight{1, 0, 0}, camUp{0, 1, 0}, camForward{0, 0, 1};
    Mat4f view, proj, viewProj, invViewProj;
    VfxCompileCamera compileCamera;
    std::vector<float> paletteScratch;
    StaffEnd staff[2];
    std::map<int,std::vector<Vec3f>> orbPaths;
};
using Impl = NativeEngine::Impl;

static D3D12_CPU_DESCRIPTOR_HANDLE cpuHandle(ID3D12DescriptorHeap* heap, UINT index, UINT inc) {
    D3D12_CPU_DESCRIPTOR_HANDLE h = heap->GetCPUDescriptorHandleForHeapStart(); h.ptr += SIZE_T(index) * inc; return h;
}
static D3D12_GPU_DESCRIPTOR_HANDLE gpuHandle(ID3D12DescriptorHeap* heap, UINT index, UINT inc) {
    D3D12_GPU_DESCRIPTOR_HANDLE h = heap->GetGPUDescriptorHandleForHeapStart(); h.ptr += UINT64(index) * inc; return h;
}

static ComPtr<ID3D12RootSignature> makeRootSignature(ID3D12Device* dev, const std::vector<D3D12_ROOT_PARAMETER>& params,
                                                       const std::vector<D3D12_STATIC_SAMPLER_DESC>& samplers,
                                                       bool allowIA) {
    D3D12_ROOT_SIGNATURE_DESC rsd{};
    rsd.NumParameters = UINT(params.size()); rsd.pParameters = params.data();
    rsd.NumStaticSamplers = UINT(samplers.size()); rsd.pStaticSamplers = samplers.data();
    rsd.Flags = allowIA ? D3D12_ROOT_SIGNATURE_FLAG_ALLOW_INPUT_ASSEMBLER_INPUT_LAYOUT : D3D12_ROOT_SIGNATURE_FLAG_NONE;
    ComPtr<ID3DBlob> sig, err;
    HRESULT hr = D3D12SerializeRootSignature(&rsd, D3D_ROOT_SIGNATURE_VERSION_1, &sig, &err);
    if (FAILED(hr)) {
        std::string msg = "root signature serialize: " + hrString(hr);
        if (err) msg += "\n" + std::string((const char*)err->GetBufferPointer(), err->GetBufferSize());
        throw std::runtime_error(msg);
    }
    ComPtr<ID3D12RootSignature> out;
    check(dev->CreateRootSignature(0, sig->GetBufferPointer(), sig->GetBufferSize(), IID_PPV_ARGS(&out)), "CreateRootSignature");
    return out;
}
static D3D12_STATIC_SAMPLER_DESC staticSampler(UINT reg, D3D12_FILTER filter, D3D12_TEXTURE_ADDRESS_MODE addr, D3D12_SHADER_VISIBILITY vis) {
    D3D12_STATIC_SAMPLER_DESC s{};
    s.Filter = filter; s.AddressU = s.AddressV = s.AddressW = addr; s.MipLODBias = 0;
    s.MaxAnisotropy = 1; s.ComparisonFunc = D3D12_COMPARISON_FUNC_ALWAYS;
    s.BorderColor = D3D12_STATIC_BORDER_COLOR_TRANSPARENT_BLACK; s.MinLOD = 0; s.MaxLOD = 16.0f;
    s.ShaderRegister = reg; s.RegisterSpace = 0; s.ShaderVisibility = vis; return s;
}
static void addTable(std::vector<D3D12_ROOT_PARAMETER>& params, std::vector<D3D12_DESCRIPTOR_RANGE>& ranges,
                     UINT shaderRegister, D3D12_SHADER_VISIBILITY vis) {
    D3D12_DESCRIPTOR_RANGE r{}; r.RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r.NumDescriptors = 1;
    r.BaseShaderRegister = shaderRegister; r.RegisterSpace = 0; r.OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND;
    ranges.push_back(r);
}
static void finalizeTableParams(std::vector<D3D12_ROOT_PARAMETER>& params, std::vector<D3D12_DESCRIPTOR_RANGE>& ranges,
                                const std::vector<UINT>& regs, const std::vector<D3D12_SHADER_VISIBILITY>& vis) {
    // ranges may reallocate; set pointers after all are inserted.
    size_t baseRange = ranges.size();
    for (size_t i = 0; i < regs.size(); ++i) addTable(params, ranges, regs[i], vis[i]);
    for (size_t i = 0; i < regs.size(); ++i) {
        D3D12_ROOT_PARAMETER p{}; p.ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE;
        p.DescriptorTable.NumDescriptorRanges = 1; p.DescriptorTable.pDescriptorRanges = &ranges[baseRange + i];
        p.ShaderVisibility = vis[i]; params.push_back(p);
    }
}

static D3D12_INPUT_LAYOUT_DESC charInputLayout() {
    static D3D12_INPUT_ELEMENT_DESC il[] = {
        {"POSITION",0,DXGI_FORMAT_R32G32B32_FLOAT,0,0,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"NORMAL",0,DXGI_FORMAT_R32G32B32_FLOAT,0,12,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"TEXCOORD",0,DXGI_FORMAT_R32G32_FLOAT,0,24,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"JOINTS",0,DXGI_FORMAT_R16G16B16A16_UINT,1,0,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"WEIGHTS",0,DXGI_FORMAT_R32G32B32A32_FLOAT,1,8,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0}};
    return {il, 5};
}
static D3D12_INPUT_LAYOUT_DESC vfxInputLayout() {
    static D3D12_INPUT_ELEMENT_DESC il[] = {
        {"POSITION",0,DXGI_FORMAT_R32G32B32_FLOAT,0,0,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"COLOR",0,DXGI_FORMAT_R32G32B32A32_FLOAT,0,12,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"TEXCOORD",0,DXGI_FORMAT_R32G32_FLOAT,0,28,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0},
        {"TEXCOORD",1,DXGI_FORMAT_R32G32_FLOAT,0,36,D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA,0}};
    return {il, 4};
}

static ComPtr<ID3D12PipelineState> makeGraphicsPso(ID3D12Device* dev, ID3D12RootSignature* root,
        const D3D12_INPUT_LAYOUT_DESC& il, const D3D12_SHADER_BYTECODE& vs, const D3D12_SHADER_BYTECODE& ps,
        DXGI_FORMAT rtv, DXGI_FORMAT dsv, bool depthTest, bool depthWrite, D3D12_COMPARISON_FUNC depthFunc,
        const D3D12_BLEND_DESC& blend, D3D12_PRIMITIVE_TOPOLOGY_TYPE topo, D3D12_CULL_MODE cull) {
    D3D12_GRAPHICS_PIPELINE_STATE_DESC pd{};
    pd.pRootSignature = root; pd.VS = vs; pd.PS = ps; pd.InputLayout = il;
    pd.PrimitiveTopologyType = topo; pd.NumRenderTargets = 1; pd.RTVFormats[0] = rtv; pd.DSVFormat = dsv;
    pd.SampleDesc.Count = 1; pd.SampleMask = UINT_MAX;
    pd.RasterizerState = rasterizerDesc(); pd.RasterizerState.CullMode = cull;
    pd.BlendState = blend; pd.DepthStencilState = depthDesc(depthTest, depthWrite, depthFunc);
    ComPtr<ID3D12PipelineState> pso;
    HRESULT hr = dev->CreateGraphicsPipelineState(&pd, IID_PPV_ARGS(&pso));
    if (FAILED(hr)) {
        std::string msg = "CreateGraphicsPipelineState rtv=" + std::to_string(int(rtv)) + " dsv=" + std::to_string(int(dsv)) +
                          " depthTest=" + std::to_string(depthTest) + " topo=" + std::to_string(int(topo)) + " hr=" + hrString(hr);
        ComPtr<ID3D12InfoQueue> iq;
        if (SUCCEEDED(dev->QueryInterface(IID_PPV_ARGS(&iq)))) {
            UINT64 n = iq->GetNumStoredMessages();
            for (UINT64 i = 0; i < n; ++i) {
                SIZE_T sz = 0; iq->GetMessage(i, nullptr, &sz);
                if (!sz) continue;
                std::vector<char> buf(sz);
                auto* m = reinterpret_cast<D3D12_MESSAGE*>(buf.data());
                if (SUCCEEDED(iq->GetMessage(i, m, &sz))) msg += std::string("\n  debug: ") + m->pDescription;
            }
        }
        throw std::runtime_error(msg);
    }
    return pso;
}

NativeEngine::NativeEngine() : impl(new Impl()) {}
ID3D12Device* NativeEngine::d3dDevice() const { return impl ? impl->device.Get() : nullptr; }
ID3D12CommandQueue* NativeEngine::commandQueue() const { return impl ? impl->queue.Get() : nullptr; }
NativeEngine::~NativeEngine() {
    try { if (impl && impl->device) waitIdle(); } catch (...) {}
    if (impl && impl->fenceEvent) CloseHandle(impl->fenceEvent);
}
void NativeEngine::waitIdle() {
    if (!impl || !impl->queue || !impl->fence) return;
    UINT64 v = ++impl->fenceValue;
    check(impl->queue->Signal(impl->fence.Get(), v), "fence signal");
    if (impl->fence->GetCompletedValue() < v) {
        check(impl->fence->SetEventOnCompletion(v, impl->fenceEvent), "fence event");
        DWORD result=WaitForSingleObject(impl->fenceEvent,30000);
        if(result!=WAIT_OBJECT_0)throw std::runtime_error("D3D12 fence wait failed or timed out");
    }
    // A removed device signals registered fences with UINT64_MAX. A completed
    // wait by itself does not make the mapped readback contents valid.
    auto completed=impl->fence->GetCompletedValue();
    if(completed==UINT64_MAX){
        check(impl->device->GetDeviceRemovedReason(),"device removed before D3D12 fence completion");
        throw std::runtime_error("invalid D3D12 fence value");
    }
    if(completed<v)throw std::runtime_error("incomplete D3D12 fence");
}
static int blendSlot(int mode) {
    if (mode == 2) return 1;
    if (mode == 3 || mode == 4) return 2;
    return 0; // 1 and 5 are premultiplied normal
}
static D3D12_SHADER_RESOURCE_VIEW_DESC texSrvDesc(DXGI_FORMAT format) {
    D3D12_SHADER_RESOURCE_VIEW_DESC s{};
    s.Format = format; s.ViewDimension = D3D12_SRV_DIMENSION_TEXTURE2D; s.Shader4ComponentMapping = D3D12_DEFAULT_SHADER_4_COMPONENT_MAPPING;
    s.Texture2D.MostDetailedMip = 0; s.Texture2D.MipLevels = 1; s.Texture2D.PlaneSlice = 0; s.Texture2D.ResourceMinLODClamp = 0;
    return s;
}
static D3D12_SHADER_RESOURCE_VIEW_DESC depthSrvDesc() {
    D3D12_SHADER_RESOURCE_VIEW_DESC s{};
    s.Format = DXGI_FORMAT_R32_FLOAT; s.ViewDimension = D3D12_SRV_DIMENSION_TEXTURE2D;
    s.Shader4ComponentMapping = D3D12_DEFAULT_SHADER_4_COMPONENT_MAPPING;
    s.Texture2D.MostDetailedMip = 0; s.Texture2D.MipLevels = 1; return s;
}

static void recordTextureUpload(Impl* I, ID3D12Resource* res, DXGI_FORMAT format, uint32_t width, uint32_t height,
                                const uint8_t* pixels, const char* label) {
    D3D12_PLACED_SUBRESOURCE_FOOTPRINT foot{};
    UINT rowPitch = (width * 4u + 255u) & ~255u;
    foot.Offset = 0;
    foot.Footprint.Format = format; foot.Footprint.Width = width; foot.Footprint.Height = height;
    foot.Footprint.Depth = 1; foot.Footprint.RowPitch = rowPitch;
    uint64_t uploadBytes = uint64_t(rowPitch) * height;
    if (uploadBytes < 4) uploadBytes = 4;
    ComPtr<ID3D12Resource> staging;
    check(I->device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(uploadBytes),
          D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&staging)), "create texture upload");
    uint8_t* dst = nullptr;
    D3D12_RANGE none{0, 0};
    check(staging->Map(0, &none, (void**)&dst), "map texture upload");
    for (uint32_t y = 0; y < height; ++y) {
        std::memcpy(dst + foot.Offset + size_t(y) * foot.Footprint.RowPitch, pixels + size_t(y) * width * 4, size_t(width) * 4);
    }
    staging->Unmap(0, nullptr);
    // Buffer -> texture upload: source buffer uses a placed footprint, destination texture a subresource index.
    D3D12_TEXTURE_COPY_LOCATION src{}; src.pResource = staging.Get(); src.Type = D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT; src.PlacedFootprint = foot;
    D3D12_TEXTURE_COPY_LOCATION dstLoc{}; dstLoc.pResource = res; dstLoc.Type = D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX; dstLoc.SubresourceIndex = 0;
    I->list->CopyTextureRegion(&dstLoc, 0, 0, 0, &src, nullptr);
    D3D12_RESOURCE_BARRIER b = barrierTransition(res, D3D12_RESOURCE_STATE_COPY_DEST, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
    I->list->ResourceBarrier(1, &b);
    I->initStaging.push_back(staging);
}

static ComPtr<ID3D12Resource> makeTexture(Impl* I, uint32_t width, uint32_t height, DXGI_FORMAT format, D3D12_RESOURCE_FLAGS flags, D3D12_RESOURCE_STATES initialState, const D3D12_CLEAR_VALUE* clear = nullptr) {
    D3D12_RESOURCE_DESC d = texDesc(format, width, height, flags);
    ComPtr<ID3D12Resource> r;
    check(I->device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_DEFAULT), D3D12_HEAP_FLAG_NONE, &d, initialState, clear, IID_PPV_ARGS(&r)), "create texture");
    return r;
}

static ComPtr<ID3D12Resource> makeUploadBytes(ID3D12Device*,const void*,uint64_t);
bool NativeEngine::readingAvailable() const {return impl->book.ready() || cfg.wardProbe;}

void NativeEngine::init(const EngineConfig& config) {
    cfg = config;
    if (cfg.width < 16 || cfg.height < 16) throw std::runtime_error("invalid render dimensions");
    if (cfg.assetsDir.empty()) {
        wchar_t exePath[2048]; DWORD n = GetModuleFileNameW(nullptr, exePath, 2048);
        std::filesystem::path exeDir = std::filesystem::path(std::wstring(exePath, n)).parent_path();
        std::vector<std::filesystem::path> candidates = {
            exeDir / ".." / "assets" / "runtime", exeDir / "assets" / "runtime",
            std::filesystem::current_path() / "native" / "assets" / "runtime",
            std::filesystem::current_path() / "assets" / "runtime"};
        for (auto& c : candidates) if (std::filesystem::exists(c / "lux-vfx.bin")) { cfg.assetsDir = std::filesystem::weakly_canonical(c).string(); break; }
    }
    if (cfg.assetsDir.empty()) throw std::runtime_error("assets/runtime not found; use --assets <dir>");
    auto& I = *impl;
    const auto bookPath=cfg.bookPath.empty()?std::filesystem::path(cfg.assetsDir)/"lux-ward.bin":std::filesystem::path(cfg.bookPath);
    if(!cfg.bookPath.empty()||std::filesystem::exists(bookPath)){
        try{I.book.load(bookPath);}
        catch(const std::exception& e){
            if(!cfg.bookPath.empty())throw;
            std::fprintf(stderr,"Disabling Reading: %s\n",e.what());
            I.book={};
        }
    }
    atlas.load(std::filesystem::path(cfg.assetsDir) / "lux-atlas.bin");
    vfx.load(std::filesystem::path(cfg.assetsDir) / "lux-vfx.bin");
    actions.load(std::filesystem::path(cfg.assetsDir) / "lux-actions.bin",vfx);
    emission.load(std::filesystem::path(cfg.assetsDir) / "lux-emission.bin",vfx);
    animationBlends.load(std::filesystem::path(cfg.assetsDir) / "lux-animation-blends.bin");
    materialPack.load(std::filesystem::path(cfg.assetsDir) / "lux-material.bin");
    if (materialPack.h->recordCount != 75u || materialPack.h->stringBytes == 0u) throw std::runtime_error("material animation inventory mismatch");
    motion.load(std::filesystem::path(cfg.assetsDir) / "lux-motion.bin");
    probabilityPack.load(std::filesystem::path(cfg.assetsDir) / "lux-probability.bin");
    probabilityShapePack.load(std::filesystem::path(cfg.assetsDir) / "lux-probability-shapes.bin");
    trailKindPack.load(std::filesystem::path(cfg.assetsDir) / "lux-trail-kind.bin");
    palettePack.load(std::filesystem::path(cfg.assetsDir) / "lux-palette.bin");
    if (vfx.h->meshCount!=26 || atlas.tiles.size() != 219 || vfx.h->emitterCount != 2941u || vfx.h->fxCount != 456u) throw std::runtime_error("runtime asset inventory mismatch");
    if (motion.h->emitterCount != vfx.h->emitterCount || motion.h->motionCount != 979u) throw std::runtime_error("motion asset inventory mismatch");
    if (probabilityPack.h->emitterCount != vfx.h->emitterCount || probabilityPack.h->entryCount != 1752u) throw std::runtime_error("probability asset inventory mismatch");
    if (probabilityShapePack.h->emitterCount != vfx.h->emitterCount || probabilityShapePack.h->spawnCount != 1913u
        || probabilityShapePack.h->orbitalCount != 363u || probabilityShapePack.h->uvScaleCount != 1u) throw std::runtime_error("probability shape asset inventory mismatch");
    if (trailKindPack.h->emitterCount != vfx.h->emitterCount || trailKindPack.h->recordCount != 158u) throw std::runtime_error("trail-kind asset inventory mismatch");
    if (palettePack.h->emitterCount != vfx.h->emitterCount || palettePack.h->entryCount != 51u) throw std::runtime_error("palette asset inventory mismatch");

    if (cfg.debugLayer) {
        ComPtr<ID3D12Debug> dbg;
        HRESULT debugHr = D3D12GetDebugInterface(IID_PPV_ARGS(&dbg));
        if (SUCCEEDED(debugHr)) dbg->EnableDebugLayer();
        if (cfg.verbose) std::fprintf(stderr, "D3D12 debug layer: hr=%s enabled=%d\n", hrString(debugHr).c_str(), SUCCEEDED(debugHr) ? 1 : 0);
    }
    ComPtr<IDXGIFactory6> factory;
    check(CreateDXGIFactory2(0, IID_PPV_ARGS(&factory)), "CreateDXGIFactory2");
    ComPtr<IDXGIAdapter1> chosen;
    DXGI_ADAPTER_DESC1 chosenDesc{};
    int bestRank = -1;
    std::string adapterPref = cfg.adapterPreference;
    if (adapterPref.empty()) { if (const char* env = std::getenv("LUX_ADAPTER")) adapterPref = env; }
    for (auto& ch : adapterPref) ch = char(std::tolower((unsigned char)ch));
    uint32_t wantedVendor = adapterPref == "amd" ? 0x1002u : adapterPref == "nvidia" ? 0x10deu : 0u;
    for (UINT i = 0;; ++i) {
        ComPtr<IDXGIAdapter1> ad;
        if (factory->EnumAdapters1(i, &ad) == DXGI_ERROR_NOT_FOUND) break;
        DXGI_ADAPTER_DESC1 d{}; ad->GetDesc1(&d);
        if (d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) continue;
        if (wantedVendor && d.VendorId != wantedVendor) continue;
        ComPtr<ID3D12Device> testDev;
        if (FAILED(D3D12CreateDevice(ad.Get(), D3D_FEATURE_LEVEL_12_0, IID_PPV_ARGS(&testDev)))) continue;
        int rank = d.VendorId == 0x10de ? 3 : d.VendorId == 0x1002 ? 2 : 1;
        if (rank > bestRank) { bestRank = rank; chosen = ad; chosenDesc = d; }
    }
    if (!chosen) throw std::runtime_error("no hardware D3D12 adapter (NVIDIA/AMD) found");
    check(D3D12CreateDevice(chosen.Get(), D3D_FEATURE_LEVEL_12_0, IID_PPV_ARGS(&I.device)), "D3D12CreateDevice");
    vendorId = chosenDesc.VendorId; deviceId = chosenDesc.DeviceId;
    { char b[512]; int n = WideCharToMultiByte(CP_UTF8, 0, chosenDesc.Description, -1, b, 512, nullptr, nullptr); adapterName = n > 0 ? std::string(b + 0) : std::string("unknown"); }
    D3D12_FEATURE_DATA_D3D12_OPTIONS5 o5{};
    if (SUCCEEDED(I.device->CheckFeatureSupport(D3D12_FEATURE_D3D12_OPTIONS5, &o5, sizeof(o5)))) {
        raytracingTier = int(o5.RaytracingTier);
        raytracingSupported = o5.RaytracingTier >= D3D12_RAYTRACING_TIER_1_0;
    }

    D3D12_COMMAND_QUEUE_DESC qd{}; qd.Type = D3D12_COMMAND_LIST_TYPE_DIRECT; qd.Priority = D3D12_COMMAND_QUEUE_PRIORITY_NORMAL;
    check(I.device->CreateCommandQueue(&qd, IID_PPV_ARGS(&I.queue)), "CreateCommandQueue");
    check(I.device->CreateCommandAllocator(D3D12_COMMAND_LIST_TYPE_DIRECT, IID_PPV_ARGS(&I.alloc)), "CreateCommandAllocator");
    check(I.device->CreateCommandList(0, D3D12_COMMAND_LIST_TYPE_DIRECT, I.alloc.Get(), nullptr, IID_PPV_ARGS(&I.list)), "CreateCommandList");
    check(I.device->CreateFence(0, D3D12_FENCE_FLAG_NONE, IID_PPV_ARGS(&I.fence)), "CreateFence");
    I.fenceEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (!I.fenceEvent) throw std::runtime_error("CreateEvent failed");

    D3D12_DESCRIPTOR_HEAP_DESC hd{}; hd.Type = D3D12_DESCRIPTOR_HEAP_TYPE_CBV_SRV_UAV; hd.NumDescriptors = SRV_HEAP_COUNT; hd.Flags = D3D12_DESCRIPTOR_HEAP_FLAG_SHADER_VISIBLE;
    check(I.device->CreateDescriptorHeap(&hd, IID_PPV_ARGS(&I.srvHeap)), "Create SRV heap");
    hd = {}; hd.Type = D3D12_DESCRIPTOR_HEAP_TYPE_RTV; hd.NumDescriptors = 8;
    check(I.device->CreateDescriptorHeap(&hd, IID_PPV_ARGS(&I.rtvHeap)), "Create RTV heap");
    hd = {}; hd.Type = D3D12_DESCRIPTOR_HEAP_TYPE_DSV; hd.NumDescriptors = 2;
    check(I.device->CreateDescriptorHeap(&hd, IID_PPV_ARGS(&I.dsvHeap)), "Create DSV heap");
    I.srvInc = I.device->GetDescriptorHandleIncrementSize(D3D12_DESCRIPTOR_HEAP_TYPE_CBV_SRV_UAV);
    I.rtvInc = I.device->GetDescriptorHandleIncrementSize(D3D12_DESCRIPTOR_HEAP_TYPE_RTV);
    I.dsvInc = I.device->GetDescriptorHandleIncrementSize(D3D12_DESCRIPTOR_HEAP_TYPE_DSV);
    I.rtvScene = cpuHandle(I.rtvHeap.Get(), 0, I.rtvInc); I.rtvLdr = cpuHandle(I.rtvHeap.Get(), 1, I.rtvInc);
    I.rtvBright = cpuHandle(I.rtvHeap.Get(), 2, I.rtvInc); I.rtvBlurA = cpuHandle(I.rtvHeap.Get(), 3, I.rtvInc);
    I.rtvBlurB = cpuHandle(I.rtvHeap.Get(), 4, I.rtvInc); I.dsvDepth = cpuHandle(I.dsvHeap.Get(), 0, I.dsvInc);
    I.rtvAdditive = cpuHandle(I.rtvHeap.Get(), 5, I.rtvInc);

    // Root signatures. Arrays are local and remain alive across each SerializeRootSignature call.
    {
        D3D12_DESCRIPTOR_RANGE r[3]{};
        r[0].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r[0].NumDescriptors = 2; r[0].BaseShaderRegister = 0; r[0].RegisterSpace = 0; r[0].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND;
        r[1].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r[1].NumDescriptors = 1; r[1].BaseShaderRegister = 2; r[1].RegisterSpace = 0; r[1].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND;
        r[2].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r[2].NumDescriptors = 1; r[2].BaseShaderRegister = 3; r[2].RegisterSpace = 0; r[2].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND;
        D3D12_ROOT_PARAMETER p[4]{};
        p[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_CBV; p[0].Descriptor.ShaderRegister = 0; p[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        p[1].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[1].DescriptorTable.NumDescriptorRanges = 1; p[1].DescriptorTable.pDescriptorRanges = &r[0]; p[1].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        p[2].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[2].DescriptorTable.NumDescriptorRanges = 1; p[2].DescriptorTable.pDescriptorRanges = &r[1]; p[2].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        p[3].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[3].DescriptorTable.NumDescriptorRanges = 1; p[3].DescriptorTable.pDescriptorRanges = &r[2]; p[3].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        std::vector<D3D12_STATIC_SAMPLER_DESC> s = {staticSampler(0, D3D12_FILTER_MIN_MAG_MIP_LINEAR, D3D12_TEXTURE_ADDRESS_MODE_WRAP, D3D12_SHADER_VISIBILITY_PIXEL)};
        I.rsChar = makeRootSignature(I.device.Get(), std::vector<D3D12_ROOT_PARAMETER>(p, p + 4), s, true);
    }
    {
        D3D12_DESCRIPTOR_RANGE baseRange{}; baseRange.RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; baseRange.NumDescriptors = 2; baseRange.BaseShaderRegister = 0; baseRange.RegisterSpace = 0; baseRange.OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND;
        D3D12_DESCRIPTOR_RANGE single[3]{};
        for (UINT k = 0; k < 3; ++k) { single[k].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; single[k].NumDescriptors = 1; single[k].BaseShaderRegister = 2 + k; single[k].RegisterSpace = 0; single[k].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND; }
        D3D12_ROOT_PARAMETER p[6]{};
        p[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_CBV; p[0].Descriptor.ShaderRegister = 0; p[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        p[1].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[1].DescriptorTable.NumDescriptorRanges = 1; p[1].DescriptorTable.pDescriptorRanges = &baseRange; p[1].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        for (UINT k = 0; k < 3; ++k) { p[2 + k].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[2 + k].DescriptorTable.NumDescriptorRanges = 1; p[2 + k].DescriptorTable.pDescriptorRanges = &single[k]; p[2 + k].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL; }
        p[5].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS; p[5].Constants.ShaderRegister = 1; p[5].Constants.RegisterSpace = 0; p[5].Constants.Num32BitValues = 4; p[5].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        std::vector<D3D12_STATIC_SAMPLER_DESC> s = {staticSampler(0, D3D12_FILTER_MIN_MAG_MIP_LINEAR, D3D12_TEXTURE_ADDRESS_MODE_WRAP, D3D12_SHADER_VISIBILITY_PIXEL)};
        I.rsMat = makeRootSignature(I.device.Get(), std::vector<D3D12_ROOT_PARAMETER>(p, p + 6), s, true);
    }
    {
        D3D12_DESCRIPTOR_RANGE r[3]{};
        for (UINT k = 0; k < 3; ++k) { r[k].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r[k].NumDescriptors = 1; r[k].BaseShaderRegister = k; r[k].RegisterSpace = 0; r[k].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND; }
        D3D12_ROOT_PARAMETER p[6]{};
        p[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_CBV; p[0].Descriptor.ShaderRegister = 0; p[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        for (UINT k = 0; k < 3; ++k) { p[1 + k].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[1 + k].DescriptorTable.NumDescriptorRanges = 1; p[1 + k].DescriptorTable.pDescriptorRanges = &r[k]; p[1 + k].ShaderVisibility = k == 2 ? D3D12_SHADER_VISIBILITY_ALL : D3D12_SHADER_VISIBILITY_PIXEL; }
        p[4].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS; p[4].Constants.ShaderRegister = 1; p[4].Constants.RegisterSpace = 0; p[4].Constants.Num32BitValues = 21; p[4].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        p[5].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS; p[5].Constants.ShaderRegister = 2; p[5].Constants.RegisterSpace = 0; p[5].Constants.Num32BitValues = 4; p[5].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        std::vector<D3D12_STATIC_SAMPLER_DESC> s = {staticSampler(0, D3D12_FILTER_MIN_MAG_MIP_LINEAR, D3D12_TEXTURE_ADDRESS_MODE_WRAP, D3D12_SHADER_VISIBILITY_PIXEL)};
        I.rsOverlay = makeRootSignature(I.device.Get(), std::vector<D3D12_ROOT_PARAMETER>(p, p + 6), s, true);
    }
    {
        D3D12_DESCRIPTOR_RANGE r[4]{};
        for (UINT k = 0; k < 4; ++k) { r[k].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r[k].NumDescriptors = 1; r[k].BaseShaderRegister = k; r[k].RegisterSpace = 0; r[k].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND; }
        D3D12_ROOT_PARAMETER p[6]{};
        p[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_CBV; p[0].Descriptor.ShaderRegister = 0; p[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        for (UINT k = 0; k < 3; ++k) { p[1 + k].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[1 + k].DescriptorTable.NumDescriptorRanges = 1; p[1 + k].DescriptorTable.pDescriptorRanges = &r[k]; p[1 + k].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL; }
        p[4].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS; p[4].Constants.ShaderRegister = 1; p[4].Constants.RegisterSpace = 0; p[4].Constants.Num32BitValues = 32; p[4].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        p[5].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[5].DescriptorTable.NumDescriptorRanges = 1; p[5].DescriptorTable.pDescriptorRanges = &r[3]; p[5].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        std::vector<D3D12_STATIC_SAMPLER_DESC> s = {
            staticSampler(0, D3D12_FILTER_MIN_MAG_MIP_LINEAR, D3D12_TEXTURE_ADDRESS_MODE_WRAP, D3D12_SHADER_VISIBILITY_PIXEL),
            staticSampler(1, D3D12_FILTER_MIN_MAG_MIP_POINT, D3D12_TEXTURE_ADDRESS_MODE_CLAMP, D3D12_SHADER_VISIBILITY_PIXEL)};
        I.rsVfx = makeRootSignature(I.device.Get(), std::vector<D3D12_ROOT_PARAMETER>(p, p + 6), s, true);
    }
    {
        D3D12_DESCRIPTOR_RANGE r[3]{};
        for (UINT k = 0; k < 3; ++k) { r[k].RangeType = D3D12_DESCRIPTOR_RANGE_TYPE_SRV; r[k].NumDescriptors = 1; r[k].BaseShaderRegister = k; r[k].RegisterSpace = 0; r[k].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND; }
        D3D12_ROOT_PARAMETER p[5]{};
        p[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_CBV; p[0].Descriptor.ShaderRegister = 0; p[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
        for (UINT k = 0; k < 3; ++k) { p[1 + k].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE; p[1 + k].DescriptorTable.NumDescriptorRanges = 1; p[1 + k].DescriptorTable.pDescriptorRanges = &r[k]; p[1 + k].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL; }
        p[4].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS; p[4].Constants.ShaderRegister = 1; p[4].Constants.RegisterSpace = 0; p[4].Constants.Num32BitValues = 8; p[4].ShaderVisibility = D3D12_SHADER_VISIBILITY_PIXEL;
        std::vector<D3D12_STATIC_SAMPLER_DESC> s = {staticSampler(0, D3D12_FILTER_MIN_MAG_MIP_LINEAR, D3D12_TEXTURE_ADDRESS_MODE_CLAMP, D3D12_SHADER_VISIBILITY_PIXEL)};
        I.rsPost = makeRootSignature(I.device.Get(), std::vector<D3D12_ROOT_PARAMETER>(p, p + 5), s, false);
    }

    ComPtr<ID3DBlob> charVS, charPS, matVS, matPS, ovVS, ovPS, vfxVS, vfxPS, postVS, postPS;
    compileShader(kHlslChar.c_str(), "VSMain", "vs_5_0", charVS); compileShader(kHlslChar.c_str(), "PSMain", "ps_5_0", charPS);
    compileShader(kHlslMatOverride.c_str(), "VSMain", "vs_5_0", matVS); compileShader(kHlslMatOverride.c_str(), "PSMain", "ps_5_0", matPS);
    compileShader(kHlslOverlay.c_str(), "VSMain", "vs_5_0", ovVS); compileShader(kHlslOverlay.c_str(), "PSMain", "ps_5_0", ovPS);
    compileShader(kHlslVfx, "VSMain", "vs_5_0", vfxVS); compileShader(kHlslVfx, "PSMain", "ps_5_0", vfxPS);
    compileShader(kHlslPost, "VSMain", "vs_5_0", postVS); compileShader(kHlslPost, "PSMain", "ps_5_0", postPS);
    auto bc = [](ID3DBlob* b) { D3D12_SHADER_BYTECODE r{b->GetBufferPointer(), b->GetBufferSize()}; return r; };
    D3D12_INPUT_LAYOUT_DESC ilChar = charInputLayout(), ilVfx = vfxInputLayout();
    D3D12_INPUT_LAYOUT_DESC ilNone{nullptr, 0};
    I.psoChar = makeGraphicsPso(I.device.Get(), I.rsChar.Get(), ilChar, bc(charVS.Get()), bc(charPS.Get()), DXGI_FORMAT_R16G16B16A16_FLOAT, DXGI_FORMAT_D32_FLOAT, true, true, D3D12_COMPARISON_FUNC_LESS_EQUAL, blendDesc(1), D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);
    I.psoMatOverride = makeGraphicsPso(I.device.Get(), I.rsMat.Get(), ilChar, bc(matVS.Get()), bc(matPS.Get()), DXGI_FORMAT_R16G16B16A16_FLOAT, DXGI_FORMAT_D32_FLOAT, true, false, D3D12_COMPARISON_FUNC_LESS_EQUAL, blendDesc(0, false), D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);
    for (int k = 0; k < 3; ++k) {
        int mode = k == 0 ? 1 : k == 1 ? 2 : 3;
        I.psoOverlay[k] = makeGraphicsPso(I.device.Get(), I.rsOverlay.Get(), ilChar, bc(ovVS.Get()), bc(ovPS.Get()), DXGI_FORMAT_R16G16B16A16_FLOAT, DXGI_FORMAT_D32_FLOAT, true, false, D3D12_COMPARISON_FUNC_LESS_EQUAL, blendDesc(mode), D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);
        I.psoVfx[k] = makeGraphicsPso(I.device.Get(), I.rsVfx.Get(), ilVfx, bc(vfxVS.Get()), bc(vfxPS.Get()), DXGI_FORMAT_R16G16B16A16_FLOAT, DXGI_FORMAT_D32_FLOAT, false, false, D3D12_COMPARISON_FUNC_ALWAYS, blendDesc(mode), D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);
    }
    {
        auto distortion=blendDesc(3);
        auto& target=distortion.RenderTarget[0];
        target.RenderTargetWriteMask=D3D12_COLOR_WRITE_ENABLE_ALPHA;
        target.SrcBlendAlpha=target.DestBlendAlpha=D3D12_BLEND_ONE;
        I.psoVfx[3]=makeGraphicsPso(I.device.Get(),I.rsVfx.Get(),ilVfx,bc(vfxVS.Get()),bc(vfxPS.Get()),
            DXGI_FORMAT_R16G16B16A16_FLOAT,DXGI_FORMAT_D32_FLOAT,false,false,D3D12_COMPARISON_FUNC_ALWAYS,
            distortion,D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE,D3D12_CULL_MODE_NONE);
    }
    D3D12_BLEND_DESC noBlend{}; noBlend.RenderTarget[0].RenderTargetWriteMask = D3D12_COLOR_WRITE_ENABLE_ALL; noBlend.RenderTarget[0].BlendOp = noBlend.RenderTarget[0].BlendOpAlpha = D3D12_BLEND_OP_ADD;
    I.psoPostBloom = makeGraphicsPso(I.device.Get(), I.rsPost.Get(), ilNone, bc(postVS.Get()), bc(postPS.Get()), DXGI_FORMAT_R16G16B16A16_FLOAT, DXGI_FORMAT_UNKNOWN, false, false, D3D12_COMPARISON_FUNC_ALWAYS, noBlend, D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);
    I.psoPostComposite = makeGraphicsPso(I.device.Get(), I.rsPost.Get(), ilNone, bc(postVS.Get()), bc(postPS.Get()), DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_FORMAT_UNKNOWN, false, false, D3D12_COMPARISON_FUNC_ALWAYS, noBlend, D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);
    I.psoPostWindow = makeGraphicsPso(I.device.Get(), I.rsPost.Get(), ilNone, bc(postVS.Get()), bc(postPS.Get()), DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_FORMAT_UNKNOWN, false, false, D3D12_COMPARISON_FUNC_ALWAYS, noBlend, D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE, D3D12_CULL_MODE_NONE);

    const UINT W = UINT(cfg.width), H = UINT(cfg.height), BW = std::max(1u, W / 2), BH = std::max(1u, H / 2);
    D3D12_CLEAR_VALUE clearHdr{}; clearHdr.Format = DXGI_FORMAT_R16G16B16A16_FLOAT; clearHdr.Color[3] = 0;
    D3D12_CLEAR_VALUE clearDepth{}; clearDepth.Format = DXGI_FORMAT_D32_FLOAT; clearDepth.DepthStencil.Depth = 1.0f;
    D3D12_CLEAR_VALUE clearLdr{}; clearLdr.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    I.sceneHdr = makeTexture(&I, W, H, DXGI_FORMAT_R16G16B16A16_FLOAT, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearHdr);
    I.additiveHdr = makeTexture(&I, W, H, DXGI_FORMAT_R16G16B16A16_FLOAT, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearHdr);
    I.depthTex = makeTexture(&I, W, H, DXGI_FORMAT_D32_FLOAT, D3D12_RESOURCE_FLAG_ALLOW_DEPTH_STENCIL, D3D12_RESOURCE_STATE_DEPTH_WRITE, &clearDepth);
    I.ldrTex = makeTexture(&I, W, H, DXGI_FORMAT_R8G8B8A8_UNORM, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearLdr);
    I.fxaaOut = makeTexture(&I, W, H, DXGI_FORMAT_R8G8B8A8_UNORM, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearLdr);
    I.brightTex = makeTexture(&I, BW, BH, DXGI_FORMAT_R16G16B16A16_FLOAT, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearHdr);
    I.blurA = makeTexture(&I, BW, BH, DXGI_FORMAT_R16G16B16A16_FLOAT, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearHdr);
    I.blurB = makeTexture(&I, BW, BH, DXGI_FORMAT_R16G16B16A16_FLOAT, D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_STATE_RENDER_TARGET, &clearHdr);
    I.device->CreateRenderTargetView(I.sceneHdr.Get(), nullptr, I.rtvScene);
    I.device->CreateRenderTargetView(I.additiveHdr.Get(), nullptr, I.rtvAdditive);
    I.device->CreateRenderTargetView(I.ldrTex.Get(), nullptr, I.rtvLdr);
    I.device->CreateRenderTargetView(I.fxaaOut.Get(), nullptr, cpuHandle(I.rtvHeap.Get(), 7, I.rtvInc));
    I.device->CreateRenderTargetView(I.brightTex.Get(), nullptr, I.rtvBright);
    I.device->CreateRenderTargetView(I.blurA.Get(), nullptr, I.rtvBlurA);
    I.device->CreateRenderTargetView(I.blurB.Get(), nullptr, I.rtvBlurB);
    I.device->CreateDepthStencilView(I.depthTex.Get(), nullptr, I.dsvDepth);
    auto srvScene = texSrvDesc(DXGI_FORMAT_R16G16B16A16_FLOAT); I.device->CreateShaderResourceView(I.sceneHdr.Get(), &srvScene, cpuHandle(I.srvHeap.Get(), SRV_SCENE_HDR, I.srvInc));
    auto srvLdr = texSrvDesc(DXGI_FORMAT_R8G8B8A8_UNORM); I.device->CreateShaderResourceView(I.ldrTex.Get(), &srvLdr, cpuHandle(I.srvHeap.Get(), SRV_LDR, I.srvInc));
    I.device->CreateShaderResourceView(I.additiveHdr.Get(), &srvScene, cpuHandle(I.srvHeap.Get(), SRV_ADDITIVE_HDR, I.srvInc));
    I.device->CreateShaderResourceView(I.brightTex.Get(), &srvScene, cpuHandle(I.srvHeap.Get(), SRV_BRIGHT, I.srvInc));
    I.device->CreateShaderResourceView(I.blurA.Get(), &srvScene, cpuHandle(I.srvHeap.Get(), SRV_BLUR_A, I.srvInc));
    I.device->CreateShaderResourceView(I.blurB.Get(), &srvScene, cpuHandle(I.srvHeap.Get(), SRV_BLUR_B, I.srvInc));
    auto srvDepth = depthSrvDesc(); I.device->CreateShaderResourceView(I.depthTex.Get(), &srvDepth, cpuHandle(I.srvHeap.Get(), SRV_DEPTH, I.srvInc));

    // Readback footprints
    {
        D3D12_RESOURCE_DESC d = I.ldrTex->GetDesc(); UINT nr = 0; UINT64 rs = 0;
        I.device->GetCopyableFootprints(&d, 0, 1, 0, &I.ldrFootprint, &nr, &rs, &I.ldrReadbackBytes);
        check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_READBACK), D3D12_HEAP_FLAG_NONE, &bufferDesc(I.ldrReadbackBytes), D3D12_RESOURCE_STATE_COPY_DEST, nullptr, IID_PPV_ARGS(&I.ldrReadback)), "LDR readback");
        d = I.sceneHdr->GetDesc();
        I.device->GetCopyableFootprints(&d, 0, 1, 0, &I.hdrFootprint, &nr, &rs, &I.hdrReadbackBytes);
        check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_READBACK), D3D12_HEAP_FLAG_NONE, &bufferDesc(I.hdrReadbackBytes), D3D12_RESOURCE_STATE_COPY_DEST, nullptr, IID_PPV_ARGS(&I.hdrReadback)), "HDR readback");
        check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_READBACK), D3D12_HEAP_FLAG_NONE, &bufferDesc(I.hdrReadbackBytes), D3D12_RESOURCE_STATE_COPY_DEST, nullptr, IID_PPV_ARGS(&I.additiveHdrReadback)), "additive HDR readback");
    }
    // Frame constant buffer
    check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(sizeof(FrameConstants)), D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.frameCb)), "frame CB");
    D3D12_RANGE none{0, 0}; check(I.frameCb->Map(0, &none, (void**)&I.frameMapped), "map frame CB");
    std::memset(I.frameMapped, 0, sizeof(FrameConstants));
    // Dynamic VFX vertex upload buffer
    I.vfxVbCapacity = 65536;
    check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(uint64_t(I.vfxVbCapacity) * sizeof(VfxGpuVertex)), D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.vfxVb)), "VFX VB");
    check(I.vfxVb->Map(0, &none, (void**)&I.vfxMapped), "map VFX VB");
    // Separate contiguous ranges allow both meshes to use the same shader.
    I.paletteCapacityFloats = (reading::jointStart+reading::jointCount)*16;
    check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(uint64_t(I.paletteCapacityFloats) * 4), D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.paletteBuf)), "palette buffer");
    check(I.paletteBuf->Map(0, &none, (void**)&I.paletteMapped), "map palette buffer");
    std::memset(I.paletteMapped, 0, uint64_t(I.paletteCapacityFloats) * 4);
    {
        D3D12_SHADER_RESOURCE_VIEW_DESC s{}; s.Format = DXGI_FORMAT_UNKNOWN; s.ViewDimension = D3D12_SRV_DIMENSION_BUFFER;
        s.Shader4ComponentMapping = D3D12_DEFAULT_SHADER_4_COMPONENT_MAPPING;
        s.Buffer.FirstElement = 0; s.Buffer.NumElements = I.paletteCapacityFloats / 4; s.Buffer.StructureByteStride = 16;
        I.device->CreateShaderResourceView(I.paletteBuf.Get(), &s, cpuHandle(I.srvHeap.Get(), SRV_PALETTE, I.srvInc));
        I.device->CreateShaderResourceView(I.paletteBuf.Get(), &s, cpuHandle(I.srvHeap.Get(), SRV_PALETTE_ALT, I.srvInc));
        I.device->CreateShaderResourceView(I.paletteBuf.Get(), &s, cpuHandle(I.srvHeap.Get(), SRV_WARD_TABLE+1, I.srvInc));
    }

    // Blank white texture + all original atlas tiles.
    auto uploadAndSrv = [&](uint32_t index, uint32_t w, uint32_t h, DXGI_FORMAT format, const uint8_t* data, D3D12_RESOURCE_FLAGS flags, D3D12_RESOURCE_STATES state, ComPtr<ID3D12Resource>& out) {
        out = makeTexture(&I, w, h, format, flags, state, nullptr);
        recordTextureUpload(&I, out.Get(), format, w, h, data, "texture");
        auto s = texSrvDesc(format);
        I.device->CreateShaderResourceView(out.Get(), &s, cpuHandle(I.srvHeap.Get(), index, I.srvInc));
    };
    uint8_t white[4] = {255, 255, 255, 255};
    uploadAndSrv(SRV_BLANK, 1, 1, DXGI_FORMAT_R8G8B8A8_UNORM, white, D3D12_RESOURCE_FLAG_NONE, D3D12_RESOURCE_STATE_COPY_DEST, I.blankTex);
    uint8_t neutralPbr[4] = {128, 128, 255, 0}; // nx=0, ny~0, roughness=1, dielectric
    uploadAndSrv(SRV_PBR_NEUTRAL, 1, 1, DXGI_FORMAT_R8G8B8A8_UNORM, neutralPbr, D3D12_RESOURCE_FLAG_NONE, D3D12_RESOURCE_STATE_COPY_DEST, I.pbrNeutralTex);
    if(I.book.ready()){
        const auto& b=I.book;
        I.bookVertices=makeUploadBytes(I.device.Get(),b.vertices.data(),b.vertices.size()*sizeof(ModelVertex));
        I.bookSkin=makeUploadBytes(I.device.Get(),b.skin.data(),b.skin.size()*sizeof(ModelSkinVertex));
        I.bookIndices=makeUploadBytes(I.device.Get(),b.indices.data(),b.indices.size()*sizeof(uint32_t));
        uploadAndSrv(SRV_WARD_TABLE,b.header.texWidth,b.header.texHeight,DXGI_FORMAT_R8G8B8A8_UNORM_SRGB,
            b.texture.data(),D3D12_RESOURCE_FLAG_NONE,D3D12_RESOURCE_STATE_COPY_DEST,I.bookTexture);
    }
    I.atlasTextures.resize(atlas.tiles.size());
    for (uint32_t i = 0; i < atlas.tiles.size(); ++i) {
        auto& t = atlas.tiles[i];
        uploadAndSrv(i, t.width, t.height, DXGI_FORMAT_R8G8B8A8_UNORM, t.rgba, D3D12_RESOURCE_FLAG_NONE, D3D12_RESOURCE_STATE_COPY_DEST, I.atlasTextures[i]);
    }
    uploadAndSrv(SRV_SPRITE_PALETTE, palettePack.h->width, palettePack.h->height, DXGI_FORMAT_R8G8B8A8_UNORM,
                 palettePack.rgba, D3D12_RESOURCE_FLAG_NONE, D3D12_RESOURCE_STATE_COPY_DEST, I.spritePaletteTex);
    // Close and submit initial uploads, then wait.
    check(I.list->Close(), "close init list");
    ID3D12CommandList* lists[] = {I.list.Get()};
    I.queue->ExecuteCommandLists(1, lists);
    waitIdle();
    I.initStaging.clear();

    // Hardware-gated DXR pipeline. The optional ray-tracing stage is built only on
    // real D3D12 ray-tracing hardware; raster + HDR remains the native fallback stage.
    dxrStatus = raytracingSupported ? "probe-only" : "hardware-raytracing-unsupported";
    if (raytracingSupported && SUCCEEDED(I.device.As(&I.device5)) && SUCCEEDED(I.list.As(&I.list4))) {
        try {
            D3D12_RESOURCE_DESC rout = texDesc(DXGI_FORMAT_R32_FLOAT, DXR_W, DXR_H, D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS);
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_DEFAULT), D3D12_HEAP_FLAG_NONE, &rout,
                  D3D12_RESOURCE_STATE_UNORDERED_ACCESS, nullptr, IID_PPV_ARGS(&I.rtOut)), "create RT output");
            auto sr = texSrvDesc(DXGI_FORMAT_R32_FLOAT);
            I.device->CreateShaderResourceView(I.rtOut.Get(), &sr, cpuHandle(I.srvHeap.Get(), SRV_RT_OUT, I.srvInc));
            {
                D3D12_RESOURCE_DESC rtd = I.rtOut->GetDesc(); UINT nr = 0, nr2 = 0; UINT64 rs = 0, rs2 = 0, total = 0, total2 = 0;
                I.device->GetCopyableFootprints(&rtd, 0, 1, 0, &I.rtFootprint, &nr, &rs, &total);
                check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_READBACK), D3D12_HEAP_FLAG_NONE, &bufferDesc(total),
                      D3D12_RESOURCE_STATE_COPY_DEST, nullptr, IID_PPV_ARGS(&I.rtReadback)), "RT output readback");
                (void)nr2; (void)rs2; (void)total2;
            }
            D3D12_UNORDERED_ACCESS_VIEW_DESC ur{}; ur.Format = DXGI_FORMAT_R32_FLOAT; ur.ViewDimension = D3D12_UAV_DIMENSION_TEXTURE2D;
            ur.Texture2D.MipSlice = 0; ur.Texture2D.PlaneSlice = 0;
            I.device->CreateUnorderedAccessView(I.rtOut.Get(), nullptr, &ur, cpuHandle(I.srvHeap.Get(), UAV_RT_OUT, I.srvInc));

            std::filesystem::path dxilPath = std::filesystem::path(cfg.assetsDir) / "lux-rt.dxil";
            std::ifstream df(dxilPath, std::ios::binary | std::ios::ate);
            if (!df) throw std::runtime_error("missing " + dxilPath.string());
            auto dsize = df.tellg(); if (dsize <= 0) throw std::runtime_error("empty DXIL library");
            std::vector<uint8_t> dxil; dxil.resize(size_t(dsize));
            df.seekg(0); df.read(reinterpret_cast<char*>(dxil.data()), dsize);

            D3D12_DESCRIPTOR_RANGE rr[5]{};
            for (UINT k = 0; k < 5; ++k) {
                rr[k].RangeType = k == 4 ? D3D12_DESCRIPTOR_RANGE_TYPE_UAV : D3D12_DESCRIPTOR_RANGE_TYPE_SRV;
                rr[k].NumDescriptors = 1; rr[k].BaseShaderRegister = k == 4 ? 0 : k;
                rr[k].RegisterSpace = 0; rr[k].OffsetInDescriptorsFromTableStart = D3D12_DESCRIPTOR_RANGE_OFFSET_APPEND;
            }
            D3D12_ROOT_PARAMETER rp[5]{};
            rp[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_CBV; rp[0].Descriptor.ShaderRegister = 0; rp[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
            for (UINT k = 0; k < 4; ++k) {
                // table 0 = AS/t0, table 1 = index/t1, table 2 = position/t2, table 3 = UAV/u0
                rp[1 + k].ParameterType = D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE;
                rp[1 + k].DescriptorTable.NumDescriptorRanges = 1;
                rp[1 + k].DescriptorTable.pDescriptorRanges = &rr[k == 0 ? 0 : k == 1 ? 1 : k == 2 ? 2 : 4];
                rp[1 + k].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;
            }
            D3D12_ROOT_SIGNATURE_DESC rrsd{}; rrsd.NumParameters = 5; rrsd.pParameters = rp; rrsd.Flags = D3D12_ROOT_SIGNATURE_FLAG_NONE;
            ComPtr<ID3DBlob> rtSig, rtErr;
            HRESULT hsig = D3D12SerializeRootSignature(&rrsd, D3D_ROOT_SIGNATURE_VERSION_1, &rtSig, &rtErr);
            if (FAILED(hsig)) throw std::runtime_error("DXR root signature serialize " + hrString(hsig));
            check(I.device->CreateRootSignature(0, rtSig->GetBufferPointer(), rtSig->GetBufferSize(), IID_PPV_ARGS(&I.rsRt)), "Create DXR root signature");

            D3D12_DXIL_LIBRARY_DESC lib{}; lib.DXILLibrary = {dxil.data(), dxil.size()};
            D3D12_HIT_GROUP_DESC hg[2]{};
            hg[0].HitGroupExport = L"PrimaryHitGroup"; hg[0].Type = D3D12_HIT_GROUP_TYPE_TRIANGLES; hg[0].ClosestHitShaderImport = L"PrimaryClosestHit";
            hg[1].HitGroupExport = L"ShadowHitGroup"; hg[1].Type = D3D12_HIT_GROUP_TYPE_TRIANGLES; hg[1].ClosestHitShaderImport = L"ShadowClosestHit";
            D3D12_RAYTRACING_SHADER_CONFIG shCfg{}; shCfg.MaxPayloadSizeInBytes = 32; shCfg.MaxAttributeSizeInBytes = 8;
            D3D12_RAYTRACING_PIPELINE_CONFIG pipeCfg{}; pipeCfg.MaxTraceRecursionDepth = 2;
            D3D12_GLOBAL_ROOT_SIGNATURE grs{}; grs.pGlobalRootSignature = I.rsRt.Get();
            D3D12_STATE_SUBOBJECT sub[6]{};
            sub[0].Type = D3D12_STATE_SUBOBJECT_TYPE_DXIL_LIBRARY; sub[0].pDesc = &lib;
            sub[1].Type = D3D12_STATE_SUBOBJECT_TYPE_HIT_GROUP; sub[1].pDesc = &hg[0];
            sub[2].Type = D3D12_STATE_SUBOBJECT_TYPE_HIT_GROUP; sub[2].pDesc = &hg[1];
            sub[3].Type = D3D12_STATE_SUBOBJECT_TYPE_RAYTRACING_SHADER_CONFIG; sub[3].pDesc = &shCfg;
            sub[4].Type = D3D12_STATE_SUBOBJECT_TYPE_RAYTRACING_PIPELINE_CONFIG; sub[4].pDesc = &pipeCfg;
            sub[5].Type = D3D12_STATE_SUBOBJECT_TYPE_GLOBAL_ROOT_SIGNATURE; sub[5].pDesc = &grs;
            D3D12_STATE_OBJECT_DESC sod{}; sod.Type = D3D12_STATE_OBJECT_TYPE_RAYTRACING_PIPELINE; sod.NumSubobjects = 6; sod.pSubobjects = sub;
            HRESULT hso = I.device5->CreateStateObject(&sod, IID_PPV_ARGS(&I.dxrState));
            if (FAILED(hso)) throw std::runtime_error("CreateStateObject " + hrString(hso));
            check(I.dxrState.As(&I.dxrProps), "query ID3D12StateObjectProperties");
            const SIZE_T sbtBytes = 5 * 64;
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(sbtBytes),
                  D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.sbtBuf)), "create SBT");
            uint8_t* sbt = nullptr; D3D12_RANGE none{0, 0};
            check(I.sbtBuf->Map(0, &none, (void**)&sbt), "map SBT");
            std::memset(sbt, 0, sbtBytes);
            const wchar_t* names[5] = {L"RayGen", L"PrimaryMiss", L"ShadowMiss", L"PrimaryHitGroup", L"ShadowHitGroup"};
            for (int i = 0; i < 5; ++i) {
                const void* id = I.dxrProps->GetShaderIdentifier(names[i]);
                if (!id) throw std::runtime_error("missing DXR shader identifier");
                std::memcpy(sbt + i * 64, id, 32);
            }
            I.sbtBuf->Unmap(0, nullptr);
            dxrFunctional = true; dxrStatus = dxrDispatchBlocked()?"pipeline-ready-dispatch-blocked-0x887a0006":"ready";
        } catch (const std::exception& e) {
            dxrFunctional = false; dxrStatus = std::string("state-object-failed: ") + e.what();
            I.dxrError = dxrStatus;
            if (cfg.verbose) std::fprintf(stderr, "DXR unavailable (hardware gate falls back to native raster): %s\n", dxrStatus.c_str());
        }
    } else if (raytracingSupported) {
        dxrStatus = "missing-device5-or-list4";
    }
    if (cfg.verbose) std::fprintf(stderr, "DXR status: %s\n", dxrStatus.c_str());

    // Camera and VFX compile camera.
    view = lookAtLh(cameraPos, cameraTarget, Vec3f{0, 1, 0});
    proj = perspectiveLh(35.0f * 3.14159265358979f / 180.0f, float(cfg.width) / float(cfg.height), 0.08f, 50.0f);
    viewProj = mul(proj, view);
    invViewProj = inverse4(viewProj);
    camForward = normalized(cameraTarget - cameraPos);
    camRight = normalized(cross(camForward, Vec3f{0, 1, 0}));
    camUp = cross(camRight, camForward);
    I.compileCamera.pos = cameraPos; I.compileCamera.right = camRight; I.compileCamera.up = camUp; I.compileCamera.forward = camForward;
    if (cfg.verbose) {
        std::printf("native engine init: adapter=%s vendor=0x%x device=0x%x DXR tier=%d assets=%s\n",
                    adapterName.c_str(), vendorId, deviceId, raytracingTier, cfg.assetsDir.c_str());
    }
}

static ComPtr<ID3D12Resource> makeUploadBytes(ID3D12Device* device, const void* data, uint64_t bytes) {
    ComPtr<ID3D12Resource> r;
    check(device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(bytes),
          D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&r)), "create upload bytes");
    if (bytes > 0) {
        void* p = nullptr; D3D12_RANGE none{0, 0};
        check(r->Map(0, &none, &p), "map upload bytes");
        std::memcpy(p, data, size_t(bytes));
        r->Unmap(0, nullptr);
    }
    return r;
}

static std::string lowercaseAscii(std::string s) {
    for (auto& c : s) c = char(std::tolower((unsigned char)c));
    return s;
}

// Raw MatOverride names are gear-material role names (Magma_Body, Frost_Collar, Ice_Body, ...).
// Resolve them against the currently loaded form's original submesh roles, never against invented names.
static std::string materialRole(const std::string& name) {
    std::string n = lowercaseAscii(name);
    if (n.size() >= 11 && n.compare(n.size() - 11, 11, "_staff_ends") == 0) return "staff_ends";
    for (const char* role : {"body", "collar", "staff", "lines", "wings", "leaves"}) {
        std::string suffix = std::string("_") + role;
        if (n.size() >= suffix.size() && n.compare(n.size() - suffix.size(), suffix.size(), suffix) == 0) return role;
    }
    return {};
}

static bool materialTargetMatches(const std::string& target, const std::string& primitiveName) {
    if (target.empty()) return true;
    if (lowercaseAscii(target) == lowercaseAscii(primitiveName)) return true;
    std::string a = materialRole(target), b = materialRole(primitiveName);
    return !a.empty() && a == b;
}

static bool targetMatchesPrimitive(const VfxPack& pack, uint32_t targetStart, uint32_t targetCount, const ModelPack& model, uint32_t prim) {
    if (targetCount == 0) return true;
    const uint32_t raw=clientId(model.materialName(model.primitives[prim].materialIndex));
    for(uint32_t i=0;i<targetCount;i++) if(pack.targetOffsets[targetStart+i]==raw)return true;
    return false;
}

void NativeEngine::loadForm(const std::string& form) {
    auto& I = *impl;
    if (form != "Light" && form != "Magma" && form != "Dark" && form != "Nature" && form != "Fire" &&
        form != "Mystic" && form != "Storm" && form != "Water" && form != "Ice" && form != "Air")
        throw std::runtime_error("unknown form: " + form);
    waitIdle();
    slotRuntime.reset();
    eventParticles.clear(); eventHistory.clear(); eventVisibilityMask=0; nextEventInstance=0x50000000u; eventRuntimeStats={};
    std::string lower = form; for (auto& c : lower) c = char(std::tolower((unsigned char)c));
    model.load(std::filesystem::path(cfg.assetsDir) / ("lux-" + lower + ".bin"), form);
    if (model.h->vertexCount == 0 || model.h->jointCount == 0 || model.h->jointCount > 128) throw std::runtime_error("unexpected model dimensions");
    I.charVertexBuf = makeUploadBytes(I.device.Get(), model.vertices, uint64_t(model.h->vertexCount) * sizeof(ModelVertex));
    I.charSkinBuf = makeUploadBytes(I.device.Get(), model.skin, uint64_t(model.h->vertexCount) * sizeof(ModelSkinVertex));
    // Raster, overlay and the single BLAS must all address the same global vertices.
    globalIndices.assign(model.h->indexCount,UINT32_MAX);
    for(uint32_t i=0;i<model.h->primitiveCount;++i){
        auto& p=model.primitives[i];
        if(uint64_t(p.indexOffset)+p.indexCount>model.h->indexCount||uint64_t(p.vertexOffset)+p.vertexCount>model.h->vertexCount)
            throw std::runtime_error("model primitive range");
        for(uint32_t k=0;k<p.indexCount;k++){
            auto idx=p.indexOffset+k,j=model.indices[idx];
            if(j>=p.vertexCount||globalIndices[idx]!=UINT32_MAX)throw std::runtime_error("model index must be primitive-local");
            globalIndices[idx]=p.vertexOffset+j;
        }
    }
    if(std::find(globalIndices.begin(),globalIndices.end(),UINT32_MAX)!=globalIndices.end()) throw std::runtime_error("model index gap");
    I.charIndexBuf = makeUploadBytes(I.device.Get(), globalIndices.data(), uint64_t(model.h->indexCount)*sizeof(uint32_t));

    // R35 auxiliary PBR textures live beside (never inside) the packed model.
    // Mesh/skeleton/animation binary is not rewritten. If auxiliary maps are
    // absent the original character atlas and neutral material are retained.
    const uint32_t pbrDim=1024;
    auto loadAux=[&](const std::string& suffix,std::vector<uint8_t>& out)->bool{
        std::ifstream f(std::filesystem::path(cfg.assetsDir)/("lux-"+lower+suffix),std::ios::binary|std::ios::ate);
        if(!f)return false;auto n=uint64_t(f.tellg());if(n!=uint64_t(pbrDim)*pbrDim*4)return false;
        out.resize(size_t(n));f.seekg(0);f.read(reinterpret_cast<char*>(out.data()),std::streamsize(n));return bool(f);
    };
    std::vector<uint8_t> enhancedAlbedo,packedPbr;
    const bool enhanced=loadAux("-albedo.rgba",enhancedAlbedo),hasPbr=loadAux("-pbr.rgba",packedPbr);
    I.pbrMaterial=enhanced&&hasPbr;I.charPbrWidth=hasPbr?pbrDim:0;I.charPbrHeight=hasPbr?pbrDim:0;
    // Full-resolution character atlas, sampled as sRGB through a hardware format.
    I.alloc->Reset(); I.list->Reset(I.alloc.Get(), nullptr);
    const uint32_t charW=enhanced?pbrDim:model.h->textureWidth,charH=enhanced?pbrDim:model.h->textureHeight;
    I.charTex = makeTexture(&I, charW, charH, DXGI_FORMAT_R8G8B8A8_UNORM_SRGB,
                            D3D12_RESOURCE_FLAG_NONE, D3D12_RESOURCE_STATE_COPY_DEST, nullptr);
    recordTextureUpload(&I, I.charTex.Get(), DXGI_FORMAT_R8G8B8A8_UNORM_SRGB, charW, charH,
                        enhanced?enhancedAlbedo.data():model.textureRgba, "character texture");
    auto s = texSrvDesc(DXGI_FORMAT_R8G8B8A8_UNORM_SRGB);
    I.device->CreateShaderResourceView(I.charTex.Get(), &s, cpuHandle(I.srvHeap.Get(), SRV_CHAR, I.srvInc));
    I.device->CreateShaderResourceView(I.charTex.Get(), &s, cpuHandle(I.srvHeap.Get(), SRV_CHAR_TABLE, I.srvInc));
    I.charPbrTex.Reset();
    if(hasPbr){
        I.charPbrTex=makeTexture(&I,pbrDim,pbrDim,DXGI_FORMAT_R8G8B8A8_UNORM,D3D12_RESOURCE_FLAG_NONE,D3D12_RESOURCE_STATE_COPY_DEST,nullptr);
        recordTextureUpload(&I,I.charPbrTex.Get(),DXGI_FORMAT_R8G8B8A8_UNORM,pbrDim,pbrDim,packedPbr.data(),"character PBR");
        auto sp=texSrvDesc(DXGI_FORMAT_R8G8B8A8_UNORM);
        I.device->CreateShaderResourceView(I.charPbrTex.Get(),&sp,cpuHandle(I.srvHeap.Get(),SRV_CHAR_PBR,I.srvInc));
    }
    check(I.list->Close(), "close load list");
    ID3D12CommandList* lists[] = {I.list.Get()};
    I.queue->ExecuteCommandLists(1, lists);
    waitIdle();
    I.initStaging.clear();

    // Per-form ray-tracing geometry (skinned positions are refreshed every DXR frame).
    I.rtReadyForForm = false;
    if (dxrFunctional && !dxrDispatchBlocked()) {
        try {
            D3D12_RANGE none{0, 0};
            uint64_t posBytes = uint64_t(model.h->vertexCount) * 3 * 4;
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &bufferDesc(posBytes),
                  D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.rtPositionsUpload)), "RT position upload");
            check(I.rtPositionsUpload->Map(0, &none, (void**)&I.rtPositionsMapped), "map RT positions");
            std::memset(I.rtPositionsMapped, 0, size_t(posBytes));

            D3D12_SHADER_RESOURCE_VIEW_DESC is{}; is.Format = DXGI_FORMAT_UNKNOWN; is.ViewDimension = D3D12_SRV_DIMENSION_BUFFER;
            is.Shader4ComponentMapping = D3D12_DEFAULT_SHADER_4_COMPONENT_MAPPING;
            is.Buffer.FirstElement = 0; is.Buffer.NumElements = model.h->indexCount; is.Buffer.StructureByteStride = 4;
            I.device->CreateShaderResourceView(I.charIndexBuf.Get(), &is, cpuHandle(I.srvHeap.Get(), SRV_RT_IDX, I.srvInc));
            D3D12_SHADER_RESOURCE_VIEW_DESC ps{}; ps.Format = DXGI_FORMAT_UNKNOWN; ps.ViewDimension = D3D12_SRV_DIMENSION_BUFFER;
            ps.Shader4ComponentMapping = D3D12_DEFAULT_SHADER_4_COMPONENT_MAPPING;
            ps.Buffer.FirstElement = 0; ps.Buffer.NumElements = model.h->vertexCount; ps.Buffer.StructureByteStride = 12;
            I.device->CreateShaderResourceView(I.rtPositionsUpload.Get(), &ps, cpuHandle(I.srvHeap.Get(), SRV_RT_POS, I.srvInc));

            D3D12_RAYTRACING_GEOMETRY_DESC geom{};
            geom.Type = D3D12_RAYTRACING_GEOMETRY_TYPE_TRIANGLES;
            geom.Flags = D3D12_RAYTRACING_GEOMETRY_FLAG_OPAQUE;
            geom.Triangles.IndexFormat = DXGI_FORMAT_R32_UINT;
            geom.Triangles.VertexFormat = DXGI_FORMAT_R32G32B32_FLOAT;
            geom.Triangles.IndexCount = model.h->indexCount;
            geom.Triangles.VertexCount = model.h->vertexCount;
            geom.Triangles.IndexBuffer = I.charIndexBuf->GetGPUVirtualAddress();
            geom.Triangles.VertexBuffer.StartAddress = I.rtPositionsUpload->GetGPUVirtualAddress();
            geom.Triangles.VertexBuffer.StrideInBytes = 12;
            D3D12_RAYTRACING_ACCELERATION_STRUCTURE_PREBUILD_INFO bi{};
            D3D12_BUILD_RAYTRACING_ACCELERATION_STRUCTURE_INPUTS binputs{};
            binputs.Type = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_TYPE_BOTTOM_LEVEL;
            binputs.Flags = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_BUILD_FLAG_PREFER_FAST_BUILD;
            binputs.DescsLayout = D3D12_ELEMENTS_LAYOUT_ARRAY;
            binputs.NumDescs = 1; binputs.pGeometryDescs = &geom;
            I.device5->GetRaytracingAccelerationStructurePrebuildInfo(&binputs, &bi);
            if (bi.ResultDataMaxSizeInBytes == 0 || bi.ScratchDataSizeInBytes == 0) throw std::runtime_error("empty BLAS prebuild info");
            auto align256 = [](uint64_t v) { return (v + 255ull) & ~255ull; };
            D3D12_RESOURCE_DESC add = bufferDesc(align256(bi.ResultDataMaxSizeInBytes), D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS);
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_DEFAULT), D3D12_HEAP_FLAG_NONE, &add,
                  D3D12_RESOURCE_STATE_RAYTRACING_ACCELERATION_STRUCTURE, nullptr, IID_PPV_ARGS(&I.blas)), "create BLAS");
            D3D12_RESOURCE_DESC sdesc = bufferDesc(align256(bi.ScratchDataSizeInBytes), D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS);
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_DEFAULT), D3D12_HEAP_FLAG_NONE, &sdesc,
                  D3D12_RESOURCE_STATE_UNORDERED_ACCESS, nullptr, IID_PPV_ARGS(&I.blasScratch)), "create BLAS scratch");

            D3D12_RESOURCE_DESC idesc = bufferDesc(sizeof(D3D12_RAYTRACING_INSTANCE_DESC));
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE, &idesc,
                  D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.rtInstanceBuf)), "create TLAS instances");
            check(I.rtInstanceBuf->Map(0, &none, (void**)&I.rtInstanceMapped), "map TLAS instances");
            std::memset(I.rtInstanceMapped, 0, sizeof(D3D12_RAYTRACING_INSTANCE_DESC));

            D3D12_BUILD_RAYTRACING_ACCELERATION_STRUCTURE_INPUTS tinputs{};
            tinputs.Type = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_TYPE_TOP_LEVEL;
            tinputs.Flags = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_BUILD_FLAG_PREFER_FAST_BUILD;
            tinputs.DescsLayout = D3D12_ELEMENTS_LAYOUT_ARRAY;
            tinputs.NumDescs = 1; tinputs.InstanceDescs = I.rtInstanceBuf->GetGPUVirtualAddress();
            D3D12_RAYTRACING_ACCELERATION_STRUCTURE_PREBUILD_INFO ti{};
            I.device5->GetRaytracingAccelerationStructurePrebuildInfo(&tinputs, &ti);
            if (ti.ResultDataMaxSizeInBytes == 0 || ti.ScratchDataSizeInBytes == 0) throw std::runtime_error("empty TLAS prebuild info");
            D3D12_RESOURCE_DESC tdesc = bufferDesc(align256(ti.ResultDataMaxSizeInBytes), D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS);
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_DEFAULT), D3D12_HEAP_FLAG_NONE, &tdesc,
                  D3D12_RESOURCE_STATE_RAYTRACING_ACCELERATION_STRUCTURE, nullptr, IID_PPV_ARGS(&I.tlas)), "create TLAS");
            D3D12_RESOURCE_DESC tsdesc = bufferDesc(align256(ti.ScratchDataSizeInBytes), D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS);
            check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_DEFAULT), D3D12_HEAP_FLAG_NONE, &tsdesc,
                  D3D12_RESOURCE_STATE_UNORDERED_ACCESS, nullptr, IID_PPV_ARGS(&I.tlasScratch)), "create TLAS scratch");

            D3D12_SHADER_RESOURCE_VIEW_DESC as{}; as.Format = DXGI_FORMAT_UNKNOWN;
            as.ViewDimension = D3D12_SRV_DIMENSION_RAYTRACING_ACCELERATION_STRUCTURE;
            as.Shader4ComponentMapping = D3D12_DEFAULT_SHADER_4_COMPONENT_MAPPING;
            as.RaytracingAccelerationStructure.Location = I.tlas->GetGPUVirtualAddress();
            I.device->CreateShaderResourceView(nullptr, &as, cpuHandle(I.srvHeap.Get(), SRV_RT_AS, I.srvInc));
            I.rtReadyForForm = true;
        } catch (const std::exception& e) {
            I.rtReadyForForm = false; dxrFunctional = false;
            dxrStatus = std::string("per-form-resource-failed: ") + e.what();
            if (cfg.verbose) std::fprintf(stderr, "DXR per-form resources unavailable: %s\n", dxrStatus.c_str());
        }
    }
    animator.bind(&model);
    animator.profile=vfx.findProfile(form);
    actions.validate(animator.profile,model,vfx);
    if(form=="Dark")darkWings.bind(model,vfx,animator.profile);
    I.orbPaths.clear();
    // The global effect sockets are children of Weapon. The geometry on
    // each side has its own joint. Its skin palette supplies the rotation
    // and scale relative to bind pose, including the roll of the staff.
    for(int side=0;side<2;++side){
        auto& tip=I.staff[side];
        tip=StaffEnd{};
        tip.socket=model.findNode(side?"Buffbone_Glb_Weapon_Lower":"Buffbone_Glb_Weapon_Upper");
        tip.tipNode=model.findNode(side?"Buffbone_Cstm_Weapon2":"Buffbone_Cstm_Weapon1");
        const int end=model.findNode(side?"Lower_Weapon2":"Upper_Weapon2");
        if(tip.socket<0||tip.tipNode<0||end<0||model.nodes[tip.tipNode].parent!=end||
           model.nodes[end].jointIndex<0||model.nodes[end].jointIndex>=int(model.h->jointCount))
            throw std::runtime_error("missing staff end joint or socket");
        tip.joint=model.nodes[end].jointIndex;
        for(const auto& m:actions.mounts){
            if(m.profile!=animator.profile||int(m.node)!=tip.socket)continue;
            const auto& sys=vfx.fx[m.fx];
            for(uint32_t j=0;j<sys.emitterCount;++j){
                const auto& e=vfx.emitters[sys.emitterStart+j];
                if(e.kind!=luxvfx::KIND_MESH||e.model<0||uint32_t(e.model)>=vfx.h->meshCount||
                   vfx.meshName(e.model).rfind("Staff_Orbs_",0)!=0)continue;
                tip.mesh=e.model;
            }
        }
    }
    animator.actions=&actions;
    currentForm = form;
    if (cfg.verbose) {
        std::printf("loaded form %s: vertices=%u indices=%u joints=%u clips=%u keys=%u texture=%ux%u\n", form.c_str(),
                    model.h->vertexCount, model.h->indexCount, model.h->jointCount, model.h->clipCount, model.h->keyCount,
                    model.h->textureWidth, model.h->textureHeight);
    }
}

static void addCompiled(CompiledVfx& dst, CompiledVfx&& src) {
    uint32_t base = uint32_t(dst.vertices.size());
    dst.vertices.insert(dst.vertices.end(), src.vertices.begin(), src.vertices.end());
    for (auto& d : src.draws) { d.firstVertex += base; dst.draws.push_back(d); }
    dst.skin.insert(dst.skin.end(), src.skin.begin(), src.skin.end());
    dst.skippedNoTexture += src.skippedNoTexture; dst.skippedLifecycle += src.skippedLifecycle; dst.skippedAlpha += src.skippedAlpha;
    dst.recordCount = uint32_t(dst.draws.size());
}

static void ensureVfxCapacity(NativeEngine& self, Impl& I, size_t vertices) {
    if (vertices <= I.vfxVbCapacity) return;
    self.waitIdle();
    uint32_t cap = I.vfxVbCapacity;
    while (cap < vertices) cap *= 2;
    I.vfxVb.Reset(); I.vfxMapped = nullptr;
    check(I.device->CreateCommittedResource(&heapProps(D3D12_HEAP_TYPE_UPLOAD), D3D12_HEAP_FLAG_NONE,
          &bufferDesc(uint64_t(cap) * sizeof(VfxGpuVertex)), D3D12_RESOURCE_STATE_GENERIC_READ, nullptr, IID_PPV_ARGS(&I.vfxVb)), "resize VFX VB");
    D3D12_RANGE none{0, 0};
    check(I.vfxVb->Map(0, &none, (void**)&I.vfxMapped), "map resized VFX VB");
    I.vfxVbCapacity = cap;
}

static Vec3f skinPoint(const ModelPack& m,const std::vector<float>& palette,uint32_t i) {
    const auto jc=m.h->jointCount;
    const ModelVertex& v = m.vertices[i];
    const ModelSkinVertex& s = m.skin[i];
    float x = 0, y = 0, z = 0;
    for (int k = 0; k < 4; ++k) {
        uint32_t j = s.joints[k]; float w = s.weights[k];
        if (j >= jc || w == 0.0f) continue;
        const float* M = &palette[j * 16];
        x += w * (M[0] * v.p[0] + M[1] * v.p[1] + M[2] * v.p[2] + M[3]);
        y += w * (M[4] * v.p[0] + M[5] * v.p[1] + M[6] * v.p[2] + M[7]);
        z += w * (M[8] * v.p[0] + M[9] * v.p[1] + M[10] * v.p[2] + M[11]);
    }
    return {x,y,z};
}
static void skinPositionsForRt(const ModelPack& m,const std::vector<float>& palette,float* out){
    for(uint32_t i=0;i<m.h->vertexCount;++i){
        auto p=skinPoint(m,palette,i);
        out[3*i]=p.x; out[3*i+1]=p.y; out[3*i+2]=p.z;
    }
}

// Only these two tracks animate the upper global socket independently
// through a toss and return. Spell4 scales the staff itself instead.
static bool freeOrbTrack(const ModelPack& model,int clip){
    if(clip<0)return false;
    auto name=model.clipName(clip);
    return name=="Idle4"||name=="Taunt";
}
// R46 natural effect lifetime from raw emitters. A permanent single particle
// (dance_avatar) or a non-once emitter with no stop time is indefinite and is
// ended only by its graph event (end frame / loop / kill). Other systems have
// a real own end and their instances retire without disturbing particles.
static double graphEffectNaturalLife(const VfxPack& pack,uint32_t fxIndex) {
    if(fxIndex>=pack.h->fxCount)return 0.0;
    const auto& sys=pack.fx[fxIndex];
    double end=0.0;
    for(uint32_t i=0;i<sys.emitterCount;++i){
        const auto& e=pack.emitters[sys.emitterStart+i];
        if(e.texture<0)continue;
        const double delay=std::max(0.f,e.delay);
        if((e.flags&1u)!=0){
            if(e.life<0)return std::numeric_limits<double>::infinity();
            end=std::max(end,delay+(e.life>0?double(e.life):1.0));
        }else{
            if(e.until<=0)return std::numeric_limits<double>::infinity();
            double tail=e.life>0?double(e.life):(e.life<0?std::max(0.f,e.until-e.delay):1.0);
            end=std::max(end,double(e.until)+tail);
        }
    }
    return end;
}

void NativeEngine::syncEventInstances() {
    auto& stats=eventRuntimeStats;
    auto retire=[&](ParticleEventInstance& p,uint8_t reason,uint64_t* counter){
        p.alive=false; p.stopReason=reason; p.endedWall=animator.wallTime;
        p.lastAge=animator.wallTime-p.bornWall;
        if(counter)++*counter;
        eventHistory.push_back(p);
        if(eventHistory.size()>2048)eventHistory.erase(eventHistory.begin(),eventHistory.begin()+(eventHistory.size()-2048));
    };
    // Boundary signals are emitted in actual playback order by AnimationPlayer:
    // start -> optional end, fade source events, then loop-end before new starts.
    for(const auto& sig:animator.instanceSignals){
        if(sig.kind==AnimEventStart){
            if(sig.eventIndex>=actions.events.size())continue;
            const auto& e=actions.events[sig.eventIndex];
            if(e.type==3){
                eventVisibilityMask|=e.hideMask;stats.visibilityMask=eventVisibilityMask;++stats.visibilityStarts;
            }else if(e.type==1){
                ++stats.starts;
                if(e.fx<0||e.fx>=int(vfx.h->fxCount)){++stats.unresolvedStarts;continue;}
                ParticleEventInstance p;
                p.instance=nextEventInstance++;p.generation=sig.generation;p.eventIndex=sig.eventIndex;p.clip=sig.clip;
                p.fx=e.fx;p.node=e.node;p.eventId=e.id;p.flags=e.flags;p.bornWall=animator.wallTime;p.alive=true;
                eventParticles.push_back(p);
            }
        }else if(sig.kind==AnimEventEnd){
            for(auto& p:eventParticles)if(p.alive&&p.generation==sig.generation&&p.eventIndex==sig.eventIndex)retire(p,ParticleEventEndFrame,&stats.endFrameStops);
        }else if(sig.kind==AnimEventLoopBoundary){
            for(auto& p:eventParticles)if(p.alive&&p.generation==sig.generation&&(p.flags&4))retire(p,ParticleEventLoopEnd,&stats.loopStops);
        }else if(sig.kind==AnimEventClipStop){
            for(auto& p:eventParticles)if(p.alive&&p.generation==sig.generation&&(p.flags&2))retire(p,ParticleEventClipStop,&stats.clipStops);
        }
    }
    animator.instanceSignals.clear();
    // Natural own end (raw emitter lifetime). This is independent of animation
    // clip lifetime and applies also to kill=false tails after a clip stops.
    for(auto& p:eventParticles){
        if(!p.alive)continue;
        p.lastAge=animator.wallTime-p.bornWall;
        const double lifetime=graphEffectNaturalLife(vfx,p.fx);
        if(std::isfinite(lifetime)&&p.lastAge>lifetime+1e-5)retire(p,ParticleEventNaturalEnd,&stats.naturalEnds);
    }
    eventParticles.erase(std::remove_if(eventParticles.begin(),eventParticles.end(),[](const auto& p){return !p.alive;}),eventParticles.end());
    stats.visibilityMask=eventVisibilityMask;
}

void NativeEngine::renderFrame(const RenderFrameDesc& desc, CapturedFrame* capture, bool wantHdrReadback) {
    auto& I = *impl;
    if (!model.h) throw std::runtime_error("loadForm must be called before renderFrame");
    waitIdle();
    auto t0 = std::chrono::steady_clock::now();
    RenderStats st{};
    st.pbrMaterial=I.pbrMaterial;
    if(desc.eventInstances&&desc.clientEvents&&!desc.useBindPose)syncEventInstances();
    else if(desc.eventInstances)animator.instanceSignals.clear();
    CompiledVfx compiled;
    // Exactly one pose for attachments, skin overlays, the base raster pass and DXR.
    LocalPose pose;
    if(desc.useBindPose||animator.currentClip<0) animator.sampleBindPose(pose); else animator.sampleLocalPose(pose);
    const bool readingNow=desc.readingTime>=0 && !desc.useBindPose && readingAvailable();
    const float readWeight=std::clamp(desc.readingWeight,0.f,1.f);
    const bool transitioning=readingNow&&readWeight<1.f;
    // R42: R38/R40 actor root anchoring is revoked. Every original clip keeps
    // its full authored skeleton/Weapon/Root motion, including intentional
    // staff release or hiding. R38's ghost-behind-Lux fix and R39's original
    // AnimationGraph linear blending remain independent and are preserved.
    LocalPose basePose;
    if(transitioning)basePose=pose;
    if(readingNow){
        // The staff grip closes the right fingers into a fist. Use the
        // rig's relaxed finger rotations on both hands before solving IK.
        for(const char* side:{"L_Hand","R_Hand"}){
            int hand=model.findNode(side);
            for(int i=0;i<int(model.h->nodeCount);++i)if(i!=hand&&reading::descendant(model,i,hand))
                std::copy_n(model.nodes[i].r,4,pose.r.data()+4*i);
        }
    }
    animator.buildWorld(pose,world);
    {
        const int rootNode=model.findNode("Root"),pelvisNode=model.findNode("Pelvis");
        if(rootNode>=0)st.rootY=transformPoint(world[rootNode],{}).y;
        if(pelvisNode>=0)st.pelvisY=transformPoint(world[pelvisNode],{}).y;
        const int weaponNode=model.findNode("Weapon"),handNode=model.findNode("R_Hand");
        if(weaponNode>=0&&handNode>=0)st.weaponHandGap=length(transformPoint(world[weaponNode],{})-transformPoint(world[handNode],{}));
    }
    Mat4f readingRoot;
    int stowed=readingNow?model.findNode("Weapon"):-1;
    if(readingNow){
        auto bookRoot=reading::Rig{model,world}.pose(desc.readingTime,st.gripError,readWeight);
        if(transitioning){
            // Blend local rotations, preserving bone lengths during pickup.
            for(int j=0;j<int(model.h->nodeCount);++j){
                int parent=model.nodes[j].parent;
                if(parent<0||model.nodes[j].jointIndex<0)continue;
                Mat4f local=mul(inverse4(world[parent]),world[j]);
                auto rot=reading::basis({local.m[0],local.m[4],local.m[8]},{local.m[1],local.m[5],local.m[9]});
                if(pose.s[j*3]*pose.s[j*3+1]*pose.s[j*3+2]<=1e-6f)continue;
                auto q=reading::orientation(rot);
                const auto* old=basePose.r.data()+4*j;
                auto mixed=quatSlerp({old[0],old[1],old[2],old[3]},q,readWeight);
                std::memcpy(pose.r.data()+4*j,&mixed,sizeof(Quatf));
            }
            animator.buildWorld(pose,world);
            const float unfold=std::clamp((readWeight-.2f)/.8f,.0001f,1.f);
            for(int row=0;row<3;row++)for(int col=0;col<3;col++)bookRoot.m[row*4+col]*=unfold;
        }
        readingRoot=bookRoot;
        if(I.book.ready()){
            st.bookTriangles=int(I.book.indices.size()/3);
        }
    }
    {
        // Character orientation is a real model rotation around the vertical
        // axis, not a screen-space mirror or a fake sprite. It is applied
        // after animation sampling and before skinning/DXR/VFX attachment.
        const int lf=model.findNode("L_Foot"),rf=model.findNode("R_Foot");
        st.facingYaw=desc.facingYaw;
        if(std::abs(desc.facingYaw)>.0001f){
            const Mat4f turn=rotationEulerDeg(0,desc.facingYaw,0);
            for(auto& w:world)w=mul(turn,w);
            // R30: the reading pose is solved in canonical character space,
            // then the whole assembled character (skeleton + Ward book rig +
            // emitted ward VFX socket) turns together in the client Y-up basis.
            // Previously only world rotated, leaving the open book upright.
            if(readingNow)readingRoot=mul(turn,readingRoot);
        }
        if(readingNow){
            if(I.book.ready()){
                // Sample after facing so book GPU palette and the wrapped
                // socket share exactly the same final world rotation as body.
                st.wardAnchor=I.book.sample(desc.pageTime<0?desc.readingTime:desc.pageTime,readingRoot,I.paletteMapped,st.pageFrame);
            }else{ // Explicit test mode for validating the socket when no mesh is installed.
                st.wardAnchor=transformPoint(readingRoot,{0,.28f,.13f});
            }
        }
        // Diagnose the SAME oriented ankles that are rendered and projected.
        if(lf>=0){const Vec3f f=transformPoint(world[lf],{});st.footLX=f.x;st.footLY=f.y;st.footLZ=f.z;}
        if(rf>=0){const Vec3f f=transformPoint(world[rf],{});st.footRX=f.x;st.footRY=f.y;st.footRZ=f.z;}
    }
    animator.paletteFromWorld(world,I.paletteScratch);
    // R22 gait calibration probes: the ankle origin is not the floor contact.
    // Find the lowest actually skinned vertex on each foot (heel/sole/toe) for
    // every pose. This exposes real stance velocity and idle sole motion.
    {
        bool lfJoint[115]={},rfJoint[115]={},ltJoint[115]={},rtJoint[115]={};
        auto markJoint=[&](const char* name,bool left){int n=model.findNode(name);if(n>=0){int j=model.nodes[n].jointIndex;if(j>=0&&j<115)(left?lfJoint[j]:rfJoint[j])=true;}};
        for(const char* n:{"L_Foot","L_Toe","L_Buffbone_Glb_Foot_Loc"})markJoint(n,true);
        for(const char* n:{"R_Foot","R_Toe","R_Buffbone_Glb_Foot_Loc"})markJoint(n,false);
        for(const char* n:{"L_Toe"}){int q=model.findNode(n);if(q>=0){int j=model.nodes[q].jointIndex;if(j>=0&&j<115)ltJoint[j]=true;}}
        for(const char* n:{"R_Toe"}){int q=model.findNode(n);if(q>=0){int j=model.nodes[q].jointIndex;if(j>=0&&j<115)rtJoint[j]=true;}}
        float lowL=1e9f,lowR=1e9f;int viL=-1,viR=-1;
        float tipZL=-1e9f,tipZR=-1e9f;
        for(uint32_t i=0;i<model.h->vertexCount;++i){
            const auto& sv=model.skin[i];float wl=0,wr=0,wtoeL=0,wtoeR=0;
            for(int k=0;k<4;++k){int j=sv.joints[k];if(j<115){wl+=lfJoint[j]?sv.weights[k]:0.f;wr+=rfJoint[j]?sv.weights[k]:0.f;wtoeL+=ltJoint[j]?sv.weights[k]:0.f;wtoeR+=rtJoint[j]?sv.weights[k]:0.f;}}
            if(wl<.6f&&wr<.6f)continue;
            Vec3f p=skinPoint(model,I.paletteScratch,i);
            if(wl>=.6f&&p.y<lowL){lowL=p.y;viL=int(i);st.soleL[0]=p.x;st.soleL[1]=p.y;st.soleL[2]=p.z;}
            if(wr>=.6f&&p.y<lowR){lowR=p.y;viR=int(i);st.soleR[0]=p.x;st.soleR[1]=p.y;st.soleR[2]=p.z;}
            // Native model faces +Z toward the camera. Select the most
            // forward skinned toe-dominated vertex (stable index per form),
            // then use its skinned position at this pose as the toe tip.
            if(wtoeL>=.6f&&model.vertices[i].p[2]>tipZL){tipZL=model.vertices[i].p[2];st.toeLVertex=int(i);st.toeL[0]=p.x;st.toeL[1]=p.y;st.toeL[2]=p.z;}
            if(wtoeR>=.6f&&model.vertices[i].p[2]>tipZR){tipZR=model.vertices[i].p[2];st.toeRVertex=int(i);st.toeR[0]=p.x;st.toeR[1]=p.y;st.toeR[2]=p.z;}
        }
        st.soleLVertex=viL;st.soleRVertex=viR;
    }
    if(capture && readingNow && I.book.ready() && !transitioning){
        auto tip=[&](int i){return skinPoint(model,I.paletteScratch,i);};
        st.measuredContact=I.book.contact(model,readingRoot,I.paletteMapped,tip,st.coverContact);
    }
    for(auto& tip:I.staff)if(tip.mesh>=0)tip.pose(I.paletteScratch);
    const int shieldSystem=vfx.findFx(animator.profile,"w_tar_shield");
    const bool dark=currentForm=="Dark";
    if(dark)darkWings.pose([&](uint32_t v){return skinPoint(model,I.paletteScratch,v);});
    int shoulderSystem=-1;
    if(currentForm=="Fire"){
        shoulderSystem=vfx.findFx(animator.profile,"i_wings");
        for(int i=0;i<2;++i){
            auto vertex=[&](int k){
                uint32_t v=emission.fireGuides[i][k];
                if(v>=model.h->vertexCount)throw std::runtime_error("invalid Fire guide vertex");
                return skinPoint(model,I.paletteScratch,v);
            };
            auto& g=fireShoulders[i];
            g.base=(vertex(0)+vertex(1))*.5f;
            g.mid=(vertex(2)+vertex(3))*.5f;
            g.tip=(vertex(4)+vertex(5))*.5f;
            auto axis=normalized(g.tip-g.base);
            auto across=vertex(5)-vertex(4);
            g.across=normalized(across-axis*dot(axis,across));
        }
    }
    attachments.clear();
    const auto* track=desc.clientEvents && !desc.useBindPose ? animator.track : nullptr;
    uint32_t hidden=0;
    if(desc.eventInstances&&desc.clientEvents&&!desc.useBindPose)hidden|=eventVisibilityMask;
    if(readingNow)for(uint32_t p=0;p<model.h->primitiveCount;p++){
        auto role=materialRole(model.primitiveName(p));
        if(role=="staff"||role=="staff_ends")hidden|=1u<<p;
    }
    auto camera=I.compileCamera;
    Mat4f frameVP=viewProj,ivp=invViewProj;
    usedPortrait=false;
    const auto selected=[&](uint32_t i){
        return desc.vfxEnabled && desc.vfxFx && std::find(desc.vfxFx->begin(),desc.vfxFx->end(),i)!=desc.vfxFx->end();
    };
    const bool orbTrack=!readingNow && !desc.useBindPose &&
        (freeOrbTrack(model,animator.currentClip)||
         (animator.isFading()&&freeOrbTrack(model,animator.previousClip)));
    st.playOrb=orbTrack;
    const float standingDepth=length(cameraPos-cameraTarget);
    const float standingPixels=.5f*cfg.height*proj.m[5]/standingDepth;
    SpellPreview preview;
    preview.sample(*this,desc);
    int beam=vfx.findFx(animator.profile,"r_mis_beam"),cas=vfx.findFx(animator.profile,"r_cas");
    if(desc.portrait && !desc.useBindPose && animator.currentClip==model.findClip("Spell4") &&
        (desc.angryR||preview.type==SpellPreview::R||selected(beam)||selected(cas))){
        int weapon=model.findNode("Weapon"),body=model.findNode("Spine3");
        if(weapon<0||body<0)throw std::runtime_error("portrait anchors missing");
        // Follow the charging weapon. Once the flash fires, the rune ring
        // and beam stay at the release transform while the staff recovers.
        // Re-sample from the clip so a seek and a live cast agree.
        Mat4f source=world[weapon];
        if(animator.currentTime>1.0){
            LocalPose fire; std::vector<Mat4f> launch;
            animator.sampleClipPose(animator.currentClip,1.,fire);
            animator.buildWorld(fire,launch);
            source=launch[weapon];
            // The release cache is sampled in canonical character space. The
            // live skeleton above has already received desc.facingYaw, so the
            // cached Weapon transform must receive the same Y-axis turn.
            if(std::abs(desc.facingYaw)>.0001f)source=mul(rotationEulerDeg(0,desc.facingYaw,0),source);
        }
        lastCast=luxvfx::computeCast(float(animator.currentTime),cfg.width,cfg.height,source,world[body],desc.angryR,desc.frameCharacter?standingPixels:0.f);
        usedPortrait=true; camera=lastCast.camera; frameVP=lastCast.viewProj; ivp=inverse4(frameVP);
    }
    preview.frame(*this,camera,frameVP,ivp);
    if(orbTrack && desc.frameCharacter){
        // The frontal projection puts the free light directly on white
        // armor. Show the open palm from a three-quarter view at the same
        // radius, easing back to the idle view as she catches the light.
        auto turn=[&](int clip,double t){
            if(clip<0 || model.clipName(clip)!="Idle4")return 0.f;
            auto ease=[](double f){float x=float(std::clamp(f,0.,1.));return x*x*(3-2*x);};
            return ease(t/1.36)*ease((4.65-t)/1.40);
        };
        float u=turn(animator.currentClip,animator.currentTime);
        if(animator.isFading()){
            float prev=turn(animator.previousClip,animator.previousTime);
            u=prev+(u-prev)*float(animator.blendWeight());
        }
        if(u>0){
            float yaw=-.91f*u;
            Vec3f v=cameraPos-cameraTarget;
            camera.pos=cameraTarget+Vec3f{v.z*std::sin(yaw),v.y,v.z*std::cos(yaw)};
            camera.forward=normalized(cameraTarget-camera.pos);
            camera.right=normalized(cross(camera.forward,{0,1,0}));
            camera.up=cross(camera.right,camera.forward);
            frameVP=mul(proj,lookAtLh(camera.pos,cameraTarget,{0,1,0}));
        }
    }
    if(readingNow && desc.frameCharacter){
        Vec3f target=cameraTarget+(Vec3f{0,1.01f,.06f}-cameraTarget)*readWeight;
        camera.pos=cameraPos+(Vec3f{1.13f,2.23f,3.20f}-cameraPos)*readWeight;
        if(!desc.readingView.empty()){
            // Model-space inspection views stay fixed while only the pages move.
            target=transformPoint(readingRoot,{0,.12f,0});
            Vec3f eye;
            if(desc.readingView=="pages")eye={.02f,1.19f,.23f};
            else if(desc.readingView=="detail"){
                target+=Vec3f{0,.105f,-.09f};
                eye={.85f,.70f,1.48f};
            }
            else if(desc.readingView=="left")eye={1.04f,.28f,.77f};
            else if(desc.readingView=="right")eye={-1.04f,.28f,.77f};
            else if(desc.readingView=="below")eye={0,-.67f,1.06f};
            else if(desc.readingView=="front")eye={0,.42f,1.27f};
            else throw std::runtime_error("unknown Reading inspection view");
            camera.pos=target+eye;
        }
        // Looking down the spread, orient the top of the image toward the
        // fore edge farthest from the reader, clear of her hair.
        const Vec3f up=desc.readingView=="pages"?Vec3f{0,-1,0}:Vec3f{0,1,0};
        camera.forward=normalized(target-camera.pos);
        camera.right=normalized(cross(camera.forward,up));
        camera.up=cross(camera.right,camera.forward);
        frameVP=mul(proj,lookAtLh(camera.pos,target,up));
        ivp=inverse4(frameVP);
    }
    // Preserve pixels per world unit at Lux, independent of the target
    // distance used to stage an attack or get a better angle on the book.
    if(!usedPortrait && desc.frameCharacter && desc.readingView.empty()){
        Mat4f lens;
        const float depth=dot(cameraTarget-camera.pos,camera.forward);
        lens.m[0]=lens.m[5]=depth/standingDepth;
        frameVP=mul(lens,frameVP);
        ivp=inverse4(frameVP);
    }
    // A manual zoom is a projection change. Leave world transforms, staff
    // sockets, particle depth and the transparent window itself untouched.
    // The desktop stage is larger than the compact probe sizes so throws and
    // staff raises fit without a follow camera. Keep the same apparent
    // character scale in that larger production canvas: 35% framing fit,
    // multiplied by the user's manual zoom. Small capture/selftest frames keep
    // their established optics.
    const float stageFit=(cfg.width>=800 && cfg.height>=800)?0.35f:1.f;
    st.antialias=desc.antialias;
    float zoom=std::clamp(desc.zoom,.5f,2.f)*stageFit;
    if(usedPortrait && lastCast.angry && !desc.disableAngryZoom){
        const float t=float(animator.currentTime);
        // One sinusoidal camera pulse over the actual leap only: she leaves
        // the ground just after 0.02s and the tracked root first returns to
        // its idle height around 1.53s. Start at 1x, reach the 1.5x crest at
        // mid-leap / beam release (~0.76s), and be back at 1x before landing
        // (1.50s). sin^2(pi*u) has zero slope at both ends and the crest.
        const float takeoff=.02f,landedBefore=1.50f;
        const float u=std::clamp((t-takeoff)/(landedBefore-takeoff),0.f,1.f);
        const float wave=std::sin(3.14159265358979323846f*u);
        const float push=wave*wave;
        zoom*=1.f+.5f*push;
    }
    st.cameraZoom=zoom;
    if(zoom!=1){
        Mat4f lens;
        lens.m[0]=lens.m[5]=zoom;
        // Keep the upper body in frame when magnifying a standing pose.
        // During a cast, zoom around the opening in the ring.
        float headroom=readingNow?.39f:preview.framing>0?.46f:.81f;
        Vec3f pivot{0,zoom>1?headroom:0,0};
        if(usedPortrait){
            if(lastCast.angry){
                // Pure lens zoom about the fixed portrait centre. Never track
                // the moving hand/face/weapon for the pivot: that made the
                // whole shot jitter and jump during the release/recovery.
                pivot={0,0,0};
            }else{
                pivot=transformPoint(frameVP,lastCast.origin);
                pivot.x=.2f*pivot.x+.8f*transformPoint(frameVP,lastCast.body).x;
            }
        }
        lens.m[3]=pivot.x*(1-zoom);lens.m[7]=pivot.y*(1-zoom);
        frameVP=mul(lens,frameVP);ivp=inverse4(frameVP);
    }
    // The production companion has a fixed screen-space stage. Character
    // framing, zoom and the Idle4 three-quarter optical turn stay anchored to
    // cameraTarget; throws/jumps must never translate Lux up or down in the
    // window. The default 800px window reserves room for the original free
    // light-orb trajectory instead of moving her with a follow camera.
    if(usedPortrait)lastCast.viewProj=frameVP;
    lastFrameVP=frameVP;
    const Vec3f origin=transformPoint(frameVP,cameraTarget);
    st.pixelsPerUnit=.5f*cfg.height*std::abs(transformPoint(frameVP,cameraTarget+camera.up).y-origin.y);
    st.stageAnchorX=origin.x;st.stageAnchorY=origin.y;
    {
        auto projectPx=[&](const float p[3],float out[2]){Vec3f q=transformPoint(frameVP,Vec3f{p[0],p[1],p[2]});out[0]=(q.x+1.f)*.5f*cfg.width;out[1]=(1.f-q.y)*.5f*cfg.height;};
        const float lf[3]={st.footLX,st.footLY,st.footLZ},rf[3]={st.footRX,st.footRY,st.footRZ};
        projectPx(lf,st.footLScreenPx);projectPx(rf,st.footRScreenPx);projectPx(st.soleL,st.soleLScreenPx);projectPx(st.soleR,st.soleRScreenPx);
        projectPx(st.toeL,st.toeLScreenPx);projectPx(st.toeR,st.toeRScreenPx);
    }
    struct MaterialInstance { uint32_t fx; float age; };
    std::vector<MaterialInstance> materialInstances;
    slotRuntime.beginFrame();
    std::vector<uint32_t> ancestry;
    auto compile=[&](auto&& self,uint32_t fxidx,int node,float age,bool event,bool detach,
                     uint32_t instance,Vec3f origin,const Vec3f* fixedAnchor)->void {
        ancestry.push_back(fxidx);
        const size_t firstChild=slotRuntime.pending.size();
        VfxCompileOptions opt;
        opt.instance=instance; opt.emission=&emission; opt.anchor=origin;
        if(instance==reading::instance){
            opt.unitScale=.0028f*std::max(.0001f,readWeight);
            opt.includeSkin=false;
        }
        if(int(fxidx)==shoulderSystem && node>=0)opt.shoulder=fireShoulders;
        if(node>=0 && !event)for(const auto& tip:I.staff)
            if(tip.socket==node)opt.staff=&tip;
        // The free Lightning sprite already has a 130-unit vertical offset
        // before the Collar transform. Retain the fitted TentLightning skin.
        opt.stormCollar=!desc.rawEmitters && node>=0 && currentForm=="Storm" && vfx.fxName(fxidx)=="i_collar";
        opt.lightCollar=node>=0 && currentForm=="Light" && vfx.fxName(fxidx)=="i_collar";
        if(dark && int(fxidx)==darkWings.system && node>=0)opt.darkWings=&darkWings;
        opt.onStage=(instance&0xe0000000u)==0x60000000u;
        if(node>=0){
            opt.anchor=transformPoint(world[node],{});
            if(detach){
                LocalPose initial;std::vector<Mat4f> atBirth;
                animator.sampleClipPose(animator.currentClip,animator.currentTime-age,initial);
                animator.buildWorld(initial,atBirth);opt.anchor=transformPoint(atBirth[node],{});
            }
        }
        // R46 detached event tails keep the pose sampled when their instance
        // was born; this replaces the old current-clip-at-age lookup, which
        // was invalid after a loop, fade or source-clip stop.
        if(fixedAnchor)opt.anchor=*fixedAnchor;
        if(int(fxidx)==shieldSystem){
            // Source shell radius is 10 x 6.9 client units. Use this same
            // radius for the globe, belt and screen highlights of every form.
            opt.shieldRadius=69.f*opt.unitScale;
            if(node<0&&!opt.onStage&&!event)
                opt.anchor=transformPoint(world.at(model.findNode("Spine2")),{});
        }
        if(usedPortrait && vfx.fxName(fxidx)=="r_avatar2")opt.unitScale=.48f*lastCast.unit;
        if(usedPortrait && (int(fxidx)==beam||int(fxidx)==cas)){
            opt.cast=&lastCast; opt.anchor=lastCast.origin; opt.castMeshes=int(fxidx)==cas;
            opt.unitScale=opt.castMeshes?lastCast.unit*lastCast.ringScale*.86f:lastCast.unit;
        }
        if(ancestry.size()==1)attachments.push_back({fxidx,node,opt.anchor,age,event});
        // The upper global joint carries the entire flight, including
        // hand contact. Both mounts still follow the physical end pieces
        // through the scale and roll of Final Spark.
        const bool movingOrb=orbTrack && opt.staff==&I.staff[0];
        if(opt.staff && !movingOrb)opt.anchor=transformPoint(world[opt.staff->tipNode],{});
        materialInstances.push_back({fxidx,age});
        CompiledVfx one;
        if (desc.statefulVfx && !opt.cast) {
            // Stateful path owns raw sprite/ground/mesh emitters; all other families stay on the
            // proven stateless compiler (beams, arbitrary trails, skin overlays, material records).
            slotRuntime.sampleAnchor(opt,age);
            if(opt.onStage)for(auto& cue:preview.cues)if(cue.fx==fxidx && !cue.path.empty()){
                opt.history=&cue.path;
                opt.floorScale=cue.floorScale;
                break;
            }
            VfxCompileOptions rest = opt;
            rest.excludeKindsMask = (1u << luxvfx::KIND_SPRITE) | (1u << luxvfx::KIND_GROUND) | (1u << luxvfx::KIND_MESH);
            one = luxvfx::compileSystem(vfx, fxidx, age, camera, rest, &motion, &probabilityPack, &probabilityShapePack, &trailKindPack);
            slotRuntime.advanceAndAppend(vfx, fxidx, age, opt.anchor, camera, opt, &motion, &probabilityPack, &probabilityShapePack, one);
        } else {
            one = luxvfx::compileSystem(vfx, fxidx, age, camera, opt, &motion, &probabilityPack, &probabilityShapePack, &trailKindPack);
        }
        const bool collar=!desc.rawEmitters && node>=0 && model.findNode("Collar")==node;
        for(auto& r:one.draws){
            if(collar && r.kind==luxvfx::KIND_SPRITE && r.emitterIndex>=0){
                auto name=vfx.emitterName(r.emitterIndex);
                // Only round Z_Flare / Z_Flash on the collar. Leave motes,
                // skin overlays, weapon glows and spell sprites untouched.
                r.collarGlow=name=="Top_FireGlow" || name=="Temp_GroundGlow3" || name=="Temp_GroundGlow4";
            }
            if(movingOrb && r.vertexCount){
                ++st.playOrbDraws; st.playOrbVertices+=int(r.vertexCount);
            }
            if(opt.cast&&r.kind==luxvfx::KIND_BEAM)++st.portraitBeams;
            if(opt.castMeshes&&r.kind==luxvfx::KIND_MESH)++st.portraitMeshes;
            if(emitterPalettesEnabled && r.emitterIndex>=0 && r.vertexCount){
                const auto& e=vfx.emitters[r.emitterIndex];
                const auto& style=emission.styles[r.emitterIndex];
                if(style.paletteRow>=0 && (e.wings!=1||emitterWingPalettesEnabled)){
                    r.paletteRow=style.paletteRow;
                    ++slotRuntime.stats.paletteDraws;
                }
            }
        }
        if(instance==reading::instance){
            st.wardDraws=int(one.draws.size());
            if(desc.lighting)st.wardTint=reading::tint(one,atlas,palettePack,emission)*(readWeight*std::clamp(desc.vfxGain,0.f,2.f));
        }
        addCompiled(compiled,std::move(one)); ++st.vfxSystems;
        // Children inherit particle-local age, not the time of the containing action.
        // Copy before descent because evaluating a child can reallocate pending.
        const auto limit=slotRuntime.pending.size();
        if(desc.childEffects)for(size_t j=firstChild;j<limit;++j){
            const auto child=slotRuntime.pending[j];
            const auto& link=emission.children[child.edge];
            if(std::find(ancestry.begin(),ancestry.end(),link.fx)!=ancestry.end()){
                ++slotRuntime.stats.cycleSkips;continue;
            }
            ++slotRuntime.stats.children;
            if(dot(link.socket,link.socket)>0)++slotRuntime.stats.childSockets;
            self(self,link.fx,-1,child.age,false,false,slotRuntime.childId(instance,child),child.position,nullptr);
        }
        slotRuntime.pending.resize(firstChild);
        ancestry.pop_back();
    };
    if(desc.vfxEnabled&&desc.vfxFx)for(uint32_t fxidx:*desc.vfxFx){
        if(readingNow&&vfx.fxName(fxidx).rfind("ward_",0)==0)continue;
        bool mounted=false;
        for(const auto& m:actions.mounts)if(m.profile==animator.profile&&m.fx==fxidx){
            if(readingNow && reading::descendant(model,int(m.node),stowed)){mounted=true;continue;}
            float clock=desc.mountTime>=0?desc.mountTime:desc.vfxTime;
            compile(compile,fxidx,int(m.node),clock,false,false,0x20000000u+m.mount,{},nullptr);
            mounted=true; ++st.mountInstances;
        }
        if(!mounted)compile(compile,fxidx,-1,desc.vfxTime,false,false,fxidx,{},nullptr);
    }
    if(readingNow && desc.wardOrb && desc.vfxEnabled){
        st.wardFx=vfx.findFx(vfx.findProfile("Light"),"ward_"+lowercaseAscii(currentForm));
        if(st.wardFx<0)throw std::runtime_error("no ward effect for "+currentForm);
        // Enter the sustained part of the effect. Summoning the pedestal at
        // age zero would replay its shockwave every time the form changes.
        compile(compile,uint32_t(st.wardFx),-1,desc.readingTime+3.25f,false,false,reading::instance,st.wardAnchor,nullptr);
    }
    for(auto& cue:preview.cues){
        compile(compile,cue.fx,-1,cue.age,false,false,0x60000000u+cue.fx,cue.origin,nullptr);
        ++st.spellSystems;
    }
    if(desc.eventInstances){
        // R46 live window path. Instances were synchronised from real animator
        // boundary signals above. Their ages are wall/effect seconds (default
        // mScalePlaySpeedWithAnimation=false), so tails and look-ahead survive
        // clip/wrap/speed changes. Bound effects sample the live joint; the two
        // mIsDetachable hideflash effects retain their birth anchor.
        if(desc.clientEvents&&!desc.useBindPose)for(auto& p:eventParticles){
            if(!p.alive)continue;
            if(selected(p.fx))continue;
            if(p.node<0)++st.unboundBones;
            const Vec3f* fixed=nullptr;
            if((p.flags&1)&&p.node>=0){
                if(!p.anchored){p.birthAnchor=transformPoint(world[p.node],{});p.anchored=true;}
                fixed=&p.birthAnchor;
            }
            compile(compile,p.fx,p.node,float(p.lastAge),true,false,p.instance,{},fixed);
            ++st.actionFx;++st.eventRendered;++eventRuntimeStats.instancesCompiled;
        }
        st.eventAlive=int(eventParticles.size());
        st.eventStartsTotal=int(eventRuntimeStats.starts);
        st.eventStopsTotal=int(eventRuntimeStats.endFrameStops+eventRuntimeStats.loopStops+eventRuntimeStats.clipStops+eventRuntimeStats.naturalEnds);
        st.eventVisibilityMask=eventVisibilityMask;
        st.eventHiddenBits=0;for(uint32_t p=0;p<model.h->primitiveCount;++p)if(hidden&(1u<<p))++st.eventHiddenBits;
    }else{
        // Deterministic seek/capture path, retained for the existing offline
        // screenshot/selftest contract. Real window playback uses R46 above.
        // Sample state as [start,end); omitted end stays until loop/stop.
        if(track)for(uint32_t i=0;i<track->count;i++){
            const auto& e=actions.events[track->first+i];
            if(!e.active(animator.currentTime,track->fps))continue;
            if(e.type==3){hidden|=e.hideMask;continue;}
            if(e.type==2){++st.activeSounds;continue;} // timed notification only
            if(e.fx<0){++st.missingFx;continue;}
            if(selected(e.fx))continue; // manual override
            if(e.node<0)++st.unboundBones;
            compile(compile,e.fx,e.node,float(std::max(0.,animator.currentTime-e.begin(track->fps))),
                    true,(e.flags&1)!=0,0x40000000u+track->first+i,{},nullptr);
            ++st.actionFx;
        }
        st.eventStartsTotal=int(eventRuntimeStats.starts);
        st.eventStopsTotal=int(eventRuntimeStats.endFrameStops+eventRuntimeStats.loopStops+eventRuntimeStats.clipStops+eventRuntimeStats.naturalEnds);
    }
    slotRuntime.endFrame();
    if(desc.emitted){
        desc.emitted->clear();
        for(const auto& d:compiled.draws)
            if(d.vertexCount || d.kind==luxvfx::KIND_MATERIAL || d.kind==luxvfx::KIND_SKIN)
                desc.emitted->push_back(uint32_t(d.emitterIndex));
    }
    st.childSystems=slotRuntime.stats.children;
    st.childSockets=slotRuntime.stats.childSockets;
    st.boundParticles=slotRuntime.stats.boundParticles;
    luxvfx::sortFarToNear(compiled,camera.pos);
    // The authored pass takes precedence. Preserve depth order within a pass.
    std::stable_sort(compiled.draws.begin(),compiled.draws.end(),[&](const auto& a,const auto& b){
        return emission.styles[a.emitterIndex].pass<emission.styles[b.emitterIndex].pass;
    });
    auto t1 = std::chrono::steady_clock::now();
    st.cpuCompileMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
    if(desc.inspectGeometry)*desc.inspectGeometry=compiled;
    st.vfxRecordsCompiled = int(compiled.draws.size());
    st.vfxSkinRecords = int(compiled.skin.size());
    st.slotVfxSystems = slotRuntime.stats.systems;
    st.slotVfxSlots = slotRuntime.stats.slots;
    st.slotVfxActiveSlots = slotRuntime.stats.activeSlots;
    st.slotVfxLiveParticles = slotRuntime.stats.liveParticles;
    st.slotVfxSpawned = slotRuntime.stats.spawned;
    st.slotVfxRestarts = slotRuntime.stats.restarts;

    // Original MatOverride records are real character-material animations, not particle quads.
    // Select the highest raw-order active record for every currently loaded submesh role.
    struct ActiveMaterial { const MaterialOverrideDesc* desc = nullptr; float amount = 0.0f; int order = -1000000; };
    std::vector<ActiveMaterial> activeMaterials(model.h->primitiveCount);
    if (desc.materialOverrides && materialPack.h && materialPack.records) for (const auto& instance : materialInstances) {
        if (instance.fx >= vfx.h->fxCount) continue;
        const VfxFx& sys = vfx.fx[instance.fx];
        for (uint32_t k = 0; k < materialPack.h->recordCount; ++k) {
            const MaterialOverrideDesc& rec = materialPack.records[k];
            if (rec.emitterIndex < sys.emitterStart || rec.emitterIndex >= sys.emitterStart + sys.emitterCount) continue;
            if (rec.destTile < 0 || rec.destTile >= int(atlas.tiles.size())) continue;
            const VfxEmitter& e = vfx.emitters[rec.emitterIndex];
            if (instance.age < e.delay) continue;
            if (e.until > e.delay && instance.age >= e.until) continue;
            const float local = instance.age - e.delay;
            float window = e.life > 0.0f ? e.life : 1.0f;
            if (e.until > e.delay) window = std::min(window, e.until - e.delay);
            float u = window > 1e-5f ? local / window : 1.0f;
            u = std::max(0.0f, std::min(1.0f, u));
            float amount = rec.directReplace ? 1.0f : u * u * (3.0f - 2.0f * u);
            for (uint32_t p = 0; p < model.h->primitiveCount; ++p) {
                if (!materialTargetMatches(materialPack.target(rec), model.primitiveName(p))) continue;
                ActiveMaterial& a = activeMaterials[p];
                if (!a.desc || rec.rawOrder >= a.order) { a.desc = &rec; a.amount = amount; a.order = rec.rawOrder; }
            }
        }
    }
    st.materialOverridePrimitives = 0;
    for (const auto& a : activeMaterials) if (a.desc) ++st.materialOverridePrimitives;

    // Project the actual posed/skinned character geometry after the final
    // camera framing. This gives the companion UI a tight character-following
    // silhouette instead of the 1360px transparent stage bounds.
    {
        float minX=1e9f,minY=1e9f,maxX=-1e9f,maxY=-1e9f;int count=0;
        for(uint32_t p=0;p<model.h->primitiveCount;++p){
            if(hidden&(1u<<p))continue;
            const auto& pr=model.primitives[p];
            for(uint32_t i=pr.vertexOffset;i<pr.vertexOffset+pr.vertexCount;++i){
                const auto& sv=model.skin[i];
                if(sv.weights[0]+sv.weights[1]+sv.weights[2]+sv.weights[3]<=1e-6f)continue;
                const Vec3f point=transformPoint(lastFrameVP,skinPoint(model,I.paletteScratch,i));
                if(!std::isfinite(point.x)||!std::isfinite(point.y))continue;
                const float x=(point.x+1.f)*.5f,y=(1.f-point.y)*.5f;
                if(x<-1.f||x>2.f||y<-1.f||y>2.f)continue;
                minX=std::min(minX,x);minY=std::min(minY,y);maxX=std::max(maxX,x);maxY=std::max(maxY,y);++count;
            }
        }
        if(count>0&&maxX>minX&&maxY>minY){
            st.characterBoundsValid=true;
            st.characterLeft=std::clamp(minX,0.f,1.f);st.characterTop=std::clamp(minY,0.f,1.f);
            st.characterRight=std::clamp(maxX,0.f,1.f);st.characterBottom=std::clamp(maxY,0.f,1.f);
        }
    }

    // Upload the palette from the same world transforms used above.
    if (!I.paletteScratch.empty()) {
        size_t n = std::min<size_t>(I.paletteScratch.size(), I.paletteCapacityFloats);
        std::memcpy(I.paletteMapped, I.paletteScratch.data(), n * sizeof(float));
    }
    bool dxrActive = desc.dxrEnabled && !dxrDispatchBlocked() && dxrFunctional && I.rtReadyForForm && I.list4 && I.dxrState && I.rtInstanceMapped;
    if (dxrActive) {
        skinPositionsForRt(model, I.paletteScratch, I.rtPositionsMapped);
        // Hidden disjoint strips become zero-area triangles for this BLAS rebuild.
        for(uint32_t i=0;i<model.h->primitiveCount;++i)if(hidden&(1u<<i)){
            const auto& p=model.primitives[i];
            std::fill_n(I.rtPositionsMapped+p.vertexOffset*3,p.vertexCount*3,0.f);
        }
        std::memset(I.rtInstanceMapped, 0, sizeof(D3D12_RAYTRACING_INSTANCE_DESC));
        I.rtInstanceMapped->Transform[0][0] = 1.0f; I.rtInstanceMapped->Transform[0][1] = 0.0f; I.rtInstanceMapped->Transform[0][2] = 0.0f; I.rtInstanceMapped->Transform[0][3] = 0.0f;
        I.rtInstanceMapped->Transform[1][0] = 0.0f; I.rtInstanceMapped->Transform[1][1] = 1.0f; I.rtInstanceMapped->Transform[1][2] = 0.0f; I.rtInstanceMapped->Transform[1][3] = 0.0f;
        I.rtInstanceMapped->Transform[2][0] = 0.0f; I.rtInstanceMapped->Transform[2][1] = 0.0f; I.rtInstanceMapped->Transform[2][2] = 1.0f; I.rtInstanceMapped->Transform[2][3] = 0.0f;
        I.rtInstanceMapped->InstanceMask = 0xFF;
        I.rtInstanceMapped->Flags = D3D12_RAYTRACING_INSTANCE_FLAG_TRIANGLE_CULL_DISABLE;
        I.rtInstanceMapped->AccelerationStructure = I.blas->GetGPUVirtualAddress();
    }
    ensureVfxCapacity(*this, I, compiled.vertices.size());
    if (!compiled.vertices.empty()) std::memcpy(I.vfxMapped, compiled.vertices.data(), compiled.vertices.size() * sizeof(VfxGpuVertex));

    FrameConstants fc{};
    std::memcpy(fc.viewProj, frameVP.m, sizeof(fc.viewProj));
    std::memcpy(fc.invViewProj, ivp.m, sizeof(fc.invViewProj));
    fc.cameraPos[0] = camera.pos.x; fc.cameraPos[1] = camera.pos.y; fc.cameraPos[2] = camera.pos.z; fc.cameraPos[3] = 1;
    fc.viewport[0] = float(cfg.width); fc.viewport[1] = float(cfg.height); fc.viewport[2] = 1.0f / cfg.width; fc.viewport[3] = 1.0f / cfg.height;
    const auto key=normalized(Vec3f{-0.38f,0.82f,0.46f});
    fc.lightDir[0]=key.x;fc.lightDir[1]=key.y;fc.lightDir[2]=key.z;fc.lightDir[3]=desc.lighting?1.f:0.f;
    fc.lightColor[0]=1.04f;fc.lightColor[1]=1.f;fc.lightColor[2]=.94f;fc.lightColor[3]=1.f;
    fc.params[0] = 0.08f; fc.params[1] = 50.0f; fc.params[2] = desc.exposure; fc.params[3] = dxrActive ? desc.dxrStrength : 0.0f;
    fc.params2[0] = desc.bloomThreshold; fc.params2[1] = desc.vfxSoftness; fc.params2[2] = desc.vfxGain; fc.params2[3] = desc.globalTime;
    if(dot(st.wardTint,st.wardTint)>0){
        auto& p=st.wardAnchor;auto& c=st.wardTint;
        fc.wardPos[0]=p.x;fc.wardPos[1]=p.y;fc.wardPos[2]=p.z;fc.wardPos[3]=1.f/(.46f*.46f);
        fc.wardTint[0]=c.x;fc.wardTint[1]=c.y;fc.wardTint[2]=c.z;
    }
    std::memcpy(I.frameMapped, &fc, sizeof(fc));

    check(I.alloc->Reset(), "alloc reset");
    check(I.list->Reset(I.alloc.Get(), nullptr), "list reset");
    ID3D12DescriptorHeap* heaps[] = {I.srvHeap.Get()};
    I.list->SetDescriptorHeaps(1, heaps);
    const UINT W = UINT(cfg.width), H = UINT(cfg.height), BW = std::max(1u, W / 2), BH = std::max(1u, H / 2);

    // Frame-start resource state restoration.
    if (I.hdrIsSrv) { auto b = barrierTransition(I.sceneHdr.Get(), D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_RENDER_TARGET); I.list->ResourceBarrier(1, &b); I.hdrIsSrv = false; }
    if (I.additiveIsSrv) { auto b = barrierTransition(I.additiveHdr.Get(), D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_RENDER_TARGET); I.list->ResourceBarrier(1, &b); I.additiveIsSrv = false; }
    if (I.depthIsSrv) { auto b = barrierTransition(I.depthTex.Get(), D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_DEPTH_WRITE); I.list->ResourceBarrier(1, &b); I.depthIsSrv = false; }
    if (I.ldrIsCopySource) { auto b = barrierTransition(I.ldrTex.Get(), D3D12_RESOURCE_STATE_COPY_SOURCE, D3D12_RESOURCE_STATE_RENDER_TARGET); I.list->ResourceBarrier(1, &b); I.ldrIsCopySource = false; }
    if (I.ldrIsSrv) { auto b = barrierTransition(I.ldrTex.Get(), D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_RENDER_TARGET); I.list->ResourceBarrier(1, &b); I.ldrIsSrv = false; }
    if (I.fxaaIsCopySource) { auto b = barrierTransition(I.fxaaOut.Get(), D3D12_RESOURCE_STATE_COPY_SOURCE, D3D12_RESOURCE_STATE_RENDER_TARGET); I.list->ResourceBarrier(1, &b); I.fxaaIsCopySource = false; }

    if (dxrActive) {
        D3D12_RAYTRACING_GEOMETRY_DESC geom{};
        geom.Type = D3D12_RAYTRACING_GEOMETRY_TYPE_TRIANGLES;
        geom.Flags = D3D12_RAYTRACING_GEOMETRY_FLAG_OPAQUE;
        geom.Triangles.IndexFormat = DXGI_FORMAT_R32_UINT;
        geom.Triangles.VertexFormat = DXGI_FORMAT_R32G32B32_FLOAT;
        geom.Triangles.IndexCount = model.h->indexCount;
        geom.Triangles.VertexCount = model.h->vertexCount;
        geom.Triangles.IndexBuffer = I.charIndexBuf->GetGPUVirtualAddress();
        geom.Triangles.VertexBuffer.StartAddress = I.rtPositionsUpload->GetGPUVirtualAddress();
        geom.Triangles.VertexBuffer.StrideInBytes = 12;
        D3D12_BUILD_RAYTRACING_ACCELERATION_STRUCTURE_INPUTS bi{};
        bi.Type = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_TYPE_BOTTOM_LEVEL;
        bi.Flags = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_BUILD_FLAG_PREFER_FAST_BUILD;
        bi.DescsLayout = D3D12_ELEMENTS_LAYOUT_ARRAY;
        bi.NumDescs = 1; bi.pGeometryDescs = &geom;
        D3D12_BUILD_RAYTRACING_ACCELERATION_STRUCTURE_DESC bd{};
        bd.Inputs = bi;
        bd.DestAccelerationStructureData = I.blas->GetGPUVirtualAddress();
        bd.ScratchAccelerationStructureData = I.blasScratch->GetGPUVirtualAddress();
        I.list4->BuildRaytracingAccelerationStructure(&bd, 0, nullptr);
        D3D12_RESOURCE_BARRIER uav{}; uav.Type = D3D12_RESOURCE_BARRIER_TYPE_UAV; uav.Flags = D3D12_RESOURCE_BARRIER_FLAG_NONE;
        I.list->ResourceBarrier(1, &uav);

        D3D12_BUILD_RAYTRACING_ACCELERATION_STRUCTURE_INPUTS ti{};
        ti.Type = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_TYPE_TOP_LEVEL;
        ti.Flags = D3D12_RAYTRACING_ACCELERATION_STRUCTURE_BUILD_FLAG_PREFER_FAST_BUILD;
        ti.DescsLayout = D3D12_ELEMENTS_LAYOUT_ARRAY;
        ti.NumDescs = 1; ti.InstanceDescs = I.rtInstanceBuf->GetGPUVirtualAddress();
        D3D12_BUILD_RAYTRACING_ACCELERATION_STRUCTURE_DESC td{};
        td.Inputs = ti;
        td.DestAccelerationStructureData = I.tlas->GetGPUVirtualAddress();
        td.ScratchAccelerationStructureData = I.tlasScratch->GetGPUVirtualAddress();
        I.list4->BuildRaytracingAccelerationStructure(&td, 0, nullptr);
        I.list->ResourceBarrier(1, &uav);

        if (I.rtOutIsSrv) {
            auto rb = barrierTransition(I.rtOut.Get(), D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_UNORDERED_ACCESS);
            I.list->ResourceBarrier(1, &rb); I.rtOutIsSrv = false;
        }
        I.list->SetComputeRootSignature(I.rsRt.Get());
        I.list4->SetPipelineState1(I.dxrState.Get());
        I.list->SetComputeRootConstantBufferView(0, I.frameCb->GetGPUVirtualAddress());
        I.list->SetComputeRootDescriptorTable(1, gpuHandle(I.srvHeap.Get(), SRV_RT_AS, I.srvInc));
        I.list->SetComputeRootDescriptorTable(2, gpuHandle(I.srvHeap.Get(), SRV_RT_IDX, I.srvInc));
        I.list->SetComputeRootDescriptorTable(3, gpuHandle(I.srvHeap.Get(), SRV_RT_POS, I.srvInc));
        I.list->SetComputeRootDescriptorTable(4, gpuHandle(I.srvHeap.Get(), UAV_RT_OUT, I.srvInc));
        D3D12_DISPATCH_RAYS_DESC rd{};
        D3D12_GPU_VIRTUAL_ADDRESS sbtBase = I.sbtBuf->GetGPUVirtualAddress();
        rd.RayGenerationShaderRecord.StartAddress = sbtBase; rd.RayGenerationShaderRecord.SizeInBytes = 64;
        rd.MissShaderTable.StartAddress = sbtBase + 64; rd.MissShaderTable.SizeInBytes = 128; rd.MissShaderTable.StrideInBytes = 64;
        rd.HitGroupTable.StartAddress = sbtBase + 192; rd.HitGroupTable.SizeInBytes = 128; rd.HitGroupTable.StrideInBytes = 64;
        rd.Width = DXR_W; rd.Height = DXR_H; rd.Depth = 1;
        I.list4->DispatchRays(&rd);
        I.list->ResourceBarrier(1, &uav);
        auto rs = barrierTransition(I.rtOut.Get(), D3D12_RESOURCE_STATE_UNORDERED_ACCESS, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
        I.list->ResourceBarrier(1, &rs); I.rtOutIsSrv = true;
        if (capture) {
            auto rbs = barrierTransition(I.rtOut.Get(), D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_COPY_SOURCE);
            I.list->ResourceBarrier(1, &rbs);
            D3D12_TEXTURE_COPY_LOCATION rsr{}; rsr.pResource = I.rtOut.Get(); rsr.Type = D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX; rsr.SubresourceIndex = 0;
            D3D12_TEXTURE_COPY_LOCATION dst{}; dst.pResource = I.rtReadback.Get(); dst.Type = D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT; dst.PlacedFootprint = I.rtFootprint;
            I.list->CopyTextureRegion(&dst, 0, 0, 0, &rsr, nullptr);
            auto rbs2 = barrierTransition(I.rtOut.Get(), D3D12_RESOURCE_STATE_COPY_SOURCE, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
            I.list->ResourceBarrier(1, &rbs2);
        }
        st.dxrDispatched = true; st.dxrWidth = int(DXR_W); st.dxrHeight = int(DXR_H);
    }

    float clear[4] = {0, 0, 0, 0};
    I.list->ClearRenderTargetView(I.rtvScene, clear, 0, nullptr);
    I.list->ClearRenderTargetView(I.rtvAdditive, clear, 0, nullptr);
    I.list->ClearDepthStencilView(I.dsvDepth, D3D12_CLEAR_FLAG_DEPTH, 1.0f, 0, 0, nullptr);
    I.list->OMSetRenderTargets(1, &I.rtvScene, FALSE, &I.dsvDepth);
    D3D12_VIEWPORT vp{0, 0, float(W), float(H), 0, 1}; D3D12_RECT sc{0, 0, LONG(W), LONG(H)};
    I.list->RSSetViewports(1, &vp); I.list->RSSetScissorRects(1, &sc);
    I.list->SetGraphicsRootSignature(I.rsChar.Get());
    I.list->SetPipelineState(I.psoChar.Get());
    I.list->SetGraphicsRootConstantBufferView(0, I.frameCb->GetGPUVirtualAddress());
    I.list->SetGraphicsRootDescriptorTable(1, gpuHandle(I.srvHeap.Get(), SRV_CHAR_TABLE, I.srvInc));
    I.list->SetGraphicsRootDescriptorTable(2, gpuHandle(I.srvHeap.Get(), dxrActive ? SRV_RT_OUT : SRV_BLANK, I.srvInc));
    I.list->SetGraphicsRootDescriptorTable(3, gpuHandle(I.srvHeap.Get(), I.charPbrTex ? SRV_CHAR_PBR : SRV_PBR_NEUTRAL, I.srvInc));
    D3D12_VERTEX_BUFFER_VIEW charVb[2] = {
        {I.charVertexBuf->GetGPUVirtualAddress(), UINT(model.h->vertexCount * sizeof(ModelVertex)), sizeof(ModelVertex)},
        {I.charSkinBuf->GetGPUVirtualAddress(), UINT(model.h->vertexCount * sizeof(ModelSkinVertex)), sizeof(ModelSkinVertex)}};
    D3D12_INDEX_BUFFER_VIEW charIb{I.charIndexBuf->GetGPUVirtualAddress(), UINT(model.h->indexCount * sizeof(uint32_t)), DXGI_FORMAT_R32_UINT};
    I.list->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
    if(st.bookTriangles){
        const auto& h=I.book.header;
        D3D12_VERTEX_BUFFER_VIEW vb[2]={
            {I.bookVertices->GetGPUVirtualAddress(),UINT(h.vertices*sizeof(ModelVertex)),sizeof(ModelVertex)},
            {I.bookSkin->GetGPUVirtualAddress(),UINT(h.vertices*sizeof(ModelSkinVertex)),sizeof(ModelSkinVertex)}};
        D3D12_INDEX_BUFFER_VIEW ib{I.bookIndices->GetGPUVirtualAddress(),h.indices*4,DXGI_FORMAT_R32_UINT};
        I.list->SetGraphicsRootDescriptorTable(1,gpuHandle(I.srvHeap.Get(),SRV_WARD_TABLE,I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(2,gpuHandle(I.srvHeap.Get(),SRV_BLANK,I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(3,gpuHandle(I.srvHeap.Get(),SRV_PBR_NEUTRAL,I.srvInc));
        I.list->IASetVertexBuffers(0,2,vb);
        I.list->IASetIndexBuffer(&ib);
        I.list->DrawIndexedInstanced(h.indices,1,0,0,0);
        I.list->SetGraphicsRootDescriptorTable(1,gpuHandle(I.srvHeap.Get(),SRV_CHAR_TABLE,I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(2,gpuHandle(I.srvHeap.Get(),dxrActive?SRV_RT_OUT:SRV_BLANK,I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(3,gpuHandle(I.srvHeap.Get(),I.charPbrTex?SRV_CHAR_PBR:SRV_PBR_NEUTRAL,I.srvInc));
    }
    I.list->IASetVertexBuffers(0, 2, charVb);
    I.list->IASetIndexBuffer(&charIb);
    // Light's staff stars have translucent points, but precede the body in
    // the SKN. Draw them over the opaque parts, so a clear point crossing
    // a leg sees the leg's color instead of writing depth over empty space.
    auto drawPart=[&](uint32_t p){
        if(hidden&(1u<<p)){++st.hiddenPrimitives;return;}
        const auto& pr=model.primitives[p];
        I.list->DrawIndexedInstanced(pr.indexCount,1,pr.indexOffset,0,0);
        ++st.characterDraws; st.characterIndices+=int(pr.indexCount);
    };
    uint32_t stars=UINT32_MAX;
    for(uint32_t p=0;p<model.h->primitiveCount;++p){
        if(currentForm=="Light" && model.primitiveName(p)=="Light_Staff_Ends")stars=p;
        else drawPart(p);
    }
    if(stars!=UINT32_MAX)drawPart(stars);

    // Real MatOverride material-animation pass: original diffuse -> TransitionDestTexture via raw
    // TransitionBlendTexture. Redraws the same original skinned submesh at the same depth; this
    // replaces the material result, not adds a sprite. Original texture alpha/coverage is retained.
    if (st.materialOverridePrimitives > 0) {
        I.list->SetGraphicsRootSignature(I.rsMat.Get());
        I.list->SetPipelineState(I.psoMatOverride.Get());
        I.list->SetGraphicsRootConstantBufferView(0, I.frameCb->GetGPUVirtualAddress());
        I.list->SetGraphicsRootDescriptorTable(1, gpuHandle(I.srvHeap.Get(), SRV_CHAR_TABLE, I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(4, gpuHandle(I.srvHeap.Get(), dxrActive ? SRV_RT_OUT : SRV_BLANK, I.srvInc));
        for (uint32_t p = 0; p < model.h->primitiveCount; ++p) {
            if (hidden & (1u << p)) continue;
            const ActiveMaterial& a = activeMaterials[p];
            if (!a.desc) continue;
            I.list->SetGraphicsRootDescriptorTable(2, gpuHandle(I.srvHeap.Get(), UINT(a.desc->destTile), I.srvInc));
            I.list->SetGraphicsRootDescriptorTable(3, gpuHandle(I.srvHeap.Get(), a.desc->blendTile >= 0 ? UINT(a.desc->blendTile) : SRV_BLANK, I.srvInc));
            float mc[4] = {a.amount, a.desc->rawStrength, a.desc->directReplace ? 1.0f : 0.0f, 0.0f};
            I.list->SetGraphicsRoot32BitConstants(5, 4, mc, 0);
            const auto& pr = model.primitives[p];
            I.list->DrawIndexedInstanced(pr.indexCount, 1, pr.indexOffset, 0, 0);
            ++st.materialOverrideDraws;
        }
    }

    // Skinned material overlays from original effect-data `kind: skin` entries.
    if (!compiled.skin.empty() && desc.isolateSurface<0) {
        I.list->SetGraphicsRootSignature(I.rsOverlay.Get());
        I.list->SetGraphicsRootConstantBufferView(0, I.frameCb->GetGPUVirtualAddress());
        I.list->SetGraphicsRootDescriptorTable(3, gpuHandle(I.srvHeap.Get(), SRV_PALETTE, I.srvInc));
        I.list->IASetVertexBuffers(0, 2, charVb); I.list->IASetIndexBuffer(&charIb);
        D3D12_CPU_DESCRIPTOR_HANDLE overlayTarget = I.rtvScene;
        float noGhostOffset[4] = {0,0,0,0};
        I.list->SetGraphicsRoot32BitConstants(5, 4, noGhostOffset, 0);
        bool anyGhost=false;
        for (const auto& sr : compiled.skin) {
            if (sr.texture < 0) continue;
            if(desc.isolateSkinEmitter>=0 && sr.emitterIndex!=desc.isolateSkinEmitter)continue;
            const auto& style=emission.styles[sr.emitterIndex];
            const bool fresnel=(style.flags&EmitterStyle::Reflection)!=0 && desc.lighting;
            float c[21] = {sr.color[0], sr.color[1], sr.color[2], sr.color[3],
                           sr.uvScale[0], sr.uvScale[1], sr.uvOffset[0], sr.uvOffset[1],
                           sr.maskScale[0], sr.maskScale[1], sr.maskOffset[0], sr.maskOffset[1],
                           fresnel?1.f:0.f,style.fresnel,style.bias,style.scale,
                           style.tint[0],style.tint[1],style.tint[2],style.tint[3],float(sr.light)};
            I.list->SetGraphicsRootDescriptorTable(1, gpuHandle(I.srvHeap.Get(), UINT(sr.texture), I.srvInc));
            I.list->SetGraphicsRootDescriptorTable(2, gpuHandle(I.srvHeap.Get(), sr.mask >= 0 ? UINT(sr.mask) : SRV_BLANK, I.srvInc));
            I.list->SetGraphicsRoot32BitConstants(4, 21, c, 0);
            // Dancer_L/R and their inner/edge layers are the two original
            // client ghost avatars: shift the skinned vertices by their raw
            // source location before projection. All other skin records
            // retain the original zero-offset overlay behaviour.
            float ghostOffset[4] = {0,0,0,0};
            if(sr.ghost){
                // R38: authored location is in Lux's local frame, negative Z
                // behind her. Rotate both lateral offsets with her actual
                // facing. They share the depth buffer, so the opaque body
                // occludes the portions behind it instead of painting over it.
                const Vec3f o=transformPoint(rotationEulerDeg(0,desc.facingYaw,0),Vec3f{sr.ghostOffset[0],sr.ghostOffset[1],sr.ghostOffset[2]});
                ghostOffset[0]=o.x;ghostOffset[1]=o.y;ghostOffset[2]=o.z;
                if(!st.danceGhostOffsetRecorded){st.danceGhostOffsetRecorded=true;st.danceGhostLocalZ=sr.ghostOffset[2];st.danceGhostWorldZ=o.z;}
            }
            I.list->SetGraphicsRoot32BitConstants(5, 4, ghostOffset, 0);
            int overlaySlot = blendSlot(sr.blend);
            D3D12_CPU_DESCRIPTOR_HANDLE target = overlaySlot == 2 ? I.rtvAdditive : I.rtvScene;
            if (target.ptr != overlayTarget.ptr) {
                I.list->OMSetRenderTargets(1, &target, FALSE, &I.dsvDepth);
                overlayTarget = target;
            }
            I.list->SetPipelineState(I.psoOverlay[overlaySlot].Get());
            bool targetMatched = false;
            for (uint32_t p = 0; p < model.h->primitiveCount; ++p) {
                if (!targetMatchesPrimitive(vfx, sr.targetStart, sr.targetCount, model, p)) continue;
                targetMatched = true;
                const auto& pr = model.primitives[p];
                if(hidden&(1u<<p))continue;
                I.list->DrawIndexedInstanced(pr.indexCount, 1, pr.indexOffset, 0, 0);
                ++st.overlayDraws; if(fresnel)++st.rimDraws;
                if(sr.ghost){anyGhost=true;++st.danceGhostDraws;if(sr.ghostOffset[0]>0)++st.danceGhostLeftDraws;else if(sr.ghostOffset[0]<0)++st.danceGhostRightDraws;}
            }
            if (targetMatched) ++st.overlayTargetMatchedRecords; else ++st.overlayTargetMisses;
        }
        if(anyGhost)++st.danceGhostFrames;
    }

    // Depth now becomes an SRV. VFX use manual depth comparison + soft fade in PS,
    // retaining a shared 3D camera while avoiding simultaneous DSV/SRV access.
    {
        auto b = barrierTransition(I.depthTex.Get(), D3D12_RESOURCE_STATE_DEPTH_WRITE, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
        I.list->ResourceBarrier(1, &b); I.depthIsSrv = true;
        I.list->OMSetRenderTargets(1, &I.rtvScene, FALSE, nullptr);
    }
    if (!compiled.draws.empty()) {
        I.list->SetGraphicsRootSignature(I.rsVfx.Get());
        I.list->SetGraphicsRootConstantBufferView(0, I.frameCb->GetGPUVirtualAddress());
        I.list->SetGraphicsRootDescriptorTable(3, gpuHandle(I.srvHeap.Get(), SRV_DEPTH, I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(5, gpuHandle(I.srvHeap.Get(), SRV_SPRITE_PALETTE, I.srvInc));
        I.list->RSSetViewports(1, &vp); I.list->RSSetScissorRects(1, &sc);
        I.list->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        int lastSlot = -1;
        D3D12_CPU_DESCRIPTOR_HANDLE vfxTarget = I.rtvScene;
        for (const auto& r : compiled.draws) {
            if (r.kind == luxvfx::KIND_SKIN || r.vertexCount == 0 || r.texture < 0) continue;
            if(desc.particleKind>=0 && desc.particleKind!=r.kind)continue;
            const auto& surface=r.surface;
            if(desc.isolateSurface>=0 && surface.kind!=desc.isolateSurface)continue;
            const bool refract=surface.kind==SpellSurface::Heat || surface.kind==SpellSurface::Lens ||
                               surface.kind==SpellSurface::Impact || surface.kind==SpellSurface::FrontHeat;
            int slot=refract?3:blendSlot(r.blend);
            D3D12_CPU_DESCRIPTOR_HANDLE target=slot>=2?I.rtvAdditive:I.rtvScene;
            if (target.ptr != vfxTarget.ptr) {
                I.list->OMSetRenderTargets(1, &target, FALSE, nullptr);
                vfxTarget = target;
            }
            if (slot != lastSlot) { I.list->SetPipelineState(I.psoVfx[slot].Get()); lastSlot = slot; }
            UINT texIndex = UINT(r.texture);
            I.list->SetGraphicsRootDescriptorTable(1, gpuHandle(I.srvHeap.Get(), texIndex, I.srvInc));
            I.list->SetGraphicsRootDescriptorTable(2, gpuHandle(I.srvHeap.Get(), r.mask >= 0 ? UINT(r.mask) : SRV_BLANK, I.srvInc));
            const auto& style=emission.styles[r.emitterIndex];
            // A 10 cm intersection fade swallows the wing surface. Keep
            // depth rejection, but limit the fade to the local separation.
            bool darkSurface=dark && r.sourceFx==darkWings.system &&
                (r.kind==luxvfx::KIND_MESH||r.kind==luxvfx::KIND_TRAIL);
            float softness=darkSurface?std::min(desc.vfxSoftness,.022f):desc.vfxSoftness;
            const auto& q=surface;
            float vfxConst[32]={softness,desc.vfxGain,r.paletteRow,r.paletteRow>=0?1.f:0.f,
                style.channels[0],style.channels[1],style.channels[2],style.channels[3],
                q.center.x,q.center.y,q.center.z,q.radius,
                q.x.x,q.x.y,q.x.z,float(q.kind),
                q.y.x,q.y.y,q.y.z,r.collarGlow?1.f:0.f, q.z.x,q.z.y,q.z.z,0};
            if(q.radius>0){
                const auto* v=compiled.vertices.data()+r.firstVertex;
                for(int i=0;i<2;++i){
                    vfxConst[24+i]=v[0].uv[i]; vfxConst[26+i]=v[i+1].uv[i]-v[0].uv[i];
                    vfxConst[28+i]=v[0].maskUv[i]; vfxConst[30+i]=v[i+1].maskUv[i]-v[0].maskUv[i];
                }
            }
            I.list->SetGraphicsRoot32BitConstants(4,32,vfxConst,0);
            D3D12_VERTEX_BUFFER_VIEW vb{I.vfxVb->GetGPUVirtualAddress() + uint64_t(r.firstVertex) * sizeof(VfxGpuVertex),
                                        r.vertexCount * UINT(sizeof(VfxGpuVertex)), UINT(sizeof(VfxGpuVertex))};
            I.list->IASetVertexBuffers(0, 1, &vb);
            I.list->DrawInstanced(r.vertexCount, 1, 0, 0);
            ++st.vfxDraws; st.vfxVertices += int(r.vertexCount);
        }
    }

    // HDR scene is consumed by bloom/tonemap post.
    if (capture && wantHdrReadback) {
        auto b = barrierTransition(I.sceneHdr.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_COPY_SOURCE);
        I.list->ResourceBarrier(1, &b);
        D3D12_TEXTURE_COPY_LOCATION src{}; src.pResource = I.sceneHdr.Get(); src.Type = D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX; src.SubresourceIndex = 0;
        D3D12_TEXTURE_COPY_LOCATION dst{}; dst.pResource = I.hdrReadback.Get(); dst.Type = D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT; dst.PlacedFootprint = I.hdrFootprint;
        I.list->CopyTextureRegion(&dst, 0, 0, 0, &src, nullptr);
        auto b2 = barrierTransition(I.sceneHdr.Get(), D3D12_RESOURCE_STATE_COPY_SOURCE, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
        I.list->ResourceBarrier(1, &b2);
        auto ab = barrierTransition(I.additiveHdr.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_COPY_SOURCE);
        I.list->ResourceBarrier(1, &ab);
        D3D12_TEXTURE_COPY_LOCATION asrc{}; asrc.pResource = I.additiveHdr.Get(); asrc.Type = D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX; asrc.SubresourceIndex = 0;
        D3D12_TEXTURE_COPY_LOCATION adst{}; adst.pResource = I.additiveHdrReadback.Get(); adst.Type = D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT; adst.PlacedFootprint = I.hdrFootprint;
        I.list->CopyTextureRegion(&adst, 0, 0, 0, &asrc, nullptr);
        auto ab2 = barrierTransition(I.additiveHdr.Get(), D3D12_RESOURCE_STATE_COPY_SOURCE, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
        I.list->ResourceBarrier(1, &ab2);
        I.additiveIsSrv = true;
    } else {
        auto b = barrierTransition(I.sceneHdr.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
        I.list->ResourceBarrier(1, &b);
        auto ab = barrierTransition(I.additiveHdr.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);
        I.list->ResourceBarrier(1, &ab);
        I.additiveIsSrv = true;
    }
    I.hdrIsSrv = true;

    auto ensureRenderTarget = [&](ID3D12Resource* res, bool& isSrv) {
        if (isSrv) {
            auto bar = barrierTransition(res, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE, D3D12_RESOURCE_STATE_RENDER_TARGET);
            I.list->ResourceBarrier(1, &bar); isSrv = false;
        }
    };
    auto fullscreen = [&](ID3D12PipelineState* pso, const D3D12_CPU_DESCRIPTOR_HANDLE& rtv, UINT w, UINT h,
                          const float c[8], UINT srv0, UINT srv1, UINT srv2) {
        I.list->OMSetRenderTargets(1, &rtv, FALSE, nullptr);
        D3D12_VIEWPORT v{0, 0, float(w), float(h), 0, 1}; D3D12_RECT s{0, 0, LONG(w), LONG(h)};
        I.list->RSSetViewports(1, &v); I.list->RSSetScissorRects(1, &s);
        I.list->SetGraphicsRootSignature(I.rsPost.Get());
        I.list->SetPipelineState(pso);
        I.list->SetGraphicsRootConstantBufferView(0, I.frameCb->GetGPUVirtualAddress());
        I.list->SetGraphicsRootDescriptorTable(1, gpuHandle(I.srvHeap.Get(), srv0, I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(2, gpuHandle(I.srvHeap.Get(), srv1, I.srvInc));
        I.list->SetGraphicsRootDescriptorTable(3, gpuHandle(I.srvHeap.Get(), srv2, I.srvInc));
        I.list->SetGraphicsRoot32BitConstants(4, 8, c, 0);
        I.list->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        I.list->DrawInstanced(3, 1, 0, 0);
    };
    // Bright pass
    ensureRenderTarget(I.brightTex.Get(), I.brightIsSrv);
    float cb[8] = {0, 1.0f / W, 1.0f / H, desc.bloomThreshold, desc.exposure, desc.bloomStrength, 0, 0};
    fullscreen(I.psoPostBloom.Get(), I.rtvBright, BW, BH, cb, SRV_SCENE_HDR, SRV_ADDITIVE_HDR, SRV_BLANK);
    { auto b = barrierTransition(I.brightTex.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE); I.list->ResourceBarrier(1, &b); I.brightIsSrv = true; }
    // Separable Gaussian blur, two ping-pong iterations.
    for (int it = 0; it < 2; ++it) {
        UINT src = (it == 0) ? SRV_BRIGHT : SRV_BLUR_B;
        ensureRenderTarget(I.blurA.Get(), I.blurAIsSrv);
        float ch[8] = {1, 1.0f / BW, 1.0f / BH, 0, 0, 0, 0, 0};
        fullscreen(I.psoPostBloom.Get(), I.rtvBlurA, BW, BH, ch, src, SRV_BLANK, SRV_BLANK);
        { auto b = barrierTransition(I.blurA.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE); I.list->ResourceBarrier(1, &b); I.blurAIsSrv = true; }
        ensureRenderTarget(I.blurB.Get(), I.blurBIsSrv);
        float cv[8] = {2, 1.0f / BW, 1.0f / BH, 0, 0, 0, 0, 0};
        fullscreen(I.psoPostBloom.Get(), I.rtvBlurB, BW, BH, cv, SRV_BLUR_A, SRV_BLANK, SRV_BLANK);
        { auto b = barrierTransition(I.blurB.Get(), D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE); I.list->ResourceBarrier(1, &b); I.blurBIsSrv = true; }
    }
    // Tone-map to the internal RGBA8 resolve texture, then a dedicated FXAA
    // pass writes either the window's premultiplied BGRA flip buffer or the
    // offscreen RGBA antialiased target. Both paths share the same AA shader.
    float cc[8] = {3, 1.0f / W, 1.0f / H, desc.bloomThreshold, desc.exposure, desc.bloomStrength, 0, 0};
    fullscreen(I.psoPostComposite.Get(),I.rtvLdr,W,H,cc,SRV_SCENE_HDR,SRV_BLUR_B,SRV_ADDITIVE_HDR);
    { auto b=barrierTransition(I.ldrTex.Get(),D3D12_RESOURCE_STATE_RENDER_TARGET,D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE);I.list->ResourceBarrier(1,&b);I.ldrIsSrv=true; }
    auto* target=desc.backBuffer?desc.backBuffer:I.fxaaOut.Get();
    auto rtv=desc.backBuffer?cpuHandle(I.rtvHeap.Get(),6,I.rtvInc):cpuHandle(I.rtvHeap.Get(),7,I.rtvInc);
    if(desc.backBuffer){
        auto d=target->GetDesc();
        if(capture||d.Width!=W||d.Height!=H||d.Format!=DXGI_FORMAT_B8G8R8A8_UNORM)
            throw std::runtime_error("invalid DirectComposition output");
        I.device->CreateRenderTargetView(target,nullptr,rtv);
        auto b=barrierTransition(target,D3D12_RESOURCE_STATE_PRESENT,D3D12_RESOURCE_STATE_RENDER_TARGET);
        I.list->ResourceBarrier(1,&b);
    }
    float aa[8] = {4, 1.0f / W, 1.0f / H, desc.antialias?0.f:1.f, 0, 0, 0, 0};
    fullscreen(desc.backBuffer?I.psoPostWindow.Get():I.psoPostComposite.Get(),rtv,W,H,aa,SRV_LDR,SRV_BLANK,SRV_BLANK);
    I.snapshotReady=desc.backBuffer&&desc.snapshot;
    if(capture||I.snapshotReady){
        auto b=barrierTransition(target,D3D12_RESOURCE_STATE_RENDER_TARGET,D3D12_RESOURCE_STATE_COPY_SOURCE);
        I.list->ResourceBarrier(1,&b);
        D3D12_TEXTURE_COPY_LOCATION src{}; src.pResource=target; src.Type=D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
        D3D12_TEXTURE_COPY_LOCATION dst{}; dst.pResource=I.ldrReadback.Get(); dst.Type=D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
        dst.PlacedFootprint=I.ldrFootprint;
        if(desc.backBuffer)dst.PlacedFootprint.Footprint.Format=DXGI_FORMAT_B8G8R8A8_UNORM;
        I.list->CopyTextureRegion(&dst,0,0,0,&src,nullptr);
        I.fxaaIsCopySource=!desc.backBuffer;
    }
    if(desc.backBuffer){
        auto b=barrierTransition(target,I.snapshotReady?D3D12_RESOURCE_STATE_COPY_SOURCE:D3D12_RESOURCE_STATE_RENDER_TARGET,
                                D3D12_RESOURCE_STATE_PRESENT);
        I.list->ResourceBarrier(1,&b);
    }
    check(I.list->Close(), "close frame list");
    ID3D12CommandList* lists[] = {I.list.Get()};
    I.queue->ExecuteCommandLists(1, lists);
    waitIdle();
    if (dxrActive)check(I.device->GetDeviceRemovedReason(),"DXR frame completion");
    ++frameCounter;
    lastStats = st;

    if (capture) {
        capture->width = int(W); capture->height = int(H);
        capture->ldrRgba.resize(size_t(W) * H * 4);
        uint8_t* ldr = nullptr;
        check(I.ldrReadback->Map(0, nullptr, (void**)&ldr), "map LDR readback");
        UINT rp = I.ldrFootprint.Footprint.RowPitch;
        for (UINT y = 0; y < H; ++y) std::memcpy(capture->ldrRgba.data() + size_t(y) * W * 4, ldr + size_t(y) * rp, size_t(W) * 4);
        I.ldrReadback->Unmap(0, nullptr);
        capture->litPixels = 0; capture->semiTransparent = 0; capture->opaquePixels = 0; capture->maxLdr[0] = capture->maxLdr[1] = capture->maxLdr[2] = capture->maxLdr[3] = 0;
        double lumSum = 0.0; float maxRgb = 0.0f;
        for (UINT y = 0; y < H; ++y) for (UINT x = 0; x < W; ++x) {
            const uint8_t* p = &capture->ldrRgba[(size_t(y) * W + x) * 4];
            if (p[0] + p[1] + p[2] > 15) ++capture->litPixels;
            if (p[3] > 0 && p[3] < 255) ++capture->semiTransparent;
            if (p[3] == 255) ++capture->opaquePixels;
            for (int k = 0; k < 4; ++k) capture->maxLdr[k] = std::max<uint32_t>(capture->maxLdr[k], p[k]);
            lumSum += 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
            maxRgb = std::max(maxRgb, float(std::max(p[0], std::max(p[1], p[2]))));
        }
        capture->maxLdrRgb = maxRgb;
        capture->meanLuminance = lumSum / double(W * H * 255.0);
        {
            const uint8_t* cp = &capture->ldrRgba[(size_t(H / 2) * W + W / 2) * 4];
            for (int k = 0; k < 4; ++k) capture->centerRgba[k] = cp[k];
        }
        capture->hdrRgba.clear(); capture->additiveHdrRgba.clear();
        capture->maxHdrRgb = 0; capture->maxHdrR = 0; capture->hdrAboveOnePixels = 0; capture->maxAdditiveHdrRgb = 0;
        for (int k = 0; k < 4; ++k) capture->centerHdr[k] = 0;
        if (wantHdrReadback) {
            uint8_t* hr = nullptr;
            check(I.hdrReadback->Map(0, nullptr, (void**)&hr), "map HDR readback");
            UINT hrp = I.hdrFootprint.Footprint.RowPitch;
            capture->hdrRgba.resize(size_t(W) * H * 4);
            for (UINT y = 0; y < H; ++y) {
                const uint16_t* row = reinterpret_cast<const uint16_t*>(hr + size_t(y) * hrp);
                for (UINT x = 0; x < W; ++x) for (int k = 0; k < 4; ++k) {
                    float f = halfToFloat(row[x * 4 + k]);
                    if (!std::isfinite(f)) f = 0;
                    capture->hdrRgba[(size_t(y) * W + x) * 4 + k] = f;
                }
            }
            I.hdrReadback->Unmap(0, nullptr);
            uint8_t* ar = nullptr;
            check(I.additiveHdrReadback->Map(0, nullptr, (void**)&ar), "map additive HDR readback");
            capture->additiveHdrRgba.resize(size_t(W) * H * 4);
            for (UINT y = 0; y < H; ++y) {
                const uint16_t* row = reinterpret_cast<const uint16_t*>(ar + size_t(y) * hrp);
                for (UINT x = 0; x < W; ++x) for (int k = 0; k < 4; ++k) {
                    float f = halfToFloat(row[x * 4 + k]);
                    if (!std::isfinite(f)) f = 0;
                    capture->additiveHdrRgba[(size_t(y) * W + x) * 4 + k] = f;
                }
            }
            I.additiveHdrReadback->Unmap(0, nullptr);
            for (size_t i = 0; i < capture->hdrRgba.size(); i += 4) {
                float mr = std::max(capture->hdrRgba[i], std::max(capture->hdrRgba[i + 1], capture->hdrRgba[i + 2]));
                float addMr = std::max(capture->additiveHdrRgba[i], std::max(capture->additiveHdrRgba[i + 1], capture->additiveHdrRgba[i + 2]));
                float combined = std::max(mr, addMr);
                capture->maxHdrRgb = std::max(capture->maxHdrRgb, combined);
                capture->maxAdditiveHdrRgb = std::max(capture->maxAdditiveHdrRgb, addMr);
                capture->maxHdrR = std::max(capture->maxHdrR, std::max(capture->hdrRgba[i], capture->additiveHdrRgba[i]));
                if (combined > 1.0f) ++capture->hdrAboveOnePixels;
            }
            size_t ci = (size_t(H / 2) * W + W / 2) * 4;
            for (int k = 0; k < 4; ++k) capture->centerHdr[k] = capture->hdrRgba[ci + k];
        }
        capture->dxrSamples = 0; capture->dxrMin = 1.0f; capture->dxrMax = 0.0f; capture->dxrMean = 1.0f; capture->dxrOccludedPixels = 0;
        if (st.dxrDispatched && I.rtReadback) {
            uint8_t* rr = nullptr;
            if (SUCCEEDED(I.rtReadback->Map(0, nullptr, (void**)&rr))) {
                double sum = 0.0; float mn = 1e9f, mx = -1e9f; int n = 0, occ = 0;
                UINT rp = I.rtFootprint.Footprint.RowPitch;
                capture->dxrValues.resize(size_t(DXR_W) * DXR_H);
                for (UINT y = 0; y < DXR_H; ++y) {
                    const float* row = reinterpret_cast<const float*>(rr + size_t(y) * rp);
                    for (UINT x = 0; x < DXR_W; ++x) {
                        float v = row[x]; if (!std::isfinite(v)) v = 1.0f;
                        capture->dxrValues[size_t(y) * DXR_W + x] = v;
                        mn = std::min(mn, v); mx = std::max(mx, v); sum += v; ++n;
                        if (v < 0.999f) ++occ;
                    }
                }
                I.rtReadback->Unmap(0, nullptr);
                capture->dxrSamples = n; capture->dxrMin = mn; capture->dxrMax = mx; capture->dxrMean = n ? float(sum / n) : 1.0f; capture->dxrOccludedPixels = occ;
            }
        }
    }
}

void NativeEngine::readWindowSnapshot(CapturedFrame& frame) {
    auto& I=*impl;
    if(!I.snapshotReady)throw std::runtime_error("no composition frame to save");
    waitIdle();
    frame.width=cfg.width; frame.height=cfg.height;
    frame.ldrRgba.resize(size_t(frame.width)*frame.height*4);
    uint8_t* bytes=nullptr;
    check(I.ldrReadback->Map(0,nullptr,(void**)&bytes),"map window snapshot");
    for(int y=0;y<frame.height;++y){
        const auto* src=bytes+size_t(y)*I.ldrFootprint.Footprint.RowPitch;
        auto* row=frame.ldrRgba.data()+size_t(y)*frame.width*4;
        for(int x=0;x<frame.width;++x,src+=4,row+=4){
            row[0]=src[2];row[1]=src[1];row[2]=src[0];row[3]=src[3];
        }
    }
    D3D12_RANGE written{0,0};
    I.ldrReadback->Unmap(0,&written);
}
