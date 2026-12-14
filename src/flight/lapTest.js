import {Benchmark, recommend} from '../benchmark.js'
import {activeProfile} from '../profile.js'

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
    this.sections=labels.map(name=>new Sector(gl,goal,name))
    this.edges=[route.launch+85,route.landing-150,route.landing+210]
    this.active=null
  }
  update(delta,race) {
    if(!Number.isFinite(delta)||delta<0)return false
    // The callback closes the interval for the *previous* draw.
    this.active?.update(delta)
    for(const s of this.sections)if(s!==this.active)s.timer.poll()
    if(race.finishTime!==null)return true
    this.elapsed+=delta
    return false
  }
  get ready(){return this.elapsed>=2}
  beginFrame(race){
    if(!this.ready)return
    const s=race.player.s
    this.active=this.sections[this.edges.filter(d=>s>=d).length]
    this.active.beginFrame()
  }
  endFrame(){this.active?.endFrame()}
  status(race) {
    if(!this.ready)return 'Warming up'
    const progress=Math.min(100,Math.floor(100*race.player.s/this.route.length))
    return 'Full lap   /   '+(this.active?.name||this.sections[0].name)+'   /   '+progress+'%'
  }
  result(){
    const total=new Sector(null,this.sections[0].goal,'Full lap')
    for(const s of this.sections){
      total.intervals.push(...s.intervals)
      total.timer.samples.push(...s.timer.samples)
      total.timer.sum+=s.timer.sum
      total.timer.count+=s.timer.count
    }
    return [...this.sections,total].map(s=>({name:s.name,...s.result()}))
  }
  dispose(){for(const s of this.sections)s.dispose()}
}

export function lapReport(rows,settings,canvas,conditions,view) {
  const meta=[activeProfile(settings).name,Math.round(settings.scale*100)+'%',canvas.width+' × '+canvas.height,conditions,view,settings.eventName].join('　/　')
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
