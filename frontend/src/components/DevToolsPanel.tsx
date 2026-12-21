import { useEffect, useMemo, useRef, useState } from 'react';
import type { ErrorEvent, Event } from '@/types';
import type { ConsoleEntry } from './ReplayPlayer';

type Row = {
  key: string;
  timestamp: number;
  level: 'log' | 'info' | 'debug' | 'warn' | 'error';
  primary: string;
  secondary?: string;
  detail?: string;
};

interface Props {
  /** Session start (ms since epoch); times are shown relative to it. */
  start: number;
  /** Current playback time (ms since epoch), or 0 before the player starts. */
  current: number;
  console: ConsoleEntry[];
  events: Event[];
  errors: ErrorEvent[];
  onSeek: (timestamp: number) => void;
}

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const LEVEL_STYLE: Record<Row['level'], string> = {
  error: 'text-red-700 bg-red-50/60',
  warn: 'text-amber-800 bg-amber-50/60',
  info: 'text-slate-700',
  log: 'text-slate-700',
  debug: 'text-slate-500',
};

/**
 * Console and network activity for a replay, kept in step with the player:
 * rows after the playhead are dimmed, the latest past row is followed while
 * playing, and clicking a row seeks there.
 */
export default function DevToolsPanel({ start, current, console: logs, events, errors, onSeek }: Props) {
  const [tab, setTab] = useState<'console' | 'network'>('console');
  const [follow, setFollow] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);

  const consoleRows = useMemo<Row[]>(() => {
    const rows: Row[] = logs.map((l, i) => ({
      key: `c${i}`,
      timestamp: l.timestamp,
      level: (['error', 'warn', 'info', 'debug'].includes(l.level) ? l.level : 'log') as Row['level'],
      primary: l.text,
      detail: l.trace.length ? l.trace.join('\n') : undefined,
    }));
    // Uncaught errors are recorded separately from console output. Failed
    // requests are shown on the Network tab instead. The console recorder
    // also logs uncaught errors, so skip errors it already shows.
    const logged = (message: string, at: number) =>
      logs.some((l) => l.level === 'error' && Math.abs(l.timestamp - at) < 2000 && l.text.includes(message));
    for (const e of errors) {
      if (e.type === 'network_error') continue;
      const at = new Date(e.timestamp).getTime();
      if (logged(e.message, at)) continue;
      rows.push({
        key: `e${e.id}`,
        timestamp: at,
        level: 'error',
        primary: e.message,
        secondary: 'Uncaught',
        detail: e.stack || undefined,
      });
    }
    return rows.sort((a, b) => a.timestamp - b.timestamp);
  }, [logs, errors]);

  const networkRows = useMemo<Row[]>(
    () =>
      events
        .filter((e) => e.type === 'network' || e.type === 'network_error')
        .map((e) => {
          const p = e.properties ?? {};
          const status = p.status ? String(p.status) : p.error ? 'failed' : '';
          return {
            key: e.id,
            timestamp: new Date(e.timestamp).getTime(),
            level: (e.type === 'network_error' ? 'error' : 'log') as Row['level'],
            primary: `${p.method ?? 'GET'} ${p.requestUrl ?? ''}`,
            secondary: [status, p.duration != null ? `${p.duration} ms` : ''].filter(Boolean).join(' · '),
            detail: p.error ? String(p.error) : undefined,
          };
        })
        .sort((a, b) => a.timestamp - b.timestamp),
    [events],
  );

  const rows = tab === 'console' ? consoleRows : networkRows;
  const lastPast = current ? rows.reduce((idx, r, i) => (r.timestamp <= current ? i : idx), -1) : -1;

  useEffect(() => {
    if (!follow || lastPast < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-row="${lastPast}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [lastPast, follow, tab]);

  const tabButton = (t: 'console' | 'network', label: string, n: number) => (
    <button
      onClick={() => setTab(t)}
      className={`px-3 py-2 text-xs font-medium border-b-2 ${tab === t ? 'border-sky-500 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
    >
      {label} <span className="text-slate-400">{n}</span>
    </button>
  );

  return (
    <div className="bg-white rounded-lg shadow">
      <div className="flex items-center border-b border-slate-100 px-2">
        {tabButton('console', 'Console', consoleRows.length)}
        {tabButton('network', 'Network', networkRows.length)}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-500 pr-2">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Follow playback
        </label>
      </div>
      <div ref={listRef} className="max-h-72 overflow-y-auto font-mono text-xs">
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-slate-400 font-sans">
            {tab === 'console'
              ? 'No console output was recorded (the SDK records warnings and errors by default).'
              : 'No requests were recorded.'}
          </p>
        ) : (
          rows.map((r, i) => (
            <button
              key={r.key}
              data-row={i}
              onClick={() => onSeek(r.timestamp)}
              title="Jump to this moment"
              className={`w-full text-left flex gap-3 px-3 py-1.5 border-b border-slate-50 hover:bg-sky-50 ${LEVEL_STYLE[r.level]} ${
                current && r.timestamp > current ? 'opacity-40' : ''
              } ${i === lastPast ? 'ring-1 ring-inset ring-sky-300' : ''}`}
            >
              <span className="text-slate-400 shrink-0 w-11">{clock(r.timestamp - start)}</span>
              <span className="min-w-0 flex-1">
                <span className="break-all">{r.primary}</span>
                {r.secondary && <span className="ml-2 text-slate-400">{r.secondary}</span>}
                {r.detail && (
                  <details className="mt-1" onClick={(e) => e.stopPropagation()}>
                    <summary className="cursor-pointer text-slate-400">details</summary>
                    <pre className="whitespace-pre-wrap break-all text-[11px] text-slate-500">{r.detail}</pre>
                  </details>
                )}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
