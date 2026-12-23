// The opening can give input and animation a frame between pieces of work.
// Other views, scene changes and tests still need the finished value now.
export function loadNow(steps){
  let part=steps.next()
  while(!part.done)part=steps.next()
  return part.value
}

export async function loadBetweenFrames(steps,nextFrame){
  let part=steps.next()
  while(!part.done){
    if(!await nextFrame()){
      steps.return()
      return null
    }
    part=steps.next()
  }
  return part.value
}

// Keep the readiness check on the opening's own frame loop. Three's
// compileAsync timer can outlive the material table on context restore.
// The first render can finish any remaining links after a short wait.
export async function waitForPrograms(renderer,nextFrame){
  const gl=renderer.getContext()
  const deadline=performance.now()+2000
  const programs=renderer.info.programs.filter(program=>typeof program.isReady==='function')
  while(!gl.isContextLost()){
    if(performance.now()>=deadline||programs.every(program=>program.isReady()))return true
    if(!await nextFrame())return false
  }
  return false
}
