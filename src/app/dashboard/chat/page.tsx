'use client';

import { useCallback, useEffect, useRef, useState, FormEvent } from 'react';
import { Spinner, InlineError } from '@/components/ui';
import { timeAgo, formatDateTime, isRecentlyActive } from '@/lib/format';

interface Thread {
  customerId: number;
  username: string;
  email: string;
  isBanned: boolean;
  lastActiveAt: string | null;
  unreadCount: number;
  lastMessage: { body: string; fromAdmin: boolean; at: string };
}

interface Msg {
  id: number;
  sender_role: 'customer' | 'admin';
  body: string;
  is_auto_reply: boolean;
  created_at: string;
  read_at: string | null;
  sender_username?: string;
}

export default function AdminChatPage() {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [customerOnline, setCustomerOnline] = useState(false);
  const [adminOnline, setAdminOnline] = useState(false);
  const [threadFilter, setThreadFilter] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastIdRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback((smooth = true) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
  }, []);

  /* ---- inbox list polling (5s) ---- */
  const loadThreads = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/threads', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        const list: Thread[] = data.threads;
        setThreads(list);
        if (activeId === null && list.length > 0) {
          setActiveId(list[0].customerId);
        }
      } else {
        setError(data.error);
      }
    } catch {
      /* transient */
    }
  }, [activeId]);

  useEffect(() => {
    loadThreads();
    const t = setInterval(loadThreads, 5000);
    return () => clearInterval(t);
  }, [loadThreads]);

  /* ---- messages polling (4s) ---- */
  const loadMessages = useCallback(
    async (customerId: number, initial = false) => {
      try {
        const after = initial ? 0 : lastIdRef.current;
        const res = await fetch(`/api/chat/messages?customerId=${customerId}&after=${after}`, {
          cache: 'no-store'
        });
        const data = await res.json();
        if (data.ok) {
          setCustomerOnline(isRecentlyActive(data.customer.lastActiveAt));
          setAdminOnline(data.adminOnline);
          const incoming: Msg[] = data.messages;
          if (initial) {
            setMessages(incoming);
            lastIdRef.current = incoming.length > 0 ? incoming[incoming.length - 1].id : 0;
            requestAnimationFrame(() => scrollToBottom(false));
          } else if (incoming.length > 0) {
            setMessages((prev) => {
              const maxId = prev.length > 0 ? prev[prev.length - 1].id : 0;
              return [...prev, ...incoming.filter((m) => m.id > maxId)];
            });
            lastIdRef.current = Math.max(lastIdRef.current, ...incoming.map((m) => m.id));
            requestAnimationFrame(() => scrollToBottom());
            loadThreads(); // refresh unread badges
          }
        }
      } catch {
        /* transient */
      }
    },
    [scrollToBottom, loadThreads]
  );

  useEffect(() => {
    if (activeId === null) return;
    setMessages([]);
    lastIdRef.current = 0;
    loadMessages(activeId, true);
    const t = setInterval(() => loadMessages(activeId), 4000);
    return () => clearInterval(t);
  }, [activeId, loadMessages]);

  /* ---- online toggle ---- */
  async function toggleOnline() {
    try {
      const res = await fetch('/api/chat/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online: !adminOnline })
      });
      const data = await res.json();
      if (data.ok) setAdminOnline(data.online);
    } catch {
      setError('Could not toggle online status');
    }
  }

  /* ---- send reply ---- */
  async function send(e: FormEvent) {
    e.preventDefault();
    const body = input.trim();
    if (!body || sending || activeId === null) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, customerId: activeId })
      });
      const data = await res.json();
      if (data.ok) {
        setInput('');
        await loadMessages(activeId);
        await loadThreads();
      } else {
        setError(data.error ?? 'Could not send reply');
      }
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  const activeThread = threads?.find((t) => t.customerId === activeId) ?? null;
  const filteredThreads =
    threads?.filter(
      (t) =>
        threadFilter.trim().length === 0 ||
        t.username.toLowerCase().includes(threadFilter.toLowerCase()) ||
        t.email.toLowerCase().includes(threadFilter.toLowerCase())
    ) ?? null;

  return (
    <div className="animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Chat inbox</h1>
          <p className="mt-1 text-sm text-slate-500">
            Customer conversations in real time. Toggle your availability below.
          </p>
        </div>
        <button
          onClick={toggleOnline}
          className={`flex items-center gap-2.5 rounded-xl px-5 py-3 text-sm font-bold shadow-md transition-all ${
            adminOnline
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-600 text-white hover:bg-slate-700'
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${adminOnline ? 'animate-pulse-soft bg-emerald-300' : 'bg-slate-300'}`}
          />
          {adminOnline ? 'You are Online' : 'You are Offline'}
          <span className="rounded bg-surface/20 px-2 py-0.5 text-[10px] uppercase tracking-wide">
            {adminOnline ? 'Set offline' : 'Set online'}
          </span>
        </button>
      </div>

      <InlineError message={error} />

      <div className="mt-5 grid overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-card lg:grid-cols-[320px_1fr]">
        {/* Threads list */}
        <div className="border-b border-slate-100 lg:border-b-0 lg:border-r">
          <div className="p-3">
            <input
              type="search"
              value={threadFilter}
              onChange={(e) => setThreadFilter(e.target.value)}
              placeholder="Search customers…"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div className="max-h-[560px] divide-y divide-slate-50 overflow-y-auto">
            {filteredThreads === null ? (
              <div className="flex justify-center py-10">
                <Spinner className="text-brand-600" />
              </div>
            ) : filteredThreads.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-400">
                No conversations yet. Customer messages will appear here.
              </p>
            ) : (
              filteredThreads.map((t) => (
                <button
                  key={t.customerId}
                  onClick={() => setActiveId(t.customerId)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                    activeId === t.customerId ? 'bg-brand-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-sm font-black text-white">
                    {t.username.charAt(0).toUpperCase()}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
                        isRecentlyActive(t.lastActiveAt) ? 'bg-emerald-500/120' : 'bg-slate-300'
                      }`}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-slate-800">{t.username}</span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {timeAgo(t.lastMessage.at)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-slate-400">
                        {t.lastMessage.fromAdmin ? 'You: ' : ''}
                        {t.lastMessage.body}
                      </span>
                      {t.unreadCount > 0 && (
                        <span className="shrink-0 rounded-full bg-red-500/120 px-2 py-0.5 text-[10px] font-bold text-white">
                          {t.unreadCount}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Conversation */}
        <div className="flex min-h-[560px] flex-col">
          {activeThread ? (
            <>
              <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-sm font-black text-white">
                  {activeThread.username.charAt(0).toUpperCase()}
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900">{activeThread.username}</div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        customerOnline ? 'bg-emerald-500/120' : 'bg-slate-300'
                      }`}
                    />
                    {customerOnline ? 'Online now' : 'Offline'} · {activeThread.email}
                    {activeThread.isBanned && (
                      <span className="rounded bg-red-500/12 px-1.5 py-0.5 text-[10px] font-bold text-red-400">
                        BANNED
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-4 py-4">
                {messages.map((m) => {
                  if (m.is_auto_reply) {
                    return (
                      <div key={m.id} className="bubble-system" title={formatDateTime(m.created_at)}>
                        {m.body}
                      </div>
                    );
                  }
                  const mine = m.sender_role === 'admin';
                  return (
                    <div key={m.id} className={mine ? 'bubble-mine' : 'bubble-them'}>
                      {m.body}
                      <span
                        className={`mt-1 block text-right text-[10px] ${
                          mine ? 'text-brand-200' : 'text-slate-400'
                        }`}
                      >
                        {timeAgo(m.created_at)}
                      </span>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={send} className="flex gap-2 border-t border-slate-100 p-3">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={2000}
                  placeholder={`Reply to ${activeThread.username}…`}
                  className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
                <button
                  type="submit"
                  disabled={sending || input.trim().length === 0}
                  className="flex items-center justify-center rounded-xl bg-brand-600 px-5 text-white shadow-md transition-colors hover:bg-brand-700 disabled:opacity-50"
                  aria-label="Send reply"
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
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
                </svg>
              </span>
              <h3 className="mt-3 text-sm font-bold text-slate-700">No conversation selected</h3>
              <p className="mt-1 max-w-xs text-xs text-slate-400">
                Select a customer from the inbox to read and reply to their messages.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
