const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const device=require('./device-play'),layout=require('./touch-layout');
test('Solo and Squad use one camera scale and preserve the displayed aspect ratio through rotation',()=>{for(const [w,h] of [[320,420],[375,500],[768,780],[844,230],[1366,650]]){const view=device.cameraSize(w,h);assert(Math.abs(view.height-view.width*h/w)<=.5);assert([720,860,960].includes(view.width));}assert.equal(device.cameraSize(375,500).width,720);});
test('short landscape control plans fit real screen height and keep touch targets separate',()=>{for(const [w,h] of [[568,180],[667,220],[844,245],[1024,300]]){const items=Array.from({length:15},(_,i)=>({id:'b'+i,stick:i===0}));const plan=layout.plan(items,w,h,{},'field');for(const b of plan){assert(b.x>=0&&b.y>=0&&b.x+b.w<=w&&b.y+b.h<=h,`${w} ${JSON.stringify(b)}`);for(const other of plan)if(other!==b)assert(!layout.overlaps(b,other,7.9),`${w}: ${b.id}/${other.id}`);}}});
test('controller axes have a dead zone, analog magnitude, edge-triggered actions and disconnect release',()=>{const pad={axes:[.1,-.6,.8,0],buttons:Array(16).fill({pressed:false})};let input=device.readPad(pad);assert.equal(input.x,0);assert(input.y<0&&input.y>-1);assert(input.aimX>0);pad.buttons[7]={pressed:true};let next=device.readPad(pad,input);assert(next.pressed[7]);assert(!device.readPad(pad,next).pressed[7]);assert.deepEqual(device.readPad(null,next).buttons,Array(16).fill(false));assert.equal(device.readPad(null,next).x,0);});
test('a pursuit reaches real attack range instead of stopping outside it',()=>{const pursuit=require('./tiger-pursuit'),t={id:'hunter',type:'Standard',x:300,y:300,hp:100,hpMax:100},p={userId:1,x:530,y:300};let state;for(let at=0;at<6500;at+=200){state=pursuit.step(t,state,[p],at,{allowStart:true,runAt:1,stopDistance:70,world:{width:4800,height:2800}});if(state)Object.assign(t,pursuit.frame(state,at+200));}assert(Math.hypot(t.x-p.x,t.y-p.y)<100);});
test('actual Solo field attack chooses a reachable tiger and fires on its first press',()=>{const source=fs.readFileSync('game.js','utf8');const start=source.indexOf('function fireFieldWeapon('),end=source.indexOf('\nfunction ',start+1);let shots=0;const S={me:{x:100,y:100},tigers:[{id:1,x:140,y:100,alive:true}],inBattle:false};const c={S,baseHqActive:()=>false,lockedTiger:()=>null,dist:(a,b,x,y)=>Math.hypot(a-x,b-y),equippedWeaponRange:()=>164,startCombat(){S.inBattle=true;},playerAction(){shots++;},interactionFeedback(){}};vm.runInNewContext(source.slice(start,end),c);c.fireFieldWeapon();assert.equal(S.lockedTigerId,1);assert.equal(shots,1);S.paused=true;c.fireFieldWeapon();assert.equal(shots,1);});
test('actual Squad controller moves, routes actions, blocks gear movement and releases on disconnect',async()=>{const {createHarness,crowdedSnapshot}=require('./qa/coop-harness'),h=createHarness({snapshot:crowdedSnapshot()});h.ctx.TigerDevicePlay=device;let pad={axes:[.7,0,0,1],buttons:Array(16).fill({pressed:false})};h.ctx.navigator.getGamepads=()=>[pad];h.ctx.TigerLiveSquad.pollController();assert(h.qa.movementInput().x>0);const before=h.qa.state.local.x;h.qa.updateMovement(.1);assert(h.qa.state.local.x>before);h.qa.state.equipmentOpen='shop';h.ctx.TigerLiveSquad.pollController();assert.equal(h.qa.state.controller.x,0);h.qa.state.equipmentOpen='';h.ctx.navigator.getGamepads=()=>[];h.ctx.TigerLiveSquad.pollController();assert.equal(h.qa.state.controller.x,0);});
test('real Squad tiger hits drain armor before HP, roll is server-validated and remains on cooldown',async()=>{const server=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');assert.equal(store.storageMode(),'memory');const host={id:978201},mate={id:978202};let room=await server.createSession(host,{launchType:'shared-story',storyMissionLevel:1});room=await server.joinSession(room.code,mate);room=await server.applyAction(room,host,'start');const key=`live_squad_player_${room.code}_${host.id}`;let snap=await server.buildSnapshot(room,host.id),t=snap.tigers[0],p=await store.getState(key);await store.setState(key,{...p,x:t.x,y:t.y,hp:100,armor:100,lastHazardAt:0});await server.updateOwnPresence(room,host,{});p=await store.getState(key);assert(p.pendingTigerAttack);await store.setState(key,{...p,pendingTigerAttack:{...p.pendingTigerAttack,resolveAt:Date.now()-1}});await server.updateOwnPresence(room,host,{});p=await store.getState(key);assert(p.armor<100);assert.equal(p.hp,100);await store.setState(key,{...p,armor:0,pendingTigerAttack:{...p.pendingTigerAttack,tigerId:t.id,tigerX:t.x,tigerY:t.y,runId:`${room.code}:${room.startedAt}`,x:p.x,y:p.y,startedAt:Date.now()-1100,resolveAt:Date.now()-1}});await server.updateOwnPresence(room,host,{});p=await store.getState(key);assert(p.hp<100);const hp=p.hp;await server.applyAction(room,host,'roll',{face:0});p=await store.getState(key);assert(p.rollInvulnUntil>Date.now());assert.equal(p.pendingTigerAttack,null);assert.equal(p.hp,hp);await assert.rejects(()=>server.applyAction(room,host,'roll',{face:0}),/cooling down/);});
test('the production damage helper sends only armor overflow to health and retains fire behavior',()=>{const src=fs.readFileSync('api/_lib/squad-session.js','utf8'),a=src.indexOf('function damagePlayer('),b=src.indexOf('\nfunction ',a+1),ctx={clamp:(n,a,b)=>Math.max(a,Math.min(b,n))};vm.runInNewContext(src.slice(a,b),ctx);const p={hp:100,maxHp:100,armor:5};ctx.damagePlayer(p,12);assert.equal(p.armor,0);assert.equal(p.hp,93);const q={hp:100,maxHp:100,armor:100};ctx.damagePlayer(q,12);assert.equal(q.hp,100);assert.equal(q.armor,88);});
test('controller firing routes through the actual Squad sync/action API once and never touches Solo supplies',async()=>{const {createHarness,crowdedSnapshot}=require('./qa/coop-harness'),h=createHarness({snapshot:crowdedSnapshot()});h.ctx.TigerDevicePlay=device;h.ctx.S.funds=777;const pad={axes:[0,0,0,0],buttons:Array(16).fill({pressed:false})};pad.buttons[7]={pressed:true};h.ctx.navigator.getGamepads=()=>[pad];h.ctx.TigerLiveSquad.pollController();await new Promise(setImmediate);assert(h.requests.some(r=>r.action==='sync'));assert.equal(h.requests.filter(r=>r.action==='attack').length,1);h.ctx.TigerLiveSquad.pollController();await new Promise(setImmediate);assert.equal(h.requests.filter(r=>r.action==='attack').length,1);assert.equal(h.ctx.S.funds,777);});
test('confirmed Squad rolls update position even while a controller or joystick remains held',()=>{const {createHarness,crowdedSnapshot}=require('./qa/coop-harness'),snapshot=crowdedSnapshot(),h=createHarness({snapshot});h.qa.state.controller={x:1,y:0};h.qa.state.joystick={active:true,x:1,y:0};const mine=snapshot.players[0],next={...snapshot,players:snapshot.players.map(p=>p.userId===mine.userId?{...p,x:p.x+80,lastRollAt:100001}:p)};h.qa.applySnapshot(next);assert.equal(h.qa.state.local.x,mine.x+80);assert.equal(h.qa.state.local.lastRollAt,100001);});

test('a compact iPhone launch reserves playable canvas height even when mission help pushes the field down',()=>{
 for(const height of [360,400,464,568]){
  const dock=190,stageTop=432;
  const stage=layout.battlefieldHeight(height,stageTop,dock);
  assert(stage-dock>=180);
  if(height>=386)assert(stage<=height-12);
  assert(layout.battlefieldHeight(height,stageTop,0)>=180);
 }
 const source=fs.readFileSync('game.js','utf8');
 assert(source.includes('canvas.parentElement.after(root)'),'mission help cannot consume the docked canvas height');
 const css=fs.readFileSync('device-play.css','utf8');
 assert.match(css,/soloBattleDocked \.mapStage #cv\{[^}]*flex:1 1 0/);
});
test('first Story mission supplies load real inventory rounds and preserve stock already owned',()=>{
 const {create,fn}=require('./qa/solo-objective-harness'),{c,S}=create(1);
 S.ownedWeapons=['W_9MM_JUNK','W_TRQ_PISTOL_MK1'];S.ammoReserve={'9MM_RUBBER':0,'9MM_STD':7,TRANQ_DARTS:0};
 S.mag={weaponId:'W_9MM_JUNK',loaded:7,ammoId:''};
 let reloads=0;
 Object.assign(c,{worldMapMaxUnlockedStoryLevel:s=>s.storyLastMission,getAmmo:id=>id?{id}:null,autoReloadIfNeeded(){reloads++;}});
 vm.runInContext(fn('ensureFirstStoryMissionAmmo'),c);
 assert(c.ensureFirstStoryMissionAmmo());
 assert.equal(S.mag.loaded,0);
 assert.equal(reloads,1);
 assert.equal(S.ammoReserve['9MM_RUBBER'],42);
 assert.equal(S.ammoReserve['9MM_STD'],7);
 assert.equal(S.ammoReserve.TRANQ_DARTS,4);
 S.ammoReserve['9MM_RUBBER']=90;
 c.ensureFirstStoryMissionAmmo();
 assert.equal(S.ammoReserve['9MM_RUBBER'],90);
 S.storyLastMission=2;S.ammoReserve['9MM_RUBBER']=0;
 assert.equal(c.ensureFirstStoryMissionAmmo(),false);
 assert.equal(S.ammoReserve['9MM_RUBBER'],0);
 S.storyLastMission=1;S.mode='Survival';
 assert.equal(c.ensureFirstStoryMissionAmmo(),false);
});

test('compact Squad allocates a visible arena and separate dock at iPhone dimensions',()=>{
 const code=fs.readFileSync('squad-coop.js','utf8');
 const start=code.indexOf('  function focusSquadBattlefield()');
 const end=code.indexOf('  function drawCheckpointRoute(',start);
 const classes=new Set(['compactSquadField']),styles={};
 const field={
  style:{setProperty:(k,v)=>{styles[k]=v;},get height(){return styles.height;},set height(v){styles.height=v;}},
  classList:{contains:name=>classes.has(name),toggle(name,on){if(on)classes.add(name);else classes.delete(name);}},
  getBoundingClientRect(){const top=359-overlay.scrollTop,height=Number.parseInt(styles.height)||160;return {top,height,bottom:top+height};}
 };
 const overlay={scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:height})};
 let height=392,applied=0,menuOpen=false;
 const canvas={getBoundingClientRect:()=>({width:284,height:field.getBoundingClientRect().height-(classes.has('squadSideDock')?0:Number.parseInt(styles['--squad-dock-height'])||0)})};
 const ctx={state:{open:true},$:id=>({squadBattlefield:field,liveSquadOverlay:overlay,squadArena:canvas})[id],
  window:{innerWidth:320,innerHeight:464,TigerDevicePlay:{...device,viewportHeight:()=>height},
   TigerTouchLayout:{battlefieldHeight:layout.battlefieldHeight,applyCoop:()=>applied++}},
  document:{querySelector:()=>menuOpen,classList:{},body:{classList:{contains:()=>true}}},
  clamp:(n,a,b)=>Math.max(a,Math.min(b,n))};
 vm.runInNewContext(code.slice(start,end),ctx);
 ctx.focusSquadBattlefield();
 assert.equal(field.getBoundingClientRect().top,6);
 assert.equal(field.getBoundingClientRect().bottom,382);
 assert.equal(canvas.getBoundingClientRect().height,208);
 assert(applied>0);
 height=302;ctx.window.innerWidth=568;ctx.window.innerHeight=320;
 ctx.focusSquadBattlefield();
 assert(classes.has('squadSideDock'));
 assert.equal(canvas.getBoundingClientRect().height,286);
 menuOpen=true;overlay.scrollTop=0;
 ctx.focusSquadBattlefield();
 assert.equal(overlay.scrollTop,0,'opening gear keeps the menu in view');
});
