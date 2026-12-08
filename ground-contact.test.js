const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('./shared-battlefield-renderer'),M=require('./soldier-motion');
function context(){let depth=0,calls=0;const ops=[];return {ops,depth:()=>depth,calls:()=>calls,ctx:new Proxy({}, {get:(_,k)=>k==='createLinearGradient'?()=>({addColorStop(){}}):(...args)=>{calls++;if(k==='save')depth++;if(k==='restore')depth--;assert(depth>=0);for(const a of args)if(typeof a==='number')assert(Number.isFinite(a),k);if(k==='ellipse')assert(args[2]>=0&&args[3]>=0);ops.push([k,...args]);},set:()=>true})};}
test('ground stroke retracts linearly; return lifts and eases continuously into contact',()=>{
 const a=R.contactStep(0),b=R.contactStep(Math.PI*.6),c=R.contactStep(Math.PI*1.2),d=R.contactStep(Math.PI*1.6),e=R.contactStep(Math.PI*2);
 assert.equal(a.offset,10);assert(Math.abs(b.offset)<1e-10);assert.equal(b.lift,0);assert(Math.abs(c.offset+10)<1e-10);assert(Math.abs(c.lift)<1e-10);assert(d.lift>3.9);assert.equal(e.offset,a.offset);
 for(let i=-500;i<=500;i++){const step=R.contactStep(i*.13);assert(step.offset>=-10&&step.offset<=10);assert(step.lift>=0&&step.lift<=4);}
});
test('gait tracks actual travel direction independently of aiming and freezes through teleports',()=>{
 const a=M.sample(null,{x:0,y:0,face:0},0),b=M.sample(a,{x:0,y:3,face:Math.PI,strideDistance:110},17);
 assert.equal(b.moveX,0);assert.equal(b.moveY,1);assert.equal(b.facing,-1);assert(Math.abs(b.phase-3*Math.PI*2/110)<1e-9);
 const stopped=M.sample(b,{x:0,y:3,face:0},34);assert.equal(stopped.phase,b.phase);assert.equal(stopped.moveY,1);
 const warp=M.sample(stopped,{x:5000,y:5000,face:0},51);assert.equal(warp.phase,b.phase);assert.equal(warp.blend,0);
});
test('production units render finite balanced contact and swimming poses without changing authoritative entities',()=>{
 for(const [fn,entity]of [['drawSoldier',{x:80,y:90,face:Math.PI/2,armor:70}],['drawCivilian',{x:100,y:90,face:0,injured:true}],['drawTiger',{x:180,y:90,id:8,hp:80,hpMax:100}]]){
  const before=JSON.stringify(entity);for(const phase of [0,1,3,5])for(const swimming of [false,true]){const c=context();R[fn](c.ctx,entity,{phase,swimming,walking:true,blend:.8,moveX:0,moveY:1,now:1000,scale:1.4});assert.equal(c.depth(),0);assert(c.calls()<2200,'bounded work per actor');}assert.equal(JSON.stringify(entity),before);
 }
});
test('cast shadows stay aligned to the world sun regardless of soldier facing',()=>{
 for(const facing of [-1,1]){const c=context();R.drawSoldier(c.ctx,{x:80,y:90},{facing,phase:1,blend:.8});const shadow=c.ops.findIndex(o=>o[0]==='ellipse');const mirror=c.ops.findIndex(o=>o[0]==='scale'&&o[1]===facing);assert(shadow>=0);if(facing===-1)assert(shadow<mirror);}
});
test('Solo modes and Squad consume the production renderer and movement data without alternate art',()=>{
 const game=fs.readFileSync('game.js','utf8'),coop=fs.readFileSync('squad-coop.js','utf8');
 assert(game.includes('moveX:opts.gait?.moveX,moveY:opts.gait?.moveY'));
 assert(game.includes('TigerSoldierMotion?.track(t,{x,y,face:'));
 assert(coop.includes('moveX:prior.moveX,moveY:prior.moveY'));
 const {createHarness,crowdedSnapshot}=require('./qa/coop-harness'),snap=crowdedSnapshot(),h=createHarness({snapshot:snap});const hp=snap.players.map(p=>p.hp),coords=snap.tigers.map(t=>[t.x,t.y]);
 for(let frame=0;frame<12;frame++){h.setClock(100000+frame*17);h.qa.drawArena(.017);}assert.equal(h.stats().depth,0);assert.deepEqual(snap.players.map(p=>p.hp),hp);assert.deepEqual(snap.tigers.map(t=>[t.x,t.y]),coords);
});
test('actual Squad tiger running presentation remains consistent at 30, 60 and 120 FPS',()=>{
 const {createHarness,crowdedSnapshot}=require('./qa/coop-harness');
 for(const fps of [30,60,120]){const snap=crowdedSnapshot(),h=createHarness({snapshot:snap}),seen=[],original=h.ctx.TigerStrikeBattlefieldRenderer.drawTiger;
 h.ctx.TigerStrikeBattlefieldRenderer.drawTiger=(ctx,e,o)=>{if(e.id==='t0')seen.push(o);return original(ctx,e,o);};h.qa.drawArena();
 for(let i=1;i<=fps;i++){h.setClock(100000+i*1000/fps);h.qa.state.snapshot.tigers[0].x=1950+170*i/fps;h.qa.drawArena(1/fps);}
 assert.equal(seen.at(-1).running,true,`${fps} FPS`);assert(seen.at(-1).blend>.8);const phase=seen.at(-1).phase;
 for(let i=1;i<=fps;i++){h.setClock(101000+i*1000/fps);h.qa.drawArena(1/fps);}assert.equal(seen.at(-1).walking,false);assert(seen.at(-1).blend<.01);assert(Math.abs(seen.at(-1).phase-phase)<.5);assert.equal(h.stats().depth,0);
 }
});
