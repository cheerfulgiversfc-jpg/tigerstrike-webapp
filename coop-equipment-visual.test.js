const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const coop = fs.readFileSync("squad-coop.js", "utf8");
const css = fs.readFileSync("squad-coop.css", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const game = fs.readFileSync("game.js", "utf8");

test("co-op equipment is rendered inside Live Squad and never opens Solo gear", () => {
  assert(coop.includes("function equipmentHtml"));
  assert(coop.includes("LIVE SQUAD PROFILE • CO-OP ONLY"));
  assert(coop.includes('data-squad-command="gear-buy"'));
  assert(coop.includes('data-squad-command="gear-equip"'));
  const open = coop.slice(coop.indexOf("async function openEquipment"), coop.indexOf("async function finishEquipmentResume"));
  assert(!open.includes("window.openShop"));
  assert(!open.includes("window.openInventory"));
  assert(css.includes(".squadEquipmentPanel"));
});

test("co-op equipment returns to and resumes the same squad", () => {
  assert(coop.includes('state.equipmentOpen = ""'));
  assert(coop.includes('await api("resume")'));
  assert(coop.includes('setMessage("Returning to your squad…")'));
  assert(coop.includes("if(!state.open||state.equipmentOpen||isTypingTarget(event.target))return"));
});

test("paused co-op equipment keeps the mission soundtrack", () => {
  const music = coop.slice(coop.indexOf("function syncSquadMusicContext"), coop.indexOf("function render"));
  assert(music.includes('if(snap.status !== "active")'));
  assert(!music.includes('snap.status !== "active" || snap.paused'));
});

test("co-op mobile battlefield uses the premium portrait presentation", () => {
  assert(coop.includes("function sizeArenaCanvas"));
  assert(coop.includes("TigerDevicePlay?.cameraSize(rect.width,rect.height,window.innerHeight>window.innerWidth)"));
  assert(css.includes("#squadArena{aspect-ratio:4/5"));
  assert(coop.includes("function drawPremiumDistrictTexture"));
  assert(coop.includes('ctx.imageSmoothingQuality="high"'));
  assert(coop.includes("const vignette=ctx.createRadialGradient"));
});

test("co-op characters are detailed and living tigers have no oval target ring", () => {
  const tiger = coop.slice(coop.indexOf("function drawStoryTiger"), coop.indexOf("function drawTigerCarcass"));
  assert(tiger.includes("const nearest=(state.snapshot?.players||[])"));
  assert(tiger.includes("const facing=nearest?"));
  assert(tiger.includes("ctx.arc(37,-9,2.8"), "tiger face is drawn");
  assert(!tiger.includes("ctx.setLineDash"), "living tiger target ring must stay removed");
  const civilian = coop.slice(coop.indexOf("function drawStoryCivilian"), coop.indexOf("function drawStoryTiger"));
  assert(civilian.includes("ctx.arc(-2.7,-14.5,1"), "civilian face is drawn");
  const soldier = coop.slice(coop.indexOf("function drawStorySoldier"), coop.indexOf("function drawPremiumDistrictTexture"));
  assert(soldier.includes("ctx.arc(-3+lookX,-15+lookY,1.3"), "soldier face is drawn");
  assert(soldier.includes("const stride="), "soldier legs use a walking cycle");
  assert(!soldier.includes("ctx.translate(draw.x,draw.y);ctx.rotate(face)"), "the full soldier can never rotate upside down");
});

test("V11.4 uses one cache key for every gameplay module", () => {
  assert(game.includes('const TS_BUILD = "5363"'));
  for(const file of ["game.js", "living-world.js", "squad-motion.js", "shared-battlefield-renderer.js", "squad-coop.js", "field-systems.js", "ammo-modes.js", "tutorial.js"]){
    assert(html.includes(`${file}?v=${file==="squad-coop.js" ? "5363-field-gear" : file==="game.js" ? "5363-field-gear" : file==="shared-battlefield-renderer.js" ? "5363-field-gear" : file==="vehicle-art.js" ? "5350-vehicle-motion-all-modes" : file === "mission-map-truth.js" ? "5355-gates-crates-all-modes" : file === "tutorial.js" ? "5361-small-screen-training" : file === "field-systems.js" ? "5363-field-gear" : file === "field-radio.js" ? "5356-village-safe-house" : "5288-rescue-partners"}`), `stale cache key for ${file}`);
  }
});

test("mobile co-op keeps the joystick and Solo-style actions on screen", () => {
  assert(css.includes(".squadControls{position:fixed"));
  for(const id of ["squadJoystick","squadAttackButton","squadRescueButton","squadMedButton","squadArmorButton"]){
    assert(coop.includes(`id="${id}"`), `missing ${id}`);
  }
});
