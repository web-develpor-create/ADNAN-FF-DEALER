'use client';

import { useEffect, useRef, useState } from 'react';

export const THEMES = [
  { id: 'midnight', label: 'Midnight Blue', hint: 'Dark navy & violet neon' },
  { id: 'purple', label: 'Royal Purple', hint: 'Premium dark purple' },
  { id: 'cyber', label: 'Cyber Neon', hint: 'Dark neon cyan' },
  { id: 'gold', label: 'Black & Gold', hint: 'Luxury gold on black' },
  { id: 'luxury-light', label: 'Clean Light', hint: 'Premium light & blue' }
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

const STORAGE_KEY = 'afd-theme';
const DEFAULT_THEME: ThemeId = 'luxury-light';

/** Swatch preview for each theme (accent over canvas). */
function Swatch({ themeId }: { themeId: ThemeId }) {
  const palettes: Record<ThemeId, [string, string, string]> = {
    midnight: ['#050710', '#2563eb', '#60a5fa'],
    purple: ['#080414', '#9333ea', '#c084fc'],
    cyber: ['#02080c', '#22d3ee', '#e879f9'],
    gold: ['#090704', '#d4af37', '#f0c96a'],
    'luxury-light': ['#f6f8fc', '#2563eb', '#60a5fa']
  };
  const [bg, a, b] = palettes[themeId];
  return (
    <span
      className="relative block h-5 w-5 shrink-0 overflow-hidden rounded-full border border-white/20"
      style={{ background: bg }}
      aria-hidden="true"
    >
      <span className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: `linear-gradient(90deg, ${a}, ${b})` }} />
    </span>
  );
}

export default function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = (localStorage.getItem(STORAGE_KEY) as ThemeId | null) ?? DEFAULT_THEME;
    setTheme(saved);
  }, []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  function apply(next: ThemeId) {
    setTheme(next);
    localStorage.setItem(STORAGE_KEY, next);
    document.documentElement.dataset.theme = next;
    setOpen(false);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const canvas: Record<ThemeId, string> = {
        midnight: '#050710',
        purple: '#080414',
        cyber: '#02080c',
        gold: '#090704',
        'luxury-light': '#f6f8fc'
      };
      meta.setAttribute('content', canvas[next]);
    }
  }

  const current = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-xl border border-line bg-surface-2/60 transition-colors hover:border-brand-500/50 hover:bg-surface-2 ${
          compact ? 'p-2' : 'px-3 py-2'
        }`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Change color theme"
        title="Change color theme"
      >
        <Swatch themeId={theme} />
        {!compact && <span className="text-xs font-semibold text-n-600">{current.label}</span>}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          className={`text-n-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Themes"
          className="glass absolute right-0 z-50 mt-2 w-56 origin-top-right overflow-hidden rounded-2xl shadow-card-hover animate-fade-in"
        >
          <p className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-widest text-n-400">
            Appearance
          </p>
          {THEMES.map((t) => (
            <button
              key={t.id}
              role="option"
              aria-selected={t.id === theme}
              onClick={() => apply(t.id)}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                t.id === theme ? 'bg-brand-500/10' : 'hover:bg-slate-100/60'
              }`}
            >
              <Swatch themeId={t.id} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-n-800">{t.label}</span>
                <span className="block truncate text-[11px] text-n-400">{t.hint}</span>
              </span>
              {t.id === theme && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="text-brand-300" aria-hidden="true">
                  <path d="m5 13 4 4L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
