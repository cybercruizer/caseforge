export type ComponentCategory =
  | 'mcu'
  | 'rtc'
  | 'display'
  | 'sensor'
  | 'audio'
  | 'control'
  | 'power'
  | 'relay'
  | 'custom';

export type WallSide = 'front' | 'back' | 'left' | 'right' | 'top';

export type CutoutShape = 'rect' | 'round' | 'slot' | 'usb-c' | 'micro-usb' | 'barrel';

export type ClosureType = 'snap' | 'screw' | 'hinge' | 'friction';

export type ScrewSize = 'M2' | 'M2.5' | 'M3' | 'M4';

export type ViewMode = 'assembled' | 'exploded' | 'printbed' | 'open';

export type CameraPreset = 'iso' | 'top' | 'front' | 'side';

export type VentLocation = 'none' | 'top' | 'sides' | 'both';

export type VentStyle = 'classic' | 'tilt' | 'chevron' | 'honeycomb' | 'round' | 'cross';

export type DockTab = 'components' | 'enclosure' | 'closure' | 'cutouts' | 'saved';

export interface MountingHole {
  /** Offset from component center X (mm) */
  x: number;
  /** Offset from component center Z (mm) */
  z: number;
  /** Hole inner diameter (mm) */
  diameter: number;
}

export interface ComponentPort {
  id: string;
  label: string;
  side: WallSide;
  shape: CutoutShape;
  /** Offset along the wall axis from component center (mm) */
  offsetX: number;
  /** Center height above bottom of PCB (mm) */
  offsetY: number;
  width: number;
  height: number;
  /** Corner radius for rect/usb cutouts (mm) */
  cornerRadius?: number;
}

export type PcbVisualStyle =
  | 'wemos-d1'
  | 'wemos-d1-clone'
  | 'nodemcu'
  | 'esp32-devkit'
  | 'esp32-s3'
  | 'esp32-c3'
  | 'esp32-cam'
  | 'ds3231'
  | 'ds1307'
  | 'oled-096'
  | 'oled-130'
  | 'dht22'
  | 'bme280'
  | 'hcsr04'
  | 'pir-hcsr501'
  | 'buzzer-12mm'
  | 'speaker-28mm'
  | 'speaker-oval'
  | 'button-tactile'
  | 'button-panel'
  | 'rotary-ec11'
  | 'slide-switch'
  | 'rocker-switch'
  | 'barrel-jack'
  | 'microsd-mod'
  | 'ws2812-stick'
  | 'battery-18650'
  | 'tp4056'
  | 'relay-1ch'
  | 'generic';

export interface ElectronicComponentDef {
  id: string;
  name: string;
  shortName: string;
  category: ComponentCategory;
  subtitle: string;
  /** Width along X axis (mm) */
  width: number;
  /** Depth along Z axis (mm) */
  depth: number;
  /** Total height including tallest part above bottom of PCB (mm) */
  height: number;
  /** PCB board thickness (mm) */
  pcbThickness: number;
  /** Primary PCB color hex */
  pcbColor: string;
  visualStyle: PcbVisualStyle;
  mountingHoles: MountingHole[];
  ports: ComponentPort[];
  isCustom?: boolean;
}

export interface PlacedComponent {
  instanceId: string;
  componentId: string;
  label: string;
  /** Center X position relative to enclosure interior center (mm) */
  x: number;
  /** Center Z position relative to enclosure interior center (mm) */
  z: number;
  /** Height from interior floor to bottom of PCB (standoff height, mm) */
  elevation: number;
  /** Rotation around Y axis in degrees (0, 90, 180, 270) */
  rotation: 0 | 90 | 180 | 270;
  /** Whether to auto-generate enclosure cutouts for this component's ports */
  autoCutouts: boolean;
  /** Vertical stack deck (0 = floor/L1, 1 = L2, 2 = L3) */
  stackLevel?: number;
}

export interface CutoutSpec {
  id: string;
  label: string;
  side: WallSide;
  shape: CutoutShape;
  /** Horizontal offset along wall from enclosure center (mm) */
  offsetX: number;
  /** Vertical offset from exterior bottom of case (mm) for walls, or Z offset from center for top */
  offsetY: number;
  width: number;
  height: number;
  cornerRadius: number;
  enabled: boolean;
  isAuto?: boolean;
  sourceInstanceId?: string;
}

export interface EnclosureConfig {
  autoSize: boolean;
  manualInnerWidth: number;
  manualInnerDepth: number;
  manualInnerHeight: number;
  wallThickness: number;
  floorThickness: number;
  lidThickness: number;
  cornerRadius: number;
  innerMargin: number;
  /** Vertical space above tallest component before lid underside (mm) */
  topClearance: number;
  /** Split line height from bottom of interior floor (0 = auto ratio) */
  baseSplitHeightRatio: number;
  standoffsEnabled: boolean;
  cradleSupportsEnabled?: boolean;
  standoffOuterDiameter: number;
  defaultStandoffHeight: number;
  mountingEars: boolean;
  ventLocation: VentLocation;
  ventStyle?: VentStyle;
  ventAngle?: number;
  ventSlotCount: number;
  ventSlotWidth: number;
  materialId: string;
  cutoutClearance: number;
}

export interface ClosureConfig {
  type: ClosureType;
  /** Shared clearance between lid lip/hinge/snap and base (mm) */
  tolerance: number;
  /** Lip height for snap/friction fit (mm) */
  lipHeight: number;
  /** Number of snap latch tabs (2 or 4) */
  snapTabCount: 2 | 4;
  /** Screw size for corner screw closure */
  screwSize: ScrewSize;
  /** Counterbore recess on lid top for screw heads */
  countersink: boolean;
  /** Hinge knuckle count along rear edge */
  hingeKnuckles: 3 | 5 | 7;
  /** Hinge pin diameter (mm) */
  hingePinDiameter: number;
  /** Lid open angle in Open view mode (0 - 175 degrees) */
  hingeOpenAngle: number;
}

export interface MaterialFinish {
  id: string;
  name: string;
  color: string;
  lidColor: string;
  roughness: number;
  metalness: number;
  opacity: number;
  transparent?: boolean;
  printDensity: number;
}

export interface ComputedDimensions {
  innerWidth: number;
  innerDepth: number;
  innerHeight: number;
  outerWidth: number;
  outerDepth: number;
  outerHeight: number;
  /** Height of base part from y=0 to split line (includes floorThickness) */
  baseHeight: number;
  /** Height of lid part from split line to outer top (includes lidThickness) */
  lidHeight: number;
  /** Effective corner radius clamped safely to box proportions */
  effectiveCornerRadius: number;
  /** Effective wall thickness safe for screw bosses */
  wallThickness: number;
  /** World-space center X offset of the auto-sized enclosure bounding box */
  centerX: number;
  /** World-space center Z offset of the auto-sized enclosure bounding box */
  centerZ: number;
}

export interface CaseProject {
  id: string;
  name: string;
  updatedAt: string;
  placements: PlacedComponent[];
  enclosure: EnclosureConfig;
  closure: ClosureConfig;
  customCutouts: CutoutSpec[];
  disabledAutoCutoutIds: string[];
}

export interface PrintStats {
  baseVolumeCm3: number;
  lidVolumeCm3: number;
  totalVolumeCm3: number;
  estimatedGrams: number;
  triangleCount: number;
  printBedWidth: number;
  printBedDepth: number;
  printBedHeight: number;
  estimatedMinutes: number;
}

export interface PresetTemplate {
  id: string;
  name: string;
  description: string;
  project: Omit<CaseProject, 'id' | 'updatedAt'>;
}
