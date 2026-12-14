// Clockwise control polygons. Each point is [x, z, fillet radius] in metres.
// The origin sits on the flat pit straight facing negative z on every layout.
export const circuits=[
  {
    id:'azur', name:'Port Azur', title:'R I V I E R A', subtitle:'CIRCUIT',
    bank:1.5, kerb:0xea1d29, verge:0x189d93, edge:0x116160,
    ink:'#007f87', accent:'#2afadc',
    layout:[
      [0,-345,95], [240,-290,90], [510,-440,72], [525,-245,63],
      [301,-170,66], [423,-48,90], [690,-90,48], [565,155,92],
      [690,325,50], [330,378,60], [213,204,100], [0,250,90]
    ]
  },
  {
    id:'summit', name:'Col du Vent', title:'COL DU VENT', subtitle:'ALPINE',
    bank:2.8, kerb:0x1059c9, verge:0x4ea645, edge:0x194824,
    ink:'#1748a9', accent:'#9ddbff',
    // Switchback ascent, two long reversals on the ridge, descending esses.
    layout:[
      [0,-466,174], [322,-652,100], [502,-298,58], [744,-683,126],
      [1090,-570,127], [860,-220,179], [1120,87,124], [908,406,105],
      [560,302,88], [738,655,95], [373,675,130], [261,357,89], [0,410,99]
    ]
  },
  {
    id:'dune', name:'Sirocco Park', title:'S I R O C C O', subtitle:'PARK',
    bank:4.6, kerb:0xf06a18, verge:0x712748, edge:0x361946,
    ink:'#94384a', accent:'#ffb455',
    // Kilometre pit straight and 200 m+ sweepers give way to a slower,
    // tightly linked infield before the long return to the grandstands.
    layout:[
      [0,-855,215], [600,-855,244], [1150,-444,255], [1040,-90,61],
      [789,-424,105], [470,-373,140], [425,-128,93], [683,-89,71],
      [568,157,66], [807,109,90], [1151,430,141], [918,646,147],
      [583,337,138], [320,565,163], [0,504,170]
    ]
  }
]

function smooth(x) {
  x=Math.min(1,Math.max(0,x))
  return x*x*(3-2*x)
}

// Both the road and the surrounding terrain use this survey. Ramp the
// undulations in from the edge of the valley so all pit buildings sit level.
export function elevation(id,x,z) {
  if(id==='summit') return 4+74*smooth((x-30)/1030)+
    smooth((x-30)/340)*(5*Math.sin(z/159)-3*Math.cos(x/100))
  if(id==='dune') return 4+11*smooth((x-60)/1010)+
    smooth((x-60)/290)*(3.2*Math.sin(z/188)+2.2*Math.cos(x/95))
  const apron=(1-smooth((Math.abs(z)-130)/30))*(1-smooth((x-17)/23))
  return 4+17*smooth((x-40)/580)+3*smooth(x/230)*Math.cos(z/90)*(1-apron)
}
