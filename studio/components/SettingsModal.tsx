import React, { useEffect, useState } from 'react';
import {
  X,
  Sparkles,
  Grid,
  Film,
  Sliders,
  Check,
  RotateCcw,
  Cpu,
  LayoutTemplate,
} from 'lucide-react';
import {
  AI_MODEL_CATALOG,
  AiModelId,
  AiThinkingLevel,
  SettingsScreenId,
  SystemSettings,
} from '../types/settings';
import { EasingType, PlatformPreset } from '../types/editor';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialScreen?: SettingsScreenId;
  settings: SystemSettings;
  onSaveSettings: (nextSettings: SystemSettings) => void;
  onApplyCanvasToDocument: (settings: SystemSettings) => void;
  onResetDefaults: () => SystemSettings;
}

const SCREEN_TABS: {
  id: SettingsScreenId;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'ai',
    label: 'AI & Generative Model',
    shortLabel: 'AI Model',
    description: 'Select Gemini model, reasoning depth, and SVG output directives',
    icon: Sparkles,
  },
  {
    id: 'canvas',
    label: 'Canvas & Workspace',
    shortLabel: 'Canvas',
    description: 'Default dimensions, background, grid snapping, and guides',
    icon: Grid,
  },
  {
    id: 'animation',
    label: 'Animation & History',
    shortLabel: 'Animation',
    description: 'Timeline frame rate, duration, easing, and undo stack depth',
    icon: Film,
  },
  {
    id: 'system',
    label: 'System & Interface',
    shortLabel: 'System',
    description: 'Platform target, startup splash, and SVG serialization',
    icon: Sliders,
  },
];

const CANVAS_PRESETS = [
  { label: 'Studio Default', width: 800, height: 600 },
  { label: 'Square Icon', width: 1024, height: 1024 },
  { label: 'HD Landscape', width: 1920, height: 1080 },
  { label: 'Mobile Portrait', width: 1080, height: 1920 },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialScreen = 'ai',
  settings,
  onSaveSettings,
  onApplyCanvasToDocument,
  onResetDefaults,
}) => {
  const [activeScreen, setActiveScreen] = useState<SettingsScreenId>(initialScreen);
  const [draft, setDraft] = useState<SystemSettings>(settings);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(settings);
      setActiveScreen(initialScreen);
      setConfirmReset(false);
    }
  }, [isOpen, settings, initialScreen]);

  if (!isOpen) return null;

  const isDirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const updateDraft = <K extends keyof SystemSettings>(key: K, value: SystemSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    onSaveSettings(draft);
    onClose();
  };

  const handleConfirmReset = () => {
    const defaults = onResetDefaults();
    setDraft(defaults);
    setConfirmReset(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-4xl bg-[#0E1522] border border-[#1E293B] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-xs">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#0A0F1A] border-b border-[#1E293B] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center">
              <Sliders className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                System Configuration
              </h2>
              <p className="text-[11px] text-slate-400">
                Manage Drawing Studio runtime parameters, AI engine, and workspace defaults
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
            aria-label="Close Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Screen Switcher (< md) */}
        <div className="md:hidden px-3 py-2 bg-[#0B111E] border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {SCREEN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeScreen === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveScreen(tab.id)}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Main Body: Desktop Left Nav + Right Active Settings Screen */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Desktop Navigation Rail */}
          <aside className="hidden md:flex w-64 bg-[#0A0F1A]/70 border-r border-[#1E293B] p-3 flex-col gap-1.5 shrink-0">
            {SCREEN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeScreen === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveScreen(tab.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 ${
                    active
                      ? 'bg-indigo-600/15 border-indigo-500/40 text-white shadow-sm'
                      : 'bg-transparent border-transparent text-slate-400 hover:bg-slate-900/70 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-indigo-400' : 'text-slate-500'}`} />
                  <div className="min-w-0">
                    <div className="font-semibold text-xs leading-snug">{tab.label}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 leading-relaxed">
                      {tab.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Active Screen Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-5">
            {activeScreen === 'ai' && (
              <>
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-indigo-400" />
                    <span>Generative AI Model</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Choose the Gemini model used for SVG generation, enhancement, and path optimization.
                  </p>
                </div>

                {/* Model Cards */}
                <div className="grid grid-cols-1 gap-2.5">
                  {AI_MODEL_CATALOG.map((model) => {
                    const selected = draft.aiModel === model.id;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => updateDraft('aiModel', model.id as AiModelId)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                          selected
                            ? 'bg-indigo-600/15 border-indigo-500/60 shadow-sm'
                            : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-100 text-xs">
                              {model.name}
                            </span>
                            <span className="font-mono text-[10px] text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded">
                              {model.id}
                            </span>
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-300 border-emerald-500/30">
                              {model.speedLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            {model.summary}
                          </p>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                            selected
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : 'border-slate-700 bg-slate-950'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Reasoning Depth & Precision */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-2">
                    <label className="text-[11px] font-semibold text-slate-200">
                      Thinking / Reasoning Depth
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['LOW', 'MEDIUM', 'HIGH'] as AiThinkingLevel[]).map((level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() => updateDraft('aiThinkingLevel', level)}
                          className={`py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-colors ${
                            draft.aiThinkingLevel === level
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                    <span className="text-[10px] text-slate-500">
                      HIGH improves Bezier curve accuracy; LOW lowers response latency.
                    </span>
                  </div>

                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-2">
                    <label className="text-[11px] font-semibold text-slate-200">
                      SVG Coordinate Decimal Precision
                    </label>
                    <select
                      value={draft.aiDecimalPrecision}
                      onChange={(e) => updateDraft('aiDecimalPrecision', Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-indigo-500"
                    >
                      <option value={1}>1 decimal place (Compact)</option>
                      <option value={2}>2 decimal places (Recommended)</option>
                      <option value={3}>3 decimal places (High Precision)</option>
                      <option value={4}>4 decimal places (CAD / Micro)</option>
                    </select>
                    <span className="text-[10px] text-slate-500">
                      Applied to AI path optimization and coordinate normalization.
                    </span>
                  </div>
                </div>

                {/* Toggle + Custom Directives */}
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-200">Include Canvas Dimensions Context</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Automatically pass active viewBox width and height to the AI generator.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.aiIncludeCanvasContext}
                    onChange={(e) => updateDraft('aiIncludeCanvasContext', e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold text-slate-200">
                    Custom AI Vector Directives (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={draft.aiCustomSystemDirectives}
                    onChange={(e) => updateDraft('aiCustomSystemDirectives', e.target.value)}
                    placeholder="E.g. Prefer flat geometric icons, rounded stroke caps, or dark-mode neon palettes..."
                    className="w-full p-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 text-xs leading-relaxed"
                  />
                </div>
              </>
            )}

            {activeScreen === 'canvas' && (
              <>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <LayoutTemplate className="w-4 h-4 text-cyan-400" />
                      <span>Default Canvas &amp; Grid Parameters</span>
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Configure defaults used when creating new documents, or apply directly to the open canvas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyCanvasToDocument(draft)}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 font-medium transition-colors"
                  >
                    Apply to Current Canvas
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {CANVAS_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        updateDraft('defaultCanvasWidth', preset.width);
                        updateDraft('defaultCanvasHeight', preset.height);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${
                        draft.defaultCanvasWidth === preset.width && draft.defaultCanvasHeight === preset.height
                          ? 'bg-indigo-600/25 border-indigo-500/50 text-indigo-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {preset.label} ({preset.width}×{preset.height})
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-300">Width (px)</label>
                    <input
                      type="number"
                      min={64}
                      max={8192}
                      value={draft.defaultCanvasWidth}
                      onChange={(e) => updateDraft('defaultCanvasWidth', Number(e.target.value) || 800)}
                      className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono"
                    />
                  </div>
                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-300">Height (px)</label>
                    <input
                      type="number"
                      min={64}
                      max={8192}
                      value={draft.defaultCanvasHeight}
                      onChange={(e) => updateDraft('defaultCanvasHeight', Number(e.target.value) || 600)}
                      className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono"
                    />
                  </div>
                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-300">Grid Size (px)</label>
                    <input
                      type="number"
                      min={4}
                      max={200}
                      value={draft.defaultGridSize}
                      onChange={(e) => updateDraft('defaultGridSize', Number(e.target.value) || 20)}
                      className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono"
                    />
                  </div>
                </div>

                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-200">Default Canvas Background</div>
                    <div className="text-[10px] text-slate-500">Initial artboard backdrop hex color</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.defaultCanvasBackground}
                      onChange={(e) => updateDraft('defaultCanvasBackground', e.target.value)}
                      className="w-8 h-8 rounded bg-transparent border border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={draft.defaultCanvasBackground}
                      onChange={(e) => updateDraft('defaultCanvasBackground', e.target.value)}
                      className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono text-[11px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { key: 'defaultShowGrid' as const, label: 'Show Artboard Grid', desc: 'Display background alignment grid' },
                    { key: 'defaultSnapToGrid' as const, label: 'Snap to Grid', desc: 'Quantize element dragging to grid steps' },
                    { key: 'defaultShowRulers' as const, label: 'Show Edge Rulers', desc: 'Display top & left coordinate rulers' },
                    { key: 'defaultSnapToGuides' as const, label: 'Snap to Guides', desc: 'Snap bounds to user ruler guides' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between p-3 rounded-xl bg-slate-900/60 border border-slate-800 cursor-pointer"
                    >
                      <div>
                        <div className="font-semibold text-slate-200">{item.label}</div>
                        <div className="text-[10px] text-slate-500">{item.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft[item.key]}
                        onChange={(e) => updateDraft(item.key, e.target.checked)}
                        className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </>
            )}

            {activeScreen === 'animation' && (
              <>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Film className="w-4 h-4 text-amber-400" />
                    <span>Timeline &amp; Undo History Parameters</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Control default motion keyframe behavior and studio undo/redo memory depth.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-200">Default Frame Rate (FPS)</label>
                    <select
                      value={draft.defaultFps}
                      onChange={(e) => updateDraft('defaultFps', Number(e.target.value))}
                      className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                    >
                      <option value={24}>24 FPS (Cinema)</option>
                      <option value={30}>30 FPS (Standard Web)</option>
                      <option value={60}>60 FPS (Smooth Motion)</option>
                      <option value={120}>120 FPS (High Refresh)</option>
                    </select>
                  </div>

                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-200">
                      Default Timeline Duration (ms)
                    </label>
                    <input
                      type="number"
                      min={500}
                      max={60000}
                      step={500}
                      value={draft.defaultDurationMs}
                      onChange={(e) => updateDraft('defaultDurationMs', Number(e.target.value) || 3000)}
                      className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono"
                    />
                  </div>

                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-200">Default Keyframe Easing</label>
                    <select
                      value={draft.defaultEasing}
                      onChange={(e) => updateDraft('defaultEasing', e.target.value as EasingType)}
                      className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                    >
                      <option value="linear">Linear</option>
                      <option value="ease-in">Ease In</option>
                      <option value="ease-out">Ease Out</option>
                      <option value="ease-in-out">Ease In-Out</option>
                      <option value="spring">Spring</option>
                      <option value="bounce">Bounce</option>
                    </select>
                  </div>

                  <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-200">
                      Undo / Redo History Limit ({draft.historyMaxDepth} steps)
                    </label>
                    <input
                      type="range"
                      min={15}
                      max={200}
                      step={5}
                      value={draft.historyMaxDepth}
                      onChange={(e) => updateDraft('historyMaxDepth', Number(e.target.value))}
                      className="w-full accent-indigo-500 mt-1.5"
                    />
                    <span className="text-[10px] text-slate-500">
                      Higher limits keep more undo snapshots in memory.
                    </span>
                  </div>
                </div>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-200">Loop Timeline Playback by Default</div>
                    <div className="text-[10px] text-slate-500">
                      Automatically restart playback when reaching the end of new projects
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.defaultLooping}
                    onChange={(e) => updateDraft('defaultLooping', e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                  />
                </label>
              </>
            )}

            {activeScreen === 'system' && (
              <>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-emerald-400" />
                    <span>Interface, Startup &amp; Export Parameters</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Configure application startup behavior, default viewport platform, and project standards.
                  </p>
                </div>

                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold text-slate-200">
                    Default Target Platform Preset
                  </label>
                  <select
                    value={draft.defaultPlatform}
                    onChange={(e) => updateDraft('defaultPlatform', e.target.value as PlatformPreset)}
                    className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                  >
                    <option value="web">Web / Universal</option>
                    <option value="macos">macOS Desktop</option>
                    <option value="windows">Windows Desktop</option>
                    <option value="linux">Linux Desktop</option>
                    <option value="ios">iOS (iPhone/iPad)</option>
                    <option value="android">Android Mobile</option>
                  </select>
                </div>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-200">Show Startup Splash Screen</div>
                    <div className="text-[10px] text-slate-500">
                      Display the branded Smart Target &amp; Drawing Studio splash on launch
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.showSplashOnStartup}
                    onChange={(e) => updateDraft('showSplashOnStartup', e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-200">Include Standalone SVG Namespace</div>
                    <div className="text-[10px] text-slate-500">
                      Embed xmlns=&quot;http://www.w3.org/2000/svg&quot; in synchronized SVG markup
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.svgExportStandalone}
                    onChange={(e) => updateDraft('svgExportStandalone', e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col gap-1">
                    <span className="text-slate-500 uppercase text-[9px] font-mono">Application Namespace</span>
                    <span className="font-mono text-indigo-300 font-semibold">br.com.smarttarget.drawing</span>
                  </div>
                  <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col gap-1">
                    <span className="text-slate-500 uppercase text-[9px] font-mono">Project Format</span>
                    <span className="font-mono text-cyan-300 font-semibold">.vector (JSON AST)</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-[#1E293B] bg-[#0A0F1A] flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium transition-colors"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}
            {isDirty && (
              <span className="text-[11px] text-amber-400 font-medium">Unsaved changes</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium flex items-center gap-1.5 shadow-lg shadow-indigo-600/25 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save &amp; Apply</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
