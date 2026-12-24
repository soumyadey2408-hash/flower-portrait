import * as THREE from 'three';
import { createRng, sampleHeartInterior } from '../heart';
import type { FlowerPalette } from '../textures';
import {
  createCrystalCoreGeometry,
  createCrystalCoreMaterial,
  createCrystalDaisyGeometry,
  createCrystalLilyGeometry,
  createCrystalOrchidGeometry,
  createCrystalPetalMaterial,
  createCrystalRoseGeometry,
  createCrystalSakuraGeometry,
  createCrystalTulipGeometry,
  type CrystalShaderUniforms,
} from './crystalFlowers';

export interface PetalPortraitSystem {
  group: THREE.Group;
  update: (
    time: number,
    beatPulse: number,
    morph: number,
    pointerNdc: THREE.Vector2,
    isMobile: boolean
  ) => void;
  setPointerRipple: (worldX: number, worldY: number, strength: number) => void;
  dispose: () => void;
}

const PORTRAIT_CENTER_Y = 17.4;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Generates an organic feathered alpha silhouette mask specifically framed on
 * `her-portrait.jpg` (1070×803):
 * Preserves her exact joyful face, forehead bindi, curly pigtails, bright smile,
 * gold bangles, and shimmering pink frock while cleanly dissolving the pillows,
 * green window bars, bed frame, and timestamp away!
 */
function buildFeatheredCropCanvas(img: HTMLImageElement): HTMLCanvasElement {
  // Exact 1:1 aspect crop focused heroically on her face & pink sequin dress
  // Source: 1070x803 -> crop x:[23%..71%], y:[8.5%..77%]
  const sx = img.width * 0.23;
  const sy = img.height * 0.085;
  const sw = img.width * 0.48;
  const sh = img.height * 0.685;

  const outW = 768;
  const outH = Math.round(outW * (sh / sw)); // ~830px crisp portrait resolution!

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvas;
}

export async function createPetalPortrait(
  imageUrl: string,
  palette: FlowerPalette,
  particleBudget = 8600
): Promise<PetalPortraitSystem> {
  const group = new THREE.Group();
  const img = await loadImage(imageUrl);
  const rng = createRng(15102010);
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. REAL HIGH-RESOLUTION PHOTOGRAPH PLANE (100% original facial identity!)
  const cropCanvas = buildFeatheredCropCanvas(img);
  const photoTex = new THREE.CanvasTexture(cropCanvas);
  photoTex.colorSpace = THREE.SRGBColorSpace;
  photoTex.anisotropy = 8;
  photoTex.needsUpdate = true;
  disposables.push(photoTex);

  const aspect = cropCanvas.height / cropCanvas.width;
  const photoW = 10.6;
  const photoH = photoW * aspect;

  const photoGeo = new THREE.PlaneGeometry(photoW, photoH, 24, 24);
  const photoMat = new THREE.ShaderMaterial({
    uniforms: {
      uPhoto: { value: photoTex },
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uBeat: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec3 p = position;
        // Subtle living silk float (extremely gentle so facial geometry stays 100% crisp & undistorted!)
        float edgeMask = length(uv - vec2(0.5, 0.52));
        p.z += sin(uTime * 1.05 + uv.x * 2.2 + uv.y * 1.8) * 0.14 * edgeMask * uReveal;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uPhoto;
      uniform float uTime;
      uniform float uReveal;
      uniform float uBeat;
      uniform vec2 uPointer;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec2 uv = vUv;
        // Notice in Three.js PlaneGeometry: v=1 is TOP, v=0 is BOTTOM
        vec2 topUv = vec2(uv.x, 1.0 - uv.y);

        // Organic bust/portrait silhouette mask removing green window grill, pillows & timestamp!
        // Head + hair oval tightened cleanly to avoid green window bars / pillow slivers
        float hx = (topUv.x - 0.495) / 0.31;
        float hy = (topUv.y - 0.355) / 0.25;
        float headDist = length(vec2(hx, hy));
        float headAlpha = 1.0 - smoothstep(0.68, 1.0, headDist);

        // Soft upper hair blend (no detached mouse-ear circles!)
        float lp = length(vec2((topUv.x - 0.31) / 0.14, (topUv.y - 0.27) / 0.12));
        float rp = length(vec2((topUv.x - 0.67) / 0.14, (topUv.y - 0.29) / 0.12));
        float pigtails = max(1.0 - smoothstep(0.55, 0.96, lp), 1.0 - smoothstep(0.55, 0.96, rp));

        // Shoulders, arms & shimmering pink sequin frock gracefully tapered downward
        float shoulderW = topUv.y < 0.52 ? 0.28 : 0.28 + (topUv.y - 0.52) * 0.56;
        float bx = (topUv.x - 0.50) / min(0.46, shoulderW);
        float by = (topUv.y - 0.70) / 0.33;
        float bodyDist = length(vec2(bx, by * 0.85));
        float bodyAlpha = topUv.y > 0.43
          ? (1.0 - smoothstep(0.64, 1.04, bodyDist)) * smoothstep(0.43, 0.56, topUv.y)
          : 0.0;

        float bottomFade = 1.0 - smoothstep(0.84, 0.99, topUv.y);
        float topFade = smoothstep(0.03, 0.14, topUv.y);

        float silhouette = clamp(max(max(headAlpha, pigtails * 0.92), bodyAlpha), 0.0, 1.0) * bottomFade * topFade;

        // Cleanly soften busy background pillow corners right beside neck/ears
        if (topUv.y > 0.38 && topUv.y < 0.55 && (topUv.x < 0.21 || topUv.x > 0.78)) {
          silhouette *= 0.14;
        }

        // Dramatic radial crystal emergence reveal (center of her face emerges first, blossoming outward!)
        float centerDist = length((topUv - vec2(0.495, 0.36)) * vec2(1.0, 0.92));
        float n = (hash(floor(topUv * 96.0)) - 0.5) * 0.06;
        float revealEdge = uReveal * 1.28 - 0.08;
        float revealAlpha = 1.0 - smoothstep(revealEdge - 0.18, revealEdge + 0.06, centerDist + n);

        // Glowing rose-gold crystal edge wave right along the emergence boundary
        float waveBand = exp(-pow((centerDist - (revealEdge - 0.06)) * 8.5, 2.0)) * smoothstep(0.02, 0.15, uReveal) * (1.0 - smoothstep(0.82, 1.0, uReveal));

        float alpha = silhouette * revealAlpha;
        if (alpha < 0.008) discard;

        // Sample HER ACTUAL ORIGINAL PHOTOGRAPH — razor-sharp, true identity!
        vec3 col = texture2D(uPhoto, uv).rgb;

        // Subtle studio portrait grading: gentle warmth + clean micro-contrast (never washes out!)
        col = clamp((col - 0.48) * 1.06 + 0.50, 0.0, 1.0);
        // Subtle moonlight warm key lift on face
        float faceZone = 1.0 - smoothstep(0.0, 0.38, length((topUv - vec2(0.495, 0.35)) * vec2(1.0, 1.2)));
        col *= (0.98 + faceZone * 0.08);

        // Soft prismatic rim halo ONLY along the outer silhouette feather (never touching her face!)
        float outerRim = smoothstep(0.05, 0.42, silhouette) * (1.0 - smoothstep(0.42, 0.92, silhouette));
        vec3 rimPrism = mix(vec3(1.0, 0.68, 0.86), vec3(0.62, 0.90, 1.0), 0.5 + 0.5 * sin(topUv.y * 6.0 + uTime * 0.6));
        col += rimPrism * outerRim * (0.28 + uBeat * 0.10);

        // Emergence wave sparkle
        col += vec3(1.0, 0.88, 0.96) * waveBand * 0.95;

        // Subtle floating specular light sweep reacting gracefully to cursor
        float sweepDist = length(topUv - (vec2(0.5, 0.38) + uPointer * 0.15));
        col += vec3(1.0, 0.95, 0.90) * exp(-sweepDist * sweepDist * 5.0) * 0.055 * (1.0 - faceZone * 0.5);

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const photoMesh = new THREE.Mesh(photoGeo, photoMat);
  photoMesh.position.set(0, PORTRAIT_CENTER_Y, 0.0);
  photoMesh.renderOrder = 2;
  group.add(photoMesh);
  disposables.push(photoGeo, photoMat);

  // 2. Delicate soft glowing aura halo behind the portrait silhouette
  const haloGeo = new THREE.PlaneGeometry(photoW * 1.95, photoH * 1.85);
  const haloMat = new THREE.MeshBasicMaterial({
    map: palette.glow,
    color: new THREE.Color('#ff84be'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.set(0, PORTRAIT_CENTER_Y + 0.2, -1.8);
  group.add(halo);
  disposables.push(haloGeo, haloMat);

  // 3. Sculpted Floating Transparent Crystal Halo Ring framing the portrait cleanly (NEVER over her face!)
  const ringGeo = new THREE.TorusGeometry(6.15, 0.055, 16, 128);
  const { material: ringMat, uniforms: ringUniforms } = createCrystalPetalMaterial({
    baseColor: '#d9d4eb',
    emissiveColor: '#7ebeff',
    opacity: 0.44,
    iridescence: 0.9,
    roughness: 0.08,
    envMapIntensity: 1.35,
    isBorder: true,
    enableGardenMotion: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.set(0, PORTRAIT_CENTER_Y + 0.15, -0.55);
  ringMesh.scale.set(0.92, 1.04, 1.0);
  group.add(ringMesh);
  disposables.push(ringGeo, ringMat);

  // Thin outer diamond filigree ring counter-rotating subtly
  const ringGeo2 = new THREE.TorusGeometry(6.65, 0.025, 12, 128);
  const ringMat2 = ringMat.clone();
  const ringMesh2 = new THREE.Mesh(ringGeo2, ringMat2);
  ringMesh2.position.set(0, PORTRAIT_CENTER_Y + 0.15, -0.95);
  ringMesh2.scale.set(0.95, 1.07, 1.0);
  group.add(ringMesh2);
  disposables.push(ringGeo2, ringMat2);

  // 4. HERO 3D SCULPTED CRYSTAL FLOWER WREATH framing her real portrait (zero overlap over her face!)
  const wreathGroup = new THREE.Group();
  wreathGroup.position.set(0, PORTRAIT_CENTER_Y + 0.1, -0.2);
  group.add(wreathGroup);

  const flowerGeos = [
    createCrystalRoseGeometry(),
    createCrystalTulipGeometry(),
    createCrystalLilyGeometry(),
    createCrystalSakuraGeometry(),
    createCrystalDaisyGeometry(),
    createCrystalOrchidGeometry(),
  ];
  const coreGeo = createCrystalCoreGeometry();
  const crystalUniformsList: CrystalShaderUniforms[] = [ringUniforms];

  const wreathSpecs: Array<{
    angle: number;
    radiusX: number;
    radiusY: number;
    z: number;
    scale: number;
    variety: number;
    color: string;
    core: string;
    tiltZ: number;
  }> = [
    // Left lush crescent arc — full luxury gemstone palette (ruby, emerald, gold, turquoise, violet, ivory!)
    { angle: Math.PI * 0.72, radiusX: 5.5, radiusY: 6.2, z: 0.45, scale: 1.55, variety: 0, color: '#cc183a', core: '#f7c24a', tiltZ: 0.4 },
    { angle: Math.PI * 0.84, radiusX: 5.9, radiusY: 6.2, z: 0.25, scale: 1.48, variety: 5, color: '#18c4d8', core: '#ffd470', tiltZ: 0.65 },
    { angle: Math.PI * 0.96, radiusX: 6.0, radiusY: 6.0, z: 0.55, scale: 1.5, variety: 1, color: '#f0a620', core: '#fff0c4', tiltZ: 0.9 },
    { angle: Math.PI * 1.08, radiusX: 5.8, radiusY: 6.1, z: 0.35, scale: 1.65, variety: 3, color: '#14b072', core: '#ffd468', tiltZ: 1.1 },
    { angle: Math.PI * 1.21, radiusX: 5.5, radiusY: 6.3, z: 0.65, scale: 1.7, variety: 0, color: '#8832e8', core: '#f5cc70', tiltZ: 0.8 },
    { angle: Math.PI * 1.33, radiusX: 5.2, radiusY: 6.1, z: 0.85, scale: 1.4, variety: 4, color: '#f5efe4', core: '#f0b230', tiltZ: 0.3 },

    // Right lush crescent arc
    { angle: Math.PI * 0.28, radiusX: 5.5, radiusY: 6.2, z: 0.45, scale: 1.55, variety: 0, color: '#e89e22', core: '#ffe8a8', tiltZ: -0.4 },
    { angle: Math.PI * 0.16, radiusX: 5.9, radiusY: 6.2, z: 0.2, scale: 1.52, variety: 5, color: '#a84cf0', core: '#f5c858', tiltZ: -0.65 },
    { angle: Math.PI * 0.04, radiusX: 6.0, radiusY: 6.0, z: 0.55, scale: 1.48, variety: 1, color: '#18c4d8', core: '#fff2cc', tiltZ: -0.9 },
    { angle: -Math.PI * 0.08, radiusX: 5.8, radiusY: 6.1, z: 0.35, scale: 1.68, variety: 3, color: '#f7a2c8', core: '#f0b230', tiltZ: -1.1 },
    { angle: -Math.PI * 0.21, radiusX: 5.5, radiusY: 6.3, z: 0.65, scale: 1.72, variety: 0, color: '#d81e7e', core: '#f7ce68', tiltZ: -0.8 },
    { angle: -Math.PI * 0.33, radiusX: 5.2, radiusY: 6.1, z: 0.85, scale: 1.42, variety: 4, color: '#f5efe4', core: '#f0b230', tiltZ: -0.3 },

    // Lower cradling garland beneath her pink dress edge
    { angle: Math.PI * 1.44, radiusX: 4.5, radiusY: 6.0, z: 0.9, scale: 1.55, variety: 2, color: '#f5cc70', core: '#f0a620', tiltZ: 0.2 },
    { angle: Math.PI * 1.5, radiusX: 4.4, radiusY: 6.2, z: 1.0, scale: 1.72, variety: 0, color: '#c4183c', core: '#ffd468', tiltZ: 0.0 },
    { angle: Math.PI * 1.56, radiusX: 4.5, radiusY: 6.0, z: 0.9, scale: 1.55, variety: 5, color: '#16b478', core: '#f5c858', tiltZ: -0.2 },

    // Deeper background depth sculptures floating softly behind
    { angle: Math.PI * 0.56, radiusX: 6.9, radiusY: 7.2, z: -2.4, scale: 1.9, variety: 2, color: '#f2ca70', core: '#ffe6a8', tiltZ: 0.25 },
    { angle: Math.PI * 0.44, radiusX: 6.9, radiusY: 7.2, z: -2.6, scale: 1.95, variety: 0, color: '#18a872', core: '#f5cc70', tiltZ: -0.25 },
    { angle: Math.PI * 0.9, radiusX: 8.6, radiusY: 7.2, z: -3.2, scale: 2.3, variety: 3, color: '#b492f8', core: '#f0b844', tiltZ: 0.5 },
    { angle: Math.PI * 0.1, radiusX: 8.6, radiusY: 7.2, z: -3.2, scale: 2.3, variety: 3, color: '#24d4e0', core: '#f0b844', tiltZ: -0.5 },
    { angle: Math.PI * 1.28, radiusX: 8.4, radiusY: 7.0, z: -2.9, scale: 2.1, variety: 1, color: '#d62870', core: '#f5cc70', tiltZ: 0.7 },
    { angle: Math.PI * 1.72, radiusX: 8.4, radiusY: 7.0, z: -2.9, scale: 2.1, variety: 1, color: '#f0b230', core: '#fff2cc', tiltZ: -0.7 },
  ];

  interface WreathNode {
    mesh: THREE.Group;
    basePos: THREE.Vector3;
    baseRot: THREE.Euler;
    baseScale: number;
    phase: number;
  }
  const wreathNodes: WreathNode[] = [];

  for (let i = 0; i < wreathSpecs.length; i++) {
    const s = wreathSpecs[i];
    const holder = new THREE.Group();
    const { material, uniforms } = createCrystalPetalMaterial({
      baseColor: s.color,
      emissiveColor: s.color,
      opacity: 0.88,
      iridescence: 0.9,
      roughness: 0.08,
      envMapIntensity: 1.38,
      enableGardenMotion: false,
    });
    crystalUniformsList.push(uniforms);

    const petalMesh = new THREE.Mesh(flowerGeos[s.variety], material);
    const cMat = createCrystalCoreMaterial(s.core);
    const cMesh = new THREE.Mesh(coreGeo, cMat);
    cMesh.position.y = 0.12;
    holder.add(petalMesh, cMesh);
    disposables.push(material, cMat);

    const px = Math.cos(s.angle) * s.radiusX;
    const py = Math.sin(s.angle) * s.radiusY;
    const basePos = new THREE.Vector3(px, py, s.z);
    const baseRot = new THREE.Euler(Math.PI * 0.44 + (rng() - 0.5) * 0.28, (rng() - 0.5) * 0.5, s.tiltZ);
    holder.position.copy(basePos);
    holder.rotation.copy(baseRot);
    holder.scale.setScalar(0.001);
    wreathGroup.add(holder);
    wreathNodes.push({
      mesh: holder,
      basePos,
      baseRot,
      baseScale: s.scale,
      phase: rng() * Math.PI * 2,
    });
  }
  disposables.push(...flowerGeos, coreGeo);

  // Subtle 4-point diamond sparkles occasionally glinting around the crystal portrait wreath (never over her face!)
  const wSparkCount = 68;
  const wSparkGeo = new THREE.BufferGeometry();
  const wSparkPos = new Float32Array(wSparkCount * 3);
  const wSparkPhase = new Float32Array(wSparkCount);
  const wSparkCol = new Float32Array(wSparkCount * 3);
  const wSparkPal = [
    new THREE.Color('#ffd0ec'),
    new THREE.Color('#d2baff'),
    new THREE.Color('#aceaff'),
    new THREE.Color('#8af7ff'),
    new THREE.Color('#ffffff'),
  ];
  for (let i = 0; i < wSparkCount; i++) {
    const src = wreathSpecs[i % wreathSpecs.length];
    const ang = src.angle + (rng() - 0.5) * 0.24;
    const radJit = 0.92 + rng() * 0.22;
    wSparkPos[i * 3] = Math.cos(ang) * src.radiusX * radJit;
    wSparkPos[i * 3 + 1] = Math.sin(ang) * src.radiusY * radJit;
    wSparkPos[i * 3 + 2] = src.z + 0.35 + rng() * 0.65;
    wSparkPhase[i] = rng() * Math.PI * 2;
    const sc = wSparkPal[Math.floor(rng() * wSparkPal.length)];
    wSparkCol[i * 3] = sc.r;
    wSparkCol[i * 3 + 1] = sc.g;
    wSparkCol[i * 3 + 2] = sc.b;
  }
  wSparkGeo.setAttribute('position', new THREE.BufferAttribute(wSparkPos, 3));
  wSparkGeo.setAttribute('aPhase', new THREE.BufferAttribute(wSparkPhase, 1));
  wSparkGeo.setAttribute('aColor', new THREE.BufferAttribute(wSparkCol, 3));
  const wSparkMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uShow: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uShow;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vec3 p = position;
        p.y += sin(uTime * 0.75 + aPhase) * 0.16;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float flash = pow(max(0.0, sin(uTime * (2.0 + fract(aPhase) * 2.8) + aPhase * 8.0)), 14.0);
        gl_PointSize = clamp((190.0 / max(2.2, -mv.z)) * (0.15 + flash * 1.45), 0.0, 26.0);
        vAlpha = flash * uShow;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.04) discard;
        vec2 c = gl_PointCoord - 0.5;
        float starRay = exp(-abs(c.x) * 18.0) * exp(-abs(c.y) * 5.2)
                      + exp(-abs(c.y) * 18.0) * exp(-abs(c.x) * 5.2);
        float core = exp(-dot(c, c) * 42.0);
        gl_FragColor = vec4(vColor * 1.75, clamp(starRay * 0.75 + core, 0.0, 1.0) * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wSparks = new THREE.Points(wSparkGeo, wSparkMat);
  wSparks.renderOrder = 4;
  wreathGroup.add(wSparks);
  disposables.push(wSparkGeo, wSparkMat);

  // 5. ASSEMBLING CRYSTAL PARTICLE SWARM (swirls up from garden into her photo, then frames her!)
  const count = particleBudget;
  const targetPos = new Float32Array(count * 3);
  const startPos = new Float32Array(count * 3);
  const vortexParams = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const roles = new Float32Array(count); // 0 = inner assembling particles (clear once photo reveals), 1 = permanent outer framing sparkle

  const cropCtx = cropCanvas.getContext('2d')!;
  const imgData = cropCtx.getImageData(0, 0, cropCanvas.width, cropCanvas.height).data;
  const framePalette = [
    new THREE.Color('#fff7fb'),
    new THREE.Color('#ff98ca'),
    new THREE.Color('#9ceaff'),
    new THREE.Color('#ffe19c'),
    new THREE.Color('#cfa0ff'),
  ];

  for (let i = 0; i < count; i++) {
    const isFrame = i > count * 0.68;
    roles[i] = isFrame ? 1.0 : 0.0;

    if (!isFrame) {
      // Sample directly across the portrait silhouette so crystal particles visibly CONVERGE into her real photo!
      const u = 0.14 + rng() * 0.72;
      const v = 0.08 + rng() * 0.80;
      const px = (u - 0.5) * photoW;
      const py = PORTRAIT_CENTER_Y + (0.5 - v) * photoH;
      const pz = 0.18 + (rng() - 0.5) * 0.65;

      targetPos[i * 3] = px;
      targetPos[i * 3 + 1] = py;
      targetPos[i * 3 + 2] = pz;

      const sx = Math.min(cropCanvas.width - 1, Math.floor(u * cropCanvas.width));
      const sy = Math.min(cropCanvas.height - 1, Math.floor(v * cropCanvas.height));
      const idx = (sy * cropCanvas.width + sx) * 4;
      colors[i * 3] = clamp01(imgData[idx] / 255 * 1.1 + 0.08);
      colors[i * 3 + 1] = clamp01(imgData[idx + 1] / 255 * 1.08 + 0.06);
      colors[i * 3 + 2] = clamp01(imgData[idx + 2] / 255 * 1.12 + 0.1);
      sizes[i] = 0.22 + rng() * 0.28;
    } else {
      // Permanent sparkling crystal petals orbiting gently OUTSIDE her silhouette
      const ang = rng() * Math.PI * 2;
      const rx = 5.4 + Math.pow(rng(), 0.85) * 5.8;
      const ry = 6.1 + Math.pow(rng(), 0.85) * 6.0;
      targetPos[i * 3] = Math.cos(ang) * rx;
      targetPos[i * 3 + 1] = PORTRAIT_CENTER_Y + Math.sin(ang) * ry;
      targetPos[i * 3 + 2] = -1.8 + rng() * 3.8;

      const c = framePalette[Math.floor(rng() * framePalette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      sizes[i] = 0.20 + rng() * 0.36;
    }

    const hp = sampleHeartInterior(rng, 16.5, 0.54);
    startPos[i * 3] = hp.x;
    startPos[i * 3 + 1] = 0.8 + rng() * 2.2;
    startPos[i * 3 + 2] = hp.z;

    vortexParams[i * 3] = 2.4 + Math.pow(rng(), 0.72) * 13.5;
    vortexParams[i * 3 + 1] = -2.0 + rng() * 26.0;
    vortexParams[i * 3 + 2] = rng() * Math.PI * 2;

    phases[i] = rng() * Math.PI * 2;
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(targetPos, 3));
  pGeo.setAttribute('aStart', new THREE.BufferAttribute(startPos, 3));
  pGeo.setAttribute('aVortex', new THREE.BufferAttribute(vortexParams, 3));
  pGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  pGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  pGeo.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));

  const pMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: palette.loosePetal },
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uMorph: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uPointer: { value: new THREE.Vector2(999, 999) },
      uRippleStrength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aStart;
      attribute vec3 aVortex;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aRole;

      uniform float uTime;
      uniform float uBeat;
      uniform float uMorph;
      uniform float uReveal;
      uniform float uPixelRatio;
      uniform vec2 uPointer;
      uniform float uRippleStrength;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        vColor = aColor;
        vRot = aPhase + uTime * (0.4 + fract(aPhase) * 0.5);

        float mToVortex = smoothstep(0.0, 0.52, uMorph);
        float mToPortrait = smoothstep(0.45, 0.96, uMorph);

        float vAng = aVortex.z + uTime * (1.25 + 0.08 * (26.0 - aVortex.y)) + (1.0 - mToPortrait) * 2.4;
        float vRad = aVortex.x * (0.45 + 0.6 * sin(mToVortex * 3.14159));
        vec3 pVortex = vec3(
          cos(vAng) * vRad,
          4.0 + aVortex.y * 0.9 + sin(uTime * 1.4 + aPhase) * 1.1,
          sin(vAng) * vRad * 0.85
        );

        vec3 p = mix(aStart, pVortex, mToVortex);
        vec3 target = position;

        // Once the real photograph emerges, inner assembling petals gently part & dissolve outward!
        if (aRole < 0.5) {
          vec2 outDir = normalize(target.xy - vec2(0.0, ${PORTRAIT_CENTER_Y.toFixed(1)}) + vec2(0.001));
          target.xy += outDir * uReveal * 2.4;
          target.z += uReveal * 1.8;
        } else {
          // Gentle orbiting drift for outer crystal halo sparkles
          target.x += sin(uTime * 0.55 + aPhase * 1.7) * 0.8;
          target.y += cos(uTime * 0.48 + aPhase * 1.3) * 0.7;
        }

        // Interactive cursor ripple on outer sparkles
        vec2 dp = target.xy - uPointer;
        float distP = length(dp);
        float influence = exp(-distP * distP * 0.16) * uRippleStrength * mToPortrait;
        if (distP > 0.001) target.xy += (dp / distP) * influence * 0.7;

        p = mix(p, target, mToPortrait);

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float distCam = max(2.2, -mv.z);
        gl_PointSize = clamp(aSize * uPixelRatio * 205.0 / distCam * (1.0 + uBeat * 0.12), 1.5, 36.0);

        float showMorph = smoothstep(0.02, 0.22, uMorph);
        // CRITICAL: inner particles cleanly clear as her crisp real photograph emerges!
        float innerFade = aRole < 0.5 ? (1.0 - smoothstep(0.28, 0.92, uReveal)) : (0.55 + 0.45 * sin(uTime * 2.4 + aPhase));
        vAlpha = showMorph * innerFade * 0.92;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        if (vAlpha < 0.02) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
        vec4 tex = texture2D(uMap, ruv);
        if (tex.a < 0.08) discard;
        gl_FragColor = vec4(tex.rgb * vColor * 1.45, tex.a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particles = new THREE.Points(pGeo, pMat);
  particles.frustumCulled = false;
  particles.renderOrder = 3;
  group.add(particles);
  disposables.push(pGeo, pMat);

  let rippleStrength = 0;

  function setPointerRipple(worldX: number, worldY: number, strength: number): void {
    pMat.uniforms.uPointer.value.set(worldX, worldY);
    rippleStrength = Math.max(rippleStrength, strength);
  }

  function update(
    time: number,
    beatPulse: number,
    morph: number,
    pointerNdc: THREE.Vector2,
    isMobile: boolean
  ): void {
    // Photo emerges gracefully as vortex particles arrive (morph 0.58 -> 0.98)
    const reveal = smoothstep(0.56, 0.96, morph);

    photoMat.uniforms.uTime.value = time;
    photoMat.uniforms.uReveal.value = reveal;
    photoMat.uniforms.uBeat.value = beatPulse;
    if (Math.abs(pointerNdc.x) < 1.1 && Math.abs(pointerNdc.y) < 1.1) {
      photoMat.uniforms.uPointer.value.lerp(pointerNdc, 0.08);
    }

    // Gentle living float tilt on her portrait frame
    const tiltAmp = isMobile ? 0.03 : 0.055;
    photoMesh.rotation.y = Math.sin(time * 0.42) * tiltAmp;
    photoMesh.position.y = PORTRAIT_CENTER_Y + Math.sin(time * 0.72) * 0.16;

    // Halo emerges behind her softly without washing out dark midnight contrast
    haloMat.opacity = reveal * (0.14 + beatPulse * 0.05);

    // Crystal rings bloom smoothly into place around her
    const ringScale = smoothstep(0.62, 1.0, morph);
    ringMesh.scale.set(0.92 * ringScale, 1.04 * ringScale, 1.0);
    ringMesh.rotation.z = time * 0.06;
    ringMesh.visible = ringScale > 0.02;

    ringMesh2.scale.set(0.95 * ringScale, 1.07 * ringScale, 1.0);
    ringMesh2.rotation.z = -time * 0.045;
    ringMesh2.visible = ringScale > 0.02;

    // Update crystal shader uniforms
    for (const u of crystalUniformsList) {
      u.uTime.value = time;
      u.uBeat.value = beatPulse;
    }

    // Sculpted 3D crystal flowers bloom open gracefully around her!
    const wreathScale = smoothstep(0.58, 1.0, morph);
    const mobileSpread = isMobile ? 0.90 : 1.0;
    wreathGroup.visible = wreathScale > 0.02;
    wSparkMat.uniforms.uTime.value = time;
    wSparkMat.uniforms.uShow.value = wreathScale;
    wreathGroup.position.y = PORTRAIT_CENTER_Y + 0.1 + Math.sin(time * 0.65) * 0.12;
    for (let i = 0; i < wreathNodes.length; i++) {
      const n = wreathNodes[i];
      const stagger = clamp01((wreathScale - (i % 6) * 0.06) / 0.64);
      const ease = stagger * stagger * (3 - 2 * stagger);
      n.mesh.scale.setScalar(Math.max(0.001, n.baseScale * ease * (1.0 + beatPulse * 0.05) * (isMobile ? 0.88 : 1.0)));
      n.mesh.position.set(
        n.basePos.x * mobileSpread + Math.sin(time * 0.55 + n.phase) * 0.14,
        n.basePos.y + Math.cos(time * 0.48 + n.phase * 1.3) * 0.18,
        n.basePos.z
      );
      n.mesh.rotation.set(
        n.baseRot.x + Math.sin(time * 0.4 + n.phase) * 0.08,
        n.baseRot.y + Math.cos(time * 0.35 + n.phase) * 0.12,
        n.baseRot.z + Math.sin(time * 0.3 + n.phase) * 0.06
      );
    }

    // Particles
    pMat.uniforms.uTime.value = time;
    pMat.uniforms.uBeat.value = beatPulse;
    pMat.uniforms.uMorph.value = morph;
    pMat.uniforms.uReveal.value = reveal;
    pMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);

    if (morph > 0.55 && Math.abs(pointerNdc.x) < 1.0 && Math.abs(pointerNdc.y) < 1.0) {
      const targetX = pointerNdc.x * 7.8;
      const targetY = PORTRAIT_CENTER_Y + pointerNdc.y * 6.8;
      pMat.uniforms.uPointer.value.x += (targetX - pMat.uniforms.uPointer.value.x) * 0.14;
      pMat.uniforms.uPointer.value.y += (targetY - pMat.uniforms.uPointer.value.y) * 0.14;
      rippleStrength = Math.max(rippleStrength * 0.94, 0.35);
    } else {
      rippleStrength *= 0.92;
    }
    pMat.uniforms.uRippleStrength.value = rippleStrength;
  }

  function dispose(): void {
    for (const d of disposables) d.dispose();
  }

  return { group, update, setPointerRipple, dispose };
}
