'use client';

import { useCallback, useEffect, useState } from 'react';

export default function Gallery({ imageIds, title }: { imageIds: number[]; title: string }) {
  const [active, setActive] = useState(0);
  const [lightbox, setLightbox] = useState(false);

  const prev = useCallback(
    () => setActive((i) => (i === 0 ? imageIds.length - 1 : i - 1)),
    [imageIds.length]
  );
  const next = useCallback(
    () => setActive((i) => (i === imageIds.length - 1 ? 0 : i + 1)),
    [imageIds.length]
  );

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(false);
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, prev, next]);

  if (imageIds.length === 0) {
    return (
      <div className="flex aspect-[16/10] w-full items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        No screenshots provided
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {/* Main image */}
      <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-slate-100 bg-slate-100 shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/images/${imageIds[active]}`}
          alt={`${title} — screenshot ${active + 1}`}
          className="h-full w-full cursor-zoom-in object-cover"
          onClick={() => setLightbox(true)}
        />

        {imageIds.length > 1 && (
          <>
            <button
              onClick={prev}
              aria-label="Previous screenshot"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-surface/90 p-2 text-slate-700 opacity-0 shadow-lg transition-all hover:bg-surface group-hover:opacity-100"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              onClick={next}
              aria-label="Next screenshot"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-surface/90 p-2 text-slate-700 opacity-0 shadow-lg transition-all hover:bg-surface group-hover:opacity-100"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </>
        )}

        <span className="absolute bottom-3 right-3 rounded-full bg-slate-900/70 px-3 py-1 text-xs font-semibold text-white">
          {active + 1} / {imageIds.length}
        </span>
        <button
          onClick={() => setLightbox(true)}
          aria-label="Open fullscreen"
          className="absolute bottom-3 left-3 rounded-full bg-slate-900/70 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-slate-900"
        >
          View fullscreen
        </button>
      </div>

      {/* Thumbnails */}
      {imageIds.length > 1 && (
        <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-8">
          {imageIds.map((id, i) => (
            <button
              key={id}
              onClick={() => setActive(i)}
              aria-label={`Screenshot ${i + 1}`}
              className={`aspect-square overflow-hidden rounded-lg border-2 transition-all ${
                i === active
                  ? 'border-brand-600 shadow-md'
                  : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/images/${id}`}
                alt={`${title} — thumbnail ${i + 1}`}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 animate-fade-in"
          onClick={() => setLightbox(false)}
        >
          <button
            aria-label="Close fullscreen"
            className="absolute right-4 top-4 rounded-full bg-surface/10 p-2.5 text-white transition-colors hover:bg-surface/20"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>

          {imageIds.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  prev();
                }}
                aria-label="Previous screenshot"
                className="absolute left-4 rounded-full bg-surface/10 p-3 text-white transition-colors hover:bg-surface/20"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  next();
                }}
                aria-label="Next screenshot"
                className="absolute right-4 rounded-full bg-surface/10 p-3 text-white transition-colors hover:bg-surface/20"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/images/${imageIds[active]}`}
            alt={`${title} — fullscreen screenshot ${active + 1}`}
            className="max-h-[88vh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
