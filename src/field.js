// A field always counts the player. Only the road physics constructor
// wants a count of rivals. Trials, weekends and series have their own rules.
export const roadFields=Object.freeze([2,3,4,5,6,7]);
export const eventFields=Object.freeze([1,2,3,4,5]);

// Saves and callers from before 4.11.4 only know Solo or the full grid.
export function eventSize({cars,solo}){
  return eventFields.includes(cars)?cars:solo===true?1:5;
}

export function fieldLabel(cars){
  return cars===1?'Solo':cars+' cars · '+(cars-1)+(cars===2?' rival':' rivals');
}

export function fieldItem(fields,cars,onChange){
  const step=dir=>onChange(fields[(fields.indexOf(cars)+dir+fields.length)%fields.length]);
  const help=fields===roadFields?
    'Grand Prix only. Your car counts towards the total. Sessions use a seven-car race grid.':
    'Your car counts towards the total. Each field has its own best time.';
  return ['Field',step,null,fieldLabel(cars),help];
}
