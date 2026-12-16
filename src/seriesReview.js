// Both series offer direct links to Standings and Round results. A driver
// can also open one from the other. In that case Back is the only route
// back to the parent, keeping the same round and avoiding a menu loop.
const pad=n=>String(n).padStart(2,'0');
export function seriesReview(hub,standings,archive){
  function table(count,back){
    const choices=[];
    if(count&&!back)choices.push(['Round results',()=>archive(count-1,()=>standings()),'time']);
    choices.push(['Back',back??(()=>hub('Standings')),'back']);
    return choices;
  }
  function rounds(index,count,back){
    const choices=[];
    if(count>1)choices.push(['Round',dir=>archive((index+dir+count)%count,back),null,pad(index+1)+' / '+pad(count)]);
    if(!back){
      const opener=choices.length;
      choices.push(['Standings',()=>standings(()=>archive(index,null,opener)),'trophy']);
    }
    choices.push(['Back',back??(()=>hub('Round results')),'back']);
    return choices;
  }
  return {table,rounds};
}
