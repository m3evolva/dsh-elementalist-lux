// Runtime regressions for native montages. A draw or pixel delta checks the
// renderer, not the artistic accuracy of the corresponding client frame.
static int cmdSelftestParity(const Cli& a) {
    EngineConfig ec;
    // The fixed-stage Idle4 throw reaches the aperture edge at tiny debug
    // dimensions; production's validated parity scale is 800 square.
    ec.width=a.geti("width",800); ec.height=a.geti("height",800); ec.assetsDir=a.get("assets");
    NativeEngine eng; eng.init(ec);
    auto& anim=eng.animator;
    RenderFrameDesc rd;
    std::vector<uint32_t> mounts;
    rd.vfxFx=&mounts; rd.clientEvents=true; rd.dxrEnabled=false;
    std::vector<std::string> failures;
    int shoulderSamples=0,guideHits=0;
    int darkSamples=0,darkHits=0;
    int prismPixels[3]{},prismSweeps=0;
    int spheres=0,locks=0,masks=0,heatPixels=0;
    int viewerThrows=0,angryCasts=0,stormChecks=0;
    float worstCastGap=0,heatRGB=0;
    int staffTips=0,staffOrbs=0,staffForms=0;
    int orbSamples=0,zoomChecks=0,clipLenses=0,softGlowPixels=0;
    float maxOrbGap=0,maxLensError=0;
    float worstTipGap=0,minOrbDot=1;
    float maxDarkGap=0;
    int checks=0,shots=0,launches=0,beams=0,anchors=0,sockets=0,permanent=0,litPixels=0,childPixels=0,cycles=0;
    int pauseJitterTolerated=0,pauseJitterMaxPixels=0,pauseJitterMaxSum=0;
    // Repeated identical submits can differ by a few floating-point-rounded
    // pixels on the Radeon 1002:164e raster path. Keep the zero-pixel rule for
    // deterministic devices; on that adapter require the unchanged CPU skin
    // pose and a bounded image difference, far below a resumed animation.
    constexpr int kRadeonJitterPixels=64,kRadeonJitterSum=8192;
    const bool jitterRaster=eng.vendorId==0x1002&&eng.deviceId==0x164e;
    auto check=[&](bool ok,const std::string& name){
        ++checks;
        if(!ok)failures.push_back(eng.currentForm+" "+name);
    };
    auto frame=[&](float t){
        anim.seek(t);
        rd.vfxTime=float(anim.currentTime); rd.globalTime=rd.mountTime=t;
        CapturedFrame cap; eng.renderFrame(rd,&cap); ++shots;
        return cap;
    };
    const auto forms=formsToRun(a);
    for(const auto& form:forms){
        eng.loadForm(form);
        mounts=resolveVfx(eng,anim.profile,"mounted");
        rd.showcase=false;
        selectAction(eng,"Idle1","1");
        frame(.1f);
        auto still=frame(12.5f);
        check(eng.lastStats.mountInstances>=3 && still.litPixels>0,"mounted idle");
        std::vector<Vec3f> tips;
        for(auto& m:eng.actions.mounts)if(m.profile==anim.profile){
            uint32_t instance=0x20000000u+m.mount;
            auto& history=eng.slotRuntime.histories.at(instance).samples;
            Vec3f origin=transformPoint(eng.world[m.node],{});
            check(std::any_of(eng.attachments.begin(),eng.attachments.end(),[&](const auto& x){
                return x.node==int(m.node)&&x.fx==m.fx&&length(x.origin-origin)<1e-4f;
            }),"graph attachment "+eng.model.nodeName(m.node));
            if(int(m.node)==eng.model.findNode("Buffbone_Glb_Weapon_Upper"))
                origin=transformPoint(eng.world.at(eng.model.findNode("Buffbone_Cstm_Weapon1")),{});
            if(int(m.node)==eng.model.findNode("Buffbone_Glb_Weapon_Lower"))
                origin=transformPoint(eng.world.at(eng.model.findNode("Buffbone_Cstm_Weapon2")),{});
            bool attached=!history.empty() && length(history.back().second-origin)<1e-4f;
            check(attached,"anchor "+eng.model.nodeName(m.node));
            anchors+=attached;
            if(form=="Light" && eng.vfx.fxName(m.fx)=="i_weapon"){
                tips.push_back(origin);
                const auto& sys=eng.vfx.fx[m.fx];
                for(uint32_t i=sys.emitterStart;i<sys.emitterStart+sys.emitterCount;++i){
                    auto& e=eng.vfx.emitters[i];
                    if(e.life>=0||e.until>0)continue;
                    auto it=eng.slotRuntime.slots.find((uint64_t(instance)<<32)|i);
                    bool alive=it!=eng.slotRuntime.slots.end()&&!it->second.live.empty();
                    check(alive,"long idle "+eng.vfx.emitterName(i)); permanent+=alive;
                }
            }
        }
        if(form=="Light")check(tips.size()==2&&length(tips[0]-tips[1])>.4f&&permanent>=2,"two persistent staff tips");
        auto age=anim.currentTime;
        std::vector<float> poseBefore,poseAfter;
        anim.samplePalette(poseBefore);
        anim.setPaused(true); anim.update(.75);
        CapturedFrame same; eng.renderFrame(rd,&same); ++shots;
        anim.samplePalette(poseAfter);
        bool poseHeld=poseBefore==poseAfter;
        int peak=0; double sumAbs=0;
        int delta=frameDiffPixels(still,same,&sumAbs,&peak);
        bool held=anim.currentTime==age&&eng.lastStats.slotVfxSpawned==0&&poseHeld;
        bool jitter=held&&delta>0&&jitterRaster&&delta<=kRadeonJitterPixels&&sumAbs<=kRadeonJitterSum;
        bool passed=held&&(delta==0||jitter);
        if(jitter){
            ++pauseJitterTolerated;
            pauseJitterMaxPixels=std::max(pauseJitterMaxPixels,delta);
            pauseJitterMaxSum=std::max(pauseJitterMaxSum,int(std::ceil(sumAbs)));
        }
        if(!passed&&delta){
            auto path=std::filesystem::path(a.get("out-dir","."));
            writePpm(path/(form+"-before-pause.ppm"),still);
            writePpm(path/(form+"-paused.ppm"),same);
        }
        check(passed,"pause stability, pixels "+std::to_string(delta)+", sum "+std::to_string(int(sumAbs))+
              ", max delta "+std::to_string(peak)+", spawns "+std::to_string(eng.lastStats.slotVfxSpawned)+
              ", CPU pose "+std::to_string(poseHeld)+(jitter?", tolerated raster jitter":""));
        anim.setPaused(false);
        selectAction(eng,"Spell1","1");
        auto loops=anim.loopsCompleted,events=anim.clientEventsDelivered;
        anim.update(3*anim.duration()+.01);
        check(anim.loopsCompleted==loops+3 && anim.clientEventsDelivered==events+3,"three loop starts");
        selectAction(eng,"Spell2","0",true);
        check(std::fabs(anim.fadeDuration-.1)<.0001,"Q to W blend");
        // R39: original explicit 0.1s TimeBlend + linear weights + incoming
        // playback-speed blend clock. Probe a copy so the render sequence below
        // keeps its authored state.
        check(eng.animationBlends.timeCount==42&&eng.animationBlends.transitionCount==20&&
              !eng.animationBlends.cascadeBlend&&std::fabs(eng.animationBlends.defaultSeconds-.2f)<1e-6f,
              "LXAB original blend classification");
        check(anim.previousClip>=0&&anim.isFading(),"explicit timed blend active");
        auto linear=anim;
        for(double f:{.25,.5,.75}){linear.fadeElapsed=linear.fadeDuration*f;check(std::fabs(linear.blendWeight()-f)<1e-6,"R39 linear blend weight "+std::to_string(f));}
        linear=anim;linear.fadeElapsed=0;linear.speed=2.5;
        const double beforeFade=linear.fadeElapsed;linear.update(.02);
        check(std::fabs(linear.fadeElapsed-.05)<1e-6,"R39 blend clock follows incoming speed");
        linear.speed=.5;linear.fadeElapsed=0;linear.update(.02);
        check(std::fabs(linear.fadeElapsed-.01)<1e-6,"R39 blend clock follows slowed incoming action");
        // A missing pair uses default linear0.2s; an explicit TimeBlendData
        // with mTime0 is a hard cut. Both are distinct from TransitionClip.
        selectAction(eng,"Laugh","0",true);
        check(std::fabs(anim.fadeDuration-.2)<1e-6,"R39 missing pair defaults to0.2s");
        auto defaultProbe=anim;defaultProbe.fadeElapsed=defaultProbe.fadeDuration*.5;
        check(std::fabs(defaultProbe.blendWeight()-.5)<1e-6,"R39 default fallback uses linear midpoint");
        anim.setClip("Idle1",true,0,true);
        selectAction(eng,"Spell1","0",true);
        check(anim.previousClip<0&&anim.blendWeight()==1.0,"R39 explicit mTime0 is hard cut");
        rd.showcase=true;
        const char* names[]={"Spell1","Spell2","Spell3","Attack1"};
        for(int i=0;i<4;i++){
            selectAction(eng,names[i],"0");
            auto& data=eng.emission.cues[i];
            float t=data.castFrame/float(anim.track?anim.track->fps:30);
            frame(t-.003f);
            check(eng.lastStats.spellSystems==0,std::string("early ")+names[i]);
            frame(t+.08f);
            bool ok=eng.lastStats.spellSystems>0;
            check(ok,std::string("launched ")+names[i]); launches+=ok;
        }
        selectAction(eng,"Spell4","0");
        frame(1.1f);
        bool beam=eng.lastStats.portraitBeams>0 && eng.lastStats.spellSystems==2;
        check(beam,"R portrait"); beams+=beam;
        // Live mounted R keeps its launch pose independently of the
        // current weapon transform, including after visible beams expire.
        CompiledVfx spells;rd.inspectGeometry=&spells;
        frame(1.f);
        const auto start=transformPoint(eng.world.at(eng.model.findNode("Weapon")),{});
        const auto end=start+eng.lastCast.axis*eng.lastCast.range;
        for(float t:{1.08f,1.32f,1.82f}){
            frame(t);
            const auto& c=eng.lastCast;
            float gap=std::max(length(c.origin-start),length(c.origin+c.axis*c.range-end));
            int count=0;
            for(const auto& d:spells.draws)if(d.kind==luxvfx::KIND_BEAM){
                auto point=[&](int j){
                    const auto* p=spells.vertices.at(d.firstVertex+j).pos;
                    return Vec3f{p[0],p[1],p[2]};
                };
                gap=std::max(gap,length((point(0)+point(1))*.5f-start));
                gap=std::max(gap,length((point(2)+point(4))*.5f-end));
                ++count;
            }
            worstCastGap=std::max(worstCastGap,gap);
            bool ok=eng.usedPortrait && gap<.0001f && (t>1.5f||count>0);
            check(ok,"R release "+std::to_string(t)+" gap "+std::to_string(gap));locks+=ok;
        }
        // Isolate only heat in the real GPU target. A valid sample has a
        // non-empty distortion channel without a single RGB contribution.
        for(auto pass:{SpellSurface::Impact,SpellSurface::Heat}){
            rd.isolateSurface=pass;
            frame(pass==SpellSurface::Impact?.62f:1.21f);
            CapturedFrame mask;eng.renderFrame(rd,&mask,true);++shots;
            int visible=0;
            const auto& buf=mask.additiveHdrRgba;
            for(size_t i=0;i+3<buf.size();i+=4){
                if(buf[i+3]>0)++visible;
                for(int ch=0;ch<3;++ch)heatRGB=std::max(heatRGB,std::abs(buf[i+ch]));
            }
            bool clean=visible>0 && heatRGB==0;
            check(clean,"R distortion "+std::to_string(visible)+" pixels, RGB "+std::to_string(heatRGB));
            heatPixels+=visible;masks+=clean;
        }
        rd.isolateSurface=-1;
        selectAction(eng,"Spell2","0");
        for(float t:{.78f,1.04f}){
            frame(t);
            const auto at=transformPoint(eng.world.at(eng.model.findNode("Spine2")),{});
            int shell=0,bubble=0;
            bool common=true;
            for(const auto& d:spells.draws)if(d.surface.radius>0){
                const auto& surf=d.surface;
                common&=d.vertexCount==6 && eng.vfx.fxName(d.sourceFx)=="w_tar_shield"
                    && length(surf.center-at)<1e-5f && std::abs(surf.radius-69*.008075f)<1e-5f;
                shell+=surf.kind==SpellSurface::Globe||surf.kind==SpellSurface::Belt;
                bubble+=surf.kind==SpellSurface::Bubble;
            }
            bool ok=common && shell && bubble;
            check(ok,"W shell "+std::to_string(t)+" layers "+std::to_string(shell)+"/"+std::to_string(bubble));
            spheres+=ok;
        }
        // Compare projected size at launch, turnaround and catch. The
        // frontal path has to approach the lens and then recede.
        const auto& w=eng.emission.cues[1];
        const float range=std::min(w.range,960.f),launch=w.castFrame/(anim.track?float(anim.track->fps):30.f);
        const float turn=launch+w.travelTime(range);
        const float stop=turn+eng.emission.cues[4].travelTime(range);
        auto scaleAt=[&](float t,const char* system){
            frame(t);
            int id=eng.vfx.findFx(anim.profile,system);
            for(const auto& m:eng.attachments)if(int(m.fx)==id){
                auto p=transformPoint(eng.lastFrameVP,m.origin);
                if(std::abs(p.x)>.34f||std::abs(p.y)>.56f)return 0.f;
                return length(transformPoint(eng.lastFrameVP,m.origin+Vec3f{.2f,0,0})-p);
            }
            return 0.f;
        };
        float out=scaleAt(launch+.025f,"w_mis"),arrival=scaleAt(turn-.005f,"w_mis");
        float back=scaleAt(turn+.005f,"w_mis_return"),caught=scaleAt(stop-.025f,"w_mis_return");
        bool approaching=out>0 && caught>0 && arrival>out*1.3f && back>caught*1.3f && std::abs(arrival-back)<.02f;
        check(approaching,"W toward viewer "+std::to_string(out)+"/"+std::to_string(arrival)+"/"+
            std::to_string(back)+"/"+std::to_string(caught));viewerThrows+=approaching;

        // Check the projection itself and the submitted face-on beam quads.
        selectAction(eng,"Spell4","0");
        rd.angryR=true;rd.zoom=1.25f;
        // Large canvases use the fixed production stage fit from renderFrame.
        // Zoom remains relative to the user's selected lens on top of that fit.
        const float stageFit=(ec.width>=800&&ec.height>=800)?.35f:1.f;
        const float normalPixels=ec.height*.5f*eng.proj.m[5]/length(eng.cameraPos-eng.cameraTarget);
        // The sinusoidal leap pulse crests mid-air at 0.76s; visual beam
        // release is inspected separately at 1.12s while the pulse decays.
        auto angryPeak=frame(.76f);
        Vec3f peakJoint=eng.lastCast.body;
        float projected=length(transformPoint(eng.lastFrameVP,peakJoint+eng.lastCast.camera.up)
                    -transformPoint(eng.lastFrameVP,peakJoint))*.5f*ec.height;
        float expected=normalPixels*1.25f*1.5f*stageFit;
        bool peakZoom=std::abs(projected-expected)<.003f && std::abs(eng.lastStats.cameraZoom-1.875f*stageFit)<.001f;
        auto flash=frame(1.12f);
        bool centered=true;
        int discs=0;
        for(auto& d:spells.draws)if(d.kind==luxvfx::KIND_BEAM){
            auto at=[&](int i){
                const float* p=spells.vertices.at(d.firstVertex+i).pos;
                return transformPoint(eng.lastFrameVP,{p[0],p[1],p[2]});
            };
            centered&=(d.surface.kind==SpellSurface::Front||d.surface.kind==SpellSurface::FrontHeat)
                && std::abs(length(at(1)-at(0))*ec.width-length(at(2)-at(0))*ec.height)<.002f
                && length((at(0)+at(4))*.5f-transformPoint(eng.lastFrameVP,eng.lastCast.origin))<1e-4f;
            ++discs;
        }
        bool push=peakZoom && eng.lastStats.cameraZoom<1.875f*stageFit && eng.lastCast.angry && eng.lastCast.compression==1 &&
                  eng.lastCast.magnification>1 && centered && discs>0 && flash.litPixels;
        frame(2.9f);
        bool reset=std::abs(eng.lastStats.cameraZoom-1.25f*stageFit)<.001f;
        rd.angryR=false;
        auto side=frame(1.12f);
        bool independent=std::abs(eng.lastStats.pixelsPerUnit-1.25f*normalPixels*stageFit)<.003f && !eng.lastCast.angry && eng.lastStats.cameraZoom==1.25f*stageFit && frameDiffPixels(side,flash)>100;
        check(push && reset && independent,"Angry R zoom, round aperture and recovery");angryCasts+=push&&reset&&independent;
        rd.zoom=1;
        if(form=="Storm")for(bool live:{true,false}){
            rd.statefulVfx=live;
            frame(1.15f);
            bool floating=false,skin=false,weapon=false;
            for(auto& d:spells.draws){
                auto key=eng.vfx.fxName(d.sourceFx),name=eng.vfx.emitterName(d.emitterIndex);
                floating|=key=="i_collar" && name=="Lightning";
                skin|=key=="i_collar" && name=="TentLightning";
                weapon|=key=="i_weapon" && d.vertexCount>0;
            }
            // The underlying client source still contains that same arc.
            rd.rawEmitters=true;
            frame(1.15f);
            bool control=std::any_of(spells.draws.begin(),spells.draws.end(),[&](const auto& d){
                return eng.vfx.fxName(d.sourceFx)=="i_collar" && eng.vfx.emitterName(d.emitterIndex)=="Lightning";
            });
            rd.rawEmitters=false;
            bool clean=!floating&&skin&&weapon&&control;
            check(clean,"Storm collar filtering "+std::to_string(floating)+"/"+std::to_string(skin)+"/"+std::to_string(weapon));
            stormChecks+=clean;
        }
        rd.statefulVfx=true;
        rd.inspectGeometry=nullptr;
        // Probe both global mounts against the physical end-piece sockets.
        // Inspect submitted triangle positions independently of the palette
        // used in the compiler. Mystic's sculpted poles are slightly off axis.
        const bool hasOrbs=form=="Dark"||form=="Nature"||form=="Ice"||form=="Mystic";
        staffForms+=hasOrbs;
        rd.clientEvents=false; rd.showcase=false;
        for(auto sample:std::vector<std::pair<std::string,float>>{
                {"Idle1",.5f},{"Idle1",4.75f},{"Run_Base",.24f},{"Idle3",.67f},
                {"Attack1",.36f},{"Spell1",.55f},{"Spell2",.42f},{"Spell4",.72f}}){
            check(selectAction(eng,sample.first)>=0,sample.first+" staff pose");
            for(bool live:{true,false}){
                if(!live&&!hasOrbs)continue;
                rd.statefulVfx=live;
                CompiledVfx fx;rd.inspectGeometry=&fx;
                frame(sample.second);rd.inspectGeometry=nullptr;
                for(int side=0;side<2;++side){
                    auto at=[&](const char* n){return transformPoint(eng.world.at(eng.model.findNode(n)),{});};
                    const int socket=eng.model.findNode(side?"Buffbone_Glb_Weapon_Lower":"Buffbone_Glb_Weapon_Upper");
                    Vec3f point=at(side?"Buffbone_Cstm_Weapon2":"Buffbone_Cstm_Weapon1");
                    auto axis=normalized(point-at(side?"Lower_Weapon2":"Upper_Weapon2"));
                    const auto label=sample.first+(side?" lower":" upper")+(live?" live":" seek");
                    if(live){
                        float dist=10;
                        // Independent check using the global socket's rest
                        // position transformed by the skinned end piece.
                        auto inverseBind=[&](int n){
                            Mat4f m;
                            std::copy_n(eng.model.inverseBindRowMajor+16*eng.model.nodes[n].jointIndex,16,m.m);
                            return m;
                        };
                        int end=eng.model.findNode(side?"Lower_Weapon2":"Upper_Weapon2");
                        auto expected=transformPoint(mul(eng.world[end],inverseBind(end)),transformPoint(inverse4(inverseBind(socket)),{}));
                        for(auto& m:eng.actions.mounts)if(m.profile==anim.profile&&int(m.node)==socket){
                            auto& h=eng.slotRuntime.histories.at(0x20000000u+m.mount).samples;
                            if(!h.empty())dist=std::min(dist,length(expected-h.back().second));
                        }
                        worstTipGap=std::max(worstTipGap,dist);
                        check(dist<.003f,label+" staff socket "+std::to_string(dist));
                        staffTips+=dist<.003f;
                    }
                    if(!hasOrbs)continue;
                    float best=-1;
                    for(auto& d:fx.draws){
                        if(d.kind!=luxvfx::KIND_MESH||d.vertexCount<3)continue;
                        const auto& e=eng.vfx.emitters[d.emitterIndex];
                        if(e.model<0||eng.vfx.meshName(e.model).rfind("Staff_Orbs_",0)!=0)continue;
                        const auto& mesh=eng.vfx.meshes[e.model];
                        const auto* src=eng.vfx.meshVertices+mesh.vertexStart;
                        uint32_t top=0,bottom=0;
                        for(uint32_t j=1;j<mesh.vertexCount;++j){
                            if(src[j].p[1]>src[top].p[1])top=j;
                            if(src[j].p[1]<src[bottom].p[1])bottom=j;
                        }
                        auto vertex=[&](uint32_t j){
                            auto p=fx.vertices.at(d.firstVertex+j).pos;
                            return Vec3f{p[0],p[1],p[2]};
                        };
                        Vec3f a=vertex(top),b=vertex(bottom);
                        float t=-src[bottom].p[1]/(src[top].p[1]-src[bottom].p[1]);
                        if(length(b+(a-b)*t-point)>.012f)continue;
                        // Only Dark and Nature have an explicit 180 degree
                        // turn on the bottom emitter. Never apply it twice.
                        float sign=side && (form=="Ice"||form=="Mystic")?-1.f:1.f;
                        best=std::max(best,dot(normalized(a-b),axis)*sign);
                    }
                    minOrbDot=std::min(minOrbDot,best);
                    check(best>.995f,label+" ornament axis "+std::to_string(best));
                    staffOrbs+=best>.995f;
                }
            }
        }
        rd.clientEvents=true;rd.statefulVfx=true;rd.showcase=true;
        // Test the raster projection in pixels at the subject plane. A UI
        // scalar alone cannot catch clip fitting or an altered camera radius.
        for(float zoom:{.5f,1.f,1.25f,2.f}){
            rd.zoom=zoom;
            for(auto name:{"Idle1","Idle4","Taunt","Joke","Run_Base","Dance_Loop","Attack1",
                           "Spell1","Spell2","Spell3","Spell4","Reading"}){
                const bool reading=std::string(name)=="Reading";
                if(reading&&!eng.readingAvailable())continue;
                check(selectAction(eng,name)>=0,std::string("lens pose ")+name);
                if(reading)rd.readingTime=.7f;
                frame(std::string(name)=="Idle4"?1.75f:.7f);
                float err=std::abs(eng.lastStats.pixelsPerUnit-zoom*normalPixels*stageFit);
                maxLensError=std::max(maxLensError,err);
                bool ok=err<.003f && eng.lastStats.cameraZoom==zoom*stageFit;
                check(ok,std::string("manual zoom ")+name+" "+std::to_string(zoom)); zoomChecks+=ok;
                rd.readingTime=-1.f;
            }
        }
        rd.zoom=1.25f;
        for(uint32_t c=0;c<eng.model.h->clipCount;c++){
            anim.setClip(int(c),false);
            frame(.4f*float(anim.duration()));
            float err=std::abs(eng.lastStats.pixelsPerUnit-rd.zoom*normalPixels*stageFit);
            maxLensError=std::max(maxLensError,err);
            bool ok=err<.003f && eng.lastStats.cameraZoom==rd.zoom*stageFit;
            check(ok,"library lens "+eng.model.clipName(c));clipLenses+=ok;
        }
        rd.zoom=1;
        // Verify hand, airborne and returned positions using the same
        // particle history consumed by live rendering, independent of alias.
        for(auto test:std::vector<std::pair<std::string,float>>{
            {"Idle4",.83f},{"Idle4",1.75f},{"Idle4",2.45f},{"Idle4",3.67f},{"Idle4",4.68f},{"Taunt",4.f}}){
            selectAction(eng,test.first,"0");
            frame(test.second);
            int upper=eng.model.findNode("Buffbone_Glb_Weapon_Upper");
            auto at=[&](int n){return transformPoint(eng.world.at(n),{});};
            auto point=at(upper);
            auto screen=transformPoint(eng.lastFrameVP,point);
            float gap=10;
            for(const auto& m:eng.actions.mounts)if(m.profile==anim.profile&&int(m.node)==upper){
                const auto& history=eng.slotRuntime.histories.at(0x20000000u+m.mount).samples;
                if(!history.empty())gap=std::min(gap,length(point-history.back().second));
            }
            maxOrbGap=std::max(maxOrbGap,gap);
            bool hand=test.first=="Idle4" && test.second>1 && test.second<2.6f;
            Vec3f palm=at(eng.model.findNode("L_Buffbone_Glb_Hand_Loc"));
            bool ok=gap<.0001f && std::abs(screen.x)<.98f && std::abs(screen.y)<.98f &&
                eng.lastStats.playOrbDraws>0 && (!hand || (point.y>palm.y && length(point-palm)<.28f));
            check(ok,test.first+" rendered orb "+std::to_string(test.second)); orbSamples+=ok;
        }
        selectAction(eng,"Spell4","0");
        if(form=="Fire"){
            // Inspect actual isolated mesh/trail pixels around the independently
            // skinned guide midpoints. The camera follows the selected clip.
            rd.clientEvents=false; rd.showcase=false;
            mounts=resolveVfx(eng,anim.profile,"i_wings");
            for(auto sample:std::vector<std::pair<std::string,float>>{
                {"Idle1",.5f},{"Idle1",3.34f},{"Run_Base",.24f},{"Dance_Loop",1.15f},
                {"Spell1",.55f},{"Spell4",.72f}}){
                selectAction(eng,sample.first);
                rd.vfxEnabled=false; auto base=frame(sample.second);
                rd.vfxEnabled=true;
                rd.particleKind=luxvfx::KIND_MESH;auto mesh=frame(sample.second);
                rd.particleKind=luxvfx::KIND_TRAIL;auto trail=frame(sample.second);
                rd.particleKind=-1;
                check(frameDiffPixels(base,mesh)>0 && frameDiffPixels(base,trail)>0,sample.first+" mesh and trail");
                for(auto& g:eng.fireShoulders){
                    ++shoulderSamples;
                    auto m=transformPoint(eng.lastFrameVP,g.mid);
                    int x0=int((1+m.x)*ec.width*.5f),y0=int((1-m.y)*ec.height*.5f);
                    const int radius=std::max(3,ec.height/25);
                    int lit=0;
                    for(int y=std::max(0,y0-radius);y<std::min(ec.height,y0+radius);++y)
                    for(int x=std::max(0,x0-radius);x<std::min(ec.width,x0+radius);++x){
                        int k=(y*ec.width+x)*4;
                        if(int(trail.ldrRgba[k])-base.ldrRgba[k]>6 || int(mesh.ldrRgba[k])-base.ldrRgba[k]>6)++lit;
                    }
                    if(lit && g.valid())++guideHits;
                    check(g.valid() && lit>0,sample.first+" shoulder "+std::to_string(shoulderSamples));
                }
            }
            rd.clientEvents=true;
        }
        if(form=="Dark"){
            rd.clientEvents=false; rd.showcase=false; rd.wardOrb=false;
            mounts=resolveVfx(eng,anim.profile,"i_wings");
            // Check the actual submitted geometry by emitter name, independently
            // of the routing by motion sign. Compare ribbon centerlines and
            // sheet vertices with the root, middle and tip of each posed feather.
            const char* names[]={"AreaDisc2","AreaDisc","Temp_Trail9","Temp_Trail10",
                                 "Temp_Trail7","Temp_Trail8"};
            for(auto sample:std::vector<std::pair<std::string,float>>{
                {"Idle1",.5f},{"Idle1",3.34f},{"Run_Base",.24f},{"Dance_Loop",1.15f},
                {"Spell1",.55f},{"Spell4",.72f},{"Reading",2.3f}}){
                if(isReading(sample.first)&&!eng.readingAvailable())continue;
                check(selectAction(eng,sample.first)>=0,sample.first+" available");
                rd.readingTime=isReading(sample.first)?sample.second:-1.f;
                rd.vfxEnabled=false; auto base=frame(sample.second);
                rd.vfxEnabled=true;
                for(bool live:{true,false}){
                    rd.statefulVfx=live;
                    CompiledVfx fx;
                    rd.particleKind=luxvfx::KIND_MESH;auto mesh=frame(sample.second);
                    rd.inspectGeometry=&fx;
                    rd.particleKind=luxvfx::KIND_TRAIL;auto trail=frame(sample.second);
                    rd.inspectGeometry=nullptr; rd.particleKind=-1;
                    const auto label=sample.first+(live?" live ":" seek ");
                    check(frameDiffPixels(base,mesh)>0 && frameDiffPixels(base,trail)>0,label+"mesh and trail pixels");
                    for(int i=0;i<6;++i){
                        const auto& g=i<4?eng.darkWings.outer[i%2]:eng.darkWings.inner[i%2];
                        float root=10,middle=10,tip=10;
                        auto measure=[&](Vec3f v){
                            root=std::min(root,length(v-g.base));
                            middle=std::min(middle,length(v-g.mid));
                            tip=std::min(tip,length(v-g.tip));
                        };
                        for(auto& r:fx.draws){
                            if(r.sourceFx!=eng.darkWings.system||eng.vfx.emitterName(r.emitterIndex)!=names[i])continue;
                            auto point=[&](uint32_t j){
                                auto p=fx.vertices.at(r.firstVertex+j).pos;
                                return Vec3f{p[0],p[1],p[2]};
                            };
                            if(i<2 && r.kind==luxvfx::KIND_MESH)
                                for(uint32_t j=0;j<r.vertexCount;++j)measure(point(j));
                            if(i>=2 && r.kind==luxvfx::KIND_TRAIL)
                                for(uint32_t j=0;j+5<r.vertexCount;j+=6){
                                    measure((point(j)+point(j+1))*.5f);
                                    measure((point(j+4)+point(j+5))*.5f);
                                }
                        }
                        float gap=std::max({root,middle,tip});
                        maxDarkGap=std::max(maxDarkGap,gap);
                        bool aligned=root<.035f && gap<.055f;
                        check(aligned,label+names[i]+" gaps "+std::to_string(root)+"/"+std::to_string(middle)+"/"+std::to_string(tip));
                        ++darkSamples; darkHits+=aligned;
                    }
                }
            }
            rd.statefulVfx=true; rd.clientEvents=true; rd.wardOrb=true; rd.readingTime=-1.f;
        }
        if(form!="Light")continue;
        selectAction(eng,"Idle1","1");
        // Keep the original glow and motion, checking for a real pixel
        // change both against the raw rim and against no glow at all.
        mounts=resolveVfx(eng,anim.profile,"i_collar_glow");
        rd.rawEmitters=true;auto rawGlow=frame(1.f);
        rd.rawEmitters=false;auto softGlow=frame(1.f);
        rd.vfxEnabled=false;auto darkGlow=frame(1.f);rd.vfxEnabled=true;
        softGlowPixels=frameDiffPixels(rawGlow,softGlow);
        check(softGlowPixels>0 && frameDiffPixels(softGlow,darkGlow)>0,"soft spherical glow retained");
        mounts=resolveVfx(eng,anim.profile,"mounted");
        selectAction(eng,"Spell4","0");
        auto on=frame(1.1f);
        check(eng.lastStats.rimDraws>0,"skin edge pass");
        rd.lighting=false; auto off=frame(1.1f); rd.lighting=true;
        litPixels=frameDiffPixels(on,off);
        check(litPixels>0,"normal lighting");
        selectAction(eng,"Spell2","0");
        on=frame(.78f); sockets=eng.lastStats.childSockets;
        rd.childEffects=false; off=frame(.78f); rd.childEffects=true;
        childPixels=frameDiffPixels(on,off);
        check(sockets>=2 && eng.lastStats.childSystems==0 && childPixels>0,"shield socket pixels");
        frame(1.55f);
        int returning=eng.vfx.findFx(anim.profile,"w_mis_return");
        check(std::any_of(eng.attachments.begin(),eng.attachments.end(),[&](const auto& x){return int(x.fx)==returning;}),"shield return");
        selectAction(eng,"Joke"); frame(3.4f);
        check(std::abs(eng.lastStats.pixelsPerUnit-normalPixels*stageFit)<.003f,"jump preserves lens");
        rd.showcase=false;
        selectAction(eng,"Idle1");
        mounts=resolveVfx(eng,anim.profile,"transform_hit_mystic");
        for(float t:{.05f,.35f,.7f,1.1f}){
            frame(t);cycles+=eng.slotRuntime.stats.cycleSkips;
        }
        check(cycles>0,"self reference suppressed");

        // Hold the pose and isolate Light_Ring. White tip flares and body
        // motion cannot satisfy the per-region chromatic pixel checks.
        rd.clientEvents=false;
        mounts=resolveVfx(eng,anim.profile,"i_collar");
        const auto& sys=eng.vfx.fx[eng.vfx.findFx(anim.profile,"i_collar")];
        for(uint32_t j=0;j<sys.emitterCount;++j)
            if(eng.vfx.emitterName(sys.emitterStart+j)=="gem_sparkle_rainbow5")
                rd.isolateSkinEmitter=int(sys.emitterStart+j);
        check(rd.isolateSkinEmitter>=0,"prism emitter");
        rd.vfxEnabled=false; auto plain=frame(4.74f);
        rd.vfxEnabled=true;
        auto sweep=[&](float t){
            rd.mountTime=t;
            CapturedFrame f;eng.renderFrame(rd,&f);++shots;
            return f;
        };
        auto staff=sweep(.96f),collar=sweep(1.56f);
        check(frameDiffPixels(staff,collar)>0,"prism flow on a held pose");
        for(int i=0;i<3;i++){
            const char* bone=i==0?"Buffbone_Glb_Weapon_Upper":i==1?"Buffbone_Glb_Weapon_Lower":"Collar";
            auto pos=transformPoint(eng.lastFrameVP,transformPoint(eng.world.at(eng.model.findNode(bone)),{}));
            int x0=int((1+pos.x)*ec.width*.5f),y0=int((1-pos.y)*ec.height*.5f);
            int radius=ec.height/(i==2?7:10);
            auto& active=i==2?collar:staff;
            for(int y=std::max(0,y0-radius);y<std::min(ec.height,y0+radius);++y)
            for(int x=std::max(0,x0-radius);x<std::min(ec.width,x0+radius);++x){
                int k=(y*ec.width+x)*4;
                auto delta=[&](int c){return int(active.ldrRgba[k+c])-plain.ldrRgba[k+c];};
                if(std::max(delta(1),delta(2))-delta(0)>32)++prismPixels[i];
            }
            check(prismPixels[i]>0,std::string("prism color ")+bone);
        }
        CompiledVfx inspection; rd.inspectGeometry=&inspection;
        for(int period=0;period<8;++period){
            auto a=sweep(period*2+.45f);
            int bands=0;
            for(auto& r:inspection.skin)if(r.emitterIndex==rd.isolateSkinEmitter)++bands;
            check(bands==(period?2:1),"prism overlap "+std::to_string(period));
            auto b=sweep(period*2+1.25f);
            bool visible=frameDiffPixels(a,b)>0 && frameDiffPixels(plain,b)>0 && eng.lastStats.overlayDraws==2;
            check(visible,"prism sweep "+std::to_string(period));prismSweeps+=visible;
        }
        rd.inspectGeometry=nullptr;
        check(frameDiffPixels(sweep(.96f),staff)==0,"prism seek repeat");
        if(eng.readingAvailable()){
            selectAction(eng,"Reading");rd.readingTime=1.56f;rd.wardOrb=false;
            sweep(1.56f);
            check(eng.lastStats.overlayDraws==1,"reading keeps collar only");
            rd.readingTime=-1;rd.wardOrb=true;
        }
        rd.isolateSkinEmitter=-1; rd.clientEvents=true;
        mounts.clear(); frame(1.2f);
        check(eng.slotRuntime.slots.empty()&&eng.slotRuntime.instances.empty()&&eng.slotRuntime.histories.empty(),"release");
    }
    bool passed=failures.empty()&&!forms.empty();
    std::ostringstream j;
    j<<"{\"kind\":\"lux-native-parity-selftest\",\"adapter\":\""<<jsonEscape(eng.adapterName)
     <<"\",\"forms\":"<<forms.size()<<",\"checks\":"<<checks<<",\"frames\":"<<shots<<",\"mounts\":"<<anchors
     <<",\"launches\":"<<launches<<",\"beamForms\":"<<beams<<",\"permanentStaffEmitters\":"<<permanent
     <<",\"fireShoulderSamples\":"<<shoulderSamples<<",\"fireGuideHits\":"<<guideHits
     <<",\"viewerThrows\":"<<viewerThrows<<",\"angryCasts\":"<<angryCasts<<",\"stormChecks\":"<<stormChecks
     <<",\"shieldSpheres\":"<<spheres<<",\"releaseLocks\":"<<locks<<",\"releaseMaxGap\":"<<worstCastGap
     <<",\"heatMasks\":"<<masks<<",\"heatPixels\":"<<heatPixels<<",\"heatMaxRGB\":"<<heatRGB
     <<",\"staffTipHits\":"<<staffTips<<",\"staffTipMaxGap\":"<<worstTipGap<<",\"staffOrbForms\":"<<staffForms
     <<",\"staffOrbHits\":"<<staffOrbs<<",\"staffOrbMinDot\":"<<minOrbDot
     <<",\"lightPrismSweeps\":"<<prismSweeps<<",\"lightPrismPixels\":["<<prismPixels[0]<<","<<prismPixels[1]<<","<<prismPixels[2]<<"]"
     <<",\"darkShoulderSamples\":"<<darkSamples<<",\"darkGuideHits\":"<<darkHits<<",\"darkMaxGap\":"<<maxDarkGap
      <<",\"freeOrbSamples\":"<<orbSamples<<",\"maxOrbGap\":"<<maxOrbGap<<",\"softGlowPixels\":"<<softGlowPixels
     <<",\"libraryLenses\":"<<clipLenses<<",\"zoomChecks\":"<<zoomChecks<<",\"maxLensError\":"<<maxLensError
     <<",\"childSockets\":"<<sockets<<",\"cycleSkips\":"<<cycles<<",\"lightingChangedPixels\":"<<litPixels
      <<",\"childChangedPixels\":"<<childPixels<<",\"pauseJitterTolerated\":"<<pauseJitterTolerated
      <<",\"pauseJitterMaxPixels\":"<<pauseJitterMaxPixels<<",\"pauseJitterMaxSum\":"<<pauseJitterMaxSum
      <<",\"pauseJitterBudget\":["<<kRadeonJitterPixels<<","<<kRadeonJitterSum<<"],\"failures\":[";
    for(size_t i=0;i<failures.size();++i)j<<(i?",":"")<<"\""<<jsonEscape(failures[i])<<"\"";
    j<<"],\"passed\":"<<(passed?"true":"false")<<"}";
    writeText(std::filesystem::path(a.get("out-dir","."))/"runtime-parity-selftest.json",j.str()+"\n");
    std::cout<<j.str()<<std::endl;
    return passed?0:1;
}
