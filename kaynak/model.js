// The stool, built from measurements and product photos. 1 unit = 10 cm, floor at y = 0.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const { Vector2: V2, Vector3: V3 } = THREE;
const TAU = Math.PI * 2;

/* ---------- geometry helpers ---------- */

// Profile polyline [r, y, fillet] -> smooth points for a lathe.
function profile(pts, arc = 6) {
  const out = [];
  pts.forEach(([r, y, f = 0], i) => {
    const p = new V2(r, y), a = pts[i - 1], b = pts[i + 1];
    if (!f || !a || !b) return out.push(p);
    const u = new V2(a[0], a[1]).sub(p), v = new V2(b[0], b[1]).sub(p);
    const d = Math.min(f, u.length() * .49, v.length() * .49);
    const s = p.clone().add(u.setLength(d)), e = p.clone().add(v.setLength(d));
    out.push(s.clone().add(u.clone().setLength(d * .02)));
    for (let k = 0; k <= arc; k++) {
      const t = k / arc, m = 1 - t;
      out.push(new V2(m * m * s.x + 2 * m * t * p.x + t * t * e.x, m * m * s.y + 2 * m * t * p.y + t * t * e.y));
    }
    out.push(e.clone().add(v.clone().setLength(d * .02)));
  });
  return out;
}
const lathe = (pts, seg = 96, arc) => new THREE.LatheGeometry(profile(pts, arc), seg);

// Tapered tube swept along a path in the (r, y) plane.
function sweep(path, dims, rings = 56, seg = 28) {
  const curve = new THREE.CurvePath();
  const P = profile(path, 10).map(p => new V3(p.x, p.y, 0));
  for (let i = 1; i < P.length; i++) curve.add(new THREE.LineCurve3(P[i - 1], P[i]));
  const lens = [0]; for (let i = 1; i < P.length; i++) lens.push(lens[i - 1] + P[i].distanceTo(P[i - 1]));
  const L = lens.at(-1);
  // keep the path's own corners, add even samples between
  const ts = [...new Set([...lens.map(l => l / L), ...Array.from({ length: rings }, (_, i) => i / (rings - 1))].map(t => +t.toFixed(5)))].sort((a, b) => a - b);
  const pos = [], idx = [];
  const at = t => {
    const l = t * L; let i = 1; while (i < lens.length - 1 && lens[i] < l) i++;
    const k = (l - lens[i - 1]) / Math.max(1e-6, lens[i] - lens[i - 1]);
    return P[i - 1].clone().lerp(P[i], THREE.MathUtils.clamp(k, 0, 1));
  };
  ts.forEach((t, i) => {
    const p = at(t), T = at(Math.min(1, t + .014)).sub(at(Math.max(0, t - .014))).normalize();
    const N = new V3(-T.y, T.x, 0), [w, h, n] = dims(t);
    for (let j = 0; j < seg; j++) {
      const a = j / seg * TAU, c = Math.cos(a), s = Math.sin(a), e = 2 / n;
      const x = Math.sign(c) * Math.abs(c) ** e * w, y = Math.sign(s) * Math.abs(s) ** e * h;
      pos.push(p.x + N.x * y, p.y + N.y * y, x);
      if (i) { const A = (i - 1) * seg + j, B = (i - 1) * seg + (j + 1) % seg; idx.push(A, A + seg, B, B, A + seg, B + seg); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ---------- surface textures, drawn once on the GPU ---------- */

const surfaceShader = /* glsl */`
precision highp float;
uniform int mode;      // 0 crocodile top, 1 crocodile side (tiles in x), 2 smooth leather, 3 foam
uniform int want;      // 0 normal, 1 tint
uniform vec2 span;     // size in world units
uniform vec2 px;
in vec2 vUv; out vec4 o;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+7.1));}
float vn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  #define W(c) vec2(per>0.?mod((c).x,per):(c).x,(c).y)
  return mix(mix(h1(W(i)),h1(W(i+vec2(1,0))),f.x),mix(h1(W(i+vec2(0,1))),h1(W(i+vec2(1,1))),f.x),f.y);}
float fbm(vec2 p,float per){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p,per);p=p*2.+(per>0.?vec2(0,3.7):vec2(9.1,3.7));per*=2.;a*=.5;}return s;}
vec2 cells(vec2 q,float per,float jit){ // border distance, cell id
  float r0=floor(q.y);vec2 m=vec2(9),ms;float best=9.,id=0.;
  for(int pass=0;pass<2;pass++){float d2=9.;
    for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
      float r=r0+float(j),ox=.5*mod(r,2.),c=floor(q.x-ox)+float(i);
      vec2 k=vec2(per>0.?mod(c,per):c,r),h=h2(k)-.5;
      vec2 s=vec2(c+.5+ox,r+.5)+h*jit-q;
      if(pass==0){float d=dot(s,s);if(d<best){best=d;ms=s;id=h1(k+3.3);}}
      else if(dot(s-ms,s-ms)>1e-5)d2=min(d2,dot(.5*(s+ms),normalize(s-ms)));
    }
    if(pass==1)m.x=d2;}
  return vec2(m.x,id);}
vec3 surf(vec2 p){ // height, border, id
  float per=span.x;
  if(mode==0){
    vec2 w=vec2(fbm(p*.9,0.),fbm(p*.9+17.,0.))-.5;
    vec2 q=p+w*.55;float a=.42;q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
    float big=smoothstep(2.1,.2,length(p-vec2(-.5,.3)));
    vec2 c=cells(q*mix(vec2(9.,14.5),vec2(6.4,11.),big),0.,.4);
    float b=smoothstep(0.,.2,c.x);
    return vec3(b*.0085+(c.y-.5)*.0022*b+fbm(p*2.,0.)*.03,b,c.y);
  }
  if(mode==1){
    float n=floor(span.x*6.6);
    float t=p.x/span.x*6.28318;
    vec2 w=vec2(sin(t*3.+p.y*4.)+.6*sin(t*7.+1.3),sin(t*4.+.7)+.7*sin(t*9.+p.y*3.)+.4*sin(t*17.))*vec2(.05,.03);
    vec2 q=(p+w)*vec2(n/span.x,11.5);
    vec2 c=cells(q,n,.36);float b=smoothstep(0.,.18,c.x);
    float f=floor(span.x*2.);
    return vec3(b*.0095+(c.y-.5)*.0026*b+fbm(p*vec2(f/span.x,1.6),f)*.035,b,c.y);
  }
  if(mode==2){float f=floor(span.x*1.6),g=floor(span.x*46.);
    return vec3(fbm(p*vec2(f/span.x,2.2),f)*.05+vn(p*vec2(g/span.x,46.),g)*.0011+vn(p*vec2(g*2./span.x,92.),g*2.)*.0006,1.,.5);}
  float g=floor(span.x*22.);float v=vn(p*vec2(g/span.x,22.),g)*.6+vn(p*vec2(g*2./span.x,44.),g*2.)*.4;
  float pore=smoothstep(.62,.8,vn(p*vec2(g*1.5/span.x,33.),floor(g*1.5)));
  return vec3(v*.012-pore*.02,1.-pore,v);
}
void main(){
  vec2 p=(vUv-(mode==0?.5:0.))*span,e=span*px*1.2;
  vec3 a=surf(p);
  if(want==1){float c=mix(.42,1.,a.y)*mix(.8,1.,a.z);o=vec4(vec3(c),1);return;}
  float hx=surf(p+vec2(e.x,0)).x-surf(p-vec2(e.x,0)).x,hy=surf(p+vec2(0,e.y)).x-surf(p-vec2(0,e.y)).x;
  vec3 n=normalize(vec3(-hx/(2.*e.x),-hy/(2.*e.y),1.));
  o=vec4(n*.5+.5,1);
}`;

export function makeSurfaces(renderer, big) {
  const S = big ? 2048 : 1024, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false,
    uniforms: { mode: { value: 0 }, want: { value: 0 }, span: { value: new V2() }, px: { value: new V2() } },
    vertexShader: 'out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: surfaceShader,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const draw = (mode, want, sx, sy, w, h) => {
    const rt = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, depthBuffer: false });
    const u = mat.uniforms; u.mode.value = mode; u.want.value = want; u.span.value.set(sx, sy); u.px.value.set(1 / w, 1 / h);
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
    return rt.texture;
  };
  const t = {
    crocTop: draw(0, 0, 4.2, 4.2, S, S), crocTopTint: draw(0, 1, 4.2, 4.2, S / 2, S / 2),
    crocSide: draw(1, 0, 6.2832, 1.2, S, S / 4), crocSideTint: draw(1, 1, 6.2832, 1.2, S, S / 4),
    flatTop: draw(2, 0, 4.2, 4.2, S / 2, S / 2), flatSide: draw(2, 0, 6.2832, 1.2, S, S / 4),
    foam: draw(3, 0, 3.1416, 1, S / 2, S / 4),
  };
  quad.geometry.dispose(); mat.dispose();
  return t;
}

/* ---------- materials ---------- */

export function makeMaterials(tex) {
  const std = o => new THREE.MeshStandardMaterial(o);
  const leather = () => new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: .3, iridescenceIOR: 1.9, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420 });
  const foam = std({ color: '#d6c396', roughness: 1, normalMap: tex.foam, normalScale: new V2(.55, .55) });
  return {
    top: leather(), side: leather(),
    thread: std({ color: '#c8c8cc', roughness: .5, metalness: .4 }),
    lining: std({ color: '#1c1c1e', roughness: .95, side: THREE.BackSide }),
    foam,
    board: std({ color: '#08080a', roughness: .9 }),
    chrome: std({ color: '#eef0f3', metalness: 1, roughness: .07 }),
    satin: std({ color: '#d4d6da', metalness: 1, roughness: .2 }),
    black: std({ color: '#2b2b30', metalness: .75, roughness: .36 }),
    rubber: std({ color: '#0d0d0f', roughness: .5 }),
    orange: std({ color: '#ff5a12', roughness: .45 }),
  };
}

// Colours; the grain (croc or smooth) is chosen separately.
export const LEATHERS = {
  bordo: { color: '#5e1016', smooth: '#470a10', metalness: .15, roughness: .42, coat: .3, thread: '#2a0709', room: '#231315' },
  siyah: { color: '#121214', metalness: .1, roughness: .4, coat: .4, thread: '#26262a', room: '#d2ccc2' },
  gumus: { color: '#cfcfd4', metalness: 1, roughness: .23, thread: '#c6c7cb', room: '#cabfe0' },
  holo: { color: '#e4e7ef', metalness: .9, roughness: .3, iri: 1, thread: '#d5d9e4', room: '#a6b39c' },
};
export function dressLeather(mats, tex, L, croc) {
  const tint = croc && L.metalness < .5;
  for (const [m, s] of [[mats.top, 'Top'], [mats.side, 'Side']]) {
    m.color.set(croc ? L.color : L.smooth || L.color); m.metalness = L.metalness; m.roughness = L.roughness;
    m.clearcoat = L.coat || 0; m.clearcoatRoughness = .28; m.iridescence = L.iri || 0;
    m.normalMap = tex[(croc ? 'croc' : 'flat') + s]; m.normalScale.setScalar(croc ? 1 : .6);
    m.map = tint ? tex['croc' + s + 'Tint'] : null; m.needsUpdate = true;
  }
  mats.thread.color.set(L.thread);
}

/* ---------- parts ---------- */

export function makeGeometry() {
  const G = {};
  // seat, local y = 0 at its underside
  G.top = lathe([[1.952, .965], [1.95, .99], [1.9, 1.045, .06], [1.55, 1.09, .3], [.7, 1.115, .4], [0, 1.12]].map(p => p), 160, 8);
  { // planar uv so the hide lies flat on top
    const p = G.top.attributes.position, uv = G.top.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4.2 + .5, p.getZ(i) / 4.2 + .5);
  }
  G.side = lathe([[1.78, 0], [1.9, .0, .05], [1.985, .1, .1], [2.012, .5, .5], [1.985, .9, .12], [1.955, .955]], 160, 8);
  {
    const p = G.side.attributes.position, uv = G.side.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i) * 2, p.getY(i) / 1.2);
  }
  G.piping = new THREE.TorusGeometry(1.957, .013, 10, 200).rotateX(Math.PI / 2).translate(0, .96, 0);
  G.stitch = new THREE.CapsuleGeometry(.0085, .036, 3, 6).rotateX(Math.PI / 2);
  G.lining = lathe([[1.8, .01], [1.93, .06, .05], [1.95, .9, .1], [1.86, 1.02, .1], [0, 1.09]], 72);
  G.foam = lathe([[0, .1], [1.86, .1, .03], [1.915, .5, .4], [1.86, 1.0, .12], [1.2, 1.05, .3], [0, 1.075]], 120, 8);
  {
    const p = G.foam.attributes.position, uv = G.foam.attributes.uv, n = G.foam.attributes.normal;
    for (let i = 0; i < p.count; i++) Math.abs(n.getY(i)) > .7 ? uv.setXY(i, p.getX(i) / 3.1416, p.getZ(i)) : uv.setXY(i, uv.getX(i) * 4, p.getY(i));
  }
  G.board = lathe([[0, 0], [1.86, 0, .02], [1.86, .1, .02], [0, .1]], 96);

  // swivel mechanism, y = 0 at the face that meets the seat
  const ring = new THREE.Shape().absarc(0, 0, .78, 0, TAU);
  ring.holes.push(new THREE.Path().absarc(0, 0, .3, 0, TAU, true));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU + TAU / 24, r = i % 3 === 1 ? .64 : .67;
    ring.holes.push(new THREE.Path().absarc(Math.cos(a) * r, Math.sin(a) * r, i % 3 === 1 ? .045 : .028, 0, TAU, true));
  }
  G.flange = toCreasedNormals(new THREE.ExtrudeGeometry(ring, { depth: .03, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, curveSegments: 32 }), .5).rotateX(Math.PI / 2);
  G.dome = lathe([[0, -.46], [.13, -.46, .01], [.2, -.46, .02], [.2, -.3, .03], [.34, -.27, .08], [.46, -.12, .1], [.56, -.035, .03], [.6, -.03]], 72);
  G.lever = new THREE.CylinderGeometry(.032, .032, 1.3, 16).rotateZ(Math.PI / 2).translate(1.0, 0, 0);
  G.paddle = new THREE.SphereGeometry(1, 32, 20).scale(.27, .035, .1).translate(1.82, 0, 0);

  // screw, head down, shaft up
  const th = [[0, -.045], [.05, -.045], [.085, -.02, .02], [.09, 0, .005], [.04, .002]];
  for (let i = 0; i < 16; i++) th.push([.043, .02 + i * .022], [.033, .031 + i * .022]);
  th.push([.02, .39], [0, .395]);
  G.screw = lathe(th, 28, 3);
  G.hex = new THREE.CircleGeometry(.036, 6).rotateX(Math.PI / 2).translate(0, -.0465, 0);

  // gas piston
  G.column = lathe([[0, 1.18], [.285, 1.18, .01], [.285, 2.9, .025], [.2, 2.9], [.2, 2.8]], 72);
  G.collar = lathe([[.29, 2.86], [.3, 2.865, .01], [.3, 2.93, .015], [.17, 2.945, .01], [.165, 2.9]], 72);
  G.pip = new THREE.SphereGeometry(.018, 16, 12);
  G.rod = lathe([[0, 1.5], [.15, 1.5, .01], [.15, 3.3, .01], [.125, 3.33, .01], [.125, 3.62, .015], [0, 3.62]], 56);
  G.button = lathe([[.055, 3.6], [.055, 3.71, .02], [0, 3.715]], 28);

  // spider base
  G.hub = lathe([[0, .8], [.36, .8, .03], [.42, .86, .03], [.42, 1.2, .02], [.475, 1.235, .015], [.47, 1.265, .015], [.36, 1.36, .015], [.29, 1.365]], 96);
  G.arm = sweep([[.28, 1.02], [1.22, 1.3, .2], [2.8, .84, .18], [2.88, .56]], t => {
    const k = THREE.MathUtils.smoothstep(t, 0, .9);
    return [THREE.MathUtils.lerp(.175, .118, k), THREE.MathUtils.lerp(.195, .118, k), THREE.MathUtils.lerp(2.7, 2, k)];
  });
  G.cuff = lathe([[0, .535], [.1, .535, .01], [.124, .55, .008], [.124, .59, .01], [.1, .6]], 40);

  // caster: origin on the floor under the swivel axis, wheel axis along z
  const R = .262, hood = new THREE.Shape();
  hood.absarc(0, 0, .288, -.35, Math.PI + .75, false); hood.absarc(0, 0, .268, Math.PI + .75, -.35, true);
  G.hood = toCreasedNormals(new THREE.ExtrudeGeometry(hood, { depth: .37, bevelSize: .006, bevelThickness: .006, bevelSegments: 2, curveSegments: 40 }), .5).translate(0, R, -.185);
  G.wheel = lathe([[.2, .035], [R, .05, .02], [R, .17, .03], [.245, .21, .03], [.2, .214, .006], [.17, .212, .006], [.16, .222, .01], [0, .222]], 56).rotateX(Math.PI / 2);
  G.wheel.computeBoundingSphere();
  G.web = new THREE.CylinderGeometry(.2, .2, .1, 32).rotateX(Math.PI / 2);
  G.neck = lathe([[0, .46], [.085, .46, .01], [.085, .52, .01], [.075, .535, .01], [0, .535]], 32);
  G.pin = lathe([[.04, .52], [.04, .66, .01], [.055, .67, .008], [.055, .71, .02], [0, .72]], 24);
  return G;
}

export const SEAT_Y = 3.3;

export function buildStool(G, M, shadows) {
  const root = new THREE.Group(), P = {};
  const grp = n => { const g = new THREE.Group(); root.add(g); return P[n] = g; };
  const add = (g, geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadows && cast; g.add(m); return m; };

  const cover = grp('cover');
  add(cover, G.top, M.top); add(cover, G.side, M.side); add(cover, G.piping, M.side, false); add(cover, G.lining, M.lining, false);
  const N = 210, st = new THREE.InstancedMesh(G.stitch, M.thread, N), o = new THREE.Object3D();
  for (let i = 0; i < N; i++) { const a = i / N * TAU; o.position.set(Math.cos(a) * 1.914, 1.035, Math.sin(a) * 1.914); o.rotation.set(0, -a, 0); o.updateMatrix(); st.setMatrixAt(i, o.matrix); }
  cover.add(st);

  add(grp('foam'), G.foam, M.foam);
  const board = grp('board'); add(board, G.board, M.board);
  const mech = grp('mech'); add(mech, G.flange, M.black); add(mech, G.dome, M.black);
  const lever = P.lever = new THREE.Group(); lever.position.y = -.17; lever.rotation.y = 2.5; mech.add(lever);
  add(lever, G.lever, M.satin); add(lever, G.paddle, M.rubber);

  const screws = grp('screws');
  P.screw = [0, 1, 2, 3].map(i => {
    const a = i / 4 * TAU + TAU / 24 + TAU / 12, s = new THREE.Group();
    s.position.set(Math.cos(a) * .64, 0, Math.sin(a) * .64); screws.add(s);
    add(s, G.screw, M.satin); add(s, G.hex, M.rubber, false); return s;
  });

  const column = grp('column'); add(column, G.column, M.chrome); add(column, G.collar, M.rubber);
  for (const a of [.55, .8]) { const p = add(column, G.pip, M.satin, false); p.position.set(Math.sin(a) * .284, 2.76, Math.cos(a) * .284); }
  const rod = grp('rod'); add(rod, G.rod, M.chrome); add(rod, G.button, M.orange);

  const base = grp('base'); add(base, G.hub, M.chrome);
  P.caster = []; P.wheels = [];
  const yaw = [.5, -.9, 2.2, .15, -2.4];
  const casters = grp('casters');
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + Math.PI / 2;
    const arm = new THREE.Group(); arm.rotation.y = -a; base.add(arm); add(arm, G.arm, M.chrome);
    const cuff = add(arm, G.cuff, M.rubber, false); cuff.position.x = 2.88;
    const c = new THREE.Group(); c.position.set(Math.cos(a) * 2.88, 0, Math.sin(a) * 2.88); c.userData.yaw = yaw[i] - a; casters.add(c);
    const b = new THREE.Group(); b.position.x = -.07; c.add(b);
    add(b, G.hood, M.chrome);
    const w = new THREE.Group(); w.position.y = .262; b.add(w);
    add(w, G.wheel, M.rubber); add(w, G.wheel, M.rubber).rotation.y = Math.PI; add(w, G.web, M.rubber, false);
    add(c, G.neck, M.rubber); add(c, G.pin, M.satin);
    P.caster.push(c); P.wheels.push(w);
  }
  return { root, P };
}
