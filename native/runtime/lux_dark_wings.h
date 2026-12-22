#pragma once
#include "lux_assets.h"
#include "lux_math.h"

// Dark's outer feathers are weighted to Spine3. The smaller, asymmetric
// inner fan is weighted to Collar. The shared mount only tells us when to
// draw the system, not where either set of feather edges is after posing.
struct DarkWings {
    struct Section { Vec3f center, across, normal; };
    struct Guide {
        uint32_t landmarks[6]{};
        Vec3f base,mid,tip,span;
        float width=0,side=1;
        // Fit through the feather center at its root, widest row and point.
        // Beyond the tip keep the last tangent, including in a turned pose.
        Section at(float t) const {
            float u=std::clamp(t,0.f,1.f);
            auto bend=mid-(base+tip)*.5f;
            auto tangent=tip-base+bend*(4.f-8.f*u);
            auto center=base+(tip-base)*u+bend*(4.f*u*(1.f-u))+tangent*(t-u);
            auto normal=normalized(cross(span,tangent))*side;
            return {center,normalized(cross(tangent,normal))*side,normal};
        }
        template<class Skin> void pose(Skin skin){
            auto edge=[&](int j){return skin(landmarks[j]);};
            base=(edge(0)+edge(1))*.5f;
            mid=(edge(2)+edge(3))*.5f;
            tip=(edge(4)+edge(5))*.5f;
            span=edge(3)-edge(2);
            width=length(span);
        }
    };
    Guide outer[2],inner[2];
    int system=-1;
    // Original sheet sections, normalized to the authored maximum span.
    // Keep the source vertex order, UVs, painted alpha and curved profile.
    struct Point {float t,x,z;};
    std::vector<Point> sheet[2];

    void bind(const ModelPack& model,const VfxPack& vfx,int profile){
        system=vfx.findFx(profile,"i_wings");
        if(system<0)throw std::runtime_error("missing Dark collar system");
        // Rest positions are in the native, X-mirrored model. Resolve them
        // once on load so vertex reordering does not retarget the effect.
        auto resolve=[&](Guide& guide,const char* bone,const Vec3f (&points)[6]){
            const int node=model.findNode(bone);
            if(node<0)throw std::runtime_error("missing Dark wing joint");
            for(int i=0;i<6;++i){
                float best=.0015f;
                uint32_t index=UINT32_MAX;
                for(uint32_t j=0;j<model.h->vertexCount;++j){
                    const auto& skin=model.skin[j];
                    if(skin.joints[0]!=model.nodes[node].jointIndex||skin.weights[0]<.99f)continue;
                    const float* p=model.vertices[j].p;
                    float d=length(Vec3f{p[0],p[1],p[2]}-points[i]);
                    if(d<best){best=d;index=j;}
                }
                if(index==UINT32_MAX)throw std::runtime_error("Dark wing landmark missing");
                guide.landmarks[i]=index;
            }
        };
        for(int i=0;i<2;++i){
            float s=i?1.f:-1.f;
            outer[i].side=inner[i].side=s;
            resolve(outer[i],"Spine3",{{s*.147f,1.540f,-.118f},{s*.142f,1.483f,-.104f},
                {s*.207f,1.610f,-.174f},{s*.242f,1.533f,-.176f},
                {s*.283f,1.727f,-.285f},{s*.285f,1.691f,-.273f}});
        }
        resolve(inner[0],"Collar",{{-.077f,1.537f,-.080f},{-.101f,1.532f,-.051f},
            {-.084f,1.570f,-.129f},{-.151f,1.566f,-.062f},
            {-.100f,1.639f,-.143f},{-.160f,1.628f,-.121f}});
        resolve(inner[1],"Collar",{{.099f,1.522f,-.071f},{.161f,1.535f,-.029f},
            {.100f,1.597f,-.154f},{.171f,1.615f,-.061f},
            {.125f,1.763f,-.150f},{.200f,1.750f,-.091f}});
        const auto& fx=vfx.fx[system];
        for(auto& v:sheet)v.clear();
        for(uint32_t k=0;k<fx.emitterCount;++k){
            const auto& e=vfx.emitters[fx.emitterStart+k];
            if(e.wings!=1||e.model<0||uint32_t(e.model)>=vfx.h->meshCount)continue;
            const auto& mesh=vfx.meshes[e.model];
            const auto* verts=vfx.meshVertices+mesh.vertexStart;
            auto& table=sheet[e.location[0]>0?1:0];
            table.resize(mesh.vertexCount);
            auto point=[&](uint32_t j){
                auto p=verts[j].p;
                return Vec3f{p[0]*e.size[0],p[1]*e.size[1],p[2]*e.size[2]};
            };
            float peak=0;
            for(uint32_t j=0;j<mesh.vertexCount;++j){
                uint32_t first=j,last=j,middle=j;
                for(uint32_t q=0;q<mesh.vertexCount;++q){
                    if(std::abs(verts[q].uv[1]-verts[j].uv[1])>.0001f)continue;
                    float u=verts[q].uv[0];
                    if(u<verts[first].uv[0])first=q;
                    if(u>verts[last].uv[0])last=q;
                    if(std::abs(u-.5f)<std::abs(verts[middle].uv[0]-.5f))middle=q;
                }
                auto across=point(last)-point(first);
                peak=std::max(peak,length(across));
                auto delta=point(j)-point(middle);
                float x=dot(delta,normalized(across));
                table[j]={1-verts[j].uv[1],x,dot(delta,normalized(cross(across,{1,0,0})))};
            }
            if(peak<1e-5f)throw std::runtime_error("invalid Dark wing mesh");
            for(auto& p:table){p.x/=peak;p.z/=peak;}
        }
        if(sheet[0].empty()||sheet[1].empty())throw std::runtime_error("missing Dark wing sheets");
    }
    template<class Skin> void pose(Skin skin){
        for(auto& g:outer)g.pose(skin);
        for(auto& g:inner)g.pose(skin);
    }
    // The two pairs of dust and spark emitters drift along opposite X axes
    // in the source. Fit their travel and diameter to the feather's arc.
    void drift(const VfxEmitter& e,float age,float unit,Vec3f& center,Vec3f pivot,
               float& w,float& h) const {
        if(std::abs(e.velocity[0])<1e-4f||e.life<=0)return;
        const auto& g=outer[e.velocity[0]<0?1:0];
        Vec3f velocity{e.velocity[0],e.velocity[1],e.velocity[2]};
        Vec3f origin{e.location[0],e.location[1],e.location[2]};
        auto delta=center-pivot-(origin+velocity*age)*unit;
        const float path=length(g.mid-g.base)+length(g.tip-g.mid);
        const float fit=std::min(1.f,1.36f*path/(length(velocity)*unit*e.life));
        float t=std::clamp((age+delta.x/(unit*velocity.x))/e.life,0.f,1.f);
        auto section=g.at(.06f+1.36f*t);
        auto scatter=[&](float d){return std::clamp(d*fit,-g.width,g.width);};
        center=section.center+section.across*scatter(delta.y)
            +section.normal*(g.width*.34f+scatter(delta.z));
        w*=fit; h*=fit;
    }
    Vec3f meshPoint(int side,uint32_t vertex) const {
        const auto& g=outer[side];
        const auto& p=sheet[side].at(vertex);
        auto section=g.at(p.t*1.30f);
        // Lift the curved sheet off the occluding feather. Taper its last
        // UV row so the tip has no hard rectangular cut in silhouette.
        float taper=1.f-.72f*std::clamp((p.t-.73f)/.27f,0.f,1.f);
        return section.center+section.normal*(g.width*(.25f+p.z*2.f))
            +section.across*(p.x*g.width*2.9f*taper);
    }
};
