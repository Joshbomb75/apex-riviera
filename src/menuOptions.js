const paths={
  campaign:'M3 19V5l6-2 6 2 6-2v14l-6 2-6-2-6 2Z M9 3v14 M15 5v14',
  garage:'M2 21V8L12 2L22 8V21H2 M6 21V10H18V21 M6 14H18 M6 17H18',
  trophy:'M6 3H18V8Q18 16 12 16Q6 16 6 8Z M6 5H2Q2 12 7 12 M18 5H22Q22 12 17 12 M12 16V21M7 21H17',
  audio:'M3 9H7L12 5V19L7 15H3Z M16 8Q20 12 16 16 M19 5Q26 12 19 19',
  camera:'M3 7H7L9 4H15L17 7H21V20H3Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  display:'M2 4H22V17H2Z M12 17V21M7 21H17',
  rain:'M6 15a4 4 0 1 1 .6-8A6 6 0 0 1 18 9a3.3 3.3 0 0 1 .5 6M10 13L7 20M15 13L12 20M19 18L18 21',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1V4M12 20V23M1 12H4M20 12H23M4 4L6 6M18 18L20 20M4 20L6 18M18 6L20 4',
  film:'M2 4H22V20H2ZM10 8L16 12L10 16Z',
  save:'M12 2V16M6 10L12 16L18 10M3 15V21H21V15',
  gauge:'M3 18A10 10 0 1 1 21 18H3 M12 15L17 9 M6 12L7 13 M11 7V9',
  dive:'M2 5Q4 3 7 5T12 5T17 5T22 5 M10 13V9H14 M2 12L6 14Q8 12 14 12Q20 12 22 16Q20 20 14 20Q8 20 6 18L2 20Z',
  orbit:'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0 M5 12Q-2 18 3 19Q9 20 19 12Q27 4 16 7 M16 3h4 M18 1v4',
  wing:'M11 4L12 2L13 4L14 9L22 14V16L14 14L13 19L16 21V22L12 21L8 22V21L11 19L10 14L2 16V14L10 9Z',
  race:'M4 22V3 Q8 0 13 3T22 3V14Q17 17 13 14T4 14 M4 8Q8 5 13 8T22 8 M10 2V13 M16 4V15',
  time:'M9 2H15 M12 2V5 M18 7L20 5 M12 13L15 10 M12 5a8 8 0 1 0 .01 0',
  tune:'M3 6H7 M11 6H21 M3 12H13 M17 12H21 M3 18H7 M11 18H21 M9 4v4 M15 10v4 M9 16v4',
  exit:'M11 4H4V20H11 M9 12H21 M16 7L21 12L16 17',
  go:'M7 4L19 12L7 20Z',next:'M9 5L16 12L9 19',
  back:'M20 12H4 M10 6L4 12L10 18',
  retry:'M4 10A8 8 0 1 1 5 17 M4 4V10H10',
  help:'M12 2a10 10 0 1 0 .01 0 M9 9Q9 6 12 6T15 9Q15 11 12 12V14 M12 17v.3'
};
export const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';

export function buttonLabel(button,name,art,value){
  // Only the built-in icons are markup. Keep labels and option values as text.
  button.innerHTML=art?icon(art):'';
  const arrows=document.createElement('i');
  if(value!==undefined){
    arrows.innerHTML=icon('next');
    arrows.append(value);
  }
  arrows.insertAdjacentHTML('beforeend',icon('next'));
  // Keep the same stationary target and moving label when regenerating a row.
  const label=document.createElement('span');
  label.className='menuLabel';
  label.textContent=name;
  button.append(label,arrows);
}

export function clickOption(item,target){
  if(item.adjust&&target.closest('i')){item.adjust();return}
  item[1](item[3]!==undefined&&target.closest('i svg:first-child')?-1:1);
}

export function settingsOptions(settings,changed){
  return function option(name,prop,values,labels,after,unit=''){
    const current=values.indexOf(settings[prop]);
    return [name,dir=>{
      settings[prop]=values[(current+dir+values.length)%values.length];
      changed(prop);
      after();
    },null,labels?.[current]??String(settings[prop])+unit];
  }
}
