const { json, readJsonBody } = require("../_lib/http");
const { telegramBotApi } = require("../_lib/telegram-api");
const { validateTelegramInitData } = require("../_lib/telegram-auth");
const { getCommunitySnapshot } = require("../_lib/community");
const { storageMode } = require("../_lib/metrics-store");
const expedition=require("../../rescue-expedition");
const postCampaign = require("../../post-campaign");
const {
  readPersonalHq,
  ROLE_DEFS,
  expeditionStatus,
  COOP_GEAR_CATALOG,
  cleanCode,
  createSession,
  quickMatch,
  joinSession,
  readSession,
  buildSnapshot,
  updateOwnPresence,
  applyAction,
  claimReward,
  applyCoopEquipmentAction,
  equipCoopMasteryReward,
  readCoopProfile,
  closeSession,
  ensureLiveSession,
  userIdOf,
} = require("../_lib/squad-session");

function envText(name){ return String(process.env[name] || "").trim(); }
function botUsername(){
  return (envText("TELEGRAM_BOT_USERNAME") || envText("TELEGRAM_BOT_PUBLIC_USERNAME")).replace(/^@+/, "");
}
let discoveredBotUsername = "";
async function resolveBotUsername(botToken){
  const configured = botUsername();
  if(configured) return configured;
  if(discoveredBotUsername) return discoveredBotUsername;
  try{
    const bot = await telegramBotApi("getMe", {}, botToken);
    discoveredBotUsername = String(bot?.username || "").trim().replace(/^@+/, "");
  }catch(error){}
  return discoveredBotUsername;
}
function appLink(code, username=""){
  return username && code ? `https://t.me/${username}?startapp=${encodeURIComponent(`squad_${code}`)}` : "";
}

async function prepareInvite(botToken, user, session){
  const username = await resolveBotUsername(botToken);
  const playUrl = appLink(session.code, username);
  const community = await getCommunitySnapshot({ botToken, userId:userIdOf(user) });
  const sharedStory = session.launchType === "shared-story";
  const crisis = postCampaign.crisisByLaunchType(session.launchType);
  const operation = {
    "monsoon-rescue":{id:"monsoon",name:"Operation: Monsoon Rescue",button:"Join Monsoon Rescue",heading:"MONSOON RESCUE TEAMMATE REQUEST",detail:"Rescue five stranded villagers, capture the marked tiger alive and board the river boat together during the live rescue event."},
    "tiger-den":{
        id:"tiger_den",
        name:"Tiger Den Assault",
        button:"🪨 Join Tiger Den Assault",
        heading:"🪨 TIGER DEN ASSAULT REQUEST",
        detail:"Rescue two trapped field specialists, clear the den guards, defeat Stoneclaw Alpha, revive each other, and extract together.",
      },
    "village-siege":{
        id:"village_siege",
        name:"Village Siege",
        button:"🏘️ Join Village Siege",
        heading:"🏘️ VILLAGE SIEGE TEAMMATE REQUEST",
        detail:"Rescue five trapped villagers, clear the siege pack, defeat Ironmane Alpha, revive each other, and extract together.",
      },
    "convoy-rescue":{
        id:"convoy_rescue",
        name:"Convoy Rescue",
        button:"🚚 Join Convoy Rescue",
        heading:"🚚 CONVOY RESCUE TEAMMATE REQUEST",
        detail:"Rescue four stranded convoy crew members, clear the road ambush, defeat Roadclaw Alpha, revive each other, and extract together.",
      },
    "alpha-hunt":{
        id:"alpha_hunt",
        name:"Alpha Hunt",
        button:"🎯 Join Alpha Hunt",
        heading:"🎯 ALPHA HUNT TEAMMATE REQUEST",
        detail:"Rescue two injured trackers, clear three elite tigers, defeat Ghoststripe Alpha, revive each other, and extract together.",
      },
    "storm-extraction":{
        id:"storm_extraction",
        name:"Storm Extraction",
        button:"⛈️ Join Storm Extraction",
        heading:"⛈️ STORM EXTRACTION TEAMMATE REQUEST",
        detail:"Rescue three stranded evacuation specialists, clear the storm pack, defeat Tempest Alpha, revive each other, and reach storm extraction together.",
      },
    "expedition-squad":{
        id:"rescue_expedition",
        name:`${expedition.definition(session.expedition?.id).title} · Stage ${session.expedition?.stage}`,
        button:"🛟 Join Rescue Expedition",
        heading:`🛟 ${expedition.definition(session.expedition?.id).title.toUpperCase()}`,
        detail:`Join this private expedition at Stage ${session.expedition?.stage}. Both players confirm ready before deployment.`,
      },
    "endless-survival":{
        id:"endless_survival",
        name:"Endless Survival",
        button:"♾️ Join Endless Survival",
        heading:"♾️ ENDLESS SURVIVAL TEAMMATE REQUEST",
        detail:"Kill-only operation: Real ammunition only, no Rubber rounds, and no captures. Clear Wave 3, then extract together or keep fighting for a larger payout.",
      },
  }[session.launchType] || {
        id:"night_fang",
        name:"Operation Night Fang",
        button:"🐅 Join Operation Night Fang",
        heading:"🐅 NIGHT FANG TEAMMATE REQUEST",
        detail:"Rescue four civilians, defeat the tiger pack and Night Fang Alpha, revive each other, and extract together.",
      };
  const buttons = [];
  const sharedLevel = Math.max(1, Number(session.storyMissionLevel || 1));
  if(playUrl) buttons.push([{ text:crisis ? `${crisis.icon} Join ${crisis.name}` : (sharedStory ? `📖 Join Story Mission ${sharedLevel}` : operation.button), url:playUrl }]);
  if(community.joinUrl) buttons.push([{ text:`👥 Join ${community.title}`.slice(0, 64), url:community.joinUrl }]);
  const missionName = crisis?.name || (sharedStory ? `Shared Story Mission ${Math.max(1, Number(session.storyMissionLevel || 1))}` : operation.name);
  const shareText = [
    crisis ? `${crisis.icon} LIVING WORLD CRISIS TEAMMATE REQUEST` : (sharedStory ? `📖 STORY MISSION ${sharedLevel} TEAMMATE REQUEST` : operation.heading),
    `I need one teammate for ${missionName}.`,
    crisis
      ? `${crisis.desc} You can join this operation even if I already deployed.`
      : sharedStory
      ? `Play Story Mission ${sharedLevel} together on the shared map, finish its real objective, and extract.`
      : operation.detail,
    `Squad code: ${session.code}`,
  ].join("\n\n");
  const result = {
    type:"article",
    id:`${sharedStory ? `story_m${sharedLevel}` : operation.id}_${session.code}`.slice(0, 64),
    title:`Join ${missionName}`,
    description:`Private two-player Tiger Strike squad • Code ${session.code}`,
    input_message_content:{
      message_text:shareText,
    },
  };
  if(buttons.length) result.reply_markup = { inline_keyboard:buttons };
  let prepared = null;
  let preparedError = "";
  try{
    prepared = await telegramBotApi("savePreparedInlineMessage", {
      user_id:userIdOf(user),
      result,
      allow_user_chats:true,
      allow_group_chats:true,
      allow_channel_chats:false,
      allow_bot_chats:false,
    }, botToken);
  }catch(error){
    // Older Telegram clients/bots may not support prepared messages. The
    // ordinary Telegram share URL below is a fully functional fallback.
    preparedError = String(error?.message || "Prepared message unavailable.").slice(0, 180);
  }
  return {
    preparedMessageId:String(prepared?.id || ""),
    expirationDate:Number(prepared?.expiration_date || 0),
    preparedError,
    playUrl,
    shareText,
    botUsername:username,
    community,
  };
}

module.exports = async function handler(req, res){
  if(req.method === "GET"){
    const storage = storageMode();
    return json(res, 200, { ok:true, service:"live-squad", storage, durable:storage === "kv" });
  }
  if(req.method !== "POST") return json(res, 405, { ok:false, error:"Method not allowed." });
  try{
    const botToken = envText("TELEGRAM_BOT_TOKEN");
    if(!botToken) return json(res, 500, { ok:false, error:"Telegram bot is not configured." });
    const body = readJsonBody(req);
    const initData = String(body?.initData || "");
    if(!initData) return json(res, 400, { ok:false, error:"Open Live Squad Operations inside Telegram." });
    const { user } = validateTelegramInitData(initData, botToken);
    const action = String(body?.action || "status").trim().toLowerCase();
    const requestRoom=action!=='create'&&body.code?await readSession(cleanCode(body.code)):null;
    const rescueType=['create','quick-match'].includes(action)?String(body.launchType||'').trim().toLowerCase():requestRoom?.launchType;
    return await require('../_lib/rescue-profile-scope').run(rescueType,async()=>{
    if(action==='expedition-status'){
      const run=await expeditionStatus(user,body.expeditionId,body.own===true);
      return json(res,200,{ok:true,expedition:run,mastery:await require('../_lib/expedition-mastery-store').read(userIdOf(user))});
    }
    if(action==='expedition-release'){
      if(typeof body.residentId!=='string'||body.residentId.length>300)throw Error('Choose a recorded resident.');
      const mastery=await require('../_lib/expedition-mastery-store').release(userIdOf(user),body.residentId);
      return json(res,200,{ok:true,mastery});
    }
    if(action==='expedition-outfit'){
      if(typeof body.itemId!=='string'||body.itemId&&!expedition.definition(body.itemId))throw Error('Choose an available expedition outfit.');
      const mastery=await require('../_lib/expedition-mastery-store').equip(userIdOf(user),body.itemId);
      return json(res,200,{ok:true,mastery});
    }
    if(action === 'hq-profile')return json(res,200,{ok:true,...await readPersonalHq(user,cleanCode(body?.code))});
    if(action === "profile"){
      return json(res, 200, { ok:true, profile:await readCoopProfile(user), profileScope:require('../_lib/rescue-profile-scope').suffix(), gearCatalog:COOP_GEAR_CATALOG });
    }
    if(action === 'mastery-equip'){
      return json(res,200,{ok:true,profile:await equipCoopMasteryReward(user,body?.itemId),profileScope:require('../_lib/rescue-profile-scope').suffix()});
    }
    if(action === "gear-buy" || action === "gear-equip"){
      if(action==='gear-equip'&&requestRoom?.status==='waiting'&&requestRoom.memberIds.includes(userIdOf(user)))await require('../_lib/squad-session').invalidateReady(requestRoom,userIdOf(user));
      return json(res, 200, { ok:true, profile:await applyCoopEquipmentAction(null, user, action, body || {}), profileScope:require('../_lib/rescue-profile-scope').suffix(), gearCatalog:COOP_GEAR_CATALOG });
    }
    let session = null;

    if(action === "create"){
      const requestedStoryLevel = Math.max(0, Math.min(100, Math.floor(Number(body?.storyMissionLevel || 0))));
      const requestedLaunchType = String(body?.launchType || "").trim().toLowerCase();
      session = await createSession(user, {
        storyMissionLevel:requestedStoryLevel,
        launchType:requestedLaunchType === "shared-story" && requestedStoryLevel >= 1 && requestedStoryLevel <= 100
          ? "shared-story"
          : ([...expedition.types,"monsoon-solo","monsoon-rescue","tiger-den","village-siege","convoy-rescue","alpha-hunt","storm-extraction","endless-survival", ...postCampaign.CRISIS_TYPES.map((row)=>row.coopLaunchType)].includes(requestedLaunchType) ? requestedLaunchType : "live-squad"),
        expeditionId:body.expeditionId,expeditionRoute:body.expeditionRoute,expeditionReplay:body.expeditionReplay===true,
        postCampaignOperation:body?.postCampaignOperation,readyCheck:body.readyCheck===true,
      });
    }else if(action === "quick-match"){
      const requestedStoryLevel = Math.max(0, Math.min(100, Math.floor(Number(body?.storyMissionLevel || 0))));
      const requestedLaunchType = String(body?.launchType || "").trim().toLowerCase();
      session = await quickMatch(user, {
        readyCheck:body.readyCheck===true,
        storyMissionLevel:requestedStoryLevel,
        launchType:requestedLaunchType === "shared-story" && requestedStoryLevel >= 1 && requestedStoryLevel <= 100
          ? "shared-story"
          : (["monsoon-rescue","tiger-den","village-siege","convoy-rescue","alpha-hunt","storm-extraction","endless-survival"].includes(requestedLaunchType) ? requestedLaunchType : "live-squad"),
      });
    }else if(action === "join"){
      if(requestRoom?.readyVersion===1&&body.readyCheck!==true)throw Error('Reopen Tiger Strike to join this squad with ready-check support.');
      session = await joinSession(cleanCode(body?.code), user);
    }else{
      session = requestRoom;
      ensureLiveSession(session);
      if(!session.memberIds.includes(userIdOf(user))) throw new Error("Join this squad before using it.");
    }

    let invitation = null;
    let reward = null;
    if(action === "sync" || action === "status" || action === "role"){
      if(action==='status'&&session.expedition)await require('../_lib/rescue-expedition-store').remember(session,userIdOf(user));
      await updateOwnPresence(session, user, body?.player || (action === "role" ? { role:body?.role } : {}));
    }else if(["ready","organizer-apply","start","restart","continue","replay","handoff","vote","radio","tool-select","tool-use","route-choice","field-use","trail-gate-open","expedition-continue","expedition-mode","expedition-ferry","expedition-interact","escort-offer","escort-accept","escort-decline","escort-recover","pause","resume","roll","ammo-mode","attack","capture","rescue","deliver","revive","pin-assist"].includes(action)){
      session = await applyAction(session, user, action, body || {});
    }else if(["gear-buy","gear-equip","gear-use"].includes(action)){
      await applyCoopEquipmentAction(session, user, action, body || {});
    }else if(action === "invite"){
      invitation = await prepareInvite(botToken, user, session);
    }else if(action === "claim"){
      reward = await claimReward(session, user);
    }else if(action === "leave"){
      await closeSession(session, user,body);
      return json(res, 200, { ok:true, left:true });
    }

    session = await readSession(session.code);
    ensureLiveSession(session);
    const snapshot = await buildSnapshot(session, userIdOf(user));
    return json(res, 200, {
      ok:true,
      storage:storageMode(),
      snapshot,
      ...(['create','join','quick-match'].includes(action)?{profile:await readCoopProfile(user),gearCatalog:COOP_GEAR_CATALOG,profileScope:require('../_lib/rescue-profile-scope').suffix()}:{}),
      invitation,
      reward,
      roles:Object.values(ROLE_DEFS).map(({ key, label, damage, maxHp, speed })=>({ key, label, damage, maxHp, speed })),
    });
    });
  }catch(e){
    return json(res, 400, { ok:false, error:e?.message || "Live squad request failed." });
  }
};
