import {wingPlan} from './stewards.js'
import {tyreTime,wingTime} from './damage.js'

// Match the two endplate readings to the front view from the driver's seat.
// A damaged tip folds towards the cockpit. Percentages stay readable even
// if the driver cannot distinguish the amber, red and mint colours.
function diagram(p){
  const tip=(sign,d)=>{
    const ink=d>.6?'#ff795e':d>0?'#ffca82':'#32f7ce'
    return `<g transform="translate(180 19) scale(${sign} 1) skewY(${7*d})" fill="${ink}">
      <path d="M8 1L160 9L159 20L9 13Z"/>
      <path opacity=".82" d="M9 16L159 23L159 32L11 27Z"/>
      <path opacity=".6" d="M12 30L159 35L160 43L14 40Z"/>
      <path opacity=".42" d="M14 43L152 46L144 53L16 54Z"/>
      <path d="M162 5L169 4L170 53L162 49Z"/>
      <path d="M52 11L56 11L56 48L52 48ZM123 15L126 15L126 45L123 45Z"/>
      </g>`
  }
  return `<svg aria-hidden="true" viewBox="0 0 360 111">
    <path d="M173 19Q180 6 187 19L200 90H160Z" fill="#6d8e9f" stroke="#b5d2e0" stroke-width="1.5"/>
    <path d="M179 17H181L185 90H175Z" fill="#0d1e2a"/>
    ${tip(-1,p.wingLeft)}${tip(1,p.wingRight)}
    <text x="11" y="107">L  ${Math.round(p.wingLeft*100)}%</text>
    <text x="349" y="107" text-anchor="end">R  ${Math.round(p.wingRight*100)}%</text>
  </svg>`
}

export function wingReport(s,row){
  const p=s.player,damaged=p.wingDamage>0
  const service=tyreTime+(damaged&&p.repairWing?wingTime:0)
  return '<aside class="wingReport">'+
    row('Front wing',damaged?Math.round(100*p.wingDamage)+'% damage':'Intact')+
    diagram(p)+
    (p.bent?.some(v=>v>0)?row('Suspension','Fix with tyres',true):'')+
    (damaged?row('Estimated loss','+'+s.race.wingDelta(p).toFixed(1)+' s / lap')+
      row('Repair advice',wingPlan(p,s.race),true):'')+
    row('Time in box',service.toFixed(1)+' s')+'</aside>'
}
