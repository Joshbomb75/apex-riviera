import {Benchmark, recommend} from '../benchmark.js'
import {presetName} from '../profile.js'

// Allow a slow machine to finish a full lap. A stuck driver or a stalled
// frame clock must still have an independent way to end the sample.
const maxSeconds=300,maxCallbacks=120000,maxIdleSeconds=20

// A lap ends at the timing line rather than a fixed number of seconds.
// Each section keeps its own asynchronous GPU queries. A delayed result
// always belongs to the section where the renderer submitted the draw.
class Sector extends Benchmark {
  constructor(gl,goal,name) {
    super(gl,goal)
    this.name=name
    this.elapsed=2 // Warm up once per lap, never at a section boundary.
  }
  get done(){ return false }
}

export class LapTest {
  constructor(gl,goal,route,labels) {
    this.route=route
    this.elapsed=0
    this.callbacks=0
    this.furthest=-Infinity
    this.movedAt=0
    this.incomplete=''
    this.disposed=false
    this.sections=labels.map(name=>new Sector(gl,goal,name))
    this.edges=[route.launch+85,route.landing-150,route.landing+210]
    this.active=null
  }
  abort(reason) {
    this.incomplete='Test incomplete. '+reason+' Please retry.'
    this.dispose()
    return true
  }
  update(delta,race) {
    if(this.disposed)return true
    if(++this.callbacks>maxCallbacks)return this.abort('Frame limit reached.')
    if(!Number.isFinite(delta)||delta<0)return false
    this.elapsed+=delta
    if(this.elapsed>maxSeconds)return this.abort('Time limit reached.')
    // Ignore wheel jitter and repeated resets to the same checkpoint.
    if(race.player.s>=this.furthest+1){
      this.furthest=race.player.s
      this.movedAt=this.elapsed
    }else if(this.elapsed-this.movedAt>=maxIdleSeconds)return this.abort('The car stopped advancing.')
    // The callback closes the interval for the *previous* draw.
    this.active?.update(delta)
    for(const s of this.sections)if(s!==this.active)s.timer.poll()
    return race.finishTime!==null
  }
  get ready(){return this.elapsed>=2}
  beginFrame(race){
    if(!this.ready||this.disposed)return
    const s=race.player.s
    this.active=this.sections[this.edges.filter(d=>s>=d).length]
    this.active.beginFrame()
  }
  endFrame(){this.active?.endFrame()}
  status(race) {
    if(!this.ready)return 'Warming up'
    const progress=Math.max(0,Math.min(100,Math.floor(100*race.player.s/this.route.length)))
    return 'Full lap   /   '+(this.active?.name||this.sections[0].name)+'   /   '+progress+'%'
  }
  result(){
    if(this.disposed)return null
    const total=new Sector(null,this.sections[0].goal,'Full lap')
    for(const s of this.sections){
      for(const frame of s.intervals)total.intervals.push(frame)
      for(const ms of s.timer.samples)total.timer.samples.push(ms)
      total.timer.sum+=s.timer.sum
      total.timer.count+=s.timer.count
    }
    return [...this.sections,total].map(s=>({name:s.name,...s.result()}))
  }
  dispose(){
    this.disposed=true
    this.active=null
    for(const s of this.sections){
      s.dispose()
      s.intervals.length=s.timer.samples.length=0
    }
  }
}

export function lapReport(rows,settings,canvas,conditions,view) {
  const meta=[presetName(settings),Math.round(settings.scale*100)+'%',canvas.width+' × '+canvas.height,conditions,view,settings.eventName].join('　/　')
  const total=rows.at(-1)
  const data=rows.map(s=>{
    const cols=[s.name,s.seconds.toFixed(1)+' s',s.mean.toFixed(1),s.low.toFixed(1),
      s.gpu95==null?'—':s.gpu95.toFixed(1)+' ms',s.p99.toFixed(1)+' ms',s.hitches]
    return '<tr class="'+(s.onTarget>=95?'pass':'check')+'">'+cols.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
  })
  const statsHtml='<div class="testmeta">'+meta+'</div><table><thead><tr>'+
    ['Section','Time','Avg FPS','1% low','GPU p95','Frame p99','>33 ms'].map(s=>'<th>'+s+'</th>').join('')+
    '</tr></thead><tbody>'+data.join('')+'</tbody></table>'
  const slow=rows.slice(0,-1).reduce((a,b)=>a.p99>b.p99?a:b)
  const advice='Highest frame p99 in '+slow.name+'. '+recommend(total,settings,canvas.width,canvas.height)+
    (rows.some(s=>s.gpu95==null)?' A dash means GPU timing was unavailable.':'')
  return {statsHtml,advice}
}
