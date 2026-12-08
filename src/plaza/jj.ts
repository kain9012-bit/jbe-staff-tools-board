/**
 * 3D 광장 — 전주교육지원청(전주 덕진구 태진로 100) 동네
 * 실제 자리: 도교육청 본관 중심에서 동쪽 3,092m · 북쪽 2,871m(약 4.2km)
 *  · 지원청 건물: 블렌더 모델(jj.glb — 만드는 스크립트 tools/plaza_jj/build_jj.py), 언론 사진 어림
 *  · 둘레 건물·도로·땅 쓰임: © OpenStreetMap 기여자(ODbL) — jj.json
 * 좌표: 원점 = 지원청 부지 중심, x=동, y=북(m). 장면에서는 JJ_OFF 만큼 옮겨 놓음.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import jjUrl from './jj.glb?url';
import data from './jj.json';
import { flatGeo, ribbonGeo, windowTex } from './surround';
import { plantTrees, worldGrain, grassTex, textTex } from './look';

/** 도교육청 원점 기준 지원청 부지 중심(m) */
export const JJ_OFF: [number, number] = [3092.5, 2871.1];
/** 걸어 다닐 수 있는 반지름(m) */
const JJ_R = 240;

type P2 = [number, number];
type Sign = { p0: number[]; p1: number[]; z0: number; z1: number; n: number[]; t: string; bg: string; fg: string; stroke?: string; hl?: string; vert?: boolean; font?: number };
const D = data as unknown as {
  b: [number, number[][], string][];
  r: [number, number[][], string][];
  a: [string, number[][]][];
  own: number[][][];
  signs: Sign[];
  gate: { x: number; y: number; ang: number; w: number; t: string };
  carport: { x: number; y: number; ang: number; l: number; w: number }[];
};
/** 블렌더 모델 건물 외곽(지원청·영재교육원·전일초·학생교육문화관·상가) — 부딪힘용 */
const OWN = D.own as P2[][];
const AREA: Record<string, string> = { site: '#a49e92', school: '#a99c7c', pitch: '#a8905f', residential: '#9a9e8a', commercial: '#a3a097' };

function inPoly(x: number, y: number, poly: number[][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segDist(x: number, y: number, a: number[], b: number[]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

export function makeJJ(scene: THREE.Scene, opt: { shadows: boolean; onLoad?: () => void }) {
  const g = new THREE.Group();
  g.name = 'jj';
  g.position.set(JJ_OFF[0], 0, -JJ_OFF[1]);
  scene.add(g);
  const tmpC = new THREE.Color();
  let groundMesh: THREE.Mesh | null = null;

  // 바닥(동네 전체 — 보도·마당 빛깔) + 땅 쓰임
  {
    const gm = worldGrain(new THREE.MeshStandardMaterial({ color: '#8e8c84', roughness: 0.95 }), { scale: 5, amount: 0.5, macro: 0.3 });
    const gd = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), gm);
    groundMesh = gd;
    gd.rotation.x = -Math.PI / 2;
    gd.position.y = -0.02;
    gd.receiveShadow = opt.shadows;
    g.add(gd);
    const geos = D.a.filter(([k]) => AREA[k]).sort((a, b) => (a[0] === 'site' ? 1 : 0) - (b[0] === 'site' ? 1 : 0)).map(([k, p], i) => {
      const geo = flatGeo(p as P2[], tmpC.set(AREA[k]));
      geo.translate(0, 0.005 + i * 0.002, 0);
      return geo;
    });
    if (geos.length) {
      const m = new THREE.Mesh(mergeGeometries(geos), worldGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { detail: grassTex().map, scale: 6, amount: 0.35, macro: 0.3 }));
      m.receiveShadow = opt.shadows;
      g.add(m);
    }
  }
  // 도로: 보도 테두리 → 차도
  const roads = D.r.map(([w, p]) => ({ w, line: p as P2[] }));
  {
    const cases = roads.filter((r) => r.w > 4).map((r) => ribbonGeo(r.line, r.w + 3, tmpC.set('#a7abb0')));
    const tops = roads.map((r) => ribbonGeo(r.line, r.w, tmpC.set(r.w > 4 ? '#5f646b' : '#8a8f95')));
    [[cases, 0.04, -4], [tops, 0.06, -6]].forEach(([geos, y, u]) => {
      const arr = geos as THREE.BufferGeometry[];
      if (!arr.length) return;
      const m = new THREE.Mesh(mergeGeometries(arr), worldGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: u as number }), { scale: 4, amount: 0.55, macro: 0.25 }));
      m.position.y = y as number;
      m.geometry.computeVertexNormals();
      m.receiveShadow = opt.shadows;
      g.add(m);
    });
  }
  // 둘레 건물: 높이만큼 세운 상자 + 창 무늬
  const blds = D.b.map(([h, p]) => ({ h, p: p as P2[] }));
  const nightMats: THREE.MeshStandardMaterial[] = [];
  const signMats: THREE.MeshStandardMaterial[] = [];
  {
    const P: number[] = [], U: number[] = [], C: number[] = [];
    const wallC = new THREE.Color(), roofC = new THREE.Color();
    const WALLS = ['#e8e4da', '#d9d2c3', '#c9cfd6', '#e2d6c4', '#d6d9dc', '#c7b8a2'];
    blds.forEach(({ h, p }, n) => {
      wallC.set(WALLS[n % WALLS.length]);
      roofC.set('#9aa0a6');
      let run = 0;
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.05) continue;
        const u0 = run / 3.4, u1 = (run + L) / 3.4, v1 = h / 3.2;
        run += L;
        P.push(a[0], 0, -a[1], b[0], 0, -b[1], b[0], h, -b[1], a[0], 0, -a[1], b[0], h, -b[1], a[0], h, -a[1]);
        U.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1);
        for (let k = 0; k < 6; k++) C.push(wallC.r, wallC.g, wallC.b);
      }
      const tris = THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), []);
      for (const t of tris)
        for (const k of t) {
          P.push(p[k][0], h, -p[k][1]);
          U.push(0.005, 0.005);
          C.push(roofC.r, roofC.g, roofC.b);
        }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.computeVertexNormals();
    const map = windowTex(false), emi = windowTex(true), rm = windowTex(false, true);
    [map, emi, rm].forEach((t) => t.repeat.set(0.25, 0.25));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, envMapIntensity: 1.1, emissiveMap: emi, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, side: THREE.DoubleSide });
    nightMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = opt.shadows;
    g.add(m);
  }
  // 빠른 찾기: 건물·도로
  const allPolys = [...blds.map((b) => b.p), ...OWN];
  const inBuilding = (x: number, y: number, pad = 0) =>
    allPolys.some((p) => inPoly(x, y, p) || (pad > 0 && p.some((q, k) => segDist(x, y, q, p[(k + 1) % p.length]) < pad)));
  const onRoad = (x: number, y: number, pad = 0) => roads.some((r) => r.line.some((q, k) => k + 1 < r.line.length && segDist(x, y, q, r.line[k + 1]) < r.w / 2 + pad));
  // 나무: 부지 둘레·학교·주거지 빈터
  {
    let s = 71;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const spots: number[][] = [];
    for (let i = 0; i < 6000 && spots.length < 260; i++) {
      const a = rnd() * Math.PI * 2, d = 20 + Math.pow(rnd(), 0.7) * 220;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (inBuilding(x, y, 3) || onRoad(x, y, 2.5)) continue;
      // 지원청 앞마당(주차장)은 비움
      if (x > -60 && x < 50 && y > -16 && y < 30) continue;
      if (spots.some((q) => Math.hypot(q[0] - x, q[1] - y) < 6)) continue;
      spots.push([x, y]);
    }
    plantTrees(g, spots, { seed: 83, detail: 1, shadows: opt.shadows, scale: [0.7, 1.1], pineK: 0.1 });
  }
  // 간판(카카오 로드뷰 2026.02에서 읽은 상호·문구)
  for (const sg of D.signs) {
    const w = Math.hypot(sg.p1[0] - sg.p0[0], sg.p1[1] - sg.p0[1]), h = sg.z1 - sg.z0;
    const tex = textTex(sg.t, sg.bg, sg.fg, sg.font ?? 800, sg.stroke, sg.vert, w / h, sg.hl);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: !sg.bg, alphaTest: sg.bg ? 0 : 0.3, roughness: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0, side: THREE.DoubleSide }));
    signMats.push(m.material as THREE.MeshStandardMaterial);
    m.position.set((sg.p0[0] + sg.p1[0]) / 2, (sg.z0 + sg.z1) / 2, -(sg.p0[1] + sg.p1[1]) / 2);
    m.rotation.y = Math.atan2(sg.n[0], -sg.n[1]);
    g.add(m);
    if (sg.bg) {
      // 간판 틀(두께)
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.12), new THREE.MeshStandardMaterial({ color: '#30343a', roughness: 0.6 }));
      fr.position.copy(m.position).add(new THREE.Vector3(-sg.n[0] * 0.07, 0, sg.n[1] * 0.07));
      fr.rotation.y = m.rotation.y;
      g.add(fr);
    }
  }
  // 지원청 진입로 문주(기둥 둘 + 이름판)
  {
    const gt = D.gate, ca = Math.cos(gt.ang), sa = Math.sin(gt.ang);
    const post = new THREE.MeshStandardMaterial({ color: '#4a4f57', roughness: 0.5, metalness: 0.4 });
    for (const sd of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.6, 0.5), post);
      p.position.set(gt.x - sa * sd * gt.w / 2, 2.8, -(gt.y + ca * sd * gt.w / 2));
      p.castShadow = opt.shadows;
      g.add(p);
    }
    const tex = textTex(gt.t, '#3a3f47', '#ffffff', 900, undefined, false, gt.w / 1.2);
    const board = new THREE.Mesh(new THREE.BoxGeometry(gt.w + 0.6, 1.2, 0.35), [post, post, post, post, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })]);
    board.position.set(gt.x, 5.0, -gt.y);
    board.rotation.y = Math.PI / 2 + gt.ang;
    board.castShadow = opt.shadows;
    g.add(board);
  }
  // 파란 지붕 주차 차양
  for (const c of D.carport) {
    const roofM = new THREE.MeshStandardMaterial({ color: '#2f6fc0', roughness: 0.4, metalness: 0.3 });
    const r = new THREE.Mesh(new THREE.BoxGeometry(c.l, 0.15, c.w), roofM);
    r.position.set(c.x, 3.0, -c.y);
    r.rotation.y = c.ang;
    r.castShadow = r.receiveShadow = opt.shadows;
    g.add(r);
    for (let k = 0; k <= 4; k++) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8), new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.6, roughness: 0.4 }));
      const t = -c.l / 2 + (c.l * k) / 4;
      p.position.set(c.x + Math.cos(c.ang) * t, 1.5, -(c.y + Math.sin(c.ang) * t));
      g.add(p);
    }
  }
  // 지원청 건물(블렌더)
  const glassMats: THREE.MeshStandardMaterial[] = [];
  new GLTFLoader().load(jjUrl, (gl) => {
    gl.scene.traverse((o) => {
      const m0 = o as THREE.Mesh;
      if (!m0.isMesh) return;
      m0.castShadow = m0.receiveShadow = opt.shadows;
      const m = m0.material as THREE.MeshStandardMaterial;
      if (m.name === 'JGlass') {
        m.envMapIntensity = 1.3;
        // 밤: 창마다 무작위로 불 켜짐(UV = 창 칸 번호)
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const cx = c.getContext('2d')!;
        cx.fillStyle = '#000';
        cx.fillRect(0, 0, 256, 256);
        let s2 = 9;
        const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 8; i++)
          for (let j = 0; j < 8; j++)
            if (r2() < 0.55) {
              cx.fillStyle = r2() < 0.7 ? '#ffd9a0' : '#fff2d8';
              cx.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
            }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1 / 8, 1 / 8);
        m.emissiveMap = t;
        m.emissive = new THREE.Color('#ffffff');
        m.emissiveIntensity = 0;
        glassMats.push(m);
      } else if (m.name === 'PSign' || m.name === 'JSign' || m.name === 'VSign') {
        m0.visible = false; // 글자 간판은 아래 간판 목록이 맡음
      } else if (m.name === 'GSign' || m.name === 'SSign' || m.name === 'CSign') {
        const txt = { GSign: '전주교육청영재교육원', SSign: '전주전일초등학교', CSign: '전주학생교육문화관' }[m.name]!;
        const t = textTex(txt, '', m.name === 'SSign' ? '#2f5f9e' : '#1f4f9c', 900, '#ffffff');
        t.flipY = false;
        m.map = t;
        m.transparent = true;
        m.alphaTest = 0.3;
        m.color.set('#ffffff');
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
      } else if (m.name === 'XSign_unused') {
        const c = document.createElement('canvas');
        c.width = 1024;
        c.height = 160;
        const cx = c.getContext('2d')!;
        cx.fillStyle = '#1f7a4a';
        cx.fillRect(0, 0, 1024, 160);
        cx.fillStyle = '#ffffff';
        cx.textAlign = 'center';
        cx.textBaseline = 'middle';
        cx.font = "800 96px 'Plaza SUIT', 'SUIT Variable', 'Noto Sans CJK KR', sans-serif";
        cx.fillText('전주교육지원청', 512, 84);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = false; // glTF UV는 위아래가 캔버스와 반대
        m.map = t;
        m.color.set('#ffffff');
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
      } else {
        m.envMapIntensity = 0.7;
        m.side = THREE.DoubleSide;
      }
    });
    g.add(gl.scene);
    opt.onLoad?.();
  });

  /** 지원청 정문 앞 주차장(태진로 쪽, 도교육청 원점 기준 site 좌표) */
  const spawn: P2 = [JJ_OFF[0] - 52.0, JJ_OFF[1] + 20.0];
  return {
    group: g,
    spawn,
    /** 현관을 바라보는 방향(남쪽) */
    spawnYaw: Math.PI / 2,
    /** 바닥 클릭용 판 */
    ground: () => groundMesh,
    /** site 좌표(도교육청 원점)가 지원청 동네 안인가 */
    near: (x: number, y: number) => Math.hypot(x - JJ_OFF[0], y - JJ_OFF[1]) < JJ_R,
    inBuilding: (x: number, y: number, pad = 0) => inBuilding(x - JJ_OFF[0], y - JJ_OFF[1], pad),
    setDark(dark: number) {
      for (const m of nightMats) m.emissiveIntensity = dark * 0.7;
      for (const m of glassMats) m.emissiveIntensity = dark * 0.9;
      for (const m of signMats) m.emissiveIntensity = dark * 0.55;
    },
  };
}
export type JJArea = ReturnType<typeof makeJJ>;
