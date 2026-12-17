// tutorial.js — Tiger Strike Tutorial

(function(){
  const overlay = document.getElementById("tutorialOverlay");
  const titleEl = document.getElementById("tutorialTitle");
  const stepEl = document.getElementById("tutorialStep");
  const textEl = document.getElementById("tutorialText");
  const hintEl = document.getElementById("tutorialHint");
  const cardEl = document.getElementById("tutorialCard");
  const nextBtn = document.getElementById("tutorialNext");
  const skipBtn = document.getElementById("tutorialSkip");
  const arrow = document.getElementById("tutorialArrow");
  const welcomeOverlay = document.getElementById("tutorialWelcomeOverlay");
  const welcomePlayBtn = document.getElementById("tutorialWelcomePlay");
  const welcomeSkipBtn = document.getElementById("tutorialWelcomeSkip");
  const FIRST_LAUNCH_TUTORIAL_KEY = "ts_tutorial_onboarding_v1";
  const phoneLayout = window.matchMedia("(max-width:760px), (orientation:landscape) and (max-height:550px)");
  const phoneLessonLinks = {
    shop:{ label:"Shop", overlay:"shopOverlay", open:() => window.openShop?.() },
    squad_shop:{ label:"Shop", overlay:"shopOverlay", open:() => window.openShop?.() },
    inventory:{ label:"Inventory", overlay:"invOverlay", open:() => window.openInventory?.() },
    cosmetics:{ label:"Inventory", overlay:"invOverlay", open:() => window.openInventory?.() },
    world_map:{ label:"World Map", overlay:"worldMapCampaignOverlay", open:() => window.openWorldMapCampaign?.() }
  };
  const lessonLink = document.getElementById("tutorialLessonLink");
  let highlightedEl = null;
  let welcomeReturn = null;
  let phoneViewport = "";

  function byId(id){ return document.getElementById(id); }
  function visibleEl(id){
    const el = byId(id);
    if(!el) return null;
    if(el.getClientRects().length === 0) return null;
    const style = window.getComputedStyle(el);
    if(style.display === "none" || style.visibility === "hidden") return null;
    return el;
  }
  function visibleSelector(selector){
    const nodes = document.querySelectorAll(selector);
    for(const el of nodes){
      if(!el) continue;
      if(el.getClientRects().length === 0) continue;
      if(window.getComputedStyle(el).display === "none") continue;
      return el;
    }
    return null;
  }
  function overlayVisible(id){
    const el = byId(id);
    if(!el) return false;
    if(el.getClientRects().length === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }
  function stepElapsedMs(){
    const started = Number(window.TigerTutorial?.stepStartedAt || 0);
    return started > 0 ? Math.max(0, Date.now() - started) : 0;
  }
  function stepAgentMoveDistance(){
    const T = window.TigerTutorial;
    const S = getS();
    if(!T || !S?.me) return 0;
    const sx = Number.isFinite(Number(T.stepStartX)) ? Number(T.stepStartX) : Number(T.startX || 0);
    const sy = Number.isFinite(Number(T.stepStartY)) ? Number(T.stepStartY) : Number(T.startY || 0);
    if(!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(Number(S.me.x)) || !Number.isFinite(Number(S.me.y))) return 0;
    return Math.hypot(Number(S.me.x) - sx, Number(S.me.y) - sy);
  }
  function markTutorialAction(action, detail={}){
    const T = window.TigerTutorial;
    if(!T?.isRunning) return false;
    const key = String(T.currentKey || "");
    const type = String(action || "");
    T.actionLog = Array.isArray(T.actionLog) ? T.actionLog.slice(-20) : [];
    T.actionLog.push({ type, key, at:Date.now(), detail });
    T.lastActionType = type;
    T.lastActionAt = Date.now();
    if(["map_tap","joystick_move","gamepad_move","movement"].includes(type)){
      T.mapClicked = true;
      T.movementInputSeen = true;
      if(key === "move") T.stepActionSeen = true;
    }
    if(type === "compact_gear") T.controlsPracticed = true;
    if(type === "sprint") T.sprintUsed = true;
    if(type === "scan") T.scanUsed = true;
    if(type === "lock"){
      T.lockedOnce = true;
      if(detail?.id != null) T.lastLockedTigerId = detail.id;
    }
    if(type === "engage") T.engagedOnce = true;
    if(type === "attack") T.attackedOnce = true;
    if(type === "capture_window") T.captureWindowReached = true;
    if(type === "capture") T.combatOutcome = "CAPTURE";
    if(type === "kill") T.combatOutcome = "KILL";
    if(type === "weapon_switch") T.weaponSwitched = true;
    if(type === "interactable") T.interactableUsed = true;
    if(type === "shield") T.shieldUsed = true;
    if(type === "squad_command") T.squadCommandUsed = true;
    if(type === "squad_formation") T.squadFormationUsed = true;
    if(type === "shop") T.shopOpened = true;
    if(type === "squad_shop") T.squadOpened = true;
    if(type === "inventory") T.inventoryOpened = true;
    if(type === "cosmetics") T.cosmeticsOpened = true;
    if(type === "world_map") T.worldMapOpened = true;
    if(type === "hq") T.hqSeen = true;
    if(type === "secondary") T.secondaryUsed = true;
    return true;
  }
  function agentMovedForTutorial(){
    const T = window.TigerTutorial;
    if(!T) return false;
    if(T.movedOnce === true) return true;
    if(T.stepActionSeen === true && stepElapsedMs() > 180) return true;
    if(T.movementInputSeen === true && stepElapsedMs() > 250) return true;
    if(stepAgentMoveDistance() >= 5) return true;
    // Joystick/map input is enough for the movement lesson on small screens where
    // overlays can make the visible movement shorter than the distance threshold.
    return T.mapClicked === true && stepElapsedMs() > 450;
  }
  function tutorialRecoverableStep(step){
    const key = String(step?.key || "");
    return new Set([
      "move",
      "controls_layout",
      "sprint",
      "combat_buttons",
      "weapon_switch",
      "map_interactables",
      "interactables",
      "shield",
      "squad_command",
      "squad_formation",
      "shop",
      "squad_shop",
      "inventory",
      "cosmetics",
      "world_map"
    ]).has(key);
  }
  function tutorialStepCanNext(step){
    const T = window.TigerTutorial;
    if(!T || !step) return false;
    try{
      if(step.canNext?.()) return true;
    }catch(e){}
    const key = String(step.key || "");
    if(T.autoRecoveredSteps?.[key]) return true;
    if(!tutorialRecoverableStep(step)) return false;
    const elapsed = stepElapsedMs();
    const fastRecover = key === "move" && (T.mapClicked || T.movementInputSeen || stepAgentMoveDistance() > 1) && elapsed > 1200;
    const normalRecover = elapsed > 9000;
    if(fastRecover || normalRecover){
      T.autoRecoveredSteps = T.autoRecoveredSteps || {};
      T.autoRecoveredSteps[key] = Date.now();
      try{ window.toast?.("Tutorial step verified. Continue when ready."); }catch(e){}
      return true;
    }
    return false;
  }
  function markStepStart(step){
    const T = window.TigerTutorial;
    const S = getS();
    if(!T || !step) return;
    T.renderedKey = step.key;
    T.stepStartedAt = Date.now();
    T.stepStartX = Number(S?.me?.x || T.startX || 0);
    T.stepStartY = Number(S?.me?.y || T.startY || 0);
    T.stepStartTargetX = Number(S?.target?.x || T.stepStartX || 0);
    T.stepStartTargetY = Number(S?.target?.y || T.stepStartY || 0);
    T.stepActionSeen = false;
  }
  function tutorialTarget(id){
    const compactKey={compactGear:'gear',scanBtn:'scan',sprintBtn:'sprint',ammoModeBtn:'ammo',secondaryBtn:'tool',shieldBtn:'shield',atkBtn:'fire',captureBtn:'capture',medBtn:'heal',armorBtn:'armor',weaponBtn:'next-weapon',squadCmdBtn:'commands'}[id];
    const compact=compactKey&&window.TigerCompactControls?.hint(compactKey);
    if(compact?.getClientRects().length)return compact;
    if(id === "shopBtn") return visibleEl("shopBtn") || visibleEl("navShopBtn") || visibleSelector('button[onclick*="openShop"]');
    if(id === "invBtn") return visibleEl("invBtn") || visibleEl("navInvBtn") || visibleSelector('button[onclick*="openInventory"]');
    if(id === "scanBtn") return visibleEl("scanBtn") || visibleEl("touchScanBtn");
    if(id === "sprintBtn") return visibleEl("touchSprintBtn");
    if(id === "moveControl") return visibleEl("touchStickShell") || visibleEl("touchStick") || visibleEl("cv");
    if(id === "ammoModeBtn") return visibleEl("touchAmmoModeBtn") || visibleEl("combatAmmoModeBtn");
    if(id === "secondaryBtn") return visibleEl("touchSecondaryBtn") || visibleEl("touchCombatSecondaryBtn") || visibleEl("secondaryActionBtn") || visibleEl("combatSecondaryActionBtn");
    if(id === "shieldBtn") return visibleSelector("[data-shield-btn]") || visibleEl("touchShieldBtn") || visibleEl("combatArmorBtn") || visibleEl("touchCombatArmorBtn");
    if(id === "atkBtn") return visibleEl("atkBtn") || visibleEl("touchAttackBtn") || visibleEl("combatAttackBtn");
    if(id === "captureBtn") return visibleEl("capBtn") || visibleEl("touchCaptureBtn") || visibleEl("combatCaptureBtn");
    if(id === "medBtn") return visibleEl("touchCombatMedkitBtn") || visibleEl("combatMedkitBtn") || visibleEl("touchMedkitBtn");
    if(id === "armorBtn") return visibleEl("touchCombatArmorBtn") || visibleEl("combatArmorBtn") || visibleEl("touchShieldBtn");
    if(id === "weaponBtn") return visibleEl("touchNextWeaponBtn") || visibleEl("combatNextWeaponBtn");
    if(id === "squadCmdBtn") return visibleEl("squadCmdBtn") || visibleEl("squadCmdBtnMobile") || visibleEl("touchSquadWheelBtn");
    if(id === "squadFormBtn") return visibleEl("squadFormBtn") || visibleEl("squadFormBtnMobile");
    if(id === "worldMapBtn") return visibleSelector('button[onclick*="openWorldMapCampaign"]');
    if(id === "hqBtn") return visibleSelector('button[onclick*="openBaseHQ"]') || visibleSelector('button[onclick*="openBaseHQFromLaunchIntro"]');
    if(id === "tabSquad") return visibleEl("tabSquad") || visibleSelector('button[onclick*="shopTab"][onclick*="squad"]');
    if(id === "invTabCosmetics") return visibleEl("invTabCosmetics") || visibleSelector('button[onclick*="inventoryTab"][onclick*="cosmetics"]');
    return visibleEl(id);
  }
  function getS(){
    return (typeof window.getGameState === "function") ? window.getGameState() : window.S;
  }
  function getTutorialConfig(){
    try{
      if(typeof window.getTutorialConfig === "function") return window.getTutorialConfig() || {};
    }catch(e){}
    return {};
  }
  function tutorialAmmoMode(){
    const S = getS();
    const weaponId = String(S?.equippedWeaponId || "");
    return String(S?.ammoModeByWeapon?.[weaponId] || "rubber").toLowerCase();
  }
  function pickTutorialTiger(S){
    if(!S || !Array.isArray(S.tigers)) return null;
    const byId = (id) => S.tigers.find((t)=>t && t.alive && t.id === id) || null;
    const active = byId(Number(S.activeTigerId || 0));
    if(active) return active;
    const locked = byId(Number(S.lockedTigerId || 0));
    if(locked) return locked;
    const alive = S.tigers.filter((t)=>t && t.alive && t.hpMax > 0);
    if(!alive.length) return null;
    alive.sort((a,b)=>((a.hp/a.hpMax) - (b.hp/b.hpMax)));
    return alive[0] || null;
  }
  function parseHudCaptureState(){
    const cfg = getTutorialConfig();
    const defaultCap = Math.max(1, Number(cfg.capturePct || 25));
    const capTxt = byId("capturePctTxt")?.innerText || `${defaultCap}%`;
    const cap = capTxt.match(/(\d+)/);
    const capPct = Number(cap?.[1] || defaultCap);

    const S = getS();
    const tiger = pickTutorialTiger(S);
    if(tiger && tiger.hpMax > 0){
      const hp = Number(tiger.hp || 0);
      const hpMax = Number(tiger.hpMax || 0);
      const ready = hp <= Math.ceil(hpMax * (capPct / 100));
      return { hp, hpMax, capPct, ready };
    }

    const tigerTxt = byId("tigerTxt")?.innerText || "";
    const m = tigerTxt.match(/(\d+)\s*\/\s*(\d+)/);
    if(!m) return null;
    const hp = Number(m[1] || 0);
    const hpMax = Number(m[2] || 0);
    if(!(hpMax > 0)) return null;
    const ready = hp <= Math.ceil(hpMax * (capPct / 100));
    return { hp, hpMax, capPct, ready };
  }
  function captureReadyFromUi(){
    try{
      if(typeof window.tutorialAnyCaptureWindowReady === "function" && window.tutorialAnyCaptureWindowReady()) return true;
      if(typeof window.tutorialCaptureWindowReady === "function" && window.tutorialCaptureWindowReady()) return true;
    }catch(e){}
    const hudState = parseHudCaptureState();
    if(hudState?.ready) return true;
    const capButtons = ["capBtn", "combatCaptureBtn", "touchCaptureBtn"];
    for(const id of capButtons){
      const el = byId(id);
      if(!el) continue;
      if(el.getClientRects().length === 0) continue;
      if(window.getComputedStyle(el).display === "none") continue;
      if(!el.disabled) return true;
    }
    return false;
  }
  function updateWeakenTigerHint(){
    const hudState = parseHudCaptureState();
    if(hudState){
      const pct = Math.max(0, Math.round((hudState.hp / hudState.hpMax) * 100));
      hintEl.innerText = `Current tiger HP: ${Math.round(hudState.hp)}/${Math.round(hudState.hpMax)} (${pct}%). Get to ${hudState.capPct}% or lower.`;
      return;
    }
    hintEl.innerText = "Stay in battle and lower a tiger to capture range.";
  }
  function updateProgressFlags(){
    const T = window.TigerTutorial;
    if(!T?.isRunning) return;
    const S = getS();

    if(S){
      const targetDx = S.target ? Number(S.target.x) - T.stepStartTargetX : 0;
      const targetDy = S.target ? Number(S.target.y) - T.stepStartTargetY : 0;
      const vx = Number(S?.me?._moveVx || 0);
      const vy = Number(S?.me?._moveVy || 0);
      if(T.mapClicked || T.stepActionSeen || Math.hypot(targetDx, targetDy) >= 8 || Math.hypot(vx, vy) >= 0.15){
        T.movementInputSeen = true;
      }
      if(Number.isFinite(T.startX) && Number.isFinite(T.startY) && Number.isFinite(S?.me?.x) && Number.isFinite(S?.me?.y)){
        const dx = Number(S.me.x) - Number(T.startX);
        const dy = Number(S.me.y) - Number(T.startY);
        if(Math.hypot(dx, dy) >= 36) T.movedOnce = true;
      }
      if(stepAgentMoveDistance() >= 8) T.movedOnce = true;
      if(T.currentKey === "move" && agentMovedForTutorial()){
        T.movedOnce = true;
      }
      if(S.inBattle) T.engagedOnce = true;
      const shots = Number(S.stats?.shots || 0);
      if(shots > (T.baseShots || 0)) T.attackedOnce = true;
      if(Number(S.scanPing || 0) > 0 || Number(S.scanTargetTigerId || 0) > 0 || Number(S.scanTargetUntil || 0) > Date.now()) T.scanUsed = true;
      if(Number(S.lockedTigerId || 0) > 0) T.lockedOnce = true;
      if(Number(T.lastLockedTigerId || 0) > 0) T.lockedOnce = true;
      const activeTigerId = Number(S.activeTigerId || 0);
      const tiger = activeTigerId > 0 ? (S.tigers || []).find((it)=>it && it.id === activeTigerId && it.alive) : null;
      if(!T.captureWindowReached){
        let ready = false;
        try{
          ready = captureReadyFromUi();
        }catch(e){}
        if(!ready && Array.isArray(S?.tigers)){
          const capPct = parseHudCaptureState()?.capPct || Math.max(1, Number(getTutorialConfig().capturePct || 25));
          ready = S.tigers.some((it)=>it && it.alive && it.hpMax > 0 && Number(it.hp || 0) <= Math.ceil(Number(it.hpMax || 0) * (capPct / 100)));
        }
        if(!ready && tiger && tiger.hpMax > 0 && (tiger.hp / tiger.hpMax) <= 0.28){
          // Fallback tolerance to avoid step-lock from rounding/cross-frame timing.
          ready = true;
        }
        if(ready) T.captureWindowReached = true;
      }
      const shieldUntil = Number(S.shieldUntil || 0);
      if(shieldUntil > Date.now() && shieldUntil > (T.lastShieldUntil || 0)) T.shieldUsed = true;
      T.lastShieldUntil = shieldUntil;

      // Any interactable activation should count (alarm, barricade, cache).
      if(Array.isArray(S.mapInteractables)){
        for(const it of S.mapInteractables){
          if(!it || !it.id) continue;
          const key = String(it.id);
          const baseline = T.baseInteractables?.[key] || {};
          const curUses = Number.isFinite(Number(it.uses)) ? Number(it.uses) : null;
          const baseUses = Number.isFinite(Number(baseline.uses)) ? Number(baseline.uses) : null;
          const curCd = Number(it.cooldownUntil || 0);
          const baseCd = Number(baseline.cooldownUntil || 0);
          const curActive = Number(it.activeUntil || 0);
          const baseActive = Number(baseline.activeUntil || 0);
          if((baseUses != null && curUses != null && curUses < baseUses) || curCd > baseCd || curActive > baseActive){
            T.interactableUsed = true;
            break;
          }
        }
      }
    }

    if(S?.inBattle || visibleEl("touchAttackBtn") || visibleEl("combatAttackBtn")) T.combatButtonsSeen = true;
    if(captureReadyFromUi()) T.captureButtonReady = true;
    if(S?.evacZone && (S?.evacRoute || S?.extractionSequence || Number(S?.evacDone || 0) > 0)) T.evacRouteSeen = true;

    const shop = byId("shopOverlay");
    if(overlayVisible("shopOverlay")) T.shopOpened = true;
    const squadTab = byId("tabSquad");
    const squadPageVisible = !!(byId("shopList")?.innerText || "").match(/specialist|squad|revive|rescue/i);
    if(T.shopOpened && ((squadTab && squadTab.classList.contains("active")) || squadPageVisible)) T.squadOpened = true;
    if(overlayVisible("invOverlay")) T.inventoryOpened = true;
    const cosmeticsTab = byId("invTabCosmetics");
    const cosmeticsPage = byId("invCosmeticsPage");
    if(T.inventoryOpened && (
      cosmeticsTab?.classList.contains("active") ||
      (cosmeticsPage && window.getComputedStyle(cosmeticsPage).display !== "none") ||
      (byId("invCosmeticSummary")?.innerText || "").length > 0
    )) T.cosmeticsOpened = true;
    if(overlayVisible("worldMapCampaignOverlay")) T.worldMapOpened = true;
    if(overlayVisible("baseHqOverlay") || document.body.classList.contains("baseHqActive") || S?.pauseReason === "base-hq") T.hqSeen = true;
  }
  function canvasClientPoint(x, y){
    const cv = byId("cv");
    if(!cv || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
    const r = cv.getBoundingClientRect();
    let point = { x:Number(x), y:Number(y) };
    try{ point = window.tutorialWorldToScreenPoint?.(Number(x), Number(y)) || point; }catch(e){}
    return {
      x:r.left + (Number(point.x) / Math.max(1, cv.width)) * r.width,
      y:r.top + (Number(point.y) / Math.max(1, cv.height)) * r.height
    };
  }
  function tutorialCanvasTarget(step){
    const S = getS();
    if(!S || !step) return null;
    if(step.arrow === "evacZone") return S.evacZone || null;
    if(step.arrow === "tiger") return pickTutorialTiger(S);
    if(step.arrow === "interactable"){
      const items = (S.mapInteractables || []).filter((item)=>item && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y)));
      items.sort((a,b)=>Math.hypot(a.x-S.me.x,a.y-S.me.y)-Math.hypot(b.x-S.me.x,b.y-S.me.y));
      return items[0] || null;
    }
    return null;
  }
  function tutorialTargetRect(step){
    const canvasTarget = tutorialCanvasTarget(step);
    if(canvasTarget){
      const point = canvasClientPoint(canvasTarget.x, canvasTarget.y);
      if(point) return { left:point.x-28, right:point.x+28, top:point.y-28, bottom:point.y+28, width:56, height:56 };
    }
    if(typeof step?.arrow === "string"){
      const target = tutorialTarget(step.arrow);
      if(target) return target.getBoundingClientRect();
    }
    return null;
  }
  function setCardPlacement(step){
    if(!cardEl) return;
    if(phoneLayout.matches){
      document.body.classList.add("tutorialPhone");
      const height = window.TigerDevicePlay?.viewportHeight() || window.innerHeight;
      const footprint = [window.innerWidth, height, cardEl.getBoundingClientRect().bottom].join(":");
      if(phoneViewport !== footprint){
        phoneViewport = footprint;
        window.TigerTouchLayout?.applySolo();
      }
      return;
    }
    document.body.classList.remove("tutorialPhone");
    phoneViewport = "";
    const key = (typeof step === "string") ? step : (step?.key || "");
    const baseTop = 18;
    const margin = 12;

    cardEl.style.left = "50%";
    cardEl.style.transform = "translateX(-50%)";
    cardEl.style.maxHeight = key === "squad_shop" ? "min(34vh, 290px)" : "min(36vh, 320px)";
    cardEl.style.bottom = "auto";
    cardEl.style.top = `${baseTop}px`;

    // Keep the coach card on the opposite side of every target—including map
    // entities after the camera has moved—not only regular HTML buttons.
    const tr = tutorialTargetRect(step);
    if(!tr) return;

    const priorVisibility = cardEl.style.visibility;
    const priorTop = cardEl.style.top;
    const priorBottom = cardEl.style.bottom;
    cardEl.style.visibility = "hidden";
    cardEl.style.top = `${baseTop}px`;
    cardEl.style.bottom = "auto";
    const measured = cardEl.getBoundingClientRect();
    const cardH = Math.max(180, measured.height || 260);
    cardEl.style.visibility = priorVisibility;
    cardEl.style.top = priorTop;
    cardEl.style.bottom = priorBottom;

    const vpH = window.innerHeight || document.documentElement.clientHeight || 800;
    const minTop = margin;
    const maxTop = Math.max(minTop, vpH - cardH - margin);
    const aboveTop = Math.round(tr.top - cardH - margin);
    const belowTop = Math.round(tr.bottom + margin);
    const canAbove = aboveTop >= minTop;
    const canBelow = belowTop <= maxTop;
    let top = baseTop;

    if(canAbove && canBelow){
      const roomAbove = tr.top;
      const roomBelow = vpH - tr.bottom;
      top = roomBelow >= roomAbove ? belowTop : aboveTop;
    } else if(canBelow){
      top = belowTop;
    } else if(canAbove){
      top = aboveTop;
    } else {
      top = Math.round(Math.max(minTop, Math.min(maxTop, baseTop)));
    }

    top = Math.round(Math.max(minTop, Math.min(maxTop, top)));
    cardEl.style.top = `${top}px`;
    cardEl.style.bottom = "auto";

    // Final overlap guard for very small screens.
    const cardRect = cardEl.getBoundingClientRect();
    const overlaps = !(cardRect.right < tr.left || cardRect.left > tr.right || cardRect.bottom < tr.top || cardRect.top > tr.bottom);
    if(overlaps){
      const nudgeUp = Math.max(minTop, Math.round(tr.top - cardH - margin));
      const nudgeDown = Math.min(maxTop, Math.round(tr.bottom + margin));
      cardEl.style.top = `${(tr.top > vpH * 0.5 ? nudgeUp : nudgeDown)}px`;
    }
  }
  function getStepList(){
    const cfg = getTutorialConfig();
    const capturePct = Math.max(1, Number(cfg.capturePct || 25));
    const shieldDurationSec = Math.max(1, Number(cfg.shieldDurationSec || 5));
    const shieldCooldownSec = Math.max(1, Number(cfg.shieldCooldownSec || 12));
    const squadUnlockLevel = Math.max(1, Number(cfg.squadUnlockLevel || 15));
    const squadUnitPrice = Math.max(1, Number(cfg.squadUnitPrice || 100000));
    const squadBundlePrice = Math.max(1, Number(cfg.squadBundlePrice || 175000));
    const steps = [
      {
        key:"intro",
        title:"Tiger Strike Training",
        text:"Welcome, soldier. This Solo training mission teaches the current game: the joystick, rescues, scanning, Rubber and Real ammo, live capture, field gear, combat, squad commands, Shop, Inventory, World Map, and extraction.",
        hint:"Tap Next to begin.",
        arrow:null,
        canNext: () => true
      },
      {
        key:"hq_overview",
        title:"Base HQ Main Menu",
        text:"Base HQ is the main menu. Use it to start Story, Arcade, Survival, Tutorial, Shop, Inventory, Mission Briefing, World Map, Barracks, Armory, Medbay, Intel, and Trophy rooms.",
        hint:"After this tutorial finishes, you will return to HQ. Tap Next.",
        arrow:"hqBtn",
        canNext: () => true
      },
      {
        key:"mission_hud",
        title:"Mission HUD",
        text:"The Mission panel shows objectives, civilians, tigers left, weather, world events, and extraction status. The Agent panel shows health, armor, ammo, money, stars, squad status, and active gear.",
        hint:"Read the top mission cards, then tap Next.",
        arrow:"objTxt",
        canNext: () => true
      },
      {
        key:"move",
        title:"Move",
        text:"Hold the joystick and drag it in the direction you want to walk. The camera follows your soldier. On a computer, you can also use WASD or the arrow keys.",
        hint:"Use the joystick to move your soldier a short distance.",
        arrow:"moveControl",
        canNext: () => agentMovedForTutorial()
      },
      {
        key:"controls_layout",
        title:"Try your buttons",
        text:"Drag the joystick to move. Tap Fire to shoot or Dodge to roll. Gear gives you Heal and Armor. Tap More for things like Sprint and switching ammo. Use Open Controls if you want to move the buttons or make them more see-through.",
        hint:"Tap Gear to see Heal and Armor. Then tap Next.",
        arrow:"compactGear",
        canNext:()=>window.TigerTutorial.controlsPracticed===true
      },
      {
        key:"sprint",
        title:"Sprint + Stamina",
        text:"Sprint helps you reach civilians, clues, and extraction routes faster. Sprint uses stamina and then enters cooldown, so save it for danger moments.",
        hint:"Tap Gear, then More, then Sprint.",
        arrow:"sprintBtn",
        canNext: () => {
          const S = getS();
          if(window.TigerTutorial.sprintUsed === true) return true;
          if(Number(S?.sprintCooldownUntil || 0) > Date.now() || Number(S?.stamina || 100) < 95) return true;
          return stepElapsedMs() > 2500 && !tutorialTarget("sprintBtn");
        }
      },
      {
        key:"escort",
        title:"Civilian Rescue",
        text:"Move close to the civilian so they follow you. Guide them into the green safe/extraction zone. Rescued civilians should count immediately and stay protected.",
        hint:"Escort the civilian into the green zone.",
        arrow:"evacZone",
        canNext: () => {
          const S = getS();
          return (S?.evacDone || 0) >= 1 || (S?.stats?.evac || 0) >= 1;
        }
      },
      {
        key:"evac_routes",
        title:"Real Evac Routes",
        text:"Later missions can extract by safe house, street convoy, boat dock, or helicopter pad. Civilians board the route, boarding can pause if tigers are too close, and the vehicle departs when extraction is secure.",
        hint:"This tutorial uses the safe zone. Tap Next.",
        arrow:"evacZone",
        canNext: () => true
      },
      {
        key:"scan_line",
        title:"Scan Line",
        text:"Press Scan to locate and lock the nearest tiger. Scan creates a blue guidance line from your agent to the target tiger.",
        hint:"Tap Scan and look for the blue line. If another action is showing, find Scan under Gear → More.",
        arrow:"scanBtn",
        canNext: () => {
          const S = getS();
          return window.TigerTutorial.scanUsed === true || Number(S?.scanPing || 0) > 0 || Number(S?.scanTargetTigerId || 0) > 0;
        }
      },
      {
        key:"lock_target",
        title:"Lock A Tiger",
        text:"Tap a tiger on the map to lock it. The target label confirms your selection. If you accidentally tap away, tap the tiger again.",
        hint:"Tap the highlighted tiger and check the target label.",
        arrow:"tiger",
        canNext: () => {
          const S = getS();
          return !!window.TigerTutorial?.lockedOnce || Number(S?.lockedTigerId || 0) > 0;
        }
      },
      {
        key:"engage_tiger",
        title:"Engage On Map",
        text:"Tap the locked tiger again. If you are too far away, your agent moves closer while the scan line stays active. Tap again when close enough to start combat.",
        hint:"Engage the highlighted tiger.",
        arrow:"tiger",
        canNext: () => {
          const S = getS();
          const T = window.TigerTutorial;
          return !!((S && S.inBattle === true) || T?.engagedOnce);
        }
      },
      {
        key:"combat_buttons",
        title:"Combat Buttons",
        text:"Fire shoots. Dodge rolls away from a tiger strike. Gear holds Heal and Armor. Use Capture when the tiger is weak enough. When the warning says Roll now, tap Dodge. Two rolls within three seconds let you back away from the fight.",
        hint:"Find the combat buttons, then tap Next.",
        arrow:"atkBtn",
        canNext: () => {
          const S = getS();
          return !!(S?.inBattle || window.TigerTutorial.combatButtonsSeen || visibleEl("touchAttackBtn") || visibleEl("combatAttackBtn"));
        }
      },
      {
        key:"rubber_ammo",
        title:"Rubber Before Capture",
        text:"Rubber rounds weaken a tiger but never kill it, so capture stays possible. Real rounds are lethal: one Real hit injures the tiger and permanently closes capture for that tiger. Training starts safely on Rubber.",
        hint:"Look for Rubber on Fire. To switch ammo, tap Gear → More → Switch Ammo.",
        arrow:"ammoModeBtn",
        canNext: () => tutorialAmmoMode() === "rubber"
      },
      {
        key:"attack_tiger",
        title:"Use Rubber Rounds",
        text:"Tap Attack once. Your Rubber rounds slow and weaken the tiger without making it impossible to capture.",
        hint:"Tap the highlighted Fire button.",
        arrow:"atkBtn",
        canNext: () => window.TigerTutorial.attackedOnce === true
      },
      {
        key:"weaken_tiger",
        title:"Weaken Tiger",
        text:`Attack until the tiger is at ${capturePct}% HP or lower. The capture button will highlight when the tiger is in capture range.`,
        hint:"Keep attacking until capture becomes available.",
        arrow:"atkBtn",
        canNext: () => {
          const T = window.TigerTutorial;
          const S = getS();
          const activeTigerId = Number(S?.activeTigerId || 0);
          const tiger = activeTigerId > 0 ? (S?.tigers || []).find((it)=>it && it.id === activeTigerId && it.alive) : null;
          const hpWindowReady = !!(tiger && tiger.hpMax > 0 && (tiger.hp / tiger.hpMax) <= 0.34);
          return !!(T?.captureWindowReached || T?.captureButtonReady || captureReadyFromUi() || hpWindowReady || T?.combatOutcome);
        }
      },
      {
        key:"capture_window",
        title:"Capture Window",
        text:`Capture is best when the tiger is at ${capturePct}% HP or lower. If you press Capture with no tranquilizers, the game should tell you you are out instead of leaving you guessing.`,
        hint:"When Capture is highlighted, tap Capture to finish the tutorial tiger.",
        arrow:"captureBtn",
        canNext: () => !!(window.TigerTutorial.combatOutcome === "CAPTURE")
      },
      {
        key:"weapon_switch",
        title:"Weapons + Ammo",
        text:"Your weapon choice should stay under your control. Different guns use different ammo families and ranges; stronger ammo should be used before weaker ammo when available.",
        hint:"Tap Gear → More → Next Weapon. If the tiger is already resolved, you can continue.",
        arrow:"weaponBtn",
        canNext: () => {
          if(window.TigerTutorial.weaponSwitched === true || !!window.TigerTutorial.combatOutcome) return true;
          // If the weapon switch control is unavailable on a compact HUD, don't strand the lesson.
          return stepElapsedMs() > 2500 && !tutorialTarget("weaponBtn");
        }
      },
      {
        key:"ammo_warnings",
        title:"Ammo + Icon Warnings",
        text:"Combat icons should always explain what happened. If Attack, Capture, Medkit, Armor, Shield, Trap, Scan, or Cache cannot work, the game tells you why: out of ammo, no tranquilizers, capture not ready, shield cooldown, no medkits, no armor, or no target found.",
        hint:"Watch for toast and LIVE messages when an icon cannot work. Tap Next.",
        arrow:"atkBtn",
        canNext: () => true
      },
      {
        key:"resolve_tiger",
        title:"Capture Confirmed",
        text:`Capture preserves the tiger for research and keeps missions under control. In normal missions you can kill if needed, but the tutorial requires one clean capture.`,
        hint:"Captured successfully. Tap Next.",
        arrow:"captureBtn",
        canNext: () => {
          const outcome = window.TigerTutorial.combatOutcome;
          return outcome === "CAPTURE";
        }
      },
      {
        key:"field_consequences",
        title:"Your Choices Change The World",
        text:"Captured tigers remain in cages for wildlife transport and help government trust. A tiger killed with Real ammo leaves a body and blood scent; nearby tigers become more aggressive, and repeated lethal choices can reduce funding or start an investigation.",
        hint:"For this training mission, you completed a safe live capture. Tap Next.",
        arrow:null,
        canNext: () => true
      },
      {
        key:"map_interactables",
        title:"Map Interactables",
        text:"Story maps include real interactables: Alarm reveals or disrupts threats, Barrier blocks danger lanes, and Cache grants resources. Other missions add gates, generators, bridges, crash sites, and convoy objects.",
        hint:"Use any one interactable once: Alarm, Barrier, or Cache.",
        arrow:"interactable",
        canNext: () => {
          if(window.TigerTutorial.interactableUsed === true) return true;
          const S = getS();
          if(!Array.isArray(S?.mapInteractables)) return false;
          return S.mapInteractables.some((it)=>it && (Number(it.cooldownUntil || 0) > 0 || Number(it.activeUntil || 0) > 0 || Number(it.uses || 0) < 1));
        }
      },
      {
        key:"secondary_gear",
        title:"Use Your Field Gear",
        text:"Your rescue tool has a limited number of uses. In training, it is a Signal Flare. It shows tigers, civilians, and extraction routes.",
        hint:"Tap Gear → More → Rescue Tool.",
        arrow:"secondaryBtn",
        canNext: () => window.TigerTutorial.secondaryUsed === true
      },
      {
        key:"shield",
        title:"Shield, Armor + Cooldowns",
        text:`Shield protects you and nearby civilians for ${shieldDurationSec} seconds. Shields and traps use anti-spam cooldowns that grow by 5 seconds each repeated use, starting around ${shieldCooldownSec} seconds.`,
        hint:"Tap Gear → More → Shield.",
        arrow:"shieldBtn",
        canNext: () => {
          if(window.TigerTutorial.shieldUsed === true || Number(getS()?.shieldUntil || 0) > Date.now()) return true;
          return stepElapsedMs() > 2500 && !tutorialTarget("shieldBtn");
        }
      },
      {
        key:"squad_command",
        title:"Squad Commands",
        text:"Owned specialists can follow Auto, Attack Target, Rescue, Regroup, and Hold. They should not appear unless owned, and downed specialists must be revived before returning.",
        hint:"Tap Gear → More → Squad Orders, then choose an order.",
        arrow:"squadCmdBtn",
        canNext: () => window.TigerTutorial.squadCommandUsed === true || stepElapsedMs() > 2500 && !tutorialTarget("squadCmdBtn")
      },
      {
        key:"squad_formation",
        title:"Squad Formations",
        text:"Formations change team behavior. Wedge pushes forward, Line controls space, Split Escort protects civilians, and Flank pressures tigers from the side.",
        hint:"Cycle the squad formation once.",
        arrow:"squadFormBtn",
        canNext: () => window.TigerTutorial.squadFormationUsed === true || stepElapsedMs() > 2500 && !tutorialTarget("squadFormBtn")
      },
      {
        key:"shop",
        title:"Shop",
        text:"Open Shop to buy weapons, ammo, med kits, armor, traps, bundles, specialists, cosmetics, and progression supplies. Bundles should be better value than buying each item alone.",
        hint:"Tap Shop.",
        arrow:"shopBtn",
        canNext: () => {
          if(window.TigerTutorial.shopOpened) return true;
          return overlayVisible("shopOverlay");
        }
      },
      {
        key:"squad_shop",
        title:"Squad In Shop",
        text:`Open the Squad tab. Specialists unlock normally at Mission ${squadUnlockLevel}, can be bought early with Stars, cost $${squadUnitPrice.toLocaleString()} each, or $${squadBundlePrice.toLocaleString()} for both. Revive is $150,000.`,
        hint:"Tap Squad tab in Shop.",
        arrow:"tabSquad",
        canNext: () => {
          if(window.TigerTutorial.squadOpened) return true;
          const tab = byId("tabSquad");
          return !!(overlayVisible("shopOverlay") && tab && tab.classList.contains("active"));
        }
      },
      {
        key:"inventory",
        title:"Inventory",
        text:"Open Inventory to claim and equip items, review operations, manage settlements, view cosmetics, and inspect achievements. Claim buttons should change state after they are claimed.",
        hint:"Tap Inventory once.",
        arrow:"invBtn",
        canNext: () => {
          if(window.TigerTutorial.inventoryOpened) return true;
          return overlayVisible("invOverlay");
        }
      },
      {
        key:"cosmetics",
        title:"Cosmetics + Showcase",
        text:"Cosmetics, titles, trails, trophies, captured tiger displays, and safe-zone visuals let players show progress without breaking balance.",
        hint:"Open the Cosmetics tab in Inventory.",
        arrow:"invTabCosmetics",
        canNext: () => {
          if(window.TigerTutorial.cosmeticsOpened === true) return true;
          return overlayVisible("invOverlay") && (
            byId("invTabCosmetics")?.classList.contains("active") ||
            window.getComputedStyle(byId("invCosmeticsPage") || document.body).display !== "none"
          );
        }
      },
      {
        key:"investigation",
        title:"Tracking + Investigation",
        text:"Some missions begin before combat. Scan footprints, fur, blood trails, scratches, sounds, and damaged objects to reveal tiger direction, type, health, age, behavior, dens, or missing civilians.",
        hint:"Weather can erase clues, so investigate early. Tap Next.",
        arrow:"scanBtn",
        canNext: () => true
      },
      {
        key:"live_world",
        title:"Living Missions",
        text:"LIVE events are real map events: tiger behavior changes, rivals can interfere, weather changes routes, helicopters can crash, floods can block paths, and convoy ambushes can create new objectives.",
        hint:"Watch the LIVE panel during missions. Tap Next.",
        arrow:"objTxt",
        canNext: () => true
      },
      {
        key:"world_map",
        title:"World Map Campaign",
        text:"The World Map lets you choose regions, defend territory, respond to crisis events, track rival/tiger control, protect supply lines, and earn regional rewards.",
        hint:"Open World Map once. You cannot launch a separate World Map mission during the tutorial.",
        arrow:"worldMapBtn",
        canNext: () => window.TigerTutorial.worldMapOpened === true || overlayVisible("worldMapCampaignOverlay")
      },
      {
        key:"mode_separation",
        title:"Modes Stay Separate",
        text:"Story, Arcade, and Survival keep separate money, ammo, inventory, pass progress, achievements, and stats. Starting over at Mission 1 resets earned progress, purchases, equipment, money, and inventory for that run.",
        hint:"Tap Next.",
        arrow:null,
        canNext: () => true
      },
      {
        key:"done",
        title:"Done",
        text:"Tutorial complete. You can now move with the joystick, rescue civilians, choose safe ammunition, capture tigers, use field gear, command specialists, manage HQ, shop wisely, follow the World Map, and extract safely.",
        hint:"Tap Finish to return to Base HQ.",
        arrow:null,
        finish:true,
        canNext: () => true
      }
    ];
    const kind=window.TigerTutorial?.practiceKind;
    const keys={movement:['intro','move','controls_layout','sprint','done'],rescue:['intro','move','escort','evac_routes','done'],combat:['intro','scan_line','lock_target','engage_tiger','combat_buttons','rubber_ammo','attack_tiger','weaken_tiger','capture_window','weapon_switch','ammo_warnings','resolve_tiger','done'],capture:['intro','scan_line','lock_target','engage_tiger','combat_buttons','rubber_ammo','attack_tiger','weaken_tiger','capture_window','weapon_switch','ammo_warnings','resolve_tiger','done']}[kind];
    if(!keys)return steps;
    return steps.filter(step=>keys.includes(step.key)).map(step=>step.key==='controls_layout'?{...step,text:'Tap Gear to find Heal and Armor. Tap Open Controls if you want to move the buttons or change their size. Portrait and Landscape settings are saved separately.'}:step.key==='intro'?{...step,title:kind==='movement'?'Movement & controls practice':kind==='rescue'?'Rescue practice':'Rubber & capture practice',text:'This is a separate training loadout. Practice uses no real supplies, awards no mission rewards and restores your original game when you leave.',hint:'Tap Next to begin. End Practice returns to HQ at any time.'}:step.key==='done'?{...step,title:'Practice complete',text:'You practiced with the real game controls. Your original supplies and progress will be restored.',hint:'Tap Finish to return to HQ.'}:step);
  }

  window.TigerTutorial = {
    isRunning:false,
    step:0,
    currentKey:null,
    mapClicked:false,
    movementInputSeen:false,
    movedOnce:false,
    sprintUsed:false,
    lastLockedTigerId:null,
    baseShots:0,
    engagedOnce:false,
    attackedOnce:false,
    scanUsed:false,
    lockedOnce:false,
    interactableUsed:false,
    startX:0,
    startY:0,
    baseInteractables:null,
    captureWindowReached:false,
    combatOutcome:null,
    weaponSwitched:false,
    shieldUsed:false,
    squadCommandUsed:false,
    squadFormationUsed:false,
    shopOpened:false,
    squadOpened:false,
    inventoryOpened:false,
    cosmeticsOpened:false,
    worldMapOpened:false,
    secondaryUsed:false,
    hqSeen:false,
    combatButtonsSeen:false,
    captureButtonReady:false,
    evacRouteSeen:false,
    lastShieldUntil:0,
    stepStartedAt:0,
    renderedKey:null,
    stepStartX:0,
    stepStartY:0,
    stepStartTargetX:0,
    stepStartTargetY:0
  };

  window.verifyTigerTutorialSteps = function verifyTigerTutorialSteps(){
    const steps = getStepList();
    const expectedKeys = [
      "intro",
      "hq_overview",
      "mission_hud",
      "move",
      "controls_layout",
      "sprint",
      "escort",
      "evac_routes",
      "scan_line",
      "lock_target",
      "engage_tiger",
      "combat_buttons",
      "rubber_ammo",
      "attack_tiger",
      "weaken_tiger",
      "capture_window",
      "weapon_switch",
      "ammo_warnings",
      "resolve_tiger",
      "field_consequences",
      "map_interactables",
      "secondary_gear",
      "shield",
      "squad_command",
      "squad_formation",
      "shop",
      "squad_shop",
      "inventory",
      "cosmetics",
      "investigation",
      "live_world",
      "world_map",
      "mode_separation",
      "done"
    ];
    const requiredKeys = [
      "move",
      "scan_line",
      "lock_target",
      "engage_tiger",
      "attack_tiger",
      "capture_window",
      "rubber_ammo",
      "secondary_gear",
      "escort",
      "shop",
      "squad_shop",
      "inventory",
      "cosmetics",
      "squad_command",
      "squad_formation",
      "world_map"
    ];
    const keys = steps.map((step)=>step?.key);
    const missingRequired = requiredKeys.filter((key)=>!keys.includes(key));
    const duplicateKeys = keys.filter((key, idx)=>key && keys.indexOf(key) !== idx);
    const missingExpected = expectedKeys.filter((key)=>!keys.includes(key));
    const orderMatches = expectedKeys.every((key, idx)=>keys[idx] === key);
    const emptyTitles = steps.filter((step)=>!String(step?.title || "").trim()).map((step)=>step?.key || "(unknown)");
    const emptyHints = steps.filter((step)=>!String(step?.hint || "").trim() && !step?.finish).map((step)=>step?.key || "(unknown)");
    const missingArrowTargets = steps.filter((step)=>step?.arrow && typeof step.arrow === "string" && !["cv","evacZone","tiger","interactable"].includes(step.arrow) && !tutorialTarget(step.arrow)).map((step)=>`${step.key}:${step.arrow}`);
    return {
      ok: steps.length === expectedKeys.length && orderMatches && missingExpected.length === 0 && missingRequired.length === 0 && duplicateKeys.length === 0 && emptyTitles.length === 0 && steps.every((step)=>step && step.key && step.title && typeof step.canNext === "function"),
      count: steps.length,
      expectedCount: expectedKeys.length,
      orderMatches,
      missingCanNext: steps.filter((step)=>typeof step?.canNext !== "function").map((step)=>step?.key || "(unknown)"),
      missingRequired,
      missingExpected,
      duplicateKeys,
      emptyTitles,
      emptyHints,
      missingArrowTargets,
      keys
    };
  };

  window.runTutorial3QaAudit = function runTutorial3QaAudit(){
    const S = getS();
    const T = window.TigerTutorial || {};
    const steps = getStepList();
    const step = steps[Number(T.step || 0)] || null;
    let canNextNow = false;
    try{ canNextNow = !!step?.canNext?.(); }catch(e){}
    return {
      ...window.verifyTigerTutorialSteps(),
      running: T.isRunning === true,
      currentStep: Number(T.step || 0) + 1,
      currentKey: step?.key || T.currentKey || "",
      canNextNow,
      flags: {
        movedOnce: !!T.movedOnce,
        movementInputSeen: !!T.movementInputSeen,
        stepActionSeen: !!T.stepActionSeen,
        lastActionType: T.lastActionType || "",
        scanUsed: !!T.scanUsed,
        lockedOnce: !!T.lockedOnce,
        engagedOnce: !!T.engagedOnce,
        attackedOnce: !!T.attackedOnce,
        captureWindowReached: !!T.captureWindowReached,
        combatOutcome: T.combatOutcome || "",
        weaponSwitched: !!T.weaponSwitched,
        interactableUsed: !!T.interactableUsed,
        shieldUsed: !!T.shieldUsed,
        squadCommandUsed: !!T.squadCommandUsed,
        squadFormationUsed: !!T.squadFormationUsed,
        shopOpened: !!T.shopOpened,
        squadOpened: !!T.squadOpened,
        inventoryOpened: !!T.inventoryOpened,
        cosmeticsOpened: !!T.cosmeticsOpened,
        worldMapOpened: !!T.worldMapOpened,
        secondaryUsed: !!T.secondaryUsed
      },
      state: {
        paused: !!S?.paused,
        pauseReason: S?.pauseReason || "",
        inBattle: !!S?.inBattle,
        lockedTigerId: Number(S?.lockedTigerId || 0),
        activeTigerId: Number(S?.activeTigerId || 0),
        scanTargetTigerId: Number(S?.scanTargetTigerId || 0),
        scanPing: Number(S?.scanPing || 0),
        stepMoveDistance: Math.round(stepAgentMoveDistance())
      }
    };
  };

  window.runTutorial3FullQaAudit = function runTutorial3FullQaAudit(){
    const steps = getStepList();
    const base = window.verifyTigerTutorialSteps();
    const results = [];
    const T = window.TigerTutorial || {};
    const original = {};
    for(const key of [
      "isRunning","currentKey","mapClicked","movementInputSeen","movedOnce","sprintUsed","scanUsed","lockedOnce",
      "engagedOnce","combatButtonsSeen","attackedOnce","captureWindowReached","captureButtonReady","combatOutcome",
      "weaponSwitched","interactableUsed","shieldUsed","squadCommandUsed","squadFormationUsed","shopOpened",
      "squadOpened","inventoryOpened","cosmeticsOpened","worldMapOpened","secondaryUsed","stepActionSeen"
    ]){
      original[key] = T[key];
    }
    T.isRunning = true;
    for(const step of steps){
      T.currentKey = step.key;
      T.stepActionSeen = true;
      T.mapClicked = true;
      T.movementInputSeen = true;
      T.movedOnce = true;
      T.sprintUsed = true;
      T.scanUsed = true;
      T.lockedOnce = true;
      T.engagedOnce = true;
      T.combatButtonsSeen = true;
      T.attackedOnce = true;
      T.captureWindowReached = true;
      T.captureButtonReady = true;
      T.combatOutcome = "CAPTURE";
      T.weaponSwitched = true;
      T.interactableUsed = true;
      T.shieldUsed = true;
      T.squadCommandUsed = true;
      T.squadFormationUsed = true;
      T.shopOpened = true;
      T.squadOpened = true;
      T.inventoryOpened = true;
      T.cosmeticsOpened = true;
      T.worldMapOpened = true;
      T.secondaryUsed = true;
      let canNext = false;
      let error = "";
      try{ canNext = !!step.canNext?.(); }catch(e){ error = String(e?.message || e); }
      results.push({ key:step.key, canNext, error });
    }
    Object.assign(T, original);
    const stuck = results.filter((row)=>!row.canNext || row.error);
    return {
      ...base,
      simulatedActionsOk: stuck.length === 0,
      stuck,
      results
    };
  };

  function showArrowAtEl(el){
    if(!arrow) return;
    if(!el){ arrow.style.display = "none"; return; }
    const r = el.getBoundingClientRect();
    if(phoneLayout.matches && (!r.width || r.bottom <= cardEl.getBoundingClientRect().bottom || r.y >= (window.TigerDevicePlay?.viewportHeight() || window.innerHeight))){
      hideArrow();
      return;
    }
    arrow.style.display = "block";
    arrow.style.left = (r.left + r.width / 2) + "px";
    arrow.style.top = (r.top - 18) + "px";
  }

  function showArrowAtCanvasPoint(x, y){
    if(!arrow) return;
    const point = canvasClientPoint(x, y);
    if(!point){ arrow.style.display = "none"; return; }
    const frame = byId("cv").getBoundingClientRect();
    if(phoneLayout.matches && (point.x < frame.left || point.x > frame.right || point.y < frame.top || point.y > frame.bottom)){
      hideArrow();
      return;
    }
    arrow.style.display = "block";
    arrow.style.left = point.x + "px";
    arrow.style.top = (point.y - 22) + "px";
  }

  function hideArrow(){
    if(!arrow) return;
    arrow.style.display = "none";
  }
  function clearStepHighlight(){
    if(highlightedEl){
      highlightedEl.classList.remove("tutorialStepPulse");
      highlightedEl = null;
    }
    window.__tutorialTigerHighlight = null;
  }
  function applyStepHighlight(step, S){
    clearStepHighlight();
    if(!step) return;
    if(step.arrow === "tiger"){
      const tiger = pickTutorialTiger(S);
      if(tiger && Number.isFinite(tiger.x) && Number.isFinite(tiger.y)){
        window.__tutorialTigerHighlight = { x:tiger.x, y:tiger.y, at:Date.now() };
      }
      return;
    }
    if(step.arrow === "interactable"){
      const item = tutorialCanvasTarget(step);
      if(item) window.__tutorialTigerHighlight = { x:item.x, y:item.y, at:Date.now(), kind:"interactable" };
      return;
    }
    if(typeof step.arrow !== "string") return;
    const target = tutorialTarget(step.arrow);
    if(!target) return;
    target.classList.add("tutorialStepPulse");
    highlightedEl = target;
  }

  function open(){
    overlay.style.display = "flex";
  }

  function close(){
    overlay.style.display = "none";
    document.body.classList.remove("tutorialPhone");
    phoneViewport = "";
    hideArrow();
    clearStepHighlight();
    clearInterval(window.__tutTimer);
  }

  function setNextEnabled(on){
    nextBtn.disabled = !on;
  }

  function positionTutorialArrow(step, S=getS()){
    if(phoneLayout.matches && !lessonLink.hidden){
      hideArrow();
    } else if(phoneLayout.matches && step.key === "mission_hud"){
      showArrowAtEl(byId("soloFieldVitals"));
    } else if(step.arrow === "cv"){
      showArrowAtEl(byId("cv"));
    } else if(step.arrow === "evacZone"){
      showArrowAtCanvasPoint(S?.evacZone?.x, S?.evacZone?.y);
    } else if(step.arrow === "tiger"){
      const tiger = pickTutorialTiger(S);
      showArrowAtCanvasPoint(tiger?.x, tiger?.y);
    } else if(step.arrow === "interactable"){
      const item = tutorialCanvasTarget(step);
      showArrowAtCanvasPoint(item?.x, item?.y);
    } else if(typeof step.arrow === "string"){
      showArrowAtEl(tutorialTarget(step.arrow));
    } else {
      hideArrow();
    }
  }

  function updateLessonLink(step){
    const lesson = phoneLessonLinks[step.key];
    lessonLink.hidden = !lesson || overlayVisible(lesson.overlay);
    if(lesson) lessonLink.textContent = "Open " + lesson.label;
  }

  function render(){
    const T = window.TigerTutorial;
    const steps = getStepList();
    const step = steps[T.step];
    const S = getS();
    if(T.renderedKey !== step.key){
      if(phoneLayout.matches) document.body.classList.remove("compactMenuOpen");
      window.applyMobileMenuState?.(!["shop","squad_shop","inventory","cosmetics","world_map","mode_separation"].includes(step.key));
      markStepStart(step);
    }
    updateProgressFlags();
    let text = step.text;
    let hint = step.hint || "";
    if(step.key === "resolve_tiger"){
      const outcome = T.combatOutcome;
      if(outcome === "CAPTURE"){
        text = "Capture complete.\nYou preserved the tiger for research and kept aggression lower than a kill.";
        hint = "Good control. Tap Next.";
      } else if(outcome === "KILL"){
        text = "Kill complete.\nYou removed the threat fast, but blood raises jungle aggression more.";
        hint = "Fast clear with higher risk later. Tap Next.";
      }
    } else if(step.key === "weaken_tiger"){
      updateWeakenTigerHint();
      hint = hintEl.innerText || hint;
    }

    T.currentKey = step.key;
    titleEl.innerText = step.title;
    stepEl.innerText = `${T.practiceKind?"Practice":"Step"} ${T.step + 1} / ${steps.length}`;
    const skipLabel = T.practiceKind ? "End practice" : "Skip tutorial";
    skipBtn.setAttribute("aria-label", skipLabel);
    skipBtn.innerText = "Skip";
    textEl.innerText = text;
    let arrange=byId('tutorialArrangeControls');
    if(!arrange){arrange=document.createElement('button');arrange.id='tutorialArrangeControls';arrange.type='button';arrange.textContent='Open Controls';arrange.style.cssText='pointer-events:auto;min-height:44px;margin:8px 0';textEl.after(arrange);bindReliablePress(arrange,()=>window.openHudCustomizer?.());}
    arrange.hidden=step.key!=='controls_layout';
    updateLessonLink(step);
    hintEl.innerText = hint;
    byId("tutorialBody").scrollTop = 0;
    nextBtn.innerText = step.finish ? "Finish" : "Next";
    setCardPlacement(step);

    positionTutorialArrow(step, S);
    applyStepHighlight(step, S);

    setNextEnabled(tutorialStepCanNext(step));
    clearInterval(window.__tutTimer);
    window.__tutTimer = setInterval(() => {
      if(!window.TigerTutorial.isRunning) return;
      updateProgressFlags();
      if(step.key === "weaken_tiger") updateWeakenTigerHint();
      updateLessonLink(step);
      setCardPlacement(step);
      positionTutorialArrow(step, getS());
      if(["lock_target","engage_tiger","combat_buttons","attack_tiger","weaken_tiger","capture_window","weapon_switch","ammo_warnings","resolve_tiger"].includes(step.key)){
        const target = pickTutorialTiger(getS());
        if(target && target.alive && getS()){
          getS().scanTargetTigerId = target.id;
          getS().scanTargetUntil = Date.now() + 600000;
        }
      }
      setNextEnabled(tutorialStepCanNext(step));
    }, 200);
  }

  function startTutorial(opts={}){
    const T = window.TigerTutorial;
    if(T.isRunning) return;
    // A manual Training tap can race the delayed first-launch prompt. Starting
    // training always counts as Play and closes that prompt before the field opens.
    if(Number(getS()?.tutorialOnboardingVersion || 0) < 1) saveFirstLaunchChoice("play");
    hideWelcome();
    T.practiceKind=typeof opts==='object'?String(opts.practiceKind||''):'';
    const steps = getStepList();
    const startKey = typeof opts === "string" ? opts : String(opts?.startKey || "");
    const startIndex = startKey && !T.practiceKind ? steps.findIndex((step)=>step.key === startKey) : -1;

    T.isRunning = true;
    T.step = startIndex >= 0 ? startIndex : 0;
    T.currentKey = steps[T.step]?.key || "intro";
    T.mapClicked = false;
    T.movementInputSeen = false;
    T.movedOnce = false;
    T.sprintUsed = false;
    T.lastLockedTigerId = null;
    T.baseShots = Number(getS()?.stats?.shots || 0);
    T.engagedOnce = false;
    T.attackedOnce = false;
    T.scanUsed = false;
    T.lockedOnce = false;
    T.interactableUsed = false;
    T.startX = Number(getS()?.me?.x || 0);
    T.startY = Number(getS()?.me?.y || 0);
    T.baseInteractables = {};
    for(const it of (getS()?.mapInteractables || [])){
      if(!it?.id) continue;
      T.baseInteractables[String(it.id)] = {
        uses: Number.isFinite(Number(it.uses)) ? Number(it.uses) : null,
        cooldownUntil: Number(it.cooldownUntil || 0),
        activeUntil: Number(it.activeUntil || 0)
      };
    }
    T.captureWindowReached = false;
    T.combatOutcome = null;
    T.weaponSwitched = false;
    T.shieldUsed = false;
    T.squadCommandUsed = false;
    T.squadFormationUsed = false;
    T.shopOpened = false;
    T.squadOpened = false;
    T.inventoryOpened = false;
    T.cosmeticsOpened = false;
    T.worldMapOpened = false;
    T.secondaryUsed = false;
    T.controlsPracticed = false;
    T.hqSeen = false;
    T.combatButtonsSeen = false;
    T.captureButtonReady = false;
    T.evacRouteSeen = false;
    T.autoRecoveredSteps = {};
    T.lastShieldUntil = Number(getS()?.shieldUntil || 0);
    T.stepStartedAt = Date.now();
    T.renderedKey = null;
    try{ window.enterTutorialMode?.(); }catch(e){}

    const S = getS();
    if(S){
      S.paused = false;
      S.pauseReason = null;
      T.baseShots = Number(S.stats?.shots || 0);
      T.startX = Number(S.me?.x || 0);
      T.startY = Number(S.me?.y || 0);
      T.baseInteractables = {};
      for(const it of (S.mapInteractables || [])){
        if(!it?.id) continue;
        T.baseInteractables[String(it.id)] = {
          uses: Number.isFinite(Number(it.uses)) ? Number(it.uses) : null,
          cooldownUntil: Number(it.cooldownUntil || 0),
          activeUntil: Number(it.activeUntil || 0)
        };
      }
      T.lastShieldUntil = Number(S.shieldUntil || 0);
    }

    if(!T.practiceKind)window.TigerPlayerHub?.activity("tutorial-start");
    open();
    render();
  }

  function endTutorial(openModePicker=false, completed=true){
    const T = window.TigerTutorial;
    const practice=!!T.practiceKind;T.practiceKind="";
    if(completed&&!practice)window.TigerPlayerHub?.activity("tutorial-complete");
    clearInterval(window.__tutTimer);
    T.isRunning = false;
    T.step = 0;
    T.currentKey = null;
    T.mapClicked = false;
    T.movementInputSeen = false;
    T.movedOnce = false;
    T.sprintUsed = false;
    T.lastLockedTigerId = null;
    T.baseShots = 0;
    T.engagedOnce = false;
    T.attackedOnce = false;
    T.scanUsed = false;
    T.lockedOnce = false;
    T.interactableUsed = false;
    T.startX = 0;
    T.startY = 0;
    T.baseInteractables = null;
    T.captureWindowReached = false;
    T.combatOutcome = null;
    T.weaponSwitched = false;
    T.shieldUsed = false;
    T.squadCommandUsed = false;
    T.squadFormationUsed = false;
    T.shopOpened = false;
    T.squadOpened = false;
    T.inventoryOpened = false;
    T.cosmeticsOpened = false;
    T.worldMapOpened = false;
    T.secondaryUsed = false;
    T.controlsPracticed = false;
    T.hqSeen = false;
    T.combatButtonsSeen = false;
    T.captureButtonReady = false;
    T.evacRouteSeen = false;
    T.autoRecoveredSteps = null;
    T.lastShieldUntil = 0;
    T.stepStartedAt = 0;
    T.renderedKey = null;
    close();

    try{ window.closeWorldMapCampaign?.(); }catch(e){}
    try{ window.closeShop?.(); }catch(e){}
    try{ window.closeInventory?.(); }catch(e){}
    try{ window.endBattle?.(); }catch(e){}
    try{ window.exitTutorialMode?.(); }catch(e){}
    if(openModePicker){
      setTimeout(() => {
        try{
          if(typeof window.openBaseHqHomeFromStartup === "function") window.openBaseHqHomeFromStartup();
          else if(typeof window.openBaseHQ === "function") window.openBaseHQ({ fromTutorial:true, home:true });
          else if(typeof window.openModeOverlay === "function") window.openModeOverlay();
          else if(typeof window.openMode === "function") window.openMode();
        }catch(e){}
      }, 60);
    }

    try{ window.toast?.(practice ? "Practice ended. Your real supplies and progress are restored." : completed ? "Tutorial complete ✅" : "Tutorial ended. You can replay it from Base HQ Training."); }catch(e){}
  }

  function bindReliablePress(button, handler){
    if(!button || typeof handler !== "function") return;
    let lastPointerAt = 0;
    button.addEventListener("pointerup", (event) => {
      if(event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      lastPointerAt = Date.now();
      handler(event);
    }, { passive:false });
    button.addEventListener("click", (event) => {
      if(Date.now() - lastPointerAt < 650){
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      handler(event);
    });
  }

  function saveFirstLaunchChoice(choice){
    const S = getS();
    if(!S) return;
    S.tutorialOnboardingVersion = 1;
    S.tutorialOnboardingChoice = String(choice || "skip");
    S.tutorialOnboardingAt = Date.now();
    try{ localStorage.setItem(FIRST_LAUNCH_TUTORIAL_KEY, String(choice || "skip")); }catch(e){}
    try{ window.saveGameNow?.(); }catch(e){}
  }
  function hideWelcome(){
    if(welcomeOverlay){
      welcomeOverlay.style.display = "none";
      welcomeOverlay.setAttribute("aria-hidden", "true");
    }
    if(welcomeReturn){window.setPaused?.(welcomeReturn.paused,welcomeReturn.reason);welcomeReturn=null;}
  }
  function showFirstLaunchTutorialChoice(force=false){
    const S = getS();
    let locallySeen = false;
    try{ locallySeen = !!localStorage.getItem(FIRST_LAUNCH_TUTORIAL_KEY); }catch(e){}
    if(!welcomeOverlay || !S || (!force && (locallySeen || Number(S.tutorialOnboardingVersion || 0) >= 1)) || window.TigerTutorial?.isRunning || window.TigerLiveSquad?.isOpen?.()) return false;
    if(['dailyRewardOverlay','launchIntroOverlay','storyIntroOverlay','missionCinemaOverlay'].some(overlayVisible)){
      if(!force)setTimeout(showFirstLaunchTutorialChoice,500);
      return false;
    }
    const inviteParam=window.Telegram?.WebApp?.initDataUnsafe?.start_param||new URLSearchParams(window.location?.search||'').get('tgWebAppStartParam')||new URLSearchParams(window.location?.search||'').get('startapp')||'';
    if(!force&&(/^squad_[a-z0-9]{6}$/i.test(inviteParam)||document.getElementById('playerLaunchHub')?.open))return false;
    if(welcomeOverlay.style.display==='flex')return true;
    welcomeReturn={paused:S.paused,reason:S.pauseReason};window.setPaused?.(true,'recruit-welcome');
    const portrait=byId('recruitWelcomePortrait');if(portrait)window.TigerStrikeBattlefieldRenderer?.drawSoldierPortrait(portrait.getContext('2d'),window.TigerEliteArmory?.appearance()||{});
    welcomeOverlay.style.display = "flex";
    welcomeOverlay.setAttribute("aria-hidden", "false");
    setTimeout(()=>welcomePlayBtn?.focus?.({preventScroll:true}), 50);
    return true;
  }
  function beginFirstLaunchTutorial(){
    saveFirstLaunchChoice("play");
    hideWelcome();
    if(typeof window.startTutorialFromBaseHQ === "function") window.startTutorialFromBaseHQ();
    else startTutorial();
  }
  function skipFirstLaunchTutorial(){
    saveFirstLaunchChoice("skip");
    hideWelcome();
    try{ window.toast?.("Tutorial skipped. You can play it anytime from Base HQ Training."); }catch(e){}
  }

  function chooseRecruitPath(path){
    saveFirstLaunchChoice(path);hideWelcome();
    if(path==='solo')window.openBaseHqModePreview?.('Story');
    else if(path==='friend')window.openLiveSquadOps?.({section:'story',launchType:'shared-story',storyMissionLevel:1});
    else if(path==='practice')showRecruitPracticeMenu();
  }
  function showRecruitPracticeMenu(){
    if(document.getElementById('recruitPracticeDialog')||window.TigerTutorial?.isRunning||window.TigerLiveSquad?.isOpen?.())return;
    window.openBaseHQ?.({home:true});
    const dialog=document.createElement('dialog');dialog.id='recruitPracticeDialog';
    const heading=document.createElement('h2');heading.textContent='Free practice';const text=document.createElement('p');text.textContent='Use the real joystick and mission controls with a temporary training loadout. Original supplies and progress are restored when you leave. No mission rewards are earned.';dialog.append(heading,text);
    for(const [kind,name] of [['movement','Movement & Controls'],['capture','Rubber, Tranquilize & Capture'],['rescue','Civilian Rescue'],['full','Full Tutorial']]){
      const button=document.createElement('button');button.textContent=name;button.type='button';bindReliablePress(button,()=>{dialog.close();window.startTutorialPracticeFromBaseHQ?.(kind);});dialog.append(button);
    }
    const close=document.createElement('button');close.textContent='Return to HQ';close.type='button';bindReliablePress(close,()=>dialog.close());dialog.append(close);
    dialog.addEventListener('keydown',e=>e.stopPropagation());dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  }
  welcomeOverlay?.addEventListener('keydown',event=>{
    if(welcomeOverlay.style.display!=='flex')return;event.stopPropagation();
    if(event.key==='Escape'){event.preventDefault();skipFirstLaunchTutorial();}
    if(event.key==='Tab'){
      const buttons=[...welcomeOverlay.querySelectorAll('button')].filter(b=>!b.disabled),first=buttons[0],last=buttons[buttons.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  bindReliablePress(byId('recruitPlaySolo'),()=>chooseRecruitPath('solo'));
  bindReliablePress(byId('recruitPlayFriend'),()=>chooseRecruitPath('friend'));
  bindReliablePress(byId('recruitPractice'),()=>chooseRecruitPath('practice'));
  window.showRecruitPracticeMenu=showRecruitPracticeMenu;

  bindReliablePress(lessonLink, () => phoneLessonLinks[window.TigerTutorial?.currentKey]?.open());

  bindReliablePress(nextBtn, () => {
    const T = window.TigerTutorial;
    if(!T.isRunning) return;
    if(nextBtn.disabled) return;

    const steps = getStepList();
    const step = steps[T.step];
    if(!tutorialStepCanNext(step)) return;

    if(step.finish){
      endTutorial(true);
      return;
    }

    if(step.key === "squad_shop"){
      try{ window.closeShop?.(); }catch(e){}
    }
    if(step.key === "world_map"){
      try{ window.closeWorldMapCampaign?.(); }catch(e){}
    }
    if(step.key === "inventory"){
      // Keep Inventory open for the Cosmetics lesson that follows.
      setTimeout(() => {
        const cosmeticsTab = tutorialTarget("invTabCosmetics");
        try{ cosmeticsTab?.scrollIntoView?.({ block:"center", inline:"center" }); }catch(e){}
        setCardPlacement(getStepList()[window.TigerTutorial.step]);
      }, 80);
    }
    if(step.key === "cosmetics"){
      try{ window.closeInventory?.(); }catch(e){}
    }

    T.step += 1;
    T.mapClicked = false;
    T.stepStartedAt = Date.now();
    T.renderedKey = null;
    render();
  });

  bindReliablePress(skipBtn, () => endTutorial(true, false));
  bindReliablePress(welcomePlayBtn, beginFirstLaunchTutorial);
  bindReliablePress(welcomeSkipBtn, skipFirstLaunchTutorial);

  window.startTutorial = startTutorial;
  window.markTigerTutorialAction = markTutorialAction;
  window.showFirstLaunchTutorialChoice = showFirstLaunchTutorialChoice;
  setTimeout(showFirstLaunchTutorialChoice, 850);
})();
