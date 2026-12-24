import * as THREE from 'three';
import { createRng, gardenHeight, heartPoint, sampleHeartInterior } from '../heart';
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

export interface HeartGardenSystem {
  group: THREE.Group;
  update: (time: number, beatPulse: number, bass: number, liftProgress: number) => void;
  triggerRipple: (strength?: number) => void;
  dispose: () => void;
}

const GARDEN_SCALE = 17.5;

export function createHeartGarden(palette: FlowerPalette, qualityScale = 1.0): HeartGardenSystem {
  const group = new THREE.Group();
  const rng = createRng(20101015);
  const disposables: Array<{ dispose: () => void }> = [];
  const crystalUniformsList: CrystalShaderUniforms[] = [];

  // 1. Subdivided smooth dark velvety heart moss mound (solid opaque renderOrder=-2 so transparent
  //    3D crystal petals ALWAYS draw cleanly ON TOP from every camera angle on desktop & mobile!)
  const rings = 10;
  const segs = 96;
  const mVerts: number[] = [0, gardenHeight(0, 0, GARDEN_SCALE) - 0.55, 0];
  const mIdx: number[] = [];
  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    for (let s = 0; s < segs; s++) {
      const t = (s / segs) * Math.PI * 2;
      const p = heartPoint(t);
      const x = p.x * GARDEN_SCALE * 1.01 * frac;
      const z = p.z * GARDEN_SCALE * 1.01 * frac;
      const y = gardenHeight(x, z, GARDEN_SCALE) - 0.55;
      mVerts.push(x, y, z);
    }
  }
  // Center fan
  for (let s = 0; s < segs; s++) {
    const a = 1 + s;
    const b = 1 + ((s + 1) % segs);
    mIdx.push(0, b, a);
  }
  // Concentric rings
  for (let r = 1; r < rings; r++) {
    const row0 = 1 + (r - 1) * segs;
    const row1 = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const sn = (s + 1) % segs;
      mIdx.push(row0 + s, row0 + sn, row1 + sn, row0 + s, row1 + sn, row1 + s);
    }
  }
  const baseGeo = new THREE.BufferGeometry();
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(mVerts, 3));
  baseGeo.setIndex(mIdx);
  baseGeo.computeVertexNormals();

  const baseMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRippleTime: { value: -10 },
      uRippleStrength: { value: 0 },
      uBeat: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRippleTime;
      uniform float uRippleStrength;
      uniform float uBeat;
      varying vec3 vWorldPos;

      void main() {
        float dist = length(vWorldPos.xz);
        float radial = clamp(dist / 18.0, 0.0, 1.0);
        vec3 core = vec3(0.022, 0.036, 0.026);
        vec3 rim = vec3(0.009, 0.008, 0.018);
        vec3 col = mix(core, rim, radial);

        float age = uTime - uRippleTime;
        if (age > 0.0 && age < 3.6) {
          float wavePos = age * 9.5;
          float wave = exp(-pow(dist - wavePos, 2.0) * 0.25) * (1.0 - age / 3.6);
          col += vec3(0.24, 0.09, 0.20) * wave * uRippleStrength;
        }
        col += vec3(0.035, 0.015, 0.04) * uBeat * (1.0 - radial * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.renderOrder = -2;
  group.add(baseMesh);
  disposables.push(baseGeo, baseMat);

  // Luminous soft under-glow pooling around the crystal heart
  const floorHaloGeo = new THREE.PlaneGeometry(60, 60);
  floorHaloGeo.rotateX(-Math.PI / 2);
  const floorHaloMat = new THREE.MeshBasicMaterial({
    map: palette.glow,
    color: new THREE.Color('#7a2868'),
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floorHalo = new THREE.Mesh(floorHaloGeo, floorHaloMat);
  floorHalo.position.y = -0.85;
  floorHalo.renderOrder = -3;
  group.add(floorHalo);
  disposables.push(floorHaloGeo, floorHaloMat);

  // 2. SCULPTED 3D CRYSTAL FLOWER VARIETIES (InstancedMesh for silky 60fps even on iGPUs!)
  const roseGeo = createCrystalRoseGeometry();
  const tulipGeo = createCrystalTulipGeometry();
  const lilyGeo = createCrystalLilyGeometry();
  const sakuraGeo = createCrystalSakuraGeometry();
  const orchidGeo = createCrystalOrchidGeometry();
  const daisyGeo = createCrystalDaisyGeometry();
  const coreGeo = createCrystalCoreGeometry();
  disposables.push(roseGeo, tulipGeo, lilyGeo, sakuraGeo, orchidGeo, daisyGeo, coreGeo);

  const q = Math.max(0.45, qualityScale);
  const specs = [
    // Iconic soft-ivory crystal daisy border ringing the exact heart curve!
    // IMPORTANT: baseColor '#ffffff' lets setColorAt() render TRUE pure gemstone colors without pink multiplication!
    {
      name: 'border-daisy',
      geo: daisyGeo,
      count: Math.round(240 * q),
      minScale: 1.0,
      maxScale: 1.5,
      baseColor: '#ffffff',
      coreColor: '#f0b230',
      opacity: 0.88,
      isBorder: true,
      tintPalette: ['#f7f2e8', '#fffaf0', '#eaf4f8'],
    },
    // Crystal Roses — deep ruby red, rich magenta, golden amber & royal violet!
    {
      name: 'crystal-rose',
      geo: roseGeo,
      count: Math.round(300 * q),
      minScale: 1.0,
      maxScale: 1.82,
      baseColor: '#ffffff',
      coreColor: '#ffbf42',
      opacity: 0.90,
      isBorder: false,
      tintPalette: ['#c91638', '#9e1232', '#e02850', '#d81e7e', '#e89a1c', '#7b2be2'],
    },
    // Crystal Tulips — golden amber, emerald green, turquoise/cyan, ruby & lavender!
    {
      name: 'crystal-tulip',
      geo: tulipGeo,
      count: Math.round(215 * q),
      minScale: 0.95,
      maxScale: 1.62,
      baseColor: '#ffffff',
      coreColor: '#ffd978',
      opacity: 0.88,
      isBorder: false,
      tintPalette: ['#f2a820', '#14ad6c', '#18c4d4', '#c4183c', '#a884f0', '#24d6c4'],
    },
    // Crystal Lilies — champagne-gold, soft ivory, turquoise, magenta & emerald!
    {
      name: 'crystal-lily',
      geo: lilyGeo,
      count: Math.round(205 * q),
      minScale: 1.0,
      maxScale: 1.72,
      baseColor: '#ffffff',
      coreColor: '#f5b83b',
      opacity: 0.88,
      isBorder: false,
      tintPalette: ['#f5cc70', '#ffd98a', '#f5efe4', '#28d6e0', '#e03492', '#18c47e'],
    },
    // Crystal Cherry Blossoms (Sakura) — rainbow-iridescent pastel & jewel mix!
    {
      name: 'crystal-sakura',
      geo: sakuraGeo,
      count: Math.round(260 * q),
      minScale: 0.95,
      maxScale: 1.68,
      baseColor: '#ffffff',
      coreColor: '#f0a630',
      opacity: 0.88,
      isBorder: false,
      tintPalette: ['#f78cb8', '#ffb87c', '#c89cff', '#7ee8dc', '#fff2f6', '#d83a8c'],
    },
    // Crystal Orchids — royal violet/purple, lavender, emerald green, turquoise & amber!
    {
      name: 'crystal-orchid',
      geo: orchidGeo,
      count: Math.round(185 * q),
      minScale: 0.9,
      maxScale: 1.58,
      baseColor: '#ffffff',
      coreColor: '#f0b230',
      opacity: 0.88,
      isBorder: false,
      tintPalette: ['#7d2ae8', '#a64cf5', '#b892f7', '#10a868', '#18c4d8', '#ebb030'],
    },
  ];

  const dummy = new THREE.Object3D();
  const coreDummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  for (const spec of specs) {
    const { material, uniforms } = createCrystalPetalMaterial({
      baseColor: spec.baseColor,
      emissiveColor: spec.isBorder ? '#fff2d8' : '#24182a',
      opacity: spec.opacity,
      iridescence: 0.92,
      roughness: 0.08,
      envMapIntensity: spec.isBorder ? 1.24 : 1.38,
      isBorder: spec.isBorder,
      enableGardenMotion: true,
    });
    crystalUniformsList.push(uniforms);

    const mesh = new THREE.InstancedMesh(spec.geo, material, spec.count);
    const coreMat = createCrystalCoreMaterial(spec.coreColor);
    const coreMesh = new THREE.InstancedMesh(coreGeo, coreMat, spec.count);

    for (let i = 0; i < spec.count; i++) {
      let x = 0;
      let z = 0;
      if (spec.isBorder) {
        const t = (i / spec.count) * Math.PI * 2 + (rng() - 0.5) * 0.02;
        const p = heartPoint(t);
        const spread = 0.96 + rng() * 0.095;
        x = p.x * GARDEN_SCALE * spread;
        z = p.z * GARDEN_SCALE * spread;
      } else {
        const pt = sampleHeartInterior(rng, GARDEN_SCALE * 0.96, 0.56);
        x = pt.x;
        z = pt.z;
      }

      const y = gardenHeight(x, z, GARDEN_SCALE) + (spec.isBorder ? 0.22 : 0.24 + rng() * 0.52);
      const sc = spec.minScale + Math.pow(rng(), 1.25) * (spec.maxScale - spec.minScale);

      dummy.position.set(x, y, z);
      dummy.rotation.set(
        (rng() - 0.5) * 0.34,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.34
      );
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Subtle diamond pearl stamen seated inside each sculpted crystal bloom
      coreDummy.position.set(x, y + 0.16 * sc, z);
      coreDummy.rotation.set(rng() * Math.PI, rng() * Math.PI, 0);
      coreDummy.scale.setScalar(sc * (spec.isBorder ? 0.85 : 0.68));
      coreDummy.updateMatrix();
      coreMesh.setMatrixAt(i, coreDummy.matrix);

      tempColor.set(spec.tintPalette[Math.floor(rng() * spec.tintPalette.length)]);
      mesh.setColorAt(i, tempColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    coreMesh.instanceMatrix.needsUpdate = true;

    mesh.renderOrder = 2;
    coreMesh.renderOrder = 1;
    group.add(mesh);
    group.add(coreMesh);
    disposables.push(material, coreMat);
  }

  // 3. Tiny prismatic fairy-light / diamond dust motes hovering above the crystal garden
  const moteCount = Math.round(320 * q);
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  const moteCol = new Float32Array(moteCount * 3);
  const motePalette = [
    new THREE.Color('#ffe0a8'),
    new THREE.Color('#ffa8d2'),
    new THREE.Color('#b0f0ff'),
    new THREE.Color('#d8b2ff'),
    new THREE.Color('#ffffff'),
  ];

  for (let i = 0; i < moteCount; i++) {
    const pt = sampleHeartInterior(rng, GARDEN_SCALE * 1.04, 0.58);
    motePos[i * 3] = pt.x;
    motePos[i * 3 + 1] = gardenHeight(pt.x, pt.z, GARDEN_SCALE) + 1.0 + rng() * 5.2;
    motePos[i * 3 + 2] = pt.z;
    motePhase[i] = rng() * Math.PI * 2;
    const c = motePalette[Math.floor(rng() * motePalette.length)];
    moteCol[i * 3] = c.r;
    moteCol[i * 3 + 1] = c.g;
    moteCol[i * 3 + 2] = c.b;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  moteGeo.setAttribute('aColor', new THREE.BufferAttribute(moteCol, 3));

  const moteMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: palette.glow },
      uTime: { value: 0 },
      uLift: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uLift;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec3 p = position;
        p.y += sin(uTime * 1.1 + aPhase) * 0.65 + uLift * 14.0;
        p.x += cos(uTime * 0.75 + aPhase * 1.4) * 0.45;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (62.0 / max(2.0, -mv.z)) * (0.7 + 0.45 * sin(uTime * 3.0 + aPhase * 2.0));
        vAlpha = 0.45 + 0.55 * sin(uTime * 2.8 + aPhase * 4.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        if (t.a < 0.02) discard;
        gl_FragColor = vec4(vColor * 1.1, t.a * vAlpha * 0.68);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  group.add(new THREE.Points(moteGeo, moteMat));
  disposables.push(moteGeo, moteMat);

  // 4. Occasional tiny sharp diamond sparkles glinting right near the crystal flower tips
  const sparkCount = Math.round(160 * q);
  const sparkGeo = new THREE.BufferGeometry();
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkPhase = new Float32Array(sparkCount);
  const sparkCol = new Float32Array(sparkCount * 3);
  const sparkPalette = [
    new THREE.Color('#ffd0ec'),
    new THREE.Color('#d8c0ff'),
    new THREE.Color('#b6ebff'),
    new THREE.Color('#96f7ff'),
    new THREE.Color('#ffffff'),
  ];
  for (let i = 0; i < sparkCount; i++) {
    const pt = sampleHeartInterior(rng, GARDEN_SCALE * 1.02, 0.56);
    sparkPos[i * 3] = pt.x;
    sparkPos[i * 3 + 1] = gardenHeight(pt.x, pt.z, GARDEN_SCALE) + 0.85 + rng() * 1.9;
    sparkPos[i * 3 + 2] = pt.z;
    sparkPhase[i] = rng() * Math.PI * 2;
    const c = sparkPalette[Math.floor(rng() * sparkPalette.length)];
    sparkCol[i * 3] = c.r;
    sparkCol[i * 3 + 1] = c.g;
    sparkCol[i * 3 + 2] = c.b;
  }
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('aPhase', new THREE.BufferAttribute(sparkPhase, 1));
  sparkGeo.setAttribute('aColor', new THREE.BufferAttribute(sparkCol, 3));

  const sparkMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLift: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uLift;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec3 p = position;
        p.y += sin(uTime * 0.9 + aPhase) * 0.28 + uLift * 10.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // High exponent creates occasional crisp diamond twinkles rather than constant fog!
        float flash = pow(max(0.0, sin(uTime * (2.2 + fract(aPhase) * 3.1) + aPhase * 9.0)), 14.0);
        gl_PointSize = clamp((135.0 / max(2.2, -mv.z)) * (0.15 + flash * 1.35), 0.0, 20.0);
        vAlpha = flash * (1.0 - smoothstep(0.4, 1.0, uLift));
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.04) discard;
        vec2 c = gl_PointCoord - 0.5;
        // Crisp 4-point diamond star glint
        float starRay = exp(-abs(c.x) * 18.0) * exp(-abs(c.y) * 5.2)
                      + exp(-abs(c.y) * 18.0) * exp(-abs(c.x) * 5.2);
        float core = exp(-dot(c, c) * 42.0);
        float a = clamp(starRay * 0.72 + core, 0.0, 1.0);
        gl_FragColor = vec4(vColor * 1.65, a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.renderOrder = 4;
  group.add(sparks);
  disposables.push(sparkGeo, sparkMat);

  let rippleTime = -10;
  let rippleStrength = 0;
  let currentTime = 0;
  let lastAutoRipple = -1;

  function triggerRipple(strength = 1.0): void {
    rippleTime = currentTime;
    rippleStrength = strength;
  }

  function update(time: number, beatPulse: number, _bass: number, liftProgress: number): void {
    currentTime = time;
    if (beatPulse > 0.78 && time - lastAutoRipple > 1.25) {
      triggerRipple(0.9 + beatPulse * 0.35);
      lastAutoRipple = time;
    }

    baseMat.uniforms.uTime.value = time;
    baseMat.uniforms.uRippleTime.value = rippleTime;
    baseMat.uniforms.uRippleStrength.value = rippleStrength;
    baseMat.uniforms.uBeat.value = beatPulse;

    for (const u of crystalUniformsList) {
      u.uTime.value = time;
      u.uBeat.value = beatPulse;
      u.uRippleTime.value = rippleTime;
      u.uRippleStrength.value = rippleStrength;
      u.uLift.value = liftProgress;
    }

    moteMat.uniforms.uTime.value = time;
    moteMat.uniforms.uLift.value = liftProgress;
    sparkMat.uniforms.uTime.value = time;
    sparkMat.uniforms.uLift.value = liftProgress;
  }

  function dispose(): void {
    for (const d of disposables) d.dispose();
  }

  return { group, update, triggerRipple, dispose };
}
