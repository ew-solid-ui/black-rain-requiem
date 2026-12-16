import * as THREE from 'three'

/* --------------------------------------------------------------------------
 * 原版 engine.js 的程序化颗粒贴图（stoneMap），决定皮肤毛孔、布纹、皮革等细节
 * -------------------------------------------------------------------------- */
let seed = 319005195
function rnd() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
const rr = (a = 0, b = 1) => a + rnd() * (b - a)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)

function noiseField(n: number, scales: Array<[number, number]>) {
  const a = new Float32Array(n * n)
  for (const [f, g] of scales) {
    const b = Float32Array.from({ length: f * f }, () => rr(-g, g))
    for (let j = 0, l = 0; j < n; j++) {
      const y = (j * f) / n
      const k = Math.floor(y)
      const v = smooth(y - k)
      const r = k * f
      const q = ((k + 1) % f) * f
      for (let i = 0; i < n; i++) {
        const x = (i * f) / n
        const m = Math.floor(x)
        const s = smooth(x - m)
        const t = (m + 1) % f
        a[l++] += lerp(lerp(b[r + m], b[r + t], s), lerp(b[q + m], b[q + t], s), v)
      }
    }
  }
  return a
}

function stoneMap() {
  const n = 1024
  const a = noiseField(n, [
    [4, 0.18],
    [8, 0.13],
    [16, 0.09],
    [32, 0.08],
    [64, 0.06],
    [128, 0.05],
    [256, 0.06],
    [512, 0.04],
    [1024, 0.07],
  ])
  const b = noiseField(n, [
    [3, 0.35],
    [6, 0.21],
    [12, 0.11],
    [25, 0.083],
    [50, 0.034],
    [160, 0.024],
    [512, 0.012],
  ])
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const k = i * 4
    const h = a[i]
    const v = b[i]
    data[k] = (128 + 260 * h) & 255
    data[k + 1] = (128 + 770 * (h - a[(i + 1) % (n * n)])) & 255
    data[k + 2] = (128 + 770 * (h - a[(i + n) % (n * n)])) & 255
    data[k + 3] = (128 + 240 * v) & 255
  }
  const t = new THREE.DataTexture(data, n, n)
  t.wrapT = t.wrapS = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

const common = /* glsl */ `
uniform float clock,flash,bang,torch,reflected,mist;
uniform vec3 forward,origin,sun;
uniform vec4 lamps[12],flames[8];
uniform sampler2D grain,brick;
float sunlight(vec3 p,vec3 n){return 1.;}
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

const vert = /* glsl */ `
#include <skinning_pars_vertex>
attribute vec3 tint;
attribute float kind;
varying vec3 pos,nrm,albedo,lit,localP,localN;varying float mat;varying vec2 st;
${common}
void main(){
 vec3 transformed=position,objectNormal=normal;
 #include <skinbase_vertex>
 #include <skinning_vertex>
 #include <skinnormal_vertex>
 vec4 w=modelMatrix*vec4(transformed,1.);pos=w.xyz;localP=position;localN=normal;nrm=normalize(mat3(modelMatrix)*objectNormal);st=uv;mat=kind;albedo=tint;
 lit=lightAt(pos,nrm);
 gl_Position=projectionMatrix*viewMatrix*w;
}`

const frag = /* glsl */ `
varying vec3 pos,nrm,albedo,lit,localP,localN;varying float mat;varying vec2 st;
${common}
void main(){
 vec3 n=normalize(nrm),v=normalize(cameraPosition-pos);if(dot(n,v)<0.)n=-n;
 vec3 base=albedo;vec2 uv=abs(n.y)>.68?pos.xz:vec2(abs(n.x)>.68?pos.z:pos.x,pos.y);
 float metallic=0.,wet=.11,ao=1.;vec3 emission=vec3(0.);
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
 }else if(mat>8.5){
  vec4 corr=texture2D(grain,uv*1.912);
  if(mat<9.5){base*=.82+wear*.61;wet=.085;}
  else if(mat<10.5){
   float scar=smoothstep(.604,.746,.61*corr.r+.29*b.a+.10*a.r+wear*.22);
   base*=.87+.55*wear+.18*(corr.r-.42);
   base=mix(base,vec3(.209,.115,.056),scar*.9);wet=.286;metallic=.69;
  }
  else if(mat<11.5){base*=.72+wear*.81+.27*texture2D(grain,uv*vec2(1.5,.074)).r;wet=.118;}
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
 float hemi=n.y*.5+.5;float vis=sunlight(pos,n);float nl=sat(dot(n,sun))*vis;
 vec3 env=mix(vec3(.104,.134,.16),vec3(.51,.63,.748),hemi)+vec3(.31,.365,.43)*nl;env*=.79+.21*vis;
 env+=flash*vec3(.62,.72,.93)*(.35+nl);
 float fres=pow(1.-sat(dot(n,v)),4.);
 float lobe=pow(sat(dot(normalize(sun+v),n)),42.);
 vec3 spec=vec3(.62,.77,.88)*wet*(lobe*.82*vis+fres*.39)*(a.r+.47);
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
}`

const lampArray = Array.from({ length: 12 }, () => new THREE.Vector4())
const flameArray = Array.from({ length: 8 }, () => new THREE.Vector4())

let material: THREE.ShaderMaterial | null = null

/** 感染者共用的原版 surface() 着色器材质 */
export function getZombieMaterial(): THREE.ShaderMaterial {
  if (material) return material
  const brick = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  brick.needsUpdate = true
  material = new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 },
      flash: { value: 0 },
      bang: { value: 0 },
      torch: { value: 0.702 },
      reflected: { value: 0 },
      mist: { value: 0.022 },
      forward: { value: new THREE.Vector3(0, 0, -1) },
      origin: { value: new THREE.Vector3() },
      sun: { value: new THREE.Vector3(-0.28, 0.56, -0.81).normalize() },
      lamps: { value: lampArray },
      flames: { value: flameArray },
      grain: { value: stoneMap() },
      brick: { value: brick },
    },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.DoubleSide,
  })
  return material
}

export interface ZombieLightSource {
  fillZombieLights(lamps: THREE.Vector4[], flames: THREE.Vector4[]): void
}

const tmpForward = new THREE.Vector3()

/** 每帧同步相机/手电/枪口焰/闪电/火光，让着色器与原版光照一致 */
export function updateZombieUniforms(
  time: number,
  flash: number,
  bang: number,
  torch: number,
  camera: THREE.Camera,
  world: ZombieLightSource,
) {
  if (!material) return
  const u = material.uniforms
  u.clock.value = time
  u.flash.value = flash
  u.bang.value = bang
  u.torch.value = torch
  camera.getWorldPosition(u.origin.value)
  camera.getWorldDirection(tmpForward)
  u.forward.value.copy(tmpForward)
  world.fillZombieLights(lampArray, flameArray)
}
