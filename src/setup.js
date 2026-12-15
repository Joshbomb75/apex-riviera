import {roadLabel} from './golden.js';
import {getChassis} from './constructor.js';
import {circuits} from './circuits.js';
// These values are also the neutral reference in the dynamics model.
export const baseline={frontWing:5,rearWing:5,bias:61,springs:5,pressure:23};
const values=(start,stop)=>Array.from({length:stop-start+1},(_,i)=>i+start);
export const tuning=[
  ['Front wing','frontWing',values(1,9),'','More front load helps turn-in at speed. Too much can make the rear unstable.'],
  ['Rear wing','rearWing',values(1,9),'','Higher settings plant the rear in fast corners and cost speed on the straights.'],
  ['Front brake bias','bias',values(54,66),'%','Move braking forward for stability or rearward if the fronts lock first.'],
  ['Spring stiffness','springs',values(1,9),'','Softer springs absorb kerbs. Stiffer springs resist bottoming under downforce.'],
  ['Cold tyre pressure','pressure',values(20,26),' psi','Lower pressures build heat faster. Start at 23 psi and watch tyre temperatures.']
];
// A position on each adjustment range, not an estimate of lap time.
export function setupSheet(s,context){
  const lines=tuning.map(([name,k,values,unit])=>{
    const i=values.indexOf(s[k]),neutral=values.indexOf(baseline[k]);
    const ticks=values.map((v,j)=>'<i class="'+(j===neutral?'neutral ':'')+(j===i?'chosen':'')+'"></i>').join('');
    return '<div class="setting"><span>'+name+'</span><b>'+s[k]+unit+'</b><div>'+ticks+'</div></div>';
  });
  return '<aside id="sheet"><small>'+getChassis(s.chassis).code+'　 /　 SETUP SHEET</small><strong>'+(context?.name??(circuits.find(c=>c.id===s.venue)||circuits[0]).name)+'</strong>'+
    '<span>'+(context?.conditions??roadLabel(s))+(context?.special?'':s.wet?'　 •　 Wet tyres':'　 •　 Slicks')+'</span>'+
    lines.join('')+'<footer><i></i> Standard　　<i></i> Selected</footer></aside>';
}
