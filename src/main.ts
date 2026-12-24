import './styles.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { RomanticAudioEngine } from './audio';
import { createFlowerPalette } from './textures';
import { createCrystalEnvironmentMap } from './envMap';
import { createMidnightSky } from './scenes/sky';
import { createHeartGarden } from './scenes/heartGarden';
import { createButterflySwarm } from './scenes/butterflies';
import { createPetalPortrait } from './scenes/petalPortrait';
import { createBurstPetals } from './scenes/burstPetals';
import { createVolumetricAtmosphere } from './scenes/volumetrics';

type ChapterKey = 'garden' | 'vortex' | 'portrait' | 'finale';

interface TimelineState {
  storyTime: number;
  autoPlay: boolean;
  chapter: ChapterKey;
  morph: number;
  vortexBlend: number;
  portraitBlend: number;
  finaleBlend: number;
  gardenLift: number;
}

const STORY_DURATION = 38.0;

// Chapter anchors along the 38s cinematic journey
const CHAPTER_TIMES: Record<ChapterKey, number> = {
  garden: 1.5,
  vortex: 11.8,
  portrait: 20.5,
  finale: 32.5,
};

interface CaptionCue {
  start: number;
  end: number;
  eyebrow: string;
  text: string;
}

const CAPTION_CUES: CaptionCue[] = [
  { start: 0.4, end: 5.5, eyebrow: 'Chapter I', text: 'You said you wanted flowers…' },
  { start: 5.8, end: 10.6, eyebrow: '', text: 'so I sculpted an entire garden in crystal for you.' },
  { start: 11.2, end: 15.8, eyebrow: 'Chapter II', text: 'Then every petal began to rise toward you.' },
  { start: 16.6, end: 22.0, eyebrow: 'Chapter III', text: 'every flower led me to you' },
  { start: 22.5, end: 27.8, eyebrow: '', text: 'your smile is my favorite garden' },
  { start: 28.3, end: 31.6, eyebrow: '', text: 'from your very first bloom, to forever.' },
  { start: 32.2, end: 37.6, eyebrow: 'Always Yours', text: 'I turned an entire garden into you.' },
];

// Delicate optical lens chromatic dispersion ONLY near outer edges (portrait center stays 100% crisp!)
const OpticalEdgePass = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 0.0022 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      // Zero dispersion across the center portrait, delicate prism fringe only at screen corners!
      vec2 shift = centered * uStrength * smoothstep(0.08, 0.5, r2);
      float r = texture2D(tDiffuse, vUv + shift).r;
      vec4 base = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, vUv - shift).b;
      gl_FragColor = vec4(r, base.g, b, base.a);
    }
  `,
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function getChapterForTime(t: number): ChapterKey {
  if (t < 10.5) return 'garden';
  if (t < 15.6) return 'vortex';
  if (t < 30.8) return 'portrait';
  return 'finale';
}

function detectQualityTier(): { qualityScale: number; particleBudget: number; maxDpr: number } {
  const isMobileScreen = window.innerWidth < 768;
  const cores = navigator.hardwareConcurrency || 4;
  if (isMobileScreen) {
    return { qualityScale: 0.55, particleBudget: 4800, maxDpr: 1.5 };
  }
  if (cores <= 4) {
    return { qualityScale: 0.78, particleBudget: 6600, maxDpr: 1.75 };
  }
  // RTX 3050 / modern laptop tier
  return { qualityScale: 1.0, particleBudget: 8600, maxDpr: 2.0 };
}

async function init(): Promise<void> {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const loaderEl = document.getElementById('loader')!;
  const introEl = document.getElementById('intro')!;
  const enterBtn = document.getElementById('enter-btn')!;
  const hudEl = document.getElementById('hud')!;
  const audioBtn = document.getElementById('audio-btn')!;
  const autoBtn = document.getElementById('auto-btn')!;
  const autoLabel = document.getElementById('auto-label')!;
  const captionEyebrow = document.getElementById('caption-eyebrow')!;
  const captionText = document.getElementById('caption-text')!;
  const timelineFill = document.getElementById('timeline-fill')!;
  const chapterBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.chapter-btn'));

  const tier = detectQualityTier();

  // Renderer with cinematic ACES filmic tone mapping
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier.maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#040310');
  scene.fog = new THREE.FogExp2('#040310', 0.0042);

  // Studio HDR softbox reflections so EVERY crystal petal sparkles with sharp glass highlights!
  const env = createCrystalEnvironmentMap(renderer);
  scene.environment = env.envMap;

  // Cinematic 3-point lighting rig balanced for rich crystal color + crisp facets (no white blowout!)
  const hemiLight = new THREE.HemisphereLight('#d9c8ff', '#1c0c2c', 0.58);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#ffefd8', 1.45);
  keyLight.position.set(18, 28, 22);
  scene.add(keyLight);

  // Subtle warm champagne-gold moonlight streaming down from the massive 3D golden moon!
  const moonLight = new THREE.DirectionalLight('#ffca6e', 1.35);
  moonLight.position.set(32, 34, -52);
  scene.add(moonLight);

  const roseRimLight = new THREE.DirectionalLight('#ff66b0', 1.05);
  roseRimLight.position.set(-22, 16, -12);
  scene.add(roseRimLight);

  const cyanFillLight = new THREE.DirectionalLight('#4ad8ff', 1.05);
  cyanFillLight.position.set(20, 14, -18);
  scene.add(cyanFillLight);

  const heartPulseLight = new THREE.PointLight('#ff82bd', 7.5, 48, 1.8);
  heartPulseLight.position.set(0, 7.5, 0);
  scene.add(heartPulseLight);

  const portraitRimLight = new THREE.PointLight('#ffd6ec', 5.5, 34, 1.8);
  portraitRimLight.position.set(-8, 21, 9);
  scene.add(portraitRimLight);

  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 260);
  camera.position.set(0, 26, 32);

  // Post-processing pipeline: Render -> High-Threshold Selective Bloom -> Edge Dispersion -> Output
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.24, // restrained bloom kiss ONLY around brightest crystal edge glints & diamond sparkles!
    0.42,
    1.02
  );
  composer.addPass(bloomPass);

  const opticalPass = new ShaderPass(OpticalEdgePass);
  composer.addPass(opticalPass);
  composer.addPass(new OutputPass());

  // Build procedural textures & scenes
  const palette = createFlowerPalette();
  const sky = createMidnightSky(palette);
  const volumetrics = createVolumetricAtmosphere(palette);
  const garden = createHeartGarden(palette, tier.qualityScale);
  const butterflies = createButterflySwarm(palette);
  const bursts = createBurstPetals(palette);
  const portrait = await createPetalPortrait('/images/her-portrait.jpg', palette, tier.particleBudget);

  scene.add(sky.group);
  scene.add(volumetrics.group);
  scene.add(garden.group);
  scene.add(butterflies.group);
  scene.add(portrait.group);
  scene.add(bursts.group);

  const audio = new RomanticAudioEngine('/audio/background-music.mp3');

  // Interactive camera orbit offsets (smooth mouse/touch drag!)
  const pointerNdc = new THREE.Vector2(999, 999);
  const raycaster = new THREE.Raycaster();
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragDistance = 0;
  let orbitYawOffset = 0;
  let orbitPitchOffset = 0;
  let targetYawOffset = 0;
  let targetPitchOffset = 0;

  let experienceStarted = false;
  const state: TimelineState = {
    storyTime: 0,
    autoPlay: true,
    chapter: 'garden',
    morph: 0,
    vortexBlend: 0,
    portraitBlend: 0,
    finaleBlend: 0,
    gardenLift: 0,
  };

  // Expose debug helper cleanly on window for automated inspection
  (window as unknown as { __garden?: { goTo: (c: ChapterKey) => void; setTime: (t: number) => void; enter: () => void } }).__garden = {
    goTo: (c: ChapterKey) => jumpToChapter(c),
    setTime: (t: number) => {
      state.storyTime = Math.max(0, Math.min(STORY_DURATION, t));
      state.autoPlay = false;
      autoBtn.classList.remove('active');
      autoLabel.textContent = 'Paused';
    },
    enter: () => enterExperience(false),
  };

  function jumpToChapter(chapter: ChapterKey): void {
    state.storyTime = CHAPTER_TIMES[chapter];
    state.chapter = chapter;
    targetYawOffset = 0;
    targetPitchOffset = 0;
    if (chapter === 'garden' || chapter === 'finale') {
      garden.triggerRipple(1.15);
    }
    updateChapterUI();
  }

  function updateChapterUI(): void {
    chapterBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.chapter === state.chapter);
    });
  }

  async function enterExperience(startAudio = true): Promise<void> {
    if (experienceStarted) return;
    experienceStarted = true;
    introEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    hudEl.setAttribute('aria-hidden', 'false');
    state.storyTime = 0;
    state.autoPlay = true;
    garden.triggerRipple(1.2);
    if (startAudio) {
      await audio.play();
      audioBtn.classList.toggle('playing', true);
    }
  }

  enterBtn.addEventListener('click', () => {
    void enterExperience(true);
  });

  audioBtn.addEventListener('click', async () => {
    const playing = await audio.toggle();
    audioBtn.classList.toggle('playing', playing);
  });

  autoBtn.addEventListener('click', () => {
    state.autoPlay = !state.autoPlay;
    autoBtn.classList.toggle('active', state.autoPlay);
    autoLabel.textContent = state.autoPlay ? 'Auto Journey' : 'Free Orbit';
  });

  chapterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const ch = btn.dataset.chapter as ChapterKey;
      jumpToChapter(ch);
      state.autoPlay = false;
      autoBtn.classList.remove('active');
      autoLabel.textContent = 'Free Orbit';
    });
  });

  // Pointer & touch interactions
  canvas.addEventListener('pointerdown', (e) => {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragDistance = 0;
  });

  window.addEventListener('pointermove', (e) => {
    pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    if (isDragging) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragDistance += Math.hypot(dx, dy);
      targetYawOffset = Math.max(-1.15, Math.min(1.15, targetYawOffset - dx * 0.0048));
      targetPitchOffset = Math.max(-0.42, Math.min(0.42, targetPitchOffset + dy * 0.0038));
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (!isDragging) return;
    isDragging = false;
    if (dragDistance < 8 && experienceStarted) {
      const ndc = new THREE.Vector2(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const dist = state.portraitBlend > 0.5 ? 24 : 26;
      const spawnPos = raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(dist));
      bursts.spawn(spawnPos, 48);
      garden.triggerRipple(1.1);
      if (state.portraitBlend > 0.45) {
        portrait.setPointerRipple(spawnPos.x, spawnPos.y, 1.35);
      }
    }
  });

  window.addEventListener('pointerleave', () => {
    pointerNdc.set(999, 999);
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.setSize(w, h);
  });

  // Hide loader smoothly once assets & textures are initialized
  window.setTimeout(() => loaderEl.classList.add('done'), 220);

  const desiredCamPos = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();
  const smoothCamPos = camera.position.clone();
  const smoothLookAt = new THREE.Vector3(0, 1, 0);

  let activeCueText = '';
  let lastFrame = performance.now();
  let totalElapsed = 0;

  function computeWeights(t: number): void {
    const riseIn = smoothstep(9.6, 13.4, t);
    const portraitIn = smoothstep(13.0, 18.2, t);
    const portraitOut = 1.0 - smoothstep(29.8, 33.4, t);

    state.morph = Math.max(0, Math.min(1, (riseIn * 0.52 + portraitIn * 0.48) * portraitOut));
    state.vortexBlend = smoothstep(9.4, 12.2, t) * (1.0 - smoothstep(14.8, 18.2, t));
    state.portraitBlend = portraitIn * portraitOut;
    state.finaleBlend = smoothstep(30.6, 33.8, t);
    state.gardenLift = smoothstep(9.5, 14.5, t) * (1.0 - smoothstep(30.4, 33.6, t));
  }

  function updateCaptions(t: number): void {
    if (!experienceStarted) return;
    let found: CaptionCue | null = null;
    for (const c of CAPTION_CUES) {
      if (t >= c.start && t <= c.end) {
        found = c;
        break;
      }
    }
    const nextKey = found ? `${found.eyebrow}|${found.text}` : '';
    if (nextKey !== activeCueText) {
      activeCueText = nextKey;
      captionEyebrow.classList.remove('show');
      captionText.classList.remove('show');
      if (found) {
        window.setTimeout(() => {
          captionEyebrow.textContent = found!.eyebrow;
          captionText.textContent = found!.text;
          if (found!.eyebrow) captionEyebrow.classList.add('show');
          captionText.classList.add('show');
        }, 140);
      }
    }
  }

  function animate(now: number): void {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    totalElapsed += dt;

    const metrics = audio.update(totalElapsed, dt);
    const isMobile = window.innerWidth < window.innerHeight || window.innerWidth < 768;

    if (experienceStarted && state.autoPlay) {
      state.storyTime = (state.storyTime + dt) % STORY_DURATION;
    }

    const t = experienceStarted ? state.storyTime : totalElapsed * 0.35;
    if (experienceStarted) {
      computeWeights(state.storyTime);
      const nextCh = getChapterForTime(state.storyTime);
      if (nextCh !== state.chapter) {
        state.chapter = nextCh;
        updateChapterUI();
      }
      timelineFill.style.width = `${(state.storyTime / STORY_DURATION) * 100}%`;
      updateCaptions(state.storyTime);
    }

    orbitYawOffset += (targetYawOffset - orbitYawOffset) * 0.08;
    orbitPitchOffset += (targetPitchOffset - orbitPitchOffset) * 0.08;

    // Choreographed camera with independent Desktop & Mobile framing (full heart visible on phones!)
    if (!experienceStarted) {
      const ang = t * 0.25;
      const dist = isMobile ? 46 : 30;
      const h = isMobile ? 34 : 26;
      desiredCamPos.set(Math.sin(ang) * dist, h + Math.sin(t * 0.5) * 1.4, Math.cos(ang) * dist + 2);
      desiredLookAt.set(0, 0.6, 0.5);
    } else if (state.storyTime < 10.6) {
      const p = state.storyTime / 10.6;
      const e = smoothstep(0, 1, p);
      const spiralAng = (1 - e) * 1.45 - 0.18 + orbitYawOffset;
      const baseR = isMobile ? 62 : 38;
      const radius = baseR - e * (isMobile ? 16 : 16);
      const height = (isMobile ? 46 : 34) - e * (isMobile ? 14 : 21);
      desiredCamPos.set(
        Math.sin(spiralAng) * radius,
        Math.max(5.5, height + orbitPitchOffset * 12),
        Math.cos(spiralAng) * radius
      );
      desiredLookAt.set(0, 0.8 + e * 0.5, 0.5);
    } else if (state.storyTime < 16.0) {
      const p = smoothstep(10.6, 16.0, state.storyTime);
      const ang = p * 0.85 + orbitYawOffset;
      const baseR = isMobile ? 26 : 20;
      desiredCamPos.set(
        Math.sin(ang) * (baseR + p * 6),
        8 + p * 10.5 + orbitPitchOffset * 10,
        Math.cos(ang) * (baseR + p * 6)
      );
      desiredLookAt.set(0, 7.5 + p * 9.8, 0);
    } else if (state.storyTime < 30.8) {
      // HERO REAL PHOTOGRAPH + CRYSTAL WREATH — razor-sharp centered composition on BOTH desktop & mobile!
      const p = (state.storyTime - 16.0) / 14.8;
      const sway = Math.sin(p * Math.PI * 2) * (isMobile ? 0.05 : 0.09) + orbitYawOffset;
      // Portrait-first distance ensures zero clipping of her face or crystal wreath on narrow phones
      const dist = (isMobile ? 31.5 : 22.8) - Math.sin(p * Math.PI) * 1.2;
      desiredCamPos.set(
        Math.sin(sway) * dist,
        17.35 + Math.sin(totalElapsed * 0.45) * 0.35 + orbitPitchOffset * 8,
        Math.cos(sway) * dist
      );
      desiredLookAt.set(0, 17.3, 0.2);
    } else {
      const p = smoothstep(30.8, 37.8, state.storyTime);
      const ang = (p - 0.5) * 0.55 + orbitYawOffset;
      const dist = (isMobile ? 34 : 26) + p * 11;
      desiredCamPos.set(
        Math.sin(ang) * dist,
        18 + p * 17 + orbitPitchOffset * 10,
        Math.cos(ang) * dist
      );
      desiredLookAt.set(0, (1 - p) * 10 + 0.8, 0);
    }

    const lerpRate = experienceStarted ? 0.06 : 0.04;
    smoothCamPos.lerp(desiredCamPos, lerpRate);
    smoothLookAt.lerp(desiredLookAt, lerpRate);

    const px = Math.abs(pointerNdc.x) < 1.1 ? pointerNdc.x * 0.55 : 0;
    const py = Math.abs(pointerNdc.y) < 1.1 ? pointerNdc.y * 0.35 : 0;
    camera.position.set(smoothCamPos.x + px, smoothCamPos.y + py, smoothCamPos.z);
    camera.lookAt(smoothLookAt);

    // Dynamic lighting & crisp low-bloom profile so flowers, sky & portrait stay vivid and razor-sharp!
    heartPulseLight.intensity = 6.5 + metrics.beatPulse * 5.0;
    portraitRimLight.position.x = -7 + Math.sin(totalElapsed * 0.5) * 3.5;
    portraitRimLight.intensity = 4.0 + state.portraitBlend * 4.5 + metrics.beatPulse * 1.5;
    bloomPass.strength = 0.25 - state.portraitBlend * 0.06 + metrics.beatPulse * 0.04;
    opticalPass.uniforms.uStrength.value = 0.0014 + state.vortexBlend * 0.002;

    // Update all systems
    sky.update(totalElapsed, metrics.beatPulse);
    volumetrics.update(totalElapsed, metrics.beatPulse, state.portraitBlend);
    garden.update(totalElapsed, metrics.beatPulse, metrics.bass, state.gardenLift);
    butterflies.update(totalElapsed, metrics.beatPulse, state.vortexBlend, state.portraitBlend, state.finaleBlend);
    portrait.update(totalElapsed, metrics.beatPulse, state.morph, pointerNdc, isMobile);
    bursts.update(dt);

    composer.render();
  }

  requestAnimationFrame(animate);
}

init().catch((err) => {
  console.error('Failed to initialize garden experience:', err);
});
