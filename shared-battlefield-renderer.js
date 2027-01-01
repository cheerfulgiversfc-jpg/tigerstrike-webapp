(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./water-terrain'):root.TigerWaterTerrain,typeof module==='object'&&module.exports?require('./chapter-maps'):root.TigerChapterMaps,typeof module==='object'&&module.exports?require('./tiger-encounters'):root.TigerEncounters,typeof module==='object'&&module.exports?require('./mission-routes'):root.TigerMissionRoutes,typeof module==='object'&&module.exports?require('./field-operations'):root.TigerFieldOperations,typeof module==='object'&&module.exports?require('./vehicle-art'):root.TigerVehicleArt,typeof module==='object'&&module.exports?require('./mission-map-truth'):root.TigerStrikeMissionMapTruth,typeof module==='object'&&module.exports?require('./visible-gear'):root.TigerVisibleGear);
  if(typeof module==="object"&&module.exports)module.exports=api;
  if(root)root.TigerStrikeBattlefieldRenderer=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(waterTerrain,chapterMaps,encounters,routes,fields,vehicleArt,missionTruth,visibleGear){
  "use strict";

  const VERSION="18.62";
  const TAU=Math.PI*2;
  const defaultWeaponRig=Object.freeze({style:'carbine',muzzle:32,grip:18,trim:'#9aaea8',pitch:.80,part:'mag'});
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
  // World-space projection from light above and to the left.
  const SHADOW_X=.58,SHADOW_Y=.34;
  const shade=alpha=>`rgba(4,16,24,${alpha})`;

  function drawContactShadow(ctx,x,y,rx,ry,{height=0,alpha=1,contact=height<14}={}){
    const dx=height*SHADOW_X,dy=height*SHADOW_Y;
    const softness=clamp(height/150,0,1),fade=alpha*(1-softness*.52);
    ellipse(ctx,x+dx,y+dy,rx*(1+softness*.37),ry*(1+softness*.75),shade(.12*fade));
    ellipse(ctx,x+dx,y+dy,rx*.81,ry*.68,shade(.21*fade));
    if(contact)ellipse(ctx,x,y,rx*.64,ry*.40,shade(.18*alpha));
  }

  function drawStructureShadow(ctx,x,y,w,h,height,{alpha=.30,heavy=false,clearZones=[]}={}){
    const dx=height*SHADOW_X,dy=height*SHADOW_Y;
    if(!sceneryOpacity({x:x+w,y,w:dx+4,h:h+dy+4},clearZones))return;
    if(heavy)ctx.fillStyle=shade(alpha*.7);
    else{
      const falloff=ctx.createLinearGradient(x+w,y+h*.55,x+w+dx,y+h*.55+dy);
      falloff.addColorStop(0,shade(alpha));falloff.addColorStop(1,shade(0));ctx.fillStyle=falloff;
    }
    ctx.beginPath();ctx.moveTo(x+w,y+2);
    ctx.lineTo(x+w+dx,y+dy);ctx.lineTo(x+w+dx,y+h+dy);ctx.lineTo(x+dx,y+h+dy);
    ctx.lineTo(x,y+h);ctx.lineTo(x+w,y+h);ctx.closePath();ctx.fill();
  }

  // Linear ground stroke, eased airborne return. Pure presentation; no actor state.
  function contactStep(phase,amplitude=10,lift=4){
    const cycle=((Number(phase)||0)/TAU%1+1)%1;
    if(cycle<.6)return {offset:amplitude*(1-2*cycle/.6),lift:0,contact:1,settle:Math.max(0,1-cycle/.12)};
    const t=(cycle-.6)/.4,ease=t*t*(3-2*t);
    return {offset:amplitude*(-1+2*ease),lift:Math.sin(t*Math.PI)*lift,contact:0,settle:0};
  }
  function drawGroundShadow(ctx,x,y,width,scale=1,elevation=0,alpha=1){
    ctx.save();
    drawContactShadow(ctx,x,y+29*scale,(width+4)*scale,5.5*scale,{height:(7+elevation*24)*scale,alpha:clamp(alpha,0,1)});
    ctx.restore();
  }
  function drawFootContact(ctx,x,y,step,blend,width,worldX,worldY){
    if(blend<=.03)return;
    ellipse(ctx,x,y,width*(1-step.lift/12),1.3,`rgba(2,10,18,${.24*blend*(step.contact?1:.25)})`);
    if(!step.contact||step.settle<=0)return;
    const frame=activeTerrain(ctx);
    if(!frame||!frame.inView(worldX,worldY)||underObjective(frame,worldX,worldY,16))return;
    const surface=terrainAt(frame,worldX,worldY);
    const age=1-step.settle,alpha=step.settle*blend*(frame.soft?.5:1);
    if(surface==='puddle'||surface==='shallows'){
      ctx.strokeStyle=`rgba(201,235,234,${alpha*.58})`;ctx.lineWidth=1;
      ctx.beginPath();ctx.ellipse(x,y,width+age*10,1.5+age*3,0,0,TAU);ctx.stroke();
      if(!frame.heavy)for(const side of [-1,1]){
        ellipse(ctx,x+side*(width+age*8),y-Math.sin(age*Math.PI)*8,1.4,.8,`rgba(181,226,228,${alpha*.62})`);
      }
    }else if(!frame.wet&&(surface==='dirt'||surface==='grass'&&frame.soil.some(p=>
      ((worldX-p.x)/p.radius)**2+((worldY-p.y)/(p.radius*.65))**2<.52))){
      const puff=`rgba(189,159,115,${alpha*.37})`;
      ellipse(ctx,x+width+age*7,y-1-age*4,3+age*5,1.5+age*2,puff);
      if(!frame.heavy)ellipse(ctx,x-width-age*5,y-1-age*3,2+age*4,1+age*2,puff);
    }
  }

  // Canvas-local presentation state. World coordinates survive camera pans,
  // and a new mission cannot inherit an old field of bent grass.
  const terrainFrames=new WeakMap();
  const GRASS_CELL=58,GRASS_RECOVERY_MS=430;
  function beginTerrainReactions(ctx,{id,now=Date.now(),view,waterZones=[],heavy=false,riverCrossing=false,footingLevel=0,footingSite=null,directionalActors=false}={}){
    const previous=terrainFrames.get(ctx);
    const bends=previous&&previous.id===id?previous.bends:new Map();
    for(const [key,bend] of bends)if(now-bend.at>=GRASS_RECOVERY_MS||now<bend.at)bends.delete(key);
    const inView=view?(x,y)=>x>=view.x-32&&x<=view.x+view.w+32&&y>=view.y-32&&y<=view.y+view.h+32:()=>true;
    const crossingZones=riverCrossing?waterZones.filter(zone=>zone.kind==='river'||zone.kind==='pond'):[];
    const cssWidth=crossingZones.length?ctx.canvas?.clientWidth:0;
    const compactRiver=cssWidth>0&&cssWidth<=500;
    const riverActors=crossingZones.length?(previous?.id===id&&previous.riverActors?previous.riverActors:new Map()):null;
    const directions=directionalActors?(previous?.id===id&&previous.directions||new Map()):null;
    const riverTracks=crossingZones.length?(previous?.id===id&&previous.riverTracks||[]):null;
    terrainFrames.set(ctx,{active:true,id,now,inView,waterZones,crossingZones,riverActors,riverTracks,compactRiver,directions,footing:mountainFootingFor(footingLevel)||fieldFootingFor(footingSite,waterZones,previous?.footing),heavy:terrainDetailReduced({heavy}),
      soft:!!globalThis.TigerCombatFeel?.settings().reducedFlashes,bends,
      canopyBends:previous&&previous.id===id?previous.canopyBends:new Map(),
      canopyBranches:previous&&previous.id===id?previous.canopyBranches:new Map(),
      roads:[],soil:[],puddles:[],objectives:[],wet:false,urban:false});
  }
  function endTerrainReactions(ctx){
    const frame=terrainFrames.get(ctx);
    if(frame)frame.active=false;
  }
  function activeTerrain(ctx){
    const frame=terrainFrames.get(ctx);
    return frame?.active?frame:null;
  }
  function underObjective(frame,x,y,pad){
    return frame.objectives.some(p=>Math.abs(p.x-x)<=p.r+pad&&Math.abs(p.y-y)<=p.r+pad);
  }
  function terrainAt(frame,x,y){
    for(const zone of frame.waterZones){
      if(waterTerrain.onBridge(zone,x,y))return 'paved';
      const depth=waterTerrain.depth(zone,x,y);
      if(depth>0)return depth>.18?'water':'shallows';
    }
    if(!frame.puddlesUnderRoads&&frame.puddles.some(zone=>waterTerrain.contains(zone,x,y)))return 'puddle';
    for(const {ax,ay,dx,dy,width,material,minX,maxX,minY,maxY} of frame.roads){
      if(x<minX||x>maxX||y<minY||y>maxY)continue;
      const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1);
      if((x-ax-dx*t)**2+(y-ay-dy*t)**2<width*width)return material;
    }
    if(frame.puddlesUnderRoads&&frame.puddles.some(zone=>waterTerrain.contains(zone,x,y)))return 'puddle';
    return frame.urban?'paved':'grass';
  }
  function grassTuft(col,row){
    const index=col*173+row*317,n=seeded(index,43);
    return {index,n,x:(col+n*.84)*GRASS_CELL,y:(row+seeded(index,71)*.84)*GRASS_CELL};
  }
  function pressGrass(ctx,x,y,blend,dx,dy){
    const frame=activeTerrain(ctx);
    if(!frame||frame.urban||blend<=.06||!frame.inView(x,y)||underObjective(frame,x,y,16)||terrainAt(frame,x,y)!=='grass')return;
    const row=Math.floor(y/GRASS_CELL),col=Math.floor(x/GRASS_CELL);
    const reach=frame.heavy?35:48,variation=frame.soft?.6:1;
    for(let r=row-1;r<=row+1;r++)for(let c=col-1;c<=col+1;c++){
      const tuft=grassTuft(c,r),distance=Math.hypot(tuft.x-x,tuft.y-y);
      if(distance>=reach||underObjective(frame,tuft.x,tuft.y,10)||terrainAt(frame,tuft.x,tuft.y)!=='grass')continue;
      const key=`${c},${r}`,strength=(1-distance/reach)*blend*variation;
      const previous=frame.bends.get(key);
      if(previous&&strength<grassPressure(previous,frame.now))continue;
      if(frame.bends.size>=160&&!previous)continue;
      frame.bends.set(key,{at:frame.now,strength,lean:Math.abs(dx)>.18?dx:tuft.x<x?-1:1,flatten:.75+Math.abs(dy)*.25});
    }
  }
  function grassPressure(bend,now){
    return bend?bend.strength*Math.max(0,1-(now-bend.at)/GRASS_RECOVERY_MS)**2:0;
  }

  // Presentation-only clearance. Objectives reserve their whole marker/label
  // area; actors use a cutaway so walk-through background art cannot hide them.
  function sceneryOpacity(bounds,zones=[]){
    let alpha=1;
    for(const p of zones){
      if(!Number.isFinite(p?.x)||!Number.isFinite(p?.y))continue;
      const r=Math.max(0,Number(p.r)||0);
      if(p.x+r<bounds.x||p.x-r>bounds.x+bounds.w||p.y+r<bounds.y||p.y-r>bounds.y+bounds.h)continue;
      if(p.objective)return 0;
      alpha=.18;
    }
    return alpha;
  }

  // The same route shapes are consumed by Solo collision and its boundary art.
  // Water is a slowing surface, not a hard blocker, except an active flood.
  function routeBlockers(state={},now=Date.now(),includeGates=true){
    const out=[],tw=state.missionTwists||{};
    const add=(p,r,label)=>{if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))out.push({x:p.x,y:p.y,r:Math.max(0,Number(r)||0),label});};
    if(tw.bridge?.active&&now<Number(tw.bridge.until||0))add(tw.bridge,tw.bridge.r,'BRIDGE CLOSED');
    for(const it of state.mapInteractables||[]){
      if(it?.routeOpen===false&&(it.kind==='bridge'||includeGates&&it.kind==='gate'))add(it,it.kind==='bridge'?62:48,it.kind==='bridge'?'REPAIR BRIDGE':'OPEN GATE');
    }
    const flood=tw.worldEvent;
    if(flood?.active&&flood.type==='flooded_route'&&now<Number(flood.until||0))add(flood,flood.r,'FLOODED • ROUTE CLOSED');
    return out;
  }

  function drawCollisionBoundary(ctx,shape,options={}){
    const circle=Number.isFinite(shape.r),x=Number(shape.x),y=Number(shape.y);
    const w=circle?shape.r*2:Number(shape.w),h=circle?shape.r*2:Number(shape.h),view=options.view;
    if(!Number.isFinite(x+y+w+h)||w<=0||h<=0)return;
    const left=circle?x-shape.r:x,top=circle?y-shape.r:y;
    if(view&&(left+w<view.x-70||top+h<view.y-70||left>view.x+view.w+70||top>view.y+view.h+70))return;
    ctx.save();ctx.globalAlpha=1;
    ctx.fillStyle=shape.label?'rgba(127,29,29,.24)':'rgba(18,28,35,.22)';
    ctx.strokeStyle=shape.label?'#fb923c':'#b3b8a6';ctx.lineWidth=2;
    ctx.beginPath();if(circle)ctx.arc(x,y,shape.r,0,TAU);else ctx.rect(x,y,w,h);ctx.fill();ctx.stroke();
    if(shape.label){
      ctx.save();ctx.clip();ctx.strokeStyle='rgba(251,146,60,.42)';ctx.lineWidth=3;
      for(let offset=-h;offset<w;offset+=18){ctx.beginPath();ctx.moveTo(left+offset,top+h);ctx.lineTo(left+offset+h,top);ctx.stroke();}ctx.restore();
      const label=String(shape.label),width=Math.min(230,Math.max(112,label.length*6.8));
      ctx.fillStyle='#17202b';rounded(ctx,left+w/2-width/2,top-26,width,22,5);ctx.fill();
      ctx.fillStyle='#ffdfb1';ctx.font='900 10px system-ui';ctx.textAlign='center';ctx.fillText(label,left+w/2,top-11);
    }
    ctx.restore();
  }

  function drawTrailGate(ctx,gate,record,now,view,uiScale=1){
    if(!gate||view&&(gate.x<view.x-180||gate.x>view.x+view.w+180||gate.y<view.y-180||gate.y>view.y+view.h+180))return;
    const phase=missionTruth.trailGatePhase(record,now);
    const open=missionTruth.trailGateClear(record,now),span=gate.halfWidth;
    const quiet=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const swing=(quiet?(open?1:0):phase*phase*(3-2*phase))*Math.PI/2;
    const at=(x,y,z=0)=>{const p=missionTruth.trailGatePoint(gate,x,y);return [p.x,p.y-z];};
    const hinge=at(-span,0),latch=at(-span+2*span*Math.cos(swing),-2*span*Math.sin(swing));
    ctx.save();
    if(open){
      ctx.strokeStyle='rgba(145,224,155,.74)';ctx.lineWidth=4;
      for(const y of [13,-10,-33]){
        const [x,h]=at(0,y),a=at(-10,y+9),b=at(10,y+9);
        ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(x,h);ctx.lineTo(...b);ctx.stroke();
      }
    }
    const post=x=>{
      const [px,py]=at(x,0);
      drawContactShadow(ctx,px,py,15,7,{alpha:.82});
      const bark=ctx.createLinearGradient(px-7,0,px+7,0);
      bark.addColorStop(0,'#423126');bark.addColorStop(.4,'#947155');bark.addColorStop(1,'#574333');
      ctx.fillStyle=bark;rounded(ctx,px-7,py-61,14,64,3);ctx.fill();
      line(ctx,'#be9c70',1.1,[[px-3,py-57],[px-1,py-29],[px-3,py-5]]);
      ctx.fillStyle='#687366';ctx.fillRect(px-8,py-52,16,7);ctx.fillRect(px-8,py-22,16,7);
      ellipse(ctx,px,py-59,5,4,open?'#9dedaa':record?'#f6d58a':'#e8a35f');
    };
    const rail=(height,ink,highlight)=>{
      const points=[[hinge[0],hinge[1]-height],[latch[0],latch[1]-height]];
      line(ctx,'#392b23',13,points);line(ctx,ink,9,points);
      line(ctx,highlight,1.2,points.map(([x,y])=>[x,y-3]));
    };
    post(span);rail(44,'#947353','#d7b07d');rail(24,'#886648','#c29c6c');
    line(ctx,'#674f38',6,[[hinge[0],hinge[1]-22],[latch[0],latch[1]-45]]);
    for(const [x,y] of [hinge,latch]){
      line(ctx,'#4b382b',8,[[x,y-51],[x,y-17]]);
      ellipse(ctx,x,y-43,3,2.4,'#a9aa93');
    }
    post(-span);
    ellipse(ctx,latch[0],latch[1]-34,5,3.3,open?'#76978a':'#e4c083');
    const status=open?'GATE OPEN • WALK THROUGH':record?.closing&&phase>0?'CLOSING GATE':record&&!record.closing?'OPENING GATE':'GATE CLOSED • OPEN GATE';
    const scale=clamp(uiScale,1,2.25),width=174*scale,height=(gate.label?37:24)*scale;
    let labelX=gate.x,top=gate.y-82-height;
    if(view&&gate.x>=view.x&&gate.x<=view.x+view.w){
      labelX=clamp(gate.x,view.x+width/2+8,view.x+view.w-width/2-8);
      if(scale>1.2&&gate.y>view.y+view.h*.69){
        top=Math.min(top,view.y+view.h*.67-height);
      }
    }
    reserveCanopyLabel(ctx,labelX,top+height/2,width,height);
    ctx.fillStyle='#111d22';rounded(ctx,labelX-width/2,top,width,height,7);ctx.fill();
    ctx.strokeStyle=open?'#88dca1':'#e0b87e';ctx.lineWidth=1.4;ctx.stroke();
    ctx.fillStyle=open?'#dcffe5':'#fff1db';ctx.font=`900 ${10*scale}px system-ui`;
    ctx.textAlign='center';ctx.fillText(status,labelX,top+height-7*scale,width-10);
    if(gate.label){
      ctx.fillStyle='#dce5de';ctx.font=`700 ${10*scale}px system-ui`;
      ctx.fillText(gate.label,labelX,top+14*scale,width-10);
    }
    ctx.restore();
  }

  function drawFieldCrate(ctx,{x,y},progress,{empty=false}={}){
    const hinge=clamp(progress,0,1);
    const lid=hinge*26;
    ctx.save();ctx.translate(x,y);
    drawContactShadow(ctx,0,14,29,12,{alpha:.82});
    const wood=ctx.createLinearGradient(-24,-10,24,20);
    wood.addColorStop(0,'#aa8b5a');wood.addColorStop(.5,'#8a6a42');wood.addColorStop(1,'#493927');
    ctx.fillStyle=wood;rounded(ctx,-27,-11,54,30,4);ctx.fill();
    for(const strap of [-18,14]){
      ctx.fillStyle='#535c51';ctx.fillRect(strap,-10,5,29);
      line(ctx,'#899785',.9,[[strap+2,-7],[strap+2,16]]);
    }
    ctx.fillStyle='#e9e7cb';ctx.fillRect(-8,1,16,10);
    ctx.fillStyle='#6a775d';ctx.fillRect(-5,5,10,2);
    ctx.fillStyle='#252823';traceTerrainPolygon(ctx,[[-27,-10],[-19,-20],[20,-20],[27,-10],[23,-4],[-23,-4]]);ctx.fill();
    if(hinge>.26&&!empty){
      ctx.fillStyle='#7e9b84';rounded(ctx,-17,-16,16,10,2);ctx.fill();
      ctx.fillStyle='#ebeee1';ctx.fillRect(-12,-14,6,2);ctx.fillRect(-10,-16,2,6);
      ctx.fillStyle='#798b91';rounded(ctx,3,-17,14,11,3);ctx.fill();
      line(ctx,'#bac5be',1,[[5,-13],[10,-15],[15,-13]]);
    }
    const cover=ctx.createLinearGradient(0,-27-lid,0,-5-lid);
    cover.addColorStop(0,'#c9ac73');cover.addColorStop(1,'#806039');
    ctx.fillStyle=cover;traceTerrainPolygon(ctx,[[-19,-20],[20,-20],[27,-10-lid],[-27,-10-lid]]);ctx.fill();
    line(ctx,'#4b4837',3,[[-27,-10-lid],[27,-10-lid]]);
    for(const pin of [-16,17])ellipse(ctx,pin,-20,3,2,'#a8aa87');
    if(hinge<.75)ellipse(ctx,0,-8-lid,4,3,'#d6bb80');
    ctx.restore();
  }
  function fieldInteractionPose(body,target,at,now,kind){
    if(!target||!(at>0)||now<at||now-at>=760||Math.hypot(target.x-body.x,target.y-body.y)>108)return null;
    const progress=(now-at)/760;
    return {dx:target.x-body.x,dy:target.y-body.y,kind,strength:Math.sin(Math.PI*progress)};
  }

  function drawObjectiveBeacon(ctx,point,view){
    const x=Number(point?.x),y=Number(point?.y);if(!Number.isFinite(x)||!Number.isFinite(y))return;
    if(view&&(x<view.x-80||y<view.y-80||x>view.x+view.w+80||y>view.y+view.h+100))return;
    const label=String(point.label||'OBJECTIVE'),width=Math.min(230,Math.max(96,label.length*6.5));
    reserveCanopyLabel(ctx,x,y-34,width,24);
    ctx.save();ctx.globalAlpha=1;ctx.strokeStyle=point.color||'#67e8f9';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(x,y-8);ctx.lineTo(x,y-34);ctx.stroke();
    ctx.fillStyle='#101e2b';rounded(ctx,x-width/2,y-58,width,23,5);ctx.fill();ctx.stroke();
    ctx.fillStyle='#f0fdfa';ctx.font='900 10px system-ui';ctx.textAlign='center';ctx.fillText(label,x,y-42);ctx.restore();
  }

  function rounded(ctx,x,y,w,h,r=8){
    const q=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+q,y);ctx.arcTo(x+w,y,x+w,y+h,q);ctx.arcTo(x+w,y+h,x,y+h,q);ctx.arcTo(x,y+h,x,y,q);ctx.arcTo(x,y,x+w,y,q);ctx.closePath();
  }
  function ellipse(ctx,x,y,rx,ry,fill,rotation=0){
    ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,rx,ry,rotation,0,TAU);ctx.fill();
  }
  function line(ctx,color,width,points){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(const point of points.slice(1))ctx.lineTo(point[0],point[1]);ctx.stroke();
  }
  function label(ctx,text,x,y,color="#e0f2fe",border="#67e8f9",width=150){
    ctx.fillStyle="rgba(4,12,23,.91)";rounded(ctx,x-width/2,y-19,width,26,9);ctx.fill();ctx.strokeStyle=border;ctx.lineWidth=1.5;ctx.stroke();ctx.fillStyle=color;ctx.font="900 11px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(text,x,y-6);
  }

  // Visual tailoring only: these profiles never enter combat, unlocks or inventory.
  const SOLDIER_TAILORING=Object.freeze({
    '#356e39':'ranger','#c97026':'rescue','#30416e':'night','#687d8f':'sentinel',
    '#218d92':'river','#b8c8d1':'mountain','#9e3745':'warden','#b28b27':'royal',
    '#75518e':'scout','#d4be86':'ancient'
  });
  const NPC_UNIFORMS=Object.freeze({government:Object.freeze({body:'#586c78',light:'#9bacb4',dark:'#273b48',vest:'#314b5a',helmet:'#536b79',trim:'#b8d5df'})});
  function clipWaterNear(ctx,zone,x,y,margin){
    traceTerrainPolygon(ctx,waterTerrain.outline(zone,{x:x-margin,w:margin*2}));
    ctx.clip();
    const nearby=(zone.bridges||[]).filter(b=>b.x+b.w>=x-margin&&b.x<=x+margin&&b.y+b.h>=y-margin&&b.y<=y+margin);
    if(nearby.length){
      ctx.beginPath();ctx.rect(x-margin,y-margin,margin*2,margin*2);
      for(const b of nearby)ctx.rect(b.x,b.y,b.w,b.h);
      ctx.clip('evenodd');
    }
  }

  const riverEase=(a,b,value)=>{
    const t=clamp((value-a)/(b-a),0,1);
    return t*t*(3-2*t);
  };

  const RIVER_DRY_MS=5800;
  const wetAmount=(trace,now)=>trace?trace.soak*clamp(1-(now-trace.wetAt)/RIVER_DRY_MS,0,1):0;
  function wetColor(color,amount){
    if(amount<=0)return color;
    let r,g,b,alpha=1;
    if(/^#[0-9a-f]{6}$/i.test(color)){
      const rgb=parseInt(color.slice(1),16);
      r=(rgb>>16)&255;g=(rgb>>8)&255;b=rgb&255;
    }else{
      const rgb=/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/i.exec(color);
      if(!rgb)return color;
      [,r,g,b,alpha=1]=rgb;
    }
    const shade=`${Math.round(r*(1-amount*.29))},${Math.round(g*(1-amount*.23))},${Math.round(b*(1-amount*.17)+amount*8)}`;
    return Number(alpha)===1?`rgb(${shade})`:`rgba(${shade},${alpha})`;
  }

  function sampleRiverActor(frame,entity,options,kind){
    const {x,y}=entity,{crossingZones,riverActors,now}=frame;
    const id=entity.userId??entity.id??(options.mine?'local':null),key=id==null?null:`${kind}:${id}`;
    const onBridge=crossingZones.some(zone=>waterTerrain.onBridge(zone,x,y));
    let water=null,depth=0;
    if(!onBridge)for(const zone of crossingZones){
      const current=waterTerrain.depth(zone,x,y);
      if(current>depth){water=zone;depth=current;}
    }
    const last=key===null?null:riverActors.get(key);
    const travel=last?Math.hypot(x-last.x,y-last.y):0;
    const previous=last&&now>=last.at&&now-last.at<=320&&travel<=88?last:null;
    const wetHistory=last&&now>=last.at&&travel<=88?last:null;
    const wetBefore=wetAmount(wetHistory,now);
    if(!depth&&!wetBefore&&!previous?.depth&&!previous?.exit){
      const nearWater=crossingZones.some(zone=>{
        if(zone.kind==='pond')return waterTerrain.overlaps(zone,{x,y,w:0,h:0},74);
        if(x<zone.x-zone.rx||x>zone.x+zone.rx)return false;
        const {top,bottom}=waterTerrain.banks(zone,x);
        return y>=top-74&&y<=bottom+74;
      });
      if(onBridge||!nearWater)return null;
    }
    const pace=clamp(options.blend??(options.walking ? .66 : 0),0,1);
    const facing=Number(options.face??entity.face??entity.heading??(options.facing===-1?Math.PI:0))||0;
    const angle=previous&&travel>.06?Math.atan2(y-previous.y,x-previous.x):
      Number.isFinite(options.moveX)&&Number.isFinite(options.moveY)?Math.atan2(options.moveY,options.moveX):
      previous?.angle??facing;
    let entry=previous?.entry,exit=previous?.exit;
    if(depth&&previous&&!previous.depth){
      // Sample between the two rendered positions to anchor the ripple at the real shore.
      let dry=0,wet=1;
      for(let i=0;i<6;i++){
        const mid=(dry+wet)/2;
        if(waterTerrain.contains(water,previous.x+(x-previous.x)*mid,previous.y+(y-previous.y)*mid))wet=mid;
        else dry=mid;
      }
      entry={x:previous.x+(x-previous.x)*wet,y:previous.y+(y-previous.y)*wet,at:now,water};
      exit=null;
    }
    if(!onBridge&&!depth&&previous?.depth)exit={at:now};
    if(entry&&(onBridge||now-entry.at>=750))entry=null;
    if(exit&&(onBridge||now-exit.at>=2700))exit=null;
    const swim=riverEase(.12,.42,depth),wade=riverEase(0,.19,depth);
    const climb=exit&&!depth?1-riverEase(0,320,now-exit.at):0;
    const defaultScale=kind==='tiger'?(entity.boss?1.28:entity.type==='Armored'?1.08:.98):1;
    let wet=wetBefore,soak=wetHistory?.soak||0,wetAt=wetHistory?.wetAt||0;
    if(depth>.035){
      soak=wet=Math.max(wet,.49*wade+.51*swim);wetAt=now;
    }
    const trail={x,y,water,depth,swim,wade,climb,kind,pace,angle,at:now,entry,exit,wet,wetAt,soak,
      footfalls:wetHistory?.footfalls||[],
      phase:Number(options.phase)||0,scale:clamp(options.scale??defaultScale,.2,4)};
    if(key!==null)riverActors.set(key,trail);
    return trail;
  }

  function stampRiverTrack(ctx,trace,foot,step,x,y,scale){
    if(!trace?.footfalls||trace.depth||trace.wet<.11||trace.pace<.12||!step.contact||step.settle<=0)return;
    const frame=activeTerrain(ctx);
    if(!frame?.riverTracks||!frame.inView(x,y)||underObjective(frame,x,y,12)||frame.crossingZones.some(zone=>waterTerrain.onBridge(zone,x,y)))return;
    const surface=terrainAt(frame,x,y);
    if(surface==='water'||surface==='shallows'||surface==='puddle')return;
    const prior=trace.footfalls[foot];
    if(prior&&(frame.now-prior.at<135||Math.hypot(x-prior.x,y-prior.y)<12*scale))return;
    trace.footfalls[foot]={x,y,at:frame.now};
    const duration=frame.heavy?1650:frame.compactRiver?2550:3700;
    const prints=frame.riverTracks,limit=frame.heavy?16:frame.compactRiver?27:56;
    if(prints.length>=limit)prints.shift();
    prints.push({x,y,at:frame.now,duration,scale,angle:trace.angle,wet:trace.wet,
      paw:trace.kind==='tiger',mud:surface!=='paved'});
  }

  function drawRiverTracks(ctx,frame){
    const prints=frame.riverTracks;
    for(let i=prints.length-1;i>=0;i--){
      const print=prints[i],age=(frame.now-print.at)/print.duration;
      if(age<0||age>=1){prints.splice(i,1);continue;}
      const {x,y,paw,mud,scale,angle,wet}=print;
      if(!frame.inView(x,y)||underObjective(frame,x,y,12))continue;
      const alpha=(1-age)*(1-age*.38)*wet*(frame.soft?.60:1);
      const tone=mud?`rgba(57,40,27,${alpha*.74})`:`rgba(30,52,60,${alpha*.62})`;
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.scale(scale,scale*(.76+.24*Math.abs(Math.cos(angle))));
      if(paw){
        ellipse(ctx,-2.1,0,4.1,3.8,tone);
        for(const [px,py] of [[3.5,-4.2],[5.1,-1.5],[5.1,1.5],[3.5,4.2]])ellipse(ctx,px,py,1.65,1.35,tone);
      }else{
        ctx.fillStyle=tone;
        rounded(ctx,-6,-2.6,5.2,5.2,1.3);ctx.fill();
        rounded(ctx,.5,-2.9,7.1,5.8,1.7);ctx.fill();
        const edge=mud?`rgba(169,129,84,${alpha*.37})`:`rgba(171,216,217,${alpha*.41})`;
        line(ctx,edge,1.0,[[4.7,-2.3],[6.4,-1.2],[6.4,1.1]]);
      }
      ctx.restore();
    }
  }

  function tigerSwimHeading(entity,options){
    if(Number.isFinite(options.aimHeading))return options.aimHeading;
    if(Math.hypot(options.moveX,options.moveY)>.02)return Math.atan2(options.moveY,options.moveX);
    return options.heading??entity.heading??(options.facing<0?Math.PI:0);
  }

  // Both the depth sampler and the simple swimming flag use the same wild tiger.
  // Keep the waterline fixed in map space while the shoulders roll underneath it.
  function paintTigerCrossing(ctx,entity,options,trace,now){
    const {x,y,scale,swim,wade,climb,pace,water}=trace;
    const frame=activeTerrain(ctx);
    const quiet=frame ? frame.soft||underObjective(frame,x,y,32) : globalThis.TigerCombatFeel?.settings().reducedFlashes;
    const stroke=now/165;
    const movement=quiet ? .35 : 1;
    const paddle=swim*pace*Math.sin(stroke)*movement;
    const bob=swim*(.48*Math.sin(now/340)+.75*pace*Math.cos(stroke*2))*movement;
    const cut=y+(29-19*wade-6*swim)*scale;
    const poseY=y+(2*wade+10*swim-2*climb+bob)*scale;
    const heading=tigerSwimHeading(entity,options);
    const forward=Math.cos(heading),profile=Math.abs(forward);
    const snout=profile*37;
    const facing=profile<.12?(options.facing<0?-1:1):Math.sign(forward);
    const detail=!quiet&&!frame?.compactRiver&&!(frame?.heavy??terrainDetailReduced(options));
    if(swim>.01&&pace>.025){
      ctx.save();
      if(water)clipWaterNear(ctx,water,x,y,90*scale);
      ctx.translate(x,cut);ctx.scale(scale*facing,scale);
      ctx.globalAlpha*=swim*pace*.31;
      // A pair of foreshortened forepaws sweep back below the surface.
      for(const side of [-1,1]){
        const beat=Math.sin(stroke)*side,reach=(beat+1)*.5;
        const root=profile*17+side*10*(1-profile);
        const tip=root+profile*(21*reach-9)+side*(1-profile)*4;
        const py=4+pace*(3+side*2+Math.cos(stroke)*side*2);
        line(ctx,'#865d36',5,[[root,-1],[(root+tip)/2,py*.72],[tip,py]]);
        ellipse(ctx,tip+1,py,4.3,1.9,'#e1ceb1');
        line(ctx,'#1e3836',1.25,[[tip-2,py-3],[tip+1,py-1]]);
      }
      ctx.restore();
    }
    ctx.save();
    if(trace.depth){
      ctx.beginPath();ctx.rect(x-100*scale,y-130*scale,200*scale,cut-y+130*scale);ctx.clip();
    }
    const drawn=drawTiger(ctx,{...entity,y:poseY},{
      ...options,swimming:false,noGround:true,wetPose:trace,showState:false,
      heading:swim?heading:options.heading,
      riverPose:{stride:1-wade*.40-swim*.34,climb,swim,paddle},
      walking:swim<1&&options.walking,running:swim<.14&&options.running,
      gait:swim>.14?'walk':options.gait,turn:swim>.28?null:options.turn,
      blend:pace*(1-swim)
    });
    ctx.restore();
    if(trace.depth){
      ctx.save();
      if(water)clipWaterNear(ctx,water,x,y,90*scale);
      ctx.translate(x,cut);ctx.scale(scale*facing,scale);
      ctx.globalAlpha*=clamp(wade*.38+swim*.62,0,1)*(quiet ? .52 : 1);
      if(swim>.05){
        const from=-37*profile-10,to=snout+12;
        ctx.fillStyle='rgba(28,100,108,.61)';ctx.beginPath();
        ctx.moveTo(from,1);ctx.bezierCurveTo(-25*profile,-3,2,1.5,to,-1);
        ctx.lineTo(to,2);ctx.lineTo(from,2);ctx.fill();
      }
      // Split the foam at the shoulder and chin so the eyes and warnings stay clear.
      line(ctx,'rgba(23,86,87,.65)',2.3,[[-33*profile-4,1],[0,1.7],[snout+8,1]]);
      ctx.strokeStyle='#c8ede3';ctx.lineWidth=1;ctx.beginPath();
      ctx.moveTo(-30*profile-6,0);ctx.quadraticCurveTo(-25*profile,1.6,-14*profile,0);
      ctx.moveTo(-10*profile,0);ctx.quadraticCurveTo(2,1.6,9,.2);ctx.stroke();
      if(profile>.3)line(ctx,'#f2fff5',1.2,[[snout-10,0],[snout+2,.9],[snout+10,-.5+paddle]]);
      if(detail&&swim>.02&&pace>.06){
        for(const side of [-1,1]){
          const u=(Math.sin(stroke)*side+1)*.5;
          const px=profile*(8+21*u)+side*11*(1-profile);
          const py=5+side*2;
          ctx.strokeStyle='rgba(188,232,226,.64)';ctx.lineWidth=.85;
          ctx.beginPath();ctx.moveTo(px-8,py);ctx.quadraticCurveTo(px,py+3,px+4,py-.6);ctx.stroke();
        }
      }
      if(detail&&swim>.02&&pace>.06)for(let i=0;i<5;i++){
        const u=(now/715+i*.21)%1;
        ellipse(ctx,snout+7-24*u,1+u*4+Math.sin(i*3)*1.4,1.7-u,.64,'rgba(208,245,239,.65)');
      }
      ctx.restore();
    }
    if(options.showState!==false&&drawn.state.label)drawTigerState(ctx,x,y,scale,drawn.state);
    return {...drawn,x,y,labelY:drawn.labelY-(poseY-y),barY:drawn.barY-(poseY-y)};
  }

  function drawRiverActor(ctx,entity,options,paint,kind){
    const frame=activeTerrain(ctx);
    if(!frame?.riverActors||options.noGround||options.wetPose||!Number.isFinite(entity.x)||!Number.isFinite(entity.y))return null;
    const trace=sampleRiverActor(frame,entity,options,kind);
    if(!trace?.depth&&!trace?.climb)return trace?.wet>.015?paint(ctx,entity,{...options,wetPose:trace}):null;
    const {x,y,swim,wade,climb,scale}=trace,animal=kind==='tiger';
    // The clipped pose skips ground contact, so reserve its silhouette before the canopy pass.
    canopyActor(ctx,x,y,scale,trace.pace*(1-swim),animal?79:48,{tiger:animal,protect:true});
    if(animal){
      const immersion=swim*.74+wade*.26;
      if(climb||immersion<.40)drawGroundShadow(ctx,x,y,29,scale,0,1-immersion*1.7);
      return paintTigerCrossing(ctx,entity,options,trace,frame.now);
    }
    const strain=clamp(swim*.74+wade*.26,0,1);
    const bob=Math.sin(frame.now/155+trace.phase*.25)*swim*(frame.soft ? .45 : 1.15);
    const poseY=y+(10*swim+wade*2-2*climb+bob)*scale;
    const cut=y+(32-26*strain)*scale;
    if(climb||strain<.40)drawGroundShadow(ctx,x,y,16,scale,0,1-strain*1.7);
    ctx.save();
    if(trace.depth){
      ctx.beginPath();ctx.rect(x-100*scale,y-130*scale,200*scale,cut-y+130*scale);ctx.clip();
    }
    const drawn=paint(ctx,{...entity,y:poseY},{
      ...options,swimming:false,noGround:true,wetPose:trace.wet>.015?trace:null,
      riverPose:{stride:1-wade*.40-swim*.34,climb,swim,paddle:swim*trace.pace*Math.sin(frame.now/140)},
      running:swim<.14&&options.running,gait:swim>.14?'walk':options.gait,turn:swim>.28?null:options.turn,
      blend:trace.pace*(1-swim*.92),
      lowerWeapon:options.lowerWeapon||kind==='soldier'&&swim>.44&&!options.aiming&&!(options.shotKick>.05),
      assist:swim>.28?null:options.assist,escort:swim>.28?null:options.escort
    });
    ctx.restore();
    return {...drawn,x,y,labelY:drawn.labelY-(poseY-y),barY:drawn.barY-(poseY-y)};
  }

  function drawRiverRipples(ctx,trace,frame){
    const {x,y,kind,water,swim,pace,angle,entry,scale}=trace;
    const {now,crossingZones,heavy,soft,compactRiver}=frame,animal=kind==='tiger';
    const calm=soft||underObjective(frame,x,y,32) ? .56 : compactRiver ? .76 : 1;
    if(entry&&frame.inView(entry.x,entry.y)){
      const age=(now-entry.at)/750;
      ctx.save();clipWaterNear(ctx,entry.water,entry.x,entry.y,42*scale);
      ctx.strokeStyle=`rgba(197,235,229,${(1-age)*.64*calm})`;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.ellipse(entry.x,entry.y,(6+30*age)*scale,(2+11*age)*scale,0,0,TAU);ctx.stroke();
      ctx.restore();
    }
    if(!frame.inView(x,y))return;
    if(!trace.depth){
      const age=trace.exit?(now-trace.exit.at)/2300:1;
      if(age>=1)return;
      const count=heavy||soft?2:compactRiver?3:5;
      for(let i=0;i<count;i++){
        const dropAge=(age+i*.21)%1,back=(i+1)*6*pace*scale;
        const dx=x-Math.cos(angle)*back+Math.sin(angle)*(i%2?4:-4)*scale;
        const dy=y+(23+dropAge*6)*scale-Math.sin(angle)*back;
        if(crossingZones.some(zone=>waterTerrain.contains(zone,dx,dy)||waterTerrain.onBridge(zone,dx,dy)))continue;
        ellipse(ctx,dx,dy,(1.4+dropAge)*scale,.85*scale,`rgba(168,222,218,${(1-age)*(1-dropAge)*.63*calm})`);
        if(!underObjective(frame,dx,dy,22)){
          const drift=(trace.shake||0)*11*((i%2)*2-1);
          const height=(animal?19:25)*(1-dropAge);
          line(ctx,`rgba(181,225,227,${trace.wet*(1-age)*(1-dropAge)*.51*calm})`,1.15*scale,
            [[dx+drift,dy-height*scale],[dx+drift+1.4*scale,dy-(height-5)*scale]]);
        }
      }
      return;
    }
    ctx.save();clipWaterNear(ctx,water,x,y,100*scale);
    ctx.translate(x,y);ctx.scale(scale,scale);
    if(swim>.04){
      ctx.strokeStyle=`rgba(187,230,222,${(.24+swim*.22)*calm})`;ctx.lineWidth=1.35;
      ctx.beginPath();ctx.ellipse(0,5,(animal?23:13)+swim*8,4+swim*3,0,0,TAU);ctx.stroke();
      ctx.rotate(angle);
      const strokes=heavy?2:4;
      if(pace>.04)for(let i=0;i<strokes;i++){
        const age=(now/730+i/strokes)%1,back=-(animal?22:11)-(9+pace*31)*age;
        const spread=(animal?10:7)+age*(8+swim*8);
        ctx.strokeStyle=`rgba(183,231,228,${Math.sin(age*Math.PI)*swim*pace*.73*calm})`;ctx.lineWidth=1.45;
        ctx.beginPath();ctx.moveTo(back-17,-spread);
        ctx.quadraticCurveTo(back-5,-spread*.7,back,0);
        ctx.quadraticCurveTo(back-5,spread*.7,back-17,spread);ctx.stroke();
      }
      // The alternate surface strokes trail the animal's submerged paws.
      if(pace>.04)for(const side of [-1,1]){
        const phase=now/115+(side>0?Math.PI:0),sweep=(Math.sin(phase)+1)*.5;
        ctx.strokeStyle=`rgba(219,249,241,${(.12+sweep*.34)*pace*swim*calm})`;ctx.lineWidth=1.45;
        ctx.beginPath();ctx.moveTo((animal?7:4)-sweep*12,side*(animal?13:8));
        ctx.quadraticCurveTo(-sweep*12,side*(13+sweep*5),-9-sweep*12,side*(10+sweep*5));ctx.stroke();
      }
    }
    if(swim<.55&&pace>.08){
      const footSpan=animal?14:7;
      for(const side of [-1,1]){
        const step=contactStep(trace.phase+(side>0?Math.PI:0),8,3);
        if(!(step.settle>0))continue;
        const rise=1-step.settle,alpha=step.settle*pace*(1-swim)*calm;
        const px=side*footSpan+step.offset*.4,py=11+rise*3;
        ctx.strokeStyle=`rgba(216,249,240,${alpha*.75})`;ctx.lineWidth=1.4;
        ctx.beginPath();ctx.ellipse(px,py,4+rise*10,2+rise*3,0,0,TAU);ctx.stroke();
        if(!heavy)ellipse(ctx,px+side*(3+rise*6),py-2-Math.sin(rise*Math.PI)*7,1.7,1.1,`rgba(228,250,244,${alpha*.70})`);
      }
    }
    ctx.restore();
  }

  function drawRiverCrossingGround(ctx){
    const frame=activeTerrain(ctx);
    if(!frame?.riverActors)return;
    drawRiverTracks(ctx,frame);
    for(const [key,trace] of frame.riverActors){
      const age=frame.now-trace.at;
      if(age<0||age>360&&wetAmount(trace,frame.now)<.015)frame.riverActors.delete(key);
      else if(age<=360)drawRiverRipples(ctx,trace,frame);
    }
  }

  function drawSwimming(ctx,entity,options,paint,animal=false){
    const x=Number(entity.x)||0,y=Number(entity.y)||0,scale=Number(options.scale)||1,now=Number(options.now??Date.now());
    const frame=activeTerrain(ctx),heavy=frame?.heavy??terrainDetailReduced(options);
    const strength=clamp(options.blend??(options.running?1:(options.walking ? .66 : 0)),0,1);
    const subdued=frame&&(frame.soft||underObjective(frame,x,y,32)) ? .5 : 1;
    const angle=animal?tigerSwimHeading(entity,options):
      Number.isFinite(options.moveX)&&Number.isFinite(options.moveY)?Math.atan2(options.moveY,options.moveX):
      Number(options.face??entity.face??(options.facing===-1?Math.PI:0))||0;
    const zone=frame?.waterZones.find(zone=>waterTerrain.depth(zone,x,y)>.18);
    ctx.save();
    if(zone)clipWaterNear(ctx,zone,x,y,95*scale);
    ctx.translate(x,y);ctx.scale(scale,scale);
    ctx.strokeStyle=`rgba(177,227,226,${(.19+strength*.12)*subdued})`;ctx.lineWidth=1;
    ctx.beginPath();ctx.ellipse(0,1,(animal?26:16)+strength*8,4+strength*3,0,0,TAU);ctx.stroke();
    if(strength>.025){
      ctx.rotate(angle);
      for(let i=0;i<(heavy?2:4);i++){
        const age=((now/(940-strength*270)+i*.27)%1+1)%1;
        const back=-(animal?12:5)-(11+strength*43)*age,spread=(animal?7:4)+(9+strength*10)*age;
        const fade=Math.sin(age*Math.PI)*strength*subdued;
        ctx.strokeStyle=`rgba(174,230,228,${fade*.56})`;ctx.lineWidth=1+strength*.65;
        ctx.beginPath();ctx.moveTo(back-11,-spread);ctx.quadraticCurveTo(back-5,-spread*.28,back,0);
        ctx.quadraticCurveTo(back-5,spread*.28,back-11,spread);ctx.stroke();
        if(!heavy&&i%2===0)ellipse(ctx,back-14,spread*.39,2.3,1,`rgba(213,242,235,${fade*.47})`);
      }
    }
    ctx.restore();
    if(animal){
      canopyActor(ctx,x,y,scale,0,79,{tiger:true,protect:true});
      return paintTigerCrossing(ctx,entity,options,{
        x,y,scale,water:zone,wet:1,depth:1,wade:1,swim:1,climb:0,pace:strength,at:now
      },now);
    }
    const phase=now/230;
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    // Paddles alternate at the waterline; legs are submerged, not walking.
    for(const side of [-1,1])line(ctx,options.uniformPalette?.body||'#687d53',5,[[side*9,0],[side*(9+strength*10),2+Math.sin(phase+side)*strength*4]]);
    ctx.restore();ctx.save();ctx.beginPath();ctx.rect(x-130*scale,y-140*scale,260*scale,140*scale);ctx.clip();
    canopyActor(ctx,x,y,scale,0,44,{protect:true});
    const drawn=paint(ctx,{...entity,y:y+15*scale+Math.sin(phase)*.6},{...options,swimming:false,walking:false,running:false,pouncing:false,assist:null,escort:null,gearPose:null,blend:0,noGround:true});ctx.restore();
    return {...drawn,x,y,labelY:y-43*scale,barY:y+28*scale};
  }
  // Smooth world yaw on the shortest arc. Foot travel and weapon aim remain
  // independent, and Canvas-local views expire between mission runs.
  function actorDirection(ctx,person,options,kind,heading){
    const frame=activeTerrain(ctx);
    if(!frame?.directions||options.noGround&&!options.riverPose&&!options.directional)return null;
    const id=person.userId??person.id??(options.mine?'local':null);
    const key=id==null?null:`${kind}:${id}`;
    const previous=key==null?null:frame.directions.get(key);
    const age=previous?frame.now-previous.at:0;
    const tracked=previous&&age>=0&&age<250&&Math.hypot(person.x-previous.x,person.y-previous.y)<120;
    const target=Number.isFinite(Number(heading))?Number(heading):0;
    const delta=tracked?Math.atan2(Math.sin(target-previous.angle),Math.cos(target-previous.angle)):0;
    const angle=tracked?previous.angle+delta*(1-Math.exp(-age/64)):target;
    const horizontal=Math.cos(angle),vertical=Math.sin(angle);
    const mirror=Math.abs(horizontal)<.12&&tracked?previous.mirror:horizontal<0?-1:1;
    if(key!=null){
      if(frame.directions.size>=160&&!previous)frame.directions.delete(frame.directions.keys().next().value);
      frame.directions.set(key,{angle,mirror,at:frame.now,x:person.x,y:person.y});
    }
    return {angle,horizontal,vertical,mirror,profile:Math.abs(horizontal),rear:riverEase(.33,.83,-vertical)};
  }

  function drawBackpack(ctx,body,dark,light,trim,detail){
    const shell=ctx.createLinearGradient(-11,-13,11,13);
    shell.addColorStop(0,light);shell.addColorStop(.28,body);shell.addColorStop(1,dark);
    ctx.fillStyle=dark;rounded(ctx,-12,-13,24,25,5);ctx.fill();
    ctx.fillStyle=shell;rounded(ctx,-10,-12,20,21,4);ctx.fill();
    ctx.fillStyle=dark;rounded(ctx,-8,0,16,10,3);ctx.fill();
    line(ctx,trim,1.1,[[-8,-6],[-6,-8],[6,-8],[8,-6]]);
    for(const x of [-5,5]){
      line(ctx,dark,1.6,[[x,-10],[x,8]]);
      line(ctx,trim,1,[[x-1,2],[x+1,2]]);
      if(detail)line(ctx,light,.7,[[x-1,-5],[x-1,-2]]);
    }
    line(ctx,dark,2,[[-10,-6],[-13,-10],[-14,-21]]);
  }

  function drawWeaponRig(ctx,box,rig,finish,trim,detail,handling){
    const {style,muzzle,optic}=rig;
    if(finish==='wildlife_tranq'&&style!=='shotgun'&&style!=='sidearm'){
      drawWildlifeRifle(ctx,0,0);
      return;
    }
    const shuffle=handling?.slide||0,loose=handling?.item||0;
    const steel=ctx.createLinearGradient(0,-7,0,4);
    steel.addColorStop(0,'#879ba0');steel.addColorStop(.26,'#536970');steel.addColorStop(.6,'#273841');steel.addColorStop(1,'#14212a');
    if(style==='shotgun'){
      box(-11,-5,12,5,'#293435',1.5);box(-12,-6,3,7,'#141f23',1);
      box(-1,-6,17,8,steel,1.5);box(14,-5,23,3,'#a4b6b4',.8);
      box(14,-2,20,3,'#3d5258',1);box(35,-6,4,5,'#202b32',1);
      const pumpX=15-shuffle*6;
      box(pumpX,-2,12,6,'#273234',1.5);line(ctx,'#8c9c96',.9,[[pumpX+1,0],[pumpX+10,0]]);
      for(let i=2;i<=8;i+=2)line(ctx,'#101d21',.8,[[pumpX+i,0],[pumpX+i,3]]);
      box(3,-4,7,2.5,'#111f25',.6);line(ctx,'#acbdb3',.75,[[4,-3.3],[9,-3.3]]);
      box(3,1,5,5,'#26333b',1);
    }else if(style==='sidearm'){
      box(1,0,6,8,'#293b44',1);box(0,-6,15,6,steel,1.3);
      box(muzzle-7,-7,6,2,'#27343b',.8);line(ctx,rig.trim,.9,[[2,-5],[muzzle-4,-5]]);
      box(13,-4,muzzle-13,3,rig.part==='dart'?'#477d7b':'#29343c',1);
    }else if(style==='launcher'){
      box(-12,-4,14,7,'#293641',2);box(-1,-8,muzzle,12,steel,3);
      box(muzzle-5,-9,7,14,'#243748',2);box(muzzle-3,-7,3,10,rig.trim,1);
      box(3,-7,19,3,rig.trim,1);box(10,-12,9,3,'#263845',1);
      box(4,2,7,6,'#293c44',1);line(ctx,rig.trim,1.2,[[10,1],[22,1]]);
    }else if(style==='rail'){
      box(-13,-5,13,7,'#20343f',2);box(-1,-7,24,9,steel,2);
      box(21-shuffle*3,-7,muzzle-18,3,'#779298',1);box(21,-2,muzzle-18,3,'#334f5b',1);
      line(ctx,rig.trim,1.2,[[22,-3.5],[muzzle-1,-3.5]]);
      box(muzzle-2,-8,4,10,'#273c47',1);
      box(8,-12,optic,3,'#263841',1);box(7,2,8,6,loose>.22?'#14222b':rig.trim,1);
      if(detail)for(let i=4;i<18;i+=4)line(ctx,'#9db2b3',.7,[[i,-7],[i+1,-4]]);
    }else if(style==='marksman'||style==='tranq'){
      box(-13,-5,14,6,'#30423e',1.5);box(-1,-6,23,8,steel,2);
      box(21,-5,muzzle-21,3,rig.trim,1);box(muzzle-3,-6,4,5,'#294047',1);
      box(8,-11,optic,4,'#233a43',1);box(8+optic-2,-11,3,4,rig.trim,.75);
      box(5,2,6,5,'#263943',1);
      if(loose<.22)box(12,2,style==='tranq'?11:6,5,rig.trim,1);
      line(ctx,rig.trim,1.1,[[1,-5],[17,-5]]);
      if(detail)line(ctx,'#b5c3bd',.8,[[3,-2],[11,-2],[14,0]]);
    }else{
      box(-10,-5,8,5,'#293c44',1);line(ctx,trim,.7,[[-8,-3],[-3,-3]]);
      box(-3,-6,25,7,steel,1);box(22,-5,9,3,'#a4b5b4',1);box(29,-6,3,5,'#192832',1);
      box(5,1,4,6,'#273640',1);box(11,-9,8,3,'#1e2c32',1);box(16,-8,2,1,'#91cbd2',.5);
      if(loose<.22){
        box(9,1,5,7,'#455b62',1);line(ctx,'#a3b3aa',.75,[[10,2],[12,7]]);
      }
      if(detail){
        for(const x of [2,6,10,14])line(ctx,'#a9b5ac',.55,[[x,-6],[x+1.5,-6]]);
        box(2,-3,5,1.8,'#0a151b',.5);
      }
    }
    const finishColor={guardian:'#35c4bc',recruit_finish:'#e99542',monsoon_finish:'#9de8bd'}[finish];
    if(finishColor){
      const length=style==='sidearm'?11:21;
      box(1,-5,length,2.8,finishColor,1);line(ctx,'#f1e4b8',.8,[[3,-4],[length-1,-4]]);
      if(finish==='guardian'&&style==='carbine')box(11,-9,10,3,'#8fe5d4',1);
    }
  }

  function drawReloadProp(ctx,box,rig){
    if(rig.part==='shell'||rig.part==='dart'){
      box(-1,0,rig.part==='shell'?8:12,3,rig.part==='shell'?'#a54939':rig.trim,.7);
      box(-1,0,3,3,'#e8d092',.6);
    }else{
      const width={cell:9,canister:8,'box-mag':7,mag:5,'short-mag':4}[rig.part];
      const height=rig.part==='short-mag'?6:10;
      box(-2,1,width,height,'#263a43',1.4);
      line(ctx,rig.trim,1.6,[[-1,2],[width-3,2]]);
      line(ctx,'#9eb5b3',.8,[[0,4],[0,height-1]]);
    }
  }

  function drawHandheldGear(ctx,box,pose,{body,dark,trim,now,elite}){
    const {x,y,open,kind,release}=pose;
    const raised=kind==='flare'||kind==='smoke';
    const hands=raised?[[[9,-8],[18,-1],[x+3,y+4]]]:
      [[[-9,-8],[-13,1],[x-8,y+1]],[[9,-8],[17,1],[x+8,y+1]]];
    for(const points of hands){line(ctx,dark,7,points);line(ctx,body,4.5,points);}
    const variant=elite.equipment==='rescue_equipment'?'rescue_equipment':elite.soldier==='storm_medic'?'storm_medic':'base';
    if(kind==='medkit'){
      box(x-9,y-6,19,13,'#173740',2.8);box(x-8,y-5,17,10,'#edf4de',1.8);
      box(x-1,y-4,3,8,'#27645c',.7);box(x-4,y-1.5,9,2.8,'#27645c',.7);
      if(open>.08)box(x+2,y-5-7*open,8,4,'#f4f1db',1.4);
    }else if(kind==='armor'){
      ctx.save();ctx.globalAlpha*=1-release*.78;
      box(x-8,y-9,17,18,'#172f3b',3);box(x-7,y-8,15,15,'#7193aa',2.4);
      line(ctx,'#bfdae6',1.5,[[x-5,y-5],[x,y-7],[x+5,y-5]]);
      line(ctx,'#2c5068',1.25,[[x-5,y+3],[x,y+6],[x+5,y+3]]);
      ctx.restore();
      if(release>.1)line(ctx,trim,1.1,[[-7,-11],[-6,1],[7,1],[8,-11]]);
    }else if(kind==='smoke'||kind==='flare'){
      if(release<.93||kind==='flare')drawRescueDevice(ctx,{x,y},{kind,active:kind==='flare'&&open>.1,scale:.70,variant,now});
    }else if(kind==='trap'){
      if(release<.82)drawFieldTrap(ctx,{x,y:y+1},{ground:false,scale:.54,deploy:open});
    }else if(kind==='med-drone'&&release<.85){
      drawMedDrone(ctx,{x,y:y-2-release*12},{scale:.34+open*.12,variant,now,fold:1-open,ground:false});
    }
    for(const points of hands){const [hx,hy]=points.at(-1);box(hx-2,hy-1,4.5,3,'#26353c',1);}
  }

  // Draw the near limb in front of the vest after the soldier's production weapon rig.
  function drawTigerGrip(ctx,x,y,pose){
    const {facing,scale,kind,reach,touch,swipe,jaw}=pose;
    const coat=pose.coat||'#e89432',stripe=pose.stripe||'#242b2b',cream=pose.cream||'#ffedc9';
    ctx.save();
    ctx.translate(x,y);ctx.scale(facing*scale,scale);
    if(kind==='claw'){
      const twist=Math.sin(Math.PI*swipe)*reach;
      const upper=[20+4*twist,5-6*twist];
      const paw=[25+reach*(19+swipe*10),18-reach*(53-38*swipe)];
      if(pose.missed){
        paw[0]+=Math.sin(Math.PI*swipe)*10;
        paw[1]-=9*reach;
        if(swipe>.08&&swipe<.98){
          ctx.save();ctx.globalAlpha*=Math.sin(Math.PI*swipe)*.7;
          for(let i=0;i<3;i++){
            ctx.beginPath();ctx.moveTo(35+i*3,-33);
            ctx.quadraticCurveTo(65+i*3,-22,paw[0]+7+i*2,paw[1]);
            ctx.strokeStyle='#ffe4ae';ctx.lineWidth=.85;ctx.stroke();
          }
          ctx.restore();
        }
      }
      const elbow=[19+(paw[0]-20)*.47,10+(paw[1]-5)*.44];
      const arm=[upper,elbow,paw];
      line(ctx,'#2b211a',10,arm);
      line(ctx,coat,8.6,arm);
      line(ctx,'#ffe7a2',1.2,[[20,2],[elbow[0],elbow[1]-3],[paw[0]-1,paw[1]-3]]);
      ellipse(ctx,upper[0],upper[1],6,7,coat,.15+twist*.5);
      line(ctx,stripe,1.35,[[upper[0]-5,upper[1]-4],[upper[0]-1,upper[1]-1],[upper[0]-3,upper[1]+3]]);
      for(const u of [.28,.64]){
        const xx=elbow[0]+(paw[0]-elbow[0])*u,yy=elbow[1]+(paw[1]-elbow[1])*u;
        line(ctx,stripe,2,[[xx-2,yy-4],[xx+1,yy-1],[xx+1,yy+2]]);
      }
      ctx.translate(...paw);ctx.rotate(-.52+swipe*1.2);
      ellipse(ctx,1,0,7,5,coat);
      for(const k of [-1,0,1]){
        ellipse(ctx,5,k*2.7,3.6,1.8,cream);
        line(ctx,'#302823',1.75,[[7,k*2.7],[10,k*2.7+.65],[10.7,k*2.7+2]]);
        line(ctx,'#fff0c8',1,[[7,k*2.7],[10,k*2.7+.65]]);
      }
    }else{
      // The soldier's sleeve is between the upper canines and the moving lower jaw.
      ctx.translate(30+pose.neck,-11);
      ctx.scale(.86,1);
      const open=jaw*6;
      line(ctx,'#602f20',6,[[6,9],[11,12+open],[17,12+open]]);
      line(ctx,cream,4,[[7,9],[11,12+open],[17,12+open]]);
      ellipse(ctx,12,5,7.6,4.4,cream);
      ellipse(ctx,17,3,3.1,2,'#4c3431');
      for(const k of [10,16]){
        line(ctx,'#725b3b',2.1,[[k,7],[k-.4,11]]);
        line(ctx,'#ffffee',1.45,[[k,7],[k-.4,11]]);
      }
      for(let i=0;i<3;i++)line(ctx,'rgba(255,246,224,.87)',.65,[[13,6+i],[25-i,3+i*3]]);
    }
    ctx.restore();
  }

  function drawSoldier(ctx,entity={},options={}){
    const crossing=!entity.downed&&drawRiverActor(ctx,entity,options,drawSoldier,'soldier');
    if(crossing)return crossing;
    if(options.swimming&&!entity.downed)return drawSwimming(ctx,entity,options,drawSoldier);
    const x=Number(entity.x)||0,y=Number(entity.y)||0;
    const blend=clamp(options.blend??(options.walking?1:0),0,1),phase=Number(options.phase)||0;
    const downed=!!entity.downed;
    const roll=!downed&&!options.swimming&&!options.riverPose?.swim?options.roll:null;
    const tuck=roll?Math.sin(roll.progress*Math.PI):0;
    const handling=downed||options.shotKick>.05||options.lowerWeapon||options.riverPose?.swim>.3?null:options.gearPose;
    const field=handling?.field?handling:null;
    const tendingGear=handling?.weight>.08;
    const interaction=tendingGear?null:options.interaction;
    const grip=downed||options.shotKick>.05||!interaction?0:interaction.strength*(1-clamp(blend/.66,0,1));
    const face=grip>.08?Math.atan2(interaction.dy,interaction.dx):Number(entity.face)||0;
    const reach=downed||options.contact||tendingGear||options.shotKick>.05?0:clamp(options.assist?.reach,0,1)*(1-clamp(blend/.42,0,1));
    const kneel=reach*12+(field?.bend||0);
    const view=!downed&&actorDirection(ctx,entity,options,'soldier',reach>.08?Math.atan2(options.assist.dy,options.assist.dx):face);
    const facing=view?.mirror??(reach>.08&&Math.abs(options.assist.dx)>8?Math.sign(options.assist.dx):
      options.facing===-1?-1:options.facing===1?1:Math.cos(face)<0?-1:1);
    const support=downed||tendingGear||reach>.08||grip>.08||options.shotKick>.05?0:clamp(options.escort?.weight,0,1);
    const supportSide=support&&options.escort.dx*facing<0?-1:1;
    const reaction=downed?0:clamp(options.reaction,0,1);
    const mine=!!options.mine,accent=downed?"#fb7185":(mine?"#67e8f9":"#c4b5fd");
    const elite=entity.eliteAppearance||options.eliteAppearance||{};
    const role=String(entity.role||"support"),cloth=elite.expeditionUniform?.palette||globalThis.TigerEliteCatalog?.palettes[elite.soldier]||options.uniformPalette||NPC_UNIFORMS[role]||{};
    const wet=options.wetPose?.wet||0,uniformBody=cloth.body||"#456b48";
    const body=wetColor(uniformBody,wet),light=wetColor(cloth.light||"#83a66b",wet*.62),dark=wetColor(cloth.dark||"#263d32",wet);
    const vest=wetColor(cloth.vest||"#293e3a",wet*.62),helmet=wetColor(cloth.helmet||"#567b49",wet*.45),trim=cloth.trim||"#c6d49b";
    const tailoring=elite.expeditionUniform?.palette?.tailoring||(elite.soldier==='crimson_commander'?'commander':elite.soldier==='midnight'?'night':elite.soldier==='recruit_uniform'?'rescue':SOLDIER_TAILORING[uniformBody]||"ranger");
    const bob=(1-Math.cos(phase*2))*.28*blend,scale=clamp(options.scale??1,.25,4);
    const footing=!downed&&reach<.08?groundFooting(ctx,x,y,options,blend,face,facing):null;
    const uphill=footing?.rise||0,downhill=footing?.brace||0;
    const hipDrop=(uphill*1.8+downhill*2.8)*blend;
    const detail=scale>=.8&&!globalThis.TigerSmoothPlay?.policy().battery,skin=entity.skin||options.skin||"#c69978";
    const box=(x,y,w,h,color,r=2)=>{ctx.fillStyle=color;rounded(ctx,x,y,w,h,r);ctx.fill();};
    const sun=options.noGround?0:canopyActor(ctx,x,y,scale,downed?0:blend,46,{
      protect:downed||reach>.08,branchDy:options.moveY??Math.sin(face)
    });
    if(!options.noGround&&!downed)pressGrass(ctx,x,y+27*scale,blend,options.moveX??Math.cos(face),options.moveY??Math.sin(face));
    if(!options.noGround)drawGroundShadow(ctx,x,y,17,scale,0,downed?.7:1);
    const contact=options.contact;
    const recoilAway=contact?.hit||0;
    const impact=!roll&&!downed&&options.impact;
    if(impact&&!options.noGround){
      const surface=impactSurface(ctx,x,y);
      const u=(impact.age-(impact.kind==='bite'?115:70))/575;
      if(u>=0&&u<1){
        const along=impact.heading+(impact.kind==='bite'?Math.PI:0);
        drawImpactTrail(ctx,x,y+29*scale,surface,u,{angle:along,
          length:impact.progress*(impact.kind==='charge'?44:impact.kind==='bite'?17:13),
          force:impact.kind==='charge'?1:.56,light:activeTerrain(ctx)?.heavy});
        if(surface==='grass')pressGrass(ctx,x,y+26*scale,1,Math.cos(along),Math.sin(along));
      }
    }
    ctx.save();ctx.translate(x,y);
    // Keep shadows, badges, and health bars upright while the shoulder passes under the hips.
    if(roll){
      const reduce=globalThis.TigerCombatFeel?.settings()?.reducedFlashes;
      ctx.translate(0,tuck*5*scale);
      ctx.rotate(roll.side*(reduce?.32*tuck:TAU*roll.progress));
      ctx.scale(1-.16*tuck,1-.23*tuck);
    }
    ctx.scale(facing*scale,scale);
    ctx.translate(reach*3,-bob+kneel+hipDrop+(downed?8:0));
    if(reaction>0){ctx.translate(-reaction*1.8,reaction*1.5);ctx.rotate(-reaction*.085);}
    if(impact){
      const outward=Math.cos(impact.heading)*facing;
      ctx.translate(-outward*impact.drag*4,impact.weight*2);
      ctx.rotate(outward*(impact.weight*.24-impact.drag*.14));
    }
    if(recoilAway){
      ctx.translate(contact.facing*facing*recoilAway*3,recoilAway*2);
      ctx.rotate(contact.facing*facing*recoilAway*(contact.kind==="bite"?.12:.27));
    }
    const grapple=options.pinPose;
    if(grapple){
      // The hips turn with the upper body while knees and heels keep their own ground contacts.
      ctx.save();
      ctx.rotate(grapple.angle);
      for(const [i,{joint,heel}] of grapple.legs.entries()){
        const thigh=[[i?2:-2,9],joint,heel];
        line(ctx,'#101819',9,thigh);
        line(ctx,i?body:dark,7.4,thigh);
        line(ctx,light,1.1,[thigh[0],joint]);
        box(joint[0]-4,joint[1]-3,8,7,vest,2);
        line(ctx,trim,.8,[[joint[0]-3,joint[1]],[joint[0]+3,joint[1]]]);
        ctx.save();ctx.translate(...heel);ctx.rotate(grapple.boot[i]);
        box(-3,-3,11,7,'#171d1c',2);box(-3,3,11,1.65,'#090e11',.5);
        line(ctx,'#856b50',1,[[-2,1],[3,1],[5,2]]);
        ctx.restore();
      }
      ctx.restore();
    }
    // Independent articulated legs keep the character upright while walking.
    for(const side of grapple?[]:[-1,1]){
      const step=contactStep(phase+(side<0?Math.PI:0),9*(options.riverPose?.stride??1)*(1-uphill*.12-downhill*.20),4+uphill*4);
      const dx=impact?Math.cos(impact.heading)*facing:Number.isFinite(options.moveX)?options.moveX*facing:1;
      const dy=impact?Math.sin(impact.heading):Number(options.moveY)||0;
      const braceStep=impact?side*impact.stride:0;
      // Let the hips move first while the heels drag behind the pull.
      const gripSlip=impact?.drag?Math.cos(impact.heading)*facing*impact.drag*6:0;
      const swing=impact?braceStep*8:step.offset*blend*(1-tuck),hip=side*5.5,knee=hip+swing*dx*.4+tuck*9+(side>0?10:-7)*reach,foot=hip+swing*dx+(side>0?5:-5)*reach+gripSlip;
      const plant=side>0?(options.riverPose?.climb||0):0;
      const groundOffset=footing?clamp(foot*footing.groundX+swing*dy*footing.groundY,-5,5):0;
      const tread=stairFootHeight(footing,foot,29+swing*dy*.38,scale,facing);
      const kneeY=19-13*tuck-(side>0?11:3)*reach-6*plant-hipDrop*.55-step.lift*blend*uphill*.28-tread*.45;
      const footY=29-Math.max(0,braceStep)*6-16*tuck+bob-kneel-hipDrop-step.lift*blend+swing*dy*.38-3*plant-groundOffset-tread;
      if(!options.noGround&&!downed&&!roll)drawFootContact(ctx,foot,footY+2,step,blend,4,x+foot*facing*scale,y+(footY+2-bob+kneel+hipDrop)*scale);
      line(ctx,dark,7,[[hip,8],[knee,kneeY],[foot,footY]]);
      line(ctx,body,5,[[hip,8],[knee,kneeY],[foot,footY-2]]);
      box(knee-3,kneeY-5,6,5,vest,1.5);line(ctx,light,.6,[[knee-2,kneeY-4],[knee+2,kneeY-4]]);
      if(detail){line(ctx,light,.6,[[hip-1,8],[knee-1,13]]);line(ctx,dark,.7,[[hip-3,10],[hip+2,12]]);}
      box(foot-4,footY-1,10,4,"#111a20");
      if(wet>.06){
        box(foot-3,footY+.5,7,2,`rgba(134,108,74,${wet*.63})`,.8);
        stampRiverTrack(ctx,options.wetPose,side>0?1:0,step,x+foot*facing*scale,y+(footY+2-bob+kneel+hipDrop)*scale,scale);
      }
      line(ctx,"#67716c",.8,[[foot-2,footY+2],[foot+4,footY+2]]);
      if(detail){line(ctx,"#a79a7e",.6,[[foot-2,footY],[foot+1,footY-1],[foot+3,footY]]);line(ctx,"#354239",.6,[[knee-2,18],[foot-1,footY-3]]);}
    }
    if(footing)ctx.translate(footing.lean*blend*5,0);
    if(grip>.08)ctx.translate(3*grip,(interaction.kind==='cache'?5:1)*grip);
    if(elite.wildlifeCarried)drawWildlifeRifle(ctx,-18,8,{scale:.63,angle:-1.42});
    // Uniform, vest, belt, shoulder plates and backpack.
    box(-15,-12,7,22,dark,3);box(-16,-9,5,9,vest);
    if(!grapple){
      line(ctx,"#15252b",1.3,[[-14,-10],[-16,-27]]);ellipse(ctx,-16,-27,1,1,trim);
    }
    const fabric=ctx.createLinearGradient(-12,-14,12,15);
    fabric.addColorStop(0,light);fabric.addColorStop(.45,body);fabric.addColorStop(1,dark);
    box(-11,-14,22,28,fabric,5);
    for(const [cx,cy] of [[-8,-10],[4,-7],[-6,8],[6,11]]){
      box(cx,cy,4,2,light,1);box(cx+2,cy+2,3,2,dark,1);
    }
    if(detail)for(let i=0;i<6;i++){const cx=-10+(i%3)*7,cy=-11+Math.floor(i/3)*17;ctx.fillStyle=i%2?dark:light;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+4,cy-1);ctx.lineTo(cx+6,cy+2);ctx.lineTo(cx+2,cy+4);ctx.closePath();ctx.fill();}
    box(-9,-12,18,23,vest,3);
    if(detail){for(const yy of [-7,-3,3,7])line(ctx,"rgba(178,185,153,.30)",.55,[[-7,yy],[7,yy]]);line(ctx,"#172b2d",1,[[-5,-12],[-4,10]]);line(ctx,"rgba(221,222,184,.35)",.6,[[-3,-12],[-2,10]]);}
    // Plate-carrier webbing, magazine flaps, radio cable and hydration tube.
    line(ctx,dark,2,[[-10,-14],[-12,-6],[-8,4]]);line(ctx,trim,.65,[[-10,-14],[-11,-6],[-8,4]]);
    line(ctx,"rgba(177,185,153,.58)",.75,[[-8,-10],[-8,8],[8,8],[8,-10]]);
    box(-7,-10,3,6,dark,1);box(4,-10,3,6,dark,1);
    for(const px of [-6,1]){
      box(px,-1,5,7,body,1);line(ctx,light,.7,[[px,1],[px+5,1]]);
    }
    box(-12,10,24,4,"#17232a");box(-2,10,4,4,trim,1);
    box(10,8,4,10,dark);box(-14,5,4,8,vest);
    if(options.weaponId){
      box(-13,5,8,8,'#284246',1.6);line(ctx,'#b6d8cc',.9,[[-12,6],[-6,6]]);
      box(-10.5,7,2,4,'#dcece2',.5);box(-11.5,8,4,2,'#dcece2',.5);
    }
    if(elite.expeditionUniform?.patch){box(-12,-10,6,7,trim,1);line(ctx,dark,1,[[-11,-8],[-9,-10],[-7,-8],[-9,-6],[-11,-8]]);}
    // Each earned outfit keeps its identity with a distinct cut or field attachment.
    if(tailoring==="rescue"||tailoring==="river"){
      for(const px of [-9,6])box(px,-11,3,21,trim,1);
      if(tailoring==="river"){box(-12,-4,6,11,light);box(6,-4,6,11,light);}
    }else if(tailoring==="night"){
      box(-7,-8,14,3,dark);box(-15,-13,4,6,trim);
    }else if(tailoring==="sentinel"){
      box(-15,-16,8,6,vest);box(7,-16,8,6,vest);box(-5,-8,10,5,light);
    }else if(tailoring==="mountain"){
      box(-13,-17,26,5,light);line(ctx,trim,1.4,[[-12,0],[12,7]]);
      ellipse(ctx,-11,2,2.5,4,trim);
    }else if(tailoring==="warden"){
      line(ctx,trim,3,[[-9,-11],[7,8]]);box(9,3,5,8,light);
    }else if(tailoring==="royal"){
      box(-15,-16,8,4,trim);box(7,-16,8,4,trim);
      line(ctx,trim,1.5,[[-6,-8],[0,-4],[6,-8]]);
    }else if(tailoring==="scout"){
      box(-14,-15,5,23,dark);line(ctx,trim,1,[[-14,-13],[-17,8],[-10,6]]);
    }else if(tailoring==="ancient"){
      box(-8,-12,16,4,trim);line(ctx,trim,1.5,[[-6,-4],[0,1],[6,-4]]);
    }else{
      for(const px of [-12,9])box(px,-14,3,5,light,1);
    }

    if(elite.soldier==='crimson_commander'){
      // Field command tailoring shares the normal animated body and weapon rig.
      box(-16,-16,8,5,trim,2);box(8,-16,8,5,trim,2);
      line(ctx,'#fae2a1',.8,[[-15,-15],[-10,-15],[9,-15],[14,-15]]);
      for(let rank=0;rank<3;rank++)box(3,-11+rank*2.2,5,1.2,trim,.3);
      line(ctx,trim,1.2,[[-9,-11],[-10,-3],[-5,3],[1,1]]);
      box(-20,-12,8,18,'#202d3b',2);box(-20,-10,5,6,'#628f99',1);
      line(ctx,'#718a8a',1,[[-18,-12],[-18,-31]]);ellipse(ctx,-18,-31,1.2,1.2,trim);
      box(10,5,6,12,'#754138',1);line(ctx,trim,.8,[[11,8],[15,8],[15,15]]);
    }
    if(elite.soldier==='storm_medic'){
      const pack=ctx.createLinearGradient(-22,-14,-10,14);pack.addColorStop(0,'#e3eee5');pack.addColorStop(.55,'#94bbb7');pack.addColorStop(1,'#315a70');
      box(-23,-13,12,26,pack,4);line(ctx,'#4b7884',1,[[-21,-9],[-21,8],[-14,8]]);box(-23,4,6,8,'#e0eadf',2);line(ctx,'#477f83',1,[[-19,-7],[-19,0]]);line(ctx,'#477f83',1,[[-21,-4],[-17,-4]]);
      box(-5,-10,10,9,'#e6f0e8',2);box(-1.5,-8.5,3,6,'#438d83',.5);box(-3,-7,6,3,'#438d83',.5);
      line(ctx,'#cde3d9',1.5,[[-9,-13],[-9,10]]);box(8,-7,5,10,'#83b9b8',1);box(9,-5,3,1,'#d8e9d8',.5);
    }
    if(view?.rear>.02){
      ctx.save();ctx.globalAlpha*=view.rear;
      drawBackpack(ctx,body,dark,light,trim,detail);
      if(elite.badge==='recruit_badge'){box(2,-6,5,4,trim,1);line(ctx,dark,.9,[[3,-4],[4,-3],[6,-5]]);}
      ctx.restore();
    }
    // Face has features, hair/helmet, chin and headset.
    // Neck and raised collar connect the sculpted head to the carrier.
    box(-2.7,-18,5.4,6,skin,1.5);line(ctx,dark,1.6,[[-7,-14],[-3,-12],[3,-12],[7,-14]]);
    // Reference-inspired adult proportions: smaller helmet/head, sculpted jaw and restrained eye highlights.
    if(grapple){ctx.save();ctx.translate(0,-15);ctx.rotate(grapple.chin);ctx.translate(0,15);}
    const profile=grapple?1:contact?.touch>.65?.66:view?riverEase(.38,.94,view.profile):0;
    ctx.save();ctx.translate(profile*3,-19);ctx.scale(.78-profile*.13,.68);ctx.translate(0,22);
    ellipse(ctx,-7.5,-23,2,3.3,skin);ellipse(ctx,7.5,-23,2,3.3,skin);
    const complexion=ctx.createLinearGradient(-7,-30,7,-16);complexion.addColorStop(0,'#e0ba96');complexion.addColorStop(.38,skin);complexion.addColorStop(1,'#84634f');
    ctx.fillStyle=complexion;ctx.beginPath();ctx.moveTo(-7,-29);ctx.quadraticCurveTo(-9,-22,-5,-17);ctx.lineTo(-1,-14.8);ctx.lineTo(4,-16.5);ctx.quadraticCurveTo(9,-21,7,-29);ctx.closePath();ctx.fill();
    box(-7,-29,14,2,"#4a3e30",1);
    const look=Math.cos(face)*.7*facing;
    line(ctx,"#413b31",1.1,[[-5.4,-24.8],[-2,-25.2]]);line(ctx,"#413b31",1.1,[[1.8,-25.2],[5,-24.8]]);
    line(ctx,"#e3c9ac",.8,[[-5,-23.8],[-2,-23.8]]);line(ctx,"#cbb394",.8,[[2,-23.8],[5,-23.8]]);
    if(profile<.68)ellipse(ctx,-3.2+look,-23.7,.75,.85,"#26352e");
    ellipse(ctx,3.2+look,-23.7,.75,.85,"#26352e");
    if(profile>.18)line(ctx,skin,1.5,[[6.2,-23],[7.4+profile*2,-21.3],[6.2,-20.4]]);
    line(ctx,"#a2795b",.7,[[.5,-23],[1.2,-20],[-.7,-19.8]]);
    line(ctx,"#6a4c3d",.7,[[-2.6,-17.8],[.1,-18.1],[2.4,-17.7]]);line(ctx,"rgba(228,198,161,.55)",.6,[[-1.5,-16.3],[1,-16.1]]);
    if(detail){line(ctx,"rgba(76,68,51,.35)",1,[[-5,-21],[-3,-20]]);line(ctx,"rgba(76,68,51,.3)",.8,[[3,-20],[5,-21]]);}
    const shell=ctx.createLinearGradient(-8,-37,9,-27);shell.addColorStop(0,light);shell.addColorStop(.32,helmet);shell.addColorStop(1,dark);
    ctx.fillStyle=shell;ctx.beginPath();ctx.moveTo(-10,-28);ctx.bezierCurveTo(-12,-41,9,-42,10,-28);ctx.closePath();ctx.fill();
    box(-10.5,-30,21,3,helmet,1);line(ctx,dark,1,[[-10,-27],[10,-27]]);
    if(detail){for(const [hx,hy]of [[-7,-33],[-1,-36],[5,-34]]){line(ctx,dark,2.2,[[hx,hy],[hx+3,hy+1]]);line(ctx,light,.6,[[hx-1,hy-2],[hx+1,hy-2]]);}line(ctx,trim,.7,[[-9,-32],[-8,-36],[-3,-38]]);}
    box(-2.7,-36,5.4,7,dark,1);box(-1.7,-35,3.4,3,'#899386',.6);box(-.7,-34,1.4,1.5,'#273b37',.3);
    line(ctx,dark,1.1,[[-8,-26],[-6,-18],[0,-15.5],[6,-18],[8,-26]]);
    if(tailoring==='night'){for(const px of [-6,1]){box(px,-31,5,4,dark,1);box(px+1,-30,3,1,'#90b5a4',.5);}}
    if(tailoring==='scout')line(ctx,dark,2,[[-9,-32],[-11,-26]]);
    if(tailoring==='royal'||tailoring==='ancient')box(-2,-29,4,2,trim,1);
    if(elite.soldier==='crimson_commander'){ellipse(ctx,-1,-33,11,4,helmet,-.12);box(-10,-30,21,2,'#292b35',1);box(3,-34,4,4,trim,1);line(ctx,'#f4d998',.7,[[4,-33],[5,-31],[6,-33]]);}
    line(ctx,'#1b2a31',1.6,[[-9,-26],[-10,-21],[-4,-19]]);ellipse(ctx,-10,-23,2.2,3,'#263a3e');ellipse(ctx,-4,-19,.8,.8,'#111c22');
    if(view?.rear>.02){
      ctx.save();ctx.globalAlpha*=view.rear;
      ellipse(ctx,0,-29,10,10.4,shell);
      box(-9,-29,18,8,helmet,3);line(ctx,dark,1.45,[[-8,-23],[-4,-21],[4,-21],[8,-23]]);
      box(-4,-28,8,2.2,trim,1);
      if(detail)line(ctx,light,.8,[[-5,-36],[0,-38],[5,-35]]);
      ctx.restore();
    }
    ctx.restore();

    if(grapple)ctx.restore();
    const partnerStyle=String(entity.partnerStyle||options.partnerStyle||'');
    if(['first-response','rescue-link','conservation-team'].includes(partnerStyle)){
      box(-13,-14,7,8,'#102e39',1);box(-12,-13,5,6,partnerStyle==='rescue-link'?'#e9c45b':partnerStyle==='conservation-team'?'#6ada9a':'#81d8e3',1);
      line(ctx,'#113e38',1.1,[[-11,-10],[-9,-10]]);line(ctx,'#113e38',1.1,[[-10,-12],[-10,-8]]);
      if(partnerStyle==='rescue-link')line(ctx,'#fff0af',1,[[-12,-5],[-7,-5]]);
    }
    // Arms and weapon point toward the aim direction without rotating the body.
    // Mirroring handles left-facing aim; only the two-arm weapon rig pitches.
    const salute=elite.soldier==='crimson_commander'&&!downed?clamp(options.celebration,0,1):0;
    const aimed=Math.atan2(Math.sin(face),view?Math.cos(face)*facing:Math.abs(Math.cos(face)))*(1-reach)+.88*reach;
    const aim=salute>0?.8:grip>.08?.99:options.lowerWeapon?.7+(options.riverPose?.paddle||0)*.12:aimed+(.81-aimed)*support;
    const recoil=clamp(options.shotKick,0,1)*2;
    const rig=handling?.rig||visibleGear?.weaponRig(options.weaponId)||defaultWeaponRig;
    const lower=handling?.weight||0;
    const tilt=aim+((field?1.05:rig.pitch)-aim)*lower;
    const holdX=rig.grip;
    const handX=holdX-11*(handling?.reach||0)-4*(handling?.slide||0);
    const handY=-1+11*(handling?.reach||0);
    if(options.pinPose){
      const {guard,push,reach}=options.pinPose;
      for(const side of [-1,1]){
        const wristX=9+reach*4+guard*6+push*11+side*2;
        const wristY=-17+guard*10+push*9+side*4;
        const elbow=[10+reach*4+guard*4,1+guard*5+side*3];
        const arm=[[side*3,-10],elbow,[wristX,wristY]];
        line(ctx,'#10191c',9,arm);
        line(ctx,body,7,arm);
        line(ctx,light,1.4,[elbow,[wristX-1,wristY]]);
        ellipse(ctx,...elbow,4,3,vest);
        box(wristX-4,wristY-4,8,8,'#19272c',2);
        line(ctx,trim,1,[[wristX-3,wristY],[wristX+3,wristY]]);
      }
    }else{
      ctx.save();
      // Fold the weapon against the carrier while a paw or muzzle overlaps the agent.
      if(contact){
        const brace=clamp(contact.reach*1.55,0,1);
        ctx.translate(-8*brace,5*brace);
        ctx.rotate(brace*(1.17-tilt));
        ctx.scale(1-.52*brace,1);
      }
      if(roll){ctx.translate(-9*tuck,2*tuck);ctx.rotate(-.8*tuck);ctx.scale(1-.38*tuck,1);}
      ctx.translate((view?.rear||0)*6-(field?15:3)*lower,-5+5*lower);ctx.rotate(tilt+reaction*.14);ctx.translate(-recoil,0);
      if(!field){
        if(support<.25||supportSide>0){
          line(ctx,dark,6,[[-9,-4],[-11,3],[3,3]]);
          line(ctx,body,4,[[-9,-4],[-11,3],[3,3]]);
        }
        if(salute<=0&&reach<=.08&&grip<=.08&&(support<.25||supportSide<0)){
          line(ctx,dark,6,[[9,-4],[14,2],[handX,handY]]);
          line(ctx,body,4,[[9,-4],[14,2],[handX,handY]]);
        }
        box(-5,0,8,4,'#26353c');
      }
      drawWeaponRig(ctx,box,rig,elite.weapon,trim,detail,handling);
      if(!field&&salute<=0&&reach<=.08&&grip<=.08&&(support<.25||supportSide<0)){
        box(handX-2,handY-2,5,4,'#23343a',1);
        if(detail)line(ctx,'#9caf9f',.7,[[handX-1,handY-1],[handX+2,handY-1]]);
        if(handling?.kind==='reload'&&handling.item>.15){
          ctx.save();ctx.translate(handX,handY);ctx.rotate(-.38);
          drawReloadProp(ctx,box,rig);
          ctx.restore();
        }
      }
      ctx.restore();
    }
    if(field)drawHandheldGear(ctx,box,field,{dark,body,trim,now:options.now,elite});
    if(reach>.08&&salute<=0){
      const hx=18+Math.min(17,Math.abs(options.assist.dx)*.35)*reach;
      const hy=-8+clamp(options.assist.dy/scale,-22,16)*reach;
      line(ctx,dark,6,[[9,-9],[17,-4],[hx,hy]]);
      line(ctx,body,4,[[9,-9],[17,-4],[hx,hy]]);
      box(hx-2,hy-2,5,4,skin,1);
    }
    if(grip>.08){
      const hx=13+15*grip,hy=(interaction.kind==='cache'?3:-12)+clamp(interaction.dy*.15,-5,5);
      const arm=[[8,-10],[17,-6+3*grip],[hx,hy]];
      line(ctx,dark,7,arm);line(ctx,body,4.7,arm);
      box(hx-2.5,hy-2,5,4,'#26353c',1);
    }
    if(support>.04){
      const side=supportSide,hx=side*(11+(Math.min(34,Math.abs(options.escort.dx)/scale*.54)-11)*support);
      const hy=3+(-10+clamp(options.escort.dy/scale*.5,-21,21)-3-uphill*4+downhill*2)*support;
      const elbowX=side*(13+(Math.abs(hx)-13)*.53);
      const arm=[[side*9,-10],[elbowX,hy*.52-1],[hx,hy]];
      line(ctx,dark,7,arm);line(ctx,body,5,arm);
      line(ctx,light,1.4,[[side*9,-11],[elbowX,hy*.52-2]]);
      box(hx-2.5,hy-2,5,4,'#24333a',1);
    }
    if(salute>0){const hx=18-10*salute,hy=-6-23*salute;line(ctx,dark,6,[[9,-9],[14+6*salute,-3-12*salute],[hx,hy]]);line(ctx,body,4,[[9,-9],[14+6*salute,-3-12*salute],[hx,hy]]);box(hx-2,hy-2,5,4,'#e8b98f',1);}
    if(elite.badge==='recruit_badge'){box(-4,-8,8,7,'#f9df86',1);line(ctx,'#296675',1.5,[[-2,-5],[0,-3],[3,-7]]);}
    if(role==="medic"||role==="rescue"){
      box(-5,-11,10,7,"#edf3df",1);box(-1,-10,2,5,"#c9584b",.5);box(-3,-8,6,1.5,"#c9584b",.5);
    }
    if(sun>.025){
      line(ctx,`rgba(255,222,151,${sun*.67})`,1.55,[[-10,-29],[-5,-33],[1,-34],[6,-32]]);
      line(ctx,`rgba(255,230,165,${sun*.57})`,1.45,[[-13,-12],[-8,-15],[-4,-15]]);
    }
    if(wet>.05){
      const sheen=`rgba(170,211,216,${wet*.55})`;
      line(ctx,sheen,1.45,[[-13,-12],[-11,-14],[-7,-14]]);
      line(ctx,sheen,1,[[-13,-5],[-14,.5],[-13,4]]);
      if(detail)line(ctx,sheen,.9,[[8,2],[7,5],[8,8]]);
    }
    if(options.showMarker!==false){line(ctx,accent,2.2,[[-13,15],[-7,17],[7,17],[13,15]]);}
    ctx.restore();
    if(contact?.touch>0&&!downed&&!roll){
      const armX=x-contact.facing*10;
      ctx.save();
      ctx.globalAlpha*=contact.touch;
      if(contact.kind==="bite"){
        // Brace the actual uniform sleeve; the wrist and glove remain clear of the teeth.
        const gripX=contact.x+contact.facing*(30+contact.neck+13*.86)*contact.scale;
        const brace=impact?.drag||0;
        const arm=[[armX,y-11],[armX-(3+brace*3)*contact.facing,y+4],[gripX,y-10],[gripX-5*contact.facing,y-18]];
        line(ctx,'#142126',7,[[armX+contact.facing*13,y-10],[armX+contact.facing*8,y+2],arm[1]]);
        ellipse(ctx,...arm[1],6.4,5.6,'#182530');
        line(ctx,vest,4,[[armX-6*contact.facing,y-4],[armX-7*contact.facing,y-16]]);
        line(ctx,'#121923',10,arm);line(ctx,body,7.6,arm);
        line(ctx,light,1.3,[arm[1],arm[2],arm[3]]);
        line(ctx,vest,7.7,[arm[1],arm[2]]);
        line(ctx,light,1.3,[[arm[1][0],arm[1][1]-3],[gripX,y-13]]);
        ellipse(ctx,...arm[1],5.4,4.2,vest);
        ellipse(ctx,...arm[3],4.2,5,'#1a2327');
      }
      drawTigerGrip(ctx,contact.x,contact.y,contact);
      ctx.restore();
    }
    return {x,y,labelY:y-43,barY:y+34,accent};
  }

  function drawCivilian(ctx,entity={},options={}){
    const expression=options.expression;
    const crossing=entity.alive!==false&&!entity.secured&&drawRiverActor(ctx,entity,options,drawCivilian,'civilian');
    if(crossing)return crossing;
    if(options.swimming&&!entity.secured)return drawSwimming(ctx,entity,{...options,expression:expression&&{...expression,signal:0}},drawCivilian);
    const x=Number(entity.x)||0,y=Number(entity.y)||0,face=Number(options.face??entity.face)||0;
    const support=clamp(options.escort?.weight,0,1);
    const ownPhase=Number(options.phase)||0,now=Number(options.now??Date.now());
    const phaseDelta=(Number(options.escort?.phase)||0)-ownPhase;
    const phase=ownPhase+Math.atan2(Math.sin(phaseDelta),Math.cos(phaseDelta))*support;
    const ownBlend=clamp(options.blend??(options.walking?1:0),0,1);
    const blend=entity.secured?0:ownBlend+(clamp(options.escort?.pace,0,1)*.82-ownBlend)*support;
    const child=entity.child===true||entity.look==="child",scale=clamp(options.scale??1,.25,4)*(child?.76:1);
    const look=String(entity.look||"field"),palette={field:["#bd913f","#384c50"],medic:["#ebeee0","#53646b"],doctor:["#ebeee0","#53646b"],scout:["#508b91","#3a4d57"],driver:["#c38343","#38464d"],soldier:["#627d48","#38483a"],child:["#b987a6","#3e4d59"]};
    const roadCrew=look==="evac_crew",flightCrew=look==="flight_crew";
    const wet=options.wetPose?.wet||0,colors=palette[look]||palette.field;
    const shirt=wetColor(entity.shirt||colors[0],wet),pants=wetColor(entity.pants||colors[1],wet),skin=entity.skin||"#d8a47d";
    const injured=!!entity.injured||entity.aiState==="injured";
    const relief=clamp(options.relief??expression?.relief,0,1);
    const alert=clamp(expression?.alert,0,1)*(1-relief);
    const panic=!relief&&(alert>.67||!!entity.panic||["critical","threatened"].includes(entity.riskState)||now<Number(entity._panicUntil||0));
    const cheer=clamp(options.celebration,0,1);
    const assist=options.assist;
    const seated=clamp(options.seatBlend,0,1);
    const injuryBend=injured?(assist?3+4*(1-assist.rise)+5*assist.reach:entity.following?3:7)*(1-relief*.72):0;
    const yaw=assist?.reach>.08?Math.atan2(-assist.dy,-assist.dx):face;
    const view=actorDirection(ctx,entity,options,'civilian',yaw);
    const hair=Number(entity.hair)||0,facing=view?.mirror??(Math.cos(face)<0?-1:1);
    const footing=!entity.secured&&entity.alive!==false&&seated<.1&&!assist?.reach?
      groundFooting(ctx,x,y,options,blend,face,facing):null;
    const uphill=footing?.rise||0,downhill=footing?.brace||0;
    const crouch=11*seated+injuryBend*(1-seated)+(uphill*2+downhill*3)*blend;
    const stepLength=(1-(uphill*.14+downhill*.21)*(injured?1.4:1))*(1-.16*(options.wetPose?.climb||0));
    const stride=Math.sin(phase)*5*blend*stepLength,bob=Math.abs(Math.cos(phase))*.8*blend;
    const supportSide=support&&options.escort.dx*facing<0?-1:1;
    const lookX=clamp(expression?.lookX,-1,1)*facing,lookY=clamp(expression?.lookY,-1,1);
    const lean=supportSide*support*4.5+lookX*alert*(1-blend)*1.8+(footing?.lean||0)*blend*4;
    const sun=options.noGround?0:canopyActor(ctx,x,y,scale,blend,48,{protect:alert>.6||injured||entity.secured||assist?.reach>.08});
    const waveSide=injured||Math.abs(expression?.waveX||0)<8?1:Math.sign(expression.waveX)*facing;
    const signal=clamp(expression?.signal,0,1)*(1-(options.riverPose?.swim||0))*(1-clamp(blend/.25,0,1))*(1-support)*(1-clamp(assist?.reach,0,1));
    const shoulders=relief*(2.4+Math.sin(now/420)*.42)-alert*2.8;
    const detail=scale>=.8&&!globalThis.TigerSmoothPlay?.policy().battery;
    const box=(x,y,w,h,color,r=2)=>{ctx.fillStyle=color;rounded(ctx,x,y,w,h,r);ctx.fill();};
    ctx.save();ctx.translate(x,y);ctx.scale(facing*scale,scale);
    if(Number.isFinite(options.alpha))ctx.globalAlpha*=clamp(options.alpha,0,1);
    else if(entity.secured)ctx.globalAlpha=.44;
    // The same contact-lighting convention as soldiers, including secured residents.
    if(!options.noGround){ctx.save();ctx.scale(facing,1);drawGroundShadow(ctx,0,0,15,1,0);ctx.restore();}
    ctx.translate(0,crouch-bob);
    for(const side of [-1,1]){
      const step=contactStep(phase+(side<0?Math.PI:0),7*(options.riverPose?.stride??1)*stepLength,3+uphill*2.5);
      const seatReach=relief*seated*(side>0?5:3);
      const swing=step.offset*blend*(injured&&side<0?.5:1);
      const lateral=view?Math.cos(face)*facing:1,longitudinal=view?Math.sin(face):0;
      const foot=side*5+swing*lateral+side*3*seated+seatReach;
      const groundOffset=footing?clamp(foot*footing.groundX+swing*Math.sin(face)*footing.groundY,-4,4):0;
      const tread=stairFootHeight(footing,foot,25,scale,facing);
      const lift=step.lift*blend-bob+(side>0?3*(options.riverPose?.climb||0):0)+groundOffset+tread;
      const knee=side*5+swing*lateral*.4+side*crouch*.30+seatReach*1.45,footY=25-lift-crouch+swing*longitudinal*.48;
      if(!options.noGround&&!entity.secured)drawFootContact(ctx,foot,footY+2,step,blend,3.5,x+foot*facing*scale,y+27*scale);
      const kneeY=17-crouch*.65-tread*.38;
      line(ctx,"#23343a",6,[[side*5,8],[knee,kneeY],[foot,footY]]);
      line(ctx,pants,4.5,[[side*5,8],[knee,kneeY],[foot,footY-1]]);
      box(foot-3,footY-1,8,3.8,"#1b282d");
      if(wet>.06){
        box(foot-2,footY+.6,5,1.9,`rgba(134,108,74,${wet*.56})`,.7);
        if(!entity.secured&&!seated)stampRiverTrack(ctx,options.wetPose,side>0?1:0,step,x+foot*facing*scale,y+(footY+2+crouch-bob)*scale,scale*.82);
      }
      line(ctx,"#7c8781",.7,[[foot-1,footY+2],[foot+4,footY+2]]);
    }
    ctx.translate(lean,0);
    const cloth=ctx.createLinearGradient(-10,-13,10,14);cloth.addColorStop(0,shirt);cloth.addColorStop(.5,shirt);cloth.addColorStop(1,'#485654');
    box(-10,-14,20,28,cloth,4);
    line(ctx,'rgba(245,228,199,.35)',.7,[[-8,-11],[-6,6],[-8,10]]);line(ctx,'rgba(20,37,41,.28)',.8,[[5,-7],[3,4],[7,9]]);
    box(-9,-11,3,17,"rgba(255,244,215,.14)",1);
    box(6,-10,3,21,"rgba(9,29,37,.18)",1);
    line(ctx,"rgba(28,45,49,.38)",1,[[0,-11],[0,10]]);
    line(ctx,"rgba(243,232,204,.5)",1,[[-5,-13],[0,-8],[5,-13]]);
    box(-7,-5,5,6,"rgba(29,45,47,.20)",1);box(-8,10,16,3,pants,1);
    const exit=options.wetPose?.exit;
    const dryBank=exit&&blend<.16&&alert<.20&&!options.wetPose.depth&&!activeTerrain(ctx)?.soft;
    const stepOut=options.riverPose?.climb||0;
    const brushPhase=options.brushSleeve?(relief-.23)/.66:dryBank?(options.wetPose.at-exit.at-520)/620:0;
    // The raised hand remains attached to the articulated sleeve as it waves.
    for(const side of [-1,1]){
      const wave=side===waveSide?signal:0;
      const victory=injured&&side<0?0:cheer;
      const helping=side>0?clamp(assist?.reach,0,1):0;
      const caring=options.caring&&side>0;
      const reachSide=side===supportSide?support:0;
      const brace=alert*(1-wave)*(1-support)*(1-helping);
      const elbow=side*(caring?17:12+Math.abs(stride)*.12+wave*7)+helping*6+side*reachSide*5;
      const paddle=side*(options.riverPose?.paddle||0);
      const brush=side>0&&wet>.1&&!helping&&!support&&!wave?Math.sin(Math.PI*clamp(brushPhase,0,1)):0;
      const restX=(caring?24:side*(12-seated*6+wave*11+relief*1.6))+helping*13+paddle*11+clamp(expression?.wrist,-1,1)*wave*7-brush*20+side*stepOut*4;
      const restY=(caring?-6+Math.sin(now/350)*2:5+side*stride*.35-victory*35-wave*47-brace*9)+shoulders-helping*15+seated*5-Math.max(0,paddle)*9-brush*13;
      const handX=reachSide?restX+(clamp(options.escort.dx*facing/scale*.46-lean,-31,31)-restX)*reachSide:restX;
      const handY=reachSide?restY+(-10+clamp(options.escort.dy/scale*.5,-21,21)-crouch-restY-uphill*3+downhill*2)*reachSide:restY;
      const arm=[[side*9,-10+shoulders],[elbow,-2-victory*16-wave*17-brace*3-reachSide*4+shoulders],[handX,handY]];
      line(ctx,"rgba(27,40,44,.55)",5.8,arm);
      line(ctx,shirt,4.5,arm);
      if(wet>.05)line(ctx,`rgba(180,214,216,${wet*.43})`,1.1,[[side*9,-11+shoulders],[side*10,-7+shoulders]]);
      line(ctx,pants,1.6,[[handX-1.5,handY-1],[handX+1.5,handY-1]]);
      ellipse(ctx,handX,handY+1,2.2+wave*.9,2.8+wave*1.1,skin);
      if(wave>.6&&detail){
        line(ctx,skin,1.45,[[handX-1.6,handY-1],[handX-2.3,handY-4.6]]);
        line(ctx,skin,1.45,[[handX+.6,handY-1.4],[handX+1,handY-5]]);
      }
    }
    if(look==="medic"||look==="doctor"){
      box(-8,-12,16,24,shirt,2);line(ctx,"#a0b4a6",1,[[-5,-11],[0,-5],[5,-11]]);
      box(4,-4,4,6,"#a5bfb1",1);box(5,-3,2,4,"#e4eddd",.5);
      if(entity.vip){line(ctx,"#4d6869",1.3,[[-5,-9],[-5,-1],[1,2],[5,-2],[5,-9]]);ellipse(ctx,1,2,2,2,"#5d7575");}
    }else if(look==="rescue_crew"||roadCrew||flightCrew){
      // Reflective field gear over the shared civilian model.
      box(-9,-12,18,25,"#263b46",2);
      box(-8,-11,7,22,roadCrew?"#dce06e":flightCrew?"#ef835b":"#eb9041",2);
      box(1,-11,7,22,roadCrew?"#b7bf54":flightCrew?"#c65f48":"#ce7435",2);
      line(ctx,roadCrew?"#f7f8c0":"#f9bb67",1.2,[[-8,8],[-8,-9],[-4,-11]]);
      for(const side of [-1,1])line(ctx,"#f2e4bc",2,[[side*4,-9],[side*4,-4]]);
      box(-8,0,16,2.4,"#30383c",.5);box(-1.6,-.45,3.2,3.2,"#d9e1d9",.5);
      box(4,3,3,4,"#224353",.8);line(ctx,"#354b53",.8,[[6,4],[6,0]]);
      if(roadCrew||flightCrew){box(-7,-6,5,5,"#edf3df",1);line(ctx,"#ac514b",1,[[-6,-3.5],[-3,-3.5]]);line(ctx,"#ac514b",1,[[-4.5,-5],[-4.5,-2]]);}
    }else if(look==="driver"){
      for(const px of [-7,5])box(px,-12,2,21,"#e2c67a",.5);
    }else if(look==="scout"){
      line(ctx,"#547167",2,[[-8,-12],[8,8]]);box(7,4,5,8,"#3b5750",1);
    }
    if(injured){
      line(ctx,"#e8e6d6",3,[[-8,-8],[8,7]]);
      box(-5,-2,5,5,"#efeddf",1);line(ctx,"#ac7266",1,[[-4,0],[-1,2]]);
    }
    if(look==='field'&&!child){line(ctx,pants,2.2,[[-6,-13],[-3,-8],[3,-8],[6,-13]]);line(ctx,'rgba(241,226,201,.55)',.6,[[-6,-12],[-2,-9],[3,-9]]);}
    if(view?.rear>.02){
      ctx.save();ctx.globalAlpha*=view.rear;
      box(-8,-12,16,23,cloth,3);
      line(ctx,pants,1.2,[[-7,-8],[-3,-6],[3,-6],[7,-8]]);
      if(injured)line(ctx,"#d6d4bc",2.3,[[-7,-7],[7,6]]);
      ctx.restore();
    }
    // A glance changes the head and eyes without turning an escort off course.
    const profile=view?riverEase(.45,.94,view.profile):0;
    ctx.save();
    ctx.translate(lookX*4.8+profile*2.2,lookY*2.3+relief*(1.8+Math.sin(now/420)*.30)+alert*2.4);
    if(profile)ctx.scale(1-profile*.18,1);
    ellipse(ctx,-7.2,-22,2,3,skin);ellipse(ctx,7.2,-22,2,3,skin);
    ellipse(ctx,0,-23,7.7,8.7,skin);ellipse(ctx,-1,-25,4.8,3,"rgba(255,229,193,.18)",-.2);
    if(look==='driver'){box(-9,-31,18,4,pants,2);box(3,-29,10,2,pants,1);}
    const hairColor=hair===1?"#604333":hair===2?"#263137":"#3b342c";
    ctx.fillStyle=hairColor;ctx.beginPath();ctx.ellipse(0,-28,8,5,0,Math.PI,TAU);ctx.fill();
    box(-8,-29,16,hair===1?5:3,hairColor,2);
    if(hair===2){ellipse(ctx,-7,-23,2.5,6,hairColor);ellipse(ctx,7,-23,2.5,6,hairColor);}
    if(hair===3)box(-7,-32,12,3,hairColor,1);
    if(flightCrew){
      box(-8.5,-33,17,7,"#bfd5cc",3);
      box(-7,-31,14,2,"#e3ede0",1);
      box(-9,-27,4,7,"#2b4651",1.5);
      line(ctx,"#314750",1.2,[[-6,-22],[-3,-18],[1,-18]]);
    }else if(look==="rescue_crew"||roadCrew){
      box(-8,-31,16,5.3,roadCrew?"#455b4e":"#355b69",2);
      line(ctx,"#8db3b4",.8,[[-6,-30],[6,-30]]);
      box(-7,-27,16,2,"#253e4a",1);
    }
    if(sun>.025)line(ctx,`rgba(255,230,172,${sun*.59})`,1.45,[[-8,-27],[-5,-31],[1,-32],[5,-31]]);
    const gaze=expression?lookX*1.55:Math.abs(Math.cos(face))*.65;
    const eyeY=-23+lookY*.65;
    line(ctx,"#584435",.8,[[-5,-25-alert*.9],[-2,-25.3-alert*1.5]]);
    line(ctx,"#584435",.8,[[2,-25.3-alert*1.5],[5,-25-alert*.9]]);
    if(profile<.68){
      ellipse(ctx,-3+gaze,eyeY,1,1.2+alert*.38,"#243238");
      ellipse(ctx,-2.7+gaze,eyeY-.4,.3,.35,"#fff0d5");
    }
    ellipse(ctx,3+gaze,eyeY,1,1.2+alert*.38,"#243238");
    ellipse(ctx,3.3+gaze,eyeY-.4,.3,.35,"#fff0d5");
    if(profile>.20)line(ctx,skin,1.4,[[6.8,-24],[8.5+profile,-21.5],[7.2,-20.4]]);
    line(ctx,"rgba(139,89,64,.6)",.8,[[lookX*.8,-22],[.7+lookX*.8,-20],[-.4+lookX*.8,-20]]);
    if(panic){ellipse(ctx,lookX*.7,-17.5,1.8,2,"#785848");}
    else{
      const mouthWidth=2+relief;
      line(ctx,injured?"#946c61":"#79543f",.8,[[-mouthWidth,-17-relief*.4],[0,(injured?-17.7:-16.5)+relief*1.8],[mouthWidth,-17-relief*.4]]);
    }
    if(view?.rear>.02){
      ctx.save();ctx.globalAlpha*=view.rear;
      ellipse(ctx,0,-24,7.8,8.6,hairColor);
      box(-3.2,-18.5,6.4,3.5,skin,1);
      line(ctx,"rgba(178,151,118,.57)",1,[[-5,-26],[-4,-29],[0,-30]]);
      if(look==='driver')box(-8,-33,16,5,pants,2);
      ctx.restore();
    }
    ctx.restore();
    ctx.restore();
    return {x,y,labelY:y-(alert||(expression?.request&&blend<.18)?58:42)*scale,barY:y+33*scale};
  }

  // A seated passenger keeps their damp clothes without sampling the river beneath the vehicle.
  function passengerWetPose(ctx,person,kind){
    const terrain=activeTerrain(ctx),id=person.userId??person.id;
    const wet=wetAmount(terrain?.riverActors?.get(`${kind}:${id}`),terrain?.now);
    return wet>.015?{wet}:null;
  }

  function drawShelterArrival(ctx,civilian,frame){
    if(!frame||frame.done||frame.alpha<=0)return;
    ctx.save();
    ctx.globalAlpha*=frame.alpha;
    const size=civilian.child||civilian.look==="child"?.76:1;
    drawGroundShadow(ctx,frame.x,frame.y,15,size,0);
    if(frame.seatBlend>0){
      ctx.save();ctx.translate(frame.x,frame.y);ctx.scale(size,size);
      ctx.globalAlpha*=clamp(frame.seatBlend*2,0,1);
      line(ctx,"#243936",3,[[-12,17],[-12,25]]);
      line(ctx,"#243936",3,[[12,17],[12,25]]);
      ctx.fillStyle="#a57850";rounded(ctx,-16,15,32,6,2);ctx.fill();
      line(ctx,"#e0ba83",1,[[-14,16],[14,16]]);
      ctx.restore();
    }
    const wetPose=passengerWetPose(ctx,civilian,'civilian');
    const drawn=drawCivilian(ctx,{...civilian,x:frame.x,y:frame.y,evac:false,secured:false,following:frame.blend>.05,
      injured:frame.injured},{face:frame.face,blend:frame.blend,phase:frame.phase,now:frame.now,
      seatBlend:frame.seatBlend,relief:frame.relief,noGround:true,directional:true,wetPose,brushSleeve:!activeTerrain(ctx)?.soft});
    if(frame.relief>.15){
      const y=drawn.labelY;
      ellipse(ctx,drawn.x,y,7,7,"#183e35");
      line(ctx,"#b9f2c7",1.8,[[drawn.x-3,y],[drawn.x-1,y+2],[drawn.x+3,y-2]]);
    }
    ctx.restore();
  }

  function drawMissionShelter(ctx,site,{view,viewer,people=[],clock=0,now=0,uiScale=1,quiet=false,boarding=false}={}){
    if(!site||view&&(site.x<view.x-145||site.x>view.x+view.w+145||site.y<view.y-150||site.y>view.y+view.h+215))return;
    const rescue=globalThis.TigerCivilianRescue;
    const patients=people.filter(p=>p.shelterHandoff&&!p.boardingAt&&(!boarding||!p.secured)).map(person=>{
      const event=person.shelterHandoff;
      const receivedAt=event.at+event.duration;
      const time=person.evac||person.secured?(clock<receivedAt?receivedAt+430:clock):Math.min(clock,receivedAt-1);
      return {person,frame:rescue.shelterHandoffFrame(event,time)};
    });
    const active=patients.find(({frame})=>!frame.received);
    const recent=patients.filter(({frame})=>frame.received&&frame.relief<1).at(-1);
    const occupiedSeats=new Map();
    for(const patient of patients){
      if(!patient.frame.received)continue;
      const event=patient.person.shelterHandoff,seat=event.slot%4;
      const prior=occupiedSeats.get(seat)?.person.shelterHandoff;
      if(!prior||prior.at+prior.duration<event.at+event.duration)occupiedSeats.set(seat,patient);
    }
    const inside=rescue.shelterInside(site,viewer);
    const nearDoor=rescue.nearShelterDoor(site,viewer)&&Math.hypot(site.x-viewer.x,site.y-viewer.y)<86;
    const reveal=inside||nearDoor||!!active||!!recent;
    const {x,y,w,h,opening}=site,left=x-w/2,top=y-h;
    ctx.save();
    drawTerrainPath(ctx,[[x,y+6],[x,y+52],[x+9,y+102]],36,{surface:'dirt',view});
    if(reveal){
      drawStructureShadow(ctx,left,top,w,h,40,{});
      const floor=ctx.createLinearGradient(left,top,left+w,y);
      floor.addColorStop(0,'#dedfc9');floor.addColorStop(.56,'#bcb69d');floor.addColorStop(1,'#8c8f7d');
      rounded(ctx,left,top,w,h,5);ctx.fillStyle=floor;ctx.fill();
      for(let j=1;j<5;j++){
        const tileY=top+j*h/5;
        line(ctx,'#6e756b51',1,[[left,tileY],[left+w,tileY]]);
        line(ctx,'#f8f7e736',1,[[left,tileY+1],[left+w,tileY+1]]);
        for(let i=1;i<7;i++){
          const tileX=left+(i-(j%2)*.5)*w/7;
          line(ctx,'#6e756b38',1,[[tileX,tileY],[tileX,tileY+h/5]]);
        }
      }
      for(const wall of rescue.shelterWalls(site)){
        ctx.fillStyle='#3e574f';ctx.fillRect(wall.x,wall.y,wall.w,wall.h);
        line(ctx,'#93aa95',2,[[wall.x,wall.y],[wall.x+wall.w,wall.y]]);
      }
      ctx.fillStyle='#52706b';rounded(ctx,x-opening/2,top+13,opening,25,4);ctx.fill();
      const glass=ctx.createLinearGradient(x-23,top+16,x+23,top+28);
      glass.addColorStop(0,'#ddf5df');glass.addColorStop(1,'#82a099');
      ctx.fillStyle=glass;ctx.fillRect(x-23,top+16,46,12);
      line(ctx,'#f5edcf',1.5,[[x,top+16],[x,top+28]]);
      line(ctx,'#263a34',3,[[x-28,top+33],[x+28,top+33]]);
      for(const offset of [-w*.29,w*.29]){
        ctx.fillStyle='#58483c';rounded(ctx,x+offset-27,y-58,54,20,4);ctx.fill();
        ctx.fillStyle='#9e7857';rounded(ctx,x+offset-25,y-62,50,14,4);ctx.fill();
        line(ctx,'#d4ac7d',2,[[x+offset-22,y-60],[x+offset+22,y-60]]);
      }
      for(const [dx,width,color] of [[-64,22,'#e2ddd0'],[60,19,'#b64e43'],[78,10,'#e9e4d8']]){
        ctx.fillStyle=color;rounded(ctx,x+dx-width/2,top+11,width,15,2);ctx.fill();
        line(ctx,'#ffffff67',1,[[x+dx-width/2+2,top+13],[x+dx+width/2-2,top+13]]);
      }
      const treating=recent||active;
      const approach=treating?clamp((treating.frame.progress-.46)/.54,0,1):0;
      const patientSeat=treating?.person.shelterHandoff.chair;
      const patientSide=patientSeat?.x<x?-1:1;
      const medicX=x+16+(patientSeat?patientSeat.x-patientSide*27-x-16:0)*approach;
      const medicY=top+30+(patientSeat?patientSeat.y-16-top-30:0)*approach;
      const glow=ctx.createRadialGradient(x,top+28,6,x,top+28,70);
      glow.addColorStop(0,'#ffe5a94a');glow.addColorStop(1,'#ffe5a900');ellipse(ctx,x,top+28,78,47,glow);
      drawCivilian(ctx,{id:'shelter_medic',look:'medic',vip:true,hp:100,x:medicX,y:medicY},{now,scale:.84,directional:true,
        face:patientSeat?Math.atan2(patientSeat.y-medicY,patientSeat.x-medicX):Math.PI/2,
        blend:approach>0&&approach<1&&!quiet?.55:0,phase:approach*8,caring:!!recent});
    }else{
      drawMapHouse(ctx,left,top,w,h,{roof:'#567469',roofRise:57,lit:true,doorOpen:true,doorWidth:opening});
      ctx.fillStyle='#e3ead7';rounded(ctx,x-15,top-13,30,24,4);ctx.fill();
      ctx.fillStyle='#39705d';ctx.fillRect(x-3,top-9,6,16);ctx.fillRect(x-8,top-4,16,6);
    }
    ctx.fillStyle='#d5c8a3';ctx.fillRect(x-opening/2,y-2,opening,7);
    ctx.fillStyle='#9c9f83';ctx.fillRect(x-opening/2-5,y+5,opening+10,10);
    for(const side of [-1,1]){
      ctx.fillStyle='#e3f5cb';ctx.fillRect(x+side*opening/2-2,y-9,4,21);
    }
    for(const dy of [28,43,58])line(ctx,'#bbefb7',3,[[x-9,y+dy+6],[x,y+dy],[x+9,y+dy+6]]);
    for(const patient of patients){
      const {person,frame}=patient;
      if(frame.received&&(!reveal||occupiedSeats.get(person.shelterHandoff.slot%4)!==patient))continue;
      drawCivilian(ctx,{...person,x:frame.x,y:frame.y,injured:person.shelterHandoff.injured,following:frame.blend>0,evac:false,secured:false},
        {now,scale:.9,face:frame.face,directional:true,blend:frame.blend,phase:frame.phase,
          seatBlend:frame.seatBlend,relief:frame.relief,noGround:frame.inside});
    }
    const scale=clamp(uiScale,1,2.25),width=160*scale,labelH=23*scale;
    const center=view&&view.w>width+16?clamp(x,view.x+width/2+8,view.x+view.w-width/2-8):x;
    let labelY=top-(reveal?16:65)-labelH;
    if(view&&scale>1.2&&y>view.y+view.h*.70)labelY=Math.min(labelY,view.y+view.h*.67-labelH);
    if(view&&labelY<view.y+8&&y>view.y)labelY=y+70;
    reserveCanopyLabel(ctx,center,labelY+labelH/2,width,labelH);
    ctx.fillStyle='#132d28';rounded(ctx,center-width/2,labelY,width,labelH,6);ctx.fill();
    ctx.strokeStyle='#a8d9a3';ctx.lineWidth=1.4;ctx.stroke();
    ctx.fillStyle='#ecffe6';ctx.textAlign='center';ctx.font=`900 ${10*scale}px system-ui`;
    const safe=people.filter(p=>p.evac||p.secured).length;
    const label=recent?`MEDIC HANDOFF • ${safe} SAFE`:active?'WALKING IN TO MEDIC':safe?`SHELTER • ${safe} SAFE`:'SHELTER ENTRANCE';
    ctx.fillText(label,center,labelY+15*scale,width-10);
    ctx.restore();
  }

  const tigerSteering=new WeakMap(),tigerTurns=new WeakMap();
  const turnDelta=(target,from)=>Math.atan2(Math.sin(target-from),Math.cos(target-from));

  function noteTigerSteering(tiger,heading){
    tigerSteering.set(tiger,heading);
  }

  function sampleTigerTurn(previous,{x,y,heading,lookHeading,facing=1,enabled=true},at){
    const direction=Number.isFinite(heading)?heading:facing<0?Math.PI:0;
    if(!previous||!enabled||!previous.enabled||at<=previous.at||at-previous.at>250||Math.hypot(x-previous.x,y-previous.y)>80){
      return {x,y,at,enabled,bodyAngle:direction,headAngle:direction,load:0,active:false,facing};
    }
    const dt=at-previous.at;
    const bodyAngle=previous.bodyAngle+turnDelta(direction,previous.bodyAngle)*(1-Math.exp(-dt/82));
    const headGoal=bodyAngle+clamp(turnDelta(Number.isFinite(lookHeading)?lookHeading:direction,bodyAngle),-1.12,1.12);
    const headAngle=previous.headAngle+turnDelta(headGoal,previous.headAngle)*(1-Math.exp(-dt/28));
    const lead=turnDelta(headAngle,bodyAngle);
    const desiredLoad=clamp((Math.max(Math.abs(lead),Math.abs(turnDelta(direction,bodyAngle)))-.10)/.85,0,1);
    const load=previous.load+(desiredLoad-previous.load)*(1-Math.exp(-dt/(desiredLoad>previous.load?36:95)));
    const profile=Math.cos(bodyAngle);
    return {x,y,at,enabled,bodyAngle,headAngle,load,active:true,facing:Math.abs(profile)<.075?previous.facing:Math.sign(profile)};
  }

  function trackTigerTurn(tiger,point,at){
    const next=sampleTigerTurn(tigerTurns.get(tiger),{...point,lookHeading:tigerSteering.get(tiger)},at);
    tigerTurns.set(tiger,next);
    return next;
  }

  // Derive presentation from real state only; never alter damage, capture or AI.
  function tigerVisualState(entity={},options={}){
    const now=Number(options.now??Date.now()),hp=Number(entity.hp),max=Number(entity.hpMax);
    const asleep=!!entity.captured||!!entity.cage;
    const dead=!asleep&&(!!entity.carcass||!!entity.defeated||entity.alive===false||(Number.isFinite(hp)&&hp<=0));
    const tagged=!dead&&!asleep&&!!entity.tranqTagged;
    const slowed=!dead&&!asleep&&(!!entity.rubberSlowed||now<Number(entity.rubberSlowUntil||0));
    const injured=!dead&&!asleep&&max>0&&Number.isFinite(hp)&&hp/max<=.36;
    const lethal=!asleep&&!!entity.lethalWounded;
    const attack=options.attack||(entity.attackWarnings||[]).find(a=>now<Number(a.resolveAt)+420);
    const interrupted=now<Number(entity.holdUntil||0)||now<Number(entity.staggerUntil||0);
    const validAttack=!dead&&!asleep&&!interrupted&&attack&&Number(entity.lastRubberHitAt||0)<=Number(attack.startedAt||0);
    const strikeKind=String(attack?.kind||'pounce'),groundStrike=['claw','bite','strike'].includes(strikeKind);
    const warning=!dead&&!asleep&&!interrupted&&(validAttack&&now<Number(attack.resolveAt)||now<Number(entity.pounceWindupUntil||0));
    const pounceProgress=validAttack&&now>=Number(attack.resolveAt)?clamp((now-Number(attack.resolveAt))/420,0,1):
      options.pouncing&&Number(entity.pounceWindupUntil)>0?clamp((now-Number(entity.pounceWindupUntil))/Math.max(420,Number(entity.huntStateUntil||0)-Number(entity.pounceWindupUntil)),0,1):0;
    const striking=!!validAttack&&now>=Number(attack.resolveAt)&&now<Number(attack.resolveAt)+420;
    const pouncing=!dead&&!asleep&&!interrupted&&!warning&&!groundStrike&&(striking||pounceProgress>0&&pounceProgress<1||!!options.pouncing);
    const windupStart=Number(attack?.startedAt||0),windupEnd=Number(attack?.resolveAt||entity.pounceWindupUntil||0);
    const coil=warning&&!groundStrike?(windupStart>0?clamp((now-windupStart)/Math.max(1,windupEnd-windupStart),0,1):.7):0;
    const awareness=String(entity.awarenessState||"calm").toLowerCase();
    const aggressive=!dead&&!asleep&&(warning||pouncing||options.roaring||["attacking","blood_frenzy"].includes(awareness));
    const labels=asleep?["TRANQUILIZED"]:dead?["DEAD"]:lethal?["LETHAL WOUND"]:tagged?["TRANQ TAGGED"]:warning?[`${strikeKind.toUpperCase()} — DODGE!`]:pouncing?["POUNCE"]:striking?[strikeKind.toUpperCase()]:aggressive?[awareness==="blood_frenzy"?"BLOOD FRENZY":"AGGRESSIVE"]:injured?["WEAKENED"]:[];
    if(!asleep&&!dead&&slowed)labels.push("SLOWED");
    const healthLabel=lethal?'INJURED':'WEAKENED';
    if(!asleep&&!dead&&injured&&!labels.includes(healthLabel))labels.push(healthLabel);
    const cue=(encounters||globalThis.TigerEncounters)?.intent(entity,now,{attack});
    return {asleep,dead,tagged,slowed,injured,lethal,warning:!!warning,pouncing:!!pouncing,pounceProgress,coil,aggressive,striking,strikeKind,cue,label:labels.join(" • ")};
  }
  function drawTigerEndView(ctx,{x,y,scale,direction,amount,phase,blend,leap,landing,coil,shake,wet,wetPose,detail,state,coat,dark,stripe,cream,
    armored,footing,ledge,reaction,hit,swim,paddle}){
    const rear=direction.vertical<0,slant=direction.horizontal;
    const lunge=state.striking?Math.sin(Math.PI*state.pounceProgress):0;
    const swipe=state.strikeKind==='claw'?lunge:0;
    const mouth=state.strikeKind==='bite'?lunge:0;
    const climb=(footing?.rise||0)*blend,brake=(footing?.brace||0)*blend+ledge;
    const stride=state.warning?0:blend*(1-climb*.16-brake*.12),prepare=state.warning?4+coil*5:0;
    ctx.save();ctx.globalAlpha*=amount;ctx.translate(x,y-leap*14);ctx.scale(scale,scale);
    if(reaction)ctx.rotate(slant*reaction*.09);
    const tailX=-slant*12+Math.sin(phase-.7)*6*stride-shake*7;
    function tail(baseY,tipY){
      line(ctx,dark,7,[[0,baseY],[tailX,tipY+7],[tailX-6,tipY]]);
      line(ctx,coat,4.5,[[0,baseY-1],[tailX,tipY+7],[tailX-6,tipY]]);
      line(ctx,stripe,3.5,[[tailX-2,tipY+6],[tailX-6,tipY]]);
      line(ctx,stripe,2,[[tailX-3,tipY+11],[tailX+1,tipY+13]]);
    }
    if(!rear&&swim<1){
      ctx.save();ctx.globalAlpha*=1-swim;tail(-13,-35);ctx.restore();
    }
    function paws(front){
      for(const side of [-1,1]){
        const step=contactStep(phase+(side>0?Math.PI:0)+(front?0:Math.PI*.62),7,5);
        const reach=front?(leap*9+landing*3)+(side>0?swipe*12:0):0;
        const base=front?(rear?-2:13):(rear?13:1);
        const lift=step.lift*stride+step.settle*(climb*(front?5:2)+brake*(front?2:1));
        const groundY=base+10+step.offset*stride*(rear?-1:1)-lift+reach;
        const px=side*(front?10.5:11.5)+slant*(front?7:-4)+side*Math.max(landing,swipe*.4,brake*.35)*4;
        const py=groundY-stairFootHeight(footing,px,groundY,scale,1);
        line(ctx,dark,9,[[px,base-12],[px-side*1.9,py-8],[px,py]]);
        line(ctx,coat,6,[[px,base-12],[px-side*1.9,py-8],[px,py-1]]);
        line(ctx,stripe,1.8,[[px-3,py-8],[px+3,py-7]]);
        ellipse(ctx,px,py+1,5.2,3.2,cream);
        for(const offset of [-2,0,2])line(ctx,dark,.65,[[px+offset,py+1],[px+offset,py+2.7]]);
        if(wet>.06){
          ellipse(ctx,px,py+2.1,4.5,1.1,`rgba(136,104,72,${wet*.63})`);
          if(amount>=.5&&!state.pouncing&&!state.striking)stampRiverTrack(ctx,wetPose,(front?2:0)+(side>0?1:0),step,x+px*scale,y+(py+2)*scale,scale);
        }
      }
    }
    function visiblePaws(front){
      if(!swim)return paws(front);
      if(swim>=1)return;
      ctx.save();ctx.globalAlpha*=1-riverEase(.36,1,swim);
      paws(front);ctx.restore();
    }
    visiblePaws(rear);
    const fur=ctx.createLinearGradient(-19,-23,17,19);
    fur.addColorStop(0,dark);fur.addColorStop(.46,coat);fur.addColorStop(.76,coat);fur.addColorStop(1,dark);
    ellipse(ctx,-slant*4,rear?-6:-9,rear?14:13,22,fur,-slant*.36);
    ellipse(ctx,slant*7,rear?0:4+prepare*.55,rear?15:16,17,fur,slant*.18);
    for(const side of [-1,1]){
      for(let i=0;i<4;i++){
        const sy=-19+i*8,px=side*(12+i*.9);
        line(ctx,stripe,2.45,[[px-slant*3,sy],[side*(7+i*.92),sy+4],[side*(3+i*.79),sy+5]]);
      }
      if(detail)line(ctx,`rgba(255,224,173,${.46+wet*.14})`,.9,[[side*13,-19],[side*16,-14],[side*15,-6]]);
    }
    for(const sign of [-1,1]){
      for(let row=0;row<3;row++){
        const py=(rear?-6:-27)+row*5;
        line(ctx,stripe,1.35,[[slant*5,py],[sign*5+slant*4,py+1],[sign*10+slant*3,py+4]]);
      }
    }
    if(!rear)ellipse(ctx,slant*5,10,10,12,cream,slant*.17);
    if(armored){
      const plateY=rear?-12:-23;
      ctx.fillStyle='#425360';rounded(ctx,-12,plateY,24,12,3);ctx.fill();
      line(ctx,'#b2c3c8',1,[[-10,plateY+3],[-6,plateY+1],[6,plateY+1],[10,plateY+3]]);
      for(const px of [-7,0,7])ellipse(ctx,px,plateY+7,1,1,'#d3dfe1');
    }
    visiblePaws(!rear);
    const headY=(rear?-24:-3)-swim*(rear?1:16)+paddle*.6+prepare+landing*4+shake*2+(rear?-1:1)*mouth*4-climb*4+brake*2.5;
    const headX=slant*(rear?14:11);
    ctx.save();ctx.translate(headX,headY);if(shake)ctx.rotate(shake*.15);
    for(const side of [-1,1]){
      ellipse(ctx,side*10.5,-11,5,5.6,stripe,side*.36);
      ellipse(ctx,side*10.5,-11.5,3.6,3,rear?cream:dark,side*.36);
    }
    ellipse(ctx,0,-1,13.8,12.2,fur);
    for(const side of [-1,1]){
      line(ctx,stripe,1.9,[[side*9,-9],[side*5,-7],[side*3,-8]]);
      line(ctx,stripe,1.6,[[side*12,-4],[side*8,-2],[side*10,1]]);
    }
    if(rear){
      line(ctx,stripe,1.65,[[-4,-11],[-2,-8],[0,-9],[2,-8],[4,-11]]);
      for(const side of [-1,1]){
        line(ctx,stripe,1.6,[[side*13,1],[side*9,4],[side*4,4]]);
        line(ctx,stripe,1.3,[[side*11,6],[side*6,8],[side*3,7]]);
        line(ctx,cream,.9,[[side*12,2],[side*13,5],[side*11,7]]);
      }
    }
    // Paired brow saddles, cheek fans and a divided muzzle in the head-on view.
    if(!rear){
      const gape=Math.max(mouth,state.aggressive?.2:0);
      const mask=ctx.createLinearGradient(-1,-13,1,12);
      mask.addColorStop(0,dark);mask.addColorStop(.35,coat);mask.addColorStop(.81,coat);mask.addColorStop(1,cream);
      ellipse(ctx,0,0,14,12,mask);
      ellipse(ctx,0,9+gape*4,6.5,4,cream);
      if(gape>.03)ellipse(ctx,0,8,5,2+gape*5,'#422023');
      for(const side of [-1,1]){
        ctx.save();ctx.scale(side,1);
        ellipse(ctx,11,-11,3.3,3.5,stripe,.35);ellipse(ctx,11,-11,2.3,2.4,'#b99773',.35);
        ellipse(ctx,11,-11.6,1.7,1.4,cream,.35);
        line(ctx,cream,3.8,[[8,-6],[13,1],[14,4],[9,8],[6,8]]);
        line(ctx,cream,2.8,[[4,-7],[8,-5],[8,-1],[5,0]]);
        line(ctx,stripe,1.2,[[.3,-11],[4,-10],[7,-8]]);
        line(ctx,stripe,1.1,[[.5,-8],[3,-7],[4,-5]]);
        line(ctx,stripe,.8,[[1,-6],[2,-4]]);
        line(ctx,stripe,1.65,[[10,-7],[11,-2],[10,2],[6,5]]);
        line(ctx,stripe,1.25,[[13,-5],[14,1],[12,4],[9,5]]);
        line(ctx,stripe,1,[[6,1],[8,0],[8,1]]);
        line(ctx,stripe,1.4,[[9,-3.8],[5,-3],[3,-2],[4,1]]);
        ellipse(ctx,5.5,-2.5,2.4,1.65,stripe,-.29);
        ellipse(ctx,5.25,-2.6,1.46,1.12,'#dba53f',-.29);
        ellipse(ctx,5,-2.6,.73,1.06,'#191816');ellipse(ctx,5.6,-3.1,.4,.4,'white');
        if(gape>.1)line(ctx,cream,1.15,[[4,7],[3.7,9+gape*3]]);
        ellipse(ctx,3.3,6,4.35,3.4,cream,.12);
        for(let j=0;j<(detail?4:2);j++){
          ellipse(ctx,3.2+j%2,5+j*.8,.37,.32,stripe);
          line(ctx,cream,.38,[[5,6+j*.6],[10,5+j],[18-j,4+j*2.6]]);
        }
        line(ctx,stripe,.72,[[0,7],[1,8],[4,8.4]]);
        ctx.restore();
      }
      ctx.fillStyle=stripe;ctx.beginPath();ctx.moveTo(-3,4);ctx.lineTo(3,4);ctx.lineTo(0,7);ctx.fill();
      line(ctx,'#bc7565',1.1,[[-1.8,4.6],[0,5],[1.8,4.6]]);
    }
    ctx.restore();
    if(rear)tail(3,27);
    if(state.tagged)line(ctx,'#8eddd9',1.7,[[-12,-7],[-20,-14]]);
    if(state.slowed)line(ctx,'#83cedd',1.4,[[-7,24],[0,28],[7,24]]);
    if(state.lethal)line(ctx,'#8a3d32',1.7,[[11,-12],[8,-6],[12,-3]]);
    if(hit){ctx.strokeStyle=state.slowed?'#a5dce9':'#f0c79e';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(9,-9,5,0,TAU);ctx.stroke();}
    ctx.restore();
  }

  // Deterministic streaks stay below the paws and tactical overlays.
  // A pin may start between paints. The previous completed battlefield frame
  // still owns the road segments, bridge decks and puddles at these world coordinates.
  function impactSurface(ctx,x,y,waterZones){
    const frame=ctx&&terrainFrames.get(ctx);
    const zones=waterZones||frame?.waterZones||[];
    for(const zone of zones){
      if(waterTerrain.onBridge(zone,x,y))return 'paved';
      if(waterTerrain.depth(zone,x,y)>0)return 'water';
    }
    if(!frame)return 'dirt';
    const ground=terrainAt(frame,x,y);
    if(ground==='paved')return 'paved';
    if(ground==='puddle'||frame.wet)return 'mud';
    if(ground==='grass')return 'grass';
    return 'dirt';
  }

  // The same short contact trail is used by boots, braking paws and the pin camera.
  function drawImpactTrail(ctx,x,y,surface,progress,options={}){
    const {length=25,force=1,angle=0}=options;
    const reduced=globalThis.TigerCombatFeel?.settings()?.reducedFlashes;
    const water=surface==='water',grass=surface==='grass',mud=surface==='mud',road=surface==='paved';
    const u=clamp(progress,0,1),fade=1-riverEase(.48,1,u);
    if(fade<=0)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    ctx.globalAlpha*=fade;
    for(const side of [-1,1]){
      const front=options.front||0,ground=side*6;
      const back=front-length;
      line(ctx,water?'rgba(168,242,242,.74)':mud?'#452e22':grass?'#364620':road?'#242e37':'#664426',
        mud?3.3:2.1,[[back,ground],[front,ground]]);
      if(grass){
        for(let i=0;i<8;i++){
          const px=back+length*i/8;
          line(ctx,i%2?'#879c4e':'#667d3d',1.35,[[px,ground+side*1.3],[px+4.5,ground-side*1.4]]);
        }
      }else if(mud){
        line(ctx,'#af8761',.8,[[back,ground+2],[front-2,ground+2]]);
        ellipse(ctx,front,ground,4,2.4,'#67432b');
      }else if(water){
        ctx.strokeStyle='rgba(181,237,249,.75)';ctx.lineWidth=1;
        ctx.beginPath();ctx.ellipse(front,ground,4+u*15,1.4+u*4,0,0,TAU);ctx.stroke();
      }
      if(reduced||road||options.light)continue;
      const lift=Math.sin(u*Math.PI)*force;
      for(let i=0;i<7;i++){
        const spread=(water?5:3)+i*(water?5:3);
        const px=front+(9+i*5)*u*force;
        const py=ground+side*spread*u-lift*(7+(i*11)%19);
        if(water){
          line(ctx,'rgba(158,224,241,.73)',1.7,[[px-4,py+4*lift],[px,py]]);
          ellipse(ctx,px,py,1.5,.95,'#d1f7f3');
        }else if(mud){
          ellipse(ctx,px,py,2+i%3,1.6+i%2,'#573522',side*.62);
          line(ctx,'#b58e62',.7,[[px-1,py-1],[px+1,py-1]]);
        }else if(grass){
          line(ctx,i%2?'#aabb69':'#567439',1.45,[[px,py],[px+4,py-side*2]]);
        }else{
          if(i%2===0)ellipse(ctx,px,py,4+6*lift,3+4*lift,'rgba(225,190,130,.34)',side*.35);
          ellipse(ctx,px,py,1.5+i%2,1.15,i%2?'#c99a63':'#62442a');
        }
      }
    }
    ctx.restore();
  }

  function drawSkid(ctx,x,y,pose){
    const u=(pose.age-pose.skidStart)/490;
    if(u<0||u>=1)return;
    // Retain the actual planting point while the tiger turns back to face the player.
    const front=24+5*pose.brake,heading=pose.slideHeading;
    const surface=impactSurface(ctx,x+Math.cos(heading)*front,y+25+Math.sin(heading)*front);
    drawImpactTrail(ctx,x,y+25,surface,u,{length:46*pose.skid,angle:heading,
      front,force:1.4,light:activeTerrain(ctx)?.heavy});
  }
  function drawTiger(ctx,entity={},options={}){
    const contact=options.contact;
    if(contact){
      const heading=contact.facing<0?Math.PI:0;
      entity={...entity,heading,attackWarnings:[],pounceWindupUntil:0};
      options={...options,heading,aimHeading:heading,facing:contact.facing,attack:null,
        walking:false,running:false,turn:null,pouncing:false,roaring:true,reaction:0};
    }
    const rush=options.rush;
    if(rush){
      const heading=rush.heading;
      options={...options,heading,aimHeading:heading,facing:Math.cos(heading)<0?-1:1,
        turn:{active:true,bodyAngle:heading,headAngle:rush.look,load:rush.brake,facing:Math.cos(heading)<0?-1:1},
        walking:rush.blend>.04,running:true,blend:rush.blend,phase:rush.phase,
        moveX:Math.cos(heading),moveY:Math.sin(heading),pouncing:false,roaring:false,crouching:false,
        attack:null};
      entity={...entity,heading,attackWarnings:[],pounceWindupUntil:0};
    }
    const crossing=!entity.captured&&!entity.carcass&&!entity.defeated&&entity.alive!==false&&Number(entity.hp)>0&&drawRiverActor(ctx,entity,options,drawTiger,'tiger');
    if(crossing)return crossing;
    if(options.swimming&&!entity.captured&&!entity.carcass&&!entity.defeated&&entity.alive!==false&&Number(entity.hp)>0){
      const scale=clamp(options.scale??(entity.boss?1.28:entity.type==="Armored"?1.08:.98),.2,4);
      return drawSwimming(ctx,entity,{...options,scale,turn:null},drawTiger,true);
    }
    const now=Number(options.now??Date.now()),state=tigerVisualState(entity,{...options,now});
    const x=Number(entity.x)||0,y=Number(entity.y)||0,boss=!!entity.boss;
    const scale=clamp(options.scale??(boss?1.28:entity.type==="Armored"?1.08:.98),.2,4);
    const turn=options.turn?.active&&!state.asleep&&!state.dead&&!state.warning&&!state.pouncing&&!state.striking
      &&!options.roaring&&now>=Number(entity.holdUntil||0)&&now>=Number(entity.staggerUntil||0)?options.turn:null;
    const phase=Number(options.phase)||0;
    const attack=options.attack||(entity.attackWarnings||[]).find(cue=>now<Number(cue.resolveAt)+420);
    const dx=Number(attack?.x)-x,dy=Number(attack?.y)-y;
    const strikeHeading=(state.warning||state.pouncing||state.striking)&&now<Number(attack?.resolveAt)+420&&Math.hypot(dx,dy)>3?Math.atan2(dy,dx):null;
    const heading=strikeHeading??options.aimHeading??turn?.bodyAngle??options.heading??entity.heading??(options.facing<0?Math.PI:0);
    const swim=options.riverPose?.swim||0;
    const paddle=options.riverPose?.paddle||0;
    const direction=!contact&&!state.asleep&&!state.dead&&(actorDirection(ctx,entity,options,'tiger',heading)||
      (swim?{vertical:Math.sin(heading),horizontal:Math.cos(heading),mirror:Math.cos(heading)<0?-1:1}:null));
    const endView=direction?riverEase(.52,.86,Math.abs(direction.vertical)):0;
    const facing=direction?.mirror??(Number(turn?.facing??options.facing)<0?-1:1);
    const bodyWidth=turn ? .72+.28*Math.abs(Math.cos(turn.bodyAngle)) : 1;
    const headProfile=turn?Math.cos(turn.headAngle)*facing:1;
    const headDepth=turn?Math.sin(turn.headAngle):0;
    const weight=turn?.load||0;
    const blend=clamp(options.blend??(options.walking?1:0),0,1);
    const moving=!!options.walking&&blend>.03&&!state.asleep&&!state.dead&&!state.warning;
    const running=moving&&(options.running||options.gait==="run"||options.gait==="sprint");
    const flight=state.pounceProgress;
    const leap=state.pouncing?Math.sin(clamp(flight/.78,0,1)*Math.PI):0;
    const landing=state.pouncing&&flight>.78?Math.sin(clamp((flight-.78)/.22,0,1)*Math.PI):0;
    const footing=moving&&!state.pouncing&&!state.striking&&!options.roaring?
      groundFooting(ctx,x,y,options,blend,direction?.angle??(Number(entity.heading??(facing<0?Math.PI:0))||0),facing):null;
    const uphill=footing?.rise||0,downhill=footing?.brace||0;
    const ledge=ledgeLanding(footing,scale)*blend;
    const pitch=(downhill*.12-uphill*.14)*blend+ledge*.13;
    const posture=state.cue?.pose||{head:0,ears:0,tail:0,crouch:0};
    const crouch=(1-swim)*(state.warning?5+state.coil*5:Math.max(options.crouching?2:0,posture.crouch)+landing*7+ledge*4);
    const bob=moving?Math.abs(Math.sin(phase))*(running?2.2:.7):0;
    const rest=state.asleep||state.dead;
    const motion=globalThis.TigerCombatFeel?.settings().reducedFlashes ? .3 : 1;
    const hitLeft=Number(entity.hitFlashUntil||entity.hitUntil||0)-now;
    const hitReaction=hitLeft>0&&hitLeft<400?Math.sin(Math.PI*clamp(hitLeft/320,0,1))*motion:0;
    const reaction=rest||contact?0:Math.max(clamp(options.reaction,0,1),hitReaction);
    const identity=String(entity.id||"")+" "+String(entity.name||entity.alias||"");
    const ghost=/ghost|shade|phantom/i.test(identity),blood=/blood/i.test(identity),ancient=/ancient/i.test(identity);
    const colors=options.palette||{},wetPose=options.wetPose,wet=wetPose?.wet||0;
    const coat=wetColor(colors.body||(blood?"#b9432f":ghost?"#dbe6ed":ancient?"#eabd48":"#d9832e"),wet);
    const dark=wetColor(blood?"#682c26":ghost?"#91a6b3":ancient?"#9d7024":"#a85520",wet);
    const sinceExit=wetPose?.exit&&!wetPose.depth?wetPose.at-wetPose.exit.at:0;
    const shakePhase=clamp((sinceExit-410)/465,0,1);
    const shake=wet>.40&&!rest&&!moving&&!state.warning&&!state.pouncing&&!state.striking&&!options.roaring?
      Math.sin(shakePhase*TAU*2.5)*Math.sin(shakePhase*Math.PI)*motion:0;
    if(wetPose)wetPose.shake=Math.abs(shake);
    const stripe=colors.stripe||"#242b2b",cream=colors.belly||(ghost?"#f4f8fa":"#ffedc9");
    const hit=!globalThis.TigerCombatFeel?.settings().reducedFlashes&&now<Number(entity.hitFlashUntil||entity.hitUntil||0);
    const detail=scale>=.8&&!globalThis.TigerSmoothPlay?.policy().battery;
    const legBase=rest?17:26;
    const sun=options.noGround?0:canopyActor(ctx,x,y,scale,moving?blend:0,79,{
      tiger:true,protect:rest||state.warning||state.pouncing||state.striking||now<Number(entity._fieldPounceResolveAt||0),
      branchDy:options.moveY??Math.sin(Number(entity.heading)||0)
    });
    const box=(x,y,w,h,color,r=2)=>{ctx.fillStyle=color;rounded(ctx,x,y,w,h,r);ctx.fill();};
    if(!options.noGround&&moving&&!state.pouncing)pressGrass(ctx,x,y+legBase*scale,blend,options.moveX??facing,options.moveY??0);
    if(!options.noGround){
      drawGroundShadow(ctx,x,y-(rest?11:1)*scale,32-leap*3,scale,leap);
      if(!leap)ellipse(ctx,x,y+(rest?29:27)*scale,30*scale,2.6*scale,"rgba(10,17,10,.18)");
    }
    if(rush&&!options.noGround)drawSkid(ctx,x,y,rush);
    if(endView<1){
      ctx.save();ctx.globalAlpha*=1-endView;ctx.translate(x,y);ctx.scale(facing*scale*bodyWidth,scale);
      ctx.translate(-state.coil*4,crouch-bob-leap*14*motion+(rest?13:0));
      if(contact){
        Object.assign(contact,{coat,stripe,cream});
        ctx.translate(0,-crouch+bob); // lock the jaw height independently of idle breathing
      }
      if(rush){ctx.translate(0,4*rush.brake-9*rush.lift);ctx.rotate(.12*rush.brake-.09*rush.lift);}
      if(reaction>0||leap>0){ctx.rotate(-reaction*.10-leap*.12*motion);ctx.translate(-reaction*2,reaction*2);}
      if(shake)ctx.rotate(shake*.045);
      if(contact?.kind==="claw"){
        const torque=Math.sin(contact.swipe*Math.PI)*contact.reach;
        ctx.translate(0,3*torque);ctx.rotate(-.075*torque);
      }
      const sway=!rest&&!state.warning&&!state.striking?paddle:0;
      ctx.rotate(pitch||sway*.035||0);
      // Follow the tail's tangent so each band stays wrapped around the curve.
      const tailWave=paddle*4+(moving?Math.sin(phase-.7)*(running?7:3):0)+(rest?0:posture.tail)-weight*headDepth*2-shake*6;
      const trail=running||state.pouncing||rush;
      const drop=rest?19:trail?2:32-20*swim;
      const tailEnd=rest?-62:trail?-71:-64-6*swim;
      function tailPoint(u){
        const v=1-u;
        return [-29*v*v*v-3*48*v*v*u+3*(tailEnd+10)*v*u*u+tailEnd*u*u*u,
          (rest?5:-12)*v*v*v+3*((rest?11:-16)+tailWave*.3)*v*v*u+3*(drop+tailWave)*v*u*u+(drop-8+tailWave*.65)*u*u*u];
      }
      let prior=tailPoint(0);
      if(rest)line(ctx,dark,5,[[-24,0],prior,[-40,11]]);
      const sections=detail?18:13;
      for(let i=1;i<=sections;i++){
        const pt=tailPoint(i/sections);
        const band=i>=sections-1||i%3===0;
        line(ctx,band?stripe:dark,5.3-i*.105,[prior,pt]);
        if(!band)line(ctx,coat,3.6-i*.08,[[prior[0],prior[1]-.6],[pt[0],pt[1]-.6]]);
        prior=pt;
      }
      // Compact cubic contours in local coat coordinates, shared by both profiles.
      function fur(fill,x0,y0,...curves){
        ctx.beginPath();ctx.moveTo(x0,y0);
        for(let i=0;i<curves.length;i+=6)ctx.bezierCurveTo(curves[i],curves[i+1],curves[i+2],curves[i+3],curves[i+4],curves[i+5]);
        ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      }
      const shade="rgba(49,21,12,.32)",rim="rgba(255,238,188,.32)";
      function leg(lx,index,front){
        const paired=index===0||index===3;
        const legPhase=phase+(running?(paired?0:Math.PI):index*Math.PI*.5);
        const step=contactStep(legPhase,(running?15:10)*(options.riverPose?.stride??1)*(1-uphill*.11-downhill*.22),
          (running?7:3)+uphill*(lx>0?5:2));
        // The far forepaw takes the load as the near shoulder swings across.
        const planted=index===1&&contact?.kind==='claw'?Math.sin(Math.PI*contact.swipe)*contact.reach:0;
        const gaitSwing=moving?step.offset*blend:0;
        const reach=state.pouncing?(lx<0?-14*leap+8*landing:21*leap+8*landing):state.coil*(lx<0?6:-3);
        const swing=(rest?0:state.pouncing||state.coil?reach:state.striking&&lx>0?Math.sin(flight*Math.PI)*15:gaitSwing*(state.injured&&index===2?.45:1))*(1-planted);
        const lift=(state.pouncing?leap*(lx<0?5:9):(moving?step.lift*blend:0))*(1-planted);
        const pinLeg=options.pinPose?.legs[index];
        const knee=lx+swing*.4+(front?2:-3),foot=pinLeg?pinLeg.x:lx+swing+(moving?0:front?1:-2)+(rush?.brake||0)*(lx>0?8:-4);
        const groundOffset=footing?clamp(foot*footing.groundX,-6,6):0;
        const tread=stairFootHeight(footing,foot*bodyWidth,legBase,scale,facing);
        const fy=pinLeg?pinLeg.y:legBase-lift-crouch+bob-2*planted-(lx>0?4*(options.riverPose?.climb||0):0)-groundOffset-foot*pitch-tread;
        // The chest shifts over a supporting foreleg while its paw stays on the gait path.
        const brace=lx>0?2*planted+step.contact*(weight*(front?1+headDepth*.28:1-headDepth*.28)+downhill*blend+ledge*1.8):0;
        // The stifle leads the hock. The forearm drops from a trailing elbow.
        const hind=lx<0;
        const jointX=pinLeg?knee:hind?foot-3-swing*.24:foot*.76+knee*.24-2+brace;
        const jointY=pinLeg?fy-5:fy-(hind?9:6);
        const root=lx+brace*2-1+(moving?step.offset*blend*.17:0);
        const bend=hind?root+8+swing*.52:root-2+swing*.31;
        const joint=pinLeg?7+(fy-7)*.49:Math.min(7+brace,fy-7);
        if(!options.noGround&&!rest&&!state.pouncing)drawFootContact(ctx,foot,legBase-crouch+bob+1,step,moving?blend:0,front?4.5:3.5,x+foot*facing*scale*bodyWidth,y+(legBase+1)*scale);
        ctx.save();
        if(rest){
          ctx.translate(0,14);
          if(hind){
            fur(front?coat:dark,lx-9,-9,lx-6,-19,lx+10,-13,lx+16,2,lx+4,5,lx-12,4,lx-9,-9);
            for(let k=0;k<3;k++)fur(stripe,lx-9,-11+k*4,lx-7,-8+k*4,lx-1,-10+k*4,lx+6,-6+k*4,lx+1,-11+k*4,lx-2,-9+k*4,lx-9,-11+k*4);
          }
          line(ctx,front?coat:dark,6,[[lx-3,-1],[lx+6,1],[lx+17,1]]);
          ellipse(ctx,lx+18,1,5,2.5,cream);
          ctx.restore();return;
        }
        const limb=ctx.createLinearGradient(root-6,0,root+4,3);
        limb.addColorStop(0,dark);limb.addColorStop(.42,front?coat:dark);
        limb.addColorStop(.76,front?coat:dark);limb.addColorStop(1,front?coat:dark);
        fur(limb,root-8,-6,root-10,3,bend-6,joint,bend-4,joint+1,
          bend-3,joint+3,jointX-4,jointY-2,jointX-3,jointY+1,
          jointX-2,jointY+3,foot-3,fy+2,foot,fy+2,
          foot+6,fy+1,jointX+2,jointY+2,jointX+3,jointY,
          jointX+4,jointY-2,bend+5,joint+1,bend+5,joint-2,
          bend+6,joint-6,root+9,-10,root+3,-13,root-1,-15,root-7,-12,root-8,-6);
        ctx.save();ctx.clip();
        fur(shade,root-9,-8,root-5,4,bend-2,1,bend-1,joint,bend-2,joint+3,jointX,fy,foot,fy+2,foot-14,fy+4,root-14,8,root-9,-8);
        if(!front){ctx.fillStyle=shade;ctx.fillRect(-70,-20,140,55);}
        for(let i=0;i<(detail?5:3);i++){
          const u=i*.20,px=root+(bend-root)*u,py=-7+i*4;
          fur(stripe,px-10,py,px-6,py-1,px+2,py+1,px+3-i,py+2.7,px-3,py+1,px-7,py+5,px-10,py);
        }
        fur(stripe,jointX-4,jointY-5,jointX-2,jointY-2,jointX+1,jointY-3,jointX+3,jointY-3,jointX,jointY,jointX-2,jointY-2,jointX-4,jointY-5);
        fur(cream,foot-4,fy-2,foot,fy-1,foot+1,fy-7,foot+4,fy-8,foot+4,fy,foot,fy+3,foot-4,fy-2);
        if(front){
          fur(shade,root-5,-10,root+5,-8,root+7,-1,bend,6,bend+3,0,root+3,-6,root-5,-10);
          fur(rim,root-7,-9,root-4,-15,root+1,-13,root+6,-10,root+1,-11,root-2,-12,root-7,-9);
        }
        line(ctx,rim,.85,[[jointX+2,jointY],[foot+2,fy]]);
        ctx.restore();
        fur(front?cream:"#c6a476",foot-2.9,fy,foot-1,fy-3,foot+6,fy-2,foot+6,fy+1,foot+6,fy+3,foot-5,fy+3,foot-2.9,fy);
        ctx.restore();
        if(wet>.06&&!rest){
          ellipse(ctx,foot+2,fy+2.1,4.5,1.4,`rgba(136,104,72,${wet*.66})`);
          if(endView<.5&&!state.pouncing&&!state.striking)stampRiverTrack(ctx,wetPose,index,step,x+foot*facing*scale*bodyWidth,y+(fy+crouch-bob+2)*scale,scale);
        }
        if(front&&detail)for(let n=0;n<2;n++)line(ctx,"#bda98d",.6,[[foot+n*2,fy],[foot+1+n*2,fy+2]]);
      }
      // Four articulated legs are distance-driven; idle tigers do not tread in place.
      function visibleLegs(front){
        const fading=swim>0&&!options.pinPose;
        if(fading&&swim>=1)return;
        if(fading){ctx.save();ctx.globalAlpha*=1-riverEase(.36,1,swim);}
        if(front){
          leg(-29,2,true);
          if(contact?.kind!=="claw")leg(21,3,true);
        }else{
          leg(-16,0,false);leg(13,1,false);
        }
        if(fading)ctx.restore();
      }
      visibleLegs(false);
      ctx.save();
      if(rest){ctx.translate(0,9);ctx.scale(1,.82);}
      const body=ctx.createLinearGradient(0,-21,0,10);
      body.addColorStop(0,dark);body.addColorStop(.18,coat);body.addColorStop(.49,coat);body.addColorStop(.78,dark);body.addColorStop(1,cream);
      // Scapula, rib cage and tucked flank are one continuous outline.
      fur(body,-38,-5,-39,-15,-33,-20,-23,-19,-12,-18,-4,-16,9,-20,
        15,-23,22,-22,30,-19,36,-13,32,3,24,9,14,13,4,7,-5,6,
        -16,4,-18,1,-25,6,-34,9,-38,2,-38,-5);
      ctx.save();ctx.clip();
      fur(cream,-29,6,-16,-3,-12,4,1,3,12,3,18,10,32,-2,31,13,-18,19,-29,6);
      fur(shade,-29,-17,-10,-9,-11,-1,-14,6,-10,0,-9,-12,-29,-17);
      fur(rim,-38,-9,-30,-26,-11,-11,12,-21,-8,-6,-23,-24,-38,-9);
      fur(shade,4,11,19,0,9,-12,19,-19,12,-9,26,6,4,11);
      fur(shade,-38,-6,-34,-20,3,-14,18,-21,2,-17,-34,-23,-38,-6);
      fur(shade,-21,5,-12,2,6,8,16,3,13,10,-7,6,-21,5);
      // Broken, branching stripes taper independently along the ribs.
      for(const [sx,tip,bow,width] of [[-37,-7,2,3],[-33,1,6,3],[-27,-4,6,2],[-22,4,5,3.3],[-17,1,3,1.6],[-13,7,6,3],[-7,-3,3,1.9],[-4,8,4,3.5],[3,5,2,2],[8,3,-1,3],[13,-3,-4,2],[18,1,-6,3.4],[24,-3,-7,2.6],[30,-2,-7,3]]){
        fur(stripe,sx,-22,sx+bow*.3,-14,sx+bow+(sx%3),-9,sx+bow,tip,
          sx+bow+width*.9,-8,sx+width,-14,sx+width,-22);
        if(width>2.8)fur(stripe,sx+bow,-7,sx+bow+2,-6,sx+bow+4,-4,sx+bow+3,tip-1,sx+bow+3,-5,sx+bow-2,-6,sx+bow,-11);
      }
      for(const sx of [-19,-9,-1,6,12]){
        fur(stripe,sx,10,sx-2,6,sx+1,4,sx-3,-1,sx+3,4,sx+1,7,sx+3,10);
      }
      if(detail){
        ctx.beginPath();ctx.strokeStyle='rgba(255,237,197,.25)';ctx.lineWidth=.34;
        for(let i=0;i<32;i++){
          const fx=-37+(i*17.38)%68,fy=-19+(i*9.87)%27;
          ctx.moveTo(fx,fy);ctx.lineTo(fx-1.7,fy+.8);
        }
        ctx.stroke();
      }
      if(swim&&detail){
        ctx.strokeStyle='rgba(202,242,237,.43)';ctx.lineWidth=.75;ctx.beginPath();
        ctx.moveTo(-36,-11);ctx.bezierCurveTo(-30,-23,-18,-15,-9,-17);
        ctx.moveTo(-2,-17);ctx.quadraticCurveTo(8,-18,16,-21);ctx.stroke();
      }
      if(wet>.06){
        const glint=`rgba(224,217,173,${wet*.57})`,clumps=`rgba(73,49,31,${wet*.64})`;
        for(let i=0;i<(detail?8:4);i++){
          const px=-28+i*(detail?7:15),py=i%2?-12:2;
          line(ctx,glint,1.1,[[px-1,py-2],[px+2,py],[px+4,py+3]]);
          line(ctx,clumps,.85,[[px+1,py+1],[px+4,py+5],[px+5,py+5]]);
        }
      }
      ctx.restore();
      if(sun>.025){
        ctx.strokeStyle=`rgba(255,218,147,${sun*.71})`;ctx.lineWidth=1.7;ctx.beginPath();
        ctx.moveTo(-31,-10);ctx.quadraticCurveTo(-23,-19,-10,-17);ctx.moveTo(-3,-17);ctx.quadraticCurveTo(13,-22,22,-15);ctx.stroke();
      }
      // Connect the throat to the breast even as the head lowers.
      fur(body,15,-21,24,-22,34,-18,40,-10,38,-2,31,-1,25,6,18,5,24,-9,15,-21);
      fur(stripe,18,-20,23,-20,29,-17,29,-13,25,-17,21,-16,18,-20);
      fur(stripe,18,-17,25,-15,24,-13,26,-10,22,-14,20,-12,18,-17);
      fur(cream,24,-6,28,-5,31,-3,34,-4,32,0,30,4,25,9,27,6,26,5,25,5,24,7,24,8,22,9,25,4,27,0,24,-6);
      fur(shade,24,-7,27,-3,31,-4,34,-4,30,1,27,-2,24,-7);
      if(entity.type==="Armored"){
        box(-19,-20,31,11,"#425360",3);line(ctx,"#b2c3c8",1,[[-16,-18],[9,-18]]);
        for(const px of [-13,-3,7])ellipse(ctx,px,-14,1,1,"#d3dfe1");
      }
      ctx.restore();
      visibleLegs(true);
      if(contact?.kind==="claw"){
        ctx.save();ctx.globalAlpha*=1-contact.touch;
        drawTigerGrip(ctx,0,0,{...contact,facing:1,scale:1});ctx.restore();
      }
      // Head, muzzle, ears, eyes and whiskers.
      const lift=contact||options.pinPose?0:swim*12-paddle*.75;
      if(lift){
        fur(coat,13,-20,22,-20,27,-19-lift,35,-17-lift,40,-10-lift,31,-4,23,-1,19,-5,23,-14,13,-20);
        fur(stripe,17,-20,22,-21,24,-21-lift,29,-19-lift,23,-17-lift,23,-18,17,-20);
        fur(stripe,19,-17,24,-17,24,-18-lift,29,-16-lift,25,-13-lift,23,-15,19,-17);
      }
      const headY=-8-lift+(rest?14:state.injured?Math.max(3,posture.head):posture.head)+weight+headDepth*4;
      const headReach=rest?6:(contact||options.pinPose)?0:5;
      const headX=30+headReach-weight*2-(1-Math.abs(headProfile))*8;
      ctx.save();
      if(options.pinPose){
        // Carry the neck with the lunge, keeping the base tucked into the striped shoulder.
        const lean=options.pinPose.lean;
        ellipse(ctx,24+lean*.5,-5,10+lean*.55,11,coat,.12);
        line(ctx,stripe,1.8,[[21,-16],[24,-12],[25,-7]]);
        line(ctx,stripe,1.2,[[24,-15],[27,-11],[28,-8]]);
        ctx.translate(lean,lean*.38);
      }
      if(contact?.neck){
        ellipse(ctx,24+contact.neck*.5,-4,10+contact.neck*.6,11,coat,.14);
        ctx.translate(contact.neck,0);
      }
      ctx.translate(headX,contact?-11:headY+shake*2.4+(moving?Math.sin(phase+.45)*blend*1.1:0));
      if(options.pinPose)ctx.rotate(options.pinPose.neck);
      if(shake)ctx.rotate(shake*.15);
      ctx.scale(.86*(.69+.31*Math.abs(headProfile))*(headProfile<0?-1:1),1);
      if(!contact&&!options.pinPose&&!rest)ctx.scale(.86,.86);
      const earTilt=rest?0:posture.ears;
      const mouth=contact?contact.jaw:state.strikeKind==="bite"&&state.striking?Math.sin(Math.PI*flight):0;
      const open=rest?0:Math.max(mouth,state.aggressive?.24:0);
      ctx.save();ctx.translate(4,-10);if(earTilt)ctx.rotate(-earTilt);
      ellipse(ctx,0,0,3.1,3.6,stripe);ellipse(ctx,.3,.3,2,2.6,dark);ctx.restore();
      const faceCoat=ctx.createLinearGradient(-9,-12,5,11);
      faceCoat.addColorStop(0,dark);faceCoat.addColorStop(.33,coat);faceCoat.addColorStop(.7,coat);faceCoat.addColorStop(1,dark);
      fur(faceCoat,-15,5,-14,-11,-5,-12,2,-11,10,-10,9,-4,15,0,19,1,19,6,14,8,6,11,-3,13,-11,11);
      // White sideburns extend into pointed guard hairs below the cheek.
      fur(cream,-12,-6,-10,1,-3,-2,3,2,1,8,5,9,7,11,0,10,-4,14,-11,14,-9,13,-8,12,-8,11,-10,12,-13,12,-16,12,-12,10,-12,8,-11,7,-13,8,-15,8,-17,8,-14,5,-12,1,-12,-6);
      fur(shade,-12,-2,-8,7,-6,6,-5,11,-8,8,-11,6,-12,-2);
      fur(stripe,-14,-4,-10,-1,-7,-1,-2,2,-9,2,-9,0,-14,-4);
      fur(stripe,-14,2,-9,4,-6,3,-4,7,-8,4,-11,6,-14,2);
      fur(stripe,-10,10,-7,8,-2,10,2,5,0,10,-6,11,-10,10);
      fur(stripe,-9,-10,-5,-10,-1,-6,-1,-3,-4,-7,-9,-6,-9,-10);
      fur(stripe,-3,-12,1,-9,3,-10,3,-6,1,-8,-4,-8,-3,-12);
      fur(stripe,2,-11,5,-10,7,-9,8,-6,6,-8,3,-7,2,-11);
      ctx.save();ctx.translate(-8,-9);if(earTilt)ctx.rotate(earTilt);
      ellipse(ctx,0,0,3.6,4.4,stripe);ellipse(ctx,.1,-.8,1.8,1.4,cream);
      fur(dark,1,3,1,0,2,-3,3,-3,4,-1,4,1,1,3);ctx.restore();
      fur(cream,-2,-3,1,-7,6,-6,8,-3,4,-4,2,-2,-2,-3);
      fur(cream,0,-1,4,-2,6,-1,9,-2,7,0,3,1,0,-1);
      fur(stripe,-7,-3,-2,-3,1,-5,8,-2,3,-1,1,-2,-7,-3);
      if(!rest&&!state.tagged){
        ellipse(ctx,5,-2,2.55,1.4,stripe,.16);
        ellipse(ctx,5.35,-2,1.45,1.05,'#d9a349');
        ellipse(ctx,5.7,-2,.62,1.05,'#151612');ellipse(ctx,6,-2.5,.34,.34,'white');
      }
      fur(stripe,7,-2,8,3,3,4,1,5,2,2,6,2,7,-2);
      fur(rim,8,-4,12,-1,15,1,18,2,13,1,10,0,8,-4);
      // Hinge the chin at the cheek, keeping the whisker pads fixed to the skull.
      ctx.save();ctx.translate(5,7);if(open)ctx.rotate(open*.52);
      fur(cream,-2,0,4,1,11,-2,14,0,14,5,7,6,3,4,1,3,0,2,-2,0);
      fur(stripe,0,0,5,0,9,-1,14,0,11,2,5,2,0,0);
      ctx.restore();
      if(open>.04){
        fur('#421e19',5,6,8,8,16,5,18,7,15,8+open*7,10,8+open*6,5,6);
        line(ctx,'#d5847a',1,[[9,8+open*2],[14,8+open*4]]);
        fur(cream,14,6,15,7,15,9+open*3,14,10+open*2,14,9,13,8,12,7);
      }
      fur(cream,4,6,6,3,12,1,18,3,23,4,20,9,16,8,10,9,9,6,4,6);
      fur(stripe,15,1,17,.4,20,1,21,2,21,4,19,5,18,5,17,4,16,2,15,1);
      line(ctx,'#bc8077',.85,[[16.8,1.7],[19,1.8],[20,2.4]]);
      line(ctx,stripe,.65,[[18.5,4],[18,7.5],[15,8]]);
      if(detail){
        for(let i=0;i<4;i++){
          const h=4+i*.85;
          ellipse(ctx,11+i%2*2,h,.42,.35,stripe);
          line(ctx,'rgba(255,252,231,.85)',.35,[[12,h],[19,h-.7],[26-i,h-3+i*2]]);
          line(ctx,rim,.42,[[-8,2+i*2],[-13,6+i*2]]);
        }
      }
      ctx.restore();
      if(state.tagged&&!rest){
        line(ctx,"#8eddd9",1.7,[[-13,-6],[-20,-14]]);box(-22,-17,5,4,"#b6f3f0",1);
      }
      if(state.slowed&&!rest)line(ctx,"#83cedd",1.5,[[-18,18],[-10,21],[-3,18]]);
      if(state.lethal&&!rest)line(ctx,"#8a3d32",1.7,[[-16,-4],[-11,1],[-13,5]]);
      if(hit){ctx.strokeStyle=state.slowed?"#a5dce9":"#f0c79e";ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(8,-6,6,0,TAU);ctx.stroke();}
      ctx.restore();
    }
    if(endView>0)drawTigerEndView(ctx,{x,y,scale,direction,amount:endView,phase,blend:moving?blend:0,leap:leap*motion,landing,
      coil:state.coil,shake,wet,wetPose,detail,state,coat,dark,stripe,cream,armored:entity.type==='Armored',footing,ledge,reaction,hit,swim,paddle});
    if(options.showState!==false&&state.label)drawTigerState(ctx,x,y,scale,state);
    return {x,y,labelY:y-(boss?79:61),barY:y-(boss?67:50),state};
  }

  function drawTigerState(ctx,x,y,scale,state){
    ctx.save();ctx.font="800 9px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";
    const w=Math.min(210,Math.max(90,state.label.length*5.7));
    ctx.fillStyle="rgba(6,17,24,.9)";rounded(ctx,x-w/2,y+35*scale,w,17,5);ctx.fill();
    ctx.fillStyle=state.asleep||state.tagged?"#b3e7df":state.lethal?"#ffb7a8":state.aggressive?"#ffc3a5":"#e5d9bd";
    ctx.fillText(state.label,x,y+43.5*scale);
    ctx.restore();
  }

  function storyFamilyForLevel(level=1){
    const chapter=clamp(Math.ceil(Math.max(1,Number(level)||1)/10),1,10);
    return ["forest","suburbs","forest","downtown","suburbs","industrial","forest","downtown","suburbs","industrial"][chapter-1];
  }

  function seeded(index,seed=17){
    const value=Math.sin((index+1)*12.9898+seed*78.233)*43758.5453;
    return value-Math.floor(value);
  }

  function terrainDetailReduced(options){
    return !!options.heavy||!!globalThis.TigerSmoothPlay?.policy().battery;
  }

  function rotorGrassPressure(wash,x,y){
    if(!wash?.strength)return 0;
    const dx=x-wash.x,dy=(y-wash.y)*1.34;
    const distance=Math.hypot(dx,dy);
    const falloff=Math.max(0,1-distance/wash.radius);
    return wash.strength*falloff*(.84+.16*Math.sin(wash.phase-distance*.065));
  }

  // Anchor each texture to a fixed world grid. The sampling rate can fall on
  // slow frames without moving the remaining details along with the camera.
  function drawGroundTexture(ctx,view={},options={}){
    const x=Number(view.x)||0,y=Number(view.y)||0,w=Math.max(1,Number(view.w)||1),h=Math.max(1,Number(view.h)||1);
    const heavy=terrainDetailReduced(options),urban=/downtown|industrial/i.test(String(options.family||""));
    const frame=activeTerrain(ctx);
    if(frame){
      frame.urban=urban;
      frame.heavy||=heavy;
      frame.objectives=(options.clearZones||[]).filter(zone=>zone.objective);
      if(options.waterZones)frame.waterZones=options.waterZones;
    }
    const patchSize=230;
    const patchStride=Math.max(1,Math.ceil(Math.sqrt(w*h/(patchSize*patchSize*55))));
    ctx.save();
    for(let row=Math.floor((y-225)/patchSize);row<=Math.floor((y+h+225)/patchSize);row+=1){
      if(row%patchStride)continue;
      for(let col=Math.floor((x-270)/patchSize);col<=Math.floor((x+w+270)/patchSize);col+=1){
        if(col%patchStride)continue;
        const index=col*173+row*317,noise=seeded(index,27);
        const cx=(col+seeded(index,16))*patchSize,cy=(row+seeded(index,42))*patchSize;
        const radius=80+noise*115;
        if(cx+radius<x||cx-radius>x+w||cy+radius*.65<y||cy-radius*.65>y+h)continue;
        const soil=noise>.66;
        if(frame&&soil&&!urban)frame.soil.push({x:cx,y:cy,radius});
        const color=urban?(soil?'157,142,111':'5,19,27'):(soil?'168,122,72':noise>.28?'121,155,75':'8,46,32');
        ctx.save();ctx.translate(cx,cy);ctx.scale(1,.65);
        const patch=ctx.createRadialGradient(0,0,radius*.08,0,0,radius);
        patch.addColorStop(0,`rgba(${color},${soil?.25:.20})`);
        patch.addColorStop(.52,`rgba(${color},${soil?.13:.105})`);
        patch.addColorStop(1,`rgba(${color},0)`);
        ctx.fillStyle=patch;ctx.fillRect(-radius,-radius,radius*2,radius*2);ctx.restore();
      }
    }
    const cellSize=GRASS_CELL;
    const stride=Math.max(heavy?2:1,Math.ceil(Math.sqrt(w*h/(cellSize*cellSize*210))));
    for(let row=Math.floor((y-20)/cellSize);row<=Math.floor((y+h+20)/cellSize);row+=1){
      if(row%stride)continue;
      for(let col=Math.floor((x-20)/cellSize);col<=Math.floor((x+w+20)/cellSize);col+=1){
      if(col%stride)continue;
        const {n,x:gx,y:gy}=grassTuft(col,row);
        if(urban){
          ctx.fillStyle=n>.5?"rgba(202,197,171,.20)":"rgba(2,12,18,.25)";ctx.fillRect(gx,gy,2+n*3,1);
        }else{
          const bend=frame?.bends.size?frame.bends.get(`${col},${row}`):null;
          const pressure=bend&&!underObjective(frame,gx,gy,10)?grassPressure(bend,frame.now):0;
          const storm=options.storm;
          const gust=storm?storm.wind*(17+7*Math.sin(storm.now/540-gx*.014-gy*.009)):0;
          const wash=options.rotorWash,rotor=rotorGrassPressure(wash,gx,gy);
          const away=rotor?clamp((gx-wash.x)/38,-1,1):0;
          const lean=gust+(pressure?bend.lean*19*pressure:0)+away*24*rotor;
          const flatten=Math.abs(gust)*.20+(pressure?bend.flatten*8*pressure:0)+9*rotor;
          ellipse(ctx,gx+3,gy+3,8+n*8,2+n*2,"rgba(12,39,26,.12)",-.3);
          ctx.strokeStyle=pressure+rotor>.14?"rgba(182,207,125,.58)":n>.5?"rgba(177,204,112,.42)":"rgba(117,160,86,.36)";
          ctx.lineWidth=1.15;ctx.beginPath();ctx.moveTo(gx-3,gy+3);ctx.quadraticCurveTo(gx-4+lean*.35,gy-2,gx-8+lean,gy-6+flatten);
          ctx.moveTo(gx,gy+3);ctx.quadraticCurveTo(gx+lean*.4,gy-4,gx+3+lean,gy-9-n*3+flatten);
          if(!heavy){ctx.moveTo(gx+2,gy+2);ctx.quadraticCurveTo(gx+4+lean*.5,gy-3,gx+8+lean,gy-5+flatten*.6);}
          ctx.stroke();
        }
        if(n>.61){ctx.fillStyle="rgba(208,185,132,.29)";ctx.fillRect(gx+12,gy+4,2+n*2,1.4);}
      }
    }
    ctx.restore();
  }

  function drawTerrainPath(ctx,points,width,options={}){
    if(points.length<2)return;
    const dirt=options.surface==='dirt',heavy=terrainDetailReduced(options);
    const frame=activeTerrain(ctx);
    if(frame){
      const margin=width/2+(dirt?5:(options.edgeWidth??12)/2);
      for(let i=1;i<points.length;i++){
        const [ax,ay]=points[i-1],[bx,by]=points[i];
        frame.roads.push({ax,ay,dx:bx-ax,dy:by-ay,width:margin,material:dirt?'dirt':'paved',
          minX:Math.min(ax,bx)-margin,maxX:Math.max(ax,bx)+margin,minY:Math.min(ay,by)-margin,maxY:Math.max(ay,by)+margin});
      }
    }
    ctx.save();ctx.lineCap=options.butt?'butt':'round';ctx.lineJoin='round';
    const paint=(color,size)=>{
      ctx.strokeStyle=color;ctx.lineWidth=size;
      ctx.beginPath();ctx.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
      ctx.stroke();
    };
    if(dirt){
      paint('rgba(149,118,71,.15)',width+40);
      paint('rgba(159,126,78,.25)',width+25);
      paint('rgba(83,66,46,.44)',width+12);
    }else{
      paint('rgba(140,133,99,.17)',width+26);
      paint(options.edge||'#34434a',width+(options.edgeWidth??12));
    }
    paint(options.color||(dirt?'#806345':'#414d5a'),width);
    paint(dirt?'rgba(217,179,123,.14)':'rgba(187,196,199,.052)',width*.64);
    if(!heavy&&dirt){
      const view=options.view;
      const step=32;
      ctx.fillStyle='rgba(230,194,138,.24)';
      for(let i=1;i<points.length;i++){
        const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y;
        const length=Math.hypot(dx,dy);
        if(!length)continue;
        const ux=dx/length,uy=dy/length;
        const middle=view?((view.x+view.w/2-x)*ux+(view.y+view.h/2-y)*uy):length/2;
        const range=view?Math.hypot(view.w,view.h)/2+width:length/2;
        const first=Math.max(1,Math.floor((middle-range)/step));
        const end=Math.min(Math.floor(length/step),Math.ceil((middle+range)/step));
        for(let sample=first;sample<end;sample++){
          const noise=seeded(sample+i*97,29);
          const along=(sample+noise*.5)*step,side=(seeded(sample+i*97,38)-.5)*width*.9;
          ctx.fillRect(x+ux*along-uy*side,y+uy*along+ux*side,1+noise*2,1.4);
        }
      }
    }
    ctx.restore();
  }
  function drawMapTree(ctx,x,y,size=1,options={}){
    const s=clamp(size,.25,3),heavy=terrainDetailReduced(options);
    const opacity=sceneryOpacity({x:x-39*s,y:y-48*s,w:81*s,h:80*s},options.clearZones);
    if(!opacity)return;
    const seed=Math.floor(x*13+y*29),gold=seeded(seed,23)>.72;
    ctx.save();ctx.translate(x,y);ctx.scale(s,s);
    if(opacity<1)ctx.globalAlpha*=opacity;
    // Crown shadow follows the same world-space sun as the trunk contact.
    if(!sceneryOpacity({x:x+20*s,y:y+14*s,w:52*s,h:28*s},options.clearZones))ellipse(ctx,0,24,10,3,shade(.18));
    else{
      line(ctx,shade(.17),5,[[0,24],[47*SHADOW_X,23+47*SHADOW_Y]]);
      drawContactShadow(ctx,0,23,33,9,{height:47,alpha:.92});
      ellipse(ctx,0,24,11,3,shade(.25));
    }
    const trunk=ctx.createLinearGradient(-6,0,7,0);trunk.addColorStop(0,"#a87943");trunk.addColorStop(.42,"#76502f");trunk.addColorStop(1,"#3f3425");
    ctx.fillStyle=trunk;ctx.beginPath();ctx.moveTo(-5,25);ctx.lineTo(-4,-14);ctx.lineTo(3,-17);ctx.lineTo(6,25);ctx.closePath();ctx.fill();
    line(ctx,"#5b432b",2,[[-1,8],[-10,-9]]);line(ctx,"#ad8049",1,[[-2,17],[-1,-6]]);
    const clusters=[[-18,-6,16], [15,-5,18],[0,-12,23],[-12,-22,17],[9,-26,16],[0,-32,13]];
    for(const [dx,dy,r] of clusters){
      const crown=ctx.createRadialGradient(dx-r*.3,dy-r*.38,1,dx,dy,r);
      crown.addColorStop(0,gold?'#8eb35e':"#66a953");crown.addColorStop(.45,gold?'#557e46':"#37894b");crown.addColorStop(1,"#185638");
      if(heavy)ellipse(ctx,dx,dy,r,r*.88,crown);
      else{ctx.fillStyle=crown;ctx.beginPath();ctx.moveTo(dx+r,dy);for(let leaf=1;leaf<=10;leaf++){const a=leaf*TAU/10,mid=a-TAU/20,ruff=r*(1.03+(leaf%3)*.025);ctx.quadraticCurveTo(dx+Math.cos(mid)*ruff,dy+Math.sin(mid)*ruff*.86,dx+Math.cos(a)*r*.94,dy+Math.sin(a)*r*.83);}ctx.closePath();ctx.fill();}
      if(!heavy)for(let i=0;i<4;i++){
        const lx=dx-r*.60+i*r*.32,ly=dy-r*.35+seeded(seed+i,81)*r*.62;
        ctx.fillStyle=i%3===2?'rgba(9,54,34,.32)':'rgba(178,211,118,.33)';
        ctx.beginPath();ctx.moveTo(lx-3,ly+1);
        ctx.quadraticCurveTo(lx-4,ly-5,lx+5,ly-3);ctx.quadraticCurveTo(lx+4,ly+2,lx-3,ly+1);ctx.fill();
      }
    }
    line(ctx,"#6d5334",1.3,[[-3,22],[-9,26]]);line(ctx,"#b18a52",.8,[[3,22],[9,25]]);
    line(ctx,"rgba(153,199,106,.38)",1.3,[[-25,-10],[-20,-16],[-15,-17]]);
    if(!heavy&&opacity===1){
      // Small ferns live inside the tree's existing scenery footprint.
      for(const side of [-1,1]){
        const root=side*13,tip=root+side*9;
        line(ctx,'#83a465',1,[[root,27],[root+side*5,21],[tip,19]]);
        ctx.fillStyle='#4b8a52';ctx.beginPath();ctx.moveTo(root,27);
        ctx.quadraticCurveTo(root-side*6,20,root-side*7,18);
        ctx.quadraticCurveTo(root+side*3,22,root,27);ctx.fill();
        ctx.fillStyle='#639e53';ctx.beginPath();ctx.moveTo(root,26);
        ctx.quadraticCurveTo(tip,18,tip+side*6,21);ctx.quadraticCurveTo(tip,26,root,26);ctx.fill();
      }
    }
    ctx.restore();
  }
  // Border Jungle's west-bank approach. Positions are in the shared chapter's
  // world coordinates. Bank trees follow the real shoreline as it curves.
  const borderJungleTrees=[
    [312,1888,1.16],[470,1985,1.40],[678,1902,1.23],[846,2063,1.34],[1080,1870,1.56],
    [735,1650,1.60],[932,1596,1.20],[1195,1500,1.50],[1452,1580,1.26],[1628,1718,1.40],
    [1280,2008,1.28],[1510,1955,1.48],[1830,1992,1.34],[2065,1908,1.62],[2240,2008,1.43],
    [770,1234,1.48],[970,1034,1.15],[1172,830,1.60],[785,690,1.40],[1140,596,1.37],
    [349,0,1.35],[626,0,1.10],[1055,0,1.42],[1345,0,1.29],[1604,0,1.60],[1938,0,1.42],[2178,0,1.24]
  ];

  function canopyFade(bounds,zones){
    let alpha=1;
    for(const {x,y,r,top=y-r,bottom=y+r} of zones){
      const dx=Math.max(0,Math.abs(bounds.x-x)-bounds.rx-r);
      const dy=Math.max(0,top-bounds.y-bounds.ry,bounds.y-bounds.ry-bottom);
      const edge=(dx*dx+dy*dy)/924;
      if(edge===0)return 0;
      if(edge<1)alpha=Math.min(alpha,edge);
    }
    return alpha;
  }

  function canopyActor(ctx,x,y,scale,pace,r,{tiger=false,protect=false,branchDy=null}={}){
    const frame=activeTerrain(ctx),canopy=frame?.canopy;
    if(frame?.mountain){
      const rx=(tiger?71:42)*scale+15,ry=(tiger?68:56)*scale+15;
      frame.mountain.actors.push({x,y:y-18*scale,rx,ry});
    }
    if(!canopy)return 0;
    const foot=y+(tiger?26:29)*scale,halfWidth=(tiger?58:23)*scale;
    const body={left:x-halfWidth,right:x+halfWidth,top:y-(tiger?31:36)*scale,bottom:foot+3*scale};
    canopy.actors.push({x,y,r:Math.max(30,r*scale),top:y-(tiger?113:85)*scale,bottom:y+44*scale,pace,foot,body,protect,branchDy});
    let light=0;
    for(const tree of canopy.trees){
      const dx=(x-tree.sunX)/(69*tree.s),dy=(y+18*scale-tree.sunY)/(36*tree.s);
      const local=clamp(1-dx*dx-dy*dy,0,1);
      light=Math.max(light,local*local);
    }
    return light*canopy.daylight;
  }

  function reserveCanopyLabel(ctx,x,y,width,height){
    const frame=activeTerrain(ctx);
    if(frame?.canopy)frame.canopy.labels.push({x,y,r:width/2+5,top:y-height-5,bottom:y+6});
    if(frame?.mountain)frame.mountain.actors.push({x,y:y-height*.45,rx:width*.56+8,ry:height+10});
  }

  function paintedLeaf(ctx,x,y,dx,dy,width,color){
    const len=Math.hypot(dx,dy)||1,sideX=dy/len*width,sideY=-dx/len*width;
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+dx*.48+sideX,y+dy*.48+sideY,x+dx,y+dy);
    ctx.quadraticCurveTo(x+dx*.64-sideX,y+dy*.64-sideY,x,y);ctx.fill();
  }

  function drawCanopyTrunk(ctx,tree,foreground=false){
    const {x,y,s}=tree;
    ctx.save();ctx.translate(x,y);ctx.scale(s,s);
    if(!foreground){
      ellipse(ctx,5,4,33,8,'rgba(10,27,19,.26)',-.09);
      ctx.fillStyle='#5a5137';ctx.beginPath();ctx.moveTo(-32,6);ctx.quadraticCurveTo(-12,-4,-9,-25);
      ctx.lineTo(-7,-86);ctx.lineTo(9,-96);ctx.quadraticCurveTo(5,-42,12,-15);
      ctx.quadraticCurveTo(14,-1,30,3);ctx.quadraticCurveTo(16,8,4,1);
      ctx.quadraticCurveTo(-5,12,-32,6);ctx.fill();
    }
    const bark=ctx.createLinearGradient(-12,0,12,0);
    bark.addColorStop(0,'#373d2c');bark.addColorStop(.36,'#887351');bark.addColorStop(.58,'#736448');bark.addColorStop(1,'#3a432d');
    ctx.fillStyle=bark;ctx.beginPath();ctx.moveTo(-13,2);ctx.quadraticCurveTo(-3,-27,-8,-58);
    ctx.lineTo(-11,-89);ctx.lineTo(10,-99);ctx.quadraticCurveTo(3,-46,14,0);
    ctx.quadraticCurveTo(6,-3,0,4);ctx.quadraticCurveTo(-8,-1,-13,2);ctx.fill();
    line(ctx,'#9b8457',1.25,foreground?[[-5,-14],[-1,-37],[-2,-60]]:[[-25,5],[-13,0],[-5,-14],[-1,-37],[-2,-60]]);
    line(ctx,'#4c4934',1.55,[[10,1],[5,-15],[3,-36],[4,-58],[5,-73]]);
    if(!foreground)line(ctx,'#819053',1.65,[[-16,2],[-8,-5],[-5,-19],[-4,-25]]);
    ctx.restore();
  }

  const branchReach=72;
  const branchKey=(id,side)=>id*2+(side>0?1:0);

  function branchBend(state,now){
    if(!state||now<state.at||now-state.at>560)return 0;
    if(state.releasedAt===null)return state.bend;
    const age=Math.max(0,now-state.releasedAt);
    // A short, damped spring takes the tip just past its resting position.
    return state.bend*Math.exp(-age/108)*Math.cos(age/78);
  }

  function updateLowBranches(tree,canopy,now){
    const {id,x,y,s}=tree,{actors,branches,quiet,lite}=canopy;
    for(const side of [-1,1]){
      const key=branchKey(id,side),previous=branches.get(key);
      if(quiet){branches.delete(key);continue;}
      let load=0;
      for(const actor of actors){
        if(actor.protect||actor.pace<=.08||!Number.isFinite(actor.branchDy))continue;
        const reach=side*(actor.x-x)/s;
        if(reach<18||reach>branchReach+18||Math.abs(actor.foot-y)>74*s)continue;
        const along=clamp((reach-18)/(branchReach-18),0,1);
        const height=y+(-58+19*along)*s;
        const gap=Math.max(0,actor.body.top-height,height-actor.body.bottom);
        const contact=clamp(1-gap/(18*s),0,1)*clamp(1-Math.abs(reach-55)/43,0,1);
        const pressure=contact*clamp(actor.pace*1.9,0,1);
        const push=pressure*(actor.branchDy<-.25?-1:1);
        if(Math.abs(push)>Math.abs(load))load=push;
      }
      if(Math.abs(load)>.025){
        const dt=clamp(now-(previous?.at??now-16),1,85);
        const bend=branchBend(previous,now),amplitude=lite ? .58 : 1;
        branches.set(key,{bend:bend+(load*amplitude-bend)*(1-Math.exp(-dt/43)),at:now,releasedAt:null});
      }else if(previous&&previous.releasedAt===null){
        branches.set(key,{bend:branchBend(previous,now),at:now,releasedAt:now});
      }
    }
  }

  function drawLowBranch(ctx,tree,side,bend,lite,darkness,zones){
    const {x,y,s}=tree;
    const tipY=-39+bend*21,tipX=branchReach-bend*bend*4;
    const opacity=canopyFade({x:x+side*47*s,y:y-46*s,rx:37*s,ry:43*s},zones);
    if(opacity<=.02)return;
    ctx.save();ctx.translate(x,y);ctx.scale(side*s,s);ctx.globalAlpha*=opacity;
    ctx.strokeStyle=darkness?'#354d40':'#4b573a';ctx.lineWidth=4.2;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(4,-59);ctx.quadraticCurveTo(33,-60+bend*6,tipX,tipY);ctx.stroke();
    ctx.strokeStyle=darkness?'#57745a':'#899867';ctx.lineWidth=1.15;
    ctx.beginPath();ctx.moveTo(6,-60);ctx.quadraticCurveTo(33,-61+bend*6,tipX,tipY-1);ctx.stroke();
    const count=lite?3:6;
    for(let i=0;i<count;i++){
      const t=.37+.58*i/(count-1),u=1-t;
      const px=u*u*4+2*u*t*33+t*t*tipX,py=u*u*-59+2*u*t*(-60+bend*6)+t*t*tipY;
      const spread=(i%2?-1:1)*(12+(1-t)*11);
      const leafX=12+5*t,leafY=spread+bend*6*t;
      paintedLeaf(ctx,px,py,leafX,leafY,5.5,darkness?'#325748':i%2?'#477a47':'#64964e');
      if(!lite)line(ctx,darkness?'#638368':'#9ab66f',.66,[[px,py],[px+leafX*.68,py+leafY*.68]]);
    }
    ctx.restore();
  }

  function drawTrunkDepth(ctx,tree,{actors,labels,zones,softTrunks}){
    const {x,y,s}=tree;
    const bark={left:x-15*s,right:x+15*s,top:y-101*s,bottom:y+5*s};
    const overlaps=box=>box.left<bark.right&&box.right>bark.left&&box.top<bark.bottom&&box.bottom>bark.top;
    const behind=[],excluded=[];
    let alpha=1;
    for(const actor of actors){
      if(!overlaps(actor.body))continue;
      const depth=y-actor.foot;
      if(depth<=0||actor.protect){excluded.push(actor.body);continue;}
      const shoulder=clamp(Math.abs(x-actor.x)/((actor.body.right-actor.body.left)*.44),0,1);
      const crossing=clamp(depth/(12*s),0,1);
      // Show the bark edge at a shallow overlap. At the center of the
      // crossing the actor must still read through the trunk.
      alpha=Math.min(alpha,(softTrunks ? .12+shoulder*.25 : .17+shoulder*.42)*crossing);
      behind.push(actor.body);
    }
    if(!behind.length||alpha<.015)return;
    for(const label of labels){
      const box={left:label.x-label.r,right:label.x+label.r,top:label.top,bottom:label.bottom};
      if(overlaps(box))excluded.push(box);
    }
    for(const point of zones){
      if(!point.objective)continue;
      const box={left:point.x-point.r,right:point.x+point.r,top:point.top,bottom:point.bottom};
      if(overlaps(box))excluded.push(box);
    }
    const rect=box=>ctx.rect(box.left,box.top,box.right-box.left,box.bottom-box.top);
    ctx.save();ctx.beginPath();
    for(const box of behind)rect(box);
    ctx.clip();
    // Intersect each cutout separately so overlapping protected areas never
    // cancel one another. Far-side actors give way only inside the bark.
    for(const box of excluded){
      ctx.beginPath();rect(bark);rect(box);ctx.clip('evenodd');
    }
    ctx.globalAlpha*=alpha;
    drawCanopyTrunk(ctx,tree,true);
    ctx.restore();
  }

  function canopyTreesInView(view,chapter,river,onRoad,waterZones,structures,zones){
    const trees=[],spacing=chapter.canopySpacing,{width,height}=chapter.world;
    const onlyDry=(x,y,s)=>!waterZones.some(zone=>waterTerrain.overlaps(zone,{x:x-35*s,y:y-12*s,w:70*s,h:27*s}));
    function add(id,x,y,s){
      const pad=174*s;
      if(x+pad<view.x||x-pad>view.x+view.w||y+pad<view.y||y-pad>view.y+view.h||
        onRoad(x,y,26*s)||!onlyDry(x,y,s)||
        structures.some(rect=>x+33*s>=rect.x&&x-33*s<=rect.x+rect.w&&y+12*s>=rect.y&&y-18*s<=rect.y+rect.h)||
        zones.some(p=>p.objective&&Math.hypot(p.x-x,p.y-y)<p.r+32*s))return;
      trees.push({id,x,y,s});
    }
    if(chapter.chapter===1){
      for(const [id,[x,groundY,s]] of borderJungleTrees.entries()){
        if(groundY||river)add(id,x,groundY||waterTerrain.banks(river,x).top-32*s,s);
      }
    }
    const rowStart=Math.max(0,Math.floor((view.y-285)/spacing));
    const rowEnd=Math.min(Math.ceil(height/spacing)-1,Math.floor((view.y+view.h+285)/spacing));
    const colStart=Math.max(0,Math.floor((view.x-285)/spacing));
    const colEnd=Math.min(Math.ceil(width/spacing)-1,Math.floor((view.x+view.w+285)/spacing));
    for(let row=rowStart;row<=rowEnd;row++)for(let col=colStart;col<=colEnd;col++){
      const id=100+row*97+col,pattern=id+chapter.seed;
      const x=(col+.22+seeded(pattern,25)*.56)*spacing;
      const y=(row+.23+seeded(pattern,81)*.54)*spacing;
      if(x>width-70||y>height-65||chapter.chapter===1&&x<2370&&y>485&&y<2250)continue;
      add(id,x,y,(chapter.fieldCanopy ? .82 : 1.09)+seeded(pattern,52)*.43);
    }
    return trees;
  }

  function drawCanopyGround(ctx,view,{weather,night,clearZones=[],canopyClearZones=[],waterZones=[],heavy=false},chapter,onRoad,structures){
    const frame=activeTerrain(ctx);
    const river=waterZones.find(zone=>zone.kind==='river');
    if(!frame)return;
    const lite=frame.heavy||terrainDetailReduced({heavy});
    const quiet=frame.soft||!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const clouded=weather==='fog'||/rain|storm/.test(weather);
    const darkness=clamp(night?.intensity,0,1);
    const daylight=darkness>0?0:(clouded ? .45 : 1);
    const sky=lite||quiet?0:frame.now/2050;
    const zones=[...clearZones,...canopyClearZones].map(zone=>{
      if(!zone.objective)return {...zone,top:zone.y-96,bottom:zone.y+44};
      const r=Math.max(125,zone.r);
      return {...zone,r,top:zone.top??zone.y-r-93,bottom:zone.bottom??zone.y+r+15};
    });
    const bends=frame.canopyBends,branches=frame.canopyBranches;
    const trees=canopyTreesInView(view,chapter,river,onRoad,waterZones,structures,zones).map(tree=>{
      const {id,x,y,s}=tree;
      const air=sky?Math.sin(sky+id*1.73):0;
      return {...tree,air,sunX:x+(83+air*10)*s,sunY:y+(17+air*4)*s};
    });
    const cssWidth=ctx.canvas?.clientWidth||view.w,cssHeight=ctx.canvas?.clientHeight||view.h;
    const softTrunks=lite||quiet||cssWidth<=500||cssHeight<=340;
    frame.canopy={trees,zones,actors:[],labels:[],lite,quiet,daylight,darkness,bends,branches,softTrunks,field:chapter.fieldCanopy};
    for(const tree of trees){
      const {x,y,s,air,sunX,sunY}=tree;
      ctx.save();ctx.translate(x+(36+air*7)*s,y+(29+air*4)*s);ctx.scale(1,.53);ctx.rotate(.22+air*.035);
      const radius=103*s,shadow=ctx.createRadialGradient(0,0,radius*.19,0,0,radius);
      shadow.addColorStop(0,daylight?'rgba(9,37,31,.27)':'rgba(7,21,22,.22)');
      shadow.addColorStop(.62,'rgba(9,37,31,.17)');shadow.addColorStop(1,'rgba(9,37,31,0)');
      ellipse(ctx,0,0,radius,radius,shadow);ctx.restore();
      if(!daylight||waterZones.some(zone=>waterTerrain.depth(zone,sunX,sunY)>.06))continue;
      ctx.save();ctx.translate(sunX,sunY);ctx.scale(s,s*.56);
      const ray=ctx.createRadialGradient(0,0,4,0,0,63);
      ray.addColorStop(0,`rgba(249,222,142,${daylight*.20})`);
      ray.addColorStop(.57,`rgba(218,218,134,${daylight*.105})`);ray.addColorStop(1,'rgba(220,225,155,0)');
      // Soft light from gaps in the moving canopy. Inner leaf shadows break up the beam.
      ellipse(ctx,0,0,63,63,ray);
      if(!lite)for(let i=0;i<5;i++){
        const sx=seeded(tree.id*7+i,12)*91-45+air*(4+i),sy=seeded(tree.id*7+i,56)*77-38+air*3;
        paintedLeaf(ctx,sx,sy,8+i*3,5+i,3+i*.9,'rgba(33,67,44,.13)');
      }
      ctx.restore();
    }
    const objectiveZones=zones.filter(zone=>zone.objective);
    for(const tree of trees){
      const {x,y,s}=tree;
      drawCanopyTrunk(ctx,tree);
      const cached=bends.get(tree.id);
      const bend=lite||quiet||!cached||frame.now-cached.at>=550?0:cached.bend;
      // Keep a soft rear crown under nearby actors so the tree stays rooted
      // when overlapping branches give way in the foreground pass.
      if(zones.some(p=>!p.objective&&Math.abs(p.x-x)<245*s&&Math.abs(p.y-y)<225*s)){
        drawCanopyCrown(ctx,tree,zones,bend,lite,darkness,true);
      }
      for(const side of [-1,1]){
        // Low branches draw behind actors and their labels, even during contact.
        const flex=quiet?0:branchBend(branches.get(branchKey(tree.id,side)),frame.now);
        drawLowBranch(ctx,tree,side,flex,lite,darkness,objectiveZones);
        const fx=x+side*23*s,fy=y+6*s;
        const fernAlpha=canopyFade({x:fx,y:fy-12*s,rx:22*s,ry:21*s},objectiveZones);
        if(fernAlpha<=.02)continue;
        ctx.save();ctx.translate(fx,fy);ctx.scale(s,s);ctx.globalAlpha*=fernAlpha;
        for(let i=0;i<(lite?3:5);i++){
          const dx=(i-2)*9+bend*(17-i*1.8),dy=-17-(2-Math.abs(i-2))*6;
          const color=i%2?'#527e4a':'#669756';
          paintedLeaf(ctx,0,0,dx,dy,3.1,color);
          if(!lite)for(const branch of [-1,1])paintedLeaf(ctx,dx*.54,dy*.54,dx*.48+branch*7,dy*.29-3,1.9,'#7d9e5d');
          line(ctx,'rgba(171,190,122,.55)',.62,[[0,0],[dx*.48,dy*.55],[dx,dy]]);
        }
        ctx.restore();
      }
    }
  }

  function drawFieldCanopy(ctx,view,{worldW,worldH,spacing=382,seed=137,structures=[],onRoad=()=>false,...options}){
    const frame=activeTerrain(ctx);
    if(!frame)return;
    const paths=frame.footing?.paths;
    const keepout=(x,y,pad)=>onRoad(x,y,pad)||!!paths&&nearMountainPath(paths,x,y,pad);
    drawCanopyGround(ctx,view,options,{world:{width:worldW,height:worldH},seed,canopySpacing:spacing,fieldCanopy:true},keepout,structures);
  }

  function nearFieldCanopy(ctx,x,y,pad=0){
    const canopy=activeTerrain(ctx)?.canopy;
    return !!canopy?.field&&canopy.trees.some(tree=>Math.hypot(tree.x-x,tree.y-y)<51*tree.s+pad);
  }

  function drawCanopyForeground(ctx){
    const frame=activeTerrain(ctx),canopy=frame?.canopy;
    if(!canopy?.trees.length)return;
    const {trees,actors,zones,lite,quiet,darkness,bends}=canopy;
    const clearance=[...actors,...zones,...canopy.labels];
    const now=frame.now;
    for(const tree of trees){
      const {x,y,s,id}=tree;
      const previous=bends.get(id);
      const dt=clamp(now-(previous?.at??now-16),0,120);
      let pressure=0,closest=Infinity;
      if(!lite&&!quiet)for(const person of actors){
        const reach=Math.hypot(person.x-x,person.foot-y);
        if(person.pace>.06&&reach<58*s&&reach<closest){
          closest=reach;pressure=(person.x<x?1:-1)*clamp(1-reach/(58*s),0,1)*clamp(person.pace*2,0,1);
        }
      }
      const old=previous&&now-previous.at<550?previous.bend:0;
      const bend=lite||quiet?0:old+(pressure-old)*(1-Math.exp(-dt/(pressure?62:155)));
      if(bend||pressure)bends.set(id,{at:now,bend});else bends.delete(id);
      if(actors.length||canopy.branches.size)updateLowBranches(tree,canopy,now);
      if(actors.length)drawTrunkDepth(ctx,tree,canopy);
      drawCanopyCrown(ctx,tree,clearance,bend,lite,darkness);
    }
    for(const [id,bend] of bends)if(now-bend.at>550)bends.delete(id);
    for(const [id,branch] of canopy.branches)if(now-branch.at>560)canopy.branches.delete(id);
  }

  function drawCanopyCrown(ctx,{x,y,s,id,air},clearance,bend,lite,darkness,rear=false){
    const opacity=bounds=>{
      const front=canopyFade(bounds,clearance);
      return rear?(1-front)*.87:front;
    };
    const top=y-92*s;
    const branchAlpha=opacity({x,y:top+4*s,rx:56*s,ry:15*s});
    if(branchAlpha>.02){
      ctx.save();ctx.globalAlpha*=branchAlpha;
      line(ctx,'#4f5134',6*s,[[x-55*s,top],[x-19*s,top+12*s],[x,top+8*s],[x+52*s,top-12*s]]);
      line(ctx,'#968456',1.25*s,[[x-44*s,top],[x-12*s,top+8*s],[x+8*s,top+3*s],[x+43*s,top-12*s]]);
      ctx.restore();
    }
    const clusters=[[-49,-6,34],[-27,-28,41],[31,-29,46],[53,-3,36],[3,-9,46]];
    for(const [i,[dx,dy,r]] of clusters.entries()){
      const px=x+(dx+air*(3+i)+bend*6)*s,py=top+(dy+air*1.9)*s,radius=r*s;
      const alpha=opacity({x:px,y:py,rx:radius*1.23,ry:radius*.83});
      if(alpha<=.02)continue;
      ctx.save();ctx.translate(px,py);ctx.scale(radius,radius*.77);ctx.globalAlpha*=alpha;
      const crown=ctx.createRadialGradient(-.36,-.45,.02,0,0,1.17);
      crown.addColorStop(0,darkness>0?'#466557':i%2?'#739955':'#568d52');
      crown.addColorStop(.49,darkness>0?'#2b5144':i%2?'#3e7648':'#316e49');
      crown.addColorStop(1,darkness>0?'#1b3931':'#194832');
      ctx.fillStyle=crown;ctx.beginPath();ctx.moveTo(1,0);
      for(let j=1;j<=10;j++){
        const a=j*TAU/10,mid=a-TAU/20,ruff=1.12+seeded(id*79+i*10+j,74)*.18;
        ctx.quadraticCurveTo(Math.cos(mid)*ruff,Math.sin(mid)*ruff,Math.cos(a),Math.sin(a));
      }
      ctx.closePath();ctx.fill();
      for(let j=0;j<(lite?2:7);j++){
        const ax=seeded(id*97+i*8+j,53)*1.3-.64,ay=seeded(id*97+i*8+j,29)*1.22-.62;
        const dx=.18+seeded(id*73+i*8+j,16)*.20,dy=j%2?.18:-.20;
        paintedLeaf(ctx,ax,ay,dx,dy,.10,darkness>0?'rgba(139,178,144,.24)':j%3===0?'rgba(192,210,129,.39)':'rgba(119,167,93,.53)');
        if(!lite)line(ctx,'rgba(196,215,151,.35)',.014,[[ax,ay],[ax+dx*.72,ay+dy*.69]]);
      }
      ctx.restore();
    }
  }

  function drawWallDamage(ctx,x,y,w,h,s,heavy){
    const bx=x+w*.86,by=y+h*.49,baseY=y+h;
    line(ctx,'#715d4c',1.15*s,[[bx,by],[bx-4*s,by+6*s],[bx+2*s,by+12*s],[bx-3*s,by+18*s]]);
    ctx.fillStyle='#a87658';ctx.beginPath();ctx.moveTo(x+w*.08,baseY-7*s);
    ctx.lineTo(x+w*.13,baseY-17*s);ctx.lineTo(x+w*.20,baseY-12*s);
    ctx.lineTo(x+w*.23,baseY-7*s);ctx.closePath();ctx.fill();
    if(!heavy)line(ctx,'#d5ad8a',1*s,[[x+w*.11,baseY-12*s],[x+w*.19,baseY-12*s]]);
  }

  function drawMapHouse(ctx,x,y,w,h,options={}){
    const roof=String(options.roof||"#965a3e"),rise=Number(options.roofRise??28),s=clamp(w/150,.4,2.5);
    const heavy=terrainDetailReduced(options),weathered=!!options.weathered,lit=!!options.lit;
    const opacity=sceneryOpacity({x:x-8*s,y:y-rise,w:w+22*s,h:h+rise+16*s},options.clearZones);
    if(!opacity)return;
    ctx.save();
    if(opacity<1)ctx.globalAlpha*=opacity;
    if(lit)drawNightPorch(ctx,x+w*.51,y+h,Math.max(.55,w/116),options.storm||activeTerrain(ctx)?.rain);
    drawStructureShadow(ctx,x,y,w,h,Math.max(12,rise*.80+h*.35),{heavy,clearZones:options.clearZones});
    const wall=ctx.createLinearGradient(x,y,x+w,y+h);wall.addColorStop(0,lit?"#c4b390":"#eddfba");wall.addColorStop(.55,lit?"#a59477":"#d3c09a");wall.addColorStop(1,lit?"#7c7669":"#a99476");
    ctx.fillStyle=wall;rounded(ctx,x,y,w,h,5*s);ctx.fill();
    for(let n=0;n<5;n++){const xx=x+w*(.08+n*.18),yy=y+h*(.18+(n%3)*.22);line(ctx,"rgba(99,85,62,.14)",.7*s,[[xx,yy],[xx+w*.07,yy+1]]);}
    ctx.fillStyle="rgba(86,70,53,.20)";ctx.fillRect(x+w*.88,y,w*.12,h);
    line(ctx,"#f0dfb9",1.5*s,[[x+2,y+h],[x+2,y+8]]);
    ctx.fillStyle=roof;ctx.beginPath();ctx.moveTo(x-7*s,y+6*s);ctx.lineTo(x+w*.5,y-rise);ctx.lineTo(x+w+7*s,y+6*s);ctx.closePath();ctx.fill();
    ctx.save();ctx.beginPath();ctx.moveTo(x-7*s,y+6*s);ctx.lineTo(x+w*.5,y-rise);ctx.lineTo(x+w+7*s,y+6*s);ctx.closePath();ctx.clip();
    for(let row=0;row<4;row++){
      const yy=y-rise+7*s+row*8*s;
      line(ctx,"rgba(250,202,147,.26)",.9*s,[[x,yy],[x+w,yy]]);
      if(!heavy)for(let col=0;col<6;col++){const xx=x+col*w/6+(row%2)*w/12;line(ctx,"rgba(55,32,27,.22)",.8*s,[[xx,yy],[xx+4*s,yy+7*s]]);}
    }
    ctx.restore();
    line(ctx,"rgba(255,222,168,.60)",1.5*s,[[x-5*s,y+4*s],[x+w*.5,y-rise+2*s]]);
    line(ctx,'#684431',2*s,[[x-5*s,y+6*s],[x+w+5*s,y+6*s]]);
    line(ctx,'#b9865c',.9*s,[[x-5*s,y+5*s],[x+w+5*s,y+5*s]]);
    ctx.fillStyle="rgba(61,39,29,.25)";ctx.fillRect(x,y+6*s,w,5*s);
    const doorW=options.doorWidth||w*.18,doorX=options.doorWidth?x+(w-doorW)/2:x+w*.42;
    const doorY=y+h*.46,doorH=h*.54;
    const baseY=y+h,panelW=Math.max(1,doorW-5*s);
    ctx.fillStyle="#c1af8d";ctx.fillRect(x+2*s,baseY-6*s,w-4*s,6*s);
    ctx.fillStyle="#67543e";ctx.fillRect(doorX-3*s,doorY-3*s,doorW+6*s,doorH+3*s);
    ctx.fillStyle="#362d24";ctx.fillRect(doorX,doorY,doorW,doorH);
    const door=ctx.createLinearGradient(doorX,doorY,doorX+doorW,baseY);
    door.addColorStop(0,'#96704a');door.addColorStop(1,'#61432e');
    if(options.doorOpen){
      const hall=ctx.createLinearGradient(doorX,doorY,doorX,baseY);
      hall.addColorStop(0,'#162920');hall.addColorStop(1,'#b5ae80');
      ctx.fillStyle=hall;ctx.fillRect(doorX+2*s,doorY+2*s,doorW-4*s,doorH-2*s);
      ctx.fillStyle=door;ctx.fillRect(doorX+2*s,doorY+2*s,Math.max(6,panelW*.23),doorH-2*s);
    }else{
      ctx.fillStyle=door;ctx.fillRect(doorX+2*s,doorY+2*s,panelW,doorH-2*s);
    }
    if(!heavy&&!options.doorOpen)for(const fraction of [.32,.68]){
      ctx.strokeStyle='#553b29';ctx.lineWidth=.8*s;ctx.strokeRect(doorX+4*s,doorY+doorH*fraction-4*s,Math.max(1,panelW-4*s),doorH*.22);
    }
    ellipse(ctx,doorX+doorW*(options.doorOpen?.19:.78),doorY+doorH*.55,1.4*s,1.4*s,"#e3be68");
    ctx.fillStyle="#776854";ctx.fillRect(doorX-9*s,baseY+5*s,doorW+18*s,5*s);
    ctx.fillStyle="#b7a98c";ctx.fillRect(doorX-9*s,baseY+3*s,doorW+18*s,3*s);
    ctx.fillStyle="#d0c1a3";ctx.fillRect(doorX-6*s,baseY-2*s,doorW+12*s,5*s);
    for(const wx of [x+w*.12,x+w*.70]){
      const wy=y+h*.25,ww=w*.18,hh=h*.22;
      ctx.fillStyle="#7d6d53";ctx.fillRect(wx-2*s,wy-2*s,ww+4*s,hh+4*s);
      const glass=ctx.createLinearGradient(wx,wy,wx+ww,wy+hh);glass.addColorStop(0,lit?"#fff5cb":"#c0e5dd");glass.addColorStop(1,lit?"#eeb36a":"#629da5");
      ctx.fillStyle=glass;ctx.fillRect(wx,wy,ww,hh);
      line(ctx,"#e6d8ad",1.5*s,[[wx+ww*.5,wy],[wx+ww*.5,wy+hh]]);
      if(!heavy)line(ctx,'rgba(235,220,181,.70)',.9*s,[[wx,wy+hh*.55],[wx+ww,wy+hh*.55]]);
      line(ctx,"rgba(250,255,229,.54)",1*s,[[wx+2*s,wy+hh*.6],[wx+ww*.55,wy+2*s]]);
      ctx.fillStyle="#94886a";ctx.fillRect(wx-3*s,wy+hh,ww+6*s,3*s);
    }
    if(lit){
      const lampX=doorX+doorW/2,lampY=doorY-8*s;
      const halo=ctx.createRadialGradient(lampX,lampY,1,lampX,lampY,26*s);
      halo.addColorStop(0,'rgba(255,224,159,.52)');halo.addColorStop(1,'rgba(255,176,103,0)');
      ellipse(ctx,lampX,lampY,26*s,26*s,halo);
      rounded(ctx,lampX-5*s,lampY-3*s,10*s,6*s,2*s);
      ctx.fillStyle='#fff3cb';ctx.fill();
    }
    if(weathered)drawWallDamage(ctx,x,y,w,h,s,heavy);
    ctx.restore();
  }
  function traceTerrainPolygon(ctx,points){
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
    ctx.closePath();
  }

  function drawMapWaterSurface(ctx,trace,bounds={},options={}){
    const heavy=terrainDetailReduced(options);
    const x=Number(bounds.x)||0,y=Number(bounds.y)||0,w=Math.max(1,Number(bounds.w)||1),h=Math.max(1,Number(bounds.h)||1);
    ctx.save();
    trace(ctx);ctx.lineJoin='round';ctx.strokeStyle='rgba(163,134,84,.20)';ctx.lineWidth=35;ctx.stroke();
    ctx.strokeStyle='rgba(146,120,82,.68)';ctx.lineWidth=18;ctx.stroke();
    ctx.strokeStyle='#6d6e50';ctx.lineWidth=8;ctx.stroke();
    const water=ctx.createLinearGradient(x,y,x+w*.4,y+h);
    if(options.depthContours){
      water.addColorStop(0,'#6bada0');water.addColorStop(1,'#478b82');
    }else{
      water.addColorStop(0,'#64a59b');water.addColorStop(.38,'#317f86');water.addColorStop(1,options.deepColor||'#205867');
    }
    ctx.fillStyle=water;ctx.fill();
    ctx.save();ctx.clip();
    if(options.depthContours){
      // Shelves and the deeper channel follow the same contour as the swim check.
      const shades=['rgba(12,79,94,.22)','rgba(14,78,96,.25)','rgba(14,71,94,.27)','rgba(16,58,82,.25)'];
      options.depthContours.forEach((points,i)=>{
        traceTerrainPolygon(ctx,points);
        ctx.fillStyle=shades[i];ctx.fill();
      });
    }
    trace(ctx);
    ctx.strokeStyle="rgba(173,218,176,.44)";ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle="rgba(229,237,197,.38)";ctx.lineWidth=1.3;ctx.stroke();
    const visible=options.view||{x,y,w,h};
    const fromY=Math.max(y,Number(visible.y)||0),toY=Math.min(y+h,(Number(visible.y)||0)+(Number(visible.h)||h));
    const fromX=Math.max(x,Number(visible.x)||0),toX=Math.min(x+w,(Number(visible.x)||0)+(Number(visible.w)||w));
    const now=Number(options.now??Date.now()),flow=(now*.025)%120;
    const gap=heavy?46:28;
    for(let py=Math.floor(fromY/gap)*gap;py<toY+gap;py+=gap)for(let px=Math.floor(fromX/120)*120;px<toX+120;px+=120){
      const n=seeded(Math.floor(px/120)*37+Math.floor(py/gap)*61,19);
      const sx=px+flow,sy=py+Math.sin(now/900+px*.01)*2;
      line(ctx,n>.5?"rgba(188,233,224,.23)":"rgba(12,68,88,.22)",1,[[sx+12,sy],[sx+38+n*30,sy-2],[sx+64+n*20,sy]]);
    }
    // Small fish schools and drifting highlights stay clipped beneath water.
    if(options.fish!==false)for(let py=Math.floor(fromY/180)*180;py<toY+180;py+=180)for(let px=Math.floor(fromX/260)*260;px<toX+260;px+=260){
      const n=seeded(Math.floor(px/260)*13+Math.floor(py/180)*7,38),fx=px+40+((now*.012+n*170)%190),fy=py+70+Math.sin(now/1600+n*6)*12;
      for(let f=0;f<(heavy?1:3);f++){
        const xx=fx-f*13,yy=fy+f*7;ellipse(ctx,xx,yy,5,1.8,'rgba(13,61,67,.50)');
        line(ctx,'rgba(113,173,158,.55)',1,[[xx-4,yy],[xx-8,yy-3],[xx-8,yy+3],[xx-4,yy]]);
      }
    }
    ctx.restore();ctx.restore();
  }
  function drawMapWater(ctx,zone={},options={}){
    const x=Number(zone.x)||0,y=Number(zone.y)||0,rx=Math.max(1,Number(zone.rx)||180),ry=Math.max(1,Number(zone.ry)||90),rot=Number(zone.rot)||0;
    const ex=Math.hypot(rx*Math.cos(rot),ry*Math.sin(rot)),ey=Math.hypot(rx*Math.sin(rot),ry*Math.cos(rot)),v=options.view;
    if(v&&(x+ex*1.12+20<v.x||x-ex*1.12-20>v.x+v.w||y+ey*1.8+20<v.y||y-ey*1.8-20>v.y+v.h))return;
    const geometry={...zone,x,y,rx,ry,rot};
    const points=waterTerrain.outline(geometry,options.view);
    if(!points.length)return;
    const trace=c=>traceTerrainPolygon(c,points);
    const isRiver=geometry.kind==='river';
    const centers=isRiver?points.map(([px])=>waterTerrain.banks(geometry,px).center):null;
    const levels=terrainDetailReduced(options)?[.18,.48,.69]:[.10,.18,.38,.64];
    const depthContours=levels.map(depth=>points.map(([px,py],idx)=>{
      if(isRiver)return [px,py+(centers[idx]-py)*depth];
      return [px+(x-px)*depth,py+(y-py)*depth];
    }));
    // Both rendering and swim/depth checks use this same natural shoreline.
    drawMapWaterSurface(ctx,trace,{x:x-ex*1.12,y:y-ey*1.8,w:ex*2.24,h:ey*3.6},{...options,depthContours});
  }
  function drawWaterBridges(ctx,zones=[],options={}){
    const heavy=terrainDetailReduced(options);
    for(const zone of zones)for(const b of zone.bridges||[]){
      const v=options.view;if(v&&(b.x+b.w+24<v.x||b.x-6>v.x+v.w||b.y+b.h+14<v.y||b.y-6>v.y+v.h))continue;
      const edge=b.x+b.w,end=b.y+b.h,rail=Math.min(6,b.w*.08),landing=Math.min(13,b.h*.1);
      const shoreline=waterTerrain.outline(zone,v);
      if(shoreline.length>=3){
        ctx.save();traceTerrainPolygon(ctx,shoreline);ctx.clip();
        drawStructureShadow(ctx,b.x,b.y,b.w,b.h,35,{alpha:.36,heavy});
        // Show the side of the deck and its pile supports only over water.
        ctx.fillStyle='#54412f';ctx.fillRect(edge-2,b.y,7,b.h);
        for(const fraction of [.23,.50,.77]){
          const y=b.y+b.h*fraction;
          ellipse(ctx,edge+5,y+10,9,3,'rgba(17,40,42,.34)');
          ctx.fillStyle='#46382c';ctx.fillRect(edge-2,y-4,9,14);
          ctx.fillStyle='#b08d61';ctx.fillRect(edge-2,y-5,8,4);
        }
        ctx.restore();
      }
      ctx.save();
      const deck=ctx.createLinearGradient(b.x,b.y,edge,b.y);
      deck.addColorStop(0,'#a78154');deck.addColorStop(.58,'#886842');deck.addColorStop(1,'#6e5239');
      ctx.fillStyle=deck;ctx.fillRect(b.x,b.y,b.w,b.h);
      const span=b.h-2*landing,boards=Math.max(1,Math.ceil(span/(heavy?18:11)));
      for(let n=1;n<boards;n++){
        const y=b.y+landing+n*span/boards;
        line(ctx,'#5a432e',1,[[b.x+rail,y],[edge-rail,y]]);
        if(!heavy){
          const nudge=seeded(n+Math.floor(b.x),9)*b.w*.27;
          line(ctx,'rgba(238,195,136,.33)',.75,[[b.x+rail+5+nudge,y+2],[b.x+rail+5+nudge+b.w*.30,y+2]]);
          ctx.fillStyle='#3b3026';ctx.fillRect(b.x+rail+2,y+2,1.5,1.5);ctx.fillRect(edge-rail-3,y+2,1.5,1.5);
        }
      }
      for(const y of [b.y,end-landing]){
        ctx.fillStyle='#77736a';ctx.fillRect(b.x,y,b.w,landing);
        ctx.fillStyle='#b2a793';ctx.fillRect(b.x,y,b.w,Math.min(3,landing));
        for(const offset of [.26,.61,.84])line(ctx,'#625c51',1,[[b.x+b.w*offset,y+3],[b.x+b.w*offset,y+landing]]);
      }
      for(const x of [b.x+rail/2,edge-rail/2]){
        line(ctx,'#473728',rail,[[x,b.y+landing],[x,end-landing]]);
        line(ctx,'#c5a276',rail*.40,[[x-1,b.y+landing],[x-1,end-landing]]);
        for(const fraction of [.14,.37,.63,.86]){
          const y=b.y+b.h*fraction;
          ctx.fillStyle='#6c4a32';ctx.fillRect(x-rail*.5,y-5,rail,9);
          ctx.fillStyle='#d1ae7c';ctx.fillRect(x-rail*.5,y-5,rail,3);
        }
      }
      ctx.restore();
    }
  }
  function stormWeather(now,{heavy=false,drizzle=false}={}){
    // Smooth gusts drive both the rain drift and grass. Integrating the gusts
    // avoids sudden jumps when a burst of wind changes speed.
    const fallSpeed=drizzle ? .36 : .54,baseWind=drizzle ? -.29 : -.47;
    const slowPeriod=2400,fastPeriod=900,slowGust=drizzle ? .10 : .17,fastGust=drizzle ? .05 : .09;
    const slow=now/slowPeriod,fast=now/fastPeriod;
    const wind=baseWind+slowGust*Math.sin(slow)+fastGust*Math.sin(fast);
    const drift=fallSpeed*(now*baseWind-slowGust*slowPeriod*Math.cos(slow)-fastGust*fastPeriod*Math.cos(fast));
    return {now,wind,fall:now*fallSpeed,drift,drizzle,
      heavy:terrainDetailReduced({heavy}),quiet:!!globalThis.TigerCombatFeel?.settings()?.reducedFlashes};
  }

  function fieldWeather(weather,now=0,heavy=false){
    if(weather!=='rain'&&weather!=='storm')return null;
    return stormWeather(now,{heavy,drizzle:weather==='rain'});
  }

  function drawStormRain(ctx,view,storm,illuminated=false){
    const spacing=(illuminated?(storm.heavy?43:28):(storm.heavy?178:108))*(storm.drizzle?1.26:1);
    const margin=illuminated?8:28;
    const rowStart=Math.floor((view.y-storm.fall-margin)/spacing);
    const colStart=Math.floor((view.x-storm.drift-margin)/spacing);
    const rowEnd=Math.floor((view.y+view.h-storm.fall+margin)/spacing);
    const colEnd=Math.floor((view.x+view.w-storm.drift+margin)/spacing);
    ctx.save();
    ctx.lineCap='round';
    ctx.lineWidth=illuminated?2.3:1.6;
    ctx.strokeStyle=illuminated
      ?(storm.quiet?'rgba(255,229,181,.40)':'rgba(255,236,194,.70)')
      :storm.drizzle?'rgba(178,218,238,.25)':'rgba(178,218,238,.32)';
    ctx.beginPath();
    for(let row=rowStart;row<=rowEnd;row++)for(let col=colStart;col<=colEnd;col++){
      const key=col*179+row*331;
      const x=(col+seeded(key,37))*spacing+storm.drift;
      const y=(row+seeded(key,73))*spacing+storm.fall;
      if(x<view.x-margin||x>view.x+view.w+margin||y<view.y-margin||y>view.y+view.h+margin)continue;
      const length=(illuminated?12:20)+seeded(key,31)*(illuminated?13:22);
      ctx.moveTo(x,y);ctx.lineTo(x+length*storm.wind,y+length);
    }
    ctx.stroke();ctx.restore();
  }

  function drawStormPuddleRipples(ctx,puddle,seed,storm){
    const {x,y,rx,ry}=puddle;
    const count=storm.heavy?1:3;
    for(let i=0;i<count;i++){
      const phase=(storm.now/(590+i*125)+seed*3+i*.42)%1;
      const dropX=x+(seeded(i,seed)-.5)*rx*.9;
      const dropY=y+(seeded(i,seed+15)-.5)*ry*.9;
      const radius=1+phase*(8+i*2);
      ctx.strokeStyle=`rgba(205,238,242,${(.67-.62*phase)*(storm.quiet?.67:1)})`;
      ctx.lineWidth=1.05;
      ctx.beginPath();ctx.ellipse(dropX,dropY,radius,radius*.43,0,0,TAU);ctx.stroke();
      if(!storm.heavy&&phase<.10){
        ctx.fillStyle='rgba(230,248,241,.52)';
        ctx.fillRect(dropX-1,dropY-(.10-phase)*42,2,2);
      }
    }
  }

  function drawRainPuddles(ctx,view={},options={}){
    const wet=['rain','storm'].includes(String(options.weather||'')),frame=activeTerrain(ctx);
    if(frame){frame.wet=wet;frame.puddlesUnderRoads=!!options.underRoads;}
    if(!wet)return;
    const now=Number(options.now??Date.now()),zones=options.waterZones||[],blocked=options.blockedRects||[],storm=options.storm;
    for(let y=Math.floor(view.y/210)*210;y<view.y+view.h;y+=210)for(let x=Math.floor(view.x/230)*230;x<view.x+view.w;x+=230){
      const n=seeded(Math.floor(x/230)*19+Math.floor(y/210)*29,83),px=x+50+n*90,py=y+60+n*65,rx=14+n*17,ry=5+n*6;
      if(options.roadKeepout?.(px,py,rx)||zones.some(z=>waterTerrain.overlaps(z,{x:px-rx,y:py-ry,w:rx*2,h:ry*2},8))||blocked.some(b=>px+rx>=b.x&&px-rx<=b.x+b.w&&py+ry>=b.y&&py-ry<=b.y+b.h))continue;
      const puddle={kind:'puddle',x:px,y:py,rx,ry,rot:n};
      if(frame)frame.puddles.push(puddle);
      if(storm?.heavy&&n<.40)continue;
      const points=waterTerrain.outline(puddle);ctx.save();
      ctx.fillStyle=storm?'rgba(116,180,208,.32)':'rgba(129,179,186,.27)';
      traceTerrainPolygon(ctx,points);ctx.fill();ctx.clip();
      if(storm)drawStormPuddleRipples(ctx,puddle,n,storm);
      else{
        const r=3+((now/400+n*4)%1)*12;ctx.strokeStyle='rgba(213,238,237,.48)';ctx.lineWidth=.8;ctx.beginPath();ctx.ellipse(px,py,r,r*.3,0,0,TAU);ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawMapLighting(ctx,view={},options={}){
    const x=Number(view.x)||0,y=Number(view.y)||0,w=Math.max(1,Number(view.w)||1),h=Math.max(1,Number(view.h)||1);
    // Anchor the daylight gradient to the world so it doesn't slide as the camera pans.
    const soft=['rain','storm','fog'].includes(String(options.weather||''));
    ctx.save();const light=ctx.createLinearGradient(0,0,options.worldW||w*.95,options.worldH||h*.56);
    light.addColorStop(0,soft?"rgba(205,229,231,.035)":"rgba(255,224,162,.11)");
    light.addColorStop(.53,"rgba(255,255,255,0)");
    light.addColorStop(1,soft?"rgba(11,27,39,.043)":"rgba(8,25,44,.077)");
    ctx.fillStyle=light;ctx.fillRect(x,y,w,h);ctx.restore();
  }

  function drawNightPorch(ctx,x,thresholdY,scale,storm){
    ctx.save();ctx.translate(x,thresholdY+15*scale);ctx.scale(scale,.56*scale);
    const porch=ctx.createRadialGradient(0,-23,5,0,0,109);
    porch.addColorStop(0,'rgba(255,212,137,.42)');porch.addColorStop(.55,'rgba(237,174,108,.19)');porch.addColorStop(1,'rgba(214,137,84,0)');
    ellipse(ctx,0,0,109,109,porch);ctx.restore();
    if(storm){
      const radius=88*scale,lightY=thresholdY+12*scale;
      ctx.save();ctx.beginPath();ctx.ellipse(x,lightY,radius,radius*.47,0,0,TAU);ctx.clip();
      drawStormRain(ctx,{x:x-radius,y:lightY-radius*.47,w:2*radius,h:radius*.94},storm,true);
      ctx.restore();
    }
  }

  // Park the response truck on the same geometry that paints the road. Keep
  // the truck and projected light clear of water and real objectives.
  function nightRoadsideTruck(roads,{anchor,waterZones=[],clearZones=[],buildings=[],world}){
    if(!anchor)return null;
    let best=null,bestScore=Infinity;
    const dryRoad=(x,y)=>!waterZones.some(z=>waterTerrain.contains(z,x,y)||waterTerrain.onBridge(z,x,y,18));
    for(const [points,width,material] of roads)for(let i=1;i<points.length;i++){
      const [ax,ay]=points[i-1],[bx,by]=points[i];
      const length=Math.hypot(bx-ax,by-ay);
      if(length<345||Math.abs(bx-ax)<length*.91)continue;
      const ux=(bx-ax)/length,uy=(by-ay)/length;
      const projected=(anchor.x-ax)*ux+(anchor.y-ay)*uy;
      for(const sign of [1,-1]){
        const min=sign===1?84:263,max=sign===1?length-263:length-84;
        for(const step of [0,-130,130,-270,270]){
          const t=clamp(projected+step,min,max),x=ax+ux*t,y=ay+uy*t+7,direction=sign*Math.sign(ux);
          const score=(x-anchor.x)**2+(y-anchor.y)**2+(material==='dirt'?10000:0);
          if(score>=bestScore||x<80||x>world.width-80||y<45||y>world.height-45)continue;
          if(clearZones.some(p=>p.objective&&Math.abs(x-p.x)<p.r+78&&Math.abs(y-p.y)<p.r+33))continue;
          if(buildings.some(b=>Math.abs(x-b.x)<b.w/2+75&&Math.abs(y-b.y)<b.h/2+34))continue;
          // Check the wheels and entire reflected section, including edges.
          const reach=Math.min(310,sign===1?length-t:t);
          let dry=true;
          for(let d=-70;d<reach+15&&dry;d+=15)for(const dy of [-28,0,28]){
            if(!dryRoad(x+ux*sign*Math.min(d,reach),y+uy*sign*Math.min(d,reach)+dy)){dry=false;break;}
          }
          if(!dry)continue;
          bestScore=score;best={x,y,type:'truck',angle:direction<0?Math.PI:0,scale:material==='dirt'?.88:1,road:{ax,ay,bx,by,width,material}};
        }
      }
    }
    return best;
  }

  // The grade covers the ground pass only. Actors and warnings retain their
  // full colors even at the edges of the camera.
  function drawNightRescueGround(ctx,view,{intensity=.55,focus=null,truck=null,heavy=false,wet=false,waterZones=[],storm=null}={}){
    const frame=activeTerrain(ctx);
    if(frame){frame.night=true;frame.rain=storm;}
    ctx.save();
    const darkness=.38+clamp(intensity,0,.9)*.32;
    if(focus){
      const night=ctx.createRadialGradient(focus.x,focus.y,36,focus.x,focus.y,Math.max(37,Math.min(440,view.w*.62)));
      night.addColorStop(0,`rgba(8,21,47,${darkness*.59})`);night.addColorStop(1,`rgba(8,21,47,${darkness})`);
      ctx.fillStyle=night;
    }else ctx.fillStyle='rgba(8,21,47,.55)';
    ctx.fillRect(view.x,view.y,view.w,view.h);
    if(truck)drawRoadsideLights(ctx,view,truck,{heavy,wet,waterZones,storm});
    ctx.restore();
  }

  function drawRoadsideLights(ctx,view,truck,options={}){
    if(truck.x<view.x-335||truck.x>view.x+view.w+335||truck.y<view.y-175||truck.y>view.y+view.h+175)return;
    const {ax,ay,bx,by,width,material}=truck.road;
    const direction=Math.cos(truck.angle)<0?-1:1;
    const slope=(by-ay)/(bx-ax),margin=width/2*Math.hypot(1,slope);
    const nose=truck.x+direction*68*truck.scale;
    const reach=Math.min(235,Math.abs((direction<0?Math.min(ax,bx):Math.max(ax,bx))-nose));
    const dim=!!globalThis.TigerCombatFeel?.settings()?.reducedFlashes;
    const reflections=material==='dirt'&&!options.wet?0:(terrainDetailReduced(options)?4:10);
    ctx.save();
    traceTerrainPolygon(ctx,[[ax,ay-margin],[bx,by-margin],[bx,by+margin],[ax,ay+margin]]);
    ctx.clip();
    const beamBounds={x:Math.min(nose,nose+direction*reach)-28,y:truck.y-Math.abs(slope*reach)-47,
      w:reach+56,h:94+2*Math.abs(slope*reach)};
    for(const water of options.waterZones||[]){
      if(!waterTerrain.overlaps(water,beamBounds))continue;
      const bank=waterTerrain.outline(water,beamBounds);
      ctx.beginPath();
      ctx.rect(beamBounds.x,beamBounds.y,beamBounds.w,beamBounds.h);
      ctx.moveTo(...bank[0]);
      for(const point of bank.slice(1))ctx.lineTo(...point);
      ctx.closePath();
      ctx.clip('evenodd');
    }
    for(const offset of [-4,6]){
      const y=truck.y+offset*truck.scale,endX=nose+direction*reach,endY=y+slope*(endX-nose);
      const beam=ctx.createLinearGradient(nose,y,endX,endY);
      beam.addColorStop(0,`rgba(255,236,191,${dim?.20:.29})`);
      beam.addColorStop(.45,'rgba(221,231,211,.13)');beam.addColorStop(1,'rgba(181,211,235,0)');
      ctx.fillStyle=beam;
      const bendX=nose+(endX-nose)*.26,bendY=y+(endY-y)*.26;
      traceTerrainPolygon(ctx,[[nose,y-3],[bendX,bendY-12],[endX,endY-34],[endX,endY+34],[bendX,bendY+12],[nose,y+3]]);
      ctx.fill();
      if(options.storm&&offset===6){
        ctx.save();ctx.clip();
        drawStormRain(ctx,beamBounds,options.storm,true);
        ctx.restore();
      }
      for(let i=0;i<reflections;i++){
        const along=(i+.65)/(reflections+1),px=nose+(endX-nose)*along,py=y+(endY-y)*along+(seeded(i,offset)-.5)*(11+along*32);
        const span=14+along*8;
        const gleam=ctx.createLinearGradient(px-span,py,px+span,py);
        gleam.addColorStop(0,'rgba(186,224,238,0)');
        gleam.addColorStop(.54,`rgba(224,242,239,${(1-along)*(options.wet?(dim?.20:.38):(dim?.065:.13))})`);
        gleam.addColorStop(1,'rgba(246,246,213,0)');
        ellipse(ctx,px,py,span,1.35+along,gleam,Math.atan(slope));
      }
    }
    ctx.restore();
    if(truck.x>=view.x-90&&truck.x<=view.x+view.w+90)drawVehicle(ctx,truck,{scale:truck.scale,headlights:true,color:'#36545a'});
  }

  function drawWeatherLighting(ctx,view,{night=null,storm=null,roads=[],anchor=night?.anchor,world,waterZones=[],clearZones=[],buildings=[],heavy=false}={}){
    const frame=activeTerrain(ctx);
    if(frame){
      frame.night=!!night;
      frame.rain=storm;
    }
    if(!night&&!storm)return;
    const nearAnchor=anchor&&anchor.x>view.x-1150&&anchor.x<view.x+view.w+1150&&anchor.y>view.y-900&&anchor.y<view.y+view.h+900;
    const truck=nearAnchor?nightRoadsideTruck(roads,{anchor,world,waterZones,clearZones,buildings}):null;
    const lighting={heavy,wet:!!storm,waterZones,storm};
    if(night)drawNightRescueGround(ctx,view,{...night,...lighting});
    if(storm)drawStormRain(ctx,view,storm);
    if(truck)drawRoadsideLights(ctx,view,truck,lighting);
  }

  function drawShelterGlow(ctx,x,y,scale=1){
    const frame=activeTerrain(ctx);
    if(frame?.night||frame?.rain)drawNightPorch(ctx,x,y,scale,frame.rain);
  }

  function territorySites(tigers=[],view={}){
    const sites=[];
    for(const t of tigers){
      if(!t||t.alive===false||t.defeated||t.captured||t.faction==='government'||!(t.hp>0))continue;
      const p=t._encounterHome||{x:t.baseX,y:t.baseY};
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<view.x-40||p.x>view.x+view.w+40||p.y<view.y-40||p.y>view.y+view.h+40||sites.some(s=>Math.hypot(s.x-p.x,s.y-p.y)<120))continue;
      sites.push({x:p.x,y:p.y});if(sites.length===3)break;
    }
    return sites;
  }
  function drawTerritoryClues(ctx,tigers,view,options={}){
    const sites=territorySites(tigers,view);
    ctx.save();
    for(const site of sites){
      if(sceneryOpacity({x:site.x-38,y:site.y-22,w:76,h:44},options.clearZones)===0)continue;
      ctx.fillStyle='rgba(35,26,15,.58)';
      for(let i=0;i<6;i++){
        const x=site.x-32+i*12,y=site.y+(i%2?7:-7);
        ctx.beginPath();ctx.ellipse(x,y,3.5,2.7,-.35,0,TAU);ctx.fill();
        for(let j=0;j<3;j++){ctx.beginPath();ctx.ellipse(x-3+j*2.7,y-4.5,1.1,1.5,0,0,TAU);ctx.fill();}
      }
      ctx.strokeStyle='rgba(179,188,104,.58)';ctx.lineWidth=1.5;ctx.beginPath();
      for(let i=0;i<5;i++){const x=site.x-20+i*10;ctx.moveTo(x,site.y+17);ctx.quadraticCurveTo(x+3,site.y+13,x+9,site.y+14);}ctx.stroke();
    }
    ctx.restore();return sites;
  }

  function drawMountainRock(ctx,x,y,size=1,options={}){
    const opacity=sceneryOpacity({x:x-105*size,y:y-140*size,w:210*size,h:180*size},options.clearZones);
    if(!opacity)return;
    ctx.save();ctx.globalAlpha*=opacity;ctx.translate(x,y);ctx.scale(size,size);
    if(!options.faceOnly)ellipse(ctx,18,36,110,28,'rgba(2,6,23,.24)');
    const face=ctx.createLinearGradient(-100,-125,90,40);face.addColorStop(0,'#bbc5bb');face.addColorStop(.4,'#74867b');face.addColorStop(1,'#354c45');
    ctx.fillStyle=face;ctx.beginPath();ctx.moveTo(-104,32);ctx.lineTo(-55,-46);ctx.lineTo(-18,-38);ctx.lineTo(22,-136);ctx.lineTo(62,-72);ctx.lineTo(100,30);ctx.closePath();ctx.fill();
    ctx.fillStyle='#d9e4df';ctx.beginPath();ctx.moveTo(-5,-83);ctx.lineTo(22,-136);ctx.lineTo(48,-92);ctx.lineTo(28,-99);ctx.lineTo(14,-79);ctx.lineTo(10,-94);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(15,23,42,.24)';ctx.beginPath();ctx.moveTo(22,-130);ctx.lineTo(14,-3);ctx.lineTo(100,30);ctx.lineTo(62,-72);ctx.closePath();ctx.fill();
    ctx.strokeStyle='rgba(214,228,220,.35)';ctx.lineWidth=2;
    for(let i=0;i<4;i++){ctx.beginPath();ctx.moveTo(-70+i*9,-16+i*14);ctx.lineTo(-20+i*8,-32+i*18);ctx.lineTo(18+i*11,-8+i*16);ctx.stroke();}
    ctx.fillStyle='#47765a';ctx.beginPath();ctx.ellipse(-47,25,42,11,-.18,0,Math.PI*2);ctx.fill();ctx.restore();
  }

  // Height profiles follow the ordered landmarks in mission-map-truth.
  const mountainHeights=[
    [0,25,133,51,0], [25,135,168,52], [15,128,76,24], [48,156,70,32,0],
    [24,86,153,53,12], [12,82,156,65,12], [28,101,168,53,18], [15,73,155,90,90],
    [30,117,164,51,0], [22,155,108,28]
  ];
  const mountainFootingPlans=new Map();

  function mountainPoint({start,dx,dy,len},at,side=0){
    return {x:start.x+(dx*at-dy*side)/len,y:start.y+(dy*at+dx*side)/len};
  }

  function makeMountainPath(points,heights,width,kind){
    const segments=points.slice(1).map((end,i)=>{
      const start=points[i],dx=end.x-start.x,dy=end.y-start.y,len=Math.hypot(dx,dy);
      return {start,end,dx,dy,len,rise:heights[i+1]-heights[i],stairs:null,height:heights[i]};
    });
    return {points,segments,width,kind};
  }

  function addMountainSteps(segment,at,height=Math.sign(segment.rise)*(segment.rise>0?6.5:8)){
    segment.stairs=[[-48,-4],[0,4],[48,-2]].map(([offset,notch])=>({at:at+offset,notch,height}));
  }

  function mountainStairSite(path,direction,world,waterZones,keepouts,side=0){
    const segments=path.segments.filter(s=>s.len>=290&&s.rise*direction>25)
      .sort((a,b)=>Math.abs(b.rise/b.len)-Math.abs(a.rise/a.len));
    const half=side?40:path.width*.5;
    for(const segment of segments)for(const fraction of [.41,.56,.28,.72,.2,.8]){
      const at=segment.len*fraction;
      if(at<124||segment.len-at<124)continue;
      const {x,y}=mountainPoint(segment,at,side);
      const rx=(86*Math.abs(segment.dx)+half*Math.abs(segment.dy))/segment.len;
      const ry=(86*Math.abs(segment.dy)+half*Math.abs(segment.dx))/segment.len;
      if(Math.abs(x-world.width*.52)<=48+rx||Math.abs(y-world.height*.48)<=54+ry)continue;
      if(keepouts.some(p=>Math.hypot(x-p.x,y-p.y)<190+Math.max(rx,ry)))continue;
      if(waterZones.some(zone=>waterTerrain.overlaps(zone,{x:x-rx,y:y-ry,w:rx*2,h:ry*2},8)))continue;
      return {segment,at};
    }
    return null;
  }

  function mountainFootingFor(level){
    const heights=Number.isInteger(level)?mountainHeights[level-51]:null;
    if(!heights)return null;
    if(mountainFootingPlans.has(level))return mountainFootingPlans.get(level);
    const chapter=chapterMaps?.forMission(level),world=chapter?.world;
    const spec=world&&missionTruth?.scale(level,world.width,world.height);
    const bridge=chapter?.waterZones.find(zone=>zone.kind==='river')?.bridges[0];
    if(!spec||!bridge||spec.route.length!==heights.length)return null;

    const onRoad=level===55||level===56;
    const ridge=makeMountainPath(spec.route,heights,onRoad?158:142,onRoad?'road':'ridge');
    const paths=[ridge];
    if(level===51){
      // Keep the tested Mountain Village Escort placements.
      addMountainSteps(ridge.segments[1],ridge.segments[1].len*.41);
      addMountainSteps(ridge.segments[2],ridge.segments[2].len*.56);
    }else{
      const keepouts=spec.landmarks.filter(p=>['helicopter','caravan','vehicle'].includes(p.type));
      for(const direction of [1,-1]){
        const side=onRoad?direction*126:0;
        const site=mountainStairSite(ridge,direction,world,chapter.waterZones,keepouts,side);
        if(!site)continue;
        const {segment,at}=site;
        if(!onRoad){
          addMountainSteps(segment,at);
          continue;
        }
        // A joined foot trail gives soldiers and animals steps while the
        // center road stays smooth for the convoy.
        const points=[mountainPoint(segment,at-120),mountainPoint(segment,at-99,side),
          mountainPoint(segment,at+99,side),mountainPoint(segment,at+120)];
        const grade=direction>0?[0,0,32,32]:[32,32,0,0];
        const footpath=makeMountainPath(points,grade,67,'footpath');
        addMountainSteps(footpath.segments[1],footpath.segments[1].len*.5);
        paths.push(footpath);
      }
    }

    const x=bridge.x+bridge.w/2,top=bridge.y,bottom=top+bridge.h;
    // Both sides meet the bridge at the same deck height.
    paths.push(makeMountainPath([{x,y:top-230},{x,y:top}],[0,29],94,'bridge'),
      makeMountainPath([{x,y:bottom},{x,y:bottom+230}],[29,0],94,'bridge'));
    const plan={level,paths};
    mountainFootingPlans.set(level,plan);
    return plan;
  }

  function fieldFootingFor(site,waterZones,previous){
    if(!site)return null;
    const {width,height,ridge,route=[],peaks=[],keepouts=[],grid}=site;
    const bridges=waterZones.flatMap(zone=>zone.bridges||[]);
    const key=JSON.stringify([width,height,ridge,route,peaks,bridges,keepouts,grid]);
    if(previous?.key===key)return previous;
    const paths=[],rocks=[];
    const clear=(x,y,pad)=>x>pad&&x<width-pad&&y>pad&&y<height-pad&&
      !keepouts.some(p=>Math.hypot(x-p.x,y-p.y)<Math.max(70,Number(p.r)||0)+pad)&&
      !waterZones.some(zone=>waterTerrain.overlaps(zone,{x:x-pad,y:y-pad,w:pad*2,h:pad*2}));
    const alongside=(start,end,span)=>{
      const {x,y}=start;
      const samples=Math.ceil(Math.hypot(end.x-x,end.y-y)/42);
      return samples>0&&Array.from({length:samples+1},(_,i)=>i/samples)
        .every(t=>clear(x+(end.x-x)*t,y+(end.y-y)*t,span));
    };
    const addRidge=(points,index)=>{
      const heights=points.map((_,i)=>i===0||i===points.length-1?0:Math.min(110,46+i*16));
      if(points.length===2)heights[1]=Math.min(88,Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y)*.2);
      const path=makeMountainPath(points,heights,112,'ridge');
      let hasPath=false;
      for(const segment of path.segments){
        if(segment.len<190)continue;
        // Retain the part of the authored trail between the water and the
        // objective clearings. A long segment may have several dry stretches.
        const count=Math.ceil(segment.len/35),dryRanges=[];
        let startAt=null;
        for(let i=0;i<=count;i++){
          const at=segment.len*i/count,{x,y}=mountainPoint(segment,at);
          if(clear(x,y,77)){
            startAt??=at;
          }else if(startAt!==null){
            dryRanges.push([startAt,segment.len*(i-1)/count]);
            startAt=null;
          }
        }
        if(startAt!==null)dryRanges.push([startAt,segment.len]);
        for(const [from,to] of dryRanges){
          if(to-from<170)continue;
          const heightAt=at=>segment.height+segment.rise*at/segment.len;
          const dry=makeMountainPath([mountainPoint(segment,from),mountainPoint(segment,to)],
            [heightAt(from),heightAt(to)],path.width,path.kind);
          const ramp=dry.segments[0];
          if(ramp.len>200&&Math.abs(ramp.rise)>20)addMountainSteps(ramp,ramp.len*.52);
          paths.push(dry);hasPath=true;
          const rock=mountainPoint(ramp,ramp.len*.57,(index%2?1:-1)*192);
          if(clear(rock.x,rock.y,91))rocks.push([rock.x,rock.y,.82]);
        }
      }
      return hasPath;
    };
    for(const [i,bridge] of bridges.entries()){
      const x=bridge.x+bridge.w/2,top=bridge.y,bottom=top+bridge.h;
      if(top>248)paths.push(makeMountainPath([{x,y:top-230},{x,y:top}],[0,29],94,'bridge'));
      if(bottom<height-248)paths.push(makeMountainPath([{x,y:bottom},{x,y:bottom+230}],[29,0],94,'bridge'));
      // The side stair is outside the roadway. The deck and the center approach remain ramped.
      for(const side of [1,-1]){
        const start={x:x+side*131,y:top-290},end={x:x+side*105,y:top-65};
        if(!alongside(start,end,39))continue;
        const stairs=makeMountainPath([start,end],[0,35],62,'footpath');
        addMountainSteps(stairs.segments[0],stairs.segments[0].len*.54);
        paths.push(stairs);
        const rock={x:x+side*233,y:top-156};
        if(clear(rock.x,rock.y,74))rocks.push([rock.x,rock.y,.56]);
        break;
      }
    }
    const routed=route.length>1&&addRidge(route,0);
    if(ridge&&!routed){
      const vertical=grid==='trail'?[]:grid==='district'?Array.from({length:Math.ceil(width/1200)},(_,i)=>606+i*1200):[.28,.54,.81].map(x=>x*width);
      const horizontal=grid==='trail'?[]:grid==='district'?Array.from({length:Math.ceil(height/1100)},(_,i)=>536+i*1100):[.24,.50,.76].map(y=>y*height);
      for(const [i,[x,y]] of [[.23,.37],[.37,.30],[.69,.36],[.68,.63],[.24,.63],[.46,.66]].entries()){
        const start={x:x*width-140,y:y*height+100},end={x:x*width+140,y:y*height-120};
        if(vertical.some(road=>road>start.x-120&&road<end.x+120)||
          horizontal.some(road=>road>end.y-119&&road<start.y+119))continue;
        if(addRidge([start,end],i))break;
      }
    }
    for(const p of peaks)if(clear(p.x,p.y,105))rocks.push([p.x,p.y,1.12]);
    return {key,paths,rocks};
  }

  function groundFooting(ctx,x,y,options,blend,heading,facing){
    const paths=activeTerrain(ctx)?.footing?.paths;
    if(!paths||options.noGround||blend<=.03)return null;
    let best=null,nearest=Infinity;
    for(const {segments,width} of paths)for(const {start,dx,dy,len,rise,stairs} of segments){
      const ux=dx/len,uy=dy/len;
      const along=clamp(((x-start.x)*ux+(y-start.y)*uy)/len,0,1);
      const across=(y-start.y)*ux-(x-start.x)*uy;
      const distance=Math.hypot(x-start.x-dx*along,y-start.y-dy*along);
      if(distance>=width*.62||distance>=nearest)continue;
      nearest=distance;
      const grade=6*along*(1-along)*rise/len*(1-riverEase(width*.3,width*.62,distance));
      const at=along*len;
      const steps=stairs&&at>stairs[0].at-74&&at<stairs.at(-1).at+74&&Math.abs(across)<width*.52?stairs:null;
      best={gx:grade*ux,gy:grade*uy,ux,uy,steps,at,across,halfWidth:width*.5};
    }
    if(!best||Math.hypot(best.gx,best.gy)<.002)return null;
    const mx=Number.isFinite(options.moveX)?options.moveX:Math.cos(heading);
    const my=Number.isFinite(options.moveY)?options.moveY:Math.sin(heading);
    const grade=clamp((best.gx*mx+best.gy*my)*8,-1,1);
    return {
      rise:Math.max(0,grade),brace:Math.max(0,-grade),
      lean:grade*mx*facing,groundX:best.gx*facing,groundY:best.gy,
      steps:best.steps?best:null,travel:mx*best.ux+my*best.uy
    };
  }

  // The center notch is shared by the lip artwork and the local height lookup.
  function stairLip(step,across,halfWidth){
    return step.at+step.notch*(1-Math.min(1,Math.abs(across)/halfWidth))+.035*across;
  }

  function stairFootHeight(footing,footX,footY,scale,facing){
    const stairs=footing?.steps;
    if(!stairs)return 0;
    const {ux,uy,at,across,halfWidth,steps}=stairs;
    const placeX=footX*scale*facing,placeY=footY*scale;
    const footAt=at+placeX*ux+placeY*uy;
    const footAcross=across+placeY*ux-placeX*uy;
    const strength=1-riverEase(halfWidth-13,halfWidth,Math.abs(footAcross));
    if(!strength)return 0;
    let height=0;
    for(const step of steps){
      const toe=footAt-stairLip(step,footAcross,halfWidth);
      const center=at+placeY*uy-stairLip(step,across+placeY*ux,halfWidth);
      height+=step.height*(riverEase(-3,3,toe)-riverEase(-11,11,center));
    }
    return clamp(height*strength/scale,-12,12);
  }

  function ledgeLanding(footing,scale){
    const stairs=footing?.steps;
    if(!stairs||Math.abs(footing.travel)<.34||footing.travel*stairs.steps[0].height>=0)return 0;
    const {at,across,ux,uy,halfWidth,steps}=stairs;
    const foreAt=at+Math.sign(footing.travel)*20*scale+26*uy*scale;
    let landing=0;
    for(const step of steps){
      const progress=(foreAt-stairLip(step,across+26*ux*scale,halfWidth))*Math.sign(footing.travel)/scale;
      landing=Math.max(landing,riverEase(-16,3,progress)*(1-riverEase(4,24,progress)));
    }
    return landing*(1-riverEase(halfWidth-18,halfWidth,Math.abs(across+26*ux*scale)));
  }

  function drawMountainSteps(ctx,{start,dx,dy,len,stairs},width,view,heavy){
    if(!stairs)return;
    const ux=dx/len,uy=dy/len,half=width*.5;
    const point=(along,across)=>[start.x+ux*along-uy*across,start.y+uy*along+ux*across];
    const surface=['#9a9887','#b0a890','#a29b87'];
    for(const [i,step] of stairs.entries()){
      const [x,y]=point(step.at,0);
      if(x<view.x-120||x>view.x+view.w+120||y<view.y-120||y>view.y+view.h+120)continue;
      const up=Math.sign(step.height),edge=[-half,-half*.49,0,half*.47,half];
      const rim=edge.map(across=>point(stairLip(step,across,half),across));
      const tread=edge.map((across,j)=>point(stairLip(step,across,half)+up*(33+(j%2)*5),across));
      const riser=edge.map((across,j)=>point(stairLip(step,across,half)-up*(6+(j%2)*2),across));
      ctx.fillStyle=surface[i];traceTerrainPolygon(ctx,[...rim,...tread.reverse()]);ctx.fill();
      ctx.fillStyle='#514e43';traceTerrainPolygon(ctx,[...rim,...riser.reverse()]);ctx.fill();
      line(ctx,'#d0c5a9',1.9,rim);
      if(heavy)continue;
      for(const j of [-1,1]){
        const across=half*j*(.31+i*.09),along=stairLip(step,across,half);
        line(ctx,'rgba(83,77,64,.54)',1.5,[point(along,across),point(along+up*15,across+4),point(along+up*35,across-3)]);
        line(ctx,'rgba(232,219,178,.31)',1.2,[point(along+up*19,across-16),point(along+up*25,across-8)]);
      }
    }
  }

  // Rocks stand on the verge. Their upper faces can project across the
  // switchback, so the foreground draws from the actors' rendered positions.
  const mountainOutcrops=[
    [960,853,.88],[1760,1258,.80],[2080,990,1.05],
    [2845,946,1.24],[3160,1735,1.14],[3990,1702,.97]
  ];

  function nearMountainPath(paths,x,y,pad){
    return paths.some(({segments,width})=>segments.some(({start,dx,dy,len})=>{
      const t=clamp(((x-start.x)*dx+(y-start.y)*dy)/(len*len),0,1);
      return Math.hypot(x-start.x-dx*t,y-start.y-dy*t)<width*.5+pad;
    }));
  }

  function prepareMountainForeground(ctx,view,clearZones,onRoad,waterZones){
    const frame=activeTerrain(ctx);
    if(!frame?.footing)return;
    const outcrops=frame.footing.rocks||mountainOutcrops;
    const rocks=outcrops.flatMap(([x,y,size])=>{
      const left=x-109*size,top=y-139*size,w=218*size,h=178*size;
      if(left+w<view.x||left>view.x+view.w||top+h<view.y||top>view.y+view.h||
        onRoad(x,y+27*size,12*size)||nearMountainPath(frame.footing.paths,x,y+27*size,12*size)||
        waterZones.some(zone=>waterTerrain.contains(zone,x,y)))return [];
      return [{x,y,size,left,top,w,h}];
    });
    const objectives=clearZones.filter(p=>p.objective).map(({x,y,r})=>({x,y:y-20,rx:r,ry:r+44}));
    const phone=ctx.canvas?.clientWidth||view.w;
    frame.mountain={rocks,actors:[],objectives,compact:phone<=500||frame.heavy};
    for(const {x,y,size} of rocks){
      drawContactShadow(ctx,x+8*size,y+29*size,106*size,16*size,{height:18*size,alpha:.7});
    }
  }

  function drawMountainForeground(ctx){
    const mountain=activeTerrain(ctx)?.mountain;
    if(!mountain?.rocks.length)return;
    const {actors,objectives,compact}=mountain;
    for(const rock of mountain.rocks){
      const {x,y,size,left,top,w,h}=rock;
      const overlaps=p=>p.x+p.rx>left&&p.x-p.rx<left+w&&p.y+p.ry>top&&p.y-p.ry<top+h;
      const openings=actors.filter(overlaps);
      const clipOutside=p=>{
        // Clip each hole individually so intersecting clearings never fill in.
        ctx.beginPath();ctx.rect(left,top,w,h);
        ctx.moveTo(p.x+p.rx,p.y);ctx.ellipse(p.x,p.y,p.rx,p.ry,0,0,TAU);ctx.clip('evenodd');
      };
      ctx.save();
      ctx.beginPath();ctx.rect(left,top,w,h);ctx.clip();
      for(const objective of objectives)if(overlaps(objective))clipOutside(objective);
      if(openings.length&&!compact){
        // A little rock texture remains in the cutaway on wide displays.
        ctx.save();ctx.globalAlpha*=.13;
        drawMountainRock(ctx,x,y,size,{faceOnly:true});
        ctx.restore();
      }
      for(const opening of openings)clipOutside(opening);
      drawMountainRock(ctx,x,y,size,{faceOnly:true});
      ctx.restore();
    }
  }

  function drawRidgeOpening(ctx,point,along,side,width,view,heavy){
    const mouth=width*.5;
    // Flared gravel links the trail to the outer shelf. The darker rim is
    // interrupted by this opening, which stays wide enough for an escort.
    const course=[point(along-7,side*(mouth-16)),point(along+6,side*(mouth+24)),point(along+19,side*(mouth+69))];
    drawTerrainPath(ctx,course,58,{surface:'dirt',color:'#91836a',view,heavy,butt:true});
    for(const offset of [-25,25]){
      line(ctx,'rgba(209,195,155,.70)',2.4,[point(along+offset,side*(mouth-6)),point(along+offset+13,side*(mouth+37))]);
    }
  }

  function drawMountainFootingGround(ctx,paths,view,heavy,onRoad){
    ctx.save();
    for(const {points,segments,width,kind} of paths){
      const ramp=kind==='bridge',footpath=kind==='footpath',road=kind==='road';
      const visible=segment=>{
        const {start:a,end:b}=segment,pad=width+80;
        return Math.max(a.x,b.x)+pad>=view.x&&Math.min(a.x,b.x)-pad<=view.x+view.w&&
          Math.max(a.y,b.y)+pad>=view.y&&Math.min(a.y,b.y)-pad<=view.y+view.h;
      };
      if(!segments.some(visible))continue;
      const course=points.map(p=>[p.x,p.y]);
      if(!ramp&&!footpath){
        // Low shelf faces follow the bend. Muted rock and grass stay on the
        // ground plane and leave the lane and mission markers unobstructed.
        line(ctx,'rgba(23,34,32,.36)',width+146,course.map(([x,y])=>[x+9,y+29]));
        line(ctx,'#697266',width+115,course);
        line(ctx,'#827b6b',width+60,course);
      }
      drawTerrainPath(ctx,course,width,{surface:ramp?'paved':'dirt',
        color:ramp?'#545858':road?'#87775e':footpath?'#8d826d':'#98866b',edge:'#464e4d',view,heavy,butt:ramp});
      for(const [section,segment] of segments.entries()){
        if(!visible(segment))continue;
        const {start,end,dx,dy,len,rise,height}=segment,ux=dx/len,uy=dy/len;
        if(ramp){
          const gradient=ctx.createLinearGradient(start.x,start.y,end.x,end.y);
          gradient.addColorStop(0,height?'rgba(211,190,149,.25)':'rgba(211,190,149,0)');
          gradient.addColorStop(1,height?'rgba(211,190,149,0)':'rgba(211,190,149,.25)');
          ctx.save();ctx.lineCap='butt';ctx.strokeStyle=gradient;ctx.lineWidth=width-4;
          ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(end.x,end.y);ctx.stroke();ctx.restore();
        }
        const point=(along,across)=>[start.x+ux*along-uy*across,start.y+uy*along+ux*across];
        const mouths=ramp||footpath?[]:[{at:len*.24,side:-1},{at:len*.76,side:1}];
        if(footpath){
          drawMountainSteps(ctx,segment,width,view,heavy);
          continue;
        }
        const spacing=heavy?72:42;
        const mid=(view.x+view.w/2-start.x)*ux+(view.y+view.h/2-start.y)*uy;
        const range=Math.hypot(view.w,view.h)*.53+width;
        const first=Math.max(1,Math.floor((mid-range)/spacing)),last=Math.min(Math.floor(len/spacing),Math.ceil((mid+range)/spacing));
        for(let i=first;i<=last;i++){
          const noise=seeded(67*section+i,71),along=i*spacing;
          const x=start.x+ux*along,y=start.y+uy*along;
          for(const side of [-1,1]){
            const edge=(width*.5+(ramp?0:15+noise*17))*side;
            const px=x-uy*edge,py=y+ux*edge,n=ramp?7:9+noise*19;
            if(ramp){
              line(ctx,'#727b76',3,[[px-ux*n,py-uy*n],[px+ux*n,py+uy*n]]);
              continue;
            }
            if(onRoad(px,py,18)||mouths.some(m=>m.side===side&&Math.abs(m.at-along-8)<48))continue;
            const facet=(along,out)=>[px+ux*along-uy*out*side,py+uy*along+ux*out*side];
            const reach=14+noise*(side>0?29:20);
            const crown=facet(-.48*n,-6),lip=facet(.66*n,2),foot=facet(.34*n,reach);
            ctx.fillStyle=side>0?'#51594e':'#848676';
            traceTerrainPolygon(ctx,[facet(-1.5*n,4),crown,lip,facet(1.42*n,reach*.60),foot,facet(-.65*n,reach*.86)]);
            ctx.fill();
            ctx.fillStyle=side>0?'#777a69':'#999584';
            traceTerrainPolygon(ctx,[facet(-1.5*n,4),crown,lip,facet(.80*n,reach*.46),facet(-.52*n,reach*.42)]);
            ctx.fill();
            line(ctx,'rgba(47,56,48,.48)',1.5,[lip,facet(.40*n,reach*.42),foot]);
            if(!heavy){
              line(ctx,'rgba(213,206,173,.42)',1.4,[crown,facet(.1*n,-1),lip]);
              if(noise>.44){
                const [gx,gy]=facet(-.8*n,reach*.72);
                ellipse(ctx,gx,gy,7,3,'rgba(69,102,63,.60)',uy);
                line(ctx,'rgba(150,164,108,.52)',1.1,[[gx-3,gy+2],[gx,gy-4],[gx+2,gy+1],[gx+6,gy-2]]);
              }
            }
          }
          if(!ramp){
            const shade=rise>0?'rgba(68,55,42,.23)':'rgba(217,197,161,.27)',span=width*(.15+noise*.17);
            const side=noise>.4?1:-1,sx=x-uy*side*(width*.31),sy=y+ux*side*(width*.31);
            line(ctx,shade,1.7,[[sx+uy*span,sy-ux*span],[sx+ux*5,sy+uy*5],[sx+ux*14,sy+uy*14]]);
            if(!heavy)ellipse(ctx,x+uy*28,y-ux*28,2+noise*4,1.8,'rgba(223,212,184,.38)',uy);
          }
        }
        for(const {at,side} of mouths){
          const [x,y]=point(at,0);
          if(x>=view.x-160&&x<=view.x+view.w+160&&y>=view.y-160&&y<=view.y+view.h+160){
            drawRidgeOpening(ctx,point,at,side,width,view,heavy);
          }
        }
        drawMountainSteps(ctx,segment,width,view,heavy);
      }
    }
    ctx.restore();
  }

  function nearFieldFooting(ctx,x,y,pad){
    const footing=activeTerrain(ctx)?.footing;
    return !!footing?.key&&nearMountainPath(footing.paths,x,y,pad);
  }
  function drawFieldFooting(ctx,view,{clearZones=[],onRoad=()=>false,heavy=false}={}){
    const frame=activeTerrain(ctx);
    if(!frame?.footing?.key)return;
    drawMountainFootingGround(ctx,frame.footing.paths,view,terrainDetailReduced({heavy}),onRoad);
    prepareMountainForeground(ctx,view,clearZones,onRoad,frame.waterZones);
  }

  function drawStoryMapFoundation(ctx,options={}){
    options={...options,clearZones:[...(options.clearZones||[]),...(routes?.shelters(options.routesEnabled===false?0:options.level,{width:options.worldW,height:options.worldH})||[]).map(s=>({...s,r:120,objective:true})),...(fields?.fixtures(options.fieldsEnabled===false?0:options.level,{width:options.worldW,height:options.worldH})||[]).map(s=>({...s,r:100,objective:true}))]};
    const chapterMap=Number(options.level)>0?chapterMaps?.forMission(options.level):null;
    if(chapterMap)options={...options,family:chapterMap.family,waterZones:options.useMissionWater?options.waterZones:chapterMap.waterZones};
    const footing=activeTerrain(ctx)?.footing;
    const mountain=footing?.level===Number(options.level)?footing.paths:null;
    const fieldPaths=footing?.key?footing.paths:null;
    const random=(i,salt)=>seeded(i+(chapterMap?.seed||0),salt);
    const worldW=Math.max(900,Number(options.worldW)||900),worldH=Math.max(760,Number(options.worldH)||760);
    const view=options.view||{x:0,y:0,w:worldW,h:worldH},family=String(options.family||storyFamilyForLevel(options.level));
    const visible=(x,y,pad=100)=>x>=view.x-pad&&x<=view.x+view.w+pad&&y>=view.y-pad&&y<=view.y+view.h+pad;
    const storm=fieldWeather(options.weather,activeTerrain(ctx)?.now??options.now,options.heavy);
    const roadSegments=[],nightRoads=[],nightBuildings=[],canopyStructures=[],smallTrees=[];
    const fieldCanopy=options.fieldCanopy&&!(options.canopy&&chapterMap?.canopySpacing);
    const useCanopy=options.canopy||fieldCanopy;
    const onRoad=(x,y,pad)=>roadSegments.some(([points,width])=>points.slice(1).some((b,i)=>{const a=points[i],dx=b[0]-a[0],dy=b[1]-a[1],u=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(x-a[0]-dx*u,y-a[1]-dy*u)<width/2+pad;}));
    const wet=(x,y,pad)=>(options.waterZones||[]).some(zone=>waterTerrain.overlaps(zone,{x:x-pad,y:y-pad,w:pad*2,h:pad*2}));
    const path=(points,width,color,edge="rgba(15,23,42,.45)",dash=false)=>{
      roadSegments.push([points,width]);
      if(options.night||storm)nightRoads.push([points,width,dash?"dirt":"paved"]);
      ctx.save();
      for(const zone of options.waterZones||[]){const bank=waterTerrain.outline(zone,view);ctx.beginPath();ctx.rect(view.x-200,view.y-200,view.w+400,view.h+400);ctx.moveTo(...bank[0]);for(const p of bank.slice(1))ctx.lineTo(...p);ctx.closePath();ctx.clip('evenodd');}
      drawTerrainPath(ctx,points,width,{surface:dash?'dirt':'paved',color,edge,view,heavy:options.heavy});
      ctx.lineCap="round";ctx.lineJoin="round";
      ctx.strokeStyle=family==="forest"?"rgba(214,180,125,.36)":"rgba(250,204,21,.78)";ctx.lineWidth=Math.max(3,width*.055);ctx.setLineDash(dash?[22,24]:[36,30]);ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))ctx.lineTo(p[0],p[1]);ctx.stroke();ctx.setLineDash([]);ctx.restore();
    };
    const drawSmallTree=(x,y,s)=>drawMapTree(ctx,x,y,s,{heavy:options.heavy,clearZones:options.clearZones});
    const tree=(x,y,s=1)=>{
      if(!visible(x,y,58*s)||onRoad(x,y,20*s)||wet(x,y,16*s)||fieldPaths&&nearMountainPath(fieldPaths,x,y,20*s))return;
      if(fieldCanopy)smallTrees.push([x,y,s]);
      else drawSmallTree(x,y,s);
    };
    const house=(x,y,s=1)=>{
      if(!visible(x,y,useCanopy?420:85*s)||onRoad(x,y,43*s)||wet(x,y,40*s)||fieldPaths&&nearMountainPath(fieldPaths,x,y,60*s))return;
      if(useCanopy)canopyStructures.push({x:x-46*s,y:y-49*s,w:92*s,h:87*s});
      if(visible(x,y,85*s))drawMapHouse(ctx,x-34*s,y-21*s,68*s,48*s,{roof:'#8f5437',roofRise:27*s,heavy:options.heavy,clearZones:options.clearZones});
    };
    const building=(x,y,w,h)=>{
      const inView=visible(x,y,Math.max(w,h));
      if(fieldPaths&&nearMountainPath(fieldPaths,x,y,Math.max(w,h)*.57))return;
      if((!inView&&!options.night&&!storm&&!(useCanopy&&visible(x,y,420)))||wet(x,y,Math.max(w,h)*.65))return;
      if(useCanopy)canopyStructures.push({x:x-w/2-14,y:y-h/2-15,w:w+28,h:h+30});
      if(options.night||storm)nightBuildings.push({x,y,w,h});
      if(!inView)return;
      const opacity=sceneryOpacity({x:x-w/2,y:y-h/2,w:w+12,h:h+14},options.clearZones);if(!opacity)return;
      ctx.save();if(opacity<1)ctx.globalAlpha*=opacity;
      drawStructureShadow(ctx,x-w/2,y-h/2,w,h,h*.72,{heavy:terrainDetailReduced(options),clearZones:options.clearZones});
      const g=ctx.createLinearGradient(x-w/2,y-h/2,x+w/2,y+h/2);g.addColorStop(0,"#64748b");g.addColorStop(1,"#273449");ctx.fillStyle=g;rounded(ctx,x-w/2,y-h/2,w,h,7);ctx.fill();ctx.strokeStyle="#94a3b8";ctx.lineWidth=2;ctx.stroke();for(let row=0;row<3;row++)for(let col=0;col<3;col++){ctx.fillStyle=(row+col)%2?"#7dd3fc":"#334155";ctx.fillRect(x-w*.31+col*w*.23,y-h*.28+row*h*.22,w*.12,h*.11);}
      if(chapterMap?.chapter===4||chapterMap?.chapter===8)drawWallDamage(ctx,x-w/2,y-h/2,w,h,w/150,terrainDetailReduced(options));
      ctx.restore();
    };

    const palettes={forest:["#17492e","#0f2f20"],suburbs:["#276641","#174b31"],downtown:["#26394a","#172534"],industrial:["#4a463d","#292b2d"]};
    const colors=options.mountain?['#426f56','#234c40']:chapterMap?.palette||palettes[family]||palettes.forest,g=ctx.createLinearGradient(0,0,0,worldH);g.addColorStop(0,colors[0]);g.addColorStop(1,colors[1]);ctx.fillStyle=g;ctx.fillRect(view.x,view.y,view.w,view.h);
    drawGroundTexture(ctx,view,{family,heavy:options.heavy,clearZones:options.clearZones,waterZones:options.waterZones,rotorWash:options.rotorWash,storm});
    // Ground clues belong below water, roads and scenery; never paint a paw
    // print over a roof or bridge. Anchors come from real tiger territories.
    drawTerritoryClues(ctx,options.tigers||[],view,options);
    for(const zone of options.waterZones||[])drawMapWater(ctx,zone,{view,heavy:options.heavy,now:options.now});
    drawRainPuddles(ctx,view,{weather:options.weather,now:options.now,waterZones:options.waterZones,blockedRects:options.blockedRects,underRoads:true,storm});

    const finishFooting=()=>drawFieldFooting(ctx,view,{clearZones:options.clearZones,onRoad,heavy:options.heavy});
    if(options.trails?.length){
      path(options.trails.map(p=>[p.x,p.y]),options.trailWidth??66,'#8b7960','#4b5949',true);
      finishFooting();
      for(let i=0;i<175;i++){const x=50+random(i,23)*(worldW-100),y=55+random(i,61)*(worldH-110);tree(x,y,.85+random(i,91)*.48);}
      for(const peak of fieldPaths?[]:options.mountain?.peaks||[])if(visible(peak.x,peak.y,220)&&!wet(peak.x,peak.y,160)&&!onRoad(peak.x,peak.y,130))drawMountainRock(ctx,peak.x,peak.y,1.35,{clearZones:options.clearZones});
    }else if(family==="forest"){
      // A permanent north/south track connects the river bridge to both banks.
      path([[worldW*.5,0],[worldW*.5,worldH]],72,"#665038","rgba(31,41,30,.68)",true);
      path([[0,worldH*.18],[worldW*.25,worldH*.29],[worldW*.49,worldH*.23],[worldW*.75,worldH*.35],[worldW,worldH*.28]],72,"#665038","rgba(31,41,30,.68)",true);
      path([[0,worldH*.55],[worldW*.24,worldH*.48],[worldW*.47,worldH*.54],[worldW*.69,worldH*.42],[worldW,worldH*.49]],88,"#70583e","rgba(31,41,30,.68)",true);
      path([[0,worldH*.79],[worldW*.28,worldH*.72],[worldW*.51,worldH*.78],[worldW*.73,worldH*.66],[worldW,worldH*.72]],80,"#69533b","rgba(31,41,30,.68)",true);
      finishFooting();
      for(let i=0;i<190;i++){const x=50+random(i,23)*(worldW-100),y=55+random(i,61)*(worldH-110);const band=[.18,.29,.23,.35,.28];if(Math.abs(y-worldH*(band[i%band.length]||.5))<75)continue;tree(x,y,.72+random(i,91)*.38);}
      // Permanent ranger hamlets belong to the chapter, not one mission.
      for(const [x,y] of [[.10,.39],[.14,.39],[.38,.37],[.42,.37],[.62,.60],[.66,.60],[.83,.56],[.87,.56]])house(worldW*x,worldH*y,1.3);
    }else if(family==="suburbs"){
      const roads=[worldH*.21,worldH*.52,worldH*.80];for(const y of roads)path([[0,y],[worldW*.25,y-worldH*.015],[worldW*.5,y+worldH*.018],[worldW*.75,y-worldH*.012],[worldW,y]],96,"#4b5563","#26303d");
      path([[worldW*.18,0],[worldW*.20,worldH*.3],[worldW*.18,worldH*.62],[worldW*.21,worldH]],78,"#4b5563","#26303d");path([[worldW*.70,0],[worldW*.72,worldH*.34],[worldW*.70,worldH*.65],[worldW*.73,worldH]],78,"#4b5563","#26303d");
      finishFooting();
      for(let i=0;i<48;i++){const col=i%8,row=Math.floor(i/8),x=worldW*(.08+col*.12),y=worldH*(.10+row*.16);house(x,y,.82+((i%3)*.08));}
      for(let i=0;i<52;i++)tree(40+random(i,33)*(worldW-80),40+random(i,79)*(worldH-80),.65+random(i,17)*.28);
    }else if(family==="downtown"){
      const xs=[.12,.32,.52,.72,.90].map(v=>worldW*v),ys=[.15,.36,.58,.80].map(v=>worldH*v);for(const x of xs)path([[x,0],[x,worldH]],92,"#475569","#172033");for(const y of ys)path([[0,y],[worldW,y]],96,"#475569","#172033");
      finishFooting();
      for(let i=0;i<38;i++){const x=worldW*(.05+(i%6)*.17),y=worldH*(.08+Math.floor(i/6)*.15);building(x,y,105+(i%3)*22,76+(i%4)*14);}
    }else{
      ctx.fillStyle="rgba(245,158,11,.08)";for(let i=0;i<7;i++){const x=worldW*(.08+i*.14);ctx.save();ctx.translate(x,worldH*.18);ctx.rotate(-.42);ctx.fillRect(-8,-160,16,320);ctx.restore();}
      path([[0,worldH*.48],[worldW,worldH*.48]],108,"#44464b","#202226");path([[worldW*.52,0],[worldW*.52,worldH]],96,"#44464b","#202226");
      finishFooting();
      if(mountain)drawMountainFootingGround(ctx,mountain,view,terrainDetailReduced(options),onRoad);
      for(let i=0;i<24;i++){
        const x=worldW*(.08+(i%6)*.17),y=worldH*(.16+Math.floor(i/6)*.22);
        if(!mountain||!nearMountainPath(mountain,x,y,108))building(x,y,130+(i%3)*28,88+(i%2)*32);
      }
      ctx.strokeStyle="rgba(250,204,21,.48)";ctx.lineWidth=7;for(let i=0;i<12;i++){ctx.beginPath();ctx.moveTo(worldW*(.04+i*.08),worldH*.69);ctx.lineTo(worldW*(.09+i*.08),worldH*.79);ctx.stroke();}
    }
    drawWaterBridges(ctx,options.waterZones,{view,heavy:options.heavy});
    drawRiverCrossingGround(ctx);
    drawMapLighting(ctx,view,{worldW,worldH,weather:options.weather});
    if(options.canopy&&chapterMap?.canopySpacing)drawCanopyGround(ctx,view,options,chapterMap,onRoad,canopyStructures);
    if(fieldCanopy){
      drawFieldCanopy(ctx,view,{...options,worldW,worldH,seed:chapterMap?.seed,structures:canopyStructures,onRoad,
        spacing:options.trails?.length||family==='forest'?330:family==='suburbs'?410:470});
      for(const [x,y,s] of smallTrees)if(!nearFieldCanopy(ctx,x,y,25*s))drawSmallTree(x,y,s);
    }
    if(mountain)prepareMountainForeground(ctx,view,options.clearZones,onRoad,options.waterZones||[]);
    const world={width:worldW,height:worldH};
    drawWeatherLighting(ctx,view,{night:options.night,storm,roads:nightRoads,anchor:options.weatherAnchor||options.night?.anchor,
      world,waterZones:options.waterZones,clearZones:options.clearZones,buildings:nightBuildings,heavy:options.heavy});
    routes?.drawShelters(ctx,options.routesEnabled===false?0:options.level,world,view,{lit:!!options.night||!!storm});
    return {family};
  }

  function drawWildlifeRifle(ctx,x=0,y=0,options={}){
    ctx.save();ctx.translate(x,y);ctx.rotate(Number(options.angle)||0);ctx.scale(Number(options.scale)||1,Number(options.scale)||1);
    const metal=ctx.createLinearGradient(0,-7,0,6);metal.addColorStop(0,'#b7c7b4');metal.addColorStop(.3,'#5e7f72');metal.addColorStop(1,'#243f43');
    ctx.fillStyle='#3e503b';rounded(ctx,-12,-4,18,8,2);ctx.fill();line(ctx,'#aabb91',1,[[-10,-2],[-2,-2]]);
    ctx.fillStyle=metal;rounded(ctx,-1,-6,26,9,2);ctx.fill();ctx.fillStyle='#75845b';rounded(ctx,20,-5,10,7,1);ctx.fill();
    ctx.fillStyle='#a5c2b8';rounded(ctx,29,-4,14,3,1);ctx.fill();ctx.fillStyle='#314a48';rounded(ctx,41,-5,4,5,1);ctx.fill();
    ctx.fillStyle='#b8d5ce';rounded(ctx,5,3,15,5,2);ctx.fill();line(ctx,'#dcead8',1,[[7,4],[17,4]]);line(ctx,'#406f67',1,[[8,7],[17,7]]);
    ctx.fillStyle='#203b42';rounded(ctx,6,-11,20,4,2);ctx.fill();ctx.fillStyle='#b5dca8';rounded(ctx,24,-11,3,3,1);ctx.fill();
    line(ctx,'#d5e3cc',1,[[1,-5],[1,1],[7,1]]);line(ctx,'#a8beb0',1.5,[[16,-5],[20,-1],[22,-1]]);
    ctx.strokeStyle='#789e91';ctx.lineWidth=1;ctx.strokeRect(1,2,6,7);line(ctx,'#d4c494',1,[[-11,4],[-5,5],[12,4]]);
    ctx.restore();
  }
  function drawSoldierPortrait(ctx,appearance={},options={}){
    const w=ctx.canvas.width,h=ctx.canvas.height;ctx.save();ctx.clearRect(0,0,w,h);
    const bg=ctx.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#355f5a');bg.addColorStop(1,'#102c40');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    drawMapTree(ctx,w*.2,h*.72,w/180*.85,{heavy:true});drawMapTree(ctx,w*.93,h*.68,w/180*.65,{heavy:true});
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();drawSoldier(ctx,{x:w*.53,y:h*.74,face:0,eliteAppearance:appearance},{scale:Math.min(4,w/52),showMarker:false,phase:0,uniformPalette:options.uniformPalette});
    ctx.strokeStyle='#a2cdc0';ctx.lineWidth=Math.max(2,w/100);ctx.strokeRect(3,3,w-6,h-6);ctx.restore();
  }
  function drawCommanderBanner(ctx,appearance={}){
    if(appearance.soldier!=='crimson_commander')return false;
    const w=ctx.canvas.width,h=ctx.canvas.height;ctx.save();ctx.clearRect(0,0,w,h);ctx.scale(w/600,h/110);
    const bg=ctx.createLinearGradient(0,0,600,110);bg.addColorStop(0,'#572b3c');bg.addColorStop(.6,'#222e3e');bg.addColorStop(1,'#132e32');ctx.fillStyle=bg;ctx.fillRect(0,0,600,110);
    for(let x=95;x<620;x+=45)line(ctx,'rgba(224,191,120,.10)',1,[[x,0],[x-60,110]]);
    drawSoldier(ctx,{x:50,y:76,face:0,eliteAppearance:appearance},{scale:1.65,showMarker:false,lowerWeapon:true});
    line(ctx,'#e0bf78',1.3,[[100,20],[580,20]]);line(ctx,'#e0bf78',1.3,[[100,90],[580,90]]);
    ctx.textAlign='left';ctx.fillStyle='#f6dfac';ctx.font='800 25px system-ui';ctx.fillText('CRIMSON COMMANDER',109,53);
    ctx.fillStyle='#ccd9db';ctx.font='13px system-ui';ctx.fillText('FIELD COMMAND • RESCUE UNIFORM',110,76);ctx.restore();return true;
  }
  function drawMedDrone(ctx,entity={},options={}){
    const x=Number(entity.x)||0,y=Number(entity.y)||0,now=Number(options.now??Date.now()),storm=options.variant==='storm_medic',rescue=options.variant==='rescue_equipment',scale=Math.max(.2,Math.min(3,Number(options.scale)||1));
    const reduced=globalThis.TigerCombatFeel?.settings()?.reducedFlashes;
    const fold=clamp(options.fold??0,0,1);
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.rotate(Number(options.bank)||0);
    if(options.ground!==false)ellipse(ctx,0,28,22,4,'rgba(5,23,30,.2)');
    const spin=reduced?.3:now/100;
    for(const side of[-1,1])for(const row of[-1,1]){
      const px=side*(22-11*fold),py=row*(10-3*fold),radius=11-5*fold;
      line(ctx,'#294b5b',4,[[side*5,row*3],[px,py]]);
      ellipse(ctx,px,py,radius,4,'rgba(186,220,215,.22)');ellipse(ctx,px,py,7-3*fold,3,'#4c747e');
      line(ctx,'#c4ded7',1.6,[[px-Math.cos(spin)*radius,py-Math.sin(spin)*3],[px+Math.cos(spin)*radius,py+Math.sin(spin)*3]]);
      ellipse(ctx,px,py,2,2,'#183442');
    }
    const shell=ctx.createLinearGradient(-12,-8,12,11);shell.addColorStop(0,rescue?'#99d5c7':storm?'#dceee7':'#e3e8dc');shell.addColorStop(.55,rescue?'#287f80':storm?'#548b9c':'#9aafa9');shell.addColorStop(1,'#284b60');
    ctx.fillStyle=shell;rounded(ctx,-13,-9,26,20,5);ctx.fill();line(ctx,'#c4e6dd',1,[[-10,-7],[9,-7],[11,-3]]);
    ctx.fillStyle=storm?'#9cebd7':'#e7f0df';rounded(ctx,-6,-4,12,10,2);ctx.fill();line(ctx,'#317c73',2,[[0,-2],[0,4]]);line(ctx,'#317c73',2,[[-3,1],[3,1]]);
    if(rescue){line(ctx,'#e2c68a',1.5,[[-12,-6],[-12,9],[12,9],[12,-6]]);for(const side of[-1,1]){line(ctx,'#d9b96d',1.5,[[side*13,0],[side*22,0],[side*22,8]]);ellipse(ctx,side*22,0,2,2,'#e9cc87');}ctx.fillStyle='#e5d6a2';rounded(ctx,-5,-6,10,2,1);ctx.fill();}
    ellipse(ctx,0,12,4,3,'#172f40');ellipse(ctx,0,12,2,1.5,storm?'#8debd6':'#b7dbdd');line(ctx,'#597e88',1.5,[[-9,10],[-11,17],[10,17],[8,10]]);
    ctx.restore();
  }
  function drawFieldTrap(ctx,{x,y},options={}){
    const scale=options.scale??1,deploy=clamp(options.deploy??1,0,1);
    const grip=12+deploy*9,active=options.triggered?'#f3c27c':'#94d8cd';
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    if(options.ground!==false)ellipse(ctx,1,10,24,6,'rgba(3,21,28,.42)');
    const frame=ctx.createLinearGradient(0,-11,0,10);
    frame.addColorStop(0,'#96aba0');frame.addColorStop(.35,'#4d6968');frame.addColorStop(1,'#1b3742');
    ctx.fillStyle=frame;rounded(ctx,-grip,-8,grip*2,16,4);ctx.fill();
    ctx.fillStyle='#183039';rounded(ctx,-grip+4,-5,grip*2-8,10,2);ctx.fill();
    for(const side of [-1,1]){
      line(ctx,'#a5b7ad',2.6,[[side*8,-6],[side*(grip-2),-3],[side*(grip-2),6],[side*8,7]]);
      line(ctx,active,1.2,[[side*6,-5],[side*(grip-5),-3]]);
    }
    for(const row of [-4,0,4])line(ctx,'#607e80',1.2,[[-6,row],[6,row]]);
    ellipse(ctx,0,0,2.5,2.5,active);ctx.restore();
  }
  function drawRescueDevice(ctx,entity={},options={}){
    const x=Number(entity.x)||0,y=Number(entity.y)||0,rescue=options.variant==='rescue_equipment',flare=options.kind==='flare',now=Number(options.now)||0,scale=clamp(options.scale??1,.2,4);
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    ellipse(ctx,2,11,12,3,'rgba(4,18,24,.3)');
    const shell=ctx.createLinearGradient(-8,-13,9,10);shell.addColorStop(0,rescue?'#80bcad':'#b3ba9b');shell.addColorStop(.45,rescue?'#27696f':'#67766c');shell.addColorStop(1,'#253e49');
    ctx.fillStyle=shell;rounded(ctx,-8,-13,16,23,4);ctx.fill();ellipse(ctx,0,8,7.5,2,'#355762');line(ctx,rescue?'#dfbd77':'#d0d7b4',1.5,[[-6,-10],[-6,7],[6,7],[6,-10]]);
    ctx.fillStyle='#233b45';rounded(ctx,-9,-16,18,5,2);ctx.fill();ellipse(ctx,0,-15,8,2,'#5b827e');
    line(ctx,'rgba(214,238,222,.6)',.7,[[-4,-9],[-4,4]]);for(const side of[-1,1])for(const row of[-1,1])ellipse(ctx,side*5.5,row*8.5, .65,.65,'#d2cfad');
    for(let v=0;v<3;v++)line(ctx,'#203b43',.7,[[3,-10+v*1.1],[5,-10+v*1.1]]);
    if(flare){
      ctx.fillStyle=rescue?'#e5c98c':'#b7c8be';rounded(ctx,-6,-17,12,3,1);ctx.fill();
      if(options.active){const reduced=globalThis.TigerCombatFeel?.settings()?.reducedFlashes,phase=reduced?0:Math.sin(now/280);ellipse(ctx,0,-22,4,6+phase*.5,'rgba(245,215,117,.38)');line(ctx,'#f5df91',2,[[0,-18],[0,-26-phase]]);}
      line(ctx,'#f1dea6',1,[[-3,-4],[0,-8],[3,-4],[0,-1],[-3,-4]]);
    }else{
      line(ctx,'#233e48',3,[[2,-16],[7,-19],[10,-13],[9,-5]]);line(ctx,'#becdc3',1.7,[[2,-16],[7,-19],[10,-13],[9,-5]]);ellipse(ctx,-1,-18,3,2,'#c5c4ab');
      line(ctx,'#e8d39c',1.2,[[-4,-5],[4,-5]]);line(ctx,'#e8d39c',1.2,[[-4,-1],[4,-1]]);
    }
    ctx.fillStyle=rescue?'#e7cf93':'#c5d1b9';rounded(ctx,-3.5,3.5,7,2.5,.5);ctx.fill();line(ctx,'#446968',.6,[[-2,4.6],[2,4.6]]);ctx.restore();
  }
  function drawCaptureCageFinish(ctx,options={}){
    if(options.livery!=='rescue_equipment')return false;
    const x=Number(options.x)||0,y=Number(options.y)||0,w=clamp(options.width??76,20,160),h=clamp(options.height??49,20,100);
    ctx.save();ctx.translate(x,y);
    for(const side of[-1,1])for(const row of[-1,1]){const px=side*(w/2-3),py=row*(h/2-3);ctx.fillStyle='#2e7d79';rounded(ctx,px-4,py-4,8,8,1);ctx.fill();line(ctx,'#e2c68a',1.2,[[px-2,py-2],[px+2,py-2],[px+2,py+2]]);ellipse(ctx,px-1,py+1,1,1,'#c6dfd0');}
    ctx.fillStyle='#285c64';rounded(ctx,-18,h/2-5,36,8,1);ctx.fill();ctx.fillStyle='#f1d999';ctx.textAlign='center';ctx.font='bold 5px system-ui';ctx.fillText('RESCUE • LIVE',0,h/2+1);
    ctx.fillStyle='#e4c47a';rounded(ctx,w/2-10,-4,7,10,1);ctx.fill();line(ctx,'#3a625e',1,[[w/2-8,-1],[w/2-6,1],[w/2-4,-2]]);ctx.restore();return true;
  }
  const VEHICLE_SHADOWS=Object.freeze({
    truck:[73,10,34,13],transport:[126,12,34,14],suv:[55,10,33,10],bus:[86,11,36,13],
    boat:[63,5,14,6],helicopter:[58,12,30,12],plane:[84,16,22,22]
  });
  function drawHelicopterPad(ctx,{x,y,r}){
    ctx.save();ctx.strokeStyle='rgba(202,224,215,.68)';ctx.lineWidth=3;
    for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
      ctx.beginPath();ctx.arc(x,y,r-9,a+.18,a+Math.PI/2-.18);ctx.stroke();
    }
    ctx.fillStyle='rgba(221,235,223,.72)';ctx.font='950 35px system-ui';ctx.textAlign='center';ctx.fillText('H',x,y+10);
    ctx.restore();
  }
  function helicopterRotorWash(x,groundY,scale,strength,now,quiet,altitude){
    return {x,y:groundY+31*scale,radius:205+35*strength,strength:strength*(quiet?.42:1),
      phase:quiet?0:now/142,quiet,altitude};
  }
  // Fuselage coordinates are measured above the same plane throughout the landing.
  function helicopterLandingPose(landing,elapsed,{now=0,scale=1,quiet=false,distance=130,height=170}={}){
    const contact=1320,settleEnd=1800;
    const descent=riverEase(0,contact,elapsed);
    const weight=.35*riverEase(contact,contact+110,elapsed);
    const settle=clamp((elapsed-contact)/(settleEnd-contact),0,1);
    const impact=quiet?0:Math.sin(Math.PI*settle)*(1-settle)*.88;
    const x=landing.x+distance*(1-descent),y=landing.y-height*(1-descent);
    const strength=.28*descent+.62*descent**3*(1-riverEase(contact,2530,elapsed));
    return {vehicle:{type:'helicopter',x,y},groundY:landing.y,approaching:elapsed<settleEnd,
      landingGear:weight+impact,rotorWash:helicopterRotorWash(x,landing.y,scale,strength,now,quiet,landing.y-y)};
  }
  function helicopterTakeoffPose(landing,{x,y,spool,now,scale,quiet}){
    const altitude=Math.max(0,landing.y-y);
    const strength=(.28+.58*clamp(spool,0,1))*(1-riverEase(4,150,altitude));
    return {vehicle:{type:'helicopter',x,y},groundY:landing.y,approaching:false,
      landingGear:.35*(1-riverEase(0,22,altitude)),rotorWash:helicopterRotorWash(x,landing.y,scale,strength,now,quiet,altitude)};
  }
  function drawHelicopterWashDust(ctx,wash){
    const frame=activeTerrain(ctx);
    if(!frame||frame.wet||wash.strength<.10)return;
    const compact=frame.heavy||wash.quiet||(ctx.canvas?.clientWidth>0&&ctx.canvas.clientWidth<=480);
    const limit=compact?4:9;
    const dusty=(x,y)=>{
      const terrain=terrainAt(frame,x,y);
      return terrain==='dirt'||terrain==='grass'&&frame.soil.some(p=>
        ((p.x-x)/p.radius)**2+((p.y-y)/(p.radius*.65))**2<.66);
    };
    ctx.save();ctx.lineCap='round';
    let drawn=0;
    for(let i=0;i<34&&drawn<limit;i++){
      const angle=i*2.39996,phase=((wash.phase*.30+seeded(i,61))%1+1)%1;
      const r=24+wash.radius*.64*phase,dx=Math.cos(angle),dy=Math.sin(angle)*.67;
      const x=wash.x+dx*r,y=wash.y+dy*r,trail=10+phase*19;
      const endX=x+dx*trail,endY=y+dy*trail;
      if(!frame.inView(x,y)||!dusty(x,y)||!dusty(endX,endY))continue;
      const strength=wash.strength*Math.sin(Math.PI*phase)*(compact?.7:1);
      ctx.strokeStyle=`rgba(215,187,143,${.33*strength})`;
      ctx.lineWidth=2+phase*3;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+dx*trail*.55,y+dy*trail*.55-3,endX,endY);ctx.stroke();
      drawn++;
    }
    ctx.restore();
  }
  function drawHelicopterWaterWash(ctx,wash){
    const terrain=activeTerrain(ctx);
    if(!terrain||wash.strength<.035)return;
    const radius=wash.radius,spread=radius*.82;
    const river=terrain.waterZones.find(zone=>(zone.kind==='river'||zone.kind==='pond')&&
      waterTerrain.overlaps(zone,{x:wash.x-radius,y:wash.y-spread,w:radius*2,h:spread*2}));
    if(!river)return;
    const compact=terrain.heavy||wash.quiet||(ctx.canvas?.clientWidth>0&&ctx.canvas.clientWidth<=480);
    const skim=1-riverEase(14,65,wash.altitude);
    ctx.save();clipWaterNear(ctx,river,wash.x,wash.y,radius+20);
    const count=compact?3:5;
    for(let i=0;i<count;i++){
      const age=wash.quiet?(i+.7)/count:((wash.phase*.19+i/count)%1+1)%1;
      const size=radius*(.26+.74*age),fade=riverEase(.18,.60,age)*(1-riverEase(.76,1,age));
      ctx.strokeStyle=`rgba(179,234,224,${wash.strength*fade*(compact?.85:.98)})`;
      ctx.lineWidth=compact?2.1:2.7;
      ctx.beginPath();ctx.ellipse(wash.x,wash.y,size,size*.82,0,0,TAU);ctx.stroke();
    }
    if(river.kind==='river'&&!wash.quiet&&skim*wash.strength>.10){
      const bank=waterTerrain.banks(river,wash.x),side=wash.y<bank.center?1:-1;
      const limit=compact?3:7;
      let drawn=0;
      for(let i=0;i<18&&drawn<limit;i++){
        const age=((wash.phase*.29+seeded(i,114))%1+1)%1;
        const x=wash.x+(seeded(i,37)-.5)*radius*1.34;
        const shore=waterTerrain.banks(river,x),edge=side>0?shore.top:shore.bottom;
        const y=edge+side*(7+age*22);
        if(Math.hypot(x-wash.x,(y-wash.y)/.82)>radius*.86||!waterTerrain.contains(river,x,y))continue;
        const alpha=Math.sin(Math.PI*age)*wash.strength*skim*(compact?.28:.42);
        ellipse(ctx,x,y-Math.sin(Math.PI*age)*5,1.6+age*2,1.1,`rgba(217,247,237,${alpha})`,-.28);
        drawn++;
      }
    }
    ctx.restore();
  }
  function drawVehicleShadow(ctx,entity={},options={}){
    if(options.shadow===false)return;
    const kind=vehicleArt.kindOf(entity);
    const [rx,ry,contactY,height]=VEHICLE_SHADOWS[kind]||VEHICLE_SHADOWS.truck;
    const scale=clamp(Number(options.scale)||1,.1,4);
    const x=Number(entity.x)||0,y=Number(entity.y)||0;
    const airborne=kind==='helicopter'||kind==='plane';
    const groundY=airborne&&Number.isFinite(options.groundY)?
      (options.landingGear===undefined?Math.max(y,options.groundY):options.groundY):y;
    const altitude=Math.max(0,groundY-y);
    ctx.save();
    drawContactShadow(ctx,x,groundY+contactY*scale,rx*scale,ry*scale,{
      height:height*scale+altitude,contact:altitude<14,
      alpha:clamp(options.shadowAlpha??1,0,1)*(kind==='boat'?.66:1)
    });
    ctx.restore();
  }
  function drawMovingTruckLights(ctx,entity,frame,scale){
    if(!frame.inView(entity.x,entity.y))return;
    const a=entity.angle||0,reach=194*scale;
    const bounds={x:entity.x-reach-95*scale,y:entity.y-reach-95*scale,w:2*(reach+95*scale),h:2*(reach+95*scale)};
    ctx.save();
    for(const zone of frame.waterZones){
      if(!waterTerrain.overlaps(zone,bounds))continue;
      const outline=waterTerrain.outline(zone,bounds);
      ctx.beginPath();
      ctx.rect(bounds.x,bounds.y,bounds.w,bounds.h);
      ctx.moveTo(...outline[0]);for(const point of outline.slice(1))ctx.lineTo(...point);
      ctx.closePath();ctx.clip('evenodd');
    }
    const intensity=frame.soft?.16:.26;
    for(const side of [-1,1]){
      const origin=truckGroundPoint(entity,67,side*13,scale);
      const tip=truckGroundPoint(entity,261,side*14,scale);
      const light=ctx.createLinearGradient(origin.x,origin.y,tip.x,tip.y);
      light.addColorStop(0,`rgba(255,232,176,${intensity})`);
      light.addColorStop(1,'rgba(236,228,195,0)');
      ctx.fillStyle=light;
      const left=truckGroundPoint(entity,261,side*14-25,scale);
      const right=truckGroundPoint(entity,261,side*14+25,scale);
      traceTerrainPolygon(ctx,[[origin.x,origin.y],[left.x,left.y],[right.x,right.y]]);
      ctx.fill();
      if(frame.rain&&side===1){
        ctx.save();ctx.clip();
        drawStormRain(ctx,bounds,frame.rain,true);
        ctx.restore();
      }
      if(frame.wet)for(let i=0;i<(frame.heavy?2:4);i++){
        const point=truckGroundPoint(entity,102+i*29,side*(13+i*4),scale);
        const surface=truckGroundSurface(frame,point);
        if(surface!=='paved'&&surface!=='puddle')continue;
        ellipse(ctx,point.x,point.y,(15+i*2)*scale,1.6*scale,`rgba(224,242,239,${intensity*(.72-i*.12)})`,a);
      }
    }
    ctx.restore();
  }

  function drawVehicle(ctx,entity={},options={}){
    if(!ctx)return;
    const frame=activeTerrain(ctx);
    const roadLights=(frame?.night||frame?.rain)&&(options.roadPose||options.groundMotion)&&vehicleArt.kindOf(entity)==='truck';
    if(roadLights)drawMovingTruckLights(ctx,entity,frame,clamp(options.scale??1,.1,4));
    if(options.roadPose){
      const quiet=options.reducedMotion||frame?.soft;
      const scale=clamp(options.scale??1,.1,4);
      if(frame)drawTruckTireTrail(ctx,frame,options.roadPose,scale,quiet);
      options={...options,roadMotion:roadContactMotion(frame,options.roadPose,scale,quiet)};
    }
    drawVehicleShadow(ctx,entity,options);
    return vehicleArt.draw(ctx,entity,roadLights?{...options,headlights:true}:options);
  }
  // Drive the presentation along its existing departure lane. Sampling the
  // recent distance keeps the tire trail deterministic when a movie is replayed.
  function roadVehiclePose(start,end,progress,{now=0,duration=3000}={}){
    const dx=end.x-start.x,dy=end.y-start.y,length=Math.hypot(dx,dy);
    const seconds=Math.max(.1,duration/1000),t=clamp(progress,0,1);
    const heading=length>.01?Math.atan2(dy,dx):start.angle||0;
    const facing=start.angle??heading;
    const turn=Math.atan2(Math.sin(heading-facing),Math.cos(heading-facing));
    const sample=fraction=>{
      const u=clamp(fraction,0,1),along=riverEase(0,1,u);
      const angle=facing+turn*riverEase(0,.32,u);
      return {x:start.x+dx*along,y:start.y+dy*along,angle,distance:length*along};
    };
    const marks=[];
    if(t>0&&length>1)for(let lag=560;lag>=0;lag-=112){
      const prior=t-lag/(seconds*1000);
      if(prior>0)marks.push({...sample(prior),t:now-lag});
    }
    return {...sample(t),at:now,speed:length*6*t*(1-t)/seconds,
      steer:turn*Math.sin(Math.PI*clamp(t/.32,0,1)),
      brake:t>.54&&length>1?Math.sin(Math.PI*(t-.54)/.46)*.62:0,marks};
  }
  function roadContactMotion(frame,pose,scale,quiet){
    const pace=clamp(pose.speed/130,0,1),distance=pose.distance||0;
    const axleLift=along=>{
      const surface=truckGroundSurface(frame,truckGroundPoint(pose,along,0,scale));
      const amplitude=surface==='bridge'?.8:surface==='dirt'||surface==='grass'?2.8:.35;
      return Math.sin((distance+along*scale)/(surface==='bridge'?5:14))*amplitude*pace*(quiet?.3:1);
    };
    const front=axleLift(47),rear=axleLift(-47);
    const turn=clamp(pose.steer,-1.3,1.3),brake=clamp(pose.brake,0,1);
    return {lift:(front+rear)/2,pitch:(front-rear)/94-brake*(quiet?.014:.042),
      lean:turn*pace*(quiet?.014:.044),steer:turn*.37,wheelTravel:distance/scale,brake};
  }
  function truckGroundPoint(pose,along,across,scale){
    const dx=Math.cos(pose.angle||0),dy=Math.sin(pose.angle||0);
    return {x:pose.x+(along*dx-across*dy)*scale,y:pose.y+(along*dy+across*dx)*scale};
  }
  function truckGroundSurface(frame,{x,y}){
    if(!frame)return 'paved';
    if(frame.waterZones.some(zone=>waterTerrain.onBridge(zone,x,y)))return 'bridge';
    return terrainAt(frame,x,y);
  }
  function drawTruckTireTrail(ctx,frame,pose,scale,quiet){
    const compact=frame.heavy||(ctx.canvas?.clientWidth>0&&ctx.canvas.clientWidth<=480);
    const marks=pose.marks||[],limit=compact||quiet?4:7;
    for(let i=Math.max(0,marks.length-limit);i<marks.length;i++){
      const mark=marks[i],age=clamp((pose.at-mark.t)/680,0,1);
      const strength=(1-age)**2*(quiet?.38:compact?.62:1);
      for(const side of [-1,1]){
        const wheel=truckGroundPoint(mark,-47,side*23,scale);
        if(!frame.inView(wheel.x,wheel.y))continue;
        const surface=truckGroundSurface(frame,wheel);
        if(surface==='puddle'){
          const puddle=frame.puddles.find(zone=>waterTerrain.contains(zone,wheel.x,wheel.y));
          if(!puddle)continue;
          ctx.save();traceTerrainPolygon(ctx,waterTerrain.outline(puddle));ctx.clip();
          ctx.strokeStyle=`rgba(201,235,234,${.52*strength})`;
          ctx.lineWidth=1.2;ctx.beginPath();ctx.ellipse(wheel.x,wheel.y,3+age*12,2+age*4,mark.angle,0,TAU);ctx.stroke();
          ctx.restore();
        }else if(frame.wet&&surface==='paved'){
          const end=truckGroundPoint(mark,-57-age*17,side*(25+age*5),scale);
          if(truckGroundSurface(frame,end)!=='paved'||underObjective(frame,end.x,end.y,12))continue;
          line(ctx,`rgba(164,208,220,${.30*strength})`,1.35*scale,[[wheel.x,wheel.y],[end.x,end.y-2.5*scale]]);
        }else if(!frame.wet&&(surface==='dirt'||surface==='grass')){
          const dust=truckGroundPoint(mark,-49-age*8,side*(23+age*4),scale);
          if(truckGroundSurface(frame,dust)!==surface)continue;
          ellipse(ctx,dust.x,dust.y,(4+age*9)*scale,(2+age*5)*scale,`rgba(204,176,126,${.25*strength})`);
        }
      }
    }
  }
  function drawCorridorTruck(ctx,pose,options={}){
    const scale=clamp(options.scale??1,.1,4),frame=activeTerrain(ctx);
    const quiet=options.reducedMotion||frame?.soft;
    ctx.save();
    if(frame)drawTruckTireTrail(ctx,frame,pose,scale,quiet);
    ctx.translate(pose.x,pose.y);ctx.rotate(pose.angle||0);
    drawContactShadow(ctx,0,0,67*scale,27*scale,{height:0,alpha:.95});
    ctx.restore();
    return drawVehicle(ctx,{type:'truck',x:pose.x,y:pose.y,angle:pose.angle},{...options,scale,shadow:false,
      groundMotion:roadContactMotion(frame,pose,scale,quiet)});
  }
  function truckExitLane(ctx,point){
    const frame=activeTerrain(ctx);
    if(!frame)return null;
    let best=null,bestDistance=Infinity;
    const dry=(x,y)=>!frame.waterZones.some(zone=>waterTerrain.contains(zone,x,y));
    for(const {ax,ay,dx,dy} of frame.roads){
      const length=Math.hypot(dx,dy);
      if(length<210||Math.abs(dx)<length*.74)continue;
      const margin=70/length;
      const t=clamp(((point.x-ax)*dx+(point.y-ay)*dy)/(length*length),margin,1-margin);
      const x=ax+t*dx,y=ay+t*dy,distance=(x-point.x)**2+(y-point.y)**2;
      if(distance>=bestDistance||!dry(x,y))continue;
      const preferred=Math.cos(point.angle??0)*dx<0?-1:1;
      for(const direction of [preferred,-preferred]){
        const limit=Math.min(500,length*(direction>0?1-t:t)-50);
        let travel=0;
        while(travel+25<=limit&&dry(x+(travel+25)*direction*dx/length,y+(travel+25)*direction*dy/length))travel+=25;
        if(travel<95)continue;
        best={x,y,dx:dx*direction*travel/length,dy:dy*direction*travel/length,angle:direction*dx<0?Math.PI:0};
        bestDistance=distance;
        break;
      }
    }
    if(!best&&point.world&&dry(point.x,point.y)){
      // A road pickup may end on a dirt shoulder outside the visible road tile.
      for(const direction of [1,-1]){
        const limit=Math.min(360,direction>0?point.world.width-point.x-60:point.x-60);
        let travel=0;
        while(travel+20<=limit&&dry(point.x+(travel+20)*direction,point.y))travel+=20;
        if(travel>=100)return {x:point.x,y:point.y,dx:direction*travel,dy:0,angle:direction<0?Math.PI:0};
      }
    }
    return best;
  }
  function boardingPatients(poses){
    return poses.filter(({row,p})=>!row.soldier&&p>0&&p<1&&row.person.alive!==false&&!row.person.dead&&
      (row.person.evac||row.person.secured)&&(row.person.injured||row.person.aiState==='injured'));
  }
  function steadyBoardingPassenger(crew,patients){
    let closest=null,gap=23;
    for(const patient of patients){
      const distance=Math.hypot(patient.x-crew.x,patient.y-crew.y);
      if(distance<gap){closest=patient;gap=distance;}
    }
    if(!closest)return;
    const dx=closest.x-crew.x;
    const child=closest.row.person.child||closest.row.person.look==='child';
    const dy=closest.y-27*closest.scale*(child?.76:1)-(crew.y-27*crew.scale);
    const weight=clamp((23-gap)/10,0,1)*(1-(closest.seatBlend||0));
    crew.face=closest.x<crew.x?Math.PI:0;
    crew.escort={dx,dy,weight,phase:closest.phase,pace:closest.blend};
    closest.escort={...crew.escort,dx:-dx,dy:-dy};
  }
  function truckBoardingPoses(layout,ramp,passengers){
    const {hingeX,hingeY,tipX,tipY}=ramp;
    const mix=(from,to,t)=>from+(to-from)*t;
    const easing=t=>t*t*(3-2*t);
    // Feet follow the same ramp endpoints used to draw the truck.
    const rampFoot=x=>mix(hingeY,tipY,clamp((hingeX+4-x)/Math.max(1,hingeX-tipX),0,1));
    const cabinEdge=hingeX+4;
    const poses=passengers.map((row,index)=>{
      const p=clamp(row.progress,0,1),slot=row.slot??index;
      const queueX=layout.queueX-(slot%3)*14,queueY=tipY+2+Math.floor(slot/3)*8;
      const approach=clamp(p/.34,0,1),climb=clamp((p-.34)/.46,0,1);
      const intoSeat=clamp((p-.80)/.20,0,1),seatBlend=easing(clamp((p-.84)/.16,0,1));
      const x=p<.34?mix(queueX,tipX+4,approach):
        p<.80?mix(tipX+4,cabinEdge,climb):mix(cabinEdge,hingeX+8+(slot%4)*5,intoSeat);
      const y=p<.34?mix(queueY,tipY,approach):
        p<.80?rampFoot(x):mix(hingeY,hingeY-1-Math.floor(slot/4)*3,intoSeat);
      const scale=mix(.70,.42,easing(clamp((p-.37)/.48,0,1)));
      return {row,p,x,y,scale,blend:p>0?.80*(1-seatBlend):0,phase:(x-queueX)*.19,seatBlend,face:0};
    });
    const home=hingeX+25;
    let mass=0,weightedX=0,weightedPhase=0;
    const patients=boardingPatients(poses);
    for(const patient of patients){
      const weight=easing(clamp(patient.p/.25,0,1))*easing(clamp((1-patient.p)/.16,0,1));
      weightedX+=Math.min(home,patient.x+12)*weight;
      weightedPhase+=patient.phase*weight;
      mass+=weight;
    }
    const x=mass?mix(home,weightedX/mass,Math.min(1,mass)):home;
    const crew={
      row:{person:{look:'evac_crew',shirt:'#4a6156',pants:'#283e40',skin:'#b6815d',hair:2}},
      x,y:rampFoot(x),scale:mix(.42,.66,clamp((cabinEdge-x)/21,0,1)),
      blend:clamp((home-x)/14,0,.8),phase:mass?weightedPhase/mass:0,face:Math.PI
    };
    steadyBoardingPassenger(crew,patients);
    return [crew,...poses];
  }
  function helicopterBoardingPoses(layout,passengers,open){
    const {stepX,stepY,landingX,landingY,floor}=layout,doorX=stepX+3;
    const mix=(from,to,t)=>from+(to-from)*t;
    const ease=t=>t*t*(3-2*t);
    const approachEnd=.40,stepEnd=.66,cabinStart=.84;
    function footPoint(p,slot){
      if(p<approachEnd){
        const t=p/approachEnd;
        return {x:mix(layout.queueX-slot%3*13,landingX,t),y:mix(layout.queueY+Math.floor(slot/3)*7,landingY,t)};
      }
      if(p<stepEnd){
        const t=(p-approachEnd)/(stepEnd-approachEnd);
        return {x:mix(landingX,stepX,t),y:mix(landingY,stepY,ease(t))};
      }
      if(p<cabinStart){
        const t=(p-stepEnd)/(cabinStart-stepEnd);
        return {x:mix(stepX,doorX,t),y:mix(stepY,floor,ease(t))};
      }
      const t=(p-cabinStart)/(1-cabinStart);
      return {x:mix(doorX,layout.x+6+slot%4*7,t),y:mix(floor,floor-1-Math.floor(slot/4)*3,t)};
    }
    const poses=passengers.map((row,index)=>{
      const progress=clamp(row.progress,0,1),slot=row.slot??index;
      const p=open<.90&&progress<1?Math.min(progress,approachEnd):progress;
      const seatBlend=ease(clamp((p-cabinStart)/(1-cabinStart),0,1));
      return {row,p,slot,...footPoint(p,slot),scale:mix(.70,.39,ease(clamp((p-.43)/.43,0,1))),
        blend:p>0?.84*(1-seatBlend):0,phase:p*15,seatBlend,face:0};
    });
    const patients=open>=.90?boardingPatients(poses):[];
    let total=0,xSum=0,ySum=0,phaseSum=0;
    for(const patient of patients){
      const lead=footPoint(Math.min(cabinStart,patient.p+.16),patient.slot);
      const weight=ease(clamp(patient.p/.32,0,1))*ease(clamp((1-patient.p)/.21,0,1));
      xSum+=(lead.x+6)*weight;
      ySum+=lead.y*weight;
      phaseSum+=patient.phase*weight;
      total+=weight;
    }
    const progress=Math.min(1,total);
    const homeX=layout.x+31,homeY=floor-.5;
    const x=total?mix(homeX,xSum/total,progress):homeX;
    const y=total?mix(homeY,ySum/total,progress):homeY;
    const crew={row:{person:{look:'flight_crew',shirt:'#435a5b',pants:'#253e4c',skin:'#c18d67',hair:2}},
      x,y,scale:mix(.41,.63,clamp((y-floor)/(stepY-floor),0,1)),
      blend:progress*.81,phase:total?phaseSum/total:0,face:Math.PI};
    steadyBoardingPassenger(crew,patients);
    return [crew,...poses];
  }
  function drawBoardingTransport(ctx,vehicle,options={}){
    const layout=vehicleArt.boardingLayout(vehicle.type);
    if(!layout)return drawVehicle(ctx,vehicle,options);
    const now=Number(options.now??Date.now()),size=clamp(options.scale??1,.25,3);
    const heading=Math.cos(Number(vehicle.angle)||0)<0?-1:1;
    const open=options.moving||options.approaching?0:clamp(options.open,0,1);
    const passengers=(options.passengers||[]).slice(0,options.riverWash?12:10);
    const drawPassenger=(canvas,row,footX,footY,scale,{face=0,blend=0,phase=0,seatBlend=0,escort=null,relief=0}={})=>{
      const p=row.person,child=!row.soldier&&(p.child||p.look==='child');
      const y=footY-(row.soldier?31:27)*scale*(child?.76:1);
      if(row.soldier)drawSoldier(canvas,{...p,x:footX,y,face},{now,scale,blend,phase,showMarker:false,noGround:true,lowerWeapon:true,uniformPalette:row.uniformPalette});
      else drawCivilian(canvas,{...p,x:footX,y,face,secured:false,following:blend>0},{now,scale,face,blend,phase,seatBlend,noGround:true,escort,relief});
    };
    const truck=vehicleArt.kindOf(vehicle)==='truck';
    const ramp=truck?vehicleArt.truckRamp(open):null;
    const poses=open>.04?(truck?truckBoardingPoses(layout,ramp,passengers):helicopterBoardingPoses(layout,passengers,open)):[];
    const inCabin=pose=>truck?pose.x>=ramp.hingeX+4:pose.y<=layout.floor;
    const paintCabin=c=>{
      for(const pose of poses)if(inCabin(pose)){
        drawPassenger(c,pose.row,pose.x,pose.y,pose.scale,{...pose,relief:(pose.seatBlend||0)*.65});
      }
    };
    // The body settles over the struts while the skids keep their ground height.
    const bodyY=vehicle.y+(truck?0:clamp(options.landingGear,0,1)*6.5*size);
    if(options.rotorWash){
      drawHelicopterWashDust(ctx,options.rotorWash);
      if(options.riverWash)drawHelicopterWaterWash(ctx,options.rotorWash);
    }
    drawVehicle(ctx,{...vehicle,y:bodyY},{...options,scale:size,boarding:{open,paintCabin}});
    for(const pose of poses)if(!inCabin(pose)){
      const escort=pose.escort&&{...pose.escort,dx:pose.escort.dx*size*heading,dy:pose.escort.dy*size};
      drawPassenger(ctx,pose.row,vehicle.x+pose.x*size*heading,bodyY+pose.y*size,pose.scale*size,
        {...pose,face:heading<0?Math.PI-pose.face:pose.face,escort});
    }
  }
  // Visual timing only. The pickup coordinates and completion rules stay in the mission.
  function rescueBoatDeparturePose(boat,river,progress){
    const t=clamp(progress,0,1),ramp=.32,u=clamp(t/ramp,0,1);
    const speed=u*u*(3-2*u);
    const distance=(t<ramp?ramp*u**3*(1-u/2):t-ramp/2)/(1-ramp/2);
    if(river.kind==='pond'){
      const angle=Number(boat.angle)||0;
      if(t===0)return {...boat,angle,speed:0,turn:0,travel:0};
      const dx=Math.cos(angle),dy=Math.sin(angle);
      let reach=0;
      while(reach<480&&waterTerrain.depth(river,boat.x+dx*(reach+10),boat.y+dy*(reach+10))>.12)reach+=10;
      const travel=reach*distance;
      return {x:boat.x+dx*travel,y:boat.y+dy*travel,angle,speed:speed*Math.min(1,reach/140),turn:0,travel};
    }
    const east=river.x+river.rx-88-boat.x,west=boat.x-(river.x-river.rx+88);
    const leg=east>=560||east>=west?Math.min(560,east):-Math.min(560,west);
    const endX=Number.isFinite(boat.endX)?boat.endX:boat.x+leg;
    const travel=Math.abs(endX-boat.x)*distance,dir=endX<boat.x?-1:1;
    const x=boat.x+travel*dir;
    const center=at=>waterTerrain.banks(river,at).center;
    const offset=boat.y-center(boat.x);
    const course=at=>center(at)+offset*(1-riverEase(0,205,(at-boat.x)*dir));
    const heading=at=>Math.atan2(course(at+24)-course(at-24),48);
    const angle=heading(x)+(dir<0?Math.PI:0);
    const turn=(heading(x+58)-heading(x-58))*dir;
    return {x,y:course(x),angle,speed,turn,travel};
  }
  function rescueFerryPose({boatFrom,boatTo},progress){
    const t=clamp(progress,0,1),ramp=.21,elapsed=Math.min(t,1-t);
    const u=clamp(elapsed/ramp,0,1),speed=u*u*(3-2*u);
    const half=(elapsed<ramp?ramp*u**3*(1-u/2):elapsed-ramp/2)/(1-ramp);
    const distance=t<=.5?half:1-half,dx=boatTo.x-boatFrom.x,dy=boatTo.y-boatFrom.y;
    return {x:boatFrom.x+distance*dx,y:boatFrom.y+distance*dy,angle:Math.atan2(dy,dx),
      speed,travel:Math.hypot(dx,dy)*distance};
  }
  function drawRescueBoatWake(ctx,boat,river,{scale,angle,pitch,length,heading,now,speed,quiet,light}){
    ctx.save();
    clipWaterNear(ctx,river,boat.x,boat.y,300*scale);
    // Follow the hull's waterline, then send foam behind the stern along the travel direction.
    ctx.translate(boat.x,boat.y);
    ctx.save();ctx.rotate(pitch);ctx.scale(scale*length*heading,scale);
    ctx.lineCap='round';
    ctx.strokeStyle='rgba(174,228,218,.31)';ctx.lineWidth=1.45;
    ctx.beginPath();ctx.moveTo(-72,15);ctx.quadraticCurveTo(-13,22,38,16);ctx.quadraticCurveTo(57,13,70,3);ctx.stroke();
    if(speed>.02){
      ctx.strokeStyle=`rgba(221,249,237,${.52*speed})`;ctx.lineWidth=1.65;
      ctx.beginPath();ctx.moveTo(68,4);ctx.quadraticCurveTo(67,17,43,21);ctx.stroke();
    }else if(!quiet&&speed===0){
      const tide=.5+.5*Math.sin(now/600);
      ctx.strokeStyle='rgba(192,231,221,.18)';ctx.lineWidth=1.1;ctx.beginPath();
      ctx.moveTo(-73-tide*6,24);ctx.quadraticCurveTo(-32,30+tide*3,3,26);ctx.stroke();
    }
    ctx.restore();
    const reach=Math.min(Math.max(0,(boat.travel||0)/scale),28+152*speed);
    if(reach>2&&speed>.02){
      const aft=-66*length*heading,waterline=12;
      ctx.translate((aft*Math.cos(pitch)-waterline*Math.sin(pitch))*scale,(aft*Math.sin(pitch)+waterline*Math.cos(pitch))*scale);
      ctx.rotate(angle);ctx.scale(scale,scale);ctx.lineCap='round';
      const halfWidth=8+27*speed;
      const propWash=ctx.createLinearGradient(0,0,-reach,0);
      propWash.addColorStop(0,`rgba(154,220,216,${.16*speed})`);
      propWash.addColorStop(.60,`rgba(154,220,216,${.09*speed})`);
      propWash.addColorStop(1,'rgba(154,220,216,0)');
      ctx.fillStyle=propWash;
      ctx.beginPath();ctx.moveTo(0,-4);
      ctx.quadraticCurveTo(-reach*.55,-7,-reach,-halfWidth);
      ctx.quadraticCurveTo(-reach*.94,0,-reach,halfWidth);
      ctx.quadraticCurveTo(-reach*.55,7,0,4);
      ctx.closePath();ctx.fill();
      ctx.strokeStyle=`rgba(210,246,233,${.46*speed})`;ctx.lineWidth=1.65;
      ctx.beginPath();
      for(const side of [-1,1]){
        ctx.moveTo(3,side*3);
        ctx.quadraticCurveTo(-reach*.40,side*halfWidth*.28,
          -reach*.84,side*halfWidth*.86);
      }
      ctx.stroke();
      const count=light||quiet?3:6;
      for(let i=0;i<count;i++){
        const phase=quiet?(i+.65)/count:((boat.travel/scale/83+i/count)%1+1)%1;
        const span=reach*phase,width=4+halfWidth*phase;
        const alpha=Math.sin(phase*Math.PI)*speed*(light?.41:.53);
        ctx.strokeStyle=`rgba(209,246,234,${alpha})`;ctx.lineWidth=1.3;
        ctx.beginPath();
        for(const side of [-1,1]){
          ctx.moveTo(-span*.76,width*.42*side);
          ctx.quadraticCurveTo(-span*.88,width*.60*side,-span,width*side);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawRescueBoatScene(ctx,boat,options={}){
    const now=Number(options.now??Date.now()),scale=clamp(options.scale??1,.25,3.5);
    const people=(options.passengers||[]).slice(0,8);
    const calm=!!options.reducedMotion||!!globalThis.TigerCombatFeel?.settings()?.reducedFlashes;
    const river=options.river,frame=activeTerrain(ctx);
    const actorNow=river&&calm?0:now;
    const light=!!frame?.heavy||!!globalThis.TigerSmoothPlay?.policy().battery||
      (ctx.canvas?.clientWidth>0&&ctx.canvas.clientWidth<=480);
    const speed=river?clamp(boat.speed,0,1):0,turn=clamp(boat.turn,-.18,.18);
    const stepping=people.reduce((weight,row)=>weight+Math.max(0,1-Math.abs(clamp(row.progress,0,1)-.72)*9),0);
    const load=Math.min(2.2,stepping*1.3);
    const phase=now/445+(Number(boat.travel)||0)/85;
    const chop=(.68+speed*2.3+(frame?.wet ? .62 : 0))*(light?.72:1);
    const bob=calm?0:river?Math.sin(phase)*chop+Math.sin(phase*.67+2)*chop*.48+load:
      Math.sin(now/520)*(options.moving?1.4:.62)+load;
    const angle=Number(boat.angle)||0,heading=Math.cos(angle)<0?-1:1;
    const bank=river&&!calm?turn*speed*1.45:0;
    const shear=bank*.58*heading,freeboard=1+bank*.26;
    const basePitch=clamp(Math.atan2(Math.sin(angle)*heading,Math.abs(Math.cos(angle))),-.36,.36);
    const pitch=basePitch-(river&&!calm?heading*(speed*.04+Math.sin(phase+.9)*chop*.012):0);
    const length=river?1-Math.abs(Math.sin(angle))*.37:1;
    const sin=Math.sin(pitch),cos=Math.cos(pitch);
    const point=(x,y)=>{
      const u=x*length*heading+y*shear,v=y*freeboard;
      return {x:boat.x+(u*cos-v*sin)*scale,y:boat.y+(u*sin+v*cos+bob)*scale};
    };
    if(river){
      drawRescueBoatWake(ctx,boat,river,{scale,angle,pitch:basePitch,length,heading,now,speed,quiet:calm,light});
      if(waterTerrain.onBridge(river,boat.x,boat.y))return false;
    }
    const ramp=point(-55,-9);
    const dock=options.dock;
    const hasDock=Number.isFinite(dock?.x)&&Number.isFinite(dock?.y)&&!options.moving;
    let direction={x:0,y:0},across={x:0,y:0};
    if(hasDock){
      const dx=ramp.x-dock.x,dy=ramp.y-dock.y;
      const length=Math.hypot(dx,dy);
      direction={x:dx/Math.max(1,length),y:dy/Math.max(1,length)};
      const side=dy>0?-1:1;
      across={x:-direction.y*side,y:direction.x*side};
      const halfWidth=Math.max(9,15*scale),width=halfWidth*2;
      ctx.save();ctx.translate(dock.x,dock.y);ctx.rotate(Math.atan2(dy,dx));
      ctx.fillStyle='#504337';rounded(ctx,-4,-halfWidth,length+4,width,2);ctx.fill();
      ctx.fillStyle='#a88e6b';ctx.fillRect(0,1-halfWidth,length,width-2);
      for(let i=6;i<length;i+=8)line(ctx,'#665644',1,[[i,1-halfWidth],[i,halfWidth-1]]);
      line(ctx,'#e2cd9c',1.15,[[0,1-halfWidth],[length,1-halfWidth]]);
      ctx.restore();
    }
    ctx.save();ctx.translate(boat.x,boat.y+bob*scale);ctx.rotate(pitch);
    if(river)ctx.transform(length,0,shear,freeboard,0,0);
    drawVehicle(ctx,{type:'boat',x:0,y:0,angle},{...options,scale,now:actorNow,
      ...(river?{wake:false,shadow:false,reducedMotion:calm}:{})});
    ctx.restore();
    const boarding=people.map((row,order)=>{
      const index=row.slot??order;
      const progress=clamp(row.progress,0,1);
      const seat=point(-52+index%4*7,-12-Math.floor(index/4)*7);
      let feet=seat,face=angle,walk=0,phase=0;
      if(hasDock&&progress<1){
        const queue={x:dock.x+(index%4-1.5)*7*scale,y:dock.y-Math.sign(ramp.y-dock.y||1)*(8+Math.floor(index/4)*10)*scale};
        const bank=progress<.68,from=bank?queue:ramp,to=bank?ramp:seat;
        const t=bank?progress/.68:(progress-.68)/.32,travel=Math.hypot(to.x-from.x,to.y-from.y)*t;
        feet={x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t};
        face=Math.atan2(to.y-from.y,to.x-from.x);walk=progress>0?.84:0;
        phase=((bank?0:Math.hypot(ramp.x-queue.x,ramp.y-queue.y))+travel)/Math.max(4,scale*4);
        if(!calm&&!bank)feet.y-=Math.sin(t*Math.PI)*5*scale;
      }
      const seatBlend=clamp((progress-.82)/.18,0,1);
      const figureScale=scale*(.46-.11*seatBlend);
      const child=row.person.child===true||row.person.look==='child';
      return {person:row.person,progress,feet,face,phase,walk,seatBlend,figureScale,child,
        x:feet.x,y:feet.y-27*figureScale*(child?.76:1)};
    });
    if(options.deckhand){
      const home=point(-24,-6),crewScale=scale*.50;
      let x=home.x,footY=home.y,face=angle,phase=0,pace=0,crewEscort=null;
      if(hasDock&&!options.boardingPaused){
        let mass=0,tx=0,ty=0;
        const active=[];
        for(const rider of boarding){
          const p=rider.progress;
          if(!(p>0&&p<1&&(rider.person.evac||rider.person.secured))||
            !(rider.person.injured||rider.person.aiState==='injured'))continue;
          const reach=clamp(p/.29,0,1)*clamp((1-p)/.24,0,1);
          const weight=reach*reach*(3-2*reach);
          tx+=(rider.feet.x+(across.x*12+direction.x*7)*scale)*weight;
          ty+=(rider.feet.y+(across.y*12+direction.y*7)*scale)*weight;
          mass+=weight;
          active.push({rider,weight});
        }
        if(mass>0){
          const travel=Math.min(1,mass);
          x+=(tx/mass-x)*travel;footY+=(ty/mass-footY)*travel;
          let nearest=null,best=22*scale;
          for(const {rider,weight} of active){
            const gap=Math.hypot(rider.feet.x-x,rider.feet.y-footY);
            if(gap<best){nearest={rider,weight};best=gap;}
          }
          if(nearest){
            const {rider,weight}=nearest;
            const dx=rider.x-x,dy=rider.y-(footY-27*crewScale);
            phase=rider.phase;pace=rider.walk*travel;face=rider.face;
            const grip=weight*clamp((22-best/scale)/10,0,1);
            crewEscort={dx,dy,weight:grip,phase,pace};
            rider.escort={...crewEscort,dx:-dx,dy:-dy};
          }else{
            face=Math.atan2(footY-home.y,x-home.x);phase=now/160;pace=travel*.66;
          }
        }
      }
      drawCivilian(ctx,{look:'rescue_crew',shirt:'#436272',pants:'#253d4a',skin:'#ae7a54',hair:2,x,y:footY-27*crewScale},
        {now:actorNow,face,phase,blend:pace,escort:crewEscort,scale:crewScale,noGround:true});
    }
    for(const rider of boarding){
      const {person,progress,x,y,face,phase,walk,figureScale,seatBlend,escort}=rider;
      drawCivilian(ctx,{...person,x,y,secured:false,following:progress<1},
        {now:actorNow,face,phase,blend:walk*(1-seatBlend),noGround:true,scale:figureScale,seatBlend,escort,
          wetPose:passengerWetPose(ctx,person,'civilian')});
    }
    for(const [index,{person,uniformPalette}] of (options.crew||[]).slice(0,2).entries()){
      const feet=point(41+index*11,-12-index*4),figureScale=scale*.38;
      drawSoldier(ctx,{...person,x:feet.x,y:feet.y-31*figureScale,face:angle},
        {now:actorNow,scale:figureScale,uniformPalette,lowerWeapon:true,showMarker:false,noGround:true,
          wetPose:passengerWetPose(ctx,person,'soldier')});
    }
  }
  function drawCaptureCage(ctx,x,y,scale=1,options={}){
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    ellipse(ctx,3,25,41,8,'rgba(3,16,22,.3)');
    ctx.fillStyle='#334f55';rounded(ctx,-37,16,76,9,2);ctx.fill();
    if(!options.empty)drawTiger(ctx,{...options.tiger,x:0,y:3,face:0,hp:1,hpMax:100,captured:true,id:options.tiger?.id||'transport-cage'},{now:options.now,scale:.53,phase:0,showState:false});
    ctx.strokeStyle='#bad0c8';ctx.lineWidth=2;ctx.strokeRect(-38,-27,76,49);
    for(let x=-30;x<38;x+=10)line(ctx,'#91b0b0',2,[[x,-25],[x,21]]);
    line(ctx,'#d1ddd1',2,[[-38,-8],[38,-8]]);line(ctx,'#728e90',3,[[-38,-28],[38,-28]]);
    ctx.fillStyle='#e3cf92';rounded(ctx,28,-5,7,9,1);ctx.fill();
    ctx.fillStyle='#dfebdb';rounded(ctx,-22,-34,44,9,1);ctx.fill();ctx.fillStyle='#285448';ctx.font='bold 6px system-ui';ctx.textAlign='center';ctx.fillText(options.empty?'GATE OPEN':'LIVE • SECURED',0,-27);
    if(options.openGate){line(ctx,'#d1ddd1',2,[[38,-27],[57,-20],[57,28],[38,22]]);}
    drawCaptureCageFinish(ctx,{width:76,height:49,livery:options.livery});
    ctx.restore();
  }
  function drawBattlefieldFinish(ctx,view={},options={}){
    const x=Number(view.x)||0,y=Number(view.y)||0,w=Math.max(1,Number(view.w)||1),h=Math.max(1,Number(view.h)||1),now=Number(options.now)||0;
    ctx.save();
    if(options.light!==false)drawMapLighting(ctx,{x,y,w,h},options);
    for(let i=0;i<26;i++){const px=x+((i*311+73)%Math.ceil(w)),py=y+((i*179+41)%Math.ceil(h));ctx.strokeStyle=i%3?"rgba(220,252,231,.13)":"rgba(253,224,71,.10)";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(px,py+5);ctx.quadraticCurveTo(px+Math.sin(now/800+i)*3,py,px+2,py-8);ctx.stroke();}
    ctx.restore();
  }

  return Object.freeze({VERSION,impactSurface,drawImpactTrail,beginTerrainReactions,endTerrainReactions,drawRiverCrossingGround,drawCanopyForeground,drawFieldCanopy,nearFieldCanopy,drawMountainForeground,drawFieldFooting,nearFieldFooting,reserveCanopyLabel,drawTrailGate,drawFieldCrate,fieldInteractionPose,contactStep,drawGroundShadow,drawMountainRock,drawRescueDevice,drawFieldTrap,drawCaptureCageFinish,drawCommanderBanner,drawWildlifeRifle,drawMedDrone,drawSoldierPortrait,drawVehicle,drawVehicleShadow,drawHelicopterPad,helicopterLandingPose,helicopterTakeoffPose,drawCorridorTruck,roadVehiclePose,truckExitLane,drawBoardingTransport,rescueBoatDeparturePose,rescueFerryPose,drawRescueBoatScene,drawCaptureCage,sceneryOpacity,routeBlockers,drawCollisionBoundary,drawObjectiveBeacon,storyFamilyForLevel,drawGroundTexture,drawTerrainPath,drawMapTree,drawMapHouse,drawMapWaterSurface,drawMapWater,drawWaterBridges,drawRainPuddles,drawMapLighting,stormWeather,fieldWeather,drawWeatherLighting,drawShelterGlow,drawStormRain,drawNightRescueGround,nightRoadsideTruck,drawRoadsideLights,territorySites,drawTerritoryClues,drawStoryMapFoundation,drawSoldier,drawCivilian,drawShelterArrival,drawMissionShelter,noteTigerSteering,sampleTigerTurn,trackTigerTurn,tigerVisualState,drawTiger,drawBattlefieldFinish});
});
