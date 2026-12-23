import * as T from 'three'
import {fittings} from './fittings.js'

const fire=0xff601e, coal=0x142236, ink=0x091422, trim=0xfff0ce, suede=0x273953
const rubber=0x10151c, nickel=0x9cacb9

// A ring is [height, depth radius, width radius, forward offset].
// Loft a full section or just the curved front of a face shield.
// Forward is +X, the wearer's shoulders run along Z.
function form(kit,color,levels,n=12,arc=Math.PI){
  const p=[],uv=[],faces=[]
  for(const [j,[h,d,w,x=0]] of levels.entries()){
    for(let i=0;i<=n;i++){
      const a=arc*(2*i/n-1)
      p.push(x+d*Math.cos(a),h,w*Math.sin(a))
      uv.push(i/n,j/(levels.length-1))
      const k=j*(n+1)+i
      if(j&&i)faces.push(k-n-2,k-1,k, k-n-2,k,k-n-1)
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(faces)
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  if(arc===Math.PI){
    const normal=g.attributes.normal,v=new T.Vector3()
    for(let k=0;k<normal.count;k+=n+1){
      v.fromBufferAttribute(normal,k).add(new T.Vector3().fromBufferAttribute(normal,k+n)).normalize()
      for(const i of [k,k+n])normal.setXYZ(i,v.x,v.y,v.z)
    }
  }
  kit.add(g,color)
}

function helmet(){
  const kit=fittings()
  form(kit,fire,[
    [-.132,0,0],[-.13,.112,.102,.027],[-.108,.15,.129,.021],
    [-.076,.158,.136,.012],[-.026,.151,.143,.002],[.03,.148,.143,-.004],
    [.071,.137,.131,-.009],[.104,.11,.105,-.011],[.132,.072,.067,-.014],
    [.141,.044,.042,-.014],[.145,0,0,-.014]
  ],20)
  form(kit,ink,[[-.135,.113,.103,.027],[-.122,.137,.12,.022],[-.112,.142,.122,.021]],16)
  // A dark rubber seal, curved glass and a reflected band of sky.
  form(kit,ink,[[-.077,.164,.12,.014],[-.05,.173,.144,.007],[.04,.16,.145],[.064,.151,.139]],16,1.64)
  form(kit,0x163957,[[-.06,.168,.118,.014],[-.033,.174,.145,.008],[.041,.164,.15]],16,1.43)
  form(kit,0x487693,[[.012,.169,.151,.004],[.043,.164,.15,.002]],16,1.35)
  form(kit,trim,[[.048,.17,.152],[.062,.166,.147]],16,1.57)
  form(kit,coal,[[.064,.147,.138,-.004],[.077,.133,.13,-.006]],20)
  for(const side of [-1,1]){
    kit.pipe([0,0,side*.131],[0,0,side*.15],.034,ink)
    kit.pipe([0,0,side*.15],[0,0,side*.154],.022,nickel)
    kit.box(.165,-.093,side*.032,.011,.013,.039,ink)
  }
  kit.box(-.149,.008,0,.012,.032,.122,ink)
  kit.box(-.156,.008,0,.004,.017,.078,trim)
  return kit.finish()
}

function jacket(){
  const kit=fittings()
  form(kit,coal,[[-.098,0,0],[-.08,.10,.154],[0,.129,.186],[.082,.129,.17],
    [.16,.116,.159],[.238,.132,.181],[.324,.146,.195],[.39,.143,.195],[.45,.11,.164]])
  form(kit,fire,[[.214,.13,.18],[.27,.142,.194],[.337,.15,.210],
    [.408,.14,.221],[.45,.123,.19],[.493,.095,.119],[.494,0,0]])
  form(kit,trim,[[.253,.14,.193],[.269,.145,.197]])
  form(kit,ink,[[.058,.135,.181],[.114,.135,.183]])
  form(kit,ink,[[.457,.087,.09],[.487,.105,.112],[.542,.09,.092],[.57,.08,.08]])
  form(kit,trim,[[.493,.106,.113],[.509,.105,.112]])
  kit.box(0,.092,0,.254,.045,.187,ink)
  kit.box(.136,.085,0,.009,.032,.073,nickel)
  kit.box(-.129,.078,.076,.043,.084,.089,suede)
  kit.box(-.152,.083,.076,.005,.012,.06,fire)
  kit.box(.144,.337,0,.014,.144,.008,coal)
  for(const side of [-1,1]){
    kit.box(.132,.366,.081*side,.013,.04,.065,ink)
    kit.box(.14,.37,.081*side,.006,.012,.047,trim)
    kit.box(-.141,.368,.05*side,.02,.031,.113,trim,.4*side)
    kit.box(-.139,.325,.05*side,.02,.013,.108,ink,.4*side)
  }
  return kit.finish()
}

// Rounded toe, high heel and reinforced sole. The ankle stays fixed as
// the loading hand follows the rolling tyre.
function boot(){
  const kit=fittings()
  form(kit,rubber,[[-.109,0,0,.052],[-.108,.14,.079,.052],[-.078,.142,.079,.052]])
  form(kit,coal,[[-.08,.14,.078,.052],[-.045,.14,.079,.052],[-.018,.107,.073,.024],
    [.016,.082,.074],[.079,.072,.073],[.08,0,0]])
  form(kit,fire,[[-.078,.143,.08,.052],[-.064,.143,.081,.052]])
  return kit.finish()
}

function glove(){
  const kit=fittings()
  form(kit,trim,[[-.06,0,0],[-.05,.053,.042],[-.018,.072,.049],
    [.027,.069,.05],[.053,.056,.042],[.06,0,0]],10)
  kit.box(.05,0,0,.047,.074,.078,coal)
  kit.box(.075,.01,0,.006,.017,.054,fire)
  kit.oval(.012,.008,.045,.043,.028,.025,suede)
  return kit.finish()
}

// Link meshes run from 0 to 1. Scale only along the bone so the fabric
// keeps its thickness through the tool, jack and loading poses.
function sleeve(lower){
  const kit=fittings()
  if(lower){
    form(kit,coal,[[-.08,.037,.038],[0,.068,.064],[.29,.069,.065],[.61,.059,.059],[.98,.043,.044]],10)
    form(kit,fire,[[.21,.071,.068],[.28,.071,.068]],10)
    form(kit,trim,[[.69,.06,.059],[.84,.056,.055]],10)
    form(kit,suede,[[.84,.055,.054],[.94,.051,.05]],10)
  }else{
    form(kit,fire,[[-.19,0,0],[-.14,.071,.073],[0,.09,.087],[.21,.089,.087],
      [.44,.078,.075],[.67,.074,.074],[.84,.066,.065]],10)
    form(kit,coal,[[.64,.076,.076],[.84,.069,.068],[1,.07,.067],[1.14,.051,.046],[1.2,0,0]],10)
    form(kit,trim,[[.5,.08,.078],[.58,.078,.078]],10)
  }
  return kit.finish()
}

function trouser(lower){
  const kit=fittings()
  if(lower){
    form(kit,coal,[[-.09,.058,.063],[0,.081,.08],[.32,.081,.086],[.81,.062,.069],[1,.065,.066]],10)
    form(kit,fire,[[.73,.071,.076],[.79,.069,.073]],10)
  }else{
    form(kit,coal,[[-.13,0,0],[-.07,.08,.08],[.15,.10,.094],[.43,.099,.096],[.89,.088,.085]],10)
    form(kit,suede,[[.78,.092,.092],[.97,.098,.096],[1.1,.087,.083],[1.19,.043,.041],[1.21,0,0]],10)
    form(kit,ink,[[.72,.094,.093],[.8,.096,.094]],10)
  }
  return kit.finish()
}

// Low trolley with paired uprights, roller bearings and a pivot for the
// handle. Positive Z points towards the car on the front unit.
function trolley(){
  const {pipe,box,finish}=fittings()
  box(0,.028,.01,.253,.053,.205,ink)
  box(0,.034,-.085,.219,.044,.046,fire)
  box(0,.036,-.109,.148,.012,.004,trim)
  for(const side of [-1,1]){
    const x=side*.097
    box(x,.06,.012,.032,.089,.217,fire)
    box(x,.103,-.026,.032,.059,.136,fire,.23)
    pipe([x,.113,-.066],[x,.044,.115],.018,nickel)
    pipe([side*.109,.064,0],[side*.185,.064,0],.073,rubber)
    pipe([side*.185,.064,0],[side*.19,.064,0],.05,nickel)
    pipe([side*.19,.064,0],[side*.194,.064,0],.034,ink)
    pipe([side*.194,.064,0],[side*.197,.064,0],.019,fire)
    pipe([side*.108,.123,-.041],[side*.119,.123,-.041],.016,nickel)
  }
  return finish()
}

export function crewKit(){
  return {trolley:trolley(),helmet:helmet(),jacket:jacket(),boot:boot(),glove:glove(),
    arm:sleeve(false),cuff:sleeve(true),thigh:trouser(false),shin:trouser(true)}
}
