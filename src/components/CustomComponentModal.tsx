import React, { useEffect, useState } from 'react';
import { Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  ComponentCategory,
  ComponentPort,
  CutoutShape,
  ElectronicComponentDef,
  MountingHole,
  PcbVisualStyle,
  WallSide,
} from '../types';

interface CustomComponentModalProps {
  open: boolean;
  onClose: () => void;
  editingComponent?: ElectronicComponentDef | null;
  onSave: (comp: ElectronicComponentDef, isEdit: boolean) => void;
  onResetBuiltin?: (id: string) => void;
}

const PCB_COLORS = [
  '#1E4E79',
  '#1B1F24',
  '#1B5A96',
  '#216E39',
  '#5B2A86',
  '#8B2635',
  '#374151',
  '#9A3412',
];

const VISUAL_STYLE_OPTIONS: { value: PcbVisualStyle; label: string }[] = [
  { value: 'generic', label: 'Generic PCB / Block' },
  { value: 'wemos-d1', label: 'Wemos D1 Mini' },
  { value: 'wemos-d1-clone', label: 'Wemos D1 Clone (USB-C)' },
  { value: 'nodemcu', label: 'NodeMCU ESP8266' },
  { value: 'esp32-devkit', label: 'ESP32 DevKitC' },
  { value: 'esp32-s3', label: 'ESP32-S3 DevKit' },
  { value: 'esp32-c3', label: 'ESP32-C3 SuperMini' },
  { value: 'esp32-cam', label: 'ESP32-CAM' },
  { value: 'ds3231', label: 'DS3231 RTC' },
  { value: 'ds1307', label: 'DS1307 RTC' },
  { value: 'oled-096', label: '0.96" OLED' },
  { value: 'oled-130', label: '1.3" OLED' },
  { value: 'dht22', label: 'DHT22 / AM2302' },
  { value: 'bme280', label: 'BME280 Breakout' },
  { value: 'hcsr04', label: 'HC-SR04 Ultrasonic' },
  { value: 'pir-hcsr501', label: 'PIR HC-SR501' },
  { value: 'buzzer-12mm', label: '12mm Buzzer' },
  { value: 'speaker-28mm', label: '28mm Round Speaker' },
  { value: 'speaker-oval', label: 'Oval Speaker' },
  { value: 'button-tactile', label: 'Tactile Push Button' },
  { value: 'button-panel', label: '16mm Panel Button' },
  { value: 'rotary-ec11', label: 'EC11 Rotary Encoder' },
  { value: 'slide-switch', label: 'Slide Switch' },
  { value: 'rocker-switch', label: 'Rocker Switch' },
  { value: 'barrel-jack', label: 'DC Barrel Jack' },
  { value: 'microsd-mod', label: 'MicroSD Module' },
  { value: 'ws2812-stick', label: 'WS2812B 8-LED Stick' },
  { value: 'battery-18650', label: '18650 Holder' },
  { value: 'tp4056', label: 'TP4056 Charger' },
  { value: 'relay-1ch', label: '1-Ch Relay Module' },
];

const CATEGORY_OPTIONS: { value: ComponentCategory; label: string }[] = [
  { value: 'custom', label: 'Custom' },
  { value: 'mcu', label: 'ESP / MCU' },
  { value: 'rtc', label: 'RTC' },
  { value: 'display', label: 'Display' },
  { value: 'sensor', label: 'Sensor' },
  { value: 'audio', label: 'Audio' },
  { value: 'control', label: 'Control' },
  { value: 'power', label: 'Power' },
  { value: 'relay', label: 'Relay' },
];

export function CustomComponentModal({
  open,
  onClose,
  editingComponent,
  onSave,
  onResetBuiltin,
}: CustomComponentModalProps) {
  const isEdit = Boolean(editingComponent);

  const [name, setName] = useState('Custom Sensor Board');
  const [shortName, setShortName] = useState('');
  const [category, setCategory] = useState<ComponentCategory>('custom');
  const [visualStyle, setVisualStyle] = useState<PcbVisualStyle>('generic');
  const [width, setWidth] = useState(40);
  const [depth, setDepth] = useState(25);
  const [height, setHeight] = useState(10);
  const [pcbThickness, setPcbThickness] = useState(1.6);
  const [pcbColor, setPcbColor] = useState('#216E39');
  const [holes, setHoles] = useState<MountingHole[]>([]);
  const [ports, setPorts] = useState<ComponentPort[]>([]);

  // Quick hole preset helpers
  const [holeDiameter, setHoleDiameter] = useState(2.6);
  const [holeInset, setHoleInset] = useState(3.0);

  useEffect(() => {
    if (!open) return;
    if (editingComponent) {
      setName(editingComponent.name);
      setShortName(editingComponent.shortName);
      setCategory(editingComponent.category);
      setVisualStyle(editingComponent.visualStyle);
      setWidth(editingComponent.width);
      setDepth(editingComponent.depth);
      setHeight(editingComponent.height);
      setPcbThickness(editingComponent.pcbThickness);
      setPcbColor(editingComponent.pcbColor);
      setHoles(editingComponent.mountingHoles.map((h) => ({ ...h })));
      setPorts(editingComponent.ports.map((p) => ({ ...p })));
    } else {
      setName('Custom Sensor Board');
      setShortName('');
      setCategory('custom');
      setVisualStyle('generic');
      setWidth(40);
      setDepth(25);
      setHeight(10);
      setPcbThickness(1.6);
      setPcbColor('#216E39');
      setHoles([
        { x: -17, z: -9.5, diameter: 2.6 },
        { x: 17, z: -9.5, diameter: 2.6 },
        { x: -17, z: 9.5, diameter: 2.6 },
        { x: 17, z: 9.5, diameter: 2.6 },
      ]);
      setPorts([]);
    }
  }, [open, editingComponent]);

  if (!open) return null;

  const applyHolePreset = (preset: 'none' | 'corners4' | 'opposite2') => {
    const w = Math.max(8, Number(width) || 30);
    const d = Math.max(8, Number(depth) || 20);
    const inset = Math.max(1.5, Math.min(Math.min(w, d) / 2 - 1.5, Number(holeInset) || 3));
    const dia = Math.max(1.2, Math.min(8, Number(holeDiameter) || 2.5));
    if (preset === 'none') {
      setHoles([]);
    } else if (preset === 'opposite2') {
      setHoles([
        { x: Number((-w / 2 + inset).toFixed(1)), z: 0, diameter: dia },
        { x: Number((w / 2 - inset).toFixed(1)), z: 0, diameter: dia },
      ]);
    } else {
      setHoles([
        { x: Number((-w / 2 + inset).toFixed(1)), z: Number((-d / 2 + inset).toFixed(1)), diameter: dia },
        { x: Number((w / 2 - inset).toFixed(1)), z: Number((-d / 2 + inset).toFixed(1)), diameter: dia },
        { x: Number((-w / 2 + inset).toFixed(1)), z: Number((d / 2 - inset).toFixed(1)), diameter: dia },
        { x: Number((w / 2 - inset).toFixed(1)), z: Number((d / 2 - inset).toFixed(1)), diameter: dia },
      ]);
    }
  };

  const handleAddPort = () => {
    setPorts((prev) => [
      ...prev,
      {
        id: `port-${Date.now()}-${prev.length + 1}`,
        label: prev.length === 0 ? 'USB-C' : `Port ${prev.length + 1}`,
        side: 'left',
        shape: 'usb-c',
        offsetX: 0,
        offsetY: 3.1,
        width: 9.8,
        height: 4.8,
        cornerRadius: 1.6,
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(5, Math.min(240, Number(width) || 30));
    const d = Math.max(5, Math.min(240, Number(depth) || 20));
    const h = Math.max(1, Math.min(150, Number(height) || 8));
    const t = Math.max(0.4, Math.min(10, Number(pcbThickness) || 1.6));
    const trimmed = name.trim() || 'Custom Board';
    const shortLabel = (shortName.trim() || trimmed.slice(0, 14)).slice(0, 20);

    const def: ElectronicComponentDef = {
      id: editingComponent ? editingComponent.id : `custom-${Date.now()}`,
      name: trimmed,
      shortName: shortLabel,
      category,
      subtitle: `${w} × ${d} × ${h} mm${holes.length === 0 ? ' · No Holes' : ` · ${holes.length} holes`}`,
      width: w,
      depth: d,
      height: h,
      pcbThickness: t,
      pcbColor,
      visualStyle,
      mountingHoles: holes.map((hole) => ({
        x: Number(hole.x) || 0,
        z: Number(hole.z) || 0,
        diameter: Math.max(1.0, Number(hole.diameter) || 2.5),
      })),
      ports: ports.map((p, idx) => ({
        ...p,
        id: p.id || `port-${idx + 1}`,
        label: p.label.trim() || `Port ${idx + 1}`,
        offsetX: Number(p.offsetX) || 0,
        offsetY: Number(p.offsetY) || 3.0,
        width: Math.max(1.5, Number(p.width) || 6.0),
        height: Math.max(1.5, Number(p.height) || 4.5),
        cornerRadius: p.shape === 'usb-c' ? 1.8 : p.shape === 'micro-usb' ? 1.1 : p.shape === 'slot' ? 2.0 : 0.8,
      })),
      isCustom: editingComponent ? editingComponent.isCustom : true,
    };

    onSave(def, isEdit);
    onClose();
  };

  // Live 2D CAD Blueprint Preview Scaling
  const svgW = 240;
  const svgH = 124;
  const safeW = Math.max(6, Number(width) || 30);
  const safeD = Math.max(6, Number(depth) || 20);
  const scale = Math.min((svgW - 56) / safeW, (svgH - 40) / safeD);
  const drawW = safeW * scale;
  const drawD = safeD * scale;
  const cx = svgW / 2;
  const cy = svgH / 2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl bg-white border border-[#D4D8DF] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB]">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              {isEdit ? `Edit 3D Component: ${editingComponent?.shortName}` : 'Create Custom Component'}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Changes save directly to SQLite and immediately update 3D models, standoffs, and cutouts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6] cursor-pointer"
            aria-label="Close component editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[72vh] overflow-y-auto cad-scroll">
          {/* Top Row: Identity + Live Footprint Blueprint */}
          <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-5 items-start">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">Full Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
                    required
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">Short Label</label>
                  <input
                    type="text"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder={name.slice(0, 14)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ComponentCategory)}
                    className="w-full px-2 py-1.5 text-xs rounded-md border border-[#D4D8DF] bg-white"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">3D Model Style</label>
                  <select
                    value={visualStyle}
                    onChange={(e) => setVisualStyle(e.target.value as PcbVisualStyle)}
                    className="w-full px-2 py-1.5 text-xs rounded-md border border-[#D4D8DF] bg-white"
                  >
                    {VISUAL_STYLE_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#374151] mb-1">PCB Color</label>
                <div className="flex items-center gap-2">
                  {PCB_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setPcbColor(hex)}
                      className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                        pcbColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-[#D95B16] scale-115'
                          : 'border-black/10'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={pcbColor}
                    onChange={(e) => setPcbColor(e.target.value)}
                    title="Custom PCB hex color"
                    className="w-6 h-5 p-0 border border-[#D4D8DF] rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Live Top-Down Footprint Blueprint */}
            <div className="border border-[#E2E6EC] rounded-lg bg-[#F8F9FB] p-2.5 flex flex-col items-center">
              <div className="w-full flex items-center justify-between text-[10px] text-[#64748B] font-mono mb-1">
                <span>TOP FOOTPRINT</span>
                <span>
                  {safeW} × {safeD} × {height} mm
                </span>
              </div>
              <svg width={svgW} height={svgH} className="overflow-visible">
                {/* Board Body */}
                <rect
                  x={cx - drawW / 2}
                  y={cy - drawD / 2}
                  width={drawW}
                  height={drawD}
                  rx={2.5}
                  fill={pcbColor}
                  stroke="#111827"
                  strokeWidth={1}
                  opacity={0.92}
                />
                {/* Center Crosshair */}
                <line x1={cx - 6} y1={cy} x2={cx + 6} y2={cy} stroke="#ffffff" strokeOpacity={0.35} strokeWidth={0.8} />
                <line x1={cx} y1={cy - 6} x2={cx} y2={cy + 6} stroke="#ffffff" strokeOpacity={0.35} strokeWidth={0.8} />
                {/* Mounting Holes */}
                {holes.map((h, i) => (
                  <circle
                    key={i}
                    cx={cx + (Number(h.x) || 0) * scale}
                    cy={cy + (Number(h.z) || 0) * scale}
                    r={Math.max(2.2, ((Number(h.diameter) || 2.5) / 2) * scale)}
                    fill="#F8F9FB"
                    stroke="#FBBF24"
                    strokeWidth={1.3}
                  />
                ))}
                {/* Ports indicator */}
                {ports.map((p, i) => {
                  const pw = Math.max(5, Math.min(24, (Number(p.width) || 6) * scale));
                  if (p.side === 'left') {
                    return (
                      <rect
                        key={i}
                        x={cx - drawW / 2 - 4}
                        y={cy + (Number(p.offsetX) || 0) * scale - pw / 2}
                        width={5}
                        height={pw}
                        rx={1}
                        fill="#D95B16"
                      />
                    );
                  }
                  if (p.side === 'right') {
                    return (
                      <rect
                        key={i}
                        x={cx + drawW / 2 - 1}
                        y={cy - (Number(p.offsetX) || 0) * scale - pw / 2}
                        width={5}
                        height={pw}
                        rx={1}
                        fill="#D95B16"
                      />
                    );
                  }
                  if (p.side === 'front') {
                    return (
                      <rect
                        key={i}
                        x={cx + (Number(p.offsetX) || 0) * scale - pw / 2}
                        y={cy + drawD / 2 - 1}
                        width={pw}
                        height={5}
                        rx={1}
                        fill="#D95B16"
                      />
                    );
                  }
                  if (p.side === 'back') {
                    return (
                      <rect
                        key={i}
                        x={cx - (Number(p.offsetX) || 0) * scale - pw / 2}
                        y={cy - drawD / 2 - 4}
                        width={pw}
                        height={5}
                        rx={1}
                        fill="#D95B16"
                      />
                    );
                  }
                  return (
                    <rect
                      key={i}
                      x={cx + (Number(p.offsetX) || 0) * scale - pw / 2}
                      y={cy + (Number(p.offsetY) || 0) * scale - 4}
                      width={pw}
                      height={8}
                      rx={1}
                      fill="none"
                      stroke="#D95B16"
                      strokeWidth={1.5}
                      strokeDasharray="2 1"
                    />
                  );
                })}
              </svg>
              <div className="text-[10px] text-[#64748B]">
                {holes.length === 0 ? 'No holes (uses corner wall cradles)' : `${holes.length} mounting holes`} ·{' '}
                {ports.length} {ports.length === 1 ? 'port' : 'ports'}
              </div>
            </div>
          </div>

          {/* Dimensions */}
          <div className="grid grid-cols-4 gap-3 border-t border-[#E5E7EB] pt-4">
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Width X (mm)</label>
              <input
                type="number"
                step="0.1"
                min="5"
                max="240"
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono text-xs tabular-nums rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Depth Z (mm)</label>
              <input
                type="number"
                step="0.1"
                min="5"
                max="240"
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono text-xs tabular-nums rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Height Y (mm)</label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="150"
                value={height}
                onChange={(e) => setHeight(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono text-xs tabular-nums rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">PCB (mm)</label>
              <input
                type="number"
                step="0.1"
                min="0.4"
                max="10"
                value={pcbThickness}
                onChange={(e) => setPcbThickness(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono text-xs tabular-nums rounded-md border border-[#D4D8DF] focus:border-[#D95B16] focus:outline-none"
              />
            </div>
          </div>

          {/* Mounting Holes Editor */}
          <div className="border-t border-[#E5E7EB] pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111827]">
                Mounting Holes ({holes.length})
              </span>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-0.5 p-0.5 bg-[#F1F3F6] rounded-md">
                  <button
                    type="button"
                    onClick={() => applyHolePreset('none')}
                    className="px-2 py-0.5 text-[10px] font-medium rounded hover:bg-white text-[#475569] cursor-pointer"
                  >
                    None
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHolePreset('opposite2')}
                    className="px-2 py-0.5 text-[10px] font-medium rounded hover:bg-white text-[#475569] cursor-pointer"
                  >
                    2 Holes
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHolePreset('corners4')}
                    className="px-2 py-0.5 text-[10px] font-medium rounded hover:bg-white text-[#475569] cursor-pointer"
                  >
                    4 Corners
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setHoles((prev) => [...prev, { x: 0, z: 0, diameter: holeDiameter }])}
                  className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-[#D95B16] border border-[#D95B16]/40 rounded hover:bg-[#D95B16]/8 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Hole
                </button>
              </div>
            </div>

            {holes.length > 0 && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-[10px] text-[#64748B] px-1">
                  <span>Offset X (mm)</span>
                  <span>Offset Z (mm)</span>
                  <span>Diameter Ø (mm)</span>
                  <span className="w-6" />
                </div>
                {holes.map((hole, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center">
                    <input
                      type="number"
                      step="0.1"
                      value={hole.x}
                      onChange={(e) =>
                        setHoles((prev) =>
                          prev.map((h, idx) => (idx === i ? { ...h, x: Number(e.target.value) } : h))
                        )
                      }
                      className="px-2 py-1 font-mono text-[11px] tabular-nums rounded border border-[#D4D8DF]"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={hole.z}
                      onChange={(e) =>
                        setHoles((prev) =>
                          prev.map((h, idx) => (idx === i ? { ...h, z: Number(e.target.value) } : h))
                        )
                      }
                      className="px-2 py-1 font-mono text-[11px] tabular-nums rounded border border-[#D4D8DF]"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      max="10"
                      value={hole.diameter}
                      onChange={(e) =>
                        setHoles((prev) =>
                          prev.map((h, idx) =>
                            idx === i ? { ...h, diameter: Number(e.target.value) } : h
                          )
                        )
                      }
                      className="px-2 py-1 font-mono text-[11px] tabular-nums rounded border border-[#D4D8DF]"
                    />
                    <button
                      type="button"
                      onClick={() => setHoles((prev) => prev.filter((_, idx) => idx !== i))}
                      className="p-1 text-[#94A3B8] hover:text-red-600 cursor-pointer"
                      aria-label="Remove hole"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-3 text-[10px] text-[#64748B]">
              <label className="flex items-center gap-1.5">
                Preset Ø
                <input
                  type="number"
                  step="0.2"
                  min="1.2"
                  max="6"
                  value={holeDiameter}
                  onChange={(e) => setHoleDiameter(Number(e.target.value))}
                  className="w-12 px-1.5 py-0.5 font-mono rounded border border-[#D4D8DF]"
                />
              </label>
              <label className="flex items-center gap-1.5">
                Edge Inset
                <input
                  type="number"
                  step="0.5"
                  min="1.5"
                  max="15"
                  value={holeInset}
                  onChange={(e) => setHoleInset(Number(e.target.value))}
                  className="w-12 px-1.5 py-0.5 font-mono rounded border border-[#D4D8DF]"
                />
              </label>
            </div>
          </div>

          {/* Ports / Auto-Cutouts Editor */}
          <div className="border-t border-[#E5E7EB] pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111827]">
                Auto Port Cutouts ({ports.length})
              </span>
              <button
                type="button"
                onClick={handleAddPort}
                className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-[#D95B16] border border-[#D95B16]/40 rounded hover:bg-[#D95B16]/8 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add Port
              </button>
            </div>

            {ports.length === 0 ? (
              <div className="text-[11px] text-[#64748B] border border-dashed border-[#D4D8DF] rounded-md px-3 py-2.5 text-center">
                No auto port cutouts attached to this component.
              </div>
            ) : (
              <div className="space-y-2">
                {ports.map((port, i) => (
                  <div
                    key={port.id || i}
                    className="grid grid-cols-2 sm:grid-cols-7 gap-2 p-2.5 rounded-lg border border-[#E2E6EC] bg-[#FAFBFD] items-end"
                  >
                    <div className="col-span-2 sm:col-span-2">
                      <label className="block text-[9px] text-[#64748B] mb-0.5">Label</label>
                      <input
                        type="text"
                        value={port.label}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((p, idx) => (idx === i ? { ...p, label: e.target.value } : p))
                          )
                        }
                        className="w-full px-2 py-1 text-[11px] rounded border border-[#D4D8DF] bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-[#64748B] mb-0.5">Side</label>
                      <select
                        value={port.side}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((p, idx) =>
                              idx === i ? { ...p, side: e.target.value as WallSide } : p
                            )
                          )
                        }
                        className="w-full px-1 py-1 text-[11px] rounded border border-[#D4D8DF] bg-white"
                      >
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                        <option value="front">Front</option>
                        <option value="back">Back</option>
                        <option value="top">Top</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[9px] text-[#64748B] mb-0.5">Shape</label>
                      <select
                        value={port.shape}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((p, idx) =>
                              idx === i ? { ...p, shape: e.target.value as CutoutShape } : p
                            )
                          )
                        }
                        className="w-full px-1 py-1 text-[11px] rounded border border-[#D4D8DF] bg-white"
                      >
                        <option value="usb-c">USB-C</option>
                        <option value="micro-usb">Micro</option>
                        <option value="barrel">Barrel</option>
                        <option value="rect">Rect</option>
                        <option value="round">Round</option>
                        <option value="slot">Slot</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[9px] text-[#64748B] mb-0.5">W×H (mm)</label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step="0.2"
                          value={port.width}
                          onChange={(e) =>
                            setPorts((prev) =>
                              prev.map((p, idx) =>
                                idx === i ? { ...p, width: Number(e.target.value) } : p
                              )
                            )
                          }
                          className="w-1/2 px-1 py-1 font-mono text-[10px] rounded border border-[#D4D8DF] bg-white"
                        />
                        <input
                          type="number"
                          step="0.2"
                          value={port.height}
                          onChange={(e) =>
                            setPorts((prev) =>
                              prev.map((p, idx) =>
                                idx === i ? { ...p, height: Number(e.target.value) } : p
                              )
                            )
                          }
                          className="w-1/2 px-1 py-1 font-mono text-[10px] rounded border border-[#D4D8DF] bg-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[9px] text-[#64748B] mb-0.5">Off X / Y</label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step="0.5"
                          value={port.offsetX}
                          onChange={(e) =>
                            setPorts((prev) =>
                              prev.map((p, idx) =>
                                idx === i ? { ...p, offsetX: Number(e.target.value) } : p
                              )
                            )
                          }
                          className="w-1/2 px-1 py-1 font-mono text-[10px] rounded border border-[#D4D8DF] bg-white"
                        />
                        <input
                          type="number"
                          step="0.5"
                          value={port.offsetY}
                          onChange={(e) =>
                            setPorts((prev) =>
                              prev.map((p, idx) =>
                                idx === i ? { ...p, offsetY: Number(e.target.value) } : p
                              )
                            )
                          }
                          className="w-1/2 px-1 py-1 font-mono text-[10px] rounded border border-[#D4D8DF] bg-white"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setPorts((prev) => prev.filter((_, idx) => idx !== i))}
                        className="p-1.5 text-[#94A3B8] hover:text-red-600 cursor-pointer"
                        aria-label="Remove port"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-6 py-3.5 bg-[#F7F8FA] border-t border-[#E5E7EB]">
          <div>
            {isEdit && editingComponent && !editingComponent.isCustom && onResetBuiltin && (
              <button
                type="button"
                onClick={() => {
                  onResetBuiltin(editingComponent.id);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#526071] hover:text-[#111827] hover:bg-[#E5E7EB]/60 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#475569] hover:text-[#111827] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#D95B16] hover:bg-[#C24E10] rounded-lg cursor-pointer"
            >
              {isEdit ? 'Save Component Changes' : 'Save & Place Component'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
