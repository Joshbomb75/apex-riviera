// The qualifying grid changes at the end of an attempt. Practice and
// Time trial can already have banked a best lap before this pause.
function consequences(s,special,trial){
  if(special&&trial)return ['time trial','You’ll lose this attempt.','You keep your saved best times.'];
  if(s.stage==='qualifying')return ['qualifying','This attempt won’t count.',
    'Your starting grid stays the same.'];
  if(s.stage==='practice')return ['practice','You’ll lose the current lap.',
    s.round!=null?'You keep your practice best and starting grid.':'You keep your best lap and starting grid.'];
  if(!special&&s.solo)return ['time trial','You’ll lose the current lap.',
    'Only previously saved times and ghosts are kept.'];
  if(s.stage==='world'||s.tourRound||s.stage==='cup'||s.round!=null){
    return ['race','You’ll lose your progress and score no points.',
      s.round!=null?'You keep your starting grid and earlier points.':'You keep points from earlier rounds.'];
  }
  return ['race','You’ll lose your progress in this race.',
    s.stage==='race'?'You keep your starting grid and saved best lap.':
      special?'You keep your saved best times.':'You keep your best lap.'];
}

export function leaveRace(panel,[label,leave],{session:s,special,stay,warning}){
  const destination=label==='Leave race'?'Race setup':label;
  const [subject,lost,kept]=consequences(s,special,warning);
  const series=s.stage==='world'||s.tourRound?'World Tour':s.stage==='cup'?'Riviera Cup':
    s.round!=null?'Championship · Round '+(s.round+1):s.stage?'Race weekend':null;
  const lap='Lap '+s.lap+(subject==='race'?' of '+s.totalLaps:'');
  const title=(warning?.restart?'Restart ':'Leave ')+subject+'?';
  const action=warning?.restart?'Restart':'Leave for '+destination;
  const restart=warning?.workshop?' Start a fresh attempt after setup.':'';
  const message=warning?.best?'<strong>Unsaved best: '+warning.best+'</strong>You’ll lose this time. Finish both flying laps to try to save it.':
    '<strong>'+lost+'</strong> '+kept+restart;
  panel('leaveRace',title,['Paused',series,lap].filter(Boolean).join('   /   '),[
    ['Stay',stay,'back'],[action,()=>leave(),warning?.restart?'retry':'exit']
  ],message);
  for(const button of document.querySelectorAll('#choices button')){
    button.setAttribute('aria-describedby','heading subtitle extra');
  }
}
