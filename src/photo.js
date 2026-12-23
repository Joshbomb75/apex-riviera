// Replay stills share one modal controller. The replay keeps its own view,
// time, speed and HUD preferences. Only its paused state changes on entry.
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const apertures=[1.4,2,2.8,4,5.6,8,11,16,22,Infinity]
const signed=x=>(x>0?'+':'')+x.toFixed(1)
const settings=[
  ['lens','Lens',16,180,2,v=>+v.toFixed(1)+' mm'],
  ['fStop','Aperture',0,9,1,v=>v===9?'Deep':'ƒ / '+apertures[v]],
  ['focus','Focus',-8,25,.2,(v,c)=>focusDistance(c).toFixed(1)+' m'],
  ['exposure','Light',-3,3,.1,v=>signed(v)+' EV'],
  ['distance','Dolly',3.5,18,.25,v=>v.toFixed(2)+' m'],
  ['roll','Roll',-90,90,1,v=>v+'°']
]
export const focusDistance=c=>Math.max(.45,(c.plane??c.distance)+c.focus)
export const focalAngle=(mm,aspect)=>360/Math.PI*Math.atan(18/(mm*aspect))
export const aperture=c=>apertures[c.fStop]
// Thin-lens blur radius, in UV height, before multiplying by |1 - S / z|.
// Use a 36 mm gate and metres throughout the optical calculation.
export function blurScale(c,aspect){
  const f=c.lens*.001
  return .5*aspect*f*f/(.036*aperture(c)*(focusDistance(c)-f))
}
export function cameraDefaults(span=0){
  return {azimuth:-39,elevation:16,lens:34,roll:0,distance:7.5+4*span,
    fStop:2,exposure:0,focus:0,x:0,y:0}
}

const markup=`
  <style>
    body.photoMode>#film,body.photoMode>#flightHUD,body.photoMode>#orbitHUD,
    body.photoMode>#diveHUD,body.photoMode>#lens,body.photoMode>#fps{display:none!important}
    #still{position:fixed;inset:0;z-index:60;cursor:grab;touch-action:none;color:white;
      font:600 clamp(11px,min(1.05vw,1.9vh),32px)/1.2 var(--reg);letter-spacing:.06em}
    #still.grab{cursor:grabbing}
    #still:before{content:'';position:absolute;inset:0;pointer-events:none;
      background:linear-gradient(#0212259c,transparent 18%,transparent 72%,#020e1ecc)}
    #still button{display:block;height:auto;clip-path:none;text-align:center;
      background:#071523db;color:white;font:inherit;border:0;padding:.8em 1em;
      cursor:pointer;letter-spacing:.04em;line-height:1.2;white-space:nowrap}
    #still button:hover{color:var(--a);background:#123241}
    #still button:focus-visible{outline:.12em solid white;outline-offset:-.2em}
    #still button[data-action=Enter]{width:8.5em;flex:none}
    #still header{position:absolute;top:4.5%;left:4%;right:4%;display:flex;gap:.4em;align-items:center}
    #still strong{font:900 italic 2.3em/1 var(--cond);text-transform:uppercase;
      letter-spacing:-.025em;border-left:.2em solid var(--a);padding-left:.42em;margin-right:auto}
    #still button[data-action=Enter],#still button.picked{background:var(--a);color:#042324}
    #still output{position:absolute;top:14%;right:4%;background:#071523ed;
      padding:.8em 1em;border-right:.22em solid var(--a)}
    #still output:empty{display:none}
    #still footer{position:absolute;bottom:4%;left:4%;right:4%}
    #still section{display:flex;align-items:stretch;justify-content:center;gap:2px}
    #still section button{flex:1 1 0;padding:.56em .22em;font-size:.94em}
    #still section button[data-action]{font-size:1.65em;flex:0 0 1.6em}
    #still small{display:block;text-transform:uppercase;letter-spacing:.14em;font-size:.84em}
    #still b{display:block;font-variant-numeric:tabular-nums;font-size:1.4em}
    #still p{text-align:center;text-shadow:0 1px 3px black;white-space:pre-wrap;
      margin:.9em 0 0;font-size:.97em;letter-spacing:.02em}
    #still aside{position:absolute;inset:33.333%;pointer-events:none}
    #still aside:before,#still aside:after{content:'';position:absolute;border:1px solid #ffffff62}
    #still aside:before{inset:-100% 0;border-block:0}
    #still aside:after{inset:0 -100%;border-inline:0}
    #still.clean{cursor:none}
    #still.clean>*:not(style),#still.clean:before{display:none}
    @media(max-width:720px){#still header{font-size:.94em}#still strong{font-size:1.65em}
      #still section{font-size:.94em}#still button{padding:.75em .65em}
      #still small{letter-spacing:.045em;font-size:.95em}#still b{font-size:1.18em}}
    @media(max-width:560px){
      #still header{flex-wrap:wrap;gap:.25em;top:3%}
      #still strong{flex-basis:100%;margin-bottom:.32em}
      #still header button{flex:1 1 auto;padding:.72em .42em}
      #still header button[data-action=Enter]{width:7.6em;flex:none}
      #still output{top:calc(3% + 6.4em);max-width:92%}
      #still section{display:grid;grid-template-columns:2.55em repeat(3,1fr) 2.55em}
      #still section button[data-action]{grid-row:1/3;padding:0}
      #still section button[data-action=Equal]{grid-column:5}
      #still p{font-size:.91em;line-height:1.25}
    }
  </style>
  <aside hidden></aside>
  <header><strong>Photo mode</strong>
    <button data-action="KeyG"><span class="menuLabel">Grid</span></button>
    <button data-action="KeyR"><span class="menuLabel">Reset</span></button>
    <button data-action="KeyH"><span class="menuLabel">Hide</span></button>
    <button data-action="Escape"><span class="menuLabel">Back</span></button>
    <button data-action="Enter"><span class="menuLabel">Save PNG</span></button>
  </header>
  <output aria-live="polite"></output>
  <footer><section>
    <button data-action="Minus" aria-label="Decrease">−</button>
    ${settings.map(([,name],i)=>'<button data-row="'+i+'"><small class="menuLabel">'+name+'</small><b></b></button>').join('')}
    <button data-action="Equal" aria-label="Increase">+</button>
  </section><p></p></footer>`

// Give the browser time to start each download, but keep neither a burst of
// small shots nor a few large PNGs alive indefinitely through their URLs.
const downloads=new Map(),maxBytes=96*1024*1024
let downloadBytes=0
function revoke(url){
  const item=downloads.get(url)
  if(!item)return
  clearTimeout(item.timer)
  downloads.delete(url)
  downloadBytes-=item.size
  URL.revokeObjectURL(url)
}
function download(file){
  while(downloads.size>=8||downloadBytes+file.size>maxBytes)revoke(downloads.keys().next().value)
  const a=document.createElement('a')
  const url=URL.createObjectURL(file)
  downloadBytes+=file.size
  downloads.set(url,{size:file.size,timer:setTimeout(revoke,30000,url)})
  try{
    a.href=url
    a.download='Riviera-'+new Date().toISOString().slice(0,23).replaceAll(':','-')+'.png'
    document.body.append(a)
    a.click()
  }catch(error){
    revoke(url)
    throw error
  }finally{a.remove()}
}

export function createPhoto(){
  let ui,rows,status,guide,root,saving=null,shot=false,dirty=false,padMode=false,clearNote
  let index=0,state,initial,drag,stamp=null,span=0,release
  const paint=()=>{
    rows.forEach((row,i)=>{
      const [key,,,,,label]=settings[i]
      row.classList.toggle('picked',index===i)
      row.setAttribute('aria-pressed',String(index===i))
      row.lastElementChild.textContent=label(state[key],state)
    })
    ui.querySelector('p').textContent=padMode?
      'LS  Orbit     RS  Pan     D-pad  Select / adjust     X  Grid     Y  Reset     LB  Hide     A  Save     B  Back':
      'Drag or arrows  Orbit     WASD  Pan     Q / E  Select     − / +  Adjust     H  Hide     Enter  Save     Esc  Back'
    dirty=true
  }
  function select(delta){
    index=(index+settings.length+delta)%settings.length
    paint()
    rows[index].focus({preventScroll:true})
  }
  function adjust(i,delta){
    const [key,,min,max,step]=settings[i]
    const low=key==='distance'?Math.min(initial.distance,min+span*2.5):
      key==='focus'?Math.max(min,.45-(state.plane??state.distance)):Math.min(min,initial[key])
    state[key]=clamp(+(state[key]+delta*step).toFixed(3),low,max)
    if(key==='distance'){state.plane=null;state.focus=Math.max(.45-state.distance,state.focus)}
    paint()
  }
  function move(x,y,dx,dy){
    state.azimuth=(state.azimuth+x+540)%360-180
    state.elevation=clamp(state.elevation+y,-3,86)
    state.x=clamp(state.x+dx,-3.5,3.5)
    state.y=clamp(state.y+dy,-2,2)
    dirty=true
  }
  function close(){
    if(!ui)return
    ui.remove()
    root.classList.remove('photoMode')
    release?.()
    ui=rows=guide=status=root=drag=release=null
    stamp=initial=null
    // Closing cancels an unsent shot, never a toBlob already in flight.
    if(saving)saving.note=null
    clearTimeout(clearNote)
    shot=false
    dirty=true
  }
  function saveButton(){
    if(!ui)return
    const button=ui.querySelector('button[data-action="Enter"]')
    button.disabled=!!saving
    button.firstElementChild.textContent=saving?'Saving…':'Save PNG'
  }
  function capture(){
    if(saving)return
    dirty=shot=true
  }
  function press(code,repeat=false,fromPad=false){
    if(!ui)return
    if(padMode!==fromPad){padMode=fromPad;paint()}
    switch(code){
      case 'ArrowLeft':return move(-2,0,0,0)
      case 'ArrowRight':return move(2,0,0,0)
      case 'ArrowUp':return move(0,1.4,0,0)
      case 'ArrowDown':return move(0,-1.4,0,0)
      case 'KeyA':return move(0,0,-.08,0)
      case 'KeyD':return move(0,0,.08,0)
      case 'KeyW':return move(0,0,0,.08)
      case 'KeyS':return move(0,0,0,-.08)
      case 'Minus':case 'NumpadSubtract':return adjust(index,-1)
      case 'Equal':case 'NumpadAdd':return adjust(index,1)
    }
    if(repeat)return
    switch(code){
      case 'Escape':case 'KeyF':return close()
      case 'KeyQ':return select(-1)
      case 'KeyE':return select(1)
      case 'KeyG':guide.hidden=!guide.hidden;break
      case 'KeyH':ui.classList.toggle('clean');break
      case 'KeyR':state={...initial};paint();break
      case 'Enter':case 'NumpadEnter':return capture()
    }
  }
  function open(pad=false,wing=0,framing=null){
    if(ui)return
    root=document.body
    span=wing
    initial={...cameraDefaults(span),...framing}
    state={...initial}
    index=0
    padMode=pad
    ui=document.createElement('div')
    ui.id='still'
    ui.innerHTML=markup
    rows=ui.querySelectorAll('button[data-row]')
    guide=ui.querySelector('aside')
    status=ui.querySelector('output')
    saveButton()
    ui.onclick=e=>{
      const button=e.target.closest('button')
      if(!button)return
      if(button.dataset.action)return press(button.dataset.action)
      index=+button.dataset.row
      padMode=false
      paint()
    }
    ui.onpointerdown=e=>{
      if(e.target.closest('button'))return
      if(ui.classList.contains('clean'))return press('KeyH')
      drag={x:e.clientX,y:e.clientY}
      ui.setPointerCapture(e.pointerId)
      ui.classList.add('grab')
    }
    ui.onpointermove=e=>{
      if(!drag)return
      const x=e.clientX-drag.x,y=e.clientY-drag.y
      drag={x:e.clientX,y:e.clientY}
      move(-x*.21,y*.19,0,0)
    }
    ui.onlostpointercapture=()=>{drag=null;ui?.classList.remove('grab')}
    ui.onwheel=e=>{
      e.preventDefault()
      index=Number(e.target.closest('button[data-row]')?.dataset.row??0)
      adjust(index,-Math.sign(e.deltaY))
      rows[index].focus({preventScroll:true})
    }
    root.classList.add('photoMode')
    root.append(ui)
    paint()
  }
  function pad(b){
    for(const [n,key] of [[1,'Escape'],[9,'Escape'],[5,'KeyF'],[0,'Enter'],[4,'KeyH'],
      [2,'KeyG'],[3,'KeyR'],[12,'KeyQ'],[13,'KeyE'],[14,'Minus'],[15,'Equal']]){
      if(b[n])return press(key,false,true)
    }
  }
  function tick(now,device){
    if(ui){
      const dt=stamp===null?0:clamp((now-stamp)/1000,0,.06)
      stamp=now
      const axes=device?.axes
      if(axes){
        const axis=x=>Math.sign(x||0)*clamp((Math.abs(x||0)-.16)/.84,0,1)**1.5
        const x=axis(axes[0]),y=axis(axes[1]),dx=axis(axes[2]),dy=axis(axes[3])
        if(x||y||dx||dy){
          if(!padMode){padMode=true;paint()}
          move(x*dt*92,-y*dt*65,dx*dt*2.9,-dy*dt*2.9)
        }
      }
    }
    const refresh=dirty
    dirty=false
    return refresh
  }
  // Read the WebGL backbuffer in the render callback, before the browser
  // presents it. Only the canvas is encoded. No DOM, HUD or guides.
  function after(canvas){
    if(!shot||!ui||saving)return
    shot=false
    const job=saving={note:status,width:canvas.width,height:canvas.height}
    saveButton()
    clearTimeout(clearNote)
    status.textContent='Encoding PNG…'
    function done(file){
      if(job!==saving)return
      let message='Capture failed. Try again.'
      if(file?.size>maxBytes)message='PNG too large. Reduce the render scale and try again.'
      else if(file?.size>0){
        try{
          download(file)
          message='PNG ready   /   '+job.width+' × '+job.height
        }catch{}
      }
      saving=null
      saveButton()
      if(!job.note)return
      status.textContent=message
      clearNote=setTimeout(()=>{status.textContent=''},2900)
    }
    try{canvas.toBlob(done,'image/png')}catch{done(null)}
  }
  function setPlane(plane){
    state.plane=plane
    rows[2].lastElementChild.textContent=settings[2][5](state.focus,state)
  }
  return {get active(){return !!ui},get state(){return state},onClose(fn){release=fn},
    open,close,setPlane,after,press,pad,tick}
}

export const photo=createPhoto()
