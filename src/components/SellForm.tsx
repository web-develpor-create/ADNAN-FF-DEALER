'use client';

import { useRef, useState, DragEvent, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner, InlineError } from './ui';
import { compressImage } from '@/lib/client-images';
import { RANKS } from '@/lib/validation';

interface PendingImage {
  file: File;
  previewUrl: string;
  sizeKB: number;
}

const MAX_IMAGES = 6;
const MAX_SIZE_KB = 4096; // matches server-side 4 MB limit

export default function SellForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const [listingType, setListingType] = useState<'sell' | 'buy'>('sell');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [level, setLevel] = useState('');
  const [rank, setRank] = useState<string>('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedId, setPublishedId] = useState<string | null>(null);

  async function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    setError(null);
    const incoming = Array.from(fileList);
    if (images.length + incoming.length > MAX_IMAGES) {
      setError(`You can upload up to ${MAX_IMAGES} screenshots`);
      return;
    }
    for (const raw of incoming) {
      try {
        const compressed = await compressImage(raw);
        if (compressed.size > MAX_SIZE_KB * 1024) {
          setError(`"${raw.name}" is larger than 4 MB even after compression. Please use a smaller screenshot.`);
          continue;
        }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(raw.type)) {
          setError(`"${raw.name}" is not a JPG, PNG or WebP image.`);
          continue;
        }
        setImages((prev) => [
          ...prev,
          { file: compressed, previewUrl: URL.createObjectURL(compressed), sizeKB: Math.round(compressed.size / 1024) }
        ]);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read one of the images');
      }
    }
  }

  function removeImage(index: number) {
    setImages((prev) => {
      const copy = [...prev];
      URL.revokeObjectURL(copy[index].previewUrl);
      copy.splice(index, 1);
      return copy;
    });
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (images.length === 0) {
      setError('Please upload at least one screenshot of the account');
      return;
    }

    setLoading(true);
    try {
      const form = new FormData();
      form.set('listing_type', listingType);
      form.set('title', title);
      form.set('price', price);
      form.set('account_level', level);
      form.set('rank', rank);
      form.set('description', description);
      for (const img of images) {
        form.append('images', img.file, img.file.name);
      }

      const res = await fetch('/api/listings', { method: 'POST', body: form });
      const data = await res.json();
      if (data.ok) {
        setPublishedId(data.listing.public_id);
        // Clean up previews
        images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
      } else {
        setError(data.error ?? 'Submission failed. Please try again.');
      }
    } catch {
      setError('Network error while uploading. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  /* ---------- Success state ---------- */
  if (publishedId) {
    return (
      <div className="mt-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/12 p-8 text-center shadow-card animate-fade-in-up">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </span>
        <h2 className="mt-4 text-2xl font-black tracking-tight text-emerald-300">
          Listing published successfully!
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-emerald-400">
          Your Free Fire ID is now live and visible to all visitors. Its unique
          listing ID is <span className="font-mono font-bold">{publishedId}</span>.
          Interested buyers will contact you through the private admin chat.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a
            href={`/listings/${publishedId}`}
            className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-lg transition-all hover:bg-emerald-700"
          >
            View my listing
          </a>
          <button
            onClick={() => {
              setPublishedId(null);
              setTitle('');
              setPrice('');
              setLevel('');
              setRank('');
              setDescription('');
              setImages([]);
            }}
            className="rounded-xl border border-emerald-300 px-6 py-3 text-sm font-bold text-emerald-400 transition-colors hover:bg-emerald-500/20"
          >
            Submit another ID
          </button>
          <button
            onClick={() => router.push('/listings')}
            className="rounded-xl px-6 py-3 text-sm font-bold text-emerald-400 underline-offset-2 hover:underline"
          >
            Browse marketplace
          </button>
        </div>
      </div>
    );
  }

  /* ---------- Form ---------- */
  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-5">
      {/* Listing type */}
      <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Listing type
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {(
            [
              { value: 'sell', label: 'I want to SELL an ID', hint: 'Offer your account for sale', accent: 'emerald' },
              { value: 'buy', label: 'I want to BUY an ID', hint: 'Post what you are looking for', accent: 'amber' }
            ] as const
          ).map((option) => (
            <button
              type="button"
              key={option.value}
              onClick={() => setListingType(option.value)}
              className={`rounded-xl border-2 p-4 text-left transition-all ${
                listingType === option.value
                  ? option.value === 'sell'
                    ? 'border-emerald-500 bg-emerald-500/12'
                    : 'border-amber-500 bg-amber-500/12'
                  : 'border-slate-200 bg-surface hover:border-slate-300'
              }`}
            >
              <span className="block text-sm font-bold text-slate-900">{option.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{option.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Account details */}
      <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Account details
        </h2>

        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
              Account title <span className="text-red-500">*</span>
            </span>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Mythic Level 62 — 3 rare bundles, Evo AK47"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
            <span className="mt-1 block text-xs text-slate-400">8–120 characters</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                Price (PKR) <span className="text-red-500">*</span>
              </span>
              <input
                type="number"
                required
                min={100}
                max={5000000}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="15000"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                Account level <span className="text-red-500">*</span>
              </span>
              <input
                type="number"
                required
                min={1}
                max={200}
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                placeholder="60"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                Rank <span className="text-red-500">*</span>
              </span>
              <select
                required
                value={rank}
                onChange={(e) => setRank(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              >
                <option value="" disabled>
                  Select rank
                </option>
                {RANKS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
              Description <span className="text-red-500">*</span>
            </span>
            <textarea
              required
              rows={5}
              maxLength={3000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the account: bundles, characters, gun skins, pets, diamonds, email access status…"
              className="w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
            <span className="mt-1 block text-xs text-slate-400">
              20–3000 characters. Never include passwords or OTP codes here.
            </span>
          </label>
        </div>
      </div>

      {/* Screenshots uploader */}
      <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Screenshots <span className="text-red-500">*</span>
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Upload 1–{MAX_IMAGES} real screenshots (JPG, PNG or WebP, up to 4 MB each). Images are
          compressed automatically before upload.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-4 cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
            dragOver
              ? 'border-brand-500 bg-brand-50'
              : 'border-slate-200 bg-slate-50/60 hover:border-brand-300 hover:bg-brand-50/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
            </svg>
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-700">
            Click to select screenshots or drag &amp; drop
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {images.length}/{MAX_IMAGES} uploaded
          </p>
        </div>

        {images.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {images.map((img, i) => (
              <div
                key={img.previewUrl}
                className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 animate-fade-in"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.previewUrl} alt={`Screenshot ${i + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  aria-label={`Remove screenshot ${i + 1}`}
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/70 text-white opacity-0 transition-all hover:bg-red-600 group-hover:opacity-100"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
                <span className="absolute bottom-1.5 left-1.5 rounded-md bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {img.sizeKB} KB
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <InlineError message={error} />

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-4 text-base font-bold text-white shadow-xl transition-all hover:bg-brand-700 hover:shadow-2xl disabled:opacity-60"
      >
        {loading && <Spinner className="h-5 w-5" />}
        {loading ? 'Uploading & publishing…' : 'Publish listing now'}
      </button>
      <p className="text-center text-xs text-slate-400">
        By submitting you confirm the screenshots are real and you own this account.
      </p>
    </form>
  );
}
