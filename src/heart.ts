export interface Point2D {
  x: number;
  z: number;
}

/**
 * Exact parametric heart curve normalized around origin (approx -1..1).
 */
export function heartPoint(t: number): Point2D {
  const s = Math.sin(t);
  const x = 16 * s * s * s;
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  // Flip Y so tip points forward (+Z) when seen from elevated front camera
  return { x: x / 17, z: -y / 17 };
}

/**
 * Seeded deterministic PRNG (Mulberry32) so layouts are balanced and art-directed every load.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth hill height inside the heart garden meadow.
 */
export function gardenHeight(x: number, z: number, scale: number): number {
  const nx = x / scale;
  const nz = z / scale;
  const dist = Math.hypot(nx, nz);
  const mound = Math.max(0, 1 - dist * 0.65) * 0.85;
  const waves =
    Math.sin(nx * 3.1 + nz * 1.4) * 0.22 +
    Math.cos(nz * 3.6 - nx * 1.9) * 0.16 +
    Math.sin((nx + nz) * 5.2) * 0.08;
  return mound + waves;
}

/**
 * Sample a point inside the filled heart shape with optional edge bias.
 */
export function sampleHeartInterior(rng: () => number, scale: number, edgeBias = 0.56): { x: number; z: number; rNorm: number } {
  const t = rng() * Math.PI * 2;
  const r = Math.pow(rng(), edgeBias); // lower edgeBias -> denser near outer petals
  const p = heartPoint(t);
  return {
    x: p.x * r * scale,
    z: p.z * r * scale,
    rNorm: r,
  };
}
