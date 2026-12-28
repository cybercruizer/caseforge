import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BUILTIN_COMPONENTS, PRESET_TEMPLATES } from '../src/catalog/components.ts';
import type {
  CaseProject,
  ComponentCategory,
  ComponentPort,
  CutoutShape,
  ElectronicComponentDef,
  MountingHole,
  PcbVisualStyle,
  PresetTemplate,
  WallSide,
} from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'caseforge.db');

const VALID_CATEGORIES = new Set<ComponentCategory>([
  'mcu',
  'rtc',
  'display',
  'sensor',
  'audio',
  'control',
  'power',
  'relay',
  'custom',
]);

const VALID_VISUAL_STYLES = new Set<PcbVisualStyle>([
  'wemos-d1',
  'wemos-d1-clone',
  'nodemcu',
  'esp32-devkit',
  'esp32-s3',
  'esp32-c3',
  'esp32-cam',
  'ds3231',
  'ds1307',
  'oled-096',
  'oled-130',
  'dht22',
  'bme280',
  'hcsr04',
  'pir-hcsr501',
  'buzzer-12mm',
  'speaker-28mm',
  'speaker-oval',
  'button-tactile',
  'button-panel',
  'rotary-ec11',
  'slide-switch',
  'rocker-switch',
  'barrel-jack',
  'microsd-mod',
  'ws2812-stick',
  'battery-18650',
  'tp4056',
  'relay-1ch',
  'generic',
]);

const VALID_SIDES = new Set<WallSide>(['front', 'back', 'left', 'right', 'top']);
const VALID_SHAPES = new Set<CutoutShape>(['rect', 'round', 'slot', 'usb-c', 'micro-usb', 'barrel']);

const BUILTIN_MAP = new Map<string, ElectronicComponentDef>(
  BUILTIN_COMPONENTS.map((c) => [c.id, c])
);

let dbInstance: DatabaseSync | null = null;

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanStr(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizeColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : fallback;
}

export function sanitizeComponentDef(
  raw: Record<string, unknown>,
  overrideId?: string,
  forceCustom?: boolean
): ElectronicComponentDef | null {
  const id = cleanStr(overrideId ?? raw.id, '', 80).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!id) return null;

  const width = Math.round(clampNum(raw.width, 30, 5, 240) * 10) / 10;
  const depth = Math.round(clampNum(raw.depth, 20, 5, 240) * 10) / 10;
  const height = Math.round(clampNum(raw.height, 8, 1, 150) * 10) / 10;
  const pcbThickness = Math.round(clampNum(raw.pcbThickness, 1.6, 0.4, 10) * 10) / 10;

  const rawCategory = String(raw.category ?? 'custom') as ComponentCategory;
  const category: ComponentCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'custom';

  const rawStyle = String(raw.visualStyle ?? 'generic') as PcbVisualStyle;
  const visualStyle: PcbVisualStyle = VALID_VISUAL_STYLES.has(rawStyle) ? rawStyle : 'generic';

  const name = cleanStr(raw.name, 'Component', 80);
  const shortName = cleanStr(raw.shortName, name.slice(0, 14), 24);
  const subtitle = cleanStr(raw.subtitle, `${width} × ${depth} × ${height} mm`, 120);
  const pcbColor = sanitizeColor(raw.pcbColor, '#216E39');

  const mountingHoles: MountingHole[] = [];
  if (Array.isArray(raw.mountingHoles)) {
    for (const h of raw.mountingHoles.slice(0, 12)) {
      if (!h || typeof h !== 'object') continue;
      const hole = h as Record<string, unknown>;
      mountingHoles.push({
        x: Math.round(clampNum(hole.x, 0, -120, 120) * 10) / 10,
        z: Math.round(clampNum(hole.z, 0, -120, 120) * 10) / 10,
        diameter: Math.round(clampNum(hole.diameter, 2.5, 1.0, 10) * 10) / 10,
      });
    }
  }

  const ports: ComponentPort[] = [];
  if (Array.isArray(raw.ports)) {
    for (let i = 0; i < Math.min(raw.ports.length, 12); i++) {
      const p = raw.ports[i];
      if (!p || typeof p !== 'object') continue;
      const port = p as Record<string, unknown>;
      const sideRaw = String(port.side ?? 'left') as WallSide;
      const shapeRaw = String(port.shape ?? 'rect') as CutoutShape;
      ports.push({
        id: cleanStr(port.id, `port-${i + 1}`, 40).replace(/[^a-zA-Z0-9_-]/g, '') || `port-${i + 1}`,
        label: cleanStr(port.label, `Port ${i + 1}`, 40),
        side: VALID_SIDES.has(sideRaw) ? sideRaw : 'left',
        shape: VALID_SHAPES.has(shapeRaw) ? shapeRaw : 'rect',
        offsetX: Math.round(clampNum(port.offsetX, 0, -120, 120) * 10) / 10,
        offsetY: Math.round(clampNum(port.offsetY, 3.0, -60, 120) * 10) / 10,
        width: Math.round(clampNum(port.width, 8.0, 1.5, 150) * 10) / 10,
        height: Math.round(clampNum(port.height, 4.5, 1.5, 150) * 10) / 10,
        cornerRadius: Math.round(clampNum(port.cornerRadius, 1.0, 0, 30) * 10) / 10,
      });
    }
  }

  const isCustom = forceCustom !== undefined ? forceCustom : Boolean(raw.isCustom);

  return {
    id,
    name,
    shortName,
    category,
    subtitle,
    width,
    depth,
    height,
    pcbThickness,
    pcbColor,
    visualStyle,
    mountingHoles,
    ports,
    isCustom,
  };
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid database path');
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS components (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      category TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      width REAL NOT NULL,
      depth REAL NOT NULL,
      height REAL NOT NULL,
      pcb_thickness REAL NOT NULL,
      pcb_color TEXT NOT NULL,
      visual_style TEXT NOT NULL,
      mounting_holes_json TEXT NOT NULL,
      ports_json TEXT NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0,
      is_modified INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      data_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS workspace_state (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  seedDatabase(db);
  dbInstance = db;
  return db;
}

function seedDatabase(db: DatabaseSync) {
  const now = new Date().toISOString();

  // Seed any missing built-in components (preserves user edits on already-existing rows!)
  const insertComp = db.prepare(`
    INSERT OR IGNORE INTO components (
      id, name, short_name, category, subtitle,
      width, depth, height, pcb_thickness, pcb_color, visual_style,
      mounting_holes_json, ports_json, is_custom, is_modified, sort_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  BUILTIN_COMPONENTS.forEach((c, idx) => {
    insertComp.run(
      c.id,
      c.name,
      c.shortName,
      c.category,
      c.subtitle,
      c.width,
      c.depth,
      c.height,
      c.pcbThickness,
      c.pcbColor,
      c.visualStyle,
      JSON.stringify(c.mountingHoles),
      JSON.stringify(c.ports),
      0,
      0,
      idx,
      now
    );
  });

  // Seed starter presets
  const insertPreset = db.prepare(`
    INSERT OR IGNORE INTO presets (id, name, description, data_json, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);

  PRESET_TEMPLATES.forEach((preset, idx) => {
    insertPreset.run(preset.id, preset.name, preset.description, JSON.stringify(preset.project), idx);
  });
}

function rowToComponent(row: Record<string, unknown>): ElectronicComponentDef {
  return {
    id: String(row.id),
    name: String(row.name),
    shortName: String(row.short_name),
    category: String(row.category) as ComponentCategory,
    subtitle: String(row.subtitle),
    width: Number(row.width),
    depth: Number(row.depth),
    height: Number(row.height),
    pcbThickness: Number(row.pcb_thickness),
    pcbColor: String(row.pcb_color),
    visualStyle: String(row.visual_style) as PcbVisualStyle,
    mountingHoles: JSON.parse(String(row.mounting_holes_json)) as MountingHole[],
    ports: JSON.parse(String(row.ports_json)) as ComponentPort[],
    isCustom: Number(row.is_custom) === 1,
  };
}

export function listComponents(): ElectronicComponentDef[] {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT * FROM components ORDER BY is_custom ASC, sort_order ASC, name ASC'
    )
    .all() as Record<string, unknown>[];
  return rows.map(rowToComponent);
}

export function upsertComponent(
  def: ElectronicComponentDef,
  isModified = false
): ElectronicComponentDef {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT id, is_custom, sort_order FROM components WHERE id = ?')
    .get(def.id) as Record<string, unknown> | undefined;

  if (existing) {
    db.prepare(`
      UPDATE components
      SET name = ?, short_name = ?, category = ?, subtitle = ?,
          width = ?, depth = ?, height = ?, pcb_thickness = ?, pcb_color = ?, visual_style = ?,
          mounting_holes_json = ?, ports_json = ?, is_modified = ?, updated_at = ?
      WHERE id = ?
    `).run(
      def.name,
      def.shortName,
      def.category,
      def.subtitle,
      def.width,
      def.depth,
      def.height,
      def.pcbThickness,
      def.pcbColor,
      def.visualStyle,
      JSON.stringify(def.mountingHoles),
      JSON.stringify(def.ports),
      isModified ? 1 : 0,
      now,
      def.id
    );
    return { ...def, isCustom: Number(existing.is_custom) === 1 };
  }

  db.prepare(`
    INSERT INTO components (
      id, name, short_name, category, subtitle,
      width, depth, height, pcb_thickness, pcb_color, visual_style,
      mounting_holes_json, ports_json, is_custom, is_modified, sort_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    def.id,
    def.name,
    def.shortName,
    def.category,
    def.subtitle,
    def.width,
    def.depth,
    def.height,
    def.pcbThickness,
    def.pcbColor,
    def.visualStyle,
    JSON.stringify(def.mountingHoles),
    JSON.stringify(def.ports),
    def.isCustom ? 1 : 0,
    0,
    1000,
    now
  );
  return def;
}

export function deleteCustomComponent(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM components WHERE id = ? AND is_custom = 1').run(id);
  return Number(result.changes) > 0;
}

export function resetBuiltinComponent(id: string): ElectronicComponentDef | null {
  const seed = BUILTIN_MAP.get(id);
  if (!seed) return null;
  return upsertComponent(seed, false);
}

export function isBuiltinId(id: string): boolean {
  return BUILTIN_MAP.has(id);
}

export function listProjects(): CaseProject[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, name, data_json, updated_at FROM projects ORDER BY updated_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map((row) => {
    const data = JSON.parse(String(row.data_json)) as CaseProject;
    return {
      ...data,
      id: String(row.id),
      name: String(row.name),
      updatedAt: String(row.updated_at),
    };
  });
}

export function saveProject(project: CaseProject): CaseProject {
  const db = getDb();
  const now = new Date().toISOString();
  const id = cleanStr(project.id, `saved-${Date.now()}`, 100).replace(/[^a-zA-Z0-9_-]/g, '');
  const name = cleanStr(project.name, 'Untitled Case', 100);
  const stored: CaseProject = {
    ...project,
    id,
    name,
    updatedAt: now,
  };

  db.prepare(`
    INSERT INTO projects (id, name, data_json, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `).run(id, name, JSON.stringify(stored), now);

  return stored;
}

export function deleteProject(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function listPresets(): PresetTemplate[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, name, description, data_json FROM presets ORDER BY sort_order ASC')
    .all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    description: String(row.description),
    project: JSON.parse(String(row.data_json)) as PresetTemplate['project'],
  }));
}

export function getWorkspaceState(): Record<string, unknown> | null {
  const db = getDb();
  const row = db
    .prepare('SELECT value_json FROM workspace_state WHERE key = ?')
    .get('active') as Record<string, unknown> | undefined;
  if (!row) return null;
  try {
    return JSON.parse(String(row.value_json)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function saveWorkspaceState(state: Record<string, unknown>): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO workspace_state (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value_json = excluded.value_json,
      updated_at = excluded.updated_at
  `).run('active', JSON.stringify(state), now);
}
