import * as T from 'three';

// Render the world from below the local tangent of the racing surface. The
// plane follows grade and banking, so close reflections stay planted. The
// road shader blends out the projected image before distant crests and dips.
export function createReflection(renderer,scene,track){
  const mirror=new T.PerspectiveCamera();
  const target=new T.WebGLRenderTarget(16,16,{type:T.HalfFloatType});
  const bias=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
  const project=new T.Matrix4(),plane=new T.Plane(),clip=new T.Vector4();
  const farCorner=new T.Vector4(),forward=new T.Vector3();
  const ready=renderer.extensions.has('EXT_color_buffer_float');
  function resize(scale,width,height){
    target.setSize(Math.max(8,Math.round(width*scale)),Math.max(8,Math.round(height*scale)));
  }
  function render(camera,s,quality){
    if(!quality||!ready||!track.road)return;
    const {pos,up}=track.sample(s);
    plane.setFromNormalAndCoplanarPoint(up,pos);
    const distance=plane.distanceToPoint(camera.position);
    if(distance<.07)return;
    mirror.position.copy(camera.position).addScaledVector(up,-2*distance);
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(up);
    forward.set(0,0,-1).applyQuaternion(camera.quaternion).reflect(up);
    mirror.lookAt(forward.add(mirror.position));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    project.copy(bias).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

    // Lengyel's oblique near plane excludes terrain under the racing surface.
    plane.applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant-.005);
    farCorner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse);
    if(clip.dot(farCorner)<.001)return;
    clip.multiplyScalar(2/clip.dot(farCorner));
    const m=mirror.projectionMatrix.elements;
    m[2]=clip.x;m[6]=clip.y;m[10]=clip.z+1;m[14]=clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    track.road.visible=false;
    renderer.setRenderTarget(target);
    renderer.render(scene,mirror);
    track.road.visible=true;
    renderer.setRenderTarget(null);
    track.setReflection(target.texture,project);
  }
  function dispose(){
    track.setReflection(null);
    target.dispose();
  }
  return {resize,render,dispose};
}
