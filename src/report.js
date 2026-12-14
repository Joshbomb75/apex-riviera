import {roadLabel} from './golden.js';
import {circuits} from './circuits.js';
import {activeProfile,graphicsBudget} from './profile.js';
import {recommend} from './benchmark.js';
export function performanceReport(stats,settings,canvas,view){
  const {width,height}=canvas;
  const {mean,low,p95,p99,worst,graph,hit60,hitches,gpuMs,gpuSamples}=stats;
  const goal=stats.goal||60;
  const max=Math.max(goal*1.2,...graph)*1.08;
  const budget=graphicsBudget(settings);
  const item=(name,val)=>'<div><small>'+name+'</small><b>'+val+'</b></div>';
  const ms=x=>x.toFixed(1)+' ms';
  const fps=x=>x.toFixed(1)+' <i>fps</i>';
  const path=graph.map((v,i)=>(i?'L':'M')+(i*20+10)+' '+(90-86*v/max).toFixed(2)).join(' ');
  const line=90-86*goal/max;
  const graphSvg='<svg viewBox="0 0 400 104" role="img" aria-label="FPS by second compared with '+goal+' FPS">'+
    '<defs><linearGradient id="trace" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#32f7ce" stop-opacity=".32"/><stop offset="1" stop-color="#32f7ce" stop-opacity=".028"/></linearGradient></defs>'+
    '<path d="M10 5V90H390 M105 5V90M200 5V90M295 5V90M390 5V90" stroke="#a4c7d42f" fill="none"/>'+
    '<path d="'+path+'V90H10Z" fill="url(#trace)"/><path d="M10 '+line+'H390" fill="none" stroke="#ffffffa1" stroke-dasharray="4 5"/>'+
    '<path d="'+path+'" stroke="#32f7ce" stroke-linejoin="round" stroke-width="2.25" fill="none"/>'+
    '<g fill="#99b6c7" font-size="10"><text x="9" y="102">0 s</text><text x="191" y="102">10 s</text><text x="370" y="102">20 s</text></g></svg>';
  const surface=settings.orbital?'Zero-g':settings.eventName&&!settings.wet?'Sunny day':roadLabel(settings);
  const name=settings.eventName||circuits.find(c=>c.id===settings.venue)?.name;
  const meta=[activeProfile(settings).name,Math.round(100*settings.scale)+'%',width+' × '+height,surface,view,name].filter(Boolean).join('　/　');
  const aa=settings.taa&&settings.quality>=2?'Temporal AA':'';
  const labels=[aa,settings.wet?Math.round(budget.reflection*100)+'% reflection':'',budget.cascade?budget.shadow+' + '+budget.cascade+' shadows':budget.shadow?budget.shadow+' shadow map':'',settings.view===0?budget.mirror+' Hz mirrors':''].filter(Boolean);
  const GPU=stats.gpu95!=null?'GPU p95　'+ms(stats.gpu95)+' / '+ms(1000/goal):'';
  const statsHtml='<div class="testmeta">'+meta+'</div>'+
    '<div class="scores">'+item('Average',fps(mean))+item('1% low',fps(low))+item('Within '+goal+' FPS budget',(stats.onTarget??hit60).toFixed(1)+'%')+'</div>'+
    '<section class="history"><aside><small>Frame rate</small><span>– –　'+goal+' fps</span></aside>'+graphSvg+'</section>'+
    '<div class="timing">'+item('95th percentile',ms(p95))+item('99th percentile',ms(p99))+
    item('Worst frame',ms(worst))+item('Over 33.3 ms',hitches+' frames')+
    item('Average GPU time',gpuSamples?ms(gpuMs):'Unavailable')+item('Frames',stats.frames)+'</div><div class="testdetails"><span>'+labels.join('　/　')+'</span><b>'+GPU+'</b></div>';
  return {statsHtml,advice:recommend(stats,settings,width,height)};
}

export function tourReport(rows,settings,canvas){
  const goal=settings.goal;
  const worst=rows.reduce((a,b)=>a.stats.p99>b.stats.p99?a:b);
  const peak=rows.reduce((a,b)=>a.stats.gpu95>b.stats.gpu95?a:b);
  const title=r=>r.name||circuits.find(c=>c.id===r.venue).name;
  const condition=r=>r.label||(r.wet?'Night rain':'Sunny day');
  const tr=r=>{
    const s=r.stats;
    const data=[title(r),condition(r),s.mean.toFixed(1),s.low.toFixed(1),
      s.gpu95==null?'—':s.gpu95.toFixed(1)+' ms',s.p99.toFixed(1)+' ms',s.hitches];
    return '<tr class="'+(s.onTarget>=95?'pass':'check')+'">'+data.map(d=>'<td>'+d+'</td>').join('')+'</tr>';
  };
  const meta=[activeProfile(settings).name,Math.round(100*settings.scale)+'%',canvas.width+' × '+canvas.height,'Cockpit',goal+' FPS target'].join('　/　');
  const statsHtml='<div class="testmeta">'+meta+'</div><table><thead><tr>'+
    ['Circuit','Conditions','Avg FPS','1% low','GPU p95','Frame p99','>33 ms'].map(s=>'<th>'+s+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(tr).join('')+'</tbody></table>';
  const sections=rows.flatMap(r=>(r.sectors||[]).map(s=>({...s,circuit:r.name})));
  const slowest=sections.sort((a,b)=>b.p99-a.p99)[0];
  const advice=slowest?'Highest section p99 at '+slowest.circuit+' / '+slowest.name+' ('+slowest.p99.toFixed(1)+' ms). Amber marks runs below 95% within budget.':rows.some(r=>r.stats.gpu95==null)?'A dash means the driver did not provide GPU timings. Amber marks runs below 95% within budget.':
    'Peak GPU p95 '+peak.stats.gpu95.toFixed(1)+' ms at '+title(peak)+' in '+condition(peak).toLowerCase()+'. '+recommend(worst.stats,settings,canvas.width,canvas.height);
  return {statsHtml,advice};
}
