(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TigerVehicleArt=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const TAU=Math.PI*2;
  const ALIASES=Object.freeze({convoy:'truck',ground:'truck',timed_escape:'truck',street:'suv',safe_hold:'suv'});
  function kindOf(entity){return ALIASES[entity.type]||entity.type||'truck';}
  function box(c,x,y,w,h,color,r=2){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
  function path(c,points,color,stroke='#172d35',width=1.5){c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.closePath();c.fillStyle=color;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}
  function line(c,points,color,width=1){c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.stroke();}
  function oval(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fill();}
  function metal(c,x,y,w,h,base,light='#b4c8c4'){const g=c.createLinearGradient(x,y,x+w*.3,y+h);g.addColorStop(0,light);g.addColorStop(.22,base);g.addColorStop(.7,base);g.addColorStop(1,'#243940');box(c,x,y,w,h,g,4);}
  function glass(c,x,y,w,h){const g=c.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,'#c2ece8');g.addColorStop(.3,'#598b9b');g.addColorStop(1,'#183d55');box(c,x,y,w,h,g,3);line(c,[[x+2,y+h-3],[x+w*.65,y+2]],'rgba(226,249,242,.65)',1.2);}
  function crew(c,x,y,w,h){
    const paint=globalThis.TigerStrikeBattlefieldRenderer?.drawSoldier;if(!paint)return;
    c.save();c.beginPath();c.rect(x+1,y+1,w-2,h-2);c.clip();
    paint(c,{x:x+w*.45,y:y+h*1.38,face:0},{scale:.34,showMarker:false,noGround:true});
    c.restore();line(c,[[x+2,y+h-3],[x+w*.65,y+2]],'rgba(226,249,242,.35)',.8);
  }
  function rivets(c,x,y,count,step=10){for(let i=0;i<count;i++){oval(c,x+i*step,y,1,1,'#a9bab4');oval(c,x+i*step,y+.5,.45,.45,'#263f45');}}
  function tire(c,x,y,phase=0,r=9){oval(c,x+1,y+2,r+1,r,'#15232b');oval(c,x,y,r,r,'#0e1b21');oval(c,x,y,r*.66,r*.66,'#485b64');oval(c,x,y,r*.42,r*.42,'#91a5a8');oval(c,x,y,2,2,'#2c424b');for(let i=0;i<6;i++){const a=i*TAU/6+phase;line(c,[[x+Math.cos(a)*r*.47,y+Math.sin(a)*r*.47],[x+Math.cos(a)*r*.64,y+Math.sin(a)*r*.64]],'#c3ceca',.8);}for(let i=0;i<10;i++){const a=i*TAU/10;line(c,[[x+Math.cos(a)*r*.88,y+Math.sin(a)*r*.88],[x+Math.cos(a)*r,y+Math.sin(a)*r]],'#33464d',1);}}
  function livery(c,kind,premium){const teal=premium?'#27bcb4':'#d9e9d8',gold=premium?'#f4d18a':'#7a9988';const y=kind==='helicopter'?0:-5,w=kind==='truck'?94:44;box(c,-w/2,y,w,5,teal,1);line(c,[[-w/2,y+6],[w/2,y+6]],gold,1.5);box(c,-4,y-5,8,8,'#e7e8d1',1);line(c,[[-2,y-1],[0,y+1],[3,y-3]],'#346d66',1.4);}

  // Shared vehicle-local anchors for the door, step and lineup.
  const ACCESS=Object.freeze({
    helicopter:Object.freeze({x:-25,y:-17,w:37,h:31,floor:13,stepX:-9,stepY:24,queueX:-55,queueY:58,landingX:-25,landingY:43}),
    truck:Object.freeze({x:-67,y:-20,w:30,h:36,floor:15,stepX:-88,stepY:29,queueX:-124,queueY:37})
  });
  function boardingLayout(type){return ACCESS[kindOf({type})];}
  function truckRamp(open){
    const {x,floor}=ACCESS.truck;
    const fraction=Math.max(0,Math.min(1,Number(open)||0));
    return {hingeX:x,hingeY:floor,tipX:x-29*fraction,tipY:floor+19*fraction};
  }
  function paintAccess(c,kind,boarding,base,premium){
    const a=ACCESS[kind],p=Math.max(0,Math.min(1,Number(boarding.open)||0));
    const {x,y,w,h,floor}=a;
    const interior=c.createLinearGradient(x,y,x+w,y+h);
    interior.addColorStop(0,'#182e35');interior.addColorStop(1,'#071b23');
    box(c,x-1,y-1,w+2,h+2,'#839c94',3);
    box(c,x,y,w,h,interior,2);
    line(c,[[x+2,y+h-3],[x+w-2,y+h-3]],'#c4ba9a',1.4);
    if(kind==='truck'&&p>.04){
      box(c,x+4,floor-13,w-7,7,'#435958',2);
      box(c,x+4,floor-6,w-7,3,'#6b8074',1);
      line(c,[[x+5,floor-2],[x+5,floor+1]],'#88948a',1.2);
      line(c,[[x+w-5,floor-2],[x+w-5,floor+1]],'#88948a',1.2);
    }
    if(kind==='helicopter'&&p>.04){
      box(c,x+3,floor-12,w-6,6,'#435f61',2);
      box(c,x+3,floor-6,w-6,3,'#718c85',1);
      box(c,x+w-9,y+4,6,7,'#d3e2d4',1);
      line(c,[[x+w-6,y+5],[x+w-6,y+10]],'#a95e58',1);
      line(c,[[x+w-8,y+7.5],[x+w-4,y+7.5]],'#a95e58',1);
    }
    if(boarding.paintCabin){
      c.save();c.beginPath();c.rect(x+1,y+1,w-2,h-2);c.clip();boarding.paintCabin(c,a);c.restore();
    }
    if(kind==='helicopter'){
      const slide=x-(w-4)*p;
      metal(c,slide,y,w,h,base,'#a7b9ae');
      glass(c,slide+5,y+4,20,10);box(c,slide+w-8,y+17,5,2,'#dbe5d3',.6);
      line(c,[[slide+3,y+19],[slide+w-3,y+19]],premium?'#43c7b9':'#d0ddd1',2);
      if(p>.04){
        const {stepX,stepY}=a;
        line(c,[[stepX-12,stepY-5],[stepX-10,stepY],[stepX+11,stepY],[stepX+13,stepY-5]],'#314854',3);
        line(c,[[stepX-9,stepY],[stepX+10,stepY]],'#c6d3ce',1.2);
        line(c,[[x+w+1,y+7],[x+w+1,y+24]],'#c8d4ca',1.9);
      }
    }else{
      const doorH=h*(1-p);
      if(doorH>.2){
        metal(c,x,y,w,doorH,base,'#a8bba9');
        for(let yy=y+4;yy<y+doorH;yy+=4)line(c,[[x+2,yy],[x+w-2,yy]],'#758c7b',.8);
        box(c,x+w*.5-4,y+doorH-2,8,1.5,'#dccda6',.5);
      }
      if(p>.04){
        const {tipX,tipY}=truckRamp(p);
        path(c,[[x,a.floor],[x+10,a.floor],[tipX+8,tipY],[tipX,tipY]],'#718480','#32484e',1.5);
        for(let i=1;i<5;i++){
          const t=i/5,sx=x+(tipX-x)*t,sy=a.floor+(tipY-a.floor)*t;
          line(c,[[sx,sy],[sx+9,sy]],i%2?'#b3b4a2':'#405c60',1);
        }
        line(c,[[tipX,tipY],[x,a.floor]],'#c6a965',1.2);
      }
    }
  }

  function drawRescueCraft(c,{now,speed,quiet,premium,color,wake,detail}){
    const stripe=color||(premium?'#269995':'#d56835');
    const rail='#bfcfc9';
    if(wake){
      // The fairing meets the water at y=14. Only a running motor leaves a trail.
      c.save();c.lineCap='round';
      c.strokeStyle='rgba(184,228,224,.32)';c.lineWidth=1.4;
      c.beginPath();c.moveTo(-65,15);c.quadraticCurveTo(-17,21,35,17);c.quadraticCurveTo(55,17,69,6);c.stroke();
      if(speed>0){
        const count=detail?4:2;
        for(let i=0;i<count;i++){
          const drift=quiet?(i+.5)/count:((now/700+i/count)%1+1)%1;
          const back=-65-(25+55*speed)*drift;
          c.strokeStyle=`rgba(211,240,233,${.54*Math.sin(drift*Math.PI)*speed})`;
          c.lineWidth=1.2;
          const spread=drift*(9+16*speed);
          c.beginPath();c.moveTo(back,9-spread*.55);c.quadraticCurveTo(back-9,6-spread*.8,back-23,3-spread);
          c.moveTo(back,16+spread*.55);c.quadraticCurveTo(back-9,18+spread*.8,back-23,20+spread);c.stroke();
        }
        c.strokeStyle=`rgba(219,244,236,${.54*speed})`;c.lineWidth=1.55;
        c.beginPath();c.moveTo(67,6);c.quadraticCurveTo(64,16,48,23);c.stroke();
      }
      c.restore();
    }

    // Twin outboards and the exposed stern platform.
    for(const [x,y] of [[-68,-14],[-74,-8]]){
      box(c,x+4,y+5,7,19,'#24353c',2);
      metal(c,x,y,13,12,'#445a62','#92a9ab');
      line(c,[[x+2,y+8],[x+9,y+8]],stripe,1.3);
    }
    path(c,[[-61,-10],[-54,-20],[-16,-19],[-13,-3],[-56,3]],'#304b4f','#526e70',1);
    for(const x of [-53,-46,-39,-32,-25])line(c,[[x,-14],[x-2,-6]],'#73888a',.75);
    box(c,-51,-20,19,6,'#536d6e',2);
    box(c,-52,-23,20,5,'#889993',2);

    // Wheelhouse has a raked front and a separate glass face.
    const cabin=c.createLinearGradient(-26,-40,39,0);
    cabin.addColorStop(0,'#e1e7dd');cabin.addColorStop(.45,'#aebfbb');cabin.addColorStop(1,'#657e82');
    path(c,[[-25,-10],[-22,-37],[14,-39],[34,-29],[40,-10]],cabin,'#243940',1.3);
    const glazing=c.createLinearGradient(0,-36,5,-16);
    glazing.addColorStop(0,'#95c4cb');glazing.addColorStop(.26,'#487d90');glazing.addColorStop(1,'#193944');
    path(c,[[-19,-33],[12,-34],[20,-20],[-19,-20]],glazing,'#263e46',1.65);
    path(c,[[16,-34],[30,-27],[35,-17],[23,-20]],glazing,'#263e46',1.65);
    line(c,[[-4,-33],[-4,-20]],'#8ca4a4',1.25);
    line(c,[[-16,-22],[-9,-31],[3,-33]],'rgba(219,248,240,.62)',1.25);
    line(c,[[25,-21],[29,-25]],'rgba(219,248,240,.58)',1.1);
    line(c,[[-20,-30],[-21,-10],[-5,-10]],'#5a767a',1);
    box(c,-12,-16,5,1.5,'#e3e5d8',.7);
    path(c,[[-26,-35],[-26,-40],[10,-43],[23,-37],[15,-34]],'#d8dfd5','#426168',1.1);
    line(c,[[-12,-42],[-12,-49],[1,-49]],'#a4bab8',1.4);
    line(c,[[7,-41],[9,-52]],'#5f7c81',1.1);
    box(c,-5,-45,10,3,'#e0a851',1);

    // The near hull sweeps upward to the bow. The dark chine sits at the waterline.
    const hull=c.createLinearGradient(0,-13,0,19);
    hull.addColorStop(0,'#d1dbd4');hull.addColorStop(.24,'#9db5b6');
    hull.addColorStop(.62,'#527583');hull.addColorStop(1,'#223f4c');
    c.beginPath();c.moveTo(-61,-10);c.bezierCurveTo(-31,-10,38,-9,68,-14);
    c.bezierCurveTo(63,-2,53,9,39,13);c.bezierCurveTo(14,19,-33,18,-57,14);c.closePath();
    c.fillStyle=hull;c.fill();c.strokeStyle='#203b43';c.lineWidth=1.35;c.stroke();
    c.save();c.clip();
    c.beginPath();c.moveTo(-62,-6);c.bezierCurveTo(-23,-4,39,-3,69,-10);
    c.bezierCurveTo(61,1,38,7,12,8);c.lineTo(-59,7);c.closePath();c.fillStyle=stripe;c.fill();
    line(c,[[-61,10],[-34,11],[21,11],[44,8],[57,3]],premium?'#efc881':'#dce5d7',1.15);
    if(detail){
      c.fillStyle='#fff5db';c.font='bold 7px system-ui';c.textAlign='left';
      c.fillText('RIVER RESCUE',-19,4);
      rivets(c,-47,11,6,11);
    }
    c.restore();

    line(c,[[-60,-10],[-37,-9],[33,-9],[53,-11],[67,-14]],'#e5e9dc',1.35);
    line(c,[[36,-10],[36,-17],[51,-20],[61,-18],[61,-13]],rail,1.35);
    line(c,[[47,-19],[47,-11],[56,-11],[56,-18]],'#839b9f',1);
    line(c,[[-58,-11],[-58,-19],[-36,-18],[-36,-10]],rail,1.2);
    for(const x of [-39,24])box(c,x,4,3,9,'#253e49',1.4);
    oval(c,-34,-12,5.3,5.3,'#f79452');oval(c,-34,-12,2.65,2.65,'#465f64');
    line(c,[[-38,-12],[-36,-12]],'#f8ecdb',1.2);
    line(c,[[-32,-12],[-30,-12]],'#f8ecdb',1.2);
    box(c,59,-12,3,2,'#d4ebca',.75);
  }
  // A yawed deck and wheel contact plane share one projection. Screen-up
  // lift stays vertical so cab windows and cargo never roll sideways.
  function drawGroundTruck(c,entity,options){
    const m=options.groundMotion,scale=Math.max(.1,Math.min(4,Number(options.scale)||1));
    const heading=Number(entity.angle)||0,dx=Math.cos(heading),dy=Math.sin(heading);
    const x=Number(entity.x)||0,y=Number(entity.y)||0;
    const green=options.livery==='extraction'?'#277c77':'#4b6e57';
    const lift=Number(m.lift)||0,pitch=Number(m.pitch)||0,lean=Number(m.lean)||0;
    const raised=(u,v,h)=>h+lift+u*pitch+v*lean;
    const at=(u,v,h=0)=>[dx*u-dy*v,dy*u+dx*v-h];
    const groundAt=(u,v)=>at(u,v,raised(u,v,0));
    const face=(points,paint,stroke,width)=>path(c,points.map(([u,v,h])=>at(u,v,raised(u,v,h))),paint,stroke,width);
    const seam=(points,paint,width)=>line(c,points.map(([u,v,h])=>at(u,v,raised(u,v,h))),paint,width);
    const top=(left,right,half,h,color,edge)=>face([[left,-half,h],[right,-half,h],[right,half,h],[left,half,h]],color,edge);
    const side=dx<0?-1:1;
    c.save();c.translate(x,y);c.scale(scale,scale);
    for(const u of [-47,47])for(const v of [-23,23]){
      const [wx,wy]=at(u,v,2);
      c.save();c.translate(wx,wy);c.rotate(heading+(u>0?m.steer||0:0));
      box(c,-11,-5.5,22,11,'#15252a',3);
      box(c,-9,-4.5,18,9,'#34464a',2);
      // The tread scrolls by wheel travel. It stays frozen during a halt.
      c.save();c.beginPath();c.rect(-9,-4,18,8);c.clip();
      const phase=(Number(m.wheelTravel)||0)%4;
      for(let i=-3;i<=2;i++){
        const a=i*4+phase;
        line(c,[[a-1,-4],[a+1,0],[a-1,4]],'#a0a9a1',1);
      }
      c.restore();c.restore();
      const [sx,sy]=groundAt(u,v);
      line(c,[[wx,wy],[sx,sy-7]],'#758886',2);
    }
    top(-68,68,18,6,'#1b3037','#172d35');
    // Open deck with visible cage anchors and raised, riveted sides.
    face([[-66,side*21,10],[16,side*21,10],[16,side*21,1],[-66,side*21,1]],'#314940');
    top(-66,17,21,12,'#586b5d','#223b36');
    for(let i=0;i<8;i++)seam([[-61+i*10,-19,12.4],[-61+i*10,19,12.4]],'rgba(161,183,156,.40)',1);
    for(const edge of [-1,1]){
      seam([[-66,edge*21,15],[16,edge*21,15]],'#a7b394',2.2);
      for(const u of [-65,-45,-25,-5,15])seam([[u,edge*21,10],[u,edge*21,15]],'#728975',1.8);
    }
    // Cab surfaces keep their height and shading as the truck turns.
    const cabPaint=c.createLinearGradient(0,-42,0,31);
    cabPaint.addColorStop(0,'#8f9e82');cabPaint.addColorStop(.5,green);cabPaint.addColorStop(1,'#273f3b');
    face([[17,side*20,24],[55,side*20,24],[68,side*20,12],[68,side*20,2],[17,side*20,2]],cabPaint);
    for(const edge of [-1,1]){
      const v=edge*20.3;
      face([[24,v,22],[51,v,22],[56,v,16],[24,v,16]],'#567579','#a1b4a7',.8);
      seam([[24,v,15],[24,v,5],[48,v,5],[48,v,15]],'#304841',1);
      seam([[28,v,13],[33,v,13]],'#b3c1a9',1.6);
      seam([[28,edge*23,4],[46,edge*23,4]],'#182d34',3);
    }
    face([[55,-20,25],[55,20,25],[67,20,12],[67,-20,12]],'#253c45','#8ba9a4',1);
    face([[56,-17,24],[56,17,24],[65,17,14],[65,-17,14]],'#7ba8aa','#425e65',1.2);
    seam([[57,0,24],[65,0,14]],'#c6d5c8',1.1);
    seam([[57,-14,22],[63,-3,16]],'rgba(226,245,225,.68)',1.5);
    top(17,55,21,26,green,'#a0ad91');
    seam([[20,-17,26.4],[50,-17,26.4]],'#a9bf9c',1.8);
    seam([[22,17,26.4],[49,17,26.4]],'#344d40',1.3);
    top(65,70,18,12,'#73847a','#364c4a');
    face([[69,-18,8],[69,18,8],[69,18,2],[69,-18,2]],'#273a41','#728781',1);
    for(const v of [-8,-4,0,4,8])seam([[69,v,7],[69,v,3]],'#9dadab',1);
    for(const v of [-15,15]){
      seam([[68,v,8],[70,v,8]],'#f5e2ad',3.6);
      seam([[-66,v,6],[-69,v,6]],m.brake>.20?'#fc8e6b':'#995039',3.8);
    }
    const [badgeX,badgeY]=at(35,0,raised(35,0,27));
    oval(c,badgeX,badgeY,6.2,5.4,'#d3ecdb');
    line(c,[[badgeX-3,badgeY],[badgeX-1,badgeY+2],[badgeX+3,badgeY-2]],'#377365',1.4);
    c.restore();
    const cargo=[-43,-9].map(u=>{
      const [cx,cy]=at(u,0,raised(u,0,13));
      return {x:x+cx*scale,y:y+cy*scale};
    });
    return {kind:'truck',x,y,cargo};
  }

  function draw(c,entity={},options={}){
    if(!c)return;const kind=kindOf(entity);
    if(kind==='truck'&&options.groundMotion)return drawGroundTruck(c,entity,options);
    const now=Number(options.now??Date.now()),phase=options.moving?now/110:0,scale=Math.max(.1,Math.min(4,Number(options.scale)||1)),heading=Number(entity.angle)||0,premium=options.livery==='extraction',base=options.color||(premium?'#296d72':'#466553');
    const quiet=options.reducedMotion??globalThis.TigerCombatFeel?.settings()?.reducedFlashes??false;
    c.save();c.translate(Number(entity.x)||0,Number(entity.y)||0);c.scale(scale,scale);
    c.scale(Math.cos(heading)<0?-1:1,1);
    if(kind==='helicopter'){
      const compression=6.5*Math.max(0,Math.min(1,Number(options.landingGear)||0));
      const skid=31-compression;
      line(c,[[-32,16],[-39,skid-1],[35,skid-1],[28,16]],'#172c35',4);
      line(c,[[-39,skid],[41,skid]],'#a1b5b4',2);
      if(options.landingGear!==undefined){
        for(const sx of [-31,28]){
          line(c,[[sx,15],[sx+5,skid-3]],'#42565b',3.6);
          line(c,[[sx+1,19],[sx+4,skid-3]],'#bacac1',1.5);
        }
        line(c,[[-46,skid-5],[-39,skid],[41,skid],[45,skid-4]],'#889f9c',1.8);
      }
      path(c,[[-26,-9],[-76,-18],[-85,-38],[-68,-28],[-65,-16],[-25,-1]],base);
      const fuselage=c.createLinearGradient(-20,-27,20,25);fuselage.addColorStop(0,'#b1c4b5');fuselage.addColorStop(.3,base);fuselage.addColorStop(.7,base);fuselage.addColorStop(1,'#203c43');
      c.beginPath();c.moveTo(-33,11);c.bezierCurveTo(-47,-1,-33,-24,-13,-25);c.lineTo(22,-24);c.bezierCurveTo(45,-24,62,-8,51,9);c.bezierCurveTo(43,25,-9,27,-33,11);c.closePath();c.fillStyle=fuselage;c.fill();c.strokeStyle='#263f45';c.lineWidth=1.5;c.stroke();
      line(c,[[-27,17],[-9,20],[29,20],[43,13]],'#7b9a91',1);
      glass(c,22,-20,24,22);crew(c,22,-20,24,22);glass(c,-23,-16,17,18);glass(c,-2,-16,17,18);
      box(c,-24,3,38,13,'#263e41',3);line(c,[[-22,4],[-22,15],[12,15],[12,4]],'#839b93',1);
      box(c,-7,-34,30,12,'#354b4b',4);for(let i=0;i<6;i++)line(c,[[i*3-3,-31],[i*3-2,-25]],'#14272d',1.5);
      box(c,-2,-39,5,13,'#a4b7b5',1);rivets(c,-27,18,7,10);rivets(c,-29,-19,7,9);
      line(c,[[-5,-23],[-5,-2]],'#a4b8b1',1);box(c,-10,-1,8,2,'#d4dcd1',1);
      line(c,[[-28,5],[-32,-3],[-26,-10]],'#344944',1);box(c,15,7,7,11,'#1c353d',2);line(c,[[18,8],[18,26],[23,31]],'#bdc7b6',1.1);rivets(c,20,19,3,7);
      livery(c,kind,premium);
      if(options.boarding)paintAccess(c,'helicopter',options.boarding,base,premium);
      const rotor=quiet?.7:now/95;line(c,[[-82,-21],[-82,-44]],'#b6c7c2',2);line(c,[[-92,-33],[-72,-33]],'#c4d0c8',2);
      if(!quiet){c.save();c.globalAlpha=.09;oval(c,0,-40,84,11,'#e2eee6');c.restore();}
      const rx=Math.cos(rotor)*85,ry=Math.sin(rotor)*9;line(c,[[-rx,-40-ry],[rx,-40+ry]],'#d1ded6',3.5);line(c,[[-rx*.55,-40+ry*.55],[rx*.55,-40-ry*.55]],'#66858a',2);oval(c,0,-40,5,3,'#324e54');
      box(c,45,5,6,3,'#e9e3bb',1);box(c,-34,-15,3,3,'#e7a284',1);
    }else if(kind==='boat'){
      const speed=options.moving?Math.min(1,Math.max(0,Number(options.wakeStrength??1)||0)):0;
      drawRescueCraft(c,{now,speed,quiet,premium,color:options.color,wake:options.wake!==false,detail:scale>=.8&&!globalThis.TigerSmoothPlay?.policy().battery});
    }else if(kind==='plane'){
      path(c,[[-85,-6],[-12,-12],[53,-10],[84,0],[53,11],[-70,9]],'#b6c8c1');path(c,[[-7,-7],[-39,-53],[-16,-48],[22,-7]],'#738e8e');path(c,[[-7,7],[-39,49],[-17,45],[22,7]],'#718b8d');path(c,[[-71,-4],[-91,-30],[-72,-28],[-51,-4]],base);glass(c,47,-7,20,8);for(let i=0;i<7;i++)glass(c,-33+i*10,-7,5,4);livery(c,kind,premium);line(c,[[-35,-31],[-35,-60]],'#d2ddd1',2);line(c,[[-35,29],[-35,58]],'#d2ddd1',2);
    }else{
      const bus=kind==='bus',suv=kind==='suv',semi=kind==='transport',long=bus||semi,left=semi?-127:bus?-82:suv?-49:-68,right=semi?125:bus?82:suv?50:68;
      const axle=options.roadMotion;
      const wheels=[];
      const wheel=(x,y,r)=>{if(axle)wheels.push({x,y,r});else tire(c,x,y,phase,r);};
      if(axle){c.save();c.translate(0,-axle.lift);c.rotate(axle.pitch+axle.lean*.5);}
      line(c,[[left,20],[right,20]],'#1b3037',6);
      if(semi){
        // Open conservation carrier: live cages remain visible on the deck.
        box(c,-128,-42,183,43,'rgba(22,45,46,.12)',1);metal(c,-128,0,183,16,'#8ba396','#cbd6c4');
        line(c,[[-128,-42],[55,-42],[55,0]],'#829f96',3);line(c,[[-128,-42],[-128,0]],'#b8cbb9',3);
        for(let i=0;i<6;i++)line(c,[[-126+i*36,-41],[-126+i*36,0]],'#567c73',1.4);
        rivets(c,-120,13,17,10);box(c,-112,2,100,11,'#1f5952',1);c.fillStyle='#e4edda';c.font='bold 7px system-ui';c.textAlign='center';c.fillText('WILDLIFE RECOVERY',-63,10);
        metal(c,66,-27,62,47,base,'#a5bda4');box(c,69,-39,23,18,base,4);glass(c,98,-23,22,19);crew(c,98,-23,22,19);glass(c,73,-23,18,14);line(c,[[96,-23],[96,14]],'#9cb7ac',1);box(c,104,1,9,2,'#c0d0c0',1);box(c,72,16,24,5,'#758f91',1);
        for(const x of[-105,-83,42,63]){wheel(x-2,24,9);wheel(x+3,24,9);}wheel(115,24,10);
      }else if(bus){
        metal(c,-82,-34,164,56,options.color||'#b9973e','#e0d49c');box(c,-77,-26,151,21,'#233f4e',3);for(let i=0;i<9;i++)glass(c,-73+i*16,-24,12,17);box(c,50,-1,17,22,'#43665e',2);line(c,[[58,0],[58,19]],'#b5c6b9',1);wheel(-53,25,11);wheel(54,25,11);
      }else if(suv){
        path(c,[[-50,-7],[-33,-29],[17,-30],[36,-13],[49,-7],[51,20],[-49,20]],base);glass(c,-29,-25,23,16);glass(c,0,-25,20,16);crew(c,0,-25,20,16);box(c,-48,-2,95,17,base,4);line(c,[[-5,-27],[-5,16]],'#90aaa0',1);box(c,0,0,8,2,'#cad8cc',1);box(c,-29,-34,48,3,'#364d52',1);wheel(-30,22,11);wheel(31,22,11);
      }else{
        metal(c,-68,-25,82,45,base,'#94b39f');box(c,-64,-30,74,7,'#314e4e',2);for(let i=0;i<7;i++)line(c,[[-60+i*10,-20],[-60+i*10,16]],'#557b6a',1);
        path(c,[[17,-29],[48,-29],[66,-10],[69,20],[17,20]],base);glass(c,24,-25,20,17);glass(c,48,-22,12,14);crew(c,48,-22,12,14);box(c,48,0,8,2,'#d1d9c7',1);line(c,[[21,-5],[21,15]],'#a0baaa',1);wheel(-45,23,11);wheel(43,23,11);
      }
      line(c,[[left+8,17],[right-16,17]],'rgba(220,219,183,.4)',.7);for(const dx of [left+18,left+39,right-18]){box(c,dx,15,7,2,'#c8b58c',.5);line(c,[[dx,4],[dx+3,6]],'rgba(24,40,42,.4)',.7);}
      const grilleX=right-6;box(c,grilleX,4,6,13,'#273e45',1);for(let i=0;i<4;i++)line(c,[[grilleX+1,6+i*3],[grilleX+5,6+i*3]],'#b5c8c4',.7);box(c,right-2,-2,4,5,'#eae4bb',1);box(c,left,8,3,5,'#b77863',1);line(c,[[right-6,21],[right+3,21]],'#a4b8b5',3);line(c,[[right-25,-24],[right-19,-35],[right-11,-35]],'#405c65',1.5);livery(c,semi?'truck':kind,premium);
      if(kind==='truck'&&options.headlights){
        for(const y of [-4,6]){
          oval(c,right+1,y,4.5,3.5,'rgba(255,219,149,.64)');
          box(c,right-2,y-2,6,4,'#fff5cf',1);
        }
      }
      if(kind==='truck'&&options.boarding)paintAccess(c,'truck',options.boarding,base,premium);
      if(axle){
        c.restore();
        const rotation=axle.wheelTravel/10;
        for(const {x,y,r} of wheels){
          c.save();c.translate(x,y);
          if(x>0)c.scale(1-Math.abs(axle.steer)*.32,1);
          tire(c,0,0,rotation,r);
          c.restore();
        }
      }
    }
    if(options.damaged){line(c,[[-13,-15],[2,-1],[-8,6],[9,18]],'#543b35',2);line(c,[[12,-17],[18,-9],[12,-3]],'#d0b7a4',1);}
    c.restore();return {kind,x:Number(entity.x)||0,y:Number(entity.y)||0};
  }
  return Object.freeze({VERSION:9,kindOf,boardingLayout,truckRamp,draw});
});
