(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerEngagement=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const ROLL_CHAIN_MS=3000,ROLL_RECOVERY_MS=520;
  function roll(previous,targetId,now){
    const target=String(targetId??''),age=now-Number(previous?.at);
    const escape=!!target&&String(previous?.target??'')===target&&age>=ROLL_RECOVERY_MS&&age<=ROLL_CHAIN_MS;
    return {escape,chain:escape?null:{target,at:now}};
  }
  function warningMs(mode,level,kind,fallback){
    if(mode!=='Story')return fallback;
    const mission=Math.max(1,Math.min(100,Math.floor(Number(level)||1))),tier=mission<=10?0:mission<=30?1:2;
    const timings=kind==='charge'?[1500,1300,1200]:kind==='pounce'?[1400,1200,1100]:[1200,1000,900];
    return timings[tier];
  }
  function beginnerSolo(state){return state?.mode==='Story'&&Number(state.storyLevel||1)>=1&&Number(state.storyLevel||1)<=10;}
  function attackSlotAvailable(state,tigerId,now){
    if(!beginnerSolo(state))return true;
    if(now<Number(state._soloTigerHitUntil||0))return false;
    return !(state.tigers||[]).some(t=>t?.alive&&String(t.id)!==String(tigerId)&&((Number(t._battleAttack?.resolveAt||0)>=now-1200&&Number(t._battleAttack?.resolveAt||0)>0)||(t._fieldPounceTargetKind==='player'&&Number(t._fieldPounceResolveAt||0)>0&&Number(t._fieldPounceResolveAt)>=now-1200)));
  }
  function allowTigerHit(state,now){
    if(!beginnerSolo(state))return true;
    if(now<Number(state._soloTigerHitUntil||0))return false;
    state._soloTigerHitUntil=now+350;return true;
  }
  function canFire(a,b,range){return !!a&&!!b&&[a.x,a.y,b.x,b.y,range].every(Number.isFinite)&&Math.hypot(b.x-a.x,b.y-a.y)<=range;}
  function face(a,b,fallback=0){return a&&b&&[a.x,a.y,b.x,b.y].every(Number.isFinite)?Math.atan2(b.y-a.y,b.x-a.x):fallback;}
  return Object.freeze({ROLL_CHAIN_MS,ROLL_RECOVERY_MS,roll,warningMs,beginnerSolo,attackSlotAvailable,allowTigerHit,canFire,face});
});
