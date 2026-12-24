import * as THREE from 'three';
import type { FlowerPalette } from '../textures';

export interface BurstSystem {
  group: THREE.Group;
  spawn: (origin: THREE.Vector3, count?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

const MAX_BURST = 900;

export function createBurstPetals(palette: FlowerPalette): BurstSystem {
  const group = new THREE.Group();
  const geo = new THREE.BufferGeometry();

  const positions = new Float32Array(MAX_BURST * 3);
  const velocities = new Float32Array(MAX_BURST * 3);
  const colors = new Float32Array(MAX_BURST * 3);
  const lives = new Float32Array(MAX_BURST);
  const maxLives = new Float32Array(MAX_BURST);
  const sizes = new Float32Array(MAX_BURST);

  // Initialize dead offscreen
  for (let i = 0; i < MAX_BURST; i++) {
    positions[i * 3 + 1] = -999;
    lives[i] = 0;
    maxLives[i] = 1;
    sizes[i] = 1;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(lives, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: palette.loosePetal },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aLife;
      attribute float aSize;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vLife;

      void main() {
        vColor = aColor;
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uPixelRatio * 180.0 / max(1.8, -mv.z), 0.0, 34.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vLife;
      void main() {
        if (vLife <= 0.01) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.06) discard;
        gl_FragColor = vec4(tex.rgb * vColor * 1.45, tex.a * vLife);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  const burstColors = [
    new THREE.Color('#ff8ec0'),
    new THREE.Color('#ffd37c'),
    new THREE.Color('#fff5eb'),
    new THREE.Color('#c075ff'),
    new THREE.Color('#5be0ff'),
  ];

  let cursor = 0;

  function spawn(origin: THREE.Vector3, count = 44): void {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const colAttr = geo.attributes.aColor as THREE.BufferAttribute;
    const lifeAttr = geo.attributes.aLife as THREE.BufferAttribute;
    const sizeAttr = geo.attributes.aSize as THREE.BufferAttribute;

    for (let i = 0; i < count; i++) {
      const idx = cursor % MAX_BURST;
      cursor++;

      posAttr.setXYZ(idx, origin.x, origin.y, origin.z);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.85;
      const spd = 2.0 + Math.random() * 5.8;
      velocities[idx * 3] = Math.cos(theta) * Math.sin(phi) * spd;
      velocities[idx * 3 + 1] = Math.cos(phi) * spd + 1.8;
      velocities[idx * 3 + 2] = Math.sin(theta) * Math.sin(phi) * spd;

      const c = burstColors[Math.floor(Math.random() * burstColors.length)];
      colAttr.setXYZ(idx, c.r, c.g, c.b);

      const ml = 1.6 + Math.random() * 1.6;
      maxLives[idx] = ml;
      lives[idx] = ml;
      lifeAttr.setX(idx, 1.0);
      sizeAttr.setX(idx, 0.32 + Math.random() * 0.5);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  function update(dt: number): void {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const lifeAttr = geo.attributes.aLife as THREE.BufferAttribute;
    let dirty = false;

    for (let i = 0; i < MAX_BURST; i++) {
      if (lives[i] <= 0) continue;
      dirty = true;
      lives[i] -= dt;
      const i3 = i * 3;
      velocities[i3] *= 0.985;
      velocities[i3 + 1] -= 1.35 * dt; // soft petal float gravity
      velocities[i3 + 2] *= 0.985;

      const x = posAttr.getX(i) + velocities[i3] * dt;
      const y = posAttr.getY(i) + velocities[i3 + 1] * dt;
      const z = posAttr.getZ(i) + velocities[i3 + 2] * dt;
      posAttr.setXYZ(i, x, y, z);

      lifeAttr.setX(i, Math.max(0, lives[i] / maxLives[i]));
    }

    if (dirty) {
      posAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
    }
    mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  function dispose(): void {
    geo.dispose();
    mat.dispose();
  }

  return { group, spawn, update, dispose };
}
