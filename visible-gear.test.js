const assert=require('node:assert/strict');
const test=require('node:test');
const gear=require('./visible-gear');
const squad=require('./api/_lib/squad-session');
const store=require('./api/_lib/metrics-store');
const fs=require('node:fs');

test('Solo and Co-op equipment IDs share poses, with expiry and run isolation',()=>{
  assert.equal(gear.weaponStyle('W_SHOTGUN'),gear.weaponStyle('pump_shotgun'));
  assert.equal(gear.weaponStyle('W_AR_CARBINE'),gear.weaponStyle('field_carbine'));
  const reload=gear.receipt('reload',1_000,'pump_shotgun',42,'',120);
  const sample=(now,run=42,weaponId='pump_shotgun')=>gear.pose(reload,{now,run,weaponId});
  assert.equal(sample(1_110),null);
  assert(sample(1_420).item>.5);
  assert(sample(1_715).slide>.5);
  assert.equal(sample(1_970),null);
  assert.equal(sample(1_420,43),null);
  assert.equal(sample(1_420,42,'field_carbine'),null);
  const medkit=gear.receipt('medkit',1_000,'',42);
  assert(gear.pose(medkit,{now:1_700,run:42,weaponId:'field_carbine'}).open>.5);
});

test('late teammate actions stay readable without restarting on repeated snapshots',()=>{
  const reload=gear.receipt('reload',1_000,'pump_shotgun',29,'',120);
  const first=gear.accept(null,reload,{now:1_870,catchUp:true});
  assert(gear.pose(first,{now:1_870,run:29,weaponId:'pump_shotgun'}).item>.5);
  assert.equal(gear.accept(first,{...reload},{now:2_060,catchUp:true}),first);
  assert.equal(gear.pose(first,{now:2_800,run:29,weaponId:'pump_shotgun'}),null);
  assert.equal(gear.accept(null,reload,{now:4_000,catchUp:true}),reload);
});

test('every weapon in the Solo and Squad catalogs has its own visual rig or a matching cross-mode model',()=>{
  const game=fs.readFileSync('game.js','utf8');
  const solo=[...game.slice(game.indexOf('const WEAPONS = ['),game.indexOf('const ATTACHMENT_SLOTS')).matchAll(/id:"(W_[A-Z0-9_]+)"/g)].map(match=>match[1]);
  const rifles=squad.COOP_GEAR_CATALOG.filter(row=>row.type==='weapon').map(row=>row.id);
  assert.equal(solo.length,12);
  assert.equal(new Set(solo.map(gear.weaponRig)).size,solo.length);
  assert.equal(new Set(rifles.map(gear.weaponRig)).size,rifles.length);
  for(const id of [...solo,...rifles]){
    const action=gear.receipt('reload',1_000,id,12);
    const pose=gear.pose(action,{now:1_400,run:12,weaponId:id});
    assert.equal(pose.rig,gear.weaponRig(id));
    assert(Number.isFinite(pose.rig.pitch)&&Number.isFinite(pose.rig.muzzle));
  }
});

test('armor and the four rescue tools use distinct gestures and expire per mission',()=>{
  const tools=['armor','smoke','flare','trap','med-drone'];
  const poses=tools.map(kind=>{
    const event=gear.receipt(kind,1_000,'',10);
    const pose=gear.pose(event,{now:1_550,run:10,weaponId:'field_carbine'});
    assert(pose.field&&pose.weight>.5,kind);
    assert.equal(gear.pose(event,{now:1_550,run:11,weaponId:'field_carbine'}),null);
    assert.equal(gear.pose(event,{now:3_000,run:10,weaponId:'field_carbine'}),null);
    return [pose.x,pose.y,pose.bend].join(',');
  });
  assert.equal(new Set(poses).size,tools.length);
});

test('Squad Shotgun purchase and confirmed reload and medkit receipts use separate player supplies',async()=>{
  assert.equal(store.storageMode(),'memory');
  const host={id:983531},peer={id:983532};
  let room=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
  room=await squad.joinSession(room.code,peer);
  await assert.rejects(()=>squad.applyCoopEquipmentAction(room,host,'gear-equip',{itemId:'pump_shotgun'}),/Own/);
  const before=await squad.readCoopProfile(host);
  await squad.applyCoopEquipmentAction(room,host,'gear-buy',{itemId:'pump_shotgun'});
  await squad.applyCoopEquipmentAction(room,host,'gear-equip',{itemId:'pump_shotgun'});
  const armed=await squad.readCoopProfile(host);
  assert.equal(armed.funds,before.funds-1650);
  assert.equal(armed.equippedWeaponId,'pump_shotgun');
  room=await squad.applyAction(room,host,'start');
  let view=await squad.buildSnapshot(room,host.id);
  const key=`live_squad_player_${room.code}_${host.id}`,target=view.tigers[0];
  const hostIn=snapshot=>snapshot.players.find(row=>row.userId===host.id);
  assert.equal(hostIn(view).ammoStatus.loaded,5);
  assert.equal(hostIn(view).ammoStatus.capacity,5);
  await store.setState(key,{...await store.getState(key),x:target.x,y:target.y,
    magazine:{weaponId:'pump_shotgun',mode:'rubber',loaded:1}});
  await squad.applyAction(room,host,'attack',{tigerId:target.id});
  view=await squad.buildSnapshot(room,peer.id);
  assert.equal(hostIn(view).ammoStatus.loaded,5);
  assert.equal(hostIn(view).ammoStatus.total,before.ammo.rubber-1);
  assert.equal(hostIn(view).gearAction.kind,'reload');
  assert.equal(hostIn(view).gearAction.run,room.startedAt);
  assert.equal(view.players.find(row=>row.userId===peer.id).gearAction,null);
  assert.equal((await squad.readCoopProfile(peer)).ammo.rubber,before.ammo.rubber);
  await assert.rejects(()=>squad.applyCoopEquipmentAction(room,host,'gear-use',{itemId:'field_medkit'}),/already full/);
  assert.equal(hostIn(await squad.buildSnapshot(room,peer.id)).gearAction.kind,'reload');
  await store.setState(key,{...await store.getState(key),hp:28});
  await squad.applyCoopEquipmentAction(room,host,'gear-use',{itemId:'field_medkit'});
  view=await squad.buildSnapshot(room,peer.id);
  assert.equal(hostIn(view).hp,78);
  assert.equal(hostIn(view).gearAction.kind,'medkit');
  assert.equal((await squad.readCoopProfile(host)).supplies.medkits,before.supplies.medkits-1);
  assert.equal((await squad.readCoopProfile(peer)).supplies.medkits,before.supplies.medkits);
});
