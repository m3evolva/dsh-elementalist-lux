#!/usr/bin/env python3
"""R35 PBR material enrichment. Read-only on original assets: mesh/skeleton/animation binaries are never written.
Generates per-form enhanced BaseColor and a packed tangent detail normal / roughness / metallic texture.
The normals are baked from multi-scale luminance curvature of the original painted character texture; this is
texture-detail baking, not a claim of recovering a lost high-poly mesh or an artist-authored normal source.
"""
from pathlib import Path
import hashlib, json, math
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
ROOT=Path(__file__).resolve().parents[1];ASSETS=ROOT/'native/assets/runtime';OUT=ROOT/'native/evidence/production/r35-pbr';OUT.mkdir(parents=True,exist_ok=True)
FORMS=['Light','Water','Fire','Air','Nature','Ice','Magma','Mystic','Dark','Storm'];SIZE=1024

def smooth(x,a,b):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def sha(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  for b in iter(lambda:f.read(1<<20),b''):h.update(b)
 return h.hexdigest()
report={'kind':'elementalist-lux-r35-pbr-material-bake','schema':1,'preservedGeometry':'No mesh/skeleton/animation/model-pack files are written. Only new auxiliary albedo/PBR RGBA files are added.','sourceResolution':'original per-form character atlas','targetResolution':[SIZE,SIZE],'normalBake':'multi-scale luminance detail gradients of Lanczos-upscaled original painted atlas, strength4.2; tangent x=+U, y=+V, z reconstructed from RG stored XY','pbrPack':'RGBA8 UNORM: R,G tangent normal XY [0,1], B roughness, A metallic','forms':{}}
for form in FORMS:
 lower=form.lower();src=ASSETS/f'lux-{lower}-texture.rgba';orig=src.read_bytes();im=Image.frombytes('RGBA',(256 if form=='Light' else 512,)*2,orig);up=im.resize((SIZE,SIZE),Image.Resampling.LANCZOS)
 raw=np.asarray(up,dtype=np.float32)/255.;rgb=raw[:,:,:3];alpha=raw[:,:,3]
 # Edge/detail-aware enhancement only; alpha is untouched (no halo changes).
 low=gaussian_filter(rgb,sigma=(0.9,0.9,0));fine=rgb-low
 enh=np.clip(rgb+fine*.48,0,1)
 # very small chroma lift to recover pastel differentiation softened by original compression
 luma=enh@np.array([.2126,.7152,.0722],np.float32);enh=np.clip(luma[:,:,None]+(enh-luma[:,:,None])*1.035,0,1)
 alb=np.concatenate([np.round(enh*255).astype(np.uint8),np.round(alpha*255).astype(np.uint8)[:,:,None]],axis=2);(ASSETS/f'lux-{lower}-albedo.rgba').write_bytes(alb.tobytes())
 # Material segmentation from original painted colors. Conservative: warm metal only is conductor;
 # cloth/skin remain dielectric. Gems get lower roughness, deep leather slightly rougher.
 mx=rgb.max(axis=2);mn=rgb.min(axis=2);d=mx-mn;sat=d/np.maximum(mx,1e-4);val=mx;r,g,b=rgb[:,:,0],rgb[:,:,1],rgb[:,:,2]
 hh=np.zeros_like(mx);mask=d>1e-4
 hr=np.where(mask,(mx==r),False);hg=np.where(mask&~hr,(mx==g),False);hb=mask&~hr&~hg
 hh=np.where(hr,((g-b)/np.maximum(d,1e-4))%6,np.where(hg,(b-r)/np.maximum(d,1e-4)+2,(r-g)/np.maximum(d,1e-4)+4))*60
 gold=smooth(hh,27,36)*(1-smooth(hh,57,68))*smooth(sat,.20,.38)*smooth(val,.24,.42)*smooth((r-g),.025,.10)*smooth((g-b),.015,.08)
 jewel=smooth(sat,.34,.55)*smooth(val,.32,.54)*np.maximum(smooth(hh,160,185)*(1-smooth(hh,250,275)),smooth(hh,330,350)*(1-smooth(hh,359.9,360))*0)
 metallic=np.clip(gold*.86,0,1)
 # Micro-roughness from local color curvature/highlights, clamped to stay physically plausible.
 detail_energy=np.abs(fine).mean(axis=2);speck=smooth(detail_energy,.025,.11)
 rough=np.clip(.61-gold*.36-jewel*.25-speck*.07+((val<.24)*.09)+np.std(rgb-gaussian_filter(rgb,sigma=(2.5,2.5,0)),axis=2)*.08,.16,.86)
 rough=np.where(alpha<.09,.82,rough).astype(np.float32)
 # Normal baking: broad folds + fine painted relief. Do not use alpha silhouette edges as height.
 lum=rgb@np.array([.2126,.7152,.0722],np.float32);h0=gaussian_filter(lum,.55)-gaussian_filter(lum,2.4);h1=gaussian_filter(lum,1.4)-gaussian_filter(lum,5.2)
 height=(h0*.68+h1*.32)*(alpha>.2)
 gy,gx=np.gradient(height);strength=6.0*(SIZE/512.)
 nx=-gx*strength;ny=-gy*strength;nz=np.ones_like(nx);inv=1/np.sqrt(nx*nx+ny*ny+nz*nz);nx*=inv;ny*=inv;nz*=inv
 pbr=np.stack([np.round((nx*.5+.5)*255),np.round((ny*.5+.5)*255),np.round(rough*255),np.round(metallic*255)],axis=2).clip(0,255).astype(np.uint8);(ASSETS/f'lux-{lower}-pbr.rgba').write_bytes(pbr.tobytes())
 report['forms'][form]={'sourceAtlas':str(src.relative_to(ROOT)).replace('\\','/'),'sourceSha256':hashlib.sha256(orig).hexdigest(),'albedoFile':f'native/assets/runtime/lux-{lower}-albedo.rgba','albedoBytes':alb.nbytes,'albedoSha256':hashlib.sha256(alb.tobytes()).hexdigest(),'pbrFile':f'native/assets/runtime/lux-{lower}-pbr.rgba','pbrBytes':pbr.nbytes,'pbrSha256':hashlib.sha256(pbr.tobytes()).hexdigest(),'normalStdXY':[round(float(nx.std()),5),round(float(ny.std()),5)],'normalMinZ':round(float(nz.min()),4),'roughnessRange':[round(float(rough.min()),3),round(float(rough.max()),3)],'roughnessMean':round(float(rough.mean()),4),'metallicFraction':round(float((metallic>.05).mean()),4),'enhancementRms':round(float(np.sqrt(np.mean((enh-rgb)**2))),5)}
 print(form,report['forms'][form]['normalStdXY'],report['forms'][form]['roughnessRange'],report['forms'][form]['metallicFraction'])
(OUT/'material-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
