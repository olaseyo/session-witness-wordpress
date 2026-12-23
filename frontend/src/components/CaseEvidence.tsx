import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { casesAPI, type CaseEvidence as Evidence, type EvidenceCount, type EvidenceRequest } from '@/services/api';
import { mmss } from '@/components/RecordingCard';

type Tab = 'overview' | 'errors' | 'network' | 'frustration' | 'sessions';

const VITAL_UNIT: Record<string, string> = { LCP: 'ms', INP: 'ms', FCP: 'ms', TTFB: 'ms', CLS: '' };
const VITAL_LIMITS: Record<string, [number, number]> = {
  LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25], FCP: [1800, 3000], TTFB: [800, 1800],
};

/**
 * Everything the session details panel shows, gathered across every session
 * linked to a case: who is affected, on what, where, and the errors, failed
 * requests and frustration behind it, with a short list of what to fix.
 */
export default function CaseEvidence({ caseId }: { caseId: string }) {
  const [data, setData] = useState<Evidence | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setData(null);
    setFailed(false);
    casesAPI.evidence(caseId).then(setData).catch(() => setFailed(true));
  }, [caseId]);

  if (failed) {
    return (
      <Card title="Evidence">
        <p className="text-sm text-slate-500">Couldn't load the evidence for this case. Refresh to try again.</p>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card title="Evidence">
        <div className="space-y-2 animate-pulse">
          <div className="h-4 bg-slate-100 rounded w-2/3" />
          <div className="h-4 bg-slate-100 rounded w-1/2" />
          <div className="h-24 bg-slate-100 rounded" />
        </div>
      </Card>
    );
  }
  if (data.sessions_analyzed === 0) {
    return (
      <Card title="Evidence">
        <p className="text-sm text-slate-500">
          {data.sessions_linked
            ? 'The sessions linked to this case are no longer stored (they passed your retention period).'
            : 'No sessions are linked to this case yet.'}
        </p>
      </Card>
    );
  }

  const fixes = whatToFix(data);
  const network = data.failed_requests.length + data.slow_requests.length;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'errors', label: 'Errors', count: data.errors.length },
    { id: 'network', label: 'Network', count: network },
    { id: 'frustration', label: 'Frustration', count: data.frustration.length },
    { id: 'sessions', label: 'Sessions', count: data.sessions_analyzed },
  ];
  const s = data.summary;
  const sessions = showAll ? data.sessions : data.sessions.slice(0, 15);

  return (
    <Card
      title="Evidence"
      subtitle={
        data.sessions_linked > data.sessions_analyzed
          ? `From the ${data.sessions_analyzed} most recent of ${data.sessions_linked} linked sessions`
          : `From ${data.sessions_analyzed} linked session${data.sessions_analyzed === 1 ? '' : 's'}`
      }
    >
      {fixes.length > 0 && (
        <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:p-4">
          <h3 className="text-sm font-semibold text-amber-900 mb-2">What to fix</h3>
          <ol className="space-y-1.5 text-sm text-amber-950 list-decimal pl-5">
            {fixes.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ol>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
        <Stat label="People affected" value={s.users} />
        <Stat label="Avg frustration" value={`${Math.round(s.avg_frustration)}/100`} tone={frustrationTone(s.avg_frustration)} />
        <Stat label="Errors" value={s.errors} tone={s.errors ? 'text-red-600' : undefined} />
        <Stat label="Avg duration" value={mmss(s.avg_duration)} />
        <Stat label="Pages viewed" value={s.page_views} />
        <Stat label="Events" value={s.events} />
        <Stat label="With replay" value={`${s.with_replay}/${data.sessions_analyzed}`} />
        <Stat
          label="Seen"
          value={s.first_seen && s.last_seen ? spanLabel(s.first_seen, s.last_seen) : '—'}
          small
        />
      </div>

      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto mb-4" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap px-2.5 pb-2 pt-1 text-sm border-b-[3px] -mb-px ${
              tab === t.id ? 'border-[#2f6fd6] font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
            {t.count ? <span className="ml-1 text-slate-400 font-normal">{t.count}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
            <Breakdown title="Browser" items={data.browsers} total={data.sessions_analyzed} />
            <Breakdown title="Operating system" items={data.os} total={data.sessions_analyzed} />
            <Breakdown title="Device" items={data.devices} total={data.sessions_analyzed} />
            <Breakdown title="Screen" items={data.screens} total={data.sessions_analyzed} />
            <Breakdown title="Location" items={data.locations} total={data.sessions_analyzed} />
            <Breakdown title="Pages visited" items={data.pages} total={data.sessions_analyzed} mono />
            <Breakdown title="Entry page" items={data.entry_pages} total={data.sessions_analyzed} mono />
            <Breakdown title="Exit page" items={data.exit_pages} total={data.sessions_analyzed} mono />
          </div>
          {data.vitals.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Web vitals (75th percentile)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {data.vitals.map((v) => (
                  <div key={v.metric} className="rounded-lg border border-slate-200 p-2.5" title={`${v.good} good · ${v.needs_improvement} need work · ${v.poor} poor`}>
                    <div className="text-xs text-slate-500">{v.metric}</div>
                    <div className={`font-mono text-sm font-semibold ${vitalTone(v.metric, v.p75)}`}>{vitalValue(v.metric, v.p75)}</div>
                    <div className="mt-1.5 flex h-1.5 rounded overflow-hidden bg-slate-100">
                      <span className="bg-green-500" style={{ flex: v.good }} />
                      <span className="bg-yellow-400" style={{ flex: v.needs_improvement }} />
                      <span className="bg-red-500" style={{ flex: v.poor }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'errors' &&
        (data.errors.length ? (
          <div className="space-y-3">
            {data.errors.map((e) => (
              <div key={e.message} className="p-3 bg-red-50 border border-red-200 rounded-lg min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="font-medium text-red-900 text-sm break-words min-w-0">{e.message}</div>
                  <WatchLink id={e.session_id} />
                </div>
                <div className="text-xs text-red-700 mt-1">
                  {e.occurrences}× in {plural(e.sessions, 'session')} · last {new Date(e.last_seen).toLocaleString()}
                  {e.pages.length > 0 && <> · {e.pages.slice(0, 3).join(', ')}</>}
                </div>
                {e.source && <div className="text-xs font-mono text-red-800 mt-1 break-all">{e.source}</div>}
                {e.stack ? (
                  <pre className="text-xs text-red-700 mt-2 whitespace-pre-wrap break-all max-h-40 overflow-y-auto bg-white/60 rounded p-2">{e.stack}</pre>
                ) : (
                  <p className="text-xs text-red-600/80 mt-1.5 italic">
                    No stack trace recorded. New occurrences will include one with the updated recorder.
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty>No errors in these sessions.</Empty>
        ))}

      {tab === 'network' &&
        (network ? (
          <div className="space-y-5">
            {data.failed_requests.length > 0 && (
              <RequestTable title="Failed requests" rows={data.failed_requests} kind="failed" />
            )}
            {data.slow_requests.length > 0 && (
              <RequestTable title="Slow requests (over 3 s)" rows={data.slow_requests} kind="slow" />
            )}
          </div>
        ) : (
          <Empty>No failed or slow requests in these sessions.</Empty>
        ))}

      {tab === 'frustration' &&
        (data.frustration.length ? (
          <div className="space-y-2">
            {data.frustration.map((f) => (
              <div key={`${f.type}|${f.selector}|${f.page}`} className="border border-slate-200 rounded-lg p-3 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${severityTone(f.severity)}`}>{f.severity}</span>
                    <span className="text-sm font-medium text-slate-800">{f.type.replace(/_/g, ' ')}</span>
                    <span className="text-xs text-slate-500">
                      {f.occurrences}× in {plural(f.sessions, 'session')}
                    </span>
                  </div>
                  <WatchLink id={f.session_id} />
                </div>
                <div className="text-xs text-slate-600 mt-1 font-mono break-all">
                  {f.page}
                  {f.selector && <span className="text-slate-400"> · {f.selector}</span>}
                </div>
                {f.context && <p className="text-xs text-slate-500 mt-1">{f.context}</p>}
              </div>
            ))}
          </div>
        ) : (
          <Empty>No frustration signals in these sessions.</Empty>
        ))}

      {tab === 'sessions' && (
        <div className="overflow-x-auto -mx-4 sm:mx-0">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="py-2 px-2 font-medium">Person</th>
                <th className="py-2 px-2 font-medium">Frustration</th>
                <th className="py-2 px-2 font-medium">Started</th>
                <th className="py-2 px-2 font-medium">Duration</th>
                <th className="py-2 px-2 font-medium">Pages</th>
                <th className="py-2 px-2 font-medium">Errors</th>
                <th className="py-2 px-2 font-medium">Browser · OS</th>
                <th className="py-2 px-2 font-medium">Location</th>
                <th className="py-2 px-2 font-medium">Exit page</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.map((x) => (
                <tr key={x.id} className="hover:bg-[#f0f5fd]">
                  <td className="py-2 px-2 max-w-[180px]">
                    <Link to={`/sessions/${x.id}`} className="text-[#2f6fd6] hover:underline truncate block" title="Watch this session">
                      {x.user || 'Anonymous'}
                    </Link>
                  </td>
                  <td className="py-2 px-2">
                    <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${frustrationBadge(x.frustration_score)}`}>{x.frustration_score}</span>
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap text-slate-600">{new Date(x.start_time).toLocaleString()}</td>
                  <td className="py-2 px-2 font-mono text-xs">{mmss(x.duration)}</td>
                  <td className="py-2 px-2">{x.page_views}</td>
                  <td className={`py-2 px-2 ${x.errors ? 'text-red-600 font-medium' : 'text-slate-400'}`}>{x.errors}</td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                    {[x.browser, x.os].filter(Boolean).join(' · ') || '—'}
                    {x.device && <span className="text-slate-400"> · {x.device}</span>}
                  </td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{x.location || '—'}</td>
                  <td className="py-2 px-2 font-mono text-xs text-slate-600 max-w-[160px] truncate" title={x.exit_page}>{x.exit_page || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.sessions.length > 15 && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm text-[#2f6fd6] hover:underline px-2">
              {showAll ? 'Show fewer' : `Show all ${data.sessions.length} sessions`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

/** A short, ranked list of the concrete problems the evidence points at. */
export function whatToFix(d: Evidence): ReactNode[] {
  const out: ReactNode[] = [];
  const n = d.sessions_analyzed;
  const e = d.errors[0];
  if (e) {
    out.push(
      <>
        Fix the error <Code>{clip(e.message, 90)}</Code>, hit in {plural(e.sessions, 'session')}
        {e.source ? <> at <Code>{clip(e.source, 70)}</Code></> : e.pages[0] ? <> on <Code>{e.pages[0]}</Code></> : null}.
      </>,
    );
  }
  const r = d.failed_requests[0];
  if (r) {
    out.push(
      <>
        <Code>{r.method} {clip(r.url, 70)}</Code> {r.status ? `returns ${r.status}` : 'fails without a response'}
        {r.error && !r.status ? ` (${clip(r.error, 60)})` : ''} in {plural(r.sessions, 'session')}.
      </>,
    );
  }
  const f = d.frustration[0];
  if (f) {
    const v = SIGNAL[f.type];
    out.push(
      <>
        People {v ? v.verb : `show ${f.type.replace(/_/g, ' ')} on`}{' '}
        {f.selector ? <Code>{clip(f.selector, 50)}</Code> : v?.object ?? 'the page'} on <Code>{f.page}</Code> in{' '}
        {plural(f.sessions, 'session')}{v?.advice ? `: ${v.advice}` : ''}.
      </>,
    );
  }
  const slow = d.slow_requests[0];
  if (slow) {
    out.push(
      <>
        Speed up <Code>{slow.method} {clip(slow.url, 70)}</Code>: it takes up to {(slow.max_ms! / 1000).toFixed(1)} s.
      </>,
    );
  }
  const poor = d.vitals.find((v) => vitalTone(v.metric, v.p75) === 'text-red-600');
  if (poor) {
    out.push(
      <>
        {poor.metric} is poor ({vitalValue(poor.metric, poor.p75)} at the 75th percentile) across these sessions.
      </>,
    );
  }
  // Where the problem concentrates, if it does.
  for (const [label, list] of [['browser', d.browsers], ['device', d.devices], ['operating system', d.os]] as const) {
    const top = list[0];
    if (n >= 4 && top && top.name !== 'Unknown' && top.count / n >= 0.8 && list.length > 1) {
      out.push(<>{Math.round((top.count / n) * 100)}% of affected sessions use {top.name} ({label}): test there first.</>);
      break;
    }
  }
  return out.slice(0, 5);
}

function RequestTable({ title, rows, kind }: { title: string; rows: EvidenceRequest[]; kind: 'failed' | 'slow' }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900 mb-2">{title}</h3>
      <div className="space-y-1.5">
        {rows.map((r) => (
          <div
            key={`${r.method}|${r.url}|${r.status}|${r.error}`}
            className={`flex items-start gap-3 rounded-lg border p-2.5 text-sm min-w-0 ${kind === 'failed' ? 'border-red-200 bg-red-50/50' : 'border-amber-200 bg-amber-50/50'}`}
          >
            <span className="font-mono text-xs font-semibold text-slate-700 w-12 flex-shrink-0 pt-0.5">{r.method}</span>
            <div className="min-w-0 flex-1">
              <div className="font-mono text-xs text-slate-800 break-all">{r.url || '(unknown URL)'}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {kind === 'failed'
                  ? [r.status ? `Status ${r.status}` : 'No response', r.error].filter(Boolean).join(' · ')
                  : `avg ${(r.avg_ms! / 1000).toFixed(1)} s · max ${(r.max_ms! / 1000).toFixed(1)} s`}
                {' · '}
                {r.occurrences}× in {plural(r.sessions, 'session')}
              </div>
            </div>
            <WatchLink id={r.session_id} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Breakdown({ title, items, total, mono }: { title: string; items: EvidenceCount[]; total: number; mono?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-slate-900 mb-2">{title}</h3>
      <ul className="space-y-1.5">
        {items.slice(0, 5).map((i) => {
          const pct = total ? Math.round((i.count / total) * 100) : 0;
          return (
            <li key={i.name} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className={`truncate text-slate-700 ${mono ? 'font-mono text-xs' : ''}`} title={i.name}>{i.name}</span>
                <span className="text-slate-500 text-xs whitespace-nowrap">
                  {i.count} · {pct}%
                </span>
              </div>
              <div className="h-1.5 rounded bg-slate-100 mt-1 overflow-hidden">
                <div className="h-full bg-[#2f6fd6]/70" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="bg-white rounded-lg shadow p-4 sm:p-6 min-w-0">
      <div className="mb-4">
        <h2 className="font-semibold text-gray-900">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

function Stat({ label, value, tone, small }: { label: string; value: ReactNode; tone?: string; small?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2 min-w-0">
      <div className="text-xs text-slate-500 truncate">{label}</div>
      <div className={`${small ? 'text-xs mt-1' : 'text-base'} font-semibold truncate ${tone ?? 'text-slate-900'}`}>{value}</div>
    </div>
  );
}

function WatchLink({ id }: { id: string }) {
  return (
    <Link to={`/sessions/${id}`} className="text-xs text-[#2f6fd6] hover:underline whitespace-nowrap flex-shrink-0">
      Watch ▸
    </Link>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-center text-sm text-slate-500 py-8">{children}</p>;
}

function Code({ children }: { children: ReactNode }) {
  return <code className="px-1 py-0.5 rounded bg-white/70 font-mono text-[12px] break-all">{children}</code>;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// How each frustration signal reads in "What to fix".
const SIGNAL: Record<string, { verb: string; object?: string; advice?: string }> = {
  rage_click: { verb: 'rage-click', advice: 'check it responds and shows feedback' },
  dead_click: { verb: 'click', object: 'something that does nothing', advice: 'make it work or stop it looking clickable' },
  error_click: { verb: 'hit an error clicking', advice: 'see the Errors tab for the stack' },
  error_retry: { verb: 'retry after an error at', advice: 'make the error clear and recoverable' },
  thrashed_cursor: { verb: 'thrash the cursor around', advice: 'the page may be confusing or stuck' },
  quick_back: { verb: 'leave straight away from', advice: "the page isn't what they expected" },
  slow_response: { verb: 'wait on slow responses at', advice: 'see slow requests on the Network tab' },
  network_failure: { verb: 'hit failed requests at', advice: 'see failed requests on the Network tab' },
};

function vitalValue(metric: string, v: number): string {
  if (VITAL_UNIT[metric] !== 'ms') return v.toFixed(3);
  return v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`;
}

function vitalTone(metric: string, v: number): string {
  const [good, poor] = VITAL_LIMITS[metric] ?? [Infinity, Infinity];
  return v <= good ? 'text-green-600' : v > poor ? 'text-red-600' : 'text-yellow-600';
}

function frustrationTone(score: number): string {
  if (score >= 60) return 'text-red-600';
  if (score >= 40) return 'text-amber-600';
  return 'text-green-600';
}

function frustrationBadge(score: number): string {
  if (score >= 80) return 'bg-red-100 text-red-700';
  if (score >= 60) return 'bg-orange-100 text-orange-700';
  if (score >= 40) return 'bg-yellow-100 text-yellow-700';
  return 'bg-green-100 text-green-700';
}

function severityTone(severity: string): string {
  switch (severity) {
    case 'critical': return 'bg-red-100 text-red-700';
    case 'high': return 'bg-orange-100 text-orange-700';
    case 'medium': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-blue-100 text-blue-700';
  }
}

function spanLabel(first: string, last: string): string {
  const a = new Date(first);
  const b = new Date(last);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return fmt(a) === fmt(b) ? fmt(a) : `${fmt(a)} – ${fmt(b)}`;
}
