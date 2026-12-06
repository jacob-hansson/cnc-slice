import { AlertTriangle, Check, Save, Wrench, X } from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';

/**
 * Interactive confirmation dialog triggered when a selected tool has NO dedicated cut profile
 * for the active Stock Material:
 * Asks the user if they want to use the Material's general default settings, save those defaults
 * permanently onto the tool(s), or jump straight into Tool Library to configure custom speeds.
 */
export function MissingProfileModal() {
  const prompt = useCncStore((s) => s.missingProfilePrompt);
  const materials = useCncStore((s) => s.materials);
  const tools = useCncStore((s) => s.tools);
  const part = useCncStore((s) => s.part);

  const setMissingProfilePrompt = useCncStore((s) => s.setMissingProfilePrompt);
  const approveMaterialDefaultsForTools = useCncStore(
    (s) => s.approveMaterialDefaultsForTools
  );
  const saveMaterialDefaultsToTools = useCncStore(
    (s) => s.saveMaterialDefaultsToTools
  );
  const runAutoSlice = useCncStore((s) => s.runAutoSlice);
  const openToolMaterialConfig = useCncStore((s) => s.openToolMaterialConfig);

  if (!prompt) return null;

  const material =
    materials.find((m) => m.id === prompt.materialId) ?? materials[0];
  const missingTools = prompt.missingToolIds
    .map((id) => tools.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  if (missingTools.length === 0) return null;

  const triggerDownloadIfNeeded = () => {
    if (!prompt.triggerExportAfter) return;
    const sliceResult = useCncStore.getState().sliceResult;
    if (!sliceResult) return;
    const baseName = (part?.name ?? 'cnc_slice')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    const blob = new Blob([sliceResult.gcode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_workbee.nc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUseDefaults = () => {
    approveMaterialDefaultsForTools(prompt.missingToolIds, prompt.materialId);
    if (prompt.reason === 'auto-slice') {
      runAutoSlice(true);
    }
    triggerDownloadIfNeeded();
  };

  const handleSaveDefaultsToTools = () => {
    saveMaterialDefaultsToTools(prompt.missingToolIds, prompt.materialId);
    if (prompt.reason === 'auto-slice') {
      runAutoSlice(true);
    }
    triggerDownloadIfNeeded();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={() => setMissingProfilePrompt(null)}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-amber-500/40 bg-zinc-950 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 bg-amber-950/25 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                No {material.name} Profile on Selected Tool
                {missingTools.length > 1 ? 's' : ''}
              </h3>
              <p className="text-[11px] text-amber-200/80 mt-0.5">
                Do you want to use {material.name}&apos;s general default settings?
              </p>
            </div>
          </div>
          <button
            onClick={() => setMissingProfilePrompt(null)}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Missing tools list */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Tool{missingTools.length > 1 ? 's' : ''} without a {material.name} profile:
            </div>
            <div className="space-y-1">
              {missingTools.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-zinc-100">{t.name}</span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    Ø{t.diameter}mm · {t.flutes}F
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Material general default preview card */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 flex items-center gap-3.5">
            <MaterialSwatchIcon material={material} size={46} />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-zinc-100">
                {material.name} — General Defaults
              </div>
              <div className="mt-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] font-mono text-sky-300">
                <span>{material.defaults.rpm} RPM</span>
                <span>F{material.defaults.feedRate}</span>
                <span>DoC {material.defaults.stepdown}mm</span>
                <span>WoC {material.defaults.stepoverPct}%</span>
              </div>
              {material.notes && (
                <p className="mt-1.5 text-[10px] text-zinc-400 line-clamp-2">
                  {material.notes}
                </p>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <button
              onClick={handleUseDefaults}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs py-2.5 px-3 transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Yes, Use Defaults
            </button>
            <button
              onClick={handleSaveDefaultsToTools}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-semibold text-xs py-2.5 px-3 transition-colors cursor-pointer"
              title="Copies these material defaults permanently into the tool's Material Profiles"
            >
              <Save className="w-3.5 h-3.5" />
              Save Defaults to Tool
            </button>
          </div>

          <button
            onClick={() =>
              openToolMaterialConfig(missingTools[0].id, prompt.materialId)
            }
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs py-2 px-3 transition-colors cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            Configure Custom Settings in Tool Library →
          </button>
        </div>
      </div>
    </div>
  );
}
