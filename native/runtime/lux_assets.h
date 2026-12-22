#pragma once
#include "asset_format.h"
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <string>
#include <vector>

inline uint32_t clientId(const std::string& s) {
    uint32_t h=2166136261u;
    for (unsigned char c:s) h=(h^((c>='A'&&c<='Z')?c+32:c))*16777619u;
    return h;
}

struct ModelVertex { float p[3], n[3], uv[2]; };
struct ModelSkinVertex { uint16_t joints[4]; float weights[4]; };
struct VfxMeshVertex { float p[3], uv[2], a; };

class ModelPack {
public:
    std::vector<uint8_t> file;
    const ModelHeader* h = nullptr;
    const ModelVertex* vertices = nullptr;
    const ModelSkinVertex* skin = nullptr;
    const uint32_t* indices = nullptr;
    const float* inverseBindRowMajor = nullptr;
    const uint8_t* textureRgba = nullptr;
    const ModelNode* nodes = nullptr;
    const ModelClip* clips = nullptr;
    const ModelChannel* channels = nullptr;
    const ModelKey* keys = nullptr;
    const ModelEvent* events = nullptr;
    const char* strings = nullptr;
    const ModelPrimitive* primitives = nullptr;
    const uint32_t* materials = nullptr;
    std::string formName;

    void load(const std::filesystem::path& path, std::string form) {
        formName = std::move(form);
        readFile(path, file);
        need(file.size() >= sizeof(ModelHeader), "model header");
        h = reinterpret_cast<const ModelHeader*>(file.data());
        need(std::memcmp(h->magic, "LXML", 4) == 0 && h->version == 1, "model magic/version");
        primitives = ptr<ModelPrimitive>(h->primitivesOffset, h->primitiveCount);
        materials = ptr<uint32_t>(h->materialsOffset, h->materialCount);
        vertices = ptr<ModelVertex>(h->verticesOffset, h->vertexCount);
        skin = ptr<ModelSkinVertex>(h->skinOffset, h->vertexCount);
        indices = ptr<uint32_t>(h->indicesOffset, h->indexCount);
        inverseBindRowMajor = ptr<float>(h->inverseBindOffset, h->jointCount * 16);
        textureRgba = bytes(h->textureOffset, uint64_t(h->textureWidth) * h->textureHeight * 4);
        nodes = ptr<ModelNode>(h->nodesOffset, h->nodeCount);
        clips = ptr<ModelClip>(h->clipsOffset, h->clipCount);
        channels = ptr<ModelChannel>(h->channelsOffset, h->channelCount);
        keys = ptr<ModelKey>(h->keysOffset, h->keyCount);
        events = ptr<ModelEvent>(h->eventsOffset, h->eventCount);
        strings = reinterpret_cast<const char*>(bytes(h->stringsOffset, h->stringBytes));
        need(h->jointCount > 0 && h->jointCount * 16 * 4 <= 65536, "joint palette too large");
    }

    std::string str(uint32_t off) const { return std::string(strings + off); }
    std::string clipName(uint32_t i) const { return str(clips[i].nameOffset); }
    std::string nodeName(uint32_t i) const { return str(nodes[i].nameOffset); }
    std::string materialName(uint32_t i) const { return str(materials[i]); }
    std::string primitiveName(uint32_t i) const { return str(primitives[i].nameOffset); }
    int findClip(const std::string& name) const {
        for (uint32_t i = 0; i < h->clipCount; ++i) if (clipName(i) == name) return int(i);
        return -1;
    }
    int findNode(const std::string& name) const {
        for (uint32_t i = 0; i < h->nodeCount; ++i) if (nodeName(i) == name) return int(i);
        return -1;
    }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("asset pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
    const uint8_t* bytes(uint64_t off, uint64_t n) const {
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("asset bytes outside file");
        return file.data() + off;
    }
    static void need(bool ok, const char* what) { if (!ok) throw std::runtime_error(std::string("bad asset: ") + what); }
    static void readFile(const std::filesystem::path& path, std::vector<uint8_t>& out) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg();
        if (sz < 0) throw std::runtime_error("cannot size " + path.string());
        out.resize(size_t(sz));
        f.seekg(0);
        if (!out.empty()) f.read(reinterpret_cast<char*>(out.data()), std::streamsize(out.size()));
        if (!f && !out.empty()) throw std::runtime_error("cannot read " + path.string());
    }
};

struct AtlasTileInfo {
    std::string key, label;
    uint32_t width = 0, height = 0;
    const uint8_t* rgba = nullptr;
};

class AtlasPack {
public:
    std::vector<uint8_t> file;
    const AtlasHeader* h = nullptr;
    std::vector<AtlasTileInfo> tiles;
    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(AtlasHeader)) throw std::runtime_error("atlas too small");
        h = reinterpret_cast<const AtlasHeader*>(file.data());
        if (std::memcmp(h->magic, "LXAT", 4) != 0 || h->version != 1) throw std::runtime_error("atlas magic");
        if (h->descOffset + uint64_t(h->tileCount) * sizeof(AtlasTileDisk) > file.size()) throw std::runtime_error("atlas desc range");
        auto d = reinterpret_cast<const AtlasTileDisk*>(file.data() + h->descOffset);
        auto strAt = [&](uint32_t off) -> std::string {
            if (off >= h->stringBytes) throw std::runtime_error("atlas string offset");
            return std::string(reinterpret_cast<const char*>(file.data() + h->descOffset + uint64_t(h->tileCount) * sizeof(AtlasTileDisk) + off));
        };
        tiles.resize(h->tileCount);
        uint64_t stringsBase = h->descOffset + uint64_t(h->tileCount) * sizeof(AtlasTileDisk);
        for (uint32_t i = 0; i < h->tileCount; ++i) {
            if (d[i].keyOffset >= h->stringBytes || d[i].labelOffset >= h->stringBytes) throw std::runtime_error("atlas label offset " + std::to_string(i));
            if (d[i].pixelOffset > file.size() || d[i].pixelBytes > file.size() - d[i].pixelOffset)
                throw std::runtime_error("atlas pixels " + std::to_string(i) + " off=" + std::to_string(d[i].pixelOffset) + " bytes=" + std::to_string(d[i].pixelBytes) + " file=" + std::to_string(file.size()));
            if (d[i].pixelBytes != uint64_t(d[i].width) * d[i].height * 4) throw std::runtime_error("atlas pixel size " + std::to_string(i));
            tiles[i].key = reinterpret_cast<const char*>(file.data() + stringsBase + d[i].keyOffset);
            tiles[i].label = reinterpret_cast<const char*>(file.data() + stringsBase + d[i].labelOffset);
            tiles[i].width = d[i].width; tiles[i].height = d[i].height;
            tiles[i].rgba = file.data() + d[i].pixelOffset;
        }
    }
    int find(const std::string& key) const {
        for (size_t i = 0; i < tiles.size(); ++i) if (tiles[i].key == key) return int(i);
        return -1;
    }
};

class VfxPack {
public:
    std::vector<uint8_t> file;
    const VfxHeader* h = nullptr;
    const VfxProfile* profiles = nullptr;
    const VfxFx* fx = nullptr;
    const VfxEmitter* emitters = nullptr;
    const VfxMount* mounts = nullptr;
    const VfxBinding* bindings = nullptr;
    const VfxMesh* meshes = nullptr;
    const VfxCurve* curves = nullptr;
    const VfxCurveKey* curveKeys = nullptr;
    const VfxMeshVertex* meshVertices = nullptr;
    const char* strings = nullptr;
    const uint32_t* targetOffsets = nullptr;

    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(VfxHeader)) throw std::runtime_error("vfx pack too small");
        h = reinterpret_cast<const VfxHeader*>(file.data());
        if (std::memcmp(h->magic, "LXVF", 4) != 0 || h->version != 2) throw std::runtime_error("vfx magic");
        profiles = ptr<VfxProfile>(h->profilesOffset, h->profileCount);
        fx = ptr<VfxFx>(h->fxOffset, h->fxCount);
        emitters = ptr<VfxEmitter>(h->emittersOffset, h->emitterCount);
        mounts = ptr<VfxMount>(h->mountsOffset, h->mountCount);
        bindings = ptr<VfxBinding>(h->bindingsOffset, h->bindingCount);
        meshes = ptr<VfxMesh>(h->meshesOffset, h->meshCount);
        curves = ptr<VfxCurve>(h->curvesOffset, h->curveCount);
        curveKeys = ptr<VfxCurveKey>(h->curveKeysOffset, h->curveKeyCount);
        meshVertices = ptr<VfxMeshVertex>(h->meshVerticesOffset, h->meshVertexCount);
        strings = reinterpret_cast<const char*>(bytes(h->stringsOffset, h->stringBytes));
        needTargets();
        for(uint32_t i=0;i<h->meshCount;++i){
            auto& m=meshes[i];
            if(!m.frames || (m.frames>1 && !(m.frameTime>0)) ||
               uint64_t(m.vertexStart)+uint64_t(m.frames)*m.vertexCount>h->meshVertexCount)
                throw std::runtime_error("invalid VFX mesh animation");
        }
    }

    std::string str(uint32_t off) const { return std::string(strings + off); }
    std::string profileName(uint32_t p) const { return str(profiles[p].nameOffset); }
    std::string fxName(uint32_t i) const { return str(fx[i].nameOffset); }
    std::string emitterName(uint32_t i) const { return str(emitters[i].nameOffset); }
    std::string meshName(uint32_t i) const { return str(meshes[i].nameOffset); }
    std::string mountFxName(uint32_t i) const { return str(mounts[i].fxNameOffset); }
    std::string mountBoneName(uint32_t i) const { return str(mounts[i].boneNameOffset); }
    std::string bindingKey(uint32_t i) const { return str(bindings[i].keyNameOffset); }
    void needTargets() {
        targetOffsets = ptr<uint32_t>(h->targetOffsetsOffset, 0);
        const size_t n=(file.size()-h->targetOffsetsOffset)/4;
        for(uint32_t i=0;i<h->emitterCount;i++)
            if(uint64_t(emitters[i].targetStart)+emitters[i].targetCount>n) throw std::runtime_error("VFX target bounds");
    }
    int findProfile(const std::string& name) const {
        for (uint32_t i = 0; i < h->profileCount; ++i) if (profileName(i) == name) return int(i);
        return -1;
    }
    int findFx(int profile, const std::string& name) const {
        if (profile < 0) return -1;
        auto& p = profiles[profile];
        for (uint32_t i = 0; i < p.fxCount; ++i) {
            uint32_t gi = p.fxStart + i;
            if (fxName(gi) == name) return int(gi);
        }
        return -1;
    }
    uint32_t fxIndex(int profile, const std::string& name) const {
        int i = findFx(profile, name);
        if (i < 0) throw std::runtime_error("fx system missing: " + name);
        return uint32_t(i);
    }
    // Resolve a raw binding key for a profile. Returns UINT32_MAX for the source's unresolved bindings.
    uint32_t resolveBinding(uint32_t profile, const std::string& key) const {
        auto& p = profiles[profile];
        for (uint32_t i = 0; i < p.bindingCount; ++i) {
            auto& b = bindings[p.bindingStart + i];
            if (str(b.keyNameOffset) == key) return b.targetFx >= 0 ? uint32_t(b.targetFx) : UINT32_MAX;
        }
        int fxid = findFx(int(profile), key);
        return fxid >= 0 ? uint32_t(fxid) : UINT32_MAX;
    }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("vfx pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
    const uint8_t* bytes(uint64_t off, uint64_t n) const {
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("vfx bytes outside file");
        return file.data() + off;
    }
};

class ActionPack {
public:
    std::vector<ActionTrack> tracks;
    std::vector<ActionEvent> events;
    std::vector<ActionMount> mounts;
    void load(const std::filesystem::path& file, const VfxPack& v) {
        std::ifstream f(file,std::ios::binary);
        ActionHeader h{};
        if (!f.read((char*)&h,sizeof(h)) || std::memcmp(h.magic,"LXAC",4) || h.version!=1 ||
            h.tracks!=790 || h.events!=1630 || h.mounts!=v.h->mountCount) throw std::runtime_error("invalid LXAC");
        auto read=[&](auto& rows,uint32_t n){
            rows.resize(n);
            if(!f.read((char*)rows.data(),n*sizeof(rows[0]))) throw std::runtime_error("truncated LXAC");
        };
        read(tracks,h.tracks);read(events,h.events);read(mounts,h.mounts);
        if(f.peek()!=EOF) throw std::runtime_error("unexpected LXAC trailer");
        for(auto& t:tracks)if(t.profile>=v.h->profileCount||t.fps==0||uint64_t(t.first)+t.count>events.size())throw std::runtime_error("LXAC track bounds");
        for(auto& e:events)if(e.type<1||e.type>3||e.fx< -1||e.fx>=int(v.h->fxCount))throw std::runtime_error("LXAC event bounds");
        for(auto& m:mounts)if(m.profile>=v.h->profileCount||m.mount>=v.h->mountCount||m.fx>=v.h->fxCount)throw std::runtime_error("LXAC mount bounds");
    }
    void validate(uint32_t profile,const ModelPack& model,const VfxPack& v) const {
        for(auto& t:tracks)if(t.profile==profile){
            if(t.clip>=model.h->clipCount)throw std::runtime_error("LXAC clip bounds");
            for(uint32_t i=0;i<t.count;i++){
                auto& e=events[t.first+i];
                if(e.node>=0&&(uint32_t(e.node)>=model.h->nodeCount||clientId(model.nodeName(e.node))!=e.bone))
                    throw std::runtime_error("LXAC bone mismatch");
            }
        }
        const auto& p=v.profiles[profile];
        for(auto& m:mounts)if(m.profile==profile){
            if(m.node>=model.h->nodeCount||m.mount<p.mountStart||m.mount>=p.mountStart+p.mountCount||
               clientId(model.nodeName(m.node))!=clientId(v.mountBoneName(m.mount))||v.fxName(m.fx)!=v.mountFxName(m.mount))
                throw std::runtime_error("LXAC gear mismatch");
        }
    }
    const ActionTrack* find(uint32_t profile,int clip,uint32_t action=0) const {
        for(auto& t:tracks)if(t.profile==profile && (action?t.hash==action:(int(t.clip)==clip && t.isDefault)))return &t;
        return nullptr;
    }
};

class MaterialPack {
public:
    std::vector<uint8_t> file;
    const MaterialHeader* h = nullptr;
    const MaterialOverrideDesc* records = nullptr;
    const char* strings = nullptr;
    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(MaterialHeader)) throw std::runtime_error("material pack too small");
        h = reinterpret_cast<const MaterialHeader*>(file.data());
        if (std::memcmp(h->magic, "LXMA", 4) != 0 || h->version != 1) throw std::runtime_error("material pack magic/version");
        auto checkRange = [&](uint64_t off, uint64_t n) {
            if (off > file.size() || n > file.size() - off) throw std::runtime_error("material pack range");
            return file.data() + off;
        };
        records = reinterpret_cast<const MaterialOverrideDesc*>(checkRange(h->recordsOffset, uint64_t(h->recordCount) * sizeof(MaterialOverrideDesc)));
        strings = reinterpret_cast<const char*>(checkRange(h->stringsOffset, h->stringBytes));
    }
    const char* target(const MaterialOverrideDesc& r) const {
        if (r.targetOffset >= h->stringBytes) throw std::runtime_error("material target string range");
        return strings + r.targetOffset;
    }
};

class MotionPack {
public:
    std::vector<uint8_t> file;
    const MotionHeader* h = nullptr;
    const MotionDesc* descs = nullptr;
    const MotionCurve* curves = nullptr;
    const MotionKey* keys = nullptr;
    const char* strings = nullptr;

    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(MotionHeader)) throw std::runtime_error("motion pack too small");
        h = reinterpret_cast<const MotionHeader*>(file.data());
        if (std::memcmp(h->magic, "LXMO", 4) != 0 || h->version != 1) throw std::runtime_error("motion pack magic/version");
        descs = ptr<MotionDesc>(h->motionOffset, h->emitterCount);
        curves = ptr<MotionCurve>(h->curveOffset, h->curveCount);
        keys = ptr<MotionKey>(h->curveKeyOffset, h->curveKeyCount);
        strings = reinterpret_cast<const char*>(bytes(h->stringOffset, h->stringBytes));
    }
    bool hasMotion(uint32_t emitter) const { return emitter < h->emitterCount && descs[emitter].flags != 0; }
    uint32_t motionCount() const { return h->motionCount; }
    const char* ref(uint32_t emitter) const { return strings + descs[emitter].refOffset; }
    bool flag(uint32_t emitter, uint32_t bit) const { return (descs[emitter].flags >> bit) & 1u; }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("motion pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
    const uint8_t* bytes(uint64_t off, uint64_t n) const {
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("motion bytes outside file");
        return file.data() + off;
    }
};

class ProbabilityPack {
public:
    std::vector<uint8_t> file;
    const ProbabilityHeader* h = nullptr;
    const ProbabilityDesc* descs = nullptr;
    const MotionCurve* curves = nullptr;
    const MotionKey* keys = nullptr;
    const char* strings = nullptr;

    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(ProbabilityHeader)) throw std::runtime_error("probability pack too small");
        h = reinterpret_cast<const ProbabilityHeader*>(file.data());
        if (std::memcmp(h->magic, "LXPR", 4) != 0 || h->version != 1) throw std::runtime_error("probability pack magic/version");
        descs = ptr<ProbabilityDesc>(h->descOffset, h->emitterCount);
        curves = ptr<MotionCurve>(h->curveOffset, h->curveCount);
        keys = ptr<MotionKey>(h->curveKeyOffset, h->curveKeyCount);
        strings = reinterpret_cast<const char*>(bytes(h->stringOffset, h->stringBytes));
    }
    bool hasEntry(uint32_t emitter) const { return emitter < h->emitterCount && descs[emitter].flags != 0; }
    uint32_t entryCount() const { return h->entryCount; }
    const char* ref(uint32_t emitter) const { return strings + descs[emitter].refOffset; }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("probability pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
    const uint8_t* bytes(uint64_t off, uint64_t n) const {
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("probability bytes outside file");
        return file.data() + off;
    }
};

class ProbabilityShapePack {
public:
    std::vector<uint8_t> file;
    const ProbabilityShapeHeader* h = nullptr;
    const ProbabilityShapeDesc* descs = nullptr;
    const SpawnShapeDesc* spawns = nullptr;
    const OrbitalDesc* orbitals = nullptr;
    const UvScaleDesc* uvScales = nullptr;
    const SpawnAngleDesc* angles = nullptr;
    const MotionCurve* curves = nullptr;
    const MotionKey* keys = nullptr;

    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(ProbabilityShapeHeader)) throw std::runtime_error("probability shape pack too small");
        h = reinterpret_cast<const ProbabilityShapeHeader*>(file.data());
        if (std::memcmp(h->magic, "LXPS", 4) != 0 || h->version != 1) throw std::runtime_error("probability shape pack magic/version");
        descs = ptr<ProbabilityShapeDesc>(h->descOffset, h->emitterCount);
        spawns = ptr<SpawnShapeDesc>(h->spawnOffset, h->spawnCount);
        orbitals = ptr<OrbitalDesc>(h->orbitalOffset, h->orbitalCount);
        uvScales = ptr<UvScaleDesc>(h->uvScaleOffset, h->uvScaleCount);
        angles = ptr<SpawnAngleDesc>(h->angleOffset, h->angleCount);
        curves = ptr<MotionCurve>(h->curveOffset, h->curveCount);
        keys = ptr<MotionKey>(h->curveKeyOffset, h->curveKeyCount);
    }
    bool hasEntry(uint32_t emitter) const {
        return emitter < h->emitterCount &&
               (descs[emitter].spawnIndex != UINT32_MAX || descs[emitter].orbitalIndex != UINT32_MAX || descs[emitter].uvScaleIndex != UINT32_MAX);
    }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("probability shape pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
};

class TrailKindPack {
public:
    std::vector<uint8_t> file;
    const TrailKindHeader* h = nullptr;
    const uint32_t* emitterMap = nullptr;
    const TrailKindRecord* records = nullptr;
    const MotionCurve* curves = nullptr;
    const MotionKey* keys = nullptr;

    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(TrailKindHeader)) throw std::runtime_error("trail-kind pack too small");
        h = reinterpret_cast<const TrailKindHeader*>(file.data());
        if (std::memcmp(h->magic, "LXTK", 4) != 0 || h->version != 1) throw std::runtime_error("trail-kind pack magic/version");
        emitterMap = ptr<uint32_t>(h->mapOffset, h->emitterCount);
        records = ptr<TrailKindRecord>(h->recordOffset, h->recordCount);
        curves = ptr<MotionCurve>(h->curveOffset, h->curveCount);
        keys = ptr<MotionKey>(h->curveKeyOffset, h->curveKeyCount);
    }
    const TrailKindRecord* recordFor(uint32_t emitter) const {
        if (emitter >= h->emitterCount) return nullptr;
        uint32_t ri = emitterMap[emitter];
        return ri == UINT32_MAX || ri >= h->recordCount ? nullptr : &records[ri];
    }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("trail-kind pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
};

class PalettePack {
public:
    std::vector<uint8_t> file;
    const PaletteHeader* h = nullptr;
    const PaletteDesc* descs = nullptr;
    const uint8_t* rgba = nullptr;

    void load(const std::filesystem::path& path) {
        std::ifstream f(path, std::ios::binary | std::ios::ate);
        if (!f) throw std::runtime_error("cannot open " + path.string());
        auto sz = f.tellg(); file.resize(size_t(sz)); f.seekg(0); f.read(reinterpret_cast<char*>(file.data()), sz);
        if (file.size() < sizeof(PaletteHeader)) throw std::runtime_error("palette pack too small");
        h = reinterpret_cast<const PaletteHeader*>(file.data());
        if (std::memcmp(h->magic, "LXPA", 4) != 0 || h->version != 1) throw std::runtime_error("palette pack magic/version");
        descs = ptr<PaletteDesc>(h->descOffset, h->emitterCount);
        if (h->width != 256 || h->height != 128) throw std::runtime_error("unexpected palette texture dimensions");
        uint64_t bytesNeeded = uint64_t(h->width) * h->height * 4;
        if (h->rgbaOffset > file.size() || bytesNeeded > file.size() - h->rgbaOffset) throw std::runtime_error("palette rgba outside file");
        rgba = file.data() + h->rgbaOffset;
    }
    bool hasEntry(uint32_t emitter) const { return emitter < h->emitterCount && descs[emitter].paletteIndex != UINT32_MAX; }
    float rowCoord(uint32_t emitter) const { return hasEntry(emitter) ? descs[emitter].rowCoord : -1.0f; }

private:
    template<class T> const T* ptr(uint64_t off, uint64_t count) const {
        uint64_t n = count * sizeof(T);
        if (off > file.size() || n > file.size() - off) throw std::runtime_error("palette pointer outside file");
        return reinterpret_cast<const T*>(file.data() + off);
    }
};
