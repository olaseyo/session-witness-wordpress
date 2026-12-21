import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { SparklesIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { useStore } from '@/store';
import {
  insightsAPI,
  apiErrorMessage,
  type Insight,
  type InsightReport,
  type InsightProblem,
} from '@/services/api';

const PERIODS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
];

// Colours for each expert card, in order.
const EXPERT_TINTS = [
  'bg-rose-50 border-rose-100',
  'bg-violet-50 border-violet-100',
  'bg-amber-50 border-amber-100',
  'bg-emerald-50 border-emerald-100',
  'bg-sky-50 border-sky-100',
];

const SEVERITY: Record<string, string> = {
  critical: 'bg-red-100 text-red-700',
  high: 'bg-orange-100 text-orange-700',
  medium: 'bg-amber-100 text-amber-700',
  low: 'bg-slate-100 text-slate-600',
};

function healthColour(score: number): string {
  if (score >= 80) return 'text-emerald-600';
  if (score >= 60) return 'text-amber-600';
  return 'text-rose-600';
}

function formatRange(a: string, b: string): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  return `${new Date(a).toLocaleString(undefined, opts)} – ${new Date(b).toLocaleString(undefined, opts)}`;
}

export default function Insights() {
  const projectId = useStore((s) => s.currentProject);
  const [enabled, setEnabled] = useState(true);
  const [insight, setInsight] = useState<Insight | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(7);
  const [starting, setStarting] = useState(false);
  const timer = useRef<number>();

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await insightsAPI.latest(projectId);
      setEnabled(res.enabled);
      setInsight(res.insight);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not load insights'));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setLoading(true);
    setInsight(null);
    load();
  }, [load]);

  // Poll while a report is being written.
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (insight?.status !== 'running' || !projectId) return;
    timer.current = window.setTimeout(async () => {
      try {
        setInsight(await insightsAPI.get(projectId, insight.id));
      } catch {
        // Try again on the next tick.
        setInsight({ ...insight });
      }
    }, 4000);
    return () => window.clearTimeout(timer.current);
  }, [insight, projectId]);

  const generate = async () => {
    if (!projectId) return;
    setStarting(true);
    try {
      setInsight(await insightsAPI.generate(projectId, days));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not start the report'));
    } finally {
      setStarting(false);
    }
  };

  const running = insight?.status === 'running';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">AI insights</h1>
          <p className="mt-1 text-sm text-slate-500 max-w-2xl">
            A written review of what visitors went through on your site, with opinions from a
            panel of specialists and a prioritised plan.
          </p>
        </div>
        {enabled && (
          <div className="flex items-center gap-2">
            <select
              className="input !w-auto"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              disabled={running || starting}
              aria-label="Period"
            >
              {PERIODS.map((p) => (
                <option key={p.days} value={p.days}>{p.label}</option>
              ))}
            </select>
            <button className="btn-primary flex items-center gap-2" onClick={generate} disabled={running || starting}>
              {running ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <SparklesIcon className="h-4 w-4" />}
              {running ? 'Writing…' : insight ? 'New report' : 'Generate report'}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading…</div>
      ) : !enabled ? (
        <div className="card p-8">
          <h2 className="font-medium text-slate-900">AI insights aren't switched on</h2>
          <p className="mt-2 text-sm text-slate-600">
            The server needs an <code className="text-xs bg-slate-100 px-1 rounded">OPENAI_API_KEY</code> (or{' '}
            <code className="text-xs bg-slate-100 px-1 rounded">ANTHROPIC_API_KEY</code>). Once it's set, reports are written by an AI model from aggregated figures: page paths, signal
            counts, error messages and request timings. No user ids, traits, IP addresses or
            recordings are sent.
          </p>
        </div>
      ) : !insight ? (
        <div className="card p-10 text-center">
          <SparklesIcon className="h-10 w-10 mx-auto text-rose-400" />
          <h2 className="mt-3 font-medium text-slate-900">No report yet</h2>
          <p className="mt-1 text-sm text-slate-500">Pick a period and generate one. It takes a minute or two.</p>
        </div>
      ) : running ? (
        <div className="card p-10 text-center">
          <ArrowPathIcon className="h-8 w-8 mx-auto text-violet-500 animate-spin" />
          <h2 className="mt-3 font-medium text-slate-900">Reading your sessions…</h2>
          <p className="mt-1 text-sm text-slate-500">
            The panel is reviewing {formatRange(insight.period_start, insight.period_end)}. This usually takes one to three minutes; you can leave this page.
          </p>
        </div>
      ) : insight.status === 'failed' ? (
        <div className="card p-8 border-rose-200">
          <h2 className="font-medium text-rose-700">The report couldn't be written</h2>
          <p className="mt-2 text-sm text-slate-600">{insight.error || 'Unknown error.'}</p>
        </div>
      ) : insight.report ? (
        <Report report={insight.report} insight={insight} />
      ) : null}
    </div>
  );
}

function Report({ report, insight }: { report: InsightReport; insight: Insight }) {
  return (
    <div className="space-y-6">
      {/* Headline and health */}
      <div className="card overflow-hidden">
        <div className="h-1.5 flex">
          <span className="flex-1 bg-rose-400" /><span className="flex-1 bg-amber-300" />
          <span className="flex-1 bg-emerald-300" /><span className="flex-1 bg-sky-300" />
          <span className="flex-1 bg-violet-400" />
        </div>
        <div className="p-6 grid gap-6 md:grid-cols-[1fr_auto] items-start">
          <div>
            <p className="text-xs text-slate-500">{formatRange(insight.period_start, insight.period_end)}</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900 leading-snug">{report.headline}</h2>
            <p className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line">{report.overview}</p>
          </div>
          <div className="text-center md:min-w-[9rem] rounded-2xl bg-slate-50 p-4">
            <div className={`text-4xl font-semibold ${healthColour(report.health.score)}`}>{report.health.score}</div>
            <div className="text-xs text-slate-500">health out of 100</div>
            <div className="mt-2 text-sm font-medium text-slate-800">{report.health.verdict}</div>
          </div>
        </div>
      </div>

      {report.key_metrics.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {report.key_metrics.map((m, i) => (
            <div key={i} className="card p-4">
              <div className="text-xs text-slate-500">{m.metric}</div>
              <div className="mt-1 text-lg font-semibold text-slate-900">{m.value}</div>
              {m.trend && <div className="text-xs text-slate-500">{m.trend}</div>}
              <p className="mt-2 text-xs text-slate-600">{m.observation}</p>
            </div>
          ))}
        </div>
      )}

      <Section title="What's happening">
        <div className="divide-y divide-slate-100">
          {report.whats_happening.map((f, i) => (
            <div key={i} className="py-4 first:pt-0 last:pb-0">
              <h4 className="font-medium text-slate-900">{f.title}</h4>
              <p className="mt-1 text-sm text-slate-700 leading-relaxed">{f.detail}</p>
              <Evidence items={f.evidence} />
              {f.pages.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {f.pages.map((p) => (
                    <code key={p} className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{p}</code>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Section>

      {report.problems.length > 0 && (
        <Section title="Problems">
          <div className="space-y-3">
            {report.problems.map((p, i) => <ProblemCard key={i} problem={p} />)}
          </div>
        </Section>
      )}

      <div>
        <h3 className="text-lg font-semibold text-slate-900 mb-3">Expert opinions</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          {report.expert_opinions.map((e, i) => (
            <div key={i} className={`rounded-2xl border p-5 ${EXPERT_TINTS[i % EXPERT_TINTS.length]}`}>
              <div className="font-medium text-slate-900">{e.expert}</div>
              <div className="text-xs text-slate-500">{e.focus}</div>
              <p className="mt-3 text-sm text-slate-700 leading-relaxed">{e.opinion}</p>
              {e.recommendations.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-sm text-slate-800 list-disc pl-5">
                  {e.recommendations.map((r, j) => <li key={j}>{r}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>

      <Section title="Action plan">
        <ol className="space-y-4">
          {[...report.action_plan].sort((a, b) => a.priority - b.priority).map((a, i) => (
            <li key={i} className="flex gap-4">
              <span className="flex-none h-7 w-7 rounded-full bg-rose-500 text-white text-sm font-semibold flex items-center justify-center">
                {i + 1}
              </span>
              <div className="min-w-0">
                <h4 className="font-medium text-slate-900">{a.title}</h4>
                <p className="mt-1 text-sm text-slate-700">{a.why}</p>
                <p className="mt-1 text-sm text-slate-600"><span className="font-medium">How: </span>{a.how}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {a.expected_impact && <span className="badge bg-emerald-50 text-emerald-700">{a.expected_impact}</span>}
                  {a.effort && <span className="badge bg-slate-100 text-slate-600">Effort: {a.effort}</span>}
                  {a.owner && <span className="badge bg-violet-50 text-violet-700">{a.owner}</span>}
                  {a.timeframe && <span className="badge bg-amber-50 text-amber-700">{a.timeframe}</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <div className="grid gap-6 md:grid-cols-2">
        {report.watch_next.length > 0 && (
          <Section title="Watch next">
            <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {report.watch_next.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          </Section>
        )}
        {report.data_caveats.length > 0 && (
          <Section title="About the data">
            <ul className="space-y-1.5 text-sm text-slate-600 list-disc pl-5">
              {report.data_caveats.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          </Section>
        )}
      </div>

      <p className="text-xs text-slate-400">
        Written by {insight.model} from aggregated figures. Check the linked sessions before acting on a finding.
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-6">
      <h3 className="text-lg font-semibold text-slate-900 mb-4">{title}</h3>
      {children}
    </div>
  );
}

function Evidence({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 space-y-1 text-xs text-slate-500 list-disc pl-5">
      {items.map((e, i) => <li key={i}>{e}</li>)}
    </ul>
  );
}

function ProblemCard({ problem }: { problem: InsightProblem }) {
  return (
    <div className="rounded-xl border border-slate-100 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`badge capitalize ${SEVERITY[problem.severity] || SEVERITY.low}`}>{problem.severity}</span>
        <h4 className="font-medium text-slate-900">{problem.title}</h4>
      </div>
      <p className="mt-2 text-sm text-slate-700">{problem.impact}</p>
      {problem.likely_cause && (
        <p className="mt-1 text-sm text-slate-600"><span className="font-medium">Likely cause: </span>{problem.likely_cause}</p>
      )}
      <Evidence items={problem.evidence} />
      {problem.session_ids.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {problem.session_ids.map((id, i) => (
            <Link key={id} to={`/sessions/${id}`} className="text-rose-600 hover:underline">
              Watch session {i + 1}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
