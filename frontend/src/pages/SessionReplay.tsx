import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowTopRightOnSquareIcon,
  ArrowsUpDownIcon,
  BarsArrowDownIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  ChevronDownIcon,
  CursorArrowRaysIcon,
  DocumentTextIcon,
  EyeIcon,
  LinkIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { PauseIcon, PlayIcon } from '@heroicons/react/24/solid';
import { sessionsAPI, integrationsAPI, searchAPI, overviewAPI, type EndUserProfile, type SearchQuery } from '@/services/api';
import type { PerformanceInfo, Session, SessionReplayData } from '@/types';
import ReplayPlayer, { type ConsoleEntry, type PlayerState, type ReplayPlayerHandle } from '@/components/ReplayPlayer';
import DevToolsPanel from '@/components/DevToolsPanel';
import RecordingCard, { mmss } from '@/components/RecordingCard';
import { LAST_SEARCH_KEY, pathOf } from '@/utils/journey';
import { useStore } from '@/store';

const LIST_PAGE = 30;
const SPEEDS = [1, 2, 4, 8];
type Sort = NonNullable<SearchQuery['sort']>;
const SORT_LABELS: Record<Sort, string> = {
  recent: 'Most recent',
  frustration: 'Most frustrated',
  duration: 'Longest',
  errors: 'Most errors',
};
type DetailTab = 'details' | 'devtools' | 'timeline' | 'errors';

/** The Sessions page's last search, so the side list matches what was clicked. */
function lastSearch(): { query: SearchQuery; days: number } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(LAST_SEARCH_KEY) ?? 'null');
    if (saved?.query) return { query: saved.query, days: Number(saved.days) || 30 };
  } catch {
    // ignore
  }
  return { query: { match: 'all', conditions: [], sort: 'recent' }, days: 30 };
}

const clock = (ms: number) => mmss(ms / 1000);

export default function SessionReplay() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const currentProject = useStore((state) => state.currentProject);
  const [replayData, setReplayData] = useState<SessionReplayData | null>(null);
  const [loading, setLoading] = useState(true);
  const playerRef = useRef<ReplayPlayerHandle>(null);
  const [playhead, setPlayhead] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [profile, setProfile] = useState<EndUserProfile | null>(null);
  const [player, setPlayer] = useState<PlayerState>({ ready: false, playing: false, offset: 0, total: 0, start: 0 });
  const [speed, setSpeed] = useState(1);
  const [skipInactive, setSkipInactive] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('details');

  // Side list
  const [listOpen, setListOpen] = useState(true);
  const [search] = useState(lastSearch);
  const [sort, setSort] = useState<Sort>(search.query.sort ?? 'recent');
  const [list, setList] = useState<Session[]>([]);
  const [listMore, setListMore] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [live, setLive] = useState<number | null>(null);
  const activeRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setProfile(null);
    const s = replayData?.session;
    if (!s?.user_id) return;
    integrationsAPI.endUser(s.project_id, s.user_id).then(setProfile).catch(() => setProfile(null));
  }, [replayData?.session.id]);

  useEffect(() => {
    if (sessionId) loadReplayData(sessionId);
  }, [sessionId]);

  const projectId = replayData?.session.project_id || currentProject;

  const loadList = async (offset: number) => {
    if (!projectId) return;
    setListLoading(true);
    try {
      const start = new Date(Date.now() - search.days * 24 * 3600 * 1000).toISOString();
      const res = await searchAPI.search(projectId, { ...search.query, sort, start, limit: LIST_PAGE, offset });
      setList((prev) => (offset === 0 ? res.sessions : [...prev, ...res.sessions]));
      setListMore(res.has_more);
    } catch {
      if (offset === 0) setList([]);
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    loadList(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, sort]);

  useEffect(() => {
    if (!projectId) return;
    overviewAPI.get(projectId, 1).then((o) => setLive(o.users.live)).catch(() => setLive(null));
  }, [projectId]);

  // Bring the playing recording into view inside the list, without moving the page.
  useEffect(() => {
    const box = listRef.current;
    const card = activeRef.current;
    if (!box || !card || box.scrollHeight <= box.clientHeight) return;
    const top = card.offsetTop; // the list box is the cards' offset parent
    if (top < box.scrollTop || top + card.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - 12);
    }
  }, [sessionId, list.length]);

  const loadReplayData = async (id: string) => {
    try {
      setLoading(true);
      const data = await sessionsAPI.getReplay(id);
      // Normalise null arrays from backend
      data.errors = data.errors ?? [];
      data.events = data.events ?? [];
      data.frustration = data.frustration ?? (data as any).frustration_signals ?? [];
      data.session.device = data.session.device ?? {} as any;
      data.session.location = data.session.location ?? {} as any;
      data.session.performance = data.session.performance ?? {} as any;
      setReplayData(data);
    } catch (error) {
      console.error('Failed to load replay data', error);
      setReplayData(null);
    } finally {
      setLoading(false);
    }
  };

  // Previous and next recordings in the side list.
  const index = list.findIndex((s) => s.id === sessionId);
  const prevId = index > 0 ? list[index - 1].id : null;
  const nextId = index >= 0 && index < list.length - 1 ? list[index + 1].id : null;

  // Space bar plays and pauses, unless typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || /input|select|textarea|button/i.test(t.tagName) || t.isContentEditable) return;
      e.preventDefault();
      playerRef.current?.toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The page being looked at, for the heatmap buttons.
  const currentPage = useMemo(() => {
    const events = replayData?.events ?? [];
    let url = replayData?.session.journey?.entry_url ?? events.find((e) => e.url)?.url ?? '';
    for (const e of events) {
      if (!e.url) continue;
      if (playhead && new Date(e.timestamp).getTime() > playhead) break;
      if (e.type === 'page_view' || e.type === 'navigate') url = e.url;
    }
    return pathOf(url) || '/';
  }, [replayData, playhead]);

  // Errors and frustration as marks on the progress bar.
  const marks = useMemo(() => {
    if (!replayData || !player.total || !player.start) return [];
    const at = (ts: string) => (new Date(ts).getTime() - player.start) / player.total;
    return [
      ...replayData.errors.map((e) => ({ key: `e${e.id}`, pos: at(e.timestamp), color: '#ef4444', title: e.message })),
      ...replayData.frustration.map((f) => ({ key: `f${f.id}`, pos: at(f.timestamp), color: '#f59e0b', title: f.type.replace(/_/g, ' ') })),
    ].filter((m) => m.pos >= 0 && m.pos <= 1);
  }, [replayData, player.total, player.start]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  };

  const heatmap = (type: 'click' | 'scroll' | 'attention') =>
    `/analytics?tab=heatmaps&url=${encodeURIComponent(currentPage)}&type=${type}`;

  const openDetails = (tab: DetailTab) => {
    setDetailTab(tab);
    setDetailsOpen(true);
  };

  return (
    <div className="flex flex-col xl:flex-row gap-4 xl:gap-5 xl:h-[calc(100vh-7.5rem)] xl:min-h-[620px]">
      {/* Recordings list */}
      {listOpen ? (
        <aside className="order-2 xl:order-1 xl:w-[360px] 2xl:w-[380px] flex-shrink-0 bg-white rounded-2xl shadow-[0_6px_24px_-10px_rgba(79,70,229,0.22)] flex flex-col min-h-0 xl:h-full">
          <div className="flex items-center gap-2 px-4 pt-3">
            <label className="relative inline-flex items-center gap-1.5 text-[15px] text-slate-700 font-medium cursor-pointer">
              <BarsArrowDownIcon className="w-5 h-5" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="appearance-none bg-transparent pr-5 focus:outline-none cursor-pointer"
                aria-label="Sort recordings"
              >
                {(Object.keys(SORT_LABELS) as Sort[]).map((k) => (
                  <option key={k} value={k}>{SORT_LABELS[k]}</option>
                ))}
              </select>
              <ChevronDownIcon className="w-4 h-4 absolute right-0 pointer-events-none" />
            </label>
            <Link to="/sessions" className="ml-auto text-[13px] text-[#2f6fd6] hover:underline">Change filters</Link>
            <button
              type="button"
              onClick={() => setListOpen(false)}
              className="hidden xl:inline-flex p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
              aria-label="Hide recordings list"
              title="Hide list"
            >
              <ChevronDoubleLeftIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 mt-2 border-b border-slate-200">
            <span className="inline-block pb-2.5 pt-1 text-[16px] font-semibold text-slate-900 border-b-[3px] border-[#2f6fd6]">
              All recordings
            </span>
          </div>

          {live !== null && (
            <div className="mx-3 mt-3 flex items-center gap-3 rounded-xl bg-[#e3f4f4] px-3 py-2.5">
              <span className="relative flex w-3 h-3">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#2aa3a3] opacity-60 animate-ping" />
                <span className="relative inline-flex w-3 h-3 rounded-full bg-[#2aa3a3]" />
              </span>
              <span className="rounded-md bg-[#2aa3a3] text-white text-[13px] font-bold tracking-wide px-2.5 py-1">
                {live.toLocaleString()} LIVE USER{live === 1 ? '' : 'S'}
              </span>
            </div>
          )}

          <p className="px-5 pt-3 pb-2 text-right text-[15px] font-semibold text-slate-800">
            {list.length.toLocaleString()}{listMore ? '+' : ''} result{list.length === 1 && !listMore ? '' : 's'}
          </p>

          <div ref={listRef} className="relative flex-1 min-h-0 overflow-y-auto px-3 pb-3 space-y-3 max-h-[70vh] xl:max-h-none">
            {list.map((s) => (
              <div key={s.id} ref={s.id === sessionId ? activeRef : undefined}>
                <RecordingCard session={s} compact active={s.id === sessionId} />
              </div>
            ))}
            {!listLoading && list.length === 0 && (
              <p className="text-center text-sm text-slate-500 py-10">No recordings match the current search.</p>
            )}
            {listMore && (
              <button
                type="button"
                onClick={() => loadList(list.length)}
                disabled={listLoading}
                className="w-full py-2 rounded-xl border border-[#c9d5ef] text-[14px] font-medium text-[#2f6fd6] hover:bg-[#f4f7fd] disabled:opacity-50"
              >
                {listLoading ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        </aside>
      ) : (
        <button
          type="button"
          onClick={() => setListOpen(true)}
          className="hidden xl:flex order-1 flex-col items-center gap-2 w-11 flex-shrink-0 bg-white rounded-2xl shadow-[0_6px_24px_-10px_rgba(79,70,229,0.22)] pt-3 text-slate-500 hover:text-[#2f6fd6]"
          aria-label="Show recordings list"
          title="Show list"
        >
          <ChevronDoubleRightIcon className="w-5 h-5" />
          <span className="[writing-mode:vertical-rl] text-[13px] font-medium">Recordings</span>
        </button>
      )}

      {/* Player */}
      <section className="order-1 xl:order-2 flex-1 min-w-0 flex flex-col gap-3 xl:gap-4 relative xl:h-full">
        <div className="bg-white rounded-2xl shadow-[0_6px_24px_-10px_rgba(79,70,229,0.22)] px-3 sm:px-4 py-2.5 flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => (detailsOpen ? setDetailsOpen(false) : openDetails('details'))}
            className={`inline-flex items-center gap-2 h-10 px-4 rounded-lg border-2 text-[15px] font-semibold transition-colors ${
              detailsOpen ? 'bg-[#2f6fd6] border-[#2f6fd6] text-white' : 'border-[#2f6fd6] text-[#1c3a6b] hover:bg-[#f0f5fd]'
            }`}
          >
            <DocumentTextIcon className="w-5 h-5" /> More details
          </button>
          <div className="inline-flex h-10 rounded-lg border-2 border-[#2f6fd6] overflow-hidden text-[15px] font-semibold text-[#1c3a6b]">
            <Link to={heatmap('click')} className="inline-flex items-center gap-1.5 px-3 sm:px-4 hover:bg-[#f0f5fd]" title={`Click heatmap of ${currentPage}`}>
              <CursorArrowRaysIcon className="w-5 h-5" /> Click
            </Link>
            <Link to={heatmap('scroll')} className="inline-flex items-center gap-1.5 px-3 sm:px-4 border-l-2 border-[#2f6fd6] hover:bg-[#f0f5fd]" title={`Scroll heatmap of ${currentPage}`}>
              <ArrowsUpDownIcon className="w-5 h-5" /> Scroll
            </Link>
            <Link to={heatmap('attention')} className="inline-flex items-center gap-1.5 px-3 sm:px-4 border-l-2 border-[#2f6fd6] hover:bg-[#f0f5fd]" title={`Attention heatmap of ${currentPage}`}>
              <EyeIcon className="w-5 h-5" /> Attention
            </Link>
          </div>
          <div className="ml-auto flex items-center gap-1 text-slate-500">
            <span className="hidden xl:inline text-[13px] text-slate-500 mr-2 truncate max-w-[220px]" title={currentPage}>{currentPage}</span>
            <button type="button" onClick={copyLink} className="p-2 rounded-lg hover:bg-slate-100 hover:text-slate-800" title="Copy link to this recording" aria-label="Copy link">
              <LinkIcon className="w-5 h-5" />
            </button>
            <a href={window.location.href} target="_blank" rel="noreferrer" className="p-2 rounded-lg hover:bg-slate-100 hover:text-slate-800" title="Open in a new tab" aria-label="Open in a new tab">
              <ArrowTopRightOnSquareIcon className="w-5 h-5" />
            </a>
          </div>
        </div>

        <div className="relative flex-1 h-[46vh] min-h-[280px] sm:h-[56vh] xl:h-auto xl:min-h-0 bg-white rounded-2xl shadow-[0_6px_24px_-10px_rgba(79,70,229,0.22)] p-3 sm:p-5 overflow-hidden">
          <div className="w-full h-full rounded-xl bg-[#f1f4fa]">
            {loading ? (
              <div className="h-full min-h-[240px] flex items-center justify-center text-sm text-slate-500">Loading recording…</div>
            ) : replayData && replayData.session.replay_status === 'none' && !(replayData.recording?.chunks?.length) && !replayData.events.some((e) => e.snapshot != null) ? (
              <NoReplay
                session={replayData.session}
                onErrors={() => openDetails('errors')}
                onTimeline={() => openDetails('timeline')}
              />
            ) : replayData ? (
              <ReplayPlayer
                key={replayData.session.id}
                ref={playerRef}
                sessionId={replayData.session.id}
                events={replayData.events}
                chunks={replayData.recording?.chunks ?? []}
                onTime={setPlayhead}
                onConsole={setConsoleLogs}
                onState={setPlayer}
              />
            ) : (
              <div className="h-full min-h-[240px] flex items-center justify-center text-sm text-slate-500">Recording not found</div>
            )}
          </div>

          {detailsOpen && replayData && (
            <DetailsPanel
              data={replayData}
              profile={profile}
              tab={detailTab}
              onTab={setDetailTab}
              onClose={() => setDetailsOpen(false)}
              playhead={playhead}
              consoleLogs={consoleLogs}
              onSeek={(t) => playerRef.current?.seekTo(t)}
            />
          )}
        </div>

        <Controls
          state={player}
          marks={marks}
          speed={speed}
          skipInactive={skipInactive}
          prevId={prevId}
          nextId={nextId}
          onToggle={() => playerRef.current?.toggle()}
          onSeek={(ms) => playerRef.current?.seekOffset(ms)}
          onSpeed={(v) => {
            setSpeed(v);
            playerRef.current?.setSpeed(v);
          }}
          onSkipInactive={(v) => {
            setSkipInactive(v);
            playerRef.current?.setSkipInactive(v);
          }}
          onGo={(id) => navigate(`/sessions/${id}`)}
          onMarks={() => openDetails(replayData?.errors.length ? 'errors' : 'details')}
        />
      </section>
    </div>
  );
}

/** Shown instead of the player when a session never recorded a page. */
function NoReplay({ session, onErrors, onTimeline }: { session: Session; onErrors: () => void; onTimeline: () => void }) {
  return (
    <div className="h-full min-h-[240px] flex items-center justify-center p-6">
      <div className="max-w-md text-center">
        {session.load_failure ? (
          <>
            <p className="text-[18px] font-semibold text-red-700">This page may have failed to load</p>
            <p className="text-[14px] text-slate-600 mt-2">
              The visitor hit {session.error_count} error{session.error_count === 1 ? '' : 's'} and no page was ever recorded.
              A script error, a failed request or a blocked resource probably stopped the page from drawing.
            </p>
          </>
        ) : (
          <>
            <p className="text-[18px] font-semibold text-slate-800">No replay for this session</p>
            <p className="text-[14px] text-slate-600 mt-2">
              No page was recorded, so there is nothing to play. This is usually a visit that left before the page
              finished loading, a link preview or a bot. Its events{session.error_count ? ' and errors' : ''} are still kept.
            </p>
          </>
        )}
        <div className="mt-4 flex justify-center gap-2">
          {session.error_count > 0 && (
            <button type="button" onClick={onErrors} className="h-10 px-4 rounded-lg bg-[#2f6fd6] text-white text-[14px] font-semibold hover:brightness-110">
              Show errors
            </button>
          )}
          <button type="button" onClick={onTimeline} className="h-10 px-4 rounded-lg border-2 border-[#2f6fd6] text-[#1c3a6b] text-[14px] font-semibold hover:bg-[#f0f5fd]">
            Show events
          </button>
        </div>
      </div>
    </div>
  );
}

function Controls({
  state,
  marks,
  speed,
  skipInactive,
  prevId,
  nextId,
  onToggle,
  onSeek,
  onSpeed,
  onSkipInactive,
  onGo,
  onMarks,
}: {
  state: PlayerState;
  marks: { key: string; pos: number; color: string; title: string }[];
  speed: number;
  skipInactive: boolean;
  prevId: string | null;
  nextId: string | null;
  onToggle: () => void;
  onSeek: (ms: number) => void;
  onSpeed: (speed: number) => void;
  onSkipInactive: (skip: boolean) => void;
  onGo: (id: string) => void;
  onMarks: () => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const pct = state.total ? Math.min(100, (state.offset / state.total) * 100) : 0;
  const disabled = !state.ready;

  const seekFromPointer = (clientX: number) => {
    const bar = barRef.current;
    if (!bar || !state.total) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(ratio * state.total);
  };

  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => seekFromPointer(e.clientX);
    const up = () => setDragging(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, state.total]);

  const iconBtn = 'p-2 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent';

  return (
    <div className="bg-white rounded-2xl shadow-[0_6px_24px_-10px_rgba(79,70,229,0.22)] px-4 sm:px-6 pt-4 pb-3">
      <div
        ref={barRef}
        role="slider"
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(state.total / 1000)}
        aria-valuenow={Math.round(state.offset / 1000)}
        tabIndex={0}
        onPointerDown={(e) => {
          if (disabled) return;
          setDragging(true);
          seekFromPointer(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(state.offset + 5000);
          if (e.key === 'ArrowLeft') onSeek(state.offset - 5000);
        }}
        className={`relative h-6 flex items-center touch-none ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
      >
        <div className="absolute inset-x-0 h-2 rounded-full bg-[#e4e2fb]" />
        <div className="absolute left-0 h-2 rounded-full bg-[#9d97f0]" style={{ width: `${pct}%` }} />
        {marks.map((m) => (
          <button
            key={m.key}
            type="button"
            title={m.title}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onMarks}
            className="absolute -translate-x-1/2 w-1.5 h-3.5 rounded-full ring-2 ring-white"
            style={{ left: `${m.pos * 100}%`, background: m.color }}
            aria-label={m.title}
          />
        ))}
        <div
          className="absolute -translate-x-1/2 w-5 h-5 rounded-full bg-white border-[3px] border-[#3f72d8] shadow"
          style={{ left: `${pct}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-1 sm:gap-x-2 gap-y-2">
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-[#7b74f0] to-[#4c63d9] text-white flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(76,99,217,0.8)] hover:brightness-110 disabled:opacity-50 mr-1 sm:mr-2"
          aria-label={state.playing ? 'Pause' : 'Play'}
        >
          {state.playing ? <PauseIcon className="w-6 h-6" /> : <PlayIcon className="w-6 h-6 ml-0.5" />}
        </button>
        <button type="button" className={iconBtn} disabled={disabled} onClick={() => onSeek(state.offset - 10000)} title="Back 10 seconds" aria-label="Back 10 seconds">
          <JumpIcon back label="10" />
        </button>
        <button type="button" className={iconBtn} disabled={disabled} onClick={() => onSeek(state.offset + 30000)} title="Forward 30 seconds" aria-label="Forward 30 seconds">
          <JumpIcon label="30" />
        </button>
        <button type="button" className={iconBtn} disabled={!prevId} onClick={() => prevId && onGo(prevId)} title="Previous recording" aria-label="Previous recording">
          <SkipIcon back />
        </button>
        <button type="button" className={iconBtn} disabled={!nextId} onClick={() => nextId && onGo(nextId)} title="Next recording" aria-label="Next recording">
          <SkipIcon />
        </button>
        <label className="relative inline-flex items-center ml-1">
          <select
            value={speed}
            onChange={(e) => onSpeed(Number(e.target.value))}
            className="appearance-none bg-transparent pl-2 pr-6 py-1.5 text-[16px] text-slate-800 rounded-lg hover:bg-slate-100 focus:outline-none cursor-pointer"
            aria-label="Playback speed"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>{s}x</option>
            ))}
          </select>
          <ChevronDownIcon className="w-4 h-4 absolute right-1 pointer-events-none text-slate-600" />
        </label>
        <span className="ml-2 text-[16px] sm:text-[17px] font-semibold text-slate-900 tabular-nums">
          {clock(state.offset)} / {clock(state.total)}
        </span>
        <label className="ml-auto inline-flex items-center gap-2 text-[14px] text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={skipInactive}
            onChange={(e) => onSkipInactive(e.target.checked)}
            className="sr-only peer"
          />
          <span className="relative w-9 h-5 rounded-full bg-slate-300 peer-checked:bg-[#4c63d9] transition-colors after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
          Skip inactivity
        </label>
      </div>
    </div>
  );
}

function JumpIcon({ back = false, label }: { back?: boolean; label: string }) {
  return (
    <svg viewBox="0 0 28 28" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
      <g transform={back ? undefined : 'translate(28 0) scale(-1 1)'}>
        <path d="M7 9.5A9 9 0 1 1 5 15" strokeLinecap="round" />
        <path d="M7 4.5v5h5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <text x="14" y="19.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor" stroke="none">{label}</text>
    </svg>
  );
}

function SkipIcon({ back = false }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden>
      <g transform={back ? 'translate(24 0) scale(-1 1)' : undefined}>
        <path d="M6 5.5v13l10-6.5z" />
        <rect x="17" y="5" width="2.2" height="14" rx="0.6" />
      </g>
    </svg>
  );
}

function DetailsPanel({
  data,
  profile,
  tab,
  onTab,
  onClose,
  playhead,
  consoleLogs,
  onSeek,
}: {
  data: SessionReplayData;
  profile: EndUserProfile | null;
  tab: DetailTab;
  onTab: (t: DetailTab) => void;
  onClose: () => void;
  playhead: number;
  consoleLogs: ConsoleEntry[];
  onSeek: (timestamp: number) => void;
}) {
  const session = data.session;
  const identity = describeUser(session);
  const interactions = data.events.filter((e) => e.type !== 'snapshot' && e.type !== 'rrweb');
  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: 'details', label: 'Details' },
    { id: 'devtools', label: 'Console & network' },
    { id: 'timeline', label: 'Timeline', count: interactions.length },
    { id: 'errors', label: 'Errors', count: data.errors.length },
  ];

  return (
    <div className="absolute inset-0 sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[460px] max-w-full bg-white sm:border-l border-slate-200 shadow-[-12px_0_32px_-16px_rgba(15,23,42,0.35)] flex flex-col z-10 rounded-2xl sm:rounded-l-none">
      <div className="flex items-start gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold text-slate-900 truncate">{identity.primary}</p>
          {identity.secondary && <p className="text-xs text-slate-500 truncate">{identity.secondary}</p>}
          {profile && (
            <p className="text-xs text-slate-500 mt-1">
              First seen {new Date(profile.first_seen).toLocaleDateString()} ·{' '}
              <Link to={`/sessions?user=${encodeURIComponent(profile.user_id)}`} className="text-[#2f6fd6] hover:underline">
                {profile.session_count} session{profile.session_count === 1 ? '' : 's'} by this user
              </Link>
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100" aria-label="Close details">
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>
      <div className="flex gap-1 px-4 border-b border-slate-200 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTab(t.id)}
            className={`whitespace-nowrap px-2.5 pb-2.5 pt-1 text-[14px] border-b-[3px] -mb-px ${
              tab === t.id ? 'border-[#2f6fd6] font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
            {t.count ? <span className="ml-1 text-slate-400 font-normal">{t.count}</span> : null}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {tab === 'details' && <SessionDetails data={data} profile={profile} />}
        {tab === 'devtools' && (
          <DevToolsPanel
            start={new Date(session.start_time).getTime()}
            current={playhead}
            console={consoleLogs}
            events={data.events}
            errors={data.errors}
            onSeek={onSeek}
          />
        )}
        {tab === 'timeline' && (
          interactions.length ? (
            <div className="space-y-0.5">
              {interactions.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  title="Jump to this moment"
                  onClick={() => onSeek(new Date(event.timestamp).getTime())}
                  className="w-full text-left flex items-center gap-2.5 text-sm py-1.5 px-1 rounded hover:bg-[#f0f5fd]"
                >
                  <span className={`px-2 py-0.5 rounded text-xs font-mono flex-shrink-0 ${getEventTypeColor(event.type)}`}>{event.type}</span>
                  <span className="text-slate-500 font-mono text-xs flex-shrink-0">{new Date(event.timestamp).toLocaleTimeString()}</span>
                  <span className="text-slate-600 truncate font-mono text-xs">{event.selector || pathOf(event.url)}</span>
                </button>
              ))}
            </div>
          ) : (
            <Empty>No interactions recorded.</Empty>
          )
        )}
        {tab === 'errors' && (
          data.errors.length ? (
            <div className="space-y-3">
              {data.errors.map((error) => (
                <button
                  key={error.id}
                  type="button"
                  onClick={() => onSeek(new Date(error.timestamp).getTime())}
                  title="Jump to this moment"
                  className="block w-full text-left p-3 bg-red-50 border border-red-200 rounded-lg hover:border-red-300"
                >
                  <div className="font-medium text-red-900 text-sm">{error.message}</div>
                  <div className="text-xs text-red-700 mt-1">{pathOf(error.url)} · {new Date(error.timestamp).toLocaleTimeString()}</div>
                  {error.stack && (
                    <pre className="text-xs text-red-600 mt-2 whitespace-pre-wrap break-all max-h-32 overflow-y-auto">{error.stack}</pre>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <Empty>No errors in this session.</Empty>
          )
        )}
      </div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-center text-sm text-slate-500 py-10">{children}</p>;
}

function SessionDetails({ data, profile }: { data: SessionReplayData; profile: EndUserProfile | null }) {
  const s = data.session;
  const vitals = measuredVitals(s.performance);
  // Traits from the user's profile (all their sessions), overridden by this session's.
  const otherTraits = Object.entries({ ...(profile?.traits ?? {}), ...(s.user_traits ?? {}) }).filter(
    ([key]) => key !== 'name' && key !== 'email',
  );
  const rows: [string, ReactNode][] = [
    ['Frustration score', <span className={`px-2 py-0.5 rounded text-sm font-semibold ${getFrustrationColor(s.frustration_score)}`}>{s.frustration_score}/100</span>],
    ['Started', new Date(s.start_time).toLocaleString()],
    ['Duration', mmss(s.duration)],
    ['Pages viewed', s.page_views],
    ['Events', s.event_count],
    ['Browser', [s.device?.browser, s.device?.browser_version].filter(Boolean).join(' ') || '—'],
    ['Operating system', [s.device?.os, s.device?.os_version].filter(Boolean).join(' ') || '—'],
    ['Device', s.device?.device_type || '—'],
    ['Screen', s.device?.screen_width ? `${s.device.screen_width}×${s.device.screen_height}` : '—'],
    ['Location', [s.location?.city, s.location?.country].filter(Boolean).join(', ') || '—'],
    ['Entry page', pathOf(s.journey?.entry_url) || '—'],
    ['Exit page', pathOf(s.journey?.exit_url) || '—'],
  ];
  return (
    <div className="space-y-5 text-sm">
      <dl className="divide-y divide-slate-100">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 py-2">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-slate-900 font-medium text-right truncate">{value}</dd>
          </div>
        ))}
      </dl>

      {data.frustration.length > 0 && (
        <div>
          <h3 className="font-semibold text-slate-900 mb-2">Frustration signals ({data.frustration.length})</h3>
          <div className="space-y-2">
            {data.frustration.map((signal) => (
              <div key={signal.id} className="border border-slate-100 rounded-lg p-2.5">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSeverityColor(signal.severity)}`}>{signal.severity}</span>
                  <span className="text-slate-700 font-medium">{signal.type.replace(/_/g, ' ')}</span>
                </div>
                {signal.context && <p className="text-slate-500 text-xs mt-1">{signal.context}</p>}
                {signal.selector && <p className="text-slate-400 text-xs font-mono truncate mt-0.5">{signal.selector}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {otherTraits.length > 0 && (
        <div>
          <h3 className="font-semibold text-slate-900 mb-2">User traits</h3>
          <dl className="divide-y divide-slate-100">
            {otherTraits.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-4 py-1.5">
                <dt className="text-slate-500 truncate">{key}</dt>
                <dd className="text-slate-900 truncate">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {vitals.length > 0 && (
        <div>
          <h3 className="font-semibold text-slate-900 mb-2">Web vitals</h3>
          <dl className="divide-y divide-slate-100">
            {vitals.map((v) => (
              <div key={v.label} className="flex justify-between py-1.5" title={v.title}>
                <dt className="text-slate-500">{v.label}</dt>
                <dd className={`font-mono text-xs ${RATING_COLOR[v.rating]}`}>{v.display}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function getFrustrationColor(score: number): string {
  if (score >= 80) return 'bg-red-100 text-red-700';
  if (score >= 60) return 'bg-orange-100 text-orange-700';
  if (score >= 40) return 'bg-yellow-100 text-yellow-700';
  return 'bg-green-100 text-green-700';
}

function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'critical': return 'bg-red-100 text-red-700';
    case 'high': return 'bg-orange-100 text-orange-700';
    case 'medium': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-blue-100 text-blue-700';
  }
}

function getEventTypeColor(type: string): string {
  switch (type) {
    case 'click': return 'bg-blue-100 text-blue-700';
    case 'scroll': return 'bg-purple-100 text-purple-700';
    case 'navigate': return 'bg-green-100 text-green-700';
    case 'error': return 'bg-red-100 text-red-700';
    case 'input': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-gray-100 text-gray-600';
  }
}

function describeUser(session: Session): { primary: string; secondary?: string } {
  const traits = session.user_traits ?? {};
  const name = typeof traits.name === 'string' ? traits.name : '';
  const email = typeof traits.email === 'string' ? traits.email : '';
  const id = session.user_id || '';
  const primary = name || email || id || `Anonymous (${session.anonymous_id.slice(0, 8)})`;
  const secondary = [email, id].filter((part) => part && part !== primary).join(' · ');
  return { primary, secondary: secondary || undefined };
}

type Rating = 'good' | 'needs-improvement' | 'poor';

const RATING_COLOR: Record<Rating, string> = {
  good: 'text-green-600',
  'needs-improvement': 'text-yellow-600',
  poor: 'text-red-600',
};

// Thresholds from web.dev: [good up to, poor above].
const VITALS: { key: keyof PerformanceInfo; label: string; title: string; good: number; poor: number; unit: 'ms' | '' }[] = [
  { key: 'lcp', label: 'LCP', title: 'Largest Contentful Paint', good: 2500, poor: 4000, unit: 'ms' },
  { key: 'inp', label: 'INP', title: 'Interaction to Next Paint', good: 200, poor: 500, unit: 'ms' },
  { key: 'cls', label: 'CLS', title: 'Cumulative Layout Shift', good: 0.1, poor: 0.25, unit: '' },
  { key: 'fcp', label: 'FCP', title: 'First Contentful Paint', good: 1800, poor: 3000, unit: 'ms' },
  { key: 'ttfb', label: 'TTFB', title: 'Time to First Byte', good: 800, poor: 1800, unit: 'ms' },
];

function measuredVitals(perf: PerformanceInfo | undefined) {
  return VITALS.flatMap((v) => {
    const value = perf?.[v.key];
    if (typeof value !== 'number') return [];
    const rating: Rating = value <= v.good ? 'good' : value > v.poor ? 'poor' : 'needs-improvement';
    const display =
      v.unit === 'ms'
        ? value >= 1000 ? `${(value / 1000).toFixed(2)}s` : `${Math.round(value)}ms`
        : value.toFixed(3);
    return [{ label: v.label, title: v.title, rating, display }];
  });
}
