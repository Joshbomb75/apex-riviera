import {speedText} from '../speed.js'
import {pilotSummary} from '../keyboard.js'
import {launchSpeed} from '../flight/race.js'
import {seriesReview} from '../seriesReview.js'
import {drivers,duration} from '../session.js'
import {readSlot,writeProgress} from '../storage.js'
import {syncDriver} from '../driverProfile.js'
import {drivingMode} from '../flight/guidance.js'
import {layouts} from '../flight/layout.js'
import {startTour,restoreTour,tourKey,arcTourKey,ridgeTourKey,previousTourKey,points,schedule,laps,next,standings,roadRound,score} from './series.js'

const symbols={road:'race',air:'wing',orbit:'orbit',dive:'dive'}
const tint={road:'#40f0ce',air:'#92caff',orbit:'#d8b4ff',dive:'#ffbb65'}
const pad=n=>String(n).padStart(2,'0')
const choices=['Profile','Direct','Assisted']
const header=(title,value)=>'<header><small>'+title+'</small><small>'+value+'</small></header>'
const board=(body,description,value)=>'<aside class="seasonBoard">'+body+'<footer>'+description+'<b>'+value+'</b></footer></aside>'
const stats=items=>'<section class="seasonStats">'+items.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</section>'
const totals=results=>header('Drivers',results.length+' of 7 rounds')
const cells=items=>items.map(v=>'<span>'+v+'</span>').join('')

function calendar(results,icon){
  const rows=schedule.map(({name,type,sky},i)=>{
    const active=i===results.length
    const finish=results[i]?.order.indexOf(0)
    const place=active?'Next':finish==null?'—':'P'+(finish+1)
    return '<div class="calendarEntry'+(active?' current':'')+'" style="--tone:'+tint[type]+'">'+
      '<small>'+pad(i+1)+'</small>'+icon(symbols[type])+'<b>'+name+'</b><span>'+sky+'</span><strong>'+place+'</strong></div>'
  }).join('')
  return board(header('Tour calendar','5 drivers   /   3 laps each')+rows,'Race points',points.join('　'))
}

function driversTable(results,table){
  const title='<div class="driverLine labels">'+cells(['Pos','Driver','Wins','Top 3','Gap','Pts'])+'</div>'
  const rows=table.map(({id,points,wins,places},i)=>
    '<div class="driverLine'+(id?'':' player')+'" data-id="'+id+'"><strong>'+pad(i+1)+'</strong><b>'+drivers[id]+'</b>'+
    cells([wins,places.filter(p=>p<=3).length,i?'−'+(table[0].points-points):'—'])+
    '<strong class="driverPoints">'+points+'</strong></div>').join('')
  return board(totals(results)+title+rows,'Race points',points.join('　'))
}

export function worldTour({settings,panel,row,icon,home,launchRoad,launchSpecial,storage}){
  let state=startTour(),notice=''
  const unavailable='Storage unavailable. Tour progress lasts until you close the game.'
  const tourLimit=16*1024
  const importError='Original tour could not be loaded. New progress uses a separate save.'
  // Distinguish a damaged older Tour (safe to start a separate one)
  // from a read denied at launch (a good Tour could reappear later).
  function read(db,key){
    const raw=db.getItem(key)
    try{return readSlot({getItem:()=>raw},key,tourLimit)}
    catch{return {}}
  }
  let snapshot
  try{
    const db=storage??localStorage
    const current=read(db,tourKey)
    const data=current??read(db,arcTourKey)??read(db,ridgeTourKey)??read(db,previousTourKey)
    const saved=restoreTour(data)
    if(saved)state=saved
    else if(data)notice=current?'Previous tour could not be loaded. New progress lasts until you close the game.':importError
    if(!current||saved)snapshot=JSON.stringify(current)
  }catch{notice=unavailable}
  function pilot(){
    const profile=syncDriver({},settings)
    const followProfile=state.followProfile!==false
    const assist=followProfile?profile.assist:state.assist
    const approach=followProfile?profile.approach:'manual'
    const unresolved=state.followProfile===undefined&&!profile.assist
    return {followProfile,assist,approach,unresolved}
  }
  function save(){
    // The Tour format still stores a concrete pilot choice beside the profile flag.
    if(state.followProfile)state.assist=pilot().assist
    if(snapshot===undefined)return
    let changed=false
    try{
      // The active save may have advanced since launch, even if we
      // originally loaded an older game's Tour into an empty slot.
      writeProgress(storage??localStorage,tourKey,state,tourLimit,old=>{
        changed=JSON.stringify(old)!==snapshot
        return !changed
      })
      snapshot=JSON.stringify(state)
      notice=''
    }catch{
      notice=changed?'Tour save changed. New progress here lasts until you close the game.':unavailable
    }
  }
  const leave=()=>home()
  const review=seriesReview(hub,tableMenu,archive)
  const description=()=>state.results.length+' / 7 rounds   /   '+(next(state)?.name||'Tour complete')
  function hub(index=0,message=''){
    const event=next(state),table=standings(state),results=state.results,n=results.length
    const rank=1+table.findIndex(d=>d.id===0),me=table[rank-1]
    const actions=[]
    if(event){
      const road=event.type==='road',mode=pilot()
      const gears=settings.manual?'Manual':'Automatic'
      const tip=road?'Start from P5 with '+gears+' gears. Finish the Grand Prix to bank points.':
        gears+' gears on road · '+drivingMode(mode)+'. '+(event.type==='dive'?
          'Paddles control depth until land.':
          event.type==='orbit'?'Climb into the bend, then descend and line up to dock.':
          'Reach '+speedText(launchSpeed,settings,Math.ceil)+' for takeoff. Clear every gate.')+
          ' '+pilotSummary(settings,event.type)
      const conflict='Your old tour saved Assisted. Choose Profile for Direct or keep Assisted for this tour.'
      actions.push(['Start round',launch,'go',undefined,message||notice||(!road&&mode.unresolved?conflict:tip)])
      if(!road){
        const choice=mode.unresolved?-1:mode.followProfile?0:mode.assist?2:1
        actions.push(['Guidance',dir=>{
          const selected=choice===-1?(dir<0?2:0):(choice+dir+choices.length)%choices.length
          state.followProfile=selected===0
          state.assist=selected===2
          save()
          hub(1)
        },null,choices[choice]??'Choose',notice||(mode.unresolved?conflict:mode.followProfile?
          'Using your driver profile. '+drivingMode(mode)+'. Choose Direct or Assisted for this tour only.':
          'Tour only. '+drivingMode(mode)+'. Select Profile to follow your usual guidance and approach.')])
      }
    }
    if(n){
      actions.push(['Standings',()=>tableMenu(),'trophy',undefined,(!event&&(message||notice))||'Review every driver’s points, wins and podiums.'],
        ['Round results',()=>archive(n-1),'time',undefined,'Compare the finishing order and points for each Grand Prix.'],
        ['New tour',confirm,'retry',undefined,'Start over at Port Azur. Your road championship and best times stay saved.'])
    }
    actions.push(['Main menu',leave,'back',undefined,'Return to the main menu. The next round waits for you.'])
    if(typeof index==='string')index=actions.findIndex(item=>item[0]===index)
    const sub=event?'Round '+pad(n+1)+' of 07   /   '+event.name:'Riviera World Tour   /   Final results'
    const hero=event?'':'<div class="seasonWinner">'+icon('trophy')+'<div><small>World champion</small><b>'+drivers[table[0].id]+'</b></div><strong>'+table[0].points+' pts</strong></div>'
    panel('worldTour',event?'World Tour':rank===1?'Champion':'Tour complete',sub,actions,
      calendar(results,icon)+hero+stats([['Rank',n?'P'+rank:'—'],['Points',me.points],['Podiums',me.places.filter(p=>p<=3).length]]),'',index)
  }
  function tableMenu(back){
    const table=standings(state),rank=table.findIndex(d=>d.id===0),me=table[rank]
    panel('worldTable','Standings','Riviera World Tour',review.table(state.results.length,back),
      driversTable(state.results,table)+
      row('Best finish','P'+Math.min(...me.places),true)+row('Points left',(schedule.length-state.results.length)*points[0]),
      'Ties go to the driver with more wins, then more second places and so on. The latest finish breaks a remaining tie.')
  }
  function archive(i,back,focus=0){
    const n=state.results.length,r=state.results[i],event=schedule[i],place=r.order.indexOf(0)
    const body=header('Round '+pad(i+1),event.sky)+
      '<div class="resultLine labels">'+cells(['Pos','Driver','Time','Pts'])+'</div>'+
      r.order.map((id,index)=>'<div class="resultLine'+(id?'':' player')+'">'+
        '<strong>'+pad(index+1)+'</strong><b>'+drivers[id]+'</b><span>'+(r.times[id]?duration(r.times[id]):'On track')+
        '</span><strong>'+points[index]+'</strong></div>').join('')
    const layout=layouts[event.course]
    const label=!layout?'Results':r.layout?layout.name+' layout':'Original layout'
    panel('worldArchive',event.name,'Riviera World Tour   /   '+label,review.rounds(i,n,back),
      board(body,r.penalty?'Raw '+duration(r.times[0]-r.penalty)+' · +'+r.penalty+' s':r.assist==null?'Road':drivingMode({approach:'manual',...r}),'3 laps')+
      stats([['Finish','P'+(place+1)],[r.penalty?'Adjusted':'Time',duration(r.times[0])],['Points','+'+points[place]]]),
      (n>1?'Use left and right to review races. ':'')+'Times include penalties. Drivers listed as “On track” are ranked by progress.',focus)
  }
  function confirm(){
    panel('worldReset','Start over?','Riviera World Tour',[
      ['Keep tour',()=>hub('New tour'),'back'],['Replace tour',()=>{state=startTour();save();hub()},'retry']
    ],'','Replace this tour and its results? Your championship, cup and ghosts are separate.')
  }
  function record(n,race,classification){
    if(!score(state,n,race,classification))return 'Round not recorded. Return to the tour to retry.'
    save()
    return '+'+points[race.position-1]+' pts   /   '+(notice||'Round '+(n+1)+' of 7 saved')
  }
  function launch(){
    const event=next(state),n=state.results.length
    if(event.type==='road'){launchRoad(event);return}
    const {course,wet}=event
    const {assist,approach,followProfile,unresolved}=pilot()
    if(unresolved){hub(1);return}
    launchSpecial(event.type,{course,wet,laps,assist,approach,followProfile,solo:false},
      (race,classification)=>record(n,race,classification),message=>hub(0,message))
  }
  function roadResult(s){
    if(!s.tourReceipt)s.tourReceipt=record(s.worldRound,s)
  }
  return {hub,description,roadRace:track=>roadRound(state,track),roadResult}
}
