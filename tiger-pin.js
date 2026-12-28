/* The field remains visible behind the close-up. One input per highlighted command. */
window.TigerPin=(()=>{
  let active=null;
  function show(owner,tiger,soldier,done){
    if(active||document.hidden||!window.TigerStrikeBattlefieldRenderer)return false;
    const box=document.createElement('dialog');
    box.style.cssText='padding:10px;border:2px solid #fdb652;border-radius:18px;background:#101d23;color:white;width:min(90vw,480px);max-height:90dvh;box-sizing:border-box;text-align:center;font:bold 17px system-ui;touch-action:manipulation';
    box.innerHTML='<div>PINNED • Tap in order <span></span></div><canvas width="800" height="330" style="display:block;width:100%;height:min(34dvh,195px);object-fit:contain"></canvas><progress max="3000" value="3000" style="width:100%;accent-color:orange"></progress><div style="display:flex;gap:6px"><button>1 Block</button><button>2 Push</button><button>3 Roll</button></div>';
    document.body.append(box);
    box.oncancel=e=>e.preventDefault();
    if(!box.showModal){box.remove();return false;}
    box.showModal();
    const buttons=[...box.querySelectorAll('button')],ctx=box.querySelector('canvas').getContext('2d'),bar=box.querySelector('progress'),timer=box.querySelector('span');
    let step=0,start,raf,timeout;
    function highlight(){
      buttons.forEach((b,i)=>{
        b.style.cssText='flex:1;min-width:0;margin:0;padding:0;height:56px;border-radius:12px;border:2px solid #7fa49e;font:bold 15px system-ui;background:'+(step===i?'#ffcc66;color:#111':'#203844;color:white');
        if(i<step)b.textContent='✓';
      });
    }
    function finish(ok){
      if(active?.box!==box)return;
      active=null;cancelAnimationFrame(raf);clearTimeout(timeout);
      window.removeEventListener('keydown',key,true);
      box.close();box.remove();done(ok);
    }
    function press(i){
      if(start===undefined||i!==step)return;
      if(performance.now()-start>=3000)return finish(false);
      if(++step===3)return finish(true);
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
      if(start===undefined){start=now;timeout=setTimeout(()=>finish(false),3000);}
      const ms=now-start;
      if(ms>=3000)return finish(false);
      bar.value=3000-ms;timer.textContent=((3000-ms)/1000).toFixed(1)+'s';
      const pad=padState();
      [0,2,1].forEach((id,i)=>{
        const down=!!pad?.[id]?.pressed;
        if(down&&!held[i])press(i);
        held[i]=down;
      });
      if(active?.box!==box)return;
      const art=window.TigerStrikeBattlefieldRenderer;
      const bite=Math.sin(ms/116),strain=step*10;
      const sky=ctx.createRadialGradient(390,220,10,390,220,430);
      sky.addColorStop(0,'#775939');sky.addColorStop(1,'#101d23');
      ctx.fillStyle=sky;ctx.fillRect(0,0,800,330);
      art.drawGroundTexture?.(ctx,{x:0,y:0,w:800,h:330},{family:"forest",heavy:false});
      ctx.save();ctx.translate(483+strain,236);ctx.rotate(-1.48+.07*bite);
      art.drawSoldier(ctx,{...soldier,x:0,y:0,face:Math.PI},{scale:3.22,showMarker:false,lowerWeapon:true,now:Date.now()});
      ctx.restore();
      art.drawTiger(ctx,{...tiger,x:311-strain+18*bite,y:194+24*bite,hp:100,attackWarnings:[],holdUntil:0,staggerUntil:0,alive:true},
        {scale:3.48,now:Date.now(),showState:false,roaring:true,attack:{kind:'bite',startedAt:Date.now()-600,resolveAt:Date.now()-ms%420}});
      raf=requestAnimationFrame(frame);
    }
    raf=requestAnimationFrame(frame);
    return true;
  }
  return {show,get owner(){return active?.owner},cancel(owner){if(owner===active?.owner)active?.finish(null);}};
})();
