const expedition=require('../../rescue-expedition');
const corridor=require('../../wildlife-corridor');
const expeditionStore=require('./rescue-expedition-store');
const expeditionMastery=require('../../expedition-mastery');
const expeditionMasteryStore=require('./expedition-mastery-store');
const rescueSchedule=require('./rescue-event-schedule');
const rescueEvent=require('../../live-rescue-event');
const rescueProfileScope=require('./rescue-profile-scope');
const eliteStore = require('./elite-store');
const organizer=require('../../armory-organizer');
const crypto = require("crypto");
const { getState, setState, setStateIfAbsent, compareAndSetState } = require("./metrics-store");
const ammoRules = require("../../ammo-modes");
const combatInterface=require("../../combat-interface");
const tigerIntelligence = require("../../tiger-intelligence");
const livingWorld = require("../../living-world");
const missionMapTruth = require("../../mission-map-truth");
const postCampaign = require("../../post-campaign");
const sanctuarySystem = require("../../sanctuary");
const fieldRadio = require("../../field-radio");
const tigerEncounters = require("../../tiger-encounters");
const tigerPursuit = require("../../tiger-pursuit");
const missionRoutes = require("../../mission-routes");
const fieldOperations = require("../../field-operations");
const civilianRescue = require("../../civilian-rescue");
const rescueTools = require("../../rescue-tools");
const escortTeamwork = require("../../escort-teamwork");
const missionDebrief = require("../../mission-debrief");
const masteryRewards = require("../../mastery-rewards");
const waterTerrain = require("../../water-terrain");
const chapterMaps = require("../../chapter-maps");
const combatFeel = require("../../combat-feel");
const visibleGear = require("../../visible-gear");

const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const sessionTtlMs=session=>session?.expedition?30*24*60*60*1000:SESSION_TTL_MS;
const MISSION_LIMIT_MS = 6 * 60 * 1000;
const RESPAWN_DELAY_MS = 3000;
const STARTING_LIVES = 1;
const MATCH_QUEUE_BUCKET_MS = 30 * 60 * 1000;
const MATCH_QUEUE_LANES = 8;
const LEADER_DISCONNECT_HANDOFF_MS = 45 * 1000;
const BOSS_HP_MAX = 1200;
const WORLD = Object.freeze({ width:1200, height:1100 });
const MAX_COOP_WORLD = Object.freeze({ width:4800, height:2800 });
const EXTRACTION = Object.freeze({ x:1045, y:735, r:92 });
const SPAWNS = Object.freeze([
  Object.freeze({ x:125, y:850 }),
  Object.freeze({ x:215, y:850 }),
]);
const CIVILIANS = Object.freeze([
  Object.freeze({ id:"civ_north", x:245, y:205, name:"Radio Operator", look:"field" }),
  Object.freeze({ id:"civ_market", x:445, y:735, name:"Field Medic", look:"medic" }),
  Object.freeze({ id:"civ_bridge", x:930, y:225, name:"Bridge Scout", look:"scout" }),
  Object.freeze({ id:"civ_river", x:790, y:935, name:"Evac Driver", look:"driver" }),
]);
const TIGER_DEFS = Object.freeze([
  Object.freeze({ id:"tiger_scout", name:"Scout Tiger", type:"Scout", hpMax:210, baseX:325, baseY:495, rangeX:72, rangeY:58, speed:.72, phase:.4 }),
  Object.freeze({ id:"tiger_ambush", name:"Ambush Tiger", type:"Standard", hpMax:260, baseX:760, baseY:245, rangeX:88, rangeY:64, speed:.54, phase:2.1 }),
  Object.freeze({ id:"tiger_guard", name:"Guard Tiger", type:"Armored", hpMax:330, baseX:900, baseY:735, rangeX:78, rangeY:72, speed:.47, phase:4.2 }),
  Object.freeze({ id:"night_fang_alpha", name:"Night Fang Alpha", type:"Alpha", hpMax:BOSS_HP_MAX, baseX:650, baseY:570, rangeX:140, rangeY:112, speed:.36, phase:1.25, boss:true }),
]);
const SHARED_STORY_MISSION_1 = Object.freeze({
  level:1,
  chapter:1,
  chapterName:"Forest Edge",
  title:"Story Mission 1",
  objective:"Escort 2 villagers from the jungle edge.",
  rescueRequired:2,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:Object.freeze(CIVILIANS.slice(0, 2)),
  tigers:Object.freeze([
    Object.freeze({ ...TIGER_DEFS[0], name:"Jungle Tiger", type:"Standard", hpMax:124, baseX:760, baseY:330, rangeX:86, rangeY:62 }),
    Object.freeze({ ...TIGER_DEFS[1], name:"Forest Scout", type:"Scout", hpMax:112, baseX:390, baseY:560, rangeX:74, rangeY:54 }),
  ]),
});
const CHAPTER7_TIGER_POSITIONS = Object.freeze([
  Object.freeze([175,300]), Object.freeze([305,500]), Object.freeze([435,285]), Object.freeze([555,515]),
  Object.freeze([680,305]), Object.freeze([805,520]), Object.freeze([925,315]), Object.freeze([250,705]),
  Object.freeze([475,720]), Object.freeze([680,690]), Object.freeze([835,725]), Object.freeze([965,700]),
  Object.freeze([585,390]), Object.freeze([895,515]), Object.freeze([365,635]), Object.freeze([735,445]),
  Object.freeze([1045,455]), Object.freeze([1080,625]),
]);
function chapter7TigerPack(prefix, label, count, options={}){
  const types = Array.isArray(options.types) ? options.types : [];
  const total = clamp(Math.floor(Number(count || 1)), 1, CHAPTER7_TIGER_POSITIONS.length);
  return Object.freeze(Array.from({ length:total }, (_, index)=>{
    const point = CHAPTER7_TIGER_POSITIONS[index];
    const type = types[index] || (index < Math.ceil(total * .25) ? "Scout" : (index < Math.ceil(total * .5) ? "Stalker" : (index < Math.ceil(total * .82) ? "Standard" : "Armored")));
    const hpBonus = type === "Armored" ? 155 : (type === "Stalker" ? 70 : (type === "Standard" ? 95 : 0));
    const speedBonus = type === "Scout" ? .14 : (type === "Stalker" ? .06 : (type === "Armored" ? -.12 : 0));
    return Object.freeze({
      id:`${prefix}_${index + 1}`,
      name:`${label} ${index + 1}`,
      type,
      hpMax:Math.max(250, Math.floor(Number(options.hpBase || 430) + hpBonus + index * Number(options.hpStep || 9))),
      baseX:point[0], baseY:point[1], rangeX:148 + (index % 4) * 8, rangeY:108 + (index % 3) * 8,
      speed:Math.max(.48, Number(options.speed || .88) + speedBonus + (index % 3) * .01), phase:.25 + index * .57,
    });
  }));
}
const SHARED_STORY_MISSIONS = Object.freeze({
  1:SHARED_STORY_MISSION_1,
  2:Object.freeze({
    level:2, chapter:1, chapterName:"Forest Edge", title:"Story Mission 2",
    objective:"Tigers attack a farm road. Escort 3 civilians to safety.", rescueRequired:3,
    world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze(CIVILIANS.slice(0, 3)),
    tigers:Object.freeze([
      Object.freeze({ ...TIGER_DEFS[0], name:"Farm Road Scout", type:"Scout", hpMax:132, baseX:350, baseY:500 }),
      Object.freeze({ ...TIGER_DEFS[1], name:"Farm Road Tiger", type:"Standard", hpMax:148, baseX:770, baseY:330 }),
      Object.freeze({ ...TIGER_DEFS[2], name:"Road Guard", type:"Armored", hpMax:176, baseX:900, baseY:720 }),
    ]),
  }),
  3:Object.freeze({
    level:3, chapter:1, chapterName:"Forest Edge", title:"Story Mission 3",
    objective:"First tiger encounter. Kill or capture 1 tiger, then extract.", rescueRequired:0,
    world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ ...TIGER_DEFS[0], name:"First Encounter Tiger", type:"Standard", hpMax:190, baseX:650, baseY:540, rangeX:105, rangeY:80 }),
    ]),
  }),
  4:Object.freeze({
    level:4, chapter:1, chapterName:"Forest Edge", title:"Story Mission 4",
    objective:"Rescue 3 villagers trapped near the jungle huts.", rescueRequired:3,
    world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze(CIVILIANS.slice(0, 3)),
    tigers:Object.freeze([
      Object.freeze({ ...TIGER_DEFS[0], name:"Hut Stalker", type:"Scout", hpMax:148, baseX:300, baseY:320 }),
      Object.freeze({ ...TIGER_DEFS[1], name:"Village Tiger", type:"Standard", hpMax:168, baseX:820, baseY:520 }),
    ]),
  }),
  5:Object.freeze({
    level:5, chapter:1, chapterName:"Forest Edge", title:"Story Mission 5",
    objective:"Escort 4 civilians through the jungle trail.", rescueRequired:4,
    world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:CIVILIANS,
    tigers:Object.freeze([
      Object.freeze({ ...TIGER_DEFS[0], name:"Trail Scout", type:"Scout", hpMax:154, baseX:325, baseY:495 }),
      Object.freeze({ ...TIGER_DEFS[1], name:"Trail Tiger", type:"Standard", hpMax:176, baseX:760, baseY:245 }),
      Object.freeze({ ...TIGER_DEFS[2], name:"Trail Guard", type:"Armored", hpMax:205, baseX:900, baseY:735 }),
    ]),
  }),
  6:Object.freeze({
    level:6, chapter:1, chapterName:"The First Attack", title:"Story Mission 6",
    objective:"Tigers attack from tall grass. Clear the hidden pack together.", rescueRequired:0,
    timeLimitMs:7 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"story6_grass_scout", name:"Grassline Scout", type:"Scout", hpMax:180, baseX:315, baseY:360, rangeX:104, rangeY:76, speed:.78, phase:.5 }),
      Object.freeze({ id:"story6_hidden_hunter", name:"Hidden Hunter", type:"Standard", hpMax:210, baseX:675, baseY:535, rangeX:122, rangeY:94, speed:.66, phase:2.6 }),
      Object.freeze({ id:"story6_reed_stalker", name:"Reed Stalker", type:"Standard", hpMax:225, baseX:930, baseY:700, rangeX:116, rangeY:90, speed:.70, phase:4.4 }),
    ]),
  }),
  7:Object.freeze({
    level:7, chapter:1, chapterName:"The First Attack", title:"Story Mission 7",
    objective:"Escort the injured villager to the safe zone, clear the road tigers, and extract.", rescueRequired:1,
    timeLimitMs:7 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([
      Object.freeze({ id:"story7_injured_villager", x:515, y:330, name:"Injured Villager", look:"medic", injured:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"story7_road_scout", name:"Roadside Scout", type:"Scout", hpMax:195, baseX:405, baseY:540, rangeX:98, rangeY:78, speed:.76, phase:.9 }),
      Object.freeze({ id:"story7_escort_breaker", name:"Escort Breaker", type:"Armored", hpMax:260, baseX:865, baseY:690, rangeX:104, rangeY:86, speed:.54, phase:3.8 }),
    ]),
  }),
  8:Object.freeze({
    level:8, chapter:1, chapterName:"The First Attack", title:"Story Mission 8",
    objective:"Capture your first tiger for research, then extract together.", rescueRequired:0, captureRequired:1,
    timeLimitMs:7 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"story8_research_tiger", name:"Research Tiger", type:"Standard", hpMax:280, baseX:650, baseY:535, rangeX:138, rangeY:106, speed:.64, phase:1.7 }),
    ]),
  }),
  9:Object.freeze({
    level:9, chapter:1, chapterName:"The First Attack", title:"Story Mission 9",
    objective:"Multiple tigers attack the village gate. Defend the gate and clear the pack.", rescueRequired:0,
    timeLimitMs:8 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"story9_north_gate", name:"North Gate Prowler", type:"Scout", hpMax:205, baseX:285, baseY:425, rangeX:104, rangeY:80, speed:.80, phase:.4 }),
      Object.freeze({ id:"story9_center_gate", name:"Center Gate Tiger", type:"Standard", hpMax:235, baseX:540, baseY:335, rangeX:118, rangeY:92, speed:.68, phase:2.0 }),
      Object.freeze({ id:"story9_wall_stalker", name:"Wall Stalker", type:"Standard", hpMax:245, baseX:790, baseY:480, rangeX:110, rangeY:88, speed:.70, phase:3.6 }),
      Object.freeze({ id:"story9_gate_breaker", name:"Gate Breaker", type:"Armored", hpMax:310, baseX:925, baseY:710, rangeX:100, rangeY:84, speed:.52, phase:5.0 }),
    ]),
  }),
  10:Object.freeze({
    level:10, chapter:1, chapterName:"The First Attack", title:"Story Mission 10",
    objective:"Boss: Alpha Tiger appears near the village. Defeat or capture the Alpha, then extract.", rescueRequired:0,
    timeLimitMs:8 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"story10_village_alpha", name:"Village Alpha", type:"Alpha", hpMax:1000, baseX:655, baseY:570, rangeX:172, rangeY:136, speed:.43, phase:1.25, boss:true }),
    ]),
  }),
  11:Object.freeze({
    level:11, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 11",
    objective:"Escort four villagers through the narrow jungle path, clear the patrol, and extract.", rescueRequired:4,
    timeLimitMs:8 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s11_path_mid", x:520, y:445, r:125, label:"Narrow Path Midpoint" }),
      Object.freeze({ id:"s11_path_exit", x:860, y:625, r:125, label:"Narrow Path Exit" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s11_path_elder", x:260, y:220, name:"Path Elder", look:"field" }),
      Object.freeze({ id:"s11_family_guide", x:475, y:410, name:"Family Guide", look:"scout" }),
      Object.freeze({ id:"s11_trail_worker", x:760, y:265, name:"Trail Worker", look:"driver" }),
      Object.freeze({ id:"s11_village_scout", x:900, y:700, name:"Village Scout", look:"medic" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s11_path_scout", name:"Path Scout", type:"Scout", hpMax:235, baseX:340, baseY:500, rangeX:105, rangeY:78, speed:.80, phase:.5 }),
      Object.freeze({ id:"s11_bend_stalker", name:"Bend Stalker", type:"Standard", hpMax:275, baseX:680, baseY:350, rangeX:126, rangeY:94, speed:.69, phase:2.5 }),
      Object.freeze({ id:"s11_narrow_guard", name:"Narrow Path Guard", type:"Armored", hpMax:335, baseX:900, baseY:720, rangeX:106, rangeY:86, speed:.54, phase:4.7 }),
    ]),
  }),
  12:Object.freeze({
    level:12, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 12",
    objective:"Killing a tiger increases the surviving pack's aggression. Clear or capture the pack together.", rescueRequired:0,
    dangerNote:"Every tiger killed adds 2 damage to the surviving tigers. Captures do not raise aggression.", aggressionLabel:"Rising Blood Aggression", aggressionPerKill:2,
    timeLimitMs:8 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s12_blood_scout", name:"Blood Trail Scout", type:"Scout", hpMax:245, baseX:290, baseY:420, rangeX:112, rangeY:82, speed:.84, phase:.4 }),
      Object.freeze({ id:"s12_rage_hunter", name:"Rage Hunter", type:"Standard", hpMax:290, baseX:520, baseY:300, rangeX:132, rangeY:98, speed:.72, phase:1.8 }),
      Object.freeze({ id:"s12_blood_stalker", name:"Blood Stalker", type:"Standard", hpMax:305, baseX:790, baseY:500, rangeX:126, rangeY:96, speed:.74, phase:3.5 }),
      Object.freeze({ id:"s12_rage_guard", name:"Rage Guard", type:"Armored", hpMax:370, baseX:925, baseY:720, rangeX:108, rangeY:88, speed:.57, phase:5.1 }),
    ]),
  }),
  13:Object.freeze({
    level:13, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 13",
    objective:"Capture two tigers for the scientists, clear the remaining threat, and extract.", rescueRequired:0, captureRequired:2,
    timeLimitMs:9 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s13_sample_scout", name:"Sample Scout", type:"Scout", hpMax:260, baseX:315, baseY:390, rangeX:114, rangeY:84, speed:.80, phase:.7 }),
      Object.freeze({ id:"s13_sample_tiger", name:"Research Sample Tiger", type:"Standard", hpMax:320, baseX:660, baseY:510, rangeX:138, rangeY:105, speed:.68, phase:2.6 }),
      Object.freeze({ id:"s13_sample_guard", name:"Sample Guard", type:"Armored", hpMax:385, baseX:920, baseY:700, rangeX:112, rangeY:90, speed:.55, phase:4.8 }),
    ]),
  }),
  14:Object.freeze({
    level:14, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 14",
    objective:"Protect Doctor Amara, escort her to safety, clear the tigers, and extract.", rescueRequired:1,
    timeLimitMs:8 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([
      Object.freeze({ id:"s14_doctor_amara", x:560, y:315, name:"Doctor Amara", look:"medic", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s14_clinic_scout", name:"Clinic Scout", type:"Scout", hpMax:255, baseX:330, baseY:480, rangeX:108, rangeY:82, speed:.82, phase:.6 }),
      Object.freeze({ id:"s14_doctor_hunter", name:"Doctor Hunter", type:"Standard", hpMax:310, baseX:700, baseY:410, rangeX:132, rangeY:102, speed:.71, phase:2.7 }),
      Object.freeze({ id:"s14_clinic_guard", name:"Clinic Guard", type:"Armored", hpMax:380, baseX:910, baseY:710, rangeX:108, rangeY:88, speed:.54, phase:4.9 }),
    ]),
  }),
  15:Object.freeze({
    level:15, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 15",
    objective:"Tigers ambush the caravan. Rescue all four crew members, clear the ambush, and extract.", rescueRequired:4,
    timeLimitMs:9 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s15_route_1", x:390, y:550, r:130, label:"Caravan Rally Point" }),
      Object.freeze({ id:"s15_route_2", x:660, y:550, r:130, label:"Caravan Crossroads" }),
      Object.freeze({ id:"s15_route_3", x:900, y:675, r:130, label:"Caravan Safe Approach" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s15_driver", x:245, y:300, name:"Caravan Driver", look:"driver" }),
      Object.freeze({ id:"s15_merchant", x:465, y:520, name:"Caravan Merchant", look:"field" }),
      Object.freeze({ id:"s15_medic", x:735, y:295, name:"Caravan Medic", look:"medic" }),
      Object.freeze({ id:"s15_guard", x:925, y:690, name:"Caravan Guard", look:"scout" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s15_road_scout", name:"Caravan Scout", type:"Scout", hpMax:270, baseX:300, baseY:430, rangeX:112, rangeY:84, speed:.84, phase:.5 }),
      Object.freeze({ id:"s15_wagon_stalker", name:"Wagon Stalker", type:"Standard", hpMax:320, baseX:520, baseY:350, rangeX:132, rangeY:100, speed:.72, phase:2.0 }),
      Object.freeze({ id:"s15_cargo_hunter", name:"Cargo Hunter", type:"Standard", hpMax:335, baseX:780, baseY:510, rangeX:126, rangeY:98, speed:.70, phase:3.7 }),
      Object.freeze({ id:"s15_caravan_breaker", name:"Caravan Breaker", type:"Armored", hpMax:405, baseX:930, baseY:720, rangeX:108, rangeY:90, speed:.55, phase:5.2 }),
    ]),
  }),
  16:Object.freeze({
    level:16, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 16",
    objective:"Escort five civilians through the forest, clear the tiger patrol, and extract.", rescueRequired:5,
    timeLimitMs:9 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s16_forest_mid", x:545, y:430, r:125, label:"Forest Midpoint" }),
      Object.freeze({ id:"s16_forest_exit", x:850, y:650, r:125, label:"Forest Exit" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s16_forester", x:230, y:230, name:"Forester", look:"field" }),
      Object.freeze({ id:"s16_ranger", x:410, y:465, name:"Forest Ranger", look:"scout" }),
      Object.freeze({ id:"s16_healer", x:595, y:260, name:"Village Healer", look:"medic" }),
      Object.freeze({ id:"s16_farmer", x:790, y:510, name:"Forest Farmer", look:"driver" }),
      Object.freeze({ id:"s16_guide", x:930, y:705, name:"Trail Guide", look:"field" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s16_forest_scout", name:"Forest Scout", type:"Scout", hpMax:275, baseX:315, baseY:390, rangeX:116, rangeY:86, speed:.84, phase:.4 }),
      Object.freeze({ id:"s16_tree_stalker", name:"Tree Stalker", type:"Standard", hpMax:330, baseX:585, baseY:540, rangeX:136, rangeY:104, speed:.71, phase:2.2 }),
      Object.freeze({ id:"s16_trail_hunter", name:"Trail Hunter", type:"Standard", hpMax:345, baseX:790, baseY:330, rangeX:128, rangeY:98, speed:.73, phase:3.8 }),
      Object.freeze({ id:"s16_forest_guard", name:"Forest Guard", type:"Armored", hpMax:420, baseX:925, baseY:715, rangeX:110, rangeY:90, speed:.55, phase:5.3 }),
    ]),
  }),
  17:Object.freeze({
    level:17, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 17",
    objective:"Rescue four children hiding in the village, clear the prowlers, and extract.", rescueRequired:4,
    timeLimitMs:9 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([
      Object.freeze({ id:"s17_child_maya", x:250, y:245, name:"Maya", look:"field", child:true }),
      Object.freeze({ id:"s17_child_leo", x:480, y:385, name:"Leo", look:"scout", child:true }),
      Object.freeze({ id:"s17_child_nia", x:735, y:250, name:"Nia", look:"medic", child:true }),
      Object.freeze({ id:"s17_child_omar", x:905, y:680, name:"Omar", look:"driver", child:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s17_home_scout", name:"Village Home Scout", type:"Scout", hpMax:280, baseX:320, baseY:450, rangeX:114, rangeY:84, speed:.85, phase:.6 }),
      Object.freeze({ id:"s17_alley_stalker", name:"Village Alley Stalker", type:"Standard", hpMax:340, baseX:665, baseY:370, rangeX:136, rangeY:102, speed:.72, phase:2.8 }),
      Object.freeze({ id:"s17_square_guard", name:"Village Square Guard", type:"Armored", hpMax:430, baseX:910, baseY:710, rangeX:112, rangeY:92, speed:.56, phase:4.9 }),
    ]),
  }),
  18:Object.freeze({
    level:18, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 18",
    objective:"Capture two aggressive pack tigers, clear the remaining pack, and extract together.", rescueRequired:0, captureRequired:2,
    dangerNote:"Aggressive pack tigers deal 2 extra damage at close range.", aggressionLabel:"Aggressive Capture Pack", hazardDamageBonus:2,
    timeLimitMs:9 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s18_pack_scout", name:"Aggressive Pack Scout", type:"Scout", hpMax:295, baseX:300, baseY:400, rangeX:118, rangeY:88, speed:.88, phase:.5 }),
      Object.freeze({ id:"s18_pack_hunter", name:"Aggressive Pack Hunter", type:"Standard", hpMax:350, baseX:535, baseY:305, rangeX:140, rangeY:106, speed:.76, phase:2.0 }),
      Object.freeze({ id:"s18_pack_stalker", name:"Aggressive Pack Stalker", type:"Standard", hpMax:365, baseX:785, baseY:500, rangeX:134, rangeY:102, speed:.77, phase:3.7 }),
      Object.freeze({ id:"s18_pack_guard", name:"Aggressive Pack Guard", type:"Armored", hpMax:445, baseX:930, baseY:710, rangeX:112, rangeY:92, speed:.59, phase:5.2 }),
    ]),
  }),
  19:Object.freeze({
    level:19, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 19",
    objective:"Survive the high-aggression tiger swarm, clear all nine threats, and extract.", rescueRequired:0,
    dangerNote:"The swarm attacks faster and deals 4 extra damage at close range.", aggressionLabel:"High Aggression", hazardDamageBonus:4, hazardCooldownMs:900,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s19_swarm_1", name:"Swarm Scout One", type:"Scout", hpMax:240, baseX:225, baseY:350, rangeX:110, rangeY:82, speed:.92, phase:.2 }),
      Object.freeze({ id:"s19_swarm_2", name:"Swarm Scout Two", type:"Scout", hpMax:250, baseX:410, baseY:260, rangeX:116, rangeY:86, speed:.94, phase:1.1 }),
      Object.freeze({ id:"s19_swarm_3", name:"Swarm Hunter One", type:"Standard", hpMax:300, baseX:585, baseY:430, rangeX:138, rangeY:104, speed:.80, phase:2.0 }),
      Object.freeze({ id:"s19_swarm_4", name:"Swarm Hunter Two", type:"Standard", hpMax:310, baseX:760, baseY:290, rangeX:136, rangeY:102, speed:.82, phase:2.8 }),
      Object.freeze({ id:"s19_swarm_5", name:"Swarm Hunter Three", type:"Standard", hpMax:320, baseX:930, baseY:410, rangeX:134, rangeY:100, speed:.84, phase:3.6 }),
      Object.freeze({ id:"s19_swarm_6", name:"Swarm Prowler One", type:"Scout", hpMax:270, baseX:285, baseY:690, rangeX:118, rangeY:88, speed:.93, phase:4.4 }),
      Object.freeze({ id:"s19_swarm_7", name:"Swarm Prowler Two", type:"Standard", hpMax:325, baseX:500, baseY:750, rangeX:134, rangeY:102, speed:.82, phase:5.2 }),
      Object.freeze({ id:"s19_swarm_8", name:"Swarm Guard One", type:"Armored", hpMax:390, baseX:740, baseY:690, rangeX:114, rangeY:92, speed:.64, phase:6.0 }),
      Object.freeze({ id:"s19_swarm_9", name:"Swarm Guard Two", type:"Armored", hpMax:410, baseX:955, baseY:735, rangeX:112, rangeY:90, speed:.65, phase:6.8 }),
    ]),
  }),
  20:Object.freeze({
    level:20, chapter:2, chapterName:"Blood in the Jungle", title:"Story Mission 20",
    objective:"Boss: Blood Tiger appears. Defeat or capture it before Blood Rage overwhelms the squad.", rescueRequired:0,
    dangerNote:"Blood Rage activates below 35% health: the Blood Tiger attacks faster and deals 6 extra damage.", aggressionLabel:"Blood Tiger Boss", hazardDamageBonus:3,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s20_blood_tiger", name:"Blood Tiger", type:"Berserker", hpMax:1800, baseX:655, baseY:565, rangeX:190, rangeY:150, speed:.50, phase:1.2, boss:true, bloodRage:true }),
    ]),
  }),
  21:Object.freeze({
    level:21, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 21",
    objective:"Escort the four-person research team through the Deep Jungle route, clear the tiger patrol, and extract.", rescueRequired:4,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s21_research_camp", x:390, y:390, r:125, label:"Research Camp" }),
      Object.freeze({ id:"s21_sample_site", x:665, y:520, r:125, label:"Sample Site" }),
      Object.freeze({ id:"s21_deep_exit", x:905, y:690, r:125, label:"Deep Jungle Exit" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s21_lead_biologist", x:240, y:245, name:"Lead Biologist", look:"medic", vip:true }),
      Object.freeze({ id:"s21_field_researcher", x:455, y:420, name:"Field Researcher", look:"field" }),
      Object.freeze({ id:"s21_sample_technician", x:735, y:270, name:"Sample Technician", look:"driver" }),
      Object.freeze({ id:"s21_radio_analyst", x:915, y:690, name:"Radio Analyst", look:"scout" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s21_territory_scout", name:"Territory Scout", type:"Scout", hpMax:305, baseX:315, baseY:455, rangeX:120, rangeY:88, speed:.88, phase:.4 }),
      Object.freeze({ id:"s21_brush_stalker", name:"Brush Stalker", type:"Stalker", hpMax:365, baseX:555, baseY:320, rangeX:145, rangeY:108, speed:.76, phase:2.0 }),
      Object.freeze({ id:"s21_camp_hunter", name:"Research Camp Hunter", type:"Standard", hpMax:385, baseX:785, baseY:515, rangeX:138, rangeY:104, speed:.73, phase:3.7 }),
      Object.freeze({ id:"s21_pack_guard", name:"Deep Jungle Guard", type:"Armored", hpMax:470, baseX:935, baseY:715, rangeX:114, rangeY:92, speed:.59, phase:5.1 }),
    ]),
  }),
  22:Object.freeze({
    level:22, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 22",
    objective:"Find the tigers hiding in tall grass, clear the concealed pack, and extract together.", rescueRequired:0,
    dangerNote:"Tall-grass tigers begin suspicious and close distance quickly after gunfire. Watch their awareness labels and stay together.", aggressionLabel:"Tall Grass Ambush", hazardDamageBonus:1,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s22_grass_scout", name:"Grassline Scout", type:"Scout", hpMax:290, baseX:245, baseY:370, rangeX:126, rangeY:92, speed:.92, phase:.2 }),
      Object.freeze({ id:"s22_hidden_hunter", name:"Hidden Hunter", type:"Stalker", hpMax:355, baseX:455, baseY:270, rangeX:150, rangeY:110, speed:.80, phase:1.5 }),
      Object.freeze({ id:"s22_reed_stalker", name:"Reed Stalker", type:"Stalker", hpMax:370, baseX:665, baseY:505, rangeX:148, rangeY:112, speed:.81, phase:2.8 }),
      Object.freeze({ id:"s22_brush_mauler", name:"Brush Mauler", type:"Standard", hpMax:395, baseX:835, baseY:340, rangeX:140, rangeY:106, speed:.76, phase:4.1 }),
      Object.freeze({ id:"s22_grass_guard", name:"Grassland Guard", type:"Armored", hpMax:485, baseX:940, baseY:710, rangeX:116, rangeY:94, speed:.60, phase:5.5 }),
    ]),
  }),
  23:Object.freeze({
    level:23, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 23",
    objective:"Use Rubber ammunition to weaken and capture the Veil Tiger alive, clear its two guards, and extract.", rescueRequired:0, captureRequired:1,
    captureTargetIds:Object.freeze(["s23_veil_tiger"]),
    dangerNote:"Only the Veil Tiger counts for the capture objective. A Real-ammo hit makes it ineligible, so begin and remain on Rubber ammunition.", aggressionLabel:"Live Stealth Capture",
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s23_veil_scout", name:"Veil Scout", type:"Scout", hpMax:315, baseX:330, baseY:440, rangeX:126, rangeY:94, speed:.91, phase:.5 }),
      Object.freeze({ id:"s23_veil_tiger", name:"Veil Tiger", type:"Stalker", hpMax:620, baseX:655, baseY:520, rangeX:185, rangeY:142, speed:.78, phase:2.2 }),
      Object.freeze({ id:"s23_veil_guard", name:"Veil Guard", type:"Armored", hpMax:500, baseX:925, baseY:700, rangeX:118, rangeY:96, speed:.60, phase:4.8 }),
    ]),
  }),
  24:Object.freeze({
    level:24, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 24",
    objective:"Escort five villagers through the river trail checkpoints, clear the riverbank tigers, and extract.", rescueRequired:5,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s24_river_entry", x:360, y:420, r:125, label:"River Trail Entry" }),
      Object.freeze({ id:"s24_river_crossing", x:645, y:625, r:125, label:"River Crossing" }),
      Object.freeze({ id:"s24_far_bank", x:900, y:720, r:125, label:"Far Bank Safe Route" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s24_river_guide", x:230, y:250, name:"River Guide", look:"scout" }),
      Object.freeze({ id:"s24_fisher", x:420, y:420, name:"Village Fisher", look:"driver" }),
      Object.freeze({ id:"s24_healer", x:590, y:260, name:"River Healer", look:"medic" }),
      Object.freeze({ id:"s24_farmer", x:770, y:520, name:"River Farmer", look:"field" }),
      Object.freeze({ id:"s24_elder", x:925, y:700, name:"River Elder", look:"field", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s24_bank_scout", name:"Riverbank Scout", type:"Scout", hpMax:320, baseX:305, baseY:430, rangeX:124, rangeY:92, speed:.89, phase:.4 }),
      Object.freeze({ id:"s24_reed_hunter", name:"Reed Hunter", type:"Stalker", hpMax:380, baseX:560, baseY:350, rangeX:146, rangeY:110, speed:.78, phase:2.1 }),
      Object.freeze({ id:"s24_crossing_tiger", name:"Crossing Tiger", type:"Standard", hpMax:410, baseX:785, baseY:535, rangeX:140, rangeY:108, speed:.74, phase:3.8 }),
      Object.freeze({ id:"s24_far_bank_guard", name:"Far Bank Guard", type:"Armored", hpMax:505, baseX:930, baseY:710, rangeX:116, rangeY:94, speed:.60, phase:5.3 }),
    ]),
  }),
  25:Object.freeze({
    level:25, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 25",
    objective:"Survive the jungle bridge ambush, secure all three bridge checkpoints, clear the pack, and extract.", rescueRequired:0,
    dangerNote:"The bridge pack hits from both banks and deals 2 extra close-range damage. Secure each checkpoint with both soldiers.", aggressionLabel:"Bridge Ambush", hazardDamageBonus:2, hazardCooldownMs:1050,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s25_bridge_approach", x:355, y:510, r:125, label:"Bridge Approach" }),
      Object.freeze({ id:"s25_bridge_center", x:635, y:640, r:125, label:"Jungle Bridge Center" }),
      Object.freeze({ id:"s25_far_bank", x:900, y:700, r:125, label:"Far Bank Perimeter" }),
    ]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s25_bridge_scout_1", name:"Bridge Scout One", type:"Scout", hpMax:315, baseX:275, baseY:405, rangeX:128, rangeY:94, speed:.93, phase:.3 }),
      Object.freeze({ id:"s25_bridge_scout_2", name:"Bridge Scout Two", type:"Scout", hpMax:325, baseX:440, baseY:690, rangeX:128, rangeY:96, speed:.94, phase:1.3 }),
      Object.freeze({ id:"s25_center_hunter", name:"Bridge Center Hunter", type:"Stalker", hpMax:395, baseX:655, baseY:520, rangeX:152, rangeY:114, speed:.80, phase:2.5 }),
      Object.freeze({ id:"s25_bank_mauler", name:"Far Bank Mauler", type:"Standard", hpMax:420, baseX:825, baseY:365, rangeX:140, rangeY:108, speed:.76, phase:4.0 }),
      Object.freeze({ id:"s25_bridge_guard", name:"Bridge Guard", type:"Armored", hpMax:520, baseX:945, baseY:710, rangeX:118, rangeY:96, speed:.62, phase:5.4 }),
    ]),
  }),
  26:Object.freeze({
    level:26, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 26",
    objective:"Find the lost hunter, escort him through both return checkpoints, clear the pursuing tigers, and extract.", rescueRequired:1,
    timeLimitMs:10 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s26_hunter_rally", x:545, y:430, r:125, label:"Hunter Rally Point" }),
      Object.freeze({ id:"s26_return_trail", x:865, y:680, r:125, label:"Return Trail" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s26_lost_hunter", x:585, y:285, name:"Lost Hunter", look:"scout", vip:true, injured:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s26_track_scout", name:"Hunter Track Scout", type:"Scout", hpMax:325, baseX:305, baseY:465, rangeX:126, rangeY:94, speed:.91, phase:.5 }),
      Object.freeze({ id:"s26_trail_stalker", name:"Trail Stalker", type:"Stalker", hpMax:395, baseX:570, baseY:420, rangeX:150, rangeY:114, speed:.80, phase:2.2 }),
      Object.freeze({ id:"s26_pursuit_tiger", name:"Pursuit Tiger", type:"Standard", hpMax:425, baseX:800, baseY:525, rangeX:140, rangeY:108, speed:.77, phase:3.8 }),
      Object.freeze({ id:"s26_return_guard", name:"Return Trail Guard", type:"Armored", hpMax:525, baseX:930, baseY:710, rangeX:118, rangeY:96, speed:.62, phase:5.2 }),
    ]),
  }),
  27:Object.freeze({
    level:27, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 27",
    objective:"Escort five survivors through the abandoned camp checkpoints, clear the occupying pack, and extract.", rescueRequired:5,
    timeLimitMs:11 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s27_camp_gate", x:360, y:390, r:125, label:"Abandoned Camp Gate" }),
      Object.freeze({ id:"s27_supply_yard", x:655, y:515, r:125, label:"Empty Supply Yard" }),
      Object.freeze({ id:"s27_escape_lane", x:900, y:700, r:125, label:"Camp Escape Lane" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s27_camp_cook", x:235, y:245, name:"Camp Cook", look:"field" }),
      Object.freeze({ id:"s27_radio_guard", x:420, y:410, name:"Radio Guard", look:"scout" }),
      Object.freeze({ id:"s27_supply_medic", x:590, y:270, name:"Supply Medic", look:"medic" }),
      Object.freeze({ id:"s27_mechanic", x:780, y:510, name:"Camp Mechanic", look:"driver" }),
      Object.freeze({ id:"s27_route_lead", x:925, y:690, name:"Route Leader", look:"field", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s27_gate_scout", name:"Camp Gate Scout", type:"Scout", hpMax:335, baseX:285, baseY:420, rangeX:128, rangeY:96, speed:.93, phase:.4 }),
      Object.freeze({ id:"s27_tent_stalker", name:"Tent Stalker", type:"Stalker", hpMax:400, baseX:485, baseY:305, rangeX:152, rangeY:114, speed:.81, phase:1.7 }),
      Object.freeze({ id:"s27_yard_hunter", name:"Supply Yard Hunter", type:"Standard", hpMax:430, baseX:675, baseY:525, rangeX:144, rangeY:110, speed:.77, phase:3.0 }),
      Object.freeze({ id:"s27_lane_mauler", name:"Escape Lane Mauler", type:"Standard", hpMax:445, baseX:835, baseY:370, rangeX:140, rangeY:108, speed:.78, phase:4.2 }),
      Object.freeze({ id:"s27_camp_guard", name:"Abandoned Camp Guard", type:"Armored", hpMax:545, baseX:940, baseY:710, rangeX:120, rangeY:98, speed:.63, phase:5.5 }),
    ]),
  }),
  28:Object.freeze({
    level:28, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 28",
    objective:"Survive the large tiger pack attack, clear all eight threats, and extract together.", rescueRequired:0,
    dangerNote:"Eight coordinated tigers attack faster and deal 3 extra close-range damage. Real-ammo kills make the surviving pack even more aggressive.", aggressionLabel:"Large Pack Attack", hazardDamageBonus:3, hazardCooldownMs:875,
    timeLimitMs:11 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s28_pack_1", name:"Deep Pack Scout One", type:"Scout", hpMax:295, baseX:225, baseY:350, rangeX:126, rangeY:94, speed:.96, phase:.2 }),
      Object.freeze({ id:"s28_pack_2", name:"Deep Pack Scout Two", type:"Scout", hpMax:305, baseX:405, baseY:255, rangeX:128, rangeY:96, speed:.97, phase:1.0 }),
      Object.freeze({ id:"s28_pack_3", name:"Deep Pack Stalker One", type:"Stalker", hpMax:375, baseX:565, baseY:430, rangeX:152, rangeY:114, speed:.84, phase:1.9 }),
      Object.freeze({ id:"s28_pack_4", name:"Deep Pack Stalker Two", type:"Stalker", hpMax:385, baseX:745, baseY:290, rangeX:150, rangeY:112, speed:.85, phase:2.8 }),
      Object.freeze({ id:"s28_pack_5", name:"Deep Pack Hunter One", type:"Standard", hpMax:410, baseX:925, baseY:410, rangeX:144, rangeY:110, speed:.82, phase:3.7 }),
      Object.freeze({ id:"s28_pack_6", name:"Deep Pack Hunter Two", type:"Standard", hpMax:420, baseX:305, baseY:695, rangeX:142, rangeY:108, speed:.82, phase:4.6 }),
      Object.freeze({ id:"s28_pack_7", name:"Deep Pack Guard One", type:"Armored", hpMax:510, baseX:650, baseY:720, rangeX:120, rangeY:98, speed:.66, phase:5.5 }),
      Object.freeze({ id:"s28_pack_8", name:"Deep Pack Guard Two", type:"Armored", hpMax:530, baseX:940, baseY:715, rangeX:120, rangeY:98, speed:.67, phase:6.4 }),
    ]),
  }),
  29:Object.freeze({
    level:29, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 29",
    objective:"Escort all seven civilians through the landing-zone checkpoints, clear the tigers, and board the helicopter zone together.", rescueRequired:7,
    extractionType:"helicopter",
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s29_lz_approach", x:365, y:420, r:130, label:"Helicopter LZ Approach" }),
      Object.freeze({ id:"s29_lz_perimeter", x:650, y:545, r:130, label:"Helicopter Perimeter" }),
      Object.freeze({ id:"s29_boarding_zone", x:905, y:700, r:130, label:"Helicopter Boarding Zone" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s29_civilian_1", x:210, y:230, name:"Village Teacher", look:"field" }),
      Object.freeze({ id:"s29_civilian_2", x:350, y:410, name:"Village Medic", look:"medic" }),
      Object.freeze({ id:"s29_civilian_3", x:490, y:245, name:"Radio Operator", look:"scout" }),
      Object.freeze({ id:"s29_civilian_4", x:620, y:520, name:"Village Driver", look:"driver" }),
      Object.freeze({ id:"s29_civilian_5", x:745, y:270, name:"Forest Worker", look:"field" }),
      Object.freeze({ id:"s29_civilian_6", x:855, y:510, name:"Village Nurse", look:"medic" }),
      Object.freeze({ id:"s29_civilian_7", x:930, y:690, name:"Village Elder", look:"field", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s29_lz_scout", name:"Landing Zone Scout", type:"Scout", hpMax:345, baseX:285, baseY:430, rangeX:130, rangeY:98, speed:.95, phase:.4 }),
      Object.freeze({ id:"s29_lz_stalker", name:"Landing Zone Stalker", type:"Stalker", hpMax:420, baseX:505, baseY:325, rangeX:154, rangeY:116, speed:.83, phase:1.9 }),
      Object.freeze({ id:"s29_perimeter_hunter", name:"Perimeter Hunter", type:"Standard", hpMax:450, baseX:690, baseY:525, rangeX:146, rangeY:112, speed:.79, phase:3.1 }),
      Object.freeze({ id:"s29_boarding_mauler", name:"Boarding Zone Mauler", type:"Standard", hpMax:465, baseX:845, baseY:360, rangeX:142, rangeY:110, speed:.80, phase:4.3 }),
      Object.freeze({ id:"s29_lz_guard", name:"Landing Zone Guard", type:"Armored", hpMax:565, baseX:945, baseY:715, rangeX:122, rangeY:100, speed:.64, phase:5.6 }),
    ]),
  }),
  30:Object.freeze({
    level:30, chapter:3, chapterName:"The Deep Jungle", title:"Story Mission 30",
    objective:"Track down the Stealth Tiger boss, defeat or capture it, and extract to finish Chapter 3.", rescueRequired:0,
    dangerNote:"The Stealth Tiger moves quickly through concealment and deals 4 extra close-range damage. Watch its awareness state before it attacks.", aggressionLabel:"Stealth Tiger Boss", hazardDamageBonus:4, hazardCooldownMs:900,
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s30_stealth_tiger", name:"Stealth Tiger", type:"Stalker", hpMax:2200, baseX:655, baseY:565, rangeX:220, rangeY:168, speed:.58, phase:1.25, boss:true }),
    ]),
  }),
  31:Object.freeze({
    level:31, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 31",
    objective:"Search four abandoned homes, find all four survivors, clear the prowlers, and escort everyone to extraction.", rescueRequired:4, checkpointsBeforeRescue:true,
    timeLimitMs:11 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s31_home_north", x:280, y:260, r:120, label:"North Abandoned Home" }),
      Object.freeze({ id:"s31_home_market", x:505, y:455, r:120, label:"Market Abandoned Home" }),
      Object.freeze({ id:"s31_home_east", x:765, y:285, r:120, label:"East Abandoned Home" }),
      Object.freeze({ id:"s31_home_river", x:910, y:700, r:120, label:"Riverside Abandoned Home" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s31_survivor_north", x:285, y:270, name:"North Home Survivor", look:"field" }),
      Object.freeze({ id:"s31_survivor_market", x:510, y:465, name:"Market Home Survivor", look:"medic" }),
      Object.freeze({ id:"s31_survivor_east", x:770, y:295, name:"East Home Survivor", look:"scout" }),
      Object.freeze({ id:"s31_survivor_river", x:915, y:710, name:"Riverside Survivor", look:"driver" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s31_alley_scout", name:"Empty Alley Scout", type:"Scout", hpMax:350, baseX:350, baseY:520, rangeX:132, rangeY:98, speed:.95, phase:.4 }),
      Object.freeze({ id:"s31_home_stalker", name:"Abandoned Home Stalker", type:"Stalker", hpMax:430, baseX:625, baseY:340, rangeX:158, rangeY:118, speed:.83, phase:2.2 }),
      Object.freeze({ id:"s31_river_hunter", name:"Riverside Hunter", type:"Standard", hpMax:455, baseX:820, baseY:545, rangeX:146, rangeY:112, speed:.79, phase:3.9 }),
      Object.freeze({ id:"s31_village_guard", name:"Village Ruin Guard", type:"Armored", hpMax:560, baseX:940, baseY:720, rangeX:122, rangeY:100, speed:.64, phase:5.4 }),
    ]),
  }),
  32:Object.freeze({
    level:32, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 32",
    objective:"Patrol the abandoned village streets, clear all six roaming tigers, and extract together.", rescueRequired:0,
    dangerNote:"Street tigers use buildings and intersections to close distance. Their patrol deals 2 extra close-range damage.", aggressionLabel:"Village Street Patrol", hazardDamageBonus:2,
    timeLimitMs:11 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s32_street_1", name:"North Street Scout", type:"Scout", hpMax:330, baseX:230, baseY:350, rangeX:132, rangeY:98, speed:.97, phase:.2 }),
      Object.freeze({ id:"s32_street_2", name:"Market Street Scout", type:"Scout", hpMax:340, baseX:410, baseY:255, rangeX:134, rangeY:100, speed:.98, phase:1.1 }),
      Object.freeze({ id:"s32_street_3", name:"Crossroad Stalker", type:"Stalker", hpMax:420, baseX:600, baseY:465, rangeX:158, rangeY:120, speed:.85, phase:2.2 }),
      Object.freeze({ id:"s32_street_4", name:"East Street Hunter", type:"Standard", hpMax:450, baseX:790, baseY:300, rangeX:148, rangeY:114, speed:.81, phase:3.3 }),
      Object.freeze({ id:"s32_street_5", name:"South Street Hunter", type:"Standard", hpMax:465, baseX:480, baseY:715, rangeX:146, rangeY:112, speed:.82, phase:4.5 }),
      Object.freeze({ id:"s32_street_6", name:"Village Street Guard", type:"Armored", hpMax:575, baseX:940, baseY:710, rangeX:122, rangeY:100, speed:.65, phase:5.7 }),
    ]),
  }),
  33:Object.freeze({
    level:33, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 33",
    objective:"Escort six village survivors through three safe-route checkpoints, clear the tigers, and extract.", rescueRequired:6,
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s33_safe_lane", x:370, y:405, r:130, label:"Marked Safe Lane" }),
      Object.freeze({ id:"s33_clinic_rally", x:650, y:535, r:130, label:"Abandoned Clinic Rally" }),
      Object.freeze({ id:"s33_evac_approach", x:905, y:700, r:130, label:"Survivor Evac Approach" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s33_survivor_1", x:215, y:235, name:"Village Carpenter", look:"field" }),
      Object.freeze({ id:"s33_survivor_2", x:355, y:410, name:"Village Nurse", look:"medic" }),
      Object.freeze({ id:"s33_survivor_3", x:500, y:255, name:"Village Scout", look:"scout" }),
      Object.freeze({ id:"s33_survivor_4", x:645, y:530, name:"Village Driver", look:"driver" }),
      Object.freeze({ id:"s33_survivor_5", x:790, y:285, name:"Village Teacher", look:"field" }),
      Object.freeze({ id:"s33_survivor_6", x:920, y:695, name:"Village Elder", look:"field", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s33_route_scout", name:"Safe Route Scout", type:"Scout", hpMax:355, baseX:305, baseY:455, rangeX:132, rangeY:100, speed:.96, phase:.5 }),
      Object.freeze({ id:"s33_clinic_stalker", name:"Clinic Stalker", type:"Stalker", hpMax:435, baseX:565, baseY:340, rangeX:158, rangeY:120, speed:.84, phase:2.1 }),
      Object.freeze({ id:"s33_evac_hunter", name:"Evac Route Hunter", type:"Standard", hpMax:470, baseX:800, baseY:525, rangeX:148, rangeY:114, speed:.80, phase:3.8 }),
      Object.freeze({ id:"s33_route_guard", name:"Safe Zone Guard", type:"Armored", hpMax:580, baseX:935, baseY:715, rangeX:124, rangeY:102, speed:.65, phase:5.3 }),
    ]),
  }),
  34:Object.freeze({
    level:34, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 34",
    objective:"Use Rubber ammunition to capture three tigers alive for the village study, clear the remaining threats, and extract.", rescueRequired:0, captureRequired:3,
    dangerNote:"Three live captures are mandatory. Real ammunition permanently disqualifies the tiger it hits from the study.", aggressionLabel:"Triple Research Capture",
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s34_sample_scout", name:"Village Sample Scout", type:"Scout", hpMax:350, baseX:260, baseY:370, rangeX:132, rangeY:100, speed:.95, phase:.3 }),
      Object.freeze({ id:"s34_sample_stalker", name:"Village Sample Stalker", type:"Stalker", hpMax:430, baseX:455, baseY:270, rangeX:158, rangeY:120, speed:.84, phase:1.5 }),
      Object.freeze({ id:"s34_sample_tiger", name:"Village Sample Tiger", type:"Standard", hpMax:460, baseX:650, baseY:510, rangeX:150, rangeY:114, speed:.80, phase:2.8 }),
      Object.freeze({ id:"s34_sample_hunter", name:"Village Sample Hunter", type:"Standard", hpMax:475, baseX:825, baseY:350, rangeX:148, rangeY:114, speed:.81, phase:4.1 }),
      Object.freeze({ id:"s34_sample_guard", name:"Village Sample Guard", type:"Armored", hpMax:590, baseX:940, baseY:710, rangeX:124, rangeY:102, speed:.65, phase:5.5 }),
    ]),
  }),
  35:Object.freeze({
    level:35, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 35",
    objective:"Rescue the five-person evacuation convoy, secure its three route checkpoints, clear the ambush, and extract.", rescueRequired:5,
    dangerNote:"The convoy route is under a coordinated ambush. Both soldiers must secure every checkpoint before the vehicles can advance.", aggressionLabel:"Evacuation Convoy Ambush", hazardDamageBonus:2,
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, extractionType:"vehicle", spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s35_convoy_rally", x:370, y:520, r:130, label:"Convoy Rally Point" }),
      Object.freeze({ id:"s35_convoy_crossroad", x:650, y:520, r:130, label:"Convoy Crossroad" }),
      Object.freeze({ id:"s35_convoy_exit", x:900, y:690, r:130, label:"Convoy Exit Lane" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s35_convoy_driver", x:235, y:285, name:"Evacuation Driver", look:"driver", vip:true }),
      Object.freeze({ id:"s35_convoy_medic", x:420, y:495, name:"Evacuation Medic", look:"medic" }),
      Object.freeze({ id:"s35_convoy_guard", x:590, y:275, name:"Convoy Guard", look:"scout" }),
      Object.freeze({ id:"s35_convoy_mechanic", x:775, y:510, name:"Convoy Mechanic", look:"field" }),
      Object.freeze({ id:"s35_convoy_dispatcher", x:925, y:690, name:"Evacuation Dispatcher", look:"field" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s35_road_scout", name:"Convoy Road Scout", type:"Scout", hpMax:365, baseX:285, baseY:430, rangeX:134, rangeY:100, speed:.97, phase:.4 }),
      Object.freeze({ id:"s35_wreck_stalker", name:"Convoy Wreck Stalker", type:"Stalker", hpMax:445, baseX:475, baseY:315, rangeX:160, rangeY:120, speed:.85, phase:1.8 }),
      Object.freeze({ id:"s35_cargo_hunter", name:"Evacuation Cargo Hunter", type:"Standard", hpMax:475, baseX:675, baseY:525, rangeX:150, rangeY:114, speed:.81, phase:3.0 }),
      Object.freeze({ id:"s35_exit_mauler", name:"Exit Lane Mauler", type:"Standard", hpMax:490, baseX:835, baseY:365, rangeX:148, rangeY:114, speed:.81, phase:4.3 }),
      Object.freeze({ id:"s35_convoy_guard_tiger", name:"Convoy Breaker", type:"Armored", hpMax:605, baseX:945, baseY:715, rangeX:126, rangeY:102, speed:.66, phase:5.6 }),
    ]),
  }),
  36:Object.freeze({
    level:36, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 36",
    objective:"Protect Doctor Imani while both soldiers collect samples at three research sites, clear the tigers, and extract.", rescueRequired:1,
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s36_sample_north", x:375, y:390, r:125, label:"North Sample Site" }),
      Object.freeze({ id:"s36_sample_center", x:650, y:520, r:125, label:"Center Sample Site" }),
      Object.freeze({ id:"s36_sample_east", x:890, y:680, r:125, label:"East Sample Site" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s36_doctor_imani", x:540, y:300, name:"Doctor Imani", look:"medic", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s36_sample_scout", name:"Sample Site Scout", type:"Scout", hpMax:370, baseX:305, baseY:455, rangeX:134, rangeY:100, speed:.97, phase:.5 }),
      Object.freeze({ id:"s36_scientist_stalker", name:"Scientist Stalker", type:"Stalker", hpMax:450, baseX:570, baseY:350, rangeX:160, rangeY:122, speed:.85, phase:2.2 }),
      Object.freeze({ id:"s36_research_hunter", name:"Research Site Hunter", type:"Standard", hpMax:485, baseX:800, baseY:520, rangeX:150, rangeY:116, speed:.81, phase:3.8 }),
      Object.freeze({ id:"s36_sample_guard", name:"Research Guard Tiger", type:"Armored", hpMax:615, baseX:935, baseY:710, rangeX:126, rangeY:104, speed:.66, phase:5.2 }),
    ]),
  }),
  37:Object.freeze({
    level:37, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 37",
    objective:"Escort six civilians through the burning village route, avoid the fire zones, clear the tigers, and extract.", rescueRequired:6,
    dangerNote:"Burning-building zones deal 8 damage every 1.4 seconds. Follow the marked route around the flames and keep the civilians moving.", aggressionLabel:"Burning Village", fireHazardDamage:8, fireHazardCooldownMs:1400,
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    fireZones:Object.freeze([
      Object.freeze({ id:"s37_fire_north", x:350, y:300, r:72, label:"North House Fire" }),
      Object.freeze({ id:"s37_fire_market", x:570, y:465, r:80, label:"Market Fire" }),
      Object.freeze({ id:"s37_fire_east", x:800, y:320, r:74, label:"East Block Fire" }),
      Object.freeze({ id:"s37_fire_south", x:735, y:680, r:82, label:"South Block Fire" }),
    ]),
    checkpoints:Object.freeze([
      Object.freeze({ id:"s37_fire_route_1", x:390, y:520, r:125, label:"Clear Fire Lane" }),
      Object.freeze({ id:"s37_fire_route_2", x:670, y:575, r:125, label:"Burning Market Bypass" }),
      Object.freeze({ id:"s37_fire_route_3", x:910, y:705, r:125, label:"Fire Rescue Exit" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s37_civilian_1", x:205, y:235, name:"North Block Survivor", look:"field" }),
      Object.freeze({ id:"s37_civilian_2", x:350, y:475, name:"Market Survivor", look:"medic" }),
      Object.freeze({ id:"s37_civilian_3", x:495, y:260, name:"Village Fire Warden", look:"scout", vip:true }),
      Object.freeze({ id:"s37_civilian_4", x:640, y:545, name:"East Block Survivor", look:"driver" }),
      Object.freeze({ id:"s37_civilian_5", x:785, y:275, name:"School Survivor", look:"field" }),
      Object.freeze({ id:"s37_civilian_6", x:925, y:690, name:"South Block Survivor", look:"field" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s37_smoke_scout", name:"Smoke Scout", type:"Scout", hpMax:370, baseX:285, baseY:430, rangeX:134, rangeY:100, speed:.98, phase:.4 }),
      Object.freeze({ id:"s37_flame_stalker", name:"Flame Stalker", type:"Stalker", hpMax:455, baseX:475, baseY:320, rangeX:160, rangeY:122, speed:.86, phase:1.8 }),
      Object.freeze({ id:"s37_market_hunter", name:"Burning Market Hunter", type:"Standard", hpMax:490, baseX:675, baseY:525, rangeX:152, rangeY:116, speed:.82, phase:3.0 }),
      Object.freeze({ id:"s37_ember_mauler", name:"Ember Mauler", type:"Standard", hpMax:505, baseX:835, baseY:370, rangeX:150, rangeY:114, speed:.82, phase:4.3 }),
      Object.freeze({ id:"s37_fire_guard", name:"Burning Village Guard", type:"Armored", hpMax:625, baseX:945, baseY:715, rangeX:126, rangeY:104, speed:.67, phase:5.6 }),
    ]),
  }),
  38:Object.freeze({
    level:38, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 38",
    objective:"Hold the town center against the ten-tiger swarm, clear every threat, and extract together.", rescueRequired:0,
    dangerNote:"Ten tigers converge on the town center with a faster attack cycle and 4 extra close-range damage.", aggressionLabel:"Town Center Swarm", hazardDamageBonus:4, hazardCooldownMs:825,
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s38_swarm_1", name:"Town Scout One", type:"Scout", hpMax:320, baseX:205, baseY:335, rangeX:132, rangeY:100, speed:1.00, phase:.1 }),
      Object.freeze({ id:"s38_swarm_2", name:"Town Scout Two", type:"Scout", hpMax:330, baseX:360, baseY:245, rangeX:134, rangeY:100, speed:1.01, phase:.8 }),
      Object.freeze({ id:"s38_swarm_3", name:"Town Scout Three", type:"Scout", hpMax:340, baseX:515, baseY:400, rangeX:136, rangeY:102, speed:1.02, phase:1.5 }),
      Object.freeze({ id:"s38_swarm_4", name:"Town Stalker One", type:"Stalker", hpMax:415, baseX:670, baseY:275, rangeX:160, rangeY:122, speed:.88, phase:2.2 }),
      Object.freeze({ id:"s38_swarm_5", name:"Town Stalker Two", type:"Stalker", hpMax:425, baseX:830, baseY:420, rangeX:160, rangeY:122, speed:.89, phase:2.9 }),
      Object.freeze({ id:"s38_swarm_6", name:"Town Hunter One", type:"Standard", hpMax:460, baseX:950, baseY:290, rangeX:150, rangeY:116, speed:.84, phase:3.6 }),
      Object.freeze({ id:"s38_swarm_7", name:"Town Hunter Two", type:"Standard", hpMax:470, baseX:300, baseY:700, rangeX:150, rangeY:116, speed:.85, phase:4.3 }),
      Object.freeze({ id:"s38_swarm_8", name:"Town Hunter Three", type:"Standard", hpMax:480, baseX:550, baseY:735, rangeX:152, rangeY:118, speed:.85, phase:5.0 }),
      Object.freeze({ id:"s38_swarm_9", name:"Town Guard One", type:"Armored", hpMax:570, baseX:760, baseY:690, rangeX:126, rangeY:104, speed:.69, phase:5.7 }),
      Object.freeze({ id:"s38_swarm_10", name:"Town Guard Two", type:"Armored", hpMax:590, baseX:955, baseY:720, rangeX:128, rangeY:104, speed:.70, phase:6.4 }),
    ]),
  }),
  39:Object.freeze({
    level:39, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 39",
    objective:"Survive the massive twelve-tiger village pack, clear every threat, and reach extraction together.", rescueRequired:0,
    dangerNote:"Twelve coordinated tigers hunt across the village. The pack begins with 5 extra damage and attacks faster at close range.", aggressionLabel:"Massive Village Pack", hazardDamageBonus:5, hazardCooldownMs:775,
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s39_pack_1", name:"Massive Pack Scout One", type:"Scout", hpMax:320, baseX:185, baseY:300, rangeX:132, rangeY:100, speed:1.02, phase:.1 }),
      Object.freeze({ id:"s39_pack_2", name:"Massive Pack Scout Two", type:"Scout", hpMax:330, baseX:335, baseY:420, rangeX:134, rangeY:102, speed:1.03, phase:.7 }),
      Object.freeze({ id:"s39_pack_3", name:"Massive Pack Scout Three", type:"Scout", hpMax:340, baseX:470, baseY:245, rangeX:136, rangeY:102, speed:1.04, phase:1.3 }),
      Object.freeze({ id:"s39_pack_4", name:"Massive Pack Stalker One", type:"Stalker", hpMax:420, baseX:600, baseY:430, rangeX:162, rangeY:124, speed:.90, phase:1.9 }),
      Object.freeze({ id:"s39_pack_5", name:"Massive Pack Stalker Two", type:"Stalker", hpMax:430, baseX:740, baseY:260, rangeX:162, rangeY:124, speed:.91, phase:2.5 }),
      Object.freeze({ id:"s39_pack_6", name:"Massive Pack Stalker Three", type:"Stalker", hpMax:440, baseX:875, baseY:430, rangeX:164, rangeY:126, speed:.92, phase:3.1 }),
      Object.freeze({ id:"s39_pack_7", name:"Massive Pack Hunter One", type:"Standard", hpMax:470, baseX:955, baseY:275, rangeX:152, rangeY:118, speed:.86, phase:3.7 }),
      Object.freeze({ id:"s39_pack_8", name:"Massive Pack Hunter Two", type:"Standard", hpMax:480, baseX:260, baseY:710, rangeX:152, rangeY:118, speed:.87, phase:4.3 }),
      Object.freeze({ id:"s39_pack_9", name:"Massive Pack Hunter Three", type:"Standard", hpMax:490, baseX:470, baseY:735, rangeX:154, rangeY:120, speed:.87, phase:4.9 }),
      Object.freeze({ id:"s39_pack_10", name:"Massive Pack Hunter Four", type:"Standard", hpMax:500, baseX:670, baseY:690, rangeX:154, rangeY:120, speed:.88, phase:5.5 }),
      Object.freeze({ id:"s39_pack_11", name:"Massive Pack Guard One", type:"Armored", hpMax:600, baseX:830, baseY:735, rangeX:128, rangeY:106, speed:.71, phase:6.1 }),
      Object.freeze({ id:"s39_pack_12", name:"Massive Pack Guard Two", type:"Armored", hpMax:620, baseX:960, baseY:700, rangeX:130, rangeY:106, speed:.72, phase:6.7 }),
    ]),
  }),
  40:Object.freeze({
    level:40, chapter:4, chapterName:"Abandoned Villages", title:"Story Mission 40",
    objective:"Defeat or capture both Twin Alpha Tigers, then extract together to finish Chapter 4.", rescueRequired:0,
    dangerNote:"Ashclaw and Ruinstripe hunt as a pair. When one twin falls, its death adds 3 damage to the surviving Alpha.", aggressionLabel:"Twin Alpha Bosses", hazardDamageBonus:4, aggressionPerKill:3, hazardCooldownMs:850,
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s40_ashclaw_alpha", name:"Ashclaw Alpha", type:"Alpha", hpMax:1850, baseX:500, baseY:525, rangeX:205, rangeY:158, speed:.58, phase:.7, boss:true }),
      Object.freeze({ id:"s40_ruinstripe_alpha", name:"Ruinstripe Alpha", type:"Alpha", hpMax:1850, baseX:795, baseY:545, rangeX:205, rangeY:158, speed:.59, phase:3.6, boss:true }),
    ]),
  }),
  41:Object.freeze({
    level:41, chapter:5, chapterName:"River Territory", title:"Story Mission 41",
    objective:"Escort six civilians across the broken bridge, secure all three crossing checkpoints, clear the river tigers, and extract together.", rescueRequired:6,
    dangerNote:"The center bridge is broken. Keep both soldiers and the civilians on the marked plank route across the river.", aggressionLabel:"Broken Bridge Crossing",
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.58,
    waterZones:Object.freeze([Object.freeze({ id:"s41_river", x:555, y:545, rx:520, ry:105, label:"Broken Bridge River" })]),
    checkpoints:Object.freeze([
      Object.freeze({ id:"s41_bridge_entry", x:305, y:500, r:125, label:"Broken Bridge Entry" }),
      Object.freeze({ id:"s41_plank_crossing", x:555, y:545, r:115, label:"Emergency Plank Crossing" }),
      Object.freeze({ id:"s41_far_bank", x:830, y:600, r:125, label:"Far Riverbank Rally" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s41_civilian_1", x:205, y:245, name:"Bridge Engineer", look:"scout", vip:true }),
      Object.freeze({ id:"s41_civilian_2", x:315, y:390, name:"River Farmer", look:"field" }),
      Object.freeze({ id:"s41_civilian_3", x:430, y:260, name:"Village Nurse", look:"medic" }),
      Object.freeze({ id:"s41_civilian_4", x:560, y:420, name:"Boat Mechanic", look:"driver" }),
      Object.freeze({ id:"s41_civilian_5", x:710, y:270, name:"Fisher", look:"field" }),
      Object.freeze({ id:"s41_civilian_6", x:865, y:430, name:"River Guide", look:"scout" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s41_bank_scout", name:"Broken Bank Scout", type:"Scout", hpMax:385, baseX:300, baseY:455, rangeX:140, rangeY:102, speed:.99, phase:.4 }),
      Object.freeze({ id:"s41_bridge_stalker", name:"Bridge Plank Stalker", type:"Stalker", hpMax:465, baseX:545, baseY:540, rangeX:165, rangeY:120, speed:.87, phase:2.0 }),
      Object.freeze({ id:"s41_far_bank_hunter", name:"Far Bank Hunter", type:"Standard", hpMax:505, baseX:785, baseY:590, rangeX:152, rangeY:116, speed:.83, phase:3.7 }),
      Object.freeze({ id:"s41_crossing_guard", name:"Broken Bridge Guard", type:"Armored", hpMax:640, baseX:945, baseY:710, rangeX:130, rangeY:106, speed:.68, phase:5.4 }),
    ]),
  }),
  42:Object.freeze({
    level:42, chapter:5, chapterName:"River Territory", title:"Story Mission 42",
    objective:"Clear all seven tigers attacking the riverbank and extract together.", rescueRequired:0,
    dangerNote:"Riverbank tigers use reeds and shallow water to close distance. Water slows both soldiers while the pack keeps full speed.", aggressionLabel:"Riverbank Attack", hazardDamageBonus:2,
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.60,
    waterZones:Object.freeze([Object.freeze({ id:"s42_riverbank", x:565, y:590, rx:525, ry:125, label:"Riverbank Shallows" })]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s42_bank_1", name:"West Bank Scout", type:"Scout", hpMax:350, baseX:205, baseY:420, rangeX:138, rangeY:102, speed:1.00, phase:.2 }),
      Object.freeze({ id:"s42_bank_2", name:"Reed Scout", type:"Scout", hpMax:360, baseX:360, baseY:585, rangeX:140, rangeY:104, speed:1.01, phase:1.0 }),
      Object.freeze({ id:"s42_bank_3", name:"Shallow Stalker", type:"Stalker", hpMax:440, baseX:505, baseY:430, rangeX:164, rangeY:122, speed:.88, phase:1.9 }),
      Object.freeze({ id:"s42_bank_4", name:"Riverbank Stalker", type:"Stalker", hpMax:450, baseX:650, baseY:605, rangeX:164, rangeY:122, speed:.89, phase:2.8 }),
      Object.freeze({ id:"s42_bank_5", name:"East Bank Hunter", type:"Standard", hpMax:490, baseX:790, baseY:445, rangeX:152, rangeY:116, speed:.84, phase:3.7 }),
      Object.freeze({ id:"s42_bank_6", name:"Delta Hunter", type:"Standard", hpMax:505, baseX:910, baseY:610, rangeX:154, rangeY:118, speed:.85, phase:4.6 }),
      Object.freeze({ id:"s42_bank_7", name:"Riverbank Guard", type:"Armored", hpMax:625, baseX:965, baseY:725, rangeX:130, rangeY:106, speed:.69, phase:5.5 }),
    ]),
  }),
  43:Object.freeze({
    level:43, chapter:5, chapterName:"River Territory", title:"Story Mission 43",
    objective:"Use Rubber ammunition to capture the named River Tiger alive, clear its guards, and extract together.", rescueRequired:0, captureRequired:1,
    captureTargetIds:Object.freeze(["s43_currentstripe"]),
    dangerNote:"Currentstripe must be captured alive. A Real-ammo hit permanently disqualifies it from this research mission.", aggressionLabel:"River Tiger Capture",
    timeLimitMs:12 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.62,
    waterZones:Object.freeze([Object.freeze({ id:"s43_capture_pool", x:610, y:520, rx:315, ry:150, label:"Currentstripe Pool" })]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s43_reed_scout", name:"Currentstripe Scout", type:"Scout", hpMax:380, baseX:330, baseY:390, rangeX:140, rangeY:104, speed:.99, phase:.5 }),
      Object.freeze({ id:"s43_currentstripe", name:"Currentstripe River Tiger", type:"Standard", hpMax:760, baseX:610, baseY:520, rangeX:185, rangeY:140, speed:.82, phase:2.2 }),
      Object.freeze({ id:"s43_pool_stalker", name:"Capture Pool Stalker", type:"Stalker", hpMax:475, baseX:790, baseY:390, rangeX:166, rangeY:124, speed:.88, phase:3.8 }),
      Object.freeze({ id:"s43_bank_guard", name:"River Study Guard", type:"Armored", hpMax:650, baseX:945, baseY:710, rangeX:130, rangeY:106, speed:.69, phase:5.4 }),
    ]),
  }),
  44:Object.freeze({
    level:44, chapter:5, chapterName:"River Territory", title:"Story Mission 44",
    objective:"Rescue the wounded villager, escort them across the water through three safe crossings, clear the tigers, and extract.", rescueRequired:1,
    dangerNote:"The wounded villager follows slowly. Both soldiers must secure every shallow-water crossing before the escort can continue.", aggressionLabel:"Wounded Water Escort",
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.52,
    waterZones:Object.freeze([Object.freeze({ id:"s44_floodwater", x:575, y:550, rx:525, ry:135, label:"Flooded Crossing" })]),
    checkpoints:Object.freeze([
      Object.freeze({ id:"s44_shallow_entry", x:330, y:500, r:125, label:"Shallow Water Entry" }),
      Object.freeze({ id:"s44_midstream", x:585, y:555, r:120, label:"Midstream Safety Point" }),
      Object.freeze({ id:"s44_dry_bank", x:855, y:625, r:125, label:"Dry Bank Medical Rally" }),
    ]),
    civilians:Object.freeze([Object.freeze({ id:"s44_wounded_villager", x:245, y:320, name:"Wounded River Villager", look:"medic", vip:true, injured:true })]),
    tigers:Object.freeze([
      Object.freeze({ id:"s44_water_scout", name:"Floodwater Scout", type:"Scout", hpMax:390, baseX:340, baseY:480, rangeX:142, rangeY:104, speed:1.00, phase:.4 }),
      Object.freeze({ id:"s44_crossing_stalker", name:"Crossing Stalker", type:"Stalker", hpMax:475, baseX:590, baseY:555, rangeX:166, rangeY:124, speed:.88, phase:2.1 }),
      Object.freeze({ id:"s44_bank_hunter", name:"Medical Route Hunter", type:"Standard", hpMax:515, baseX:820, baseY:615, rangeX:154, rangeY:118, speed:.84, phase:3.8 }),
      Object.freeze({ id:"s44_rescue_guard", name:"Wounded Escort Guard", type:"Armored", hpMax:655, baseX:950, baseY:720, rangeX:130, rangeY:106, speed:.69, phase:5.4 }),
    ]),
  }),
  45:Object.freeze({
    level:45, chapter:5, chapterName:"River Territory", title:"Story Mission 45",
    objective:"Break the eight-tiger crossing ambush, secure all three river checkpoints, and extract together.", rescueRequired:0,
    dangerNote:"The ambush attacks from both banks while the current slows soldiers in the water. Secure the crossing in order.", aggressionLabel:"River Crossing Ambush", hazardDamageBonus:3, hazardCooldownMs:875,
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.56,
    waterZones:Object.freeze([Object.freeze({ id:"s45_ambush_current", x:560, y:535, rx:525, ry:125, label:"Ambush Current" })]),
    checkpoints:Object.freeze([
      Object.freeze({ id:"s45_west_bank", x:305, y:470, r:125, label:"West Bank Defense" }),
      Object.freeze({ id:"s45_crossing_center", x:560, y:535, r:120, label:"Crossing Center" }),
      Object.freeze({ id:"s45_east_bank", x:845, y:610, r:125, label:"East Bank Defense" }),
    ]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s45_ambush_1", name:"West Bank Scout", type:"Scout", hpMax:350, baseX:205, baseY:410, rangeX:138, rangeY:102, speed:1.01, phase:.1 }),
      Object.freeze({ id:"s45_ambush_2", name:"Reed Scout", type:"Scout", hpMax:360, baseX:355, baseY:590, rangeX:140, rangeY:104, speed:1.02, phase:.9 }),
      Object.freeze({ id:"s45_ambush_3", name:"Current Stalker One", type:"Stalker", hpMax:440, baseX:500, baseY:430, rangeX:164, rangeY:122, speed:.89, phase:1.7 }),
      Object.freeze({ id:"s45_ambush_4", name:"Current Stalker Two", type:"Stalker", hpMax:450, baseX:640, baseY:605, rangeX:166, rangeY:124, speed:.90, phase:2.5 }),
      Object.freeze({ id:"s45_ambush_5", name:"East Bank Hunter One", type:"Standard", hpMax:485, baseX:770, baseY:445, rangeX:152, rangeY:116, speed:.85, phase:3.3 }),
      Object.freeze({ id:"s45_ambush_6", name:"East Bank Hunter Two", type:"Standard", hpMax:495, baseX:885, baseY:610, rangeX:154, rangeY:118, speed:.86, phase:4.1 }),
      Object.freeze({ id:"s45_ambush_7", name:"Crossing Guard One", type:"Armored", hpMax:600, baseX:420, baseY:700, rangeX:130, rangeY:106, speed:.70, phase:4.9 }),
      Object.freeze({ id:"s45_ambush_8", name:"Crossing Guard Two", type:"Armored", hpMax:620, baseX:960, baseY:720, rangeX:132, rangeY:108, speed:.71, phase:5.7 }),
    ]),
  }),
  46:Object.freeze({
    level:46, chapter:5, chapterName:"River Territory", title:"Story Mission 46",
    objective:"Protect the four-person supply convoy, secure its three river-road checkpoints, clear the attackers, and extract.", rescueRequired:4,
    dangerNote:"The supply trucks cannot advance until both soldiers secure each flooded road checkpoint.", aggressionLabel:"River Supply Convoy", hazardDamageBonus:2,
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.64,
    waterZones:Object.freeze([Object.freeze({ id:"s46_flooded_road", x:580, y:585, rx:510, ry:95, label:"Flooded Convoy Road" })]),
    checkpoints:Object.freeze([
      Object.freeze({ id:"s46_supply_rally", x:340, y:455, r:130, label:"Supply Convoy Rally" }),
      Object.freeze({ id:"s46_flooded_road", x:615, y:555, r:130, label:"Flooded Road Crossing" }),
      Object.freeze({ id:"s46_river_depot", x:895, y:680, r:130, label:"River Supply Depot" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s46_driver", x:230, y:275, name:"Supply Driver", look:"driver", vip:true }),
      Object.freeze({ id:"s46_medic", x:430, y:425, name:"Convoy Medic", look:"medic" }),
      Object.freeze({ id:"s46_guard", x:650, y:300, name:"Supply Guard", look:"scout" }),
      Object.freeze({ id:"s46_mechanic", x:850, y:520, name:"Truck Mechanic", look:"field" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s46_road_scout", name:"Flooded Road Scout", type:"Scout", hpMax:395, baseX:300, baseY:430, rangeX:142, rangeY:104, speed:1.00, phase:.4 }),
      Object.freeze({ id:"s46_supply_stalker", name:"Supply Stalker", type:"Stalker", hpMax:480, baseX:510, baseY:335, rangeX:166, rangeY:124, speed:.89, phase:1.8 }),
      Object.freeze({ id:"s46_convoy_hunter", name:"Convoy Hunter", type:"Standard", hpMax:520, baseX:700, baseY:560, rangeX:154, rangeY:118, speed:.85, phase:3.0 }),
      Object.freeze({ id:"s46_depot_mauler", name:"River Depot Mauler", type:"Standard", hpMax:535, baseX:855, baseY:390, rangeX:154, rangeY:118, speed:.86, phase:4.2 }),
      Object.freeze({ id:"s46_supply_guard_tiger", name:"Supply Route Guard", type:"Armored", hpMax:670, baseX:950, baseY:715, rangeX:132, rangeY:108, speed:.70, phase:5.5 }),
    ]),
  }),
  47:Object.freeze({
    level:47, chapter:5, chapterName:"River Territory", title:"Story Mission 47",
    objective:"Escort seven civilians through the river-camp route, clear every tiger, and reach camp extraction together.", rescueRequired:7,
    dangerNote:"Keep the group together through the flooded approach and secure all three camp checkpoints.", aggressionLabel:"River Camp Escort",
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.62,
    waterZones:Object.freeze([Object.freeze({ id:"s47_camp_approach", x:600, y:585, rx:510, ry:110, label:"River Camp Approach" })]),
    checkpoints:Object.freeze([
      Object.freeze({ id:"s47_trail_marker", x:350, y:440, r:130, label:"River Trail Marker" }),
      Object.freeze({ id:"s47_camp_approach", x:640, y:555, r:130, label:"River Camp Approach" }),
      Object.freeze({ id:"s47_camp_gate", x:910, y:690, r:130, label:"River Camp Gate" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s47_civilian_1", x:195, y:230, name:"River Camp Cook", look:"field" }),
      Object.freeze({ id:"s47_civilian_2", x:315, y:390, name:"Camp Nurse", look:"medic" }),
      Object.freeze({ id:"s47_civilian_3", x:440, y:245, name:"Boat Scout", look:"scout" }),
      Object.freeze({ id:"s47_civilian_4", x:560, y:420, name:"Camp Driver", look:"driver" }),
      Object.freeze({ id:"s47_civilian_5", x:690, y:265, name:"River Worker", look:"field" }),
      Object.freeze({ id:"s47_civilian_6", x:815, y:505, name:"Camp Medic", look:"medic" }),
      Object.freeze({ id:"s47_civilian_7", x:930, y:690, name:"River Camp Leader", look:"scout", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s47_camp_scout", name:"Camp Trail Scout", type:"Scout", hpMax:400, baseX:285, baseY:430, rangeX:142, rangeY:104, speed:1.00, phase:.4 }),
      Object.freeze({ id:"s47_approach_stalker", name:"Camp Approach Stalker", type:"Stalker", hpMax:485, baseX:505, baseY:335, rangeX:166, rangeY:124, speed:.89, phase:1.9 }),
      Object.freeze({ id:"s47_river_hunter", name:"River Camp Hunter", type:"Standard", hpMax:525, baseX:700, baseY:545, rangeX:154, rangeY:118, speed:.85, phase:3.1 }),
      Object.freeze({ id:"s47_gate_mauler", name:"Camp Gate Mauler", type:"Standard", hpMax:540, baseX:850, baseY:385, rangeX:154, rangeY:118, speed:.86, phase:4.3 }),
      Object.freeze({ id:"s47_camp_guard", name:"River Camp Guard", type:"Armored", hpMax:680, baseX:950, baseY:715, rangeX:132, rangeY:108, speed:.70, phase:5.6 }),
    ]),
  }),
  48:Object.freeze({
    level:48, chapter:5, chapterName:"River Territory", title:"Story Mission 48",
    objective:"Rescue the four-person boat crew, defend the rescue boat from seven tigers, and board the boat extraction together.", rescueRequired:4,
    extractionType:"boat",
    dangerNote:"The rescue boat waits in the river. Clear the attack, escort its crew back aboard, and put both soldiers inside the boat zone.", aggressionLabel:"Rescue Boat Defense", hazardDamageBonus:3,
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.58,
    waterZones:Object.freeze([Object.freeze({ id:"s48_boat_channel", x:615, y:650, rx:525, ry:150, label:"Rescue Boat Channel" })]),
    civilians:Object.freeze([
      Object.freeze({ id:"s48_captain", x:260, y:310, name:"Rescue Boat Captain", look:"driver", vip:true }),
      Object.freeze({ id:"s48_medic", x:465, y:440, name:"Boat Medic", look:"medic" }),
      Object.freeze({ id:"s48_deckhand", x:690, y:315, name:"Rescue Deckhand", look:"field" }),
      Object.freeze({ id:"s48_radio", x:865, y:535, name:"Marine Radio Operator", look:"scout" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s48_boat_1", name:"Dock Scout", type:"Scout", hpMax:370, baseX:210, baseY:430, rangeX:140, rangeY:104, speed:1.01, phase:.2 }),
      Object.freeze({ id:"s48_boat_2", name:"Channel Scout", type:"Scout", hpMax:380, baseX:365, baseY:620, rangeX:142, rangeY:104, speed:1.02, phase:1.0 }),
      Object.freeze({ id:"s48_boat_3", name:"Dock Stalker", type:"Stalker", hpMax:460, baseX:520, baseY:445, rangeX:166, rangeY:124, speed:.90, phase:1.8 }),
      Object.freeze({ id:"s48_boat_4", name:"Channel Stalker", type:"Stalker", hpMax:470, baseX:665, baseY:625, rangeX:168, rangeY:126, speed:.91, phase:2.6 }),
      Object.freeze({ id:"s48_boat_5", name:"Rescue Boat Hunter", type:"Standard", hpMax:510, baseX:800, baseY:455, rangeX:154, rangeY:118, speed:.86, phase:3.4 }),
      Object.freeze({ id:"s48_boat_6", name:"River Dock Hunter", type:"Standard", hpMax:525, baseX:910, baseY:625, rangeX:156, rangeY:120, speed:.87, phase:4.2 }),
      Object.freeze({ id:"s48_boat_7", name:"Boat Channel Guard", type:"Armored", hpMax:660, baseX:965, baseY:735, rangeX:132, rangeY:108, speed:.71, phase:5.0 }),
    ]),
  }),
  49:Object.freeze({
    level:49, chapter:5, chapterName:"River Territory", title:"Story Mission 49",
    objective:"Survive the eleven-tiger river-delta pack, clear every threat, and extract together.", rescueRequired:0,
    dangerNote:"Eleven coordinated tigers attack from delta islands and both banks. The pack begins with 5 extra damage and a faster attack cycle.", aggressionLabel:"River Delta Pack", hazardDamageBonus:5, hazardCooldownMs:775,
    timeLimitMs:15 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.60,
    waterZones:Object.freeze([
      Object.freeze({ id:"s49_delta_west", x:350, y:520, rx:265, ry:120, label:"West Delta Channel" }),
      Object.freeze({ id:"s49_delta_east", x:790, y:600, rx:290, ry:130, label:"East Delta Channel" }),
    ]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s49_pack_1", name:"Delta Scout One", type:"Scout", hpMax:340, baseX:175, baseY:310, rangeX:138, rangeY:102, speed:1.03, phase:.1 }),
      Object.freeze({ id:"s49_pack_2", name:"Delta Scout Two", type:"Scout", hpMax:350, baseX:315, baseY:500, rangeX:140, rangeY:104, speed:1.04, phase:.7 }),
      Object.freeze({ id:"s49_pack_3", name:"Delta Scout Three", type:"Scout", hpMax:360, baseX:450, baseY:285, rangeX:142, rangeY:104, speed:1.05, phase:1.3 }),
      Object.freeze({ id:"s49_pack_4", name:"Delta Stalker One", type:"Stalker", hpMax:440, baseX:570, baseY:520, rangeX:166, rangeY:124, speed:.91, phase:1.9 }),
      Object.freeze({ id:"s49_pack_5", name:"Delta Stalker Two", type:"Stalker", hpMax:450, baseX:700, baseY:300, rangeX:168, rangeY:126, speed:.92, phase:2.5 }),
      Object.freeze({ id:"s49_pack_6", name:"Delta Stalker Three", type:"Stalker", hpMax:460, baseX:825, baseY:540, rangeX:170, rangeY:126, speed:.93, phase:3.1 }),
      Object.freeze({ id:"s49_pack_7", name:"Delta Hunter One", type:"Standard", hpMax:500, baseX:945, baseY:315, rangeX:156, rangeY:120, speed:.87, phase:3.7 }),
      Object.freeze({ id:"s49_pack_8", name:"Delta Hunter Two", type:"Standard", hpMax:510, baseX:275, baseY:710, rangeX:156, rangeY:120, speed:.88, phase:4.3 }),
      Object.freeze({ id:"s49_pack_9", name:"Delta Hunter Three", type:"Standard", hpMax:520, baseX:535, baseY:725, rangeX:158, rangeY:122, speed:.88, phase:4.9 }),
      Object.freeze({ id:"s49_pack_10", name:"Delta Guard One", type:"Armored", hpMax:640, baseX:770, baseY:700, rangeX:132, rangeY:108, speed:.72, phase:5.5 }),
      Object.freeze({ id:"s49_pack_11", name:"Delta Guard Two", type:"Armored", hpMax:660, baseX:960, baseY:715, rangeX:134, rangeY:110, speed:.73, phase:6.1 }),
    ]),
  }),
  50:Object.freeze({
    level:50, chapter:5, chapterName:"River Territory", title:"Story Mission 50",
    objective:"Defeat or capture the Giant River Tiger, then reach river extraction together to finish Chapter 5.", rescueRequired:0,
    dangerNote:"The Giant River Tiger hits with tidal force near the water and enters River Rage below 35% health.", aggressionLabel:"Giant River Tiger Boss", hazardDamageBonus:5, hazardCooldownMs:850,
    timeLimitMs:15 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    waterSlowMultiplier:.58,
    waterZones:Object.freeze([Object.freeze({ id:"s50_boss_channel", x:645, y:555, rx:430, ry:165, label:"Giant Tiger Channel" })]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s50_giant_river_tiger", name:"Giant River Tiger", type:"Alpha", hpMax:2850, baseX:650, baseY:555, rangeX:235, rangeY:175, speed:.57, phase:1.4, boss:true, bloodRage:true }),
    ]),
  }),
  51:Object.freeze({
    level:51, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 51",
    objective:"Escort six mountain villagers through three ridge checkpoints, clear the tigers, and extract together.", rescueRequired:6,
    dangerNote:"Stay on the marked ridge trail. Both soldiers must reach every checkpoint before the villagers can continue.", aggressionLabel:"Mountain Village Escort",
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s51_ridge_entry", x:335, y:420, r:125, label:"Lower Ridge Entry" }),
      Object.freeze({ id:"s51_mountain_pass", x:610, y:515, r:125, label:"Mountain Pass" }),
      Object.freeze({ id:"s51_shelter_ridge", x:895, y:675, r:130, label:"Shelter Ridge" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s51_villager_1", x:200, y:235, name:"Mountain Farmer", look:"field" }),
      Object.freeze({ id:"s51_villager_2", x:330, y:390, name:"Village Nurse", look:"medic" }),
      Object.freeze({ id:"s51_villager_3", x:465, y:250, name:"Ridge Scout", look:"scout" }),
      Object.freeze({ id:"s51_villager_4", x:600, y:470, name:"Mountain Driver", look:"driver" }),
      Object.freeze({ id:"s51_villager_5", x:750, y:285, name:"Village Guide", look:"field" }),
      Object.freeze({ id:"s51_villager_6", x:910, y:665, name:"Mountain Elder", look:"scout", vip:true }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s51_ridge_scout", name:"Lower Ridge Scout", type:"Scout", hpMax:410, baseX:290, baseY:430, rangeX:144, rangeY:106, speed:1.01, phase:.4 }),
      Object.freeze({ id:"s51_pass_stalker", name:"Mountain Pass Stalker", type:"Stalker", hpMax:500, baseX:520, baseY:335, rangeX:170, rangeY:126, speed:.90, phase:2.0 }),
      Object.freeze({ id:"s51_slope_hunter", name:"Shelter Slope Hunter", type:"Standard", hpMax:545, baseX:755, baseY:545, rangeX:158, rangeY:120, speed:.86, phase:3.7 }),
      Object.freeze({ id:"s51_ridge_guard", name:"Mountain Village Guard", type:"Armored", hpMax:690, baseX:950, baseY:715, rangeX:134, rangeY:110, speed:.71, phase:5.4 }),
    ]),
  }),
  52:Object.freeze({
    level:52, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 52",
    objective:"Clear all seven tigers attacking from the cliff ledges and extract together.", rescueRequired:0,
    dangerNote:"Cliff tigers attack from elevated ledges and deal 3 extra close-range damage. Watch both sides of the pass.", aggressionLabel:"Cliffside Attack", hazardDamageBonus:3,
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s52_cliff_1", name:"West Cliff Scout", type:"Scout", hpMax:370, baseX:205, baseY:315, rangeX:140, rangeY:104, speed:1.02, phase:.2 }),
      Object.freeze({ id:"s52_cliff_2", name:"High Ledge Scout", type:"Scout", hpMax:380, baseX:365, baseY:520, rangeX:142, rangeY:104, speed:1.03, phase:1.0 }),
      Object.freeze({ id:"s52_cliff_3", name:"Pass Stalker", type:"Stalker", hpMax:460, baseX:520, baseY:300, rangeX:168, rangeY:126, speed:.91, phase:1.8 }),
      Object.freeze({ id:"s52_cliff_4", name:"Ravine Stalker", type:"Stalker", hpMax:470, baseX:670, baseY:545, rangeX:170, rangeY:126, speed:.92, phase:2.6 }),
      Object.freeze({ id:"s52_cliff_5", name:"East Cliff Hunter", type:"Standard", hpMax:515, baseX:805, baseY:330, rangeX:156, rangeY:120, speed:.87, phase:3.4 }),
      Object.freeze({ id:"s52_cliff_6", name:"Summit Hunter", type:"Standard", hpMax:530, baseX:915, baseY:585, rangeX:158, rangeY:122, speed:.88, phase:4.2 }),
      Object.freeze({ id:"s52_cliff_7", name:"Cliffside Guard", type:"Armored", hpMax:670, baseX:965, baseY:720, rangeX:134, rangeY:110, speed:.72, phase:5.0 }),
    ]),
  }),
  53:Object.freeze({
    level:53, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 53",
    objective:"Use Rubber ammunition to capture the rare Silverpeak Tiger alive, clear its guards, and extract together.", rescueRequired:0, captureRequired:1,
    captureTargetIds:Object.freeze(["s53_silverpeak"]),
    dangerNote:"Silverpeak must be captured alive. A Real-ammo hit permanently disqualifies the rare tiger from the study.", aggressionLabel:"Rare Mountain Capture",
    timeLimitMs:13 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s53_slope_scout", name:"Silverpeak Scout", type:"Scout", hpMax:400, baseX:325, baseY:405, rangeX:144, rangeY:106, speed:1.02, phase:.5 }),
      Object.freeze({ id:"s53_silverpeak", name:"Silverpeak Mountain Tiger", type:"Stalker", hpMax:860, baseX:620, baseY:500, rangeX:195, rangeY:145, speed:.86, phase:2.2 }),
      Object.freeze({ id:"s53_peak_hunter", name:"Rare Tiger Hunter", type:"Standard", hpMax:545, baseX:805, baseY:360, rangeX:158, rangeY:122, speed:.87, phase:3.8 }),
      Object.freeze({ id:"s53_peak_guard", name:"Silverpeak Guard", type:"Armored", hpMax:700, baseX:950, baseY:710, rangeX:134, rangeY:110, speed:.72, phase:5.4 }),
    ]),
  }),
  54:Object.freeze({
    level:54, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 54",
    objective:"Rescue four trapped climbers, escort them through three descent checkpoints, clear the tigers, and extract.", rescueRequired:4,
    dangerNote:"The climbers are separated on high ledges. Rescue all four before guiding the group down the marked descent.", aggressionLabel:"Climber Rescue",
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s54_upper_ledge", x:350, y:390, r:125, label:"Upper Ledge Rally" }),
      Object.freeze({ id:"s54_rope_descent", x:635, y:520, r:125, label:"Rope Descent" }),
      Object.freeze({ id:"s54_rescue_shelter", x:900, y:685, r:130, label:"Climber Rescue Shelter" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s54_climber_1", x:215, y:245, name:"Lead Climber", look:"scout", vip:true }),
      Object.freeze({ id:"s54_climber_2", x:415, y:410, name:"Injured Climber", look:"medic", injured:true }),
      Object.freeze({ id:"s54_climber_3", x:665, y:265, name:"Rope Specialist", look:"field" }),
      Object.freeze({ id:"s54_climber_4", x:865, y:505, name:"Mountain Photographer", look:"driver" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s54_ledge_scout", name:"Climber Ledge Scout", type:"Scout", hpMax:415, baseX:300, baseY:430, rangeX:144, rangeY:106, speed:1.02, phase:.4 }),
      Object.freeze({ id:"s54_rope_stalker", name:"Rope Route Stalker", type:"Stalker", hpMax:505, baseX:545, baseY:340, rangeX:170, rangeY:126, speed:.91, phase:2.0 }),
      Object.freeze({ id:"s54_descent_hunter", name:"Descent Hunter", type:"Standard", hpMax:550, baseX:790, baseY:555, rangeX:158, rangeY:122, speed:.87, phase:3.7 }),
      Object.freeze({ id:"s54_shelter_guard", name:"Rescue Shelter Guard", type:"Armored", hpMax:705, baseX:950, baseY:715, rangeX:134, rangeY:110, speed:.72, phase:5.4 }),
    ]),
  }),
  55:Object.freeze({
    level:55, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 55",
    objective:"Break the nine-tiger pack attacking the mountain road, secure three road checkpoints, and extract together.", rescueRequired:0,
    dangerNote:"Nine coordinated tigers attack along the narrow mountain road with 4 extra close-range damage.", aggressionLabel:"Mountain Road Pack", hazardDamageBonus:4, hazardCooldownMs:825,
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s55_road_entry", x:325, y:425, r:125, label:"Mountain Road Entry" }),
      Object.freeze({ id:"s55_hairpin", x:610, y:520, r:125, label:"Hairpin Turn" }),
      Object.freeze({ id:"s55_road_exit", x:895, y:675, r:130, label:"Mountain Road Exit" }),
    ]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s55_pack_1", name:"Road Scout One", type:"Scout", hpMax:350, baseX:185, baseY:310, rangeX:140, rangeY:104, speed:1.03, phase:.1 }),
      Object.freeze({ id:"s55_pack_2", name:"Road Scout Two", type:"Scout", hpMax:360, baseX:325, baseY:495, rangeX:142, rangeY:104, speed:1.04, phase:.8 }),
      Object.freeze({ id:"s55_pack_3", name:"Hairpin Scout", type:"Scout", hpMax:370, baseX:465, baseY:300, rangeX:144, rangeY:106, speed:1.05, phase:1.5 }),
      Object.freeze({ id:"s55_pack_4", name:"Road Stalker One", type:"Stalker", hpMax:450, baseX:600, baseY:520, rangeX:168, rangeY:126, speed:.92, phase:2.2 }),
      Object.freeze({ id:"s55_pack_5", name:"Road Stalker Two", type:"Stalker", hpMax:460, baseX:735, baseY:320, rangeX:170, rangeY:126, speed:.93, phase:2.9 }),
      Object.freeze({ id:"s55_pack_6", name:"Road Hunter One", type:"Standard", hpMax:505, baseX:850, baseY:535, rangeX:158, rangeY:122, speed:.88, phase:3.6 }),
      Object.freeze({ id:"s55_pack_7", name:"Road Hunter Two", type:"Standard", hpMax:515, baseX:955, baseY:340, rangeX:158, rangeY:122, speed:.89, phase:4.3 }),
      Object.freeze({ id:"s55_pack_8", name:"Road Guard One", type:"Armored", hpMax:630, baseX:620, baseY:720, rangeX:134, rangeY:110, speed:.73, phase:5.0 }),
      Object.freeze({ id:"s55_pack_9", name:"Road Guard Two", type:"Armored", hpMax:650, baseX:960, baseY:715, rangeX:136, rangeY:112, speed:.74, phase:5.7 }),
    ]),
  }),
  56:Object.freeze({
    level:56, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 56",
    objective:"Escort the five-person caravan through three canyon checkpoints, clear the ambush, and extract.", rescueRequired:5,
    dangerNote:"The canyon narrows around the caravan. Both soldiers must secure each bend before the group advances.", aggressionLabel:"Canyon Caravan",
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s56_canyon_mouth", x:340, y:425, r:125, label:"Canyon Mouth" }),
      Object.freeze({ id:"s56_narrow_bend", x:625, y:530, r:125, label:"Narrow Canyon Bend" }),
      Object.freeze({ id:"s56_highland_exit", x:900, y:680, r:130, label:"Highland Exit" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s56_driver", x:220, y:260, name:"Caravan Driver", look:"driver", vip:true }),
      Object.freeze({ id:"s56_medic", x:400, y:410, name:"Caravan Medic", look:"medic" }),
      Object.freeze({ id:"s56_guide", x:585, y:275, name:"Canyon Guide", look:"scout" }),
      Object.freeze({ id:"s56_trader", x:760, y:500, name:"Mountain Trader", look:"field" }),
      Object.freeze({ id:"s56_guard", x:920, y:675, name:"Caravan Guard", look:"scout" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s56_mouth_scout", name:"Canyon Mouth Scout", type:"Scout", hpMax:420, baseX:290, baseY:430, rangeX:144, rangeY:106, speed:1.02, phase:.4 }),
      Object.freeze({ id:"s56_bend_stalker", name:"Narrow Bend Stalker", type:"Stalker", hpMax:510, baseX:520, baseY:335, rangeX:170, rangeY:126, speed:.91, phase:1.9 }),
      Object.freeze({ id:"s56_caravan_hunter", name:"Caravan Canyon Hunter", type:"Standard", hpMax:555, baseX:720, baseY:550, rangeX:158, rangeY:122, speed:.87, phase:3.1 }),
      Object.freeze({ id:"s56_exit_mauler", name:"Highland Exit Mauler", type:"Standard", hpMax:570, baseX:860, baseY:385, rangeX:158, rangeY:122, speed:.88, phase:4.3 }),
      Object.freeze({ id:"s56_canyon_guard", name:"Canyon Caravan Guard", type:"Armored", hpMax:715, baseX:950, baseY:715, rangeX:134, rangeY:110, speed:.72, phase:5.6 }),
    ]),
  }),
  57:Object.freeze({
    level:57, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 57",
    objective:"Navigate the snowstorm, clear all seven hidden tigers, secure three visibility beacons, and extract together.", rescueRequired:0,
    dangerNote:"Heavy snow reduces map visibility. Both soldiers must activate the three route beacons to reveal the extraction path.", aggressionLabel:"Whiteout Patrol", hazardDamageBonus:2, snowstormIntensity:.78,
    timeLimitMs:14 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s57_beacon_1", x:335, y:400, r:125, label:"Lower Visibility Beacon" }),
      Object.freeze({ id:"s57_beacon_2", x:625, y:515, r:125, label:"Mid-Ridge Visibility Beacon" }),
      Object.freeze({ id:"s57_beacon_3", x:900, y:680, r:130, label:"Extraction Visibility Beacon" }),
    ]),
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s57_snow_1", name:"Whiteout Scout One", type:"Scout", hpMax:380, baseX:210, baseY:320, rangeX:142, rangeY:104, speed:1.03, phase:.2 }),
      Object.freeze({ id:"s57_snow_2", name:"Whiteout Scout Two", type:"Scout", hpMax:390, baseX:370, baseY:525, rangeX:144, rangeY:106, speed:1.04, phase:1.0 }),
      Object.freeze({ id:"s57_snow_3", name:"Snow Stalker One", type:"Stalker", hpMax:470, baseX:525, baseY:305, rangeX:170, rangeY:126, speed:.92, phase:1.8 }),
      Object.freeze({ id:"s57_snow_4", name:"Snow Stalker Two", type:"Stalker", hpMax:480, baseX:680, baseY:550, rangeX:172, rangeY:128, speed:.93, phase:2.6 }),
      Object.freeze({ id:"s57_snow_5", name:"Whiteout Hunter One", type:"Standard", hpMax:525, baseX:820, baseY:330, rangeX:158, rangeY:122, speed:.88, phase:3.4 }),
      Object.freeze({ id:"s57_snow_6", name:"Whiteout Hunter Two", type:"Standard", hpMax:540, baseX:920, baseY:590, rangeX:160, rangeY:124, speed:.89, phase:4.2 }),
      Object.freeze({ id:"s57_snow_7", name:"Snowstorm Guard", type:"Armored", hpMax:680, baseX:965, baseY:720, rangeX:136, rangeY:112, speed:.73, phase:5.0 }),
    ]),
  }),
  58:Object.freeze({
    level:58, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 58",
    objective:"Protect the five-person rescue crew, secure the three landing-zone checkpoints, clear the tigers, and board the helicopter together.", rescueRequired:5,
    extractionType:"helicopter",
    dangerNote:"Keep the rescue crew alive while both soldiers secure the approach, perimeter, and helicopter boarding zone.", aggressionLabel:"Mountain Rescue LZ", hazardDamageBonus:3,
    timeLimitMs:15 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s58_lz_approach", x:350, y:420, r:130, label:"Mountain LZ Approach" }),
      Object.freeze({ id:"s58_lz_perimeter", x:650, y:545, r:130, label:"Mountain LZ Perimeter" }),
      Object.freeze({ id:"s58_boarding", x:910, y:700, r:130, label:"Rescue Helicopter Boarding" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s58_pilot", x:220, y:255, name:"Rescue Pilot", look:"driver", vip:true }),
      Object.freeze({ id:"s58_medic", x:410, y:415, name:"Flight Medic", look:"medic" }),
      Object.freeze({ id:"s58_spotter", x:600, y:275, name:"Mountain Spotter", look:"scout" }),
      Object.freeze({ id:"s58_engineer", x:780, y:505, name:"Helicopter Engineer", look:"field" }),
      Object.freeze({ id:"s58_rescuer", x:925, y:690, name:"Rescue Specialist", look:"scout" }),
    ]),
    tigers:Object.freeze([
      Object.freeze({ id:"s58_lz_scout", name:"Landing Ridge Scout", type:"Scout", hpMax:420, baseX:285, baseY:430, rangeX:144, rangeY:106, speed:1.03, phase:.4 }),
      Object.freeze({ id:"s58_lz_stalker", name:"Landing Zone Stalker", type:"Stalker", hpMax:510, baseX:490, baseY:330, rangeX:170, rangeY:126, speed:.92, phase:1.7 }),
      Object.freeze({ id:"s58_perimeter_hunter", name:"LZ Perimeter Hunter", type:"Standard", hpMax:550, baseX:680, baseY:545, rangeX:158, rangeY:122, speed:.88, phase:3.0 }),
      Object.freeze({ id:"s58_boarding_hunter", name:"Boarding Zone Hunter", type:"Standard", hpMax:565, baseX:835, baseY:375, rangeX:160, rangeY:124, speed:.89, phase:4.1 }),
      Object.freeze({ id:"s58_lz_guard_1", name:"Rescue LZ Guard One", type:"Armored", hpMax:700, baseX:740, baseY:705, rangeX:136, rangeY:112, speed:.73, phase:5.2 }),
      Object.freeze({ id:"s58_lz_guard_2", name:"Rescue LZ Guard Two", type:"Armored", hpMax:720, baseX:960, baseY:720, rangeX:138, rangeY:114, speed:.74, phase:6.3 }),
    ]),
  }),
  59:Object.freeze({
    level:59, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 59",
    objective:"Survive the twelve-tiger aggressive mountain swarm, clear every threat, and extract together.", rescueRequired:0,
    dangerNote:"Twelve aggressive tigers converge across the mountain edge with 6 extra damage and a faster attack cycle.", aggressionLabel:"Mountain Swarm", hazardDamageBonus:6, hazardCooldownMs:750,
    timeLimitMs:15 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s59_swarm_1", name:"Mountain Scout One", type:"Scout", hpMax:350, baseX:170, baseY:295, rangeX:140, rangeY:104, speed:1.05, phase:.1 }),
      Object.freeze({ id:"s59_swarm_2", name:"Mountain Scout Two", type:"Scout", hpMax:360, baseX:300, baseY:490, rangeX:142, rangeY:104, speed:1.06, phase:.7 }),
      Object.freeze({ id:"s59_swarm_3", name:"Mountain Scout Three", type:"Scout", hpMax:370, baseX:430, baseY:285, rangeX:144, rangeY:106, speed:1.07, phase:1.3 }),
      Object.freeze({ id:"s59_swarm_4", name:"Mountain Stalker One", type:"Stalker", hpMax:450, baseX:555, baseY:505, rangeX:170, rangeY:126, speed:.94, phase:1.9 }),
      Object.freeze({ id:"s59_swarm_5", name:"Mountain Stalker Two", type:"Stalker", hpMax:460, baseX:680, baseY:300, rangeX:172, rangeY:128, speed:.95, phase:2.5 }),
      Object.freeze({ id:"s59_swarm_6", name:"Mountain Stalker Three", type:"Stalker", hpMax:470, baseX:805, baseY:520, rangeX:174, rangeY:128, speed:.96, phase:3.1 }),
      Object.freeze({ id:"s59_swarm_7", name:"Mountain Hunter One", type:"Standard", hpMax:510, baseX:925, baseY:310, rangeX:158, rangeY:122, speed:.90, phase:3.7 }),
      Object.freeze({ id:"s59_swarm_8", name:"Mountain Hunter Two", type:"Standard", hpMax:520, baseX:250, baseY:700, rangeX:160, rangeY:124, speed:.91, phase:4.3 }),
      Object.freeze({ id:"s59_swarm_9", name:"Mountain Hunter Three", type:"Standard", hpMax:530, baseX:475, baseY:720, rangeX:160, rangeY:124, speed:.91, phase:4.9 }),
      Object.freeze({ id:"s59_swarm_10", name:"Mountain Hunter Four", type:"Standard", hpMax:540, baseX:680, baseY:690, rangeX:162, rangeY:126, speed:.92, phase:5.5 }),
      Object.freeze({ id:"s59_swarm_11", name:"Mountain Guard One", type:"Armored", hpMax:670, baseX:835, baseY:725, rangeX:136, rangeY:112, speed:.75, phase:6.1 }),
      Object.freeze({ id:"s59_swarm_12", name:"Mountain Guard Two", type:"Armored", hpMax:690, baseX:965, baseY:700, rangeX:138, rangeY:114, speed:.76, phase:6.7 }),
    ]),
  }),
  60:Object.freeze({
    level:60, chapter:6, chapterName:"Mountain Edge", title:"Story Mission 60",
    objective:"Defeat or capture the Mountain Alpha Tiger, then reach extraction together to finish Chapter 6.", rescueRequired:0,
    dangerNote:"The Mountain Alpha hits harder at close range and enters Summit Rage below 35% health.", aggressionLabel:"Mountain Alpha Boss", hazardDamageBonus:6, hazardCooldownMs:825, snowstormIntensity:.30,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s60_mountain_alpha", name:"Mountain Alpha Tiger", type:"Alpha", hpMax:3200, baseX:650, baseY:545, rangeX:245, rangeY:185, speed:.58, phase:1.4, boss:true, bloodRage:true }),
    ]),
  }),
  61:Object.freeze({
    level:61, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 61",
    objective:"Escort six scientists through three deep-jungle research checkpoints, clear the territorial tigers, and extract together.", rescueRequired:6,
    dangerNote:"The research team cannot move deeper until both soldiers secure each marked jungle checkpoint.", aggressionLabel:"Deep Research Escort", hazardDamageBonus:4,
    timeLimitMs:15 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s61_canopy_gate", x:330, y:410, r:125, label:"Canopy Research Gate" }),
      Object.freeze({ id:"s61_field_lab", x:620, y:520, r:125, label:"Deep Field Laboratory" }),
      Object.freeze({ id:"s61_core_station", x:900, y:680, r:130, label:"Jungle Core Station" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s61_lead_scientist", x:205, y:245, name:"Lead Wildlife Scientist", look:"medic", vip:true }),
      Object.freeze({ id:"s61_tracker", x:335, y:390, name:"Research Tracker", look:"scout" }),
      Object.freeze({ id:"s61_botanist", x:465, y:255, name:"Field Botanist", look:"field" }),
      Object.freeze({ id:"s61_technician", x:600, y:475, name:"Lab Technician", look:"driver" }),
      Object.freeze({ id:"s61_vet", x:755, y:295, name:"Wildlife Veterinarian", look:"medic" }),
      Object.freeze({ id:"s61_guide", x:910, y:670, name:"Territory Guide", look:"scout" }),
    ]),
    tigers:chapter7TigerPack("s61_research", "Research Route Tiger", 5, { hpBase:430 }),
  }),
  62:Object.freeze({
    level:62, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 62",
    objective:"Secure all four cave entrances, clear the eight guarding tigers, and reach extraction together.", rescueRequired:0,
    dangerNote:"Both soldiers must inspect the cave entrances in order. Stalker tigers use the entrances to launch close ambushes.", aggressionLabel:"Guarded Cave Entrances", hazardDamageBonus:4, hazardCooldownMs:800,
    timeLimitMs:15 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s62_west_cave", x:260, y:365, r:125, label:"West Cave Entrance" }),
      Object.freeze({ id:"s62_north_cave", x:500, y:265, r:125, label:"North Cave Entrance" }),
      Object.freeze({ id:"s62_core_cave", x:720, y:520, r:125, label:"Core Cave Entrance" }),
      Object.freeze({ id:"s62_east_cave", x:930, y:690, r:130, label:"East Cave Entrance" }),
    ]),
    civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s62_cave_guard", "Cave Guard", 8, { hpBase:445, types:["Scout","Stalker","Stalker","Stalker","Standard","Standard","Armored","Armored"] }),
  }),
  63:Object.freeze({
    level:63, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 63",
    objective:"Capture all four research tigers alive with Rubber ammunition, clear their two guards, and extract together.", rescueRequired:0, captureRequired:4,
    captureTargetIds:Object.freeze(["s63_sample_ember","s63_sample_vine","s63_sample_mist","s63_sample_dusk"]),
    dangerNote:"All four marked research tigers must remain alive. A Real-ammo hit permanently disqualifies that tiger from capture.", aggressionLabel:"Four-Tiger Research Capture", hazardDamageBonus:3,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s63_sample_ember", name:"Embercoat Research Tiger", type:"Scout", hpMax:590, baseX:265, baseY:390, rangeX:165, rangeY:125, speed:1.00, phase:.4 }),
      Object.freeze({ id:"s63_sample_vine", name:"Vinestripe Research Tiger", type:"Stalker", hpMax:690, baseX:500, baseY:285, rangeX:185, rangeY:140, speed:.93, phase:1.7 }),
      Object.freeze({ id:"s63_sample_mist", name:"Mistpaw Research Tiger", type:"Standard", hpMax:735, baseX:710, baseY:535, rangeX:175, rangeY:135, speed:.88, phase:3.0 }),
      Object.freeze({ id:"s63_sample_dusk", name:"Duskstripe Research Tiger", type:"Stalker", hpMax:710, baseX:900, baseY:655, rangeX:185, rangeY:140, speed:.94, phase:4.3 }),
      Object.freeze({ id:"s63_guard_1", name:"Research Pack Guard One", type:"Standard", hpMax:610, baseX:620, baseY:350, rangeX:165, rangeY:125, speed:.88, phase:5.1 }),
      Object.freeze({ id:"s63_guard_2", name:"Research Pack Guard Two", type:"Armored", hpMax:780, baseX:950, baseY:720, rangeX:145, rangeY:118, speed:.74, phase:6.0 }),
    ]),
  }),
  64:Object.freeze({
    level:64, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 64",
    objective:"Escort seven villagers through the three-stage cave tunnel, clear the pursuing tigers, and extract together.", rescueRequired:7,
    dangerNote:"The tunnel route is narrow. Both soldiers must reach each checkpoint before the villagers can continue.", aggressionLabel:"Cave Tunnel Escort", hazardDamageBonus:4,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s64_tunnel_entry", x:335, y:410, r:125, label:"Cave Tunnel Entry" }),
      Object.freeze({ id:"s64_tunnel_chamber", x:625, y:525, r:125, label:"Central Tunnel Chamber" }),
      Object.freeze({ id:"s64_tunnel_exit", x:900, y:685, r:130, label:"Cave Tunnel Exit" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s64_elder", x:205, y:245, name:"Tunnel Elder", look:"field", vip:true }),
      Object.freeze({ id:"s64_parent", x:325, y:390, name:"Village Parent", look:"medic" }),
      Object.freeze({ id:"s64_guide", x:455, y:255, name:"Cave Guide", look:"scout" }),
      Object.freeze({ id:"s64_worker", x:580, y:465, name:"Tunnel Worker", look:"driver" }),
      Object.freeze({ id:"s64_healer", x:700, y:290, name:"Village Healer", look:"medic" }),
      Object.freeze({ id:"s64_farmer", x:820, y:520, name:"Jungle Farmer", look:"field" }),
      Object.freeze({ id:"s64_scout", x:925, y:675, name:"Tunnel Exit Scout", look:"scout" }),
    ]),
    tigers:chapter7TigerPack("s64_tunnel", "Tunnel Pursuer", 6, { hpBase:455, types:["Scout","Stalker","Stalker","Standard","Standard","Armored"] }),
  }),
  65:Object.freeze({
    level:65, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 65",
    objective:"Survive the massive thirteen-tiger territory pack, clear every threat, and extract together.", rescueRequired:0,
    dangerNote:"Thirteen coordinated tigers attack from the canopy and caves with 7 extra damage and a faster attack cycle.", aggressionLabel:"Massive Territory Pack", hazardDamageBonus:7, hazardCooldownMs:710,
    timeLimitMs:17 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s65_massive_pack", "Territory Pack Tiger", 13, { hpBase:445, speed:.91 }),
  }),
  66:Object.freeze({
    level:66, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 66",
    objective:"Defend the temporary base, protect four camp specialists, secure three perimeter posts, and clear the attack.", rescueRequired:4,
    dangerNote:"The base is surrounded. Rescue the four specialists and have both soldiers secure every perimeter post.", aggressionLabel:"Temporary Base Defense", hazardDamageBonus:5, hazardCooldownMs:775,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s66_west_post", x:330, y:410, r:130, label:"West Base Perimeter" }),
      Object.freeze({ id:"s66_command_post", x:620, y:520, r:130, label:"Base Command Post" }),
      Object.freeze({ id:"s66_east_post", x:905, y:680, r:130, label:"East Base Perimeter" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s66_commander", x:350, y:405, name:"Base Commander", look:"scout", vip:true }),
      Object.freeze({ id:"s66_medic", x:555, y:300, name:"Camp Medic", look:"medic" }),
      Object.freeze({ id:"s66_engineer", x:700, y:520, name:"Field Engineer", look:"driver" }),
      Object.freeze({ id:"s66_researcher", x:900, y:665, name:"Camp Researcher", look:"field" }),
    ]),
    tigers:chapter7TigerPack("s66_base_attack", "Base Attack Tiger", 10, { hpBase:455, speed:.90 }),
  }),
  67:Object.freeze({
    level:67, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 67",
    objective:"Survive the night ambush, activate three signal beacons, clear eight stealth tigers, and extract together.", rescueRequired:0,
    dangerNote:"Visibility is severely reduced. Activate the beacons in order so both soldiers can reveal the extraction route.", aggressionLabel:"Night Stalker Ambush", hazardDamageBonus:6, hazardCooldownMs:720,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s67_beacon_1", x:325, y:405, r:125, label:"West Night Beacon" }),
      Object.freeze({ id:"s67_beacon_2", x:620, y:520, r:125, label:"Core Night Beacon" }),
      Object.freeze({ id:"s67_beacon_3", x:910, y:685, r:130, label:"Extraction Night Beacon" }),
    ]),
    civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s67_night_stalker", "Night Stalker", 8, { hpBase:475, speed:.96, types:Array(8).fill("Stalker") }),
  }),
  68:Object.freeze({
    level:68, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 68",
    objective:"Protect the lead scientist, secure all three research-equipment sites, clear the tiger attack, and extract.", rescueRequired:1,
    dangerNote:"Both soldiers must activate each equipment site before the research data is safe. Keep the lead scientist alive.", aggressionLabel:"Research Equipment Defense", hazardDamageBonus:5,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s68_sensor_array", x:335, y:405, r:125, label:"Wildlife Sensor Array" }),
      Object.freeze({ id:"s68_sample_lab", x:625, y:520, r:125, label:"Mobile Sample Laboratory" }),
      Object.freeze({ id:"s68_radio_tower", x:905, y:680, r:130, label:"Research Radio Tower" }),
    ]),
    civilians:Object.freeze([Object.freeze({ id:"s68_lead_scientist", x:605, y:485, name:"Lead Equipment Scientist", look:"medic", vip:true })]),
    tigers:chapter7TigerPack("s68_equipment", "Equipment Site Tiger", 9, { hpBase:465, speed:.91 }),
  }),
  69:Object.freeze({
    level:69, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 69",
    objective:"Survive the extreme-aggression zone, clear all fourteen tigers, and reach extraction together.", rescueRequired:0,
    dangerNote:"Fourteen enraged tigers hunt continuously. Real-ammo kills raise the surviving pack's damage even further.", aggressionLabel:"Extreme Aggression Zone", hazardDamageBonus:8, aggressionPerKill:2, hazardCooldownMs:660,
    timeLimitMs:18 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s69_extreme", "Enraged Territory Tiger", 14, { hpBase:470, speed:.95 }),
  }),
  70:Object.freeze({
    level:70, chapter:7, chapterName:"Tiger Territory", title:"Story Mission 70",
    objective:"Defeat or capture the Legendary Blood Tiger, then reach extraction together to finish Chapter 7.", rescueRequired:0,
    dangerNote:"The Legendary Blood Tiger hits with extreme force and enters Ancient Blood Rage below 35% health.", aggressionLabel:"Legendary Blood Tiger Boss", hazardDamageBonus:8, hazardCooldownMs:700,
    timeLimitMs:18 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s70_legendary_blood_tiger", name:"Legendary Blood Tiger", type:"Alpha", hpMax:3900, baseX:650, baseY:545, rangeX:260, rangeY:195, speed:.62, phase:1.4, boss:true, bloodRage:true }),
    ]),
  }),
  71:Object.freeze({
    level:71, chapter:8, chapterName:"The Tiger King", title:"Story Mission 71",
    objective:"Escort eight villagers fleeing the jungle center through three evacuation checkpoints, clear the pursuing tigers, and extract together.", rescueRequired:8,
    dangerNote:"The fleeing villagers move only after both soldiers secure each evacuation checkpoint.", aggressionLabel:"Jungle Center Evacuation", hazardDamageBonus:5,
    timeLimitMs:17 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s71_center_gate", x:320, y:405, r:125, label:"Jungle Center Gate" }),
      Object.freeze({ id:"s71_forest_lane", x:620, y:520, r:125, label:"Forest Evacuation Lane" }),
      Object.freeze({ id:"s71_outer_shelter", x:910, y:685, r:130, label:"Outer Jungle Shelter" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s71_elder", x:205, y:245, name:"Jungle Center Elder", look:"field", vip:true }),
      Object.freeze({ id:"s71_parent_1", x:310, y:390, name:"Fleeing Parent", look:"medic" }),
      Object.freeze({ id:"s71_guardian", x:420, y:255, name:"Village Guardian", look:"scout" }),
      Object.freeze({ id:"s71_worker", x:535, y:465, name:"Village Worker", look:"driver" }),
      Object.freeze({ id:"s71_healer", x:650, y:290, name:"Jungle Healer", look:"medic" }),
      Object.freeze({ id:"s71_parent_2", x:760, y:515, name:"Fleeing Caregiver", look:"field" }),
      Object.freeze({ id:"s71_scout", x:865, y:325, name:"Evacuation Scout", look:"scout" }),
      Object.freeze({ id:"s71_survivor", x:930, y:675, name:"Jungle Survivor", look:"driver" }),
    ]),
    tigers:chapter7TigerPack("s71_pursuer", "Center Pursuer", 8, { hpBase:490, speed:.93 }),
  }),
  72:Object.freeze({
    level:72, chapter:8, chapterName:"The Tiger King", title:"Story Mission 72",
    objective:"Rescue five surrounded civilians, clear the six-tiger all-directions ambush, and extract together.", rescueRequired:5,
    dangerNote:"This is the corrected focused ambush: every survivor and tiger is marked, with no hidden objective elsewhere on the map.", aggressionLabel:"All-Directions Rescue Ambush", hazardDamageBonus:6, hazardCooldownMs:735,
    timeLimitMs:16 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([
      Object.freeze({ id:"s72_center_medic", x:520, y:415, name:"Surrounded Medic", look:"medic", vip:true }),
      Object.freeze({ id:"s72_center_scout", x:625, y:510, name:"Surrounded Scout", look:"scout" }),
      Object.freeze({ id:"s72_center_worker", x:730, y:415, name:"Surrounded Worker", look:"driver" }),
      Object.freeze({ id:"s72_center_parent", x:525, y:615, name:"Surrounded Parent", look:"field" }),
      Object.freeze({ id:"s72_center_guide", x:730, y:615, name:"Surrounded Guide", look:"scout" }),
    ]),
    tigers:chapter7TigerPack("s72_ambush", "Ambush Tiger", 6, { hpBase:510, speed:.98, types:["Scout","Stalker","Stalker","Standard","Armored","Standard"] }),
  }),
  73:Object.freeze({
    level:73, chapter:8, chapterName:"The Tiger King", title:"Story Mission 73",
    objective:"Capture both elite hunter tigers alive with Rubber ammunition, clear their three guards, and extract together.", rescueRequired:0, captureRequired:2,
    captureTargetIds:Object.freeze(["s73_razorclaw","s73_shadowfang"]),
    dangerNote:"Razorclaw and Shadowfang must remain alive. One Real-ammo hit permanently disqualifies that tiger from capture.", aggressionLabel:"Elite Hunter Capture", hazardDamageBonus:5,
    timeLimitMs:17 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s73_razorclaw", name:"Razorclaw Elite Hunter", type:"Stalker", hpMax:900, baseX:350, baseY:390, rangeX:205, rangeY:150, speed:1.00, phase:.7 }),
      Object.freeze({ id:"s73_shadowfang", name:"Shadowfang Elite Hunter", type:"Stalker", hpMax:940, baseX:825, baseY:615, rangeX:215, rangeY:155, speed:1.02, phase:2.5 }),
      Object.freeze({ id:"s73_guard_1", name:"Hunter Guard One", type:"Scout", hpMax:570, baseX:540, baseY:285, rangeX:165, rangeY:125, speed:1.02, phase:3.4 }),
      Object.freeze({ id:"s73_guard_2", name:"Hunter Guard Two", type:"Standard", hpMax:690, baseX:650, baseY:520, rangeX:170, rangeY:130, speed:.91, phase:4.6 }),
      Object.freeze({ id:"s73_guard_3", name:"Hunter Guard Three", type:"Armored", hpMax:870, baseX:940, baseY:345, rangeX:150, rangeY:120, speed:.76, phase:5.8 }),
    ]),
  }),
  74:Object.freeze({
    level:74, chapter:8, chapterName:"The Tiger King", title:"Story Mission 74",
    objective:"Escort the eight-person caravan through three dangerous jungle checkpoints, clear the route, and extract together.", rescueRequired:8,
    dangerNote:"The caravan advances only when both soldiers secure each checkpoint. Tigers attack from both sides of the road.", aggressionLabel:"Dangerous Jungle Caravan", hazardDamageBonus:5,
    timeLimitMs:18 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s74_caravan_departure", x:310, y:405, r:130, label:"Caravan Departure" }),
      Object.freeze({ id:"s74_danger_pass", x:620, y:520, r:130, label:"Danger Jungle Pass" }),
      Object.freeze({ id:"s74_safe_outpost", x:915, y:685, r:135, label:"Caravan Safe Outpost" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s74_driver", x:215, y:250, name:"Lead Caravan Driver", look:"driver", vip:true }),
      Object.freeze({ id:"s74_guard", x:325, y:390, name:"Caravan Guard", look:"scout" }),
      Object.freeze({ id:"s74_medic", x:435, y:260, name:"Caravan Medic", look:"medic" }),
      Object.freeze({ id:"s74_trader", x:545, y:470, name:"Caravan Trader", look:"field" }),
      Object.freeze({ id:"s74_engineer", x:655, y:300, name:"Vehicle Engineer", look:"driver" }),
      Object.freeze({ id:"s74_guide", x:765, y:520, name:"Jungle Route Guide", look:"scout" }),
      Object.freeze({ id:"s74_supply", x:870, y:330, name:"Supply Keeper", look:"field" }),
      Object.freeze({ id:"s74_rear_guard", x:930, y:675, name:"Rear Caravan Guard", look:"scout" }),
    ]),
    tigers:chapter7TigerPack("s74_caravan", "Caravan Route Tiger", 10, { hpBase:500, speed:.94 }),
  }),
  75:Object.freeze({
    level:75, chapter:8, chapterName:"The Tiger King", title:"Story Mission 75",
    objective:"Survive and clear the fifteen-tiger swarm attacking from the Tiger King's territory.", rescueRequired:0,
    dangerNote:"Fifteen coordinated tigers attack in a fast cycle. Stay together and control the pack before moving to extraction.", aggressionLabel:"Tiger King Swarm", hazardDamageBonus:8, hazardCooldownMs:660,
    timeLimitMs:19 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s75_swarm", "Tiger King Swarm", 15, { hpBase:500, speed:.98 }),
  }),
  76:Object.freeze({
    level:76, chapter:8, chapterName:"The Tiger King", title:"Story Mission 76",
    objective:"Find and rescue six lost soldiers, guide them through three rally points, clear the hunters, and extract together.", rescueRequired:6,
    dangerNote:"The lost patrol is scattered. Either player may rescue an unclaimed soldier, but both teammates must secure each rally point.", aggressionLabel:"Lost Soldier Rescue", hazardDamageBonus:6,
    timeLimitMs:18 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s76_patrol_signal", x:325, y:405, r:125, label:"Lost Patrol Signal" }),
      Object.freeze({ id:"s76_field_rally", x:620, y:520, r:125, label:"Field Rally Point" }),
      Object.freeze({ id:"s76_rescue_lane", x:910, y:685, r:130, label:"Soldier Rescue Lane" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s76_captain", x:210, y:245, name:"Lost Patrol Captain", look:"soldier", vip:true }),
      Object.freeze({ id:"s76_medic", x:350, y:390, name:"Patrol Combat Medic", look:"soldier" }),
      Object.freeze({ id:"s76_rifleman", x:475, y:270, name:"Lost Rifleman", look:"soldier" }),
      Object.freeze({ id:"s76_engineer", x:610, y:475, name:"Patrol Engineer", look:"soldier" }),
      Object.freeze({ id:"s76_radio", x:760, y:305, name:"Radio Operator", look:"soldier" }),
      Object.freeze({ id:"s76_rearguard", x:925, y:675, name:"Lost Rear Guard", look:"soldier" }),
    ]),
    tigers:chapter7TigerPack("s76_hunter", "Patrol Hunter", 9, { hpBase:510, speed:.95 }),
  }),
  77:Object.freeze({
    level:77, chapter:8, chapterName:"The Tiger King", title:"Story Mission 77",
    objective:"Escort ten final villagers out of the jungle through three shared evacuation checkpoints and clear the pursuing pack.", rescueRequired:10,
    dangerNote:"This is the last village evacuation before the Tiger King assault. Both soldiers must finish inside extraction.", aggressionLabel:"Final Villager Evacuation", hazardDamageBonus:6,
    timeLimitMs:19 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s77_village_gate", x:315, y:405, r:130, label:"Final Village Gate" }),
      Object.freeze({ id:"s77_jungle_exit", x:620, y:520, r:130, label:"Jungle Exit Route" }),
      Object.freeze({ id:"s77_evac_staging", x:915, y:685, r:135, label:"Final Evacuation Staging" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s77_elder", x:185, y:245, name:"Final Village Elder", look:"field", vip:true }),
      Object.freeze({ id:"s77_medic", x:275, y:385, name:"Village Medic", look:"medic" }),
      Object.freeze({ id:"s77_guide", x:365, y:260, name:"Jungle Guide", look:"scout" }),
      Object.freeze({ id:"s77_parent_1", x:455, y:455, name:"Village Parent One", look:"field" }),
      Object.freeze({ id:"s77_worker_1", x:545, y:285, name:"Village Worker One", look:"driver" }),
      Object.freeze({ id:"s77_parent_2", x:635, y:505, name:"Village Parent Two", look:"medic" }),
      Object.freeze({ id:"s77_scout", x:725, y:300, name:"Village Scout", look:"scout" }),
      Object.freeze({ id:"s77_worker_2", x:805, y:540, name:"Village Worker Two", look:"driver" }),
      Object.freeze({ id:"s77_farmer", x:880, y:345, name:"Jungle Farmer", look:"field" }),
      Object.freeze({ id:"s77_survivor", x:935, y:675, name:"Final Survivor", look:"medic" }),
    ]),
    tigers:chapter7TigerPack("s77_pursuer", "Evacuation Pursuer", 10, { hpBase:515, speed:.96 }),
  }),
  78:Object.freeze({
    level:78, chapter:8, chapterName:"The Tiger King", title:"Story Mission 78",
    objective:"Survive the massive sixteen-tiger jungle ambush, clear every threat, and extract together.", rescueRequired:0,
    dangerNote:"Sixteen tigers surround the squad. Lethal kills intensify the surviving pack through the blood-scent system.", aggressionLabel:"Massive Tiger King Ambush", hazardDamageBonus:9, aggressionPerKill:2, hazardCooldownMs:625,
    timeLimitMs:20 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s78_massive_ambush", "King's Ambush Tiger", 16, { hpBase:520, speed:1.00 }),
  }),
  79:Object.freeze({
    level:79, chapter:8, chapterName:"The Tiger King", title:"Story Mission 79",
    objective:"Prepare for the Tiger King by activating four field stations, defeating his twelve-tiger vanguard, and extracting together.", rescueRequired:0,
    dangerNote:"Preparation is real gameplay: both soldiers must activate the armory, medical, signal, and tracking stations in order.", aggressionLabel:"Tiger King Preparation", hazardDamageBonus:7, hazardCooldownMs:675,
    timeLimitMs:19 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s79_armory", x:270, y:365, r:125, label:"Forward Armory" }),
      Object.freeze({ id:"s79_medical", x:500, y:285, r:125, label:"Field Medical Station" }),
      Object.freeze({ id:"s79_signal", x:730, y:525, r:125, label:"Signal Relay Station" }),
      Object.freeze({ id:"s79_tracking", x:930, y:690, r:130, label:"Tiger King Tracking Station" }),
    ]),
    civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s79_vanguard", "Tiger King Vanguard", 12, { hpBase:535, speed:.99 }),
  }),
  80:Object.freeze({
    level:80, chapter:8, chapterName:"The Tiger King", title:"Story Mission 80",
    objective:"Defeat or capture the Tiger King, then reach extraction together to finish Chapter 8.", rescueRequired:0,
    dangerNote:"The Tiger King is the strongest threat so far and enters Royal Rage below 35% health.", aggressionLabel:"Tiger King Boss", hazardDamageBonus:10, hazardCooldownMs:620,
    timeLimitMs:20 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s80_tiger_king", name:"Tiger King", type:"Alpha", hpMax:4800, baseX:650, baseY:545, rangeX:275, rangeY:205, speed:.66, phase:1.4, boss:true, bloodRage:true }),
    ]),
  }),
  81:Object.freeze({
    level:81, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 81",
    objective:"Escort the eight-person research team through three hidden-jungle survey checkpoints, clear the territorial pack, and extract together.", rescueRequired:8,
    dangerNote:"The research team advances only after both soldiers secure each survey checkpoint.", aggressionLabel:"Hidden Jungle Expedition", hazardDamageBonus:7,
    timeLimitMs:20 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s81_canopy_entry", x:305, y:390, r:130, label:"Canopy Entry Survey" }),
      Object.freeze({ id:"s81_hidden_basin", x:610, y:510, r:130, label:"Hidden Basin Survey" }),
      Object.freeze({ id:"s81_ruins_edge", x:915, y:685, r:135, label:"Ruins Edge Camp" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s81_lead_scientist", x:190, y:240, name:"Lead Jungle Scientist", look:"medic", vip:true }),
      Object.freeze({ id:"s81_botanist", x:295, y:380, name:"Research Botanist", look:"field" }),
      Object.freeze({ id:"s81_tracker", x:405, y:255, name:"Wildlife Tracker", look:"scout" }),
      Object.freeze({ id:"s81_field_medic", x:515, y:455, name:"Expedition Medic", look:"medic" }),
      Object.freeze({ id:"s81_cartographer", x:625, y:290, name:"Jungle Cartographer", look:"scout" }),
      Object.freeze({ id:"s81_technician", x:735, y:515, name:"Research Technician", look:"driver" }),
      Object.freeze({ id:"s81_conservationist", x:845, y:325, name:"Conservation Officer", look:"field" }),
      Object.freeze({ id:"s81_radio", x:930, y:675, name:"Expedition Radio Operator", look:"driver" }),
    ]),
    tigers:chapter7TigerPack("s81_territorial", "Hidden Jungle Tiger", 10, { hpBase:555, speed:1.00 }),
  }),
  82:Object.freeze({
    level:82, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 82",
    objective:"Locate and clear eight rare tigers across the hidden jungle without losing the two wildlife observers.", rescueRequired:2,
    dangerNote:"Rare tigers use faster stalker movement. Protect both observers while the squad searches the marked habitats.", aggressionLabel:"Rare Tiger Encounter", hazardDamageBonus:7,
    timeLimitMs:19 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    civilians:Object.freeze([
      Object.freeze({ id:"s82_observer_lead", x:300, y:310, name:"Senior Wildlife Observer", look:"scout", vip:true }),
      Object.freeze({ id:"s82_observer_field", x:825, y:610, name:"Field Wildlife Observer", look:"medic", vip:true }),
    ]),
    tigers:chapter7TigerPack("s82_rare", "Rare Hidden Tiger", 8, { hpBase:590, speed:1.04, types:["Stalker","Scout","Stalker","Armored","Stalker","Standard","Scout","Stalker"] }),
  }),
  83:Object.freeze({
    level:83, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 83",
    objective:"Use Rubber ammunition to capture Shadeclaw, the stealth tiger, alive; clear its four guards and extract together.", rescueRequired:0, captureRequired:1,
    captureTargetIds:Object.freeze(["s83_shadeclaw"]),
    dangerNote:"Shadeclaw must remain alive. Any Real-ammo hit permanently blocks its capture.", aggressionLabel:"Stealth Tiger Capture", hazardDamageBonus:7,
    timeLimitMs:19 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s83_shadeclaw", name:"Shadeclaw Stealth Tiger", type:"Stalker", hpMax:1250, baseX:665, baseY:530, rangeX:235, rangeY:175, speed:1.08, phase:1.7 }),
      Object.freeze({ id:"s83_guard_1", name:"Shade Guard One", type:"Scout", hpMax:630, baseX:315, baseY:340, rangeX:170, rangeY:125, speed:1.06, phase:.5 }),
      Object.freeze({ id:"s83_guard_2", name:"Shade Guard Two", type:"Stalker", hpMax:710, baseX:510, baseY:700, rangeX:180, rangeY:130, speed:1.02, phase:2.8 }),
      Object.freeze({ id:"s83_guard_3", name:"Shade Guard Three", type:"Standard", hpMax:795, baseX:825, baseY:320, rangeX:175, rangeY:130, speed:.95, phase:4.2 }),
      Object.freeze({ id:"s83_guard_4", name:"Shade Guard Four", type:"Armored", hpMax:980, baseX:930, baseY:690, rangeX:160, rangeY:120, speed:.80, phase:5.6 }),
    ]),
  }),
  84:Object.freeze({
    level:84, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 84",
    objective:"Escort nine villagers through three ancient-ruins checkpoints, clear the hunters, and extract together.", rescueRequired:9,
    dangerNote:"Both soldiers must secure the ruin route in order before the villagers can reach the Rescue House.", aggressionLabel:"Ancient Ruins Escort", hazardDamageBonus:7,
    timeLimitMs:21 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s84_outer_arch", x:305, y:395, r:130, label:"Outer Ruins Arch" }),
      Object.freeze({ id:"s84_temple_court", x:610, y:515, r:130, label:"Ancient Temple Court" }),
      Object.freeze({ id:"s84_safe_passage", x:915, y:685, r:135, label:"Ruins Safe Passage" }),
    ]),
    civilians:Object.freeze(Array.from({ length:9 }, (_, index)=>Object.freeze({
      id:`s84_villager_${index + 1}`,
      x:185 + (index % 5) * 185,
      y:245 + Math.floor(index / 5) * 365 + (index % 2) * 70,
      name:`Ruins Villager ${index + 1}`,
      look:["field","medic","scout","driver"][index % 4],
      vip:index === 0,
    }))),
    tigers:chapter7TigerPack("s84_hunter", "Ruins Hunter", 10, { hpBase:575, speed:1.00 }),
  }),
  85:Object.freeze({
    level:85, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 85",
    objective:"Secure four ancient-ruins sectors in order, clear the twelve-tiger guardian pack, and extract together.", rescueRequired:0,
    dangerNote:"The ruins are a guarded route, not decoration. Both soldiers must enter all four marked sectors in order.", aggressionLabel:"Ruins Guardian Pack", hazardDamageBonus:8,
    timeLimitMs:21 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s85_west_gate", x:265, y:360, r:125, label:"West Ruins Gate" }),
      Object.freeze({ id:"s85_sunken_court", x:480, y:590, r:125, label:"Sunken Court" }),
      Object.freeze({ id:"s85_guardian_hall", x:720, y:330, r:125, label:"Guardian Hall" }),
      Object.freeze({ id:"s85_east_temple", x:930, y:685, r:130, label:"East Temple" }),
    ]),
    civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s85_guardian", "Ruins Guardian", 12, { hpBase:585, speed:1.01 }),
  }),
  86:Object.freeze({
    level:86, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 86",
    objective:"Protect the six-person excavation team, activate four dig sites in order, clear the attackers, and extract together.", rescueRequired:6,
    dangerNote:"Every excavation site is functional. Both soldiers must secure all four sites before extraction.", aggressionLabel:"Excavation Team Defense", hazardDamageBonus:8,
    timeLimitMs:22 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s86_dig_alpha", x:275, y:355, r:125, label:"Excavation Site Alpha" }),
      Object.freeze({ id:"s86_dig_bravo", x:500, y:270, r:125, label:"Excavation Site Bravo" }),
      Object.freeze({ id:"s86_dig_charlie", x:730, y:525, r:125, label:"Excavation Site Charlie" }),
      Object.freeze({ id:"s86_dig_delta", x:930, y:685, r:130, label:"Excavation Site Delta" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s86_director", x:205, y:245, name:"Excavation Director", look:"medic", vip:true }),
      Object.freeze({ id:"s86_archaeologist", x:350, y:390, name:"Lead Archaeologist", look:"field" }),
      Object.freeze({ id:"s86_engineer", x:500, y:260, name:"Dig Site Engineer", look:"driver" }),
      Object.freeze({ id:"s86_historian", x:650, y:490, name:"Jungle Historian", look:"field" }),
      Object.freeze({ id:"s86_medic", x:790, y:315, name:"Excavation Medic", look:"medic" }),
      Object.freeze({ id:"s86_guard", x:925, y:675, name:"Excavation Guard", look:"soldier" }),
    ]),
    tigers:chapter7TigerPack("s86_attacker", "Excavation Attacker", 11, { hpBase:595, speed:1.01 }),
  }),
  87:Object.freeze({
    level:87, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 87",
    objective:"Escort nine hidden-jungle survivors through three landing-zone checkpoints, clear the pursuit, and board the helicopter extraction together.", rescueRequired:9,
    extractionType:"helicopter",
    dangerNote:"The helicopter route is real: rescue the survivors, secure each landing-zone checkpoint, then board together.", aggressionLabel:"Hidden Jungle Air Evacuation", hazardDamageBonus:8,
    timeLimitMs:22 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s87_survivor_rally", x:310, y:390, r:130, label:"Survivor Rally" }),
      Object.freeze({ id:"s87_canopy_lane", x:620, y:515, r:130, label:"Canopy Landing Lane" }),
      Object.freeze({ id:"s87_helicopter_lz", x:915, y:680, r:135, label:"Helicopter LZ" }),
    ]),
    civilians:Object.freeze(Array.from({ length:9 }, (_, index)=>Object.freeze({
      id:`s87_survivor_${index + 1}`,
      x:195 + (index % 5) * 180,
      y:240 + Math.floor(index / 5) * 375 + (index % 2) * 72,
      name:`Hidden Jungle Survivor ${index + 1}`,
      look:["medic","field","scout","driver"][index % 4],
      vip:index === 0,
    }))),
    tigers:chapter7TigerPack("s87_pursuer", "Air Evac Pursuer", 11, { hpBase:600, speed:1.03 }),
  }),
  88:Object.freeze({
    level:88, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 88",
    objective:"Survive and clear sixteen extremely aggressive hidden-jungle tigers, then extract together.", rescueRequired:0,
    dangerNote:"This pack attacks faster and hits harder. Every lethal kill adds more blood-scent aggression to the survivors.", aggressionLabel:"Extreme Hidden Jungle Aggression", hazardDamageBonus:11, aggressionPerKill:3, hazardCooldownMs:590,
    timeLimitMs:23 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s88_extreme", "Enraged Hidden Tiger", 16, { hpBase:610, speed:1.06 }),
  }),
  89:Object.freeze({
    level:89, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 89",
    objective:"Prepare for the Phantom Tiger by activating four tracking stations, defeating its fourteen-tiger vanguard, and extracting together.", rescueRequired:0,
    dangerNote:"Preparation is real gameplay. Both soldiers must activate the signal, medical, armory, and phantom-tracking stations in order.", aggressionLabel:"Phantom Tiger Preparation", hazardDamageBonus:9,
    timeLimitMs:23 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s89_signal", x:270, y:360, r:125, label:"Hidden Signal Relay" }),
      Object.freeze({ id:"s89_medical", x:500, y:280, r:125, label:"Forward Medical Station" }),
      Object.freeze({ id:"s89_armory", x:730, y:525, r:125, label:"Hidden Jungle Armory" }),
      Object.freeze({ id:"s89_phantom_tracker", x:930, y:685, r:130, label:"Phantom Tracking Station" }),
    ]),
    civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s89_vanguard", "Phantom Vanguard", 14, { hpBase:620, speed:1.04 }),
  }),
  90:Object.freeze({
    level:90, chapter:9, chapterName:"The Hidden Jungle", title:"Story Mission 90",
    objective:"Defeat or capture the Phantom Tiger, then reach extraction together to finish Chapter 9.", rescueRequired:0,
    dangerNote:"The Phantom Tiger is a fast stealth boss that enters Phantom Rage below 35% health.", aggressionLabel:"Phantom Tiger Boss", hazardDamageBonus:12, hazardCooldownMs:560,
    timeLimitMs:24 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s90_phantom_tiger", name:"Phantom Tiger", type:"Stalker", hpMax:6000, baseX:650, baseY:545, rangeX:290, rangeY:215, speed:.78, phase:1.4, boss:true, bloodRage:true }),
    ]),
  }),
  91:Object.freeze({
    level:91, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 91",
    objective:"Escort twelve final villagers from the jungle core through four shared evacuation checkpoints, clear the pursuit, and extract together.", rescueRequired:12,
    dangerNote:"This is the final civilian evacuation. Both soldiers must secure all four jungle-core checkpoints in order.", aggressionLabel:"Jungle Core Evacuation", hazardDamageBonus:10,
    timeLimitMs:24 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s91_core_village", x:245, y:345, r:125, label:"Jungle Core Village" }),
      Object.freeze({ id:"s91_guardian_path", x:455, y:585, r:125, label:"Guardian Path" }),
      Object.freeze({ id:"s91_ancient_crossing", x:710, y:335, r:125, label:"Ancient Crossing" }),
      Object.freeze({ id:"s91_final_shelter", x:930, y:685, r:135, label:"Final Civilian Shelter" }),
    ]),
    civilians:Object.freeze(Array.from({ length:12 }, (_, index)=>Object.freeze({
      id:`s91_villager_${index + 1}`,
      x:165 + (index % 6) * 165,
      y:230 + Math.floor(index / 6) * 390 + (index % 2) * 65,
      name:`Jungle Core Villager ${index + 1}`,
      look:["field","medic","scout","driver"][index % 4],
      vip:index === 0,
    }))),
    tigers:chapter7TigerPack("s91_pursuer", "Jungle Core Pursuer", 12, { hpBase:640, speed:1.04 }),
  }),
  92:Object.freeze({
    level:92, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 92",
    objective:"Survive and clear eighteen extremely aggressive ancient-jungle tigers, then extract together.", rescueRequired:0,
    dangerNote:"The ancient pack attacks at maximum pressure. Every lethal kill adds severe blood-scent aggression to the survivors.", aggressionLabel:"Ancient Jungle Extreme Aggression", hazardDamageBonus:13, aggressionPerKill:3, hazardCooldownMs:540,
    timeLimitMs:25 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s92_extreme", "Ancient Enraged Tiger", 18, { hpBase:650, speed:1.09 }),
  }),
  93:Object.freeze({
    level:93, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 93",
    objective:"Use Rubber ammunition to capture the elite Guardian Tiger alive, clear its five temple guards, and extract together.", rescueRequired:0, captureRequired:1,
    captureTargetIds:Object.freeze(["s93_guardian_tiger"]),
    dangerNote:"The Guardian Tiger must remain alive. Any Real-ammo hit permanently blocks the required capture.", aggressionLabel:"Elite Guardian Capture", hazardDamageBonus:10,
    timeLimitMs:23 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s93_guardian_tiger", name:"Elite Guardian Tiger", type:"Armored", hpMax:1650, baseX:660, baseY:535, rangeX:245, rangeY:180, speed:.91, phase:1.6 }),
      Object.freeze({ id:"s93_temple_guard_1", name:"Temple Guard One", type:"Scout", hpMax:670, baseX:285, baseY:330, rangeX:175, rangeY:125, speed:1.08, phase:.5 }),
      Object.freeze({ id:"s93_temple_guard_2", name:"Temple Guard Two", type:"Stalker", hpMax:760, baseX:450, baseY:690, rangeX:185, rangeY:135, speed:1.05, phase:2.2 }),
      Object.freeze({ id:"s93_temple_guard_3", name:"Temple Guard Three", type:"Standard", hpMax:850, baseX:700, baseY:305, rangeX:180, rangeY:130, speed:.98, phase:3.7 }),
      Object.freeze({ id:"s93_temple_guard_4", name:"Temple Guard Four", type:"Stalker", hpMax:790, baseX:865, baseY:550, rangeX:175, rangeY:130, speed:1.06, phase:4.9 }),
      Object.freeze({ id:"s93_temple_guard_5", name:"Temple Guard Five", type:"Armored", hpMax:1050, baseX:955, baseY:700, rangeX:160, rangeY:120, speed:.82, phase:5.8 }),
    ]),
  }),
  94:Object.freeze({
    level:94, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 94",
    objective:"Escort the ten-person convoy through four ancient-jungle checkpoints, clear every road threat, and extract together.", rescueRequired:10,
    dangerNote:"The convoy advances only when both soldiers secure the marked route in order.", aggressionLabel:"Ancient Jungle Convoy", hazardDamageBonus:10,
    timeLimitMs:25 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s94_convoy_start", x:245, y:350, r:130, label:"Convoy Start" }),
      Object.freeze({ id:"s94_vine_pass", x:460, y:590, r:130, label:"Vine-Covered Pass" }),
      Object.freeze({ id:"s94_temple_road", x:715, y:340, r:130, label:"Temple Road" }),
      Object.freeze({ id:"s94_guardian_outpost", x:930, y:685, r:135, label:"Guardian Outpost" }),
    ]),
    civilians:Object.freeze(Array.from({ length:10 }, (_, index)=>Object.freeze({
      id:`s94_convoy_${index + 1}`,
      x:180 + (index % 5) * 195,
      y:235 + Math.floor(index / 5) * 390 + (index % 2) * 62,
      name:`Ancient Convoy Member ${index + 1}`,
      look:["driver","soldier","medic","field","scout"][index % 5],
      vip:index === 0,
    }))),
    tigers:chapter7TigerPack("s94_ambusher", "Ancient Convoy Ambusher", 14, { hpBase:655, speed:1.05 }),
  }),
  95:Object.freeze({
    level:95, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 95",
    objective:"Survive the massive eighteen-tiger ancient-jungle assault, clear every threat, and extract together.", rescueRequired:0,
    dangerNote:"Eighteen coordinated tigers attack from every route. Stay together and control the assault before moving to extraction.", aggressionLabel:"Massive Ancient Assault", hazardDamageBonus:13, hazardCooldownMs:525,
    timeLimitMs:26 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s95_assault", "Ancient Assault Tiger", 18, { hpBase:660, speed:1.08 }),
  }),
  96:Object.freeze({
    level:96, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 96",
    objective:"Rescue eight trapped soldiers, guide them through four rally checkpoints, clear their hunters, and extract together.", rescueRequired:8,
    dangerNote:"Either teammate may rescue an available soldier, but both players must secure every rally point.", aggressionLabel:"Trapped Soldier Rescue", hazardDamageBonus:11,
    timeLimitMs:25 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s96_distress_signal", x:250, y:345, r:125, label:"Distress Signal" }),
      Object.freeze({ id:"s96_patrol_rally", x:465, y:590, r:125, label:"Patrol Rally" }),
      Object.freeze({ id:"s96_temple_exit", x:715, y:335, r:125, label:"Temple Exit" }),
      Object.freeze({ id:"s96_final_line", x:930, y:685, r:135, label:"Final Rescue Line" }),
    ]),
    civilians:Object.freeze(Array.from({ length:8 }, (_, index)=>Object.freeze({
      id:`s96_soldier_${index + 1}`,
      x:185 + (index % 4) * 245,
      y:235 + Math.floor(index / 4) * 390 + (index % 2) * 70,
      name:index === 0 ? "Trapped Patrol Captain" : `Trapped Soldier ${index + 1}`,
      look:"soldier",
      vip:index === 0,
    }))),
    tigers:chapter7TigerPack("s96_hunter", "Soldier Hunter", 14, { hpBase:665, speed:1.06 }),
  }),
  97:Object.freeze({
    level:97, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 97",
    objective:"Protect the final evacuation helicopter crew, activate four flight stations, clear the attackers, and extract by helicopter together.", rescueRequired:4,
    extractionType:"helicopter",
    dangerNote:"The helicopter is functional. Secure its perimeter, fuel, rotor, and boarding stations in order before the final departure.", aggressionLabel:"Final Helicopter Defense", hazardDamageBonus:11,
    timeLimitMs:26 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s97_perimeter", x:270, y:355, r:125, label:"Helicopter Perimeter" }),
      Object.freeze({ id:"s97_fuel", x:500, y:285, r:125, label:"Fuel Station" }),
      Object.freeze({ id:"s97_rotor", x:730, y:525, r:125, label:"Rotor Station" }),
      Object.freeze({ id:"s97_boarding", x:930, y:685, r:135, label:"Final Boarding Zone" }),
    ]),
    civilians:Object.freeze([
      Object.freeze({ id:"s97_pilot", x:245, y:250, name:"Final Evac Pilot", look:"driver", vip:true }),
      Object.freeze({ id:"s97_copilot", x:470, y:470, name:"Evac Co-Pilot", look:"driver", vip:true }),
      Object.freeze({ id:"s97_engineer", x:720, y:285, name:"Flight Engineer", look:"field", vip:true }),
      Object.freeze({ id:"s97_medic", x:930, y:675, name:"Evac Flight Medic", look:"medic", vip:true }),
    ]),
    tigers:chapter7TigerPack("s97_attacker", "Helicopter Attacker", 15, { hpBase:670, speed:1.07 }),
  }),
  98:Object.freeze({
    level:98, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 98",
    objective:"Survive and clear the final eighteen-tiger swarm, then reach extraction together.", rescueRequired:0,
    dangerNote:"The final swarm combines scout, stalker, standard, and armored tigers at maximum attack speed.", aggressionLabel:"Final Tiger Swarm", hazardDamageBonus:14, aggressionPerKill:3, hazardCooldownMs:500,
    timeLimitMs:27 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s98_swarm", "Final Swarm Tiger", 18, { hpBase:680, speed:1.11 }),
  }),
  99:Object.freeze({
    level:99, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 99",
    objective:"Enter the ancient jungle temple by securing four guardian seals in order, defeat the fourteen temple guards, and extract together.", rescueRequired:0,
    dangerNote:"The temple is a playable route. Both soldiers must activate all four guardian seals before the final chamber opens.", aggressionLabel:"Ancient Temple Entry", hazardDamageBonus:12,
    timeLimitMs:27 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS,
    checkpoints:Object.freeze([
      Object.freeze({ id:"s99_outer_seal", x:255, y:350, r:125, label:"Outer Guardian Seal" }),
      Object.freeze({ id:"s99_vine_seal", x:470, y:590, r:125, label:"Vine Chamber Seal" }),
      Object.freeze({ id:"s99_sun_seal", x:720, y:335, r:125, label:"Ancient Sun Seal" }),
      Object.freeze({ id:"s99_inner_seal", x:930, y:685, r:135, label:"Inner Temple Seal" }),
    ]),
    civilians:Object.freeze([]),
    tigers:chapter7TigerPack("s99_guard", "Ancient Temple Guard", 14, { hpBase:690, speed:1.08 }),
  }),
  100:Object.freeze({
    level:100, chapter:10, chapterName:"The Ancient Guardian", title:"Story Mission 100",
    objective:"Defeat or capture the Ancient Tiger, then reach extraction together to complete the Story campaign.", rescueRequired:0,
    dangerNote:"The Ancient Tiger is the final threat. It enters Guardian Rage below 35% health and must be faced by both soldiers.", aggressionLabel:"The Ancient Tiger", hazardDamageBonus:15, hazardCooldownMs:475,
    timeLimitMs:30 * 60 * 1000, world:WORLD, extraction:EXTRACTION, spawns:SPAWNS, civilians:Object.freeze([]),
    tigers:Object.freeze([
      Object.freeze({ id:"s100_ancient_tiger", name:"The Ancient Tiger", type:"Alpha", hpMax:8500, baseX:650, baseY:545, rangeX:310, rangeY:225, speed:.82, phase:1.4, boss:true, bloodRage:true }),
    ]),
  }),
});
const ROLE_DEFS = Object.freeze({
  tracker:Object.freeze({ key:"tracker", label:"Tracker", damage:28, maxHp:105, speed:1.08 }),
  medic:Object.freeze({ key:"medic", label:"Medic", damage:23, maxHp:120, speed:1.00 }),
  assault:Object.freeze({ key:"assault", label:"Assault", damage:36, maxHp:110, speed:0.96 }),
  trapper:Object.freeze({ key:"trapper", label:"Trapper", damage:30, maxHp:112, speed:1.00 }),
});

const NIGHT_FANG_WORLD_SIZE = Object.freeze({ width:4200, height:2360 });
const TIGER_DEN_WORLD_SIZE = Object.freeze({ width:4560, height:2560 });
const VILLAGE_SIEGE_WORLD_SIZE = Object.freeze({ width:4680, height:2640 });
const CONVOY_RESCUE_WORLD_SIZE = Object.freeze({ width:4800, height:2720 });
const ALPHA_HUNT_WORLD_SIZE = Object.freeze({ width:4800, height:2800 });
const STORM_EXTRACTION_WORLD_SIZE = Object.freeze({ width:4800, height:2800 });
const ENDLESS_SURVIVAL_WORLD_SIZE = Object.freeze({ width:4800, height:2800 });
const POST_CAMPAIGN_LAUNCH_TYPES = Object.freeze(postCampaign.CRISIS_TYPES.map((row)=>row.coopLaunchType));
const POST_CAMPAIGN_CIVILIANS = Object.freeze([
  Object.freeze({ id:"crisis_civ_1", x:205, y:220, name:"Settlement Elder", look:"field" }),
  Object.freeze({ id:"crisis_civ_2", x:430, y:390, name:"Village Medic", look:"medic" }),
  Object.freeze({ id:"crisis_civ_3", x:720, y:230, name:"Route Scout", look:"scout" }),
  Object.freeze({ id:"crisis_civ_4", x:955, y:690, name:"Evac Driver", look:"driver" }),
  Object.freeze({ id:"crisis_civ_5", x:300, y:745, name:"Shop Keeper", look:"field" }),
  Object.freeze({ id:"crisis_civ_6", x:825, y:520, name:"Village Teacher", look:"scout" }),
]);
const POST_CAMPAIGN_TIGERS = Object.freeze([
  Object.freeze({ id:"crisis_tiger_1", name:"Crisis Scout", type:"Scout", hpMax:420, baseX:250, baseY:380, rangeX:118, rangeY:86, speed:.84, phase:.3 }),
  Object.freeze({ id:"crisis_tiger_2", name:"Settlement Hunter", type:"Standard", hpMax:470, baseX:470, baseY:260, rangeX:138, rangeY:102, speed:.72, phase:1.4 }),
  Object.freeze({ id:"crisis_tiger_3", name:"Route Stalker", type:"Stalker", hpMax:500, baseX:690, baseY:470, rangeX:145, rangeY:108, speed:.76, phase:2.5 }),
  Object.freeze({ id:"crisis_tiger_4", name:"Village Guard", type:"Armored", hpMax:600, baseX:920, baseY:690, rangeX:112, rangeY:92, speed:.57, phase:3.6 }),
  Object.freeze({ id:"crisis_tiger_5", name:"Blood Trail Tiger", type:"Standard", hpMax:510, baseX:340, baseY:720, rangeX:136, rangeY:104, speed:.73, phase:4.7 }),
  Object.freeze({ id:"crisis_tiger_6", name:"Siege Prowler", type:"Scout", hpMax:450, baseX:760, baseY:720, rangeX:122, rangeY:90, speed:.86, phase:5.8 }),
  Object.freeze({ id:"crisis_tiger_7", name:"Siege Breaker", type:"Armored", hpMax:640, baseX:1030, baseY:370, rangeX:110, rangeY:88, speed:.55, phase:6.9 }),
  Object.freeze({ id:"crisis_tiger_8", name:"Pack Vanguard", type:"Standard", hpMax:530, baseX:580, baseY:610, rangeX:140, rangeY:106, speed:.74, phase:8.0 }),
]);
const POST_CAMPAIGN_GOVERNMENT = Object.freeze([
  Object.freeze({ id:"crisis_gov_1", name:"Response Rifleman", type:"Government", faction:"government", capturable:false, hpMax:390, baseX:300, baseY:300, rangeX:105, rangeY:80, speed:.78, phase:.8 }),
  Object.freeze({ id:"crisis_gov_2", name:"Response Officer", type:"Government", faction:"government", capturable:false, hpMax:440, baseX:580, baseY:350, rangeX:112, rangeY:86, speed:.72, phase:2.3 }),
  Object.freeze({ id:"crisis_gov_3", name:"Response Heavy", type:"Government", faction:"government", capturable:false, hpMax:520, baseX:830, baseY:580, rangeX:102, rangeY:82, speed:.60, phase:4.1 }),
  Object.freeze({ id:"crisis_gov_4", name:"Response Tracker", type:"Government", faction:"government", capturable:false, hpMax:410, baseX:1010, baseY:320, rangeX:108, rangeY:84, speed:.76, phase:5.7 }),
]);
const TIGER_DEN_CIVILIANS = Object.freeze([
  Object.freeze({ id:"den_ranger", x:285, y:255, name:"Trapped Ranger", look:"scout" }),
  Object.freeze({ id:"den_researcher", x:905, y:285, name:"Den Researcher", look:"medic" }),
]);
const TIGER_DEN_TIGERS = Object.freeze([
  Object.freeze({ id:"den_sentry", name:"Den Sentry", type:"Scout", hpMax:300, baseX:360, baseY:515, rangeX:88, rangeY:70, speed:.76, phase:.7 }),
  Object.freeze({ id:"den_guard", name:"Cavern Guard", type:"Armored", hpMax:390, baseX:720, baseY:300, rangeX:94, rangeY:76, speed:.52, phase:2.4 }),
  Object.freeze({ id:"den_stalker", name:"Tunnel Stalker", type:"Standard", hpMax:345, baseX:920, baseY:720, rangeX:105, rangeY:82, speed:.64, phase:4.5 }),
  Object.freeze({ id:"stoneclaw_alpha", name:"Stoneclaw Alpha", type:"Alpha", hpMax:1600, baseX:705, baseY:565, rangeX:155, rangeY:125, speed:.40, phase:1.4, boss:true }),
]);
const VILLAGE_SIEGE_CIVILIANS = Object.freeze([
  Object.freeze({ id:"siege_elder", x:190, y:240, name:"Village Elder", look:"field" }),
  Object.freeze({ id:"siege_teacher", x:520, y:210, name:"School Teacher", look:"scout" }),
  Object.freeze({ id:"siege_vendor", x:970, y:270, name:"Market Vendor", look:"driver" }),
  Object.freeze({ id:"siege_nurse", x:330, y:760, name:"Clinic Nurse", look:"medic" }),
  Object.freeze({ id:"siege_gatekeeper", x:890, y:780, name:"Gate Keeper", look:"field" }),
]);
const VILLAGE_SIEGE_TIGERS = Object.freeze([
  Object.freeze({ id:"siege_scout", name:"North Gate Prowler", type:"Scout", hpMax:340, baseX:310, baseY:430, rangeX:96, rangeY:74, speed:.78, phase:.6 }),
  Object.freeze({ id:"siege_market", name:"Market Mauler", type:"Standard", hpMax:370, baseX:570, baseY:320, rangeX:112, rangeY:86, speed:.64, phase:2.2 }),
  Object.freeze({ id:"siege_alley", name:"Alley Stalker", type:"Standard", hpMax:385, baseX:855, baseY:470, rangeX:106, rangeY:82, speed:.68, phase:3.8 }),
  Object.freeze({ id:"siege_gatebreaker", name:"Gatebreaker Guard", type:"Armored", hpMax:460, baseX:920, baseY:720, rangeX:92, rangeY:78, speed:.50, phase:4.9 }),
  Object.freeze({ id:"ironmane_alpha", name:"Ironmane Alpha", type:"Alpha", hpMax:1800, baseX:625, baseY:580, rangeX:165, rangeY:132, speed:.42, phase:1.1, boss:true }),
]);
const CONVOY_RESCUE_CIVILIANS = Object.freeze([
  Object.freeze({ id:"convoy_driver", x:225, y:250, name:"Convoy Driver", look:"driver" }),
  Object.freeze({ id:"convoy_medic", x:470, y:470, name:"Convoy Medic", look:"medic" }),
  Object.freeze({ id:"convoy_mechanic", x:750, y:250, name:"Convoy Mechanic", look:"field" }),
  Object.freeze({ id:"convoy_dispatcher", x:960, y:700, name:"Route Dispatcher", look:"scout" }),
]);
const CONVOY_RESCUE_TIGERS = Object.freeze([
  Object.freeze({ id:"convoy_scout", name:"Roadside Scout", type:"Scout", hpMax:380, baseX:300, baseY:370, rangeX:102, rangeY:78, speed:.80, phase:.5 }),
  Object.freeze({ id:"convoy_wreck", name:"Wreck Prowler", type:"Standard", hpMax:420, baseX:510, baseY:520, rangeX:118, rangeY:90, speed:.66, phase:2.0 }),
  Object.freeze({ id:"convoy_bridge", name:"Bridge Ambusher", type:"Standard", hpMax:435, baseX:760, baseY:350, rangeX:112, rangeY:86, speed:.70, phase:3.7 }),
  Object.freeze({ id:"convoy_cargo", name:"Cargo Breaker", type:"Armored", hpMax:520, baseX:930, baseY:690, rangeX:98, rangeY:82, speed:.52, phase:5.0 }),
  Object.freeze({ id:"roadclaw_alpha", name:"Roadclaw Alpha", type:"Alpha", hpMax:2000, baseX:665, baseY:600, rangeX:175, rangeY:138, speed:.43, phase:1.2, boss:true }),
]);
const ALPHA_HUNT_CIVILIANS = Object.freeze([
  Object.freeze({ id:"alpha_tracker_lead", x:275, y:250, name:"Lead Tracker", look:"scout", injured:true }),
  Object.freeze({ id:"alpha_tracker_field", x:925, y:260, name:"Field Tracker", look:"medic", injured:true }),
]);
const ALPHA_HUNT_TIGERS = Object.freeze([
  Object.freeze({ id:"alpha_highland", name:"Highland Prowler", type:"Scout", hpMax:440, baseX:330, baseY:460, rangeX:110, rangeY:84, speed:.82, phase:.6 }),
  Object.freeze({ id:"alpha_mist", name:"Mist Hunter", type:"Standard", hpMax:480, baseX:665, baseY:340, rangeX:124, rangeY:94, speed:.68, phase:2.5 }),
  Object.freeze({ id:"alpha_guard", name:"Apex Guard", type:"Armored", hpMax:600, baseX:900, baseY:660, rangeX:104, rangeY:88, speed:.54, phase:4.6 }),
  Object.freeze({ id:"ghoststripe_alpha", name:"Ghoststripe Alpha", type:"Alpha", hpMax:2300, baseX:640, baseY:585, rangeX:185, rangeY:145, speed:.44, phase:1.3, boss:true }),
]);
const STORM_EXTRACTION_CIVILIANS = Object.freeze([
  Object.freeze({ id:"storm_pilot", x:235, y:250, name:"Evac Pilot", look:"driver" }),
  Object.freeze({ id:"storm_engineer", x:545, y:720, name:"Rescue Engineer", look:"field" }),
  Object.freeze({ id:"storm_officer", x:935, y:265, name:"Weather Officer", look:"scout" }),
]);
const STORM_EXTRACTION_TIGERS = Object.freeze([
  Object.freeze({ id:"storm_surge", name:"Surge Prowler", type:"Scout", hpMax:500, baseX:300, baseY:430, rangeX:118, rangeY:88, speed:.84, phase:.5 }),
  Object.freeze({ id:"storm_flood", name:"Floodplain Hunter", type:"Standard", hpMax:540, baseX:545, baseY:330, rangeX:130, rangeY:98, speed:.70, phase:2.2 }),
  Object.freeze({ id:"storm_breaker", name:"Breakwater Tiger", type:"Armored", hpMax:660, baseX:845, baseY:465, rangeX:112, rangeY:92, speed:.56, phase:3.9 }),
  Object.freeze({ id:"storm_coast", name:"Coastal Stalker", type:"Standard", hpMax:575, baseX:930, baseY:700, rangeX:120, rangeY:94, speed:.66, phase:5.1 }),
  Object.freeze({ id:"tempest_alpha", name:"Tempest Alpha", type:"Alpha", hpMax:2600, baseX:655, baseY:590, rangeX:195, rangeY:152, speed:.45, phase:1.15, boss:true }),
]);
const ENDLESS_SURVIVAL_TIGERS = Object.freeze([
  Object.freeze({ id:"survival_raider", name:"Basin Raider", type:"Scout", hpMax:420, baseX:310, baseY:430, rangeX:120, rangeY:90, speed:.84, phase:.4 }),
  Object.freeze({ id:"survival_stalker", name:"Night Stalker", type:"Standard", hpMax:470, baseX:540, baseY:310, rangeX:132, rangeY:100, speed:.72, phase:2.1 }),
  Object.freeze({ id:"survival_breaker", name:"Last Stand Breaker", type:"Armored", hpMax:560, baseX:900, baseY:675, rangeX:112, rangeY:92, speed:.58, phase:4.4 }),
  Object.freeze({ id:"survival_alpha", name:"Relentless Alpha", type:"Alpha", hpMax:1500, baseX:660, baseY:590, rangeX:190, rangeY:150, speed:.46, phase:1.2, boss:true }),
]);

function nowMs(){ return Date.now(); }
function clamp(value, min, max){ return Math.max(min, Math.min(max, Number(value || 0))); }
function cleanText(value, max=80){ return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function userIdOf(user){
  const id = Number(user?.id || user || 0);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

const COOP_GEAR_CATALOG = Object.freeze([
  Object.freeze({ id:"field_carbine", type:"weapon", name:"Field Carbine", icon:"🔫", price:0, damageMultiplier:1, description:"Reliable starter rifle for every Live Squad soldier." }),
  Object.freeze({ id:"pump_shotgun", type:"weapon", name:"Pump Shotgun", icon:"🔫", price:1650, damageMultiplier:1, capacity:5, description:"Five-round alternative to the Field Carbine. Uses your squad’s Real and Rubber reserves and refills automatically." }),
  Object.freeze({ id:"ranger_rifle", type:"weapon", name:"Ranger Rifle", icon:"🎯", price:4200, damageMultiplier:1.16, description:"More stopping power while remaining quick to handle." }),
  Object.freeze({ id:"guardian_rifle", type:"weapon", name:"Guardian Rifle", icon:"🛡️", price:8800, damageMultiplier:1.34, description:"Heavy co-op rifle built for Alpha encounters." }),
  Object.freeze({ id:"real_rounds", type:"ammo-real", name:"Real Rounds ×40", icon:"🔴", price:320, amount:40, description:"Lethal ammunition. Kills block capture and create blood scent." }),
  Object.freeze({ id:"rubber_rounds", type:"ammo-rubber", name:"Rubber Rounds ×40", icon:"🟡", price:440, amount:40, description:"Nonlethal ammunition that prepares tigers for capture." }),
  Object.freeze({ id:"tranq_charges", type:"tranq", name:"Tranq Charges ×5", icon:"💉", price:600, amount:5, description:"One charge completes a valid weakened-tiger capture." }),
  Object.freeze({ id:"field_medkit", type:"medkit", name:"Field Medkit", icon:"❤️", price:750, amount:1, description:"Restores 50 health during a mission." }),
  Object.freeze({ id:"armor_plate", type:"armor", name:"Armor Plate", icon:"🛡️", price:850, amount:1, description:"Restores 50 armor during a mission." }),
]);

function coopWeapon(profile){
  return COOP_GEAR_CATALOG.find(item=>item.type==='weapon'&&item.id===profile.equippedWeaponId)||COOP_GEAR_CATALOG[0];
}

function shelterStatsKey(userId){return `live_squad_medic_rescues_${userIdOf(userId)}${rescueProfileScope.suffix()}`;}
function coopProfileKey(userId){ return `live_squad_profile_v1_${userIdOf(userId)}${rescueProfileScope.suffix()}`; }
function defaultCoopProfile(user){
  return {
    version:3,
    userId:userIdOf(user),
    name:playerName(user),
    funds:2500,
    perkPoints:0,
    seasonPoints:0,
    unlockedStoryLevel:1,
    equippedWeaponId:"field_carbine",
    ownedWeaponIds:["field_carbine"],
    ammo:{ real:240, rubber:240, tranq:20 },
    supplies:{ medkits:3, armorPlates:3 },
    stats:{ missions:0, captures:0, kills:0, rescues:0, revives:0, cashEarned:0 },
    badges:{},
    achievements:{},
    government:{ trust:100, reviews:0, lethalKills:0, captures:0, status:"FUNDED" },
    sanctuary:sanctuarySystem.defaultState(),
    livingWorld:livingWorld.defaultState(),
    rewardReceipts:{},
    missionDebriefs:missionDebrief.normalize(),
    updatedAt:nowMs(),
  };
}
function normalizeCoopProfile(raw, user){
  const base = defaultCoopProfile(user);
  const src = raw && typeof raw === "object" ? raw : {};
  const owned = [...new Set((Array.isArray(src.ownedWeaponIds) ? src.ownedWeaponIds : base.ownedWeaponIds)
    .map((id)=>cleanText(id, 32)).filter((id)=>COOP_GEAR_CATALOG.some((item)=>item.type === "weapon" && item.id === id)))];
  if(!owned.includes("field_carbine")) owned.unshift("field_carbine");
  const equipped = owned.includes(cleanText(src.equippedWeaponId, 32)) ? cleanText(src.equippedWeaponId, 32) : "field_carbine";
  const stats = {};
  for(const key of Object.keys(base.stats)) stats[key] = clamp(Math.floor(Number(src?.stats?.[key] || 0)), 0, 999999999);
  const cleanMap = (value)=>Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {}).slice(0, 500).map(([key,val])=>[cleanText(key, 80), Math.max(0, Number(val || 0))]).filter(([key])=>key));
  return {
    ...base,
    ...src,
    userId:userIdOf(src.userId || user),
    name:cleanText(src.name || playerName(user), 60),
    funds:clamp(Math.floor(Number(src.funds ?? base.funds)), 0, 999999999),
    perkPoints:clamp(Math.floor(Number(src.perkPoints || 0)), 0, 999999),
    seasonPoints:clamp(Math.floor(Number(src.seasonPoints || 0)), 0, 99999999),
    unlockedStoryLevel:clamp(Math.floor(Number(src.unlockedStoryLevel || 1)), 1, 100),
    equippedWeaponId:equipped,
    ownedWeaponIds:owned,
    ammo:{
      real:clamp(Math.floor(Number(src?.ammo?.real ?? base.ammo.real)), 0, 999999),
      rubber:clamp(Math.floor(Number(src?.ammo?.rubber ?? base.ammo.rubber)), 0, 999999),
      tranq:clamp(Math.floor(Number(src?.ammo?.tranq ?? base.ammo.tranq)), 0, 999999),
    },
    supplies:{
      medkits:clamp(Math.floor(Number(src?.supplies?.medkits ?? base.supplies.medkits)), 0, 9999),
      armorPlates:clamp(Math.floor(Number(src?.supplies?.armorPlates ?? base.supplies.armorPlates)), 0, 9999),
    },
    stats,
    badges:cleanMap(src.badges),
    achievements:cleanMap(src.achievements),
    government:{
      trust:clamp(Math.floor(Number(src?.government?.trust ?? base.government.trust)), 0, 100),
      reviews:clamp(Math.floor(Number(src?.government?.reviews || 0)), 0, 99999),
      lethalKills:clamp(Math.floor(Number(src?.government?.lethalKills || 0)), 0, 999999),
      captures:clamp(Math.floor(Number(src?.government?.captures || 0)), 0, 999999),
      status:["FUNDED","WATCHLIST","SUSPENDED","GONE_ROGUE"].includes(src?.government?.status) ? src.government.status : "FUNDED",
    },
    version:3,
    livingWorld:livingWorld.normalizeState(src.livingWorld),
    sanctuary:sanctuarySystem.syncLegacyCaptures(sanctuarySystem.normalizeState(src.sanctuary),stats.captures),
    rewardReceipts:cleanMap(src.rewardReceipts),
    missionDebriefs:missionDebrief.normalize(src.missionDebriefs),
    updatedAt:Math.max(0, Number(src.updatedAt || base.updatedAt)),
  };
}
function refreshCoopAchievements(profile){
  const at = nowMs();
  if(profile.stats.missions >= 1) profile.achievements.firstDeployment ||= at;
  if(profile.stats.captures >= 1) profile.achievements.firstLiveCapture ||= at;
  if(profile.stats.rescues >= 10) profile.achievements.rescueTeam ||= at;
  if(profile.stats.kills >= 25) profile.achievements.tigerHunter ||= at;
  if(profile.stats.revives >= 5) profile.achievements.fieldMedic ||= at;
  return profile;
}
async function readCoopProfile(user,shelterStats){
  const uid = userIdOf(user);
  if(!uid) throw new Error("Telegram player identity is missing.");
  const [raw,locker,weaponSelection,confirmed]=await Promise.all([getState(coopProfileKey(uid)),getState(`coop_mastery_locker_${uid}${rescueProfileScope.suffix()}`),
    getState(`coop_weapon_selection_${uid}${rescueProfileScope.suffix()}`),shelterStats===undefined?getState(shelterStatsKey(uid)):shelterStats]);
  const profile=normalizeCoopProfile(raw,user);
  profile.shelterRescues=clamp(Number(confirmed?.count||0),0,999999999);
  profile.stats.rescues=clamp(profile.stats.rescues+profile.shelterRescues,0,999999999);
  if(profile.shelterRescues)refreshCoopAchievements(profile);
  if(profile.ownedWeaponIds.includes(weaponSelection?.weaponId))profile.equippedWeaponId=weaponSelection.weaponId;
  if(locker&&typeof locker==='object'){
    profile.missionDebriefs.locker.coop={title:cleanText(locker.title,150),badge:cleanText(locker.badge,150),uniform:cleanText(locker.uniform,150)};
    profile.missionDebriefs.masteryEarned.coop=[...new Set([...profile.missionDebriefs.masteryEarned.coop,...(Array.isArray(locker.earned)?locker.earned:[])])];
  }
  return profile;
}
async function writeCoopProfile(profile, user=profile?.userId){
  const clean = refreshCoopAchievements(normalizeCoopProfile({ ...profile, updatedAt:nowMs() }, user));
  const {shelterRescues,...stored}=clean;
  stored.stats={...clean.stats,rescues:Math.max(0,clean.stats.rescues-Number(shelterRescues||0))};
  await setState(coopProfileKey(clean.userId),stored);
  return clean;
}
async function changeCoopStat(user, key, amount=1){
  const profile = await readCoopProfile(user);
  if(Object.prototype.hasOwnProperty.call(profile.stats, key)) profile.stats[key] = clamp(profile.stats[key] + amount, 0, 999999999);
  return writeCoopProfile(profile, user);
}

async function equipCoopMasteryReward(user,itemId){
  const profile=await readCoopProfile(user);
  const equipped=masteryRewards.equip(profile.missionDebriefs,'coop',String(itemId||''));
  // Cosmetic writes must never overwrite a concurrent mission reward or supply purchase.
  await setState(`coop_mastery_locker_${profile.userId}${rescueProfileScope.suffix()}`,{...equipped.locker.coop,earned:equipped.masteryEarned.coop});
  return readCoopProfile(user);
}

async function applyCoopEquipmentAction(session, user, action, payload={}){
  const uid = userIdOf(user);
  if(action === "gear-use" && !session?.memberIds?.includes(uid)) throw new Error("Join this squad before using co-op field supplies.");
  const profile = await readCoopProfile(user);
  const itemId = cleanText(payload.itemId, 32);
  const item = COOP_GEAR_CATALOG.find((row)=>row.id === itemId);
  if(action === "gear-buy"){
    if(!item) throw new Error("That co-op Shop item is unavailable.");
    if(item.type === "weapon" && profile.ownedWeaponIds.includes(item.id)) throw new Error("You already own this co-op weapon.");
    if(profile.funds < item.price) throw new Error("You do not have enough co-op money for this item.");
    profile.funds -= item.price;
    if(item.type === "weapon") profile.ownedWeaponIds.push(item.id);
    else if(item.type === "ammo-real") profile.ammo.real += item.amount;
    else if(item.type === "ammo-rubber") profile.ammo.rubber += item.amount;
    else if(item.type === "tranq") profile.ammo.tranq += item.amount;
    else if(item.type === "medkit") profile.supplies.medkits += item.amount;
    else if(item.type === "armor") profile.supplies.armorPlates += item.amount;
    return writeCoopProfile(profile, user);
  }
  if(action === "gear-equip"){
    if(!item || item.type !== "weapon" || !profile.ownedWeaponIds.includes(item.id)) throw new Error("Own this co-op weapon before equipping it.");
    await setState(`coop_weapon_selection_${uid}${rescueProfileScope.suffix()}`,{weaponId:item.id});
    return readCoopProfile(user);
  }
  if(action === "gear-use"){
    if(session.status !== "active" || sessionPaused(session)) throw new Error("Return to the active mission before using a field supply.");
    const slot = session.memberIds.indexOf(uid);
    const player = await readPlayer(session.code, uid, user, slot);
    if(player.downed) throw new Error("Your teammate must revive you before you can use supplies.");
    if(itemId === "field_medkit"){
      if(profile.supplies.medkits < 1) throw new Error("You have no co-op medkits left.");
      if(player.hp >= player.maxHp) throw new Error("Your health is already full.");
      profile.supplies.medkits -= 1;
      player.hp = Math.min(player.maxHp, player.hp + 50);
      player.gearAction=visibleGear.receipt('medkit',nowMs(),'',session.startedAt);
    }else if(itemId === "armor_plate"){
      if(profile.supplies.armorPlates < 1) throw new Error("You have no co-op armor plates left.");
      if(player.armor >= 100) throw new Error("Your armor is already full.");
      profile.supplies.armorPlates -= 1;
      player.armor = Math.min(100, player.armor + 50);
      player.gearAction=visibleGear.receipt('armor',nowMs(),'',session.startedAt);
    }else throw new Error("That supply cannot be used in the field.");
    await writePlayer(session.code, player);
    return writeCoopProfile(profile, user);
  }
  throw new Error("Unknown co-op equipment action.");
}
function playerName(user){
  const username = cleanText(user?.username, 40).replace(/^@+/, "");
  const full = cleanText(`${user?.first_name || ""} ${user?.last_name || ""}`, 60);
  return username ? `@${username}` : (full || `Player ${userIdOf(user)}`);
}
function cleanCode(value){ return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); }
function sessionKey(code){ return `live_squad_session_${cleanCode(code)}`; }
function playerKey(code, userId){ return `live_squad_player_${cleanCode(code)}_${userIdOf(userId)}`; }
function matchQueueKey(launchType, storyMissionLevel, bucket, lane,readyVersion=0){
  const mission = normalizeLaunchType(launchType) === "shared-story" ? `story_${clamp(Math.floor(Number(storyMissionLevel || 1)), 1, 100)}` : normalizeLaunchType(launchType);
  return `live_squad_match_${mission}_${bucket}_${lane}${readyVersion===1?'_ready1':''}`;
}
function roleKey(value){ return ROLE_DEFS[String(value || "").toLowerCase()] ? String(value).toLowerCase() : "tracker"; }
function distance(a, b){ return Math.hypot(Number(a?.x || 0) - Number(b?.x || 0), Number(a?.y || 0) - Number(b?.y || 0)); }
function recordCombatPresentation(session,player,target,mode,at,{killed=false,captured=false}={}){
  player.combatSequence=Number(player.combatSequence||0)+1;
  const receipt=combatFeel.event({id:`${session.code}:${session.startedAt}:${player.userId}:${player.combatSequence}`,at,mode,actorId:String(player.userId),targetId:String(target.id),x1:Number(player.x),y1:Number(player.y),x2:Number(target.x),y2:Number(target.y),killed,captured,tagged:mode==='tranq'});
  player.combatEvents=[...(player.combatEvents||[]),receipt].filter(Boolean).slice(-8);
}
function damagePlayer(player, amount, armorFirst=true){
  const incoming = Math.max(0, Math.round(Number(amount || 0)));
  const absorbed = Math.min(Number(player.armor || 0), armorFirst?incoming:Math.ceil(incoming*.65));
  player.armor = clamp(Number(player.armor || 0) - absorbed, 0, 100);
  player.hp = clamp(player.hp - Math.max(0, incoming - absorbed), 0, player.maxHp);
}
function expandMissionDefinition(base, targetWorld){
  const world = Object.freeze({ width:Number(targetWorld.width), height:Number(targetWorld.height) });
  const sx = world.width / WORLD.width;
  const sy = world.height / WORLD.height;
  const tigerRoamScale = Math.min(1.55, Math.max(1.25, ((sx + sy) * .5) * .58));
  const point = (src)=>Object.freeze({ ...src, x:Math.round(Number(src.x || 0) * sx), y:Math.round(Number(src.y || 0) * sy) });
  const fireZone = (src)=>Object.freeze({
    ...src,
    x:Math.round(Number(src.x || 0) * sx),
    y:Math.round(Number(src.y || 0) * sy),
    r:Math.round(Number(src.r || 72) * Math.min(sx, sy)),
  });
  const waterZone = (src)=>Object.freeze({
    ...src,
    x:Math.round(Number(src.x || 0) * sx),
    y:Math.round(Number(src.y || 0) * sy),
    rx:Math.round(Number(src.rx || 180) * sx),
    ry:Math.round(Number(src.ry || 90) * sy),
  });
  const tiger = (src)=>Object.freeze({
    ...src,
    baseX:Math.round(Number(src.baseX || 0) * sx),
    baseY:Math.round(Number(src.baseY || 0) * sy),
    rangeX:Math.round(Number(src.rangeX || 0) * tigerRoamScale),
    rangeY:Math.round(Number(src.rangeY || 0) * tigerRoamScale),
  });
  const truth = missionMapTruth.scale(Number(base.level || 0), WORLD.width, WORLD.height);
  const truthLandmarks = truth ? truth.landmarks.map((item)=>point({ ...item })) : [];
  const baseCheckpoints = (base.checkpoints || []).map(point);
  let extraction={x:Math.round(Number(base.extraction.x || 0)*sx),y:Math.round(Number(base.extraction.y || 0)*sy),r:110};
  const helicopterPad=base.extractionType==='helicopter'?missionMapTruth.helicopterLanding(base.level,world.width,world.height):null;
  const shelterBeforeLandingMove=helicopterPad?rescueHouseFor({world,extraction}):null;
  if(helicopterPad)extraction={...extraction,...helicopterPad};
  if(Number(base.level)>0&&base.extractionType==='boat'){
    const berth=waterTerrain.boatPlacement(chapterMaps.forMission(base.level).waterZones[0],extraction);
    extraction={x:berth.vehicleX,y:berth.vehicleY,r:110};
  }
  return Object.freeze({
    ...base,
    world,
    extraction:Object.freeze(extraction),
    ...(shelterBeforeLandingMove?{rescueHouse:Object.freeze(shelterBeforeLandingMove)}:{}),
    spawns:Object.freeze((base.spawns || []).map(point)),
    civilians:Object.freeze((base.civilians || []).map(point)),
    tigers:Object.freeze((base.tigers || []).map(tiger)),
    checkpoints:Object.freeze(baseCheckpoints),
    checkpointsBeforeRescue:!!base.checkpointsBeforeRescue,
    mapTruthVersion:truth ? missionMapTruth.VERSION : "",
    mapTruthLandmarks:Object.freeze(truthLandmarks),
    mapTruthRequiredActionIds:Object.freeze(truth ? [...truth.requiredActionIds] : []),
    fireZones:Object.freeze((base.fireZones || []).map(fireZone)),
    waterZones:Number(base.level)>0?chapterMaps.forMission(base.level).waterZones:Object.freeze((base.waterZones || []).map(waterZone)),
  });
}

const EXPANDED_SHARED_STORY_MISSIONS = Object.freeze(Object.fromEntries(
  Object.entries(SHARED_STORY_MISSIONS).map(([level, mission])=>[
    level,
    expandMissionDefinition({...mission,nightVisibilityIntensity:chapterMaps.nightIntensityForMission(level)}, chapterMaps.forMission(level).world),
  ])
));
const EXPANDED_NIGHT_FANG_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Night Fang District",
  title:"Operation Night Fang",
  objective:"Rescue four civilians, defeat the tiger pack and Night Fang Alpha, then extract together.",
  rescueRequired:CIVILIANS.length,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:CIVILIANS,
  tigers:TIGER_DEFS,
}, NIGHT_FANG_WORLD_SIZE);
const EXPANDED_TIGER_DEN_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Cave Wilds",
  title:"Tiger Den Assault",
  objective:"Rescue two trapped field specialists, clear the den guards, defeat Stoneclaw Alpha, then extract together.",
  rescueRequired:TIGER_DEN_CIVILIANS.length,
  timeLimitMs:8 * 60 * 1000,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:TIGER_DEN_CIVILIANS,
  tigers:TIGER_DEN_TIGERS,
}, TIGER_DEN_WORLD_SIZE);
const EXPANDED_VILLAGE_SIEGE_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Suncrest Village",
  title:"Village Siege",
  objective:"Rescue five trapped villagers, clear the four siege tigers, defeat Ironmane Alpha, then extract together.",
  rescueRequired:VILLAGE_SIEGE_CIVILIANS.length,
  timeLimitMs:9 * 60 * 1000,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:VILLAGE_SIEGE_CIVILIANS,
  tigers:VILLAGE_SIEGE_TIGERS,
}, VILLAGE_SIEGE_WORLD_SIZE);
const EXPANDED_CONVOY_RESCUE_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Redwood Convoy Route",
  title:"Convoy Rescue",
  objective:"Rescue four stranded convoy crew members, clear the four ambush tigers, defeat Roadclaw Alpha, then extract together.",
  rescueRequired:CONVOY_RESCUE_CIVILIANS.length,
  timeLimitMs:10 * 60 * 1000,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:CONVOY_RESCUE_CIVILIANS,
  tigers:CONVOY_RESCUE_TIGERS,
}, CONVOY_RESCUE_WORLD_SIZE);
const EXPANDED_ALPHA_HUNT_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Moonshadow Highlands",
  title:"Alpha Hunt",
  objective:"Rescue two injured trackers, clear the three elite tigers, defeat Ghoststripe Alpha, then extract together.",
  rescueRequired:ALPHA_HUNT_CIVILIANS.length,
  timeLimitMs:11 * 60 * 1000,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:ALPHA_HUNT_CIVILIANS,
  tigers:ALPHA_HUNT_TIGERS,
}, ALPHA_HUNT_WORLD_SIZE);
const EXPANDED_STORM_EXTRACTION_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Tempest Coast",
  title:"Storm Extraction",
  objective:"Rescue three stranded evacuation specialists, clear the four storm-pack tigers, defeat Tempest Alpha, then reach storm extraction together.",
  rescueRequired:STORM_EXTRACTION_CIVILIANS.length,
  timeLimitMs:12 * 60 * 1000,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:STORM_EXTRACTION_CIVILIANS,
  tigers:STORM_EXTRACTION_TIGERS,
}, STORM_EXTRACTION_WORLD_SIZE);
const EXPANDED_ENDLESS_SURVIVAL_MISSION = expandMissionDefinition({
  level:0,
  chapter:0,
  chapterName:"Last Stand Basin",
  title:"Endless Survival",
  objective:"Real ammunition only. Kill every tiger in each escalating wave; captures are disabled. After Wave 3, extract together or keep fighting.",
  rescueRequired:0,
  timeLimitMs:SESSION_TTL_MS,
  world:WORLD,
  extraction:EXTRACTION,
  spawns:SPAWNS,
  civilians:Object.freeze([]),
  tigers:ENDLESS_SURVIVAL_TIGERS,
}, ENDLESS_SURVIVAL_WORLD_SIZE);
const MONSOON_BASE=EXPANDED_SHARED_STORY_MISSIONS[24];
const SPECIAL_OPERATION_MISSIONS = Object.freeze({
  "monsoon-solo":rescueEvent.mission(MONSOON_BASE,true),
  "monsoon-rescue":rescueEvent.mission(MONSOON_BASE,false),
  "live-squad":EXPANDED_NIGHT_FANG_MISSION,
  "tiger-den":EXPANDED_TIGER_DEN_MISSION,
  "village-siege":EXPANDED_VILLAGE_SIEGE_MISSION,
  "convoy-rescue":EXPANDED_CONVOY_RESCUE_MISSION,
  "alpha-hunt":EXPANDED_ALPHA_HUNT_MISSION,
  "storm-extraction":EXPANDED_STORM_EXTRACTION_MISSION,
  "endless-survival":EXPANDED_ENDLESS_SURVIVAL_MISSION,
});
const VALID_LAUNCH_TYPES = Object.freeze(["shared-story", ...expedition.types, ...Object.keys(SPECIAL_OPERATION_MISSIONS), ...POST_CAMPAIGN_LAUNCH_TYPES]);
const ALL_COOP_MISSIONS = Object.freeze([
  ...Object.values(EXPANDED_SHARED_STORY_MISSIONS),
  ...Object.values(SPECIAL_OPERATION_MISSIONS),
]);
const LIVING_WORLD_PATROL_DEFS = Object.freeze({
  river_gate:Object.freeze([
    Object.freeze({ id:"living-river-patrol-1", name:"River Gate Pressure Patrol", type:"Standard", hpMax:150, baseX:940, baseY:330, rangeX:150, rangeY:95, speed:.57, phase:.8, boss:false }),
    Object.freeze({ id:"living-river-patrol-2", name:"River Gate Blood Patrol", type:"Stalker", hpMax:168, baseX:760, baseY:760, rangeX:130, rangeY:110, speed:.62, phase:2.1, boss:false }),
  ]),
  jungle_spine:Object.freeze([
    Object.freeze({ id:"living-jungle-stalker-1", name:"Jungle Spine Roaming Stalker", type:"Stalker", hpMax:182, baseX:890, baseY:310, rangeX:178, rangeY:118, speed:.68, phase:1.1, boss:false }),
    Object.freeze({ id:"living-jungle-stalker-2", name:"Jungle Spine Blood Tracker", type:"Stalker", hpMax:198, baseX:735, baseY:745, rangeX:160, rangeY:126, speed:.72, phase:2.7, boss:false }),
  ]),
  iron_roar:Object.freeze([
    Object.freeze({ id:"living-iron-guard-1", name:"Iron Roar Rail Guard", type:"Armored", hpMax:225, baseX:905, baseY:320, rangeX:152, rangeY:108, speed:.54, phase:1.3, boss:false }),
    Object.freeze({ id:"living-iron-guard-2", name:"Iron Roar Yard Breaker", type:"Armored", hpMax:248, baseX:755, baseY:750, rangeX:142, rangeY:118, speed:.58, phase:3.1, boss:false }),
  ]),
  bloodroot_passage:Object.freeze([
    Object.freeze({ id:"living-bloodroot-rager-1", name:"Bloodroot Trail Berserker", type:"Berserker", hpMax:265, baseX:865, baseY:350, rangeX:168, rangeY:118, speed:.72, phase:1.5, boss:false }),
    Object.freeze({ id:"living-bloodroot-rager-2", name:"Bloodroot Scent Hunter", type:"Berserker", hpMax:290, baseX:735, baseY:735, rangeX:156, rangeY:124, speed:.75, phase:3.4, boss:false }),
  ]),
  amara_haven:Object.freeze([
    Object.freeze({ id:"living-amara-stalker-1", name:"Amara Road Stalker", type:"Stalker", hpMax:285, baseX:860, baseY:345, rangeX:164, rangeY:116, speed:.74, phase:1.7, boss:false }),
    Object.freeze({ id:"living-amara-stalker-2", name:"Haven Forest Prowler", type:"Stalker", hpMax:310, baseX:730, baseY:730, rangeX:158, rangeY:126, speed:.77, phase:3.6, boss:false }),
  ]),
});
const ALL_COOP_TIGERS = Object.freeze([...ALL_COOP_MISSIONS.flatMap((mission)=>mission.tigers || []), ...Object.values(LIVING_WORLD_PATROL_DEFS).flat(), ...POST_CAMPAIGN_TIGERS, ...POST_CAMPAIGN_GOVERNMENT, ...[1,2,3].map(i=>({id:`wc_tiger_${i}`,hpMax:140})), ...[1,2,3].map(i=>({id:`ms_tiger_${i}`,hpMax:145})), Object.freeze({ ...POST_CAMPAIGN_TIGERS[0], id:"crisis_escaped_alpha", hpMax:1800 })]);
const ALL_COOP_CIVILIANS = Object.freeze([...ALL_COOP_MISSIONS.flatMap((mission)=>mission.civilians || []), ...POST_CAMPAIGN_CIVILIANS, ...[1,2,3,4].map(i=>({id:`fv_civ_${i}`})), ...[1,2,3].map(i=>({id:`exp_civ_${i}`})), ...[1,2].map(i=>({id:`wc_worker_${i}`})), ...[1,2,3,4].map(i=>({id:`ms_civ_${i}`}))]);
const ALL_COOP_CHECKPOINTS = Object.freeze(ALL_COOP_MISSIONS.flatMap((mission)=>mission.checkpoints || []));

function normalizeLaunchType(value){
  const type = String(value || "").trim().toLowerCase();
  return VALID_LAUNCH_TYPES.includes(type) ? type : "live-squad";
}

function postCampaignSession(session){
  return postCampaign.isCrisisLaunchType(session?.launchType);
}

function normalizePostCampaignOperation(raw, launchType=""){
  const type = postCampaign.crisisByLaunchType(launchType) || postCampaign.crisisById(raw?.typeId);
  if(!type) return null;
  const district = livingWorld.districtById(cleanText(raw?.districtId, 40));
  if(!district) return null;
  const requestedEventKind=cleanText(raw?.eventKind,20).toLowerCase();
  const eventKind=["emergency","rare"].includes(requestedEventKind)?requestedEventKind:"crisis";
  const eventType=eventKind==="emergency"?postCampaign.emergencyTypeById(raw?.eventTypeId):(eventKind==="rare"?postCampaign.rareEventTypeById(raw?.eventTypeId):null);
  if(eventKind!=="crisis"&&(!eventType||eventType.crisisTypeId!==type.id))return null;
  const eventCycle=Math.max(0,Math.floor(Number(raw?.cycle||0)));
  const expectedEventId=eventKind==="crisis"?"":`${eventKind==="rare"?"RARE":"EMG"}-${eventCycle}-${eventType.id}-${district.id}`;
  if(eventKind!=="crisis"&&(cleanText(raw?.eventId,120)!==expectedEventId||cleanText(raw?.runId,120)!==expectedEventId))return null;
  const response=postCampaign.responseById(raw?.responseId);
  return {
    typeId:type.id,
    launchType:type.coopLaunchType,
    districtId:district.id,
    districtName:district.name,
    missionLevel:clamp(Math.floor(Number(raw?.missionLevel || district.minMission || 1)), district.minMission, district.maxMission),
    cycle:Math.max(0, Math.floor(Number(raw?.cycle || postCampaign.cycleKey(nowMs())))),
    runId:cleanText(raw?.runId || `POST-${postCampaign.cycleKey(nowMs())}-${type.id}-${district.id}`, 100),
    eventId:cleanText(raw?.eventId,120),
    eventKind:eventType?eventKind:"crisis",
    eventTypeId:eventType?.id||"",
    eventName:eventType?.name||type.name,
    eventIcon:eventType?.icon||type.icon,
    eventDescription:eventType?.desc||type.desc,
    rewardBonusCash:eventKind==="rare"?Math.max(0,Math.floor(Number(eventType?.rewardBonusCash||0))):(eventKind==="emergency"?5000:0),
    responseId:response?.id||"",
  };
}

function normalizeCrisisVote(raw,sessionLike={}){
  if(!postCampaignSession(sessionLike))return null;
  const memberIds=Array.isArray(sessionLike.memberIds)?sessionLike.memberIds.map(userIdOf):[];
  const votes={};
  for(const memberId of memberIds){
    const option=postCampaign.responseById(raw?.votes?.[String(memberId)]||raw?.votes?.[memberId]);
    if(option)votes[String(memberId)]=option.id;
  }
  const resolved=postCampaign.responseById(raw?.resolvedOptionId||sessionLike.postCampaignOperation?.responseId);
  return {votes,resolvedOptionId:resolved?.id||"",resolvedAt:Math.max(0,Number(raw?.resolvedAt||0)),resolvedBy:cleanText(raw?.resolvedBy,30),options:postCampaign.responseOptionsForOperation(sessionLike.postCampaignOperation)};
}

function resolveCrisisVote(session){
  if(!postCampaignSession(session))return session;
  session.crisisVote=normalizeCrisisVote(session.crisisVote,session);
  const ids=session.memberIds.map(String),votes=ids.map((id)=>session.crisisVote.votes[id]).filter(Boolean);
  if(votes.length<ids.length)return session;
  const counts=Object.fromEntries(postCampaign.RESPONSE_OPTIONS.map((option)=>[option.id,0]));
  votes.forEach((id)=>{if(Object.prototype.hasOwnProperty.call(counts,id))counts[id]+=1;});
  const hostVote=session.crisisVote.votes[String(session.hostId)];
  let winner=hostVote||postCampaign.RESPONSE_OPTIONS[0].id,maxVotes=-1;
  for(const option of postCampaign.RESPONSE_OPTIONS){
    const count=Number(counts[option.id]||0);
    if(count>maxVotes||(count===maxVotes&&option.id===hostVote)){winner=option.id;maxVotes=count;}
  }
  session.crisisVote.resolvedOptionId=winner;session.crisisVote.resolvedAt=nowMs();session.crisisVote.resolvedBy=votes.every((vote)=>vote===winner)?"unanimous":"leader-tiebreak";
  if(session.postCampaignOperation)session.postCampaignOperation.responseId=winner;
  return session;
}

function normalizeLivingWorldMission(raw){
  const src = raw && typeof raw === "object" ? raw : {};
  const support = src.support && typeof src.support === "object" ? src.support : {};
  return {
    enabled:!!src.enabled && ["river_gate","jungle_spine","iron_roar","bloodroot_passage","amara_haven","crimson_hollow","veil_canopy","riverveil_crossing","shadow_basin","silent_village","emberfall_ward","crownfall_square","brokenwater_reach","floodplain_lifeline","tidefang_delta","silverpeak_ascent","whiteout_descent","stormpeak_summit","deepwild_research","nightveil_frontier","bloodfang_dominion","kings_reach","crownpath_exodus","royal_fang_citadel","hidden_jungle_frontier","ancient_ruins_corridor","phantom_jungle_finale","ancient_guardian_core","guardian_evacuation_front","ancient_temple_finale"].includes(cleanText(src.districtId, 40)),
    districtId:cleanText(src.districtId, 40),
    districtName:cleanText(src.districtName, 60),
    missionLevel:clamp(Math.floor(Number(src.missionLevel || 0)), 0, 100),
    tigerPressure:clamp(Math.round(Number(src.tigerPressure || 0)), 0, 100),
    settlementSafety:clamp(Math.round(Number(src.settlementSafety || 0)), 0, 100),
    bloodScent:clamp(Math.round(Number(src.bloodScent || 0)), 0, 100),
    patrolType:cleanText(src.patrolType || "Standard", 30),
    extraPatrols:clamp(Math.floor(Number(src.extraPatrols || 0)), 0, 2),
    startingAggroBoost:clamp(Number(src.startingAggroBoost || 0), 0, .65),
    directorPressureBonus:clamp(Math.round(Number(src.directorPressureBonus || 0)), 0, 18),
    damageBonus:clamp(Math.floor(Number(src.damageBonus || 0)), 0, 6),
    support:{
      safeHouse:!!support.safeHouse,
      rangerStation:!!support.rangerStation,
      armoryDepot:!!support.armoryDepot,
      fieldClinic:!!support.fieldClinic,
      researchPost:!!support.researchPost,
      fieldHospital:!!support.fieldHospital,
      rescueBeacons:!!support.rescueBeacons,
      caravanRoute:!!support.caravanRoute,
      childShelter:!!support.childShelter,
      conservationCamp:!!support.conservationCamp,
      calmingTowers:!!support.calmingTowers,
      swarmDefenses:!!support.swarmDefenses,
      bossWard:!!support.bossWard,
      bossRageReduction:clamp(Math.floor(Number(support.bossRageReduction || 0)), 0, 6),
      researchOutpost:!!support.researchOutpost,
      canopyBeacons:!!support.canopyBeacons,
      protectedResearchRoute:!!support.protectedResearchRoute,
      veilLab:!!support.veilLab,
      riverStation:!!support.riverStation,
      bridgeSecured:!!support.bridgeSecured,
      hunterBeacons:!!support.hunterBeacons,
      survivorCamp:!!support.survivorCamp,
      shadowCommand:!!support.shadowCommand,
      packSensors:!!support.packSensors,
      lzDefenses:!!support.lzDefenses,
      stealthArray:!!support.stealthArray,
      stealthBossReduction:clamp(Math.floor(Number(support.stealthBossReduction || 0)), 0, 6),
      villageCommand:!!support.villageCommand,
      searchBeacons:!!support.searchBeacons,
      clinicRelay:!!support.clinicRelay,
      evacCorridor:!!support.evacCorridor,
      bridgeOpen:!!support.bridgeOpen,
      powerGrid:!!support.powerGrid,
      lanternNetwork:!!support.lanternNetwork,
      fortifiedGate:!!support.fortifiedGate,
      safeRoute:!!support.safeRoute,
      routeSpeedMul:clamp(Number(support.routeSpeedMul || 1), 1, 1.12),
      returningCivilians:clamp(Math.floor(Number(support.returningCivilians || 0)), 0, 2),
      damageReduction:clamp(Math.floor(Number(support.damageReduction || 0)), 0, 2),
      civilianDamageMul:clamp(Number(support.civilianDamageMul ?? 1), .65, 1),
      medkitMinimum:clamp(Math.floor(Number(support.medkitMinimum || 0)), 0, 5),
      armorFloor:clamp(Math.floor(Number(support.armorFloor || 0)), 0, 100),
      ammoMinimum:clamp(Math.floor(Number(support.ammoMinimum || 0)), 0, 200),
      rubberAmmoMinimum:clamp(Math.floor(Number(support.rubberAmmoMinimum || 0)), 0, 200),
      tranqMinimum:clamp(Math.floor(Number(support.tranqMinimum || 0)), 0, 50),
      scanPing:clamp(Math.floor(Number(support.scanPing || 0)), 0, 500),
    },
    brief:cleanText(src.brief, 360),
    supportLabel:cleanText(src.supportLabel, 240),
  };
}

function activeLivingWorldMission(session){
  const consequence = normalizeLivingWorldMission(session?.livingWorldMission);
  const level = Number(session?.storyMissionLevel || 0);
  const district = livingWorld.districtForMission(level);
  return session?.launchType === "shared-story" && level >= 1 && level <= livingWorld.PILOT_MAX_MISSION && consequence.enabled && consequence.missionLevel === level && consequence.districtId === district?.id
    ? consequence
    : normalizeLivingWorldMission(null);
}

function livingWorldSettlementSupport(mission, effect){
  const support = effect?.support || {};
  const open = effect?.enabled && (support.safeHouse || support.rangerStation || support.armoryDepot || support.fieldClinic || support.researchPost || support.fieldHospital || support.conservationCamp || support.researchOutpost || support.riverStation || support.shadowCommand || support.villageCommand);
  if(!open) return null;
  const presentations = {
    ancient_temple_finale:{ x:.44, y:.66, type:"ancient_temple_command", label:support.bossWard ? "Ancient Tiger Ward Command" : "Ancient Temple Command" },
    guardian_evacuation_front:{ x:.40, y:.62, type:"guardian_evac_command", label:support.evacCorridor ? "Final Air-Evac Command" : "Guardian Evacuation Command" },
    ancient_guardian_core:{ x:.36, y:.62, type:"ancient_guardian_command", label:support.veilLab ? "Guardian Conservation Command" : "Ancient Guardian Command" },
    phantom_jungle_finale:{ x:.44, y:.66, type:"phantom_jungle_command", label:support.bossWard ? "Phantom Rage Ward Command" : "Phantom Jungle Command" },
    ancient_ruins_corridor:{ x:.40, y:.62, type:"ancient_ruins_command", label:support.evacCorridor ? "Ancient Ruins Air-Evac Command" : "Ancient Ruins Expedition Command" },
    hidden_jungle_frontier:{ x:.38, y:.62, type:"hidden_jungle_command", label:support.veilLab ? "Shadeclaw Conservation Command" : "Hidden Jungle Research Command" },
    royal_fang_citadel:{ x:.44, y:.66, type:"royal_fang_command", label:support.bossWard ? "Tiger King Royal Command" : "Royal Campaign Command" },
    crownpath_exodus:{ x:.38, y:.62, type:"crownpath_command", label:support.evacCorridor ? "Crownpath Evacuation Command" : "Crownpath Caravan Command" },
    kings_reach:{ x:.36, y:.62, type:"kings_reach_command", label:support.veilLab ? "King's Reach Conservation Command" : "King's Reach Evacuation Command" },
    bloodfang_dominion:{ x:.44, y:.66, type:"bloodfang_command", label:support.bossWard ? "Bloodfang Rage Ward Command" : "Bloodfang Research Command" },
    nightveil_frontier:{ x:.68, y:.34, type:"nightveil_command", label:support.stealthArray ? "Nightveil Signal Command" : "Nightveil Base Command" },
    deepwild_research:{ x:.36, y:.62, type:"deepwild_lab", label:support.veilLab ? "Deepwild Conservation Lab" : "Deepwild Research Command" },
    whiteout_descent:{ x:.68, y:.35, type:"whiteout_station", label:support.veilLab ? "Whiteout Weather Station" : "Whiteout Rescue Lodge" },
    stormpeak_summit:{ x:.70, y:.32, type:"shadow_command", label:support.stealthArray ? "Stormpeak Alpha Command" : "Stormpeak Rescue Command" },
    silverpeak_ascent:{ x:.36, y:.62, type:"silverpeak_lodge", label:support.veilLab ? "Silverpeak Wildlife Station" : "Silverpeak Ranger Lodge" },
    tidefang_delta:{ x:.32, y:.68, type:"tidefang_station", label:support.survivorCamp ? "Tidefang Marine Command" : "Tidefang Marine Station" },
    floodplain_lifeline:{ x:.72, y:.34, type:"floodplain_clinic", label:support.survivorCamp ? "Floodplain Lifeline Camp" : "Floodplain Field Clinic" },
    brokenwater_reach:{ x:.34, y:.68, type:"brokenwater_station", label:support.survivorCamp ? "Brokenwater Wildlife Station" : "Brokenwater Rescue Station" },
    crownfall_square:{ x:.52, y:.66, type:"crownfall_command", label:support.bossWard ? "Crownfall Twin Ward Command" : "Crownfall Defense Command" },
    emberfall_ward:{ x:.38, y:.62, type:"emberfall_command", label:support.evacCorridor ? "Emberfall Firebreak Command" : "Emberfall Relief Command" },
    silent_village:{ x:.34, y:.36, type:"silent_command", label:support.evacCorridor ? "Silent Village Evac Command" : "Silent Village Search Command" },
    shadow_basin:{ x:.68, y:.34, type:"shadow_command", label:support.stealthArray ? "Shadow Basin Tracking Command" : "Shadow Basin Forward Command" },
    riverveil_crossing:{ x:.32, y:.68, type:"riverveil_station", label:support.survivorCamp ? "Riverveil Survivor Station" : "Riverveil Rescue Station" },
    veil_canopy:{ x:.36, y:.62, type:"veil_outpost", label:support.veilLab ? "Veil Canopy Field Lab" : "Veil Canopy Research Outpost" },
    crimson_hollow:{ x:.44, y:.66, type:"crimson_camp", label:"Crimson Hollow Conservation Camp" },
    amara_haven:{ x:.72, y:.34, type:"amara_hospital", label:"Amara Haven Field Hospital" },
    bloodroot_passage:{ x:.31, y:.58, type:"bloodroot_clinic", label:support.researchPost ? "Bloodroot Research Clinic" : "Bloodroot Trail Clinic" },
    iron_roar:{ x:.38, y:.64, type:"iron_armory", label:"Iron Roar Armory Depot" },
    jungle_spine:{ x:.34, y:.48, type:"jungle_ranger", label:"Jungle Spine Ranger Station" },
    river_gate:{ x:.27, y:.69, type:"river_safe_house", label:"River Gate Safe House" },
  };
  const view = presentations[effect.districtId] || presentations.river_gate;
  return {
    x:Math.round(Number(mission.world.width || 1200) * view.x),
    y:Math.round(Number(mission.world.height || 1100) * view.y),
    r:88,
    label:view.label,
    type:view.type,
    returningCivilians:Number(support.returningCivilians || 0),
  };
}

function postCampaignMissionDefinition(session){
  const operation = normalizePostCampaignOperation(session?.postCampaignOperation, session?.launchType);
  const type = postCampaign.crisisByLaunchType(session?.launchType);
  if(!operation || !type) return null;
  const base = EXPANDED_SHARED_STORY_MISSIONS[operation.missionLevel] || EXPANDED_SHARED_STORY_MISSIONS[100];
  const players = Math.max(1, Math.min(2, Number(session?.memberIds?.length || 1)));
  const difficulty = postCampaign.difficultyForPlayers(players);
  const response=postCampaign.responseById(operation.responseId||session?.crisisVote?.resolvedOptionId);
  const sx = Number(base.world.width || 4800) / WORLD.width;
  const sy = Number(base.world.height || 2800) / WORLD.height;
  const point = (row)=>Object.freeze({ ...row, x:Math.round(row.x * sx), y:Math.round(row.y * sy) });
  const threat = (row)=>Object.freeze({
    ...row,
    baseX:Math.round(row.baseX * sx),
    baseY:Math.round(row.baseY * sy),
    rangeX:Math.round(row.rangeX * 1.45),
    rangeY:Math.round(row.rangeY * 1.45),
    hpMax:Math.round(Number(row.hpMax || 400) * difficulty.tigerHpMultiplier),
  });
  const civilians = POST_CAMPAIGN_CIVILIANS.slice(0, type.civilians).map(point);
  let tigers = [];
  if(type.id === "escaped_alpha"){
    tigers = [threat({ ...POST_CAMPAIGN_TIGERS[0], id:"crisis_escaped_alpha", name:"Escaped Transport Alpha", type:"Alpha", hpMax:1800, boss:true, capturable:true })];
  }else{
    tigers = POST_CAMPAIGN_TIGERS.slice(0, type.tigers).map(threat);
    if(type.id === "government_raid") tigers.push(...POST_CAMPAIGN_GOVERNMENT.map(threat));
  }
  return {
    ...base,
    level:operation.missionLevel,
    chapter:11,
    chapterName:`${operation.districtName} • ${operation.eventName||type.name}`,
    title:operation.eventName||type.name,
    objective:type.id === "government_raid"
      ? "Rescue every civilian, clear the five tigers and four government response units, then extract."
      : type.objective,
    rescueRequired:type.civilians,
    captureRequired:type.captures,
    captureTargetIds:type.id === "escaped_alpha" ? ["crisis_escaped_alpha"] : [],
    timeLimitMs:Math.round(12 * 60 * 1000 * difficulty.timeMultiplier),
    civilians:Object.freeze(civilians),
    tigers:Object.freeze(tigers),
    checkpoints:Object.freeze([]),
    checkpointsBeforeRescue:false,
    postCampaign:true,
    postCampaignTypeId:type.id,
    postCampaignRunId:operation.runId,
    postCampaignDistrictId:operation.districtId,
    playerCount:players,
    difficultyLabel:difficulty.label,
    tigerDamageMultiplier:difficulty.tigerDamageMultiplier,
    dangerNote:players === 2
      ? `Two-player scaling is active. ${response?`Squad response: ${response.label}. `:""}Enemies have more endurance, but both soldiers can rescue and fight at the same time.`
      : `Solo scaling is active. ${response?`Response plan: ${response.label}. `:""}You can invite one teammate during this crisis without restarting it.`,
  };
}

function missionWithShelter(mission,session){
  if(!mission.rescueRequired||!session?.shelterVersion)return mission;
  const storyPilot=session.launchType==='shared-story'&&mission.level===1;
  const shelter=session.shelterVersion===2?session.shelterSite:storyPilot?civilianRescue.storyShelter(1,mission.world):null;
  if(!shelter)return mission;
  const mapTruthLandmarks=storyPilot?mission.mapTruthLandmarks.map(item=>item.id==='safe_house'?{...item,x:shelter.x,y:shelter.y}:item):mission.mapTruthLandmarks;
  return {...mission,shelter,mapTruthLandmarks,rescueHouse:{x:shelter.x,y:shelter.y+30,r:shelter.r,label:shelter.label}};
}
function placeMissionShelter(mission,session){
  if(!mission.rescueRequired)return null;
  if(session.launchType==='shared-story'&&mission.level===1)return civilianRescue.storyShelter(1,mission.world);
  const scene=mission.expeditionScene;
  const options={
    waterZones:missionSceneWater(mission,session),
    keepouts:[mission.extraction,...mission.spawns,...(mission.checkpoints||[]),...mission.civilians,
      mission.ferry?.from,mission.ferry?.to,
      ...(mission.mapTruthLandmarks||[]).filter(item=>item.required)].filter(Boolean),
    structures:[scene?.shelter,scene?.habitat,...(scene?.homes||[])].filter(Boolean),
  };
  if(mission.convoy?.path?.length){
    for(const [index,p] of mission.convoy.path.slice(1).entries()){
      const from=mission.convoy.path[index];
      const steps=Math.max(1,Math.ceil(distance(from,p)/60));
      for(let step=0;step<=steps;step++)options.keepouts.push({x:from.x+(p.x-from.x)*step/steps,y:from.y+(p.y-from.y)*step/steps,r:64});
    }
  }
  if(!session.expedition&&!['shared-story','monsoon-solo','monsoon-rescue'].includes(session.launchType)){
    const {width,height}=mission.world;
    for(const x of [.28,.54,.81])options.structures.push({x:width*x-68,y:0,w:136,h:height});
    for(const y of [.24,.5,.76])options.structures.push({x:0,y:height*y-68,w:width,h:136});
  }
  const base=rescueHouseFor(mission);
  const anchor={...base,label:/boarding/i.test(base.label||'')?'Extraction Medical Shelter':base.label||'Rescue Shelter'};
  if(session.launchType==='shared-story'){
    const site=civilianRescue.storyShelter(mission.level,mission.world,options);
    if(site)return site;
  }
  return civilianRescue.placeShelter(mission.world,anchor,options);
}

function missionDefinition(session){
  if(session?.expedition)return missionWithShelter(expeditionStore.mission(EXPANDED_SHARED_STORY_MISSIONS[1],session),session);
  const crisis = postCampaignMissionDefinition(session);
  const base = missionWithShelter(crisis || (session?.launchType === "shared-story"
    ? (EXPANDED_SHARED_STORY_MISSIONS[Number(session.storyMissionLevel || 0)] || EXPANDED_SHARED_STORY_MISSIONS[1])
    : (SPECIAL_OPERATION_MISSIONS[normalizeLaunchType(session?.launchType)] || EXPANDED_NIGHT_FANG_MISSION)),session);
  if(crisis)return base;
  const consequence = activeLivingWorldMission(session);
  if(!consequence.enabled || consequence.extraPatrols <= 0) return base;
  const scaleX = Math.max(.55, Number(base.world?.width || 1200) / 1200);
  const scaleY = Math.max(.55, Number(base.world?.height || 1100) / 1100);
  const patrolDefs = LIVING_WORLD_PATROL_DEFS[consequence.districtId] || LIVING_WORLD_PATROL_DEFS.river_gate;
  const patrols = patrolDefs.slice(0, consequence.extraPatrols).map((row)=>({
    ...row,
    baseX:clamp(Math.round(row.baseX * scaleX), 90, Number(base.world.width) - 90),
    baseY:clamp(Math.round(row.baseY * scaleY), 100, Number(base.world.height) - 90),
  }));
  return { ...base, tigers:[...(base.tigers || []), ...patrols] };
}

function missionLimitMs(session){
  return Math.max(60 * 1000, Number(missionDefinition(session).timeLimitMs || MISSION_LIMIT_MS));
}

function randomCode(){
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let out = "";
  for(let i=0; i<6; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function readyLoadoutKey(p,profile){return [p.role,p.rescueTool?.id||'',profile?.equippedWeaponId||''].join(':');}
function readyKey(session,uid){return `live_squad_ready_${session.code}_${uid}`;}
async function invalidateReady(session,uid){if(session?.readyVersion===1)await setState(readyKey(session,uid),{revision:0,key:''});}
async function readyMarkers(session,players){return session.readyVersion===1&&session.status==='waiting'?new Map(await Promise.all(players.map(async p=>[p.userId,await getState(readyKey(session,p.userId))]))):new Map();}
function isReady(session,p,profile,marker,at){return marker?.revision===session.readyRevision&&marker?.key===readyLoadoutKey(p,profile)&&at-p.lastSeenAt<=15000;}
function normalizeSession(raw){
  if(!raw || typeof raw !== "object") return null;
  const code = cleanCode(raw.code);
  const hostId = userIdOf(raw.hostId);
  const memberIds = [...new Set((Array.isArray(raw.memberIds) ? raw.memberIds : []).map(userIdOf).filter(Boolean))].slice(0, 2);
  if(!code || !hostId || !memberIds.includes(hostId)) return null;
  const departedIds = [...new Set((Array.isArray(raw.departedIds) ? raw.departedIds : []).map(userIdOf).filter(Boolean))].filter((id)=>!memberIds.includes(id)).slice(0, 2);
  const pausedBy = {};
  const rawPausedBy = raw.pausedBy && typeof raw.pausedBy === "object" ? raw.pausedBy : {};
  for(const memberId of memberIds){
    const reason = cleanText(rawPausedBy[String(memberId)] || rawPausedBy[memberId], 20).toLowerCase();
    if(reason) pausedBy[String(memberId)] = ["inventory","controls","elite"].includes(reason) ? reason : "shop";
  }
  const activePause = raw.status === "active" && Object.keys(pausedBy).length > 0;
  const requestedStoryMissionLevel = clamp(Math.floor(Number(raw.storyMissionLevel || 0)), 0, 100);
  const requestedLaunchType = normalizeLaunchType(raw.launchType);
  const launchType = requestedLaunchType === "shared-story" && !EXPANDED_SHARED_STORY_MISSIONS[requestedStoryMissionLevel]
    ? "live-squad"
    : requestedLaunchType;
  const postCampaignOperation = normalizePostCampaignOperation(raw.postCampaignOperation, launchType);
  const sessionLike={...raw,launchType,memberIds,hostId,postCampaignOperation};
  return {
    version:2,
    readyVersion:Number(raw.readyVersion)===1?1:0,
    readyRevision:Math.max(1,Math.floor(Number(raw.readyRevision)||1)),
    pendingDeployment:raw.pendingDeployment==='restart'?'restart':'',
    code,
    hostId,
    memberIds,
    departedIds,
    status:["waiting","active","complete","failed","closed"].includes(raw.status) ? raw.status : "waiting",
    createdAt:Math.max(0, Number(raw.createdAt || nowMs())),
    updatedAt:Math.max(0, Number(raw.updatedAt || nowMs())),
    eventDeadline:rescueEvent.isEvent(launchType)?Math.max(0,Number(raw.eventDeadline||0)):0,
    eventStartedAt:rescueEvent.isEvent(launchType)?Math.max(0,Number(raw.eventStartedAt||raw.startedAt||0)):0,
    startedAt:Math.max(0, Number(raw.startedAt || 0)),
    completedAt:Math.max(0, Number(raw.completedAt || 0)),
    pausedAt:activePause ? Math.max(0, Number(raw.pausedAt || nowMs())) : 0,
    pausedBy:activePause ? pausedBy : {},
    failureReason:cleanText(raw.failureReason, 32),
    storyMissionLevel:launchType === "shared-story" ? requestedStoryMissionLevel : 0,
    launchType,
    matchmaking:raw.matchmaking === "public" ? "public" : "private",
    survivalWave:clamp(Math.floor(Number(raw.survivalWave || 1)), 1, 50),
    survivalWavesCleared:clamp(Math.floor(Number(raw.survivalWavesCleared || 0)), 0, 50),
    survivalIntermissionUntil:Math.max(0, Number(raw.survivalIntermissionUntil || 0)),
    livingWorldMission:normalizeLivingWorldMission(raw.livingWorldMission),
    expedition:expedition.isExpedition(launchType)&&raw.expedition?.ownerId===hostId&&Object.hasOwn(expedition.definition(raw.expedition.id)?.routes||{},raw.expedition.route)&&Number.isInteger(raw.expedition.stage)&&raw.expedition.stage>=1&&raw.expedition.stage<=expedition.stageCount(raw.expedition.id)?raw.expedition:null,
    corridorAttempt:cleanText(raw.corridorAttempt,80),
    expeditionBridgeOpen:raw.expeditionBridgeOpen===true,
    expeditionMetricsVersion:raw.expeditionMetricsVersion===1?1:0,
    expeditionPriorKills:Math.max(0,Number(raw.expeditionPriorKills)||0),
    expeditionBoardingAt:Math.max(0,Number(raw.expeditionBoardingAt)||0),
    postCampaignOperation,
    crisisVote:normalizeCrisisVote(raw.crisisVote,sessionLike),
    escortOwners:raw.escortOwners && typeof raw.escortOwners==='object' ? raw.escortOwners : {},
    escortOffer:raw.escortOffer || null,
    escortRevision:Math.max(0,Number(raw.escortRevision||0)),
    debriefVersion:Number(raw.debriefVersion||0),
    missionElapsedMs:Math.max(0,Number(raw.missionElapsedMs||0)),
    missionWipes:Math.max(0,Number(raw.missionWipes||0)),
    missionRestarts:Math.max(0,Number(raw.missionRestarts||0)),
    debriefSurvivalKills:Math.max(0,Number(raw.debriefSurvivalKills||0)),
    encounterVersion:Number(raw.encounterVersion)===2?2:0,
    encounterRunAt:Math.max(0,Number(raw.encounterRunAt)||0),
    packVersion:Number(raw.packVersion)===1?1:0,
    soundVersion:Number(raw.soundVersion)===1?1:0,
    pursuitVersion:Number(raw.pursuitVersion)===1?1:0,
    routeVersion:Number(raw.routeVersion)===1?1:0,
    fieldVersion:Number(raw.fieldVersion)===1?1:0,
    shelterVersion:[1,2].includes(Number(raw.shelterVersion))?Number(raw.shelterVersion):0,
    shelterSite:raw.shelterSite?civilianRescue.shelterAt(raw.shelterSite,cleanText(raw.shelterSite.label||'Rescue Shelter',60)):null,
    fieldLeadRescuedAt:Number.isFinite(raw.fieldLeadRescuedAt)?raw.fieldLeadRescuedAt:null,
    title:expedition.isExpedition(launchType)?(expedition.definition(raw.expedition?.id)?.title||expedition.title):launchType === "shared-story"
      ? `Shared Story Mission ${clamp(Math.floor(Number(raw.storyMissionLevel || 1)), 1, 100)}`
      : (postCampaign.crisisByLaunchType(launchType)?.name || SPECIAL_OPERATION_MISSIONS[launchType]?.title || "Operation Night Fang"),
  };
}

function sessionPaused(session){
  return session?.status === "active" && Number(session?.pausedAt || 0) > 0 && Object.keys(session?.pausedBy || {}).length > 0;
}

function sessionClockNow(session, at=nowMs()){
  return sessionPaused(session) ? Number(session.pausedAt) : at;
}

function optionalFieldSite(session,mission,kind){
  const {width,height}=mission.world;
  const start=mission.spawns[0];
  const water=missionSceneWater(mission,session).map(zone=>({...zone,bridges:[]}));
  const scene=mission.expeditionScene;
  const structures=[...(scene?.homes||[]),scene?.shelter,scene?.habitat].filter(Boolean).map(rect=>({
    x:rect.x+rect.w/2,y:rect.y+rect.h/2,r:Math.max(rect.w,rect.h)/2
  }));
  const occupied=[...mission.spawns,...(mission.checkpoints||[]),...(mission.civilians||[]),...structures,
    ...(mission.mapTruthLandmarks||[]),mission.extraction,rescueHouseFor(mission)].filter(Boolean);
  const directions=kind==='gate'?[0,1,2,3,4,5,6,7]:[4,5,3,6,2,7,1,0];
  let fallback;
  for(const range of [330,490,740,1020]){
    for(const directionIndex of directions){
      const direction=directionIndex*Math.PI/4;
      const x=Math.round(clamp(start.x+Math.cos(direction)*range,160,width-160));
      const y=Math.round(clamp(start.y+Math.sin(direction)*range,160,height-160));
      if(occupied.some(point=>distance(point,{x,y})<Math.max(200,Number(point.r||0)+120)))continue;
      if((water||[]).some(zone=>waterTerrain.overlaps(zone,{x:x-130,y:y-130,w:260,h:260})))continue;
      const site={id:`field_${kind}`,kind,x,y,label:kind==='gate'?'Field Access Gate':'Mission Supply Crate'};
      fallback??=site;
      const steps=Math.ceil(distance(start,site)/32);
      let dry=true;
      for(let step=1;step<steps&&dry;step++){
        const progress=step/steps;
        dry=!waterTerrain.swimming(water,start.x+(x-start.x)*progress,start.y+(y-start.y)*progress);
      }
      if(dry)return site;
    }
  }
  return fallback||null;
}
function squadTrailGates(session,mission){
  if(session.launchType==='shared-story'){
    const gates=missionMapTruth.trailGates(session.storyMissionLevel,mission.world);
    if(gates.length)return gates.map(gate=>{
      const checkpoint=mission.checkpoints?.find(site=>site.id===`truth_${gate.id}`||site.label===gate.label);
      return checkpoint?{...gate,x:checkpoint.x,y:checkpoint.y,checkpointId:checkpoint.id}:gate;
    });
  }
  const habitat=mission.expeditionScene?.habitatGate;
  if(habitat){
    return [{...missionMapTruth.gateGeometry({...habitat,label:'Habitat Gate'}),
      checkpointId:habitat.id,manual:true,alreadyOpen:mission.expeditionScene.stage===3}];
  }
  const site=optionalFieldSite(session,mission,'gate');
  return site?[missionMapTruth.gateGeometry(site)]:[];
}
function squadFieldCrate(session,mission,gates){
  if(session.launchType==='shared-story'&&session.fieldVersion===1){
    return fieldOperations.fixtures(session.storyMissionLevel,mission.world).find(site=>site.kind==='cache');
  }
  return optionalFieldSite(session,{...mission,checkpoints:[...(mission.checkpoints||[]),...gates]},'cache');
}
function trailGateKey(session,gate){
  const suffix=gate.id==='trail_gate'?'':`_${gate.id}`;
  return `live_squad_trail_gate_${session.code}_${session.encounterRunAt||session.createdAt}${suffix}`;
}
async function squadTrailGateStep(session,mission,from,to,now){
  const gates=squadTrailGates(session,mission).filter(gate=>distance(from,gate)<=distance(from,to)+200);
  if(!gates.length)return to;
  const records=await Promise.all(gates.map(gate=>gate.alreadyOpen?{at:0}:getState(trailGateKey(session,gate))));
  let completed;
  for(const [index,gate] of gates.entries()){
    let record=records[index];
    if(!record&&gate.checkpointId){
      completed??=new Set((await memberPlayers(session)).flatMap(player=>player.checkpointIds));
      if(completed.has(gate.checkpointId))record={at:0};
    }
    to=missionMapTruth.trailGateStep(gate,missionMapTruth.trailGateClear(record,now),from,to);
  }
  return to;
}

function newPlayer(user, slot=0){
  const uid = userIdOf(user);
  const role = slot === 0 ? "tracker" : "medic";
  const def = ROLE_DEFS[role];
  const spawn = SPAWNS[slot === 0 ? 0 : 1];
  return {
    version:1,
    userId:uid,
    name:playerName(user),
    slot:slot === 0 ? 0 : 1,
    role,
    x:spawn.x,
    y:spawn.y,
    face:0,
    hp:def.maxHp,
    maxHp:def.maxHp,
    armor:100,
    downed:false,
    livesRemaining:STARTING_LIVES,
    knockdowns:0,
    respawnAt:0,
    bossDamage:0,
    tigerDamage:{},
    ammoMode:"rubber",
    lethalWoundedIds:[],
    rubberSlowUntil:{},
    killSites:{},
    captureSites:{},
    capturedIds:[],
    rescuedIds:[],
    debriefRecruitIds:[],
    securedCivilianIds:[],
    civilianEscorts:{},
    civilianHealing:{},
    rescueTool:rescueTools.create(),
    checkpointIds:[],
    revives:0,
    joinedAt:nowMs(),
    lastSeenAt:nowMs(),
    lastMoveAt:nowMs(),
    moving:false,
    moveX:0,
    moveY:0,
    motionAt:0,
    lastAttackAt:0,
    lastNoiseAt:0,
    lastNoiseX:spawn.x,
    lastNoiseY:spawn.y,
    lastNoiseIntensity:0,
    lastNoiseSource:"",
    lastHazardAt:0,
    lastFireAt:0,
    rewardClaimed:false,
  };
}

function normalizeEncounterReactions(raw){
  return Object.fromEntries(Object.entries(raw||{}).filter(([id,r])=>{
    if(!ALL_COOP_TIGERS.some(t=>t.id===id)||!r||![r.at,r.until,r.cooldownUntil,r.runAt,r.dx,r.dy].every(Number.isFinite)||r.at<0||r.until<=r.at||r.cooldownUntil<r.until||r.runAt<=0)return false;
    const duration=r.kind==='investigate'?6000:['circle','approach'].includes(r.kind)?3000:1600;
    return r.until<=r.at+duration&&r.cooldownUntil<=r.at+14000&&(r.kind!=='investigate'||[r.noiseX,r.noiseY].every(Number.isFinite));
  }).slice(0,32).map(([id,r])=>[id,{at:r.at,until:r.until,cooldownUntil:r.cooldownUntil,runAt:r.runAt,dx:clamp(r.dx,-1,1),dy:clamp(r.dy,-1,1),...(['circle','approach','investigate'].includes(r.kind)?{kind:r.kind}:{}),...(r.kind==='investigate'?{noiseX:r.noiseX,noiseY:r.noiseY}:{})}]));
}
function normalizePlayer(raw, fallbackUser=null, slot=0){
  const base = newPlayer(fallbackUser || raw?.userId, slot);
  const src = raw && typeof raw === "object" ? raw : {};
  const role = roleKey(src.role || base.role);
  const def = ROLE_DEFS[role];
  const maxHp = def.maxHp;
  const hp = clamp(src.hp ?? maxHp, 0, maxHp);
  const tigerDamage = {};
  for(const tiger of ALL_COOP_TIGERS){
    const damage = clamp(src?.tigerDamage?.[tiger.id], 0, Math.max(tiger.hpMax, tiger.hpMax * 20));
    if(damage > 0) tigerDamage[tiger.id] = damage;
  }
  const rubberSlowUntil = {};
  for(const tiger of ALL_COOP_TIGERS){
    const until = Math.max(0, Number(src?.rubberSlowUntil?.[tiger.id] || 0));
    if(until > 0) rubberSlowUntil[tiger.id] = until;
  }
  const killSites = {};
  for(const tiger of ALL_COOP_TIGERS){
    const site = src?.killSites?.[tiger.id];
    if(!site || typeof site !== "object") continue;
    killSites[tiger.id] = {
      x:clamp(site.x, 24, MAX_COOP_WORLD.width - 24),
      y:clamp(site.y, 24, MAX_COOP_WORLD.height - 24),
      killedAt:Math.max(0, Number(site.killedAt || 0)),
    };
  }
  const captureSites = {};
  for(const tiger of ALL_COOP_TIGERS){
    const site = src?.captureSites?.[tiger.id];
    if(!site || typeof site !== "object") continue;
    captureSites[tiger.id] = {
      x:clamp(site.x, 24, MAX_COOP_WORLD.width - 24),
      y:clamp(site.y, 24, MAX_COOP_WORLD.height - 24),
      capturedAt:Math.max(0, Number(site.capturedAt || 0)),
      livery:site.livery==='rescue_equipment'?'rescue_equipment':'',
    };
  }
  return {
    ...base,
    ...src,
    userId:userIdOf(src.userId || fallbackUser),
    name:cleanText(src.name || playerName(fallbackUser), 60),
    slot:Number(src.slot) === 1 ? 1 : 0,
    role,
    x:clamp(src.x ?? base.x, 24, MAX_COOP_WORLD.width - 24),
    y:clamp(src.y ?? base.y, 24, MAX_COOP_WORLD.height - 24),
    face:clamp(src.face, -Math.PI * 4, Math.PI * 4),
    hp,
    maxHp,
    armor:clamp(src.armor ?? 100, 0, 100),
    downed:!!src.downed || hp <= 0,
    livesRemaining:clamp(src.livesRemaining ?? STARTING_LIVES, 0, STARTING_LIVES),
    knockdowns:clamp(src.knockdowns, 0, 999),
    respawnAt:Math.max(0, Number(src.respawnAt || 0)),
    bossDamage:clamp(src.bossDamage, 0, 2000),
    tigerDamage,
    ammoMode:ammoRules.normalizeAmmoMode(src.ammoMode, base.ammoMode) === "rubber" ? "rubber" : "real",
    lethalWoundedIds:[...new Set((Array.isArray(src.lethalWoundedIds) ? src.lethalWoundedIds : []).map((id)=>cleanText(id, 32)).filter((id)=>ALL_COOP_TIGERS.some((t)=>t.id === id)))],
    rubberSlowUntil,
    killSites,
    captureSites,
    encounterReactions:normalizeEncounterReactions(src.encounterReactions),
    routeChoice:missionRoutes.choice(src.routeChoice),
    routePrevented:clamp(Number(src.routePrevented||0),0,999999),
    fieldOps:fieldOperations.normalize(src.fieldOps),
    pursuits:Object.fromEntries(Object.entries(src.pursuits||{}).filter(([id])=>ALL_COOP_TIGERS.some(t=>t.id===id)).slice(0,32).map(([id,s])=>[id,tigerPursuit.normalize(s)]).filter(([,s])=>s)),
    encounterBreaks:Object.fromEntries(Object.entries(src.encounterBreaks||{}).filter(([id,r])=>ALL_COOP_TIGERS.some(t=>t.id===id)&&r&&Number.isFinite(r.at)&&r.at>=0&&Number.isFinite(r.runAt)&&r.runAt>0).slice(0,32).map(([id,r])=>[id,{at:r.at,runAt:r.runAt}])),
    rescuedIds:[...new Set((Array.isArray(src.rescuedIds) ? src.rescuedIds : []).map((id)=>cleanText(id, 24)).filter((id)=>ALL_COOP_CIVILIANS.some((c)=>c.id === id)))],
    debriefRecruitIds:Array.isArray(src.debriefRecruitIds)?[...new Set(src.debriefRecruitIds.map(id=>cleanText(id,24)).filter(id=>ALL_COOP_CIVILIANS.some(c=>c.id===id)))]:null,
    securedCivilianIds:[...new Set((Array.isArray(src.securedCivilianIds) ? src.securedCivilianIds : []).map((id)=>cleanText(id, 24)).filter((id)=>ALL_COOP_CIVILIANS.some((c)=>c.id === id)))],
    civilianEscorts:src.civilianEscorts && typeof src.civilianEscorts === 'object' ? src.civilianEscorts : {},
    civilianHealing:src.civilianHealing && typeof src.civilianHealing === 'object' ? src.civilianHealing : {},
    rescueTool:rescueTools.DEFS[src.rescueTool?.id] ? src.rescueTool : rescueTools.create(),
    expeditionFerryAt:Math.max(0,Number(src.expeditionFerryAt)||0),
    checkpointIds:[...new Set((Array.isArray(src.checkpointIds) ? src.checkpointIds : []).map((id)=>cleanText(id, 32)).filter((id)=>(expedition.checkpointIds.includes(id)||ALL_COOP_CHECKPOINTS.some((checkpoint)=>checkpoint.id === id))))],
    capturedIds:[...new Set((Array.isArray(src.capturedIds) ? src.capturedIds : []).map((id)=>cleanText(id, 32)).filter((id)=>ALL_COOP_TIGERS.some((t)=>t.id === id)))],
    revives:clamp(src.revives, 0, 999),
    joinedAt:Math.max(0, Number(src.joinedAt || base.joinedAt)),
    lastSeenAt:Math.max(0, Number(src.lastSeenAt || base.lastSeenAt)),
    lastMoveAt:Math.max(0, Number(src.lastMoveAt || base.lastMoveAt)),
    moving:!!src.moving && !src.downed && hp > 0,
    moveX:clamp(src.moveX, -1, 1),
    moveY:clamp(src.moveY, -1, 1),
    motionAt:Math.max(0, Number(src.motionAt || 0)),
    lastAttackAt:Math.max(0, Number(src.lastAttackAt || 0)),
    combatSequence:clamp(src.combatSequence,0,Number.MAX_SAFE_INTEGER),
    combatEvents:(Array.isArray(src.combatEvents)?src.combatEvents:[]).slice(-8).map(combatFeel.event).filter(Boolean),
    radioSignal:src.radioSignal && fieldRadio.SIGNALS[src.radioSignal.kind] ? src.radioSignal : null,
    lastTigerImpact:src.lastTigerImpact||null,
    lastTigerContact:src.lastTigerContact||null,
    lastTigerRush:src.lastTigerRush||null,
    pendingTigerAttack:src.pendingTigerAttack || null,
    pinResult:src.pinResult||null,
    tigerPin:src.tigerPin||null,
    tigerHits:Number(src.tigerHits||0),
    lastPinAt:Number(src.lastPinAt||0),
    lastEvasion:src.lastEvasion?.kind==='dodged'?{id:cleanText(src.lastEvasion.id,140),kind:'dodged',at:Math.max(0,Number(src.lastEvasion.at)||0),x:clamp(src.lastEvasion.x,0,MAX_COOP_WORLD.width),y:clamp(src.lastEvasion.y,0,MAX_COOP_WORLD.height)}:null,
    lastHitTigerId:cleanText(src.lastHitTigerId,80),
    lastHitKind:['rubber','tranq'].includes(src.lastHitKind)?src.lastHitKind:'real',
    lastNoiseAt:Math.max(0, Number(src.lastNoiseAt || 0)),
    lastNoiseX:clamp(src.lastNoiseX ?? base.lastNoiseX, 24, MAX_COOP_WORLD.width - 24),
    lastNoiseY:clamp(src.lastNoiseY ?? base.lastNoiseY, 24, MAX_COOP_WORLD.height - 24),
    lastNoiseIntensity:clamp(src.lastNoiseIntensity, 0, 3),
    lastNoiseSource:cleanText(src.lastNoiseSource, 24),
    lastGunshotNoise:src.lastGunshotNoise&&[src.lastGunshotNoise.x,src.lastGunshotNoise.y,src.lastGunshotNoise.at].every(Number.isFinite)?{x:src.lastGunshotNoise.x,y:src.lastGunshotNoise.y,at:src.lastGunshotNoise.at,source:'gunshot'}:null,
    lastHazardAt:Math.max(0, Number(src.lastHazardAt || 0)),
    lastFireAt:Math.max(0, Number(src.lastFireAt || 0)),
    rewardClaimed:!!src.rewardClaimed,
  };
}

function tigerPosition(session, tiger, at=nowMs(), world=missionDefinition(session).world){
  if(!session?.startedAt) return { x:tiger.baseX, y:tiger.baseY };
  const elapsed = Math.max(0, sessionClockNow(session, at) - session.startedAt) / 1000;
  if(session.encounterVersion===2)return tigerEncounters.patrol(tiger,elapsed,world,session.launchType!=='endless-survival');
  return {
    x:clamp(tiger.baseX + Math.cos(elapsed * tiger.speed + tiger.phase) * tiger.rangeX, 70, world.width - 70),
    y:clamp(tiger.baseY + Math.sin(elapsed * tiger.speed * .83 + tiger.phase) * tiger.rangeY, 90, world.height - 80),
  };
}

// Use the existing patrol curve for a look ahead. Do not predict a change in AI.
function patrolTurnHint(session,tiger,position,at,world){
  const ahead=tigerPosition(session,tiger,at+140,world);
  const beyond=tigerPosition(session,tiger,at+340,world);
  const dx=ahead.x-position.x,dy=ahead.y-position.y;
  const nextX=beyond.x-ahead.x,nextY=beyond.y-ahead.y;
  if(Math.hypot(dx,dy)<.9||Math.hypot(nextX,nextY)<.9)return undefined;
  return {heading:Math.atan2(dy,dx),lookHeading:Math.atan2(nextY,nextX)};
}

function tigerSnapshots(session, players, at=nowMs(), includeTurn=false){
  const survivalWave = session?.launchType === "endless-survival" ? clamp(Math.floor(Number(session.survivalWave || 1)), 1, 50) : 1;
  const survivalScale = 1 + (survivalWave - 1) * 0.22;
  const balance = tigerIntelligence.balanceFor({ playerCount:postCampaignSession(session) ? Math.max(1, players.length) : Math.max(2, players.length), mode:session?.launchType === "endless-survival" ? "Survival" : "Co-op", level:session?.storyMissionLevel || session?.postCampaignOperation?.missionLevel || 1 });
  const killSites = players.flatMap((player)=>Object.values(player?.killSites || {})).filter(Boolean);
  const persistentBloodScent = clamp(Number(activeLivingWorldMission(session).bloodScent || 0) / 100, 0, 1);
  const {tigers,world}=missionDefinition(session);
  const previewPatrol=includeTurn&&session.status==="active"&&!sessionPaused(session);
  return tigers.map((baseDef)=>{
    const def = session?.launchType === "endless-survival"
      ? { ...baseDef, hpMax:Math.round(baseDef.hpMax * survivalScale), name:`${baseDef.name} • Wave ${survivalWave}` }
      : baseDef;
    const captured = players.some((player)=>(player?.capturedIds || []).includes(def.id));
    const lethalWounded = players.some((player)=>(player?.lethalWoundedIds || []).includes(def.id));
    const rubberSlowed = players.some((player)=>Number(player?.rubberSlowUntil?.[def.id] || 0) > at);
    let damage = players.reduce((sum, player)=>sum + clamp(player?.tigerDamage?.[def.id], 0, def.hpMax), 0);
    if(session?.launchType === "live-squad" && def.boss && damage <= 0){
      // Keep rooms created by the first V5 release playable after this update.
      damage = players.reduce((sum, player)=>sum + clamp(player?.bossDamage, 0, BOSS_HP_MAX), 0);
    }
    const hp = captured ? 0 : clamp(def.hpMax - damage, 0, def.hpMax);
    const defeated = hp <= 0;
    const killSite = players.map((player)=>player?.killSites?.[def.id]).find(Boolean);
    const captureSite = players.map((player)=>player?.captureSites?.[def.id]).find(Boolean);
    let position = captured && captureSite
      ? { x:Number(captureSite.x), y:Number(captureSite.y) }
      : (defeated && killSite ? { x:Number(killSite.x), y:Number(killSite.y) } : tigerPosition(session, def, at,world));
    const windup=players.map(p=>p.pendingTigerAttack).find(a=>a&&a.tigerId===def.id&&a.runId===`${session.code}:${session.startedAt}`&&at<a.resolveAt+1800);
    const elapsed=Math.max(0,sessionClockNow(session,at)-session.startedAt);
    const pursuit=session.pursuitVersion===1?tigerPursuit.latest(players.map(p=>p.pursuits?.[def.id]),session.encounterRunAt):null;
    const pursuitFrame=pursuit?tigerPursuit.frame(pursuit,elapsed):null;
    if(!defeated&&pursuitFrame)position={x:pursuitFrame.x,y:pursuitFrame.y};
    const reaction=session.encounterVersion===2?tigerEncounters.activeReaction(players.map(p=>p.encounterReactions?.[def.id]),session.encounterRunAt,elapsed):null;
    const breaks=reaction?players.map(p=>p.encounterBreaks?.[def.id]).filter(b=>b?.runAt===session.encounterRunAt&&b.at>=reaction.at).map(b=>b.at):[];
    const breakAt=breaks.length?Math.min(...breaks):null;
    if(!defeated&&!windup&&!pursuit&&reaction){
      const moved=reaction.kind==='investigate'
        ? tigerEncounters.investigationPoint(position,reaction,elapsed,missionDefinition(session).world,breakAt)
        : ['circle','approach'].includes(reaction.kind)
        ? tigerEncounters.packPoint(position,reaction,elapsed,missionDefinition(session).world)
        : tigerEncounters.retreatPoint(position,reaction,elapsed,missionDefinition(session).world);
      position={...position,...moved};
    }
    if(!defeated&&windup&&Number.isFinite(windup.tigerX)&&Number.isFinite(windup.tigerY))position={x:windup.tigerX,y:windup.tigerY};
    const caught=!defeated&&players.map(p=>p.rescueTool?.effect?.caught)
      .find(c=>c?.tigerId===def.id&&c.until>at);
    if(caught)position={x:caught.x,y:caught.y};
    const nearestPlayerDistance = players.filter((player)=>!player.downed).reduce((nearest, player)=>Math.min(nearest, distance(position, player)), Infinity);
    const nearestBloodDistance = killSites.reduce((nearest, site)=>Math.min(nearest, distance(position, site)), Infinity);
    let noiseScore = 0;
    for(const player of players){
      if(!player?.lastNoiseAt || !player?.lastNoiseIntensity) continue;
      const event = tigerIntelligence.noiseEvent({ x:player.lastNoiseX, y:player.lastNoiseY, intensity:player.lastNoiseIntensity, source:player.lastNoiseSource, at:player.lastNoiseAt });
      noiseScore = Math.max(noiseScore, tigerIntelligence.noiseAt(event, position.x, position.y, at));
    }
    const awareness = tigerIntelligence.awarenessFor({
      distance:nearestPlayerDistance,
      detectionRange:(def.boss ? 310 : 250) * balance.detectMul,
      noise:noiseScore,
      bloodScent:Math.max(nearestBloodDistance <= 360 ? 0.82 : 0, persistentBloodScent),
      targetVisible:nearestPlayerDistance <= (def.boss ? 310 : 250) * balance.detectMul,
      enraged:!!def.bloodRage && hp <= def.hpMax * 0.35,
    });
    const turnHint=previewPatrol&&!defeated&&!windup&&!pursuit&&!reaction?patrolTurnHint(session,def,position,at,world):undefined;
    const snapshot = {
      ...def,
      ...position,
      ...(turnHint?{turnHint}:{}),
      hp,
      defeated,
      captured,
      cage:captured,
      cageLivery:captured&&captureSite?.livery==='rescue_equipment'?'rescue_equipment':'',
      capturedAt:captured ? Math.max(0, Number(captureSite?.capturedAt || 0)) : 0,
      lethalWounded,
      rubberSlowed,
      lastRubberHitAt:Math.max(0,...players.filter(p=>p.lastHitTigerId===def.id&&p.lastHitKind==='rubber').map(p=>Number(p.lastAttackAt||0))),
      hitUntil:Math.max(0,...players.filter(p=>p.lastHitTigerId===def.id).map(p=>Number(p.lastAttackAt||0)+320)),
      contact:caught||defeated?null:tigerEncounters.latestContact(players,def.id,session.code+":"+session.startedAt,at),
      rush:caught||defeated?null:tigerEncounters.latestRush(players,def.id,session.code+":"+session.startedAt,at),
      attackWarnings:caught?[]:players.map(p=>p.pendingTigerAttack).filter(a=>a&&a.tigerId===def.id&&a.runId===`${session.code}:${session.startedAt}`&&at<a.resolveAt),
      carcass:defeated && !captured,
      killedAt:defeated && !captured ? Math.max(0, Number(killSite?.killedAt || 0)) : 0,
      bloodScentRadius:defeated && !captured ? 360 : 0,
      awarenessState:awareness.key,
      awarenessLabel:awareness.label,
      awarenessColor:awareness.color,
      awarenessIcon:awareness.icon,
      awarenessScore:awareness.score,
      encounterRetreating:!!position.retreating,
      encounterGuarding:!!position.guarding&&!position.retreating,
      encounterUntil:position.retreating?at+Math.max(0,reaction.until-elapsed):0,
      encounterPackRole:position.packRole||'',
      encounterPackUntil:position.packRole?at+Math.max(0,reaction.until-elapsed):0,
      encounterInvestigating:!!position.investigating,
      encounterSearching:!!position.searching,
      encounterInvestigationUntil:position.investigating?at+Math.max(0,reaction.until-elapsed):0,
      encounterSearchUntil:position.searching?at+Math.max(0,Math.min(reaction.until,breakAt+1200)-elapsed):0,
      pursuitPhase:caught?'held':!defeated?pursuitFrame?.phase||'':'',
      pursuitUntil:caught?caught.until:pursuitFrame?at+Math.max(0,pursuitFrame.phaseUntil-elapsed):0,
      trappedUntil:caught?caught.until:0,
      pursuitBusy:!defeated&&!!pursuit&&pursuit.phase!=='rest',
      pursuitManaged:!!pursuit,
    };
    const cue=tigerEncounters.intent(snapshot,at,{server:true});
    // Ship a compact authoritative state, not duplicated per-frame pose data.
    return {...snapshot,personality:cue.personality,behaviorIntent:{version:1,key:cue.key,observedAt:at}};
  });
}

async function readSession(code){ return normalizeSession(await getState(sessionKey(code))); }
function recordSmokeBreaks(session,player,players,tigers,now){
  if(session.soundVersion!==1)return false;
  let changed=false;
  const elapsed=Math.max(0,sessionClockNow(session,now)-session.startedAt),smokes=players.map(p=>p.rescueTool?.effect).filter(e=>e?.kind==='smoke');
  for(const t of tigers){
    const reaction=tigerEncounters.activeReaction(players.map(p=>p.encounterReactions?.[t.id]),session.encounterRunAt,elapsed);
    if(reaction?.kind!=='investigate'||!tigerEncounters.smokeBreaks(t,{x:reaction.noiseX,y:reaction.noiseY},smokes,now))continue;
    if(players.some(p=>{const b=p.encounterBreaks?.[t.id];return b?.runAt===session.encounterRunAt&&b.at>=reaction.at;}))continue;
    player.encounterBreaks[t.id]={at:elapsed,runAt:session.encounterRunAt};
    changed=true;
  }
  return changed;
}
async function writeSession(session){
  const clean = normalizeSession({ ...session, updatedAt:nowMs() });
  await setState(sessionKey(clean.code), clean);
  return clean;
}
async function readPlayer(code, userId, fallbackUser=null, slot=0){
  const raw = await getState(playerKey(code, userId));
  return normalizePlayer(raw, fallbackUser || userId, slot);
}
async function writePlayer(code, player){
  const clean = normalizePlayer(player, player?.userId, player?.slot || 0);
  await setState(playerKey(code, clean.userId), clean);
  return clean;
}

function ensureLiveSession(session){
  if(!session) throw new Error("Squad room not found.");
  if(nowMs() - session.updatedAt > sessionTtlMs(session)) throw new Error("This squad room expired. Create a new one.");
  if(session.status === "closed") throw new Error("This squad room is closed.");
}

async function createSession(user, opts={}){
  const uid = userIdOf(user);
  if(!uid) throw new Error("Telegram player identity is missing.");
  let code = "";
  for(let i=0; i<8; i++){
    const candidate = randomCode();
    if(!(await readSession(candidate))){ code = candidate; break; }
  }
  if(!code) throw new Error("Could not create a squad code. Try again.");
  const requestedStoryMissionLevel = clamp(Math.floor(Number(opts?.storyMissionLevel || 0)), 0, 100);
  const requestedLaunchType = normalizeLaunchType(opts?.launchType);
  const launchType = requestedLaunchType === "shared-story" && !EXPANDED_SHARED_STORY_MISSIONS[requestedStoryMissionLevel]
    ? "live-squad"
    : requestedLaunchType;
  if(rescueEvent.isEvent(launchType)&&(await rescueSchedule.read()).phase!=="active")throw new Error("Operation: Monsoon Rescue is not open for new runs.");
  const plan=expedition.isExpedition(launchType)?await expeditionStore.prepare(uid,opts,readExpeditionRoom):null;
  const hostProfile = await readCoopProfile(user);
  const storyMissionLevel = launchType === "shared-story" ? requestedStoryMissionLevel : 0;
  const postCampaignOperation = normalizePostCampaignOperation(opts?.postCampaignOperation, launchType);
  if(postCampaignSession({ launchType }) && !postCampaignOperation) throw new Error("This Living World crisis is no longer available. Reopen the command network.");
  if(postCampaignOperation?.eventKind==="rare"){
    const currentCycle=postCampaign.cycleKey(nowMs());
    const currentRare=postCampaign.rareEventForCycle(livingWorld.DISTRICTS,hostProfile.livingWorld,currentCycle);
    if(!currentRare||currentRare.id!==postCampaignOperation.eventId)throw new Error("That rare event expired. Reopen the command network.");
  }
  if(postCampaignOperation?.eventKind==="emergency"){
    const currentCycle=postCampaign.cycleKey(nowMs()),eventCycle=Number(postCampaignOperation.cycle||0);
    if(currentCycle<eventCycle||currentCycle>eventCycle+2)throw new Error("That spreading emergency expired. Reopen the command network.");
  }
  let session = await writeSession({
    code,
    hostId:uid,
    memberIds:[uid],
    status:"waiting",
    createdAt:nowMs(),
    updatedAt:nowMs(),
    startedAt:0,
    completedAt:0,
    storyMissionLevel,
    launchType,
    matchmaking:opts?.matchmaking === "public" ? "public" : "private",
    readyVersion:plan||opts.readyCheck===true?1:0,readyRevision:1,
    expedition:plan?{id:plan.expeditionId,runId:plan.run.id,ownerId:uid,stage:plan.run.stage,route:plan.run.route,cargo:plan.run.cargo||null,safeWorkers:plan.run.results.find(r=>r.stage===1)?.evacuees||[]}:null,
    postCampaignOperation,
    crisisVote:postCampaignSession({launchType})?normalizeCrisisVote(null,{launchType,memberIds:[uid],hostId:uid,postCampaignOperation}):null,
    livingWorldMission:launchType === "shared-story" && storyMissionLevel <= livingWorld.PILOT_MAX_MISSION
      ? livingWorld.missionConsequences(hostProfile.livingWorld, storyMissionLevel, { playerCount:2 })
      : null,
  });
  await writePlayer(code, newPlayer(user, 0));
  await writeCoopProfile(hostProfile, user);
  if(plan&&!await expeditionStore.attach(uid,plan,code)){
    await writeSession({...session,status:'closed'});
    throw Error('An expedition stage was opened on another device. Refresh Rescue Mode.');
  }
  if(plan)await expeditionStore.remember(session,uid);
  return session;
}

async function readExpeditionRoom(code){
  const room=await readSession(code);
  return room?.status!=='closed'&&nowMs()-Number(room?.updatedAt||0)<=sessionTtlMs(room)?room:null;
}

async function expeditionStatus(user,expeditionId='river-gate',ownOnly=false){
  if(!expedition.definition(expeditionId))throw Error('Choose an available rescue expedition.');
  const uid=userIdOf(user),own=await expeditionStore.read(uid,expeditionId);
  if(own)await require('./expedition-mastery-store').creditRun(own);
  const reference=!ownOnly&&await expeditionStore.membership(uid,expeditionId);
  if(reference&&reference.ownerId!==uid){
    const shared=await expeditionStore.read(reference.ownerId,expeditionId);
    const room=await readExpeditionRoom(reference.code);
    const stillMember=!reference.left&&room?.memberIds.includes(uid)&&room.expedition?.runId===reference.runId&&shared?.roomCode===room.code;
    const recorded=shared?.results.some(row=>row.team?.some(actor=>actor.userId===uid));
    if(shared?.id===reference.runId&&(stillMember||recorded)){
      await require('./expedition-mastery-store').creditRun(shared);
      return {...shared,shared:true,captainName:room? (await readPlayer(room.code,room.hostId)).name:'Your captain',
        roomCode:stillMember?room.code:'',roomStatus:stillMember?room.status:'',report:expeditionReport(shared)};
    }
  }
  if(!own)return null;
  const room=own.roomCode&&await readExpeditionRoom(own.roomCode);
  return {...own,roomCode:room?.code||'',roomStatus:room?.status||'',report:expeditionReport(own)};
}

function expeditionReport(run){
  if(!run||run.stage!==expedition.stageCount(run.expeditionId)+1)return null;
  const team=new Map();
  for(const row of run.results)for(const actor of row.team||[])team.set(actor.userId,actor);
  return {expeditionId:run.expeditionId||'river-gate',title:expedition.definition(run.expeditionId).title,route:run.route,
    artworkComplete:run.results.every(row=>Array.isArray(row.team)),stages:run.results.length,rescued:[...new Set(run.results.flatMap(r=>r.survivors||[]))],cargoReleased:run.results.flatMap(r=>r.cargoReleased||[]),
    captures:run.results.reduce((total,row)=>total+row.captures,0),kills:run.results.reduce((total,row)=>total+row.kills,0),
    team:[...team.values()]};
}

async function joinSession(codeValue,user){
  const room=await readSession(cleanCode(codeValue));
  if(!room?.expedition)return joinSessionUnlocked(codeValue,user);
  return expeditionStore.withRoomLock(room.code,()=>joinSessionUnlocked(codeValue,user));
}

async function joinSessionUnlocked(codeValue, user){
  const code = cleanCode(codeValue);
  const uid = userIdOf(user);
  const session = await readSession(code);
  ensureLiveSession(session);
  if(expedition.isSolo(session.launchType)&&!session.memberIds.includes(uid))throw Error('This is a Solo expedition stage.');
  await writeCoopProfile(await readCoopProfile(user), user);
  const returningMember = session.departedIds.includes(uid);
  if(rescueEvent.isEvent(session.launchType)&&session.status==="waiting"&&!session.memberIds.includes(uid)&&(await rescueSchedule.read()).phase!=="active")throw Error("The rescue event is paused or closed.");
  const canDropIn = postCampaignSession(session) && session.status === "active" && session.memberIds.length < 2;
  if(session.status !== "waiting" && !session.memberIds.includes(uid) && !returningMember && !canDropIn && !(session.status === "failed" && session.failureReason === "teammate_left")) throw new Error("This mission already started.");
  if(!session.memberIds.includes(uid)){
    if(session.launchType==="monsoon-solo")throw new Error("This is a Solo event run. Create a Squad event run to invite a teammate.");
    if(session.memberIds.length >= 2) throw new Error("This squad already has two players.");
    session.memberIds.push(uid);
    session.readyRevision++;
    session.departedIds = session.departedIds.filter((id)=>id !== uid);
    if(postCampaignSession(session)&&session.status==="waiting"){
      session.crisisVote=normalizeCrisisVote(session.crisisVote,session);
      session.crisisVote.resolvedOptionId="";
      session.crisisVote.resolvedAt=0;
      session.crisisVote.resolvedBy="";
      if(session.postCampaignOperation)session.postCampaignOperation.responseId="";
    }
    await writeSession(session);
    const teammateId = session.memberIds.find((id)=>id !== uid);
    const teammate = await readPlayer(code, teammateId, teammateId, 0);
    const slot = teammate.slot === 0 ? 1 : 0;
    const player = returningMember ? await readPlayer(code, uid, user, slot) : newPlayer(user, slot);
    player.slot = slot;
    player.name = playerName(user);
    player.lastSeenAt = nowMs();
    if(canDropIn){
      const mission = missionDefinition(session);
      const spawn = mission.spawns[slot] || mission.spawns[0];
      player.x = spawn.x;
      player.y = spawn.y;
      player.hp = ROLE_DEFS[player.role].maxHp;
      player.maxHp = ROLE_DEFS[player.role].maxHp;
      player.armor = 100;
      player.downed = false;
      player.livesRemaining = STARTING_LIVES;
      player.rewardClaimed = false;
    }
    await writePlayer(code, player);
  }else{
    const slot = session.memberIds.indexOf(uid);
    const player = await readPlayer(code, uid, user, slot);
    player.name = playerName(user);
    player.lastSeenAt = nowMs();
    await writePlayer(code, player);
  }
  const joined=await readSession(code);
  if(joined.expedition)await expeditionStore.remember(joined,uid);
  return joined;
}

async function matchEntryVacant(entry){
  if(!entry||Number(entry.expiresAt)<nowMs())return true;
  const room=await readSession(entry.code);if(!room||room.status!=='waiting'||room.memberIds.length!==1)return true;
  const host=await readPlayer(room.code,room.hostId);return nowMs()-host.lastSeenAt>15000;
}
async function refreshWaitingMatch(session,uid,now){
  if(session.readyVersion!==1||session.matchmaking!=='public'||session.status!=='waiting'||session.memberIds.length!==1||session.hostId!==uid)return;
  const stampKey=`live_squad_match_refresh_${session.code}`,stamp=await getState(stampKey);if(now-Number(stamp?.at||0)<30000||!await compareAndSetState(stampKey,stamp,{at:now},7200))return;
  const bucket=Math.floor(now/MATCH_QUEUE_BUCKET_MS),entry={code:session.code,hostId:uid,launchType:session.launchType,storyMissionLevel:session.storyMissionLevel,createdAt:session.createdAt,expiresAt:now+MATCH_QUEUE_BUCKET_MS*2};
  for(let lane=0;lane<MATCH_QUEUE_LANES;lane++){
    const key=matchQueueKey(session.launchType,session.storyMissionLevel,bucket,lane,1),old=await getState(key);
    if((old?.code===session.code||await matchEntryVacant(old))&&await compareAndSetState(key,old,entry,7200))break;
  }

}

async function quickMatch(user, opts={}){
  const uid = userIdOf(user);
  if(!uid) throw new Error("Telegram player identity is missing.");
  if(rescueEvent.isEvent(opts?.launchType)){if(opts.launchType!=="monsoon-rescue")throw Error("Solo events do not use matchmaking.");if((await rescueSchedule.read()).phase!=="active")throw Error("The rescue event is paused or closed.");}
  const requestedStoryMissionLevel = clamp(Math.floor(Number(opts?.storyMissionLevel || 0)), 0, 100);
  const requestedLaunchType = normalizeLaunchType(opts?.launchType);
  const launchType = requestedLaunchType === "shared-story" && !EXPANDED_SHARED_STORY_MISSIONS[requestedStoryMissionLevel]
    ? "live-squad"
    : requestedLaunchType;
  const storyMissionLevel = launchType === "shared-story" ? requestedStoryMissionLevel : 0;
  const bucketNow = Math.floor(nowMs() / MATCH_QUEUE_BUCKET_MS);

  async function joinWaitingEntry(entry){
    if(!entry || Number(entry.expiresAt || 0) < nowMs() || userIdOf(entry.hostId) === uid) return null;
    if(normalizeLaunchType(entry.launchType) !== launchType || Number(entry.storyMissionLevel || 0) !== storyMissionLevel) return null;
    const waiting = await readSession(entry.code);
    if(!waiting || waiting.status !== "waiting" || waiting.memberIds.length !== 1 || waiting.memberIds.includes(uid)) return null;
    if(waiting.readyVersion!==(opts.readyCheck===true?1:0))return null;
    const host=await readPlayer(waiting.code,waiting.hostId);if(nowMs()-host.lastSeenAt>15000)return null;
    const reserved = await setStateIfAbsent(`live_squad_match_claim_${waiting.code}_${waiting.readyRevision}`, { userId:uid, claimedAt:nowMs() });
    if(!reserved) return null;
    try{ return await joinSession(waiting.code, user); }catch(error){ return null; }
  }

  for(const bucket of [bucketNow, bucketNow - 1]){
    for(let lane=0; lane<MATCH_QUEUE_LANES; lane++){
      const joined = await joinWaitingEntry(await getState(matchQueueKey(launchType, storyMissionLevel, bucket, lane,opts.readyCheck===true?1:0)));
      if(joined) return joined;
    }
  }

  const created = await createSession(user, { launchType, storyMissionLevel, matchmaking:"public",readyCheck:opts.readyCheck===true });
  const queueEntry = {
    code:created.code,
    hostId:uid,
    launchType,
    storyMissionLevel,
    createdAt:nowMs(),
    expiresAt:nowMs() + MATCH_QUEUE_BUCKET_MS * 2,
  };
  for(let lane=0; lane<MATCH_QUEUE_LANES; lane++){
    const key = matchQueueKey(launchType, storyMissionLevel, bucketNow, lane,opts.readyCheck===true?1:0);
    const existing=await getState(key);
    if(await matchEntryVacant(existing)&&await compareAndSetState(key,existing,queueEntry,7200))return created;
    const joined = await joinWaitingEntry(await getState(key));
    if(joined){
      await closeSession(created, user);
      return joined;
    }
  }
  await closeSession(created, user);
  throw new Error("Quick Match is busy right now. Please try again in a moment.");
}

function shelterKey(session){
  return `live_squad_shelter_${session.code}_${session.encounterRunAt}`;
}
function shelterClock(session,at=nowMs()){
  const until=['failed','complete'].includes(session.status)&&session.completedAt?session.completedAt:sessionClockNow(session,at);
  return Math.max(0,until-session.startedAt);
}
async function shelterHandoffs(session){
  return session.shelterVersion>0&&session.status!=='waiting'?await getState(shelterKey(session)):null;
}
function applyShelterHandoffs(player,events,clock,session){
  if(!events)return player;
  for(const [id,event] of Object.entries(events)){
    const owner=session.memberIds.includes(event.userId)?event.userId:escortOwnerId(session,id);
    if(owner!==player.userId)continue;
    if(!player.rescuedIds.includes(id))player.rescuedIds.push(id);
    const escort=player.civilianEscorts[id]||{};
    player.civilianEscorts[id]={...escort,shelterHandoff:event};
    if(clock>=event.at+event.duration&&!player.securedCivilianIds.includes(id))player.securedCivilianIds.push(id);
  }
  return player;
}
function trapCatchKey(session,player){
  return `live_squad_trap_catch_${session.code}_${player.userId}_${player.rescueTool.effect.placedAt}`;
}
async function resolveFieldTraps(session,players,threats,now){
  let changed=false;
  for(const player of players){
    const trap=player.rescueTool?.effect;
    if(trap?.kind!=='trap'||trap.until<=now||trap.caught)continue;
    const tiger=threats.find(row=>!row.defeated&&row.faction!=='government'&&!row.trappedUntil&&distance(row,trap)<=trap.r);
    if(!tiger)continue;
    const catchEvent={tigerId:tiger.id,x:tiger.x,y:tiger.y,at:now,until:Math.min(trap.until,now+rescueTools.DEFS.trap.hold)};
    const key=trapCatchKey(session,player);
    trap.caught=await setStateIfAbsent(key,catchEvent)?catchEvent:await getState(key);
    if(trap.caught){tiger.trappedUntil=trap.caught.until;changed=true;}
  }
  return changed;
}
async function memberPlayers(session){
  const [players,events]=await Promise.all([
    Promise.all(session.memberIds.map((uid,slot)=>readPlayer(session.code,uid,uid,slot))),
    shelterHandoffs(session),
  ]);
  const clock=shelterClock(session);
  const now=nowMs();
  await Promise.all(players.filter(p=>p.rescueTool?.effect?.kind==='trap'&&p.rescueTool.effect.until>now).map(async p=>{
    p.rescueTool.effect.caught=await getState(trapCatchKey(session,p));
  }));
  return players.map(player=>applyShelterHandoffs(player,events,clock,session));
}
// Confirmed handoffs use a separate durable counter so gear writes and reward
// claims cannot overwrite rescue credit. The per-civilian receipt survives retries.
async function recordShelterRescues(session,player){
  if(session.shelterVersion!==2||!player)return undefined;
  const receipts=player.securedCivilianIds.flatMap(id=>{
    const event=player.civilianEscorts[id]?.shelterHandoff;
    return event?.creditKey&&event.userId===player.userId?[event.creditKey]:[];
  });
  if(!receipts.length)return undefined;
  const key=shelterStatsKey(player.userId);
  for(let retry=0;retry<6;retry++){
    const before=await getState(key);
    const seen=new Set(before?.receipts||[]);
    const fresh=receipts.filter(id=>!seen.has(id));
    if(!fresh.length)return before;
    const next={count:Number(before?.count||0)+fresh.length,receipts:[...seen,...fresh].slice(-2048)};
    if(await compareAndSetState(key,before,next))return next;
  }
  return undefined;
}
function shelterLeadTime(session,players,civilians){
  if(session.fieldLeadRescuedAt!==null||!session.shelterVersion)return session.fieldLeadRescuedAt;
  const lead=fieldOperations.lead(session.storyMissionLevel,civilians);
  if(!lead)return null;
  for(const player of players){
    if(!player.securedCivilianIds.includes(lead.id))continue;
    const event=player.civilianEscorts[lead.id]?.shelterHandoff;
    if(event)return event.at+event.duration;
  }
  return null;
}
async function admitShelterFollowers(session,mission,user,slot){
  const site=mission.shelter,key=shelterKey(session),uid=userIdOf(user);
  for(let attempt=0;attempt<6;attempt++){
    const [latest,before,player]=await Promise.all([readSession(session.code),getState(key),readPlayer(session.code,uid,user,slot)]);
    if(latest?.encounterRunAt!==session.encounterRunAt||latest.status!=='active'||sessionPaused(latest)||player.downed||!latest.memberIds.includes(uid)){
      throw Error('The shelter handoff needs an active mission and a standing soldier.');
    }
    if(!civilianRescue.nearShelterDoor(site,player,24))throw Error('Bring your civilians to the marked shelter doorway first.');
    if(mission.ferry){
      const transit=await ferryState(latest);
      if(!transit||player.expeditionFerryAt!==transit.at)throw Error('Bring your civilians across on the ferry before the medic handoff.');
    }
    if(latest.expedition){
      const treatment=(mission.checkpoints||[]).find(checkpoint=>checkpoint.requiresParty||['exp_triage','fv_stabilize'].includes(checkpoint.id));
      if(treatment&&!(await memberPlayers(latest)).some(member=>member.checkpointIds.includes(treatment.id))){
        throw Error('Complete the marked treatment objective before handing civilians to the medic.');
      }
    }
    const following=mission.civilians.filter(c=>
      player.rescuedIds.includes(c.id)&&!player.securedCivilianIds.includes(c.id)&&!before?.[c.id]&&
      (!escortOwnerId(latest,c.id)||escortOwnerId(latest,c.id)===uid));
    if(!following.length)throw Error('No civilians are following you right now.');
    const ready=following.filter(c=>civilianRescue.nearShelterDoor(site,player.civilianEscorts[c.id],24));
    if(!ready.length)throw Error('Wait for a following civilian to reach the shelter doorway.');
    const next={...before},elapsed=shelterClock(latest);
    let receiveAfter=Math.max(0,...Object.values(next).map(event=>event.at+event.duration+550));
    for(const civilian of ready){
      const escort=player.civilianEscorts[civilian.id],id=civilian.id;
      const slot=mission.civilians.findIndex(c=>c.id===id);
      const healed=Number(player.civilianHealing[id]||0)>=45;
      next[id]={...civilianRescue.shelterHandoff(site,{...escort,injured:civilian.injured&&!healed},elapsed,slot,receiveAfter),userId:uid,creditKey:`${session.code}:${session.encounterRunAt}:${id}`};
      receiveAfter=next[id].at+next[id].duration+550;
    }
    if(await compareAndSetState(key,before,next))return latest;
  }
  throw Error('The shelter is receiving another group. Try again.');
}

function sessionDerived(session, players, at=nowMs(), includeTurn=false){
  const mission = missionDefinition(session);
  const missionCivilianIds = new Set(mission.civilians.map((civilian)=>civilian.id));
  const rescuedIds = [...new Set(players.flatMap((p)=>p.rescuedIds || []))]
    .filter((id)=>missionCivilianIds.has(id));
  const securedCivilianIds = [...new Set(players.flatMap((p)=>p.securedCivilianIds || []))]
    .filter((id)=>missionCivilianIds.has(id) && rescuedIds.includes(id));
  const missionTigerIds = new Set(mission.tigers.map((tiger)=>tiger.id));
  const capturedIds = [...new Set(players.flatMap((p)=>p.capturedIds || []))]
    .filter((id)=>missionTigerIds.has(id));
  const tigers = tigerSnapshots(session, players, at,includeTurn);
  const boss = tigers.find((t)=>t.boss && !t.defeated) || tigers.find((t)=>t.boss) || tigers[tigers.length - 1];
  const bossHpMax = Math.max(1, Number(boss?.hpMax || BOSS_HP_MAX));
  const bossDamage = clamp(bossHpMax - Number(boss?.hp || 0), 0, bossHpMax);
  const bossHp = Number(boss?.hp || 0);
  const onlineIds = players.filter((p)=>at - p.lastSeenAt <= 15000).map((p)=>p.userId);
  const extractionReadyIds = players
    .filter((p)=>!p.downed && distance(p, mission.extraction) <= mission.extraction.r)
    .map((p)=>p.userId);
  const allTigersCleared = tigers.every((t)=>t.defeated);
  const tigerKills = tigers.filter((t)=>t.defeated && !t.captured).length;
  const aggressionPerKill = Number.isFinite(Number(mission.aggressionPerKill))
    ? Math.max(0, Number(mission.aggressionPerKill))
    : 2;
  const livingWorldEffect = activeLivingWorldMission(session);
  const bloodRageActive = !!boss?.bloodRage && !boss.defeated && Number(boss.hp || 0) <= Number(boss.hpMax || 1) * 0.35;
  const bloodRageDamage = bloodRageActive ? Math.max(0, 6 - Number(livingWorldEffect.support?.bossRageReduction || 0)) : 0;
  const stealthBossReduction = boss?.boss && !boss.defeated ? Math.max(0, Number(livingWorldEffect.support?.stealthBossReduction || 0)) : 0;
  const aggressionBonus = Math.max(0, Math.max(0, Number(mission.hazardDamageBonus || 0))
    + tigerKills * aggressionPerKill
    + bloodRageDamage
    + Math.max(0, Number(livingWorldEffect.damageBonus || 0))
    - stealthBossReduction);
  const legacyBossOnlyRoom = session.launchType === "live-squad" && players.every((p)=>Object.keys(p?.tigerDamage || {}).length === 0) && players.some((p)=>Number(p?.bossDamage || 0) > 0);
  const captureRequired = Math.max(0, Number(mission.captureRequired || 0));
  const captureTargetIds = (mission.captureTargetIds || []).filter((id)=>missionTigerIds.has(id));
  const captureTargetsReady = captureTargetIds.length === 0
    ? capturedIds.length >= captureRequired
    : captureTargetIds.every((id)=>capturedIds.includes(id));
  const checkpoints = mission.checkpoints || [];
  const checkpointCompletedIds = checkpoints
    .filter(checkpoint=>checkpoint.manual
      ? players.some(player=>player.checkpointIds.includes(checkpoint.id))
      : players.length === session.memberIds.length && players.every(player=>player.checkpointIds.includes(checkpoint.id)))
    .map((checkpoint)=>checkpoint.id);
  const checkpointsReady = checkpointCompletedIds.length >= checkpoints.length;
  const ferryReady=!mission.ferry||players.every(p=>p.expeditionFerryAt>0);
  const objectivesReady = ferryReady && securedCivilianIds.length >= mission.rescueRequired && captureTargetsReady && checkpointsReady && (allTigersCleared || legacyBossOnlyRoom);
  const squadWiped = players.length === session.memberIds.length && players.every((p)=>p.downed && Number(p.respawnAt || 0) <= 0 && Number(p.livesRemaining || 0) <= 0);
  return { rescuedIds, securedCivilianIds, capturedIds, checkpointCompletedIds, checkpointsReady, bossDamage, bossHp, boss, tigers, tigerKills, aggressionPerKill, aggressionBonus, bloodRageActive, onlineIds, extractionReadyIds, objectivesReady, allTigersCleared, squadWiped };
}

function rescueHouseFor(mission){
  if(mission.rescueHouse)return mission.rescueHouse;
  const extraction = mission.extraction;
  if(mission.liveRescueEvent){const bank=waterTerrain.banks(mission.waterZones[0],extraction.x-230);return {x:extraction.x-230,y:bank.top-135,r:105,label:"Riverside Rescue House"};}
  const offset = Math.max(170, Number(extraction.r || 90) + 95);
  return {
    x:clamp(Number(extraction.x || 0) - offset, 120, Number(mission.world.width || 1200) - 120),
    y:clamp(Number(extraction.y || 0), 120, Number(mission.world.height || 1100) - 120),
    r:105,
    label:"Rescue House",
  };
}

function escortOwnerId(session,id){const owner=session.escortOwners?.[id];return Number(owner?.userId||owner||0);}
function syncEscortOwnership(session,player){
  for(const [id,entry] of Object.entries(session.escortOwners||{})){
    if(escortOwnerId(session,id)!==player.userId)continue;
    if(!player.rescuedIds.includes(id))player.rescuedIds.push(id);
    if(!player.civilianEscorts[id] && Number.isFinite(entry.x))player.civilianEscorts[id]=civilianRescue.start(entry,player,nowMs());
  }
}
function civilianOwner(session,players,id){
  const assigned=escortOwnerId(session,id);
  return players.find(p=>assigned ? p.userId===assigned : (p.rescuedIds||[]).includes(id));
}
function civilianSnapshots(session, players, rescuedIds, securedCivilianIds){
  const mission = missionDefinition(session);
  const rescueHouse = rescueHouseFor(mission);
  return mission.civilians.map((civilian, index)=>{
    const hpMax=100,hp=Math.min(hpMax,(civilian.injured?55:100)+players.reduce((sum,p)=>sum+Math.max(0,Number(p.civilianHealing?.[civilian.id]||0)),0));
    civilian={...civilian,hp,hpMax,injured:hp<hpMax};
    const owner = civilianOwner(session,players,civilian.id);
    if(!owner) return { ...civilian, following:false, followingUserId:0, secured:false };
    const row = Math.floor(index / 2);
    const side = index % 2 === 0 ? -1 : 1;
    const secured = securedCivilianIds.includes(civilian.id);
    const escort = owner.civilianEscorts?.[civilian.id];
    const handoff=mission.shelter?escort?.shelterHandoff:null;
    const handoffFrame=handoff&&civilianRescue.shelterHandoffFrame(handoff,shelterClock(session));
    return {
      ...civilian,
      x:handoffFrame ? handoffFrame.x : secured ? rescueHouse.x : (Number.isFinite(escort?.x) ? escort.x : clamp(Number(owner.x || 0) + side * (38 + row * 8), 24, mission.world.width - 24)),
      y:handoffFrame ? handoffFrame.y : secured ? rescueHouse.y + 42 : (Number.isFinite(escort?.y) ? escort.y : clamp(Number(owner.y || 0) + 42 + row * 30, 24, mission.world.height - 24)),
      rescueArrival:secured ? escort?.arrival || null : null,
      ...(handoff?{shelterHandoff:handoff}:{}),
      rescueAssistAt:secured ? 0 : Number(escort?.rescueAssistAt||0),
      following:!secured&&!handoff,
      followingUserId:owner.userId,
      escortOwnerDown:owner.downed,
      secured,
      rescued:rescuedIds.includes(civilian.id),
    };
  });
}

async function maybeFinishSession(session, players){
  if(session.status !== "active") return session;
  const now = nowMs();
  if(sessionPaused(session)){
    const onlinePausedIds = Object.keys(session.pausedBy || {}).filter((id)=>{
      const player = players.find((row)=>String(row.userId) === String(id));
      return player && now - Number(player.lastSeenAt || 0) <= 30000;
    });
    if(onlinePausedIds.length !== Object.keys(session.pausedBy || {}).length){
      const nextPausedBy = {};
      for(const id of onlinePausedIds) nextPausedBy[id] = session.pausedBy[id];
      session.pausedBy = nextPausedBy;
      if(!onlinePausedIds.length){
        const pausedFor = Math.max(0, now - Number(session.pausedAt || now));
        session.startedAt += pausedFor;
        session.pausedAt = 0;
        for(const player of players){
          if(Number(player.respawnAt || 0) > 0){
            player.respawnAt += pausedFor;
            await writePlayer(session.code, player);
          }
        }
      }
      session = await writeSession(session);
    }
    if(sessionPaused(session)) return session;
  }
  if(now - session.startedAt > missionLimitMs(session)){
    session.status = "failed";
    session.failureReason = "timeout";
    session.completedAt = now;
    return writeSession(session);
  }
  const derived = sessionDerived(session, players, now);
  if(rescueEvent.isEvent(session.launchType)&&(missionDefinition(session).captureTargetIds||[]).some(id=>derived.tigers.some(t=>t.id===id&&t.defeated&&!t.captured))){session.status="failed";session.failureReason="required_capture_lost";session.completedAt=now;return writeSession(session);}
  if(derived.squadWiped){
    session.missionWipes=Number(session.missionWipes||0)+1;
    session.status = "failed";
    session.failureReason = "squad_wipe";
    session.completedAt = now;
    return writeSession(session);
  }
  if(session.launchType === "endless-survival"){
    const wave = clamp(Math.floor(Number(session.survivalWave || 1)), 1, 50);
    if(derived.allTigersCleared){
      if(Number(session.survivalWavesCleared || 0) < wave){
        session.survivalWavesCleared = wave;
        session.survivalIntermissionUntil = now + 12000;
        session = await writeSession(session);
      }
      const canExtract = Number(session.survivalWavesCleared || 0) >= 3
        && derived.onlineIds.length === session.memberIds.length
        && derived.extractionReadyIds.length === session.memberIds.length;
      if(canExtract){
        session.status = "complete";
        session.completedAt = now;
        return writeSession(session);
      }
      if(now >= Number(session.survivalIntermissionUntil || 0)){
        session.debriefSurvivalKills=Number(session.debriefSurvivalKills||0)+derived.tigerKills;
        session.survivalWave = clamp(wave + 1, 1, 50);
        session.survivalIntermissionUntil = 0;
        for(const player of players){
          player.bossDamage = 0;
          player.tigerDamage = {};
          player.ammoMode = "real";
          player.lethalWoundedIds = [];
          player.rubberSlowUntil = {};
          player.killSites = {};
          player.captureSites = {};
          player.capturedIds = [];
          await writePlayer(session.code, player);
        }
        return writeSession(session);
      }
      return session;
    }
    if(Number(session.survivalIntermissionUntil || 0) > 0){
      session.survivalIntermissionUntil = 0;
      return writeSession(session);
    }
    return session;
  }
  const squadAtExtraction=derived.onlineIds.length===session.memberIds.length &&
    derived.extractionReadyIds.length===session.memberIds.length;
  const convoy=await convoyState(session,players,derived,now);
  const canExtract=derived.objectivesReady&&squadAtExtraction&&(!convoy||convoy.arrived);
  if(session.expedition&&expedition.isFinal(session.expedition.id,session.expedition.stage)){
    const canBoard=squadAtExtraction&&derived.securedCivilianIds.length>=missionDefinition(session).rescueRequired&&(!['mountain-sos','wildlife-corridor'].includes(session.expedition.id)||derived.objectivesReady);
    if(!canBoard&&session.expeditionBoardingAt){
      return writeSession({...session,expeditionBoardingAt:0});
    }
    if(canBoard&&!session.expeditionBoardingAt){
      return writeSession({...session,expeditionBoardingAt:now});
    }
    if(now-session.expeditionBoardingAt<expedition.holdMs)return session;
  }
  if(canExtract){
    session.status = "complete";
    session.completedAt = now;
    const completed=await writeSession(session);
    if(completed.expedition){
      try{await claimExpeditionStage(completed);}
      catch(error){console.error('Expedition checkpoint needs a save retry:',error.message);}
    }
    return completed;
  }
  return session;
}

function missionSceneWater(mission,session){
  if(session.expedition){
    const {route,stage}=session.expedition;
    if(['wildlife-corridor','flooded-village','mountain-sos'].includes(session.expedition.id))return mission.waterZones;
    const bridgeOpen=route==='bridge'&&(stage>1||session.expeditionBridgeOpen);
    return bridgeOpen?mission.waterZones:mission.waterZones.map(zone=>({...zone,bridges:[]}));
  }
  if(session.launchType==='shared-story')return chapterMaps.forMission(mission.level).waterZones;
  const w=Number(mission.world?.width||WORLD.width),h=Number(mission.world?.height||WORLD.height);
  const families=['forest','suburbs','forest','downtown','suburbs','industrial','forest','downtown','suburbs','industrial'];
  const family=session.launchType==='shared-story'?(families[Math.floor((Number(mission.level||1)-1)/10)]||'forest'):'operations';
  const xs=waterTerrain.crossings(w,family);
  if(!mission.waterZones?.length)return [waterTerrain.river(w,h,xs)];
  return mission.waterZones.map(source=>{
    let zone=waterTerrain.natural(source);
    if(zone.kind!=='river')return zone;
    zone={...zone,x:w/2,rx:w/2}; // A channel continues to the map edges, never a cut-off rectangle in town.
    return {...zone,bridges:xs.filter(x=>x>zone.x-zone.rx&&x<zone.x+zone.rx).map(x=>{const b=waterTerrain.banks(zone,x);return {x:x-58,y:b.top-22,w:116,h:b.bottom-b.top+44};})};
  });
}

async function maybeTransferDisconnectedLeader(session, players, at=nowMs()){
  if(session.expedition||session.memberIds.length !== 2) return session;
  const leader = players.find((player)=>player.userId === session.hostId);
  const teammate = players.find((player)=>player.userId !== session.hostId);
  if(!leader || !teammate || at - leader.lastSeenAt < LEADER_DISCONNECT_HANDOFF_MS || at - teammate.lastSeenAt > 15000) return session;
  // Keep both mission seats and their progress. A reconnecting former leader
  // returns as the same soldier, without taking control away from the new one.
  session.hostId = teammate.userId;
  return writeSession(session);
}

function buildMissionDebrief(session,players,derived,viewerId,reward=null,rewardState='pending'){
  const mission=missionDefinition(session);
  const fieldLead=fieldOperations.lead(session.storyMissionLevel,mission.civilians,Math.max(0,(session.status!=='active'&&session.completedAt?session.completedAt:sessionClockNow(session,nowMs()))-session.startedAt),shelterLeadTime(session,players,mission.civilians));
  return missionDebrief.summary({
    id:`${session.code}:${session.startedAt}:${userIdOf(viewerId)}`,scope:'coop',
    campaignLevel:session.launchType==='shared-story'?session.storyMissionLevel:0,
    route:session.routeVersion===1&&session.launchType==='shared-story'&&missionRoutes.enabled(session.storyMissionLevel)?{choice:players.find(p=>p.userId===userIdOf(viewerId))?.routeChoice,preventedDamage:players.find(p=>p.userId===userIdOf(viewerId))?.routePrevented}:null,
    field:session.fieldVersion===1&&session.launchType==='shared-story'&&fieldOperations.enabled(session.storyMissionLevel)?{...players.find(p=>p.userId===userIdOf(viewerId))?.fieldOps,leadStatus:fieldLead?.status||'not-offered'}:null,
    bossCaptures:mission.tigers.filter(tiger=>tiger.boss&&derived.capturedIds.includes(tiger.id)).length,
    missionKey:`${session.launchType}:${session.storyMissionLevel||0}:${session.postCampaignOperation?.responseId||''}:${mission.survival?session.survivalWavesCleared:''}`,
    title:mission.title||session.title,mode:session.expedition?'Rescue':mission.survival?'Survival':session.launchType==='shared-story'?'Story':'Special Operation',completed:session.status==='complete',
    durationMs:session.debriefVersion&&session.completedAt>session.startedAt?Number(session.missionElapsedMs||0)+session.completedAt-session.startedAt:null,
    rescued:derived.securedCivilianIds.length,civilianTotal:mission.civilians.length,civilianLost:0,captures:derived.capturedIds.length,
    kills:derived.tigerKills+(mission.survival?Number(session.debriefSurvivalKills||0):0),wipes:session.debriefVersion?session.missionWipes:null,restarts:session.missionRestarts,reward,rewardState,
    contributions:players.map(p=>({name:p.name,recruited:p.debriefRecruitIds?.length??null,captures:p.capturedIds.length,kills:Object.keys(p.killSites||{}).length,damage:Object.values(p.tigerDamage||{}).reduce((a,b)=>a+Number(b||0),0),revives:p.revives}))
  });
}
const ferryKey=session=>`live_squad_expedition_ferry_${session.code}_${session.startedAt}`;

async function ferryState(session){
  const ferry=session.expedition&&missionDefinition(session).ferry;
  return ferry&&session.status==='active'?await getState(ferryKey(session)):null;
}

async function advanceFerry(session,player,transit,at=nowMs()){
  if(!transit||player.expeditionFerryAt===transit.at)return player;
  const ferry=missionDefinition(session).ferry;
  const progress=clamp((at-transit.at)/ferry.duration,0,1);
  const slot=player.slot===0?0:1;
  const point=progress<1
    ? {x:ferry.boatFrom.x+(ferry.boatTo.x-ferry.boatFrom.x)*progress+slot*20-10,
       y:ferry.boatFrom.y+(ferry.boatTo.y-ferry.boatFrom.y)*progress}
    : {x:ferry.to.x+slot*38,y:ferry.to.y};
  player.x=point.x;player.y=point.y;player.moving=false;player.moveX=0;player.moveY=0;
  player.lastMoveAt=at;
  for(const id of player.rescuedIds){
    if(player.securedCivilianIds.includes(id))continue;
    player.civilianEscorts[id]={x:point.x,y:point.y+28,path:[],updatedAt:at};
  }
  if(progress===1)player.expeditionFerryAt=transit.at;
  return writePlayer(session.code,player);
}

async function convoyState(session,players,derived,now){
  if(session.expedition?.id!=='wildlife-corridor'||session.expedition.stage!==1)return null;
  const mission=missionDefinition(session),key=`corridor_convoy_${session.code}_${session.corridorAttempt||'waiting'}`;
  for(let attempt=0;attempt<8;attempt++){
    const before=await getState(key),next=corridor.step(before,{attempt:session.corridorAttempt||'waiting',now,path:mission.convoy.path,players,tigers:derived.tigers,routeReady:derived.checkpointsReady,active:session.status==='active',paused:sessionPaused(session)});
    if(session.status!=='active')return before?{...before,reason:session.status==='complete'?'Convoy delivered':next.reason}:next;
    if(await compareAndSetState(key,before,next))return next;
  }
  throw Error('Convoy checkpoint is busy. Refresh to resume.');
}

async function buildSnapshot(session, viewerId){
  let players = await memberPlayers(session);
  // A rescuer never writes a teammate's health, gear or movement. Show the winning
  // receipt immediately, even if the pinned phone is still sending its last tap.
  for(const player of players){
    const pin=player.tigerPin;
    if(player.pinResult&&(player.pinResult.run!==session.code+':'+session.startedAt||nowMs()-player.pinResult.at>2600))player.pinResult=null;
    if(!pin)continue;
    if(session.status!=='active'||pin.run!==session.code+':'+session.startedAt||player.downed){
      player.tigerPin=null;
      continue;
    }
    const outcome=await getState(pinOutcomeKey(pin));
    if(outcome&&outcome.kind!=='bite'){
      player.tigerPin=null;
      player.pinResult=outcome;
    }
  }
  if(session.expedition&&session.status==='waiting')players=players.map(p=>({...p,
    rescuedIds:[],securedCivilianIds:[],capturedIds:[],checkpointIds:[],civilianEscorts:{},civilianHealing:{},
    tigerDamage:{},killSites:{},captureSites:{},lethalWoundedIds:[],expeditionFerryAt:0}));
  const transit=await ferryState(session);
  if(transit)players=await Promise.all(players.map(p=>advanceFerry(session,p,transit)));
  session = await maybeTransferDisconnectedLeader(session, players);
  session = await maybeFinishSession(session, players);
  const at = nowMs();
  const mission = missionDefinition(session);
  const derived = sessionDerived(session, players, at,true);
  const convoy=await convoyState(session,players,derived,at);
  const gates=squadTrailGates(session,mission);
  const trailGates=await Promise.all(gates.map(async gate=>({...gate,record:gate.alreadyOpen?{at:0}:await getState(trailGateKey(session,gate))
    ||(derived.checkpointCompletedIds.includes(gate.checkpointId)?{at:0}:null)})));
  const fieldCrate=squadFieldCrate(session,mission,gates);
  const profileIds=[...new Set([userIdOf(viewerId),session.hostId,...players.map(player=>player.userId)])];
  const profiles=new Map(await Promise.all(profileIds.map(async id=>{
    const awards=await recordShelterRescues(session,players.find(p=>p.userId===id)).catch(()=>undefined);
    return [id,await readCoopProfile(id,awards)];
  })));
  const viewerProfile=profiles.get(userIdOf(viewerId)),leaderProfile=profiles.get(session.hostId);
  const expeditionBooks=new Map(session.expedition?await Promise.all(players.map(async p=>[p.userId,await expeditionMasteryStore.read(p.userId)])):[]);
  const eliteIdentities=new Map(await Promise.all(players.map(async p=>{const base=await eliteStore.visual(p.userId),uniform=expeditionMastery.identity(expeditionBooks.get(p.userId));return [p.userId,session.expedition&&uniform?{...base,expeditionUniform:uniform}:base];})));
  let partnerStyles={};if(players.length===2)try{partnerStyles=await require('./rescue-partner-store').styles(players[0].userId,players[1].userId);}catch{}
  const markers=await readyMarkers(session,players);
  const masteryIdentities=new Map(players.map(player=>[player.userId,masteryRewards.identity(profiles.get(player.userId).missionDebriefs,'coop')]));
  const leaderSanctuaryState = sanctuarySystem.syncLegacyCaptures(leaderProfile.sanctuary, leaderProfile.stats.captures);
  const leaderSanctuarySummary = sanctuarySystem.collectionSummary(leaderSanctuaryState);
  const livingWorldEffect = activeLivingWorldMission(session);
  const report=['complete','failed'].includes(session.status)?buildMissionDebrief(session,players,derived,viewerId):null;
  const savedReport=viewerProfile.missionDebriefs.last;
  const expeditionSummary=session.expedition&&session.status==='complete'&&expedition.isFinal(session.expedition.id,session.expedition.stage)?expeditionReport(await expeditionStore.read(session.hostId,session.expedition.id)):null;
  return {
    code:session.code,
    title:session.title,
    storyMissionLevel:session.storyMissionLevel,
    launchType:session.launchType,
    expedition:session.expedition?{runId:session.expedition.runId,id:session.expedition.id||'river-gate',title:expedition.definition(session.expedition.id).title,
      stage:session.expedition.stage,stageCount:expedition.stageCount(session.expedition.id),convoy,route:session.expedition.route,reward:expeditionMastery.summary(expeditionBooks.get(userIdOf(viewerId)),session.expedition.id),scene:mission.expeditionScene||null,report:expeditionSummary,cargo:session.expedition.cargo||[],safeWorkers:session.expedition.safeWorkers||[],release:session.expedition.id==='wildlife-corridor'&&session.expedition.stage===3?{startedAt:session.expeditionBoardingAt||0,duration:expedition.holdMs,complete:session.status==='complete'}:null,
      ferry:mission.ferry?{...mission.ferry,startedAt:transit?.at||players.find(p=>p.expeditionFerryAt)?.expeditionFerryAt||0,
        active:!!transit&&at-transit.at<mission.ferry.duration,
        completed:players.every(p=>p.expeditionFerryAt>0)}:null,
      helicopter:mission.helicopter||null,boat:mission.boat,boardingStartedAt:session.expeditionBoardingAt||0,boardingDuration:expedition.holdMs,
      boardingMs:session.expeditionBoardingAt&&session.status==='active'?Math.max(0,expedition.holdMs-(at-session.expeditionBoardingAt)):0}:null,
    ...(rescueEvent.isEvent(session.launchType)?{eventSchedule:await rescueSchedule.read()}:{}),
    postCampaignOperation:session.postCampaignOperation,
    crisisVote:session.crisisVote,
    matchmaking:session.matchmaking,
    hostId:session.hostId,
    viewerId:userIdOf(viewerId),
    isHost:session.hostId === userIdOf(viewerId),
    status:session.status,
    memberCount:session.memberIds.length,
    capacity:2,
    createdAt:session.createdAt,
    startedAt:session.startedAt,
    completedAt:session.completedAt,
    failureReason:session.failureReason,
    paused:sessionPaused(session),
    pausedAt:Number(session.pausedAt || 0),
    pausedBy:Object.entries(session.pausedBy || {}).map(([userId, reason])=>{
      const player = players.find((row)=>String(row.userId) === String(userId));
      return { userId:Number(userId), name:player?.name || `Player ${userId}`, reason };
    }),
    serverNow:at,
    expiresAt:session.updatedAt + sessionTtlMs(session),
    timeLeftMs:session.status === "active" ? Math.max(0, missionLimitMs(session) - (sessionClockNow(session, at) - session.startedAt)) : missionLimitMs(session),
    mission:{
      level:mission.level,
      chapter:mission.chapter,
      chapterName:mission.chapterName,
      title:mission.title,
      objective:mission.objective,
      rescueRequired:mission.rescueRequired,
      captureRequired:Math.max(0, Number(mission.captureRequired || 0)),
      captureTargetIds:[...(mission.captureTargetIds || [])],
      captureTargetNames:(mission.captureTargetIds || []).map((id)=>mission.tigers.find((tiger)=>tiger.id === id)?.name || id),
      extractionType:cleanText(mission.extractionType || "ground", 20),
      aggressionLabel:cleanText(mission.aggressionLabel || "Blood Scent", 50),
      dangerNote:cleanText(mission.dangerNote || "Real-ammo kills leave bodies. Blood scent makes every surviving tiger hunt harder and deal more damage. Captures do not create blood scent.", 180),
      aggressionPerKill:derived.aggressionPerKill,
      aggressionBonus:derived.aggressionBonus,
      tigerKills:derived.tigerKills,
      bloodRageActive:derived.bloodRageActive,
      civilianCount:mission.civilians.length,
      tigerCount:mission.tigers.length,
      checkpointRequired:(mission.checkpoints || []).length,
      checkpointsBeforeRescue:!!mission.checkpointsBeforeRescue,
      mapTruthVersion:cleanText(mission.mapTruthVersion || "", 20),
      waterSlowMultiplier:clamp(Number(mission.waterSlowMultiplier || 1), .35, 1),
      snowstormIntensity:clamp(Number(mission.snowstormIntensity || 0), 0, .9),
      nightVisibilityIntensity:clamp(Number(mission.nightVisibilityIntensity || 0), 0, .9),
      checkpointCompletedIds:derived.checkpointCompletedIds,
      timeLimitMs:missionLimitMs(session),
      survival:session.launchType === "endless-survival",
      survivalWave:session.launchType === "endless-survival" ? Number(session.survivalWave || 1) : 0,
      survivalWavesCleared:session.launchType === "endless-survival" ? Number(session.survivalWavesCleared || 0) : 0,
      survivalIntermissionMs:session.launchType === "endless-survival" ? Math.max(0, Number(session.survivalIntermissionUntil || 0) - at) : 0,
      survivalExtractAvailable:session.launchType === "endless-survival" && Number(session.survivalWavesCleared || 0) >= 3,
      livingWorld:livingWorldEffect.enabled ? livingWorldEffect : null,
      postCampaign:!!mission.postCampaign,
      postCampaignTypeId:cleanText(mission.postCampaignTypeId || "", 40),
      weatherFx:mission.weatherFx||(session.launchType==="shared-story"
        ?chapterMaps.forMission(session.storyMissionLevel).weather
        :rescueEvent.isEvent(session.launchType)?"rain":"clear"),
      difficultyLabel:cleanText(mission.difficultyLabel || "", 30),
      playerCount:Math.max(1, Number(mission.playerCount || session.memberIds.length || 1)),
    },
    world:mission.world,
    routeVersion:session.routeVersion,
    fieldVersion:session.fieldVersion,
    fieldNow:Math.max(0,(session.status!=='active'&&session.completedAt?session.completedAt:sessionClockNow(session,at))-session.startedAt),
    fieldTowerUntil:Math.max(0,...players.map(p=>p.fieldOps?.towerUntil||0)),
    fieldLead:session.fieldVersion===1&&session.launchType==='shared-story'?fieldOperations.lead(session.storyMissionLevel,civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds),Math.max(0,(session.status!=='active'&&session.completedAt?session.completedAt:sessionClockNow(session,at))-session.startedAt),shelterLeadTime(session,players,mission.civilians)):null,
    chapterMapId:session.launchType==='shared-story'||session.expedition?chapterMaps.forMission(mission.level).id:null,
    spawns:mission.spawns,
    extraction:mission.extraction,
    rescueHouse:rescueHouseFor(mission),
    ...(mission.shelter?{shelter:mission.shelter,shelterClock:shelterClock(session,at)}:{}),
    settlementSupport:livingWorldSettlementSupport(mission, livingWorldEffect),
    civilians:civilianSnapshots(session, players, derived.rescuedIds, derived.securedCivilianIds),
    checkpoints:mission.checkpoints || [],
    mapTruthLandmarks:mission.mapTruthLandmarks || [],
    trailGates,
    ...(trailGates.length?{trailGate:trailGates[0]}:{}),
    fieldCrate,
    fireZones:mission.fireZones || [],
    waterZones:missionSceneWater(mission,session),
    tigers:derived.tigers,
    boss:derived.boss,
    rescuedIds:derived.rescuedIds,
    securedCivilianIds:derived.securedCivilianIds,
    escortOffer:escortTeamwork.activeOffer(session.escortOffer,session,at),
    debrief:report&&savedReport?.id===report.id?savedReport:report,
    capturedIds:derived.capturedIds,
    checkpointCompletedIds:derived.checkpointCompletedIds,
    objectivesReady:derived.objectivesReady&&(!convoy||convoy.arrived),
    allRewardsClaimed:players.length === session.memberIds.length && (players.length === 2||session.launchType==="monsoon-solo") && players.every((player)=>player.rewardClaimed),
    nextStoryMissionLevel:session.launchType === "shared-story" && EXPANDED_SHARED_STORY_MISSIONS[Number(session.storyMissionLevel || 0) + 1]
      ? Number(session.storyMissionLevel || 0) + 1
      : 0,
    squadWiped:derived.squadWiped,
    viewerProfile,
    leaderSanctuary:{
      leaderName:leaderProfile.name,
      identity:sanctuarySystem.baseIdentity({trust:leaderProfile.government?.trust,status:leaderProfile.government?.status,funded:leaderProfile.government?.status === "FUNDED",path:leaderProfile.government?.status}),
      summary:leaderSanctuarySummary,
      residents:leaderSanctuaryState.residents.filter((resident)=>resident.status === "ACTIVE").slice(0,4).map((resident)=>({id:resident.id,name:resident.name,type:resident.type,condition:resident.condition,releaseReady:resident.releaseReady})),
    },
    gearCatalog:COOP_GEAR_CATALOG,
    extractionReadyIds:derived.extractionReadyIds,
    readyVersion:session.readyVersion,readyRevision:session.readyRevision,
    readyCount:players.filter(p=>isReady(session,p,profiles.get(p.userId),markers.get(p.userId),at)).length,
    allReady:players.length===2&&players.every(p=>isReady(session,p,profiles.get(p.userId),markers.get(p.userId),at)),
    players:players.map(p=>{
      const profile=profiles.get(p.userId);
      return {...p, ammoStatus:combatInterface.magazine(profile,p,session.launchType==='endless-survival',coopWeapon(profile).capacity),
        partnerStyle:partnerStyles[String(p.userId)]||'', ready:isReady(session,p,profile,markers.get(p.userId),at),
        eliteAppearance:eliteIdentities.get(p.userId), masteryIdentity:masteryIdentities.get(p.userId), online:at-p.lastSeenAt<=15000};
    }),
  };
}

const pinOutcomeKey=pin=>'squad_pin_result_'+pin.id;

// The owner's escape, a teammate's intervention and timeout can arrive together.
// A single atomic insert selects the outcome for this particular attempt.
async function settlePin(pin,kind,at,helperId=0){
  const result={id:pin.id,run:pin.run,tigerId:pin.tigerId,kind,at,helperId};
  const key=pinOutcomeKey(pin);
  if(await setStateIfAbsent(key,result))return result;
  return getState(key);
}

async function assistPin(session,helper,payload,now){
  const targetId=userIdOf(payload.targetUserId);
  const slot=session.memberIds.indexOf(targetId);
  if(slot<0||targetId===helper.userId)throw Error('Choose your pinned teammate.');
  if(helper.tigerPin||helper.hp<=0||helper.downed)throw Error('Get back on your feet first.');
  const target=await readPlayer(session.code,targetId,targetId,slot);
  const pin=target.tigerPin;
  if(!pin||pin.id!==payload.pinId||pin.run!==session.code+':'+session.startedAt||
     target.downed||target.hp<=0||now>=pin.until)throw Error('That struggle has ended.');
  if(distance(helper,target)>108)throw Error('Move closer to your teammate.');
  const outcome=await settlePin(pin,'assisted',now,helper.userId);
  if(outcome?.helperId!==helper.userId)throw Error('That struggle has ended.');
  return session;
}

function resolveTigerDown(player,now){
  if(player.hp <= 0){
    player.downed = true;
    player.knockdowns = clamp(player.knockdowns + 1, 0, 999);
    if(player.livesRemaining > 0){
      player.livesRemaining = clamp(player.livesRemaining - 1, 0, STARTING_LIVES);
      player.respawnAt = now + RESPAWN_DELAY_MS;
    }else{
      player.respawnAt = 0;
    }
  }
}
function resolveTigerPin(player,patch,now){
  if(player.tigerPin){
    const pin=player.tigerPin;
    player.lastSeenAt=now;
    // The first painted controls acknowledge this encounter once. Bound disconnected pins.
    if(pin.awaitingReady&&patch?.pinReady===pin.id&&now<pin.until){
      pin.awaitingReady=false;pin.readyAt=now;
      pin.until=now+3900; // 3 seconds plus transit allowance for the final command
    }
    if(patch?.pinReady===pin.id&&!pin.awaitingReady&&now<pin.until){
      const next=Math.min(2,Math.floor(Number(patch.pinStep)||0));
      if(next>(pin.step||0)){pin.step=next;pin.stepAt=now;}
    }
    const released=patch?.escapeId===pin.id&&patch?.commands==="block,push,roll"&&now<=pin.until;
    if(released||now>=pin.until){
      player.tigerPin=null;
      player.lastHazardAt=now;
      if(!released){
        damagePlayer(player,pin.damage);
        resolveTigerDown(player,now);
      }
    }
    return true;
  }
  return false;
}
// Share the same shove and sleeve pull as Solo. Resolve a short swept path so
// a charge cannot skip a shelter wall, locked trail gate or the edge of the map.
async function applySquadStrike(session,mission,player,tiger,kind,now,runId){
  const travel=tigerEncounters.impactDistance(kind);
  if(!travel)return;
  const origin={x:player.x,y:player.y};
  const heading=Math.atan2(player.y-tiger.y,player.x-tiger.x);
  let at=origin;
  const steps=Math.ceil(Math.abs(travel)/12);
  for(let i=1;i<=steps;i++){
    const d=travel*i/steps;
    const proposed={x:clamp(origin.x+Math.cos(heading)*d,24,mission.world.width-24),
      y:clamp(origin.y+Math.sin(heading)*d,24,mission.world.height-24)};
    const through=civilianRescue.shelterStep(mission.shelter,at,proposed);
    const next=await squadTrailGateStep(session,mission,at,through,now);
    if(distance(next,at)<.01)break;
    at=next;
    if(distance(at,proposed)>.01)break;
  }
  player.x=at.x;player.y=at.y;
  player.lastTigerImpact=tigerEncounters.impactEvent(kind,tiger,origin,at,now,runId);
}

async function updateOwnPresence(session, user, patch={}){
  const uid = userIdOf(user);
  const slot = session.memberIds.indexOf(uid);
  if(slot < 0) throw new Error("You are not a member of this squad.");
  let player = await readPlayer(session.code, uid, user, slot);
  syncEscortOwnership(session,player);
  const now = nowMs();
  const mission = missionDefinition(session);
  const shelterEvents=mission.shelter?await shelterHandoffs(session):null;
  if(shelterEvents)applyShelterHandoffs(player,shelterEvents,shelterClock(session,now),session);
  const transit=await ferryState(session);
  if(transit&&(now-transit.at<mission.ferry.duration||player.expeditionFerryAt!==transit.at)){
    player.lastSeenAt=now;
    return advanceFerry(session,player,transit,now);
  }
  const fieldSlot = player.slot === 0 ? 0 : 1;
  const defaultSpawn = mission.spawns[fieldSlot];
  const lastCheckpoint = (mission.checkpoints || []).reduce((last, checkpoint)=>(player.checkpointIds || []).includes(checkpoint.id) ? checkpoint : last, null);
  const spawn = lastCheckpoint
    ? { x:lastCheckpoint.x + (fieldSlot === 0 ? -42 : 42), y:lastCheckpoint.y + 54 }
    : defaultSpawn;
  await refreshWaitingMatch(session,uid,now);
  player.name = playerName(user);
  if(session.status==='waiting'&&now-player.lastSeenAt>15000)await invalidateReady(session,uid);
  if(session.status === "waiting" && patch.role){if(player.role!==roleKey(patch.role))await invalidateReady(session,uid);player.role = roleKey(patch.role);}
  const def = ROLE_DEFS[player.role];
  player.maxHp = def.maxHp;
  player.hp = clamp(player.hp ?? def.maxHp, 0, def.maxHp);
  if(sessionPaused(session)){
    player.lastSeenAt = now;
    return writePlayer(session.code, player);
  }
  const runKey=session.code+":"+session.startedAt;
  if(player.tigerPin?.run!==runKey||session.status!=="active"||player.downed)player.tigerPin=null;
  if(player.tigerPin){
    const pin=player.tigerPin;
    const escaped=patch?.escapeId===pin.id&&patch?.commands==="block,push,roll"&&now<=pin.until;
    const outcome=escaped||now>=pin.until
      ?await settlePin(pin,escaped?'escaped':'bite',now)
      :await getState(pinOutcomeKey(pin));
    if(outcome){
      player.pinResult=outcome;
      if(outcome.kind!=='bite'){
        player.tigerPin=null;
        player.lastHazardAt=now;
        player.lastSeenAt=now;
        return writePlayer(session.code,player);
      }
    }
    resolveTigerPin(player,patch,now);
    return writePlayer(session.code,player);
  }
  // Recover legacy rooms that were already stuck with a downed player before
  // personal lives were introduced.
  if(session.status === "active" && player.downed && !player.respawnAt && player.livesRemaining > 0){
    player.livesRemaining = clamp(player.livesRemaining - 1, 0, STARTING_LIVES);
    player.respawnAt = now + RESPAWN_DELAY_MS;
  }
  if(session.status === "active" && player.downed && player.respawnAt > 0 && now >= player.respawnAt){
    player.hp = def.maxHp;
    player.downed = false;
    player.respawnAt = 0;
    player.x = spawn.x;
    player.y = spawn.y;
    player.face = 0;
    player.lastHazardAt = now;
    player.lastMoveAt = now;
    for(const id of (player.rescuedIds || [])){
      if((player.securedCivilianIds || []).includes(id)||shelterEvents?.[id])continue;
      player.civilianEscorts[id]={x:spawn.x,y:spawn.y+36,path:[],updatedAt:now};
    }
  }
  if(!player.downed && session.status === "active" && patch && Number.isFinite(Number(patch.x)) && Number.isFinite(Number(patch.y))){
    const impact=player.lastTigerImpact;
    // A motion packet sent before the hit cannot undo the server's landing.
    const catchingUp=impact?.runId===runKey&&now-impact.at<1400&&patch.impactAt!==impact.at;
    const proposed = catchingUp ? {x:player.x,y:player.y}
      :{ x:clamp(patch.x, 24, mission.world.width - 24), y:clamp(patch.y, 24, mission.world.height - 24) };
    const priorPosition = { x:player.x, y:player.y };
    const elapsed = clamp(now - player.lastMoveAt, 100, 1800);
    const maxMove = 70 + elapsed * 0.34 * def.speed;
    const moveDist = distance(player, proposed);
    // Never discard an entire movement packet: doing so leaves the other
    // phone frozen behind the local soldier. Apply only the safe bounded step
    // and continue catching up on the next verified packet.
    const ratio = moveDist > maxMove ? maxMove / moveDist : 1;
    const step={x:priorPosition.x+(proposed.x-priorPosition.x)*ratio,y:priorPosition.y+(proposed.y-priorPosition.y)*ratio};
    const passage=civilianRescue.shelterStep(mission.shelter,priorPosition,step);
    const landed=await squadTrailGateStep(session,mission,priorPosition,passage,now);
    player.x=landed.x;player.y=landed.y;
    if(Number.isFinite(Number(patch.face))) player.face = clamp(patch.face, -Math.PI * 4, Math.PI * 4);
    if(distance(priorPosition, player) >= 18 && now - Number(player.lastNoiseAt || 0) >= 900){
      player.lastNoiseAt = now;
      player.lastNoiseX = player.x;
      player.lastNoiseY = player.y;
      player.lastNoiseIntensity = 0.34;
      player.lastNoiseSource = "footsteps";
    }
    player.lastMoveAt = now;
  }
  if(session.status === "active" && !player.downed && patch && Object.prototype.hasOwnProperty.call(patch, "moving")){
    const dx = clamp(patch.moveX, -1, 1);
    const dy = clamp(patch.moveY, -1, 1);
    const length = Math.hypot(dx, dy);
    player.moving = !!patch.moving && length > .05;
    player.moveX = player.moving ? dx / Math.max(1, length) : 0;
    player.moveY = player.moving ? dy / Math.max(1, length) : 0;
    player.motionAt = now;
  }else if(player.downed || session.status !== "active"){
    player.moving = false;
    player.moveX = 0;
    player.moveY = 0;
  }
  if(session.status === "active"){
    const healingPlayers=mission.civilians.some(c=>c.injured) && (player.rescuedIds||[]).length ? await memberPlayers(session) : [player];
    for(const civilian of mission.civilians){
      if(!(player.rescuedIds || []).includes(civilian.id) || (player.securedCivilianIds || []).includes(civilian.id) || shelterEvents?.[civilian.id] || (escortOwnerId(session,civilian.id) && escortOwnerId(session,civilian.id)!==uid)) continue;
      const escort=player.civilianEscorts[civilian.id] || civilianRescue.start(civilian,player,now);
      const order=(player.rescuedIds || []).filter(id=>!(player.securedCivilianIds || []).includes(id)&&(!escortOwnerId(session,id)||escortOwnerId(session,id)===uid)).indexOf(civilian.id);
      const healed=healingPlayers.reduce((sum,p)=>sum+Number(p.civilianHealing?.[civilian.id]||0),0)>=45;
      player.civilianEscorts[civilian.id]=civilianRescue.advance(escort,player,now,{injured:!!civilian.injured&&!healed,paused:player.downed,gap:Math.min(108,36+Math.max(0,order)*14)});
    }
  }
  if(session.status === "active" && !player.downed && (mission.checkpoints || []).length){
    const routePlayers = await memberPlayers(session);
    const routeRows = routePlayers.map((row)=>row.userId === player.userId ? player : row);
    const rescued = new Set(routeRows.flatMap((row)=>row.rescuedIds || []));
    if(mission.checkpointsBeforeRescue || rescued.size >= Number(mission.rescueRequired || 0)){
      if(!Array.isArray(player.checkpointIds)) player.checkpointIds = [];
      for(let index=0; index<mission.checkpoints.length; index++){
        const checkpoint = mission.checkpoints[index];
        const priorReady = index === 0 || player.checkpointIds.includes(mission.checkpoints[index - 1].id);
        if(!checkpoint.manual && priorReady && !player.checkpointIds.includes(checkpoint.id) && distance(player, checkpoint) <= Number(checkpoint.r || 120)){
          const gate=squadTrailGates(session,mission).find(gate=>gate.checkpointId===checkpoint.id);
          if(gate)await setStateIfAbsent(trailGateKey(session,gate),{at:now,userId:uid});
          player.checkpointIds.push(checkpoint.id);
          break;
        }
      }
    }
  }
  if(session.status === "active" && !player.downed && (mission.fireZones || []).length){
    const fireZone = mission.fireZones.find((zone)=>distance(player, zone) <= Number(zone.r || 0));
    const fireCooldown = Math.max(700, Number(mission.fireHazardCooldownMs || 1400));
    if(fireZone && now - Number(player.lastFireAt || 0) >= fireCooldown){
      damagePlayer(player, Math.max(1, Number(mission.fireHazardDamage || 8)),false);
      player.lastFireAt = now;
      if(player.hp <= 0){
        player.downed = true;
        player.knockdowns = clamp(player.knockdowns + 1, 0, 999);
        if(player.livesRemaining > 0){
          player.livesRemaining = clamp(player.livesRemaining - 1, 0, STARTING_LIVES);
          player.respawnAt = now + RESPAWN_DELAY_MS;
        }else{
          player.respawnAt = 0;
        }
      }
    }
  }
  if(session.status === "active" && !player.downed){
    const players = await memberPlayers(session);
    let threats = tigerSnapshots(session, players, now);
    if(await resolveFieldTraps(session,players,threats,now))threats=tigerSnapshots(session,players,now);
    if(player.rescueTool?.effect?.kind==='trap'){
      player.rescueTool.effect.caught=players.find(p=>p.userId===player.userId)?.rescueTool?.effect?.caught||null;
    }
    if(session.pursuitVersion===1){
      const elapsed=Math.max(0,sessionClockNow(session,now)-session.startedAt),rows=players.map(p=>p.userId===player.userId?player:p);
      const civilians=civilianSnapshots(session,rows,rows.flatMap(p=>p.rescuedIds||[]),rows.flatMap(p=>p.securedCivilianIds||[]));
      let slots=threats.filter(t=>t.pursuitBusy).length,changed=false;
      for(const t of [...threats].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){
        if(t.defeated||t.trappedUntil>now)continue;
        const previous=tigerPursuit.latest(rows.map(p=>p.pursuits?.[t.id]),session.encounterRunAt);
        const short=tigerEncounters.activeReaction(rows.map(p=>p.encounterReactions?.[t.id]),session.encounterRunAt,elapsed);
        const next=tigerPursuit.step(t,previous,rows.map(p=>({...p,online:now-p.lastSeenAt<20000})),elapsed,{wallAt:now,runAt:session.encounterRunAt,stopDistance:70,allowStart:player.userId===session.hostId&&elapsed>=4000&&slots<2,shortResponse:!!short,survival:session.launchType==='endless-survival',requiredCapture:Number(mission.captureRequired||0)>0,civilians,world:mission.world,speedMul:waterTerrain.swimming(mission.waterZones,t.x,t.y)?.65:1,smokes:rows.map(p=>p.rescueTool?.effect).filter(e=>e?.kind==='smoke')});
        if(next){player.pursuits[t.id]=next;changed=true;if(!previous&&next.phase!=='rest')slots++;}
      }
      if(changed)threats=tigerSnapshots(session,rows,now);
    }
    if(session.packVersion===1){
      const elapsed=Math.max(0,sessionClockNow(session,now)-session.startedAt);
      const rows=players.map(p=>p.userId===player.userId?player:p);
      const candidates=threats.filter(t=>!t.pursuitManaged&&t.trappedUntil<=now).map(t=>({...t,encounterCooldownUntil:Math.max(0,...rows.map(p=>p.encounterReactions?.[t.id]).filter(r=>r?.runAt===session.encounterRunAt).map(r=>r.cooldownUntil))}));
      const options={survival:session.launchType==='endless-survival',requiredCapture:Number(mission.captureRequired||0)>0,world:mission.world,civilians:civilianSnapshots(session,rows,rows.flatMap(p=>p.rescuedIds||[]),rows.flatMap(p=>p.securedCivilianIds||[]))};
      let plans=session.soundVersion===1?tigerEncounters.investigationPlans(candidates,rows.filter(p=>now-p.lastSeenAt<20000).map(p=>p.lastGunshotNoise||{x:p.lastNoiseX,y:p.lastNoiseY,at:p.lastNoiseAt,source:p.lastNoiseSource}),now,{...options,motionAt:elapsed,smokes:rows.map(p=>p.rescueTool?.effect).filter(e=>e?.kind==='smoke')}):[];
      if(!plans.length)plans=tigerEncounters.packPlans(candidates,rows,elapsed,options);
      for(const plan of plans)player.encounterReactions[plan.id]={at:plan.at,until:plan.until,cooldownUntil:plan.cooldownUntil,dx:plan.dx,dy:plan.dy,kind:plan.kind,runAt:session.encounterRunAt,...(plan.kind==='investigate'?{noiseX:plan.noiseX,noiseY:plan.noiseY}:{})};
      const broke=recordSmokeBreaks(session,player,rows,threats,now);
      if(plans.length||broke)threats=tigerSnapshots(session,rows,now);
    }
    // Keep a tiger on its victim until the struggle ends. Avoid a second
    // close-up trapping the only available rescuer at the same time.
    const occupied=players.find(p=>p.userId!==uid&&p.tigerPin?.run===runKey&&p.tigerPin.until>now)?.tigerPin;
    let threat = threats
      .filter((t)=>!t.defeated&&t.trappedUntil<=now&&t.id!==occupied?.tigerId)
      .sort((a,b)=>distance(player,a)-distance(player,b))[0];
    const tigerKills = threats.filter((t)=>t.defeated && !t.captured).length;
    const aggressionPerKill = Number.isFinite(Number(mission.aggressionPerKill))
      ? Math.max(0, Number(mission.aggressionPerKill))
      : 2;
    const nearestCarcassDistance = threat
      ? threats.filter((t)=>t.carcass).reduce((nearest, body)=>Math.min(nearest, distance(threat, body)), Infinity)
      : Infinity;
    const livingWorldEffect = activeLivingWorldMission(session);
    const persistentBloodScent = clamp(Number(livingWorldEffect.bloodScent || 0) / 100, 0, 1);
    const bloodScentActive = nearestCarcassDistance <= 360 || persistentBloodScent > 0;
      const bloodRage = !!threat?.bloodRage && Number(threat.hp || 0) <= Number(threat.hpMax || 1) * 0.35;
      const bloodRageDamage = bloodRage ? Math.max(0, 6 - Number(livingWorldEffect.support?.bossRageReduction || 0)) : 0;
    const livingBalance = tigerIntelligence.balanceFor({ playerCount:postCampaignSession(session)||rescueEvent.isEvent(session.launchType) ? Math.max(1, players.length) : 2, mode:session.launchType === "endless-survival" ? "Survival" : "Co-op", level:session.storyMissionLevel || session.postCampaignOperation?.missionLevel || 1 });
    const hazardCooldown = Math.max(650, Number(mission.hazardCooldownMs || 1250) - (bloodRage ? 300 : 0) - (bloodScentActive ? 120 : 0) - persistentBloodScent * 120) * (threat?.rubberSlowed ? 1.65 : 1) * livingBalance.pounceCooldownMul;
    const huntRange = ((threat?.boss ? 122 : 102) + (bloodScentActive ? 26 : 0) + persistentBloodScent * 24) * livingBalance.detectMul;
    const attackRun=`${session.code}:${session.startedAt}`;
    const smokeCovered=rescueTools.smokeAt(players,player,now);
    let attackHit=false,hitKind="",confirmedAttack=null;
    if(smokeCovered){
      player.pendingTigerAttack=null;player.lastHazardAt=now;
    }else if(player.pendingTigerAttack){
      const pending=player.pendingTigerAttack;
      const attacker=threats.find(t=>t.id===pending.tigerId&&t.id!==occupied?.tigerId&&t.trappedUntil<=now);
      const resolution=tigerEncounters.resolveAttack(pending,attacker,player,now,attackRun);
      if(resolution!=='warning'){
        attackHit=resolution==='hit'&&attacker&&distance(player,attacker)<=huntRange;
        if(attackHit){threat=attacker;hitKind=pending.kind;confirmedAttack=pending;}
        if(resolution==='hit'&&now<Number(player.rollInvulnUntil||0))attackHit=false;
        if(resolution==='dodged'||resolution==='hit'){
          if(!attackHit){
            const miss=tigerEncounters.missedClaw(pending,player,now,attackRun);
            if(miss)player.lastTigerContact=miss;
          }
          const rush=tigerEncounters.rushEvent(pending,player,now,attackRun,!attackHit);
          if(rush)player.lastTigerRush=rush;
        }
        if(resolution==='dodged')player.lastEvasion={id:`${attackRun}:${player.userId}:evade:${pending.startedAt}`,kind:'dodged',at:now,x:Number(player.x),y:Number(player.y)};
        player.pendingTigerAttack=null;player.lastHazardAt=now;
      }
    }else if(threat&&!['warn','search','regroup','held'].includes(threat.pursuitPhase)&&!threat.encounterRetreating&&!threat.encounterPackRole&&!threat.encounterInvestigating&&!threat.encounterSearching&&threat.faction!=='government'&&distance(player,threat)<=huntRange&&now-player.lastHazardAt>=hazardCooldown){
      player.pendingTigerAttack=tigerEncounters.beginAttack(threat,player,now,players.length<=1,attackRun);
      player.pendingTigerAttack.kind=["claw","pounce","bite","charge"][player.tigerHits%4];
    }
    if(threat && (attackHit || (threat.faction==='government'&&distance(player,threat)<=huntRange&&now-player.lastHazardAt>=hazardCooldown))){
      const roleArmor = player.role === "assault" ? 3 : (player.role === "medic" ? 1 : 0);
      const baseDamage = threat.boss ? 13 : (threat.type === "Armored" ? 11 : 9);
      const aggressionDamage = Math.max(0, Number(mission.hazardDamageBonus || 0))
        + tigerKills * aggressionPerKill
        + bloodRageDamage
        + Math.max(0, Number(livingWorldEffect.damageBonus || 0));
      const districtDefense = Math.max(0, Number(livingWorldEffect.support?.damageReduction || 0))
        + (threat?.boss ? Math.max(0, Number(livingWorldEffect.support?.stealthBossReduction || 0)) : 0);
      const incoming=Math.max(5, Math.round((baseDamage + aggressionDamage - roleArmor - districtDefense) * livingBalance.damageMul * Number(mission.tigerDamageMultiplier || 1)));
      const reduced=missionRoutes.damage(incoming,{level:session.routeVersion===1&&session.launchType==='shared-story'?mission.level:0,world:mission.world,point:player,lastShotAt:player.lastAttackAt,faction:threat.faction,now});
      player.routePrevented=Number(player.routePrevented||0)+incoming-reduced;
      if(attackHit)player.tigerHits++;
      if(attackHit&&hitKind==="pounce"&&!occupied&&now-player.lastPinAt>=24000&&reduced>0){
        player.lastPinAt=now;player.moving=false;player.pinResult=null;
        player.tigerPin={run:attackRun,id:attackRun+":"+uid+":"+now,at:now,step:0,tigerId:threat.id,damage:reduced,awaitingReady:true,until:now+12000};
      }else{
        if(attackHit&&confirmedAttack&&reduced>0&&threat.faction!=='government'){
          const cue=tigerEncounters.contactEvent(confirmedAttack,player,now,attackRun);
          if(cue)player.lastTigerContact=cue;
          await applySquadStrike(session,mission,player,threat,hitKind,now,attackRun);
        }
        damagePlayer(player,reduced);
      }
      player.lastHazardAt = now;
      resolveTigerDown(player,now);
    }
  }
  player.lastSeenAt = now;
  return writePlayer(session.code, player);
}

async function applyAction(session,user,action,payload={}){
  if(session?.expedition&&['expedition-continue','expedition-mode','start','restart'].includes(action)){
    return expeditionStore.withRoomLock(session.code,()=>applyActionUnlocked(session,user,action,payload));
  }
  return applyActionUnlocked(session,user,action,payload);
}

async function applyActionUnlocked(session, user, action, payload={}){
  if(['pin-assist','trail-gate-open','field-use','expedition-continue','expedition-mode','expedition-ferry','expedition-interact','rescue','deliver','ready','start','restart','continue','replay'].includes(action)){
    session=await readSession(session.code);
    ensureLiveSession(session);
  }
  const uid = userIdOf(user);
  const slot = session.memberIds.indexOf(uid);
  if(slot < 0) throw new Error("You are not a member of this squad.");
  let player = await readPlayer(session.code, uid, user, slot);
  syncEscortOwnership(session,player);
  const now = nowMs();
  if(player.tigerPin?.run===session.code+":"+session.startedAt&&['pin-assist','attack','roll','capture','rescue','deliver','tool-use','revive','field-use'].includes(action))throw Error("Break free first.");
  if(action==='expedition-continue'){
    if(!session.expedition||session.hostId!==uid)throw Error('Only the expedition captain can continue.');
    const expected=Number(payload.stage);
    if(!Number.isInteger(expected)||expected<1||expected>=expedition.stageCount(session.expedition.id))throw Error('Choose Continue Expedition from a completed stage.');
    if(session.expedition.stage===expected+1)return session;
    if(session.expedition.stage!==expected||session.status!=='complete')throw Error('Finish this stage before continuing.');
    await claimExpeditionStage(session);
    const advanced=await expeditionStore.advance(session);
    if(session.expedition.id==='wildlife-corridor')session.expedition={...session.expedition,safeWorkers:advanced.results.find(r=>r.stage===1)?.evacuees||[],cargo:advanced.cargo||session.expedition.cargo||[1,2].map(i=>({id:`${session.expedition.runId}:transport:${i}`,name:`Conservation transport tiger ${i}`,type:'Standard',origin:'Pre-existing conservation transport; not a player capture'}))};
    session.expedition={...session.expedition,stage:expected+1};
    session.status='waiting';session.startedAt=0;session.completedAt=0;session.readyVersion=1;session.readyRevision++;
    session.pausedBy={};session.pausedAt=0;session.failureReason='';session.pendingDeployment='';
    session.escortOwners={};session.escortOffer=null;session.expeditionBoardingAt=0;
    session=await writeSession(session);
    await Promise.all(session.memberIds.map(id=>expeditionStore.remember(session,id)));
    return session;
  }
  if(action==='expedition-mode'){
    if(!session.expedition||session.hostId!==uid||session.status!=='waiting')throw Error('The captain chooses Solo or Co-op at a stage checkpoint.');
    if(Number(payload.stage)!==session.expedition.stage)throw Error('The squad changed stages. Review the current checkpoint.');
    if(!['solo','squad'].includes(payload.mode))throw Error('Choose Solo or Co-op.');
    if(payload.mode==='solo'&&session.memberIds.length!==1)throw Error('Your teammate must choose Leave Squad before switching to Solo.');
    session.launchType=payload.mode==='solo'?'expedition-solo':'expedition-squad';
    session.readyRevision++;
    return writeSession(session);
  }
  const transit=await ferryState(session);
  if(transit&&now-transit.at<missionDefinition(session).ferry.duration){
    throw Error('The ferry is crossing. Controls return at the far landing.');
  }
  if(action==='expedition-ferry'){
    if(transit)throw Error('The ferry crossing has already been used this attempt.');
    const mission=missionDefinition(session),ferry=mission.ferry;
    if(!ferry||session.status!=='active'||sessionPaused(session)||player.downed)throw Error('The ferry is available during the boat-route escort stage.');
    const players=await memberPlayers(session),derived=sessionDerived(session,players,now);
    if(!derived.checkpointsReady||derived.rescuedIds.length!==mission.rescueRequired)throw Error('Open both home exits and rescue all four villagers before calling the ferry.');
    const civilians=civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds);
    if(players.some(p=>p.downed||now-p.lastSeenAt>15000||distance(p,ferry.from)>ferry.from.r))throw Error('Bring every connected, standing soldier to the ferry landing.');
    if(civilians.some(c=>!c.following||distance(c,ferry.from)>190))throw Error('Wait for all four following villagers to reach the ferry landing.');
    if(!await setStateIfAbsent(ferryKey(session),{at:now}))throw Error('The ferry crossing has already been used this attempt.');
    return session;
  }
  if(action==='expedition-interact'){
    if(!session.expedition||session.status!=='active'||sessionPaused(session)||player.downed)throw Error('This interaction is only available during the active expedition stage.');
    const mission=missionDefinition(session);
    const players=await memberPlayers(session);
    const completed=new Set(players.flatMap(p=>p.checkpointIds));
    const remaining=mission.checkpoints.filter(point=>point.manual&&!completed.has(point.id));
    const site=remaining.find(point=>distance(player,point)<=point.r)||remaining[0];
    if(!site)return session;
    if(distance(player,site)>site.r)throw Error('Move into the marked objective circle first.');
    if((site.requires||[]).some(id=>!completed.has(id)))throw Error(session.expedition.id==='wildlife-corridor'?'Complete the marked prerequisite first.':'Trace the distress beacon before repairing the crossing.');
    if(site.requiresClearThreats&&!sessionDerived(session,players,now).tigers.every(t=>t.defeated||t.hp<=0))throw Error('Clear the reserve threats before unlocking the transport cages.');
    if(site.requiresParty){
      const derived=sessionDerived(session,players,now);
      const party=civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds);
      if(derived.rescuedIds.length!==mission.rescueRequired||party.some(c=>!c.secured&&(!c.following||distance(c,site)>site.r+70)))throw Error('Bring the medic and all three hikers into the medical shelter for treatment.');
    }
    if(['exp_triage','fv_stabilize','ms_treatment'].includes(site.id))for(const civilian of mission.civilians)player.civilianHealing[civilian.id]=45;
    if(site.id==='wc_habitat_gate'){
      const gate=squadTrailGates(session,mission).find(gate=>gate.id===site.id);
      await setStateIfAbsent(trailGateKey(session,gate),{at:now,userId:uid});
    }
    if(!player.checkpointIds.includes(site.id))player.checkpointIds.push(site.id);
    await writePlayer(session.code,player);
    if(['wc_bridge_repair','exp_bridge_open','ms_forest_bridge','ms_ridge_bridge'].includes(site.id)&&!session.expeditionBridgeOpen)return writeSession({...session,expeditionBridgeOpen:true});
    return session;
  }
  if(action==='ready'){
    session=await readSession(session.code);ensureLiveSession(session);
    if(session.status!=='waiting'||session.readyVersion!==1)throw Error('Ready checks are available in this waiting squad only.');
    if(Number(payload.readyRevision)!==session.readyRevision)throw Error('The squad changed. Check the current mission and confirm ready again.');
    if(typeof payload.ready!=='boolean')throw Error('Choose Ready or Not ready.');
    if(payload.ready&&session.memberIds.length<2)throw Error('Wait for a teammate before confirming ready.');
    if(payload.ready&&(await memberPlayers(session)).some(p=>p.userId!==uid&&now-p.lastSeenAt>15000))throw Error('Wait for your teammate to reconnect.');
    await updateOwnPresence(session,user,{});player=await readPlayer(session.code,uid,user,slot);
    await setState(readyKey(session,uid),{revision:payload.ready?session.readyRevision:0,key:payload.ready?readyLoadoutKey(player,await readCoopProfile(user)):''});return session;
  }
  if(action==='organizer-apply'){
    session=await readSession(session.code);if(!session||session.status!=='waiting')throw Error('Apply Co-op loadouts in a waiting squad lobby.');
    const checked=await eliteStore.getPreset(uid,'Coop',payload.slot,payload.expectedRevision),profile=await readCoopProfile(user),preset=checked.preset;
    organizer.validate(preset,'Coop',{mode:'Coop',allowed:true,survival:session.launchType==='endless-survival',weapons:COOP_GEAR_CATALOG.filter(w=>w.type==='weapon'&&profile.ownedWeaponIds.includes(w.id)),tools:Object.keys(rescueTools.DEFS),roles:Object.keys(ROLE_DEFS),ammoFor:(_id,mode)=>profile.ammo[mode]});
    await invalidateReady(session,uid);
    await eliteStore.applyCoopPreset(uid,{slot:payload.slot,expectedRevision:payload.expectedRevision,createdAt:session.createdAt,sessionKey:sessionKey(session.code),playerKey:playerKey(session.code,uid),profileKey:coopProfileKey(uid),weaponKey:`coop_weapon_selection_${uid}${rescueProfileScope.suffix()}`,profile});
    return readSession(session.code);
  }
  if(action==='trail-gate-open'){
    const gates=squadTrailGates(session,missionDefinition(session));
    const gate=payload.gateId?gates.find(gate=>gate.id===payload.gateId):gates.find(gate=>gate.id==='trail_gate');
    if(!gate||gate.manual||session.status!=='active'||sessionPaused(session)||player.downed||player.hp<=0)throw Error('Open the marked gate with a standing soldier during the mission.');
    if(distance(player,gate)>missionMapTruth.TRAIL_GATE_RANGE)throw Error(`Move closer to ${gate.label} first.`);
    await setStateIfAbsent(trailGateKey(session,gate),{at:now,userId:uid});
    return session;
  }
  if(action==='field-use'){
    const mission=missionDefinition(session);
    const level=session.fieldVersion===1&&session.launchType==='shared-story'?session.storyMissionLevel:0;
    const crate=squadFieldCrate(session,mission,squadTrailGates(session,mission));
    const key=playerKey(session.code,uid);
    for(let attempt=0;attempt<4;attempt++){
      const latest=attempt?await readSession(session.code):session;
      if(!latest||latest.status!=='active'||sessionPaused(latest)||latest.encounterRunAt!==session.encounterRunAt||!latest.memberIds.includes(uid)){
        throw Error('Field actions require an active, unpaused mission.');
      }
      const before=await getState(key);
      const current=normalizePlayer(before,user,slot);
      syncEscortOwnership(latest,current);
      const elapsed=Math.max(0,sessionClockNow(latest,now)-latest.startedAt);
      const rescuedAt=mission.shelter&&payload.kind==='lead'
        ?shelterLeadTime(latest,await memberPlayers(latest),mission.civilians):latest.fieldLeadRescuedAt;
      const opportunity=fieldOperations.lead(level,mission.civilians,elapsed,rescuedAt);
      const result=fieldOperations.act(current.fieldOps,payload.kind,{level,crate,world:mission.world,player:{...current,armorCap:100},now:elapsed,wallNow:now,lead:opportunity});
      current.fieldOps=result.state;
      current.hp=Math.min(current.maxHp,current.hp+result.heal);
      current.armor=Math.min(100,current.armor+result.armor);
      if(payload.kind==='medkit'&&result.heal>0){
        current.gearAction=visibleGear.receipt('medkit',now,'',latest.startedAt);
      }
      if(payload.kind==='armor'&&result.armor>0){
        current.gearAction=visibleGear.receipt('armor',now,'',latest.startedAt);
      }
      if(await compareAndSetState(key,before,normalizePlayer(current,uid,slot)))return latest;
    }
    throw Error('Your field supplies changed. Try again.');
  }
  if(action==='route-choice'){
    if(session.launchType!=='shared-story'||session.routeVersion!==1||!missionRoutes.enabled(session.storyMissionLevel)||!['waiting','active'].includes(session.status))throw new Error('Route choices are available in active Shared Story missions 1–100.');
    if(!['direct','shelter'].includes(payload.choice))throw new Error('Choose Direct or Shelter route.');
    player.routeChoice=payload.choice;await writePlayer(session.code,player);return session;
  }
  if(action === 'tool-select'){
    if(session.status!=='waiting')throw new Error('Choose your rescue tool before deployment.');
    if(!rescueTools.DEFS[payload.toolId])throw new Error('Choose Smoke Grenade, Med Drone, or Signal Flare.');
    await invalidateReady(session,uid);player.rescueTool=rescueTools.create(payload.toolId);
    await writePlayer(session.code,player);return session;
  }
  if(action === "vote"){
    if(!postCampaignSession(session))throw new Error("Squad voting is available for Living World operations.");
    if(session.status!=="waiting")throw new Error("The response vote closes when deployment begins.");
    const option=postCampaign.responseById(payload?.optionId);
    if(!option)throw new Error("Choose a valid emergency response.");
    session.crisisVote=normalizeCrisisVote(session.crisisVote,session);
    session.crisisVote.votes[String(uid)]=option.id;
    session.crisisVote.resolvedOptionId="";session.crisisVote.resolvedAt=0;session.crisisVote.resolvedBy="";
    resolveCrisisVote(session);
    player.lastSeenAt=now;await writePlayer(session.code,player);
    return writeSession(session);
  }
  if(action === "radio"){
    if(session.status !== 'active')throw new Error('Radio is available during a mission.');
    const players=await memberPlayers(session),derived=sessionDerived(session,players,now);
    const civilians=civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds);
    player.radioSignal=fieldRadio.makeSignal({kind:payload.kind,player,tigers:derived.tigers,civilians,survival:session.launchType==='endless-survival',previous:player.radioSignal,now,runId:`${session.code}:${session.startedAt}`});
    await writePlayer(session.code,player);
    return session;
  }
  if(action === "handoff"){
    if(session.expedition)throw Error("The expedition checkpoint belongs to the captain.");
    if(session.hostId !== uid) throw new Error("Only the squad leader can hand off leadership.");
    if(session.memberIds.length !== 2) throw new Error("A teammate must be in the squad before handing off leadership.");
    const teammate = await readPlayer(session.code, session.memberIds.find((id)=>id !== uid), null, 1);
    if(now - teammate.lastSeenAt > 15000) throw new Error("Wait for your teammate to reconnect before handing off leadership.");
    session.hostId = teammate.userId;
    player.lastSeenAt = now;
    await writePlayer(session.code, player);
    return writeSession(session);
  }
  if(action === "pause" || action === "resume"){
    if(session.status !== "active") return session;
    if(!session.pausedBy || typeof session.pausedBy !== "object") session.pausedBy = {};
    if(action === "pause"){
      if(session.expedition)session.expeditionBoardingAt=0;
      if(!sessionPaused(session)) session.pausedAt = now;
      const reason=cleanText(payload.reason,20).toLowerCase();
      session.pausedBy[String(uid)] = ["inventory","controls","elite"].includes(reason)?reason:"shop";
      player.lastSeenAt = now;
      await writePlayer(session.code, player);
      return writeSession(session);
    }
    delete session.pausedBy[String(uid)];
    player.lastSeenAt = now;
    await writePlayer(session.code, player);
    if(!Object.keys(session.pausedBy).length && Number(session.pausedAt || 0) > 0){
      const pausedFor = Math.max(0, now - Number(session.pausedAt || now));
      session.startedAt += pausedFor;
      session.pausedAt = 0;
      const players = await memberPlayers(session);
      for(const row of players){
        if(Number(row.respawnAt || 0) > 0){
          row.respawnAt += pausedFor;
          await writePlayer(session.code, row);
        }
      }
    }
    return writeSession(session);
  }
  if(action === "start" || action === "restart" || action === "continue" || action === "replay"){
    if(session.expedition&&['continue','replay'].includes(action))throw Error('Choose the next stage or Replay from Rescue Mode.');
    if(session.hostId !== uid) throw new Error("Only the squad leader can start the mission.");
    const eventSchedule=rescueEvent.isEvent(session.launchType)?await rescueSchedule.read():null;
    if(eventSchedule&&eventSchedule.phase!=="active")throw new Error("The event is paused or closed. Existing active runs may finish; new attempts open when the event resumes.");
    if(session.memberIds.length < 2 && !postCampaignSession(session)&&session.launchType!=="monsoon-solo"&&!expedition.isSolo(session.launchType)) throw new Error("Invite one teammate before starting.");
    if(action === "start" && session.status !== "waiting") return session;
    if(action==='start'&&session.readyVersion===1&&session.memberIds.length===2){
      const members=await memberPlayers(session),markers=await readyMarkers(session,members);if((await Promise.all(members.map(async p=>!isReady(session,p,await readCoopProfile(p.userId),markers.get(p.userId),now)))).some(Boolean))throw Error('Both connected players must confirm I’m ready before deployment.');
    }
    const preparedRestart=action==='start'&&session.pendingDeployment==='restart';if(preparedRestart)action='restart';
    if(action === "restart" && session.status !== "failed" && !preparedRestart) throw new Error("Restart is available after the mission ends.");
    if(action==='replay'){
      if(session.status!=='complete')throw new Error('Replay is available after completing the mission.');
      if(!(await memberPlayers(session)).every(p=>p.rewardClaimed))throw new Error('Every player must claim the result before replaying.');
    }
    if(session.readyVersion===1&&session.memberIds.length===2&&['continue','replay','restart'].includes(action)&&!preparedRestart){
      if(action==='continue'){
        if(session.launchType!=='shared-story'||session.status!=='complete')throw Error('Finish this Story mission before continuing.');
        if(!(await memberPlayers(session)).every(p=>p.rewardClaimed))throw Error('Both players must claim this mission’s reward before continuing.');
        if(!EXPANDED_SHARED_STORY_MISSIONS[Number(session.storyMissionLevel)+1])throw Error('The Story campaign is complete.');
        session.storyMissionLevel++;
      }
      session.pendingDeployment=action==='restart'?'restart':'';session.readyRevision++;session.status='waiting';session.pausedBy={};session.pausedAt=0;
      return writeSession(session);
    }
    session.pendingDeployment='';
    if(session.expedition){session.expeditionMetricsVersion=action==='restart'?Number(session.expeditionMetricsVersion||0):1;session.expeditionPriorKills=action==='restart'?Number(session.expeditionPriorKills||0)+sessionDerived(session,await memberPlayers(session),now).tigerKills:0;}
    if(action==='restart'){session.missionElapsedMs=Number(session.missionElapsedMs||0)+Math.max(0,Number(session.completedAt||now)-session.startedAt);session.missionRestarts=Number(session.missionRestarts||0)+1;}
    else{session.missionElapsedMs=0;session.missionWipes=0;session.missionRestarts=0;session.debriefSurvivalKills=0;}
    if(action!=='restart')session.debriefVersion=1;
    if(action === "continue"){
      if(session.launchType !== "shared-story") throw new Error("Continue Together is available for Shared Story missions.");
      if(session.status !== "complete") throw new Error("Finish this mission before continuing.");
      const finishedPlayers = await memberPlayers(session);
      if(!finishedPlayers.every((row)=>row.rewardClaimed)) throw new Error("Both players must claim this mission's reward before continuing.");
      const nextLevel = Number(session.storyMissionLevel || 0) + 1;
      if(!EXPANDED_SHARED_STORY_MISSIONS[nextLevel]) throw new Error("The next Shared Story mission has not been converted yet. You may stay in the squad or leave.");
      session.storyMissionLevel = nextLevel;
    }
    if(postCampaignSession(session) && action === "start"){
      session.crisisVote=normalizeCrisisVote(session.crisisVote,session);
      if(session.memberIds.length===1 && !session.crisisVote.resolvedOptionId){
        session.crisisVote.votes[String(uid)]=session.crisisVote.votes[String(uid)]||postCampaign.RESPONSE_OPTIONS[0].id;
        resolveCrisisVote(session);
      }
      if(session.memberIds.length===2 && !session.crisisVote.resolvedOptionId)throw new Error("Both players must vote on the emergency response before deployment.");
      if(session.postCampaignOperation)session.postCampaignOperation.responseId=session.crisisVote.resolvedOptionId;
    }
    if(session.launchType === "shared-story" && Number(session.storyMissionLevel || 0) <= livingWorld.PILOT_MAX_MISSION){
      const hostProfile = await readCoopProfile(session.hostId);
      session.livingWorldMission = livingWorld.missionConsequences(hostProfile.livingWorld, session.storyMissionLevel, { playerCount:2 });
      const support = session.livingWorldMission?.support || {};
      for(const memberId of session.memberIds){
        const memberProfile = await readCoopProfile(memberId);
        memberProfile.supplies.medkits = Math.max(Number(memberProfile.supplies.medkits || 0), Number(support.medkitMinimum || 0));
        if(Number(support.armorFloor || 0) > 0) memberProfile.supplies.armorPlates = Math.max(Number(memberProfile.supplies.armorPlates || 0), 1);
        if(Number(support.ammoMinimum || 0) > 0){
          memberProfile.ammo.real = Math.max(Number(memberProfile.ammo.real || 0), Number(support.ammoMinimum));
          memberProfile.ammo.rubber = Math.max(Number(memberProfile.ammo.rubber || 0), Number(support.ammoMinimum));
        }
        memberProfile.ammo.rubber = Math.max(Number(memberProfile.ammo.rubber || 0), Number(support.rubberAmmoMinimum || 0));
        memberProfile.ammo.tranq = Math.max(Number(memberProfile.ammo.tranq || 0), Number(support.tranqMinimum || 0));
        await writeCoopProfile(memberProfile, memberId);
      }
    }else{
      session.livingWorldMission = normalizeLivingWorldMission(null);
    }
    const priorShelterPlayers=action==='restart'&&session.shelterVersion?await memberPlayers(session):null;
    const deployment=missionDefinition({...session,shelterVersion:0});
    session.status = "active";
    session.shelterSite=placeMissionShelter(deployment,session);
    session.shelterVersion=session.shelterSite?2:0;
    if(eventSchedule){session.eventStartedAt=now;session.eventDeadline=eventSchedule.endsAt;}
    session.startedAt = now;
    session.encounterVersion=2;
    session.encounterRunAt=now;
    session.packVersion=1;
    session.soundVersion=1;
    session.pursuitVersion=1;
    session.routeVersion=session.expedition?0:1;
    session.fieldVersion=session.expedition?0:1;session.fieldLeadRescuedAt=null;
    session.completedAt = 0;
    session.expeditionBoardingAt=0;
    session.corridorAttempt=crypto.randomUUID();
    session.expeditionBridgeOpen=false;
    session.failureReason = "";
    session.pausedAt = 0;
    session.pausedBy = {};
    session.survivalWave = 1;
    session.survivalWavesCleared = 0;
    session.survivalIntermissionUntil = 0;
    await writeSession(session.expedition ? {...session,status:"waiting"} : session);
    const mission = missionDefinition(session);
    const players = priorShelterPlayers||await memberPlayers(session);
    const completedCheckpointIndex = action === "restart"&&!session.expedition
      ? (mission.checkpoints || []).reduce((last, checkpoint, index)=>players.every((row)=>(row.checkpointIds || []).includes(checkpoint.id)) ? index : last, -1)
      : -1;
    const restartCheckpoint = completedCheckpointIndex >= 0 ? mission.checkpoints[completedCheckpointIndex] : null;
    session.escortOffer=null;
    if(!restartCheckpoint){session.escortOwners={};session.escortRevision=0;}
    await writeSession(session.expedition ? {...session,status:"waiting"} : session);
    for(const p of players){
      syncEscortOwnership(session,p);
      const def = ROLE_DEFS[p.role];
      const defaultSpawn = mission.spawns[p.slot === 0 ? 0 : 1];
      const spawn = restartCheckpoint
        ? { x:restartCheckpoint.x + (p.slot === 0 ? -42 : 42), y:restartCheckpoint.y + 54 }
        : defaultSpawn;
      p.expeditionFerryAt=0;
      p.hp = def.maxHp;
      p.maxHp = def.maxHp;
      p.armor = 100;
      p.tigerPin=null;p.pinResult=null;p.pendingTigerAttack=null;p.lastPinAt=0;
      p.lastRollAt=0;p.rollInvulnUntil=0;p.lastTigerRush=null;p.lastTigerContact=null;p.lastTigerImpact=null;p.magazine=null;p.gearAction=null;
      p.downed = false;
      p.livesRemaining = STARTING_LIVES;
      p.knockdowns = 0;
      p.respawnAt = 0;
      p.x = spawn.x;
      p.y = spawn.y;
      p.face = 0;
      p.moving = false;
      p.moveX = 0;
      p.moveY = 0;
      p.motionAt = now;
      p.ammoMode = session.launchType === "endless-survival" ? "real" : "rubber";
      if(session.launchType!=="endless-survival"&&p.prepAmmoMode==='real')p.ammoMode='real';
      delete p.prepAmmoMode;
      p.encounterReactions={};
      p.encounterBreaks={};
      p.lastGunshotNoise=null;
      p.pursuits={};
      p.routePrevented=0;
      p.fieldOps=fieldOperations.normalize();
      p.rescueTool=restartCheckpoint ? {...p.rescueTool,effect:null} : rescueTools.create(p.rescueTool?.id);
      if(!restartCheckpoint){
        p.civilianHealing={};
        p.bossDamage = 0;
        p.tigerDamage = {};
        p.lethalWoundedIds = [];
        p.rubberSlowUntil = {};
        p.killSites = {};
        p.captureSites = {};
        p.capturedIds = [];
        p.rescuedIds = [];
        p.debriefRecruitIds=[];
        p.securedCivilianIds = [];
        p.civilianEscorts = {};
        p.checkpointIds = [];
      }else{
        for(const id of (p.rescuedIds || [])){
          if((p.securedCivilianIds || []).includes(id))continue;
          p.civilianEscorts[id]={x:p.x,y:p.y+36,path:[],updatedAt:now};
        }
      }
      p.rewardClaimed = false;
      p.lastSeenAt = now;
      await writePlayer(session.code, p);
    }
    // Publish the active expedition only after every soldier has been reset.
    // Polling during a wipe restart must never simulate the old downed squad.
    if(session.expedition)await writeSession(session);
    return session;
  }
  if(session.status !== "active") throw new Error("The co-op mission is not active.");
  if(sessionPaused(session)) throw new Error("The squad mission is paused while a player uses Shop or Inventory.");
  if(player.downed){
    if(player.respawnAt > now) throw new Error("Your field life is bringing you back at Base Camp.");
    throw new Error("You are out of lives. Your teammate must revive you or the leader can restart after a squad wipe.");
  }
  if(action==='pin-assist'){
    return assistPin(session,player,payload,now);
  }
  if(['escort-offer','escort-accept','escort-decline','escort-recover'].includes(action)){
    session=await readSession(session.code);
    if(session.status!=='active'||sessionPaused(session))throw new Error('Escort transfers require an active, unpaused mission.');
    const players=await memberPlayers(session),mine=players.find(p=>p.userId===uid),other=players.find(p=>p.userId!==uid);
    if(mine?.downed)throw new Error('A downed soldier cannot take over an escort.');
    if(!other)throw new Error('A teammate must be in this mission.');
    const derived=sessionDerived(session,players,now),civilians=civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds);
    const offer=escortTeamwork.activeOffer(session.escortOffer,session,now);
    if(action==='escort-decline'){
      if(!offer||![offer.from,offer.to].includes(uid)||payload.offerId!==offer.id)throw new Error('That escort request has expired.');
      session.escortOffer=null;return writeSession(session);
    }
    if(action==='escort-offer'){
      if(offer)throw new Error('Accept, decline or cancel the existing escort request first.');
      if(other.downed||now-other.lastSeenAt>15000||distance(mine,other)>160)throw new Error('Meet your connected, standing teammate within 160m to offer a handoff.');
      const followers=escortTeamwork.followers(civilians,uid);
      if(!followers.length)throw new Error('No civilians are following you.');
      if(followers.some(c=>distance(c,other)>escortTeamwork.RANGE))throw new Error('Wait for all your followers to reach your teammate before offering a handoff.');
      session.escortOffer={id:`${uid}:${now}`,from:uid,to:other.userId,civilianIds:followers.map(c=>c.id),expiresAt:now+escortTeamwork.OFFER_MS,runId:`${session.code}:${session.startedAt}`};
      return writeSession(session);
    }
    let source,selected;
    if(action==='escort-accept'){
      if(!offer||offer.to!==uid||offer.from!==other.userId||payload.offerId!==offer.id)throw new Error('That escort request has expired or is not addressed to you.');
      source=other;
      if(source.downed||now-source.lastSeenAt>15000||distance(mine,source)>160)throw new Error('Both rescuers must remain nearby and connected. Use Recover Escort if the rescuer is down.');
      selected=escortTeamwork.followers(civilians,source.userId).filter(c=>offer.civilianIds.includes(c.id));
      if(selected.length!==offer.civilianIds.length||selected.some(c=>distance(c,mine)>escortTeamwork.RANGE))throw new Error('The followers moved or reached safety. Request a fresh handoff nearby.');
    }else{
      source=other;
      if(!source.downed)throw new Error('Escort recovery is only available when the other rescuer is down.');
      selected=escortTeamwork.transferable(civilians,source.userId,mine);
      if(!selected.length)throw new Error('Move within 200m of your downed teammate’s following civilians.');
    }
    const revision=Number(session.escortRevision||0);
    const reserved=await setStateIfAbsent(`live_squad_escort_${session.code}_${session.startedAt}_${revision}`,{at:now});
    if(!reserved)throw new Error('An escort transfer is already being processed. Refresh the squad and try again.');
    for(const c of selected){
      if(!mine.rescuedIds.includes(c.id))mine.rescuedIds.push(c.id);
      mine.civilianEscorts[c.id]=civilianRescue.start(c,mine,now);
      session.escortOwners[c.id]={userId:uid,x:c.x,y:c.y};
    }
    session.escortOffer=null;session.escortRevision=revision+1;
    await writePlayer(session.code,mine);
    return writeSession(session);
  }else if(action === 'tool-use'){
    const tool=player.rescueTool;
    rescueTools.ready(tool,now);
    const players=await memberPlayers(session);
    const derived=sessionDerived(session,players,now),civilians=civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds);
    let effect={x:player.x,y:player.y},message='',healTarget=null;
    if(tool.id==='smoke'){
      message='Smoke cover deployed for 8 seconds. Tiger pounces cannot hit soldiers inside the smoke.';
    }else if(tool.id==='trap'){
      if(waterTerrain.swimming(missionSceneWater(missionDefinition(session),session),player.x,player.y))throw Error('Place the Field Trap on dry ground.');
      effect.r=rescueTools.DEFS.trap.radius;
      message='Field Trap set. It will briefly hold the first tiger that enters its range.';
    }else if(tool.id==='med-drone'){
      healTarget=rescueTools.healingTarget(players,civilians,player);
      if(!healTarget)throw new Error('Nobody injured is within 360m. No Med Drone charge was used.');
      const target=healTarget.target,healed=Math.min(healTarget.kind==='soldier'?38:48,(target.maxHp||target.hpMax)-target.hp);
      effect={x:target.x,y:target.y,origin:{x:player.x,y:player.y},name:target.name||'Soldier',healed,targetId:target.userId||target.id};
      message=`Med Drone: ${effect.name} +${healed} HP.`;
    }else{
      const target=fieldRadio.guide({players,civilians,tigers:derived.tigers,mission:missionDefinition(session),checkpoints:missionDefinition(session).checkpoints,checkpointCompletedIds:derived.checkpointCompletedIds,capturedIds:derived.capturedIds,rescueHouse:rescueHouseFor(missionDefinition(session)),extraction:missionDefinition(session).extraction},uid);
      effect={...effect,origin:{x:player.x,y:player.y},target,extraction:missionDefinition(session).extraction};
      message='Signal Flare: the next real objective and extraction route are highlighted for 14 seconds.';
    }
    const reserved=await setStateIfAbsent(`live_squad_tool_${session.code}_${session.startedAt}_${uid}_${tool.uses}`,{at:now});
    if(!reserved)throw new Error('That tool activation is already being processed.');
    if(healTarget){
      if(healTarget.kind==='civilian')player.civilianHealing[healTarget.target.id]=Number(player.civilianHealing[healTarget.target.id]||0)+effect.healed;
      else if(healTarget.target.userId===uid)player.hp=Math.min(player.maxHp,player.hp+effect.healed);
      else{healTarget.target.hp=Math.min(healTarget.target.maxHp,healTarget.target.hp+effect.healed);await writePlayer(session.code,healTarget.target);}
    }
    player.rescueTool=rescueTools.used(tool,effect,message,now);
    player.gearAction=visibleGear.receipt(tool.id,now,'',session.startedAt);
    if(tool.id==='smoke'){
      const rows=players.map(p=>p.userId===player.userId?player:p);
      recordSmokeBreaks(session,player,rows,derived.tigers,now);
      if(session.pursuitVersion===1)for(const t of derived.tigers){
        const previous=tigerPursuit.latest(rows.map(p=>p.pursuits?.[t.id]),session.encounterRunAt),target=previous&&rows.find(p=>String(p.userId)===previous.targetId);
        if(previous&&(rescueTools.smokeAt(rows,t,now)||target&&rescueTools.smokeAt(rows,target,now))){
          player.pursuits[t.id]=tigerPursuit.step(t,previous,rows,sessionClockNow(session,now)-session.startedAt,{wallAt:now,allowStart:false,world:missionDefinition(session).world,smokes:rows.map(p=>p.rescueTool?.effect).filter(e=>e?.kind==='smoke')});
        }
      }
    }
    player.lastSeenAt=now;await writePlayer(session.code,player);
  }else if(action === "roll"){
    if(now-Number(player.lastRollAt||0)<2800)throw Error('Roll is cooling down.');
    const angle=Number.isFinite(Number(payload.face))?Number(payload.face):Number(player.face)||0;
    const mission=missionDefinition(session),{world}=mission;
    const pending=player.pendingTigerAttack;
    player.rollFromX=player.x;player.rollFromY=player.y;
    player.lastRollAt=now;player.rollInvulnUntil=now+650;player.pendingTigerAttack=null;
    player.gearAction=null;
    const target={x:clamp(player.x+Math.cos(angle)*80,24,world.width-24),y:clamp(player.y+Math.sin(angle)*80,24,world.height-24)};
    const passage=civilianRescue.shelterStep(mission.shelter,player,target);
    const landed=await squadTrailGateStep(session,mission,player,passage,now);
    const miss=tigerEncounters.missedClaw(pending,{...landed,userId:player.userId},now,session.code+":"+session.startedAt);
    if(miss)player.lastTigerContact=miss;
    const rush=tigerEncounters.rushEvent(pending,landed,now,session.code+":"+session.startedAt,true);
    if(rush)player.lastTigerRush=rush;
    player.x=landed.x;player.y=landed.y;
    player.lastSeenAt=now;await writePlayer(session.code,player);
  }else if(action === "ammo-mode"){
    if(session.launchType === "endless-survival") throw new Error("Endless Survival is kill-only and uses Real ammunition only.");
    player.ammoMode = ammoRules.normalizeAmmoMode(payload.ammoMode, "real") === "rubber" ? "rubber" : "real";
    if(player.gearAction?.kind==='reload')player.gearAction=null;
    player.lastSeenAt = now;
    await writePlayer(session.code, player);
  }else if(action === "attack"){
    const players = await memberPlayers(session);
    const tigers = tigerSnapshots(session, players, now).filter((t)=>!t.defeated);
    const requestedId = cleanText(payload.tigerId, 32);
    const target = requestedId ? tigers.find((t)=>t.id === requestedId) : tigers.sort((a,b)=>distance(player,a)-distance(player,b))[0];
    if(!target) throw new Error("The tiger threat is already cleared.");
    if(distance(player, target) > (target.boss ? 178 : 164)) throw new Error(`Move closer to ${target.name}.`);
    if(now - player.lastAttackAt < 560) throw new Error("Weapon is cooling down.");
    const def = ROLE_DEFS[player.role];
    const combo = clamp(payload.combo || 0, 0, 3);
    const ammoMode = session.launchType === "endless-survival" ? "real" : (player.ammoMode === "rubber" ? "rubber" : "real");
    const profile = await readCoopProfile(user);
    if(Number(profile.ammo[ammoMode] || 0) < 1) throw new Error(`You are out of ${ammoMode === "rubber" ? "Rubber" : "Real"} rounds. Open the co-op Shop to restock.`);
    const weapon = coopWeapon(profile);
    const rawHit = Math.max(1, Math.round((def.damage + combo * 2) * Number(weapon.damageMultiplier || 1)));
    const hit = ammoMode === "rubber"
      ? Math.max(1, Math.round(rawHit * ammoRules.damageMultiplier("rubber")))
      : Math.max(1, Math.round(rawHit * 1.18));
    const appliedHit = ammoMode === "rubber" ? Math.min(hit, Math.max(0, Number(target.hp || 0) - 1)) : hit;
    if(!player.tigerDamage || typeof player.tigerDamage !== "object") player.tigerDamage = {};
    player.tigerDamage[target.id] = clamp(Number(player.tigerDamage[target.id] || 0) + appliedHit, 0, target.hpMax);
    if(ammoMode === "real"){
      if(!Array.isArray(player.lethalWoundedIds)) player.lethalWoundedIds = [];
      if(!player.lethalWoundedIds.includes(target.id)) player.lethalWoundedIds.push(target.id);
      if(appliedHit >= Number(target.hp || 0)){
        if(!player.killSites || typeof player.killSites !== "object") player.killSites = {};
        player.killSites[target.id] = { x:Number(target.x), y:Number(target.y), killedAt:now };
      }
    }else{
      if(!player.rubberSlowUntil || typeof player.rubberSlowUntil !== "object") player.rubberSlowUntil = {};
      player.rubberSlowUntil[target.id] = now + 5200;
      if(session.encounterVersion===2){
        const at=Math.max(0,sessionClockNow(session,now)-session.startedAt);
        const cooldownUntil=Math.max(0,...players.map(p=>p.encounterReactions?.[target.id]).filter(r=>r?.runAt===session.encounterRunAt).map(r=>r.cooldownUntil));
        const retreat=tigerEncounters.retreat({...target,hp:Math.max(1,Number(target.hp)-appliedHit)},player,at,{survival:session.launchType==='endless-survival',requiredCapture:Number(missionDefinition(session).captureRequired||0)>0,engaged:target.pursuitManaged,cooldownUntil});
        if(retreat){player.encounterReactions=player.encounterReactions||{};player.encounterReactions[target.id]={...retreat,runAt:session.encounterRunAt};}
      }
    }
    if(target.boss) player.bossDamage = clamp(player.bossDamage + appliedHit, 0, BOSS_HP_MAX);
    player.lastAttackAt = now;
    player.lastNoiseAt = now;
    player.lastHitTigerId=target.id;
    player.lastHitKind=ammoMode;
    player.lastNoiseX = Number(player.x);
    player.lastNoiseY = Number(player.y);
    player.lastNoiseIntensity = 1.35;
    player.lastNoiseSource = "gunshot";
    player.face=Math.atan2(target.y-player.y,target.x-player.x);
    player.lastGunshotNoise={x:Number(player.x),y:Number(player.y),at:now,source:'gunshot'};
    if(session.pursuitVersion===1&&target.pursuitManaged){
      const previous=tigerPursuit.latest(players.map(p=>p.pursuits?.[target.id]),session.encounterRunAt);
      if(previous)player.pursuits[target.id]=tigerPursuit.step({...target,hp:Math.max(0,target.hp-appliedHit),rubberSlowed:ammoMode==='rubber'||target.rubberSlowed},previous,players,sessionClockNow(session,now)-session.startedAt,{wallAt:now,allowStart:false,world:missionDefinition(session).world});
    }
    player.lastSeenAt = now;
    const readyMagazine=combatInterface.magazine(profile,player,session.launchType==='endless-survival',weapon.capacity);
    player.magazine={weaponId:readyMagazine.weaponId,mode:readyMagazine.mode,loaded:Math.max(0,readyMagazine.loaded-1)};
    player.gearAction=readyMagazine.loaded===1&&readyMagazine.reserve>0
      ?visibleGear.receipt('reload',now,weapon.id,session.startedAt,'',120)
      :null;
    profile.ammo[ammoMode] -= 1;
    if(ammoMode === "real" && appliedHit >= Number(target.hp || 0)) profile.stats.kills += 1;
    await writeCoopProfile(profile, user);
    recordCombatPresentation(session,player,target,ammoMode,now,{killed:ammoMode==='real'&&appliedHit>=Number(target.hp||0)});
    await writePlayer(session.code, player);
  }else if(action === "capture"){
    if(session.launchType === "endless-survival") throw new Error("Capture is disabled in Endless Survival. Eliminate every tiger to clear the wave.");
    const players = await memberPlayers(session);
    const tigers = tigerSnapshots(session, players, now).filter((t)=>!t.defeated);
    const requestedId = cleanText(payload.tigerId, 32);
    const target = requestedId ? tigers.find((t)=>t.id === requestedId) : tigers.sort((a,b)=>distance(player,a)-distance(player,b))[0];
    if(!target) throw new Error("This tiger was already captured or cleared.");
    if(target.capturable === false || target.faction === "government") throw new Error("Government response units cannot be tranquilized or captured.");
    if(distance(player, target) > (target.boss ? 178 : 164)) throw new Error(`Move closer to ${target.name}.`);
    if(target.lethalWounded) throw new Error("Capture blocked: Real ammunition caused a lethal injury. Use Rubber ammunition on a fresh tiger.");
    if(Number(target.hp || 0) > Number(target.hpMax || 1) * 0.30) throw new Error("Weaken the tiger to 30% health before capture.");
    const [profile,captureAccount]=await Promise.all([readCoopProfile(user),eliteStore.get(uid).catch(()=>null)]);
    if(profile.ammo.tranq < 1) throw new Error("You are out of Tranq Charges. Restock in the co-op Shop.");
    // Freeze the captor's verified finish, bypassing the short visual cache.
    const captureAppearance=captureAccount?eliteStore.catalog.appearance(captureAccount.owned,captureAccount.selection):{};
    const captured = await setStateIfAbsent(`live_squad_capture_${session.code}_${session.startedAt}_${target.id}`, { userId:uid, capturedAt:now });
    if(!captured) throw new Error("Your teammate already captured this tiger.");
    if(!Array.isArray(player.capturedIds)) player.capturedIds = [];
    if(!player.capturedIds.includes(target.id)) player.capturedIds.push(target.id);
    if(!player.captureSites || typeof player.captureSites !== "object") player.captureSites = {};
    player.captureSites[target.id] = { ...waterTerrain.dryPoint(missionSceneWater(missionDefinition(session),session),Number(target.x),Number(target.y)), capturedAt:now, livery:captureAppearance.equipment==='rescue_equipment'?'rescue_equipment':'' };
    player.lastAttackAt = now;
    player.lastSeenAt = now;
    profile.ammo.tranq -= 1;
    profile.stats.captures += 1;
    profile.sanctuary = sanctuarySystem.addCapture(profile.sanctuary, target, {
      source:"shared-story",
      receipt:`${session.code}:${session.startedAt}:${target.id}`,
      mission:Number(session.storyMissionLevel || 0),
      boss:!!target.boss,
      condition:72,
    }).state;
    await writeCoopProfile(profile, user);
    player.lastHitTigerId=target.id;
    player.lastHitKind='tranq';
    player.gearAction=profile.ammo.tranq>0
      ?visibleGear.receipt('reload',now,'W_TRQ_RIFLE',session.startedAt,'',160)
      :null;
    recordCombatPresentation(session,player,target,'tranq',now,{captured:true});
    await writePlayer(session.code, player);
  }else if(action === "rescue"){
    const id = cleanText(payload.civilianId, 24);
    const rescueMission = missionDefinition(session);
    const civilian = rescueMission.civilians.find((c)=>c.id === id);
    if(!civilian) throw new Error("Civilian not found.");
    if(rescueMission.checkpointsBeforeRescue){
      const routePlayers = await memberPlayers(session);
      const routeState = sessionDerived(session, routePlayers, now);
      if(routeState.checkpointCompletedIds.length < (rescueMission.checkpoints || []).length){
        throw new Error(session.expedition?"Complete the marked route objective before escorting survivors.":"Search all marked homes with your teammate before rescuing survivors.");
      }
    }
    if(distance(player, civilian) > 82) throw new Error("Move closer to the civilian.");
    const routePlayers = await memberPlayers(session);
    const currentOwner = civilianOwner(session,routePlayers,id);
    if(currentOwner && currentOwner.userId !== uid) throw new Error(`${civilian.name} is already following your teammate.`);
    const reserved = currentOwner || await setStateIfAbsent(`live_squad_rescue_${session.code}_${session.startedAt}_${id}`, { userId:uid, rescuedAt:now });
    if(!reserved) throw new Error(`${civilian.name} is already following your teammate.`);
    if(!player.rescuedIds.includes(id)) player.rescuedIds.push(id);
    if(!player.civilianEscorts[id]) player.civilianEscorts[id]=civilianRescue.start(civilian,player,now);
    if(!currentOwner){
      player.civilianEscorts[id].rescueAssistAt=now;
      if(!Array.isArray(player.debriefRecruitIds))player.debriefRecruitIds=[];
      if(!player.debriefRecruitIds.includes(id))player.debriefRecruitIds.push(id);
      if(session.shelterVersion!==2)await changeCoopStat(user,"rescues",1);
    }
    player.lastSeenAt = now;
    await writePlayer(session.code, player);
  }else if(action === "deliver"){
    const rescueMission = missionDefinition(session);
    if(rescueMission.shelter)return admitShelterFollowers(session,rescueMission,user,slot);
    const rescueHouse = rescueHouseFor(rescueMission);
    if(distance(player, rescueHouse) > rescueHouse.r) throw new Error("Bring your following civilians inside the Rescue House circle first.");
    const alreadySafe=new Set((await memberPlayers(session)).flatMap(p=>p.securedCivilianIds||[]));
    const ownedFollowing = (player.rescuedIds || []).filter((id)=>!alreadySafe.has(id) && (!escortOwnerId(session,id) || escortOwnerId(session,id)===uid));
    if(!ownedFollowing.length) throw new Error("No civilians are following you right now.");
    for(const id of ownedFollowing){
      const escort=player.civilianEscorts[id];
      if(escort && distance(escort,rescueHouse)>rescueHouse.r+55) throw new Error("Wait for your following civilians to reach the Rescue House, then tap Take to House.");
    }
    for(const id of ownedFollowing){
      const escort=player.civilianEscorts[id] || {x:player.x,y:player.y};
      player.civilianEscorts[id]={...escort,path:[],arrival:civilianRescue.arrival(escort,{x:rescueHouse.x,y:rescueHouse.y+42},now)};
    }
    if(!Array.isArray(player.securedCivilianIds)) player.securedCivilianIds = [];
    player.securedCivilianIds.push(...ownedFollowing);
    player.securedCivilianIds = [...new Set(player.securedCivilianIds)];
    if(session.fieldVersion===1&&session.fieldLeadRescuedAt===null){
      const elapsed=Math.max(0,sessionClockNow(session,now)-session.startedAt),lead=fieldOperations.lead(session.storyMissionLevel,rescueMission.civilians,elapsed,null);
      if(lead&&ownedFollowing.includes(lead.id)){session.fieldLeadRescuedAt=elapsed;await writeSession(session);}
    }
    player.lastSeenAt = now;
    await writePlayer(session.code, player);
  }else if(action === "revive"){
    const targetId = userIdOf(payload.targetUserId);
    if(!targetId || targetId === uid || !session.memberIds.includes(targetId)) throw new Error("Teammate not found.");
    const targetSlot = session.memberIds.indexOf(targetId);
    const target = await readPlayer(session.code, targetId, targetId, targetSlot);
    if(!target.downed) throw new Error("Your teammate is already standing.");
    if(distance(player, target) > 108) throw new Error("Move closer to your teammate.");
    target.downed = false;
    target.hp = Math.max(45, Math.round(target.maxHp * 0.5));
    target.respawnAt = 0;
    target.lastHazardAt = now;
    player.revives = clamp(player.revives + 1, 0, 999);
    player.lastSeenAt = now;
    await writePlayer(session.code, target);
    await writePlayer(session.code, player);
    await changeCoopStat(user, "revives", 1);
  }
  return session;
}

async function claimExpeditionStage(session){
  const players=await memberPlayers(session);
  const derived=sessionDerived(session,players);
  const mission=missionDefinition(session);
  const saved=await expeditionStore.save(session,{
    corridorStages:session.expedition.id==='wildlife-corridor'?3:null,
    cargoReleased:session.expedition.id==='wildlife-corridor'&&session.expedition.stage===3?(session.expedition.cargo||[]).map(t=>({...t,status:'released',habitat:'Wildlife Corridor protected reserve'})):[],
    recordVersion:session.expeditionMetricsVersion===1?1:0,rescueRequired:mission.rescueRequired,
    durationMs:session.debriefVersion&&session.completedAt>=session.startedAt?Number(session.missionElapsedMs||0)+session.completedAt-session.startedAt:null,
    wipes:session.debriefVersion?session.missionWipes:null,
    mode:expedition.isSolo(session.launchType)?'Solo':'Co-op',
    team:await Promise.all(players.map(async p=>{
      const profile=await readCoopProfile(p.userId);
      return {userId:p.userId,name:p.name,appearance:await require('./expedition-mastery-store').appearance(p.userId,await eliteStore.visual(p.userId).catch(()=>({}))),
        uniformPalette:masteryRewards.uniformPalette(masteryRewards.identity(profile.missionDebriefs,'coop').uniform?.id)};
    })),
    survivors:mission.civilians.filter(row=>derived.securedCivilianIds.includes(row.id)).map(row=>row.name),
    capturedTigers:mission.tigers.filter(t=>derived.capturedIds.includes(t.id)).map(t=>({id:t.id,name:t.name||t.alias||t.type,type:t.type,boss:!!t.boss})),
    evacuees:mission.civilians.filter(c=>derived.securedCivilianIds.includes(c.id)).map(c=>({id:c.id,name:c.name,look:c.look,child:c.child===true})),
    captures:derived.capturedIds.length,kills:derived.tigerKills+Number(session.expeditionPriorKills||0),
    ferryUsed:!!mission.ferry&&players.every(p=>p.expeditionFerryAt>0),
    stabilized:civilianSnapshots(session,players,derived.rescuedIds,derived.securedCivilianIds).filter(c=>c.hp===100&&mission.civilians.find(source=>source.id===c.id)?.injured).length,
  });
  await require('./expedition-mastery-store').creditRun(saved);
  return saved;
}

async function claimReward(session, user){
  const uid = userIdOf(user);
  const slot = session.memberIds.indexOf(uid);
  if(slot < 0) throw new Error("You are not a member of this squad.");
  if(session.status !== "complete") throw new Error("Complete the mission before claiming rewards.");
  if(session.expedition)return {expedition:await claimExpeditionStage(session)};
  const player = await readPlayer(session.code, uid, user, slot);
  const firstClaim = !player.rewardClaimed;
  player.rewardClaimed = true;
  await writePlayer(session.code, player);
  const sharedStory = session.launchType === "shared-story";
  const sharedLevel = sharedStory ? clamp(Math.floor(Number(session.storyMissionLevel || 1)), 1, 100) : 0;
  const sharedRewards = {
    1:{ cash:1800, perkPoints:1, seasonPoints:6, badge:"Shared Story First Patrol" },
    2:{ cash:2050, perkPoints:1, seasonPoints:7, badge:"Farm Road Guardians" },
    3:{ cash:2250, perkPoints:1, seasonPoints:8, badge:"First Encounter Duo" },
    4:{ cash:2450, perkPoints:1, seasonPoints:9, badge:"Jungle Hut Rescue" },
    5:{ cash:2700, perkPoints:1, seasonPoints:10, badge:"Jungle Trail Team" },
    6:{ cash:2950, perkPoints:1, seasonPoints:11, badge:"Tall Grass Patrol" },
    7:{ cash:3200, perkPoints:1, seasonPoints:12, badge:"Injured Escort Team" },
    8:{ cash:3500, perkPoints:2, seasonPoints:13, badge:"First Research Capture" },
    9:{ cash:3850, perkPoints:2, seasonPoints:14, badge:"Village Gate Defenders" },
    10:{ cash:4500, perkPoints:2, seasonPoints:16, badge:"Village Alpha Breakers" },
    11:{ cash:4800, perkPoints:2, seasonPoints:17, badge:"Narrow Path Guides" },
    12:{ cash:5100, perkPoints:2, seasonPoints:18, badge:"Blood Aggression Control" },
    13:{ cash:5450, perkPoints:2, seasonPoints:19, badge:"Double Research Capture" },
    14:{ cash:5800, perkPoints:2, seasonPoints:20, badge:"Doctor Amara Guard" },
    15:{ cash:6200, perkPoints:2, seasonPoints:21, badge:"Caravan Ambush Response" },
    16:{ cash:6600, perkPoints:3, seasonPoints:22, badge:"Forest Escort Team" },
    17:{ cash:7000, perkPoints:3, seasonPoints:23, badge:"Village Children Rescue" },
    18:{ cash:7500, perkPoints:3, seasonPoints:24, badge:"Aggressive Pack Researchers" },
    19:{ cash:8200, perkPoints:3, seasonPoints:26, badge:"Swarm Survivors" },
    20:{ cash:9500, perkPoints:4, seasonPoints:30, badge:"Blood Tiger Breakers" },
    21:{ cash:9900, perkPoints:4, seasonPoints:31, badge:"Deep Jungle Researchers" },
    22:{ cash:10300, perkPoints:4, seasonPoints:32, badge:"Tall Grass Trackers" },
    23:{ cash:11000, perkPoints:4, seasonPoints:34, badge:"Veil Tiger Researchers" },
    24:{ cash:11400, perkPoints:4, seasonPoints:35, badge:"River Trail Guides" },
    25:{ cash:11900, perkPoints:4, seasonPoints:36, badge:"Jungle Bridge Defenders" },
    26:{ cash:12400, perkPoints:4, seasonPoints:37, badge:"Lost Hunter Rescue" },
    27:{ cash:12900, perkPoints:5, seasonPoints:38, badge:"Abandoned Camp Escorts" },
    28:{ cash:13750, perkPoints:5, seasonPoints:40, badge:"Deep Pack Survivors" },
    29:{ cash:14600, perkPoints:5, seasonPoints:42, badge:"Helicopter Evac Team" },
    30:{ cash:16000, perkPoints:6, seasonPoints:46, badge:"Stealth Tiger Breakers" },
    31:{ cash:16600, perkPoints:6, seasonPoints:47, badge:"Abandoned Home Searchers" },
    32:{ cash:17200, perkPoints:6, seasonPoints:48, badge:"Village Street Patrol" },
    33:{ cash:17900, perkPoints:6, seasonPoints:50, badge:"Survivor Safe Route" },
    34:{ cash:18750, perkPoints:6, seasonPoints:52, badge:"Triple Capture Researchers" },
    35:{ cash:19600, perkPoints:6, seasonPoints:54, badge:"Evacuation Convoy Guard" },
    36:{ cash:20500, perkPoints:7, seasonPoints:56, badge:"Doctor Imani Protection" },
    37:{ cash:21500, perkPoints:7, seasonPoints:58, badge:"Burning Village Rescuers" },
    38:{ cash:22600, perkPoints:7, seasonPoints:60, badge:"Town Center Defenders" },
    39:{ cash:23800, perkPoints:7, seasonPoints:62, badge:"Massive Pack Survivors" },
    40:{ cash:25000, perkPoints:8, seasonPoints:65, badge:"Twin Alpha Breakers" },
    41:{ cash:25750, perkPoints:8, seasonPoints:67, badge:"Broken Bridge Guides" },
    42:{ cash:26500, perkPoints:8, seasonPoints:69, badge:"Riverbank Defenders" },
    43:{ cash:27400, perkPoints:8, seasonPoints:71, badge:"Currentstripe Researchers" },
    44:{ cash:28300, perkPoints:8, seasonPoints:73, badge:"Wounded Water Rescue" },
    45:{ cash:29250, perkPoints:8, seasonPoints:75, badge:"River Crossing Breakers" },
    46:{ cash:30250, perkPoints:9, seasonPoints:78, badge:"River Supply Guardians" },
    47:{ cash:31300, perkPoints:9, seasonPoints:81, badge:"River Camp Lifeline" },
    48:{ cash:32400, perkPoints:9, seasonPoints:84, badge:"Rescue Boat Defenders" },
    49:{ cash:33600, perkPoints:9, seasonPoints:87, badge:"Delta Pack Survivors" },
    50:{ cash:35000, perkPoints:10, seasonPoints:92, badge:"Giant River Tiger Breakers" },
    51:{ cash:35900, perkPoints:10, seasonPoints:94, badge:"Mountain Village Guides" },
    52:{ cash:36800, perkPoints:10, seasonPoints:96, badge:"Cliffside Defenders" },
    53:{ cash:37800, perkPoints:10, seasonPoints:98, badge:"Silverpeak Researchers" },
    54:{ cash:38800, perkPoints:10, seasonPoints:100, badge:"Climber Rescue Team" },
    55:{ cash:39900, perkPoints:10, seasonPoints:103, badge:"Mountain Road Breakers" },
    56:{ cash:41000, perkPoints:11, seasonPoints:106, badge:"Canyon Caravan Guard" },
    57:{ cash:42200, perkPoints:11, seasonPoints:109, badge:"Whiteout Trackers" },
    58:{ cash:43500, perkPoints:11, seasonPoints:112, badge:"Mountain Air Rescue" },
    59:{ cash:44900, perkPoints:11, seasonPoints:116, badge:"Mountain Swarm Survivors" },
    60:{ cash:46500, perkPoints:12, seasonPoints:122, badge:"Mountain Alpha Breakers" },
    61:{ cash:48200, perkPoints:12, seasonPoints:125, badge:"Deep Research Guides" },
    62:{ cash:49900, perkPoints:12, seasonPoints:128, badge:"Cave Entrance Breakers" },
    63:{ cash:51800, perkPoints:12, seasonPoints:132, badge:"Four-Tiger Research Team" },
    64:{ cash:53700, perkPoints:13, seasonPoints:135, badge:"Cave Tunnel Lifeline" },
    65:{ cash:55800, perkPoints:13, seasonPoints:138, badge:"Territory Pack Survivors" },
    66:{ cash:58000, perkPoints:13, seasonPoints:142, badge:"Temporary Base Defenders" },
    67:{ cash:60300, perkPoints:13, seasonPoints:146, badge:"Night Stalker Breakers" },
    68:{ cash:62700, perkPoints:13, seasonPoints:150, badge:"Research Equipment Guard" },
    69:{ cash:65300, perkPoints:14, seasonPoints:156, badge:"Extreme Aggression Survivors" },
    70:{ cash:69000, perkPoints:15, seasonPoints:165, badge:"Legendary Blood Tiger Breakers" },
    71:{ cash:71800, perkPoints:15, seasonPoints:169, badge:"Jungle Center Lifeline" },
    72:{ cash:74700, perkPoints:15, seasonPoints:173, badge:"All-Directions Responders" },
    73:{ cash:77800, perkPoints:15, seasonPoints:178, badge:"Elite Hunter Researchers" },
    74:{ cash:81000, perkPoints:16, seasonPoints:183, badge:"Dangerous Caravan Guard" },
    75:{ cash:84400, perkPoints:16, seasonPoints:188, badge:"Tiger King Swarm Survivors" },
    76:{ cash:87900, perkPoints:16, seasonPoints:194, badge:"Lost Patrol Rescue Team" },
    77:{ cash:91600, perkPoints:16, seasonPoints:200, badge:"Final Village Lifeline" },
    78:{ cash:95500, perkPoints:17, seasonPoints:207, badge:"King's Ambush Survivors" },
    79:{ cash:99600, perkPoints:17, seasonPoints:214, badge:"Tiger King Vanguard Breakers" },
    80:{ cash:105000, perkPoints:18, seasonPoints:225, badge:"Tiger King Breakers" },
    81:{ cash:109000, perkPoints:18, seasonPoints:231, badge:"Hidden Jungle Research Guides" },
    82:{ cash:113200, perkPoints:18, seasonPoints:237, badge:"Rare Tiger Trackers" },
    83:{ cash:117600, perkPoints:18, seasonPoints:243, badge:"Shadeclaw Researchers" },
    84:{ cash:122200, perkPoints:19, seasonPoints:250, badge:"Ancient Ruins Lifeline" },
    85:{ cash:127000, perkPoints:19, seasonPoints:257, badge:"Ruins Guardian Breakers" },
    86:{ cash:132000, perkPoints:19, seasonPoints:264, badge:"Excavation Team Defenders" },
    87:{ cash:137300, perkPoints:19, seasonPoints:272, badge:"Hidden Jungle Air Rescue" },
    88:{ cash:142900, perkPoints:20, seasonPoints:280, badge:"Extreme Jungle Survivors" },
    89:{ cash:148800, perkPoints:20, seasonPoints:289, badge:"Phantom Vanguard Breakers" },
    90:{ cash:156000, perkPoints:21, seasonPoints:300, badge:"Phantom Tiger Breakers" },
    91:{ cash:163000, perkPoints:21, seasonPoints:310, badge:"Jungle Core Lifeline" },
    92:{ cash:170200, perkPoints:21, seasonPoints:320, badge:"Ancient Aggression Survivors" },
    93:{ cash:177700, perkPoints:22, seasonPoints:331, badge:"Guardian Tiger Researchers" },
    94:{ cash:185500, perkPoints:22, seasonPoints:342, badge:"Ancient Convoy Guardians" },
    95:{ cash:193600, perkPoints:22, seasonPoints:353, badge:"Ancient Assault Survivors" },
    96:{ cash:202000, perkPoints:23, seasonPoints:365, badge:"Trapped Patrol Rescue Team" },
    97:{ cash:210700, perkPoints:23, seasonPoints:377, badge:"Final Airlift Defenders" },
    98:{ cash:219700, perkPoints:24, seasonPoints:390, badge:"Final Swarm Survivors" },
    99:{ cash:229000, perkPoints:24, seasonPoints:403, badge:"Ancient Temple Vanguard" },
    100:{ cash:240000, perkPoints:25, seasonPoints:420, badge:"Ancient Tiger Legends" },
  };
  const operationRewards = {
    "live-squad":{ cash:6500, perkPoints:1, seasonPoints:12, badge:"Night Fang First Response" },
    "tiger-den":{ cash:8200, perkPoints:2, seasonPoints:16, badge:"Stoneclaw Den Breaker" },
    "village-siege":{ cash:9600, perkPoints:2, seasonPoints:20, badge:"Suncrest Village Shield" },
    "convoy-rescue":{ cash:11200, perkPoints:3, seasonPoints:24, badge:"Redwood Convoy Guardian" },
    "alpha-hunt":{ cash:13000, perkPoints:3, seasonPoints:28, badge:"Ghoststripe Apex Hunter" },
    "monsoon-solo":{cash:1800,perkPoints:1,seasonPoints:6,badge:"Monsoon Solo Rescuer"},
    "monsoon-rescue":{cash:2500,perkPoints:1,seasonPoints:8,badge:"Monsoon Squad Rescuer"},
    "storm-extraction":{ cash:15000, perkPoints:4, seasonPoints:32, badge:"Tempest Coast Lifeline" },
    "crisis-settlement-siege":{ cash:18000, perkPoints:4, seasonPoints:38, badge:"Living World Settlement Shield" },
    "crisis-escaped-alpha":{ cash:24000, perkPoints:5, seasonPoints:46, badge:"Living World Alpha Recovery" },
    "crisis-government-raid":{ cash:22000, perkPoints:5, seasonPoints:44, badge:"Living World Crisis Survivor" },
  };
  const operationId = normalizeLaunchType(session.launchType);
  const survivalWaves = clamp(Math.floor(Number(session.survivalWavesCleared || 0)), 3, 50);
  const operationReward = operationId === "endless-survival"
    ? {
        cash:6000 + survivalWaves * 2500,
        perkPoints:1 + Math.floor(survivalWaves / 3),
        seasonPoints:10 + survivalWaves * 4,
        badge:"Last Stand Survivor",
      }
    : (operationRewards[operationId] || operationRewards["live-squad"]);
  const auditPlayers = await memberPlayers(session);
  const auditDerived = sessionDerived(session, auditPlayers, nowMs());
  const governmentAudit = {
    runId:`coop:${session.code}:${uid}`,
    mode:operationId === "endless-survival" ? "Survival" : (sharedStory ? "Story" : "Arcade"),
    captures:auditDerived.capturedIds.length,
    kills:auditDerived.tigerKills,
    evac:auditDerived.securedCivilianIds.length,
    civDead:0,
    exempt:operationId === "endless-survival",
  };
  const baseAwardedReward = sharedStory ? sharedRewards[sharedLevel] : operationReward;
  const responseReward=postCampaign.responseById(session?.crisisVote?.resolvedOptionId||session?.postCampaignOperation?.responseId);
  const eventBonus=postCampaignSession(session)?Math.max(0,Number(session.postCampaignOperation?.rewardBonusCash||0)):0;
  const awardedReward={...baseAwardedReward,cash:Math.max(0,Number(baseAwardedReward.cash||0))+eventBonus+(postCampaignSession(session)?Math.max(0,Number(responseReward?.rewardBonusCash||0)):0)};
  let profile = await readCoopProfile(user);
  const crisisRunId = postCampaignSession(session) ? cleanText(session.postCampaignOperation?.runId, 100) : "";
  const receipt = crisisRunId
    ? `post-crisis:${crisisRunId}:${uid}`
    : `${sharedStory ? `shared-story-${sharedLevel}` : operationId}:${session.code}:${uid}${rescueEvent.isEvent(session.launchType)?":"+(session.eventStartedAt||session.startedAt):""}`;
  let livingWorldOutcome = null;
  let sanctuaryCare = null;
  const rewardApplied = (firstClaim||rescueEvent.isEvent(session.launchType)) && !profile.rewardReceipts[receipt];
  if(rewardApplied){
    profile.rewardReceipts[receipt] = nowMs();
    profile.funds += Math.max(0, Number(awardedReward.cash || 0));
    profile.perkPoints += Math.max(0, Number(awardedReward.perkPoints || 0));
    profile.seasonPoints += Math.max(0, Number(awardedReward.seasonPoints || 0));
    profile.stats.missions += 1;
    profile.stats.cashEarned += Math.max(0, Number(awardedReward.cash || 0));
    profile.badges[String(awardedReward.badge || "Live Squad Veteran")] = nowMs();
    if(!governmentAudit.exempt){
      profile.government.captures += governmentAudit.captures;
      profile.government.lethalKills += governmentAudit.kills;
      profile.government.trust = clamp(profile.government.trust + governmentAudit.captures * 2 - governmentAudit.kills * 5, 0, 100);
      if(governmentAudit.kills > governmentAudit.captures) profile.government.reviews += 1;
      profile.government.status = profile.government.trust < 30 ? "SUSPENDED" : (profile.government.trust < 60 ? "WATCHLIST" : "FUNDED");
    }
    if(sharedStory) profile.unlockedStoryLevel = Math.max(profile.unlockedStoryLevel, Math.min(100, sharedLevel + 1));
    if(sharedStory && sharedLevel <= livingWorld.PILOT_MAX_MISSION){
      livingWorldOutcome = livingWorld.applyOutcome(profile.livingWorld, {
        receipt:`coop:${receipt}`,
        missionLevel:sharedLevel,
        captures:governmentAudit.captures,
        kills:governmentAudit.kills,
        rescues:governmentAudit.evac,
        civiliansLost:governmentAudit.civDead,
        coop:true,
        at:nowMs(),
      });
      profile.livingWorld = livingWorldOutcome.state;
    }
    if(crisisRunId){
      livingWorldOutcome = postCampaign.applyCrisisDistrictOutcome(profile.livingWorld,{...session.postCampaignOperation,responseId:session.crisisVote?.resolvedOptionId},{captures:governmentAudit.captures,kills:governmentAudit.kills,rescues:governmentAudit.evac,civiliansLost:0,responseId:session.crisisVote?.resolvedOptionId,coop:true});
      profile.livingWorld = livingWorldOutcome.state;
    }
    sanctuaryCare = sanctuarySystem.advanceCare(profile.sanctuary, `coop-care:${receipt}`, {captures:governmentAudit.captures});
    profile.sanctuary = sanctuaryCare.state;
  }
  const report=buildMissionDebrief(session,auditPlayers,auditDerived,uid,awardedReward,rewardApplied?'awarded':'already-claimed');
  const partnerStore=require('./rescue-partner-store');let teamProgress=null,partnerStyles={};
  if(auditPlayers.length===2){
    const members=await Promise.all(auditPlayers.map(async p=>{let eliteAppearance={},palette={};try{eliteAppearance=await eliteStore.visual(p.userId);const peer=p.userId===uid?profile:await readCoopProfile(p.userId);palette=masteryRewards.uniformPalette(masteryRewards.identity(peer.missionDebriefs,'coop').uniform?.id)||{};}catch{}return {id:p.userId,name:p.name,eliteAppearance,masteryIdentity:{uniform:{palette}}};}));
    const teamEvent={run:{...report,id:`${session.code}:${session.startedAt}`,key:session.launchType==='shared-story'?`coop:Story:${session.storyMissionLevel}`:`coop:Operation:${session.launchType}`},members};
    try{await partnerStore.record(teamEvent);teamProgress={saved:true};}catch{try{await partnerStore.queue(uid,teamEvent);teamProgress={pending:true,message:'Team records are pending. Open Rescue Partners → Retry team records. Your mission payout is saved separately.'};}catch{teamProgress={pending:true,message:'Team records could not queue. Use Retry team record on this mission result when the connection returns. Your mission payout will not repeat.'};}}
    try{partnerStyles=await partnerStore.styles(auditPlayers[0].userId,auditPlayers[1].userId);}catch{}
  }
  try{report.actors=await Promise.all(auditPlayers.map(async p=>{const peer=p.userId===uid?profile:await readCoopProfile(p.userId);return {name:p.name,partnerStyle:partnerStyles[String(p.userId)]||'',eliteAppearance:await eliteStore.visual(p.userId),masteryIdentity:{uniform:{palette:masteryRewards.uniformPalette(masteryRewards.identity(peer.missionDebriefs,'coop').uniform?.id)}}};}));}catch{report.actors=[];}
  const recorded=missionDebrief.record(profile.missionDebriefs,report);
  profile.missionDebriefs=recorded.state;
  profile.missionDebriefs=masteryRewards.remember(profile.missionDebriefs,'coop');
  if(rewardApplied||recorded.applied)profile=await writeCoopProfile(profile,user);
  try{await require('./player-launch-store').track(uid,'coop-clear');}catch(e){ /* Saved mission rewards do not depend on launch reporting. */ }
  let liveRescueProgress=null;
  if(rescueEvent.isEvent(session.launchType)&&rescueEvent.eligible(session)){
    try{
      if(auditDerived.securedCivilianIds.length!==missionDefinition(session).rescueRequired)throw new Error('Rescue event completion is not confirmed.');
      liveRescueProgress=await require('./rescue-event-store').record(uid,session.code+':'+(session.eventStartedAt||session.startedAt),auditDerived.securedCivilianIds.length);
      await eliteStore.grantEarned(uid,liveRescueProgress.earned);
    }catch(e){liveRescueProgress={pending:true,message:'Mission reward saved. Use Retry event credit on this result when the connection returns.'};}
  }

  return {
    liveRescueProgress,
    teamProgress,
    profileScope:rescueProfileScope.suffix(),
    firstClaim:rewardApplied,
    receipt,
    storyProgress:sharedStory ? { completedLevel:sharedLevel, unlockLevel:Math.min(100, sharedLevel + 1) } : null,
    reward:awardedReward,
    governmentAudit,
    livingWorldOutcome,
    sanctuaryCare:sanctuaryCare ? {applied:sanctuaryCare.applied,healed:sanctuaryCare.healed,ready:sanctuaryCare.ready} : null,
    postCampaignOperation:session.postCampaignOperation || null,
    crisisVote:session.crisisVote || null,
    profile,
  };
}

async function closeSession(session,user,options={}){
  if(!session?.expedition)return closeSessionUnlocked(session,user);
  return expeditionStore.withRoomLock(session.code,()=>closeExpeditionSession(session,user,options));
}

async function closeExpeditionSession(previous,user,options){
  const session=await readSession(previous.code),uid=userIdOf(user);
  ensureLiveSession(session);
  if(!session.memberIds.includes(uid))throw Error('You already left this expedition squad.');
  const expected=Number(options.stage||previous.expedition.stage);
  if(session.expedition.stage!==expected)throw Error('The squad advanced. Check the current stage before leaving.');
  if(session.status==='complete'){
    const saved=await claimExpeditionStage(session);
    if(uid===session.hostId)await expeditionStore.release(uid,saved,session.code,session.expedition.stage);
  }
  await expeditionStore.remember(session,uid,true);
  if(uid===session.hostId){
    session.status='closed';
  }else{
    session.memberIds=session.memberIds.filter(id=>id!==uid);
    session.departedIds=[...new Set([...session.departedIds,uid])].slice(0,2);
    session.readyRevision++;
    if(session.status==='active'){session.status='failed';session.failureReason='teammate_left';session.completedAt=nowMs();}
    session.pausedBy={};session.pausedAt=0;
  }
  return writeSession(session);
}

async function closeSessionUnlocked(session, user){
  const uid = userIdOf(user);
  if(!session.memberIds.includes(uid)) throw new Error("You are not a member of this squad.");
  if(session.memberIds.length === 1){
    session.status = "closed";
    return writeSession(session);
  }
  const players = await memberPlayers(session);
  const crisisDropOut = postCampaignSession(session) && session.status === "active" && session.memberIds.length === 2;
  if(crisisDropOut){
    const leaving = players.find((player)=>player.userId === uid);
    const staying = players.find((player)=>player.userId !== uid);
    if(leaving && staying){
      await recordShelterRescues(session,leaving);
      for(const [tigerId, damage] of Object.entries(leaving.tigerDamage || {})) staying.tigerDamage[tigerId] = Number(staying.tigerDamage?.[tigerId] || 0) + Number(damage || 0);
      staying.lethalWoundedIds = [...new Set([...(staying.lethalWoundedIds || []), ...(leaving.lethalWoundedIds || [])])];
      staying.capturedIds = [...new Set([...(staying.capturedIds || []), ...(leaving.capturedIds || [])])];
      staying.rescuedIds = [...new Set([...(staying.rescuedIds || []), ...(leaving.rescuedIds || [])])];
      staying.securedCivilianIds = [...new Set([...(staying.securedCivilianIds || []), ...(leaving.securedCivilianIds || [])])];
      staying.killSites = { ...(leaving.killSites || {}), ...(staying.killSites || {}) };
      staying.captureSites = { ...(leaving.captureSites || {}), ...(staying.captureSites || {}) };
      staying.civilianEscorts = { ...(leaving.civilianEscorts || {}), ...(staying.civilianEscorts || {}) };
      for(const [id,entry] of Object.entries(session.escortOwners||{})){if(escortOwnerId(session,id)===uid)session.escortOwners[id]={...entry,userId:staying.userId};}
      for(const [id,healed] of Object.entries(leaving.civilianHealing||{}))staying.civilianHealing[id]=Number(staying.civilianHealing[id]||0)+Number(healed||0);
      await writePlayer(session.code, staying);
      leaving.tigerDamage = {};
      leaving.lethalWoundedIds = [];
      leaving.capturedIds = [];
      leaving.rescuedIds = [];
      leaving.securedCivilianIds = [];
      leaving.civilianEscorts = {};
      leaving.civilianHealing = {};
      leaving.killSites = {};
      leaving.captureSites = {};
      await writePlayer(session.code, leaving);
    }
  }
  const completedAndClaimed = session.status === "complete" && session.launchType === "shared-story" && players.every((player)=>player.rewardClaimed);
  session.memberIds = session.memberIds.filter((id)=>id !== uid);
  session.readyRevision++;
  session.departedIds = [...new Set([...(session.departedIds || []), uid])].slice(0, 2);
  if(session.hostId === uid) session.hostId = session.memberIds[0];
  // An active two-person mission cannot silently finish with one soldier.
  // Preserve its code and remaining player's progress so a replacement may
  // join and the new leader may restart safely.
  if(session.status === "active" && !crisisDropOut){
    session.status = "failed";
    session.failureReason = "teammate_left";
    session.completedAt = nowMs();
    session.pausedAt = 0;
    session.pausedBy = {};
  }else if(crisisDropOut){
    session.failureReason = "";
    session.pausedAt = 0;
    session.pausedBy = {};
  }else if(completedAndClaimed && EXPANDED_SHARED_STORY_MISSIONS[Number(session.storyMissionLevel || 0) + 1]){
    session.storyMissionLevel += 1;
    session.status = "waiting";
    session.completedAt = 0;
    session.expeditionBoardingAt=0;
    session.corridorAttempt=crypto.randomUUID();
    session.expeditionBridgeOpen=false;
    session.failureReason = "";
  }
  return writeSession(session);
}

// Read-only HQ view: no simulation, presence updates, rewards or peer inventories.
async function readPersonalHq(user,code=''){
  const uid=userIdOf(user);if(!uid)throw Error('Telegram player identity is missing.');
  let room=null;const members=[];
  if(code){room=await readSession(cleanCode(code));ensureLiveSession(room);if(!room.memberIds.includes(uid))throw Error('Join this squad before viewing its soldiers.');if(room.status==='active')throw Error('Visit Personal Rescue HQ in the lobby or after the mission.');}
  const profile=await readCoopProfile(user),ownLedger=await eliteStore.get(uid),appearance=eliteStore.catalog.appearance(ownLedger.owned,ownLedger.selection);
  if(room)for(const id of room.memberIds.slice(0,2)){
    const raw=await getState(playerKey(room.code,id));if(!raw)continue;
    const player=normalizePlayer(raw,id,room.memberIds.indexOf(id)),peer=id===uid?profile:await readCoopProfile(id),ledger=id===uid?ownLedger:await eliteStore.get(id),eliteAppearance=eliteStore.catalog.appearance(ledger.owned,ledger.selection),weapon=COOP_GEAR_CATALOG.find(w=>w.id===peer.equippedWeaponId&&w.type==='weapon');
    members.push({userId:id,name:player.name,role:player.role,self:id===uid,online:nowMs()-player.lastSeenAt<=15000,weaponId:peer.equippedWeaponId,weaponName:weapon?.name||'Field Carbine',ammoMode:player.ammoMode,toolId:player.rescueTool?.id||'',eliteAppearance,uniformPalette:masteryRewards.uniformPalette(masteryRewards.identity(peer.missionDebriefs,'coop').uniform?.id)});
  }
  return {profile,gearCatalog:COOP_GEAR_CATALOG,appearance,members,room:room?{code:room.code,status:room.status}:null};
}

module.exports = {
  readPersonalHq,
  invalidateReady,
  ROLE_DEFS,
  COOP_GEAR_CATALOG,
  TIGER_DEFS,
  SPECIAL_OPERATION_MISSIONS,
  SHARED_STORY_MISSION_1,
  SHARED_STORY_MISSIONS,
  POST_CAMPAIGN_LAUNCH_TYPES,
  missionDefinition,
  expeditionStatus,
  cleanCode,
  createSession,
  joinSession,
  quickMatch,
  readSession,
  buildSnapshot,
  updateOwnPresence,
  applyAction,
  claimReward,
  readCoopProfile,
  writeCoopProfile,
  applyCoopEquipmentAction,
  equipCoopMasteryReward,
  closeSession,
  ensureLiveSession,
  userIdOf,
};
