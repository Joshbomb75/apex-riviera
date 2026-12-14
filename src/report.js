import {activeProfile} from './profile.js';
import {recommend} from './benchmark.js';
export function performanceReport(stats,settings,canvas,view){
  const {width,height}=canvas;
  const {mean,low,p95,p99,worst,graph,hit60,hitches,gpuMs,gpuSamples}=stats;
  const max=Math.max(80,...graph)*1.08;
  const item=(name,val)=>'<div><small>'+name+'</small><b>'+val+'</b></div>';
  const ms=x=>x.toFixed(1)+' ms';
  const fps=x=>x.toFixed(1)+' <i>fps</i>';
  const path=graph.map((v,i)=>(i?'L':'M')+(i*20+10)+' '+(90-86*v/max).toFixed(2)).join(' ');
  const line=90-86*60/max;
  const graphSvg='<svg viewBox="0 0 400 104" role="img" aria-label="FPS by second compared with 60 FPS">'+
    '<defs><linearGradient id="trace" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#32f7ce" stop-opacity=".32"/><stop offset="1" stop-color="#32f7ce" stop-opacity=".028"/></linearGradient></defs>'+
    '<path d="M10 5V90H390 M105 5V90M200 5V90M295 5V90M390 5V90" stroke="#a4c7d42f" fill="none"/>'+
    '<path d="'+path+'V90H10Z" fill="url(#trace)"/><path d="M10 '+line+'H390" fill="none" stroke="#ffffffa1" stroke-dasharray="4 5"/>'+
    '<path d="'+path+'" stroke="#32f7ce" stroke-linejoin="round" stroke-width="2.25" fill="none"/>'+
    '<g fill="#99b6c7" font-size="10"><text x="9" y="102">0 s</text><text x="191" y="102">10 s</text><text x="370" y="102">20 s</text></g></svg>';
  const surface=settings.wet?'Night rain':'Sunny day';
  const meta=[activeProfile(settings).name,Math.round(100*settings.scale)+'%',width+' × '+height,surface,view].join('　/　');
  const statsHtml='<div class="testmeta">'+meta+'</div>'+
    '<div class="scores">'+item('Average',fps(mean))+item('1% low',fps(low))+item('Within 60 FPS budget',hit60.toFixed(1)+'%')+'</div>'+
    '<section class="history"><aside><small>Frame rate</small><span>– –　60 fps</span></aside>'+graphSvg+'</section>'+
    '<div class="timing">'+item('95th percentile',ms(p95))+item('99th percentile',ms(p99))+
    item('Worst frame',ms(worst))+item('Over 33.3 ms',hitches+' frames')+
    item('GPU time',gpuSamples?ms(gpuMs):'Unavailable')+item('Frames',stats.frames)+'</div>';
  return {statsHtml,advice:recommend(stats,settings,width,height)};
}
