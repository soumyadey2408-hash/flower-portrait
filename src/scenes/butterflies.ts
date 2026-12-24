import * as THREE from 'three';
import { createRng, sampleHeartInterior } from '../heart';
import type { FlowerPalette } from '../textures';

export interface ButterflySystem {
  group: THREE.Group;
  update: (
    time: number,
    beatPulse: number,
    vortexBlend: number,
    portraitBlend: number,
    finaleBlend: number
  ) => void;
  dispose: () => void;
}

const BUTTERFLY_COUNT = 380;

/**
 * Builds a single butterfly geometry (two articulated wings anchored along X=0 hinge)
 * with an attribute `aSide` (-1 left, +1 right) so a custom vertex shader flaps both wings organically!
 */
function buildButterflyWingGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();

  // Two quads sharing the body centerline x=0, extending left (-x) and right (+x)
  const positions = new Float32Array([
    // Right wing (u: 0 at body -> 1 at tip)
    0, 0, -0.5,
    1, 0, -0.5,
    1, 0,  0.5,
    0, 0,  0.5,
    // Left wing (mirrored across x=0)
    0, 0, -0.5,
   -1, 0, -0.5,
   -1, 0,  0.5,
    0, 0,  0.5,
  ]);
  const uvs = new Float32Array([
    // Right
    0, 1,
    1, 1,
    1, 0,
    0, 0,
    // Left (same UV so texture mirrors seamlessly)
    0, 1,
    1, 1,
    1, 0,
    0, 0,
  ]);
  const sides = new Float32Array([
    1, 1, 1, 1,
   -1,-1,-1,-1,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3,
    4, 6, 5, 4, 7, 6,
  ]);

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.instanceCount = BUTTERFLY_COUNT;
  return geo;
}

export function createButterflySwarm(palette: FlowerPalette): ButterflySystem {
  const group = new THREE.Group();
  const rng = createRng(772410);
  const geo = buildButterflyWingGeometry();

  const gardenAnchor = new Float32Array(BUTTERFLY_COUNT * 3);
  const vortexSeed = new Float32Array(BUTTERFLY_COUNT * 3);
  const portraitOrbit = new Float32Array(BUTTERFLY_COUNT * 3);
  const colors = new Float32Array(BUTTERFLY_COUNT * 3);
  const meta = new Float32Array(BUTTERFLY_COUNT * 3); // scale, flapSpeed, phase

  // Jewel-toned iridescent palettes matching reference reel
  const jewelColors = [
    new THREE.Color('#38e8ff'), // cyan sapphire
    new THREE.Color('#42ffbe'), // emerald mint
    new THREE.Color('#ff4fa6'), // luminous rose magenta
    new THREE.Color('#b066ff'), // orchid violet
    new THREE.Color('#5f8bff'), // periwinkle blue
    new THREE.Color('#ffd36e'), // honey gold
    new THREE.Color('#ffeef8'), // pearl white
  ];

  for (let i = 0; i < BUTTERFLY_COUNT; i++) {
    const pt = sampleHeartInterior(rng, 18.0, 0.52);
    gardenAnchor[i * 3] = pt.x;
    gardenAnchor[i * 3 + 1] = 2.0 + rng() * 8.5;
    gardenAnchor[i * 3 + 2] = pt.z;

    // Vortex cylindrical params: radius, heightOffset, angleOffset
    vortexSeed[i * 3] = 2.2 + Math.pow(rng(), 0.72) * 15.5;
    vortexSeed[i * 3 + 1] = -2.0 + rng() * 26.0;
    vortexSeed[i * 3 + 2] = rng() * Math.PI * 2;

    // Portrait halo params: orbitRadius, verticalBand, angleOffset
    const isClose = i < 95;
    portraitOrbit[i * 3] = isClose ? 4.2 + rng() * 7.8 : 9.0 + rng() * 14.0;
    portraitOrbit[i * 3 + 1] = (rng() - 0.5) * (isClose ? 15.5 : 22.0);
    portraitOrbit[i * 3 + 2] = rng() * Math.PI * 2;

    const c = jewelColors[Math.floor(rng() * jewelColors.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    meta[i * 3] = 0.42 + Math.pow(rng(), 1.6) * 0.92; // scale
    meta[i * 3 + 1] = 7.5 + rng() * 7.5; // flap speed
    meta[i * 3 + 2] = rng() * Math.PI * 2; // phase
  }

  geo.setAttribute('aGarden', new THREE.InstancedBufferAttribute(gardenAnchor, 3));
  geo.setAttribute('aVortex', new THREE.InstancedBufferAttribute(vortexSeed, 3));
  geo.setAttribute('aPortrait', new THREE.InstancedBufferAttribute(portraitOrbit, 3));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: palette.butterflyWing },
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uVortex: { value: 0 },
      uPortrait: { value: 0 },
      uFinale: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSide;
      attribute vec3 aGarden;
      attribute vec3 aVortex;
      attribute vec3 aPortrait;
      attribute vec3 aColor;
      attribute vec3 aMeta;

      uniform float uTime;
      uniform float uBeat;
      uniform float uVortex;
      uniform float uPortrait;
      uniform float uFinale;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vShimmer;
      varying float vViewDot;
      varying float vPhase;

      void main() {
        vUv = uv;
        vColor = aColor;
        vPhase = aMeta.z;

        float scale = aMeta.x * (1.0 + uBeat * 0.14);
        float flapSpeed = aMeta.y + uVortex * 3.5;
        float phase = aMeta.z;

        // 1. Garden roaming position
        vec3 pGarden = aGarden + vec3(
          sin(uTime * 0.65 + phase) * 2.8,
          sin(uTime * 1.15 + phase * 1.6) * 1.35,
          cos(uTime * 0.58 + phase * 1.2) * 2.6
        );

        // 2. Swirling upward vortex
        float vAng = aVortex.z + uTime * (1.05 + (1.0 / max(3.0, aVortex.x)) * 2.4);
        float vRad = aVortex.x * (0.65 + 0.55 * sin(uTime * 0.8 + phase));
        float vY = mod(aVortex.y + uTime * 5.2, 28.0) - 2.0;
        vec3 pVortex = vec3(cos(vAng) * vRad, vY + 6.0, sin(vAng) * vRad);

        // 3. Soft halo framing her floating petal portrait (center y = 17.5)
        float pAng = aPortrait.z + uTime * (0.28 + fract(phase) * 0.22);
        vec3 pPortrait = vec3(
          cos(pAng) * aPortrait.x * 1.18,
          17.2 + aPortrait.y + sin(uTime * 1.1 + phase * 2.0) * 1.5,
          sin(pAng) * aPortrait.x * 0.48 + 0.6
        );

        // 4. Grand heart crown for finale pullback
        float fAng = aPortrait.z + uTime * 0.42;
        vec3 pFinale = vec3(
          cos(fAng) * (aPortrait.x * 1.35),
          6.5 + abs(aPortrait.y) * 0.72 + sin(uTime * 0.9 + phase) * 2.0,
          sin(fAng) * (aPortrait.x * 1.1)
        );

        // Smooth choreography blend
        vec3 center = mix(pGarden, pVortex, uVortex);
        center = mix(center, pPortrait, uPortrait);
        center = mix(center, pFinale, uFinale);

        // Articulate wing flap around body hinge x = 0
        float flap = sin(uTime * flapSpeed + phase * 5.0) * 1.12;
        // Raise slight resting dihedral
        float angle = (flap + 0.2) * aSide;
        vec3 local = position * scale;
        float wingX = local.x;
        float cs = cos(angle);
        float sn = sin(angle);
        vec3 flapped = vec3(wingX * cs, abs(wingX) * sn, local.z);

        // Gentle heading yaw + pitch
        float yaw = -pAng * (uPortrait + uFinale) + (-vAng) * uVortex + (uTime * 0.5 + phase) * (1.0 - max(uVortex, max(uPortrait, uFinale)));
        float pitch = 0.28 + sin(uTime * 2.0 + phase) * 0.18;

        // Rotate X (pitch)
        float pc = cos(pitch);
        float ps = sin(pitch);
        flapped = vec3(flapped.x, flapped.y * pc - flapped.z * ps, flapped.y * ps + flapped.z * pc);

        // Rotate Y (yaw)
        float yc = cos(yaw);
        float ys = sin(yaw);
        flapped = vec3(flapped.x * yc + flapped.z * ys, flapped.y, -flapped.x * ys + flapped.z * yc);

        // Bob slightly with wingbeat
        center.y += sin(uTime * flapSpeed + phase * 5.0 - 0.8) * 0.12;

        vec4 worldPos = modelMatrix * vec4(center + flapped, 1.0);
        // Approximate wing normal for genuine iridescent Fresnel crystal sheen!
        vec3 wingNormal = normalize(vec3(-sin(angle) * aSide, cos(angle), 0.12));
        vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
        vViewDot = abs(dot(wingNormal, viewDir));

        gl_Position = projectionMatrix * viewMatrix * worldPos;
        vShimmer = 0.88 + 0.36 * sin(uTime * flapSpeed * 0.5 + phase * 3.0) + uBeat * 0.28;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vShimmer;
      varying float vViewDot;
      varying float vPhase;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.08) discard;

        // Crystal-glass Fresnel thin-film rainbow iridescence!
        float fresnel = pow(1.0 - clamp(vViewDot, 0.0, 1.0), 2.1);
        float prismPhase = fresnel * 3.4 + vUv.x * 2.6 + vPhase + uTime * 0.4;
        vec3 prism = 0.55 + 0.45 * cos(prismPhase + vec3(0.0, 2.094, 4.188));

        // Translucent jewel wing base blended with iridescent crystal reflections (crisp color, zero blowout!)
        vec3 base = tex.rgb * mix(vColor, prism, 0.28 + fresnel * 0.30);
        vec3 col = base * (0.94 * vShimmer);

        // Delicate luminous crystal edge highlight & diamond sparkle near wing tips
        float edgeGlow = smoothstep(0.66, 0.98, vUv.x) * 0.22 + fresnel * 0.26;
        col += vec3(0.95, 0.96, 1.0) * edgeGlow;

        float alpha = clamp(tex.a * (0.68 + fresnel * 0.24), 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  group.add(mesh);

  function update(
    time: number,
    beatPulse: number,
    vortexBlend: number,
    portraitBlend: number,
    finaleBlend: number
  ): void {
    mat.uniforms.uTime.value = time;
    mat.uniforms.uBeat.value = beatPulse;
    mat.uniforms.uVortex.value = vortexBlend;
    mat.uniforms.uPortrait.value = portraitBlend;
    mat.uniforms.uFinale.value = finaleBlend;
  }

  function dispose(): void {
    geo.dispose();
    mat.dispose();
  }

  return { group, update, dispose };
}
