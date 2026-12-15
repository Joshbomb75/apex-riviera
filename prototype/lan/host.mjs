import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {createTrack} from '../../src/track.js'
import {step} from '../../src/session.js'
import {grid,Sprint} from './sprint.mjs'
import {encode,listen,privateAddress,respond,secret,validInput} from './private.mjs'

async function connect(link,race,signal){
  const {origin,hostname,hash}=new URL(link)
  if(!privateAddress(hostname)||!origin.startsWith('http://')||!/^#[a-f0-9]{48}$/.test(hash)||link!==origin+'/'+hash){
    throw Error('Use the private host key printed by the relay.')
  }
  async function poll(reply){
    const response=await fetch(origin+'/poll',{
      method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(4000)]),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+hash.slice(1)},
      body:encode(reply)
    })
    if(!response.ok)throw Error('Relay refused connection ('+response.status+'). Restart the relay for a new race.')
    return response.json()
  }
  const invite=secret()
  if(await poll({invite})!=='bound')throw Error('Relay did not confirm the invitation.')
  async function serve(){
    let reply='listen'
    while(!signal.aborted){
      try{
        const message=await poll(reply)
        // A relay invitation can drive only the guest. Recheck all inputs
        // at the host even if the relay already accepted them.
        reply=message==='idle'?'listen':{id:message.id,...race(1,message.packet)}
      }catch{
        if(signal.aborted)return
        reply='listen'
        await delay(250)
      }
    }
  }
  serve()
  return origin+'/#'+invite
}

export async function host({ip='127.0.0.1',port=3019,manual=false,relay}={}){
  const tokens=grid.map(secret)
  const sprint=new Sprint(createTrack(null,'azur'))
  function race(seat,packet){
    if(!validInput(packet))return {status:400}
    if(packet!=='sync'&&!sprint.receive(seat,packet))return {status:409}
    return {status:200,body:sprint.snapshot(seat)}
  }
  function input(res,packet,seat){
    const {status,body}=race(seat,packet)
    respond(res,status,body)
  }
  const {server,origin}=await listen({ip,port,tokens,input})
  const links=tokens.map(t=>origin+'/#'+t)
  const stop=new AbortController()
  server.on('close',()=>stop.abort())
  let invite
  if(relay){
    try{invite=await connect(relay,race,stop.signal)}
    catch(error){server.close();throw error}
  }
  let last=performance.now(),owed=0
  const clock=manual?null:setInterval(()=>{
    const now=performance.now()
    owed+=Math.min(.25,(now-last)/1000)
    last=now
    while(owed>=step){sprint.advance();owed-=step}
  },4)
  server.on('close',()=>clearInterval(clock))
  return {links,sprint,server,invite}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const game=await host({ip:process.argv[2],relay:process.env.RIVIERA_RELAY})
  console.log('One private link per driver. Stop with Ctrl+C.')
  game.links.forEach((url,i)=>console.log(grid[i]+' grid   '+url))
  if(game.invite)console.log('Right grid via relay   '+game.invite)
}
