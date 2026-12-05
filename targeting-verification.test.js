const test=require('node:test'),assert=require('node:assert/strict'),ui=require('./combat-interface'),device=require('./device-play');
const origin={x:200,y:200},east={id:'east',x:300,y:200,hp:100},south={id:'south',x:200,y:300,hp:100};
test('the selected tiger stays stable and controller aim chooses the matching actual target',()=>{
 assert.equal(ui.chooseTarget(origin,[east,south],{selectedId:'east'}).id,'east');
 assert.equal(ui.chooseTarget(origin,[east,south],{selectedId:'east',aimX:0,aimY:1}).id,'south');
 assert.equal(ui.chooseTarget(origin,[{...east,captured:true},south],{selectedId:'east'}).id,'south');
 assert.equal(ui.chooseTarget(origin,[{...east,x:NaN},south]).id,'south');
 assert.equal(ui.chooseTarget(null,[east]),null);
});
test('firing guides point at their real target, preserve ammo colors and show range without flashing',()=>{
 for(const mode of ['real','rubber','tranq']){const aim=ui.aimState(origin,south,{mode,range:164});assert.equal(aim.angle,Math.PI/2);assert.equal(aim.endX,200);assert(aim.endY>aim.y);assert(aim.inRange);const calls=[];let depth=0;const ctx=new Proxy({},{get:(_,key)=>(...args)=>{if(key==='save')depth++;if(key==='restore')depth--;for(const a of args)if(typeof a==='number')assert(Number.isFinite(a));calls.push([key,...args]);},set:()=>true});ui.drawAim(ctx,origin,south,{mode,range:164});assert.equal(depth,0);assert(calls.some(c=>c[0]==='lineTo'));assert(!calls.some(c=>c[0]==='arc'));}
 assert.equal(ui.aimState(origin,{...east,x:500},{range:164}).inRange,false);assert.equal(ui.aimState(origin,{...east,hp:0}),null);assert.equal(ui.aimState(origin,{...east,captured:true}),null);
 assert.notEqual(ui.aimState(origin,east,{mode:'rubber'}).color,ui.aimState(origin,east,{mode:'real'}).color);
});
test('actual Squad controller moves and fires at the displayed right-stick selection, then releases on disconnect',async()=>{
 const {createHarness,crowdedSnapshot}=require('./qa/coop-harness'),snap=crowdedSnapshot(),me=snap.players[0];
 snap.tigers=[{...east,x:me.x+90,y:me.y,hpMax:100},{...south,x:me.x,y:me.y+90,hpMax:100}];
 const h=createHarness({snapshot:snap});h.ctx.TigerDevicePlay=device;const pad={axes:[.8,0,0,1],buttons:Array(16).fill({pressed:false})};pad.buttons[7]={pressed:true};h.ctx.navigator.getGamepads=()=>[pad];h.ctx.TigerLiveSquad.pollController();assert(h.qa.movementInput().x>0);const start=h.qa.state.local.x;h.qa.updateMovement(.05);assert(h.qa.state.local.x>start);await new Promise(setImmediate);
 const shot=h.requests.find(r=>r.action==='attack');assert(shot);assert.equal(shot.tigerId,'south');assert.equal(h.qa.nearestActiveTiger().id,'south');const aim=ui.aimState(h.qa.state.local,h.qa.nearestActiveTiger(),{range:164});assert(aim.angle>1);
 h.ctx.navigator.getGamepads=()=>[];h.ctx.TigerLiveSquad.pollController();assert.equal(h.qa.state.controller.x,0);assert.equal(h.qa.state.controller.aimX,0);assert.equal(h.qa.state.controller.buttons[7],false);const shots=h.requests.filter(r=>r.action==='attack').length;h.setClock(h.clock()+2000);h.ctx.TigerLiveSquad.pollController();await new Promise(setImmediate);assert.equal(h.requests.filter(r=>r.action==='attack').length,shots);
});
test('early Story real-time encounters allow a warned dodge and a full nonlethal fight without changing balance',async()=>{
 const s=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');assert.equal(store.storageMode(),'memory');const realNow=Date.now;let now=1900000000000;Date.now=()=>now;
 try{for(const level of [1,3,6,10]){
  const host={id:985700+level*2},mate={id:985701+level*2};let room=await s.createSession(host,{launchType:'shared-story',storyMissionLevel:level});room=await s.joinSession(room.code,mate);room=await s.applyAction(room,host,'start');now+=5000;
  let snap=await s.buildSnapshot(room,host.id),t=snap.tigers.find(t=>!t.boss)||snap.tigers[0];const key=`live_squad_player_${room.code}_${host.id}`;let p=await store.getState(key);await store.setState(key,{...p,x:t.x+35,y:t.y,armor:100});await s.updateOwnPresence(room,host,{});p=await store.getState(key);assert(p.pendingTigerAttack,`M${level}: actual warning`);assert(p.pendingTigerAttack.resolveAt-now>=1000);const hp=p.hp;
  now=p.pendingTigerAttack.resolveAt-200;await s.applyAction(room,host,'roll',{face:0});now+=300;await s.updateOwnPresence(room,host,{});p=await store.getState(key);assert.equal(p.hp,hp);assert.equal(p.armor,100);
  let shots=0,attempts=0;while(shots<90&&attempts++<180){snap=await s.buildSnapshot(room,host.id);t=snap.tigers.find(x=>x.id===t.id);if(t.hp<=t.hpMax*.30)break;now+=850;t=(await s.buildSnapshot(room,host.id)).tigers.find(x=>x.id===t.id);await s.updateOwnPresence(room,host,{x:t.x+40,y:t.y});try{await s.applyAction(room,host,'attack',{tigerId:t.id});shots++;}catch(e){if(!/Move closer/.test(e.message))throw e;}}
  assert(shots>0&&shots<90,`M${level}: rubber weakening is reachable`);snap=await s.buildSnapshot(room,host.id);t=snap.tigers.find(x=>x.id===t.id);assert(t.hp>0&&!t.lethalWounded);let caught=false;for(let step=0;step<12&&!caught;step++){now+=150;t=(await s.buildSnapshot(room,host.id)).tigers.find(x=>x.id===t.id);await s.updateOwnPresence(room,host,{x:t.x+20,y:t.y});try{await s.applyAction(room,host,'capture',{tigerId:t.id});caught=true;}catch(e){if(!/Move closer/.test(e.message))throw e;}}assert(caught,`M${level}: reachable capture after following the slowed tiger`);snap=await s.buildSnapshot(room,host.id);assert(snap.capturedIds.includes(t.id),`M${level}: captured after actual shots`);assert(!snap.players.find(x=>x.userId===host.id).downed);
 }}finally{Date.now=realNow;}
});
