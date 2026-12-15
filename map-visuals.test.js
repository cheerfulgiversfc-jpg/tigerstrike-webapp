const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const art=require('./shared-battlefield-renderer');
const waterTerrain=require('./water-terrain');
const game=fs.readFileSync('game.js','utf8'),coop=fs.readFileSync('squad-coop.js','utf8');
function canvas(styles=false,cssWidth=0){
  const calls=[];const ctx=new Proxy({}, {get:(_,key)=>key==='canvas'?{clientWidth:cssWidth}:/create.*Gradient/.test(key)?(...args)=>{calls.push([key,...args]);return {addColorStop:(...values)=>calls.push(['colorStop',...values])};}:(...args)=>calls.push([key,...args]),set:(_,key,value)=>{if(styles)calls.push([key,value]);return true;}});
  return {ctx,calls};
}
function solo(ctx,renderer=art){const scope={ctx,TigerWaterTerrain:waterTerrain,TigerStrikeBattlefieldRenderer:renderer};vm.runInNewContext(game.slice(game.indexOf('function drawSharedStoryTree('),game.indexOf('function drawMissionMapTruthOverlay(')),scope);return scope;}
test('ground texture is deterministic, world anchored and input-only',()=>{
  const view=Object.freeze({x:250,y:340,w:900,h:700}),options=Object.freeze({family:'forest'}),a=canvas(),b=canvas();
  art.drawGroundTexture(a.ctx,view,options);art.drawGroundTexture(b.ctx,view,options);
  assert.deepEqual(a.calls,b.calls);assert(a.calls.some(c=>c[0]==='quadraticCurveTo'));assert(a.calls.some(c=>c[0]==='createRadialGradient'));assert(a.calls.length<8000);
  const light=canvas();art.drawGroundTexture(light.ctx,view,{heavy:true});assert(light.calls.length<a.calls.length);
  const panned=canvas();art.drawGroundTexture(panned.ctx,{...view,x:view.x+17},options);
  const tufts=draw=>draw.calls.filter(c=>c[0]==='quadraticCurveTo'&&c[3]>view.x+50&&c[3]<view.x+view.w-50);
  assert.deepEqual(tufts(a),tufts(panned));
});
test('shared scenery has finite geometry, isolated canvas state and lighter phone foliage',()=>{
  for(const draw of [c=>art.drawMapTree(c,160,200,1),c=>art.drawMapHouse(c,100,150,150,94,{roof:'#945a3c'}),c=>art.drawMapWater(c,{x:200,y:300,rx:160,ry:80,rot:.45}),c=>art.drawMapLighting(c,{x:100,y:200,w:900,h:700})]){
    const {ctx,calls}=canvas();draw(ctx);
    for(const [, ...args] of calls)for(const arg of args)if(typeof arg==='number')assert(Number.isFinite(arg));
    assert.equal(calls.filter(c=>c[0]==='save').length,calls.filter(c=>c[0]==='restore').length);
  }
  const full=canvas(),phone=canvas();art.drawMapTree(full.ctx,0,0,1);art.drawMapTree(phone.ctx,0,0,1,{heavy:true});
  assert(phone.calls.length<full.calls.length);assert(full.calls.some(c=>c[0]==='createRadialGradient'));
});
test('water rendering clips animation to a natural shoreline, not an oval stamp',()=>{
  const zone=Object.freeze({x:400,y:500,rx:185,ry:82,rot:.75}),view=Object.freeze({x:0,y:0,w:900,h:700}),c=canvas();
  art.drawMapWater(c.ctx,zone,{view});
  const first=waterTerrain.outline(zone)[0];assert(c.calls.some(row=>row[0]==='moveTo'&&row[1]===first[0]&&row[2]===first[1]));
  assert(!c.calls.some(row=>row[0]==='ellipse'&&row[3]===185&&row[4]===82));
  assert(c.calls.some(row=>row[0]==='clip'),'reflections must be clipped to actual water');
});
test('Solo draws one continuous river and its matching bridge decks',()=>{
  const calls=[],spy={...art,drawMapWater:(_c,z)=>calls.push(z),drawWaterBridges:(_c,z)=>assert.equal(z.length,1)};
  solo(canvas().ctx,spy).drawSharedStoryDistrictFoundation(2400,2200,false,{x:0,y:1500,w:2400,h:700});
  assert.equal(calls.length,1);assert.equal(calls[0].kind,'river');assert.equal(calls[0].bridges.length,2);
});
test('large Solo worlds draw only visible district scenery and avoid decorative trees in water',()=>{
  const view={x:400,y:500,w:900,h:700},small=canvas(),large=canvas();
  solo(small.ctx).drawSharedStoryDistrictFoundation(2400,2200,false,view);
  solo(large.ctx).drawSharedStoryDistrictFoundation(24000,22000,false,view);
  assert.equal(large.calls.length,small.calls.length,'world size must not multiply per-frame scenery work');
  const trees=[],spy={...art,drawMapTree:(_ctx,x,y)=>trees.push({x,y})};
  solo(canvas().ctx,spy).drawSharedStoryDistrictFoundation(2400,2200,false,{x:0,y:0,w:1200,h:1100});
  const water=waterTerrain.river(2400,2200,waterTerrain.crossings(2400,'district'));
  assert(trees.length>0);assert(trees.every(p=>!waterTerrain.overlaps(water,{x:p.x-35,y:p.y-45,w:70,h:75},8)));
});
test('Solo and Co-op call shared map art while keeping exact water geometry',()=>{
  for(const helper of ['drawMapTree','drawMapHouse','drawGroundTexture','drawMapWater']){
    assert(game.includes(`BattlefieldRenderer.${helper}`));assert(coop.includes(`BattlefieldRenderer.${helper}`));
  }
  const cut=(a,b)=>game.slice(game.indexOf(a),game.indexOf(b));
  const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
  assert(cut('function buildMapWaterZones(','function waterZoneRadii(').includes("water.river(w,h,water.crossings(w,'district'))"));
  // V12.10 intentionally repairs collider invalidation and boundary checks;
  // clear-gameplay.test.js verifies both renderer transitions at runtime.
  assert(game.includes("sharedPremiumDistrict ? 'district' : 'detailed'"));
});
test('all Co-op map families retain their roads while using the richer shared assets',()=>{
  for(const family of ['forest','suburbs','downtown','industrial']){
    const view=Object.freeze({x:0,y:0,w:900,h:700}),input=Object.freeze({family,worldW:2400,worldH:2200,view}),c=canvas();
    assert.equal(art.drawStoryMapFoundation(c.ctx,input).family,family);
    assert(c.calls.some(row=>row[0]==='setLineDash'),'road markings must remain');
    assert(c.calls.length<18000);
  }
});
test('decorative Co-op trees and homes respect actual water keepouts without touching water data',()=>{
  const zone=Object.freeze({x:1200,y:1100,rx:10000,ry:10000}),waterZones=Object.freeze([zone]),c=canvas();
  art.drawStoryMapFoundation(c.ctx,{family:'suburbs',worldW:2400,worldH:2200,view:{x:0,y:0,w:2400,h:2200},waterZones});
  assert(!c.calls.some(row=>row[0]==='colorStop'&&['#eddfba','#66a953'].includes(row[2])),'no decorative house or canopy should be planted in a water zone');
  assert.equal(zone.rx,10000);assert.equal(waterZones.length,1);
});

test('river shallows follow the existing swim-depth boundary across a camera pan',()=>{
  const zone=Object.freeze({kind:'river',x:1000,y:850,rx:1000,ry:90,wavelength:1700,bridges:Object.freeze([])});
  for(const x of [250,283]){
    const {ctx,calls}=canvas();
    art.drawMapWater(ctx,zone,{view:{x,y:650,w:850,h:380},now:1000});
    const shelfSamples=calls.filter(([op,px,py])=>op==='lineTo'&&px>x&&px<x+850&&Math.abs(waterTerrain.depth(zone,px,py)-.18)<1e-8);
    assert(shelfSamples.length>20,'both banks must show a shallow shelf at the swimming threshold');
  }
});

test('bridge shadow clips to the water and paints before the unchanged crossing deck',()=>{
  const river=waterTerrain.river(2400,1600,[1200]),bridge=river.bridges[0],{ctx,calls}=canvas();
  art.drawWaterBridges(ctx,[river],{view:{x:800,y:950,w:900,h:650}});
  const clip=calls.findIndex(op=>op[0]==='clip');
  const cast=calls.findIndex(([op,x],index)=>index>clip&&op==='lineTo'&&x>bridge.x+bridge.w);
  const deck=calls.findIndex(([op,x,y,w,h])=>op==='fillRect'&&x===bridge.x&&y===bridge.y&&w===bridge.w&&h===bridge.h);
  assert(clip>=0&&clip<cast&&cast<deck);
  assert(!waterTerrain.swimming([river],1200,waterTerrain.banks(river,1200).center));
});

test('the helicopter shadow stays on the landing plane and softens as it climbs',()=>{
  const render=(y,angle)=>{const {ctx,calls}=canvas();art.drawVehicleShadow(ctx,{type:'helicopter',x:100,y,angle},{groundY:400});return calls.filter(op=>op[0]==='ellipse');};
  const parked=render(400,0),airborne=render(260,0);
  assert.deepEqual(airborne,render(260,Math.PI));
  assert(airborne[0][1]>parked[0][1]&&airborne[0][2]>parked[0][2],'projection follows the world sun');
  assert(airborne[0][3]>parked[0][3]&&airborne[0][4]>parked[0][4],'a flying aircraft has a more diffuse shadow');
  assert.equal(parked.length,3);assert.equal(airborne.length,2);
});

test('world daylight gradient stays put when the camera pans or resizes',()=>{
  const first=canvas(),next=canvas(),world={worldW:4800,worldH:2800};
  art.drawMapLighting(first.ctx,{x:5,y:15,w:900,h:700},world);
  art.drawMapLighting(next.ctx,{x:380,y:560,w:760,h:1120},world);
  assert.deepEqual(first.calls.find(op=>op[0]==='createLinearGradient'),next.calls.find(op=>op[0]==='createLinearGradient'));
});

test('the new porch steps respect objective clearance below the original wall',()=>{
  const x=120,y=180,w=150,h=94,baseY=y+h;
  const normal=canvas(),protectedView=canvas();
  art.drawMapHouse(normal.ctx,x,y,w,h,{weathered:true});
  assert(normal.calls.some(([op,left,top])=>op==='fillRect'&&left>x&&top>baseY));
  const objective=Object.freeze({x:x+w*.51,y:baseY+9,r:1,objective:true});
  art.drawMapHouse(protectedView.ctx,x,y,w,h,{weathered:true,clearZones:[objective]});
  assert.equal(protectedView.calls.length,0);
});

test('bridge supports appear only for real crossings and keep the depth geometry intact',()=>{
  const river=waterTerrain.river(2400,1600,[1200]),bridge=Object.freeze(river.bridges[0]);
  Object.freeze(river.bridges);Object.freeze(river);
  const before=JSON.stringify(river),open=canvas(),closed=canvas();
  const view={x:800,y:950,w:900,h:650};
  art.drawWaterBridges(open.ctx,[river],{view,heavy:true});
  assert.equal(open.calls.filter(([op,x])=>op==='ellipse'&&x>bridge.x+bridge.w).length,3);
  art.drawWaterBridges(closed.ctx,[{...river,bridges:[]}],{view});
  assert.equal(closed.calls.length,0);
  assert.equal(JSON.stringify(river),before);
});

test('footfalls distinguish dirt, pavement and visible rain puddles, with fewer particles in Battery Saver',()=>{
  const view={x:0,y:0,w:240,h:240};
  const effects=({surface,weather='clear',heavy=false,protectedArea=false,puddle=false})=>{
    const {ctx,calls}=canvas(true);
    art.beginTerrainReactions(ctx,{id:'test',view,heavy,now:1000});
    if(surface)art.drawTerrainPath(ctx,[[0,100],[230,100]],100,{surface});
    let x=110,y=68;
    art.drawRainPuddles(ctx,view,{weather,now:1000});
    if(puddle){
      const impact=calls.find(row=>row[0]==='ellipse');
      x=impact[1]-14;y=impact[2]-31; // In front of the first planted boot.
    }
    if(protectedArea)art.drawGroundTexture(ctx,view,{clearZones:[{x,y,r:44,objective:true}]});
    const from=calls.length;
    const soldier=Object.freeze({x,y,face:0});
    art.drawSoldier(ctx,soldier,{phase:0,blend:1,moveX:1,moveY:0});
    art.endTerrainReactions(ctx);
    return calls.slice(from).map(c=>c[1]).filter(s=>typeof s==='string');
  };
  const count=(values,color)=>values.filter(s=>s.startsWith(color)).length;
  const dust='rgba(189,159,115,',splash='rgba(201,235,234,';
  assert.equal(count(effects({surface:'dirt'}),dust),2);
  assert.equal(count(effects({surface:'dirt',heavy:true}),dust),1);
  assert.equal(count(effects({surface:'paved'}),dust),0);
  assert.equal(count(effects({surface:'dirt',protectedArea:true}),dust),0);
  assert.equal(count(effects({surface:'dirt',weather:'rain'}),dust),0);
  assert(count(effects({weather:'rain',puddle:true}),splash)>0);
});

test('grass blades bend at world positions, recover, and reset between missions',()=>{
  const view={x:0,y:0,w:240,h:240}, {ctx,calls}=canvas();
  const paint=(now,id='first')=>{
    art.beginTerrainReactions(ctx,{id,now,view});
    const start=calls.length;
    art.drawGroundTexture(ctx,view);
    return calls.slice(start).filter(([op])=>op==='quadraticCurveTo');
  };
  const baseline=paint(1);
  const [,, ,tipX,tipY]=baseline.find(c=>c[3]>55&&c[3]<160&&c[4]>70&&c[4]<160);
  art.drawSoldier(ctx,{x:tipX,y:tipY-23},{blend:1,moveX:1,moveY:0});
  art.endTerrainReactions(ctx);
  assert.notDeepEqual(paint(17),baseline);
  art.endTerrainReactions(ctx);
  assert.deepEqual(paint(500),baseline);
  art.drawTiger(ctx,{x:tipX,y:tipY-25,hp:40},{walking:true,blend:1,moveX:-1,moveY:0,now:500});
  art.endTerrainReactions(ctx);
  assert.notDeepEqual(paint(516),baseline);
  art.endTerrainReactions(ctx);
  assert.deepEqual(paint(532,'new mission'),baseline);
  art.endTerrainReactions(ctx);
});

test('a swimmer creates a speed-dependent wake clipped out of the banks and bridge deck',()=>{
  const river=waterTerrain.river(2400,1600,[1200]),x=1110,y=waterTerrain.banks(river,x).center;
  const wake=(blend,heavy=false)=>{
    const {ctx,calls}=canvas(true);
    art.beginTerrainReactions(ctx,{id:'river',waterZones:[river],heavy,now:900});
    art.drawSoldier(ctx,{x,y,face:Math.PI},{swimming:true,blend,moveX:1,moveY:0,now:900});
    art.endTerrainReactions(ctx);
    return calls.slice(0,calls.findIndex(([op,x,y,w,h])=>op==='rect'&&w===260&&h===140));
  };
  const still=wake(0),slow=wake(.35),fast=wake(1),battery=wake(1,true);
  const firstWave=log=>log.find(([op])=>op==='quadraticCurveTo');
  assert(!firstWave(still));
  assert.notDeepEqual(firstWave(slow),firstWave(fast));
  assert(fast.some(([op,rule])=>op==='clip'&&rule==='evenodd'));
  assert(fast.some(([op,value])=>op==='rotate'&&value===0),'wake follows velocity even when aiming backwards');
  assert(battery.length<fast.length);
});

test('real rescue boat passengers move from the dock to the deck and ride with the boat',()=>{
  const boat=Object.freeze({x:150,y:200,angle:0}),dock=Object.freeze({x:105,y:140});
  const person=Object.freeze({look:'doctor',injured:true,secured:true,skin:'#a07560'});
  const paint=(position,progress,options={})=>{
    const {ctx,calls}=canvas(true);
    art.drawRescueBoatScene(ctx,position,{now:1200,dock,passengers:[{person,progress}],...options});
    for(const [, ...args] of calls)for(const arg of args)if(typeof arg==='number')assert(Number.isFinite(arg));
    assert.equal(calls.filter(c=>c[0]==='save').length,calls.filter(c=>c[0]==='restore').length);
    const body=calls.filter(([op,x])=>op==='translate'&&x>0).at(-1);
    return {calls,body};
  };
  const waiting=paint(boat,0),aboard=paint(boat,1);
  assert(waiting.body[2]<aboard.body[2]-30,'passenger moves from the bank onto the deck');
  assert(aboard.calls.some(([op,value])=>op==='fillStyle'&&value===person.skin));
  const departed=paint({...boat,x:boat.x+80},1,{moving:true,wakeStrength:.8});
  assert.equal(departed.body[1]-aboard.body[1],80);
  assert(departed.calls.some(([op,value])=>op==='strokeStyle'&&String(value).startsWith('rgba(219,244,236,')));
  assert.equal(person.secured,true);
});

test('the boat deckhand helps only confirmed injured passengers and returns to the deck',()=>{
  const boat=Object.freeze({x:260,y:210,angle:.14}),dock=Object.freeze({x:172,y:135});
  const person=Object.freeze({secured:true,injured:true,look:'field',skin:'#b97e66'});
  const paint=(progress,options={},rider=person)=>{
    const {ctx,calls}=canvas(true);
    art.drawRescueBoatScene(ctx,boat,{now:1400,dock,deckhand:true,reducedMotion:true,
      passengers:[{person:rider,progress}],...options});
    const vest=calls.findIndex(([op,value])=>op==='fillStyle'&&value==='#eb9041');
    assert(vest>=0,'the crew wears recognizable flotation gear');
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    for(const [, ...args] of calls)for(const arg of args)if(typeof arg==='number')assert(Number.isFinite(arg));
    return calls.slice(0,vest).filter(([op])=>op==='translate').at(-3);
  };
  const standby=paint(0),assist=paint(.47);
  assert(assist[1]<standby[1]-16&&assist[2]<standby[2]-16,'the crew walks out toward the injured rider');
  assert.deepEqual(paint(.47,{boardingPaused:true}),standby);
  assert.deepEqual(paint(.47,{},Object.freeze({...person,secured:false})),standby);
  assert.deepEqual(paint(.47,{},Object.freeze({...person,injured:false})),standby);
  assert.deepEqual(paint(1),standby);
  assert.deepEqual(paint(1,{moving:true}),standby);
  assert(person.secured&&person.injured);
});

test('the evacuation truck stays on the rendered dry road and drives away from the nearest closed end',()=>{
  const {ctx}=canvas(),view={x:0,y:0,w:1000,h:700};
  const river={kind:'pond',x:650,y:330,rx:68,ry:50};
  art.beginTerrainReactions(ctx,{view,waterZones:[river]});
  art.drawTerrainPath(ctx,[[0,330],[1000,330]],90);
  const pickup=Object.freeze({x:500,y:370,angle:0});
  const lane=art.truckExitLane(ctx,pickup);
  assert.equal(lane.y,330);
  assert(lane.dx<0,'the route toward water is too short, so the truck uses the dry lane');
  assert.equal(pickup.y,370);
  for(let t=0;t<=1;t+=.05)assert(!waterTerrain.contains(river,lane.x+lane.dx*t,lane.y+lane.dy*t));
  art.endTerrainReactions(ctx);
});

test('helicopter and truck boarding show the real model, climb step and closed doors during departure',()=>{
  const rider=Object.freeze({look:'medic',skin:'#a07560',secured:true});
  for(const type of ['helicopter','truck']){
    const draw=(open,progress,moving,angle=0)=>{
      const {ctx,calls}=canvas(true);
      art.drawBoardingTransport(ctx,{type,x:240,y:200,angle},{now:1000,open,moving,passengers:[{person:rider,progress}]});
      assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
      for(const [, ...args] of calls)for(const arg of args)if(typeof arg==='number')assert(Number.isFinite(arg));
      return calls;
    };
    const climb=draw(1,.78,false),mirror=draw(1,.78,false,Math.PI),seated=draw(1,1,false),gone=draw(0,1,true);
    assert(climb.some(([op,x,y])=>op==='translate'&&x<240&&y>200));
    assert(mirror.some(([op,x,y])=>op==='translate'&&x>240&&y>200));
    assert(seated.some(([op,paint])=>op==='fillStyle'&&paint===rider.skin));
    assert(!gone.some(([op,paint])=>op==='fillStyle'&&paint===rider.skin));
  }
});

test('the truck attendant meets a confirmed injured passenger on either rear ramp and returns inside',()=>{
  const rider=Object.freeze({look:'field',skin:'#ad8063',injured:true,evac:true});
  const ramp=require('./vehicle-art').truckRamp(1);
  const frame=(progress,{person=rider,angle=0,open=1,moving=false}={})=>{
    const {ctx,calls}=canvas(true);
    art.drawBoardingTransport(ctx,{type:'truck',x:240,y:200,angle},{now:1000,open,moving,
      passengers:[Object.freeze({person,progress})]});
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    assert(calls.every(([, ...args])=>args.every(arg=>typeof arg!=='number'||Number.isFinite(arg))));
    return calls;
  };
  const uniform='#dce06e';
  const has=(calls,color)=>calls.some(([op,value])=>op==='fillStyle'&&value===color);
  const crewPosition=calls=>{
    const vest=calls.findIndex(([op,value])=>op==='fillStyle'&&value===uniform);
    return calls.slice(0,vest).filter(([op])=>op==='translate').at(-3).slice(1);
  };
  const help=frame(.48),left=crewPosition(help),right=crewPosition(frame(.48,{angle:Math.PI}));
  assert(left[0]<240+ramp.hingeX+4&&left[0]>240+ramp.tipX);
  assert.equal(left[0]+right[0],480,'the same attendant position mirrors with the vehicle');
  assert.equal(left[1],right[1]);
  assert(left[1]<200+ramp.tipY-10,'the attendant model is grounded by its feet on the ramp');
  const ready=crewPosition(frame(0));
  assert.deepEqual(crewPosition(frame(.48,{person:{...rider,injured:false}})),ready);
  assert.deepEqual(crewPosition(frame(.48,{person:{...rider,evac:false}})),ready);
  const seated=frame(1);
  assert.deepEqual(crewPosition(seated),ready);
  assert(has(seated,rider.skin),'the seated passenger is visible in the open cabin');
  assert(!has(frame(1,{open:0,moving:true}),uniform),'the crew is behind the closed ramp during travel');
});

test('the flight medic helps a confirmed patient reach the helicopter step and stays inside for takeoff',()=>{
  const rider=Object.freeze({look:'field',skin:'#93694f',injured:true,secured:true});
  const layout=require('./vehicle-art').boardingLayout('helicopter'),uniform='#ef835b';
  const frame=(progress,options={},person=rider,angle=0)=>{
    const {ctx,calls}=canvas(true);
    art.drawBoardingTransport(ctx,{type:'helicopter',x:240,y:200,angle},{now:1200,open:1,
      passengers:[Object.freeze({person,progress})],...options});
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    assert(calls.every(([, ...args])=>args.every(arg=>typeof arg!=='number'||Number.isFinite(arg))));
    return calls;
  };
  const has=(calls,color)=>calls.some(([op,value])=>op==='fillStyle'&&value===color);
  const bodyOrigin=(calls,color)=>{
    const first=calls.findIndex(([op,value])=>op==='fillStyle'&&value===color);
    return calls.slice(0,first).filter(([op])=>op==='translate').at(-3).slice(1);
  };
  const standby=bodyOrigin(frame(1),uniform);
  const help=frame(.48),left=bodyOrigin(help,uniform),right=bodyOrigin(frame(.48,{},rider,Math.PI),uniform);
  assert.equal(left[0]+right[0],480);
  assert.equal(left[1],right[1]);
  assert(left[0]<240&&left[0]>240+layout.landingX,'the medic approaches the patient at the step');
  const atStep=bodyOrigin(frame(.66),rider.skin);
  assert.equal(atStep[0],240+layout.stepX);
  const steppingScale=help.filter(([op])=>op==='scale').at(-1)[2];
  assert(steppingScale>.45);
  assert.deepEqual(bodyOrigin(frame(.48,{},Object.freeze({...rider,secured:false})),uniform),standby);
  assert.deepEqual(bodyOrigin(frame(.48,{open:.5}),uniform),standby);
  assert(has(frame(1),rider.skin),'seated patient remains visible until the door slides shut');
  assert(!has(frame(.6,{approaching:true}),uniform));
  const airborne=frame(1,{moving:true});
  assert(!has(airborne,uniform)&&!has(airborne,rider.skin));
});

test('a completed Shared Story convoy plays a skippable road departure with the actual rescue party',async()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const snapshot=crowdedSnapshot(),plan=require('./chapter-maps').forMission(35);
  const civilians=snapshot.civilians.slice(0,2);
  civilians[0].secured=true;civilians[0].injured=true;
  snapshot.storyMissionLevel=35;snapshot.status='complete';snapshot.tigers=[];
  snapshot.world=plan.world;snapshot.waterZones=plan.waterZones;snapshot.civilians=civilians;
  snapshot.mission={...snapshot.mission,level:35,extractionType:'vehicle'};
  snapshot.extraction={x:4050,y:1850,r:110};
  snapshot.extractionReadyIds=snapshot.players.map(p=>p.userId);
  const h=createHarness({snapshot});
  const renderer=h.ctx.TigerStrikeBattlefieldRenderer,original=renderer.drawBoardingTransport,frames=[];
  renderer.drawBoardingTransport=(ctx,vehicle,options)=>{frames.push({vehicle,options});return original(ctx,vehicle,options);};
  h.qa.drawExpeditionDeparture(.27);
  const boarding=frames.at(-1);
  assert.equal(boarding.vehicle.type,'truck');
  assert.equal(boarding.options.open,1);
  assert.equal(boarding.options.passengers.filter(row=>!row.soldier).length,1);
  assert(boarding.options.passengers[0].person.injured);
  assert(boarding.options.passengers[0].progress>.3&&boarding.options.passengers[0].progress<.8);
  assert.equal(boarding.options.passengers.filter(row=>row.soldier).length,2);
  await h.qa.dispatchCommand('expedition-skip');
  const exited=frames.at(-1);
  assert.equal(exited.options.open,0);
  assert.equal(exited.options.moving,true);
  assert.notEqual(exited.vehicle.x,boarding.vehicle.x);
  assert.equal(exited.vehicle.y,boarding.vehicle.y);
  assert.equal(h.stats().depth,0);
});

test('night rescue reflections stay on pavement and remain anchored as the camera pans',()=>{
  const road=Object.freeze({ax:0,ay:460,bx:1000,by:460,width:112,material:'paved'});
  const truck=Object.freeze({type:'truck',x:600,y:468,scale:1.12,angle:Math.PI,road});
  const scene=Object.freeze({truck});
  const view={x:0,y:30,w:700,h:510};
  const render=(camera)=>{
    const {ctx,calls}=canvas();
    art.drawNightRescueGround(ctx,camera,scene);
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    return calls;
  };
  const first=render(view),clip=first.findIndex(([op])=>op==='clip');
  assert(clip>0);
  assert.deepEqual(first.slice(clip-6,clip),[['beginPath'],['moveTo',0,404],['lineTo',1000,404],['lineTo',1000,516],['lineTo',0,516],['closePath']]);
  assert(first.slice(clip).some(([op])=>op==='createLinearGradient'),'the truck lights reflect inside the road clip');
  assert.deepEqual(first.slice(clip),render({...view,x:70,y:65}).slice(clip));
  assert(!render({x:0,y:0,w:145,h:120}).some(([op])=>op==='clip'||op==='createRadialGradient'));
});

test('the Night Fang pilot paints the road and shelter before actors and warnings, and excludes other operations',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const base=crowdedSnapshot(), world={width:4200,height:2360};
  const shelter={x:3453,y:1577,r:105},extraction={x:3658,y:1577,r:110};
  const [player,partner]=base.players;
  const [tiger]=base.tigers;
  const [civilian]=base.civilians;
  const snapshot={...base,launchType:'live-squad',storyMissionLevel:0,world,extraction,rescueHouse:shelter,waterZones:[],
    mission:{...base.mission,level:0,title:'Operation Night Fang',chapterName:'Night Fang District',nightVisibilityIntensity:0},
    players:[{...player,x:3483,y:1675},{...partner,x:3548,y:1715}],
    civilians:[{...civilian,x:3510,y:1610}],tigers:[{...tiger,x:3328,y:1669,attackWarnings:[{startedAt:99000}]}]};
  const harness=createHarness({snapshot}),renderer=harness.ctx.TigerStrikeBattlefieldRenderer,order=[];
  const {drawNightRescueGround,drawMapHouse,drawCivilian,drawTiger}=renderer;
  Object.assign(renderer,{
    drawNightRescueGround(ctx,view,scene){
      order.push('road');
      assert.equal(scene.truck.road.ay,world.height*.76);
      assert(Math.abs(scene.truck.y-scene.truck.road.ay)<scene.truck.road.width/2);
      assert(Math.hypot(scene.truck.x-extraction.x,scene.truck.y-extraction.y)>extraction.r);
      return drawNightRescueGround(ctx,view,scene);
    },
    drawMapHouse(ctx,x,y,w,h,options){if(options.lit)order.push('shelter');return drawMapHouse(ctx,x,y,w,h,options);},
    drawCivilian(...args){order.push('civilian');return drawCivilian(...args);},
    drawTiger(...args){order.push('tiger');return drawTiger(...args);},
  });
  harness.ctx.TigerEncounters={...harness.ctx.TigerEncounters,drawWarning(){order.push('warning');}};
  harness.qa.drawArena();
  assert.deepEqual(order,['road','shelter','civilian','tiger','warning']);
  assert.equal(harness.stats().depth,0);
  order.length=0;
  harness.seed({...snapshot,launchType:'village-siege',mission:{...snapshot.mission,title:'Village Siege'}});
  harness.qa.drawArena();
  assert.deepEqual(order,['civilian','tiger','warning']);
  assert.equal(harness.stats().depth,0);
});

test('all authored low-light missions use the shared scenery pass in Solo and Squad',async()=>{
  const maps=require('./chapter-maps');
  const server=require('./api/_lib/squad-session');
  const levels=[67,83,89,90,93,99,100];
  assert.deepEqual(Array.from({length:100},(_,i)=>i+1).filter(maps.nightIntensityForMission),levels);
  const soloState={window:{},TigerChapterMaps:maps,ARCADE_CAMPAIGN_OBJECTIVES:Array.from({length:17},(_,i)=>i===16?'Night mission':''),missionIndexForMode:()=>17};
  vm.runInNewContext(game.slice(game.indexOf('function soloNightIntensity('),game.indexOf('function drawMapSceneMobileFast(')),soloState);
  assert.equal(soloState.soloNightIntensity('Story',66,'day'),0);
  assert.equal(soloState.soloNightIntensity('Story',66,'night'),.55);
  assert.equal(soloState.soloNightIntensity('Arcade',0,'day'),.55);
  assert.equal(soloState.soloNightIntensity('Survival',0,'night'),.55);
  for(const level of levels){
    const definition=server.missionDefinition({launchType:'shared-story',storyMissionLevel:level});
    const host={id:902700+level,first_name:'Local lighting audit'};
    const session=await server.createSession(host,{launchType:'shared-story',storyMissionLevel:level});
    const snap=await server.buildSnapshot(session,host.id);
    const plan=maps.forMission(level),intensity=maps.nightIntensityForMission(level);
    assert.equal(snap.mission.nightVisibilityIntensity,intensity);
    assert.equal(soloState.soloNightIntensity('Story',level,'day'),intensity);
    const {width:w,height:h}=plan.world;
    const c=canvas(true);
    art.drawStoryMapFoundation(c.ctx,{level,worldW:w,worldH:h,view:{x:0,y:0,w,h},
      night:{intensity,focus:snap.extraction,anchor:snap.extraction},weather:'rain',
      clearZones:[{...snap.extraction,objective:true}],now:5000});
    assert(c.calls.some(([op,x,y])=>op==='createRadialGradient'&&x===snap.extraction.x&&y===snap.extraction.y),`night terrain for mission ${level}`);
    assert(c.calls.some(([op,color])=>op==='fillStyle'&&color==='#fff5cf'),`roadside truck lights for mission ${level}`);
    assert(c.calls.some(([op,_,color])=>op==='colorStop'&&color==='#fff5cb'),`warm shelter windows for mission ${level}`);
    assert.equal(definition.waterZones,plan.waterZones);
  }
  soloState.window.__TUTORIAL_MODE__=true;
  assert.equal(soloState.soloNightIntensity('Story',67,'night'),0);
});

test('night road placement keeps lamps away from the river, bridges and mission objectives',()=>{
  const world={width:1500,height:1000};
  const road=[[[0,500],[1500,500]],110,'paved'];
  const anchor=Object.freeze({x:580,y:510,r:100,objective:true});
  const pond=Object.freeze({kind:'pond',x:480,y:500,rx:145,ry:84});
  const place=(roads)=>art.nightRoadsideTruck(roads,{anchor,world,waterZones:[pond],clearZones:[anchor]});
  const truck=place([road]);
  assert(truck);
  const ahead=Math.cos(truck.angle);
  for(let d=-66;d<=300;d+=12)assert(!waterTerrain.contains(pond,truck.x+ahead*d,truck.y));
  assert(Math.abs(truck.x-anchor.x)>anchor.r+77);
  assert.equal(place([[[[0,0],[50,250]],45,'dirt']]),null);
});

test('phone-sized Squad night warnings use CSS-scaled labels and render after actors and beacons',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const snapshot=crowdedSnapshot(),plan=require('./chapter-maps').forMission(67);
  snapshot.storyMissionLevel=67;snapshot.mission.level=67;snapshot.mission.nightVisibilityIntensity=.78;
  snapshot.world=plan.world;snapshot.waterZones=plan.waterZones;snapshot.routeVersion=1;
  snapshot.tigers=snapshot.tigers.slice(0,1);snapshot.tigers[0].attackWarnings=[{startedAt:99000}];
  snapshot.civilians=snapshot.civilians.slice(0,1);
  const harness=createHarness({snapshot}),renderer=harness.ctx.TigerStrikeBattlefieldRenderer,order=[];
  const element=harness.element('squadArena');
  element.getBoundingClientRect=()=>({left:0,top:0,width:360,height:620});
  for(const [name,tag] of [['drawStoryMapFoundation','ground'],['drawTiger','tiger'],['drawCivilian','civilian'],['drawObjectiveBeacon','beacon']]){
    const draw=renderer[name];
    renderer[name]=(...args)=>{
      if(tag==='ground')assert.equal(args[1].night.intensity,.78);
      order.push(tag);return draw(...args);
    };
  }
  harness.ctx.TigerEncounters={...harness.ctx.TigerEncounters,drawWarning(_ctx,_tiger,_warning,_now,options){
    assert(options.uiScale>=element.width/360);
    order.push('warning');
  }};
  harness.qa.drawArena();
  assert(order.indexOf('ground')<order.indexOf('civilian'));
  assert(order.indexOf('ground')<order.indexOf('tiger'));
  assert(order.includes('beacon'));
  assert.equal(order.at(-1),'warning');
  assert.equal(harness.stats().depth,0);
});

test('windblown rain moves continuously in world space, with fewer strokes in Battery Saver',()=>{
  const view={x:100,y:150,w:850,h:610};
  const weather=art.stormWeather(3000);
  const paint=(area,storm,lit=false)=>{
    const {ctx,calls}=canvas(true);
    art.drawStormRain(ctx,area,storm,lit);
    const points=calls.filter(([op])=>op==='moveTo'||op==='lineTo');
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    for(let i=0;i<points.length;i+=2){
      assert(points[i+1][1]<points[i][1],'rain leans in the wind direction');
      assert(points[i+1][2]>points[i][2],'rain falls down');
    }
    return {calls,points};
  };
  const first=paint(view,weather),panned=paint({...view,x:view.x+35},weather);
  const overlap=rows=>rows.filter(([,x])=>x>view.x+70&&x<view.x+view.w-70);
  assert(first.points.length>20);
  assert.deepEqual(overlap(first.points),overlap(panned.points));
  assert.notDeepEqual(first.points,paint(view,art.stormWeather(3510)).points);
  assert(paint(view,{...weather,heavy:true}).points.length<first.points.length*.6);
  assert(paint(view,weather,true).calls.some(row=>row[0]==='strokeStyle'&&row[1].startsWith('rgba(255,236,194,')));
});

test('storm rain catches real headlight and shelter beams and keeps puddle impacts on the ground',()=>{
  const view={x:0,y:0,w:1000,h:720},storm=art.stormWeather(5300);
  const c=canvas(true),road={ax:0,ay:270,bx:1000,by:270,width:112,material:'paved'};
  const truck={type:'truck',x:650,y:278,scale:1,angle:Math.PI,road};
  art.drawRoadsideLights(c.ctx,view,truck,{storm,wet:true});
  const beamRain=c.calls.findIndex(([op,value])=>op==='strokeStyle'&&value==='rgba(255,236,194,.70)');
  assert(beamRain>0&&c.calls.slice(0,beamRain).filter(([op])=>op==='clip').length>=2,'lit rain is clipped to the beam and the road');
  assert(c.calls.some(([op,value])=>op==='fillStyle'&&value==='#fff5cf'));
  const shelter=canvas(true);
  art.drawMapHouse(shelter.ctx,140,140,116,82,{roof:'#334155',lit:true,storm});
  assert(shelter.calls.some(([op,value])=>op==='strokeStyle'&&value==='rgba(255,236,194,.70)'));
  assert(shelter.calls.some(([op,_,value])=>op==='colorStop'&&value==='#fff5cb'));
  const puddles=(options={})=>{
    const {ctx,calls}=canvas(true);
    art.drawRainPuddles(ctx,view,{weather:'storm',storm,...options});
    return calls.filter(([op])=>op==='ellipse');
  };
  const drops=puddles(),battery=puddles({storm:{...storm,heavy:true}});
  assert(drops.length>0&&battery.length>0&&battery.length<drops.length/2);
  assert.notDeepEqual(puddles({storm:art.stormWeather(5520)}),drops);
  assert.equal(puddles({roadKeepout:()=>true}).length,0);
  assert.equal(puddles({weather:'clear'}).length,0);
  const grass=weather=>{
    const {ctx,calls}=canvas();
    art.drawGroundTexture(ctx,view,{storm:weather});
    return calls.filter(([op])=>op==='quadraticCurveTo');
  };
  assert.notDeepEqual(grass(storm),grass(art.stormWeather(8250)));
  const still=grass();
  assert(grass(storm).some((row,i)=>row[3]<still[i][3]),'gusts bend nearby grass in the rain direction');
});

test('Storm Extraction keeps rain behind actors, beacons and phone-scaled warnings',async()=>{
  const server=require('./api/_lib/squad-session');
  const {createHarness}=require('./qa/coop-harness');
  const host={id:953490,first_name:'Local storm audit'},mate={id:953491,first_name:'Local storm partner'};
  let room=await server.createSession(host,{launchType:'storm-extraction'});
  room=await server.joinSession(room.code,mate);
  room=await server.applyAction(room,host,'start');
  const snapshot=await server.buildSnapshot(room,host.id),{x,y}=snapshot.rescueHouse;
  snapshot.players[0]={...snapshot.players[0],x:x+45,y:y+83};
  snapshot.tigers[0]={...snapshot.tigers[0],x:x-95,y:y+50,attackWarnings:[{startedAt:snapshot.serverNow-100,resolveAt:snapshot.serverNow+900}]};
  snapshot.civilians[0]={...snapshot.civilians[0],x:x+105,y:y+35};
  const harness=createHarness({snapshot,userId:host.id}),renderer=harness.ctx.TigerStrikeBattlefieldRenderer,order=[];
  const element=harness.element('squadArena');
  element.getBoundingClientRect=()=>({left:0,top:0,width:360,height:620});
  for(const [name,tag] of [['drawStormRain','rain'],['drawRoadsideLights','headlights'],['drawMapHouse','shelter'],['drawTiger','tiger'],['drawCivilian','civilian'],['drawObjectiveBeacon','beacon']]){
    const draw=renderer[name];
    renderer[name]=(...args)=>{
      if(tag!=='shelter'||args.at(-1)?.storm)order.push(tag);
      return draw(...args);
    };
  }
  harness.ctx.TigerEncounters={...harness.ctx.TigerEncounters,drawWarning(_ctx,_tiger,_attack,_now,opts){
    assert(opts.uiScale>=element.width/360);
    order.push('warning');
  }};
  harness.qa.drawArena();
  for(const feature of ['rain','headlights','shelter'])assert(order.includes(feature));
  assert(order.indexOf('rain')<order.indexOf('civilian'));
  assert(order.indexOf('rain')<order.indexOf('tiger'));
  assert(order.includes('beacon'));
  assert.equal(order.at(-1),'warning');
  assert.equal(harness.stats().depth,0);
  order.length=0;
  harness.seed({...snapshot,launchType:'village-siege',tigers:snapshot.tigers.map(t=>({...t,attackWarnings:[]}))});
  harness.qa.drawArena();
  assert(!order.some(tag=>['rain','headlights','shelter'].includes(tag)));
});

test('daylight rain uses the shared field pass and Co-op Story uses the matching chapter climate',async()=>{
  const maps=require('./chapter-maps'),server=require('./api/_lib/squad-session');
  const {width:w,height:h}=maps.forMission(89).world;
  const view={x:300,y:200,w:1000,h:720},weatherAnchor={x:830,y:620};
  const render=(weather,heavy=false)=>{
    const out=canvas(true,360);
    art.beginTerrainReactions(out.ctx,{id:'rain',view,now:5200,heavy});
    art.drawStoryMapFoundation(out.ctx,{level:89,worldW:w,worldH:h,view,weather,weatherAnchor,fieldCanopy:true,now:5200,heavy});
    art.endTerrainReactions(out.ctx);
    return out.calls;
  };
  const ambient=(calls,color)=>calls.findIndex(([op,ink])=>op==='strokeStyle'&&ink===color);
  const rain=render('storm'),dry=render('clear');
  assert(ambient(rain,'rgba(178,218,238,.32)')>=0);
  assert(ambient(render('rain'),'rgba(178,218,238,.25)')>=0);
  assert(ambient(dry,'rgba(178,218,238,.32)')<0);
  assert(rain.some(([op,ink])=>op==='strokeStyle'&&String(ink).startsWith('rgba(205,238,242,')));
  assert(rain.length>render('storm',true).length);
  for(const [level,weather] of [[6,'rain'],[44,'rain'],[57,'snow'],[89,'storm'],[96,'storm']]){
    const host={id:955400+level,first_name:'Weather audit'};
    const room=await server.createSession(host,{launchType:'shared-story',storyMissionLevel:level});
    const snapshot=await server.buildSnapshot(room,host.id);
    assert.equal(snapshot.mission.weatherFx,weather);
    assert.equal(maps.forMission(level).weather,weather);
  }
  const district=canvas(true,360);
  const waterZones=[waterTerrain.river(2400,2200,[606,1806])];
  art.beginTerrainReactions(district.ctx,{id:'district',view,now:5200,waterZones});
  solo(district.ctx).drawSharedStoryDistrictFoundation(2400,2200,false,view,[],{weather:'rain',now:5200,weatherAnchor,waterZones});
  art.drawShelterGlow(district.ctx,weatherAnchor.x,weatherAnchor.y);
  assert(ambient(district.calls,'rgba(178,218,238,.25)')>=0);
  assert(ambient(district.calls,'rgba(255,236,194,.70)')>=0);
  assert(district.calls.some(([op,,ink])=>op==='colorStop'&&ink==='rgba(255,212,137,.42)'));
  art.endTerrainReactions(district.ctx);
});

test('moving rescue truck beams follow its heading, light rain and reflect on wet pavement',()=>{
  const view={x:0,y:0,w:1000,h:900};
  function paint({weather='storm',angle=0,x=350,y=460}={}){
    const {ctx,calls}=canvas(true,360),waterZones=[{kind:'pond',x:566,y:460,rx:70,ry:65}];
    art.beginTerrainReactions(ctx,{id:'truck-lights',view,waterZones,now:5200});
    art.drawRainPuddles(ctx,view,{weather,waterZones,now:5200});
    art.drawTerrainPath(ctx,[[0,y],[1000,y]],112,{color:'#34404e'});
    art.drawWeatherLighting(ctx,view,{storm:art.fieldWeather(weather,5200),waterZones});
    calls.length=0;
    const roadPose={x,y,angle,speed:72,distance:120,marks:[],at:5200,steer:0,brake:0};
    art.drawBoardingTransport(ctx,{type:'truck',x,y,angle},{now:5200,roadPose,moving:true,scale:1});
    art.endTerrainReactions(ctx);
    const origin=calls.findIndex(([op,,ink])=>op==='colorStop'&&ink==='rgba(255,232,176,0.26)');
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    return {origin,gradient:calls[origin-1],calls};
  }
  const right=paint(),left=paint({x:560,angle:Math.PI});
  assert(right.origin>0&&left.origin>0);
  assert(right.gradient[3]>right.gradient[1]&&left.gradient[3]<left.gradient[1]);
  assert(right.calls.slice(0,right.origin).some(([op,rule])=>op==='clip'&&rule==='evenodd'));
  assert(right.calls.some(([op,ink])=>op==='fillStyle'&&String(ink).startsWith('rgba(224,242,239,')));
  assert(right.calls.some(([op,ink])=>op==='strokeStyle'&&ink==='rgba(255,236,194,.70)'));
  assert.equal(paint({weather:'clear'}).origin,-1);
});

test('Mission 1 canopy drifts in world space, clears actors and reserves objective labels',()=>{
  const view={x:510,y:1760,w:740,h:590},worldW=4800,worldH=2800;
  const color=(draw,c)=>draw.calls.filter(([op,_at,value])=>op==='colorStop'&&value===c).length;
  function paint({level=1,now=1400,heavy=false,protect=[],actors=false}={}){
    const draw=canvas();
    art.beginTerrainReactions(draw.ctx,{id:'canopy',view,now,heavy});
    art.drawStoryMapFoundation(draw.ctx,{level,worldW,worldH,view,now,heavy,canopy:true,canopyClearZones:protect});
    const ground=draw.calls.splice(0);
    if(actors){
      art.drawSoldier(draw.ctx,{x:846,y:1976},{blend:.8});
      art.drawTiger(draw.ctx,{x:1020,y:1905,hp:100,hpMax:100});
      art.drawCivilian(draw.ctx,{x:690,y:1820});
      draw.calls.length=0;
    }
    art.drawCanopyForeground(draw.ctx);
    art.endTerrainReactions(draw.ctx);
    return {ground,calls:draw.calls};
  }
  const forest=paint(),shifted=paint({now:2700}),lighter=paint({heavy:true});
  assert(color(forest,'#194832')>0);
  assert(forest.ground.some(([op,_step,style])=>op==='colorStop'&&style==='rgba(249,222,142,0.2)'));
  assert.notDeepEqual(forest.calls,shifted.calls,'light and crowns respond to the passing frame clock');
  assert.deepEqual(paint({level:2}).calls,forest.calls);
  assert.equal(paint({level:31}).calls.length,0);
  assert.deepEqual(lighter.calls,paint({heavy:true,now:2700}).calls,'Battery Saver keeps stable canopy shapes');
  assert(lighter.calls.length<forest.calls.length);
  assert(color(paint({actors:true}),'#194832')<color(forest,'#194832'));
  const protectedPaint=paint({protect:[{x:846,y:1995,r:780,objective:true}]});
  assert.equal(color(protectedPaint,'#194832'),0);
  for(const row of [...forest.ground,...forest.calls])for(const arg of row.slice(1))if(typeof arg==='number')assert(Number.isFinite(arg));
  assert.equal(forest.calls.filter(row=>row[0]==='save').length,forest.calls.filter(row=>row[0]==='restore').length);
});

for(const level of [1,24,67,84,94])test(`Mission ${level} Co-op keeps phone-width warnings and rescue beacons above the canopy`,()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness'),maps=require('./chapter-maps'),plan=maps.forMission(level);
  const snapshot=crowdedSnapshot();
  Object.assign(snapshot,{storyMissionLevel:level,world:plan.world,waterZones:plan.waterZones,rescueHouse:{x:1100,y:2060,r:90}});
  snapshot.mission.level=level;
  snapshot.mission.nightVisibilityIntensity=maps.nightIntensityForMission(level);
  snapshot.players.forEach((p,i)=>{p.x=950+i*65;p.y=2070;});
  snapshot.civilians=[{...snapshot.civilians[0],x:930,y:1950}];
  snapshot.tigers=[{...snapshot.tigers[0],x:1040,y:1910,attackWarnings:[{kind:'claw',x:950,y:2070,startedAt:99000,resolveAt:101000}]}];
  const harness=createHarness({snapshot}),renderer=harness.ctx.TigerStrikeBattlefieldRenderer,steps=[];
  const elem=harness.element('squadArena');
  elem.getBoundingClientRect=()=>({left:0,top:0,width:360,height:630});
  for(const [name,tag] of [['drawStoryMapFoundation','ground'],['drawCivilian','civilian'],['drawTiger','tiger'],['drawCanopyForeground','canopy'],['drawObjectiveBeacon','beacon']]){
    const draw=renderer[name];
    renderer[name]=(...args)=>{if(tag==='ground')assert.equal(args[1].canopy,true);steps.push(tag);return draw(...args);};
  }
  harness.ctx.TigerEncounters={...harness.ctx.TigerEncounters,drawWarning(_ctx,_tiger,attack,_now,options){
    assert.equal(attack.kind,'claw');assert(options.uiScale>=elem.width/360);steps.push('warning');
  }};
  harness.qa.drawArena();
  assert(steps.includes('civilian')&&steps.includes('tiger'));
  assert(steps.lastIndexOf('tiger')<steps.indexOf('canopy'));
  assert(steps.indexOf('canopy')<steps.indexOf('beacon'));
  assert.equal(steps.at(-1),'warning');
  assert.equal(harness.stats().depth,0);
});

test('field canopy uses stable dry placements, animated light and lighter Battery Saver foliage',()=>{
  const view={x:0,y:0,w:1800,h:1100},world={worldW:1800,worldH:1100};
  const waterZones=[waterTerrain.river(world.worldW,world.worldH,[606])];
  const structures=[{x:290,y:270,w:360,h:290}];
  const onRoad=(x,_y,pad)=>Math.abs(x-606)<65+pad;
  const objective={x:1070,y:950,r:125,objective:true};
  function paint({now=1400,heavy=false,night,water=waterZones}={}){
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:'field',now,view,waterZones:water,heavy});
    art.drawFieldCanopy(ctx,view,{...world,waterZones:water,structures,onRoad,clearZones:[objective],night,heavy,spacing:335});
    const roots=calls.flatMap(([op,,color],i)=>op==='colorStop'&&color==='#373d2c'?[calls.slice(0,i).findLast(([kind])=>kind==='translate').slice(1)]:[]);
    assert(roots.length>3);
    for(const [x,y] of roots){
      assert(art.nearFieldCanopy(ctx,x,y));
      assert(!onRoad(x,y,0));
      assert(!water.some(zone=>waterTerrain.contains(zone,x,y)||waterTerrain.onBridge(zone,x,y)));
      assert(!structures.some(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h));
      assert(Math.hypot(x-objective.x,y-objective.y)>objective.r);
    }
    const light=calls.filter(([op,,ink])=>op==='colorStop'&&String(ink).startsWith('rgba(249,222,142,')).length;
    art.drawCanopyForeground(ctx);
    art.endTerrainReactions(ctx);
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    return {roots,calls:calls.filter(([,value])=>typeof value!=='object'),light};
  }
  const sun=paint(),move=paint({now:2550}),lite=paint({heavy:true});
  assert.equal(sun.light>0,true);
  assert.deepEqual(sun.roots,move.roots);
  assert.notDeepEqual(sun.calls,move.calls);
  assert(lite.calls.length<sun.calls.length);
  assert.deepEqual(lite.calls,paint({heavy:true,now:2550}).calls);
  assert.equal(paint({night:{intensity:.8}}).light,0);
  assert(paint({water:[]}).roots.length>=sun.roots.length);
});

test('Arcade and Survival districts use the shared canopy pass without changing their roads or water',()=>{
  const view={x:0,y:0,w:1400,h:850},waterZones=[waterTerrain.river(2400,2200,[606,1806])];
  for(const spacing of [365,410]){
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:'district',view,waterZones,now:1400});
    solo(ctx).drawSharedStoryDistrictFoundation(2400,2200,false,view,[],{fieldCanopy:true,canopySpacing:spacing,waterZones});
    art.drawCanopyForeground(ctx);
    assert(calls.some(([op,,color])=>op==='colorStop'&&color==='#373d2c'));
    assert(calls.some(([op,,color])=>op==='colorStop'&&color==='#194832'));
    art.endTerrainReactions(ctx);
  }
});

test('non-Story rooms and non-jungle Story maps paint the canopy below mobile attack warnings',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const {missionDefinition}=require('./api/_lib/squad-session');
  for(const [launchType,level,expedition] of [
    ['shared-story',34],['shared-story',49],['shared-story',57],['live-squad'],['tiger-den'],['village-siege'],
    ['convoy-rescue'],['alpha-hunt'],['storm-extraction'],['endless-survival'],['crisis-settlement-siege'],
    ['monsoon-solo'],['monsoon-rescue'],['expedition-solo',0,{id:'mountain-sos',stage:2,route:'forest'}],
    ['expedition-squad',0,{id:'wildlife-corridor',stage:2,route:'forest'}]
  ]){
    const spec=missionDefinition({launchType,storyMissionLevel:level,expedition});
    const snapshot=crowdedSnapshot();
    const {x,y}=snapshot.players[0];
    Object.assign(snapshot,{launchType,storyMissionLevel:level||0,world:spec.world,waterZones:spec.waterZones,
      mission:{...snapshot.mission,...spec,level:level||1},expedition:expedition&&{...expedition,scene:spec.expeditionScene},
      extraction:spec.extraction,rescueHouse:spec.rescueHouse,checkpoints:spec.checkpoints??[]});
    snapshot.tigers=[{...snapshot.tigers[0],x:x+50,y:y+70,attackWarnings:[{kind:'pounce',x,y,startedAt:99000,resolveAt:102000}]}];
    snapshot.civilians=[{...snapshot.civilians[0],x:x+70,y:y-80,following:false}];
    const harness=createHarness({snapshot}),renderer=harness.ctx.TigerStrikeBattlefieldRenderer,drawn=[];
    harness.element('squadArena').getBoundingClientRect=()=>({left:0,top:0,width:360,height:650});
    for(const [name,label] of [['drawFieldCanopy','field'],['drawStoryMapFoundation','story'],['drawCanopyForeground','leaves'],['drawCivilian','civilian'],['drawTiger','tiger'],['drawObjectiveBeacon','beacon']]){
      const draw=renderer[name];
      renderer[name]=(...args)=>{
        if(label==='story')assert.equal(args[1].fieldCanopy,true,launchType);
        drawn.push(label);
        return draw(...args);
      };
    }
    harness.ctx.TigerEncounters={...harness.ctx.TigerEncounters,drawWarning(_ctx,_t,a,_at,o){
      assert.equal(a.kind,'pounce');assert(o.uiScale>1);drawn.push('warning');
    }};
    harness.qa.drawArena();
    assert(drawn.includes('field')||drawn.includes('story'),launchType);
    assert(drawn.includes('civilian')&&drawn.includes('tiger'),launchType);
    assert(drawn.indexOf('leaves')>drawn.lastIndexOf('tiger'),launchType);
    if(snapshot.extraction||snapshot.rescueHouse||snapshot.checkpoints.length)assert(drawn.lastIndexOf('beacon')>drawn.indexOf('leaves'),launchType);
    assert.equal(drawn.at(-1),'warning',launchType);
    assert.equal(harness.stats().depth,0);
  }
});

test('trunk depth follows actor feet and leaves a clear cutaway for faces, labels and threats',()=>{
  const view={x:510,y:1760,w:740,h:590};
  function drawAt(width,level,placeActors){
    const calls=[];
    const ctx=new Proxy({}, {get:(_,key)=>{
      if(key==='canvas')return {clientWidth:width,clientHeight:500};
      if(key==='globalAlpha')return 1;
      if(/create.*Gradient/.test(key))return (...args)=>{calls.push([key,...args]);return {addColorStop:(...args)=>calls.push(['stop',...args])};};
      return (...args)=>calls.push([key,...args]);
    },set:(_,key,val)=>{calls.push([key,val]);return true;}});
    art.beginTerrainReactions(ctx,{id:'trunk-test',view,now:1500});
    art.drawStoryMapFoundation(ctx,{level,worldW:4800,worldH:2800,now:1500,view,canopy:true});
    const barkIndex=calls.findIndex(([key,_offset,color])=>key==='stop'&&color==='#373d2c');
    const root=calls.slice(0,barkIndex).findLast(([key])=>key==='translate');
    if(placeActors)placeActors(ctx,root?.[1],root?.[2]);
    calls.length=0;
    art.drawCanopyForeground(ctx);
    art.endTerrainReactions(ctx);
    const bark=calls.findIndex(([key,_offset,color])=>key==='stop'&&color==='#373d2c');
    const alpha=bark<0?0:calls.slice(0,bark).findLast(([key])=>key==='globalAlpha')?.[1];
    return {alpha,calls};
  }
  function farSoldier(ctx,x,y,offset=17){art.drawSoldier(ctx,{x:x+offset,y:y-63},{blend:.8});}
  const back=drawAt(980,1,farSoldier),phone=drawAt(360,1,farSoldier);
  assert(back.alpha>.35&&back.alpha<.6);
  assert(phone.alpha>.20&&phone.alpha<.38);
  const center=drawAt(360,1,(ctx,x,y)=>farSoldier(ctx,x,y,0));
  assert(center.alpha>0&&center.alpha<phone.alpha);
  const front=drawAt(360,1,(ctx,x,y)=>art.drawSoldier(ctx,{x,y:y-10}));
  assert.equal(front.alpha,0,'walk in front of the bark when feet are below the root');
  for(const kind of ['soldier','tiger','civilian']){
    const draw={soldier:art.drawSoldier,tiger:art.drawTiger,civilian:art.drawCivilian}[kind];
    const safe=drawAt(360,1,(ctx,x,y)=>draw(ctx,{x:x+15,y:y-63,hp:100,hpMax:100}));
    assert(safe.alpha>0,kind);
  }
  for(const protect of [
    (ctx,x,y)=>art.drawTiger(ctx,{x,y:y-63,hp:100,hpMax:100},{now:1500,attack:{kind:'bite',startedAt:1400,resolveAt:1700}}),
    (ctx,x,y)=>art.drawCivilian(ctx,{x,y:y-63,injured:true}),
    (ctx,x,y)=>art.drawSoldier(ctx,{x,y:y-63,downed:true}),
    (ctx,x,y)=>art.drawTiger(ctx,{x,y:y-63,hp:100,hpMax:100,_fieldPounceResolveAt:1700},{now:1500})
  ])assert.equal(drawAt(360,1,protect).alpha,0);
  const crowded=drawAt(360,1,(ctx,x,y)=>{
    farSoldier(ctx,x,y);
    art.drawCivilian(ctx,{x:x-12,y:y-15});
    art.reserveCanopyLabel(ctx,x,y-70,135,12);
  });
  assert(crowded.alpha>0);
  assert.equal(crowded.calls.filter(([key,mode])=>key==='clip'&&mode==='evenodd').length,2);
  assert(!crowded.calls.some(([key,color])=>key==='fillStyle'&&color==='#5a5137'),'root art stays beneath the actors');
  assert.equal(drawAt(360,31).alpha,0);
});

test('one low branch follows a brush and springs back without shifting its attachment',()=>{
  const view={x:510,y:1760,w:740,h:590};
  function scene({heavy=false}={}){
    const {ctx,calls}=canvas(true);
    let root,scale;
    function frame(now,actor='',side=1,dy=0,run='branch-contact'){
      calls.length=0;
      art.beginTerrainReactions(ctx,{id:run,view,now,heavy});
      art.drawStoryMapFoundation(ctx,{level:1,worldW:4800,worldH:2800,now,view,canopy:true,heavy});
      const tips=[];
      for(let i=0;i<calls.length;i++){
        if(calls[i][0]!=='strokeStyle'||calls[i][1]!=='#4b573a')continue;
        const anchor=calls.slice(Math.max(0,i-5),i).find(row=>row[0]==='translate');
        const transform=calls.slice(Math.max(0,i-5),i).find(row=>row[0]==='scale');
        const curve=calls.slice(i,i+10).find(row=>row[0]==='quadraticCurveTo');
        assert.deepEqual(calls.slice(i,i+10).find(row=>row[0]==='moveTo'),['moveTo',4,-59]);
        if(!root){root=anchor.slice(1);scale=transform[2];}
        if(anchor[1]===root[0]&&anchor[2]===root[1]){
          tips[transform[1]<0?0:1]=curve[4];
        }
      }
      assert.equal(tips.length,2);
      if(actor){
        const point={x:root[0]+side*55*scale,y:root[1]-55*scale,hp:100,hpMax:100};
        const paint=actor==='tiger'?art.drawTiger:actor==='civilian'?art.drawCivilian:art.drawSoldier;
        paint(ctx,point,{now,blend:actor==='idle'?0:1,walking:actor!=='idle',moveY:dy});
      }
      art.drawCanopyForeground(ctx);art.endTerrainReactions(ctx);
      return tips;
    }
    return frame;
  }
  for(const actor of ['soldier','tiger']){
    const frame=scene();
    assert.deepEqual(frame(1000,actor),[-39,-39]);
    frame(1050,actor);
    const bent=frame(1100,actor);
    assert.equal(bent[0],-39);
    assert(bent[1]>-28,actor);
    const released=frame(1120);
    const recovering=frame(1190);
    const spring=frame(1320);
    assert(recovering[1]<released[1]&&recovering[1]>-39);
    assert(spring[1]<-39&&spring[1]>-43);
    assert.deepEqual(frame(1740),[-39,-39]);
  }
  const left=scene();
  left(1000,'soldier',-1,-1);left(1050,'soldier',-1,-1);
  const raised=left(1100,'soldier',-1,-1);
  assert(raised[0]<-45&&raised[1]===-39);
  assert.deepEqual(left(1120,'',1,0,'new-run'),[-39,-39]);
  for(const actor of ['idle','civilian']){
    const frame=scene();frame(1000,actor);frame(1080,actor);
    assert.deepEqual(frame(1120),[-39,-39]);
  }
  const lite=scene({heavy:true});lite(1000,'soldier');lite(1050,'soldier');
  const soft=lite(1100,'soldier');
  assert(soft[1]>-39&&soft[1]<-29);
});

test('Directional Story soldier keeps the weapon pointed at the tiger while backstepping or turning',()=>{
  const {ctx,calls}=canvas(true,360);
  const player=Object.freeze({id:'soldier',x:420,y:620,face:-Math.PI/2});
  function frame(now,face,run='combat'){
    art.beginTerrainReactions(ctx,{id:run,now,directionalActors:true});
    calls.length=0;
    const marker=art.drawSoldier(ctx,{...player,face},{aiming:true,mine:true,moveX:0,moveY:1,blend:.85,phase:.3});
    assert.equal(marker.y,player.y);
    art.endTerrainReactions(ctx);
    const weapon=calls.findIndex(([op,,y])=>op==='translate'&&y===-5);
    const mirror=calls.find(([op,x,y])=>op==='scale'&&Math.abs(x)===1&&y===1)[1];
    assert.equal(calls[weapon+1][0],'rotate');
    const localAim=calls[weapon+1][1];
    assert(Math.abs(mirror*Math.cos(localAim)-Math.cos(face))<.001);
    assert(Math.abs(Math.sin(localAim)-Math.sin(face))<.001);
    return calls.some(([op,x,y,xx,yy])=>op==='createLinearGradient'&&x===-11&&y===-13&&xx===11&&yy===13);
  }
  assert(frame(1000,-Math.PI/2),'a north-facing soldier shows their backpack');
  assert(frame(1016,Math.PI/3),'the shoulders turn while weapon aim immediately follows a new target');
  assert(!frame(1200,Math.PI/2),'the front-facing carrier no longer shows the rear pack');
  assert(!frame(1210,Math.PI/2,'restart'));
});

test('Directional Story civilian turns to the rescuer, then turns toward the escort route',()=>{
  const {ctx,calls}=canvas(true,360),civilian={id:'civilian',x:250,y:440,look:'field',injured:true,following:true};
  function pose(now,face,assist){
    art.beginTerrainReactions(ctx,{id:'escort',now,directionalActors:true});
    calls.length=0;
    const marker=art.drawCivilian(ctx,civilian,{face,phase:.3,blend:assist?0:.7,assist});
    art.endTerrainReactions(ctx);
    assert.equal(marker.y,civilian.y);
    return calls.some(([op,x,y,rx,ry])=>op==='ellipse'&&x===0&&y===-24&&rx===7.8&&ry===8.6);
  }
  assert(pose(1000,0,{dx:0,dy:42,reach:.8,rise:.5}));
  pose(1016,Math.PI/2);
  assert(!pose(1170,Math.PI/2));
});

test('Directional Story tiger shows the face, rear, and real attack wind-up on the same anchor',()=>{
  const tiger=Object.freeze({id:'tiger',type:'Armored',x:440,y:640,hp:100,hpMax:100});
  for(const [yaw,head] of [[Math.PI/2,-3],[-Math.PI/2,-24]]){
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:'turn',now:1000,directionalActors:true});
    const marker=art.drawTiger(ctx,tiger,{heading:yaw,walking:true,blend:.75,phase:.3,now:1000});
    assert.equal(marker.y,tiger.y);
    assert(calls.some(([op,x,y])=>op==='translate'&&Math.abs(x)<.001&&y===head));
    assert(calls.some(([op,value])=>op==='fillStyle'&&value==='#425360'),'armor is visible from both ends');
    art.endTerrainReactions(ctx);
  }
  const {ctx,calls}=canvas(true,360),attack={kind:'bite',x:tiger.x,y:tiger.y+70,startedAt:1000,resolveAt:1800};
  art.beginTerrainReactions(ctx,{id:'warning',now:1400,directionalActors:true});
  const warning=art.drawTiger(ctx,tiger,{heading:0,attack,now:1400});
  assert.equal(warning.state.warning,true);
  assert.equal(warning.labelY,tiger.y-61);
  assert(calls.some(([op,x,y])=>op==='translate'&&Math.abs(x)<.001&&y===1),'the real bite aims the body downfield and lowers the muzzle');
  art.endTerrainReactions(ctx);
});

test('all Story chapters use depth-based poses, wet colors, and dry bridges with steady actor anchors',()=>{
  for(const map of require('./chapter-maps').chapters){
    const [river]=map.waterZones,x=1745,bank=waterTerrain.banks(river,x);
    for(const render of [art.drawSoldier,art.drawCivilian,art.drawTiger]){
      const {ctx,calls}=canvas(true),options={scale:1,walking:true,blend:.7,phase:3,moveX:0,moveY:1};
      let now=1000;
      const wet=()=>calls.some(([op,offset,color])=>op==='colorStop'&&String(color).startsWith('rgb('));
      function pose(y,id='crossing'){
        art.beginTerrainReactions(ctx,{id,now,waterZones:map.waterZones,riverCrossing:true,directionalActors:true});
        const entity=Object.freeze({id:'actor',x,y,hp:100});
        calls.length=0;
        const result=render(ctx,entity,options);
        const cut=calls.find(row=>row[0]==='rect'&&row[3]===200);
        const body=calls.find(row=>row[0]==='translate'&&row[1]===x);
        assert.equal(result.y,y);
        assert(Number.isFinite(result.labelY));
        art.endTerrainReactions(ctx);
        now+=100;
        return {cut,body,wet:wet()};
      }
      const dry=pose(bank.top-8);
      const shallow=pose(bank.top+12);
      const deep=pose(bank.top+bank.half*.57);
      assert(!dry.cut&&!dry.wet);
      assert(shallow.cut&&deep.cut&&shallow.cut[4]>deep.cut[4]);
      assert(deep.body[2]>bank.top+bank.half*.57);
      pose(bank.center);
      pose(bank.center+bank.half*.51);
      pose(bank.bottom-10);
      const exit=pose(bank.bottom+18);
      const nextMission=pose(bank.bottom+18,'another-run');
      assert(!exit.cut&&exit.body[2]<bank.bottom+18&&exit.wet);
      assert.equal(nextMission.body[2],bank.bottom+18);
      assert.equal(nextMission.wet,false);
      const bridge=river.bridges[0],bridgeX=bridge.x+bridge.w/2,bridgeY=bridge.y+bridge.h/2;
      art.beginTerrainReactions(ctx,{id:'bridge',now,waterZones:map.waterZones,riverCrossing:true,directionalActors:true});
      calls.length=0;
      render(ctx,{id:'actor',x:bridgeX,y:bridgeY,hp:100},options);
      assert(!calls.some(row=>row[0]==='rect'&&row[3]===200),'standing on a bridge never clips the actor');
      assert.equal(wet(),false,'crossing a dry bridge should not soak an actor');
      art.endTerrainReactions(ctx);
    }
  }
});

test('the river entry and wake draw on the map layer, with fewer moving strokes in Battery Saver',()=>{
  const {waterZones,world}=require('./chapter-maps').forMission(44);
  const x=1400,bank=waterTerrain.banks(waterZones[0],x),view={x:1220,y:1150,w:360,h:540};
  function surface({heavy=false,riverCrossing=true,cssWidth=0}={}){
    const {ctx,calls}=canvas(true,cssWidth);
    const frame=(now,y)=>{
      art.beginTerrainReactions(ctx,{id:'river',now,view,waterZones,riverCrossing,heavy});
      art.drawTiger(ctx,{id:'river-tiger',x,y,hp:100},{scale:1,blend:.65,walking:true,phase:3,moveX:0,moveY:1});
      art.endTerrainReactions(ctx);
    };
    frame(1000,bank.top-6);
    frame(1100,bank.top+9);
    frame(1200,bank.top+78);
    calls.length=0;
    art.beginTerrainReactions(ctx,{id:'river',now:1220,view,waterZones,riverCrossing,heavy});
    art.drawStoryMapFoundation(ctx,{level:44,worldW:world.width,worldH:world.height,view,waterZones,heavy,now:1220});
    art.endTerrainReactions(ctx);
    return calls;
  }
  const entry=calls=>calls.findIndex(([op,value])=>op==='strokeStyle'&&value.startsWith('rgba(197,235,229,'));
  const wakes=calls=>calls.filter(([op,value])=>op==='strokeStyle'&&value.startsWith('rgba(183,231,228,')).length;
  const detailed=surface(),saver=surface({heavy:true}),phone=surface({cssWidth:360});
  assert(entry(detailed)>0&&detailed.slice(0,entry(detailed)).some(([op])=>op==='clip'));
  assert.equal(wakes(detailed),4);
  assert.equal(wakes(saver),2);
  assert.equal(wakes(surface({riverCrossing:false})),0);
  const firstWakeAlpha=calls=>Number(calls.find(([op,value])=>op==='strokeStyle'&&value.startsWith('rgba(183,231,228,')).at(1).split(',').at(-1).slice(0,-1));
  assert.equal(wakes(phone),wakes(detailed));
  assert(firstWakeAlpha(phone)<firstWakeAlpha(detailed));
});

test('Mission 44 keeps wet colors through the exit and stamps fading ground tracks for all three actors',()=>{
  const {world,waterZones}=require('./chapter-maps').forMission(44),river=waterZones[0];
  const x=1810,bank=waterTerrain.banks(river,x),view={x:x-208,y:bank.bottom-206,w:530,h:550};
  const mud=calls=>calls.filter(([op,value])=>op==='fillStyle'&&String(value).startsWith('rgba(57,40,27,'));
  for(const render of [art.drawSoldier,art.drawCivilian,art.drawTiger]){
    const {ctx,calls}=canvas(true,360);
    const movement={scale:1,walking:true,blend:.9,moveX:0,moveY:1,phase:.2};
    if(render===art.drawSoldier)movement.uniformPalette={body:'rgba(48,58,72,.96)',light:'rgba(142,160,172,.96)',dark:'rgba(37,48,61,.96)'};
    function frame(now,y,{id='wet-test',riverCrossing=true,clearZones=[]}={}){
      art.beginTerrainReactions(ctx,{id,now,view,waterZones,riverCrossing});
      calls.length=0;
      art.drawStoryMapFoundation(ctx,{level:44,worldW:world.width,worldH:world.height,view,waterZones,clearZones,now,routesEnabled:false,fieldsEnabled:false});
      const ground=calls.slice();
      calls.length=0;
      if(y!==null){
        const actor=Object.freeze({id:'wet-actor',x,y,hp:100,alive:true});
        const anchor=render(ctx,actor,movement);
        assert.equal(anchor.y,y,'wet art keeps the actor and warning anchors aligned');
      }
      const model=calls.slice();
      art.endTerrainReactions(ctx);
      return {ground,model};
    }
    const shaded=calls=>calls.some(([op,...values])=>['colorStop','strokeStyle'].includes(op)&&values.some(value=>typeof value==='string'&&value.startsWith('rgb(')));
    const north=bank.bottom;
    const wet=frame(1000,north-bank.half*.55);
    if(render===art.drawSoldier){
      assert(wet.model.some(([op,offset,tone])=>op==='colorStop'&&offset===.45&&tone==='rgba(34,45,68,.96)'));
    }else assert(shaded(wet.model),'soaked fur or cloth uses the same model with wet colors');
    assert.equal(mud(wet.ground).length,0);
    frame(1100,north-12);
    const exit=frame(1220,north+10);
    if(render===art.drawSoldier)assert(exit.model.some(([op,v])=>op==='strokeStyle'&&String(v).startsWith('rgba(170,211,216,')));
    else assert(shaded(exit.model));
    frame(1430,north+33);
    const coast=frame(1640,north+58);
    assert(mud(coast.ground).length>0,'planted feet leave dry-bank tracks beneath actors');
    assert(coast.ground.some(([op,value])=>op==='strokeStyle'&&String(value).startsWith('rgba(181,225,227,')));
    const protectedGround=frame(1700,null,{clearZones:[{x,y:north+35,r:95,objective:true}]});
    assert.equal(mud(protectedGround.ground).length,0,'tracks stay clear of objective beacons');
    assert.equal(mud(frame(5450,null).ground).length,0,'old prints fade out');
    const dry=frame(7060,north+58);
    assert(!shaded(dry.model),'fur and clothing dry in place');
    const fresh=frame(7100,north+58,{id:'restarted'});
    assert(!shaded(fresh.model));
    assert.equal(mud(fresh.ground).length,0);
    const inactive=frame(7200,north-65,{id:'inactive',riverCrossing:false});
    assert(!shaded(inactive.model),'inactive or preview scenes do not soak actors');
  }
});

test('the second water body wets swimmers while paved banks and dry bridges stay distinct',()=>{
  const river=waterTerrain.river(2000,1800,[500]);
  const pond={kind:'pond',x:500,y:620,rx:180,ry:120,rot:.1};
  const puddle={kind:'puddle',x:500,y:280,rx:32,ry:18};
  const {ctx,calls}=canvas(true,360);
  const view={x:240,y:205,w:540,h:1320};
  const waterZones=[river,pond,puddle];
  const soaked=()=>calls.some(([op,offset,tone])=>op==='colorStop'&&offset===.45&&String(tone).startsWith('rgb('));
  function pose(now,y,id='pond'){
    art.beginTerrainReactions(ctx,{id,now,view,waterZones,riverCrossing:true,directionalActors:true});
    art.drawTerrainPath(ctx,[[280,820],[730,820]],160,{surface:'paved'});
    calls.length=0;
    if(y!=null)art.drawSoldier(ctx,{id:'agent',x:500,y,face:Math.PI/2},{phase:.2,blend:.8,moveX:0,moveY:1});
    const wet=soaked();
    const clips=calls.filter(([op])=>op==='clip').length;
    calls.length=0;
    art.drawRiverCrossingGround(ctx);
    const paved=calls.some(([op,tone])=>op==='fillStyle'&&String(tone).startsWith('rgba(30,52,60,'));
    const mud=calls.some(([op,tone])=>op==='fillStyle'&&String(tone).startsWith('rgba(57,40,27,'));
    art.endTerrainReactions(ctx);
    return {wet,clips,paved,mud};
  }
  assert.equal(pose(1000,puddle.y).wet,false);
  assert.equal(pose(1200,river.y,'bridge').wet,false);
  assert.equal(pose(1500,700).wet,true);
  assert(pose(1610,722).clips>0,'the pond uses the same shallow-water pose');
  assert.equal(pose(1730,755).wet,true);
  assert.equal(pose(1980,788).wet,true);
  const tracks=pose(2150,803);
  assert(tracks.paved&&!tracks.mud,JSON.stringify(tracks));
  assert.deepEqual(pose(6200,null),{wet:false,clips:0,paved:false,mud:false});
});

test('shelter and boat boarding preserve a wet civilian while they leave the river',()=>{
  const {waterZones}=require('./chapter-maps').forMission(48),river=waterZones[0];
  const {ctx,calls}=canvas(true,360),x=1800,bank=waterTerrain.banks(river,x);
  const civilian={id:'boat-passenger',look:'medic',x,y:bank.top+70,alive:true};
  const view={x:x-240,y:bank.top-230,w:520,h:540};
  art.beginTerrainReactions(ctx,{id:'board',now:1200,view,waterZones,riverCrossing:true});
  art.drawCivilian(ctx,civilian);
  const tinted=()=>calls.some(([op,,color])=>op==='colorStop'&&String(color).startsWith('rgb('));
  const arrival={x,y:bank.top-50,alpha:1,blend:.48,phase:.2,relief:.51,now:1300};
  calls.length=0;
  art.drawShelterArrival(ctx,civilian,arrival);
  assert(tinted(),'the walking shelter animation keeps the wet uniform');
  calls.length=0;
  art.drawRescueBoatScene(ctx,{x,y:bank.center,angle:0},{river,now:1300,passengers:[{person:civilian,progress:.7}],moving:false});
  assert(tinted(),'boarding a dry boat deck does not instantly dry the passenger');
  art.endTerrainReactions(ctx);
});

test('Mission 44 shortens tiger tracks and droplets in Battery Saver',()=>{
  const {world,waterZones}=require('./chapter-maps').forMission(44),river=waterZones[0];
  const x=1810,y=waterTerrain.banks(river,x).bottom,view={x:x-250,y:y-215,w:520,h:550};
  function run(heavy){
    const {ctx,calls}=canvas(true,360);
    const stage=(now,place)=>{
      art.beginTerrainReactions(ctx,{id:'44',now,view,waterZones,riverCrossing:true,heavy});
      calls.length=0;
      art.drawStoryMapFoundation(ctx,{level:44,worldW:world.width,worldH:world.height,view,waterZones,heavy,now,routesEnabled:false,fieldsEnabled:false});
      const result=calls.slice();
      art.drawTiger(ctx,{id:'wet-tiger',x,y:place,hp:100},{walking:true,blend:.9,phase:.2,moveX:0,moveY:1});
      art.endTerrainReactions(ctx);
      return result;
    };
    stage(1000,y-85);stage(1110,y-22);stage(1220,y+9);
    const first=stage(1380,y+38);
    stage(1550,y+64);
    const later=stage(3300,y+85);
    return {drops:first.filter(([op,v])=>op==='strokeStyle'&&String(v).startsWith('rgba(181,225,227,')).length,
      prints:later.filter(([op,v])=>op==='fillStyle'&&String(v).startsWith('rgba(57,40,27,')).length};
  }
  const full=run(false),saver=run(true);
  assert(full.drops>saver.drops&&saver.drops>0);
  assert(full.prints>0&&saver.prints===0);
});

test('jungle foliage clears above swimming soldiers, civilians and tigers at phone width',()=>{
  const level=24,{waterZones,world}=require('./chapter-maps').forMission(level);
  const x=2028.69,y=waterTerrain.banks(waterZones[0],x).bottom-20;
  const view={x:x-180,y:y-190,w:360,h:520};
  function foreground(render){
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:'jungle-crossing',now:5000,view,waterZones,riverCrossing:true});
    art.drawStoryMapFoundation(ctx,{level,worldW:world.width,worldH:world.height,view,now:5000,canopy:true});
    const swimmer={id:'swimmer',x,y,hp:100,alive:true};
    render?.(ctx,swimmer,{walking:true,blend:.6,phase:4,scale:1});
    calls.length=0;
    art.drawCanopyForeground(ctx);
    art.endTerrainReactions(ctx);
    return calls.filter(([op,offset,color])=>op==='colorStop'&&offset===1&&color==='#194832').length;
  }
  const unchanged=foreground();
  assert(unchanged>0);
  for(const draw of [art.drawSoldier,art.drawCivilian,art.drawTiger])assert(foreground(draw)<unchanged);
});

test('Mountain Village Escort draws the existing ridge course and both ends of its dry bridge',()=>{
  const level=51,{waterZones,world}=require('./chapter-maps').forMission(level);
  const {route}=require('./mission-map-truth').scale(level,world.width,world.height);
  const {x,y,w,h}=waterZones[0].bridges[0],bridgeX=x+w/2;
  function paint(view,footingLevel,heavy=false){
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:level,now:5000,view,waterZones,footingLevel,heavy});
    art.drawStoryMapFoundation(ctx,{level,worldW:world.width,worldH:world.height,view,now:5000,heavy});
    art.endTerrainReactions(ctx);
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    return calls;
  }
  const view={x:1640,y:1000,w:480,h:500};
  const ridge=paint(view,51),routeMaterial=ridge.findIndex(([op,value])=>op==='strokeStyle'&&value==='#98866b');
  assert(routeMaterial>0);
  assert.deepEqual(ridge.slice(routeMaterial+2,routeMaterial+8),[['beginPath'],...route.map(({x,y},i)=>[i?'lineTo':'moveTo',x,y])]);
  assert(!paint(view,52).some(([op,value])=>op==='strokeStyle'&&value==='#98866b'));
  const approach=paint({x:bridgeX-180,y:y-140,w:360,h:500},51);
  assert(approach.some(([op,ax,ay,bx,by])=>op==='createLinearGradient'&&ax===bridgeX&&bx===bridgeX&&ay===y-230&&by===y));
  assert(approach.some(([op,ax,ay,bx,by])=>op==='createLinearGradient'&&ax===bridgeX&&bx===bridgeX&&ay===y+h&&by===y+h+230));
  assert(!waterTerrain.swimming(waterZones,bridgeX,y+h/2));
});

test('soldier, escort and tiger use different uphill and downhill poses while keeping their world anchors',()=>{
  const {waterZones,world}=require('./chapter-maps').forMission(51);
  const {route}=require('./mission-map-truth').scale(51,world.width,world.height);
  const x=(route[1].x+route[2].x)/2,y=(route[1].y+route[2].y)/2;
  const dx=route[2].x-route[1].x,dy=route[2].y-route[1].y,len=Math.hypot(dx,dy),phase=4.7;
  const [river]=waterZones,bridge=river.bridges[0],deck={x:bridge.x+bridge.w/2,y:bridge.y+bridge.h/2};
  function frame(draw,where,dir,footingLevel=51,options={}){
    const {ctx,calls}=canvas(true);
    const entity=Object.freeze({id:'hiker',...where,hp:100,face:0,alive:true,injured:true,following:true});
    art.beginTerrainReactions(ctx,{id:'ridge',now:5000,waterZones,footingLevel});
    const pose=draw(ctx,entity,{walking:true,blend:.85,phase,scale:1,facing:1,now:5000,moveX:dir*dx/len,moveY:dir*dy/len,...options});
    assert.equal(pose.x,where.x);
    assert.equal(pose.y,where.y);
    art.endTerrainReactions(ctx);
    return calls.filter(([,value])=>typeof value!=='object');
  }
  const ridge={x,y};
  for(const draw of [art.drawSoldier,art.drawCivilian,art.drawTiger]){
    const flat=frame(draw,ridge,1,0),up=frame(draw,ridge,1),down=frame(draw,ridge,-1);
    assert.notDeepEqual(up,flat);
    assert.notDeepEqual(down,flat);
    assert.notDeepEqual(up,down);
    assert.deepEqual(frame(draw,deck,1),frame(draw,deck,1,0));
    const ramp={x:deck.x,y:bridge.y-115},climbing={moveX:0,moveY:1};
    assert.notDeepEqual(frame(draw,ramp,1,51,climbing),frame(draw,ramp,1,0,climbing));
  }
  const attack={kind:'claw',startedAt:4850,resolveAt:5500};
  assert.deepEqual(frame(art.drawTiger,ridge,1,51,{now:5000,attack}),frame(art.drawTiger,ridge,1,0,{now:5000,attack}));
});

test('Arcade, Survival and mountain rescues draw usable terrain without adding blockers',()=>{
  const {missionDefinition}=require('./api/_lib/squad-session');
  const world={width:4800,height:2800};
  const options=[
    {kind:'Arcade',ridge:true,grid:'district',zones:[waterTerrain.river(4800,2800,[606,1806])]},
    {kind:'Survival',ridge:true,grid:'operation',zones:[waterTerrain.river(4800,2800,[1344,2592])]},
    ...['forest','ridge'].flatMap(route=>[1,2,3].map(stage=>{
      const model=missionDefinition({launchType:'expedition-squad',expedition:{id:'mountain-sos',route,stage}});
      return {kind:`Mountain SOS ${route} ${stage}`,ridge:true,grid:'trail',route:model.expeditionScene.path,peaks:model.expeditionScene.peaks,
        keepouts:[model.extraction,model.rescueHouse,...model.checkpoints],zones:model.waterZones};
    }))
  ];
  for(const {kind,zones,...site} of options){
    const {ctx,calls}=canvas(true,360),view={x:0,y:0,w:4800,h:2800};
    art.beginTerrainReactions(ctx,{id:kind,now:5000,footingSite:{...world,...site},waterZones:zones,view});
    art.drawFieldFooting(ctx,view,{heavy:true});
    const route=calls.findIndex(([op,ink])=>op==='strokeStyle'&&ink==='#98866b');
    assert(route>=0,kind);
    const stepEdges=calls.flatMap(([op,ink],i)=>op==='strokeStyle'&&ink==='#d0c5a9'?[calls.slice(i+5,i+10)]:[]);
    for(const edge of stepEdges)for(const [,x,y] of edge)assert(zones.every(zone=>!waterTerrain.contains(zone,x,y)),kind);
    if(!site.route)assert(stepEdges.length>=3,kind);
    const start=calls[route+3],end=calls[route+4];
    const pose={x:(start[1]+end[1])/2,y:(start[2]+end[2])/2,alive:true,hp:100,id:'terrain-hiker'};
    assert(art.nearFieldFooting(ctx,pose.x,pose.y,8),kind);
    const direction=Math.atan2(end[2]-start[2],end[1]-start[1]);
    const movement={blend:.8,phase:.25,moveX:Math.cos(direction),moveY:Math.sin(direction)};
    for(const draw of [art.drawSoldier,art.drawTiger,art.drawCivilian]){
      calls.length=0;
      const anchor=draw(ctx,pose,movement);
      assert.deepEqual([anchor.x,anchor.y],[pose.x,pose.y]);
    }
    art.drawMountainForeground(ctx);
    assert.deepEqual(art.routeBlockers({}),[]);
    art.endTerrainReactions(ctx);
  }
});

test('Mission 51 stone lips stay on the dry route and show at phone width in Battery Saver',()=>{
  const level=51,{waterZones,world}=require('./chapter-maps').forMission(level);
  function paint(footingLevel,heavy){
    const {ctx,calls}=canvas(true,360);
    const view={x:1300,y:970,w:2330,h:970};
    art.beginTerrainReactions(ctx,{id:level,now:5000,footingLevel,waterZones,view,heavy});
    art.drawStoryMapFoundation(ctx,{level,worldW:world.width,worldH:world.height,view,now:5000,heavy});
    art.endTerrainReactions(ctx);
    return calls.flatMap(([op,value],i)=>op==='strokeStyle'&&value==='#d0c5a9'?[calls.slice(i+5,i+10)]:[]);
  }
  const lips=paint(51,false);
  assert.equal(lips.length,6);
  assert.deepEqual(paint(51,true),lips);
  assert.deepEqual(paint(52,false),[]);
  for(const edge of lips)for(const [op,x,y] of edge){
    assert(op==='moveTo'||op==='lineTo');
    assert(waterZones.every(zone=>!waterTerrain.contains(zone,x,y)));
  }
});

test('boots and paws react to each stone lip and tigers brace only on the downhill landing',()=>{
  const level=51,{waterZones,world}=require('./chapter-maps').forMission(level);
  const {route}=require('./mission-map-truth').scale(level,world.width,world.height);
  const start=route[2],end=route[3],dx=end.x-start.x,dy=end.y-start.y,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
  const point=(off,side)=>({x:start.x+dx*.56+ux*off-uy*side,y:start.y+dy*.56+uy*off+ux*side});
  function pose(render,off,side,dir,attack){
    const entity=Object.freeze({id:'traveler',...point(off,side),alive:true,injured:true,following:true,hp:150});
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:level,now:5000,footingLevel:level,waterZones});
    const anchor=render(ctx,entity,{walking:true,blend:.88,phase:0,scale:1,facing:dir,face:dir===1?0:Math.PI,
      moveX:ux*dir,moveY:uy*dir,now:5000,attack});
    assert.deepEqual([anchor.x,anchor.y],[entity.x,entity.y]);
    art.endTerrainReactions(ctx);
    return calls;
  }
  const ankles=(calls,color)=>calls.flatMap(([op,value],i)=>op==='strokeStyle'&&value===color&&calls[i+1][1]>=6?[calls[i+7][2]]:[]);
  for(const [draw,ink] of [[art.drawSoldier,'#263d32'],[art.drawCivilian,'#23343a']]){
    const early=ankles(pose(draw,-24,-25,1),ink).slice(0,2);
    const lip=ankles(pose(draw,-11,-25,1),ink).slice(0,2);
    assert.equal(lip.length,2);
    assert(lip.every(Number.isFinite));
    assert(lip.some((y,i)=>Math.abs(y-early[i])>1));
  }
  const pitch=calls=>calls.find(([op])=>op==='rotate')?.[1]||0;
  const down=pose(art.drawTiger,-19,-25,1),before=pose(art.drawTiger,-41,-25,1),up=pose(art.drawTiger,-19,-25,-1);
  assert(pitch(down)>pitch(before)+.04);
  assert(pitch(up)<0);
  const warning=pose(art.drawTiger,-19,-25,1,{kind:'claw',startedAt:4880,resolveAt:5900});
  assert.equal(pitch(warning),0);
});

test('Mission 51 trail shoulders link to the walkable floor and never mark decorative rock as a closure',()=>{
  const level=51,{waterZones,world}=require('./chapter-maps').forMission(level);
  const {ctx,calls}=canvas(true,360);
  const view={x:1300,y:970,w:2500,h:970};
  art.beginTerrainReactions(ctx,{id:level,now:5000,footingLevel:level,waterZones,view});
  art.drawStoryMapFoundation(ctx,{level,worldW:world.width,worldH:world.height,view,now:5000});
  art.drawMountainForeground(ctx);
  art.endTerrainReactions(ctx);
  const mouths=calls.flatMap(([op,ink],i)=>op==='strokeStyle'&&ink==='#91836a'?[calls.slice(i+3,i+6)]:[]);
  assert(mouths.length>=5);
  for(const mouth of mouths){
    assert.deepEqual(mouth.map(([op])=>op),['moveTo','lineTo','lineTo']);
    for(const [,x,y] of mouth)assert(waterZones.every(zone=>!waterTerrain.contains(zone,x,y)));
  }
  assert(!calls.some(([op,ink])=>op==='strokeStyle'&&ink==='#fb923c'));
  assert.deepEqual(art.routeBlockers({missionTwists:{}}),[]);
});

test('ridge rock faces cut down around the real actor positions and objective labels on small phones',()=>{
  const level=51,{waterZones,world}=require('./chapter-maps').forMission(level);
  const view={x:1695,y:1100,w:350,h:340};
  function foreground({render,objective,cssWidth=360,footingLevel=level}={}){
    const {ctx,calls}=canvas(true,cssWidth);
    art.beginTerrainReactions(ctx,{id:level,now:5000,footingLevel,waterZones,view});
    art.drawStoryMapFoundation(ctx,{level,worldW:world.width,worldH:world.height,view,now:5000,clearZones:objective?[objective]:[]});
    render?.(ctx,{id:'actor',x:1814,y:1220,hp:150,alive:true},{scale:1,now:5000});
    calls.length=0;
    art.drawMountainForeground(ctx);
    art.endTerrainReactions(ctx);
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    return calls;
  }
  const faces=calls=>calls.filter(([op,x,y])=>op==='createLinearGradient'&&x===-100&&y===-125).length;
  const holes=calls=>calls.filter(([op,mode])=>op==='clip'&&mode==='evenodd').length;
  assert.equal(faces(foreground({footingLevel:52})),0);
  const empty=foreground();
  assert.equal(faces(empty),1);
  assert.equal(holes(empty),0);
  for(const render of [art.drawSoldier,art.drawCivilian,art.drawTiger]){
    const phone=foreground({render});
    assert.equal(faces(phone),1);
    assert.equal(holes(phone),1);
    const clip=phone.findIndex(([op,mode])=>op==='clip'&&mode==='evenodd');
    assert(phone[clip-1][0]==='ellipse'&&phone[clip-1][1]===1814);
    const wide=foreground({render,cssWidth:900});
    assert.equal(faces(wide),2);
    assert.equal(holes(wide),1);
  }
  const objective={x:1800,y:1220,r:80,objective:true};
  const overlap=foreground({render:art.drawCivilian,objective});
  assert.equal(holes(overlap),2,'overlapping actor and objective cutaways stay protected');
});

test('phone-width Mission 51 draws rock cutaways before actual Co-op attack warning labels',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const {waterZones,world}=require('./chapter-maps').forMission(51),snapshot=crowdedSnapshot();
  Object.assign(snapshot,{world,waterZones,storyMissionLevel:51,mission:{level:51,mapTheme:'industrial'}});
  snapshot.players[0]={...snapshot.players[0],x:1775,y:1220};
  const tiger={...snapshot.tigers[1],captured:false,defeated:false,hp:150,x:1824,y:1210};
  tiger.attackWarnings=[{kind:'bite',startedAt:99500,resolveAt:101500,x:1775,y:1220,tigerX:tiger.x,tigerY:tiger.y,targetUserId:snapshot.viewerId}];
  snapshot.tigers=[tiger];
  snapshot.civilians=[{...snapshot.civilians[0],x:1836,y:1227}];
  const h=createHarness({snapshot}),order=[],renderer=h.ctx.TigerStrikeBattlefieldRenderer;
  const arena=h.element('squadArena');
  arena.getBoundingClientRect=()=>({left:0,top:0,width:360,height:620});
  for(const fn of ['drawCivilian','drawTiger','drawMountainForeground']){
    const draw=renderer[fn];
    renderer[fn]=(...args)=>{order.push(fn);return draw(...args);};
  }
  const reactions=h.ctx.TigerCombatReactions;
  h.ctx.TigerCombatReactions={...reactions,drawWarning(...args){
    assert(args.at(-1).uiScale>1);
    order.push('warning');
    return reactions.drawWarning(...args);
  }};
  h.qa.drawArena();
  assert(order.indexOf('drawCivilian')>=0&&order.indexOf('drawTiger')>=0);
  assert(order.indexOf('drawMountainForeground')>order.indexOf('drawTiger'));
  assert(order.indexOf('warning')>order.indexOf('drawMountainForeground'));
  assert.equal(h.stats().depth,0);
});

test('Mountain Edge rollout follows all nine mission routes and keeps vehicle and landing areas clear of steps',()=>{
  const maps=require('./chapter-maps'),truth=require('./mission-map-truth'),server=require('./api/_lib/squad-session');
  for(let level=52;level<=60;level++){
    const {waterZones,world}=maps.forMission(level),{route,landmarks}=truth.scale(level,world.width,world.height);
    const mission=server.missionDefinition({launchType:'shared-story',storyMissionLevel:level}),road=level===55||level===56;
    const view={x:500,y:490,w:4200,h:1880};
    const {ctx,calls}=canvas(true,360);
    art.beginTerrainReactions(ctx,{id:level,now:5000,footingLevel:level,waterZones,view});
    art.drawStoryMapFoundation(ctx,{level,worldW:world.width,worldH:world.height,view,now:5000});
    art.drawMountainForeground(ctx);
    art.endTerrainReactions(ctx);
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length,level);
    const lane=calls.findIndex(([op,value])=>op==='strokeStyle'&&value===(road?'#87775e':'#98866b'));
    assert(lane>=0,level);
    assert.deepEqual(calls.slice(lane+3,lane+3+route.length),route.map(({x,y},i)=>[i?'lineTo':'moveTo',x,y]),level);
    const lips=calls.flatMap(([op,ink],i)=>op==='strokeStyle'&&ink==='#d0c5a9'?[calls.slice(i+5,i+10)]:[]);
    assert.equal(lips.length,6,level);
    const openings=calls.filter(([op,value])=>op==='strokeStyle'&&value==='#91836a');
    assert(openings.length>=4,level);
    assert(calls.some(([op,x,y])=>op==='createLinearGradient'&&x===-100&&y===-125),level);
    const pathDistance=(x,y)=>{
      return Math.min(...route.slice(1).map((b,i)=>{
        const a=route[i],dx=b.x-a.x,dy=b.y-a.y;
        const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
        return Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
      }));
    };
    for(const edge of lips)for(const [,x,y] of edge){
      assert(waterZones.every(zone=>!waterTerrain.contains(zone,x,y)),level);
      assert(Math.abs(x-world.width*.52)>48&&Math.abs(y-world.height*.48)>54,level);
      assert(!road||pathDistance(x,y)>79,level);
      if(level===58)for(const landing of [mission.extraction,landmarks.find(p=>p.type==='helicopter')]){
        assert(Math.hypot(x-landing.x,y-landing.y)>190,level);
      }
    }
  }
});

test('a phone-sized Whiteout Patrol draws snow behind the actors and warnings above the ridge',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const {waterZones,world}=require('./chapter-maps').forMission(57),snapshot=crowdedSnapshot();
  Object.assign(snapshot,{world,waterZones,storyMissionLevel:57,mission:{level:57,mapTheme:'industrial',snowstormIntensity:.78}});
  snapshot.players[0]={...snapshot.players[0],x:1635,y:1210};
  const tiger={...snapshot.tigers[1],captured:false,defeated:false,hp:150,x:1690,y:1210};
  tiger.attackWarnings=[{kind:'pounce',startedAt:99500,resolveAt:101500,x:1635,y:1210,tigerX:tiger.x,tigerY:tiger.y,targetUserId:snapshot.viewerId}];
  snapshot.tigers=[tiger];
  snapshot.civilians=[];
  const h=createHarness({snapshot}),order=[],renderer=h.ctx.TigerStrikeBattlefieldRenderer,arena=h.element('squadArena');
  arena.getBoundingClientRect=()=>({left:0,top:0,width:360,height:620});
  const ctx=arena.getContext();
  const recorder=new Proxy(ctx,{set(target,key,value){
    if(key==='fillStyle'&&String(value).startsWith('rgba(226,232,240,0.507'))order.push('snow');
    return Reflect.set(target,key,value);
  }});
  arena.getContext=()=>recorder;
  for(const fn of ['drawTiger','drawMountainForeground']){
    const draw=renderer[fn];
    renderer[fn]=(...args)=>{order.push(fn);return draw(...args);};
  }
  const encounters=h.ctx.TigerEncounters;
  h.ctx.TigerEncounters={...encounters,drawWarning(...args){
    assert(args.at(-1).uiScale>1);
    order.push('warning');
    return encounters.drawWarning(...args);
  }};
  h.qa.drawArena();
  assert.deepEqual(order,['snow','drawTiger','drawMountainForeground','warning']);
  assert.equal(h.stats().depth,0);
});

test('wildlife truck keeps its two cage mounts aligned to the deck and dust on dry ground',()=>{
  const pose={x:510,y:300,angle:0,at:1000,distance:160,speed:130,steer:.5,brake:0,
    marks:Array.from({length:7},(_,i)=>({x:415+i*14,y:300,angle:0,t:730+i*34}))};
  function paint(width,changes={},world={}){
    const {ctx,calls}=canvas(true,width);
    const view={x:0,y:0,w:1000,h:800};
    art.beginTerrainReactions(ctx,{id:'convoy',view,waterZones:world.waterZones||[]});
    art.drawRainPuddles(ctx,view,{weather:world.weather});
    if(world.road)art.drawTerrainPath(ctx,[[0,300],[1000,300]],110,{surface:world.road});
    calls.length=0;
    const model=art.drawCorridorTruck(ctx,{...pose,...changes},{scale:1.35});
    assert.equal(calls.filter(c=>c[0]==='save').length,calls.filter(c=>c[0]==='restore').length);
    const dust=calls.filter(c=>c[0]==='fillStyle'&&String(c[1]).startsWith('rgba(204,176,126,'));
    return {model,dust,calls};
  }
  const desktop=paint(960,{}, {road:'dirt'}),phone=paint(360,{}, {road:'dirt'});
  assert.equal(desktop.model.cargo.length,2);
  assert(desktop.model.cargo[0].x<desktop.model.cargo[1].x);
  assert(desktop.dust.length>phone.dust.length&&phone.dust.length>0);
  const turned=paint(360,{angle:Math.PI/2});
  assert(Math.abs(turned.model.cargo[0].x-turned.model.cargo[1].x)<.01);
  assert(turned.model.cargo[0].y<turned.model.cargo[1].y);
  const paused=paint(360,{speed:0,brake:.88,marks:[]});
  assert(paused.calls.some(row=>row[0]==='strokeStyle'&&row[1]==='#fc8e6b'));
  assert.equal(paused.dust.length,0);
  const bridge={kind:'river',x:500,y:300,rx:500,ry:100,bridges:[{x:300,y:200,w:300,h:200}]};
  assert.equal(paint(360,{}, {waterZones:[bridge]}).dust.length,0);
  assert.equal(paint(360,{}, {road:'paved'}).dust.length,0);
  // The first generated puddle rim is drawn as an ellipse centered on its actual world footprint.
  const wet=canvas(true,360),view={x:0,y:0,w:230,h:210};
  art.beginTerrainReactions(wet.ctx,{id:'rain',view});
  art.drawRainPuddles(wet.ctx,view,{weather:'rain'});
  const [,px,py]=wet.calls.find(row=>row[0]==='ellipse');
  wet.calls.length=0;
  art.drawCorridorTruck(wet.ctx,{...pose,x:px+70,y:py-23,marks:[{x:px+47,y:py-23,t:910,angle:0}]});
  const clip=wet.calls.findIndex(row=>row[0]==='clip');
  assert(clip>=0&&wet.calls.some((row,i)=>i>clip&&row[0]==='strokeStyle'&&String(row[1]).startsWith('rgba(201,235,234,')));
  assert(!wet.calls.some(row=>row[0]==='fillStyle'&&String(row[1]).startsWith('rgba(204,176,126,')));
});

test('road extraction accelerates, settles on its lane and sprays only on wet ground',()=>{
  const start={x:160,y:278,angle:0},end={x:820,y:326},now=2400;
  const pose=t=>art.roadVehiclePose(start,end,t,{now,duration:3000});
  assert.equal(pose(0).x,start.x);
  assert.equal(pose(0).speed,0);
  assert.equal(pose(1).x,end.x);
  assert.equal(pose(1).speed,0);
  assert(pose(.2).x<start.x+(end.x-start.x)*.2);
  assert(pose(.17).steer>0);
  assert(pose(.65).brake>0);
  const motion=pose(.6);
  assert(motion.marks.every(mark=>mark.distance<=motion.distance));
  const spray=(width,weather)=>{
    const {ctx,calls}=canvas(true,width),view={x:0,y:0,w:1060,h:640};
    art.beginTerrainReactions(ctx,{id:'extract',view,now});
    art.drawTerrainPath(ctx,[[0,270],[1060,351]],140,{surface:'paved'});
    art.drawRainPuddles(ctx,view,{weather,roadKeepout:()=>true});
    calls.length=0;
    art.drawBoardingTransport(ctx,{type:'truck',...motion},{now,roadPose:motion,open:1,moving:true,livery:'extraction'});
    assert.equal(calls.filter(row=>row[0]==='save').length,calls.filter(row=>row[0]==='restore').length);
    art.endTerrainReactions(ctx);
    return calls.filter(([op,value])=>op==='strokeStyle'&&String(value).startsWith('rgba(164,208,220,')).length;
  };
  assert.equal(spray(960,'clear'),0);
  assert(spray(960,'storm')>spray(360,'storm')&&spray(360,'storm')>0);
});

test('Storm Extraction uses the marked rescue helicopter and Convoy Rescue plays a road departure',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const {missionDefinition}=require('./api/_lib/squad-session');
  for(const launchType of ['storm-extraction','convoy-rescue']){
    const model=missionDefinition({launchType}),snapshot=crowdedSnapshot();
    const ex=model.extraction,world=model.world;
    Object.assign(snapshot,{launchType,storyMissionLevel:0,extraction:ex,world,waterZones:[waterTerrain.river(world.width,world.height)],status:'active'});
    snapshot.mission={...snapshot.mission,extractionType:model.extractionType};
    snapshot.players.forEach(p=>Object.assign(p,{x:ex.x,y:ex.y}));
    const h=createHarness({snapshot}),artwork=h.ctx.TigerStrikeBattlefieldRenderer,calls=[];
    const draw=artwork.drawBoardingTransport;
    artwork.drawBoardingTransport=(ctx,vehicle,options)=>{calls.push({vehicle,options});return draw(ctx,vehicle,options);};
    h.qa.drawArena();
    if(launchType==='storm-extraction'){
      assert(calls.some(({vehicle,options})=>vehicle.type==='helicopter'&&vehicle.y<ex.y&&options.approaching));
      h.setClock(h.clock()+2700);
      h.qa.drawArena();
      const landed=calls.at(-1);
      assert.equal(landed.vehicle.y,ex.y);
      assert(landed.options.landingGear>0&&landed.options.rotorWash.strength>0);
    }
    snapshot.status='complete';
    h.qa.drawExpeditionDeparture(.83);
    const {vehicle,options}=calls.at(-1);
    if(launchType==='storm-extraction')assert(vehicle.y<ex.y&&options.rotorWash);
    else assert(vehicle.type==='truck'&&options.roadPose.speed>0&&options.open===0);
  }
});

test('River Gate boat accelerates within the channel and keeps its wake on the water plane',()=>{
  const river=waterTerrain.river(4800,2800,[2400,4100]),start=3510;
  const boat=Object.freeze({x:start,y:waterTerrain.banks(river,start).center,endX:4520});
  const pose=t=>art.rescueBoatDeparturePose(boat,river,t);
  let previous=pose(0),signedTurns=new Set();
  assert.equal(previous.speed,0);assert.equal(previous.x,boat.x);assert.equal(previous.y,boat.y);
  for(let i=1;i<=100;i++){
    const current=pose(i/100);
    assert(current.x>previous.x&&current.speed>=previous.speed);
    assert(waterTerrain.contains({...river,bridges:[]},current.x,current.y));
    signedTurns.add(Math.sign(current.turn));
    previous=current;
  }
  assert.equal(previous.x,boat.endX);
  assert(pose(.07).x-start<(boat.endX-start)*.07);
  assert(signedTurns.has(-1)&&signedTurns.has(1),'the river bends in both directions');
  const paint=(progress,{now=2000,cssWidth=900,reducedMotion=false}={})=>{
    const {ctx,calls}=canvas(true,cssWidth);
    const p=pose(progress);
    art.drawRescueBoatScene(ctx,p,{now,river,reducedMotion,moving:progress>0,deckhand:true,
      passengers:[{person:{look:'doctor',skin:'#a07560',secured:true},progress:1}]});
    assert.equal(calls.filter(c=>c[0]==='save').length,calls.filter(c=>c[0]==='restore').length);
    const body=calls.findIndex(([op])=>op==='transform');
    const wake=calls.slice(0,body).filter(([op,...args])=>op==='quadraticCurveTo'&&args[2]<-70);
    return {calls,wake,body};
  };
  const still=paint(0),slow=paint(.16),fast=paint(.51),phone=paint(.51,{cssWidth:360});
  assert.equal(still.wake.length,0);
  const spread=frame=>Math.max(...frame.wake.map(([, , , ,y])=>Math.abs(y)));
  assert(spread(fast)>spread(slow)+10);
  assert(phone.wake.length<fast.wake.length);
  assert(fast.calls.slice(0,fast.body).some(([op,rule])=>op==='clip'&&rule==='evenodd'),'foam respects bridge decks');
  const later=paint(.51,{now:2600});
  assert.deepEqual(fast.wake,later.wake,'foam follows the route and speed independently of the hull bob');
  assert.notDeepEqual(fast.calls.slice(fast.body-2,fast.body),later.calls.slice(later.body-2,later.body));
  assert.notEqual(fast.calls[fast.body][3],0,'the moving craft banks into the bend');
  const quiet=paint(.51,{reducedMotion:true}),quietLater=paint(.51,{now:2600,reducedMotion:true});
  const transforms=frame=>frame.calls.filter(([op])=>['translate','rotate','transform'].includes(op));
  assert.deepEqual(transforms(quiet),transforms(quietLater),'reduced motion keeps the hull and embarked passengers steady');
  assert.deepEqual(quiet.wake,quietLater.wake);
  assert(fast.calls.some(([op,value])=>op==='fillStyle'&&value==='#a07560'));
});

test('river boats leave either bank without running beyond the water and ferries settle at both landings',()=>{
  const river=require('./chapter-maps').forMission(48).waterZones[0];
  for(const x of [152,4670]){
    const dock=waterTerrain.boatPlacement(river,{x,y:700}),start=art.rescueBoatDeparturePose(dock,river,0);
    assert.equal(start.y,dock.y);
    const end=art.rescueBoatDeparturePose(dock,river,1);
    assert.equal(Math.sign(end.x-start.x),x<200?1:-1);
    assert.equal(Math.sign(Math.cos(end.angle)),Math.sign(end.x-start.x));
    for(let i=0;i<=20;i++){
      const pose=art.rescueBoatDeparturePose(dock,river,i/20);
      assert(waterTerrain.contains({...river,bridges:[]},pose.x,pose.y));
    }
  }
  const from={x:2100,y:waterTerrain.banks(river,2100).top+35},to={x:2100,y:waterTerrain.banks(river,2100).bottom-35};
  const ferry={boatFrom:from,boatTo:to},at=t=>art.rescueFerryPose(ferry,t);
  assert.equal(at(0).y,from.y);assert.equal(at(1).y,to.y);
  assert.equal(at(0).speed,0);assert.equal(at(1).speed,0);assert.equal(at(.5).speed,1);
  assert(at(.07).travel<(to.y-from.y)*.07);
  assert.equal(at(.5).angle,Math.PI/2);
  const pier=river.bridges[0],x=pier.x+pier.w/2,y=pier.y+pier.h/2;
  const {ctx,calls}=canvas(true,360);
  assert.equal(art.drawRescueBoatScene(ctx,{x,y,speed:1,travel:200,angle:0},{river}),false);
  assert(calls.some(([op,rule])=>op==='clip'&&rule==='evenodd'));
  assert(!calls.some(([op])=>op==='transform'),'the hull is covered while foam outside the deck can still be drawn');
});

test('Co-op Story Mission 48 draws the boat beneath actors and phone-sized warnings, then shows its completed departure',()=>{
  const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
  const plan=require('./chapter-maps').forMission(48),river=plan.waterZones[0];
  const extraction=waterTerrain.boatPlacement(river,{x:4410,y:700});
  const {x,y}=extraction,snapshot=crowdedSnapshot();
  Object.assign(snapshot,{storyMissionLevel:48,world:plan.world,waterZones:plan.waterZones,extraction:{x,y,r:110}});
  Object.assign(snapshot.mission,{level:48,extractionType:'boat'});
  snapshot.players.forEach((p,i)=>Object.assign(p,{x:x-25-i*40,y:y-60}));
  snapshot.civilians=[{...snapshot.civilians[0],x:x-120,y:y-62}];
  snapshot.tigers=[{...snapshot.tigers[0],x:x+110,y:y-68,attackWarnings:[{kind:'pounce',startedAt:99000,resolveAt:101500}]}];
  const h=createHarness({snapshot}),renderer=h.ctx.TigerStrikeBattlefieldRenderer;
  const arena=h.element('squadArena'),order=[],frames=[];
  arena.getBoundingClientRect=()=>({left:0,top:0,width:360,height:620});
  for(const [name,tag] of [['drawRescueBoatScene','boat'],['drawCivilian','civilian'],['drawTiger','tiger']]){
    const draw=renderer[name];
    renderer[name]=(...args)=>{order.push(tag);if(tag==='boat')frames.push(args.slice(1));return draw(...args);};
  }
  h.ctx.TigerEncounters={...h.ctx.TigerEncounters,drawWarning(_ctx,_tiger,_warning,_now,options){
    assert(options.uiScale>1.1);
    order.push('warning');
  }};
  h.qa.drawArena();
  assert(order.indexOf('boat')>=0&&order.indexOf('boat')<order.indexOf('civilian')&&order.indexOf('boat')<order.indexOf('tiger'));
  assert.equal(order.at(-1),'warning');
  assert.equal(frames[0][0].y,y);
  snapshot.status='complete';snapshot.extractionReadyIds=snapshot.players.map(p=>p.userId);
  snapshot.civilians[0].secured=true;
  h.qa.render();
  assert.match(h.element('squadBody').innerHTML,/Rescue boat carrying the survivors downriver/);
  h.qa.drawExpeditionDeparture(1);
  const [pose,options]=frames.at(-1);
  assert(pose.x<x&&pose.speed===1&&waterTerrain.contains(river,pose.x,pose.y));
  assert.equal(options.passengers.length,1);
  assert.equal(options.crew.length,2);
  assert.equal(h.stats().depth,0);
});

test('helicopter struts compress over grounded skids, with localized wash that clears at altitude',()=>{
  const pad={x:340,y:315},scale=1.3,now=2400;
  const at=(elapsed,quiet=false)=>art.helicopterLandingPose(pad,elapsed,{scale,now,quiet});
  const arriving=at(780),contact=at(1320),compress=at(1475),rest=at(1900);
  assert(arriving.vehicle.y<pad.y&&arriving.approaching&&arriving.landingGear===0);
  assert.equal(contact.vehicle.y,pad.y);
  assert(compress.landingGear>rest.landingGear&&compress.approaching);
  assert(!rest.approaching&&rest.landingGear===.35);
  assert(at(1475,true).landingGear<compress.landingGear&&at(1475,true).rotorWash.strength<compress.rotorWash.strength);
  const launch=altitude=>art.helicopterTakeoffPose(pad,{x:pad.x,y:pad.y-altitude,scale,now,spool:1,quiet:false});
  assert(launch(8).rotorWash.strength>launch(75).rotorWash.strength);
  assert.equal(launch(160).rotorWash.strength,0);
  assert.equal(launch(160).landingGear,0);
  function paint(pose,width,{surface='dirt',wet=false}={}){
    const {ctx,calls}=canvas(true,width);
    const view={x:0,y:0,w:680,h:620};
    art.beginTerrainReactions(ctx,{id:'landing',view});
    art.drawTerrainPath(ctx,[[0,pad.y+31*scale],[680,pad.y+31*scale]],290,{surface});
    if(wet)art.drawRainPuddles(ctx,view,{weather:'rain'});
    calls.length=0;
    const {vehicle,...options}=pose;
    art.drawBoardingTransport(ctx,vehicle,{...options,now,scale});
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    const [, , bodyY]=calls.find(([op,x])=>op==='translate'&&x===vehicle.x);
    const stroke=calls.findIndex(([op,color])=>op==='strokeStyle'&&color==='#a1b5b4');
    const [, , skidY]=calls.slice(0,stroke).findLast(([op])=>op==='moveTo');
    const dust=calls.filter(([op,color])=>op==='strokeStyle'&&String(color).startsWith('rgba(215,187,143,'));
    return {bodyY,skid:bodyY+skidY*scale,dust};
  }
  const loaded=paint(compress,960),settled=paint(rest,960),phone=paint(compress,360);
  assert(loaded.bodyY>settled.bodyY);
  assert(Math.abs(loaded.skid-settled.skid)<.0001);
  assert(loaded.dust.length>phone.dust.length&&phone.dust.length>0);
  assert.equal(paint(compress,360,{surface:'paved'}).dust.length,0);
  assert.equal(paint(compress,360,{wet:true}).dust.length,0);
  const grass=pose=>{
    const {ctx,calls}=canvas(true,360);
    art.drawGroundTexture(ctx,{x:40,y:120,w:620,h:470},{family:'forest',rotorWash:pose.rotorWash});
    return calls.filter(([op])=>op==='quadraticCurveTo');
  };
  assert.notDeepEqual(grass(compress),grass(arriving));
  assert.deepEqual(grass(launch(160)),grass({}));
});

test('riverside helicopter wash pushes expanding ripples off the bank, tones them down on phones, and fades aloft',()=>{
  const river={kind:'river',x:500,y:450,rx:500,ry:95,bridges:[{x:601,y:363,w:80,h:200}]};
  const pad={x:530,y:268};
  const landing=art.helicopterLandingPose(pad,1400,{scale:1.15,now:1620});
  const draw=(pose,{width=960,zones=[river],riverWash=true}={})=>{
    const {ctx,calls}=canvas(true,width);
    art.beginTerrainReactions(ctx,{id:'river-pad',view:{x:0,y:0,w:1000,h:820},waterZones:zones});
    art.drawBoardingTransport(ctx,pose.vehicle,{...pose,scale:1.15,now:1620,riverWash});
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    const ripples=calls.filter(([op,v])=>op==='strokeStyle'&&String(v).startsWith('rgba(179,234,224,'));
    const spray=calls.filter(([op,v])=>op==='fillStyle'&&String(v).startsWith('rgba(217,247,237,'));
    return {calls,ripples,spray};
  };
  const desktop=draw(landing),phone=draw(landing,{width:360});
  assert(desktop.ripples.length>phone.ripples.length&&phone.ripples.length>0);
  assert(desktop.spray.length>phone.spray.length&&phone.spray.length>0);
  const waterClip=desktop.calls.findIndex(([op])=>op==='clip');
  const bridgeClip=desktop.calls.findIndex(([op,rule])=>op==='clip'&&rule==='evenodd');
  const stroke=desktop.calls.indexOf(desktop.ripples[0]);
  const cabin=desktop.calls.findIndex(([op,v])=>op==='translate'&&v===pad.x);
  assert(waterClip>=0&&waterClip<bridgeClip&&bridgeClip<stroke&&stroke<cabin);
  const still=draw(art.helicopterLandingPose(pad,1400,{scale:1.15,quiet:true}));
  assert.equal(still.spray.length,0);
  assert.equal(draw(landing,{zones:[{...river,y:780}]}).ripples.length,0);
  assert.equal(draw(landing,{riverWash:false}).ripples.length,0);
  const high=art.helicopterTakeoffPose(pad,{x:620,y:pad.y-155,scale:1.15,spool:1,now:1620});
  assert.equal(draw(high).ripples.length,0);
});

for(const [level,landmarkId,count] of [[29,'boarding_zone',7],[58,'rescue_helicopter_boarding',5],[87,'air_evac_helicopter',9],[97,'final_evac_helicopter',4]]){
  test(`Mission ${level} lands at its marked dry pad in Co-op and keeps warnings above rotor wash`,()=>{
    const {missionDefinition}=require('./api/_lib/squad-session');
    const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
    const model=missionDefinition({launchType:'shared-story',storyMissionLevel:level});
    const ex=model.extraction,river=model.waterZones[0],landmark=model.mapTruthLandmarks.find(p=>p.id===landmarkId);
    assert.equal(ex.x,landmark.x);assert.equal(ex.y,landmark.y);
    assert(!waterTerrain.overlaps(river,{x:ex.x-ex.r,y:ex.y-ex.r,w:ex.r*2,h:ex.r*2}));
    assert.equal(model.rescueHouse.x,3975);assert.equal(model.rescueHouse.y,1871);
    const snapshot=crowdedSnapshot();
    Object.assign(snapshot,{storyMissionLevel:level,extraction:ex,rescueHouse:model.rescueHouse,waterZones:model.waterZones,world:model.world});
    Object.assign(snapshot.mission,{level,extractionType:'helicopter'});
    snapshot.players.forEach((p,i)=>Object.assign(p,{x:ex.x+i*38,y:ex.y}));
    snapshot.civilians=[{...snapshot.civilians[0],x:ex.x+38,y:ex.y+126}];
    snapshot.tigers=[{...snapshot.tigers[0],x:ex.x-80,y:ex.y+125,attackWarnings:[{kind:'pounce',startedAt:99000,resolveAt:101500}]}];
    const h=createHarness({snapshot}),renderer=h.ctx.TigerStrikeBattlefieldRenderer;
    h.element('squadArena').getBoundingClientRect=()=>({left:0,top:0,width:360,height:620});
    const order=[],flight=[];
    for(const [name,tag] of [['drawBoardingTransport','wash'],['drawCivilian','civilian'],['drawTiger','tiger']]){
      const draw=renderer[name];
      renderer[name]=(...args)=>{order.push(tag);if(tag==='wash')flight.push(args.slice(1));return draw(...args);};
    }
    h.ctx.TigerEncounters={...h.ctx.TigerEncounters,drawWarning(_ctx,_tiger,_warning,_now,options){
      assert(options.uiScale>1.1);order.push('warning');
    }};
    h.qa.drawArena();
    assert.equal(order[0],'wash');assert(order.includes('civilian')&&order.includes('tiger'));
    assert.equal(order.at(-1),'warning');
    assert(flight[0][1].approaching&&flight[0][0].y<ex.y);
    assert.equal(flight[0][1].open,0);
    h.setClock(h.clock()+2700);
    snapshot.objectivesReady=true;
    h.qa.drawArena();
    const [grounded,settled]=flight.at(-1);
    assert.equal(grounded.x,ex.x);assert.equal(grounded.y,ex.y);
    assert(settled.riverWash&&settled.rotorWash.strength>0);
    assert.equal(settled.open,1);
    snapshot.status='complete';snapshot.extractionReadyIds=snapshot.players.map(p=>p.userId);
    snapshot.civilians=model.civilians.map(person=>({...person,secured:true}));
    h.qa.drawExpeditionDeparture(.082);
    const [landing,options]=flight.at(-1);
    assert.equal(landing.x,ex.x);assert.equal(landing.y,ex.y);
    assert(options.rotorWash.strength>.5&&options.riverWash&&options.passengers.length===count+2);
    h.qa.drawExpeditionDeparture(1);
    assert.equal(flight.at(-1)[1].rotorWash.strength,0);
    assert.equal(h.stats().depth,0);
  });
}

test('the same trail gate draws a swinging leaf and says WALK THROUGH only when the passage clears',()=>{
  const map=require('./mission-map-truth'),world={width:4800,height:2800},gate=map.trailGate(1,world);
  const near=map.trailGatePoint(gate,0,70),far=map.trailGatePoint(gate,0,-70);
  const by=map.trailGatePoint(gate,115,70),past=map.trailGatePoint(gate,115,-70);
  function frame(now,record){
    const {ctx,calls}=canvas();
    art.drawTrailGate(ctx,gate,record,now,null,2);
    const label=calls.find(([op])=>op==='fillText')?.[1];
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
    return {label,art:calls.filter(([op])=>op==='lineTo')};
  }
  assert.equal(map.trailGate(2,world),null);
  const record={at:1000},closed=frame(1000,null),moving=frame(1360,record),open=frame(1720,record);
  assert.match(closed.label,/CLOSED/);
  assert.match(moving.label,/OPENING/);
  assert.match(open.label,/WALK THROUGH/);
  assert.notDeepEqual(closed.art,moving.art);
  assert.notDeepEqual(moving.art,open.art);
  assert.equal(map.trailGateStep(gate,false,by,past),past);
  assert.notDeepEqual(map.trailGateStep(gate,false,near,far),far);
  assert.equal(map.trailGateStep(gate,true,near,far),far);
  assert.equal(map.trailGatePhase({at:0},1720),1);
  const closing={at:2000,closing:true};
  assert.match(frame(2360,closing).label,/CLOSING/);
  assert.equal(map.trailGateClear(closing,2000),false);
  assert.match(frame(2720,closing).label,/CLOSED/);
  assert.notDeepEqual(map.trailGateStep(gate,map.trailGateClear(closing,2000),near,far),far);
});

test('Mission 1 supply crate uses the shared lid geometry and calm soldier reach pose',()=>{
  const crate={x:200,y:200};
  function draw(open){
    const {ctx,calls}=canvas();
    art.drawFieldCrate(ctx,crate,open);
    return calls.filter(([op])=>op==='lineTo');
  }
  assert.notDeepEqual(draw(0),draw(.5));
  assert.notDeepEqual(draw(.5),draw(1));
  const actor={x:175,y:220,face:0};
  const pose=art.fieldInteractionPose(actor,crate,1000,1380,'cache');
  assert(pose.strength>.9);
  assert.equal(art.fieldInteractionPose(actor,crate,1000,2000,'cache'),null);
  assert.equal(art.fieldInteractionPose({x:0,y:0},crate,1000,1380,'cache'),null);
  const idle=canvas(),reaching=canvas();
  art.drawSoldier(idle.ctx,actor);
  const marker=art.drawSoldier(reaching.ctx,actor,{interaction:pose});
  assert.deepEqual([marker.x,marker.y],[actor.x,actor.y]);
  assert.notDeepEqual(idle.calls,reaching.calls);
});
