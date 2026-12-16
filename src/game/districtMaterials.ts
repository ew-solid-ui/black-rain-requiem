import * as THREE from 'three'
import type { World } from './World'

/**
 * 原版 engine.js surface() 的静态网格版本。
 * 保留 kind 驱动的砖石 / 金属 / 玻璃 / 布料 / 皮肤 / 自发光材质分支。
 */
const lampArray = Array.from({ length: 12 }, () => new THREE.Vector4())
const flameArray = Array.from({ length: 8 }, () => new THREE.Vector4())

let grainTexture: THREE.DataTexture | null = null
let districtMaterial: THREE.ShaderMaterial | null = null
let handMaterial: THREE.ShaderMaterial | null = null
let skyMaterial: THREE.ShaderMaterial | null = null

function randomField(seed: number, n: number, scales: Array<[number, number]>) {
  let state = seed >>> 0
  const rnd = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const result = new Float32Array(n * n)
  for (const [frequency, weight] of scales) {
    const values = Float32Array.from({ length: frequency * frequency }, () => (rnd() * 2 - 1) * weight)
    for (let y = 0; y < n; y++) {
      const gy = (y * frequency) / n
      const ky = Math.floor(gy)
      const vy = smooth(gy - ky)
      const row = ky * frequency
      const nextRow = ((ky + 1) % frequency) * frequency
      for (let x = 0; x < n; x++) {
        const gx = (x * frequency) / n
        const kx = Math.floor(gx)
        const vx = smooth(gx - kx)
        const tx = (kx + 1) % frequency
        result[y * n + x] += lerp(
          lerp(values[row + kx], values[row + tx], vx),
          lerp(values[nextRow + kx], values[nextRow + tx], vx),
          vy,
        )
      }
    }
  }
  return result
}

export function getGrainTexture() {
  if (grainTexture) return grainTexture
  const n = 512
  const a = randomField(319005195, n, [[4, .18], [8, .13], [16, .09], [32, .08], [64, .06], [128, .05], [256, .06], [512, .04]])
  const b = randomField(918273, n, [[3, .35], [6, .21], [12, .11], [25, .083], [50, .034], [160, .024], [512, .012]])
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const k = i * 4
    const h = a[i]
    data[k] = (128 + 260 * h) & 255
    data[k + 1] = (128 + 770 * (h - a[(i + 1) % (n * n)])) & 255
    data[k + 2] = (128 + 770 * (h - a[(i + n) % (n * n)])) & 255
    data[k + 3] = (128 + 240 * b[i]) & 255
  }
  grainTexture = new THREE.DataTexture(data, n, n)
  grainTexture.wrapS = grainTexture.wrapT = THREE.RepeatWrapping
  grainTexture.minFilter = THREE.LinearMipmapLinearFilter
  grainTexture.magFilter = THREE.LinearFilter
  grainTexture.generateMipmaps = true
  grainTexture.anisotropy = 4
  grainTexture.needsUpdate = true
  return grainTexture
}

function createBrickTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#494741'
  ctx.fillRect(0, 0, 512, 512)
  let seed = 18092001
  const rnd = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let y = 0; y < 16; y++) {
    for (let x = -1; x < 5; x++) {
      const m = 78 + Math.floor(rnd() * 80)
      const px = x * 64 + 32 * (y % 2)
      const py = y * 32
      ctx.fillStyle = `rgb(${m},${Math.floor(m * .63)},${Math.floor(m * .47)})`
      ctx.fillRect(px + 1, py + 1, 61, 29)
      ctx.fillStyle = '#eed2ad60'
      ctx.fillRect(px + 1, py + 1, 60, 2)
      ctx.fillStyle = '#150f0c55'
      ctx.fillRect(px + 2, py + 28, 61, 2)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

const common = /* glsl */ `
uniform float clock,flash,bang,torch,reflected,mist;
uniform vec3 forward,origin,sun;
uniform vec4 lamps[12],flames[8];
uniform sampler2D grain,brick;
float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fb(vec2 p){return noise(p)*.54+noise(p*2.21+11.)*.26+noise(p*4.66+8.)*.13+noise(p*10.2)*.07;}
float flick(float key){return .94+.078*sin(clock*9.1+key)+.07*sin(clock*17.4-key*9.)+.036*sin(clock*32.+key);}
vec3 lightAt(vec3 p,vec3 n){
 vec3 col=vec3(0.);
 for(int i=0;i<8;i++){
  vec3 l=flames[i].xyz-p;float d=dot(l,l);float k=flames[i].w*flames[i].w/(d+2.);
  col+=vec3(1.,.323,.062)*k*(.13+.87*max(0.,dot(n,l)*inversesqrt(.02+d)))*flick(flames[i].x);
 }
 for(int i=0;i<12;i++){
  vec3 l=lamps[i].xyz-p;float d=dot(l,l);l*=inversesqrt(.01+d);
  float k=lamps[i].w*lamps[i].w/(d+.25);
  col+=mix(vec3(.37,.98,.89),vec3(1.,.68,.35),step(0.,lamps[i].w))*k*(.12+.88*max(0.,dot(n,l)))*(.28+.72*smoothstep(.63,.97,l.y));
 }
 return col;
}
vec3 beam(vec3 p,vec3 n){
 vec3 l=origin-p;float d=length(l);l/=max(d,.01);float co=dot(forward,-l);
 float fall=smoothstep(.86,.991,co)*(.62+.38*smoothstep(.975,.998,co));
 return (vec3(.84,.92,1.)*torch*fall*1.3+vec3(1.,.55,.22)*bang*2.5)*(.13+.87*sat(dot(l,n)))/(1.+d*d*.009);
}
vec3 haze(vec3 col,vec3 p){
 float d=length(p-cameraPosition);float low=exp(-max(0.,p.y)*.20);
 float f=1.-exp(-d*mist*(.56+.48*low));vec3 c=mix(vec3(.242,.342,.412),vec3(.52,.65,.75),smoothstep(-2.,29.,p.y));
 c+=vec3(.52,.63,.81)*flash;
 return mix(col,c,f);
}
`

const vertex = /* glsl */ `
attribute vec3 tint;
attribute float kind;
varying vec3 pos,nrm,albedo,lit,localP,localN;varying float mat;varying vec2 st;
${common}
void main(){
 vec4 w=modelMatrix*vec4(position,1.);pos=w.xyz;localP=position;localN=normal;
 nrm=normalize(mat3(modelMatrix)*normal);st=uv;mat=kind;albedo=tint;
 #ifdef HAND
 lit=lightAt(origin+forward*.3,vec3(0,1,0))*.36;
 #else
 lit=lightAt(pos,nrm);
 #endif
 gl_Position=projectionMatrix*viewMatrix*w;
}
`

const fragment = /* glsl */ `
varying vec3 pos,nrm,albedo,lit,localP,localN;varying float mat;varying vec2 st;
uniform sampler2D picture;
${common}
void main(){
 vec3 n=normalize(nrm),v=normalize(cameraPosition-pos);if(dot(n,v)<0.)n=-n;
 vec3 base=albedo;vec2 uv=abs(n.y)>.68?pos.xz:vec2(abs(n.x)>.68?pos.z:pos.x,pos.y);
 float metallic=0.,wet=.11,ao=1.;vec3 emission=vec3(0.);
 #ifdef HAND
 uv=abs(localN.y)>.68?localP.xz:vec2(abs(localN.x)>.68?localP.z:localP.x,localP.y);
 vec4 a=texture2D(grain,uv*5.9);vec4 micro=texture2D(grain,uv*16.);
 float nick=texture2D(grain,vec2(4.7*uv.x,uv.y*53.)+uv.y*14.).r;
 float etch=texture2D(grain,uv*vec2(57.,10.)+uv.x*19.2).r;
 float sc=smoothstep(.64,.83,texture2D(grain,uv*vec2(.69,35.)).r);
 n=normalize(n+(vec3(a.gb,micro.g)-.5)*.065);metallic=(1.-step(3.,mat))*.79;wet=.124+metallic*.40;
 if(mat>3.5){
  float stitch=cos(1370.*uv.x+sin(890.*uv.y))*sin(1250.*uv.y);
  base*=.96+.117*stitch;wet=mat>11.0?0.23:0.08;
 }
 base=base*(.78+a.r*.34+micro.r*.145)+max(sc-.36,0.)*.24*metallic;
 vec3 h=normalize(vec3(-.45,.9,-.38)+v);
 float edge=pow(1.-sat(dot(n,v)),3.);
 vec3 col=base*(vec3(.28,.33,.375)+max(0.,dot(n,normalize(vec3(-.38,.91,-.24))))*vec3(.57,.65,.72)+vec3(.62,.78,1.)*flash+lit+bang*vec3(1.,.63,.35));
 col+=vec3(.56,.71,.81)*wet*(pow(sat(dot(n,h)),24.)*.55+pow(sat(dot(n,h)),125.)*.65+edge*.38)*(a.r+.56);
 col+=vec3(1.,.39,.081)*max(0.,-n.x)*(.059+.128*metallic)*(.27+a.r)*(.7+edge);
 float buff=smoothstep(.53,.66,a.r+.12*(micro.a-.5));
 float scratch=smoothstep(.635,.79,max(nick,etch)*.81+micro.r*.19);
 float oil=clamp((micro.r-.46)*1.56+(a.a-.5)*.86,-.48,.52);
 col=col*(1.+oil*.295)+(scratch*.078+buff*.026)*metallic+vec3(.044,.052,.06)*smoothstep(.13,.69,n.z)*(.62+.28*oil);
 col+=vec3(.075,.094,.112)*smoothstep(.7,.79,micro.r)*(.25+sat(n.y))*metallic;
 col+=vec3(.074,.056,.028)*smoothstep(.58,.78,micro.a)*max(0.,-n.x);
 col+=vec3(.058,.072,.076)*max(0.,n.y)*(.25+buff)*metallic;
 vec2 grid=uv*vec2(58.,55.);vec2 id=floor(grid),r=fract(grid)-.5;
 r+=vec2(hash(id+7.),hash(id*1.2))*.52-.26;r.y*=.86;
 float drop=(1.-smoothstep(.047,.14,length(r)))*step(.72,hash(id));
 col+=vec3(.48,.62,.75)*drop*metallic*(.028+.63*smoothstep(.02,.072,r.y)+.24*smoothstep(.069,.12,length(r)));
 if(mat>5.5&&mat<6.5)col=albedo;
 if(mat>13.5)col+=albedo*.21;
 gl_FragColor=vec4(col,1.);return;
 #else
 if(mat>3.5)uv=abs(localN.y)>.67?localP.xz:vec2(abs(localN.x)>.68?localP.z:localP.x,localP.y);
 vec4 a=texture2D(grain,uv*.195),b=texture2D(grain,uv*.91),g=texture2D(grain,uv*.045);
 float wear=(a.r-.5)*.72+(b.r-.5)*.68;
 if(mat<1.5){
  float grime=texture2D(grain,uv*vec2(.15,.021)).r;
  base*=.76+wear+grime*.37;
  if(mat>.5){
   float peel=smoothstep(.442,.515,g.a*.38+a.a*.47+.15*grime+wear*.19);
   vec3 bricks=texture2D(brick,uv*vec2(.36,.36)).rgb*(.69+wear*.65);
   base=mix(base,bricks,peel*.87);base*=.58+.67*g.r;
   float charred=1.-smoothstep(.12,.34,g.r*.7+a.r*.3);base*=1.-charred*.83;
  }
  n=normalize(n+vec3(a.g-.5,b.g-.5,a.b-.5)*.23);
 }else if(mat<2.5){
  vec4 dirt=texture2D(grain,uv*2.37);
  float chip=smoothstep(.551,.686,dirt.r*.65+b.a*.35+wear*.19);
  float streak=texture2D(grain,vec2(uv.x*.55,uv.y*.068)).r;
  base*=.78+wear*.95+(streak-.48)*.72;
  base=mix(base,vec3(.20,.125,.087),chip*.57);base+=smoothstep(.64,.88,dirt.r)*.105;
  n=normalize(n+vec3(dirt.gb-.5,dirt.g-.5)*.092);metallic=.74;wet=.32;
 }else if(mat<3.5){
  vec3 rf=reflect(-v,n);base*=.54+wear*.35;
  base+=vec3(.084,.128,.156)*smoothstep(-.48,.58,rf.y)*(.63+a.r*.42);wet=.55;
  vec2 windowUV=uv*vec2(1.21,.27);
  float rivulet=texture2D(grain,windowUV+vec2(0.,.033*clock)).a;
  float drops=smoothstep(.702,.782,texture2D(grain,uv*2.21).r+rivulet*.11);
  n=normalize(n+vec3(a.g-.5,b.g-.5,b.b-.5)*(.03+.27*drops));
  base*=1.14-.44*rivulet;
 }else if(mat<4.5){
  vec4 fibers=texture2D(grain,uv*4.31);
  float tear=texture2D(grain,uv*vec2(1.68,.42)).a;
  base*=.84+wear*.46+(fibers.r-.48)*.63;ao=.87;wet=.116;
  float warp=sin(1520.*uv.x)*sin(1430.*uv.y);
  base*=1.+.071*warp*(1.-smoothstep(1.,3.4,length(pos-origin)));
  base=mix(base,vec3(.142,.049,.034),smoothstep(.55,.68,.74*tear+.3*fibers.r)*.84);
  n=normalize(n+vec3(fibers.gb-.5,fibers.g-.5)*.15);
 }else if(mat<5.5){
  vec4 pore=texture2D(grain,uv*5.9);
  vec4 veins=texture2D(grain,uv*1.37+vec2(.13,.62));
  float flushed=smoothstep(.41,.72,veins.a*.69+pore.r*.31);
  base*=vec3(.859,.862,.826)*(.877+wear*.22+.39*(pore.r-.5));
  base*=mix(vec3(.919,.99,1.),vec3(1.012,.913,.878),flushed);
  base=mix(base,vec3(.232,.116,.082),.35*smoothstep(.698,.831,pore.r+.13*(veins.r-.5)));
  wet=.097+.12*smoothstep(.59,.85,pore.a);n=normalize(n+.094*(pore.gbr-.5));
 }else if(mat<6.5){
  emission=albedo;base=vec3(0.);wet=0.;
 }else if(mat<7.5){
  vec4 t=texture2D(picture,st);if(t.a<.4)discard;base*=t.rgb*(.95+wear*.33);emission=base*max(0.,albedo.r-1.);
 }else if(mat>8.5){
  vec4 corr=texture2D(grain,uv*1.912);
  if(mat<9.5){base*=.82+wear*.61;wet=.085;}
  else if(mat<10.5){
   float scar=smoothstep(.604,.746,.61*corr.r+.29*b.a+.10*a.r+wear*.22);
   base*=.87+.55*wear+.18*(corr.r-.42);
   base=mix(base,vec3(.209,.115,.056),scar*.9);wet=.286;metallic=.69;
  }else if(mat<11.5){base*=.72+wear*.81+.27*texture2D(grain,uv*vec2(1.5,.074)).r;wet=.118;}
  else if(mat<12.5){base*=.793+wear*.94;wet=.068;}
  else if(mat<13.5){base*=.74+wear*.69;wet=.177;}
  else if(mat<14.5){base*=1.+.41*wear;emission=base*.296;wet=.23;}
  else if(mat<15.5){base*=.73+wear*.55;wet=.44;}
  else if(mat<16.5){float row=fract(uv.y*4.46);base*=(.75+wear*.53)*(.65+smoothstep(0.,.34,row)*.35);wet=.245;}
  else if(mat<17.5){base*=.91+wear*.64;wet=.26;}
  else if(mat<18.5){base*=.71+wear*1.04;wet=.094;}
  else{base*=.79+wear*.65;wet=.13;}
  n=normalize(n+vec3(corr.gb-.5,corr.b-.5)*(.09+.11*step(17.5,mat)));
 }else{
  vec4 skin=texture2D(grain,uv*3.1);base*=.72+(skin.r-.49)*1.11;wet=.098;
  base*=mix(vec3(.88,.68,.6),vec3(1.,1.,1.),smoothstep(.27,.61,skin.a));
  n=normalize(n+vec3(skin.gb-.5,skin.b-.5)*.23);
  base=mix(base,vec3(.26,.036,.024),smoothstep(.527,.64,skin.a+(skin.r-.45)*.32)*.76);
 }
 float hemi=n.y*.5+.5;float nl=sat(dot(n,sun));
 vec3 env=mix(vec3(.104,.134,.16),vec3(.51,.63,.748),hemi)+vec3(.31,.365,.43)*nl;
 env+=flash*vec3(.62,.72,.93)*(.35+nl);
 float fres=pow(1.-sat(dot(n,v)),4.);
 float lobe=pow(sat(dot(normalize(sun+v),n)),42.);
 vec3 spec=vec3(.62,.77,.88)*wet*(lobe*.82+fres*.39)*(a.r+.47);
 vec3 local=lit+beam(pos,n);
 ao*=mix(.60,1.,smoothstep(.0,1.7,pos.y));
 vec3 col=base*(env+local)*ao+spec+emission;
 float sky=pow(max(0.,reflect(-v,n).y),2.);
 col+=wet*(.046+.37*fres)*vec3(.57,.74,.84)*sky;
 col+=local*wet*(.043+.54*fres);
 if(abs(mat-8.)<.4||abs(mat-5.)<.4){
  vec3 side=mix(vec3(.63,.452,.327),vec3(.39,.493,.532),smoothstep(-.4,.4,n.x));
  float soft=pow(1.-sat(dot(n,v)),2.7);
  col+=base*side*(.105+.54*soft);col*=.922;
  vec4 detail=texture2D(grain,uv*2.74+vec2(.1,.62));
  float scar=smoothstep(.155,.43,albedo.r-albedo.g+.059*(detail.r-.5));
  col+=vec3(.15,.036,.022)*scar*smoothstep(.45,.73,detail.r);
  col*=1.-.42*smoothstep(.645,.768,detail.a*.51+detail.r*.49);
  col+=vec3(.12,.142,.149)*smoothstep(.587,.72,detail.r)*wet*(.25+.76*soft);
  col+=max(vec3(0.),reflect(-v,n).y*lit)*(.047+.21*soft);
 }
 if(mat>18.55&&mat<19.5){
  float strand=texture2D(grain,vec2(uv.x*5.7,uv.y*.39)).r;
  col*=.63+.75*strand;col+=vec3(.086,.105,.118)*pow(sat(dot(v,n)),4.)*strand*.39;
 }
 gl_FragColor=vec4(haze(col,pos),1.);
 #endif
}
`

function createMaterial(hand: boolean) {
  const picture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  picture.needsUpdate = true
  return new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 }, flash: { value: 0 }, bang: { value: 0 }, torch: { value: .702 },
      reflected: { value: 0 }, mist: { value: .022 },
      forward: { value: new THREE.Vector3(0, 0, -1) }, origin: { value: new THREE.Vector3() },
      sun: { value: new THREE.Vector3(-.28, .56, -.81).normalize() },
      lamps: { value: lampArray }, flames: { value: flameArray },
      grain: { value: getGrainTexture() }, brick: { value: createBrickTexture() }, picture: { value: picture },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
    defines: hand ? { HAND: 1 } : {},
  })
}

export function getDistrictMaterial() {
  return (districtMaterial ??= createMaterial(false))
}

export function getHandMaterial() {
  return (handMaterial ??= createMaterial(true))
}

const forward = new THREE.Vector3()

/** 原版 fx.js 的云层球，使用同一套噪声与闪电 uniform。 */
export function createOriginalSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 }, flash: { value: 0 },
      sun: { value: new THREE.Vector3(-.28, .56, -.81).normalize() },
      grain: { value: getGrainTexture() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 dir;
      uniform float clock, flash;
      uniform vec3 sun;
      uniform sampler2D grain;
      float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
      }
      float fb(vec2 p) {
        return noise(p) * .54 + noise(p * 2.21 + 11.0) * .26 + noise(p * 4.66 + 8.0) * .13 + noise(p * 10.2) * .07;
      }
      void main() {
        vec3 v = normalize(dir);
        vec2 p = v.xz / (max(0.0, v.y) + .14) + vec2(.012 * clock, 0.0);
        float f = fb(p * 1.41 + fb(p * .55) * 2.0);
        float a = texture2D(grain, p * .09).r;
        vec3 cloud = mix(vec3(.098, .15, .217), vec3(.66, .758, .82), smoothstep(.22, .81, f * .85 + a * .32));
        vec3 col = mix(vec3(.56, .65, .733), cloud, smoothstep(0.0, .4, v.y));
        col += pow(max(0.0, dot(sun, v)), 8.0) * .19;
        col += flash * vec3(.86, .94, 1.21) * (.37 + f);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  skyMaterial = material
  const sky = new THREE.Mesh(new THREE.SphereGeometry(138, 28, 18), material)
  sky.renderOrder = -20
  sky.frustumCulled = false
  sky.name = 'original-sky'
  return sky
}

export function updateOriginalSurfaceUniforms(
  time: number,
  flash: number,
  bang: number,
  torch: number,
  camera: THREE.Camera,
  world: World,
) {
  if (skyMaterial) {
    skyMaterial.uniforms.clock.value = time
    skyMaterial.uniforms.flash.value = flash
  }
  for (const material of [districtMaterial, handMaterial]) {
    if (!material) continue
    const u = material.uniforms
    u.clock.value = time
    u.flash.value = flash
    u.bang.value = bang
    u.torch.value = torch
    camera.getWorldPosition(u.origin.value)
    camera.getWorldDirection(forward)
    u.forward.value.copy(forward)
    world.fillZombieLights(lampArray, flameArray)
  }
}
