// Inspect the four transition states without modifying the original menu test.
// The regular menu job still runs the unmodified test against the same app.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const input='tests/menu-live.mjs'
assert.equal(hash(input),'f1b3fa092da573b95c6caa9d224ca49a05348b452b0294e2ad037ef695565f0d')
const app=hash('dist/index.html')
assert.equal(app,'32036252614815df029bbc8243e317d668fbe9160a4f86b8829e701f085ce62d')
const source=readFileSync(input,'utf8')
assert.equal(source.split('page.screenshot({').length,3)
const hook=`
  const recordFrame=async options=>{
    const key=options.path.split('/').at(-1)
    const sample=()=>page.evaluate(()=>document.getAnimations().map(anim=>{
      const effect=anim.effect,t=effect?.target
      return {element:t?.tagName,id:t?.id,part:t?.getAttribute?.('class'),
        name:anim.animationName||anim.transitionProperty,state:anim.playState,
        progress:effect?.getComputedTiming().progress,time:anim.currentTime}
    }))
    if(!['loading.png','garage-before-confirm.jpg','after-garage.jpg','transition-azur-wet.jpg'].includes(key))
      return page.screenshot(options)
    const before=await sample()
    const bytes=await page.screenshot(options)
    const after=await sample()
    writeFileSync(join(OUT,key+'.timing.json'),JSON.stringify({before,after}))
    return bytes
  }
`
const marker='  await page.goto('
assert.equal(source.split(marker).length,2)
const timed=source.replaceAll('page.screenshot({','recordFrame({').replace(marker,hook+marker)
const still=source.replaceAll('page.screenshot({',"page.screenshot({animations:'disabled',")
const out='dist/rehearsal'
mkdirSync(out,{recursive:true})
const chrome=spawnSync(process.env.CHROME,['--version'],{encoding:'utf8'})
assert.equal(chrome.status,0)
const context={app,browser:chrome.stdout.trim(),node:process.version,sha:process.env.GITHUB_SHA,
  run:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}
writeFileSync(join(out,'identity.json'),JSON.stringify(context))
for(const [name,code] of [['timed',timed],['settled',still]]){
  const env={...process.env,WIDTH:'960',SCALE:'.7',OUT:join(out,name)}
  const r=spawnSync(process.execPath,['--input-type=module','-'],{input:code,env,stdio:['pipe','inherit','inherit']})
  assert.equal(r.status,0,name)
}
assert.equal(hash(join(out,'timed/report.json')),hash(join(out,'settled/report.json')))
console.log('Paired motion and settled reports agree',context)
