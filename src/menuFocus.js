import {courses} from './courseCards.js';

export const primary=courses.length,setupRow=primary+1,garageRow=primary+2,backRow=primary+3;
export const formatRow=backRow+1,weatherRow=backRow+2;

export function highlight(commands,selected){
  Array.from(commands.children).forEach((btn,i)=>{
    btn.classList.toggle('active',i===selected);
    btn.tabIndex=i===selected?0:-1;
  });
  commands.children[selected]?.focus({preventScroll:true});
}

const step=(rows,index,dir)=>rows[(rows.indexOf(index)+dir+rows.length)%rows.length];
const vertical=code=>code==='ArrowUp'||code==='KeyW'?-1:code==='ArrowDown'||code==='KeyS'?1:0;
const horizontal=code=>code==='ArrowLeft'?-1:code==='ArrowRight'?1:0;
const enabled=button=>button&&!button.hidden&&!button.disabled;
function shortcuts(code,rows,selected,focus,action,end=rows.at(-1)){
  if(code==='Home')focus(rows[0]);
  else if(code==='End')focus(end);
  else if(code==='Tab'||code==='BackTab')focus(step(rows,selected,code==='Tab'?1:-1));
  else if((code==='Enter'||code==='Space')&&rows.includes(selected))action(1);
  else return false;
  return true;
}

export function menuInput(code,{panel,commands,list,selected,focus}){
  const rows=list.map((_,i)=>i).filter(i=>enabled(commands.children[i]));
  if(!rows.length||shortcuts(code,rows,selected,focus,list[selected]?.[1]))return;
  const v=vertical(code),h=horizontal(code),item=list[selected];
  if(!rows.includes(selected))return focus(rows[0]);
  // The destructive choice is always to the right, even at an edge.
  if(panel.classList.contains('leaveRace')){
    if(v||h)focus((v||h)>0?rows.at(-1):rows[0]);
    return;
  }
  const keyboard=panel.classList.contains('keyboard');
  if(v){
    const columns=keyboard?2:panel.classList.contains('single')?3:1;
    const column=rows.filter(i=>i%columns===selected%columns);
    focus(step(column,selected,v));
  }else if(h){
    if(keyboard){
      const row=rows.filter(i=>Math.floor(i/2)===Math.floor(selected/2));
      focus(h<0?row[0]:row.at(-1));
    }
    else if(item.adjust)item.adjust();
    else if(item[3]!==undefined)item[1](h);
    else if(panel.classList.contains('benchmark'))focus(step(rows,selected,h));
  }
}

export function pickerInput(code,{commands,circuitReady,browseIndex,rightColumn,selected,list,focus,garage,direct=false}){
  if(code==='KeyG'){garage(true);return}
  const order=circuitReady?[...(direct?courses.keys():[]),primary,setupRow,formatRow,weatherRow,garageRow,backRow]:
    [...courses.keys(),garageRow,backRow];
  const rows=order.filter(i=>enabled(commands.children[i]));
  const circuits=rows.filter(i=>i<primary);
  if(!rows.length||shortcuts(code,rows,selected,focus,list[selected]?.[1],circuitReady?backRow:circuits.at(-1)))return;
  if(!rows.includes(selected))return focus(rows[0]);
  const v=vertical(code),h=horizontal(code);
  if(!circuitReady){
    // Down visits the bottom pair before wrapping. Up from the pair
    // restores the preview, including after a pointer or Tab shortcut.
    if(selected>=primary){
      if(v)focus(v<0?browseIndex:circuits[0]);
      else if(h)focus(h<0?garageRow:backRow);
    }else if(v){
      // Keep the quick Up shortcut from the first circuit to the last.
      focus(step(v>0?rows:circuits,selected,v));
    }
    return;
  }
  // With a runnable race, the left column stays available. Directional
  // navigation only moves focus. Confirming a circuit never starts a race.
  if(direct){
    if(v){
      // The two columns share the whole circuit list and both option rows.
      // Once back in the list, the next trip down leads to Garage again.
      const right=selected>=primary&&rightColumn;
      const route=[...circuits,formatRow,weatherRow,right?backRow:garageRow,right?setupRow:primary]
        .filter(i=>rows.includes(i));
      if(v<0&&selected===primary&&rows.includes(formatRow))return focus(formatRow,false);
      if(v<0&&selected===circuits[0])return focus(circuits.at(-1),false);
      if(v>0&&selected===setupRow&&rows.includes(formatRow))return focus(formatRow,true);
      const next=step(route,selected,v);
      return focus(next,next>=primary&&right);
    }
    if(selected<primary){
      if(h>0)focus(primary);
      return;
    }
    if(h<0&&(selected===primary||selected===garageRow))return focus(browseIndex);
  }
  if(v){
    // Keep the column through the full-width Format and Conditions rows.
    const column=rows.filter(i=>i>=primary&&(rightColumn?i!==primary&&i!==garageRow:i!==setupRow&&i!==backRow));
    focus(step(column,selected,v));
  }else if(h){
    if(list[selected][3]!==undefined)list[selected][1](h);
    else focus((selected<=setupRow?primary:garageRow)+Number(h>0));
  }
}
