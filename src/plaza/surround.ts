/**
 * 3D 광장 — 청사 주변 동네(건물·도로·땅 쓰임)
 * 자료: surround.json (tools/plaza_surround/make.py로 만듦)
 *  - 건물: VWorld GIS건물통합정보(청사 3D 지도 자료) — 외곽선·높이·벽색·지붕색
 *  - 도로·공원·주거지·물: © OpenStreetMap 기여자(ODbL)
 *  - 운동장: 청사 3D 지도의 학교 운동장 자료
 *  - 나무 자리·용호공원·동암고 운동장·연못: VWorld 항공사진을 보고 짚음(사진을 깔지는 않음)
 * 좌표: 원점 = 본관 중심, x=동, y=북(m) → three (x, 높이, -y)
 * 색은 청사 3D 지도(그림풍 지도)와 같은 계열.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import data from './surround.json';
import { toon } from './chibi';
import { plantTrees, worldGrain, waveNormal, grassTex, textTex, addSigns, litWindowsTex, gltfLoader, type SignSpec } from './look';
import nbUrl from './nbhd.glb?url';
import nbData from './nbhd.json';
/** 로드뷰로 건물별로 다시 만든 건물(블렌더 nbhd.glb — 만드는 스크립트 tools/plaza_nbhd/build_nbhd.py) */
const NB = nbData as unknown as { ids: number[]; signs: SignSpec[] };
const NB_IDS = new Set(NB.ids);

/** [유형, 높이, 벽색, 지붕색, 지붕 모양(flat|hip|gable|pyr|barrel), 외곽선, 둘러싼 사각형, 꼬리표, (학교) 띠색] */
type Rec = [string, number, string, string, string, number[], number[], string?, string?];
export type AreaData = {
  b: Rec[];
  r: [string, number[]][];
  a: [string, number[]][];
  /** 나무 자리 x,y,… */
  t?: number[];
  /** 데크길(선), 정자(점), 운동장 금 긋기(사각형) */
  deck?: number[][];
  gz?: number[][];
  lines?: number[][];
  /** 학교 울타리(선) */
  fence?: number[][];
  /** 학교 이름 간판(본관 정면) */
  signs?: SignSpec[];
};
const D0 = data as unknown as AreaData;

const AREA_COL: Record<string, string> = {
  res: '#c9ceb3', com: '#cfccbf', park: '#a3c27c', wood: '#8fae69', water: '#7eb2d8', pitch: '#c9b07d',
  f_sand: '#d9c290', f_turf: '#5f9e52', f_court: '#4f84b6', f_track: '#c2654c',
  parking: '#9a9ea4', open: '#d3c99d', sch: '#b4afa3', reed: '#b3c287', pond: '#6db7a8', court: '#3fa58f', tennis: '#4f8f6a',
};
const AREA_ORDER = ['res', 'com', 'park', 'wood', 'parking', 'sch', 'pitch', 'open', 'reed', 'water', 'pond', 'f_sand', 'f_turf', 'f_track', 'f_court', 'court', 'tennis'];
/** 도로 폭(m) — 실제 폭에 가깝게 */
const ROAD_W: Record<string, number> = {
  primary: 24, secondary: 20, secondary_link: 9, tertiary: 15, tertiary_link: 8, unclassified: 9, residential: 7,
  living_street: 6, service: 5, pedestrian: 4, footway: 2.4, cycleway: 2.4, path: 2,
};
const PATHS = new Set(['footway', 'cycleway', 'path', 'pedestrian']);
const MINOR = new Set(['service', 'living_street']);

const pts = (f: number[]) => {
  const o: [number, number][] = [];
  for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);
  return o;
};
function inPoly(x: number, y: number, poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segDist(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
const area = (p: [number, number][]) => {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]);
  return s / 2; // >0: 시계 반대(CCW)
};
/** 바닥에 까는 평면(색은 꼭짓점 색) */
export function flatGeo(poly: [number, number][], col: THREE.Color) {
  const s = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2); // (x, y) → (x, 0, -y)
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}
/** 길 띠: 마디마다 둥근 이음 */
export function ribbonGeo(line: [number, number][], w: number, col: THREE.Color) {
  const P: number[] = [];
  const h = w / 2;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / l) * h, ny = ((bx - ax) / l) * h;
    const q = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
    P.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]); // 위에서 볼 때 시계 반대
  }
  const seg = w > 6 ? 10 : 6;
  for (const [x, y] of line)
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      P.push(x, y, x + Math.cos(a0) * h, y + Math.sin(a0) * h, x + Math.cos(a1) * h, y + Math.sin(a1) * h);
    }
  const pos = new Float32Array((P.length / 2) * 3), c = new Float32Array((P.length / 2) * 3);
  for (let i = 0, j = 0; i < P.length; i += 2, j += 3) {
    pos[j] = P[i];
    pos[j + 1] = 0; // 높이는 겹(layer)마다 따로 올림
    pos[j + 2] = -P[i + 1];
    col.toArray(c, j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** 창문 무늬(벽) — 4×4칸에 창이 무작위로 켜짐 */
export function windowTex(lit: boolean, pbr = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let seed = 17;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = pbr ? '#00e600' : lit ? '#000000' : '#ffffff';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const on = r() < 0.4;
      if (pbr) {
        g.fillStyle = '#002a8c';
        g.fillRect(i * 64 + 18, j * 64 + 18, 28, 24);
        continue;
      }
      if (lit) {
        if (!on) continue;
        g.fillStyle = r() < 0.7 ? '#ffd9a0' : '#fff2d8';
      } else g.fillStyle = '#9fb3c4';
      g.fillRect(i * 64 + 18, j * 64 + 18, 28, 24);
    }
  // 지붕 자리(왼쪽 아래 귀퉁이)는 민무늬
  g.fillStyle = pbr ? '#00e600' : lit ? '#000000' : '#ffffff';
  g.fillRect(0, 248, 8, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (!pbr) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 땅 쓰임 바닥: 꼭짓점 색 + 세계 좌표 결 */
function landMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  // 잔디 결을 회색으로 써서 공원·숲 바닥에 질감
  return worldGrain(m, { detail: grassTex().map, scale: 6, amount: 0.5, macro: 0.35, tint: true });
}
/** 물: 하늘이 비치는 잔물결 */
function waterMat() {
  const nm = waveNormal();
  const m = new THREE.MeshStandardMaterial({ color: '#2c4f5a', roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WATER_T;
    sh.uniforms.uWave = { value: nm };
    sh.vertexShader = 'varying vec3 vWPw;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uT; uniform sampler2D uWave; varying vec3 vWPw;\n' + sh.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        vec3 a = texture2D(uWave, vWPw.xz / 14.0 + vec2(uT * 0.010, uT * 0.006)).xyz * 2.0 - 1.0;
        vec3 b = texture2D(uWave, vWPw.xz / 9.0 - vec2(uT * 0.008, -uT * 0.011)).xyz * 2.0 - 1.0;
        vec2 d = (a.xy + b.xy) * 0.18;
        vec3 wn = normalize(vec3(d.x, 1.0, -d.y));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
      }`,
    );
  };
  return m;
}
export const WATER_T = { value: 0 };

/**
 * 건물 종류별 외벽 무늬(4칸 × 4층, 한 칸 64px). mode: map(색) · emi(밤 창불) · pbr(G=거칠기, B=금속성)
 *  apt: 긴 창 + 발코니 난간 / shop: 큰 유리 + 층띠 / house: 작은 창 둘 / other: 학교·공장형 긴 창
 *  store: 상가 1층(가게 유리 + 간판 띠, 띠 색은 칸마다 다름)
 */
type Kind = 'apt' | 'shop' | 'house' | 'other' | 'store' | 'school' | 'schoolC' | 'schoolE' | 'gym';
const facadeCache: Record<string, THREE.CanvasTexture> = {};
function facadeTex(kind: Kind, mode: 'map' | 'emi' | 'pbr') {
  const key = kind + mode;
  if (facadeCache[key]) return facadeCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let seed = kind.length * 31 + 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const WALL = mode === 'map' ? '#ffffff' : mode === 'emi' ? '#000000' : '#00e600';
  const GLASS = mode === 'map' ? '#8ea3b6' : mode === 'pbr' ? '#002a8c' : null;
  const FRAME = mode === 'map' ? '#e9ecef' : mode === 'emi' ? '#000000' : '#00b000';
  g.fillStyle = WALL;
  g.fillRect(0, 0, 256, 256);
  const litK = kind.startsWith('school') || kind === 'gym' ? 0.14 : 0.45;
  const lit = () => (r() < litK ? (r() < 0.7 ? '#ffd9a0' : '#fff2d8') : null);
  const win = (x: number, y: number, w: number, h: number) => {
    if (mode === 'emi') {
      const l = lit();
      if (l) (g.fillStyle = l), g.fillRect(x, y, w, h);
    } else {
      g.fillStyle = GLASS!;
      g.fillRect(x, y, w, h);
      if (mode === 'map') {
        // 하늘 반사 얼룩
        g.fillStyle = 'rgba(255,255,255,.14)';
        g.fillRect(x, y, w, h * 0.35);
      }
    }
  };
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = i * 64, y = j * 64;
      if (kind === 'apt') {
        win(x + 4, y + 12, 56, 30);
        if (mode !== 'emi') {
          g.fillStyle = FRAME;
          g.fillRect(x + 4, y + 36, 56, 3); // 난간
          g.fillRect(x + 31, y + 12, 2, 30);
          g.fillStyle = mode === 'map' ? '#d5d9dd' : FRAME;
          g.fillRect(x, y + 44, 64, 6); // 슬래브 띠
        }
      } else if (kind === 'shop') {
        win(x + 3, y + 8, 58, 42);
        if (mode !== 'emi') {
          g.fillStyle = FRAME;
          g.fillRect(x + 31, y + 8, 2, 42);
          g.fillRect(x + 3, y + 28, 58, 2);
          g.fillStyle = mode === 'map' ? '#cfd2d5' : FRAME;
          g.fillRect(x, y + 50, 64, 14);
        }
      } else if (kind === 'house') {
        // 다가구·빌라(로드뷰: 가로 사이딩 벽 + 큰 창 + 일부 철제 발코니)
        if (mode === 'map') {
          g.fillStyle = 'rgba(0,0,0,.07)';
          for (let k = 0; k < 64; k += 6) g.fillRect(x, y + k, 64, 1); // 사이딩 줄
        }
        const wide = r() < 0.5;
        if (wide) win(x + 8, y + 14, 48, 30);
        else {
          win(x + 8, y + 16, 20, 26);
          win(x + 36, y + 16, 20, 26);
        }
        if (mode === 'map') {
          g.strokeStyle = '#f4f4f2';
          g.lineWidth = 3;
          if (wide) g.strokeRect(x + 8, y + 14, 48, 30);
          else (g.strokeRect(x + 8, y + 16, 20, 26), g.strokeRect(x + 36, y + 16, 20, 26));
          g.fillStyle = '#d9d6cf';
          g.fillRect(x + 4, y + 46, 56, 4); // 창 아래 턱
          if (wide && r() < 0.6) {
            // 철제 발코니 난간
            g.fillStyle = '#3a3f45';
            g.fillRect(x + 6, y + 32, 52, 2);
            for (let k = 0; k <= 52; k += 4) g.fillRect(x + 6 + k, y + 32, 1, 12);
          }
        } else if (mode === 'pbr') {
          g.fillStyle = '#00e600';
          g.fillRect(x + 4, y + 46, 56, 4);
        }
      } else if (kind === 'other') {
        win(x + 4, y + 16, 56, 28);
        if (mode !== 'emi') {
          g.fillStyle = FRAME;
          for (const k of [18, 32, 46]) g.fillRect(x + k, y + 16, 2, 28);
        }
      } else if (kind === 'school') {
        // 학교 교실 쪽(로드뷰 흔한 꼴): 한 칸 3.0m × 층 3.8m — 허리벽 0.9m, 큰 미닫이 창(흰 창틀 4쪽 + 위 고정창)
        const wx = x + 4, wy = y + 14, ww = 56, wh = 36;
        win(wx, wy, ww, wh);
        if (mode !== 'emi') {
          g.fillStyle = mode === 'map' ? '#f6f6f2' : FRAME;
          g.fillRect(wx - 2, wy - 2, ww + 4, 3);
          g.fillRect(wx - 2, wy + wh - 1, ww + 4, 3);
          g.fillRect(wx - 2, wy, 3, wh);
          g.fillRect(wx + ww - 1, wy, 3, wh);
          for (const k of [14, 28, 42]) g.fillRect(wx + k - 1, wy + 9, 2, wh - 9);
          g.fillRect(wx, wy + 8, ww, 2); // 위 고정창 가름대
          g.fillStyle = mode === 'map' ? 'rgba(0,0,0,.10)' : FRAME;
          g.fillRect(x, y + 52, 64, 2); // 창 아래 턱 그림자
        }
      } else if (kind === 'schoolC') {
        // 복도 쪽: 높이 달린 가로 띠창
        win(x + 5, y + 10, 54, 22);
        if (mode !== 'emi') {
          g.fillStyle = mode === 'map' ? '#f6f6f2' : FRAME;
          g.fillRect(x + 3, y + 8, 58, 3);
          g.fillRect(x + 3, y + 31, 58, 3);
          for (const k of [5, 31, 57]) g.fillRect(x + k, y + 10, 2, 22);
        }
      } else if (kind === 'schoolE') {
        // 끝 벽: 거의 민벽, 두 번째 칸에 계단실 세로창
        if (i === 1) {
          win(x + 20, y + 4, 24, 56);
          if (mode !== 'emi') {
            g.fillStyle = mode === 'map' ? '#f6f6f2' : FRAME;
            g.fillRect(x + 18, y + 2, 28, 3);
            g.fillRect(x + 31, y + 4, 2, 56);
            g.fillRect(x + 20, y + 30, 24, 2);
          }
        } else if (mode === 'map') {
          g.fillStyle = 'rgba(0,0,0,.05)';
          g.fillRect(x, y + 62, 64, 2); // 층 줄눈
        }
      } else if (kind === 'gym') {
        // 강당·체육관: 아래는 벽, 위에 높은 띠창(한 칸 4m × 벽 전체 높이)
        win(x + 4, y + 9, 56, 15);
        if (mode !== 'emi') {
          g.fillStyle = mode === 'map' ? '#f6f6f2' : FRAME;
          g.fillRect(x + 2, y + 7, 60, 3);
          g.fillRect(x + 2, y + 23, 60, 3);
          for (const k of [4, 22, 41, 58]) g.fillRect(x + k, y + 9, 2, 15);
          if (mode === 'map') {
            g.fillStyle = 'rgba(0,0,0,.06)';
            for (let k = 0; k < 64; k += 16) g.fillRect(x + k, y + 28, 1, 36); // 벽 판 줄눈
            g.fillStyle = 'rgba(0,0,0,.10)';
            g.fillRect(x, y + 27, 64, 2);
          }
        }
      } else {
        // store: 위 간판 띠 + 아래 가게 유리(문 포함). 4칸마다 띠 색이 다름
        const SIGN = ['#c8323a', '#1f5fb8', '#1b8a5a', '#f2c21b', '#ffffff', '#5a3a2a', '#e0602a', '#2a2f38'];
        const sc = SIGN[Math.floor(r() * SIGN.length)];
        if (mode === 'map') {
          g.fillStyle = sc;
          g.fillRect(x + 2, y + 2, 60, 14);
          // 간판 테두리(상호는 로드뷰로 확인한 건물에만 글자로 넣음)
          g.fillStyle = 'rgba(0,0,0,.18)';
          g.fillRect(x + 2, y + 14, 60, 2);
        } else if (mode === 'emi') {
          g.fillStyle = '#9a9a9a';
          g.fillRect(x + 2, y + 2, 60, 14);
        }
        win(x + 4, y + 20, 56, 42);
        if (mode !== 'emi') {
          g.fillStyle = mode === 'map' ? '#3b4048' : FRAME;
          g.fillRect(x + 4, y + 20, 56, 2);
          g.fillRect(x + 30, y + 20, 2, 42);
          g.fillRect(x + 4, y + 60, 56, 2);
        } else {
          g.fillStyle = '#ffe2b0';
          g.fillRect(x + 4, y + 20, 56, 42);
        }
      }
    }
  // 지붕 자리(왼쪽 아래 귀퉁이)는 민무늬
  g.fillStyle = WALL;
  g.fillRect(0, 248, 8, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (mode === 'map' || mode === 'emi') t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(0.25, 0.25);
  facadeCache[key] = t;
  return t;
}
const kindOf = (t: string): Kind => (t === 'apt' ? 'apt' : t === 'shop' ? 'shop' : t === 'house' || t === 'villa' ? 'house' : 'other');
/** 로드뷰(카카오 2026.02)로 확인한 이름난 건물 — 중심 좌표(본관 원점, m)로 찾음 */
const LANDMARKS: { at: [number, number]; style: 'glassFrame'; signs: { t: string; bg: string; fg: string; z: [number, number]; w: number; face: [number, number]; font?: number }[] }[] = [];

type Acc = { P: number[]; C: number[]; U: number[]; N: number[] };
/**
 * 학교 건물(VWorld 외곽선·층수) — 전국 학교에 흔한 꼴로 만듦
 *  · 교실 쪽(남향, 남북이 애매하면 동쪽): 큰 창 + 층마다 차양(가로 콘크리트 띠)
 *  · 복도 쪽: 높이 달린 띠창 / 짧은 끝 벽: 민벽 + 계단실 세로창
 *  · 옥상: 색 띠 난간 + 계단실 / 강당·체육관: 위 띠창 + 둥근 금속 지붕
 */
function buildSchools(recs: { p: [number, number][]; h: number; gym: boolean; wall: string; roof: string; acc: string; obb: number[] }[], ACC: Record<Kind, Acc>) {
  if (!recs.length) return;
  const wallC = new THREE.Color(), accC = new THREE.Color(), roofC = new THREE.Color(), ledgeC = new THREE.Color();
  const Z = 0.005;
  const quad = (A: Acc, q: number[][], col: THREE.Color, n: number[], uv?: number[]) => {
    const [a, b, c, d] = q;
    A.P.push(...a, ...b, ...c, ...a, ...c, ...d);
    const u = uv ?? [Z, Z, Z, Z, Z, Z, Z, Z];
    A.U.push(u[0], u[1], u[2], u[3], u[4], u[5], u[0], u[1], u[4], u[5], u[6], u[7]);
    for (let k = 0; k < 6; k++) (A.C.push(col.r, col.g, col.b), A.N.push(n[0], n[1], n[2]));
  };
  const tri = (A: Acc, a: number[], b: number[], c: number[], col: THREE.Color) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    A.P.push(...a, ...b, ...c);
    A.U.push(Z, Z, Z, Z, Z, Z);
    for (let k = 0; k < 3; k++) (A.C.push(col.r, col.g, col.b), A.N.push(nx, ny, nz));
  };
  const V = (x: number, y: number, z: number) => [x, z, -y];
  for (const r of recs) {
    const { p, h } = r;
    wallC.set(r.wall);
    accC.set(r.acc);
    roofC.set(r.roof);
    ledgeC.copy(wallC).lerp(new THREE.Color('#ffffff'), 0.55);
    // 긴 축(둘러싼 사각형)
    const q = pts(r.obb ?? []);
    let ax = 1, ay = 0, L = 0, Sh = 0;
    if (q.length === 4) {
      const e1 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), e2 = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]);
      const [a0, b0] = e1 >= e2 ? [q[0], q[1]] : [q[1], q[2]];
      L = Math.max(e1, e2); Sh = Math.min(e1, e2);
      ax = (b0[0] - a0[0]) / L; ay = (b0[1] - a0[1]) / L;
    }
    const floors = Math.max(1, Math.round((h - 0.2) / 3.8));
    /* 벽 */
    let run = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) continue;
      const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
      const nx = dy, ny = -dx; // 바깥쪽
      let kind: Kind;
      if (r.gym) kind = 'gym';
      else {
        const along = Math.abs(dx * ax + dy * ay);
        const long = len >= 14 || (along > 0.7 && len >= 8);
        const south = -ny;
        kind = !long ? 'schoolE' : south > 0.3 || (Math.abs(south) <= 0.3 && nx > 0) ? 'school' : 'schoolC';
      }
      const A = ACC[kind];
      const BAY = r.gym ? 4 : 3, FL = r.gym ? h : 3.8;
      const u0 = run / BAY, u1 = (run + len) / BAY;
      run += len;
      const v0 = -0.5 / FL, v1 = h / FL;
      quad(A, [V(a[0], a[1], -0.5), V(b[0], b[1], -0.5), V(b[0], b[1], h), V(a[0], a[1], h)], wallC, [nx, 0, -ny], [u0, v0, u1, v0, u1, v1, u0, v1]);
      /* 난간(옥상 둘레): 바깥은 띠색, 안쪽은 벽색 */
      const PH = r.gym ? 0.5 : 0.95;
      const o = 0.03, ii = 0.25;
      const ao = [a[0] + nx * o, a[1] + ny * o], bo = [b[0] + nx * o, b[1] + ny * o];
      const ai = [a[0] - nx * ii, a[1] - ny * ii], bi = [b[0] - nx * ii, b[1] - ny * ii];
      quad(ACC.school, [V(ao[0], ao[1], h - 0.15), V(bo[0], bo[1], h - 0.15), V(bo[0], bo[1], h + PH), V(ao[0], ao[1], h + PH)], r.gym ? ledgeC : accC, [nx, 0, -ny]);
      quad(ACC.school, [V(ai[0], ai[1], h), V(bi[0], bi[1], h), V(bi[0], bi[1], h + PH), V(ai[0], ai[1], h + PH)], wallC, [-nx, 0, ny]);
      quad(ACC.school, [V(ao[0], ao[1], h + PH), V(bo[0], bo[1], h + PH), V(bi[0], bi[1], h + PH), V(ai[0], ai[1], h + PH)], ledgeC, [0, 1, 0]);
      /* 차양: 교실 쪽 창 위마다 0.6m 내민 콘크리트 띠 */
      if (kind === 'school' && len > 4) {
        const out = 0.6, t0 = 0.15 / len;
        const sa = [a[0] + dx * 0.15, a[1] + dy * 0.15], sb = [b[0] - dx * 0.15, b[1] - dy * 0.15];
        void t0;
        const sao = [sa[0] + nx * out, sa[1] + ny * out], sbo = [sb[0] + nx * out, sb[1] + ny * out];
        for (let f = 0; f < floors; f++) {
          const zb = f * 3.8 + 3.05, zt = zb + 0.16;
          if (zt > h - 0.3) break;
          quad(ACC.school, [V(sa[0], sa[1], zt), V(sb[0], sb[1], zt), V(sbo[0], sbo[1], zt), V(sao[0], sao[1], zt)], ledgeC, [0, 1, 0]);
          quad(ACC.school, [V(sao[0], sao[1], zb), V(sbo[0], sbo[1], zb), V(sbo[0], sbo[1], zt), V(sao[0], sao[1], zt)], ledgeC, [nx, 0, -ny]);
          quad(ACC.school, [V(sa[0], sa[1], zb), V(sb[0], sb[1], zb), V(sbo[0], sbo[1], zb), V(sao[0], sao[1], zb)], ledgeC.clone().multiplyScalar(0.8), [0, -1, 0]);
        }
      }
    }
    /* 지붕 판 */
    const tris = THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const t of tris) tri(ACC.school, V(p[t[0]][0], p[t[0]][1], h), V(p[t[1]][0], p[t[1]][1], h), V(p[t[2]][0], p[t[2]][1], h), roofC);
    if (q.length !== 4) continue;
    const e1 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), e2 = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]);
    const [a0, b0, , d0] = e1 >= e2 ? q : [q[1], q[2], q[3], q[0]];
    const bx = -ay, by = ax; // 짧은 축
    if (r.gym) {
      /* 둥근 금속 지붕(긴 축을 따라) */
      const rise = Math.max(1.2, Math.min(Sh * 0.13, 3.6)), SEG = 12, ov = 0.4;
      const metal = roofC;
      const pt = (s: number, t: number) => {
        // s: 긴 축 0~1, t: 짧은 축 0~1
        const x = a0[0] + (b0[0] - a0[0]) * s + (d0[0] - a0[0]) * t, y = a0[1] + (b0[1] - a0[1]) * s + (d0[1] - a0[1]) * t;
        return [x, y];
      };
      const ext = ov / Math.max(L, 1), exs = ov / Math.max(Sh, 1);
      for (let k = 0; k < SEG; k++) {
        const t0 = -exs + (k / SEG) * (1 + 2 * exs), t1 = -exs + ((k + 1) / SEG) * (1 + 2 * exs);
        const z0 = h + 0.2 + rise * Math.sin(Math.PI * Math.min(1, Math.max(0, t0))), z1 = h + 0.2 + rise * Math.sin(Math.PI * Math.min(1, Math.max(0, t1)));
        const A0 = pt(-ext, t0), B0 = pt(1 + ext, t0), A1 = pt(-ext, t1), B1 = pt(1 + ext, t1);
        tri(ACC.school, V(A0[0], A0[1], z0), V(B0[0], B0[1], z0), V(B1[0], B1[1], z1), metal);
        tri(ACC.school, V(A0[0], A0[1], z0), V(B1[0], B1[1], z1), V(A1[0], A1[1], z1), metal);
      }
      // 박공 끝(벽색 반원)
      for (const s0 of [0, 1]) {
        for (let k = 0; k < SEG; k++) {
          const t0 = k / SEG, t1 = (k + 1) / SEG;
          const P0 = pt(s0, t0), P1 = pt(s0, t1);
          tri(ACC.school, V(P0[0], P0[1], h), V(P1[0], P1[1], h), V(P1[0], P1[1], h + 0.2 + rise * Math.sin(Math.PI * t1)), wallC);
          tri(ACC.school, V(P0[0], P0[1], h), V(P1[0], P1[1], h + 0.2 + rise * Math.sin(Math.PI * t1)), V(P0[0], P0[1], h + 0.2 + rise * Math.sin(Math.PI * t0)), wallC);
        }
      }
      continue;
    }
    /* 옥상 계단실: 긴 축 한쪽 1/4 지점 */
    if (L > 20 && Sh > 9) {
      const cx = a0[0] + (b0[0] - a0[0]) * 0.22 + (d0[0] - a0[0]) * 0.5, cy = a0[1] + (b0[1] - a0[1]) * 0.22 + (d0[1] - a0[1]) * 0.5;
      if (inPoly(cx, cy, p)) {
        const hw = 3.4, hd = Math.min(2.6, Sh / 2 - 1.5), H2 = 3.3;
        const c4 = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [cx + ax * u + bx * v, cy + ay * u + by * v]);
        for (let k = 0; k < 4; k++) {
          const a = c4[k], b = c4[(k + 1) % 4];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
          quad(ACC.schoolE, [V(a[0], a[1], h), V(b[0], b[1], h), V(b[0], b[1], h + H2), V(a[0], a[1], h + H2)], wallC, [nx, 0, -ny], [0, 0, len / 3, 0, len / 3, H2 / 3.8, 0, H2 / 3.8]);
        }
        quad(ACC.school, [V(c4[0][0], c4[0][1], h + H2), V(c4[1][0], c4[1][1], h + H2), V(c4[2][0], c4[2][1], h + H2), V(c4[3][0], c4[3][1], h + H2)], ledgeC, [0, 1, 0]);
      }
    }
  }
}

/** 칸마다 새로 만들지 않고 같이 쓰는 재질 */
const MC: Record<string, unknown> = {};
const cm = <M,>(k: string, f: () => M): M => (MC[k] ??= f()) as M;
const roadMat = (units: number) =>
  cm('road' + units, () => worldGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: units }), { scale: 4, amount: 0.55, macro: 0.25 }));
const bldMat = (kind: Kind) =>
  cm('bld' + kind, () => {
    const map = facadeTex(kind, 'map'), emi = facadeTex(kind, 'emi'), rm = facadeTex(kind, 'pbr');
    // 벽은 거칠게, 창은 매끈하게(하늘이 비침)
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, envMapIntensity: 1.1, emissiveMap: emi, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, side: THREE.DoubleSide });
    worldGrain(mat, { scale: 9, amount: 0.22, macro: 0.2 });
    if (kind === 'store') {
      // 가게 줄은 1층 한 줄만(세로 반복 없이)
      [map, emi, rm].forEach((t) => (t.repeat.set(0.25, 0.25), (t.offset.y = 0)));
    }
    return mat;
  });
/** 학교 울타리: 초록 철망 + 3m마다 기둥 */
const fenceMat = () =>
  cm('fence', () => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.strokeStyle = 'rgba(52,110,70,.85)';
    g.lineWidth = 1.2;
    for (let k = -64; k < 128; k += 6) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke();
    }
    g.fillStyle = '#2f6a45';
    g.fillRect(0, 0, 4, 64); // 기둥
    g.fillRect(0, 0, 64, 4); // 윗 띠
    g.fillRect(0, 58, 64, 6); // 아랫 띠
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 0.7, metalness: 0.2 });
  });

export function makeSurround(scene: THREE.Scene, opt: { shadows: boolean; low?: boolean; avoid: (x: number, y: number) => boolean }) {
  return buildArea(scene, D0, { ...opt, hq: true });
}

/**
 * 동네 한 덩어리(건물·도로·땅 쓰임·나무)를 만듦
 *  - 도교육청 둘레(surround.json, hq) · 학교 둘레 칸(public/plaza_sch/*.json)이 같은 방식으로 그려짐
 */
export function buildArea(parent: THREE.Object3D, D: AreaData, opt: { shadows: boolean; low?: boolean; avoid?: (x: number, y: number) => boolean; hq?: boolean }) {
  const group = new THREE.Group();
  group.name = opt.hq ? 'surround' : 'area';
  parent.add(group);
  const tmpC = new THREE.Color();

  /* 땅 쓰임 */
  {
    const geos: THREE.BufferGeometry[] = [], waters: THREE.BufferGeometry[] = [];
    const list = [...D.a].sort((a, b) => AREA_ORDER.indexOf(a[0]) - AREA_ORDER.indexOf(b[0]));
    list.forEach(([k, f]) => {
      const p = pts(f);
      if (p.length < 3) return;
      const g = flatGeo(p, tmpC.set(AREA_COL[k] ?? AREA_COL.res));
      g.translate(0, 0.008 + AREA_ORDER.indexOf(k) * 0.002, 0); // 종류마다 높이 한 칸(길보다 아래)
      (k === 'water' || k === 'pond' ? waters : geos).push(g);
    });
    // 물: 햇빛이 반짝이게
    if (waters.length) {
      const w = new THREE.Mesh(
        mergeGeometries(waters),
        cm('water', waterMat),
      );
      w.position.y = 0.01;
      w.receiveShadow = opt.shadows;
      w.renderOrder = -2;
      group.add(w);
      waters.forEach((g) => g.dispose());
    }
    if (geos.length) {
      const m = new THREE.Mesh(mergeGeometries(geos), cm('land', landMat));
      m.receiveShadow = opt.shadows;
      m.renderOrder = -2;
      group.add(m);
      geos.forEach((g) => g.dispose());
    }
  }

  /* 도로: 테두리 → 길 → 보행로 순 */
  const roadLines: { w: number; line: [number, number][] }[] = [];
  {
    const cases: THREE.BufferGeometry[] = [], tops: THREE.BufferGeometry[] = [], paths: THREE.BufferGeometry[] = [], pathEdges: THREE.BufferGeometry[] = [];
    for (const [k, f] of D.r) {
      const w = ROAD_W[k];
      if (!w) continue;
      const line = pts(f);
      roadLines.push({ w, line });
      if (PATHS.has(k)) {
        // 산책로: 흙빛 길 + 짙은 가장자리(숲속에서도 잘 보이게)
        pathEdges.push(ribbonGeo(line, w + 1.1, tmpC.set('#b49f78')));
        paths.push(ribbonGeo(line, w + 0.3, tmpC.set('#e6d6b2')));
      }
      else {
        cases.push(ribbonGeo(line, w + 2.2, tmpC.set('#a7abb0'))); // 보도·경계석
        tops.push(ribbonGeo(line, w, tmpC.set(MINOR.has(k) ? '#7d8288' : '#62676e')));
      }
    }
    // 겹마다 높이를 조금씩 달리해 멀리서도 깜빡이지 않게
    const layer = (geos: THREE.BufferGeometry[], units: number, y: number) => {
      if (!geos.length) return;
      const m = new THREE.Mesh(mergeGeometries(geos), roadMat(units));
      m.position.y = y;
      m.geometry.computeVertexNormals();
      m.receiveShadow = opt.shadows;
      m.renderOrder = -1;
      group.add(m);
      geos.forEach((g) => g.dispose());
    };
    layer(cases, -4, 0.05);
    layer(pathEdges, -3, 0.052);
    layer(paths, -5, 0.058);
    layer(tops, -6, 0.07);
  }

  /* 건물 */
  const polys: [number, number][][] = [];
  const heights: number[] = [];
  const nightMats: THREE.MeshStandardMaterial[] = [];
  const nightGlass: THREE.MeshStandardMaterial[] = [];
  const signMats: THREE.MeshStandardMaterial[] = [];
  {
    const ACC: Record<Kind, { P: number[]; C: number[]; U: number[]; N: number[] }> = {
      apt: { P: [], C: [], U: [], N: [] }, shop: { P: [], C: [], U: [], N: [] }, house: { P: [], C: [], U: [], N: [] },
      other: { P: [], C: [], U: [], N: [] }, store: { P: [], C: [], U: [], N: [] },
      school: { P: [], C: [], U: [], N: [] }, schoolC: { P: [], C: [], U: [], N: [] }, schoolE: { P: [], C: [], U: [], N: [] }, gym: { P: [], C: [], U: [], N: [] },
    };
    const wallC = new THREE.Color(), roofC = new THREE.Color();
    const BAY = 3.4, FLOOR = 3.2, STORE = 3.8;
    let bseed = 97;
    const brnd = () => ((bseed = (bseed * 16807) % 2147483647) / 2147483647);
    const landmarkRecs: { p: [number, number][]; h: number; lm: (typeof LANDMARKS)[number] }[] = [];
    const schoolRecs: { p: [number, number][]; h: number; gym: boolean; wall: string; roof: string; acc: string; obb: number[] }[] = [];
    for (const [bi, rec] of D.b.entries()) {
      const [type, hgt, wall, roof, , f] = rec;
      let p = pts(f);
      if (p.length < 3) continue;
      if (area(p) < 0) p = p.reverse(); // 시계 반대로 맞춤 → 바깥 법선
      polys.push(p);
      const h = Math.max(3, hgt);
      heights.push(h);
      if (opt.hq && NB_IDS.has(bi)) continue; // 블렌더 모델이 맡음
      if (type === 'school' || type === 'gym') {
        schoolRecs.push({ p, h, gym: type === 'gym', wall, roof, acc: rec[8] ?? '#e8e0cc', obb: rec[6] });
        continue;
      }
      const cx = p.reduce((s2, q) => s2 + q[0], 0) / p.length, cy = p.reduce((s2, q) => s2 + q[1], 0) / p.length;
      const lm = LANDMARKS.find((l) => Math.hypot(l.at[0] - cx, l.at[1] - cy) < 4);
      if (lm) {
        landmarkRecs.push({ p, h, lm });
        continue;
      }
      const kind = kindOf(type);
      const A = ACC[kind];
      // 상가 1층(가게) — 4층 넘는 근린상가만
      const store = kind === 'shop' && h >= 6;
      wallC.set(wall);
      roofC.set(roof);
      // 벽
      let run = Math.floor(brnd() * 4) * BAY; // 건물마다 무늬 시작 칸을 달리
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.05) continue;
        const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len; // 바깥쪽(CCW 기준 오른쪽)
        const u0 = run / BAY, u1 = (run + len) / BAY;
        run += len;
        const z0 = store ? STORE : -0.5;
        const v0 = store ? 0 : -0.2, v1 = (h - (store ? STORE : 0)) / FLOOR;
        const Aq = [a[0], z0, -a[1]], B = [b[0], z0, -b[1]], Bt = [b[0], h, -b[1]], At = [a[0], h, -a[1]];
        A.P.push(...Aq, ...B, ...Bt, ...Aq, ...Bt, ...At);
        A.U.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
        for (let k = 0; k < 6; k++) (A.C.push(wallC.r, wallC.g, wallC.b), A.N.push(nx, 0, -ny));
        if (store) {
          const S = ACC.store;
          const sA = [a[0], -0.5, -a[1]], sB = [b[0], -0.5, -b[1]], sBt = [b[0], STORE, -b[1]], sAt = [a[0], STORE, -a[1]];
          S.P.push(...sA, ...sB, ...sBt, ...sA, ...sBt, ...sAt);
          // 가게 한 칸 4.2m, 1층 한 줄(v 0~1 에 0.5 여유)
          const w0 = u0 * BAY / 4.2, w1 = u1 * BAY / 4.2;
          S.U.push(w0, 0, w1, 0, w1, 1, w0, 0, w1, 1, w0, 1);
          for (let k = 0; k < 6; k++) (S.C.push(1, 1, 1), S.N.push(nx, 0, -ny));
        }
      }
      // 경사 지붕(모임·박공·사모): 둘러싼 사각형 위에 올림
      const AK = A;
      const roofType = rec[4], obb = rec[6];
      if (roofType !== 'flat' && obb && obb.length === 8) {
        const q = pts(obb);
        const e1 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), e2 = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]);
        // 긴 변 방향으로 정렬: a→b 긴 변, b→c 짧은 변
        const [a0, b0, c0, d0] = e1 >= e2 ? q : [q[1], q[2], q[3], q[0]];
        const L = Math.max(e1, e2), Sh = Math.min(e1, e2);
        const rise = roofType === 'pyr' ? Math.min(Sh * 0.42, 9) : Math.min(Sh * 0.32, 5);
        const mid = (u: [number, number], v: [number, number]) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2] as [number, number];
        const top = h + rise;
        const tri = (A: number[], B: number[], Cc: number[]) => {
          // 바깥(위)을 향하게: 법선 y>0
          const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2];
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          if (ny < 0) {
            [B, Cc] = [Cc, B];
            nx = -nx; ny = -ny; nz = -nz;
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          AK.P.push(...A, ...B, ...Cc);
          AK.U.push(0.005, 0.005, 0.005, 0.005, 0.005, 0.005);
          for (let k = 0; k < 3; k++) (AK.C.push(roofC.r, roofC.g, roofC.b), AK.N.push(nx / l, ny / l, nz / l));
        };
        const V3 = (p2: [number, number], y: number) => [p2[0], y, -p2[1]];
        const A = V3(a0, h), B = V3(b0, h), Cq = V3(c0, h), Dq = V3(d0, h);
        if (roofType === 'pyr' || L - Sh < 1) {
          const cpt = V3(mid(a0, c0), top);
          tri(A, B, cpt); tri(B, Cq, cpt); tri(Cq, Dq, cpt); tri(Dq, A, cpt);
        } else {
          // 용마루: 짧은 변 가운데를 잇는 선(박공) 또는 양 끝을 짧은 변 절반만큼 들인 선(모임)
          const m1 = mid(d0, a0), m2 = mid(b0, c0);
          const ux = (m2[0] - m1[0]) / L, uy = (m2[1] - m1[1]) / L, inset = roofType === 'hip' ? Sh / 2 : 0;
          const R1 = V3([m1[0] + ux * inset, m1[1] + uy * inset], top), R2 = V3([m2[0] - ux * inset, m2[1] - uy * inset], top);
          tri(A, B, R2); tri(A, R2, R1); // 긴 면 1
          tri(Cq, Dq, R1); tri(Cq, R1, R2); // 긴 면 2
          tri(Dq, A, R1); tri(B, Cq, R2); // 끝(모임: 경사, 박공: 세운 삼각 벽)
        }
      }
      // 지붕(평지붕 판 — 경사 지붕이면 그 밑에 가려짐)
      const tris = THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), []);
      for (const t of tris)
        for (const k of t) {
          A.P.push(p[k][0], h, -p[k][1]);
          A.U.push(0.005, 0.005); // 민무늬 귀퉁이
          A.C.push(roofC.r * 0.92, roofC.g * 0.92, roofC.b * 0.92);
          A.N.push(0, 1, 0);
        }
    }
    buildSchools(schoolRecs, ACC);
    for (const kind of Object.keys(ACC) as Kind[]) {
      const A = ACC[kind];
      if (!A.P.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(A.P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(A.N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(A.U, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(A.C, 3));
      const mat = bldMat(kind);
      nightMats.push(mat);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = opt.shadows;
      m.receiveShadow = opt.shadows;
      group.add(m);
    }
    // 이름난 건물: 회색 틀 + 파란 유리 + 간판(로드뷰)
    for (const { p, h, lm } of landmarkRecs) {
      const glass = new THREE.MeshStandardMaterial({ color: '#3f6f9a', roughness: 0.06, metalness: 0.75, envMapIntensity: 1.4, emissive: '#ffd9a0', emissiveIntensity: 0 });
      const frame = new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.5, metalness: 0.3 });
      const white = new THREE.MeshStandardMaterial({ color: '#eceeef', roughness: 0.6 });
      nightGlass.push(glass);
      const L0 = (a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], len = L0(a, b);
        if (len < 0.3) continue;
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
        const mid = (o: number, z: number, w: number, hh: number, d: number, m: THREE.Material) => {
          const bx = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m);
          bx.position.set((a[0] + b[0]) / 2 + nx * o, z, -((a[1] + b[1]) / 2 + ny * o));
          bx.rotation.y = ang;
          bx.castShadow = bx.receiveShadow = opt.shadows;
          group.add(bx);
        };
        mid(-0.3, h / 2, len, h, 0.4, glass);                  // 유리 벽(살짝 들임)
        mid(0.0, h - 1.4, len + 0.3, 2.8, 0.5, frame);         // 꼭대기 회색 띠
        mid(0.0, 1.9, len + 0.3, 3.8, 0.4, white);              // 1층 흰 띠
        for (let z = 3.8 + 3.2; z < h - 2.8; z += 3.2) mid(0.05, z, len + 0.2, 0.45, 0.45, frame); // 층 띠
        for (let t = 0; t <= len; t += 3.2) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(0.35, h - 3.8, 0.5), frame);
          c.position.set(a[0] + (b[0] - a[0]) * (t / len) + nx * 0.05, 3.8 + (h - 3.8) / 2, -(a[1] + (b[1] - a[1]) * (t / len) + ny * 0.05));
          c.rotation.y = ang;
          group.add(c);
        }
      }
      // 5층 초록 띠
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], len = L0(a, b);
        if (len < 0.3) continue;
        const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
        const bx = new THREE.Mesh(new THREE.BoxGeometry(len, 0.35, 0.5), new THREE.MeshStandardMaterial({ color: '#8cc63e', roughness: 0.5 }));
        bx.position.set((a[0] + b[0]) / 2 + nx * 0.12, 3.8 + 3.2 * 3.7, -((a[1] + b[1]) / 2 + ny * 0.12));
        bx.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
        group.add(bx);
      }
      // 지붕
      const tris = THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), []);
      const rg = new THREE.BufferGeometry(), rp: number[] = [];
      for (const t of tris) for (const k of t) rp.push(p[k][0], h, -p[k][1]);
      rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
      rg.computeVertexNormals();
      group.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: '#8f9499', roughness: 0.9, side: THREE.DoubleSide })));
      // 간판: face 점에 가장 가까운 변
      for (const sg of lm.signs) {
        let bi = 0, bd = 1e9;
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length];
          const d = Math.hypot((a[0] + b[0]) / 2 - sg.face[0], (a[1] + b[1]) / 2 - sg.face[1]) - L0(a, b) * 0.2;
          if (d < bd) (bd = d), (bi = i);
        }
        const a = p[bi], b = p[(bi + 1) % p.length], len = L0(a, b);
        const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
        const w = Math.min(sg.w, len * 0.9), z0 = sg.z[0] < 0 ? h + sg.z[0] : sg.z[0], z1 = sg.z[1] <= 0 ? h + sg.z[1] : sg.z[1];
        const tex = textTex(sg.t, sg.bg, sg.fg, sg.font ?? 800, sg.bg ? undefined : '#3a3f46', false, w / (z1 - z0));
        const sm = new THREE.MeshStandardMaterial({ map: tex, transparent: !sg.bg, alphaTest: sg.bg ? 0 : 0.3, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0, roughness: 0.5 });
        signMats.push(sm);
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, z1 - z0), sm);
        pl.position.set((a[0] + b[0]) / 2 + nx * 0.32, (z0 + z1) / 2, -((a[1] + b[1]) / 2 + ny * 0.32));
        pl.rotation.y = Math.atan2(nx, -ny);
        group.add(pl);
      }
    }
  }

  /* 로드뷰로 다시 만든 건물 + 간판 */
  if (opt.hq) {
    addSigns(group, NB.signs, signMats);
    const lit = litWindowsTex(13, 0.5);
    gltfLoader().load(nbUrl, (gl) => {
      gl.scene.traverse((o) => {
        const m0 = o as THREE.Mesh;
        if (!m0.isMesh) return;
        m0.castShadow = m0.receiveShadow = opt.shadows;
        const m = m0.material as THREE.MeshStandardMaterial;
        m.side = THREE.DoubleSide;
        if (m.name === 'NGlass' || m.name === 'NBlueGlass') {
          m.envMapIntensity = 1.35;
          m.emissiveMap = lit;
          m.emissive = new THREE.Color('#ffffff');
          m.emissiveIntensity = 0;
          nightGlass.push(m);
        } else m.envMapIntensity = 0.7;
      });
      group.add(gl.scene);
    });
  }

  /* 빠른 찾기: 20m 칸 */
  const CELL = 20;
  const grid = new Map<string, { polys: number[]; roads: number[] }>();
  const cellOf = (x: number, y: number) => `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`;
  const put = (x0: number, y0: number, x1: number, y1: number, fn: (c: { polys: number[]; roads: number[] }) => void) => {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
        const k = `${i}_${j}`;
        let c = grid.get(k);
        if (!c) grid.set(k, (c = { polys: [], roads: [] }));
        fn(c);
      }
  };
  polys.forEach((p, i) => {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    put(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (c) => c.polys.push(i));
  });
  roadLines.forEach((r, i) => {
    const xs = r.line.map((q) => q[0]), ys = r.line.map((q) => q[1]), pad = r.w / 2 + 2;
    put(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad, (c) => c.roads.push(i));
  });

  const waterPolys = D.a
    .filter(([k]) => k === 'water' || k === 'pond')
    .map(([, f]) => {
      const p = pts(f);
      const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      return { p, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    });
  const deckLines = (D.deck ?? []).map(pts);
  /** 물 위인가(데크 위는 아님) */
  const inWater = (x: number, y: number) => {
    if (!waterPolys.some((w) => x >= w.x0 && x <= w.x1 && y >= w.y0 && y <= w.y1 && inPoly(x, y, w.p))) return false;
    if (deckLines.some((l) => l.some((_, k) => k + 1 < l.length && segDist(x, y, l[k], l[k + 1]) < 1.0))) return false;
    // 물 위를 지나는 산책로(징검다리·데크)는 걸을 수 있음
    const c = grid.get(cellOf(x, y));
    if (c)
      for (const i of c.roads) {
        const r = roadLines[i];
        if (r.w > 4) continue;
        for (let k = 0; k + 1 < r.line.length; k++) if (segDist(x, y, r.line[k], r.line[k + 1]) < r.w / 2 + 0.4) return false;
      }
    return true;
  };
  const inBuilding = (x: number, y: number, pad = 0) => {
    const c = grid.get(cellOf(x, y));
    if (!c) return false;
    for (const i of c.polys) {
      const p = polys[i];
      if (inPoly(x, y, p)) return true;
      if (pad > 0) for (let k = 0; k < p.length; k++) if (segDist(x, y, p[k], p[(k + 1) % p.length]) < pad) return true;
    }
    return false;
  };
  const onRoad = (x: number, y: number, pad = 0) => {
    const c = grid.get(cellOf(x, y));
    if (!c) return false;
    for (const i of c.roads) {
      const r = roadLines[i];
      for (let k = 0; k + 1 < r.line.length; k++) if (segDist(x, y, r.line[k], r.line[k + 1]) < r.w / 2 + pad) return true;
    }
    return false;
  };

  /* 나무: 항공사진에서 나무가 있는 자리(숲·가로수·공원) */
  {
    const T = D.t ?? [];
    const spots: [number, number][] = [];
    for (let i = 0; i + 1 < T.length; i += 2) {
      const x = T[i], y = T[i + 1];
      if (opt.low && (!opt.hq || Math.hypot(x, y) > 300) && (i / 2) % 2) continue; // 휴대폰: 먼 나무는 절반만
      if (opt.avoid?.(x, y)) continue;
      if ((D.gz ?? []).some(([gx, gy]) => Math.hypot(x - gx, y - gy) < 6.5)) continue; // 정자 둘레는 빈터
      spots.push([x, y]);
    }
    plantTrees(group, spots, { seed: 41, detail: 1, shadows: opt.shadows, scale: [0.75, 1.15], pineK: 0.08 });
  }

  /* 운동장 금(흰 선): 둘레·가운데 선·가운데 원 */
  {
    const geos: THREE.BufferGeometry[] = [];
    const white = new THREE.Color('#f4f2ea');
    for (const f of D.lines ?? []) {
      const q = pts(f);
      if (q.length !== 4) continue;
      const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
      const inn = q.map(([x, y]) => [cx + (x - cx) * 0.9, cy + (y - cy) * 0.9] as [number, number]);
      geos.push(ribbonGeo([...inn, inn[0]], 0.35, white));
      // 긴 변의 가운데끼리 → 가운데 선
      const e01 = Math.hypot(inn[1][0] - inn[0][0], inn[1][1] - inn[0][1]), e12 = Math.hypot(inn[2][0] - inn[1][0], inn[2][1] - inn[1][1]);
      const m = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number];
      const half = e01 >= e12 ? [m(inn[0], inn[1]), m(inn[2], inn[3])] : [m(inn[1], inn[2]), m(inn[3], inn[0])];
      geos.push(ribbonGeo(half, 0.35, white));
      const ring: [number, number][] = [];
      for (let k = 0; k <= 32; k++) ring.push([cx + Math.cos((k / 32) * Math.PI * 2) * 8, cy + Math.sin((k / 32) * Math.PI * 2) * 8]);
      geos.push(ribbonGeo(ring, 0.35, white));
      // 학교 운동장 트랙(흰 금 두 줄, 양 끝 반원) — 경기장 둘레보다 조금 바깥
      const [p0, p1, p2] = e01 >= e12 ? [q[0], q[1], q[2]] : [q[1], q[2], q[3]];
      const L = Math.max(e01, e12) / 0.9, Wd = Math.min(e01, e12) / 0.9;
      const ux = (p1[0] - p0[0]) / Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), uy = (p1[1] - p0[1]) / Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const vx = -uy, vy = ux;
      void p2;
      for (const inset of [0.6, 1.9]) {
        const rr = Wd / 2 - inset, half = Math.max(0, L / 2 - inset - rr);
        if (rr < 4) continue;
        const loop: [number, number][] = [];
        for (const sd of [1, -1])
          for (let k = 0; k <= 16; k++) {
            const a = -Math.PI / 2 + (k / 16) * Math.PI;
            const lx = sd * (half + Math.cos(a) * rr), ly = sd * Math.sin(a) * rr;
            loop.push([cx + ux * lx + vx * ly, cy + uy * lx + vy * ly]);
          }
        loop.push(loop[0]);
        geos.push(ribbonGeo(loop, 0.3, white));
      }
      // 골대(흰 기둥 둘 + 가로대): 경기장 짧은 변 가운데
      for (const sd of [1, -1]) {
        const gx = cx + ux * sd * (L * 0.9 / 2), gy = cy + uy * sd * (L * 0.9 / 2), gw = Math.min(5, Wd * 0.18);
        const goal = new THREE.Group();
        goal.position.set(gx, 0, -gy);
        goal.rotation.y = Math.atan2(vx, vy) + Math.PI / 2;
        for (const s2 of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 0.12), cm('goalM', () => new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.5 })));
          post.position.set(s2 * gw / 2, 1.0, 0);
          goal.add(post);
          const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.4), post.material);
          back.position.set(s2 * gw / 2, 0.04, sd * 0.7);
          goal.add(back);
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(gw + 0.12, 0.12, 0.12), cm('goalM', () => new THREE.MeshStandardMaterial({ color: '#f4f4f0' })));
        bar.position.y = 2.0;
        goal.add(bar);
        goal.traverse((o) => ((o as THREE.Mesh).castShadow = opt.shadows));
        group.add(goal);
      }
    }
    if (geos.length) {
      const m = new THREE.Mesh(mergeGeometries(geos), cm('lines', () => new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 })));
      m.geometry.computeVertexNormals();
      m.position.y = 0.045;
      group.add(m);
    }
  }

  /* 학교 이름 간판 */
  if (D.signs?.length) {
    const n0 = group.children.length;
    addSigns(group, D.signs, nightMats as THREE.MeshStandardMaterial[]);
    // 칸을 내릴 때 간판 글자 그림도 지움
    for (let k = n0; k < group.children.length; k++) group.children[k].userData.own = true;
  }

  /* 학교 울타리 */
  if (D.fence?.length) {
    const P: number[] = [], U: number[] = [];
    const FH = 1.8;
    for (const f of D.fence) {
      const q = pts(f);
      let run = 0;
      for (let k = 0; k + 1 < q.length; k++) {
        const a = q[k], b = q[k + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.05) continue;
        const u0 = run / 3, u1 = (run + len) / 3;
        run += len;
        P.push(a[0], 0, -a[1], b[0], 0, -b[1], b[0], FH, -b[1], a[0], 0, -a[1], b[0], FH, -b[1], a[0], FH, -a[1]);
        U.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
      }
    }
    if (P.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, fenceMat());
      m.castShadow = opt.shadows;
      group.add(m);
    }
  }

  /* 용호공원: 데크길·정자 */
  {
    const deckM = toon('#9a6e48');
    for (const f of D.deck ?? []) {
      const line = pts(f);
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i], [bx, by] = line[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 2.2), deckM);
        deck.position.set((ax + bx) / 2, 0.1, -(ay + by) / 2); // 사람이 걸어 다니는 높이(땅과 거의 같게)
        deck.rotation.y = Math.atan2(by - ay, bx - ax);
        deck.castShadow = deck.receiveShadow = opt.shadows;
        group.add(deck);
        // 난간
        for (const sd of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), deckM);
          rail.position.set(0, 0.9, sd * 1.05);
          // 난간 기둥
          for (let t = -len / 2 + 0.6; t < len / 2; t += 2.4) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), deckM);
            post.position.set(t, 0.45, sd * 1.05);
            deck.add(post);
          }
          deck.add(rail);
        }
      }
    }
    for (const [gx, gy] of D.gz ?? []) {
      const g = new THREE.Group();
      g.position.set(gx, 0, -gy);
      const wood = toon('#8a5a3a'), roofM = toon('#5b4a42');
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.3, 0.5, 8), toon('#b89b7a'));
      floor.position.y = 0.25;
      g.add(floor);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.6, 6), wood);
        post.position.set(Math.cos(a) * 2.8, 1.8, Math.sin(a) * 2.8);
        g.add(post);
      }
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.0, 1.9, 8), roofM);
      roof.position.y = 4.0;
      roof.rotation.y = Math.PI / 8;
      g.add(roof);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), wood);
      cap.position.y = 5.0;
      g.add(cap);
      g.traverse((o) => ((o as THREE.Mesh).castShadow = opt.shadows));
      group.add(g);
    }
  }

  return {
    group,
    /** site 좌표(x=동, y=북)가 건물 안인가(pad: 여유 m) */
    inBuilding,
    /** 길 위인가(pad: 길 가장자리 여유 m) */
    onRoad,
    /** 물 위인가(데크는 걸을 수 있음) */
    inWater,
    /** 높이 h(m)의 점이 건물 속인가 — 카메라가 건물에 가리는지 볼 때 */
    solidAt(x: number, y: number, h: number) {
      const c = grid.get(cellOf(x, y));
      if (!c) return false;
      for (const i of c.polys) if (h < heights[i] + 0.5 && inPoly(x, y, polys[i])) return true;
      return false;
    },
    /** 칸을 내릴 때: 모양 자료만 지움(재질·나무 모양은 같이 씀) */
    dispose() {
      parent.remove(group);
      group.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh) im.dispose();
        else if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.geometry.dispose();
          if (o.userData.own) {
            const mt = m.material as THREE.MeshStandardMaterial;
            mt.map?.dispose();
            mt.dispose();
          }
        }
      });
    },
    /** 밤: 창에 불 */
    setDark(dark: number) {
      for (const m of nightMats) m.emissiveIntensity = dark * 0.7;
      for (const m of nightGlass) m.emissiveIntensity = dark * 0.35;
      for (const m of signMats) m.emissiveIntensity = dark * 0.6;
    },
  };
}
