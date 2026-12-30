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
