import React from 'react';
import { 
  X, 
  Layers, 
  Sparkles, 
  Code2, 
  ShieldCheck, 
  Zap
} from 'lucide-react';
import { documentationData } from '../docs/documentationData';
import targetLogo from '../assets/target.svg';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDocs: (tab: 'documentation' | 'architecture' | 'components') => void;
  onLogoClick?: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  isOpen,
  onClose,
  onOpenDocs,
  onLogoClick,
}) => {
  if (!isOpen) return null;

  const [rawVersion, rawCodename] = documentationData.version.split('-');
  const displayVersion = rawVersion || documentationData.version;
  const displayCodename = rawCodename || documentationData.releaseCodename;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-[#0E1522] border border-[#1E293B] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header Banner */}
        <div className="p-6 bg-gradient-to-br from-indigo-950/60 via-[#0E1522] to-[#0A0F1A] border-b border-[#1E293B] flex items-start justify-between gap-4 relative">
          <div className="flex flex-col gap-2.5 min-w-0">
            {/* Top row: Clickable Logo + Larger App Name */}
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={onLogoClick}
                title="Show Splash Screen"
                className="p-0.5 rounded-xl hover:bg-slate-800/60 transition-colors shrink-0 cursor-pointer"
              >
                <img
                  src={targetLogo}
                  alt="Drawing Studio Logo"
                  className="w-12 h-12 object-contain drop-shadow-md"
                />
              </button>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-none">
                Drawing Studio
              </h2>
            </div>

            {/* Directly below: Description */}
            <p className="text-slate-300 text-xs sm:text-[13px] leading-relaxed">
              Cross-Platform Vector Illustration &amp; Motion Graphics Suite
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
            aria-label="Close About modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 flex flex-col gap-4 overflow-y-auto max-h-[60vh]">
          {/* Version ({X.Y.Z}) & Codename Row */}
          <div className="grid grid-cols-2 gap-2.5 text-[11px]">
            <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col gap-1">
              <span className="text-slate-500 uppercase text-[9px] font-mono">Version</span>
              <span className="font-semibold font-mono text-indigo-300 text-sm">{displayVersion}</span>
            </div>
            <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col gap-1">
              <span className="text-slate-500 uppercase text-[9px] font-mono">Codename</span>
              <span className="font-semibold text-cyan-400 text-sm">{displayCodename}</span>
            </div>
          </div>

          {/* Architecture Highlights */}
          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Core Capabilities
            </span>
            <div className="space-y-1.5 text-slate-300 text-xs">
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Single shared codebase for Web, macOS, Windows, Linux, iOS, and Android.</span>
              </div>
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span>Deterministic Virtual SVG AST with instant bidirectional XML synchronization.</span>
              </div>
              <div className="flex items-center gap-2">
                <Code2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Direct Bezier node editing with live anchor vertex and tangent handle manipulation.</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <span>Multi-track keyframe motion timeline with 60 FPS playback and standalone animated SVG export.</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Extensible plugin system supporting custom tools, filter shaders, and React Native exporters.</span>
              </div>
            </div>
          </div>

          {/* Documentation Quick Links */}
          <div className="flex flex-col gap-2 pt-2 border-t border-[#1E293B]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Included Technical Documentation
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => { onClose(); onOpenDocs('documentation'); }}
                className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-center hover:border-indigo-500/50 transition-colors"
              >
                <div className="font-semibold text-slate-200">User Guide</div>
                <div className="text-[10px] text-slate-500">Documentation.md</div>
              </button>
              <button
                onClick={() => { onClose(); onOpenDocs('architecture'); }}
                className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-center hover:border-indigo-500/50 transition-colors"
              >
                <div className="font-semibold text-slate-200">Architecture</div>
                <div className="text-[10px] text-slate-500">Architecture.md</div>
              </button>
              <button
                onClick={() => { onClose(); onOpenDocs('components'); }}
                className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-center hover:border-indigo-500/50 transition-colors"
              >
                <div className="font-semibold text-slate-200">Components</div>
                <div className="text-[10px] text-slate-500">Components.md</div>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#1E293B] bg-[#0A0F1A] flex items-center justify-between">
          <span className="text-slate-500 text-[11px]">
            © Drawing Studio · Open Vector Standards
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
