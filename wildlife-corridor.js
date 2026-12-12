(function(root){
 'use strict';
 function length(path){return path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-path[i].x,p.y-path[i].y),0);}
 function position(path,distance){let left=Math.max(0,distance);for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],n=Math.hypot(b.x-a.x,b.y-a.y);if(left<=n)return {x:a.x+(b.x-a.x)*left/n,y:a.y+(b.y-a.y)*left/n,angle:Math.atan2(b.y-a.y,b.x-a.x)};left-=n;}return {...path.at(-1),angle:Math.atan2(path.at(-1).y-path.at(-2).y,path.at(-1).x-path.at(-2).x)};}
 function step(previous,{attempt,now,path,players=[],tigers=[],routeReady=false,active=false,paused=false}){
  const prior=previous?.attempt===attempt?previous:{attempt,distance:0,at:now};
  const point=position(path,prior.distance),total=length(path),dt=Math.max(0,Math.min(750,now-prior.at));
  const connected=players.length>0&&players.every(p=>now-Number(p.lastSeenAt||0)<=15000);
  const escort=players.some(p=>!p.downed&&Math.hypot(p.x-point.x,p.y-point.y)<=450);
  const danger=tigers.some(t=>!t.defeated&&Number(t.hp)>0&&Math.hypot(t.x-point.x,t.y-point.y)<330);
  const reason=!active?'Waiting for deployment':paused?'Paused':!routeReady?'Open the chosen route':!connected?'Waiting for squad connection':!escort?'Bring a standing escort within 450m':danger?'Tiger near convoy — clear the threat':prior.distance>=total?'Convoy delivered':'Convoy moving';
  const distance=Math.min(total,prior.distance+(reason==='Convoy moving'?dt*.13:0));
  return {attempt,distance,at:now,total,reason:distance>=total?'Convoy delivered':reason,...position(path,distance),arrived:distance>=total};
 }
 // The client interpolates only confirmed convoy distance. A new attempt or a
 // long render gap seeds the pose without replaying the truck's earlier travel.
 function presentation(path,source,previous,now){
  const total=length(path),goal=Math.max(0,Math.min(total,Number(source.distance)||0));
  const dt=(now-Number(previous?.at))/1000;
  const same=previous?.attempt===source.attempt&&dt>=0&&dt<=.5&&goal>=previous.distance&&goal-previous.distance<185;
  const start=same?previous.distance:goal;
  const active=source.reason==='Convoy moving'&&!source.arrived;
  const turnAt=d=>{
   const back=position(path,d-46),middle=position(path,d),front=position(path,d+52);
   const entry=Math.atan2(middle.y-back.y,middle.x-back.x),exit=Math.atan2(front.y-middle.y,front.x-middle.x);
   const delta=exit-entry;
   return d<1||total-d<1?0:Math.atan2(Math.sin(delta),Math.cos(delta));
  };
  const turn=turnAt(start);
  const limit=active?200-86*Math.min(1,Math.abs(turn)/1.1):165;
  const advance=same?Math.min(Math.max(0,goal-start)*(1-Math.exp(-10*dt)),limit*dt):0;
  const distance=goal-start<.06?goal:Math.min(goal,start+advance);
  const point=position(path,distance);
  // Place the chassis between its two axle samples as the nose enters a bend.
  const axleSpan=Math.min(62,distance,total-distance);
  const back=position(path,distance-axleSpan),front=position(path,distance+axleSpan);
  point.x=(front.x+back.x)/2;point.y=(front.y+back.y)/2;
  const heading=Math.hypot(front.x-back.x,front.y-back.y)>.01?Math.atan2(front.y-back.y,front.x-back.x):point.angle;
  const rate=dt>0?Math.min(180,advance/dt):0;
  const brakeTarget=same&&previous.active&&!active ? .88 : 0;
  const brake=same?Math.max(brakeTarget,previous.brake*Math.exp(-dt*7)):0;
  const speed=same?previous.speed+(rate-previous.speed)*(1-Math.exp(-dt*8)):0;
  const steer=turnAt(distance)*Math.min(1,speed/72);
  const marks=same?(previous.marks||[]).filter(p=>now-p.t<680):[];
  if(same&&active&&advance>.01&&Math.floor(distance/16)>Math.floor(start/16))marks.push({distance,angle:heading,t:now,x:point.x,y:point.y});
  return {...point,angle:heading,attempt:source.attempt,distance,at:now,speed,steer,brake,active,marks};
 }
 const api={length,position,step,presentation};if(typeof module==='object'&&module.exports)module.exports=api;else root.TigerWildlifeCorridor=api;
})(globalThis);
