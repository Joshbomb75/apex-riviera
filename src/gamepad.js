// A receiver and a plugged-in pad can both present as standard controllers.
// Compare input edges per slot, even on inactive pads. A held button on the
// old controller must never steal the next press from the player.
const directions=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
function direction({axes:[x=0,y=0]},previous){
  if(Math.max(Math.abs(x),Math.abs(y))<(previous?.34:.61))return '';
  return Math.abs(x)>Math.abs(y)?(x<0?'ArrowLeft':'ArrowRight'):(y<0?'ArrowUp':'ArrowDown');
}
export class Gamepads {
  active=null;
  devices=[];
  manual=null;
  states=new Map();
  held='';
  next=0;
  // Keep the current direction latched until the stick returns to neutral
  // or the player explicitly chooses a different direction.
  suspendRepeat(){this.next=Infinity}
  select(dir){
    const choices=[null,...this.devices.map(p=>p.key)];
    this.manual=choices[(Math.max(0,choices.indexOf(this.manual))+dir+choices.length)%choices.length];
  }
  read(devices,menu,now,nintendo){
    const states=new Map();
    this.devices=[];
    Array.from(devices).forEach((pad,i)=>{
      if(!pad||pad.connected===false||pad.mapping!=='standard')return;
      const index=pad.index??i,key=index+' '+pad.id,prior=this.states.get(key);
      const buttons=pad.buttons.map(b=>!!b.pressed);
      const stick=direction(pad,prior?.stick);
      const edges=buttons.map((v,j)=>v&&!prior?.buttons[j]);
      const active=!!(edges.some(Boolean)||stick&&stick!==prior?.stick);
      const state={pad,key,index,buttons,stick,edges,active};
      states.set(key,state);
      this.devices.push(state);
    });
    this.states=states;
    if(!states.has(this.manual))this.manual=null;
    const disconnected=this.active!==null&&!states.has(this.active);
    const current=states.get(this.active);
    const intent=(!current||menu)&&this.devices.find(d=>d.active);
    const target=states.get(this.manual)||intent||current||this.devices[0];
    this.active=target?.key??null;
    if(!target){this.held='';return {disconnected,buttons:[],edges:[]}}
    const {pad,stick,buttons,edges}=target;
    if(nintendo){
      [edges[0],edges[1],edges[2],edges[3]]=[edges[1],edges[0],edges[3],edges[2]];
    }
    const arrow=directions.find((_,i)=>buttons[i+12])||stick;
    let step='';
    if(menu&&arrow&&!disconnected&&(arrow!==this.held||now>=this.next)){
      step=arrow;
      this.next=now+(this.held===arrow?165:395);
    }
    // Carry stick state through pause, Back and controller disconnection.
    // Require release before an already-held axis can act on another menu.
    if(!menu||disconnected||edges[0]||edges[1]||edges[9])this.suspendRepeat();
    this.held=arrow;
    return {pad,buttons,edges,step,disconnected,active:target.active};
  }
}
export function instruments(nintendo){
  const names=[...(nintendo?['B','A','Y','X']:['A','B','X','Y']),'LB','RB','LT','RT','View','Start','L3','R3','↑','↓','←','→'];
  return '<aside id="padPanel"><header>Live input <b></b></header><strong></strong><div class="axes">'+
    ['Left','Right'].map((n,i)=>'<div><small>'+n+' stick</small><div class="stick"><i></i></div><small>'+(i?'RT':'LT')+' <span></span></small><div class="trigger"><i></i></div></div>').join('')+
    '</div><div class="switches">'+names.map(n=>'<em>'+n+'</em>').join('')+'</div></aside>';
}
export function monitor(node,manager,pad){
  if(!node)return;
  node.querySelector('header b').textContent=manager.devices.length+' connected';
  node.querySelector('strong').textContent=pad?'P'+(manager.states.get(manager.active).index+1)+'   /   '+pad.id:'Press a button on a controller';
  node.querySelectorAll('.axes>div').forEach((box,i)=>{
    const x=pad?.axes[2*i]||0,y=pad?.axes[2*i+1]||0,trigger=pad?.buttons[6+i]?.value||0;
    box.querySelector('.stick i').style.transform='translate('+x*196+'%,'+y*196+'%)';
    box.querySelector('.trigger i').style.transform='scaleX('+trigger+')';
    box.querySelector('span').textContent=Math.round(trigger*100)+'%';
  });
  node.querySelectorAll('em').forEach((b,i)=>b.classList.toggle('lit',!!pad?.buttons[i]?.pressed));
}
export async function pulse(pad,strength){
  if(!pad)return 'Connect a gamepad and press a button first.';
  if(!strength)return 'Set vibration to Reduced or Full to test the motors.';
  const actuator=pad.vibrationActuator;
  if(!actuator?.playEffect)return 'This controller reports no dual rumble support.';
  try{
    const result=await actuator.playEffect('dual-rumble',{duration:420,strongMagnitude:.8*strength,weakMagnitude:strength});
    return result==='preempted'?'Vibration interrupted.':'Test pulse sent to the active controller.';
  }catch{return 'Vibration unavailable on this controller or driver.'}
}
