(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerTouchLayout=api;})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const KEY='ts_touch_layout_v1',MODES=['field','combat','coop'];
const finite=(n,d)=>Number.isFinite(Number(n))?Number(n):d,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function normalize(raw={}){raw=raw&&typeof raw==='object'?raw:{};const out={simple:raw.simple!==false,compactOpacity:clamp(finite(raw.compactOpacity,40),20,100),compactPositions:{},joystick:clamp(finite(raw.joystick,176),120,240),button:clamp(finite(raw.button,58),44,84),gap:clamp(finite(raw.gap,18),10,36),opacity:clamp(finite(raw.opacity,65),20,100),positions:{},sharedCore:raw.sharedCore!==false,corePositions:{}};for(const [id,p]of Object.entries(raw.corePositions||{})){if(/^slot_[0-7]$/.test(id)&&p&&Number.isFinite(p.x)&&Number.isFinite(p.y))out.corePositions[id]={x:clamp(p.x,0,1),y:clamp(p.y,0,1)};}for(const mode of MODES){out.positions[mode]={};for(const [id,p]of Object.entries(raw.positions?.[mode]||{}).slice(0,32)){if(/^[a-zA-Z][\w-]{0,70}$/.test(id)&&p&&Number.isFinite(p.x)&&Number.isFinite(p.y))out.positions[mode][id]={x:clamp(p.x,0,1),y:clamp(p.y,0,1)};}}for(const orientation of ['portrait','landscape']){
 out.compactPositions[orientation]={};
 for(const [id,p] of Object.entries(raw.compactPositions?.[orientation]||{})){
  if(['move','fire','dodge','action','gear','menu'].includes(id)&&p&&Number.isFinite(p.x)&&Number.isFinite(p.y))out.compactPositions[orientation][id]={x:clamp(p.x,0,1),y:clamp(p.y,0,1)};
 }
}return out;}
let settings,revision=0;
function read(){if(!settings){try{settings=normalize(JSON.parse(localStorage.getItem(KEY)||'{}'));}catch(e){settings=normalize();}}return settings;}
function overlaps(a,b,gap=8){return a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y;}
function packPlan(items,width,height,raw={},mode='field'){
 const s=normalize(raw),w=Math.max(240,width),h=Math.max(180,height),rows=Math.max(1,Math.ceil((items.length-1)/2));
 if(h<340){const gap=8,size=Math.min(s.button,48,Math.max(44,(h-48)/5)),rows=Math.max(1,Math.floor((h-16+gap)/(size+gap))),cols=Math.ceil((items.length-1)/rows),stick=Math.min(s.joystick,Math.max(72,h-24),Math.max(72,w-24-cols*(size+gap)+gap)),boxes=[];let index=0;for(const item of items){const sz=item.stick?stick:size;let x=item.stick?8:w-8-cols*(size+gap)+gap+(index%cols)*(size+gap),y=item.stick?h-stick-8:8+Math.floor(index/cols)*(size+gap);if(!item.stick)index++;const saved=s.positions[mode]?.[item.id];if(saved){const candidate={x:clamp(saved.x*w-sz/2,8,w-sz-8),y:clamp(saved.y*h-sz/2,8,h-sz-8),w:sz,h:sz};if(!boxes.some(b=>overlaps(candidate,b))) {x=candidate.x;y=candidate.y;}}let box={...item,x,y,w:sz,h:sz};if(boxes.some(b=>overlaps(box,b))){box={...item,x:item.stick?8:w-8-cols*(size+gap)+gap+((index-1)%cols)*(size+gap),y:item.stick?h-stick-8:8+Math.floor((index-1)/cols)*(size+gap),w:sz,h:sz};}boxes.push(box);}return boxes;}
 const size=Math.max(44,Math.min(s.button,(h-24-(rows-1)*s.gap)/rows,(w-42)/4)),gap=Math.min(s.gap,Math.max(10,(h-24-rows*size)/Math.max(1,rows-1))),stick=Math.min(s.joystick,w*.48,h*.42),placed=[];
 let actionIndex=0;
 for(const item of items){const isStick=item.stick,sz=isStick?stick:size;let x,y;
  if(isStick){x=12;y=h-sz-12;}else{const i=actionIndex++;x=w-12-size-(i%2===0?size+gap:0);y=Math.max(12,h-12-rows*size-(rows-1)*gap)+Math.floor(i/2)*(size+gap);}
  const saved=s.positions[mode]?.[item.id];if(saved){x=saved.x*w-sz/2;y=saved.y*h-sz/2;}
  let box={...item,x:clamp(x,8,w-sz-8),y:clamp(y,8,h-sz-8),w:sz,h:sz};
  if(placed.some(p=>overlaps(box,p))){let best=null,score=Infinity;for(let yy=8;yy<=h-sz-8;yy+=8)for(let xx=8;xx<=w-sz-8;xx+=8){const b={...box,x:xx,y:yy};if(!placed.some(p=>overlaps(b,p))){const d=(xx-box.x)**2+(yy-box.y)**2;if(d<score){best=b;score=d;}}}if(best)box=best;}
  placed.push(box);
 }
 return placed;
}
const SLOT_IDS=[['touchStickShell','squadJoystick'],['touchFieldAttackBtn','touchAttackBtn','squadAttackButton'],['touchFieldAmmoBtn','touchAmmoModeBtn','squadAmmoModeButton'],['touchFieldCaptureBtn','touchCaptureBtn','squadCaptureButton'],['touchMedkitBtn','touchCombatMedkitBtn','squadMedButton'],['touchFieldArmorBtn','touchCombatArmorBtn','squadArmorButton'],['touchFieldRollBtn','touchRollBtn','squadRollButton'],['touchSecondaryBtn','touchCombatSecondaryBtn','squadRescueToolButton'],['touchSquadWheelBtn','squadRescueButton'],['touchScanBtn','touchPrevWeaponBtn'],['touchSprintBtn','touchNextWeaponBtn'],['touchShieldBtn'],['touchRepairBtn'],['touchTrapBtn'],['touchCacheBtn','squadReviveButton']];
function slotFor(id){return SLOT_IDS.findIndex(ids=>ids.includes(id));}
function plan(items,width,height,raw={},mode='field'){
 if(!items.some(item=>slotFor(item.id)>=0))return packPlan(items,width,height,raw,mode);
 const settings=normalize(raw),virtual=SLOT_IDS.map((ids,i)=>({id:'slot_'+i,stick:i===0}));
 const positions={};for(const item of items){const slot=slotFor(item.id);if(slot<0)continue;const saved=settings.sharedCore&&slot<8?settings.corePositions?.['slot_'+slot]:null;const legacy=settings.positions[mode]?.[item.id];if(saved||legacy)positions['slot_'+slot]=saved||legacy;}
 const custom=Object.keys(positions).length>0,frameHeight=custom?height:Math.min(height,330);
 const boxes=packPlan(virtual,width,frameHeight,{...settings,positions:{[mode]:positions}},mode).map(p=>({...p,y:p.y+Math.max(0,height-frameHeight)}));
 return items.map(item=>{const slot=slotFor(item.id);return slot<0?null:{...boxes[slot],...item};}).filter(Boolean);
}
function bindPress(button){
 if(!button||button.dataset.reliableTouch==='1')return;button.dataset.reliableTouch='1';let press=null,last=-Infinity;
 button.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||button.disabled)return;press={id:e.pointerId,x:e.clientX,y:e.clientY};},true);
 button.addEventListener('pointercancel',()=>{press=null;},true);
 button.addEventListener('pointerup',e=>{if(!press||press.id!==e.pointerId)return;const p=press;press=null;const r=button.getBoundingClientRect();if(button.disabled||Math.hypot(e.clientX-p.x,e.clientY-p.y)>28||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return;e.preventDefault();last=Date.now();button.click();},{capture:true,passive:false});
 button.addEventListener('click',e=>{if(e.isTrusted&&Date.now()-last<650){e.preventDefault();e.stopImmediatePropagation();}},true);
}
function nodes(mode){if(typeof document==='undefined')return[];const names={squadAttackButton:'Attack',squadAmmoModeButton:'Ammo type',squadCaptureButton:'Capture',squadRescueButton:'Rescue',squadReviveButton:'Revive',squadMedButton:'Med',squadArmorButton:'Armor',squadRescueToolButton:'Rescue tool'};const ids=mode==='coop'?['squadJoystick',...Array.from(document.querySelectorAll('.squadActions button')).map(b=>b.id)]:['touchStickShell',...Array.from(document.querySelectorAll(mode==='combat'?'#combatTouchCluster .touchBtn':'#mapTouchCluster .touchBtn')).map(b=>b.id),...(mode==='field'?['touchCacheBtn','touchSquadWheelBtn']:[])];return ids.map((id,i)=>{const el=document.getElementById(id);return el?{id,stick:i===0,label:i===0?'Move':(names[id]||el.querySelector('.touchBtnLabel')?.textContent||el.querySelector('.touchBtnMini')?.textContent||el.textContent||id).trim().replace(/\s+/g,' ').slice(0,36),el}:null;}).filter(Boolean).sort((a,b)=>{const rank=id=>/Joystick|StickShell/.test(id)?0:/Attack/.test(id)?1:/AmmoMode|FieldAmmo/.test(id)?2:/Capture/.test(id)?3:/RescueButton/.test(id)?4:/Med/.test(id)?5:/Armor/.test(id)?6:/Roll/.test(id)?7:/Secondary|RescueTool/.test(id)?8:9;return rank(a.id)-rank(b.id);});}
let lastSolo='',lastCoop='';
function soloStageHeight(viewHeight,stageTop,dockHeight=0){
 const minimum=180+dockHeight;
 const available=viewHeight-stageTop-12;
 return Math.round(available>=minimum?available:Math.max(minimum,viewHeight-16));
}
function focusSoloField(){
 applySolo();
 const stage=document.querySelector('.mapStage');
 if(!stage)return;
 const vh=globalThis.TigerDevicePlay?.viewportHeight?.()||innerHeight;
 const rect=stage.getBoundingClientRect();
 if(rect.top<0||rect.bottom>vh-4)globalThis.scrollTo(0,Math.max(0,(globalThis.scrollY||0)+rect.top));
}
let soloCameraSize="";
function applySolo(){
 if(typeof document==='undefined')return;
 const root=document.querySelector('.touchOverlay');
 if(!root)return;
 document.body.classList.add('customTouchControls');
 const stage=root.parentElement;
 if(stage){
  const docTop=Math.max(0,stage.getBoundingClientRect().top+(globalThis.scrollY||0));
  const docked=document.body.classList.contains('soloBattleDocked'),compact=root.classList.contains('compactTouch');
  const vh=globalThis.TigerDevicePlay?.viewportHeight?.()||globalThis.visualViewport?.height||innerHeight;
  const sideways=compact&&innerWidth>innerHeight&&vh<550;
  stage.classList.toggle('soloSideDock',docked&&sideways);
  const compactDockHeight=clamp(Math.round(vh*.42),168,190);
  if(docked&&compact)stage.style.setProperty('--solo-dock-height',`${compactDockHeight}px`);
  const dockHeight=docked&&!sideways?(compact?compactDockHeight:Math.max(204,root.offsetHeight)):0;
  const height=soloStageHeight(vh,sideways?vh:docTop,dockHeight);
  stage.classList.toggle('soloFieldUsesViewport',docTop+height>vh-4);
  if(Math.abs(stage.getBoundingClientRect().height-height)>1)stage.style.setProperty('height',`${height}px`,'important');
  const canvas=document.getElementById('cv'),size=`${canvas?.clientWidth}:${canvas?.clientHeight}`;
  if(size!==soloCameraSize){
   soloCameraSize=size;
   globalThis.resizeCanvasForViewport?.();
  }
 }
 const s=read();document.documentElement.style.setProperty('--control-opacity',s.opacity/100);document.documentElement.style.setProperty('--control-gap',`${s.gap}px`);document.documentElement.style.setProperty('--control-stick',`${s.joystick}px`);
 const combat=document.getElementById('combatTouchCluster'),mode=combat&&(combat.style.display==='grid'||globalThis.getComputedStyle?.(combat).display==='grid')?'combat':'field',rect=root.getBoundingClientRect(),key=[mode,Math.round(rect.width),Math.round(rect.height),revision,document.body.classList.contains('soloBattleDocked')].join(':');if(root.classList.contains('compactTouch')){
  const docked=document.body.classList.contains('soloBattleDocked');
  const compactKey=['simple',Math.round(rect.width),Math.round(rect.height),revision,docked,innerWidth>innerHeight].join(':');
  if(compactKey!==lastSolo){
   lastSolo=compactKey;globalThis.TigerCompactControls?.apply(root,document.getElementById('touchStickShell'),rect.width,rect.height,s,docked);
  }
  return;
 }
 if(key===lastSolo)return;lastSolo=key;
 if(document.body.classList.contains('soloBattleDocked')){for(const item of [...nodes('field'),...nodes('combat')])item.el.style.order=String(slotFor(item.id));for(const item of [...nodes('field'),...nodes('combat')])for(const key of ['left','top','right','bottom','width','height'])item.el.style.removeProperty(key);return;}
 for(const p of plan(nodes(mode),rect.width,rect.height,s,mode)){for(const [k,v]of Object.entries({left:p.x,top:p.y,width:p.w,height:p.h})){p.el.style.setProperty(k,`${v}px`,'important');}p.el.style.setProperty('right','auto','important');p.el.style.setProperty('bottom','auto','important');}
}
function applyCoop(){if(typeof document==='undefined')return;const root=document.querySelector('.squadControls');if(!root)return;const s=read(),mobile=globalThis.matchMedia?.('(min-width:0px)').matches;document.body.classList.toggle('customCoopControls',!!mobile);if(!mobile){root.style.removeProperty('height');for(const item of nodes('coop'))for(const key of ['left','top','right','bottom','width','height'])item.el.style.removeProperty(key);return;}document.documentElement.style.setProperty('--control-opacity',s.opacity/100);document.documentElement.style.setProperty('--control-gap',`${s.gap}px`);document.documentElement.style.setProperty('--control-stick',`${s.joystick}px`);if(root.classList?.contains('compactTouch')){
 const arena=document.getElementById('squadArena')?.getBoundingClientRect();
 const docked=document.body.classList.contains('battleControlsDocked');
 const vh=globalThis.visualViewport?.height||innerHeight,top=Math.max(8,arena?.top??8);
 const w=docked?root.getBoundingClientRect().width:arena?.width||innerWidth-32;
 const h=docked?190:Math.min(arena?.bottom??vh-8,vh-8)-top;
 root.classList.toggle('compactOffBattlefield',!docked&&h<148);
 const key=['simple',Math.round(w),Math.round(h),Math.round(top),Math.round(arena?.left||0),revision,docked,innerWidth>innerHeight].join(':');
 if(key===lastCoop&&root.dataset.layoutApplied==='compact')return;
 lastCoop=key;root.dataset.layoutApplied='compact';
 if(!docked){
  root.style.setProperty('left',`${Math.max(8,arena?.left||16)}px`,'important');
  root.style.setProperty('right','auto','important');
  root.style.setProperty('top',`${top}px`,'important');
  root.style.setProperty('bottom','auto','important');
  root.style.setProperty('width',`${w}px`,'important');
  root.style.setProperty('height',`${Math.max(0,h)}px`,'important');
 }else for(const key of ['top','bottom','left','right','width','height'])root.style.removeProperty(key);
 if(h>=148)globalThis.TigerCompactControls?.apply(root,document.getElementById('squadJoystick'),w,h,s,docked);
 return;
}if(document.body.classList.contains('battleControlsDocked')){root.style.removeProperty('height');for(const item of nodes('coop'))item.el.style.order=String(slotFor(item.id));for(const item of nodes('coop'))for(const key of ['left','top','right','bottom','width','height'])item.el.style.removeProperty(key);return;}const arena=document.getElementById('squadArena')?.getBoundingClientRect(),w=Math.max(240,Math.min(innerWidth-32,arena?.width||innerWidth-32)),h=Math.max(180,Math.min(innerHeight-130,arena?Math.min(arena.height,innerHeight-arena.top-8):innerHeight*.68)),items=nodes('coop'),key=[w,h,revision,items.map(i=>i.id).join(',')].join(':');if(key===lastCoop&&root.dataset.layoutApplied==='1'&&items.every(i=>i.el.style.getPropertyValue('left')))return;lastCoop=key;root.dataset.layoutApplied='1';root.style.setProperty('left',`${Math.max(8,arena?.left||16)}px`,'important');root.style.setProperty('right','auto','important');root.style.setProperty('width',`${w}px`,'important');root.style.setProperty('height',`${h}px`,'important');for(const p of plan(items,w,h,s,'coop')){for(const [k,v]of Object.entries({left:p.x,top:p.y,width:p.w,height:p.h}))p.el.style.setProperty(k,`${v}px`,'important');p.el.style.setProperty('right','auto','important');p.el.style.setProperty('bottom','auto','important');}}
function refresh(){lastSolo=lastCoop='';applySolo();applyCoop();}
function openCompact(onClose){
 const compact=globalThis.TigerCompactControls;
 const draft=normalize(read());
 const d=document.createElement('dialog');
 d.id='touchLayoutDialog';d.setAttribute('aria-label','Arrange Controls');
 d.innerHTML='<h2>Arrange Controls</h2><p>Drag a button to move it. Use the sliders to change size or transparency.</p><div class="controlEditorTabs"><button type="button" data-orientation="portrait">Portrait</button><button type="button" data-orientation="landscape">Landscape</button></div><div class="controlEditorSettings"></div><p class="controlEditorNotice" role="status">The same layout works in Solo and Squad.</p><div class="controlEditorStage" aria-label="Control layout preview"></div><div class="controlEditorFooter"><button type="button" data-editor="reset">Reset this view</button><button type="button" data-editor="cancel">Cancel</button><button type="button" data-editor="save">Save Controls</button></div>';
 document.body.appendChild(d);
 const stage=d.querySelector('.controlEditorStage'),notice=d.querySelector('.controlEditorNotice');
 let view=innerWidth>innerHeight?'landscape':'portrait';
 function paint(){
  for(const b of d.querySelectorAll('[data-orientation]'))b.setAttribute('aria-pressed',String(b.dataset.orientation===view));
  stage.style.width=view==='portrait'?'min(100%,360px)':'100%';
  stage.style.height=view==='portrait'?'420px':'235px';
  stage.replaceChildren();
  const {width,height}=stage.getBoundingClientRect();
  for(const p of compact.plan(width,height,draft,view)){
   const b=document.createElement('button');b.type='button';b.className='controlEditorPiece'+(p.stick?' stick':'');
   b.dataset.control=p.id;b.textContent=p.label;b.setAttribute('aria-label','Move '+p.label);
   Object.assign(b.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px',background:'rgba(12,38,55,'+draft.compactOpacity/100+')'});
   let drag=null;
   function place(x,y){return {x:clamp(x,8,width-p.w-8),y:clamp(y,8,height-p.h-8)};}
   function savePosition(x,y){
    const point=place(x,y);
    draft.compactPositions[view][p.id]={x:(point.x+p.w/2)/width,y:(point.y+p.h/2)/height};
    notice.textContent='Save to use these positions in Solo and Squad.';
    paint();
    stage.querySelector('[data-control="'+p.id+'"]')?.focus();
   }
   b.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();drag={id:e.pointerId,x:e.clientX,y:e.clientY};b.setPointerCapture?.(e.pointerId);};
   b.onpointermove=e=>{if(drag?.id!==e.pointerId)return;const point=place(p.x+e.clientX-drag.x,p.y+e.clientY-drag.y);b.style.left=point.x+'px';b.style.top=point.y+'px';};
   b.onpointerup=e=>{if(drag?.id!==e.pointerId)return;savePosition(parseFloat(b.style.left),parseFloat(b.style.top));};
   b.onpointercancel=()=>paint();
   b.onkeydown=e=>{const delta={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[e.key];if(delta){e.preventDefault();savePosition(p.x+delta[0],p.y+delta[1]);}};
   stage.appendChild(b);
  }
 }
 d.querySelectorAll('[data-orientation]').forEach(b=>{b.onclick=()=>{view=b.dataset.orientation;paint();};});
 for(const [key,label,min,max,suffix] of [['joystick','Joystick size',120,240,'px'],['button','Button size',44,84,'px'],['gap','Button spacing',10,36,'px'],['compactOpacity','Button opacity',20,100,'%']]){
  const row=document.createElement('label'),input=document.createElement('input'),value=document.createElement('output');
  row.textContent=label+' ';value.textContent=draft[key]+suffix;
  input.type='range';input.min=min;input.max=max;input.value=draft[key];input.setAttribute('aria-label',label);
  input.oninput=()=>{draft[key]=Number(input.value);value.textContent=draft[key]+suffix;paint();};
  row.append(value,input);d.querySelector('.controlEditorSettings').append(row);
 }
 d.querySelector('[data-editor="reset"]').onclick=()=>{draft.compactPositions[view]={};paint();};
 d.querySelector('[data-editor="cancel"]').onclick=()=>d.close();
 d.querySelector('[data-editor="save"]').onclick=()=>{
  const next=normalize(draft);
  try{localStorage.setItem(KEY,JSON.stringify(next));}catch(_){notice.textContent='Could not save controls on this device.';return;}
  settings=next;revision++;refresh();globalThis.dispatchEvent?.(new Event('touch-layout-saved'));d.close();
 };
 d.addEventListener('close',()=>{d.remove();onClose();},{once:true});
 globalThis.dispatchEvent?.(new Event('mission-route-open'));d.showModal();paint();
}
function open({mode='field',onClose=()=>{}}={}){
 if(typeof document!=='undefined'&&!document.getElementById('touchLayoutDialog')?.open&&read().simple&&globalThis.TigerCompactControls){openCompact(onClose);return;}
 if(typeof document==='undefined'||document.getElementById('touchLayoutDialog')?.open)return;let draft=normalize(read()),tab=MODES.includes(mode)?mode:'field',selected=null,stage,notice,drag=null;
 const d=document.createElement('dialog');d.id='touchLayoutDialog';d.setAttribute('aria-labelledby','touchLayoutTitle');d.innerHTML='<h2 id="touchLayoutTitle">Arrange Controls</h2><p>Drag any control inside the preview. Select a control and use arrow keys for precise moves. Layouts save on this device. Sizes adapt to fit small screens. In Docked mode, controls stay below the map; switch to Overlay for free placement.</p><div class="controlEditorTabs"></div><label><input type="checkbox" id="shareCoreControls"> Share core positions between Solo and Squad</label><div class="controlEditorSettings"></div><p class="controlEditorNotice" role="status">Core positions match in Solo and Squad. Extra actions use separate slots. Preview buttons never fire a weapon.</p><div class="controlEditorStage" aria-label="Control layout preview"></div><div class="controlEditorFooter"><button type="button" data-editor="reset">Reset this layout</button><button type="button" data-editor="cancel">Cancel</button><button type="button" data-editor="save">Save Controls</button></div>';
 document.body.appendChild(d);const share=d.querySelector('#shareCoreControls');share.checked=draft.sharedCore;share.onchange=()=>{draft.sharedCore=share.checked;paint();};stage=d.querySelector('.controlEditorStage');notice=d.querySelector('.controlEditorNotice');stage.style.height=`${Math.min(620,Math.max(400,innerHeight*.65))}px`;
 function paint(){for(const b of d.querySelectorAll('[data-control-mode]'))b.setAttribute('aria-pressed',String(b.dataset.controlMode===tab));stage.replaceChildren();const r=stage.getBoundingClientRect(),items=nodes(tab);if(!items.length){notice.textContent='Open a Co-op mission to arrange its controls. Field and Combat can be edited here.';return;}for(const p of plan(items,r.width,r.height,draft,tab)){const b=document.createElement('button');b.type='button';b.dataset.control=p.id;b.className='controlEditorPiece'+(p.stick?' stick':'');b.textContent=p.label;b.setAttribute('aria-label',`Move ${p.label}`);Object.assign(b.style,{left:`${p.x}px`,top:`${p.y}px`,width:`${p.w}px`,height:`${p.h}px`,opacity:draft.opacity/100});b.onclick=()=>{selected=p.id;notice.textContent=`${p.label} selected. Drag it or use arrow keys.`;};b.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();selected=p.id;drag={id:e.pointerId,p,x:e.clientX,y:e.clientY,b};b.setPointerCapture?.(e.pointerId);};b.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;e.preventDefault();const x=clamp(p.x+e.clientX-drag.x,8,r.width-p.w-8),y=clamp(p.y+e.clientY-drag.y,8,r.height-p.h-8);b.style.left=`${x}px`;b.style.top=`${y}px`;};const end=e=>{if(!drag||drag.id!==e.pointerId)return;const x=parseFloat(b.style.left),y=parseFloat(b.style.top);draft.positions[tab][p.id]={x:(x+p.w/2)/r.width,y:(y+p.h/2)/r.height};if(draft.sharedCore&&slotFor(p.id)>=0&&slotFor(p.id)<8)draft.corePositions['slot_'+slotFor(p.id)]=draft.positions[tab][p.id];drag=null;notice.textContent='Position updated. Nearby controls keep an 8px safety gap. Save Controls to apply.';paint();};b.onpointerup=end;b.onpointercancel=()=>{drag=null;paint();};b.onkeydown=e=>{const deltas={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]},v=deltas[e.key];if(!v)return;e.preventDefault();draft.positions[tab][p.id]={x:clamp((p.x+p.w/2+v[0])/r.width,0,1),y:clamp((p.y+p.h/2+v[1])/r.height,0,1)};if(draft.sharedCore&&slotFor(p.id)>=0&&slotFor(p.id)<8)draft.corePositions['slot_'+slotFor(p.id)]=draft.positions[tab][p.id];paint();stage.querySelector(`[data-control="${p.id}"]`)?.focus();};stage.appendChild(b);}}
 for(const name of MODES){const b=document.createElement('button');b.type='button';b.dataset.controlMode=name;b.textContent=name==='coop'?'Co-op':name==='combat'?'Combat':'Field';b.onclick=()=>{tab=name;paint();};d.querySelector('.controlEditorTabs').appendChild(b);}
 for(const [key,label,min,max]of [['joystick','Joystick size',120,240],['button','Button size',44,84],['gap','Button spacing',10,36],['opacity','Button opacity',20,100]]){const row=document.createElement('label');row.textContent=label+' ';const value=document.createElement('output');value.textContent=draft[key]+(key==='opacity'?'%':'px');const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.value=draft[key];input.setAttribute('aria-label',label);input.oninput=()=>{draft[key]=Number(input.value);value.textContent=draft[key]+(key==='opacity'?'%':'px');paint();};row.append(value,input);d.querySelector('.controlEditorSettings').appendChild(row);}
 d.querySelector('[data-editor="reset"]').onclick=()=>{draft.positions[tab]={};if(draft.sharedCore){draft.corePositions={};for(const mode of MODES)for(const id of Object.keys(draft.positions[mode]))if(slotFor(id)>=0&&slotFor(id)<8)delete draft.positions[mode][id];}paint();notice.textContent='Positions reset for this tab. Save Controls to apply.';};d.querySelector('[data-editor="cancel"]').onclick=()=>d.close();d.querySelector('[data-editor="save"]').onclick=()=>{if(draft.sharedCore)for(const [id,position]of Object.entries(draft.positions[tab])){const slot=slotFor(id);if(slot>=0&&slot<8)draft.corePositions['slot_'+slot]=position;}const next=normalize(draft);try{localStorage.setItem(KEY,JSON.stringify(next));}catch(e){notice.textContent='Could not save on this device. Free storage and try again.';return;}settings=next;revision++;refresh();globalThis.dispatchEvent?.(new Event('touch-layout-saved'));d.close();};d.addEventListener('close',()=>{d.remove();onClose();},{once:true});globalThis.dispatchEvent?.(new Event('mission-route-open'));d.showModal();paint();
}
if(typeof window!=='undefined'){
 let landscape=innerWidth>innerHeight;
 function resizeControls(){
  const next=innerWidth>innerHeight;
  const field=document.querySelector('.mapStage')?.getBoundingClientRect();
  const keepField=landscape!==next&&document.getElementById('soloFieldVitals')?.hidden===false&&field?.top<innerHeight&&field.bottom>0;
  landscape=next;
  refresh();
  if(keepField)window.requestAnimationFrame(focusSoloField);
 }
 window.addEventListener('resize',resizeControls);
 window.visualViewport?.addEventListener?.('resize',resizeControls);
 let scrollQueued=false;
 document.addEventListener?.('scroll',e=>{
  if(e.target?.id!=='liveSquadOverlay'||scrollQueued)return;
  scrollQueued=true;window.requestAnimationFrame(()=>{scrollQueued=false;applyCoop();});
 },{capture:true,passive:true});
}
return Object.freeze({KEY,normalize,plan,slotFor,overlaps,bindPress,simple:()=>read().simple,soloStageHeight,focusSoloField,applySolo,applyCoop,open,refresh});
});
