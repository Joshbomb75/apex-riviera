// Four readings of exactly the same two drives. Nothing here sets a route,
// unlock, lap time or driving aid. Each optional reading has its own save.
const readings=[
  [
    'Three turns to the flag.',
    '930 m · First place','930 m · Second place',
    'One lap · First place','One lap · Second place'
  ],
  [
    'Three turns. Set up the last right.',
    'I knew I should’ve kept that note.','Keep my note. Another left, another right.',
    'Now I’m taking notes from you.','I won. I’d still like your notes.'
  ],
  [
    'Second chalks the winner’s name on our board.',
    'I wrote yours big. Hope Dad sees it from the boat.','Bigger, please. Dad’s on the blue boat.',
    'Pass the chalk. I’ll need a ladder.','Big letters, please. I’ll hold the ladder.'
  ],
  [
    'Lou · We race shirt buttons at breakfast. I’m you.',
    'My sister Jo plays Marchi. I get to beat her.','My sister Jo plays Marchi. She’ll be unbearable.',
    'Move the jam, Lou. Your victory lap.','Move the jam, Lou. My victory lap.'
  ]
]

export function campaignWriting(fragment=''){
  const index=['#reading-a','#reading-b','#reading-c','#reading-d'].indexOf(fragment)
  const reading=index<0?1:index
  const lines=readings[reading]
  const control='Race control'
  function reply(result,mountain,valid){
    if(!valid)return {speaker:control,message:'No classification. No progress recorded.'}
    if(result==='pending')return {speaker:control,message:'Your time is in. Waiting for the other car.'}
    if(result!=='win'&&result!=='loss')
      return {speaker:control,message:'Your time is in. The other time is unavailable.'}
    if(index<0)return {speaker:control,message:result==='win'?
      'Take that pace into the mountains.':'Race again or take on a full lap at Col du Vent.'}
    const speaker=reading===0?control:reading===3?
      (mountain?'Jo · Red express':'Lou · Water taxi'):'F. Marchi'
    return {speaker,message:lines[(mountain?3:1)+Number(result==='loss')]}
  }
  return {index,opening:lines[0],reply}
}
