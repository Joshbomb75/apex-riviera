// Pressure hose recessed into an articulated link. The reinforcing braid
// runs in two opposite helices with overlapping strands. Its mip chain
// averages to brushed metal outside the close-up replay cameras.
import * as T from 'three';

function braid(){
  const w=64,h=32,data=new Uint8Array(4*w*h);
  function strand(x){
    const f=x-Math.floor(x);
    return Math.sqrt(Math.max(0,1-(f-.5)**2*5.2));
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5)*4/w,v=(j+.5)*2/h;
    const a=u+v,b=u-v;
    const over=(Math.floor(a)+Math.floor(b))&1;
    const lit=over ? .81*strand(a)+.19*strand(b) : .65*strand(b)+.25*strand(a);
    const level=68+187*lit;
    data.set([level*.91,level*.96,level,255],4*(j*w+i));
  }
  const map=new T.DataTexture(data,w,h);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

const jacket=new T.MeshStandardMaterial({
  vertexColors:true,map:braid(),metalness:.48,roughness:.33
});

// Start and end are signed axial coordinates, measured in metres.
// Feed slack migrates between one broad bow and a shallow S. At these
// deflections the change in arc length is less than 0.1 mm. Both ends
// and their tangents stay fixed in the crimp fittings, even during seek.
export function serviceLine(parent,start,end,y,z,slack,tag=0xea8532){
  const direction=Math.sign(end-start);
  const length=Math.abs(end-start);
  const intervals=22,rings=8,stride=rings+1;
  const positions=[],normals=[],uv=[],colors=[],indices=[];
  const tints=[new T.Color(0xd9e4f5),new T.Color(0x44556a),new T.Color(tag)];
  const bend=[];
  let row=0;
  function section(x,r,tint,u=null){
    const origin=row*stride;
    if(u!==null){
      const a=Math.PI*u,w=Math.sin(a)**2;
      const k=2*Math.PI/(length-.032);
      bend.push({origin,bow:slack*w,wave:slack*Math.sqrt(1.6)*w*Math.cos(a),
        slope:slack*.5*k*Math.sin(2*a),twist:slack*Math.sqrt(1.6)*.5*k*Math.sin(a)*(2-3*w)});
    }
    for(let i=0;i<=rings;i++){
      const a=direction*i*2*Math.PI/rings,c=Math.cos(a),s=Math.sin(a);
      positions.push(start+direction*x,y+r*c,z+r*s);
      normals.push(0,c,s);
      uv.push(i/rings,x/.015);
      colors.push(tint.r,tint.g,tint.b);
      if(!row||!i)continue;
      const k=origin+i;
      indices.push(k-stride-1,k-stride,k,k-stride-1,k,k-1);
    }
    row++;
  }
  for(const [s,r,m] of [[0,.0049,1],[.004,.0049,1],[.005,.0046,0],[.009,.0046,0],
    [.01,.0048,2],[.014,.0048,2],[.016,.0035,0]])section(s,r,tints[m]);
  for(let i=1;i<intervals;i++){
    const u=i/intervals;
    section(.016+u*(length-.032),.0035,tints[0],u);
  }
  for(const [s,r,m] of [[.016,.0035,0],[.014,.0048,2],[.01,.0048,2],[.009,.0046,0],
    [.005,.0046,0],[.004,.0049,1],[0,.0049,1]])section(length-s,r,tints[m]);

  const g=new T.BufferGeometry();
  const attribute=(name,values,dim=3)=>{
    const a=new T.Float32BufferAttribute(values,dim);
    g.setAttribute(name,a);
    return a;
  };
  const position=attribute('position',positions).setUsage(T.DynamicDrawUsage);
  const normal=attribute('normal',normals).setUsage(T.DynamicDrawUsage);
  attribute('uv',uv,2);
  attribute('color',colors);
  g.setIndex(indices);
  g.computeBoundingSphere();
  g.boundingSphere.radius+=slack;
  const mesh=new T.Mesh(g,jacket);
  mesh.userData.serviceLine=true;
  mesh.receiveShadow=true;
  parent.add(mesh);

  let previous;
  return angle=>{
    if(previous===angle)return;
    previous=angle;
    const b=Math.cos(angle),s=Math.sin(angle);
    for(const {origin,bow,wave,slope,twist} of bend){
      const shift=b*bow+s*wave;
      const dx=-direction*(b*slope+s*twist);
      for(let i=origin;i<origin+stride;i++){
        const x=dx*normals[i*3+2],k=1/Math.sqrt(1+x*x);
        normal.setXYZ(i,k*x,k*normals[i*3+1],k*normals[i*3+2]);
        position.setZ(i,positions[i*3+2]+shift);
      }
    }
    position.needsUpdate=normal.needsUpdate=true;
  };
}
