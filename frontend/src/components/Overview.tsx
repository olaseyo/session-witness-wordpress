import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FunnelIcon,
  XMarkIcon,
  BookmarkIcon,
  ArrowPathIcon,
  ChevronDownIcon,
  QuestionMarkCircleIcon,
} from '@heroicons/react/24/outline';
import {
  VideoCameraIcon,
  FireIcon,
  InformationCircleIcon,
  FaceFrownIcon,
  CursorArrowRaysIcon,
  ArrowUturnLeftIcon,
  ArrowsPointingOutIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  SignalSlashIcon,
  BoltIcon,
  UsersIcon,
  UserPlusIcon,
  SignalIcon,
} from '@heroicons/react/24/solid';
import {
  overviewAPI,
  searchAPI,
  eventDefinitionsAPI,
  analyticsAPI,
  apiErrorMessage,
  type Overview as OverviewData,
  type OverviewCount,
  type SearchQuery,
  type SearchCondition,
  type Segment,
  type EventDefinition,
} from '@/services/api';
import type { Funnel, FunnelAnalysis } from '@/types';
import SearchBuilder from '@/components/SearchBuilder';
import { sessionsLink } from '@/utils/journey';

type Filters = { match: 'all' | 'any'; conditions: SearchCondition[] };
const NO_FILTERS: Filters = { match: 'all', conditions: [] };

/** Builds a link to the recordings matching the dashboard's filters plus a row's own. */
type LinkFn = (row: Parameters<typeof sessionsLink>[0], extra?: SearchCondition[]) => string;
const LinkContext = createContext<LinkFn>((row) => sessionsLink(row));
const useLink = () => useContext(LinkContext);

/** Opens the click heatmap of one page. */
const heatmapLink = (path: string) => `/analytics?tab=heatmaps&url=${encodeURIComponent(path)}`;

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const PERIODS = [
  { label: 'Last 24 hours', days: 1 },
  { label: 'Last 3 days', days: 3 },
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
];

const SIGNALS: Record<string, { label: string; help: string; Icon: Icon }> = {
  rage_click: { label: 'Rage clicks', help: 'Several fast clicks on the same spot.', Icon: FaceFrownIcon },
  dead_click: { label: 'Dead clicks', help: 'A click on something that did nothing.', Icon: CursorArrowRaysIcon },
  quick_back: { label: 'Quick backs', help: 'Left a page within seconds and went back.', Icon: ArrowUturnLeftIcon },
  thrashed_cursor: { label: 'Thrashed cursor', help: 'Erratic mouse movement, often confusion.', Icon: ArrowsPointingOutIcon },
  error_click: { label: 'Error clicks', help: 'A click that was followed by a JavaScript error.', Icon: ExclamationTriangleIcon },
  error_retry: { label: 'Retries after errors', help: 'Repeated the action that just failed.', Icon: ArrowPathIcon },
  slow_response: { label: 'Slow responses', help: 'Requests that took more than 3 seconds.', Icon: ClockIcon },
  network_failure: { label: 'Failed requests', help: 'Requests that failed or returned 5xx.', Icon: SignalSlashIcon },
};
const ALWAYS_SHOWN = ['rage_click', 'dead_click', 'quick_back'];

// Clarity-like palette: magenta, periwinkle, amber-brown, blue, green, violet.
const DONUT = ['#d946ef', '#8b7cf6', '#c97a2c', '#2f6fd6', '#46a383', '#a855f7'];
const NAVY = '#1c3a6b';
const BLUE = '#2f6fd6';

const pct = (n: number, total: number) => (total > 0 ? (100 * n) / total : 0);
const fmtPct = (v: number) => (v === 0 ? '0%' : v < 0.01 ? '< 0.01%' : `${v.toFixed(2)}%`);
const fmtDuration = (s: number) => (s < 60 ? `${Math.round(s)} sec` : `${(s / 60).toFixed(1)} min`);
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/** At-a-glance view of the current project: traffic, visitors, frustration, sources, devices, speed, pages and errors. */
export default function Overview({ projectId }: { projectId: string }) {
  const [days, setDays] = useState(3);
  const [data, setData] = useState<OverviewData | null>(null);
  const [failed, setFailed] = useState(false);
  const [applied, setApplied] = useState<Filters>(NO_FILTERS);
  const [draft, setDraft] = useState<SearchQuery>({ ...NO_FILTERS });
  const [panel, setPanel] = useState(false);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [segmentId, setSegmentId] = useState('');
  const [definitions, setDefinitions] = useState<EventDefinition[]>([]);

  useEffect(() => {
    if (!projectId) return;
    setApplied(NO_FILTERS);
    setSegmentId('');
    searchAPI.listSegments(projectId).then(setSegments).catch(() => setSegments([]));
    eventDefinitionsAPI.list(projectId).then(setDefinitions).catch(() => setDefinitions([]));
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    setFailed(false);
    overviewAPI
      .get(projectId, days, applied)
      .then((d) => live && setData(d))
      .catch((err) => {
        if (!live) return;
        setFailed(true);
        if (applied.conditions.length > 0) toast.error(apiErrorMessage(err, 'Those filters could not be applied'));
      });
    return () => {
      live = false;
    };
  }, [projectId, days, applied]);

  // Live users move; refresh the figures every minute while the page is open.
  useEffect(() => {
    if (!projectId) return;
    const t = setInterval(() => overviewAPI.get(projectId, days, applied).then(setData).catch(() => undefined), 60_000);
    return () => clearInterval(t);
  }, [projectId, days, applied]);

  // Rows with no value yet are left out rather than rejected.
  const complete = (q: SearchQuery): Filters => ({
    match: q.match === 'any' ? 'any' : 'all',
    conditions: q.conditions.filter((c) => c.number !== undefined || c.op === 'exists' || (c.value ?? '').trim() !== ''),
  });
  const openPanel = () => {
    setDraft({ ...applied, conditions: applied.conditions.length ? applied.conditions : [] });
    setPanel(true);
  };
  const apply = () => {
    setApplied(complete(draft));
    setSegmentId('');
    setPanel(false);
  };
  const clear = () => {
    setApplied(NO_FILTERS);
    setSegmentId('');
    setPanel(false);
  };
  const removeCondition = (i: number) => {
    setApplied((a) => ({ ...a, conditions: a.conditions.filter((_, j) => j !== i) }));
    setSegmentId('');
  };
  const chooseSegment = (id: string) => {
    setSegmentId(id);
    const seg = segments.find((x) => x.id === id);
    setApplied(seg ? complete({ match: seg.filters.match, conditions: seg.filters.conditions ?? [] }) : NO_FILTERS);
  };
  const saveSegment = async () => {
    const name = window.prompt('Name this segment');
    if (!name?.trim()) return;
    try {
      const seg = await searchAPI.createSegment(projectId, name.trim(), { ...applied });
      setSegments((list) => [seg, ...list]);
      setSegmentId(seg.id);
      toast.success('Segment saved');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save the segment'));
    }
  };

  const link: LinkFn = (row, extra) => sessionsLink(row, days, applied, extra);
  const active = applied.conditions.length;

  return (
    <section className="space-y-5">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          onClick={() => (panel ? setPanel(false) : openPanel())}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-lg text-[15px] font-medium text-white shadow-sm bg-gradient-to-r from-[#5b55d6] to-[#3f72d8] hover:brightness-110"
        >
          <FunnelIcon className="w-5 h-5" />
          Filters{active ? ` (${active})` : ''}
        </button>
        <Dropdown value={segmentId} onChange={chooseSegment} label="Segment" outlined
          options={[{ value: '', label: segments.length ? 'Segments' : 'No segments' }, ...segments.map((sg) => ({ value: sg.id, label: sg.name }))]} />
        <Dropdown value={String(days)} onChange={(v) => setDays(Number(v))} label="Period"
          options={PERIODS.map((p) => ({ value: String(p.days), label: p.label }))} />
        {applied.conditions.map((c, i) => (
          <span key={i} className="inline-flex items-center gap-2 h-10 pl-3.5 pr-2 rounded-lg bg-[#dfe7f7] text-[15px] text-[#1c3a6b] max-w-full">
            <span className="truncate">{applied.match === 'any' && i > 0 ? 'or ' : ''}{describe(c, definitions)}</span>
            <button onClick={() => removeCondition(i)} aria-label="Remove filter" className="p-1 rounded hover:bg-white/60">
              <XMarkIcon className="w-4 h-4" />
            </button>
          </span>
        ))}
        <button onClick={saveSegment} disabled={active === 0 || !!segmentId}
          className="inline-flex items-center gap-1.5 h-10 px-3 text-[15px] font-medium text-slate-800 rounded-lg hover:bg-white/60 disabled:text-slate-400 disabled:hover:bg-transparent">
          <BookmarkIcon className="w-5 h-5" /> Save as segment
        </button>
        <button onClick={clear} disabled={active === 0}
          className="inline-flex items-center gap-1.5 h-10 px-3 text-[15px] font-medium text-slate-800 rounded-lg hover:bg-white/60 disabled:text-slate-400 disabled:hover:bg-transparent">
          <ArrowPathIcon className="w-5 h-5 -scale-x-100" /> Clear
        </button>
      </div>

      {panel && (
        <div className="bg-white rounded-2xl shadow-[0_4px_24px_-8px_rgba(79,70,229,0.2)] p-4 sm:p-5 space-y-4">
          <SearchBuilder query={draft} onChange={setDraft} definitions={definitions} />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setPanel(false)} className="btn-ghost">Cancel</button>
            <button onClick={apply} className="btn-primary">Apply</button>
          </div>
        </div>
      )}

      {failed && !data && <Panel>The overview couldn't be loaded. Try again in a moment.</Panel>}
      {!data && !failed && <Panel>Loading…</Panel>}
      {data && (
        <LinkContext.Provider value={link}>
          <OverviewBody data={data} projectId={projectId} days={days} filtered={active > 0} />
        </LinkContext.Provider>
      )}
    </section>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="bg-white rounded-2xl p-8 text-center text-[15px] text-slate-500">{children}</div>;
}

function Dropdown({ value, onChange, options, label, outlined }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label: string;
  outlined?: boolean;
}) {
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`appearance-none h-10 pl-4 pr-10 rounded-lg text-[15px] font-medium text-[#1c3a6b] cursor-pointer max-w-[14rem] truncate focus:outline-none focus:ring-2 focus:ring-[#3f72d8]/40 ${
          outlined ? 'bg-white border-2 border-[#3f72d8]' : 'bg-[#dfe7f7] border-0'
        }`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <ChevronDownIcon className="w-4 h-4 text-[#1c3a6b] absolute right-3.5 pointer-events-none" />
    </label>
  );
}

const FIELD_LABELS: Record<string, string> = {
  url: 'Visited', clicked: 'Clicked', custom_event: 'Tracked event', event_property: 'Event property', user: 'User',
  trait: 'Trait', signal: 'Had signal', error: 'Error contains', frustration_score: 'Frustration score',
  duration: 'Duration (s)', page_views: 'Pages', error_count: 'Errors', browser: 'Browser', os: 'OS',
  device_type: 'Device', country: 'Country', defined_event: 'Performed',
};
const OPS: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤', eq: '=', equals: 'is', contains: 'contains', exists: 'exists' };

/** One filter as a short phrase, e.g. "Browser: Safari" or "Duration (s) ≥ 120". */
function describe(c: SearchCondition, defs: EventDefinition[]): string {
  const label = FIELD_LABELS[c.field] ?? c.field;
  const value = c.field === 'defined_event' ? defs.find((d) => d.id === c.value)?.name ?? 'an event'
    : c.field === 'signal' ? SIGNALS[c.value ?? '']?.label ?? c.value : c.value;
  if (c.number !== undefined) {
    return [c.negate ? 'Not' : '', label, c.key ?? '', OPS[c.op ?? ''] ?? c.op ?? '', String(c.number)].filter(Boolean).join(' ');
  }
  return `${c.negate ? 'Not ' : ''}${label}${c.key ? ` ${c.key}` : ''}: ${value ?? ''}`;
}

function OverviewBody({ data, projectId, days, filtered }: { data: OverviewData; projectId: string; days: number; filtered: boolean }) {
  const total = data.sessions;
  const t = data.trend;
  return (
    <>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
        <Kpi label="Sessions" value={total.toLocaleString()} sub={plural(data.users.unique, 'unique visitor')} series={t.map((b) => b.sessions)} />
        <Kpi label="Pages per session" value={data.pages_per_session.toFixed(2)} sub="average" series={t.map((b) => b.pages_per_session)} />
        <Kpi label="Scroll depth" value={`${data.scroll_depth.toFixed(2)}%`} sub="average deepest point" series={t.map((b) => b.scroll_depth)} />
        <Kpi label="Active time" value={fmtDuration(data.avg_duration)} sub="average per session" series={t.map((b) => b.avg_duration)} />
      </div>

      {total === 0 ? (
        <Panel>{filtered ? 'No sessions match these filters in this period.' : 'No sessions in this period yet.'}</Panel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 min-[1400px]:grid-cols-3 gap-x-6 gap-y-7">
          <UsersCard data={data} />
          <InsightsCard data={data} />
          <EventsCard data={data} />
          <FunnelCard projectId={projectId} days={days} />
          <TrafficCard data={data} />
          <TechCard data={data} />
          <PerformanceCard data={data} />
          <PagesCard data={data} />
          <ErrorsCard data={data} />
        </div>
      )}
    </>
  );
}

// ── Building blocks ──────────────────────────────────────────────────────────

const CARD_SHADOW = 'shadow-[0_6px_24px_-10px_rgba(79,70,229,0.22)]';

function Kpi({ label, value, sub, series }: { label: string; value: string; sub: string; series: number[] }) {
  return (
    <div className={`bg-white rounded-2xl ${CARD_SHADOW} px-5 pt-4 pb-3 flex flex-col min-w-0`}>
      <p className="text-[15px] font-medium text-slate-700">{label}</p>
      <p className="mt-1 text-[28px] leading-tight font-bold tracking-tight tabular-nums" style={{ color: NAVY }}>{value}</p>
      <p className="text-sm italic text-slate-500 truncate">{sub}</p>
      <Sparkline values={series} />
    </div>
  );
}

/** A small line of the trend across the period. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 24}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-2 w-full h-9" aria-hidden="true">
      <polyline points={`0,30 ${pts} 100,30`} fill="#ecebfd" stroke="none" />
      <polyline points={pts} fill="none" stroke="#7b6cf6" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Help({ text }: { text: string }) {
  return (
    <span title={text} className="text-slate-500 hover:text-slate-700 cursor-help flex-shrink-0" aria-label={text}>
      <InformationCircleIcon className="w-[18px] h-[18px]" />
    </span>
  );
}

/** A dashboard card. With tabs, the tabs sit on top of the card like folder tabs. */
function Card({ title, help, tabs, tab, onTab, toolbar, children }: {
  title?: string;
  help?: string;
  tabs?: string[];
  tab?: string;
  onTab?: (t: string) => void;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const firstActive = tabs && tab === tabs[0];
  return (
    <div className="flex flex-col min-w-0 lg:h-[520px]">
      {tabs && (
        <div className="flex gap-1.5 overflow-x-auto overflow-y-hidden flex-shrink-0" role="tablist">
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={t === tab}
              onClick={() => onTab?.(t)}
              className={`px-3.5 2xl:px-5 pt-3 pb-2.5 rounded-t-2xl text-[14px] 2xl:text-[15px] whitespace-nowrap transition-colors ${
                t === tab ? 'bg-white text-slate-900 font-semibold' : 'bg-white/55 text-slate-600 hover:bg-white/85'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <div className={`flex-1 min-h-0 bg-white ${firstActive ? 'rounded-2xl rounded-tl-none' : 'rounded-2xl'} ${CARD_SHADOW} flex flex-col relative`}>
        {tabs && help && (
          <span className="absolute top-4 right-5"><Help text={help} /></span>
        )}
        {(title || toolbar) && (
          <header className="flex items-center gap-2 px-5 sm:px-6 pt-5 pb-1 min-w-0">
            {title && <h3 className="text-[17px] font-semibold text-slate-900 truncate">{title}</h3>}
            {help && !tabs && <Help text={help} />}
            {toolbar && <div className="ml-auto flex items-center gap-2">{toolbar}</div>}
          </header>
        )}
        <div className={`flex-1 min-h-0 lg:overflow-y-auto px-5 sm:px-6 pb-5 ${tabs ? 'pt-11' : 'pt-3'}`}>{children}</div>
      </div>
    </div>
  );
}

/** Camera (recordings) and flame (heatmap) shortcuts at the end of a row. */
function Actions({ watch, heat, label }: { watch?: string; heat?: string; label: string }) {
  return (
    <span className="flex items-center gap-3 flex-shrink-0">
      {watch ? (
        <Link to={watch} title={`Recordings: ${label}`} aria-label={`Recordings: ${label}`} className="hover:opacity-75" style={{ color: BLUE }}>
          <VideoCameraIcon className="w-6 h-6" />
        </Link>
      ) : (
        <span className="w-6" />
      )}
      {heat !== undefined &&
        (heat ? (
          <Link to={heat} title={`Heatmap: ${label}`} aria-label={`Heatmap: ${label}`} className="hover:opacity-75" style={{ color: BLUE }}>
            <FireIcon className="w-6 h-6" />
          </Link>
        ) : (
          <span className="w-6" />
        ))}
    </span>
  );
}

/** A lilac circle with an icon, as on Clarity's insight boxes. */
function IconDot({ Icon, size = 'md' }: { Icon: Icon; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'w-10 h-10' : 'w-12 h-12';
  return (
    <span className={`${box} rounded-full bg-[#ecebfd] text-[#7b6cf6] flex items-center justify-center flex-shrink-0`}>
      <Icon className={size === 'sm' ? 'w-5 h-5' : 'w-6 h-6'} />
    </span>
  );
}

/** A bordered box with a large figure, as on Clarity's insights and funnel cards. */
function MetricBox({ Icon, value, sub, watch, label }: { Icon?: Icon; value: string; sub: string; watch?: string; label: string }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200/90 px-4 sm:px-5 py-3.5">
      {Icon && <IconDot Icon={Icon} />}
      <div className="flex-1 min-w-0">
        <p className="text-[28px] leading-tight font-bold tabular-nums" style={{ color: NAVY }}>{value}</p>
        <p className="text-[15px] italic text-slate-500 truncate">{sub}</p>
      </div>
      {watch !== undefined && <Actions watch={watch} label={label} />}
    </div>
  );
}

function Empty({ text, hint }: { text: string; hint?: ReactNode }) {
  return (
    <div className="h-full min-h-[14rem] flex flex-col items-center justify-center text-center px-4">
      <span className="w-20 h-20 rounded-full bg-[#ecebfd] text-[#8b7cf6] flex items-center justify-center mb-4">
        <QuestionMarkCircleIcon className="w-10 h-10" />
      </span>
      <p className="text-[17px] font-semibold text-slate-800">{text}</p>
      {hint && <p className="mt-2 text-[15px] text-slate-500">{hint}</p>}
    </div>
  );
}

/** Rows with a thick proportional bar, a count, and recording/heatmap shortcuts. */
function BarRows({ rows, color, link, heat, empty, wrap }: {
  rows: OverviewCount[];
  color: string;
  link?: (key: string) => string | undefined;
  heat?: (key: string) => string | undefined;
  empty: ReactNode;
  wrap?: boolean;
}) {
  if (rows.length === 0) return <>{empty}</>;
  const max = Math.max(...rows.map((r) => r.sessions), 1);
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.key} className="min-w-0">
          <p className={`text-[15px] text-slate-800 ${wrap ? 'break-all' : 'truncate'}`} title={r.key}>{r.key}</p>
          <div className="mt-1.5 flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <div className="h-4 rounded-[5px]" style={{ width: `max(4px, ${(100 * r.sessions) / max}%)`, background: color }} />
            </div>
            <span className="w-16 text-right text-[15px] tabular-nums text-slate-800">{r.sessions.toLocaleString()}</span>
            <Actions watch={link?.(r.key)} heat={heat ? heat(r.key) ?? '' : undefined} label={r.key} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A ring chart with small gaps between slices. */
function Donut({ slices, label }: { slices: { value: number; color: string }[]; label: string }) {
  const total = slices.reduce((n, s) => n + s.value, 0) || 1;
  const gap = slices.filter((s) => s.value > 0).length > 1 ? 1.2 : 0;
  let offset = 0;
  return (
    <svg viewBox="0 0 42 42" className="w-44 h-44 -rotate-90 mx-auto" role="img" aria-label={label}>
      {slices.map((s, i) => {
        const share = (100 * s.value) / total;
        const len = Math.max(0, share - gap);
        const el = (
          <circle key={i} cx="21" cy="21" r="15.9" fill="none" stroke={s.color} strokeWidth="5"
            strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={-offset} pathLength={100} />
        );
        offset += share;
        return el;
      })}
    </svg>
  );
}

/** Legend rows under a ring chart: dot, name, share, sessions, recordings. */
function LegendRows({ rows, total, link }: {
  rows: { key: string; label?: string; sessions: number; color: string; to?: string }[];
  total: number;
  link?: boolean;
}) {
  return (
    <ul className="mt-6 space-y-4">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-3 text-[15px] min-w-0">
          <span className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ background: r.color }} />
          <span className="flex-1 min-w-0 truncate text-slate-800">{r.label ?? r.key}</span>
          <span className="w-[4.5rem] text-right tabular-nums text-slate-700 whitespace-nowrap">{fmtPct(pct(r.sessions, total))}</span>
          <span className="w-16 2xl:w-32 tabular-nums text-slate-700 whitespace-nowrap">
            {r.sessions.toLocaleString()}<span className="hidden 2xl:inline"> session{r.sessions === 1 ? '' : 's'}</span>
          </span>
          {link && <Actions watch={r.to} label={r.label ?? r.key} />}
        </li>
      ))}
    </ul>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex items-center gap-3 text-[15px] text-slate-700 cursor-pointer select-none">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`relative w-11 h-6 rounded-full border-2 transition-colors ${on ? 'bg-[#3f72d8] border-[#3f72d8]' : 'bg-white border-slate-500'}`}
      >
        <span className={`absolute top-0.5 w-4 h-4 rounded-full transition-all ${on ? 'left-[22px] bg-white' : 'left-0.5 bg-slate-600'}`} />
      </button>
      <span className="text-slate-600 w-6">{on ? 'On' : 'Off'}</span>
    </label>
  );
}

// ── Cards ────────────────────────────────────────────────────────────────────

function UsersCard({ data }: { data: OverviewData }) {
  const link = useLink();
  const [tab, setTab] = useState('Visitors overview');
  const { live, unique, new_sessions, returning_sessions } = data.users;
  const visits = new_sessions + returning_sessions;
  const e = data.engagement;
  const engaged = e.quick + e.engaged + e.deep;
  const tiers = [
    { key: 'deep', label: 'Deep visits', sessions: e.deep, color: DONUT[1], extra: [{ field: 'duration', op: 'gte', number: 120 }] },
    { key: 'engaged', label: 'Engaged visits', sessions: e.engaged, color: DONUT[2],
      extra: [{ field: 'duration', op: 'gte', number: 15 }, { field: 'duration', op: 'lt', number: 120 }] },
    { key: 'quick', label: 'Quick looks', sessions: e.quick, color: DONUT[0], extra: [{ field: 'duration', op: 'lt', number: 15 }] },
  ];
  return (
    <Card
      tabs={['Visitors overview', 'Engagement']}
      tab={tab}
      onTab={setTab}
      help={tab === 'Engagement'
        ? 'Sessions by time on site. Quick looks: under 15 seconds. Engaged: 15 seconds to 2 minutes. Deep visits: 2 minutes or more.'
        : "New sessions are a visitor's first recorded visit; returning ones follow an earlier visit."}
    >
      {tab === 'Engagement' ? (
        <>
          <Donut label="Sessions by engagement" slices={tiers.map((t) => ({ value: t.sessions, color: t.color }))} />
          <LegendRows link total={engaged}
            rows={tiers.map((t) => ({ ...t, to: t.sessions > 0 ? link({}, t.extra) : undefined }))} />
        </>
      ) : (
        <div className="space-y-3.5">
          <MetricBox Icon={SignalIcon} value={live.toLocaleString()} sub="live now (last 2 minutes)" label="live visitors" />
          <MetricBox Icon={UsersIcon} value={unique.toLocaleString()} sub="unique visitors" watch={link({})} label="all sessions" />
          <MetricBox Icon={UserPlusIcon} value={fmtPct(pct(new_sessions, visits))} sub={`new visitors · ${plural(new_sessions, 'session')}`} label="new visitors" />
          <MetricBox Icon={ArrowPathIcon} value={fmtPct(pct(returning_sessions, visits))} sub={`returning · ${plural(returning_sessions, 'session')}`} label="returning visitors" />
        </div>
      )}
    </Card>
  );
}

function InsightsCard({ data }: { data: OverviewData }) {
  const link = useLink();
  const found = new Map(data.signals.map((s) => [s.key, s.sessions]));
  const keys = [...ALWAYS_SHOWN, ...data.signals.map((s) => s.key).filter((k) => !ALWAYS_SHOWN.includes(k) && SIGNALS[k])];
  return (
    <Card title="Insights" help="Share of sessions with each frustration signal. Open the camera to watch those sessions.">
      <div className="space-y-5">
        {keys.map((k) => {
          const n = found.get(k) ?? 0;
          const meta = SIGNALS[k];
          return (
            <div key={k}>
              <p className="flex items-center gap-2 mb-2 text-[15px] font-semibold text-slate-800">
                {meta.label} <Help text={meta.help} />
              </p>
              <MetricBox Icon={meta.Icon} value={fmtPct(pct(n, data.sessions))} sub={plural(n, 'session')}
                watch={n > 0 ? link({ signal: k }) : undefined} label={meta.label.toLowerCase()} />
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** Defined events (from Analytics) and how many sessions performed each. */
function EventsCard({ data }: { data: OverviewData }) {
  const link = useLink();
  const [asPct, setAsPct] = useState(false);
  const events = data.defined_events;
  return (
    <Card title="Defined events" help="Actions you defined under Analytics, such as sign-ups or reaching checkout.">
      {events.length === 0 ? (
        <Empty text="No events defined yet" hint={<Link to="/analytics?tab=events" className="text-[#3f72d8] font-medium hover:underline">Define one in Analytics</Link>} />
      ) : (
        <>
          <Toggle on={asPct} onChange={setAsPct} label="Show percentage of sessions" />
          <ul className="mt-2 divide-y divide-slate-200">
            {events.map((ev) => (
              <li key={ev.id} className="flex items-center gap-4 py-4">
                <IconDot Icon={BoltIcon} size="sm" />
                <span className="flex-1 min-w-0 truncate text-[15px] text-slate-800">{ev.name}</span>
                <span className="text-[15px] tabular-nums text-slate-700 whitespace-nowrap">
                  {asPct ? fmtPct(pct(ev.sessions, data.sessions)) : plural(ev.sessions, 'session')}
                </span>
                <Actions watch={ev.sessions > 0 ? link({}, [{ field: 'defined_event', value: ev.id }]) : undefined} label={ev.name} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** A saved funnel's conversion over the period. Dashboard filters don't apply here. */
function FunnelCard({ projectId, days }: { projectId: string; days: number }) {
  const link = useLink();
  const [funnels, setFunnels] = useState<Funnel[] | null>(null);
  const [id, setId] = useState('');
  const [result, setResult] = useState<FunnelAnalysis | null>(null);

  useEffect(() => {
    analyticsAPI.listFunnels(projectId).then((list) => {
      setFunnels(list);
      setId((cur) => (list.some((f) => f.id === cur) ? cur : list[0]?.id ?? ''));
    }).catch(() => setFunnels([]));
  }, [projectId]);

  useEffect(() => {
    if (!id) return setResult(null);
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 3600 * 1000);
    analyticsAPI.analyzeFunnel(id, start.toISOString(), end.toISOString()).then(setResult).catch(() => setResult(null));
  }, [id, days]);

  const steps = result?.steps ?? [];
  const first = steps[0]?.sessions_entered ?? 0;
  const last = steps.length ? steps[steps.length - 1].sessions_entered : 0;
  const toConvert = steps.slice(0, -1).reduce((s, st) => s + (st.avg_time_to_next || 0), 0);
  return (
    <Card title="Funnels" help="Conversion through a saved funnel. Dashboard filters don't apply to this card.">
      {funnels === null ? (
        <p className="text-[15px] text-slate-400 py-8 text-center">Loading…</p>
      ) : funnels.length === 0 ? (
        <Empty text="No funnels yet" hint={<Link to="/analytics" className="text-[#3f72d8] font-medium hover:underline">Create one in Analytics</Link>} />
      ) : (
        <>
          <label className="relative block">
            <span className="sr-only">Funnel</span>
            <select value={id} onChange={(e) => setId(e.target.value)}
              className="appearance-none w-full h-12 pl-4 pr-10 rounded-lg border border-slate-300 border-b-2 border-b-slate-500 bg-white text-[17px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#3f72d8]/40">
              {funnels.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
            <ChevronDownIcon className="w-5 h-5 text-slate-700 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          </label>
          <div className="grid grid-cols-3 gap-3 mt-3">
            {[
              { v: fmtPct(pct(last, first)).replace('.00%', '%'), l: 'Conversion rate' },
              { v: last.toLocaleString(), l: 'Sessions converted' },
              { v: last > 0 && toConvert > 0 ? fmtDuration(toConvert) : '–', l: 'Average time to convert' },
            ].map((s) => (
              <div key={s.l} className="rounded-xl border border-slate-200/90 px-1.5 py-4 text-center min-w-0">
                <p className="text-[22px] 2xl:text-[28px] leading-tight font-bold tabular-nums whitespace-nowrap" style={{ color: NAVY }}>{s.v}</p>
                <p className="text-sm italic text-slate-500">{s.l}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 space-y-3">
            {steps.map((st, i) => {
              const reached = st.sessions_entered;
              const share = pct(reached, first);
              return (
                <div key={i} className="rounded-xl border border-slate-200/90 px-4 py-4 min-w-0">
                  <div className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className="font-semibold text-slate-900 truncate">{st.step.name}</span>
                    {i === 0 && <span className="text-slate-600 whitespace-nowrap">100% of {plural(first, 'session')}</span>}
                  </div>
                  <div className="mt-3 flex h-6 rounded-md overflow-hidden" style={{ background: '#0a0b5c' }}>
                    <div style={{ width: `${share}%`, background: '#7f7cf1' }} />
                  </div>
                  <ul className="mt-3 space-y-2 text-[15px] text-slate-700">
                    <li className="flex items-center gap-3">
                      <span className="w-3.5 h-3.5 rounded-full bg-[#7f7cf1] flex-shrink-0" />
                      <span className="flex-1 min-w-0 truncate">{fmtPct(share).replace('.00%', '%')} reached<span className="hidden 2xl:inline"> this step</span></span>
                      <span className="tabular-nums whitespace-nowrap">{reached.toLocaleString()}</span>
                      <Actions watch={reached > 0 ? link({ url: st.step.url_match }) : undefined}
                        heat={st.step.url_match && !st.step.url_match.includes('*') ? heatmapLink(st.step.url_match) : ''} label={st.step.name} />
                    </li>
                    {i > 0 && (
                      <li className="flex items-center gap-3">
                        <span className="w-3.5 h-3.5 rounded-full bg-[#0a0b5c] flex-shrink-0" />
                        <span className="flex-1 min-w-0 truncate">{fmtPct(100 - share).replace('.00%', '%')} didn't reach<span className="hidden 2xl:inline"> this step</span></span>
                        <span className="tabular-nums whitespace-nowrap">{(first - reached).toLocaleString()}</span>
                        <span className="w-[60px]" />
                      </li>
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}

const TRAFFIC = {
  Referrer: { color: '#2f6fd6', field: 'referrers' },
  Channel: { color: '#46a383', field: 'channels' },
  Campaign: { color: '#c97a2c', field: 'campaigns' },
  Source: { color: '#d946ef', field: 'sources' },
} as const;

function TrafficCard({ data }: { data: OverviewData }) {
  const [tab, setTab] = useState<keyof typeof TRAFFIC>('Referrer');
  const t = TRAFFIC[tab];
  const rows = data[t.field];
  return (
    <Card tabs={Object.keys(TRAFFIC)} tab={tab} onTab={(v) => setTab(v as keyof typeof TRAFFIC)}
      help="Where each session's first page was reached from. Campaign and Source come from utm_ parameters.">
      <BarRows rows={rows} color={t.color}
        empty={<Empty text="No data available"
          hint={tab === 'Campaign' || tab === 'Source' ? `No landing pages with utm_${tab.toLowerCase()} in this period.` : undefined} />} />
    </Card>
  );
}

function TechCard({ data }: { data: OverviewData }) {
  const link = useLink();
  const [tab, setTab] = useState('Browsers');
  const field = { Browsers: 'browser', Devices: 'device_type', 'Operating systems': 'os' }[tab] as 'browser' | 'device_type' | 'os';
  const all = { Browsers: data.browsers, Devices: data.devices, 'Operating systems': data.operating_systems }[tab] ?? [];
  const top = all.slice(0, 5);
  const rest = all.slice(5).reduce((n, r) => n + r.sessions, 0);
  const rows = (rest > 0 ? [...top, { key: 'Other', sessions: rest }] : top).map((r, i) => ({
    ...r,
    label: field === 'device_type' ? r.key.charAt(0).toUpperCase() + r.key.slice(1) : r.key,
    color: DONUT[i % DONUT.length],
    to: r.key !== 'Other' && r.key !== 'Unknown' ? link({ [field]: r.key }) : undefined,
  }));
  return (
    <Card tabs={['Browsers', 'Devices', 'Operating systems']} tab={tab} onTab={setTab}>
      {rows.length === 0 ? (
        <Empty text="No data available" />
      ) : (
        <>
          <Donut label={`${tab} share`} slices={rows.map((r) => ({ value: r.sessions, color: r.color }))} />
          <LegendRows rows={rows} total={data.sessions} link />
        </>
      )}
    </Card>
  );
}

const VITALS = [
  { key: 'lcp', label: 'LCP (Largest Contentful Paint)', split: (v: number) => (v >= 1000 ? [(v / 1000).toFixed(1), 's'] : [String(Math.round(v)), 'ms']) },
  { key: 'inp', label: 'INP (Interaction to Next Paint)', split: (v: number) => [String(Math.round(v)), 'ms'] },
  { key: 'cls', label: 'CLS (Cumulative Layout Shift)', split: (v: number) => [v.toFixed(3), ''] },
] as const;

const RATING = {
  good: { text: 'good', color: '#3a8a2a' },
  needs_improvement: { text: 'needs improvement', color: '#e56b2c' },
  poor: { text: 'poor', color: '#c4291c' },
} as const;

function PerformanceCard({ data }: { data: OverviewData }) {
  const p = data.performance;
  return (
    <Card title="Performance overview">
      {p.samples === 0 || p.score === null ? (
        <Empty text="No data available" hint="Page-speed data appears once visitors load pages with the SDK installed." />
      ) : (
        <>
          <div className="flex items-center gap-4 rounded-xl border border-slate-200/90 px-4 py-4">
            <span className="text-[32px] 2xl:text-[40px] leading-none font-bold tabular-nums whitespace-nowrap" style={{ color: NAVY }}>{p.score}/100</span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[15px] 2xl:text-[17px] font-semibold text-slate-900 whitespace-nowrap">
                Performance score
                <Help text="Core Web Vitals from real visits, at the 75th percentile. Good loads count fully, needs-improvement loads half." />
              </p>
              <p className="text-[15px] italic text-slate-600">from {plural(p.samples, 'pageview')}</p>
            </div>
          </div>
          <div className="mt-4 flex h-7 gap-1 rounded-md overflow-hidden">
            <div style={{ width: `${pct(p.good, p.samples)}%`, background: RATING.good.color }} />
            <div style={{ width: `${pct(p.needs_improvement, p.samples)}%`, background: RATING.needs_improvement.color }} />
            <div style={{ width: `${pct(p.poor, p.samples)}%`, background: RATING.poor.color }} />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-slate-700">
            <span className="inline-flex items-center gap-2"><Dot color={RATING.good.color} />{pct(p.good, p.samples).toFixed(1)}% good</span>
            <span className="inline-flex items-center gap-2"><Dot color={RATING.needs_improvement.color} />{pct(p.needs_improvement, p.samples).toFixed(1)}% needs improvement</span>
            <span className="inline-flex items-center gap-2">
              <ExclamationTriangleIcon className="w-4 h-4" style={{ color: RATING.poor.color }} />{pct(p.poor, p.samples).toFixed(1)}% poor
            </span>
          </div>
          <p className="mt-5 mb-3 text-[17px] text-slate-800">Performance score breakdown</p>
          <div className="space-y-3">
            {VITALS.map((v) => {
              const vital = p[v.key];
              const r = vital.rating ? RATING[vital.rating] : null;
              const [num, unit] = vital.p75 === null ? ['—', ''] : v.split(vital.p75);
              return (
                <div key={v.key} className="flex items-center gap-3 rounded-xl border border-slate-200/90 px-4 py-3.5">
                  <span className="w-[6.5rem] flex-shrink-0 font-bold tabular-nums whitespace-nowrap" style={{ color: NAVY }}>
                    <span className="text-[30px] leading-none">{num}</span>
                    {unit && <span className="text-lg">{unit}</span>}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-slate-900 leading-snug">{v.label}</p>
                    <p className="text-[15px] italic text-slate-600 flex items-center gap-2">
                      {r ? <><Dot color={r.color} />{r.text}</> : 'not measured'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ background: color }} />;
}

const PAGE_TABS = {
  'Top pages': { color: '#c97a2c', field: 'top_pages' },
  'Top entry pages': { color: '#46a383', field: 'entry_pages' },
  'Top exit pages': { color: '#a855f7', field: 'exit_pages' },
} as const;

function PagesCard({ data }: { data: OverviewData }) {
  const link = useLink();
  const [tab, setTab] = useState<keyof typeof PAGE_TABS>('Top pages');
  const t = PAGE_TABS[tab];
  return (
    <Card tabs={Object.keys(PAGE_TABS)} tab={tab} onTab={(v) => setTab(v as keyof typeof PAGE_TABS)}
      help="Pages by the number of sessions that viewed them, entered on them or left from them.">
      <BarRows rows={data[t.field]} color={t.color} wrap empty={<Empty text="No page views yet" />}
        link={(path) => link({ url: path })} heat={(path) => heatmapLink(path)} />
    </Card>
  );
}

function ErrorsCard({ data }: { data: OverviewData }) {
  const link = useLink();
  const e = data.errors;
  const share = Math.min(data.error_session_pct, 100);
  // A half-circle gauge of the share of sessions with an error.
  const arc = Math.PI * 38;
  return (
    <Card title="JavaScript errors" help="Sessions with at least one uncaught error or unhandled rejection.">
      <div className="flex flex-col items-center">
        <div className="relative w-56">
          <svg viewBox="0 0 100 56" className="w-full" aria-hidden="true">
            <path d="M12 50 A38 38 0 0 1 88 50" fill="none" stroke="#dcdcdc" strokeWidth="13" />
            <path d="M12 50 A38 38 0 0 1 88 50" fill="none" stroke="#7f7cf1" strokeWidth="13"
              strokeDasharray={`${Math.max(share > 0 ? 2 : 0, (share / 100) * arc)} ${arc}`} />
          </svg>
          <p className="absolute inset-x-0 bottom-0 text-center text-[34px] leading-none font-bold text-slate-900 tabular-nums">{fmtPct(data.error_session_pct)}</p>
        </div>
        <p className="mt-1 text-sm text-slate-500">of sessions had an error</p>
        {e.sessions > 0 && (
          <Link to={link({}, [{ field: 'error_count', op: 'gte', number: 1 }])}
            className="mt-3 inline-flex items-center gap-2 h-11 px-5 rounded-lg border-2 border-[#3f72d8] text-[17px] font-semibold text-[#1c3a6b] hover:bg-[#f2f6fd]">
            <VideoCameraIcon className="w-6 h-6" style={{ color: BLUE }} /> Recordings
          </Link>
        )}
      </div>
      <p className="mt-6 text-[15px] font-semibold text-slate-900">{plural(e.total, 'total JavaScript error')}</p>
      {e.top.length === 0 ? (
        <p className="mt-3 text-[15px] text-slate-500">No errors in this period.</p>
      ) : (
        <ul className="mt-3 space-y-5">
          {e.top.map((r) => {
            const share = pct(r.sessions, e.total);
            return (
              <li key={r.key} className="min-w-0">
                <p className="text-[15px] text-slate-700 break-words line-clamp-2" title={r.key}>
                  <span className="font-semibold text-slate-900">{fmtPct(share)}</span> {r.key}
                </p>
                <div className="mt-1.5 flex items-center gap-4">
                  <div className="flex-1 flex h-4 rounded-[5px] overflow-hidden gap-[3px] bg-white">
                    <div style={{ width: `${share}%`, background: '#7f7cf1' }} className="rounded-l-[5px]" />
                    <div className="flex-1 bg-[#dcdcdc] rounded-r-[5px]" />
                  </div>
                  <Actions watch={link({ error: r.key.slice(0, 120) })} label={r.key} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
