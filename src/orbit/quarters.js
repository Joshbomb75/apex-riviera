// The docking port is built around two cross-station transfer tubes.
// Cargo drums and a rotating habitat rise above the service decks.
import * as T from 'three';

const V=(...a)=>new T.Vector3(...a);
const {PI,sin,cos}=Math,tau=2*PI;
const hull=0xbac9d9,ivory=0xf2ebdb,blue=0x344966,ink=0x152234;
const copper=0xd96127,ice=0x65dfff,warm=0xffb34a;

// Mip the window patterns with their mullions. A whole office floor
// becomes one softly lit band at a distance instead of flashing points.
function windows(map){
  return map(1024,128,c=>{
    c.fillStyle='#010408';c.fillRect(0,0,1024,128);
    for(let bay=0;bay<32;bay++){
      for(let deck=0;deck<4;deck++){
        for(let i=0;i<5;i++){
          const x=bay*32+2+i*5,y=deck*32+4;
          const row=(bay*23+deck*11)%31,light=(row+13*i)%11;
          c.fillStyle=light<3?'#162743':row<9?'#ffa557':row<17?'#f4e5c3':'#a2d7ff';
          c.fillRect(x,y,4,18);
          c.fillStyle='rgba(0,15,40,.4)';
          c.fillRect(x,y+6,4,3);
          c.fillRect(x,y+13,4,5);
        }
      }
    }
  });
}

export function quarters(scene,structure,framework,map){
  const {beam,block,finish}=structure;
  const metal=new T.MeshStandardMaterial({metalness:.56,roughness:.39});
  const glass=new T.MeshStandardMaterial({metalness:.48,roughness:.21,
    emissive:0xffffff,emissiveIntensity:1.5,emissiveMap:windows(map)});
  const drums=[],floors=[];
  function tower(x,z,r,top,count){
    const step=r*.69;
    const drum=(y,w,h,c,lit=false)=>(lit?floors:drums).push({x,y,z,w,h,c});
    const bottom=top-step*count;
    drum((top-104)/2,r*.71,top+104,hull);
    for(let j=0;j<4;j++){
      const y=-102+j*17;
      drum(y,r*.78,5,j?blue:copper);
      drum(y+2.7,r*.8,.8,hull);
      for(const side of [-1,1]){
        block(V(x+r*.445*side,y+1,z-r*.56),1.8,16,2.7,blue);
        block(V(x+r*.445*side,y+1,z-r*.59),1.32,8,2.8,j===1?warm:ice,true);
      }
    }
    for(let j=0;j<count;j++){
      const y=bottom+j*step,w=r*(j%3===0?1.06:.94);
      drum(y,w,step*.73,ink,true);
      drum(y-step*.42,w*1.04,step*.16,j%3===0?ivory:blue);
      drum(y-step*.6,w*.89,step*.23,j===1?copper:hull);
      for(let k=0;k<8;k++){
        const a=tau*k/8;
        block(V(x+w*cos(a),y,z+w*sin(a)),.99,step*.8,.99,blue);
      }
    }
    drum(top-step*.4,r,step*.34,ivory);
    drum(top,r*.67,step*.58,blue);
    drum(top+.32*step,r*.53,step*.12,copper);
    block(V(x,top+1.42*r,z),1.4,2.84*r,1.4,hull);
    for(let j=1;j<4;j++)block(V(x,top+.96*j*r,z),2.34,1.72,2.34,j===3?warm:ice,true);
    for(const side of [-1,1]){
      beam(V(x,top+step*.88,z),V(x+side*r*.6,top,z),.68,.61,blue);
      block(V(x+r*.68*side,bottom-18,z),r*.28,32,r*.33,blue);
    }
  }
  // Stagger the near control towers and the distant skyline so no mast
  // sits directly behind the capture arch or the first braking boards.
  tower(310,147,43,119,6);
  tower(479,147,19,56,6);
  tower(139,147,22,74,5);
  tower(310,376,33,89,6);
  tower(528,376,26,101,7);
  tower(728,147,17,47,6);
  tower(1004,376,31,53,6);
  tower(485,679,52,113,6);
  tower(151,575,27,61,6);
  for(const [parts,material] of [[drums,metal],[floors,glass]]){
    const geometry=new T.CylinderGeometry(1,1,1,32,1,parts===floors);
    const batch=new T.InstancedMesh(geometry,material,parts.length);
    batch.name=parts===floors?'Habitation windows':'Pressure drums';
    const transform=new T.Matrix4(),color=new T.Color();
    parts.forEach(({x,y,z,w,h,c},i)=>{
      batch.setMatrixAt(i,transform.makeScale(w,h,w).setPosition(x,y,z));
      batch.setColorAt(i,color.setHex(c));
    });
    scene.add(batch);
  }

  // The hub is fixed to pylons on either side of the axle. The outer
  // cabins and their service walkways spin together in local XZ.
  const bearing=new T.Group(),wheel=new T.Group();
  bearing.position.set(842,76,352);
  bearing.rotation.set(PI/2-.26,-.56,0,'YXZ');
  bearing.add(wheel);scene.add(bearing);
  bearing.updateMatrixWorld();
  for(const side of [-1,1]){
    const hub=bearing.localToWorld(V(0,side*44,0));
    for(const dx of [-42,42]){
      // Hold the supports outside the rotor plane all the way down.
      const leg=(h,d)=>{
        const a=bearing.rotation.x;
        const depth=(bearing.position.y+side*d*cos(a)-h)/sin(a);
        return bearing.localToWorld(V(dx,side*d,depth));
      };
      beam(hub,leg(-108,44),8,9,hull);
      beam(hub,leg(-108,64),5,5,blue);
    }
    block(hub,19,19,19,copper);
  }
  beam(bearing.localToWorld(V(0,-44,0)),bearing.localToWorld(V(0,44,0)),14,14,blue);
  finish(false);
  const rig=framework(wheel);
  wheel.name='Orbital centrifuge';
  rig.block(V(0,0,0),31,47,31,blue);
  for(let i=0;i<48;i++){
    const p=(r,y,j=0)=>{
      const a=tau*(i+j)/48;
      return V(r*cos(a),y,r*sin(a));
    };
    const deck=(r,y,w,h,c,lit=false)=>rig.beam(p(r,y),p(r,y,1),w,h,c,lit);
    deck(130,0,15.5,24.6,ink);
    for(const side of [-1,1]){
      deck(133,side*11,13.1,5,i%6===0?copper:ivory);
      deck(126,side*13,1.2,1.6,side>0?warm:ice,true);
      deck(119,side*7,4.3,4.6,blue);
      rig.beam(p(118,side*7),p(126,side*11,1),2,2,hull);
    }
    for(let j=-1;j<=1;j++)deck(138,j*4.4,1.6,1.7,i%6?ice:warm,true);
    if(i%2===0)rig.beam(p(140,-14),p(140,14),5,6,blue);
    if(i%6===0){
      rig.beam(p(13,0),p(128,0),6,12,blue);
      for(const side of [-1,1]){
        rig.beam(p(11,side*16),p(125,side*7,side*2),3.9,4.2,hull);
        rig.beam(p(28,side*7),p(115,side*7),1.2,1.3,warm,true);
      }
    }
  }
  rig.finish(false);
  return t=>{wheel.rotation.y=.056*t};
}
