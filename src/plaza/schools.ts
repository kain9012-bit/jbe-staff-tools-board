/**
 * 3D 광장 — 전주 시내 학교 154곳(초·중·고·특수)과 둘레 동네
 *  · 학교 건물: VWorld 건물정보의 외곽선·층수·용도(교사동·강당), 운동장: OSM 또는 부지 안 빈터
 *  · 둘레 300m 동네: VWorld 건물 + © OpenStreetMap 기여자(ODbL) 도로·땅 쓰임
 *  · 자료가 커서 400m 칸으로 나눠 두고(public/plaza_sch), 가까이 가면 그 칸만 불러옴
 *  · 만드는 스크립트: tools/plaza_sch/gen_sch.py
 * 좌표: 도교육청 본관 중심 원점, x=동, y=북(m)
 */
import * as THREE from 'three';
import idx from './schools.json';
import { buildArea, type AreaData } from './surround';

export type SchoolInfo = { i: number; n: string; s: string; k: string; x: number; y: number; sp: [number, number, number] };
const IDX = idx as unknown as { R: number; tile: number; tiles: string[]; s: SchoolInfo[] };
const HAS = new Set(IDX.tiles);
/** 칸을 불러올 거리 / 내릴 거리(m) */
const LOAD_R = 520, DROP_R = 900;

export function makeSchools(scene: THREE.Scene, opt: { shadows: boolean; low: boolean }) {
  const T = IDX.tile;
  type Area = ReturnType<typeof buildArea>;
  const loaded = new Map<string, Area | 'loading'>();
  let dark = 0;
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const tileDist = (key: string, x: number, y: number) => {
    const [i, j] = key.split('_').map(Number);
    const dx = Math.max(i * T - x, 0, x - (i + 1) * T), dy = Math.max(j * T - y, 0, y - (j + 1) * T);
    return Math.hypot(dx, dy);
  };
  /** (x, y) 둘레 칸 불러오기·먼 칸 내리기 */
  function update(x: number, y: number) {
    const i0 = Math.floor((x - LOAD_R) / T), i1 = Math.floor((x + LOAD_R) / T);
    const j0 = Math.floor((y - LOAD_R) / T), j1 = Math.floor((y + LOAD_R) / T);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const key = `${i}_${j}`;
        if (!HAS.has(key) || loaded.has(key) || tileDist(key, x, y) > LOAD_R) continue;
        loaded.set(key, 'loading');
        fetch(`${base}plaza_sch/${key}.json`)
          .then((r) => r.json() as Promise<AreaData>)
          .then((d) => {
            if (loaded.get(key) !== 'loading') return; // 그 사이 내려감
            const a = buildArea(scene, Object.assign({ b: [], r: [], a: [] }, d), { shadows: opt.shadows, low: opt.low });
            a.setDark(dark);
            loaded.set(key, a);
          })
          .catch(() => loaded.delete(key));
      }
    for (const [key, a] of loaded)
      if (tileDist(key, x, y) > DROP_R) {
        if (a !== 'loading') a.dispose();
        loaded.delete(key);
      }
  }
  const areaAt = (x: number, y: number) => {
    const a = loaded.get(`${Math.floor(x / T)}_${Math.floor(y / T)}`);
    return a && a !== 'loading' ? a : null;
  };
  /** 건물은 칸 경계를 넘을 수 있어 둘레 칸도 봄 */
  const seen = new Set<Area>();
  const anyArea = (x: number, y: number, fn: (a: Area) => boolean) => {
    seen.clear();
    for (const dx of [0, -30, 30])
      for (const dy of [0, -30, 30]) {
        const a = areaAt(x + dx, y + dy);
        if (!a || seen.has(a)) continue;
        seen.add(a);
        if (fn(a)) return true;
      }
    return false;
  };
  const keyAt = (x: number, y: number) => `${Math.floor(x / T)}_${Math.floor(y / T)}`;
  const R2 = IDX.R * IDX.R;
  /** (x, y) 둘레 r m 안의 칸을 다 불러왔나 */
  const ready = (x: number, y: number, r = 220) => {
    for (const key of HAS) if (tileDist(key, x, y) <= r && typeof loaded.get(key) !== 'object') return false;
    return true;
  };
  return {
    list: IDX.s,
    update,
    ready,
    /** 학교 둘레(걸어 다닐 수 있는 곳)인가 */
    near: (x: number, y: number) => IDX.s.some((s) => (s.x - x) ** 2 + (s.y - y) ** 2 < R2),
    /** 건물·물 속인가(그 칸을 아직 불러오지 않았으면 막음) */
    inBuilding: (x: number, y: number, pad = 0) =>
      (HAS.has(keyAt(x, y)) && !areaAt(x, y)) || anyArea(x, y, (a) => a.inBuilding(x, y, pad) || a.inWater(x, y)),
    solidAt: (x: number, y: number, h: number) => anyArea(x, y, (a) => a.solidAt(x, y, h)),
    setDark(d: number) {
      dark = d;
      for (const a of loaded.values()) if (a !== 'loading') a.setDark(d);
    },
  };
}
export type SchoolsArea = ReturnType<typeof makeSchools>;
