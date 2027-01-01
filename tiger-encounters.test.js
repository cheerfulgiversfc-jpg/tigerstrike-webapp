const test=require('node:test'),assert=require('node:assert/strict');
const encounters=require('./tiger-encounters');
test('windups give solo more warning and commit to a dodgeable location',()=>{
  const tiger={id:'t',hp:100},player={userId:1,x:10,y:20};
  const attack=encounters.beginAttack(tiger,player,10000,false,'run');
  assert.equal(attack.resolveAt,11000);
  assert.equal(encounters.beginAttack(tiger,player,10000,true,'run').resolveAt,11250);
  assert.equal(encounters.resolveAttack(attack,tiger,player,10500,'run'),'warning');
  assert.equal(encounters.resolveAttack(attack,tiger,player,11000,'run'),'hit');
  assert.equal(encounters.resolveAttack(attack,tiger,{...player,x:200},11000,'run'),'dodged');
  assert.equal(encounters.resolveAttack(attack,tiger,player,15000,'run'),'expired');
});
test('Rubber interrupts a windup and defeated targets or new runs cannot hit',()=>{
  const tiger={id:'t',hp:100},player={userId:1,x:10,y:20},attack=encounters.beginAttack(tiger,player,10000,false,'run');
  assert.equal(encounters.resolveAttack(attack,{...tiger,lastRubberHitAt:10100},player,11000,'run'),'interrupted');
  assert.equal(encounters.resolveAttack(attack,{...tiger,defeated:true},player,11000,'run'),'cancelled');
  assert.equal(encounters.resolveAttack(attack,tiger,player,11000,'new-run'),'cancelled');
  assert.equal(encounters.posture({attackWarnings:[attack]},10500).warning,true);
  assert.equal(encounters.posture({hitUntil:11000},10500).hit,true);
});
test('actual co-op presence warns before damage, then resolves a hit or dodge',async()=>{
  for(const key of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'])process.env[key]='';
  const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
  const host={id:9811701,first_name:'Encounter Host'},mate={id:9811702,first_name:'Encounter Mate'};
  let session=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
  session=await squad.joinSession(session.code,mate);session=await squad.applyAction(session,host,'start');
  const initial=await squad.buildSnapshot(session,host.id),tiger=initial.tigers[0],key=`live_squad_player_${session.code}_${host.id}`;
  assert(initial.tigers.some(t=>Number.isFinite(t.turnHint?.heading)&&Number.isFinite(t.turnHint?.lookHeading)),
    'moving patrols expose a look ahead without changing their route');
  let player=await store.getState(key);
  await store.setState(key,{...player,x:tiger.x,y:tiger.y,hp:100,armor:100,lastHazardAt:0});
  await squad.updateOwnPresence(session,host,{});
  player=await store.getState(key);
  assert(player.pendingTigerAttack);assert.equal(player.hp,100);assert.equal(player.armor,100);
  const snapshot=await squad.buildSnapshot(session,mate.id);
  const windingTiger=snapshot.tigers.find(t=>t.attackWarnings.some(w=>w.targetUserId===host.id));
  assert(windingTiger);assert.equal(windingTiger.turnHint,undefined);
  assert.equal(windingTiger.x,player.pendingTigerAttack.tigerX);
  assert.equal(windingTiger.y,player.pendingTigerAttack.tigerY);
  await store.setState(key,{...player,pendingTigerAttack:{...player.pendingTigerAttack,resolveAt:Date.now()-1}});
  await squad.updateOwnPresence(session,host,{});player=await store.getState(key);
  assert(player.hp<100||player.armor<100);
  assert(!player.lastEvasion,'an actual hit must not invent an escape receipt');
  const hp=player.hp,armor=player.armor;
  const pending=encounters.beginAttack(tiger,player,Date.now()-1200,false,`${session.code}:${session.startedAt}`);
  pending.x=player.x+200;pending.resolveAt=Date.now()-1;
  await store.setState(key,{...player,pendingTigerAttack:pending});
  await squad.updateOwnPresence(session,host,{});player=await store.getState(key);
  assert.equal(player.hp,hp);assert.equal(player.armor,armor);assert.equal(player.pendingTigerAttack,null);
  assert.equal(player.lastEvasion.kind,'dodged');assert.equal(player.lastEvasion.x,player.x);assert(player.lastEvasion.id.includes('evade:'));
});

test('late roll carries one missed charge through both live squad snapshots without damage',async()=>{
  for(const key of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'])process.env[key]='';
  const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
  const host={id:9885701,first_name:'Encounter Host'},mate={id:9885702,first_name:'Encounter Mate'};
  let session=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
  session=await squad.joinSession(session.code,mate);session=await squad.applyAction(session,host,'start');
  const initial=await squad.buildSnapshot(session,host.id),tiger=initial.tigers[0],key=`live_squad_player_${session.code}_${host.id}`;

  const seeded=await store.getState(key);
  await store.setState(key,{...seeded,x:tiger.x+48,y:tiger.y,tigerHits:3,lastHazardAt:0,lastRollAt:0});
  await squad.updateOwnPresence(session,host,{});
  const player=await store.getState(key),attack=player.pendingTigerAttack;
  assert.equal(attack?.kind,'charge');
  const clock=Date.now;
  try{
    Date.now=()=>attack.resolveAt-140;
    await squad.applyAction(session,host,'roll',{face:0});
  }finally{Date.now=clock;}
  const after=await store.getState(key);
  assert.equal(after.pendingTigerAttack,null);
  assert.equal(after.hp,player.hp);
  const landing=encounters.rollPose(after,after.lastRollAt);
  assert.equal(landing.x,attack.x);
  assert.equal(landing.y,attack.y);
  assert.equal(encounters.rollPose(after,after.lastRollAt+420),null);
  assert.equal(after.armor,player.armor);
  let snapshots;
  try{
    Date.now=()=>after.lastRollAt+325;
    snapshots=await Promise.all([host,mate].map(user=>squad.buildSnapshot(session,user.id)));
  }finally{Date.now=clock;}
  const [one,two]=snapshots.map(s=>s.tigers.find(t=>t.id===attack.tigerId));
  assert(one.rush?.dodged);
  assert.equal(one.rush.landX,after.x);
  assert.deepEqual(one.rush,two.rush);
  for(const snap of snapshots){
    const remote=snap.players.find(p=>p.userId===host.id);
    assert.deepEqual(encounters.rollPose(remote,after.lastRollAt+210),encounters.rollPose(after,after.lastRollAt+210));
  }
  for(const elapsed of [120,330,580,820]){
    assert.deepEqual(encounters.rushFrame(one.rush,one,one.rush.at+elapsed),
      encounters.rushFrame(two.rush,two,one.rush.at+elapsed));
  }
});
test('rush passes a vacated target, plants paws, tracks the player and expires without simulation changes',()=>{
 const cat={id:3,x:120,y:170,hp:100};
 const a={kind:'charge',tigerId:3,tigerX:120,tigerY:170,x:210,y:170,runId:'r',startedAt:1,resolveAt:1100};
 const me={x:285,y:170},event=encounters.rushEvent(a,me,980,'r',true);
 const sample=ms=>encounters.rushFrame(event,cat,980+ms);
 assert.equal(sample(0).x,cat.x);
 assert(sample(245).x>a.x);
 assert(Math.abs(sample(245).y-me.y)>30);
 assert(sample(380).brake>.95);
 assert(Math.abs(sample(480).look)>Math.abs(sample(480).heading));
 assert(sample(560).x>sample(300).x);
 assert(Math.abs(sample(750).heading-Math.atan2(me.y-sample(750).y,me.x-sample(750).x))<.01);
 assert.equal(sample(1050),null);
 assert.equal(encounters.rushEvent(a,me,300,'r',true),null);
 assert.equal(encounters.rushEvent(a,me,980,'other',true),null);
 assert.equal(encounters.rushFrame(event,{...cat,defeated:true},1020),null);
 assert.equal(encounters.rushFrame(event,{...cat,lastRubberHitAt:660},1020),null);
 assert.deepEqual(cat,{id:3,x:120,y:170,hp:100});
});

test("Story, Arcade and Survival roll through the shared warning without changing the old attack or the tiger",()=>{
  const fs=require("node:fs"),vm=require("node:vm");
  const source=fs.readFileSync('game.js','utf8');
  const start=source.indexOf('const soloRushes=new WeakMap()');
  const script=source.slice(start,source.indexOf('\n}',source.indexOf('function rollDodge()',start))+2);
  const quiet=()=>{};
  for(const mode of ['Story','Arcade','Survival']){
    const cat={id:6,x:100,y:200,alive:true,hp:150};
    const me={x:175,y:200,step:0};
    const aim={kind:'charge',startedAt:80,resolveAt:1240,x:175,y:200,tigerX:100,tigerY:200};
    cat._battleAttack=aim;
    const S={mode,me,tigers:[cat],inBattle:true,hp:90,armor:20};
    const c={TigerEncounters:encounters,S,Date:{now:()=>1000},Math,ROLL_INVULN_MS:520,ROLL_ANIM_MS:420,ROLL_TRAVEL_DIST:92,
       activeTiger:()=>cat,rollCooldownLeftMs:()=>0,tryMoveEntity:(p,x,y)=>Object.assign(p,{x,y}),
       window:{TigerEngagement:{roll:()=>({escape:false}),ROLL_RECOVERY_MS:2800}},
       setBattleMsg:quiet,emitCombatParticles:quiet,save:quiet,renderCombatControls:quiet,sfx:quiet,hapticImpact:quiet};
    vm.runInNewContext(script,c);
    c.rollDodge();
    assert(c.soloRushPose(cat,1290).x>aim.x,mode);
    assert.equal(cat.x,100);
    assert.equal(S.hp,90);assert.equal(S.armor,20);
    assert.equal(cat._battleAttack,aim);
    assert.equal(c.soloRushPose(cat,2200),null);
  }
});

test('timing, interruption and other room guards suppress false misses and stale animations',()=>{
  const target={x:140,y:75},cat={id:'boss',x:60,y:76,hp:400};
  const attack=encounters.beginAttack(cat,{...target,userId:5},5000,false,'room');
  attack.kind="charge";
  const contact=encounters.rushEvent(attack,target,6000,'room',false);
  const players=[{lastTigerRush:contact}];
  assert.equal(encounters.latestRush(players,cat.id,'room',7050),null);
  assert.equal(encounters.latestRush(players,cat.id,'other',6050),null);
  assert.equal(encounters.latestRush(players,'other','room',6050),null);
  assert.equal(encounters.rushFrame(contact,cat,6380).turn,0);
  assert(encounters.rushFrame(contact,cat,6400).x<target.x);
  assert.equal(encounters.rushFrame(contact,{...cat,captured:true},6400),null);
  assert.equal(encounters.rushFrame(contact,{...cat,holdUntil:6600},6400),null);
  assert.equal(encounters.rushEvent({...attack,kind:"bite"},target,6000,"room",true),null);
  const jump=encounters.rushEvent({...attack,kind:"pounce"},target,6000,"room",true);
  assert(encounters.rushFrame(jump,cat,6130).lift>.9);
});

for(const [index,kind] of ['claw','bite'].entries()){
 test('two squad members see the same '+kind+' hit on the correct player and no contact after rolling',async()=>{
  for(const key of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'])process.env[key]='';
  const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
  const host={id:9886801+index*3,first_name:'Encounter Host'},mate={id:9886802+index*3,first_name:'Encounter Mate'};
  let session=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
  session=await squad.joinSession(session.code,mate);session=await squad.applyAction(session,host,'start');
  const initial=await squad.buildSnapshot(session,host.id),tiger=initial.tigers[0],key=`live_squad_player_${session.code}_${host.id}`;

  const seeded=await store.getState(key);
  await store.setState(key,{...seeded,x:tiger.x+31,y:tiger.y,tigerHits:index*2,lastHazardAt:0,lastRollAt:0});
  await squad.updateOwnPresence(session,host,{});
  const player=await store.getState(key),attack=player.pendingTigerAttack;
  assert.equal(attack?.kind,kind);

  const clock=Date.now;
  try{
    Date.now=()=>attack.resolveAt+12;
    await squad.updateOwnPresence(session,host,{});
    const after=await store.getState(key);
    assert.equal(after.lastTigerContact.kind,kind);
    assert.equal(after.lastTigerContact.targetUserId,host.id);
    assert(after.hp<player.hp||after.armor<player.armor);
    const applied=after.hp+after.armor;
    Date.now=()=>attack.resolveAt+175;
    await squad.updateOwnPresence(session,host,{});
    const snapshots=await Promise.all([host,mate].map(u=>squad.buildSnapshot(session,u.id)));
    const poses=snapshots.map(snap=>{
      const cat=snap.tigers.find(t=>t.id===attack.tigerId);
      const victim=snap.players.find(p=>p.userId===host.id);
      assert.equal(victim.hp+victim.armor,applied);
      assert.equal(cat.contact.targetUserId,host.id);
      const frame=encounters.contactFrame(cat.contact,cat,victim,snap.serverNow);
      assert(frame.touch>.99);
      assert.equal(encounters.contactFrame(cat.contact,cat,snap.players.find(p=>p.userId===mate.id),snap.serverNow),null);
      return frame;
    });
    assert.deepEqual(poses[0],poses[1]);
    Date.now=()=>attack.resolveAt+1500;
    const next=await store.getState(key);
    const pending={...attack,startedAt:Date.now()-750,resolveAt:Date.now()+250};
    await store.setState(key,{...next,lastRollAt:0,pendingTigerAttack:pending});
    await squad.applyAction(session,host,'roll',{face:0});
    for(const u of [host,mate]){
      const snap=await squad.buildSnapshot(session,u.id);
      const cat=snap.tigers.find(t=>t.id===attack.tigerId);
      assert.equal(cat.contact,null);
    }
  }finally{Date.now=clock;}
 });
}
test('a bite engages the sleeve, closes and withdraws while a claw crosses the armor',()=>{
 const cat={id:'orange',hp:100,x:35,y:94},victim={userId:17,x:131,y:96};
 for(const kind of ['claw','bite']){
   const a={...encounters.beginAttack(cat,victim,1000,false,'run'),kind};
   const cue=encounters.contactEvent(a,victim,2000,'run');
   assert.equal(encounters.contactFrame(a,cat,victim,1900).touch,0);
   assert.equal(encounters.contactFrame(a,cat,victim,2010),null);
   assert.equal(encounters.contactEvent(a,victim,2000,'wrong run'),null);
   const pose=age=>encounters.contactFrame(cue,cat,victim,2000+age);
   assert(pose(135).touch>.95);
   if(kind==='bite'){
     assert(pose(65).jaw>pose(180).jaw);
     assert(pose(275).neck<pose(110).neck);
     assert(pose(395).jaw>pose(185).jaw);
   }else{
     assert(pose(115).swipe<pose(170).swipe);
     assert(pose(260).touch===0);
   }
   assert.equal(pose(900),null);
   assert.equal(encounters.contactFrame(cue,{...cat,defeated:true},victim,2150),null);
   assert.equal(encounters.contactFrame(cue,{...cat,lastRubberHitAt:1700},victim,2150),null);
   assert.equal(encounters.contactFrame(cue,cat,{...victim,lastRollAt:2100},2150),null);
 }
});

test('Story, Arcade and Survival animate queued hits and stop the reaction on a fresh roll',()=>{
  const source=require('node:fs').readFileSync('game.js','utf8');
  const script=source.slice(source.indexOf('const soloImpacts=new WeakMap()'),source.indexOf('const soloRushes=new WeakMap()'))+
    source.slice(source.indexOf('function tigerTurn('),source.indexOf('function combatTick()'));
  const quiet=()=>{};
  for(const mode of ['Story','Arcade','Survival'])for(let level=1;level<=100;level++){
    const S={mode,level,_missionRunId:mode+level,inBattle:true,me:{x:100,y:80},hp:100,armor:80,aggro:0,stamina:100};
    const t={id:8,x:25,y:76,alive:true,hp:100};
    let now=10000;
    const c={S,TigerEncounters:encounters,Date:{now:()=>now},keepBattleTigerBesidePlayer:quiet,
      dist:(x,y,u,v)=>Math.hypot(x-u,y-v),isBossTiger:()=>false,shieldActiveNow:()=>false,
      carcassDifficulty:()=>1,tigerPersonalityProfile:()=>({}),rand:()=>10,tigerDamageScale:()=>1,
      livingWorldPlayerDamageReduction:()=>0,worldEventMotionMods:()=>({}),liveOpsMissionModifierValue:()=>1,
      clamp:(x,l,h)=>Math.max(l,Math.min(h,x)),missionShelterDamage:x=>x,applyPlayerDamage:d=>S.armor-=d,
      setBattleMsg:quiet,setTigerIntent:quiet,triggerPhase18TigerMoment:quiet,emitCombatParticles:quiet,
      emitCombatFx:quiet,emitDamagePopup:quiet,triggerCombatInteraction:quiet,
      applyCombatKnockback(actor,x,y,n){
        const direction=Math.atan2(actor.y-y,actor.x-x);
        actor.x+=n*Math.cos(direction);
        actor.y+=n*Math.sin(direction);
      },
      updateBattleButtons:quiet,updateAttackButton:quiet,renderBattleStatus:quiet};
    require('node:vm').runInNewContext(script,c);
    for(const kind of ['claw','bite','pounce','charge']){
      c.tigerTurn(t,false,{maxRange:200});
      const attack=t._battleAttack;
      assert.equal(attack.kind,kind);
      if(kind==='claw'||kind==='bite')assert.equal(c.soloContactPose(t,attack.resolveAt-80,1).kind,kind);
      now=attack.resolveAt;
      t._battleAttack=null;
      c.tigerTurn(t,false,{aim:attack,resolving:true,kind:attack.combatKind});
      const pose=c.soloImpactPose(now+135);
      const displacement=(S.me.x-attack.x)*Math.cos(pose.heading)+(S.me.y-attack.y)*Math.sin(pose.heading);
      assert(Math.abs(displacement-encounters.impactDistance(kind))<.001);
      assert.equal(pose.kind,kind);
      assert.equal(pose.progress>0,true);
      assert.equal(c.soloImpactPose(now+620).progress,1);
      if(kind==='claw'||kind==='bite')assert(c.soloContactPose(t,now+135,1).touch>.99,mode);
      if(kind==='bite')assert.equal(S.armor,60);
      S.rollAnimStart=now+150;
      assert.equal(c.soloImpactPose(now+160),null);
      assert.equal(c.soloContactPose(t,now+160,1),null);
      now+=1600;
    }
    assert(S.armor<60);
  }
});
