import * as THREE from 'three';

/**
 * Generates a rich procedural HDR-style studio reflection environment map via PMREMGenerator.
 * Light strips and softboxes are placed so transparent crystal flower petals and butterfly wings
 * catch razor-sharp specular highlights, cool cyan/sapphire facets, warm champagne glints,
 * and rose-magenta rim reflections from every camera angle — with zero external network files.
 */
export function createCrystalEnvironmentMap(renderer: THREE.WebGLRenderer): {
  envMap: THREE.Texture;
  dispose: () => void;
} {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#070414');

  const disposables: Array<{ dispose: () => void }> = [];

  const addLightPanel = (
    w: number,
    h: number,
    colorHex: string,
    intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0]
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  // Large overhead moonlight dome softbox (warm champagne glow from the golden moon!)
  addLightPanel(22, 10, '#ffe8b8', 2.4, [0, 14, 2]);
  // Strong golden moon key light strip (upper right — matches 3D golden moon position!)
  addLightPanel(15, 7, '#ffc65e', 4.1, [14, 10, -8]);
  // Crisp warm champagne highlight strip (upper right front)
  addLightPanel(12, 4.5, '#ffdfb0', 3.4, [12, 9, 10]);
  // Luminous rose-quartz rim softbox (left side)
  addLightPanel(14, 6, '#ff68ad', 2.8, [-14, 6, 4]);
  // Cool sapphire-cyan dispersive fill strip (right-rear — warm gold vs cool cyan contrast!)
  addLightPanel(12, 5.5, '#42d4ff', 3.1, [13, 4, -14]);
  // Deep orchid-violet accent strip (rear left)
  addLightPanel(14, 5, '#a855ff', 2.6, [-12, 8, -12]);
  // Crisp diamond glint pinpoint panels for razor-sharp crystal sparkles
  addLightPanel(2.4, 2.4, '#fff7e0', 5.2, [6, 11, 12]);
  addLightPanel(2.0, 2.0, '#d8f8ff', 4.6, [-8, 12, 9]);
  addLightPanel(2.4, 2.4, '#ffda88', 4.6, [8, 12, -12]);
  // Subtle lower bounce strip so bottom petal curves show rich jewel color instead of going black
  addLightPanel(26, 26, '#48184a', 1.15, [0, -12, 0]);
  // Front-left delicate pearl fill
  addLightPanel(9, 4, '#f8efff', 1.9, [-6, 3, 15]);

  // Soft gradient sphere dome inside envScene for smooth ambient glass shading
  const domeGeo = new THREE.SphereGeometry(28, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float y = vDir.y * 0.5 + 0.5;
        vec3 bot = vec3(0.02, 0.008, 0.04);
        vec3 mid = vec3(0.045, 0.02, 0.09);
        vec3 top = vec3(0.08, 0.06, 0.14);
        vec3 col = mix(bot, mid, smoothstep(0.0, 0.45, y));
        col = mix(col, top, smoothstep(0.45, 1.0, y));
        // Subtle prismatic band across horizon for rainbow crystal sheen
        float band = exp(-pow(vDir.y - 0.12, 2.0) * 18.0);
        col += vec3(0.14, 0.05, 0.16) * band * (0.6 + 0.4 * sin(vDir.x * 5.0));
        col += vec3(0.04, 0.12, 0.18) * band * (0.6 + 0.4 * cos(vDir.z * 5.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);
  disposables.push(domeGeo, domeMat);

  const renderTarget = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  for (const d of disposables) d.dispose();

  return {
    envMap: renderTarget.texture,
    dispose: () => {
      renderTarget.dispose();
    },
  };
}
