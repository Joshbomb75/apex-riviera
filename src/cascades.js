import {DirectionalLight,Vector3,Quaternion,ShaderChunk} from 'three';

// These scenes have one sun. Ultra+ adds a second, co-directional shadow
// projection. Three sorts the shadow casters stably, so [0] is the near map.
// Keep the standard PCF path, blending light across the outer 27% of the
// near shadow volume. Apply the weights to non-receivers too (one sun).
// Fade only occlusion towards the outer boundary of the last shadow map.
// Dimming the sun itself here would create a moving band on the ground.
const chunk=ShaderChunk.lights_fragment_begin;
const anchor='directionalLightShadow = directionalLightShadows[ i ];';
if(!chunk.includes(anchor))throw new Error('Review directional shadow sampling for this Three.js version');
ShaderChunk.lights_fragment_begin=chunk.replace(anchor,anchor+`
  #if NUM_DIR_LIGHTS == 2 && NUM_DIR_LIGHT_SHADOWS == 2
    #if UNROLLED_LOOP_INDEX == 0
      vec3 nearCell=abs(vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w * 2. - 1.);
      float distantSun=smoothstep(.71,.98,max(max(nearCell.x,nearCell.y),nearCell.z));
      directLight.color*=1.-distantSun;
    #else
      directLight.color*=distantSun;
    #endif
  #endif
  #if UNROLLED_LOOP_INDEX == NUM_DIR_LIGHT_SHADOWS - 1
    {
      vec4 proj = vDirectionalShadowCoord[ i ];
      vec3 outer = abs(proj.xyz / proj.w * 2. - 1.);
      directionalLightShadow.shadowIntensity *= 1. - smoothstep(.69,.985,max(max(outer.x,outer.y),outer.z));
    }
  #endif`);

export function sunCascades(scene,sun){
  const direction=new Vector3(),ahead=new Vector3(),inverse=new Quaternion();
  let far=null;
  function dispose(){
    if(!far?.parent)return;
    scene.remove(far,far.target);
    // WebGLLights caches uniforms by light ID for the life of the scene.
    // Keep this light for the next Ultra+ visit, but release both map slots.
    far.shadow.dispose();
    far.shadow.map=far.shadow.mapPass=null;
  }
  function update(profile,camera){
    if(!profile.cascade){dispose();return}
    const radius=158;
    if(!far){
      far=new DirectionalLight();
      far.name='Outer sun cascade';
      far.castShadow=true;
      const {shadow}=far;
      Object.assign(shadow.camera,{left:-radius,right:radius,bottom:-radius,top:radius,near:1,far:720});
      shadow.camera.updateProjectionMatrix();
      shadow.normalBias=.072;
      shadow.bias=-.00018;
    }
    if(!far.parent){
      far.shadow.mapSize.setScalar(profile.cascade);
      scene.add(far,far.target);
    }
    far.color.copy(sun.color);
    far.intensity=sun.intensity;
    direction.subVectors(sun.position,sun.target.position).normalize();
    const q=far.shadow.camera.quaternion,step=profile.cascade/(2*radius);
    const pos=far.target.position.copy(sun.target.position);
    // Shift the existing 316 m map along the view. The new fade ends
    // around 196 m ahead on a straight without raising map resolution.
    if(camera)pos.addScaledVector(camera.getWorldDirection(ahead),41);
    pos.applyQuaternion(inverse.copy(q).invert()).multiplyScalar(step).round().divideScalar(step).applyQuaternion(q);
    far.position.copy(pos).addScaledVector(direction,360);
  }
  return {update,dispose};
}
