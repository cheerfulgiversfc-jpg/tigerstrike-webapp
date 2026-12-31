const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
for(const env of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'])process.env[env]='';
const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
let id=9976110;
async function room(mode='shared-story',reverse=false,level=1){
  const host={id:++id,first_name:'Reed'},guest={id:++id,first_name:'Amber'};
  const [victim,helper]=reverse?[guest,host]:[host,guest];
  const crisis=require('./post-campaign').CRISIS_TYPES.find(c=>c.coopLaunchType===mode);
  const postCampaignOperation=crisis&&{typeId:crisis.id,districtId:'river_gate',missionLevel:1,cycle:77,runId:'POST-77-'+crisis.id+'-river_gate'};
  let session=await squad.createSession(host,{launchType:mode,storyMissionLevel:level,expeditionRoute:'clinic',postCampaignOperation});
  session=await squad.joinSession(session.code,guest);
  if(session.expedition)for(const user of [host,guest])await squad.applyAction(session,user,"ready",{ready:true,readyRevision:session.readyRevision});
  if(crisis)for(const user of [host,guest])session=await squad.applyAction(session,user,'vote',{optionId:session.crisisVote.options[0].id});
  session=await squad.applyAction(session,host,'start');
  const key=user=>'live_squad_player_'+session.code+'_'+user.id;
  const view=user=>squad.buildSnapshot(session,user.id);
  const tiger=(await view(host)).tigers.find(t=>t.faction!=='government');
  const read=user=>store.getState(key(user));
  async function change(user,patch){await store.setState(key(user),{...await read(user),...patch});}
  const point={x:tiger.x+21,y:tiger.y};
  await change(victim,{...point,tigerHits:1,lastHazardAt:0,lastPinAt:0});
  await change(helper,{...point,x:point.x+35});
  await squad.updateOwnPresence(session,victim,{});
  const attack=(await read(victim)).pendingTigerAttack;
  assert.equal(attack?.kind,'pounce');
  const clock=Date.now;
  try{
    Date.now=()=>attack.resolveAt+15;
    await squad.updateOwnPresence(session,victim,{});
  }finally{Date.now=clock;}
  const pin=(await read(victim)).tigerPin;
  assert(pin?.id);
  const assist=(patch={})=>squad.applyAction(session,helper,'pin-assist',{targetUserId:victim.id,pinId:pin.id,...patch});
  return {session,victim,helper,pin,read,change,assist,point,view};
}
for(const reverse of [false,true])test((reverse?'host':'guest')+' can pull the tiger off the other player',async()=>{
  const {session,victim,helper,pin,read,view,assist}=await room('shared-story',reverse);
  const first=await read(victim);
  await squad.updateOwnPresence(session,victim,{pinReady:pin.id,pinStep:1});
  await squad.updateOwnPresence(session,victim,{pinReady:pin.id,pinStep:2});
  for(const user of [victim,helper]){
    const other=(await view(user)).players.find(p=>p.userId===victim.id);
    assert.equal(other.tigerPin.step,2);assert.equal(other.tigerPin.id,pin.id);
    assert.equal(other.tigerPin.tigerId,pin.tigerId);
  }
  await assist();
  for(const user of [victim,helper]){
    const saved=(await view(user)).players.find(p=>p.userId===victim.id);
    assert.equal(saved.tigerPin,null);assert.equal(saved.pinResult.kind,'assisted');
    assert.equal(saved.pinResult.helperId,helper.id);
  }
  await squad.updateOwnPresence(session,victim,{});
  const after=await read(victim);
  assert.equal(after.tigerPin,null);assert.equal(after.armor,first.armor);assert.equal(after.hp,first.hp);
});
test('stale pins, self, distant, downed or pinned helpers cannot interrupt',async()=>{
  const {session,victim,helper,pin,change,assist,point}=await room();
  await assert.rejects(assist({pinId:'old'}));
  await assert.rejects(assist({targetUserId:helper.id}));
  await assert.rejects(assist({targetUserId:1}));
  await change(helper,{x:point.x+110});await assert.rejects(assist());
  await change(helper,{...point,downed:true});await assert.rejects(assist());
  await change(helper,{downed:false,tigerPin:{...pin,id:'other'}});await assert.rejects(assist());
  await change(helper,{tigerPin:null});
  await change(victim,{tigerPin:{...pin,until:Date.now()-1}});await assert.rejects(assist());
});
test('simultaneous self escape and teammate intervention produce one shared outcome',async()=>{
  const {session,victim,helper,pin,read,assist,view}=await room();
  const before=await read(victim);
  const patch={pinReady:pin.id,escapeId:pin.id,commands:'block,push,roll'};
  const [help,escape]=await Promise.allSettled([assist(),squad.updateOwnPresence(session,victim,patch)]);
  assert.equal(escape.status,'fulfilled');
  await squad.updateOwnPresence(session,victim,patch);
  const outcome=help.status==='fulfilled'?'assisted':'escaped';
  for(const user of [helper,victim]){
    const p=(await view(user)).players.find(p=>p.userId===victim.id);
    assert.equal(p.pinResult.kind,outcome);assert.equal(p.tigerPin,null);
    assert.equal(p.hp,before.hp);assert.equal(p.armor,before.armor);
  }
});

test('partner view uses the pinned soldier and tiger, and follows the same guard, push and escape',()=>{
  const actors=[],cats=[];
  const window={TigerStrikeBattlefieldRenderer:{
    drawSoldier(c,p,opts){actors.push({id:p.userId,...opts.pinPose});},
    drawTiger(c,t,opts){cats.push({id:t.id,...opts.pinPose});}
  }};
  const context={window};
  vm.runInNewContext(fs.readFileSync('tiger-pin.js','utf8'),context);
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??(()=>{})});
  const tiger={id:'fang'},target={userId:7,x:200,y:300};
  for(const step of [0,1,2]){
    const pin={id:'match',tigerId:'fang',at:500,step,stepAt:1350};
    window.TigerPin.drawPartner(ctx,tiger,{...target,tigerPin:pin},1800);
  }
  assert.equal(actors[0].id,7);assert.equal(cats[0].id,'fang');
  assert(actors[0].angle>1.45);
  assert(actors[1].guard>actors[0].guard);
  assert(actors[2].push>actors[1].push);
  assert(cats[2].lean<cats[1].lean);
  window.TigerPin.drawPartner(ctx,tiger,{...target,pinResult:{at:1900,kind:'assisted'}},2680);
  assert(actors.at(-1).angle>5.9);
  assert.equal(window.TigerPin.owner,undefined);
});

test('partner rescue follows the shared session path for all active two-player mission families',async()=>{
  process.env.TS_RESCUE_EVENT_TEST_MEMORY='1';
  await require('./api/_lib/rescue-event-schedule').set('resume');
  const modes=['monsoon-rescue','live-squad','tiger-den','village-siege','convoy-rescue','alpha-hunt','storm-extraction','endless-survival','expedition-squad',...squad.POST_CAMPAIGN_LAUNCH_TYPES];
  for(const mode of modes){
    const {assist,view,victim,helper,session}=await room(mode);
    assert.equal(session.launchType,mode);
    await assist();
    const team=(await view(helper)).players;
    assert.equal(team.find(p=>p.userId===victim.id).pinResult?.kind,'assisted',mode);
  }
});
test('Story 1–100 keeps the partner intervention available with either leader or guest pinned',async()=>{
  for(let level=1;level<=100;level++){
    const {session,victim,helper,assist,view}=await room('shared-story',level%2===0,level);
    assert.equal(session.storyMissionLevel,level);
    await assist();
    const p=(await view(helper)).players.find(p=>p.userId===victim.id);
    assert.equal(p.pinResult?.kind,'assisted','story '+level);
  }
});
test('a missed window applies the bite only once after reconnect and never accepts a late rescue',async()=>{
  const {session,victim,pin,change,read,assist,view}=await room();
  const before=await read(victim);
  await change(victim,{tigerPin:{...pin,until:Date.now()-1}});
  await squad.updateOwnPresence(session,victim,{});
  const after=await read(victim);
  assert.equal(after.pinResult.kind,'bite');
  assert.equal(after.tigerPin,null);
  assert.equal(before.armor+before.hp-after.armor-after.hp,pin.damage);
  await assert.rejects(assist());
  await squad.updateOwnPresence(session,victim,{});
  const p=(await view(victim)).players.find(p=>p.userId===victim.id);
  assert.equal(after.armor,p.armor);assert.equal(after.hp,p.hp);
});

test('remote HUD keeps movement available, enables assistance in reach, and rejects a changed pin after sync',async()=>{
  const src=fs.readFileSync('squad-coop.js','utf8');
  const code=src.slice(src.indexOf('  let shownPin='),src.indexOf('  function applySnapshot('));
  const me={userId:10,x:0,y:0,hp:90};
  const partner={userId:11,x:225,y:0,tigerPin:{id:'pin-1',at:500,until:4900,tigerId:'enemy',step:0}};
  const state={local:me,open:true,snapshot:{status:'active',players:[me,partner],serverNow:1700,tigers:[{id:'enemy'}]},snapshotReceivedAt:500};
  const button={},timer={},calls=[],poses=[];
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??(()=>{})});
  const panel={dataset:{},querySelector:q=>q==='button'?button:q==='span'?timer:{getContext:()=>ctx}};
  const window={TigerPin:{drawPartner:(c,t,p)=>poses.push([t.id,p.userId])}};
  let afterSync=()=>{};
  const env={window,state,performance:{now:()=>500},$:()=>panel,localSnapshotPlayer:()=>me,remoteSnapshotPlayer:()=>partner,
    setMessage:()=>{},distance:(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),sync:async()=>afterSync(),
    api:async(op,data)=>calls.push([op,data.pinId,data.targetUserId])};
  vm.runInNewContext(code,env);
  const render=()=>env.drawPartnerPin(ctx,state.snapshot,1700,[{p:partner,draw:partner}]);
  render();
  assert.equal(button.disabled,true);assert.match(button.textContent,/Move closer/);
  assert.deepEqual(poses,[['enemy',11],['enemy',11]]);
  me.x=117;render();assert.equal(button.disabled,false);
  assert.equal(button.textContent,'Save teammate');
  await Promise.all([env.savePartner('pin-1'),env.savePartner('pin-1')]);
  assert.deepEqual(calls,[['pin-assist','pin-1',11]]);
  afterSync=()=>{partner.tigerPin=null;};
  await env.savePartner('pin-1');render();
  assert.equal(panel.hidden,true);assert.equal(calls.length,1);
});

test('assisted victim sees the teammate and gets no bite or automatic escape submission',()=>{
  let clock=0,frame,timeout;
  const actors=[],submissions=[],finished=[],buttons=Array.from({length:3},()=>({style:{}}));
  const title={style:{},firstChild:{nodeValue:''}},timer={parentElement:title};
  const box={style:{},showModal(){},close(){},remove(){},querySelectorAll:()=>buttons,
    querySelector:q=>q==='span'?timer:{getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})}};
  const window={addEventListener(){},removeEventListener(){},TigerStrikeBattlefieldRenderer:{
    drawTiger(){},drawSoldier(ctx,p,opts){actors.push(p.userId);}
  }};
  const c={window,document:{createElement:()=>box,body:{append(){}}},performance:{now:()=>clock},
    navigator:{},requestAnimationFrame:fn=>{frame=fn},cancelAnimationFrame(){},setTimeout:fn=>{timeout=fn},clearTimeout(){}};
  vm.runInNewContext(fs.readFileSync('tiger-pin.js','utf8'),c);
  const pin=window.TigerPin;
  assert(pin.show('squad',{id:'cat'},{userId:1},ok=>finished.push(ok),()=>{},ok=>submissions.push(ok)));
  frame();clock=900;frame();clock+=20;frame();
  pin.assisted({userId:2});
  clock+=350;frame();
  assert.match(title.firstChild.nodeValue,/SAVED/);
  assert(actors.includes(2));
  assert(buttons.every(b=>b.disabled));
  clock+=600;frame();timeout();
  assert.deepEqual(submissions,[]);assert.deepEqual(finished,[true]);assert.equal(pin.owner,undefined);
});
