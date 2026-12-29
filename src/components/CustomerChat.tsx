'use client';

import { useCallback, useEffect, useRef, useState, FormEvent } from 'react';
import { Spinner, InlineError } from './ui';
import { timeAgo, formatDateTime } from '@/lib/format';

interface ChatAttachment {
  id: number;
  mime: string;
  size: number;
  name: string | null;
  at: string;
  paymentStatus: 'pending' | 'verified' | 'rejected';
  paymentReason: string | null;
  paymentDecidedAt: string | null;
  listingPublicId: string | null;
  listingTitle: string | null;
  listingPrice: number | null;
}

interface ChatMessage {
  id: number;
  sender_role: 'customer' | 'admin';
  sender_username: string;
  body: string;
  is_auto_reply: boolean;
  kind: 'sell_request' | 'buy_request' | null;
  created_at: string;
  read_at: string | null;
  attachment_id: number | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  attachment_name: string | null;
  attachment_at: string | null;
  payment_status: 'pending' | 'verified' | 'rejected' | null;
  payment_reason: string | null;
  payment_decided_at: string | null;
  listing_public_id: string | null;
  listing_title: string | null;
  listing_price: number | null;
}

export interface ChatPaymentInfo {
  jazzcash: string;
  easypaisa: string;
  holder: string;
}

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

function statusBadgeClass(status: string): string {
  if (status === 'verified') return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
  if (status === 'rejected') return 'bg-red-500/15 text-red-500 border-red-500/30';
  return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
}

function statusLabel(status: string): string {
  if (status === 'verified') return 'Payment Verified';
  if (status === 'rejected') return 'Payment Rejected';
  return 'Payment Pending Review';
}

function notificationBadge(kind: string): { label: string; className: string } {
  if (kind === 'buy_request') {
    return { label: 'BUY REQUEST', className: 'bg-sky-500/15 text-sky-500 border-sky-500/30' };
  }
  return { label: 'SELL REQUEST', className: 'bg-violet-500/15 text-violet-500 border-violet-500/30' };
}

/** Admin-managed payment details (from site settings — never hardcoded). */
function PaymentMethodsStrip({ info }: { info: ChatPaymentInfo }) {
  return (
    <div className="border-b border-emerald-500/20 bg-emerald-500/8 px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
        <span className="flex items-center gap-1.5 font-bold text-emerald-500">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <path d="M2 10h20" />
          </svg>
          Pay via
        </span>
        {info.jazzcash && (
          <span className="text-slate-500">
            JazzCash: <span className="font-mono font-bold text-slate-800">{info.jazzcash}</span>
          </span>
        )}
        {info.easypaisa && (
          <span className="text-slate-500">
            EasyPaisa: <span className="font-mono font-bold text-slate-800">{info.easypaisa}</span>
          </span>
        )}
        {info.holder && (
          <span className="text-slate-500">
            Holder: <span className="font-bold text-slate-800">{info.holder}</span>
          </span>
        )}
        <span className="ml-auto hidden text-[11px] text-slate-400 sm:block">
          Send your payment screenshot here after paying
        </span>
      </div>
    </div>
  );
}

export default function CustomerChat({
  username,
  paymentInfo
}: {
  username: string;
  paymentInfo: ChatPaymentInfo | null;
}) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [adminOnline, setAdminOnline] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastIdRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  /* ---- attachment preview / upload state ---- */
  const [preview, setPreview] = useState<{ dataUrl: string; file: File } | null>(null);
  const [caption, setCaption] = useState('');
  const [listingRef, setListingRef] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback((smooth = true) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
  }, []);

  const poll = useCallback(async (initial = false) => {
    try {
      const after = initial ? 0 : lastIdRef.current;
      const res = await fetch(`/api/chat/messages?after=${after}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        setAdminOnline(data.adminOnline);
        const incoming: ChatMessage[] = data.messages;
        if (initial) {
          setMessages(incoming);
          lastIdRef.current = incoming.length > 0 ? incoming[incoming.length - 1].id : 0;
          requestAnimationFrame(() => scrollToBottom(false));
        } else if (incoming.length > 0) {
          setMessages((prev) => {
            const base = prev ?? [];
            const maxId = base.length > 0 ? base[base.length - 1].id : 0;
            const filtered = incoming.filter((m) => m.id > maxId);
            // Refresh verification state of already-visible attachments too
            const decided = incoming.filter((m) => m.attachment_id !== null);
            const merged = base.map((m) => {
              if (m.attachment_id === null) return m;
              const upd = decided.find((d) => d.attachment_id === m.attachment_id);
              return upd
                ? { ...m, payment_status: upd.payment_status, payment_reason: upd.payment_reason, payment_decided_at: upd.payment_decided_at }
                : m;
            });
            return [...merged, ...filtered];
          });
          lastIdRef.current = Math.max(lastIdRef.current, ...incoming.map((m) => m.id));
          requestAnimationFrame(() => scrollToBottom());
        }
      } else {
        setError(data.error ?? 'Failed to load messages');
      }
    } catch {
      /* transient network error — next poll will retry */
    }
  }, [scrollToBottom]);

  useEffect(() => {
    poll(true);
    const timer = setInterval(() => poll(false), 4000);
    return () => clearInterval(timer);
  }, [poll]);

  /* ---- pick + preview a screenshot ---- */
  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError('Only JPG, JPEG, PNG or WebP screenshots are allowed');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Screenshot exceeds the 5 MB size limit');
      return;
    }
    if (file.size < 1024) {
      setError('That file looks empty or corrupted');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCaption('');
      setListingRef('');
      setError(null);
      setPreview({ dataUrl: String(reader.result), file });
    };
    reader.readAsDataURL(file);
  }

  /* ---- upload with progress via XHR (fetch has no upload events) ---- */
  function uploadScreenshot(e: FormEvent) {
    e.preventDefault();
    if (!preview || uploading) return;
    setUploading(true);
    setProgress(0);
    setError(null);

    const fd = new FormData();
    fd.append('image', preview.file);
    if (caption.trim()) fd.append('body', caption.trim());
    if (listingRef.trim()) fd.append('listingRef', listingRef.trim());

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/chat/messages');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = async () => {
      let data: { ok?: boolean; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* fall through to generic error */
      }
      if (xhr.status === 200 && data.ok) {
        setPreview(null);
        await poll(false);
      } else {
        setError(data.error ?? `Upload failed (${xhr.status}). Please try again.`);
      }
      setUploading(false);
    };
    xhr.onerror = () => {
      setError('Network error during upload. Please try again.');
      setUploading(false);
    };
    xhr.send(fd);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = input.trim();
    if (!body || sending) return;

    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body })
      });
      const data = await res.json();
      if (data.ok) {
        setInput('');
        await poll(false); // immediately fetch own message + possible auto-reply
      } else {
        setError(data.error ?? 'Could not send the message');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSending(false);
    }
  }

  const attachmentUrl = (id: number) => `/api/chat/attachments/${id}`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-card">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-brand-600 to-brand-700 px-5 py-4 text-white">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-surface/15 text-sm font-black">
            A
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-brand-700 ${
                adminOnline ? 'bg-emerald-400' : 'bg-slate-400'
              }`}
            />
          </span>
          <div className="flex-1">
            <div className="text-sm font-bold">ADNAN FF DEALER — Admin</div>
            <div className="flex items-center gap-1.5 text-xs text-white/80">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  adminOnline ? 'animate-pulse-soft bg-emerald-400' : 'bg-slate-300'
                }`}
              />
              {adminOnline ? 'Online — replies in minutes' : 'Offline — messages are received and answered when back'}
            </div>
          </div>
          <span className="hidden rounded-full bg-surface/10 px-3 py-1.5 text-xs font-semibold sm:block">
            You: {username}
          </span>
        </div>

        {/* Payment methods — admin-managed site settings, shown to signed-in customers */}
        {paymentInfo && <PaymentMethodsStrip info={paymentInfo} />}

        {/* Messages */}
        <div className="h-[440px] space-y-3 overflow-y-auto bg-slate-50/60 px-4 py-4 sm:h-[520px]">
          {messages === null ? (
            <div className="flex h-full items-center justify-center">
              <Spinner className="text-brand-600" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
                </svg>
              </span>
              <h3 className="mt-3 text-sm font-bold text-slate-700">No messages yet</h3>
              <p className="mt-1 max-w-xs text-xs text-slate-400">
                Say hello! Ask about any listing, negotiate a deal, or send a payment screenshot after your transaction.
              </p>
            </div>
          ) : (
            messages.map((m) => {
              if (m.kind) {
                const badge = notificationBadge(m.kind);
                return (
                  <div key={m.id} className="bubble-system" title={formatDateTime(m.created_at)}>
                    <span
                      className={`mb-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${badge.className}`}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 2 11 13" />
                        <path d="m22 2-7 20-4-9-9-4Z" />
                      </svg>
                      {badge.label}
                    </span>
                    <div className="whitespace-pre-wrap break-words text-left">{m.body}</div>
                    <span className="mt-1 block text-[10px] font-semibold text-slate-400">
                      {timeAgo(m.created_at)}
                    </span>
                  </div>
                );
              }
              if (m.is_auto_reply) {
                return (
                  <div key={m.id} className="bubble-system" title={formatDateTime(m.created_at)}>
                    {m.body}
                    <span className="mt-0.5 block text-[10px] font-semibold text-amber-500">
                      {timeAgo(m.created_at)}
                    </span>
                  </div>
                );
              }
              const mine = m.sender_role === 'customer';
              const hasImage = m.attachment_id !== null;
              return (
                <div key={m.id} className="animate-fade-in">
                  <div className={mine ? 'bubble-mine' : 'bubble-them'}>
                    {hasImage && (
                      <button
                        type="button"
                        onClick={() => setLightbox(m.attachment_id)}
                        className="group mb-2 block overflow-hidden rounded-xl border border-white/15 bg-black/5"
                        aria-label="Open payment screenshot"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={attachmentUrl(m.attachment_id!)}
                          alt="Payment transaction screenshot"
                          className="max-h-56 w-auto max-w-full object-contain transition-transform group-hover:scale-[1.02]"
                          loading="lazy"
                        />
                      </button>
                    )}
                    {m.body && <div className="whitespace-pre-wrap break-words">{m.body}</div>}

                    {hasImage && m.payment_status && (
                      <div className="mt-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusBadgeClass(m.payment_status)}`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {statusLabel(m.payment_status)}
                        </span>
                        {m.payment_status === 'rejected' && m.payment_reason && (
                          <div className="mt-1.5 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-500">
                            <span className="font-semibold">Admin reason:</span> {m.payment_reason}
                          </div>
                        )}
                        {m.payment_status === 'verified' && m.payment_decided_at && (
                          <div className="mt-1 text-[10px] text-slate-400">
                            Verified {timeAgo(m.payment_decided_at)}
                          </div>
                        )}
                      </div>
                    )}

                    {hasImage && m.listing_public_id && (
                      <div className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-lg bg-black/10 px-2 py-1 text-[10px] font-semibold">
                        <span className="truncate">
                          {m.listing_public_id} — {m.listing_title}
                        </span>
                        {m.listing_price !== null && (
                          <span className="shrink-0 text-slate-500">PKR {m.listing_price.toLocaleString()}</span>
                        )}
                      </div>
                    )}

                    <span
                      className={`mt-1 block text-right text-[10px] ${
                        mine ? 'text-brand-200' : 'text-slate-400'
                      }`}
                    >
                      {timeAgo(m.created_at)}
                      {mine && (m.read_at ? ' • Read' : ' • Sent')}
                    </span>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <form onSubmit={send} className="border-t border-slate-100 bg-surface p-3">
          <InlineError message={error} />
          <div className="mt-1 flex gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={pickFile}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-all hover:border-brand-500 hover:text-brand-600 disabled:opacity-50"
              aria-label="Attach payment screenshot"
              title="Attach payment screenshot (JPG, PNG, WebP — max 5 MB)"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={2000}
              placeholder={adminOnline ? 'Type your message…' : 'Admin is offline — your message will be received'}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
            <button
              type="submit"
              disabled={sending || input.trim().length === 0}
              className="flex items-center justify-center rounded-xl bg-brand-600 px-5 text-white shadow-md transition-all hover:bg-brand-700 disabled:opacity-50"
              aria-label="Send message"
            >
              {sending ? (
                <Spinner />
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
              )}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Never share passwords, OTP codes or recovery codes in chat — admin will never ask for them.
          </p>
        </form>
      </div>

      {/* ---- Screenshot preview + upload modal ---- */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Payment screenshot preview">
          <div className="animate-fade-in-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-black text-slate-900">Send payment screenshot</h3>
              <button
                onClick={() => !uploading && setPreview(null)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-700"
                aria-label="Close preview"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              <div className="flex items-center justify-center rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview.dataUrl} alt="Payment screenshot preview" className="max-h-72 max-w-full rounded-lg object-contain" />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="truncate">{preview.file.name || 'screenshot'}</span>
                <span>{(preview.file.size / 1024 / 1024).toFixed(2)} MB</span>
              </div>

              <div>
                <label htmlFor="pp-caption" className="mb-1 block text-xs font-bold text-slate-600">
                  Message (optional)
                </label>
                <input
                  id="pp-caption"
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={2000}
                  placeholder="e.g. Paid for Heroic account via JazzCash"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
              </div>

              <div>
                <label htmlFor="pp-listing" className="mb-1 block text-xs font-bold text-slate-600">
                  Related listing ID (optional)
                </label>
                <input
                  id="pp-listing"
                  type="text"
                  value={listingRef}
                  onChange={(e) => setListingRef(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. FF-A7X3K9"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm uppercase outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Find it on the listing page — helps the admin match your payment to the deal.
                </p>
              </div>

              {uploading && (
                <div>
                  <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                    <span>Uploading…</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 transition-all duration-200"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-600">
                <span className="font-bold">Security note:</span> share only your transaction receipt. The admin will
                <span className="font-bold"> never</span> ask for bank passwords, OTPs, account passwords or recovery
                codes. Upload does not confirm payment — it goes to the admin for manual verification.
              </div>
            </div>

            <div className="flex gap-2 border-t border-slate-100 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setPreview(null)}
                disabled={uploading}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={uploadScreenshot}
                disabled={uploading}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-brand-700 disabled:opacity-60"
              >
                {uploading ? (
                  <>
                    <Spinner /> {progress}%
                  </>
                ) : (
                  'Send screenshot'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Lightbox ---- */}
      {lightbox !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Payment screenshot full view"
          onClick={() => setLightbox(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attachmentUrl(lightbox)}
            alt="Payment transaction screenshot full view"
            className="max-h-[90vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
          <button
            onClick={() => setLightbox(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20"
            aria-label="Close full view"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
