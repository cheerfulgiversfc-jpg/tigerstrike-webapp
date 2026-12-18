(function(root){
  'use strict';

  const durations = { reload:820, medkit:1240, swap:560 };
  const clamp = value => Math.min(1, Math.max(0, value));
  function ease(from, to, value){
    const t = clamp((value - from) / (to - from));
    return t * t * (3 - 2 * t);
  }

  function weaponStyle(id){
    switch(id){
      case 'W_SHOTGUN':
      case 'pump_shotgun': return 'shotgun';
      case 'W_9MM_JUNK':
      case 'W_TRQ_PISTOL_MK1': return 'sidearm';
      case 'W_TRQ_RIFLE':
      case 'W_APEX_TRANQ_RIFLE':
      case 'W_GUARDIAN_TRANQ_MK2':
      case 'W_TRQ_LAUNCHER': return 'tranq';
      default: return 'carbine';
    }
  }

  function receipt(kind, at, weaponId, run, previousId='', delay=0){
    if(!Object.hasOwn(durations,kind)||!Number.isFinite(at)||at<=0||!run)return null;
    return {kind,at,weaponId,run,previousId,delay};
  }

  function pose(action, {now, run, weaponId}){
    if(!action || action.run!==run || !Object.hasOwn(durations,action.kind))return null;
    if(action.kind!=='medkit'&&action.weaponId!==weaponId)return null;
    const elapsed=now-(action.displayAt??action.at)-(action.delay||0);
    const t=elapsed/durations[action.kind];
    if(!Number.isFinite(t)||t<0||t>=1)return null;
    const weight=ease(0,.18,t)*(1-ease(.78,1,t));
    if(action.kind==='medkit'){
      return {kind:'medkit',weight,reach:ease(.08,.44,t)*(1-ease(.76,.96,t)),open:ease(.31,.47,t)*(1-ease(.69,.85,t))};
    }
    if(action.kind==='swap'){
      return {kind:'swap',weight,style:weaponStyle(t<.5?action.previousId:weaponId)};
    }
    return {
      kind:'reload',weight,
      reach:ease(.14,.34,t)*(1-ease(.49,.73,t)),
      item:ease(.18,.34,t)*(1-ease(.62,.74,t)),
      slide:ease(.58,.70,t)*(1-ease(.74,.9,t))
    };
  }

  function accept(previous, action, {now, catchUp=false}){
    if(!action)return null;
    if(previous?.at===action.at&&previous.run===action.run&&previous.kind===action.kind&&previous.weaponId===action.weaponId)return previous;
    const age=now-action.at-(action.delay||0);
    // Give a newly observed teammate action a readable middle pose on a slow link.
    // One repeat snapshot can never restart the animation.
    return catchUp&&age>350&&age<1700
      ?{...action,displayAt:now-260-(action.delay||0)}
      :action;
  }

  const api=Object.freeze({weaponStyle,receipt,pose,accept});
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TigerVisibleGear=api;
})(typeof globalThis==='undefined'?this:globalThis);
