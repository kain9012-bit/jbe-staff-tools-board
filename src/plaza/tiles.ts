/**
 * 3D 광장 — 칸(타일)으로 나눈 동네 자료를 가까운 것만 불러오고 먼 것은 내림
 *  · 학교 둘레(plaza_sch, 400m 칸) · 전주 시내 전체(plaza_city, 800m 칸)가 함께 씀
 *  · 받은 칸은 한 장면 틀에 한 칸씩만 만듦(한꺼번에 만들면 화면이 멈칫함)
 */
import * as THREE from 'three';
import { buildArea, type AreaData } from './surround';

type Area = ReturnType<typeof buildArea>;

export function makeTileSet(scene: THREE.Scene, o: { dir: string; tile: number; keys: string[]; shadows: boolean; low: boolean; trees?: boolean }) {
  const T = o.tile;
  const HAS = new Set(o.keys);
  const loaded = new Map<string, Area | 'loading' | 'fetched'>();
  const queue: [string, AreaData][] = [];
  let dark = 0;
  let want = { x: 0, y: 0, r: 0 };
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const tileDist = (key: string, x: number, y: number) => {
    const [i, j] = key.split('_').map(Number);
    const dx = Math.max(i * T - x, 0, x - (i + 1) * T), dy = Math.max(j * T - y, 0, y - (j + 1) * T);
    return Math.hypot(dx, dy);
  };
  /** (x, y) 둘레 r m 안의 칸을 불러오고, r의 1.6배(최소 r+380m) 밖은 내림 */
  function update(x: number, y: number, r: number) {
    want = { x, y, r };
    const i0 = Math.floor((x - r) / T), i1 = Math.floor((x + r) / T);
    const j0 = Math.floor((y - r) / T), j1 = Math.floor((y + r) / T);
    const todo: [number, string][] = [];
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const key = `${i}_${j}`;
        if (!HAS.has(key) || loaded.has(key)) continue;
        const d = tileDist(key, x, y);
        if (d <= r) todo.push([d, key]);
      }
    // 가까운 칸부터
    todo.sort((a, b) => a[0] - b[0]);
    for (const [, key] of todo) {
      loaded.set(key, 'loading');
      fetch(`${base}${o.dir}/${key}.json`)
        .then((res) => res.json() as Promise<AreaData>)
        .then((d) => {
          if (loaded.get(key) !== 'loading') return; // 그 사이 내려감
          loaded.set(key, 'fetched');
          queue.push([key, d]);
        })
        .catch(() => loaded.delete(key));
    }
    const drop = Math.max(r * 1.6, r + 380);
    for (const [key, a] of loaded)
      if (tileDist(key, x, y) > drop) {
        if (typeof a === 'object') a.dispose();
        loaded.delete(key);
      }
  }
  /** 받은 칸 하나를 만듦(장면 틀마다 부름). 가까운 것부터 */
  function pump(n = 1) {
    for (let k = 0; k < n && queue.length; k++) {
      let bi = 0, bd = Infinity;
      queue.forEach(([key], i) => {
        const d = tileDist(key, want.x, want.y);
        if (d < bd) (bd = d), (bi = i);
      });
      const [key, d] = queue.splice(bi, 1)[0];
      if (loaded.get(key) !== 'fetched') continue;
      if (o.trees === false) d.t = [];
      const a = buildArea(scene, Object.assign({ b: [], r: [], a: [] }, d), { shadows: o.shadows, low: o.low });
      a.setDark(dark);
      loaded.set(key, a);
    }
  }
  const keyAt = (x: number, y: number) => `${Math.floor(x / T)}_${Math.floor(y / T)}`;
  const areaAt = (x: number, y: number) => {
    const a = loaded.get(keyAt(x, y));
    return typeof a === 'object' ? a : null;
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
  return {
    update,
    pump,
    /** (x, y) 칸이 이 자료에 있나 */
    has: (x: number, y: number) => HAS.has(keyAt(x, y)),
    /** (x, y) 둘레 r m 안의 칸을 다 만들었나 */
    ready(x: number, y: number, r = 220) {
      for (const key of HAS) if (tileDist(key, x, y) <= r && typeof loaded.get(key) !== 'object') return false;
      return true;
    },
    /** 건물·물 속인가(그 칸을 아직 만들지 않았으면 막음) */
    inBuilding: (x: number, y: number, pad = 0) => (HAS.has(keyAt(x, y)) && !areaAt(x, y)) || anyArea(x, y, (a) => a.inBuilding(x, y, pad) || a.inWater(x, y)),
    solidAt: (x: number, y: number, h: number) => anyArea(x, y, (a) => a.solidAt(x, y, h)),
    setDark(d: number) {
      dark = d;
      for (const a of loaded.values()) if (typeof a === 'object') a.setDark(d);
    },
  };
}
export type TileSet = ReturnType<typeof makeTileSet>;
