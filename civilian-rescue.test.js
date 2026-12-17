const test=require('node:test'),assert=require('node:assert/strict');
const rescue=require('./civilian-rescue');
test('escorts traverse the actual travelled corners instead of cutting diagonally',()=>{
  let state=rescue.start({x:0,y:0},{x:100,y:0},1000);
  state=rescue.advance(state,{x:100,y:100},1100);
  assert.equal(state.y,0);assert.equal(state.x,50);
  state=rescue.advance(state,{x:100,y:100},1300);
  assert.equal(state.x,100);assert.equal(state.y,50);
  state=rescue.advance(state,{x:100,y:100},1500);
  assert.equal(state.x,100);assert.equal(state.y,64);
});
test('injury, a downed escort and long offline gaps have bounded movement',()=>{
  const state=rescue.start({x:0,y:0},{x:1000,y:0},1000);
  assert.equal(rescue.advance(state,{x:1000,y:0},1200,{injured:true}).x,72);
  assert.equal(rescue.advance(state,{x:1000,y:0},1200,{paused:true}).x,0);
  assert.equal(rescue.advance(state,{x:1000,y:0},999999).x,500);
  assert.equal(state.x,0,'updates do not mutate the previous snapshot');
});
test('arrival walks into a real door, finishes once, and status respects ownership and injury',()=>{
  const event=rescue.arrival({x:100,y:200},{x:200,y:100},1000);
  assert.deepEqual(rescue.arrivalFrame(event,2000),{x:150,y:150,alpha:1,done:false,progress:.5});
  assert.equal(rescue.arrivalFrame(event,3000).done,true);
  assert.equal(rescue.arrivalFrame(null),null);
  assert.equal(rescue.status({following:true,followingUserId:1},1),'Following you');
  assert.equal(rescue.status({following:true,followingUserId:2},1),'Following teammate');
  assert.equal(rescue.status({following:true,injured:true},1),'Injured • Following you');
  assert.equal(rescue.status({secured:true,injured:true},1),'Safely rescued');
});
test('co-op persists an escort route through reconnect and does not expose it as client input',async()=>{
  for(const key of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'])process.env[key]='';
  const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
  const host={id:9811801,first_name:'Rescuer'},mate={id:9811802,first_name:'Partner'};
  let room=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
  room=await squad.joinSession(room.code,mate);room=await squad.applyAction(room,host,'start');
  const snap=await squad.buildSnapshot(room,host.id),civilian=snap.civilians[0],key=`live_squad_player_${room.code}_${host.id}`;
  let player=await store.getState(key);
  await store.setState(key,{...player,x:civilian.x,y:civilian.y});
  await squad.applyAction(room,host,'rescue',{civilianId:civilian.id});
  player=await store.getState(key);
  const pickup=player.civilianEscorts[civilian.id].rescueAssistAt;
  assert(pickup>0);
  const route={...rescue.start(civilian,{x:civilian.x+100,y:civilian.y},Date.now()-200),rescueAssistAt:pickup};
  await store.setState(key,{...player,x:civilian.x+100,y:civilian.y+100,civilianEscorts:{[civilian.id]:route}});
  await squad.updateOwnPresence(room,host,{civilianEscorts:{}});
  player=await store.getState(key);
  assert(player.civilianEscorts[civilian.id].x>civilian.x);
  room=await squad.joinSession(room.code,host);
  const restored=await squad.buildSnapshot(room,mate.id),follower=restored.civilians.find(c=>c.id===civilian.id);
  assert.equal(follower.followingUserId,host.id);
  assert.equal(follower.x,player.civilianEscorts[civilian.id].x);
  assert.equal(follower.rescueAssistAt,pickup);
  assert.equal(rescue.status(follower,mate.id),'Following teammate');
});

test('help-up poses use an injured follower, a nearby rescuer and the recorded pickup time',()=>{
  const follower=Object.freeze({x:135,y:100,following:true,injured:true,rescueAssistAt:1000});
  const leader=Object.freeze({x:100,y:100});
  const reach=rescue.assistPose(follower,leader,1320);
  assert(reach.reach>.6);
  assert(rescue.assistPose(follower,leader,1790).rise>reach.rise);
  assert.equal(rescue.assistPose(follower,leader,2151),null);
  assert.equal(rescue.assistPose(follower,{...leader,x:0},1320),null);
  assert.equal(rescue.assistPose(follower,{...leader,downed:true},1320),null);
  assert.equal(rescue.assistPose({...follower,secured:true},leader,1320),null);
  assert.equal(rescue.assistPose({...follower,injured:false},leader,1320),null);
  assert.equal(rescue.assistPose({...follower,rescueAssistAt:0},leader,1320),null);
  assert.deepEqual(rescue.nearestAssist([follower],leader,1320,c=>c===follower),reach);
  assert.equal(rescue.nearestAssist([follower],leader,1320,()=>false),null);
});

test('boat boarding slots stagger inside the authoritative hold',()=>{
  assert.equal(rescue.boardingProgress(0,8000,0,3),0);
  assert(rescue.boardingProgress(600,8000,0,3)>0);
  assert.equal(rescue.boardingProgress(600,8000,2,3),0);
  for(let i=0;i<8;i++)assert.equal(rescue.boardingProgress(8000,8000,i,8),1);
});

test('assisted walking pairs only a nearby injured civilian and their owning soldier',()=>{
  const leader=Object.freeze({x:150,y:100,userId:1});
  const follower=Object.freeze({id:'injured',x:112,y:106,following:true,followingUserId:1,injured:true,rescueAssistAt:1000});
  const other={...follower,id:'teammates',x:120,followingUserId:2};
  const owns=c=>c.followingUserId===leader.userId;
  const pair=(civilians=[follower],options={})=>rescue.supportPair(civilians,leader,2250,{owns,pace:.7,phase:2,...options});
  const active=pair([other,{...follower,id:'distant',x:40},follower]);
  assert.deepEqual(active,{id:follower.id,soldier:{weight:1,pace:.7,phase:2,dx:-38,dy:6},
    civilian:{weight:1,pace:.7,phase:2,dx:38,dy:-6}});
  assert.equal(pair(undefined,{release:true}),null);
  assert.deepEqual(pair(),active);
  assert.equal(pair(undefined,{canReach:()=>false}),null);
  assert.equal(pair([other]),null);
  assert.equal(pair([{...follower,injured:false}]),null);
  assert.equal(pair([{...follower,secured:true}]),null);
  assert.equal(pair([{...follower,fleeUntil:2400}]),null);
  assert.equal(rescue.supportPair([follower],leader,1300,{owns}),null);
  assert.equal(rescue.supportPair([follower],{...leader,downed:true},2250,{owns}),null);
});

test('only confirmed shelter arrivals settle or sit, on a separate clock from transport',()=>{
  const event=Object.freeze(rescue.arrival({x:60,y:210},{x:120,y:140},1000));
  const injured=Object.freeze({id:'injured',injured:true,secured:true});
  const healthy=Object.freeze({id:'healthy',evac:true});
  assert.equal(rescue.shelterFrame(event,{following:true},2000),null);
  assert.equal(rescue.shelterFrame(event,{...injured,dead:true},2000),null);
  assert.deepEqual([rescue.shelterFrame(event,injured,1000).x,rescue.shelterFrame(event,injured,1000).y],[60,210]);
  const approaching=rescue.shelterFrame(event,injured,1900);
  assert(approaching.blend>0);
  assert.equal(approaching.seatBlend,0);
  const seated=rescue.shelterFrame(event,injured,3100);
  assert.equal(seated.seatBlend,1);
  assert.equal(seated.blend,0);
  assert.equal(seated.done,false);
  assert.equal(rescue.shelterFrame(event,healthy,3000).seatBlend,0);
  assert(rescue.shelterFrame(event,healthy,2800).relief>0);
  assert.equal(rescue.arrivalFrame(event,3000).done,true);
  assert.equal(rescue.shelterFrame(event,injured,4010).done,true);
});

test('transport departure closes the door after the last passenger and before movement',()=>{
  for(const size of [1,3,10]){
    assert.equal(rescue.transportDepartureFrame(.1,0,size).open,0);
    assert.deepEqual(rescue.transportDepartureFrame(.52,size-1,size),{travel:0,open:1,boarding:1});
    assert.deepEqual(rescue.transportDepartureFrame(.65,size-1,size),{travel:0,open:0,boarding:1});
    assert.deepEqual(rescue.transportDepartureFrame(1,size-1,size),{travel:1,open:0,boarding:1});
  }
});

test('expression points toward an active attacker and never toward a body or cage',()=>{
  const civ=Object.freeze({id:4,x:200,y:100,hp:70});
  const nearest=Object.freeze({id:'near',x:240,y:120,hp:90});
  const pounce=Object.freeze({id:'pounce',x:78,y:150,hp:50,
    _fieldPounceTargetKind:'civilian',_fieldPounceTargetId:4,_fieldPounceResolveAt:2300});
  const fake=[{...nearest,x:195,captured:true},{...nearest,x:196,carcass:true},{...nearest,x:197,hp:0},{...nearest,x:198,faction:'government'}];
  const face=rescue.reactionPose(civ,[...fake,nearest,pounce],[],2000);
  assert(face.lookX<0&&face.lookY>0&&face.alert>0);
  const ended=rescue.reactionPose(civ,[...fake,nearest,pounce],[],2301);
  assert(ended.lookX>0&&ended.lookY>0&&ended.alert>0);
  assert.equal(ended.signal,0,'a tiger already within striking distance takes priority over waving');
  assert.equal(rescue.reactionPose(civ,fake,[],2000).alert,0);
  assert.equal(rescue.reactionPose({...civ,dead:true},[nearest],[],2000),null);
});

test('a rescue signal follows an available rescuer, eases up and down, and stops on escort or rescue',()=>{
  const civ=Object.freeze({id:'resident',x:100,y:90});
  const escort=Object.freeze({x:20,y:110}),offline={x:125,y:90,online:false};
  const p=t=>rescue.reactionPose(civ,[],[offline,escort],t);
  const phases=Array.from({length:24},(_,i)=>p(i*100));
  assert(phases.some(p=>p.signal>.9&&p.lookX<0&&p.waveX<0));
  assert(phases.some(p=>p.signal===0));
  assert.equal(rescue.reactionPose(civ,[],[escort],100,{reduced:true}).wrist,0);
  for(const flag of ['following','boardingAt'])assert.equal(rescue.reactionPose({...civ,[flag]:true},[],[escort],100).signal,0);
  assert.equal(rescue.reactionPose({...civ,hideUntil:300},[],[escort],100),null);
  assert.equal(rescue.reactionPose({...civ,freezeUntil:300},[],[escort],100),null);
  const hiding=rescue.reactionPose({...civ,hideUntil:300},[{x:35,y:90,hp:20}],[escort],100);
  assert(hiding.lookX<0&&hiding.alert>0&&hiding.signal===0);
  assert.equal(rescue.reactionPose({...civ,evac:true,boardedAt:500},[],[escort],400).relief,0);
  assert.equal(rescue.reactionPose({...civ,secured:true,rescueArrival:{at:500}},[],[escort],600).relief>0,true);
  assert.deepEqual(rescue.reactionPose({...civ,secured:true,rescueArrival:{at:500}},[],[escort],2000),{relief:1});
});

test('Mission 1 shelter doors use the drawn gap and handoff waits until the civilian is in the treatment bay',()=>{
  const site=rescue.storyShelter(1,{width:4800,height:2800});
  assert.deepEqual(rescue.storyShelter(2,{width:4800,height:2800}),site);
  const from={x:site.x,y:site.y+64},inside={x:site.x,y:site.y-42};
  assert.equal(rescue.shelterStep(site,from,inside),inside);
  const side={x:site.x+60,y:inside.y};
  const stopped=rescue.shelterStep(site,{x:side.x,y:from.y},side);
  assert(stopped.y>site.y);
  assert(!rescue.nearShelterDoor(site,{x:site.x,y:site.y-65}));
  const event=rescue.shelterHandoff(site,from,1000,0);
  assert.deepEqual(event.path[0],from);
  const frame=rescue.shelterHandoffFrame(event,event.at+event.duration-1);
  assert(frame.inside&&!frame.received);
  const handoff=rescue.shelterHandoffFrame(event,event.at+event.duration);
  assert(handoff.received&&rescue.shelterInside(site,handoff));
  assert.deepEqual([handoff.x,handoff.y],[event.chair.x,event.chair.y]);
  const next=rescue.shelterHandoff(site,{...from,injured:true},1000,1,event.at+event.duration+550);
  assert(next.at+next.duration>=event.at+event.duration+550);
});

test('Mission 1 handoff survives duplicate taps, a poll from the other phone and a pause across the receipt time',async()=>{
  const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
  const host={id:1847101},mate={id:1847102};
  const time=Date.now;let now=time();Date.now=()=>now;
  try{
    let room=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
    room=await squad.joinSession(room.code,mate);
    room=await squad.applyAction(room,host,'start');
    let snap=await squad.buildSnapshot(room,host.id);
    const civ=snap.civilians[0],site=snap.shelter,key=`live_squad_player_${room.code}_${host.id}`;
    const patch=async obj=>store.setState(key,{...await store.getState(key),...obj,lastSeenAt:now});
    await patch({x:civ.x,y:civ.y});
    await squad.applyAction(room,host,'rescue',{civilianId:civ.id});
    await patch({x:site.x,y:site.y+30,civilianEscorts:{[civ.id]:{x:site.x-18,y:site.y+60,path:[],updatedAt:now}}});
    const outcomes=await Promise.allSettled([squad.applyAction(room,host,'deliver'),squad.applyAction(room,host,'deliver')]);
    assert.equal(outcomes.filter(outcome=>outcome.status==='fulfilled').length,1);
    snap=await squad.buildSnapshot(await squad.readSession(room.code),mate.id);
    assert.deepEqual(snap.securedCivilianIds,[]);
    assert.equal((await squad.readCoopProfile(host)).stats.rescues,0);
    const walker=snap.civilians.find(person=>person.id===civ.id);
    assert(walker.shelterHandoff&&!walker.following);
    const receiveAt=walker.shelterHandoff.at+walker.shelterHandoff.duration;
    now+=receiveAt-1;
    room=await squad.applyAction(await squad.readSession(room.code),host,'pause',{reason:'inventory'});
    now+=5000;
    assert.equal((await squad.buildSnapshot(room,mate.id)).securedCivilianIds.length,0);
    room=await squad.applyAction(room,host,'resume');
    await squad.updateOwnPresence(room,host,{});
    assert.equal((await squad.buildSnapshot(room,mate.id)).securedCivilianIds.length,0);
    now++;
    for(const user of [host,mate]){
      const resumed=await squad.buildSnapshot(room,user.id);
      assert.deepEqual(resumed.securedCivilianIds,[civ.id]);
      assert.deepEqual(resumed.civilians.find(person=>person.id===civ.id).shelterHandoff,walker.shelterHandoff);
    }
    const earned=await squad.readCoopProfile(host);
    assert.equal(earned.stats.rescues,1);
    await squad.writeCoopProfile(earned,host);
    assert.equal((await squad.readCoopProfile(host)).stats.rescues,1);
    assert.equal((await squad.readCoopProfile(mate)).stats.rescues,0);
  }finally{Date.now=time;}
});
