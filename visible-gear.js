(function(root){
  'use strict';

  const durations = {
    reload:820, medkit:1240, swap:560, armor:1120, smoke:990, flare:1340, trap:1220, 'med-drone':1170
  };
  const rigs = {
    W_9MM_JUNK:{style:'sidearm',muzzle:18,grip:10,trim:'#a2aeb0',pitch:.42,part:'short-mag',timing:.88},
    W_TRQ_PISTOL_MK1:{style:'sidearm',muzzle:22,grip:13,trim:'#86cec8',pitch:.58,part:'dart',timing:1.06},
    W_SHOTGUN:{style:'shotgun',muzzle:39,grip:22,trim:'#a4b6b4',pitch:.52,part:'shell',timing:1},
    W_AR_CARBINE:{style:'carbine',muzzle:32,grip:18,trim:'#9aaea8',pitch:.80,part:'mag',timing:1},
    W_DMR:{style:'marksman',muzzle:43,grip:21,trim:'#c4b695',optic:12,pitch:.44,part:'box-mag',timing:1.15},
    W_TRQ_RIFLE:{style:'tranq',muzzle:36,grip:19,trim:'#8cc9b2',optic:8,pitch:.69,part:'dart',timing:1.03},
    W_TRQ_LAUNCHER:{style:'launcher',muzzle:34,grip:19,trim:'#b3a7d3',optic:5,pitch:1.0,part:'canister',timing:1.25},
    W_RAIL_PROTO:{style:'rail',muzzle:41,grip:19,trim:'#8bd5ea',optic:6,pitch:.99,part:'cell',timing:1.19},
    W_APEX_TRANQ_RIFLE:{style:'tranq',muzzle:43,grip:22,trim:'#b2df94',optic:14,pitch:.58,part:'dart',timing:1.24},
    W_COMMAND_RAIL:{style:'rail',muzzle:35,grip:17,trim:'#e3bd84',optic:9,pitch:.80,part:'cell',timing:1.05},
    W_GUARDIAN_TRANQ_MK2:{style:'tranq',muzzle:39,grip:21,trim:'#77d4df',optic:11,pitch:.89,part:'dart',timing:1.15},
    W_APEX_RAIL_DMR:{style:'rail',muzzle:47,grip:23,trim:'#c1a3f8',optic:16,pitch:.57,part:'cell',timing:1.3},
    ranger_rifle:{style:'marksman',muzzle:39,grip:19,trim:'#a3bd8c',optic:9,pitch:.64,part:'box-mag',timing:1.10},
    guardian_rifle:{style:'marksman',muzzle:45,grip:22,trim:'#8bc9c3',optic:13,pitch:.91,part:'box-mag',timing:1.22}
  };
  const aliases={pump_shotgun:'W_SHOTGUN',field_carbine:'W_AR_CARBINE'};
  const fieldGestures={
    medkit:{x:17,y:-8,bend:0},
    armor:{x:3,y:-8,bend:1},
    smoke:{x:19,y:12,bend:3},
    flare:{x:22,y:-30,bend:0},
    trap:{x:19,y:18,bend:11},
    'med-drone':{x:24,y:-11,bend:1}
  };
  for(const rig of Object.values(rigs))Object.freeze(rig);
  const clamp = value => Math.min(1, Math.max(0, value));
  function ease(from, to, value){
    const t = clamp((value - from) / (to - from));
    return t * t * (3 - 2 * t);
  }

  function weaponRig(id){return Object.hasOwn(rigs,id)?rigs[id]:Object.hasOwn(aliases,id)?rigs[aliases[id]]:rigs.W_AR_CARBINE;}
  function weaponStyle(id){return weaponRig(id).style;}

  function receipt(kind, at, weaponId, run, previousId='', delay=0){
    if(!Object.hasOwn(durations,kind)||!Number.isFinite(at)||at<=0||!run)return null;
    return {kind,at,weaponId,run,previousId,delay};
  }

  function pose(action, {now, run, weaponId}){
    if(!action || action.run!==run || !Object.hasOwn(durations,action.kind))return null;
    const gesture=fieldGestures[action.kind];
    if(!gesture&&action.weaponId!==weaponId)return null;
    const elapsed=now-(action.displayAt??action.at)-(action.delay||0);
    const rig=weaponRig(weaponId);
    const t=elapsed/(durations[action.kind]*(action.kind==='reload'?rig.timing:1));
    if(!Number.isFinite(t)||t<0||t>=1)return null;
    const weight=ease(0,.18,t)*(1-ease(.78,1,t));
    if(gesture){
      const reach=ease(.08,.44,t)*(1-ease(.76,.96,t));
      return {kind:action.kind,field:true,weight,reach,x:-9+(gesture.x+9)*reach,y:8+(gesture.y-8)*reach,bend:gesture.bend*weight,
        open:ease(.31,.47,t)*(1-ease(.69,.85,t)),release:ease(.48,.76,t)};
    }
    if(action.kind==='swap'){
      return {kind:'swap',weight,rig:weaponRig(t<.5?action.previousId:weaponId)};
    }
    return {
      kind:'reload',weight,rig,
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

  const api=Object.freeze({weaponStyle,weaponRig,receipt,pose,accept});
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TigerVisibleGear=api;
})(typeof globalThis==='undefined'?this:globalThis);
