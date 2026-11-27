import React, { useEffect, useState } from 'react';
import targetLogo from '../assets/target.svg';
import titleLogo from '../assets/title.svg';

interface SplashScreenProps {
  appName?: string;
  version: string;
  autoDismiss?: boolean;
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  appName = 'Drawing Studio',
  version,
  autoDismiss = true,
  onComplete,
}) => {
  const [progress, setProgress] = useState(12);
  const [isExiting, setIsExiting] = useState(false);

  const [rawVersion, rawCodename] = version.split('-');
  const displayVersion = rawVersion || version;
  const displayCodename = rawCodename || 'genesis';

  const dismiss = () => {
    setIsExiting((prev) => {
      if (prev) return prev;
      setTimeout(() => {
        onComplete();
      }, 350);
      return true;
    });
  };

  useEffect(() => {
    let rafId = 0;
    if (autoDismiss) {
      const start = performance.now();
      const duration = 2000;

      const tick = (now: number) => {
        const elapsed = now - start;
        const pct = Math.min(100, 12 + (elapsed / duration) * 88);
        setProgress(pct);
        if (elapsed < duration) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        dismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const exitTimer = autoDismiss
      ? setTimeout(() => {
          dismiss();
        }, 2200)
      : null;

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, [autoDismiss]);

  return (
    <div
      onClick={dismiss}
      role="dialog"
      aria-label={`${appName} Splash Screen`}
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-[#070B12] px-4 select-none cursor-pointer transition-opacity duration-350 ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle studio canvas grid & ambient glow */}
      <div className="absolute inset-0 canvas-grid-dots opacity-35 pointer-events-none" />
      <div
        className="absolute w-[420px] h-[420px] rounded-full blur-3xl opacity-20 pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(239,68,68,0.45) 0%, rgba(99,102,241,0.35) 55%, transparent 75%)',
        }}
      />

      {/* Splash Card with White Border */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
        className="relative w-full max-w-md rounded-3xl bg-[#0E1522]/95 border-2 border-white shadow-2xl overflow-hidden flex flex-col items-center text-center"
      >
        {/* Top Row: Logo & Title Side-by-Side on White Background */}
        <div className="w-full bg-white px-6 py-6 border-b border-slate-200 flex flex-row items-center justify-center gap-4">
          <img
            src={targetLogo}
            alt="Smart Target Emblem"
            className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0"
          />
          <img
            src={titleLogo}
            alt="Smart Target"
            className="h-14 sm:h-16 w-auto max-w-[190px] sm:max-w-[230px] object-contain"
          />
        </div>

        {/* Bottom App Name, Version/Distribution Cards & Status */}
        <div className="w-full px-6 sm:px-8 py-6 flex flex-col items-center">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            {appName}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Cross-Platform SVG Illustration &amp; Motion Suite
          </p>

          {/* Versão & Distribuição Cards */}
          <div className="grid grid-cols-2 gap-2.5 w-full mt-4 text-left">
            <div className="bg-slate-900/75 p-3 rounded-xl border border-slate-800 flex flex-col gap-1">
              <span className="text-slate-400 uppercase text-[9px] font-mono">Versão</span>
              <span className="font-mono font-semibold text-indigo-300 text-sm">
                {displayVersion}
              </span>
            </div>
            <div className="bg-slate-900/75 p-3 rounded-xl border border-slate-800 flex flex-col gap-1">
              <span className="text-slate-400 uppercase text-[9px] font-mono">Distribuição</span>
              <span className="font-semibold text-cyan-400 text-sm">
                {displayCodename}
              </span>
            </div>
          </div>

          {/* Startup Progress OR Initialized Status */}
          <div className="w-full mt-5 flex flex-col gap-2">
            {autoDismiss && (
              <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-indigo-500 to-cyan-400 transition-[width] duration-75 ease-out rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>
                {autoDismiss ? 'Inicializando o aplicativo...' : 'Aplicativo inicializado'}
              </span>
              <span className="text-indigo-300 font-semibold">
                Clique para fechar...
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
