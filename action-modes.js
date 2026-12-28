(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerActionModes=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const count=v=>Math.max(0,Math.floor(Number(v)||0)),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const upgrades=Object.freeze([{id:'assault',name:'Steady Fire',description:'+8% weapon damage per rank (max +24%).'},{id:'mobility',name:'Fleet Foot',description:'+6% movement speed per rank (max +18%).'},{id:'recovery',name:'Field Recovery',description:'Restore 10 HP per rank after later cleared waves (max 30).'}]);
 function routeBudget(mission={},state={},base=120){
  let points=(state.civilians||[]).filter(c=>c?.alive!==false&&Number.isFinite(c.x)&&Number.isFinite(c.y)).map(c=>({x:c.x,y:c.y})),at=state.me||{x:0,y:0},travel=0;
  // Include the hunt and clue search even when the evacuation is nearby.
  for(const p of [...(state.tigers||[]),...(state.tigerDenRaid?.clues||[])])
    if(p?.alive!==false&&Number.isFinite(p.x)&&Number.isFinite(p.y))points.push({x:p.x,y:p.y});
  while(points.length){points.sort((a,b)=>Math.hypot(a.x-at.x,a.y-at.y)-Math.hypot(b.x-at.x,b.y-at.y));const next=points.shift();travel+=Math.hypot(next.x-at.x,next.y-at.y);at=next;}
  if(state.evacZone&&Number.isFinite(state.evacZone.x)&&Number.isFinite(state.evacZone.y))travel+=Math.hypot(state.evacZone.x-at.x,state.evacZone.y-at.y);
  const prep=mission.number===1?200:135;
  const rescue=count(mission.civilians)*14;
  const combat=Math.max(count(mission.tigers),(state.tigers||[]).length)*22+
    count(mission.captureRequired)*20+(mission.bossTwin||mission.finalBoss?100:mission.boss?55:0);
  const tasks=(count(mission.trapPlaceRequired)+count(mission.trapTriggerRequired))*12+
    count(mission.denCluesRequired)*16+(mission.convoyMission?90:0)+(mission.lowVisibility?25:0);
  return clamp(Math.ceil(Math.max(base,prep+travel/55+rescue+combat+tasks)),180,1500);
 }
 function medalTargets(mission={}){const possible=Math.max(1,count(mission.civilians)+count(mission.tigers)),platinum=clamp(possible,1,8);return {Platinum:platinum,Gold:Math.max(1,Math.ceil(platinum*.625)),Silver:Math.max(1,Math.ceil(platinum*.375))};}
 function medal(mission,remaining,limit,peak){const target=medalTargets(mission),ratio=Math.max(0,remaining)/Math.max(1,limit);return ratio>=.52&&peak>=target.Platinum?'Platinum':ratio>=.34&&peak>=target.Gold?'Gold':ratio>=.18&&peak>=target.Silver?'Silver':'Bronze';}
 function arcadeClock(state,now,running){
  if(state.mode!=='Arcade')return null;const runId=String(state._missionRunId||state.arcadeMissionStartAt||'');let c=state.arcadeActionClock;
  if(!c||c.runId!==runId)c=state.arcadeActionClock={version:1,runId,elapsedMs:Math.max(0,now-count(state.arcadeMissionStartAt)),at:now,running:false,rescueBase:count(state.stats?.evac),captureBase:count(state.stats?.captures),rescues:0,captures:0,bonusSec:0};
  const gap=Math.max(0,now-Number(c.at||now));if(c.running&&gap<=3000)c.elapsedMs=Math.max(0,Number(c.elapsedMs)||0)+gap;c.at=now;c.running=!!running;
  const rescued=Math.max(0,count(state.stats?.evac)-count(c.rescueBase)),captured=Math.max(0,count(state.stats?.captures)-count(c.captureBase));
  c.rescues=Math.max(count(c.rescues),rescued);c.captures=Math.max(count(c.captures),captured);c.bonusSec=Math.min(30,Math.floor(Math.max(0,Number(state.arcadeMissionLimitSec)||0)*.15),c.rescues*5+c.captures*3);
  return {...c,remaining:Math.max(0,Math.ceil(Number(state.arcadeMissionLimitSec||0)+c.bonusSec-c.elapsedMs/1000))};
 }
 function resetArcadeClock(state,now){state.arcadeActionClock=null;const result=arcadeClock(state,now,false);if(result){state.arcadeActionClock.elapsedMs=0;state.arcadeActionClock.running=false;}return state.arcadeActionClock;}
 function survivalRun(state){
  if(state.mode!=='Survival')return null;const runId=String(state._missionRunId||state.survivalStart||'survival');let r=state.survivalFieldRun;
  if(!r||r.runId!==runId)r=state.survivalFieldRun={version:1,runId,lastWave:0,earned:0,ranks:{assault:0,mobility:0,recovery:0}};
  r.ranks=Object.fromEntries(upgrades.map(u=>[u.id,clamp(count(r.ranks?.[u.id]),0,3)]));r.earned=clamp(count(r.earned),0,9);r.lastWave=count(r.lastWave);return r;
 }
 function available(state){const r=survivalRun(state);return r?Math.max(0,r.earned-Object.values(r.ranks).reduce((a,b)=>a+b,0)):0;}
 function awardWave(state,wave){const r=survivalRun(state),w=count(wave);if(!r||w<=r.lastWave)return {fresh:false,earned:false,heal:0};r.lastWave=w;const earned=w%3===0&&r.earned<9;if(earned)r.earned++;return {fresh:true,earned,heal:r.ranks.recovery*10};}
 function chooseUpgrade(state,id){const r=survivalRun(state);if(!r||!state.survivalBreakActive||!upgrades.some(u=>u.id===id)||available(state)<1||r.ranks[id]>=3)return false;r.ranks[id]++;return true;}
 function multiplier(state,kind){if(state.mode!=='Survival')return 1;const r=survivalRun(state);return kind==='damage'?1+r.ranks.assault*.08:kind==='speed'?1+r.ranks.mobility*.06:1;}
 function renderUpgrade(root,state,onChoose){if(!root||typeof document==='undefined')return;const r=survivalRun(state);root.hidden=!r;if(!r)return;const points=available(state),signature=JSON.stringify([r.runId,r.earned,r.ranks]);if(root.dataset.signature===signature)return;root.dataset.signature=signature;root.replaceChildren();const title=document.createElement('strong');title.textContent=points?`Field upgrade available (${points}) — countdown paused`:'Run upgrades • earn a choice every 3 cleared waves';root.appendChild(title);const group=document.createElement('div');group.className='actionUpgradeChoices';for(const u of upgrades){const rank=r.ranks[u.id];if(points&&rank<3){const b=document.createElement('button');b.type='button';b.textContent=`${u.name} ${rank}/3 — ${u.description}`;b.onclick=()=>onChoose(u.id);group.appendChild(b);}else{const line=document.createElement('span');line.textContent=`${u.name} ${rank}/3`;group.appendChild(line);}}root.appendChild(group);}
 return Object.freeze({upgrades,routeBudget,medalTargets,medal,arcadeClock,resetArcadeClock,survivalRun,available,awardWave,chooseUpgrade,multiplier,renderUpgrade});
});
