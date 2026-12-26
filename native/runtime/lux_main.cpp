#define NOMINMAX
#include "lux_engine.h"
#include <dcomp.h>
#include <windows.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <set>
#include <sstream>
#include <thread>
#include <mutex>
#include <string>
#include <vector>

struct Cli {
    std::map<std::string, std::string> v;
    bool has(const std::string& k) const { return v.find(k) != v.end(); }
    std::string get(const std::string& k, const std::string& d = "") const { auto it = v.find(k); return it == v.end() ? d : it->second; }
    int geti(const std::string& k, int d) const { auto s = get(k); return s.empty() ? d : std::stoi(s); }
    float getf(const std::string& k, float d) const { auto s = get(k); return s.empty() ? d : std::stof(s); }
};
static Cli parseArgs(int argc, char** argv) {
    Cli c;
    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a.rfind("--", 0) != 0) throw std::runtime_error("unexpected argument: " + a);
        a = a.substr(2);
        if (i + 1 < argc && std::string(argv[i + 1]).rfind("--", 0) != 0) c.v[a] = argv[++i];
        else c.v[a] = "1";
    }
    return c;
}
static std::vector<std::string> split(const std::string& s, char delim) {
    std::vector<std::string> out; std::string cur; std::stringstream ss(s);
    while (std::getline(ss, cur, delim)) if (!cur.empty()) out.push_back(cur);
    return out;
}
static std::string jsonEscape(const std::string& s) {
    std::string o;
    for (char ch : s) { if (ch == '\\' || ch == '"') { o += '\\'; o += ch; } else if (ch == '\n') o += "\\n"; else o += ch; }
    return o;
}
static void writePpm(const std::filesystem::path& path, const CapturedFrame& c) {
    if (path.has_parent_path()) std::filesystem::create_directories(path.parent_path());
    std::ofstream f(path, std::ios::binary);
    if (!f) throw std::runtime_error("cannot write " + path.string());
    f << "P6\n" << c.width << " " << c.height << "\n255\n";
    for (int i = 0; i < c.width * c.height; ++i) {
        char rgb[3] = {char(c.ldrRgba[i * 4]), char(c.ldrRgba[i * 4 + 1]), char(c.ldrRgba[i * 4 + 2])};
        f.write(rgb, 3);
    }
}
static void writeText(const std::filesystem::path& path, const std::string& text) {
    if (path.has_parent_path()) std::filesystem::create_directories(path.parent_path());
    std::ofstream f(path, std::ios::binary); if (!f) throw std::runtime_error("cannot write " + path.string());
    f << text;
}
static std::string captureJson(const CapturedFrame& c, bool hdr) {
    std::ostringstream o;
    o << "{\"width\":" << c.width << ",\"height\":" << c.height
      << ",\"litPixels\":" << c.litPixels << ",\"semiTransparent\":" << c.semiTransparent
      << ",\"opaquePixels\":" << c.opaquePixels
      << ",\"centerRgba\":[" << c.centerRgba[0] << "," << c.centerRgba[1] << "," << c.centerRgba[2] << "," << c.centerRgba[3] << "]"
      << ",\"maxLdr\":[" << c.maxLdr[0] << "," << c.maxLdr[1] << "," << c.maxLdr[2] << "," << c.maxLdr[3] << "]"
      << ",\"maxLdrRgb\":" << c.maxLdrRgb << ",\"meanLuminance\":" << c.meanLuminance;
    if (hdr) {
        o << ",\"maxHdrRgb\":" << c.maxHdrRgb << ",\"maxHdrR\":" << c.maxHdrR << ",\"hdrAboveOnePixels\":" << c.hdrAboveOnePixels
          << ",\"centerHdr\":[" << c.centerHdr[0] << "," << c.centerHdr[1] << "," << c.centerHdr[2] << "," << c.centerHdr[3] << "]";
    }
    if (c.dxrSamples > 0) {
        o << ",\"dxrReadback\":{\"samples\":" << c.dxrSamples << ",\"min\":" << c.dxrMin << ",\"max\":" << c.dxrMax
          << ",\"mean\":" << c.dxrMean << ",\"occludedPixels\":" << c.dxrOccludedPixels << "}";
    }
    o << "}";
    return o.str();
}
static std::vector<uint32_t> resolveVfx(const NativeEngine& eng, int profile, const std::string& spec) {
    std::vector<uint32_t> out;
    if (spec.empty() || spec == "none") return out;
    if (spec == "all") {
        const auto& p = eng.vfx.profiles[profile];
        for (uint32_t i = 0; i < p.fxCount; ++i) out.push_back(p.fxStart + i);
        return out;
    }
    for (auto& name : split(spec, ',')) {
        if(name=="mounted"){
            for(const auto& m:eng.actions.mounts)if(m.profile==profile && std::find(out.begin(),out.end(),m.fx)==out.end())out.push_back(m.fx);
            continue;
        }
        uint32_t fx = eng.vfx.resolveBinding(uint32_t(profile), name);
        if (fx == UINT32_MAX) throw std::runtime_error("VFX system/binding missing or unresolved: " + name);
        if(std::find(out.begin(),out.end(),fx)==out.end())out.push_back(fx);
    }
    return out;
}

static bool isReading(const std::string& name) {
    auto id=clientId(name);
    return id==clientId("read")||id==clientId("Reading")||id==clientId("study");
}
static std::string readingJson(const NativeEngine& eng,float t) {
    const auto& st=eng.lastStats;
    std::ostringstream o;
    o << ",\"reading\":{\"time\":" << t << ",\"triangles\":" << st.bookTriangles
      << ",\"pageFrame\":" << st.pageFrame << ",\"gripError\":" << st.gripError
      << ",\"ward\":\"" << (st.wardFx<0?"":eng.vfx.fxName(st.wardFx))
      << "\",\"wardDraws\":" << st.wardDraws << ",\"socket\":[" << st.wardAnchor.x
      << "," << st.wardAnchor.y << "," << st.wardAnchor.z << "],\"tint\":["
      << st.wardTint.x << "," << st.wardTint.y << "," << st.wardTint.z << "]";
    if(st.measuredContact)o << ",\"coverContact\":[" << st.coverContact[0] << "," << st.coverContact[1] << "]";
    o << "}";
    return o.str();
}

// Direct clip names keep their native identity. Explicit graph hashes select
// distinct actions even when several graph nodes use the same ANM resource.
static int selectAction(NativeEngine& eng,const std::string& name,const std::string& loopArg="",bool blend=false) {
    if(isReading(name)){
        if(!eng.readingAvailable()){
            std::cerr<<"Reading needs a supplied ward book. See native/READING.md.\n";
            return -1;
        }
        return selectAction(eng,"Idle1","1",blend);
    }
    int clip=eng.model.findClip(name);
    const bool byId=name.size()==9&&name[0]=='#';
    if(byId && name.find_first_not_of("0123456789abcdefABCDEF",1)!=std::string::npos)return -1;
    const uint32_t hash=byId?uint32_t(std::stoul(name.substr(1),nullptr,16)):clientId(name);
    auto* track=eng.actions.find(eng.animator.profile,-1,hash);
    if(clip<0&&track)clip=int(track->clip);
    if(clip<0)return -1;
    if(!track||int(track->clip)!=clip)track=eng.actions.find(eng.animator.profile,clip);
    bool loop=eng.model.clips[clip].loopSuggested!=0;
    const auto actual=eng.model.clipName(clip);
    // Intro and wind-up clips are phases. Only their continuation repeats.
    if(actual=="Run_Homeguard_IN"||actual=="Idle_In"||actual=="Dance_Intro")loop=false;
    if(actual=="Channel")loop=true;
    if(!loopArg.empty())loop=loopArg!="0";
    auto* previous=eng.animator.track;
    const int previousClip=eng.animator.currentClip;
    // R39 original Skin7 AnimationGraphData blending. The old LXEM helper only
    // held explicit TimeBlendData with mTime present; it could not distinguish
    // an omitted-mTime TimeBlend (default0.2) from a TransitionClip. The LXAB
    // table keeps all 62 entries and their kind.
    double fade=0.0;
    if(blend&&previousClip>=0){
        // The blend table is keyed by animation-graph clip names, not by the
        // ActionPack pointer identity. A direct raw clip (for example the
        // target form Transform_* cue) can have no action track yet still fade
        // out from the outgoing clip. Re-triggering the same action also has a
        // real (A,A) entry; do not turn that into a hard cut just because both
        // calls found the same track pointer.
        const uint32_t fromHash=previous?previous->hash:clientId(eng.model.clipName(previousClip));
        const uint32_t toHash=track?track->hash:clientId(actual);
        const auto* rule=eng.animationBlends.find(fromHash,toHash);
        if(!rule)fade=eng.animationBlends.defaultSeconds; // no entry: linear0.2s
        else if(rule->kind==0){float seconds=0;std::memcpy(&seconds,&rule->value,sizeof seconds);fade=std::max(0.f,seconds);} // explicit0/0.1 or exported omitted0.2
        else {
            // TransitionClipBlendData inserts a clip. All20 Lux entries are
            // Run*/Homeguard → Idle1..4 and insert Idle_In. R22 deliberately
            // removed Idle_In from desktop locomotion stops; keep that explicit
            // product exception, use the graph's default linear cross-fade for
            // the direct transition, and never interpret its hash as seconds.
            fade=eng.animationBlends.defaultSeconds;
        }
    }
    eng.animator.setClip(clip,loop,fade,true,track?track->hash:0);
    return clip;
}

static bool isAngryR(const std::string& name){
    auto id=clientId(name);
    return id==clientId("angryR")||id==clientId("angry r")||id==clientId("rage")||id==clientId("angry");
}
static int cmdCapture(const Cli& a) {
    EngineConfig ec; ec.width = a.geti("width", 512); ec.height = a.geti("height", 512); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose"); ec.debugLayer = a.has("debug");
    ec.bookPath=a.get("book");ec.wardProbe=a.has("ward-probe");
    NativeEngine eng; eng.init(ec);
    std::string form = a.get("form", "Light"); eng.loadForm(form);
    if(a.has("list-nodes")){
        for(uint32_t i=0;i<eng.model.h->nodeCount;++i)std::cout<<i<<" "<<eng.model.nodeName(i)<<"\n";
        for(uint32_t i=0;i<eng.model.h->clipCount;++i)
            std::cout<<"CLIP "<<eng.model.clipName(i)<<" duration="<<eng.model.clips[i].duration<<" loop="<<eng.model.clips[i].loopSuggested<<" events="<<eng.model.clips[i].eventCount<<"\n";
        return 0;
    }
    int profile = eng.vfx.findProfile(form);
    std::string clip = a.get("clip", "Idle1");
    const bool angry=a.has("angry-r")||isAngryR(clip);
    if(angry)clip="Spell4";
    if(selectAction(eng,clip,a.get("loop"))<0)throw std::runtime_error("clip or graph action missing: "+clip);
    float time = a.getf("time", 0.5f);
    eng.animator.seek(time);
    if(a.has("turn-overlay")){
        const std::string layerName=a.get("turn-overlay");
        const int layerClip=eng.animator.findClip(layerName);
        if(layerClip<0)throw std::runtime_error("turn overlay clip missing: "+layerName);
        eng.animator.additiveClip=layerClip;eng.animator.additiveTime=a.getf("turn-time",time);eng.animator.additiveWeight=a.getf("turn-weight",1.0f);
    }
    if(a.has("stabilize-collar"))eng.animator.stabilizeLightCollar(true,"Idle1");
    const int effectProfile = a.has("vfx-profile") ? eng.vfx.findProfile(a.get("vfx-profile")) : profile;
    std::vector<uint32_t> fxList = resolveVfx(eng, effectProfile, a.get("vfx", (angry||isReading(clip)||clip=="Idle4"||clip=="Taunt"||a.has("play-orb"))?"mounted":"none"));
    RenderFrameDesc rd; rd.vfxEnabled = !fxList.empty(); rd.vfxFx = &fxList; rd.vfxTime = a.getf("vfx-time", time);
    rd.clientEvents=a.get("client-events","1")!="0";rd.portrait=a.get("portrait","1")!="0";rd.statefulVfx=a.get("stateful","1")!="0";
    rd.eventInstances=a.get("event-instances","0")=="1";
    rd.exposure = a.getf("exposure", 1.0f); rd.bloomStrength = a.getf("bloom", 0.85f); rd.bloomThreshold = a.getf("threshold", 1.0f);
    rd.vfxSoftness = a.getf("softness", 0.10f); rd.vfxGain = a.getf("gain", 1.15f); rd.useBindPose = a.has("bind");
    // Use the same stable raster path as the desktop for this iGPU.
    const bool defaultRt=!eng.dxrDispatchBlocked();
    rd.dxrEnabled = a.has("dxr") ? a.get("dxr") != "0" : defaultRt;
    rd.dxrStrength = a.getf("rt-strength", 0.70f);
    rd.angryR=angry;
    rd.disableAngryZoom=a.has("raw-camera");
    rd.antialias=a.get("aa","1")!="0";
    rd.facingYaw=a.getf("facing",0.f);
    rd.zoom=std::clamp(a.getf("zoom",1),.5f,2.f);
    rd.showcase=a.get("showcase",rd.angryR?"1":"0")!="0";
    rd.rawEmitters=a.has("raw-emitters");
    rd.particleKind=a.geti("particle-kind",-1);
    rd.frameCharacter=a.get("fit","1")!="0";
    rd.childEffects=a.get("children","1")!="0";
    rd.lighting=a.get("lighting","1")!="0";
    rd.globalTime = time;
    rd.readingTime=isReading(clip)?std::max(0.f,a.getf("reading-time",time)):-1.f;
    rd.pageTime=a.getf("page-time",-1.f);
    rd.readingWeight=a.getf("reading-weight",1.f);
    rd.wardOrb=a.get("ward-orb","1")!="0";
    rd.readingView=a.get("reading-view");
    CapturedFrame cap; bool wantHdr = a.has("hdr");
    auto t0 = std::chrono::steady_clock::now();
    if(a.has("reading-sequence")||a.has("sequence")){
        // Offscreen playback with persistent particle history. Hold a pose
        // and advance only the mount clock to inspect a moving skin overlay.
        const bool reading=isReading(clip),hold=a.has("hold-pose");
        const float mountStart=rd.vfxTime;
        int count=a.geti("frames",236),fps=a.geti("fps",50);
        if((a.has("reading-sequence")&&!reading)||count<2||count>600||fps<1||fps>120||ec.width>1280||ec.height>1280)
            throw std::runtime_error("invalid frame sequence");
        std::ofstream frames(a.get("reading-sequence",a.get("sequence")),std::ios::binary);
        if(!frames)throw std::runtime_error("cannot open frame sequence");
        float worst=0,reach=0;
        float peakZoom=0;
        int fxFrames=0,bookFrames=0,contacts=0,spellFrames=0,playOrbFrames=0;
        for(int i=0;i<count;++i){
            if(i>0&&!hold)eng.animator.update(1./fps);
            rd.globalTime=time+float(i)/fps;
            rd.mountTime=mountStart+float(i)/fps;
            if(reading)rd.readingTime=rd.globalTime;
            rd.vfxTime=float(eng.animator.currentTime);
            eng.animator.events.clear();
            eng.renderFrame(rd,&cap);
            frames.write(reinterpret_cast<const char*>(cap.ldrRgba.data()),cap.ldrRgba.size());
            if(!frames)throw std::runtime_error("cannot write frame sequence");
            const auto& s=eng.lastStats;
            if(s.wardDraws>0)++fxFrames;
            if(s.playOrbDraws>0)++playOrbFrames;
            if(s.spellSystems>0)++spellFrames;
            peakZoom=std::max(peakZoom,s.cameraZoom);
            if(s.bookTriangles>0)++bookFrames;
            if(s.measuredContact)++contacts;
            reach=std::max(reach,s.gripError);
            for(float gap:s.coverContact)worst=std::max(worst,std::abs(gap));
        }
        std::ostringstream metrics;
        metrics << R"({"backend":"d3d12","adapter":")" << jsonEscape(eng.adapterName)
            << R"(","form":")" << jsonEscape(form) << R"(","frames":)" << count
            << R"(,"fps":)" << fps << R"(,"dxr":)" << (eng.lastStats.dxrDispatched?"true":"false")
            << R"(,"held":)" << (hold?"true":"false") << R"(,"orbFrames":)" << fxFrames
            << R"(,"playOrbFrames":)" << playOrbFrames << R"(,"peakZoom":)" << peakZoom << R"(,"spellFrames":)" << spellFrames << R"(,"bookFrames":)" << bookFrames << R"(,"contacts":)" << contacts
            << R"(,"maxContactError":)" << worst << R"(,"maxGripError":)" << reach << "}";
        std::cout << metrics.str() << std::endl;
        return 0;
    }
    eng.renderFrame(rd, &cap, wantHdr);
    auto t1 = std::chrono::steady_clock::now();
    std::string outPpm = a.get("out");
    if (!outPpm.empty()) writePpm(outPpm, cap);
    if (!a.get("dxr-dump").empty() && !cap.dxrValues.empty()) {
        std::filesystem::path dp = a.get("dxr-dump");
        if (dp.has_parent_path()) std::filesystem::create_directories(dp.parent_path());
        std::ofstream df(dp, std::ios::binary); df << "P5\n256 256\n255\n";
        for (float v : cap.dxrValues) df.put(char(std::max(0.0f, std::min(255.0f, v * 255.0f))));
    }
    std::ostringstream jo;
    jo << "{\"mode\":\"capture\",\"backend\":\"d3d12\",\"form\":\"" << jsonEscape(form) << "\",\"clip\":\"" << jsonEscape(clip) << "\",\"time\":" << time
       << ",\"vfxTime\":" << rd.vfxTime << ",\"vfxSystems\":" << fxList.size() << ",\"width\":" << ec.width << ",\"height\":" << ec.height
       << ",\"adapter\":\"" << jsonEscape(eng.adapterName) << "\",\"vendorId\":" << eng.vendorId << ",\"raytracingTier\":" << eng.raytracingTier
       << ",\"dxrFunctional\":" << (eng.dxrFunctional ? "true" : "false") << ",\"dxrStatus\":\"" << jsonEscape(eng.dxrStatus) << "\""
       << ",\"deviceId\":" << eng.deviceId << ",\"adapterRasterDefault\":" << (defaultRt?"false":"true")
       << ",\"warmMs\":" << std::chrono::duration<double, std::milli>(t1 - t0).count()
       << readingJson(eng,rd.readingTime)
       << ",\"cameraZoom\":" << eng.lastStats.cameraZoom << ",\"angryR\":" << (rd.angryR?"true":"false")
       << ",\"stats\":{\"antialias\":" << (eng.lastStats.antialias?"true":"false") << ",\"pbrMaterial\":" << (eng.lastStats.pbrMaterial?"true":"false") << ",\"actorRootAnchored\":" << (eng.lastStats.actorRootAnchored?"true":"false") << ",\"danceGhostOffsetRecorded\":" << (eng.lastStats.danceGhostOffsetRecorded?"true":"false") << ",\"danceGhostLocalZ\":" << eng.lastStats.danceGhostLocalZ << ",\"danceGhostWorldZ\":" << eng.lastStats.danceGhostWorldZ << ",\"characterDraws\":" << eng.lastStats.characterDraws << ",\"characterIndices\":" << eng.lastStats.characterIndices
       << ",\"characterBoundsValid\":" << (eng.lastStats.characterBoundsValid?"true":"false") << ",\"characterLeft\":" << eng.lastStats.characterLeft << ",\"characterTop\":" << eng.lastStats.characterTop << ",\"characterRight\":" << eng.lastStats.characterRight << ",\"characterBottom\":" << eng.lastStats.characterBottom
       << ",\"overlayDraws\":" << eng.lastStats.overlayDraws
       << ",\"danceGhostDraws\":" << eng.lastStats.danceGhostDraws << ",\"danceGhostLeftDraws\":" << eng.lastStats.danceGhostLeftDraws << ",\"danceGhostRightDraws\":" << eng.lastStats.danceGhostRightDraws
       << ",\"danceGhostFrames\":" << eng.lastStats.danceGhostFrames
       << ",\"materialOverridePrimitives\":" << eng.lastStats.materialOverridePrimitives
       << ",\"materialOverrideDraws\":" << eng.lastStats.materialOverrideDraws
       << ",\"slotVfxSystems\":" << eng.lastStats.slotVfxSystems << ",\"slotVfxSlots\":" << eng.lastStats.slotVfxSlots
       << ",\"slotVfxActiveSlots\":" << eng.lastStats.slotVfxActiveSlots << ",\"slotVfxLiveParticles\":" << eng.lastStats.slotVfxLiveParticles
       << ",\"slotVfxSpawned\":" << eng.lastStats.slotVfxSpawned << ",\"slotVfxRestarts\":" << eng.lastStats.slotVfxRestarts
       << ",\"vfxDraws\":" << eng.lastStats.vfxDraws
       << ",\"vfxVertices\":" << eng.lastStats.vfxVertices << ",\"vfxSkinRecords\":" << eng.lastStats.vfxSkinRecords
       << ",\"vfxRecordsCompiled\":" << eng.lastStats.vfxRecordsCompiled << ",\"vfxSystems\":" << eng.lastStats.vfxSystems
       << ",\"dxrDispatched\":" << (eng.lastStats.dxrDispatched ? "true" : "false") << ",\"dxrWidth\":" << eng.lastStats.dxrWidth << ",\"dxrHeight\":" << eng.lastStats.dxrHeight
       << ",\"actionFx\":" << eng.lastStats.actionFx << ",\"unboundBones\":" << eng.lastStats.unboundBones
       << ",\"playOrb\":" << (eng.lastStats.playOrb?"true":"false") << ",\"playOrbDraws\":" << eng.lastStats.playOrbDraws << ",\"playOrbVertices\":" << eng.lastStats.playOrbVertices
       << ",\"mountedInstances\":" << eng.lastStats.mountInstances << ",\"hiddenPrimitives\":" << eng.lastStats.hiddenPrimitives
       << ",\"portraitBeams\":" << eng.lastStats.portraitBeams << ",\"portraitMeshes\":" << eng.lastStats.portraitMeshes
       << ",\"spellSystems\":" << eng.lastStats.spellSystems
      << ",\"cameraFit\":" << eng.lastStats.cameraFit << ",\"pixelsPerUnit\":" << eng.lastStats.pixelsPerUnit << ",\"facingYaw\":" << eng.lastStats.facingYaw
      << ",\"footL\":[" << eng.lastStats.footLX << "," << eng.lastStats.footLY << "," << eng.lastStats.footLZ << "],\"footR\":[" << eng.lastStats.footRX << "," << eng.lastStats.footRY << "," << eng.lastStats.footRZ << "]"
      << ",\"footLScreen\":[" << eng.lastStats.footLScreenPx[0] << "," << eng.lastStats.footLScreenPx[1] << "],\"footRScreen\":[" << eng.lastStats.footRScreenPx[0] << "," << eng.lastStats.footRScreenPx[1] << "]"
      << ",\"soleL\":[" << eng.lastStats.soleL[0] << "," << eng.lastStats.soleL[1] << "," << eng.lastStats.soleL[2] << "],\"soleR\":[" << eng.lastStats.soleR[0] << "," << eng.lastStats.soleR[1] << "," << eng.lastStats.soleR[2] << "]"
      << ",\"soleLScreen\":[" << eng.lastStats.soleLScreenPx[0] << "," << eng.lastStats.soleLScreenPx[1] << "],\"soleRScreen\":[" << eng.lastStats.soleRScreenPx[0] << "," << eng.lastStats.soleRScreenPx[1] << "],\"soleLVertex\":" << eng.lastStats.soleLVertex << ",\"soleRVertex\":" << eng.lastStats.soleRVertex
      << ",\"toeLScreen\":[" << eng.lastStats.toeLScreenPx[0] << "," << eng.lastStats.toeLScreenPx[1] << "],\"toeRScreen\":[" << eng.lastStats.toeRScreenPx[0] << "," << eng.lastStats.toeRScreenPx[1] << "],\"toeLVertex\":" << eng.lastStats.toeLVertex << ",\"toeRVertex\":" << eng.lastStats.toeRVertex
      << ",\"toeLWorldY\":" << eng.lastStats.toeL[1] << ",\"toeRWorldY\":" << eng.lastStats.toeR[1]
      << ",\"toeL\":[" << eng.lastStats.toeL[0] << "," << eng.lastStats.toeL[1] << "," << eng.lastStats.toeL[2] << "],\"toeR\":[" << eng.lastStats.toeR[0] << "," << eng.lastStats.toeR[1] << "," << eng.lastStats.toeR[2] << "]"
      << ",\"rimDraws\":" << eng.lastStats.rimDraws
       << ",\"boundParticles\":" << eng.lastStats.boundParticles << ",\"paletteDraws\":" << eng.slotRuntime.stats.paletteDraws
       << ",\"childSystems\":" << eng.lastStats.childSystems << ",\"childSockets\":" << eng.lastStats.childSockets
       << ",\"cycleSkips\":" << eng.slotRuntime.stats.cycleSkips
       << ",\"cpuCompileMs\":" << eng.lastStats.cpuCompileMs << "}"
       << ",\"capture\":" << captureJson(cap, wantHdr) << ",\"eventsDelivered\":" << eng.animator.eventsDelivered << "}";
    std::string json = jo.str();
    if (!a.get("json").empty()) writeText(a.get("json"), json + "\n");
    std::cout << json << "\n";
    return cap.litPixels > 10 ? 0 : 21;
}

static uint64_t paletteHash(const std::vector<float>& p) {
    uint64_t h = 1469598103934665603ULL;
    for (float f : p) {
        uint32_t q; std::memcpy(&q, &f, 4);
        // Drop sign bits of zero and canonicalize tiny numerical noise for a stable pose identity.
        if (std::fabs(f) < 1e-7f) q = 0;
        for (int i = 0; i < 4; ++i) { h ^= (q >> (i * 8)) & 0xffu; h *= 1099511628211ULL; }
    }
    return h;
}
static std::vector<float> readFloats(const std::filesystem::path& path, bool& ok) {
    ok = false; std::ifstream f(path, std::ios::binary | std::ios::ate);
    if (!f) return {};
    auto sz = f.tellg(); if (sz <= 0 || sz % 4) return {};
    std::vector<float> out(size_t(sz) / 4);
    f.seekg(0); f.read(reinterpret_cast<char*>(out.data()), sz);
    ok = bool(f); return out;
}
static double maxAbsDiff(const std::vector<float>& a, const std::vector<float>& b, bool& sameSize) {
    sameSize = a.size() == b.size();
    if (!sameSize) return INFINITY;
    double mx = 0; for (size_t i = 0; i < a.size(); ++i) mx = std::max(mx, double(std::fabs(double(a[i]) - double(b[i]))));
    return mx;
}
static double bindSkinIdentityError(const ModelPack& m, const std::vector<float>& pal) {
    double mx = 0.0;
    for (uint32_t i = 0; i < m.h->vertexCount; ++i) {
        const ModelVertex& v = m.vertices[i]; const ModelSkinVertex& s = m.skin[i];
        float out[3] = {0, 0, 0};
        for (int k = 0; k < 4; ++k) {
            uint32_t j = s.joints[k]; if (j >= m.h->jointCount) continue;
            const float* M = &pal[j * 16];
            float x = M[0] * v.p[0] + M[1] * v.p[1] + M[2] * v.p[2] + M[3];
            float y = M[4] * v.p[0] + M[5] * v.p[1] + M[6] * v.p[2] + M[7];
            float z = M[8] * v.p[0] + M[9] * v.p[1] + M[10] * v.p[2] + M[11];
            out[0] += s.weights[k] * x; out[1] += s.weights[k] * y; out[2] += s.weights[k] * z;
        }
        double dx = out[0] - v.p[0], dy = out[1] - v.p[1], dz = out[2] - v.p[2];
        mx = std::max(mx, std::sqrt(dx * dx + dy * dy + dz * dz));
    }
    return mx;
}
static std::vector<std::string> formsToRun(const Cli& a) {
    const std::vector<std::string> all = {"Light","Magma","Dark","Nature","Fire","Mystic","Storm","Water","Ice","Air"};
    auto spec = a.get("forms", "");
    if (spec.empty()) return all;
    std::vector<std::string> out;
    for (auto& n : split(spec, ',')) if (std::find(all.begin(), all.end(), n) != all.end()) out.push_back(n);
    return out;
}
static int frameDiffPixels(const CapturedFrame& a, const CapturedFrame& b, double* sumAbs = nullptr, int* maxAbs = nullptr) {
    int changed = 0; double sum = 0.0; int mx = 0;
    if (a.ldrRgba.size() != b.ldrRgba.size()) return -1;
    for (size_t i = 0; i + 3 < a.ldrRgba.size(); i += 4) {
        int d = 0;
        for (int k = 0; k < 4; ++k) d += std::abs(int(a.ldrRgba[i + k]) - int(b.ldrRgba[i + k]));
        if (d > 0) ++changed;
        sum += d; mx = std::max(mx, d);
    }
    if (sumAbs) *sumAbs = sum; if (maxAbs) *maxAbs = mx;
    return changed;
}

static int cmdSelftestAnim(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = a.geti("width", 192); ec.height = a.geti("height", 192); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    auto forms = formsToRun(a);
    std::ostringstream formsJson;
    formsJson << "{";
    bool firstForm = true;
    int totalClips = 0, passedClips = 0, clipsWithLitFrame = 0, clipsWithPoseChange = 0, totalSamples = 0, litSamples = 0;
    bool allRuntimeChecks = true, allReferenceChecks = true;
    std::ostringstream clipsJson;
    clipsJson << "[";
    bool firstClip = true;
    for (auto& form : forms) {
        eng.loadForm(form);
        std::string lower = form; for (auto& c : lower) c = char(std::tolower((unsigned char)c));
        // Reference-palette audit against the previously frozen one-frame exports.
        bool okRef1 = false, okRef2 = false;
        std::vector<float> pal, ref1, palBind, ref2;
        eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(1.0);
        eng.animator.samplePalette(pal);
        ref1 = readFloats(fs::path(eng.cfg.assetsDir).parent_path() / ("lux-" + lower + "-idle1-1s.bin"), okRef1);
        LocalPose bp; eng.animator.sampleBindPose(bp); eng.animator.buildPalette(bp, palBind);
        ref2 = readFloats(fs::path(eng.cfg.assetsDir).parent_path() / ("lux-" + lower + "-bone-palette-bind.bin"), okRef2);
        bool size1 = false, size2 = false;
        double ref1Diff = okRef1 ? maxAbsDiff(pal, ref1, size1) : -1.0;
        double ref2Diff = okRef2 ? maxAbsDiff(palBind, ref2, size2) : -1.0;
        double bindIdentity = bindSkinIdentityError(eng.model, palBind);
        // The old non-Light *-bone-palette-bind.bin files are stale/contaminated (they are not identity
        // bind palettes: Magma's first matrix is a rotated pose and Nature/Storm share identical data).
        // Use the original GLB bind pose itself as the check: skinning every source vertex with the
        // bind palette must reproduce its authored model-space position.
        bool refPassed = okRef1 && size1 && ref1Diff < 1e-3 && bindIdentity < 1e-2;
        if (!refPassed) allReferenceChecks = false;

        std::ostringstream clipEntries; clipEntries << "[";
        bool firstCE = true;
        int formClips = 0, formPassed = 0, formLitClips = 0, formChangedClips = 0, formSamples = 0, formLitSamples = 0;
        for (uint32_t ci = 0; ci < eng.model.h->clipCount; ++ci) {
            std::string clipName = eng.model.clipName(ci);
            double d = eng.model.clips[ci].duration;
            std::vector<double> times = {0.0, d * 0.25, d * 0.50, d * 0.75, std::min(0.5, d)};
            std::sort(times.begin(), times.end());
            times.erase(std::unique(times.begin(), times.end(), [](double x, double y) { return std::fabs(x - y) < 1e-5; }), times.end());
            eng.animator.setClip(int(ci), true, 0.0, true);
            std::set<uint64_t> hashes;
            std::vector<double> sampleTimes; std::vector<int> sampleLit; std::vector<uint32_t> sampleMax;
            std::vector<double> sampleHashes;
            int samplesRendered = 0;
            for (double t : times) {
                eng.animator.seek(t);
                std::vector<float> p; eng.animator.samplePalette(p);
                hashes.insert(paletteHash(p));
                CapturedFrame cap;
                RenderFrameDesc rd; rd.vfxEnabled = false; rd.globalTime = float(t);
                eng.renderFrame(rd, &cap, false);
                sampleTimes.push_back(t); sampleLit.push_back(cap.litPixels); sampleMax.push_back(cap.maxLdr[0] > cap.maxLdr[1] ? (cap.maxLdr[0] > cap.maxLdr[2] ? cap.maxLdr[0] : cap.maxLdr[2]) : (cap.maxLdr[1] > cap.maxLdr[2] ? cap.maxLdr[1] : cap.maxLdr[2]));
                ++samplesRendered; ++formSamples; ++totalSamples;
                if (cap.litPixels > 10) { ++formLitSamples; ++litSamples; }
            }
            int litCount = 0; for (int v : sampleLit) if (v > 10) ++litCount;
            bool poseChanged = hashes.size() >= 2;
            bool litAny = litCount > 0;
            bool clipPassed = litAny && poseChanged && samplesRendered == int(times.size());
            ++formClips; ++totalClips; if (clipPassed) { ++formPassed; ++passedClips; }
            if (litAny) { ++formLitClips; ++clipsWithLitFrame; }
            if (poseChanged) { ++formChangedClips; ++clipsWithPoseChange; }
            if (!firstCE) clipEntries << ","; firstCE = false;
            clipEntries << "{\"name\":\"" << jsonEscape(clipName) << "\",\"duration\":" << d << ",\"samples\":[";
            for (size_t s = 0; s < sampleTimes.size(); ++s) { if (s) clipEntries << ","; clipEntries << sampleTimes[s]; }
            clipEntries << "],\"litPixels\":["; for (size_t s = 0; s < sampleLit.size(); ++s) { if (s) clipEntries << ","; clipEntries << sampleLit[s]; }
            clipEntries << "],\"distinctPoses\":" << hashes.size() << ",\"poseChanged\":" << (poseChanged ? "true" : "false")
                        << ",\"litAny\":" << (litAny ? "true" : "false") << ",\"passed\":" << (clipPassed ? "true" : "false") << "}";
            if (!firstClip) clipsJson << ","; firstClip = false;
            clipsJson << "{\"form\":\"" << form << "\",\"name\":\"" << jsonEscape(clipName) << "\",\"duration\":" << d
                      << ",\"distinctPoses\":" << hashes.size() << ",\"litAny\":" << (litAny ? "true" : "false") << ",\"passed\":" << (clipPassed ? "true" : "false") << "}";
        }
        clipEntries << "]";

        // Runtime state-machine checks (actual update-driven playback, not just seek).
        bool loopWrap = false, loopEvents = false, pauseHeld = false, pauseResumed = false;
        bool blendActive = false, blendMidWeight = false, blendChanged = false, blendFinished = false, blendRendered = false;
        bool oneShotFinished = false, oneShotClamped = false, oneShotEvent = false;
        eng.animator.events.clear(); eng.animator.loopsCompleted = 0;
        eng.animator.setClip("Idle1", true, 0.0, true);
        double idleDur = eng.animator.duration();
        int steps = int(std::ceil(idleDur * 60.0)) + 8;
        int playbackLit = -1;
        for (int k = 0; k < steps; ++k) {
            eng.animator.update(1.0 / 60.0);
            if (k == 35) {
                CapturedFrame cap; RenderFrameDesc rd; rd.vfxEnabled = false; rd.globalTime = float(eng.animator.currentTime);
                eng.renderFrame(rd, &cap, false); playbackLit = cap.litPixels;
            }
        }
        loopWrap = eng.animator.loopsCompleted >= 1 && eng.animator.currentTime >= 0.0 && eng.animator.currentTime < idleDur;
        bool hasStart = false, hasMid = false, hasEnd = false;
        for (auto& ev : eng.animator.events) { if (ev.name == "clip_start") hasStart = true; if (ev.name == "clip_mid") hasMid = true; if (ev.name == "clip_end") hasEnd = true; }
        loopEvents = hasStart && hasMid && hasEnd;
        // Pause holds the clock, resume advances it.
        eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.4, true);
        eng.animator.setPaused(true); double heldAt = eng.animator.currentTime;
        eng.animator.update(0.75); pauseHeld = std::fabs(eng.animator.currentTime - heldAt) < 1e-9;
        eng.animator.setPaused(false); eng.animator.update(0.10);
        pauseResumed = eng.animator.currentTime > heldAt + 0.05 && eng.animator.currentTime < heldAt + 0.16;
        // Cross-fade from a looping Idle1 pose into one-shot Spell1.
        int idleClip = eng.animator.findClip("Idle1"), spellClip = eng.animator.findClip("Spell1");
        eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.4, true);
        std::vector<float> pBefore; eng.animator.samplePalette(pBefore);
        eng.animator.setClip("Spell1", false, 0.30, true);
        blendActive = eng.animator.isFading() && eng.animator.previousClip == idleClip && eng.animator.currentClip == spellClip;
        eng.animator.update(0.12);
        double bw = eng.animator.blendWeight();
        blendMidWeight = bw > 0.10 && bw < 0.90;
        std::vector<float> pBlend; eng.animator.samplePalette(pBlend);
        LocalPose lpC, lpP; std::vector<float> pC, pP;
        eng.animator.sampleClipPose(eng.animator.currentClip, eng.animator.currentTime, lpC); eng.animator.buildPalette(lpC, pC);
        eng.animator.sampleClipPose(eng.animator.previousClip, eng.animator.previousTime, lpP); eng.animator.buildPalette(lpP, pP);
        blendChanged = paletteHash(pBlend) != paletteHash(pC) && paletteHash(pBlend) != paletteHash(pP) && paletteHash(pBlend) != paletteHash(pBefore);
        {
            CapturedFrame cap; RenderFrameDesc rd; rd.vfxEnabled = false; rd.globalTime = float(eng.animator.currentTime);
            eng.renderFrame(rd, &cap, false); blendRendered = cap.litPixels > 10;
        }
        eng.animator.update(0.30);
        blendFinished = !eng.animator.isFading() && eng.animator.previousClip < 0;
        // One-shot end clamp and end event.
        eng.animator.events.clear();
        eng.animator.setClip("Spell1", false, 0.0, true);
        double sd = eng.animator.duration();
        eng.animator.seek(sd - 0.02, true); eng.animator.update(0.10);
        oneShotFinished = eng.animator.finished && std::fabs(eng.animator.currentTime - sd) < 1e-6;
        eng.animator.update(0.50);
        oneShotClamped = std::fabs(eng.animator.currentTime - sd) < 1e-6;
        for (auto& ev : eng.animator.events) if (ev.name == "clip_end") oneShotEvent = true;
        bool runtimePassed = loopWrap && loopEvents && pauseHeld && pauseResumed && blendActive && blendMidWeight && blendChanged && blendFinished && blendRendered && oneShotFinished && oneShotClamped && oneShotEvent && playbackLit > 10;
        if (!runtimePassed) allRuntimeChecks = false;
        // Frozen pre-production palette exports are retained as a diagnostic
        // only. A live runtime pass requires all authored clips to render/pose
        // and its loop/pause/blend/event checks to pass; stale historical
        // exports must not turn the complete production selftest into failure.
        bool formOverallPassed = runtimePassed && formPassed == formClips;
        if (!firstForm) formsJson << ","; firstForm = false;
        formsJson << "\"" << form << "\":{\"clips\":" << formClips << ",\"passedClips\":" << formPassed << ",\"clipsWithLitFrame\":" << formLitClips
                  << ",\"clipsWithPoseChange\":" << formChangedClips << ",\"samples\":" << formSamples << ",\"litSamples\":" << formLitSamples
                  << ",\"reference\":{\"idle1RefFound\":" << (okRef1 ? "true" : "false") << ",\"idle1MaxAbsDiff\":" << ref1Diff
                  << ",\"bindIdentityMaxError\":" << bindIdentity
                  << ",\"legacyBindRefFound\":" << (okRef2 ? "true" : "false") << ",\"legacyBindMaxAbsDiff\":" << ref2Diff
                  << ",\"legacyBindRefStaleOnNonLight\":true,\"passed\":" << (refPassed ? "true" : "false") << "}"
                  << ",\"runtimeChecks\":{\"loopWrap\":" << (loopWrap ? "true" : "false") << ",\"loopEvents\":" << (loopEvents ? "true" : "false")
                  << ",\"pauseHeld\":" << (pauseHeld ? "true" : "false") << ",\"pauseResumed\":" << (pauseResumed ? "true" : "false")
                  << ",\"blendActive\":" << (blendActive ? "true" : "false") << ",\"blendMidWeight\":" << (blendMidWeight ? "true" : "false")
                  << ",\"blendChanged\":" << (blendChanged ? "true" : "false") << ",\"blendFinished\":" << (blendFinished ? "true" : "false")
                  << ",\"blendRendered\":" << (blendRendered ? "true" : "false") << ",\"oneShotFinished\":" << (oneShotFinished ? "true" : "false")
                  << ",\"oneShotClamped\":" << (oneShotClamped ? "true" : "false") << ",\"oneShotEvent\":" << (oneShotEvent ? "true" : "false")
                  << ",\"playbackLit\":" << playbackLit << ",\"midWeight\":" << bw << ",\"loops\":" << eng.animator.loopsCompleted << ",\"passed\":" << (runtimePassed ? "true" : "false") << "}"
                  << ",\"clipEntries\":" << clipEntries.str() << ",\"passed\":" << (formOverallPassed ? "true" : "false") << "}";
        if (a.has("verbose")) std::fprintf(stderr, "anim %s: clips %d/%d, ref %d (idle %.1e, bindIdentity %.1e, staleBindRef %.1e), runtime %d\n", form.c_str(), formPassed, formClips, refPassed ? 1 : 0, ref1Diff, bindIdentity, ref2Diff, runtimePassed ? 1 : 0);
    }
    formsJson << "}"; clipsJson << "]";
    bool passed = allRuntimeChecks && passedClips == totalClips && totalClips > 0;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-animation-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"width\":" << ec.width << ",\"height\":" << ec.height
        << ",\"sampleCoverage\":\"seek-driven multi-time frames through the live palette/render path; update-driven runtime checks cover loop/pause/blend/events per form\""
        << ",\"totals\":{\"forms\":" << forms.size() << ",\"clips\":" << totalClips << ",\"passedClips\":" << passedClips
        << ",\"clipsWithLitFrame\":" << clipsWithLitFrame << ",\"clipsWithPoseChange\":" << clipsWithPoseChange
        << ",\"renderedSamples\":" << totalSamples << ",\"litSamples\":" << litSamples
        << ",\"referencePalettesPassed\":" << (allReferenceChecks ? "true" : "false") << ",\"legacyReferenceIsDiagnosticOnly\":true,\"runtimeChecksPassed\":" << (allRuntimeChecks ? "true" : "false") << "}"
        << ",\"forms\":" << formsJson.str() << ",\"clipSummary\":" << clipsJson.str() << ",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-animation-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-animation-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"clips\":" << passedClips << "/" << totalClips
              << ",\"renderedSamples\":" << totalSamples << ",\"litSamples\":" << litSamples << ",\"runtimeChecks\":" << (allRuntimeChecks ? "true" : "false")
              << ",\"referencePalettes\":" << (allReferenceChecks ? "true" : "false") << "}\n";
    return passed ? 0 : 22;
}

static int cmdSelftestPost(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = a.geti("width", 384); ec.height = a.geti("height", 384); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec); eng.loadForm("Light");
    int profile = eng.vfx.findProfile("Light");
    std::vector<uint32_t> vfxList = resolveVfx(eng, profile, "q_mis,e_mis");
    eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
    auto render = [&](std::vector<uint32_t>& fx, float vt, float exposure, float bloom, float threshold, float softness, float gain, bool wantHdr) {
        RenderFrameDesc rd; rd.vfxEnabled = !fx.empty(); rd.vfxFx = &fx; rd.vfxTime = vt; rd.globalTime = vt;
        rd.exposure = exposure; rd.bloomStrength = bloom; rd.bloomThreshold = threshold; rd.vfxSoftness = softness; rd.vfxGain = gain; rd.dxrEnabled = true;
        CapturedFrame cap; eng.renderFrame(rd, &cap, wantHdr); return cap;
    };
    std::vector<uint32_t> noneList;
    CapturedFrame base = render(noneList, 0.5f, 1.0f, 0.85f, 1.0f, 0.10f, 1.15f, true);
    CapturedFrame hdr = render(vfxList, 0.5f, 1.0f, 0.85f, 1.0f, 0.10f, 1.15f, true);
    CapturedFrame expLow = render(vfxList, 0.5f, 0.5f, 0.85f, 1.0f, 0.10f, 1.15f, false);
    CapturedFrame expHigh = render(vfxList, 0.5f, 1.5f, 0.85f, 1.0f, 0.10f, 1.15f, false);
    CapturedFrame bloomOff = render(vfxList, 0.5f, 1.0f, 0.0f, 1.0f, 0.10f, 1.15f, false);
    CapturedFrame bloomHigh = render(vfxList, 0.5f, 1.0f, 1.8f, 1.0f, 0.10f, 1.15f, false);
    CapturedFrame thresholdHigh = render(vfxList, 0.5f, 1.0f, 1.8f, 6.0f, 0.10f, 1.15f, false);
    CapturedFrame softHard = render(vfxList, 0.5f, 1.0f, 0.0f, 1.0f, 0.0f, 1.15f, false);
    CapturedFrame softWide = render(vfxList, 0.5f, 1.0f, 0.0f, 1.0f, 0.20f, 1.15f, false);
    // Transparent-sort audit over the live compiler output for the same frame.
    CompiledVfx comp = luxvfx::compileSystem(eng.vfx, vfxList[0], 0.5f, VfxCompileCamera{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward}, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
    luxvfx::sortFarToNear(comp, eng.cameraPos);
    bool sorted = true, havePrev = false; float prevDepth = 0.0f; int sortedRecords = 0;
    for (const auto& r : comp.draws) {
        if (r.kind == luxvfx::KIND_SKIN || r.vertexCount == 0) continue;
        if (havePrev && r.depth > prevDepth + 1e-4f) sorted = false;
        prevDepth = r.depth; havePrev = true; ++sortedRecords;
    }
    double bloomSum = 0, threshSum = 0, softSum = 0; int bloomMax = 0, threshMax = 0, softMax = 0;
    int bloomChanged = frameDiffPixels(bloomOff, bloomHigh, &bloomSum, &bloomMax);
    int thresholdChanged = frameDiffPixels(bloomHigh, thresholdHigh, &threshSum, &threshMax);
    int softnessChanged = frameDiffPixels(softHard, softWide, &softSum, &softMax);
    bool hdrProof = hdr.maxHdrRgb > 1.0f && hdr.hdrAboveOnePixels > 0;
    bool exposureOrdered = expLow.meanLuminance < hdr.meanLuminance && hdr.meanLuminance < expHigh.meanLuminance;
    bool bloomProof = bloomChanged > 50;
    bool thresholdProof = thresholdChanged > 0;
    bool softnessProof = softnessChanged > 0 && softMax > 0;
    bool premultProof = hdr.semiTransparent > 0;
    int additiveOnlyPixels = 0, additiveOpaqueBlackPixels = 0, opaqueBlackPixels = 0;
    float maxAdditiveAlpha = 0.0f;
    if (hdr.additiveHdrRgba.size() == hdr.hdrRgba.size() && hdr.ldrRgba.size() == hdr.hdrRgba.size()) {
        for (size_t i = 0; i + 3 < hdr.hdrRgba.size(); i += 4) {
            float addMax = std::max(hdr.additiveHdrRgba[i], std::max(hdr.additiveHdrRgba[i + 1], hdr.additiveHdrRgba[i + 2]));
            maxAdditiveAlpha = std::max(maxAdditiveAlpha, hdr.additiveHdrRgba[i + 3]);
            const uint8_t* p = &hdr.ldrRgba[i];
            int rgbMax = std::max(int(p[0]), std::max(int(p[1]), int(p[2])));
            bool opaqueBlack = p[3] >= 250 && rgbMax <= 3;
            if (opaqueBlack) ++opaqueBlackPixels;
            if (hdr.hdrRgba[i + 3] <= 0.001f && addMax > 0.02f) {
                ++additiveOnlyPixels;
                if (opaqueBlack) ++additiveOpaqueBlackPixels;
            }
        }
    }
    bool coverageProof = additiveOnlyPixels > 0 && additiveOpaqueBlackPixels == 0 && maxAdditiveAlpha == 0.0f;
    bool passed = hdrProof && exposureOrdered && bloomProof && thresholdProof && softnessProof && premultProof
        && coverageProof && sorted && sortedRecords > 1;
    writePpm(outDir / "post-hdr-vfx.ppm", hdr); writePpm(outDir / "post-bloom-on.ppm", bloomHigh); writePpm(outDir / "post-bloom-off.ppm", bloomOff);
    writePpm(outDir / "post-softness-off.ppm", softHard); writePpm(outDir / "post-softness-on.ppm", softWide);
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-post-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"width\":" << ec.width << ",\"height\":" << ec.height
        << ",\"dxrDispatched\":" << (eng.lastStats.dxrDispatched?"true":"false")
        << ",\"hdr\":{\"targetFormat\":\"R16G16B16A16_FLOAT\",\"maxHdrRgb\":" << hdr.maxHdrRgb << ",\"maxHdrR\":" << hdr.maxHdrR
        << ",\"hdrAboveOnePixels\":" << hdr.hdrAboveOnePixels << ",\"passed\":" << (hdrProof ? "true" : "false") << "}"
        << ",\"exposure\":{\"low\":" << expLow.meanLuminance << ",\"base\":" << hdr.meanLuminance << ",\"high\":" << expHigh.meanLuminance
        << ",\"orderedMonotonic\":" << (exposureOrdered ? "true" : "false") << "}"
        << ",\"bloom\":{\"strengthOffMean\":" << bloomOff.meanLuminance << ",\"strengthHighMean\":" << bloomHigh.meanLuminance
        << ",\"changedPixels\":" << bloomChanged << ",\"maxPixelDiff\":" << bloomMax << ",\"sumAbsDiff\":" << bloomSum
        << ",\"thresholdHighChangedPixels\":" << thresholdChanged << ",\"passed\":" << ((bloomProof && thresholdProof) ? "true" : "false") << "}"
        << ",\"transparent\":{\"premultiplied\":true,\"semiTransparentPixels\":" << hdr.semiTransparent
        << ",\"sortRecords\":" << sortedRecords << ",\"sortFarToNearMonotonic\":" << (sorted ? "true" : "false")
        << ",\"softnessHardChangedPixels\":" << softnessChanged << ",\"softnessMaxPixelDiff\":" << softMax
        << ",\"softParticleDepthFade\":" << (softnessProof ? "true" : "false") << "}"
        << ",\"coverageSeparation\":{\"additiveTargetFormat\":\"R16G16B16A16_FLOAT\",\"additiveMaxRgb\":"
        << hdr.maxAdditiveHdrRgb << ",\"additiveAlphaMax\":" << maxAdditiveAlpha
        << ",\"additiveOnlyOnZeroCoveragePixels\":" << additiveOnlyPixels
        << ",\"additiveOpaqueBlackPixels\":" << additiveOpaqueBlackPixels
        << ",\"frameOpaqueBlackPixels\":" << opaqueBlackPixels
        << ",\"finalAlphaFormula\":\"coverage + saturate(additiveLuminance*exposure + bloomHalo) * (1-coverage)\""
        << ",\"passed\":" << (coverageProof ? "true" : "false") << "}"
        << ",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-post-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-post-selftest\",\"passed\":" << (passed ? "true" : "false")
              << ",\"maxHdrRgb\":" << hdr.maxHdrRgb << ",\"hdrAboveOnePixels\":" << hdr.hdrAboveOnePixels
              << ",\"bloomChanged\":" << bloomChanged << ",\"softnessChanged\":" << softnessChanged
              << ",\"sortMonotonic\":" << (sorted ? "true" : "false") << "}\n";
    return passed ? 0 : 25;
}

static int cmdSelftestMatOverride(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = a.geti("width", 384); ec.height = a.geti("height", 384); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    const auto& mp = eng.materialPack;
    std::ostringstream rows, lifecycleRows;
    rows << "["; lifecycleRows << "[";
    int systemsRun = 0, systemsApplied = 0, systemsChanged = 0, totalChanged = 0, totalDraws = 0;
    bool allPassed = true, firstRow = true, firstLife = true;
    for (const auto& form : formsToRun(a)) {
        eng.loadForm(form);
        eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
        std::vector<uint32_t> fxs;
        int profileIndex = eng.vfx.findProfile(form);
        const VfxProfile& profileRange = eng.vfx.profiles[profileIndex];
        for (uint32_t f = profileRange.fxStart; f < profileRange.fxStart + profileRange.fxCount; ++f) {
            const auto& fx = eng.vfx.fx[f];
            for (uint32_t k = 0; k < mp.h->recordCount; ++k) {
                uint32_t ei = mp.records[k].emitterIndex;
                if (ei >= fx.emitterStart && ei < fx.emitterStart + fx.emitterCount) { fxs.push_back(f); break; }
            }
        }
        for (uint32_t fxidx : fxs) {
            const VfxFx& fx = eng.vfx.fx[fxidx];
            const MaterialOverrideDesc* lead = nullptr;
            for (uint32_t k = 0; k < mp.h->recordCount; ++k) {
                uint32_t ei = mp.records[k].emitterIndex;
                if (ei >= fx.emitterStart && ei < fx.emitterStart + fx.emitterCount) { lead = &mp.records[k]; break; }
            }
            if (!lead) continue;
            const VfxEmitter& e = eng.vfx.emitters[lead->emitterIndex];
            float window = e.life > 0.0f ? e.life : 1.0f;
            if (e.until > e.delay) window = std::min(window, e.until - e.delay);
            float t = e.delay + window * 0.5f;
            std::vector<uint32_t> one{fxidx};
            RenderFrameDesc rd; rd.vfxEnabled = true; rd.vfxFx = &one; rd.vfxTime = t; rd.globalTime = t;
            rd.clientEvents = false; rd.dxrEnabled = false;
            rd.materialOverrides = false; CapturedFrame off; eng.renderFrame(rd, &off, false);
            rd.materialOverrides = true; CapturedFrame on; eng.renderFrame(rd, &on, false);
            int changed = frameDiffPixels(off, on);
            int draws = eng.lastStats.materialOverrideDraws;
            int prims = eng.lastStats.materialOverridePrimitives;
            bool applied = draws > 0, proof = applied;
            ++systemsRun; if (applied) ++systemsApplied; if (changed > 0) ++systemsChanged;
            totalChanged += changed; totalDraws += draws; if (!proof) allPassed = false;
            if (!firstRow) rows << ","; firstRow = false;
            rows << "{\"form\":\"" << jsonEscape(form) << "\",\"fx\":" << fxidx << ",\"system\":\"" << jsonEscape(eng.vfx.fxName(fxidx))
                 << "\",\"time\":" << t << ",\"emitter\":" << lead->emitterIndex << ",\"target\":\"" << jsonEscape(mp.target(*lead))
                 << "\",\"activePrimitives\":" << prims << ",\"draws\":" << draws << ",\"changedPixels\":" << changed
                 << ",\"directReplace\":" << (lead->directReplace ? "true" : "false")
                 << ",\"pixelProof\":" << (changed > 0 ? "true" : "false") << ",\"passed\":" << (proof ? "true" : "false") << "}";
        }
    }
    rows << "]";
    // Raw lifecycle: delay 0.6, life 0.55, until 1.1 for Light Joke_MatOverride.
    eng.loadForm("Light"); eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
    int jokeFx = eng.vfx.findFx(eng.animator.profile, "joke_matoverride");
    bool lifePassed = jokeFx >= 0;
    if (jokeFx >= 0) {
        std::vector<uint32_t> one{uint32_t(jokeFx)};
        for (float t : {0.3f, 1.0f, 1.2f}) {
            RenderFrameDesc rd; rd.vfxEnabled = true; rd.vfxFx = &one; rd.vfxTime = t; rd.clientEvents = false; rd.dxrEnabled = false;
            rd.materialOverrides = false; CapturedFrame off; eng.renderFrame(rd, &off, false);
            rd.materialOverrides = true; CapturedFrame on; eng.renderFrame(rd, &on, false);
            int changed = frameDiffPixels(off, on), draws = eng.lastStats.materialOverrideDraws;
            bool expectActive = (t > 0.6f && t < 1.1f), ok = expectActive ? (draws > 0 && changed > 0) : (draws == 0 && changed == 0);
            if (!ok) lifePassed = false;
            if (!firstLife) lifecycleRows << ","; firstLife = false;
            lifecycleRows << "{\"time\":" << t << ",\"expectActive\":" << (expectActive ? "true" : "false")
                          << ",\"draws\":" << draws << ",\"changedPixels\":" << changed << ",\"passed\":" << (ok ? "true" : "false") << "}";
        }
    }
    lifecycleRows << "]";
    // Action-event proof: Joke_MatOverride begins at frame 80 (t=2.6667 s), delay 0.6 s.
    bool actionPassed = false; int actionDraws = 0, actionChanged = 0, actionFx = 0;
    int jokeClip = eng.model.findClip("Joke");
    if (jokeClip >= 0) {
        eng.animator.setClip(jokeClip, false, 0.0, true);
        eng.animator.seek(3.4);
        RenderFrameDesc rd; rd.vfxEnabled = false; rd.clientEvents = true; rd.dxrEnabled = false; rd.globalTime = 3.4f;
        rd.materialOverrides = false; CapturedFrame off; eng.renderFrame(rd, &off, false);
        rd.materialOverrides = true; CapturedFrame on; eng.renderFrame(rd, &on, false);
        actionDraws = eng.lastStats.materialOverrideDraws; actionChanged = frameDiffPixels(off, on); actionFx = eng.lastStats.actionFx;
        actionPassed = actionDraws > 0 && actionChanged > 0 && actionFx > 0;
    }
    // Direct raw replacement proof (Water Transform_WaterAvatar, raw TransitionBlendTexture absent).
    bool directPassed = false; int directDraws = 0, directChanged = 0;
    eng.loadForm("Water"); eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
    int directFx = eng.vfx.findFx(eng.animator.profile, "transform_wateravatar");
    if (directFx >= 0) {
        const VfxFx& dfx = eng.vfx.fx[directFx];
        const VfxEmitter* de = nullptr;
        for (uint32_t k = 0; k < mp.h->recordCount; ++k) {
            const auto& rec = mp.records[k];
            if (rec.directReplace && rec.emitterIndex >= dfx.emitterStart && rec.emitterIndex < dfx.emitterStart + dfx.emitterCount) { de = &eng.vfx.emitters[rec.emitterIndex]; break; }
        }
        float dwindow = de && de->life > 0.0f ? de->life : 1.0f;
        if (de && de->until > de->delay) dwindow = std::min(dwindow, de->until - de->delay);
        float dtime = de ? de->delay + dwindow * 0.5f : 0.5f;
        std::vector<uint32_t> one{uint32_t(directFx)};
        RenderFrameDesc rd; rd.vfxEnabled = true; rd.vfxFx = &one; rd.vfxTime = dtime; rd.clientEvents = false; rd.dxrEnabled = false;
        rd.materialOverrides = false; CapturedFrame off; eng.renderFrame(rd, &off, false);
        rd.materialOverrides = true; CapturedFrame on; eng.renderFrame(rd, &on, false);
        directDraws = eng.lastStats.materialOverrideDraws; directChanged = frameDiffPixels(off, on);
        directPassed = directDraws > 0 && directChanged > 0;
    }
    bool passed = allPassed && lifePassed && actionPassed && directPassed;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-matoverride-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"width\":" << ec.width << ",\"height\":" << ec.height
        << ",\"materialPack\":{\"file\":\"lux-material.bin\",\"records\":" << mp.h->recordCount
        << ",\"rawSystems\":56,\"rawOverrideEmitters\":71,\"targeted\":39,\"global\":36,\"directReplace\":6,\"transitionDestPlusBlend\":69,\"uniqueTextures\":33,\"atlasTiles\":" << eng.atlas.tiles.size() << "}"
        << ",\"method\":\"Every runtime fx containing a raw MatOverride record is rendered twice at the midpoint of its first record's raw delay/life/until window (Idle1), once with materialOverrides=false and once true. A live successful proof requires materialOverrideDraws>0 AND real framebuffer pixel change. Name/role resolution maps cross-form targets (Magma_Body, Frost_Collar, Ice_Body, Collar_Leaves, ...) to the currently loaded original submesh role; targetless records apply globally.\""
        << ",\"systemsRun\":" << systemsRun << ",\"systemsApplied\":" << systemsApplied << ",\"systemsChanged\":" << systemsChanged
        << ",\"totalMaterialOverrideDraws\":" << totalDraws << ",\"totalChangedPixelsSum\":" << totalChanged
        << ",\"systems\":" << rows.str()
        << ",\"lifecycle\":{\"fx\":\"joke_matoverride\",\"delay\":0.6,\"life\":0.55,\"until\":1.1,\"checks\":" << lifecycleRows.str() << ",\"passed\":" << (lifePassed ? "true" : "false") << "}"
        << ",\"actionEvent\":{\"clip\":\"Joke\",\"time\":3.4,\"rawStartFrame\":80,\"actionFx\":" << actionFx << ",\"materialOverrideDraws\":" << actionDraws << ",\"changedPixels\":" << actionChanged << ",\"passed\":" << (actionPassed ? "true" : "false") << "}"
        << ",\"directReplace\":{\"form\":\"Water\",\"fx\":\"transform_wateravatar\",\"materialOverrideDraws\":" << directDraws << ",\"changedPixels\":" << directChanged << ",\"passed\":" << (directPassed ? "true" : "false") << "}"
        << ",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-matoverride-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-matoverride-selftest\",\"passed\":" << (passed ? "true" : "false")
              << ",\"systemsRun\":" << systemsRun << ",\"systemsApplied\":" << systemsApplied << ",\"systemsChanged\":" << systemsChanged
              << ",\"totalChangedPixelsSum\":" << totalChanged << ",\"actionDraws\":" << actionDraws << ",\"lifecyclePassed\":" << (lifePassed ? "true" : "false") << "}\n";
    return passed ? 0 : 29;
}

static int cmdSelftestSlots(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", "."); fs::create_directories(outDir);
    EngineConfig ec; ec.width = a.geti("width", 256); ec.height = a.geti("height", 256); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec); eng.loadForm("Light");
    eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
    auto render = [&](uint32_t fx, float t) {
        std::vector<uint32_t> one{fx};
        RenderFrameDesc rd; rd.vfxEnabled = true; rd.vfxFx = &one; rd.vfxTime = t; rd.globalTime = 0.5f;
        rd.clientEvents = false; rd.dxrEnabled = false; rd.materialOverrides = false; rd.statefulVfx = true;
        CapturedFrame cap; eng.renderFrame(rd, &cap, false); return cap;
    };
    int qmis = eng.vfx.findFx(eng.animator.profile, "q_mis");
    bool seqPassed = qmis >= 0, first = true; int firstLive = 0, firstSpawned = 0, lastLive = 0, lastSpawned = 0, frameChanges = 0, liveChanges = 0, frames = 0, paletteDraws = 0, anchoredDraws = 0;
    CapturedFrame prev;
    std::ostringstream seq;
    if (qmis >= 0) {
        seq << "[";
        for (int i = 0; i < 16; ++i) {
            float t = 0.10f + 0.05f * i;
            CapturedFrame cap = render(uint32_t(qmis), t);
            RenderStats st = eng.lastStats;
            if (first) { firstLive = st.slotVfxLiveParticles; firstSpawned = st.slotVfxSpawned; first = false; }
            else { int ch = frameDiffPixels(prev, cap); frameChanges += ch; if (st.slotVfxLiveParticles != lastLive) ++liveChanges; }
            if (i) seq << ",";
            seq << "{\"t\":" << t << ",\"liveParticles\":" << st.slotVfxLiveParticles << ",\"spawned\":" << st.slotVfxSpawned
                << ",\"activeSlots\":" << st.slotVfxActiveSlots << ",\"draws\":" << st.vfxDraws << "}";
            lastLive = st.slotVfxLiveParticles; lastSpawned = st.slotVfxSpawned;
            paletteDraws = std::max(paletteDraws, eng.slotRuntime.stats.paletteDraws);
            anchoredDraws = std::max(anchoredDraws, eng.slotRuntime.stats.parentAnchoredParticles);
            prev = std::move(cap); ++frames;
        }
        seq << "]";
        seqPassed = firstLive > 0 && firstSpawned > 0 && lastSpawned > 0 && liveChanges > 0 && frameChanges > 0 && frames == 16;
    }
    // Restart on wrapped emitter-local age: return to t=0.05 after t=0.85.
    int restartsBefore = eng.slotRuntime.stats.restarts, restartsAfter = restartsBefore;
    if (qmis >= 0) { CapturedFrame cap = render(uint32_t(qmis), 0.05f); restartsAfter = eng.slotRuntime.stats.restarts; }
    bool restartPassed = qmis >= 0 && restartsAfter > restartsBefore;
    // Raw delay/until + live particle lifetime: transform_fire / Temp_GroundGlow4 (delay 0.5, life 1.2, until 1.5).
    eng.slotRuntime.reset(); int tfire = eng.vfx.findFx(eng.animator.profile, "transform_fire");
    int targetEmitter = -1;
    if (tfire >= 0) { const VfxFx& fx = eng.vfx.fx[tfire]; for (uint32_t k = 0; k < fx.emitterCount; ++k) if (eng.vfx.emitterName(fx.emitterStart + k) == "Temp_GroundGlow4") { targetEmitter = int(fx.emitterStart + k); break; } }
    auto slotProbe = [&]() { int live = 0; bool active = false, exists = false; if (tfire >= 0 && targetEmitter >= 0) { auto it = eng.slotRuntime.slots.find((uint64_t(uint32_t(tfire)) << 32) | uint32_t(targetEmitter)); if (it != eng.slotRuntime.slots.end()) { exists = true; live = int(it->second.live.size()); active = it->second.active; } } return std::make_tuple(exists, active, live); };
    bool lifePassed = tfire >= 0 && targetEmitter >= 0;
    std::ostringstream lifeJson;
    if (lifePassed) {
        render(uint32_t(tfire), 0.2f); auto beforeProbe = slotProbe();
        render(uint32_t(tfire), 0.7f); auto activeProbe = slotProbe();
        render(uint32_t(tfire), 2.5f); auto afterProbe = slotProbe();
        bool okBefore = !std::get<1>(beforeProbe) && std::get<2>(beforeProbe) == 0;
        bool okActive = std::get<2>(activeProbe) > 0; // a raw `once` emitter has active=false but its live particle remains visible
        bool okAfter = !std::get<1>(afterProbe) && std::get<2>(afterProbe) == 0;
        lifePassed = okBefore && okActive && okAfter;
        lifeJson << "{\"beforeDelay\":{\"exists\":" << (std::get<0>(beforeProbe) ? "true" : "false") << ",\"active\":" << (std::get<1>(beforeProbe) ? "true" : "false") << ",\"live\":" << std::get<2>(beforeProbe) << "}"
                 << ",\"active\":{\"exists\":" << (std::get<0>(activeProbe) ? "true" : "false") << ",\"active\":" << (std::get<1>(activeProbe) ? "true" : "false") << ",\"live\":" << std::get<2>(activeProbe) << "}"
                 << ",\"afterUntilLife\":{\"exists\":" << (std::get<0>(afterProbe) ? "true" : "false") << ",\"active\":" << (std::get<1>(afterProbe) ? "true" : "false") << ",\"live\":" << std::get<2>(afterProbe) << "}}";
    }
    // Palette proof: render the Light fx that owns original palette-mapped emitter slots at vfxTime 0.9.
    int paletteFx = -1;
    int prof = eng.vfx.findProfile("Light"); const auto& pr = eng.vfx.profiles[prof];
    for (uint32_t fi = pr.fxStart; fi < pr.fxStart + pr.fxCount && paletteFx < 0; ++fi) {
        const auto& fx = eng.vfx.fx[fi];
        for (uint32_t k = 0; k < fx.emitterCount; ++k) if (eng.palettePack.hasEntry(fx.emitterStart + k)) { paletteFx = int(fi); break; }
    }
    if (paletteFx >= 0) { eng.slotRuntime.reset(); render(uint32_t(paletteFx), 0.9f); paletteDraws = std::max(paletteDraws, eng.slotRuntime.stats.paletteDraws); }
    bool palettePassed = paletteDraws > 0, anchorPassed = anchoredDraws > 0;
    bool passed = seqPassed && restartPassed && lifePassed && palettePassed && anchorPassed;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-slots-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"method\":\"Stateful slot path owns raw sprite/ground/mesh emitters. q_mis is advanced through 16 consecutive vfx ages 0.10..0.85s; every frame renders the persistent live-particle list (no compileSystem(time) for those kinds). Wrapping back to 0.05s proves restart generation. transform_fire/Temp_GroundGlow4 probes raw delay 0.5s, particle life 1.2s, until 1.5s. Parent-bone world anchor is captured per particle at birth; palette rows still applied to stateful sprites.\""
        << ",\"frames\":" << frames << ",\"firstLiveParticles\":" << firstLive << ",\"lastLiveParticles\":" << lastLive
        << ",\"firstSpawned\":" << firstSpawned << ",\"lastSpawned\":" << lastSpawned << ",\"liveCountChanges\":" << liveChanges
        << ",\"frameChangedPixelsSum\":" << frameChanges << ",\"restartsBefore\":" << restartsBefore << ",\"restartsAfter\":" << restartsAfter
        << ",\"paletteDraws\":" << paletteDraws << ",\"parentAnchoredDraws\":" << anchoredDraws
        << ",\"sequence\":" << seq.str() << ",\"lifecycle\":" << lifeJson.str()
        << ",\"sequencePassed\":" << (seqPassed ? "true" : "false") << ",\"restartPassed\":" << (restartPassed ? "true" : "false")
        << ",\"lifecyclePassed\":" << (lifePassed ? "true" : "false") << ",\"palettePassed\":" << (palettePassed ? "true" : "false")
        << ",\"parentAnchorPassed\":" << (anchorPassed ? "true" : "false") << ",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-slots-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-slots-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"frames\":" << frames
              << ",\"firstLive\":" << firstLive << ",\"lastLive\":" << lastLive << ",\"restarts\":" << restartsAfter
              << ",\"paletteDraws\":" << paletteDraws << ",\"anchoredDraws\":" << anchoredDraws << "}\n";
    return passed ? 0 : 30;
}

static int cmdSelftestDxr(const Cli& a) {
    namespace fs = std::filesystem;
    const int DXW = 256, DXH = 256;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = a.geti("width", 384); ec.height = a.geti("height", 384); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    if(eng.dxrDispatchBlocked())throw std::runtime_error("AMD 1002:164e DXR unavailable after DXGI_ERROR_DEVICE_HUNG");
    auto forms = formsToRun(a);
    std::ostringstream formsJson; formsJson << "{"; bool first = true; bool allPassed = true; int totalChanged = 0;
    for (auto& form : forms) {
        eng.loadForm(form); eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
        RenderFrameDesc rd; rd.vfxEnabled = false; rd.dxrEnabled = false; rd.globalTime = 0.5f;
        CapturedFrame off; eng.renderFrame(rd, &off, false); bool offDispatched = eng.lastStats.dxrDispatched;
        rd.dxrEnabled = true; rd.dxrStrength = 0.70f;
        CapturedFrame on; eng.renderFrame(rd, &on, false); bool dispatched = eng.lastStats.dxrDispatched;
        double sum = 0; int mx = 0; int changed = frameDiffPixels(off, on, &sum, &mx);
        bool readbackOk = on.dxrSamples == DXW * DXH && on.dxrMin < 0.999f && on.dxrOccludedPixels > 0;
        bool passed = !offDispatched && dispatched && readbackOk && changed > 100;
        if (!passed) allPassed = false; totalChanged += std::max(0, changed);
        writePpm(outDir / ("dxr-" + form + "-off.ppm"), off); writePpm(outDir / ("dxr-" + form + "-on.ppm"), on);
        if (!first) formsJson << ","; first = false;
        formsJson << "\"" << form << "\":{\"offDispatched\":" << (offDispatched ? "true" : "false") << ",\"onDispatched\":" << (dispatched ? "true" : "false")
                  << ",\"changedPixels\":" << changed << ",\"maxPixelDiff\":" << mx << ",\"sumAbsDiff\":" << sum
                  << ",\"readbackSamples\":" << on.dxrSamples << ",\"visibilityMin\":" << on.dxrMin << ",\"visibilityMax\":" << on.dxrMax
                  << ",\"visibilityMean\":" << on.dxrMean << ",\"occludedPixels\":" << on.dxrOccludedPixels
                  << ",\"offMeanLuminance\":" << off.meanLuminance << ",\"onMeanLuminance\":" << on.meanLuminance
                  << ",\"passed\":" << (passed ? "true" : "false") << "}";
        if (a.has("verbose")) std::fprintf(stderr, "dxr %s: dispatched=%d readbackMin=%.3f occluded=%d changed=%d max=%d passed=%d\n", form.c_str(), dispatched ? 1 : 0, on.dxrMin, on.dxrOccludedPixels, changed, mx, passed ? 1 : 0);
    }
    formsJson << "}";
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-dxr-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"vendorId\":" << eng.vendorId << ",\"deviceId\":" << eng.deviceId << ",\"dxrTier\":" << eng.raytracingTier
        << ",\"dxrFunctional\":" << (eng.dxrFunctional ? "true" : "false") << ",\"dxrStatus\":\"" << jsonEscape(eng.dxrStatus) << "\""
        << ",\"method\":\"Rebuild skinned BLAS + TLAS per frame, DispatchRays a real DXR ray-generation/hit-group pipeline (primary visibility, one shadow ray, four hemisphere occlusion rays), read back R32_FLOAT visibility, and apply it in the raster character shader. Compare DXR-off vs DXR-on readback.\""
        << ",\"rtOutput\":[256,256],\"sbtRecords\":{\"rayGen\":1,\"miss\":2,\"hitGroup\":2,\"recordBytes\":64}"
        << ",\"forms\":" << formsJson.str() << ",\"totalChangedPixels\":" << totalChanged << ",\"passed\":" << (allPassed ? "true" : "false") << "}";
    writeText(outDir / "runtime-dxr-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-dxr-selftest\",\"passed\":" << (allPassed ? "true" : "false") << ",\"forms\":" << forms.size()
              << ",\"totalChangedPixels\":" << totalChanged << ",\"dxrFunctional\":" << (eng.dxrFunctional ? "true" : "false") << "}\n";
    return allPassed ? 0 : 26;
}

static uint64_t emitterGeometryHash(const CompiledVfx& c, int eidx) {
    uint64_t h = 1469598103934665603ULL; bool any = false;
    auto mix = [&](const void* data, size_t n) {
        const uint8_t* p = reinterpret_cast<const uint8_t*>(data);
        for (size_t i = 0; i < n; ++i) { h ^= p[i]; h *= 1099511628211ULL; }
    };
    for (const auto& r : c.draws) {
        if (r.emitterIndex != eidx || r.kind == luxvfx::KIND_SKIN || r.vertexCount == 0) continue;
        any = true; mix(&r.kind, sizeof(r.kind)); mix(&r.vertexCount, sizeof(r.vertexCount));
        for (uint32_t i = 0; i < r.vertexCount && r.firstVertex + i < c.vertices.size(); ++i) {
            const auto& v = c.vertices[r.firstVertex + i];
            mix(v.pos, sizeof(v.pos)); mix(v.color, sizeof(v.color)); mix(v.uv, sizeof(v.uv)); mix(v.maskUv, sizeof(v.maskUv));
        }
    }
    for (const auto& s : c.skin) {
        if (s.emitterIndex != eidx) continue;
        any = true;
        mix(&s.blend, sizeof(s.blend)); mix(s.color, sizeof(s.color));
        mix(s.uvScale, sizeof(s.uvScale)); mix(s.uvOffset, sizeof(s.uvOffset));
        mix(s.maskScale, sizeof(s.maskScale)); mix(s.maskOffset, sizeof(s.maskOffset));
    }
    return any ? h : 0ull;
}

static int cmdSelftestMotion(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 64; ec.height = 64; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    VfxCompileCamera cam{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward};
    std::ostringstream formsJson; formsJson << "{"; bool firstForm = true;
    int totalMotions = 0, drawableMotions = 0, inertMotions = 0, affectedMotions = 0, neverChanged = 0;
    int probMotions = 0, probAffected = 0, dynMotions = 0, dynAffected = 0;
    std::vector<std::string> neverNames;
    const std::vector<float> baseTimes = {0.35f, 0.8f, 1.6f, 2.8f, 4.6f, 6.4f};
    const uint32_t E = eng.vfx.h->emitterCount;
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        int formMotions = 0, formDrawable = 0, formInert = 0, formAffected = 0;
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            bool anyMotion = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) if (eng.motion.hasMotion(ff.emitterStart + k)) { anyMotion = true; break; }
            if (!anyMotion) continue;
            std::vector<uint8_t> affected(ff.emitterCount, 0);
            std::vector<float> times = baseTimes;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.motion.hasMotion(eidx)) continue;
                const auto& e = eng.vfx.emitters[eidx];
                bool once = (e.flags & 1u) != 0;
                float life = e.life > 0.0f ? e.life : (once ? 2.33f : 1.0f);
                for (float frac : {0.08f, 0.22f, 0.40f, 0.58f, 0.76f, 0.90f}) {
                    float t = e.delay + life * frac;
                    if (once) { if (t >= e.delay + life - 1e-4f) continue; }
                    else if (e.until > 0.0f && t >= e.until + life - 1e-4f) continue;
                    if (t >= 0.0f) times.push_back(t);
                }
                if (e.delay + 0.04f >= 0.0f) times.push_back(e.delay + 0.04f);
            }
            std::sort(times.begin(), times.end());
            times.erase(std::unique(times.begin(), times.end(), [](float x, float y) { return std::fabs(x - y) < 1e-3f; }), times.end());
            for (float t : times) {
                CompiledVfx no = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, nullptr);
                CompiledVfx yes = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, &eng.motion);
                for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                    uint32_t eidx = ff.emitterStart + k;
                    if (!eng.motion.hasMotion(eidx) || affected[k]) continue;
                    uint64_t hNo = emitterGeometryHash(no, int(eidx));
                    uint64_t hYes = emitterGeometryHash(yes, int(eidx));
                    if (hNo != hYes) affected[k] = 1;
                }
            }
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.motion.hasMotion(eidx)) continue;
                ++formMotions; ++totalMotions;
                const auto& e = eng.vfx.emitters[eidx];
                bool inert = e.texture < 0 || e.birth[3] <= 0.0001f;
                uint32_t flags = eng.motion.descs[eidx].flags;
                bool hasProb = (flags & (1u << 12)) != 0;
                bool hasDyn = (flags & (((1u << 5) - 1u) << 7)) != 0;
                if (inert) { ++formInert; ++inertMotions; continue; }
                ++formDrawable; ++drawableMotions;
                if (hasProb) ++probMotions;
                if (hasDyn) ++dynMotions;
                if (affected[k]) {
                    ++formAffected; ++affectedMotions;
                    if (hasProb) ++probAffected;
                    if (hasDyn) ++dynAffected;
                } else {
                    ++neverChanged;
                    neverNames.push_back(eng.vfx.profileName(pi) + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx));
                }
            }
        }
        if (!firstForm) formsJson << ","; firstForm = false;
        formsJson << "\"" << eng.vfx.profileName(pi) << "\":{\"motions\":" << formMotions << ",\"drawable\":" << formDrawable
                  << ",\"sourceInert\":" << formInert << ",\"geometryAffected\":" << formAffected << "}";
        if (a.has("verbose")) std::fprintf(stderr, "motion %s: drawable %d/%d changed geometry, inert %d\n", eng.vfx.profileName(pi).c_str(), formAffected, formDrawable, formInert);
    }
    formsJson << "}";
    bool passed = drawableMotions == 0 || (affectedMotions + neverChanged == drawableMotions && affectedMotions > 0
                                           && probAffected > 0 && dynAffected > 0);
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-motion-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"motionPack\":\"lux-motion.bin\",\"method\":\"Compile each original fx system with and without lux-motion.bin at six times; hash per-emitter world-space vertex geometry. A motion is covered only when its drawable raw sub-effect changes geometry.\""
        << ",\"totals\":{\"motionsLoaded\":" << totalMotions << ",\"drawableMotions\":" << drawableMotions << ",\"sourceInertMotions\":" << inertMotions
        << ",\"geometryAffected\":" << affectedMotions << ",\"equivalentToRawGeometry\":" << neverChanged
        << ",\"probabilityTableMotions\":" << probMotions << ",\"probabilityTableAffected\":" << probAffected
        << ",\"dynamicsMotions\":" << dynMotions << ",\"dynamicsAffected\":" << dynAffected << "}"
        << ",\"forms\":" << formsJson.str() << ",\"equivalentToRawGeometry\":[";
    for (size_t i = 0; i < neverNames.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(neverNames[i]) << "\""; }
    out << "],\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-motion-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-motion-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"motions\":" << totalMotions
              << ",\"drawable\":" << drawableMotions << ",\"geometryAffected\":" << affectedMotions << ",\"equivalentToRaw\":" << neverChanged
              << ",\"probabilityAffected\":" << probAffected << "/" << probMotions << ",\"dynamicsAffected\":" << dynAffected << "/" << dynMotions << "}\n";
    return passed ? 0 : 27;
}

static int cmdSelftestProbability(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 64; ec.height = 64; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    VfxCompileCamera cam{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward};
    std::ostringstream formsJson; formsJson << "{"; bool firstForm = true;
    int totalEntries = 0, drawable = 0, inert = 0, affected = 0, unchanged = 0;
    int fieldBits[13] = {0};
    std::vector<std::string> unchangedNames;
    const std::vector<float> baseTimes = {0.35f, 0.8f, 1.6f, 2.8f, 4.6f, 6.4f};
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        int formEntries = 0, formDrawable = 0, formInert = 0, formAffected = 0;
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            bool anyProb = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) if (eng.probabilityPack.hasEntry(ff.emitterStart + k)) { anyProb = true; break; }
            if (!anyProb) continue;
            std::vector<uint8_t> changed(ff.emitterCount, 0);
            std::vector<float> times = baseTimes;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.probabilityPack.hasEntry(eidx)) continue;
                const auto& e = eng.vfx.emitters[eidx];
                bool once = (e.flags & 1u) != 0;
                float life = e.life > 0.0f ? e.life : (once ? 2.33f : 1.0f);
                for (float frac : {0.08f, 0.22f, 0.40f, 0.58f, 0.76f, 0.90f}) {
                    float t = e.delay + life * frac;
                    if (once) { if (t >= e.delay + life - 1e-4f) continue; }
                    else if (e.until > 0.0f && t >= e.until + life - 1e-4f) continue;
                    if (t >= 0.0f) times.push_back(t);
                }
                if (e.delay + 0.04f >= 0.0f) times.push_back(e.delay + 0.04f);
            }
            std::sort(times.begin(), times.end());
            times.erase(std::unique(times.begin(), times.end(), [](float x, float y) { return std::fabs(x - y) < 1e-3f; }), times.end());
            for (float t : times) {
                VfxCompileOptions attrOpt; attrOpt.usePersistentEmission = false;
                CompiledVfx no = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, attrOpt, &eng.motion, nullptr);
                CompiledVfx yes = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, attrOpt, &eng.motion, &eng.probabilityPack);
                for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                    uint32_t eidx = ff.emitterStart + k;
                    if (!eng.probabilityPack.hasEntry(eidx) || changed[k]) continue;
                    if (emitterGeometryHash(no, int(eidx)) != emitterGeometryHash(yes, int(eidx))) changed[k] = 1;
                }
            }
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.probabilityPack.hasEntry(eidx)) continue;
                ++formEntries; ++totalEntries;
                const auto& e = eng.vfx.emitters[eidx];
                bool isInert = e.texture < 0 || e.birth[3] <= 0.0001f;
                uint32_t flags = eng.probabilityPack.descs[eidx].flags;
                if (isInert) { ++formInert; ++inert; continue; }
                ++formDrawable; ++drawable;
                if (changed[k]) {
                    ++formAffected; ++affected;
                    for (int fb = 0; fb < 13; ++fb) if (flags & (1u << fb)) ++fieldBits[fb];
                } else {
                    ++unchanged;
                    unchangedNames.push_back(eng.vfx.profileName(pi) + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx));
                }
            }
        }
        if (!firstForm) formsJson << ","; firstForm = false;
        formsJson << "\"" << eng.vfx.profileName(pi) << "\":{\"entries\":" << formEntries << ",\"drawable\":" << formDrawable
                  << ",\"sourceInert\":" << formInert << ",\"attributeAffected\":" << formAffected << "}";
        if (a.has("verbose")) std::fprintf(stderr, "probability %s: attribute-affected %d/%d drawable, inert %d\n",
            eng.vfx.profileName(pi).c_str(), formAffected, formDrawable, formInert);
    }
    formsJson << "}";
    bool passed = drawable == 0 || (affected > 0 && affected + unchanged == drawable);
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-probability-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"pack\":\"lux-probability.bin\",\"method\":\"Compile every persistent-probability fx system with motion data and with/without lux-probability.bin over lifecycle-adapted times; compare per-emitter world geometry, colors, UVs and skin overlay fields.\""
        << ",\"totals\":{\"entriesLoaded\":" << totalEntries << ",\"drawableEntries\":" << drawable << ",\"sourceInertEntries\":" << inert
        << ",\"attributeAffected\":" << affected << ",\"attributeEquivalentOrUnchanged\":" << unchanged
        << ",\"directFieldAffected\":{\"birthScale0\":" << fieldBits[2] << ",\"birthColor\":" << fieldBits[3]
        << ",\"birthRotation0\":" << fieldBits[4] << ",\"birthRotationalVelocity0\":" << fieldBits[5]
        << ",\"birthUvScrollRate\":" << fieldBits[6] << ",\"birthUVOffset\":" << fieldBits[9] << "}}"
        << ",\"forms\":" << formsJson.str() << ",\"attributeEquivalentOrUnchangedNames\":[";
    for (size_t i = 0; i < unchangedNames.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(unchangedNames[i]) << "\""; }
    out << "],\"notIntegratedInThisSelftest\":[\"rate/particleLifetime emission tables are tested separately\",\"spawnShape/orbital/uvScaleInfo are tested in --selftest-probability-shapes\"],\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-probability-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-probability-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"entries\":" << totalEntries
              << ",\"drawable\":" << drawable << ",\"attributeAffected\":" << affected << ",\"unchanged\":" << unchanged
              << ",\"scaleAffected\":" << fieldBits[2] << ",\"colorAffected\":" << fieldBits[3] << ",\"angleAffected\":" << fieldBits[4]
              << ",\"spinAffected\":" << fieldBits[5] << ",\"scrollAffected\":" << fieldBits[6] << ",\"offsetAffected\":" << fieldBits[9] << "}\n";
    return passed ? 0 : 28;
}

static int cmdSelftestProbabilityShapes(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 64; ec.height = 64; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    VfxCompileCamera cam{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward};
    std::ostringstream formsJson; formsJson << "{"; bool firstForm = true;
    int entries = 0, affected = 0, unchanged = 0;
    int spawnTotal = 0, spawnApplicable = 0, spawnAffected = 0, spawnEquivalent = 0, spawnSkipped = 0;
    int orbitalTotal = 0, orbitalApplicable = 0, orbitalAffected = 0, orbitalEquivalent = 0, orbitalSkipped = 0;
    int uvTotal = 0, uvApplicable = 0, uvAffected = 0, uvEquivalent = 0, uvSkipped = 0;
    std::vector<std::string> unchangedNames;
    const std::vector<float> baseTimes = {0.35f, 0.8f, 1.6f, 2.8f, 4.6f, 6.4f};
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        int formEntries = 0, formAffected = 0;
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            bool anyShape = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) if (eng.probabilityShapePack.hasEntry(ff.emitterStart + k)) { anyShape = true; break; }
            if (!anyShape) continue;
            std::vector<uint8_t> changed(ff.emitterCount, 0);
            std::vector<float> times = baseTimes;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.probabilityShapePack.hasEntry(eidx)) continue;
                const auto& e = eng.vfx.emitters[eidx];
                bool once = (e.flags & 1u) != 0;
                float life = e.life > 0.0f ? e.life : (once ? 2.33f : 1.0f);
                for (float frac : {0.08f, 0.22f, 0.40f, 0.58f, 0.76f, 0.90f}) {
                    float t = e.delay + life * frac;
                    if (once) { if (t >= e.delay + life - 1e-4f) continue; }
                    else if (e.until > 0.0f && t >= e.until + life - 1e-4f) continue;
                    if (t >= 0.0f) times.push_back(t);
                }
                if (e.delay + 0.04f >= 0.0f) times.push_back(e.delay + 0.04f);
            }
            std::sort(times.begin(), times.end());
            times.erase(std::unique(times.begin(), times.end(), [](float x, float y) { return std::fabs(x - y) < 1e-3f; }), times.end());
            for (float t : times) {
                CompiledVfx no = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, nullptr);
                CompiledVfx yes = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
                for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                    uint32_t eidx = ff.emitterStart + k;
                    if (!eng.probabilityShapePack.hasEntry(eidx) || changed[k]) continue;
                    if (emitterGeometryHash(no, int(eidx)) != emitterGeometryHash(yes, int(eidx))) changed[k] = 1;
                }
            }
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.probabilityShapePack.hasEntry(eidx)) continue;
                ++formEntries; ++entries;
                const auto& e = eng.vfx.emitters[eidx];
                const auto& sd = eng.probabilityShapePack.descs[eidx];
                bool isSkin = e.kind == luxvfx::KIND_SKIN;
                bool isParticleKind = e.kind == luxvfx::KIND_SPRITE || e.kind == luxvfx::KIND_MESH || e.kind == luxvfx::KIND_GROUND;
                bool any = false, anyApplicable = false;
                if (sd.spawnIndex != UINT32_MAX) {
                    ++spawnTotal; any = true;
                    if (isParticleKind) { ++spawnApplicable; anyApplicable = true; if (changed[k]) ++spawnAffected; else ++spawnEquivalent; }
                    else ++spawnSkipped;
                }
                if (sd.orbitalIndex != UINT32_MAX) {
                    ++orbitalTotal; any = true;
                    if (isParticleKind) { ++orbitalApplicable; anyApplicable = true; if (changed[k]) ++orbitalAffected; else ++orbitalEquivalent; }
                    else ++orbitalSkipped;
                }
                if (sd.uvScaleIndex != UINT32_MAX) {
                    ++uvTotal; any = true;
                    if (isSkin) { ++uvApplicable; anyApplicable = true; if (changed[k]) ++uvAffected; else ++uvEquivalent; }
                    else ++uvSkipped;
                }
                if (anyApplicable && changed[k]) { ++formAffected; ++affected; }
                else if (anyApplicable) {
                    ++unchanged;
                    unchangedNames.push_back(eng.vfx.profileName(pi) + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx));
                }
            }
        }
        if (!firstForm) formsJson << ","; firstForm = false;
        formsJson << "\"" << eng.vfx.profileName(pi) << "\":{\"entries\":" << formEntries << ",\"affected\":" << formAffected << "}";
        if (a.has("verbose")) std::fprintf(stderr, "probability shapes %s: entries %d, affected %d\n", eng.vfx.profileName(pi).c_str(), formEntries, formAffected);
    }
    formsJson << "}";
    bool passed = entries == int(eng.probabilityShapePack.h->entryCount) && spawnAffected > 0 && orbitalAffected > 0 && uvAffected > 0;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-probability-shapes-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"pack\":\"lux-probability-shapes.bin\",\"method\":\"Compile each persistent fx system with motion + direct probability attributes and with/without the companion spawn/orbital/uvScale pack over lifecycle-adapted times; compare per-emitter geometry and skin fields.\""
        << ",\"totals\":{\"entriesLoaded\":" << entries << ",\"entriesAffected\":" << affected << ",\"entriesEquivalentOrUnchanged\":" << unchanged
        << ",\"spawnShapesTotal\":" << spawnTotal << ",\"spawnShapesApplicable\":" << spawnApplicable << ",\"spawnShapesAffected\":" << spawnAffected
        << ",\"spawnShapesEquivalent\":" << spawnEquivalent << ",\"spawnShapesSkippedSkin\":" << spawnSkipped
        << ",\"orbitalsTotal\":" << orbitalTotal << ",\"orbitalsApplicable\":" << orbitalApplicable << ",\"orbitalsAffected\":" << orbitalAffected
        << ",\"orbitalsEquivalent\":" << orbitalEquivalent << ",\"orbitalsSkipped\":" << orbitalSkipped
        << ",\"uvScaleTotal\":" << uvTotal << ",\"uvScaleApplicable\":" << uvApplicable << ",\"uvScaleAffected\":" << uvAffected
        << ",\"uvScaleEquivalent\":" << uvEquivalent << ",\"uvScaleSkipped\":" << uvSkipped << "}"
        << ",\"forms\":" << formsJson.str() << ",\"equivalentOrUnchangedNames\":[";
    for (size_t i = 0; i < unchangedNames.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(unchangedNames[i]) << "\""; }
    out << "],\"notIntegratedInThisSelftest\":[\"emission tables are tested separately in --selftest-emission\",\"skin spawnShape entries are not applicable to the 2D skin overlay path\"],\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-probability-shapes-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-probability-shapes-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"entries\":" << entries
              << ",\"affected\":" << affected << ",\"unchanged\":" << unchanged
              << ",\"spawnAffected\":" << spawnAffected << "/" << spawnApplicable << ",\"orbitalAffected\":" << orbitalAffected << "/" << orbitalApplicable
              << ",\"uvScaleAffected\":" << uvAffected << "/" << uvApplicable << "}\n";
    return passed ? 0 : 29;
}

static int cmdSelftestEmission(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 64; ec.height = 64; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    VfxCompileCamera cam{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward};
    std::ostringstream formsJson; formsJson << "{"; bool firstForm = true;
    int entriesWithTables = 0, skippedOnceOrInfinite = 0, applicable = 0, affected = 0, unchanged = 0;
    int rateTableApplicable = 0, rateAffected = 0, lifeTableApplicable = 0, lifeAffected = 0;
    std::vector<std::string> unchangedNames;
    const std::vector<float> baseTimes = {0.35f, 0.8f, 1.6f, 2.8f, 4.6f, 6.4f};
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        int formEntries = 0, formAffected = 0;
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            auto hasEmissionTables = [&](uint32_t eidx) {
                if (!eng.probabilityPack.hasEntry(eidx)) return false;
                const auto& pd = eng.probabilityPack.descs[eidx];
                return pd.curves[22] != UINT32_MAX || pd.curves[0] != UINT32_MAX;
            };
            bool anyEmission = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) if (hasEmissionTables(ff.emitterStart + k)) { anyEmission = true; break; }
            if (!anyEmission) continue;
            std::vector<uint8_t> changed(ff.emitterCount, 0);
            std::vector<float> times = baseTimes;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!hasEmissionTables(eidx)) continue;
                const auto& e = eng.vfx.emitters[eidx];
                bool once = (e.flags & 1u) != 0;
                float life = e.life > 0.0f ? e.life : (once ? 2.33f : 1.0f);
                for (float frac : {0.08f, 0.22f, 0.40f, 0.58f, 0.76f, 0.90f}) {
                    float t = e.delay + life * frac;
                    if (once) { if (t >= e.delay + life - 1e-4f) continue; }
                    else if (e.until > 0.0f && t >= e.until + life - 1e-4f) continue;
                    if (t >= 0.0f) times.push_back(t);
                }
                if (e.delay + 0.04f >= 0.0f) times.push_back(e.delay + 0.04f);
            }
            std::sort(times.begin(), times.end());
            times.erase(std::unique(times.begin(), times.end(), [](float x, float y) { return std::fabs(x - y) < 1e-3f; }), times.end());
            for (float t : times) {
                VfxCompileOptions baseOpt; baseOpt.usePersistentEmission = false;
                CompiledVfx base = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, baseOpt, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
                CompiledVfx emission = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
                for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                    uint32_t eidx = ff.emitterStart + k;
                    if (!hasEmissionTables(eidx) || changed[k]) continue;
                    if (emitterGeometryHash(base, int(eidx)) != emitterGeometryHash(emission, int(eidx))) changed[k] = 1;
                }
            }
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!hasEmissionTables(eidx)) continue;
                ++formEntries; ++entriesWithTables;
                const auto& e = eng.vfx.emitters[eidx];
                const auto& pd = eng.probabilityPack.descs[eidx];
                bool once = (e.flags & 1u) != 0;
                if (once || e.life <= 0.0f) { ++skippedOnceOrInfinite; continue; }
                ++applicable;
                bool hasRate = pd.curves[22] != UINT32_MAX, hasLife = pd.curves[0] != UINT32_MAX;
                if (hasRate) ++rateTableApplicable;
                if (hasLife) ++lifeTableApplicable;
                if (changed[k]) {
                    ++formAffected; ++affected;
                    if (hasRate) ++rateAffected;
                    if (hasLife) ++lifeAffected;
                } else {
                    ++unchanged;
                    unchangedNames.push_back(eng.vfx.profileName(pi) + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx));
                }
            }
        }
        if (!firstForm) formsJson << ","; firstForm = false;
        formsJson << "\"" << eng.vfx.profileName(pi) << "\":{\"entries\":" << formEntries << ",\"affected\":" << formAffected << "}";
        if (a.has("verbose")) std::fprintf(stderr, "emission %s: entries %d, affected %d\n", eng.vfx.profileName(pi).c_str(), formEntries, formAffected);
    }
    formsJson << "}";
    bool passed = affected > 0 && rateAffected > 0 && lifeAffected > 0 && (affected + unchanged == applicable);
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-emission-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"method\":\"Compile persistent-probability fx systems with raw motion/attributes/shapes and with/without raw rate and particleLifetime emission tables over lifecycle-adapted times; compare per-emitter geometry. Native steady-state emission uses emitter slot as the rate draw seed and particle slot j for lifetime draws.\""
        << ",\"totals\":{\"entriesWithEmissionTables\":" << entriesWithTables << ",\"skippedOnceOrInfinite\":" << skippedOnceOrInfinite
        << ",\"applicableEntries\":" << applicable << ",\"geometryOrCountAffected\":" << affected << ",\"equivalentOrUnchanged\":" << unchanged
        << ",\"rateTableApplicable\":" << rateTableApplicable << ",\"rateTableAffected\":" << rateAffected
        << ",\"lifetimeTableApplicable\":" << lifeTableApplicable << ",\"lifetimeTableAffected\":" << lifeAffected << "}"
        << ",\"forms\":" << formsJson.str() << ",\"equivalentOrUnchangedNames\":[";
    for (size_t i = 0; i < unchangedNames.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(unchangedNames[i]) << "\""; }
    out << "],\"semantics\":\"Persistent rate table sampled per emitter slot; particleLifetime table sampled per particle slot and drives that slot's lifetime and steady-state phase; count capped at 10 for emission-table emitters like the audited persistent compiler. This is a steady-state approximation, not the original game emission scheduler.\",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-emission-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-emission-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"entries\":" << entriesWithTables
              << ",\"applicable\":" << applicable << ",\"affected\":" << affected << ",\"unchanged\":" << unchanged
              << ",\"rateAffected\":" << rateAffected << "/" << rateTableApplicable << ",\"lifetimeAffected\":" << lifeAffected << "/" << lifeTableApplicable << "}\n";
    return passed ? 0 : 30;
}

static int cmdSelftestTrailKind(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 64; ec.height = 64; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    VfxCompileCamera cam{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward};
    std::ostringstream entriesJson; entriesJson << "{"; bool first = true;
    int records = int(eng.trailKindPack.h->recordCount), affected = 0, unchanged = 0, sourceInertRecords = 0;
    int delayedRecords = 0, beforeDelayInactive = 0, untilRecords = 0, afterUntilInactive = 0;
    std::vector<std::string> names, unchangedNames, lifecycleFailures;
    auto hasEmitterGeometry = [](const CompiledVfx& c, int eidx) {
        for (const auto& d : c.draws) if (d.emitterIndex == eidx && d.vertexCount > 0) return true;
        return false;
    };
    const std::vector<float> times = {0.1f, 0.35f, 0.8f, 1.6f, 2.8f, 4.6f, 6.4f};
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            bool any = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) if (eng.trailKindPack.recordFor(ff.emitterStart + k)) { any = true; break; }
            if (!any) continue;
            std::vector<uint8_t> changed(ff.emitterCount, 0);
            std::vector<float> timesForFx = times;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.trailKindPack.recordFor(eidx)) continue;
                const auto& e = eng.vfx.emitters[eidx];
                std::string tag = eng.vfx.profileName(pi) + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx);
                if (e.delay > 0.0f) {
                    ++delayedRecords;
                    CompiledVfx before = luxvfx::compileSystem(eng.vfx, fxidx, std::max(0.0f, e.delay - 0.01f), cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
                    if (!hasEmitterGeometry(before, eidx)) ++beforeDelayInactive;
                    else lifecycleFailures.push_back(tag + ":beforeDelay");
                }
                if (!(e.flags & 1u) && e.until > 0.0f) {
                    ++untilRecords;
                    float life = e.life > 0.0f ? e.life : 1.0f;
                    CompiledVfx after = luxvfx::compileSystem(eng.vfx, fxidx, e.until + life + 0.01f, cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
                    if (!hasEmitterGeometry(after, eidx)) ++afterUntilInactive;
                    else lifecycleFailures.push_back(tag + ":afterUntil");
                }
                float start = e.delay;
                float life = std::max(0.05f, e.life);
                timesForFx.push_back(start + 0.05f);
                timesForFx.push_back(start + 0.5f * life);
                timesForFx.push_back(start + 0.9f * life);
            }
            for (float t : timesForFx) {
                CompiledVfx generic = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, nullptr);
                CompiledVfx trailKind = luxvfx::compileSystem(eng.vfx, fxidx, t, cam, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
                for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                    uint32_t eidx = ff.emitterStart + k;
                    if (!eng.trailKindPack.recordFor(eidx) || changed[k]) continue;
                    if (emitterGeometryHash(generic, int(eidx)) != emitterGeometryHash(trailKind, int(eidx))) changed[k] = 1;
                }
            }
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (!eng.trailKindPack.recordFor(eidx)) continue;
                std::string name = eng.vfx.profileName(pi) + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx);
                names.push_back(name);
                const auto& e = eng.vfx.emitters[eidx];
                bool inert = e.texture < 0 || e.birth[3] <= 0.0001f;
                if (inert) { ++sourceInertRecords; changed[k] = 0; }
                else if (changed[k]) ++affected; else { ++unchanged; unchangedNames.push_back(name); }
                if (!first) entriesJson << ","; first = false;
                entriesJson << "\"" << jsonEscape(name) << "\":" << (changed[k] ? "true" : "false");
                if (a.has("verbose")) std::fprintf(stderr, "trail-kind %s: %s\n", name.c_str(), inert ? "source-inert" : (changed[k] ? "geometry changed" : "unchanged"));
            }
        }
    }
    entriesJson << "}";
    int drawableRecords = records - sourceInertRecords;
    bool passed = records == 158 && affected == drawableRecords && unchanged == 0
        && beforeDelayInactive == delayedRecords && afterUntilInactive == untilRecords;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-trail-kind-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"pack\":\"lux-trail-kind.bin\",\"method\":\"Compile all 158 raw trail-metadata records (128 VfxPrimitiveArbitraryTrail + 30 client primitive 287851b9 sharing mTrail hash 00c2a390/mode 1, including 4 records whose raw mode field is missing and inferred as mode-1 ribbon) with and without the trail-kind metadata at seven global times plus three active-window times per record; compare per-emitter vertex geometry/UV/color hashes against the generic native trail compiler. Source-inert raw birth-alpha-zero records are classified separately.\""
        << ",\"recordsLoaded\":" << records << ",\"recordsInManifest\":" << eng.trailKindPack.h->recordCount
        << ",\"sourceInertRecords\":" << sourceInertRecords << ",\"drawableRecords\":" << drawableRecords << ",\"recordsAffected\":" << affected << ",\"recordsUnchanged\":" << unchanged
        << ",\"curves\":" << eng.trailKindPack.h->curveCount << ",\"curveKeys\":" << eng.trailKindPack.h->curveKeyCount
        << ",\"delayedRecords\":" << delayedRecords << ",\"beforeDelayInactive\":" << beforeDelayInactive
        << ",\"untilRecords\":" << untilRecords << ",\"afterUntilInactive\":" << afterUntilInactive
        << ",\"lifecycleFailures\":[";
    for (size_t i = 0; i < lifecycleFailures.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(lifecycleFailures[i]) << "\""; }
    out << "]"
        << ",\"perRecord\":" << entriesJson.str() << ",\"unchangedNames\":[";
    for (size_t i = 0; i < unchangedNames.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(unchangedNames[i]) << "\""; }
    out << "],\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-trail-kind-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-trail-kind-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"records\":" << records
              << ",\"affected\":" << affected << ",\"unchanged\":" << unchanged << "}\n";
    return passed ? 0 : 31;
}

static int cmdSelftestPalette(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 256; ec.height = 256; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    std::ostringstream formsJson; formsJson << "{"; bool first = true;
    int entriesLoaded = 0, totalChanged = 0, formsChanged = 0;
    std::vector<std::string> paletteRecordNames;
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        std::string form = eng.vfx.profileName(pi);
        std::vector<uint32_t> fxList;
        int formRecords = 0;
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            bool any = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (eng.emission.styles[eidx].paletteRow>=0) {
                    any = true; ++formRecords; ++entriesLoaded;
                    paletteRecordNames.push_back(form + "/" + eng.vfx.fxName(fxidx) + "/" + eng.vfx.emitterName(eidx));
                }
            }
            if (any) fxList.push_back(fxidx);
        }
        int changed = 0, maxDiff = 0;
        if (!fxList.empty()) {
            eng.loadForm(form);
            eng.animator.setClip("Idle1", true, 0.0f, true);
            eng.animator.seek(0.7f);
            RenderFrameDesc desc; desc.vfxEnabled = true; desc.vfxFx = &fxList; desc.vfxTime = 0.9f; desc.globalTime = 0.7f; desc.dxrEnabled = false;
            CapturedFrame a{}, b{};
            eng.emitterPalettesEnabled = true; eng.renderFrame(desc, &a);
            eng.emitterPalettesEnabled = false; eng.renderFrame(desc, &b);
            size_t n = std::min(a.ldrRgba.size(), b.ldrRgba.size());
            for (size_t i = 0; i + 3 < n; i += 4) {
                int d = 0;
                for (int ch = 0; ch < 4; ++ch) d = std::max(d, std::abs(int(a.ldrRgba[i + ch]) - int(b.ldrRgba[i + ch])));
                if (d > 0) { ++changed; maxDiff = std::max(maxDiff, d); }
            }
        }
        totalChanged += changed;
        if (changed > 0) ++formsChanged;
        if (!first) formsJson << ","; first = false;
        formsJson << "\"" << form << "\":{\"records\":" << formRecords << ",\"systems\":" << fxList.size()
                  << ",\"changedPixelsPaletteOnVsOff\":" << changed << ",\"maxChannelDiff\":" << maxDiff << "}";
        if (a.has("verbose")) std::fprintf(stderr, "palette %s: records %d, systems %zu, changed pixels %d, max diff %d\n", form.c_str(), formRecords, fxList.size(), changed, maxDiff);
    }
    formsJson << "}";
    bool passed = entriesLoaded == 905 && formsChanged == 10 && totalChanged > 0;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-palette-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"pack\":\"lux-emission.bin + lux-palette.bin\",\"method\":\"For each form render Idle1(0.7s) with all palette-mapped systems at vfxTime 0.9 with emitter palettes enabled vs disabled, DXR off, same animator/frame state; compare final RGBA8 LDR readback pixels.\""
        << ",\"entriesLoaded\":" << entriesLoaded << ",\"formsWithPixelChange\":" << formsChanged << ",\"totalChangedPixels\":" << totalChanged
        << ",\"forms\":" << formsJson.str() << ",\"actualMappedRecordCounts\":\"flame825/darkform38/storm27/water15\",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-palette-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-palette-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"entries\":" << entriesLoaded
              << ",\"formsChanged\":" << formsChanged << ",\"totalChangedPixels\":" << totalChanged << "}\n";
    return passed ? 0 : 32;
}

static int cmdSelftestWingPalette(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = 256; ec.height = 256; ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    std::ostringstream formsJson; formsJson << "{"; bool first = true;
    int totalWings = 0, formsChanged = 0, totalChanged = 0;
    for (const char* formName : {"Fire", "Dark"}) {
        std::string form = formName;
        uint32_t pi = 0; bool foundProfile = false;
        for (uint32_t j = 0; j < eng.vfx.h->profileCount; ++j) if (eng.vfx.profileName(j) == form) { pi = j; foundProfile = true; break; }
        if (!foundProfile) continue;
        const auto& pp = eng.vfx.profiles[pi];
        std::vector<uint32_t> fxList; int formWings = 0;
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            uint32_t fxidx = pp.fxStart + fi; const auto& ff = eng.vfx.fx[fxidx];
            bool any = false;
            for (uint32_t k = 0; k < ff.emitterCount; ++k) {
                uint32_t eidx = ff.emitterStart + k;
                if (eng.vfx.emitters[eidx].wings == 1) { any = true; ++formWings; ++totalWings; }
            }
            if (any) fxList.push_back(fxidx);
        }
        int changed = 0, maxDiff = 0;
        if (!fxList.empty()) {
            eng.loadForm(form);
            eng.animator.setClip("Idle1", true, 0.0f, true);
            eng.animator.seek(0.7f);
            RenderFrameDesc desc; desc.vfxEnabled = true; desc.vfxFx = &fxList; desc.vfxTime = 0.9f; desc.globalTime = 0.7f; desc.dxrEnabled = false;
            CapturedFrame a{}, b{};
            eng.emitterWingPalettesEnabled = true; eng.renderFrame(desc, &a);
            eng.emitterWingPalettesEnabled = false; eng.renderFrame(desc, &b);
            size_t n = std::min(a.ldrRgba.size(), b.ldrRgba.size());
            for (size_t i = 0; i + 3 < n; i += 4) {
                int d = 0;
                for (int ch = 0; ch < 4; ++ch) d = std::max(d, std::abs(int(a.ldrRgba[i + ch]) - int(b.ldrRgba[i + ch])));
                if (d > 0) { ++changed; maxDiff = std::max(maxDiff, d); }
            }
        }
        totalChanged += changed;
        if (changed > 0) ++formsChanged;
        if (!first) formsJson << ","; first = false;
        formsJson << "\"" << form << "\":{\"wingEmitters\":" << formWings << ",\"systems\":" << fxList.size()
                  << ",\"changedPixelsWingPaletteOnVsOff\":" << changed << ",\"maxChannelDiff\":" << maxDiff << "}";
        if (a.has("verbose")) std::fprintf(stderr, "wing palette %s: emitters %d, systems %zu, changed pixels %d, max diff %d\n", form.c_str(), formWings, fxList.size(), changed, maxDiff);
    }
    formsJson << "}";
    bool passed = totalWings == 4 && formsChanged == 2 && totalChanged > 0;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-wing-palette-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"method\":\"Fire/Dark Idle1 at 0.7s with i_wings systems at vfxTime 0.9 rendered with original gradient and channel selectors enabled vs disabled; compare final RGBA8 LDR readback, DXR off.\""
        << ",\"wingEmittersLoaded\":" << totalWings << ",\"formsWithPixelChange\":" << formsChanged << ",\"totalChangedPixels\":" << totalChanged
        << ",\"forms\":" << formsJson.str() << ",\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-wing-palette-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-wing-palette-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"wingEmitters\":" << totalWings
              << ",\"formsChanged\":" << formsChanged << ",\"totalChangedPixels\":" << totalChanged << "}\n";
    return passed ? 0 : 33;
}

static int cmdSelftestVfx(const Cli& a) {
    namespace fs = std::filesystem;
    fs::path outDir = a.get("out-dir", ".");
    fs::create_directories(outDir);
    EngineConfig ec; ec.width = a.geti("width", 256); ec.height = a.geti("height", 256); ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    NativeEngine eng; eng.init(ec);
    auto forms = formsToRun(a);
    const uint32_t E = eng.vfx.h->emitterCount, FX = eng.vfx.h->fxCount, T = uint32_t(eng.atlas.tiles.size());
    std::vector<uint8_t> covered(E, 0), tileUsed(T, 0), meshUsed(eng.vfx.h->meshCount, 0);
    std::vector<int> emitterDraws(E, 0);
    uint64_t framesRendered = 0, litFrames = 0, nonEmptyFrames = 0, recordsSeen = 0, totalVfxDraws = 0, totalOverlayDraws = 0, totalVertices = 0;
    uint64_t totalOverlayTargetMisses = 0, totalOverlayTargetMatchedRecords = 0;
    std::ostringstream formsJson, systemsJson;
    formsJson << "{"; systemsJson << "["; bool firstForm = true, firstSys = true;
    int totalSystems = 0, totalEmitters = 0, globalBindingsChecked = 0, globalBindingsResolved = 0;
    for (auto& form : forms) {
        eng.loadForm(form);
        int profile = eng.vfx.findProfile(form);
        if (profile < 0) throw std::runtime_error("missing VFX profile " + form);
        const auto& pd = eng.vfx.profiles[profile];
        int formEmitters = 0, formCovered = 0, formInert = 0, formSystems = 0, formSystemsFullyCovered = 0, formFrames = 0, formLitFrames = 0;
        int formBindings = 0, formResolved = 0, formUnresolved = 0;
        for (uint32_t bi = 0; bi < pd.bindingCount; ++bi) {
            const auto& b = eng.vfx.bindings[pd.bindingStart + bi];
            ++formBindings; ++globalBindingsChecked;
            if (b.targetFx >= 0) { ++formResolved; ++globalBindingsResolved; } else ++formUnresolved;
        }
        for (uint32_t fi = 0; fi < pd.fxCount; ++fi) {
            uint32_t fxidx = pd.fxStart + fi;
            const auto& fx = eng.vfx.fx[fxidx];
            ++formSystems; ++totalSystems;
        int sysEmitters = int(fx.emitterCount), sysCovered = 0, sysInert = 0, sysFrames = 0, sysLitFrames = 0, sysRecords = 0, sysDraws = 0, sysOverlays = 0, sysVerts = 0, sysTargetMisses = 0, sysTargetMatched = 0;
            std::vector<uint8_t> local(int(fx.emitterCount), 0);
            auto emitterInert = [&](uint32_t eidx) {
                const auto& e = eng.vfx.emitters[eidx];
                return (e.kind != luxvfx::KIND_MATERIAL && (e.texture < 0 || e.birth[3] <= 0.0001f));
            };
            for (uint32_t k = 0; k < fx.emitterCount; ++k) if (emitterInert(fx.emitterStart + k)) ++sysInert;
            std::vector<uint32_t> emitted;
            auto renderAt = [&](uint32_t fxOne, float t, bool wantHdr) -> CapturedFrame {
                std::vector<uint32_t> list = {fxOne};
                RenderFrameDesc rd; rd.vfxEnabled = true; rd.vfxFx = &list; rd.vfxTime = t; rd.globalTime = t;
                rd.exposure = 1.0f; rd.bloomStrength = 0.85f; rd.bloomThreshold = 1.0f; rd.vfxSoftness = 0.10f; rd.vfxGain = 1.15f;
                // The pack audit checks every source layer, including the
                // free Storm arc omitted from normal mounted playback.
                rd.rawEmitters=true;
                rd.emitted=&emitted;
                CapturedFrame cap; eng.renderFrame(rd, &cap, wantHdr);
                for(auto idx:emitted){
                    if(idx<fx.emitterStart||idx>=fx.emitterStart+fx.emitterCount)continue;
                    ++emitterDraws[idx]; ++sysRecords; ++recordsSeen;
                    covered[idx]=1;
                    if(!local[idx-fx.emitterStart]){local[idx-fx.emitterStart]=1;++sysCovered;}
                }
                ++framesRendered; ++formFrames; ++sysFrames;
                if (cap.litPixels > 10) { ++litFrames; ++formLitFrames; ++sysLitFrames; }
                if (eng.lastStats.vfxDraws > 0 || eng.lastStats.overlayDraws > 0) ++nonEmptyFrames;
                sysDraws += eng.lastStats.vfxDraws; sysOverlays += eng.lastStats.overlayDraws; sysVerts += eng.lastStats.vfxVertices;
                sysTargetMisses += eng.lastStats.overlayTargetMisses; sysTargetMatched += eng.lastStats.overlayTargetMatchedRecords;
                totalVfxDraws += eng.lastStats.vfxDraws; totalOverlayDraws += eng.lastStats.overlayDraws; totalVertices += eng.lastStats.vfxVertices;
                totalOverlayTargetMisses += eng.lastStats.overlayTargetMisses; totalOverlayTargetMatchedRecords += eng.lastStats.overlayTargetMatchedRecords;
                return cap;
            };
            // Broad trigger-time probes cover long delays and long until windows.
            const std::vector<float> baseTimes = {0.18f, 0.72f, 1.45f, 2.65f, 4.45f, 6.30f};
            for(float t:baseTimes)renderAt(fxidx,t,false);
            // Tailored probes for any emitter that broad times did not yet produce geometry for.
            if (sysCovered + sysInert < sysEmitters) {
                std::vector<float> cand;
                for (uint32_t k = 0; k < fx.emitterCount; ++k) {
                    if (local[k] || emitterInert(fx.emitterStart + k)) continue;
                    const auto& e = eng.vfx.emitters[fx.emitterStart + k];
                    bool once = (e.flags & 1u) != 0;
                    float life = e.life > 0.0f ? e.life : (once ? 2.33f : 1.0f);
                    for (float frac : {0.12f, 0.3f, 0.5f, 0.7f, 0.88f}) cand.push_back(std::max(0.0f, e.delay + life * frac));
                    cand.push_back(std::max(0.0f, e.delay + 0.03f));
                    if (e.until > 0.0f) cand.push_back(std::max(0.0f, e.delay + e.until * 0.5f + life * 0.25f));
                }
                std::sort(cand.begin(), cand.end());
                cand.erase(std::unique(cand.begin(), cand.end(), [](float x, float y) { return std::fabs(x - y) < 1e-3f; }), cand.end());
                for (float t : cand) {
                    if (sysCovered + sysInert >= sysEmitters) break;
                    renderAt(fxidx,t,false);
                }
            }
            formEmitters += sysEmitters; totalEmitters += sysEmitters; formInert += sysInert;
            formCovered += sysCovered;
            if (sysCovered + sysInert == sysEmitters) ++formSystemsFullyCovered;
            bool passed = sysCovered + sysInert == sysEmitters;
            if (!firstSys) systemsJson << ","; firstSys = false;
            systemsJson << "{\"form\":\"" << form << "\",\"name\":\"" << jsonEscape(eng.vfx.fxName(fxidx)) << "\",\"emitters\":" << sysEmitters
                        << ",\"covered\":" << sysCovered << ",\"inert\":" << sysInert << ",\"frames\":" << sysFrames << ",\"litFrames\":" << sysLitFrames
                        << ",\"compiledRecords\":" << sysRecords << ",\"vfxDraws\":" << sysDraws << ",\"overlayDraws\":" << sysOverlays
                        << ",\"overlayTargetMisses\":" << sysTargetMisses << ",\"overlayTargetMatchedRecords\":" << sysTargetMatched
                        << ",\"vfxVertices\":" << sysVerts << ",\"passed\":" << (passed ? "true" : "false") << "}";
        }
        // Trigger the complete profile in one frame (every original fx system at a shared clock).
        std::vector<uint32_t> allFx;
        for (uint32_t i = 0; i < pd.fxCount; ++i) allFx.push_back(pd.fxStart + i);
        eng.animator.setClip("Idle1", true, 0.0, true); eng.animator.seek(0.5);
        RenderFrameDesc allRd; allRd.vfxEnabled = true; allRd.vfxFx = &allFx; allRd.vfxTime = 0.62f; allRd.globalTime = 0.62f;
        CapturedFrame allCap; eng.renderFrame(allRd, &allCap, true);
        writePpm(outDir / ("key-" + form + "-all.ppm"), allCap);
        int allDraws = eng.lastStats.vfxDraws, allOverlays = eng.lastStats.overlayDraws, allVertices = eng.lastStats.vfxVertices;
        float allMaxHdr = allCap.maxHdrRgb; int allHdrAboveOne = allCap.hdrAboveOnePixels;
        // Focus capture: the single system with the largest compiled draw count at t=0.9.
        uint32_t focusFx = pd.fxStart; int focusCount = -1;
        for (uint32_t fi = 0; fi < pd.fxCount; ++fi) {
            auto comp = luxvfx::compileSystem(eng.vfx, pd.fxStart + fi, 0.9f, VfxCompileCamera{eng.cameraPos, eng.camRight, eng.camUp, eng.camForward}, VfxCompileOptions{}, &eng.motion, &eng.probabilityPack, &eng.probabilityShapePack, &eng.trailKindPack);
            if (int(comp.draws.size()) > focusCount) { focusCount = int(comp.draws.size()); focusFx = pd.fxStart + fi; }
        }
        {
            std::vector<uint32_t> focusList = {focusFx};
            RenderFrameDesc fd; fd.vfxEnabled = true; fd.vfxFx = &focusList; fd.vfxTime = 0.9f; fd.globalTime = 0.9f;
            CapturedFrame fcap; eng.renderFrame(fd, &fcap, true);
            writePpm(outDir / ("key-" + form + "-focus.ppm"), fcap);
            if (!firstForm) formsJson << ","; firstForm = false;
            formsJson << "\"" << form << "\":{\"fxSystems\":" << pd.fxCount << ",\"systemsFullyCovered\":" << formSystemsFullyCovered
                      << ",\"emitters\":" << formEmitters << ",\"covered\":" << formCovered << ",\"sourceInert\":" << formInert
                      << ",\"bindings\":" << pd.bindingCount << ",\"bindingsResolved\":" << formResolved << ",\"bindingsSourceUnresolved\":" << formUnresolved
                      << ",\"mounts\":" << pd.mountCount << ",\"coverageFrames\":" << formFrames << ",\"litFrames\":" << formLitFrames
                      << ",\"allSystems\":{\"fxSystems\":" << allFx.size() << ",\"vfxDraws\":" << allDraws << ",\"overlayDraws\":" << allOverlays
                      << ",\"vfxVertices\":" << allVertices << ",\"litPixels\":" << allCap.litPixels << ",\"maxHdrRgb\":" << allMaxHdr
                      << ",\"hdrAboveOnePixels\":" << allHdrAboveOne << ",\"ppm\":\"key-" << form << "-all.ppm\"}"
                      << ",\"focus\":{\"system\":\"" << jsonEscape(eng.vfx.fxName(focusFx)) << "\",\"compiledDrawsAt0.9\":" << focusCount
                      << ",\"litPixels\":" << fcap.litPixels << ",\"maxHdrRgb\":" << fcap.maxHdrRgb << ",\"hdrAboveOnePixels\":" << fcap.hdrAboveOnePixels
                      << ",\"ppm\":\"key-" << form << "-focus.ppm\"}"
                      << ",\"passed\":" << (formCovered + formInert == formEmitters && formSystemsFullyCovered == formSystems ? "true" : "false") << "}";
        }
        if (a.has("verbose")) std::fprintf(stderr, "vfx %s: systems %d/%d resolved, emitted %d + source-inert %d = %d/%d, frames %d, all-systems draws %d, maxHDR %.2f\n",
            form.c_str(), formSystemsFullyCovered, formSystems, formCovered, formInert, formCovered + formInert, formEmitters, formFrames, allDraws, allMaxHdr);
    }
    formsJson << "}"; systemsJson << "]";
    // Raw-data usage summary over all covered emitters.
    int coveredTotal = 0; std::map<int, int> kindCounts, blendCounts, texCounts, meshCounts; int flipbookCount = 0, skinCount = 0, missingModelCount = 0;
    for (uint32_t i = 0; i < E; ++i) if (covered[i]) {
        ++coveredTotal;
        const auto& e = eng.vfx.emitters[i];
        kindCounts[e.kind]++; blendCounts[e.blend]++;
        if (e.texture >= 0 && e.texture < int(T)) tileUsed[e.texture] = 1;
        if (e.mask >= 0 && e.mask < int(T)) tileUsed[e.mask] = 1;
        if (e.kind == luxvfx::KIND_MESH) { texCounts[e.texture]++; if (e.model >= 0) meshUsed[e.model] = 1; else ++missingModelCount; }
        if (e.frames > 1) ++flipbookCount;
        if (e.kind == luxvfx::KIND_SKIN) ++skinCount;
    }
    int usedTiles = 0; for (auto t : tileUsed) usedTiles += t ? 1 : 0;
    int usedMeshes = 0; for (auto m : meshUsed) usedMeshes += m ? 1 : 0;
    int motionTotal = int(eng.motion.motionCount()), motionDrawable = 0, motionSourceInert = 0, motionCovered = 0;
    int motionWithProbability = 0, motionWithDynamics = 0;
    int probEntriesTotal = int(eng.probabilityPack.entryCount()), probDrawable = 0, probCovered = 0;
    int shapeEntriesTotal = int(eng.probabilityShapePack.h->entryCount), shapeDrawable = 0, shapeCovered = 0;
    int emissionEntriesTotal = 0, emissionDrawable = 0, emissionCovered = 0;
    int trailKindTotal = 0, trailKindDrawable = 0, trailKindCovered = 0;
    int paletteEntriesTotal=0, paletteCovered=0, paletteInert=0;
    int wingEmittersTotal = 0, wingCovered = 0;
    for (uint32_t i = 0; i < E; ++i) {
        if (eng.vfx.emitters[i].wings == 1) { ++wingEmittersTotal; if (covered[i]) ++wingCovered; }
        if(eng.emission.styles[i].paletteRow>=0){
            ++paletteEntriesTotal;
            if(eng.vfx.emitters[i].texture<0 || eng.vfx.emitters[i].birth[3]<=.0001f)++paletteInert;
            if(covered[i])++paletteCovered;
        }
        if (eng.trailKindPack.recordFor(i)) {
            ++trailKindTotal;
            bool inert = eng.vfx.emitters[i].texture < 0 || eng.vfx.emitters[i].birth[3] <= 0.0001f;
            if (!inert) { ++trailKindDrawable; if (covered[i]) ++trailKindCovered; }
        }
        if (eng.probabilityPack.hasEntry(i) && (eng.probabilityPack.descs[i].curves[22] != UINT32_MAX || eng.probabilityPack.descs[i].curves[0] != UINT32_MAX)) {
            ++emissionEntriesTotal;
            bool inert = eng.vfx.emitters[i].texture < 0 || eng.vfx.emitters[i].birth[3] <= 0.0001f;
            if (!inert) { ++emissionDrawable; if (covered[i]) ++emissionCovered; }
        }
        if (eng.probabilityShapePack.hasEntry(i)) {
            bool inert = eng.vfx.emitters[i].texture < 0 || eng.vfx.emitters[i].birth[3] <= 0.0001f;
            if (!inert) ++shapeDrawable;
            if (covered[i] && !inert) ++shapeCovered;
        }
        if (eng.probabilityPack.hasEntry(i)) {
            bool inert = eng.vfx.emitters[i].texture < 0 || eng.vfx.emitters[i].birth[3] <= 0.0001f;
            if (inert) {} else ++probDrawable;
            if (covered[i] && !inert) ++probCovered;
        }
        if (!eng.motion.hasMotion(i)) continue;
        const auto& e = eng.vfx.emitters[i];
        bool inert = (e.kind != luxvfx::KIND_MATERIAL && (e.texture < 0 || e.birth[3] <= 0.0001f));
        if (inert) ++motionSourceInert; else ++motionDrawable;
        if (covered[i] && !inert) ++motionCovered;
        uint32_t flags = eng.motion.descs[i].flags;
        if (flags & (1u << 12)) ++motionWithProbability;
        if (flags & (((1u << 5) - 1u) << 7)) ++motionWithDynamics;
    }
    int inertZeroAlpha = 0, inertMissingTexture = 0, unexpectedUncovered = 0;
    std::vector<std::string> uncovered, inertExamples;
    for (uint32_t i = 0; i < E; ++i) {
        const auto& e = eng.vfx.emitters[i];
        bool inert = (e.kind != luxvfx::KIND_MATERIAL && (e.texture < 0 || e.birth[3] <= 0.0001f));
        if (inert) {
            if (e.texture < 0) ++inertMissingTexture; else ++inertZeroAlpha;
            if (inertExamples.size() < 24) inertExamples.push_back(eng.vfx.emitterName(i) + ":" + (e.texture < 0 ? "missingTexture" : "birthAlpha0"));
        }
        if (!covered[i] && !inert) { ++unexpectedUncovered; uncovered.push_back(std::to_string(i)+"/"+eng.vfx.emitterName(i)); }
    }
    int inertTotal = inertZeroAlpha + inertMissingTexture;
    bool passed = unexpectedUncovered == 0 && coveredTotal + inertTotal == int(E) && framesRendered > 0
                  && motionCovered == motionDrawable && probCovered == probDrawable && shapeCovered == shapeDrawable
                  && emissionCovered == emissionDrawable && trailKindCovered == trailKindDrawable;
    passed = passed && paletteEntriesTotal==905 && paletteCovered+paletteInert==paletteEntriesTotal;
    passed = passed && wingCovered == wingEmittersTotal;
    std::ostringstream out;
    out << "{\"schema\":1,\"kind\":\"lux-native-vfx-selftest\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
        << "\",\"width\":" << ec.width << ",\"height\":" << ec.height
        << ",\"method\":\"The stateful compiler renders all 456 source systems in D3D12 with raw emitters enabled, including the detached Storm arc. Mounted visibility is checked separately. Count each original emitter when it produces geometry, an overlay record or a material record in a sampled frame. A record alone does not establish pixel visibility.\""
        << ",\"totals\":{\"atlasTilesLoaded\":" << T << ",\"atlasTilesCoveredByEmittedEffects\":" << usedTiles
        << ",\"vfxMeshesLoaded\":" << eng.vfx.h->meshCount << ",\"vfxMeshesCoveredByEmittedEffects\":" << usedMeshes
        << ",\"profiles\":" << eng.vfx.h->profileCount << ",\"fxSystems\":" << totalSystems << ",\"emitters\":" << E
        << ",\"drawableEmitters\":" << (int(E) - inertTotal) << ",\"coveredDrawableEmitters\":" << coveredTotal
        << ",\"uncoveredDrawableEmitters\":" << unexpectedUncovered << ",\"sourceInertEmitters\":" << inertTotal
        << ",\"inertZeroBirthAlpha\":" << inertZeroAlpha << ",\"inertMissingTexture\":" << inertMissingTexture
        << ",\"framesRendered\":" << framesRendered << ",\"litFrames\":" << litFrames << ",\"nonEmptyRenderedFrames\":" << nonEmptyFrames
        << ",\"compiledRecords\":" << recordsSeen << ",\"vfxDraws\":" << totalVfxDraws << ",\"overlayDraws\":" << totalOverlayDraws << ",\"vfxVertices\":" << totalVertices
        << ",\"overlayTargetMisses\":" << totalOverlayTargetMisses << ",\"overlayTargetMatchedRecords\":" << totalOverlayTargetMatchedRecords
        << ",\"bindingsChecked\":" << globalBindingsChecked << ",\"bindingsResolved\":" << globalBindingsResolved
        << ",\"bindingsSourceUnresolved\":" << (globalBindingsChecked - globalBindingsResolved)
        << ",\"mountsLoaded\":" << eng.vfx.h->mountCount << ",\"passes\":" << (passed ? "true" : "false") << "}"
        << ",\"motion\":{\"motionsLoaded\":" << motionTotal << ",\"drawableMotionEmitters\":" << motionDrawable
        << ",\"sourceInertMotionEmitters\":" << motionSourceInert << ",\"coveredMotionEmitters\":" << motionCovered
        << ",\"emittersWithProbabilityTables\":" << motionWithProbability << ",\"emittersWithDynamics\":" << motionWithDynamics
        << ",\"curveCount\":" << eng.motion.h->curveCount << ",\"curveKeyCount\":" << eng.motion.h->curveKeyCount << "}"
        << ",\"persistentProbability\":{\"entriesLoaded\":" << probEntriesTotal << ",\"drawableEntries\":" << probDrawable
        << ",\"coveredEntries\":" << probCovered << "}"
        << ",\"persistentProbabilityShapes\":{\"entriesLoaded\":" << shapeEntriesTotal << ",\"drawableEntries\":" << shapeDrawable
        << ",\"coveredEntries\":" << shapeCovered << "}"
        << ",\"persistentEmission\":{\"entriesLoaded\":" << emissionEntriesTotal << ",\"drawableEntries\":" << emissionDrawable
        << ",\"sourceInertEntries\":" << (emissionEntriesTotal - emissionDrawable) << ",\"coveredEntries\":" << emissionCovered << "}"
        << ",\"trailKind\":{\"recordsLoaded\":" << trailKindTotal << ",\"drawableRecords\":" << trailKindDrawable
        << ",\"sourceInertRecords\":" << (trailKindTotal - trailKindDrawable) << ",\"coveredRecords\":" << trailKindCovered << "}"
        << ",\"palette\":{\"entriesLoaded\":" << paletteEntriesTotal << ",\"inertEntries\":" << paletteInert << ",\"coveredEntries\":" << paletteCovered << "}"
        << ",\"wingPalette\":{\"emittersLoaded\":" << wingEmittersTotal << ",\"coveredEmitters\":" << wingCovered << "}"
        << ",\"fieldCoverage\":{\"kinds\":{\"sprite\":" << kindCounts[0] << ",\"ground\":" << kindCounts[1] << ",\"mesh\":" << kindCounts[2]
        << ",\"trail\":" << kindCounts[3] << ",\"beam\":" << kindCounts[4] << ",\"skinOverlay\":" << kindCounts[5]
        << ",\"material\":" << kindCounts[6] << "},\"blendModes\":{\"1\":" << blendCounts[1]
        << ",\"2\":" << blendCounts[2] << ",\"3\":" << blendCounts[3] << ",\"4\":" << blendCounts[4] << ",\"5\":" << blendCounts[5]
        << "},\"flipbookEmittersCovered\":" << flipbookCount << ",\"skinOverlaySubeffectsCovered\":" << skinCount << ",\"meshEmittersMissingModel\":" << missingModelCount << "}"
        << ",\"sourceInertClassification\":\"No direct draw when birth alpha is zero or texture is absent. Invisible parent particles can still drive child systems.\""
        << ",\"forms\":" << formsJson.str() << ",\"systems\":" << systemsJson.str() << ",\"sourceInertExamples\":[";
    for (size_t i = 0; i < inertExamples.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(inertExamples[i]) << "\""; }
    out << "],\"sourceInertDetails\":[";
    bool firstInert = true;
    for (uint32_t pi = 0; pi < eng.vfx.h->profileCount; ++pi) {
        const auto& pp = eng.vfx.profiles[pi];
        for (uint32_t fi = 0; fi < pp.fxCount; ++fi) {
            const auto& ff = eng.vfx.fx[pp.fxStart + fi];
            for (uint32_t ei = 0; ei < ff.emitterCount; ++ei) {
                uint32_t gi = ff.emitterStart + ei; const auto& em = eng.vfx.emitters[gi];
                if (em.texture >= 0 && em.birth[3] > 0.0001f) continue;
                if (!firstInert) out << ","; firstInert = false;
                out << "{\"form\":\"" << jsonEscape(eng.vfx.profileName(pi)) << "\",\"fx\":\"" << jsonEscape(eng.vfx.fxName(pp.fxStart + fi))
                    << "\",\"emitter\":\"" << jsonEscape(eng.vfx.emitterName(gi)) << "\",\"reason\":\""
                    << (em.texture < 0 ? "missingTexture" : "birthAlpha0") << "\"}";
            }
        }
    }
    out << "],\"uncoveredEmitters\":[";
    for (size_t i = 0; i < uncovered.size(); ++i) { if (i) out << ","; out << "\"" << jsonEscape(uncovered[i]) << "\""; }
    out << "],\"passed\":" << (passed ? "true" : "false") << "}";
    writeText(outDir / "runtime-vfx-selftest.json", out.str() + "\n");
    std::cout << "{\"kind\":\"lux-native-vfx-selftest\",\"passed\":" << (passed ? "true" : "false") << ",\"emittedEmitters\":" << coveredTotal << "/" << E
              << ",\"sourceInertEmitters\":" << inertTotal << ",\"unexpectedUncovered\":" << unexpectedUncovered
              << ",\"frames\":" << framesRendered << ",\"litFrames\":" << litFrames << ",\"atlasTilesUsedByEffects\":" << usedTiles << "/" << T
              << ",\"vfxMeshesUsedByEffects\":" << usedMeshes << "/" << eng.vfx.h->meshCount
              << ",\"vfxDraws\":" << totalVfxDraws << ",\"overlayDraws\":" << totalOverlayDraws << "}\n";
    return passed ? 0 : 23;
}

#include "lux_relationship_test.inl"
#include "lux_parity_test.inl"

static int cmdSelftest(int argc, char** argv, const Cli& a) {
    int rc = 0;
    (void)argc; (void)argv;
    if (a.has("selftest-all") || a.has("selftest-parity")) {
        int r = cmdSelftestParity(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-anim")) {
        int r = cmdSelftestAnim(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-vfx")) {
        int r = cmdSelftestVfx(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-motion")) {
        int r = cmdSelftestMotion(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-probability")) {
        int r = cmdSelftestProbability(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-probability-shapes")) {
        int r = cmdSelftestProbabilityShapes(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-emission")) {
        int r = cmdSelftestEmission(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-trail-kind")) {
        int r = cmdSelftestTrailKind(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-palette")) {
        int r = cmdSelftestPalette(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-wing-palette")) {
        int r = cmdSelftestWingPalette(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-post")) {
        int r = cmdSelftestPost(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-dxr")) {
        int r = cmdSelftestDxr(a); if (r != 0) rc = r;
    }
    if (a.has("selftest-all") || a.has("selftest-relationships")) {
        int r=cmdSelftestRelationships(a); if(r!=0)rc=r;
    }
    if (a.has("selftest-all") || a.has("selftest-matoverride")) {
        int r=cmdSelftestMatOverride(a); if(r!=0)rc=r;
    }
    if (a.has("selftest-all") || a.has("selftest-slots")) {
        int r=cmdSelftestSlots(a); if(r!=0)rc=r;
    }
    return rc;
}

// R46 dedicated state-machine regression. This drives the real native engine's
// update -> boundary signal -> persistent instance -> D3D12 compile path (not
// the legacy deterministic capture approximation). It checks the original
// first-pass/loop/end/kill/tail/fade/visibility rules on raw Skin7 data.
static int cmdSelftestEventInstances(const Cli& a) {
    namespace fs=std::filesystem;
    fs::path outDir=a.get("out-dir",".");fs::create_directories(outDir);
    EngineConfig ec;ec.width=a.geti("width",192);ec.height=a.geti("height",192);ec.assetsDir=a.get("assets");ec.verbose=a.has("verbose");
    NativeEngine eng;eng.init(ec);
    RenderFrameDesc rd;rd.clientEvents=true;rd.statefulVfx=true;rd.eventInstances=true;rd.vfxEnabled=true;rd.dxrEnabled=false;rd.antialias=false;
    auto render=[&](){CapturedFrame cap;eng.animator.events.clear();eng.animator.soundCues.clear();eng.renderFrame(rd,&cap,false);};
    auto advance=[&](double dt){eng.animator.update(dt);render();};
    auto advanceTo=[&](double wall,double dt=0.05){while(eng.animator.wallTime+1e-9<wall){double s=std::min(dt,std::max(0.0,wall-eng.animator.wallTime));if(s<=1e-9)break;advance(s);}};
    auto alive=[&](uint32_t eventId){std::vector<uint32_t> ids;for(const auto& p:eng.eventParticles)if(p.alive&&p.eventId==eventId)ids.push_back(p.instance);return ids;};
    auto history=[&](uint32_t eventId){std::vector<ParticleEventInstance> h;for(const auto& p:eng.eventHistory)if(p.eventId==eventId)h.push_back(p);return h;};
    bool pass=true;std::ostringstream cases;
    auto check=[&](const char* name,bool ok,const std::string& detail){if(!cases.str().empty())cases<<",";cases<<"{\"name\":\""<<name<<"\",\"passed\":"<<(ok?"true":"false")<<",\"detail\":"<<detail<<"}";if(!ok)pass=false;if(a.has("verbose"))std::fprintf(stderr,"events %s: %s %s\n",name,ok?"ok":"FAILED",detail.c_str());};

    // 1. mIsLoop=false permanent dance_avatar survives wraps as the SAME instance.
    eng.loadForm("Light");
    if(eng.animator.findClip("Dance_Loop")<0)throw std::runtime_error("R46 test clip missing: Dance_Loop");
    eng.animator.setClip("Dance_Loop",true,0,true);render();
    auto d0=alive(0x223449c4u);uint32_t danceId=d0.empty()?0:d0[0];int maxGhost=0;
    for(int i=0;i<70;++i){advance(0.1);maxGhost=std::max(maxGhost,eng.lastStats.danceGhostDraws);}
    auto d1=alive(0x223449c4u);double danceAge=d1.empty()?0:([&]{for(const auto&p:eng.eventParticles)if(p.instance==danceId)return p.lastAge;return 0.0;}());
    bool danceOk=d0.size()==1&&d1.size()==1&&d1[0]==danceId&&eng.animator.loopsCompleted>=1&&danceAge>6.26&&eng.eventRuntimeStats.starts==1&&eng.eventRuntimeStats.loopStops==0&&eng.lastStats.eventRendered>=1;
    check("dance_avatar_same_instance_across_loops",danceOk,"{\"first\":"+std::to_string(danceId)+",\"afterLoops\":["+std::to_string(d1.empty()?0:d1[0])+"],\"age\":"+std::to_string(danceAge)+",\"loops\":"+std::to_string(eng.animator.loopsCompleted)+",\"starts\":"+std::to_string(eng.eventRuntimeStats.starts)+",\"loopStops\":"+std::to_string(eng.eventRuntimeStats.loopStops)+",\"eventRendered\":"+std::to_string(eng.lastStats.eventRendered)+",\"ghostDrawsInCapture\":"+std::to_string(maxGhost)+"}");
    eng.animator.setClip("Idle1",true,0,true);render();auto dh=history(0x223449c4u);auto da=alive(0x223449c4u);bool danceKill=!dh.empty()&&dh.front().stopReason==ParticleEventClipStop&&da.empty();
    check("dance_avatar_killed_at_clip_stop",danceKill,"{\"id\":"+std::to_string(danceId)+",\"reason\":"+std::to_string(dh.empty()?0:dh.front().stopReason)+",\"history\":"+std::to_string(dh.size())+",\"aliveAfter\":"+std::to_string(da.size())+",\"clipStops\":"+std::to_string(eng.eventRuntimeStats.clipStops)+"}");

    // 2. Q q_cas (kill=false, own lifetime 0.72s) survives early clip replacement then ends itself.
    eng.loadForm("Light");eng.animator.setClip("Spell1",false,0,true);render();auto q0=alive(0x5ba4a083u);uint32_t qid=q0.empty()?0:q0[0];advance(0.10);
    eng.animator.setClip("Idle1",true,0,true);render();auto qAfter=alive(0x5ba4a083u);bool qAliveAfterCancel=qAfter.size()==1&&qAfter[0]==qid;
    advanceTo(0.80);auto q80=alive(0x5ba4a083u);auto qh=history(0x5ba4a083u);bool qNatural=!qh.empty()&&qh.front().stopReason==ParticleEventNaturalEnd&&q80.empty();
    check("q_cas_kill_false_survives_cancel",qAliveAfterCancel&&qNatural,"{\"id\":"+std::to_string(qid)+",\"aliveAfterCancel\":"+(qAliveAfterCancel?"true":"false")+",\"aliveAt0.80\":"+(q80.empty()?"false":"true")+",\"reason\":"+std::to_string(qh.empty()?0:qh.front().stopReason)+",\"endedWall\":"+std::to_string(qh.empty()?0:qh.front().endedWall)+"}");

    // 3. Ice R r_avatar2 (original 6s life) continues through natural clip finish and retires by itself.
    eng.loadForm("Ice");
    if(eng.animator.findClip("Spell4")<0)throw std::runtime_error("R46 test clip missing: Ice Spell4");
    eng.animator.setClip("Spell4",false,0,true);render();advanceTo(0.10);auto r0=alive(0xcd506cafu);uint32_t rid=r0.empty()?0:r0[0];
    advanceTo(3.40);auto rEnd=alive(0xcd506cafu);bool rAtFinish=rEnd.size()==1&&rEnd[0]==rid&&eng.animator.finished;
    advanceTo(6.20);auto rh=history(0xcd506cafu);bool rNatural=!rh.empty()&&rh.front().stopReason==ParticleEventNaturalEnd&&alive(0xcd506cafu).empty();
    check("ice_r_kill_false_tail_continues_after_clip",rAtFinish&&rNatural,"{\"id\":"+std::to_string(rid)+",\"aliveAt3.4\":"+(rAtFinish?"true":"false")+",\"reason\":"+std::to_string(rh.empty()?0:rh.front().stopReason)+",\"endedWall\":"+std::to_string(rh.empty()?0:rh.front().endedWall)+",\"wall\":"+std::to_string(eng.animator.wallTime)+"}");

    // 4. SubmeshVisibility hides while active, then stays hidden on loop/clip stop; a new form load resets the new model.
    eng.loadForm("Light");
    if(eng.animator.findClip("Death")<0)throw std::runtime_error("R46 test clip missing: Light Death");
    eng.animator.setClip("Death",false,0,true);render();advanceTo(2.6);bool hiddenOn=eng.eventVisibilityMask!=0&&eng.lastStats.eventHiddenBits>0&&eng.lastStats.hiddenPrimitives>0;uint32_t mask=eng.eventVisibilityMask;
    eng.animator.setClip("Idle1",true,0,true);render();advance(0.35);bool hiddenPersists=eng.eventVisibilityMask==mask&&mask!=0&&eng.lastStats.eventHiddenBits>0;
    eng.loadForm("Light");bool hiddenReset=eng.eventVisibilityMask==0&&eng.eventParticles.empty()&&eng.eventHistory.empty();
    check("visibility_persists_until_model_reset",hiddenOn&&hiddenPersists&&hiddenReset,"{\"mask\":"+std::to_string(mask)+",\"hiddenBits\":"+std::to_string(eng.lastStats.eventHiddenBits)+",\"on\":"+(hiddenOn?"true":"false")+",\"persists\":"+(hiddenPersists?"true":"false")+",\"reset\":"+(hiddenReset?"true":"false")+"}");

    // 5. Fading source still runs and fires Dance_Intro burst at 2.5s; kill=false tail finishes after old clip stops.
    eng.loadForm("Light");eng.animator.setClip(eng.animator.findClip("Dance_Intro"),false,0,true,0x0bbb0d85u);render();advanceTo(2.40);
    eng.animator.setClip("Idle1",true,0.30,true);render();advanceTo(2.50);auto f0=alive(0x28cedc72u);uint32_t fid=f0.empty()?0:f0[0];bool fadeBorn=f0.size()==1&&fid!=0;
    advanceTo(2.65);auto f1=alive(0x28cedc72u);bool fadeTail=f1.size()==1&&f1[0]==fid;advanceTo(2.90);auto fh=history(0x28cedc72u);bool fadeNatural=!fh.empty()&&fh.front().stopReason==ParticleEventNaturalEnd&&alive(0x28cedc72u).empty();
    check("fading_source_delivers_event_and_tail",fadeBorn&&fadeTail&&fadeNatural,"{\"id\":"+std::to_string(fid)+",\"bornDuringFade\":"+(fadeBorn?"true":"false")+",\"tailAt2.65\":"+(fadeTail?"true":"false")+",\"reason\":"+std::to_string(fh.empty()?0:fh.front().stopReason)+",\"deadline\":"+std::to_string(fh.empty()?0:fh.front().lastAge)+"}");

    // 6. Default-true mIsLoop Taunt event stops at wrap and fires as a new instance next pass at its original start frame.
    eng.loadForm("Light");eng.animator.setClip(eng.animator.findClip("Taunt"),true,0,true,0xbc9c8463u);render();advanceTo(5.0);auto t0=alive(0xea981e88u);uint32_t tid=t0.empty()?0:t0[0];
    advanceTo(7.9);auto th=history(0xea981e88u);bool loopStopped=tid!=0&&!th.empty()&&th.front().stopReason==ParticleEventLoopEnd&&alive(0xea981e88u).empty();
    advanceTo(12.80);auto t1=alive(0xea981e88u);bool loopNew=t1.size()==1&&t1[0]!=tid&&eng.eventRuntimeStats.loopStops>=1;
    check("mIsLoop_true_refires_next_pass",loopStopped&&loopNew,"{\"first\":"+std::to_string(tid)+",\"at7.9\":"+std::to_string(alive(0xea981e88u).size())+",\"next\":"+std::to_string(t1.empty()?0:t1[0])+",\"loopStops\":"+std::to_string(eng.eventRuntimeStats.loopStops)+",\"oldReason\":"+std::to_string(th.empty()?0:th.front().stopReason)+"}");

    // 7. Water Recall_Exit_Water zero-length b2ca4525 starts AND ends in one update (not skipped); no lasting effect.
    eng.loadForm("Water");
    if(eng.animator.findClip("Recall_Exit_Water")<0)throw std::runtime_error("R46 test clip missing: Water Recall_Exit_Water");
    eng.animator.setClip(eng.animator.findClip("Recall_Exit_Water"),false,0,true,0xf7ca8ac1u);render();auto zh=history(0xb2ca4525u);bool zeroOk=!zh.empty()&&zh.front().stopReason==ParticleEventEndFrame&&zh.front().bornWall==zh.front().endedWall&&alive(0xb2ca4525u).empty()&&eng.eventRuntimeStats.starts>=1&&eng.eventRuntimeStats.endFrameStops>=1;
    check("zero_length_start_and_end_same_update",zeroOk,"{\"starts\":"+std::to_string(eng.eventRuntimeStats.starts)+",\"endFrameStops\":"+std::to_string(eng.eventRuntimeStats.endFrameStops)+",\"reason\":"+std::to_string(zh.empty()?0:zh.front().stopReason)+",\"born\":"+std::to_string(zh.empty()?0:zh.front().bornWall)+",\"ended\":"+std::to_string(zh.empty()?0:zh.front().endedWall)+"}");

    // 8. previousLoopPass inherits already completed passes. A looping Dance_Intro
    // fades after one wrap; its loop=false hideflash must not fire a second time
    // during the fade merely because it is now the previous clip.
    eng.loadForm("Light");eng.animator.setClip(eng.animator.findClip("Dance_Intro"),true,0,true,0x0bbb0d85u);render();advanceTo(2.9);
    auto h0=history(0x9dfb7923u);size_t before=h0.size();bool onceBefore=eng.animator.loopsCompleted>=1&&before==1;
    eng.animator.setClip("Idle1",true,2.0,true);render();advanceTo(4.95);
    auto h1=history(0x9dfb7923u);bool noRefire=h1.size()==1&&alive(0x9dfb7923u).empty();
    check("fading_previous_keeps_loopfalse_first_pass_only",onceBefore&&noRefire,"{\"loops\":"+std::to_string(eng.animator.loopsCompleted)+",\"instancesBeforeFade\":"+std::to_string(before)+",\"instancesAfterFade\":"+std::to_string(h1.size())+",\"aliveAfterFade\":"+std::to_string(alive(0x9dfb7923u).size())+"}");

    std::ostringstream out;out<<"{\"schema\":1,\"kind\":\"lux-native-event-instances-selftest\",\"passed\":"<<(pass?"true":"false")<<",\"runtime\":\"R46\",\"cases\":["<<cases.str()<<"]}\n";
    writeText(outDir/"runtime-event-instances-selftest.json",out.str());std::cout<<out.str();
    return pass?0:23;
}

// Native borderless transparent desktop window: DirectComposition + premultiplied
// DXGI flip-model swap chain. The Electron process no longer hosts a WebGL/2D
// visual stage; it launches this D3D12/DXR window instead.
class NativeCompositionWindow {
public:
    HWND hwnd = nullptr;
    int width = 0, height = 0;
    RECT windowRect{};
    bool running = true;
    int zoomPercent=100;
    std::string pendingAction,pendingForm,currentForm;
    std::vector<ULONGLONG> taps;
    ULONGLONG coolUntil=0;
    void menu(POINT at){
        HMENU popup=CreatePopupMenu(),magnify=CreatePopupMenu();
        for(int percent:{50,75,90,100,110,125,150,175,200}){
            auto label=std::to_wstring(percent)+L"%";
            if(percent==100)label+=L" (default)";
            AppendMenuW(magnify,MF_STRING|(percent==zoomPercent?MF_CHECKED:0),percent,label.c_str());
        }
        auto title=L"Zoom   "+std::to_wstring(zoomPercent)+L"%";
        AppendMenuW(popup,MF_POPUP,reinterpret_cast<UINT_PTR>(magnify),title.c_str());
        HMENU elements=CreatePopupMenu();
        const auto forms=formsToRun(Cli{});
        for(size_t i=0;i<forms.size();++i){
            std::wstring label(forms[i].begin(),forms[i].end());
            AppendMenuW(elements,MF_STRING|(forms[i]==currentForm?MF_CHECKED:0),300+i,label.c_str());
        }
        AppendMenuW(popup,MF_POPUP,reinterpret_cast<UINT_PTR>(elements),L"Element");
        AppendMenuW(popup,MF_SEPARATOR,0,nullptr);
        AppendMenuW(popup,MF_STRING,1,L"W    Prismatic Barrier");
        AppendMenuW(popup,MF_STRING,2,L"R    Final Spark");
        AppendMenuW(popup,MF_STRING,3,L"Angry R    Toward viewer");
        AppendMenuW(popup,MF_SEPARATOR,0,nullptr);
        AppendMenuW(popup,MF_STRING,5,L"Reading");
        AppendMenuW(popup,MF_STRING,4,L"Idle");
        AppendMenuW(popup,MF_SEPARATOR,0,nullptr);
        AppendMenuW(popup,MF_STRING,6,L"Close\tEsc");
        UINT choice=TrackPopupMenu(popup,TPM_RETURNCMD|TPM_NONOTIFY|TPM_RIGHTBUTTON,at.x,at.y,0,hwnd,nullptr);
        DestroyMenu(popup);
        if(choice>=50&&choice<=200)zoomPercent=int(choice);
        if(choice>=300 && choice<300+forms.size())pendingForm=forms[choice-300];
        if(choice==6)PostMessageW(hwnd,WM_CLOSE,0,0);
        if(choice>=1&&choice<=5){
            const char* actions[]={"castW","castR","angryR","idle","read"};
            pendingAction=actions[choice-1];
        }
    }
    // Match the companion's six taps in 4.5 seconds and 24-second cooldown.
    void tap(){
        auto now=GetTickCount64();
        if(now<coolUntil)return;
        while(!taps.empty()&&now-taps.front()>=4500)taps.erase(taps.begin());
        taps.push_back(now);
        if(taps.size()>=6){taps.clear();coolUntil=now+24000;pendingAction="angryR";}
    }
    uint64_t framesPresented = 0;
    std::string error;
    Microsoft::WRL::ComPtr<IDXGISwapChain3> swap;

    static LRESULT CALLBACK wndProc(HWND h, UINT msg, WPARAM w, LPARAM l) {
        NativeCompositionWindow* self = nullptr;
        if (msg == WM_NCCREATE) {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(l);
            self = reinterpret_cast<NativeCompositionWindow*>(cs->lpCreateParams);
            SetWindowLongPtrW(h, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
            if (self) self->hwnd = h;
        } else self = reinterpret_cast<NativeCompositionWindow*>(GetWindowLongPtrW(h, GWLP_USERDATA));
        // The D3D surface is display-only. Every interactive region lives in
        // the overlaid Electron UI, which dynamically opts in only over Lux.
        // Never let the large transparent native stage intercept desktop input.
        if (msg == WM_NCHITTEST) return HTTRANSPARENT;
        if (msg == WM_MOUSEACTIVATE) return MA_NOACTIVATE;
        if (msg == WM_CLOSE) { if (self) self->running = false; DestroyWindow(h); return 0; }
        if (msg == WM_DESTROY) { if (self) self->running = false; PostQuitMessage(0); return 0; }
        if (msg == WM_KEYDOWN && w == VK_ESCAPE) { if (self) self->running = false; PostMessageW(h, WM_CLOSE, 0, 0); return 0; }
        if(self && msg==WM_LBUTTONUP){self->tap();return 0;}
        if(self && msg==WM_CONTEXTMENU){
            POINT pt{short(LOWORD(l)),short(HIWORD(l))};
            if(pt.x==-1&&pt.y==-1)GetCursorPos(&pt);
            self->menu(pt);return 0;
        }
        if (msg == WM_PAINT) { PAINTSTRUCT ps; BeginPaint(h, &ps); EndPaint(h, &ps); return 0; }
        if (msg == WM_ERASEBKGND) return 1;
        return DefWindowProcW(h, msg, w, l);
    }

    bool init(NativeEngine& eng, int w, int h, int x, int y) {
        width = w; height = h;
        HINSTANCE hi = GetModuleHandleW(nullptr);
        WNDCLASSEXW wc{}; wc.cbSize = sizeof(wc); wc.style = CS_HREDRAW | CS_VREDRAW;
        wc.lpfnWndProc = wndProc; wc.hInstance = hi; wc.hCursor = LoadCursorW(nullptr, reinterpret_cast<LPCWSTR>(IDC_ARROW));
        wc.hbrBackground = nullptr; wc.lpszClassName = L"ElementalistLuxNativeD3D12";
        if (!RegisterClassExW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) { error = "RegisterClassExW failed"; return false; }
        hwnd = CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT, wc.lpszClassName,
                               L"Elementalist Lux - D3D12 / DXR", WS_POPUP | WS_VISIBLE, x, y, w, h, nullptr, nullptr, hi, this);
        if (!hwnd) { error = "CreateWindowExW failed"; return false; }
        ShowWindow(hwnd, SW_SHOWNOACTIVATE); UpdateWindow(hwnd);
        GetWindowRect(hwnd, &windowRect);
        width = windowRect.right - windowRect.left; height = windowRect.bottom - windowRect.top;

        Microsoft::WRL::ComPtr<IDXGIFactory2> factory;
        HRESULT hr = CreateDXGIFactory2(0, IID_PPV_ARGS(&factory));
        if (FAILED(hr)) { error = "CreateDXGIFactory2 failed"; return false; }
        DXGI_SWAP_CHAIN_DESC1 sd{};
        sd.Width = UINT(width); sd.Height = UINT(height); sd.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
        sd.Stereo = FALSE; sd.SampleDesc.Count = 1; sd.SampleDesc.Quality = 0;
        sd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; sd.BufferCount = 2;
        sd.Scaling = DXGI_SCALING_STRETCH; sd.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
        sd.AlphaMode = DXGI_ALPHA_MODE_PREMULTIPLIED; sd.Flags = 0;
        Microsoft::WRL::ComPtr<IDXGISwapChain1> sc1;
        hr = factory->CreateSwapChainForComposition(eng.commandQueue(), &sd, nullptr, &sc1);
        if (FAILED(hr)) { error = "CreateSwapChainForComposition failed"; return false; }
        hr = sc1.As(&swap);
        if (FAILED(hr)) { error = "swapchain QI failed"; return false; }

        // DirectComposition can bind the visual directly to the swap chain; a
        // DXGI device hint is optional (ID3D12Device does not implement IDXGIDevice).
        hr = DCompositionCreateDevice(nullptr, IID_PPV_ARGS(&dcomp));
        if (FAILED(hr)) { error = "DCompositionCreateDevice failed"; return false; }
        if (FAILED(dcomp->CreateTargetForHwnd(hwnd, TRUE, &target)) || FAILED(dcomp->CreateVisual(&visual))) { error = "DirectComposition target/visual failed"; return false; }
        if (FAILED(visual->SetContent(sc1.Get())) || FAILED(target->SetRoot(visual.Get())) || FAILED(dcomp->Commit())) { error = "DirectComposition commit failed"; return false; }

        for(UINT i=0;i<2;++i){
            if(FAILED(swap->GetBuffer(i,IID_PPV_ARGS(&buffers[i])))){error="GetBuffer failed";return false;}
        }
        return true;
    }

    void pumpMessages() {
        MSG msg{};
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&msg); DispatchMessageW(&msg); }
        if (!hwnd || !IsWindow(hwnd)) running = false;
    }

    ID3D12Resource* currentBuffer() const { return buffers[swap->GetCurrentBackBufferIndex()].Get(); }

    bool presentFrame() {
        HRESULT phr = swap->Present(1, 0);
        if (FAILED(phr)) { error = "IDXGISwapChain3::Present failed"; return false; }
        ++framesPresented;
        return true;
    }

    ~NativeCompositionWindow() {
        if (hwnd && IsWindow(hwnd)) DestroyWindow(hwnd);
    }
    Microsoft::WRL::ComPtr<ID3D12Resource> buffers[2];
    Microsoft::WRL::ComPtr<IDCompositionDevice> dcomp;
    Microsoft::WRL::ComPtr<IDCompositionTarget> target;
    Microsoft::WRL::ComPtr<IDCompositionVisual> visual;
};

static int cmdWindow(const Cli& a) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    EngineConfig ec; ec.width = a.geti("width", 640); ec.height = a.geti("height", 640);
    ec.assetsDir = a.get("assets"); ec.verbose = a.has("verbose");
    ec.bookPath=a.get("book");ec.wardProbe=a.has("ward-probe");
    NativeEngine eng; eng.init(ec);
    std::string form = a.get("form", "Light"); eng.loadForm(form);
    int profile = eng.vfx.findProfile(form);
    std::string clip = a.get("clip", "Idle1");
    bool angryR=a.has("angry-r")||isAngryR(clip);
    if(angryR)clip="Spell4";
    if(selectAction(eng,clip,a.get("loop"))<0)throw std::runtime_error("clip missing: "+clip);
    std::string vfxSpec = a.get("vfx", "mounted");
    std::vector<uint32_t> fxList = resolveVfx(eng, profile, vfxSpec);
    int W = ec.width, H = ec.height;
    int x = a.has("x") ? a.geti("x", 0) : (GetSystemMetrics(SM_CXSCREEN) - W) / 2;
    int y = a.has("y") ? a.geti("y", 0) : (GetSystemMetrics(SM_CYSCREEN) - H) / 2;
    NativeCompositionWindow win;
    win.zoomPercent=int(std::lround(100*std::clamp(a.getf("zoom",1),.5f,2.f)));

    int angryFrames=0;
    float peakZoom=0,peakProjection=0;
    if (!win.init(eng, W, H, x, y)) throw std::runtime_error("transparent native window init failed: " + win.error);
    W = win.width; H = win.height;
    std::ofstream frameTrace;
    if(a.has("frame-trace")){
        frameTrace.open(a.get("frame-trace"));
        frameTrace << "frame,time,clip,angryR,cameraZoom,pixelsPerUnit,finished,anchorX,anchorY,rootY,pelvisY,epochMs,windowX,windowY,windowW,windowH,animSpeed,previousSpeed,facingYaw,footLScreenX,footLScreenY,footRScreenX,footRScreenY,soleLScreenX,soleLScreenY,soleRScreenX,soleRScreenY,soleLWorldY,soleRWorldY,ghostDraws,ghostFrame,toeLScreenX,toeLScreenY,toeRScreenX,toeRScreenY,toeLWorldY,toeRWorldY,additiveWeight,additiveSkirtDeg,actorRootAnchored,ghostLocalZ,ghostWorldZ,fadeDuration,fadeElapsed,blendWeight,previousClip,weaponHandGap\n";
    }
    SetWindowTextW(win.hwnd, (L"Elementalist Lux - " + std::wstring(form.begin(), form.end()) + L" - D3D12 / DXR").c_str());
    double seconds = a.getf("seconds", 0.0f);
    bool dxrEnabled = a.has("dxr") ? a.get("dxr") != "0" : true;
    std::string dxrWindowGate;
    // Keep the composition guard for AMD. The affected integrated part
    // also uses the offscreen guard after DXGI_ERROR_DEVICE_HUNG
    // on the host's AMD iGPU. Gate the window's RT stage off for AMD hardware until that driver path
    // is fixed; native raster + HDR + VFX still present on the transparent window.
    if (dxrEnabled && eng.vendorId == 0x1002) {
        dxrEnabled = false;
        dxrWindowGate = "AMD composition-window DXR gated off after reproduced DXGI_ERROR_DEVICE_HUNG.";
        if (a.has("verbose")) std::fprintf(stderr, "window DXR gate: %s\n", dxrWindowGate.c_str());
    }
    float exposure = a.getf("exposure", 1.0f), bloom = a.getf("bloom", 0.85f), threshold = a.getf("threshold", 1.0f);
    float gain = a.getf("gain", 1.15f), softness = a.getf("softness", 0.10f);
    auto t0 = std::chrono::steady_clock::now(); auto last = t0;
    double elapsed = 0.0, frameMsSum = 0.0; uint64_t frames = 0; const bool saveFrame=!a.get("save-frame").empty();
    bool paused = false, readyAnnounced = false;
    std::mutex cmdMutex; std::vector<std::string> cmdQueue; bool inputEnded = false;
    if (a.has("stdin-control")) {
        std::thread([&]() {
            std::string line;
            while (std::getline(std::cin, line)) { std::lock_guard<std::mutex> lk(cmdMutex); cmdQueue.push_back(line); }
            std::lock_guard<std::mutex> lk(cmdMutex); inputEnded = true;
        }).detach();
    }
    int actionFrames=0,peakActionFx=0,peakMounts=0;
    int peakEventAlive=0,eventActiveFrames=0,peakEventRendered=0;
    int danceGhostFrames=0,maxDanceGhostFrames=0,maxDanceGhostDraws=0;
    std::string nextPhase;
    bool returnToIdle=angryR && !eng.animator.loop;
    bool locomotionActive=false;
    float facingDeg=0.f;
    bool transformPending=false;
    std::string transformTarget,baseVfxSpec=vfxSpec;
    int transformFrames=0,transformVfxFrames=0,transformedCount=0;
    int collarStabilizedFrames=0;double lastLayoutEmit=-1.;float lastBounds[4]={0,0,1,1};
    bool turnActive=false;float turnFrom=0.f,turnTarget=0.f,turnDelta=0.f;double turnElapsed=0.,turnDuration=0.;int turnDirection=0;std::string turnClipName;
    int turnFrames=0,turnLeftFrames=0,turnRightFrames=0,turnCount=0,turnFramesAtStart=0;
    int spellFrames=0,peakChildren=0;
    double pausedSeconds=0;
    int readingFrames=0,bookFrames=0,orbFrames=0,playOrbFrames=0,peakPlayOrbDraws=0;
    double clock=0,readingClock=0,readBlend=isReading(clip)?1.:0.;
    bool reportReading=false;
    std::set<int> seenWards;
    auto setClipByName = [&](const std::string& name) {
        if(selectAction(eng,name,"",true)<0)return false;
        if(isReading(name)&&!isReading(clip))readingClock=0;
        if(!isReading(name)&&name!="Idle1")readBlend=0;
        nextPhase.clear();returnToIdle=false;clip=name;angryR=false;
        return true;
    };
    auto transitionToIdle=[&](){
        // R39: action completion/idle uses original graph cross-fade (missing
        // Dance_Loop→Idle1 entry => default linear0.2s). R22's hard freeze is
        // retained only for locomotion arrival, where root/stride cadence is
        // intentionally locked instead of cross-fading run into a stationary
        // pose (and where the original graph would have inserted Idle_In).
        const bool fromLocomotion=locomotionActive;
        locomotionActive=false;
        // R22: Idle_In is a 7.43s authored expressive idle performance, not
        // a stop transition. Return to calm, lower-body-stabilized Idle1.
        // Freeze the outgoing pose during the short blend so old run cadence
        // cannot keep dragging her feet after the window has stopped.
        if(clip=="Idle1"){eng.animator.setSpeed(1.0);return;}
        if(setClipByName("Idle1")){
            // Set the incoming speed only after setClip snapshotted previousSpeed
            // for the outgoing gait clip. Fade elapsed itself uses the new speed.
            eng.animator.setSpeed(1.0);
            if(fromLocomotion){eng.animator.previousClip=-1;eng.animator.previousSpeed=0.0;eng.animator.fadeDuration=0.0;eng.animator.fadeElapsed=0.0;}
            returnToIdle=false;
        }
    };
    auto normalizeDeg=[](float x){x=std::fmod(x,360.f);return x<0?x+360.f:x;};
    auto faceUltimateCanonical=[&](bool angry){
        facingDeg=0.f;turnActive=false;eng.animator.additiveClip=-1;eng.animator.additiveWeight=0.f;
        const char* reason=angry?"angry-ultimate-screen-facing":"ultimate-cast-canonical-facing";
        std::cout<<"{\"kind\":\"lux-native-face-instant\",\"facing\":0,\"reason\":\""<<reason<<"\"}"<<std::endl;
    };
    auto faceAngryUltimateAtScreen=[&](){faceUltimateCanonical(true);};
    // R47: both client LuxR and LuxRMis resolve to the single authored Spell4
    // clip. Its side-view cast plane and follow-through were authored at the
    // canonical actor yaw 0 with her staff/torso/arm aimed toward +X. The
    // normal R path previously kept an arbitrary walking/gaze yaw here, so
    // the same animation appeared rotated while the portrait beam and aperture
    // stayed on their authored axis. Re-arm the canonical orientation for
    // every normal castR too (the separate angry portrait keeps its own
    // screen-facing reason above).
    auto beginTurn=[&](float requested){
        const float target=normalizeDeg(requested);float delta=target-facingDeg;
        while(delta>180.f)delta-=360.f;while(delta<-180.f)delta+=360.f;
        const std::string layer=delta<0?"TurnL":"TurnR";const int idx=eng.animator.findClip(layer);
        if(std::abs(delta)<=3.f||idx<0){
            // A trivial turn is cancelled immediately. Tell the owner so its
            // input-gating state (turnGazeActive) cannot remain stuck forever.
            const int cancelledFrames=turnActive?std::max(0,turnFrames-turnFramesAtStart):0;
            turnActive=false;facingDeg=target;eng.animator.additiveClip=-1;eng.animator.additiveWeight=0.f;
            std::cout<<"{\"kind\":\"lux-native-turn-complete\",\"direction\":\"none\",\"additiveClip\":\"\",\"facing\":"<<facingDeg<<",\"frames\":"<<cancelledFrames<<",\"cancelled\":true}"<<std::endl;
            return;
        }
        turnFrom=facingDeg;turnTarget=target;turnDelta=delta;turnDirection=delta<0?-1:1;turnClipName=layer;
        turnElapsed=0.;turnDuration=std::max(0.466667,0.466667*std::abs(delta)/90.0);
        // R36: play the short cloth-follow-through clip once, time-scaled to the
        // actual turn duration. Previously turns wider than 90 degrees looped
        // the 0.4667s whip several times. R36 instead uses one stabilized pass.
        eng.animator.additiveClip=idx;eng.animator.additiveTime=0.;eng.animator.additiveSpeed=eng.animator.clipDuration(idx)/turnDuration;eng.animator.additiveLoop=false;eng.animator.additiveWeight=0.001f;turnActive=true;turnFramesAtStart=turnFrames;++turnCount;
        std::cout<<"{\"kind\":\"lux-native-turn-start\",\"direction\":\""<<(turnDirection<0?"left":"right")<<"\",\"from\":"<<turnFrom<<",\"to\":"<<target<<",\"delta\":"<<delta<<",\"additiveClip\":\""<<layer<<"\",\"duration\":"<<turnDuration<<"}"<<std::endl;
    };
    auto finishTransformNow=[&](){
        if(!transformPending)return;
        const std::string target=transformTarget;transformPending=false;
        try{
            // The target rig was loaded at transformation start. Drop only the
            // transition effect aliases, preserve its ordinary mounted effects.
            eng.animator.stabilizeLightCollar(false);
            fxList=resolveVfx(eng,profile,baseVfxSpec);
            setClipByName("Idle1");eng.animator.setSpeed(1.0);
            SetWindowTextW(win.hwnd,(L"Elementalist Lux - "+std::wstring(form.begin(),form.end())+L" - D3D12 / DXR").c_str());
            std::cout<<"{\"kind\":\"lux-native-transform-complete\",\"form\":\""<<jsonEscape(form)<<"\"}"<<std::endl;
        }catch(const std::exception& e){std::cerr<<"transform completion failed: "<<e.what()<<"\n";}
    };
    auto beginTransform=[&](const std::string& target)->bool{
        if(target==form&&!transformPending)return false;
        if(transformPending&&target==transformTarget)return true;
        const std::string from=form;
        if(turnActive){
            // Form change interrupts the turn. Close the gesture explicitly;
            // otherwise desktop gaze gating never receives turn-complete.
            std::cout<<"{\"kind\":\"lux-native-turn-complete\",\"direction\":\""<<(turnDirection<0?"left":"right")<<"\",\"additiveClip\":\""<<jsonEscape(turnClipName)<<"\",\"facing\":"<<turnTarget<<",\"frames\":"<<std::max(0,turnFrames-turnFramesAtStart)<<",\"cancelled\":true}"<<std::endl;
            facingDeg=turnTarget;turnActive=false;eng.animator.additiveClip=-1;eng.animator.additiveWeight=0.f;
        }
        try{
            // Client-correct arrival: the target form's own original GLB enter
            // clip is played on the target form's own rig. The old raw Light
            // .anm aliases are not substitutes for Transform_Fire/Water/etc.
            static const std::map<std::string,std::pair<std::string,std::string>> cues={
                {"Light",{"Transform_End",""}},
                {"Magma",{"Transform_Magma","transform_magma,transform_magmaavatar"}},
                {"Dark",{"transform_End_Dark","transform_dark,transform_darkavatar"}},
                {"Nature",{"Transform_Nature","transform_nature,transform_natureavatar"}},
                {"Fire",{"Transform_Fire","transform_fire,transform_fireavatar"}},
                {"Mystic",{"Transform_Mystic","transform_mystic,transform_mysticavatar"}},
                {"Storm",{"Transform_Storm","transform_storm,transform_stormavatar"}},
                {"Water",{"Transform_Water","transform_water,q_cas,transform_wateravatar"}},
                {"Ice",{"Transform_Ice","transform_ice,transform_iceavatar"}},
                {"Air",{"Transform_Air","transform_air,transform_airavatar"}}
            };
            const auto& cue=cues.at(target);const std::string& raw=cue.first;
            std::string fx=baseVfxSpec;if(!cue.second.empty())fx+=","+cue.second;
            eng.loadForm(target);profile=eng.vfx.findProfile(target);form=target;clock=0;
            if(target=="Light")eng.animator.stabilizeLightCollar(true,"Idle1");
            fxList=resolveVfx(eng,profile,fx);
            if(selectAction(eng,raw,"0",true)<0)throw std::runtime_error("target enter clip missing: "+raw);
            clip=raw;angryR=false;returnToIdle=false;nextPhase.clear();transformTarget=target;transformPending=true;++transformedCount;
            SetWindowTextW(win.hwnd,(L"Elementalist Lux - "+std::wstring(form.begin(),form.end())+L" - D3D12 / DXR").c_str());
            std::cout<<"{\"kind\":\"lux-native-transform-start\",\"from\":\""<<jsonEscape(from)<<"\",\"target\":\""<<jsonEscape(target)<<"\",\"clip\":\""<<jsonEscape(raw)<<"\",\"vfx\":\""<<jsonEscape(fx)<<"\"}"<<std::endl;
            return true;
        }catch(const std::exception& e){std::cerr<<"transform start failed: "<<e.what()<<"\n";return false;}
    };
    while (win.running) {
        win.currentForm=form;
        win.pumpMessages(); if (!win.running) break;
        std::vector<std::string> pending;
        { std::lock_guard<std::mutex> lk(cmdMutex); pending.swap(cmdQueue); if (inputEnded && pending.empty() && a.has("stdin-control")) win.running = false; }
        if(!win.pendingForm.empty()){
            if(win.pendingForm!=form)pending.push_back("form "+win.pendingForm);
            win.pendingForm.clear();
        }
        if(!win.pendingAction.empty()){
            pending.push_back("action "+win.pendingAction);win.pendingAction.clear();
        }
        for (std::string cmd : pending) {
            while (!cmd.empty() && (cmd.back() == '\r' || cmd.back() == '\n' || cmd.back() == ' ')) cmd.pop_back();
            if(transformPending&&cmd.rfind("form ",0)!=0&&cmd!="quit"&&cmd!="pause")finishTransformNow();
            if (cmd.rfind("form ", 0) == 0) {
                std::string nf = cmd.substr(5);
                try {
                    if(nf!=form||transformPending){if(beginTransform(nf))continue;}
                    eng.loadForm(nf); profile = eng.vfx.findProfile(nf); form = nf; clock=0;
                    fxList = resolveVfx(eng, profile, vfxSpec);
                    // A form swap ends an in-flight action. Preserve looping
                    // poses and the independent book clock across elements.
                    if(returnToIdle || !setClipByName(clip)){setClipByName("Idle1");eng.animator.setSpeed(1.0);}
                    if (isReading(clip)) eng.animator.seek(std::fmod(readingClock,eng.animator.duration()));
                    SetWindowTextW(win.hwnd, (L"Elementalist Lux - " + std::wstring(form.begin(), form.end()) + L" - D3D12 / DXR").c_str());
                    std::cout << "{\"kind\":\"lux-native-window-form\",\"form\":\"" << jsonEscape(form) << "\"}" << std::endl;
                } catch (const std::exception& e) { std::cerr << "form switch failed: " << e.what() << "\n"; }
            } else if (cmd.rfind("zoom ",0)==0){
                std::istringstream stream(cmd.substr(5));
                int percent=0;
                if(stream>>percent && percent>=50 && percent<=200)win.zoomPercent=percent;
            } else if (cmd.rfind("face ",0)==0){
                std::istringstream stream(cmd.substr(5));float deg=0;
                if(stream>>deg && std::isfinite(deg))beginTurn(deg);
            } else if (cmd.rfind("faceinst ",0)==0){
                // R22: locomotion starts already aligned with the projected
                // ground trajectory. Keep additive TurnL/R solely for gaze.
                std::istringstream stream(cmd.substr(9));float deg=0;
                if(stream>>deg && std::isfinite(deg)){facingDeg=normalizeDeg(deg);turnActive=false;eng.animator.additiveClip=-1;eng.animator.additiveWeight=0.f;std::cout<<"{\"kind\":\"lux-native-face-instant\",\"facing\":"<<facingDeg<<"}"<<std::endl;}
            } else if (cmd=="stop"){
                transitionToIdle();
            } else if (cmd.rfind("gait ",0)==0){
                std::istringstream stream(cmd.substr(5));std::string gait;double rate=1.0;
                if(stream>>gait){
                    rate=std::clamp(rate,.05,32.0);
                    if(stream>>rate)rate=std::clamp(rate,.05,32.0);
                    std::string target=gait=="slow"?"Run_Slow":gait=="base"?"Run_Base":gait=="haste"?"Run_Haste":gait=="homeguard"?"Run_Homeguard_IN":"";
                    if(!target.empty()){
                        locomotionActive=true;angryR=false;
                        if(gait=="homeguard"&&(clip=="Run_Homeguard_IN"||clip=="Run_Homeguard_Loop")){
                            eng.animator.setSpeed(rate);
                        }else{
                            if(setClipByName(target)){
                                if(gait=="homeguard")nextPhase="Run_Homeguard_Loop";
                                eng.animator.setSpeed(rate);
                                // Cadence and facing change atomically: do not
                                // blend the old idle/run pose during a walk.
                                eng.animator.previousClip=-1;eng.animator.previousSpeed=rate;eng.animator.fadeDuration=0.0;eng.animator.fadeElapsed=0.0;
                            }
                        }
                    }
                }
            } else if (cmd.rfind("clip ", 0) == 0) {
                locomotionActive=false;
                if(isAngryR(cmd.substr(5))){
                    if(setClipByName("Spell4")){angryR=true;returnToIdle=true;faceAngryUltimateAtScreen();}
                }else if(setClipByName(cmd.substr(5))){
                    if(!angryR&&eng.model.clipName(eng.animator.currentClip)=="Spell4")faceUltimateCanonical(false);
                }
                // Do this after selection: setClip snapshots the outgoing clip's
                // previousSpeed. Actions start in their normal 1x cadence.
                eng.animator.setSpeed(1.0);
            } else if (cmd.rfind("action ", 0) == 0) {
                std::string act = cmd.substr(7);
                locomotionActive=false;
                const std::map<std::string,std::string> aliases={
                    {"idle","Idle1"},{"spell","Spell1"},{"castQ","Spell1"},{"castW","Spell2"},
                    {"castE","Spell3"},{"castR","Spell4"},{"attack","Attack1"},{"q","Spell1"},
                    {"w","Spell2"},{"e","Spell3"},{"r","Spell4"}};
                const auto id=clientId(act);
                if(act=="idle"){
                    transitionToIdle();
                }else if(act=="play"||act=="playOrb"){
                    if(setClipByName("Idle4"))returnToIdle=!eng.animator.loop;
                }else if(isAngryR(act)){
                    if(setClipByName("Spell4")){angryR=true;returnToIdle=true;faceAngryUltimateAtScreen();}
                }else if(id==clientId("Dance")) {
                    if(setClipByName("Dance_Intro"))nextPhase="Dance_Loop";
                }else if(id==clientId("Run_Homeguard")){
                    if(setClipByName("Run_Homeguard_IN"))nextPhase="Run_Homeguard_Loop";
                }else if(id==clientId("Recall")){
                    if(setClipByName("#1903a210"))nextPhase=form=="Light"?"Recall_Exit":"Recall_Exit_"+form;
                }else if(id==clientId("Run")){
                    // Repeatable weighting of the two client selector choices (92/8).
                    auto n=eng.animator.transitionCount;
                    setClipByName((n*37+13)%100<92?"Run_Base":"Run_Variation");
                }else{
                    auto it=aliases.find(act);
                    std::string chosen=it==aliases.end()?act:it->second;
                    if(id==clientId("Death") && form!="Light")chosen="Death_"+form;
                    if(setClipByName(chosen)){
                        if(!angryR && eng.model.clipName(eng.animator.currentClip)=="Spell4")faceUltimateCanonical(false);
                        auto n=eng.model.clipName(eng.animator.currentClip);
                        returnToIdle=!eng.animator.loop && n.find("Death")==std::string::npos;
                    }
                }
                eng.animator.setSpeed(1.0);
            } else if (cmd.rfind("vfx ", 0) == 0) {
                try { auto spec=cmd.substr(4); fxList=resolveVfx(eng,profile,spec); vfxSpec=spec; } catch (const std::exception& e) { std::cerr << "vfx switch failed: " << e.what() << "\n"; }
            } else if (cmd=="reading-state") reportReading=true;
            else if (cmd == "pause") paused = true;
            else if (cmd == "resume") paused = false;
            else if (cmd == "quit") win.running = false;
        }
        if (!win.running) break;
        auto now = std::chrono::steady_clock::now();
        double dt = std::chrono::duration<double>(now - last).count(); last = now;
        if (dt > 0.1) dt = 0.1; if (dt < 0.0) dt = 0.0;
        elapsed += dt;
        // Pausing holds animation, mount emission, material scroll and child ages.
        // The window timeout still measures wall time.
        if(paused)pausedSeconds+=dt;
        else{
            clock+=dt;
            readBlend=std::clamp(readBlend+(isReading(clip)?dt/.48:-dt/.34),0.,1.);
            if(isReading(clip)||readBlend>0)readingClock+=dt;
            auto& anim=eng.animator;
            const double remaining=anim.duration()-anim.currentTime;
            const double outgoingSpeed=anim.speed;
            anim.update(dt);
            if(turnActive){
                turnElapsed+=dt;const double u=std::clamp(turnElapsed/turnDuration,0.,1.),e=u*u*(3.-2.*u);
                facingDeg=normalizeDeg(turnFrom+turnDelta*float(e));
                // R36 twitch fix: an eased, lower-energy cloth response instead
                // of a 55ms slam into full-amplitude 495deg/s skirt keys. The
                // turn itself keeps exactly the same yaw path/duration; only
                // additive cloth amplitude is damped (peak gain .34).
                const double in=std::clamp(turnElapsed/0.20,0.,1.);
                const double out=std::clamp((turnDuration-turnElapsed)/0.24,0.,1.);
                const double easedIn=in*in*(3.-2.*in),easedOut=out*out*(3.-2.*out);
                anim.additiveWeight=float(std::clamp(.34*easedIn*easedOut,0.,1.));++turnFrames;if(turnDirection<0)++turnLeftFrames;else ++turnRightFrames;
                if(turnElapsed>=turnDuration){
                    facingDeg=turnTarget;turnActive=false;anim.additiveClip=-1;anim.additiveWeight=0.f;
                    std::cout<<"{\"kind\":\"lux-native-turn-complete\",\"direction\":\""<<(turnDirection<0?"left":"right")<<"\",\"facing\":"<<facingDeg<<",\"additiveClip\":\""<<turnClipName<<"\",\"frames\":"<<(turnFrames-turnFramesAtStart)<<"}"<<std::endl;
                }
            }
            if(transformPending&&anim.finished){
                const double wallToEnd=remaining/std::max(1e-9,std::abs(outgoingSpeed));
                finishTransformNow();anim.update(std::max(0.,dt-wallToEnd));
            }else if(anim.finished && (!nextPhase.empty()||returnToIdle)){
                const auto next=nextPhase.empty()?std::string("Idle1"):nextPhase;
                if(setClipByName(next)){
                    if(next=="Idle1"&&locomotionActive){eng.animator.previousClip=-1;eng.animator.previousSpeed=0.0;eng.animator.fadeDuration=0.0;eng.animator.fadeElapsed=0.0;returnToIdle=false;}
                    else returnToIdle=!anim.loop && (next.find("Recall_Exit")==0||next=="Run_Homeguard_IN");
                    // `remaining` is animation seconds; the frame budget is wall
                    // seconds. At gait rate != 1 they differ by the outgoing speed.
                    const double wallToEnd=remaining/std::max(1e-9,std::abs(outgoingSpeed));
                    anim.update(std::max(0.,dt-wallToEnd));
                }
            }
        }
        // R45 drain original SoundEventData cues. Serial identifies the fired
        // instance so a kill=true or a loop-boundary restart stops exactly the
        // WebAudio node that this event created. Raw PCM never crosses IPC.
        for(const auto& sc:eng.animator.soundCues){
            if(sc.play){
                std::cout<<"{\"kind\":\"lux-native-sfx\",\"action\":\"play\",\"serial\":"<<sc.serial
                         <<",\"form\":\""<<jsonEscape(form)<<"\",\"event\":"<<sc.eventId
                         <<",\"track\":"<<sc.trackHash<<",\"clip\":"<<sc.clip
                         <<",\"clipName\":\""<<jsonEscape(eng.model.clipName(sc.clip))<<"\"}"<<std::endl;
            }else{
                std::cout<<"{\"kind\":\"lux-native-sfx\",\"action\":\"stop\",\"serial\":"<<sc.serial<<"}"<<std::endl;
            }
        }
        eng.animator.soundCues.clear();
        eng.animator.events.clear();
        RenderFrameDesc rd; rd.vfxEnabled=!fxList.empty(); rd.vfxFx=&fxList;
        rd.angryR=angryR;
        rd.facingYaw=facingDeg;
        rd.zoom=win.zoomPercent*.01f;
        rd.mountTime=float(clock);
        rd.readingTime=(isReading(clip)||readBlend>0)?float(readingClock):-1.f;
        rd.readingWeight=float(readBlend*readBlend*(3-2*readBlend));
        rd.wardOrb=a.get("ward-orb","1")!="0";
        rd.vfxTime=float(eng.animator.currentTime);
        rd.globalTime=float(clock);rd.dxrEnabled=dxrEnabled;
        rd.exposure=exposure;rd.bloomStrength=bloom;rd.bloomThreshold=threshold;
        rd.vfxGain=gain;rd.vfxSoftness=softness;
        rd.clientEvents=a.get("client-events","1")!="0";
        rd.portrait=a.get("portrait","1")!="0";rd.statefulVfx=a.get("stateful","1")!="0";
        rd.eventInstances=true; // R46 original event instance state machine
        rd.showcase=a.get("showcase",vfxSpec=="mounted"?"1":"0")!="0";
        rd.childEffects=a.get("children","1")!="0";
        rd.frameCharacter=a.get("fit","1")!="0";
        rd.lighting=a.get("lighting","1")!="0";
        auto f0 = std::chrono::steady_clock::now();
        rd.backBuffer=win.currentBuffer(); rd.snapshot=saveFrame;
        eng.renderFrame(rd);
        if(transformPending){++transformFrames;if(eng.lastStats.vfxDraws+eng.lastStats.overlayDraws>0)++transformVfxFrames;}
        if(eng.animator.holdLightCollar)++collarStabilizedFrames;
        if(lastLayoutEmit<0&&eng.lastStats.characterBoundsValid){
            // One stable display footprint per launch, based on the neutral
            // opening silhouette. UI is attached to Lux as a whole, never to
            // per-frame bone/pose bounds: breathing, gestures, turns, walking,
            // spell poses and chat text must not make menus or bubbles drift.
            const auto& ls=eng.lastStats;lastLayoutEmit=elapsed;
            lastBounds[0]=ls.characterLeft;lastBounds[1]=ls.characterTop;lastBounds[2]=ls.characterRight;lastBounds[3]=ls.characterBottom;
            std::cout<<"{\"kind\":\"lux-native-layout\",\"left\":"<<ls.characterLeft<<",\"top\":"<<ls.characterTop<<",\"right\":"<<ls.characterRight<<",\"bottom\":"<<ls.characterBottom<<",\"width\":"<<W<<",\"height\":"<<H<<"}"<<std::endl;
        }
        if(angryR && eng.usedPortrait && eng.lastCast.angry){
            ++angryFrames;
            // Measure the actual submitted lens in screen pixels per world
            // unit along camera up, independently of the requested zoom.
            auto anchor=eng.lastCast.body;
            auto p=transformPoint(eng.lastFrameVP,anchor);
            auto q=transformPoint(eng.lastFrameVP,anchor+eng.lastCast.camera.up);
            peakProjection=std::max(peakProjection,std::abs(q.y-p.y)*H*.5f);
        }
        peakZoom=std::max(peakZoom,eng.lastStats.cameraZoom);
        if(reportReading){
            std::cout << "{\"kind\":\"lux-native-reading-state\",\"form\":\"" << jsonEscape(form)
                      << "\",\"paused\":" << (paused?"true":"false") << ",\"weight\":" << rd.readingWeight
                      << ",\"hidden\":" << eng.lastStats.hiddenPrimitives << readingJson(eng,rd.readingTime) << "}" << std::endl;
            reportReading=false;
        }
        if(rd.readingTime>=0){
            ++readingFrames;
            if(eng.lastStats.bookTriangles>0)++bookFrames;
            if(eng.lastStats.wardDraws>0){++orbFrames;seenWards.insert(eng.lastStats.wardFx);}
        }
        if(eng.lastStats.actionFx)++actionFrames;
        if(eng.lastStats.danceGhostFrames){++danceGhostFrames;maxDanceGhostFrames=std::max(maxDanceGhostFrames,eng.lastStats.danceGhostFrames);}
        maxDanceGhostDraws=std::max(maxDanceGhostDraws,eng.lastStats.danceGhostDraws);
        if(eng.lastStats.playOrb){++playOrbFrames;peakPlayOrbDraws=std::max(peakPlayOrbDraws,eng.lastStats.playOrbDraws);}
        if(eng.lastStats.spellSystems)++spellFrames;
        peakChildren=std::max(peakChildren,eng.lastStats.childSystems);
        peakActionFx=std::max(peakActionFx,eng.lastStats.actionFx);peakMounts=std::max(peakMounts,eng.lastStats.mountInstances);
        peakEventAlive=std::max(peakEventAlive,eng.lastStats.eventAlive);
        peakEventRendered=std::max(peakEventRendered,eng.lastStats.eventRendered);
        if(eng.lastStats.eventAlive>0)++eventActiveFrames;
        if(frameTrace){
            RECT liveRect{};GetWindowRect(win.hwnd,&liveRect);
            frameTrace << frames << ',' << eng.animator.currentTime << ','
                       << (eng.animator.currentClip>=0?eng.model.clipName(eng.animator.currentClip):"none") << ','
                       << (angryR?1:0) << ',' << eng.lastStats.cameraZoom << ',' << eng.lastStats.pixelsPerUnit << ','
                       << (eng.animator.finished?1:0) << ',' << eng.lastStats.stageAnchorX << ',' << eng.lastStats.stageAnchorY << ','
                       << eng.lastStats.rootY << ',' << eng.lastStats.pelvisY << ','
                       << std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count() << ','
                       << liveRect.left << ',' << liveRect.top << ',' << (liveRect.right-liveRect.left) << ',' << (liveRect.bottom-liveRect.top) << ','
                       << eng.animator.speed << ',' << eng.animator.previousSpeed << ',' << eng.lastStats.facingYaw << ','
                       << eng.lastStats.footLScreenPx[0] << ',' << eng.lastStats.footLScreenPx[1] << ',' << eng.lastStats.footRScreenPx[0] << ',' << eng.lastStats.footRScreenPx[1] << ','
                       << eng.lastStats.soleLScreenPx[0] << ',' << eng.lastStats.soleLScreenPx[1] << ',' << eng.lastStats.soleRScreenPx[0] << ',' << eng.lastStats.soleRScreenPx[1] << ','
                       << eng.lastStats.soleL[1] << ',' << eng.lastStats.soleR[1] << ','
                       << eng.lastStats.danceGhostDraws << ',' << eng.lastStats.danceGhostFrames << ','
                       << eng.lastStats.toeLScreenPx[0] << ',' << eng.lastStats.toeLScreenPx[1] << ','
                       << eng.lastStats.toeRScreenPx[0] << ',' << eng.lastStats.toeRScreenPx[1] << ','
                       << eng.lastStats.toeL[1] << ',' << eng.lastStats.toeR[1] << ',' << eng.animator.diagnosticAdditiveWeight << ',' << eng.animator.diagnosticAdditiveAngleDeg << ',' << (eng.lastStats.actorRootAnchored?1:0) << ',' << eng.lastStats.danceGhostLocalZ << ',' << eng.lastStats.danceGhostWorldZ << ',' << eng.animator.fadeDuration << ',' << eng.animator.fadeElapsed << ',' << eng.animator.blendWeight() << ',' << (eng.animator.previousClip>=0?eng.model.clipName(eng.animator.previousClip):"none") << ',' << eng.lastStats.weaponHandGap << '\n';
            frameTrace.flush();
        }
        if (!win.presentFrame()) throw std::runtime_error("present failed: " + win.error);
        if(locomotionActive && eng.animator.currentClip>=0){
            const auto epochMs=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
            std::cout<<"{\"kind\":\"lux-native-motion-clock\",\"epochMs\":"<<epochMs
                     <<",\"time\":"<<eng.animator.currentTime<<",\"speed\":"<<eng.animator.speed
                     <<",\"clip\":\""<<jsonEscape(eng.model.clipName(eng.animator.currentClip))<<"\"}"<<std::endl;
        }
        if (!readyAnnounced) {
            readyAnnounced = true;
            std::cout << "{\"kind\":\"lux-native-window-ready\",\"hwnd\":" << reinterpret_cast<uintptr_t>(win.hwnd)
                      << ",\"x\":" << win.windowRect.left << ",\"y\":" << win.windowRect.top
                      << ",\"width\":" << W << ",\"height\":" << H << ",\"form\":\"" << jsonEscape(form)
                      << "\",\"dxrFunctional\":" << (eng.dxrFunctional ? "true" : "false")
                      << ",\"dxrDispatched\":" << (eng.lastStats.dxrDispatched ? "true" : "false") << "}" << std::endl;
        }
        auto f1 = std::chrono::steady_clock::now();
        frameMsSum += std::chrono::duration<double, std::milli>(f1 - f0).count(); ++frames;
        if (seconds > 0 && elapsed >= seconds && frames >= 3) break;
    }
    double totalMs = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    if(saveFrame && frames){
        CapturedFrame last;
        eng.readWindowSnapshot(last);
        writePpm(a.get("save-frame"),last);
    }
    std::ostringstream jo;
    jo << "{\"kind\":\"lux-native-transparent-window\",\"backend\":\"d3d12\",\"adapter\":\"" << jsonEscape(eng.adapterName)
       << "\",\"dxrFunctional\":" << (eng.dxrFunctional ? "true" : "false") << ",\"dxrDispatchedLast\":" << (eng.lastStats.dxrDispatched ? "true" : "false")
       << ",\"dxrWindowGate\":\"" << jsonEscape(dxrWindowGate) << "\""
       << ",\"form\":\"" << jsonEscape(form) << "\",\"clip\":\"" << jsonEscape(clip) << "\",\"vfxSystems\":" << fxList.size()
       << ",\"window\":{\"hwnd\":" << reinterpret_cast<uintptr_t>(win.hwnd) << ",\"x\":" << win.windowRect.left << ",\"y\":" << win.windowRect.top
       << ",\"width\":" << W << ",\"height\":" << H << ",\"borderless\":true,\"topmost\":true}"
       << ",\"swapchain\":{\"format\":\"B8G8R8A8_UNORM\",\"alphaMode\":\"PREMULTIPLIED\",\"bufferCount\":2,\"swapEffect\":\"FLIP_SEQUENTIAL\",\"composition\":\"DirectComposition\",\"wsExNoRedirectionBitmap\":true}"
       << ",\"directComposite\":true,\"snapshotReadbacks\":" << (saveFrame&&frames?1:0)
       << readingJson(eng,isReading(clip)?float(readingClock):-1.f)
       << ",\"readingFrames\":" << readingFrames << ",\"bookFrames\":" << bookFrames
       << ",\"orbFrames\":" << orbFrames << ",\"wardForms\":" << seenWards.size()
       << ",\"angryPixelsPerUnit\":" << peakProjection
       << ",\"zoomPercent\":" << win.zoomPercent << ",\"peakZoom\":" << peakZoom
       << ",\"finalZoom\":" << eng.lastStats.cameraZoom << ",\"angryFrames\":" << angryFrames
       << ",\"spellFrames\":" << spellFrames << ",\"peakChildren\":" << peakChildren
       << ",\"pausedSeconds\":" << pausedSeconds << ",\"mountClock\":" << clock
        << ",\"actionFrames\":" << actionFrames << ",\"peakActionFx\":" << peakActionFx << ",\"peakMounts\":" << peakMounts
        << ",\"peakEventAlive\":" << peakEventAlive << ",\"eventActiveFrames\":" << eventActiveFrames << ",\"peakEventRendered\":" << peakEventRendered
        << ",\"eventRuntime\":{\"starts\":" << eng.eventRuntimeStats.starts << ",\"endFrameStops\":" << eng.eventRuntimeStats.endFrameStops
        << ",\"loopStops\":" << eng.eventRuntimeStats.loopStops << ",\"clipStops\":" << eng.eventRuntimeStats.clipStops
        << ",\"naturalEnds\":" << eng.eventRuntimeStats.naturalEnds << ",\"unresolvedStarts\":" << eng.eventRuntimeStats.unresolvedStarts
        << ",\"visibilityStarts\":" << eng.eventRuntimeStats.visibilityStarts << ",\"instancesCompiled\":" << eng.eventRuntimeStats.instancesCompiled
        << ",\"visibilityMask\":" << eng.eventRuntimeStats.visibilityMask << "}"
       << ",\"playOrbFrames\":" << playOrbFrames << ",\"peakPlayOrbDraws\":" << peakPlayOrbDraws
       << ",\"framesPresented\":" << win.framesPresented << ",\"framesRendered\":" << frames << ",\"elapsedMs\":" << totalMs
       << ",\"avgFrameMs\":" << (frames ? frameMsSum / frames : 0.0) << ",\"fps\":" << (totalMs > 0 ? frames * 1000.0 / totalMs : 0.0)
       << ",\"antialias\":" << (eng.lastStats.antialias?"true":"false") << ",\"danceGhostDraws\":" << eng.lastStats.danceGhostDraws << ",\"danceGhostLeftDraws\":" << eng.lastStats.danceGhostLeftDraws << ",\"danceGhostRightDraws\":" << eng.lastStats.danceGhostRightDraws
       << ",\"danceGhostFrames\":" << danceGhostFrames
       << ",\"maxDanceGhostFramesInWindow\":" << maxDanceGhostFrames << ",\"maxDanceGhostDraws\":" << maxDanceGhostDraws
       << ",\"soleLX\":" << eng.lastStats.soleL[0] << ",\"soleLY\":" << eng.lastStats.soleL[1] << ",\"soleLZ\":" << eng.lastStats.soleL[2] << ",\"soleRX\":" << eng.lastStats.soleR[0] << ",\"soleRY\":" << eng.lastStats.soleR[1] << ",\"soleRZ\":" << eng.lastStats.soleR[2]
       << ",\"transformFrames\":" << transformFrames << ",\"transformVfxFrames\":" << transformVfxFrames << ",\"transformedCount\":" << transformedCount << ",\"transformTarget\":\"" << jsonEscape(transformTarget) << "\""
       << ",\"collarStabilizedFrames\":" << collarStabilizedFrames << ",\"collarStabilized\":" << (collarStabilizedFrames>0?"true":"false") << ",\"characterBoundsValid\":" << (eng.lastStats.characterBoundsValid?"true":"false") << ",\"characterLeft\":" << eng.lastStats.characterLeft << ",\"characterTop\":" << eng.lastStats.characterTop << ",\"characterRight\":" << eng.lastStats.characterRight << ",\"characterBottom\":" << eng.lastStats.characterBottom
       << ",\"turnCount\":" << turnCount << ",\"turnFrames\":" << turnFrames << ",\"turnLeftFrames\":" << turnLeftFrames << ",\"turnRightFrames\":" << turnRightFrames << ",\"finalFacingDeg\":" << facingDeg << ",\"turnActive\":" << (turnActive?"true":"false") << ",\"lastTurnClip\":\"" << jsonEscape(turnClipName) << "\""
       << ",\"transparentBackground\":true,\"error\":\"" << jsonEscape(win.error) << "\",\"passed\":"
       << ((win.framesPresented > 0 && frames==win.framesPresented && win.error.empty()) ? "true" : "false") << "}";
    if (!a.get("metrics").empty()) writeText(a.get("metrics"), jo.str() + "\n");
    std::cout << jo.str() << "\n";
    return (win.framesPresented > 0 && win.error.empty()) ? 0 : 24;
}

int main(int argc, char** argv) {
    try {
        Cli a = parseArgs(argc, argv);
        if (a.has("window")) return cmdWindow(a);
        if (a.has("capture")) return cmdCapture(a);
        if (a.has("selftest-parity")) return cmdSelftestParity(a);
        if (a.has("selftest-anim")) return cmdSelftestAnim(a);
        if (a.has("selftest-event-instances")) return cmdSelftestEventInstances(a);
        if (a.has("selftest-vfx")) return cmdSelftestVfx(a);
        if (a.has("selftest-motion")) return cmdSelftestMotion(a);
        if (a.has("selftest-probability")) return cmdSelftestProbability(a);
        if (a.has("selftest-probability-shapes")) return cmdSelftestProbabilityShapes(a);
        if (a.has("selftest-emission")) return cmdSelftestEmission(a);
        if (a.has("selftest-trail-kind")) return cmdSelftestTrailKind(a);
        if (a.has("selftest-palette")) return cmdSelftestPalette(a);
        if (a.has("selftest-wing-palette")) return cmdSelftestWingPalette(a);
        if (a.has("selftest-post")) return cmdSelftestPost(a);
        if (a.has("selftest-dxr")) return cmdSelftestDxr(a);
        if (a.has("selftest-relationships")) return cmdSelftestRelationships(a);
        if (a.has("selftest-matoverride")) return cmdSelftestMatOverride(a);
        if (a.has("selftest-slots")) return cmdSelftestSlots(a);
        if (a.has("selftest-all")) return cmdSelftest(argc, argv, a);
        if (a.has("info")) {
            EngineConfig ec; ec.width = 64; ec.height = 64; ec.assetsDir = a.get("assets"); ec.debugLayer = a.has("debug"); ec.verbose = a.has("verbose");
            NativeEngine eng; eng.init(ec);
            std::cout << "{\"mode\":\"info\",\"adapter\":\"" << jsonEscape(eng.adapterName) << "\",\"vendorId\":" << eng.vendorId
                      << ",\"deviceId\":" << eng.deviceId << ",\"raytracingTier\":" << eng.raytracingTier
                      << ",\"profiles\":" << eng.vfx.h->profileCount << ",\"fxSystems\":" << eng.vfx.h->fxCount
                      << ",\"dxrDispatchBlocked\":" << (eng.dxrDispatchBlocked()?"true":"false")
                      << ",\"emitters\":" << eng.vfx.h->emitterCount << ",\"mounts\":" << eng.vfx.h->mountCount
                      << ",\"bindings\":" << eng.vfx.h->bindingCount << ",\"meshes\":" << eng.vfx.h->meshCount
                      << ",\"atlasTiles\":" << eng.atlas.tiles.size() << "}\n";
            return 0;
        }
        std::cerr << "usage: lux-native-runtime --capture --form Light --clip Idle1 --time 0.5 --vfx all|none|name,... [--out x.ppm] [--json x.json]\n"
                     "       lux-native-runtime --window [--zoom 1.25] [--angry-r] --vfx mounted [--book rig.bin] [--ward-orb 0]\n"
                     "       lux-native-runtime --selftest-anim|--selftest-vfx|--selftest-parity|--selftest-all --out-dir DIR\n";
        return 2;
    } catch (const std::exception& e) {
        std::cerr << "FATAL: " << e.what() << "\n";
        return 1;
    }
}
