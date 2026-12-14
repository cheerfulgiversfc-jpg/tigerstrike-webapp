const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const maps=require('./chapter-maps'),water=require('./water-terrain'),art=require('./shared-battlefield-renderer'),server=require('./api/_lib/squad-session');
const game=fs.readFileSync('game.js','utf8'),coop=fs.readFileSync('squad-coop.js','utf8');
function canvas(){const calls=[];const ctx=new Proxy({}, {get:(_,key)=>key==='globalAlpha'?1:/create.*Gradient/.test(key)?(...a)=>{calls.push([key,...a]);return {addColorStop:(...v)=>calls.push(['color',...v])};}:(...a)=>calls.push([key,...a]),set:(_,key,value)=>{calls.push(['style',key,typeof value==='object'?'gradient':value]);return true;}});return {ctx,calls};}
test('all 100 Story missions lock to exactly ten immutable chapter plans',()=>{
  assert.equal(maps.chapters.length,10);assert.equal(new Set(maps.chapters.map(p=>p.id)).size,10);
  for(let level=1;level<=100;level++){
    const plan=maps.forMission(level),first=Math.floor((level-1)/10)*10+1;
    assert.equal(plan,maps.forMission(first));assert.equal(plan.chapter,Math.ceil(level/10));
    assert(Object.isFrozen(plan)&&Object.isFrozen(plan.waterZones)&&Object.isFrozen(plan.world));
    const mission=server.missionDefinition({launchType:'shared-story',storyMissionLevel:level});
    assert.deepEqual(mission.world,plan.world);assert.equal(mission.waterZones,plan.waterZones);
    assert.equal(mission.level,level);assert(mission.tigers.length>0);
  }
});
test('Solo bounds and swimming terrain match the server for all missions on every viewport',()=>{
  const scope={TigerChapterMaps:maps,window:{},WORLD_BASE_WIDTH:960,WORLD_BASE_HEIGHT:540,normalizeModeName:x=>x,missionProgressForWorld:s=>s.storyLevel};
  vm.runInNewContext(game.slice(game.indexOf('function desiredWorldLayout('),game.indexOf('function ensureWorldLayout(')),scope);
  vm.runInNewContext(game.slice(game.indexOf('function buildMapWaterZones('),game.indexOf('function waterZoneRadii(')),scope);
  for(let level=1;level<=100;level++)for(const size of [[390,844],[844,390],[1920,1080]]){
    scope.cv={width:size[0],height:size[1]};scope.S={mode:'Story',storyLevel:level};
    const result=scope.desiredWorldLayout(scope.S),plan=maps.forMission(level);
    assert.equal(result.w,plan.world.width);assert.equal(result.h,plan.world.height);
    assert.equal(scope.buildMapWaterZones('',plan.chapter,result.w,result.h),plan.waterZones);
  }
  assert(game.includes("mode==='Story'&&!window.__TUTORIAL_MODE__&&chapterMap"),'tutorial and other modes keep their own bounds');
});
test('base-map drawing is identical from first through boss mission in every chapter',()=>{
  for(const plan of maps.chapters){
    const first=(plan.chapter-1)*10+1,view={x:plan.world.width*.35,y:plan.waterZones[0].y-350,w:1100,h:700};
    const draw=level=>{const c=canvas();art.drawStoryMapFoundation(c.ctx,{level,worldW:4800,worldH:2800,view,now:5000,weather:'clear'});return c.calls;};
    const expected=draw(first);assert(expected.length>100);
    for(let level=first+1;level<first+10;level++)assert.deepEqual(draw(level),expected,`chapter ${plan.chapter}, mission ${level}`);
  }
  assert(game.includes('const level=story?missionProgressForWorld(S):0;'));
  assert(game.includes('BattlefieldRenderer.drawStoryMapFoundation(ctx,{level,worldW:w'));
  assert(coop.includes('BattlefieldRenderer.drawStoryMapFoundation(ctx,{level:storyLevel'));
  assert(!coop.includes('ctx.fillStyle=chapterTint;ctx.fillRect'));
});
test('all chapters have real dry bridge decks and one continuous river; Chapter 5 keeps its capture pool',()=>{
  for(const plan of maps.chapters){
    const river=plan.waterZones[0];assert.equal(river.kind,'river');assert.equal(river.rx*2,plan.world.width);
    assert(river.bridges.length>0);
    for(const b of river.bridges){const x=b.x+b.w/2,y=water.banks(river,x).center;assert.equal(water.depth(river,x,y),0);}
    assert(water.swimming(plan.waterZones,100,water.banks(river,100).center));
  }
  assert.equal(maps.forMission(41).waterZones,maps.forMission(50).waterZones);
  assert.equal(maps.forMission(43).waterZones[1].label,'Currentstripe Pool');
  const boatMission=server.missionDefinition({launchType:'shared-story',storyMissionLevel:48});
  assert(water.contains(boatMission.waterZones[0],boatMission.extraction.x,boatMission.extraction.y),'Mission 48 boat must stay in the permanent river');
});
test('new chapter dependency loads before both map clients and rendering',()=>{
  const html=fs.readFileSync('index.html','utf8'),at=html.indexOf('src="./chapter-maps.js');
  assert(at>html.indexOf('src="./water-terrain.js'));
  for(const file of ['shared-battlefield-renderer.js','game.js','squad-coop.js'])assert(at<html.indexOf(`src="./${file}`));
});

test('jungle canopy placement is stable per chapter and stays off riverbeds and bridge decks',()=>{
  const jungleChapters=[1,2,3,7,8,9,10];
  for(const plan of maps.chapters){
    const enabled=jungleChapters.includes(plan.chapter),level=(plan.chapter-1)*10+1;
    const view={x:510,y:1580,w:2300,h:1040};
    assert.equal(plan.canopySpacing>0,enabled,plan.name);
    function paint(level,night){
      const c=canvas();
      art.beginTerrainReactions(c.ctx,{id:'canopy-test',now:4800,view,waterZones:plan.waterZones});
      art.drawStoryMapFoundation(c.ctx,{level,worldW:plan.world.width,worldH:plan.world.height,view,now:4800,canopy:true,night});
      art.drawCanopyForeground(c.ctx);
      art.endTerrainReactions(c.ctx);
      const roots=[];let point=[];
      for(const [op,a,b] of c.calls){
        if(op==='translate')point=[a,b];
        if(op==='color'&&b==='#373d2c')roots.push(point);
      }
      return {roots,calls:c.calls};
    }
    const first=paint(level),last=paint(level+9);
    assert.deepEqual(first.roots,last.roots,plan.name);
    assert.equal(first.roots.length>0,enabled,plan.name);
    for(const [x,y] of first.roots){
      assert(Number.isFinite(x)&&Number.isFinite(y));
      assert(!plan.waterZones.some(zone=>water.contains(zone,x,y)||water.onBridge(zone,x,y)));
    }
    if(!enabled)continue;
    const night=paint(level,{intensity:.7});
    assert.deepEqual(first.roots,night.roots,plan.name);
    assert(night.calls.some(([op,_offset,color])=>op==='color'&&color==='#1b3931'));
    assert(!night.calls.some(([op,_offset,color])=>op==='color'&&String(color).startsWith('rgba(249,222,142,')));
  }
});

test('all playable battlefields enable wet crossings and directional characters while keeping mode terrain',()=>{
  // Execute the options from each client without running its game loop.
  const config=source=>{
    const match=source.match(/(const activeCampaign=[^;]+;)\s*battlefield\?\.beginTerrainReactions\?\.\(ctx,(\{[^;]+riverCrossing:[^;]+\})\);/);
    assert(match,'client passes river crossing options to the shared painter');
    const active=Array.from(source.matchAll(/^([ ]*)function active(?:Solo(?:Story)?|SharedStory)Battlefield\([^)]*\)\{[\s\S]*?\n\1\}/gm),match=>match[0]);
    assert(active.length,'client identifies the active battlefield');
    return vm.runInNewContext(`input=>{const {S,snap,waterZones:__mapWaterZones,tutorial,hq}=input,chapterLevel=Number(snap?.storyMissionLevel);
      const performance={now:()=>1000},window={__TUTORIAL_MODE__:tutorial},STORY_VARIANTS={CAMPAIGN:'campaign'};
      const baseHqActive=()=>hq,frameIsSlow=()=>false,view={},camX=0,camY=0,viewW=360,viewH=580;
      const rescueEventActive=()=>['monsoon-solo','monsoon-rescue'].includes(snap?.launchType);
      ${active.join('\n')}
      ${match[1]}return (${match[2]});}`);
  };
  const solo=config(game),squad=config(coop);
  const S={mode:'Story',_missionStartAt:100,storyVariant:'campaign'};
  const snap={launchType:'shared-story',status:'active'};
  for(let level=1;level<=100;level++){
    const waterZones=maps.forMission(level).waterZones;
    const soloOptions=solo({S:{...S,storyLevel:level},waterZones});
    assert.equal(soloOptions.riverCrossing,true);
    assert.equal(soloOptions.footingLevel,level);
    assert.equal(soloOptions.directionalActors,true);
    const options=squad({snap:{...snap,storyMissionLevel:level,waterZones}});
    assert.equal(options.riverCrossing,true);
    assert.equal(options.waterZones,waterZones);
    assert.equal(options.footingLevel,level);
    assert.equal(options.directionalActors,true);
  }
  for(const input of [
    {tutorial:true,S:{_missionStartAt:0}}, {S:{mode:'Arcade'}}, {S:{mode:'Survival'}}, {S:{storyVariant:'gauntlet'}}
  ]){
    const options=solo({...input,S:{...S,...input.S,storyLevel:1}});
    assert.equal(options.riverCrossing,true);
    assert.equal(options.footingLevel,0);
    assert.equal(options.directionalActors,true);
  }
  for(const input of [{hq:true},{S:{missionEnded:true}},{S:{_missionStartAt:0}}]){
    const options=solo({...input,S:{...S,...input.S}});
    assert.equal(options.riverCrossing,false);
    assert.equal(options.directionalActors,false);
  }
  for(const launchType of [
    'live-squad','tiger-den','village-siege','convoy-rescue','alpha-hunt','storm-extraction','endless-survival',
    'crisis-settlement-siege','crisis-escaped-alpha','crisis-government-raid'
  ]){
    const options=squad({snap:{launchType,status:'active'}});
    assert.equal(options.riverCrossing,true,launchType);
    assert.equal(options.footingLevel,0,launchType);
    assert.equal(options.directionalActors,true,launchType);
  }
  for(const change of [{status:'complete'},{launchType:'monsoon-rescue',status:'waiting'},
    {launchType:'expedition-solo',expedition:{id:'river-gate'},status:'failed'}]){
    const options=squad({snap:{...snap,...change}});
    assert.equal(options.riverCrossing,false);
    assert.equal(options.directionalActors,false);
  }
  const riverMissions=[
    ...['monsoon-solo','monsoon-rescue'].map(launchType=>({launchType})),
    ...['expedition-solo','expedition-squad'].flatMap(launchType=>
      ['river-gate','flooded-village','mountain-sos','wildlife-corridor'].map(id=>({launchType,expedition:{id}}))),
  ];
  for(const mission of riverMissions){
    const options=squad({snap:{...snap,storyMissionLevel:0,...mission}});
    assert.equal(options.riverCrossing,true);
    assert.equal(options.footingLevel,0);
    assert.equal(options.directionalActors,true);
  }
});
