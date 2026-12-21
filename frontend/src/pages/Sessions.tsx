import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { linkedQuery, LAST_SEARCH_KEY } from '@/utils/journey';
import RecordingCard from '@/components/RecordingCard';
import ReplayCoverageBanner from '@/components/ReplayCoverageBanner';
import { useStore } from '@/store';
import toast from 'react-hot-toast';
import {
  searchAPI,
  eventDefinitionsAPI,
  apiErrorMessage,
  type SearchQuery,
  type SearchCondition,
  type Segment,
  type EventDefinition,
} from '@/services/api';
import SearchBuilder from '@/components/SearchBuilder';
import type { Session } from '@/types';
import { PlayIcon, FunnelIcon } from '@heroicons/react/24/outline';

const DATE_RANGES = [
  { label: '24 hours', days: 1 },
  { label: '3 days', days: 3 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
];

const EMPTY: SearchQuery = { match: 'all', conditions: [], sort: 'recent' };
const PAGE = 50;

export default function Sessions() {
  const currentProject = useStore((state) => state.currentProject);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [hidden, setHidden] = useState(0);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState<SearchQuery>(EMPTY);
  const [applied, setApplied] = useState<SearchQuery>(EMPTY);
  const [days, setDays] = useState(30);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [segmentId, setSegmentId] = useState('');
  const [definitions, setDefinitions] = useState<EventDefinition[]>([]);

  // Links from a replay or the dashboard overview pass filters in the address:
  // /sessions?user=…, ?signal=rage_click, ?browser=Chrome, ?url=/pay, ?error=…, &days=7
  const [searchParams] = useSearchParams();
  const linkKey = searchParams.toString();

  useEffect(() => {
    if (!currentProject) return;
    searchAPI.listSegments(currentProject).then(setSegments).catch(() => setSegments([]));
    eventDefinitionsAPI.list(currentProject).then(setDefinitions).catch(() => setDefinitions([]));
    setSegmentId('');
    const linked = linkedQuery(searchParams);
    const conditions = linked.conditions as SearchCondition[];
    const linkedDays = Number(searchParams.get('days'));
    if (DATE_RANGES.some((r) => r.days === linkedDays)) setDays(linkedDays);
    const initial: SearchQuery = { ...EMPTY, match: linked.match, conditions };
    setQuery(initial);
    setApplied(initial);
  }, [currentProject, linkKey]);

  useEffect(() => {
    load(0);
  }, [currentProject, applied, days]);

  const load = async (offset: number) => {
    if (!currentProject) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const start = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
      // The replay page's side list shows the same recordings as this search.
      sessionStorage.setItem(LAST_SEARCH_KEY, JSON.stringify({ query: applied, days }));
      const res = await searchAPI.search(currentProject, { ...applied, start, limit: PAGE, offset });
      setSessions((prev) => (offset === 0 ? res.sessions : [...prev, ...res.sessions]));
      setHasMore(res.has_more);
      if (offset === 0) setHidden(res.hidden_unplayable ?? 0);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Search failed'));
    } finally {
      setLoading(false);
    }
  };

  // Incomplete rows (no value yet) are left out rather than rejected.
  const complete = (q: SearchQuery): SearchQuery => ({
    ...q,
    conditions: q.conditions.filter((c) =>
      c.number !== undefined || c.op === 'exists' ? true : (c.value ?? '').trim() !== '',
    ),
  });

  const apply = () => setApplied(complete(query));

  const chooseSegment = (id: string) => {
    setSegmentId(id);
    const seg = segments.find((s) => s.id === id);
    const q = seg ? { ...EMPTY, ...seg.filters } : EMPTY;
    setQuery(q);
    setApplied(q);
  };

  const saveSegment = async () => {
    const q = complete(query);
    const current = segments.find((s) => s.id === segmentId);
    const name = window.prompt('Segment name', current?.name ?? '');
    if (!name) return;
    try {
      const seg =
        current && current.name === name
          ? await searchAPI.updateSegment(current.id, name, q)
          : await searchAPI.createSegment(currentProject, name, q);
      setSegments((list) => [...list.filter((s) => s.id !== seg.id), seg].sort((a, b) => a.name.localeCompare(b.name)));
      setSegmentId(seg.id);
      toast.success('Segment saved');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save the segment'));
    }
  };

  const deleteSegment = async () => {
    const seg = segments.find((s) => s.id === segmentId);
    if (!seg || !window.confirm(`Delete the segment "${seg.name}"?`)) return;
    try {
      await searchAPI.deleteSegment(seg.id);
      setSegments((list) => list.filter((s) => s.id !== seg.id));
      chooseSegment('');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not delete the segment'));
    }
  };

  const select =
    'px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30';

  return (
    <div className="max-w-[1680px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Sessions</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {loading && sessions.length === 0
              ? '…'
              : `${sessions.length}${hasMore ? '+' : ''} session${sessions.length !== 1 ? 's' : ''}`}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="card px-4 py-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <FunnelIcon className="w-4 h-4" />
            <span className="font-medium">Segment</span>
          </div>
          <select aria-label="Segment" className={select} value={segmentId} onChange={(e) => chooseSegment(e.target.value)}>
            <option value="">All sessions</option>
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {segmentId && (
            <button onClick={deleteSegment} className="text-xs text-slate-400 hover:text-red-500">
              Delete segment
            </button>
          )}
          <div className="flex-1" />
          <select aria-label="Date range" className={select} value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {DATE_RANGES.map((r) => (
              <option key={r.days} value={r.days}>
                Last {r.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort"
            className={select}
            value={query.sort ?? 'recent'}
            onChange={(e) => {
              const q = { ...query, sort: e.target.value as SearchQuery['sort'] };
              setQuery(q);
              setApplied(complete(q));
            }}
          >
            <option value="recent">Most recent</option>
            <option value="frustration">Most frustrated</option>
            <option value="errors">Most errors</option>
            <option value="duration">Longest</option>
          </select>
        </div>

        <SearchBuilder query={query} onChange={setQuery} definitions={definitions} />

        <div className="flex items-center gap-2">
          <button onClick={apply} className="btn-primary text-sm px-4 py-1.5">
            Search
          </button>
          <button onClick={saveSegment} className="text-sm px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
            {segmentId ? 'Save segment' : 'Save as segment'}
          </button>
        </div>
      </div>

      {currentProject && <ReplayCoverageBanner projectId={currentProject} />}

      {/* Recordings */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[17px] font-semibold text-slate-900 tabular-nums">
          {loading && sessions.length === 0 ? '…' : `${sessions.length.toLocaleString()}${hasMore ? '+' : ''} result${sessions.length !== 1 ? 's' : ''}`}
        </p>
        {!applied.include_unplayable && hidden > 0 && (
          <p className="text-[13px] text-slate-500">
            {hidden >= 10000 ? '10,000+' : hidden.toLocaleString()} session{hidden === 1 ? '' : 's'} without a replay or under 3 seconds hidden
          </p>
        )}
        <label className="ml-auto inline-flex items-center gap-2 text-[14px] text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={Boolean(applied.include_unplayable)}
            onChange={(e) => {
              const include = e.target.checked || undefined;
              setQuery((q) => ({ ...q, include_unplayable: include }));
              setApplied((q) => ({ ...q, include_unplayable: include }));
            }}
            className="w-4 h-4 rounded border-slate-300 text-[#2f6fd6] focus:ring-[#2f6fd6]/30"
          />
          Include sessions without a replay
        </label>
      </div>
      {loading && sessions.length === 0 ? (
        <div className="bg-white rounded-2xl px-5 py-16 text-center text-slate-400 text-[15px]">Loading sessions…</div>
      ) : sessions.length === 0 ? (
        <div className="bg-white rounded-2xl px-5 py-16 text-center">
          <PlayIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-[17px] font-semibold text-slate-800">No recordings found</p>
          <p className="text-[15px] text-slate-500 mt-1">Try removing some filters</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4 gap-5">
          {sessions.map((session) => (
            <RecordingCard key={session.id} session={session} />
          ))}
        </div>
      )}
      {hasMore && (
        <div className="text-center">
          <button
            onClick={() => load(sessions.length)}
            disabled={loading}
            className="h-11 px-6 rounded-lg bg-white border-2 border-[#3f72d8] text-[15px] font-semibold text-[#1c3a6b] hover:bg-[#f2f6fd] disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}

