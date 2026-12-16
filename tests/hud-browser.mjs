// Render the real HUD and maps with a controlled animation clock and no WebGL.
import {readFileSync as file} from 'node:fs';
import {build} from 'esbuild';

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
  const bundle=await build({
    stdin:{contents:main+clock+probe,resolveDir:process.cwd()+'/src'},bundle:true,write:false,
    plugins:[{name:'headless-graphics',setup(builder){
      builder.onLoad({filter:/[\\/]src[\\/]graphics\.js$/},()=>({contents:`
        import {createTrack} from './track.js';
        export function createGraphics(canvas,settings){
          const track=createTrack(null,settings.venue);
          let lights;
          track.setLights=beat=>lights=beat;
          return {renderer:{domElement:canvas,getContext:()=>null},track,draw(dt,t,race,lap,menu,behind,film){
            window.roadFrame=race;
            window.drawnLights=lights;
            window.drawnView=film?.view??settings.view;
          },updateSettings(){},dispose(){}};
        }`}));
      builder.onLoad({filter:/[\\/](flight|orbit|dive)[\\/]render\.js$/},()=>({contents:`
        export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
        export function createFlightGraphics(canvas,settings){
          return {renderer:{getContext:()=>null,domElement:canvas},draw(dt,race,view){
            if(!race.replay)window.gridRace=race;
            window.eventFrame=race;
            window.drawnView=view;
            window.flightFrame={p:{...race.player},count:race.cars.length,laps:race.totalLaps,
              view,wet:settings.wet,time:race.time,replay:!!race.replay};
          },dispose(){window.flightFrame=null}};
        }`}));
    }}]
  });
  return file('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
    .replace('<!--style-->',()=>file('dist/index.html','utf8').match(/<style>.*?<\/style>/s)[0])
    .replace('<!--bundle-->',()=>'<script>'+bundle.outputFiles[0].text+'</script>');
}
