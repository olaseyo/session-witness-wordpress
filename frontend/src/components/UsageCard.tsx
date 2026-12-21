import { useEffect, useMemo, useState } from 'react';
import { usageAPI, type UsageMonth } from '@/services/api';

const fmt = (n: number) => n.toLocaleString();

function monthLabel(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Last six months of monthly active users and sessions, for the whole organisation. */
export default function UsageCard() {
  const [data, setData] = useState<{ current_month: string; usage: UsageMonth[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => { usageAPI.get(6).then(setData).catch(() => setFailed(true)); }, []);

  const months = useMemo(() => {
    if (!data) return [];
    // Every month in the window, newest first, even when nothing was recorded.
    const [y, m] = data.current_month.split('-').map(Number);
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const rows = data.usage.filter((u) => u.month === key);
      return {
        key,
        rows,
        active: rows.reduce((a, r) => a + r.active_users, 0),
        sessions: rows.reduce((a, r) => a + r.sessions, 0),
        billable: rows.reduce((a, r) => a + (r.billable_sessions ?? r.sessions), 0),
        identified: rows.reduce((a, r) => a + r.identified_users, 0),
      };
    });
  }, [data]);

  const current = months[0];
  const peak = Math.max(1, ...months.map((m) => m.active));

  return (
    <div className="card p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-2">Usage</h2>
        <p className="text-xs text-slate-500">
          Monthly active users are distinct visitors in a calendar month (UTC): identified users once each by user ID,
          everyone else by browser. Counts come from recorded sessions, so months older than a project&apos;s retention
          period only show what&apos;s still kept.
        </p>
      </div>

      {failed && <p className="text-sm text-red-600">Could not load usage.</p>}
      {!data && !failed && <p className="text-sm text-slate-400">Loading…</p>}

      {current && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-sky-50 p-4">
              <div className="text-2xl font-semibold text-sky-900">{fmt(current.active)}</div>
              <div className="text-xs text-sky-800">Active users this month</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-2xl font-semibold text-slate-900">{fmt(current.sessions)}</div>
              <div className="text-xs text-slate-600">Sessions this month</div>
              <div className="text-xs text-slate-500 mt-1">
                {fmt(current.billable)} with a replay count toward your plan
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-2xl font-semibold text-slate-900">{fmt(current.identified)}</div>
              <div className="text-xs text-slate-600">Identified users this month</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                  <th className="py-2 pr-3 font-medium">Month</th>
                  <th className="py-2 pr-3 font-medium">Active users</th>
                  <th className="py-2 pr-3 font-medium text-right">Sessions</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.key} className="border-b border-slate-50 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-700">{monthLabel(m.key)}</td>
                    <td className="py-2 pr-3 w-full">
                      <div className="flex items-center gap-2">
                        <div className="h-2 rounded-full bg-sky-400" style={{ width: m.active ? `${Math.max(2, (m.active / peak) * 70)}%` : 0 }} />
                        <span className="text-slate-800 tabular-nums">{fmt(m.active)}</span>
                      </div>
                      {m.rows.length > 1 && (
                        <div className="mt-1 text-xs text-slate-500">
                          {m.rows.map((r) => `${r.project_name}: ${fmt(r.active_users)}`).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-slate-700">{fmt(m.sessions)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
