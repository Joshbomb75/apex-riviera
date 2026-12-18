import {DataTexture,RedFormat,LinearFilter} from 'three'

// Rasterise the intersection of the fractured ice with mean sea level.
// One sample per metre, from x=-320..128 and z=-1664..-256. A narrow
// gradient lets the shader move the wash up and down the actual shore.
export function waterline(points,tiles){
  const width=448,height=1408
  const field=new Uint8Array(width*height)
  function segment(x,z,X,Z){
    const dx=X-x,dz=Z-z
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)))
    for(let k=0;k<=steps;k++){
      const u=x+dx*k/steps+319.5,v=z+dz*k/steps+1663.5
      for(let j=Math.max(0,Math.ceil(v-6));j<=Math.min(height-1,v+6);j++)
        for(let i=Math.max(0,Math.ceil(u-6));i<=Math.min(width-1,u+6);i++){
          const d2=(u-i)**2+(v-j)**2
          const index=i+width*j
          if(d2<36)field[index]=Math.max(field[index],255*(1-Math.sqrt(d2)/6))
        }
    }
  }
  for(const indices of tiles.values())for(let j=0;j<indices.length;j+=3){
    let x,z
    for(let k=0;k<3;k++){
      const a=indices[j+k]*3,b=indices[j+(k+1)%3]*3
      if((points[a+1]>0)===(points[b+1]>0))continue
      const t=points[a+1]/(points[a+1]-points[b+1])
      const u=points[a]+(points[b]-points[a])*t
      const v=points[a+2]+(points[b+2]-points[a+2])*t
      if(x!==undefined)segment(x,z,u,v)
      x=u;z=v
    }
  }
  const map=new DataTexture(field,width,height,RedFormat)
  map.magFilter=map.minFilter=LinearFilter
  map.needsUpdate=true
  return map
}
