import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function makeTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

/**
 * Crisp luminous white daisy (for the iconic glowing heart garden border and meadow accents).
 */
export function createDaisyTexture(size = 256): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Soft outer halo
  const halo = ctx.createRadialGradient(c, c, size * 0.08, c, c, size * 0.49);
  halo.addColorStop(0, 'rgba(255, 250, 232, 0.42)');
  halo.addColorStop(0.55, 'rgba(255, 238, 246, 0.14)');
  halo.addColorStop(1, 'rgba(255, 238, 246, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  const petals = 18;
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? petals : petals;
    const len = layer === 0 ? size * 0.41 : size * 0.36;
    const wid = layer === 0 ? size * 0.068 : size * 0.058;
    const rotOffset = layer === 0 ? 0 : Math.PI / count;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rotOffset;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a);
      const grad = ctx.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, '#fff2df');
      grad.addColorStop(0.28, layer === 0 ? '#f6f0f2' : '#ffffff');
      grad.addColorStop(0.88, layer === 0 ? '#fffdfd' : '#fff8fa');
      grad.addColorStop(1, 'rgba(255,255,255,0.72)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(size * 0.06, 0);
      ctx.bezierCurveTo(len * 0.35, -wid * 1.15, len * 0.85, -wid * 0.9, len, 0);
      ctx.bezierCurveTo(len * 0.85, wid * 0.9, len * 0.35, wid * 1.15, size * 0.06, 0);
      ctx.fill();
      ctx.restore();
    }
  }

  // Sunny warm center
  const centerR = size * 0.13;
  const cg = ctx.createRadialGradient(c - centerR * 0.2, c - centerR * 0.2, 2, c, c, centerR);
  cg.addColorStop(0, '#fff09c');
  cg.addColorStop(0.45, '#ffbe33');
  cg.addColorStop(0.85, '#e87e12');
  cg.addColorStop(1, 'rgba(196, 86, 6, 0.85)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(c, c, centerR, 0, Math.PI * 2);
  ctx.fill();

  // Tiny pollen dots
  for (let i = 0; i < 36; i++) {
    const rad = Math.sqrt(i / 36) * centerR * 0.82;
    const ang = i * 2.39996;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 245, 190, 0.7)' : 'rgba(175, 78, 12, 0.45)';
    ctx.beginPath();
    ctx.arc(c + Math.cos(ang) * rad, c + Math.sin(ang) * rad, size * 0.011, 0, Math.PI * 2);
    ctx.fill();
  }

  return makeTexture(canvas);
}

/**
 * Lush layered painterly Rose texture with rich radial petal shading.
 */
export function createRoseTexture(outerHex: string, midHex: string, coreHex: string, size = 256): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  const halo = ctx.createRadialGradient(c, c, size * 0.1, c, c, size * 0.48);
  halo.addColorStop(0, `${midHex}66`);
  halo.addColorStop(1, `${outerHex}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  const rings = [
    { count: 9, radius: 0.36, petalW: 0.19, petalH: 0.17, color: outerHex, edge: '#fff5f8' },
    { count: 8, radius: 0.27, petalW: 0.17, petalH: 0.15, color: midHex, edge: '#ffe8f0' },
    { count: 7, radius: 0.18, petalW: 0.14, petalH: 0.125, color: midHex, edge: '#fff0d8' },
    { count: 6, radius: 0.10, petalW: 0.10, petalH: 0.095, color: coreHex, edge: '#fff4d6' },
    { count: 4, radius: 0.045, petalW: 0.065, petalH: 0.065, color: coreHex, edge: '#ffffff' },
  ];

  rings.forEach((ring, ri) => {
    for (let i = 0; i < ring.count; i++) {
      const a = (i / ring.count) * Math.PI * 2 + ri * 0.57;
      ctx.save();
      ctx.translate(c + Math.cos(a) * size * ring.radius * 0.42, c + Math.sin(a) * size * ring.radius * 0.42);
      ctx.rotate(a + Math.PI / 2);

      const pw = size * ring.petalW;
      const ph = size * ring.petalH;
      const g = ctx.createRadialGradient(0, ph * 0.25, ph * 0.1, 0, -ph * 0.3, ph * 1.1);
      g.addColorStop(0, coreHex);
      g.addColorStop(0.55, ring.color);
      g.addColorStop(0.92, ring.edge);
      g.addColorStop(1, 'rgba(255,255,255,0.65)');

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, pw, ph, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle rim highlight
      ctx.strokeStyle = 'rgba(255, 250, 246, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, ph * 0.05, pw * 0.92, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      ctx.restore();
    }
  });

  // Glowing golden inner heart
  const inner = ctx.createRadialGradient(c, c, 2, c, c, size * 0.1);
  inner.addColorStop(0, '#fff7cf');
  inner.addColorStop(0.5, '#ffba52');
  inner.addColorStop(1, 'rgba(255, 130, 80, 0)');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.1, 0, Math.PI * 2);
  ctx.fill();

  return makeTexture(canvas);
}

/**
 * Starry Lily / Cosmos blossom texture.
 */
export function createLilyTexture(tipHex: string, baseHex: string, petals = 6, size = 256): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  const halo = ctx.createRadialGradient(c, c, size * 0.06, c, c, size * 0.49);
  halo.addColorStop(0, `${tipHex}55`);
  halo.addColorStop(1, `${tipHex}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(a);
    const len = size * 0.43;
    const wid = size * (petals <= 6 ? 0.145 : 0.11);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, baseHex);
    g.addColorStop(0.55, tipHex);
    g.addColorStop(1, '#fff7fc');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.25, -wid * 1.15, len * 0.72, -wid * 0.9, len, 0);
    ctx.bezierCurveTo(len * 0.72, wid * 0.9, len * 0.25, wid * 1.15, 0, 0);
    ctx.fill();

    // Central vein line
    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size * 0.06, 0);
    ctx.lineTo(len * 0.82, 0);
    ctx.stroke();

    // Delicate speckles
    ctx.fillStyle = 'rgba(130, 20, 66, 0.28)';
    for (let s = 0; s < 5; s++) {
      ctx.beginPath();
      ctx.arc(len * (0.28 + s * 0.085), (s % 2 === 0 ? 1 : -1) * wid * 0.22, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Luminous golden stamen center
  const cg = ctx.createRadialGradient(c, c, 2, c, c, size * 0.11);
  cg.addColorStop(0, '#fffce0');
  cg.addColorStop(0.5, '#ffd04d');
  cg.addColorStop(1, 'rgba(255, 178, 60, 0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.11, 0, Math.PI * 2);
  ctx.fill();

  return makeTexture(canvas);
}

/**
 * Airy Baby's Breath twinkle cluster.
 */
export function createBabysBreathTexture(size = 256): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  const spots = [
    [0, 0, 0.12],
    [-0.22, -0.15, 0.095],
    [0.24, -0.1, 0.09],
    [-0.14, 0.24, 0.095],
    [0.18, 0.22, 0.085],
    [0.03, -0.28, 0.08],
    [-0.31, 0.06, 0.07],
    [0.32, 0.08, 0.075],
  ];

  spots.forEach(([ox, oy, r]) => {
    const px = c + ox * size;
    const py = c + oy * size;
    const rad = r * size;
    const g = ctx.createRadialGradient(px, py, 1, px, py, rad * 1.4);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.42, 'rgba(255, 246, 252, 0.85)');
    g.addColorStop(0.75, 'rgba(255, 230, 246, 0.25)');
    g.addColorStop(1, 'rgba(255, 230, 246, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad * 1.4, 0, Math.PI * 2);
    ctx.fill();
  });

  return makeTexture(canvas);
}

/**
 * Single soft organic floral petal sprite for the floating portrait mosaic & vortex.
 */
export function createPetalSpriteTexture(size = 128): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Subtle luminous rounded floral blossom/petal cluster shape so mosaic reads unmistakably floral
  const g = ctx.createRadialGradient(c, c - size * 0.05, size * 0.04, c, c, size * 0.46);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.45, 'rgba(255, 250, 252, 0.96)');
  g.addColorStop(0.78, 'rgba(255, 240, 246, 0.72)');
  g.addColorStop(1, 'rgba(255, 235, 244, 0)');

  ctx.save();
  ctx.translate(c, c);
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * size * 0.16;
    const py = Math.sin(a) * size * 0.16;
    ctx.moveTo(px + size * 0.22, py);
    ctx.arc(px, py, size * 0.22, 0, Math.PI * 2);
  }
  ctx.fill();

  // Warm soft center highlight
  const core = ctx.createRadialGradient(0, 0, 1, 0, 0, size * 0.18);
  core.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  core.addColorStop(1, 'rgba(255, 244, 232, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return makeTexture(canvas);
}

/**
 * Single elongated cupped rose petal for swirling vortex ribbons & click-to-bloom bursts.
 */
export function createLoosePetalTexture(size = 128): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c);
  const g = ctx.createRadialGradient(-size * 0.06, -size * 0.08, size * 0.04, 0, 0, size * 0.44);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  g.addColorStop(0.55, 'rgba(255, 242, 248, 0.92)');
  g.addColorStop(1, 'rgba(255, 210, 232, 0.08)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.36);
  ctx.bezierCurveTo(-size * 0.38, size * 0.14, -size * 0.34, -size * 0.34, -size * 0.06, -size * 0.36);
  ctx.quadraticCurveTo(0, -size * 0.25, size * 0.06, -size * 0.36);
  ctx.bezierCurveTo(size * 0.34, -size * 0.34, size * 0.38, size * 0.14, 0, size * 0.36);
  ctx.fill();
  ctx.restore();

  return makeTexture(canvas);
}

/**
 * Painted luminous butterfly RIGHT wing (forewing + hindwing) mirrored for left wing via UV/scale.
 */
export function createButterflyWingTexture(size = 256): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  ctx.clearRect(0, 0, size, size);

  // Subtle iridescent white/silver base stained-glass wing so vertex/instance color tints it brilliantly!
  // Anchor body edge at x = 0, y = size * 0.46
  ctx.save();
  const baseGrad = ctx.createRadialGradient(size * 0.12, size * 0.44, 6, size * 0.48, size * 0.48, size * 0.62);
  baseGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  baseGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.9)');
  baseGrad.addColorStop(0.76, 'rgba(240, 240, 255, 0.8)');
  baseGrad.addColorStop(1, 'rgba(255, 255, 255, 0.18)');

  // Forewing
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.moveTo(size * 0.02, size * 0.44);
  ctx.bezierCurveTo(size * 0.12, size * 0.12, size * 0.68, size * 0.02, size * 0.94, size * 0.18);
  ctx.bezierCurveTo(size * 0.98, size * 0.34, size * 0.72, size * 0.56, size * 0.05, size * 0.5);
  ctx.closePath();
  ctx.fill();

  // Hindwing
  ctx.beginPath();
  ctx.moveTo(size * 0.04, size * 0.5);
  ctx.bezierCurveTo(size * 0.48, size * 0.52, size * 0.78, size * 0.68, size * 0.64, size * 0.9);
  ctx.bezierCurveTo(size * 0.48, size * 1.0, size * 0.18, size * 0.92, size * 0.06, size * 0.66);
  ctx.closePath();
  ctx.fill();

  // Delicate luminous dark-gold veining for authentic butterfly silhouette
  ctx.strokeStyle = 'rgba(40, 18, 60, 0.42)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const veins: Array<[number, number, number, number, number, number]> = [
    [0.04, 0.44, 0.4, 0.2, 0.86, 0.22],
    [0.04, 0.45, 0.44, 0.3, 0.9, 0.32],
    [0.04, 0.47, 0.42, 0.38, 0.78, 0.44],
    [0.05, 0.52, 0.34, 0.62, 0.6, 0.78],
    [0.05, 0.54, 0.28, 0.7, 0.45, 0.9],
    [0.05, 0.56, 0.16, 0.74, 0.22, 0.88],
  ];
  for (const [x0, y0, cx, cy, x1, y1] of veins) {
    ctx.beginPath();
    ctx.moveTo(x0 * size, y0 * size);
    ctx.quadraticCurveTo(cx * size, cy * size, x1 * size, y1 * size);
    ctx.stroke();
  }

  // Soft glittering wing edge border
  ctx.strokeStyle = 'rgba(255, 250, 210, 0.85)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(size * 0.7, size * 0.09);
  ctx.quadraticCurveTo(size * 0.95, size * 0.14, size * 0.9, size * 0.32);
  ctx.stroke();

  // Delicate luminous rim spots
  const spots = [
    [0.82, 0.2, 0.025],
    [0.86, 0.28, 0.022],
    [0.77, 0.36, 0.02],
    [0.58, 0.76, 0.023],
    [0.49, 0.85, 0.021],
  ];
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  for (const [sx, sy, sr] of spots) {
    ctx.beginPath();
    ctx.arc(sx * size, sy * size, sr * size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return makeTexture(canvas);
}

/**
 * Soft glowing star / halo texture.
 */
export function createGlowTexture(size = 128): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.18, 'rgba(255, 244, 248, 0.82)');
  g.addColorStop(0.45, 'rgba(255, 200, 232, 0.22)');
  g.addColorStop(1, 'rgba(255, 200, 232, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return makeTexture(canvas);
}

/**
 * High-resolution (1024×1024) procedural GOLDEN CELESTIAL MOON texture:
 * Rich champagne-gold to deep amber-bronze maria seas, sculpted sunlit crater rims,
 * subtle ejecta rays, and organic surface imperfections — never a flat yellow circle!
 */
export function createMoonSurfaceTexture(size = 1024): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);

  // Warm champagne-gold base albedo
  const baseGrad = ctx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#ffe9b8');
  baseGrad.addColorStop(0.35, '#f2ca7e');
  baseGrad.addColorStop(0.72, '#d49a47');
  baseGrad.addColorStop(1, '#a96e2a');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Seeded deterministic PRNG for rich natural lunar geography
  let seed = 10152010;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Large dark-amber lunar maria (seas)
  const maria: Array<[number, number, number, number, number]> = [
    [0.32, 0.34, 0.16, 0.12, 0.36],
    [0.44, 0.28, 0.11, 0.09, 0.32],
    [0.58, 0.42, 0.14, 0.15, 0.34],
    [0.26, 0.56, 0.12, 0.14, 0.28],
    [0.68, 0.62, 0.15, 0.10, 0.30],
    [0.46, 0.66, 0.10, 0.08, 0.26],
    [0.74, 0.30, 0.10, 0.10, 0.28],
    [0.18, 0.28, 0.09, 0.12, 0.24],
    [0.86, 0.50, 0.11, 0.14, 0.28],
  ];
  for (const [mx, my, rx, ry, al] of maria) {
    ctx.save();
    ctx.translate(mx * size, my * size);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, size * 0.01, 0, 0, rx * size);
    g.addColorStop(0, `rgba(112, 66, 22, ${al})`);
    g.addColorStop(0.55, `rgba(136, 82, 28, ${al * 0.68})`);
    g.addColorStop(1, 'rgba(136, 82, 28, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx * size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine organic mottled highland regolith noise
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.008 + rand() * 0.036) * size;
    const bright = rand() > 0.48;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (bright) {
      g.addColorStop(0, `rgba(255, 240, 200, ${0.05 + rand() * 0.09})`);
      g.addColorStop(1, 'rgba(255, 240, 200, 0)');
    } else {
      g.addColorStop(0, `rgba(128, 76, 24, ${0.05 + rand() * 0.09})`);
      g.addColorStop(1, 'rgba(128, 76, 24, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Detailed impact craters with sunlit golden rims & dark shaded inner bowls
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.006 + Math.pow(rand(), 2.2) * 0.048) * size;

    // Bright ejecta ray streaks on largest craters
    if (r > size * 0.028) {
      for (let ray = 0; ray < 9; ray++) {
        const ang = (ray / 9) * Math.PI * 2 + rand() * 0.4;
        const len = r * (2.2 + rand() * 2.4);
        const rg = ctx.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        rg.addColorStop(0, 'rgba(255, 244, 212, 0.22)');
        rg.addColorStop(1, 'rgba(255, 244, 212, 0)');
        ctx.strokeStyle = rg;
        ctx.lineWidth = r * 0.12;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(ang) * r * 0.9, y + Math.sin(ang) * r * 0.9);
        ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        ctx.stroke();
      }
    }

    // Outer raised golden highlight rim (upper-left lit)
    ctx.strokeStyle = 'rgba(255, 240, 196, 0.34)';
    ctx.lineWidth = Math.max(1.2, r * 0.12);
    ctx.beginPath();
    ctx.arc(x - r * 0.06, y - r * 0.06, r, Math.PI * 0.78, Math.PI * 1.92);
    ctx.stroke();

    // Inner shaded bronze bowl
    const cg = ctx.createRadialGradient(x + r * 0.16, y + r * 0.16, r * 0.1, x, y, r * 0.98);
    cg.addColorStop(0, 'rgba(98, 56, 18, 0.38)');
    cg.addColorStop(0.75, 'rgba(132, 82, 30, 0.18)');
    cg.addColorStop(1, 'rgba(255, 224, 155, 0.06)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.96, 0, Math.PI * 2);
    ctx.fill();
  }

  return makeTexture(canvas, true);
}

/**
 * Luminous soft golden atmospheric halo sprite surrounding the 3D Moon sphere.
 */
export function createMoonTexture(size = 512): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  const halo = ctx.createRadialGradient(c, c, size * 0.14, c, c, size * 0.5);
  halo.addColorStop(0, 'rgba(255, 232, 168, 0.68)');
  halo.addColorStop(0.22, 'rgba(255, 196, 98, 0.34)');
  halo.addColorStop(0.52, 'rgba(218, 138, 54, 0.11)');
  halo.addColorStop(0.8, 'rgba(128, 72, 38, 0.03)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.5, 0, Math.PI * 2);
  ctx.fill();

  return makeTexture(canvas);
}

export interface FlowerPalette {
  daisy: THREE.CanvasTexture;
  roseGold: THREE.CanvasTexture;
  rosePink: THREE.CanvasTexture;
  roseMagenta: THREE.CanvasTexture;
  lilyPink: THREE.CanvasTexture;
  lilyCream: THREE.CanvasTexture;
  cosmosViolet: THREE.CanvasTexture;
  forgetMeNot: THREE.CanvasTexture;
  babysBreath: THREE.CanvasTexture;
  petalCluster: THREE.CanvasTexture;
  loosePetal: THREE.CanvasTexture;
  butterflyWing: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
  moon: THREE.CanvasTexture;
}

export function createFlowerPalette(): FlowerPalette {
  return {
    daisy: createDaisyTexture(256),
    roseGold: createRoseTexture('#e58d35', '#ffc65c', '#fff0b8', 256),
    rosePink: createRoseTexture('#df5189', '#ff92be', '#ffd8e8', 256),
    roseMagenta: createRoseTexture('#b3246c', '#ef4f96', '#ffbdd8', 256),
    lilyPink: createLilyTexture('#ff92c0', '#ffdfea', 6, 256),
    lilyCream: createLilyTexture('#ffefc8', '#fffaf0', 6, 256),
    cosmosViolet: createLilyTexture('#b44cff', '#f1b3ff', 8, 256),
    forgetMeNot: createLilyTexture('#5488ff', '#a8d6ff', 5, 256),
    babysBreath: createBabysBreathTexture(256),
    petalCluster: createPetalSpriteTexture(128),
    loosePetal: createLoosePetalTexture(128),
    butterflyWing: createButterflyWingTexture(256),
    glow: createGlowTexture(128),
    moon: createMoonTexture(512),
  };
}
