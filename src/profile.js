// The preset and target are independent of the monitor and card model.
// Slots 0–4 also store the original per-effect slider levels, so keep their order.
export const profiles=[
  {name:'Low',quality:0,cap:1350,shadow:0,radius:52,mirror:10,mirrorWidth:480,reflection:0},
  {name:'Medium',quality:1,cap:1920,shadow:1536,radius:44,mirror:20,mirrorWidth:600,reflection:.34},
  {name:'RTX 5060',quality:2,cap:2560,shadow:3072,radius:44,mirror:40,mirrorWidth:960,reflection:.55,target:60},
  {name:'High',quality:2,cap:2560,shadow:4096,radius:52,mirror:50,mirrorWidth:1080,reflection:.62,target:60},
  {name:'Ultra',quality:3,cap:4096,shadow:4096,radius:56,mirror:60,mirrorWidth:1280,reflection:.75},
  {name:'Performance',quality:1,cap:1920,shadow:1024,radius:39,mirror:30,mirrorWidth:576,reflection:.29,target:120},
  {name:'Balanced',quality:2,cap:2560,shadow:2048,radius:42,mirror:30,mirrorWidth:800,reflection:.415,target:90},
  {name:'Cinematic',quality:3,cap:2560,shadow:4096,radius:55,mirror:60,mirrorWidth:1280,reflection:.86,target:45},
  {name:'Ultra+',quality:3,cap:3840,shadow:4096,cascade:2560,radius:32,mirror:60,mirrorWidth:1536,reflection:1,target:60}
];
export function activeProfile(s){
  if(s.preset>=5 && profiles[s.preset]?.quality===s.quality)return profiles[s.preset];
  return profiles[s.quality===2&&s.profile5060?2:[0,1,3,4][s.quality]];
}
export function applyProfile(s,profile){
  Object.assign(s,{preset:profiles.indexOf(profile),quality:profile.quality,profile5060:profile===profiles[2],
    reflections:-1,shadows:-1,mirrors:-1,taa:profile.quality>=2,goal:profile.target||60});
}

// A menu tier is a view of a saved budget. Opening Graphics must not rewrite
// the exact old resolution cap, test target, optics or individual overrides.
// High uses the original default (slot 2) when selected from the menu.
const presets=[
  {name:'Low',slot:0}, {name:'Medium',slot:1}, {name:'High',slot:2},
  {name:'Ultra',slot:4}, {name:'Ultra+',slot:8}
];
function presetIndex(s){
  const profile=activeProfile(s);
  return profile===profiles[8]?4:profile.quality;
}
export function presetName(s){
  return presets[presetIndex(s)].name;
}
export function cyclePreset(s,dir){
  const next=presets[(presetIndex(s)+dir+presets.length)%presets.length];
  const goal=s.goal;
  applyProfile(s,profiles[next.slot]);
  // The benchmark target scores frame pacing independently of quality.
  if(goal!=null)s.goal=goal;
}
export function graphicsBudget(s){
  const p=activeProfile(s);
  if(!p.quality)return p;
  const shadows=profiles[s.shadows]||p;
  const mirrors=profiles[s.mirrors]||p;
  const reflection=profiles[s.reflections]||p;
  return {...p,shadow:shadows.shadow,cascade:shadows.cascade,radius:shadows.radius,mirror:mirrors.mirror,
    mirrorWidth:mirrors.mirrorWidth,reflection:reflection.reflection};
}
export function pixelRatio(s,width,height,dpr){
  const preset=activeProfile(s);
  const cap=preset.target?Math.min(preset.cap/width,preset.cap*9/16/height):preset.cap/width;
  return Math.min(cap,dpr)*(s.scale??1);
}
