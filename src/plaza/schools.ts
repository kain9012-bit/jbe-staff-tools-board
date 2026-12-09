/**
 * 3D 광장 — 전주 시내 학교 154곳(초·중·고·특수)과 둘레 동네, 그리고 전주 시내 전체(드론으로 볼 때)
 *  · 학교 건물: VWorld 건물정보의 외곽선·층수·용도(교사동·강당), 운동장: OSM 또는 부지 안 빈터
 *  · 학교 둘레 300m: VWorld 건물 + © OpenStreetMap 기여자(ODbL) 도로·땅 쓰임 — public/plaza_sch(400m 칸)
 *  · 그 밖의 전주 시내: 같은 자료로 public/plaza_city(800m 칸)
 *  · 만드는 스크립트: tools/plaza_sch/gen_sch.py, gen_city.py
 * 좌표: 도교육청 본관 중심 원점, x=동, y=북(m)
 */
import * as THREE from 'three';
import idx from './schools.json';
import cityIdx from './city.json';
import { makeTileSet } from './tiles';

/** sp: 걷기 도착(정문 안쪽, 본관 정면을 봄) [x, y, yaw] · dr: 드론 도착 [x, y, 높이, yaw, pitch] · gate: 정문 */
export type SchoolInfo = { i: number; n: string; s: string; k: string; x: number; y: number; sp: [number, number, number]; dr?: number[]; gate?: number[] };
const IDX = idx as unknown as { R: number; tile: number; tiles: string[]; s: SchoolInfo[] };
const CITY = cityIdx as unknown as { tile: number; tiles: string[] };

export function makeSchools(scene: THREE.Scene, opt: { shadows: boolean; low: boolean }) {
  const sch = makeTileSet(scene, { dir: 'plaza_sch', tile: IDX.tile, keys: IDX.tiles, shadows: opt.shadows, low: opt.low });
  const city = makeTileSet(scene, { dir: 'plaza_city', tile: CITY.tile, keys: CITY.tiles, shadows: opt.shadows, low: opt.low });
  const R2 = IDX.R * IDX.R;
  const nearSchool = (x: number, y: number) => IDX.s.some((s) => (s.x - x) ** 2 + (s.y - y) ** 2 < R2);
  return {
    list: IDX.s,
    /** r: 불러올 거리(걷기 520m, 드론은 높이에 따라 넓힘) */
    update(x: number, y: number, r = 520) {
      sch.update(x, y, r);
      city.update(x, y, Math.max(r, 700));
    },
    /** 받은 칸 만들기(장면 틀마다) */
    pump() {
      sch.pump(1);
      city.pump(1);
    },
    ready: (x: number, y: number) => sch.ready(x, y) && city.ready(x, y, 160),
    /** 걸어 다닐 수 있는 곳인가(학교 둘레 또는 전주 시내 칸) */
    near: (x: number, y: number) => nearSchool(x, y) || city.has(x, y),
    /** 건물·물 속인가(그 칸을 아직 불러오지 않았으면 막음) */
    inBuilding: (x: number, y: number, pad = 0) => (nearSchool(x, y) && sch.inBuilding(x, y, pad)) || city.inBuilding(x, y, pad),
    solidAt: (x: number, y: number, h: number) => sch.solidAt(x, y, h) || city.solidAt(x, y, h),
    setDark(d: number) {
      sch.setDark(d);
      city.setDark(d);
    },
  };
}
export type SchoolsArea = ReturnType<typeof makeSchools>;
