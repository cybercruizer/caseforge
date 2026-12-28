import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Cpu,
  Download,
  Eye,
  Grid3X3,
  History,
  Layers,
  Redo2,
  Undo2,
} from 'lucide-react';
import {
  BUILTIN_COMPONENTS,
  MATERIAL_FINISHES,
  PRESET_TEMPLATES,
} from './catalog/components';
import { buildEnclosureGeometries } from './geometry/caseGeometry';
import {
  autoArrangePlacements,
  autoStackPlacements,
  centerPlacements,
  computeDimensions,
  find3DCollisions,
  generateAutoCutouts,
  recalculateStackElevations,
} from './utils/layout';
import { computePrintStats } from './utils/export3d';
import {
  createComponentApi,
  deleteComponentApi,
  deleteProjectApi,
  fetchBootstrap,
  resetComponentApi,
  saveProjectApi,
  saveWorkspaceApi,
  updateComponentApi,
  type WorkspaceSnapshot,
} from './utils/api';
import {
  CameraPreset,
  CaseProject,
  ClosureConfig,
  CutoutSpec,
  DockTab,
  ElectronicComponentDef,
  EnclosureConfig,
  PlacedComponent,
  PresetTemplate,
  ViewMode,
} from './types';
import { Viewport3D } from './components/Viewport3D';
import { BottomDock } from './components/BottomDock';
import { ExportModal } from './components/ExportModal';
import { CustomComponentModal } from './components/CustomComponentModal';
import { HistoryEntry, HistoryPopover } from './components/HistoryPopover';

const INITIAL_PRESET = PRESET_TEMPLATES[0].project;
const MAX_HISTORY_STEPS = 40;

function cloneSnapshot(snap: WorkspaceSnapshot): WorkspaceSnapshot {
  return JSON.parse(JSON.stringify(snap)) as WorkspaceSnapshot;
}

function makeHistoryEntry(label: string, snapshot: WorkspaceSnapshot): HistoryEntry {
  return {
    id: `step-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    label,
    timestamp: Date.now(),
    snapshot: cloneSnapshot(snapshot),
  };
}

export default function App() {
  const [projectName, setProjectName] = useState(INITIAL_PRESET.name);
  const [catalog, setCatalog] = useState<ElectronicComponentDef[]>(BUILTIN_COMPONENTS);
  const [presets, setPresets] = useState<PresetTemplate[]>(PRESET_TEMPLATES);
  const [placements, setPlacements] = useState<PlacedComponent[]>(INITIAL_PRESET.placements);
  const [enclosure, setEnclosure] = useState<EnclosureConfig>(INITIAL_PRESET.enclosure);
  const [closure, setClosure] = useState<ClosureConfig>(INITIAL_PRESET.closure);
  const [customCutouts, setCustomCutouts] = useState<CutoutSpec[]>(INITIAL_PRESET.customCutouts);
  const [disabledAutoCutoutIds, setDisabledAutoCutoutIds] = useState<string[]>(
    INITIAL_PRESET.disabledAutoCutoutIds
  );
  const [savedProjects, setSavedProjects] = useState<CaseProject[]>([]);
  const hydratedRef = useRef(false);

  // Undo/Redo & Step Log history state
  const [history, setHistory] = useState<HistoryEntry[]>(() => [
    makeHistoryEntry('Initial design', {
      name: INITIAL_PRESET.name,
      placements: INITIAL_PRESET.placements,
      enclosure: INITIAL_PRESET.enclosure,
      closure: INITIAL_PRESET.closure,
      customCutouts: INITIAL_PRESET.customCutouts,
      disabledAutoCutoutIds: INITIAL_PRESET.disabledAutoCutoutIds,
    }),
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const historyIndexRef = useRef(0);
  historyIndexRef.current = historyIndex;
  const [historyOpen, setHistoryOpen] = useState(false);

  // Selection & viewport HUD state
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(
    INITIAL_PRESET.placements[0]?.instanceId ?? null
  );
  const [activeTab, setActiveTab] = useState<DockTab>('components');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('exploded');
  const [explodeAmount, setExplodeAmount] = useState(0.55);
  const [xray, setXray] = useState(false);
  const [showBoards, setShowBoards] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [cameraRequest, setCameraRequest] = useState<{ preset: CameraPreset; seq: number } | null>(
    null
  );

  // Modals & notifications
  const [exportOpen, setExportOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingComponent, setEditingComponent] = useState<ElectronicComponentDef | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  // Current workspace snapshot helper
  const makeCurrentSnapshot = (overrides?: Partial<WorkspaceSnapshot>): WorkspaceSnapshot => ({
    name: overrides?.name ?? projectName,
    placements: overrides?.placements ?? placements,
    enclosure: overrides?.enclosure ?? enclosure,
    closure: overrides?.closure ?? closure,
    customCutouts: overrides?.customCutouts ?? customCutouts,
    disabledAutoCutoutIds: overrides?.disabledAutoCutoutIds ?? disabledAutoCutoutIds,
  });

  const applySnapshot = (snap: WorkspaceSnapshot) => {
    const cloned = cloneSnapshot(snap);
    setProjectName(cloned.name);
    setPlacements(cloned.placements);
    setEnclosure(cloned.enclosure);
    setClosure(cloned.closure);
    setCustomCutouts(cloned.customCutouts ?? []);
    setDisabledAutoCutoutIds(cloned.disabledAutoCutoutIds ?? []);
    setSelectedInstanceId((prev) =>
      cloned.placements.some((p) => p.instanceId === prev)
        ? prev
        : cloned.placements[0]?.instanceId ?? null
    );
  };

  const recordStep = (label: string, snapshot: WorkspaceSnapshot) => {
    const now = Date.now();
    const cloned = cloneSnapshot(snapshot);
    setHistory((prev) => {
      const idx = Math.min(historyIndexRef.current, prev.length - 1);
      const current = prev[idx];
      // Coalesce rapid repeated slider/drag tweaks into one clean step
      if (current && current.label === label && now - current.timestamp < 700) {
        const next = prev.slice(0, idx + 1);
        next[idx] = { ...current, timestamp: now, snapshot: cloned };
        historyIndexRef.current = idx;
        setHistoryIndex(idx);
        return next;
      }
      const next = [
        ...prev.slice(0, idx + 1),
        {
          id: `step-${now}-${Math.floor(Math.random() * 10000)}`,
          label,
          timestamp: now,
          snapshot: cloned,
        },
      ];
      const trimmed = next.length > MAX_HISTORY_STEPS ? next.slice(next.length - MAX_HISTORY_STEPS) : next;
      const newIdx = trimmed.length - 1;
      historyIndexRef.current = newIdx;
      setHistoryIndex(newIdx);
      return trimmed;
    });
  };

  const handleJumpToStep = (targetIdx: number) => {
    if (targetIdx < 0 || targetIdx >= history.length) return;
    const entry = history[targetIdx];
    historyIndexRef.current = targetIdx;
    setHistoryIndex(targetIdx);
    applySnapshot(entry.snapshot);
    notify(`Step ${targetIdx + 1}: ${entry.label}`);
  };

  const handleUndo = () => {
    if (historyIndexRef.current <= 0) return;
    handleJumpToStep(historyIndexRef.current - 1);
  };

  const handleRedo = () => {
    if (historyIndexRef.current >= history.length - 1) return;
    handleJumpToStep(historyIndexRef.current + 1);
  };

  const handleClearHistory = () => {
    const base = makeHistoryEntry('History reset', makeCurrentSnapshot());
    setHistory([base]);
    historyIndexRef.current = 0;
    setHistoryIndex(0);
    notify('Cleared step log');
  };

  // Hydrate components, presets, saved designs, and active workspace from SQLite on mount
  useEffect(() => {
    let active = true;
    fetchBootstrap()
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.components) && data.components.length > 0) {
          setCatalog(data.components);
        }
        if (Array.isArray(data.presets) && data.presets.length > 0) {
          setPresets(data.presets);
        }
        if (Array.isArray(data.projects)) {
          setSavedProjects(data.projects);
        }
        if (data.workspace && Array.isArray(data.workspace.placements)) {
          const restored: WorkspaceSnapshot = {
            name: data.workspace.name || INITIAL_PRESET.name,
            placements: data.workspace.placements,
            enclosure: { ...INITIAL_PRESET.enclosure, ...data.workspace.enclosure },
            closure: { ...INITIAL_PRESET.closure, ...data.workspace.closure },
            customCutouts: data.workspace.customCutouts ?? [],
            disabledAutoCutoutIds: data.workspace.disabledAutoCutoutIds ?? [],
          };
          applySnapshot(restored);
          const initial = [makeHistoryEntry('Restored workspace', restored)];
          setHistory(initial);
          historyIndexRef.current = 0;
          setHistoryIndex(0);
        }
      })
      .catch(() => {
        // Leave initial built-in defaults if server is starting
      })
      .finally(() => {
        if (active) hydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, []);

  // Debounced autosave of active workspace into SQLite
  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = window.setTimeout(() => {
      saveWorkspaceApi({
        name: projectName,
        placements,
        enclosure,
        closure,
        customCutouts,
        disabledAutoCutoutIds,
      }).catch(() => {
        // Silent retry on next state change
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [projectName, placements, enclosure, closure, customCutouts, disabledAutoCutoutIds]);

  // Keyboard shortcuts: H toggles panel, Ctrl/Cmd+Z Undo, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [history]);

  const catalogMap = useMemo(() => {
    const map = new Map<string, ElectronicComponentDef>();
    for (const c of catalog) map.set(c.id, c);
    return map;
  }, [catalog]);

  const material = useMemo(
    () => MATERIAL_FINISHES.find((m) => m.id === enclosure.materialId) ?? MATERIAL_FINISHES[0],
    [enclosure.materialId]
  );

  // Derived parametric enclosure dimensions & live 3D collisions
  const dims = useMemo(
    () => computeDimensions(placements, catalogMap, enclosure, closure),
    [placements, catalogMap, enclosure, closure]
  );

  const collisions = useMemo(
    () => find3DCollisions(placements, catalogMap, 0.2),
    [placements, catalogMap]
  );

  // Auto + Custom cutouts (offset into enclosure-local wall space)
  const autoCutouts = useMemo(
    () =>
      generateAutoCutouts(placements, catalogMap, enclosure, disabledAutoCutoutIds, {
        x: dims.centerX,
        z: dims.centerZ,
      }),
    [placements, catalogMap, enclosure, disabledAutoCutoutIds, dims.centerX, dims.centerZ]
  );

  const allCutouts = useMemo(
    () => [...autoCutouts, ...customCutouts],
    [autoCutouts, customCutouts]
  );

  // Build watertight procedural 3D meshes
  const built = useMemo(
    () =>
      buildEnclosureGeometries(
        dims,
        enclosure,
        closure,
        placements,
        catalogMap,
        allCutouts
      ),
    [dims, enclosure, closure, placements, catalogMap, allCutouts]
  );

  // Dispose replaced geometries cleanly
  useEffect(() => {
    return () => {
      built.baseGeometry.dispose();
      built.lidGeometry.dispose();
      built.hingePinGeometry?.dispose();
    };
  }, [built]);

  const printStats = useMemo(
    () => computePrintStats(built, dims, material),
    [built, dims, material]
  );

  const currentProject: CaseProject = useMemo(
    () => ({
      id: `proj-${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: projectName,
      updatedAt: new Date().toISOString(),
      placements,
      enclosure,
      closure,
      customCutouts,
      disabledAutoCutoutIds,
    }),
    [projectName, placements, enclosure, closure, customCutouts, disabledAutoCutoutIds]
  );

  // Handlers
  const handleAddComponent = (def: ElectronicComponentDef) => {
    const id = `inst-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nextItem: PlacedComponent = {
      instanceId: id,
      componentId: def.id,
      label: def.shortName,
      x: 0,
      z: 0,
      elevation: enclosure.defaultStandoffHeight,
      rotation: 0,
      autoCutouts: true,
    };
    const arranged = autoArrangePlacements([...placements, nextItem], catalogMap, 6.0);
    setPlacements(arranged);
    setSelectedInstanceId(id);
    recordStep(`Added ${def.shortName}`, makeCurrentSnapshot({ placements: arranged }));
    notify(`Added ${def.name}`);
  };

  const handleDropLibraryComponent = (componentId: string, x: number, z: number) => {
    const def = catalogMap.get(componentId);
    if (!def) return;
    const id = `inst-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nextItem: PlacedComponent = {
      instanceId: id,
      componentId: def.id,
      label: def.shortName,
      x,
      z,
      elevation: enclosure.defaultStandoffHeight,
      rotation: 0,
      autoCutouts: true,
    };
    const nextPlacements = [...placements, nextItem];
    setPlacements(nextPlacements);
    setSelectedInstanceId(id);
    recordStep(
      `Placed ${def.shortName} at (${x.toFixed(1)}, ${z.toFixed(1)})`,
      makeCurrentSnapshot({ placements: nextPlacements })
    );
    notify(`Placed ${def.shortName} at (${x.toFixed(1)}, ${z.toFixed(1)}) mm`);
  };

  const handleSaveComponent = async (def: ElectronicComponentDef, isEdit: boolean) => {
    try {
      const saved = isEdit ? await updateComponentApi(def) : await createComponentApi(def);
      setCatalog((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
      });
      if (isEdit) {
        const nextPlacements = placements.map((p) =>
          p.componentId === saved.id ? { ...p, label: saved.shortName } : p
        );
        setPlacements(nextPlacements);
        recordStep(`Edited 3D component ${saved.shortName}`, makeCurrentSnapshot({ placements: nextPlacements }));
        notify(`Updated "${saved.name}"`);
      } else {
        const nextMap = new Map(catalogMap);
        nextMap.set(saved.id, saved);
        const id = `inst-${Date.now()}`;
        const nextItem: PlacedComponent = {
          instanceId: id,
          componentId: saved.id,
          label: saved.shortName,
          x: 0,
          z: 0,
          elevation: enclosure.defaultStandoffHeight,
          rotation: 0,
          autoCutouts: true,
        };
        const nextPlacements = autoArrangePlacements([...placements, nextItem], nextMap, 6.0);
        setPlacements(nextPlacements);
        setSelectedInstanceId(id);
        recordStep(`Created & placed ${saved.shortName}`, makeCurrentSnapshot({ placements: nextPlacements }));
        notify(`Saved custom component "${saved.name}"`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save component');
    }
  };

  const handleResetBuiltinComponent = async (id: string) => {
    try {
      const restored = await resetComponentApi(id);
      setCatalog((prev) => prev.map((c) => (c.id === id ? restored : c)));
      const nextPlacements = placements.map((p) =>
        p.componentId === id ? { ...p, label: restored.shortName } : p
      );
      setPlacements(nextPlacements);
      recordStep(`Reset ${restored.shortName}`, makeCurrentSnapshot({ placements: nextPlacements }));
      notify(`Reset "${restored.name}" to factory defaults`);
    } catch {
      notify('Could not reset component');
    }
  };

  const handleDeleteCustomComponent = async (id: string) => {
    try {
      await deleteComponentApi(id);
      setCatalog((prev) => prev.filter((c) => c.id !== id));
      const nextPlacements = placements.filter((p) => p.componentId !== id);
      setPlacements(nextPlacements);
      recordStep('Deleted custom component', makeCurrentSnapshot({ placements: nextPlacements }));
      notify('Deleted custom component');
    } catch {
      notify('Failed to delete custom component');
    }
  };

  const handleUpdatePlacement = (instanceId: string, patch: Partial<PlacedComponent>) => {
    const target = placements.find((p) => p.instanceId === instanceId);
    const nextPlacements = placements.map((p) =>
      p.instanceId === instanceId ? { ...p, ...patch } : p
    );
    setPlacements(nextPlacements);
    if (target) {
      const label =
        patch.rotation !== undefined
          ? `Rotated ${target.label} to ${patch.rotation}°`
          : patch.elevation !== undefined
            ? `Adjusted ${target.label} height`
            : `Adjusted ${target.label} position`;
      recordStep(label, makeCurrentSnapshot({ placements: nextPlacements }));
    }
  };

  const handleMovePlacement = (instanceId: string, x: number, z: number) => {
    const target = placements.find((p) => p.instanceId === instanceId);
    const nextPlacements = placements.map((p) =>
      p.instanceId === instanceId ? { ...p, x, z } : p
    );
    setPlacements(nextPlacements);
    if (target) {
      recordStep(
        `Moved ${target.label} to (${x.toFixed(1)}, ${z.toFixed(1)})`,
        makeCurrentSnapshot({ placements: nextPlacements })
      );
    }
  };

  const handleRemovePlacement = (instanceId: string) => {
    const target = placements.find((p) => p.instanceId === instanceId);
    const next = placements.filter((p) => p.instanceId !== instanceId);
    setPlacements(next);
    if (selectedInstanceId === instanceId) {
      setSelectedInstanceId(next[0]?.instanceId ?? null);
    }
    recordStep(
      target ? `Removed ${target.label}` : 'Removed component',
      makeCurrentSnapshot({ placements: next })
    );
  };

  const handleDuplicatePlacement = (instanceId: string) => {
    const src = placements.find((p) => p.instanceId === instanceId);
    if (!src) return;
    const id = `inst-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const copy: PlacedComponent = { ...src, instanceId: id, x: src.x + 12, z: src.z + 8 };
    const nextPlacements = autoArrangePlacements([...placements, copy], catalogMap, 6.0);
    setPlacements(nextPlacements);
    setSelectedInstanceId(id);
    recordStep(`Duplicated ${src.label}`, makeCurrentSnapshot({ placements: nextPlacements }));
  };

  const handleAutoArrange = () => {
    const flat = placements.map((p) => ({
      ...p,
      stackLevel: 0,
      elevation: enclosure.defaultStandoffHeight,
    }));
    const arranged = autoArrangePlacements(flat, catalogMap, 6.0);
    setPlacements(arranged);
    recordStep('Auto-arranged flat layout', makeCurrentSnapshot({ placements: arranged }));
    notify('Auto-arranged components flat on floor');
  };

  const handleCenterBoards = () => {
    const centered = centerPlacements(placements, catalogMap);
    setPlacements(centered);
    recordStep('Centered boards in enclosure', makeCurrentSnapshot({ placements: centered }));
    notify('Centered boards symmetrically to tighten enclosure');
  };

  const handleAutoStack = () => {
    const stacked = autoStackPlacements(
      placements,
      catalogMap,
      enclosure.defaultStandoffHeight,
      3.5
    );
    setPlacements(stacked);
    setViewMode('exploded');
    recordStep('Auto-stacked vertical decks', makeCurrentSnapshot({ placements: stacked }));
    notify('Stacked components into compact vertical decks');
  };

  const handleSetPlacementLayer = (instanceId: string, layer: number) => {
    const target = placements.find((p) => p.instanceId === instanceId);
    const updated = placements.map((p) =>
      p.instanceId === instanceId ? { ...p, stackLevel: layer } : p
    );
    const recalculated = recalculateStackElevations(
      updated,
      catalogMap,
      enclosure.defaultStandoffHeight,
      3.5
    );
    setPlacements(recalculated);
    recordStep(
      `Moved ${target?.label ?? 'board'} to Layer ${layer + 1}`,
      makeCurrentSnapshot({ placements: recalculated })
    );
    notify(`Moved board to Layer ${layer + 1}`);
  };

  const handleToggleAutoCutout = (id: string) => {
    const nextDisabled = disabledAutoCutoutIds.includes(id)
      ? disabledAutoCutoutIds.filter((x) => x !== id)
      : [...disabledAutoCutoutIds, id];
    const cutout = autoCutouts.find((c) => c.id === id);
    setDisabledAutoCutoutIds(nextDisabled);
    recordStep(
      `${disabledAutoCutoutIds.includes(id) ? 'Enabled' : 'Disabled'} ${cutout?.label ?? 'auto cutout'}`,
      makeCurrentSnapshot({ disabledAutoCutoutIds: nextDisabled })
    );
  };

  const handleUpdateEnclosure = (patch: Partial<EnclosureConfig>) => {
    const nextEnclosure = { ...enclosure, ...patch };
    setEnclosure(nextEnclosure);
    const keys = Object.keys(patch) as (keyof EnclosureConfig)[];
    const labelMap: Partial<Record<keyof EnclosureConfig, string>> = {
      autoSize: `Sizing → ${patch.autoSize ? 'Auto-Fit' : 'Manual'}`,
      manualInnerWidth: 'Manual inner width',
      manualInnerDepth: 'Manual inner depth',
      manualInnerHeight: 'Manual inner height',
      wallThickness: 'Wall thickness',
      floorThickness: 'Floor thickness',
      lidThickness: 'Lid thickness',
      cornerRadius: 'Corner radius',
      innerMargin: 'Side margin',
      topClearance: 'Top clearance',
      baseSplitHeightRatio: 'Base height split',
      standoffsEnabled: patch.standoffsEnabled ? 'Enabled standoffs' : 'Disabled standoffs',
      cradleSupportsEnabled: patch.cradleSupportsEnabled ? 'Enabled wall cradles' : 'Disabled wall cradles',
      mountingEars: patch.mountingEars ? 'Enabled mounting ears' : 'Disabled mounting ears',
      ventLocation: `Vents → ${patch.ventLocation}`,
      ventStyle: `Vent style → ${patch.ventStyle}`,
      ventAngle: 'Vent tilt angle',
      ventSlotCount: 'Vent slot count',
      ventSlotWidth: 'Vent slot width',
      materialId: `Material → ${MATERIAL_FINISHES.find((m) => m.id === patch.materialId)?.name ?? patch.materialId}`,
      cutoutClearance: 'Port clearance',
    };
    const label = (keys.length === 1 && labelMap[keys[0]]) || 'Updated enclosure';
    recordStep(label, makeCurrentSnapshot({ enclosure: nextEnclosure }));
  };

  const handleUpdateClosure = (patch: Partial<ClosureConfig>) => {
    const nextClosure = { ...closure, ...patch };
    setClosure(nextClosure);
    if (patch.type === 'hinge') setViewMode('open');
    const keys = Object.keys(patch) as (keyof ClosureConfig)[];
    const labelMap: Partial<Record<keyof ClosureConfig, string>> = {
      type: `Closure → ${patch.type}`,
      tolerance: 'Fit tolerance',
      lipHeight: 'Lip depth',
      snapTabCount: `Snap tabs → ${patch.snapTabCount}`,
      screwSize: `Screw size → ${patch.screwSize}`,
      countersink: patch.countersink ? 'Enabled screw collar' : 'Disabled screw collar',
      hingeKnuckles: `Hinge knuckles → ${patch.hingeKnuckles}`,
      hingePinDiameter: 'Hinge pin diameter',
      hingeOpenAngle: 'Hinge open angle',
    };
    const label = (keys.length === 1 && labelMap[keys[0]]) || 'Updated closure';
    recordStep(label, makeCurrentSnapshot({ closure: nextClosure }));
  };

  const handleSaveProject = async () => {
    const existing = savedProjects.find((p) => p.name === currentProject.name);
    const entry: CaseProject = {
      ...currentProject,
      id: existing ? existing.id : `saved-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    try {
      const saved = await saveProjectApi(entry);
      setSavedProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)].slice(0, 50));
      notify(`Saved "${saved.name}"`);
    } catch {
      notify('Failed to save design');
    }
  };

  const handleLoadProject = (proj: CaseProject, stepLabel?: string) => {
    const snap: WorkspaceSnapshot = {
      name: proj.name,
      placements: proj.placements,
      enclosure: { ...INITIAL_PRESET.enclosure, ...proj.enclosure },
      closure: { ...INITIAL_PRESET.closure, ...proj.closure },
      customCutouts: proj.customCutouts ?? [],
      disabledAutoCutoutIds: proj.disabledAutoCutoutIds ?? [],
    };
    applySnapshot(snap);
    setViewMode('assembled');
    recordStep(stepLabel ?? `Loaded "${proj.name}"`, snap);
    notify(`Loaded "${proj.name}"`);
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await deleteProjectApi(id);
      setSavedProjects((prev) => prev.filter((p) => p.id !== id));
      notify('Removed saved design');
    } catch {
      notify('Failed to delete saved design');
    }
  };

  const handleLoadPreset = (preset: PresetTemplate) => {
    handleLoadProject(
      {
        ...preset.project,
        id: preset.id,
        updatedAt: new Date().toISOString(),
      },
      `Loaded preset "${preset.name}"`
    );
    const hasStack = preset.project.placements.some((p) => (p.stackLevel ?? 0) > 0);
    if (preset.project.closure.type === 'hinge') {
      setViewMode('open');
    } else if (hasStack) {
      setViewMode('exploded');
    }
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as CaseProject;
      if (!Array.isArray(parsed.placements) || !parsed.enclosure || !parsed.closure) {
        notify('Invalid CaseForge project file');
        return;
      }
      handleLoadProject(parsed);
    } catch {
      notify('Could not read project JSON');
    }
  };

  const triggerCamera = (preset: CameraPreset) => {
    setCameraRequest((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }));
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden flex flex-col bg-[#EAECEF] text-[#111827]">
      {/* Top Bar Contract: 3 crisp zones, single row, 52px tall */}
      <header className="relative z-30 h-[52px] shrink-0 bg-white border-b border-[#D4D8DF] px-5 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark only */}
        <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
          CaseForge
        </span>

        {/* Zone 2: Clean single-line workspace navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#526071]">
          {([
            ['components', 'Components'],
            ['enclosure', 'Enclosure'],
            ['closure', 'Closure'],
            ['cutouts', 'Cutouts'],
            ['saved', 'Library'],
          ] as [DockTab, string][]).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setDockCollapsed(false);
                setActiveTab(id);
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === id && !dockCollapsed
                  ? 'text-[#111827] border-[#D95B16]'
                  : 'border-transparent hover:text-[#111827]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Undo/Redo, Step Log & Primary Export */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5 p-0.5 bg-[#F3F4F6] border border-[#E2E6EC] rounded-lg">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              className="p-1.5 rounded-md text-[#374151] hover:bg-white hover:text-[#111827] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
              title={
                historyIndex > 0
                  ? `Undo: ${history[historyIndex].label} (Ctrl+Z)`
                  : 'Nothing to undo'
              }
              aria-label="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              className="p-1.5 rounded-md text-[#374151] hover:bg-white hover:text-[#111827] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
              title={
                historyIndex < history.length - 1
                  ? `Redo: ${history[historyIndex + 1].label} (Ctrl+Y)`
                  : 'Nothing to redo'
              }
              aria-label="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <span className="h-3.5 w-px bg-[#D4D8DF] mx-0.5" />
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                historyOpen
                  ? 'bg-white text-[#D95B16] shadow-xs'
                  : 'text-[#526071] hover:bg-white hover:text-[#111827]'
              }`}
              title="Toggle Step Log"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden sm:inline font-mono tabular-nums text-[10px]">
                {historyIndex + 1}/{history.length}
              </span>
            </button>
          </div>
          <button
            onClick={() => setExportOpen(true)}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#D95B16] hover:bg-[#C24E10] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export STL
          </button>
        </div>
      </header>

      {/* Main Full-Viewport 3D Stage */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <Viewport3D
          built={built}
          dims={dims}
          placements={placements}
          catalogMap={catalogMap}
          selectedInstanceId={selectedInstanceId}
          onSelectInstance={(id) => {
            setSelectedInstanceId(id);
            if (id && !dockCollapsed) setActiveTab('components');
          }}
          onMovePlacement={handleMovePlacement}
          onDropLibraryComponent={handleDropLibraryComponent}
          defaultStandoffHeight={enclosure.defaultStandoffHeight}
          material={material}
          closure={closure}
          floorThickness={enclosure.floorThickness}
          viewMode={viewMode}
          explodeAmount={explodeAmount}
          xray={xray}
          showBoards={showBoards}
          showGrid={showGrid}
          cameraRequest={cameraRequest}
        />

        {/* Minimal Top-Left Project Readout (unboxed typography, zero pills) */}
        <div className="absolute top-4 left-5 z-10 pointer-events-auto max-w-[260px]">
          <input
            type="text"
            value={projectName}
            onChange={(e) => {
              const name = e.target.value;
              setProjectName(name);
              recordStep('Renamed project', makeCurrentSnapshot({ name }));
            }}
            aria-label="Project name"
            className="bg-transparent text-base font-semibold text-[#111827] tracking-tight border-b border-transparent hover:border-[#B9C1CD] focus:border-[#D95B16] focus:outline-none w-full truncate"
          />
          <div className="flex items-center gap-2 text-xs text-[#526071] font-mono tabular-nums mt-0.5 whitespace-nowrap">
            <span>
              {dims.outerWidth.toFixed(1)} × {dims.outerDepth.toFixed(1)} × {dims.outerHeight.toFixed(1)} mm
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize font-sans">{closure.type}</span>
          </div>
          <div className="text-[11px] text-[#64748B] mt-1 hidden xl:block whitespace-nowrap">
            Drag board to move · Orbit background · H panel
          </div>
        </div>

        {/* Centered Top Viewport Control Bar (solid crisp surface, no backdrop-filter) */}
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex flex-col 2xl:flex-row items-center justify-center gap-1.5 2xl:gap-2">
          {/* Assembly View Mode Switch */}
          <div className="flex items-center gap-0.5 p-1 bg-white border border-[#D4D8DF] rounded-lg shadow-xs">
            {([
              { id: 'assembled', label: 'Assembled' },
              { id: 'open', label: closure.type === 'hinge' ? 'Hinged Open' : 'Open' },
              { id: 'exploded', label: 'Exploded' },
              { id: 'printbed', label: 'Print Bed' },
            ] as { id: ViewMode; label: string }[]).map((m) => (
              <button
                key={m.id}
                onClick={() => setViewMode(m.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  viewMode === m.id
                    ? 'bg-[#111827] text-white'
                    : 'text-[#526071] hover:text-[#111827] hover:bg-[#F3F4F6]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Camera & Display Toggles */}
          <div className="flex items-center gap-1 bg-white border border-[#D4D8DF] rounded-lg px-1.5 py-1 shadow-xs">
            {(['iso', 'top', 'front', 'side'] as CameraPreset[]).map((p) => (
              <button
                key={p}
                onClick={() => triggerCamera(p)}
                className="px-2 py-0.5 text-[11px] font-medium text-[#526071] hover:text-[#111827] hover:bg-[#F3F4F6] rounded capitalize whitespace-nowrap shrink-0 cursor-pointer"
              >
                {p}
              </button>
            ))}
            <span className="h-3.5 w-px bg-[#DCE0E6] mx-0.5" />
            <button
              onClick={() => setXray((v) => !v)}
              className={`p-1 rounded transition-colors cursor-pointer ${
                xray ? 'bg-[#D95B16]/12 text-[#D95B16]' : 'text-[#526071] hover:bg-[#F3F4F6]'
              }`}
              title="Toggle X-Ray shell"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setShowBoards((v) => !v)}
              className={`p-1 rounded transition-colors cursor-pointer ${
                showBoards ? 'bg-[#111827]/8 text-[#111827]' : 'text-[#94A3B8] hover:bg-[#F3F4F6]'
              }`}
              title="Toggle electronic boards"
            >
              <Cpu className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setShowGrid((v) => !v)}
              className={`p-1 rounded transition-colors cursor-pointer ${
                showGrid ? 'bg-[#111827]/8 text-[#111827]' : 'text-[#94A3B8] hover:bg-[#F3F4F6]'
              }`}
              title="Toggle build plate grid"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Quick Material Stats Line (top-right, unboxed) */}
        <div className="hidden lg:flex items-center gap-2 text-[11px] font-mono text-[#526071] tabular-nums absolute top-5 right-5 z-10 pointer-events-none">
          <Box className="w-3 h-3 text-[#64748B]" />
          <span>{printStats.totalVolumeCm3.toFixed(1)} cm³</span>
          <span aria-hidden="true">·</span>
          <span>{printStats.estimatedGrams.toFixed(1)} g</span>
          <span aria-hidden="true">·</span>
          <Layers className="w-3 h-3 text-[#64748B]" />
          <span>{printStats.triangleCount.toLocaleString()} tris</span>
        </div>

        {/* Collapsible Unified Bottom CAD Workbench Dock */}
        <BottomDock
          activeTab={activeTab}
          onTabChange={setActiveTab}
          collapsed={dockCollapsed}
          onToggleCollapsed={() => setDockCollapsed((v) => !v)}
          catalog={catalog}
          catalogMap={catalogMap}
          placements={placements}
          selectedInstanceId={selectedInstanceId}
          onSelectInstance={setSelectedInstanceId}
          onAddComponent={handleAddComponent}
          onOpenCustomModal={() => {
            setEditingComponent(null);
            setCustomModalOpen(true);
          }}
          onEditComponent={(def) => {
            setEditingComponent(def);
            setCustomModalOpen(true);
          }}
          onDeleteCustomComponent={handleDeleteCustomComponent}
          onUpdatePlacement={handleUpdatePlacement}
          onRemovePlacement={handleRemovePlacement}
          onDuplicatePlacement={handleDuplicatePlacement}
          onAutoArrange={handleAutoArrange}
          onAutoStack={handleAutoStack}
          onCenterBoards={handleCenterBoards}
          collisions={collisions}
          onSetPlacementLayer={handleSetPlacementLayer}
          enclosure={enclosure}
          onUpdateEnclosure={handleUpdateEnclosure}
          closure={closure}
          onUpdateClosure={handleUpdateClosure}
          dims={dims}
          autoCutouts={autoCutouts}
          customCutouts={customCutouts}
          onToggleAutoCutout={handleToggleAutoCutout}
          onAddCustomCutout={(spec) => {
            const nextCustom = [...customCutouts, spec];
            setCustomCutouts(nextCustom);
            recordStep(`Added cutout "${spec.label}"`, makeCurrentSnapshot({ customCutouts: nextCustom }));
            notify(`Added cutout "${spec.label}"`);
          }}
          onRemoveCustomCutout={(id) => {
            const target = customCutouts.find((c) => c.id === id);
            const nextCustom = customCutouts.filter((c) => c.id !== id);
            setCustomCutouts(nextCustom);
            recordStep(
              target ? `Removed cutout "${target.label}"` : 'Removed custom cutout',
              makeCurrentSnapshot({ customCutouts: nextCustom })
            );
          }}
          onToggleCustomCutout={(id) => {
            const target = customCutouts.find((c) => c.id === id);
            const nextCustom = customCutouts.map((c) =>
              c.id === id ? { ...c, enabled: !c.enabled } : c
            );
            setCustomCutouts(nextCustom);
            recordStep(
              `${target?.enabled ? 'Disabled' : 'Enabled'} cutout "${target?.label ?? 'hole'}"`,
              makeCurrentSnapshot({ customCutouts: nextCustom })
            );
          }}
          viewMode={viewMode}
          explodeAmount={explodeAmount}
          onChangeExplode={setExplodeAmount}
          savedProjects={savedProjects}
          presets={presets}
          onSaveProject={handleSaveProject}
          onLoadProject={handleLoadProject}
          onDeleteProject={handleDeleteProject}
          onLoadPreset={handleLoadPreset}
          onImportJson={handleImportJson}
        />
      </main>

      {/* Modals */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        built={built}
        project={currentProject}
        dims={dims}
        material={material}
        stats={printStats}
        onNotify={notify}
      />

      <CustomComponentModal
        open={customModalOpen}
        onClose={() => {
          setCustomModalOpen(false);
          setEditingComponent(null);
        }}
        editingComponent={editingComponent}
        onSave={handleSaveComponent}
        onResetBuiltin={handleResetBuiltinComponent}
      />

      <HistoryPopover
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        entries={history}
        currentIndex={historyIndex}
        onJumpTo={handleJumpToStep}
        onClear={handleClearHistory}
      />

      {/* Lightweight Toast Notification */}
      {toast && (
        <div className="fixed top-[66px] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#111827] text-white text-xs font-medium shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
