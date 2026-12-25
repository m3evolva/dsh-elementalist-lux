#pragma once
#include "lux_assets.h"
#include "lux_math.h"
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <unordered_set>
#include <vector>

struct AnimEvent {
    std::string name;
    int clipIndex = -1;
    double clipTime = 0.0;
    double wallTime = 0.0;
};

// R45 original SoundEventData playback. Play/stop cues are drained by the
// native window loop and sent to the desktop audio sink. A serial identifies
// one fired sound instance so a kill or loop restart can stop exactly that node.
struct AnimationSoundCue {
    bool play = false;
    uint64_t serial = 0;
    uint32_t eventId = 0, trackHash = 0;
    int clip = -1;
};

// R46 original ParticleEventData / SubmeshVisibilityEventData lifecycle.
// Animator emits these only at real playback boundaries (start, end frame,
// clip wrap, clip stop); NativeEngine owns the live effect instances, their
// wall-clock age, anchors and the persistent visibility mask.
enum AnimationEventSignalKind : uint8_t { AnimEventStart=1, AnimEventEnd=2, AnimEventLoopBoundary=3, AnimEventClipStop=4 };
struct AnimationEventSignal {
    uint8_t kind=0;
    int clip=-1;
    uint64_t generation=0;
    uint32_t eventIndex=UINT32_MAX;
};

struct LocalPose {
    std::vector<float> t, r, s; // n*3, n*4, n*3
    void resize(uint32_t n) { t.resize(n * 3); r.resize(n * 4); s.resize(n * 3); }
};
// R39 LXAB v1: original Skin7 animation-graph mBlendDataTable. Keys are
// (fromFNV32, toFNV32). kind0 is TimeBlendData: value is f32 seconds (an
// explicitly zero entry hard-cuts; omitted mTime was exported as default0.2).
// kind1 is TransitionClipBlendData: value is the intermediate clip FNV32.
struct AnimationBlendEntry { uint32_t from=0,to=0,kind=0,value=0; };
struct AnimationBlendTable {
    uint32_t timeCount=0,transitionCount=0;
    bool cascadeBlend=false;
    float defaultSeconds=.2f;
    std::vector<AnimationBlendEntry> entries;
    void load(const std::filesystem::path& path){
        std::ifstream f(path,std::ios::binary);char magic[4]{};uint32_t version=0,count=0,cascade=0;
        if(!f.read(magic,sizeof magic)||std::memcmp(magic,"LXAB",4)||!f.read((char*)&version,4)||version!=1||
           !f.read((char*)&count,4)||count>4096||!f.read((char*)&timeCount,4)||!f.read((char*)&transitionCount,4)||
           !f.read((char*)&cascade,4)||cascade>1||!f.read((char*)&defaultSeconds,4)||
           !(defaultSeconds>0.f&&defaultSeconds<10.f)||timeCount+transitionCount!=count)
            throw std::runtime_error("invalid LXAB header");
        cascadeBlend=cascade!=0;entries.resize(count);
        for(auto& e:entries){
            if(!f.read((char*)&e.from,4)||!f.read((char*)&e.to,4)||!f.read((char*)&e.kind,4)||!f.read((char*)&e.value,4)||e.kind>1)
                throw std::runtime_error("invalid LXAB entry");
        }
        if(f.peek()!=EOF)throw std::runtime_error("trailing LXAB bytes");
    }
    const AnimationBlendEntry* find(uint32_t from,uint32_t to) const noexcept {
        for(const auto& e:entries)if(e.from==from&&e.to==to)return &e;
        return nullptr;
    }
};

class AnimationPlayer {
public:
    const ModelPack* pack = nullptr;
    const ActionPack* actions = nullptr;
    uint32_t profile = 0;
    const ActionTrack* track = nullptr;
    uint64_t clientEventsDelivered = 0;
    void fireClientEvents(double from, double to);
    void buildWorld(const LocalPose& pose, std::vector<Mat4f>& global) const;
    void paletteFromWorld(const std::vector<Mat4f>& global, std::vector<float>& paletteOut) const;
    int currentClip = -1;
    double currentTime = 0.0;
    double speed = 1.0;
    bool loop = true;
    bool paused = false;
    bool finished = false;
    double wallTime = 0.0;

    int previousClip = -1;
    double previousTime = 0.0;
    double previousSpeed = 1.0;
    bool previousLoop = true;
    double fadeDuration = 0.0;
    double fadeElapsed = 0.0;
    bool prevFinished = false;

    uint64_t loopsCompleted = 0;
    uint64_t eventsDelivered = 0;
    std::vector<AnimEvent> events;
    uint64_t transitionCount = 0;
    std::vector<AnimationSoundCue> soundCues;
    uint64_t soundStarts = 0, soundStops = 0;
    std::vector<AnimationEventSignal> instanceSignals;

    // Original TurnL/TurnR clips are additive secondary motion for the skirt
    // chain. They contain deltas, not a complete body pose. Apply sampled
    // quaternion deltas on top of the active base pose without replacing it.
    int additiveClip = -1;
    double additiveTime = 0.0;
    double additiveSpeed = 1.0;
    bool additiveLoop = true;
    float additiveWeight = 0.0f;
    // R36 read-only diagnostics: maximum effective skirt/cloth delta angle
    // after Gaussian stabilization and envelope, for real-frame QA traces.
    mutable float diagnosticAdditiveAngleDeg = 0.0f;
    mutable float diagnosticAdditiveWeight = 0.0f;
    // The supplied Light Transform_End clip contains a corrupted/fast collar
    // quaternion rotation track. Hold the shoulder-stable Idle1 orientation
    // while that authored arrival clip plays, as the old portrait rig did.
    bool holdLightCollar = false;
    int heldCollarNode = -1;
    float heldCollarRotation[4] = {0,0,0,1};

    void bind(const ModelPack* model) {
        pack = model; track=nullptr; clientEventsDelivered=0;
        currentClip = previousClip = -1;
        currentTime = previousTime = 0.0;
        events.clear(); eventsDelivered = 0; loopsCompleted = 0; transitionCount = 0;
        soundCues.clear(); soundStarts = 0; soundStops = 0;
        nextSoundSerial = 0; soundGeneration = 0; currentGeneration = previousGeneration = 0; currentLoopPass = previousLoopPass = 0; activeSounds.clear();
        instanceSignals.clear(); retiredGenerations.clear(); previousTrack=nullptr;
        paused = false; finished = false; speed = 1.0; wallTime = 0.0;
        fadeDuration = fadeElapsed = 0.0;
        additiveClip = -1; additiveTime = 0.0; additiveSpeed = 1.0; additiveLoop = true; additiveWeight = 0.0f;
        diagnosticAdditiveAngleDeg = 0.0f; diagnosticAdditiveWeight = 0.0f;
        holdLightCollar = false; heldCollarNode = -1; heldCollarRotation[0]=heldCollarRotation[1]=heldCollarRotation[2]=0; heldCollarRotation[3]=1;
    }
    int findClip(const std::string& name) const { return pack ? pack->findClip(name) : -1; }
    double clipDuration(int clip) const { return clip >= 0 ? pack->clips[clip].duration : 0.0; }
    double duration() const { return clipDuration(currentClip); }
    double normalizedTime() const { double d = duration(); return d > 0 ? currentTime / d : 0.0; }
    void setClip(int clip, bool loopClip, double fadeSeconds = 0.0, bool restart = true, uint32_t action = 0);
    void setClip(const std::string& name, bool loopClip, double fadeSeconds = 0.0, bool restart = true);
    void seek(double time, bool clearEvents = true);
    void setPaused(bool value);
    void setLoop(bool value) { loop = value; }
    void setSpeed(double value) { speed = value; }
    void update(double dtSeconds);
    double blendWeight() const;
    bool isFading() const { return previousClip >= 0 && fadeDuration > 0 && fadeElapsed < fadeDuration; }
    void sampleClipPose(int clip, double time, LocalPose& out) const;
    void sampleLocalPose(LocalPose& out) const;
    void sampleBindPose(LocalPose& out) const;
    void stabilizeLightCollar(bool enable,const std::string& referenceClip="Idle1");
    void buildPalette(const LocalPose& pose, std::vector<float>& paletteOut) const;
    void samplePalette(std::vector<float>& paletteOut);
    const char* eventName(size_t i) const { return i < events.size() ? events[i].name.c_str() : ""; }

private:
    struct ActiveSound { uint64_t serial=0, generation=0; int clip=-1; uint32_t eventId=0; bool loopOnWrap=false, killOnStop=false; };
    std::vector<ActiveSound> activeSounds;
    uint64_t nextSoundSerial = 0, soundGeneration = 0, currentGeneration = 0, previousGeneration = 0, currentLoopPass = 0, previousLoopPass = 0;
    const ActionTrack* previousTrack = nullptr;
    std::unordered_set<uint64_t> retiredGenerations;
    void triggerSound(const ActionEvent& e, int clip);
    void emitSoundStop(uint64_t serial);
    void retireGeneration(uint64_t generation);
    void stopLoopingSounds(uint64_t generation);
    void fireClipEvent(int clip, double clipTime);
    void fireRange(int clip, double fromExclusive, double toInclusive, bool wrapInclusive);
    void emitInstanceSignal(uint8_t kind,const ActionTrack* sourceTrack,int clip,uint64_t generation,uint32_t eventIndex=UINT32_MAX);
    void fireClientEventsFor(const ActionTrack* sourceTrack,int clip,uint64_t generation,uint64_t loopPass,double from,double to,bool allowSound);
    void fireClipEventFor(const ActionTrack* sourceTrack,int clip,uint64_t generation,uint64_t loopPass,double clipTime,bool allowSound);
    void fireRangeFor(const ActionTrack* sourceTrack,int clip,uint64_t generation,uint64_t loopPass,double fromExclusive,double toInclusive,bool wrapInclusive,bool allowSound);
    void fireInstanceEnds(const ActionTrack* sourceTrack,int clip,uint64_t generation,double from,double to);
    double stepOne(int& clip, double& time, double dt, bool loopClip, double localSpeed, bool& finishedOut, bool deliverEvents,
                   const ActionTrack* sourceTrack,uint64_t generation,uint64_t& loopPass,bool primaryTimeline);
};
