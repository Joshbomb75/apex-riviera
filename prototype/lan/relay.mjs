// One trusted relay per sprint. Both PCs initiate outbound requests.
// No caller can supply a destination for the relay to contact.
import {pathToFileURL} from 'node:url'
import {listen,respond,secret} from './private.mjs'

export async function relay({ip='127.0.0.1',port=3020}={}){
  const key=secret(),tokens=[]
  let waiting=null,driver=null,id=0

  // The host holds one request open. Its next poll returns the answer to
  // the previous input. Never queue old controls during a disconnection.
  function poll(res,reply){
    if(reply?.invite){
      if(tokens.length)return respond(res,409)
      if(typeof reply.invite!=='string'||!/^[a-f0-9]{48}$/.test(reply.invite)||reply.invite===key)return respond(res,400)
      tokens.push(reply.invite)
      return respond(res,200,'bound')
    }
    if(!tokens.length||waiting)return respond(res,409)
    if(reply!=='listen'){
      if(!Number.isSafeInteger(reply?.id)||![200,400,409].includes(reply.status))return respond(res,400)
      if(driver&&reply.id===id){
        respond(driver,reply.status,reply.body)
        driver=null
      }
    }
    waiting=res
    const idle=setTimeout(()=>{
      if(waiting===res){
        waiting=null
        respond(res,200,'idle')
      }
    },2000)
    res.on('close',()=>{
      clearTimeout(idle)
      if(waiting===res)waiting=null
    })
  }

  function input(res,packet){
    if(!waiting||driver)return respond(res,503)
    driver=res
    respond(waiting,200,{id:++id,packet})
    waiting=null
    const timeout=setTimeout(()=>{
      if(driver===res){
        driver=null
        respond(res,504)
      }
    },1200)
    res.on('close',()=>{
      clearTimeout(timeout)
      if(driver===res)driver=null
    })
  }

  const {server,origin}=await listen({ip,port,tokens,input,relay:{key,poll}})
  return {server,link:origin+'/#'+key}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const trial=await relay({ip:process.argv[2]})
  console.log('Set RIVIERA_RELAY for the host only. Restart this relay for every rematch.')
  console.log(trial.link)
}
