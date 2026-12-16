import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3,Object3D} from 'three';
import {menuCamera} from '../src/menuCamera.js';
import {menuBlend,blendSeconds,layerLimit} from '../src/menuBlend.js';
import {previewImages} from '../src/circuitPreview.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
test('Home, Garage and previews follow the same moving lens through a full orbit',()=>{
  const home=new PerspectiveCamera(),preview=new PerspectiveCamera(),look=new Vector3();
  const car=new Object3D();
  car.position.set(32,3,-500);
  car.rotation.set(.04,.83,.075);
  const q=car.quaternion.clone().invert();
  for(const aspect of [4/3,16/9,21/9,32/9]){
    home.aspect=preview.aspect=aspect;
    let last,velocity;
    for(let i=0;i<2400;i++){
      const t=i/60,a=.19*t;
      menuCamera(home,look,t,car);
      menuCamera(preview,look,t);
      const onGrid=home.position.clone().sub(car.position).applyQuaternion(q);
      const local=preview.position.clone();
      local.y-=.01;
      near(local.distanceTo(onGrid),0);
      near(Math.abs(preview.quaternion.dot(home.quaternion.clone().premultiply(q))),1);
      near(preview.fov,Math.max(37,2*Math.atan(.60/aspect)*180/Math.PI));
      near(preview.fov,home.fov);
      // Alternate between the grid and lightweight preview every frame.
      const p=i%2?onGrid:local;
      near(p.x,5.03+.53*Math.sin(a));
      near(p.y,1.17+.29*Math.sin(.8*a));
      near(p.z,-6.27+.30*Math.cos(a));
      if(last){
        const v=p.clone().sub(last).multiplyScalar(60);
        assert.ok(v.length()>.056&&v.length()<.112);
        if(velocity)assert.ok(velocity.distanceTo(v)<.0004);
        velocity=v;
      }
      last=p;
    }
  }
});

const item=id=>({id,slot:{texture:{disposed:0,dispose(){this.disposed++}}}});
test('An interrupted dissolve retargets from the precise visible mixture',()=>{
  const {advance,clear}=menuBlend();
  const [a,b,c]=['azur','orbit','fjord'].map(item);
  advance(a,0);
  const layers=advance(b,blendSeconds*.5);
  near(layers[0].weight,.5);
  near(layers[1].weight,.5);
  advance(c,0);
  near(layers[0].weight,0);
  near(layers[1].weight,.5);
  near(layers[2].weight,.5);
  advance(c,blendSeconds*.5);
  advance(a,0);
  near(layers[0].weight,.25);
  near(layers[1].weight,.5);
  near(layers[2].weight,.25);
  advance(a,blendSeconds);
  assert.equal(layers.length,1);
  near(layers[0].weight,1);
  clear();
  assert.equal(layers.length,0);
});

test('Old skies stay alive until the last frame sampling them',async()=>{
  const textures=[];
  const images=previewImages(async key=>{
    const texture=item(key).slot.texture;
    textures.push(texture);
    return texture;
  });
  const {advance,clear}=menuBlend();
  for(let i=0;i<300;i++){
    const id='azur',lighting=['golden','wet','dry'][i%3];
    const slot=images.request(id,lighting);
    await Promise.resolve();
    const layers=advance({id,lighting,slot},1/120);
    assert.ok(layers.length<=layerLimit);
    near(layers.reduce((a,l)=>a+l.weight,0),1);
    for(const layer of layers)assert.equal(layer.slot.texture.disposed,0);
    assert.equal(textures.filter(texture=>!texture.disposed).length,layers.length);
  }
  clear();
  images.clear();
  assert.ok(textures.every(texture=>texture.disposed===1));
});
