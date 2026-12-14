// Hardware-independent presets. All pixel budgets apply to the 3D buffer only.
export const profiles=[
  {name:'Low',quality:0,cap:1350,shadow:0,radius:52,mirror:10,mirrorWidth:480,reflection:0},
  {name:'Medium',quality:1,cap:1920,shadow:1536,radius:44,mirror:20,mirrorWidth:600,reflection:.34},
  {name:'RTX 5060',quality:2,cap:2560,shadow:3072,radius:44,mirror:40,mirrorWidth:960,reflection:.55},
  {name:'High',quality:2,cap:2560,shadow:4096,radius:52,mirror:50,mirrorWidth:1080,reflection:.62},
  {name:'Ultra',quality:3,cap:4096,shadow:4096,radius:56,mirror:60,mirrorWidth:1280,reflection:.75}
];
export const activeProfile=s=>profiles[s.quality===2&&s.profile5060?2:[0,1,3,4][s.quality]];
export function graphicsBudget(s){
  const p=activeProfile(s);
  if(!p.quality)return p;
  const shadows=profiles[s.shadows]||p;
  const mirrors=profiles[s.mirrors]||p;
  const reflection=profiles[s.reflections]||p;
  return {...p,shadow:shadows.shadow,radius:shadows.radius,mirror:mirrors.mirror,
    mirrorWidth:mirrors.mirrorWidth,reflection:reflection.reflection};
}
export function pixelRatio(s,width,height,dpr){
  const preset=activeProfile(s);
  const cap=s.profile5060&&s.quality===2?Math.min(preset.cap/width,1440/height):preset.cap/width;
  return Math.min(cap,dpr)*(s.scale??1);
}
