'use client';

import { useCallback, useEffect, useRef, useState, FormEvent } from 'react';
import { Spinner, InlineError } from './ui';
import { timeAgo, formatDateTime } from '@/lib/format';

interface ChatMessage {
  id: number;
  sender_role: 'customer' | 'admin';
  sender_username: string;
  body: string;
  is_auto_reply: boolean;
  created_at: string;
  read_at: string | null;
}

export default function CustomerChat({ username }: { username: string }) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [adminOnline, setAdminOnline] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastIdRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);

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
            return [...base, ...filtered];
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
                Say hello! Ask about any listing, negotiate a deal, or get help with a safe account transfer.
              </p>
            </div>
          ) : (
            messages.map((m) => {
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
              return (
                <div key={m.id} className="animate-fade-in">
                  <div className={mine ? 'bubble-mine' : 'bubble-them'}>
                    {m.body}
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
            Never share passwords or OTP codes in chat — admin will never ask for them.
          </p>
        </form>
      </div>
    </div>
  );
}
