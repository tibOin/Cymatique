import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getBesselZero, PLATE_MATERIALS } from '../chladni/physics';
import {
  createBrushedMetalTextures,
  createFrequencyDialTexture,
  createPlinthGridTexture,
  createRadialContactShadowTexture,
  createSandGrainSpriteTexture,
} from '../chladni/textures';
import {
  createMembraneMaterial,
  createPlateWaveMaterial,
  createSandParticlesMaterial,
  createVolumeParticlesMaterial,
  createVolumeSlicesMaterial,
} from '../chladni/shaders';
import type { ChladniParams, SandTexturePattern, ViewMode } from '../chladni/types';

export interface ChladniCanvasHandle {
  resetCamera: () => void;
  capturePng: () => string | null;
}

interface ChladniCanvasProps {
  params: ChladniParams;
  viewMode: ViewMode;
  isPlaying: boolean;
  ref?: React.Ref<ChladniCanvasHandle>;
}

const PLATE_HALF_SIZE = 2.35;
const VOL_HALF_HEIGHT = 1.48;
const VOL_CENTER_Y = 1.72;
const SLICE_COUNT = 36;
const SAND_COUNT = 22000;
const VOL_PARTICLE_COUNT = 14000;

// Module-level scratch vectors to avoid GC inside animation loop
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

const CAMERA_PRESETS: Record<ViewMode, { pos: [number, number, number]; target: [number, number, number] }> = {
  flat: { pos: [0, 9.6, 0.01], target: [0, 0.0, 1.15] },
  hybrid: { pos: [6.5, 4.95, 7.35], target: [0, 0.42, 0] },
  volume3d: { pos: [5.9, 3.0, 6.2], target: [0, VOL_CENTER_Y - 0.62, 0] },
};

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildSquarePlateGeometry(halfSize: number, thickness: number): THREE.ExtrudeGeometry {
  const r = 0.09;
  const s = new THREE.Shape();
  s.moveTo(-halfSize + r, -halfSize);
  s.lineTo(halfSize - r, -halfSize);
  s.quadraticCurveTo(halfSize, -halfSize, halfSize, -halfSize + r);
  s.lineTo(halfSize, halfSize - r);
  s.quadraticCurveTo(halfSize, halfSize, halfSize - r, halfSize);
  s.lineTo(-halfSize + r, halfSize);
  s.quadraticCurveTo(-halfSize, halfSize, -halfSize, halfSize - r);
  s.lineTo(-halfSize, -halfSize + r);
  s.quadraticCurveTo(-halfSize, -halfSize, -halfSize + r, -halfSize);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness - 0.025, 0);
  return geo;
}

function buildChamberFrameGeometry(
  halfW: number,
  halfH: number,
  isCircular: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  if (isCircular) {
    const segs = 64;
    const rings = [-halfH, halfH];
    for (const y of rings) {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        positions.push(
          Math.cos(a0) * halfW, y, Math.sin(a0) * halfW,
          Math.cos(a1) * halfW, y, Math.sin(a1) * halfW
        );
      }
    }
    // 4 slender vertical guide posts
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      positions.push(
        Math.cos(a) * halfW, -halfH, Math.sin(a) * halfW,
        Math.cos(a) * halfW, halfH, Math.sin(a) * halfW
      );
    }
  } else {
    const corners: Array<[number, number]> = [
      [-halfW, -halfW],
      [halfW, -halfW],
      [halfW, halfW],
      [-halfW, halfW],
    ];
    for (const y of [-halfH, halfH]) {
      for (let i = 0; i < 4; i++) {
        const [x0, z0] = corners[i];
        const [x1, z1] = corners[(i + 1) % 4];
        positions.push(x0, y, z0, x1, y, z1);
      }
    }
    for (const [x, z] of corners) {
      positions.push(x, -halfH, z, x, halfH, z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function buildVolumeSlicesGeometry(halfW: number, halfH: number, sliceCount: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const heights: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sliceCount; i++) {
    const t = sliceCount === 1 ? 0 : (i / (sliceCount - 1)) * 2 - 1;
    const y = t * halfH;
    const base = i * 4;

    positions.push(
      -halfW, y, -halfW,
      halfW, y, -halfW,
      halfW, y, halfW,
      -halfW, y, halfW
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    heights.push(t, t, t, t);

    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSliceHeight', new THREE.Float32BufferAttribute(heights, 1));
  geo.setIndex(indices);
  return geo;
}

export function ChladniCanvas({ params, viewMode, isPlaying, ref }: ChladniCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const paramsRef = useRef(params);
  const viewModeRef = useRef<ViewMode>(viewMode);
  const isPlayingRef = useRef(isPlaying);
  const cameraTransitionRef = useRef<{ active: boolean; pos: [number, number, number]; target: [number, number, number] }>({
    active: false,
    pos: CAMERA_PRESETS[viewMode].pos,
    target: CAMERA_PRESETS[viewMode].target,
  });

  const apiRef = useRef<{
    renderer: THREE.WebGLRenderer | null;
    scene: THREE.Scene | null;
    camera: THREE.PerspectiveCamera | null;
    controls: OrbitControls | null;
    setSandSprite: (pattern: SandTexturePattern, customUrl?: string | null) => void;
    updatePlateShapeAndMaterial: (p: ChladniParams) => void;
    requestCamReset: (mode: ViewMode) => void;
  }>({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    setSandSprite: () => {},
    updatePlateShapeAndMaterial: () => {},
    requestCamReset: () => {},
  });

  // Keep refs updated without tearing down WebGL context
  useEffect(() => {
    paramsRef.current = params;
    apiRef.current.updatePlateShapeAndMaterial(params);
    document.body.dataset.shape = params.shape;
  }, [params]);

  useEffect(() => {
    apiRef.current.setSandSprite(params.sand.pattern, params.sand.customImageUrl);
  }, [params.sand.pattern, params.sand.customImageUrl]);

  useEffect(() => {
    if (viewModeRef.current !== viewMode) {
      viewModeRef.current = viewMode;
      apiRef.current.requestCamReset(viewMode);
    }
    document.body.dataset.view = viewMode;
  }, [viewMode]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    document.body.dataset.playing = String(isPlaying);
  }, [isPlaying]);

  useImperativeHandle(ref, () => ({
    resetCamera: () => apiRef.current.requestCamReset(viewModeRef.current),
    capturePng: () => {
      const { renderer, scene, camera } = apiRef.current;
      if (!renderer || !scene || !camera) return null;
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      setWebglError("WebGL n'est pas disponible sur ce navigateur.");
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', 'Simulateur 3D de figures de Chladni');

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Le contexte graphique WebGL a été interrompu.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Scene & Studio Environment
    const scene = new THREE.Scene();
    const bgHex = 0x080a0f;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.044);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Camera & Controls
    const initialPreset = CAMERA_PRESETS[viewModeRef.current];
    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      100
    );
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 18.0;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.update();

    const cancelTransition = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', cancelTransition);

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x88b0d8, 0x1e1914, 0.68);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe6c2, 1.75);
    keyLight.position.set(7.5, 11.5, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 26;
      const d = 5.5;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5ec6e8, 1.05);
    rimLight.position.set(-7.0, 5.5, -6.5);
    scene.add(rimLight);

    // Procedural Textures
    const { bumpMap: metalBump, roughnessMap: metalRough } = createBrushedMetalTextures(maxAniso);
    const plinthTex = createPlinthGridTexture(maxAniso);
    const dialTex = createFrequencyDialTexture(maxAniso);
    const contactShadowTex = createRadialContactShadowTexture();
    let currentSpriteTex: THREE.Texture = createSandGrainSpriteTexture(paramsRef.current.sand.pattern);
    const spriteCache = new Map<string, THREE.Texture>();
    spriteCache.set(paramsRef.current.sand.pattern, currentSpriteTex);

    // Optical Breadboard Plinth Floor (grounded at y = -1.65)
    const floorY = -1.65;
    const plinthGeo = new THREE.CircleGeometry(14, 64);
    plinthGeo.rotateX(-Math.PI / 2);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plinthTex,
      roughness: 0.78,
      metalness: 0.18,
    });
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.y = floorY;
    plinthMesh.receiveShadow = !isSoftwareGl;
    scene.add(plinthMesh);

    // Soft radial contact shadow directly beneath the exciter rig
    const shadowDiscGeo = new THREE.CircleGeometry(3.35, 48);
    shadowDiscGeo.rotateX(-Math.PI / 2);
    const shadowDiscMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    shadowDisc.position.y = floorY + 0.015;
    scene.add(shadowDisc);

    // Composite Acoustic Driver Stand Assembly (8 distinct parts)
    const standGroup = new THREE.Group();
    scene.add(standGroup);

    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.88, metalness: 0.05 });
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x202631,
      roughness: 0.36,
      metalness: 0.82,
      bumpMap: metalBump,
      bumpScale: 0.008,
    });
    const brassTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0xc89f5c,
      roughness: 0.24,
      metalness: 0.94,
    });

    // Part 1: 4 Rubber Isolation Feet flush on plinth
    const footGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.14, 20);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const foot = new THREE.Mesh(footGeo, rubberMat);
      foot.position.set(Math.cos(a) * 1.18, floorY + 0.07, Math.sin(a) * 1.18);
      foot.castShadow = !isSoftwareGl;
      standGroup.add(foot);
    }

    // Part 2: Turned Stepped Acoustic Exciter Housing (LatheGeometry)
    const lathePts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(1.42, 0),
      new THREE.Vector2(1.42, 0.18),
      new THREE.Vector2(1.24, 0.28),
      new THREE.Vector2(1.12, 0.54),
      new THREE.Vector2(0.95, 0.62),
      new THREE.Vector2(0.84, 0.92),
      new THREE.Vector2(0.46, 1.06),
      new THREE.Vector2(0.36, 1.18),
      new THREE.Vector2(0.01, 1.18),
    ];
    const exciterGeo = new THREE.LatheGeometry(lathePts, 48);
    const exciterMesh = new THREE.Mesh(exciterGeo, housingMat);
    exciterMesh.position.y = floorY + 0.14;
    exciterMesh.castShadow = !isSoftwareGl;
    exciterMesh.receiveShadow = !isSoftwareGl;
    standGroup.add(exciterMesh);

    // Part 3: Graduated Azimuth / Frequency Collar Ring
    const dialGeo = new THREE.CylinderGeometry(1.135, 1.135, 0.2, 48, 1, true);
    const dialMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dialTex,
      roughness: 0.42,
      metalness: 0.55,
      side: THREE.DoubleSide,
    });
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    dialMesh.position.y = floorY + 0.58;
    standGroup.add(dialMesh);

    // Part 4: Machined Brass Lower Trim Ring
    const lowerRingGeo = new THREE.TorusGeometry(1.41, 0.028, 12, 56);
    lowerRingGeo.rotateX(Math.PI / 2);
    const lowerRing = new THREE.Mesh(lowerRingGeo, brassTrimMat);
    lowerRing.position.y = floorY + 0.31;
    standGroup.add(lowerRing);

    // Part 5: Vertical Driver Piston Stem connecting exciter to Chladni plate underside
    const stemGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.58, 28);
    const stemMesh = new THREE.Mesh(stemGeo, brassTrimMat);
    stemMesh.position.y = -0.35;
    standGroup.add(stemMesh);

    // Part 6: Brass Hex Locking Nut & Center Mounting Cap on top of plate
    const capGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.065, 6);
    const capMesh = new THREE.Mesh(capGeo, brassTrimMat);
    capMesh.position.y = 0.032;
    standGroup.add(capMesh);

    // Part 7: Interchangeable Square / Circular Chladni Plate
    const plateMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b2028,
      metalness: 0.72,
      roughness: 0.36,
      envMapIntensity: 0.55,
      bumpMap: metalBump,
      bumpScale: 0.006,
      roughnessMap: metalRough,
      clearcoat: 0.12,
      clearcoatRoughness: 0.42,
    });

    const squarePlateGeo = buildSquarePlateGeometry(PLATE_HALF_SIZE, 0.085);
    const squarePlateMesh = new THREE.Mesh(squarePlateGeo, plateMat);
    squarePlateMesh.castShadow = !isSoftwareGl;
    squarePlateMesh.receiveShadow = !isSoftwareGl;
    scene.add(squarePlateMesh);

    const circularPlateGeo = new THREE.CylinderGeometry(PLATE_HALF_SIZE, PLATE_HALF_SIZE, 0.12, 72);
    circularPlateGeo.translate(0, -0.06, 0);
    const circularPlateMesh = new THREE.Mesh(circularPlateGeo, plateMat);
    circularPlateMesh.castShadow = !isSoftwareGl;
    circularPlateMesh.receiveShadow = !isSoftwareGl;
    scene.add(circularPlateMesh);

    const circularRimGeo = new THREE.TorusGeometry(PLATE_HALF_SIZE, 0.032, 12, 72);
    circularRimGeo.rotateX(Math.PI / 2);
    const circularRim = new THREE.Mesh(circularRimGeo, brassTrimMat);
    circularRim.position.y = -0.015;
    scene.add(circularRim);

    // Plate top-surface wave energy overlay
    const plateWaveMat = createPlateWaveMaterial();
    const plateWaveGeo = new THREE.PlaneGeometry(PLATE_HALF_SIZE * 2, PLATE_HALF_SIZE * 2, 1, 1);
    plateWaveGeo.rotateX(-Math.PI / 2);
    const plateWaveMesh = new THREE.Mesh(plateWaveGeo, plateWaveMat);
    plateWaveMesh.position.y = 0.004;
    scene.add(plateWaveMesh);

    // Part 8: GPU-driven Sand Particles on the Chladni plate (20,000 grains)
    const randSand = seededRandom(7733);
    const sandPos = new Float32Array(SAND_COUNT * 3);
    const sandSeeds = new Float32Array(SAND_COUNT * 3);
    for (let i = 0; i < SAND_COUNT; i++) {
      sandPos[i * 3] = (randSand() * 2 - 1) * 0.96;
      sandPos[i * 3 + 1] = 0;
      sandPos[i * 3 + 2] = (randSand() * 2 - 1) * 0.96;
      sandSeeds[i * 3] = randSand(); // size
      sandSeeds[i * 3 + 1] = randSand(); // color tint
      sandSeeds[i * 3 + 2] = randSand(); // density gate + sparkle phase
    }
    const sandGeo = new THREE.BufferGeometry();
    sandGeo.setAttribute('position', new THREE.BufferAttribute(sandPos, 3));
    sandGeo.setAttribute('aSeed', new THREE.BufferAttribute(sandSeeds, 3));
    const sandMat = createSandParticlesMaterial(currentSpriteTex);
    sandMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    const sandPoints = new THREE.Points(sandGeo, sandMat);
    sandPoints.frustumCulled = false;
    sandPoints.renderOrder = 3;
    scene.add(sandPoints);

    // --- 3D VOLUMETRIC STANDING-WAVE GROUP ---
    const volumeGroup = new THREE.Group();
    volumeGroup.position.y = VOL_CENTER_Y;
    scene.add(volumeGroup);

    // Volumetric stacked iso-surface slices
    const volSlicesGeo = buildVolumeSlicesGeometry(PLATE_HALF_SIZE * 0.98, VOL_HALF_HEIGHT, SLICE_COUNT);
    const volSlicesMat = createVolumeSlicesMaterial();
    const volSlicesMesh = new THREE.Mesh(volSlicesGeo, volSlicesMat);
    volSlicesMesh.renderOrder = 4;
    volumeGroup.add(volSlicesMesh);

    // Volumetric 3D suspended nodal particle cloud (14,000 acoustic particles)
    const randVol = seededRandom(9941);
    const volPos = new Float32Array(VOL_PARTICLE_COUNT * 3);
    const volSeeds = new Float32Array(VOL_PARTICLE_COUNT * 3);
    for (let i = 0; i < VOL_PARTICLE_COUNT; i++) {
      volPos[i * 3] = (randVol() * 2 - 1) * 0.94;
      volPos[i * 3 + 1] = (randVol() * 2 - 1) * 0.94;
      volPos[i * 3 + 2] = (randVol() * 2 - 1) * 0.94;
      volSeeds[i * 3] = randVol();
      volSeeds[i * 3 + 1] = randVol();
      volSeeds[i * 3 + 2] = randVol();
    }
    const volPointsGeo = new THREE.BufferGeometry();
    volPointsGeo.setAttribute('position', new THREE.BufferAttribute(volPos, 3));
    volPointsGeo.setAttribute('aSeed', new THREE.BufferAttribute(volSeeds, 3));
    const volPointsMat = createVolumeParticlesMaterial(currentSpriteTex);
    volPointsMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    const volPoints = new THREE.Points(volPointsGeo, volPointsMat);
    volPoints.frustumCulled = false;
    volPoints.renderOrder = 5;
    volumeGroup.add(volPoints);

    // Calibrated chamber bounding frame (square & circular)
    const frameMat = new THREE.LineBasicMaterial({
      color: 0x6b829d,
      transparent: true,
      opacity: 0.28,
    });
    const squareFrame = new THREE.LineSegments(
      buildChamberFrameGeometry(PLATE_HALF_SIZE, VOL_HALF_HEIGHT, false),
      frameMat
    );
    const circularFrame = new THREE.LineSegments(
      buildChamberFrameGeometry(PLATE_HALF_SIZE, VOL_HALF_HEIGHT, true),
      frameMat
    );
    volumeGroup.add(squareFrame);
    volumeGroup.add(circularFrame);

    // Optional animated 3D standing-wave membrane wireframe
    const membraneGeo = new THREE.PlaneGeometry(PLATE_HALF_SIZE * 1.96, PLATE_HALF_SIZE * 1.96, 56, 56);
    membraneGeo.rotateX(-Math.PI / 2);
    const membraneMat = createMembraneMaterial();
    const membraneMesh = new THREE.Mesh(membraneGeo, membraneMat);
    membraneMesh.position.y = 0.72;
    membraneMesh.renderOrder = 6;
    scene.add(membraneMesh);

    const updatePlateShapeAndMaterial = (p: ChladniParams) => {
      const isCirc = p.shape === 'circular';
      squarePlateMesh.visible = !isCirc;
      circularPlateMesh.visible = isCirc;
      circularRim.visible = isCirc;
      squareFrame.visible = !isCirc && p.showChamberFrame;
      circularFrame.visible = isCirc && p.showChamberFrame;

      const matSpec = PLATE_MATERIALS[p.plateMaterial] ?? PLATE_MATERIALS.anodized;
      plateMat.color.set(matSpec.color);
      plateMat.metalness = matSpec.metalness;
      plateMat.roughness = matSpec.roughness;
      if (p.plateMaterial === 'glass') {
        plateMat.transparent = true;
        plateMat.opacity = isSoftwareGl ? 0.48 : 0.62;
        plateMat.clearcoat = 1.0;
        plateMat.clearcoatRoughness = 0.06;
      } else {
        plateMat.transparent = false;
        plateMat.opacity = 1.0;
        plateMat.clearcoat = 0.14;
      }
      plateMat.needsUpdate = true;

      // Sync shader color uniforms
      sandMat.uniforms.uPrimaryColor.value.set(p.sand.primaryColor);
      sandMat.uniforms.uSecondaryColor.value.set(p.sand.secondaryColor);
      plateWaveMat.uniforms.uPrimaryColor.value.set(p.sand.primaryColor);
      volSlicesMat.uniforms.uPrimaryColor.value.set(p.sand.primaryColor);
      volPointsMat.uniforms.uPrimaryColor.value.set(p.sand.primaryColor);
      membraneMat.uniforms.uPrimaryColor.value.set(p.sand.primaryColor);
    };

    const setSandSprite = (pattern: SandTexturePattern, customUrl?: string | null) => {
      if (pattern === 'custom' && customUrl) {
        const loader = new THREE.TextureLoader();
        loader.load(
          customUrl,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            sandMat.uniforms.uGrainMap.value = tex;
            sandMat.uniforms.uUseCustomMap.value = 1.0;
            volPointsMat.uniforms.uGrainMap.value = tex;
          },
          undefined,
          () => {
            sandMat.uniforms.uUseCustomMap.value = 0.0;
          }
        );
        return;
      }

      let cached = spriteCache.get(pattern);
      if (!cached) {
        cached = createSandGrainSpriteTexture(pattern);
        spriteCache.set(pattern, cached);
      }
      currentSpriteTex = cached;
      sandMat.uniforms.uGrainMap.value = cached;
      sandMat.uniforms.uUseCustomMap.value = 0.0;
      volPointsMat.uniforms.uGrainMap.value = cached;
    };

    const requestCamReset = (mode: ViewMode) => {
      const preset = CAMERA_PRESETS[mode];
      if (isSoftwareGl) {
        // Snap immediately on software WebGL so low frame pacing never traps transitions mid-flight
        camera.position.set(...preset.pos);
        controls.target.set(...preset.target);
        controls.update();
        cameraTransitionRef.current.active = false;
      } else {
        cameraTransitionRef.current = {
          active: true,
          pos: preset.pos,
          target: preset.target,
        };
      }
    };

    apiRef.current = {
      renderer,
      scene,
      camera,
      controls,
      setSandSprite,
      updatePlateShapeAndMaterial,
      requestCamReset,
    };

    updatePlateShapeAndMaterial(paramsRef.current);
    setSandSprite(paramsRef.current.sand.pattern, paramsRef.current.sand.customImageUrl);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Smooth interpolated state values for zero-snap transitions
    let smoothN = paramsRef.current.modeN;
    let smoothM = paramsRef.current.modeM;
    let smoothK = paramsRef.current.modeK;
    let smoothSym = paramsRef.current.symmetry;
    let smoothVolOpacity = viewModeRef.current === 'flat' ? 0 : 1;
    let smoothSandOpacity = viewModeRef.current === 'volume3d' ? 0.35 : 1;
    let simTime = 0;

    // Resize listener with portrait mobile FOV adaptation
    const applyResponsiveFov = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      camera.aspect = aspect;
      camera.fov = aspect < 0.75 ? 62 : aspect < 1.0 ? 52 : 40;
      camera.updateProjectionMatrix();
    };
    applyResponsiveFov(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      applyResponsiveFov(w, h);
      renderer.setSize(w, h);
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pr);
      sandMat.uniforms.uPixelRatio.value = pr;
      volPointsMat.uniforms.uPixelRatio.value = pr;
    };
    window.addEventListener('resize', handleResize);

    // Loop pacing: rAF on GPU, afterDraw fence polling on Software WebGL
    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function syncShaderUniforms(mat: THREE.ShaderMaterial, p: ChladniParams, alphaBessel: number) {
      mat.uniforms.uShape.value = p.shape === 'circular' ? 1.0 : 0.0;
      mat.uniforms.uModeN.value = smoothN;
      mat.uniforms.uModeM.value = smoothM;
      mat.uniforms.uModeK.value = smoothK;
      mat.uniforms.uBesselAlpha.value = alphaBessel;
      mat.uniforms.uSymmetry.value = smoothSym;
      mat.uniforms.uTime.value = simTime;
      mat.uniforms.uAmplitude.value = p.amplitude;
      mat.uniforms.uDamping.value = p.damping;
      mat.uniforms.uPhaseSpeed.value = p.phaseSpeed;
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const p = paramsRef.current;
      const mode = viewModeRef.current;

      if (isPlayingRef.current) {
        simTime += dt;
      }

      // Exponential damping for fluid mode morphing
      const kMorph = 1 - Math.exp(-9.0 * dt);
      smoothN = p.shape === 'circular' ? p.modeN : smoothN + (p.modeN - smoothN) * kMorph;
      smoothM = p.shape === 'circular' ? p.modeM : smoothM + (p.modeM - smoothM) * kMorph;
      smoothK += (p.modeK - smoothK) * kMorph;
      smoothSym += (p.symmetry - smoothSym) * kMorph;

      const targetVolOp = mode === 'flat' ? 0.0 : mode === 'volume3d' ? 1.0 : 0.85;
      const targetSandOp = mode === 'volume3d' ? 0.25 : 1.0;
      if (isSoftwareGl) {
        smoothVolOpacity = targetVolOp;
        smoothSandOpacity = targetSandOp;
      } else {
        smoothVolOpacity += (targetVolOp - smoothVolOpacity) * (1 - Math.exp(-10.0 * dt));
        smoothSandOpacity += (targetSandOp - smoothSandOpacity) * (1 - Math.exp(-10.0 * dt));
      }

      const besselAlpha = getBesselZero(p.modeN, p.modeM);

      syncShaderUniforms(sandMat, p, besselAlpha);
      sandMat.uniforms.uGrainSize.value = p.sand.grainSize;
      sandMat.uniforms.uDensity.value = p.sand.density;
      sandMat.uniforms.uRoughness.value = p.sand.roughness;
      sandMat.uniforms.uSparkle.value = p.sand.sparkle;
      sandMat.uniforms.uEmissiveGlow.value = p.sand.emissiveGlow;
      sandMat.uniforms.uOpacity.value = smoothSandOpacity;

      syncShaderUniforms(plateWaveMat, p, besselAlpha);
      plateWaveMesh.visible = p.showPlateWave;
      plateWaveMat.uniforms.uOpacity.value = mode === 'volume3d' ? 0.22 : 0.52;

      syncShaderUniforms(volSlicesMat, p, besselAlpha);
      volSlicesMat.uniforms.uSliceZ.value = p.sliceZ;
      volSlicesMat.uniforms.uVolumeDensity.value = p.volumeDensity;
      volSlicesMat.uniforms.uMasterOpacity.value = smoothVolOpacity;
      volSlicesMesh.visible = p.showVolumeSlices && smoothVolOpacity > 0.015;

      syncShaderUniforms(volPointsMat, p, besselAlpha);
      volPointsMat.uniforms.uSliceZ.value = p.sliceZ;
      volPointsMat.uniforms.uVolumeDensity.value = p.volumeDensity;
      volPointsMat.uniforms.uGrainSize.value = p.sand.grainSize;
      volPointsMat.uniforms.uEmissiveGlow.value = p.sand.emissiveGlow;
      volPointsMat.uniforms.uMasterOpacity.value = smoothVolOpacity;
      volPoints.visible = p.showVolumeParticles && smoothVolOpacity > 0.015;

      frameMat.opacity = (p.showChamberFrame ? 0.26 : 0) * smoothVolOpacity;
      squareFrame.visible = p.shape === 'square' && p.showChamberFrame && smoothVolOpacity > 0.03;
      circularFrame.visible = p.shape === 'circular' && p.showChamberFrame && smoothVolOpacity > 0.03;

      syncShaderUniforms(membraneMat, p, besselAlpha);
      membraneMesh.visible = p.showMembrane;
      membraneMesh.position.y = mode === 'flat' ? 0.16 : 0.85;

      // Subtle vertical elevation shift so volume hovers majestically right over the plate
      volumeGroup.position.y = mode === 'volume3d' ? VOL_CENTER_Y - 0.12 : VOL_CENTER_Y + 0.18;

      // Smooth camera preset transition (cancels on arrival or user drag)
      if (cameraTransitionRef.current.active) {
        const camDamp = 1 - Math.exp(-6.5 * dt);
        _targetCamPos.set(...cameraTransitionRef.current.pos);
        _targetLookAt.set(...cameraTransitionRef.current.target);
        camera.position.lerp(_targetCamPos, camDamp);
        controls.target.lerp(_targetLookAt, camDamp);
        if (
          camera.position.distanceTo(_targetCamPos) < 0.025 &&
          controls.target.distanceTo(_targetLookAt) < 0.025
        ) {
          camera.position.copy(_targetCamPos);
          controls.target.copy(_targetLookAt);
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    document.body.dataset.view = viewModeRef.current;
    document.body.dataset.shape = paramsRef.current.shape;
    document.body.dataset.playing = String(isPlayingRef.current);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', cancelTransition);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      envTex.dispose();
      metalBump.dispose();
      metalRough.dispose();
      plinthTex.dispose();
      dialTex.dispose();
      contactShadowTex.dispose();
      spriteCache.forEach((t) => t.dispose());
      plinthGeo.dispose();
      plinthMat.dispose();
      shadowDiscGeo.dispose();
      shadowDiscMat.dispose();
      footGeo.dispose();
      exciterGeo.dispose();
      dialGeo.dispose();
      dialMat.dispose();
      lowerRingGeo.dispose();
      stemGeo.dispose();
      capGeo.dispose();
      rubberMat.dispose();
      housingMat.dispose();
      brassTrimMat.dispose();
      squarePlateGeo.dispose();
      circularPlateGeo.dispose();
      circularRimGeo.dispose();
      plateMat.dispose();
      plateWaveGeo.dispose();
      plateWaveMat.dispose();
      sandGeo.dispose();
      sandMat.dispose();
      volSlicesGeo.dispose();
      volSlicesMat.dispose();
      volPointsGeo.dispose();
      volPointsMat.dispose();
      squareFrame.geometry.dispose();
      circularFrame.geometry.dispose();
      frameMat.dispose();
      membraneGeo.dispose();
      membraneMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#080A0F] p-6 text-center text-[#ECEFF4]">
        <div className="max-w-md border border-white/15 bg-[#10151E] p-6">
          <h2 className="text-lg font-semibold">Rendu 3D indisponible</h2>
          <p className="mt-2 text-sm text-[#9AA5B4]">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="chladni-canvas"
      className="h-full w-full cursor-grab active:cursor-grabbing"
    />
  );
}
