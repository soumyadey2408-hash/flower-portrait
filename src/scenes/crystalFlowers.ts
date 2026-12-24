import * as THREE from 'three';

export type CrystalVariety = 'rose' | 'tulip' | 'lily' | 'sakura' | 'orchid' | 'daisy';

/**
 * Merges an array of BufferGeometries into one compact geometry with position, normal, uv.
 */
function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;

  for (const g of geometries) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of geometries) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;

    positions.set(pos.array as Float32Array, vOffset * 3);
    if (norm) normals.set(norm.array as Float32Array, vOffset * 3);
    if (uv) uvs.set(uv.array as Float32Array, vOffset * 2);

    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) {
        indices[iOffset + i] = idx[i] + vOffset;
      }
      iOffset += idx.length;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += pos.count;
    }

    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Generates a delicate procedural botanical radial-vein normal map + roughness map
 * so close-up crystal petals catch crisp organic glass refraction & micro-facets.
 */
let cachedVeinNormal: THREE.CanvasTexture | null = null;
let cachedVeinRoughness: THREE.CanvasTexture | null = null;

function getPetalMicroMaps(): { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  if (cachedVeinNormal && cachedVeinRoughness) {
    return { normalMap: cachedVeinNormal, roughnessMap: cachedVeinRoughness };
  }

  const size = 512;
  const hData = new Float32Array(size * size);

  // Sculpted height field: central midrib + curved radial botanical veins + subtle crystal polish
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1); // 0 base -> 1 tip
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const su = u * 2 - 1; // -1..+1 across petal width

      // Subtle central midrib ridge fading toward tip
      const midrib = Math.exp(-su * su * 36.0) * (1.0 - v * 0.55) * 0.52;
      // Sweeping outward botanical veins curving naturally with petal growth
      const veinCoord = (Math.abs(su) * 18.0 - Math.pow(v, 0.72) * 11.5);
      const veins = Math.pow(Math.abs(Math.sin(veinCoord * Math.PI * 0.5)), 2.2) * 0.34 * (1.0 - Math.abs(su) * 0.25);
      // Secondary fine crystal striations
      const micro = Math.sin((su * 34.0 + v * 6.0) * 1.1) * 0.06;
      // Delicate beveled margin groove near petal edge
      const rim = Math.exp(-Math.pow((Math.abs(su) - 0.90) * 12.0, 2.0)) * 0.24;

      hData[y * size + x] = midrib + veins + micro + rim;
    }
  }

  // Convert height field into tangent-space normal map
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  // Paired roughness map: glass grooves slightly satin, crests mirror-bright!
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(size - 1, x + 1);

      const dx = (hData[y * size + xp] - hData[y * size + xm]) * strength;
      const dy = (hData[yp * size + x] - hData[ym * size + x]) * strength;
      const len = Math.hypot(dx, dy, 1.0);
      const nx = -dx / len;
      const ny = -dy / len;
      const nz = 1.0 / len;

      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      // Mirror polish on ridges (low roughness ~18), subtle frosted glow in grooves (~58)
      const h = Math.max(0, Math.min(1, hData[y * size + x]));
      const rv = Math.round(22 + (1.0 - h) * 34);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  cachedVeinNormal = new THREE.CanvasTexture(nCanvas);
  cachedVeinNormal.needsUpdate = true;
  cachedVeinRoughness = new THREE.CanvasTexture(rCanvas);
  cachedVeinRoughness.needsUpdate = true;

  return { normalMap: cachedVeinNormal, roughnessMap: cachedVeinRoughness };
}

interface PetalShapeParams {
  length: number;
  width: number;
  cup: number;        // bowl depth across width
  arch: number;       // outward longitudinal sweep
  tipCurl: number;    // delicate recurved lip at tip
  thickness?: number; // real physical glass wall thickness!
  flute?: number;     // longitudinal crystal scallop ribs
  notch?: number;     // sakura heart notch
  pointy?: number;    // sharpness of tip
  baseNarrow?: number;// narrow base claw (orchid/tulip/rose)
  segsU?: number;
  segsV?: number;
}

/**
 * Generates a CLOSED, SOLID, DOUBLE-WALLED 3D CRYSTAL PETAL with real glass thickness
 * AND a crisp stitched beveled rim edge — catching sharp diamond-cut reflections along
 * every edge while eliminating paper-thin sheet mushiness!
 */
function buildSolidCrystalPetal(p: PetalShapeParams): THREE.BufferGeometry {
  const segsU = p.segsU ?? 6;
  const segsV = p.segsV ?? 7;
  const baseThick = p.thickness ?? 0.036;
  const fluteAmt = p.flute ?? 0.02;
  const row = segsU + 1;

  // Store front & back points for clean separate face normals + beveled rim normals
  const frontPos: THREE.Vector3[] = [];
  const backPos: THREE.Vector3[] = [];
  const faceUv: Array<[number, number]> = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV; // 0 base -> 1 tip
    const pointy = p.pointy ?? 0.72;
    const baseNarrow = p.baseNarrow ?? 0.14;
    const rawProfile = Math.sin(Math.pow(v, 0.58) * Math.PI) * Math.pow(1 - v * 0.24, Math.max(0.05, pointy - 0.5));
    const widthProfile = Math.max(v < 0.15 ? baseNarrow : 0.05, rawProfile);
    const halfW = p.width * 0.5 * widthProfile;

    // Physical glass thickness tapers gracefully from sturdy base to delicate crystalline edge
    const tLong = 1.0 - Math.pow(v, 1.35) * 0.68;

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const su = u * 2 - 1; // -1..+1 across width

      // Subtle sakura heart-tip notch
      let notchDip = 0;
      if (p.notch && v > 0.74) {
        notchDip = p.notch * Math.exp(-su * su * 10.0) * ((v - 0.74) / 0.26);
      }

      const x = su * halfW;
      const yBase = v * p.length * (1.0 - notchDip * 0.28);

      // Transverse bowl cupping + delicate fluted glass ribs
      const cupZ = (1 - su * su) * p.cup * Math.sin(Math.pow(v, 0.85) * Math.PI);
      const fluteZ = Math.cos(su * Math.PI * 2.0) * fluteAmt * Math.sin(v * Math.PI);
      const archZ = Math.pow(v, 1.5) * p.arch + Math.pow(Math.max(0, v - 0.52) / 0.48, 2.0) * p.tipCurl;
      const y = yBase - Math.pow(Math.max(0, v - 0.62) / 0.38, 2.0) * Math.max(0, p.tipCurl) * 0.36;
      const zCenter = archZ - cupZ + fluteZ;

      // Cross-sectional lenticular crown thickness (thickest at midrib, crisp bevel near left/right edges)
      const tCross = 0.42 + 0.58 * Math.sqrt(Math.max(0, 1 - su * su));
      const halfT = baseThick * 0.5 * tLong * tCross;

      frontPos.push(new THREE.Vector3(x, y, zCenter + halfT));
      backPos.push(new THREE.Vector3(x, y, zCenter - halfT));
      faceUv.push([u, v]);
    }
  }

  // Build front surface shell
  const frontGeo = new THREE.BufferGeometry();
  const fVerts = new Float32Array(frontPos.length * 3);
  const fUvs = new Float32Array(frontPos.length * 2);
  const fIdx: number[] = [];
  for (let i = 0; i < frontPos.length; i++) {
    fVerts[i * 3] = frontPos[i].x;
    fVerts[i * 3 + 1] = frontPos[i].y;
    fVerts[i * 3 + 2] = frontPos[i].z;
    fUvs[i * 2] = faceUv[i][0];
    fUvs[i * 2 + 1] = faceUv[i][1];
  }
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      fIdx.push(a, b, d, a, d, c);
    }
  }
  frontGeo.setAttribute('position', new THREE.BufferAttribute(fVerts, 3));
  frontGeo.setAttribute('uv', new THREE.BufferAttribute(fUvs, 2));
  frontGeo.setIndex(fIdx);
  frontGeo.computeVertexNormals();

  // Build back surface shell (reversed winding for outward normals!)
  const backGeo = new THREE.BufferGeometry();
  const bVerts = new Float32Array(backPos.length * 3);
  const bUvs = new Float32Array(backPos.length * 2);
  const bIdx: number[] = [];
  for (let i = 0; i < backPos.length; i++) {
    bVerts[i * 3] = backPos[i].x;
    bVerts[i * 3 + 1] = backPos[i].y;
    bVerts[i * 3 + 2] = backPos[i].z;
    bUvs[i * 2] = faceUv[i][0];
    bUvs[i * 2 + 1] = faceUv[i][1];
  }
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      bIdx.push(a, d, b, a, c, d);
    }
  }
  backGeo.setAttribute('position', new THREE.BufferAttribute(bVerts, 3));
  backGeo.setAttribute('uv', new THREE.BufferAttribute(bUvs, 2));
  backGeo.setIndex(bIdx);
  backGeo.computeVertexNormals();

  // Build separate crisp BEVELED GLASS RIM strip around left, tip, right, and base edges!
  // Separate vertex normals create RAZOR-SHARP crystal edge highlights!
  const rVerts: number[] = [];
  const rUvs: number[] = [];
  const rIdx: number[] = [];
  const addRimQuad = (aIdx: number, bIdxEdge: number, uvV: number) => {
    const baseV = rVerts.length / 3;
    const pf0 = frontPos[aIdx];
    const pf1 = frontPos[bIdxEdge];
    const pb0 = backPos[aIdx];
    const pb1 = backPos[bIdxEdge];
    rVerts.push(
      pf0.x, pf0.y, pf0.z,
      pf1.x, pf1.y, pf1.z,
      pb1.x, pb1.y, pb1.z,
      pb0.x, pb0.y, pb0.z
    );
    rUvs.push(0.96, uvV, 0.98, uvV, 0.98, uvV, 0.96, uvV);
    rIdx.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
  };

  // Left rim edge (iu = 0, going up)
  for (let iv = 0; iv < segsV; iv++) {
    addRimQuad((iv + 1) * row, iv * row, iv / segsV);
  }
  // Tip rim edge (iv = segsV, going left -> right)
  for (let iu = 0; iu < segsU; iu++) {
    addRimQuad(segsV * row + iu, segsV * row + iu + 1, 1.0);
  }
  // Right rim edge (iu = segsU, going down)
  for (let iv = segsV; iv > 0; iv--) {
    addRimQuad((iv - 1) * row + segsU, iv * row + segsU, iv / segsV);
  }

  const rimGeo = new THREE.BufferGeometry();
  rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
  rimGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
  rimGeo.setIndex(rIdx);
  rimGeo.computeVertexNormals();

  return mergeSimpleGeometries([frontGeo, backGeo, rimGeo]);
}

function addPetalInstance(
  parts: THREE.BufferGeometry[],
  petalParams: PetalShapeParams,
  rotYAngle: number,
  radius: number,
  yOffset: number,
  tiltX: number,
  rollZ = 0,
  scaleX = 1,
  scaleY = 1
): void {
  const petal = buildSolidCrystalPetal(petalParams);
  if (scaleX !== 1 || scaleY !== 1) petal.scale(scaleX, scaleY, 1);
  const m = new THREE.Matrix4()
    .multiply(new THREE.Matrix4().makeRotationY(rotYAngle))
    .multiply(new THREE.Matrix4().makeTranslation(0, yOffset, radius))
    .multiply(new THREE.Matrix4().makeRotationZ(rollZ))
    .multiply(new THREE.Matrix4().makeRotationX(tiltX));
  petal.applyMatrix4(m);
  parts.push(petal);
}

function addRing(
  parts: THREE.BufferGeometry[],
  count: number,
  tiltX: number,
  radius: number,
  yOffset: number,
  rotOffset: number,
  petalParams: PetalShapeParams
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rotOffset;
    addPetalInstance(parts, petalParams, a, radius, yOffset, tiltX);
  }
}

/**
 * Adds slender sculpted crystal stamen filaments curving delicately inside a lily or sakura!
 */
function addStamenCrown(
  parts: THREE.BufferGeometry[],
  count: number,
  height: number,
  spread: number,
  baseY: number
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, baseY, 0),
      new THREE.Vector3(Math.cos(a) * spread * 0.42, baseY + height * 0.62, Math.sin(a) * spread * 0.42),
      new THREE.Vector3(Math.cos(a) * spread, baseY + height, Math.sin(a) * spread),
    ]);
    const tube = new THREE.TubeGeometry(curve, 6, 0.018, 5, false);
    const tip = new THREE.OctahedronGeometry(0.042, 0);
    tip.translate(Math.cos(a) * spread, baseY + height, Math.sin(a) * spread);
    parts.push(tube, tip);
  }
}

/**
 * 1. CRYSTAL ROSE — 22 thick, curved, golden-angle (137.5°) spiral petals forming
 *    an unmistakable, luxury layered rose bud opening into sweeping outer guard petals!
 */
export function createCrystalRoseGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const goldenAngle = 2.3999632;
  const total = 22;

  for (let i = 0; i < total; i++) {
    const t = i / (total - 1); // 0 tight inner bud -> 1 outer sweeping guard petal
    const angle = i * goldenAngle;
    const radius = 0.025 + Math.pow(t, 0.85) * 0.165;
    const yOffset = 0.12 - t * 0.14;
    const tiltX = 0.14 + Math.pow(t, 0.92) * 1.06;

    addPetalInstance(
      parts,
      {
        length: 0.34 + t * 0.56,
        width: 0.28 + t * 0.48,
        cup: 0.14 + (1 - t * 0.35) * 0.06,
        arch: 0.04 + t * 0.22,
        tipCurl: 0.08 + t * 0.24,
        thickness: 0.026 + t * 0.016,
        flute: 0.012,
        baseNarrow: 0.22,
        segsU: 5,
        segsV: 6,
      },
      angle,
      radius,
      yOffset,
      tiltX
    );
  }
  return mergeSimpleGeometries(parts);
}

/**
 * 2. CRYSTAL TULIP — Tall, sculptural chalice of 6 deeply curved thick glass petals
 *    in alternating inner & outer overlapping tiers with sleek inward-kissed rims!
 */
export function createCrystalTulipGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Inner upright cupped chalice (3 thick broad petals)
  addRing(parts, 3, 0.15, 0.065, 0.03, 0.0, {
    length: 0.98, width: 0.62, cup: 0.26, arch: 0.07, tipCurl: -0.09,
    thickness: 0.044, flute: 0.022, pointy: 0.82, baseNarrow: 0.24, segsU: 6, segsV: 7,
  });
  // Outer embracing staggered tier (3 slightly taller curved petals)
  addRing(parts, 3, 0.26, 0.115, 0.0, Math.PI / 3, {
    length: 1.06, width: 0.66, cup: 0.28, arch: 0.13, tipCurl: -0.06,
    thickness: 0.046, flute: 0.024, pointy: 0.78, baseNarrow: 0.26, segsU: 6, segsV: 7,
  });
  // Delicate sculpted crystal calyx collar at the base
  const calyx = new THREE.CylinderGeometry(0.16, 0.07, 0.14, 12);
  calyx.translate(0, -0.05, 0);
  parts.push(calyx);

  return mergeSimpleGeometries(parts);
}

/**
 * 3. CRYSTAL LILY — Graceful trumpet of 6 elongated, strongly recurved, pointed
 *    ribbed crystal petals plus 6 delicate sculpted curved stamens!
 */
export function createCrystalLilyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Inner 3 pointed trumpet petals
  addRing(parts, 3, 0.72, 0.06, 0.04, 0.0, {
    length: 1.16, width: 0.44, cup: 0.12, arch: 0.30, tipCurl: 0.42,
    thickness: 0.034, flute: 0.032, pointy: 1.38, baseNarrow: 0.18, segsU: 5, segsV: 7,
  });
  // Outer 3 slightly wider sweeping star petals
  addRing(parts, 3, 0.88, 0.085, 0.02, Math.PI / 3, {
    length: 1.12, width: 0.48, cup: 0.13, arch: 0.34, tipCurl: 0.38,
    thickness: 0.036, flute: 0.034, pointy: 1.32, baseNarrow: 0.18, segsU: 5, segsV: 7,
  });
  // Sculpted curved stamen filaments
  addStamenCrown(parts, 6, 0.56, 0.26, 0.04);

  return mergeSimpleGeometries(parts);
}

/**
 * 4. CRYSTAL CHERRY BLOSSOM (SAKURA) — 5 delicate notched thick glass petals
 *    + petite inner petal ruffle + slender radiating stamen ring!
 */
export function createCrystalSakuraGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addRing(parts, 5, 1.06, 0.055, 0.02, 0.0, {
    length: 0.86, width: 0.62, cup: 0.09, arch: 0.15, tipCurl: 0.08,
    thickness: 0.032, flute: 0.018, notch: 0.92, baseNarrow: 0.16, segsU: 6, segsV: 6,
  });
  addRing(parts, 5, 0.72, 0.035, 0.06, Math.PI / 5, {
    length: 0.46, width: 0.34, cup: 0.08, arch: 0.09, tipCurl: 0.05,
    thickness: 0.024, flute: 0.014, notch: 0.82, baseNarrow: 0.16, segsU: 5, segsV: 5,
  });
  addStamenCrown(parts, 8, 0.36, 0.20, 0.04);

  return mergeSimpleGeometries(parts);
}

/**
 * 5. CRYSTAL ORCHID (PHALAENOPSIS) — Intricate bilaterally symmetric sculpture:
 *    1 tall dorsal sepal, 2 lower lateral sepals, 2 broad swept-back butterfly-wing petals,
 *    and a fluted sculpted 3-lobed central labellum (lip)!
 */
export function createCrystalOrchidGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tall dorsal sepal (12 o'clock)
  addPetalInstance(parts, {
    length: 0.78, width: 0.46, cup: 0.08, arch: 0.12, tipCurl: 0.08,
    thickness: 0.034, flute: 0.02, pointy: 0.95, baseNarrow: 0.22, segsU: 5, segsV: 6,
  }, 0.0, 0.05, 0.02, 1.02);

  // Two lower lateral sepals (5 & 7 o'clock)
  addPetalInstance(parts, {
    length: 0.72, width: 0.42, cup: 0.09, arch: 0.14, tipCurl: 0.10,
    thickness: 0.034, flute: 0.02, pointy: 1.05, baseNarrow: 0.22, segsU: 5, segsV: 6,
  }, Math.PI * 0.78, 0.05, 0.01, 1.08);
  addPetalInstance(parts, {
    length: 0.72, width: 0.42, cup: 0.09, arch: 0.14, tipCurl: 0.10,
    thickness: 0.034, flute: 0.02, pointy: 1.05, baseNarrow: 0.22, segsU: 5, segsV: 6,
  }, -Math.PI * 0.78, 0.05, 0.01, 1.08);

  // Two broad, gracefully sweeping lateral wing petals (3 & 9 o'clock — iconic moth orchid silhouette!)
  addPetalInstance(parts, {
    length: 0.96, width: 0.78, cup: 0.12, arch: 0.16, tipCurl: 0.08,
    thickness: 0.038, flute: 0.026, pointy: 0.62, baseNarrow: 0.18, segsU: 6, segsV: 6,
  }, Math.PI * 0.44, 0.06, 0.05, 1.18, -0.14);
  addPetalInstance(parts, {
    length: 0.96, width: 0.78, cup: 0.12, arch: 0.16, tipCurl: 0.08,
    thickness: 0.038, flute: 0.026, pointy: 0.62, baseNarrow: 0.18, segsU: 6, segsV: 6,
  }, -Math.PI * 0.44, 0.06, 0.05, 1.18, 0.14);

  // Sculpted fluted inner labellum (central lip — projects forward!)
  addPetalInstance(parts, {
    length: 0.44, width: 0.34, cup: -0.16, arch: 0.24, tipCurl: 0.22,
    thickness: 0.036, flute: 0.03, pointy: 1.15, baseNarrow: 0.26, segsU: 5, segsV: 5,
  }, Math.PI, 0.04, 0.12, 0.52);

  // Two side crest lobes flanking the lip
  addPetalInstance(parts, {
    length: 0.30, width: 0.22, cup: 0.10, arch: 0.06, tipCurl: 0.04,
    thickness: 0.028, flute: 0.014, pointy: 0.9, baseNarrow: 0.3, segsU: 4, segsV: 4,
  }, Math.PI * 0.72, 0.03, 0.14, 0.42);
  addPetalInstance(parts, {
    length: 0.30, width: 0.22, cup: 0.10, arch: 0.06, tipCurl: 0.04,
    thickness: 0.028, flute: 0.014, pointy: 0.9, baseNarrow: 0.3, segsU: 4, segsV: 4,
  }, -Math.PI * 0.72, 0.03, 0.14, 0.42);

  return mergeSimpleGeometries(parts);
}

/**
 * 6. CRYSTAL DAISY — Sculpted double-tier ring of 18 thick tapered crystal ray petals
 *    bordering the iconic heart garden silhouette!
 */
export function createCrystalDaisyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addRing(parts, 10, 1.32, 0.14, 0.0, 0.0, {
    length: 0.76, width: 0.19, cup: 0.055, arch: 0.08, tipCurl: 0.10,
    thickness: 0.028, flute: 0.015, pointy: 1.12, baseNarrow: 0.34, segsU: 3, segsV: 5,
  });
  addRing(parts, 8, 1.14, 0.12, 0.035, Math.PI / 8, {
    length: 0.64, width: 0.17, cup: 0.05, arch: 0.06, tipCurl: 0.08,
    thickness: 0.026, flute: 0.014, pointy: 1.08, baseNarrow: 0.32, segsU: 3, segsV: 5,
  });
  return mergeSimpleGeometries(parts);
}

/**
 * Faceted crystal jewel core / pearl center geometry.
 */
export function createCrystalCoreGeometry(): THREE.BufferGeometry {
  return new THREE.OctahedronGeometry(0.17, 1);
}

export interface CrystalMaterialOptions {
  baseColor: string;
  emissiveColor?: string;
  opacity?: number;
  iridescence?: number;
  roughness?: number;
  envMapIntensity?: number;
  isBorder?: boolean;
  /** Enables garden beat ripple / wind / vortex lift shader hooks */
  enableGardenMotion?: boolean;
}

export interface CrystalShaderUniforms {
  uTime: { value: number };
  uBeat: { value: number };
  uRippleTime: { value: number };
  uRippleStrength: { value: number };
  uLift: { value: number };
}

/**
 * Physically based handcrafted crystal glass MeshPhysicalMaterial:
 * - Closed solid thick geometry -> FrontSide + depthWrite:true so every overlapping whorl/petal
 *   separates with RAZOR-SHARP 3D clarity (zero mushy blurred blending!)
 * - Procedural radial botanical vein normalMap & roughnessMap for organic glass refraction!
 * - Tuned to PRESERVE the exact existing scene brightness, exposure, bloom & color grading!
 */
export function createCrystalPetalMaterial(opts: CrystalMaterialOptions): {
  material: THREE.MeshPhysicalMaterial;
  uniforms: CrystalShaderUniforms;
} {
  const uniforms: CrystalShaderUniforms = {
    uTime: { value: 0 },
    uBeat: { value: 0 },
    uRippleTime: { value: -10 },
    uRippleStrength: { value: 0 },
    uLift: { value: 0 },
  };

  const { normalMap, roughnessMap } = getPetalMicroMaps();
  const baseCol = new THREE.Color(opts.baseColor);

  const material = new THREE.MeshPhysicalMaterial({
    color: baseCol,
    emissive: new THREE.Color(opts.emissiveColor ?? opts.baseColor),
    emissiveIntensity: opts.isBorder ? 0.10 : 0.055,
    metalness: 0.09,
    roughness: opts.roughness ?? 0.075,
    roughnessMap,
    normalMap,
    normalScale: new THREE.Vector2(0.46, 0.46),
    transparent: true,
    opacity: opts.opacity ?? 0.88,
    thickness: 0.54,
    attenuationColor: baseCol,
    attenuationDistance: 1.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    ior: 1.58,
    reflectivity: 1.0,
    iridescence: opts.iridescence ?? 0.92,
    iridescenceIOR: 1.44,
    iridescenceThicknessRange: [210, 540],
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#fff7e8'),
    envMapIntensity: (opts.envMapIntensity ?? 1.28) + 0.18,
    side: THREE.FrontSide,
    depthWrite: true,
  });

  const enableMotion = opts.enableGardenMotion ?? false;
  const isBorder = opts.isBorder ?? false;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBeat = uniforms.uBeat;
    shader.uniforms.uRippleTime = uniforms.uRippleTime;
    shader.uniforms.uRippleStrength = uniforms.uRippleStrength;
    shader.uniforms.uLift = uniforms.uLift;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uBeat;
        uniform float uRippleTime;
        uniform float uRippleStrength;
        uniform float uLift;
        varying float vPetalV;
        varying float vPetalU;
        varying float vRippleGlow;
        varying vec3 vWorldPosCustom;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vPetalU = uv.x;
        vPetalV = uv.y;
        vRippleGlow = 0.0;

        ${enableMotion ? /* glsl */ `
        // Gentle petal breathing synced delicately to music
        float breath = sin(uTime * 1.4 + uv.y * 2.5) * 0.025 + uBeat * 0.04;
        transformed *= (1.0 + breath * uv.y);

        #ifdef USE_INSTANCING
          vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float phase = instOrigin.x * 0.27 + instOrigin.z * 0.31;
          float dist = length(instOrigin.xz);

          // Wind sway across the crystal meadow
          transformed.x += sin(uTime * 1.1 + phase) * 0.055 * uv.y;

          // Concentric beat ripple radiating outward from heart center
          float age = uTime - uRippleTime;
          if (age > 0.0 && age < 3.8) {
            float wavePos = age * 9.5;
            float wave = exp(-pow(dist - wavePos, 2.0) * 0.22) * (1.0 - age / 3.8) * uRippleStrength;
            transformed.y += wave * 0.65;
            vRippleGlow = wave;
          }

          // Smooth spiral lift shimmer during vortex transition
          float l = smoothstep(0.0, 1.0, uLift);
          if (l > 0.001) {
            transformed.y += l * (1.5 + fract(phase * 3.1) * 3.5);
            transformed *= (1.0 - l * 0.45);
          }
        #endif
        ` : ''}
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vWorldPosCustom = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWorldPosCustom = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uBeat;
        varying float vPetalV;
        varying float vPetalU;
        varying float vRippleGlow;
        varying vec3 vWorldPosCustom;
        `
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        // Exact view-space Fresnel prismatic rim + sharp beveled crystal edge catchlight!
        vec3 nNorm = normalize(normal);
        vec3 viewDirCustom = normalize(vViewPosition);
        float ndv = abs(dot(nNorm, viewDirCustom));
        float fresnel = pow(1.0 - ndv, 2.35);

        // Beveled rim vertices carry UV.x in [0.95..0.99] -> crisp diamond facet glint!
        float isBevel = smoothstep(0.92, 0.97, vPetalU);

        // Curated pink, lavender, icy-blue & cyan crystal reflection palette (never garish neon!)
        float phase = fract((fresnel * 0.9 + vPetalV * 0.45 + dot(vWorldPosCustom.xz, vec2(0.05, 0.04)) + uTime * 0.06));
        vec3 cPink = vec3(1.00, 0.62, 0.83);
        vec3 cLav  = vec3(0.79, 0.62, 1.00);
        vec3 cIce  = vec3(0.58, 0.86, 1.00);
        vec3 cCyan = vec3(0.45, 0.94, 1.00);
        vec3 prism = phase < 0.25
          ? mix(cPink, cLav, phase * 4.0)
          : phase < 0.5
          ? mix(cLav, cIce, (phase - 0.25) * 4.0)
          : phase < 0.75
          ? mix(cIce, cCyan, (phase - 0.5) * 4.0)
          : mix(cCyan, cPink, (phase - 0.75) * 4.0);

        // Gentle internal light scattering (subsurface glow radiating softly from the base through the petal!)
        float sssCore = (1.0 - smoothstep(0.02, 0.72, vPetalV)) * (0.45 + 0.55 * ndv);
        float sssBody = exp(-pow((vPetalV - 0.34) * 2.3, 2.0)) * (0.35 + 0.65 * pow(ndv, 1.3));
        vec3 scatterCol = mix(gl_FragColor.rgb + vec3(0.18, 0.08, 0.16), prism, 0.42);
        gl_FragColor.rgb += scatterCol * (sssCore * 0.19 + sssBody * 0.11);

        // Subtle delicate luminous glow around individual crystal petal edges & sharp bevel facets
        float rimBoost = ${isBorder ? '0.62' : '0.48'};
        float tipGlow = smoothstep(0.72, 1.0, vPetalV) * ${isBorder ? '0.20' : '0.13'};
        float edgeGlow = fresnel * 0.52 + isBevel * 0.46;
        gl_FragColor.rgb += prism * edgeGlow * rimBoost;

        // Crisp specular diamond glint + subtle warm golden moonlight rim catch from upper-right moon!
        vec3 moonDir = normalize(vec3(0.42, 0.46, -0.78));
        float moonRim = pow(max(0.0, dot(nNorm, moonDir)), 2.2) * (0.45 + 0.55 * fresnel);
        gl_FragColor.rgb += vec3(1.00, 0.80, 0.42) * moonRim * 0.24;

        float glint = isBevel * pow(1.0 - ndv * 0.7, 2.0) * 0.34 + pow(fresnel, 4.0) * 0.22;
        gl_FragColor.rgb += vec3(0.96, 0.96, 1.0) * (tipGlow + glint + vRippleGlow * 0.34);
        gl_FragColor.rgb += vec3(1.0, 0.76, 0.84) * (uBeat * 0.06);

        // Keep glass transparency & individual petal depth crisply readable
        gl_FragColor.a = clamp(gl_FragColor.a + fresnel * 0.16 + isBevel * 0.18, 0.0, 0.97);

        #include <dithering_fragment>
        `
      );
  };

  material.customProgramCacheKey = () => `crystal-solid-petal-${enableMotion ? 'm' : 's'}-${isBorder ? 'b' : 'i'}`;

  return { material, uniforms };
}

/**
 * Glowing faceted inner crystal core / stamen jewel material.
 */
export function createCrystalCoreMaterial(colorHex: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.22,
  });
}
