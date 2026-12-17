const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./qa/solo-objective-harness');
test('all 100 Solo missions can engage every real map objective, dispatch extraction, complete, and advance without a restart',()=>{
 for(let level=1;level<=100;level++){
  const h=create(level),{c,S,spec}=h;
  assert(spec.captures<=spec.tigers,`Mission ${level}: enough capturable targets`);
  for(const point of c.ensureMissionMapTruthInteractables()){
   c.checkMissionComplete();assert.equal(S.missionEnded,undefined,`Mission ${level}: cannot bypass unfinished locations`);
   S.me.x=point.x;S.me.y=point.y;c.renderMissionInteractionButton();assert.equal(h.button.disabled,false,`Mission ${level}: ${point.label} has a usable action`);
   assert(h.button['aria-label'].includes(point.label));c.useNearestCache();assert(c.ensureMissionMapTruthProgress().engagedIds.includes(point.missionTruthId));
  }
  assert.equal(c.missionMapTruthReady(),true);assert.equal(c.missionEntityStateInvalid(S),'',`Mission ${level}: cleared encounters survive integrity checking`);
  c.checkMissionComplete();assert(h.calls.includes('extract'),`Mission ${level}: extraction begins`);assert(!S.missionEnded);
  h.extraction.complete=true;c.checkMissionComplete();assert.equal(S.missionEnded,true,`Mission ${level}: mission completion`);assert.equal(h.ui.get('completeOverlay').style.display,'flex');
  c.startNextMission();assert.equal(S.storyLevel,Math.min(100,level+1));assert(h.calls.includes('deploy'));
 }
});
test('Mission 1 gate can be activated from the visible entrance, has priority over overlapping scenery, and cannot be activated remotely',()=>{
 const h=create(1),{c,S}=h,gate=c.ensureMissionMapTruthInteractables()[0];S.mapInteractables.unshift({kind:'cache',x:gate.x,y:gate.y,r:22,uses:1});
 assert.equal(c.findInteractableAt(gate.x+54,gate.y).missionTruthId,gate.missionTruthId);
 S.me={x:gate.x+105,y:gate.y};assert.equal(c.activateMissionMapTruthInteractable(gate),false);assert(!c.missionMapTruthReady());
 S.me={x:gate.x+54,y:gate.y};c.renderMissionInteractionButton();assert.equal(h.button.label.textContent,'Open Gate');c.useNearestCache();assert(c.missionMapTruthReady());assert.equal(S.mapInteractables[0].uses,1,'supplies are not consumed instead of the mission action');
});
test('older saves recover missing required objects, preserve visited objectives, and never grant completion merely by visiting the marker',()=>{
 const h=create(31),{c,S}=h,points=c.ensureMissionMapTruthInteractables();assert.equal(points.length,4);S.me={...points[0]};assert(!c.missionMapTruthReady());c.useNearestCache();
 S.mapInteractables=[];const recovered=c.ensureMissionMapTruthInteractables();assert.equal(recovered.length,4);assert.equal(recovered[0].uses,0);assert.equal(recovered[1].uses,1);assert.equal(c.missionMapTruthPending().length,3);
 for(const flag of ['paused','inBattle','missionEnded','gameOver']){S[flag]=true;S.me={...recovered[1]};c.renderMissionInteractionButton();assert(h.button.disabled);assert.equal(c.useMissionMapTruthObjective(),false);S[flag]=false;}
});
test('cleared Story and Arcade fights remain valid while malformed encounters and missing evacuation still fail integrity checks',()=>{
 const {c,S}=create(98);assert.equal(c.missionEntityStateInvalid(S),'');S.mode='Arcade';assert.equal(c.missionEntityStateInvalid(S),'');S.evacZone=null;assert.equal(c.missionEntityStateInvalid(S),'evac-invalid');S.evacZone={x:300,y:300,r:80};S.tigers[0].hp=NaN;assert.equal(c.missionEntityStateInvalid(S),'tigers-invalid');
});
test('all 100 authoritative Co-op Story missions can finish their checkpoints, credit both soldiers once, and unlock the next mission',async()=>{
 const server=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');assert.equal(store.storageMode(),'memory','audit must never write production state');
 for(let level=1;level<=100;level++){
  const host={id:11000000+level*2,first_name:'Audit Captain'},mate={id:11000001+level*2,first_name:'Audit Partner'};
  let room=await server.createSession(host,{launchType:'shared-story',storyMissionLevel:level});room=await server.joinSession(room.code,mate);room=await server.applyAction(room,host,'start');
  let snap=await server.buildSnapshot(room,host.id);
  assert(snap.trailGates.length>0&&snap.fieldCrate,`Mission ${level}: gates and supplies are available`);
  assert.equal(!!snap.shelter,snap.mission.rescueRequired>0,`Mission ${level}: shelter availability matches the rescue objective`);
  if(snap.shelter){
    const ground=require('./civilian-rescue').shelterGround(snap.shelter);
    assert(!snap.waterZones.some(zone=>require('./water-terrain').overlaps(zone,ground,14)),`Mission ${level}: shelter and doorway are on dry ground`);
  }
  const users=[host,mate],key=u=>`live_squad_player_${room.code}_${u.id}`;
  const patch=async(u,point,extra={})=>store.setState(key(u),{...await store.getState(key(u)),...point,...extra,lastSeenAt:Date.now()});
  // Resolved combat and civilian escort fixtures isolate the mission's actual
  // completion, checkpoint, claim and progression paths from combat balance.
  for(const u of users)await patch(u,snap.players.find(p=>p.userId===u.id),{capturedIds:u===host?snap.tigers.map(t=>t.id):[],rescuedIds:snap.civilians.map(c=>c.id),securedCivilianIds:snap.civilians.map(c=>c.id)});
  for(const point of snap.checkpoints){
   assert(!point.manual,`Mission ${level}: authored Shared Story checkpoints use proximity`);
   for(const u of users){await patch(u,point);await server.updateOwnPresence(room,u,{x:point.x,y:point.y});}
  }
  const landingId=require('./mission-map-truth').helicopterLandingId(level);
  if(landingId){
   const pad=snap.mapTruthLandmarks.find(p=>p.id===landingId);
   assert.deepEqual([snap.extraction.x,snap.extraction.y],[pad.x,pad.y]);
   for(const u of users)await patch(u,{x:4180,y:1871});
   const oldPickup=await server.buildSnapshot(await server.readSession(room.code),host.id);
   assert(oldPickup.objectivesReady);
   assert.equal(oldPickup.status,'active');
   assert.deepEqual(oldPickup.extractionReadyIds,[]);
   await patch(host,snap.extraction);
   const firstBoarded=await server.buildSnapshot(await server.readSession(room.code),host.id);
   assert.equal(firstBoarded.status,'active');
   assert.deepEqual(firstBoarded.extractionReadyIds,[host.id]);
  }
  for(const u of users)await patch(u,snap.extraction);
  snap=await server.buildSnapshot(await server.readSession(room.code),host.id);assert.equal(snap.status,'complete',`Mission ${level}: authoritative completion`);
  for(const u of users){
   const reward=await server.claimReward(await server.readSession(room.code),u);assert.equal(reward.storyProgress.unlockLevel,Math.min(100,level+1));
   const profile=await server.readCoopProfile(u),funds=profile.funds;assert(profile.unlockedStoryLevel>=Math.min(100,level+1));
   await server.claimReward(await server.readSession(room.code),u);assert.equal((await server.readCoopProfile(u)).funds,funds,`Mission ${level}: no duplicate reward`);
  }
  if(level<100){room=await server.applyAction(await server.readSession(room.code),host,'continue');assert.equal(room.storyMissionLevel,level+1);assert.deepEqual(room.memberIds,[host.id,mate.id]);}
 }
});

test('final objective guidance points to the active extraction vehicle rather than the earlier civilian safe zone',()=>{
 const {c,S}=create(98);c.missionMapTruthPending=()=>[];S.extractionSequence={active:true,complete:false,x:2200,y:2100,label:'River Extraction'};S.evacZone={x:400,y:300};c.currentModeMission=()=>({});c.window.TigerPlayerExperience=require('./player-experience');
 require('node:vm').runInContext(require('./qa/solo-objective-harness').fn('fieldNextObjective'),c);const target=c.fieldNextObjective();assert.equal(target.label,'River Extraction');assert.equal(target.x,2200);assert.equal(target.y,2100);
});
test('the real first-rescue victory card renders its next reward and next mission with the actual exported mastery API',()=>{
 const vm=require('node:vm'),debrief=require('./mission-debrief'),mastery=require('./mastery-rewards');
 class Node{constructor(tag){this.tag=tag;this.children=[];this.hidden=false;this.textContent='';}replaceChildren(){this.children=[];}append(...nodes){this.children.push(...nodes);}setAttribute(){}}
 const card=new Node('section'),book=debrief.record({}, {id:'gate-win',scope:'solo',missionKey:'Story:CAMPAIGN:1:1:',campaignLevel:1,mode:'Story',completed:true,durationMs:60000,civilianTotal:2,rescued:2,captures:1,kills:0,title:'Story 1'}).state;
 const before=JSON.stringify(book),c={S:{missionEnded:true,missionDebriefs:book},window:{TigerMasteryRewards:mastery,TigerMissionDebrief:debrief},document:{getElementById:()=>card,createElement:t=>new Node(t)}};
 vm.runInNewContext(require('./qa/solo-objective-harness').fn('renderRecruitVictoryCard'),c);c.renderRecruitVictoryCard();assert(!card.hidden);assert(card.children.some(n=>n.textContent.startsWith('Next reward:')));assert(card.children.some(n=>n.textContent.includes('Next: Story Mission 2.')));assert.equal(JSON.stringify(book),before);
});

for(const level of [29,58,87,97])test(`Mission ${level} routes civilian pickup and the soldier hold to the same marked helicopter in Solo`,()=>{
 const {c,S,extraction}=create(level),vm=require('node:vm'),{fn}=require('./qa/solo-objective-harness');
 Object.assign(c,{ensureMapObstacleCache(){},findNearestOpenPoint:(x,y)=>({x,y}),
  activeWorldEvent:()=>({type:'flooded_route'}),triggerCinematicCameraCue(){},
  evacRouteDefForKey:key=>({key,vehicle:key})});
 c.window.TigerExtractionGeometry=require('./extraction-geometry');
 for(const name of ['markedHelicopterMission','declaredEvacRouteKey','normalizeEvacRouteKeyForTerrain','chooseRealEvacRouteDef','extractionSequencePlacement','placeRealEvacRoute','extractionSequenceTick','drawFieldObjectiveBeacons']){
  vm.runInContext(fn(name),c);
 }
 const definition=c.chooseRealEvacRouteDef(),pickup=c.placeRealEvacRoute(definition),pad=c.extractionSequencePlacement({key:'helicopter'});
 const authored=c.missionMapTruthScaled(S).landmarks.find(p=>p.id===c.window.TigerStrikeMissionMapTruth.helicopterLandingId(level));
 assert.equal(definition.key,'helicopter');
 assert.deepEqual([pickup.x,pickup.y,pickup.vehicleX,pickup.vehicleY],[authored.x,authored.y,authored.x,authored.y]);
 assert.deepEqual([pad.x,pad.y],[authored.x,authored.y]);
 S.me={x:4180,y:1871};
 const now=Date.now();
 Object.assign(extraction,{...pad,active:true,key:'helicopter',r:74,holdRequiredMs:18000,holdProgressMs:17500,
  lastTickAt:now-800,deadlineAt:now+90000,nextNoticeAt:now+90000,pursuitSpawned:true});
 c.extractionSequenceTick(now);
 assert(!extraction.playerBoarded);
 S.me={x:pad.x,y:pad.y};
 c.extractionSequenceTick(now+1000);
 assert(extraction.playerBoarded&&extraction.departing);

 const beacons=[];
 c.TigerStrikeBattlefieldRenderer={drawObjectiveBeacon:(_,beacon)=>beacons.push(beacon)};
 Object.assign(c,{ctx:{},cameraOffsetSnapshot:()=>({x:0,y:0}),cv:{width:640,height:480}});
 S.extractionSequence=extraction;
 S.evacZone={x:pad.x,y:pad.y,r:70};
 c.drawFieldObjectiveBeacons();
 assert(!beacons.some(beacon=>beacon.x===pad.x&&beacon.y===pad.y));
 extraction.active=false;
 c.drawFieldObjectiveBeacons();
 assert(beacons.some(beacon=>beacon.x===pad.x&&beacon.y===pad.y));
});
