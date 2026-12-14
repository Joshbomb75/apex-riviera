// A normal RGBA mip chain averages fully transparent black into a pine
// needle or a sleeve. At speed that makes the tips first go grey and then
// disappear under the alpha test. Canvas filters associated colours, so
// even the smaller levels keep their hue. Match occupied area per sprite
// independently to avoid thickening the firs to save the wispy grasses.
export function correctCoverage(pixels,stride,x,y,w,h,cut,target) {
  const bins=new Uint32Array(256)
  for(let j=y;j<y+h;j++) {
    let a=4*(j*stride+x)+3
    for(let i=0;i<w;i++,a+=4) bins[pixels[a]]++
  }
  let kept=0
  for(let alpha=cut;alpha<=255;alpha++) kept+=bins[alpha]
  if(target===undefined || Math.abs(kept-target*w*h)<.5) return kept/(w*h)
  // Select the quantile nearest to the original coverage. Bound the gain
  // for subpixel silhouettes, so the coarsest levels can't turn solid.
  let present=0, threshold=cut, error=Math.abs(kept-target*w*h)
  for(let alpha=255;alpha>0;alpha--) {
    present+=bins[alpha]
    const e=Math.abs(present-target*w*h)
    if(e<error) {threshold=alpha; error=e}
  }
  const scale=Math.max(.81,Math.min(1.44,cut/threshold))
  for(let j=y;j<y+h;j++) {
    let a=4*(j*stride+x)+3
    for(let i=0;i<w;i++,a+=4) pixels[a]*=scale
  }
  return target
}

export function cutoutMips(material,cols=1,rows=1) {
  const map=material.map
  const {width,height}=map.image
  const cut=Math.ceil(material.alphaTest*255)
  const coverage=[]
  // Use the first reduction as reference. This avoids a full-resolution
  // readback and leaves the original atlas intact for close passes.
  map.mipmaps=[map.image]
  for(let reduction=2;reduction<=Math.max(width,height);reduction*=2) {
    const canvas=document.createElement('canvas')
    const w=canvas.width=Math.max(1,width/reduction)
    const h=canvas.height=Math.max(1,height/reduction)
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(map.mipmaps.at(-1),0,0,w,h)
    if(w>=cols*2 && h>=rows*2) {
      const image=ctx.getImageData(0,0,w,h)
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++) {
        const index=i+cols*j
        coverage[index]=correctCoverage(image.data,w,i*w/cols,j*h/rows,w/cols,h/rows,cut,coverage[index])
      }
      if(reduction>2) ctx.putImageData(image,0,0)
    }
    map.mipmaps.push(canvas)
  }
  map.generateMipmaps=false
  map.needsUpdate=true
}
