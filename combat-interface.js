(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerCombatInterface=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const count=v=>Math.max(0,Math.floor(Number(v)||0));
 // Co-op's existing ammunition balance includes both ready and reserve rounds.
 // Refills are immediate: no new delay, ammo grant, or difficulty change.
 function magazine(profile={},player={},survival=false){
  const mode=survival?'real':player.ammoMode==='rubber'?'rubber':'real',weaponId=profile.equippedWeaponId||'field_carbine',capacity=30,total=count(profile.ammo?.[mode]),saved=player.magazine;
  const matches=saved?.weaponId===weaponId&&saved?.mode===mode;
  const loaded=Math.min(total,capacity,matches&&count(saved.loaded)>0?count(saved.loaded):capacity);
  return {version:1,weaponId,mode,capacity,loaded,reserve:total-loaded,total,automatic:true};
 }
 function summary({weapon='Attack weapon',mode='real',loaded=0,reserve=0,capacity=0,automatic=false}={}){return `${weapon} · ${mode==='rubber'?'Rubber':mode==='tranq'?'Tranq':'Real'} · Loaded ${count(loaded)}${capacity?'/'+count(capacity):''} · Reserve ${count(reserve)}${automatic?' · Auto refill':''}`;}
 function targetLabel(target,distance,range){return !target?'No tiger target':`${target.name||target.type||'Tiger'} · ${Math.round(distance)}m · ${distance<=range?'In range':'Move closer'}`;}
 let viewportRun=null;
 function renderReadout(root,id,model,target,navigation={}){
  if(!root||typeof document==='undefined')return;
  if(navigation.active&&navigation.runId&&viewportRun!==navigation.runId){viewportRun=navigation.runId;globalThis.scrollTo?.({top:0,left:0,behavior:'instant'});globalThis.requestAnimationFrame?.(()=>globalThis.TigerTouchLayout?.refresh());}
  if(root.classList?.contains('mapStage')){let bar=document.getElementById('combatReadoutBar');if(!bar){bar=document.createElement('div');bar.id='combatReadoutBar';root.parentElement.insertBefore(bar,root);}root=bar;}
  let node=document.getElementById(id);if(!node){node=document.createElement('div');node.id=id;node.className='combatAmmoReadout';node.setAttribute('role','status');root.appendChild(node);}
  const text=summary(model);if(node.textContent!==text)node.textContent=text;
  let hint=document.getElementById(id+'Target');if(!hint){hint=document.createElement('div');hint.id=id+'Target';hint.className='combatTargetReadout';root.appendChild(hint);}if(hint.textContent!==target)hint.textContent=target;
 }
 function attackCount(button,loaded,reserve){if(!button||typeof document==='undefined')return;const label=button.querySelector('.touchBtnLabel');if(label)label.textContent='Attack';let mini=button.querySelector('.ammoCount');if(!mini){mini=document.createElement('span');mini.className='touchBtnMini ammoCount';button.appendChild(mini);}const text=`L ${count(loaded)} · R ${count(reserve)}`;if(mini.textContent!==text)mini.textContent=text;}
 return Object.freeze({magazine,summary,targetLabel,renderReadout,attackCount});
});
