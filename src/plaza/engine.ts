// @ts-nocheck
/*
 * 3D 광장 — 전북교육청 청사 앞 광장에 업무 분류별 게르(몽골 부스)를 세우고,
 * 부스 안내원(교직원 캐릭터)에게 말을 걸면 그 업무의 도구를 홀로그램 카드로 띄움.
 * 좌표: site(x=동, y=북, m, 원점 본관 중심) → three(x, 높이, -y)
 */
import * as THREE from 'three';
import { makeHQ } from './hq';
import { animChibi, blob, makeChibi, makeChief, toon, toonGrad, type Chibi } from './chibi';
import { makeSurround, WATER_T } from './surround';
import { findPath } from './path';
import { makeFame, ledTopTex, type FameData } from './fame';
import { bubble, disposeSprite, lookOpt, makeCrowd, nameTag, playEmote, textSprite, type Emote, type Look } from './crowd';
import { makeLobby, type Lobby } from './lobby';
import { makeJJ, JJ_OFF } from './jj';
import { makeSchools } from './schools';
import { makeSky, makeEnv, makePost, grassMaterial, paverTex, flagTex, plantTrees, worldGrain, TREE_T } from './look';

export interface PlazaTool {
  sid: string;
  title: string;
  tag: string; // 교직원 제작·교육청 배포·외부 공공
  who: string;
  what: string;
  run: string;
}
export interface PlazaTent {
  label: string;
  color: string;
  prop: string;
  tools: PlazaTool[];
}
export type Mode = 'auto' | 'day' | 'night';
export type Ev =
  | { type: 'ready' }
  | { type: 'near'; tent: number | 'desk' | 'fame' | 'chief' | null }
  | { type: 'fame' }
  | { type: 'chief'; quote: string }
  | { type: 'talk'; tent: number | 'desk' | null }
  | { type: 'world'; world: 'out' | 'in' }
  | { type: 'drone'; on: boolean; alt?: number; landed?: boolean; to?: string }
  | { type: 'focus'; rect: { x: number; y: number; w: number; h: number } | null; kind?: 'card' | 'book'; from?: { x: number; y: number; w: number; h: number } }
  | { type: 'page'; page: number; pages: number; cards: PlazaTool[] }
  | { type: 'hover'; tool: PlazaTool | null }
  | { type: 'select'; tool: PlazaTool | null; slot: number | null }
  | { type: 'clock'; text: string; night: boolean };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const W = (x: number, y: number, h = 0) => V(x, h, -y);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeBack = (t: number) => {
  const c1 = 1.4, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const C3 = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t));
const FONT = "'Plaza SUIT', 'SUIT Variable', 'Pretendard Variable', 'Noto Sans CJK KR', sans-serif";
const DISPLAY = "'Plaza Edu', 'Plaza SUIT', 'Noto Sans CJK KR', sans-serif";

/* ── 부지 배치 ── */
const LAT = 35.804403, LNG = 127.102486;
const MAIN = [[-42.6, -17.7], [-34.1, -33.0], [7.2, -10.1], [34.8, 10.7], [43.1, 21.2], [18.6, 23.0], [11.6, 15.0], [4.0, 8.1]];
const FRONT = [[7.2, -10.1], [9.5, -19.5], [19.5, -19.5], [52.0, -1.2], [44.0, 9.5], [34.8, 10.7]];
const ANNEX = [[-46, -63], [-17, -50], [0, -87], [-31, -101]];
const SITE = {
  plaza: [[-14, -28], [10, -12], [52, -1], [70, 2], [80, -12], [30, -44], [-6, -46]],
  parking: [[-46, -16], [4, 9], [18, 24], [46, 24], [42, 62], [-22, 56], [-62, 18]],
};
// 전면동 앞면 방향과 바깥 법선
const FA = [19.5, -19.5], FB = [52.0, -1.2];
const FL = Math.hypot(FB[0] - FA[0], FB[1] - FA[1]);
const FN = [(FB[1] - FA[1]) / FL, -(FB[0] - FA[0]) / FL]; // 남동쪽
const FM = [(FA[0] + FB[0]) / 2, (FA[1] + FB[1]) / 2];
// 부스 둥근 마당: 앞면에서 48m 앞 광장
const RING_D = 48, R = 26;
const CS = [FM[0] + FN[0] * RING_D, FM[1] + FN[1] * RING_D];
// 게이트타워 바닥(대략)
const TOWER = (() => {
  const ang = Math.atan2(-1.2 - -19.5, 52.0 - 19.5), c = [47.5, 9.5], hw = 9.5, hd = 7.5;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  // three 회전(rotation.y=ang)은 site 좌표에서 시계 반대 → site 회전 각도는 ang
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [c[0] + x * ca + z * sa, c[1] + x * sa - z * ca]);
})();
const BLOCKS = [MAIN, FRONT, ANNEX, TOWER];

function inPoly(p: number[], poly: number[][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, rep = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const out: string[] = [];
  let line = '';
  const push = (s: string) => out.push(s);
  const words = text.split(/\s+/).filter(Boolean);
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width <= maxW) {
      line = test;
      continue;
    }
    if (line) push(line);
    line = '';
    // 한 낱말이 너무 길면 글자 단위로 자름
    let cur = '';
    for (const ch of w) {
      if (g.measureText(cur + ch).width > maxW) {
        push(cur);
        cur = ch;
      } else cur += ch;
    }
    line = cur;
  }
  if (line) push(line);
  if (out.length > maxLines) {
    const keep = out.slice(0, maxLines);
    let last = keep[maxLines - 1];
    while (last && g.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    keep[maxLines - 1] = last + '…';
    return keep;
  }
  return out;
}

/* ── 해 위치 (jbe-hq-3d-map 과 같은 계산) ── */
const kstNow = () => {
  const d = new Date(Date.now() + 9 * 3600e3);
  return { h: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600, doy: Math.floor((+d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5) };
};
function sunAt(h: number) {
  const doy = kstNow().doy, lat = (LAT * Math.PI) / 180;
  const dec = ((23.44 * Math.sin((2 * Math.PI * (284 + doy)) / 365)) * Math.PI) / 180;
  const solar = h + ((LNG - 135) * 4) / 60;
  const H = ((solar - 12) * 15 * Math.PI) / 180;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  return { el, az };
}

/* ── 캐릭터 생김새 — 부스마다 고정 ── */
const SKINS = ['#ffdcc4', '#f9d2b4', '#ffe3cf', '#f3c9a8'];
const HAIRS = ['#2b2320', '#3d2b22', '#5a3b28', '#1f1f28', '#6b4a33', '#2e2a3a'];
const STYLES = ['short', 'bob', 'pony', 'side', 'bun', 'curly'] as const;
const TOPS = ['#3a457f', '#4f8f5a', '#c0584a', '#2f6fb3', '#7a5ea8', '#b7863a', '#2fa39a', '#5b6575', '#d07a3a', '#3f6e8c'];
/** 도구 구분 표 색 — 목록 화면의 구분 표(SourceTag)와 같게 */
const TAG_COL: Record<string, { bg: string; fg: string; line?: string }> = {
  '교직원 제작': { bg: '#1f7ae0', fg: '#ffffff' },
  '교육청 배포': { bg: '#2f3a73', fg: '#ffffff', line: '#ffffff' },
  '외부 공공': { bg: '#0f9a72', fg: '#ffffff' },
};
const LINES_TONE = ['#2f6fb3', '#e8554e', '#3a457f', '#4f8f5a', null, null];

export function createPlaza(host: HTMLElement, tents: PlazaTent[], emit: (e: Ev) => void, opt: { quality: 'high' | 'low'; visited?: number[]; lobby: { tools: PlazaTool[]; popular: PlazaTool[]; fresh: PlazaTool[] }; me?: { name: string; look: Look }; fame?: FameData }) {
  const T = THREE;
  const high = opt.quality === 'high';
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!(window as any).__plazaShot });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1.25));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  // 고화질: 빛 번짐·색보정 후처리(느린 PC는 아래 '자동 낮춤'이 끔)
  let post = high ? makePost(renderer) : null;
  let bloomBase = 0.2;
  let perfDone = !high, perfT = 0, perfN = 0, perfLast = 0;
  const cv = renderer.domElement;
  cv.style.display = 'block';
  cv.style.width = '100%';
  cv.style.height = '100%';
  cv.style.touchAction = 'none';
  cv.setAttribute('aria-hidden', 'true');
  host.appendChild(cv);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, 0.3, 2400);
  scene.fog = new T.FogExp2('#dfeaf3', 0.0017); // 멀수록 뿌옇게(대기 원근)

  /* 빛 */
  const hemi = new T.HemisphereLight(0xeaf2ff, 0x8a8170, 1.6);
  const sun = new T.DirectionalLight(0xffffff, 2.3);
  const fill = new T.DirectionalLight(0xdfe8ff, 0.6);
  fill.position.set(-0.6, 0.5, -0.5);
  scene.add(hemi, sun, sun.target, fill);
  const SC = W((CS[0] + FM[0]) / 2, (CS[1] + FM[1]) / 2);
  if (high) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const s = sun.shadow.camera;
    s.left = -78;
    s.right = 78;
    s.top = 78;
    s.bottom = -78;
    s.near = 1;
    s.far = 400;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.05;
  }

  /* 하늘(구름·해 무리) + 환경맵 */
  const SKY = makeSky(1500);
  const skyU = SKY.U;
  const sky = SKY.mesh;
  scene.add(sky);
  const ENV = makeEnv(renderer, SKY.mat);
  let envKey = '';
  // 별
  const starG = new T.BufferGeometry();
  {
    const r = seeded(7), p: number[] = [];
    for (let i = 0; i < 1400; i++) {
      const a = r() * Math.PI * 2, e = Math.asin(0.08 + r() * 0.92);
      p.push(Math.cos(a) * Math.cos(e) * 1400, Math.sin(e) * 1400, Math.sin(a) * Math.cos(e) * 1400);
    }
    starG.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  }
  const starM = new T.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  scene.add(new T.Points(starG, starM));
  // 달
  const moonM = new T.SpriteMaterial({
    map: canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,250,235,1)');
      gr.addColorStop(0.35, 'rgba(255,248,225,1)');
      gr.addColorStop(0.42, 'rgba(255,240,210,.35)');
      gr.addColorStop(1, 'rgba(255,240,210,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }, false),
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const moon = new T.Sprite(moonM);
  moon.scale.set(150, 150, 1);
  scene.add(moon);

  /* 땅 */
  // 바닥: 잔디 없이 도시 바닥(포장·흙 빛). 청사 부지는 아래에서 판석 포장을 따로 깜
  const ground = new T.Mesh(new T.PlaneGeometry(2400, 2400), grassMaterial(6, { x: 0, z: 0, r: -40 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // 청사 주변 동네(건물·도로·공원) — 청사 3D 지도 자료 + OpenStreetMap
  const SUR = makeSurround(scene, {
    shadows: high,
    low: !high,
    // 가로수를 심지 않을 곳: 청사·광장·주차장·부스 마당
    avoid: (x, y) => BLOCKS.some((b) => inPoly([x, y], b)) || inPoly([x, y], SITE.plaza) || inPoly([x, y], SITE.parking) || Math.hypot(x - CS[0], y - CS[1]) < R + 9,
  });
  /* 전주교육지원청 동네(실제 자리: 동쪽 3.1km·북쪽 2.9km) — 「바로 가기」로 이동 */
  const JJ = makeJJ(scene, { shadows: high, onLoad: () => applyHour(hourShown) });
  /* 전주 시내 학교 154곳과 둘레 동네 — 가까이 가면 400m 칸씩 불러옴(「학교 바로 가기」로 이동) */
  const SCH = makeSchools(scene, { shadows: high, low: !high });
  let schT = 0;
  /** 걸어 다닐 수 있는 범위(본관 중심 반지름, m) — 넣어 둔 동네 전체 */
  const WALK_R = 620;
  const flat = (poly: number[][], mat: THREE.Material, y: number, uvSize = 0) => {
    const s = new T.Shape();
    s.moveTo(poly[0][0], poly[0][1]);
    poly.slice(1).forEach((p) => s.lineTo(p[0], p[1]));
    const geo = new T.ShapeGeometry(s);
    if (uvSize) {
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / uvSize, pos.getY(i) / uvSize);
    }
    const o = new T.Mesh(geo, mat);
    o.rotation.x = -Math.PI / 2;
    o.position.y = y;
    o.receiveShadow = true;
    scene.add(o);
    return o;
  };
  const paveTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#d6cfc1';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,110,95,.35)';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo(i * 32, 0);
      g.lineTo(i * 32, h);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i * 32);
      g.lineTo(w, i * 32);
      g.stroke();
    }
  });
  const parkTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#6f747b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9e9e4';
    for (let i = 0; i < 4; i++) g.fillRect(i * 32, 0, 2, h * 0.55);
    g.fillRect(0, h * 0.55, w, 2);
  });
  const PV = paverTex();
  const pave = new T.MeshStandardMaterial({ map: PV.map, normalMap: PV.normal, normalScale: new T.Vector2(0.8, 0.8), roughness: 0.82, envMapIntensity: 0.7 });
  // 청사 부지 판석 포장(본관·별관·부스 마당을 아우르는 원) — 주차장·광장 판보다 아래
  {
    const geo = new T.CircleGeometry(82, 96);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getY(i) / 6);
    const m = new T.Mesh(geo, pave);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(W(14, -40, 0.02));
    m.receiveShadow = true;
    scene.add(m);
  }
  flat(SITE.plaza, pave, 0.04, 6);
  flat(SITE.parking, worldGrain(new T.MeshStandardMaterial({ map: parkTex, roughness: 0.9 }), { scale: 5, amount: 0.7 }), 0.03, 10);
  // 둥근 부스 마당: 부스가 서는 고리길 + 가운데 원
  const FG = flagTex();
  const stoneTex = FG.map;
  const stoneM = () => new T.MeshStandardMaterial({ map: FG.map, normalMap: FG.normal, normalScale: new T.Vector2(0.9, 0.9), roughness: 0.8, envMapIntensity: 0.7 });
  stoneTex.repeat.set(1, 1);
  const ringPath = new T.Mesh(new T.RingGeometry(R - 5.2, R + 4.2, 96, 1), stoneM());
  {
    const pos = ringPath.geometry.attributes.position, uv = ringPath.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 7, pos.getY(i) / 7);
  }
  ringPath.rotation.x = -Math.PI / 2;
  ringPath.position.copy(W(CS[0], CS[1], 0.05));
  ringPath.receiveShadow = true;
  scene.add(ringPath);
  // 부스 마당은 잔디 없이 판석 포장(실제 청사 앞 광장처럼): 고리 안쪽 + 바깥 둘레
  {
    const yard = (geo: THREE.BufferGeometry, y: number) => {
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getY(i) / 6);
      const m = new T.Mesh(geo, pave);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(W(CS[0], CS[1], y));
      m.receiveShadow = true;
      scene.add(m);
    };
    yard(new T.CircleGeometry(R - 5.1, 96), 0.042);
    yard(new T.RingGeometry(R + 4.1, R + 30, 128, 1), 0.036);
  }
  const center = new T.Mesh(new T.CircleGeometry(6.5, 64), stoneM());
  center.rotation.x = -Math.PI / 2;
  center.position.copy(W(CS[0], CS[1], 0.055));
  center.receiveShadow = true;
  scene.add(center);
  // 고리 테두리 무늬
  for (const rr0 of [R - 5.2, R + 4.2, 6.5]) {
    const e = new T.Mesh(new T.RingGeometry(rr0 - 0.18, rr0 + 0.18, 128), new T.MeshStandardMaterial({ color: '#a8977a', roughness: 0.7 }));
    e.receiveShadow = true;
    e.rotation.x = -Math.PI / 2;
    e.position.copy(W(CS[0], CS[1], 0.07));
    scene.add(e);
  }
  // 청사 광장 → 부스 마당 길
  {
    const a = [FM[0] + FN[0] * 14, FM[1] + FN[1] * 14], b = [CS[0] - FN[0] * (R - 3), CS[1] - FN[1] * (R - 3)];
    const px = -FN[1], py = FN[0], hw = 3.2;
    flat([[a[0] + px * hw, a[1] + py * hw], [b[0] + px * hw, b[1] + py * hw], [b[0] - px * hw, b[1] - py * hw], [a[0] - px * hw, a[1] - py * hw]], stoneM(), 0.045, 7);
    // 가운데로 이어지는 짧은 길
    const c = [CS[0] - FN[0] * 6, CS[1] - FN[1] * 6];
    flat([[b[0] + px * 2.4, b[1] + py * 2.4], [c[0] + px * 2.4, c[1] + py * 2.4], [c[0] - px * 2.4, c[1] - py * 2.4], [b[0] - px * 2.4, b[1] - py * 2.4]], stoneM(), 0.046, 7);
  }

  /* 청사 */
  const NIGHT_MATS: [THREE.MeshStandardMaterial, number][] = [];
  const hqStart = scene.children.length;
  const HQ = makeHQ(T, scene, NIGHT_MATS, { onLoad: () => applyHour(hourShown) });
  const ENT = HQ.ENT;
  const BLOCK_NOW = [HQ.MAIN, FRONT, ANNEX, TOWER];
  let world: 'out' | 'in' = 'out';
  let lobby: Lobby | null = null;
  // 정문 앞(바깥) 한 점과 차양 기둥
  const doorSite = [ENT.door[0] + ENT.nrm[0] * 0.4, ENT.door[1] + ENT.nrm[1] * 0.4];
  const doorPt = W(doorSite[0], doorSite[1]);
  const canopyCols = [-1, 1].map((s2) => W(ENT.q[0] + ENT.tan[0] * s2 * 5 + ENT.nrm[0] * 6.4, ENT.q[1] + ENT.tan[1] * s2 * 5 + ENT.nrm[1] * 6.4));
  for (const o of scene.children.slice(hqStart)) o.traverse((m) => m.isMesh && ((m.castShadow = true), (m.receiveShadow = true)));

  /* 나무 */
  {
    const r = seeded(29);
    const spots: number[][] = [];
    const ok = (p: number[]) => {
      if (BLOCKS.some((b) => inPoly(p, b)) || inPoly(p, SITE.plaza) || inPoly(p, SITE.parking)) return false;
      if (SUR.inBuilding(p[0], p[1], 2.5) || SUR.onRoad(p[0], p[1], 1.2)) return false;
      const d = Math.hypot(p[0] - CS[0], p[1] - CS[1]);
      if (d < R + 7.5) return false;
      // 청사 앞 길·마당 입구는 비움
      const ux = p[0] - FM[0], uy = p[1] - FM[1], along = ux * FN[0] + uy * FN[1], side = Math.abs(-ux * FN[1] + uy * FN[0]);
      if (along > 0 && along < RING_D && side < 9) return false;
      return spots.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 5.5);
    };
    for (let i = 0; i < 2600 && spots.length < 190; i++) {
      const a = r() * Math.PI * 2, d = 34 + Math.pow(r(), 0.8) * 110;
      const p = [CS[0] - 20 + Math.cos(a) * d, CS[1] + 18 + Math.sin(a) * d];
      if (ok(p)) spots.push(p);
    }
    plantTrees(scene, spots, { seed: 29, detail: 2, shadows: high, scale: [0.7, 1.1], pineK: 0.25 });
  }

  const wind = { value: 0 };
  const grassMesh: THREE.InstancedMesh | null = null;

  /* 부스(행사용 고깔 부스) */
  const N = tents.length;
  const gapDir = Math.atan2(-FN[1], -FN[0]);
  const fullArc = Math.PI * 2 - (2 * 46 * Math.PI) / 180;
  const arc = Math.min(fullArc, N > 1 ? ((N - 1) * 8.4) / R : 0);
  const a0 = gapDir + Math.PI - arc / 2;
  const bandTex = (col: string) =>
    canvasTex(512, 64, (g, w, h) => {
      g.fillStyle = col;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.lineWidth = 5;
      g.beginPath();
      for (let x = 0; x <= w; x += 32) {
        g.moveTo(x, h * 0.25);
        g.lineTo(x + 16, h * 0.75);
        g.lineTo(x + 32, h * 0.25);
      }
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.fillRect(0, 2, w, 3);
      g.fillRect(0, h - 5, w, 3);
    });
  const roofTex = (col: string) =>
    canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#fbf8f1';
      g.fillRect(0, 0, w, h);
      g.fillStyle = col;
      for (let i = 0; i < 16; i += 2) g.fillRect((i / 16) * w + w / 64, 0, w / 32, h);
      g.fillRect(0, h * 0.86, w, h * 0.14);
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.fillRect(0, h * 0.885, w, 3);
    });
  const labelTex = (txt: string, col: string) =>
    canvasTex(640, 150, (g, w, h) => {
      g.font = `400 70px ${DISPLAY}`;
      const tw = Math.min(w - 40, g.measureText(txt).width + 120);
      const x = (w - tw) / 2;
      g.fillStyle = 'rgba(20,30,60,.82)';
      rr(g, x, 18, tw, h - 36, (h - 36) / 2);
      g.fill();
      g.fillStyle = col;
      g.beginPath();
      g.arc(x + 48, h / 2, 16, 0, 7);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillText(txt, x + 78, h / 2 + 4, tw - 100);
    }, false);
  const signTex = (txt: string, col: string) =>
    canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#7a5a3c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff7e8';
      rr(g, 14, 14, w - 28, h - 28, 18);
      g.fill();
      g.fillStyle = col;
      g.fillRect(14, 14, w - 28, 40);
      g.fillStyle = '#1e2430';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let fs = 76;
      g.font = `400 ${fs}px ${DISPLAY}`;
      while (g.measureText(txt).width > w - 70 && fs > 30) g.font = `400 ${(fs -= 4)}px ${DISPLAY}`;
      g.fillText(txt, w / 2, h / 2 + 22);
    }, false);

  // 밤에 바뀌는 재질 모음
  const tentGlow: THREE.MeshStandardMaterial[] = [];
  const doorGlow: THREE.MeshBasicMaterial[] = [];
  const bulbs: THREE.MeshBasicMaterial[] = [];
  const pools: THREE.MeshBasicMaterial[] = [];
  const signs: THREE.MeshBasicMaterial[] = [];
  const poolTex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,200,130,.9)');
    gr.addColorStop(0.45, 'rgba(255,180,100,.35)');
    gr.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }, false);
  const pool = (p: THREE.Vector3, r: number, op = 1) => {
    const m = new T.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
    m.userData.k = op;
    const o = new T.Mesh(new T.PlaneGeometry(r * 2, r * 2), m);
    o.rotation.x = -Math.PI / 2;
    o.position.copy(p).setY(0.09);
    o.renderOrder = 2;
    scene.add(o);
    pools.push(m);
  };

  interface TentObj {
    pos: THREE.Vector3;
    f: THREE.Vector3; // 문 → 마당 가운데 방향
    r: THREE.Vector3; // 마당에서 부스를 볼 때 오른쪽
    npc: Chibi;
    npcPos: THREE.Vector3;
    npcYaw: number;
    hit: THREE.Object3D[];
    mark: THREE.Sprite;
    label: THREE.Sprite;
    visited: boolean;
  }
  const TENTS: TentObj[] = [];
  const hitList: THREE.Object3D[] = [];
  // 행사용 고깔 부스(흔히 '몽골텐트') — 정사각 바닥, 은색 기둥, 뾰족한 흰 지붕, 흰 벽 + 아래 색 띠, 앞은 열림
  const S = 2.5, EH = 2.3, RH2 = 2.5; // 반폭, 처마 높이, 지붕 높이
  const RW = S; // 다른 곳(꼬마전구 등)에서 쓰는 부스 반폭
  const WH = EH;
  const canvasWall = (col: string) =>
    canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#fbfbf8';
      g.fillRect(0, 0, w, h);
      // 천 주름
      for (let x = 0; x < w; x += 32) {
        const gr = g.createLinearGradient(x, 0, x + 32, 0);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(0.5, 'rgba(120,120,110,.08)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x, 0, 32, h);
      }
      g.fillStyle = col;
      g.fillRect(0, h * 0.82, w, h * 0.18);
      g.fillStyle = 'rgba(255,255,255,.55)';
      g.fillRect(0, h * 0.82, w, 3);
    }, false);
  const roofGeo = (() => {
    // 네모 뿔 지붕 — 처마에서는 완만, 꼭대기로 갈수록 가파른 오목한 곡면(파고다)
    const pts: THREE.Vector2[] = [];
    const n = 14;
    for (let k = 0; k <= n; k++) {
      const v = k / n;
      const rad = (S + 0.12) * Math.SQRT2 * (1 - v) + 0.05 * v;
      pts.push(new T.Vector2(rad, EH + RH2 * Math.pow(v, 2.1)));
    }
    pts.reverse();
    const g0 = new T.LatheGeometry(pts, 4, Math.PI / 4).toNonIndexed();
    g0.computeVertexNormals();
    return g0;
  })();
  const poleM = new T.MeshStandardMaterial({ color: '#d7dbe0', metalness: 0.7, roughness: 0.3 });
  tents.forEach((tc, i) => {
    const ang = N > 1 ? a0 + (arc * i) / (N - 1) : a0;
    const sx = CS[0] + Math.cos(ang) * R, sy = CS[1] + Math.sin(ang) * R;
    const pos = W(sx, sy);
    const f = W(CS[0] - sx, CS[1] - sy).normalize();
    const rr2 = new T.Vector3().crossVectors(f.clone().negate(), V(0, 1, 0)).normalize();
    const g = new T.Group();
    g.position.copy(pos);
    g.rotation.y = Math.atan2(f.x, f.z);
    scene.add(g);
    const col = tc.color;
    const wt = canvasWall(col);
    // 벽: 뒤·왼쪽·오른쪽 (앞은 열어 둠). 밤에는 안쪽 불빛이 천에 비침
    const wallM = new T.MeshStandardMaterial({ color: '#ffffff', map: wt, roughness: 0.92, emissive: '#ffe2b8', emissiveMap: wt, emissiveIntensity: 0, side: T.DoubleSide, envMapIntensity: 0.8 });
    wallM.userData.glowK = 0.7;
    tentGlow.push(wallM);
    const wall = new T.Group();
    for (const [x, z, ry] of [[0, -S, 0], [-S, 0, Math.PI / 2], [S, 0, -Math.PI / 2]] as const) {
      const pl = new T.Mesh(new T.PlaneGeometry(S * 2, EH - 0.05), wallM);
      pl.position.set(x, (EH - 0.05) / 2, z);
      pl.rotation.y = ry;
      pl.castShadow = pl.receiveShadow = true;
      wall.add(pl);
    }
    g.add(wall);
    // 앞 양옆: 걷어 묶은 천
    for (const sd of [-1, 1]) {
      const fold = new T.Mesh(new T.CylinderGeometry(0.16, 0.22, EH - 0.1, 10), wallM);
      fold.position.set(sd * (S - 0.2), (EH - 0.1) / 2, S - 0.08);
      g.add(fold);
      const tie = new T.Mesh(new T.TorusGeometry(0.2, 0.025, 6, 16), toon(col));
      tie.rotation.x = Math.PI / 2;
      tie.position.set(sd * (S - 0.2), 1.2, S - 0.08);
      g.add(tie);
    }
    // 기둥 4개
    for (const [x, z] of [[-S, -S], [S, -S], [S, S], [-S, S]]) {
      const pl = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, EH, 8), poleM);
      pl.position.set(x, EH / 2, z);
      pl.castShadow = true;
      g.add(pl);
      const foot = new T.Mesh(new T.BoxGeometry(0.28, 0.12, 0.28), toon('#3b3f46'));
      foot.position.set(x, 0.06, z);
      g.add(foot);
    }
    // 지붕
    const roofM = new T.MeshStandardMaterial({ color: '#fbfbf7', roughness: 0.88, side: T.DoubleSide, emissive: '#ffe2b8', emissiveIntensity: 0, envMapIntensity: 0.8 });
    roofM.userData.glowK = 0.35;
    tentGlow.push(roofM);
    const roof = new T.Mesh(roofGeo, roofM);
    roof.castShadow = roof.receiveShadow = true;
    g.add(roof);
    const tip = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), poleM);
    tip.position.y = EH + RH2 + 0.05;
    g.add(tip);
    const rod = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.45, 6), poleM);
    rod.position.y = EH + RH2 + 0.25;
    g.add(rod);
    // 처마 가림막(빙 둘러 내린 천) + 색 줄
    const valT = canvasTex(512, 64, (g2, w, h) => {
      g2.fillStyle = '#fbfbf8';
      g2.fillRect(0, 0, w, h);
      g2.fillStyle = col;
      g2.fillRect(0, h - 12, w, 12);
    }, false);
    const valM = new T.MeshStandardMaterial({ map: valT, roughness: 0.9, side: T.DoubleSide, emissive: '#ffe2b8', emissiveMap: valT, emissiveIntensity: 0 });
    valM.userData.glowK = 0.4;
    tentGlow.push(valM);
    for (const [x, z, ry] of [[0, -S - 0.12, 0], [-S - 0.12, 0, Math.PI / 2], [S + 0.12, 0, -Math.PI / 2]] as const) {
      const v = new T.Mesh(new T.PlaneGeometry(S * 2 + 0.24, 0.34), valM);
      v.position.set(x, EH - 0.15, z);
      v.rotation.y = ry;
      g.add(v);
    }
    // 앞 처마: 업무 이름 현수막
    const banT = canvasTex(1024, 128, (g2, w, h) => {
      g2.fillStyle = '#fbfbf8';
      g2.fillRect(0, 0, w, h);
      g2.fillStyle = col;
      g2.fillRect(0, h - 16, w, 16);
      g2.fillRect(0, 0, w, 6);
      g2.fillStyle = '#1e2430';
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      let fs = 74;
      g2.font = `400 ${fs}px ${DISPLAY}`;
      while (g2.measureText(tc.label).width > w - 80 && fs > 30) g2.font = `400 ${(fs -= 4)}px ${DISPLAY}`;
      g2.fillText(tc.label, w / 2, h / 2 - 2);
    }, false);
    const banM = new T.MeshBasicMaterial({ map: banT, toneMapped: false, side: T.DoubleSide });
    signs.push(banM);
    const ban = new T.Mesh(new T.PlaneGeometry(S * 2 + 0.24, 0.62), banM);
    ban.position.set(0, EH - 0.29, S + 0.12);
    g.add(ban);
    // 안쪽: 흰 천 씌운 탁자
    const table = new T.Mesh(new T.BoxGeometry(2.2, 0.76, 0.7), toon('#ffffff'));
    table.position.set(0, 0.38, -S + 0.8);
    g.add(table);
    const skirt = new T.Mesh(new T.BoxGeometry(2.22, 0.18, 0.72), toon(col));
    skirt.position.set(0, 0.62, -S + 0.8);
    g.add(skirt);
    // 바닥 깔개
    const mat = new T.Mesh(new T.PlaneGeometry(S * 2 - 0.2, S * 2 - 0.2), toon('#e9e2d2'));
    mat.rotation.x = -Math.PI / 2;
    mat.position.y = 0.07;
    g.add(mat);
    const dz = S;
    // 부스 위 이름표
    const label = new T.Sprite(new T.SpriteMaterial({ map: labelTex(tc.label, col), transparent: true, depthWrite: false, toneMapped: false }));
    label.scale.set(4.6, 1.08, 1);
    label.position.copy(pos).setY(EH + RH2 + 1.0);
    label.renderOrder = 5;
    scene.add(label);
    // 밤 불빛
    pool(pos.clone().add(f.clone().multiplyScalar(dz + 1.2)), 2.6, 0.9);
    // 부스 안내원
    const r = seeded(101 + i * 17);
    const style = STYLES[i % STYLES.length];
    const npc = makeChibi({
      skin: SKINS[Math.floor(r() * SKINS.length)],
      hair: HAIRS[i % HAIRS.length],
      style,
      top: tc.prop === 'ladle' ? '#ffffff' : TOPS[i % TOPS.length],
      inner: tc.prop === 'ladle' ? '#ffffff' : ['#ffffff', '#f3efe6', '#e8f1fb'][i % 3],
      pants: ['#3b4256', '#4a4f5c', '#5b4a3c', '#2f3442'][i % 4],
      tie: tc.prop === 'ladle' ? null : LINES_TONE[(i * 5) % LINES_TONE.length],
      glasses: i % 3 === 1,
      prop: tc.prop,
      hat: tc.prop === 'ladle' ? 'chef' : null,
    });
    const npcPos = pos.clone().add(f.clone().multiplyScalar(dz + 0.9)).add(rr2.clone().multiplyScalar(0.95));
    npc.root.position.copy(npcPos);
    const npcYaw = Math.atan2(f.x, f.z);
    npc.root.rotation.y = npcYaw;
    scene.add(npc.root);
    // 머리 위 느낌표(아직 안 들른 부스)
    const mark = new T.Sprite(
      new T.SpriteMaterial({
        map: canvasTex(128, 128, (g2) => {
          g2.fillStyle = '#ffcf33';
          g2.beginPath();
          g2.arc(64, 58, 46, 0, 7);
          g2.fill();
          g2.beginPath();
          g2.moveTo(52, 98);
          g2.lineTo(64, 122);
          g2.lineTo(76, 98);
          g2.fill();
          g2.strokeStyle = '#ffffff';
          g2.lineWidth = 6;
          g2.beginPath();
          g2.arc(64, 58, 46, 0, 7);
          g2.stroke();
          g2.fillStyle = '#3a2a00';
          g2.font = `900 64px ${FONT}`;
          g2.textAlign = 'center';
          g2.textBaseline = 'middle';
          g2.fillText('!', 64, 62);
        }, false),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mark.scale.set(0.5, 0.5, 1);
    mark.renderOrder = 6;
    scene.add(mark);
    const hit = [wall, roof, npc.root];
    hit.forEach((o) => o.traverse((m) => (m.userData.tent = i)));
    hitList.push(...hit);
    TENTS.push({ pos, f, r: rr2, npc, npcPos, npcYaw, hit, mark, label, visited: Boolean(opt.visited?.includes(i)) });
  });

  /* 꼬마전구 줄 — 이웃한 부스 지붕 끝을 잇는 고리 */
  {
    const pts: THREE.Vector3[] = [];
    const lineM = new T.LineBasicMaterial({ color: '#5a4636' });
    const BCOL = ['#ffd36b', '#ff8b6b', '#8be0ff', '#b7ff8b', '#ffb3e6'];
    const eave = (t: TentObj, side: number) => t.pos.clone().add(t.r.clone().multiplyScalar(side * (RW + 0.1))).add(t.f.clone().multiplyScalar(RW)).setY(WH - 0.05);
    for (let k = 0; k < TENTS.length - 1; k++) {
      const a = eave(TENTS[k], 1), b = eave(TENTS[k + 1], -1);
      // 부스 순서와 r 방향이 반대일 수 있어 가까운 끝끼리 이음
      const a2 = eave(TENTS[k], -1), b2 = eave(TENTS[k + 1], 1);
      const [A, B] = a.distanceTo(b) < a2.distanceTo(b2) ? [a, b] : [a2, b2];
      const curve: THREE.Vector3[] = [];
      for (let n = 0; n <= 16; n++) {
        const u = n / 16;
        const p = A.clone().lerp(B, u);
        p.y -= Math.sin(u * Math.PI) * 0.55;
        curve.push(p);
        if (n % 2 === 1) pts.push(p.clone().add(V(0, -0.08, 0)));
      }
      scene.add(new T.Line(new T.BufferGeometry().setFromPoints(curve), lineM));
    }
    const bulbM = BCOL.map((c) => {
      const m = new T.MeshBasicMaterial({ color: c, toneMapped: false });
      m.userData.base = new T.Color(c);
      bulbs.push(m);
      return m;
    });
    const geo = new T.SphereGeometry(0.075, 8, 6);
    const inst = bulbM.map((m) => new T.InstancedMesh(geo, m, Math.max(1, Math.ceil(pts.length / BCOL.length))));
    const mtx = new T.Matrix4();
    const cnt = bulbM.map(() => 0);
    pts.forEach((p, n) => {
      const k = n % BCOL.length;
      mtx.makeTranslation(p.x, p.y, p.z);
      inst[k].setMatrixAt(cnt[k]++, mtx);
    });
    inst.forEach((im, k) => {
      im.count = cnt[k];
      scene.add(im);
    });
    pool(W(CS[0], CS[1]), 7, 0.5);
  }

  /* 가로등 */
  {
    const spots: THREE.Vector3[] = [];
    for (let k = 0; k < 14; k++) {
      const ang = gapDir + Math.PI * 0.12 + (k / 13) * Math.PI * 1.76;
      spots.push(W(CS[0] + Math.cos(ang) * (R + 5.6), CS[1] + Math.sin(ang) * (R + 5.6)));
    }
    const px = -FN[1], py = FN[0];
    for (let d = 16; d < RING_D - R; d += 9)
      for (const s of [-1, 1]) spots.push(W(FM[0] + FN[0] * d + px * s * 4.6, FM[1] + FN[1] * d + py * s * 4.6));
    const poleM = toon('#3b4256');
    spots.forEach((p) => {
      const pole = new T.Mesh(new T.CylinderGeometry(0.07, 0.1, 4.2, 8), poleM);
      pole.position.copy(p).setY(2.1);
      pole.castShadow = true;
      scene.add(pole);
      const head = new T.Mesh(new T.SphereGeometry(0.26, 14, 10), (() => {
        const m = new T.MeshBasicMaterial({ color: '#fff2d6', toneMapped: false });
        m.userData.base = new T.Color('#fff2d6');
        bulbs.push(m);
        return m;
      })());
      head.position.copy(p).setY(4.35);
      scene.add(head);
      pool(p, 4.2, 1);
    });
  }

  /* 명예의 전당: 부스 마당 한가운데 — 앞이 시작 자리(청사 반대편)를 봄 */
  const FAME = opt.fame ? makeFame(opt.fame, high) : null;
  if (FAME) {
    FAME.group.position.copy(W(CS[0], CS[1], 0.05));
    FAME.group.rotation.y = Math.atan2(FN[0], -FN[1]);
    scene.add(FAME.group);
    hitList.push(...FAME.hit);
  }
  const isFame = (o: THREE.Object3D | null) => {
    for (; o; o = o.parent) if (o.userData.fame) return true;
    return false;
  };
  // 청사 전광판: 슬로건 ↔ 최근 7일 인기 도구 TOP 5 번갈아
  const ledMat = (HQ.LED as THREE.Mesh | null)?.material as THREE.MeshBasicMaterial | undefined;
  const ledSlogan = ledMat?.map ?? null;
  const ledTop = opt.fame && ledMat ? ledTopTex(opt.fame) : null;

  /* 나(플레이어) */
  let me = makeChibi(lookOpt(opt.me?.look ?? { sk: 0, h: 0, st: 0, tp: 0, pn: 0, gl: 0, ht: 1, cp: 0 }));
  scene.add(me.root);
  // 밤에 캐릭터가 까맣게 묻히지 않게 — 제 색으로 살짝 밝힘
  const charMats = new Set<THREE.MeshToonMaterial>();
  const lift = (r: THREE.Object3D) =>
    r.traverse((o) => {
      const m = o.material;
      if (m && m.isMeshToonMaterial && !m.emissiveMap && !m.map && m.emissive && (m.emissive.getHex() === 0 || charMats.has(m))) {
        if (!charMats.has(m)) m.emissive.copy(m.color);
        if (!charMats.has(m)) m.emissiveIntensity = lastDarkK * 0.32;
        charMats.add(m);
      }
    });
  let lastDarkK = 0;
  [me.root, ...TENTS.map((t) => t.npc.root)].forEach(lift);
  /* 교육감: 청사에서 부스 마당으로 들어오는 길목 옆에서 맞이함 — 말 걸면 인사하고 인사말 한 구절 */
  const CHIEF_QUOTES = ['모두가 빛나게, 다함께 새롭게', '살아가는 힘을 키우는 전북교육', '교육은 속도가 아니라 방향입니다'];
  const chief = (() => {
    const c = makeChief();
    if (!c) return null;
    const along = R - 8, side = 2.8;
    const p = [CS[0] - FN[0] * along - FN[1] * side, CS[1] - FN[1] * along + FN[0] * side];
    const pos = W(p[0], p[1]);
    c.root.position.copy(pos);
    const yaw = Math.atan2(W(CS[0], CS[1]).x - pos.x, W(CS[0], CS[1]).z - pos.z);
    c.root.rotation.y = yaw;
    const tag = nameTag('천호성 교육감');
    tag.position.y = 1.64;
    c.root.add(tag);
    c.root.traverse((o) => (o.userData.chief = true));
    scene.add(c.root);
    lift(c.root);
    // 길목을 따라 오가는 방향(마당 쪽 길과 나란히)
    const tan = V(-FN[1], 0, -FN[0]).normalize();
    return { c, home: pos.clone(), pos, yaw, tan, bub: null as THREE.Sprite | null, bubT: 0, q: 0, seq: [] as [number, string][],
      target: null as THREE.Vector3 | null, restT: 3, busyT: 0, pointYaw: null as number | null, moving: false };
  })();
  const CS_W = W(CS[0], CS[1]);
  /** 교육감 몸짓 하나(표정 함께) — wave·bow·clap·cheer·point */
  const chiefDo = (k: string) => {
    if (!chief) return;
    if (k === 'wave') chief.c.wave = 1.1;
    else chief.c.once = k;
    chief.target = null;
    chief.busyT = Math.max(chief.busyT, k === 'point' ? 2.2 : 1.8);
  };
  const isChief = (o: THREE.Object3D | null) => {
    for (; o; o = o.parent) if (o.userData.chief) return true;
    return false;
  };
  const greetChief = () => {
    if (!chief || world !== 'out') return;
    const q = CHIEF_QUOTES[chief.q++ % CHIEF_QUOTES.length];
    // 손 모아 꾸벅 → 인사말(말하기) → 팔 뻗어 부스 마당 안내 → 손 흔들기
    chiefDo('bow');
    chief.seq = [[1.6, 'say:' + q], [4.6, 'point'], [7.0, 'wave']];
    chief.busyT = 8.2;
    // 나도 꾸벅 — 다른 사람에게도 보이는 인사
    playEmote(me, 'hi');
    P.yaw = Math.atan2(chief.pos.x - P.pos.x, chief.pos.z - P.pos.z);
    emit({ type: 'chief', quote: q });
  };
  // 내 이름표·말풍선
  let myTag = nameTag(opt.me?.name ?? '나', true);
  myTag.position.y = 1.78;
  me.root.add(myTag);
  let myBub: THREE.Sprite | null = null;
  let myBubT = 0;
  // 함께 접속한 사람들 — 광장·로비 따로
  const crowdG = { out: new T.Group(), in: new T.Group() };
  scene.add(crowdG.out);
  const crowd = makeCrowd({ groups: crowdG, lift });
  const meRing = new T.Mesh(
    new T.RingGeometry(0.46, 0.56, 32),
    new T.MeshBasicMaterial({ color: '#4fd1ff', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
  );
  meRing.rotation.x = -Math.PI / 2;
  meRing.renderOrder = 3;
  scene.add(meRing);
  // 클릭한 곳 표시
  const pin = new T.Mesh(new T.RingGeometry(0.25, 0.38, 24), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
  pin.rotation.x = -Math.PI / 2;
  scene.add(pin);
  // 갈 길: 바닥에 1m 간격 동그라미(곧게 가면 표시 안 함)
  const PATH_MAX = 500;
  const pathM = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const pathLine = new T.InstancedMesh(new T.CircleGeometry(0.16, 12).rotateX(-Math.PI / 2), pathM, PATH_MAX);
  pathLine.count = 0;
  pathLine.renderOrder = 4;
  pathLine.frustumCulled = false;
  scene.add(pathLine);
  const showPath = (pts: THREE.Vector3[]) => {
    pathLine.count = 0;
    if (pts.length < 2) {
      pathM.opacity = 0;
      return;
    }
    const m4 = new T.Matrix4();
    let prev = P.pos.clone(), carry = 0.9, n = 0;
    for (const q of pts) {
      const seg = Math.hypot(q.x - prev.x, q.z - prev.z);
      for (let d = carry; d < seg && n < PATH_MAX; d += 1.0) {
        const t = d / seg;
        m4.makeTranslation(prev.x + (q.x - prev.x) * t, 0.11, prev.z + (q.z - prev.z) * t);
        pathLine.setMatrixAt(n++, m4);
      }
      carry = Math.max(0, carry - seg) || (1.0 - ((seg - carry) % 1.0));
      prev = q;
    }
    pathLine.count = n;
    pathLine.instanceMatrix.needsUpdate = true;
    pathM.opacity = 0.9;
  };

  // 시작 자리: 부스 마당 안, 청사 반대편 — 청사 쪽을 보면 명예의 전당·부스·청사가 한눈에
  const start = W(CS[0] + FN[0] * 14, CS[1] + FN[1] * 14);
  const P = { pos: start.clone(), yaw: Math.atan2(-FN[0], FN[1]), speed: 0, target: null as THREE.Vector3 | null, goTalk: -1, goDoor: false, path: [] as THREE.Vector3[] };
  // 플레이어가 청사를 보도록: three 앞쪽(+z)이 향할 방향 = 청사 쪽(-FN) → world(-FN0, 0, FN1)
  P.yaw = Math.atan2(-FN[0], FN[1]);

  /* 카메라 */
  const narrow = host.clientWidth < host.clientHeight;
  // 세로 화면은 좌우가 좁아 청사 쪽을 보면 부스가 안 보임 → 마당 안쪽(부스들)을 보며 시작
  // (세로 화면도 같은 쪽 — 명예의 전당이 정면)
  const cam = {
    yaw: P.yaw + Math.PI, // 카메라는 플레이어 뒤
    pitch: narrow ? 0.5 : 0.42,
    dist: narrow ? 15 : 13,
    pos: V(),
    look: V(),
    mode: 'intro' as 'intro' | 'follow' | 'talk' | 'holo' | 'drone',
    t: 0,
    from: { pos: V(), look: V() },
    to: { pos: V(), look: V() },
  };
  const followPose = (out = { pos: V(), look: V() }) => {
    const look = P.pos.clone().add(V(0, 1.4, 0));
    const d = cam.dist;
    out.pos.set(look.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d, look.y + Math.sin(cam.pitch) * d, look.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d);
    out.look.copy(look);
    // 광장: 카메라와 나 사이에 건물이 있으면 건물 앞까지 당겨 옴
    if (world === 'out') {
      const dx = out.pos.x - look.x, dy = out.pos.y - look.y, dz = out.pos.z - look.z;
      for (let i = 2; i <= 18; i++) {
        const k = i / 18;
        if (SUR.solidAt(look.x + dx * k, -(look.z + dz * k), look.y + dy * k) || SCH.solidAt(look.x + dx * k, -(look.z + dz * k), look.y + dy * k)) {
          const kk = Math.max(0.12, k - 0.08);
          out.pos.set(look.x + dx * kk, look.y + dy * kk, look.z + dz * kk);
          break;
        }
      }
    }
    if (world === 'in' && lobby) {
      const b = lobby.camBox;
      out.pos.x = clamp(out.pos.x, b.x0, b.x1);
      out.pos.z = clamp(out.pos.z, b.z0, b.z1);
      out.pos.y = clamp(out.pos.y, 0.6, b.y1);
    }
    return out;
  };
  // 시작 연출: 마당 뒤쪽 하늘에서 청사를 바라보며 내려옴
  cam.from.pos.copy(W(CS[0] + FN[0] * 48, CS[1] + FN[1] * 48, 46));
  cam.from.look.copy(W(FM[0], FM[1], 12));
  cam.pos.copy(cam.from.pos);
  cam.look.copy(cam.from.look);

  /* 홀로그램 */
  const CW = 1.5, CH = 0.94, GAP = 0.14;
  const holoU = { time: { value: 0 } };
  const cardVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
  const cardFS = `
    uniform sampler2D map; uniform float time; uniform float appear; uniform float hover; uniform float sel; uniform float dim; uniform float gone; varying vec2 vUv;
    void main(){
      float edge = appear * 1.12;
      if (vUv.y > edge) discard;
      vec4 c = texture2D(map, vUv);
      float scan = 0.9 + 0.1 * sin(vUv.y * 260.0 - time * 5.0);
      c.rgb *= scan;
      float sweep = smoothstep(0.035, 0.0, abs(vUv.y - fract(time * 0.28 + 0.13)));
      c.rgb += vec3(0.25, 0.75, 1.0) * sweep * 0.22 * c.a;
      float rim = smoothstep(0.08, 0.0, edge - vUv.y) * (1.0 - step(1.0, appear));
      c.rgb += vec3(0.6, 0.95, 1.0) * rim; c.a = max(c.a, rim * 0.9);
      c.rgb *= 1.0 + hover * 0.35 + sel * 0.25;
      float fl = appear < 1.0 ? 0.75 + 0.25 * step(0.4, fract(sin(time * 61.0) * 4375.5)) : 1.0;
      gl_FragColor = vec4(c.rgb, c.a * fl * min(1.0, appear * 1.6) * (1.0 - dim) * (1.0 - gone));
      #include <colorspace_fragment>
    }`;
  const cards = Array.from({ length: 6 }, (_, k) => {
    const cvs = document.createElement('canvas');
    cvs.width = 800;
    cvs.height = 500;
    const tex = new T.CanvasTexture(cvs);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new T.ShaderMaterial({
      uniforms: { map: { value: tex }, time: holoU.time, appear: { value: 0 }, hover: { value: 0 }, sel: { value: 0 }, dim: { value: 0 }, gone: { value: 0 } },
      vertexShader: cardVS,
      fragmentShader: cardFS,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(CW, CH), mat);
    mesh.visible = false;
    mesh.renderOrder = 10;
    mesh.userData.card = k;
    scene.add(mesh);
    return { mesh, cvs, tex, mat, tool: null as PlazaTool | null, from: V(), to: V(), q: new T.Quaternion(), t0: 0, hide: 0, hover: 0, fk: 0 };
  });
  const drawCard = (c, tool: PlazaTool, col: string) => {
    const g = c.cvs.getContext('2d')!;
    const w = 800, h = 500;
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, 'rgba(14,64,130,.82)');
    gr.addColorStop(1, 'rgba(6,28,70,.78)');
    rr(g, 8, 8, w - 16, h - 16, 30);
    g.fillStyle = gr;
    g.fill();
    // 격자 무늬
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(120,210,255,.07)';
    g.lineWidth = 1;
    for (let x = 0; x < w; x += 26) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y < h; y += 26) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    g.restore();
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(120,220,255,.85)';
    rr(g, 8, 8, w - 16, h - 16, 30);
    g.stroke();
    // 모서리 꺾쇠
    g.strokeStyle = '#bff3ff';
    g.lineWidth = 7;
    const L = 46;
    for (const [x, y, sx, sy] of [[22, 22, 1, 1], [w - 22, 22, -1, 1], [22, h - 22, 1, -1], [w - 22, h - 22, -1, -1]]) {
      g.beginPath();
      g.moveTo(x, y + sy * L);
      g.lineTo(x, y);
      g.lineTo(x + sx * L, y);
      g.stroke();
    }
    // 구분 표 + 실행 방식
    g.font = `700 28px ${FONT}`;
    const tw = g.measureText(tool.tag).width + 34;
    const tc = TAG_COL[tool.tag] ?? { bg: col, fg: '#ffffff' };
    g.fillStyle = tc.bg;
    rr(g, 52, 52, tw, 46, 23);
    g.fill();
    if (tc.line) {
      g.strokeStyle = tc.line;
      g.lineWidth = 2.5;
      g.stroke();
    }
    g.fillStyle = tc.fg;
    g.textBaseline = 'middle';
    g.fillText(tool.tag, 69, 76);
    if (tool.run) {
      g.font = `600 26px ${FONT}`;
      g.fillStyle = 'rgba(170,230,255,.9)';
      g.textAlign = 'right';
      g.fillText(tool.run, w - 56, 76);
      g.textAlign = 'left';
    }
    // 이름
    g.font = `800 46px ${FONT}`;
    g.fillStyle = '#ffffff';
    g.shadowColor = 'rgba(80,200,255,.8)';
    g.shadowBlur = 14;
    const tl = wrap(g, tool.title, w - 110, 2);
    tl.forEach((s, i) => g.fillText(s, 54, 152 + i * 58));
    g.shadowBlur = 0;
    // 한 줄 소개
    g.font = `500 29px ${FONT}`;
    g.fillStyle = 'rgba(200,238,255,.92)';
    const wl = wrap(g, tool.what || '아직 게시글 요약이 없습니다.', w - 110, 2);
    const y0 = 152 + tl.length * 58 + 22;
    wl.forEach((s, i) => g.fillText(s, 54, y0 + i * 40));
    // 아래 줄
    g.strokeStyle = 'rgba(120,220,255,.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(54, h - 92);
    g.lineTo(w - 54, h - 92);
    g.stroke();
    g.font = `600 26px ${FONT}`;
    g.fillStyle = 'rgba(170,230,255,.85)';
    g.fillText(tool.who, 54, h - 56, w - 330);
    g.textAlign = 'right';
    g.fillStyle = '#ffffff';
    g.font = `800 28px ${FONT}`;
    g.fillText('눌러서 보기 ▸', w - 56, h - 56);
    g.textAlign = 'left';
    c.tex.needsUpdate = true;
  };
  // 영사기(바닥 원판 + 빛기둥)
  const padTex = canvasTex(256, 256, (g) => {
    g.translate(128, 128);
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = `rgba(110,225,255,${0.9 - i * 0.18})`;
      g.lineWidth = 6 - i;
      g.beginPath();
      g.arc(0, 0, 118 - i * 24, i * 0.8, i * 0.8 + Math.PI * (1.2 + i * 0.15));
      g.stroke();
    }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 60);
    gr.addColorStop(0, 'rgba(180,245,255,.95)');
    gr.addColorStop(1, 'rgba(80,200,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 60, 0, 7);
    g.fill();
  }, false);
  const pad = new T.Mesh(new T.PlaneGeometry(1.4, 1.4), new T.MeshBasicMaterial({ map: padTex, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pad.rotation.x = -Math.PI / 2;
  pad.renderOrder = 4;
  scene.add(pad);
  const beamGeo = new T.BufferGeometry();
  beamGeo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(12 * 3), 3));
  beamGeo.setAttribute('k', new T.Float32BufferAttribute([0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1], 1));
  const beamM = new T.ShaderMaterial({
    uniforms: { op: { value: 0 }, time: holoU.time },
    vertexShader: 'attribute float k; varying float vK; void main(){ vK = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float op; uniform float time; varying float vK; void main(){ float a = (1.0 - vK) * 0.55 + 0.05; a *= 0.85 + 0.15 * sin(time * 9.0 + vK * 20.0); gl_FragColor = vec4(vec3(0.45, 0.85, 1.0) * a * op, 1.0); }',
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const beam = new T.Mesh(beamGeo, beamM);
  beam.frustumCulled = false;
  beam.renderOrder = 9;
  scene.add(beam);
  // 빛 알갱이
  const SPK = 90;
  const spkG = new T.BufferGeometry();
  spkG.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(SPK * 3), 3));
  const spkM = new T.PointsMaterial({ color: '#bff3ff', size: 0.07, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
  const spk = new T.Points(spkG, spkM);
  spk.frustumCulled = false;
  scene.add(spk);
  const spkSeed = Array.from({ length: SPK }, () => [Math.random(), Math.random(), Math.random()]);

  const holo = {
    tent: -1,
    anchor: null as null | { npc: Chibi; npcPos: THREE.Vector3; f: THREE.Vector3; r: THREE.Vector3 },
    list: [] as PlazaTool[],
    color: '#3a457f',
    front: 1.2,
    page: 0,
    cols: 3,
    rows: 2,
    on: false,
    apex: V(),
    corners: [V(), V(), V(), V()],
    camPos: V(),
    camLook: V(),
    beam: 0,
    sel: -1,
  };

  /* 낮·밤 */
  let mode: Mode = 'auto';
  let hourShown = kstNow().h;
  let hourFrom = hourShown, hourTo = hourShown, hourT = 1;
  const hourOf = (m: Mode) => (m === 'day' ? 13.5 : m === 'night' ? 21.2 : kstNow().h);
  let lastClockText = '';
  const lastSky = new T.Color('#9cc3e6');
  let lastDark = 0;
  // 해: 그림자가 내 둘레에 생기게 해 위치를 나를 따라 옮김(20m 칸 단위로 — 그림자 떨림 방지)
  const sunDir = V(0, 1, 0), sunAt0 = V();
  const placeSun = () => {
    const c = typeof P !== 'undefined' && P ? P.pos : SC;
    sunAt0.set(Math.round(c.x / 20) * 20, 0, Math.round(c.z / 20) * 20);
    if (Math.hypot(sunAt0.x - SC.x, sunAt0.z - SC.z) < 60) sunAt0.copy(SC);
    sun.target.position.copy(sunAt0);
    sun.position.copy(sunAt0).add(sunDir.clone().multiplyScalar(160));
  };
  function applyHour(h: number) {
    const { el, az } = sunAt(h);
    const elD = (el * 180) / Math.PI;
    const day = sstep(-6, 8, elD), warm = sstep(18, 2, elD) * sstep(-7, 1, elD), night = 1 - day;
    const d = V(Math.sin(az) * Math.cos(el), Math.max(Math.sin(el), 0.08), -Math.cos(az) * Math.cos(el)).normalize();
    sunDir.copy(d);
    placeSun();
    sun.intensity = 2.5 * sstep(-2, 12, elD);
    sun.color.copy(C3('#ffffff', '#ffa45c', warm));
    hemi.intensity = 0.4 + 0.95 * day;
    hemi.color.copy(C3('#3a4a7e', '#eaf2ff', day));
    hemi.groundColor.copy(C3('#1a1d26', '#8a8170', day));
    fill.intensity = 0.6 * day + 0.55 * night;
    fill.color.copy(C3('#8fa6ff', '#dfe8ff', day));
    const top = C3(C3('#070f26', '#36508c', sstep(-14, -4, elD)), '#4f8ed8', sstep(0, 14, elD));
    const hor = C3(C3('#1d2a4c', '#f0a06a', sstep(-12, -3, elD)), '#d7e8f6', sstep(2, 16, elD));
    skyU.top.value.copy(top);
    skyU.hor.value.copy(hor);
    skyU.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    skyU.sunCol.value.copy(C3('#fff3dc', '#ff9a55', warm));
    skyU.night.value = night;
    const dusk = sstep(-10, -1, elD), noon = sstep(2, 16, elD);
    skyU.cloudLit.value.copy(C3(C3('#2a3350', '#ffc39a', dusk), '#ffffff', noon));
    skyU.cloudDark.value.copy(C3(C3('#10141f', '#6f6580', dusk), '#a3b1c2', noon));
    skyU.cloudK.value = 0.35 + 0.65 * sstep(-12, -2, elD);
    // 환경맵: 15분 단위로 다시 굽기
    const ek = (Math.round(h * 4) / 4).toFixed(2);
    if (ek !== envKey) {
      envKey = ek;
      scene.environment = ENV.update(C3('#0b0e14', '#66734f', day));
    }
    scene.fog.color.copy(hor);
    starM.opacity = sstep(-2, -10, elD) * 0.9;
    moonM.opacity = sstep(-2, -10, elD);
    moon.position.copy(SC).add(V(Math.sin(2.4) * 0.7, 0.55, -Math.cos(2.4) * 0.7).normalize().multiplyScalar(1300));
    const dark = sstep(4, -4, elD);
    if (post) {
      // 번짐은 전구·가로등처럼 정말 밝은 점에만(부스 벽·얼굴은 번지지 않게)
      post.bloom.threshold = 0.95 - 0.07 * dark;
      post.bloom.strength = 0.12 + 0.28 * dark;
      post.bloom.radius = 0.35 + 0.1 * dark;
      post.U.warm.value.set(0.016, 0.006, -0.014).multiplyScalar(1 - dark * 0.7);
      post.U.cool.value.set(-0.006, 0.0, 0.016);
      post.U.sat.value = 1.07 - 0.08 * dark;
      post.U.con.value = 0.16;
      bloomBase = post.bloom.strength;
    }
    const LH = [[0, 0.45], [2, 0.25], [5, 0.15], [6, 0.3], [7, 0.5], [17, 1], [21, 1], [23, 0.6], [24, 0.45]];
    let lr = 1;
    for (let i = 0; i < LH.length - 1; i++)
      if (h >= LH[i][0] && h < LH[i + 1][0]) {
        const t = (h - LH[i][0]) / (LH[i + 1][0] - LH[i][0]);
        lr = LH[i][1] + (LH[i + 1][1] - LH[i][1]) * t;
      }
    HQ.LIT.value = lr;
    for (const [m, k] of NIGHT_MATS) m.emissiveIntensity = dark * k;
    // 부스 천: 안쪽 불빛이 은은하게 비치는 정도(사실풍 재질은 툰보다 훨씬 밝게 보여 크게 낮춤)
    for (const m of tentGlow) m.emissiveIntensity = dark * (m.userData.glowK ?? 0.5) * 0.28;
    lastDarkK = dark;
    for (const m of charMats) m.emissiveIntensity = dark * (post ? 0.18 : 0.32);
    // 교육감 얼굴(사진 결): 밤에는 제 빛을 조금 낮춤
    chief?.c.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
      if (m?.userData?.photo) m.emissiveIntensity = 0.72 - 0.28 * dark;
    });
    SUR.setDark(dark);
    JJ.setDark(dark);
    SCH.setDark(dark);
    for (const m of doorGlow) m.color.copy(C3('#2a1c12', '#ffc070', dark));
    for (const m of bulbs) m.color.copy(m.userData.base).multiplyScalar(0.35 + 0.9 * dark);
    for (const m of signs) m.color.copy(C3('#f4f1ea', '#d8c3a0', dark));
    for (const m of pools) m.opacity = dark * m.userData.k * 0.75;
    renderer.toneMappingExposure = 1.0 + 0.15 * dark;
    HQ.drawClock(h);
    lastSky.copy(hor);
    lastDark = dark;
    lobby?.setOutside(hor, dark);
    const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
    const label = elD > 8 ? '낮' : elD > -6 ? (h < 12 ? '해 뜰 무렵' : '해 질 무렵') : '밤';
    const text = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${label}`;
    if (text !== lastClockText) {
      lastClockText = text;
      emit({ type: 'clock', text, night: elD < -2 });
    }
  }
  const setMode = (m: Mode) => {
    mode = m;
    hourFrom = hourShown;
    let to = hourOf(m);
    // 가까운 쪽으로 돌림
    let dlt = to - hourFrom;
    if (dlt > 12) dlt -= 24;
    if (dlt < -12) dlt += 24;
    to = hourFrom + dlt;
    hourTo = to;
    hourT = 0;
  };

  /* 크기 */
  let vw = 1, vh = 1;
  const resize = () => {
    const r = host.getBoundingClientRect();
    vw = Math.max(1, r.width);
    vh = Math.max(1, r.height);
    renderer.setSize(vw, vh, false);
    const pr = renderer.getPixelRatio();
    post?.setSize(Math.round(vw * pr), Math.round(vh * pr));
    camera.aspect = vw / vh;
    camera.fov = vw < vh ? 62 : 50;
    camera.updateProjectionMatrix();
    if (holo.anchor && holo.on && cam.mode !== 'follow') layoutHolo(0, true);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  /* 이동 */
  const keys = new Set<string>();
  const RAD = 0.36;
  const blocked = (x: number, z: number) => {
    const p = [x, -z];
    if (world === 'in') return lobby!.blocked(x, z);
    if (BLOCK_NOW.some((b) => inPoly(p, b))) return true;
    if (SUR.inBuilding(p[0], p[1], RAD) || SUR.inWater(p[0], p[1])) return true;
    if (FAME && Math.hypot(p[0] - CS[0], p[1] - CS[1]) < 4.75 + RAD) return true; // 명예의 전당 단
    if (JJ.near(p[0], p[1])) return JJ.inBuilding(p[0], p[1], RAD);
    if (Math.hypot(p[0], p[1]) > WALK_R) return SCH.near(p[0], p[1]) ? SCH.inBuilding(p[0], p[1], RAD) : true;
    for (const c of canopyCols) if (Math.hypot(x - c.x, z - c.z) < 0.25 + RAD) return true;
    for (const t of TENTS) {
      {
        const dx = x - t.pos.x, dz2 = z - t.pos.z;
        const lf = dx * t.f.x + dz2 * t.f.z, lr = dx * t.r.x + dz2 * t.r.z;
        if (Math.abs(lf) < RW + 0.1 + RAD && Math.abs(lr) < RW + 0.1 + RAD) return true;
      }
      if (Math.hypot(x - t.npcPos.x, z - t.npcPos.z) < 0.35 + RAD) return true;
    }
    if (chief && Math.hypot(x - chief.pos.x, z - chief.pos.z) < 0.4 + RAD) return true;
    return false;
  };
  /** 클릭한 곳까지 길찾기(장애물 돌아서). 갈 길을 바닥에 점선으로 잠깐 보여 줌 */
  const goTo = (v: THREE.Vector3) => {
    const r = findPath(blocked, P.pos.x, P.pos.z, v.x, v.z);
    if (!r) {
      // 못 찾으면 예전처럼 곧장(막히면 옆으로 비켜 가기)
      P.target = v.clone().setY(0);
      P.path = [];
      showPath([]);
      return P.target;
    }
    P.path = r.pts.map(([x, z]) => V(x, 0, z));
    P.target = P.path[P.path.length - 1].clone();
    showPath(P.path);
    return P.target;
  };
  const moveBy = (dx: number, dz: number) => {
    const nx = P.pos.x + dx, nz = P.pos.z + dz;
    if (!blocked(nx, nz)) P.pos.set(nx, 0, nz);
    else if (!blocked(nx, P.pos.z)) P.pos.x = nx;
    else if (!blocked(P.pos.x, nz)) P.pos.z = nz;
    else return false;
    return true;
  };
  const talkSpot = (i: number) => {
    const t = TENTS[i];
    return t.npcPos.clone().add(t.f.clone().multiplyScalar(1.75)).add(t.r.clone().multiplyScalar(-0.85));
  };

  /* 홀로그램 배치 */
  function layoutHolo(_i: number, instant = false) {
    const t = holo.anchor!;
    const portrait = vw / vh < 0.95;
    holo.cols = portrait ? 2 : 3;
    holo.rows = portrait ? 3 : 2;
    const gw = holo.cols * CW + (holo.cols - 1) * GAP, gh = holo.rows * CH + (holo.rows - 1) * GAP;
    const up = V(0, 1, 0);
    const side = portrait ? 0.15 : 0.75;
    const H = t.npcPos.clone().add(t.f.clone().multiplyScalar(holo.front)).add(t.r.clone().multiplyScalar(side + gw / 2)).setY(1.2 + gh / 2 + (portrait ? 0.35 : 0));
    const vf = (camera.fov * Math.PI) / 180;
    const tv = Math.tan(vf / 2), th = tv * camera.aspect;
    // 카드 묶음이 화면 높이 절반, 너비 3/4 안에 들게 — 위 안내판·아래 대화 상자를 피해 조금 위·오른쪽에 둠
    const fh = portrait ? 0.46 : 0.47, fw = portrait ? 0.92 : 0.72;
    const dist = Math.max(gh / (fh * 2 * tv), gw / (fw * 2 * th), 3.6);
    const sx = portrait ? 0 : 0.1, sy = portrait ? 0.12 : 0.06;
    const look = H.clone().sub(t.r.clone().multiplyScalar(sx * dist * th)).sub(V(0, sy * dist * tv, 0));
    const pos = look.clone().add(t.f.clone().multiplyScalar(dist));
    holo.camPos.copy(pos);
    holo.camLook.copy(look);
    // 카드: 카메라 쪽으로 살짝 휜 면
    const k = 0;
    cards.forEach((c, n) => {
      const col = n % holo.cols, row = Math.floor(n / holo.cols);
      const x = (col - (holo.cols - 1) / 2) * (CW + GAP), y = ((holo.rows - 1) / 2 - row) * (CH + GAP);
      const p = H.clone().add(t.r.clone().multiplyScalar(x)).add(up.clone().multiplyScalar(y)).add(t.f.clone().multiplyScalar(0.12 * x * x));
      c.to.copy(p);
      const m4 = new T.Matrix4().lookAt(pos, p, up);
      c.q.setFromRotationMatrix(m4);
      // Matrix4.lookAt: +z가 카메라 쪽 → 평면 앞면이 카메라를 봄
      void k;
      if (instant) {
        c.mesh.position.copy(p);
        c.mesh.quaternion.copy(c.q);
      }
    });
    holo.apex.copy(t.npcPos.clone().add(t.f.clone().multiplyScalar(0.75)).add(t.r.clone().multiplyScalar(0.75))).setY(0.12);
    const hx = t.r.clone().multiplyScalar(gw / 2), hy = V(0, gh / 2, 0);
    holo.corners[0].copy(H).sub(hx).sub(hy);
    holo.corners[1].copy(H).add(hx).sub(hy);
    holo.corners[2].copy(H).add(hx).add(hy);
    holo.corners[3].copy(H).sub(hx).add(hy);
    pad.position.copy(holo.apex).setY(0.1);
    const bp = beamGeo.attributes.position;
    for (let s = 0; s < 4; s++) {
      const a = holo.corners[s], b = holo.corners[(s + 1) % 4];
      bp.setXYZ(s * 3, holo.apex.x, holo.apex.y, holo.apex.z);
      bp.setXYZ(s * 3 + 1, a.x, a.y, a.z);
      bp.setXYZ(s * 3 + 2, b.x, b.y, b.z);
    }
    bp.needsUpdate = true;
  }
  const perPage = () => holo.cols * holo.rows;
  function showPage(p: number) {
    const all = holo.list;
    const pages = Math.max(1, Math.ceil(all.length / perPage()));
    holo.page = ((p % pages) + pages) % pages;
    const list = all.slice(holo.page * perPage(), holo.page * perPage() + perPage());
    cards.forEach((c, n) => {
      const tool = list[n];
      c.tool = tool ?? null;
      c.mat.uniforms.sel.value = 0;
      if (!tool) {
        c.mesh.visible = false;
        return;
      }
      drawCard(c, tool, holo.color);
      c.mesh.visible = true;
      c.from.copy(holo.apex).setY(0.4);
      c.mesh.position.copy(c.from);
      c.mesh.quaternion.copy(c.q);
      c.mesh.scale.setScalar(0.05);
      c.t0 = now + 0.1 + n * 0.09;
      c.hide = 0;
      c.mat.uniforms.appear.value = 0;
    });
    holo.sel = -1;
    focus = -1;
    emit({ type: 'page', page: holo.page, pages, cards: list });
    emit({ type: 'select', tool: null, slot: null });
  }

  /* 대화 */
  let near: number | 'desk' | 'fame' | 'chief' | null = null;
  let talking = -1;
  const DESK = -2;
  const anchorOf = (i: number) => (i === DESK ? lobby!.anchor : TENTS[i]);
  const startTalk = (i: number) => {
    if (talking === i) return;
    if (talking !== -1) endTalk(true);
    talking = i;
    const t = anchorOf(i);
    P.target = null;
    P.goTalk = -1;
    const s = i === DESK ? lobby!.deskSpot.clone() : talkSpot(i);
    if (!blocked(s.x, s.z)) P.pos.copy(s);
    P.yaw = Math.atan2(t.npcPos.x - P.pos.x, t.npcPos.z - P.pos.z);
    t.npc.wave = 1.2;
    t.npc.hop = 1;
    if (i >= 0) TENTS[i].visited = true;
    // 대화 첫 장면: 부스 안내원과 나를 함께
    // 안내 데스크는 직원이 계산대 뒤에 있어 조금 높이서 봄
    const hy = i === DESK ? 1.25 : 0.95, up = i === DESK ? 1.6 : 0.9, back = i === DESK ? 5.6 : 4.3;
    const look = t.npcPos.clone().add(t.f.clone().multiplyScalar(0.8)).add(t.r.clone().multiplyScalar(-0.35)).setY(hy);
    const pos = look.clone().add(t.f.clone().multiplyScalar(back)).add(t.r.clone().multiplyScalar(2.1)).add(V(0, up, 0));
    camTo('talk', pos, look);
    emit({ type: 'talk', tent: i === DESK ? 'desk' : i });
  };
  const openHolo = (list: PlazaTool[], color: string) => {
    if (talking === -1) return;
    holo.tent = talking;
    holo.anchor = anchorOf(talking);
    holo.list = list;
    holo.color = color;
    holo.front = talking === DESK ? 2.1 : 1.2;
    holo.on = true;
    layoutHolo(0);
    camTo('holo', holo.camPos, holo.camLook);
    showPage(0);
    holo.anchor.npc.hop = 1;
  };
  const showTools = () => talking >= 0 && openHolo(tents[talking].tools, tents[talking].color);
  /** 안내 데스크 검색 결과 — 홀로그램 카드 + 서가에서 그 책들이 빛남 */
  const showResults = (list: PlazaTool[]) => {
    if (!lobby) return;
    const ids = new Set(list.map((x) => x.sid));
    lobby.books.forEach((b) => (b.userData.glow = ids.has(b.userData.tool.sid) ? 1 : 0));
    if (!list.length) {
      hideCards();
      return;
    }
    openHolo(list, '#3a457f');
  };
  const hideCards = () => {
    holo.on = false;
    focus = -1;
    cards.forEach((c) => (c.hide = c.mesh.visible ? now : 0));
  };
  const endTalk = (silent = false) => {
    if (talking === -1) return;
    const t = anchorOf(talking);
    hideCards();
    talking = -1;
    holo.tent = -1;
    // 대화가 끝나면 카메라는 마당(트인 쪽)에서 내 캐릭터를 바라봄 — 부스·건물이 시야를 가리지 않게
    P.yaw = Math.atan2(t.f.x, t.f.z);
    cam.yaw = Math.atan2(t.f.x, t.f.z) + 0.35;
    cam.pitch = 0.32;
    cam.dist = clamp(cam.dist, 7, 10);
    const fp = followPose();
    camTo('follow', fp.pos, fp.look);
    if (!silent) emit({ type: 'talk', tent: null });
  };
  function camTo(m: typeof cam.mode, pos: THREE.Vector3, look: THREE.Vector3) {
    cam.from.pos.copy(cam.pos);
    cam.from.look.copy(cam.look);
    cam.to.pos.copy(pos);
    cam.to.look.copy(look);
    cam.mode = m;
    cam.t = 0;
  }

  /* 입력 */
  const ray = new T.Raycaster();
  const ndc = new T.Vector2();
  let down: { x: number; y: number; yaw: number; pitch: number; id: number } | null = null;
  let dragged = false;
  let hoverCard = -1;
  const pick = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };
  // 두 손가락 벌리기·오므리기로 확대·축소
  const touchPts = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; dist: number } | null = null;
  const pinchD = () => {
    const [a, b] = [...touchPts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  };
  /** 가장 멀리 볼 수 있는 거리 — 광장은 청사 전체가 보이게, 로비는 방 안 */
  const maxDist = () => (world === 'in' ? 26 : 120);
  const onDown = (e: PointerEvent) => {
    cv.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.size === 2 && cam.mode === 'follow') {
        pinch = { d: pinchD(), dist: cam.dist };
        down = null;
        dragged = true;
        return;
      }
    }
    down = cam.mode === 'drone' ? { x: e.clientX, y: e.clientY, yaw: drone.yaw, pitch: drone.pitch, id: e.pointerId } : { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, id: e.pointerId };
    dragged = false;
    if (cam.mode === 'intro') skipIntro();
  };
  const onMove = (e: PointerEvent) => {
    if (touchPts.has(e.pointerId)) touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touchPts.size >= 2) {
      cam.dist = clamp((pinch.dist * pinch.d) / pinchD(), 4.5, maxDist());
      return;
    }
    if (down && down.id === e.pointerId) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!dragged && Math.hypot(dx, dy) > 6) dragged = true;
      if (dragged && cam.mode === 'follow') {
        cam.yaw = down.yaw - dx * 0.006;
        cam.pitch = clamp(down.pitch + dy * 0.004, 0.08, 1.1);
      } else if (dragged && cam.mode === 'drone') {
        drone.yaw = down.yaw + dx * 0.004;
        drone.pitch = clamp(down.pitch + dy * 0.004, -0.35, 1.5);
      }
      return;
    }
    if (e.pointerType !== 'mouse') return;
    pick(e);
    let cursor = 'grab';
    hoverCard = -1;
    if (holo.on && focus < 0) {
      const h = ray.intersectObjects(cards.filter((c) => c.mesh.visible).map((c) => c.mesh), false)[0];
      if (h) {
        hoverCard = h.object.userData.card;
        cursor = 'pointer';
      }
    } else if (cam.mode === 'follow' && world === 'in' && lobby && !focusBook) {
      const h = ray.intersectObjects([...lobby.books, lobby.npc.root], true)[0];
      const b = h && lobby.books.includes(h.object as THREE.Mesh) ? (h.object as THREE.Mesh) : null;
      if (b !== hoverBook) {
        hoverBook = b;
        emit({ type: 'hover', tool: b ? b.userData.tool : null });
      }
      if (h) cursor = 'pointer';
    } else if (cam.mode === 'follow' && world === 'out') {
      const h = ray.intersectObjects([...hitList, ...doorHit], true)[0];
      if (h && (h.object.userData.tent !== undefined || h.object.userData.door || isFame(h.object))) cursor = 'pointer';
      else if (chief && ray.intersectObject(chief.c.root, true)[0]) cursor = 'pointer';
    }
    cv.style.cursor = cursor;
  };
  const onUp = (e: PointerEvent) => {
    touchPts.delete(e.pointerId);
    if (touchPts.size < 2) pinch = null;
    if (!down || down.id !== e.pointerId) return;
    down = null;
    if (dragged) return;
    pick(e);
    if (holo.on) {
      const h = ray.intersectObjects(cards.filter((c) => c.mesh.visible).map((c) => c.mesh), false)[0];
      if (h && focus < 0) select(h.object.userData.card);
      return;
    }
    if (cam.mode !== 'follow') return;
    if (world === 'in' && lobby) {
      if (focusBook) return;
      const h = ray.intersectObjects([...lobby.books, lobby.npc.root], true)[0];
      if (h && lobby.books.includes(h.object as THREE.Mesh)) {
        openBook(h.object as THREE.Mesh);
        return;
      }
      if (h) {
        goTo(lobby.deskSpot);
        P.goTalk = DESK;
        return;
      }
    } else {
      const ht = ray.intersectObjects([...hitList, ...doorHit], true)[0];
      if (ht && ht.object.userData.door) {
        goLobby();
        return;
      }
      if (ht && isFame(ht.object)) {
        emit({ type: 'fame' });
        return;
      }
      if (ht && ht.object.userData.tent !== undefined) {
        walkToTent(ht.object.userData.tent);
        return;
      }
      if (chief && ray.intersectObject(chief.c.root, true)[0]) {
        if (Math.hypot(chief.pos.x - P.pos.x, chief.pos.z - P.pos.z) < 3.2) greetChief();
        else {
          const tgt = goTo(chief.pos.clone().add(V(Math.sin(chief.c.root.rotation.y), 0, Math.cos(chief.c.root.rotation.y)).multiplyScalar(1.7)));
          P.goTalk = -1;
          P.goDoor = false;
          pin.position.copy(tgt).setY(0.1);
          pin.material.opacity = 0.9;
          pin.scale.setScalar(1);
        }
        return;
      }
    }
    const jg = JJ.ground();
    const hg = (world === 'in' && lobby ? ray.intersectObject(lobby.floor, false) : ray.intersectObjects(jg ? [ground, jg] : [ground], false))[0];
    if (hg) {
      const tgt = goTo(hg.point.clone().setY(0));
      P.goTalk = -1;
      P.goDoor = false;
      pin.position.copy(tgt).setY(0.1);
      pin.material.opacity = 0.9;
      pin.scale.setScalar(1);
    }
  };
  const onWheel = (e: WheelEvent) => {
    if (cam.mode === 'drone') {
      e.preventDefault();
      drone.pos.y = clamp(drone.pos.y * (1 + Math.sign(e.deltaY) * 0.08), DRONE_MIN, DRONE_MAX);
      return;
    }
    if (cam.mode !== 'follow') return;
    e.preventDefault();
    cam.dist = clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 4.5, maxDist());
  };
  const onKey = (e: KeyboardEvent, on: boolean) => {
    const k = e.key.toLowerCase();
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (cam.mode === 'drone' && [' ', 'q', 'e', 'pageup', 'pagedown', 'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      if (on) keys.add(k);
      else keys.delete(k);
      if (k === ' ' || k.startsWith('arrow') || k.startsWith('page')) e.preventDefault();
      return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      if (cam.mode === 'follow' || cam.mode === 'intro') {
        if (on) keys.add(k);
        else keys.delete(k);
        if (cam.mode === 'intro' && on) skipIntro();
        if (k.startsWith('arrow')) e.preventDefault();
      } else if (on && holo.on && focus < 0 && (k === 'arrowleft' || k === 'arrowright')) {
        showPage(holo.page + (k === 'arrowright' ? 1 : -1));
        e.preventDefault();
      }
    }
    if (!on) return;
    if (holo.on && focus < 0 && /^[1-6]$/.test(k)) select(+k - 1);
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  const blur = () => keys.clear();
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', (e) => {
    down = null;
    touchPts.delete(e.pointerId);
    if (touchPts.size < 2) pinch = null;
  });
  cv.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', blur);

  let focus = -1;
  const focusPose = { pos: V(), q: new T.Quaternion(), sx: 1, sy: 1 };
  /** 자세히 화면 자리 — 화면 가운데, 가로 최대 820px */
  const detailRect = () => {
    const portrait = vw / vh < 0.95;
    const w = Math.min(vw - (portrait ? 16 : 48), 820);
    const h = Math.min(vh - (portrait ? 16 : 56), portrait ? vh : Math.max(w * 0.72, 420));
    return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
  };
  /** 화면 자리 → 카메라 앞 d 거리의 위치·크기 */
  function poseFor(rect: { x: number; y: number; w: number; h: number }, d: number, out: { pos: THREE.Vector3; q: THREE.Quaternion }) {
    const tv = Math.tan((camera.fov * Math.PI) / 360), th = tv * camera.aspect;
    const ww = (rect.w / vw) * 2 * d * th, wh = (rect.h / vh) * 2 * d * tv;
    const cx = ((rect.x + rect.w / 2) / vw - 0.5) * 2 * d * th, cy = (0.5 - (rect.y + rect.h / 2) / vh) * 2 * d * tv;
    const dir = V(), right = V(), upv = V();
    camera.getWorldDirection(dir);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    upv.setFromMatrixColumn(camera.matrixWorld, 1);
    out.pos.copy(camera.position).add(dir.multiplyScalar(d)).add(right.multiplyScalar(cx)).add(upv.multiplyScalar(cy));
    out.q.copy(camera.quaternion);
    return { ww, wh };
  }
  /** 고른 카드를 그대로 화면 가운데로 키움 — 다 커지면 그 자리에 자세히 내용이 들어감 */
  function focusCard(n: number | null) {
    if (n === null || !cards[n] || !cards[n].mesh.visible) {
      if (focus >= 0) emit({ type: 'focus', rect: null });
      focus = -1;
      return;
    }
    // 모핑: 3D 카드는 바로 숨기고, 화면의 같은 자리에 같은 모양의 카드(DOM)를 띄워 자세히 화면으로 바꿈
    const rect = detailRect();
    const m = cards[n].mesh;
    m.updateMatrixWorld();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [cx, cy] of [[-CW / 2, -CH / 2], [CW / 2, -CH / 2], [CW / 2, CH / 2], [-CW / 2, CH / 2]]) {
      const v = V(cx, cy, 0).applyMatrix4(m.matrixWorld).project(camera);
      const sx = ((v.x + 1) / 2) * vw, sy = ((1 - v.y) / 2) * vh;
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
    focus = n;
    hoverCard = -1;
    emit({ type: 'focus', rect, kind: 'card', from: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
  }
  function select(n: number | null) {
    if (n === null || !cards[n] || !cards[n].mesh.visible || !cards[n].tool) {
      holo.sel = -1;
      cards.forEach((c) => (c.mat.uniforms.sel.value = 0));
      focusCard(null);
      if (focusBook) emit({ type: 'focus', rect: null });
      focusBook = null;
      emit({ type: 'select', tool: null, slot: null });
      return;
    }
    holo.sel = n;
    cards.forEach((c, k) => (c.mat.uniforms.sel.value = k === n ? 1 : 0));
    focusCard(n);
    emit({ type: 'select', tool: cards[n].tool, slot: n });
  }
  function walkToTent(i: number) {
    droneOff();
    if (world === 'in') {
      exitLobby(() => walkToTent(i));
      return;
    }
    if (talking !== -1) endTalk(true);
    if (cam.mode === 'intro') skipIntro();
    const s = talkSpot(i);
    goTo(s);
    P.goTalk = i;
    pin.material.opacity = 0;
  }
  /** 책 꺼내 보기 — 화면 가운데로 끌어와 크게 */
  let hoverBook: THREE.Mesh | null = null;
  let focusBook: THREE.Mesh | null = null;
  const bookPose = { pos: V(), q: new T.Quaternion(), s: 1 };
  function openBook(b: THREE.Mesh) {
    const d = 1.5, tv = Math.tan((camera.fov * Math.PI) / 360);
    const dir = V();
    camera.getWorldDirection(dir);
    bookPose.pos.copy(camera.position).add(dir.multiplyScalar(d));
    bookPose.q.copy(camera.quaternion);
    void tv;
    // 펼친 책 자리: 가로로 두 쪽(세로 화면은 한 쪽). 덮인 책은 오른쪽 쪽 자리로 옴
    const portrait = vw / vh < 0.95;
    const w = portrait ? Math.min(vw - 20, 520) : Math.min(vw - 48, 980);
    const h = portrait ? Math.min(vh - 20, w * 1.42) : Math.min(vh - 48, w / 1.42);
    const rect = { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
    const page = portrait ? rect : { x: rect.x + w / 2, y: rect.y, w: w / 2, h };
    const { wh } = poseFor(page, d, bookPose);
    bookPose.s = (wh / 0.48) * 0.97;
    emit({ type: 'focus', rect, kind: 'book' });
    focusBook = b;
    hoverBook = null;
    emit({ type: 'hover', tool: null });
    emit({ type: 'select', tool: b.userData.tool, slot: null });
  }
  /* 청사 들어가기·나오기 */
  const doorHit: THREE.Object3D[] = [];
  {
    // 정문 앞을 누르면 걸어 들어가게 — 보이지 않는 판
    const hb = new T.Mesh(new T.BoxGeometry(11, 5, 7.5), new T.MeshBasicMaterial({ visible: false }));
    hb.position.copy(W(ENT.q[0] + ENT.nrm[0] * 3.5, ENT.q[1] + ENT.nrm[1] * 3.5, 2.5));
    hb.rotation.y = ENT.ang;
    hb.userData.door = true;
    scene.add(hb);
    doorHit.push(hb);
  }
  const fadeEl = document.createElement('div');
  Object.assign(fadeEl.style, { position: 'absolute', inset: '0', background: '#05070d', opacity: '0', transition: 'opacity .35s', pointerEvents: 'none', zIndex: '5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#cfe6ff', fontSize: '15px', fontWeight: '700' });
  host.appendChild(fadeEl);
  let fading = false;
  let tvSound = false;
  const movers = () => [me.root, meRing, pin, pathLine, pad, beam, spk, ...cards.map((c) => c.mesh)];
  function fadeSwap(fn: () => void, then?: () => void) {
    if (fading) return;
    fading = true;
    keys.clear();
    P.target = null;
    fadeEl.style.opacity = '1';
    window.setTimeout(() => {
      fn();
      lastNear = -2;
      fadeEl.style.opacity = '0';
      window.setTimeout(() => {
        fading = false;
        then?.();
      }, 380);
    }, 380);
  }
  function enterLobby() {
    fadeSwap(() => {
      if (talking !== -1) endTalk(true);
      select(null);
      if (!lobby) {
        lobby = makeLobby(opt.lobby.tools, opt.lobby.popular, opt.lobby.fresh);
        lobby.setOutside(lastSky, lastDark);
        lobby.scene.add(crowdG.in);
      }
      const L = lobby;
      movers().forEach((o) => L.scene.add(o));
      world = 'in';
      L.video.muted = !tvSound;
      L.video.play().catch(() => {
        // 소리 켠 채 자동재생이 막히면 소리 없이라도 틂
        L.video.muted = true;
        L.video.play().catch(() => null);
      });
      P.pos.copy(L.spawn.pos);
      P.yaw = L.spawn.yaw;
      cam.yaw = P.yaw + Math.PI;
      cam.pitch = 0.3;
      cam.dist = 7.5;
      const fp = followPose();
      cam.pos.copy(fp.pos);
      cam.look.copy(fp.look);
      cam.mode = 'follow';
      cam.t = 1;
      emit({ type: 'world', world: 'in' });
    });
  }
  function exitLobby(then?: () => void) {
    fadeSwap(() => {
      if (talking !== -1) endTalk(true);
      select(null);
      hoverBook = null;
      lobby?.video.pause();
      movers().forEach((o) => scene.add(o));
      world = 'out';
      const o = [ENT.door[0] + ENT.nrm[0] * 2.4, ENT.door[1] + ENT.nrm[1] * 2.4];
      P.pos.copy(W(o[0], o[1]));
      P.yaw = Math.atan2(ENT.nrm[0], -ENT.nrm[1]);
      // 카메라는 광장 쪽에서 정문을 바라봄(뒤에서 따라가면 건물에 가려 아무것도 안 보임)
      cam.yaw = P.yaw;
      cam.pitch = 0.3;
      cam.dist = 11;
      const fp = followPose();
      cam.pos.copy(fp.pos);
      cam.look.copy(fp.look);
      cam.mode = 'follow';
      cam.t = 1;
      emit({ type: 'world', world: 'out' });
    }, then);
  }
  function goLobby() {
    droneOff();
    if (world === 'in') return;
    if (talking !== -1) endTalk(true);
    if (cam.mode === 'intro') skipIntro();
    goTo(doorPt);
    P.goTalk = -1;
    P.goDoor = true;
  }
  /** 광장(부스 마당)으로 돌아가기 — 멀리 나갔을 때 */
  function goHome() {
    if (cam.mode === 'drone') return droneFlyTo(0, 0, '전북특별자치도교육청');
    if (world === 'in') return;
    if (talking !== -1) endTalk(true);
    if (cam.mode === 'intro') skipIntro();
    fadeSwap(() => {
      P.pos.copy(start);
      P.target = null;
      P.yaw = Math.atan2(-FN[0], FN[1]);
      cam.yaw = P.yaw + Math.PI;
      cam.pitch = 0.42;
      cam.dist = Math.min(cam.dist, 16);
      const fp = followPose();
      cam.pos.copy(fp.pos);
      cam.look.copy(fp.look);
      cam.mode = 'follow';
      cam.t = 1;
    });
  }
  /** 전주교육지원청 현관 앞으로 이동 */
  function goJJ() {
    if (cam.mode === 'drone') return droneFlyTo(JJ_OFF[0], JJ_OFF[1], '전주교육지원청');
    if (world === 'in') return;
    if (talking !== -1) endTalk(true);
    if (cam.mode === 'intro') skipIntro();
    fadeSwap(() => {
      P.pos.copy(W(JJ.spawn[0], JJ.spawn[1]));
      P.target = null;
      P.path = [];
      P.yaw = JJ.spawnYaw;
      cam.yaw = P.yaw + Math.PI;
      cam.pitch = 0.32;
      cam.dist = 16;
      placeSun();
      const fp = followPose();
      cam.pos.copy(fp.pos);
      cam.look.copy(fp.look);
      cam.mode = 'follow';
      cam.t = 1;
    });
  }
  let schWait = false;
  /* 드론: 하늘에서 전주 시내 보기 — 카메라가 곧 드론(내 캐릭터는 이륙한 자리에 서 있음) */
  const DRONE_MIN = 25, DRONE_MAX = 450;
  const drone = {
    pos: V(), vel: V(), yaw: 0, pitch: 0.55, pad: { f: 0, s: 0, u: 0 },
    /** 바로 가기 비행: 곡선으로 올라갔다가 목적지 앞 하늘에서 멈춤 */
    fly: null as null | { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; yaw0: number; yaw1: number; p0: number; p1: number; peak: number; t: number; dur: number; name: string; short: boolean },
  };
  /** 드론으로 (x, y)(도교육청 원점, 북쪽 +) 앞 하늘까지 날아감 */
  function droneFlyTo(x: number, y: number, name: string, pose?: number[]) {
    const tx = x, tz = -y;
    const dx = tx - drone.pos.x, dz = tz - drone.pos.z, d = Math.hypot(dx, dz) || 1;
    // 지금 있는 쪽에서 다가가 목적지 앞 160m, 높이 120m에서 내려다봄
    // pose([x, y, 높이, yaw, pitch])가 있으면 그 자리(학교: 정문 쪽 하늘에서 본관 정면을 봄)
    const ux = dx / d, uz = dz / d;
    const back = Math.min(160, d * 0.8);
    const b = pose ? V(pose[0], pose[2], -pose[1]) : V(tx - ux * back, 120, tz - uz * back);
    const yaw1 = pose ? pose[3] : Math.atan2(-ux, -uz);
    const dist = Math.hypot(b.x - drone.pos.x, b.z - drone.pos.z);
    // 곡선 길: 끝에서 도착 시선 방향으로 들어오게(조종점 = 도착점 뒤쪽) — 시선이 늘 나아가는 쪽을 봄
    const k = clamp(dist * 0.45, 25, 700);
    const c = V(b.x + Math.sin(yaw1) * k, 0, b.z + Math.cos(yaw1) * k);
    drone.fly = {
      a: drone.pos.clone(), b, c, short: dist < 40, yaw0: drone.yaw, yaw1, p0: drone.pitch, p1: pose ? pose[4] : Math.atan2(120, back),
      peak: Math.max(0, 140 + Math.min(dist * 0.05, 220) - Math.max(drone.pos.y, 120)),
      t: 0, dur: clamp(3 + dist / 900, 3, 11), name,
    };
    drone.vel.set(0, 0, 0);
    emit({ type: 'drone', on: true, alt: Math.round(drone.pos.y), to: name });
  }
  const FOG0 = 0.0017;
  function setDrone(on: boolean) {
    if (world === 'in' || fading || schWait) return;
    if (on === (cam.mode === 'drone')) return;
    keys.clear();
    if (on) {
      if (talking !== -1) endTalk(true);
      if (cam.mode === 'intro') skipIntro();
      hideCards();
      P.target = null;
      P.path = [];
      // 내 뒤쪽 위에서 출발, 앞을 내려다봄
      const fwd = V(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
      drone.pos.copy(P.pos).addScaledVector(fwd, -30).setY(70);
      drone.vel.set(0, 0, 0);
      drone.yaw = Math.atan2(fwd.x, fwd.z) + Math.PI; // 시선 = (-sin yaw, -cos yaw)
      drone.pitch = 0.62;
      drone.pad = { f: 0, s: 0, u: 0 };
      camera.far = 4500;
      camera.updateProjectionMatrix();
      camTo('drone', drone.pos, drone.pos.clone().add(droneDir()));
      cam.mode = 'drone';
      emit({ type: 'drone', on: true, alt: Math.round(drone.pos.y) });
    } else {
      // 드론 바로 아래에 내림(갈 수 없는 곳이면 가까운 빈 곳, 그래도 없으면 이륙한 자리)
      const gx = drone.pos.x, gz = drone.pos.z;
      let spot: THREE.Vector3 | null = null;
      for (let r = 0; r <= 60 && !spot; r += 4)
        for (let a = 0; a < 360; a += r ? 30 : 360) {
          const x = gx + Math.cos((a * Math.PI) / 180) * r, z = gz + Math.sin((a * Math.PI) / 180) * r;
          if (!blocked(x, z)) {
            spot = V(x, 0, z);
            break;
          }
        }
      if (spot) P.pos.copy(spot);
      P.yaw = Math.atan2(-Math.sin(drone.yaw), -Math.cos(drone.yaw));
      cam.yaw = P.yaw + Math.PI;
      cam.pitch = 0.36;
      cam.dist = 14;
      camera.far = 2400;
      camera.updateProjectionMatrix();
      (scene.fog as THREE.FogExp2).density = FOG0;
      drone.fly = null;
      cam.from.pos.copy(cam.pos);
      cam.from.look.copy(cam.look);
      cam.mode = 'follow';
      cam.t = 0;
      placeSun();
      emit({ type: 'drone', on: false, landed: !!spot });
    }
  }
  /** 바로 가기로 옮길 때: 드론을 그냥 끔(내 캐릭터는 옮겨 갈 자리로) */
  function droneOff() {
    if (cam.mode !== 'drone') return;
    keys.clear();
    camera.far = 2400;
    camera.updateProjectionMatrix();
    (scene.fog as THREE.FogExp2).density = FOG0;
    drone.fly = null;
    cam.from.pos.copy(cam.pos);
    cam.from.look.copy(cam.look);
    cam.mode = 'follow';
    cam.t = 0;
    emit({ type: 'drone', on: false });
  }
  const droneDir = () => V(-Math.sin(drone.yaw) * Math.cos(drone.pitch), -Math.sin(drone.pitch), -Math.cos(drone.yaw) * Math.cos(drone.pitch));
  let droneAltSent = 0;
  /** 학교 운동장(또는 부지 안)으로 이동 — 건물을 바라봄 */
  function goSchool(i: number) {
    const s = SCH.list.find((o) => o.i === i);
    if (!s || world === 'in' || fading || schWait) return;
    if (cam.mode === 'drone') return droneFlyTo(s.x, s.y, s.n, s.dr);
    if (talking !== -1) endTalk(true);
    if (cam.mode === 'intro') skipIntro();
    // 학교 둘레 칸을 먼저 다 불러온 뒤 옮김(빈 땅이 잠깐 보이지 않게)
    SCH.update(s.sp[0], s.sp[1]);
    if (!SCH.ready(s.sp[0], s.sp[1])) {
      schWait = true;
      keys.clear();
      P.target = null;
      fadeEl.textContent = s.n + ' 둘레를 불러오는 중…';
      fadeEl.style.opacity = '1';
      const t0 = performance.now();
      const poll = () => {
        SCH.update(s.sp[0], s.sp[1]);
        if (SCH.ready(s.sp[0], s.sp[1]) || performance.now() - t0 > 12000) {
          schWait = false;
          fadeEl.textContent = '';
          goSchool(i);
        } else window.setTimeout(poll, 150);
      };
      window.setTimeout(poll, 150);
      return;
    }
    fadeSwap(() => {
      fadeEl.textContent = '';
      SCH.update(s.sp[0], s.sp[1]);
      P.pos.copy(W(s.sp[0], s.sp[1]));
      P.target = null;
      P.path = [];
      P.yaw = s.sp[2];
      cam.yaw = P.yaw + Math.PI;
      // 정문: 낮게 뒤에서 — 앞쪽 본관 정면과 이름 간판이 보이게
      cam.pitch = s.gate ? 0.1 : 0.3;
      cam.dist = s.gate ? 10 : 18;
      ground.position.set(Math.round(P.pos.x / 100) * 100, 0, Math.round(P.pos.z / 100) * 100);
      placeSun();
      const fp = followPose();
      cam.pos.copy(fp.pos);
      cam.look.copy(fp.look);
      cam.mode = 'follow';
      cam.t = 1;
    });
  }
  function skipIntro() {
    if (cam.mode !== 'intro') return;
    const fp = followPose();
    camTo('follow', fp.pos, fp.look);
    cam.t = 0.35;
  }

  /* 매 장면 */
  const clock = new T.Clock();
  let now = 0;
  let raf = 0;
  let readySent = false;
  let lastNear: number | 'desk' | 'fame' | 'chief' | null = -2;
  let tick20 = 0;
  let doorK = 0;
  const tmp = V();
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = (window as any).__plazaFast ? 0.2 : Math.min(0.05, clock.getDelta());
    now += dt;
    const t = now;
    holoU.time.value = t;
    // 시각
    tick20 += dt;
    if (hourT < 1) {
      hourT = Math.min(1, hourT + dt / 1.6);
      hourShown = (hourFrom + (hourTo - hourFrom) * ease(hourT) + 24) % 24;
      applyHour(hourShown);
    } else if (mode === 'auto' && tick20 > 20) {
      hourShown = kstNow().h;
      applyHour(hourShown);
    }
    if (tick20 > 20) tick20 = 0;

    // 드론 날기
    if (cam.mode === 'drone') {
      const fwd = V(-Math.sin(drone.yaw), 0, -Math.cos(drone.yaw));
      const rt = V(-fwd.z, 0, fwd.x);
      let f = drone.pad.f, sd = drone.pad.s, u = drone.pad.u;
      if (keys.has('w') || keys.has('arrowup')) f += 1;
      if (keys.has('s') || keys.has('arrowdown')) f -= 1;
      if (keys.has('d') || keys.has('arrowright')) sd += 1;
      if (keys.has('a') || keys.has('arrowleft')) sd -= 1;
      if (keys.has(' ') || keys.has('e') || keys.has('pageup')) u += 1;
      if (keys.has('shift') || keys.has('q') || keys.has('pagedown')) u -= 1;
      if (drone.fly && (f || sd || u)) {
        drone.fly = null; // 내가 조종하면 비행 멈춤
        emit({ type: 'drone', on: true, alt: Math.round(drone.pos.y), to: '' });
      }
      if (drone.fly) {
        const F = drone.fly;
        F.t = Math.min(1, F.t + dt / F.dur);
        const e = ease(F.t), u1 = 1 - e;
        // 가로: 2차 베지어(a → c → b), 세로: 올라갔다 내려옴
        drone.pos.x = u1 * u1 * F.a.x + 2 * u1 * e * F.c.x + e * e * F.b.x;
        drone.pos.z = u1 * u1 * F.a.z + 2 * u1 * e * F.c.z + e * e * F.b.z;
        drone.pos.y = F.a.y + (F.b.y - F.a.y) * e + F.peak * Math.sin(Math.PI * e);
        const lerpA = (a0: number, a1: number, k: number) => {
          let d = a1 - a0;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          return a0 + d * k;
        };
        if (F.short) drone.yaw = lerpA(F.yaw0, F.yaw1, e);
        else {
          // 시선 = 나아가는 쪽(곡선의 접선). 처음 12%는 그쪽으로 돌아섬
          const tx = 2 * u1 * (F.c.x - F.a.x) + 2 * e * (F.b.x - F.c.x), tz = 2 * u1 * (F.c.z - F.a.z) + 2 * e * (F.b.z - F.c.z);
          const head = Math.hypot(tx, tz) > 1e-3 ? Math.atan2(-tx, -tz) : F.yaw1;
          drone.yaw = lerpA(F.yaw0, head, ease(Math.min(1, F.t / 0.12)));
          if (F.t > 0.9) drone.yaw = lerpA(drone.yaw, F.yaw1, ease((F.t - 0.9) / 0.1));
        }
        // 날아가는 동안은 앞을 조금 내려다보고, 마지막 30%에 목적지를 내려다봄
        const cruise = 0.22;
        drone.pitch = F.t < 0.7 ? F.p0 + (cruise - F.p0) * ease(Math.min(1, F.t / 0.15)) : cruise + (F.p1 - cruise) * ease((F.t - 0.7) / 0.3);
        if (F.t >= 1) {
          drone.fly = null;
          emit({ type: 'drone', on: true, alt: Math.round(drone.pos.y), to: '' });
        }
      }
      const alt = drone.pos.y;
      const spd = 16 + alt * 0.32;
      if (!drone.fly) {
        tmp.copy(fwd).multiplyScalar(f * spd).addScaledVector(rt, sd * spd);
        drone.vel.lerp(tmp, Math.min(1, dt * 2.5));
        const nx = drone.pos.x + drone.vel.x * dt, nz = drone.pos.z + drone.vel.z * dt;
        // 건물 속으로는 못 들어감
        if (!SUR.solidAt(nx, -nz, alt - 2) && !SCH.solidAt(nx, -nz, alt - 2)) {
          drone.pos.x = clamp(nx, -7200, 8000);
          drone.pos.z = clamp(nz, -10200, 4800);
        } else drone.vel.multiplyScalar(0.2);
        drone.pos.y = clamp(alt + u * (9 + alt * 0.4) * dt, DRONE_MIN, DRONE_MAX);
      }
      if (SUR.solidAt(drone.pos.x, -drone.pos.z, drone.pos.y - 2) || SCH.solidAt(drone.pos.x, -drone.pos.z, drone.pos.y - 2)) drone.pos.y = Math.min(DRONE_MAX, drone.pos.y + 20 * dt);
      // 높을수록 안개를 옅게(멀리까지 보이게)
      const k = clamp((drone.pos.y - 25) / 220);
      (scene.fog as THREE.FogExp2).density = FOG0 * (1 - k) + 0.00062 * k;
      if (Math.abs(drone.pos.y - droneAltSent) > 4) {
        droneAltSent = drone.pos.y;
        emit({ type: 'drone', on: true, alt: Math.round(drone.pos.y) });
      }
    }
    // 플레이어 움직임
    let mx = 0, mz = 0;
    if (cam.mode === 'follow') {
      const fwd = V(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
      const rt = V(-fwd.z, 0, fwd.x);
      if (keys.has('w') || keys.has('arrowup')) (mx += fwd.x), (mz += fwd.z);
      if (keys.has('s') || keys.has('arrowdown')) (mx -= fwd.x), (mz -= fwd.z);
      if (keys.has('d') || keys.has('arrowright')) (mx += rt.x), (mz += rt.z);
      if (keys.has('a') || keys.has('arrowleft')) (mx -= rt.x), (mz -= rt.z);
      if (mx || mz) (P.target = null), (P.path = []), (pathM.opacity = 0);
    }
    const run = keys.has('shift') ? 7.2 : 4.6;
    let sp = 0;
    if (mx || mz) {
      const l = Math.hypot(mx, mz);
      mx /= l;
      mz /= l;
      sp = run;
    } else if (P.target && cam.mode === 'follow') {
      // 길찾기 중간 점: 가까워지면 다음 점으로(멈추지 않고 이어 걸음)
      const reach = Math.max(0.6, run * dt * 1.2);
      while (P.path.length > 1 && Math.hypot(P.path[0].x - P.pos.x, P.path[0].z - P.pos.z) < reach) P.path.shift();
      const aim = P.path.length > 1 ? P.path[0] : P.target;
      tmp.copy(aim).sub(P.pos).setY(0);
      const dAim = tmp.length();
      const d = dAim;
      // 중간 점: 속도를 줄이지 않고 그쪽으로
      if (aim !== P.target && dAim > 0.001) {
        mx = tmp.x / dAim;
        mz = tmp.z / dAim;
        sp = run;
      } else if (d < 0.15 || d < Math.min(run, d * 4 + 1) * dt) {
        if (!blocked(P.target.x, P.target.z)) P.pos.copy(P.target);
        P.target = null;
        if (P.goTalk !== -1) startTalk(P.goTalk);
        else if (P.goDoor) enterLobby();
      } else {
        mx = tmp.x / d;
        mz = tmp.z / d;
        sp = Math.min(run, d * 4 + 1);
      }
    }
    if (sp > 0) {
      const ok = moveBy(mx * sp * dt, mz * sp * dt);
      if (!ok && P.target) {
        // 막혔으면 둘러 가기(오른쪽으로 살짝)
        if (!moveBy(-mz * sp * dt, mx * sp * dt)) P.target = null;
      }
      const ty = Math.atan2(mx, mz);
      let dy = ty - P.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      P.yaw += dy * Math.min(1, dt * 12);
      if (keys.size && cam.mode === 'follow') {
        // 키로 걸으면 카메라가 천천히 뒤로 따라붙음
        let cy = P.yaw + Math.PI - cam.yaw;
        cy = Math.atan2(Math.sin(cy), Math.cos(cy));
        if (keys.has('w') || keys.has('arrowup')) cam.yaw += cy * Math.min(1, dt * 1.2);
      }
    }
    P.speed += (sp - P.speed) * Math.min(1, dt * 10);
    me.root.position.copy(P.pos);
    me.root.rotation.y = P.yaw;
    if (high && world === 'out' && cam.mode !== 'drone') placeSun();
    if (world === 'out') {
      // 바닥 판은 나(드론이면 드론)를 따라옴(무늬는 세계 좌표라 티 나지 않음) — 멀리 있는 학교에서도 땅이 있게
      const fx = cam.mode === 'drone' ? drone.pos.x : P.pos.x, fz = cam.mode === 'drone' ? drone.pos.z : P.pos.z;
      ground.position.set(Math.round(fx / 100) * 100, 0, Math.round(fz / 100) * 100);
      schT -= dt;
      if (schT <= 0) {
        schT = 0.5;
        if (cam.mode === 'drone') {
          // 드론: 바라보는 쪽 앞을 더 넓게 불러옴
          const r = clamp(700 + drone.pos.y * 3.2, 700, 1900);
          const ahead = Math.min(r * 0.45, drone.pos.y * 1.5 / Math.max(0.25, Math.tan(drone.pitch)));
          SCH.update(drone.pos.x - Math.sin(drone.yaw) * ahead, -(drone.pos.z - Math.cos(drone.yaw) * ahead), r);
        } else SCH.update(P.pos.x, -P.pos.z);
      }
      SCH.pump();
    }
    animChibi(me, dt, t, P.speed);
    FAME?.update(t, lastDarkK);
    if (ledMat && ledTop && ledSlogan) {
      const want = Math.floor(t / 9) % 2 ? ledTop : ledSlogan;
      if (ledMat.map !== want) ledMat.map = want;
    }
    {
      const hideTags = cam.mode === 'talk' || cam.mode === 'holo' || focus >= 0 || !!focusBook;
      myTag.visible = !hideTags && cam.mode !== 'intro';
      crowd.update(dt, t, camera.position, hideTags, world, P.pos);
      if (myBub) {
        myBubT -= dt;
        myBub.material.opacity = clamp(myBubT / 0.4);
        if (myBubT <= 0) {
          disposeSprite(myBub);
          myBub = null;
        }
      }
    }
    meRing.position.copy(P.pos).setY(0.08);
    meRing.material.opacity = 0.55 + 0.25 * Math.sin(t * 4);
    // 갈 길 점선: 걷는 동안 천천히 흐려지고, 도착하면 사라짐
    if (pathM.opacity > 0) pathM.opacity = P.target ? Math.max(0.25, pathM.opacity - dt * 0.25) : 0;
    if (pin.material.opacity > 0) {
      pin.material.opacity = Math.max(0, pin.material.opacity - dt * 0.9);
      pin.scale.setScalar(1 + (0.9 - pin.material.opacity) * 0.8);
    }

    // 가까운 부스 안내원 / 안내 데스크
    let best: number | 'desk' | 'fame' | 'chief' | null = null, bd = 3.6;
    if (world === 'out') {
      // 정문: 다가가면 문이 열리고, 문 앞까지 오면 로비로
      const dd = Math.hypot(P.pos.x - doorPt.x, P.pos.z - doorPt.z);
      doorK += ((dd < 7 ? 1 : 0) - doorK) * Math.min(1, dt * 4);
      ENT.setDoors(doorK);
      if (dd < 1.0 && cam.mode === 'follow' && !fading && talking === -1) enterLobby();
    } else if (lobby) {
      const L = lobby;
      L.update(dt, t, P.pos, hourShown);
      const dd = Math.hypot(P.pos.x - L.deskSpot.x, P.pos.z - L.deskSpot.z);
      if (dd < 2.6) best = 'desk';
      const n = L.npc;
      let want = -Math.PI / 2;
      const nd = Math.hypot(P.pos.x - L.npcPos.x, P.pos.z - L.npcPos.z);
      if (nd < 8 || talking === DESK) want = Math.atan2(P.pos.x - L.npcPos.x, P.pos.z - L.npcPos.z);
      let dy = want - n.root.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      n.root.rotation.y += dy * Math.min(1, dt * 4);
      if (nd < 8 && !n.root.userData.greeted) {
        n.root.userData.greeted = true;
        n.wave = 1.1;
      }
      if (nd > 11) n.root.userData.greeted = false;
      animChibi(n, dt, t, 0);
      if (L.isExit(P.pos.x, P.pos.z) && !fading && cam.mode === 'follow') exitLobby();
      // 화면 소리: 가까울수록 크게
      if (!L.video.muted) L.video.volume = clamp(1 - (Math.hypot(P.pos.x - L.tvPos.x, P.pos.z - L.tvPos.z) - 4) / 18, 0.08, 1);
      // 책: 마우스 올리면 살짝 나오고, 고르면 화면 가운데로
      for (const b of L.books) {
        const u = b.userData;
        u.pull += ((b === hoverBook ? 1 : 0) - u.pull) * Math.min(1, dt * 10);
        u.fk += ((b === focusBook ? 1 : 0) - u.fk) * Math.min(1, dt * 7);
        if (u.pull < 0.002 && u.fk < 0.002 && !u.moved) continue;
        u.moved = u.pull > 0.002 || u.fk > 0.002;
        b.position.copy(u.home).add(tmp.copy(u.n).multiplyScalar(0.2 * u.pull));
        b.quaternion.copy(u.q);
        b.scale.setScalar(1);
        if (u.fk > 0.002) {
          const e5 = ease(clamp(u.fk));
          b.position.lerp(bookPose.pos, e5);
          b.quaternion.slerp(bookPose.q, e5);
          b.scale.setScalar(1 + (bookPose.s - 1) * e5);
        }
      }
    }
    if (world === 'out') TENTS.forEach((tt, i) => {
      const d = Math.hypot(tt.npcPos.x - P.pos.x, tt.npcPos.z - P.pos.z);
      if (d < bd) (bd = d), (best = i);
      // 부스 안내원: 가까이 오면 나를 봄
      const dd = d;
      let want = tt.npcYaw;
      if (dd < 9 || talking === i) want = Math.atan2(P.pos.x - tt.npcPos.x, P.pos.z - tt.npcPos.z);
      let dy = want - tt.npc.root.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      tt.npc.root.rotation.y += dy * Math.min(1, dt * 4);
      if (dd < 9 && !tt.npc.root.userData.greeted) {
        tt.npc.root.userData.greeted = true;
        tt.npc.wave = 1.1;
      }
      if (dd > 14) tt.npc.root.userData.greeted = false;
      animChibi(tt.npc, dt, t + i, 0);
      tt.mark.visible = !tt.visited;
      tt.mark.position.copy(tt.npcPos).setY(2.05 + Math.sin(t * 3 + i) * 0.08);
      const ld = camera.position.distanceTo(tt.label.position);
      tt.label.material.opacity = cam.mode === 'talk' || cam.mode === 'holo' ? 0 : clamp((ld - 7) / 6) * clamp(1.5 - ld / 110, 0.45, 1);
    });
    // 교육감: 평소엔 길목을 천천히 오가며 둘러보고, 다가오면 손 인사, 말 걸면 꾸벅→인사말→안내, 내 몸짓엔 따라 반응
    if (world === 'out' && chief) {
      const ch = chief, d = Math.hypot(ch.pos.x - P.pos.x, ch.pos.z - P.pos.z);
      if (d < 3.2 && d < bd) (bd = d), (best = 'chief');
      ch.busyT = Math.max(0, ch.busyT - dt);
      // 정해 둔 순서
      for (const s2 of ch.seq) s2[0] -= dt;
      while (ch.seq.length && ch.seq[0][0] <= 0) {
        const k = ch.seq.shift()![1];
        if (k.startsWith('say:')) {
          const q = k.slice(4);
          disposeSprite(ch.bub);
          ch.bub = textSprite(q, { bg: '#ffffff', fg: '#0d1830', tail: true, h: 0.4, font: 44 });
          ch.bub.position.y = 1.98;
          ch.c.root.add(ch.bub);
          ch.bubT = 4.6;
        } else if (k === 'point') {
          // 오른팔이 몸 오른쪽 앞(약 55°)을 가리키므로, 마당 한가운데가 그쪽에 오게 돌아섬
          ch.pointYaw = Math.atan2(CS_W.x - ch.pos.x, CS_W.z - ch.pos.z) + 0.96;
          chiefDo('point');
        } else chiefDo(k);
      }
      if (ch.c.onceA === null && !ch.c.waving && ch.c.once == null) ch.pointYaw = null;
      // 오가기(사람이 가까이 없고 할 일이 없을 때)
      let speed = 0;
      if (d < 9 || ch.busyT > 0 || ch.seq.length) ch.target = null;
      else if (!ch.target) {
        ch.restT -= dt;
        if (ch.restT <= 0) {
          const off = (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.8);
          const tg = ch.home.clone().addScaledVector(ch.tan, off);
          if (!blocked(tg.x, tg.z)) ch.target = tg;
          ch.restT = 5 + Math.random() * 6;
        }
      } else {
        const dx = ch.target.x - ch.pos.x, dz = ch.target.z - ch.pos.z, L = Math.hypot(dx, dz);
        if (L < 0.08) ch.target = null;
        else {
          const st = Math.min(L, dt * 0.85);
          ch.pos.x += (dx / L) * st;
          ch.pos.z += (dz / L) * st;
          ch.c.root.position.x = ch.pos.x;
          ch.c.root.position.z = ch.pos.z;
          speed = 3;
        }
      }
      // 바라볼 곳
      let want = ch.yaw;
      if (ch.pointYaw !== null) want = ch.pointYaw;
      else if (ch.target) want = Math.atan2(ch.target.x - ch.pos.x, ch.target.z - ch.pos.z);
      else if (d < 9 || ch.bubT > 0 || ch.busyT > 0) want = Math.atan2(P.pos.x - ch.pos.x, P.pos.z - ch.pos.z);
      let dy = want - ch.c.root.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      ch.c.root.rotation.y += dy * Math.min(1, dt * 3.5);
      // 다가오면 손 인사(한 번)
      if (d < 9 && !ch.c.root.userData.greeted && ch.busyT <= 0) {
        ch.c.root.userData.greeted = true;
        chiefDo('wave');
      }
      if (d > 14) ch.c.root.userData.greeted = false;
      ch.c.talk = ch.bubT > 1.2 ? 1 : 0;
      if (ch.bubT > 0) {
        ch.bubT -= dt;
        if (ch.bub) (ch.bub.material as THREE.SpriteMaterial).opacity = clamp(ch.bubT / 0.4);
        if (ch.bubT <= 0) {
          disposeSprite(ch.bub);
          ch.bub = null;
        }
      }
      animChibi(ch.c, dt, t, speed);
      // 표정: 박수·만세는 크게 웃기, 꾸벅·손 인사·말하기는 눈웃음
      const on = ch.c.onceA ? ch.c.onceA.getClip().name : ch.c.waving ? 'wave' : ch.c.talk ? 'talk' : '';
      ch.c.face?.(on === 'clap' || on === 'cheer' ? 'laugh' : on === 'bow' || on === 'wave' || on === 'talk' ? 'smile' : 'base');
    }
    // 명예의 전당: 단 둘레에 오면
    if (world === 'out' && FAME && best === null && Math.hypot(P.pos.x - FAME.group.position.x, P.pos.z - FAME.group.position.z) < 7.4) best = 'fame';
    if (talking !== -1 || fading || cam.mode === 'drone') best = null;
    if (best !== lastNear) {
      lastNear = best;
      near = best;
      emit({ type: 'near', tent: best });
    }

    // 카메라
    if (cam.mode === 'drone') {
      cam.t = Math.min(1, cam.t + dt / 1.4);
      const e2 = ease(cam.t);
      const look = drone.pos.clone().add(droneDir());
      cam.pos.lerpVectors(cam.from.pos, drone.pos, e2);
      cam.look.lerpVectors(cam.from.look, look, e2);
    } else if (cam.mode === 'intro') {
      cam.t = Math.min(1, cam.t + dt / 4.2);
      if (cam.t > 0.999) skipIntro();
      const fp = followPose();
      const e2 = ease(cam.t);
      cam.pos.lerpVectors(cam.from.pos, fp.pos, e2);
      cam.look.lerpVectors(cam.from.look, fp.look, e2);
    } else {
      cam.t = Math.min(1, cam.t + dt / 1.1);
      const e2 = ease(cam.t);
      if (cam.mode === 'follow') {
        const fp = followPose();
        if (cam.t < 1) {
          cam.pos.lerpVectors(cam.from.pos, fp.pos, e2);
          cam.look.lerpVectors(cam.from.look, fp.look, e2);
        } else {
          cam.pos.lerp(fp.pos, Math.min(1, dt * 8));
          cam.look.lerp(fp.look, Math.min(1, dt * 10));
        }
      } else {
        cam.pos.lerpVectors(cam.from.pos, cam.to.pos, e2);
        cam.look.lerpVectors(cam.from.look, cam.to.look, e2);
      }
    }
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
    sky.position.copy(camera.position);
    // 책을 꺼내 볼 때는 카메라 기준 위치를 계속 따라감(카메라는 멈춰 있음)

    // 홀로그램
    const beamOn = holo.on && focus < 0 ? 1 : 0;
    holo.beam += (beamOn - holo.beam) * Math.min(1, dt * 4);
    beamM.uniforms.op.value = holo.beam * 0.6;
    pad.material.opacity = holo.beam;
    pad.rotation.z = t * 0.6;
    spkM.opacity = holo.beam * 0.9;
    if (holo.beam > 0.01) {
      const sp2 = spkG.attributes.position;
      spkSeed.forEach(([a, b, c], n) => {
        const u = (t * 0.35 + a) % 1;
        const top = holo.corners[0].clone().lerp(holo.corners[1], b).lerp(holo.corners[3].clone().lerp(holo.corners[2], b), c);
        const p = holo.apex.clone().lerp(top, u);
        sp2.setXYZ(n, p.x, p.y, p.z);
      });
      sp2.needsUpdate = true;
    }
    cards.forEach((c, n) => {
      if (!c.mesh.visible) return;
      if (c.hide) {
        const k = clamp((t - c.hide) / 0.35);
        c.mat.uniforms.appear.value = 1 - k;
        c.mesh.scale.setScalar(1 - k * 0.3);
        if (k >= 1) {
          c.mesh.visible = false;
          c.hide = 0;
        }
        return;
      }
      const k = clamp((t - c.t0) / 0.55);
      const e3 = easeBack(k);
      c.mesh.position.lerpVectors(c.from, c.to, Math.min(1, e3));
      c.mesh.scale.setScalar(0.05 + 0.95 * clamp(e3, 0, 1.08));
      c.mat.uniforms.appear.value = clamp((t - c.t0 - 0.15) / 0.5, 0, 1);
      const hv = n === hoverCard && focus < 0 ? 1 : 0;
      c.hover += (hv - c.hover) * Math.min(1, dt * 12);
      c.mat.uniforms.hover.value = c.hover;
      if (k >= 1) {
        // 둥실둥실
        c.mesh.position.y = c.to.y + Math.sin(t * 1.6 + n) * 0.025;
        const push = (c.hover * 0.12 + (holo.sel === n ? 0.18 : 0));
        c.mesh.position.add(tmp.copy(holo.camPos).sub(c.to).normalize().multiplyScalar(push));
      }
      // 자세히 보기: 고른 카드는 화면 가운데로 크게, 나머지는 흐리게
      const fw = 0; // 확대는 화면(DOM) 모핑이 맡음
      c.fk += (fw - c.fk) * Math.min(1, dt * 7);
      if (c.fk > 0.001) {
        const e4 = ease(clamp(c.fk));
        c.mesh.position.lerp(focusPose.pos, e4);
        c.mesh.quaternion.copy(c.q).slerp(focusPose.q, e4);
        const s0 = c.mesh.scale.x;
        c.mesh.scale.set(s0 + (focusPose.sx - s0) * e4, s0 + (focusPose.sy - s0) * e4, 1);
        c.mesh.renderOrder = 12;
      } else {
        c.mesh.quaternion.copy(c.q);
        c.mesh.renderOrder = 10;
      }
      c.mat.uniforms.dim.value += ((focus >= 0 && focus !== n ? 1 : 0) - c.mat.uniforms.dim.value) * Math.min(1, dt * 7);
      c.mat.uniforms.gone.value = focus === n ? 1 : 0;
    });
    if (talking !== -1) anchorOf(talking).npc.talk = speaking ? 1 : 0;

    wind.value = t;
    TREE_T.value = t;
    WATER_T.value = t;
    skyU.time.value = t;
    if (post) {
      // 홀로그램 카드를 볼 때는 번짐을 줄여 글씨를 또렷하게
      post.bloom.strength += ((cam.mode === 'holo' || cam.mode === 'talk' ? bloomBase * 0.35 : bloomBase) - post.bloom.strength) * Math.min(1, dt * 4);
      post.render(world === 'in' && lobby ? lobby.scene : scene, camera, t);
    } else renderer.render(world === 'in' && lobby ? lobby.scene : scene, camera);
    // 느린 PC 자동 낮춤: 걷기 화면 첫 4초 평균이 초당 26장 아래면 후처리·풀포기를 끔
    if (!perfDone && cam.mode === 'follow' && !document.hidden) {
      const pn = performance.now();
      if (perfLast) {
        perfT += (pn - perfLast) / 1000;
        perfN++;
      }
      perfLast = pn;
      if (perfT > 4) {
        perfDone = true;
        if (perfN / perfT < 26 && !(window as any).__plazaShot) {
          post?.dispose();
          post = null;
          if (grassMesh) grassMesh.visible = false;
          renderer.setPixelRatio(1);
          resize();
        }
      }
    }
    if (!readySent) {
      readySent = true;
      emit({ type: 'ready' });
    }
  }
  let speaking = false;
  applyHour(hourShown);
  resize();
  frame();

  return {
    setMode,
    /** 함께 접속 — 내 상태 읽기, 다른 사람 반영 */
    net: {
      state: () => ({ x: P.pos.x, z: P.pos.z, y: P.yaw, s: P.speed, w: world }),
      meta: crowd.meta,
      move: crowd.move,
      leave: crowd.drop,
      emote: crowd.emote,
      count: crowd.count,
      roster: crowd.roster,
      clear: crowd.clear,
    },
    /** 내 몸짓 + 말풍선 */
    emote: (k: Emote) => {
      playEmote(me, k);
      // 교육감 가까이에서 몸짓하면 따라 반응(인사엔 손 인사, 박수엔 박수, 좋아요·반가워요엔 만세)
      if (chief && world === 'out' && chief.busyT <= 0 && Math.hypot(chief.pos.x - P.pos.x, chief.pos.z - P.pos.z) < 9)
        chief.seq.push([0.5, k === 'hi' ? 'wave' : k === 'clap' ? 'clap' : 'cheer']);
      disposeSprite(myBub);
      myBub = bubble(k);
      myBub.position.y = 2.12;
      me.root.add(myBub);
      myBubT = 2.6;
    },
    setName: (n: string) => {
      disposeSprite(myTag);
      myTag = nameTag(n, true);
      myTag.position.y = 1.78;
      me.root.add(myTag);
    },
    setLook: (l: Look) => {
      const old = me;
      const parent = old.root.parent;
      me = makeChibi(lookOpt(l));
      lift(me.root);
      me.root.add(myTag);
      if (myBub) me.root.add(myBub);
      me.root.position.copy(P.pos);
      me.root.rotation.y = P.yaw;
      parent?.add(me.root);
      old.root.removeFromParent();
      old.mixer.stopAllAction();
      old.mixer.uncacheRoot(old.model);
      me.hop = 1;
    },
    talk: (i: number) => startTalk(i),
    walkTo: (i: number) => walkToTent(i),
    goLobby,
    goHome,
    goJJ,
    /** 걷기 ↔ 드론 */
    setDrone,
    /** 휴대폰 화면 단추: f 앞뒤, s 좌우, u 위아래(-1~1) */
    dronePad: (p: { f?: number; s?: number; u?: number }) => Object.assign(drone.pad, p),
    /** 전주 시내 학교 목록(이름·종류) */
    schools: () => SCH.list.map((s) => ({ i: s.i, n: s.n, s: s.s, k: s.k })),
    goSchool,
    /** 광장 중심(부스 마당)에서 떨어진 거리(m) */
    away: () => (world === 'out' ? Math.hypot(P.pos.x - start.x, P.pos.z - start.z) : 0),
    talkDesk: () => world === 'in' && startTalk(DESK),
    /** 교육감에게 인사 */
    greetChief,
    search: (list: PlazaTool[]) => showResults(list),
    /** 로비 화면 소리 켜기·끄기 — 누른 순간이라 자동재생 제한에 안 걸림 */
    tvSound: (on: boolean) => {
      tvSound = on;
      if (lobby) {
        lobby.video.muted = !on;
        if (world === 'in') lobby.video.play().catch(() => null);
      }
    },
    showTools,
    endTalk: () => endTalk(),
    page: (d: number) => holo.on && showPage(holo.page + d),
    world: () => world,
    select,
    focus: (n: number | null) => focusCard(n),
    speak: (on: boolean) => (speaking = on),
    near: () => near,
    shot: () => cv.toDataURL('image/png'),
    debug: { scene, renderer, get post() { return post; }, P, cam, drone, SCH, TENTS, ENT, startTalk, showTools, applyHour, holo, cards, camera, enterLobby, exitLobby, get lobby() { return lobby; }, openBook, crowd, SUR, HQ, goTo, blocked },
    destroy() {
      cancelAnimationFrame(raf);
      crowd.clear();
      ro.disconnect();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      [scene, ...(lobby ? [lobby.scene] : [])].forEach((sc2) => sc2.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        ms.forEach((m) => {
          Object.values(m).forEach((v) => v && v.isTexture && v.dispose());
          m.dispose();
        });
      }));
      fadeEl.remove();
      if (lobby) {
        lobby.video.pause();
        lobby.video.removeAttribute('src');
        lobby.video.load();
      }
      post?.dispose();
      ENV.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      cv.remove();
    },
  };
}
export type PlazaEngine = ReturnType<typeof createPlaza>;
