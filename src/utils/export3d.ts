import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import {
  CaseProject,
  ComputedDimensions,
  ElectronicComponentDef,
  MaterialFinish,
  PrintStats,
} from '../types';
import { BuiltCaseGeometries } from '../geometry/caseGeometry';

const PROJECTS_STORAGE_KEY = 'caseforge_saved_projects_v1';
const CUSTOM_COMPONENTS_KEY = 'caseforge_custom_components_v1';

/**
 * Helper to trigger a browser file download without popups.
 */
function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeFileBase(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'caseforge-enclosure';
}

/**
 * Rotates a Y-up Three.js geometry into slicer Z-up orientation sitting flat on Z = 0.
 */
function orientForPrintBedZUp(geo: THREE.BufferGeometry, flipUpsideDown: boolean): THREE.BufferGeometry {
  const clone = geo.clone();
  if (flipUpsideDown) {
    // Flip lid upside down so its flat top prints directly on the bed without supports
    clone.rotateX(Math.PI);
  }
  // Convert Three.js Y-up -> Slicer Z-up: rotate +90° around X so +Y becomes +Z
  clone.rotateX(Math.PI / 2);
  clone.computeBoundingBox();
  if (clone.boundingBox) {
    const bb = clone.boundingBox;
    const cx = (bb.min.x + bb.max.x) / 2;
    const cy = (bb.min.y + bb.max.y) / 2;
    clone.translate(-cx, -cy, -bb.min.z);
  }
  return clone;
}

export function exportPartStl(
  built: BuiltCaseGeometries,
  projectName: string,
  part: 'base' | 'lid' | 'plate',
  dims: ComputedDimensions
) {
  const exporter = new STLExporter();
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();

  if (part === 'base') {
    const g = orientForPrintBedZUp(built.baseGeometry, false);
    group.add(new THREE.Mesh(g, mat));
  } else if (part === 'lid') {
    const g = orientForPrintBedZUp(built.lidGeometry, true);
    group.add(new THREE.Mesh(g, mat));
  } else {
    const gap = 12;
    const baseG = orientForPrintBedZUp(built.baseGeometry, false);
    const lidG = orientForPrintBedZUp(built.lidGeometry, true);
    baseG.computeBoundingBox();
    lidG.computeBoundingBox();
    const baseW = baseG.boundingBox ? baseG.boundingBox.max.x - baseG.boundingBox.min.x : dims.outerWidth;
    const lidW = lidG.boundingBox ? lidG.boundingBox.max.x - lidG.boundingBox.min.x : dims.outerWidth;
    baseG.translate(-(lidW + gap) / 2, 0, 0);
    lidG.translate((baseW + gap) / 2, 0, 0);
    group.add(new THREE.Mesh(baseG, mat));
    group.add(new THREE.Mesh(lidG, mat));
  }

  group.updateMatrixWorld(true);
  const result = exporter.parse(group, { binary: true });
  const buffer = result instanceof DataView ? (result.buffer as ArrayBuffer) : new ArrayBuffer(0);
  const blob = new Blob([buffer], { type: 'application/octet-stream' });

  // Clean temporary geometries
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      (child as THREE.Mesh).geometry.dispose();
    }
  });
  mat.dispose();

  const suffix = part === 'plate' ? 'print-plate' : part;
  triggerDownload(blob, `${safeFileBase(projectName)}-${suffix}.stl`);
}

export function exportEnclosureObj(
  built: BuiltCaseGeometries,
  projectName: string,
  dims: ComputedDimensions
) {
  const exporter = new OBJExporter();
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();

  const baseG = orientForPrintBedZUp(built.baseGeometry, false);
  const lidG = orientForPrintBedZUp(built.lidGeometry, true);
  baseG.translate(-(dims.outerWidth + 12) / 2, 0, 0);
  lidG.translate((dims.outerWidth + 12) / 2, 0, 0);

  const baseMesh = new THREE.Mesh(baseG, mat);
  baseMesh.name = 'EnclosureBase';
  const lidMesh = new THREE.Mesh(lidG, mat);
  lidMesh.name = 'EnclosureLid';

  group.add(baseMesh, lidMesh);
  group.updateMatrixWorld(true);

  const objText = exporter.parse(group);
  const blob = new Blob([objText], { type: 'text/plain;charset=utf-8' });
  baseG.dispose();
  lidG.dispose();
  mat.dispose();

  triggerDownload(blob, `${safeFileBase(projectName)}-print-plate.obj`);
}

export function exportProjectJson(project: CaseProject) {
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  triggerDownload(blob, `${safeFileBase(project.name)}.caseforge.json`);
}

export function computePrintStats(
  built: BuiltCaseGeometries,
  dims: ComputedDimensions,
  material: MaterialFinish
): PrintStats {
  const totalVol = built.baseVolumeCm3 + built.lidVolumeCm3;
  // Heuristic assumes ~30% effective shell/infill mass ratio vs pure solid
  // Wait: thin walls (2-3mm) are mostly perimeters (~82-90% solid!). Use 0.85 for accuracy!
  const estimatedGrams = totalVol * material.printDensity * 0.85;
  // Rough FDM volumetric flow rate estimate (~4.2 cm³/min at 0.2mm layers)
  const estimatedMinutes = Math.max(12, Math.round(totalVol * 2.1 + 8));

  return {
    baseVolumeCm3: Math.round(built.baseVolumeCm3 * 10) / 10,
    lidVolumeCm3: Math.round(built.lidVolumeCm3 * 10) / 10,
    totalVolumeCm3: Math.round(totalVol * 10) / 10,
    estimatedGrams: Math.round(estimatedGrams * 10) / 10,
    triangleCount: built.baseTriangleCount + built.lidTriangleCount,
    printBedWidth: Math.round((dims.outerWidth * 2 + 12) * 10) / 10,
    printBedDepth: Math.round(dims.outerDepth * 10) / 10,
    printBedHeight: Math.round(Math.max(dims.baseHeight, dims.lidHeight) * 10) / 10,
    estimatedMinutes,
  };
}

export function loadSavedProjects(): CaseProject[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjectsToStorage(projects: CaseProject[]) {
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCustomComponents(): ElectronicComponentDef[] {
  try {
    const raw = localStorage.getItem(CUSTOM_COMPONENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomComponentsToStorage(components: ElectronicComponentDef[]) {
  try {
    localStorage.setItem(CUSTOM_COMPONENTS_KEY, JSON.stringify(components));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
