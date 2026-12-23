// Render the real HUD and maps with a controlled animation clock and no WebGL.
import {readFileSync as file} from 'node:fs';
import {gameScript} from './browser-renderer.mjs';

const main=file('src/main.js','utf8').replaceAll('requestAnimationFrame(loop)','window.nextFrame=loop');
const clock=`
window.advance=(seconds=0)=>{
  do {
    const dt=Math.min(seconds,.125);
    window.nextFrame(last+1000*dt);
    seconds-=dt;
  } while(seconds>1e-8);
  return {mode,track:g?.track.id,records,settings,roadSpeed:session?.player.speed,...window.flightFrame};
};
window.currentMode=()=>mode;
window.vehicle=()=>{
  const road=mode==='drive'||mode==='pause';
  const r=road?session.race:window.gridRace;
  const d=(road?r:r.road).cars[0];
  const {speed,gear,manual,absEnabled:abs,tcEnabled:tc,pressure,frontWing,rearWing,springs,bias,stability:assist,dragFactor}=d;
  return {speed,gear,manual,abs,tc,assist,pressure,frontWing,rearWing,springs,bias,dragFactor,
    view:road?settings.view:window.flightFrame.view,clock:r.time,
    pilot:road?null:r.assist,position:d.s};
};
`;

export async function hudGame(probe=''){
  const road=`
      import {createTrack} from './track.js';
      export function createGraphics(canvas,settings){
        const track=createTrack(null,settings.venue);
        let lights;
        track.setLights=beat=>lights=beat;
        return {renderer:{domElement:canvas,getContext:()=>null},track,draw(dt,t,race,lap,menu,behind,film,pad,racingLine){
          window.drawnLine=racingLine;
          window.drawnLook=pad?.axes[2]??null;
          window.drawnRear=!!behind;
          window.roadFrame=race;
          window.drawnMenu=!!menu;
          window.drawnLights=lights;
          window.drawnView=film?.view??settings.view;
        },updateSettings(){},dispose(){}};
      }`;
  const events=`
      export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
      export function createFlightGraphics(canvas,settings){
        return {renderer:{getContext:()=>null,domElement:canvas},draw(dt,race,view,pad,behind){
          window.drawnRear=!!behind;
          if(!race.replay)window.gridRace=race;
          window.eventFrame=race;
          window.drawnView=view;
          window.flightFrame={p:{...race.player},count:race.cars.length,laps:race.totalLaps,
            view,wet:settings.wet,time:race.time,replay:!!race.replay};
        },dispose(){window.flightFrame=null}};
      }`;
  const script=await gameScript({main,probe:clock+probe,road,events});
  return file('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
    .replace('<!--style-->',()=>file('dist/index.html','utf8').match(/<style>.*?<\/style>/s)[0])
    .replace('<!--bundle-->',()=>'<script>'+script+'</script>');
}
