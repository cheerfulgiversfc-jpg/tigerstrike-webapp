(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerCivilianRescue=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const ARRIVAL_MS=2000;
  const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  const point=p=>({x:p.x,y:p.y});
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const unit=n=>Math.max(0,Math.min(1,Number(n)||0));
  const ease=n=>{const t=unit(n);return t*t*(3-2*t);};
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
    if(c.following){const owner=c.escortOwner==='rescue'?'Rescue team':(!c.followingUserId||Number(c.followingUserId)===Number(viewerId)?'Following you':'Following teammate');return injured(c)?`Injured • ${owner}`:owner;}
    return injured(c)?'Injured • needs rescue':'Available to rescue';
  }
  function reaction(c={},tigers=[],now=Date.now()){
    if(c.secured||c.evac){const f=arrivalFrame(c.rescueArrival,now);return f&&!f.done?'Entering safety':'Safely rescued';}
    if(c.alive===false||c.dead)return '';
    if(tigers.some(t=>t.alive!==false&&!t.defeated&&Number(t.hp||0)>0&&distance(c,t)<180))return 'Tiger nearby!';
    if(c.following)return 'Stay together';
    return 'Help here!';
  }
  function drawReaction(ctx,c,tigers=[],now=Date.now()){
    const label=reaction(c,tigers,now);if(!label)return;
    if(label==='Stay together')return;
    ctx.save();ctx.translate(c.x,c.y);ctx.textAlign='center';ctx.font='900 11px system-ui';
    ctx.fillStyle=label==='Tiger nearby!'?'#fecaca':'#d1fae5';
    ctx.fillText(label,0,-66);
    if(label==='Entering safety'){
      ctx.strokeStyle=c.skin||'#d7a47f';ctx.lineWidth=5;ctx.lineCap='round';
      for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(side*12,-3);ctx.lineTo(side*22,-27+Math.sin(now*.009)*4);ctx.stroke();}
    }else if(!c.following&&!c.secured&&!c.evac){
      const handY=-25+Math.sin(now*.009)*5;
      ctx.strokeStyle=c.skin||'#d7a47f';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(12,-3);ctx.lineTo(22,handY);ctx.stroke();
    }
    ctx.restore();
  }
  return Object.freeze({VERSION:'18.7',ARRIVAL_MS,start,advance,arrival,arrivalFrame,assistPose,nearestAssist,boardingProgress,transportDepartureFrame,status,reaction,drawReaction});
});
