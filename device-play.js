(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerDevicePlay=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number(n)||0));
 // Identical world pixels per screen width in Solo and Squad. Canvas dimensions
 // follow the displayed aspect ratio; rotating never changes world coordinates.
 function cameraSize(width,height,orientation){const w=Math.max(1,Number(width)||960),h=Math.max(1,Number(height)||540),portrait=typeof orientation==='boolean'?orientation:h>w;const worldWidth=portrait?720:w<=960?860:960;return {width:worldWidth,height:Math.round(worldWidth*h/w)};}
 function axis(v){v=clamp(v,-1,1);return Math.abs(v)<.18?0:Math.sign(v)*(Math.abs(v)-.18)/.82;}
 function readPad(pad,previous={}){const buttons=Array.from({length:16},(_,i)=>!!pad&&(!!pad.buttons?.[i]?.pressed||Number(pad.buttons?.[i]?.value)>.5));let x=axis(pad?.axes?.[0]),y=axis(pad?.axes?.[1]);x+=(buttons[15]?1:0)-(buttons[14]?1:0);y+=(buttons[13]?1:0)-(buttons[12]?1:0);const length=Math.max(1,Math.hypot(x,y));return {connected:!!pad,x:x/length,y:y/length,aimX:axis(pad?.axes?.[2]),aimY:axis(pad?.axes?.[3]),buttons,pressed:buttons.map((b,i)=>b&&!previous.buttons?.[i])};}
 function updateViewport(){if(typeof document==='undefined')return;const vv=globalThis.visualViewport,tg=globalThis.Telegram?.WebApp;const h=Math.min(globalThis.innerHeight||844,vv?.height||Infinity,tg?.viewportStableHeight||Infinity);document.documentElement.style.setProperty('--play-vh',`${h}px`);}
 if(typeof window!=='undefined'){window.addEventListener('resize',updateViewport);window.visualViewport?.addEventListener('resize',updateViewport);window.Telegram?.WebApp?.onEvent?.('viewportChanged',updateViewport);updateViewport();}
 return Object.freeze({cameraSize,readPad,axis,updateViewport});
});
