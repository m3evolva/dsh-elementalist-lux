#pragma once
#include "lux_assets.h"
#include "lux_math.h"
#include <cmath>

// LXEM v4, one row per LXVF emitter. All fields are little-endian 32 bit.
struct EmitterStyle {
    enum : uint32_t { Direction=1, RandomFrame=2, Uniform=4, Reflection=8 };
    uint32_t flags, firstChild, childCount;
    int32_t pass;
    float times[2], weights[2], uvSpin, fresnel, bias, scale, tint[4], paletteRow, channels[4];
    float binding(float u) const {
        float t=std::clamp((u-times[0])/std::max(times[1]-times[0],1e-6f),0.f,1.f);
        return std::clamp(weights[0]+(weights[1]-weights[0])*t,0.f,1.f);
    }
};
struct ChildLink {
    uint32_t fx, hash;
    Vec3f socket;
    float times[3], values[3];
    float chance(float q) const {
        int i=q<times[1]?0:1;
        float t=std::clamp((q-times[i])/std::max(times[i+1]-times[i],1e-6f),0.f,1.f);
        return values[i]+(values[i+1]-values[i])*t;
    }
};
struct ClipBlend { uint32_t from,to; float seconds; };
static_assert(sizeof(EmitterStyle)==84 && sizeof(ChildLink)==44 && sizeof(ClipBlend)==12,"LXEM layout");
struct SpellCue {
    float castFrame, speed, range, acceleration, minimum, maximum;
    float limitTime() const {
        return acceleration==0 ? 0.f : ((acceleration<0?minimum:maximum)-speed)/acceleration;
    }
    float distance(float t) const {
        float ramp=std::min(t,limitTime());
        return t*speed+acceleration*ramp*(t-.5f*ramp);
    }
    float travelTime(float rangeToTarget) const {
        float t=limitTime(),atLimit=distance(t);
        if(rangeToTarget>=atLimit)return t+(rangeToTarget-atLimit)/(speed+acceleration*t);
        return 2*rangeToTarget/(speed+std::sqrt(std::max(0.f,speed*speed+2*acceleration*rangeToTarget)));
    }
};
static_assert(sizeof(SpellCue)==24);
struct EmissionPack {
    uint32_t fireGuides[2][6]{};
    SpellCue cues[5]{}; // LuxLightBinding, LuxPrismaticWave, LuxLightStrikeKugel, LuxBasicAttack, LuxPrismaticWaveReturn
    std::vector<EmitterStyle> styles;
    std::vector<ChildLink> children;
    std::vector<ClipBlend> blends;
    void load(const std::filesystem::path& path,const VfxPack& v) {
        std::ifstream input(path,std::ios::binary);
        uint32_t h[5]{};
        if(!input.read((char*)h,sizeof h)||std::memcmp(h,"LXEM",4)||h[1]!=4||
           h[2]!=v.h->emitterCount||h[3]>h[2]*4||h[4]>4096)
            throw std::runtime_error("invalid LXEM header");
        auto block=[&](auto& out,uint32_t count){
            out.resize(count);
            if(!input.read((char*)out.data(),count*sizeof(out[0])))throw std::runtime_error("short LXEM block");
        };
        block(styles,h[2]);block(children,h[3]);block(blends,h[4]);
        if(!input.read((char*)cues,sizeof cues))throw std::runtime_error("short LXEM spell cues");
        if(!input.read((char*)fireGuides,sizeof fireGuides))throw std::runtime_error("short LXEM shoulder guide block");
        for(auto& c:cues)if(!(c.castFrame>=0 && c.speed>0 && c.range>0 && c.limitTime()>=0 &&
            (c.acceleration>=0||c.minimum>0) && std::isfinite(c.castFrame+c.range+c.speed+c.acceleration+c.minimum+c.maximum)))
            throw std::runtime_error("invalid LXEM cue");
        if(input.peek()!=EOF)throw std::runtime_error("trailing LXEM bytes");
        for(auto& s:styles)if(uint64_t(s.firstChild)+s.childCount>children.size()||s.childCount>4||
            !std::isfinite(s.weights[0]+s.weights[1]+s.uvSpin+s.fresnel+s.bias+s.scale))
            throw std::runtime_error("invalid LXEM emitter");
        for(auto& c:children)if(c.fx>=v.h->fxCount||!std::isfinite(length(c.socket)))
            throw std::runtime_error("invalid LXEM child");
        for(auto& b:blends)if(!(b.seconds>=0 && b.seconds<=10))throw std::runtime_error("invalid LXEM blend");
    }
    float transition(uint32_t from,uint32_t to,float fallback) const {
        for(auto& b:blends)if(b.from==from&&b.to==to)return b.seconds;
        return fallback;
    }
};
