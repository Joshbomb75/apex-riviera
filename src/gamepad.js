// A receiver and a plugged-in pad can both present as standard controllers.
// Compare input edges per slot, even on inactive pads. A held button on the
// old controller must never steal the next press from the player.
const directions=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
export const repeatDelay=395,repeatInterval=165;
function direction({axes:[x=0,y=0]},previous){
  if(Math.max(Math.abs(x),Math.abs(y))<(previous?.34:.61))return '';
  // Don't oscillate between moving a row and changing its value when
  // the stick crosses a diagonal. Reverse on the first opposite sample.
  if(previous){
    const vertical=previous==='ArrowUp'||previous==='ArrowDown';
    const along=vertical?y:x,cross=vertical?x:y;
    if(Math.abs(cross)<.61||Math.abs(cross)<Math.abs(along)+.18){
      if(Math.abs(along)<.34)return '';
      return vertical?(y<0?'ArrowUp':'ArrowDown'):(x<0?'ArrowLeft':'ArrowRight');
    }
  }
  return Math.abs(x)>Math.abs(y)?(x<0?'ArrowLeft':'ArrowRight'):(y<0?'ArrowUp':'ArrowDown');
}
export class Gamepads {
  active=null;
  devices=[];
  manual=null;
  states=new Map();
  next=0;
  // Keep the current direction latched until the stick returns to neutral
  // or the player explicitly chooses a different direction.
  suspendRepeat(){this.next=Infinity}
  // After a gap in polling, sample levels again without changing the
  // selected device or missing a disconnect while we were away.
  resetEdges(){
    this.states.clear();
    this.suspendRepeat();
  }
  select(dir){
    const choices=[null,...this.devices.map(p=>p.key)];
    this.manual=choices[(Math.max(0,choices.indexOf(this.manual))+dir+choices.length)%choices.length];
  }
  read(devices,menu,now,nintendo){
    const previous=this.states,states=new Map();
    this.devices=[];
    Array.from(devices).forEach((pad,i)=>{
      if(!pad||pad.connected===false||pad.mapping!=='standard')return;
      const index=pad.index??i,key=index+' '+pad.id,prior=this.states.get(key);
      const buttons=pad.buttons.map(b=>!!b.pressed);
      const stick=direction(pad,prior?.stick);
      // A newly connected pad reports levels, not presses. Sample all
      // devices, including inactive ones, before routing any fresh input.
      const edges=buttons.map((v,j)=>!!prior&&v&&!prior.buttons[j]);
      const dpad=directions.find((_,i)=>buttons[i+12]);
      const arrow=dpad||stick;
      const moved=!!(prior&&arrow&&arrow!==prior.arrow);
      const active=edges.some(Boolean)||moved;
      const state={pad,key,index,buttons,stick,arrow,edges,active,moved};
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
    if(!target)return {disconnected,buttons:[],edges:[]};
    const {pad,arrow,buttons,edges,moved}=target;
    // A wired controller and its receiver can report the same press a
    // poll apart. An overlap is not a fresh Select or Back.
    if(menu&&target!==current&&!this.manual){
      for(const state of previous.values()){
        for(const b of [0,1,2,3,9])if(state.buttons[b])edges[b]=false;
      }
    }
    if(nintendo){
      [edges[0],edges[1],edges[2],edges[3]]=[edges[1],edges[0],edges[3],edges[2]];
    }
    let step='';
    if(target!==current)this.suspendRepeat();
    if(menu&&arrow&&!disconnected&&(moved||now>=this.next)){
      step=arrow;
      this.next=now+(moved?repeatDelay:repeatInterval);
    }
    // Carry stick state through pause, Back and controller disconnection.
    // Require release before an already-held axis can act on another menu.
    if(!menu||disconnected||edges[0]||edges[1]||edges[9])this.suspendRepeat();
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
