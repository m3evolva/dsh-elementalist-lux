// Shared by the offscreen renderer and transparent window. These helpers
// run in the particle pixel shader with the live camera and scene depth.
R"HLSL(
float4 material(float2 uv,float2 maskUV,float4 color){
    float4 t=gTex.SampleLevel(gSampler,uv,0);
    float4 mt=gMask.SampleLevel(gSampler,maskUV,0);
    float a=saturate(t.a*color.a*mt.a);
    float3 rgb=color.rgb*t.rgb;
    if(gVfx.w>.5){
        float signal=saturate(dot(t,gPaletteChannels));
        float4 ramp=gPalette.SampleLevel(gSampler,float2((signal*255+.5)/256,gVfx.z),0);
        rgb=ramp.rgb*color.rgb;
        a*=ramp.a;
    }
    return float4(rgb*mt.rgb*a*gVfx.y,a);
}
float viewDepth(float3 p){
    float4 cp=mul(gViewProj,float4(p,1));
    return gViewProj[3][3]==1?cp.z*8:cp.w;
}
float4 shieldTex(float2 uv,float4 color){
    return material(gST.xy+gST.zw*uv,gMaskST.xy+gMaskST.zw*uv,color);
}
float4 shell(float3 n,float4 color,float type){
    float3 local=float3(dot(n,gX.xyz),dot(n,gY.xyz),dot(n,gZ.xyz));
    float lat=asin(clamp(local.y,-1,1))/3.14159265;
    float2 uv;
    float pole=1;
    if(type<1.5){
        // The source globe starts at the south pole and winds toward +X.
        uv=float2(atan2(local.x,local.z+1e-7)/6.28318531-.05,.5+lat);
    }else{
        // W_Sheild omits the polar caps. Its U seam drifts 0.11981 turns
        // from top to bottom and the first/last two rows taper to zero.
        uv.y=(.4-lat)/.8;
        uv.x=atan2(local.z,local.x+1e-7)/6.28318531-.05+.11981*uv.y;
        pole=smoothstep(0,.125,min(uv.y,1-uv.y));
    }
    uv.x=frac(uv.x);
    return shieldTex(uv,color)*pole;
}
float4 shield(float2 screen,float sceneZ,float4 color,float type){
    // Reconstruct the ray after clip fitting, including off-axis cameras.
    float2 ndc=screen*float2(2,-2)+float2(-1,1);
    float4 farPoint=mul(gInvViewProj,float4(ndc,.5,1));
    float3 eye=gCameraPos.xyz;
    if(gViewProj[3][3]==1){
        float4 nearPoint=mul(gInvViewProj,float4(ndc,0,1));
        eye=nearPoint.xyz/nearPoint.w;
    }
    float3 dir=normalize(farPoint.xyz/farPoint.w-eye);
    float3 delta=gSphere.xyz-eye;
    float along=dot(delta,dir);
    float3 offset=(dir*along-delta)/gSphere.w;
    float r2=dot(offset,offset);
    float r=sqrt(r2);
    bool halo=type>3.5 && type<4.5;
    if(along<=0 || r>(halo?1.29:1.0))discard;
    float chord=sqrt(saturate(1-r2));
    float3 front=offset-dir*chord;
    float soft=max(.055,gVfx.x);
    float nearFade=smoothstep(0,soft,sceneZ-viewDepth(gSphere.xyz+front*gSphere.w));
    float edge=1-smoothstep(.905,1,r);
    float2 xy=float2(dot(offset,gX.xyz),dot(offset,gY.xyz));
    if(halo){
        float glow=1-smoothstep(.90,1.29,r);
        return shieldTex(.5+.375*xy,color)*(nearFade*glow*.58);
    }
    if(type>4.5){
        float4 t=shieldTex(.5+.46*xy,color);
        return float4(0,0,0,t.a*edge*nearFade*.32);
    }
    if(type>2.5){
        // The supplied bubble highlights live inside the texture's border.
        // Register them to the outer arc instead of a second inner circle.
        return shieldTex(.5+.465*xy,color)*(edge*nearFade*.90);
    }
    float3 back=offset+dir*chord;
    float farFade=smoothstep(0,soft,sceneZ-viewDepth(gSphere.xyz+back*gSphere.w));
    float4 a=shell(front,color,type)*nearFade;
    float4 b=shell(back,color,type)*(farFade*.56);
    // Keep the center transparent. Glancing rays pick up more light before
    // the last few percent of coverage fade into the surrounding glow.
    float grazing=.24+.70*smoothstep(.38,.96,r);
    return (a+b*(1-a.a))*(grazing*edge);
}
float4 PSMain(VSOut i) : SV_TARGET {
    float2 screen=i.pos.xy*gViewport.zw;
    float sd=gDepth.SampleLevel(gDepthSampler,screen,0).r;
    float n=gParams.x,f=gParams.y;
    float sceneZ=gViewProj[3][3]==1?sd*8:n*f/max(f-sd*(f-n),1e-4);
    float type=gX.w;
    if(gSphere.w>0)return shield(screen,sceneZ,i.c,type);
    if(sceneZ<=i.viewZ-.0002)discard;
    float fade=gVfx.x>0?saturate((sceneZ-i.viewZ)/gVfx.x):1;
    float4 c=material(i.uv,i.muv,i.c);
    if(gY.w>.5){
        // Smooth only the outer shoulder of a collar flare. Filter its
        // original premultiplied texels at a constant fraction of the
        // sprite, preserving the hot center and its animated tint.
        float r=length(i.quad*2-1);
        float edge=smoothstep(.22,.70,r);
        float2 d=float2(.024,0)*edge;
        float4 sum=c*4;
        sum+=material(i.uv+d,i.muv,i.c)+material(i.uv-d,i.muv,i.c);
        sum+=material(i.uv+d.yx,i.muv,i.c)+material(i.uv-d.yx,i.muv,i.c);
        c=sum*.125;
        fade*=1-smoothstep(.22,.94,r);
    }
    if(type>8.5){
        // Look down the beam in the front-facing cast. Sample the center
        // strip around a disk, with continuous coverage through the axis.
        float2 v=2*i.quad-1;
        float r=length(v);
        if(r>=1)discard;
        float profile=exp2(-3*r*r)*(1-smoothstep(.62,1,r));
        if(type>9.5)return float4(0,0,0,c.a*fade*profile);
        float2 uv=float2(.5+.46*r,i.uv.y-i.quad.y+r);
        float4 core=material(uv,float2(.5,.5),i.c);
        return lerp(core,c,smoothstep(.16,.90,r)*.42)*(profile*fade);
    }
    if(type>7.5){
        // END_Ground uses a Z_distort tile at the aim point.
        float weight=1-smoothstep(.55,1,length(2*i.quad-1));
        return float4(0,0,0,c.a*weight*fade);
    }
    if(type>5.5){
        // Separate geometric coordinates from scrolling/tiling material UVs.
        float crossBeam=abs(2*i.quad.x-1);
        float ends=smoothstep(0,.075,i.quad.y)*(1-smoothstep(.85,1,i.quad.y));
        if(type>6.5){
            // Heat masks displace scene samples. Never draw the white
            // fallback mask as a color layer, even late in recovery.
            float heat=pow(saturate(1-crossBeam*crossBeam),3);
            return float4(0,0,0,c.a*heat*ends*fade);
        }
        // A repeating electricity texture can have several peaks across
        // the strip. Fade side lobes continuously into the shaft's glow.
        // Round the tip progressively so wide glow layers do not end
        // on a common vertical edge when projected into the portrait.
        float falloff=4.8+5*smoothstep(.72,1,i.quad.y);
        fade*=ends*exp2(-falloff*crossBeam*crossBeam)*(1-smoothstep(.50,1,crossBeam));
    }
    return c*fade;
}
)HLSL"
