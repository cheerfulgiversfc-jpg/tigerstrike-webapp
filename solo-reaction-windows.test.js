const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),rules=require('./engagement-rules'),reactions=require('./combat-reactions');
const source=fs.readFileSync('game.js','utf8');
function fn(name){const start=source.indexOf(`function ${name}(`);assert(start>=0,name);return source.slice(start,source.indexOf('\nfunction ',start+1));}
function scene(level=1,mode='Story'){
 let now=10000,damage=0;const t={id:1,alive:true,x:60,y:0,hp:150,hpMax:150,type:'Standard'},other={id:2,alive:true,x:60,y:5,hp:100,hpMax:100};
 const S={mode,storyLevel:level,inBattle:true,activeTigerId:1,lockedTigerId:1,me:{x:0,y:0,face:0},tigers:[t,other],aggro:0,_combatTigerAttackAt:999999};
 const ctx={S,window:{TigerEngagement:rules},Date:{now:()=>now},Math,Number,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),dist:(x,y,a,b)=>Math.hypot(x-a,y-b),activeTiger:()=>t,equippedWeaponRange:()=>164,equippedWeapon:()=>({}),weaponRangeBand:()=>'mid',keepBattleTigerBesidePlayer(){},isBossTiger:()=>false,setBattleMsg(){},endBattle(){S.inBattle=false;},carcassDifficulty:()=>1,tigerPersonalityProfile:()=>({}),rand:()=>12,tigerDamageScale:()=>1,livingWorldPlayerDamageReduction:()=>0,worldEventMotionMods:()=>({}),liveOpsMissionModifierValue:(_k,v)=>v,missionShelterDamage:d=>d,shieldActiveNow:()=>false,setTigerIntent(){},triggerPhase18TigerMoment(){},emitDamagePopup(){},applyCombatKnockback(){},emitCombatParticles(){},emitCombatFx(){},triggerCombatInteraction(){},updateBattleButtons(){},updateAttackButton(){},renderBattleStatus(){},applyPlayerDamage:d=>damage+=d};
 vm.createContext(ctx);vm.runInContext(['soloTigerAttackWarningMs','soloTigerAttackSlotAvailable','soloTigerHitAllowed','tigerTurn','combatTick'].map(fn).join('\n'),ctx);
 return {ctx,S,t,other,at:n=>now=n,damage:()=>damage};
}
test('exact Solo Story warning tiers cover all 100 missions, including chapter boundaries and bosses',()=>{
 for(let level=1;level<=100;level++){const expected=level<=10?[1200,1400,1500]:level<=30?[1000,1200,1300]:[900,1100,1200];for(const [i,kind]of ['strike','pounce','charge'].entries()){const b=scene(level);b.ctx.tigerTurn(b.t,false,{kind});assert.equal(b.t._battleAttack.resolveAt-10000,expected[i]);assert.equal(b.damage(),0);}}
 for(const mode of ['Arcade','Survival'])assert.equal(rules.warningMs(mode,1,'pounce',650),650);
});
test('real Solo attack resolutions cannot hit early, hit once at expiry, and retain the same damage in every tier',()=>{
 for(const level of [1,10,11,30,31,100])for(const kind of ['strike','pounce','charge']){const b=scene(level);b.ctx.tigerTurn(b.t,false,{kind});const due=b.t._battleAttack.resolveAt;b.at(due-1);b.ctx.combatTick();assert.equal(b.damage(),0);b.at(due);b.ctx.combatTick();assert.equal(b.damage(),12);b.at(due+1);b.ctx.combatTick();assert.equal(b.damage(),12);}
});
test('a roll in the advertised final half-second dodges all warning types and stays engaged',()=>{
 for(const level of [1,10,11,30,31,100])for(const kind of ['strike','pounce','charge']){const b=scene(level);b.ctx.tigerTurn(b.t,false,{kind});const due=b.t._battleAttack.resolveAt;b.at(due-450);b.S.rollInvulnUntil=due+70;b.at(due);b.ctx.combatTick();assert.equal(b.damage(),0);assert(b.S.inBattle);}
});
test('early missions serialize field/battle warnings, block overlapping hits, and resume fairly',()=>{
 const b=scene(1);b.ctx.tigerTurn(b.t);b.ctx.tigerTurn(b.other);assert(!b.other._battleAttack);const due=b.t._battleAttack.resolveAt;b.at(due);b.ctx.combatTick();assert.equal(b.damage(),12);b.ctx.tigerTurn(b.other,false,{resolving:true,kind:'strike'});assert.equal(b.damage(),12);b.ctx.tigerTurn(b.other);assert(!b.other._battleAttack);b.at(due+350);b.ctx.tigerTurn(b.other);assert(b.other._battleAttack);
 const field=scene(10);field.t._fieldPounceTargetKind='player';field.t._fieldPounceResolveAt=11400;field.ctx.tigerTurn(field.other);assert(!field.other._battleAttack);field.t._fieldPounceResolveAt=0;field.ctx.tigerTurn(field.other);assert(field.other._battleAttack);
 const later=scene(11);later.ctx.tigerTurn(later.t);later.ctx.tigerTurn(later.other);assert(later.other._battleAttack);
});
test('countdown names the attack and teaches the existing roll window without changing Squad labels',()=>{
 const attack={kind:'pounce',x:0,y:0,startedAt:10000,resolveAt:11400};assert.match(reactions.warningState(attack,10000,{canRoll:true,countdown:true}).label,/POUNCE.*1.4s.*ROLL AT 0.5s/);assert.match(reactions.warningState(attack,11000,{canRoll:true,countdown:true}).label,/0.4s.*ROLL NOW/);assert.equal(reactions.warningState(attack,11400,{countdown:true}),null);assert.equal(reactions.warningState(attack,11000,{canRoll:true}).label,'POUNCE • ROLL');
});
test('player field pounces use the longer warning without changing civilian warning timing',()=>{
 const b=scene(1);b.S.inBattle=false;Object.assign(b.ctx,{livingTigerBalance:()=>({maxCoordinatedAttackers:2,warningMsMul:1.3,pounceCooldownMul:1}),TIGER_FIELD_POUNCE_TELEGRAPH_MS:760,TIGER_FIELD_POUNCE_COOLDOWN_MS:2000,TIGER_HUNT_STATES:{POUNCE:'pounce'},markTigerBehaviorAnim(){},interactionFeedback(){}});vm.runInContext(fn('startTigerFieldPounce'),b.ctx);assert(b.ctx.startTigerFieldPounce(b.t,b.S.me,'player',10000));assert.equal(b.t._fieldPounceResolveAt,11400);assert.equal(b.ctx.startTigerFieldPounce(b.other,b.S.me,'player',10000),false);b.t._fieldPounceCooldownUntil=0;assert(b.ctx.startTigerFieldPounce(b.t,{id:3,x:0,y:0},'civilian',10000));assert.equal(b.t._fieldPounceResolveAt,10988);
});
test('the mobile alert shows the actual countdown, prioritizes incoming damage and never invents a stale warning',()=>{
 let now=10000;const t={id:1,alive:true,hp:20,hpMax:100,_battleAttack:{kind:'pounce',startedAt:10000,resolveAt:11400,x:0,y:0}},S={inBattle:true,me:{x:0,y:0},tigers:[t],battleMsg:'pounce incoming'},alert={};const c={S,window:{TigerCombatReactions:reactions},Date:{now:()=>now},document:{getElementById:()=>alert},activeTiger:()=>t,captureWindowHp:()=>25,captureWindowMinHp:()=>1,canEngage:()=>false};vm.createContext(c);vm.runInContext(fn('renderFieldAlert'),c);c.renderFieldAlert(t);assert.match(alert.innerText,/POUNCE.*1.4s/);now=11000;c.renderFieldAlert(t);assert.match(alert.innerText,/ROLL NOW/);now=11400;c.renderFieldAlert(t);assert.equal(alert.innerText,'CAPTURE WINDOW OPEN — TAP CAPTURE');t.hp=100;c.renderFieldAlert(t);assert(!alert.innerText.includes('INCOMING'));S.paused=true;c.renderFieldAlert(t);assert.equal(alert.innerText,'');
});
test('mobile countdown refreshes independently of the slow-device full-HUD throttle',()=>{
 let now=1000,warnings=0,hud=0;const c={S:{mode:'Story',inBattle:true},performance:{now:()=>now},Date:{now:()=>now},document:{getElementById:()=>({dataset:{}})},__lastHudRender:1000,__lastAttackWarningRender:0,activeTiger:()=>({}),lockedTiger:()=>null,renderFieldAlert:()=>warnings++,renderHUD:()=>hud++,frameActiveEntityLoadScore:()=>70,frameLagTier:()=>2,isMobileViewport:()=>true,frameIsSlow:()=>true,performanceMode:()=>'PERFORMANCE',Math,Number};vm.createContext(c);vm.runInContext(fn('maybeRenderHUD'),c);c.maybeRenderHUD();assert.equal(warnings,1);assert.equal(hud,0);now+=100;c.maybeRenderHUD();assert.equal(warnings,2);assert.equal(hud,0);now+=1000;c.maybeRenderHUD();assert.equal(hud,1);
});
