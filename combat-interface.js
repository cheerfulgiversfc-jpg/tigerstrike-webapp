(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerCombatInterface=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const count=v=>Math.max(0,Math.floor(Number(v)||0));
 // Co-op's existing ammunition balance includes both ready and reserve rounds.
 // Refills are immediate: no new delay, ammo grant, or difficulty change.
 function magazine(profile={},player={},survival=false,capacity=30){
  const mode=survival?'real':player.ammoMode==='rubber'?'rubber':'real',weaponId=profile.equippedWeaponId||'field_carbine',total=count(profile.ammo?.[mode]),saved=player.magazine;
  const matches=saved?.weaponId===weaponId&&saved?.mode===mode;
  const loaded=Math.min(total,capacity,matches&&count(saved.loaded)>0?count(saved.loaded):capacity);
  return {version:1,weaponId,mode,capacity,loaded,reserve:total-loaded,total,automatic:true};
 }
 function summary({weapon='Attack weapon',mode='real',loaded=0,reserve=0,capacity=0,automatic=false}={}){return `${weapon} · ${mode==='rubber'?'Rubber':mode==='tranq'?'Tranq':'Real'} · Loaded ${count(loaded)}${capacity?'/'+count(capacity):''} · Reserve ${count(reserve)}${automatic?' · Auto refill':''}`;}
 function targetLabel(target,distance,range){return !target?'No tiger target':`${target.name||target.type||'Tiger'} · ${Math.round(distance)}m · ${distance<=range?'In range':'Move closer'}`;}
 // The same selected target drives the marker, weapon pose and firing guide.
 function chooseTarget(origin,targets=[],options={}){
  if(!origin||![origin.x,origin.y].every(Number.isFinite))return null;
  const distance=t=>Math.hypot(t.x-origin.x,t.y-origin.y),range=t=>typeof options.range==='function'?options.range(t):Number(options.range)||164;
  const live=targets.filter(t=>t&&![t.x,t.y].some(v=>!Number.isFinite(v))&&t.alive!==false&&!t.defeated&&!t.captured&&Number(t.hp??1)>0);
  const near=live.filter(t=>distance(t)<=range(t));
  if(Math.hypot(options.aimX||0,options.aimY||0)>.3){const angle=Math.atan2(options.aimY,options.aimX),error=t=>Math.abs(Math.atan2(Math.sin(Math.atan2(t.y-origin.y,t.x-origin.x)-angle),Math.cos(Math.atan2(t.y-origin.y,t.x-origin.x)-angle)));near.sort((a,b)=>error(a)-error(b)||distance(a)-distance(b));if(near[0])return near[0];}
  return near.find(t=>String(t.id)===String(options.selectedId))||live.sort((a,b)=>distance(a)-distance(b))[0]||null;
 }
 function aimState(origin,target,options={}){
  if(!origin||!target||target.alive===false||target.defeated||target.captured||!(Number(target.hp??1)>0)||![origin.x,origin.y,target.x,target.y].every(Number.isFinite))return null;
  const dx=target.x-origin.x,dy=target.y-origin.y,distance=Math.hypot(dx,dy);if(distance<30)return null;
  const angle=Math.atan2(dy,dx),length=Math.min(120,distance-18),range=Math.max(1,Number(options.range)||164);
  return {angle,distance,inRange:distance<=range,x:origin.x+Math.cos(angle)*Math.min(24,length*.5),y:origin.y+Math.sin(angle)*Math.min(24,length*.5),endX:origin.x+Math.cos(angle)*length,endY:origin.y+Math.sin(angle)*length,color:options.mode==='tranq'?'#86efac':options.mode==='rubber'?'#fde047':'#fda4af'};
 }
 function drawAim(ctx,origin,target,options={}){
  const aim=aimState(origin,target,options);if(!aim)return;
  ctx.save();ctx.strokeStyle=aim.color;ctx.fillStyle=aim.color;ctx.lineWidth=2;ctx.globalAlpha=.8;ctx.setLineDash(aim.inRange?[]:[4,5]);ctx.beginPath();ctx.moveTo(aim.x,aim.y);ctx.lineTo(aim.endX,aim.endY);ctx.stroke();ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(aim.endX,aim.endY);ctx.lineTo(aim.endX-Math.cos(aim.angle-.5)*9,aim.endY-Math.sin(aim.angle-.5)*9);ctx.lineTo(aim.endX-Math.cos(aim.angle+.5)*9,aim.endY-Math.sin(aim.angle+.5)*9);ctx.closePath();ctx.fill();ctx.restore();
 }
 let viewportRun=null;
 function renderReadout(root,id,model,target,navigation={}){
  if(!root||typeof document==='undefined')return;
  if(navigation.active&&navigation.runId&&viewportRun!==navigation.runId){
   viewportRun=navigation.runId;
   globalThis.requestAnimationFrame?.(()=>globalThis.TigerTouchLayout?.focusSoloField?.());
  }
  if(root.classList?.contains('mapStage')){
   let vitals=document.getElementById('soloFieldVitals');
   if(!vitals){
    vitals=document.createElement('div');vitals.id='soloFieldVitals';vitals.className='fieldVitals';root.appendChild(vitals);
   }
   vitals.hidden=!navigation.active;
   const status=`HP ${count(navigation.hp)} · Armor ${count(navigation.armor)}${navigation.modeStatus?` · ${navigation.modeStatus}`:""}`;
   if(vitals.textContent!==status)vitals.textContent=status;
   let bar=document.getElementById('combatReadoutBar');
   if(!bar){bar=document.createElement('div');bar.id='combatReadoutBar';root.parentElement.insertBefore(bar,root);}
   root=bar;
  }
  let node=document.getElementById(id);if(!node){node=document.createElement('div');node.id=id;node.className='combatAmmoReadout';node.setAttribute('role','status');root.appendChild(node);}
  const text=summary(model);if(node.textContent!==text)node.textContent=text;
  let hint=document.getElementById(id+'Target');if(!hint){hint=document.createElement('div');hint.id=id+'Target';hint.className='combatTargetReadout';root.appendChild(hint);}if(hint.textContent!==target)hint.textContent=target;
 }
 function attackCount(button,loaded,reserve){if(!button||typeof document==='undefined')return;const label=button.querySelector('.touchBtnLabel');if(label)label.textContent='Attack';let mini=button.querySelector('.ammoCount');if(!mini){mini=document.createElement('span');mini.className='touchBtnMini ammoCount';button.appendChild(mini);}const text=`L ${count(loaded)} · R ${count(reserve)}`;if(mini.textContent!==text)mini.textContent=text;}
 return Object.freeze({magazine,summary,targetLabel,chooseTarget,aimState,drawAim,renderReadout,attackCount});
});
