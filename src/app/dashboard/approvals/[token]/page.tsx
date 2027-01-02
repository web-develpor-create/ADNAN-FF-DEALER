import crypto from 'node:crypto';
import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { formatPKR, formatDateTime } from '@/lib/format';
import { METHOD_LABEL } from '@/lib/format';
import ApprovalActions from '@/components/ApprovalActions';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Secure Deposit Approval' };

interface Props {
  params: Promise<{ token: string }>;
}

/**
 * SECURE ADMIN APPROVAL PAGE — the target of the WhatsApp review link.
 *
 * Authorization chain:
 *  1. An authenticated ADMIN SESSION is mandatory. The link/token alone
 *     authorizes nothing (a signed-out admin is sent to login first).
 *  2. The single-use token must exist, be unexpired and unused. It is
 *     consumed atomically by the decision API call — replay impossible.
 *  3. Approval additionally requires the explicit "payment actually
 *     received" confirmation checkbox in ApprovalActions.
 */
export default async function ApprovalPage({ params }: Props) {
  const { token } = await params;

  const user = await getSessionUser();
  if (!user) redirect(`/login?next=/dashboard/approvals/${encodeURIComponent(token)}`);
  if (user.role !== 'admin') redirect('/dashboard');

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const tokenRow = await query<{ id: number; deposit_id: number; expires_at: Date; used_at: Date | null }>(
    'SELECT id, deposit_id, expires_at, used_at FROM admin_approval_tokens WHERE token_hash = $1 LIMIT 1',
    [tokenHash]
  );

  if (tokenRow.rows.length === 0) {
    return <ApprovalState title="Invalid review link" body="This approval link does not exist. Decide the deposit from Admin Dashboard > Wallet & Payments instead." />;
  }
  const t = tokenRow.rows[0];
  if (t.used_at) {
    return <ApprovalState title="Link already used" body="This review link is single-use and has already been consumed. The deposit can be reviewed in Admin Dashboard > Wallet & Payments." />;
  }
  if (new Date(t.expires_at).getTime() < Date.now()) {
    return <ApprovalState title="Link expired" body="This review link has expired (links are valid for 30 minutes). Decide the deposit from Admin Dashboard > Wallet & Payments instead." />;
  }

  const deposits = await query<{
    id: number;
    user_id: number;
    username: string;
    email: string;
    request_code: string | null;
    amount: number;
    method: string;
    sender_name: string | null;
    sender_ref: string;
    status: string;
    ai_risk_level: string | null;
    ai_confidence: number | null;
    ai_report: { engine?: string; mismatches?: { field: string; severity: string; detail: string }[]; fraudRiskIndicators?: { code: string; severity: string; detail: string }[] } | null;
    has_screenshot: boolean;
  }>(
    `SELECT t.id, t.user_id, u.username, u.email, t.request_code, t.amount, t.method,
            t.sender_name, t.sender_ref, t.status, t.ai_risk_level, t.ai_confidence,
            t.ai_report, (t.screenshot_id IS NOT NULL) AS has_screenshot
     FROM wallet_topups t JOIN users u ON u.id = t.user_id
     WHERE t.id = $1 LIMIT 1`,
    [t.deposit_id]
  );

  const d = deposits.rows[0];
  if (!d) return <ApprovalState title="Deposit not found" body="The linked deposit request no longer exists." />;
  if (d.status !== 'pending') {
    return (
      <ApprovalState
        title={`Deposit already ${d.status}`}
        body={`${d.request_code ?? `#${d.id}`} was already decided. No further action is possible — tokens are single-use and deposits are decided exactly once.`}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <p className="text-xs font-black uppercase tracking-widest text-brand-600">
        Secure deposit approval · link valid until {formatDateTime(t.expires_at)}
      </p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
        Deposit {d.request_code ?? `#${d.id}`} — {formatPKR(d.amount)}
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Verify this payment against your REAL receiving account before approving. The screenshot and
        the AI report are evidence only — they never confirm money receipt by themselves.
      </p>

      <div className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-card">
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label="Deposit request ID" value={d.request_code ?? `#${d.id}`} mono />
          <Field label="Requested amount" value={formatPKR(d.amount)} />
          <Field label="Payment method" value={METHOD_LABEL[d.method] ?? d.method} />
          <Field label="Customer" value={`@${d.username} (#${d.user_id})`} />
          <Field label="Registered email" value={d.email} />
          <Field label="Sender name" value={d.sender_name ?? '—'} />
          <Field label="Transaction reference" value={d.sender_ref} mono />
          <Field
            label="AI verification"
            value={
              d.ai_risk_level
                ? `risk ${d.ai_risk_level}${d.ai_confidence != null ? ` · confidence ${d.ai_confidence}%` : ''}${d.ai_report?.engine ? ` · ${d.ai_report.engine}` : ''}`
                : 'no AI report'
            }
          />
        </dl>

        {(d.ai_report?.mismatches?.length || d.ai_report?.fraudRiskIndicators?.length) ? (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-500/8 p-3 text-xs text-slate-700">
            <p className="font-black uppercase tracking-wider text-amber-600">AI pre-check findings</p>
            <ul className="mt-1.5 list-inside space-y-1">
              {d.ai_report?.mismatches?.map((m, i) => (
                <li key={`m${i}`}>
                  <span className="font-bold uppercase">{m.field}</span> — {m.detail}
                </li>
              ))}
              {d.ai_report?.fraudRiskIndicators?.map((f, i) => (
                <li key={`f${i}`}>
                  <span className="font-bold uppercase">{f.code}</span> — {f.detail}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-4 rounded-xl bg-emerald-500/8 p-3 text-xs font-semibold text-emerald-600">
            AI pre-check found no mismatches or fraud indicators — still verify against the receiving account.
          </p>
        )}

        {d.has_screenshot && (
          <div className="mt-4">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              Original payment evidence (admin-only)
            </p>
            <div className="rounded-xl border border-slate-200 bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/admin/wallet/deposits/${d.id}/screenshot`}
                alt="Deposit payment evidence"
                className="max-h-[460px] w-full rounded-lg object-contain"
              />
            </div>
          </div>
        )}

        <ApprovalActions
          depositId={d.id}
          token={token}
          amountLabel={formatPKR(d.amount)}
          requestCode={d.request_code ?? `#${d.id}`}
        />
      </div>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</dt>
      <dd className={`mt-0.5 text-sm font-bold text-slate-800 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

function ApprovalState({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto max-w-xl animate-fade-in rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
      <h1 className="text-xl font-extrabold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-500">{body}</p>
      <a href="/dashboard/wallet/admin" className="mt-5 inline-block rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700">
        Open Wallet & Payments
      </a>
    </div>
  );
}
