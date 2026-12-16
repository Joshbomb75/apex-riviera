// Keep the visible mixture when focus changes mid-dissolve. A new selection
// always replaces the destination. No queue, timers, or screenshot history.
export const blendSeconds=.28;
export const layerLimit=8;
export function menuBlend(){
  const layers=[];
  let elapsed=0;
  function drop(i){
    const [layer]=layers.splice(i,1);
    const {slot}=layer;
    slot.visible=false;
    if(slot.retired)slot.texture.dispose();
  }
  function advance(next,dt){
    if(next.slot!==layers[0]?.slot){
      elapsed=0;
      const index=layers.findIndex(l=>l.slot===next.slot);
      if(index>=0)layers.unshift(...layers.splice(index,1));
      else{
        // One slot per circuit plus an outgoing weather variant. Very fast
        // weather cycling can displace the faintest remaining layer.
        if(layers.length===layerLimit){
          let faint=0;
          for(let i=1;i<layers.length;i++)if(layers[i].weight<layers[faint].weight)faint=i;
          layers[faint===0?1:0].weight+=layers[faint].weight;
          drop(faint);
        }
        next.slot.visible=true;
        layers.unshift({...next,weight:layers.length?0:1});
      }
      for(const layer of layers)layer.start=layer.weight;
    }
    elapsed=Math.min(blendSeconds,elapsed+dt);
    const f=elapsed/blendSeconds,mix=f*f*(3-2*f);
    for(let i=layers.length-1;i>=0;i--){
      const layer=layers[i];
      layer.weight=layer.start*(1-mix)+(i===0?mix:0);
      if(i&&layer.weight===0)drop(i);
    }
    return layers;
  }
  function clear(){
    while(layers.length)drop(layers.length-1);
  }
  return {advance,clear};
}
