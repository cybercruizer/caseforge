import { getScrewSpec } from '../catalog/components';
import {
  ClosureConfig,
  ComponentPort,
  ComputedDimensions,
  CutoutSpec,
  ElectronicComponentDef,
  EnclosureConfig,
  MountingHole,
  PlacedComponent,
  WallSide,
} from '../types';

export function rotatePointXZ(x: number, z: number, rotationDeg: number): { x: number; z: number } {
  const r = ((rotationDeg % 360) + 360) % 360;
  if (r === 90) return { x: -z, z: x };
  if (r === 180) return { x: -x, z: -z };
  if (r === 270) return { x: z, z: -x };
  return { x, z };
}

export function rotateSide(side: WallSide, rotationDeg: number): WallSide {
  if (side === 'top') return 'top';
  const order: WallSide[] = ['front', 'left', 'back', 'right'];
  const idx = order.indexOf(side);
  const steps = Math.round((((rotationDeg % 360) + 360) % 360) / 90);
  // Rotating clockwise around +Y (Three.js right-handed: +X right, +Z front):
  // +Y rotation +90° turns +X -> -Z (right->back), -Z -> -X (back->left), -X -> +Z (left->front), +Z -> +X (front->right)
  const ccwOrder: WallSide[] = ['front', 'right', 'back', 'left'];
  const ccwIdx = ccwOrder.indexOf(side);
  if (idx === -1) return side;
  return ccwOrder[(ccwIdx + steps) % 4];
}

export function getRotatedSize(def: ElectronicComponentDef, rotationDeg: number): { w: number; d: number } {
  const r = ((rotationDeg % 360) + 360) % 360;
  if (r === 90 || r === 270) {
    return { w: def.depth, d: def.width };
  }
  return { w: def.width, d: def.depth };
}

export function getWorldMountingHoles(
  placement: PlacedComponent,
  def: ElectronicComponentDef
): MountingHole[] {
  return def.mountingHoles.map((h) => {
    const rot = rotatePointXZ(h.x, h.z, placement.rotation);
    return {
      x: placement.x + rot.x,
      z: placement.z + rot.z,
      diameter: h.diameter,
    };
  });
}

export function computeDimensions(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  enclosure: EnclosureConfig,
  closure: ClosureConfig
): ComputedDimensions {
  const screwBossMargin = closure.type === 'screw' ? getScrewSpec(closure.screwSize).bossOuter * 0.65 : 0;

  let minX = -20;
  let maxX = 20;
  let minZ = -15;
  let maxZ = 15;
  let maxTop = 14;

  if (placements.length > 0) {
    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    maxTop = 0;

    for (const p of placements) {
      const def = catalogMap.get(p.componentId);
      if (!def) continue;
      const { w, d } = getRotatedSize(def, p.rotation);
      minX = Math.min(minX, p.x - w / 2);
      maxX = Math.max(maxX, p.x + w / 2);
      minZ = Math.min(minZ, p.z - d / 2);
      maxZ = Math.max(maxZ, p.z + d / 2);
      maxTop = Math.max(maxTop, p.elevation + def.height);
    }

    if (!Number.isFinite(minX)) {
      minX = -20;
      maxX = 20;
      minZ = -15;
      maxZ = 15;
      maxTop = 14;
    }
  }

  // Compute tight bounding box and center offset so auto-size both EXPANDS and SHRINKS snugly
  // around the components without ever clipping walls or wasting space.
  const contentWidth = maxX - minX;
  const contentDepth = maxZ - minZ;

  const autoMargin = Math.max(enclosure.innerMargin, screwBossMargin + 1.5);
  const innerWidth = enclosure.autoSize
    ? Math.max(28, Math.ceil(contentWidth + autoMargin * 2))
    : Math.max(24, enclosure.manualInnerWidth);

  const innerDepth = enclosure.autoSize
    ? Math.max(24, Math.ceil(contentDepth + autoMargin * 2))
    : Math.max(20, enclosure.manualInnerDepth);

  const innerHeight = enclosure.autoSize
    ? Math.max(14, Math.ceil(maxTop + enclosure.topClearance))
    : Math.max(12, enclosure.manualInnerHeight);

  const centerX = enclosure.autoSize ? round2((minX + maxX) / 2) : 0;
  const centerZ = enclosure.autoSize ? round2((minZ + maxZ) / 2) : 0;

  const wallThickness = Math.max(1.2, Math.min(6, enclosure.wallThickness));
  const outerWidth = innerWidth + wallThickness * 2;
  const outerDepth = innerDepth + wallThickness * 2;
  const outerHeight = innerHeight + enclosure.floorThickness + enclosure.lidThickness;

  // Base height includes floor thickness + portion of inner cavity
  const splitInner = Math.max(
    8,
    Math.min(innerHeight - 2, innerHeight * enclosure.baseSplitHeightRatio)
  );
  const baseHeight = enclosure.floorThickness + splitInner;
  const lidHeight = outerHeight - baseHeight;

  const maxRadius = Math.min(outerWidth, outerDepth) * 0.42;
  const effectiveCornerRadius = Math.max(0, Math.min(enclosure.cornerRadius, maxRadius));

  return {
    innerWidth,
    innerDepth,
    innerHeight,
    outerWidth,
    outerDepth,
    outerHeight,
    baseHeight,
    lidHeight,
    effectiveCornerRadius,
    wallThickness,
    centerX,
    centerZ,
  };
}

/**
 * Generates automatic wall/top cutouts from placed component ports.
 * Returns normalized coordinates relative to the enclosure's exterior faces.
 */
export function generateAutoCutouts(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  enclosure: EnclosureConfig,
  disabledIds: string[],
  centerOffset: { x: number; z: number } = { x: 0, z: 0 }
): CutoutSpec[] {
  const disabledSet = new Set(disabledIds);
  const pad = Math.max(0, enclosure.cutoutClearance);
  const result: CutoutSpec[] = [];

  for (const p of placements) {
    if (!p.autoCutouts) continue;
    const def = catalogMap.get(p.componentId);
    if (!def) continue;

    for (const port of def.ports) {
      const id = `auto:${p.instanceId}:${port.id}`;
      const worldSide = rotateSide(port.side, p.rotation);
      const { x: portWorldX, z: portWorldZ } = portOffsetToWorld(port, p);
      const relX = portWorldX - centerOffset.x;
      const relZ = portWorldZ - centerOffset.z;

      let offsetX = 0;
      let offsetY = 0;

      if (worldSide === 'front') {
        offsetX = relX;
        offsetY = enclosure.floorThickness + p.elevation + port.offsetY;
      } else if (worldSide === 'back') {
        offsetX = -relX;
        offsetY = enclosure.floorThickness + p.elevation + port.offsetY;
      } else if (worldSide === 'left') {
        offsetX = relZ;
        offsetY = enclosure.floorThickness + p.elevation + port.offsetY;
      } else if (worldSide === 'right') {
        offsetX = -relZ;
        offsetY = enclosure.floorThickness + p.elevation + port.offsetY;
      } else if (worldSide === 'top') {
        offsetX = relX;
        offsetY = relZ;
      }

      result.push({
        id,
        label: `${p.label} · ${port.label}`,
        side: worldSide,
        shape: port.shape,
        offsetX: round2(offsetX),
        offsetY: round2(offsetY),
        width: round2(port.width + (port.shape === 'round' ? pad : pad * 2)),
        height: round2(port.height + (port.shape === 'round' ? pad : pad * 2)),
        cornerRadius: port.cornerRadius ?? 1.2,
        enabled: !disabledSet.has(id),
        isAuto: true,
        sourceInstanceId: p.instanceId,
      });
    }
  }

  return result;
}

function portOffsetToWorld(port: ComponentPort, placement: PlacedComponent): { x: number; z: number } {
  let localX = 0;
  let localZ = 0;

  if (port.side === 'left') {
    localX = 0;
    localZ = -port.offsetX;
  } else if (port.side === 'right') {
    localX = 0;
    localZ = port.offsetX;
  } else if (port.side === 'front') {
    localX = port.offsetX;
    localZ = 0;
  } else if (port.side === 'back') {
    localX = -port.offsetX;
    localZ = 0;
  } else if (port.side === 'top') {
    localX = port.offsetX;
    localZ = port.offsetY;
  }

  const rotated = rotatePointXZ(localX, localZ, placement.rotation);
  return {
    x: placement.x + rotated.x,
    z: placement.z + rotated.z,
  };
}

/**
 * Simple shelf-packing auto-arrange so multiple boards sit cleanly inside the case
 * centered around (0, 0) with breathing room between them.
 */
export function autoArrangePlacements(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  gap = 6.0
): PlacedComponent[] {
  if (placements.length === 0) return [];
  if (placements.length === 1) {
    return [{ ...placements[0], x: 0, z: 0 }];
  }

  const items = placements.map((p) => {
    const def = catalogMap.get(p.componentId);
    const sz = def ? getRotatedSize(def, p.rotation) : { w: 30, d: 25 };
    return { p, w: sz.w, d: sz.d };
  });

  // Sort widest first for tighter packing
  items.sort((a, b) => b.w * b.d - a.w * a.d);

  const totalArea = items.reduce((s, it) => s + (it.w + gap) * (it.d + gap), 0);
  const targetRowWidth = Math.max(
    Math.max(...items.map((it) => it.w)),
    Math.sqrt(totalArea * 1.25)
  );

  const rows: typeof items[] = [];
  let currentRow: typeof items = [];
  let currentW = 0;

  for (const it of items) {
    if (currentRow.length > 0 && currentW + gap + it.w > targetRowWidth) {
      rows.push(currentRow);
      currentRow = [it];
      currentW = it.w;
    } else {
      currentW += (currentRow.length > 0 ? gap : 0) + it.w;
      currentRow.push(it);
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);

  const rowHeights = rows.map((row) => Math.max(...row.map((it) => it.d)));
  const totalHeight = rowHeights.reduce((a, b) => a + b, 0) + gap * (rows.length - 1);

  const positioned = new Map<string, { x: number; z: number }>();
  let cursorZ = -totalHeight / 2;

  rows.forEach((row, rIdx) => {
    const rHeight = rowHeights[rIdx];
    const rWidth = row.reduce((a, it) => a + it.w, 0) + gap * (row.length - 1);
    let cursorX = -rWidth / 2;

    for (const it of row) {
      positioned.set(it.p.instanceId, {
        x: round2(cursorX + it.w / 2),
        z: round2(cursorZ + rHeight / 2),
      });
      cursorX += it.w + gap;
    }
    cursorZ += rHeight + gap;
  });

  return placements.map((p) => {
    const pos = positioned.get(p.instanceId);
    return pos ? { ...p, x: pos.x, z: pos.z } : p;
  });
}

/**
 * Checks whether two placed components overlap in XZ footprint (with optional clearance pad).
 */
export function footprintsOverlap(
  a: PlacedComponent,
  defA: ElectronicComponentDef,
  b: PlacedComponent,
  defB: ElectronicComponentDef,
  pad = 0.5
): boolean {
  const sa = getRotatedSize(defA, a.rotation);
  const sb = getRotatedSize(defB, b.rotation);
  return (
    Math.abs(a.x - b.x) < (sa.w + sb.w) / 2 + pad &&
    Math.abs(a.z - b.z) < (sa.d + sb.d) / 2 + pad
  );
}

/**
 * Computes clean non-colliding vertical elevations for stacked components.
 * Layer 0 sits on defaultStandoff; Layer k > 0 clears the tallest overlapping lower board + stackGap.
 */
export function recalculateStackElevations(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  defaultStandoff = 4.5,
  stackGap = 3.5
): PlacedComponent[] {
  // Clone and sort bottom-to-top by stackLevel so upper layers see resolved lower elevations
  const result = placements.map((p) => ({ ...p, stackLevel: p.stackLevel ?? 0 }));
  const order = result
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) => (a.p.stackLevel ?? 0) - (b.p.stackLevel ?? 0));

  for (const { p } of order) {
    const level = p.stackLevel ?? 0;
    const def = catalogMap.get(p.componentId);
    if (!def) continue;

    if (level <= 0) {
      p.elevation = round2(defaultStandoff);
      continue;
    }

    let minY = defaultStandoff;
    for (const lower of result) {
      if ((lower.stackLevel ?? 0) >= level) continue;
      const lowerDef = catalogMap.get(lower.componentId);
      if (!lowerDef) continue;
      if (footprintsOverlap(p, def, lower, lowerDef, 2.0)) {
        minY = Math.max(minY, lower.elevation + lowerDef.height + stackGap);
      }
    }
    // If nothing directly overlaps below, still lift cleanly above previous deck average/base
    if (minY === defaultStandoff) {
      for (const lower of result) {
        if ((lower.stackLevel ?? 0) === level - 1) {
          const lowerDef = catalogMap.get(lower.componentId);
          if (lowerDef) {
            minY = Math.max(minY, lower.elevation + lowerDef.height + stackGap);
          }
        }
      }
    }
    p.elevation = round2(minY);
  }

  return result;
}

/**
 * Automatically stacks components into compact vertical decks (base power/relay -> MCU/RTC -> displays/camera)
 * centered at (0, 0) to minimize enclosure footprint.
 */
export function autoStackPlacements(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  defaultStandoff = 4.5,
  stackGap = 3.5
): PlacedComponent[] {
  if (placements.length <= 1) {
    return placements.map((p) => ({
      ...p,
      x: 0,
      z: 0,
      stackLevel: 0,
      elevation: defaultStandoff,
    }));
  }

  const scoreLayer = (def: ElectronicComponentDef | undefined): number => {
    if (!def) return 1;
    if (def.category === 'display' || def.visualStyle === 'esp32-cam') return 2;
    if (def.category === 'power' || def.category === 'relay' || def.category === 'rtc') return 0;
    return 1;
  };

  // Assign natural layer deck, then compact levels down to 0..N-1 with no empty gaps
  const tagged = placements.map((p) => ({
    p,
    rawLayer: scoreLayer(catalogMap.get(p.componentId)),
  }));

  const uniqueRaw = Array.from(new Set(tagged.map((t) => t.rawLayer))).sort((a, b) => a - b);
  let assigned: PlacedComponent[];

  if (uniqueRaw.length >= 2) {
    const remap = new Map<number, number>();
    uniqueRaw.forEach((raw, idx) => remap.set(raw, idx));
    assigned = tagged.map(({ p, rawLayer }) => ({
      ...p,
      stackLevel: remap.get(rawLayer) ?? 0,
    }));
  } else {
    // Fallback: alternate largest/smallest into 2 vertical decks
    const sorted = [...placements].sort((a, b) => {
      const da = catalogMap.get(a.componentId);
      const db = catalogMap.get(b.componentId);
      const areaA = da ? da.width * da.depth : 0;
      const areaB = db ? db.width * db.depth : 0;
      return areaB - areaA;
    });
    const half = Math.ceil(sorted.length / 2);
    const topSet = new Set(sorted.slice(half).map((p) => p.instanceId));
    assigned = placements.map((p) => ({
      ...p,
      stackLevel: topSet.has(p.instanceId) ? 1 : 0,
    }));
  }

  // Center/pack each deck independently on XZ
  const levels = Array.from(new Set(assigned.map((p) => p.stackLevel ?? 0))).sort((a, b) => a - b);
  const packed: PlacedComponent[] = [];
  for (const lvl of levels) {
    const group = assigned.filter((p) => (p.stackLevel ?? 0) === lvl);
    const arranged = autoArrangePlacements(group, catalogMap, 5.0);
    packed.push(...arranged);
  }

  const elevated = recalculateStackElevations(packed, catalogMap, defaultStandoff, stackGap);
  const byId = new Map(elevated.map((p) => [p.instanceId, p]));
  return placements.map((p) => byId.get(p.instanceId) ?? p);
}

/**
 * Translates all placed components together so their combined bounding box is centered at (0, 0),
 * preserving exact relative spacing while minimizing enclosure size.
 */
export function centerPlacements(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>
): PlacedComponent[] {
  if (placements.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const p of placements) {
    const def = catalogMap.get(p.componentId);
    if (!def) continue;
    const { w, d } = getRotatedSize(def, p.rotation);
    minX = Math.min(minX, p.x - w / 2);
    maxX = Math.max(maxX, p.x + w / 2);
    minZ = Math.min(minZ, p.z - d / 2);
    maxZ = Math.max(maxZ, p.z + d / 2);
  }
  if (!Number.isFinite(minX)) return placements;

  const shiftX = (minX + maxX) / 2;
  const shiftZ = (minZ + maxZ) / 2;
  return placements.map((p) => ({
    ...p,
    x: round2(p.x - shiftX),
    z: round2(p.z - shiftZ),
  }));
}

export interface ComponentCollision {
  aId: string;
  bId: string;
  aLabel: string;
  bLabel: string;
}

/**
 * Returns pairs of components whose 3D bounding boxes physically intersect (XZ footprint AND Y height range).
 */
export function find3DCollisions(
  placements: PlacedComponent[],
  catalogMap: Map<string, ElectronicComponentDef>,
  pad = 0.1
): ComponentCollision[] {
  const hits: ComponentCollision[] = [];
  for (let i = 0; i < placements.length; i++) {
    const a = placements[i];
    const defA = catalogMap.get(a.componentId);
    if (!defA) continue;
    const aBot = a.elevation;
    const aTop = a.elevation + defA.height;

    for (let j = i + 1; j < placements.length; j++) {
      const b = placements[j];
      const defB = catalogMap.get(b.componentId);
      if (!defB) continue;
      if (!footprintsOverlap(a, defA, b, defB, pad)) continue;

      const bBot = b.elevation;
      const bTop = b.elevation + defB.height;
      const yOverlap = aBot < bTop - 0.1 && bBot < aTop - 0.1;
      if (yOverlap) {
        hits.push({
          aId: a.instanceId,
          bId: b.instanceId,
          aLabel: a.label,
          bLabel: b.label,
        });
      }
    }
  }
  return hits;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

