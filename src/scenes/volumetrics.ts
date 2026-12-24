import * as THREE from 'three';
import { createRng } from '../heart';
import type { FlowerPalette } from '../textures';

export interface VolumetricSystem {
  group: THREE.Group;
  update: (time: number, beatPulse: number, portraitBlend: number) => void;
  dispose: () => void;
}

/**
 * Subtle soft volumetric moonlight/rose shafts + floating prismatic diamond dust
 * for true cinematic layered depth without obscuring her face!
 */
export function createVolumetricAtmosphere(palette: FlowerPalette): VolumetricSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Delicate angled volumetric light shafts behind the portrait & garden
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.03 },
      uColor: { value: new THREE.Color('#ffd38a') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        // Soft cone fade top -> bottom and smooth edges left/right
        float horiz = 1.0 - abs(vUv.x * 2.0 - 1.0);
        horiz = pow(clamp(horiz, 0.0, 1.0), 2.3);
        float vert = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float shimmer = 0.85 + 0.15 * sin(vUv.x * 9.0 + uTime * 0.45);
        float alpha = horiz * vert * uIntensity * shimmer;
        gl_FragColor = vec4(uColor * 1.15, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const shafts: Array<{ pos: [number, number, number]; rot: [number, number, number]; w: number; h: number }> = [
    { pos: [14, 22, -24], rot: [0.06, -0.1, 0.44], w: 15, h: 48 },
    { pos: [6, 18, -20], rot: [0.08, -0.05, 0.36], w: 12, h: 42 },
    { pos: [-8, 19, -16], rot: [0.05, 0.12, -0.30], w: 11, h: 38 },
  ];

  for (const s of shafts) {
    const geo = new THREE.PlaneGeometry(s.w, s.h);
    const mesh = new THREE.Mesh(geo, shaftMat);
    mesh.position.set(s.pos[0], s.pos[1], s.pos[2]);
    mesh.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    group.add(mesh);
    disposables.push(geo);
  }
  disposables.push(shaftMat);

  // 2. Floating diamond dust sparkles drifting softly through the 3D volume
  const rng = createRng(993311);
  const dustCount = 520;
  const dGeo = new THREE.BufferGeometry();
  const dPos = new Float32Array(dustCount * 3);
  const dPhase = new Float32Array(dustCount);
  const dCol = new Float32Array(dustCount * 3);
  const dustPalette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#ffd8ee'),
    new THREE.Color('#c2f0ff'),
    new THREE.Color('#ffe5b4'),
    new THREE.Color('#dfc2ff'),
  ];

  for (let i = 0; i < dustCount; i++) {
    dPos[i * 3] = (rng() - 0.5) * 44;
    dPos[i * 3 + 1] = 1 + rng() * 34;
    dPos[i * 3 + 2] = (rng() - 0.5) * 32;
    dPhase[i] = rng() * Math.PI * 2;
    const c = dustPalette[Math.floor(rng() * dustPalette.length)];
    dCol[i * 3] = c.r;
    dCol[i * 3 + 1] = c.g;
    dCol[i * 3 + 2] = c.b;
  }

  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));
  dGeo.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));

  const dMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: palette.glow },
      uTime: { value: 0 },
      uBeat: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uBeat;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec3 p = position;
        p.y += sin(uTime * 0.45 + aPhase) * 1.1;
        p.x += cos(uTime * 0.35 + aPhase * 1.3) * 0.85;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = pow(0.5 + 0.5 * sin(uTime * (1.8 + fract(aPhase) * 3.0) + aPhase * 5.0), 3.0);
        gl_PointSize = clamp((48.0 / max(2.2, -mv.z)) * (0.45 + tw * 1.2 + uBeat * 0.25), 1.5, 16.0);
        vAlpha = 0.2 + tw * 0.8;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        if (t.a < 0.04) discard;
        gl_FragColor = vec4(vColor * 1.65, t.a * vAlpha * 0.85);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const dust = new THREE.Points(dGeo, dMat);
  group.add(dust);
  disposables.push(dGeo, dMat);

  function update(time: number, beatPulse: number, portraitBlend: number): void {
    shaftMat.uniforms.uTime.value = time;
    shaftMat.uniforms.uIntensity.value = 0.032 + portraitBlend * 0.024 + beatPulse * 0.008;
    dMat.uniforms.uTime.value = time;
    dMat.uniforms.uBeat.value = beatPulse;
  }

  function dispose(): void {
    for (const d of disposables) d.dispose();
  }

  return { group, update, dispose };
}
