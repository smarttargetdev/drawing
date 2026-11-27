import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  appName?: string;
  version: string;
  onComplete: () => void;
}

const TARGET_LOGO_URL = 'https://assets.smarttarget.com.br/company/target.svg';
const TITLE_LOGO_URL = 'https://assets.smarttarget.com.br/company/title.svg';

export const SplashScreen: React.FC<SplashScreenProps> = ({
  appName = 'Drawing Studio',
  version,
  onComplete,
}) => {
  const [progress, setProgress] = useState(12);
  const [isExiting, setIsExiting] = useState(false);

  const dismiss = () => {
    setIsExiting((prev) => {
      if (prev) return prev;
      setTimeout(() => {
        onComplete();
      }, 450);
      return true;
    });
  };

  useEffect(() => {
    const start = performance.now();
    const duration = 2000;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, 12 + (elapsed / duration) * 88);
      setProgress(pct);
      if (elapsed < duration) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    const exitTimer = setTimeout(() => {
      dismiss();
    }, 2200);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(exitTimer);
    };
  }, []);

  return (
    <div
      onClick={dismiss}
      role="dialog"
      aria-label={`${appName} Splash Screen`}
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-[#070B12] px-4 select-none cursor-pointer transition-opacity duration-500 ${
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

      {/* Splash Card */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
        className="relative w-full max-w-md rounded-3xl bg-[#0E1522]/95 border border-slate-800/90 shadow-2xl overflow-hidden flex flex-col items-center text-center"
      >
        {/* Top Company Logo & Wordmark Stage (Light background so dark title.svg strokes stay crisp) */}
        <div className="w-full bg-gradient-to-b from-white via-slate-50 to-slate-100 px-8 pt-8 pb-6 border-b border-slate-200 flex flex-col items-center justify-center gap-3">
          <img
            src={TARGET_LOGO_URL}
            alt="Smart Target Emblem"
            className="w-24 h-24 sm:w-28 sm:h-28 object-contain drop-shadow-md"
          />
          <img
            src={TITLE_LOGO_URL}
            alt="Smart Target"
            className="h-14 sm:h-16 w-auto max-w-[240px] object-contain"
          />
        </div>

        {/* Bottom App Name, Version & Boot Progress */}
        <div className="w-full px-6 sm:px-8 py-6 flex flex-col items-center">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {appName}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Cross-Platform SVG Illustration &amp; Motion Suite
          </p>

          <div className="mt-3.5 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/90 border border-slate-700/80 text-[11px] font-mono">
            <span className="text-indigo-300 font-semibold">v{version}</span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-400">br.com.smarttarget.drawing</span>
          </div>

          {/* Progress Track */}
          <div className="w-full mt-6 flex flex-col gap-2">
            <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-rose-500 via-indigo-500 to-cyan-400 transition-[width] duration-75 ease-out rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
              <span>Initializing Vector Studio Engine...</span>
              <span>Tap anywhere to enter</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
