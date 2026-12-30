const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const game=fs.readFileSync('game.js','utf8');
function routine(name){
 const start=game.indexOf('function '+name+'(');
 assert(start>=0,name);
 return game.slice(start,game.indexOf('\n}',start)+2);
}
test('Survival retains the current wave after the performance cap, deduplicated and on screen',()=>{
 const S={mode:'Survival',tigers:[],carcasses:[]};
 const c={S,pointInViewportPad:x=>x<100,MAX_PERSIST_CARCASSES:3};
 const make=routine('registerTigerCarcass').match(/const \w+=(\w+)\(tiger,/)[1];
 c[make]=t=>({x:t.x,id:t.id});
 vm.runInNewContext(routine('registerTigerCarcass')+routine('visibleBodies'),c);
 for(let id=0;id<20;id++){
   const t={id,x:id,alive:false};
   S.tigers.push(t);
   c.registerTigerCarcass(t);
 }
 S.tigers.push({alive:false,captured:true},{alive:true});
 assert.equal(S.carcasses.length,3);
 assert.equal(c.visibleBodies({}).length,20);
 S.tigers=[];
 assert.equal(c.visibleBodies({}).length,3);
});
test('three ordered inputs beat a pin, late presses lose once and a new encounter resets progress',()=>{
 let ms=0,frame,buttons,timeout;
 const box={style:{},showModal(){},close(){},remove(){},querySelectorAll:()=>buttons,
   querySelector:()=>({getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})})};
 let cat,agent;
 const window={TigerStrikeBattlefieldRenderer:{
   drawTiger(ctx,tiger,options){cat={...tiger,pose:options.pinPose}},
   drawSoldier(ctx,soldier,options){agent={...soldier,pose:options.pinPose}}
 },addEventListener(){},removeEventListener(){}};
 const c={window,document:{createElement:()=>box,body:{append(){}}},performance:{now:()=>ms},
 navigator:{},requestAnimationFrame:f=>{frame=f},cancelAnimationFrame(){},setTimeout:f=>{timeout=f},clearTimeout(){}};
 vm.runInNewContext(fs.readFileSync('tiger-pin.js','utf8'),c);
 const results=[];
 for(const time of [2999,3000]){
   buttons=Array.from({length:3},()=>({style:{}}));
   ms=0;
   assert(window.TigerPin.show('solo',{},{},v=>results.push(v),()=>acknowledgments++));
   let acknowledgments=0;
   frame();
   buttons[0].onclick();
   assert.equal(buttons[0].disabled,true);
   ms=270;frame();
   assert(cat.x<350&&cat.y<160,'the leap lifts the tiger off the ground');
   ms=900;frame();
   assert.equal(agent.face,Math.PI);
   assert.equal(cat.heading,0);
   assert(agent.pose.angle>1.46&&agent.pose.angle<1.58,'soldier lies on back');
   assert(agent.pose.legs.every(leg=>leg.heel[0]>0),'boots extend toward the attacker');
   assert(cat.pose.neck>.75,'tiger looks down');
   assert(cat.pose.legs[3].y<cat.pose.legs[2].y,'front paw bears on the vest');
   assert.equal(buttons[0].disabled,false);
   if(time===2999){
     buttons[0].onclick();
     assert.equal(buttons[1].disabled,false);
   }
   ms=1800;frame();
   assert.equal(acknowledgments,1);
   for(const i of [2,0,0,1])buttons[i].onclick();
   assert.equal(window.TigerPin.owner,'solo');
   ms=(time===2999?900:1800)+time;buttons[2].onclick();
   assert.equal(window.TigerPin.resolving,true);
   ms+=480;frame();
   if(time===2999){
     ms+=290;frame();
     assert(agent.pose.angle>5.8&&cat.x<325,'roll clears the tiger and returns to a crouch');
   }
   timeout();
 }
 assert.deepEqual(results,[true,false]);
});
test('Squad release belongs to the pending pin and timeout takes armor once',()=>{
 const server=fs.readFileSync('api/_lib/squad-session.js','utf8');
 const c={damagePlayer:(p,n)=>{p.armor-=n}};
 vm.runInNewContext(server.slice(server.indexOf('function resolveTigerDown('),server.indexOf('async function updateOwnPresence(')),c);
 const p={hp:100,armor:40,tigerPin:{id:'one',until:4000,damage:8}};
 const receipt={escapeId:'one',commands:'block,push,roll'};
 c.resolveTigerPin(p,receipt,3900);
 assert.equal(p.armor,40);
 assert.equal(p.tigerPin,null);
 p.tigerPin={id:'two',until:8100,damage:8};
 c.resolveTigerPin(p,receipt,6700);
 assert.equal(p.tigerPin.id,'two');
 c.resolveTigerPin(p,receipt,8101);
 assert.equal(c.resolveTigerPin(p,receipt,8500),false);
 assert.equal(p.armor,32);
});

test('Co-op grants the ready window once even after slow delivery',()=>{
 const source=fs.readFileSync('api/_lib/squad-session.js','utf8');
 const c={};
 vm.runInNewContext(source.slice(source.indexOf('function resolveTigerPin('),source.indexOf('async function updateOwnPresence(')),c);
 const p={tigerPin:{id:'p',until:12000,awaitingReady:true}};
 c.resolveTigerPin(p,{pinReady:'p'},5500);
 c.resolveTigerPin(p,{pinReady:'p'},7000);
 assert.equal(p.tigerPin.until,9400);
 c.resolveTigerPin(p,{escapeId:'p',commands:'block,push,roll'},9200);
 assert.equal(p.tigerPin,null);
});
