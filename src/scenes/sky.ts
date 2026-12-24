import * as THREE from 'three';
import { createRng } from '../heart';
import type { FlowerPalette } from '../textures';

export interface SkySystem {
  group: THREE.Group;
  update: (time: number, beatPulse: number) => void;
  dispose: () => void;
}

export function createMidnightSky(palette: FlowerPalette): SkySystem {
  const group = new THREE.Group();
  const rng = createRng(40499);
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Deep velvet gradient night dome
  const domeGeo = new THREE.SphereGeometry(140, 32, 24);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vDir;

      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        // True LINEAR values (OutputPass encodes sRGB!) so the night sky stays deep velvety midnight
        vec3 zenith = vec3(0.0012, 0.001, 0.006);
        vec3 mid = vec3(0.004, 0.0022, 0.014);
        vec3 horizon = vec3(0.011, 0.0038, 0.022);

        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.48, h));
        col = mix(col, zenith, smoothstep(0.45, 1.0, h));

        // Subtle drifting cosmic rose-violet aurora haze
        float nebula = sin(vDir.x * 3.2 + uTime * 0.06) * cos(vDir.z * 2.7 - uTime * 0.04);
        col += vec3(0.009, 0.0022, 0.012) * smoothstep(-0.2, 0.85, nebula) * (1.0 - abs(vDir.y - 0.18));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  group.add(dome);
  disposables.push(domeGeo, domeMat);

  // 2. 4,200 twinkling stars suspended in the night sky
  const starCount = 4200;
  const starGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  const size = new Float32Array(starCount);
  const phase = new Float32Array(starCount);

  const starColors = [
    new THREE.Color('#fffaf2'),
    new THREE.Color('#d8e6ff'),
    new THREE.Color('#ffe4ef'),
    new THREE.Color('#f7e4b6'),
    new THREE.Color('#dfd0ff'),
  ];

  for (let i = 0; i < starCount; i++) {
    const rad = 52 + rng() * 72;
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    pos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = rad * Math.cos(phi) + 8;
    pos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);

    const c = starColors[Math.floor(rng() * starColors.length)];
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;

    size[i] = 0.65 + Math.pow(rng(), 3.2) * 3.1;
    phase[i] = rng() * Math.PI * 2;
  }

  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: palette.glow },
      uTime: { value: 0 },
      uBeat: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uBeat;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.55 + 0.45 * sin(uTime * (1.2 + fract(aPhase) * 2.8) + aPhase * 6.0);
        gl_PointSize = aSize * 3.6 * (0.85 + tw * 0.45 + uBeat * 0.14);
        vAlpha = 0.35 + tw * 0.65;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        if (t.a < 0.04) discard;
        gl_FragColor = vec4(vColor * 1.15, t.a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);
  disposables.push(starGeo, starMat);

  // 3. AUTHENTIC PHOTOREALISTIC NASA LRO FULL MOON (near-side facing camera, warm atmospheric golden grade!)
  const moonGroup = new THREE.Group();
  moonGroup.position.set(30, 27, -68);
  group.add(moonGroup);

  const texLoader = new THREE.TextureLoader();
  const moonAlbedoTex = texLoader.load('/textures/moon-albedo.jpg');
  moonAlbedoTex.colorSpace = THREE.SRGBColorSpace;
  moonAlbedoTex.anisotropy = 8;
  const moonBumpTex = texLoader.load('/textures/moon-bump.jpg');
  moonBumpTex.anisotropy = 8;

  const moonSphereGeo = new THREE.SphereGeometry(12.2, 72, 54);
  const moonSphereMat = new THREE.ShaderMaterial({
    uniforms: {
      uAlbedo: { value: moonAlbedoTex },
      uBump: { value: moonBumpTex },
      uTime: { value: 0 },
      uBeat: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAlbedo;
      uniform sampler2D uBump;
      uniform float uTime;
      uniform float uBeat;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 baseN = normalize(vNormalView);
        vec3 v = normalize(vViewPos);

        // Subtle finite-difference relief from real NASA LOLA laser altimetry elevation map
        vec2 texel = vec2(1.0 / 1024.0, 1.0 / 512.0);
        float hC = texture2D(uBump, vUv).r;
        float hX = texture2D(uBump, vUv + vec2(texel.x * 1.4, 0.0)).r;
        float hY = texture2D(uBump, vUv + vec2(0.0, texel.y * 1.4)).r;
        vec3 bumpOffset = vec3((hC - hX) * 2.2, (hC - hY) * 2.2, 0.0);
        vec3 n = normalize(baseN + bumpOffset);

        float ndv = clamp(dot(baseN, v), 0.0, 1.0);

        // Real NASA LROC global lunar photograph (natural basaltic maria + bright crater rays)
        vec3 rawTex = texture2D(uAlbedo, vUv).rgb;
        float lum = dot(rawTex, vec3(0.299, 0.587, 0.114));
        // Authentic telescopic lunar contrast (rich dark volcanic maria vs crisp highland craters)
        float contrastLum = clamp((lum - 0.50) * 1.55 + 0.49, 0.0, 1.0);
        vec3 lunarGrey = mix(vec3(lum), rawTex, 0.25) * (contrastLum / max(0.001, lum));

        // Near-full astronomical sun direction (subtle raking angle highlights real craters without losing full-moon glow)
        vec3 sunDir = normalize(vec3(-0.28, 0.22, 0.93));
        float mu0 = max(0.0, dot(n, sunDir));
        float mu  = max(0.08, dot(baseN, v));

        // Lommel-Seeliger dusty regolith scattering model (accurate real matte moon optics — zero plastic shine!)
        float ls = mu0 / max(0.18, mu0 + mu);
        float shade = mix(0.26, 1.38, pow(clamp(ls * 1.85, 0.0, 1.0), 0.78));

        // Restrained warm champagne-gold / atmospheric harvest-moon colour grading
        // (Shadows stay realistic dusty bronze-charcoal, highlights glow warm champagne ivory-gold)
        vec3 shadowTint = vec3(0.58, 0.43, 0.30);
        vec3 midTint    = vec3(0.95, 0.80, 0.58);
        vec3 highTint   = vec3(1.06, 0.93, 0.72);
        vec3 atmosGrade = mix(shadowTint, midTint, smoothstep(0.08, 0.55, contrastLum));
        atmosGrade = mix(atmosGrade, highTint, smoothstep(0.55, 0.95, contrastLum));

        // Gentle spherical limb softening + thin warm golden atmospheric corona rim
        float limb = 0.62 + 0.38 * pow(ndv, 0.42);
        float rim = pow(1.0 - ndv, 3.6);

        vec3 col = lunarGrey * atmosGrade * shade * limb * 0.92;
        col += vec3(1.0, 0.82, 0.48) * rim * (0.28 + uBeat * 0.04);
        // Subtle clamp prevents any highlight clipping to flat white
        col = min(col, vec3(1.08, 0.94, 0.70));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const moonSphere = new THREE.Mesh(moonSphereGeo, moonSphereMat);
  // Orient real Earth-facing near side (dark maria + Tycho crater rays at u=0.5) squarely toward the viewer (+Z)!
  moonSphere.rotation.y = -Math.PI * 0.5;
  moonSphere.rotation.z = 0.14; // gentle authentic celestial tilt
  moonGroup.add(moonSphere);
  disposables.push(moonAlbedoTex, moonBumpTex, moonSphereGeo, moonSphereMat);

  // Soft wide golden atmospheric halo behind the celestial orb
  const moonHaloGeo = new THREE.PlaneGeometry(54, 54);
  const moonHaloMat = new THREE.MeshBasicMaterial({
    map: palette.moon,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.56,
  });
  const moonHalo = new THREE.Mesh(moonHaloGeo, moonHaloMat);
  moonHalo.position.set(0, 0, -3.0);
  moonGroup.add(moonHalo);
  disposables.push(moonHaloGeo, moonHaloMat);

  function update(time: number, beatPulse: number): void {
    domeMat.uniforms.uTime.value = time;
    starMat.uniforms.uTime.value = time;
    starMat.uniforms.uBeat.value = beatPulse;
    moonSphereMat.uniforms.uTime.value = time;
    moonSphereMat.uniforms.uBeat.value = beatPulse;
    stars.rotation.y = time * 0.008;
    // Ultra-subtle breathing sway preserving the iconic Earth-facing near side!
    moonSphere.rotation.y = -Math.PI * 0.5 + Math.sin(time * 0.05) * 0.05;
    moonHalo.lookAt(0, 14, 34);
  }

  function dispose(): void {
    for (const d of disposables) d.dispose();
  }

  return { group, update, dispose };
}
