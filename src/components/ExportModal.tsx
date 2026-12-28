import { Download, FileJson, Layers, PackageCheck, X } from 'lucide-react';
import { BuiltCaseGeometries } from '../geometry/caseGeometry';
import { CaseProject, ComputedDimensions, MaterialFinish, PrintStats } from '../types';
import { exportEnclosureObj, exportPartStl, exportProjectJson } from '../utils/export3d';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  built: BuiltCaseGeometries;
  project: CaseProject;
  dims: ComputedDimensions;
  material: MaterialFinish;
  stats: PrintStats;
  onNotify: (msg: string) => void;
}

export function ExportModal({
  open,
  onClose,
  built,
  project,
  dims,
  material,
  stats,
  onNotify,
}: ExportModalProps) {
  if (!open) return null;

  const hours = Math.floor(stats.estimatedMinutes / 60);
  const mins = stats.estimatedMinutes % 60;
  const printTimeText = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-[#D4D8DF] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB]">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">Export 3D Model</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Oriented Z-up and flat on the build plate for PrusaSlicer, OrcaSlicer, Bambu Studio, and Cura
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
            aria-label="Close export dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Print Stats Strip */}
        <div className="grid grid-cols-4 gap-3 px-6 py-4 bg-[#F7F8FA] border-b border-[#E5E7EB]">
          <div>
            <div className="text-[11px] text-[#64748B]">Outer Size</div>
            <div className="font-mono text-xs font-semibold text-[#111827] tabular-nums mt-0.5">
              {dims.outerWidth.toFixed(1)}×{dims.outerDepth.toFixed(1)}×{dims.outerHeight.toFixed(1)}
            </div>
            <div className="text-[10px] text-[#94A3B8]">mm</div>
          </div>
          <div>
            <div className="text-[11px] text-[#64748B]">Volume</div>
            <div className="font-mono text-xs font-semibold text-[#111827] tabular-nums mt-0.5">
              {stats.totalVolumeCm3.toFixed(1)} cm³
            </div>
            <div className="text-[10px] text-[#94A3B8]">
              {stats.baseVolumeCm3} / {stats.lidVolumeCm3}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#64748B]">Est. Filament</div>
            <div className="font-mono text-xs font-semibold text-[#111827] tabular-nums mt-0.5">
              {stats.estimatedGrams.toFixed(1)} g
            </div>
            <div className="text-[10px] text-[#94A3B8]">{material.name}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#64748B]">Est. Print Time</div>
            <div className="font-mono text-xs font-semibold text-[#111827] tabular-nums mt-0.5">
              ~{printTimeText}
            </div>
            <div className="text-[10px] text-[#94A3B8] tabular-nums">
              {stats.triangleCount.toLocaleString()} tris
            </div>
          </div>
        </div>

        {/* Export Actions */}
        <div className="p-6 space-y-3">
          <button
            onClick={() => {
              exportPartStl(built, project.name, 'plate', dims);
              onNotify('Downloaded full print plate STL (base + lid)');
            }}
            className="w-full flex items-center justify-between px-4 py-3.5 rounded-lg bg-[#D95B16] hover:bg-[#C24E10] text-white transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 text-left">
              <PackageCheck className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-sm font-semibold">Full Print Plate — Base + Lid (.STL)</div>
                <div className="text-xs text-white/85">
                  Side-by-side layout ({stats.printBedWidth} × {stats.printBedDepth} × {stats.printBedHeight} mm), lid flipped flat
                </div>
              </div>
            </div>
            <Download className="w-4 h-4 shrink-0" />
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => {
                exportPartStl(built, project.name, 'base', dims);
                onNotify('Downloaded enclosure base STL');
              }}
              className="flex items-center justify-between px-4 py-3 rounded-lg border border-[#D4D8DF] hover:border-[#111827] hover:bg-[#F9FAFB] text-left transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-semibold text-[#111827]">Base Only (.STL)</div>
                <div className="text-xs text-[#64748B] font-mono tabular-nums">
                  {dims.outerWidth.toFixed(1)}×{dims.outerDepth.toFixed(1)}×{dims.baseHeight.toFixed(1)} mm
                </div>
              </div>
              <Download className="w-4 h-4 text-[#64748B] shrink-0" />
            </button>

            <button
              onClick={() => {
                exportPartStl(built, project.name, 'lid', dims);
                onNotify('Downloaded enclosure lid STL (flipped flat)');
              }}
              className="flex items-center justify-between px-4 py-3 rounded-lg border border-[#D4D8DF] hover:border-[#111827] hover:bg-[#F9FAFB] text-left transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-semibold text-[#111827]">Lid Only (.STL)</div>
                <div className="text-xs text-[#64748B] font-mono tabular-nums">
                  {dims.outerWidth.toFixed(1)}×{dims.outerDepth.toFixed(1)}×{dims.lidHeight.toFixed(1)} mm
                </div>
              </div>
              <Download className="w-4 h-4 text-[#64748B] shrink-0" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              onClick={() => {
                exportEnclosureObj(built, project.name, dims);
                onNotify('Downloaded OBJ mesh archive');
              }}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#D4D8DF] hover:bg-[#F3F4F6] text-xs font-medium text-[#111827] transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#64748B]" />
              Export Print Plate (.OBJ)
            </button>

            <button
              onClick={() => {
                exportProjectJson(project);
                onNotify('Exported editable project backup JSON');
              }}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#D4D8DF] hover:bg-[#F3F4F6] text-xs font-medium text-[#111827] transition-colors cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-[#64748B]" />
              Save Project File (.JSON)
            </button>
          </div>
        </div>

        {/* Footer tip */}
        <div className="px-6 py-3 bg-[#F7F8FA] border-t border-[#E5E7EB] text-[11px] text-[#64748B]">
          Recommended print settings: 0.20 mm layer height · 3 wall perimeters · 15–20% gyroid infill · No supports required.
        </div>
      </div>
    </div>
  );
}
