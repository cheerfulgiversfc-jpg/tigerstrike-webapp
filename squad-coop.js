(() => {
  "use strict";
  const API = "/api/squad/session";
  const ACTIVE_ROOM_STORAGE_PREFIX = "ts_live_squad_active_v1";
  const ACTIVE_ROOM_MAX_AGE_MS = 3 * 60 * 60 * 1000;
  const tgApp = window.Telegram?.WebApp || null;
  const squadMotion = window.TigerStrikeSquadMotion;
  const reactionPresentation=window.TigerCombatReactions?.create();
  const combatPresentation=window.TigerCombatFeel?.create(e=>{
    reactionPresentation?.shot(e,Date.now());
    window.sfx?.(`weapon-${e.mode}`);
    if(e.actorId===String(viewerId())&&window.TigerCombatFeel.settings().vibration){try{tgApp?.HapticFeedback?.impactOccurred?.('light');}catch(_){} }
  });
  const wildlifePresentation=window.TigerWildlifeTranq?.create();
  const state = {
    open:false,
    code:"",
    joinDraft:"",
    inviteUrl:"",
    inviteText:"",
    roomEpoch:0,
    snapshot:null,
    roles:[],
    local:null,
    remoteDraw:new Map(),
    convoyDraw:null,
    polling:false,
    pollTimer:0,
    frame:0,
    transportFrame:0,
    departureFrame:0,
    lastFrameAt:0,
    lastSyncAt:0,
    lastActionUiAt:0,
    syncBusy:false,
    syncPromise:null,
    actionBusy:false,
    pending:new Set(),
    overlayBound:false,
    equipmentOpen:"",
    profile:null,
    gearCatalog:[],
    walkVisual:new Map(),
    gearVisual:new Map(),
    equipmentResumePending:false,
    equipmentResumeTimer:0,
    camera:{ x:0, y:0, ready:false, worldKey:"" },
    storyLandingAt:null,
    departureLane:null,
    controller:{x:0,y:0,buttons:[]},
    move:{ up:false, down:false, left:false, right:false },
    joystick:{ active:false, pointerId:null, x:0, y:0 },
    keys:new Set(),
    priorPause:true,
    message:"Use Quick Match, create a private squad, or enter a teammate's code.",
    error:"",
    storyMissionLevel:1,
    launchType:"shared-story",
    postCampaignOperation:null,
    hubSection:"home",
  };
  const SHARED_STORY_LEVELS = Object.freeze([
    { level:1, title:"Escort 2 villagers", description:"Escort two villagers, clear two tigers, and extract." },
    { level:2, title:"Farm Road Rescue", description:"Escort three civilians while tigers attack the farm road." },
    { level:3, title:"First Tiger Encounter", description:"Kill or capture the first Story tiger together, then extract." },
    { level:4, title:"Jungle Hut Rescue", description:"Rescue three villagers trapped near the jungle huts." },
    { level:5, title:"Jungle Trail Escort", description:"Escort four civilians through the jungle trail." },
    { level:6, title:"Tall Grass Ambush", description:"Find and clear three tigers attacking from the tall grass." },
    { level:7, title:"Injured Villager Escort", description:"Escort the injured villager to safety while clearing the road tigers." },
    { level:8, title:"First Research Capture", description:"Weaken and capture your first research tiger, then extract together." },
    { level:9, title:"Village Gate Defense", description:"Defend the village gate against a four-tiger attack." },
    { level:10, title:"Village Alpha", description:"Defeat or capture the Village Alpha boss and finish Chapter 1 together." },
    { level:11, title:"Narrow Path Escort", description:"Escort four villagers through a narrow jungle path and clear the patrol." },
    { level:12, title:"Blood Aggression", description:"Clear or capture the pack. Every tiger killed makes the survivors hit harder." },
    { level:13, title:"Double Research Capture", description:"Weaken and capture two tigers for the scientists before extraction." },
    { level:14, title:"Protect Doctor Amara", description:"Reach Doctor Amara, escort her to safety, and clear the clinic attackers." },
    { level:15, title:"Caravan Ambush", description:"Rescue four caravan crew members and break the four-tiger ambush." },
    { level:16, title:"Forest Escort", description:"Escort five civilians through the forest while clearing four patrol tigers." },
    { level:17, title:"Village Children Rescue", description:"Find four children hiding across the village and clear the prowlers." },
    { level:18, title:"Aggressive Pack Capture", description:"Capture two aggressive pack tigers and clear the remaining threats." },
    { level:19, title:"High-Aggression Swarm", description:"Survive and clear a nine-tiger swarm that attacks faster and hits harder." },
    { level:20, title:"Blood Tiger", description:"Defeat or capture the Blood Tiger before its low-health Blood Rage overwhelms the squad." },
    { level:21, title:"Research Team Escort", description:"Escort four researchers through three Deep Jungle checkpoints and clear the patrol." },
    { level:22, title:"Tall Grass Predators", description:"Find and clear five concealed tigers attacking from the tall grass." },
    { level:23, title:"Veil Tiger Capture", description:"Use Rubber ammunition to capture the named Veil Tiger alive, then clear its guards." },
    { level:24, title:"River Trail Escort", description:"Escort five villagers through three river-trail checkpoints and clear the banks." },
    { level:25, title:"Jungle Bridge Ambush", description:"Secure three bridge checkpoints together while breaking a five-tiger ambush." },
    { level:26, title:"Lost Hunter Rescue", description:"Find the injured hunter and escort him through both return checkpoints." },
    { level:27, title:"Abandoned Camp Escort", description:"Lead five survivors through the occupied camp and clear its five-tiger pack." },
    { level:28, title:"Large Pack Attack", description:"Survive and clear eight coordinated Deep Jungle tigers." },
    { level:29, title:"Helicopter Evacuation", description:"Escort seven civilians through the landing-zone route and board the helicopter zone." },
    { level:30, title:"Stealth Tiger", description:"Track, defeat or capture the Stealth Tiger boss, then finish Chapter 3 together." },
    { level:31, title:"Abandoned Home Search", description:"Search four abandoned homes, find four survivors, clear the prowlers, and escort everyone out." },
    { level:32, title:"Village Street Patrol", description:"Clear six roaming tigers from the abandoned village streets." },
    { level:33, title:"Survivor Safe Route", description:"Escort six survivors through three shared safe-route checkpoints." },
    { level:34, title:"Triple Research Capture", description:"Use Rubber ammunition to capture three tigers alive for the village study." },
    { level:35, title:"Evacuation Convoy Ambush", description:"Rescue five convoy members and secure all three vehicle route checkpoints." },
    { level:36, title:"Doctor Imani's Samples", description:"Protect Doctor Imani while both players secure three research sample sites." },
    { level:37, title:"Burning Village Rescue", description:"Escort six civilians around real damaging fire zones and through the marked rescue route." },
    { level:38, title:"Town Center Swarm", description:"Hold the town center and clear a fast ten-tiger swarm." },
    { level:39, title:"Massive Village Pack", description:"Survive and clear twelve coordinated tigers across the abandoned village." },
    { level:40, title:"Twin Alpha Tigers", description:"Defeat or capture Ashclaw and Ruinstripe, then finish Chapter 4 together." },
    { level:41, title:"Broken Bridge Escort", description:"Escort six civilians across three shared broken-bridge checkpoints." },
    { level:42, title:"Riverbank Attack", description:"Clear seven tigers attacking through the riverbank reeds and shallows." },
    { level:43, title:"River Tiger Capture", description:"Use Rubber ammunition to capture Currentstripe alive, then clear its guards." },
    { level:44, title:"Wounded Water Escort", description:"Escort a wounded villager across three shallow-water safety points." },
    { level:45, title:"River Crossing Ambush", description:"Break an eight-tiger ambush and secure the crossing in order." },
    { level:46, title:"River Supply Convoy", description:"Protect four convoy members through three flooded-road checkpoints." },
    { level:47, title:"River Camp Escort", description:"Escort seven civilians through the flooded approach to river camp." },
    { level:48, title:"Rescue Boat Defense", description:"Rescue the boat crew, clear seven attackers, and board the boat together." },
    { level:49, title:"River Delta Pack", description:"Survive and clear eleven coordinated tigers across the river delta." },
    { level:50, title:"Giant River Tiger", description:"Defeat or capture the Giant River Tiger and finish Chapter 5 together." },
    { level:51, title:"Mountain Village Escort", description:"Escort six villagers through three shared ridge checkpoints." },
    { level:52, title:"Cliffside Attack", description:"Clear seven tigers attacking from the mountain ledges." },
    { level:53, title:"Silverpeak Capture", description:"Use Rubber ammunition to capture the rare Silverpeak Tiger alive." },
    { level:54, title:"Climber Rescue", description:"Rescue four trapped climbers and guide them down three descent checkpoints." },
    { level:55, title:"Mountain Road Pack", description:"Break a nine-tiger pack and secure the mountain road in order." },
    { level:56, title:"Canyon Caravan", description:"Escort five caravan members through three narrow canyon checkpoints." },
    { level:57, title:"Whiteout Patrol", description:"Find seven hidden tigers and activate three beacons in reduced visibility." },
    { level:58, title:"Mountain Air Rescue", description:"Protect five rescue crew members and secure the helicopter landing zone." },
    { level:59, title:"Mountain Swarm", description:"Survive and clear twelve highly aggressive mountain tigers." },
    { level:60, title:"Mountain Alpha Tiger", description:"Defeat or capture the Mountain Alpha and finish Chapter 6 together." },
    { level:61, title:"Deep Research Escort", description:"Escort six scientists through three deep-jungle checkpoints and clear the territorial pack." },
    { level:62, title:"Guarded Cave Entrances", description:"Secure four cave entrances in order and clear all eight guarding tigers." },
    { level:63, title:"Four-Tiger Research Capture", description:"Capture four named research tigers alive and clear their two guards." },
    { level:64, title:"Cave Tunnel Escort", description:"Escort seven villagers through three tunnel checkpoints while clearing the pursuing pack." },
    { level:65, title:"Massive Territory Pack", description:"Survive and clear thirteen coordinated tigers inside their core territory." },
    { level:66, title:"Temporary Base Defense", description:"Protect four camp specialists and secure all three perimeter posts." },
    { level:67, title:"Night Stalker Ambush", description:"Activate three night beacons and clear eight stealth tigers in reduced visibility." },
    { level:68, title:"Research Equipment Defense", description:"Protect the lead scientist and secure three working equipment sites." },
    { level:69, title:"Extreme Aggression Zone", description:"Survive fourteen enraged tigers whose damage rises further after lethal kills." },
    { level:70, title:"Legendary Blood Tiger", description:"Defeat or capture the Legendary Blood Tiger and finish Chapter 7 together." },
    { level:71, title:"Jungle Center Evacuation", description:"Escort eight fleeing villagers through three evacuation checkpoints and clear the pursuing pack." },
    { level:72, title:"All-Directions Rescue Ambush", description:"Rescue five surrounded civilians and clear the focused six-tiger ambush." },
    { level:73, title:"Elite Hunter Capture", description:"Capture Razorclaw and Shadowfang alive with Rubber ammunition, then clear their guards." },
    { level:74, title:"Dangerous Jungle Caravan", description:"Escort eight caravan members through three dangerous shared route checkpoints." },
    { level:75, title:"Tiger King Swarm", description:"Survive and clear fifteen coordinated tigers attacking from the Tiger King's territory." },
    { level:76, title:"Lost Soldier Rescue", description:"Find six lost soldiers and guide them through three rally points while clearing their hunters." },
    { level:77, title:"Final Villager Evacuation", description:"Escort ten final villagers through three shared evacuation checkpoints." },
    { level:78, title:"Massive Tiger King Ambush", description:"Survive sixteen surrounding tigers whose aggression rises through blood scent." },
    { level:79, title:"Tiger King Preparation", description:"Activate four real field stations and defeat the Tiger King's twelve-tiger vanguard." },
    { level:80, title:"Tiger King", description:"Defeat or capture the Tiger King and finish Chapter 8 together." },
    { level:81, title:"Hidden Jungle Research Escort", description:"Escort eight researchers through three hidden-jungle survey checkpoints and clear the territorial pack." },
    { level:82, title:"Rare Tiger Encounter", description:"Protect two wildlife observers while locating and clearing eight rare hidden-jungle tigers." },
    { level:83, title:"Shadeclaw Capture", description:"Use Rubber ammunition to capture the stealth tiger Shadeclaw alive, then clear its guards." },
    { level:84, title:"Ancient Ruins Escort", description:"Escort nine villagers through three ancient-ruins checkpoints and clear their hunters." },
    { level:85, title:"Ruins Guardian Pack", description:"Secure four functional ruins sectors in order and clear the twelve-tiger guardian pack." },
    { level:86, title:"Excavation Team Defense", description:"Protect six excavation specialists and activate all four working dig sites." },
    { level:87, title:"Hidden Jungle Air Evacuation", description:"Escort nine survivors through the landing-zone route and board helicopter extraction together." },
    { level:88, title:"Extreme Hidden Jungle Aggression", description:"Survive sixteen enraged tigers whose blood-scent aggression rises after lethal kills." },
    { level:89, title:"Phantom Tiger Preparation", description:"Activate four real preparation stations and defeat the Phantom Tiger's fourteen-tiger vanguard." },
    { level:90, title:"Phantom Tiger", description:"Defeat or capture the Phantom Tiger and finish Chapter 9 together." },
    { level:91, title:"Jungle Core Evacuation", description:"Escort twelve final villagers through four shared jungle-core checkpoints and clear the pursuit." },
    { level:92, title:"Ancient Jungle Extreme Aggression", description:"Survive eighteen ancient-jungle tigers whose blood-scent aggression escalates after lethal kills." },
    { level:93, title:"Elite Guardian Capture", description:"Use Rubber ammunition to capture the elite Guardian Tiger alive, then clear its temple guards." },
    { level:94, title:"Ancient Jungle Convoy", description:"Escort ten convoy members through four ancient-jungle route checkpoints." },
    { level:95, title:"Massive Ancient Assault", description:"Survive and clear an eighteen-tiger assault attacking from every route." },
    { level:96, title:"Trapped Soldier Rescue", description:"Rescue eight trapped soldiers and guide them through four shared rally checkpoints." },
    { level:97, title:"Final Helicopter Defense", description:"Protect the flight crew, activate four helicopter stations, and extract by air together." },
    { level:98, title:"Final Tiger Swarm", description:"Survive and clear the final eighteen-tiger swarm before extraction." },
    { level:99, title:"Ancient Temple Entry", description:"Activate four guardian seals and clear the fourteen temple guards." },
    { level:100, title:"The Ancient Tiger", description:"Defeat or capture the Ancient Tiger and complete the Story campaign together." },
  ]);
  const SPECIAL_OPERATIONS = Object.freeze([
    {
      id:"live-squad",
      icon:"🐅",
      title:"Operation Night Fang",
      short:"Rescue 4 civilians, clear the tiger pack, defeat Night Fang Alpha, and extract together.",
      description:"An expanded team district with civilians, a roaming tiger pack, an Alpha boss, field lives, revives, restart, shared extraction, Shop, and Inventory.",
      reward:"$6,500 • 1 perk point • 12 season points • Night Fang First Response badge",
      mapLabel:"Night Fang District",
    },
    {
      id:"tiger-den",
      icon:"🪨",
      title:"Tiger Den Assault",
      short:"Rescue 2 trapped specialists, clear 3 den guards, defeat Stoneclaw Alpha, and extract.",
      description:"Enter the Cave Wilds on a larger eight-minute assault. Fight through den sentries and armored guards, rescue both trapped specialists, defeat Stoneclaw Alpha, then extract together.",
      reward:"$8,200 • 2 perk points • 16 season points • Stoneclaw Den Breaker badge",
      mapLabel:"Cave Wilds",
    },
    {
      id:"village-siege",
      icon:"🏘️",
      title:"Village Siege",
      short:"Rescue 5 trapped villagers, clear 4 siege tigers, defeat Ironmane Alpha, and extract.",
      description:"Fight across the bright Suncrest Village battlefield during a nine-minute siege. Rescue the elder, teacher, vendor, nurse, and gate keeper, break the four-tiger siege pack, defeat Ironmane Alpha, then extract together.",
      reward:"$9,600 • 2 perk points • 20 season points • Suncrest Village Shield badge",
      mapLabel:"Suncrest Village",
    },
    {
      id:"convoy-rescue",
      icon:"🚚",
      title:"Convoy Rescue",
      short:"Rescue 4 stranded crew, clear 4 ambush tigers, defeat Roadclaw Alpha, and extract.",
      description:"Push through the ten-minute Redwood Convoy Route operation. Rescue the driver, medic, mechanic, and dispatcher, clear the four-tiger road ambush, defeat Roadclaw Alpha, then extract together.",
      reward:"$11,200 • 3 perk points • 24 season points • Redwood Convoy Guardian badge",
      mapLabel:"Redwood Convoy Route",
    },
    {
      id:"alpha-hunt",
      icon:"🎯",
      title:"Alpha Hunt",
      short:"Rescue 2 injured trackers, clear 3 elite tigers, defeat Ghoststripe Alpha, and extract.",
      description:"Enter the Moonshadow Highlands for an eleven-minute apex hunt. Rescue both injured trackers, clear the three elite tigers protecting the range, defeat Ghoststripe Alpha, then extract together.",
      reward:"$13,000 • 3 perk points • 28 season points • Ghoststripe Apex Hunter badge",
      mapLabel:"Moonshadow Highlands",
    },
    {
      id:"storm-extraction",
      icon:"⛈️",
      title:"Storm Extraction",
      short:"Rescue 3 evacuation specialists, clear 4 storm tigers, defeat Tempest Alpha, and extract.",
      description:"Cross the flooded Tempest Coast during a twelve-minute severe-weather operation. Rescue the pilot, engineer, and weather officer, clear the four-tiger storm pack, defeat Tempest Alpha, then reach storm extraction together.",
      reward:"$15,000 • 4 perk points • 32 season points • Tempest Coast Lifeline badge",
      mapLabel:"Tempest Coast",
    },
    {
      id:"endless-survival",
      icon:"♾️",
      title:"Endless Survival",
      short:"Real ammunition only. Kill escalating four-tiger waves, then extract after Wave 3 or keep fighting.",
      description:"Endless Survival is kill-only: no Rubber ammunition and no captures. Hold Last Stand Basin with Real ammunition against waves led by the recurring Relentless Alpha. Every new wave has 22% more health. After Wave 3, both players can extract to bank the payout—or risk another stronger wave.",
      reward:"Wave 3: $13,500 • 2 perk points • 22 season points • Last Stand Survivor badge • every extra wave increases the payout",
      mapLabel:"Last Stand Basin",
    },
  ]);
  const POST_CAMPAIGN_OPERATIONS = Object.freeze([
    { id:"crisis-settlement-siege", typeId:"settlement_siege", icon:"🏘️", title:"Settlement Siege", short:"Rescue six civilians and clear the eight-tiger siege pack.", reward:"$18,000 • 4 perk points • 38 season points", mapLabel:"Living World Settlement" },
    { id:"crisis-escaped-alpha", typeId:"escaped_alpha", icon:"👑", title:"Escaped Alpha Transport", short:"Track, weaken, and recapture the escaped Alpha alive.", reward:"$24,000 • 5 perk points • 46 season points", mapLabel:"Wildlife Transport Route" },
    { id:"crisis-government-raid", typeId:"government_raid", icon:"🚨", title:"Government Response Raid", short:"Rescue civilians and survive both tiger and government threats.", reward:"$22,000 • 5 perk points • 44 season points", mapLabel:"Government Containment Zone" },
  ]);

  const $ = (id) => document.getElementById(id);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, Number(v || 0)));
  const esc = (value) => String(value ?? "").replace(/[&<>'"]/g, (ch)=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[ch]));
  const distance = (a,b) => Math.hypot(Number(a?.x||0)-Number(b?.x||0),Number(a?.y||0)-Number(b?.y||0));
  const cleanCode = (value) => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0,6);
  const displayCode = (value) => {
    const code = cleanCode(value);
    return code.length > 3 ? `${code.slice(0,3)} ${code.slice(3)}` : code;
  };
  const extractCode = (value) => {
    const text = String(value || "").trim().toUpperCase();
    const tagged = text.match(/(?:SQUAD[_\s:/=-]*|STARTAPP=SQUAD_)([A-Z0-9]{6})/);
    if(tagged) return cleanCode(tagged[1]);
    const exact = text.match(/^([A-Z0-9]{6})$/);
    if(exact) return cleanCode(exact[1]);
    const tokens = text.match(/\b[A-Z0-9]{6}\b/g);
    return tokens?.length ? cleanCode(tokens[tokens.length - 1]) : "";
  };
  const hasTelegramAuth = () => !!String(tgApp?.initData || "");
  const viewerId = () => Number(tgApp?.initDataUnsafe?.user?.id || state.snapshot?.viewerId || 0);
  const localSnapshotPlayer = () => (state.snapshot?.players || []).find((p)=>Number(p.userId) === viewerId()) || null;
  const remoteSnapshotPlayer = () => (state.snapshot?.players || []).find((p)=>Number(p.userId) !== viewerId()) || null;
  const expedition=window.TigerRescueExpedition;
  const expeditionActive=()=>!!state.snapshot?.expedition;
  const soloSquadMission=()=>soloRescueEvent()||expedition.isSolo(state.snapshot?.launchType||state.launchType);
  const profileScope=type=>expedition.isExpedition(type)?'_expedition':type==='monsoon-solo'?'_rescue_solo':type==='monsoon-rescue'?'_rescue_squad':'';
  const RESCUE_OPERATIONS=[{id:'monsoon-solo',icon:'🌧️',title:'Monsoon Rescue • Solo',mapLabel:'Monsoon River District'},{id:'monsoon-rescue',icon:'🌧️',title:'Monsoon Rescue • Squad',mapLabel:'Monsoon River District'},...expedition.types.map(id=>({id,icon:'🛟',title:expedition.title,mapLabel:'River Gate'}))];
  const soloRescueEvent=()=>String(state.snapshot?.launchType||state.launchType)==='monsoon-solo';
  const rescueEventActive=(snapshot=state.snapshot)=>['monsoon-solo','monsoon-rescue'].includes(String(snapshot?.launchType||state.launchType));
  const normalizeLaunchType = (value) => {
    const type = String(value || "").trim().toLowerCase();
    return type === "shared-story" || [...SPECIAL_OPERATIONS, ...POST_CAMPAIGN_OPERATIONS, ...RESCUE_OPERATIONS].some((operation)=>operation.id === type) ? type : "live-squad";
  };
  const postCampaignActive = () => POST_CAMPAIGN_OPERATIONS.some((operation)=>operation.id === normalizeLaunchType(state.snapshot?.launchType || state.launchType));
  const sharedStoryActive = () => state.launchType === "shared-story" || state.snapshot?.launchType === "shared-story";
  const selectedOperation = () => state.snapshot?.expedition?{icon:'🛟',title:state.snapshot.expedition.title||expedition.title,mapLabel:state.snapshot.expedition.title||expedition.title}:[...SPECIAL_OPERATIONS, ...POST_CAMPAIGN_OPERATIONS, ...RESCUE_OPERATIONS].find((operation)=>operation.id === normalizeLaunchType(state.snapshot?.launchType || state.launchType)) || SPECIAL_OPERATIONS[0];
  const missionName = () => expeditionActive()?state.snapshot.mission.title:sharedStoryActive() ? `Shared Story Mission ${Math.max(1, Number(state.snapshot?.storyMissionLevel || state.storyMissionLevel || 1))}` : selectedOperation().title;
  const missionMeta = () => state.snapshot?.mission || {};
  const rescueRequired = () => Math.max(0, Number(missionMeta().rescueRequired ?? (sharedStoryActive() ? 2 : 4)));
  const captureRequired = () => Math.max(0, Number(missionMeta().captureRequired || 0));
  const captureProgress = () => {
    const captured = state.snapshot?.capturedIds || [];
    const targets = missionMeta().captureTargetIds || [];
    return targets.length ? targets.filter((id)=>captured.includes(id)).length : captured.length;
  };
  const checkpointRequired = () => Math.max(0, Number(missionMeta().checkpointRequired || 0));
  function syncSquadMusicContext(){
    if(!state.open){ window.setTigerStrikeMusicContext?.(""); return; }
    const snap = state.snapshot;
    if(!snap || snap.status === "waiting"){ window.setTigerStrikeMusicContext?.("menu"); return; }
    if(snap.status === "complete"){ window.setTigerStrikeMusicContext?.("victory"); return; }
    if(snap.status === "failed"){ window.setTigerStrikeMusicContext?.("defeat"); return; }
    // A Shop or Inventory visit pauses the shared simulation, but the player is
    // still inside a mission. Keep the mission song instead of starting the
    // menu song on top of it during the equipment handoff.
    if(snap.status !== "active"){ window.setTigerStrikeMusicContext?.("menu"); return; }
    const threats = (snap.tigers || []).filter((tiger)=>tiger && !tiger.defeated);
    const attacking = threats.some((tiger)=>/attack|frenzy|stalk/i.test(String(tiger.awarenessLabel || "")));
    const bossEngaged = threats.some((tiger)=>tiger.boss && Number(tiger.hp || 0) < Number(tiger.hpMax || 0));
    const playerDown = (snap.players || []).some((player)=>player?.downed);
    const storyLevel = Math.max(1, Math.floor(Number(snap.storyMissionLevel || state.storyMissionLevel || 1)));
    const fullBossMission = sharedStoryActive() && storyLevel % 10 === 0;
    window.setTigerStrikeMusicContext?.(fullBossMission ? "boss-mission" : (bossEngaged ? "boss" : ((attacking || playerDown) ? "battle" : "mission")));
  }
  const maxUnlockedStoryLevel = () => clamp(Math.floor(Number(state.profile?.unlockedStoryLevel || 1)), 1, 100);
  const twoPlayerStoryReady = (level=state.storyMissionLevel) => Math.max(1, Math.floor(Number(level || 1))) <= SHARED_STORY_LEVELS.length;
  const selectedStoryDescription = () => {
    const level = Math.max(1, Math.floor(Number(state.storyMissionLevel || 1)));
    const converted = SHARED_STORY_LEVELS.find((row)=>row.level === level);
    return converted?.description || `Story Mission ${level} is available Solo. Its Two Player version has not been converted yet.`;
  };

  async function openSquadArmory(showOrganizer=false){clearPresentationInput();const active=state.snapshot?.status==='active';if(active)await api('pause',{reason:'elite'});window.TigerEliteArmory?.open({organizer:showOrganizer,onEquip:async()=>{},organizerContext:()=>{const p=localSnapshotPlayer(),profile=state.profile||{};return {mode:'Coop',allowed:state.snapshot?.status==='waiting',reason:'Create or join a waiting squad to apply a loadout. Active missions keep their current supplies.',survival:!!state.snapshot?.mission?.survival,weapons:(state.gearCatalog||[]).filter(w=>w.type==='weapon'&&profile.ownedWeaponIds?.includes(w.id)),tools:Object.keys(window.TigerRescueTools.DEFS),roles:state.roles.length?state.roles.map(r=>r.key):['tracker','medic','assault','trapper'],current:{name:'My Co-op loadout',weaponId:profile.equippedWeaponId,ammoMode:p?.ammoMode||'rubber',toolId:p?.rescueTool?.id||'smoke',roleId:p?.role||'tracker',appearance:p?.eliteAppearance||{}},ammoFor:(_id,mode)=>profile.ammo?.[mode]||0,uniformPalette:window.TigerMasteryRewards?.uniformPalette(p?.masteryIdentity?.uniform?.id)};},organizerApply:async(slot,expectedRevision)=>{await api('organizer-apply',{slot,expectedRevision});await api('profile');},onClose:()=>{if(active&&!state.equipmentOpen&&state.snapshot?.status==='active')api('resume').catch(e=>setMessage(e.message,true));}});}

  async function rescueHqProfile(){
    if(!hasTelegramAuth())throw Error('Open Tiger Strike through Telegram to load your Co-op records.');
    const eventProgress=await window.TigerRescueEventBoard?.readProgress().catch(()=>null);
    const data=await api('hq-profile'),profile=data.profile,p=data.members.find(member=>member.self),appearance=data.appearance;
    const weapon=data.gearCatalog.find(w=>w.id===profile.equippedWeaponId);
    return {eventProgress:eventProgress?.progress,records:profile.missionDebriefs,mode:'Coop',members:data.members,room:data.room,weaponName:weapon?.name||'Equipped Co-op weapon',gear:{name:'My Co-op soldier',weaponId:profile.equippedWeaponId,ammoMode:p?.ammoMode||'rubber',toolId:p?.toolId||'',appearance},uniformPalette:window.TigerMasteryRewards?.uniformPalette(window.TigerMasteryRewards?.identity(profile.missionDebriefs,'coop')?.uniform?.id),equipmentLabel:'Current Co-op weapon and appearance'+(p?' • Lobby rescue tool':' • Rescue tool chosen in squad lobby')};
  }
  function openPersonalHQ(){
    if(state.snapshot?.status==='active')return setMessage('Visit Personal Rescue HQ in the squad lobby or after the mission.',true);
    clearPresentationInput();return window.TigerPersonalRescueHQ.open({scope:'coop',load:async scope=>{if(scope==='coop')return rescueHqProfile();const ctx=window.organizerSoloContext();return {records:window.S?.missionDebriefs,gear:ctx.current,mode:ctx.mode,weaponName:ctx.weapons.find(w=>w.id===ctx.current.weaponId)?.name,uniformPalette:ctx.uniformPalette,equipmentLabel:'Current '+ctx.mode+' equipment'};}});
  }
  function openPartnerHub(){if(state.snapshot?.status==='active')return setMessage('Visit Rescue Partners from the lobby or after the mission.',true);clearPresentationInput();return window.TigerRescuePartners?.open({room:()=>state.snapshot,prepareSquad:()=>open(),invite:async()=>{const code=state.code;await api('status');if(state.code!==code||state.snapshot?.status!=='waiting'||state.snapshot?.memberCount!==1)throw Error('Your squad no longer has a waiting seat. Return to the squad to check it.');await invite(true);}});}
  function equipmentButtonsHtml(){
    const active = state.snapshot?.status === "active";
    return `<div class="squadPrepBar">
      <div><b>🎒 Squad Gear</b><small>${active ? "Opening gear pauses the shared mission for both players." : "Buy supplies or arrange your loadout before deployment."}</small></div>
      <button type="button" class="squadBtn" data-squad-command="shop">🛒 Shop</button>
      <button type="button" class="squadBtn" data-squad-command="inventory">🎒 Inventory</button>
      <button type="button" class="squadBtn" data-squad-command="combat-comfort">Combat Comfort</button>
      <button type="button" class="squadBtn" data-squad-command="smooth-play">Graphics</button>
      <button type="button" class="squadBtn" data-squad-command="elite-armory">Elite Armory</button>
      <button type="button" class="squadBtn" data-squad-command="organizer">Saved Loadouts</button><button type="button" class="squadBtn" data-squad-command="personal-hq" ${active?'disabled title="Visit HQ after the mission"':''}>Personal Rescue HQ</button>
      ${!active&&state.profile?.missionDebriefs?.last?.actors?.length&&state.profile?.missionDebriefs?.last?.scope==='coop'&&window.TigerRescueCards?.model(state.profile.missionDebriefs.last,state.profile.missionDebriefs)?'<button type="button" class="squadBtn" data-squad-command="rescue-card">Share last rescue card</button>':''}
      <button type="button" class="squadBtn" data-squad-command="partners" ${active?'disabled title="Visit Rescue Partners after the mission"':''}>Rescue Partners</button>
      <button type="button" class="squadBtn" data-squad-command="arrange-controls">Arrange Controls</button>
      ${state.snapshot?.routeVersion===1&&sharedStoryActive()&&window.TigerMissionRoutes?.enabled(state.storyMissionLevel)?'<button type="button" class="squadBtn" data-squad-command="mission-route">Mission Route</button>':''}
      ${active&&state.snapshot?.fieldVersion===1&&sharedStoryActive()&&window.TigerFieldOperations?.enabled(state.storyMissionLevel)?'<button type="button" class="squadBtn" data-squad-command="field-actions">Field Actions</button>':''}
      <button type="button" class="squadBtn" data-battlefield-layout data-squad-command="controls-layout">Controls: ${window.TigerBattlefieldAwareness?.layout()==='docked'?'Docked':'Overlay'}</button>
    </div>`;
  }

  function equipmentHtml(){
    const profile = state.profile || { funds:0, ammo:{real:0,rubber:0,tranq:0}, supplies:{medkits:0,armorPlates:0}, stats:{}, ownedWeaponIds:[], equippedWeaponId:"field_carbine", badges:{}, achievements:{} };
    const shop = state.equipmentOpen === "shop";
    const catalog = Array.isArray(state.gearCatalog) ? state.gearCatalog : [];
    const money = Math.max(0, Number(profile.funds || 0)).toLocaleString();
    const itemCards = shop
      ? catalog.filter((item)=>Number(item.price || 0) > 0).map((item)=>{
          const owned = item.type === "weapon" && (profile.ownedWeaponIds || []).includes(item.id);
          return `<div class="squadGearCard"><div class="squadGearIcon">${esc(item.icon || "🎒")}</div><div class="squadGearInfo"><b>${esc(item.name)}</b><small>${esc(item.description)}</small></div><div class="squadGearBuy"><strong>$${Number(item.price || 0).toLocaleString()}</strong><button type="button" class="squadBtn primary" data-squad-command="gear-buy" data-squad-item="${esc(item.id)}" ${owned ? "disabled" : ""}>${owned ? "Owned" : "Buy"}</button></div></div>`;
        }).join("")
      : catalog.filter((item)=>item.type === "weapon" && (profile.ownedWeaponIds || []).includes(item.id)).map((item)=>{
          const equipped = profile.equippedWeaponId === item.id;
          return `<div class="squadGearCard"><div class="squadGearIcon">${esc(item.icon || "🔫")}</div><div class="squadGearInfo"><b>${esc(item.name)}</b><small>${esc(item.description)}</small></div><div class="squadGearBuy"><button type="button" class="squadBtn ${equipped ? "good" : "primary"}" data-squad-command="gear-equip" data-squad-item="${esc(item.id)}" ${equipped ? "disabled" : ""}>${equipped ? "Equipped" : "Equip"}</button></div></div>`;
        }).join("");
    const stats = profile.stats || {};
    return `<div class="squadPanel squadEquipmentPanel">
      <div class="squadEquipmentHead"><div><div class="squadKicker">${expeditionActive()?"RESCUE EXPEDITION SUPPLIES":rescueEventActive()?(soloRescueEvent()?"SOLO EVENT SUPPLIES":"SQUAD EVENT SUPPLIES"):"LIVE SQUAD PROFILE • CO-OP ONLY"}</div><div class="squadMissionName">${expeditionActive()?(shop?"🛒 Expedition Shop":"🎒 Expedition Inventory"):shop?"🛒 Co-op Shop":"🎒 Co-op Inventory"}</div><div class="squadDesc">${expeditionActive()?"This player’s expedition supplies are shared between Rescue Solo and Co-op and separate from the other modes.":rescueEventActive()?"These event supplies and stats are separate from Story, Arcade, Survival and ordinary Co-op. Solo-event and Squad-event supplies are also separate.":"This money, gear, ammunition, captures, kills, and achievements belong only to this Telegram player’s co-op account. Solo, Arcade, and Survival saves are not used here."}</div></div><button type="button" class="squadBtn good" data-squad-command="gear-back">Return to Squad</button></div>
      <div class="squadGearSummary"><span>💵 $${money}</span><span>🔴 ${Number(profile.ammo?.real || 0)}</span><span>🟡 ${Number(profile.ammo?.rubber || 0)}</span><span>💉 ${Number(profile.ammo?.tranq || 0)}</span><span>❤️ ${Number(profile.supplies?.medkits || 0)}</span><span>🛡️ ${Number(profile.supplies?.armorPlates || 0)}</span></div>
      <div class="squadEquipmentTabs"><button type="button" class="squadBtn ${shop ? "primary" : ""}" data-squad-command="gear-tab" data-squad-equipment="shop">Shop</button><button type="button" class="squadBtn ${!shop ? "primary" : ""}" data-squad-command="gear-tab" data-squad-equipment="inventory">Inventory</button></div>
      ${!shop ? `<div class="squadProfileStats"><span>🏆 Missions ${Number(stats.missions||0)}</span><span>🔬 Captures ${Number(stats.captures||0)}</span><span>🐅 Kills ${Number(stats.kills||0)}</span><span>🛟 Rescues ${Number(stats.rescues||0)}</span><span>💚 Revives ${Number(stats.revives||0)}</span><span>🎖️ Achievements ${Object.keys(profile.achievements||{}).length}</span></div>` : ""}
      <div class="squadGearList">${itemCards || `<div class="squadStatus">No co-op equipment is available.</div>`}</div>
      ${!shop ? `<div class="squadSupplyShelf"><div><b>❤️ Field Medkits ×${Number(profile.supplies?.medkits||0)}</b><small>Use the Med button while playing.</small></div><div><b>🛡️ Armor Plates ×${Number(profile.supplies?.armorPlates||0)}</b><small>Use the Armor button while playing.</small></div></div>` : ""}
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
    </div>`;
  }

  function activeRoomStorageKey(){
    const userId = viewerId();
    return userId > 0 ? `${ACTIVE_ROOM_STORAGE_PREFIX}:${userId}` : "";
  }

  function persistActiveRoom(snapshot=state.snapshot){
    const key = activeRoomStorageKey();
    const code = cleanCode(snapshot?.code || state.code);
    if(!key || code.length !== 6) return;
    const record = {
      code,
      launchType:normalizeLaunchType(snapshot?.launchType || state.launchType),
      storyMissionLevel:Math.max(0, Math.floor(Number(snapshot?.storyMissionLevel || state.storyMissionLevel || 0))),
      postCampaignOperation:snapshot?.postCampaignOperation || state.postCampaignOperation || null,
      savedAt:Date.now(),
    };
    try{ window.localStorage.setItem(key, JSON.stringify(record)); }catch(error){}
  }

  function readActiveRoom(){
    const key = activeRoomStorageKey();
    if(!key) return null;
    try{
      const record = JSON.parse(window.localStorage.getItem(key) || "null");
      if(!record || cleanCode(record.code).length !== 6 || Date.now() - Number(record.savedAt || 0) > ACTIVE_ROOM_MAX_AGE_MS){
        window.localStorage.removeItem(key);
        return null;
      }
      return {
        code:cleanCode(record.code),
        launchType:normalizeLaunchType(record.launchType),
        storyMissionLevel:Math.max(0, Math.floor(Number(record.storyMissionLevel || 0))),
        postCampaignOperation:record.postCampaignOperation || null,
      };
    }catch(error){ return null; }
  }

  function clearActiveRoom(){
    const key = activeRoomStorageKey();
    if(!key) return;
    try{ window.localStorage.removeItem(key); }catch(error){}
  }

  function updateHeader(){
    const versionLabel = $("liveSquadVersionLabel");
    const titleLabel = $("liveSquadTitle");
    if(expeditionActive()){
      if(versionLabel)versionLabel.textContent='Tiger Strike V17.7 · Rescue Mode';
      if(titleLabel)titleLabel.textContent=`🛟 ${state.snapshot.expedition.title||expedition.title}`;
      return;
    }
    if(versionLabel) versionLabel.textContent = state.snapshot && sharedStoryActive()
      ? `Tiger Strike V13.0 • Story Mission ${Math.max(1, Number(state.storyMissionLevel || 1))}`
    : (state.snapshot ? `Tiger Strike V13.0 • ${selectedOperation().mapLabel}` : "Tiger Strike V13.0 • Combat Feel & Impact");
    if(titleLabel) titleLabel.textContent = state.snapshot && sharedStoryActive()
      ? `📖 Story Mission ${Math.max(1, Number(state.storyMissionLevel || 1))} — Two Player`
      : (state.snapshot ? `${selectedOperation().icon} ${selectedOperation().title}` : (state.hubSection === "story" ? "📖 Story Campaign" : (state.hubSection === "operations" ? "🐅 Special Operations" : "🐅 Live Squad")));
  }

  function setMessage(message, error=false){
    state.message = String(message || "");
    state.error = error ? state.message : "";
    const node = $("squadStatus");
    if(node){
      node.textContent = state.message;
      node.style.borderColor = error ? "#fb7185" : "#304b70";
    }
  }

  async function api(action, extra={}){
    const requestEpoch = state.roomEpoch;
    const controller = new AbortController();
    const timeout = window.setTimeout(()=>controller.abort(), 14000);
    let response;
    try{
      response = await fetch(API, {
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ initData:String(tgApp?.initData || ""), action, code:state.code, readyCheck:true, ...extra }),
        signal:controller.signal,
      });
    }catch(error){
      if(error?.name === "AbortError") throw new Error("Live Squad took too long to answer. Please try again.");
      throw new Error("Live Squad could not connect. Check your signal and try again.");
    }finally{ window.clearTimeout(timeout); }
    const payload = await response.json().catch(()=>null);
    if(!response.ok || !payload?.ok) throw new Error(payload?.error || "Live squad request failed.");
    const incomingType=payload.snapshot?.launchType||state.snapshot?.launchType;const expectedProfileScope=profileScope(incomingType);
    if(payload.profile && requestEpoch === state.roomEpoch && (payload.profileScope||'')===expectedProfileScope){
      const firstProfileLoad = !state.profile;
      state.profile = payload.profile;
      if(firstProfileLoad && !state.snapshot && state.hubSection === "home" && Number(state.storyMissionLevel || 1) <= 1){
        state.storyMissionLevel = clamp(Math.floor(Number(state.profile.unlockedStoryLevel || 1)), 1, 100);
      }
    }
    if(Array.isArray(payload.gearCatalog) && requestEpoch === state.roomEpoch) state.gearCatalog = payload.gearCatalog;
    if(payload.snapshot && requestEpoch === state.roomEpoch) applySnapshot(payload.snapshot, payload.roles);
    return payload;
  }

  let shownPin="",escapeReceipt=null,helpingPin="";
  function updateTigerPin(snapshot){
    const me=localSnapshotPlayer(),pin=me?.tigerPin;
    if(!remoteSnapshotPlayer()?.tigerPin&&!remoteSnapshotPlayer()?.pinResult){
      const panel=$("squadPinAssist");
      if(panel)panel.hidden=true;
    }
    if(!pin||snapshot.status!=="active"||me.downed){
      const saved=shownPin&&me?.pinResult?.id===shownPin&&me.pinResult.kind==="assisted";
      if(saved){
        window.TigerPin?.assisted?.(remoteSnapshotPlayer());
        setMessage("Your teammate pulled the tiger off you!");
      }else if(!window.TigerPin?.resolving)window.TigerPin?.cancel("squad");
      shownPin="";escapeReceipt=null;
      return;
    }
    if(shownPin===pin.id)return;
    const attacker=snapshot.tigers?.find(t=>t.id===pin.tigerId);
    const ground=window.TigerStrikeBattlefieldRenderer?.impactSurface?.($("squadArena")?.getContext("2d"),me.x,me.y,snapshot.waterZones);
    if(window.TigerPin?.show("squad",attacker||{},{...me,pinGround:ground},()=>{},()=>{
      if(localSnapshotPlayer()?.tigerPin?.id!==pin.id)return;
      escapeReceipt={pinReady:pin.id,pinStep:0};
      sync(true).catch(()=>{});
    },ok=>{
      if(ok&&localSnapshotPlayer()?.tigerPin?.id===pin.id){
        escapeReceipt={pinReady:pin.id,escapeId:pin.id,commands:"block,push,roll"};
        sync(true).catch(()=>{});
      }
    },step=>{
      if(escapeReceipt?.pinReady!==pin.id||escapeReceipt.escapeId)return;
      escapeReceipt.pinStep=step;
      sync(true).catch(()=>{});
    })){
      shownPin=pin.id;
      clearPresentationInput();
    }
  }

  async function savePartner(pinId){
    if(helpingPin||!pinId||state.snapshot?.paused||state.snapshot?.status!=="active")return;
    helpingPin=pinId;
    try{
      // Send the last joystick position before the server measures reach.
      await sync(true);
      const other=remoteSnapshotPlayer();
      if(other?.tigerPin?.id!==pinId||state.snapshot?.paused||!state.open)return;
      await api("pin-assist",{targetUserId:other.userId,pinId});
      setMessage("You pulled the tiger off your teammate!");
    }catch(error){setMessage(error.message,true);}
    finally{if(helpingPin===pinId)helpingPin="";}
  }

  function drawPartnerPin(ctx,snap,now,soldiers){
    const partner=remoteSnapshotPlayer(),me=localSnapshotPlayer(),pin=partner?.tigerPin;
    const result=partner?.pinResult;
    const ending=!pin&&result&&now>=result.at&&now-result.at<790;
    const panel=$("squadPinAssist");
    const scene=window.TigerPin?.drawPartner;
    const visible=state.open&&me&&snap.status==="active"&&!snap.paused&&!!scene&&(pin||ending);
    if(panel)panel.hidden=!visible||!!me?.tigerPin;
    if(!visible)return;
    const tiger=snap.tigers?.find(t=>t.id===(pin||result).tigerId);
    const ground=window.TigerStrikeBattlefieldRenderer?.impactSurface?.(ctx,partner.x,partner.y,snap.waterZones);
    const pinnedPlayer={...partner,pinGround:ground};
    const frame=soldiers.find(f=>f.p.userId===partner.userId);
    if(frame&&pin){
      scene(ctx,tiger||{},{...pinnedPlayer,x:frame.draw.x,y:frame.draw.y},now);
      if(!me?.tigerPin){
        ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#ffd471';ctx.setLineDash([6,5]);
        ctx.beginPath();ctx.moveTo(state.local?.x??me.x,state.local?.y??me.y);
        ctx.lineTo(frame.draw.x,frame.draw.y);ctx.stroke();ctx.restore();
      }
    }
    if(!panel||panel.hidden)return;
    const action=panel.querySelector("button"),canvas=panel.querySelector("canvas");
    const from=state.local||me;
    const near=distance(from,partner)<=108;
    // The normal animation clock caps extrapolation. Keep counting during a network stall.
    const wallTime=Number(snap.serverNow||now)+Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now()));
    const left=pin?Math.max(0,pin.until-wallTime):0;
    let label="Save teammate";
    if(ending)label=result.kind==="assisted"?"Teammate saved!":result.kind==="bite"?"Teammate bitten":"Teammate escaped";
    else if(me.downed)label="Teammate pinned";
    else if(helpingPin)label="Helping…";
    else if(!left)label="Time up";
    else if(!near){
      const direction=Math.atan2(partner.y-from.y,partner.x-from.x);
      label="Move closer "+"→↘↓↙←↖↑↗"[(Math.round(direction*4/Math.PI)+8)%8];
    }
    action.disabled=!!(ending||!near||me.downed||helpingPin||!left);
    if(action.textContent!==label)action.textContent=label;
    const timer=panel.querySelector("span");
    const caption=ending?"Rescue":pin.awaitingReady?"Pinned!":"Pinned • "+(Math.ceil(left/100)/10).toFixed(1)+"s";
    if(timer.textContent!==caption)timer.textContent=caption;
    // A non-modal inset keeps the struggle visible beyond the camera and leaves the stick free.
    if(panel.dataset.pin===(pin||result).id&&wallTime-Number(panel.dataset.lastPose)<50)return;
    panel.dataset.pin=(pin||result).id;
    panel.dataset.lastPose=String(wallTime);
    const inset=canvas.getContext("2d");
    inset.setTransform(.5,0,0,.5,0,0);
    inset.clearRect(0,0,800,330);
    scene(inset,tiger||{},{...pinnedPlayer,x:488,y:177},now,3.5,me);
  }
  function applySnapshot(snapshot, roles){
    if(!snapshot || typeof snapshot !== "object") return;
    const expeditionChanged=!!snapshot.expedition&&(state.snapshot?.expedition?.stage!==snapshot.expedition.stage||state.snapshot?.launchType!==snapshot.launchType);
    const previousStatus=state.snapshot?.status;
    const wasCrossing=!!state.snapshot?.expedition?.ferry?.active;
    const leadershipChanged=state.snapshot?.code===snapshot.code&&state.snapshot?.hostId!==snapshot.hostId;
    if(state.snapshot?.code===snapshot.code&&state.snapshot?.memberCount===2&&snapshot.memberCount===1)state.readyNotice='Teammate left. Continue practicing, invite someone, or choose Solo setup.';
    const joinedNotice=state.snapshot?.code===snapshot.code&&state.snapshot?.memberCount===1&&snapshot.memberCount===2;
    if(joinedNotice){state.readyNotice='Teammate joined. Review this mission, then both press I’m ready.';if(window.TigerCombatFeel?.settings()?.vibration)try{tgApp?.HapticFeedback?.notificationOccurred?.('success');}catch{}}
    if(state.snapshot && cleanCode(snapshot.code) === cleanCode(state.snapshot.code) && Number(snapshot.serverNow || 0) < Number(state.snapshot.serverNow || 0)) return;
    if(state.open&&snapshot.status==='active')document.getElementById('personalRescueHQ')?.close?.();
    const changedRun=state.snapshot?.startedAt !== snapshot.startedAt || state.snapshot?.code !== snapshot.code;
    if(changedRun){state.remoteDraw.clear();state.walkVisual.clear();state.civilianDraw=new Map();state.convoyDraw=null;state.storyLandingAt=null;}
    if(changedRun||snapshot.status!=='active')state.gearVisual.clear();
    if(snapshot.status==='active'){
      const gear=window.TigerVisibleGear,priorPlayers=changedRun?[]:state.snapshot?.players||[];
      for(const player of snapshot.players||[]){
        const id=player.userId,weaponId=player.ammoStatus?.weaponId;
        const prior=priorPlayers.find(p=>p.userId===id),previousId=prior?.ammoStatus?.weaponId;
        const last=state.gearVisual.get(id);
        let action=player.gearAction;
        if(previousId&&weaponId&&previousId!==weaponId){
          action=gear?.receipt('swap',snapshot.serverNow,weaponId,snapshot.startedAt,previousId);
        }else if(last?.kind==='swap'&&(!action||action.at<last.at)&&player.lastAttackAt<last.at){
          action=last;
        }
        const shown=gear?.accept(last,action,{now:snapshot.serverNow,catchUp:!!prior&&id!==viewerId()});
        if(!shown||player.downed)state.gearVisual.delete(id);
        else state.gearVisual.set(id,shown);
      }
    }
    if(changedRun||snapshot.paused||snapshot.expedition?.ferry?.active)clearPresentationInput();
    const receivedAt = performance.now();
    if(state.snapshot?.startedAt !== snapshot.startedAt || state.snapshot?.code !== snapshot.code)state.civilianDraw=new Map();
    for(const player of (snapshot.players || [])){
      if(Number(player.userId) === viewerId()) continue;
      state.remoteDraw.set(player.userId, squadMotion.accept(snapshot.paused?null:state.remoteDraw.get(player.userId), {...player,moving:!!player.moving&&snapshot.status==='active'&&!snapshot.paused}, receivedAt, snapshot.world));
    }
    state.commanderVictoryRun=snapshot.status==='complete'?(previousStatus==='active'&&!changedRun?`${snapshot.code}:${snapshot.startedAt}`:state.commanderVictoryRun):'';
    state.snapshot = snapshot;
    if(wasCrossing&&!snapshot.expedition?.ferry?.active&&snapshot.expedition?.ferry?.completed)setMessage('Ferry arrived. Escort your followers to the Village rescue shelter.');
    window.TigerCharacterVoice?.observe(snapshot,viewerId());
    reactionPresentation?.observe(snapshot,Date.now());
    combatPresentation?.ingest(snapshot,Date.now());
    wildlifePresentation?.ingest(snapshot,Date.now());
    state.snapshotReceivedAt = receivedAt;
    updateTigerPin(snapshot);
    state.lastSnapshotWallAt = Date.now();
    state.connectionFailed = false;
    if(snapshot.viewerProfile) state.profile = snapshot.viewerProfile;
    if(Array.isArray(snapshot.gearCatalog)) state.gearCatalog = snapshot.gearCatalog;
    state.launchType = normalizeLaunchType(snapshot.launchType);
    state.hubSection = state.launchType === "shared-story" ? "story" : "operations";
    state.storyMissionLevel = Number(snapshot.storyMissionLevel || 0);
    state.postCampaignOperation = snapshot.postCampaignOperation || state.postCampaignOperation || null;
    state.code = cleanCode(snapshot.code);
    const worldKey = `${Number(snapshot.world?.width || 0)}x${Number(snapshot.world?.height || 0)}:${snapshot.status}`;
    if(state.camera.worldKey !== worldKey && snapshot.status === "active"){
      state.camera = { x:0, y:0, ready:false, worldKey };
    }
    persistActiveRoom(snapshot);
    updateHeader();
    if(Array.isArray(roles) && roles.length) state.roles = roles;
    if(changedRun)state.selectedTigerId=null;
    const mine = localSnapshotPlayer();
    if(mine){
      const struck=Number(mine.lastTigerImpact?.at||0)>Number(state.local?.lastTigerImpact?.at||0);
      if(struck||mine.tigerPin||Number(mine.lastRollAt||0)>Number(state.local?.lastRollAt||0) || changedRun || snapshot.expedition?.ferry?.active || Number(mine.expeditionFerryAt||0)!==Number(state.local?.expeditionFerryAt||0) || !state.local || Number(state.local.userId) !== Number(mine.userId) || !!state.local.downed!==!!mine.downed){
        state.local = { ...mine };
      }else if(!Object.values(state.move).some(Boolean) && !state.keys.size && !state.joystick.active && !Math.hypot(state.controller?.x||0,state.controller?.y||0)){
        state.local.x = Number(mine.x);
        state.local.y = Number(mine.y);
        state.local.face = Number(mine.face || 0);
      }
      state.local.expeditionFerryAt=Number(mine.expeditionFerryAt||0);
      state.local.lastRollAt=Number(mine.lastRollAt||0);
      state.local.lastTigerImpact=mine.lastTigerImpact;
      state.local.hp = Number(mine.hp || 0);
      state.local.maxHp = Number(mine.maxHp || 100);
      state.local.armor = Number(mine.armor || 0);
      state.local.downed = !!mine.downed;
      state.local.livesRemaining = Number(mine.livesRemaining || 0);
      state.local.respawnAt = Number(mine.respawnAt || 0);
      state.local.role = mine.role;
    }
    syncSquadMusicContext();
    const bodyMode = $("squadBody")?.dataset?.squadMode || "";
    if(state.equipmentOpen && bodyMode === "equipment"){
      // Presence packets must not replace a button between pointer-down and
      // click. Rebuild only when this player's actual gear or message changes.
      if(state.lastEquipmentMarkup !== equipmentHtml()) render();
    }else if(snapshot.status === "active" && bodyMode === "active" && $("squadArena")){
      updateActiveHud();
    }else if(snapshot.status === "waiting" && bodyMode === "waiting" && !leadershipChanged && !expeditionChanged){
      updateWaitingLobby();
    }else if(["complete","failed"].includes(snapshot.status) && bodyMode === snapshot.status){
      updateActiveHud();
    }else{
      render();
    }
    window.TigerWaitingPractice?.observe(waitingStatus());
    maybeApplyReward();
    if(['complete','failed'].includes(snapshot.status)&&previousStatus!==snapshot.status)window.requestAnimationFrame(()=>$(snapshot.expedition?'squadResultBanner':'squadDebrief')?.scrollIntoView({block:'start'}));
  }

  function updateWaitingLobby(){
    const snapshot = state.snapshot;
    if(!snapshot) return;
    const count = $("squadMemberCount");
    if(count) count.textContent = `${snapshot.memberCount}/${soloSquadMission()?1:2} players in squad • ${(snapshot.players||[]).filter(p=>p.online).length} online`;
    const roster = $("squadRoster");
    if(roster){roster.innerHTML = rosterHtml();window.TigerEliteArmory?.renderPortraits(roster);mountExpeditionPortraits(roster);}
    const readyPanel=$('squadReadyPanel');if(readyPanel){const html=readyPanelHtml();if(readyPanel.__html!==html){readyPanel.innerHTML=html;readyPanel.__html=html;bindCommandButtons();}}
    const mine = localSnapshotPlayer();
    document.querySelectorAll("#liveSquadOverlay [data-squad-role]").forEach((button)=>{
      button.classList.toggle("active", button.dataset.squadRole === mine?.role);
    });
    const votePanel=$("squadCrisisVote");
    if(votePanel){votePanel.innerHTML=crisisVoteHtml();bindCommandButtons();}
    const inviteButton=$("squadInviteButton");if(inviteButton){inviteButton.disabled=snapshot.memberCount>=2;inviteButton.title=snapshot.memberCount>=2?'Squad is full':'Invite one teammate to this mission';}
    const startButton = $("squadStartButton");
    if(startButton){
      const voteRequired=postCampaignActive()&&snapshot.memberCount===2&&!snapshot.crisisVote?.resolvedOptionId;
      startButton.disabled = state.pending.has("start")||voteRequired||(snapshot.memberCount<2&&!postCampaignActive()&&!soloSquadMission())||(snapshot.readyVersion===1&&snapshot.memberCount===2&&!snapshot.allReady);
      startButton.textContent = snapshot.readyVersion===1&&snapshot.memberCount===2&&!snapshot.allReady?"Both Players Must Be Ready":voteRequired?"Both Players Must Vote":(snapshot.memberCount < 2 ? ((postCampaignActive()||soloSquadMission()) ? "Start Solo Now" : "Need Teammate") : "Start Mission");
    }
  }

  function squadDebriefHtml(snap){
    if(!snap.debrief)return '';
    if(!snap.expedition)return window.TigerMissionDebrief?.html(snap.debrief,state.profile?.missionDebriefs)||'';
    const kills=(snap.tigers||[]).filter(t=>t.defeated&&!t.captured).length;
    return `<section><h3>${esc(snap.mission.title)} · Stage report</h3><p>${snap.securedCivilianIds.length}/${snap.mission.rescueRequired} people safe · ${snap.capturedIds.length} live captures · ${kills} tiger kills</p><p>${snap.status==='complete'?(expedition.isFinal(snap.expedition.id,snap.expedition.stage)?'Expedition complete. Your stage report is saved.':'Stage checkpoint saved. Continue the expedition or save and return later.'):'This attempt ended. Restart this stage to try again; earlier expedition checkpoints are kept.'}</p></section>`;
  }

  function updateActiveHud(){
    const snap = state.snapshot;
    if(!snap) return;
    const bossPct = Math.round((Number(snap.boss?.hp || 0) / Math.max(1, Number(snap.boss?.hpMax || 1))) * 100);
    const seconds = Math.max(0, Math.ceil(Number(snap.timeLeftMs || 0) / 1000));
    const set = (id, text)=>{ const node=$(id); if(node) node.textContent=text; };
    const activeThreats = (snap.tigers || []).filter((t)=>!t.defeated).length;
    set('squadBoarding',snap.expedition?.boardingMs>0?`${snap.expedition.release?'Protected unloading':'Boarding'} · ${Math.ceil(snap.expedition.boardingMs/1000)}s · Hold the ${snap.expedition.release?'reserve':snap.expedition.helicopter?'landing zone':'dock'}`:'');
    const survival = !!snap.mission?.survival;
    const wave = Math.max(1, Number(snap.mission?.survivalWave || 1));
    const wavesCleared = Math.max(0, Number(snap.mission?.survivalWavesCleared || 0));
    const regroupSeconds = Math.max(0, Math.ceil(Number(snap.mission?.survivalIntermissionMs || 0) / 1000));
    set("squadBossHud", `${snap.boss?.boss ? `${snap.boss.name || "Alpha"} ${Math.round(snap.boss?.hp || 0)} HP` : `${activeThreats} tiger${activeThreats===1?"":"s"}`} • ${activeThreats} active`);
    set("squadCivHud", survival ? `${wavesCleared} wave${wavesCleared === 1 ? "" : "s"} cleared` : (captureRequired() > 0 ? `${captureProgress()}/${captureRequired()} captured` : (rescueRequired() > 0 ? `${securedCivilianCount()}/${rescueRequired()} safe` : "No escort objective")));
    set("squadMissionHud", snap.paused ? "PAUSED" : (survival ? (regroupSeconds > 0 ? `WAVE ${wave} CLEAR • ${regroupSeconds}s` : `WAVE ${wave}`) : `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`));
    set("squadLivesHud", `${Math.round(state.local?.armor||0)} armor · ${Math.round(state.local?.hp||0)} HP · Life ${Math.round(state.local?.livesRemaining??localSnapshotPlayer()?.livesRemaining??0)}`);
    set("squadFieldVitals", `HP ${Math.round(state.local?.hp||0)} · Armor ${Math.round(state.local?.armor||0)}`);
    set("squadDangerNotice", dangerText());
    const connection = $("squadConnection");
    if(connection) connection.textContent = playerConnectionText();
    set("squadObjective", objectiveText());
    set('squadConvoy',snap.expedition?.convoy?`🚛 Convoy ${Math.floor(snap.expedition.convoy.distance/Math.max(1,snap.expedition.convoy.total)*100)}% · ${snap.expedition.convoy.reason}`:'');
    set('squadMissionProgress',window.TigerBattlefieldAwareness?.progress(snap)||'');
    updateFieldRadio();
    updateRescueTeamwork();
    const pauseNotice = $("squadPauseNotice");
    if(pauseNotice){
      pauseNotice.hidden = !snap.paused;
      pauseNotice.textContent = snap.paused ? pauseSummary() : "";
    }
    const joystick = $("squadJoystick");
    if(joystick) joystick.classList.toggle("disabled", !!snap.paused);
    const resultActions = $("squadResultActions");
    const debrief=$('squadDebrief');if(debrief){const html=squadDebriefHtml(snap);if(debrief.__renderedHtml!==html){debrief.innerHTML=html;debrief.__renderedHtml=html;}}
    const actionsHtml=completionActionsHtml();
    if(resultActions&&resultActions.__renderedHtml!==actionsHtml){
      resultActions.innerHTML=actionsHtml;
      resultActions.__renderedHtml=actionsHtml;
      bindCommandButtons();
    }
    updateActionButtons();
  }

  function activeTigers(){ return (state.snapshot?.tigers || (state.snapshot?.boss ? [state.snapshot.boss] : [])).filter((t)=>!t.defeated && Number(t.hp || 0) > 0); }
  function nearestActiveTiger(){
    const target=window.TigerCombatInterface.chooseTarget(state.local,activeTigers(),{selectedId:state.selectedTigerId,aimX:state.controller?.aimX,aimY:state.controller?.aimY,range:t=>t.boss?178:164});
    state.selectedTigerId=target?.id??null;return target;
  }

  function requiredCaptureTiger(){
    const targets = missionMeta().captureTargetIds || [];
    if(!targets.length) return null;
    return activeTigers().filter((tiger)=>targets.includes(tiger.id)).sort((a,b)=>distance(state.local,a)-distance(state.local,b))[0] || null;
  }
  function nearestUnrescuedCivilian(){
    if((state.snapshot?.rescuedIds || []).length >= rescueRequired()) return null;
    return (state.snapshot?.civilians || [])
      .filter((c)=>!(state.snapshot?.rescuedIds || []).includes(c.id))
      .sort((a,b)=>distance(state.local,a)-distance(state.local,b))[0] || null;
  }
  function followingCiviliansForLocal(){
    return (state.snapshot?.civilians || []).filter((civilian)=>civilian.following && Number(civilian.followingUserId) === viewerId());
  }
  function securedCivilianCount(){ return (state.snapshot?.securedCivilianIds || []).length; }
  function nextCheckpointForLocal(){
    const mine = localSnapshotPlayer();
    return (state.snapshot?.checkpoints || []).find((checkpoint)=>!(mine?.checkpointIds || []).includes(checkpoint.id)) || null;
  }
  function updateActionButtons(){
    if(!state.local || state.snapshot?.status !== "active") return;
    const tiger = nearestActiveTiger();
    const civilian = nearestUnrescuedCivilian();
    const following = followingCiviliansForLocal();
    const rescueHouse = state.snapshot?.rescueHouse;
    const teammate = remoteSnapshotPlayer();
    const attack = $("squadAttackButton");
    const capture = $("squadCaptureButton");
    const ammo = $("squadAmmoModeButton");
    const rescue = $("squadRescueButton");
    const revive = $("squadReviveButton");
    const med = $("squadMedButton");
    const roll=$("squadRollButton");if(roll)roll.disabled=!!state.snapshot?.paused||!!state.local?.downed||Number(localSnapshotPlayer()?.lastRollAt||0)+2800>Number(state.snapshot.serverNow||Date.now());
    const armor = $("squadArmorButton");
    const tigerNear = tiger && distance(state.local,tiger) <= (tiger.boss ? 178 : 164);
    const civNear = civilian && distance(state.local,civilian) <= 82;
    const shelter=state.snapshot.shelter;
    const houseNear=shelter?window.TigerCivilianRescue.nearShelterDoor(shelter,state.local,24):
      rescueHouse&&distance(state.local,rescueHouse)<=Number(rescueHouse.r||105);
    const waitingForEscort=houseNear&&following.length>0&&(shelter
      ?!following.some(c=>window.TigerCivilianRescue.nearShelterDoor(shelter,c,24))
      :following.some(c=>distance(c,rescueHouse)>Number(rescueHouse.r||105)+55));
    const reviveNear = teammate?.downed && distance(state.local,teammate) <= 108;
    const unavailable = !!state.local.downed || !!state.snapshot?.paused || !!state.snapshot?.expedition?.ferry?.active;
    const toolButton=$('squadRescueToolButton'),tool=localSnapshotPlayer()?.rescueTool,toolDef=window.TigerRescueTools?.DEFS[tool?.id];
    if(toolButton && toolDef){
      const remaining=Math.max(0,Math.ceil((tool.cooldownUntil-Number(state.snapshot.serverNow||Date.now()))/1000));
      toolButton.innerHTML=`${toolDef.icon} ${esc(toolDef.name)}<br><small>${tool.charges} uses${remaining?` • ${remaining}s`:''}</small>`;
      toolButton.disabled=unavailable||tool.charges<=0||remaining>0;
      toolButton.title=tool.lastEffect||'Use your selected rescue tool';
    }
    const survival = !!state.snapshot?.mission?.survival;
    const searchReady = !state.snapshot?.mission?.checkpointsBeforeRescue || (state.snapshot?.checkpointCompletedIds || []).length >= checkpointRequired();
    const captureReady = tiger && !survival && tiger.capturable!==false && tiger.faction!=='government' && !tiger.lethalWounded && Number(tiger.hp || 0) > 0 && Number(tiger.hp || 0) <= Number(tiger.hpMax || 1) * 0.30;
    const ammoMode = localSnapshotPlayer()?.ammoMode === "rubber" ? "rubber" : "real";
    const profile = state.profile || { ammo:{real:0,rubber:0,tranq:0}, supplies:{medkits:0,armorPlates:0} };
    const status=localSnapshotPlayer()?.ammoStatus,weapon=(state.gearCatalog||[]).find(w=>w.id===profile.equippedWeaponId);
    const ammoHud=$('squadAmmoReadout'),targetHud=$('squadTargetReadout');
    if(ammoHud)ammoHud.textContent=status?window.TigerCombatInterface.summary({...status,weapon:weapon?.name||'Field Carbine'}):`${weapon?.name||'Field Carbine'} · ${ammoMode==='rubber'?'Rubber':'Real'} · Available ${Number(profile.ammo?.[ammoMode]||0)}`;
    if(targetHud)targetHud.textContent=window.TigerCombatInterface?.targetLabel(tiger,tiger?distance(state.local,tiger):0,tiger?.boss?178:164)||'';
    const unavailableLabel = state.snapshot?.expedition?.ferry?.active ? "🛥️ Aboard<br><small>Crossing</small>" : state.snapshot?.paused ? "⏸️ Paused<br><small>Gear menu open</small>" : "⏳ Down<br><small>Recovery</small>";
    if(attack){ attack.innerHTML = unavailable ? unavailableLabel : (tiger ? (tigerNear ? `${ammoMode === "rubber" ? "🟡" : "🔴"} Attack<br><small>${status?`L ${status.loaded} · R ${status.reserve}`:Number(profile.ammo?.[ammoMode] || 0)+' rounds'}</small>` : `🐅 Move Closer<br><small>${Math.round(distance(state.local,tiger))}m</small>`) : "✅ Threat Clear"); attack.disabled = unavailable || !tiger || Number(profile.ammo?.[ammoMode] || 0) < 1; }
    if(capture){
      const blocked = !!tiger?.lethalWounded;
      capture.innerHTML = unavailable ? unavailableLabel : (survival ? "🔴 Survival<br><small>No captures</small>" : (!tiger ? "✅ Threat Clear" : (tiger.capturable===false||tiger.faction==='government' ? "🚫 No Capture<br><small>Response unit</small>" : (blocked ? "🚫 Fresh Tiger<br><small>Real round hit</small>" : (captureReady ? (!tigerNear ? "💉 Move Closer<br><small>Capture range</small>" : `💉 Capture<br><small>${Number(profile.ammo?.tranq || 0)} charges</small>`) : "💉 Capture<br><small>Rubber to 30%</small>")))));
      capture.disabled = unavailable || !tiger || !tigerNear || !captureReady || Number(profile.ammo?.tranq || 0) < 1;
    }
    if(ammo){
      ammo.innerHTML = survival ? "🔴 Real Only<br><small>Kill-only Survival</small>" : (unavailable ? unavailableLabel : `${ammoMode === "rubber" ? "🟡 Rubber" : "🔴 Real"}<br><small>Tap to switch</small>`);
      ammo.disabled = survival || unavailable;
    }
    const remaining=state.snapshot.expedition?state.snapshot.checkpoints.filter(point=>point.manual&&!state.snapshot.checkpointCompletedIds.includes(point.id)):[];
    const site=remaining.find(point=>distance(state.local,point)<=point.r)||remaining[0];
    const gate=nearbySquadGate(state.snapshot,state.local);
    const crate=state.snapshot.fieldCrate;
    const useHabitatGate=site?.id==='wc_habitat_gate'&&distance(state.local,site)<=site.r;
    const openCrate=crate&&!localSnapshotPlayer()?.fieldOps?.collected&&distance(state.local,crate)<=110;
    const canUseProp=!civNear&&!houseNear&&(!site||distance(state.local,site)>site.r);
    if(rescue){delete rescue.dataset.gate;delete rescue.dataset.shelter;}
    if(rescue&&(useHabitatGate||canUseProp&&(gate||openCrate))){
      rescue.dataset.squadAction=useHabitatGate?'expedition-interact':gate?'trail-gate-open':'field-crate';
      rescue.dataset.gate=useHabitatGate?'habitat':'';
      rescue.innerHTML=unavailable?unavailableLabel:useHabitatGate||gate?'◆ Open Gate<br><small>Open the passage</small>':'📦 Open Crate<br><small>Mission supplies</small>';
      rescue.disabled=unavailable;
    }else if(rescue&&site&&(!site.requiresParty||state.snapshot.rescuedIds.length>=rescueRequired())){
      const meters=Math.round(distance(state.local,site));
      rescue.dataset.squadAction='expedition-interact';
      rescue.innerHTML=unavailable?unavailableLabel:`◆ ${esc(site.label)}<br><small>${meters<=site.r?'Tap to engage':meters+'m'}</small>`;
      rescue.disabled=unavailable;
    }else if(rescue&&state.snapshot.expedition?.ferry&&!state.snapshot.expedition.ferry.completed&&state.snapshot.rescuedIds.length>=rescueRequired()){
      const ferry=state.snapshot.expedition.ferry;
      rescue.dataset.squadAction='expedition-ferry';
      rescue.innerHTML=ferry.active?'🛥️ Crossing<br><small>Stay aboard</small>':`🛥️ Board Ferry<br><small>${Math.round(distance(state.local,ferry.from))}m</small>`;
      rescue.disabled=unavailable;
    }else if(rescue){
      const noCivilianLabel = captureRequired() > 0
        ? `🔬 Capture Target<br><small>Use Attack at 30% health</small>`
        : "✅ Civilians Safe";
      rescue.dataset.squadAction = civNear ? "rescue" : (following.length ? "deliver" : "rescue");
      if(shelter&&rescue.dataset.squadAction==='deliver')rescue.dataset.shelter='medic';
      rescue.innerHTML = unavailable ? unavailableLabel : (!searchReady ? "🏠 Search Homes<br><small>Both players required</small>" : (civNear ? `🛟 Rescue<br><small>${esc(civilian.name || "Civilian")}</small>` : (following.length ? (houseNear ? `🏠 ${shelter?'To Medic':'Take to House'}<br><small>${following.length} civilian${following.length===1?"":"s"}</small>` : `🏠 Rescue House<br><small>${Math.round(distance(state.local,rescueHouse))}m • ${following.length} following</small>`) : (civilian ? `👤 Find Civilian<br><small>${Math.round(distance(state.local,civilian))}m</small>` : noCivilianLabel))));
      rescue.disabled = unavailable || !searchReady || (!civNear && (!following.length || !houseNear));
      if(!unavailable && !civNear && waitingForEscort){
        rescue.innerHTML='🏠 Waiting for followers<br><small>Stay near the house door</small>';
        rescue.disabled=true;
      }
    }
    if(revive&&teammate?.tigerPin){
      revive.innerHTML=unavailable?unavailableLabel:"Save<br><small>Teammate</small>";
      revive.disabled=unavailable||distance(state.local,teammate)>108;
    }else if(revive){ revive.innerHTML = unavailable ? unavailableLabel : (teammate?.downed ? (reviveNear ? "💚 Revive<br><small>Teammate</small>" : `💚 Reach Teammate<br><small>${Math.round(distance(state.local,teammate))}m</small>`) : "💚 Revive<br><small>Not needed</small>"); revive.disabled = unavailable || !teammate?.downed; }
    if(med){ med.innerHTML = `❤️ Med<br><small>${squadSupplyCount('medkit')} left</small>`; med.disabled = unavailable || squadSupplyCount('medkit') < 1 || Number(state.local.hp || 0) >= Number(state.local.maxHp || 1); }
    if(armor){ armor.innerHTML = `🛡️ Armor<br><small>${squadSupplyCount('armor')} left</small>`; armor.disabled = unavailable || squadSupplyCount('armor') < 1 || Number(state.local.armor || 0) >= 100; }
    skinSquadControls();
  }

  function skinSquadControls(){
    for(const button of document.querySelectorAll('.squadActions button')){
      if(button.querySelector?.('.touchBtnIcon'))continue;
      const parts=button.innerHTML.split(/<br\s*\/?\s*>/i),line=parts[0],space=line.indexOf(' ');
      button.innerHTML=`<span class="touchBtnIcon">${space<0?'◆':line.slice(0,space)}</span><span class="touchBtnLabel">${space<0?line:line.slice(space+1)}</span>${parts[1]?`<span class="touchBtnMini">${parts.slice(1).join(' ')}</span>`:''}`;
    }
    syncCompactSquadControls();
  }

  function syncCompactSquadControls(){
    const ui=window.TigerCompactControls,host=ui&&document.querySelector?.('.squadControls');
    if(!host)return;
    const snap=state.snapshot;
    const enabled=window.TigerTouchLayout?.simple?.()&&snap?.status==='active';
    host.parentElement?.classList?.toggle('compactSquadField',!!enabled);
    if(!enabled){ui.mount(host,null);return;}
    const button=ui.buttonAction,action=ui.action;
    const rescueButton=$('squadRescueButton'),kind=rescueButton?.dataset.squadAction;
    const objective=kind==='trail-gate-open'||rescueButton?.dataset.gate==='habitat'?'Open Gate':kind==='field-crate'?'Open Crate':
      kind==='expedition-interact'?'Use':kind==='expedition-ferry'?'Board':kind==='deliver'?(rescueButton?.dataset.shelter?'To Medic':'Take to House'):'Rescue';
    const rescue=button('squadRescueButton',objective,kind==='field-crate'?'📦':kind==='trail-gate-open'?'◆':'🛟');
    const capture=button('squadCaptureButton','Capture','💉',{key:'capture'});
    const teammate=remoteSnapshotPlayer();
    const revive=button('squadReviveButton',teammate?.tigerPin?'Save':'Revive','♥',{
      key:'revive',disabled:!(teammate?.downed||teammate?.tigerPin)||!state.local||distance(state.local,teammate)>108
    });
    const mode=localSnapshotPlayer()?.ammoMode==='rubber'?'Rubber':'Real';
    const context=revive&&!revive.disabled?revive:
      rescue&&!rescue.disabled&&kind!=='rescue'?rescue:
      capture&&!capture.disabled?capture:rescue;
    ui.mount(host,{
      enabled,run:`${snap.code}:${snap.startedAt}`,gearDisabled:!!snap.paused,
      fire:button('squadAttackButton','Fire','🔫',{key:'fire',detail:mode}),
      dodge:button('squadRollButton','Dodge','↷',{key:'dodge'}),
      context,
      heal:button('squadMedButton','Heal','♥',{key:'heal',detail:`${squadSupplyCount('medkit')} left`}),
      armor:button('squadArmorButton','Armor','🛡',{key:'armor',detail:`${squadSupplyCount('armor')} left`}),
      menu:action('menu','Menu','☰',()=>{
        const panel=document.querySelector('.squadArenaPanel .squadHowTo');
        if(!panel)return;
        panel.open=!panel.open;
        if(panel.open)panel.scrollIntoView({block:'start'});
        else focusSquadBattlefield();
      }),
      more:[
        {label:'Weapons',items:[
          button('squadAmmoModeButton','Switch Ammo',mode==='Rubber'?'🟡':'🔴',{key:'ammo',detail:mode}),
          action('inventory','Choose Weapon','🔫',()=>dispatchCommand('inventory'))
        ]},
        {label:'Rescue',items:[rescue,capture,revive,button('squadRescueToolButton','Rescue Tool','🎒',{key:'tool'})]}
      ]
    });
  }

  function roleLabel(key){
    return state.roles.find((role)=>role.key === key)?.label || String(key || "Tracker");
  }

  function mountExpeditionPortraits(root){
    if(!root)return;
    (root.querySelectorAll?.('[data-exp-player]')||[]).forEach(canvas=>{
      const player=state.snapshot?.players.find(p=>String(p.userId)===canvas.dataset.expPlayer);
      if(player)window.TigerStrikeBattlefieldRenderer?.drawSoldierPortrait(canvas.getContext('2d'),player.eliteAppearance||{});
    });
  }

  function rosterHtml(){
    const snapshot = state.snapshot;
    const players = snapshot?.players || [];
    const cards = (soloSquadMission()?[0]:[0,1]).map((slot)=>{
      const player = players.find((p)=>Number(p.slot) === slot);
      if(!player){
        return `<div class="squadMember"><div class="squadMemberName">${state.snapshot?.matchmaking === "public" ? "🔎 Searching for a player…" : "Waiting for teammate…"}</div><div class="squadMemberMeta">${state.snapshot?.matchmaking === "public" ? "Quick Match is looking for this exact mission. You can cancel by leaving the squad." : `Send the invitation or share code ${esc(state.code)}`}</div></div>`;
      }
      const mine = Number(player.userId) === viewerId();
      const respawn = respawnSeconds(player);
      const status = player.downed ? (respawn > 0 ? `RESPAWNING IN ${respawn}s` : "DOWNED — needs revive") : (player.online ? `HP ${Math.round(player.hp)}/${Math.round(player.maxHp)}` : "Reconnecting…");
      return `<div class="squadMember ${mine ? "me" : ""} ${player.online ? "" : "offline"}">
        ${player.eliteAppearance?.expeditionUniform?`<canvas class="squadElitePortrait" width="150" height="165" data-exp-player="${player.userId}" aria-label="${esc(player.eliteAppearance.expeditionUniform.name)} portrait"></canvas>`:player.eliteAppearance?.soldier?`<canvas class="squadElitePortrait" width="256" height="256" data-elite-portrait="${esc(player.eliteAppearance.soldier)}" aria-label="${esc(window.TigerEliteCatalog?.items[player.eliteAppearance.soldier]?.name||'Soldier')} portrait"></canvas>`:''}
        ${player.eliteAppearance?.soldier==='crimson_commander'?'<canvas class="eliteCommanderBanner" width="1200" height="220" data-elite-banner="crimson_commander" aria-label="Equipped Crimson Commander profile banner"></canvas>':''}
        <div class="squadMemberName">${Number(player.userId) === Number(state.snapshot?.hostId) ? "👑 " : ""}${mine ? "⭐ " : ""}${esc(player.name)}</div>
        <div class="squadMemberMeta">${esc(window.TigerMasteryRewards?.identityText(player.masteryIdentity)||'No mastery identity equipped')}</div>
        <div class="squadMemberMeta">Uniform: ${esc(player.eliteAppearance?.expeditionUniform?.name||window.TigerEliteCatalog?.items[player.eliteAppearance?.soldier]?.name||player.masteryIdentity?.uniform?.name||'Default')}</div>
        ${player.eliteAppearance?.equipment==='rescue_equipment'?'<div class="squadMemberMeta">Rescue Equipment finish equipped</div>':''}
        <div class="squadMemberMeta">${esc(roleLabel(player.role))} • ${esc(status)}${snapshot.status==='waiting'&&snapshot.readyVersion===1?player.ready?' • READY':' • Not ready':''}</div>
        <div class="squadMemberMeta">❤️ Life ${Math.round(player.livesRemaining || 0)} • Tiger damage ${Math.round(Object.values(player.tigerDamage || {}).reduce((sum,value)=>sum+Number(value||0),0))} • Escorting ${(state.snapshot?.civilians||[]).filter(c=>c.following&&Number(c.followingUserId)===Number(player.userId)).length} • Revives ${Math.round(player.revives || 0)}</div>
      </div>`;
    });
    return cards.join("");
  }

  function roleButtonsHtml(){
    const mine = localSnapshotPlayer();
    const waiting = state.snapshot?.status === "waiting";
    const roles = state.roles.length ? state.roles : [
      {key:"tracker",label:"Tracker"},{key:"medic",label:"Medic"},{key:"assault",label:"Assault"},{key:"trapper",label:"Trapper"},
    ];
    return roles.map((role)=>`<button type="button" class="squadRole ${mine?.role === role.key ? "active" : ""}" ${waiting ? "" : "disabled"} data-squad-command="role" data-squad-role="${esc(role.key)}">${esc(role.label)}</button>`).join("");
  }
  function rescueToolChoicesHtml(){
    const chosen=localSnapshotPlayer()?.rescueTool?.id||'smoke';
    return `<div class="squadSmall">Choose one rescue tool for this mission</div><div class="squadRoleGrid">${Object.values(window.TigerRescueTools?.DEFS||{}).map(def=>`<button type="button" class="squadRole ${chosen===def.id?'active':''}" data-squad-command="tool-select" data-tool-id="${def.id}" ${state.snapshot?.status==='waiting'?'':'disabled'}>${esc(def.icon)} ${esc(def.name)} • ${def.charges} uses</button>`).join('')}</div>`;
  }
  async function rescueToolCommand(toolId){
    if(state.actionBusy)return;
    state.actionBusy=true;
    try{
      if(!toolId && state.local)await sync(true);
      await api(toolId?'tool-select':'tool-use',toolId?{toolId}:{});
      if(toolId){render();setMessage('Rescue tool selected for the next deployment.');}
      else setMessage(localSnapshotPlayer()?.rescueTool?.lastEffect||'Rescue tool deployed.');
    }catch(error){setMessage(error.message,true);}
    finally{state.actionBusy=false;}
  }

  function crisisVoteHtml(){
    const snap=state.snapshot,vote=snap?.crisisVote;
    if(!postCampaignActive()||snap?.status!=="waiting"||!vote)return "";
    const myVote=vote.votes?.[String(viewerId())]||"",resolved=vote.resolvedOptionId||"";
    const ballots=(vote.options||[]).map((option)=>{
      const voters=(snap.players||[]).filter((player)=>vote.votes?.[String(player.userId)]===option.id).map((player)=>player.name);
      return `<button type="button" class="squadMissionChoice ${myVote===option.id?"active":""} ${resolved===option.id?"good":""}" data-squad-command="vote" data-squad-vote="${esc(option.id)}"><span>${esc(option.icon)} ${esc(option.label)}</span><small>${esc(option.desc)}</small><small>${voters.length?`Votes: ${esc(voters.join(", "))}`:"No votes yet"}</small></button>`;
    }).join("");
    const winner=(vote.options||[]).find((option)=>option.id===resolved);
    const status=resolved?`✅ Squad plan: ${winner?.label||resolved} • ${vote.resolvedBy==="leader-tiebreak"?"Split vote—squad leader broke the tie":"Unanimous decision"}`:(snap.memberCount>1?"Both players must vote. If the vote splits, the squad leader's choice wins the tie.":"Choose a response or deploy now with Protect Civilians First as the safe default.");
    return `<section class="squadEquipmentPanel"><div class="squadKicker">🗳️ SERVER-VERIFIED SQUAD VOTE</div><div class="squadSectionTitle">Choose the emergency response</div><div class="squadDesc">${esc(status)}</div><div class="squadGearList">${ballots}</div></section>`;
  }

  function leaderSanctuaryHtml(){
    const sanctuary=state.snapshot?.leaderSanctuary;
    if(!sanctuary?.summary)return "";
    const residents=(sanctuary.residents||[]).map((resident)=>`<div class="squadGearCard"><div class="squadGearIcon">🐅</div><div class="squadGearInfo"><b>${esc(resident.name)} • ${esc(resident.type)}</b><small>Condition ${Number(resident.condition||0)}% • ${resident.releaseReady?"Ready for conservation release":"Recovering under veterinary care"}</small></div></div>`).join("");
    return `<section class="squadEquipmentPanel"><div class="squadKicker">🌿 SQUAD LEADER SANCTUARY</div><div class="squadSectionTitle">${esc(sanctuary.identity?.icon||"🌿")} ${esc(sanctuary.identity?.name||"Living Sanctuary")}</div><div class="squadDesc">You are viewing ${esc(sanctuary.leaderName||"the squad leader")}'s server-backed co-op sanctuary record. It is read-only for teammates and never mixes either player's Solo inventory.</div><div class="squadSmall">Residents ${Number(sanctuary.summary.active||0)}/${Number(sanctuary.summary.capacity||4)} • Holding ${Number(sanctuary.summary.holding||0)} • Released ${Number(sanctuary.summary.released||0)} • Legacy captures ${Number(sanctuary.summary.legacy||0)}</div>${residents?`<div class="squadGearList">${residents}</div>`:`<div class="squadSmall">No named co-op residents yet. The next tiger captured alive will arrive here.</div>`}</section>`;
  }

  function expeditionLobby(snapshot){
    const solo=soloSquadMission(),full=snapshot.memberCount===2;
    const ready=solo||snapshot.allReady;
    return `<div class="squadPanel">
      <div class="squadKicker">RESCUE MODE · ${solo?'SOLO':'PRIVATE CO-OP'}</div>
      <div class="squadMissionName">${esc(missionName())}</div>
      <p class="squadDesc">${esc(snapshot.mission.objective)}</p>
      <div class="squadRow">
        ${snapshot.isHost?`<button class="squadBtn good" id="squadStartButton" data-squad-command="start" ${ready?'':'disabled'}>${solo?'Start Solo Now':ready?'Start Mission':full?'Both Players Must Be Ready':'Need Teammate'}</button>`:'<span>Waiting for the captain to start</span>'}
        ${!solo?`<button class="squadBtn primary" id="squadInviteButton" data-squad-command="invite" ${full?'disabled':''}>Invite Teammate</button><button class="squadBtn" data-squad-command="copy-code">Copy Code · ${esc(displayCode(snapshot.code))}</button>`:''}
        ${snapshot.isHost&&snapshot.memberCount===1?`<button class="squadBtn" data-squad-command="expedition-mode" data-exp-mode="${solo?'squad':'solo'}">${solo?'Play this stage with a teammate':'Play this stage Solo'}</button>`:''}
        <button class="squadBtn" data-squad-command="expedition-save-exit">Save &amp; return later</button>
        <button class="squadBtn danger" data-squad-command="leave">Leave Squad</button>
      </div>
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
      ${!solo?`<section class="squadReadyPanel" id="squadReadyPanel">${readyPanelHtml()}</section>`:''}
      <div class="squadRoster" id="squadRoster">${rosterHtml()}</div>
      ${equipmentButtonsHtml()}
      <details class="squadHowTo"><summary>Field role &amp; rescue tool</summary>
        <div class="squadRoleGrid">${roleButtonsHtml()}</div>${rescueToolChoicesHtml()}
      </details>
    </div>`;
  }

  function lobbyHtml(){
    const snapshot = state.snapshot;
    if(!snapshot){
      if(state.hubSection === "story") return storyCampaignLandingHtml();
      if(state.hubSection === "operations") return specialOperationsLandingHtml();
      return coopHomeHtml();
    }
    if(snapshot.expedition)return expeditionLobby(snapshot);
    const full = snapshot.memberCount >= (soloSquadMission()?1:2);
    const waiting = snapshot.status === "waiting";
    const voteRequired=postCampaignActive()&&full&&!snapshot.crisisVote?.resolvedOptionId;
    return `<div class="squadPanel">
      ${equipmentButtonsHtml()}
      <div class="squadHero">
        <div><div class="squadKicker">${snapshot.matchmaking === "public" ? "Public Quick Match" : (postCampaignActive() ? "Shared Living World Crisis" : (sharedStoryActive() ? "Private Shared Story Squad" : "Private Live Squad"))}</div><div class="squadMissionName">${esc(missionName())}</div><div class="squadDesc">${postCampaignActive() ? "Start alone now or invite one teammate. A teammate may also join after deployment, and difficulty adjusts automatically." : (snapshot.matchmaking === "public" && !full ? "Searching for another Telegram player who selected this exact mission. You can choose your role while you wait." : (soloSquadMission()?"Choose your role and start your Solo event mission.":"Choose a role. The squad leader starts when both players are connected."))}</div></div>
        <button type="button" class="squadCodeBox" data-squad-command="copy-code" aria-label="Copy squad code ${esc(snapshot.code)}"><span class="squadSmall">SQUAD CODE • TAP TO COPY</span><span class="squadCode">${esc(displayCode(snapshot.code))}</span><span class="squadSmall" id="squadMemberCount">${snapshot.memberCount}/${soloSquadMission()?1:2} players in squad • ${(snapshot.players||[]).filter(p=>p.online).length} online</span></button>
      </div>
      <div class="squadRoster" id="squadRoster">${rosterHtml()}</div>
      <section class="squadReadyPanel" id="squadReadyPanel">${readyPanelHtml()}</section>
      ${chapterShelfHtml()}
      ${masteryLockerHtml()}
      ${leaderSanctuaryHtml()}
      <div class="squadSmall">Choose your field role</div><div class="squadRoleGrid">${roleButtonsHtml()}</div>
      ${rescueToolChoicesHtml()}
      <div id="squadCrisisVote">${crisisVoteHtml()}</div>
      ${livingWorldMissionText() ? `<div class="squadConnection">🌍 <b>${esc(snapshot.mission?.livingWorld?.districtName || "District")} deployment briefing:</b> ${esc(livingWorldMissionText())}</div>` : ""}
      <details class="squadHowTo" open><summary>How ${sharedStoryActive() ? "Shared Story" : selectedOperation().title} works</summary><div><b>1.</b> ${soloSquadMission() ? "Cyan soldier = you. This is a one-player event mission.<br><b>2.</b> Rescue villagers, secure the river checkpoints and capture the marked tiger alive.<br><b>3.</b> Lead your followers to the Rescue House. Your event supplies stay separate from other modes." : "Cyan soldier = you. Purple soldier = your real teammate.<br><b>2.</b> Both phones see the same civilians, tigers, health, and extraction.<br><b>3.</b> Either player can rescue an available civilian or attack a tiger. A following civilian belongs to that rescuer, and only one player can complete each tiger capture."}<br><b>4.</b> Bring your followers to the Rescue House and tap Take to House. ${sharedStoryActive() ? (Number(state.storyMissionLevel || 1) >= 100 ? "Then clear the final threat and extract together to complete the Shared Story campaign." : `Then clear the Story threats and extract together. After both rewards are claimed, the same squad can continue to Mission ${Number(state.storyMissionLevel || 1) + 1}.`) : `${esc(missionMeta().objective || selectedOperation().short)} Special Operation progress stays separate from Story.`}</div></details>
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
      <div class="squadRow">
        ${waiting&&!soloSquadMission() ? `<button type="button" class="squadBtn primary" id="squadInviteButton" data-squad-command="invite" ${full?'disabled title="Squad is full"':''}>Invite Teammate</button>` : ""}
        ${waiting && snapshot.isHost ? `<button type="button" class="squadBtn good" id="squadStartButton" data-squad-command="start" ${voteRequired||snapshot.memberCount<2&&!postCampaignActive()&&!soloSquadMission()||snapshot.readyVersion===1&&snapshot.memberCount===2&&!snapshot.allReady?"disabled":""}>${snapshot.readyVersion===1&&snapshot.memberCount===2&&!snapshot.allReady?"Both Players Must Be Ready":voteRequired?"Both Players Must Vote":(full ? "Start Mission" : ((postCampaignActive()||soloSquadMission()) ? "Start Solo Now" : "Need Teammate"))}</button>` : ""}
        ${waiting && !snapshot.isHost ? `<button type="button" class="squadBtn good" disabled>Waiting for Leader</button>` : ""}
        ${waiting && snapshot.memberCount===2 && snapshot.isHost ? `<button type="button" class="squadBtn" data-squad-command="handoff">Pass Leadership</button>` : ""}
        <button type="button" class="squadBtn" data-squad-command="copy-code">Copy Code</button>
        ${!soloSquadMission()?'<button type="button" class="squadBtn" data-squad-command="copy-link">Copy Invite Link</button>':''}
        <button type="button" class="squadBtn danger" data-squad-command="leave">Leave Squad</button>
      </div>
    </div>`;
  }

  function joinSquadHtml(){
    return `<div class="squadJoinCard">
      <div><div class="squadKicker">Already invited?</div><div class="squadSectionTitle">Join a teammate</div><div class="squadSmall">A squad code automatically opens the correct Story mission or Special Operation.</div></div>
      <div class="squadJoinRow"><input class="squadInput" id="squadJoinCode" value="${esc(state.joinDraft)}" maxlength="6" placeholder="ABC123" aria-label="Six-character squad code" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" inputmode="text" enterkeyhint="go"><button type="button" class="squadBtn" data-squad-command="paste-code">Paste</button><button type="button" class="squadBtn primary" data-squad-command="join">Join</button></div>
    </div>`;
  }

  function coopHomeHtml(){
    const storyMax = maxUnlockedStoryLevel();
    return `<div class="squadPanel">
      ${equipmentButtonsHtml()}
      ${chapterShelfHtml()}
      ${masteryLockerHtml()}
      <div class="squadHomeHero"><div class="squadKicker">V11.4 Tiger Strike • Living Sanctuary</div><div class="squadMissionName">Find your squad</div><div class="squadDesc">Quick Match can find another Telegram player for any of the 100 Shared Story missions or a Special Operation. Personal sanctuary progress remains safely separated from co-op inventory while squads continue to share real mission outcomes.</div></div>
      <div class="squadPathGrid">
        <button type="button" class="squadPathCard story" data-squad-command="hub-story">
          <span class="squadPathIcon">📖</span><span class="squadPathTitle">Story Campaign</span>
          <small>Pick a Story mission, then choose Solo or Two Players. Solo supports all ${storyMax} unlocked mission${storyMax === 1 ? "" : "s"}; Two Player is ready for Missions 1–${SHARED_STORY_LEVELS.length}.</small>
          <b>Open Story Campaign →</b>
        </button>
        <button type="button" class="squadPathCard ops" data-squad-command="hub-operations">
          <span class="squadPathIcon">🐅</span><span class="squadPathTitle">Special Operations</span>
          <small>Replayable team missions with their own maps, bosses, badges, and rewards. They do not move or replace Story progress.</small>
          <b>Open Special Operations →</b>
        </button>
      </div>
      ${joinSquadHtml()}
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
      <div class="squadSmall">Both players must open Tiger Strike through the Telegram bot. Active rooms reconnect automatically when the game is reopened.</div>
    </div>`;
  }

  function storyLevelButtonsHtml(){
    const max = maxUnlockedStoryLevel();
    const selected = clamp(Math.floor(Number(state.storyMissionLevel || 1)), 1, max);
    const start = Math.max(1, selected - 2);
    const end = Math.min(max, Math.max(selected + 2, Math.min(max, 5)));
    const levels = [];
    for(let level=start; level<=end; level++){
      const meta = SHARED_STORY_LEVELS.find((row)=>row.level === level);
      levels.push(`<button type="button" class="squadMissionChoice ${selected === level ? "active" : ""}" data-squad-command="select-story" data-squad-story-level="${level}">
        <span>📖 Story Mission ${level}</span><small>${esc(meta?.title || (level <= SHARED_STORY_LEVELS.length ? "Two Player ready" : "Solo ready • Two Player conversion pending"))}</small>
      </button>`);
    }
    return `<div class="squadLevelNav">
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="1">First</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="6">Co-op 6–10</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="11">Chapter 2 • 11–20</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="21">Chapter 3 • 21–30</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="31">Chapter 4 • 31–40</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="41">Chapter 5 • 41–50</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="51">Chapter 6 • 51–60</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="61">Chapter 7 • 61–70</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="71">Chapter 8 • 71–80</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="81">Chapter 9 • 81–90</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="91">Chapter 10 • 91–100</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="${Math.max(1, selected - 1)}" ${selected <= 1 ? "disabled" : ""}>← Previous</button>
      <span>Unlocked ${max}/100</span>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="${Math.min(max, selected + 1)}" ${selected >= max ? "disabled" : ""}>Next →</button>
      <button type="button" class="squadBtn" data-squad-command="select-story" data-squad-story-level="${max}">Current</button>
    </div><div class="squadMissionPicker" aria-label="Choose a Story mission">${levels.join("")}</div>`;
  }

  function sharedLivingWorldHtml(){
    const api = window.TigerLivingWorld;
    if(!api || !state.profile?.livingWorld) return "";
    const living = api.normalizeState(state.profile.livingWorld);
    const cards = api.DISTRICTS.map((definition)=>{
      const district = living.districts[definition.id];
      const consequence = api.missionConsequences?.(living, definition.minMission, { playerCount:2 });
      return `<div class="squadGearCard"><div class="squadGearIcon">${district.tigerPressure >= 70 ? "🔴" : (district.tigerPressure >= 50 ? "🟠" : "🟢")}</div><div class="squadGearInfo"><b>${esc(definition.name)} • Missions ${esc(definition.missions)}</b><small>Tiger Pressure ${district.tigerPressure}% • Settlement Safety ${district.settlementSafety}% • Blood Scent ${district.bloodScent}%</small><small>Shared clears ${district.coopClears} • Rescues ${district.rescues} • Captures ${district.captures} • Kills ${district.kills}</small>${consequence?.enabled ? `<small><b>Next deployment:</b> ${esc(consequence.brief)}</small>` : `<small>District gameplay consequences unlock in a later district phase.</small>`}</div></div>`;
    }).join("");
    return `<section class="squadEquipmentPanel"><div class="squadKicker">V13.0 • YOUR SHARED STORY WORLD</div><div class="squadSectionTitle">🌍 Living Story Districts</div><div class="squadDesc">Shared Story results remain separate from Solo across all thirty districts and all 100 missions. Post-campaign crisis outcomes update this server-owned co-op district record, while event rewards and each player's claim remain protected from duplicates.</div><div class="squadSmall"><b>Latest:</b> ${esc(living.headline)}</div><div class="squadGearList">${cards}</div></section>`;
  }

  function storyCampaignLandingHtml(){
    const level = clamp(Math.floor(Number(state.storyMissionLevel || 1)), 1, maxUnlockedStoryLevel());
    const coopReady = twoPlayerStoryReady(level);
    return `<div class="squadPanel">
      <button type="button" class="squadBackLink" data-squad-command="hub-home">← Co-op Home</button>
      <div class="squadSectionHead"><div><div class="squadKicker">Same campaign • choose every mission</div><div class="squadMissionName">📖 Story Campaign</div><div class="squadDesc">Your normal Story missions and unlocks. Choose Solo when you are alone or Two Players when a teammate is ready.</div></div><span class="squadProgressPill">Story ${maxUnlockedStoryLevel()}/100</span></div>
      ${chapterShelfHtml()}
      ${masteryLockerHtml()}
      ${window.TigerMissionDebrief?.journeyHtml?.({scope:'coop',state:state.profile?.missionDebriefs,maxLevel:maxUnlockedStoryLevel(),selectedLevel:level,missions:SHARED_STORY_LEVELS}) || storyLevelButtonsHtml()}
      <div class="squadSelectedMission"><div><div class="squadKicker">Selected mission</div><div class="squadSectionTitle">Story Mission ${level}</div><div class="squadDesc">${esc(selectedStoryDescription())}</div></div><span class="squadReadyPill ${coopReady ? "ready" : "pending"}">${coopReady ? "Two Player ready" : "Solo only for now"}</span></div>
      <div class="squadPartyChoice">
        <button type="button" class="squadPathCard solo" data-squad-command="play-solo"><span class="squadPathIcon">👤</span><span class="squadPathTitle">Play Solo</span><small>Continue to the normal Story map and pre-deploy setup for Mission ${level}.</small><b>Prepare Solo Mission →</b></button>
        <button type="button" class="squadPathCard quick ${coopReady ? "" : "locked"}" data-squad-command="quick-match" ${coopReady ? "" : "disabled"}><span class="squadPathIcon">⚡</span><span class="squadPathTitle">Quick Match</span><small>Find another Telegram player who chose Story Mission ${level}. Mission level and rewards stay exact.</small><b>Find a Player →</b></button>
        <button type="button" class="squadPathCard team ${coopReady ? "" : "locked"}" data-squad-command="create" ${coopReady ? "" : "disabled"}><span class="squadPathIcon">🔒</span><span class="squadPathTitle">Private Squad</span><small>${coopReady ? `Create a private two-player Story Mission ${level} room for somebody you invite.` : "This mission still needs its full Two Player conversion. Play it Solo without losing progress."}</small><b>${coopReady ? "Create Private Squad →" : "Two Player coming later"}</b></button>
      </div>
      ${joinSquadHtml()}
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
      <div class="squadSmall">Story progression belongs to each player. Special Operation badges and rewards are kept separate.</div>
      ${sharedLivingWorldHtml()}
    </div>`;
  }

  function specialOperationsLandingHtml(){
    const operation = selectedOperation();
    return `<div class="squadPanel">
      <button type="button" class="squadBackLink" data-squad-command="hub-home">← Co-op Home</button>
      ${equipmentButtonsHtml()}
      <div class="squadSectionHead"><div><div class="squadKicker">Replayable team challenges</div><div class="squadMissionName">🐅 Special Operations</div><div class="squadDesc">These missions have their own objectives, badges, and rewards. They never skip, replace, or unlock Story missions.</div></div><span class="squadProgressPill">Team mode</span></div>
      <div class="squadOperationGrid">
        ${SPECIAL_OPERATIONS.map((row)=>`<button type="button" class="squadMissionChoice ${operation.id === row.id ? "active" : ""}" data-squad-command="select-operation" data-squad-operation="${esc(row.id)}"><span>${row.icon} ${esc(row.title)}</span><small>${esc(row.short)}</small></button>`).join("")}
      </div>
      <div class="squadSelectedMission"><div><div class="squadKicker">Playable now • ${esc(operation.mapLabel)}</div><div class="squadSectionTitle">${operation.icon} ${esc(operation.title)}</div><div class="squadDesc">${esc(operation.description)}</div><div class="squadSmall"><b>Reward:</b> ${esc(operation.reward)}</div></div><span class="squadReadyPill ready">Two Players</span></div>
      <div class="squadRow"><button type="button" class="squadBtn primary" data-squad-command="quick-match">⚡ Quick Match ${esc(operation.title)}</button><button type="button" class="squadBtn good" data-squad-command="create">🔒 Create Private ${esc(operation.title)} Squad</button></div>
      ${joinSquadHtml()}
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
      <div class="squadSmall">Each Special Operation has its own badge and payout. Special Operations do not change your Story mission number.</div>
    </div>`;
  }

  function arenaHtml(){
    const snap = state.snapshot;
    const mine = localSnapshotPlayer();
    const bossPct = snap?.boss ? Math.round((snap.boss.hp / snap.boss.hpMax) * 100) : 100;
    const rescued = snap?.securedCivilianIds?.length || 0;
    const required = rescueRequired();
    const activeThreats = (snap.tigers || []).filter((t)=>!t.defeated).length;
    const seconds = Math.max(0, Math.ceil(Number(snap?.timeLeftMs || 0) / 1000));
    const survival = !!snap?.mission?.survival;
    const survivalWave = Math.max(1, Number(snap?.mission?.survivalWave || 1));
    const survivalCleared = Math.max(0, Number(snap?.mission?.survivalWavesCleared || 0));
    const regroupSeconds = Math.max(0, Math.ceil(Number(snap?.mission?.survivalIntermissionMs || 0) / 1000));
    const statusText = snap?.status === "complete" ? "MISSION COMPLETE" : (snap?.status === "failed" ? "MISSION FAILED" : (snap?.paused ? "PAUSED" : (survival ? (regroupSeconds > 0 ? `WAVE ${survivalWave} CLEAR • ${regroupSeconds}s` : `WAVE ${survivalWave}`) : `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`)));
    const controlsDisabled = snap?.paused ? "disabled" : "";
    const profile = state.profile || { ammo:{real:0,rubber:0,tranq:0}, supplies:{medkits:0,armorPlates:0} };
    const ammoMode = mine?.ammoMode === "rubber" ? "rubber" : "real";
    return `<div class="squadPanel squadArenaPanel ${snap.expedition?'expeditionArena':''}">
      <details class="squadHowTo"><summary>Mission menu · Gear &amp; radio</summary>${equipmentButtonsHtml()}
      ${fieldRadioHtml()}
      <section class="squadRescueTeamwork" aria-label="Civilian teamwork"><div id="squadRescueCounts" class="squadSmall" role="status"></div><div id="squadEscortActions" class="squadRow"></div><div class="squadRow"><button type="button" class="squadBtn" data-squad-command="tool-preview">Preview Tool • No Charge</button><span id="squadToolPreview" class="squadSmall"></span></div></section>
      ${livingWorldMissionText() ? `<div class="squadConnection" id="squadLivingWorldNotice">🌍 ${esc(livingWorldMissionText())}</div>` : ""}
      <div class="squadConnection" id="squadAwarenessNotice">${esc(awarenessText())}</div>
      ${snap.mission?.dangerNote ? `<div class="squadConnection bad" id="squadDangerNotice">${esc(dangerText())}</div>` : ""}
      <p class="squadControllerHelp">Controller: left stick/D-pad move · right stick aim · RT/A fire · B roll · X rescue · Y med · LB/RB ammo/capture · R-stick armor · Start pause. Touch controls remain available.</p></details>
      <div class="squadHud">
        <div class="squadHudCard"><div class="squadHudLabel">Tiger Threats</div><div class="squadHudValue" id="squadBossHud">${snap.boss?.boss ? `${esc(snap.boss.name || "Alpha")} ${Math.round(snap.boss.hp)} HP` : `${activeThreats} ${snap.expedition?'tigers':'Story tigers'}`} • ${activeThreats} active</div></div>
        <div class="squadHudCard"><div class="squadHudLabel">${survival ? "Survival" : (captureRequired() > 0 ? "Research" : "Civilians")}</div><div class="squadHudValue" id="squadCivHud">${survival ? `${survivalCleared} wave${survivalCleared === 1 ? "" : "s"} cleared` : (captureRequired() > 0 ? `${captureProgress()}/${captureRequired()} captured` : (required > 0 ? `${rescued}/${required} safe` : "No escort objective"))}</div></div>
        <div class="squadHudCard"><div class="squadHudLabel">Mission</div><div class="squadHudValue" id="squadMissionHud">${statusText}</div></div>
        <div class="squadHudCard"><div class="squadHudLabel">Your Armor / Health</div><div class="squadHudValue" id="squadLivesHud">${Math.round(mine?.armor||0)} armor · ${Math.round(mine?.hp||0)} HP</div></div>
      </div>
      <div class="squadStoryStrip"><span>${sharedStoryActive() ? "📖" : selectedOperation().icon} ${esc(missionMeta().title || missionName())}</span><span>🎯 ${esc(missionMeta().objective || "Shared objectives")}</span><span>${sharedStoryActive() ? "🏘️ Story Campaign District" : `🗺️ ${esc(missionMeta().chapterName || selectedOperation().mapLabel)}`}</span></div>
      ${snap.expedition&&expedition.isFinal(snap.expedition.id,snap.expedition.stage)?`<div class="squadObjective expeditionBoarding" id="squadBoarding" role="status"></div>`:''}
      <div class="squadConnection ${remoteSnapshotPlayer()?.online === false ? "bad" : ""}" id="squadConnection" role="status">${esc(playerConnectionText())}</div>
      ${postCampaignActive() && snap.memberCount < 2 && snap.status === "active" ? `<div class="squadRow"><button type="button" class="squadBtn primary" data-squad-command="invite">Invite Teammate During Crisis</button><button type="button" class="squadBtn" data-squad-command="copy-code">Copy Drop-in Code</button></div>` : ""}
      <div class="squadPauseNotice" id="squadPauseNotice" ${snap?.paused ? "" : "hidden"}>${snap?.paused ? esc(pauseSummary()) : ""}</div>
${snap.expedition?.convoy?'<div class="squadStatus" id="squadConvoy" role="status"></div>':''}
      <div class="squadObjective" id="squadObjective">${objectiveText()}</div>
      <div class="combatAmmoReadout" id="squadAmmoReadout" role="status"></div><div class="combatTargetReadout" id="squadTargetReadout"></div>
      <div class="battlefieldProgress" id="squadMissionProgress">${esc(window.TigerBattlefieldAwareness?.progress(snap)||'')}</div>

      ${survival && snap.mission.survivalExtractAvailable ? `<div class="squadConnection">✅ Extraction unlocked. Both players may bank the current reward, or stay out of the circle until the next wave begins.</div>` : ""}
      <div class="squadStatus" id="squadStatus">${esc(state.message)}</div>
      <div class="squadMapLegend"><span><i class="you"></i>You</span><span><i class="team"></i>Teammate</span><span>${captureRequired() > 0 ? "🔬 Capture target" : "👤 Civilian"}</span><span>🐅 Tiger</span></div>
      <div id="squadBattlefield" class="squadBattlefield" style="position:relative">
      <div id="squadPinAssist" role="group" aria-label="Teammate rescue" hidden style="position:absolute;z-index:38;top:4px;left:50%;transform:translateX(-50%);width:clamp(142px,44%,194px);pointer-events:none;text-align:center;background:#0c202ae8;border:2px solid #ffbc57;border-radius:12px;padding:3px;box-sizing:border-box">
        <span style="display:block;color:#ffe4ab;font:800 13px/18px system-ui"></span>
        <canvas width="400" height="165" aria-label="Live teammate struggle" style="display:block;width:100%;height:min(15vw,14dvh,74px);object-fit:contain"></canvas>
        <button type="button" style="pointer-events:auto;touch-action:manipulation;display:block;width:100%;min-height:44px;border:0;border-radius:9px;padding:3px;background:#ffca60;color:#132328;font:900 14px system-ui;opacity:1">Save teammate</button>
      </div>
      <canvas id="squadArena" width="1200" height="760" aria-label="${esc(missionName())} battlefield with a player-following camera"></canvas>
      <span class="fieldVitals" id="squadFieldVitals">HP ${Math.round(mine?.hp||0)} · Armor ${Math.round(mine?.armor||0)}</span>
      <div class="squadControls ${["complete","failed"].includes(snap.status) ? "resultOpen" : ""}">
        <div class="squadJoystick ${controlsDisabled ? "disabled" : ""}" id="squadJoystick" aria-label="Movement joystick">
          <div class="squadJoystickRing"><div class="squadJoystickKnob" id="squadJoystickKnob"></div></div><span>Move</span>
        </div>
        <div class="squadActions">
          <button type="button" class="squadActionBtn attack" id="squadAttackButton" data-squad-command="action" data-squad-action="attack">🎯 Attack<br><small>${ammoMode === "rubber" ? "🟡" : "🔴"} ${Number(profile.ammo?.[ammoMode] || 0)}</small></button>
          ${survival
            ? `<button type="button" class="squadActionBtn" id="squadAmmoModeButton" disabled>🔴 Real Only<br><small>No capture</small></button>`
            : `<button type="button" class="squadActionBtn" id="squadAmmoModeButton" data-squad-command="action" data-squad-action="ammo-mode">${ammoMode === "rubber" ? "🟡 Rubber" : "🔴 Real"}<br><small>Tap to switch</small></button><button type="button" class="squadActionBtn rescue" id="squadCaptureButton" data-squad-command="action" data-squad-action="capture">💉 Capture<br><small>${Number(profile.ammo?.tranq || 0)} charges</small></button>`}
          <button type="button" class="squadActionBtn rescue" id="squadRescueButton" data-squad-command="action" data-squad-action="rescue">🛟 Rescue</button>
          <button type="button" class="squadActionBtn revive" id="squadReviveButton" data-squad-command="action" data-squad-action="revive">💚 Revive</button>
          <button type="button" class="squadActionBtn med" id="squadMedButton" data-squad-command="gear-use" data-squad-item="field_medkit">❤️ Med<br><small>${Number(profile.supplies?.medkits || 0)} left</small></button>
          <button type="button" class="squadActionBtn armor" id="squadArmorButton" data-squad-command="gear-use" data-squad-item="armor_plate">🛡️ Armor<br><small>${Number(profile.supplies?.armorPlates || 0)} left</small></button>
          <button type="button" class="squadActionBtn" id="squadRollButton" data-squad-command="action" data-squad-action="roll">↯ Roll</button>
          <button type="button" class="squadActionBtn rescue" id="squadRescueToolButton" data-squad-command="tool-use">Rescue Tool</button>
        </div>
      </div>
      </div>
      ${snap.expedition?.report?`<section id="squadExpeditionReport">${window.TigerRescueExpeditionHub.reportHtml(snap.expedition.report,snap.expedition.reward)}</section>`:''}
      <div id="squadDebrief">${squadDebriefHtml(snap)}</div>
      <div class="squadBanner ${["complete","failed"].includes(snap.status) ? "show" : ""}" id="squadResultBanner">
        <div class="squadBannerTitle">${snap.status === "complete" ? (snap.expedition?"🛟 Expedition Stage Complete":"🏆 Squad Extracted!") : (snap.failureReason === "squad_wipe" ? "💀 Squad Wiped" : (snap.failureReason === "teammate_left" ? "🔄 Teammate Left" : "⏱️ Operation Failed"))}</div>
        <div class="squadBannerText">${snap.status === "complete" && snap.expedition ? (expedition.isFinal(snap.expedition.id,snap.expedition.stage)?`${snap.expedition.id==='wildlife-corridor'?`Protected reserve secured · ${snap.expedition.cargo.length} recorded transport animals released. Workers remain safe at the shelter.`:`Evacuated by ${snap.expedition.helicopter?'helicopter':'boat'}: ${esc(snap.civilians.filter(c=>c.secured).map(c=>c.name).join(", "))}.`}`:(snap.expedition.stage===2?esc(expedition.definition(snap.expedition.id).routes[snap.expedition.route].checkpointResult||expedition.definition(snap.expedition.id).routes[snap.expedition.route].result):"The captain can save and choose how to play the next stage.")) : snap.status === "complete" ? `${sharedStoryActive() ? (Number(state.storyMissionLevel || 1) >= 100 ? "Story Mission 100 completed together. Both players can claim the final reward—the full Shared Story campaign is complete." : `Story Mission ${Number(state.storyMissionLevel || 1)} completed together. Story Mission ${Number(state.storyMissionLevel || 1) + 1} unlocks when each player claims the result.`) : `${snap.memberCount > 1 ? "Both players cleared" : "You cleared"} ${esc(selectedOperation().title)}. Every participating player can claim one personal reward.`}` : (snap.failureReason === "squad_wipe" ? `${snap.memberCount > 1 ? "Both soldiers used their field life" : "Your soldier used the field life"} and went down. The squad leader can restart this mission.` : (snap.failureReason === "teammate_left" ? "Your teammate left during the mission. The squad code is still yours. Invite them back or add another player, then restart together." : (snap.failureReason==="required_capture_lost"?"The marked tiger was killed. Restart and use Rubber rounds, then Capture.":`Time expired. The squad leader can restart ${esc(missionName())}.`)))}</div>
        ${snap.status==='complete'&&departureSceneLabel(snap)?`<div class="squadTransportMovie"><canvas id="squadExpeditionBoat" width="560" height="232" aria-label="${departureSceneLabel(snap)}"></canvas><div class="squadRow"><button class="squadBtn" data-squad-command="expedition-movie">Watch again</button><button class="squadBtn" data-squad-command="expedition-skip">Skip scene</button></div></div>`:''}
        ${!snap.expedition && snap.status === "complete" && (snap.capturedIds || []).length ? `<div class="squadTransportMovie"><div class="squadSmall">🚛 Wildlife Recovery • ${(snap.capturedIds || []).length} cage${(snap.capturedIds || []).length===1?"":"s"}</div><canvas id="squadTransportCanvas" width="520" height="210" aria-label="Co-op wildlife transport movie"></canvas><button type="button" class="squadBtn" data-squad-command="transport-skip">Skip Movie</button></div>` : ""}
        <section id="squadLaunchFeedback" hidden></section><div class="squadResultActions" id="squadResultActions">${completionActionsHtml()}</div>
      </div>
      <div class="squadSmall" style="margin-top:8px">Hold and drag the joystick to move your soldier. Rescue civilians, then use Take to House inside the Rescue House circle. Each player has one automatic field life. ${postCampaignActive() ? "Every currently connected crisis player must finish inside extraction; the operation scales safely between one and two players." : (expeditionActive()?(soloSquadMission()?"Enter the marked extraction circle.":"Both players must finish inside extraction."):soloSquadMission()?"Reach the rescue boat after all objectives are complete.":"Both players must finish inside extraction.")}</div>
    </div>`;
  }

  async function openRescueResultCard(){
    clearPresentationInput();
    const snap=state.snapshot,run=snap?.status==='complete'?snap.debrief:state.profile?.missionDebriefs?.last;
    if(!window.TigerRescueCards?.model(run,state.profile?.missionDebriefs))return setMessage('Claim a completed mission result before making its card.',true);
    const players=(snap?.players||[]).map(p=>({...p}));
    window.TigerRescueCards.open({run,records:state.profile.missionDebriefs,players,profileType:rescueEventActive()?(soloRescueEvent()?'monsoon-solo':'monsoon-rescue'):'',squad:()=>state.snapshot,invite:async()=>{
      const code=state.code;await api('sync');
      if(state.code!==code||!window.TigerRescueCards.invitationAvailable(state.snapshot))throw Error('This squad no longer has a waiting space. Return to the squad to check its status.');
      await invite();
    }});
  }

  function completionActionsHtml(){
    const snap = state.snapshot;
    if(!snap) return "";
    if(snap.expedition){
      const back='<button class="squadBtn" data-squad-command="expedition-save-exit">Save &amp; return later</button><button class="squadBtn danger" data-squad-command="leave">Leave Squad</button>';
      if(snap.status==='complete'){
        const next=snap.expedition.stage<expedition.stageCount(snap.expedition.id)
          ? snap.isHost?'<button class="squadBtn good" data-squad-command="expedition-continue">Continue Expedition</button>':`<span class="squadSmall">The captain can prepare Stage ${snap.expedition.stage+1} for this squad.</span>`
          : '<button class="squadBtn good" data-squad-command="expedition-save-exit">View Full Expedition Report</button>';
        return next+back;
      }
      if(snap.status==='failed')return `${snap.isHost&&(snap.memberCount===2||soloSquadMission())?'<button class="squadBtn good" data-squad-command="restart">Retry This Stage</button>':''}${back}`;
    }
    const eventClosed=rescueEventActive()&&snap.eventSchedule?.phase!=='active';
    if(snap.status === "failed") return `${snap.failureReason === "teammate_left" && snap.memberCount < 2 ? `<button type="button" class="squadBtn primary" data-squad-command="invite">Invite Replacement</button><button type="button" class="squadBtn" data-squad-command="copy-code">Copy Code</button>` : ""}${snap.isHost ? `<button type="button" class="squadBtn good" data-squad-command="restart" ${eventClosed||snap.memberCount < 2&&!soloSquadMission() ? "disabled" : ""}>${eventClosed?"Event closed":snap.memberCount < 2&&!soloSquadMission() ? "Need Teammate" : "Restart Mission"}</button>` : `<button type="button" class="squadBtn" disabled>Waiting for Leader to Restart</button>`}${snap.isHost && snap.memberCount === 2 ? `<button type="button" class="squadBtn" data-squad-command="handoff">Pass Leadership</button>` : ""}<button type="button" class="squadBtn danger" data-squad-command="leave">Leave Squad</button>`;
    if(snap.status !== "complete") return "";
    const mine = localSnapshotPlayer();
    const nextLevel = Number(snap.nextStoryMissionLevel || 0);
    const parts = [];
    if(mine?.rewardClaimed&&window.TigerRescueCards?.model(snap.debrief,state.profile?.missionDebriefs))parts.push('<button type="button" class="squadBtn" data-squad-command="rescue-card">View & share rescue card</button>');
    if(!mine?.rewardClaimed) parts.push(`<button type="button" class="squadBtn good" data-squad-command="claim">Claim Mission Reward</button>`);
    else parts.push(`<button type="button" class="squadBtn" disabled>✅ Reward Claimed</button>${rescueEventActive()?'<button type="button" class="squadBtn" data-squad-command="claim">Retry event credit</button>':''}${snap.memberCount===2?'<button type="button" class="squadBtn" data-squad-command="claim">Retry team record</button>':''}`);
    if(sharedStoryActive() && nextLevel){
      if(snap.isHost) parts.push(`<button type="button" class="squadBtn primary" data-squad-command="continue" ${snap.allRewardsClaimed ? "" : "disabled"}>${snap.allRewardsClaimed ? `Continue to Mission ${nextLevel}` : "Waiting for Both Rewards"}</button>`);
      else parts.push(`<button type="button" class="squadBtn primary" disabled>${snap.allRewardsClaimed ? `Waiting for Leader • Mission ${nextLevel}` : "Waiting for Both Rewards"}</button>`);
    }else if(sharedStoryActive()) parts.push(`<button type="button" class="squadBtn good" disabled>✅ Shared Story Campaign Complete</button>`);
    if(snap.isHost&&!eventClosed)parts.push(`<button type="button" class="squadBtn" data-squad-command="replay" ${snap.allRewardsClaimed||snap.memberCount===1&&mine?.rewardClaimed?'':'disabled'}>${rescueEventActive()?"Play Again • Keep This Squad":"Replay • Personal Best Attempt"}</button>`);
    if(eventClosed)parts.push('<div class="squadSmall">Event paused or closed. Earned rewards remain yours; new attempts open when the organizer resumes the event.</div>');
    parts.push(`<div class="squadSmall">${rescueEventActive()?"Each new successful event attempt earns new rescue credit and an event payout once. Reopening or claiming the same attempt twice does not.":"Replaying keeps this squad and mission. Previously claimed mission payouts are not granted again."}</div>`);
    if(snap.isHost && snap.memberCount === 2) parts.push(`<button type="button" class="squadBtn" data-squad-command="handoff">Pass Leadership</button>`);
    parts.push(`<button type="button" class="squadBtn danger" data-squad-command="leave">Leave Squad</button>`);
    parts.push('<button type="button" class="squadBtn" data-squad-command="debrief-hq">Return to HQ • Leave Squad</button>');
    parts.push(`<div class="squadSmall">The squad stays together under code ${esc(snap.code)} until a player chooses Leave Squad.</div>`);
    return parts.join("");
  }

  function connectionText(){
    const remote = remoteSnapshotPlayer();
    if(!remote&&soloSquadMission())return expeditionActive()?"Solo expedition stage":"Solo event mission • your progress and supplies are separate.";
    if(!remote) return postCampaignActive() && state.snapshot?.status === "active" ? "Solo crisis active • invite one teammate at any time." : "Waiting for your teammate…";
    return remote.online ? `${remote.name} is connected live.` : `${remote.name} is reconnecting…`;
  }
  function respawnSeconds(player){
    const at = Number(player?.respawnAt || 0);
    if(!at) return 0;
    return Math.max(0, Math.ceil((at - Number(state.snapshot?.serverNow || Date.now())) / 1000));
  }
  function livesHudText(){
    const players = state.snapshot?.players || [];
    return players.map((p)=>`${Number(p.userId) === viewerId() ? "You" : "Team"} ${Math.round(p.livesRemaining || 0)}`).join(" • ") || "1 each";
  }
  function playerConnectionText(){
    if(state.snapshot?.paused) return pauseSummary();
    const mine = localSnapshotPlayer();
    if(mine?.downed){
      const seconds = respawnSeconds(mine);
      if(seconds > 0) return `Field life activated—respawning at Base Camp in ${seconds}s.`;
      return "You are out of lives—your teammate must revive you. If both soldiers are down, the leader can restart.";
    }
    return connectionText();
  }
  let radioLocateUntil=0,radioMuted=false,radioCallout='',radioCalloutAt=0;
  let rescueToolPreviewUntil=0;
  function updateRescueTeamwork(){
    const snap=state.snapshot,api=window.TigerEscortTeamwork;if(!snap||!api)return;
    const mine=localSnapshotPlayer(),other=remoteSnapshotPlayer();if(!mine)return;
    const now=Number(snap.serverNow||Date.now()),civilians=snap.civilians||[],counts=api.counts(civilians,viewerId(),now);
    const countNode=$('squadRescueCounts');if(countNode)countNode.textContent=`You: ${counts.you} following • Teammate: ${counts.teammate} • Entering: ${counts.entering} • Safe inside: ${counts.safe} • Awaiting rescue: ${counts.available}`;
    const disabled=mine.downed||snap.paused||snap.status!=='active',offer=api.activeOffer(snap.escortOffer,snap,now),actions=$('squadEscortActions');
    let html='';
    if(offer){
      const seconds=Math.max(0,Math.ceil((offer.expiresAt-now)/1000));
      html=offer.to===viewerId()?`<span class="squadSmall">Teammate offers ${offer.civilianIds.length} followers • ${seconds}s</span><button type="button" class="squadBtn good" data-squad-command="escort-accept" data-offer-id="${esc(offer.id)}" ${disabled?'disabled':''}>Accept Escort</button><button type="button" class="squadBtn" data-squad-command="escort-decline" data-offer-id="${esc(offer.id)}" ${disabled?'disabled':''}>Decline</button>`:`<span class="squadSmall">Waiting for teammate to accept • ${seconds}s</span><button type="button" class="squadBtn" data-squad-command="escort-decline" data-offer-id="${esc(offer.id)}" ${disabled?'disabled':''}>Cancel Handoff</button>`;
    }else if(other){
      const followers=api.followers(civilians,viewerId()),near=api.distance(state.local||mine,other)<=160&&followers.every(c=>api.distance(c,other)<=api.RANGE);
      if(followers.length)html+=`<button type="button" class="squadBtn" data-squad-command="escort-offer" ${disabled||other.downed||!near||other.online===false?'disabled':''}>Offer ${followers.length} Followers</button><span class="squadSmall">Meet within 160m; teammate must accept.</span>`;
    }
    if(other?.downed){const recover=api.transferable(civilians,other.userId,state.local||mine);html+=`<button type="button" class="squadBtn good" data-squad-command="escort-recover" ${disabled||!recover.length?'disabled':''}>Recover Escort (${recover.length} Nearby)</button><span class="squadSmall">Reach the downed rescuer’s civilians within 200m.</span>`;}
    if(actions&&actions.innerHTML!==html){actions.innerHTML=html;bindCommandButtons();}
    const preview=window.TigerRescueTools?.preview(mine.rescueTool,snap.players||[],civilians,state.local||mine),node=$('squadToolPreview');
    if(node)node.textContent=preview?`Live preview: ${preview.label}`:'';
  }
  async function escortCommand(kind,offerId){
    if(state.actionBusy)return;state.actionBusy=true;
    try{await sync(true);await api(kind,{offerId});setMessage(kind==='escort-offer'?'Handoff offered. Your teammate must accept.':kind==='escort-decline'?'Escort request closed.':'Escort ownership transferred. No extra rescue credit awarded.');updateRescueTeamwork();}
    catch(error){setMessage(error.message,true);}finally{state.actionBusy=false;}
  }
  try{radioMuted=localStorage.getItem('ts_field_radio_muted')==='1';}catch(e){}
  function fieldRadioHtml(){
    return `<div id="radioMessages" class="squadConnection" role="status"></div><details class="squadRadio"><summary>📻 Field Radio & Shared Objective</summary><div class="squadRow"><button type="button" class="squadBtn" data-squad-command="radio-locate">🎯 Locate Objective</button>${Object.entries(window.TigerFieldRadio?.SIGNALS||{}).map(([kind,label])=>`<button type="button" class="squadBtn" data-squad-command="radio" data-radio-kind="${kind}" ${kind==='capture'&&state.snapshot?.mission?.survival?'disabled':''}>${esc(label)}</button>`).join('')}<button type="button" class="squadBtn" id="radioMuteButton" data-squad-command="radio-mute">Mute radio alerts</button></div><div id="radioGuide" class="squadSmall"></div><div id="radioFollowers" class="squadSmall"></div></details>`;
  }
  function radioSignals(){
    const snap=state.snapshot;
    return window.TigerFieldRadio?.activeSignals(snap?.players||[],Number(snap?.serverNow||Date.now()),`${snap?.code}:${snap?.startedAt}`)||[];
  }
  async function sendFieldRadio(kind){
    if(state.snapshot?.status!=='active')return;
    try{await sync(true);await api('radio',{kind});updateFieldRadio();}
    catch(e){setMessage(e.message||'Radio unavailable.',true);}
  }
  function updateFieldRadio(){
    const api=window.TigerFieldRadio,snap=state.snapshot;if(!api||!snap)return;
    const guide=api.guide(snap,viewerId());
    const node=$('radioGuide');if(node)node.textContent=guide?`🎯 ${guide.action} • ${guide.label||guide.name||guide.id||'Destination'} • ${guide.distance}m`:'Follow the mission objective above.';
    const followers=$('radioFollowers');if(followers)followers.textContent=(snap.civilians||[]).map(c=>`${c.name||c.id}: ${api.civilianStatus({...c,secured:(snap.securedCivilianIds||[]).includes(c.id)},viewerId())}`).join(' • ');
    const mute=$('radioMuteButton');if(mute)mute.textContent=radioMuted?'Unmute radio alerts':'Mute radio alerts';
    const next=api.callout(snap,viewerId()),now=Date.now();
    if(next!==radioCallout&&now-radioCalloutAt>=6000){radioCallout=next;radioCalloutAt=now;}
    const messages=$('radioMessages');if(messages)messages.textContent=radioMuted?'Radio alerts muted. Objective guidance remains available.':[...radioSignals().map(s=>`${s.name}: ${s.label}`),...(now-radioCalloutAt<6000&&radioCallout?[radioCallout]:[])].join(' • ')||'Radio ready • signals last 12 seconds.';
  }
  function drawFieldRadio(ctx){
    const api=window.TigerFieldRadio;if(!api)return;
    const targets=radioMuted?[]:radioSignals();
    const convoy=state.snapshot?.expedition?.convoy;
    if(convoy&&!convoy.arrived){
      targets.push({...convoy,...state.convoyDraw,label:`CONVOY ${Math.floor(convoy.distance/Math.max(1,convoy.total)*100)}%`});
    }
    if(Date.now()<radioLocateUntil){const guide=api.guide(state.snapshot,viewerId());if(guide)targets.push({...guide,label:guide.action});}
    ctx.save();ctx.lineWidth=3;ctx.font='900 12px system-ui';ctx.textAlign='center';
    for(const target of targets){ctx.strokeStyle='#fde047';ctx.fillStyle='#fef9c3';ctx.beginPath();ctx.arc(target.x,target.y,35,0,Math.PI*2);ctx.stroke();ctx.fillText(target.label,target.x,target.y-45);const mine=state.local||localSnapshotPlayer();if(mine){ctx.setLineDash([9,7]);ctx.beginPath();ctx.moveTo(mine.x,mine.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);}}
    ctx.restore();
  }
  function objectiveText(){
    const snap = state.snapshot;
    if(!snap) return "";
    if(snap.expedition?.ferry?.active)return 'The ferry is carrying the rescue party across. Controls return at the far landing.';
    if(snap.paused) return "Shared mission paused safely. The clock, tigers, movement, damage, and respawn timer are stopped.";
    const mine = localSnapshotPlayer();
    const respawn = respawnSeconds(mine);
    if(mine?.downed && respawn > 0) return `Recovery: Your field life is returning you to Base Camp in ${respawn}s.`;
    if(snap.failureReason === "squad_wipe") return "Squad wipe: Restart Mission restores both soldiers, both field lives, civilians, tigers, and the mission clock.";
    if(snap.expedition){
      if(snap.status==='complete')return 'Stage clear. Your results are ready.';
      if(snap.expedition.ferry&&!snap.expedition.ferry.completed&&snap.rescuedIds.length>=rescueRequired())return 'Bring all four following villagers and every soldier to the ferry landing. Tap Board Ferry to cross.';
      const next=snap.checkpoints.find(point=>!snap.checkpointCompletedIds.includes(point.id));
      if(next?.manual)return `Enter the marked circle and tap ${next.label}.`;
      const left=rescueRequired()-securedCivilianCount();
      if(left>0&&snap.shelter){
        const walking=snap.civilians.filter(c=>c.shelterHandoff&&!c.secured).length;
        return walking?`${walking} walking to the medic • ${securedCivilianCount()}/${rescueRequired()} safe.`
          :`Escort ${left} more to the lit doorway at the ${snap.shelter.label} and tap To Medic.`;
      }
      if(left>0)return `Escort ${left} more survivor${left===1?'':'s'} to the ${snap.rescueHouse.label}. Use Take to House inside the marker.`;
      if(next)return `Reach the marked crossing with ${soloSquadMission()?'your soldier':'both soldiers'}.`;
      const threats=snap.tigers.filter(t=>!t.defeated).length;
      if(snap.expedition.boardingMs>0)return `Keep the extraction circle secure while ${snap.expedition.release?'the conservation cargo unloads':'the survivors board'}.${threats?` Clear ${threats} remaining threat${threats===1?'':'s'}.`:''}`;
      if(snap.expedition.convoy&&!snap.expedition.convoy.arrived)return `Convoy ${Math.floor(snap.expedition.convoy.distance/Math.max(1,snap.expedition.convoy.total)*100)}% · ${snap.expedition.convoy.reason}.` ;
      if(threats)return `Clear ${threats} remaining tiger${threats===1?'':'s'}, then reach extraction.`;
      return snap.expedition.release?'Enter the reserve unloading circle together and defend it for 8 seconds.':expedition.isFinal(snap.expedition.id,snap.expedition.stage)?'Enter the extraction circle and hold for 8 seconds.':'Regroup inside the extraction circle.';
    }
    if(snap.mission?.survival){
      const wave = Math.max(1, Number(snap.mission.survivalWave || 1));
      const regroup = Math.max(0, Math.ceil(Number(snap.mission.survivalIntermissionMs || 0) / 1000));
      if(regroup > 0 && snap.mission.survivalExtractAvailable){
        const ready = snap.extractionReadyIds || [];
        return `Wave ${wave} cleared. Extraction is unlocked (${ready.length}/2 ready). Bank the reward together now, or stay outside the circle for Wave ${wave + 1} in ${regroup}s.`;
      }
      if(regroup > 0) return `Wave ${wave} cleared. Regroup at Base Camp—Wave ${wave + 1} begins in ${regroup}s. Extraction unlocks after Wave 3.`;
      return `Wave ${wave}: Clear all four tigers together. ${snap.mission.survivalExtractAvailable ? "Extraction is unlocked whenever the wave ends." : `Clear ${Math.max(0, 3 - Number(snap.mission.survivalWavesCleared || 0))} more wave${Math.max(0, 3 - Number(snap.mission.survivalWavesCleared || 0)) === 1 ? "" : "s"} to unlock extraction.`}`;
    }
    if(snap.mission?.checkpointsBeforeRescue && checkpointRequired() > 0 && (snap.checkpointCompletedIds || []).length < checkpointRequired()){
      const checkpoint = (snap.checkpoints || []).find((row)=>!(snap.checkpointCompletedIds || []).includes(row.id));
      const ready = (snap.players || []).filter((player)=>(player.checkpointIds || []).includes(checkpoint?.id)).length;
      return `Search objective: Both players inspect ${checkpoint?.label || "the next location"} (${ready}/2 ready • ${(snap.checkpointCompletedIds || []).length}/${checkpointRequired()} locations searched).`;
    }
    if(!snap.shelter&&rescueRequired() > 0 && (snap.rescuedIds || []).length < rescueRequired()) return `Objective 1: ${missionMeta().objective || "Escort the civilians"} (${snap.rescuedIds.length}/${rescueRequired()} now following).`;
    if(checkpointRequired() > 0 && (snap.checkpointCompletedIds || []).length < checkpointRequired()&&(!snap.shelter||(snap.rescuedIds||[]).length>=rescueRequired())){
      const checkpoint = (snap.checkpoints || []).find((row)=>!(snap.checkpointCompletedIds || []).includes(row.id));
      const ready = (snap.players || []).filter((player)=>(player.checkpointIds || []).includes(checkpoint?.id)).length;
      return `Moving objective: Both players escort the group to ${checkpoint?.label || "the next route checkpoint"} (${ready}/2 ready • ${(snap.checkpointCompletedIds || []).length}/${checkpointRequired()} checkpoints complete).`;
    }
    if(snap.shelter&&securedCivilianCount()<rescueRequired()){
      const walking=snap.civilians.filter(c=>c.shelterHandoff&&!c.secured).length;
      if(walking)return `${walking} walking to the medic • ${securedCivilianCount()}/${rescueRequired()} safe.`;
      if(followingCiviliansForLocal().length)return 'Escort your civilians to the lit shelter doorway and tap To Medic.';
      if(snap.civilians.some(c=>c.following))return 'Your teammate is escorting civilians to the shelter. Cover the route or pick up another civilian.';
      return `Find civilians and escort them to the ${snap.shelter.label}.`;
    }
    if(rescueRequired() > 0 && securedCivilianCount() < rescueRequired()){
      const mineFollowing = followingCiviliansForLocal().length;
      return mineFollowing
        ? `Rescue House: You have ${mineFollowing} civilian${mineFollowing === 1 ? "" : "s"} following. Enter the Rescue House circle and tap Take to House (${securedCivilianCount()}/${rescueRequired()} safe).`
        : `Rescue House: Your teammate is carrying the remaining civilians. Help clear the route while they take them to safety (${securedCivilianCount()}/${rescueRequired()} safe).`;
    }
    if(captureRequired() > 0 && captureProgress() < captureRequired()){
      const threats = (snap.tigers || []).filter((t)=>!t.defeated && Number(t.hp || 0) > 0);
      const namedTargets = snap.mission?.captureTargetNames || [];
      const requiredIds=snap.mission?.captureTargetIds||[];
      if(!threats.some(t=>!t.lethalWounded&&t.capturable!==false&&t.faction!=='government'&&(!requiredIds.length||requiredIds.includes(t.id))))return 'Required live capture cannot be completed: no eligible target remains. Restart this mission and use Rubber before tranquilizing.';
      const captureSubject = namedTargets.length ? namedTargets.join(" and ") : "a fresh tiger";
      return `Research objective: Select Rubber, weaken ${captureSubject} to 30% health, then tap Capture. Real hits block capture (${captureProgress()}/${captureRequired()} captured • ${threats.length} target${threats.length === 1 ? "" : "s"} active).`;
    }
    const threats = (snap.tigers || (snap.boss ? [snap.boss] : [])).filter((t)=>!t.defeated && Number(t.hp || 0) > 0);
    if(threats.length) return `Objective 2: Clear the ${sharedStoryActive() ? "Story" : "Special Operation"} tiger threat together (${threats.length} tiger${threats.length===1?"":"s"} active).`;
    const ready = snap.extractionReadyIds || [];
    if(storyHelicopterPadId(snap))return `Objective: Both players board at the marked helicopter (${ready.length}/2 ready).`;
    return `Objective: Both players stand inside the green extraction circle (${ready.length}/2 ready).`;
  }

  function dangerText(){
    const mission = state.snapshot?.mission;
    if(!mission?.dangerNote) return "";
    const parts = [`🔥 ${mission.aggressionLabel || "Danger"}: ${mission.dangerNote}`];
    if(Number(mission.aggressionBonus || 0) > 0) parts.push(`Current close-range damage bonus: +${Number(mission.aggressionBonus || 0)}`);
    if(Number(mission.tigerKills || 0) > 0) parts.push(`🩸 ${mission.tigerKills} ${mission.tigerKills === 1 ? "body" : "bodies"} on the map • +${Number(mission.aggressionBonus || 0)} pack damage`);
    if(mission.bloodRageActive) parts.push("BLOOD RAGE ACTIVE");
    return parts.join(" • ");
  }

  function livingWorldMissionText(){
    const consequence = state.snapshot?.mission?.livingWorld;
    if(!consequence?.enabled) return "";
    return `${consequence.brief} These values come from the squad leader's saved Shared Story ${consequence.districtName || "district"}.`;
  }

  function awarenessText(){
    const mine = localSnapshotPlayer();
    const tigers = (state.snapshot?.tigers || []).filter((tiger)=>!tiger.defeated);
    const nearest = tigers.sort((a,b)=>Math.hypot((a.x||0)-(mine?.x||0),(a.y||0)-(mine?.y||0))-Math.hypot((b.x||0)-(mine?.x||0),(b.y||0)-(mine?.y||0)))[0];
    if(!nearest) return "🟢 Tiger awareness: Area clear.";
    const capture=window.TigerPlayerExperience?.captureStatus(nearest,{survival:!!state.snapshot?.mission?.survival,threshold:.30,tranqReady:Number(state.profile?.ammo?.tranq||0)>0});
    return `${nearest.awarenessIcon || "🟢"} Tiger awareness: ${nearest.awarenessLabel || "Calm"}. ${capture?.text||'Gunfire, footsteps, civilians, and blood scent can reveal the squad.'}`;
  }

  function pauseSummary(){
    const pausedBy = state.snapshot?.pausedBy || [];
    if(!pausedBy.length) return "Squad mission paused for gear changes.";
    const labels = pausedBy.map((row)=>`${Number(row.userId) === viewerId() ? "You" : row.name} opened ${row.reason === "elite" ? "Elite Armory" : row.reason === "controls" ? "Arrange Controls" : row.reason === "inventory" ? "Inventory" : "the Shop"}`);
    return `⏸️ ${labels.join(" • ")}. The mission resumes after every open gear or control screen is closed.`;
  }

  function render(){
    const body = $("squadBody");
    if(!body) return;
    if(window.TigerCompactControls)window.TigerCompactControls.mount(body.querySelector?.('.squadControls'),null);
    if(state.equipmentOpen){
      body.dataset.squadMode = "equipment";
      state.lastEquipmentMarkup = equipmentHtml();
      body.innerHTML = state.lastEquipmentMarkup;
    }else if(state.snapshot && ["active","complete","failed"].includes(state.snapshot.status)){
      body.dataset.squadMode = state.snapshot.status;
      body.innerHTML = arenaHtml();
    }else{
      body.dataset.squadMode = state.snapshot ? "waiting" : "landing";
      body.innerHTML = lobbyHtml();
    }
    const debrief=$('squadDebrief');if(debrief&&state.snapshot?.debrief)debrief.__renderedHtml=squadDebriefHtml(state.snapshot);
    window.TigerRescueExpeditionHub?.mountReport($('squadExpeditionReport'),state.snapshot?.expedition?.report);
    bindCommandButtons();
    bindMoveButtons();
    skinSquadControls();
    window.TigerTouchLayout?.applyCoop();
    body.querySelectorAll?.('details').forEach(d=>d.addEventListener('toggle',()=>{
      window.TigerTouchLayout?.refresh();
      if(d.classList.contains('squadHowTo')&&!d.open)focusSquadBattlefield();
    }));
    bindLobbyInput();
    window.TigerEliteArmory?.renderPortraits(document);mountExpeditionPortraits(body);
    window.TigerCommanderCelebration?.mount($('squadResultBanner'),{confirmed:state.snapshot?.status==='complete',runKey:`${state.snapshot?.code}:${state.snapshot?.startedAt}`,animate:state.commanderVictoryRun===`${state.snapshot?.code}:${state.snapshot?.startedAt}`,players:state.snapshot?.players||[]});
    window.TigerPlayerHub?.mountFirstFeedback($('squadLaunchFeedback'),{eligible:sharedStoryActive()&&Number(state.snapshot?.storyMissionLevel)===1&&state.snapshot?.status==='complete'&&localSnapshotPlayer()?.rewardClaimed&&window.TigerMasteryRewards?.progress(state.profile?.missionDebriefs,'coop').clears===1,open:onSaved=>window.openPlayerReport?.('feedback',{onSaved})});
    if(state.snapshot?.status === "active"){
      if($('squadBattlefield')?.classList?.contains?.('compactSquadField')){
        focusSquadBattlefield();
        window.requestAnimationFrame(focusSquadBattlefield);
      }else if(expeditionActive()&&window.matchMedia('(max-width:640px)').matches){
        window.requestAnimationFrame(()=>$('squadArena')?.scrollIntoView?.({block:'start'}));
      }
      ensureFrame();
    }
    else {
      drawArena();
      if(state.snapshot?.status==='complete'){
        if(departureSceneLabel(state.snapshot))playExpeditionDeparture();
        if(!expeditionActive())startSquadTransportMovie();
      }
    }
    syncSquadMusicContext();
  }

  function bindLobbyInput(){
    const input = $("squadJoinCode");
    if(!input) return;
    input.addEventListener("input", ()=>{
      const code = cleanCode(input.value);
      state.joinDraft = code;
      if(input.value !== code) input.value = code;
    });
    input.addEventListener("focus", ()=>{
      state.keys.clear();
      Object.keys(state.move).forEach((key)=>{ state.move[key] = false; });
      state.joystick = { active:false, pointerId:null, x:0, y:0 };
    });
    input.addEventListener("paste", ()=>window.setTimeout(()=>{
      const code = extractCode(input.value);
      if(code){ state.joinDraft = code; input.value = code; }
    },0));
    input.addEventListener("keydown", (event)=>{
      if(event.key !== "Enter") return;
      event.preventDefault();
      dispatchCommand("join", input);
    });
  }

  function bindMoveButtons(){
    const joystick = $("squadJoystick");
    const knob = $("squadJoystickKnob");
    if(!joystick || !knob) return;
    const update = (event)=>{
      const rect = joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + Math.min(rect.height, rect.width) / 2;
      const max = Math.max(28, Math.min(rect.width, rect.height) * .29);
      let dx = Number(event.clientX || 0) - cx;
      let dy = Number(event.clientY || 0) - cy;
      const length = Math.hypot(dx,dy) || 1;
      if(length > max){ dx = dx / length * max; dy = dy / length * max; }
      state.joystick.x = dx / max;
      state.joystick.y = dy / max;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    const release = (event)=>{
      if(state.joystick.pointerId !== null && event?.pointerId !== undefined && event.pointerId !== state.joystick.pointerId) return;
      state.joystick = { active:false, pointerId:null, x:0, y:0 };
      knob.style.transform = "translate(0px,0px)";
    };
    joystick.addEventListener("pointerdown", (event)=>{
      if(state.snapshot?.paused) return;
      event.preventDefault();
      event.stopPropagation();
      state.joystick.active = true;
      state.joystick.pointerId = event.pointerId;
      try{ joystick.setPointerCapture?.(event.pointerId); }catch(error){}
      update(event);
    });
    joystick.addEventListener("pointermove", (event)=>{
      if(!state.joystick.active || event.pointerId !== state.joystick.pointerId) return;
      event.preventDefault();
      update(event);
    });
    joystick.addEventListener("pointerup", release);
    joystick.addEventListener("pointercancel", release);
  }

  function bindCommandButtons(){
    document.querySelectorAll("#liveSquadOverlay [data-squad-command]").forEach((button)=>{
      if(button.dataset.squadControlBound === "1") return;
      button.dataset.squadControlBound = "1";
      const activate = (event)=>{
        if(button.disabled) return;
        const now = Date.now();
        if(now - Number(button.dataset.squadLastActivationAt || 0) < 500){
          event?.preventDefault?.();
          event?.stopPropagation?.();
          event?.stopImmediatePropagation?.();
          return;
        }
        button.dataset.squadLastActivationAt = String(now);
        event?.preventDefault?.();
        event?.stopPropagation?.();
        event?.stopImmediatePropagation?.();
        dispatchCommand(button.dataset.squadCommand, button);
      };
      button.addEventListener("pointerup", activate, { passive:false });
      button.addEventListener("touchend", activate, { passive:false });
      button.addEventListener("click", activate, true);
    });
  }

  async function dispatchCommand(command, source){
    const button = source?.closest?.("button") || null;
    if(button?.disabled) return;
    const actionName = button?.dataset?.squadAction || "";
    const role = button?.dataset?.squadRole || "";
    const commandName = String(command || "");
    const lockKey = commandName === "role" ? `role:${role}` : (commandName === "action" ? `action:${actionName}` : commandName);
    if(state.pending.has(lockKey)) return;
    const commands = {
      "hub-home":()=>selectHubSection("home"),
      "hub-story":()=>selectHubSection("story"),
      "hub-operations":()=>selectHubSection("operations"),
      "select-story":()=>selectMission("shared-story", Number(button?.dataset?.squadStoryLevel || 1)),
      "select-operation":()=>selectMission(button?.dataset?.squadOperation || "live-squad"),
      'waiting-practice':()=>openWaitingPractice(),
      'waiting-ready':()=>waitingReady(),
      'waiting-solo':()=>waitingSolo(),
      "play-solo":()=>playSoloStory(),
      create:()=>create(),
      "quick-match":()=>quickMatch(),
      join:()=>join(),
      role:()=>chooseRole(role),
      vote:()=>voteResponse(button?.dataset?.squadVote||""),
      invite:()=>invite(),
      start:()=>start(),
      restart:()=>restart(),
      replay:()=>replayTogether(),
      'debrief-hq':async()=>{await leave();close();window.openBaseHQ?.({home:true});},
      continue:()=>continueTogether(),
      handoff:()=>handoffLeadership(),
      radio:()=>sendFieldRadio(button?.dataset?.radioKind),
      'tool-select':()=>rescueToolCommand(button?.dataset?.toolId),
      'tool-use':()=>rescueToolCommand(),
      'tool-preview':()=>{rescueToolPreviewUntil=Date.now()+6000;updateRescueTeamwork();},
      'escort-offer':()=>escortCommand('escort-offer'),
      'escort-accept':()=>escortCommand('escort-accept',button?.dataset?.offerId),
      'escort-decline':()=>escortCommand('escort-decline',button?.dataset?.offerId),
      'escort-recover':()=>escortCommand('escort-recover'),
      'radio-locate':()=>{ radioLocateUntil=Date.now()+7000;updateFieldRadio(); },
      'radio-mute':()=>{ radioMuted=!radioMuted;try{localStorage.setItem('ts_field_radio_muted',radioMuted?'1':'0');}catch(e){}updateFieldRadio(); },
      'elite-armory':()=>openSquadArmory(false),
      organizer:()=>openSquadArmory(true),
      'partners':()=>openPartnerHub(),
      'personal-hq':()=>openPersonalHQ(),
      'arrange-controls':async()=>{clearPresentationInput();const active=state.snapshot?.status==='active';if(active)await api('pause',{reason:'controls'});window.TigerTouchLayout?.open({mode:'coop',onClose:()=>{if(active&&state.snapshot?.status==='active')api('resume').catch(error=>setMessage(error.message,true));}});},
      'controls-layout':()=>{window.TigerBattlefieldAwareness?.toggleLayout();window.TigerTouchLayout?.refresh();},
      action:()=>action(actionName),
      'expedition-continue':async()=>{
        try{await api('expedition-continue',{stage:state.snapshot.expedition.stage});setMessage('Next stage prepared. Review your gear and confirm ready again.');}
        catch(error){setMessage(error.message,true);}
      },
      'expedition-mode':async()=>{
        try{await api('expedition-mode',{mode:button.dataset.expMode,stage:state.snapshot.expedition.stage});setMessage(soloSquadMission()?'Solo stage selected. Start when ready.':'Invite a teammate, then both confirm ready.');}
        catch(error){setMessage(error.message,true);}
      },
      'expedition-save-exit':()=>saveExpeditionExit(),
      'expedition-movie':()=>playExpeditionDeparture(true),
      'expedition-skip':()=>{cancelAnimationFrame(state.departureFrame);drawExpeditionDeparture(1);},
      shop:()=>openEquipment("shop"),
      inventory:()=>openEquipment("inventory"),
      'combat-comfort':()=>window.TigerCombatFeel?.openComfort(),
      'smooth-play':()=>window.TigerSmoothPlay?.open(),
      'mission-route':()=>{const snap=state.snapshot,level=Number(state.storyMissionLevel),mine=localSnapshotPlayer(),to=window.TigerFieldOperations?.destination(window.TigerFieldRadio?.guide(snap,viewerId()),snap.fieldLead,mine?.fieldOps,level,snap.world)||window.TigerFieldRadio?.guide(snap,viewerId());window.TigerMissionRoutes?.open({level,current:mine?.routeChoice,preview:to?Object.fromEntries(['direct','shelter'].map(selected=>{const route=window.TigerMissionRoutes.plan({level,world:snap.world,from:state.local||mine,to,waterZones:snap.waterZones,selected});return [selected,{...route,danger:Number(snap.fieldNow)<Number(snap.fieldTowerUntil)?window.TigerFieldOperations?.danger(route,snap.tigers):null}];})):null,choose:async choice=>{state.routeBusy=true;try{await state.syncPromise?.catch(()=>{});await api('route-choice',{choice});}finally{state.routeBusy=false;}}});},
      'field-actions':()=>{const snap=state.snapshot,mine=localSnapshotPlayer();window.TigerFieldOperations?.open({level:Number(state.storyMissionLevel),world:snap.world,player:{...mine,x:state.local?.x??mine.x,y:state.local?.y??mine.y,armorCap:100},state:mine?.fieldOps,lead:snap.fieldLead,now:snap.fieldNow,action:async kind=>{state.routeBusy=true;try{await state.syncPromise?.catch(()=>{});await api('field-use',{kind});}finally{state.routeBusy=false;}}});},
      "gear-back":()=>returnFromEquipment(),
      "gear-tab":()=>{ state.equipmentOpen = button?.dataset?.squadEquipment === "inventory" ? "inventory" : "shop"; render(); },
      "gear-buy":()=>gearCommand("gear-buy", button?.dataset?.squadItem),
      "gear-equip":()=>gearCommand("gear-equip", button?.dataset?.squadItem),
      'mastery-preview':()=>masteryRewardCommand('preview',button?.dataset?.squadItem,button),
      'mastery-equip':()=>masteryRewardCommand('equip',button?.dataset?.squadItem,button),
      "gear-use":()=>gearCommand("gear-use", button?.dataset?.squadItem),
      'rescue-card':()=>openRescueResultCard(),
      claim:()=>claim(),
      "transport-skip":()=>skipSquadTransportMovie(),
      leave:()=>leave(),
      "paste-code":()=>pasteJoinCode(),
      "copy-code":()=>copyCode(),
      "copy-link":()=>copyInviteLink(),
    };
    const run = commands[commandName];
    if(!run) return;
    state.pending.add(lockKey);
    if(button) button.classList.add("busy");
    try{ await run(); }
    finally{
      state.pending.delete(lockKey);
      if(button?.isConnected) button.classList.remove("busy");
      if(state.snapshot?.status === "waiting") updateWaitingLobby();
    }
  }

  function selectHubSection(section="home"){
    if(state.snapshot) return;
    state.hubSection = ["story","operations"].includes(section) ? section : "home";
    if(state.hubSection === "story"){
      state.launchType = "shared-story";
      state.storyMissionLevel = clamp(Math.floor(Number(state.storyMissionLevel || 1)), 1, maxUnlockedStoryLevel());
      state.message = "Choose a Story mission, then choose Solo or Two Players.";
    }else if(state.hubSection === "operations"){
      state.launchType = sharedStoryActive() ? "live-squad" : normalizeLaunchType(state.launchType);
      state.storyMissionLevel = 0;
      state.message = `${selectedOperation().title} is ready. Create a squad or join your teammate.`;
    }else{
      state.message = "Choose Story Campaign or Special Operations.";
    }
    state.error = "";
    updateHeader();
    render();
  }

  function selectMission(launchType, storyLevel=1){
    if(state.snapshot) return;
    state.launchType = normalizeLaunchType(launchType);
    state.hubSection = state.launchType === "shared-story" ? "story" : "operations";
    state.storyMissionLevel = state.launchType === "shared-story" ? clamp(Math.floor(Number(storyLevel || 1)), 1, maxUnlockedStoryLevel()) : 0;
    state.message = state.launchType === "shared-story"
      ? `Story Mission ${state.storyMissionLevel} selected. Choose Solo or Two Players.`
      : `${selectedOperation().title} selected. Create a squad or join with your teammate's code.`;
    state.error = "";
    updateHeader();
    render();
  }

  function waitingStatus(){const s=state.snapshot,m=localSnapshotPlayer();return {code:s?.code,status:s?.status,mission:missionName(),memberCount:s?.memberCount||0,onlineCount:(s?.players||[]).filter(p=>p.online).length,readyCount:s?.readyCount||0,mineReady:!!m?.ready,allReady:!!s?.allReady,readyVersion:s?.readyVersion,targetCount:soloSquadMission()?1:2,canStart:!!s?.allReady||s?.memberCount===1&&(postCampaignActive()||soloSquadMission()),isHost:!!s?.isHost,canSolo:true,soloLabel:s?.expedition?'Leave lobby · Rescue Mode':s?.launchType==='shared-story'?'Leave queue • Solo setup':'Leave queue • Solo menu',notice:s?.allReady?'Both players ready. The leader can start when you choose.':state.readyNotice||((s?.players||[]).some(p=>!p.online)?'Waiting for a player to reconnect.':'Both players review the mission before deploying.')};}
  function readyPanelHtml(){const q=waitingStatus();if(q.status!=='waiting')return '';return `<div role="status"><b>${esc(q.mission)}</b> • ${q.memberCount}/${q.targetCount} players • ${q.onlineCount}/${q.targetCount} online${q.targetCount===2?` • ${q.readyCount}/2 ready`:''}</div><p class="squadReadyNotice" aria-live="polite">${esc(q.notice)}</p><div class="squadRow"><button type="button" class="squadBtn" data-squad-command="waiting-practice">Practice while waiting</button>${q.readyVersion===1&&q.memberCount===2?`<button type="button" class="squadBtn good" data-squad-command="waiting-ready" ${q.onlineCount<2?'disabled':''}>${q.mineReady?'Not ready':'I’m ready'}</button>`:''}<button type="button" class="squadBtn" data-squad-command="waiting-solo">${esc(q.soloLabel)}</button></div><small>Practice uses unlimited training shots and grants no progress. Solo keeps your own Solo supplies and unlocks.${q.readyVersion!==1?' This older squad uses leader-start; create a new squad to enable ready checks.':''}</small>`;}
  async function waitingReady(){const s=state.snapshot;if(s?.status!=='waiting'||state.readyBusy)return;state.readyBusy=true;try{await state.syncPromise?.catch(()=>{});await api('ready',{ready:!localSnapshotPlayer()?.ready,readyRevision:s.readyRevision});}finally{state.readyBusy=false;}}
  async function waitingSolo(){
    const s=state.snapshot;if(s?.status!=='waiting')throw Error('Solo fallback is available from a waiting squad.');
    if(s.expedition)return leave();
    const story=s.launchType==='shared-story';
    if(typeof (story?window.openSoloStoryMissionFromCoop:window.openBaseHQ)!=='function')throw Error('Solo setup is unavailable. Stay in this squad and try again.');
    const level=s.storyMissionLevel;await api('leave');stopPolling();window.TigerWaitingPractice?.close();resetRoomState();close();if(story)window.openSoloStoryMissionFromCoop(level);else window.openBaseHQ({home:true});
  }
  function openWaitingPractice(){if(state.snapshot?.status!=='waiting')return;clearPresentationInput();const p=localSnapshotPlayer(),weapon=(state.gearCatalog||[]).find(w=>w.id===state.profile?.equippedWeaponId);window.TigerWaitingPractice?.open({status:waitingStatus,loadout:{weaponId:weapon?.id,weaponName:weapon?.name||'Equipped Co-op weapon',ammoMode:state.snapshot.mission?.survival?'real':p?.ammoMode,eliteAppearance:window.TigerWildlifeTranq?.presentation(p?.eliteAppearance||{},{ammoMode:p?.ammoMode,survival:!!state.snapshot.mission?.survival})||p?.eliteAppearance,uniformPalette:window.TigerMasteryRewards?.uniformPalette(p?.masteryIdentity?.uniform?.id)},ready:waitingReady,start,solo:waitingSolo,onClose:clearPresentationInput});}

  function playSoloStory(){
    if(state.snapshot) return;
    const level = clamp(Math.floor(Number(state.storyMissionLevel || 1)), 1, maxUnlockedStoryLevel());
    if(typeof window.openSoloStoryMissionFromCoop !== "function"){
      setMessage("Solo Story setup is unavailable right now. Open the World Map and choose this mission there.", true);
      return;
    }
    state.open = false;
    clearPresentationInput();
    stopPolling();
    const overlay = $("liveSquadOverlay");
    overlay?.classList.remove("open");
    overlay?.setAttribute("aria-hidden", "true");
    state.hubSection = "home";
    window.openSoloStoryMissionFromCoop(level);
  }

  function bindOverlay(){
    const overlay = $("liveSquadOverlay");
    if(!overlay || state.overlayBound) return;
    state.overlayBound = true;
    ["pointerdown","pointerup","touchstart","touchend"].forEach((name)=>{
      overlay.addEventListener(name, (event)=>event.stopPropagation(), { passive:name.startsWith("touch") });
    });
    overlay.addEventListener("click", (event)=>{
      const button = event.target?.closest?.("[data-squad-command]");
      if(!button || !overlay.contains(button)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      dispatchCommand(button.dataset.squadCommand, button);
    }, false);
  }

  function setEquipmentPresentation(equipment="", open=false){
    const liveOverlay = $("liveSquadOverlay");
    const gearOverlay = $(equipment === "inventory" ? "invOverlay" : "shopOverlay");
    const returnButton = $(equipment === "inventory" ? "inventoryResumeBtn" : "shopResumeBtn");
    if(returnButton) returnButton.textContent = open ? "Return to Squad" : "Resume";
    try{ document.body?.classList?.toggle?.("liveSquadEquipmentOpen", !!open); }catch(error){}
    if(open){
      liveOverlay?.classList.remove("open");
      liveOverlay?.setAttribute("aria-hidden", "true");
      liveOverlay?.setAttribute("inert", "");
      if(liveOverlay?.style){
        liveOverlay.style.display = "none";
        liveOverlay.style.pointerEvents = "none";
      }
      gearOverlay?.classList?.add?.("liveSquadEquipmentOverlay");
      gearOverlay?.setAttribute?.("data-live-squad-equipment", equipment);
      if(gearOverlay?.style){
        gearOverlay.style.zIndex = "10150";
        gearOverlay.style.pointerEvents = "auto";
        gearOverlay.style.touchAction = "pan-y";
      }
      return;
    }
    gearOverlay?.classList?.remove?.("liveSquadEquipmentOverlay");
    gearOverlay?.removeAttribute?.("data-live-squad-equipment");
    if(gearOverlay?.style){
      gearOverlay.style.zIndex = "";
      gearOverlay.style.pointerEvents = "";
      gearOverlay.style.touchAction = "";
    }
    liveOverlay?.removeAttribute?.("inert");
    if(liveOverlay?.style){
      liveOverlay.style.display = "";
      liveOverlay.style.pointerEvents = "";
    }
    liveOverlay?.classList.add("open");
    liveOverlay?.setAttribute("aria-hidden", "false");
  }

  async function openEquipment(kind="shop"){
    const equipment = kind === "inventory" ? "inventory" : "shop";
    if(state.equipmentOpen) return;
    state.equipmentOpen = equipment;
    state.equipmentResumePending = false;
    window.clearTimeout(state.equipmentResumeTimer);
    try{
      if(state.snapshot?.status === "active"){
        setMessage(`Pausing the squad while you open ${equipment === "inventory" ? "Inventory" : "the Shop"}…`);
        await api("pause", { reason:equipment });
      }
      render();
    }catch(error){
      state.equipmentOpen = "";
      if(state.snapshot?.status === "active"){
        state.equipmentResumePending = true;
        finishEquipmentResume();
      }
      setMessage(error.message, true);
    }
  }

  function chapterShelfHtml(){
    return state.profile?window.TigerChapterMilestones?.hubHtml(state.profile.missionDebriefs,'coop',maxUnlockedStoryLevel(),window.TigerMasteryRewards)||'':'';
  }
  function masteryLockerHtml(){
    if(!state.profile)return '<div class="squadSmall">Connect through Telegram to load your Co-op mastery locker.</div>';
    return window.TigerMasteryRewards?.lockerHtml(state.profile.missionDebriefs,'coop',state.profile.name)||'';
  }
  async function masteryRewardCommand(action,itemId,button){
    const apiRewards=window.TigerMasteryRewards;
    const locker=button?.closest('.masteryLocker');
    if(!apiRewards||!locker)return;
    if(action==='preview'){
      locker.querySelector('[data-mastery-preview]').innerHTML=apiRewards.previewHtml(state.profile?.missionDebriefs,'coop',itemId,state.profile?.name);
      locker.querySelector('[data-mastery-preview]').scrollIntoView({block:'nearest'});
      return;
    }
    try{
      await api('mastery-equip',{itemId});
      locker.innerHTML=masteryLockerHtml();
      const replacement=locker.firstElementChild;
      locker.replaceWith(replacement);
      replacement.querySelector('details').open=true;
      replacement.querySelector('.masteryLockerStatus').textContent='Co-op identity saved. Your teammate sees it on the next squad refresh.';
    }catch(error){locker.querySelector('.masteryLockerStatus').textContent=error.message;}
  }

  function squadSupplyCount(kind){
    const key=kind==='medkit'?'medkits':'armorPlates';
    return Number(state.profile?.supplies?.[key]||0)+Number(localSnapshotPlayer()?.fieldOps?.[kind==='medkit'?'medkits':'armor']||0);
  }

  async function gearCommand(actionName, itemId){
    try{
      const kind=itemId==='field_medkit'?'medkit':itemId==='armor_plate'?'armor':null;
      if(actionName==='gear-use'&&kind&&localSnapshotPlayer()?.fieldOps?.[kind==='medkit'?'medkits':'armor']){
        await api('field-use',{kind});
        setMessage(kind==='medkit'?'Field medkit used.':'Field armor plate used.');
        render();
        return;
      }
      const payload = await api(actionName, { itemId:String(itemId || "") });
      const verb = actionName === "gear-buy" ? "Purchased" : (actionName === "gear-equip" ? "Equipped" : "Used");
      setMessage(`${verb} co-op gear successfully.`);
      render();
    }catch(error){ setMessage(error.message, true); }
  }

  async function finishEquipmentResume(){
    window.clearTimeout(state.equipmentResumeTimer);
    state.equipmentResumeTimer = 0;
    if(!state.equipmentResumePending || !state.code || state.snapshot?.status !== "active"){
      state.equipmentResumePending = false;
      return;
    }
    try{
      await api("resume");
      state.equipmentResumePending = false;
      setMessage(state.snapshot?.paused ? pauseSummary() : "Squad mission resumed. Both players can continue.");
    }catch(error){
      setMessage(`${error.message} Tiger Strike will keep trying to return you safely.`, true);
      state.equipmentResumeTimer = window.setTimeout(finishEquipmentResume, 1500);
    }
  }

  function returnFromEquipment(kind=""){
    const equipment = state.equipmentOpen;
    if(!equipment) return false;
    state.equipmentOpen = "";
    render();
    if(state.snapshot?.status === "active"){
      setMessage("Returning to your squad…");
      state.equipmentResumePending = true;
      finishEquipmentResume();
    }else{
      setMessage("Gear saved. Continue preparing your squad.");
    }
    return true;
  }

  function open(opts={}){
    if(!state.open){
      try{ window.prepareLiveSquadHub?.(); }catch(error){}
    }
    if(hasTelegramAuth() && !state.profile){
      api("profile").then(()=>{ if(state.open && !state.snapshot) render(); }).catch(()=>{});
    }
    const overlay = $("liveSquadOverlay");
    if(!overlay) return;
    const requestedStoryLevel = Math.max(0, Math.floor(Number(opts?.storyMissionLevel || 0)));
    if(!state.snapshot){
      if(requestedStoryLevel >= 1 && requestedStoryLevel <= 100){
        state.storyMissionLevel = requestedStoryLevel;
        state.launchType = "shared-story";
        state.hubSection = "story";
      }else if([...SPECIAL_OPERATIONS, ...POST_CAMPAIGN_OPERATIONS, ...RESCUE_OPERATIONS].some((operation)=>operation.id === opts?.launchType)){
        state.storyMissionLevel = 0;
        state.launchType = normalizeLaunchType(opts.launchType);
        state.postCampaignOperation = opts?.postCampaignOperation || null;
        state.hubSection = "operations";
      }else if(opts?.hubSection){
        state.hubSection = ["story","operations"].includes(opts.hubSection) ? opts.hubSection : "home";
      }else if(state.hubSection === "home"){
        state.storyMissionLevel = maxUnlockedStoryLevel();
      }
    }
    updateHeader();
    bindOverlay();
    state.open = true;
    state.priorPause = !!window.S?.paused;
    if(window.S && !state.priorPause){ window.S.paused = true; window.S.pauseReason = "live-squad"; }
    overlay.classList.add("open");
    overlay.setAttribute("aria-hidden","false");
    render();
    syncSquadMusicContext();
    if(!hasTelegramAuth()) setMessage(sharedStoryActive()
      ? "Open Tiger Strike inside Telegram to create or join this two-player Story mission."
      : "Open Tiger Strike inside Telegram to create or join a live squad.", true);
    if(state.snapshot) startPolling();
  }

  function close(){
    window.TigerPin?.cancel("squad");escapeReceipt=null;shownPin="";helpingPin="";
    window.TigerWaitingPractice?.close();
    state.open = false;
    clearPresentationInput();
    syncSquadMusicContext();
    stopPolling();
    cancelAnimationFrame(state.frame);
    cancelAnimationFrame(state.transportFrame);
    cancelAnimationFrame(state.departureFrame);
    state.frame = 0;
    state.transportFrame = 0;
    state.departureFrame = 0;
    Object.keys(state.move).forEach((key)=>{ state.move[key] = false; });
    state.joystick = { active:false, pointerId:null, x:0, y:0 };
    const overlay = $("liveSquadOverlay");
    overlay?.classList.remove("open");
    overlay?.setAttribute("aria-hidden","true");
    if(!state.snapshot){
      if(expedition.isExpedition(state.launchType))state.launchType='shared-story';
      state.hubSection = "home";
      state.storyMissionLevel = maxUnlockedStoryLevel();
      state.message = "Choose Story Campaign or Special Operations.";
      state.error = "";
      updateHeader();
    }
    try{ window.returnToLiveSquadMenuBackground?.(); }catch(error){}
  }

  async function create(){
    if(!hasTelegramAuth()) return setMessage("Please open the game inside Telegram first.", true);
    if(window.governmentConsequencePending?.()){
      window.openGovernmentConsequence?.();
      return setMessage("Resolve government detention before creating a new squad mission.", true);
    }
    if(state.launchType === "shared-story" && !twoPlayerStoryReady()){
      return setMessage(`Story Mission ${state.storyMissionLevel} is Solo only right now. Two Player is currently ready for Missions 1–${SHARED_STORY_LEVELS.length}.`, true);
    }
    try{
      setMessage("Creating your private squad…");
      const payload = await api("create", {
        storyMissionLevel:state.storyMissionLevel,
        launchType:state.launchType,
        postCampaignOperation:state.postCampaignOperation,
      });
      state.code = payload.snapshot.code;
      setMessage(postCampaignActive() ? "Crisis room created. Start alone now or invite one teammate before or during the operation." : "Squad created. Invite one teammate, choose roles, then start.");
      startPolling();
    }catch(error){ setMessage(error.message, true); }
  }

  async function quickMatch(){
    if(!hasTelegramAuth()) return setMessage("Please open the game inside Telegram first.", true);
    if(window.governmentConsequencePending?.()){
      window.openGovernmentConsequence?.();
      return setMessage("Resolve government detention before searching for a teammate.", true);
    }
    if(state.launchType === "shared-story" && !twoPlayerStoryReady()){
      return setMessage(`Story Mission ${state.storyMissionLevel} is not available for Quick Match yet.`, true);
    }
    try{
      setMessage(`Searching for a player for ${missionName()}…`);
      const payload = await api("quick-match", {
        storyMissionLevel:state.storyMissionLevel,
        launchType:state.launchType,
      });
      state.code = payload.snapshot.code;
      setMessage(payload.snapshot.memberCount >= 2
        ? "Player found! Choose your roles, then the squad leader can start."
        : "Quick Match is searching. Choose your role while you wait, or Leave Squad to cancel.");
      startPolling();
    }catch(error){ setMessage(error.message, true); }
  }

  async function join(codeValue=""){
    if(!hasTelegramAuth()) return setMessage("Please open the game inside Telegram first.", true);
    if(window.governmentConsequencePending?.()){
      window.openGovernmentConsequence?.();
      return setMessage("Resolve government detention before joining a squad mission.", true);
    }
    const code = extractCode(codeValue || state.joinDraft || $("squadJoinCode")?.value);
    if(code.length !== 6) return setMessage("Enter the complete six-character squad code.", true);
    try{
      state.joinDraft = code;
      state.code = code;
      setMessage(`Joining squad ${code}…`);
      await api("join", { code });
      state.joinDraft = "";
      setMessage(expeditionActive()&&state.snapshot?.status==="active"?`Rejoined ${missionName()}. Continue the rescue.`:"Connected. Choose your role and wait for the squad leader.");
      startPolling();
    }catch(error){
      state.code = "";
      setMessage(`${error.message} Check the six characters and try again.`, true);
      const input = $("squadJoinCode");
      if(input){ input.value = state.joinDraft; input.focus({ preventScroll:true }); input.select(); }
    }
  }

  async function chooseRole(role){
    if(!state.snapshot || state.snapshot.status !== "waiting") return;
    const mine = localSnapshotPlayer();
    if(mine) mine.role = role;
    if(state.local) state.local.role = role;
    updateWaitingLobby();
    setMessage(`${roleLabel(role)} selected. Saving…`);
    try{ await api("role", { role }); setMessage(`${roleLabel(role)} selected.`); }
    catch(error){
      setMessage(`${error.message} Your role will be retried when the connection returns.`, true);
      sync().catch(()=>{});
    }
  }

  async function voteResponse(optionId){
    if(!postCampaignActive()||state.snapshot?.status!=="waiting")return;
    const option=(state.snapshot.crisisVote?.options||[]).find((row)=>row.id===optionId);
    if(!option)return setMessage("That emergency response is unavailable.",true);
    setMessage(`Voting for ${option.label}…`);
    try{await api("vote",{optionId});setMessage(`Your vote for ${option.label} is saved on the squad server.`);}
    catch(error){setMessage(error.message,true);}
  }

  async function invite(propagate=false){
    if(!state.code) return;
    const inviteCode = state.code;
    try{
      setMessage("Preparing your Telegram squad invitation…");
      const payload = await api("invite");
      const invitation = payload.invitation || {};
      if(!state.open || state.code !== inviteCode) return;
      state.inviteUrl = String(invitation.playUrl || "");
      state.inviteText = String(invitation.shareText || "");
      if(invitation.preparedMessageId && typeof tgApp?.shareMessage === "function"){
        const sent = await new Promise((resolve)=>{
          let done = false;
          const finish = (value)=>{ if(done) return; done = true; resolve(value === true); };
          try{ tgApp.shareMessage(invitation.preparedMessageId, finish); setTimeout(()=>finish(false),30000); }
          catch(error){ finish(false); }
        });
        if(sent){
          if(!state.open || state.code !== inviteCode) return;
          setMessage("Invitation sent. Waiting for your teammate…");
        }else{
          if(!state.open || state.code !== inviteCode) return;
          openTelegramShare(invitation.playUrl, invitation.shareText);
          setMessage("Choose a Telegram friend and send the invitation.");
        }
      }else{
        openTelegramShare(invitation.playUrl, invitation.shareText);
        setMessage("Telegram share opened. Choose a teammate to invite.");
      }
    }catch(error){ setMessage(error.message, true);if(propagate===true)throw error; }
  }

  function openTelegramShare(playUrl="", shareText=""){
    const text = String(shareText || state.inviteText || `Join my live Tiger Strike squad for ${missionName()}. Code: ${state.code}`);
    const url = `https://t.me/share/url?url=${encodeURIComponent(playUrl || state.inviteUrl || "")}&text=${encodeURIComponent(text)}`;
    if(typeof tgApp?.openTelegramLink === "function") tgApp.openTelegramLink(url);
    else window.open(url,"_blank","noopener");
  }

  async function start(){
    if(Number(state.snapshot?.memberCount || 0) < 2 && !postCampaignActive()&&!soloSquadMission()){
      setMessage("Start Mission needs 2/2 players. Invite one teammate or have them join with the code first.", true);
      return;
    }
    try{ setMessage(Number(state.snapshot?.memberCount || 0) > 1 ? "Deploying both players…" : (expeditionActive()?"Deploying your expedition…":"Deploying solo crisis…")); await api("start"); setMessage(`${missionName()} is live.`); ensureFrame(); }
    catch(error){ setMessage(error.message, true); }
  }

  async function handoffLeadership(){
    if(!state.snapshot?.isHost) return setMessage("Only the squad leader can pass leadership.", true);
    try{
      await api("handoff");
      setMessage("Leadership passed to your teammate. Both soldiers remain in the same squad and mission.");
    }catch(error){ setMessage(error.message, true); }
  }

  async function restart(){
    if(!state.snapshot?.isHost) return setMessage("Only the squad leader can restart the mission.", true);
    try{
      setMessage(`Restarting ${missionName()} with both field lives restored…`);
      await api("restart");
      setMessage(state.snapshot?.status==='waiting'?"Retry prepared. Both players must confirm ready before deployment.":"Mission restarted. Both soldiers are back at Base Camp.");
      ensureFrame();
    }catch(error){ setMessage(error.message, true); }
  }
  async function replayTogether(){
    try{await api('replay');setMessage(state.snapshot?.status==='waiting'?'Replay prepared. Both players must confirm ready.':'Same squad, fresh attempt. Beat your personal best; no repeat mission payout.');ensureFrame();}
    catch(error){setMessage(error.message,true);}
  }

  async function continueTogether(){
    if(!state.snapshot?.isHost) return setMessage("Only the squad leader can continue to the next mission.", true);
    try{
      const nextLevel = Number(state.snapshot?.nextStoryMissionLevel || 0);
      setMessage(`Keeping the squad together and deploying Story Mission ${nextLevel}…`);
      await api("continue");
      setMessage(state.snapshot?.status==='waiting'?`Story Mission ${Number(state.snapshot.storyMissionLevel)} prepared. Same squad; both players confirm ready.`:`Story Mission ${Number(state.snapshot?.storyMissionLevel || nextLevel)} is live. Same squad, same code.`);
      ensureFrame();
    }catch(error){ setMessage(error.message, true); }
  }

  async function action(kind){
    if(kind==="revive"&&remoteSnapshotPlayer()?.tigerPin)return savePartner(remoteSnapshotPlayer().tigerPin.id);
    if(state.actionBusy || state.snapshot?.status !== "active" || state.snapshot?.paused) return;
    state.actionBusy = true;
    try{
      // Send the newest local position before judging action range. This keeps
      // a fast move-then-tap from being rejected using an older server position.
      if(state.local)await sync(true);
      if(!state.snapshot)return;
      if(kind==='trail-gate-open'||kind==='field-crate'){
        if(kind==='trail-gate-open'){
          const gate=nearbySquadGate(state.snapshot,state.local);
          if(!gate)return;
          await api(kind,{gateId:gate.id});
          setMessage('Gate opening. Walk through when it shows OPEN.');
        }else{
          await api('field-use',{kind:'cache'});
          setMessage('Crate opened • 1 field medkit + 1 field armor plate.');
        }
        return;
      }
      if(['expedition-interact','expedition-ferry'].includes(kind)){
        await api(kind);
        setMessage(kind==='expedition-ferry'?'Everyone aboard. Crossing to the far landing…':'Route objective complete.');
        return;
      }
      const extra = {};
      if(kind==='roll')extra.face=Number(state.local?.face)||0;
      let apiAction = kind;
      if(kind === "rescue"){
        const target = nearestUnrescuedCivilian();
        if(!target || distance(state.local,target) > 82) throw new Error("Move next to a blue civilian marker first.");
        extra.civilianId = target.id;
      }else if(kind === "deliver"){
        const following = followingCiviliansForLocal();
        const house = state.snapshot?.rescueHouse;
        if(!following.length) throw new Error("Rescue a civilian first.");
        const shelter=state.snapshot?.shelter;
        if(shelter){
          if(!window.TigerCivilianRescue.nearShelterDoor(shelter,state.local,24))throw new Error('Move to the marked shelter doorway first.');
        }else if(!house||distance(state.local,house)>Number(house.r||105))throw new Error('Move inside the Rescue House circle first.');
      }else if(kind === "revive"){
        const teammate = remoteSnapshotPlayer();
        if(!teammate?.downed) throw new Error("Your teammate does not need a revive.");
        if(distance(state.local,teammate) > 108) throw new Error("Move next to your downed teammate first.");
        extra.targetUserId = teammate.userId;
      }else if(kind === "ammo-mode"){
        const current = localSnapshotPlayer()?.ammoMode === "rubber" ? "rubber" : "real";
        extra.ammoMode = current === "real" ? "rubber" : "real";
      }else if(kind === "attack" || kind === "capture"){
        const target = nearestActiveTiger();
        if(!target) throw new Error("The tiger threat is already cleared.");
        if(distance(state.local,target) > (target.boss ? 178 : 164)) throw new Error(`Move closer to ${target.name || "the tiger"} before attacking.`);
        extra.tigerId = target.id;
        if(state.local)state.local.face=Math.atan2(target.y-state.local.y,target.x-state.local.x);
        if(kind === "capture"){
          if(target.lethalWounded) throw new Error("This tiger cannot be captured because Real ammunition caused a lethal injury.");
          if(Number(target.hp || 0) > Number(target.hpMax || 1) * 0.30) throw new Error("Weaken the tiger to 30% health with Rubber ammunition first.");
        }
      }
      await api(apiAction, extra);
      setMessage(apiAction === "ammo-mode" ? `Ammunition switched to ${extra.ammoMode === "rubber" ? "Rubber (nonlethal)" : "Real (lethal)"}.` : (apiAction === "capture" ? "Tiger captured—one cage and one capture credit recorded." : (kind === "deliver" ? (state.snapshot?.shelter?"Civilians walking inside to the medic.":"Your following civilians are safe inside the Rescue House.") : (kind === "rescue" ? "Civilian is following you. Bring them through the route and use Take to House at the Rescue House." : (kind === "revive" ? "Teammate revived!" : "Hit confirmed.")))));
    }catch(error){ setMessage(error.message, true); }
    finally{ state.actionBusy = false; }
  }

  async function claim(){
    try{
      const payload = await api("claim");
      applyReward(payload.reward);
      if(postCampaignActive()) window.recordPostCampaignCoopClaim?.(payload.reward);
      if(payload.reward?.teamProgress?.pending)setTimeout(()=>setMessage(payload.reward.teamProgress.message,true),200);
      const eventNote=payload.reward?.liveRescueProgress?.pending?" "+payload.reward.liveRescueProgress.message:(payload.reward?.liveRescueProgress?" Event rescue credit saved once.":"");
      const worldUpdate = payload.reward?.livingWorldOutcome?.applied ? ` ${payload.reward.livingWorldOutcome.summary}` : "";
      setMessage((payload.snapshot?.allRewardsClaimed ? (payload.snapshot?.memberCount > 1 ? "Every player reward is saved once." : "Your crisis reward is saved once.") : "Your reward is saved. The squad stays together while your teammate claims theirs.") + worldUpdate+eventNote);
      updateActiveHud();
      if(window.governmentConsequencePending?.()){
        window.setTimeout(()=>{ close(); window.openGovernmentConsequence?.(); },180);
      }
    }catch(error){ setMessage(error.message, true); }
  }

  function applyReward(rewardPayload){
    const data = rewardPayload;
    if(!data?.receipt || !data?.reward) return false;
    const expected=profileScope(state.snapshot?.launchType);
    if(data.profile&&state.snapshot&&(data.profileScope||'')===expected)state.profile=data.profile;
    // Rewards are committed by the authenticated co-op server profile. Never
    // copy them into window.S: that object belongs to Solo/Arcade/Survival.
    return !!data.firstClaim;
  }

  async function maybeApplyReward(){
    if(state.snapshot?.status !== "complete" || state.actionBusy) return;
    const mine = localSnapshotPlayer();
    if(!mine?.rewardClaimed) return;
    // A previously claimed server receipt is intentionally restored through the
    // Claim button if it was not yet applied to this local save.
  }

  function resetRoomState(){
    window.TigerPin?.cancel("squad");escapeReceipt=null;shownPin="";helpingPin="";
    const wasIsolated=!!profileScope(state.snapshot?.launchType||state.launchType);if(wasIsolated)state.profile=null;
    state.lastArenaDrawAt = 0;
    state.lastSnapshotWallAt = 0;
    state.connectionFailed = false;
    reactionPresentation?.reset();
    combatPresentation?.clear();
    window.TigerWaitingPractice?.close();state.readyNotice='';
    state.roomEpoch += 1;
    state.pending.clear();
    state.code = "";
    state.joinDraft = "";
    state.inviteUrl = "";
    state.inviteText = "";
    state.snapshot = null;
    state.local = null;
    state.remoteDraw.clear();
    state.walkVisual.clear();
    state.camera = { x:0, y:0, ready:false, worldKey:"" };
    state.joystick = { active:false, pointerId:null, x:0, y:0 };
    state.equipmentOpen = "";
    state.postCampaignOperation = null;
    state.equipmentResumePending = false;
    window.clearTimeout(state.equipmentResumeTimer);
    state.equipmentResumeTimer = 0;
    clearActiveRoom();
    if(wasIsolated&&hasTelegramAuth())api('profile').then(()=>{if(state.open)render();}).catch(()=>{});
  }

  function returnToCoopMenu(message="Choose a two-player mission, then create or join a private squad."){
    stopPolling();
    cancelAnimationFrame(state.frame);
    state.frame = 0;
    Object.keys(state.move).forEach((key)=>{ state.move[key] = false; });
    state.joystick = { active:false, pointerId:null, x:0, y:0 };
    resetRoomState();
    state.hubSection = "home";
    state.launchType = "shared-story";
    state.storyMissionLevel = maxUnlockedStoryLevel();
    state.message = message;
    state.error = "";
    try{ window.prepareLiveSquadHub?.(); }catch(error){}
    updateHeader();
    if(!state.open) open();
    else render();
  }

  function recoverEndedExpedition(error){
    if(!expeditionActive()||!/(room is closed|room expired|room not found|not a member)/i.test(String(error?.message)))return false;
    const id=state.snapshot.expedition.id||'river-gate';
    stopPolling();resetRoomState();close();
    window.openRescueExpedition?.(id);
    return true;
  }

  async function saveExpeditionExit(){
    if(!expeditionActive())return;
    const id=state.snapshot.expedition.id||'river-gate';
    try{
      if(state.snapshot.status==='complete')await api('claim');
      stopPolling();clearPresentationInput();close();
      window.openRescueExpedition?.(id);
    }catch(error){setMessage(error.message,true);}
  }

  async function leave(){
    const oldCode = state.code;
    if(expeditionActive()){
      const expeditionId=state.snapshot.expedition.id||'river-gate';
      try{await api('leave',{code:oldCode,stage:state.snapshot.expedition.stage});}
      catch(error){if(!recoverEndedExpedition(error))setMessage(error.message,true);return;}
      resetRoomState();
      close();
      window.openRescueExpedition?.(expeditionId);
      return;
    }
    if(oldCode){
      try{ await api("leave", { code:oldCode }); }catch(error){}
    }
    returnToCoopMenu("You left the squad. Choose a mission when you are ready to play again.");
  }

  async function copyTextReliable(text){
    const value = String(text || "");
    if(!value) return false;
    try{
      if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(value);
        return true;
      }
    }catch(error){}
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(field);
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    let copied = false;
    try{ copied = document.execCommand("copy") === true; }catch(error){}
    field.remove();
    return copied;
  }

  function copyFeedback(text){
    try{ if(window.TigerCombatFeel?.settings().vibration)tgApp?.HapticFeedback?.notificationOccurred?.("success"); }catch(error){}
    setMessage(text);
  }

  async function pasteJoinCode(){
    const input = $("squadJoinCode");
    try{
      const clipboardText = await navigator.clipboard?.readText?.();
      const code = extractCode(clipboardText);
      if(code.length !== 6) throw new Error("No complete squad code was found on the clipboard.");
      state.joinDraft = code;
      if(input) input.value = code;
      setMessage(`Code ${displayCode(code)} is ready. Tap Join.`);
    }catch(error){
      setMessage("Press and hold inside the code box, then choose Paste.", true);
      input?.focus({ preventScroll:true });
    }
  }

  async function copyCode(){
    const text = state.code || "";
    const copied = await copyTextReliable(text);
    if(copied) copyFeedback(`Copied! Squad code: ${text}`);
    else{
      setMessage(`Squad code: ${text}. Press and hold the large code above to copy it.`, true);
      try{ tgApp?.showAlert?.(`Squad code: ${text}`); }catch(error){}
    }
  }

  async function copyInviteLink(){
    try{
      if(!state.inviteUrl){
        setMessage("Preparing the invite link…");
        const payload = await api("invite");
        state.inviteUrl = String(payload?.invitation?.playUrl || "");
        state.inviteText = String(payload?.invitation?.shareText || "");
      }
      if(!state.inviteUrl){
        const copiedCode = await copyTextReliable(state.code);
        if(copiedCode) return copyFeedback(`Join link unavailable, so the squad code was copied: ${state.code}`);
        throw new Error("Invite link is unavailable. Tap the large squad code to copy it.");
      }
      const copied = await copyTextReliable(state.inviteUrl);
      if(copied) copyFeedback("Copied! Send the invite link to your teammate.");
      else{
        setMessage(`Invite link ready: ${state.inviteUrl}`, true);
        try{ tgApp?.showAlert?.(state.inviteUrl); }catch(error){}
      }
    }catch(error){ setMessage(error.message, true); }
  }

  function startPolling(){
    if(state.polling) return;
    state.polling = true;
    const run = async ()=>{
      if(!state.polling || !state.open || !state.code) return;
      const cycleStartedAt = Date.now();
      await sync().catch(()=>{});
      const pinActive=state.snapshot?.players?.some(p=>p.tigerPin);
      const desiredInterval = pinActive?225:window.TigerSmoothPlay?.pollInterval(state.snapshot,movementInput().moving) ?? (state.snapshot?.status === "active" ? (movementInput().moving ? 300 : 750) : 1100);
      state.pollTimer = window.setTimeout(run, Math.max(100, desiredInterval - (Date.now() - cycleStartedAt)));
    };
    run();
  }
  function stopPolling(){ state.polling = false; clearTimeout(state.pollTimer); state.pollTimer = 0; }

  async function sync(force=false){
    if(state.routeBusy||state.readyBusy)return;
    if(state.syncBusy){
      if(!force) return;
      await state.syncPromise?.catch(()=>{});
    }
    if(!state.code) return;
    state.syncBusy = true;
    try{
      const motion = movementInput();
      const player = state.local ? { x:state.local.x, y:state.local.y, face:state.local.face, moving:motion.moving, moveX:motion.x, moveY:motion.y } : {};
      if(state.local?.lastTigerImpact)player.impactAt=state.local.lastTigerImpact.at;
      if(escapeReceipt)Object.assign(player,escapeReceipt);
      state.syncPromise = api("sync", { player });
      await state.syncPromise;
      state.lastSyncAt = Date.now();
      state.connectionFailed = false;
      const node = $("squadConnection");
      if(node){ node.textContent = playerConnectionText(); node.classList.toggle("bad", remoteSnapshotPlayer()?.online === false); }
    }catch(error){
      if(recoverEndedExpedition(error))return;
      state.connectionFailed = true;
      const node = $("squadConnection");
      if(node){ node.textContent = "Connection interrupted—reconnecting…"; node.classList.add("bad"); }
      if(force) throw error;
    }finally{ state.syncBusy = false; state.syncPromise = null; }
  }

  function movementInput(){
    if(!state.local || state.local.downed || localSnapshotPlayer()?.tigerPin || state.snapshot?.status !== "active" || state.snapshot?.paused) return { x:0, y:0, moving:false };
    let dx = (state.joystick.active ? state.joystick.x : 0)+(state.controller?.x||0);
    let dy = (state.joystick.active ? state.joystick.y : 0)+(state.controller?.y||0);
    if(state.move.left || state.keys.has("arrowleft") || state.keys.has("a")) dx -= 1;
    if(state.move.right || state.keys.has("arrowright") || state.keys.has("d")) dx += 1;
    if(state.move.up || state.keys.has("arrowup") || state.keys.has("w")) dy -= 1;
    if(state.move.down || state.keys.has("arrowdown") || state.keys.has("s")) dy += 1;
    const len = Math.hypot(dx,dy);
    return len > .05 ? { x:dx/len, y:dy/len, moving:true } : { x:0, y:0, moving:false };
  }

  function nearbySquadGate(snap,position){
    return (snap?.trailGates||[]).find(gate=>!gate.manual&&!gate.record&&distance(position,gate)<=window.TigerStrikeMissionMapTruth.TRAIL_GATE_RANGE);
  }
  function squadGateStep(snap,from,to,at){
    const map=window.TigerStrikeMissionMapTruth;
    to=window.TigerCivilianRescue?.shelterStep(snap?.shelter,from,to)||to;
    for(const gate of snap?.trailGates||[]){
      to=map.trailGateStep(gate,map.trailGateClear(gate.record,at),from,to);
    }
    return to;
  }
  function squadGateClock(snap){
    return Number(snap.serverNow||Date.now())+Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now())));
  }
  function squadFieldInteraction(player,draw,at){
    const snap=state.snapshot,pose=window.TigerStrikeBattlefieldRenderer?.fieldInteractionPose;
    if(!pose)return null;
    for(const gate of snap?.trailGates||[]){
      if(gate.record?.userId!==player.userId)continue;
      const reach=pose(draw,gate,gate.record.at,at,'gate');
      if(reach)return reach;
    }
    return pose(draw,snap.fieldCrate,player.fieldOps?.cacheOpenedAt,at,'cache');
  }
  function updateMovement(dt){
    if(state.snapshot?.expedition?.ferry?.active){clearPresentationInput();return;}
    const input = movementInput();
    if(!input.moving) return;
    const roleSpeed = state.local.role === "tracker" ? 1.08 : (state.local.role === "assault" ? .96 : 1);
    const inWater = coopSwimmingAt(state.local.x,state.local.y);
    const waterMultiplier = inWater ? Math.min(.75,clamp(Number(state.snapshot?.mission?.waterSlowMultiplier || .75),.35,1)) : 1;
    const routeMultiplier = clamp(Number(state.snapshot?.mission?.livingWorld?.support?.routeSpeedMul || 1), 1, 1.12);
    const speed = 185 * roleSpeed * waterMultiplier * routeMultiplier * Math.min(1,Math.hypot((state.joystick.active?state.joystick.x:0)+(state.controller?.x||0),(state.joystick.active?state.joystick.y:0)+(state.controller?.y||0))||1);
    const world = state.snapshot?.world || { width:1000, height:760 };
    const proposed={x:clamp(state.local.x+input.x*speed*dt,24,Number(world.width||1000)-24),
      y:clamp(state.local.y+input.y*speed*dt,24,Number(world.height||760)-24)};
    const landed=squadGateStep(state.snapshot,state.local,proposed,squadGateClock(state.snapshot));
    state.local.x=landed.x;state.local.y=landed.y;
    state.local.face = Math.hypot(state.controller?.aimX||0,state.controller?.aimY||0)>.3?Math.atan2(state.controller.aimY,state.controller.aimX):Math.atan2(input.y,input.x);
  }

  function ensureFrame(){
    if(state.frame) return;
    state.lastFrameAt = performance.now();
    const tick = (at)=>{
      state.frame = 0;
      if(!state.open || !state.snapshot || !["active","complete","failed"].includes(state.snapshot.status)) return;
      const dt = clamp((at - state.lastFrameAt)/1000,0,.05);
      state.lastFrameAt = at;
      if(!document.hidden){
        updateMovement(dt);
        if(at - state.lastActionUiAt > 160){
          state.lastActionUiAt = at; updateActionButtons();
          const connectionNode=$('squadConnection');
          if(connectionNode){
            const warning=window.TigerSmoothPlay?.connection(state.lastSnapshotWallAt,Date.now(),state.connectionFailed)||'';
            const text=warning||playerConnectionText();
            if(connectionNode.textContent!==text)connectionNode.textContent=text;
            connectionNode.classList.toggle('bad',!!warning||remoteSnapshotPlayer()?.online===false);
          }
        }
        const drawInterval=window.TigerSmoothPlay?.policy().cooperativeFrameMs||0;
        if(!state.equipmentOpen && (!drawInterval || at-Number(state.lastArenaDrawAt||0)>=drawInterval-1)){
          const drawGap=at-Number(state.lastArenaDrawAt||0);
          if(state.lastArenaDrawAt && drawGap>0 && drawGap<1000)window.TigerSmoothPlay?.metrics.record('coop.gap',drawGap);
          const drawDt=clamp((at-Number(state.lastArenaDrawAt||at-16.7))/1000,0,.1);
          state.lastArenaDrawAt=at;
          const drawStart=performance.now();drawArena(drawDt);
          window.TigerSmoothPlay?.metrics.record('coop.draw',performance.now()-drawStart);
        }
      }
      state.frame = requestAnimationFrame(tick);
    };
    state.frame = requestAnimationFrame(tick);
  }

  function roundRect(ctx,x,y,w,h,r=8){
    const radius=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+radius,y);ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);ctx.closePath();
  }

  let sceneryClearZones=[];
  function coopSwimmingAt(x,y){return !!window.TigerWaterTerrain?.swimming(state.snapshot?.waterZones||[],x,y);}
  function coopSceneryClearZones(snap){
    const zones=[];
    for(const home of [...(snap.expedition?.scene?.homes||[]),...(snap.expedition?.scene?.shelter?[snap.expedition.scene.shelter]:[])]){
      zones.push({x:home.x+home.w/2,y:home.y+home.h/2,r:150,objective:true});
    }
    for(const p of [snap.rescueHouse,snap.extraction,...(snap.checkpoints||[]),...(snap.mapTruthLandmarks||[])]){
      if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))zones.push({x:p.x,y:p.y,r:Math.max(86,Number(p.r||0)+30),objective:true});
    }
    for(const p of [...(snap.players||[]),...(snap.civilians||[]),...(snap.tigers||[])]){
      if(p&&!p.defeated&&!p.secured&&Number.isFinite(p.x)&&Number.isFinite(p.y))zones.push({x:p.x,y:p.y,r:44});
    }
    return zones;
  }
  function drawStoryTree(ctx,x,y,size=1){
    if(window.TigerStrikeBattlefieldRenderer?.drawMapTree)return window.TigerStrikeBattlefieldRenderer.drawMapTree(ctx,x,y,size,{clearZones:sceneryClearZones});
    ctx.save();
    ctx.fillStyle="rgba(2,6,23,.34)";ctx.beginPath();ctx.ellipse(x+7*size,y+18*size,30*size,10*size,-.08,0,Math.PI*2);ctx.fill();
    const trunk=ctx.createLinearGradient(x-6*size,y,x+8*size,y);trunk.addColorStop(0,"#3f2b20");trunk.addColorStop(.5,"#8b5a32");trunk.addColorStop(1,"#4a2f22");ctx.fillStyle=trunk;roundRect(ctx,x-6*size,y-7*size,12*size,32*size,3*size);ctx.fill();
    for(const [dx,dy,r,c] of [[0,-12,23,"#166534"],[-17,-4,18,"#15803d"],[17,-3,18,"#14532d"],[-7,-27,17,"#22c55e"],[10,-25,15,"#16a34a"]]){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x+dx*size,y+dy*size,r*size,0,Math.PI*2);ctx.fill();}
    ctx.fillStyle="rgba(187,247,208,.25)";ctx.beginPath();ctx.ellipse(x-10*size,y-24*size,10*size,6*size,-.4,0,Math.PI*2);ctx.fill();ctx.restore();
  }

  function drawStoryBuilding(ctx,x,y,w,h,roof="#9a5c38",decorative=false,weathered=false){
    // Authored mission buildings are objectives, not clutter to clear away.
    if(window.TigerStrikeBattlefieldRenderer?.drawMapHouse)return window.TigerStrikeBattlefieldRenderer.drawMapHouse(ctx,x,y,w,h,{roof,weathered,clearZones:decorative?sceneryClearZones:[]});
    ctx.save();ctx.fillStyle="rgba(2,6,23,.34)";roundRect(ctx,x+11,y+13,w,h,9);ctx.fill();
    const wall=ctx.createLinearGradient(x,y,x,y+h);wall.addColorStop(0,"#ead9b8");wall.addColorStop(1,"#ae9875");ctx.fillStyle=wall;roundRect(ctx,x,y,w,h,8);ctx.fill();ctx.strokeStyle="rgba(255,248,220,.44)";ctx.lineWidth=3;ctx.stroke();
    ctx.fillStyle=roof;ctx.beginPath();ctx.moveTo(x-8,y+6);ctx.lineTo(x+w*.5,y-28);ctx.lineTo(x+w+8,y+6);ctx.closePath();ctx.fill();
    ctx.strokeStyle="rgba(255,220,170,.45)";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x-4,y+5);ctx.lineTo(x+w*.5,y-24);ctx.lineTo(x+w+4,y+5);ctx.stroke();
    ctx.fillStyle="#5b4333";ctx.fillRect(x+w*.41,y+h*.46,w*.2,h*.54);ctx.fillStyle="#fbbf24";ctx.beginPath();ctx.arc(x+w*.57,y+h*.73,2.5,0,Math.PI*2);ctx.fill();
    for(const wx of [x+w*.12,x+w*.7]){ctx.fillStyle="#7dd3fc";ctx.fillRect(wx,y+h*.24,w*.18,h*.22);ctx.strokeStyle="#e0f2fe";ctx.lineWidth=3;ctx.strokeRect(wx,y+h*.24,w*.18,h*.22);ctx.beginPath();ctx.moveTo(wx+w*.09,y+h*.24);ctx.lineTo(wx+w*.09,y+h*.46);ctx.stroke();}
    ctx.restore();
  }

  function drawDenCave(ctx,x,y,size=1){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(2,6,23,.35)";ctx.beginPath();ctx.ellipse(6,24,78,22,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#57534e";ctx.beginPath();ctx.moveTo(-82,20);ctx.quadraticCurveTo(-68,-76,0,-88);ctx.quadraticCurveTo(70,-72,88,20);ctx.closePath();ctx.fill();
    ctx.fillStyle="#292524";ctx.beginPath();ctx.ellipse(0,13,43,55,0,Math.PI,Math.PI*2);ctx.lineTo(43,26);ctx.lineTo(-43,26);ctx.closePath();ctx.fill();
    ctx.strokeStyle="#a8a29e";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-75,13);ctx.quadraticCurveTo(-55,-62,0,-73);ctx.quadraticCurveTo(58,-61,77,14);ctx.stroke();
    ctx.fillStyle="#fbbf24";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText("TIGER DEN",0,45);ctx.restore();
  }

  function drawVillageBarricade(ctx,x,y,angle=0){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    ctx.fillStyle="rgba(2,6,23,.28)";roundRect(ctx,-60,13,120,18,7);ctx.fill();
    ctx.fillStyle="#9a6a3a";ctx.strokeStyle="#f5d08a";ctx.lineWidth=3;
    for(const offset of [-38,0,38]){ctx.save();ctx.translate(offset,0);ctx.rotate(offset===0?-.08:.08);roundRect(ctx,-8,-28,16,58,4);ctx.fill();ctx.stroke();ctx.restore();}
    ctx.fillStyle="#b7793f";roundRect(ctx,-62,-12,124,20,5);ctx.fill();ctx.stroke();
    ctx.fillStyle="#facc15";ctx.fillRect(-48,-7,24,5);ctx.fillRect(-10,-7,24,5);ctx.fillRect(28,-7,24,5);
    ctx.restore();
  }

  function drawConvoyTruck(ctx,x,y,angle=0,color="#2f855a",damaged=false){
    window.TigerStrikeBattlefieldRenderer.drawVehicle(ctx,{type:'truck',x,y,angle},{now:Date.now(),color,damaged,scale:1,livery:squadExtractionAppearance()?.extraction});
  }
  function squadExtractionAppearance(){const players=state.snapshot?.players||[];return [...players].sort((a,b)=>(Number(b.userId)===Number(state.snapshot?.hostId))-(Number(a.userId)===Number(state.snapshot?.hostId))||Number(a.userId)-Number(b.userId)).find(p=>p.eliteAppearance?.extraction==='extraction')?.eliteAppearance;}
  function riverForBoat(snap,boat){
    const water=window.TigerWaterTerrain;
    return boat&&(snap.waterZones||[]).find(zone=>(zone.kind==='river'||zone.kind==='pond')&&(water.contains(zone,boat.x,boat.y)||water.onBridge(zone,boat.x,boat.y)));
  }
  function fieldRescueBoat(snap){
    return !snap.expedition&&snap.mission?.extractionType==='boat'&&riverForBoat(snap,snap.extraction)?snap.extraction:null;
  }
  function drawMooredRescueBoat(ctx,snap,boat,scale){
    const renderer=window.TigerStrikeBattlefieldRenderer,river=riverForBoat(snap,boat);
    if(!river)return;
    const pose=renderer.rescueBoatDeparturePose(boat,river,0);
    renderer.drawRescueBoatScene(ctx,pose,{river,now:Number(snap.serverNow||Date.now())+Math.max(0,Math.min(1000,performance.now()-Number(state.snapshotReceivedAt||performance.now()))),
      scale,livery:squadExtractionAppearance()?.extraction,reducedMotion:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches});
  }
  function drawRescueHelicopter(ctx,x,y,size=1,groundY=y){
    window.TigerStrikeBattlefieldRenderer.drawVehicle(ctx,{type:'helicopter',x,y},{now:Date.now(),scale:size,groundY,livery:squadExtractionAppearance()?.extraction});
  }
  function fieldTransportType(snap){
    if(snap.expedition)return snap.expedition.helicopter?'helicopter':'';
    const kind=snap.mission?.extractionType;
    if(kind==='helicopter'||snap.launchType==='storm-extraction')return 'helicopter';
    return kind==='vehicle'||snap.launchType==='convoy-rescue'?'truck':'';
  }
  function departureSceneLabel(snap){
    if(snap.expedition?.release?.complete)return 'Recorded conservation animals unloading into the protected reserve';
    if(snap.expedition?.boat||fieldRescueBoat(snap))return 'Rescue boat carrying the survivors downriver';
    const type=fieldTransportType(snap);
    return type==='helicopter'?'Rescue helicopter boarding and flying the team home':type==='truck'?'Rescue truck boarding and driving away':'';
  }
  function transportCrew(snap){
    return (snap.players||[]).filter(p=>(snap.extractionReadyIds||[]).includes(p.userId)).map(person=>({
      person,soldier:true,uniformPalette:window.TigerMasteryRewards?.uniformPalette(person.masteryIdentity?.uniform?.id)
    }));
  }
  function transportPassengers(snap,includeSquad=false){
    const civilians=(snap.civilians||[]).filter(c=>c.secured).map(person=>({person}));
    return includeSquad?civilians.concat(transportCrew(snap)):civilians;
  }

  function drawHighlandPeak(ctx,x,y,size=1){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(2,6,23,.32)";ctx.beginPath();ctx.ellipse(5,36,92,20,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#475569";ctx.beginPath();ctx.moveTo(-88,34);ctx.lineTo(-26,-42);ctx.lineTo(2,-12);ctx.lineTo(35,-78);ctx.lineTo(92,34);ctx.closePath();ctx.fill();
    ctx.fillStyle="#94a3b8";ctx.beginPath();ctx.moveTo(14,-42);ctx.lineTo(35,-78);ctx.lineTo(55,-40);ctx.lineTo(39,-47);ctx.lineTo(29,-35);ctx.closePath();ctx.fill();
    ctx.strokeStyle="rgba(191,219,254,.42)";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-88,34);ctx.lineTo(-26,-42);ctx.lineTo(2,-12);ctx.lineTo(35,-78);ctx.lineTo(92,34);ctx.stroke();ctx.restore();
  }

  function drawAncientRuin(ctx,x,y,size=1,label="ANCIENT RUINS"){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(2,6,23,.34)";ctx.beginPath();ctx.ellipse(0,35,100,22,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#78716c";ctx.strokeStyle="#d6d3d1";ctx.lineWidth=4;
    for(const px of [-62,-22,22,62]){ctx.fillRect(px-10,-42,20,74);ctx.strokeRect(px-10,-42,20,74);ctx.fillStyle="#a8a29e";ctx.fillRect(px-16,-50,32,12);ctx.strokeRect(px-16,-50,32,12);ctx.fillStyle="#78716c";}
    ctx.fillStyle="#57534e";ctx.beginPath();ctx.moveTo(-86,-53);ctx.lineTo(0,-88);ctx.lineTo(86,-53);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#14532d";ctx.beginPath();ctx.moveTo(-76,-42);ctx.quadraticCurveTo(-55,-74,-31,-52);ctx.lineTo(-40,-34);ctx.closePath();ctx.fill();
    ctx.fillStyle="rgba(15,23,42,.92)";roundRect(ctx,-76,39,152,30,9);ctx.fill();ctx.fillStyle="#ecfccb";ctx.font="950 11px system-ui";ctx.textAlign="center";ctx.fillText(label,0,59);ctx.restore();
  }

  function drawStormShelter(ctx,x,y,size,storm){
    window.TigerStrikeBattlefieldRenderer?.drawMapHouse(ctx,x-58*size,y-24*size,116*size,58*size,
      {roof:"#334155",roofRise:38*size,lit:true,storm});
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.strokeStyle="#cbd5e1";ctx.lineWidth=4;
    ctx.beginPath();ctx.moveTo(48,-23);ctx.lineTo(48,-91);ctx.stroke();
    const flag=35*(storm?.wind||-.47);
    ctx.fillStyle="#facc15";ctx.beginPath();ctx.moveTo(47,-88);ctx.lineTo(47+flag,-82);ctx.lineTo(47,-73);ctx.closePath();ctx.fill();
    ctx.restore();
  }

  function drawLastStandFort(ctx,x,y,size=1){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(2,6,23,.42)";ctx.beginPath();ctx.ellipse(0,30,104,24,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#4b2f25";ctx.strokeStyle="#f59e0b";ctx.lineWidth=4;roundRect(ctx,-82,-22,164,52,8);ctx.fill();ctx.stroke();
    ctx.fillStyle="#1f2937";for(const sx of [-62,-22,18,58]){roundRect(ctx,sx,-34,28,32,7);ctx.fill();ctx.stroke();}
    ctx.fillStyle="#f97316";ctx.beginPath();ctx.arc(0,-52,16,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fde68a";ctx.beginPath();ctx.arc(0,-57,8,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#ffedd5";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText("LAST STAND",0,17);ctx.restore();
  }

  function drawTallGrassPatch(ctx,x,y,size=1){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);ctx.lineCap="round";
    for(let i=0;i<13;i++){const dx=-48+i*8;ctx.strokeStyle=i%3===0?"#d9f99d":"#65a30d";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(dx,28);ctx.quadraticCurveTo(dx+(i%2?10:-8),-8-(i%4)*7,dx+(i%3?4:-3),-34-(i%3)*5);ctx.stroke();}
    ctx.fillStyle="rgba(20,83,45,.24)";ctx.beginPath();ctx.ellipse(0,31,62,15,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }

  function drawResearchBeacon(ctx,x,y,size=1){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(8,47,73,.86)";ctx.strokeStyle="#67e8f9";ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,54,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle="#22d3ee";ctx.lineWidth=5;ctx.setLineDash([10,8]);ctx.beginPath();ctx.arc(0,0,78,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle="#e0f2fe";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText("RESEARCH CAPTURE",0,5);ctx.restore();
  }

  function drawFieldClinic(ctx,x,y,size=1){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(2,6,23,.32)";ctx.beginPath();ctx.ellipse(0,34,76,17,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#f8fafc";ctx.strokeStyle="#93c5fd";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-70,28);ctx.lineTo(0,-55);ctx.lineTo(70,28);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#ef4444";ctx.fillRect(-10,-30,20,50);ctx.fillRect(-26,-14,52,20);ctx.fillStyle="#0f172a";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText("FIELD CLINIC",0,47);ctx.restore();
  }

  function drawBloodTrailMarker(ctx,x,y,size=1,label="DANGER"){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.fillStyle="rgba(127,29,29,.28)";ctx.strokeStyle="rgba(251,113,133,.82)";ctx.lineWidth=5;ctx.beginPath();ctx.ellipse(0,0,70,34,-.18,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle="rgba(69,10,10,.90)";roundRect(ctx,-66,-58,132,34,10);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#ffe4e6";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(label,0,-36);ctx.restore();
  }

  function activeSharedStoryBattlefield(snap){
    return snap?.launchType==="shared-story"&&snap.status==="active"&&!snap.expedition;
  }
  function squadFootingSite(snap,width,height){
    if(snap.status!=='active')return null;
    const mountain=snap.expedition?.scene?.kind==='mountain'?snap.expedition.scene:null;
    const keepouts=[snap.extraction,snap.rescueHouse,snap.expedition?.helicopter,...(snap.checkpoints||[])]
      .filter(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y)).map(({x,y,r})=>({x,y,r}));
    return {width,height,grid:mountain?'trail':'operation',ridge:!!mountain||['alpha-hunt','endless-survival'].includes(snap.launchType),
      route:mountain?.path,peaks:mountain?.peaks,keepouts};
  }
  function drawStoryCivilian(ctx,civ,rescued,arrivalHint,escort,uiScale=1,reduced=false,landingLabels=null){
    const renderNow=Number(state.snapshot?.serverNow||Date.now())+Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now())));
    const arrival=arrivalHint===undefined?window.TigerCivilianRescue?.arrivalFrame(civ.rescueArrival,renderNow):arrivalHint;
    const original=civ;
    if(civ.secured){
      if(!arrival || arrival.done)return;
      if(arrival.shelter){
        window.TigerStrikeBattlefieldRenderer?.drawShelterArrival(ctx,civ,arrival);
        return;
      }
      civ={...civ,x:arrival.x,y:arrival.y,secured:false};
    }
    if(!arrival && civ.following){
      if(!state.civilianDraw)state.civilianDraw=new Map();
      const key=`${state.snapshot?.code}:${state.snapshot?.startedAt}:${civ.id}`;
      const prior=state.civilianDraw.get(key)||{x:civ.x,y:civ.y};
      const at=performance.now(),elapsed=clamp(at-Number(prior.frameAt??at-16.67),0,100),blend=1-Math.pow(1-.18,elapsed/16.67);
      const next=window.TigerStrikeSquadMotion?.correct(prior,civ,elapsed/1000,185,12);
      prior.x=next?.x??prior.x+(civ.x-prior.x)*blend;prior.y=next?.y??prior.y+(civ.y-prior.y)*blend;prior.frameAt=at;
      state.civilianDraw.set(key,prior);civ={...civ,x:prior.x,y:prior.y};
    }
    const colors={field:["#f59e0b","#334155"],medic:["#f8fafc","#ef4444"],scout:["#60a5fa","#374151"],driver:["#f97316","#1f2937"],soldier:["#4d7c0f","#1f2937"]};
    const [shirt,pants]=colors[civ.look]||colors.field;
    const key=`civ:${state.snapshot?.code}:${state.snapshot?.startedAt}:${civ.id}`;
    const prior=state.walkVisual.get(key)||{x:Number(civ.x),y:Number(civ.y),phase:0,face:Number(civ.face)||0};
    const dx=Number(civ.x)-prior.x,dy=Number(civ.y)-prior.y,moved=Math.hypot(dx,dy),walking=moved>.12&&!civ.secured;
    if(walking){prior.phase+=Math.min(1,moved*.26);prior.face=Math.atan2(dy,dx);}
    prior.x=Number(civ.x);prior.y=Number(civ.y);state.walkVisual.set(key,prior);
    const stride=walking?Math.sin(prior.phase)*6:0,bob=walking?Math.abs(Math.sin(prior.phase))*1.6:0;
    ctx.save();ctx.translate(civ.x,civ.y-bob);ctx.globalAlpha=civ.secured?.42:1;
    if(window.TigerStrikeBattlefieldRenderer?.drawCivilian){
      ctx.restore();
      const owner=(state.snapshot?.players||[]).find(p=>p.userId===civ.followingUserId);
      const leader=owner?.userId===viewerId()?state.local||owner:owner;
      const assist=leader&&window.TigerCivilianRescue?.assistPose?.(civ,leader,renderNow);
      const face=assist?.reach>.08?Math.atan2(-assist.dy,-assist.dx):
        !walking&&leader&&state.snapshot?.status==='active'&&distance(civ,leader)>5?
        Math.atan2(leader.y-civ.y,leader.x-civ.x):prior.face;
      const expression=arrival?{relief:Math.max(0,Math.min(1,((arrival.progress||0)-.72)/.28))}:
        window.TigerCivilianRescue?.reactionPose?.(original,state.snapshot?.tigers,state.snapshot?.players,renderNow,{reduced});
      const drawn=window.TigerStrikeBattlefieldRenderer.drawCivilian(ctx,civ,{walking,phase:prior.phase,rescued,face,now:renderNow,
        alpha:arrival?.alpha??1,swimming:coopSwimmingAt(civ.x,civ.y),assist,escort,expression});
      const needsCare=civ.injured||civ.aiState==='injured';
      const cue=expression?.alert?"Tiger nearby!":expression?.request?(needsCare?"Injured • Help!":"Help here!"):"";
      const status=arrival?'Entering safety':cue||(window.TigerFieldRadio?.civilianStatus(civ,viewerId())||'RESCUE');
      const scale=cue?uiScale:1;
      const label=arrival||(cue&&scale>1.45)?status:`${status} • ${civ.name}`;
      const labelX=drawn.x-(expression?.alert?expression.lookX*16*scale:0);
      const labelWidth=Math.min(172,label.length*6.4)*scale;
      const labelHeight=12*scale;
      if(landingLabels){
        const box={x:labelX,y:drawn.labelY,w:labelWidth,h:labelHeight};
        if(landingLabels.some(other=>Math.abs(other.x-box.x)<(other.w+box.w)*.5&&
          Math.abs(other.y-box.y)<Math.max(other.h,box.h)))return;
        landingLabels.push(box);
      }
      ctx.save();ctx.font=`900 ${(cue?10.5:12)*scale}px system-ui`;ctx.textAlign="center";
      ctx.lineJoin="round";ctx.lineWidth=3*scale;ctx.strokeStyle="#10202c";
      ctx.fillStyle=expression?.alert?"#ffe4e6":rescued||arrival?"#bbf7d0":"#e0f2fe";
      window.TigerStrikeBattlefieldRenderer.reserveCanopyLabel?.(ctx,labelX,drawn.labelY,labelWidth,labelHeight);
      ctx.strokeText(label,labelX,drawn.labelY,172*scale);
      ctx.fillText(label,labelX,drawn.labelY,172*scale);ctx.restore();
      return;
    }
    ctx.fillStyle="rgba(2,6,23,.32)";ctx.beginPath();ctx.ellipse(3,18,17,7,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle=pants;ctx.lineWidth=6;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(-4,9);ctx.lineTo(-8-stride*.5,24);ctx.moveTo(4,9);ctx.lineTo(9+stride*.5,24);ctx.stroke();ctx.fillStyle="#111827";ctx.beginPath();ctx.ellipse(-8-stride*.5,25,5,2.5,0,0,Math.PI*2);ctx.ellipse(9+stride*.5,25,5,2.5,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle=shirt;ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(0,11);ctx.moveTo(-2,0);ctx.lineTo(-13,9);ctx.moveTo(2,0);ctx.lineTo(13,8);ctx.stroke();
    ctx.fillStyle="#d7a47f";ctx.beginPath();ctx.arc(0,-14,8,0,Math.PI*2);ctx.fill();ctx.fillStyle="#3f2d22";ctx.beginPath();ctx.arc(0,-17,8,Math.PI,Math.PI*2);ctx.fill();
    ctx.fillStyle="#111827";ctx.beginPath();ctx.arc(-2.7,-14.5,1,0,Math.PI*2);ctx.arc(2.7,-14.5,1,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#7c2d12";ctx.lineWidth=1;ctx.beginPath();ctx.arc(0,-11.5,2.5,.12*Math.PI,.88*Math.PI);ctx.stroke();
    ctx.globalAlpha=1;ctx.font="900 12px system-ui";ctx.textAlign="center";ctx.fillStyle=rescued?"#bbf7d0":"#e0f2fe";ctx.fillText(`${window.TigerFieldRadio?.civilianStatus(civ,viewerId())||'RESCUE'} • ${civ.name}`,0,-32);ctx.restore();
  }

  function drawStoryTiger(ctx,tiger,now,soldiers=[]){
    // drawArena already advances server time between packets. Advancing twice
    // made the visible wind-up/landing run ahead of the authoritative warning.
    now=Number.isFinite(now)?now:Number(state.snapshot?.serverNow||Date.now())+Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now())));
    if(tiger?.faction === "government"){
      if(tiger.defeated) return;
      const pct=clamp(Number(tiger.hp||0)/Math.max(1,Number(tiger.hpMax||1)),0,1);
      if(window.TigerStrikeBattlefieldRenderer?.drawSoldier){
        const key=`gov:${state.snapshot?.code}:${state.snapshot?.startedAt}:${tiger.id}`;
        const previous=state.walkVisual.get(key)||{x:tiger.x,y:tiger.y,phase:0,face:Number(tiger.face)||0};
        const dx=tiger.x-previous.x,dy=tiger.y-previous.y,moved=Math.hypot(dx,dy),walking=moved>.14;
        if(walking){previous.face=Math.atan2(dy,dx);previous.phase+=Math.min(1.1,moved*.24);}
        previous.x=tiger.x;previous.y=tiger.y;state.walkVisual.set(key,previous);
        const drawn=window.TigerStrikeBattlefieldRenderer.drawSoldier(ctx,{...tiger,face:previous.face,role:'government'},{walking,phase:previous.phase,showMarker:false,swimming:typeof coopSwimmingAt==='function'&&coopSwimmingAt(tiger.x,tiger.y),now});
        ctx.fillStyle='rgba(2,6,23,.86)';roundRect(ctx,tiger.x-26,drawn.barY,52,7,3);ctx.fill();ctx.fillStyle='#ef4444';ctx.fillRect(tiger.x-25,drawn.barY+1,50*pct,5);
        ctx.fillStyle='#fee2e2';ctx.font='900 11px system-ui';ctx.textAlign='center';ctx.fillText('GOV RESPONSE',tiger.x,drawn.labelY);return;
      }
      ctx.save();ctx.translate(tiger.x,tiger.y);ctx.fillStyle="rgba(2,6,23,.35)";ctx.beginPath();ctx.ellipse(2,22,22,8,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#334155";ctx.lineWidth=9;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(0,15);ctx.moveTo(-2,1);ctx.lineTo(-15,9);ctx.moveTo(2,1);ctx.lineTo(15,7);ctx.stroke();ctx.strokeStyle="#111827";ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(-4,14);ctx.lineTo(-8,28);ctx.moveTo(4,14);ctx.lineTo(9,28);ctx.stroke();ctx.fillStyle="#d7a47f";ctx.beginPath();ctx.arc(0,-17,9,0,Math.PI*2);ctx.fill();ctx.fillStyle="#475569";ctx.beginPath();ctx.arc(0,-20,10,Math.PI,Math.PI*2);ctx.fill();ctx.strokeStyle="#94a3b8";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(10,3);ctx.lineTo(28,-2);ctx.stroke();ctx.fillStyle="rgba(2,6,23,.86)";roundRect(ctx,-48,-54,96,10,5);ctx.fill();ctx.fillStyle="#ef4444";roundRect(ctx,-46,-52,92*pct,6,3);ctx.fill();ctx.fillStyle="#fee2e2";ctx.font="900 11px system-ui";ctx.textAlign="center";ctx.fillText("GOV RESPONSE",0,-61);ctx.restore();return;
    }
    if(tiger.defeated) return;const alpha=!!tiger.boss;const tigerId=String(tiger.id||"");const ghost=tigerId==="ghoststripe_alpha"||tigerId==="s83_shadeclaw"||tigerId==="s90_phantom_tiger";const blood=tigerId==="s20_blood_tiger"||tigerId==="s70_legendary_blood_tiger";const ancient=tigerId==="s100_ancient_tiger";const coat=blood?"#b91c1c":(ghost?"#dbeafe":(ancient?"#facc15":"#f59e0b"));const ear=blood?"#fb7185":(ghost?"#e2e8f0":(ancient?"#fef08a":"#fbbf24"));const leg=blood?"#7f1d1d":(ghost?"#94a3b8":(ancient?"#a16207":"#d97706"));const s=alpha?1.28:(tiger.type==="Armored"?1.08:.94);const nearest=(state.snapshot?.players||[]).slice().sort((a,b)=>distance(a,tiger)-distance(b,tiger))[0];const facing=nearest?(Number(nearest.x)>=Number(tiger.x)?1:-1):1;
    if(window.TigerStrikeBattlefieldRenderer?.drawTiger){
      const key=`tiger:${tiger.id}`;
      const combatOpponent=(state.snapshot?.players||[]).find(p=>String(p.pendingTigerAttack?.tigerId)===String(tiger.id))||(state.snapshot?.players||[]).find(p=>(p.combatEvents||[]).some(e=>String(e.targetId)===String(tiger.id)&&now-Number(e.at)>=0&&now-Number(e.at)<8000));
      const combatFacing=combatOpponent?(Number(combatOpponent.x)>=Number(tiger.x)?1:-1):null;
      const prior=state.walkVisual.get(key)||{x:Number(tiger.x),y:Number(tiger.y),phase:0,facing};
      const visualRun=`${state.snapshot?.code}:${state.snapshot?.startedAt}`;
      if(prior.run!==visualRun){prior.attack=null;prior.gait=null;prior.turn=null;prior.run=visualRun;prior.x=Number(tiger.x);prior.y=Number(tiger.y);prior.phase=0;}
      const frameAt=performance.now(),frameMs=clamp(frameAt-Number(prior.frameAt??frameAt-16.67),1,100);
      const snapDistance=Math.hypot(Number(tiger.x)-prior.x,Number(tiger.y)-prior.y);
      const mix=snapDistance>220?1:1-Math.exp(-frameMs/55);
      const correction=snapDistance<=220?window.TigerStrikeSquadMotion?.correct(prior,tiger,frameMs/1000,300,1000/55):null;
      const drawX=correction?.x??prior.x+(Number(tiger.x)-prior.x)*mix,drawY=correction?.y??prior.y+(Number(tiger.y)-prior.y)*mix;
      const dx=drawX-prior.x,moved=Math.hypot(dx,drawY-prior.y);
      const walking=moved>.14&&!tiger.captured;
      if(walking){prior.phase+=Math.min(1.15,moved*.2);if(Math.abs(dx)>.05)prior.facing=dx<0?-1:1;}
      const visualFacing=combatFacing??(tiger.attackWarnings?.length?facing:(walking?prior.facing:facing));
      prior.gait=window.TigerSoldierMotion?.sample(prior.gait,{x:drawX,y:drawY,face:visualFacing<0?Math.PI:0,strideDistance:110},frameAt);
      if(prior.gait)prior.phase=prior.gait.phase;
      const heading=tiger.turnHint?.heading??(walking?Math.atan2(drawY-prior.y,dx):prior.turn?.bodyAngle);
      // Sample the room clock and original target, never the viewing teammate's position.
      const rush=window.TigerEncounters?.rushFrame?.(tiger.rush,tiger,now);
      const cue=tiger.contact||(tiger.attackWarnings||[]).find(w=>w.resolveAt>now);
      const victim=cue&&soldiers.find(f=>String(f.p.userId)===String(cue.targetUserId));
      const contact=!rush&&victim&&window.TigerEncounters?.contactFrame?.(cue,{...tiger,x:drawX,y:drawY},
        {...victim.p,x:victim.draw.x,y:victim.draw.y},now,s);
      const swimming=coopSwimmingAt(drawX,drawY);
      const rushSwimming=contact?coopSwimmingAt(contact.x,contact.y):rush?coopSwimmingAt(rush.x,rush.y):swimming;
      prior.turn=window.TigerStrikeBattlefieldRenderer.sampleTigerTurn?.(snapDistance>220?null:prior.turn,{
        x:drawX,y:drawY,facing:visualFacing,heading,lookHeading:tiger.turnHint?.lookHeading,
        enabled:(walking||!!tiger.turnHint)&&!combatOpponent&&!swimming&&!tiger.captured&&!tiger.attackWarnings?.length&&
          !(prior.attack&&now<Number(prior.attack.resolveAt)+420)
      },frameAt);
      prior.x=drawX;prior.y=drawY;prior.frameAt=frameAt;state.walkVisual.set(key,prior);
      // Smooth only this local drawing copy; server hitboxes and warnings stay authoritative.
      tiger={...tiger,x:contact?.x??rush?.x??drawX,y:contact?.y??rush?.y??drawY};
      if(blood){ctx.save();ctx.fillStyle=tiger.hp<=tiger.hpMax*.35?"rgba(239,68,68,.28)":"rgba(127,29,29,.18)";ctx.shadowColor="#ef4444";ctx.shadowBlur=tiger.hp<=tiger.hpMax*.35?38:20;ctx.beginPath();ctx.arc(tiger.x,tiger.y,58,0,Math.PI*2);ctx.fill();ctx.restore();}
      // Keep only a short visual landing from a real attack; no client-side AI/damage.
      const warning=(tiger.attackWarnings||[]).find(a=>now<Number(a.resolveAt));
      if(rush||contact?.at)prior.attack=null;
      else if(warning)prior.attack={...warning};
      if(prior.attack&&(now>Number(prior.attack.resolveAt)+420||Number(tiger.lastRubberHitAt||0)>Number(prior.attack.startedAt||0)))prior.attack=null;
      if(prior.attack)window.TigerCombatReactions?.drawStrike(ctx,{...prior.attack,tigerX:tiger.x,tigerY:tiger.y},now,window.TigerCombatFeel?.settings(),false);
      const drawn=window.TigerStrikeBattlefieldRenderer.drawTiger(ctx,tiger,{contact,rush,facing:visualFacing,blend:prior.gait?.blend,moveX:prior.gait?.moveX,moveY:prior.gait?.moveY,walking:(prior.gait?prior.gait.blend>.04&&!tiger.captured:walking)&&!tiger.attackWarnings?.length,running:moved*1000/frameMs>125,phase:prior.phase,scale:s,now,attack:prior.attack,swimming:rushSwimming,turn:prior.turn,heading,
        aimHeading:combatOpponent?Math.atan2(combatOpponent.y-drawY,combatOpponent.x-drawX):null,reaction:typeof reactionPresentation==='object'?reactionPresentation?.pose('tiger',String(tiger.id),Date.now(),window.TigerCombatFeel?.settings())||0:0});
      if(drawn&&contact?.touch>0&&(!victim.contact||contact.at>victim.contact.at))victim.contact=contact;
      const encounter=window.TigerEncounters?.posture(tiger,now);
      if(encounter&&!encounter.warning){ctx.fillStyle='#fef3c7';ctx.font='900 11px system-ui';ctx.textAlign='center';ctx.fillText(encounter.label,tiger.x,drawn.labelY-16);}
      const pct=clamp(Number(tiger.hp||0)/Math.max(1,Number(tiger.hpMax||1)),0,1),barW=alpha?105:72;ctx.fillStyle="rgba(2,6,23,.8)";roundRect(ctx,tiger.x-barW/2,drawn.barY,barW,11,5);ctx.fill();ctx.fillStyle=blood?"#ef4444":(alpha?"#fb7185":"#f59e0b");roundRect(ctx,tiger.x-barW/2+2,drawn.barY+2,(barW-4)*pct,7,4);ctx.fill();ctx.fillStyle="#fff7ed";ctx.font=`900 ${alpha?14:11}px system-ui`;ctx.textAlign="center";ctx.fillText(`${tiger.awarenessIcon||"🟢"} ${alpha?String(tiger.name||"ALPHA").toUpperCase():String(tiger.type||"TIGER").toUpperCase()} • ${String(tiger.awarenessLabel||"Calm").toUpperCase()}`,tiger.x,drawn.labelY);
      return;
    }
    if(blood){ctx.save();ctx.fillStyle=tiger.hp<=tiger.hpMax*.35?"rgba(239,68,68,.28)":"rgba(127,29,29,.18)";ctx.shadowColor="#ef4444";ctx.shadowBlur=tiger.hp<=tiger.hpMax*.35?38:20;ctx.beginPath();ctx.arc(tiger.x,tiger.y,58,0,Math.PI*2);ctx.fill();ctx.restore();}
    const gait=Math.sin(Number(now||0)/145+String(tiger.id||"").length)*5;const tigerBob=Math.abs(Math.sin(Number(now||0)/145+String(tiger.id||"").length))*1.5;ctx.save();ctx.translate(tiger.x,tiger.y-tigerBob);ctx.scale(facing*s,s);
    ctx.strokeStyle=coat;ctx.lineWidth=9;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(-29,2);ctx.quadraticCurveTo(-54,-15,-64,4);ctx.stroke();
    ctx.strokeStyle="#111827";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-47,-6);ctx.lineTo(-51,2);ctx.stroke();
    ctx.fillStyle=coat;ctx.beginPath();ctx.ellipse(0,0,35,20,0,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(30,-7,16,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=ear;ctx.beginPath();ctx.moveTo(22,-17);ctx.lineTo(23,-29);ctx.lineTo(31,-20);ctx.closePath();ctx.fill();ctx.beginPath();ctx.moveTo(34,-19);ctx.lineTo(40,-28);ctx.lineTo(43,-15);ctx.closePath();ctx.fill();
    ctx.strokeStyle="#111827";ctx.lineWidth=4;for(const x of [-20,-7,7,18]){ctx.beginPath();ctx.moveTo(x,-15);ctx.lineTo(x+8,13);ctx.stroke();}
    ctx.strokeStyle=leg;ctx.lineWidth=7;for(const [index,x] of [[0,-18],[1,-5],[2,9],[3,21]]){const swing=(index%2?gait:-gait);ctx.beginPath();ctx.moveTo(x,12);ctx.lineTo(x+swing*.55,28-Math.abs(swing)*.12);ctx.stroke();ctx.fillStyle="#111827";ctx.beginPath();ctx.ellipse(x+swing*.55,29,5,2,0,0,Math.PI*2);ctx.fill();}
    ctx.fillStyle="#fef3c7";ctx.beginPath();ctx.ellipse(42,-3,10,7,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#111827";ctx.beginPath();ctx.arc(37,-9,2.8,0,Math.PI*2);ctx.arc(47,-4,2.4,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(38,-10,1,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#111827";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(48,-1);ctx.lineTo(56,-5);ctx.moveTo(48,1);ctx.lineTo(57,3);ctx.stroke();ctx.restore();
    const pct=clamp(Number(tiger.hp||0)/Math.max(1,Number(tiger.hpMax||1)),0,1);const barW=alpha?105:72;ctx.fillStyle="rgba(2,6,23,.8)";roundRect(ctx,tiger.x-barW/2,tiger.y-(alpha?65:50),barW,11,5);ctx.fill();ctx.fillStyle=blood?"#ef4444":(alpha?"#fb7185":"#f59e0b");roundRect(ctx,tiger.x-barW/2+2,tiger.y-(alpha?63:48),(barW-4)*pct,7,4);ctx.fill();ctx.fillStyle="#fff7ed";ctx.font=`900 ${alpha?14:11}px system-ui`;ctx.textAlign="center";ctx.fillText(`${tiger.awarenessIcon||"🟢"} ${alpha?String(tiger.name||"ALPHA").toUpperCase():String(tiger.type||"TIGER").toUpperCase()} • ${String(tiger.awarenessLabel||"Calm").toUpperCase()}`,tiger.x,tiger.y-(alpha?72:57));
  }

  function drawTigerCarcass(ctx,tiger,now){
    if(!tiger?.carcass || tiger.captured) return;
    if(tiger?.faction === "government"){
      ctx.save();ctx.translate(tiger.x,tiger.y);ctx.fillStyle="rgba(15,23,42,.48)";ctx.beginPath();ctx.ellipse(0,8,38,13,-.15,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#64748b";ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(-20,4);ctx.lineTo(22,12);ctx.stroke();ctx.fillStyle="rgba(2,6,23,.9)";roundRect(ctx,-64,-38,128,24,8);ctx.fill();ctx.fillStyle="#cbd5e1";ctx.font="900 11px system-ui";ctx.textAlign="center";ctx.fillText("RESPONSE UNIT DOWN",0,-22);ctx.restore();return;
    }
    const radius=clamp(Number(tiger.bloodScentRadius||360),220,430),pulse=.5+Math.sin(now/480+String(tiger.id||"").length)*.5;
    ctx.save();ctx.translate(tiger.x,tiger.y);
    ctx.strokeStyle=`rgba(251,113,133,${.14+pulse*.12})`;ctx.lineWidth=3;ctx.setLineDash([14,16]);ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle="rgba(69,10,10,.30)";ctx.beginPath();ctx.ellipse(0,12,48,19,0,0,Math.PI*2);ctx.fill();
    if(window.TigerStrikeBattlefieldRenderer?.drawTiger){
      window.TigerStrikeBattlefieldRenderer.drawTiger(ctx,{...tiger,x:0,y:0,hp:0,carcass:true,captured:false},{scale:1,facing:1,showState:false,now});
    }else{
    ctx.fillStyle="#b45309";ctx.beginPath();ctx.ellipse(0,1,38,18,-.12,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(31,-5,14,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#111827";ctx.lineWidth=4;for(const stripeX of [-23,-10,3,16]){ctx.beginPath();ctx.moveTo(stripeX,-13);ctx.lineTo(stripeX+8,12);ctx.stroke();}
    }
    ctx.fillStyle="rgba(190,24,93,.78)";ctx.beginPath();ctx.ellipse(3,15,27,7,.08,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="rgba(15,23,42,.90)";roundRect(ctx,-78,-55,156,28,9);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#ffe4e6";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText("BODY • BLOOD SCENT",0,-36);ctx.restore();
  }

  function drawTigerCage(ctx,tiger,now){
    if(!tiger?.captured && !tiger?.cage) return;
    const pulse=.5+Math.sin(now/600+String(tiger.id||"").length)*.5;
    ctx.save();ctx.translate(tiger.x,tiger.y);
    ctx.fillStyle="rgba(2,6,23,.38)";ctx.beginPath();ctx.ellipse(0,20,48,14,0,0,Math.PI*2);ctx.fill();
    if(window.TigerStrikeBattlefieldRenderer?.drawTiger){
      window.TigerStrikeBattlefieldRenderer.drawTiger(ctx,{...tiger,x:0,y:0,captured:true},{scale:.56,facing:1,showState:false,now});
    }else{
      ctx.fillStyle="#d97706";ctx.beginPath();ctx.ellipse(0,3,29,13,0,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(25,-2,10,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#111827";ctx.lineWidth=3;for(const sx of [-18,-7,5,16]){ctx.beginPath();ctx.moveTo(sx,-8);ctx.lineTo(sx+6,12);ctx.stroke();}
    }
    ctx.strokeStyle="#cbd5e1";ctx.lineWidth=4;ctx.strokeRect(-42,-27,84,57);ctx.lineWidth=2.5;for(let bx=-32;bx<=32;bx+=13){ctx.beginPath();ctx.moveTo(bx,-25);ctx.lineTo(bx,28);ctx.stroke();}
    window.TigerStrikeBattlefieldRenderer?.drawCaptureCageFinish(ctx,{width:84,height:57,livery:tiger.cageLivery});
    ctx.fillStyle="rgba(15,23,42,.92)";roundRect(ctx,-84,-62,168,27,9);ctx.fill();ctx.strokeStyle=`rgba(74,222,128,${.68+pulse*.3})`;ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#dcfce7";ctx.font="950 11px system-ui";ctx.textAlign="center";ctx.fillText("CAGED • TRANSPORT PENDING",0,-44);ctx.restore();
  }

  function drawExpeditionFerry(ctx,snap,now){
    const ferry=snap.expedition.ferry,renderer=window.TigerStrikeBattlefieldRenderer;
    const progress=clamp((now-ferry.startedAt)/ferry.duration,0,1);
    const pose=renderer.rescueFerryPose(ferry,progress);
    const passengers=snap.civilians.filter(c=>c.following).map(person=>({person,progress:1}));
    const crew=snap.players.map(person=>({person,uniformPalette:window.TigerMasteryRewards?.uniformPalette(person.masteryIdentity?.uniform?.id)}));
    renderer.drawRescueBoatScene(ctx,pose,{now,river:riverForBoat(snap,pose),moving:true,scale:1.35,passengers,crew,
      livery:squadExtractionAppearance()?.extraction,reducedMotion:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches});
  }

  function drawRiverRescueBoat(ctx,snap,boat,{now,departure=null,dock,scale=1.15}={}){
    const expedition=snap.expedition;
    const departing=departure!==null;
    const boarding=Number(expedition?.boardingStartedAt)||0;
    const survivors=boarding||departing?(snap.civilians||[]).filter(c=>c.secured):[];
    const rescue=window.TigerCivilianRescue;
    const passengers=survivors.flatMap((person,slot)=>{
      if(departing)return [{person,slot,progress:1}];
      const arrival=rescue?.arrivalFrame(person.rescueArrival,now);
      if(arrival&&!arrival.done)return [];
      return [{person,slot,progress:rescue.boardingProgress(now-boarding,expedition.boardingDuration,slot,survivors.length)}];
    });
    const crew=departing?transportCrew(snap):undefined;
    const renderer=window.TigerStrikeBattlefieldRenderer;
    const river=riverForBoat(snap,boat);
    if(!river)return;
    const pose=departing?boat:renderer.rescueBoatDeparturePose(boat,river,0);
    renderer.drawRescueBoatScene(ctx,pose,{now,dock,river,moving:departing&&departure<1,
      scale,passengers,crew,deckhand:true,livery:squadExtractionAppearance()?.extraction,
      reducedMotion:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches});
  }

  function drawWildlifeCorridor(ctx,snap,visible,now){
    const {convoy:source,scene,cargo,release}=snap.expedition;
    let convoy=scene.parkedTruck;
    if(source){
      state.convoyDraw=window.TigerWildlifeCorridor.presentation(scene.path,source,state.convoyDraw,performance.now());
      convoy={...source,...state.convoyDraw};
    }
    const renderer=window.TigerStrikeBattlefieldRenderer;
    const shelter=scene.shelter;
    if(visible(shelter.x,shelter.y,250)){renderer.drawMapHouse(ctx,shelter.x,shelter.y,shelter.w,shelter.h,{roof:'#397f6e'});if(!scene.cinematic)drawMissionBanner(ctx,shelter.x+shelter.w/2,shelter.y-25,'CONSERVATION WORKER SHELTER','#a7f3d0','#143f36');}
    if(scene.habitat){drawCorridorHabitat(ctx,snap,now);for(const [i,worker]of (snap.expedition.safeWorkers||[]).entries()){const x=shelter.x+30+i*55,y=shelter.y+shelter.h+45;renderer.drawCivilian(ctx,{...worker,x,y,hp:100,secured:true},{now});if(!scene.cinematic)renderer.drawObjectiveBeacon(ctx,{x,y:y-60,label:`SAFE · ${worker.name}`,color:'#a7f3d0'});}}
    if(!convoy)return;
    if(visible(convoy.x,convoy.y,240)){
      const appearance=snap.players.find(p=>p.userId===snap.hostId)?.eliteAppearance;
      const truck=renderer.drawCorridorTruck(ctx,convoy,{now,scale:1.35,livery:appearance?.extraction,
        reducedMotion:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches});
      const releaseProgress=release?.renderProgress??(release?.complete?1:release?.startedAt?clamp((Number(snap.serverNow)-release.startedAt)/release.duration,0,1):0);
      for(const [i,anchor] of truck.cargo.entries()){
        renderer.drawCaptureCage(ctx,anchor.x,anchor.y-21*.46,.46,{now,tiger:cargo?.[i],
          empty:releaseProgress>.12+i*.13,openGate:releaseProgress>0,livery:appearance?.equipment});
      }
      if(!scene.cinematic&&(scene.parkedTruck||source?.arrived)){
        renderer.drawObjectiveBeacon(ctx,{...convoy,label:scene.parkedTruck?'CONSERVATION TRANSPORT':'CONVOY DELIVERED',color:'#a7f3d0'});
      }
    }
    if(snap.expedition.release?.startedAt||snap.expedition.release?.complete)drawCorridorAnimals(ctx,snap,snap.expedition.release.renderProgress??(snap.expedition.release.complete?1:clamp((Number(snap.serverNow)-snap.expedition.release.startedAt)/snap.expedition.release.duration,0,1)),now);
    if(!scene.bridgeReady){const bank=window.TigerWaterTerrain.banks(snap.waterZones[0],scene.bridgeX);drawMissionBanner(ctx,scene.bridgeX,bank.top-25,'BRIDGE CLOSED · REPAIR AT THE MARKER','#fbbf24','#45381c');}
  }

  function drawCorridorHabitat(ctx,snap,now){
    const R=window.TigerStrikeBattlefieldRenderer,h=snap.expedition.scene.habitat,done=new Set(snap.checkpointCompletedIds),prepared=snap.expedition.stage===3;
    ctx.save();
    ctx.fillStyle='rgba(125,178,93,.13)';roundRect(ctx,h.x,h.y,h.w,h.h,65);ctx.fill();
    // Low conservation boundary posts mark the habitat; the unloading access remains visibly open.
    for(let x=h.x;x<=h.x+h.w;x+=55)for(const y of [h.y,h.y+h.h]){ctx.fillStyle='rgba(4,20,15,.24)';ctx.fillRect(x+3,y+4,14,12);ctx.fillStyle='#91714b';ctx.fillRect(x-4,y-16,8,28);ctx.fillStyle='#c6aa7a';ctx.fillRect(x-4,y-16,3,28);}
    for(let y=h.y+55;y<h.y+h.h;y+=55)for(const x of [h.x,h.x+h.w]){if(x===h.x&&Math.abs(y-2350)<100)continue;ctx.fillStyle='#91714b';ctx.fillRect(x-4,y-16,8,28);ctx.fillStyle='#c6aa7a';ctx.fillRect(x-4,y-16,3,28);}
    for(const [x,y,size]of [[h.x+160,h.y+90,1.15],[h.x+490,h.y+110,1.05],[h.x+455,h.y+340,.85]])R.drawMapTree(ctx,x,y,size);
    R.drawMapHouse(ctx,h.x+190,h.y+320,125,70,{roof:'#466e56'});
    const watered=prepared||done.has('wc_water_station');
    ctx.fillStyle='#657c7c';roundRect(ctx,4020,2370,100,40,14);ctx.fill();ctx.fillStyle=watered?'#54bac7':'#45565b';roundRect(ctx,4027,2376,86,25,10);ctx.fill();
    if(watered){ctx.strokeStyle='rgba(223,252,255,.65)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(4035,2386);ctx.quadraticCurveTo(4067,2380+Math.sin(now/700)*3,4104,2387);ctx.stroke();}
    if(!snap.expedition.scene.cinematic)R.drawObjectiveBeacon(ctx,{x:h.x+150,y:h.y-25,label:prepared?'PROTECTED RESERVE':'HABITAT PREPARATION',color:'#a7f3d0'});
    if(!snap.expedition.scene.cinematic)R.drawObjectiveBeacon(ctx,{x:4070,y:2440,label:watered?'WATER RESTORED':'WATER OFFLINE',color:watered?'#a5f3fc':'#fbbf24'});
    const ramp=prepared&&done.has('wc_unload_gate');ctx.fillStyle=ramp?'#a68b59':'#5c665e';ctx.fillRect(3550,2325,120,45);for(let x=3555;x<3670;x+=16){ctx.fillStyle=ramp?'#dcc18a':'#798378';ctx.fillRect(x,2325,3,45);}
    ctx.restore();
  }

  function drawCorridorAnimals(ctx,snap,progress,now){
    const R=window.TigerStrikeBattlefieldRenderer,reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for(const [i,animal]of (snap.expedition.cargo||[]).entries()){
      const p=clamp((progress-.12-i*.13)/.65,0,1);if(p<=0)continue;
      const truck=snap.expedition.scene.parkedTruck;
      const x=truck.x+86+p*(400+i*95),y=truck.y-i*10-Math.sin(p*Math.PI)*(80+i*20);
      R.drawTiger(ctx,{...animal,x,y,hp:100,hpMax:100,captured:false,defeated:false},{now,scale:.7,walking:p<1&&!reduced,phase:p*30,facing:1,showState:false});
      if(p===1&&!snap.expedition.scene.cinematic)R.drawObjectiveBeacon(ctx,{x,y:y-45,label:'TRANSPORT ANIMAL · RELEASED',color:'#a7f3d0'});
    }
  }

  function drawCorridorRelease(canvas,snap,progress){
    const ctx=canvas.getContext('2d'),now=Date.now(),view={x:3250,y:1990,w:1170,h:570};
    ctx.save();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.scale(canvas.width/view.w,canvas.height/view.h);ctx.translate(-view.x,-view.y);
    // Draw the same terrain, habitat, vehicle, cages and animal models as the live mission.
    const R=window.TigerStrikeBattlefieldRenderer,h=snap.expedition.scene.habitat;R.drawStoryMapFoundation(ctx,{level:1,worldW:4800,worldH:2800,view,waterZones:snap.waterZones,useMissionWater:true,trails:snap.expedition.scene.path,trailWidth:94,clearZones:[{x:h.x+h.w/2,y:h.y+h.h/2,r:450,objective:true},{...snap.expedition.scene.parkedTruck,r:180,objective:true}],now,weather:'clear'});
    drawWildlifeCorridor(ctx,{...snap,expedition:{...snap.expedition,scene:{...snap.expedition.scene,cinematic:true},release:{...snap.expedition.release,renderProgress:progress}}},()=>true,now);
    snap.players.forEach((p,i)=>window.TigerStrikeBattlefieldRenderer.drawSoldier(ctx,{...p,x:3400+i*70,y:2460},{now,mine:p.userId===viewerId(),uniformPalette:window.TigerEliteCatalog?.palettes[p.eliteAppearance?.soldier]||window.TigerMasteryRewards?.uniformPalette(p.masteryIdentity?.uniform?.id)}));
    ctx.restore();
  }

  function drawFloodedVillage(ctx,snap,visible){
    const scene=snap.expedition.scene;
    const powered=scene.shelterPowered||snap.checkpointCompletedIds.includes('fv_shelter_power');
    for(const home of [...scene.homes,scene.shelter]){
      if(!visible(home.x,home.y,250))continue;
      if(home===scene.shelter&&powered)window.TigerStrikeBattlefieldRenderer?.drawShelterGlow?.(ctx,home.x+home.w/2,home.y+home.h,home.w/116);
      drawStoryBuilding(ctx,home.x,home.y,home.w,home.h,'#647f80');
      ctx.strokeStyle='#8ba9a3';ctx.lineWidth=4;
      for(const x of [home.x+12,home.x+home.w-12]){
        ctx.beginPath();ctx.moveTo(x,home.y+home.h);ctx.lineTo(x,home.y+home.h+28);ctx.stroke();
      }
      if(home===scene.shelter){
        ctx.fillStyle=powered?'#a7f3d0':'#b8b0a0';
        ctx.fillRect(home.x+home.w*.5-12,home.y+32,24,6);
        ctx.fillRect(home.x+home.w*.5-3,home.y+23,6,24);
      }
    }
    const ferry=snap.expedition.ferry;
    if(ferry){
      for(const point of [ferry.from,ferry.to]){
        const banks=window.TigerWaterTerrain.banks(snap.waterZones[0],point.x);
        const north=point.y<banks.center;
        const y=north?banks.top-35:banks.bottom-30;
        ctx.fillStyle='#795b3e';ctx.fillRect(point.x-24,y,48,65);
        for(let row=0;row<9;row++){ctx.fillStyle='#b99b70';ctx.fillRect(point.x-22,y+row*7,44,4);}
      }
      if(!ferry.active){
        const point=ferry.completed?ferry.boatTo:ferry.boatFrom;
        if(visible(point.x,point.y,170))drawMooredRescueBoat(ctx,snap,point,1.35);
      }
      if(!ferry.completed)drawMissionBanner(ctx,ferry.from.x,ferry.from.y,'FERRY LANDING • BRING EVERYONE','#7dd3fc','#123343');
    }
    if(scene.preparationBoat&&visible(scene.preparationBoat.x,scene.preparationBoat.y,200))drawMooredRescueBoat(ctx,snap,scene.preparationBoat,1.35);
    const elapsed=Math.max(0,Number(snap.serverNow)-Number(snap.startedAt));
    if(scene.helicopter&&elapsed<8500){
      const drift=Math.max(0,elapsed-2500)/8;
      drawRescueHelicopter(ctx,scene.helicopter.x+drift,scene.helicopter.y-drift*.35,1.2,scene.helicopter.y);
    }
    ctx.fillStyle='#d9f3f7';ctx.font='900 16px system-ui';ctx.textAlign='center';
    const shelter=scene.shelter;
    if(visible(shelter.x,shelter.y,250))ctx.fillText(powered?'POWERED RESCUE SHELTER':'VILLAGE SHELTER',shelter.x+shelter.w/2,shelter.y-45);
  }

  function storyHelicopterPadId(snap){
    return snap.launchType==='shared-story'&&snap.mission?.extractionType==='helicopter'
      ? window.TigerStrikeMissionMapTruth?.helicopterLandingId(snap.storyMissionLevel)
      : '';
  }
  function reducedTransportMotion(){
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||
      !!window.TigerCombatFeel?.settings().reducedFlashes;
  }
  function mountainLandingFrame(snap){
    const heli=snap.expedition?.helicopter;
    if(snap.expedition?.id!=='mountain-sos'||!heli||snap.status!=='active')return null;
    const now=Number(snap.serverNow||Date.now())+(snap.paused?0:Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now()))));
    const elapsed=snap.expedition.boardingStartedAt?Math.max(0,now-snap.expedition.boardingStartedAt):0;
    const scale=1.3,quiet=reducedTransportMotion();
    const pose=window.TigerStrikeBattlefieldRenderer.helicopterLandingPose(heli,elapsed,{now,scale,quiet});
    return {...pose,now,elapsed,scale,reducedMotion:quiet,riverWash:true};
  }
  function drawMountainSOS(ctx,snap,visible,landingFrame){
    const scene=snap.expedition.scene,home=scene.shelter;
    if(visible(home.x,home.y,250)){
      drawStoryBuilding(ctx,home.x,home.y,home.w,home.h,'#536b67');
      ctx.fillStyle='#d1fae5';ctx.fillRect(home.x+home.w/2-15,home.y+28,30,7);ctx.fillRect(home.x+home.w/2-4,home.y+17,8,29);
      drawMissionBanner(ctx,home.x+home.w/2,home.y-16,'MOUNTAIN MEDICAL SHELTER','#a7f3d0','#143f36');
    }
    if(snap.expedition.stage===1){
      const beacon=snap.checkpoints.find(p=>p.id==='ms_signal');
      if(beacon&&visible(beacon.x,beacon.y,180))window.TigerStrikeBattlefieldRenderer.drawRescueDevice(ctx,beacon,{kind:'flare',active:true,now:Date.now(),scale:1.4});
    }
    const heli=snap.expedition.helicopter;
    if(landingFrame&&visible(heli.x,heli.y,450)){
      const {vehicle,now,elapsed,...presentation}=landingFrame;
      const open=clamp((elapsed-1800)/550,0,1);
      const rows=transportPassengers(snap);
      const passengers=elapsed>0?rows.flatMap((row,slot)=>{
        const arrival=window.TigerCivilianRescue.arrivalFrame(row.person.rescueArrival,now);
        if(arrival&&!arrival.done)return [];
        return [{...row,slot,progress:window.TigerCivilianRescue.boardingProgress(elapsed-2350,Math.max(1,snap.expedition.boardingDuration-2350),slot,rows.length)}];
      }):[];
      window.TigerStrikeBattlefieldRenderer.drawBoardingTransport(ctx,vehicle,
        {...presentation,now,open,passengers,livery:squadExtractionAppearance()?.extraction});
    }
  }

  function drawTransportDeparture(ctx,canvas,snap,progress,type){
    const renderer=window.TigerStrikeBattlefieldRenderer,rescue=window.TigerCivilianRescue;
    const start=snap.expedition?.helicopter||snap.extraction;
    const landingMotion=type==='helicopter',riverWash=landingMotion;
    const wideRiverView=!!storyHelicopterPadId(snap);
    const now=landingMotion?Number(snap.completedAt||snap.serverNow||0)+progress*4800:Date.now();
    const rows=transportPassengers(snap,true).slice(0,riverWash?12:10);
    const frame=rescue.transportDepartureFrame(progress,0,rows.length);
    const quiet=landingMotion?reducedTransportMotion():window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scale=type==='helicopter'?(landingMotion?1.3:1.16)-frame.travel*.30:.92;
    const landingElapsed=progress<.10?progress*18000:1800+(progress-.10)*4000;
    const flight=landingMotion?(progress<.55?
      renderer.helicopterLandingPose(start,landingElapsed,{distance:72,height:90,now,scale,quiet}):
      renderer.helicopterTakeoffPose(start,{x:start.x+frame.travel*canvas.width*.68,y:start.y-frame.travel*canvas.height*.67,
        spool:clamp((progress-.55)/.19,0,1),now,scale,quiet})):null;
    const zoom=wideRiverView ? .72 : 1,w=canvas.width/zoom,h=canvas.height/zoom;
    const laneKey=`${snap.code}:${snap.startedAt}`,travel=clamp((progress-.65)/.35,0,1);
    let lane=type==='truck'&&state.departureLane?.key===laneKey?state.departureLane.lane:null;
    const truckPose=lane=>{
      const pickup={x:lane?.x??start.x,y:lane?lane.y-29:start.y,angle:lane?.angle??0};
      return lane&&travel>0?renderer.roadVehiclePose(pickup,{x:pickup.x+lane.dx,y:pickup.y+lane.dy},
        travel,{now,duration:4800*.35}):pickup;
    };
    let roadPose=type==='truck'?truckPose(lane):null;
    const focus=roadPose||start;
    const view={x:roadPose?clamp(focus.x-w*.51,0,Math.max(0,Number(snap.world?.width||w)-w)):start.x-w*.5,
      y:wideRiverView?start.y-h*.26-Math.max(0,start.y-flight.vehicle.y)*.72:focus.y-h*.62,w,h};
    ctx.save();ctx.scale(zoom,zoom);ctx.translate(-view.x,-view.y);
    renderer.beginTerrainReactions(ctx,{id:'transport-departure',view,waterZones:snap.waterZones});
    try{
      drawExpandedDistrict(ctx,snap,view,flight?.rotorWash,true);
      if(type==='truck'&&state.departureLane?.key!==laneKey){
        lane=renderer.truckExitLane(ctx,{...start,world:snap.world});
        state.departureLane={key:laneKey,lane};
        roadPose=truckPose(lane);
      }
      const passengers=rows.map((row,slot)=>({...row,slot,progress:rescue.transportDepartureFrame(progress,slot,rows.length).boarding}));
      renderer.drawBoardingTransport(ctx,flight?.vehicle||{type,...roadPose},{
        now,scale,groundY:start.y,landingGear:flight?.landingGear,rotorWash:flight?.rotorWash,riverWash,
        open:frame.open,roadPose:roadPose?.speed>0?roadPose:null,moving:frame.travel>0,approaching:flight?.approaching,passengers,
        livery:squadExtractionAppearance()?.extraction,reducedMotion:quiet
      });
    }finally{renderer.endTerrainReactions(ctx);ctx.restore();}
  }

  function drawExpeditionDeparture(progress){
    const canvas=$('squadExpeditionBoat'),snap=state.snapshot;
    if(!canvas||!snap)return;
    const boat=snap.expedition?.boat||fieldRescueBoat(snap),river=riverForBoat(snap,boat);
    if(snap?.expedition?.release){drawCorridorRelease(canvas,snap,progress);return;}
    const transport=fieldTransportType(snap);
    if(transport){drawTransportDeparture(canvas.getContext('2d'),canvas,snap,progress,transport);return;}
    if(!boat||!river)return;
    const renderer=window.TigerStrikeBattlefieldRenderer;
    const pose=renderer.rescueBoatDeparturePose(boat,river,progress);
    const view={x:pose.x-canvas.width*.46,y:pose.y-canvas.height*.53,w:canvas.width,h:canvas.height};
    const ctx=canvas.getContext('2d');
    ctx.save();
    ctx.translate(-view.x,-view.y);
    drawExpandedDistrict(ctx,snap,view,null,true);
    const cinemaTime=Number(snap.completedAt||snap.serverNow||0)+progress*4800;
    drawRiverRescueBoat(ctx,snap,pose,{now:cinemaTime,departure:progress});
    ctx.restore();
  }

  function playExpeditionDeparture(replay=false){
    if(!$('squadExpeditionBoat'))return;
    cancelAnimationFrame(state.departureFrame);
    const run=`${state.snapshot.code}:${state.snapshot.startedAt}`;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||(!replay&&state.departureRun===run)){
      drawExpeditionDeparture(1);
      return;
    }
    state.departureRun=run;
    const started=performance.now();
    const frame=now=>{
      const progress=clamp((now-started)/4800,0,1);
      drawExpeditionDeparture(progress);
      if(progress<1)state.departureFrame=requestAnimationFrame(frame);
    };
    state.departureFrame=requestAnimationFrame(frame);
  }

  function drawSquadTransportMovie(progress=0){
    const canvas=$('squadTransportCanvas');if(!canvas)return;
    window.TigerShowcaseScene.drawTransfer(canvas.getContext('2d'),{progress,count:(state.snapshot?.capturedIds||[]).length,cages:(state.snapshot?.tigers||[]).filter(t=>t.captured).map(t=>({livery:t.cageLivery})),now:Date.now()});
  }
  function startSquadTransportMovie(){
    if(!(state.snapshot?.capturedIds||[]).length || !$('squadTransportCanvas')) return;
    cancelAnimationFrame(state.transportFrame);const started=performance.now();
    const tick=(now)=>{const p=clamp((now-started)/6500,0,1);drawSquadTransportMovie(p);if(p<1)state.transportFrame=requestAnimationFrame(tick);};
    state.transportFrame=requestAnimationFrame(tick);
  }
  function skipSquadTransportMovie(){cancelAnimationFrame(state.transportFrame);drawSquadTransportMovie(1);setMessage("Wildlife transport movie skipped. Every cage was safely loaded.");}

  function soldierAimTarget(p,mine,now,selected){
    if(mine&&selected&&distance(state.local,selected)<=(selected.boss?178:164))return selected;
    const recentShot=(p.combatEvents||[]).filter(e=>!e.captured&&now-Number(e.at)>=0&&now-Number(e.at)<8000).at(-1);
    return recentShot&&(state.snapshot?.tigers||[]).find(t=>String(t.id)===String(recentShot.targetId)&&!t.defeated&&Number(t.hp)>0);
  }

  function drawStorySoldier(ctx,p,source,draw,mine,{prior,escort,aimTarget,roll,contact,impact}){
    const cloth=window.TigerEliteCatalog?.palettes[p.eliteAppearance?.soldier]||window.TigerMasteryRewards?.uniformPalette(p.masteryIdentity?.uniform?.id);
    const impactPose=combatPresentation?.pose(String(p.userId),Date.now());
    const aimFace=aimTarget?Math.atan2(aimTarget.y-draw.y,aimTarget.x-draw.x):null;
    const body=cloth?.body||"#64734b";const outline=p.downed?"#fb7185":(mine?"#67e8f9":"#c4b5fd");const face=aimFace??impactPose?.face??Number(source.face||0);
    const walking=prior.blend>.04&&!p.downed;
    const stride=walking?Math.sin(prior.phase)*7:0;const bob=walking?Math.abs(Math.sin(prior.phase))*2:0;const lookX=Math.cos(face)*1.5,lookY=Math.sin(face)*.7;
    if(window.TigerStrikeBattlefieldRenderer?.drawSoldier){
      const renderNow=Number(state.snapshot?.serverNow||Date.now())+Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now())));
      const shotAge=renderNow-Number(p.lastAttackAt||0);
      const shotKick=impactPose?.kick??(shotAge>=0&&shotAge<140?Math.sin(shotAge/140*Math.PI):0);
      const assist=!aimTarget&&prior.blend<.45?window.TigerCivilianRescue?.nearestAssist?.(state.snapshot?.civilians,{...p,...draw},renderNow,c=>c.followingUserId===p.userId):null;
      const tranq=p.lastHitKind==='tranq'&&shotAge>=0&&shotAge<900;
      const appearance=window.TigerWildlifeTranq?.presentation(p.eliteAppearance||{},
        {survival:!!state.snapshot?.mission?.survival,tranq,ammoMode:p.ammoMode})||p.eliteAppearance;
      const weaponId=tranq?'W_TRQ_RIFLE':p.ammoStatus?.weaponId;
      const gearPose=window.TigerVisibleGear?.pose(state.gearVisual.get(p.userId),
        {now:renderNow,run:state.snapshot.startedAt,weaponId});
      const drawn=window.TigerStrikeBattlefieldRenderer.drawSoldier(ctx,{...p,eliteAppearance:appearance,x:draw.x,y:draw.y,face},{
        impact,contact,roll,walking,moveX:prior.moveX,moveY:prior.moveY,blend:p.downed?0:prior.blend,phase:prior.phase,
        facing:aimTarget||impactPose?.face!=null?undefined:prior.facing,mine,uniformPalette:cloth,shotKick,
        aiming:!!aimTarget,assist,escort,swimming:coopSwimmingAt(draw.x,draw.y),now:renderNow,
        weaponId,gearPose,interaction:squadFieldInteraction(p,draw,renderNow),
        reaction:reactionPresentation?.pose('soldier',String(p.userId),Date.now(),window.TigerCombatFeel?.settings())||0
      });
      const recovery=respawnSeconds(p),downLabel=p.downed?(recovery>0?` • RESPAWN ${recovery}s`:" • DOWN"):"";ctx.fillStyle=drawn.accent;ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${mine?"YOU":p.name}${downLabel}`,draw.x,drawn.labelY);
      drawMasteryIdentity(ctx,p,draw.x,drawn.labelY-16);
      ctx.fillStyle="rgba(2,6,23,.82)";roundRect(ctx,draw.x-28,drawn.barY,56,8,4);ctx.fill();ctx.fillStyle=p.downed?"#ef4444":"#22c55e";roundRect(ctx,draw.x-27,drawn.barY+1,54*clamp(Number(p.hp||0)/Math.max(1,Number(p.maxHp||1)),0,1),6,3);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="900 11px system-ui";ctx.fillText(`❤️ ${Math.round(p.livesRemaining||0)}`,draw.x,drawn.barY+22);
      return;
    }
    ctx.save();ctx.translate(draw.x,draw.y-bob);
    ctx.fillStyle="rgba(2,6,23,.38)";ctx.beginPath();ctx.ellipse(1,23+bob,20,7,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#172033";ctx.lineWidth=7;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(-5,9);ctx.lineTo(-8-stride*.48,25);ctx.moveTo(5,9);ctx.lineTo(8+stride*.48,25);ctx.stroke();
    ctx.fillStyle="#111827";ctx.beginPath();ctx.ellipse(-8-stride*.48,26,6,3,0,0,Math.PI*2);ctx.ellipse(8+stride*.48,26,6,3,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=body;roundRect(ctx,-12,-8,24,27,6);ctx.fill();ctx.strokeStyle=outline;ctx.lineWidth=2.5;ctx.stroke();
    ctx.fillStyle=cloth?.vest||"#334155";roundRect(ctx,-14,-4,28,16,4);ctx.fill();ctx.fillStyle="#c98f6c";ctx.beginPath();ctx.ellipse(0,-14,9,10,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#111827";ctx.beginPath();ctx.arc(-3+lookX,-15+lookY,1.3,0,Math.PI*2);ctx.arc(3+lookX,-15+lookY,1.3,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#7c2d12";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-2+lookX*.4,-10);ctx.lineTo(2+lookX*.4,-10);ctx.stroke();ctx.fillStyle=cloth?.helmet||"#6b7c65";ctx.beginPath();ctx.arc(0,-19,12,Math.PI,Math.PI*2);ctx.fill();ctx.fillRect(-12,-19,24,5);
    ctx.save();ctx.rotate(face);ctx.strokeStyle="#dbeafe";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(7,-1);ctx.lineTo(28,0);ctx.stroke();ctx.fillStyle="#0f172a";roundRect(ctx,17,-5,18,7,2);ctx.fill();ctx.fillStyle="#64748b";ctx.fillRect(31,-3,9,3);ctx.restore();ctx.restore();
    const recovery=respawnSeconds(p);const downLabel=p.downed?(recovery>0?` • RESPAWN ${recovery}s`:" • DOWN"):"";ctx.fillStyle=outline;ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${mine?"YOU":p.name}${downLabel}`,draw.x,draw.y-35);
    drawMasteryIdentity(ctx,p,draw.x,draw.y-51);
    ctx.fillStyle="rgba(2,6,23,.82)";roundRect(ctx,draw.x-26,draw.y+31,52,7,4);ctx.fill();ctx.fillStyle=p.downed?"#ef4444":"#22c55e";roundRect(ctx,draw.x-25,draw.y+32,50*clamp(Number(p.hp||0)/Math.max(1,Number(p.maxHp||1)),0,1),5,3);ctx.fill();
    ctx.fillStyle="#fef3c7";ctx.font="900 11px system-ui";ctx.fillText(`❤️ ${Math.round(p.livesRemaining||0)}`,draw.x,draw.y+52);
  }

  function drawMasteryIdentity(ctx,player,x,y){
    const text=window.TigerMasteryRewards?.identityText(player.masteryIdentity);
    if(!text)return;
    ctx.save();ctx.textAlign='center';ctx.font='800 11px system-ui';ctx.lineWidth=3;ctx.strokeStyle='#071424';ctx.fillStyle='#fde68a';ctx.strokeText(text,x,y,180);ctx.fillText(text,x,y,180);ctx.restore();
  }

  function drawPremiumDistrictTexture(ctx,view,worldW,worldH,now,storm,rotorWash){
    if(window.TigerStrikeBattlefieldRenderer?.drawGroundTexture)return window.TigerStrikeBattlefieldRenderer.drawGroundTexture(ctx,view,{clearZones:sceneryClearZones,storm,rotorWash});
    const glow=ctx.createRadialGradient(view.x+view.w*.28,view.y+view.h*.18,20,view.x+view.w*.28,view.y+view.h*.18,Math.max(view.w,view.h)*.78);
    glow.addColorStop(0,"rgba(253,230,138,.13)");glow.addColorStop(.5,"rgba(74,222,128,.045)");glow.addColorStop(1,"rgba(2,6,23,.16)");ctx.fillStyle=glow;ctx.fillRect(view.x,view.y,view.w,view.h);
    const start=Math.max(0,Math.floor((view.x+view.y)/83));
    for(let i=start;i<start+78;i++){
      const x=42+((i*389+97)%Math.max(80,Math.floor(worldW-84))),y=38+((i*227+41)%Math.max(80,Math.floor(worldH-76)));
      if(x<view.x-20||x>view.x+view.w+20||y<view.y-20||y>view.y+view.h+20)continue;
      const sway=Math.sin(now/900+i)*3;ctx.strokeStyle=i%3?"rgba(187,247,208,.20)":"rgba(250,204,21,.16)";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y+6);ctx.quadraticCurveTo(x+sway,y-1,x+sway*.6,y-8-(i%4)*2);ctx.stroke();
    }
  }

  function focusSquadBattlefield(){
    const field=$('squadBattlefield'),overlay=$('liveSquadOverlay');
    if(!state.open||!field?.classList.contains('compactSquadField')||!overlay)return;
    if(document.querySelector('.squadArenaPanel .squadHowTo[open]'))return;
    sizeArenaCanvas($('squadArena'));
    const viewport=overlay.getBoundingClientRect(),rect=field.getBoundingClientRect();
    if(rect.top<viewport.top+4||rect.bottom>viewport.bottom-4){
      overlay.scrollTop=Math.max(0,overlay.scrollTop+rect.top-viewport.top-6);
    }
  }

  function sizeArenaCanvas(canvas){
    let rect=canvas.getBoundingClientRect();
    const overlay=$('liveSquadOverlay'),field=$('squadBattlefield'),docked=document.body?.classList?.contains?.('battleControlsDocked');
    if(!document.querySelector?.('.squadArenaPanel .squadHowTo[open]')){
      const height=window.TigerDevicePlay?.viewportHeight?.()||window.visualViewport?.height||window.innerHeight||768;
      if(field?.classList.contains('compactSquadField')){
        const viewportTop=overlay.getBoundingClientRect().top;
        const top=Math.max(0,field.getBoundingClientRect().top-viewportTop+overlay.scrollTop);
        const sideways=window.innerWidth>window.innerHeight&&height<550;
        const dockHeight=docked&&!sideways?clamp(Math.round(height*.42),168,190):0;
        const available=window.TigerTouchLayout?.battlefieldHeight?.(height,sideways?height:top,dockHeight)||height-16;
        field.classList.toggle('squadSideDock',!!(docked&&sideways));
        field.classList.toggle('battlefieldUsesViewport',top+available>height-4);
        if(dockHeight)field.style.setProperty('--squad-dock-height',`${dockHeight}px`);
        if(Math.abs(field.getBoundingClientRect().height-available)>1)field.style.height=`${available}px`;
        rect=canvas.getBoundingClientRect();
        window.TigerTouchLayout?.applyCoop();
      }else{
        const top=rect.top+Number(overlay?.scrollTop||0);
        const available=Math.max(160,height-top-12-(docked&&height>600?180:0));
        if(Math.abs(rect.height-available)>1){canvas.style.setProperty?.('height',`${available}px`,'important');rect=canvas.getBoundingClientRect();window.TigerTouchLayout?.applyCoop();}
      }
    }

    const size=window.TigerDevicePlay?.cameraSize(rect.width,rect.height,window.innerHeight>window.innerWidth)||{width:1200,height:760};
    const targetW=size.width,targetH=size.height;
    if(canvas.width!==targetW)canvas.width=targetW;
    if(canvas.height!==targetH)canvas.height=targetH;
  }

  function drawCheckpointRoute(ctx,points,color){
    if(!Array.isArray(points)||points.length<2)return;
    ctx.strokeStyle=color;ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const point of points.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);
  }

  function drawDangerTerritory(ctx,x,y,r,visible){
    if(!visible(x,y,r+80))return;
    ctx.fillStyle="rgba(127,29,29,.28)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#ef4444";ctx.lineWidth=11;ctx.setLineDash([24,14]);ctx.stroke();ctx.setLineDash([]);
  }

  function drawMissionBanner(ctx,x,y,label,border,background){
    window.TigerStrikeBattlefieldRenderer?.reserveCanopyLabel?.(ctx,x,y-31,390,52);
    ctx.fillStyle=background;roundRect(ctx,x-195,y-82,390,54,13);ctx.fill();ctx.strokeStyle=border;ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#f8fafc";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText(label,x,y-48);
  }

  function drawExpandedDistrict(ctx, snap, view, departureWash, transportFilm=false){
    const landingFrame=mountainLandingFrame(snap);
    const mountainPad=snap.expedition?.id==='mountain-sos'&&!!snap.expedition.helicopter;
    const storyPad=!!storyHelicopterPadId(snap);
    const fieldHelicopter=!snap.expedition&&fieldTransportType(snap)==='helicopter';
    const landingFilm=transportFilm||(mountainPad||fieldHelicopter)&&!!departureWash;
    sceneryClearZones=coopSceneryClearZones(snap);
    if(snap.shelter)sceneryClearZones.push({x:snap.shelter.x,y:snap.shelter.y-55,r:170,objective:true});
    for(const site of [...(snap.trailGates||[]),snap.fieldCrate].filter(Boolean)){
      sceneryClearZones.push({x:site.x,y:site.y,r:site.halfWidth?140:84,objective:true});
    }
    if(snap.expedition?.convoy)sceneryClearZones.push({...snap.expedition.convoy,r:150,objective:true});
    if(snap.expedition?.scene?.habitat){const h=snap.expedition.scene.habitat;sceneryClearZones.push({x:h.x+h.w/2,y:h.y+h.h/2,r:450,objective:true}, {...snap.expedition.scene.parkedTruck,r:180,objective:true});}
    const worldW = Math.max(view.w, Number(snap.world?.width || view.w));
    const worldH = Math.max(view.h, Number(snap.world?.height || view.h));
    const denAssault = snap.launchType === "tiger-den";
    const villageSiege = snap.launchType === "village-siege";
    const convoyRescue = snap.launchType === "convoy-rescue";
    const alphaHunt = snap.launchType === "alpha-hunt";
    const stormExtraction = snap.launchType === "storm-extraction";
    const battlefield=window.TigerStrikeBattlefieldRenderer;
    const storm=stormExtraction?battlefield?.stormWeather?.(performance.now()):null;
    const weather=stormExtraction?'storm':String(snap.mission?.weatherFx||'clear');
    const fieldRain=storm||battlefield?.fieldWeather?.(weather,performance.now());
    const stormShelters=storm?[[worldW*.17,worldH*.20,1.05],[worldW*.51,worldH*.31,.92],[worldW*.84,worldH*.61,1.12]]:[];
    const endlessSurvival = snap.launchType === "endless-survival";
    const caves=denAssault?[[worldW*.18,worldH*.17,1.05],[worldW*.58,worldH*.31,1.3],[worldW*.82,worldH*.62,1.12],[worldW*.43,worldH*.70,.92]]:[];
    const peaks=alphaHunt?[[worldW*.16,worldH*.18,1.12],[worldW*.43,worldH*.31,1.35],[worldW*.72,worldH*.17,1.05],[worldW*.86,worldH*.61,1.28],[worldW*.34,worldH*.70,.96]]:[];
    const forts=endlessSurvival?[[worldW*.17,worldH*.20,1.1],[worldW*.48,worldH*.33,1.2],[worldW*.78,worldH*.20,1],[worldW*.82,worldH*.66,1.15],[worldW*.35,worldH*.72,.95]]:[];
    const nightFang=snap.launchType==="live-squad"&&snap.mission?.title==="Operation Night Fang";
    const intensity=Number(snap.mission?.nightVisibilityIntensity)||(alphaHunt ? .68 : 0);
    const weatherAnchor=(Number(snap.mission?.rescueRequired)>0?snap.rescueHouse:null)||snap.extraction;
    const night=intensity>0?{intensity,focus:state.local||localSnapshotPlayer(),anchor:weatherAnchor}:null;
    const fieldCanopy=snap.status==='active';
    const eventRescue=rescueEventActive(snap);
    const storyLevel = snap.expedition?(snap.expedition.id==='mountain-sos'?21:Number(snap.mission?.level||1)):eventRescue?24:snap.launchType === "shared-story" ? Math.max(1,Number(snap.storyMissionLevel||snap.mission?.level||1)) : 0;
    const bloodChapter = storyLevel >= 11 && storyLevel <= 20;
    const deepJungleChapter = storyLevel >= 21 && storyLevel <= 30;
    const abandonedVillageChapter = storyLevel >= 31 && storyLevel <= 40;
    const riverTerritoryChapter = storyLevel >= 41 && storyLevel <= 50;
    const mountainEdgeChapter = storyLevel >= 51 && storyLevel <= 60;
    const tigerTerritoryChapter = storyLevel >= 61 && storyLevel <= 70;
    const tigerKingChapter = storyLevel >= 71 && storyLevel <= 80;
    const hiddenJungleChapter = storyLevel >= 81 && storyLevel <= 90;
    const ancientGuardianChapter = storyLevel >= 91 && storyLevel <= 100;
    const sharedStoryFoundation = storyLevel > 0 && !!window.TigerStrikeBattlefieldRenderer?.drawStoryMapFoundation;
    const roadW = 112;
    const verticalRoads = [worldW*.28, worldW*.54, worldW*.81];
    const horizontalRoads = [worldH*.24, worldH*.50, worldH*.76];
    const riverTop = worldH*.88;
    const visible = (x,y,pad=120)=>x >= view.x-pad && x <= view.x+view.w+pad && y >= view.y-pad && y <= view.y+view.h+pad;
    const pad=snap.extraction;
    let storyLanding=null;
    if(fieldHelicopter&&snap.status==='active'&&visible(pad.x,pad.y,320)){
      const now=performance.now();
      state.storyLandingAt??=now;
      const quiet=reducedTransportMotion();
      const flight=battlefield.helicopterLandingPose(pad,now-state.storyLandingAt,{
        now,scale:1.15,quiet,distance:72,height:100
      });
      storyLanding={...flight,now,scale:1.15,open:snap.objectivesReady&&!flight.approaching?1:0,riverWash:true,reducedMotion:quiet};
    }
    const nearRoad = (x,y,pad=75)=>verticalRoads.some((road)=>Math.abs(x-road)<pad)||horizontalRoads.some((road)=>Math.abs(y-road)<pad);
    const inWaterZone = (x,y,pad=0)=>(snap.waterZones||[]).some(zone=>window.TigerWaterTerrain?.overlaps(zone,{x:x-pad,y:y-pad,w:pad*2,h:pad*2}));

    const terrain=ctx.createLinearGradient(0,0,0,worldH);terrain.addColorStop(0,endlessSurvival?"#713f2b":(denAssault?"#62533c":(villageSiege?"#66a85c":(convoyRescue?"#6f8f4e":(alphaHunt?"#34435c":(stormExtraction?"#315a66":(bloodChapter?"#527044":"#3f7b4d")))))));terrain.addColorStop(.52,endlessSurvival?"#3f3a2f":(denAssault?"#3f4936":(villageSiege?"#43814d":(convoyRescue?"#416b46":(alphaHunt?"#28384a":(stormExtraction?"#254956":(bloodChapter?"#3b5337":"#2f6944")))))));terrain.addColorStop(1,endlessSurvival?"#241f2d":(denAssault?"#29382f":(villageSiege?"#2c6845":(convoyRescue?"#294f3e":(alphaHunt?"#1d2b3f":(stormExtraction?"#193845":(bloodChapter?"#302f32":"#24583c")))))));ctx.fillStyle=terrain;ctx.fillRect(view.x,view.y,view.w,view.h);
    if(bloodChapter){ctx.fillStyle="rgba(127,29,29,.09)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(deepJungleChapter){ctx.fillStyle="rgba(34,197,94,.12)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(abandonedVillageChapter){ctx.fillStyle="rgba(148,163,184,.10)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(riverTerritoryChapter){ctx.fillStyle="rgba(6,182,212,.12)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(mountainEdgeChapter){ctx.fillStyle="rgba(148,163,184,.18)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(tigerTerritoryChapter){ctx.fillStyle="rgba(6,78,59,.22)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(tigerKingChapter){ctx.fillStyle="rgba(120,53,15,.18)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(hiddenJungleChapter){ctx.fillStyle="rgba(20,83,45,.26)";ctx.fillRect(view.x,view.y,view.w,view.h);ctx.fillStyle="rgba(99,102,241,.07)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(ancientGuardianChapter){ctx.fillStyle="rgba(21,128,61,.22)";ctx.fillRect(view.x,view.y,view.w,view.h);ctx.fillStyle="rgba(250,204,21,.07)";ctx.fillRect(view.x,view.y,view.w,view.h);}
    if(!sharedStoryFoundation)drawPremiumDistrictTexture(ctx,view,worldW,worldH,Number(snap.serverNow||Date.now()),fieldRain,departureWash||storyLanding?.rotorWash);

    // Water is supplied by the snapshot, not an unrelated decorative sea band.
    const roadColor=endlessSurvival?'#352f3f':denAssault?'#49443b':villageSiege?'#455267':convoyRescue?'#3f4654':alphaHunt?'#374151':stormExtraction?'#334155':'#4b5563';
    const drawTerrainPath=window.TigerStrikeBattlefieldRenderer?.drawTerrainPath;
    if(!sharedStoryFoundation&&drawTerrainPath){
      const road={surface:denAssault?'dirt':'paved',color:roadColor,butt:true,view};
      for(const y of horizontalRoads)if(y>=view.y-roadW&&y<=view.y+view.h+roadW)drawTerrainPath(ctx,[[0,y],[worldW,y]],roadW,road);
      for(const x of verticalRoads)if(x>=view.x-roadW&&x<=view.x+view.w+roadW)drawTerrainPath(ctx,[[x,0],[x,worldH]],roadW,road);
    }else if(!sharedStoryFoundation){
      ctx.fillStyle=roadColor;
      for(const y of horizontalRoads)ctx.fillRect(0,y-roadW/2,worldW,roadW);
      for(const x of verticalRoads)ctx.fillRect(x-roadW/2,0,roadW,worldH);
    }
    if(!sharedStoryFoundation){
      ctx.strokeStyle=denAssault?"rgba(214,180,125,.42)":(villageSiege?"rgba(248,250,252,.78)":(convoyRescue?"rgba(226,232,240,.74)":(alphaHunt?"rgba(191,219,254,.62)":(stormExtraction?"rgba(186,230,253,.72)":"rgba(241,245,249,.58)"))));ctx.lineWidth=4;
      for(const y of horizontalRoads){ctx.beginPath();ctx.moveTo(0,y-roadW/2+8);ctx.lineTo(worldW,y-roadW/2+8);ctx.moveTo(0,y+roadW/2-8);ctx.lineTo(worldW,y+roadW/2-8);ctx.stroke();}
      for(const x of verticalRoads){ctx.beginPath();ctx.moveTo(x-roadW/2+8,0);ctx.lineTo(x-roadW/2+8,worldH);ctx.moveTo(x+roadW/2-8,0);ctx.lineTo(x+roadW/2-8,worldH);ctx.stroke();}
      ctx.strokeStyle=denAssault?"rgba(251,146,60,.62)":(villageSiege?"rgba(253,224,71,.92)":(convoyRescue?"rgba(250,204,21,.96)":(alphaHunt?"rgba(165,180,252,.80)":(stormExtraction?"rgba(125,211,252,.88)":"rgba(250,204,21,.78)"))));ctx.lineWidth=5;ctx.setLineDash(denAssault?[18,34]:[34,28]);
      for(const y of horizontalRoads){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(worldW,y);ctx.stroke();}
      for(const x of verticalRoads){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,worldH);ctx.stroke();}
      ctx.setLineDash([]);
      ctx.fillStyle="rgba(254,240,138,.72)";
      for(const y of horizontalRoads){for(let x=34;x<worldW;x+=92){roundRect(ctx,x,y-3,38,6,3);ctx.fill();}}
      for(const x of verticalRoads){for(let y=34;y<worldH;y+=92){roundRect(ctx,x-3,y,6,38,3);ctx.fill();}}

    }

    const drawCoopWaterZones=()=>{for(const water of (snap.waterZones||[])){
      if(!visible(water.x,water.y,Math.max(Number(water.rx||0),Number(water.ry||0))+90))continue;
      if(window.TigerStrikeBattlefieldRenderer?.drawMapWater){
        window.TigerStrikeBattlefieldRenderer.drawMapWater(ctx,water,{view,now:Date.now()});
      }else{
      const gradient=ctx.createRadialGradient(water.x,water.y,18,water.x,water.y,Math.max(40,Number(water.rx||180)));
      gradient.addColorStop(0,"rgba(34,211,238,.62)");gradient.addColorStop(.72,"rgba(14,116,144,.78)");gradient.addColorStop(1,"rgba(8,47,73,.90)");
      ctx.fillStyle=gradient;ctx.beginPath();ctx.ellipse(water.x,water.y,Number(water.rx||180),Number(water.ry||90),0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=5;ctx.stroke();
      ctx.strokeStyle="rgba(207,250,254,.50)";ctx.lineWidth=3;for(const offset of [-.5,0,.5]){ctx.beginPath();ctx.ellipse(water.x,water.y+Number(water.ry||90)*offset,Number(water.rx||180)*.86,Math.max(8,Number(water.ry||90)*.13),0,0,Math.PI*2);ctx.stroke();}
      }
      ctx.fillStyle="rgba(8,47,73,.92)";roundRect(ctx,water.x-105,water.y-Number(water.ry||90)-46,210,34,9);ctx.fill();ctx.fillStyle="#cffafe";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(`${water.label} • SLOWS MOVEMENT`,water.x,water.y-Number(water.ry||90)-23);
    }};
    if(!sharedStoryFoundation)drawCoopWaterZones();

    if(!sharedStoryFoundation)window.TigerStrikeBattlefieldRenderer?.drawWaterBridges?.(ctx,snap.waterZones,{view});
    if(!sharedStoryFoundation)window.TigerStrikeBattlefieldRenderer?.drawMapLighting?.(ctx,view,{worldW,worldH,weather:stormExtraction?"storm":snap.mission?.weatherFx});
    const buildings=[];
    if(!sharedStoryFoundation){
      const count=endlessSurvival?6:denAssault?12:villageSiege?58:convoyRescue?18:alphaHunt?8:stormExtraction?14:34;
      for(let i=0;i<count;i++){
        const x=100+((i*421+160)%Math.max(140,Math.floor(worldW-280)));
        const y=110+((i*263+120)%Math.max(140,Math.floor(riverTop-260)));
        if(!visible(x,y,290)||nearRoad(x+80,y+52,125)||inWaterZone(x+80,y+52,110)||battlefield?.nearFieldFooting?.(ctx,x+80,y+52,104))continue;
        buildings.push({x,y,w:142+(i%3)*14,h:88+(i%2)*12,i});
      }
      battlefield?.drawRainPuddles?.(ctx,view,{weather,waterZones:snap.waterZones,now:Date.now(),storm:fieldRain,blockedRects:buildings,
        roadKeepout:(x,y,r)=>nearRoad(x,y,roadW/2+r+6)});
      battlefield?.drawFieldFooting?.(ctx,view,{clearZones:sceneryClearZones,onRoad:nearRoad});
      battlefield?.drawRiverCrossingGround?.(ctx);
      if(fieldCanopy){
        const structures=buildings.map(({x,y,w,h})=>({x:x-12,y:y-42,w:w+24,h:h+48}));
        for(const [x,y,size] of [...stormShelters,...caves,...peaks,...forts])structures.push({x:x-105*size,y:y-130*size,w:210*size,h:174*size});
        const canopyIntensity=intensity||(nightFang||alphaHunt ? .68 : stormExtraction ? .7 : 0);
        battlefield?.drawFieldCanopy?.(ctx,view,{worldW,worldH,waterZones:snap.waterZones,clearZones:sceneryClearZones,structures,weather,
          night:{intensity:canopyIntensity},spacing:villageSiege||endlessSurvival?430:366,onRoad:(x,y,pad)=>nearRoad(x,y,roadW/2+pad)});
      }
    }

    for(let i=0;i<(sharedStoryFoundation?0:(endlessSurvival?105:(denAssault?150:(villageSiege?185:(convoyRescue?210:(alphaHunt?175:(stormExtraction?125:(tigerKingChapter?315:(tigerTerritoryChapter?290:240)))))))));i++){
      const x=70+((i*337+53)%Math.max(100,Math.floor(worldW-140)));
      const y=80+((i*191+97)%Math.max(100,Math.floor(worldH-180)));
      if(!visible(x,y,70)||nearRoad(x,y,88)||y>riverTop-55||inWaterZone(x,y,48)||battlefield?.nearFieldFooting?.(ctx,x,y,36)) continue;
      if(denAssault && i%3===0){ctx.fillStyle=i%2?"#78716c":"#57534e";ctx.beginPath();ctx.ellipse(x,y,18+(i%5)*4,13+(i%4)*3,(i%7)*.22,0,Math.PI*2);ctx.fill();}
      else if(!battlefield?.nearFieldCanopy?.(ctx,x,y,28))drawStoryTree(ctx,x,y,.68+(i%5)*.075);
    }
    const roofColors=["#9a5c38","#7c4a32","#72452f","#a1623c"];
    for(const {x,y,w,h,i} of buildings){
      if(visible(x,y,210))drawStoryBuilding(ctx,x,y,w,h,roofColors[i%roofColors.length],true,(stormExtraction||denAssault)&&i%3===0);
    }
    const litRescue=nightFang||!!night||!!fieldRain;
    if(!sharedStoryFoundation&&!stormExtraction&&!nightFang&&(night||fieldRain)){
      const roads=horizontalRoads.map(y=>[[[0,y],[worldW,y]],roadW,denAssault?'dirt':'paved']);
      battlefield?.drawWeatherLighting?.(ctx,view,{night,storm:fieldRain,roads,anchor:weatherAnchor,world:{width:worldW,height:worldH},
        waterZones:snap.waterZones,clearZones:sceneryClearZones,
        buildings:buildings.map(({x,y,w,h})=>({x:x+w/2,y:y+h/2,w,h}))});
    }
    if(nightFang){
      const y=horizontalRoads[2],road={ax:0,ay:y,bx:worldW,by:y,width:roadW,material:"paved"};
      const truck={type:"truck",x:snap.extraction.x-65,y:y+8,angle:Math.PI,scale:1.12,road};
      battlefield?.drawNightRescueGround?.(ctx,view,{truck,wet:true,storm:fieldRain,waterZones:snap.waterZones});
      if(fieldRain)battlefield?.drawStormRain?.(ctx,view,fieldRain);
    }
    const spawns=(snap.spawns||snap.players||[]).map((player)=>({x:Number(player.x||0),y:Number(player.y||0)}));
    const baseX=spawns.length?spawns.reduce((sum,row)=>sum+row.x,0)/spawns.length:worldW*.12;
    const baseY=spawns.length?spawns.reduce((sum,row)=>sum+row.y,0)/spawns.length:worldH*.78;
    if(sharedStoryFoundation){
      const family=window.TigerStrikeBattlefieldRenderer.storyFamilyForLevel(storyLevel);
      const canopy=fieldCanopy&&snap.launchType==="shared-story"&&!!window.TigerChapterMaps?.forMission(storyLevel).canopySpacing;
      const canopyClearZones=fieldCanopy?[{x:baseX,y:baseY-72,r:123,top:baseY-117,bottom:baseY-29,objective:true}]:[];
      window.TigerStrikeBattlefieldRenderer.drawStoryMapFoundation(ctx,{level:storyLevel,family,worldW,worldH,view,waterZones:snap.waterZones,useMissionWater:!!snap.expedition||eventRescue,trails:['mountain','corridor'].includes(snap.expedition?.scene?.kind)?snap.expedition.scene.path:null,trailWidth:snap.expedition?.scene?.kind==='corridor'?94:undefined,mountain:snap.expedition?.scene?.kind==='mountain'?snap.expedition.scene:null,clearZones:sceneryClearZones,now:Date.now(),canopy,fieldCanopy,canopyClearZones,rotorWash:departureWash||landingFrame?.rotorWash||storyLanding?.rotorWash,weather,weatherAnchor,tigers:snap.tigers,routesEnabled:snap.routeVersion===1,fieldsEnabled:snap.fieldVersion===1,night});
      // Chapter color is owned by the shared foundation in both play modes.
      // Shared foundation textures the ground before roads and buildings.
      // Water was drawn beneath the foundation's roads, bridges and scenery.
    }
    if(denAssault){
      for(const [x,y,size] of caves){if(visible(x,y,150))drawDenCave(ctx,x,y,size);}
      ctx.fillStyle="rgba(245,158,11,.14)";ctx.beginPath();ctx.arc(worldW*.62,worldH*.51,230,0,Math.PI*2);ctx.fill();ctx.strokeStyle="rgba(251,146,60,.42)";ctx.lineWidth=8;ctx.setLineDash([20,16]);ctx.stroke();ctx.setLineDash([]);
    }
    if(villageSiege){
      const plazaX=worldW*.54,plazaY=worldH*.50;
      if(visible(plazaX,plazaY,300)){
        ctx.fillStyle="rgba(226,232,240,.24)";ctx.beginPath();ctx.arc(plazaX,plazaY,158,0,Math.PI*2);ctx.fill();ctx.strokeStyle="rgba(254,240,138,.76)";ctx.lineWidth=7;ctx.setLineDash([18,12]);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle="rgba(7,35,27,.88)";roundRect(ctx,plazaX-116,plazaY-46,232,52,13);ctx.fill();ctx.strokeStyle="#86efac";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#dcfce7";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("SUNCREST SAFEHOUSE",plazaX,plazaY-14);
      }
      const barricades=[
        [worldW*.28,worldH*.24,0],[worldW*.54,worldH*.24,0],[worldW*.81,worldH*.50,Math.PI/2],
        [worldW*.28,worldH*.76,Math.PI/2],[worldW*.54,worldH*.76,0],[worldW*.81,worldH*.76,0],
      ];
      for(const [x,y,angle] of barricades){if(visible(x,y,110))drawVillageBarricade(ctx,x,y,angle);}
    }
    if(convoyRescue){
      const routeY=worldH*.50;
      if(visible(worldW*.52,routeY,420)){
        ctx.fillStyle="rgba(15,23,42,.88)";roundRect(ctx,worldW*.52-146,routeY-118,292,48,12);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#fef9c3";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("REDWOOD CONVOY ROUTE",worldW*.52,routeY-87);
      }
      const trucks=[
        [worldW*.20,routeY-17,0,"#2f855a",false],[worldW*.38,routeY+18,Math.PI,"#2563eb",true],
        [worldW*.66,routeY-18,0,"#b45309",false],[worldW*.84,routeY+17,Math.PI,"#475569",true],
      ];
      for(const [x,y,angle,color,damaged] of trucks){if(visible(x,y,130))drawConvoyTruck(ctx,x,y,angle,color,damaged);}
      const checkpoints=[[worldW*.28,worldH*.24],[worldW*.54,worldH*.76],[worldW*.81,worldH*.24]];
      for(const [x,y] of checkpoints){if(!visible(x,y,100))continue;ctx.strokeStyle="rgba(56,189,248,.65)";ctx.lineWidth=5;ctx.setLineDash([14,10]);ctx.beginPath();ctx.arc(x,y,66,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
    }
    if(alphaHunt){
      for(const [x,y,size] of peaks){if(visible(x,y,160))drawHighlandPeak(ctx,x,y,size);}
      const moonPools=[[worldW*.24,worldH*.42,170],[worldW*.63,worldH*.57,240],[worldW*.79,worldH*.32,145]];
      for(const [x,y,r] of moonPools){if(!visible(x,y,r+40))continue;ctx.fillStyle="rgba(147,197,253,.09)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="rgba(165,180,252,.32)";ctx.lineWidth=5;ctx.setLineDash([18,14]);ctx.stroke();ctx.setLineDash([]);}
      if(visible(worldW*.60,worldH*.46,360)){ctx.fillStyle="rgba(15,23,42,.90)";roundRect(ctx,worldW*.60-144,worldH*.46-50,288,48,12);ctx.fill();ctx.strokeStyle="#c4b5fd";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ede9fe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("GHOSTSTRIPE RANGE",worldW*.60,worldH*.46-19);}
    }
    if(storm){
      const roads=horizontalRoads.map(y=>[[[0,y],[worldW,y]],roadW,"paved"]);
      const fixedScenery=stormShelters.map(([x,y])=>({x,y,r:110,objective:true}));
      const start=snap.spawns?.[0];
      if(start)fixedScenery.push({...start,r:45,objective:true});
      const placement={world:{width:worldW,height:worldH},waterZones:snap.waterZones,
        clearZones:[...sceneryClearZones,...fixedScenery]};
      for(const anchor of [start,snap.rescueHouse]){
        const truck=battlefield.nightRoadsideTruck(roads,{...placement,anchor});
        if(truck)battlefield.drawRoadsideLights(ctx,view,truck,{storm,wet:true,waterZones:snap.waterZones});
      }
      for(const [x,y,size] of stormShelters)if(visible(x,y,170))drawStormShelter(ctx,x,y,size,storm);
      battlefield.drawStormRain(ctx,view,storm);
    }
    if(endlessSurvival){
      for(const [x,y,size] of forts){if(visible(x,y,170))drawLastStandFort(ctx,x,y,size);}
      const ringX=worldW*.55,ringY=worldH*.51;
      if(visible(ringX,ringY,360)){ctx.fillStyle="rgba(127,29,29,.18)";ctx.beginPath();ctx.arc(ringX,ringY,255,0,Math.PI*2);ctx.fill();ctx.strokeStyle="rgba(251,146,60,.72)";ctx.lineWidth=8;ctx.setLineDash([22,16]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(28,16,26,.92)";roundRect(ctx,ringX-154,ringY-58,308,48,12);ctx.fill();ctx.strokeStyle="#fb923c";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ffedd5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText(`SURVIVAL WAVE ${Math.max(1,Number(snap.mission?.survivalWave||1))}`,ringX,ringY-27);}
    }
    if(!snap.expedition){
    if(storyLevel === 6){
      const grass=[[.16,.18,1.1],[.39,.35,1.3],[.64,.20,1.05],[.76,.61,1.25],[.46,.72,1.1],[.88,.38,.95]];
      for(const [xp,yp,size] of grass){const x=worldW*xp,y=worldH*yp;if(visible(x,y,100))drawTallGrassPatch(ctx,x,y,size);}
      if(visible(worldW*.53,worldH*.48,320)){ctx.fillStyle="rgba(20,83,45,.88)";roundRect(ctx,worldW*.53-142,worldH*.48-54,284,46,12);ctx.fill();ctx.strokeStyle="#bef264";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ecfccb";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("TALL GRASS AMBUSH",worldW*.53,worldH*.48-24);}
    }else if(storyLevel === 7){
      const clinicX=worldW*.43,clinicY=worldH*.31;if(visible(clinicX,clinicY,150))drawFieldClinic(ctx,clinicX,clinicY,1.15);
      const aidPosts=[[.23,.54],[.72,.39],[.84,.69]];for(const [xp,yp] of aidPosts){const x=worldW*xp,y=worldH*yp;if(visible(x,y,100)){ctx.fillStyle="rgba(220,38,38,.22)";ctx.strokeStyle="#fda4af";ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,58,0,Math.PI*2);ctx.fill();ctx.stroke();}}
    }else if(storyLevel === 8){
      const bx=worldW*.54,by=worldH*.49;if(visible(bx,by,180))drawResearchBeacon(ctx,bx,by,1.25);
      for(const [xp,yp] of [[.24,.31],[.72,.28],[.78,.68]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,80))continue;ctx.strokeStyle="#67e8f9";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(x,y+34);ctx.lineTo(x,y-34);ctx.stroke();ctx.fillStyle="#22d3ee";ctx.beginPath();ctx.arc(x,y-39,8,0,Math.PI*2);ctx.fill();}
    }else if(storyLevel === 9){
      const gateY=worldH*.50;for(const x of [worldW*.28,worldW*.54,worldW*.81]){if(visible(x,gateY,110))drawVillageBarricade(ctx,x,gateY,0);}
      if(visible(worldW*.54,gateY,340)){ctx.fillStyle="rgba(69,26,3,.90)";roundRect(ctx,worldW*.54-130,gateY-128,260,48,12);ctx.fill();ctx.strokeStyle="#fdba74";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ffedd5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("VILLAGE GATE",worldW*.54,gateY-97);}
    }else if(storyLevel === 10){
      const villageX=worldW*.55,villageY=worldH*.50;if(visible(villageX,villageY,360)){ctx.fillStyle="rgba(127,29,29,.18)";ctx.beginPath();ctx.arc(villageX,villageY,235,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=7;ctx.setLineDash([18,13]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.90)";roundRect(ctx,villageX-145,villageY-60,290,48,12);ctx.fill();ctx.strokeStyle="#fda4af";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ffe4e6";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("VILLAGE ALPHA TERRITORY",villageX,villageY-29);}
    }else if(storyLevel === 11){
      const pathX=worldW*.54;if(visible(pathX,worldH*.48,420)){ctx.fillStyle="rgba(21,128,61,.18)";ctx.fillRect(pathX-170,worldH*.12,340,worldH*.68);ctx.strokeStyle="#bef264";ctx.lineWidth=7;ctx.setLineDash([20,16]);ctx.strokeRect(pathX-170,worldH*.12,340,worldH*.68);ctx.setLineDash([]);ctx.fillStyle="rgba(20,83,45,.90)";roundRect(ctx,pathX-138,worldH*.15,276,46,12);ctx.fill();ctx.fillStyle="#ecfccb";ctx.font="950 16px system-ui";ctx.textAlign="center";ctx.fillText("NARROW ESCORT PATH",pathX,worldH*.15+29);}
    }else if(storyLevel === 12){
      for(const [xp,yp,size] of [[.21,.29,1],[.46,.57,1.15],[.72,.34,.95],[.84,.70,1.1]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,120))drawBloodTrailMarker(ctx,x,y,size,"AGGRESSION");}
    }else if(storyLevel === 13){
      for(const [xp,yp] of [[.34,.34],[.70,.59]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,180))drawResearchBeacon(ctx,x,y,1.18);}
    }else if(storyLevel === 14){
      const clinicX=worldW*.52,clinicY=worldH*.31;if(visible(clinicX,clinicY,170))drawFieldClinic(ctx,clinicX,clinicY,1.35);
      if(visible(clinicX,clinicY,330)){ctx.strokeStyle="#fda4af";ctx.lineWidth=7;ctx.setLineDash([18,12]);ctx.beginPath();ctx.arc(clinicX,clinicY,170,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
    }else if(storyLevel === 15){
      const routeY=worldH*.50;for(const [xp,offset,angle,color] of [[.20,-18,0,"#b45309"],[.76,17,Math.PI,"#475569"]]){const x=worldW*xp,y=routeY+offset;if(visible(x,y,150))drawConvoyTruck(ctx,x,y,angle,color,true);}
      const routeCheckpoints=snap.checkpoints||[];const routeDone=snap.checkpointCompletedIds||[];const routeIndex=Math.min(routeDone.length,Math.max(0,routeCheckpoints.length-1));const caravanPoint=routeCheckpoints[routeIndex]||{x:worldW*.38,y:routeY};if(visible(caravanPoint.x,caravanPoint.y,160))drawConvoyTruck(ctx,caravanPoint.x,caravanPoint.y,0,"#2563eb",false);
      if(visible(worldW*.53,routeY,360)){ctx.fillStyle="rgba(69,26,3,.90)";roundRect(ctx,worldW*.53-135,routeY-120,270,46,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 16px system-ui";ctx.textAlign="center";ctx.fillText("CARAVAN AMBUSH",worldW*.53,routeY-91);}
    }else if(storyLevel === 16){
      for(const [xp,yp,size] of [[.18,.18,1.3],[.39,.32,1.25],[.66,.18,1.35],[.78,.61,1.3],[.43,.70,1.2],[.88,.37,1.25]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,120))drawStoryTree(ctx,x,y,size);}
      if(visible(worldW*.52,worldH*.46,340)){ctx.fillStyle="rgba(20,83,45,.90)";roundRect(ctx,worldW*.52-128,worldH*.46-48,256,44,12);ctx.fill();ctx.fillStyle="#dcfce7";ctx.font="950 16px system-ui";ctx.textAlign="center";ctx.fillText("FOREST ESCORT ROUTE",worldW*.52,worldH*.46-20);}
    }else if(storyLevel === 17){
      for(const [xp,yp] of [[.18,.23],[.43,.34],[.70,.22],[.83,.65]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,180))continue;ctx.strokeStyle="#fde68a";ctx.lineWidth=6;ctx.setLineDash([14,10]);ctx.beginPath();ctx.arc(x,y,82,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(120,53,15,.88)";roundRect(ctx,x-65,y-64,130,34,9);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText("SEARCH HOME",x,y-42);}
    }else if(storyLevel === 18){
      for(const [xp,yp] of [[.32,.34],[.72,.59]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,180))drawResearchBeacon(ctx,x,y,1.1);}
      for(const [xp,yp] of [[.48,.22],[.82,.40]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,120))drawBloodTrailMarker(ctx,x,y,1,"CAPTURE PACK");}
    }else if(storyLevel === 19){
      for(const [xp,yp,size] of [[.18,.22,.9],[.38,.37,1],[.58,.21,.95],[.76,.39,1.05],[.31,.68,.95],[.61,.65,1.1],[.85,.68,.9]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,120))drawBloodTrailMarker(ctx,x,y,size,"SWARM");}
      if(visible(worldW*.53,worldH*.50,390)){ctx.fillStyle="rgba(127,29,29,.22)";ctx.beginPath();ctx.arc(worldW*.53,worldH*.50,275,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#ef4444";ctx.lineWidth=8;ctx.setLineDash([22,14]);ctx.stroke();ctx.setLineDash([]);}
    }else if(storyLevel === 20){
      const bossX=worldW*.55,bossY=worldH*.51;if(visible(bossX,bossY,430)){ctx.fillStyle="rgba(127,29,29,.28)";ctx.beginPath();ctx.arc(bossX,bossY,300,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#ef4444";ctx.lineWidth=10;ctx.setLineDash([24,14]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.94)";roundRect(ctx,bossX-150,bossY-82,300,52,13);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("BLOOD TIGER TERRITORY",bossX,bossY-49);}
    }else if(storyLevel === 21){
      for(const [xp,yp] of [[.24,.24],[.55,.46],[.76,.29]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,180))drawResearchBeacon(ctx,x,y,1.18);}
      if(visible(worldW*.53,worldH*.48,360)){ctx.fillStyle="rgba(6,78,59,.92)";roundRect(ctx,worldW*.53-145,worldH*.48-58,290,48,12);ctx.fill();ctx.strokeStyle="#6ee7b7";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("DEEP JUNGLE RESEARCH ROUTE",worldW*.53,worldH*.48-27);}
    }else if(storyLevel === 22){
      for(const [xp,yp,size] of [[.15,.19,1.35],[.34,.35,1.5],[.57,.20,1.28],[.73,.42,1.55],[.43,.70,1.42],[.86,.66,1.35]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,140))drawTallGrassPatch(ctx,x,y,size);}
      if(visible(worldW*.54,worldH*.49,360)){ctx.fillStyle="rgba(20,83,45,.92)";roundRect(ctx,worldW*.54-130,worldH*.49-54,260,46,12);ctx.fill();ctx.strokeStyle="#bef264";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ecfccb";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("HIDDEN GRASS PACK",worldW*.54,worldH*.49-24);}
    }else if(storyLevel === 23){
      const targetX=worldW*.55,targetY=worldH*.49;if(visible(targetX,targetY,300)){ctx.fillStyle="rgba(8,145,178,.13)";ctx.beginPath();ctx.arc(targetX,targetY,210,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=7;ctx.setLineDash([18,13]);ctx.stroke();ctx.setLineDash([]);drawResearchBeacon(ctx,targetX,targetY,1.35);ctx.fillStyle="rgba(8,47,73,.94)";roundRect(ctx,targetX-125,targetY-150,250,46,12);ctx.fill();ctx.fillStyle="#cffafe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("VEIL TIGER • LIVE CAPTURE",targetX,targetY-120);}
    }else if(storyLevel === 24){
      for(const [xp,yp,size] of [[.20,.76,1.1],[.47,.81,1.2],[.73,.78,1.08]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,120))drawTallGrassPatch(ctx,x,y,size);}
      if(visible(worldW*.53,worldH*.82,360)){ctx.fillStyle="rgba(8,47,73,.92)";roundRect(ctx,worldW*.53-126,worldH*.82-54,252,46,12);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#cffafe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("RIVER TRAIL ESCORT",worldW*.53,worldH*.82-24);}
    }else if(storyLevel === 25){
      const bridgeX=worldW*.54,bridgeY=riverTop+14;if(visible(bridgeX,bridgeY,380)){ctx.fillStyle="rgba(69,26,3,.92)";roundRect(ctx,bridgeX-138,bridgeY-150,276,48,12);ctx.fill();ctx.strokeStyle="#fdba74";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ffedd5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("JUNGLE BRIDGE AMBUSH",bridgeX,bridgeY-119);}for(const x of [worldW*.28,worldW*.54,worldW*.81]){if(visible(x,riverTop,150))drawVillageBarricade(ctx,x,riverTop-55,0);}
    }else if(storyLevel === 26){
      const campX=worldW*.49,campY=worldH*.29;if(visible(campX,campY,180)){drawFieldClinic(ctx,campX,campY,1.1);ctx.strokeStyle="#fde68a";ctx.lineWidth=6;ctx.setLineDash([15,11]);ctx.beginPath();ctx.arc(campX,campY,120,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}if(visible(campX,campY,320)){ctx.fillStyle="rgba(120,53,15,.92)";roundRect(ctx,campX-112,campY-155,224,44,11);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 16px system-ui";ctx.textAlign="center";ctx.fillText("LOST HUNTER SEARCH",campX,campY-126);}
    }else if(storyLevel === 27){
      const routeY=worldH*.50;for(const [xp,offset,angle,color] of [[.22,-22,0,"#475569"],[.64,20,Math.PI,"#78350f"],[.82,-15,0,"#374151"]]){const x=worldW*xp,y=routeY+offset;if(visible(x,y,150))drawConvoyTruck(ctx,x,y,angle,color,true);}for(const [xp,yp] of [[.31,.25],[.55,.73],[.78,.28]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,115))drawVillageBarricade(ctx,x,y,0);}if(visible(worldW*.53,routeY,360)){ctx.fillStyle="rgba(30,41,59,.94)";roundRect(ctx,worldW*.53-132,routeY-120,264,46,12);ctx.fill();ctx.strokeStyle="#94a3b8";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#f1f5f9";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("ABANDONED CAMP",worldW*.53,routeY-90);}
    }else if(storyLevel === 28){
      const packX=worldW*.54,packY=worldH*.50;if(visible(packX,packY,430)){ctx.fillStyle="rgba(124,45,18,.20)";ctx.beginPath();ctx.arc(packX,packY,310,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb923c";ctx.lineWidth=9;ctx.setLineDash([24,15]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(67,20,7,.94)";roundRect(ctx,packX-132,packY-75,264,48,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("LARGE PACK TERRITORY",packX,packY-44);}
    }else if(storyLevel === 30){
      const bossX=worldW*.55,bossY=worldH*.51;if(visible(bossX,bossY,440)){ctx.fillStyle="rgba(30,58,138,.17)";ctx.beginPath();ctx.arc(bossX,bossY,315,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#818cf8";ctx.lineWidth=10;ctx.setLineDash([10,20]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(30,27,75,.94)";roundRect(ctx,bossX-152,bossY-82,304,52,13);ctx.fill();ctx.strokeStyle="#a5b4fc";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#e0e7ff";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("STEALTH TIGER TERRITORY",bossX,bossY-49);}
    }else if(storyLevel === 31){
      for(const checkpoint of (snap.checkpoints||[])){if(!visible(checkpoint.x,checkpoint.y,180))continue;ctx.fillStyle="rgba(100,116,139,.18)";ctx.strokeStyle="#fbbf24";ctx.lineWidth=6;ctx.setLineDash([14,10]);ctx.beginPath();ctx.arc(checkpoint.x,checkpoint.y,105,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(30,41,59,.94)";roundRect(ctx,checkpoint.x-82,checkpoint.y-112,164,38,10);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText("SEARCH THIS HOME",checkpoint.x,checkpoint.y-87);}
    }else if(storyLevel === 32){
      for(const [xp,yp,angle] of [[.28,.24,0],[.54,.50,Math.PI/2],[.81,.50,0],[.54,.76,0]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,130))drawVillageBarricade(ctx,x,y,angle);}if(visible(worldW*.54,worldH*.50,360)){ctx.fillStyle="rgba(30,41,59,.94)";roundRect(ctx,worldW*.54-135,worldH*.50-120,270,46,12);ctx.fill();ctx.strokeStyle="#cbd5e1";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#f8fafc";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("VILLAGE STREET PATROL",worldW*.54,worldH*.50-90);}
    }else if(storyLevel === 33){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="rgba(74,222,128,.72)";ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.54,worldH*.47,340)){ctx.fillStyle="rgba(20,83,45,.93)";roundRect(ctx,worldW*.54-126,worldH*.47-55,252,46,12);ctx.fill();ctx.fillStyle="#dcfce7";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("SURVIVOR SAFE ROUTE",worldW*.54,worldH*.47-25);}
    }else if(storyLevel === 34){
      for(const [xp,yp] of [[.28,.30],[.53,.53],[.78,.34]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,190))drawResearchBeacon(ctx,x,y,1.22);}if(visible(worldW*.54,worldH*.48,360)){ctx.fillStyle="rgba(8,47,73,.94)";roundRect(ctx,worldW*.54-138,worldH*.48-68,276,46,12);ctx.fill();ctx.fillStyle="#cffafe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("THREE LIVE CAPTURES REQUIRED",worldW*.54,worldH*.48-38);}
    }else if(storyLevel === 35){
      const routeY=worldH*.50;for(const [xp,offset,angle,color] of [[.18,-20,0,"#2563eb"],[.76,18,Math.PI,"#475569"]]){const x=worldW*xp,y=routeY+offset;if(visible(x,y,155))drawConvoyTruck(ctx,x,y,angle,color,true);}const points=snap.checkpoints||[],done=snap.checkpointCompletedIds||[],index=Math.min(done.length,Math.max(0,points.length-1)),truckPoint=points[index]||{x:worldW*.36,y:routeY};if(visible(truckPoint.x,truckPoint.y,170))drawConvoyTruck(ctx,truckPoint.x,truckPoint.y,0,"#16a34a",false);if(visible(worldW*.53,routeY,360)){ctx.fillStyle="rgba(30,41,59,.94)";roundRect(ctx,worldW*.53-142,routeY-125,284,46,12);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#fef9c3";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("EVACUATION CONVOY ROUTE",worldW*.53,routeY-95);}
    }else if(storyLevel === 36){
      const clinicX=worldW*.46,clinicY=worldH*.28;if(visible(clinicX,clinicY,190))drawFieldClinic(ctx,clinicX,clinicY,1.28);for(const checkpoint of (snap.checkpoints||[])){if(visible(checkpoint.x,checkpoint.y,190))drawResearchBeacon(ctx,checkpoint.x,checkpoint.y,1.05);}if(visible(worldW*.54,worldH*.48,360)){ctx.fillStyle="rgba(8,47,73,.94)";roundRect(ctx,worldW*.54-145,worldH*.48-62,290,46,12);ctx.fill();ctx.fillStyle="#cffafe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("DOCTOR IMANI SAMPLE ROUTE",worldW*.54,worldH*.48-32);}
    }else if(storyLevel === 37){
      if(visible(worldW*.54,worldH*.46,380)){ctx.fillStyle="rgba(69,10,10,.94)";roundRect(ctx,worldW*.54-142,worldH*.46-62,284,48,12);ctx.fill();ctx.strokeStyle="#fb923c";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ffedd5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("BURNING VILLAGE • AVOID FIRE",worldW*.54,worldH*.46-31);}
    }else if(storyLevel === 38){
      const centerX=worldW*.54,centerY=worldH*.50;if(visible(centerX,centerY,430)){ctx.fillStyle="rgba(127,29,29,.22)";ctx.beginPath();ctx.arc(centerX,centerY,300,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#f97316";ctx.lineWidth=9;ctx.setLineDash([20,14]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.94)";roundRect(ctx,centerX-135,centerY-72,270,48,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("TOWN CENTER SWARM",centerX,centerY-41);}
    }else if(storyLevel === 39){
      for(const [xp,yp,r] of [[.26,.30,175],[.52,.49,280],[.77,.32,185],[.70,.69,210]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,r+80))continue;ctx.fillStyle="rgba(124,45,18,.16)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="rgba(251,146,60,.70)";ctx.lineWidth=7;ctx.setLineDash([22,15]);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.53,worldH*.50,400)){ctx.fillStyle="rgba(67,20,7,.94)";roundRect(ctx,worldW*.53-145,worldH*.50-68,290,48,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("MASSIVE PACK • 12 TIGERS",worldW*.53,worldH*.50-37);}
    }else if(storyLevel === 40){
      for(const [x,y,color,label] of [[worldW*.42,worldH*.48,"#fb923c","ASHCLAW"],[worldW*.66,worldH*.50,"#a78bfa","RUINSTRIPE"]]){if(!visible(x,y,350))continue;ctx.fillStyle="rgba(69,10,10,.20)";ctx.beginPath();ctx.arc(x,y,235,0,Math.PI*2);ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=9;ctx.setLineDash([20,14]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(30,27,75,.94)";roundRect(ctx,x-92,y-62,184,44,11);ctx.fill();ctx.fillStyle="#f8fafc";ctx.font="950 16px system-ui";ctx.textAlign="center";ctx.fillText(`${label} ALPHA`,x,y-33);}
    }else if(storyLevel === 41){
      const water=(snap.waterZones||[])[0],y=water?.y||worldH*.56;for(let x=(water?.x||worldW*.5)-(water?.rx||worldW*.35)*.78;x<(water?.x||worldW*.5)+(water?.rx||worldW*.35)*.78;x+=62){ctx.save();ctx.translate(x,y+Math.sin(x*.009)*18);ctx.rotate(Math.sin(x*.013)*.09);ctx.fillStyle="#a16207";ctx.strokeStyle="#fde68a";ctx.lineWidth=3;roundRect(ctx,-27,-17,54,34,5);ctx.fill();ctx.stroke();ctx.restore();}if(visible(water?.x||worldW*.5,y,420)){ctx.fillStyle="rgba(69,26,3,.94)";roundRect(ctx,(water?.x||worldW*.5)-135,y-112,270,46,12);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("BROKEN BRIDGE • PLANK ROUTE",water?.x||worldW*.5,y-82);}
    }else if(storyLevel === 42){
      const water=(snap.waterZones||[])[0];for(let i=0;i<34;i++){const x=(water?.x||worldW*.5)-(water?.rx||worldW*.4)+i*((water?.rx||worldW*.4)*2/33),y=(water?.y||worldH*.58)+(i%2?-.76:.76)*(water?.ry||130);ctx.strokeStyle=i%3?"#65a30d":"#a3e635";ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(x,y+28);ctx.quadraticCurveTo(x+(i%2?14:-12),y-8,x,y-42);ctx.stroke();}if(visible(water?.x||worldW*.5,water?.y||worldH*.58,390)){ctx.fillStyle="rgba(20,83,45,.94)";roundRect(ctx,(water?.x||worldW*.5)-125,(water?.y||worldH*.58)-72,250,44,11);ctx.fill();ctx.fillStyle="#ecfccb";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("RIVERBANK ATTACK",water?.x||worldW*.5,(water?.y||worldH*.58)-43);}
    }else if(storyLevel === 43){
      const tiger=(snap.tigers||[]).find((row)=>row.id==="s43_currentstripe")||{x:worldW*.56,y:worldH*.52};if(visible(tiger.x,tiger.y,340)){drawResearchBeacon(ctx,tiger.x,tiger.y,1.35);ctx.fillStyle="rgba(8,47,73,.95)";roundRect(ctx,tiger.x-145,tiger.y-158,290,46,12);ctx.fill();ctx.fillStyle="#cffafe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("CURRENTSTRIPE • LIVE CAPTURE",tiger.x,tiger.y-128);}
    }else if(storyLevel === 44){
      const clinicX=worldW*.78,clinicY=worldH*.68;if(visible(clinicX,clinicY,210))drawFieldClinic(ctx,clinicX,clinicY,1.25);if(visible(worldW*.54,worldH*.54,380)){ctx.fillStyle="rgba(8,47,73,.94)";roundRect(ctx,worldW*.54-138,worldH*.54-62,276,46,12);ctx.fill();ctx.fillStyle="#e0f2fe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("WOUNDED WATER ESCORT",worldW*.54,worldH*.54-32);}
    }else if(storyLevel === 45){
      for(const [xp,yp,r] of [[.30,.46,175],[.53,.54,235],[.77,.61,180]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,r+60))continue;ctx.fillStyle="rgba(127,29,29,.17)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=7;ctx.setLineDash([20,14]);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.54,worldH*.52,390)){ctx.fillStyle="rgba(69,10,10,.94)";roundRect(ctx,worldW*.54-135,worldH*.52-68,270,46,12);ctx.fill();ctx.fillStyle="#ffe4e6";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("RIVER CROSSING AMBUSH",worldW*.54,worldH*.52-38);}
    }else if(storyLevel === 46){
      const points=snap.checkpoints||[],done=snap.checkpointCompletedIds||[],index=Math.min(done.length,Math.max(0,points.length-1)),truckPoint=points[index]||{x:worldW*.32,y:worldH*.44};for(const [xp,yp,color] of [[.20,.34,"#475569"],[.72,.66,"#2563eb"]]){if(visible(worldW*xp,worldH*yp,170))drawConvoyTruck(ctx,worldW*xp,worldH*yp,0,color,true);}if(visible(truckPoint.x,truckPoint.y,180))drawConvoyTruck(ctx,truckPoint.x,truckPoint.y,0,"#16a34a",false);if(visible(worldW*.54,worldH*.50,380)){ctx.fillStyle="rgba(30,41,59,.95)";roundRect(ctx,worldW*.54-140,worldH*.50-72,280,46,12);ctx.fill();ctx.fillStyle="#f8fafc";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("RIVER SUPPLY CONVOY",worldW*.54,worldH*.50-42);}
    }else if(storyLevel === 47){
      const campX=worldW*.80,campY=worldH*.68;if(visible(campX,campY,220)){drawFieldClinic(ctx,campX-90,campY,1.05);drawStoryBuilding(ctx,campX+20,campY-38,145,92,"#0f766e");}if(visible(worldW*.66,worldH*.60,380)){ctx.fillStyle="rgba(6,78,59,.95)";roundRect(ctx,worldW*.66-126,worldH*.60-68,252,46,12);ctx.fill();ctx.fillStyle="#d1fae5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("RIVER CAMP EVACUATION",worldW*.66,worldH*.60-38);}
    }else if(storyLevel === 48){
      if(visible(worldW*.55,worldH*.56,390)){ctx.fillStyle="rgba(8,47,73,.95)";roundRect(ctx,worldW*.55-140,worldH*.56-70,280,46,12);ctx.fill();ctx.fillStyle="#e0f2fe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("DEFEND THE RESCUE BOAT",worldW*.55,worldH*.56-40);}
    }else if(storyLevel === 49){
      for(const water of (snap.waterZones||[])){if(!visible(water.x,water.y,Math.max(water.rx||0,water.ry||0)+80))continue;ctx.fillStyle="rgba(20,83,45,.56)";ctx.beginPath();ctx.ellipse(water.x,water.y,Number(water.rx||180)*.28,Number(water.ry||90)*.46,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#4ade80";ctx.lineWidth=5;ctx.stroke();}if(visible(worldW*.54,worldH*.51,420)){ctx.fillStyle="rgba(67,20,7,.95)";roundRect(ctx,worldW*.54-145,worldH*.51-72,290,48,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("RIVER DELTA PACK • 11 TIGERS",worldW*.54,worldH*.51-41);}
    }else if(storyLevel === 50){
      const boss=(snap.tigers||[]).find((row)=>row.id==="s50_giant_river_tiger")||snap.boss||{x:worldW*.59,y:worldH*.55};if(visible(boss.x,boss.y,480)){ctx.fillStyle="rgba(8,47,73,.27)";ctx.beginPath();ctx.arc(boss.x,boss.y,340,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#22d3ee";ctx.lineWidth=11;ctx.setLineDash([24,16]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(8,47,73,.96)";roundRect(ctx,boss.x-150,boss.y-92,300,50,13);ctx.fill();ctx.strokeStyle="#a5f3fc";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ecfeff";ctx.font="950 19px system-ui";ctx.textAlign="center";ctx.fillText("GIANT RIVER TIGER",boss.x,boss.y-59);}
    }else if(storyLevel === 52){
      if(visible(worldW*.54,worldH*.48,420)){ctx.fillStyle="rgba(51,65,85,.96)";roundRect(ctx,worldW*.54-132,worldH*.48-70,264,48,12);ctx.fill();ctx.strokeStyle="#fca5a5";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fee2e2";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("CLIFFSIDE ATTACK",worldW*.54,worldH*.48-39);}
    }else if(storyLevel === 53){
      const tiger=(snap.tigers||[]).find((row)=>row.id==="s53_silverpeak")||{x:worldW*.56,y:worldH*.50};if(visible(tiger.x,tiger.y,370)){drawResearchBeacon(ctx,tiger.x,tiger.y,1.35);ctx.fillStyle="rgba(30,41,59,.96)";roundRect(ctx,tiger.x-145,tiger.y-165,290,48,12);ctx.fill();ctx.strokeStyle="#c4b5fd";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ede9fe";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("SILVERPEAK • LIVE CAPTURE",tiger.x,tiger.y-133);}
    }else if(storyLevel === 54){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#fde68a";ctx.lineWidth=8;ctx.setLineDash([18,12]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.55,worldH*.49,390)){ctx.fillStyle="rgba(120,53,15,.95)";roundRect(ctx,worldW*.55-125,worldH*.49-65,250,46,12);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("CLIMBER DESCENT ROUTE",worldW*.55,worldH*.49-35);}
    }else if(storyLevel === 55){
      for(const checkpoint of (snap.checkpoints||[])){if(visible(checkpoint.x,checkpoint.y,130))drawVillageBarricade(ctx,checkpoint.x,checkpoint.y,0);}if(visible(worldW*.54,worldH*.50,400)){ctx.fillStyle="rgba(69,10,10,.95)";roundRect(ctx,worldW*.54-140,worldH*.50-70,280,48,12);ctx.fill();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("MOUNTAIN ROAD PACK",worldW*.54,worldH*.50-39);}
    }else if(storyLevel === 56){
      const points=snap.checkpoints||[],done=snap.checkpointCompletedIds||[],index=Math.min(done.length,Math.max(0,points.length-1)),caravan=points[index]||{x:worldW*.5,y:worldH*.42};if(visible(caravan.x,caravan.y,170))drawConvoyTruck(ctx,caravan.x,caravan.y,0,"#b45309",false);if(visible(worldW*.50,worldH*.50,380)){ctx.fillStyle="rgba(69,26,3,.95)";roundRect(ctx,worldW*.50-125,worldH*.50-70,250,46,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("CANYON CARAVAN",worldW*.50,worldH*.50-40);}
    }else if(storyLevel === 57){
      for(const checkpoint of (snap.checkpoints||[])){if(!visible(checkpoint.x,checkpoint.y,170))continue;ctx.strokeStyle="#fef08a";ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(checkpoint.x,checkpoint.y+35);ctx.lineTo(checkpoint.x,checkpoint.y-52);ctx.stroke();ctx.fillStyle="#facc15";ctx.beginPath();ctx.arc(checkpoint.x,checkpoint.y-58,13,0,Math.PI*2);ctx.fill();ctx.shadowColor="#fde047";ctx.shadowBlur=32;ctx.beginPath();ctx.arc(checkpoint.x,checkpoint.y-58,8,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}if(visible(worldW*.54,worldH*.48,390)){ctx.fillStyle="rgba(51,65,85,.96)";roundRect(ctx,worldW*.54-135,worldH*.48-70,270,48,12);ctx.fill();ctx.fillStyle="#f8fafc";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("WHITEOUT • FOLLOW BEACONS",worldW*.54,worldH*.48-39);}
    }else if(storyLevel === 58){
      if(visible(worldW*.56,worldH*.50,390)){ctx.fillStyle="rgba(8,47,73,.96)";roundRect(ctx,worldW*.56-140,worldH*.50-72,280,48,12);ctx.fill();ctx.fillStyle="#e0f2fe";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("PROTECT MOUNTAIN RESCUE LZ",worldW*.56,worldH*.50-41);}
    }else if(storyLevel === 59){
      for(const [xp,yp,r] of [[.22,.27,165],[.45,.48,230],[.69,.29,180],[.78,.66,210]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,r+70))continue;ctx.fillStyle="rgba(127,29,29,.18)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=7;ctx.setLineDash([20,14]);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.54,worldH*.50,420)){ctx.fillStyle="rgba(69,10,10,.96)";roundRect(ctx,worldW*.54-150,worldH*.50-72,300,48,12);ctx.fill();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("MOUNTAIN SWARM • 12 TIGERS",worldW*.54,worldH*.50-41);}
    }else if(storyLevel === 60){
      const boss=(snap.tigers||[]).find((row)=>row.id==="s60_mountain_alpha")||snap.boss||{x:worldW*.59,y:worldH*.54};if(visible(boss.x,boss.y,500)){ctx.fillStyle="rgba(30,41,59,.28)";ctx.beginPath();ctx.arc(boss.x,boss.y,355,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#c4b5fd";ctx.lineWidth=11;ctx.setLineDash([24,16]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(30,27,75,.96)";roundRect(ctx,boss.x-150,boss.y-96,300,52,13);ctx.fill();ctx.strokeStyle="#ddd6fe";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#f5f3ff";ctx.font="950 19px system-ui";ctx.textAlign="center";ctx.fillText("MOUNTAIN ALPHA TIGER",boss.x,boss.y-62);}
    }else if(storyLevel === 61){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#34d399";ctx.lineWidth=9;ctx.setLineDash([20,13]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,180))drawResearchBeacon(ctx,point.x,point.y,1.15);}if(visible(worldW*.54,worldH*.48,390)){ctx.fillStyle="rgba(6,78,59,.96)";roundRect(ctx,worldW*.54-148,worldH*.48-68,296,48,12);ctx.fill();ctx.strokeStyle="#6ee7b7";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("DEEP RESEARCH EXPEDITION",worldW*.54,worldH*.48-37);}
    }else if(storyLevel === 62){
      for(const checkpoint of (snap.checkpoints||[])){if(visible(checkpoint.x,checkpoint.y,190))drawDenCave(ctx,checkpoint.x,checkpoint.y,1.28);}if(visible(worldW*.54,worldH*.49,410)){ctx.fillStyle="rgba(41,37,36,.96)";roundRect(ctx,worldW*.54-145,worldH*.49-74,290,48,12);ctx.fill();ctx.strokeStyle="#fbbf24";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fef3c7";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("FOUR GUARDED CAVE ENTRANCES",worldW*.54,worldH*.49-43);}
    }else if(storyLevel === 63){
      for(const tiger of (snap.tigers||[]).filter((row)=>String(row.id||"").startsWith("s63_sample_"))){if(visible(tiger.x,tiger.y,190))drawResearchBeacon(ctx,tiger.x,tiger.y,1.08);}if(visible(worldW*.54,worldH*.48,400)){ctx.fillStyle="rgba(8,47,73,.96)";roundRect(ctx,worldW*.54-150,worldH*.48-72,300,48,12);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#cffafe";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("FOUR LIVE CAPTURES REQUIRED",worldW*.54,worldH*.48-41);}
    }else if(storyLevel === 64){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#fde68a";ctx.lineWidth=12;ctx.setLineDash([24,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,185))drawDenCave(ctx,point.x,point.y,1.18);}if(visible(worldW*.54,worldH*.50,390)){ctx.fillStyle="rgba(69,26,3,.96)";roundRect(ctx,worldW*.54-132,worldH*.50-72,264,48,12);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 17px system-ui";ctx.textAlign="center";ctx.fillText("CAVE TUNNEL ESCORT",worldW*.54,worldH*.50-41);}
    }else if(storyLevel === 65){
      for(const [xp,yp,r] of [[.20,.27,180],[.43,.48,245],[.67,.30,195],[.79,.67,225]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,r+70))continue;ctx.fillStyle="rgba(124,45,18,.19)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb923c";ctx.lineWidth=8;ctx.setLineDash([22,15]);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.54,worldH*.50,420)){ctx.fillStyle="rgba(67,20,7,.96)";roundRect(ctx,worldW*.54-155,worldH*.50-74,310,50,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("MASSIVE TERRITORY PACK • 13",worldW*.54,worldH*.50-42);}
    }else if(storyLevel === 66){
      for(const checkpoint of (snap.checkpoints||[])){if(visible(checkpoint.x,checkpoint.y,180)){drawLastStandFort(ctx,checkpoint.x,checkpoint.y,1.05);drawVillageBarricade(ctx,checkpoint.x,checkpoint.y+82,0);}}if(visible(worldW*.54,worldH*.49,410)){ctx.fillStyle="rgba(30,41,59,.96)";roundRect(ctx,worldW*.54-148,worldH*.49-76,296,50,12);ctx.fill();ctx.strokeStyle="#86efac";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#dcfce7";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("TEMPORARY BASE DEFENSE",worldW*.54,worldH*.49-44);}
    }else if(storyLevel === 67){
      for(const checkpoint of (snap.checkpoints||[])){if(!visible(checkpoint.x,checkpoint.y,180))continue;ctx.strokeStyle="#fef08a";ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(checkpoint.x,checkpoint.y+38);ctx.lineTo(checkpoint.x,checkpoint.y-58);ctx.stroke();ctx.fillStyle="#fde047";ctx.shadowColor="#fde047";ctx.shadowBlur=38;ctx.beginPath();ctx.arc(checkpoint.x,checkpoint.y-64,14,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}if(visible(worldW*.54,worldH*.48,410)){ctx.fillStyle="rgba(15,23,42,.96)";roundRect(ctx,worldW*.54-145,worldH*.48-72,290,48,12);ctx.fill();ctx.strokeStyle="#818cf8";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#e0e7ff";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("NIGHT STALKER AMBUSH",worldW*.54,worldH*.48-41);}
    }else if(storyLevel === 68){
      for(const checkpoint of (snap.checkpoints||[])){if(visible(checkpoint.x,checkpoint.y,190))drawResearchBeacon(ctx,checkpoint.x,checkpoint.y,1.3);}const labX=worldW*.54,labY=worldH*.49;if(visible(labX,labY,200))drawFieldClinic(ctx,labX,labY+135,1.15);if(visible(labX,labY,420)){ctx.fillStyle="rgba(8,47,73,.96)";roundRect(ctx,labX-158,labY-76,316,50,12);ctx.fill();ctx.strokeStyle="#22d3ee";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#cffafe";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("PROTECT RESEARCH EQUIPMENT",labX,labY-44);}
    }else if(storyLevel === 69){
      for(const [xp,yp,size] of [[.17,.22,1.1],[.34,.42,1.2],[.55,.25,1.05],[.73,.48,1.25],[.44,.70,1.12],[.84,.67,1.2]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,130))drawBloodTrailMarker(ctx,x,y,size,"EXTREME");}if(visible(worldW*.54,worldH*.50,440)){ctx.fillStyle="rgba(127,29,29,.25)";ctx.beginPath();ctx.arc(worldW*.54,worldH*.50,320,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#ef4444";ctx.lineWidth=10;ctx.setLineDash([24,14]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.97)";roundRect(ctx,worldW*.54-165,worldH*.50-78,330,50,12);ctx.fill();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("EXTREME AGGRESSION • 14 TIGERS",worldW*.54,worldH*.50-46);}
    }else if(storyLevel === 70){
      const boss=(snap.tigers||[]).find((row)=>row.id==="s70_legendary_blood_tiger")||snap.boss||{x:worldW*.59,y:worldH*.54};if(visible(boss.x,boss.y,520)){for(const [dx,dy,size] of [[-260,-120,1.25],[245,-100,1.2],[-210,180,1.05],[230,190,1.12]])drawDenCave(ctx,boss.x+dx,boss.y+dy,size);ctx.fillStyle="rgba(127,29,29,.34)";ctx.beginPath();ctx.arc(boss.x,boss.y,375,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=12;ctx.setLineDash([26,15]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.98)";roundRect(ctx,boss.x-175,boss.y-102,350,54,13);ctx.fill();ctx.strokeStyle="#fecdd3";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fff1f2";ctx.font="950 19px system-ui";ctx.textAlign="center";ctx.fillText("LEGENDARY BLOOD TIGER",boss.x,boss.y-67);}
    }else if(storyLevel === 71){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#facc15";ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,175))drawVillageBarricade(ctx,point.x,point.y,0);}if(visible(worldW*.54,worldH*.48,400)){ctx.fillStyle="rgba(69,26,3,.96)";roundRect(ctx,worldW*.54-160,worldH*.48-72,320,50,12);ctx.fill();ctx.strokeStyle="#fde047";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fef9c3";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("JUNGLE CENTER EVACUATION",worldW*.54,worldH*.48-40);}
    }else if(storyLevel === 72){
      const cx=worldW*.53,cy=worldH*.49;for(const [dx,dy] of [[-290,0],[290,0],[0,-220],[0,220],[-205,-160],[205,160]]){if(visible(cx+dx,cy+dy,120))drawBloodTrailMarker(ctx,cx+dx,cy+dy,1.05,"AMBUSH");}if(visible(cx,cy,430)){ctx.strokeStyle="#fb7185";ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.arc(cx,cy,330,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.97)";roundRect(ctx,cx-174,cy-74,348,50,12);ctx.fill();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("ALL-DIRECTIONS RESCUE AMBUSH",cx,cy-42);}
    }else if(storyLevel === 73){
      for(const tiger of (snap.tigers||[]).filter((row)=>row.id==="s73_razorclaw"||row.id==="s73_shadowfang")){if(visible(tiger.x,tiger.y,200))drawResearchBeacon(ctx,tiger.x,tiger.y,1.22);}if(visible(worldW*.54,worldH*.48,410)){ctx.fillStyle="rgba(49,46,129,.96)";roundRect(ctx,worldW*.54-158,worldH*.48-74,316,50,12);ctx.fill();ctx.strokeStyle="#a5b4fc";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#eef2ff";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("CAPTURE BOTH ELITE HUNTERS",worldW*.54,worldH*.48-42);}
    }else if(storyLevel === 74){
      const points=snap.checkpoints||[],done=snap.checkpointCompletedIds||[],index=Math.min(done.length,Math.max(0,points.length-1)),caravan=points[index]||{x:worldW*.32,y:worldH*.44};if(points.length>1){ctx.strokeStyle="#fbbf24";ctx.lineWidth=9;ctx.setLineDash([24,15]);ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const point of points.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}if(visible(caravan.x,caravan.y,180))drawConvoyTruck(ctx,caravan.x,caravan.y,0,"#b45309",false);if(visible(worldW*.54,worldH*.49,410)){ctx.fillStyle="rgba(69,26,3,.96)";roundRect(ctx,worldW*.54-154,worldH*.49-74,308,50,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("DANGEROUS JUNGLE CARAVAN",worldW*.54,worldH*.49-42);}
    }else if(storyLevel === 75){
      for(const [xp,yp,r] of [[.18,.25,185],[.40,.48,245],[.65,.28,200],[.80,.66,230]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,r+70))continue;ctx.fillStyle="rgba(146,64,14,.20)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#f97316";ctx.lineWidth=9;ctx.setLineDash([22,14]);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.54,worldH*.50,430)){ctx.fillStyle="rgba(67,20,7,.97)";roundRect(ctx,worldW*.54-160,worldH*.50-76,320,50,12);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("TIGER KING SWARM • 15",worldW*.54,worldH*.50-44);}
    }else if(storyLevel === 76){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#60a5fa";ctx.lineWidth=9;ctx.setLineDash([20,13]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,180))drawLastStandFort(ctx,point.x,point.y,1.0);}if(visible(worldW*.54,worldH*.48,400)){ctx.fillStyle="rgba(30,58,138,.96)";roundRect(ctx,worldW*.54-144,worldH*.48-72,288,50,12);ctx.fill();ctx.strokeStyle="#93c5fd";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#dbeafe";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("RESCUE THE LOST PATROL",worldW*.54,worldH*.48-40);}
    }else if(storyLevel === 77){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#4ade80";ctx.lineWidth=11;ctx.setLineDash([24,15]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,180))drawVillageBarricade(ctx,point.x,point.y,0);}if(visible(worldW*.54,worldH*.49,410)){ctx.fillStyle="rgba(20,83,45,.97)";roundRect(ctx,worldW*.54-160,worldH*.49-74,320,50,12);ctx.fill();ctx.strokeStyle="#86efac";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#dcfce7";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("FINAL VILLAGER EVACUATION",worldW*.54,worldH*.49-42);}
    }else if(storyLevel === 78){
      const cx=worldW*.54,cy=worldH*.50;for(const [xp,yp,size] of [[.16,.22,1.0],[.31,.68,1.12],[.55,.25,1.0],[.76,.65,1.18],[.86,.31,1.05]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,130))drawBloodTrailMarker(ctx,x,y,size,"KING");}if(visible(cx,cy,460)){ctx.fillStyle="rgba(127,29,29,.30)";ctx.beginPath();ctx.arc(cx,cy,360,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#ef4444";ctx.lineWidth=11;ctx.setLineDash([25,15]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(69,10,10,.98)";roundRect(ctx,cx-174,cy-80,348,52,12);ctx.fill();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("MASSIVE AMBUSH • 16 TIGERS",cx,cy-47);}
    }else if(storyLevel === 79){
      for(const checkpoint of (snap.checkpoints||[])){if(!visible(checkpoint.x,checkpoint.y,190))continue;drawResearchBeacon(ctx,checkpoint.x,checkpoint.y,1.20);drawVillageBarricade(ctx,checkpoint.x,checkpoint.y+90,0);}if(visible(worldW*.54,worldH*.49,430)){ctx.fillStyle="rgba(30,41,59,.97)";roundRect(ctx,worldW*.54-170,worldH*.49-76,340,52,12);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fef9c3";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("PREPARE FOR THE TIGER KING",worldW*.54,worldH*.49-43);}
    }else if(storyLevel === 80){
      const boss=(snap.tigers||[]).find((row)=>row.id==="s80_tiger_king")||snap.boss||{x:worldW*.59,y:worldH*.54};if(visible(boss.x,boss.y,550)){for(const [dx,dy,size] of [[-290,-135,1.35],[275,-120,1.3],[-245,210,1.15],[255,205,1.2]])drawDenCave(ctx,boss.x+dx,boss.y+dy,size);ctx.fillStyle="rgba(120,53,15,.38)";ctx.beginPath();ctx.arc(boss.x,boss.y,405,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=14;ctx.setLineDash([28,16]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(66,32,6,.99)";roundRect(ctx,boss.x-185,boss.y-108,370,58,14);ctx.fill();ctx.strokeStyle="#fde68a";ctx.lineWidth=5;ctx.stroke();ctx.fillStyle="#fef3c7";ctx.font="950 21px system-ui";ctx.textAlign="center";ctx.fillText("THE TIGER KING",boss.x,boss.y-70);}
    }else if(storyLevel === 81){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#34d399";ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,190))drawResearchBeacon(ctx,point.x,point.y,1.18);}if(visible(worldW*.54,worldH*.48,420)){ctx.fillStyle="rgba(6,78,59,.97)";roundRect(ctx,worldW*.54-170,worldH*.48-74,340,50,12);ctx.fill();ctx.strokeStyle="#6ee7b7";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("HIDDEN JUNGLE RESEARCH ROUTE",worldW*.54,worldH*.48-42);}
    }else if(storyLevel === 82){
      for(const [xp,yp,label] of [[.20,.26,"RARE HABITAT"],[.44,.62,"TRACKING SITE"],[.68,.28,"RARE HABITAT"],[.82,.66,"OBSERVATION"]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,180))continue;drawResearchBeacon(ctx,x,y,1.05);ctx.fillStyle="rgba(49,46,129,.92)";roundRect(ctx,x-76,y-112,152,30,9);ctx.fill();ctx.fillStyle="#e0e7ff";ctx.font="950 11px system-ui";ctx.textAlign="center";ctx.fillText(label,x,y-92);}if(visible(worldW*.54,worldH*.48,420)){ctx.fillStyle="rgba(30,41,59,.97)";roundRect(ctx,worldW*.54-145,worldH*.48-74,290,50,12);ctx.fill();ctx.strokeStyle="#a5b4fc";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#eef2ff";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("RARE TIGER HABITATS",worldW*.54,worldH*.48-42);}
    }else if(storyLevel === 83){
      const target=(snap.tigers||[]).find((row)=>row.id==="s83_shadeclaw")||{x:worldW*.55,y:worldH*.48};if(visible(target.x,target.y,240))drawResearchBeacon(ctx,target.x,target.y,1.35);if(visible(worldW*.54,worldH*.48,430)){ctx.fillStyle="rgba(49,46,129,.97)";roundRect(ctx,worldW*.54-168,worldH*.48-82,336,54,13);ctx.fill();ctx.strokeStyle="#c4b5fd";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#f5f3ff";ctx.font="950 19px system-ui";ctx.textAlign="center";ctx.fillText("CAPTURE SHADECLAW ALIVE",worldW*.54,worldH*.48-47);}
    }else if(storyLevel === 84){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#a3e635";ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,230))drawAncientRuin(ctx,point.x,point.y,1.12,"SAFE RUINS ROUTE");}if(visible(worldW*.54,worldH*.48,430)){ctx.fillStyle="rgba(54,83,20,.97)";roundRect(ctx,worldW*.54-150,worldH*.48-78,300,50,12);ctx.fill();ctx.strokeStyle="#bef264";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ecfccb";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("ANCIENT RUINS ESCORT",worldW*.54,worldH*.48-46);}
    }else if(storyLevel === 85){
      for(const checkpoint of (snap.checkpoints||[])){if(visible(checkpoint.x,checkpoint.y,230))drawAncientRuin(ctx,checkpoint.x,checkpoint.y,1.18,"GUARDED SECTOR");}if(visible(worldW*.54,worldH*.49,450)){ctx.fillStyle="rgba(63,34,13,.97)";roundRect(ctx,worldW*.54-172,worldH*.49-80,344,52,13);ctx.fill();ctx.strokeStyle="#fbbf24";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fef3c7";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("RUINS GUARDIAN PACK • 12",worldW*.54,worldH*.49-47);}
    }else if(storyLevel === 86){
      for(const checkpoint of (snap.checkpoints||[])){if(!visible(checkpoint.x,checkpoint.y,220))continue;drawAncientRuin(ctx,checkpoint.x,checkpoint.y,1.0,"ACTIVE DIG SITE");drawResearchBeacon(ctx,checkpoint.x+95,checkpoint.y-55,.72);}if(visible(worldW*.54,worldH*.49,450)){ctx.fillStyle="rgba(8,47,73,.97)";roundRect(ctx,worldW*.54-174,worldH*.49-82,348,52,13);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#cffafe";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("PROTECT THE EXCAVATION TEAM",worldW*.54,worldH*.49-49);}
    }else if(storyLevel === 87){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#7dd3fc";ctx.lineWidth=10;ctx.setLineDash([22,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const point of route.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();ctx.setLineDash([]);}for(const point of route){if(visible(point.x,point.y,180))drawVillageBarricade(ctx,point.x,point.y,0);}if(visible(worldW*.54,worldH*.49,440)){ctx.fillStyle="rgba(8,47,73,.97)";roundRect(ctx,worldW*.54-168,worldH*.49-78,336,50,12);ctx.fill();ctx.strokeStyle="#7dd3fc";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("HIDDEN JUNGLE AIR EVAC",worldW*.54,worldH*.49-46);}
    }else if(storyLevel === 88){
      for(const [xp,yp,r] of [[.18,.25,190],[.40,.48,250],[.64,.27,205],[.81,.66,235]]){const x=worldW*xp,y=worldH*yp;if(!visible(x,y,r+80))continue;ctx.fillStyle="rgba(127,29,29,.24)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=10;ctx.setLineDash([24,14]);ctx.stroke();ctx.setLineDash([]);}if(visible(worldW*.54,worldH*.50,460)){ctx.fillStyle="rgba(69,10,10,.98)";roundRect(ctx,worldW*.54-182,worldH*.50-82,364,54,13);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ffe4e6";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("EXTREME AGGRESSION • 16 TIGERS",worldW*.54,worldH*.50-48);}
    }else if(storyLevel === 89){
      for(const checkpoint of (snap.checkpoints||[])){if(!visible(checkpoint.x,checkpoint.y,210))continue;drawResearchBeacon(ctx,checkpoint.x,checkpoint.y,1.22);drawAncientRuin(ctx,checkpoint.x,checkpoint.y+105,.72,"PHANTOM PREP");}if(visible(worldW*.54,worldH*.49,460)){ctx.fillStyle="rgba(30,41,59,.98)";roundRect(ctx,worldW*.54-184,worldH*.49-82,368,54,13);ctx.fill();ctx.strokeStyle="#c4b5fd";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#f5f3ff";ctx.font="950 18px system-ui";ctx.textAlign="center";ctx.fillText("PREPARE FOR THE PHANTOM TIGER",worldW*.54,worldH*.49-48);}
    }else if(storyLevel === 90){
      const boss=(snap.tigers||[]).find((row)=>row.id==="s90_phantom_tiger")||snap.boss||{x:worldW*.59,y:worldH*.54};if(visible(boss.x,boss.y,590)){for(const [dx,dy,size] of [[-300,-145,1.3],[290,-130,1.25],[-250,225,1.15],[265,215,1.18]])drawAncientRuin(ctx,boss.x+dx,boss.y+dy,size,"PHANTOM TEMPLE");ctx.fillStyle="rgba(49,46,129,.30)";ctx.beginPath();ctx.arc(boss.x,boss.y,430,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#c4b5fd";ctx.lineWidth=14;ctx.setLineDash([28,16]);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(30,27,75,.99)";roundRect(ctx,boss.x-190,boss.y-112,380,60,14);ctx.fill();ctx.strokeStyle="#e0e7ff";ctx.lineWidth=5;ctx.stroke();ctx.fillStyle="#f5f3ff";ctx.font="950 22px system-ui";ctx.textAlign="center";ctx.fillText("THE PHANTOM TIGER",boss.x,boss.y-73);}
    }else if(storyLevel === 91){
      const route=snap.checkpoints||[];if(route.length>1){ctx.strokeStyle="#4ade80";ctx.lineWidth=11;ctx.setLineDash([24,14]);ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);for(const p of route.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);}for(const p of route){if(visible(p.x,p.y,220))drawAncientRuin(ctx,p.x,p.y,1,"EVAC ROUTE");}drawMissionBanner(ctx,worldW*.54,worldH*.48,"JUNGLE CORE EVACUATION","#86efac","#14532d");
    }else if(storyLevel === 92){
      for(const [xp,yp,r] of [[.18,.24,195],[.39,.52,255],[.66,.27,210],[.82,.67,240]])drawDangerTerritory(ctx,worldW*xp,worldH*yp,r,visible);drawMissionBanner(ctx,worldW*.54,worldH*.50,"ANCIENT AGGRESSION • 18 TIGERS","#fda4af","#450a0a");
    }else if(storyLevel === 93){
      const target=(snap.tigers||[]).find((row)=>row.id==="s93_guardian_tiger")||{x:worldW*.55,y:worldH*.49};if(visible(target.x,target.y,260)){drawResearchBeacon(ctx,target.x,target.y,1.42);drawAncientRuin(ctx,target.x,target.y+150,1,"GUARDIAN SHRINE");}drawMissionBanner(ctx,worldW*.54,worldH*.48,"CAPTURE THE GUARDIAN ALIVE","#bef264","#365314");
    }else if(storyLevel === 94){
      const points=snap.checkpoints||[],done=snap.checkpointCompletedIds||[],index=Math.min(done.length,Math.max(0,points.length-1)),truck=points[index]||{x:worldW*.30,y:worldH*.43};drawCheckpointRoute(ctx,points,"#facc15");if(visible(truck.x,truck.y,190))drawConvoyTruck(ctx,truck.x,truck.y,0,"#15803d",false);drawMissionBanner(ctx,worldW*.54,worldH*.49,"ANCIENT JUNGLE CONVOY","#fde68a","#451a03");
    }else if(storyLevel === 95){
      drawDangerTerritory(ctx,worldW*.54,worldH*.50,380,visible);drawMissionBanner(ctx,worldW*.54,worldH*.50,"MASSIVE ANCIENT ASSAULT • 18","#fda4af","#450a0a");
    }else if(storyLevel === 96){
      const route=snap.checkpoints||[];drawCheckpointRoute(ctx,route,"#60a5fa");for(const p of route){if(visible(p.x,p.y,190))drawLastStandFort(ctx,p.x,p.y,1.08);}drawMissionBanner(ctx,worldW*.54,worldH*.48,"RESCUE THE TRAPPED SOLDIERS","#93c5fd","#1e3a8a");
    }else if(storyLevel === 97){
      for(const p of snap.checkpoints||[]){
        if(!visible(p.x,p.y,190))continue;
        drawResearchBeacon(ctx,p.x,p.y,1.05);drawVillageBarricade(ctx,p.x,p.y+78,0);
      }
      drawMissionBanner(ctx,worldW*.54,worldH*.49,"FINAL HELICOPTER DEFENSE","#7dd3fc","#083344");
    }else if(storyLevel === 98){
      for(const [xp,yp] of [[.17,.22],[.31,.68],[.54,.25],[.77,.65],[.86,.31]]){const x=worldW*xp,y=worldH*yp;if(visible(x,y,140))drawBloodTrailMarker(ctx,x,y,1.12,"SWARM");}drawDangerTerritory(ctx,worldW*.54,worldH*.50,390,visible);drawMissionBanner(ctx,worldW*.54,worldH*.50,"FINAL TIGER SWARM • 18","#fda4af","#450a0a");
    }else if(storyLevel === 99){
      for(const p of (snap.checkpoints||[])){if(visible(p.x,p.y,240))drawAncientRuin(ctx,p.x,p.y,1.22,"GUARDIAN SEAL");}drawMissionBanner(ctx,worldW*.54,worldH*.49,"ACTIVATE FOUR GUARDIAN SEALS","#fde047","#365314");
    }else if(storyLevel === 100){
      const boss=(snap.tigers||[]).find((row)=>row.id==="s100_ancient_tiger")||snap.boss||{x:worldW*.59,y:worldH*.54};if(visible(boss.x,boss.y,640)){for(const [dx,dy,size] of [[-320,-155,1.45],[310,-140,1.4],[-265,240,1.28],[285,230,1.32]])drawAncientRuin(ctx,boss.x+dx,boss.y+dy,size,"ANCIENT TEMPLE");ctx.fillStyle="rgba(113,63,18,.40)";ctx.beginPath();ctx.arc(boss.x,boss.y,455,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=16;ctx.setLineDash([30,16]);ctx.stroke();ctx.setLineDash([]);}drawMissionBanner(ctx,boss.x,boss.y-35,"THE ANCIENT TIGER","#fef08a","#422006");
    }

    }
    if((mountainPad||storyPad)&&visible(snap.extraction.x,snap.extraction.y,180)){
      battlefield.drawHelicopterPad(ctx,snap.extraction);
    }
    if(snap.expedition?.scene?.kind==='corridor')drawWildlifeCorridor(ctx,snap,visible,Date.now());
    else if(snap.expedition?.scene?.kind==='mountain')drawMountainSOS(ctx,snap,visible,landingFrame);
    else if(snap.expedition?.scene)drawFloodedVillage(ctx,snap,visible);
    for(const fire of (snap.fireZones || [])){
      if(!visible(fire.x,fire.y,Number(fire.r||180)+80)) continue;
      const pulse=.78+Math.sin(Number(snap.serverNow||Date.now())/190+String(fire.id||"").length)*.14;
      ctx.fillStyle=`rgba(239,68,68,${.17*pulse})`;ctx.beginPath();ctx.arc(fire.x,fire.y,Number(fire.r||180),0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fb923c";ctx.lineWidth=7;ctx.setLineDash([16,10]);ctx.stroke();ctx.setLineDash([]);
      for(let flame=0;flame<5;flame++){const angle=(Math.PI*2*flame)/5,fx=fire.x+Math.cos(angle)*Number(fire.r||180)*.45,fy=fire.y+Math.sin(angle)*Number(fire.r||180)*.30;ctx.fillStyle=flame%2?"#facc15":"#f97316";ctx.beginPath();ctx.moveTo(fx,fy-34*pulse);ctx.quadraticCurveTo(fx+24,fy,fx,fy+28);ctx.quadraticCurveTo(fx-24,fy,fx,fy-34*pulse);ctx.fill();}
      ctx.fillStyle="rgba(69,10,10,.94)";roundRect(ctx,fire.x-92,fire.y-Number(fire.r||180)-48,184,36,10);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(`${fire.label} • DAMAGE`,fire.x,fire.y-Number(fire.r||180)-24);
    }

    for(const checkpoint of (snap.checkpoints || [])){
      if(!visible(checkpoint.x,checkpoint.y,160)) continue;
      const completed=(snap.checkpointCompletedIds||[]).includes(checkpoint.id);
      const playerReady=(snap.players||[]).filter((player)=>(player.checkpointIds||[]).includes(checkpoint.id)).length;
      ctx.fillStyle=completed?"rgba(34,197,94,.25)":"rgba(59,130,246,.19)";ctx.strokeStyle=completed?"#4ade80":"#60a5fa";ctx.lineWidth=7;ctx.setLineDash([18,12]);ctx.beginPath();ctx.arc(checkpoint.x,checkpoint.y,Number(checkpoint.r||120),0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
      if(snap.expedition&&['exp_clinic_power','exp_triage'].includes(checkpoint.id)){
        drawStoryBuilding(ctx,checkpoint.x-82,checkpoint.y-168,164,86,'#557a74');
        ctx.fillStyle=completed||snap.expedition.stage===2?'#82fbd1':'#e9ae62';
        ctx.fillRect(checkpoint.x-8,checkpoint.y-73,16,5);
      }
      ctx.fillStyle="rgba(2,6,23,.88)";roundRect(ctx,checkpoint.x-120,checkpoint.y-58,240,38,10);ctx.fill();ctx.fillStyle=completed?"#dcfce7":"#dbeafe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${completed?"CHECKPOINT SAVED":checkpoint.label}${checkpoint.manual?"":` • ${playerReady}/${snap.mission.playerCount||2}`}`,checkpoint.x,checkpoint.y-33);
    }

    if(visible(baseX,baseY,260)){
      ctx.fillStyle="rgba(15,23,42,.86)";roundRect(ctx,baseX-118,baseY-112,236,78,16);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#cffafe";ctx.font="950 19px system-ui";ctx.textAlign="center";ctx.fillText("🛡️ BASE CAMP",baseX,baseY-82);ctx.font="800 13px system-ui";ctx.fillText("Respawn • Rally • Safe Start",baseX,baseY-57);
    }

    const consequence=snap.mission?.livingWorld;
    if(consequence?.districtId==="jungle_spine"){
      const bx=worldW*.54,by=worldH*.50,bridgeOpen=!!consequence.support?.bridgeOpen;
      if(visible(bx,by,250)){
        ctx.save();ctx.translate(bx,by);ctx.fillStyle=bridgeOpen?"rgba(120,83,45,.94)":"rgba(87,56,34,.88)";
        const planks=bridgeOpen?[-88,-58,-28,2,32,62,92]:[-88,-58,46,76,106];
        for(const x of planks){ctx.save();ctx.translate(x,Math.sin(x*.08)*7);ctx.rotate((bridgeOpen?0:(x<0?-.18:.18)));ctx.fillRect(-12,-82,24,164);ctx.restore();}
        ctx.strokeStyle=bridgeOpen?"#fde68a":"#fb7185";ctx.lineWidth=5;ctx.setLineDash([16,10]);ctx.beginPath();ctx.moveTo(-125,-100);ctx.lineTo(125,-100);ctx.moveTo(-125,100);ctx.lineTo(125,100);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle="rgba(2,6,23,.92)";roundRect(ctx,-116,-144,232,34,9);ctx.fill();ctx.fillStyle=bridgeOpen?"#dcfce7":"#ffe4e6";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(bridgeOpen?"COMMUNITY BRIDGE • OPEN":"BROKEN BRIDGE • ROUTE SLOW",0,-121);ctx.restore();
      }
      if(consequence.support?.safeRoute&&snap.settlementSupport&&snap.extraction){ctx.strokeStyle="rgba(74,222,128,.62)";ctx.lineWidth=9;ctx.setLineDash([22,15]);ctx.beginPath();ctx.moveTo(snap.settlementSupport.x,snap.settlementSupport.y);ctx.lineTo(worldW*.54,worldH*.50);ctx.lineTo(snap.extraction.x,snap.extraction.y);ctx.stroke();ctx.setLineDash([]);}
    }
    if(consequence?.districtId==="iron_roar"){
      const ix=worldW*.55,iy=worldH*.48,powered=!!consequence.support?.powerGrid,fortified=!!consequence.support?.fortifiedGate;
      if(visible(ix,iy,280)){ctx.fillStyle=powered?"rgba(250,204,21,.18)":"rgba(239,68,68,.16)";ctx.strokeStyle=powered?"#fde047":"#fb7185";ctx.lineWidth=7;ctx.beginPath();ctx.arc(ix,iy,112,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=powered?"#ca8a04":"#475569";roundRect(ctx,ix-58,iy-48,116,96,12);ctx.fill();ctx.strokeStyle="#e2e8f0";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#0f172a";for(let n=-32;n<=32;n+=32)ctx.fillRect(ix+n-8,iy-23,16,46);ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,ix-130,iy-102,260,38,10);ctx.fill();ctx.fillStyle=powered?"#fef9c3":"#ffe4e6";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(powered?"IRON ROAR POWER GRID • ONLINE":"IRON ROAR BLACKOUT • ACTIVATE POWER",ix,iy-76);ctx.fillStyle=fortified?"#94a3b8":"#7f1d1d";ctx.fillRect(ix+150,iy-105,24,210);ctx.fillRect(ix+235,iy-105,24,210);ctx.strokeStyle=fortified?"#fbbf24":"#fb7185";ctx.lineWidth=8;ctx.setLineDash([18,10]);ctx.beginPath();ctx.moveTo(ix+174,iy);ctx.lineTo(ix+235,iy);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,ix+128,iy-148,154,30,9);ctx.fill();ctx.fillStyle=fortified?"#dcfce7":"#ffe4e6";ctx.font="950 10px system-ui";ctx.fillText(fortified?"RAIL GATE FORTIFIED":"RAIL GATE BREACHED",ix+205,iy-128);}
      if(consequence.support?.safeRoute&&snap.settlementSupport&&snap.extraction){ctx.strokeStyle="rgba(251,191,36,.72)";ctx.lineWidth=10;ctx.setLineDash([26,14]);ctx.beginPath();ctx.moveTo(snap.settlementSupport.x,snap.settlementSupport.y);ctx.lineTo(ix,iy);ctx.lineTo(snap.extraction.x,snap.extraction.y);ctx.stroke();ctx.setLineDash([]);}
    }
    if(consequence?.districtId==="bloodroot_passage"){
      const px=worldW*.54,py=worldH*.50,lit=!!consequence.support?.lanternNetwork,cleared=!!consequence.support?.safeRoute;
      ctx.strokeStyle=cleared?"rgba(196,181,253,.78)":"rgba(127,29,29,.64)";ctx.lineWidth=cleared?14:8;ctx.setLineDash(cleared?[24,14]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.17,worldH*.72);ctx.quadraticCurveTo(px,py-150,worldW*.86,worldH*.28);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const lx=worldW*(.28+i*.15),ly=worldH*(.66-i*.10);if(!visible(lx,ly,100))continue;ctx.strokeStyle="#78350f";ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(lx,ly);ctx.lineTo(lx,ly-52);ctx.stroke();ctx.fillStyle=lit?"#fde047":"#475569";ctx.shadowColor=lit?"#fbbf24":"transparent";ctx.shadowBlur=lit?24:0;ctx.beginPath();ctx.arc(lx,ly-60,14,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(px,py,260)){ctx.fillStyle="rgba(69,10,10,.92)";roundRect(ctx,px-150,py-70,300,44,12);ctx.fill();ctx.strokeStyle=lit?"#fde68a":"#fb7185";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle=lit?"#fef3c7":"#ffe4e6";ctx.font="950 14px system-ui";ctx.textAlign="center";ctx.fillText(`${lit?"LANTERNS ACTIVE":"DARK TRAIL"} • ${cleared?"PATH CLEARED":"PATH OVERGROWN"}`,px,py-42);}
    }
    if(consequence?.districtId==="amara_haven"){
      const hx=worldW*.55,hy=worldH*.48,beacons=!!consequence.support?.rescueBeacons,route=!!consequence.support?.caravanRoute,shelter=!!consequence.support?.childShelter;
      ctx.strokeStyle=route?"rgba(56,189,248,.78)":"rgba(248,113,113,.58)";ctx.lineWidth=route?14:8;ctx.setLineDash(route?[28,14]:[9,18]);ctx.beginPath();ctx.moveTo(worldW*.16,worldH*.72);ctx.quadraticCurveTo(hx,hy+120,worldW*.88,worldH*.32);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const bx=worldW*(.25+i*.17),by=worldH*(.68-i*.09);if(!visible(bx,by,100))continue;ctx.strokeStyle="#475569";ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx,by-52);ctx.stroke();ctx.fillStyle=beacons?"#38bdf8":"#475569";ctx.shadowColor=beacons?"#0ea5e9":"transparent";ctx.shadowBlur=beacons?24:0;ctx.beginPath();ctx.arc(bx,by-60,14,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(hx,hy,260)){ctx.fillStyle="rgba(7,36,58,.94)";roundRect(ctx,hx-168,hy-70,336,44,12);ctx.fill();ctx.strokeStyle=beacons?"#7dd3fc":"#fb7185";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${beacons?"RESCUE BEACONS ACTIVE":"BEACONS OFFLINE"} • ${shelter?"CHILD SHELTER OPEN":"SHELTER CLOSED"}`,hx,hy-42);}
    }
    if(consequence?.districtId==="crimson_hollow" || consequence?.districtId==="bloodfang_dominion" || consequence?.districtId==="royal_fang_citadel" || consequence?.districtId==="phantom_jungle_finale" || consequence?.districtId==="ancient_temple_finale"){
      const bloodfang=consequence?.districtId==="bloodfang_dominion";
      const royal=consequence?.districtId==="royal_fang_citadel";
      const phantom=consequence?.districtId==="phantom_jungle_finale";
      const temple=consequence?.districtId==="ancient_temple_finale";
      const cx=worldW*.55,cy=worldH*.49,calm=!!consequence.support?.calmingTowers,defense=!!consequence.support?.swarmDefenses,ward=!!consequence.support?.bossWard;
      ctx.fillStyle="rgba(127,29,29,.10)";ctx.strokeStyle=defense?"rgba(251,113,133,.82)":"rgba(127,29,29,.62)";ctx.lineWidth=defense?10:6;ctx.setLineDash(defense?[26,13]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.22,worldH*.30);ctx.lineTo(worldW*.80,worldH*.26);ctx.lineTo(worldW*.88,worldH*.73);ctx.lineTo(worldW*.27,worldH*.78);ctx.closePath();ctx.fill();ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<3;i++){const tx=worldW*(.32+i*.22),ty=worldH*(.36+i*.12);if(!visible(tx,ty,100))continue;ctx.fillStyle=calm?"#facc15":"#475569";ctx.shadowColor=calm?"#f59e0b":"transparent";ctx.shadowBlur=calm?22:0;ctx.fillRect(tx-9,ty-54,18,54);ctx.beginPath();ctx.arc(tx,ty-62,16,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(cx,cy,280)){ctx.fillStyle="rgba(69,10,10,.94)";roundRect(ctx,cx-225,cy-72,450,46,12);ctx.fill();ctx.strokeStyle=ward?"#facc15":"#fb7185";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle=ward?"#fef3c7":"#fee2e2";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${calm?(temple?"FINAL-SWARM SENSORS ACTIVE":(phantom?"EXTREME-PACK SENSORS ACTIVE":(royal?"ROYAL AMBUSH SENSORS ACTIVE":(bloodfang?"EQUIPMENT NETWORK ACTIVE":"CALMING TOWERS ACTIVE")))):(temple?"FINAL-SWARM SENSORS OFFLINE":(phantom?"EXTREME-PACK SENSORS OFFLINE":(royal?"AMBUSH SENSORS OFFLINE":(bloodfang?"EQUIPMENT NETWORK OFFLINE":"TOWERS OFFLINE"))))} • ${ward?(temple?"ANCIENT TIGER RAGE WARD ACTIVE":(phantom?"PHANTOM RAGE WARD ACTIVE":(royal?"TIGER KING RAGE WARD ACTIVE":(bloodfang?"LEGENDARY RAGE WARD ACTIVE":"BLOOD TIGER WARD ACTIVE")))):"RAGE WARD OFFLINE"}`,cx,cy-43);}
    }
    if(consequence?.districtId==="veil_canopy"){
      const vx=worldW*.55,vy=worldH*.49,beacons=!!consequence.support?.canopyBeacons,route=!!consequence.support?.protectedResearchRoute,lab=!!consequence.support?.veilLab;
      ctx.strokeStyle=route?"rgba(52,211,153,.82)":"rgba(120,53,15,.62)";ctx.lineWidth=route?14:8;ctx.setLineDash(route?[26,14]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.17,worldH*.73);ctx.quadraticCurveTo(vx,vy-145,worldW*.87,worldH*.29);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const bx=worldW*(.24+i*.18),by=worldH*(.67-i*.08);if(!visible(bx,by,100))continue;ctx.strokeStyle="#14532d";ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx,by-58);ctx.stroke();ctx.fillStyle=beacons?"#22d3ee":"#475569";ctx.shadowColor=beacons?"#06b6d4":"transparent";ctx.shadowBlur=beacons?25:0;ctx.beginPath();ctx.arc(bx,by-67,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(vx,vy,290)){ctx.fillStyle="rgba(2,44,34,.95)";roundRect(ctx,vx-190,vy-72,380,46,12);ctx.fill();ctx.strokeStyle=lab?"#67e8f9":"#6ee7b7";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${beacons?"CANOPY BEACONS ACTIVE":"BEACONS OFFLINE"} • ${lab?"VEIL FIELD LAB ONLINE":"FIELD LAB OFFLINE"}`,vx,vy-43);}
    }
    if(consequence?.districtId==="deepwild_research" || consequence?.districtId==="kings_reach" || consequence?.districtId==="hidden_jungle_frontier" || consequence?.districtId==="ancient_guardian_core"){
      const kings=consequence?.districtId==="kings_reach";
      const hidden=consequence?.districtId==="hidden_jungle_frontier";
      const guardian=consequence?.districtId==="ancient_guardian_core";
      const dx=worldW*.55,dy=worldH*.49,beacons=!!consequence.support?.canopyBeacons,route=!!consequence.support?.protectedResearchRoute,lab=!!consequence.support?.veilLab;
      ctx.strokeStyle=route?"rgba(110,231,183,.88)":"rgba(120,53,15,.66)";ctx.lineWidth=route?15:8;ctx.setLineDash(route?[28,14]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.16,worldH*.74);ctx.quadraticCurveTo(dx,dy-145,worldW*.90,worldH*.30);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<3;i++){const bx=worldW*(.30+i*.24),by=worldH*(.67-i*.12);if(!visible(bx,by,100))continue;ctx.strokeStyle="#14532d";ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx,by-58);ctx.stroke();ctx.fillStyle=beacons?"#fef08a":"#475569";ctx.shadowColor=beacons?"#fde047":"transparent";ctx.shadowBlur=beacons?25:0;ctx.beginPath();ctx.arc(bx,by-67,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(lab){for(let i=0;i<4;i++){const cx=worldW*(.36+(i%2)*.23),cy=worldH*(.40+Math.floor(i/2)*.22);ctx.strokeStyle="#6ee7b7";ctx.lineWidth=4;ctx.strokeRect(cx-24,cy-19,48,38);ctx.fillStyle="rgba(6,78,59,.72)";ctx.fillRect(cx-20,cy-15,40,30);}}
      if(visible(dx,dy,330)){ctx.fillStyle="rgba(2,44,34,.97)";roundRect(ctx,dx-240,dy-76,480,48,12);ctx.fill();ctx.strokeStyle=lab?"#fef08a":"#6ee7b7";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${beacons?(guardian?"JUNGLE CORE EVAC BEACONS ACTIVE":(hidden?"RARE HABITAT SENSORS ACTIVE":(kings?"RESCUE BEACONS ACTIVE":"CHECKPOINT BEACONS ACTIVE"))):"BEACONS OFFLINE"} • ${lab?(guardian?"GUARDIAN CONSERVATION UNIT ONLINE":(hidden?"SHADECLAW UNIT ONLINE":(kings?"ELITE CONSERVATION UNIT ONLINE":"CONSERVATION LAB ONLINE"))):(guardian?"GUARDIAN UNIT OFFLINE":(hidden?"SHADECLAW UNIT OFFLINE":(kings?"CONSERVATION UNIT OFFLINE":"LAB OFFLINE")))}`,dx,dy-46);}
    }
    if(consequence?.districtId==="nightveil_frontier"){
      const nx=worldW*.55,ny=worldH*.49,sensors=!!consequence.support?.packSensors,defenses=!!consequence.support?.lzDefenses,signals=!!consequence.support?.stealthArray;
      ctx.fillStyle="rgba(15,23,42,.22)";ctx.strokeStyle=defenses?"rgba(167,139,250,.90)":"rgba(71,85,105,.72)";ctx.lineWidth=defenses?12:7;ctx.setLineDash(defenses?[28,13]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.20,worldH*.29);ctx.lineTo(worldW*.83,worldH*.27);ctx.lineTo(worldW*.89,worldH*.74);ctx.lineTo(worldW*.24,worldH*.78);ctx.closePath();ctx.fill();ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<3;i++){const px=worldW*(.30+i*.24),py=worldH*(.67-i*.12);if(!visible(px,py,100))continue;ctx.fillStyle=signals?"#facc15":"#64748b";ctx.shadowColor=signals?"#fde047":"transparent";ctx.shadowBlur=signals?28:0;ctx.fillRect(px-8,py-56,16,56);ctx.beginPath();ctx.arc(px,py-66,16,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(sensors){ctx.strokeStyle="rgba(34,211,238,.58)";ctx.lineWidth=4;for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(worldW*(.30+i*.24),worldH*(.67-i*.12),74,0,Math.PI*2);ctx.stroke();}}
      if(visible(nx,ny,350)){ctx.fillStyle="rgba(15,23,42,.97)";roundRect(ctx,nx-230,ny-76,460,48,12);ctx.fill();ctx.strokeStyle=signals?"#fef08a":"#a78bfa";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#f8fafc";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${sensors?"TUNNEL & PACK SENSORS ACTIVE":"SENSORS OFFLINE"} • ${signals?"NIGHT BEACONS ONLINE":"NIGHT BEACONS OFFLINE"}`,nx,ny-46);}
    }
    if(consequence?.districtId==="stormpeak_summit"){
      const sx=worldW*.55,sy=worldH*.49,sensors=!!consequence.support?.packSensors,lz=!!consequence.support?.lzDefenses,ward=!!consequence.support?.stealthArray;
      ctx.fillStyle="rgba(12,32,55,.18)";ctx.strokeStyle=lz?"rgba(125,211,252,.90)":"rgba(100,116,139,.72)";ctx.lineWidth=lz?12:7;ctx.setLineDash(lz?[28,13]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.20,worldH*.29);ctx.lineTo(worldW*.83,worldH*.27);ctx.lineTo(worldW*.89,worldH*.74);ctx.lineTo(worldW*.24,worldH*.78);ctx.closePath();ctx.fill();ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.24+i*.18),py=worldH*(.66-i*.09);if(!visible(px,py,100))continue;ctx.fillStyle=sensors?"#7dd3fc":"#64748b";ctx.shadowColor=sensors?"#38bdf8":"transparent";ctx.shadowBlur=sensors?26:0;ctx.fillRect(px-8,py-54,16,54);ctx.beginPath();ctx.arc(px,py-64,16,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(sx,sy,340)){ctx.fillStyle="rgba(15,23,42,.97)";roundRect(ctx,sx-225,sy-76,450,48,12);ctx.fill();ctx.strokeStyle=ward?"#fef08a":"#7dd3fc";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#f8fafc";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${sensors?"SUMMIT SWARM SENSORS ACTIVE":"SWARM SENSORS OFFLINE"} • ${ward?"MOUNTAIN ALPHA WARD ONLINE":"ALPHA WARD OFFLINE"}`,sx,sy-46);}
    }
    if(consequence?.districtId==="whiteout_descent"){
      const wx=worldW*.55,wy=worldH*.49,beacons=!!consequence.support?.canopyBeacons,route=!!consequence.support?.protectedResearchRoute,station=!!consequence.support?.veilLab;
      ctx.strokeStyle=route?"rgba(186,230,253,.90)":"rgba(100,116,139,.70)";ctx.lineWidth=route?16:9;ctx.setLineDash(route?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.14,worldH*.74);ctx.quadraticCurveTo(wx,wy-135,worldW*.90,worldH*.28);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.23+i*.19),py=worldH*(.68-i*.10);if(!visible(px,py,100))continue;ctx.strokeStyle="#64748b";ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-58);ctx.stroke();ctx.fillStyle=beacons?"#fef08a":"#94a3b8";ctx.shadowColor=beacons?"#fde047":"transparent";ctx.shadowBlur=beacons?28:0;ctx.beginPath();ctx.arc(px,py-67,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(wx,wy,330)){ctx.fillStyle="rgba(30,41,59,.97)";roundRect(ctx,wx-218,wy-76,436,48,12);ctx.fill();ctx.strokeStyle=station?"#fef08a":"#bae6fd";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#f8fafc";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${beacons?"VISIBILITY BEACONS ACTIVE":"BEACONS OFFLINE"} • ${station?"WEATHER STATION ONLINE":"STATION OFFLINE"}`,wx,wy-46);}
    }
    if(consequence?.districtId==="silverpeak_ascent"){
      const sx=worldW*.54,sy=worldH*.49,markers=!!consequence.support?.canopyBeacons,route=!!consequence.support?.protectedResearchRoute,station=!!consequence.support?.veilLab;
      ctx.strokeStyle=route?"rgba(186,230,253,.86)":"rgba(100,116,139,.68)";ctx.lineWidth=route?15:9;ctx.setLineDash(route?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.15,worldH*.73);ctx.quadraticCurveTo(sx,sy-155,worldW*.89,worldH*.29);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.24+i*.18),py=worldH*(.67-i*.10);if(!visible(px,py,100))continue;ctx.strokeStyle="#475569";ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-56);ctx.stroke();ctx.fillStyle=markers?"#7dd3fc":"#64748b";ctx.shadowColor=markers?"#38bdf8":"transparent";ctx.shadowBlur=markers?25:0;ctx.beginPath();ctx.arc(px,py-65,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(sx,sy,320)){ctx.fillStyle="rgba(30,41,59,.96)";roundRect(ctx,sx-210,sy-76,420,48,12);ctx.fill();ctx.strokeStyle=station?"#facc15":"#bae6fd";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${markers?"RIDGE MARKERS ACTIVE":"RIDGE MARKERS OFFLINE"} • ${station?"WILDLIFE STATION ONLINE":"STUDY STATION OFFLINE"}`,sx,sy-46);}
    }
    if(consequence?.districtId==="tidefang_delta"){
      const tx=worldW*.55,ty=worldH*.50,channel=!!consequence.support?.bridgeSecured,sonar=!!consequence.support?.hunterBeacons,ward=!!consequence.support?.survivorCamp;
      ctx.strokeStyle=channel?"rgba(34,211,238,.88)":"rgba(14,116,144,.66)";ctx.lineWidth=channel?16:9;ctx.setLineDash(channel?[30,14]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.14,worldH*.70);ctx.quadraticCurveTo(tx,ty+110,worldW*.90,worldH*.28);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.22+i*.19),py=worldH*(.67-i*.09);if(!visible(px,py,100))continue;ctx.fillStyle=sonar?"#22d3ee":"#475569";ctx.shadowColor=sonar?"#06b6d4":"transparent";ctx.shadowBlur=sonar?26:0;ctx.fillRect(px-8,py-54,16,54);ctx.beginPath();ctx.arc(px,py-64,16,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(tx,ty,330)){ctx.fillStyle="rgba(8,47,73,.96)";roundRect(ctx,tx-218,ty-76,436,48,12);ctx.fill();ctx.strokeStyle=ward?"#facc15":"#67e8f9";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${sonar?"DELTA SONAR ONLINE":"DELTA SONAR OFFLINE"} • ${ward?"GIANT TIGER TIDE WARD ACTIVE":"TIDE WARD OFFLINE"}`,tx,ty-46);}
    }
    if(consequence?.districtId==="floodplain_lifeline"){
      const fx=worldW*.55,fy=worldH*.52,safety=!!consequence.support?.bridgeSecured,markers=!!consequence.support?.hunterBeacons,camp=!!consequence.support?.survivorCamp;
      ctx.strokeStyle=safety?"rgba(52,211,153,.86)":"rgba(14,116,144,.68)";ctx.lineWidth=safety?15:9;ctx.setLineDash(safety?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.15,worldH*.72);ctx.quadraticCurveTo(fx,fy+80,worldW*.89,worldH*.30);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.24+i*.18),py=worldH*(.68-i*.09);if(!visible(px,py,100))continue;ctx.fillStyle=markers?"#22d3ee":"#475569";ctx.shadowColor=markers?"#06b6d4":"transparent";ctx.shadowBlur=markers?24:0;ctx.fillRect(px-8,py-54,16,54);ctx.beginPath();ctx.arc(px,py-63,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(fx,fy,320)){ctx.fillStyle="rgba(6,78,59,.96)";roundRect(ctx,fx-212,fy-76,424,48,12);ctx.fill();ctx.strokeStyle=camp?"#facc15":"#6ee7b7";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${safety?"WATER SAFETY POSTS ACTIVE":"EMERGENCY FORD ACTIVE"} • ${camp?"RIVER CAMP LIFELINE OPEN":"RIVER CAMP ISOLATED"}`,fx,fy-46);}
    }
    if(consequence?.districtId==="brokenwater_reach"){
      const bx=worldW*.54,by=worldH*.52,bridge=!!consequence.support?.bridgeSecured,beacons=!!consequence.support?.hunterBeacons,wildlife=!!consequence.support?.survivorCamp;
      ctx.strokeStyle=bridge?"rgba(103,232,249,.86)":"rgba(120,53,15,.70)";ctx.lineWidth=bridge?15:9;ctx.setLineDash(bridge?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.16,worldH*.70);ctx.quadraticCurveTo(bx,by+40,worldW*.88,worldH*.31);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.25+i*.18),py=worldH*(.67-i*.09);if(!visible(px,py,100))continue;ctx.fillStyle=beacons?"#22d3ee":"#475569";ctx.shadowColor=beacons?"#06b6d4":"transparent";ctx.shadowBlur=beacons?24:0;ctx.fillRect(px-8,py-54,16,54);ctx.beginPath();ctx.arc(px,py-63,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(bx,by,310)){ctx.fillStyle="rgba(8,47,73,.96)";roundRect(ctx,bx-205,by-76,410,48,12);ctx.fill();ctx.strokeStyle=wildlife?"#facc15":"#67e8f9";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${bridge?"EMERGENCY BRIDGE REBUILT":"PLANK CROSSING ACTIVE"} • ${wildlife?"WILDLIFE ROUTE PROTECTED":"WILDLIFE ROUTE UNSAFE"}`,bx,by-46);}
    }
    if(consequence?.districtId==="riverveil_crossing"){
      const rx=worldW*.55,ry=worldH*.50,bridge=!!consequence.support?.bridgeSecured,beacons=!!consequence.support?.hunterBeacons,camp=!!consequence.support?.survivorCamp;
      ctx.strokeStyle=bridge?"rgba(103,232,249,.84)":"rgba(120,53,15,.68)";ctx.lineWidth=bridge?15:9;ctx.setLineDash(bridge?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.16,worldH*.72);ctx.quadraticCurveTo(rx,ry+70,worldW*.88,worldH*.31);ctx.stroke();ctx.setLineDash([]);
      if(visible(rx,ry,260)){ctx.fillStyle=bridge?"#78350f":"#451a03";for(let n=-4;n<=4;n++)ctx.fillRect(rx+n*28-10,ry-72,20,144);ctx.strokeStyle=bridge?"#fde68a":"#fb7185";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(rx-135,ry-90);ctx.lineTo(rx+135,ry-90);ctx.moveTo(rx-135,ry+90);ctx.lineTo(rx+135,ry+90);ctx.stroke();}
      for(let i=0;i<3;i++){const bx=worldW*(.30+i*.22),by=worldH*(.67-i*.11);if(!visible(bx,by,100))continue;ctx.strokeStyle="#164e63";ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx,by-55);ctx.stroke();ctx.fillStyle=beacons?"#22d3ee":"#475569";ctx.shadowColor=beacons?"#06b6d4":"transparent";ctx.shadowBlur=beacons?24:0;ctx.beginPath();ctx.arc(bx,by-64,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(rx,ry,300)){ctx.fillStyle="rgba(8,47,73,.95)";roundRect(ctx,rx-194,ry-132,388,44,12);ctx.fill();ctx.strokeStyle=camp?"#facc15":"#67e8f9";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${bridge?"JUNGLE BRIDGE SECURED":"EMERGENCY CROSSING"} • ${camp?"SURVIVOR CAMP OPEN":"CAMP CLOSED"}`,rx,ry-104);}
    }
    if(consequence?.districtId==="shadow_basin"){
      const sx=worldW*.55,sy=worldH*.49,sensors=!!consequence.support?.packSensors,lz=!!consequence.support?.lzDefenses,array=!!consequence.support?.stealthArray;
      ctx.fillStyle="rgba(15,23,42,.18)";ctx.strokeStyle=lz?"rgba(167,139,250,.84)":"rgba(71,85,105,.72)";ctx.lineWidth=lz?11:7;ctx.setLineDash(lz?[26,13]:[10,18]);ctx.beginPath();ctx.moveTo(worldW*.22,worldH*.29);ctx.lineTo(worldW*.82,worldH*.27);ctx.lineTo(worldW*.88,worldH*.74);ctx.lineTo(worldW*.25,worldH*.78);ctx.closePath();ctx.fill();ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const px=worldW*(.25+i*.18),py=worldH*(.66-i*.09);if(!visible(px,py,100))continue;ctx.fillStyle=sensors?"#a78bfa":"#475569";ctx.shadowColor=sensors?"#8b5cf6":"transparent";ctx.shadowBlur=sensors?24:0;ctx.fillRect(px-8,py-54,16,54);ctx.beginPath();ctx.arc(px,py-63,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(sx,sy,300)){ctx.fillStyle="rgba(15,23,42,.96)";roundRect(ctx,sx-198,sy-74,396,46,12);ctx.fill();ctx.strokeStyle=array?"#22d3ee":"#a78bfa";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ede9fe";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${sensors?"PACK SENSORS ACTIVE":"SENSORS OFFLINE"} • ${array?"STEALTH TRACKING ONLINE":"STEALTH TRACKING OFFLINE"}`,sx,sy-45);}
    }
    if(consequence?.districtId==="crownfall_square"){
      const cx=worldW*.55,cy=worldH*.49,towers=!!consequence.support?.calmingTowers,defense=!!consequence.support?.swarmDefenses,ward=!!consequence.support?.bossWard;
      ctx.fillStyle="rgba(30,41,59,.16)";ctx.strokeStyle=defense?"rgba(250,204,21,.86)":"rgba(100,116,139,.68)";ctx.lineWidth=defense?12:7;ctx.setLineDash(defense?[28,14]:[10,18]);ctx.beginPath();ctx.arc(cx,cy,Math.min(worldW,worldH)*.24,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
      for(const [xp,yp] of [[.32,.34],[.50,.24],[.72,.34],[.54,.70]]){const tx=worldW*xp,ty=worldH*yp;if(!visible(tx,ty,100))continue;ctx.fillStyle=towers?"#facc15":"#475569";ctx.shadowColor=towers?"#f59e0b":"transparent";ctx.shadowBlur=towers?24:0;ctx.fillRect(tx-9,ty-55,18,55);ctx.beginPath();ctx.arc(tx,ty-64,16,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(cx,cy,320)){ctx.fillStyle="rgba(15,23,42,.96)";roundRect(ctx,cx-208,cy-76,416,48,12);ctx.fill();ctx.strokeStyle=ward?"#fb7185":"#facc15";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#fef3c7";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${towers?"TOWN ALERT TOWERS ACTIVE":"ALERT TOWERS OFFLINE"} • ${ward?"TWIN ALPHA WARD ACTIVE":"ALPHA WARD OFFLINE"}`,cx,cy-46);}
    }
    if(consequence?.districtId==="emberfall_ward"){
      const ex=worldW*.55,ey=worldH*.49,beacons=!!consequence.support?.searchBeacons,repair=!!consequence.support?.clinicRelay,firebreak=!!consequence.support?.evacCorridor;
      ctx.strokeStyle=firebreak?"rgba(251,146,60,.88)":"rgba(127,29,29,.72)";ctx.lineWidth=firebreak?15:9;ctx.setLineDash(firebreak?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.15,worldH*.74);ctx.quadraticCurveTo(ex,ey-85,worldW*.88,worldH*.30);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const bx=worldW*(.24+i*.18),by=worldH*(.68-i*.09);if(!visible(bx,by,100))continue;ctx.fillStyle="#7c2d12";ctx.fillRect(bx-7,by-54,14,54);ctx.fillStyle=beacons?"#22d3ee":"#475569";ctx.shadowColor=beacons?"#06b6d4":"transparent";ctx.shadowBlur=beacons?24:0;ctx.beginPath();ctx.arc(bx,by-63,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(ex,ey,300)){ctx.fillStyle="rgba(69,10,10,.96)";roundRect(ctx,ex-210,ey-74,420,46,12);ctx.fill();ctx.strokeStyle=repair?"#facc15":"#fb7185";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#ffedd5";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${beacons?"RESEARCH BEACONS ACTIVE":"RESEARCH BEACONS OFFLINE"} • ${firebreak?"FIREBREAK CORRIDOR OPEN":"FIREBREAK UNSAFE"}`,ex,ey-45);}
    }
    if(consequence?.districtId==="silent_village" || consequence?.districtId==="crownpath_exodus" || consequence?.districtId==="ancient_ruins_corridor" || consequence?.districtId==="guardian_evacuation_front"){
      const crownpath=consequence?.districtId==="crownpath_exodus";
      const ruins=consequence?.districtId==="ancient_ruins_corridor";
      const evacuation=consequence?.districtId==="guardian_evacuation_front";
      const vx=worldW*.55,vy=worldH*.49,beacons=!!consequence.support?.searchBeacons,clinic=!!consequence.support?.clinicRelay,evac=!!consequence.support?.evacCorridor;
      ctx.strokeStyle=evac?"rgba(250,204,21,.84)":"rgba(120,53,15,.68)";ctx.lineWidth=evac?15:9;ctx.setLineDash(evac?[28,13]:[11,18]);ctx.beginPath();ctx.moveTo(worldW*.15,worldH*.74);ctx.quadraticCurveTo(vx,vy-85,worldW*.88,worldH*.30);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<4;i++){const bx=worldW*(.24+i*.18),by=worldH*(.68-i*.09);if(!visible(bx,by,100))continue;ctx.fillStyle="#57534e";ctx.fillRect(bx-7,by-54,14,54);ctx.fillStyle=beacons?"#22d3ee":"#475569";ctx.shadowColor=beacons?"#06b6d4":"transparent";ctx.shadowBlur=beacons?24:0;ctx.beginPath();ctx.arc(bx,by-63,15,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
      if(visible(vx,vy,300)){ctx.fillStyle="rgba(41,37,36,.96)";roundRect(ctx,vx-220,vy-74,440,46,12);ctx.fill();ctx.strokeStyle=clinic?"#facc15":"#a8a29e";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#fef3c7";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`${beacons?(evacuation?"ANCIENT CONVOY BEACONS ACTIVE":(ruins?"RUINS SURVEY BEACONS ACTIVE":(crownpath?"SWARM WARNING NETWORK ACTIVE":"SURVIVOR BEACONS ACTIVE"))):(evacuation?"ANCIENT CONVOY BEACONS OFFLINE":(ruins?"RUINS SURVEY BEACONS OFFLINE":(crownpath?"SWARM WARNINGS OFFLINE":"SEARCH BEACONS OFFLINE")))} • ${evac?(evacuation?"FINAL HELICOPTER CORRIDOR OPEN":(ruins?"HELICOPTER LZ CORRIDOR OPEN":(crownpath?"FINAL EVAC CORRIDOR OPEN":"EVAC CORRIDOR OPEN"))):(evacuation?"FINAL HELICOPTER CORRIDOR CLOSED":(ruins?"HELICOPTER LZ CORRIDOR CLOSED":(crownpath?"FINAL EVAC ROUTE CLOSED":"EVAC CORRIDOR CLOSED")))}`,vx,vy-45);}
    }
    const supportRaw=snap.settlementSupport;
    const support=supportRaw?.type==="ancient_temple_command"?{...supportRaw,type:"crimson_camp"}:(supportRaw?.type==="guardian_evac_command"?{...supportRaw,type:"silent_command"}:(supportRaw?.type==="ancient_guardian_command"?{...supportRaw,type:"deepwild_lab"}:(supportRaw?.type==="phantom_jungle_command"?{...supportRaw,type:"crimson_camp"}:(supportRaw?.type==="ancient_ruins_command"?{...supportRaw,type:"silent_command"}:(supportRaw?.type==="hidden_jungle_command"?{...supportRaw,type:"deepwild_lab"}:(supportRaw?.type==="royal_fang_command"?{...supportRaw,type:"crimson_camp"}:(supportRaw?.type==="crownpath_command"?{...supportRaw,type:"silent_command"}:(supportRaw?.type==="kings_reach_command"?{...supportRaw,type:"deepwild_lab"}:(supportRaw?.type==="bloodfang_command"?{...supportRaw,type:"crimson_camp"}:supportRaw)))))))));
    if(support&&support.type==="floodplain_clinic"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(5,150,105,.20)";ctx.strokeStyle="#6ee7b7";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#064e3b";roundRect(ctx,support.x-78,support.y-50,156,100,10);ctx.fill();ctx.strokeStyle="#38bdf8";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.fillRect(support.x-8,support.y-34,16,60);ctx.fillRect(support.x-30,support.y-13,60,17);ctx.fillStyle="rgba(2,6,23,.96)";roundRect(ctx,support.x-146,support.y-124,292,32,9);ctx.fill();ctx.fillStyle="#d1fae5";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"FLOODPLAIN FIELD CLINIC").toUpperCase(),support.x,support.y-102);}
    if(support&&(support.type==="brokenwater_station"||support.type==="tidefang_station"||support.type==="silverpeak_lodge"||support.type==="whiteout_station")&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(8,145,178,.19)";ctx.strokeStyle=support.type==="whiteout_station"?"#fef08a":(support.type==="silverpeak_lodge"?"#bae6fd":(support.type==="tidefang_station"?"#a5f3fc":"#67e8f9"));ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=(support.type==="silverpeak_lodge"||support.type==="whiteout_station")?"#1e293b":"#082f49";roundRect(ctx,support.x-78,support.y-50,156,100,10);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.fillRect(support.x-8,support.y-34,16,60);ctx.fillRect(support.x-30,support.y-13,60,17);ctx.fillStyle="rgba(2,6,23,.96)";roundRect(ctx,support.x-146,support.y-124,292,32,9);ctx.fill();ctx.fillStyle="#e0f2fe";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||(support.type==="whiteout_station"?"WHITEOUT RESCUE LODGE":(support.type==="silverpeak_lodge"?"SILVERPEAK RANGER LODGE":(support.type==="tidefang_station"?"TIDEFANG MARINE STATION":"BROKENWATER RESCUE STATION")))).toUpperCase(),support.x,support.y-102);}
    if(support&&support.type==="crownfall_command"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(250,204,21,.18)";ctx.strokeStyle="#facc15";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#1e293b";roundRect(ctx,support.x-80,support.y-52,160,104,10);ctx.fill();ctx.strokeStyle="#fb7185";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fef08a";ctx.fillRect(support.x-8,support.y-35,16,62);ctx.fillRect(support.x-31,support.y-13,62,17);ctx.fillStyle="rgba(2,6,23,.96)";roundRect(ctx,support.x-146,support.y-126,292,32,9);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"CROWNFALL DEFENSE COMMAND").toUpperCase(),support.x,support.y-104);}
    if(support&&support.type==="emberfall_command"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(127,29,29,.22)";ctx.strokeStyle="#fb923c";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#450a0a";roundRect(ctx,support.x-78,support.y-50,156,100,10);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ffedd5";ctx.fillRect(support.x-8,support.y-34,16,60);ctx.fillRect(support.x-30,support.y-13,60,17);ctx.fillStyle="rgba(2,6,23,.96)";roundRect(ctx,support.x-142,support.y-124,284,32,9);ctx.fill();ctx.fillStyle="#ffedd5";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"EMBERFALL RELIEF COMMAND").toUpperCase(),support.x,support.y-102);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+80;ctx.fillStyle=i?"#22d3ee":"#fb923c";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#ffedd5";ctx.font="900 9px system-ui";ctx.fillText(i?"MEDIC":"FIREFIGHTER",wx,wy+29);}}
    if(support&&support.type==="iron_armory"&&visible(support.x,support.y,210)){ctx.fillStyle="rgba(245,158,11,.18)";ctx.strokeStyle="#fbbf24";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#64748b";roundRect(ctx,support.x-70,support.y-46,140,92,8);ctx.fill();ctx.strokeStyle="#cbd5e1";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#1e293b";for(let n=-42;n<=42;n+=28)ctx.fillRect(support.x+n-7,support.y-30,14,60);ctx.fillStyle="#f59e0b";ctx.fillRect(support.x-17,support.y+4,34,42);ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,support.x-110,support.y-118,220,32,9);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"IRON ROAR ARMORY").toUpperCase(),support.x,support.y-96);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+75;ctx.fillStyle=i?"#94a3b8":"#f59e0b";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#fef3c7";ctx.font="900 9px system-ui";ctx.fillText(i?"ENGINEER":"ARMORER",wx,wy+29);}}
    if(support&&support.type==="bloodroot_clinic"&&visible(support.x,support.y,210)){ctx.fillStyle="rgba(190,24,93,.17)";ctx.strokeStyle="#f9a8d4";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#f8fafc";ctx.beginPath();ctx.moveTo(support.x-76,support.y+42);ctx.lineTo(support.x,support.y-66);ctx.lineTo(support.x+76,support.y+42);ctx.closePath();ctx.fill();ctx.strokeStyle="#f9a8d4";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#be123c";ctx.fillRect(support.x-9,support.y-36,18,58);ctx.fillRect(support.x-29,support.y-16,58,18);ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,support.x-116,support.y-118,232,32,9);ctx.fill();ctx.fillStyle="#fce7f3";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"BLOODROOT CLINIC").toUpperCase(),support.x,support.y-96);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+76;ctx.fillStyle=i?"#a78bfa":"#fb7185";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#fce7f3";ctx.font="900 9px system-ui";ctx.fillText(i?"RESEARCHER":"MEDIC",wx,wy+29);}}
    if(support&&support.type==="amara_hospital"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(14,165,233,.18)";ctx.strokeStyle="#7dd3fc";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#e0f2fe";roundRect(ctx,support.x-72,support.y-48,144,96,10);ctx.fill();ctx.strokeStyle="#38bdf8";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#e11d48";ctx.fillRect(support.x-9,support.y-34,18,58);ctx.fillRect(support.x-29,support.y-14,58,18);ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,support.x-122,support.y-122,244,32,9);ctx.fill();ctx.fillStyle="#e0f2fe";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"AMARA HAVEN HOSPITAL").toUpperCase(),support.x,support.y-100);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+78;ctx.fillStyle=i?"#f472b6":"#38bdf8";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#e0f2fe";ctx.font="900 9px system-ui";ctx.fillText(i?"DRIVER":"NURSE",wx,wy+29);}}
    if(support&&support.type==="crimson_camp"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(127,29,29,.20)";ctx.strokeStyle="#fb7185";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#450a0a";roundRect(ctx,support.x-75,support.y-48,150,96,10);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fee2e2";ctx.fillRect(support.x-8,support.y-32,16,58);ctx.fillRect(support.x-29,support.y-11,58,16);ctx.strokeStyle="#facc15";ctx.beginPath();ctx.arc(support.x,support.y-3,35,0,Math.PI*2);ctx.stroke();ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,support.x-132,support.y-122,264,32,9);ctx.fill();ctx.fillStyle="#fee2e2";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"CRIMSON CONSERVATION CAMP").toUpperCase(),support.x,support.y-100);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+78;ctx.fillStyle=i?"#facc15":"#fb7185";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#fee2e2";ctx.font="900 9px system-ui";ctx.fillText(i?"TRACKER":"HANDLER",wx,wy+29);}}
    if(support&&support.type==="veil_outpost"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(5,150,105,.18)";ctx.strokeStyle="#6ee7b7";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#064e3b";roundRect(ctx,support.x-76,support.y-48,152,96,10);ctx.fill();ctx.strokeStyle="#67e8f9";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#d1fae5";ctx.fillRect(support.x-8,support.y-33,16,59);ctx.fillRect(support.x-30,support.y-12,60,17);ctx.fillStyle="#22d3ee";ctx.beginPath();ctx.arc(support.x+47,support.y-28,9,0,Math.PI*2);ctx.fill();ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,support.x-128,support.y-122,256,32,9);ctx.fill();ctx.fillStyle="#d1fae5";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"VEIL CANOPY OUTPOST").toUpperCase(),support.x,support.y-100);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+78;ctx.fillStyle=i?"#22d3ee":"#34d399";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#d1fae5";ctx.font="900 9px system-ui";ctx.fillText(i?"BIOLOGIST":"RANGER",wx,wy+29);}}
    if(support&&support.type==="riverveil_station"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(8,145,178,.19)";ctx.strokeStyle="#67e8f9";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#082f49";roundRect(ctx,support.x-76,support.y-48,152,96,10);ctx.fill();ctx.strokeStyle="#facc15";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#e0f2fe";ctx.fillRect(support.x-8,support.y-33,16,59);ctx.fillRect(support.x-30,support.y-12,60,17);ctx.strokeStyle="#67e8f9";ctx.beginPath();ctx.moveTo(support.x-55,support.y+28);ctx.lineTo(support.x+55,support.y+28);ctx.stroke();ctx.fillStyle="rgba(2,6,23,.94)";roundRect(ctx,support.x-132,support.y-122,264,32,9);ctx.fill();ctx.fillStyle="#e0f2fe";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"RIVERVEIL RESCUE STATION").toUpperCase(),support.x,support.y-100);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+78;ctx.fillStyle=i?"#facc15":"#22d3ee";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#e0f2fe";ctx.font="900 9px system-ui";ctx.fillText(i?"MECHANIC":"GUIDE",wx,wy+29);}}
    if(support&&(support.type==="shadow_command"||support.type==="nightveil_command")&&visible(support.x,support.y,220)){const nightveil=support.type==="nightveil_command";ctx.fillStyle=nightveil?"rgba(30,41,59,.24)":"rgba(76,29,149,.20)";ctx.strokeStyle=nightveil?"#facc15":"#a78bfa";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#0f172a";roundRect(ctx,support.x-78,support.y-50,156,100,10);ctx.fill();ctx.strokeStyle="#22d3ee";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#ede9fe";ctx.fillRect(support.x-8,support.y-34,16,60);ctx.fillRect(support.x-30,support.y-13,60,17);ctx.strokeStyle=nightveil?"#facc15":"#a78bfa";ctx.beginPath();ctx.arc(support.x+49,support.y-29,11,0,Math.PI*2);ctx.stroke();ctx.fillStyle="rgba(2,6,23,.96)";roundRect(ctx,support.x-138,support.y-124,276,32,9);ctx.fill();ctx.fillStyle="#ede9fe";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||(nightveil?"NIGHTVEIL BASE COMMAND":"SHADOW BASIN COMMAND")).toUpperCase(),support.x,support.y-102);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+80;ctx.fillStyle=i?"#22d3ee":(nightveil?"#facc15":"#a78bfa");ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#ede9fe";ctx.font="900 9px system-ui";ctx.fillText(nightveil?(i?"SIGNAL":"RANGER"):(i?"PILOT":"TRACKER"),wx,wy+29);}}
    if(support&&support.type==="silent_command"&&visible(support.x,support.y,220)){ctx.fillStyle="rgba(120,53,15,.20)";ctx.strokeStyle="#facc15";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#292524";roundRect(ctx,support.x-78,support.y-50,156,100,10);ctx.fill();ctx.strokeStyle="#22d3ee";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#fef3c7";ctx.fillRect(support.x-8,support.y-34,16,60);ctx.fillRect(support.x-30,support.y-13,60,17);ctx.fillStyle="rgba(2,6,23,.96)";roundRect(ctx,support.x-138,support.y-124,276,32,9);ctx.fill();ctx.fillStyle="#fef3c7";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"SILENT VILLAGE COMMAND").toUpperCase(),support.x,support.y-102);for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+80;ctx.fillStyle=i?"#22d3ee":"#facc15";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#fef3c7";ctx.font="900 9px system-ui";ctx.fillText(i?"MEDIC":"SEARCHER",wx,wy+29);}}
    if(support&&!['iron_armory','bloodroot_clinic','amara_hospital','crimson_camp','veil_outpost','riverveil_station','shadow_command','nightveil_command','silent_command','emberfall_command','crownfall_command','brokenwater_station','floodplain_clinic','tidefang_station','silverpeak_lodge','whiteout_station'].includes(support.type)&&visible(support.x,support.y,190)){ctx.fillStyle="rgba(16,185,129,.18)";ctx.strokeStyle="#6ee7b7";ctx.lineWidth=6;ctx.beginPath();ctx.arc(support.x,support.y,support.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle="#d1fae5";ctx.fillRect(support.x-52,support.y-34,104,72);ctx.fillStyle="#065f46";ctx.beginPath();ctx.moveTo(support.x-66,support.y-34);ctx.lineTo(support.x,support.y-82);ctx.lineTo(support.x+66,support.y-34);ctx.closePath();ctx.fill();ctx.fillStyle="#047857";ctx.fillRect(support.x-12,support.y+2,24,36);ctx.fillStyle="rgba(2,44,34,.94)";roundRect(ctx,support.x-104,support.y-118,208,30,9);ctx.fill();ctx.fillStyle="#d1fae5";ctx.font="950 12px system-ui";ctx.textAlign="center";ctx.fillText(String(support.label||"DISTRICT SUPPORT").toUpperCase(),support.x,support.y-98);if(support.type==="jungle_ranger"){for(let i=0;i<Math.max(1,Number(support.returningCivilians||0));i++){const wx=support.x-30+i*60,wy=support.y+70;ctx.fillStyle="#86efac";ctx.beginPath();ctx.arc(wx,wy-18,9,0,Math.PI*2);ctx.fill();ctx.fillStyle="#166534";ctx.fillRect(wx-8,wy-9,16,25);ctx.fillStyle="#d1fae5";ctx.font="900 9px system-ui";ctx.fillText(i?"SCOUT":"MEDIC",wx,wy+29);}}}
    const house=snap.rescueHouse;
    if(!snap.shelter&&!landingFilm&&Number(snap.mission?.rescueRequired||0)>0&&house&&visible(house.x,house.y,190)){
      ctx.fillStyle=litRescue?"rgba(34,197,94,.10)":"rgba(34,197,94,.20)";ctx.strokeStyle="#4ade80";ctx.lineWidth=6;
      ctx.beginPath();ctx.arc(house.x,house.y,house.r,0,Math.PI*2);ctx.fill();ctx.stroke();
      if(litRescue&&battlefield?.drawMapHouse)battlefield.drawMapHouse(ctx,house.x-58,house.y-38,116,82,{roof:fieldRain?"#334155":"#654337",roofRise:56,lit:true,storm:fieldRain});
      else{
        ctx.fillStyle="#fef3c7";ctx.fillRect(house.x-58,house.y-38,116,82);
        ctx.fillStyle="#92400e";ctx.beginPath();ctx.moveTo(house.x-72,house.y-38);ctx.lineTo(house.x,house.y-94);ctx.lineTo(house.x+72,house.y-38);ctx.closePath();ctx.fill();
        ctx.fillStyle="#78350f";ctx.fillRect(house.x-14,house.y+4,28,40);
        ctx.fillStyle="rgba(2,44,34,.92)";roundRect(ctx,house.x-82,house.y-130,164,30,9);ctx.fill();
        ctx.fillStyle="#dcfce7";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText("RESCUE HOUSE",house.x,house.y-110);
      }
    }
    const ex=snap.extraction;
    const fieldTransport=!snap.expedition&&fieldTransportType(snap);
    if(fieldTransport&&snap.status==='active'&&visible(ex.x,ex.y,500)){
      const renderer=window.TigerStrikeBattlefieldRenderer;
      const lane=fieldTransport==='truck'?renderer.truckExitLane(ctx,{...ex,world:snap.world}):null;
      if(storyLanding)renderer.drawBoardingTransport(ctx,storyLanding.vehicle,{
        ...storyLanding,livery:squadExtractionAppearance()?.extraction
      });
      else if(fieldTransport==='truck')renderer.drawBoardingTransport(ctx,{type:fieldTransport,x:lane?.x??ex.x,y:lane?lane.y-29:ex.y,angle:lane?.angle??0},
        {now:Date.now(),scale:.92,open:0,livery:squadExtractionAppearance()?.extraction});
    }
    const expeditionBoat=snap.expedition?.boat,boat=expeditionBoat||fieldRescueBoat(snap);
    const river=riverForBoat(snap,boat);
    if(river&&visible(boat.x,boat.y,250)){
      const water=window.TigerWaterTerrain;
      let dock=water.dryPoint([river],boat.x,boat.y,9);
      if(expeditionBoat&&river.kind==='river'){
        const bank=water.banks(river,boat.x),north=ex.y<bank.center;
        const direction=north?1:-1,shore=north?bank.top:bank.bottom;
        dock={x:boat.x-26,y:shore+direction*22};
        const top=Math.min(shore-direction*38,dock.y);
        ctx.fillStyle='#76593d';ctx.fillRect(dock.x-21,top,42,61);
        for(let y=top+2;y<top+58;y+=7){ctx.fillStyle='#b18e63';ctx.fillRect(dock.x-19,y,38,4);}
      }
      if(snap.status!=='complete'){
        const now=Number(snap.serverNow||Date.now())+(snap.paused?0:Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now()))));
        drawRiverRescueBoat(ctx,snap,boat,{now,dock});
      }
    }
    if(!landingFilm&&!mountainPad&&!storyPad){
      const survivalExtract=!!snap.mission?.survivalExtractAvailable;const helicopterExtraction=snap.mission?.extractionType==="helicopter";const boatExtraction=snap.mission?.extractionType==="boat";ctx.fillStyle=river?"rgba(14,165,233,.13)":(stormExtraction||helicopterExtraction||boatExtraction)?"rgba(14,165,233,.26)":(endlessSurvival?(survivalExtract?"rgba(34,197,94,.28)":"rgba(249,115,22,.16)"):"rgba(34,197,94,.23)");ctx.strokeStyle=(stormExtraction||helicopterExtraction||boatExtraction)?"#7dd3fc":(endlessSurvival?(survivalExtract?"#4ade80":"#f97316"):"#4ade80");ctx.lineWidth=6;ctx.beginPath();ctx.arc(ex.x,ex.y,ex.r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=(stormExtraction||helicopterExtraction||boatExtraction)?"#e0f2fe":(endlessSurvival?"#ffedd5":"#dcfce7");ctx.font="950 18px system-ui";ctx.textAlign="center";if(!litRescue&&!river)ctx.fillText(boatExtraction?(snap.expedition?"HOLD THE DOCK":"RESCUE BOAT EXTRACTION"):(helicopterExtraction?"HELICOPTER EXTRACTION":(stormExtraction?"STORM EXTRACTION":(endlessSurvival?(survivalExtract?"BANK REWARDS":"LOCKED • CLEAR WAVE 3"):"SQUAD EXTRACTION"))),ex.x,ex.y+6);if(stormExtraction||helicopterExtraction){ctx.font="950 44px system-ui";ctx.fillText("H",ex.x,ex.y-24);}
    }
    if(landingFilm)return;
    const routeTarget=snap.mission?.checkpointsBeforeRescue?nextCheckpointForLocal()||nearestUnrescuedCivilian():nearestUnrescuedCivilian()||nextCheckpointForLocal();
    const guideTarget=routeTarget||(followingCiviliansForLocal().length?house:null)||requiredCaptureTiger()||nearestActiveTiger()||ex;
    if(state.local&&guideTarget){ctx.strokeStyle="rgba(103,232,249,.62)";ctx.lineWidth=4;ctx.setLineDash([12,11]);ctx.beginPath();ctx.moveTo(state.local.x,state.local.y);ctx.lineTo(guideTarget.x,guideTarget.y);ctx.stroke();ctx.setLineDash([]);ctx.strokeStyle="rgba(103,232,249,.30)";ctx.lineWidth=3;ctx.beginPath();ctx.arc(guideTarget.x,guideTarget.y,guideTarget.hpMax?(guideTarget.boss?178:164):82,0,Math.PI*2);ctx.stroke();}
    ctx.strokeStyle="rgba(191,219,254,.7)";ctx.lineWidth=8;ctx.strokeRect(4,4,worldW-8,worldH-8);
  }

  function drawCoopMiniMap(ctx,snap,view,canvasW){
    const worldW=Math.max(1,Number(snap.world?.width||1)),worldH=Math.max(1,Number(snap.world?.height||1));
    const mw=220,mh=128,mx=canvasW-mw-18,my=18,sx=mw/worldW,sy=mh/worldH;
    ctx.fillStyle="rgba(2,6,23,.88)";roundRect(ctx,mx,my,mw,mh,12);ctx.fill();ctx.strokeStyle="#60a5fa";ctx.lineWidth=3;ctx.stroke();
    ctx.strokeStyle="rgba(250,204,21,.45)";ctx.lineWidth=2;
    for(const x of [worldW*.28,worldW*.54,worldW*.81]){ctx.beginPath();ctx.moveTo(mx+x*sx,my);ctx.lineTo(mx+x*sx,my+mh);ctx.stroke();}
    for(const y of [worldH*.24,worldH*.50,worldH*.76]){ctx.beginPath();ctx.moveTo(mx,my+y*sy);ctx.lineTo(mx+mw,my+y*sy);ctx.stroke();}
    ctx.fillStyle="#4ade80";ctx.beginPath();ctx.arc(mx+snap.extraction.x*sx,my+snap.extraction.y*sy,5,0,Math.PI*2);ctx.fill();
    if(snap.rescueHouse&&Number(snap.mission?.rescueRequired||0)>0){ctx.fillStyle="#facc15";ctx.fillRect(mx+snap.rescueHouse.x*sx-3,my+snap.rescueHouse.y*sy-3,6,6);}
    if(snap.settlementSupport){ctx.fillStyle="#6ee7b7";ctx.fillRect(mx+snap.settlementSupport.x*sx-4,my+snap.settlementSupport.y*sy-4,8,8);}
    for(const civ of (snap.civilians||[])){if((snap.rescuedIds||[]).includes(civ.id))continue;ctx.fillStyle="#e0f2fe";ctx.fillRect(mx+civ.x*sx-2,my+civ.y*sy-2,4,4);}
    for(const tiger of (snap.tigers||[])){if(tiger.defeated)continue;ctx.fillStyle="#fb923c";ctx.beginPath();ctx.arc(mx+tiger.x*sx,my+tiger.y*sy,tiger.boss?5:3.5,0,Math.PI*2);ctx.fill();}
    for(const player of (snap.players||[])){const mine=Number(player.userId)===viewerId();const draw=state.remoteDraw.get(player.userId);const src=mine&&state.local?state.local:(draw ? { x:draw.drawX, y:draw.drawY } : player);ctx.fillStyle=mine?"#22d3ee":"#a78bfa";ctx.beginPath();ctx.arc(mx+src.x*sx,my+src.y*sy,5,0,Math.PI*2);ctx.fill();}
    ctx.strokeStyle="#f8fafc";ctx.lineWidth=1.5;ctx.strokeRect(mx+view.x*sx,my+view.y*sy,Math.min(mw,view.w*sx),Math.min(mh,view.h*sy));
    const mapName=sharedStoryActive()?`STORY M${Math.max(1,Number(snap.storyMissionLevel||1))} MAP`:`${String(selectedOperation().mapLabel||"SPECIAL OPERATION").toUpperCase()} MAP`;
    ctx.fillStyle="#dbeafe";ctx.font="900 11px system-ui";ctx.textAlign="center";ctx.fillText(mapName,mx+mw/2,my+mh-7);
  }

  function drawOffscreenTeammate(ctx,snap,view,w,h){
    const api=window.TigerBattlefieldAwareness;
    if(!api||!state.local||snap.status!=='active'||snap.paused)return;
    const mate=remoteSnapshotPlayer(),shown=mate&&state.remoteDraw.get(mate.userId);
    const teammate=mate?{...mate,x:shown?.drawX??mate.x,y:shown?.drawY??mate.y}:null;
    api.draw(ctx,{view:{...view,w,h},player:state.local,mobile:window.matchMedia?.('(max-width:640px)')?.matches||false,docked:api.layout()==='docked',targets:api.targets({player:state.local,teammate,civilians:snap.civilians,tigers:snap.tigers,objective:snap.expedition?.convoy?.reason==='Bring a standing escort within 450m'?{...snap.expedition.convoy,action:'Escort conservation convoy'}:window.TigerFieldRadio?.guide(snap,viewerId())})});
  }

  function drawSnowstormOverlay(ctx,snap,view,now,light=false){
    const intensity=clamp(Number(snap.mission?.snowstormIntensity||0),0,.9);if(intensity<=0)return;
    ctx.save();ctx.fillStyle=`rgba(226,232,240,${.18+intensity*.42})`;ctx.fillRect(view.x,view.y,view.w,view.h);
    ctx.strokeStyle=`rgba(255,255,255,${.42+intensity*.48})`;ctx.lineWidth=2+intensity*3;ctx.lineCap="round";
    const count=Math.round((45+intensity*95)*(light ? .55 : 1)),travel=(now*.18)%(view.w+180);
    for(let i=0;i<count;i++){const seed=i*97.31,x=view.x+((i*137+travel)%(view.w+180))-90,y=view.y+((i*83+seed)%(view.h+120))-60,len=12+(i%7)*5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+len,y+len*.38);ctx.stroke();}
    ctx.fillStyle="rgba(15,23,42,.88)";roundRect(ctx,view.x+view.w*.5-118,view.y+22,236,38,10);ctx.fill();ctx.fillStyle="#f8fafc";ctx.font="950 13px system-ui";ctx.textAlign="center";ctx.fillText(`SNOWSTORM • VISIBILITY ${Math.round((1-intensity)*100)}%`,view.x+view.w*.5,view.y+47);ctx.restore();
  }

  function drawSharedMissionTruth(ctx,snap,view,now,uiScale){
    if(snap.launchType!=="shared-story"||!Array.isArray(snap.mapTruthLandmarks)||!snap.mapTruthLandmarks.length)return;
    const doneIds=new Set((snap.checkpointCompletedIds||[]).map(String));
    const checkpoints=snap.checkpoints||[];
    const palette={home:"#fbbf24",hut:"#fbbf24",farm:"#a3e635",clinic:"#fb7185",research:"#22d3ee",cage:"#67e8f9",den:"#fb923c",bridge:"#fdba74",river:"#38bdf8",trail:"#86efac",road:"#facc15",safe:"#4ade80",gate:"#f59e0b",barricade:"#fb923c",vehicle:"#60a5fa",caravan:"#60a5fa",helicopter:"#93c5fd",grass:"#bef264",forest:"#4ade80",blood:"#fb7185",boss:"#f87171",camp:"#cbd5e1",fire:"#fb923c"};
    ctx.save();
    if(snap.routeVersion!==1||!window.TigerMissionRoutes?.enabled(snap.storyMissionLevel)){ctx.strokeStyle="rgba(125,211,252,.48)";ctx.lineWidth=6;ctx.setLineDash([16,12]);ctx.beginPath();ctx.moveTo(snap.mapTruthLandmarks[0].x,snap.mapTruthLandmarks[0].y);for(const item of snap.mapTruthLandmarks.slice(1))ctx.lineTo(item.x,item.y);ctx.stroke();ctx.setLineDash([]);}
    else{const to=window.TigerFieldOperations?.destination(window.TigerFieldRadio?.guide(snap,viewerId()),snap.fieldLead,localSnapshotPlayer()?.fieldOps,snap.storyMissionLevel,snap.world)||window.TigerFieldRadio?.guide(snap,viewerId());if(to)window.TigerMissionRoutes.draw(ctx,window.TigerMissionRoutes.cached({level:snap.storyMissionLevel,world:snap.world,from:state.local||localSnapshotPlayer(),to,waterZones:snap.waterZones,selected:localSnapshotPlayer()?.routeChoice},`${snap.code}:${snap.startedAt}:${viewerId()}:${to.id||to.action}`));}
    const landingId=storyHelicopterPadId(snap);
    for(const item of snap.mapTruthLandmarks){
      if(item.id===landingId||snap.shelter&&item.id==='safe_house'&&Number(snap.storyMissionLevel)===1)continue;
      if(snap.trailGates?.some(gate=>gate.id===item.id))continue;
      const checkpoint=checkpoints.find((row)=>String(row.id)===`truth_${item.id}`||String(row.label)===String(item.label));
      const done=checkpoint?doneIds.has(String(checkpoint.id)):false;
      const activeObjective=!!checkpoint;
      const color=palette[item.type]||"#e2e8f0";
      ctx.fillStyle=done?"rgba(20,83,45,.42)":"rgba(15,23,42,.60)";ctx.strokeStyle=done?"#4ade80":color;ctx.lineWidth=activeObjective?5:3;ctx.beginPath();ctx.arc(item.x,item.y,activeObjective?48:34,0,Math.PI*2);ctx.fill();ctx.setLineDash(activeObjective&&!done?[9,7]:[]);ctx.stroke();ctx.setLineDash([]);
      if(["home","hut","farm","clinic"].includes(item.type)){ctx.fillStyle=item.type==="clinic"?"#f8fafc":"#d6b889";ctx.fillRect(item.x-22,item.y-14,44,30);ctx.fillStyle=item.type==="clinic"?"#ef4444":"#92400e";ctx.beginPath();ctx.moveTo(item.x-27,item.y-14);ctx.lineTo(item.x,item.y-34);ctx.lineTo(item.x+27,item.y-14);ctx.closePath();ctx.fill();}
      else if(item.type==="helicopter"){ctx.fillStyle="#64748b";ctx.beginPath();ctx.ellipse(item.x,item.y,28,12,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#e2e8f0";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(item.x-40,item.y-20);ctx.lineTo(item.x+40,item.y-20);ctx.stroke();}
      else if(item.type==="bridge"){ctx.fillStyle="#8b5e34";ctx.fillRect(item.x-34,item.y-10,68,20);}
      else if(item.type==="cage"){ctx.strokeStyle=color;ctx.lineWidth=3;ctx.strokeRect(item.x-22,item.y-19,44,38);}
      else if(item.type==="den"){ctx.fillStyle="#3f2d22";ctx.beginPath();ctx.ellipse(item.x,item.y,27,19,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#090a0c";ctx.beginPath();ctx.ellipse(item.x,item.y+3,17,11,0,0,Math.PI*2);ctx.fill();}
      else if(item.type==="fire"){ctx.fillStyle="#f97316";ctx.beginPath();ctx.moveTo(item.x,item.y-26);ctx.quadraticCurveTo(item.x+24,item.y+3,item.x,item.y+25);ctx.quadraticCurveTo(item.x-25,item.y+2,item.x,item.y-26);ctx.fill();ctx.fillStyle="#fde047";ctx.beginPath();ctx.moveTo(item.x,item.y-12);ctx.quadraticCurveTo(item.x+11,item.y+4,item.x,item.y+15);ctx.quadraticCurveTo(item.x-11,item.y+4,item.x,item.y-12);ctx.fill();}
      else {ctx.fillStyle=color;ctx.beginPath();ctx.arc(item.x,item.y,10,0,Math.PI*2);ctx.fill();}
      if(item.required){const label=`${done?"✓ ":(activeObjective?"◆ ":"")}${item.label}`;const width=Math.min(220,Math.max(110,label.length*6.3));ctx.fillStyle="rgba(8,15,28,.92)";roundRect(ctx,item.x-width/2,item.y-70,width,25,9);ctx.fill();ctx.strokeStyle=done?"#4ade80":color;ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#f8fafc";ctx.font="900 10px system-ui";ctx.textAlign="center";ctx.fillText(label,item.x,item.y-53);}
    }
    ctx.restore();
  }

  function drawArena(dt=.016){
    const canvas=$("squadArena"),snap=state.snapshot;if(!canvas||!snap)return;
    const help=$("squadPinAssist")?.querySelector("button");
    if(help&&!help.onclick){
      help.onpointerdown=e=>e.stopPropagation();
      help.onclick=e=>{e.stopPropagation();savePartner(remoteSnapshotPlayer()?.tigerPin?.id);};
    }
    sizeArenaCanvas(canvas);
    const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height,now=Number(snap.serverNow||Date.now())+Math.min(1000,Math.max(0,performance.now()-Number(state.snapshotReceivedAt||performance.now())));
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    const worldW=Math.max(w,Number(snap.world?.width||w)),worldH=Math.max(h,Number(snap.world?.height||h));
    const focus=state.local||localSnapshotPlayer()||{x:worldW*.5,y:worldH*.5};
    const targetX=clamp(Number(focus.x)-w*.5,0,Math.max(0,worldW-w)),targetY=clamp(Number(focus.y)-h*.5,0,Math.max(0,worldH-h));
    if(!state.camera.ready){state.camera.x=targetX;state.camera.y=targetY;state.camera.ready=true;}
    else{const cameraBlend=1-Math.pow(1-.16,clamp(dt,0,.1)*60);state.camera.x+=(targetX-state.camera.x)*cameraBlend;state.camera.y+=(targetY-state.camera.y)*cameraBlend;}
    const view={x:state.camera.x,y:state.camera.y,w,h};ctx.clearRect(0,0,w,h);ctx.save();const impactShake=combatPresentation?.shake(Date.now())||{x:0,y:0};ctx.translate(-view.x+impactShake.x,-view.y+impactShake.y);
    const battlefield=window.TigerStrikeBattlefieldRenderer;
    const chapterLevel=Number(snap.storyMissionLevel);
    const activeCampaign=activeSharedStoryBattlefield(snap);
    battlefield?.beginTerrainReactions?.(ctx,{id:`${snap.code}:${snap.startedAt}`,now:performance.now(),view,waterZones:snap.waterZones,
      riverCrossing:snap.status==='active',
      footingLevel:activeCampaign?chapterLevel:0,footingSite:squadFootingSite(snap,worldW,worldH),directionalActors:snap.status==='active'});
    drawExpandedDistrict(ctx,snap,view);
    const mountainSnow=activeCampaign&&chapterLevel>=52&&chapterLevel<=60&&Number(snap.mission?.snowstormIntensity)>0;
    if(mountainSnow)drawSnowstormOverlay(ctx,snap,view,now,canvas.getBoundingClientRect().width<=500||window.TigerSmoothPlay?.policy()?.battery);
    if(!snap.shelter&&snap.rescueHouse && (snap.securedCivilianIds||[]).length){
      ctx.fillStyle='#bbf7d0';ctx.font='900 13px system-ui';ctx.textAlign='center';
      ctx.fillText(`${snap.securedCivilianIds.length} SAFE • INSIDE`,snap.rescueHouse.x,snap.rescueHouse.y-146);
    }
    window.TigerStrikeBattlefieldRenderer?.drawBattlefieldFinish?.(ctx,view,{now,mission:snap.mission,light:false});
    const uiScale=w/Math.max(1,canvas.getBoundingClientRect().width);
    if(snap.shelter){
      const advance=snap.paused||snap.status!=='active'?0:Math.max(0,now-Number(snap.serverNow||now));
      battlefield?.drawMissionShelter?.(ctx,snap.shelter,{view,viewer:focus,people:snap.civilians,
        clock:snap.shelterClock+advance,now,uiScale,quiet:window.TigerSmoothPlay?.policy()?.battery,boarding:!!snap.expedition?.boardingStartedAt});
    }
    drawSharedMissionTruth(ctx,snap,view,now,uiScale);
    for(const gate of snap.trailGates||[]){
      window.TigerStrikeBattlefieldRenderer?.drawTrailGate?.(ctx,gate,gate.record,now,view,uiScale);
    }
    const uses=(snap.players||[]).map(p=>p.fieldOps?.cacheOpenedAt).filter(at=>at>0);
    const sharedCrateAt=uses.length?Math.min(...uses):0;
    if(snap.launchType==='shared-story'&&snap.fieldVersion===1){
      window.TigerFieldOperations?.draw(ctx,{level:snap.storyMissionLevel,world:snap.world,view,state:{...localSnapshotPlayer()?.fieldOps,towerUntil:snap.fieldTowerUntil},
        lead:snap.fieldLead,tigers:snap.tigers,now:Number(snap.fieldNow||0)+(snap.paused?0:Math.max(0,now-Number(snap.serverNow||now))),
        wallNow:now,sharedCrateAt,uiScale});
    }else if(snap.fieldCrate){
      window.TigerFieldOperations?.drawSupplyCrate(ctx,snap.fieldCrate,{wallNow:now,openedAt:sharedCrateAt,collected:!!localSnapshotPlayer()?.fieldOps?.collected,uiScale,view});
    }
    const inView=(point,pad=220)=>window.TigerSmoothPlay?.visible?window.TigerSmoothPlay.visible(point,view,pad):true;
    const visibleTigers=(snap.tigers||[snap.boss]).filter(t=>t&&inView(t,t.carcass?480:220));
    const aboard=!!snap.expedition?.ferry?.active;
    if(aboard)drawExpeditionFerry(ctx,snap,now);
    for(const player of snap.players||[]){
      const effect=player.rescueTool?.effect;
      if(effect?.kind==='trap'&&inView(effect))window.TigerRescueTools?.drawEffect(ctx,effect,now);
    }
    const rescue=window.TigerCivilianRescue;
    const civilianPoses=new Map();
    const combatTarget=nearestActiveTiger();
    const frameAt=performance.now();
    const soldiers=(aboard?[]:snap.players||[]).map(p=>{
      const mine=Number(p.userId)===viewerId(),source=mine&&state.local?state.local:p;
      const remote=mine ? null : (state.remoteDraw.get(p.userId) || squadMotion.accept(null, p, frameAt, snap.world));
      const draw=mine ? { x:Number(source.x), y:Number(source.y) } : { x:Number(remote.drawX), y:Number(remote.drawY) };
      if(!mine){
        const inWater=coopSwimmingAt(remote.x,remote.y);
        const roleSpeed=p.role==="tracker"?1.08:(p.role==="assault"?.96:1);
        const routeMultiplier=clamp(Number(snap.mission?.livingWorld?.support?.routeSpeedMul||1),1,1.12);
        const speed=185*roleSpeed*(inWater?Math.min(.75,clamp(Number(snap.mission?.waterSlowMultiplier||.75),.35,1)):1)*routeMultiplier;
        const next=squadMotion.step(remote, frameAt, dt, speed, snap.world);
        if(snap.trailGates?.length||snap.shelter){
          const step=squadGateStep(snap,{x:remote.drawX,y:remote.drawY},{x:next.drawX,y:next.drawY},now);
          next.drawX=step.x;next.drawY=step.y;
        }
        state.remoteDraw.set(p.userId,next);
        draw.x=next.drawX;draw.y=next.drawY;
      }
      const roll=window.TigerEncounters?.rollPose?.(p,now);
      if(roll){
        const follow=Math.min(1,roll.progress**4);
        draw.x=roll.x+(draw.x-roll.x)*follow;
        draw.y=roll.y+(draw.y-roll.y)*follow;
      }
      const impact=!roll&&window.TigerEncounters?.impactFrame?.(p.lastTigerImpact,p,now,snap.code+":"+snap.startedAt);
      if(impact){
        // Remote interpolation and the reaction must never add two knockbacks.
        draw.x=source.x+impact.dx;draw.y=source.y+impact.dy;
        if(!mine){
          const next=state.remoteDraw.get(p.userId);
          next.drawX=source.x;next.drawY=source.y;
        }
      }
      const aimTarget=soldierAimTarget(p,mine,now,combatTarget);
      const face=aimTarget?Math.atan2(aimTarget.y-draw.y,aimTarget.x-draw.x):Number(source.face||0);
      const key=String(p.userId),point={...draw,face};
      const prior=window.TigerSoldierMotion?.sample(state.walkVisual.get(key),point,frameAt)||{...point,phase:0,blend:0};
      state.walkVisual.set(key,prior);
      const release=snap.status!=='active'||snap.paused||aimTarget||now-Number(p.lastAttackAt||0)<550||
        now-Number(p.lastRollAt||0)<650||(mine&&Math.hypot(state.controller?.aimX||0,state.controller?.aimY||0)>.3);
      const pair=rescue?.supportPair(snap.civilians,{...p,...draw},now,{
        owns:c=>c.followingUserId===p.userId,release:release||coopSwimmingAt(draw.x,draw.y),
        phase:prior.phase,pace:prior.blend,
        canReach:c=>!coopSwimmingAt(c.x,c.y)&&!coopSwimmingAt((c.x+draw.x)/2,(c.y+draw.y)/2)
      });
      if(pair)civilianPoses.set(pair.id,pair.civilian);
      return {p,source,draw,mine,prior,aimTarget,roll,impact,escort:pair?.soldier};
    });
    const boarding=!!snap.expedition?.boardingStartedAt&&(snap.expedition.boat||snap.expedition.helicopter);
    const civilianUiScale=Math.max(1,Math.min(2.5,w/Math.max(1,canvas.getBoundingClientRect().width)));
    const landingLabels=civilianUiScale>1.45&&storyHelicopterPadId(snap)?[]:null;
    const quietCivilians=!!(window.TigerCombatFeel?.settings()?.reducedFlashes||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    for(const civ of snap.civilians||[]){
      if(snap.shelter&&civ.shelterHandoff||aboard&&civ.following)continue;
      const arrival=boarding?rescue?.arrivalFrame(civ.rescueArrival,now):rescue?.shelterFrame(civ.rescueArrival,civ,now);
      if(inView(arrival&&!arrival.done?arrival:civ)){
        const labels=landingLabels&&distance(civ,snap.extraction)<snap.extraction.r+190?landingLabels:null;
        drawStoryCivilian(ctx,civ,(snap.rescuedIds||[]).includes(civ.id),arrival,civilianPoses.get(civ.id),civilianUiScale,quietCivilians,labels);
      }
      else state.civilianDraw?.delete(`${snap.code}:${snap.startedAt}:${civ.id}`);
    }
    for(const tiger of visibleTigers)drawTigerCage(ctx,tiger,now);
    for(const tiger of visibleTigers)drawTigerCarcass(ctx,tiger,now);
    const pinned=remoteSnapshotPlayer();
    const sharedPin=state.open&&!snap.paused&&snap.status==="active"&&window.TigerPin?.drawPartner&&pinned?.tigerPin;
    for(const tiger of visibleTigers)if(tiger.id!==sharedPin?.tigerId)drawStoryTiger(ctx,tiger,now,soldiers);
    for(const tiger of snap.tigers||[])if(!visibleTigers.includes(tiger))state.walkVisual.delete(`tiger:${tiger.id}`);
    for(const frame of soldiers){
      const {p,source,draw,mine}=frame;
      if(sharedPin&&p.userId===pinned.userId)continue;
      ctx.globalAlpha=p.online===false?.5:1;drawStorySoldier(ctx,p,source,draw,mine,frame);ctx.globalAlpha=1;
    }
    drawPartnerPin(ctx,snap,now,soldiers);
    battlefield?.drawCanopyForeground?.(ctx);
    battlefield?.drawMountainForeground?.(ctx);
    battlefield?.endTerrainReactions?.(ctx);
    combatPresentation?.draw(ctx,Date.now());
    reactionPresentation?.draw(ctx,Date.now(),window.TigerCombatFeel?.settings(),view);
    drawFieldRadio(ctx);
    if(Date.now()<rescueToolPreviewUntil){const mine=localSnapshotPlayer();window.TigerRescueTools?.drawPreview(ctx,window.TigerRescueTools?.preview(mine?.rescueTool,snap.players||[],snap.civilians||[],state.local||mine));}
    for(const player of (snap.players||[])){
      const effect=player.rescueTool?.effect;
      if(effect?.kind==='trap')continue;
      window.TigerRescueTools?.drawEffect(ctx,effect?.kind==='flare'?{...effect,eliteAppearance:player.eliteAppearance,target:window.TigerFieldRadio?.guide(snap,player.userId)}:effect?{...effect,eliteAppearance:player.eliteAppearance}:effect,now);
    }
    wildlifePresentation?.draw(ctx,now,window.TigerCombatFeel?.settings()||{});
    const stormExtraction=snap.launchType==="storm-extraction";
    const clearerWarning=stormExtraction||snap.launchType==="live-squad"||Number(snap.mission?.nightVisibilityIntensity)>0;
    const arenaCssWidth=canvas.getBoundingClientRect().width;
    const warningScale=Math.max(1,canvas.width/Math.max(1,arenaCssWidth)*1.12);
    const compactDirectionalFight=arenaCssWidth<=500;
    if(snap.status==='active'&&!snap.paused&&!state.local?.downed&&combatTarget){
      const status=window.TigerPlayerExperience?.captureStatus(combatTarget,{survival:!!snap.mission?.survival,threshold:.30,tranqReady:Number(state.profile?.ammo?.tranq||0)>0});
      if(localSnapshotPlayer()?.eliteAppearance?.weapon==='wildlife_tranq'&&!snap.mission?.survival)window.TigerWildlifeTranq?.drawFeedback(ctx,combatTarget,status);
      window.TigerCombatInterface?.drawAim(ctx,state.local,combatTarget,{range:combatTarget.boss?178:164,mode:localSnapshotPlayer()?.ammoMode});
      const labelTigers=compactDirectionalFight?visibleTigers:[combatTarget];
      const hideLabel=labelTigers.some(tiger=>!tiger.defeated&&!tiger.captured&&(tiger.attackWarnings||[])
        .some(warning=>now>=warning.startedAt&&now<warning.resolveAt&&Number(tiger.lastRubberHitAt||0)<=Number(warning.startedAt||0)));
      window.TigerCombatReactions?.drawTarget(ctx,combatTarget,status,{hideLabel,uiScale:canvas.width/Math.max(1,canvas.getBoundingClientRect().width),inRange:distance(state.local,combatTarget)<=(combatTarget.boss?178:164),radius:combatTarget.boss?52:38,view});
    }
    if(!mountainSnow)drawSnowstormOverlay(ctx,snap,view,now);
    // Known mission destinations stay above decorative art and visibility FX.
    const drawBeacon=window.TigerStrikeBattlefieldRenderer?.drawObjectiveBeacon;
    if(drawBeacon){
      const completed=new Set((snap.checkpointCompletedIds||[]).map(String));
      for(const point of snap.checkpoints||[])if(!completed.has(String(point.id)))drawBeacon(ctx,{...point,label:point.label||'MISSION CHECKPOINT'},view);
      if(!snap.shelter&&snap.rescueHouse&&Number(snap.mission?.rescueRequired||0)>0)drawBeacon(ctx,{...snap.rescueHouse,label:'RESCUE SAFE HOUSE',color:'#86efac'},view);
      if(snap.extraction){
        const pad=(snap.expedition?.id==='mountain-sos'&&snap.expedition.helicopter)||storyHelicopterPadId(snap);
        const boat=snap.mission?.extractionType==='boat';
        const label=pad?'LANDING ZONE':stormExtraction?'STORM EXTRACTION':boat?(snap.expedition?'BOARDING DOCK':'RESCUE BOAT'):'SQUAD EXTRACTION';
        drawBeacon(ctx,{...snap.extraction,y:snap.extraction.y+(pad?snap.extraction.r+47:0),label,
          color:pad||boat||stormExtraction?'#7dd3fc':'#86efac'},view);
      }
    }
    ctx.restore();
    if(!clearerWarning){
      const grade=ctx.createLinearGradient(0,0,0,h);grade.addColorStop(0,"rgba(186,230,253,.055)");grade.addColorStop(.58,"rgba(255,255,255,0)");grade.addColorStop(1,"rgba(2,6,23,.18)");ctx.fillStyle=grade;ctx.fillRect(0,0,w,h);
      const vignette=ctx.createRadialGradient(w*.5,h*.46,Math.min(w,h)*.22,w*.5,h*.46,Math.max(w,h)*.72);vignette.addColorStop(.62,"rgba(2,6,23,0)");vignette.addColorStop(1,"rgba(2,6,23,.28)");ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
    }
    ctx.fillStyle="rgba(2,6,23,.84)";roundRect(ctx,18,18,350,54,12);ctx.fill();ctx.fillStyle="#d1fae5";ctx.font="950 16px system-ui";ctx.textAlign="left";ctx.fillText(sharedStoryActive()?`STORY MISSION ${Math.max(1,Number(snap.storyMissionLevel||1))} • ${String(snap.mission?.chapterName||"STORY DISTRICT").toUpperCase()}`:String(selectedOperation().mapLabel||"SPECIAL OPERATION").toUpperCase(),34,43);ctx.fillStyle="#93c5fd";ctx.font="850 12px system-ui";ctx.fillText(`${Math.round(worldW/100)/10}km × ${Math.round(worldH/100)/10}km • CAMERA FOLLOW`,34,61);
    drawCoopMiniMap(ctx,snap,view,w);drawOffscreenTeammate(ctx,snap,view,w,h);
    // Attack cues belong above the scene grade and map labels and keep their server positions.
    if(snap.status==='active'&&!snap.paused){
      ctx.save();ctx.translate(-view.x+impactShake.x,-view.y+impactShake.y);
      for(const tiger of (snap.tigers||[]))for(const warning of (tiger.attackWarnings||[])){
        if(!tiger.defeated&&!tiger.captured&&Number(tiger.lastRubberHitAt||0)<=Number(warning.startedAt||0))window.TigerEncounters?.drawWarning(ctx,tiger,warning,now,{viewerId:viewerId(),view,uiScale:warningScale,labelAboveTiger:compactDirectionalFight});
      }
      ctx.restore();
    }
  }

  function startParam(){
    const direct = String(tgApp?.initDataUnsafe?.start_param || "").trim();
    if(direct) return direct;
    try{ const params=new URLSearchParams(location.search);return String(params.get("tgWebAppStartParam")||params.get("startapp")||"").trim(); }catch(error){ return ""; }
  }
  async function resumeSavedRoom(record){
    if(!record || !hasTelegramAuth()) return;
    state.code = cleanCode(record.code);
    state.launchType = normalizeLaunchType(record.launchType);
    state.storyMissionLevel = Math.max(0, Math.floor(Number(record.storyMissionLevel || 0)));
    state.postCampaignOperation = record.postCampaignOperation || null;
    open({ storyMissionLevel:state.storyMissionLevel, launchType:state.launchType, postCampaignOperation:state.postCampaignOperation });
    setMessage(`Reconnecting to ${missionName()}…`);
    try{
      await api("status", { code:state.code });
      setMessage(state.snapshot?.status === "active"
        ? `Reconnected to ${missionName()}. Continue with your teammate.`
        : `Reconnected to ${missionName()}.`);
      startPolling();
    }catch(error){
      resetRoomState();
      state.message = "Your previous squad has ended or expired. Create a new squad or enter a teammate's code.";
      state.error = "";
      updateHeader();
      render();
    }
  }
  function autoJoinFromTelegram(){
    if(!hasTelegramAuth()) return;
    const match=startParam().match(/^squad_([A-Z0-9]{6})$/i);
    if(match){
      window.setTimeout(()=>{const proceed=()=>{open();join(match[1]);};if(window.TigerPlayerHub?.showInvite){window.prepareLiveSquadHub?.();window.TigerPlayerHub.showInvite(match[1].toUpperCase(),proceed);}else proceed();},1400);
      return;
    }
    const savedRoom = readActiveRoom();
    if(savedRoom) window.setTimeout(()=>resumeSavedRoom(savedRoom),1400);
  }


  function pollController(){
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected!==false&&p);
    const input=window.TigerDevicePlay?.readPad(pad,state.controller)||{x:0,y:0,buttons:[],pressed:[]};
    state.controller=input;
    if(!state.open||document.hidden){input.x=input.y=0;return;}
    const dialog=document.querySelector?.('dialog[open]');
    const active=state.snapshot?.status==='active'&&!state.equipmentOpen&&!dialog;
    if(!active||state.snapshot?.paused){
      input.x=input.y=0;
      const root=dialog||$(state.equipmentOpen==='shop'?'shopOverlay':state.equipmentOpen?'invOverlay':'liveSquadOverlay');
      const buttons=Array.from(root?.querySelectorAll?.('button:not(:disabled),input,summary')||[]).filter(b=>b.getClientRects?.().length);
      if(input.pressed[12]||input.pressed[14]||input.pressed[13]||input.pressed[15]){state.controllerFocus=((state.controllerFocus||0)+(input.pressed[12]||input.pressed[14]?-1:1)+buttons.length)%Math.max(1,buttons.length);buttons[state.controllerFocus]?.focus();}
      if(input.pressed[0])buttons[state.controllerFocus||0]?.click();
      if(input.pressed[1]&&state.equipmentOpen)returnFromEquipment();
      if(input.pressed[9]&&state.snapshot?.paused&&!state.equipmentOpen&&!dialog)api('resume').catch(e=>setMessage(e.message,true));
      return;
    }
    if(state.local?.downed||localSnapshotPlayer()?.tigerPin){input.x=input.y=0;return;}
    if((input.buttons[7]||input.pressed[0])&&Date.now()-Number(state.controllerShotAt||0)>=600){const target=nearestActiveTiger();if(target&&distance(state.local,target)<=(target.boss?178:164)&&!state.actionBusy){state.controllerShotAt=Date.now();action('attack');}}
    if(input.pressed[1])action('roll');
    if(input.pressed[2]){
      const pin=remoteSnapshotPlayer()?.tigerPin;
      const button=$(pin?'squadReviveButton':'squadRescueButton');
      if(button&&!button.disabled)button.click();
    }
    if(input.pressed[3])gearCommand('gear-use','field_medkit');
    if(input.pressed[4]&&!state.snapshot?.mission?.survival)action('ammo-mode');
    if(input.pressed[5])action('capture');
    if(input.pressed[6])dispatchCommand('tool-use');
    if(input.pressed[11])gearCommand('gear-use','armor_plate');
    if(input.pressed[9])api('pause',{reason:'controller'}).catch(e=>setMessage(e.message,true));
  }
  const isTypingTarget = (target)=>!!target?.closest?.("input,textarea,select,[contenteditable='true']");
  function clearPresentationInput(){state.controller={x:0,y:0,buttons:[]};state.keys.clear();Object.keys(state.move).forEach(key=>{state.move[key]=false;});state.joystick={active:false,pointerId:null,x:0,y:0};}
  window.addEventListener('combat-comfort-open',clearPresentationInput);
  window.addEventListener('mission-route-open',()=>{clearPresentationInput();if(state.open&&state.code)sync(true).catch(()=>{});});
  window.addEventListener('blur',clearPresentationInput);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearPresentationInput();});
  window.addEventListener("keydown",(event)=>{ if(!state.open||state.equipmentOpen||isTypingTarget(event.target))return;if(document.getElementById('rescueExpeditionDialog')?.open||document.getElementById('rescuePartnersDialog')?.open||document.getElementById('waitingPracticeDialog')?.open||document.getElementById('rescueCardDialog')?.open||document.getElementById('playerLaunchHub')?.open||document.getElementById('rescueEventBoard')?.open||document.getElementById('personalRescueHQ')?.open||document.getElementById('eliteArmory')?.open||document.getElementById('touchLayoutDialog')?.open||document.getElementById('fieldOperationsDialog')?.open)return;if(document.getElementById('combatComfortDialog')?.open||document.getElementById('smoothPlayDialog')?.open||document.getElementById('missionRouteDialog')?.open)return;const key=String(event.key||"").toLowerCase();if(["arrowup","arrowdown","arrowleft","arrowright","w","a","s","d"].includes(key)){event.preventDefault();state.keys.add(key);} });
  window.addEventListener("keyup",(event)=>{ if(isTypingTarget(event.target))return;state.keys.delete(String(event.key||"").toLowerCase()); });
  let squadLandscape=window.innerWidth>window.innerHeight;
  function resizeSquadField(){
    clearPresentationInput();
    const landscape=window.innerWidth>window.innerHeight,changed=landscape!==squadLandscape;
    squadLandscape=landscape;
    if(!state.open)return;
    drawArena();
    if(changed){
      focusSquadBattlefield();
      window.requestAnimationFrame(focusSquadBattlefield);
    }
  }
  window.addEventListener('resize',resizeSquadField);
  window.visualViewport?.addEventListener('resize',resizeSquadField);
  window.openLiveSquadOps=open;
  window.openLiveSquadStoryMission=(storyMissionLevel=1)=>open({ storyMissionLevel });
  window.openLiveSquadPostCampaignCrisis=(postCampaignOperation)=>open({ launchType:postCampaignOperation?.launchType, postCampaignOperation });
  window.closeLiveSquadOps=close;
  window.liveSquadCreate=create;
  window.liveSquadJoin=()=>join();
  window.liveSquadChooseRole=chooseRole;
  window.liveSquadInvite=invite;
  window.liveSquadStart=start;
  window.liveSquadAction=action;
  window.liveSquadClaim=claim;
  window.liveSquadLeave=leave;
  window.liveSquadCopyCode=copyCode;
  window.TigerLiveSquad = Object.freeze({
    async startExpedition({mode,code,route,replay,expeditionId='river-gate'}){
      if(state.snapshot){
        if(!expeditionActive()||state.code!==code)throw Error('Finish or leave the current squad first.');
        await api('status',{code});
        open();startPolling();
        return;
      }
      const type=mode==='solo'?'expedition-solo':'expedition-squad';
      const result=await (mode==='resume'?api('join',{code}):api('create',{launchType:type,expeditionId,expeditionRoute:route,expeditionReplay:replay}));
      state.code=result.snapshot.code;
      open();
      setMessage(mode==='resume'?'Expedition stage restored.':mode==='solo'?'Ready to deploy Solo.':'Invite a teammate, then both confirm ready.');
    },
    async startRescueEvent(mode){
      if(state.snapshot)throw Error('Finish or leave your current squad before starting the rescue event.');
      const type=mode==='solo'?'monsoon-solo':'monsoon-rescue';open({launchType:type});
      const result=await api(mode==='match'?'quick-match':'create',{launchType:type});state.code=result.snapshot.code;startPolling();setMessage(mode==='solo'?'Solo event ready. Choose a role and Start Solo Now.':mode==='match'?(result.snapshot.memberCount===2?'Event teammate found. Choose roles and start.':'Searching for a real event teammate. Choose a role while you wait, or Leave Squad to cancel.'):'Event squad ready. Invite one teammate, choose roles and start.');return true;
    },
    reportContext:()=>({mode:"Co-op",mission:Number(state.snapshot?.storyMissionLevel||0),scene:state.equipmentOpen||((state.snapshot?.status==="complete"||state.snapshot?.status==="failed")?"results":state.snapshot?.status==="active"?"mission":"hq")}),
    returnFromEquipment,
    openArmory:openSquadArmory,
    openPersonalHQ,rescueHqProfile,
    equipmentOpen:()=>state.equipmentOpen,
    isOpen:()=>state.open,
    pollController,
  });
  window.addEventListener("load",autoJoinFromTelegram,{once:true});
  window.addEventListener('battlefield-layout-change',()=>{clearPresentationInput();window.TigerBattlefieldAwareness?.applyLayout();});
})();
