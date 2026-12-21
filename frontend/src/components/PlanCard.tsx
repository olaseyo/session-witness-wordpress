import { useEffect, useState } from 'react';
import { planAPI, type PlanInfo } from '@/services/api';

const limit = (n: number, unit = '') => (n < 0 ? 'Unlimited' : `${n.toLocaleString()}${unit}`);
const retention = (d: number) => (d >= 365 ? `${d / 365} year${d > 365 ? 's' : ''}` : `${d} days`);

/** The organisation's plan, what it includes, and this month's usage. */
export default function PlanCard() {
  const [data, setData] = useState<Awaited<ReturnType<typeof planAPI.get>> | null>(null);
  useEffect(() => { planAPI.get().then(setData).catch(() => undefined); }, []);
  if (!data) return null;
  const p: PlanInfo = data.plan;
  const u = data.usage;
  const features = [
    p.ai_insights && 'AI insights',
    p.integrations && 'Jira, Linear, Azure DevOps and Slack',
    p.s3_export && 'S3 export',
    p.sso && 'Single sign-on',
    p.audit_log && 'Audit log',
  ].filter(Boolean) as string[];

  return (
    <div className="card p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide flex-1">Plan</h2>
        <span className="self-start text-sm font-semibold px-3 py-1 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 text-white">
          {p.name}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="text-xs text-slate-500" title="Only sessions with a replay of at least 3 seconds count. Bounces and visits that never recorded a page are free.">Recorded sessions this month</div>
          <div className="font-semibold text-slate-900">{u.sessions_this_month.toLocaleString()} <span className="font-normal text-slate-500">/ {limit(p.sessions_per_month)}</span></div>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="text-xs text-slate-500">Projects</div>
          <div className="font-semibold text-slate-900">{u.projects} <span className="font-normal text-slate-500">/ {limit(p.projects)}</span></div>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="text-xs text-slate-500">Team members</div>
          <div className="font-semibold text-slate-900">{u.seats} <span className="font-normal text-slate-500">/ {limit(p.seats)}</span></div>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="text-xs text-slate-500">Longest retention</div>
          <div className="font-semibold text-slate-900">{retention(p.max_retention_days)}</div>
        </div>
      </div>
      {features.length > 0 && <p className="text-xs text-slate-600">Includes {features.join(', ')}.</p>}
      {!data.enforced && p.id !== 'enterprise' && (
        <p className="text-xs text-slate-400">Plan limits will apply once billing launches.</p>
      )}
    </div>
  );
}
