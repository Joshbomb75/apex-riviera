// Shared private HTTP surface for direct drivers and the optional relay.
import {createServer} from 'node:http'
import {isIPv4} from 'node:net'
import {networkInterfaces} from 'node:os'
import {randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

export const secret=()=>randomBytes(24).toString('hex')

export function privateAddress(ip){
  if(!isIPv4(ip))return false
  const [a,b]=ip.split('.').map(Number)
  return a===10||a===192&&b===168||a===172&&b>=16&&b<=31||ip==='127.0.0.1'
}

export function validInput(packet){
  if(packet==='sync')return true
  if(!packet||typeof packet!=='object')return false
  const {seq,buttons,ready}=packet
  return Number.isSafeInteger(seq)&&seq>0&&Number.isInteger(buttons)&&buttons>=0&&buttons<=31&&
    typeof ready==='boolean'&&Object.keys(packet).length===3
}

// The tyre solver uses an indexed damper buffer. Preserve numeric indices.
export const encode=body=>JSON.stringify(body,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v)

export function respond(res,status,body){
  res.writeHead(status,{'Content-Type':'application/json'})
  res.end(encode(body))
}

export async function listen({ip,port,tokens,input,relay}){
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
    const fromHost=relay&&req.url==='/poll'
    if(req.method!=='POST'||(!fromHost&&req.url!=='/input'))return reject(404)
    const seat=tokens.findIndex(t=>req.headers.authorization==='Bearer '+t)
    if(fromHost){
      if(req.headers.origin||req.headers.authorization!=='Bearer '+relay.key)return reject(403)
    }else if(seat<0||req.headers.origin!=='http://'+authority)return reject(403)
    const size=Number(req.headers['content-length'])
    if(!(size>0&&size<=(fromHost?32768:256))||req.headers['content-type']!=='application/json')return reject(400)
    let data=''
    try{
      for await(const chunk of req)data+=chunk
      const packet=JSON.parse(data)
      if(fromHost)return relay.poll(res,packet)
      if(!validInput(packet))return reject(400)
      res.setHeader('X-Riviera-Route',relay?'relay':'direct')
      input(res,packet,seat)
    }catch{return reject(400)}
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(port,ip,resolve))
  const authority=ip+':'+server.address().port
  return {server,origin:'http://'+authority}
}
