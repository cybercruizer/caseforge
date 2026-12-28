import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CameraPreset,
  ClosureConfig,
  ComputedDimensions,
  ElectronicComponentDef,
  MaterialFinish,
  PlacedComponent,
  ViewMode,
} from '../types';
import { BuiltCaseGeometries } from '../geometry/caseGeometry';
import { buildPcbGroup } from '../geometry/pcbGeometry';
import {
  createBuildPlateTexture,
  createContactShadowTexture,
  createLayerLineBumpTexture,
} from '../geometry/textures';
import { find3DCollisions } from '../utils/layout';

interface Viewport3DProps {
  built: BuiltCaseGeometries;
  dims: ComputedDimensions;
  placements: PlacedComponent[];
  catalogMap: Map<string, ElectronicComponentDef>;
  selectedInstanceId: string | null;
  onSelectInstance: (id: string | null) => void;
  onMovePlacement: (id: string, x: number, z: number) => void;
  onDropLibraryComponent?: (componentId: string, x: number, z: number) => void;
  defaultStandoffHeight: number;
  material: MaterialFinish;
  closure: ClosureConfig;
  floorThickness: number;
  viewMode: ViewMode;
  explodeAmount: number;
  xray: boolean;
  showBoards: boolean;
  showGrid: boolean;
  cameraRequest: { preset: CameraPreset; seq: number } | null;
}

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function Viewport3D({
  built,
  dims,
  placements,
  catalogMap,
  selectedInstanceId,
  onSelectInstance,
  onMovePlacement,
  onDropLibraryComponent,
  defaultStandoffHeight,
  material,
  closure,
  floorThickness,
  viewMode,
  explodeAmount,
  xray,
  showBoards,
  showGrid,
  cameraRequest,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [dragReadout, setDragReadout] = useState<{
    label: string;
    x: number;
    z: number;
    overlapWith: string | null;
  } | null>(null);
  const [isDropOver, setIsDropOver] = useState(false);

  const onSelectRef = useRef(onSelectInstance);
  onSelectRef.current = onSelectInstance;
  const onMoveRef = useRef(onMovePlacement);
  onMoveRef.current = onMovePlacement;
  const placementsRef = useRef(placements);
  placementsRef.current = placements;
  const catalogMapRef = useRef(catalogMap);
  catalogMapRef.current = catalogMap;
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  const lastCameraSeqRef = useRef(0);
  const floorTRef = useRef(floorThickness);
  floorTRef.current = floorThickness;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const explodeRef = useRef(explodeAmount);
  explodeRef.current = explodeAmount;
  const showBoardsRef = useRef(showBoards);
  showBoardsRef.current = showBoards;

  // Store Three.js scene objects for incremental updates without remounting WebGL
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    baseMesh: THREE.Mesh;
    lidPivot: THREE.Group;
    lidMesh: THREE.Mesh;
    pinMesh: THREE.Mesh | null;
    boardsGroup: THREE.Group;
    plateMesh: THREE.Mesh;
    shadowMesh: THREE.Mesh;
    baseMat: THREE.MeshPhysicalMaterial;
    lidMat: THREE.MeshPhysicalMaterial;
    pinMat: THREE.MeshStandardMaterial;
    bumpTex: THREE.CanvasTexture;
    plateTex: THREE.CanvasTexture;
    shadowTex: THREE.CanvasTexture;
    requestRender: () => void;
    transitionActive: boolean;
    isSoftwareGl: boolean;
  } | null>(null);

  // Mount Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EAECEF');
    scene.fog = new THREE.Fog('#EAECEF', 320, 760);

    // Studio environment map for realistic PBR reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      1500
    );
    camera.position.set(112, 92, 128);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.minDistance = 26;
    controls.maxDistance = 480;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 10, 0);
    controls.update();

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight('#F4F8FF', '#CBD2DC', 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF7EC', 1.65);
    keyLight.position.set(95, 160, 105);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 420;
    keyLight.shadow.camera.left = -120;
    keyLight.shadow.camera.right = 120;
    keyLight.shadow.camera.top = 120;
    keyLight.shadow.camera.bottom = -120;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.04;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#D8E6FF', 0.72);
    rimLight.position.set(-100, 75, -110);
    scene.add(rimLight);

    // Procedural textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const bumpTex = createLayerLineBumpTexture();
    const plateTex = createBuildPlateTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    // Virtual 240x240mm build plate
    const plateMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({
        map: plateTex,
        roughness: 0.88,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    );
    plateMesh.rotation.x = -Math.PI / 2;
    plateMesh.position.y = -0.05;
    plateMesh.receiveShadow = true;
    scene.add(plateMesh);

    // Soft contact shadow directly beneath the case
    const shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 120),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.02;
    scene.add(shadowMesh);

    // Enclosure materials
    const baseMat = new THREE.MeshPhysicalMaterial({
      color: '#343A44',
      roughness: 0.72,
      metalness: 0.06,
      bumpMap: bumpTex,
      bumpScale: 0.14,
      side: THREE.DoubleSide,
    });
    const lidMat = new THREE.MeshPhysicalMaterial({
      color: '#454C58',
      roughness: 0.7,
      metalness: 0.06,
      bumpMap: bumpTex,
      bumpScale: 0.14,
      side: THREE.DoubleSide,
    });
    const pinMat = new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.2,
      metalness: 0.92,
    });

    const baseMesh = new THREE.Mesh(new THREE.BufferGeometry(), baseMat);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    scene.add(baseMesh);

    const lidPivot = new THREE.Group();
    scene.add(lidPivot);

    const lidMesh = new THREE.Mesh(new THREE.BufferGeometry(), lidMat);
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidPivot.add(lidMesh);

    const boardsGroup = new THREE.Group();
    scene.add(boardsGroup);

    // Coalesced on-demand renderer (software WebGL safe)
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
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

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsMore = false;
        const eng = engineRef.current;
        if (eng && eng.transitionActive) {
          const lambda = 9.0;
          const k = isSoftwareGl ? 1 : 1 - Math.exp(-lambda * dt);
          camera.position.lerp(_camTargetPos, k);
          controls.target.lerp(_camTargetLook, k);
          if (
            camera.position.distanceTo(_camTargetPos) < 0.25 &&
            controls.target.distanceTo(_camTargetLook) < 0.15
          ) {
            camera.position.copy(_camTargetPos);
            controls.target.copy(_camTargetLook);
            eng.transitionActive = false;
          } else {
            needsMore = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMore) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    // Cancel scripted camera transition immediately when user drags
    const onControlStart = () => {
      if (engineRef.current) engineRef.current.transitionActive = false;
    };
    const onControlChange = () => requestRender();
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Click-to-select & direct 3D drag-and-drop arrangement for PCB boards
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dragHit = new THREE.Vector3();
    let dragState: {
      instanceId: string;
      label: string;
      group: THREE.Object3D;
      plane: THREE.Plane;
      offsetX: number;
      offsetZ: number;
      startX: number;
      startY: number;
      moved: boolean;
    } | null = null;

    const getBoardRootGroup = (obj: THREE.Object3D): THREE.Object3D | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur.parent !== boardsGroup) {
        cur = cur.parent;
      }
      return cur;
    };

    const setPointerFromEvent = (e: PointerEvent | React.DragEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !showBoardsRef.current || viewModeRef.current === 'printbed') return;
      setPointerFromEvent(e);
      const hits = raycaster.intersectObjects(boardsGroup.children, true);
      if (hits.length === 0) return;

      const hitObj = hits[0].object;
      const hitId = hitObj.userData.instanceId as string | undefined;
      if (!hitId) return;

      const group = getBoardRootGroup(hitObj);
      const placement = placementsRef.current.find((p) => p.instanceId === hitId);
      if (!group || !placement) return;

      const worldY =
        floorTRef.current +
        placement.elevation +
        (viewModeRef.current === 'exploded' ? explodeRef.current * 14 : 0);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -worldY);
      if (!raycaster.ray.intersectPlane(plane, dragHit)) return;

      dragState = {
        instanceId: hitId,
        label: placement.label,
        group,
        plane,
        offsetX: dragHit.x - (group.position.x + boardsGroup.position.x),
        offsetZ: dragHit.z - (group.position.z + boardsGroup.position.z),
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      controls.enabled = false;
      if (engineRef.current) engineRef.current.transitionActive = false;
      renderer.domElement.style.cursor = 'grabbing';
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture errors
      }
      e.stopPropagation();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragState) {
        setPointerFromEvent(e);
        if (raycaster.ray.intersectPlane(dragState.plane, dragHit)) {
          const snap = e.shiftKey ? 2.0 : 0.5;
          const worldTargetX = dragHit.x - dragState.offsetX;
          const worldTargetZ = dragHit.z - dragState.offsetZ;
          const rawX = worldTargetX - boardsGroup.position.x;
          const rawZ = worldTargetZ - boardsGroup.position.z;
          const nextX = Math.max(-105, Math.min(105, Math.round(rawX / snap) * snap));
          const nextZ = Math.max(-105, Math.min(105, Math.round(rawZ / snap) * snap));

          if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 4) {
            dragState.moved = true;
          }
          dragState.group.position.x = nextX;
          dragState.group.position.z = nextZ;
          const previewList = placementsRef.current.map((p) =>
            p.instanceId === dragState!.instanceId ? { ...p, x: nextX, z: nextZ } : p
          );
          const hit = find3DCollisions(previewList, catalogMapRef.current, 0.2).find(
            (c) => c.aId === dragState!.instanceId || c.bId === dragState!.instanceId
          );
          const overlapWith = hit
            ? hit.aId === dragState.instanceId
              ? hit.bLabel
              : hit.aLabel
            : null;
          setDragReadout({ label: dragState.label, x: nextX, z: nextZ, overlapWith });
          requestRender();
        }
        return;
      }

      if (e.buttons !== 0 || !showBoardsRef.current || viewModeRef.current === 'printbed') return;
      setPointerFromEvent(e);
      const hits = raycaster.intersectObjects(boardsGroup.children, true);
      renderer.domElement.style.cursor =
        hits.length > 0 && hits[0].object.userData.instanceId ? 'move' : 'grab';
    };

    const endDrag = (e: PointerEvent) => {
      if (!dragState) return;
      const ds = dragState;
      dragState = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = 'grab';
      setDragReadout(null);
      try {
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore pointer capture errors
      }
      onSelectRef.current(ds.instanceId);
      if (ds.moved) {
        onMoveRef.current(ds.instanceId, ds.group.position.x, ds.group.position.z);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', endDrag);
    renderer.domElement.addEventListener('pointercancel', endDrag);

    // WebGL context loss guard
    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    engineRef.current = {
      renderer,
      scene,
      camera,
      controls,
      baseMesh,
      lidPivot,
      lidMesh,
      pinMesh: null,
      boardsGroup,
      plateMesh,
      shadowMesh,
      baseMat,
      lidMat,
      pinMat,
      bumpTex,
      plateTex,
      shadowTex,
      requestRender,
      transitionActive: false,
      isSoftwareGl,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', endDrag);
      renderer.domElement.removeEventListener('pointercancel', endDrag);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      bumpTex.dispose();
      plateTex.dispose();
      shadowTex.dispose();
      baseMat.dispose();
      lidMat.dispose();
      pinMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Sync enclosure geometry, PCBs, material finish, and view layout whenever parameters change
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    // Update base & lid geometry cleanly
    const oldBase = eng.baseMesh.geometry;
    eng.baseMesh.geometry = built.baseGeometry.clone();
    oldBase.dispose();

    const oldLid = eng.lidMesh.geometry;
    eng.lidMesh.geometry = built.lidGeometry.clone();
    oldLid.dispose();

    // Update optional hinge pin rod
    if (eng.pinMesh) {
      eng.scene.remove(eng.pinMesh);
      eng.pinMesh.geometry.dispose();
      eng.pinMesh = null;
    }
    if (built.hingePinGeometry && viewMode !== 'printbed') {
      const pinMesh = new THREE.Mesh(built.hingePinGeometry.clone(), eng.pinMat);
      pinMesh.castShadow = true;
      eng.scene.add(pinMesh);
      eng.pinMesh = pinMesh;
    }

    // Update material finish + X-Ray mode
    const isTransparent = xray || Boolean(material.transparent);
    const baseOpacity = xray ? 0.24 : material.opacity;
    const lidOpacity = xray ? 0.16 : material.opacity;

    eng.baseMat.color.set(material.color);
    eng.baseMat.roughness = material.roughness;
    eng.baseMat.metalness = material.metalness;
    eng.baseMat.transparent = isTransparent;
    eng.baseMat.opacity = baseOpacity;
    eng.baseMat.depthWrite = !xray;

    eng.lidMat.color.set(material.lidColor);
    eng.lidMat.roughness = material.roughness;
    eng.lidMat.metalness = material.metalness;
    eng.lidMat.transparent = isTransparent;
    eng.lidMat.opacity = lidOpacity;
    eng.lidMat.depthWrite = !xray;

    // Update grid and contact shadow
    eng.plateMesh.visible = showGrid || viewMode === 'printbed';
    eng.shadowMesh.scale.set(
      viewMode === 'printbed' ? (dims.outerWidth * 2 + 40) / 140 : (dims.outerWidth + 32) / 140,
      1,
      (dims.outerDepth + 32) / 120
    );

    // Rebuild PCB models inside enclosure
    while (eng.boardsGroup.children.length > 0) {
      const child = eng.boardsGroup.children[0];
      eng.boardsGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mm) => {
              if ('map' in mm && mm.map && mm.map !== eng.bumpTex) {
                (mm.map as THREE.Texture).dispose();
              }
            });
          }
        }
      });
    }

    const shouldShowBoards = showBoards && viewMode !== 'printbed';
    eng.boardsGroup.visible = shouldShowBoards;
    if (shouldShowBoards) {
      for (const p of placements) {
        const def = catalogMap.get(p.componentId);
        if (!def) continue;
        const pcb = buildPcbGroup(p, def, p.instanceId === selectedInstanceId, floorThickness);
        eng.boardsGroup.add(pcb);
      }
    }

    // Apply view mode transforms (assembled / exploded / open / printbed)
    // Shift boardsGroup by (-dims.centerX, y, -dims.centerZ) so the tight auto-sized
    // enclosure always stays neatly centered over (0, 0) on the build plate.
    eng.baseMesh.position.set(0, 0, 0);
    eng.baseMesh.rotation.set(0, 0, 0);
    eng.lidPivot.position.set(0, 0, 0);
    eng.lidPivot.rotation.set(0, 0, 0);
    eng.lidMesh.position.set(0, 0, 0);
    eng.lidMesh.rotation.set(0, 0, 0);
    eng.boardsGroup.position.set(-dims.centerX, 0, -dims.centerZ);

    if (viewMode === 'exploded') {
      const lift = 6 + explodeAmount * 52;
      eng.lidPivot.position.set(0, lift, 0);
      eng.boardsGroup.position.set(-dims.centerX, explodeAmount * 14, -dims.centerZ);
      if (eng.pinMesh) {
        eng.pinMesh.position.set(0, lift * 0.45, -14 * explodeAmount);
      }
    } else if (viewMode === 'open') {
      if (closure.type === 'hinge') {
        // Rotate lid cleanly around exact hinge barrel axis
        const pivot = built.hingePivot;
        eng.lidPivot.position.copy(pivot);
        eng.lidMesh.position.set(-pivot.x, -pivot.y, -pivot.z);
        // Open backward around X axis (negative angle opens top lid backward)
        eng.lidPivot.rotation.x = -THREE.MathUtils.degToRad(closure.hingeOpenAngle);
      } else {
        // Non-hinged open view: lift & place lid beside/behind tilted neatly
        eng.lidPivot.position.set(0, dims.outerHeight * 0.25 + 16, -(dims.outerDepth + 14));
        eng.lidPivot.rotation.x = -THREE.MathUtils.degToRad(68);
      }
    } else if (viewMode === 'printbed') {
      const gap = 12;
      const shiftX = (dims.outerWidth + gap) / 2;
      eng.baseMesh.position.set(-shiftX, 0, 0);
      // Flip lid upside-down so flat outer top sits at y = 0 ready for support-free printing
      eng.lidPivot.position.set(shiftX, dims.outerHeight, 0);
      eng.lidPivot.rotation.x = Math.PI;
    }

    eng.requestRender();
  }, [
    built,
    dims,
    placements,
    catalogMap,
    selectedInstanceId,
    material,
    closure,
    floorThickness,
    viewMode,
    explodeAmount,
    xray,
    showBoards,
    showGrid,
  ]);

  // Trigger smooth camera preset transitions ONLY when the user explicitly clicks a camera preset
  // (never hijack the user's orbit/zoom when dims or viewMode change!).
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !cameraRequest) return;
    if (cameraRequest.seq === lastCameraSeqRef.current) return;
    lastCameraSeqRef.current = cameraRequest.seq;

    const d = dimsRef.current;
    const vm = viewModeRef.current;
    const span =
      vm === 'printbed'
        ? Math.max(d.outerWidth * 2 + 24, d.outerDepth)
        : Math.max(d.outerWidth, d.outerDepth, d.outerHeight * 1.4);
    const dist = Math.max(88, span * 2.05);
    const midY = vm === 'printbed' ? 8 : vm === 'exploded' ? d.outerHeight * 0.9 : d.outerHeight * 0.45;

    _camTargetLook.set(0, midY, 0);

    if (cameraRequest.preset === 'top') {
      _camTargetPos.set(0, dist * 1.15, 0.1);
    } else if (cameraRequest.preset === 'front') {
      _camTargetPos.set(0, midY + 8, dist);
    } else if (cameraRequest.preset === 'side') {
      _camTargetPos.set(dist, midY + 10, 0);
    } else {
      _camTargetPos.set(dist * 0.72, dist * 0.58, dist * 0.82);
    }

    eng.transitionActive = true;
    eng.requestRender();
  }, [cameraRequest]);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onDropLibraryComponent) return;
    if (e.dataTransfer.types.includes('application/x-caseforge-component')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDropOver) setIsDropOver(true);
    }
  };

  const handleDragLeave = () => {
    if (isDropOver) setIsDropOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDropOver(false);
    if (!onDropLibraryComponent) return;
    const compId = e.dataTransfer.getData('application/x-caseforge-component');
    if (!compId) return;
    e.preventDefault();

    const eng = engineRef.current;
    if (!eng) {
      onDropLibraryComponent(compId, 0, 0);
      return;
    }

    const rect = eng.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, eng.camera);
    const worldY =
      floorThickness +
      defaultStandoffHeight +
      (viewMode === 'exploded' ? explodeAmount * 14 : 0);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -worldY);
    const hit = new THREE.Vector3();
    if (rc.ray.intersectPlane(plane, hit)) {
      const x = Math.max(-85, Math.min(85, Math.round((hit.x + dims.centerX) * 2) / 2));
      const z = Math.max(-85, Math.min(85, Math.round((hit.z + dims.centerZ) * 2) / 2));
      onDropLibraryComponent(compId, x, z);
    } else {
      onDropLibraryComponent(compId, 0, 0);
    }
  };

  return (
    <div
      className={`relative w-full h-full bg-[#EAECEF] ${isDropOver ? 'ring-2 ring-inset ring-[#D95B16]' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      {dragReadout && (
        <div
          className={`pointer-events-none fixed top-[66px] left-1/2 -translate-x-1/2 z-30 text-white px-3 py-1.5 rounded-lg text-[11px] font-mono tabular-nums shadow-md ${
            dragReadout.overlapWith ? 'bg-[#B45309]' : 'bg-[#111827]'
          }`}
        >
          {dragReadout.label} · X {dragReadout.x.toFixed(1)} · Z {dragReadout.z.toFixed(1)} mm
          {dragReadout.overlapWith ? ` · Overlaps ${dragReadout.overlapWith}` : ''}
        </div>
      )}
      {isDropOver && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="bg-[#111827]/85 text-white px-4 py-2 rounded-lg text-xs font-medium shadow-lg">
            Drop component onto enclosure floor
          </div>
        </div>
      )}
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#EAECEF] text-[#111827] z-30">
          <div className="bg-white border border-[#D4D8DF] rounded-lg px-6 py-4 text-center shadow-sm">
            <p className="text-sm font-semibold">3D viewport context paused</p>
            <p className="text-xs text-[#64748B] mt-1">
              Graphics context was reset by the browser. Reload the page if the model does not reappear.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
