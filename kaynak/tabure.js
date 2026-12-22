// Scroll-driven stage: reads the chapters in the page and poses the stool for each one.
import * as THREE from 'three';
import { makeSurfaces, makeMaterials, makeGeometry, buildStool, dressLeather, LEATHERS, SEAT_Y } from './model.js';

const { Vector3: V3, Color, MathUtils: MU } = THREE;
const track = document.querySelector('.track'), view = track.querySelector('.view'), canvas = view.querySelector('canvas');
const chapters = [...track.querySelectorAll('.ch')], copies = chapters.map(c => c.querySelector('.copy'));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const NIGHT = new Color('#000000');

/* ---------- studio light, computed per direction ---------- */
const envMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, toneMapped: false,
  uniforms: { room: { value: new Color() }, lit: { value: 0 } },
  vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: /* glsl */`
  varying vec3 d;uniform vec3 room;uniform float lit;
  float box(vec3 n,float az,float el,vec2 s,float soft){ // soft-edged rectangle on the sphere
    float a=atan(n.x,n.z)-az;a=mod(a+3.14159,6.28318)-3.14159;float e=asin(clamp(n.y,-1.,1.))-el;
    vec2 q=abs(vec2(a*cos(el),e))-s;return smoothstep(soft,-soft,max(q.x,q.y));}
  void main(){vec3 n=normalize(d);
    float up=n.y*.5+.5;
    vec3 dark=vec3(.02+.2*smoothstep(.35,1.,up));
    dark+=vec3(.05,.052,.06)*smoothstep(-.1,-.9,n.y);
    vec3 day=room*mix(.4,1.05,smoothstep(.1,.85,up));
    day*=1.-.86*box(n,-.55,.1,vec2(.17,.9),.08);   // black flags give the chrome its dark bands
    day*=1.-.8*box(n,.95,.0,vec2(.14,.8),.08);
    day*=1.-.75*box(n,2.2,.1,vec2(.25,.8),.12);day*=1.-.75*box(n,-1.95,.1,vec2(.2,.8),.12);
    vec3 c=mix(dark,day,lit);
    float k=mix(1.,.8,lit);
    c+=vec3(1.,.99,.97)*box(n,.35,1.05,vec2(.42,.2),.07)*9.*k;     // overhead key
    c+=vec3(.93,.96,1.)*box(n,-1.25,.3,vec2(.13,.75),.05)*6.*k;    // left strip
    c+=vec3(1.,.98,.95)*box(n,1.5,.25,vec2(.2,.6),.09)*4.2*k;      // right panel
    c+=vec3(.9,.95,1.)*box(n,2.75,.35,vec2(.1,.6),.04)*7.*k;       // rim, back right
    c+=vec3(1.)*box(n,-2.5,.5,vec2(.22,.3),.08)*4.*k;              // rim, back left
    c+=vec3(.9,.93,1.)*box(n,.15,.05,vec2(.05,.5),.05)*1.6*k;      // thin front line
    gl_FragColor=vec4(c,1.);}`,
});

let renderer, scene, cam, env = {}, pmrem, envScene, tex, mats, main, mirror, floor, sun, catcher;
function envFor(key, room) {
  if (env[key]) return env[key];
  envMat.uniforms.lit.value = room ? 1 : 0; if (room) envMat.uniforms.room.value.set(room);
  return env[key] = pmrem.fromScene(envScene, 0, .1, 100, { size: small ? 256 : 512 }).texture;
}

/* ---------- poses, one per chapter ---------- */
// az/el degrees, ty target height, h/w visible world size, sx/sy where the stool sits on screen (fraction from centre)
const REST = { cover: 0, foam: 0, board: 0, mech: 0, screws: 0, column: 0, rod: 0, casters: 0, base: 0, lift: 0, seatTurn: 0, turn: 0, roll: 0, refl: 1, night: 1, label: 0, d1: 0, d2: 0, d3: 0 };
const POSES = [
  { az: 14, el: 15, ty: 2.3, h: 9.5, w: 7.4, sx: 0, sy: .172, m: { h: 9.2, w: 6.7, sy: .15 } },
  { az: -38, el: 24, ty: 3.8, h: 4.1, w: 3.3, sx: .27, sy: .02, seatTurn: 50, refl: 0, m: { h: 3.6, w: 3.3, sx: 0, sy: -.18 } },
  { az: -12, el: 13, ty: 4.95, h: 6.4, w: 7, sx: -.23, sy: 0, cover: 2.35, seatTurn: 90, refl: 0, d1: 1, m: { h: 7, w: 7.9, sx: -.065, sy: -.16 } },
  { az: 32, el: -9, ty: 3.35, h: 2.9, w: 4, sx: .16, sy: .02, cover: 4.2, foam: 3, board: 2.6, mech: .35, screws: -.05, seatTurn: 182, refl: 0, m: { h: 4, w: 2.75, sx: 0, sy: -.13 } },
  { az: 22, el: 7, ty: 3.35, h: 7.6, w: 5.6, sx: -.2, sy: .02, lift: 1, seatTurn: 300, refl: 1, m: { h: 9, w: 6.7, sx: 0, sy: -.15 } },
  { az: 36, el: 50, ty: .75, h: 7.6, w: 7.6, sx: .2, sy: -.02, cover: 7, foam: 6.4, board: 6, mech: 5.4, screws: 5, rod: 5, column: 5, refl: .4, d2: 1, m: { h: 9, w: 7, sx: 0, sy: -.15 } },
  { az: 24, el: 8, ty: .6, h: 2.5, w: 2.7, sx: -.1, sy: .06, cover: 7, foam: 6.4, board: 6, mech: 5.4, screws: 5, rod: 5, column: 5, roll: 7, turn: -70, refl: .8, focus: 1, m: { h: 3.6, w: 2.6, sx: 0, sy: -.16 } },
  { az: 24, el: 11, ty: 5.35, h: 15, w: 9.6, sx: .0, sy: .065, cover: 6.1, foam: 4.75, board: 4.3, mech: 3.65, screws: 2.85, rod: 1.9, column: 1.8, base: .95, turn: -34, seatTurn: 160, refl: 0, label: 1, m: { h: 14.5, w: 8.2, sy: .06, turn: 6 } },
  { az: 20, el: 17, ty: 2.2, h: 7.1, w: 7, sx: .18, sy: .02, night: 0, refl: .5, seatTurn: 360, turn: 0, m: { h: 7.8, w: 6.8, sx: 0, sy: -.17 } },
].map(p => ({ ...REST, focus: 0, ...p }));

const S = { ...POSES[0] };
let small, W, H, raw = 0, cur = -1, dirty = true, visible = true, centres = [];
let drag = 0, dragV = 0, intro = calm ? 1 : 0, spin = 0, leather = 'bordo', custom = '#1f4d3a';
const roomNow = new Color(LEATHERS.bordo.room), roomTo = roomNow.clone(), bg = new Color(), tmp = new Color();
const smoother = t => (t = MU.clamp(t, 0, 1), t * t * t * (t * (t * 6 - 15) + 10));

function measure() {
  small = innerWidth <= 900; W = view.clientWidth; H = view.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 2 : 1.75) * [1, .75, .6][level]);
  renderer.setSize(W, H, false); nameLabels();
  const top = track.getBoundingClientRect().top + scrollY;
  centres = chapters.map((c, i) => i ? top + c.offsetTop + c.offsetHeight / 2 - innerHeight / 2 : top);
  fitPoses(); readScroll(); dirty = true;
}
// Hero, layers and (on phones) the picker: fit the stool into the space the text leaves free.
function fitPoses() {
  const box = i => { const p = chapters[i].querySelector('.pin').getBoundingClientRect(), c = copies[i]; return { top: c.offsetTop, bottom: c.offsetTop + c.offsetHeight, h: p.height }; };
  const put = (i, from, to, size, ty) => { const o = small ? POSES[i].m : POSES[i], f = Math.max(.25, (to - from) / H); o.h = size / f; o.sy = (from + to) / 2 / H - .5; o.ty = ty; };
  const a = box(0), b = box(7), n = POSES.length - 1, c = box(n);
  put(0, a.bottom + 18, a.h - 14, 5.9, 1.95);
  put(7, b.bottom + 14, b.h - 10, 12.3, 5.45);
  if (small) put(n, 60, c.top - 4, 5.9, 1.95);
}
function readScroll() {
  const y = scrollY, n = centres.length - 1;
  let p = n;
  for (let i = 0; i < n; i++) if (y < centres[i + 1]) { p = i + Math.max(0, (y - centres[i]) / (centres[i + 1] - centres[i])); break; }
  raw = p;
}
function pose(p) {
  const i = Math.min(Math.floor(p), POSES.length - 2), f = calm ? Math.round(p - i) : smoother((p - i - .16) / .68);
  const A = POSES[i], B = POSES[i + 1], a = small && A.m || {}, b = small && B.m || {};
  for (const k in S) if (k !== 'm') S[k] = MU.lerp(a[k] ?? A[k], b[k] ?? B[k], f);
  // the piston demonstrates itself: up, down, settle
  if (i === 3 || i === 4) { const t = p - 4; S.lift = calm ? (Math.round(p) === 4 ? .8 : 0) : Math.max(0, Math.sin(MU.clamp((t + .42) / .84, 0, 1) * Math.PI)) * 1.05; }
}

function place({ P }, night) {
  const seat = SEAT_Y + S.lift;
  P.cover.position.y = seat + S.cover; P.foam.position.y = seat + S.foam; P.board.position.y = seat + S.board;
  P.mech.position.y = seat + S.mech; P.screws.position.y = seat + S.screws - .035;
  P.column.position.y = S.column; P.rod.position.y = S.rod + S.lift;
  const t = MU.degToRad(S.turn), s = t + MU.degToRad(S.seatTurn) + spin;
  for (const k of ['cover', 'foam', 'board', 'mech', 'screws']) P[k].rotation.y = s;
  P.column.rotation.y = P.base.rotation.y = P.casters.rotation.y = t;
  P.casters.position.y = S.casters; P.base.position.y = S.base;
  P.caster.forEach((c, i) => c.rotation.y = MU.lerp(c.userData.yaw, -(i / 5 * Math.PI * 2 + Math.PI / 2) + Math.PI / 2 + .5, S.focus));
  P.wheels.forEach(w => w.rotation.z = S.roll);
  const gone = S.cover > 6.6; // fully out of frame
  for (const k of ['cover', 'foam', 'board', 'mech', 'screws', 'column', 'rod']) P[k].visible = !gone;
}

const look = new V3();
function render() {
  pose(cur);
  const inn = 1 - Math.pow(1 - intro, 4);
  place(main); place(mirror);
  const aspect = W / H, tan = Math.tan(MU.degToRad(cam.fov / 2));
  const room = small ? 1 : (Math.abs(S.sx) > .1 ? 1 - Math.abs(S.sx) * 1.6 : 1);
  const dist = Math.max(S.h / 2 / tan, S.w / 2 / (tan * aspect * room)) * (1 + (1 - inn) * .25);
  const az = MU.degToRad(S.az) + drag + (1 - inn) * -1.5, el = MU.degToRad(S.el);
  look.set(0, S.ty, 0);
  if (S.focus) { // lean toward the front caster
    const a = MU.degToRad(S.turn + 144); look.x += Math.sin(a) * 2.8 * S.focus; look.z += Math.cos(a) * 2.8 * S.focus;
  }
  cam.position.set(look.x + Math.sin(az) * Math.cos(el) * dist, look.y + Math.sin(el) * dist, look.z + Math.cos(az) * Math.cos(el) * dist);
  cam.lookAt(look); cam.aspect = aspect;
  cam.setViewOffset(W, H, -S.sx * W, -S.sy * H, W, H); cam.updateProjectionMatrix();

  // lights go down, the room changes, lights come up
  const day = S.night < .5, dip = calm ? 1 : Math.min(1, Math.abs(S.night - .5) * 2 / .7 + .04);
  scene.environment = day ? envFor(leather === 'ozel' ? 'ozel' + custom : leather, LEATHERS[leather].room) : envFor('night');
  scene.environmentIntensity = (day ? 1 : 1.1) * dip * inn;
  sun.intensity = (day ? 1.3 : .8) * dip * inn;
  bg.copy(NIGHT); if (day) bg.lerp(tmp.copy(roomNow), Math.max(0, 1 - S.night * 2));
  scene.background = bg;
  floor.uniforms.bg.value.copy(bg); floor.uniforms.refl.value = S.refl * inn * (day ? .16 : .3);
  floor.uniforms.glow.value = (day ? .07 : .045) * dip * inn;
  floor.visible = S.el > 0; mirror.root.visible = S.refl > .02 && S.el > 0;
  floorMesh.visible = catcher.visible = S.el > 0;
  catcher.material.opacity = day ? .34 : .5;
  sun.castShadow = S.cover < .5 || S.focus > .5;
  // text over the stage follows the colour that is on screen now, not the one it is heading to
  const zemin = '#' + bg.getHexString(), ink = .2126 * bg.r + .7152 * bg.g + .0722 * bg.b > .18 ? '#000' : '#fff';
  view.style.backgroundColor = zemin;
  if (zemin !== shown) { shown = zemin; track.style.setProperty('--room', zemin); track.style.setProperty('--ink', ink); }
  renderer.render(scene, cam);
  overlay();
}

/* ---------- labels and dimensions drawn over the 3D ---------- */
const svg = view.querySelector('svg'), NS = 'http://www.w3.org/2000/svg';
const PARTS = [ // name, detail, anchor, side
  ['Deri kılıf|Deri', 'Rengini siz seçersiniz|', () => [1.99, SEAT_Y + S.cover + .55], 1],
  ['Oturma süngeri|Sünger', '10–11 cm kalınlık|10–11 cm', () => [1.9, SEAT_Y + S.foam + .6], -1],
  ['Döner mekanizma|Mekanizma', '360° dönüş|360°', () => [.76, SEAT_Y + S.mech], 1],
  ['Montaj vidaları|Vidalar', '4 adet', () => [.62, SEAT_Y + S.screws + .15], -1],
  ['Piston', 'Yükseklik ayarı|Yükseklik', () => [.28, 2.2 + S.column], 1],
  ['Örümcek ayak|Ayak', 'Ø 65 cm', () => [1.3, 1.25 + S.base], -1],
  ['Tekerlekler|Teker', '5 adet', () => [2.7, .3 + S.casters], 1],
];
const el = (n, p, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.append(e); return e; };
const labels = PARTS.map(p => { const g = el('g', svg, { class: 'tag' }); const l = el('path', g), d = el('circle', g, { r: 3 }), a = el('text', g, { class: 'n' }), b = el('text', g, { class: 's' }); return { g, l, d, a, b }; });
const nameLabels = () => labels.forEach((L, i) => [L.a, L.b].forEach((t, k) => { const [big, tiny] = PARTS[i][k].split('|'); t.textContent = small ? tiny ?? big : big; }));
const dims = [['d1', '40 cm'], ['d1', '10–11 cm'], ['d2', '65 cm']].map(([k, t]) => { const g = el('g', svg, { class: 'dim' }); const l = el('path', g), x = el('text', g); x.textContent = t; return { k, g, l, x }; });
const proj = new V3();
const toScreen = (x, y, z) => { proj.set(x, y, z).project(cam); return [(proj.x * .5 + .5) * W, (-proj.y * .5 + .5) * H]; };
function overlay() {
  const az = MU.degToRad(S.az) + drag, rx = Math.cos(az), rz = -Math.sin(az); // screen-right on the ground
  const lab = smoother((S.label - .8) / .2);
  labels.forEach((L, i) => {
    L.g.style.opacity = lab; if (!lab) return;
    const [r, y] = PARTS[i][2](), side = PARTS[i][3];
    let [x, sy] = toScreen(rx * r * side, y, rz * r * side);
    if (i === 6) main.P.caster.map(c => { c.getWorldPosition(proj); return toScreen(proj.x, proj.y + .27, proj.z); }).forEach(q => { if (q[0] > x || !L.seen) { [x, sy] = q; L.seen = 1; } }), L.seen = 0;
    const edge = small ? (side > 0 ? W - 14 : 14) : W / 2 + S.sx * W + side * Math.min(W * .36, H * .52, W / 2 - 170);
    const ly = sy - (small ? 4 : 0), stop = small ? edge : edge - side * 12;
    L.l.setAttribute('d', `M${x} ${sy}L${small ? edge : stop} ${sy}`); L.d.setAttribute('cx', x); L.d.setAttribute('cy', sy);
    for (const [t, dy] of [[L.a, small ? -8 : -2], [L.b, small ? 17 : 19]]) { t.setAttribute('x', edge); t.setAttribute('y', sy + dy); t.setAttribute('text-anchor', small ? (side > 0 ? 'end' : 'start') : (side > 0 ? 'start' : 'end')); }
  });
  dims.forEach((D, i) => {
    const o = smoother((S[D.k] - .75) / .25); D.g.style.opacity = o; if (!o) return;
    let a, b, n, up;
    if (i === 0) { const y = SEAT_Y + 1.5; a = toScreen(-rx * 1.92, y, -rz * 1.92); b = toScreen(rx * 1.92, y, rz * 1.92); n = [0, 1]; up = 1; }
    if (i === 1) { const q = 2.16; a = toScreen(rx * q, SEAT_Y + .1, rz * q); b = toScreen(rx * q, SEAT_Y + 1.03, rz * q); n = [1, 0]; }
    if (i === 2) { a = toScreen(-rx * 3.25, 0, -rz * 3.25); b = toScreen(rx * 3.25, 0, rz * 3.25); const c = toScreen(Math.sin(az) * 3.45, 0, Math.cos(az) * 3.45); a[1] = b[1] = c[1]; n = [0, 1]; }
    const t = 7; D.l.setAttribute('d', `M${a}L${b}M${a[0] - n[0] * t} ${a[1] - n[1] * t}l${n[0] * 2 * t} ${n[1] * 2 * t}M${b[0] - n[0] * t} ${b[1] - n[1] * t}l${n[0] * 2 * t} ${n[1] * 2 * t}`);
    D.x.setAttribute('x', (a[0] + b[0]) / 2 + n[0] * 14); D.x.setAttribute('y', (a[1] + b[1]) / 2 + (up ? -12 : n[1] ? 30 : 6)); D.x.setAttribute('text-anchor', n[1] ? 'middle' : 'start');
  });
}

/* ---------- loop: draws only when something moves ---------- */
let slow = 0, moved = false, last = 0, floorMesh, spinTo = 0;
let before = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!visible) { last = now; return; }
  const real = Math.min(1, (now - last) / 1000 || .016), dt = Math.min(.05, real); last = now;
  let move = dirty; dirty = false;
  if (cur !== raw) { const d = raw - cur; cur = calm || Math.abs(d) < .0004 ? raw : cur + d * (1 - Math.exp(-real * 9)); move = true; }
  if (intro < 1) { intro = Math.min(1, intro + dt / 1.9); move = true; }
  if (!holding && (Math.abs(dragV) > .001)) { drag += dragV * dt; dragV *= Math.exp(-dt * 3.2); move = true; }
  if (!holding && Math.abs(cur - raw) > .01 && drag) { drag *= Math.exp(-dt * 4); if (Math.abs(drag) < .001) drag = 0; }
  if (spin !== spinTo) { const d = spinTo - spin; spin = Math.abs(d) < .002 ? spinTo : spin + d * (1 - Math.exp(-dt * 4)); move = true; }
  if (Math.abs(roomNow.r - roomTo.r) + Math.abs(roomNow.g - roomTo.g) + Math.abs(roomNow.b - roomTo.b) > .002) { roomNow.lerp(roomTo, 1 - Math.exp(-dt * 6)); move = true; }
  // weak device: below ~25 fps while moving, draw fewer pixels
  const gap = now - before; before = now;
  if (move && moved && gap > 40 && gap < 400) { if (++slow > 14 && level < 2) { level++; slow = 0; measure(); } } else if (move && slow) slow -= .5;
  moved = move;
  if (move) render();
}
function fadeCopy() {
  if (lost) return;
  copies.forEach((c, i) => {
    if (!c || i === copies.length - 1) return;
    const d = Math.abs(raw - i), o = calm ? (d < .5 ? 1 : 0) : 1 - MU.smoothstep(d, .2, .42);
    c.style.opacity = o; c.style.visibility = o ? 'visible' : 'hidden';
    c.style.transform = calm ? '' : `translateY(${(i - raw) * 60}px)`;
  });
  const n = copies.length - 1, o = MU.smoothstep(raw, n - .45, n - .2);
  copies[n].style.opacity = o; copies[n].style.visibility = o ? 'visible' : 'hidden';
}

/* ---------- drag to turn ---------- */
let shown = '', level = 0, lost = false, holding = false, px = 0, pt = 0;
function wireDrag() {
  const zone = track;
  zone.addEventListener('pointerdown', e => { if (e.target.closest('a,button,label,input,.copy .panel')) return; if (e.pointerType === 'mouse' && e.button) return; holding = true; px = e.clientX; pt = e.timeStamp; dragV = 0; track.classList.add('grab'); });
  addEventListener('pointermove', e => { if (!holding) return; const d = -(e.clientX - px) / W * 4.2; drag += d; dragV = MU.clamp(d / Math.max(.008, (e.timeStamp - pt) / 1000), -5, 5); px = e.clientX; pt = e.timeStamp; dirty = true; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { holding = false; if (calm) dragV = 0; track.classList.remove('grab'); });
}

/* ---------- public: leather choice ---------- */
function setLeather(k, grain, hex) {
  if (k === 'ozel') {
    custom = hex; const c = new Color(hex), h = {}; c.getHSL(h);
    const room = '#' + new Color().setHSL(h.h, Math.min(.22, h.s * .4), h.l < .45 ? .74 : .05).getHexString();
    LEATHERS.ozel = { color: hex, metalness: .12, roughness: .34, coat: .5, thread: '#' + c.clone().multiplyScalar(.55).getHexString(), room };
  }
  const same = leather === k; leather = k;
  dressLeather(mats, tex, LEATHERS[k], grain !== 'duz'); roomTo.set(LEATHERS[k].room);
  if (!same && !calm) spinTo += Math.PI * 2 / 3;
  if (calm) roomNow.copy(roomTo);
  for (const key in env) if (key.startsWith('ozel') && key !== 'ozel' + custom) { env[key].dispose(); delete env[key]; }
  dirty = true;
}

/* ---------- start ---------- */
function start() {
  small = innerWidth <= 900;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(24, 1, .5, 120);
  pmrem = new THREE.PMREMGenerator(renderer); envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), envMat));
  tex = makeSurfaces(renderer, !small); mats = makeMaterials(tex);
  const G = makeGeometry();
  main = buildStool(G, mats, true); scene.add(main.root);
  mirror = buildStool(G, mats, false); mirror.root.scale.y = -1; scene.add(mirror.root);

  sun = new THREE.DirectionalLight('#fff', 1); sun.position.set(3.2, 11, 4.5);
  sun.shadow.mapSize.setScalar(1024); sun.shadow.radius = small ? 7 : 12; sun.shadow.blurSamples = 14; sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 24 });
  scene.add(sun, sun.target);

  floor = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { bg: { value: new Color() }, refl: { value: 0 }, glow: { value: 0 } },
    vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;uniform vec3 bg;uniform float refl,glow;
      void main(){float r=length(p);float g=exp(-r*r*.05);
      float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)/255.;
      gl_FragColor=vec4(bg+glow*g+n*g,1.-refl*smoothstep(9.,2.,r));
      #include <colorspace_fragment>
      }`,
  });
  floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), floor); floorMesh.rotation.x = -Math.PI / 2; floorMesh.renderOrder = 1; scene.add(floorMesh);
  catcher = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: .4, depthWrite: false }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.y = .002; catcher.receiveShadow = true; catcher.renderOrder = 2; scene.add(catcher);

  const chosen = n => document.querySelector(`input[name=${n}]:checked`)?.value;
  setLeather(chosen('deri') in LEATHERS ? chosen('deri') : 'bordo', chosen('doku'));
  roomNow.copy(roomTo); spinTo = spin = 0;
  document.documentElement.classList.add('uc-boyut');
  measure(); cur = raw; fadeCopy(); render();
  addEventListener('scroll', () => { readScroll(); fadeCopy(); }, { passive: true });
  new ResizeObserver(measure).observe(view); addEventListener('resize', measure); addEventListener('load', measure);
  new IntersectionObserver(e => { visible = !lost && e[0].isIntersecting; dirty = true; }).observe(track);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; visible = false; copies.forEach(c => c.removeAttribute('style')); track.removeAttribute('style'); document.documentElement.classList.remove('uc-boyut'); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  wireDrag(); requestAnimationFrame(frame);
  new ResizeObserver(() => { if (!lost) { fitPoses(); dirty = true; } }).observe(copies[copies.length - 1]); // colour row opens and closes
  window.tabure = { setLeather, at(p) { intro = 1; cur = raw = p; spin = spinTo; roomNow.copy(roomTo); render(); }, get state() { return { cur, raw, drag, level }; } };
}
try { start(); } catch (e) { console.warn('3B sahne açılamadı', e); document.documentElement.classList.remove('uc-boyut'); }
document.dispatchEvent(new Event('tabure-hazir'));
