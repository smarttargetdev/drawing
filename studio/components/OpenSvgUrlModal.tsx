import React, { useState } from 'react';
import { Globe, X, Loader2, AlertCircle, DownloadCloud } from 'lucide-react';

interface OpenSvgUrlModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadedSvg: (svgString: string, title: string) => void;
}

const SAMPLE_URLS = [
  {
    label: 'Vite Logo (Simple Icons)',
    url: 'https://upload.wikimedia.org/wikipedia/commons/f/f1/Vitejs-logo.svg',
  },
  {
    label: 'SVG Logo Mark (W3C)',
    url: 'https://www.w3.org/Icons/SVG/svg-logo-v.svg',
  },
];

export const OpenSvgUrlModal: React.FC<OpenSvgUrlModalProps> = ({
  isOpen,
  onClose,
  onLoadedSvg,
}) => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFetch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Please enter an HTTP or HTTPS URL pointing to an SVG file.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/fetch-svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Failed to load SVG (HTTP ${response.status})`);
      }

      if (!data.svg) {
        throw new Error('No SVG markup returned from URL.');
      }

      onLoadedSvg(data.svg, data.title || 'Web SVG');
      setUrl('');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Unable to fetch SVG from the provided URL.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-[#0E1522] border border-[#1E293B] rounded-2xl shadow-2xl overflow-hidden text-xs">
        {/* Header */}
        <div className="p-4 border-b border-[#1E293B] flex items-center justify-between bg-[#0A0F1A]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-slate-100 text-sm">Open SVG from Web URL</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Import remote SVG artwork directly into the editable Drawing Studio hierarchy
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleFetch} className="p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              SVG Web Address (HTTP / HTTPS)
            </label>
            <input
              type="url"
              required
              autoFocus
              placeholder="https://example.com/artwork.svg"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              className="bg-slate-950 text-slate-100 placeholder-slate-600 px-3 py-2 rounded-lg border border-slate-800 focus:outline-none focus:border-cyan-500 font-mono text-xs"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Quick Sample URLs
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_URLS.map(sample => (
                <button
                  key={sample.url}
                  type="button"
                  onClick={() => {
                    setUrl(sample.url);
                    setError(null);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-cyan-300 text-[11px] transition-colors"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800/70 text-red-300 flex items-start gap-2 text-[11px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || !url.trim()}
              className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-medium flex items-center gap-1.5 shadow-sm shadow-cyan-600/30 transition-colors"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Fetching SVG...</span>
                </>
              ) : (
                <>
                  <DownloadCloud className="w-3.5 h-3.5" />
                  <span>Import SVG</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
