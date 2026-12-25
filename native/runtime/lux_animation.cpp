#include "lux_animation.h"
#include <algorithm>
#include <cmath>

static Quatf quatMultiply(const Quatf& a,const Quatf& b){
    return {a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,
            a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,
            a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,
            a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z};
}

static void applyBasePose(const ModelPack& p, LocalPose& out) {
    uint32_t n = p.h->nodeCount;
    out.resize(n);
    for (uint32_t i = 0; i < n; ++i) {
        const auto& nd = p.nodes[i];
        std::copy(nd.t, nd.t + 3, out.t.begin() + i * 3);
        std::copy(nd.r, nd.r + 4, out.r.begin() + i * 4);
        std::copy(nd.s, nd.s + 3, out.s.begin() + i * 3);
    }
}

void AnimationPlayer::emitInstanceSignal(uint8_t kind,const ActionTrack* sourceTrack,int clip,uint64_t generation,uint32_t eventIndex) {
    // ClipStop is generation-wide and intentionally has no source track.
    if(!generation||(kind!=AnimEventClipStop&&!sourceTrack))return;
    AnimationEventSignal s; s.kind=kind;s.clip=clip;s.generation=generation;s.eventIndex=eventIndex;
    instanceSignals.push_back(s);
}

void AnimationPlayer::fireClientEventsFor(const ActionTrack* sourceTrack,int clip,uint64_t generation,uint64_t loopPass,double from,double to,bool allowSound) {
    if(!sourceTrack||!actions)return;
    for(uint32_t i=0;i<sourceTrack->count;i++){
        const uint32_t eventIndex=sourceTrack->first+i;
        const auto& e=actions->events[eventIndex];
        double t=e.begin(sourceTrack->fps);
        if(t>from+1e-7 && t<=to+1e-7){
            std::string name=e.type==1?"particle/":e.type==2?"sound/":"visibility/";
            events.push_back({name+std::to_string(e.id),clip,t,wallTime});
            ++clientEventsDelivered; ++eventsDelivered;
            const bool repeatEachPass=(e.flags&4)!=0;
            if(e.type==1||e.type==3){
                if(repeatEachPass||loopPass==0)emitInstanceSignal(AnimEventStart,sourceTrack,clip,generation,eventIndex);
            }else if(e.type==2&&allowSound){
                // mIsLoop only controls the animation-event firing cadence; it
                // does not make the sound itself loop. Missing BIN fields were
                // exported by R44 as the original default true bits in LXAC.
                if(repeatEachPass||currentLoopPass==0)triggerSound(e,currentClip);
            }
        }
    }
}

void AnimationPlayer::fireClientEvents(double from, double to) {
    fireClientEventsFor(track,currentClip,currentGeneration,currentLoopPass,from,to,true);
}

void AnimationPlayer::fireInstanceEnds(const ActionTrack* sourceTrack,int clip,uint64_t generation,double from,double to) {
    if(!sourceTrack||!actions)return;
    for(uint32_t i=0;i<sourceTrack->count;i++){
        const auto& e=actions->events[sourceTrack->first+i];
        if(e.type!=1||e.end<0)continue;
        const int startFrame=e.start<0?0:e.start;
        if(e.end<startFrame)continue; // negative/less-than-start means no end frame
        const double t=double(e.end)/sourceTrack->fps;
        if(t>from+1e-7&&t<=to+1e-7)emitInstanceSignal(AnimEventEnd,sourceTrack,clip,generation,sourceTrack->first+i);
    }
}

void AnimationPlayer::emitSoundStop(uint64_t serial) {
    AnimationSoundCue c; c.play=false; c.serial=serial; c.clip=currentClip;
    soundCues.push_back(c); ++soundStops;
}

void AnimationPlayer::triggerSound(const ActionEvent& e,int clip) {
    const bool killOnStop=(e.flags&2)!=0;
    // Wwise Play replaces an instance that is killable. A kill=false sound may
    // overlap a later play; its source clip is no longer allowed to stop it.
    if(killOnStop){
        for(auto it=activeSounds.begin();it!=activeSounds.end();){
            if(it->killOnStop&&it->clip==clip&&it->eventId==e.id){emitSoundStop(it->serial);it=activeSounds.erase(it);}
            else ++it;
        }
    }
    const uint64_t serial=++nextSoundSerial;
    activeSounds.push_back({serial,currentGeneration,clip,e.id,(e.flags&4)!=0,killOnStop});
    AnimationSoundCue c; c.play=true; c.serial=serial; c.eventId=e.id; c.trackHash=track?track->hash:0; c.clip=clip;
    soundCues.push_back(c); ++soundStarts;
}

void AnimationPlayer::stopLoopingSounds(uint64_t generation) {
    for(auto it=activeSounds.begin();it!=activeSounds.end();){
        if(it->generation==generation&&it->loopOnWrap){emitSoundStop(it->serial);it=activeSounds.erase(it);}
        else ++it;
    }
}

void AnimationPlayer::retireGeneration(uint64_t generation) {
    if(!generation)return;
    for(auto it=activeSounds.begin();it!=activeSounds.end();){
        if(it->generation==generation){
            if(it->killOnStop)emitSoundStop(it->serial);
            it=activeSounds.erase(it);
        }else ++it;
    }
    if(retiredGenerations.insert(generation).second)emitInstanceSignal(AnimEventClipStop,nullptr,-1,generation);
}

void AnimationPlayer::fireClipEventFor(const ActionTrack* sourceTrack,int clip,uint64_t generation,uint64_t loopPass,double clipTime,bool allowSound) {
    if (!pack || clip < 0) return;
    fireClientEventsFor(sourceTrack,clip,generation,loopPass,clipTime-1e-6,clipTime,allowSound);
    fireInstanceEnds(sourceTrack,clip,generation,clipTime-1e-6,clipTime);
    const auto& c = pack->clips[clip];
    for (uint32_t i = 0; i < c.eventCount; ++i) {
        const auto& e = pack->events[c.eventStart + i];
        if (std::fabs(double(e.time) - clipTime) < 1e-4) {
            events.push_back({pack->str(e.nameOffset), clip, double(e.time), wallTime});
            ++eventsDelivered;
        }
    }
}

void AnimationPlayer::fireClipEvent(int clip, double clipTime) {
    fireClipEventFor(track,clip,currentGeneration,currentLoopPass,clipTime,true);
}

void AnimationPlayer::fireRangeFor(const ActionTrack* sourceTrack,int clip,uint64_t generation,uint64_t loopPass,double fromExclusive,double toInclusive,bool wrapInclusive,bool allowSound) {
    if (!pack || clip < 0) return;
    fireClientEventsFor(sourceTrack,clip,generation,loopPass,fromExclusive,toInclusive,allowSound);
    if(!wrapInclusive)fireInstanceEnds(sourceTrack,clip,generation,fromExclusive,toInclusive);
    const auto& c = pack->clips[clip];
    for (uint32_t i = 0; i < c.eventCount; ++i) {
        const auto& e = pack->events[c.eventStart + i];
        double t = e.time;
        if (t > fromExclusive + 1e-7 && t <= toInclusive + 1e-7) {
            if (wrapInclusive && t <= 1e-7) continue; // caller emits start at wrap separately
            events.push_back({pack->str(e.nameOffset), clip, t, wallTime});
            ++eventsDelivered;
        }
    }
}

void AnimationPlayer::fireRange(int clip, double fromExclusive, double toInclusive, bool wrapInclusive) {
    fireRangeFor(track,clip,currentGeneration,currentLoopPass,fromExclusive,toInclusive,wrapInclusive,true);
}

void AnimationPlayer::setClip(int clip, bool loopClip, double fadeSeconds, bool restart, uint32_t action) {
    if (!pack || clip < 0 || clip >= int(pack->h->clipCount)) return;
    const auto* nextTrack=actions?actions->find(profile,clip,action):nullptr;
    if(action && (!nextTrack||int(nextTrack->clip)!=clip))throw std::runtime_error("action/clip mismatch");
    if(previousClip>=0){ retireGeneration(previousGeneration); previousGeneration=0; previousTrack=nullptr; previousLoopPass=0; }
    if (fadeSeconds > 0.0 && currentClip >= 0) {
        previousClip=currentClip; previousTime=currentTime; previousSpeed=speed;
        previousLoop=loop; prevFinished=finished;
        previousGeneration=currentGeneration;
        previousTrack=track; previousLoopPass=currentLoopPass;
        fadeDuration=fadeSeconds; fadeElapsed=0.0;
    } else {
        if(currentClip>=0)retireGeneration(currentGeneration);
        previousClip=-1; fadeDuration=fadeElapsed=0.0;
        previousGeneration=0; previousTrack=nullptr; previousLoopPass=0;
    }
    track=nextTrack;
    currentClip = clip;
    loop=loopClip;
    // Sound generations are independent of serial allocation; use a separate
    // monotonically increasing counter so a stop cue can never be confused
    // with a new generation after many event starts.
    currentGeneration=++soundGeneration;
    currentLoopPass=0;
    if (restart) { currentTime=0.0; finished=false; }
    else seek(currentTime,false);
    ++transitionCount;
    fireClipEvent(currentClip, currentTime);
}

void AnimationPlayer::setClip(const std::string& name, bool loopClip, double fadeSeconds, bool restart) {
    int clip = findClip(name);
    if (clip < 0) throw std::runtime_error("animation clip missing: " + name);
    setClip(clip, loopClip, fadeSeconds, restart);
}

void AnimationPlayer::seek(double time, bool clearEvents) {
    if (!pack || currentClip < 0) return;
    double d = clipDuration(currentClip);
    if (d <= 0) currentTime = 0;
    else if (loop) { currentTime = std::fmod(time, d); if (currentTime < 0) currentTime += d; }
    else currentTime = std::clamp(time, 0.0, d);
    finished = (!loop && d > 0 && currentTime >= d - 1e-9);
    if (clearEvents) events.clear();
}

void AnimationPlayer::setPaused(bool value) { paused = value; }

double AnimationPlayer::blendWeight() const {
    if (previousClip < 0 || fadeDuration <= 0.0) return 1.0;
    double x = std::clamp(fadeElapsed / fadeDuration, 0.0, 1.0);
    // R39 original animation-graph default: linear cross-fade, old weight1→0,
    // new weight0→1. No smoothstep/eased interpolation.
    return x;
}

double AnimationPlayer::stepOne(int& clip, double& time, double dt, bool loopClip, double localSpeed, bool& finishedOut, bool deliverEvents,
                                const ActionTrack* sourceTrack,uint64_t generation,uint64_t& loopPass,bool primaryTimeline) {
    if (!pack || clip < 0) return 0.0;
    double d = clipDuration(clip);
    bool wrapped = false;
    if (dt <= 0.0 || d <= 0.0) { if (d > 0 && !loopClip && time >= d - 1e-9) finishedOut = true; return 0.0; }
    double old = time;
    double next = old + dt * localSpeed;
    if (loopClip) {
        if (next >= d) {
            wrapped = true;
            if (deliverEvents) fireRangeFor(sourceTrack,clip,generation,loopPass,old,d,false,primaryTimeline);
            const uint64_t wraps=uint64_t(std::floor(next/d));
            next=std::fmod(next,d);
            // A fading source must never increment the active animation's
            // loop count. Deliver complete intervening loops after a hitch.
            if(deliverEvents) {
                if(primaryTimeline)loopsCompleted+=wraps;
                for(uint64_t i=0;i<wraps;++i) {
                    ++loopPass;
                    // Original BaseEventData: events end at this boundary.
                    // Particle events stop only when mIsLoop=true; the engine
                    // decides that per live instance from the exported flags.
                    emitInstanceSignal(AnimEventLoopBoundary,sourceTrack,clip,generation);
                    // A looping clip stops every mIsLoop sound at the pass
                    // boundary; mIsLoop=false sounds keep running naturally.
                    stopLoopingSounds(generation);
                    fireClipEventFor(sourceTrack,clip,generation,loopPass,0,primaryTimeline);
                    fireRangeFor(sourceTrack,clip,generation,loopPass,0,i+1==wraps?next:d,false,primaryTimeline);
                }
            }
        } else if (next < 0.0) {
            next = std::fmod(next, d); if (next < 0) next += d;
        } else if (deliverEvents) {
            fireRangeFor(sourceTrack,clip,generation,loopPass,old,next,false,primaryTimeline);
        }
        finishedOut = false;
    } else {
        next = std::clamp(next, 0.0, d);
        if (deliverEvents) fireRangeFor(sourceTrack,clip,generation,loopPass,old,next,false,primaryTimeline);
        finishedOut = next >= d - 1e-9;
    }
    time = next;
    return wrapped ? 1.0 : 0.0;
}

void AnimationPlayer::update(double dtSeconds) {
    if (!pack || currentClip < 0 || paused || dtSeconds <= 0.0) return;
    wallTime += dtSeconds;
    // Some product paths deliberately clear previousClip after installing the
    // destination clip (fast locomotion arrival). Retire its sound generation
    // here so killable old-step sounds cannot outlive that cancellation.
    if(previousClip<0&&previousTrack){retireGeneration(previousGeneration);previousGeneration=0;previousTrack=nullptr;previousLoopPass=0;}
    if (additiveClip >= 0 && additiveWeight > 0.0f) {
        const double d=clipDuration(additiveClip);
        if(d>0.0){
            additiveTime+=dtSeconds*additiveSpeed;
            if(additiveLoop)additiveTime=std::fmod(additiveTime,d);
            else additiveTime=std::clamp(additiveTime,0.0,d);
        }
    }
    stepOne(currentClip, currentTime, dtSeconds, loop, speed, finished, true,track,currentGeneration,currentLoopPass,true);
    if(finished)retireGeneration(currentGeneration);
    if (previousClip >= 0) {
        if (fadeElapsed < fadeDuration) {
            // A fading source still plays and delivers its original events.
            // This path is general-event only (allowSound=false); R45 audio
            // remains owned by the current timeline and retires this gen.
            stepOne(previousClip, previousTime, dtSeconds, previousLoop, previousSpeed, prevFinished, true,previousTrack,previousGeneration,previousLoopPass,false);
            // R39: original blend clock runs with the incoming action's speed.
            // Use speed magnitude for reverse playback as well.
            fadeElapsed += dtSeconds * std::abs(speed);
        }
        if (fadeElapsed >= fadeDuration) {
            retireGeneration(previousGeneration);previousGeneration=0;
            previousTrack=nullptr;previousLoopPass=0;
            previousClip = -1; fadeDuration = fadeElapsed = 0.0;
        }
    }
}

void AnimationPlayer::sampleClipPose(int clip, double time, LocalPose& out) const {
    applyBasePose(*pack, out);
    if (clip < 0) return;
    const auto& c = pack->clips[clip];
    for (uint32_t ci = 0; ci < c.channelCount; ++ci) {
        const auto& ch = pack->channels[c.channelStart + ci];
        if (ch.nodeIndex >= pack->h->nodeCount || ch.keyCount == 0) continue;
        const ModelKey* keys = pack->keys + ch.keyStart;
        uint32_t lo = 0, hi = ch.keyCount - 1;
        if (time <= keys[0].time) hi = lo = 0;
        else if (time >= keys[hi].time) lo = hi;
        else {
            while (lo + 1 < hi) {
                uint32_t mid = (lo + hi) >> 1;
                if (keys[mid].time <= time) lo = mid; else hi = mid;
            }
        }
        float t = 0.0f;
        if (hi > lo) t = float((time - keys[lo].time) / std::max(1e-9, double(keys[hi].time - keys[lo].time)));
        float v[4];
        if (ch.interp == 1) { // STEP
            for (int k = 0; k < 4; ++k) v[k] = keys[lo].v[k];
        } else if (ch.path == 1) { // rotation slerp
            Quatf a{keys[lo].v[0], keys[lo].v[1], keys[lo].v[2], keys[lo].v[3]};
            Quatf b{keys[hi].v[0], keys[hi].v[1], keys[hi].v[2], keys[hi].v[3]};
            Quatf q = quatSlerp(a, b, t);
            v[0] = q.x; v[1] = q.y; v[2] = q.z; v[3] = q.w;
        } else {
            for (int k = 0; k < 4; ++k) v[k] = keys[lo].v[k] + (keys[hi].v[k] - keys[lo].v[k]) * t;
        }
        uint32_t n = ch.nodeIndex;
        if (ch.path == 0) for (int k = 0; k < 3; ++k) out.t[n * 3 + k] = v[k];
        else if (ch.path == 1) for (int k = 0; k < 4; ++k) out.r[n * 4 + k] = v[k];
        else for (int k = 0; k < 3; ++k) out.s[n * 3 + k] = v[k];
    }
}

void AnimationPlayer::sampleBindPose(LocalPose& out) const { applyBasePose(*pack, out); }

void AnimationPlayer::stabilizeLightCollar(bool enable,const std::string& referenceClip){
    holdLightCollar=false;heldCollarNode=-1;
    if(!enable||!pack)return;
    const int collar=pack->findNode("Collar"),reference=pack->findClip(referenceClip);
    if(collar<0||reference<0)return;
    LocalPose stable;sampleClipPose(reference,0.0,stable);
    heldCollarNode=collar;
    std::copy(stable.r.begin()+collar*4,stable.r.begin()+collar*4+4,heldCollarRotation);
    holdLightCollar=true;
}

void AnimationPlayer::sampleLocalPose(LocalPose& out) const {
    diagnosticAdditiveAngleDeg=0.0f;diagnosticAdditiveWeight=0.0f;
    sampleClipPose(currentClip, currentTime, out);
    if (previousClip >= 0 && isFading()) {
        LocalPose prev; sampleClipPose(previousClip, previousTime, prev);
        float w = float(blendWeight());
        for (size_t i = 0; i < out.t.size(); ++i) out.t[i] = prev.t[i] + (out.t[i] - prev.t[i]) * w;
        for (size_t i = 0; i < out.s.size(); ++i) out.s[i] = prev.s[i] + (out.s[i] - prev.s[i]) * w;
        for (uint32_t n = 0; n < pack->h->nodeCount; ++n) {
            Quatf a{prev.r[n*4],prev.r[n*4+1],prev.r[n*4+2],prev.r[n*4+3]};
            Quatf b{out.r[n*4],out.r[n*4+1],out.r[n*4+2],out.r[n*4+3]};
            Quatf q = quatSlerp(a, b, w);
            out.r[n*4]=q.x; out.r[n*4+1]=q.y; out.r[n*4+2]=q.z; out.r[n*4+3]=q.w;
        }
    }
    if (additiveClip >= 0 && additiveClip < int(pack->h->clipCount) && additiveWeight > 0.0f) {
        LocalPose layer; sampleClipPose(additiveClip,additiveTime,layer);
        const float w=std::clamp(additiveWeight,0.0f,1.0f);
        const Quatf identity{0,0,0,1};
        // R36 twitch fix: TurnL/R are cloth follow-through clips with very sharp
        // acceleration as the skirt returns (raw Skirt4 peak angular velocity
        // ~495 deg/s). Sampling them directly at the sine envelope made a calm
        // desktop turn look like a sudden skirt twitch. Smooth the authored
        // quaternion delta over a short symmetric Gaussian window before
        // composing it with the base pose. This is local cloth-space filtering:
        // no mesh, skeleton, base clip, or facing trajectory is rewritten.
        // Pure quaternion averaging is sign-aligned to the central sample.
        constexpr int Taps=11;
        constexpr double TapStep=0.018; // seconds, covers +/-90 ms
        constexpr double Sigma=0.060;
        std::vector<float> smoothed(size_t(pack->h->nodeCount)*4,0.0f);
        double totalWeight=0.0;
        const double duration=std::max(1e-9,clipDuration(additiveClip));
        for(int tap=0;tap<Taps;++tap){
            double offset=(tap-(Taps-1)*0.5)*TapStep;
            double sampleTime=additiveTime+offset;
            if(additiveLoop){sampleTime=std::fmod(sampleTime,duration);if(sampleTime<0)sampleTime+=duration;}
            else sampleTime=std::clamp(sampleTime,0.0,duration);
            const double gw=std::exp(-0.5*(offset/Sigma)*(offset/Sigma));
            LocalPose tapPose;sampleClipPose(additiveClip,sampleTime,tapPose);
            for(uint32_t n=0;n<pack->h->nodeCount;++n){
                float dot=0.0f;for(int k=0;k<4;++k)dot+=layer.r[n*4+k]*tapPose.r[n*4+k];
                const float sign=dot<0?-1.0f:1.0f;
                for(int k=0;k<4;++k)smoothed[n*4+k]+=float(gw)*sign*tapPose.r[n*4+k];
            }
            totalWeight+=gw;
        }
        // Blend the stabilized authored delta from identity, then compose it
        // in the joint's local frame. Root/body identity channels leave base untouched.
        float strongestEffectiveDeg=0.0f;
        for(uint32_t n=0;n<pack->h->nodeCount;++n){
            Quatf delta{float(smoothed[n*4]/totalWeight),float(smoothed[n*4+1]/totalWeight),float(smoothed[n*4+2]/totalWeight),float(smoothed[n*4+3]/totalWeight)};
            delta=quatNormalize(delta);
            strongestEffectiveDeg=std::max(strongestEffectiveDeg,float(2.0*std::acos(std::clamp(double(std::fabs(delta.w)),0.0,1.0))*180.0/3.14159265358979323846)*w);
            Quatf base{out.r[n*4],out.r[n*4+1],out.r[n*4+2],out.r[n*4+3]};
            Quatf weighted=quatSlerp(identity,delta,w);
            Quatf q=quatNormalize(quatMultiply(quatNormalize(base),weighted));
            out.r[n*4]=q.x;out.r[n*4+1]=q.y;out.r[n*4+2]=q.z;out.r[n*4+3]=q.w;
        }
        diagnosticAdditiveAngleDeg=strongestEffectiveDeg;diagnosticAdditiveWeight=w;
    }
    // R43: do NOT freeze Idle1 Root/Pelvis/legs. That R22 companion
    // stabilization made the hand and independently animated Weapon follow
    // different trajectories from the original clip, visibly displacing the
    // staff from the grip. Preserve the complete authored Idle1 pose.
    if(holdLightCollar&&heldCollarNode>=0&&heldCollarNode<int(pack->h->nodeCount)){
        std::copy(heldCollarRotation,heldCollarRotation+4,out.r.begin()+heldCollarNode*4);
    }
}

void AnimationPlayer::buildPalette(const LocalPose& pose, std::vector<float>& paletteOut) const {
    std::vector<Mat4f> world;
    buildWorld(pose,world);
    paletteFromWorld(world,paletteOut);
}

void AnimationPlayer::buildWorld(const LocalPose& pose, std::vector<Mat4f>& global) const {
    uint32_t n=pack->h->nodeCount;
    global.resize(n);
    std::vector<Mat4f> local(n);
    std::vector<uint8_t> state(n, 0);
    for (uint32_t i = 0; i < n; ++i) {
        Quatf q{pose.r[i*4], pose.r[i*4+1], pose.r[i*4+2], pose.r[i*4+3]};
        local[i] = trsMatrix(&pose.t[i*3], quatNormalize(q), &pose.s[i*3]);
    }
    auto solve = [&](auto&& self, uint32_t i) -> void {
        if (state[i] == 2) return;
        if (state[i] == 1) { global[i] = local[i]; state[i] = 2; return; } // cycle guard; assets are acyclic
        int p = pack->nodes[i].parent;
        if (p >= 0 && p < int(n)) { self(self, uint32_t(p)); global[i] = mul(global[p], local[i]); }
        else global[i] = local[i];
        state[i] = 2;
    };
    for (uint32_t i = 0; i < n; ++i) solve(solve, i);
}

void AnimationPlayer::paletteFromWorld(const std::vector<Mat4f>& global, std::vector<float>& paletteOut) const {
    uint32_t n=pack->h->nodeCount,jc=pack->h->jointCount;
    paletteOut.assign(jc*16,0.0f);
    std::vector<int> jointNode(jc, -1);
    for (uint32_t i = 0; i < n; ++i) {
        int j = pack->nodes[i].jointIndex;
        if (j >= 0 && j < int(jc)) jointNode[j] = int(i);
    }
    for (uint32_t j = 0; j < jc; ++j) {
        if (jointNode[j] < 0) continue;
        const float* ib = pack->inverseBindRowMajor + j * 16;
        Mat4f ibm; std::copy(ib, ib + 16, ibm.m);
        Mat4f pal = mul(global[jointNode[j]], ibm);
        std::copy(pal.m, pal.m + 16, paletteOut.begin() + j * 16);
    }
}

void AnimationPlayer::samplePalette(std::vector<float>& paletteOut) {
    LocalPose pose; sampleLocalPose(pose);
    buildPalette(pose, paletteOut);
}
