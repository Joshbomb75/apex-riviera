// The optical rails link each pair of navigation lamps and narrow into
// the magnetic deck. Their phases come from race time, including replay.
import * as T from 'three';
import {launch,dock,reference,sample} from './course.js';

const {sin,cos,PI}=Math;
export function guideSection(s){
  const h=T.MathUtils.smoothstep(Math.min(s-launch,dock-s),0,184);
  const {x,y}=reference(s);
  return {x,y:y-1.15-3.28*h,span:15.6+18.6*h};
}

export function guidanceRails(detailed){
  const pos=[],uv=[],index=[],sides=detailed?8:5;
  const n=Math.ceil((dock-launch)/(detailed?4:8));
  for(const side of [-1,1]){
    for(const [depth,radius] of [[0,.264],[-.94,.139]]){
      if(depth&&!detailed)continue;
      for(let i=0;i<=n;i++){
        const s=launch+(dock-launch)*i/n,{x,z,yaw}=sample(s),line=guideSection(s);
        const base=pos.length/3;
        for(let j=0;j<sides;j++){
          const a=j*PI*2/sides,offset=line.x+side*line.span+radius*cos(a);
          pos.push(x+cos(yaw)*offset,line.y+depth+radius*sin(a),z-sin(yaw)*offset);
          uv.push(s,side*(depth?.257:1));
          if(i){
            const p=base+j,q=base+(j+1)%sides;
            index.push(p-sides,p,q-sides,q-sides,p,q);
          }
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  const material=new T.ShaderMaterial({
    uniforms:{clock:{value:0}},
    vertexShader:`
      varying vec2 path;
      void main(){
        path=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 path;
      uniform float clock;
      void main(){
        vec3 fibre=path.y<0.?vec3(2.61,.72,.044):vec3(.025,1.94,2.53);
        float pulse=.5+.5*cos((path.x-clock*155.)*.02617994);
        float d=abs(fract(path.x/12.)-.5);
        float edge=clamp(fwidth(path.x)/24.,.012,.25);
        float sleeve=1.-smoothstep(.392-edge,.392+edge,d);
        float fade=1.-smoothstep(2.,13.,fwidth(path.x));
        float cable=mix(.78,sleeve,fade);
        float gain=.14+.46*pulse*pulse+1.64*pow(pulse,18.);
        vec3 steel=vec3(.072,.108,.16)*(1.-cable);
        gl_FragColor=vec4(steel+fibre*cable*gain*abs(path.y),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const rails=new T.Mesh(geometry,material);
  rails.name='Optical guide rails';
  return rails;
}
