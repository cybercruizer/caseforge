import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getScrewSpec } from '../catalog/components';
import {
  ClosureConfig,
  ComputedDimensions,
  CutoutShape,
  CutoutSpec,
  ElectronicComponentDef,
  EnclosureConfig,
  PlacedComponent,
  VentStyle,
  WallSide,
} from '../types';
import { getWorldMountingHoles } from '../utils/layout';

export interface BuiltCaseGeometries {
  baseGeometry: THREE.BufferGeometry;
  lidGeometry: THREE.BufferGeometry;
  hingePinGeometry: THREE.BufferGeometry | null;
  hingePivot: THREE.Vector3;
  baseTriangleCount: number;
  lidTriangleCount: number;
  baseVolumeCm3: number;
  lidVolumeCm3: number;
}

/**
 * Normalizes a BufferGeometry into non-indexed format with position + normal only
 * so mergeGeometries never fails due to mismatched UV/index attributes.
 */
function normalizeGeo(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  // Remove UV / color / tangent attributes that may differ between Extrude and Box
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') {
      g.deleteAttribute(key);
    }
  }
  // Ensure clean normals for STL slicing
  g.computeVertexNormals();
  return g;
}

function safeMerge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const valid = list.filter((g) => g && g.getAttribute('position')?.count > 0).map(normalizeGeo);
  if (valid.length === 0) {
    return normalizeGeo(new THREE.BoxGeometry(1, 1, 1));
  }
  const merged = mergeGeometries(valid, false);
  valid.forEach((g) => g.dispose());
  if (!merged) {
    return normalizeGeo(new THREE.BoxGeometry(1, 1, 1));
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Exact signed volume calculation in mm³ converted to cm³.
 */
export function computeGeometryVolumeCm3(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  if (!pos) return 0;
  let vol = 0;
  const ax = new THREE.Vector3();
  const bx = new THREE.Vector3();
  const cx = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    ax.fromBufferAttribute(pos, i);
    bx.fromBufferAttribute(pos, i + 1);
    cx.fromBufferAttribute(pos, i + 2);
    cross.crossVectors(bx, cx);
    vol += ax.dot(cross) / 6.0;
  }
  return Math.abs(vol) / 1000.0;
}

/**
 * Creates a rounded rectangle THREE.Shape centered at (0, 0).
 */
export function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.max(0, Math.min(r, hw - 0.05, hh - 0.05));

  if (cr < 0.05) {
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw, -hh);
    shape.lineTo(hw, hh);
    shape.lineTo(-hw, hh);
    shape.closePath();
    return shape;
  }

  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hh - cr);
  shape.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
  shape.lineTo(-hw + cr, hh);
  shape.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hh + cr);
  shape.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

/**
 * Creates a closed cutout THREE.Path (CW winding for holes inside CCW shape).
 */
function createCutoutPath(
  cx: number,
  cy: number,
  w: number,
  h: number,
  shape: CutoutShape,
  cornerRadius: number
): THREE.Path {
  const path = new THREE.Path();
  if (shape === 'round') {
    const r = Math.max(0.4, w / 2);
    path.absarc(cx, cy, r, 0, Math.PI * 2, true);
    return path;
  }

  const hw = Math.max(0.4, w / 2);
  const hh = Math.max(0.4, h / 2);
  let r = Math.max(0, cornerRadius);
  if (shape === 'slot') r = Math.min(hw, hh);
  if (shape === 'usb-c') r = Math.min(hh, hw, 2.2);
  if (shape === 'micro-usb') r = Math.min(hh * 0.55, 1.3);
  if (shape === 'barrel') {
    path.absarc(cx, cy, Math.max(hw, hh), 0, Math.PI * 2, true);
    return path;
  }
  r = Math.min(r, hw - 0.05, hh - 0.05);

  if (r < 0.08) {
    path.moveTo(cx - hw, cy - hh);
    path.lineTo(cx - hw, cy + hh);
    path.lineTo(cx + hw, cy + hh);
    path.lineTo(cx + hw, cy - hh);
    path.closePath();
    return path;
  }

  // Clockwise rounded rect path
  path.moveTo(cx - hw + r, cy - hh);
  path.absarc(cx - hw + r, cy - hh + r, r, -Math.PI / 2, -Math.PI, true);
  path.lineTo(cx - hw, cy + hh - r);
  path.absarc(cx - hw + r, cy + hh - r, r, Math.PI, Math.PI / 2, true);
  path.lineTo(cx + hw - r, cy + hh);
  path.absarc(cx + hw - r, cy + hh - r, r, Math.PI / 2, 0, true);
  path.lineTo(cx + hw, cy - hh + r);
  path.absarc(cx + hw - r, cy - hh + r, r, 0, -Math.PI / 2, true);
  path.closePath();
  return path;
}

/**
 * Checks if a cutout rectangle stays within the safe bounds of a wall shape before adding it as a hole
 * (prevents degenerate/self-intersecting ExtrudeGeometry contours).
 */
function clampHoleToBounds(
  cx: number,
  cy: number,
  w: number,
  h: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): { cx: number; cy: number; w: number; h: number } | null {
  const safeMinX = minX + 0.35;
  const safeMaxX = maxX - 0.35;
  const safeMinY = minY + 0.35;
  const safeMaxY = maxY - 0.35;

  const left = Math.max(safeMinX, cx - w / 2);
  const right = Math.min(safeMaxX, cx + w / 2);
  const bottom = Math.max(safeMinY, cy - h / 2);
  const top = Math.min(safeMaxY, cy + h / 2);

  const cw = right - left;
  const ch = top - bottom;
  if (cw < 0.8 || ch < 0.8) return null;
  return {
    cx: (left + right) / 2,
    cy: (bottom + top) / 2,
    w: cw,
    h: ch,
  };
}

/**
 * Creates one extruded quarter-ring corner pillar connecting two straight walls seamlessly.
 */
function createCornerPillar(
  outerR: number,
  innerR: number,
  height: number,
  wallT: number,
  centerX: number,
  centerZ: number,
  baseY: number,
  startAngle: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rOut = Math.max(outerR, wallT + 0.05);
  const rIn = Math.max(0, Math.min(innerR, rOut - 0.4));

  shape.absarc(0, 0, rOut, startAngle, startAngle + Math.PI / 2, false);
  if (rIn > 0.08) {
    shape.absarc(0, 0, rIn, startAngle + Math.PI / 2, startAngle, true);
  } else {
    shape.lineTo(0, 0);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 14,
  });
  // Extrude runs along +Z; rotate -PI/2 around X so extrusion runs +Y
  geo.rotateX(-Math.PI / 2);
  geo.translate(centerX, baseY, centerZ);
  return geo;
}

function rectsOverlap(
  a: { cx: number; cy: number; w: number; h: number },
  b: { cx: number; cy: number; w: number; h: number },
  margin = 1.8
): boolean {
  return (
    Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + margin &&
    Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + margin
  );
}

interface HoleObstacle {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/**
 * Creates a closed clockwise stadium (rounded slot) path rotated around (cx, cy).
 */
function createRotatedSlotPath(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angleRad: number
): THREE.Path {
  const path = new THREE.Path();
  const hw = Math.max(0.4, w / 2);
  const hh = Math.max(0.4, h / 2);
  const r = Math.min(hw, hh);
  const segs = 6;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);

  const pts: [number, number][] = [];
  if (hh >= hw) {
    const straight = Math.max(0, hh - r);
    // Top semicircle CW: PI -> 0
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI - (i / segs) * Math.PI;
      pts.push([Math.cos(a) * r, straight + Math.sin(a) * r]);
    }
    // Bottom semicircle CW: 0 -> -PI
    for (let i = 0; i <= segs; i++) {
      const a = -(i / segs) * Math.PI;
      pts.push([Math.cos(a) * r, -straight + Math.sin(a) * r]);
    }
  } else {
    const straight = Math.max(0, hw - r);
    // Right semicircle CW: PI/2 -> -PI/2
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI / 2 - (i / segs) * Math.PI;
      pts.push([straight + Math.cos(a) * r, Math.sin(a) * r]);
    }
    // Left semicircle CW: -PI/2 -> -3PI/2
    for (let i = 0; i <= segs; i++) {
      const a = -Math.PI / 2 - (i / segs) * Math.PI;
      pts.push([-straight + Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  for (let i = 0; i < pts.length; i++) {
    const [px, py] = pts[i];
    const rx = cx + px * cos - py * sin;
    const ry = cy + px * sin + py * cos;
    if (i === 0) path.moveTo(rx, ry);
    else path.lineTo(rx, ry);
  }
  path.closePath();
  return path;
}

/**
 * Creates a closed clockwise regular hexagon path centered at (cx, cy).
 */
function createHexPath(cx: number, cy: number, radius: number): THREE.Path {
  const path = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    // Strictly CW winding
    const a = -i * (Math.PI / 3) - Math.PI / 6;
    const px = cx + Math.cos(a) * radius;
    const py = cy + Math.sin(a) * radius;
    if (i === 0) path.moveTo(px, py);
    else path.lineTo(px, py);
  }
  path.closePath();
  return path;
}

function getRotatedAabb(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angleRad: number
): HoleObstacle {
  const c = Math.abs(Math.cos(angleRad));
  const s = Math.abs(Math.sin(angleRad));
  return {
    cx,
    cy,
    w: c * w + s * h,
    h: s * w + c * h,
  };
}

function isBoxInside(
  box: HoleObstacle,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  edgePad = 0.85
): boolean {
  return (
    box.cx - box.w / 2 >= minX + edgePad &&
    box.cx + box.w / 2 <= maxX - edgePad &&
    box.cy - box.h / 2 >= minY + edgePad &&
    box.cy + box.h / 2 <= maxY - edgePad
  );
}

/**
 * Generates clockwise THREE.Path vent cutouts for any supported VentStyle inside a safe rectangle,
 * skipping any individual vent hole that would collide with ports or screw bosses.
 */
function generateVentHolePaths(
  style: VentStyle,
  centerX: number,
  centerY: number,
  availW: number,
  availH: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  slotCount: number,
  slotWidth: number,
  angleDeg: number,
  obstacles: HoleObstacle[],
  obstacleMargin: number
): THREE.Path[] {
  const paths: THREE.Path[] = [];
  if (availW < 6 || availH < 4.5) return paths;

  const count = Math.max(2, Math.min(10, slotCount));
  const slotW = Math.max(1.4, Math.min(4.0, slotWidth));
  const clampedAngle = THREE.MathUtils.degToRad(Math.max(15, Math.min(60, angleDeg || 35)));

  const canPlace = (box: HoleObstacle) =>
    isBoxInside(box, minX, maxX, minY, maxY, 0.9) &&
    !obstacles.some((o) => rectsOverlap(box, o, obstacleMargin));

  if (style === 'classic') {
    const pitch = slotW + 3.0;
    const startX = centerX - ((count - 1) * pitch) / 2;
    const slotH = Math.min(availH, 24);
    for (let i = 0; i < count; i++) {
      const cx = startX + i * pitch;
      const box = { cx, cy: centerY, w: slotW, h: slotH };
      if (!canPlace(box)) continue;
      paths.push(createCutoutPath(cx, centerY, slotW, slotH, 'slot', slotW / 2));
    }
    return paths;
  }

  if (style === 'tilt') {
    const pitch = slotW + 3.4;
    const startX = centerX - ((count - 1) * pitch) / 2;
    // Scale slot length safely so tilted vertical projection fits comfortably inside availH
    const maxLenByH = (availH - slotW * Math.abs(Math.sin(clampedAngle))) / Math.max(0.45, Math.abs(Math.cos(clampedAngle)));
    const slotH = Math.min(24, Math.max(4.5, maxLenByH * 0.92));
    for (let i = 0; i < count; i++) {
      const cx = startX + i * pitch;
      const box = getRotatedAabb(cx, centerY, slotW, slotH, clampedAngle);
      if (!canPlace(box)) continue;
      paths.push(createRotatedSlotPath(cx, centerY, slotW, slotH, clampedAngle));
    }
    return paths;
  }

  if (style === 'chevron') {
    // Symmetric chevron V-wings flanking center axis (or 2 stacked rows on tall top lids)
    const pairs = Math.max(1, Math.ceil(count / 2));
    const wingGap = 4.0;
    const pitch = slotW + 3.2;
    const maxLenByH = (availH - slotW * Math.abs(Math.sin(clampedAngle))) / Math.max(0.45, Math.abs(Math.cos(clampedAngle)));
    const isTall = availH > 18;
    const rows = isTall ? 2 : 1;
    const rowSpacing = isTall ? availH * 0.44 : 0;
    const slotH = Math.min(
      isTall ? availH * 0.42 : 20,
      Math.max(4.0, (maxLenByH / rows) * (rows > 1 ? 0.85 : 0.92))
    );

    for (let r = 0; r < rows; r++) {
      const ry = rows === 1 ? centerY : centerY + (r === 0 ? -rowSpacing / 2 : rowSpacing / 2);
      for (let i = 0; i < pairs; i++) {
        const dx = wingGap / 2 + slotW * 0.6 + i * pitch;
        // Left wing tilted +angle, right wing tilted -angle (forms clean chevron V)
        const angleLeft = clampedAngle;
        const angleRight = -clampedAngle;

        const leftBox = getRotatedAabb(centerX - dx, ry, slotW, slotH, angleLeft);
        if (canPlace(leftBox)) {
          paths.push(createRotatedSlotPath(centerX - dx, ry, slotW, slotH, angleLeft));
        }
        const rightBox = getRotatedAabb(centerX + dx, ry, slotW, slotH, angleRight);
        if (canPlace(rightBox)) {
          paths.push(createRotatedSlotPath(centerX + dx, ry, slotW, slotH, angleRight));
        }
      }
    }
    return paths;
  }

  if (style === 'honeycomb') {
    const hexR = Math.max(1.8, Math.min(3.2, slotW * 1.1));
    const rib = 1.6;
    const dx = Math.sqrt(3) * hexR + rib;
    const dy = 1.5 * hexR + rib * 0.86;
    const cols = Math.max(2, Math.min(count + 2, Math.floor((availW - hexR * 2) / dx) + 1));
    const rows = Math.max(1, Math.min(5, Math.floor((availH - hexR * 2) / dy) + 1));
    const totalH = (rows - 1) * dy;

    for (let r = 0; r < rows; r++) {
      const rowOffset = r % 2 === 1 ? dx / 2 : 0;
      const rowCols = r % 2 === 1 ? Math.max(1, cols - 1) : cols;
      const rowW = (rowCols - 1) * dx;
      const py = centerY - totalH / 2 + r * dy;
      for (let c = 0; c < rowCols; c++) {
        const px = centerX - rowW / 2 + c * dx + (r % 2 === 1 ? 0 : 0);
        // Keep staggered rows centered symmetrically
        const centeredX = r % 2 === 1 ? centerX - ((cols - 2) * dx) / 2 + c * dx : centerX - ((cols - 1) * dx) / 2 + c * dx;
        const fx = Number.isFinite(centeredX) ? centeredX : px + rowOffset;
        const box = { cx: fx, cy: py, w: hexR * 1.85, h: hexR * 2.0 };
        if (!canPlace(box)) continue;
        paths.push(createHexPath(fx, py, hexR));
      }
    }
    return paths;
  }

  if (style === 'round') {
    const dotR = Math.max(1.3, Math.min(2.6, slotW * 0.82));
    const rib = 1.8;
    const step = dotR * 2 + rib;
    const cols = Math.max(2, Math.min(count + 3, Math.floor((availW - dotR * 2) / step) + 1));
    const rows = Math.max(1, Math.min(5, Math.floor((availH - dotR * 2) / (step * 0.88)) + 1));
    const totalH = (rows - 1) * step * 0.88;

    for (let r = 0; r < rows; r++) {
      const rowCols = r % 2 === 1 ? Math.max(1, cols - 1) : cols;
      const py = centerY - totalH / 2 + r * step * 0.88;
      for (let c = 0; c < rowCols; c++) {
        const px = centerX - ((rowCols - 1) * step) / 2 + c * step;
        const box = { cx: px, cy: py, w: dotR * 2, h: dotR * 2 };
        if (!canPlace(box)) continue;
        paths.push(createCutoutPath(px, py, dotR * 2, dotR * 2, 'round', dotR));
      }
    }
    return paths;
  }

  // 'cross': clean stacked horizontal louver slits
  const rows = Math.max(2, Math.min(5, Math.min(count, Math.floor((availH + 2.2) / (slotW + 2.4)))));
  const pitchY = slotW + 2.4;
  const startY = centerY - ((rows - 1) * pitchY) / 2;
  const slitLen = Math.min(availW * 0.72, 26);
  for (let r = 0; r < rows; r++) {
    const py = startY + r * pitchY;
    const box = { cx: centerX, cy: py, w: slitLen, h: slotW };
    if (!canPlace(box)) continue;
    paths.push(createCutoutPath(centerX, py, slitLen, slotW, 'slot', slotW / 2));
  }
  return paths;
}

/**
 * Builds a straight wall panel spanning [ -span/2, +span/2 ] horizontally and [ yBottom, yTop ] vertically,
 * cutting out any ports and adding styled ventilation holes that maintain a safe printable gap from ports.
 */
function buildWallPanel(
  side: WallSide,
  span: number,
  yBottom: number,
  yTop: number,
  wallT: number,
  innerOffset: number,
  cutouts: CutoutSpec[],
  enclosure: EnclosureConfig | null,
  includeVents: boolean
): THREE.BufferGeometry | null {
  const panelH = yTop - yBottom;
  if (panelH < 0.25 || span < 0.5) return null;

  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, yBottom);
  shape.lineTo(span / 2, yBottom);
  shape.lineTo(span / 2, yTop);
  shape.lineTo(-span / 2, yTop);
  shape.closePath();

  const placedCutouts: HoleObstacle[] = [];

  // 1. Place all port / custom cutouts first (highest priority)
  for (const hole of cutouts) {
    const clamped = clampHoleToBounds(
      hole.offsetX,
      hole.offsetY,
      hole.width,
      hole.height,
      -span / 2,
      span / 2,
      yBottom,
      yTop
    );
    if (!clamped) continue;
    placedCutouts.push(clamped);
    shape.holes.push(
      createCutoutPath(
        clamped.cx,
        clamped.cy,
        clamped.w,
        clamped.h,
        hole.shape,
        hole.cornerRadius
      )
    );
  }

  // 2. Add styled ventilation pattern (auto-skips any hole colliding with a port cutout)
  if (
    includeVents &&
    enclosure &&
    (side === 'left' || side === 'right') &&
    (enclosure.ventLocation === 'sides' || enclosure.ventLocation === 'both')
  ) {
    const usableH = Math.max(4.5, Math.min(13.5, (panelH - 4.5) * 0.78));
    const centerY = yBottom + panelH * 0.52;
    const ventPaths = generateVentHolePaths(
      enclosure.ventStyle ?? 'classic',
      0,
      centerY,
      span - 4.0,
      usableH,
      -span / 2,
      span / 2,
      yBottom,
      yTop,
      enclosure.ventSlotCount,
      enclosure.ventSlotWidth,
      enclosure.ventAngle ?? 35,
      placedCutouts,
      1.8
    );
    for (const vp of ventPaths) {
      shape.holes.push(vp);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: wallT,
    bevelEnabled: false,
    curveSegments: 12,
  });

  if (side === 'front') {
    geo.translate(0, 0, innerOffset);
  } else if (side === 'back') {
    geo.rotateY(Math.PI);
    geo.translate(0, 0, -innerOffset);
  } else if (side === 'right') {
    geo.rotateY(Math.PI / 2);
    geo.translate(innerOffset, 0, 0);
  } else if (side === 'left') {
    geo.rotateY(-Math.PI / 2);
    geo.translate(-innerOffset, 0, 0);
  }

  return geo;
}

/**
 * Builds the 4 vertical walls (straight panels + 4 rounded corner pillars) between yBottom and yTop.
 */
function buildShellWalls(
  dims: ComputedDimensions,
  yBottom: number,
  yTop: number,
  cutouts: CutoutSpec[],
  enclosure: EnclosureConfig,
  includeVents: boolean
): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const { outerWidth: ow, outerDepth: od, innerWidth: iw, innerDepth: id, wallThickness: wt, effectiveCornerRadius: cr } = dims;
  const h = yTop - yBottom;
  if (h < 0.25) return parts;

  // Overlap slightly into corner pillars when r = 0 so edges are watertight
  const cornerSpan = Math.max(wt, cr);
  const frontBackSpan = Math.max(2, ow - cornerSpan * 2 + 0.04);
  const leftRightSpan = Math.max(2, od - cornerSpan * 2 + 0.04);

  const bySide = (s: WallSide) => cutouts.filter((c) => c.enabled && c.side === s);

  const frontWall = buildWallPanel(
    'front',
    frontBackSpan,
    yBottom,
    yTop,
    wt,
    id / 2,
    bySide('front'),
    enclosure,
    false
  );
  if (frontWall) parts.push(frontWall);

  const backWall = buildWallPanel(
    'back',
    frontBackSpan,
    yBottom,
    yTop,
    wt,
    id / 2,
    bySide('back'),
    enclosure,
    false
  );
  if (backWall) parts.push(backWall);

  const rightWall = buildWallPanel(
    'right',
    leftRightSpan,
    yBottom,
    yTop,
    wt,
    iw / 2,
    bySide('right'),
    enclosure,
    includeVents
  );
  if (rightWall) parts.push(rightWall);

  const leftWall = buildWallPanel(
    'left',
    leftRightSpan,
    yBottom,
    yTop,
    wt,
    iw / 2,
    bySide('left'),
    enclosure,
    includeVents
  );
  if (leftWall) parts.push(leftWall);

  // Corner pillars (or sharp square corner blocks when cr < 0.1)
  if (cr >= 0.1) {
    const innerR = Math.max(0, cr - wt);
    const cx = ow / 2 - cr;
    const cz = od / 2 - cr;
    // Notice after rotateX(-PI/2): 2D (+X,+Y) -> 3D (+X,-Z)
    // Back-right (+X, -Z): angle 0 -> PI/2
    parts.push(createCornerPillar(cr, innerR, h, wt, cx, -cz, yBottom, 0));
    // Back-left (-X, -Z): angle PI/2 -> PI
    parts.push(createCornerPillar(cr, innerR, h, wt, -cx, -cz, yBottom, Math.PI / 2));
    // Front-left (-X, +Z): angle PI -> 3PI/2
    parts.push(createCornerPillar(cr, innerR, h, wt, -cx, cz, yBottom, Math.PI));
    // Front-right (+X, +Z): angle 3PI/2 -> 2PI
    parts.push(createCornerPillar(cr, innerR, h, wt, cx, cz, yBottom, Math.PI * 1.5));
  } else {
    const corners = [
      [iw / 2 + wt / 2, id / 2 + wt / 2],
      [-iw / 2 - wt / 2, id / 2 + wt / 2],
      [iw / 2 + wt / 2, -id / 2 - wt / 2],
      [-iw / 2 - wt / 2, -id / 2 - wt / 2],
    ];
    for (const [cx, cz] of corners) {
      const box = new THREE.BoxGeometry(wt + 0.04, h, wt + 0.04);
      box.translate(cx, yBottom + h / 2, cz);
      parts.push(box);
    }
  }

  return parts;
}

/**
 * Builds an annular hollow cylinder (standoff / screw boss / hinge knuckle).
 */
function createHollowCylinder(
  outerR: number,
  innerR: number,
  height: number,
  segments = 20
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  if (innerR > 0.15 && innerR < outerR - 0.25) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: segments,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Builds an inner perimeter alignment rim (lip) so snap-fit / friction lids self-center securely.
 */
function buildPerimeterLip(
  dims: ComputedDimensions,
  yBottom: number,
  height: number,
  tolerance: number
): THREE.BufferGeometry {
  const lipT = Math.max(1.0, Math.min(1.8, dims.wallThickness * 0.55));
  const outerW = Math.max(10, dims.innerWidth - tolerance * 2);
  const outerD = Math.max(10, dims.innerDepth - tolerance * 2);
  const innerW = Math.max(6, outerW - lipT * 2);
  const innerD = Math.max(6, outerD - lipT * 2);
  const outerR = Math.max(0.2, dims.effectiveCornerRadius - dims.wallThickness - tolerance);
  const innerR = Math.max(0, outerR - lipT);

  const shape = createRoundedRectShape(outerW, outerD, outerR);
  const holeRect = createRoundedRectShape(innerW, innerD, innerR);
  const holePath = new THREE.Path(holeRect.getPoints(24).reverse());
  shape.holes.push(holePath);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom, 0);
  return geo;
}

/**
 * Builds external wall-mounting screw ears/flanges on the left and right base edges.
 */
function buildMountingEars(dims: ComputedDimensions, thickness: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const earW = 12;
  const earD = Math.min(20, dims.outerDepth * 0.52);
  const holeR = 2.2;
  const zOffsets = dims.outerDepth > 68 ? [-dims.outerDepth * 0.28, dims.outerDepth * 0.28] : [0];

  for (const side of [-1, 1]) {
    for (const zo of zOffsets) {
      const shape = createRoundedRectShape(earW + 3, earD, earD * 0.42);
      const hole = new THREE.Path();
      hole.absarc(side * 1.4, 0, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: false,
        curveSegments: 14,
      });
      geo.rotateX(-Math.PI / 2);
      geo.translate(side * (dims.outerWidth / 2 + earW / 2 - 1.5), 0, zo);
      parts.push(geo);
    }
  }
  return parts;
}

/**
 * Builds screw boss positions inside the 4 enclosure corners.
 */
function getCornerBossCoords(dims: ComputedDimensions, bossOuter: number): [number, number][] {
  const inset = Math.max(bossOuter * 0.48, dims.effectiveCornerRadius * 0.3);
  const x = Math.max(6, dims.innerWidth / 2 - inset);
  const z = Math.max(6, dims.innerDepth / 2 - inset);
  return [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z],
  ];
}

function roundElevationKey(elev: number): number {
  return Math.round(elev * 2) / 2;
}

/**
 * Main parametric enclosure generator returning watertight base + lid geometries
 * and accurate physical print metrics.
 */
export function buildEnclosureGeometries(
  dims: ComputedDimensions,
  enclosure: EnclosureConfig,
  closure: ClosureConfig,
  worldPlacements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  allCutouts: CutoutSpec[]
): BuiltCaseGeometries {
  const baseParts: THREE.BufferGeometry[] = [];
  const lidParts: THREE.BufferGeometry[] = [];

  // Map placements into enclosure-local coordinates centered at (0, 0)
  const placements =
    dims.centerX !== 0 || dims.centerZ !== 0
      ? worldPlacements.map((p) => ({
          ...p,
          x: p.x - dims.centerX,
          z: p.z - dims.centerZ,
        }))
      : worldPlacements;

  const { outerWidth: ow, outerDepth: od, outerHeight: oh, baseHeight, lidHeight, wallThickness: wt, effectiveCornerRadius: cr } = dims;
  const floorT = enclosure.floorThickness;
  const lidT = enclosure.lidThickness;

  // 1. Base Floor Slab (y = 0 .. floorT)
  const floorShape = createRoundedRectShape(ow, od, cr);
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: floorT,
    bevelEnabled: true,
    bevelThickness: Math.min(0.45, floorT * 0.25),
    bevelSize: Math.min(0.4, wt * 0.2),
    bevelSegments: 2,
    curveSegments: 16,
  });
  floorGeo.rotateX(-Math.PI / 2);
  // Shift up slightly so bottom bevel sits flat at y = 0
  floorGeo.computeBoundingBox();
  if (floorGeo.boundingBox) {
    floorGeo.translate(0, -floorGeo.boundingBox.min.y, 0);
  }
  baseParts.push(floorGeo);

  // 2. Base Walls (y = floorT .. baseHeight)
  baseParts.push(...buildShellWalls(dims, floorT, baseHeight, allCutouts, enclosure, true));

  // 3. External Mounting Ears (optional)
  if (enclosure.mountingEars) {
    baseParts.push(...buildMountingEars(dims, Math.max(2.6, floorT + 0.8)));
  }

  // 4. PCB Standoffs inside base + 45° interior deck shelf ledges for stacked upper layers
  if (enclosure.standoffsEnabled) {
    const outerR = Math.max(2.0, enclosure.standoffOuterDiameter / 2);
    const stackedLevels = new Set<number>();

    for (const p of placements) {
      const def = catalogMap.get(p.componentId);
      if (!def || p.elevation < 0.8) continue;
      if ((p.stackLevel ?? 0) > 0) {
        stackedLevels.add(roundElevationKey(p.elevation));
      }

      const worldHoles = getWorldMountingHoles(p, def);
      for (const h of worldHoles) {
        // Skip standoffs that fall outside interior walls
        if (Math.abs(h.x) > dims.innerWidth / 2 - outerR * 0.4) continue;
        if (Math.abs(h.z) > dims.innerDepth / 2 - outerR * 0.4) continue;

        // Do not run a floor pillar straight through any lower component's body
        let blockedByLower = false;
        for (const other of placements) {
          if (other.instanceId === p.instanceId) continue;
          if (other.elevation >= p.elevation - 0.5) continue;
          const otherDef = catalogMap.get(other.componentId);
          if (!otherDef) continue;
          const rotW =
            other.rotation === 90 || other.rotation === 270 ? otherDef.depth : otherDef.width;
          const rotD =
            other.rotation === 90 || other.rotation === 270 ? otherDef.width : otherDef.depth;
          if (
            Math.abs(h.x - other.x) < rotW / 2 + outerR + 0.5 &&
            Math.abs(h.z - other.z) < rotD / 2 + outerR + 0.5
          ) {
            blockedByLower = true;
            break;
          }
        }
        if (blockedByLower) continue;

        const innerR = Math.max(0.65, Math.min(outerR - 0.8, h.diameter * 0.42));
        const standoff = createHollowCylinder(outerR, innerR, p.elevation, 16);
        standoff.translate(h.x, floorT, h.z);
        baseParts.push(standoff);
      }
    }

    // 4b. Automatic corner cradle / wall support brackets for components WITHOUT mounting holes
    const cradlesOn = enclosure.cradleSupportsEnabled !== false;
    if (cradlesOn) {
      for (const p of placements) {
        const def = catalogMap.get(p.componentId);
        if (!def || def.mountingHoles.length > 0 || p.elevation < 0.8) continue;

        const rotW = p.rotation === 90 || p.rotation === 270 ? def.depth : def.width;
        const rotD = p.rotation === 90 || p.rotation === 270 ? def.width : def.depth;
        const slip = 0.3; // slip-fit clearance so PCB drops neatly into cradle
        const postPad = Math.max(1.8, Math.min(2.6, Math.min(rotW, rotD) * 0.14));
        const ledgeOverlap = Math.max(1.4, Math.min(2.4, Math.min(rotW, rotD) * 0.12));
        const lipH = Math.min(2.2, Math.max(1.4, def.pcbThickness + 0.4));
        const wallT = 1.4;

        // Place L-shaped corner cradles at all 4 corners (skip corners blocked by lower boards or walls)
        const corners: [number, number][] = [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ];

        for (const [sx, sz] of corners) {
          const cornerX = p.x + sx * (rotW / 2 + slip);
          const cornerZ = p.z + sz * (rotD / 2 + slip);
          // Skip if too close to interior walls
          if (Math.abs(cornerX) > dims.innerWidth / 2 - 0.5) continue;
          if (Math.abs(cornerZ) > dims.innerDepth / 2 - 0.5) continue;

          // Check lower board clearance so floor cradle pillars never pierce a lower stacked board
          let blocked = false;
          for (const other of placements) {
            if (other.instanceId === p.instanceId) continue;
            if (other.elevation >= p.elevation - 0.5) continue;
            const otherDef = catalogMap.get(other.componentId);
            if (!otherDef) continue;
            const oW =
              other.rotation === 90 || other.rotation === 270 ? otherDef.depth : otherDef.width;
            const oD =
              other.rotation === 90 || other.rotation === 270 ? otherDef.width : otherDef.depth;
            if (
              Math.abs(cornerX - other.x) < oW / 2 + wallT + 0.5 &&
              Math.abs(cornerZ - other.z) < oD / 2 + wallT + 0.5
            ) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;

          // Support pad post directly underneath corner of the PCB up to p.elevation
          const padSizeX = ledgeOverlap + wallT;
          const padSizeZ = ledgeOverlap + wallT;
          const post = new THREE.BoxGeometry(padSizeX, p.elevation, padSizeZ);
          post.translate(
            cornerX - sx * ((ledgeOverlap - wallT) / 2),
            floorT + p.elevation / 2,
            cornerZ - sz * ((ledgeOverlap - wallT) / 2)
          );
          baseParts.push(post);

          // Retaining outer L-wall lips rising above p.elevation to stop lateral sliding
          const lipXLen = postPad + wallT;
          const lipX = new THREE.BoxGeometry(lipXLen, lipH, wallT);
          lipX.translate(
            cornerX - sx * (lipXLen / 2 - wallT / 2),
            floorT + p.elevation + lipH / 2,
            cornerZ + sz * (wallT / 2)
          );
          const lipZ = new THREE.BoxGeometry(wallT, lipH, lipXLen);
          lipZ.translate(
            cornerX + sx * (wallT / 2),
            floorT + p.elevation + lipH / 2,
            cornerZ - sz * (lipXLen / 2 - wallT / 2)
          );
          baseParts.push(lipX, lipZ);

          // Subtle tie-in rib bridging straight to nearest wall when within 8mm for extra rigidity
          const distLeft = dims.innerWidth / 2 + cornerX;
          const distRight = dims.innerWidth / 2 - cornerX;
          const nearWallDist = sx === -1 ? distLeft : distRight;
          if (nearWallDist > wallT && nearWallDist <= 9.5) {
            const rib = new THREE.BoxGeometry(nearWallDist, Math.min(p.elevation, 4.5), wallT);
            rib.translate(
              cornerX - sx * (-nearWallDist / 2),
              floorT + Math.min(p.elevation, 4.5) / 2,
              cornerZ
            );
            baseParts.push(rib);
          }
        }
      }
    }

    // Add printable 45° chamfered wall shelf ledges inside left & right walls for stacked layers
    for (const elev of stackedLevels) {
      const ledgeY = floorT + elev;
      if (ledgeY <= floorT + 3.0 || ledgeY >= baseHeight - 1.2) continue;
      const shelfDepth = Math.min(3.2, Math.max(1.8, enclosure.innerMargin * 0.55));
      const shelfLen = Math.max(10, dims.innerDepth - dims.effectiveCornerRadius * 2 - 4);
      const braceH = Math.min(ledgeY - floorT, shelfDepth * 1.45);

      for (const side of [-1, 1]) {
        const shape = new THREE.Shape();
        // Shape (u = inward from wall, v = Y)
        shape.moveTo(0, ledgeY);
        shape.lineTo(shelfDepth, ledgeY);
        shape.lineTo(shelfDepth, ledgeY - 1.2);
        shape.lineTo(0, ledgeY - braceH);
        shape.closePath();

        const shelfGeo = new THREE.ExtrudeGeometry(shape, {
          depth: shelfLen,
          bevelEnabled: false,
          curveSegments: 4,
        });
        // Rotate so local +X (inward) points +X for left wall (-1) or -X for right wall (+1), extrude along Z
        if (side === -1) {
          shelfGeo.translate(-dims.innerWidth / 2 - 0.25, 0, -shelfLen / 2);
        } else {
          shelfGeo.rotateY(Math.PI);
          shelfGeo.translate(dims.innerWidth / 2 + 0.25, 0, shelfLen / 2);
        }
        baseParts.push(shelfGeo);
      }
    }
  }

  // 5. Lid Top Plate (y = oh - lidT .. oh) with top cutouts, vent slots, and optional screw holes
  const topShape = createRoundedRectShape(ow, od, cr);
  const screwSpec = getScrewSpec(closure.screwSize);
  const bossCoords = closure.type === 'screw' ? getCornerBossCoords(dims, screwSpec.bossOuter) : [];

  const placedTopHoles: { cx: number; cy: number; w: number; h: number }[] = [];

  // Top cutouts from components & user (e.g. OLED window, ESP32-CAM lens)
  for (const c of allCutouts) {
    if (!c.enabled || c.side !== 'top') continue;
    const clamped = clampHoleToBounds(
      c.offsetX,
      c.offsetY,
      c.width,
      c.height,
      -dims.innerWidth / 2,
      dims.innerWidth / 2,
      -dims.innerDepth / 2,
      dims.innerDepth / 2
    );
    if (!clamped) continue;
    placedTopHoles.push(clamped);
    topShape.holes.push(
      createCutoutPath(clamped.cx, clamped.cy, clamped.w, clamped.h, c.shape, c.cornerRadius)
    );
  }

  // Reserve screw boss clearance footprints so top vents never intersect screw holes
  const screwReserved =
    closure.type === 'screw'
      ? bossCoords.map(([bx, bz]) => ({
          cx: bx,
          cy: bz,
          w: screwSpec.head + 1.0,
          h: screwSpec.head + 1.0,
        }))
      : [];

  // Top ventilation pattern (automatically omits any hole colliding with top cutouts or screw holes)
  if (enclosure.ventLocation === 'top' || enclosure.ventLocation === 'both') {
    const obstacles = [...placedTopHoles, ...screwReserved];
    const topVentPaths = generateVentHolePaths(
      enclosure.ventStyle ?? 'classic',
      0,
      0,
      dims.innerWidth - 8,
      Math.min(dims.innerDepth * 0.56, 28),
      -dims.innerWidth / 2 + 3.5,
      dims.innerWidth / 2 - 3.5,
      -dims.innerDepth / 2 + 3.5,
      dims.innerDepth / 2 - 3.5,
      enclosure.ventSlotCount,
      enclosure.ventSlotWidth,
      enclosure.ventAngle ?? 35,
      obstacles,
      2.1
    );
    for (const vp of topVentPaths) {
      topShape.holes.push(vp);
    }
  }

  // Screw clearance holes through lid top plate
  if (closure.type === 'screw') {
    for (const [bx, bz] of bossCoords) {
      const hole = new THREE.Path();
      hole.absarc(bx, bz, screwSpec.clearance / 2, 0, Math.PI * 2, true);
      topShape.holes.push(hole);
    }
  }

  const lidTopGeo = new THREE.ExtrudeGeometry(topShape, {
    depth: lidT,
    bevelEnabled: true,
    bevelThickness: Math.min(0.45, lidT * 0.25),
    bevelSize: Math.min(0.4, wt * 0.2),
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Rotate +PI/2 around X so local (u, v) = (worldX, worldZ) and extrusion runs downward (-Y)
  lidTopGeo.rotateX(Math.PI / 2);
  lidTopGeo.computeBoundingBox();
  if (lidTopGeo.boundingBox) {
    lidTopGeo.translate(0, oh - lidTopGeo.boundingBox.max.y, 0);
  }
  lidParts.push(lidTopGeo);

  // 6. Lid Skirt Walls (y = baseHeight .. oh - lidT)
  if (lidHeight > lidT + 0.3) {
    lidParts.push(...buildShellWalls(dims, baseHeight, oh - lidT, allCutouts, enclosure, false));
  }

  // 7. Closure Mechanism Geometry
  let hingePinGeometry: THREE.BufferGeometry | null = null;
  let hingePivot = new THREE.Vector3(0, baseHeight, -od / 2);

  if (closure.type === 'snap' || closure.type === 'friction') {
    const lipH = Math.max(1.8, Math.min(closure.lipHeight, baseHeight - floorT - 2));
    const effectiveLipH = closure.type === 'snap' ? Math.min(lipH, 2.0) : lipH;
    // Inner alignment lip hanging downward from lid inside base cavity
    lidParts.push(buildPerimeterLip(dims, baseHeight - effectiveLipH, effectiveLipH + 0.4, closure.tolerance));

    if (closure.type === 'snap') {
      const tol = Math.max(0.15, closure.tolerance);
      const tabW = 10.0;
      const armT = 1.35;
      const barbDepth = 1.0;
      const wallClearance = 0.25;
      // flexGap > barbDepth ensures barb tip stays clear of inner wall face (z = 0) when seated
      const flexGap = barbDepth + wallClearance;
      const armDrop = Math.min(baseHeight - floorT - 2.0, Math.max(effectiveLipH + 4.85, lipH + 3.4));
      const snapClearance = 0.2;

      const tabPositions: { x: number; z: number; rotY: number }[] = [
        // Front inner wall face sits at z = +innerDepth / 2; local +Z points outward into wall
        { x: 0, z: dims.innerDepth / 2, rotY: 0 },
        { x: 0, z: -dims.innerDepth / 2, rotY: Math.PI },
      ];
      if (closure.snapTabCount === 4) {
        tabPositions.push(
          { x: dims.innerWidth / 2, z: 0, rotY: Math.PI / 2 },
          { x: -dims.innerWidth / 2, z: 0, rotY: -Math.PI / 2 }
        );
      }

      for (const tab of tabPositions) {
        // Local coords in (Z, Y) profile where wall inner face is at z = 0 and +Z faces outward toward the wall.
        const armFrontZ = -flexGap;
        const armBackZ = armFrontZ - armT;
        const rootTopY = baseHeight + Math.max(1.0, Math.min(2.2, lidHeight - lidT * 0.5));
        const armBottomY = baseHeight - armDrop;
        const barbBottomY = armBottomY + 0.55;
        const barbApexBottomY = barbBottomY + 1.0;
        const barbApexTopY = barbApexBottomY + 0.55;
        const barbTopY = barbApexTopY + 0.45;
        const barbTipZ = armFrontZ + barbDepth; // = -wallClearance (-0.25mm clear of wall)

        // 1. Lid Cantilever Snap Arm with outward barb + bottom entry chamfer (extruded along X)
        const armShape = new THREE.Shape();
        armShape.moveTo(armBackZ, rootTopY);
        armShape.lineTo(armFrontZ, rootTopY);
        armShape.lineTo(armFrontZ, barbTopY);
        // Flat upper engagement shoulder + small lead chamfer
        armShape.lineTo(barbTipZ, barbApexTopY);
        armShape.lineTo(barbTipZ, barbApexBottomY);
        // Bottom lead-in ramp for smooth snap-in
        armShape.lineTo(armFrontZ, barbBottomY);
        armShape.lineTo(armFrontZ, armBottomY);
        armShape.lineTo(armBackZ, armBottomY);
        armShape.closePath();

        const armGeo = new THREE.ExtrudeGeometry(armShape, {
          depth: tabW,
          bevelEnabled: false,
          curveSegments: 8,
        });
        // Rotate so local shape X (z-coord) -> +Z, shape Y -> +Y, extrude depth -> +X
        armGeo.rotateY(-Math.PI / 2);
        armGeo.translate(tabW / 2, 0, 0);
        armGeo.rotateY(tab.rotY);
        armGeo.translate(tab.x, 0, tab.z);
        lidParts.push(armGeo);

        // 2. Base Inner Catch Wedge (sits cleanly ABOVE barbTopY + snapClearance with 0.65mm locking overlap)
        const catchBottomY = barbTopY + snapClearance;
        const catchLedgeY = catchBottomY + 0.65;
        const catchTopY = catchLedgeY + 1.15;
        const catchInnerZ = -barbDepth + 0.1; // = -0.90mm -> overlaps barb (-1.25..-0.25) by 0.65mm on close

        const catchShape = new THREE.Shape();
        catchShape.moveTo(0.25, catchBottomY);
        catchShape.lineTo(catchInnerZ, catchBottomY);
        catchShape.lineTo(catchInnerZ, catchLedgeY);
        // Top lead-in chamfer to deflect the lid barb inward smoothly on close
        catchShape.lineTo(0.25, catchTopY);
        catchShape.closePath();

        const catchW = tabW + 2.0;
        const catchGeo = new THREE.ExtrudeGeometry(catchShape, {
          depth: catchW,
          bevelEnabled: false,
          curveSegments: 8,
        });
        catchGeo.rotateY(-Math.PI / 2);
        catchGeo.translate(catchW / 2, 0, 0);
        catchGeo.rotateY(tab.rotY);
        catchGeo.translate(tab.x, 0, tab.z);
        baseParts.push(catchGeo);
      }
    }
  } else if (closure.type === 'screw') {
    const bossR = screwSpec.bossOuter / 2;
    const pilotR = screwSpec.pilot / 2;
    const bossH = Math.max(2, baseHeight - floorT);

    for (const [bx, bz] of bossCoords) {
      // Base threaded boss column
      const boss = createHollowCylinder(bossR, pilotR, bossH, 18);
      boss.translate(bx, floorT, bz);
      baseParts.push(boss);

      // Lid alignment collar around screw hole
      const skirtH = Math.max(0.5, lidHeight - lidT);
      if (skirtH > 0.6) {
        const lidCollar = createHollowCylinder(bossR, screwSpec.clearance / 2, skirtH, 18);
        lidCollar.translate(bx, baseHeight, bz);
        lidParts.push(lidCollar);
      }

      // Subtle top countersink ring rim visual (chamfer ring around hole)
      if (closure.countersink) {
        const ring = createHollowCylinder(
          screwSpec.head / 2 + 0.9,
          screwSpec.head / 2,
          0.6,
          18
        );
        ring.translate(bx, oh - 0.5, bz);
        lidParts.push(ring);
      }
    }
  } else if (closure.type === 'hinge') {
    const tol = Math.max(0.15, closure.tolerance);
    const pinD = Math.max(1.8, Math.min(4.2, closure.hingePinDiameter));
    const boreR = pinD / 2 + Math.max(0.22, tol * 0.85);
    const barrelR = boreR + Math.max(1.85, wt * 0.78);
    // Give clean swing clearance between rear outer wall and knuckle outer surface
    const rearWallZ = -od / 2;
    const pivotZ = rearWallZ - barrelR - 0.4;
    const pivotY = baseHeight;
    hingePivot = new THREE.Vector3(0, pivotY, pivotZ);

    const knuckles = closure.hingeKnuckles;
    const totalSpan = Math.min(ow - cr * 2 - 4, Math.max(26, ow * 0.72));
    const gap = Math.max(0.4, tol * 1.6);
    const knuckleLen = (totalSpan - gap * (knuckles - 1)) / knuckles;
    const startX = -totalSpan / 2;

    /**
     * Single unified 2D cross-section profile (barrel + wall gusset arm) with the circular
     * pin bore subtracted directly as a THREE.Path hole — guarantees zero overflow into the hole.
     */
    const wallOverlapZ = rearWallZ + Math.min(0.8, wt * 0.45);
    const makeKnuckleGeo = (isBase: boolean, length: number, xStart: number) => {
      // 2D Shape coords (u, v) map after rotateY(-PI/2): u -> +Z, v -> +Y, depth -> -X
      const shape = new THREE.Shape();
      if (isBase) {
        const lowerWallY = Math.max(floorT * 0.5, pivotY - barrelR * 2.1);
        const upperArmY = pivotY - 0.05;
        // Strict CCW tangent contour staying completely outside the barrel radius (never intersects bore!)
        shape.moveTo(wallOverlapZ, lowerWallY);
        shape.lineTo(wallOverlapZ, upperArmY);
        shape.lineTo(pivotZ + barrelR, upperArmY);
        shape.absarc(pivotZ, pivotY, barrelR, 0, Math.PI * 1.5, false);
        shape.lineTo(wallOverlapZ, lowerWallY);
      } else {
        const lowerArmY = pivotY + 0.05;
        const upperWallY = Math.min(oh - 0.15, pivotY + Math.max(barrelR * 1.75, lidHeight - 0.25));
        // Strict CCW mirrored contour attaching firmly to lid rear wall above split line
        shape.moveTo(wallOverlapZ, lowerArmY);
        shape.lineTo(wallOverlapZ, upperWallY);
        shape.lineTo(pivotZ, pivotY + barrelR);
        shape.absarc(pivotZ, pivotY, barrelR, Math.PI / 2, Math.PI * 2, false);
        shape.lineTo(wallOverlapZ, lowerArmY);
      }
      shape.closePath();

      // Punch clean unobstructed circular pin bore hole (CW winding)
      const boreHole = new THREE.Path();
      boreHole.absarc(pivotZ, pivotY, boreR, 0, Math.PI * 2, true);
      shape.holes.push(boreHole);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: length,
        bevelEnabled: false,
        curveSegments: 24,
      });
      // rotateY(-PI/2): shape +X (u) -> world +Z, shape +Y (v) -> world +Y, extrude +Z -> world -X
      geo.rotateY(-Math.PI / 2);
      geo.translate(xStart + length, 0, 0);
      return geo;
    };

    for (let i = 0; i < knuckles; i++) {
      const xStart = startX + i * (knuckleLen + gap);
      const isBaseKnuckle = i % 2 === 0;
      const geo = makeKnuckleGeo(isBaseKnuckle, knuckleLen, xStart);
      if (isBaseKnuckle) {
        baseParts.push(geo);
      } else {
        lidParts.push(geo);
      }
    }

    // Visual stainless hinge pin rod (not merged into printable base/lid STL)
    hingePinGeometry = new THREE.CylinderGeometry(pinD / 2, pinD / 2, totalSpan + 2.4, 20);
    hingePinGeometry.rotateZ(Math.PI / 2);
    hingePinGeometry.translate(0, pivotY, pivotZ);

    // Front snap clasp latch (real cantilever flex arm + inward locking hook + thumb tab + base catch ramp)
    const frontZ = od / 2;
    const claspW = Math.min(18, Math.max(12, ow * 0.24));
    const hookDepth = 1.15;
    const wallClearance = Math.max(0.25, tol);
    // flexGap > hookDepth guarantees the hook tip NEVER clips into the base front wall when closed!
    const flexGap = hookDepth + wallClearance;
    const armT = 1.65;
    const dropLen = Math.min(baseHeight - floorT - 2.6, Math.max(7.2, baseHeight * 0.38));

    const rootWallZ = frontZ - Math.min(0.8, wt * 0.45);
    const rootTopY = Math.min(oh - 0.15, baseHeight + Math.max(2.0, Math.min(3.8, lidHeight - 0.3)));
    const rootBotY = baseHeight + 0.35;
    const armInnerZ = frontZ + flexGap;
    const armOuterZ = armInnerZ + armT;
    const armBottomY = baseHeight - dropLen;
    const hookTipZ = armInnerZ - hookDepth; // = frontZ + wallClearance (clear of front wall!)
    const hookBottomY = armBottomY + 0.85;
    const hookApexBotY = hookBottomY + 1.05;
    const hookApexTopY = hookApexBotY + 0.65;
    const hookLockY = hookApexTopY + 0.25;

    // 1. Lid Cantilever Clasp Arm with inward hook + bottom chamfer + thumb lift tab
    const claspShape = new THREE.Shape();
    claspShape.moveTo(rootWallZ, rootTopY);
    claspShape.lineTo(armOuterZ, rootTopY);
    // Flared thumb-lift release tab at bottom outer edge
    claspShape.lineTo(armOuterZ, armBottomY + 1.6);
    claspShape.lineTo(armOuterZ + 2.2, armBottomY + 0.2);
    claspShape.lineTo(armOuterZ + 1.9, armBottomY - 0.4);
    claspShape.lineTo(armInnerZ, armBottomY);
    // Bottom 45° lead-in ramp on hook so closing smoothly deflects arm outward
    claspShape.lineTo(armInnerZ, hookBottomY);
    claspShape.lineTo(hookTipZ, hookApexBotY);
    claspShape.lineTo(hookTipZ, hookApexTopY);
    // Crisp flat upper locking face so it snaps securely under the base catch ridge
    claspShape.lineTo(armInnerZ, hookLockY);
    // Flex channel goes straight up to root on lid wall
    claspShape.lineTo(armInnerZ, rootBotY);
    claspShape.lineTo(rootWallZ, rootBotY);
    claspShape.closePath();

    const claspGeo = new THREE.ExtrudeGeometry(claspShape, {
      depth: claspW,
      bevelEnabled: false,
      curveSegments: 10,
    });
    claspGeo.rotateY(-Math.PI / 2);
    claspGeo.translate(claspW / 2, 0, 0);
    lidParts.push(claspGeo);

    // 2. Base Front Catch Ridge (locking underside sits cleanly above hookLockY by 0.20mm -> real snap fit!)
    const catchLockY = hookLockY + 0.2;
    const catchApexY = catchLockY + 0.7;
    const catchTopY = catchApexY + 1.45;
    // Peak sits 0.30mm clear inside armInnerZ while overlapping hookTipZ by ~0.85mm for a firm click
    const catchPeakZ = frontZ + hookDepth - 0.05;
    const catchWallZ = frontZ - 0.45;

    const catchShape = new THREE.Shape();
    catchShape.moveTo(catchWallZ, catchLockY);
    // Flat horizontal locking underside + crisp nose
    catchShape.lineTo(catchPeakZ, catchLockY);
    catchShape.lineTo(catchPeakZ, catchApexY);
    // Smooth top cam slope pushes hook outward while closing until it snaps past catchLockY
    catchShape.lineTo(catchWallZ, catchTopY);
    catchShape.closePath();

    const catchGeo = new THREE.ExtrudeGeometry(catchShape, {
      depth: claspW - 0.6,
      bevelEnabled: false,
      curveSegments: 8,
    });
    catchGeo.rotateY(-Math.PI / 2);
    catchGeo.translate((claspW - 0.6) / 2, 0, 0);
    baseParts.push(catchGeo);

    // 3. Protective Side Guide Rails flanking the clasp on the base wall (prevents lateral shear)
    const railW = 1.6;
    const railH = Math.max(4.5, dropLen - 0.8);
    const railD = Math.max(2.4, flexGap + armT + 0.4);
    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(railW, railH, railD);
      rail.translate(
        side * (claspW / 2 + railW / 2 + 0.55),
        baseHeight - railH / 2 - 0.45,
        frontZ + railD / 2 - 0.25
      );
      baseParts.push(rail);
    }
  }

  const baseGeometry = safeMerge(baseParts);
  const lidGeometry = safeMerge(lidParts);

  const baseTriangleCount = Math.floor((baseGeometry.getAttribute('position')?.count ?? 0) / 3);
  const lidTriangleCount = Math.floor((lidGeometry.getAttribute('position')?.count ?? 0) / 3);
  const baseVolumeCm3 = computeGeometryVolumeCm3(baseGeometry);
  const lidVolumeCm3 = computeGeometryVolumeCm3(lidGeometry);

  return {
    baseGeometry,
    lidGeometry,
    hingePinGeometry,
    hingePivot,
    baseTriangleCount,
    lidTriangleCount,
    baseVolumeCm3,
    lidVolumeCm3,
  };
}
