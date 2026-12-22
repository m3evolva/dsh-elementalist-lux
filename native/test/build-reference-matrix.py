#!/usr/bin/env python3
"""Build the modelviewer fixed-time reference vs native runtime comparison matrix.
Reads native/evidence/reference-modelviewer/*.meta.json + *.wasm.json, renders matching native frames,
writes side-by-side contact sheets and matrix.json. All writes stay in the 1.2.2 workspace.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json, subprocess, sys
ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / 'native/evidence/reference-modelviewer'
OUT = ROOT / 'native/evidence/reference-matrix'
FR = OUT / 'frames'; SH = OUT / 'sheets'; FR.mkdir(parents=True, exist_ok=True); SH.mkdir(parents=True, exist_ok=True)
EXE = ROOT / 'native/build/lux-native-runtime.exe'
# modelviewer clip -> native runtime action selector
CLIP_MAP = {'transform_Start_Water':'Transform_Start_Water','transform_Start_Magma':'Transform_Start_Magma'}
rows=[]
for meta_path in sorted(REF.glob('*.meta.json')):
    meta=json.loads(meta_path.read_text(encoding='utf-8'))
    if meta.get('error') or not meta.get('canvasSaved'): continue
    scene=meta['scene']; t=float(meta['actualTime'] if meta.get('actualTime') is not None else meta['targetTime'])
    meta_name=meta.get('name') or meta_path.name[:-len('.meta.json')]
    meta['name']=meta_name
    ref_png=meta_path.with_name(meta_name+'.png')
    wasm_path=meta_path.with_name(meta_name+'.wasm.json')
    wasm=json.loads(wasm_path.read_text(encoding='utf-8')) if wasm_path.exists() else {}
    native_clip=CLIP_MAP.get(meta['clip'],meta['clip'])
    safe=meta['name'].replace('@','_').replace('.','p')
    native_json=FR/(safe+'.json'); native_ppm=FR/(safe+'.ppm'); native_png=FR/(safe+'.png')
    args=[str(EXE),'--capture','--form',meta.get('form','Light'),'--clip',native_clip,'--time',str(t),
          '--vfx','mounted','--client-events','1','--stateful','1','--width','512','--height','512','--dxr','0',
          '--out',str(native_ppm),'--json',str(native_json)]
    if not native_png.exists() or not native_json.exists():
        p=subprocess.run(args,cwd=str(ROOT),capture_output=True,text=True,timeout=120)
        if p.returncode!=0:
            rows.append({'name':meta['name'],'scene':scene,'targetTime':meta['targetTime'],'actualTime':t,'nativeError':p.stderr[-1000:],'args':args}); continue
        Image.open(native_ppm).convert('RGB').save(native_png)
    nat=json.loads(native_json.read_text(encoding='utf-8'))
    # WASM summary
    syss=wasm.get('systems',[]) if isinstance(wasm,dict) else []
    slot_on=sum(sum(1 for x in s.get('slotOn',[]) if x) for s in syss)
    slot_counts=sum(s.get('slots',0) for s in syss)
    pal_floats=sum((p or {}).get('floatCount',0) for s in syss for p in s.get('slotPalettes',[]))
    drives=sum(len(d or []) for s in syss for d in s.get('slotDrives',[]))
    fam_counts={}
    for s in syss: fam_counts[s.get('fam')]=fam_counts.get(s.get('fam'),0)+1
    st=nat.get('stats',{})
    row={'name':meta['name'],'scene':scene,'clip':meta['clip'],'nativeClip':native_clip,'targetTime':meta['targetTime'],'actualTime':t,
         'reference':{'image':str(ref_png.relative_to(ROOT)).replace('\\','/'),'width':meta.get('dims',{}).get('w'),'height':meta.get('dims',{}).get('h'),
                      'activeGen':wasm.get('activeGen'),'wasmSystemCount':wasm.get('count'),'activeSystems':wasm.get('activeSystemCount'),
                      'activeFamilies':fam_counts,'slotCountSum':slot_counts,'slotOnSum':slot_on,'cardSum':sum(s.get('cards',0) for s in syss),
                      'indexCountSum':sum(s.get('indexCount',0) for s in syss),'paletteFloatSum':pal_floats,'driveFloatSum':drives,
                      'systems':[{k:s.get(k) for k in ['key','fam','visible','overDepth','cards','indexCount','streamLens','partCount','slots','slotOn']} for s in syss]},
         'native':{'image':str(native_png.relative_to(ROOT)).replace('\\','/'),'width':nat.get('width'),'height':nat.get('height'),'stats':st,
                   'capture':{k:nat.get('capture',{}).get(k) for k in ['litPixels','semiTransparent','opaquePixels']}},
         'args':args}
    rows.append(row)
    # contact sheet: reference on left, native on right, same 512px height, labels
    H=560; W=1024
    sheet=Image.new('RGB',(W,H),(18,18,22)); d=ImageDraw.Draw(sheet)
    try: font=ImageFont.truetype('C:/Windows/Fonts/consola.ttf',15); small=ImageFont.truetype('C:/Windows/Fonts/consola.ttf',13)
    except Exception: font=small=ImageFont.load_default()
    d.text((8,6),f'{meta["name"]}   reference: modelviewer.lol (paused at {t:.2f}s)   |   native D3D12 stateful slots',font=font,fill=(235,235,240))
    ri=Image.open(ref_png).convert('RGB'); ni=Image.open(native_png).convert('RGB')
    ri.thumbnail((512,H-60)); ni.thumbnail((512,H-60))
    # scale both to exactly H-64 height while preserving aspect
    h=H-64
    def fit(im):
        return im.resize((round(im.width*h/im.height),h),Image.LANCZOS)
    ri=fit(ri); ni=fit(ni)
    sheet.paste(ri,(0,40)); sheet.paste(ni,(W-ni.width,40))
    d.rectangle([W//2-1,40,W//2+1,H],fill=(60,60,70))
    d.text((8,H-20),f'WASM active={wasm.get("activeSystemCount","?")}  slotsOn={slot_on}  index={row["reference"]["indexCountSum"]}   native live={st.get("slotVfxLiveParticles","?")}  slots={st.get("slotVfxSlots","?")}  draws={st.get("vfxDraws","?")}',font=small,fill=(180,200,215))
    sheet.save(SH/(safe+'.png'))
matrix={'schema':1,'generator':'native/test/build-reference-matrix.py','note':'Screenshots differ in camera/aspect/background and site watermark; the matrix is for visual reference, not pixel identity. Native has 512-square fixed camera; reference modelviewer default 3D viewer framing. WASM stats were read through read-only instrumentation of the public engine exports; native stats from the stateful slot runtime.','rows':rows}
(OUT/'matrix.json').write_text(json.dumps(matrix,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
# markdown summary
lines=['# Modelviewer ↔ native fixed-time VFX reference matrix','',matrix['note'],'','| Scene | Actual ref time | WASM active systems | WASM cards/index | Native live particles | Native VFX draws | Native material draws | Sheet |','|---|---:|---:|---|---:|---:|---:|---|']
for r in rows:
    if 'nativeError' in r: lines.append(f"| {r['name']} | {r['actualTime']} | — | — | — | — | — | ERROR |"); continue
    rr=r['reference']; nn=r['native']['stats']; sheet=SH/(r['name'].replace('@','_').replace('.','p')+'.png')
    lines.append(f"| {r['scene']} | {r['actualTime']:.2f}s | {rr['activeSystems']} | {rr['cardSum']}/{rr['indexCountSum']} | {nn.get('slotVfxLiveParticles','—')} | {nn.get('vfxDraws','—')} | {nn.get('materialOverrideDraws','—')} | [{sheet.name}](sheets/{sheet.name}) |")
(OUT/'README.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
print('rows',len(rows),'errors',sum(1 for r in rows if 'nativeError' in r),'matrix',OUT/'matrix.json')
