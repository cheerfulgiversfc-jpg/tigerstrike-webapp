// Optional localhost-only lab. Real client UI and memory-only game services;
// synthetic extra actors provide repeatable render load. Not physical phones.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const server=require('../api/_lib/squad-session'),store=require('../api/_lib/metrics-store'),{crowdedSnapshot}=require('./coop-harness');
const root=path.resolve(__dirname,'..'),users=[{id:983101,first_name:'Lab Host'},{id:983102,first_name:'Lab Partner'}];
if(store.storageMode()!=='memory')throw Error('Lab requires memory storage; refusing configured KV.');
const crowded=process.env.TIGER_LAB_CROWD!=='0';
let room,weak=false,requests=0;const counts={};
const scripts=['combat-interface','water-terrain','chapter-maps','extraction-geometry','wildlife-corridor','rescue-residents','rescue-expedition','expedition-mastery','rescue-expedition-hub','mission-debrief','mission-routes','field-operations','device-play','water-terrain','chapter-maps','ammo-modes','government-policy','tiger-encounters','player-experience','battlefield-awareness','field-radio','civilian-rescue','rescue-tools','escort-teamwork','mastery-rewards','combat-feel','combat-reactions','smooth-play','squad-motion','elite-catalog','vehicle-art','shared-battlefield-renderer','wildlife-tranq','showcase-scene','commander-celebration','touch-layout'];
async function start(){
  room=await server.createSession(users[0],{launchType:'shared-story',storyMissionLevel:1});room=await server.joinSession(room.code,users[1]);room=await server.applyAction(room,users[0],'start');
  for(const [i,user] of users.entries()){
    const profile=await server.readCoopProfile(user);profile.funds=100000;await server.writeCoopProfile(profile,user);
    const key=`live_squad_player_${room.code}_${user.id}`,p=await store.getState(key);await store.setState(key,{...p,...(crowded?{x:2200+i*60,y:1450}:await (async()=>{const snap=await server.buildSnapshot(room,user.id);return {x:snap.tigers[0].x+35+i*20,y:snap.tigers[0].y};})())});
  }
  function enrich(snapshot){if(!crowded)return snapshot;const crowd=crowdedSnapshot(snapshot.viewerId);return {...snapshot,tigers:[...snapshot.tigers,...crowd.tigers],civilians:[...snapshot.civilians,...crowd.civilians],waterZones:crowd.waterZones};}
  const app=http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1:8774');
    try{
      if(url.pathname==='/solo'){
        let html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>', '<script>window.Telegram={WebApp:{initData:"",initDataUnsafe:{user:{id:983199}}}};</script>');
        html=html.replace('</body>',`<button style="position:fixed;top:0;left:0;z-index:99999" onclick="closeBaseHQ();deploy();setPaused(false);this.remove()">Local QA: play Solo</button></body>`);
        res.setHeader('Content-Type','text/html');res.end(html);return;
      }
      if(url.pathname.startsWith('/api/')&&url.pathname!=='/api/squad/session'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true}));return;}
      if(url.pathname==='/network'){weak=url.searchParams.get('mode')==='weak';res.setHeader('Content-Type','text/plain');res.end(weak?'Weak link simulation ON: 120–1400 ms response delays; every fifth sync fails.':'Normal local connection');return;}
      if(url.pathname==='/api/squad/session'){
        let body='';for await(const part of req)body+=part;if(body.length>100000)throw Error('oversized request');const request=JSON.parse(body);
        const user=users.find(u=>request.initData===`LOCAL_TEST_ONLY:${u.id}`);if(!user)throw Error('local lab identity required');
        const key=`${user.id}:${request.action}`;counts[key]=Number(counts[key]||0)+1;
        const index=++requests,delay=weak?[120,650,1400,300][index%4]:0;
        if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
        res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
        if(weak&&request.action==='sync'&&counts[key]%5===0){res.statusCode=503;res.end(JSON.stringify({ok:false,error:'Simulated packet loss'}));return;}
        room=await server.readSession(room.code);
        if(request.action==='sync')await server.updateOwnPresence(room,user,request.player||{});
        else if(request.action.startsWith('gear-'))await server.applyCoopEquipmentAction(room,user,request.action,request);
        else if(!['profile','status'].includes(request.action))room=await server.applyAction(room,user,request.action,request);
        const snapshot=enrich(await server.buildSnapshot(await server.readSession(room.code),user.id));
        res.end(JSON.stringify({ok:true,snapshot,profile:snapshot.viewerProfile,gearCatalog:server.COOP_GEAR_CATALOG,roles:[]}));return;
      }
      res.setHeader('Cache-Control','no-store');
      if(url.pathname==='/touch-controls'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,'qa/touch-controls.html'),'utf8'));return;}
      if(url.pathname==='/touch-preview'){
        const source=fs.readFileSync(path.join(root,'index.html'),'utf8'),game=fs.readFileSync(path.join(root,'game.js'),'utf8');
        const styles=[...source.matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map(m=>m[0]).join('');
        const begin=source.indexOf('<div class="mapStage">'),end=source.indexOf('<div class="actionStrip">',begin);
        const markup=source.slice(begin,end).replace(/onclick="[^"]*"/g,'onclick="previewAction(this.id)"');
        const combat=url.searchParams.get('combat')==='1';
        const controls=game.slice(game.indexOf('const touchStickShellEl ='),game.indexOf('const GAMEPAD_STATE ='));
        const attack=game.slice(game.indexOf('const ATTACK_HOLD ='),game.indexOf('\nfunction endBattle',game.indexOf('const ATTACK_HOLD =')));
        res.setHeader('Content-Type','text/html; charset=utf-8');
        res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">${styles}<link rel="stylesheet" href="/touch-layout.css"><body class="premiumVisualPolish"><p style="padding:8px">Actual Solo control markup and input handlers. Isolated test map; no account or mission changes.</p><button id="openLayout" onclick="TigerTouchLayout.open({mode:this.dataset.mode})" data-mode="${combat?'combat':'field'}">Arrange Controls</button><output id="previewStatus" role="status">No actions yet</output><output id="previewStyle"></output><div class="screenCard">${markup}</div><style>.screenCard{width:100%;margin:0}.mapStage{height:650px!important;min-height:650px!important}#mapTouchCluster{display:${combat?'none':'grid'}}#combatTouchCluster{display:${combat?'grid':'none'}}#touchCacheBtn,#touchSquadWheelBtn{display:${combat?'none':'flex'}}</style><script src="/touch-layout.js"></script><script>let count=0;const S={inBattle:${combat},target:null};function previewAction(id){document.getElementById('previewStatus').textContent=id+' • '+(++count)+' actions';}function playerAction(){previewAction('Attack');}function playerAttackLockedRival(){return false;}function openQuickWeaponPicker(){previewAction('Weapon picker');}function resetControlInputState(){resetTouchStick();}${controls}${attack}bindAttackButtonGestures();TigerTouchLayout.applySolo();window.addEventListener('touch-layout-saved',()=>{const b=document.getElementById(S.inBattle?'touchAttackBtn':'touchScanBtn'),j=document.getElementById('touchStickShell');document.getElementById('previewStyle').textContent=' Applied opacity '+Math.round(Number(getComputedStyle(b).opacity)*100)+'%, joystick '+Math.round(j.getBoundingClientRect().width)+'px';});const c=document.getElementById('cv'),x=c.getContext('2d');x.fillStyle='#2b5541';x.fillRect(0,0,c.width,c.height);</script>`);return;
      }
      if(url.pathname==='/dock-preview'){
        const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
        const styles=[...source.matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map(m=>m[0]).join('');
        const begin=source.indexOf('<div class="mapStage">'),end=source.indexOf('<div class="actionStrip">',begin);
        const markup=source.slice(begin,end).replace(/onclick="[^"]*"/g,'').replace(/<button /g,'<button disabled ');
        const combat=url.searchParams.get('combat')==='1';
        res.setHeader('Content-Type','text/html; charset=utf-8');
        res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">${styles}<link rel="stylesheet" href="/battlefield-awareness.css"><body class="premiumVisualPolish battleControlsDocked soloBattleDocked"><p>Actual Solo ${combat?'combat':'field'} markup/styles. Disabled controls: layout preview only.</p><div class="screenCard">${markup}</div><style>#cv{height:260px!important}.touchOverlay #mapTouchCluster{display:${combat?'none':'grid'}}.touchOverlay #combatTouchCluster{display:${combat?'grid':'none'}}.screenCard{width:100%;margin:0}</style><script>const c=document.getElementById('cv'),x=c.getContext('2d');x.fillStyle='#2f5946';x.fillRect(0,0,c.width,c.height);x.fillStyle='white';x.font='bold 30px system-ui';x.fillText('CLEAR MAP AREA',60,250);</script>`);return;
      }
      if(url.pathname==='/client'){
        const user=users[url.searchParams.get('slot')==='2'?1:0];res.setHeader('Content-Type','text/html');
        res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/squad-coop.css"><link rel="stylesheet" href="/touch-layout.css"><link rel="stylesheet" href="/battlefield-awareness.css"><link rel="stylesheet" href="/device-play.css"><style>body{margin:0;background:#081420;color:#edf5f3;font-family:system-ui}#liveSquadOverlay{position:fixed;inset:0;overflow:auto}.squadModal{max-height:none!important}.overlay.open{display:flex}#squadStatus{font-size:12px}.squadArena{max-width:100%}</style><div id="liveSquadOverlay" class="overlay"><div class="squadShell"><div class="squadHeader"><b id="squadTitle">Local test client</b><div id="squadStatus"></div></div><div id="squadBody"></div></div></div><script>window.Telegram={WebApp:{initData:'LOCAL_TEST_ONLY:${user.id}',initDataUnsafe:{user:{id:${user.id}}}}};window.S={paused:true};localStorage.setItem("ts_live_squad_active_v1:${user.id}",JSON.stringify({code:"${room.code}",launchType:"shared-story",storyMissionLevel:1,savedAt:Date.now()}));</script>${scripts.map(s=>`<script src="/${s}.js"></script>`).join('')}<script src="/squad-coop.js"></script><script>function pollLabController(){TigerLiveSquad.pollController();requestAnimationFrame(pollLabController);}requestAnimationFrame(pollLabController);</script>`);return;
      }
      if(url.pathname==='/'){
        res.setHeader('Content-Type','text/html');res.end(`<!doctype html><meta charset="utf-8"><title>Tiger Strike • two-client weak-link lab</title><style>body{margin:18px;background:#081420;color:#edf5f3;font:15px system-ui}p{max-width:940px}iframe.client{width:440px;height:880px;border:2px solid #7399a6;border-radius:14px}button{padding:12px;margin:5px;background:#254856;color:white;border:1px solid #78b1b4;border-radius:9px}#status{font-size:14px;color:#a7f3d0}</style><h1>V13.3 • Two-client stress lab</h1><p>Actual Co-op client interfaces and memory-only Shop/Inventory services. Extra actors and river are synthetic render load. This is browser simulation—not physical Telegram phones, and it cannot touch production accounts.</p><button onclick="setNetwork('weak')">Simulate weak connections</button><button onclick="setNetwork('normal')">Restore normal connections</button><p id="status">Normal local connection</p><iframe class="client" title="Lab Host" src="/client?slot=1"></iframe> <iframe class="client" title="Lab Partner" src="/client?slot=2"></iframe><script>async function setNetwork(mode){document.getElementById('status').textContent=await(await fetch('/network?mode='+mode)).text();}</script>`);return;
      }
      const file=path.resolve(root,`.${url.pathname}`);if(!file.startsWith(root+path.sep)||!['.js','.css'].includes(path.extname(file))){res.statusCode=404;res.end();return;}
      res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(file));
    }catch(error){res.statusCode=400;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:false,error:error.message}));}
  });
  app.listen(8774,'127.0.0.1',()=>console.log('Local two-client lab: http://127.0.0.1:8774/ (memory only)'));
}
start().catch(error=>{console.error(error);process.exitCode=1;});
