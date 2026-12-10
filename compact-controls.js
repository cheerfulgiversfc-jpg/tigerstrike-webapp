(function(root){
  'use strict';
  const slots=['move','fire','dodge','action','gear','menu'];
  const labels=['Move','Fire','Dodge','Action','Gear','Menu'];
  const instances=new WeakMap();
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function plan(width,height,settings={},orientation='portrait'){
    const w=Math.max(1,width),h=Math.max(1,height);
    const edge=8,narrow=w<340,short=orientation==='landscape'&&h<300;
    const gap=clamp(settings.gap??12,8,narrow||short?10:16);
    const size=Math.floor(clamp(settings.button??58,44,Math.max(44,Math.min(narrow?50:68,(h-gap*2-edge*2)/3,w*.23))));
    const stick=Math.min(settings.joystick??176,h-edge*2-(short?size+gap:0),
      Math.max(56,w-size*2-gap-edge*3-15),w*(narrow?.42:.45));
    const column=w-edge-size,adjacent=column-gap-size,base=h-edge-size,upper=base-gap-size;
    const boxes=[
      {x:edge,y:h-edge-stick,w:stick,h:stick},
      {x:column,y:upper,w:size,h:size},
      {x:adjacent,y:upper,w:size,h:size},
      {x:adjacent,y:base,w:size,h:size},
      {x:column,y:base,w:size,h:size},
      {x:short?edge:column,y:short?edge:upper-gap-size,w:size,h:size}
    ].map((box,i)=>({...box,id:slots[i],label:labels[i],stick:i===0}));
    // Accept a saved placement only when every control remains usable.
    const collides=(a,b)=>a.x<b.x+b.w+8&&a.x+a.w+8>b.x&&a.y<b.y+b.h+8&&a.y+a.h+8>b.y;
    boxes.forEach((box,i)=>{
      const saved=settings.compactPositions?.[orientation]?.[box.id];
      if(!saved)return;
      const next={...box,x:clamp(saved.x*w-box.w/2,edge,w-edge-box.w),y:clamp(saved.y*h-box.h/2,edge,h-edge-box.h)};
      if(!boxes.some((other,j)=>i!==j&&collides(next,other)))boxes[i]=next;
    });
    return boxes;
  }
  const action=(key,label,icon,run,disabled=false,detail='')=>({key,label,icon,run,disabled,detail});
  function buttonAction(id,label,icon,options={}){
    const button=root.document?.getElementById(id);
    if(!button)return null;
    const liveKey=button.dataset.squadAction||button.dataset.missionObjective||'';
    return action(options.key||id+':'+liveKey,label,icon,()=>{
      const live=root.document.getElementById(id);
      if(live&&!live.disabled&&(live.dataset.squadAction||live.dataset.missionObjective||'')===liveKey)live.click();
    },button.disabled||!!options.disabled,options.detail||'');
  }
  function controls(model,tray){
    return tray
      ? [model.fire,model.dodge,model.heal,action('more','More','⋯'),model.armor]
      : [model.fire,model.dodge,model.context,action('gear','Gear','🎒',null,model.gearDisabled),model.menu];
  }
  function setText(element,value){if(element.textContent!==value)element.textContent=value;}
  function makeButton(){
    const b=root.document.createElement('button');
    b.type='button';
    const icon=root.document.createElement('span'),label=root.document.createElement('span'),detail=root.document.createElement('small');
    icon.className='compactIcon';icon.setAttribute('aria-hidden','true');label.className='compactLabel';
    b.append(icon,label,detail);
    return {b,icon,label,detail,config:null,pressed:null};
  }
  function paintButton(item,config){
    item.config=config;
    const {b,icon,label,detail}=item;
    b.disabled=!config||!!config.disabled;
    b.dataset.compactAction=config?.key||'';
    b.setAttribute('aria-label',config?.label||'Action');
    setText(icon,config?.icon||'◆');
    setText(label,config?.label||'Action');
    setText(detail,config?.detail||'');
    detail.hidden=!config?.detail;
  }
  function openMore(state){
    const d=root.document.createElement('dialog');
    d.className='compactMore';d.setAttribute('aria-label','More gear');
    const title=root.document.createElement('h2');title.textContent='More gear';
    const close=root.document.createElement('button');close.type='button';close.className='compactBack';close.textContent='Back to game';
    close.onclick=()=>d.close();
    d.append(title,close);
    const list=root.document.createElement('div');list.className='compactMoreList';d.append(list);
    state.dialog=d;
    for(const group of state.model.more||[]){
      const entries=group.items.filter(Boolean);
      if(!entries.length)continue;
      const name=root.document.createElement('h3');name.textContent=group.label;list.append(name);
      for(const entry of entries){
        const item=makeButton();paintButton(item,entry);list.append(item.b);
        item.b.addEventListener('click',()=>{
          const current=(state.model.more||[]).flatMap(g=>g.items).find(a=>a?.key===entry.key);
          if(!current||current.disabled)return;
          d.close();current.run?.(item.b);
        });
        root.TigerTouchLayout?.bindPress(item.b);
      }
    }
    d.addEventListener('close',()=>{state.dialog=null;d.remove();},{once:true});
    root.document.body.append(d);d.showModal();
  }
  function mount(host,model){
    if(!host?.classList||!host.appendChild||!root.document?.createElement)return;
    let state=instances.get(host);
    if(!model?.enabled){
      if(state){state.tray=false;state.dialog?.close();state.layer.hidden=true;}
      host.classList.remove('compactTouch');
      return;
    }
    if(!state){
      const layer=root.document.createElement('div');layer.className='compactTouchLayer';
      state={layer,items:new Map(),model,tray:false,dialog:null};
      for(const slot of slots.slice(1)){
        const item=makeButton(),b=item.b;b.className='compactTouchButton';b.dataset.compactSlot=slot;
        b.addEventListener('pointerdown',()=>{item.pressed=item.config?.key||'';});
        b.addEventListener('pointercancel',()=>{item.pressed=null;});
        b.addEventListener('keydown',()=>{item.pressed=null;});
        b.addEventListener('click',()=>{
          const pressed=item.pressed;item.pressed=null;
          const config=item.config;
          if(!config||config.disabled||(pressed!==null&&pressed!==config.key))return;
          if(config.key==='gear'){state.tray=true;root.markTigerTutorialAction?.('compact_gear');}
          else if(config.key==='more'){state.tray=false;openMore(state);}
          else{if(slot!=='fire'&&slot!=='dodge')state.tray=false;config.run?.(b);}
          paint(state);
        });
        root.TigerTouchLayout?.bindPress(b);
        state.items.set(slot,item);layer.append(b);
      }
      host.appendChild(layer);instances.set(host,state);
    }
    if(state.model.run!==model.run){state.tray=false;state.dialog?.close();}
    state.model=model;state.layer.hidden=false;host.classList.add('compactTouch');
    paint(state);
  }
  function paint(state){
    const actions=controls(state.model,state.tray);
    let index=0;
    for(const item of state.items.values())paintButton(item,actions[index++]);
  }
  function dismiss(host){
    const state=instances.get(host);
    if(!state?.tray)return false;
    state.tray=false;paint(state);return true;
  }
  function hint(key){
    const d=root.document;
    const host=d?.querySelector('.touchOverlay.compactTouch'),state=instances.get(host);
    if(!state)return null;
    const inDialog=state.dialog&&Array.from(state.dialog.querySelectorAll('[data-compact-action]')).find(b=>b.dataset.compactAction===key);
    if(inDialog)return inDialog;
    const item=[...state.items.values()].find(x=>x.config?.key===key);
    return item?.b||state.items.get('gear')?.b;
  }
  function apply(host,stick,width,height,settings,docked=false){
    const state=instances.get(host);
    if(!state||!stick||!width||!height)return false;
    const landscape=root.innerWidth>root.innerHeight;
    const orientation=landscape?'landscape':'portrait';
    const boxes=plan(width,height,settings,orientation);
    host.style.setProperty('--compact-opacity',String((settings.compactOpacity??40)/100));
    host.classList.toggle('compactDocked',docked);
    for(const box of boxes){
      const element=box.stick?stick:state.items.get(box.id)?.b;
      if(!element)continue;
      for(const [key,value] of Object.entries({left:box.x,top:box.y,width:box.w,height:box.h})){
        element.style.setProperty(key,value+'px','important');
      }
      element.style.setProperty('right','auto','important');
      element.style.setProperty('bottom','auto','important');
    }
    return true;
  }
  const api=Object.freeze({plan,controls,action,buttonAction,mount,apply,dismiss,hint});
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.TigerCompactControls=api;
})(globalThis);
