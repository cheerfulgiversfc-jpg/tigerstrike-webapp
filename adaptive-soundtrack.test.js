const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const coop = fs.readFileSync("squad-coop.js", "utf8");
const menuMusic = "assets/audio/tiger-strike-menu.mp3";
const missionMusic = "assets/audio/no-one-stands-alone-mission.m4a";
const bossMusic = "assets/audio/testing-mission.mp3";

test("V9.0 ships the three supplied full-length soundtrack files", () => {
  for(const file of [menuMusic, missionMusic, bossMusic]){
    assert(fs.existsSync(file), `missing ${file}`);
    assert(fs.statSync(file).size > 1_000_000, `${file} is unexpectedly small`);
    const header = fs.readFileSync(file).subarray(0, 12);
    const mp3 = header.subarray(0, 3).toString("ascii") === "ID3" || header[0] === 0xff;
    const m4a = header.subarray(4, 8).toString("ascii") === "ftyp";
    assert(mp3 || m4a, `${file} is not supported soundtrack audio`);
  }
  assert(game.includes('title:"Tiger Strike"'));
  assert(game.includes('src:"./assets/audio/tiger-strike-menu.mp3"'));
  assert(game.includes('title:"No One Stands Alone"'));
  assert(game.includes('src:"./assets/audio/no-one-stands-alone-mission.m4a"'));
  assert(game.includes('title:"Testing"'));
  assert(game.includes('src:"./assets/audio/testing-mission.mp3"'));
});

test("regular gameplay, boss missions, and menus route to different tracks", () => {
  assert(game.includes('["mission","danger","battle"].includes'));
  assert(game.includes('musicMode === "boss-mission"'));
  assert(game.includes('["Arcade","Survival"].includes(S.mode)'));
  assert(game.includes('level % 10 === 0'));
  assert(coop.includes('fullBossMission ? "boss-mission"'));
  for(const context of ["mission","battle","boss"]){
    assert(coop.includes(`\"${context}\"`), `missing co-op ${context} transition`);
  }
  for(const mode of ["Story", "Arcade", "Survival"]){
    assert(game.includes(`\"${mode}\"`), `missing ${mode} gameplay mode`);
  }
  assert(game.includes('if(introOverlayVisible()) return "menu"'));
  assert(game.includes('if(baseHqActive?.()) return "hq"'));
  assert(game.includes('if(S.paused) return "mission"'));
});

test("one looping audio element owns music and prevents overlapping tracks", () => {
  assert(game.includes("const audio = new Audio()"));
  assert(game.includes("audio.loop = true"));
  assert(game.includes("audio.pause();"));
  assert(game.includes("audio.src = track.src"));
  assert(game.includes('__gameMusic = { audio, mode:"", trackKey:"", playbackBlocked:false }'));
  const activeDirector = game.slice(game.indexOf("function gameMusicDirectorTick"), game.indexOf("function tickAudioDirectors"));
  assert(!activeDirector.includes("gameMusicNote("), "the active director must not generate another score");
});

test("music unlocks from a gesture and respects both audio controls", () => {
  assert(game.includes('["pointerdown","touchstart","click"]'));
  assert(game.includes("startGameMusicDirector()"));
  assert(game.includes("function toggleMusic()"));
  assert(html.includes('onclick="toggleMusic()"'));
  assert(html.includes('id="musicLbl"'));
  assert(html.includes('id="musicLblMobile"'));
});

test("V11.4 cache key forces Telegram to load Living Sanctuary", () => {
  assert(game.includes('const TS_BUILD = "5320"'));
  assert(html.includes("game.js?v=5320-rescue-helicopter-handoff"));
  assert(html.includes("tutorial.js?v=5311-battlefield-lighting"));
});

test("World Map keeps menu music and gameplay paused even with a fight loaded behind it", () => {
  const vm = require("node:vm");
  const overlay = {style:{display:"flex"}};
  const state = {soundOn:true, musicOn:true, mode:"Story", paused:true, pauseReason:"world-map", inBattle:true};
  const context = vm.createContext({
    S:state,
    document:{getElementById:id=>id === "worldMapCampaignOverlay" ? overlay : null},
    __gameMusicExternalContext:"",
    introOverlayVisible:()=>false,
    baseHqActive:()=>false,
    hasAliveBossTiger:()=>false,
    pushStabilityEvent:()=>{},
  });
  const between = (start, end)=>game.slice(game.indexOf(start), game.indexOf(end));
  vm.runInContext([
    between("function gameMusicMode(", "function gameMusicTrackKey("),
    between("function missionBlockingOverlayVisible(", "function recoverMissionInputLock("),
    between("function stabilityMasterUnpauseGameplay(", "function stabilityMasterEnsurePlayableMission("),
  ].join("\n"), context);

  assert.equal(vm.runInContext("gameMusicMode()", context), "menu");
  assert.equal(vm.runInContext("stabilityMasterUnpauseGameplay()", context), false);
  assert.equal(state.paused, true);
  assert.equal(state.pauseReason, "world-map");

  overlay.style.display = "none";
  assert.equal(vm.runInContext("stabilityMasterUnpauseGameplay()", context), true);
  assert.equal(vm.runInContext("gameMusicMode()", context), "battle");
});
