// Offline, deterministic showcase of the three live transformation rigs.
// From the repository root run: WIDTH=1280 OUT=dist/studio node scripts/studio.mjs
// For stills: SAMPLES=0,32,91,122,179,211,261,320,414,462,500,551 node scripts/studio.mjs
// Each 192-frame chapter plays for eight seconds at 24 fps. No game window,
// network, overlays or audio are required. CHROME overrides the executable.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdirSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'

const {OUT='dist/studio',WIDTH='1280',AA='1',CHROME,SAMPLES,RESUME}=process.env
const width=Number(WIDTH),height=width*9/16
if(!Number.isInteger(height)||width<320||width>3840)throw Error('Use a 16:9 width between 320 and 3840')
const frames=SAMPLES?SAMPLES.split(',').map(Number):Array.from({length:576},(_,i)=>i)
if(frames.some(n=>!Number.isInteger(n)||n<0||n>575))throw Error('Frame numbers range from 0 to 575')
const root=resolve(process.env.CHECKOUT||fileURLToPath(new URL('..',import.meta.url)))
const entry=fileURLToPath(new URL('./studio-scene.js',import.meta.url))
const bundle=await build({bundle:true,write:false,entryPoints:[entry],
  alias:{'@game':join(root,'src')}})
mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch({executablePath:CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-2400))})
  await page.evaluate(o=>window.studio=o,{width,height,aa:AA==='1'})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  if(errors.length)throw Error(errors.join('\n'))
  const start=Date.now()
  let count=0
  for(const n of frames){
    const file=join(OUT,String(n).padStart(4,'0')+'.jpg')
    if(RESUME==='1'&&existsSync(file))continue
    const now=Date.now()
    const {image,error,calls,triangles}=await page.evaluate(n=>window.draw(n),n)
    if(error||errors.length||image.length<5000)throw Error('Frame '+n+' failed. WebGL '+error+' '+errors.join('\n'))
    writeFileSync(file+'.tmp',Buffer.from(image,'base64'))
    renameSync(file+'.tmp',file)
    count++
    if(SAMPLES||count<=6||count%24===0||n%192===0){
      console.log(file,Date.now()-now+'ms',Math.round((Date.now()-start)/count)+'ms mean',calls+' draws',triangles+' triangles')
    }
  }
}finally{await browser.close()}
