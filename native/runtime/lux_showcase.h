#pragma once
#include "lux_engine.h"

// A desktop companion has no live target, collision or missile object. These
// cues are opt-in in captures and automatic in the mounted companion window.
// Keep them separate from the verified animation-event tracks.
struct SpellPreview {
    enum Type { None=-1, Q, W, E, Attack, R };
    struct Cue {
        uint32_t fx; float age; Vec3f origin;
        std::vector<std::pair<float,Vec3f>> path;
        float floorScale=1;
    };
    Type type=None;
    std::vector<Cue> cues;
    float framing=0;

    void sample(const NativeEngine& eng,const RenderFrameDesc& desc) {
        const auto& a=eng.animator;
        if(!desc.showcase||!desc.clientEvents||desc.useBindPose||a.currentClip<0)return;
        const auto& m=eng.model;
        auto clip=m.clipName(a.currentClip);
        if(clip=="Spell1")type=Q;
        if(clip=="Spell2")type=W;
        if(clip=="Spell3")type=E;
        if(clip=="Spell4")type=R;
        if(clip=="Attack1"||clip=="Attack2"||clip=="Attack3"||clip=="Crit")type=Attack;
        if(type==None)return;
        const float t=float(a.currentTime),duration=float(a.duration());
        auto cue=[&](const char* key,float age,Vec3f anchor){
            uint32_t fx=eng.vfx.resolveBinding(a.profile,key);
            if(fx==UINT32_MAX||age<0)return;
            if(desc.vfxFx&&std::find(desc.vfxFx->begin(),desc.vfxFx->end(),fx)!=desc.vfxFx->end())return;
            cues.push_back({fx,age,anchor});
        };
        if(type==R) {
            // The pre-fire warning and the full beam share one raw clock.
            cue("r_mis_beam",t,{});cue("r_cas",t,{});
            return;
        }
        auto ease=[](float x){ x=std::clamp(x,0.f,1.f);return x*x*(3-2*x); };
        framing=ease(t/.23f)*ease((duration-t)/.29f);
        const auto& data=eng.emission.cues[type];
        float launch=data.castFrame/float(a.track?a.track->fps:30);
        float age=t-launch;
        if(age<0)return;
        LocalPose pose;
        std::vector<Mat4f> source;
        a.sampleClipPose(a.currentClip,launch,pose);
        a.buildWorld(pose,source);
        auto joint=[&](const char* name,const std::vector<Mat4f>& transforms){
            int i=m.findNode(name);
            return i<0?Vec3f{0,1,0}:transformPoint(transforms[i],{});
        };
        Vec3f start=joint("R_Hand",source);
        if(type==Q){
            // The missile requests BUFFBONE_CSTM_WEAPON_6, absent on Skin7.
            // Use the center of the two sockets, with the cast emitter's offset.
            start=(joint("Buffbone_Glb_Weapon_Upper",source)+joint("Buffbone_Glb_Weapon_Lower",source))*.5f;
            start.z=std::max(start.z,.55f);
        }
        if(type==E)start=joint("Root",source);
        // W travels down the optical axis. Keep the turn just below the
        // face and well in front of the near plane, even on a cold seek.
        const Vec3f target=type==W?Vec3f{0,1.25f,2.73f}:Vec3f{0,.95f,1.87f};
        // A local target leaves time for impact and the returning shield before
        // recovery. Integrate both client speed profiles in game units.
        float range=type==W?std::min(data.range,960.f):type==Q?std::min(data.range,1050.f):data.range;
        float flight=data.travelTime(range);
        // Cold seeks and live frames share a time grid for the flight path.
        // This preserves the origin of sparks and ribbons behind the missile.
        auto movingCue=[&](const char* key,const SpellCue& curve,float at,Vec3f from,Vec3f to){
            auto position=[&](float t){
                float u=std::clamp(curve.distance(t)/range,0.f,1.f);
                Vec3f p=from+(to-from)*u;
                if(type==E)p.y+=.38f*4*u*(1-u);
                return p;
            };
            auto n=cues.size();
            cue(key,at,position(at));
            if(cues.size()==n)return;
            auto& out=cues.back();
            for(int i=0;i/60.f<at && i<180;++i)out.path.emplace_back(i/60.f,position(i/60.f));
            out.path.emplace_back(at,out.origin);
            out.floorScale=std::sqrt(std::clamp(length(to-from)/(range*VfxCompileOptions{}.unitScale),.16f,1.f));
        };
        if(age<flight){
            const char* missile[]={"q_mis","w_mis","e_mis","ba_mis"};
            movingCue(missile[type],data,age,start,target);
        }
        const float since=age-flight;
        if(type==W){
            const auto& returning=eng.emission.cues[4];
            if(since>=0 && since<returning.travelTime(range)){
                movingCue("w_mis_return",returning,since,target,joint("R_Hand",eng.world));
            }
            cue("w_tar_shield",age,joint("Spine2",eng.world));
        }else if(since>=0) {
            const char* impact=type==Q?"q_tar":type==E?"e_tar_nova":clip=="Crit"?"ba_tar_crit":"ba_tar";
            cue(impact,since,target);
        }
    }
    void frame(const NativeEngine& eng,VfxCompileCamera& cam,Mat4f& vp,Mat4f& inverse)const{
        if(framing<=0)return;
        float angle=-1.02f*framing;
        Vec3f center=eng.cameraTarget+Vec3f{0,.16f,.71f}*framing;
        float distance=3.75f+3.19f*framing;
        cam.pos=center+Vec3f{std::sin(angle)*distance,.55f+1.8f*framing,std::cos(angle)*distance};
        if(type==W){
            // Pan up to the high release, then settle as W approaches.
            float launch=eng.emission.cues[W].castFrame/float(eng.animator.track?eng.animator.track->fps:30);
            float u=std::clamp((float(eng.animator.currentTime)-launch)/.44f,0.f,1.f);
            center=eng.cameraTarget+Vec3f{0,.55f-.35f*u*u*(3-2*u),0}*framing;
            cam.pos=eng.cameraPos+Vec3f{0,.24f,1.52f}*framing;
        }
        cam.forward=normalized(center-cam.pos);
        cam.right=normalized(cross(cam.forward,{0,1,0}));
        cam.up=cross(cam.right,cam.forward);
        vp=mul(eng.proj,lookAtLh(cam.pos,center,{0,1,0}));
        inverse=inverse4(vp);
    }
};
