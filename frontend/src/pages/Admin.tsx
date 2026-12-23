import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { ArrowDownTrayIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import {
  adminAPI,
  type AdminAuditEntry,
  type AdminLimitUse,
  type AdminOrg,
  type AdminOrgDetail,
  type AdminOverview,
  type AdminProject,
  type AdminSignup,
  type AdminSystem,
  type AdminUser,
  type LimitOverrides,
  type PlanInfo,
} from '@/services/api';
import { useStore } from '@/store';

const PLAN_COLORS: Record<string, string> = {
  free: 'bg-slate-100 text-slate-600',
  starter: 'bg-sky-100 text-sky-700',
  growth: 'bg-violet-100 text-violet-700',
  enterprise: 'bg-amber-100 text-amber-800',
};

type Tab = 'overview' | 'orgs' | 'projects' | 'users' | 'signups' | 'audit' | 'system';
const TABS: [Tab, string][] = [
  ['overview', 'Overview'],
  ['orgs', 'Organisations'],
  ['projects', 'Projects'],
  ['users', 'Users'],
  ['signups', 'Pending sign-ups'],
  ['audit', 'Audit log'],
  ['system', 'System'],
];

const fmtDate = (s?: string) =>
  s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtDateTime = (s?: string) =>
  s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtNum = (n: number) => n.toLocaleString();
const fmtLimit = (n: number) => (n < 0 ? '∞' : fmtNum(n));
const planName = (id: string) => (id ? id[0].toUpperCase() + id.slice(1) : '—');

function fmtBytes(n?: number) {
  if (n == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

function ago(s?: string) {
  if (!s) return 'never';
  const sec = Math.max(0, (Date.now() - new Date(s).getTime()) / 1000);
  if (sec < 90) return 'just now';
  if (sec < 3600) return `${Math.round(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)} h ago`;
  return `${Math.round(sec / 86400)} d ago`;
}

function errorText(err: any, fallback: string) {
  return err?.response?.data?.error || fallback;
}

/** Waits until typing pauses before searching. */
function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Downloads rows as a CSV file. */
function downloadCSV(name: string, header: string[], rows: (string | number | undefined | null)[][]) {
  const cell = (v: string | number | undefined | null) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Admin() {
  const user = useStore((state) => state.user);
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find(([id]) => id === params.get('tab'))?.[0] ?? 'overview') as Tab;
  const orgId = params.get('org');

  const go = (next: Tab) => {
    const p = new URLSearchParams(params);
    p.set('tab', next);
    setParams(p);
  };
  const openOrg = useCallback(
    (id: string | null) => {
      const p = new URLSearchParams(params);
      if (id) p.set('org', id);
      else p.delete('org');
      setParams(p);
    },
    [params, setParams],
  );

  if (!user?.is_operator) return <Navigate to="/" replace />;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-slate-900">Platform admin</h1>
        <p className="text-slate-500 text-sm mt-1">Run Session Witness: customers, plans, usage and health. Only operators see this page.</p>
      </div>

      <div className="flex gap-1 border-b border-slate-200 mb-5 overflow-x-auto" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => go(id)}
            className={`whitespace-nowrap px-3.5 py-2 text-sm font-medium border-b-2 -mb-px ${
              tab === id ? 'border-sky-500 text-sky-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab onOpenOrg={openOrg} />}
      {tab === 'orgs' && <OrgsTab onOpenOrg={openOrg} />}
      {tab === 'projects' && <ProjectsTab onOpenOrg={openOrg} />}
      {tab === 'users' && <UsersTab selfId={user.id} onOpenOrg={openOrg} />}
      {tab === 'signups' && <SignupsTab />}
      {tab === 'audit' && <AuditTab onOpenOrg={openOrg} />}
      {tab === 'system' && <SystemTab />}

      {orgId && <OrgDrawer id={orgId} selfId={user.id} onClose={() => openOrg(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- shared UI

function SearchBox({ value, onChange, placeholder, children }: { value: string; onChange: (v: string) => void; placeholder: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      <div className="relative flex-1 min-w-[220px] max-w-md">
        <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input pl-9" />
      </div>
      {children}
    </div>
  );
}

function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg px-3 py-2 hover:bg-slate-50 ml-auto">
      <ArrowDownTrayIcon className="w-4 h-4" /> Export CSV
    </button>
  );
}

function PlanBadge({ plan }: { plan: string }) {
  return <span className={`inline-block text-[11px] font-medium rounded-full px-2 py-0.5 ${PLAN_COLORS[plan] ?? 'bg-slate-100 text-slate-600'}`}>{planName(plan)}</span>;
}

function Tile({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="card p-4 min-w-0">
      <div className={`text-2xl font-semibold tabular-nums ${tone ?? 'text-slate-900'}`}>{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
      {sub && <div className="text-xs text-slate-400 mt-0.5">{sub}</div>}
    </div>
  );
}

function Table({ head, children, minWidth = 760, empty, loading }: { head: ReactNode; children: ReactNode; minWidth?: number; empty?: boolean; loading?: boolean }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">{head}</thead>
        <tbody className="divide-y divide-slate-100">
          {loading && empty ? (
            <tr><td colSpan={20} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>
          ) : empty ? (
            <tr><td colSpan={20} className="px-4 py-8 text-center text-slate-400">Nothing matches.</td></tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

const th = 'px-4 py-3 font-medium';
const td = 'px-4 py-3';

function SmallButton({ children, onClick, tone = 'neutral', disabled }: { children: ReactNode; onClick: () => void; tone?: 'neutral' | 'danger' | 'good'; disabled?: boolean }) {
  const tones = {
    neutral: 'border-slate-200 text-slate-700 hover:bg-slate-50',
    danger: 'border-rose-200 text-rose-600 hover:bg-rose-50',
    good: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50',
  };
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border whitespace-nowrap disabled:opacity-50 ${tones[tone]}`}>
      {children}
    </button>
  );
}

/**
 * A single-series bar chart of daily counts, with a hover tooltip. One hue,
 * no legend: the title names the series.
 */
function DailyBars({ title, data, color, total }: { title: string; data: { day: string; value: number }[]; color: string; total?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 600;
  const H = 140;
  const gap = 2;
  const bw = Math.max(2, W / data.length - gap);
  const label = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const h = hover != null ? data[hover] : null;
  return (
    <div className="card p-4 min-w-0">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <div className="text-xs text-slate-500 tabular-nums">{h ? `${label(h.day)}: ${fmtNum(h.value)}` : total}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full h-auto" role="img" aria-label={`${title}, per day`} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H} y2={H} stroke="#e2e8f0" strokeWidth="1" />
        {data.map((d, i) => {
          const bh = d.value ? Math.max(2, (d.value / max) * (H - 6)) : 0;
          const x = i * (W / data.length) + gap / 2;
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)}>
              <rect x={x - gap / 2} y={0} width={W / data.length} height={H} fill="transparent" />
              {bh > 0 && (
                <path
                  d={`M${x},${H} V${H - bh + Math.min(4, bh)} Q${x},${H - bh} ${x + Math.min(4, bw / 2)},${H - bh} H${x + bw - Math.min(4, bw / 2)} Q${x + bw},${H - bh} ${x + bw},${H - bh + Math.min(4, bh)} V${H} Z`}
                  fill={color}
                  opacity={hover == null || hover === i ? 1 : 0.45}
                />
              )}
            </g>
          );
        })}
        {[0, Math.floor(data.length / 2), data.length - 1].map((i) =>
          data[i] ? (
            <text key={i} x={i * (W / data.length) + bw / 2} y={H + 14} fontSize="11" fill="#64748b" textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}>
              {label(data[i].day)}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

function LimitBar({ use }: { use: AdminLimitUse }) {
  const pct = Math.min(100, Math.round(use.ratio * 100));
  const tone = use.ratio > 1 ? 'bg-rose-500' : use.ratio >= 0.8 ? 'bg-amber-500' : 'bg-sky-500';
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-slate-600 capitalize">
          {use.limit}
          {use.override && <span className="ml-1 text-[10px] uppercase tracking-wide text-violet-600 font-semibold">custom</span>}
        </span>
        <span className={`tabular-nums ${use.ratio > 1 ? 'text-rose-600 font-medium' : 'text-slate-500'}`}>
          {fmtNum(use.used)} / {fmtLimit(use.allowed)}
        </span>
      </div>
      <div className="h-1.5 rounded bg-slate-100 overflow-hidden">
        <div className={`h-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- overview

function OverviewTab({ onOpenOrg }: { onOpenOrg: (id: string) => void }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AdminOverview | null>(null);

  useEffect(() => {
    adminAPI.overview(days).then(setData).catch((e) => toast.error(errorText(e, 'Could not load the overview')));
  }, [days]);

  if (!data) return <p className="text-slate-400 text-sm py-10 text-center">Loading…</p>;
  const t = data.totals;
  const sum = (k: 'sessions' | 'signups') => data.series.reduce((n, d) => n + d[k], 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Tile label="Organisations" value={fmtNum(t.organizations)} sub={`${fmtNum(t.paid_organizations)} paying`} />
        <Tile label="Est. monthly revenue" value={`$${fmtNum(data.mrr_usd)}`} sub={data.custom_price_orgs ? `+ ${data.custom_price_orgs} on custom pricing` : 'list prices'} />
        <Tile label="Users" value={fmtNum(t.users)} sub={`${fmtNum(t.active_users_7d)} signed in this week`} />
        <Tile label="Sign-ups, 7 days" value={fmtNum(t.signups_7d)} sub={`${fmtNum(t.pending_signups)} awaiting confirmation`} />
        <Tile label="Sessions today" value={fmtNum(t.sessions_today)} sub={`${fmtNum(t.sessions_7d)} this week`} />
        <Tile label="Projects" value={fmtNum(t.projects)} sub={`${fmtNum(t.active_projects_7d)} recording · ${fmtNum(t.paused_projects)} paused`} />
      </div>

      <div className="flex items-center gap-2 text-sm">
        <span className="text-slate-500">Period</span>
        {[7, 30, 90].map((d) => (
          <button key={d} onClick={() => setDays(d)} className={`px-2.5 py-1 rounded-md ${days === d ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
            {d} days
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <DailyBars title="Sessions recorded" color="#2a78d6" data={data.series.map((d) => ({ day: d.day, value: d.sessions }))} total={`${fmtNum(sum('sessions'))} in ${days} days`} />
        <DailyBars title="New users" color="#7c5cc4" data={data.series.map((d) => ({ day: d.day, value: d.signups }))} total={`${fmtNum(sum('signups'))} in ${days} days`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Organisations by plan</h3>
          <ul className="space-y-2">
            {(['free', 'starter', 'growth', 'enterprise'] as const).map((p) => {
              const n = data.by_plan[p] ?? 0;
              const pct = t.organizations ? Math.round((n / t.organizations) * 100) : 0;
              return (
                <li key={p} className="text-sm">
                  <div className="flex justify-between">
                    <PlanBadge plan={p} />
                    <span className="text-slate-500 text-xs tabular-nums">{n} · {pct}%</span>
                  </div>
                  <div className="h-1.5 rounded bg-slate-100 mt-1 overflow-hidden"><div className="h-full bg-slate-400" style={{ width: `${pct}%` }} /></div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-slate-400 mt-3">
            {fmtNum(t.billable_sessions_this_month)} billable sessions this month · {fmtNum(t.wordpress_sites)} WordPress sites connected
          </p>
        </div>

        <div className="card p-4 lg:col-span-2">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">At or near their plan's limits</h3>
          <p className="text-xs text-slate-500 mb-3">80% or more of this month's sessions, projects or seats. Good upgrade conversations. Limits aren't enforced yet.</p>
          {data.near_limits.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">No organisation is close to a limit.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.near_limits.map((l) => (
                <li key={`${l.org_id}-${l.limit}`} className="py-2 flex items-center gap-3">
                  <button onClick={() => onOpenOrg(l.org_id)} className="text-sm font-medium text-sky-700 hover:underline truncate w-40 text-left">{l.org_name}</button>
                  <PlanBadge plan={l.plan} />
                  <div className="flex-1 min-w-0"><LimitBar use={l} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card p-4">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Most active organisations this month</h3>
        {data.top_organizations.length === 0 ? (
          <p className="text-sm text-slate-400">No billable sessions yet this month.</p>
        ) : (
          <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
            {data.top_organizations.map((o, i) => (
              <li key={o.id} className="flex items-center gap-2">
                <span className="text-slate-400 w-5 tabular-nums">{i + 1}.</span>
                <button onClick={() => onOpenOrg(o.id)} className="text-sky-700 hover:underline truncate text-left">{o.name}</button>
                <PlanBadge plan={o.plan} />
                <span className="ml-auto tabular-nums text-slate-600">{fmtNum(o.sessions_this_month)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- organisations

function OrgsTab({ onOpenOrg }: { onOpenOrg: (id: string) => void }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [orgs, setOrgs] = useState<AdminOrg[]>([]);
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    adminAPI
      .organizations(query)
      .then((r) => {
        setOrgs(r.organizations);
        setPlans(r.plans);
      })
      .catch((err) => toast.error(errorText(err, 'Could not load organisations')))
      .finally(() => setLoading(false));
  }, [query]);

  const changePlan = async (org: AdminOrg, plan: PlanInfo['id']) => {
    if (plan === org.plan) return;
    const name = plans.find((p) => p.id === plan)?.name ?? plan;
    if (!window.confirm(`Move ${org.name} to ${name}? Their admins will see this in their audit log.`)) return;
    setSaving(org.id);
    try {
      await adminAPI.setPlan(org.id, plan);
      setOrgs((list) => list.map((o) => (o.id === org.id ? { ...o, plan } : o)));
      toast.success(`${org.name} is now on ${name}`);
    } catch (err) {
      toast.error(errorText(err, 'Could not change the plan'));
    } finally {
      setSaving(null);
    }
  };

  const limitFor = (planId: string) => plans.find((p) => p.id === planId)?.sessions_per_month ?? -1;

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search by organisation or member email">
        <ExportButton
          onClick={() =>
            downloadCSV('organisations', ['id', 'name', 'plan', 'sessions_this_month', 'projects', 'members', 'created_at'],
              orgs.map((o) => [o.id, o.name, o.plan, o.sessions_this_month, o.projects, o.members, o.created_at]))
          }
        />
      </SearchBox>
      <Table
        loading={loading}
        empty={orgs.length === 0}
        head={
          <tr>
            <th className={th}>Organisation</th>
            <th className={th}>Plan</th>
            <th className={`${th} text-right`}>Sessions this month</th>
            <th className={`${th} text-right`}>Projects</th>
            <th className={`${th} text-right`}>Members</th>
            <th className={th}>Created</th>
          </tr>
        }
      >
        {orgs.map((o) => {
          const limit = limitFor(o.plan);
          const over = limit >= 0 && o.sessions_this_month > limit;
          return (
            <tr key={o.id} className="hover:bg-slate-50">
              <td className={td}>
                <button onClick={() => onOpenOrg(o.id)} className="font-medium text-sky-700 hover:underline text-left">{o.name}</button>
              </td>
              <td className={td}>
                <select
                  value={o.plan}
                  disabled={saving === o.id}
                  onChange={(e) => changePlan(o, e.target.value as PlanInfo['id'])}
                  aria-label={`Plan for ${o.name}`}
                  className={`text-xs font-medium rounded-full px-2.5 py-1 border-0 cursor-pointer ${PLAN_COLORS[o.plan]}`}
                >
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </td>
              <td className={`${td} text-right tabular-nums ${over ? 'text-rose-600 font-medium' : 'text-slate-700'}`}>
                {fmtNum(o.sessions_this_month)}
                <span className="text-slate-400 font-normal"> / {fmtLimit(limit)}</span>
              </td>
              <td className={`${td} text-right tabular-nums text-slate-700`}>{o.projects}</td>
              <td className={`${td} text-right tabular-nums text-slate-700`}>{o.members}</td>
              <td className={`${td} text-slate-500 whitespace-nowrap`}>{fmtDate(o.created_at)}</td>
            </tr>
          );
        })}
      </Table>
      <p className="text-xs text-slate-400 mt-3">
        Session limits here are the plan's; open an organisation to see custom limits. Limits are shown but not enforced yet.
      </p>
    </>
  );
}

function OrgDrawer({ id, selfId, onClose }: { id: string; selfId: string; onClose: () => void }) {
  const [org, setOrg] = useState<AdminOrgDetail | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [limits, setLimits] = useState<Record<keyof LimitOverrides, string>>({ sessions_per_month: '', projects: '', seats: '', max_retention_days: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    adminAPI
      .organization(id)
      .then((o) => {
        setOrg(o);
        setName(o.name);
        setNote(o.admin_note);
        const lo = o.limit_overrides ?? {};
        setLimits({
          sessions_per_month: lo.sessions_per_month?.toString() ?? '',
          projects: lo.projects?.toString() ?? '',
          seats: lo.seats?.toString() ?? '',
          max_retention_days: lo.max_retention_days?.toString() ?? '',
        });
      })
      .catch((e) => {
        toast.error(errorText(e, 'Could not load the organisation'));
        onClose();
      });
  }, [id, onClose]);
  useEffect(load, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      load();
    } catch (e) {
      toast.error(errorText(e, fail));
    } finally {
      setBusy(false);
    }
  };

  const saveDetails = () => {
    const overrides: LimitOverrides = {};
    for (const k of Object.keys(limits) as (keyof LimitOverrides)[]) {
      const v = limits[k].trim();
      if (v === '') continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < -1) {
        toast.error('Limits must be whole numbers: -1 means unlimited, empty means the plan’s limit');
        return;
      }
      overrides[k] = n;
    }
    run(() => adminAPI.updateOrganization(id, { name, admin_note: note, limit_overrides: overrides }), 'Saved', 'Could not save');
  };

  const changePlan = (plan: PlanInfo['id']) => {
    if (!org || plan === org.plan.id) return;
    if (!window.confirm(`Move ${org.name} to ${planName(plan)}? Their admins will see this in their audit log.`)) return;
    run(() => adminAPI.setPlan(id, plan), `${org.name} is now on ${planName(plan)}`, 'Could not change the plan');
  };

  const userAction = (u: AdminUser, action: 'reset' | 'signout' | 'disable' | 'enable') => {
    const text = {
      reset: [`Email ${u.email} a link to choose a new password?`, `Reset link sent to ${u.email}`, 'Could not send the link'],
      signout: [`Sign ${u.email} out on every device? Their API tokens keep working.`, `${u.email} signed out everywhere`, 'Could not sign them out'],
      disable: [`Disable ${u.email}? They're signed out at once and can't sign in until enabled.`, `${u.email} disabled`, 'Could not disable'],
      enable: [`Enable ${u.email} again?`, `${u.email} enabled`, 'Could not enable'],
    }[action];
    if (!window.confirm(text[0])) return;
    const fn = {
      reset: () => adminAPI.sendPasswordReset(u.id),
      signout: () => adminAPI.signOutUser(u.id),
      disable: () => adminAPI.setDisabled(u.id, true),
      enable: () => adminAPI.setDisabled(u.id, false),
    }[action];
    run(fn, text[1], text[2]);
  };

  const pausedCount = org?.projects.filter((p) => p.paused_at).length ?? 0;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Organisation details">
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative w-full max-w-2xl h-full bg-white shadow-xl overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900 truncate">{org?.name ?? 'Loading…'}</h2>
            {org && <p className="text-xs text-slate-500">Created {fmtDate(org.created_at)} · {org.id}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100" aria-label="Close"><XMarkIcon className="w-5 h-5" /></button>
        </div>

        {org && (
          <div className="p-5 space-y-6 text-sm">
            <section>
              <h3 className="font-semibold text-slate-900 mb-2">Plan and usage this month</h3>
              <div className="flex items-center gap-3 mb-3">
                <select value={org.plan.id} onChange={(e) => changePlan(e.target.value as PlanInfo['id'])} disabled={busy} aria-label="Plan"
                  className={`text-xs font-medium rounded-full px-2.5 py-1 border-0 cursor-pointer ${PLAN_COLORS[org.plan.id]}`}>
                  {org.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <span className="text-slate-500 text-xs">
                  {org.plan.custom_price ? 'Custom price' : `$${org.plan.monthly_price_usd}/month`} · retention up to {fmtLimit(org.effective_plan.max_retention_days)} days
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-4">
                {org.limits.map((l) => <LimitBar key={l.limit} use={l} />)}
              </div>
              {org.months.length > 0 && (
                <div className="mt-4 flex gap-3 overflow-x-auto text-xs">
                  {org.months.map((m) => (
                    <div key={m.month} className="rounded-lg border border-slate-200 px-3 py-2 min-w-[92px]">
                      <div className="text-slate-500">{m.month}</div>
                      <div className="font-semibold tabular-nums text-slate-900">{fmtNum(m.billable)}</div>
                      <div className="text-slate-400">of {fmtNum(m.sessions)} sessions</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h3 className="font-semibold text-slate-900 mb-2">Details and custom limits</h3>
              <label className="block text-xs text-slate-500 mb-1" htmlFor="org-name">Name</label>
              <input id="org-name" className="input mb-3" value={name} onChange={(e) => setName(e.target.value)} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-1">
                {([
                  ['sessions_per_month', 'Sessions / month', org.plan.sessions_per_month],
                  ['projects', 'Projects', org.plan.projects],
                  ['seats', 'Seats', org.plan.seats],
                  ['max_retention_days', 'Retention days', org.plan.max_retention_days],
                ] as [keyof LimitOverrides, string, number][]).map(([k, label, planValue]) => (
                  <div key={k}>
                    <label className="block text-xs text-slate-500 mb-1" htmlFor={`lim-${k}`}>{label}</label>
                    <input id={`lim-${k}`} className="input" inputMode="numeric" placeholder={`Plan: ${fmtLimit(planValue)}`}
                      value={limits[k]} onChange={(e) => setLimits((l) => ({ ...l, [k]: e.target.value }))} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-400 mb-3">Empty keeps the plan's limit; -1 means unlimited. The organisation sees custom limits on its Plan page.</p>
              <label className="block text-xs text-slate-500 mb-1" htmlFor="org-note">Internal note (operators only)</label>
              <textarea id="org-note" className="input min-h-[72px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contract terms, contacts, context…" />
              <div className="mt-3"><button onClick={saveDetails} disabled={busy} className="btn btn-primary text-sm">Save details</button></div>
            </section>

            <section>
              <div className="flex items-center justify-between mb-2 gap-2">
                <h3 className="font-semibold text-slate-900">Projects ({org.projects.length})</h3>
                {org.projects.length > 0 && (
                  <div className="flex gap-2">
                    {pausedCount < org.projects.length && (
                      <SmallButton tone="danger" disabled={busy} onClick={() => window.confirm(`Pause recording on every ${org.name} project?`) &&
                        run(() => adminAPI.setOrgProjectsPaused(id, true), 'Recording paused', 'Could not pause')}>Pause all</SmallButton>
                    )}
                    {pausedCount > 0 && (
                      <SmallButton tone="good" disabled={busy} onClick={() => run(() => adminAPI.setOrgProjectsPaused(id, false), 'Recording resumed', 'Could not resume')}>Resume all</SmallButton>
                    )}
                  </div>
                )}
              </div>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {org.projects.map((p) => (
                  <li key={p.id} className="px-3 py-2.5 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate">
                        {p.name}
                        {p.paused_at && <span className="ml-2 text-[10px] uppercase font-semibold text-amber-700">Paused</span>}
                        {p.site_connections > 0 && <span className="ml-2 text-[10px] uppercase font-semibold text-sky-700">WordPress</span>}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {p.domain || 'no domain'} · {fmtNum(p.sessions_30d)} sessions in 30 days · last {ago(p.last_session)} · keeps {p.retention_days} days
                      </div>
                    </div>
                    <SmallButton tone={p.paused_at ? 'good' : 'neutral'} disabled={busy}
                      onClick={() => run(() => adminAPI.setProjectPaused(p.id, !p.paused_at), p.paused_at ? 'Recording resumed' : 'Recording paused', 'Could not update')}>
                      {p.paused_at ? 'Resume' : 'Pause'}
                    </SmallButton>
                  </li>
                ))}
                {org.projects.length === 0 && <li className="px-3 py-3 text-slate-400">No projects yet.</li>}
              </ul>
            </section>

            <section>
              <h3 className="font-semibold text-slate-900 mb-2">Members ({org.members.length})</h3>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {org.members.map((m) => (
                  <li key={m.id} className={`px-3 py-2.5 ${m.disabled_at ? 'opacity-60' : ''}`}>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-900 truncate">
                          {m.name} <span className="text-xs text-slate-500 font-normal capitalize">· {m.role}</span>
                          {m.operator && <span className="ml-2 text-[10px] uppercase font-semibold text-sky-600">Operator</span>}
                          {m.disabled_at && <span className="ml-2 text-[10px] uppercase font-semibold text-rose-600">Disabled</span>}
                        </div>
                        <div className="text-xs text-slate-500 truncate">{m.email} · last sign-in {ago(m.last_sign_in)}</div>
                      </div>
                    </div>
                    {m.id !== selfId && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        <SmallButton disabled={busy} onClick={() => userAction(m, 'reset')}>Send reset link</SmallButton>
                        <SmallButton disabled={busy} onClick={() => userAction(m, 'signout')}>Sign out everywhere</SmallButton>
                        {!m.operator && (m.disabled_at
                          ? <SmallButton tone="good" disabled={busy} onClick={() => userAction(m, 'enable')}>Enable</SmallButton>
                          : <SmallButton tone="danger" disabled={busy} onClick={() => userAction(m, 'disable')}>Disable</SmallButton>)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="font-semibold text-slate-900 mb-2">Recent activity</h3>
              <AuditList entries={org.activity} />
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- projects

function ProjectsTab({ onOpenOrg }: { onOpenOrg: (id: string) => void }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'quiet' | 'paused'>('all');

  const load = useCallback(() => {
    setLoading(true);
    adminAPI.projects(query).then(setProjects).catch((e) => toast.error(errorText(e, 'Could not load projects'))).finally(() => setLoading(false));
  }, [query]);
  useEffect(load, [load]);

  const toggle = async (p: AdminProject) => {
    const pause = !p.paused_at;
    if (pause && !window.confirm(`Pause recording on ${p.name} (${p.org_name})? Their admins will see this in their audit log.`)) return;
    setBusy(p.id);
    try {
      await adminAPI.setProjectPaused(p.id, pause);
      setProjects((list) => list.map((x) => (x.id === p.id ? { ...x, paused_at: pause ? new Date().toISOString() : undefined } : x)));
      toast.success(pause ? 'Recording paused' : 'Recording resumed');
    } catch (e) {
      toast.error(errorText(e, 'Could not update the project'));
    } finally {
      setBusy(null);
    }
  };

  const shown = projects.filter((p) =>
    filter === 'paused' ? p.paused_at : filter === 'quiet' ? !p.paused_at && (!p.last_session || Date.now() - new Date(p.last_session).getTime() > 7 * 86400e3) : true,
  );

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search by project, domain or organisation">
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="input w-auto" aria-label="Filter projects">
          <option value="all">All projects</option>
          <option value="quiet">No sessions in 7 days</option>
          <option value="paused">Paused</option>
        </select>
        <ExportButton onClick={() => downloadCSV('projects', ['id', 'name', 'domain', 'organisation', 'plan', 'sessions_30d', 'sessions_this_month', 'last_session', 'paused', 'wordpress'],
          shown.map((p) => [p.id, p.name, p.domain, p.org_name, p.org_plan, p.sessions_30d, p.sessions_this_month, p.last_session, p.paused_at ? 'yes' : 'no', p.site_connections ? 'yes' : 'no']))} />
      </SearchBox>
      <Table loading={loading} empty={shown.length === 0} minWidth={880}
        head={<tr><th className={th}>Project</th><th className={th}>Organisation</th><th className={`${th} text-right`}>30 days</th><th className={`${th} text-right`}>Billable this month</th><th className={th}>Last session</th><th className={th}>Status</th><th className={th} /></tr>}>
        {shown.map((p) => (
          <tr key={p.id} className="hover:bg-slate-50">
            <td className={td}>
              <div className="font-medium text-slate-900">{p.name}</div>
              <div className="text-xs text-slate-500">{p.domain || 'no domain'}{p.site_connections > 0 && ' · WordPress'}</div>
            </td>
            <td className={td}>
              <button onClick={() => onOpenOrg(p.org_id)} className="text-sky-700 hover:underline text-left">{p.org_name || '—'}</button>
              <div><PlanBadge plan={p.org_plan} /></div>
            </td>
            <td className={`${td} text-right tabular-nums`}>{fmtNum(p.sessions_30d)}</td>
            <td className={`${td} text-right tabular-nums`}>{fmtNum(p.sessions_this_month)}</td>
            <td className={`${td} text-slate-500 whitespace-nowrap`}>{ago(p.last_session)}</td>
            <td className={td}>
              {p.paused_at
                ? <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-amber-100 text-amber-800">Paused</span>
                : <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-emerald-100 text-emerald-700">Recording</span>}
            </td>
            <td className={`${td} text-right`}>
              <SmallButton tone={p.paused_at ? 'good' : 'neutral'} disabled={busy === p.id} onClick={() => toggle(p)}>{p.paused_at ? 'Resume' : 'Pause'}</SmallButton>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

// ---------------------------------------------------------------- users

function UsersTab({ selfId, onOpenOrg }: { selfId: string; onOpenOrg: (id: string) => void }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    adminAPI.users(query).then(setUsers).catch((err) => toast.error(errorText(err, 'Could not load users'))).finally(() => setLoading(false));
  }, [query]);

  const act = async (u: AdminUser, action: 'reset' | 'signout' | 'toggle') => {
    const disable = !u.disabled_at;
    const confirmText =
      action === 'reset' ? `Email ${u.email} a link to choose a new password?`
      : action === 'signout' ? `Sign ${u.email} out on every device? Their API tokens keep working.`
      : disable ? `Disable ${u.email}? They're signed out straight away and can't sign in until you enable them again.`
      : `Enable ${u.email} again?`;
    if (!window.confirm(confirmText)) return;
    setSaving(u.id);
    try {
      if (action === 'reset') {
        await adminAPI.sendPasswordReset(u.id);
        toast.success(`Reset link sent to ${u.email}`);
      } else if (action === 'signout') {
        await adminAPI.signOutUser(u.id);
        toast.success(`${u.email} signed out everywhere`);
      } else {
        await adminAPI.setDisabled(u.id, disable);
        setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, disabled_at: disable ? new Date().toISOString() : undefined } : x)));
        toast.success(disable ? `${u.email} disabled` : `${u.email} enabled`);
      }
    } catch (err) {
      toast.error(errorText(err, 'Could not update the user'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search by name, email or organisation">
        <ExportButton onClick={() => downloadCSV('users', ['id', 'name', 'email', 'organisation', 'plan', 'role', 'signed_up', 'last_sign_in', 'disabled'],
          users.map((u) => [u.id, u.name, u.email, u.org_name, u.org_plan, u.role, u.created_at, u.last_sign_in, u.disabled_at ? 'yes' : 'no']))} />
      </SearchBox>
      <Table loading={loading} empty={users.length === 0} minWidth={960}
        head={<tr><th className={th}>User</th><th className={th}>Organisation</th><th className={th}>Role</th><th className={th}>Signed up</th><th className={th}>Last sign-in</th><th className={th}>Status</th><th className={th} /></tr>}>
        {users.map((u) => (
          <tr key={u.id} className={`hover:bg-slate-50 ${u.disabled_at ? 'opacity-60' : ''}`}>
            <td className={td}>
              <div className="font-medium text-slate-900">
                {u.name}
                {u.operator && <span className="ml-2 text-[10px] uppercase tracking-wide font-semibold text-sky-600">Operator</span>}
              </div>
              <div className="text-slate-500 text-xs">{u.email}</div>
            </td>
            <td className={td}>
              {u.org_id ? <button onClick={() => onOpenOrg(u.org_id!)} className="text-sky-700 hover:underline text-left">{u.org_name}</button> : '—'}
              {u.org_plan && <div><PlanBadge plan={u.org_plan} /></div>}
            </td>
            <td className={`${td} text-slate-600 capitalize`}>{u.role || '—'}</td>
            <td className={`${td} text-slate-500 whitespace-nowrap`}>{fmtDate(u.created_at)}</td>
            <td className={`${td} text-slate-500 whitespace-nowrap`}>{u.last_sign_in ? fmtDate(u.last_sign_in) : 'Never'}</td>
            <td className={td}>
              {u.disabled_at
                ? <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-rose-100 text-rose-700">Disabled</span>
                : <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-emerald-100 text-emerald-700">Active</span>}
            </td>
            <td className={`${td} text-right`}>
              {u.id !== selfId && (
                <div className="flex justify-end gap-1.5">
                  <SmallButton disabled={saving === u.id} onClick={() => act(u, 'reset')}>Reset link</SmallButton>
                  <SmallButton disabled={saving === u.id} onClick={() => act(u, 'signout')}>Sign out</SmallButton>
                  {!u.operator && (
                    <SmallButton tone={u.disabled_at ? 'good' : 'danger'} disabled={saving === u.id} onClick={() => act(u, 'toggle')}>
                      {u.disabled_at ? 'Enable' : 'Disable'}
                    </SmallButton>
                  )}
                </div>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

// ---------------------------------------------------------------- pending sign-ups

function SignupsTab() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [rows, setRows] = useState<AdminSignup[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    adminAPI.signups(query).then(setRows).catch((e) => toast.error(errorText(e, 'Could not load sign-ups'))).finally(() => setLoading(false));
  }, [query]);
  useEffect(load, [load]);

  const resend = async (s: AdminSignup) => {
    setBusy(s.email);
    try {
      await adminAPI.resendSignup(s.email);
      toast.success(`Confirmation email sent to ${s.email}`);
      load();
    } catch (e) {
      toast.error(errorText(e, 'Could not send the email'));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (s: AdminSignup) => {
    if (!window.confirm(`Delete the pending sign-up for ${s.email}? Their confirmation link stops working.`)) return;
    setBusy(s.email);
    try {
      await adminAPI.deleteSignup(s.email);
      setRows((list) => list.filter((x) => x.email !== s.email));
      toast.success('Sign-up deleted');
    } catch (e) {
      toast.error(errorText(e, 'Could not delete it'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <p className="text-sm text-slate-500 mb-3">People who signed up but haven't confirmed their email yet. Resending gives them a fresh link that works for 24 hours.</p>
      <SearchBox value={q} onChange={setQ} placeholder="Search by email, name or organisation" />
      <Table loading={loading} empty={rows.length === 0} minWidth={820}
        head={<tr><th className={th}>Person</th><th className={th}>Organisation</th><th className={th}>Signed up</th><th className={th}>Last email</th><th className={th}>Link</th><th className={th} /></tr>}>
        {rows.map((s) => (
          <tr key={s.email} className="hover:bg-slate-50">
            <td className={td}><div className="font-medium text-slate-900">{s.name}</div><div className="text-xs text-slate-500">{s.email}</div></td>
            <td className={`${td} text-slate-700`}>{s.organization || '—'}</td>
            <td className={`${td} text-slate-500 whitespace-nowrap`}>{fmtDateTime(s.created_at)}</td>
            <td className={`${td} text-slate-500 whitespace-nowrap`}>{ago(s.last_sent_at)} · {s.sends} sent</td>
            <td className={td}>
              {s.expired
                ? <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-slate-100 text-slate-600">Expired</span>
                : <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-emerald-100 text-emerald-700">Valid until {fmtDateTime(s.expires_at)}</span>}
            </td>
            <td className={`${td} text-right`}>
              <div className="flex justify-end gap-1.5">
                <SmallButton disabled={busy === s.email} onClick={() => resend(s)}>Resend</SmallButton>
                <SmallButton tone="danger" disabled={busy === s.email} onClick={() => remove(s)}>Delete</SmallButton>
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

// ---------------------------------------------------------------- audit log

const ACTION_LABEL: Record<string, string> = {
  'platform.plan_changed': 'Plan changed by operator',
  'platform.limits_changed': 'Custom limits changed',
  'platform.org_renamed': 'Organisation renamed by operator',
  'platform.project_paused': 'Project paused by operator',
  'platform.project_resumed': 'Project resumed by operator',
  'platform.user_disabled': 'User disabled',
  'platform.user_enabled': 'User enabled',
  'platform.user_signed_out': 'Signed out everywhere',
  'platform.password_reset_sent': 'Password reset link sent',
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'site.connect': 'Website connected',
  'site.disconnect': 'Website disconnected',
  'case.update': 'Case edited',
  'auth.login_sso': 'Signed in with SSO',
  'team.member_add': 'Team member added',
  'team.invite_resend': 'Invitation resent',
  'project.create': 'Project created',
  'project.update': 'Project settings changed',
  'project.api_key_rotate': 'Project key rotated',
  'api_token.create': 'API token created',
  'api_token.revoke': 'API token revoked',
};

function describe(e: AdminAuditEntry) {
  const d = e.details ?? {};
  const bits: string[] = [];
  if (typeof d.from === 'string' && typeof d.to === 'string') bits.push(`${d.from} → ${d.to}`);
  for (const k of ['email', 'name', 'site']) if (typeof d[k] === 'string') bits.push(String(d[k]));
  return bits.join(' · ');
}

function AuditList({ entries, onOpenOrg }: { entries: AdminAuditEntry[]; onOpenOrg?: (id: string) => void }) {
  if (entries.length === 0) return <p className="text-slate-400 text-sm">No activity.</p>;
  return (
    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-sm">
      {entries.map((e) => (
        <li key={e.id} className="px-3 py-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-xs text-slate-400 tabular-nums w-28 flex-shrink-0">{fmtDateTime(e.created_at)}</span>
          <span className={`font-medium ${e.action.startsWith('platform.') ? 'text-violet-700' : 'text-slate-800'}`}>{ACTION_LABEL[e.action] ?? e.action}</span>
          <span className="text-slate-500 text-xs truncate">{describe(e)}</span>
          <span className="ml-auto text-xs text-slate-500 truncate">
            {e.actor_email || 'system'}
            {onOpenOrg && e.org_name && (
              <> · <button onClick={() => onOpenOrg(e.org_id)} className="text-sky-700 hover:underline">{e.org_name}</button></>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function AuditTab({ onOpenOrg }: { onOpenOrg: (id: string) => void }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [operatorOnly, setOperatorOnly] = useState(false);
  const [action, setAction] = useState('');
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [next, setNext] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    adminAPI
      .audit({ q: query, operator: operatorOnly, action })
      .then((r) => {
        setEntries(r.entries);
        setNext(r.next_before);
      })
      .catch((e) => toast.error(errorText(e, 'Could not load the audit log')))
      .finally(() => setLoading(false));
  }, [query, operatorOnly, action]);

  const more = () =>
    adminAPI.audit({ q: query, operator: operatorOnly, action, before: next }).then((r) => {
      setEntries((list) => [...list, ...r.entries]);
      setNext(r.next_before);
    });

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search by email, organisation or detail">
        <select value={action} onChange={(e) => setAction(e.target.value)} className="input w-auto" aria-label="Action">
          <option value="">All actions</option>
          <option value="auth.">Sign-ins</option>
          <option value="platform.">Operator actions</option>
          <option value="team.">Team changes</option>
          <option value="project.">Project changes</option>
          <option value="site.">Website connections</option>
          <option value="case.">Cases</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={operatorOnly} onChange={(e) => setOperatorOnly(e.target.checked)} /> Operator actions only
        </label>
        <ExportButton onClick={() => downloadCSV('audit-log', ['id', 'time', 'organisation', 'actor', 'action', 'target_type', 'target_id', 'details', 'ip'],
          entries.map((e) => [e.id, e.created_at, e.org_name, e.actor_email, e.action, e.target_type, e.target_id, JSON.stringify(e.details ?? {}), e.ip]))} />
      </SearchBox>
      {loading && entries.length === 0 ? <p className="text-slate-400 text-sm py-6 text-center">Loading…</p> : <AuditList entries={entries} onOpenOrg={onOpenOrg} />}
      {next && <button onClick={more} className="mt-3 text-sm text-sky-700 hover:underline">Load older entries</button>}
    </>
  );
}

// ---------------------------------------------------------------- system

function SystemTab() {
  const [sys, setSys] = useState<AdminSystem | null>(null);
  const load = useCallback(() => {
    adminAPI.system().then(setSys).catch((e) => toast.error(errorText(e, 'Could not load system health')));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const checks = useMemo(() => {
    if (!sys) return [];
    const lastEventAge = sys.ingest.last_event ? (Date.now() - new Date(sys.ingest.last_event).getTime()) / 60000 : Infinity;
    const diskFree = sys.recordings.disk_total_bytes ? (sys.recordings.disk_free_bytes ?? 0) / sys.recordings.disk_total_bytes : null;
    return [
      { label: 'API', ok: true, detail: `up ${Math.floor(sys.uptime_seconds / 86400)}d ${Math.floor((sys.uptime_seconds % 86400) / 3600)}h` },
      { label: 'Ingestion', ok: lastEventAge < 30, warn: lastEventAge >= 30 && lastEventAge < 240, detail: sys.ingest.last_event ? `last event ${ago(sys.ingest.last_event)}` : 'no events in 2 days' },
      { label: 'Redis', ok: sys.redis === 'ok', detail: sys.redis },
      { label: 'Email', ok: sys.mail, detail: sys.mail ? 'configured' : 'not configured: no verification or reset emails' },
      { label: 'Disk', ok: diskFree == null || diskFree > 0.15, warn: diskFree != null && diskFree <= 0.15 && diskFree > 0.05, detail: diskFree == null ? sys.recordings.store : `${Math.round(diskFree * 100)}% free` },
    ];
  }, [sys]);

  if (!sys) return <p className="text-slate-400 text-sm py-10 text-center">Loading…</p>;
  const used = sys.recordings.disk_total_bytes ? sys.recordings.disk_total_bytes - (sys.recordings.disk_free_bytes ?? 0) : null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {checks.map((c) => {
          const state = c.ok ? 'ok' : c.warn ? 'warn' : 'bad';
          const style = { ok: 'bg-emerald-50 border-emerald-200 text-emerald-800', warn: 'bg-amber-50 border-amber-200 text-amber-800', bad: 'bg-rose-50 border-rose-200 text-rose-800' }[state];
          return (
            <div key={c.label} className={`rounded-xl border p-3 ${style}`}>
              <div className="text-sm font-semibold">{state === 'ok' ? '✓' : state === 'warn' ? '!' : '✕'} {c.label}</div>
              <div className="text-xs mt-0.5 opacity-90">{c.detail}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Tile label="Sessions, last hour" value={fmtNum(sys.ingest.sessions_last_hour)} />
        <Tile label="Events, last hour" value={fmtNum(sys.ingest.events_last_hour)} />
        <Tile label="Errors captured, last hour" value={fmtNum(sys.ingest.errors_last_hour)} />
        <Tile label="Database" value={fmtBytes(sys.database.size_bytes)} />
        <Tile label="Recordings" value={fmtBytes(sys.recordings.size_bytes)} sub={sys.recordings.store} />
        <Tile label="Disk used" value={used != null ? fmtBytes(used) : '—'} sub={sys.recordings.disk_total_bytes ? `of ${fmtBytes(sys.recordings.disk_total_bytes)}` : undefined} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Largest tables</h3>
          <ul className="space-y-1.5 text-sm">
            {sys.tables.map((t) => (
              <li key={t.name} className="flex justify-between gap-3">
                <span className="font-mono text-xs text-slate-700">{t.name}</span>
                <span className="text-slate-500 text-xs tabular-nums">{fmtBytes(t.size_bytes)} · {fmtNum(t.rows)} rows</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Server</h3>
          <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
            <dt className="text-slate-500">Started</dt><dd className="text-slate-800">{fmtDateTime(sys.started_at)}</dd>
            <dt className="text-slate-500">Go</dt><dd className="text-slate-800 font-mono text-xs">{sys.version}</dd>
            <dt className="text-slate-500">Memory</dt><dd className="text-slate-800">{sys.memory_mb} MB</dd>
            <dt className="text-slate-500">Goroutines</dt><dd className="text-slate-800">{sys.goroutines}</dd>
            <dt className="text-slate-500">Operators</dt><dd className="text-slate-800">{sys.operators}</dd>
            <dt className="text-slate-500">Last session</dt><dd className="text-slate-800">{ago(sys.ingest.last_session)}</dd>
          </dl>
          <p className="text-xs text-slate-400 mt-3">Refreshes every 30 seconds.</p>
        </div>
      </div>
    </div>
  );
}
