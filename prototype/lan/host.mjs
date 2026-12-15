import {createServer} from 'node:http'
import {isIPv4} from 'node:net'
import {networkInterfaces} from 'node:os'
import {randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {createTrack} from '../../src/track.js'
import {step} from '../../src/session.js'
import {grid,Sprint} from './sprint.mjs'

function privateAddress(ip){
  if(!isIPv4(ip))return false
  const [a,b]=ip.split('.').map(Number)
  return a===10||a===192&&b===168||a===172&&b>=16&&b<=31||ip==='127.0.0.1'
}

export async function host({ip='127.0.0.1',port=3019,manual=false}={}){
  if(!privateAddress(ip)||!Object.values(networkInterfaces()).flat().some(n=>n.address===ip)){
    throw Error('Choose 127.0.0.1 or an assigned private IPv4 address on this host.')
  }
  const js=await build({
    entryPoints:[fileURLToPath(new URL('./driver.mjs',import.meta.url))],
    bundle:true,target:'chrome120',minify:true,write:false,legalComments:'inline'
  })
  const assets=new Map([
    ['/', ['text/html',await readFile(new URL('./index.html',import.meta.url))]],
    ['/drive.js',['text/javascript',js.outputFiles[0].contents]]
  ])
  const tokens=grid.map(()=>randomBytes(24).toString('hex'))
  const sprint=new Sprint(createTrack(null,'azur'))
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    const reject=code=>res.writeHead(code).end()
    if(!privateAddress(req.socket.remoteAddress)||req.headers.host!==authority)return reject(403)
    if(req.method==='GET'&&assets.has(req.url)){
      const [type,data]=assets.get(req.url)
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8'})
      return res.end(data)
    }
    if(req.method!=='POST'||req.url!=='/input')return reject(404)
    const seat=tokens.findIndex(t=>req.headers.authorization==='Bearer '+t)
    if(seat<0||req.headers.origin!=='http://'+authority)return reject(403)
    const size=Number(req.headers['content-length'])
    if(!(size>0&&size<=256)||req.headers['content-type']!=='application/json')return reject(400)
    let data=''
    try{
      for await(const chunk of req)data+=chunk
      const packet=JSON.parse(data)
      if(packet!=='sync'){
        const {seq,buttons,ready}=packet
        if(!Number.isSafeInteger(seq)||seq<=0||!Number.isInteger(buttons)||buttons<0||buttons>31||
           typeof ready!=='boolean'||Object.keys(packet).length!==3)return reject(400)
        if(!sprint.receive(seat,packet))return reject(409)
      }
    }catch{return reject(400)}
    res.writeHead(200,{'Content-Type':'application/json'})
    // The tyre solver uses an indexed damper buffer. Preserve numeric indices.
    res.end(JSON.stringify(sprint.snapshot(seat),(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v))
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(port,ip,resolve))
  const authority=ip+':'+server.address().port
  const links=tokens.map(t=>'http://'+authority+'/#'+t)
  let last=performance.now(),owed=0
  const clock=manual?null:setInterval(()=>{
    const now=performance.now()
    owed+=Math.min(.25,(now-last)/1000)
    last=now
    while(owed>=step){sprint.advance();owed-=step}
  },4)
  server.on('close',()=>clearInterval(clock))
  return {links,sprint,server}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const game=await host({ip:process.argv[2]})
  console.log('One private link per driver. Stop with Ctrl+C.')
  game.links.forEach((url,i)=>console.log(grid[i]+' grid   '+url))
}
