import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import {
  adminAPI,
  type AdminOrg,
  type AdminStats,
  type AdminUser,
  type PlanInfo,
} from '@/services/api';
import { useStore } from '@/store';

const PLAN_COLORS: Record<string, string> = {
  free: 'bg-slate-100 text-slate-600',
  starter: 'bg-sky-100 text-sky-700',
  growth: 'bg-violet-100 text-violet-700',
  enterprise: 'bg-amber-100 text-amber-800',
};

const fmtDate = (s?: string) =>
  s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const fmtNum = (n: number) => n.toLocaleString();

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

export default function Admin() {
  const user = useStore((state) => state.user);
  const [tab, setTab] = useState<'orgs' | 'users'>('orgs');
  const [stats, setStats] = useState<AdminStats | null>(null);

  const loadStats = useCallback(() => {
    adminAPI.stats().then(setStats).catch(() => {});
  }, []);
  useEffect(loadStats, [loadStats]);

  if (!user?.is_operator) return <Navigate to="/" replace />;

  const tiles = stats
    ? [
        { label: 'Organisations', value: stats.organizations },
        { label: 'Users', value: stats.users },
        { label: 'Sign-ups, last 7 days', value: stats.signups_7d },
        { label: 'Awaiting email confirmation', value: stats.pending_signups },
        { label: 'Disabled users', value: stats.disabled_users },
      ]
    : [];

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Platform admin</h1>
        <p className="text-slate-500 text-sm mt-1">
          Every organisation and user on Session Witness. Only operators see this page.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
        {tiles.map((t) => (
          <div key={t.label} className="card p-4">
            <div className="text-2xl font-semibold text-slate-900">{fmtNum(t.value)}</div>
            <div className="text-xs text-slate-500 mt-1">{t.label}</div>
          </div>
        ))}
      </div>
      {stats && (
        <div className="flex flex-wrap gap-2 mb-6 text-xs">
          {(['free', 'starter', 'growth', 'enterprise'] as const).map((p) => (
            <span key={p} className={`px-2.5 py-1 rounded-full font-medium ${PLAN_COLORS[p]}`}>
              {p[0].toUpperCase() + p.slice(1)}: {stats.by_plan[p] ?? 0}
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-1 border-b border-slate-200 mb-4">
        {([
          ['orgs', 'Organisations & plans'],
          ['users', 'Users'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              tab === id ? 'border-sky-500 text-sky-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'orgs' ? <OrgsTab onChange={loadStats} /> : <UsersTab selfId={user.id} onChange={loadStats} />}
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative mb-4 max-w-md">
      <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="input pl-9"
      />
    </div>
  );
}

function OrgsTab({ onChange }: { onChange: () => void }) {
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
      onChange();
    } catch (err) {
      toast.error(errorText(err, 'Could not change the plan'));
    } finally {
      setSaving(null);
    }
  };

  const limitFor = (planId: string) => plans.find((p) => p.id === planId)?.sessions_per_month ?? -1;

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search by organisation or member email" />
      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[720px]">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Organisation</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium text-right">Sessions this month</th>
              <th className="px-4 py-3 font-medium text-right">Projects</th>
              <th className="px-4 py-3 font-medium text-right">Members</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && orgs.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>
            ) : orgs.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No organisations match.</td></tr>
            ) : (
              orgs.map((o) => {
                const limit = limitFor(o.plan);
                const over = limit >= 0 && o.sessions_this_month > limit;
                return (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{o.name}</td>
                    <td className="px-4 py-3">
                      <select
                        value={o.plan}
                        disabled={saving === o.id}
                        onChange={(e) => changePlan(o, e.target.value as PlanInfo['id'])}
                        aria-label={`Plan for ${o.name}`}
                        className={`text-xs font-medium rounded-full px-2.5 py-1 border-0 cursor-pointer ${PLAN_COLORS[o.plan]}`}
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className={`px-4 py-3 text-right tabular-nums ${over ? 'text-rose-600 font-medium' : 'text-slate-700'}`}>
                      {fmtNum(o.sessions_this_month)}
                      <span className="text-slate-400 font-normal"> / {limit < 0 ? '∞' : fmtNum(limit)}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{o.projects}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{o.members}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{fmtDate(o.created_at)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400 mt-3">
        Plan limits are shown but not enforced yet. Changing a plan here takes effect immediately and is
        recorded in that organisation's audit log.
      </p>
    </>
  );
}

function UsersTab({ selfId, onChange }: { selfId: string; onChange: () => void }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    adminAPI
      .users(query)
      .then(setUsers)
      .catch((err) => toast.error(errorText(err, 'Could not load users')))
      .finally(() => setLoading(false));
  }, [query]);

  const toggle = async (u: AdminUser) => {
    const disable = !u.disabled_at;
    const msg = disable
      ? `Disable ${u.email}? They're signed out straight away and can't sign in until you enable them again.`
      : `Enable ${u.email} again?`;
    if (!window.confirm(msg)) return;
    setSaving(u.id);
    try {
      await adminAPI.setDisabled(u.id, disable);
      setUsers((list) =>
        list.map((x) => (x.id === u.id ? { ...x, disabled_at: disable ? new Date().toISOString() : undefined } : x)),
      );
      toast.success(disable ? `${u.email} disabled` : `${u.email} enabled`);
      onChange();
    } catch (err) {
      toast.error(errorText(err, 'Could not update the user'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search by name, email or organisation" />
      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[820px]">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Organisation</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Signed up</th>
              <th className="px-4 py-3 font-medium">Last sign-in</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && users.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No users match.</td></tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className={`hover:bg-slate-50 ${u.disabled_at ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {u.name}
                      {u.operator && (
                        <span className="ml-2 text-[10px] uppercase tracking-wide font-semibold text-sky-600">Operator</span>
                      )}
                    </div>
                    <div className="text-slate-500 text-xs">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-700">{u.org_name || '—'}</div>
                    {u.org_plan && (
                      <span className={`inline-block mt-0.5 text-[10px] font-medium rounded-full px-2 py-0.5 ${PLAN_COLORS[u.org_plan]}`}>
                        {u.org_plan[0].toUpperCase() + u.org_plan.slice(1)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600 capitalize">{u.role || '—'}</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{fmtDate(u.created_at)}</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{u.last_sign_in ? fmtDate(u.last_sign_in) : 'Never'}</td>
                  <td className="px-4 py-3">
                    {u.disabled_at ? (
                      <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-rose-100 text-rose-700">Disabled</span>
                    ) : (
                      <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-emerald-100 text-emerald-700">Active</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u.id !== selfId && !u.operator && (
                      <button
                        onClick={() => toggle(u)}
                        disabled={saving === u.id}
                        className={`text-xs font-medium px-3 py-1.5 rounded-lg border ${
                          u.disabled_at
                            ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                        } disabled:opacity-50`}
                      >
                        {u.disabled_at ? 'Enable' : 'Disable'}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
