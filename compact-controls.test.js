const test=require('node:test');
const assert=require('node:assert/strict');
const compact=require('./compact-controls');
const settings=require('./touch-layout');

test('one joystick and five large buttons fit narrow portrait and short landscape viewports',()=>{
  for(const [w,h,view] of [[280,310,'portrait'],[320,470,'portrait'],[560,180,'landscape'],[640,223,'landscape']]){
    const boxes=compact.plan(w,h,settings.normalize({button:84,joystick:240,gap:36}),view);
    assert.equal(boxes.length,6);
    for(const [i,b] of boxes.entries()){
      assert(b.x>=8&&b.y>=8&&b.x+b.w<=w-8&&b.y+b.h<=h-8);
      assert(b.w>=44&&b.h>=44);
      for(const a of boxes.slice(0,i))assert(!settings.overlaps(a,b));
    }
  }
});

test('Fire and Dodge stay in place while quick Gear reveals only Heal, More, and Armor',()=>{
  const model={fire:{key:'fire'},dodge:{key:'dodge'},context:{key:'rescue'},menu:{key:'menu'},heal:{key:'heal'},armor:{key:'armor'}};
  assert.deepEqual(compact.controls(model,false).map(a=>a.key),['fire','dodge','rescue','gear','menu']);
  assert.deepEqual(compact.controls(model,true).map(a=>a.key),['fire','dodge','heal','more','armor']);
  assert.strictEqual(compact.controls(model,true)[0],model.fire);
  assert.strictEqual(compact.controls(model,true)[1],model.dodge);
});

test('saved compact layouts are shared by game mode, preserve orientation and reject overlaps',()=>{
  const source={compactPositions:{portrait:{fire:{x:.82,y:.35}},landscape:{fire:{x:.55,y:.45}}}};
  const s=settings.normalize(source);
  assert.equal(s.compactOpacity,40);
  const fire=(boxes)=>boxes.find(box=>box.id==='fire');
  const portrait=fire(compact.plan(320,500,s,'portrait'));
  const landscape=fire(compact.plan(540,230,s,'landscape'));
  assert(Math.abs(portrait.y+portrait.h/2-175)<1);
  assert(Math.abs(landscape.y+landscape.h/2-103.5)<1);
  const unsafe={compactPositions:{portrait:{fire:{x:.2,y:.93}}}};
  assert.deepEqual(fire(compact.plan(320,500,unsafe)),fire(compact.plan(320,500)));
});

test('the compact Squad button reuses the real action only while its command still matches',()=>{
  let clicks=0;
  const b={dataset:{squadAction:'rescue'},click(){clicks++;}};
  global.document={getElementById:()=>b};
  try{
    const rescue=compact.buttonAction('squadRescueButton','Rescue','');
    rescue.run();assert.equal(clicks,1);
    b.dataset.squadAction='deliver';
    rescue.run();assert.equal(clicks,1);
    const deliver=compact.buttonAction('squadRescueButton','Take to House','');
    assert.notEqual(deliver.key,rescue.key);
    deliver.run();assert.equal(clicks,2);
    b.disabled=true;deliver.run();assert.equal(clicks,2);
  }finally{delete global.document;}
});
