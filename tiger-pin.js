/* The field remains visible behind the close-up. One input per highlighted command. */
window.TigerPin=(()=>{
  let active=null;
  const ease=x=>{const v=Math.min(1,Math.max(0,x));return v*v*(3-2*v);};
  // The close-up and the helper's world view share one contact plane.
  function landingGround(ctx,ground,age,escape,field){
    const art=window.TigerStrikeBattlefieldRenderer;
    const water=ground==="water",mud=ground==="mud",grass=ground==="grass";
    const color=water?'#246776':mud?'#634730':grass?'#42572b':ground==="paved"?'#37414b':'#946b3b';
    if(!field){
      const floor=ctx.createLinearGradient(0,185,0,330);
      floor.addColorStop(0,water?'#498e91':color);
      floor.addColorStop(.6,color);floor.addColorStop(1,water?'#143f50':'#31291d');
      ctx.fillStyle=floor;ctx.fillRect(0,192,800,150);
      if(water){
        for(let i=0;i<30;i++){
          const x=(i*137+age*.024)%940-85,y=200+(i*43)%125;
          ctx.strokeStyle=i%3?'rgba(173,233,226,.34)':'rgba(14,58,74,.38)';
          ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y);
          ctx.quadraticCurveTo(x+19,y-4,x+46,y);ctx.stroke();
        }
      }else if(mud){
        for(let i=0;i<17;i++){
          const x=(i*297)%800,y=201+(i*39)%135;
          ctx.fillStyle=i%2?'#473425':'#906949';
          ctx.beginPath();ctx.ellipse(x,y,13+i%5*10,2+i%4,-.08,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='rgba(201,208,175,.5)';ctx.fillRect(x-10,y-2,21,1);
        }
      }
    }
    if(grass){
      const load=ease((age-330)/150),clear=escape<0?0:ease((escape-270)/200);
      for(let i=0;i<76;i++){
        const x=110+(i*137)%610,y=253+(i*23)%38;
        const bend=ease(175-Math.abs(x-426))*load;
        const pressure=Math.max(bend,ease(86-Math.abs(x-576))*clear);
        const lean=(i%2?-1:1)*(4+pressure*15);
        ctx.strokeStyle=i%3?'#758f46':'#99a761';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+lean*.6,y-8+pressure*7,x+lean,y-16+pressure*14);ctx.stroke();
      }
    }
    for(const [ms,x] of [[age-393,385],[age-486,510],[escape-265,560]]){
      if(ms<0||ms>540)continue;
      ctx.save();ctx.translate(x,266);ctx.scale(3.25,3.25);
      art.drawImpactTrail?.(ctx,0,0,ground,ms/540,{length:22,force:1.24});
      ctx.restore();
    }
  }

  // The modal and the partner's in-world view use the same joints and timing.
  function drawScene(ctx,tiger,soldier,{now,elapsed,blockedAt,pushedAt,result,ending,helper,field}){
    const art=window.TigerStrikeBattlefieldRenderer;
    // Side camera: the near paw hits the vest first. The hips follow the shoulders.
    const leap=ease((elapsed-65)/412),fall=ease((elapsed-345)/365);
    const guard=blockedAt===undefined?0:ease((now-blockedAt)/150);
    const push=pushedAt===undefined?0:ease((now-pushedAt)/200);
    const outro=now-(ending??now);
    const tuck=result===true?ease((outro-65)/250):0;
    const roll=result===true?ease((outro-165)/475):0;
    const rise=result===true?ease((outro-525)/265):0;
    const recoil=result===true?ease(outro/345):0;
    const hit=result===false?Math.sin(Math.PI*ease(outro/490)):0;
    const bite=(.5+.5*Math.sin(elapsed/139))*(1-guard*.85)*(1-recoil);
    const arc=Math.sin(leap*Math.PI),turn=Math.sin(roll*Math.PI);
    const brace=ease((elapsed-240)/120);

    const ground=soldier.pinGround||"dirt";
    const reduced=window.TigerCombatFeel?.settings?.().reducedFlashes;
    const weight=Math.sin(Math.PI*ease((elapsed-395)/285));
    const sx=488+6*fall+roll*139+fall*12;
    const angle=fall*1.51+.05*hit+roll*1.63+rise*2.87;
    // A shoulder roll lifts the belt over the tucked chin, then transfers weight to one knee.
    const sy=Math.min(160+74*fall-105*turn-40*rise+5*weight,264+145*Math.cos(angle));
    const tx=221+141*leap+30*fall-26*push-50*recoil+35*hit;
    const ty=175-47*arc-19*fall+9*bite+26*hit-11*guard-12*push+19*recoil+6*weight;
    ctx.save();
    const zoom=1+(reduced?.035:.14)*fall*(1-roll);
    // Ease downward with the vest, then settle on impact while controls stay fixed.
    ctx.translate(0,(reduced?0:1)*(12*leap-14*fall+4*weight)*(1-roll));
    ctx.translate(400,170);ctx.scale(zoom,zoom);ctx.translate(-400,-170);
    if(!field){
    // Warm backlight through the tree line, with a darker contact plane under the actors.
    const sky=ctx.createLinearGradient(0,0,0,330);
    for(const [stop,color] of [[0,'#294642'],[.28,'#b3bd7a'],[.53,'#556132'],[.6,'#504329'],[.79,'#987047'],[1,'#342f1e']]){
      sky.addColorStop(stop,color);
    }
    ctx.fillStyle=sky;ctx.fillRect(0,0,800,330);
    ctx.save();
    ctx.globalAlpha=.55;
    for(const [x,y,size] of [[20,88,3],[120,65,2.6],[245,34,2],[350,52,2.2],[590,40,2.4],[725,78,3],[799,49,3]]){
      art.drawMapTree?.(ctx,x,y,size,{heavy:false});
    }
    ctx.restore();
    ctx.save();ctx.beginPath();ctx.rect(0,165,800,165);ctx.clip();
    art.drawGroundTexture?.(ctx,{x:0,y:0,w:800,h:330},{family:"forest",heavy:false});
    ctx.restore();
    art.drawMountainRock?.(ctx,35,195,.84,{heavy:false});
    art.drawMountainRock?.(ctx,779,194,.74,{heavy:false});
    }
    landingGround(ctx,ground,elapsed,result===true?outro:-1,field);
    const at=Date.now();
    const shadow=(x,y,width,opacity)=>{
      ctx.save();ctx.globalAlpha=opacity;ctx.fillStyle='#0a1213';
      ctx.beginPath();ctx.ellipse(x,y,width,11,0,0,Math.PI*2);ctx.fill();ctx.restore();
    };
    shadow(sx,275,62+fall*70-55*rise,.55);
    shadow(tx,276,136-50*arc,.49-.34*arc);
    const mix=(a,b,u)=>a+(b-a)*u;
    const scale=3.5;
    // Solve boot height from the trail instead of lifting both heels at impact.
    if(helper&&result===true){
      const dash=ease(outro/270);
      const hx=85+172*dash;
      shadow(hx,275,60,.48);
      art.drawSoldier(ctx,{...helper,x:hx,y:175,face:0},{scale:3.4,now:at,facing:1,
        noGround:true,showMarker:false,walking:dash<1,phase:outro/43,blend:1-dash,
        lowerWeapon:true});
    }
    if(elapsed>=105&&elapsed<555){
      const skid=ease((elapsed-105)/380);
      ctx.save();ctx.translate(490+skid*15,260);ctx.scale(2.5,2.5);
      art.drawImpactTrail?.(ctx,0,0,ground,(elapsed-105)/450,{length:9+17*skid,force:.55});
      ctx.restore();
    }
    const legs=[0,1].map(i=>{
      const bend=(i?1:.32)*(1-tuck)+tuck;
      const kneeX=mix(-5+i*8,27-7*bend,fall);
      const kneeY=mix(18,-1-13*bend,fall)-12*turn;
      const heelX=mix(-9+i*17,46-9*bend,fall);
      const heelY=mix((260-sy)/scale,8,fall)-19*turn;
      return {
        joint:[mix(kneeX,i?14:-6,roll),mix(kneeY,i?-7:24,roll)],
        heel:[mix(heelX,i?18:-20,roll),mix(heelY,9+(i?13:5)*rise,roll)-12*turn]
      };
    });
    ctx.save();
    ctx.translate(sx,sy);ctx.rotate(angle);
    // The vest turns with the shoulders while the boots stay on the trail.
    ctx.scale(1-.32*turn,1);
    art.drawSoldier(ctx,{...soldier,x:0,y:0,face:Math.PI},{
      scale,showMarker:false,noGround:true,lowerWeapon:true,now:at,facing:-1,
      pinPose:{angle,legs,boot:[fall*1.18*(1-roll),fall*.55*(1-roll)],
        chin:.38*fall*(1-roll),guard:guard*(1-roll),push:push*(1-roll),reach:brace*(1-roll)}
    });
    ctx.restore();
    const strike=elapsed<490?'pounce':'bite';
    const contact=strike==='pounce'?at+50-elapsed:at-(hit?205:elapsed%420);
    const feet=[-18,14,-26,21].map((base,i)=>{
      const front=base>0;
      // Rear paws compress beneath the hips, then extend through takeoff.
      const drive=ease(elapsed/120)*(1-ease((elapsed-120)/245));
      const reach=front?20*arc:10*drive-18*arc;
      const plant=front?ease((elapsed-277)/310)*(1-recoil):0;
      // Follow the vest on impact. The rear feet stay planted as the head dips.
      const plantedToe=374+base*3.54;
      const back=mix(tx+base*3.54,plantedToe,fall*(1-recoil));
      const pawX=front?mix(tx+base*3.54,sx-(i===3?34:77),plant):back;
      const pawY=mix(268,sy-(i===3?24:32),plant);
      return {x:(pawX-tx)/3.54+reach,y:mix((pawY-ty)/3.54,15,arc)};
    });
    art.drawTiger(ctx,{...tiger,x:tx,y:ty,hp:100,heading:0,attackWarnings:[],holdUntil:0,staggerUntil:0,alive:true},
      {scale:3.54,now:at,noGround:true,showState:false,roaring:true,facing:1,heading:0,
        pinPose:{lean:fall*(1-recoil)*(4+3*bite-2*guard-4*push+8*hit),neck:fall*(.86+.19*bite-.18*guard-.35*push+.21*hit)*(1-recoil),legs:feet},
        attack:strike==='pounce'||recoil>.6?null:{kind:strike,startedAt:contact-600,resolveAt:contact}});
    if(ground==="water"){
      // Foam in front of the boots, safely below the guard and jaw.
      ctx.save();ctx.globalAlpha=.56;
      for(let i=0;i<6;i++){
        const x=190+i*75,y=274+Math.sin(elapsed/175+i)*3;
        ctx.strokeStyle=i%2?"#cdf6f1":"#60bbcf";ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+20,y-4,x+68,y);ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPartner(ctx,tiger,player,now,scale=1,helper){
    const pin=player.tigerPin;
    const outcome=player.pinResult;
    const age=now-(pin?.at??outcome?.at??now);
    const step=pin?.step||0;
    const eventAt=pin?.stepAt??pin?.readyAt??now;
    ctx.save();
    ctx.translate(player.x,player.y+25*scale);
    ctx.scale(scale/3.5,scale/3.5);
    ctx.translate(-488,-264);
    drawScene(ctx,tiger,player,{now,elapsed:pin?Math.max(0,age):1100+age,
      blockedAt:step>0?eventAt-(step>1?200:0):undefined,pushedAt:step>1?eventAt:undefined,
      field:true,helper:!pin&&outcome?.kind==='assisted'?helper:null,
      result:pin?undefined:outcome?.kind!=='bite',ending:pin?undefined:outcome?.at});
    ctx.restore();
  }

  function show(owner,tiger,soldier,done,ready,submit,progress){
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
      progress?.(step);
      highlight();
    }
    function key(e){
      e.stopImmediatePropagation();
      if(!e.repeat&&['1','2','3'].includes(e.key)){e.preventDefault();press(Number(e.key)-1);}
    }
    window.addEventListener('keydown',key,true);
    buttons.forEach((b,i)=>{b.type='button';b.onclick=()=>press(i);});
    function assisted(helper){
      if(active?.owner!=="squad"||active.box!==box||active.helper)return;
      active.helper=helper;
      result=true;active.result=true;ending=performance.now();
      clearTimeout(timeout);
      if(title)title.firstChild.nodeValue='TEAMMATE SAVED YOU! ';
      timer.textContent='';highlight();
      timeout=setTimeout(()=>finish(true),950);
    }
    active={box,owner,finish,assisted};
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
      drawScene(ctx,tiger,soldier,{now,elapsed,blockedAt,pushedAt,result,ending,helper:active.helper});
      raf=requestAnimationFrame(frame);
    }
    raf=requestAnimationFrame(frame);
    return true;
  }
  return {show,drawPartner,assisted:helper=>active?.assisted(helper),get owner(){return active?.owner},get resolving(){return active?.result!==undefined},cancel(owner){if(owner===active?.owner)active?.finish(active.result??null);}};
})();
