// Render scale applies to the drawing buffer. HUD layout stays at display
// resolution. The 5060 profile is a budget for 1440p, not a GPU detector.
export const profiles=[
  {name:'Low',quality:0,cap:1350,shadow:0,radius:52,mirror:8,reflection:0},
  {name:'Medium',quality:1,cap:1920,shadow:1536,radius:48,mirror:15,reflection:.33},
  {name:'RTX 5060',quality:2,cap:2560,shadow:2048,radius:41,mirror:24,reflection:.415},
  {name:'High',quality:2,cap:2560,shadow:3072,radius:54,mirror:30,reflection:.5},
  {name:'Ultra',quality:3,cap:4096,shadow:4096,radius:64,mirror:50,reflection:.68}
];
export const activeProfile=s=>profiles[s.quality===2&&s.profile5060?2:[0,1,3,4][s.quality]];
export function pixelRatio(s,width,height,dpr){
  const preset=activeProfile(s);
  const cap=s.profile5060&&s.quality===2?Math.min(preset.cap/width,1440/height):preset.cap/width;
  return Math.min(cap,dpr)*(s.scale??1);
}
