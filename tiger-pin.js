/* The field remains visible behind the close-up. One input per highlighted command. */
window.TigerPin=(()=>{
  let active=null;
  function show(owner,tiger,soldier,done,ready,submit){
    if(active||document.hidden||!window.TigerStrikeBattlefieldRenderer)return false;
    const box=document.createElement('dialog');
    box.style.cssText='position:fixed;inset:0;margin:auto;padding:8px;border:2px solid #fdb652;border-radius:18px;background:#101d23;color:white;width:min(94vw,510px);max-height:96dvh;box-sizing:border-box;text-align:center;font:bold clamp(14px,5vw,17px) system-ui;touch-action:manipulation';
    box.innerHTML='<div>POUNCE! <span></span></div><canvas width="800" height="330" style="display:block;width:100%;height:min(38vw,calc(94dvh - 140px),201px);max-height:201px;object-fit:contain"></canvas><progress max="3000" value="3000" style="width:100%;accent-color:orange"></progress><div style="display:flex;gap:6px"><button>1 Block</button><button>2 Push</button><button>3 Roll</button></div>';
    document.body.append(box);
    box.oncancel=e=>e.preventDefault();
    if(!box.showModal){box.remove();return false;}
    box.showModal();
    const buttons=[...box.querySelectorAll('button')],ctx=box.querySelector('canvas').getContext('2d'),bar=box.querySelector('progress'),timer=box.querySelector('span');
    const title=timer.parentElement;
    if(title)title.style.minHeight="24px";
    let step=0,start,raf,timeout,intro,painted=false,result,ending;
    const ease=x=>{const v=Math.min(1,Math.max(0,x));return v*v*(3-2*v);};
    let blockedAt,pushedAt;
    function bank(ok){
      if(result!==undefined)return;
      result=ok;active.result=ok;
      ending=performance.now();
      clearTimeout(timeout);
      if(title)title.firstChild.nodeValue=ok?'BREAKING FREE ':'BITTEN ';
      timer.textContent='';
      highlight();
      submit?.(ok);
      timeout=setTimeout(()=>finish(ok),950);
    }
    function highlight(){
      buttons.forEach((b,i)=>{
        const lit=painted&&step===i&&result===undefined;
        b.disabled=!lit||!painted;
        b.style.cssText='appearance:none;opacity:1;touch-action:manipulation;flex:1;min-width:0;margin:0;padding:0;height:56px;border-radius:12px;border:2px solid #7fa49e;font:bold 15px system-ui;background:'+(lit?'#ffcf61;color:#111;-webkit-text-fill-color:#111':'#203844;color:white;-webkit-text-fill-color:white');
        if(i<step)b.textContent='✓';
      });
    }
    function finish(ok){
      if(active?.box!==box)return;
      active=null;cancelAnimationFrame(raf);clearTimeout(timeout);
      window.removeEventListener('keydown',key,true);
      box.close();box.remove();done(ok);
    }
    function startClock(now){
      start=now;
      timeout=setTimeout(()=>bank(false),3000);
      ready?.();
    }
    function press(i){
      if(result!==undefined||!painted||i!==step||document.hidden)return;
      // A tap can arrive between the paint and the next animation callback.
      if(start===undefined)startClock(performance.now());
      if(performance.now()-start>=3000)return bank(false);
      if(step===0)blockedAt=performance.now();
      if(step===1)pushedAt=performance.now();
      if(++step===3)return bank(true);
      highlight();
    }
    function key(e){
      e.stopImmediatePropagation();
      if(!e.repeat&&['1','2','3'].includes(e.key)){e.preventDefault();press(Number(e.key)-1);}
    }
    window.addEventListener('keydown',key,true);
    buttons.forEach((b,i)=>{b.type='button';b.onclick=()=>press(i);});
    active={box,owner,finish};
    highlight();
    const padState=()=>Array.from(navigator.getGamepads?.()||[]).find(Boolean)?.buttons;
    let held=[true,true,true];
    function frame(){
      if(active?.box!==box)return;
      const now=performance.now();
      if(intro===undefined)intro=now;
      const elapsed=now-intro;
      // Paint the fully enabled row first. The next visible frame starts the clock.
      if(!painted&&elapsed>=760&&!document.hidden){
        painted=true;
        highlight();
        if(title)title.firstChild.nodeValue="PINNED • Tap in order ";
        timer.textContent="3.0s";
      }else if(painted&&start===undefined&&!document.hidden){
        startClock(now);
      }
      if(start!==undefined&&result===undefined){
        const left=Math.max(0,3000-(now-start));
        bar.value=left;
        timer.textContent=(Math.ceil(left/100)/10).toFixed(1)+'s';
        if(!left)bank(false);
      }
      const pad=padState();
      [0,2,1].forEach((id,i)=>{
        const down=!!pad?.[id]?.pressed;
        if(down&&!held[i])press(i);
        held[i]=down;
      });
      if(active?.box!==box)return;
      if(ending!==undefined&&now-ending>=790)return finish(result);
      const art=window.TigerStrikeBattlefieldRenderer;
      const leap=ease((elapsed-85)/370),fall=ease((elapsed-365)/335);
      const guard=blockedAt===undefined?0:ease((now-blockedAt)/145);
      const push=pushedAt===undefined?0:ease((now-pushedAt)/190);
      const outro=now-(ending??now);
      const roll=result===true?ease((outro-170)/595):0;
      const recoil=result===true?ease(outro/310):0;
      const hit=result===false?Math.sin(Math.PI*ease(outro/460)):0;
      const bite=Math.sin(elapsed/110)*(1-guard*.8)*(1-recoil);
      const arc=Math.sin(leap*Math.PI);
      const sx=393+90*fall+roll*165,sy=197+25*fall-27*Math.sin(roll*Math.PI)+hit*9;
      const tx=196+115*leap+16*bite-34*push-30*recoil+hit*19;
      const ty=176-62*arc+17*Math.sin(Math.PI*fall)+fall*(11*bite-24*guard-19*push)+hit*39;
      ctx.save();
      const zoom=1+.25*fall-.25*roll;
      ctx.translate(400,182);ctx.scale(zoom,zoom);ctx.translate(-400,-182);
      const sky=ctx.createRadialGradient(390,220,10,390,220,430);
      sky.addColorStop(0,'#775939');sky.addColorStop(1,'#101d23');
      ctx.fillStyle=sky;ctx.fillRect(0,0,800,330);
      art.drawGroundTexture?.(ctx,{x:0,y:0,w:800,h:330},{family:"forest",heavy:false});
      // Flecks kicked up on landing and as the soldier rolls clear.
      for(const [age,x] of [[elapsed-408,380],[result===true?outro-295:-1,545]]){
        if(age<0||age>510)continue;
        const u=age/510;
        ctx.save();
        ctx.globalAlpha=.65*(1-u);
        ctx.fillStyle='#cfaa6d';
        for(let i=0;i<18;i++){
          const dx=(i%2?1:-1)*(36+i*8)*u;
          const y=260-(20+(i*31)%64)*Math.sin(Math.PI*u);
          ctx.fillRect(x+dx,y,2+i%5,3);
        }
        ctx.restore();
      }
      const at=Date.now();
      ctx.save();
      ctx.translate(sx,sy);
      ctx.rotate(-1.48*fall+.045*bite+1.48*roll);
      ctx.scale(1-.72*Math.sin(roll*Math.PI),1);
      art.drawSoldier(ctx,{...soldier,x:0,y:0,face:Math.PI},{
        scale:3.22,showMarker:false,lowerWeapon:true,now:at,
        pinPose:fall>.25&&roll<.82?{guard:guard*(1-roll),push}:null,
        assist:roll>.82?{reach:(1-roll)*5,dx:-20,dy:6}:null
      });
      ctx.restore();
      const strike=elapsed<510?'pounce':'bite';
      const contact=strike==='pounce'?at+85-elapsed:at-(hit?205:elapsed%420);
      art.drawTiger(ctx,{...tiger,x:tx,y:ty,hp:100,attackWarnings:[],holdUntil:0,staggerUntil:0,alive:true},
        {scale:3.32,now:at,showState:false,roaring:true,facing:1,
          attack:recoil>.6?null:{kind:strike,startedAt:contact-600,resolveAt:contact}});
      ctx.restore();
      raf=requestAnimationFrame(frame);
    }
    raf=requestAnimationFrame(frame);
    return true;
  }
  return {show,get owner(){return active?.owner},get resolving(){return active?.result!==undefined},cancel(owner){if(owner===active?.owner)active?.finish(active.result??null);}};
})();
