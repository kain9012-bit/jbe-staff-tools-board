/**
 * 3D 광장 — 사실풍 배경 재료 모음
 *  · 절차 텍스처(잔디·돌바닥·판석·잎·물결) — 사진 없이 캔버스로 그림(이음매 없이 반복)
 *  · 하늘(구름·해 무리) + 환경맵(유리·물 반사용)
 *  · 둥근 잎덩이 나무, 풀포기
 *  · 후처리(빛 번짐·색보정·주변부 어둡게)
 * 캐릭터·부스 모양은 그대로 두고 배경만 실제에 가깝게.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** 블렌더 모델(glb) 불러오기 — 용량을 줄인 meshopt 압축 파일도 풂(만든 뒤 gltf-transform meshopt 로 압축) */
export function gltfLoader() {
  const l = new GLTFLoader();
  l.setMeshoptDecoder(MeshoptDecoder);
  return l;
}

/* ───────── 잡음 ───────── */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
/** 주기 p로 반복되는 값 잡음(이음매 없음) */
function makeNoise(seed: number, p: number) {
  const r = rng(seed);
  const g = new Float32Array(p * p).map(() => r());
  const at = (x: number, y: number) => g[(((y % p) + p) % p) * p + (((x % p) + p) % p)];
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
/** 0~1 fbm, (u,v)∈[0,1) 에서 이음매 없음 */
function fbm(seed: number, base: number, oct = 5) {
  const ns = Array.from({ length: oct }, (_, i) => makeNoise(seed + i * 101, base << i));
  return (u: number, v: number) => {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < oct; i++) {
      const f = base << i;
      s += ns[i](u * f, v * f) * a;
      n += a;
      a *= 0.5;
    }
    return s / n;
  };
}
type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const c = new THREE.Color(h);
  return [c.r * 255, c.g * 255, c.b * 255].map((v) => Math.round(v)) as RGB;
};
const mixC = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function texFromCanvas(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function canvas(n: number) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}
/** 높이 배열 → 법선 텍스처(이음매 없음) */
function normalFrom(hgt: Float32Array, n: number, k: number) {
  const c = canvas(n), g = c.getContext('2d')!, im = g.createImageData(n, n);
  const H = (x: number, y: number) => hgt[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      im.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      im.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      im.data[i + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  return texFromCanvas(c, false);
}

/* ───────── 텍스처 ───────── */
const cache: Record<string, any> = {};
const once = <X>(k: string, f: () => X): X => (cache[k] ??= f());

/** 잔디: 색 얼룩 + 잔잎 결 */
export const grassTex = () =>
  once('grass', () => {
    const n = 512, c = canvas(n), g = c.getContext('2d')!, im = g.createImageData(n, n);
    const big = fbm(3, 4, 4), mid = fbm(9, 16, 3), fine = fbm(17, 64, 2);
    const A = hex('#5d8a3a'), B = hex('#7fa64a'), Cc = hex('#9bb25a'), D = hex('#4a7530');
    const hgt = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n;
        const b = big(u, v), m = mid(u, v), f = fine(u, v);
        let col = mixC(A, B, Math.min(1, Math.max(0, (b - 0.35) * 2.2)));
        col = mixC(col, Cc, Math.max(0, m - 0.62) * 2.2);
        col = mixC(col, D, Math.max(0, 0.42 - m) * 1.8);
        const s = 0.78 + f * 0.42;
        const i = (y * n + x) * 4;
        im.data[i] = col[0] * s;
        im.data[i + 1] = col[1] * s;
        im.data[i + 2] = col[2] * s;
        im.data[i + 3] = 255;
        hgt[y * n + x] = f * 0.6 + m * 0.4;
      }
    g.putImageData(im, 0, 0);
    // 잔잎 결
    const r = rng(5);
    for (let i = 0; i < 9000; i++) {
      const x = r() * n, y = r() * n, l = 2 + r() * 5, a = -Math.PI / 2 + (r() - 0.5) * 0.9;
      g.strokeStyle = r() < 0.5 ? `rgba(40,70,20,${0.12 + r() * 0.15})` : `rgba(200,225,130,${0.08 + r() * 0.12})`;
      g.lineWidth = 0.8 + r() * 0.6;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    return { map: texFromCanvas(c), normal: normalFrom(hgt, n, 6) };
  });

/** 넓은 얼룩(0~1 회색) — 반복 무늬가 안 보이게 세계 좌표로 크게 깔기 */
export const macroTex = () =>
  once('macro', () => {
    const n = 256, c = canvas(n), g = c.getContext('2d')!, im = g.createImageData(n, n);
    const f = fbm(77, 3, 5), f2 = fbm(91, 6, 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        im.data[i] = f(x / n, y / n) * 255;
        im.data[i + 1] = f2(x / n, y / n) * 255;
        im.data[i + 2] = 128;
        im.data[i + 3] = 255;
      }
    g.putImageData(im, 0, 0);
    return texFromCanvas(c, false);
  });

/** 네모 판석(청사 앞 광장) */
export const paverTex = () =>
  once('paver', () => {
    const n = 512, c = canvas(n), g = c.getContext('2d')!;
    const r = rng(21), noise = fbm(33, 32, 3);
    const hgt = new Float32Array(n * n).fill(1);
    g.fillStyle = '#9c968b';
    g.fillRect(0, 0, n, n);
    const cells = 4, cs = n / cells, gap = 3;
    // 엇갈려 깐 판석
    for (let j = 0; j < cells * 2; j++)
      for (let i = -1; i < cells; i++) {
        const off = j % 2 ? cs / 2 : 0;
        const x = i * cs + off, y = (j * cs) / 2, w = cs, h = cs / 2;
        const tone = 196 + (r() - 0.5) * 26, warm = (r() - 0.5) * 8;
        g.fillStyle = `rgb(${tone + warm + 6},${tone + 2},${tone - 8 - warm})`;
        for (const dx of [0, n]) g.fillRect(x + gap / 2 + (x < 0 ? dx : 0), y + gap / 2, w - gap, h - gap);
      }
    // 결·얼룩
    const im = g.getImageData(0, 0, n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4, k = noise(x / n, y / n);
        const s = 0.88 + k * 0.22 + (r() - 0.5) * 0.06;
        im.data[i] *= s;
        im.data[i + 1] *= s;
        im.data[i + 2] *= s;
        const lum = im.data[i] + im.data[i + 1] + im.data[i + 2];
        hgt[y * n + x] = lum < 480 ? 0 : 0.6 + k * 0.4;
      }
    g.putImageData(im, 0, 0);
    return { map: texFromCanvas(c), normal: normalFrom(hgt, n, 3) };
  });

/** 막돌 판석(둥근 마당) — 보로노이 */
export const flagTex = () =>
  once('flag', () => {
    const n = 512, c = canvas(n), g = c.getContext('2d')!, im = g.createImageData(n, n);
    const r = rng(44), noise = fbm(55, 16, 4);
    const K = 26, P: [number, number, number][] = [];
    for (let i = 0; i < K; i++) P.push([r(), r(), r()]);
    const hgt = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n;
        let d1 = 9, d2 = 9, id = 0;
        for (let k = 0; k < K; k++) {
          for (let ox = -1; ox <= 1; ox++)
            for (let oy = -1; oy <= 1; oy++) {
              const dx = P[k][0] + ox - u, dy = P[k][1] + oy - v, d = dx * dx + dy * dy;
              if (d < d1) (d2 = d1), (d1 = d), (id = k);
              else if (d < d2) d2 = d;
            }
        }
        const edge = Math.sqrt(d2) - Math.sqrt(d1);
        const nz = noise(u, v);
        const tone = 0.82 + P[id][2] * 0.16 + (nz - 0.5) * 0.14;
        const grout = edge < 0.008 ? 0.55 : edge < 0.014 ? 0.8 : 1;
        const base = mixC(hex('#cdbfa6'), hex('#e3d8c4'), P[id][2]);
        const i = (y * n + x) * 4;
        im.data[i] = base[0] * tone * grout;
        im.data[i + 1] = base[1] * tone * grout;
        im.data[i + 2] = base[2] * tone * grout;
        im.data[i + 3] = 255;
        hgt[y * n + x] = grout < 1 ? 0.2 * grout : 0.75 + nz * 0.25;
      }
    g.putImageData(im, 0, 0);
    return { map: texFromCanvas(c), normal: normalFrom(hgt, n, 2.5) };
  });

/** 잎덩이(나무 겉) */
export const leafTex = () =>
  once('leaf', () => {
    const n = 512, c = canvas(n), g = c.getContext('2d')!;
    const r = rng(8);
    g.fillStyle = '#2f4f22';
    g.fillRect(0, 0, n, n);
    const hc = canvas(n), hg = hc.getContext('2d')!;
    hg.fillStyle = '#000';
    hg.fillRect(0, 0, n, n);
    const cols = ['#3d6a2a', '#4a7a30', '#5b8c38', '#6e9d42', '#83ae4f', '#355f26'];
    for (let i = 0; i < 5200; i++) {
      const x = r() * n, y = r() * n, s = 5 + r() * 7, a = r() * Math.PI * 2, lt = r();
      for (const ox of [-n, 0, n])
        for (const oy of [-n, 0, n]) {
          if (x + ox < -20 || x + ox > n + 20 || y + oy < -20 || y + oy > n + 20) continue;
          g.save();
          g.translate(x + ox, y + oy);
          g.rotate(a);
          g.fillStyle = cols[Math.floor(lt * cols.length)];
          g.beginPath();
          g.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(255,255,220,.10)';
          g.beginPath();
          g.ellipse(-s * 0.2, -s * 0.12, s * 0.6, s * 0.18, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
          hg.save();
          hg.translate(x + ox, y + oy);
          hg.rotate(a);
          const gr = hg.createRadialGradient(0, 0, 0, 0, 0, s);
          const hv = Math.round(120 + i / 5200 * 135);
          gr.addColorStop(0, `rgb(${hv},${hv},${hv})`);
          gr.addColorStop(1, `rgb(${hv * 0.6},${hv * 0.6},${hv * 0.6})`);
          hg.fillStyle = gr;
          hg.beginPath();
          hg.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
          hg.fill();
          hg.restore();
        }
    }
    const hd = hg.getImageData(0, 0, n, n).data, hgt = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) hgt[i] = hd[i * 4] / 255;
    return { map: texFromCanvas(c), normal: normalFrom(hgt, n, 5) };
  });

/** 물결 법선 */
export const waveNormal = () =>
  once('wave', () => {
    const n = 256, f = fbm(123, 8, 4), hgt = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) hgt[y * n + x] = f(x / n, y / n);
    return normalFrom(hgt, n, 14);
  });

/** 아스팔트·흙 결(회색) */
export const grainTex = () =>
  once('grain', () => {
    const n = 256, c = canvas(n), g = c.getContext('2d')!, im = g.createImageData(n, n);
    const f = fbm(61, 8, 4), r = rng(62);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = (0.78 + f(x / n, y / n) * 0.3 + (r() - 0.5) * 0.12) * 255;
        const i = (y * n + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.min(255, v);
        im.data[i + 3] = 255;
      }
    g.putImageData(im, 0, 0);
    return texFromCanvas(c, false);
  });

/* ───────── 세계 좌표 결(바닥용) ───────── */
/**
 * 꼭짓점 색/단색 바닥에 세계 좌표로 결을 입힘 — 반복 무늬를 큰 얼룩으로 흐트러뜨림.
 * detail: 회색 결 텍스처(곱함), scale: 결 한 장 크기(m)
 */
export function worldGrain(mat: THREE.Material, o: { detail?: THREE.Texture; scale?: number; amount?: number; macro?: number; tint?: boolean }) {
  const detail = o.detail ?? grainTex(), macro = macroTex();
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uGrain = { value: detail };
    sh.uniforms.uMacro = { value: macro };
    sh.vertexShader = 'varying vec3 vWPg;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPg = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader =
      'uniform sampler2D uGrain; uniform sampler2D uMacro; varying vec3 vWPg;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float gr = texture2D(uGrain, vWPg.xz / ${(o.scale ?? 6).toFixed(2)}).r;
          vec2 mc = texture2D(uMacro, vWPg.xz / 260.0).rg;
          diffuseColor.rgb *= mix(1.0, gr * 1.15, ${(o.amount ?? 0.6).toFixed(2)});
          diffuseColor.rgb *= 1.0 + (mc.x - 0.5) * ${(o.macro ?? 0.35).toFixed(2)};
          ${o.tint ? 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 1.02, 0.86), smoothstep(0.45, 0.75, mc.y));' : ''}
        }`,
      );
  };
  mat.needsUpdate = true;
  return mat;
}

/** 잔디 바닥 재질(반복 텍스처 + 큰 얼룩) */
/**
 * 잔디 바닥 재질. green: 잔디를 깔 둥근 구역(세계 좌표 x, z, 반지름 m) — 그 밖은 도시 바닥(포장·흙 빛)
 */
export function grassMaterial(repeatM = 7, green?: { x: number; z: number; r: number }) {
  const t = grassTex();
  const map = t.map.clone(), nm = t.normal.clone();
  map.needsUpdate = nm.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95, metalness: 0, envMapIntensity: 0.6 });
  // 세계 좌표 UV(어느 판이든 같은 크기)
  const macro = macroTex(), grain = grainTex();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMacro = { value: macro };
    sh.uniforms.uGrain2 = { value: grain };
    sh.vertexShader = 'varying vec3 vWPg;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPg = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D uMacro; uniform sampler2D uGrain2; varying vec3 vWPg;\n' + sh.fragmentShader
      .replace(
        '#include <map_fragment>',
        `{
          vec2 wuv = vWPg.xz / ${repeatM.toFixed(1)};
          // 회전한 두 번째 표본과 섞어 반복 무늬 감춤
          vec2 ruv = mat2(0.8, -0.6, 0.6, 0.8) * wuv * 0.37 + 0.31;
          vec2 mc = texture2D(uMacro, vWPg.xz / 220.0).rg;
          vec4 a = texture2D(map, wuv), b = texture2D(map, ruv);
          vec4 tc = mix(a, b, smoothstep(0.3, 0.7, mc.y));
          tc.rgb *= 0.86 + mc.x * 0.3;
          tc.rgb = mix(tc.rgb, tc.rgb * vec3(1.12, 1.05, 0.72), smoothstep(0.55, 0.85, mc.x) * 0.55); // 마른 잔디 얼룩
          ${green ? `{
            // 잔디 구역 밖: 도시 바닥(포장·흙 빛 + 결)
            float gk = smoothstep(${green.r.toFixed(1)}, ${(green.r + 18).toFixed(1)}, distance(vWPg.xz, vec2(${green.x.toFixed(1)}, ${green.z.toFixed(1)})));
            float gr = texture2D(uGrain2, vWPg.xz / 5.0).r;
            vec3 urban = vec3(0.33, 0.32, 0.285) * (0.82 + mc.x * 0.32) * (0.75 + gr * 0.35);
            tc.rgb = mix(tc.rgb, urban, gk);
          }` : ''}
          diffuseColor *= tc;
        }`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>')
      .replace('texture2D( normalMap, vNormalMapUv )', 'texture2D( normalMap, vWPg.xz / ' + repeatM.toFixed(1) + ' )');
  };
  return m;
}

/* ───────── 하늘 ───────── */
export function makeSky(radius: number) {
  const U = {
    top: { value: new THREE.Color('#5f97d8') },
    hor: { value: new THREE.Color('#dcebf7') },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunCol: { value: new THREE.Color('#fff1d6') },
    cloudLit: { value: new THREE.Color('#ffffff') },
    cloudDark: { value: new THREE.Color('#aab8c8') },
    cloudK: { value: 1 },
    night: { value: 0 },
    time: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top, hor, sunDir, sunCol, cloudLit, cloudDark; uniform float cloudK, night, time;
      varying vec3 vP;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += vn(p) * a; p = p * 2.03 + 17.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vP);
        float h = max(d.y, 0.0);
        vec3 c = mix(hor, top, pow(h, 0.48));
        // 지평선 띠(대기 원근)
        c = mix(c, hor * 1.04, exp(-h * 22.0) * 0.6);
        if (d.y < 0.0) c = hor * mix(1.0, 0.86, clamp(-d.y * 6.0, 0.0, 1.0));
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        float day = 1.0 - night;
        // 해 무리
        c += sunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.35) * day;
        // 구름(평면 투영)
        if (d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.12) * 0.55 + vec2(time * 0.006, time * 0.002);
          float n = fbm(uv * 1.3);
          float n2 = fbm(uv * 1.3 + vec2(0.06, 0.05));
          float cov = smoothstep(0.5, 0.78, n) * smoothstep(0.0, 0.16, d.y);
          float shade = clamp((n - n2) * 6.0 + 0.55, 0.0, 1.0);
          vec3 cc = mix(cloudDark, cloudLit, shade);
          cc += sunCol * pow(sd, 8.0) * 0.5 * day;
          c = mix(c, cc, cov * cloudK * 0.85);
        }
        // 해
        c += sunCol * smoothstep(0.9993, 0.99965, sd) * 3.0 * day * step(0.0, d.y + 0.01);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, U, mat };
}

/** 하늘만 담은 장면에서 환경맵(반사·은은한 빛) 굽기 */
export function makeEnv(renderer: THREE.WebGLRenderer, skyMat: THREE.ShaderMaterial) {
  const pm = new THREE.PMREMGenerator(renderer);
  const sc = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat);
  sc.add(sky);
  // 아래 반구: 땅빛
  const groundM = new THREE.MeshBasicMaterial({ color: '#5d6b4c', side: THREE.BackSide });
  const gnd = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 16, 0, Math.PI * 2, Math.PI / 2 + 0.02, Math.PI / 2), groundM);
  sc.add(gnd);
  let rt: THREE.WebGLRenderTarget | null = null;
  return {
    update(groundCol: THREE.Color) {
      groundM.color.copy(groundCol);
      const next = pm.fromScene(sc, 0, 0.1, 100);
      rt?.dispose();
      rt = next;
      return next.texture;
    },
    dispose() {
      rt?.dispose();
      pm.dispose();
    },
  };
}

/* ───────── 나무 ───────── */
/** 바람(초) — 엔진이 매 장면 넣어 줌 */
export const TREE_T = { value: 0 };

/** 잎 다발 카드(알파): 활엽수 */
const leafCard = () =>
  once('leafCard', () => {
    const n = 256, c = canvas(n), g = c.getContext('2d')!;
    const r = rng(12);
    // 잔가지
    g.strokeStyle = 'rgba(70,52,35,.9)';
    g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2;
      g.beginPath();
      g.moveTo(128, 128);
      g.lineTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80);
      g.stroke();
    }
    const cols = ['#2f5a22', '#3b6b2a', '#4a7d31', '#5b8f3a', '#6c9e44', '#7fae4f', '#355f25'];
    for (let i = 0; i < 95; i++) {
      const rad = Math.pow(r(), 0.7) * 108, a = r() * Math.PI * 2;
      const x = 128 + Math.cos(a) * rad, y = 128 + Math.sin(a) * rad;
      const L = 11 + r() * 11, rot = a + (r() - 0.5) * 1.6;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      const sh = 0.75 + (1 - rad / 108) * 0.1 + r() * 0.25;
      const base = new THREE.Color(cols[Math.floor(r() * cols.length)]).multiplyScalar(sh);
      g.fillStyle = '#' + base.getHexString();
      g.beginPath();
      g.moveTo(-L, 0);
      g.quadraticCurveTo(0, -L * 0.48, L, 0);
      g.quadraticCurveTo(0, L * 0.48, -L, 0);
      g.fill();
      g.strokeStyle = 'rgba(255,255,220,.18)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-L * 0.9, 0);
      g.lineTo(L * 0.9, 0);
      g.stroke();
      g.restore();
    }
    const t = texFromCanvas(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
/** 솔잎 다발 카드: 소나무 */
const needleCard = () =>
  once('needleCard', () => {
    const n = 256, c = canvas(n), g = c.getContext('2d')!;
    const r = rng(19);
    for (let k = 0; k < 9; k++) {
      const cx = 40 + r() * 176, cy = 60 + r() * 136;
      g.strokeStyle = 'rgba(60,45,30,.9)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(128, 200);
      g.lineTo(cx, cy);
      g.stroke();
      for (let i = 0; i < 70; i++) {
        const a = r() * Math.PI * 2, L = 12 + r() * 22;
        const sh = 0.7 + r() * 0.4;
        g.strokeStyle = `rgb(${Math.round(38 * sh)},${Math.round(78 * sh)},${Math.round(44 * sh)})`;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L * 0.6);
        g.stroke();
      }
    }
    const t = texFromCanvas(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });

function foliageMat(map: THREE.Texture, key: string) {
  return once('fol_' + key, () => {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78, metalness: 0, envMapIntensity: 0.8 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = TREE_T;
      // 바람: 잎 카드 끝(높이·나무 자리마다 다른 위상)으로 살랑
      sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec2 ip = instanceMatrix[3].xz;
           float ph = uT * 1.3 + ip.x * 0.17 + ip.y * 0.11;
           float h = max(position.y - 1.5, 0.0) * 0.06;
           transformed.x += (sin(ph) * 0.6 + sin(ph * 2.7 + position.z) * 0.25) * h;
           transformed.z += (cos(ph * 0.8) * 0.4 + sin(ph * 3.1 + position.x) * 0.2) * h;
         #endif`,
      );
      // 잎 사이로 새는 빛(그늘도 너무 까맣지 않게) + 역광 비침
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.10;`,
      );
    };
    return m;
  });
}

/** 가지 하나(밑동 a → 끝 b, 굵기 r0→r1) */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1, true);
  g.translate(0, d.length() / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  g.deleteAttribute('uv');
  return g;
}

type TreeGeo = { wood: THREE.BufferGeometry; leaf: THREE.BufferGeometry; pine: boolean };

/** 잎 카드 한 장(중심 c, 크기 s, 회전 q) — 법선은 수관 중심에서 밖으로(둥글게 비침) */
function pushCard(P: number[], N: number[], U: number[], C: number[], I: number[], c: THREE.Vector3, s: number, q: THREE.Quaternion, crown: THREE.Vector3, rad: THREE.Vector3, flatN = false) {
  const base = P.length / 3;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const nOut = c.clone().sub(crown).divide(rad);
  const k = Math.min(1, nOut.length());
  nOut.normalize();
  if (flatN) nOut.lerp(new THREE.Vector3(0, 1, 0), 0.6).normalize();
  else nOut.y += 0.25;
  nOut.normalize();
  // 안쪽·아래쪽일수록 어둡게(자체 그늘)
  const hy = (c.y - (crown.y - rad.y)) / (2 * rad.y);
  const ao = Math.max(0.35, Math.min(1, 0.45 + 0.4 * hy + 0.3 * k));
  for (const [u, v] of corners) {
    const p = new THREE.Vector3(u * s * 0.5, v * s * 0.5, 0).applyQuaternion(q).add(c);
    P.push(p.x, p.y, p.z);
    N.push(nOut.x, nOut.y, nOut.z);
    U.push((u + 1) / 2, (v + 1) / 2);
    C.push(ao, ao, ao);
  }
  I.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function leafGeo(P: number[], N: number[], U: number[], C: number[], I: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I);
  return g;
}

/** 활엽수(느티나무·벚나무 꼴): 줄기 + 가지 4~6개 + 가지 끝 잎 다발 */
function broadleaf(seed: number, cards: number, tall: boolean): TreeGeo {
  const r = rng(seed);
  const H = tall ? 6.4 : 5.2; // 수관 중심 높이
  const crown = new THREE.Vector3(0, H, 0), rad = new THREE.Vector3(tall ? 2.4 : 2.9, tall ? 2.6 : 2.1, tall ? 2.4 : 2.9);
  const woods: THREE.BufferGeometry[] = [];
  const top = new THREE.Vector3((r() - 0.5) * 0.4, H - 1.4, (r() - 0.5) * 0.4);
  woods.push(limb(new THREE.Vector3(0, 0, 0), top, 0.24, 0.16, 8));
  const tips: THREE.Vector3[] = [];
  const nb = 5 + Math.floor(r() * 2);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + r() * 0.6, up = 0.6 + r() * 0.5;
    const from = top.clone().add(new THREE.Vector3(0, -r() * 0.8, 0));
    const tip = new THREE.Vector3(Math.cos(a) * rad.x * (0.55 + r() * 0.3), H + (up - 0.8) * rad.y * 0.9, Math.sin(a) * rad.z * (0.55 + r() * 0.3));
    woods.push(limb(from, tip, 0.11, 0.035, 5));
    // 잔가지
    const mid = from.clone().lerp(tip, 0.55);
    const t2 = tip.clone().add(new THREE.Vector3((r() - 0.5) * 1.6, 0.6 + r() * 0.6, (r() - 0.5) * 1.6));
    woods.push(limb(mid, t2, 0.05, 0.02, 4));
    tips.push(tip, t2);
  }
  tips.push(new THREE.Vector3(0, H + rad.y * 0.6, 0));
  const P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < cards; i++) {
    let c: THREE.Vector3;
    if (i % 3 === 0) {
      // 수관 껍질 가까이 고르게
      const th = r() * Math.PI * 2, ph = Math.acos(1 - 2 * Math.pow(r(), 0.8) * 0.95), k = 0.7 + r() * 0.3;
      c = new THREE.Vector3(Math.sin(ph) * Math.cos(th) * rad.x * k, Math.cos(ph) * rad.y * k, Math.sin(ph) * Math.sin(th) * rad.z * k).add(crown);
    } else {
      const t = tips[Math.floor(r() * tips.length)];
      c = t.clone().add(new THREE.Vector3((r() - 0.5) * 1.8, (r() - 0.4) * 1.3, (r() - 0.5) * 1.8));
    }
    q.setFromEuler(e.set((r() - 0.5) * 2.4, r() * Math.PI * 2, (r() - 0.5) * 2.4));
    pushCard(P, N, U, C, I, c, 1.3 + r() * 0.8, q, crown, rad);
  }
  return { wood: mergeGeometries(woods)!, leaf: leafGeo(P, N, U, C, I), pine: false };
}

/** 소나무(정원수): 굽은 붉은 줄기 + 층층이 납작한 솔잎 덩이 */
function pine(seed: number, cards: number): TreeGeo {
  const r = rng(seed);
  const woods: THREE.BufferGeometry[] = [];
  const pts: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  const lean = new THREE.Vector3((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize();
  for (let i = 1; i <= 5; i++) {
    const prev = pts[i - 1];
    pts.push(prev.clone().add(lean.clone().multiplyScalar(1.25)).add(new THREE.Vector3((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7)));
  }
  for (let i = 0; i < pts.length - 1; i++) woods.push(limb(pts[i], pts[i + 1], 0.22 - i * 0.03, 0.19 - i * 0.03, 7));
  const pads: { c: THREE.Vector3; rx: number }[] = [];
  for (let i = 2; i < pts.length; i++) {
    const nb = i === pts.length - 1 ? 1 : 2;
    for (let k = 0; k < nb; k++) {
      const a = r() * Math.PI * 2, L = i === pts.length - 1 ? 0.3 : 1.4 + r() * 1.0;
      const tip = pts[i].clone().add(new THREE.Vector3(Math.cos(a) * L, 0.3 + r() * 0.4, Math.sin(a) * L));
      woods.push(limb(pts[i], tip, 0.08, 0.04, 5));
      pads.push({ c: tip, rx: 1.0 + r() * 0.5 });
    }
  }
  const crown = pts[3].clone(), rad = new THREE.Vector3(2.4, 2.6, 2.4);
  const P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < cards; i++) {
    const pd = pads[i % pads.length];
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * pd.rx;
    const c = pd.c.clone().add(new THREE.Vector3(Math.cos(a) * d, (r() - 0.3) * 0.45, Math.sin(a) * d));
    q.setFromEuler(e.set(-Math.PI / 2 + (r() - 0.5) * 0.9, r() * Math.PI * 2, (r() - 0.5) * 0.6, 'YXZ'));
    pushCard(P, N, U, C, I, c, 0.9 + r() * 0.5, q, crown, rad, true);
  }
  return { wood: mergeGeometries(woods)!, leaf: leafGeo(P, N, U, C, I), pine: true };
}

function barkMaterial(pineBark = false) {
  return once(pineBark ? 'barkP' : 'bark', () =>
    worldGrain(new THREE.MeshStandardMaterial({ color: pineBark ? '#7a4f36' : '#5d4a3a', roughness: 0.95 }), { scale: 0.7, amount: 0.75, macro: 0 }),
  );
}

/**
 * 나무 심기 — spots: [x(동), y(북)] (three 좌표 x, -y)
 * detail 2: 가까이 보는 나무(잎 카드 많음), 1: 먼 동네 나무
 * pineK: 소나무 비율
 */
const TREE_KINDS = new Map<string, TreeGeo[]>();
export function plantTrees(parent: THREE.Object3D, spots: number[][], o: { seed: number; detail: number; shadows: boolean; scale?: [number, number]; pineK?: number }) {
  const r = rng(o.seed);
  const cards = o.detail >= 2 ? 250 : 115;
  // 나무 모양은 같은 씨앗이면 한 번만 만듦(학교 동네 칸을 불러올 때마다 다시 만들지 않게)
  const kk = o.seed + '_' + cards;
  let kinds = TREE_KINDS.get(kk);
  if (!kinds) TREE_KINDS.set(kk, (kinds = [broadleaf(o.seed + 1, cards, false), broadleaf(o.seed + 7, cards, true), broadleaf(o.seed + 13, cards, false), pine(o.seed + 21, Math.round(cards * 0.8))]));
  const pineK = o.pineK ?? 0.12;
  const buckets: number[][] = kinds.map(() => []);
  spots.forEach((_, i) => buckets[r() < pineK ? 3 : Math.floor(r() * 3)].push(i));
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  const TINTS = ['#ffffff', '#eef6e0', '#f6f3dc', '#e2edd2', '#fff2d8', '#dbe8cf'];
  const [s0, s1] = o.scale ?? [0.8, 1.3];
  kinds.forEach((kd, k) => {
    const idx = buckets[k];
    if (!idx.length) return;
    const wood = new THREE.InstancedMesh(kd.wood, barkMaterial(kd.pine), idx.length);
    const leaf = new THREE.InstancedMesh(kd.leaf, foliageMat(kd.pine ? needleCard() : leafCard(), kd.pine ? 'pine' : 'broad'), idx.length);
    idx.forEach((i, n) => {
      const [x, y] = spots[i];
      const sc = (s0 + r() * (s1 - s0)) * (kd.pine ? 0.85 : 1);
      q.setFromAxisAngle(up, r() * Math.PI * 2);
      mtx.compose(p.set(x, 0, -y), q, s.set(sc, sc * (0.92 + r() * 0.16), sc));
      wood.setMatrixAt(n, mtx);
      leaf.setMatrixAt(n, mtx);
      leaf.setColorAt(n, tint.set(kd.pine ? '#ffffff' : TINTS[Math.floor(r() * TINTS.length)]));
    });
    wood.castShadow = leaf.castShadow = o.shadows;
    wood.receiveShadow = leaf.receiveShadow = o.shadows;
    parent.add(wood, leaf);
  });
}

/* ───────── 풀포기 ───────── */
export function grassBlades(spots: Float32Array, o: { wind: { value: number } }) {
  // 풀 한 포기: 엇갈린 판 2장, 알파 텍스처
  const c = canvas(128), g = c.getContext('2d')!;
  const r = rng(71);
  for (let i = 0; i < 26; i++) {
    const x = 10 + r() * 108, h = 60 + r() * 64, bend = (r() - 0.5) * 30, w = 3 + r() * 3;
    const gr = g.createLinearGradient(0, 128, 0, 128 - h);
    gr.addColorStop(0, '#2f5220');
    gr.addColorStop(1, r() < 0.5 ? '#8fb35a' : '#a8c46a');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - w, 128);
    g.quadraticCurveTo(x + bend * 0.3, 128 - h * 0.5, x + bend, 128 - h);
    g.quadraticCurveTo(x + bend * 0.3 + w * 0.3, 128 - h * 0.5, x + w, 128);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const q1 = new THREE.PlaneGeometry(0.5, 0.32);
  q1.translate(0, 0.16, 0);
  const q2 = q1.clone().rotateY(Math.PI / 2);
  const geo = mergeGeometries([q1, q2])!;
  // 위쪽만 흔들리게: 높이를 색으로
  const n = spots.length / 3;
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.5 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = o.wind;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         vec2 ip = instanceMatrix[3].xz;
         float sway = sin(uWind * 1.7 + ip.x * 0.35 + ip.y * 0.21) * 0.06 + sin(uWind * 3.1 + ip.x) * 0.02;
         transformed.x += sway * position.y * 3.0;
         transformed.z += sway * position.y * 1.5;
       #endif`,
    );
    // 풀은 위를 향한 법선으로 비춤(판 앞뒤 밝기 차 없게)
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(1.0,0.0,0.0);\n#endif');
  };
  const im = new THREE.InstancedMesh(geo, mat, n);
  const mtx = new THREE.Matrix4(), qq = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), ax = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const k = 0.7 + r() * 0.7;
    qq.setFromAxisAngle(ax, r() * Math.PI);
    mtx.compose(p.set(spots[i * 3], spots[i * 3 + 1], spots[i * 3 + 2]), qq, s.set(k, k * (0.8 + r() * 0.5), k));
    im.setMatrixAt(i, mtx);
    im.setColorAt(i, tint.setRGB(0.82 + r() * 0.22, 0.88 + r() * 0.16, 0.78 + r() * 0.16));
  }
  im.receiveShadow = true;
  im.castShadow = false;
  im.frustumCulled = false;
  im.raycast = () => {};
  return im;
}

/* ───────── 후처리 ───────── */
/**
 * 장면 → (MSAA) 화면 크기 버퍼(재질마다 톤매핑을 마친 화면색) → 빛 번짐 → 색보정·주변부 → 화면
 * 버퍼를 'XR 버퍼'처럼 표시해 재질별 톤매핑(글자판의 toneMapped:false)을 그대로 살림.
 */
export function makePost(renderer: THREE.WebGLRenderer) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  (rt as any).isXRRenderTarget = true;
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.55, 0.9);
  const U = {
    tD: { value: rt.texture },
    res: { value: new THREE.Vector2(1, 1) },
    vig: { value: 0.32 },
    sat: { value: 1.06 },
    con: { value: 0.18 },
    warm: { value: new THREE.Vector3(0.012, 0.004, -0.012) },
    cool: { value: new THREE.Vector3(-0.008, 0.0, 0.014) },
    time: { value: 0 },
  };
  const quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: U,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tD; uniform vec2 res; uniform float vig, sat, con, time; uniform vec3 warm, cool;
        varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 c = texture2D(tD, vUv).rgb;
          c = clamp(c, 0.0, 1.0);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(c, c * c * (3.0 - 2.0 * c), con);        // 대비(S곡선)
          c = mix(vec3(l), c, sat);                         // 채도
          c += warm * smoothstep(0.35, 1.0, l) + cool * (1.0 - smoothstep(0.0, 0.5, l)); // 밝은 곳 따뜻, 어두운 곳 서늘
          vec2 q = vUv - 0.5; q.x *= res.x / res.y;
          c *= 1.0 - vig * smoothstep(0.25, 1.05, length(q));
          c += (h(vUv * res + time) - 0.5) / 255.0;          // 띠 무늬 방지
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  return {
    U,
    bloom,
    setSize(w: number, h: number) {
      rt.setSize(w, h);
      bloom.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
      U.res.value.set(w, h);
    },
    render(scene: THREE.Scene, camera: THREE.Camera, t: number) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      if (bloom.strength > 0.01) bloom.render(renderer, null as any, rt, 0, false);
      renderer.setRenderTarget(null);
      U.time.value = t % 100;
      quad.render(renderer);
    },
    dispose() {
      rt.dispose();
      bloom.dispose();
      quad.dispose();
    },
  };
}

/* ───────── 글자 간판 ───────── */
export /** 글자 간판 텍스처: bg 없으면 투명 바탕 글자(외곽선 선택), vert 면 세로쓰기 */
function textTex(t: string, bg: string, fg: string, weight = 800, stroke?: string, vert = false, aspect = 6, hl?: string) {
  const H0 = 160, W0 = Math.max(64, Math.min(2048, Math.round(H0 * aspect)));
  const c = document.createElement('canvas');
  c.width = vert ? H0 : W0;
  c.height = vert ? Math.max(64, Math.min(2048, Math.round(H0 / Math.max(aspect, 0.05)))) : H0;
  const g2 = c.getContext('2d')!;
  if (bg) {
    g2.fillStyle = bg;
    g2.fillRect(0, 0, c.width, c.height);
  }
  g2.fillStyle = fg;
  g2.textAlign = 'center';
  g2.textBaseline = 'middle';
  const FAM = "'Plaza SUIT', 'SUIT Variable', 'Noto Sans CJK KR', sans-serif";
  if (vert) {
    const chars = [...t];
    const fs = Math.min(c.width * 0.72, (c.height * 0.9) / chars.length);
    g2.font = `${weight} ${fs}px ${FAM}`;
    chars.forEach((ch, i) => g2.fillText(ch, c.width / 2, c.height * 0.05 + fs * (i + 0.55)));
  } else {
    let fs = c.height * 0.62;
    g2.font = `${weight} ${fs}px ${FAM}`;
    while (g2.measureText(t).width > c.width * 0.92 && fs > 10) g2.font = `${weight} ${(fs -= 2)}px ${FAM}`;
    if (hl) {
      // 앞 숫자 강조(예: '4년 연속')
      const sp = t.indexOf(' ', t.indexOf(' ') + 1);
      const a2 = t.slice(0, sp), b2 = t.slice(sp);
      const wa = g2.measureText(a2).width, wb = g2.measureText(b2).width, x0 = (c.width - wa - wb) / 2;
      g2.textAlign = 'left';
      g2.fillStyle = hl;
      g2.fillText(a2, x0, c.height / 2 + 4);
      g2.fillStyle = fg;
      g2.fillText(b2, x0 + wa, c.height / 2 + 4);
    } else {
      if (stroke) {
        g2.lineWidth = fs * 0.12;
        g2.strokeStyle = stroke;
        g2.strokeText(t, c.width / 2, c.height / 2 + 4);
      }
      g2.fillText(t, c.width / 2, c.height / 2 + 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** 간판 판 붙이기: 바깥 법선 n(동·북) 쪽을 보게, bg 없으면 투명 바탕 글자 */
export type SignSpec = { p0: number[]; p1: number[]; z0: number; z1: number; n: number[]; t: string; bg: string; fg: string; stroke?: string; hl?: string; vert?: boolean; font?: number };
export function addSigns(parent: THREE.Object3D, signs: SignSpec[], mats: THREE.MeshStandardMaterial[]) {
  for (const sg of signs) {
    const w = Math.hypot(sg.p1[0] - sg.p0[0], sg.p1[1] - sg.p0[1]), h = sg.z1 - sg.z0;
    const tex = textTex(sg.t, sg.bg, sg.fg, sg.font ?? 800, sg.stroke, sg.vert, w / h, sg.hl);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: !sg.bg, alphaTest: sg.bg ? 0 : 0.3, roughness: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0, side: THREE.DoubleSide }));
    mats.push(m.material as THREE.MeshStandardMaterial);
    m.position.set((sg.p0[0] + sg.p1[0]) / 2, (sg.z0 + sg.z1) / 2, -(sg.p0[1] + sg.p1[1]) / 2);
    m.rotation.y = Math.atan2(sg.n[0], -sg.n[1]);
    parent.add(m);
    if (sg.bg) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.12), new THREE.MeshStandardMaterial({ color: '#30343a', roughness: 0.6 }));
      fr.position.copy(m.position).add(new THREE.Vector3(-sg.n[0] * 0.07, 0, sg.n[1] * 0.07));
      fr.rotation.y = m.rotation.y;
      parent.add(fr);
    }
  }
}
/** 밤 창불 텍스처(창 칸 UV용, 8×8칸 중 일부 켜짐) */
export function litWindowsTex(seed = 9, k = 0.55) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const cx = c.getContext('2d')!;
  cx.fillStyle = '#000';
  cx.fillRect(0, 0, 256, 256);
  let s2 = seed;
  const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++)
      if (r2() < k) {
        cx.fillStyle = r2() < 0.7 ? '#ffd9a0' : '#fff2d8';
        cx.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
      }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 8, 1 / 8);
  return t;
}
