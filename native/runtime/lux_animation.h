#pragma once
#include "lux_assets.h"
#include "lux_math.h"
#include <cstdint>
#include <string>
#include <vector>

struct AnimEvent {
    std::string name;
    int clipIndex = -1;
    double clipTime = 0.0;
    double wallTime = 0.0;
};

struct LocalPose {
    std::vector<float> t, r, s; // n*3, n*4, n*3
    void resize(uint32_t n) { t.resize(n * 3); r.resize(n * 4); s.resize(n * 3); }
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
    void fireClipEvent(int clip, double clipTime);
    void fireRange(int clip, double fromExclusive, double toInclusive, bool wrapInclusive);
    double stepOne(int& clip, double& time, double dt, bool loopClip, double localSpeed, bool& finishedOut, bool deliverEvents);
};
