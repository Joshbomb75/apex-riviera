// Store physical key codes. Untrusted save data never becomes markup. Menu,
// pause and replay controls remain available after any driving reassignment.
import {readSlot} from './storage.js';
export const bindings=[
  ['Accelerate','KeyW'],['Brake','KeyS'],['Steer left','KeyA'],['Steer right','KeyD'],
  ['Shift up','KeyE'],['Shift down','KeyQ'],['Deploy energy','ShiftLeft'],['Look back','Space'],
  ['Change view','KeyC'],['Recover','KeyR'],['Pit request','KeyX'],['Tear-off','KeyV'],
  ['Driving HUD','KeyH'],['Tyre display','KeyT']
];
const standard=()=>Object.fromEntries(bindings.map(([,action])=>[action,action]));
const available=code=>typeof code==='string'&&/^(Key[A-OQ-Z]|Digit[0-9]|Numpad[0-9]|ShiftLeft|Space|Comma|Period|Slash|Minus|Equal|BracketLeft|BracketRight|Semicolon)$/.test(code);
const label=code=>({ShiftLeft:'Shift',Comma:',',Period:'.',Slash:'/',Minus:'−',Equal:'=',BracketLeft:'[',BracketRight:']',Semicolon:';'}[code]||code.replace(/^(Key|Digit)/,''));
export function pilotKeys({key=label,pilotArrows}={}){
  return {
    up:pilotArrows?'↑':key('KeyE'),down:pilotArrows?'↓':key('KeyQ'),
    left:pilotArrows?'←':key('KeyA'),right:pilotArrows?'→':key('KeyD'),
    throttle:key('KeyW'),brake:key('KeyS')
  };
}
export function pilotSummary(settings,type){
  const {up,down,left,right,throttle,brake}=pilotKeys(settings);
  return up+' / '+down+(type==='dive'?' depth':' pitch')+
    ' · '+left+' / '+right+(type==='dive'?' steer':type==='orbit'?' jets':' bank')+
    ' · '+throttle+' / '+brake+' power/brake.';
}

// Keys contain actions after remapping. Only the vertical arrows trade
// pedals for pitch. A held accelerator stays on through every transition.
export function drivingKeys(keys,arrowPitch){
  const left=keys.has('KeyA')||keys.has('ArrowLeft');
  const right=keys.has('KeyD')||keys.has('ArrowRight');
  return {
    steer:Number(right)-Number(left),
    throttle:Number(keys.has('KeyW')||!arrowPitch&&keys.has('ArrowUp')),
    brake:Number(keys.has('KeyS')||!arrowPitch&&keys.has('ArrowDown'))
  };
}
export function releaseDirections(keys,vertical=true){
  for(const key of ['KeyE','KeyQ','KeyA','KeyD','ArrowLeft','ArrowRight'])keys.delete(key);
  if(vertical){
    keys.delete('ArrowUp');
    keys.delete('ArrowDown');
  }
}
const storageKey='riviera-keys-10';
export class Keyboard {
  constructor(){
    this.map=standard();
    try{
      const saved=readSlot(localStorage,storageKey,4096);
      const codes=Object.keys(this.map).map(k=>saved?.[k]);
      if(codes.every(available)&&new Set(codes).size===codes.length)
        for(const k of Object.keys(this.map))this.map[k]=saved[k];
    }catch{}
  }
  name(action){return label(this.map[action])}
  action(code){
    if(code==='ShiftRight')code='ShiftLeft';
    for(const k in this.map)if(this.map[k]===code)return k;
    return Object.hasOwn(this.map,code)?'':code;
  }
  store(){
    try{localStorage.setItem(storageKey,JSON.stringify(this.map));return true}catch{return false}
  }
  clear(){this.map=standard();return this.store()}
  assign(action,code){
    if(code==='ShiftRight')code='ShiftLeft';
    if(!available(code))return 'Reserved key. Choose a letter, number, Shift, Space or punctuation.';
    const other=bindings.find(([,k])=>this.map[k]===code&&action!==k);
    if(other)return label(code)+' is assigned to '+other[0]+'. Choose a free key.';
    this.map[action]=code;
    return this.store()?'':'This key works for the current session. Storage is unavailable.';
  }
}
