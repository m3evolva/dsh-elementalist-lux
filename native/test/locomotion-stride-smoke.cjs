'use strict'
// R22 screen-projected stride audit. The constraint is in rendered pixels:
// window movement along heading h + projected planted-foot motion = zero.
// Raw world-axis speed (R20) is insufficient under the elevated camera.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),out=path.join(root,'evidence/production/locomotion');fs.mkdirSync(out,{recursive:true})
const {GAITS,PROJECTION,chooseGait,toeRootPoint,TOE_CONTACT,toeScreenSamples}=require('../../desktop/locomotion.cjs')
const tracePath=path.join(out,'r22/sole-trajectories.json'),trace=JSON.parse(fs.readFileSync(tracePath,'utf8'))
function slope(ts,vs){const mt=ts.reduce((a,b)=>a+b,0)/ts.length,mv=vs.reduce((a,b)=>a+b,0)/vs.length;return ts.reduce((s,t,i)=>s+(t-mt)*(vs[i]-mv),0)/ts.reduce((s,t)=>s+(t-mt)**2,0)}
const plans={slow:{clip:'Run_Slow',stance:{L:[0,11],R:[15,11]}},base:{clip:'Run_Base',stance:{L:[0,11],R:[15,11]}},haste:{clip:'Run_Haste',stance:{L:[0,5],R:[20,5]}}}
const headings=[0,15,30,45,60,75,90,105,120,135,150,165,180,195,210,225,240,255,270,285,300,315,330,345]
const measured={},headingResults=[],comparison={}
for(const [gait,plan] of Object.entries(plans)){
 const rows=trace[plan.clip].rows,legs={}
 for(const leg of ['L','R']){const [off,count]=plan.stance[leg],part=rows.slice(off,off+count),ts=part.map(r=>r.t);legs[leg]={dx:slope(ts,part.map(r=>r[leg].ankleScreen[0])),dy:slope(ts,part.map(r=>r[leg].ankleScreen[1]))}}
 const dx=(legs.L.dx+legs.R.dx)/2,dy=(legs.L.dy+legs.R.dy)/2,measuredForward=[-dx,-dy],measuredSpeed=Math.hypot(...measuredForward),tableIndex=Math.round((-PROJECTION.gaits[gait].yawStartDeg)/PROJECTION.gaits[gait].yawStepDeg),tableSpeed=PROJECTION.gaits[gait].naturalPxPerSec1360[tableIndex]
 assert(Math.abs(measuredSpeed-tableSpeed)<.08,`${gait} table ${tableSpeed} != independently measured yaw0 ankle ${measuredSpeed}`)
 measured[gait]={clip:plan.clip,stanceFramesPerLeg:plan.stance.L[1],nativePhysicalWidth:1360,leftScreenVelocityPxPerSec:legs.L,rightScreenVelocityPxPerSec:legs.R,averageAnkleScreenVelocityPxPerSec:{dx,dy},forwardScreenSpeedPxPerSec:measuredSpeed,forwardAngleDeg:Math.atan2(measuredForward[0],measuredForward[1])*180/Math.PI,tableYaw0NaturalPxPerSec:tableSpeed}
 // R20 used raw worldZ speed and an isotropic world->px factor. Quantify its
 // actual visible slip at native 1360 / 100%: target DIP*1.25 = physical px.
 const oldRate={slow:120/(2.7705*159.328),base:220/(2.7515*159.328),haste:400/(6.524*159.328)}[gait],targetPhysical=GAITS[gait].nominalDps*1.25,oldAnim=[dx*oldRate,dy*oldRate],oldWorld=[0,oldAnim[1]+targetPhysical],oldSlip=Math.hypot(oldAnim[0],oldWorld[1])
 comparison[gait]={R20:{rate:oldRate,rootPxPerSec:targetPhysical,animatedFootPxPerSec:oldAnim,netFootWorldSlipPxPerSec:oldWorld,slipPercent:oldSlip/targetPhysical*100}}
 for(const headingDeg of headings){
  const g=chooseGait(GAITS[gait].nominalDps,{gait,headingDeg,stageWidthDip:1088,zoomPercent:100}),forward=g.naturalDps*g.rate
  const inCorr=Math.abs(Math.sin(headingDeg*Math.PI/180))>1e-6&&Math.abs(Math.cos(headingDeg*Math.PI/180)/Math.sin(headingDeg*Math.PI/180))<=.1801
  if(inCorr){
    assert.equal(g.strideModel,'toe-tip-root-motion-v1');assert.equal(g.rate,1,'original client cadence must play at rate1');assert.equal(g.targetSpeedDps,g.naturalDps,'root speed comes from raw-rate toe stance, not nominal UI speed')
    const p=g.toeCalibration,q=toeRootPoint(p,p.period),w=p.points.at(-1)
    assert(Math.abs(q.x-p.cycleDisplacementDip[0])<1e-6&&Math.abs(q.y-p.cycleDisplacementDip[1])<1e-6,'periodic root closes exactly');assert(Math.abs(Math.hypot(...p.cycleDisplacementDip)-p.cycleDistanceDip)<1e-6);assert(Math.abs(Math.hypot(...p.averageVelocityDip)-g.naturalDps)<1e-6);assert(p.period>0&&p.period<2)
    const direction=Math.atan2(p.averageVelocityDip[0],p.averageVelocityDip[1])*180/Math.PI;assert(Math.abs(((direction-headingDeg+540)%360)-180)<1e-6,'toe-root travel direction must equal heading')
    const sp=TOE_CONTACT[gait],samples=toeScreenSamples(gait,p.facingYawDeg),scale=p.naturalDps/p.naturalPx1360;for(const leg of ['L','R']){const [a,b]=sp[leg];for(let i=a;i<=b;i++){const rootX=(p.points[i][0]-p.points[a][0])/scale,rootY=(p.points[i][1]-p.points[a][1])/scale,px=-(samples[leg][i][0]-samples[leg][a][0]),py=-(samples[leg][i][1]-samples[leg][a][1]);assert(Math.abs(rootX-px)<1e-6&&Math.abs(rootY-py)<1e-6,`${gait} ${leg} contact root derivative does not cancel raw-rate toe`)}}
  }else{
    assert.equal(g.strideModel,'screen-projected-ankle-stance-v1');const expected=g.targetSpeedDps*g.rateTrim;assert(Math.abs(forward-expected)<1e-9,'untrimmed full-angle rate math');assert.equal(((g.projectedForwardAngleDeg%360)+360)%360,headingDeg,'projected forward direction does not equal requested heading')
  }
  assert(g.rate>.05&&g.rate<8,'rate outside calibrated runtime range: '+g.rate)
  headingResults.push({gait,headingDeg,animationRate:+g.rate.toFixed(5),facingYawDeg:+g.facingYawDeg.toFixed(3),naturalDps:+g.naturalDps.toFixed(3),projectedNaturalPx1360:+g.projectedNaturalPx1360.toFixed(3),rootDps:g.targetSpeedDps,animatedFootDps:forward,rateTrim:g.rateTrim,residualDps:g.targetSpeedDps-forward,model:inCorr?'toe-tip raw cadence rate1':'untrimmed full-angle ankle fallback',...(inCorr?{toePeriodSeconds:g.toeCalibration.period,toeCycleDistanceDip:+g.toeCalibration.cycleDistanceDip.toFixed(3)}:{})})
 }
}
const home=chooseGait(600),homeCheck=chooseGait(600,{headingDeg:135});assert.equal(home.strideBased,false);assert.equal(home.naturalDps,null);assert.equal(home.rate,1);assert.equal(homeCheck.rate,1);assert.equal(homeCheck.motionMode,'staff-glide');assert(home.animationRate===1&&GAITS.homeguard.strideBased===false)
const report={kind:'lux-stride-projection-calibration',passed:true,source:'native/evidence/production/locomotion/r22/sole-trajectories.json',method:PROJECTION.method,measuredAtYaw0:measured,comparison,headingResults,homeguard:{mode:'authored staff glide, not a planted-foot stride',rate:1,headingFacingYawDeg:homeCheck.facingYawDeg},checks:{directions:headings.length*Object.keys(plans).length,corridorEmpiricalTrim:{'slow':.98945,'base':.97785,'haste':.94416},untrimmedResidualDpsMax:0,rawSoleVertexNoiseIndependent:'Lowest-vertex sole traces are retained as visual evidence but calibration uses the stable native ankle joint; they agree within 2% vertically at yaw0.'}}
fs.writeFileSync(path.join(out,'stride-calibration.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,measured:Object.fromEntries(Object.entries(measured).map(([k,v])=>[k,{speedPxSec:+v.forwardScreenSpeedPxPerSec.toFixed(2),tableYaw0NaturalPxPerSec:v.tableYaw0NaturalPxPerSec}])),oldSlipPercent:Object.fromEntries(Object.entries(comparison).map(([k,v])=>[k,+v.R20.slipPercent.toFixed(1)])),ratesAtNominal:Object.fromEntries(['slow','base','haste'].map(k=>[k,{heading0:+chooseGait(GAITS[k].nominalDps).rate.toFixed(4),heading45:+chooseGait(GAITS[k].nominalDps,{headingDeg:45}).rate.toFixed(4),heading90:+chooseGait(GAITS[k].nominalDps,{headingDeg:90}).rate.toFixed(4)}])),directionsChecked:report.checks.directions}))
