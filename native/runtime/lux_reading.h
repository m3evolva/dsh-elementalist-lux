#pragma once
#include "lux_vfx.h"
#include "lux_math.h"
#include <array>

// LXWB stores only the detached spine, two leaves, and two covers.
// Sample transforms are expressed in units of one open book width.
namespace reading {
constexpr unsigned jointStart=128, jointCount=5;
constexpr float width=.495f;
constexpr uint32_t instance=0x50000000u;

struct Key {
    Vec3f translation;
    Quatf rotation;
    Vec3f scale;
    Mat4f interpolate(const Key& end,float u) const {
        auto p=translation+(end.translation-translation)*u;
        auto s=scale+(end.scale-scale)*u;
        float tData[]={p.x,p.y,p.z},sData[]={s.x,s.y,s.z};
        return trsMatrix(tData,quatSlerp(rotation,end.rotation,u),sData);
    }
};
struct Sample { Key joints[jointCount]; Vec3f socket; };
struct Header {
    char magic[4];
    uint32_t version,vertices,indices,frames,texWidth,texHeight;
    float fps;
};
static_assert(sizeof(Header)==32 && sizeof(Sample)==212 && sizeof(ModelVertex)==32);

struct Book {
    Header header{};
    std::vector<ModelVertex> vertices;
    std::vector<ModelSkinVertex> skin;
    std::vector<uint32_t> indices;
    std::vector<Sample> frames;
    std::vector<uint8_t> texture;
    bool ready() const {return !frames.empty();}
    void load(const std::filesystem::path& file){
        std::ifstream in(file,std::ios::binary);
        auto insist=[](bool ok){if(!ok)throw std::runtime_error("invalid LXWB book data");};
        auto read=[&](void* dst,size_t n){insist(bool(in.read(static_cast<char*>(dst),n)));};
        auto finite=[&](Vec3f v){insist(std::isfinite(dot(v,v)));};
        auto& h=header;
        read(&h,sizeof(h));
        insist(!std::memcmp(h.magic,"LXWB",4) && h.version==1 && h.vertices>0 && h.vertices<=65535 &&
            h.indices>0 && h.indices%3==0 && h.indices<=600000 && h.texWidth && h.texHeight &&
            h.texWidth<=4096 && h.texHeight<=4096 && h.frames>=2 && h.frames<=1800 && h.fps>=1 && h.fps<=240);
        const uint64_t nBytes=sizeof(h)+uint64_t(h.vertices)*36+uint64_t(h.indices)*4+
            uint64_t(h.frames)*sizeof(Sample)+uint64_t(h.texWidth)*h.texHeight*4;
        insist(nBytes==std::filesystem::file_size(file));
        vertices.resize(h.vertices);skin.resize(h.vertices);indices.resize(h.indices);
        std::array<unsigned,jointCount> used{};
        for(uint32_t i=0;i<h.vertices;++i){
            auto& v=vertices[i];read(&v,sizeof(v));
            for(float x:v.p)insist(std::isfinite(x));
            for(float x:v.n)insist(std::isfinite(x));
            for(float x:v.uv)insist(std::isfinite(x));
            uint32_t joint;read(&joint,4);insist(joint<jointCount);
            skin[i].joints[0]=uint16_t(jointStart+joint);
            skin[i].weights[0]=1;
        }
        read(indices.data(),indices.size()*4);
        for(auto i:indices){insist(i<h.vertices);++used[skin[i].joints[0]-jointStart];}
        for(auto n:used)insist(n>=3);
        frames.resize(h.frames);
        read(frames.data(),frames.size()*sizeof(Sample));
        for(auto& frame:frames){
            finite(frame.socket);
            for(auto& key:frame.joints){
                finite(key.translation);finite(key.scale);
                auto q=key.rotation;
                insist(std::fabs(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w-1)<.001f);
            }
        }
        texture.resize(size_t(h.texWidth)*h.texHeight*4);
        read(texture.data(),texture.size());
    }
    // For stills only, project the skinned finger pads through the actual
    // cover triangles along book-up. Positive means penetration, negative
    // means separation. This checks the surface independently of wrist IK.
    template<class SkinPoint>
    bool contact(const ModelPack& model,const Mat4f& root,const float* palette,
                 SkinPoint tip,float (&out)[2]) const {
        const auto inv=inverse4(root);
        std::vector<Vec3f> mesh(vertices.size());
        for(size_t j=0;j<vertices.size();++j){
            Mat4f mat;
            std::copy_n(palette+16*skin[j].joints[0],16,mat.m);
            auto* v=vertices[j].p;
            mesh[j]=transformPoint(inv,transformPoint(mat,{v[0],v[1],v[2]}));
        }
        for(int hand=0;hand<2;++hand){
            const std::string side=hand?"R_":"L_";
            int index=model.findNode(side+"Index2"),middle=model.findNode(side+"Middle2");
            if(index<0||middle<0)return false;
            float deepest=-1.f;
            for(unsigned j=0;j<model.h->vertexCount;++j){
                const auto& s=model.skin[j];
                if(s.weights[0]<.3f || (s.joints[0]!=model.nodes[index].jointIndex &&
                   s.joints[0]!=model.nodes[middle].jointIndex))continue;
                auto p=transformPoint(inv,tip(j));
                float bottom=1.f;
                for(size_t k=0;k<indices.size();k+=3){
                    if(skin[indices[k]].joints[0]<jointStart+3)continue;
                    auto a=mesh[indices[k]],u=mesh[indices[k+1]]-a,v=mesh[indices[k+2]]-a,w=p-a;
                    float det=u.x*v.z-v.x*u.z;
                    if(std::abs(det)<1e-7f)continue;
                    float x=(w.x*v.z-w.z*v.x)/det,y=(u.x*w.z-u.z*w.x)/det;
                    if(x>=0 && y>=0 && x+y<=1)bottom=std::min(bottom,a.y+x*u.y+y*v.y);
                }
                if(bottom<1.f)deepest=std::max(deepest,p.y-bottom);
            }
            if(deepest<=-1.f)return false;
            out[hand]=deepest;
        }
        return true;
    }
    // Let the final spread rest between turns. Blend back to the first key
    // before the next pass so a changing end pose never pops on loop wrap.
    Vec3f sample(float t,const Mat4f& root,float* palette,float& frameNumber) const {
        const int last=int(frames.size())-1;
        const float duration=last/header.fps,rest=2.9f,join=.32f;
        const float phase=std::fmod(t+1.30f,rest+join+duration);
        int a=last,b=last;
        float u=0;
        if(phase>=rest+join){
            float frame=std::clamp((phase-rest-join)*header.fps,0.f,float(last));
            a=int(frame);b=std::min(last,a+1);u=frame-a;
        }else if(phase>rest){
            b=0;u=(phase-rest)/join;u=u*u*(3-2*u);
        }
        frameNumber=a+(b-a)*u;
        for(unsigned i=0;i<jointCount;++i){
            auto m=mul(root,frames[a].joints[i].interpolate(frames[b].joints[i],u));
            std::copy_n(m.m,16,palette+16*(jointStart+i));
        }
        return transformPoint(root,frames[a].socket+(frames[b].socket-frames[a].socket)*u);
    }
};
// Estimate the local fill from the emitting sprites. Sample points span the
// active UV cells, so flipbook animation, palettes and fade affect the hue.
inline Vec3f tint(const CompiledVfx& fx,const AtlasPack& atlas,const PalettePack& palette,const EmissionPack& emission){
    Vec3f sum{};
    auto texel=[](const AtlasTileInfo& tile,float x,float y){
        auto ix=std::min(tile.width-1,uint32_t((x-std::floor(x))*tile.width));
        auto iy=std::min(tile.height-1,uint32_t((y-std::floor(y))*tile.height));
        return tile.rgba+4*(iy*tile.width+ix);
    };
    for(const auto& d:fx.draws){
        if(d.kind!=luxvfx::KIND_SPRITE||d.texture<0||d.texture>=int(atlas.tiles.size())||
           d.vertexCount!=6||d.emitterIndex<0)continue;
        const auto* v=&fx.vertices[d.firstVertex];
        const auto& tile=atlas.tiles[d.texture];
        const auto& style=emission.styles[d.emitterIndex];
        for(int y=0;y<5;++y)for(int x=0;x<5;++x){
            float a=(x+.5f)/5,b=(y+.5f)/5;
            const auto* tri=v;
            if(a+b>1){tri+=3;const float old=a;a=a+b-1;b=1-old;}
            float w=1-a-b;
            auto uv=[&](bool mask,int k){
                auto value=[&](int i){return mask?tri[i].maskUv[k]:tri[i].uv[k];};
                return value(0)*w+value(1)*a+value(2)*b;
            };
            auto* pixel=texel(tile,uv(false,0),uv(false,1));
            float alpha=pixel[3]/255.f*tri[0].color[3];
            if(d.paletteRow>=0){
                float signal=0;
                for(int i=0;i<4;i++)signal+=pixel[i]*style.channels[i];
                int col=std::clamp(int(signal+.5f),0,int(palette.h->width)-1);
                int row=std::clamp(int(d.paletteRow*palette.h->height),0,int(palette.h->height)-1);
                pixel=palette.rgba+4*(row*palette.h->width+col);
                alpha*=pixel[3]/255.f;
            }
            Vec3f rgb{pixel[0]*tri[0].color[0],pixel[1]*tri[0].color[1],pixel[2]*tri[0].color[2]};
            if(d.mask>=0&&d.mask<int(atlas.tiles.size())){
                auto* m=texel(atlas.tiles[d.mask],uv(true,0),uv(true,1));
                rgb={rgb.x*m[0]/255.f,rgb.y*m[1]/255.f,rgb.z*m[2]/255.f};
                alpha*=m[3]/255.f;
            }
            sum+=rgb*(std::clamp(alpha,0.f,1.f)/(25*255));
        }
    }
    float peak=std::max({sum.x,sum.y,sum.z});
    return sum*(.88f/(.32f+peak));
}
inline bool descendant(const ModelPack& model,int i,int root){
    if(root<0)return false;
    for(;i>=0;i=model.nodes[i].parent)if(i==root)return true;
    return false;
}
inline Mat4f basis(Vec3f x,Vec3f y){
    x=normalized(x);
    Vec3f z=normalized(cross(x,y));y=cross(z,x);
    Mat4f r;
    r.m[0]=x.x;r.m[4]=x.y;r.m[8]=x.z;
    r.m[1]=y.x;r.m[5]=y.y;r.m[9]=y.z;
    r.m[2]=z.x;r.m[6]=z.y;r.m[10]=z.z;
    return r;
}
inline Quatf orientation(const Mat4f& r){
    const auto* a=r.m;
    // Recover the largest quaternion component first for stability at pi.
    float values[4]={1+a[0]-a[5]-a[10],1-a[0]+a[5]-a[10],1-a[0]-a[5]+a[10],1+a[0]+a[5]+a[10]};
    int i=int(std::max_element(values,values+4)-values);
    float q[4]={};q[i]=.5f*std::sqrt(values[i]);
    float k=.25f/q[i];
    if(i==3){
        q[0]=(a[9]-a[6])*k;q[1]=(a[2]-a[8])*k;q[2]=(a[4]-a[1])*k;
    }else{
        int j=(i+1)%3,h=(i+2)%3;
        q[j]=(a[i*4+j]+a[j*4+i])*k;q[h]=(a[i*4+h]+a[h*4+i])*k;
        q[3]=(a[h*4+j]-a[j*4+h])*k;
    }
    return quatNormalize({q[0],q[1],q[2],q[3]});
}
inline Mat4f aim(Vec3f a,Vec3f b){
    a=normalized(a);b=normalized(b);
    Vec3f v=cross(a,b);
    Quatf q=quatNormalize({v.x,v.y,v.z,1+dot(a,b)});
    float zero[3]={},one[3]={1,1,1};
    return trsMatrix(zero,q,one);
}
struct Rig {
    const ModelPack& model;
    std::vector<Mat4f>& world;
    int bone(const std::string& name) const {
        int i=model.findNode(name);
        if(i<0)throw std::runtime_error("reading rig missing "+name);
        return i;
    }
    Vec3f pos(int i)const{return transformPoint(world[i],{});}
    // Rotate an entire branch in model space, preserving the clip's lengths.
    void turn(int root,Mat4f delta){
        Vec3f p=pos(root),d=p-transformPoint(delta,p);
        delta.m[3]=d.x;delta.m[7]=d.y;delta.m[11]=d.z;
        for(int i=0;i<int(world.size());++i)
            if(descendant(model,i,root))world[i]=mul(delta,world[i]);
    }
    float hold(float side,const Mat4f& book){
        std::string s=side>0?"L_":"R_";
        int shoulder=bone(s+"Shoulder"),elbow=bone(s+"Elbow"),hand=bone(s+"Hand");
        auto A=pos(shoulder),B=pos(elbow),C=pos(hand);
        // Each cover slopes up from the spine to the fore edge.
        // Keep the wrist outside the edge and align the extended fingers with
        // its underside. The left and right covers have slightly different slopes.
        auto local=basis({book.m[0],book.m[4],book.m[8]},{book.m[1],book.m[5],book.m[9]});
        // The Storm glove has thicker skinned finger pads on both hands.
        float height=side>0?.0123f:.0113f;
        if(model.formName=="Storm")height-=side>0?.0018f:.0039f;
        auto goal=transformPoint(book,{side*.592f,height,-.17f});
        auto fingers=transformPoint(local,{-side,side>0?-.226f:-.244f,.70f});
        float upper=length(B-A),fore=length(C-B);
        float d=std::clamp(length(goal-A),std::fabs(upper-fore)+.0005f,upper+fore-.0005f);
        Vec3f axis=normalized(goal-A),pole={side*.48f,-1.f,-.12f};
        pole=normalized(pole-axis*dot(axis,pole));
        float along=(upper*upper-fore*fore+d*d)/(2*d);
        auto off=axis*along+pole*std::sqrt(std::max(0.f,upper*upper-along*along));
        turn(shoulder,aim(B-A,off));
        turn(elbow,aim(pos(hand)-pos(elbow),axis*d-off));
        // Index-to-pinky defines the thumb side of the palm even when a
        // different authored clip curls one hand around the staff.
        auto old=basis(pos(bone(s+"Middle1"))-pos(hand),pos(bone(s+"Index1"))-pos(bone(s+"Pinky1")));
        auto next=basis(fingers,transformPoint(local,{side,side>0?.39f:.38f,0}));
        turn(hand,mul(next,transpose4(old)));
        // Bend the thumbs around the cover edges, leaving both pages free.
        auto grip=rotationEulerDeg(0,-14.f*side,side>0?-32.f:51.f);
        turn(bone(s+"Thumb1"),mul(mul(local,grip),transpose4(local)));
        auto tip=rotationEulerDeg(0,0,side>0?8.5f:-38.f);
        turn(bone(s+"Thumb2"),mul(mul(local,tip),transpose4(local)));
        return length(pos(hand)-goal);
    }
    Mat4f pose(float t,float& error,float weight){
        const float breath=std::sin(1.83f*t);
        turn(bone("Spine2"),rotationEulerDeg(6+.65f*breath,0,0));
        auto l=pos(bone("L_Shoulder")),r=pos(bone("R_Shoulder"));
        Vec3f c=(l+r)*.5f+Vec3f{0,-.166f+.006f*breath-.09f*(1-weight),.353f-.06f*(1-weight)};
        Mat4f root=rotationEulerDeg(-8.f+1.1f*breath,1.4f*std::sin(.83f*t),1.6f*std::sin(1.27f*t));
        for(int row=0;row<3;row++)for(int col=0;col<3;col++)root.m[row*4+col]*=width;
        root.m[3]=c.x;root.m[7]=c.y;root.m[11]=c.z;
        turn(bone("Neck"),rotationEulerDeg(9,0,0));
        int head=bone("Head");
        auto target=c+Vec3f{.058f*std::sin(2.45f*t),.01f,0};
        auto view=normalized(target-pos(head));
        auto face=normalized(view+Vec3f{0,.385f,0});
        auto right=normalized(cross({0,1,0},face));
        auto want=basis(right*(-1.f),cross(face,right));
        auto original=basis(transformPoint(world[head],{1,0,0})-pos(head),transformPoint(world[head],{0,1,0})-pos(head));
        turn(head,mul(want,transpose4(original)));
        float left=hold(1,root),rightError=hold(-1,root);
        error=std::max(left,rightError);
        return root;
    }
};
} // namespace reading
