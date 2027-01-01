const test=require('node:test'),assert=require('node:assert/strict');
const encounters=require('./tiger-encounters');
async function queueAttack(kind,index,seed){
  for(const key of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'])process.env[key]='';
  const squad=require('./api/_lib/squad-session'),store=require('./api/_lib/metrics-store');
  const host={id:seed,first_name:'Encounter Host'},mate={id:seed+1,first_name:'Encounter Mate'};
  let session=await squad.createSession(host,{launchType:'shared-story',storyMissionLevel:1});
  session=await squad.joinSession(session.code,mate);session=await squad.applyAction(session,host,'start');
  const initial=await squad.buildSnapshot(session,host.id),tiger=initial.tigers[0],key=`live_squad_player_${session.code}_${host.id}`;

  const seeded=await store.getState(key);
  await store.setState(key,{...seeded,x:tiger.x+31,y:tiger.y,tigerHits:[0,2,3][index],lastHazardAt:0,lastRollAt:0});
  await squad.updateOwnPresence(session,host,{});
  const player=await store.getState(key),attack=player.pendingTigerAttack;
  assert.equal(attack?.kind,kind);

  return {squad,store,host,mate,session,key,player,attack};
}
test('both squad members see a dodged claw without an extra hit',async()=>{
  const {squad,host,mate,session,player,attack}=await queueAttack('claw',0,9586801);
  const clock=Date.now;
  try{
    Date.now=()=>attack.resolveAt-200;
    await squad.applyAction(session,host,'roll',{face:Math.PI/2});
    Date.now=()=>attack.resolveAt+120;
    await squad.updateOwnPresence(session,host,{});

    const frames=await Promise.all([host,mate].map(async viewer=>{
      const snap=await squad.buildSnapshot(session,viewer.id);
      const cat=snap.tigers.find(t=>t.id===attack.tigerId);
      const victim=snap.players.find(p=>p.userId===host.id);
      assert.equal(victim.hp+victim.armor,player.hp+player.armor);
      assert(cat.contact?.missed);
      const pose=encounters.contactFrame(cat.contact,cat,victim,snap.serverNow);
      assert(pose?.missed&&pose.touch===0&&pose.hit===0);
      return pose;
    }));
    assert.deepEqual(frames[0],frames[1]);
  }finally{Date.now=clock;}
});
for(const [index,kind] of ['claw','bite','charge'].entries()){
 test('server protects the '+kind+' landing from delayed movement',async()=>{
  const {squad,store,host,mate,session,key,player,attack}=await queueAttack(kind,index,9586201+index*3);
  const clock=Date.now;
  try{
    Date.now=()=>attack.resolveAt+12;
    await squad.updateOwnPresence(session,host,{});

    const after=await store.getState(key);
    const cue=after.lastTigerImpact;
    assert.equal(cue.kind,kind);
    assert.equal(cue.runId,session.code+':'+session.startedAt);
    assert.equal(cue.toX,after.x);
    assert.equal(cue.toY,after.y);
    assert(Math.abs(Math.hypot(after.x-player.x,after.y-player.y)-Math.abs(encounters.impactDistance(kind)))<.001);
    assert.equal(after.x<player.x,kind==='bite');
    Date.now=()=>cue.at+150;
    await squad.updateOwnPresence(session,host,{x:player.x,y:player.y});
    for(const viewer of [host,mate]){
      const snap=await squad.buildSnapshot(session,viewer.id);
      const victim=snap.players.find(p=>p.userId===host.id);
      assert.deepEqual(victim.lastTigerImpact,cue);
      assert.equal(victim.x,after.x);
      assert.equal(victim.hp+victim.armor,after.hp+after.armor);
      assert(encounters.impactFrame(victim.lastTigerImpact,victim,snap.serverNow,cue.runId));
    }
    await squad.updateOwnPresence(session,host,{x:after.x+2,y:after.y,impactAt:cue.at});
    assert.equal((await store.getState(key)).x,after.x+2);
  }finally{Date.now=clock;}
 });
}

test('missed paws sweep past the committed shoulder without turning into a hit',()=>{
  const tiger={id:1,x:70,y:100,hp:100},player={userId:7,x:120,y:100};
  for(const solo of [true,false]){
    const attack={...encounters.beginAttack(tiger,player,1000,solo,'trial'),kind:'claw'};
    const landed={...player,y:174,lastRollAt:attack.resolveAt-220};
    const cue=encounters.missedClaw(attack,landed,landed.lastRollAt,'trial');
    assert(cue.missed);
    const pose=encounters.contactFrame(cue,tiger,landed,attack.resolveAt+110);
    assert(pose.missed&&pose.swipe>.4&&pose.y<player.y);
    assert.equal(pose.touch,0);
    assert.equal(pose.hit,0);
    assert.equal(encounters.missedClaw(attack,landed,landed.lastRollAt,'other'),null);
  }
});
test('three alternating charge steps and a bite pull end on the accepted landing',()=>{
  const cat={id:2,x:4,y:10},player={x:40,y:10};
  for(const kind of ['claw','bite','charge','pounce']){
    const end={x:player.x+encounters.impactDistance(kind),y:10};
    const event=encounters.impactEvent(kind,cat,player,end,1000,'run');
    const frame=t=>encounters.impactFrame(event,end,1000+t,'run');
    assert.equal(end.x+frame(0).dx,player.x);
    if(kind==='charge')assert(frame(120).stride>0&&frame(265).stride<0&&frame(405).stride>0);
    if(kind==='bite')assert(frame(285).drag>.95);
    assert.equal(end.x+frame(600).dx,end.x);
    assert.equal(frame(730),null);
    assert.equal(encounters.impactFrame(event,end,1200,'other'),null);
    assert.equal(encounters.impactFrame(event,{...end,lastRollAt:1120},1200,'run'),null);
  }
});
const water=require('./water-terrain'),art=require('./shared-battlefield-renderer');
function canvas(){const calls=[],data={globalAlpha:1};const ctx=new Proxy(data,{get:(o,k)=>k in o?o[k]:/create.*Gradient/.test(k)?()=>({addColorStop:()=>{}}):(...a)=>calls.push([k,...a]),set:(o,k,v)=>{o[k]=v;calls.push(['set',k,v]);return true;}});return {ctx,calls};}

test('shared impact terrain follows banks and bridges and draws distinct trails on small screens',()=>{
  const {ctx}=canvas(),z=water.river(2400,2200,[606]);
  art.beginTerrainReactions(ctx,{id:'strike',now:1540,view:{x:0,y:0,w:320,h:480},waterZones:[z]});
  assert.equal(art.impactSurface(ctx,606,water.banks(z,606).center),'paved');
  assert.equal(art.impactSurface(ctx,400,water.banks(z,400).top+2),'water');
  assert.equal(art.impactSurface(ctx,400,60),'grass');
  art.drawRainPuddles(ctx,{x:0,y:0,w:320,h:480},{weather:'rain',now:1550});
  assert.equal(art.impactSurface(ctx,400,60),'mud');
  assert.equal(art.impactSurface(ctx,400,water.banks(z,400).center),'water');
  art.endTerrainReactions(ctx);
  assert.equal(art.impactSurface(ctx,400,water.banks(z,400).center),'water');
  for(const light of [true,false]){
    const marks=new Set();
    for(const surface of ['grass','mud','dirt','paved','water']){
      const {ctx,calls}=canvas();
      art.drawImpactTrail(ctx,90,60,surface,.41,{light,angle:1});
      assert(calls.some(c=>c[0]==='stroke'));
      assert.equal(calls.filter(c=>c[0]==='save').length,calls.filter(c=>c[0]==='restore').length);
      assert(calls.flat().every(n=>typeof n!=='number'||Number.isFinite(n)));
      marks.add(JSON.stringify(calls));
    }
    assert.equal(marks.size,5);
  }
});
test('pin camera and partner view emit the same boot, chest and hip impacts on every surface',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  for(const pinGround of ['water','grass','mud','dirt','paved']){
    const {ctx}=canvas(),events=[];
    let frame,ms=0;
    const box={style:{},showModal(){},close(){},remove(){},querySelectorAll:()=>[0,1,2].map(()=>({style:{}})),
      querySelector:()=>({getContext:()=>ctx})};
    const window={TigerStrikeBattlefieldRenderer:{drawTiger(){},drawSoldier(){},
      drawImpactTrail(ctx,x,y,surface,u){events.push([surface,u]);}},addEventListener(){},removeEventListener(){}};
    vm.runInNewContext(fs.readFileSync('tiger-pin.js','utf8'),{window,document:{createElement:()=>box,body:{append(){}}},
      performance:{now:()=>ms},navigator:{},requestAnimationFrame:f=>{frame=f},cancelAnimationFrame(){},setTimeout(){},clearTimeout(){}});
    const soldier={pinGround,x:220,y:130,tigerPin:{at:100,step:0}};
    assert(window.TigerPin.show('solo',{},soldier,()=>{}));
    frame();events.length=0;
    ms=515;frame();
    const local=events.splice(0);
    assert.equal(local.length,3);
    assert(local.every(([surface,u])=>surface===pinGround&&u>=0&&u<1));
    window.TigerPin.drawPartner(ctx,{},soldier,615);
    assert.deepEqual(events,local);
  }
});
