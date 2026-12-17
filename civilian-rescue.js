(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./water-terrain'):root.TigerWaterTerrain);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerCivilianRescue=api;})(typeof globalThis!=='undefined'?globalThis:this,function(water){
  'use strict';
  const ARRIVAL_MS=2000,TAU=Math.PI*2;
  const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  const point=p=>({x:p.x,y:p.y});
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const unit=n=>Math.max(0,Math.min(1,Number(n)||0));
  const ease=n=>{const t=unit(n);return t*t*(3-2*t);};
  const personSeed=id=>Array.from(String(id??'')).reduce((hash,ch)=>(Math.imul(hash,31)+ch.charCodeAt(0))>>>0,0);
  function start(civilian,leader,now=Date.now()){
    return {...point(civilian),path:[point(leader)],updatedAt:now};
  }
  // Follow the leader's verified route, not an offset that cuts across corners.
  function advance(raw,leader,now=Date.now(),{injured=false,paused=false,gap=36}={}){
    const state={...raw,path:(raw?.path||[]).filter(valid).map(point).slice(0,256)};
    if(!valid(state)||!valid(leader))return state;
    const tail=state.path[state.path.length-1]||state;
    if(distance(tail,leader)>6)state.path.push(point(leader));
    let budget=paused?0:Math.min(1000,Math.max(0,now-Number(state.updatedAt||now)))*(injured?.36:.50);
    const length=()=>{let last=state,total=0;for(const p of state.path){total+=distance(last,p);last=p;}return total;};
    budget=Math.min(budget,Math.max(0,length()-gap));
    while(budget>0&&state.path.length){
      const target=state.path[0],d=distance(state,target);
      if(d<=budget){state.x=target.x;state.y=target.y;budget-=d;state.path.shift();}
      else{state.x+=(target.x-state.x)*budget/d;state.y+=(target.y-state.y)*budget/d;budget=0;}
    }
    state.updatedAt=now;
    return state;
  }
  function arrival(from,door,at=Date.now()){
    return {from:point(from),door:point(door),at};
  }
  function arrivalFrame(event,now=Date.now()){
    if(!event||!valid(event.from)||!valid(event.door))return null;
    const progress=Math.max(0,Math.min(1,(now-event.at)/ARRIVAL_MS));
    return {x:event.from.x+(event.door.x-event.from.x)*progress,y:event.from.y+(event.door.y-event.from.y)*progress,alpha:Math.min(1,(1-progress)*4),done:progress>=1,progress};
  }
  function injured(c){
    return !!(c.injured||c.aiState==='injured'||(Number.isFinite(c.hp)&&c.hp<Number(c.hpMax||100)*.5));
  }
  function assistPose(c,leader,now){
    if(!valid(c)||!valid(leader)||leader.downed||!c.following||c.evac||c.secured||c.alive===false||!injured(c))return null;
    const at=Number(c.rescueAssistAt??c._startedFollowingAt),age=now-at,range=distance(c,leader);
    if(!(at>0&&age>=0&&age<1150&&range<92))return null;
    const proximity=unit((92-range)/52);
    const reach=ease(age/200)*(1-ease((age-720)/430))*proximity;
    return {reach, rise:ease((age-260)/700), dx:c.x-leader.x,dy:c.y-leader.y};
  }
  function nearestAssist(civilians,leader,now,owns){
    let closest=null,best=92;
    for(const c of civilians||[]){
      if(!owns(c))continue;
      const pose=assistPose(c,leader,now);
      const range=pose&&Math.hypot(pose.dx,pose.dy);
      if(pose&&range<best){closest=pose;best=range;}
    }
    return closest;
  }
  function supportPair(civilians,leader,now,{owns,release=false,canReach,pace=0,phase=0}={}){
    if(release||!valid(leader)||leader.downed||leader.online===false)return null;
    let pair=null,best=68;
    for(const c of civilians||[]){
      if(!valid(c)||!c.following||c.evac||c.secured||c.alive===false||c.dead||!owns?.(c)||!injured(c))continue;
      if(c.fleeUntil>now||c.panic)continue;
      const dx=c.x-leader.x,dy=c.y-leader.y,range=Math.hypot(dx,dy);
      const weight=ease((68-range)/14)*ease((Math.abs(dx)-16)/12)*ease((44-Math.abs(dy))/24);
      if(range>=best||weight<.04||assistPose(c,leader,now)||(canReach&&!canReach(c,leader)))continue;
      const stride={weight,pace:unit(pace),phase};
      pair={id:c.id,soldier:{...stride,dx,dy},civilian:{...stride,dx:-dx,dy:-dy}};
      best=range;
    }
    return pair;
  }
  // A confirmed house arrival has its own visual hold. Transport boarding
  // continues to use the original two-second arrival window.
  function shelterFrame(event,c,now=Date.now()){
    if(!event||!valid(event.from)||!valid(event.door)||!Number.isFinite(event.at)||!c||
      !(c.evac||c.secured)||c.dead||c.alive===false)return null;
    const age=Math.max(0,now-event.at);
    const slot=personSeed(c.id)%6;
    const x=event.door.x+(slot%3-1)*31,y=event.door.y+Math.floor(slot/3)*17;
    const t=unit(age/1500),progress=t+t*t-t*t*t,relief=ease((age-1450)/540),hurt=injured(c);
    const walk=Math.min(1,distance(event.from,{x,y})/36)*(1-ease((t-.75)/.25));
    return {shelter:true,x:event.from.x+(x-event.from.x)*progress,y:event.from.y+(y-event.from.y)*progress,
      blend:walk,phase:progress*distance(event.from,{x,y})*.105,
      alpha:1-ease((age-2650)/360),done:age>=3010,relief,now,
      face:t<.95?Math.atan2(y-event.from.y,x-event.from.x):slot%3===2?Math.PI:0,
      injured:hurt,seatBlend:hurt?relief:0};
  }
  const SHELTER_WIDTH=192,SHELTER_DEPTH=118,SHELTER_OPENING=60;
  function shelterAt(anchor,label=anchor?.label||'Rescue Shelter'){
    if(!valid(anchor))return null;
    return {...point(anchor),r:105,label,w:SHELTER_WIDTH,h:SHELTER_DEPTH,opening:SHELTER_OPENING};
  }
  function shelterGround(site){
    return {x:site.x-site.w/2-18,y:site.y-site.h-18,w:site.w+36,h:site.h+122};
  }
  function placeShelter(world,anchor,{waterZones=[],keepouts=[],structures=[],isClear}={}){
    if(!valid(anchor)||!world)return null;
    const {width,height}=world;
    const offsets=[[0,0]];
    // Search nearest the existing drop-off first, then widen for rivers and flood maps.
    for(const range of [150,265,390,550,760,1040,1400]){
      for(const [dx,dy] of [[0,-1],[-1,0],[1,0],[0,1],[-.71,-.71],[.71,-.71],[-.71,.71],[.71,.71]]){
        offsets.push([dx*range,dy*range]);
      }
    }
    for(const [dx,dy] of offsets){
      const x=Math.round(Math.max(140,Math.min(width-140,anchor.x+dx)));
      const y=Math.round(Math.max(200,Math.min(height-120,anchor.y+dy)));
      const site=shelterAt({x,y},anchor.label),ground=shelterGround(site);
      if(waterZones.some(zone=>water?.overlaps(zone,ground,14)))continue;
      if(keepouts.some(p=>valid(p)&&Math.hypot(
        Math.max(ground.x-p.x,0,p.x-ground.x-ground.w),Math.max(ground.y-p.y,0,p.y-ground.y-ground.h))<Math.max(48,Number(p.r)||0)))continue;
      if(structures.some(r=>r&&ground.x<r.x+r.w+22&&ground.x+ground.w>r.x-22&&ground.y<r.y+r.h+22&&ground.y+ground.h>r.y-22))continue;
      if(isClear&&!isClear(site))continue;
      return site;
    }
    return null;
  }
  function storyShelter(level,world,options={}){
    if(!Number.isInteger(level)||level<1||level>100||!world?.width||!world?.height)return null;
    const chapter=Math.floor((level-1)/10);
    const formats=[[.815,.64],[.84,.72],[.815,.64],[.82,.74],[.84,.72],[.82,.66],[.815,.64],[.82,.74],[.84,.72],[.82,.66]];
    const [x,y]=formats[chapter];
    const label=['Village Safe House','Village Safe House','Jungle Rescue Shelter','Village Rescue Shelter','Riverbank Rescue Shelter',
      'Mountain Medical Shelter','Jungle Rescue Shelter','Field Rescue Shelter','Expedition Rescue Shelter','Temple Rescue Shelter'][chapter];
    return placeShelter(world,{x:x*world.width,y:y*world.height,label},options);
  }
  function shelterWalls(site){
    const left=site.x-site.w/2,top=site.y-site.h,side=(site.w-site.opening)/2,t=8;
    return [{x:left,y:top,w:site.w,h:t},{x:left,y:top,w:t,h:site.h},{x:left+site.w-t,y:top,w:t,h:site.h},
      {x:left,y:site.y-t,w:side,h:t},{x:site.x+site.opening/2,y:site.y-t,w:side,h:t}];
  }
  function shelterInside(site,p){
    return valid(p)&&Math.abs(p.x-site.x)<site.w/2-8&&p.y<site.y&&p.y>site.y-site.h+8;
  }
  function nearShelterDoor(site,p,padding=0){
    return valid(p)&&distance(site,p)<=site.r+padding&&(p.y>=site.y+14||
      p.y>=site.y-24&&Math.abs(p.x-site.x)<=site.opening/2-12);
  }
  function shelterStep(site,from,to,radius=14){
    if(!site||distance(site,from)>distance(from,to)+220)return to;
    let limit=1;
    for(const wall of shelterWalls(site)){
      const left=wall.x-radius,right=wall.x+wall.w+radius,top=wall.y-radius,bottom=wall.y+wall.h+radius;
      if(from.x>left&&from.x<right&&from.y>top&&from.y<bottom)continue;
      let enter=0,leave=1;
      for(const [start,delta,min,max] of [[from.x,to.x-from.x,left,right],[from.y,to.y-from.y,top,bottom]]){
        if(Math.abs(delta)<.001){if(start<min||start>max)leave=-1;continue;}
        const a=(min-start)/delta,b=(max-start)/delta;
        enter=Math.max(enter,Math.min(a,b));leave=Math.min(leave,Math.max(a,b));
      }
      if(enter<=leave)limit=Math.min(limit,Math.max(0,enter-.001));
    }
    return limit===1?to:{x:from.x+(to.x-from.x)*limit,y:from.y+(to.y-from.y)*limit};
  }
  function shelterHandoff(site,c,at,slot=0,receiveAfter=0){
    const lane=slot%2===0?-1:1;
    const chair={x:site.x+lane*(46+Math.floor(slot/2)%2*23),y:site.y-57};
    const path=[point(c)];
    if(c.y>=site.y)path.push({x:site.x,y:Math.min(c.y,site.y+22)},{x:site.x,y:site.y});
    path.push({x:site.x,y:site.y-35},chair);
    const length=path.slice(1).reduce((total,p,i)=>total+distance(path[i],p),0);
    const duration=Math.max(850,Math.round(length/(injured(c)?.102:.120)));
    return {at:Math.max(at,receiveAfter-duration),duration,path,length,chair,doorY:site.y,injured:injured(c),slot};
  }
  function shelterHandoffFrame(event,now){
    if(!event?.path?.length)return null;
    const elapsed=now-event.at,walk=unit(elapsed/event.duration);
    const received=elapsed>=event.duration;
    let budget=walk*event.length;
    let from=event.path[0],to=from;
    for(let i=1;i<event.path.length;i++){
      const target=event.path[i];
      const span=distance(from,target);
      if(span<.001)continue;
      to=target;
      if(budget<=span)break;
      budget-=span;from=target;
    }
    const fraction=distance(from,to)>0?unit(budget/distance(from,to)):0;
    const relief=received?ease((elapsed-event.duration)/430):0;
    return {x:received?event.chair.x:from.x+(to.x-from.x)*fraction,
      y:received?event.chair.y:from.y+(to.y-from.y)*fraction,received,relief,progress:walk,
      phase:walk*event.length*.12,blend:elapsed>=0&&!received?1:0,
      face:received?(event.slot%2===0?0:Math.PI):Math.atan2(to.y-from.y,to.x-from.x),
      seatBlend:relief,inside:received||(walk>0&&from.y+(to.y-from.y)*fraction<event.doorY)};
  }
  // Each passenger climbs in a short, staggered window inside the actual hold.
  function boardingProgress(elapsed,duration,index,count){
    if(!(elapsed>0&&duration>0))return 0;
    const travel=Math.min(1550,duration*.63);
    const start=(duration-travel)*.85*index/Math.max(1,count-1);
    return unit((elapsed-start)/travel);
  }
  function transportDepartureFrame(progress,index,count){
    const p=unit(progress);
    const travel=ease((p-.65)/.35);
    const open=ease((p-.10)/.10)*(1-ease((p-.53)/.12));
    return {travel,open,boarding:boardingProgress((p-.19)*10000,3500,index,count)};
  }
  function status(c={},viewerId=0){
    if(c.secured||c.evac)return 'Safely rescued';
    if(c.shelterHandoff)return 'Walking inside to the medic';
    if(c.following){const owner=c.escortOwner==='rescue'?'Rescue team':(!c.followingUserId||Number(c.followingUserId)===Number(viewerId)?'Following you':'Following teammate');return injured(c)?`Injured • ${owner}`:owner;}
    return injured(c)?'Injured • needs rescue':'Available to rescue';
  }
  function nearbyTiger(c,tigers,now){
    let closest=null,best=180*180,attacking=false;
    for(const t of tigers){
      if(!valid(t)||t.alive===false||t.defeated||t.captured||t.carcass||t.cage||t.faction==='government'||!(t.hp>0))continue;
      const dx=t.x-c.x,dy=t.y-c.y,d=dx*dx+dy*dy;
      const incoming=t._fieldPounceTargetKind==='civilian'&&String(t._fieldPounceTargetId)===String(c.id)&&now<Number(t._fieldPounceResolveAt);
      if((incoming&&(!attacking||d<best))||(!incoming&&!attacking&&d<best)){
        closest={dx,dy,d};best=d;attacking=incoming;
      }
    }
    return closest;
  }

  function reactionPose(c,tigers=[],rescuers=[],now=Date.now(),{reduced=false}={}){
    if(!valid(c)||c.alive===false||c.dead||(Number.isFinite(c.hp)&&c.hp<=0))return null;
    if(c.secured||c.evac){
      const at=Number(c.boardedAt||c.rescueArrival?.at||c._rescuedAt||0);
      return {relief:at>0?ease((now-at)/680):1};
    }
    const quiet=now<Number(c.hideUntil||0)||now<Number(c.freezeUntil||0);
    const threat=nearbyTiger(c,tigers,now);
    if(quiet&&!threat)return null;
    const distanceToTiger=threat?Math.sqrt(threat.d):Infinity;
    const alert=threat ? .55+.45*unit((180-distanceToTiger)/110) : 0;
    const request=!quiet&&!c.following&&!c.boardingAt&&now>=Number(c.fleeUntil||0)&&distanceToTiger>=105;
    let nearest=null,best=340*340;
    if(request)for(const player of rescuers){
      if(!valid(player)||player.downed||player.online===false||player.alive===false)continue;
      const dx=player.x-c.x,dy=player.y-c.y,d=dx*dx+dy*dy;
      if(d<best){best=d;nearest={dx,dy,d};}
    }
    const phase=((Math.max(0,now)+(personSeed(c.id)%887)*17)%2400)/2400;
    const signal=request?(reduced?.66:ease(phase/.085)*(1-ease((phase-.51)/.14))):0;
    const focus=threat||nearest;
    const range=focus?Math.max(1,Math.sqrt(focus.d)):1;
    return {alert,request,signal,wrist:reduced?0:Math.sin(phase*TAU*4)*signal,
      lookX:focus?focus.dx/range:0,lookY:focus?focus.dy/range:0,waveX:nearest?.dx||0};
  }
  function reaction(c={},tigers=[],now=Date.now()){
    if(c.alive===false||c.dead)return '';
    if(c.secured||c.evac){const f=arrivalFrame(c.rescueArrival,now);return f&&!f.done?'Entering safety':'Safely rescued';}
    if(valid(c)&&nearbyTiger(c,tigers,now))return 'Tiger nearby!';
    if(c.following)return 'Stay together';
    return 'Help here!';
  }
  return Object.freeze({VERSION:'18.16',ARRIVAL_MS,start,advance,arrival,arrivalFrame,assistPose,nearestAssist,supportPair,shelterFrame,shelterAt,shelterGround,placeShelter,storyShelter,shelterWalls,shelterInside,nearShelterDoor,shelterStep,shelterHandoff,shelterHandoffFrame,boardingProgress,transportDepartureFrame,status,reaction,reactionPose});
});
