// Index order is part of the local garage save format. Drag and downforce
// are dimensionless multipliers relative to the original AX-27.
export const chassis = [
  {
    code:'AX-27', name:'AX-27', drag:1, downforce:1,
    description:'Balanced aero and predictable corner entry.',
  },
  {
    code:'VX-12', name:'VX-12 Kestrel', drag:.95, downforce:.95,
    description:'Less drag on straights, less grip in fast turns.',
  },
  {
    code:'RX-8', name:'RX-8 Manta', drag:1.06, downforce:1.065,
    description:'More grip in fast turns, lower top speed.',
  },
];

// Body, secondary panels and contrasting trim use the same sRGB palette
// on the car, driver and steering wheel. The six AI team colours stay reserved.
export const liveries = [
  {name:'Papaya',    primary:0xff5d0a, secondary:0x131820, trim:0xfaf5db},
  {name:'Evergreen', primary:0x00634f, secondary:0x072523, trim:0xf6ca72},
  {name:'Cinder',    primary:0x292f3b, secondary:0xbb182a, trim:0xffdec0},
  {name:'Lagoon',    primary:0x10a7e1, secondary:0x071941, trim:0xff714c},
  {name:'Vermilion', primary:0xe42610, secondary:0x410b1f, trim:0xfff0ce},
  {name:'Midnight',  primary:0x122761, secondary:0x101327, trim:0x5dffec},
  {name:'Titanium',  primary:0x9faebf, secondary:0x172334, trim:0xc6ff47},
  {name:'Mulberry',  primary:0x74144e, secondary:0x24112d, trim:0xffb5a4},
];

export const getChassis = index => Number.isInteger(index)&&chassis[index] || chassis[0];
export const getLivery = index => Number.isInteger(index)&&liveries[index] || liveries[0];

// Geometry stations are in metres, measured in the monocoque coordinate
// system. Each nose shares the tub bulkhead and suspension pickup points.
// The other dimensions change the silhouette independently of the livery.
const bulkhead=[[-.72,.298,.216,.812],[-.524,.327,.102,.83],[-.439,.338,.071,.817],[-.43,.001,.48,.49]];
const airbox=[[.485,.001,1.152,1.153],[.5,.161,.924,1.29],[.641,.197,.747,1.287]];
const tailpipe=[[2.246,.041,.237,.587],[2.256,.001,.431,.433]];
export const bodyPlan={
  'AX-27':{
    nose:[[-2.67,.001,.216,.217],[-2.62,.107,.12,.24],[-2.44,.133,.111,.277],
      [-2.1,.147,.155,.404],[-1.66,.17,.216,.544],[-1.12,.24,.265,.734],...bulkhead],
    cowling:[...airbox,[.972,.226,.498,1.236],[1.584,.209,.27,.966],[2.033,.131,.234,.698],...tailpipe],
    flapHeight:.18,bow:.053,root:.899,sweep:.038,wingCount:4
  },
  'VX-12':{
    // Narrow spear nose, long descending upper fairing and a shallow
    // three-element front wing. Pinched sidepods bring air to the floor.
    nose:[[-2.688,.001,.17,.171],[-2.654,.048,.138,.219],[-2.504,.071,.152,.267],
      [-2.156,.103,.164,.352],[-1.66,.141,.226,.514],[-1.12,.214,.282,.715],...bulkhead],
    cowling:[...airbox,[.92,.195,.442,1.134],[1.462,.155,.31,.856],[1.883,.114,.246,.706],...tailpipe],
    pod:[[-.246,.005,.484,.49,.542],[-.223,.192,.447,.56,.57],[-.142,.222,.365,.59,.582],
      [.184,.212,.313,.592,.574],[.538,.184,.283,.539,.55],[.871,.16,.199,.464,.506],
      [1.398,.114,.153,.308,.371],[1.725,.001,.169,.175,.294]],
    flapHeight:.134,bow:.019,root:.878,sweep:.016,wingCount:3
  },
  'RX-8':{
    // Deep rounded nose, high outboard wing tips and wide twin-passage
    // scoops over a narrower undercut. More rear camber and cooling area.
    nose:[[-2.653,.001,.227,.228],[-2.608,.128,.174,.274],[-2.485,.173,.142,.333],
      [-2.194,.191,.188,.449],[-1.66,.21,.24,.596],[-1.12,.26,.29,.756],...bulkhead],
    cowling:[...airbox,[1.034,.253,.39,1.258],[1.48,.249,.304,1.14],[2.044,.178,.23,.763],...tailpipe],
    pod:[[-.268,.006,.514,.525,.59],[-.234,.213,.453,.625,.591],[-.157,.255,.377,.652,.596],
      [.19,.289,.283,.681,.606],[.585,.277,.229,.62,.611],[1.004,.228,.184,.497,.573],
      [1.416,.163,.145,.332,.46],[1.773,.001,.147,.165,.348]],
    flapHeight:.192,bow:.099,root:.879,sweep:.046,wingCount:5
  }
};
