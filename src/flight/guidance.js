// The older game wrote assist:true even for an untouched default. Keep that
// ambiguity across unrelated saves until the road setting actually conflicts.
export function followsRoad(saved){
  if(typeof saved?.followRoad==='boolean')return saved.followRoad;
  if(saved?.assist===true)return undefined;
  if(saved?.assist===false||saved?.approach==='cues'||saved?.approach==='assist')return false;
  return true;
}

export function needsChoice(config,roadAssist){
  return config.followRoad===undefined&&config.assist&&!roadAssist;
}

export function syncGuidance(config,roadAssist){
  if(config.followRoad){
    config.assist=roadAssist;
    config.approach='manual';
  }
}

export const guidanceOptions=['Follow road','Direct','Assisted'];
export function guidanceIndex(config){
  return config.followRoad?0:config.assist?2:1;
}
export function chooseGuidance(config,index,roadAssist){
  config.followRoad=index===0;
  config.assist=index===2;
  syncGuidance(config,roadAssist);
}
export const approachLabels={manual:'Manual',cues:'Cues',assist:'Assist'};
export function drivingMode(config){
  return config.assist?'Assisted':'Direct · '+approachLabels[config.approach];
}
