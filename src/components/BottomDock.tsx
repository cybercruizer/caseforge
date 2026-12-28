import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenterHorizontal,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ComponentCollision } from '../utils/layout';
import {
  CATEGORY_LABELS,
  MATERIAL_FINISHES,
} from '../catalog/components';
import {
  CaseProject,
  ClosureConfig,
  ClosureType,
  ComputedDimensions,
  CutoutShape,
  CutoutSpec,
  DockTab,
  ElectronicComponentDef,
  EnclosureConfig,
  PlacedComponent,
  PresetTemplate,
  ScrewSize,
  VentLocation,
  VentStyle,
  ViewMode,
  WallSide,
} from '../types';

interface BottomDockProps {
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  catalog: ElectronicComponentDef[];
  catalogMap: Map<string, ElectronicComponentDef>;
  placements: PlacedComponent[];
  selectedInstanceId: string | null;
  onSelectInstance: (id: string | null) => void;
  onAddComponent: (def: ElectronicComponentDef) => void;
  onOpenCustomModal: () => void;
  onEditComponent: (def: ElectronicComponentDef) => void;
  onDeleteCustomComponent: (id: string) => void;
  onUpdatePlacement: (instanceId: string, patch: Partial<PlacedComponent>) => void;
  onRemovePlacement: (instanceId: string) => void;
  onDuplicatePlacement: (instanceId: string) => void;
  onAutoArrange: () => void;
  onAutoStack: () => void;
  onCenterBoards: () => void;
  collisions: ComponentCollision[];
  onSetPlacementLayer: (instanceId: string, layer: number) => void;
  enclosure: EnclosureConfig;
  onUpdateEnclosure: (patch: Partial<EnclosureConfig>) => void;
  closure: ClosureConfig;
  onUpdateClosure: (patch: Partial<ClosureConfig>) => void;
  dims: ComputedDimensions;
  autoCutouts: CutoutSpec[];
  customCutouts: CutoutSpec[];
  onToggleAutoCutout: (id: string) => void;
  onAddCustomCutout: (cutout: CutoutSpec) => void;
  onRemoveCustomCutout: (id: string) => void;
  onToggleCustomCutout: (id: string) => void;
  viewMode: ViewMode;
  explodeAmount: number;
  onChangeExplode: (v: number) => void;
  savedProjects: CaseProject[];
  presets: PresetTemplate[];
  onSaveProject: () => void;
  onLoadProject: (proj: CaseProject) => void;
  onDeleteProject: (id: string) => void;
  onLoadPreset: (preset: PresetTemplate) => void;
  onImportJson: (file: File) => void;
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  unit = 'mm',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#475569] font-medium truncate">{label}</span>
        <span className="font-mono text-[11px] font-semibold text-[#111827] tabular-nums shrink-0">
          {step < 1 ? value.toFixed(step < 0.1 ? 2 : 1) : value}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cad-slider w-full"
      />
    </div>
  );
}

const CLOSURE_OPTIONS: { id: ClosureType; title: string; desc: string }[] = [
  { id: 'snap', title: 'Snap-Fit Tabs', desc: 'Tool-free flexible lid clips & inner lip' },
  { id: 'screw', title: 'Corner Screws', desc: 'Threaded corner bosses & top countersink' },
  { id: 'hinge', title: 'Hinged + Clasp', desc: 'Rear knuckle barrel hinge & front latch' },
  { id: 'friction', title: 'Friction Lid', desc: 'Minimal press-fit stepped rim' },
];

export function BottomDock({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapsed,
  catalog,
  catalogMap,
  placements,
  selectedInstanceId,
  onSelectInstance,
  onAddComponent,
  onOpenCustomModal,
  onEditComponent,
  onDeleteCustomComponent,
  onUpdatePlacement,
  onRemovePlacement,
  onDuplicatePlacement,
  onAutoArrange,
  onAutoStack,
  onCenterBoards,
  collisions,
  onSetPlacementLayer,
  enclosure,
  onUpdateEnclosure,
  closure,
  onUpdateClosure,
  dims,
  autoCutouts,
  customCutouts,
  onToggleAutoCutout,
  onAddCustomCutout,
  onRemoveCustomCutout,
  onToggleCustomCutout,
  viewMode,
  explodeAmount,
  onChangeExplode,
  savedProjects,
  presets,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  onLoadPreset,
  onImportJson,
}: BottomDockProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Quick custom cutout form state
  const [cutLabel, setCutLabel] = useState('Cable Hole');
  const [cutSide, setCutSide] = useState<WallSide>('front');
  const [cutShape, setCutShape] = useState<CutoutShape>('round');
  const [cutOffsetX, setCutOffsetX] = useState(0);
  const [cutOffsetY, setCutOffsetY] = useState(12);
  const [cutW, setCutW] = useState(8);
  const [cutH, setCutH] = useState(8);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q);
    });
  }, [catalog, categoryFilter, search]);

  const selectedPlacement = placements.find((p) => p.instanceId === selectedInstanceId) ?? null;
  const selectedDef = selectedPlacement ? catalogMap.get(selectedPlacement.componentId) : null;

  const tabs: { id: DockTab; label: string }[] = [
    { id: 'components', label: `Components (${placements.length})` },
    { id: 'enclosure', label: 'Enclosure' },
    { id: 'closure', label: 'Closure' },
    { id: 'cutouts', label: 'Cutouts & Vents' },
    { id: 'saved', label: 'Saved & Presets' },
  ];

  const handleAddCutout = (e: React.FormEvent) => {
    e.preventDefault();
    const spec: CutoutSpec = {
      id: `cut-${Date.now()}`,
      label: cutLabel.trim() || 'Custom Cutout',
      side: cutSide,
      shape: cutShape,
      offsetX: Number(cutOffsetX) || 0,
      offsetY: Number(cutOffsetY) || 10,
      width: Math.max(2, Number(cutW) || 6),
      height: Math.max(2, cutShape === 'round' || cutShape === 'barrel' ? Number(cutW) || 6 : Number(cutH) || 6),
      cornerRadius: cutShape === 'usb-c' ? 2.0 : cutShape === 'slot' ? 4.0 : 1.0,
      enabled: true,
    };
    onAddCustomCutout(spec);
  };

  return (
    <div
      className="fixed bottom-4 left-1/2 z-20 w-[min(1160px,calc(100vw-24px))] transition-transform duration-200"
      style={{ transform: collapsed ? 'translate(-50%, calc(100% - 42px))' : 'translate(-50%, 0)' }}
    >
      <div className="bg-white border border-[#D4D8DF] rounded-xl shadow-[0_8px_28px_rgba(15,23,42,0.1)] overflow-hidden">
        {/* Dock Tab Header Bar */}
        <div className="flex items-center justify-between gap-4 px-3 h-[42px] border-b border-[#E5E7EB] bg-[#F8F9FB]">
          <div className="flex items-center gap-1 overflow-x-auto cad-scroll">
            {tabs.map((tab) => {
              const active = activeTab === tab.id && !collapsed;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    if (collapsed) onToggleCollapsed();
                    onTabChange(tab.id);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-[#111827] shadow-xs border border-[#DCE0E6]'
                      : 'text-[#526071] hover:text-[#111827]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {viewMode === 'exploded' && !collapsed && (
              <div className="hidden sm:flex items-center gap-2 pr-2 border-r border-[#E2E6EC]">
                <span className="text-[11px] font-medium text-[#526071] whitespace-nowrap">Explode</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={explodeAmount}
                  onChange={(e) => onChangeExplode(Number(e.target.value))}
                  className="cad-slider w-20"
                />
              </div>
            )}

            {viewMode === 'open' && closure.type === 'hinge' && !collapsed && (
              <div className="hidden sm:flex items-center gap-2 pr-2 border-r border-[#E2E6EC]">
                <span className="text-[11px] font-medium text-[#526071] whitespace-nowrap">
                  Angle {closure.hingeOpenAngle}°
                </span>
                <input
                  type="range"
                  min={0}
                  max={175}
                  step={5}
                  value={closure.hingeOpenAngle}
                  onChange={(e) => onUpdateClosure({ hingeOpenAngle: Number(e.target.value) })}
                  className="cad-slider w-20"
                />
              </div>
            )}

            <button
              onClick={onToggleCollapsed}
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#526071] hover:text-[#111827] rounded-md hover:bg-[#EBEEF3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Toggle panel (H)"
            >
              {collapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  Controls
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  Hide
                </>
              )}
            </button>
          </div>
        </div>

        {/* Dock Content Area */}
        <div className="h-[224px] overflow-y-auto cad-scroll px-5 py-4 bg-white">
          {/* TAB 1: COMPONENTS */}
          {activeTab === 'components' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-5 h-full">
              {/* Left: Component Library */}
              <div className="flex flex-col min-w-0 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 overflow-x-auto cad-scroll">
                    {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => setCategoryFilter(key)}
                        className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          categoryFilter === key
                            ? 'bg-[#111827] text-white'
                            : 'text-[#526071] hover:bg-[#F1F3F6] hover:text-[#111827]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter boards..."
                      className="w-32 px-2.5 py-1 text-[11px] rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
                    />
                    <button
                      onClick={onOpenCustomModal}
                      className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#D95B16] border border-[#D95B16]/40 rounded-md hover:bg-[#D95B16]/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Custom
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 overflow-y-auto cad-scroll pr-1 flex-1">
                  {filteredCatalog.map((def) => (
                    <div
                      key={def.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-caseforge-component', def.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      className="group relative border border-[#E2E6EC] hover:border-[#D95B16] rounded-lg p-2.5 text-left transition-colors bg-[#FAFBFD] hover:bg-white flex flex-col justify-between cursor-grab active:cursor-grabbing"
                      title="Click to add or drag onto the 3D viewport"
                    >
                      <button
                        onClick={() => onAddComponent(def)}
                        className="text-left w-full cursor-pointer pr-6"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                            style={{ backgroundColor: def.pcbColor }}
                          />
                          <span className="text-xs font-semibold text-[#111827] truncate">
                            {def.shortName}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-[#64748B] tabular-nums mt-1">
                          {def.width}×{def.depth}×{def.height} mm
                        </div>
                        <div className="text-[10px] text-[#94A3B8] truncate mt-0.5">
                          {def.mountingHoles.length} holes
                          {def.ports.length > 0 ? ` · ${def.ports.length} port` : ''}
                        </div>
                      </button>
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditComponent(def);
                          }}
                          className="p-1 text-[#64748B] hover:text-[#D95B16] rounded hover:bg-[#F3F4F6] cursor-pointer"
                          title="Edit 3D component"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {def.isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteCustomComponent(def.id);
                            }}
                            className="p-1 text-[#94A3B8] hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                            title="Delete custom component"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {filteredCatalog.length === 0 && (
                    <div className="col-span-full py-6 text-center text-xs text-[#64748B]">
                      No components match your filter. Try creating a Custom board.
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Active Placed Components & Inspector */}
              <div className="flex flex-col border-t lg:border-t-0 lg:border-l border-[#E5E7EB] pt-3 lg:pt-0 lg:pl-5 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#111827] truncate">
                    Placed ({placements.length})
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      onClick={onCenterBoards}
                      className="flex items-center gap-1 text-[11px] font-medium text-[#526071] hover:text-[#111827] cursor-pointer whitespace-nowrap"
                      title="Center all boards symmetrically to tighten box size"
                    >
                      <AlignCenterHorizontal className="w-3 h-3" />
                      Center
                    </button>
                    <button
                      onClick={onAutoStack}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#D95B16] hover:text-[#B84A0E] cursor-pointer whitespace-nowrap"
                      title="Stack components into compact vertical decks"
                    >
                      <Layers className="w-3 h-3" />
                      Auto-Stack
                    </button>
                    <button
                      onClick={onAutoArrange}
                      className="flex items-center gap-1 text-[11px] font-medium text-[#526071] hover:text-[#111827] cursor-pointer whitespace-nowrap"
                      title="Lay all components flat on the floor"
                    >
                      <LayoutGrid className="w-3 h-3" />
                      Flat
                    </button>
                  </div>
                </div>

                {placements.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#D4D8DF] rounded-lg px-4 text-center">
                    Click any board on the left to place it inside the enclosure.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 flex-1 min-h-0">
                    {/* Scrollable list of placed instances */}
                    <div className="flex items-center gap-1.5 overflow-x-auto cad-scroll pb-0.5">
                      {placements.map((p) => {
                        const lvl = p.stackLevel ?? 0;
                        const hasOverlap = collisions.some(
                          (c) => c.aId === p.instanceId || c.bId === p.instanceId
                        );
                        return (
                          <button
                            key={p.instanceId}
                            onClick={() => onSelectInstance(p.instanceId)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                              p.instanceId === selectedInstanceId
                                ? hasOverlap
                                  ? 'border-amber-500 bg-amber-50 text-[#111827]'
                                  : 'border-[#D95B16] bg-[#D95B16]/10 text-[#111827]'
                                : hasOverlap
                                  ? 'border-amber-400 bg-amber-50/60 text-[#92400E]'
                                  : 'border-[#DCE0E6] bg-white text-[#526071] hover:border-[#9CA3AF]'
                            }`}
                          >
                            {p.label}
                            {lvl > 0 ? (
                              <span className="ml-1 font-mono text-[10px] text-[#D95B16]">
                                L{lvl + 1}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {collisions.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[10px] text-[#B45309] font-medium">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          Overlap: {collisions[0].aLabel} ↔ {collisions[0].bLabel} — move apart or raise layer
                        </span>
                      </div>
                    )}

                    {selectedPlacement && selectedDef && (
                      <div className="space-y-2 pt-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#111827] truncate">
                              {selectedDef.name}
                            </div>
                            <div className="text-[10px] text-[#64748B] font-mono tabular-nums">
                              {selectedDef.width}×{selectedDef.depth}×{selectedDef.height} mm · Rot {selectedPlacement.rotation}°
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <div className="flex items-center gap-0.5 p-0.5 bg-[#F1F3F6] rounded-md mr-1">
                              {[0, 1, 2].map((lvl) => (
                                <button
                                  key={lvl}
                                  onClick={() => onSetPlacementLayer(selectedPlacement.instanceId, lvl)}
                                  className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded cursor-pointer ${
                                    (selectedPlacement.stackLevel ?? 0) === lvl
                                      ? 'bg-white text-[#D95B16] shadow-xs'
                                      : 'text-[#64748B] hover:text-[#111827]'
                                  }`}
                                  title={`Move to stack layer ${lvl + 1}`}
                                >
                                  L{lvl + 1}
                                </button>
                              ))}
                            </div>
                            <button
                              onClick={() => onEditComponent(selectedDef)}
                              className="p-1.5 rounded-md border border-[#DCE0E6] hover:bg-[#D95B16]/8 hover:border-[#D95B16]/40 text-[#374151] hover:text-[#D95B16] cursor-pointer"
                              title="Edit 3D component dimensions, holes & ports"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                onUpdatePlacement(selectedPlacement.instanceId, {
                                  rotation: (((selectedPlacement.rotation + 90) % 360) as 0 | 90 | 180 | 270),
                                })
                              }
                              className="p-1.5 rounded-md border border-[#DCE0E6] hover:bg-[#F3F4F6] text-[#374151] cursor-pointer"
                              title="Rotate 90°"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDuplicatePlacement(selectedPlacement.instanceId)}
                              className="p-1.5 rounded-md border border-[#DCE0E6] hover:bg-[#F3F4F6] text-[#374151] cursor-pointer"
                              title="Duplicate"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onRemovePlacement(selectedPlacement.instanceId)}
                              className="p-1.5 rounded-md border border-[#DCE0E6] hover:bg-red-50 hover:border-red-200 text-[#64748B] hover:text-red-600 cursor-pointer"
                              title="Remove board"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          <SliderField
                            label="Pos X"
                            value={selectedPlacement.x}
                            min={-65}
                            max={65}
                            step={0.5}
                            onChange={(x) => onUpdatePlacement(selectedPlacement.instanceId, { x })}
                          />
                          <SliderField
                            label="Pos Z"
                            value={selectedPlacement.z}
                            min={-65}
                            max={65}
                            step={0.5}
                            onChange={(z) => onUpdatePlacement(selectedPlacement.instanceId, { z })}
                          />
                          <SliderField
                            label="Height"
                            value={selectedPlacement.elevation}
                            min={0}
                            max={60}
                            step={0.5}
                            onChange={(elevation) =>
                              onUpdatePlacement(selectedPlacement.instanceId, { elevation })
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ENCLOSURE */}
          {activeTab === 'enclosure' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {/* Column 1: Sizing */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111827]">Sizing Mode</span>
                  <div className="flex items-center gap-0.5 p-0.5 bg-[#F1F3F6] rounded-md">
                    <button
                      onClick={() => onUpdateEnclosure({ autoSize: true })}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                        enclosure.autoSize ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'
                      }`}
                    >
                      Auto-Fit
                    </button>
                    <button
                      onClick={() =>
                        onUpdateEnclosure({
                          autoSize: false,
                          manualInnerWidth: dims.innerWidth,
                          manualInnerDepth: dims.innerDepth,
                          manualInnerHeight: dims.innerHeight,
                        })
                      }
                      className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                        !enclosure.autoSize ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                </div>

                {enclosure.autoSize ? (
                  <div className="space-y-3">
                    <SliderField
                      label="Side Margin"
                      value={enclosure.innerMargin}
                      min={2}
                      max={20}
                      step={0.5}
                      onChange={(innerMargin) => onUpdateEnclosure({ innerMargin })}
                    />
                    <SliderField
                      label="Top Clearance"
                      value={enclosure.topClearance}
                      min={1}
                      max={20}
                      step={0.5}
                      onChange={(topClearance) => onUpdateEnclosure({ topClearance })}
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <SliderField
                      label="Inner W"
                      value={enclosure.manualInnerWidth}
                      min={28}
                      max={180}
                      step={1}
                      onChange={(manualInnerWidth) => onUpdateEnclosure({ manualInnerWidth })}
                    />
                    <SliderField
                      label="Inner D"
                      value={enclosure.manualInnerDepth}
                      min={24}
                      max={180}
                      step={1}
                      onChange={(manualInnerDepth) => onUpdateEnclosure({ manualInnerDepth })}
                    />
                    <SliderField
                      label="Inner H"
                      value={enclosure.manualInnerHeight}
                      min={12}
                      max={90}
                      step={1}
                      onChange={(manualInnerHeight) => onUpdateEnclosure({ manualInnerHeight })}
                    />
                  </div>
                )}

                <div className="pt-1 text-[11px] font-mono text-[#64748B] tabular-nums">
                  Outer: {dims.outerWidth.toFixed(1)} × {dims.outerDepth.toFixed(1)} × {dims.outerHeight.toFixed(1)} mm
                </div>
              </div>

              {/* Column 2: Walls & Corners */}
              <div className="space-y-3">
                <span className="text-xs font-semibold text-[#111827]">Shell Geometry</span>
                <SliderField
                  label="Wall Thickness"
                  value={enclosure.wallThickness}
                  min={1.4}
                  max={5.0}
                  step={0.2}
                  onChange={(wallThickness) => onUpdateEnclosure({ wallThickness })}
                />
                <SliderField
                  label="Corner Radius"
                  value={enclosure.cornerRadius}
                  min={0}
                  max={12}
                  step={0.5}
                  onChange={(cornerRadius) => onUpdateEnclosure({ cornerRadius })}
                />
                <SliderField
                  label="Floor Thickness"
                  value={enclosure.floorThickness}
                  min={1.2}
                  max={4.0}
                  step={0.2}
                  onChange={(floorThickness) => onUpdateEnclosure({ floorThickness })}
                />
              </div>

              {/* Column 3: Lid Split & Hardware */}
              <div className="space-y-3">
                <span className="text-xs font-semibold text-[#111827]">Lid & Mounting</span>
                <SliderField
                  label="Lid Thickness"
                  value={enclosure.lidThickness}
                  min={1.2}
                  max={4.0}
                  step={0.2}
                  onChange={(lidThickness) => onUpdateEnclosure({ lidThickness })}
                />
                <SliderField
                  label="Base Height Split"
                  value={Math.round(enclosure.baseSplitHeightRatio * 100)}
                  min={45}
                  max={88}
                  step={1}
                  unit="%"
                  onChange={(pct) => onUpdateEnclosure({ baseSplitHeightRatio: pct / 100 })}
                />
                <div className="flex flex-col gap-1.5 pt-1">
                  <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enclosure.standoffsEnabled}
                      onChange={(e) => onUpdateEnclosure({ standoffsEnabled: e.target.checked })}
                      className="accent-[#D95B16]"
                    />
                    PCB Standoffs (auto-aligned)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enclosure.cradleSupportsEnabled !== false}
                      onChange={(e) =>
                        onUpdateEnclosure({ cradleSupportsEnabled: e.target.checked })
                      }
                      className="accent-[#D95B16]"
                    />
                    Wall/Corner Cradles (no-hole boards)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enclosure.mountingEars}
                      onChange={(e) => onUpdateEnclosure({ mountingEars: e.target.checked })}
                      className="accent-[#D95B16]"
                    />
                    External Wall-Mount Ears
                  </label>
                </div>
              </div>

              {/* Column 4: Filament Finish */}
              <div className="space-y-3">
                <span className="text-xs font-semibold text-[#111827]">Filament Finish</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {MATERIAL_FINISHES.map((m) => {
                    const active = enclosure.materialId === m.id;
                    return (
                      <button
                        key={m.id}
                        onClick={() => onUpdateEnclosure({ materialId: m.id })}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#D95B16] bg-[#D95B16]/8'
                            : 'border-[#E2E6EC] hover:border-[#9CA3AF]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: m.color }}
                        />
                        <span className="text-[11px] font-medium text-[#111827] truncate">
                          {m.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CLOSURE */}
          {activeTab === 'closure' && (
            <div className="grid grid-cols-1 md:grid-cols-[1.5fr_1fr] gap-6">
              <div>
                <div className="text-xs font-semibold text-[#111827] mb-2.5">Closure Mechanism</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {CLOSURE_OPTIONS.map((opt) => {
                    const active = closure.type === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => onUpdateClosure({ type: opt.id })}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#D95B16] bg-[#D95B16]/6'
                            : 'border-[#E2E6EC] hover:border-[#9CA3AF] bg-[#FAFBFD]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#111827]">{opt.title}</div>
                        <div className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t md:border-t-0 md:border-l border-[#E5E7EB] pt-3 md:pt-0 md:pl-6 space-y-3">
                <div className="text-xs font-semibold text-[#111827]">
                  {closure.type === 'snap' && 'Snap-Fit Parameters'}
                  {closure.type === 'screw' && 'Screw Boss Parameters'}
                  {closure.type === 'hinge' && 'Hinge Parameters'}
                  {closure.type === 'friction' && 'Friction Fit Parameters'}
                </div>

                {(closure.type === 'snap' || closure.type === 'friction') && (
                  <>
                    <SliderField
                      label="Lip Depth"
                      value={closure.lipHeight}
                      min={2}
                      max={8}
                      step={0.5}
                      onChange={(lipHeight) => onUpdateClosure({ lipHeight })}
                    />
                    <SliderField
                      label="Fit Tolerance"
                      value={closure.tolerance}
                      min={0.1}
                      max={0.6}
                      step={0.05}
                      onChange={(tolerance) => onUpdateClosure({ tolerance })}
                    />
                    {closure.type === 'snap' && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-[#475569]">Latch Tabs</span>
                        <div className="flex items-center gap-1 p-0.5 bg-[#F1F3F6] rounded-md">
                          {([2, 4] as const).map((cnt) => (
                            <button
                              key={cnt}
                              onClick={() => onUpdateClosure({ snapTabCount: cnt })}
                              className={`px-3 py-1 text-[11px] font-medium rounded cursor-pointer ${
                                closure.snapTabCount === cnt
                                  ? 'bg-white text-[#111827] shadow-xs'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {cnt} Tabs
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {closure.type === 'screw' && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#475569]">Screw Size</span>
                      <div className="flex items-center gap-1 p-0.5 bg-[#F1F3F6] rounded-md">
                        {(['M2', 'M2.5', 'M3', 'M4'] as ScrewSize[]).map((sz) => (
                          <button
                            key={sz}
                            onClick={() => onUpdateClosure({ screwSize: sz })}
                            className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded cursor-pointer ${
                              closure.screwSize === sz
                                ? 'bg-white text-[#111827] shadow-xs'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={closure.countersink}
                        onChange={(e) => onUpdateClosure({ countersink: e.target.checked })}
                        className="accent-[#D95B16]"
                      />
                      Recessed Screw Head Collar
                    </label>
                    <p className="text-[11px] text-[#64748B] leading-snug">
                      Corner bosses auto-expand the enclosure interior margin so screws clear every PCB.
                    </p>
                  </>
                )}

                {closure.type === 'hinge' && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#475569]">Knuckles</span>
                      <div className="flex items-center gap-1 p-0.5 bg-[#F1F3F6] rounded-md">
                        {([3, 5, 7] as const).map((k) => (
                          <button
                            key={k}
                            onClick={() => onUpdateClosure({ hingeKnuckles: k })}
                            className={`px-3 py-1 text-[11px] font-medium rounded cursor-pointer ${
                              closure.hingeKnuckles === k
                                ? 'bg-white text-[#111827] shadow-xs'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    </div>
                    <SliderField
                      label="Pin Diameter"
                      value={closure.hingePinDiameter}
                      min={1.8}
                      max={4.0}
                      step={0.2}
                      onChange={(hingePinDiameter) => onUpdateClosure({ hingePinDiameter })}
                    />
                    <SliderField
                      label="Open Preview Angle"
                      value={closure.hingeOpenAngle}
                      min={0}
                      max={175}
                      step={5}
                      unit="°"
                      onChange={(hingeOpenAngle) => onUpdateClosure({ hingeOpenAngle })}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: CUTOUTS & VENTS */}
          {activeTab === 'cutouts' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr_0.9fr] gap-5">
              {/* Auto & Custom Cutout List */}
              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111827]">
                    Active Port Cutouts ({autoCutouts.length + customCutouts.length})
                  </span>
                  <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                    +{enclosure.cutoutClearance.toFixed(1)}mm pad
                  </span>
                </div>
                <div className="space-y-1.5 max-h-[155px] overflow-y-auto cad-scroll pr-1">
                  {autoCutouts.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFBFD] text-xs"
                    >
                      <div className="min-w-0">
                        <div className={`font-medium truncate ${c.enabled ? 'text-[#111827]' : 'text-[#94A3B8] line-through'}`}>
                          {c.label}
                        </div>
                        <div className="text-[10px] font-mono text-[#64748B] tabular-nums">
                          {c.side} · {c.width}×{c.height} mm · Auto
                        </div>
                      </div>
                      <button
                        onClick={() => onToggleAutoCutout(c.id)}
                        className="p-1 text-[#64748B] hover:text-[#111827] cursor-pointer shrink-0"
                        title={c.enabled ? 'Disable cutout' : 'Enable cutout'}
                      >
                        {c.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  ))}
                  {customCutouts.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-[#E5E7EB] bg-white text-xs"
                    >
                      <div className="min-w-0">
                        <div className={`font-medium truncate ${c.enabled ? 'text-[#111827]' : 'text-[#94A3B8] line-through'}`}>
                          {c.label}
                        </div>
                        <div className="text-[10px] font-mono text-[#64748B] tabular-nums">
                          {c.side} · {c.shape} · {c.width}×{c.height} mm
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => onToggleCustomCutout(c.id)}
                          className="p-1 text-[#64748B] hover:text-[#111827] cursor-pointer"
                        >
                          {c.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => onRemoveCustomCutout(c.id)}
                          className="p-1 text-[#64748B] hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {autoCutouts.length === 0 && customCutouts.length === 0 && (
                    <div className="py-5 text-center text-xs text-[#64748B] border border-dashed border-[#D4D8DF] rounded-md">
                      No cutouts yet. Add a board with ports or add a manual hole.
                    </div>
                  )}
                </div>
              </div>

              {/* Add Custom Cutout Form */}
              <form
                onSubmit={handleAddCutout}
                className="space-y-2 border-t lg:border-t-0 lg:border-l border-[#E5E7EB] pt-3 lg:pt-0 lg:pl-5"
              >
                <div className="text-xs font-semibold text-[#111827]">Add Custom Cutout</div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={cutLabel}
                    onChange={(e) => setCutLabel(e.target.value)}
                    placeholder="Label"
                    className="col-span-3 px-2.5 py-1 text-xs rounded-md border border-[#D4D8DF]"
                  />
                  <select
                    value={cutSide}
                    onChange={(e) => setCutSide(e.target.value as WallSide)}
                    className="px-2 py-1 text-[11px] rounded-md border border-[#D4D8DF] bg-white"
                  >
                    <option value="front">Front</option>
                    <option value="back">Back</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                    <option value="top">Top Lid</option>
                  </select>
                  <select
                    value={cutShape}
                    onChange={(e) => setCutShape(e.target.value as CutoutShape)}
                    className="px-2 py-1 text-[11px] rounded-md border border-[#D4D8DF] bg-white"
                  >
                    <option value="round">Round</option>
                    <option value="rect">Rect</option>
                    <option value="slot">Slot</option>
                    <option value="usb-c">USB-C</option>
                    <option value="micro-usb">Micro-USB</option>
                    <option value="barrel">Barrel</option>
                  </select>
                  <input
                    type="number"
                    value={cutW}
                    step="0.5"
                    min="2"
                    onChange={(e) => setCutW(Number(e.target.value))}
                    placeholder="W"
                    title="Width / Diameter (mm)"
                    className="px-2 py-1 font-mono text-[11px] tabular-nums rounded-md border border-[#D4D8DF]"
                  />
                  <input
                    type="number"
                    value={cutOffsetX}
                    step="1"
                    onChange={(e) => setCutOffsetX(Number(e.target.value))}
                    placeholder="X"
                    title="Horizontal Offset (mm)"
                    className="px-2 py-1 font-mono text-[11px] tabular-nums rounded-md border border-[#D4D8DF]"
                  />
                  <input
                    type="number"
                    value={cutOffsetY}
                    step="1"
                    onChange={(e) => setCutOffsetY(Number(e.target.value))}
                    placeholder="Y/Z"
                    title="Height from bottom (mm) or Z on top lid"
                    className="px-2 py-1 font-mono text-[11px] tabular-nums rounded-md border border-[#D4D8DF]"
                  />
                  <input
                    type="number"
                    value={cutH}
                    step="0.5"
                    min="2"
                    disabled={cutShape === 'round' || cutShape === 'barrel'}
                    onChange={(e) => setCutH(Number(e.target.value))}
                    placeholder="H"
                    title="Height (mm)"
                    className="px-2 py-1 font-mono text-[11px] tabular-nums rounded-md border border-[#D4D8DF] disabled:bg-[#F3F4F6]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 text-xs font-semibold text-white bg-[#111827] hover:bg-[#1F2937] rounded-md transition-colors cursor-pointer"
                >
                  Add Hole / Port
                </button>
              </form>

              {/* Ventilation & Style */}
              <div className="space-y-2 border-t lg:border-t-0 lg:border-l border-[#E5E7EB] pt-3 lg:pt-0 lg:pl-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111827]">Cooling Vents</span>
                  <div className="flex items-center gap-0.5 p-0.5 bg-[#F1F3F6] rounded-md">
                    {(['none', 'sides', 'top', 'both'] as VentLocation[]).map((loc) => (
                      <button
                        key={loc}
                        onClick={() => onUpdateEnclosure({ ventLocation: loc })}
                        className={`px-1.5 py-0.5 text-[10px] font-medium rounded capitalize cursor-pointer ${
                          enclosure.ventLocation === loc
                            ? 'bg-white text-[#111827] shadow-xs'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {([
                    { id: 'classic', label: 'Classic' },
                    { id: 'tilt', label: 'Tilt' },
                    { id: 'chevron', label: 'Chevron' },
                    { id: 'honeycomb', label: 'Hex' },
                    { id: 'round', label: 'Round' },
                    { id: 'cross', label: 'Slits' },
                  ] as { id: VentStyle; label: string }[]).map((st) => {
                    const active = (enclosure.ventStyle ?? 'classic') === st.id;
                    return (
                      <button
                        key={st.id}
                        onClick={() => onUpdateEnclosure({ ventStyle: st.id })}
                        className={`py-1 px-1.5 text-[10px] font-medium rounded border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#D95B16] bg-[#D95B16]/10 text-[#111827]'
                            : 'border-[#E2E6EC] bg-[#FAFBFD] text-[#526071] hover:border-[#9CA3AF]'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <SliderField
                    label="Count"
                    value={enclosure.ventSlotCount}
                    min={2}
                    max={8}
                    step={1}
                    unit=""
                    onChange={(ventSlotCount) => onUpdateEnclosure({ ventSlotCount })}
                  />
                  {(enclosure.ventStyle === 'tilt' || enclosure.ventStyle === 'chevron') ? (
                    <SliderField
                      label="Angle"
                      value={enclosure.ventAngle ?? 35}
                      min={15}
                      max={60}
                      step={5}
                      unit="°"
                      onChange={(ventAngle) => onUpdateEnclosure({ ventAngle })}
                    />
                  ) : (
                    <SliderField
                      label="Clearance"
                      value={enclosure.cutoutClearance}
                      min={0.2}
                      max={2.4}
                      step={0.2}
                      onChange={(cutoutClearance) => onUpdateEnclosure({ cutoutClearance })}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: SAVED & PRESETS */}
          {activeTab === 'saved' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
              {/* Saved Projects */}
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111827]">
                    Saved Designs ({savedProjects.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onImportJson(file);
                        e.target.value = '';
                      }}
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[#D4D8DF] rounded-md hover:bg-[#F3F4F6] text-[#374151] cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      Import JSON
                    </button>
                    <button
                      onClick={onSaveProject}
                      className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#D95B16] hover:bg-[#C24E10] rounded-md cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      Save Current
                    </button>
                  </div>
                </div>

                {savedProjects.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#64748B] border border-dashed border-[#D4D8DF] rounded-lg">
                    No saved designs yet. Click “Save Current” to store your enclosure.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[145px] overflow-y-auto cad-scroll pr-1">
                    {savedProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E2E6EC] hover:border-[#D95B16] bg-[#FAFBFD] transition-colors"
                      >
                        <button
                          onClick={() => onLoadProject(proj)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-[#111827] truncate">
                            {proj.name}
                          </div>
                          <div className="text-[10px] text-[#64748B] truncate mt-0.5">
                            {proj.placements.length} boards · {proj.closure.type} ·{' '}
                            {new Date(proj.updatedAt).toLocaleDateString()}
                          </div>
                        </button>
                        <button
                          onClick={() => onDeleteProject(proj.id)}
                          className="p-1 text-[#94A3B8] hover:text-red-600 cursor-pointer shrink-0"
                          title="Delete saved design"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Starter Templates */}
              <div className="space-y-2.5 border-t lg:border-t-0 lg:border-l border-[#E5E7EB] pt-3 lg:pt-0 lg:pl-5">
                <span className="text-xs font-semibold text-[#111827]">
                  Starter Templates ({presets.length})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[145px] overflow-y-auto cad-scroll pr-1">
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => onLoadPreset(preset)}
                      className="p-2.5 rounded-lg border border-[#E2E6EC] hover:border-[#111827] bg-white text-left transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#111827] truncate">
                        {preset.name}
                      </div>
                      <div className="text-[10px] text-[#64748B] line-clamp-2 mt-0.5">
                        {preset.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
