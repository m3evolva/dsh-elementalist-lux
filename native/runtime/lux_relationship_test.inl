// Included once by lux_main.cpp so these probes use the production CLI and render path.
static int cmdSelftestRelationships(const Cli& a) {
    namespace fs=std::filesystem;
    const fs::path outDir=a.get("out-dir","."); fs::create_directories(outDir);
    EngineConfig cfg; cfg.width=a.geti("width",320); cfg.height=a.geti("height",256);cfg.assetsDir=a.get("assets");
    NativeEngine eng;eng.init(cfg);
    std::vector<std::string> failures;
    auto check=[&](bool ok,const std::string& s){if(!ok)failures.push_back(s);};
    int triangles=0, mountChecks=0, animated=0, actions=0, notifications=0, probes=0, missing=0, particles=0,attached=0,maskChecks=0,ends=0;
    int empty=0,planes=0,beams=0,changed=0,spins=0,poses=0,detached=0;
    float worst=0,endpointError=0;
    std::set<int> beamIds;
    std::map<int,int> translate;
    std::ostringstream samples;
    samples.precision(9);samples<<"[";
    auto sample=[&](const std::string& form,float t,const PortraitCast& c,const Mat4f& weapon){
        static bool firstSample=true;
        if(!firstSample)samples<<",";
        firstSample=false;
        samples<<"{\"form\":\""<<form<<"\",\"time\":"<<t<<",\"W\":"<<cfg.width<<",\"H\":"<<cfg.height<<",\"weapon\":[";
        for(int i=0;i<16;i++)samples<<(i?",":"")<<weapon.m[i];
        samples<<"],\"body\":["<<c.body.x<<","<<c.body.y<<","<<c.body.z<<"],\"dir\":"<<c.direction<<",\"compression\":"<<c.compression
               <<",\"ringScale\":"<<c.ringScale<<",\"enter\":"<<c.enter<<",\"spin\":"<<(c.spin?"true":"false");
        auto screen=[&](Vec3f pt){
            auto v=transformPoint(c.viewProj,pt);
            samples<<"["<<(v.x+1)*cfg.width*.5f<<","<<(1-v.y)*cfg.height*.5f<<"]";
        };
        samples<<",\"origin\":";screen(c.origin);samples<<",\"bodyXY\":";screen(c.body);
        samples<<",\"end\":";screen(c.origin+c.axis*c.range);
        samples<<",\"planeX\":";screen(c.origin+luxvfx::castPlane(c,{100*c.unit,0,0}));
        samples<<",\"planeY\":";screen(c.origin+luxvfx::castPlane(c,{0,100*c.unit,0}));
        samples<<",\"beams\":[";
    };
    std::ostringstream rows,events;bool first=true,firstTrack=true;
    auto pos=[](const VfxGpuVertex& v){return Vec3f{v.pos[0],v.pos[1],v.pos[2]};};
    auto compiler=[&](uint32_t fx,float t,const VfxCompileOptions& opt,const VfxCompileCamera& cam){
        return luxvfx::compileSystem(eng.vfx,fx,t,cam,opt,&eng.motion,&eng.probabilityPack,&eng.probabilityShapePack,&eng.trailKindPack);
    };
    for(auto& form:formsToRun(a)){
        eng.loadForm(form);
        auto& anim=eng.animator; auto& model=eng.model;
        const auto& profile=eng.vfx.profiles[anim.profile];
        for(uint32_t i=0;i<model.h->primitiveCount;++i){
            auto& p=model.primitives[i];
            for(uint32_t k=0;k<p.indexCount;k++){
                auto idx=eng.globalIndices[p.indexOffset+k];
                check(idx>=p.vertexOffset&&idx<p.vertexOffset+p.vertexCount&&idx==model.indices[p.indexOffset+k]+p.vertexOffset,form+" index");
            }
            triangles+=p.indexCount/3;
        }
        auto mounts=resolveVfx(eng,anim.profile,"mounted");
        RenderFrameDesc rd;rd.frameCharacter=false; // compare the original portrait against the raw reference
        rd.vfxFx=&mounts;rd.vfxTime=.75f;
        anim.setClip("Idle1",true); anim.seek(.3);
        CapturedFrame cap;eng.renderFrame(rd,&cap);
        const auto startup=eng.attachments;
        check(startup.size()==profile.mountCount,form+" mount count");
        anim.setClip("Spell4",false,.3); anim.update(.14);
        eng.renderFrame(rd,&cap);
        for(auto& m:eng.actions.mounts)if(m.profile==anim.profile){
            auto matches=[&](auto& s){return s.fx==m.fx&&s.node==int(m.node)&&!s.event;};
            auto now=std::find_if(eng.attachments.begin(),eng.attachments.end(),matches);
            auto old=std::find_if(startup.begin(),startup.end(),matches);
            if(now==eng.attachments.end()||old==startup.end()){check(false,form+" lost mount");continue;}
            ++mountChecks;
            if(length(now->origin-old->origin)>1e-5f)++animated;
            // Independent reconstruction from the uploaded palette convention, including cross-fade.
            int joint=model.nodes[m.node].jointIndex;
            // R42: Root anchoring revoked; reconstruct the raw original pose.
            LocalPose tested;anim.sampleLocalPose(tested);
            std::vector<Mat4f> testedWorld;anim.buildWorld(tested,testedWorld);
            std::vector<float> pal;anim.paletteFromWorld(testedWorld,pal);Mat4f mat,ib;
            std::copy_n(pal.data()+16*joint,16,mat.m);
            std::copy_n(model.inverseBindRowMajor+16*joint,16,ib.m);
            float diff=length(transformPoint(mul(mat,inverse4(ib)),{})-now->origin);
            worst=std::max(worst,diff);
            check(diff<.0001f,form+" palette/anchor");
        }
        rd={};rd.clientEvents=true;rd.vfxEnabled=false;
        for(auto& t:eng.actions.tracks)if(t.profile==anim.profile){
            auto before=anim.clientEventsDelivered;
            anim.events.clear();anim.setClip(t.clip,false,0,true,t.hash);anim.update(anim.duration()+.01);
            int n=int(anim.clientEventsDelivered-before);
            check(n==t.count,form+" event count "+std::to_string(t.hash));++actions;notifications+=n;
            std::set<double> times;
            int fxExpected=0,fxAbsent=0;
            for(uint32_t k=0;k<t.count;k++){
                auto& e=eng.actions.events[t.first+k];
                const double start=e.begin(t.fps);
                if(e.type==1){
                    if(e.fx>=0){++particles;++fxExpected;if(e.node>=0)++attached;}else{++missing;++fxAbsent;}
                }
                if(e.type==2)continue;
                if(start>0)times.insert(start-.0005);
                times.insert(start); times.insert(std::min(anim.duration(),start+.125));
                if(e.end>=0){
                    const double end=double(e.end)/t.fps;
                    // Water recall has an explicit zero end and no start field.
                    // Keep this interval empty until instant-event semantics are verified.
                    if(end<=start)++empty;
                    check(e.active(end-.0001,t.fps)==(end>start)&&!e.active(end,t.fps),form+" end boundary");++ends;
                    if(end<=anim.duration())times.insert(end);
                }
            }
            int rendered=0;
            for(double time:times){
                anim.seek(time);eng.renderFrame(rd,&cap);++probes;
                int expected=0,unresolved=0;uint32_t mask=0;
                for(uint32_t k=0;k<t.count;k++){
                    auto& e=eng.actions.events[t.first+k];
                    if(time*t.fps+1e-6<std::max(0,e.start)||(e.end>=0&&time*t.fps+1e-6>=e.end))continue;
                    if(e.type==3){mask|=e.hideMask;continue;}
                    if(e.type!=1)continue;
                    if(e.fx<0){++unresolved;continue;}
                    ++expected;
                    float age=float(time-double(std::max(0,e.start))/t.fps);
                    auto it=std::find_if(eng.attachments.begin(),eng.attachments.end(),[&](auto& x){
                        return x.event&&int(x.fx)==e.fx&&x.node==e.node&&std::fabs(x.time-age)<1e-5f;
                    });
                    check(it!=eng.attachments.end(),form+" phase/key/age");
                    if(it!=eng.attachments.end()&&e.node>=0){
                        Vec3f origin=transformPoint(eng.world[e.node],{});
                        if(e.flags&1){
                            LocalPose birth;std::vector<Mat4f> w;
                            anim.sampleClipPose(t.clip,e.begin(t.fps),birth);anim.buildWorld(birth,w);origin=transformPoint(w[e.node],{});++detached;
                        }
                        check(length(it->origin-origin)<.0002f,form+" particle anchor");
                    }
                }
                check(eng.lastStats.actionFx==expected&&eng.lastStats.missingFx==unresolved,form+" time gate");
                uint32_t count=0;
                for(uint32_t p=0;p<model.h->primitiveCount;p++)if(mask&(1u<<p))++count;
                if(count)++maskChecks;
                check(eng.lastStats.hiddenPrimitives==count&&eng.lastStats.characterDraws+count==model.h->primitiveCount,form+" hide mask");
                if(eng.lastStats.vfxDraws||eng.lastStats.overlayDraws)++rendered;
            }
            if(!firstTrack)events<<",";firstTrack=false;
            events<<"{\"form\":\""<<form<<"\",\"hash\":"<<t.hash<<",\"clip\":"<<t.clip<<",\"notifications\":"<<n<<",\"fx\":"<<fxExpected
                  <<",\"unresolved\":"<<fxAbsent<<",\"probes\":"<<times.size()<<",\"framesWithDraws\":"<<rendered<<"}";
        }
        anim.setClip("Spell4",true);anim.seek(anim.duration()-.01);anim.update(.025);eng.renderFrame(rd,&cap);
        check(!eng.lastStats.actionFx,form+" loop reset");anim.update(.025);eng.renderFrame(rd,&cap);
        check(eng.lastStats.actionFx==2,form+" frame one");
        anim.setPaused(true);double saved=anim.currentTime;anim.update(.75);check(anim.currentTime==saved,form+" pause");anim.setPaused(false);
        const auto fx=resolveVfx(eng,anim.profile,"r_mis_beam,r_cas");
        rd.vfxEnabled=true;rd.vfxFx=&fx;
        const auto& sys=eng.vfx.fx[fx[0]];
        std::set<float> times={.18f,.5f,1.10f};
        for(uint32_t k=0;k<sys.emitterCount;k++){
            const auto& e=eng.vfx.emitters[sys.emitterStart+k];
            if(e.kind==luxvfx::KIND_BEAM)times.insert(std::max(.1f,e.delay+std::min(.16f,e.life*.45f)));
        }
        // Sample the actual release pose independently, before any of the
        // manual beam probes. The staff itself moves on after the shot.
        anim.seek(1.0);LocalPose releasePose;anim.sampleLocalPose(releasePose);
        std::vector<Mat4f> atRelease;anim.buildWorld(releasePose,atRelease);
        int formBeams=0,formChanges=0;
        for(float time:times){
            anim.seek(time);rd.vfxTime=time;
            CapturedFrame on,off;eng.renderFrame(rd,&on);
            check(eng.usedPortrait&&eng.lastStats.dxrDispatched&&on.litPixels>10,form+" portrait pass");
            const auto& c=eng.lastCast;
            ++planes;if(c.spin)++spins;
            check(std::fabs(dot(c.axis,c.across))<1e-5f&&std::fabs(length(luxvfx::castPlane(c,{1,0,0}))-c.compression)<1e-5f,form+" plane");
            const auto& emitterPose=(time>1.f?atRelease:eng.world)[model.findNode("Weapon")];
            check(length(c.origin-transformPoint(emitterPose,{}))<1e-6f,form+" weapon at charge or release");
            VfxCompileOptions opt;opt.anchor=c.origin;opt.cast=&c;opt.unitScale=c.unit;
            auto compiled=compiler(fx[0],time,opt,c.camera);
            int submitted=0;
            sample(form,time,c,emitterPose);
            for(auto& d:compiled.draws)if(d.kind==luxvfx::KIND_BEAM){
                const auto& e=eng.vfx.emitters[d.emitterIndex];
                auto* verts=compiled.vertices.data()+d.firstVertex;
                auto start=(pos(verts[0])+pos(verts[1]))*.5f,end=(pos(verts[2])+pos(verts[4]))*.5f;
                check(length(start-c.origin)<.0001f&&length(end-(c.origin+c.axis*c.range))<.0001f,form+" endpoints");
                float u=(time-e.delay)/e.life;u-=std::floor(u);
                float width=.255f*c.unit*std::fabs(e.size[0]*luxvfx::evalCurve4(eng.vfx,e.sizesCurve,u).x);
                check(std::fabs(length(pos(verts[0])-pos(verts[1]))-width)<.0001f,form+" cross width");
                if(c.range>0&&std::cos(c.direction)>.15f){
                    const float error=std::fabs(250*(transformPoint(c.viewProj,end).x+1)-492);
                    endpointError=std::max(error,endpointError);check(error<.002f,form+" endpoint projection");
                }
                auto mid=transformPoint(c.viewProj,(start+end)*.5f);
                const float px=cfg.width/(500*c.unit);
                samples<<(submitted?",":"")<<"["<<d.emitterIndex<<","<<width*px/.255f<<","<<(mid.x+1)*cfg.width*.5f<<","<<(1-mid.y)*cfg.height*.5f
                       <<","<<length(pos(verts[0])-pos(verts[1]))*px<<","<<length(end-start)*px<<"]";
                ++submitted;
                if(beamIds.insert(d.emitterIndex).second){++beams;++formBeams;}
            }
            samples<<"]}";
            check(eng.lastStats.portraitBeams==submitted,form+" submitted beams");
            if(time==1.10f){
                writePpm(outDir/("cast-"+form+".ppm"),on);
                std::vector<uint32_t> noBeam{fx[1]};rd.vfxFx=&noBeam;eng.renderFrame(rd,&off);rd.vfxFx=&fx;
                double sum=0;int mx=0;formChanges=frameDiffPixels(on,off,&sum,&mx);changed+=formChanges;
                check(formChanges>0,form+" differential");
            }
        }
        for(int frame=3;frame<29;frame++){
            anim.seek(frame/30.);LocalPose pose;anim.sampleLocalPose(pose);std::vector<Mat4f> w;anim.buildWorld(pose,w);
            auto c=luxvfx::computeCast(float(anim.currentTime),cfg.width,cfg.height,w[model.findNode("Weapon")],w[model.findNode("Spine3")]);
            if(c.spin)++spins;
            sample(form,float(anim.currentTime),c,w[model.findNode("Weapon")]);samples<<"]}";
        }
        if(!first)rows<<",";first=false;
        rows<<"\""<<form<<"\":{\"mounts\":"<<startup.size()<<",\"beams\":"<<formBeams<<",\"beamSystemChangedPixels\":"<<formChanges<<"}";
    }
    // Translating both camera and anchor must translate every particle vertex once.
    // Skin is in character UV space, so its parameters must stay unchanged.
    VfxCompileCamera camera;
    VfxCompileOptions moved; moved.anchor={.125f,.25f,-.5f};
    auto shifted=camera;shifted.pos+=moved.anchor;
    for(uint32_t i=0;i<eng.vfx.h->fxCount;i++){
        auto x=compiler(i,.72f,{},camera),y=compiler(i,.72f,moved,shifted);
        if(x.vertices.size()!=y.vertices.size()||x.skin.size()!=y.skin.size()){check(false,"translation count");continue;}
        for(const auto& d:x.draws){
            if(d.kind==luxvfx::KIND_MATERIAL)continue; // zero-geometry material-animation record, tested by selftest-matoverride
            ++translate[d.kind];
            for(uint32_t j=d.firstVertex;j<d.firstVertex+d.vertexCount;j++){
                if(!(length(pos(y.vertices[j])-pos(x.vertices[j])-moved.anchor)<.001f)){check(false,"anchor "+std::to_string(i));break;}
            }
        }
        auto sameSkin=[](const VfxSkinRec&a,const VfxSkinRec&b){
            // Compare fields, not struct padding bytes (which are indeterminate
            // and made this semantic anchor test flaky after unrelated builds).
            return a.light==b.light&&a.texture==b.texture&&a.mask==b.mask&&a.blend==b.blend&&
                a.emitterIndex==b.emitterIndex&&a.sourceFx==b.sourceFx&&a.ghost==b.ghost&&
                std::memcmp(a.ghostOffset,b.ghostOffset,sizeof a.ghostOffset)==0&&
                std::memcmp(a.color,b.color,sizeof a.color)==0&&
                std::memcmp(a.uvScale,b.uvScale,sizeof a.uvScale)==0&&
                std::memcmp(a.uvOffset,b.uvOffset,sizeof a.uvOffset)==0&&
                std::memcmp(a.maskScale,b.maskScale,sizeof a.maskScale)==0&&
                std::memcmp(a.maskOffset,b.maskOffset,sizeof a.maskOffset)==0&&
                a.targetStart==b.targetStart&&a.targetCount==b.targetCount;
        };
        for(size_t k=0;k<x.skin.size();k++)check(sameSkin(x.skin[k],y.skin[k]),"skin anchor");
    }
    for(uint32_t i=0;i<eng.vfx.h->meshCount;i++){
        const auto& m=eng.vfx.meshes[i]; if(m.frames<2)continue;
        for(uint32_t f=0;f<m.frames;f++){
            auto* v=eng.vfx.meshVertices+m.vertexStart+f*m.vertexCount;
            for(uint32_t j=0;j<m.vertexCount;j++)for(float p:v[j].p)check(std::isfinite(p),"invalid ANM position");
            if(!f||std::memcmp(v,v-m.vertexCount,m.vertexCount*sizeof(*v))!=0)++poses;
        }
    }
    check(triangles==59443&&mountChecks==37&&actions==790&&notifications==1630&&particles==567&&missing==193&&attached==268,"inventory");
    check(beams==115&&poses>1&&detached>0&&maskChecks>0&&translate.size()==6,"geometry coverage");
    std::ostringstream o;
    o<<"{\"adapter\":\""<<jsonEscape(eng.adapterName)<<"\",\"passed\":"<<(failures.empty()?"true":"false")<<",\"triangles\":"<<triangles
     <<",\"mounts\":"<<mountChecks<<",\"movingMounts\":"<<animated<<",\"maxMountError\":"<<worst
     <<",\"atomicTracks\":"<<actions<<",\"notifications\":"<<notifications<<",\"eventProbeFrames\":"<<probes<<",\"hideProbes\":"<<maskChecks
     <<",\"explicitEndChecks\":"<<ends<<",\"emptyIntervals\":"<<empty<<",\"detachedProbes\":"<<detached<<",\"fx\":"<<particles<<",\"absent\":"<<missing<<",\"jointResolved\":"<<attached
     <<",\"beamEmitters\":"<<beams<<",\"portraitFrames\":"<<planes<<",\"spinSamples\":"<<spins<<",\"maxEndpointError500\":"<<endpointError
     <<",\"beamSystemChangedPixels\":"<<changed<<",\"butterflyFramesFirstOrChanged\":"<<poses<<",\"translationProbesByKind\":[";
    for(int i=0;i<6;i++)o<<(i?",":"")<<translate[i];
    o<<"],\"forms\":{"<<rows.str()<<"},\"failures\":[";
    for(size_t i=0;i<failures.size();i++)o<<(i?",":"")<<"\""<<jsonEscape(failures[i])<<"\"";
    o<<"],\"tracks\":["<<events.str()<<"]}";
    writeText(outDir/"cast-samples.json",samples.str()+"]\n");
    writeText(outDir/"runtime-relationships-selftest.json",o.str()+"\n");
    std::cout<<o.str().substr(0,o.str().find(",\"tracks\""))<<"}\n";return failures.empty()?0:31;
}
