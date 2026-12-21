import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Event, RecordingChunk } from '@/types';
import { sessionsAPI } from '@/services/api';

// rrweb-player is a Svelte component — use its imperative API from React
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import rrwebPlayer from 'rrweb-player';
import 'rrweb-player/dist/style.css';

/** A console call recorded by the rrweb console plugin. */
export type ConsoleEntry = { timestamp: number; level: string; text: string; trace: string[] };

export interface ReplayPlayerHandle {
  /** Jump to an absolute time (ms since epoch) and keep the play state. */
  seekTo: (timestamp: number) => void;
  /** Jump to a point measured from the start of the recording (ms). */
  seekOffset: (offset: number) => void;
  toggle: () => void;
  setSpeed: (speed: number) => void;
  setSkipInactive: (skip: boolean) => void;
}

/** What the page's own controls show. */
export interface PlayerState {
  ready: boolean;
  playing: boolean;
  /** Current position from the start of the recording (ms). */
  offset: number;
  /** Length of the recording (ms). */
  total: number;
  /** When the recording starts (ms since epoch). */
  start: number;
}

interface ReplayPlayerProps {
  sessionId: string;
  /** Interaction events; sessions recorded before chunked storage carry rrweb events here. */
  events: Event[];
  chunks: RecordingChunk[];
  /** Called with the absolute playback time (ms since epoch), a few times a second. */
  onTime?: (timestamp: number) => void;
  /** Called with all console entries loaded so far, as chunks arrive. */
  onConsole?: (entries: ConsoleEntry[]) => void;
  /** Play state for custom controls; the player draws none of its own. */
  onState?: (state: PlayerState) => void;
}

type RRWebEvent = { type: number; timestamp: number; data?: any };

const FULL_SNAPSHOT = 2;
const PLUGIN = 6;

function consoleEntries(events: RRWebEvent[]): ConsoleEntry[] {
  const out: ConsoleEntry[] = [];
  for (const e of events) {
    if (e?.type !== PLUGIN || e.data?.plugin !== 'rrweb/console@1') continue;
    const p = e.data.payload ?? {};
    out.push({
      timestamp: e.timestamp,
      level: String(p.level ?? 'log'),
      text: (p.payload ?? []).map((x: unknown) => String(x)).join(' '),
      trace: (p.trace ?? []).map((x: unknown) => String(x)),
    });
  }
  return out;
}

const byTimestamp = (a: RRWebEvent, b: RRWebEvent) => (a?.timestamp ?? 0) - (b?.timestamp ?? 0);

const ReplayPlayer = forwardRef<ReplayPlayerHandle, ReplayPlayerProps>(function ReplayPlayer(
  { sessionId, events, chunks, onTime, onConsole, onState },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const startRef = useRef(0);
  // Callbacks live in refs so a new function from the parent doesn't reload the recording.
  const onTimeRef = useRef(onTime);
  const onConsoleRef = useRef(onConsole);
  const onStateRef = useRef(onState);
  onTimeRef.current = onTime;
  onConsoleRef.current = onConsole;
  onStateRef.current = onState;
  const stateRef = useRef<PlayerState>({ ready: false, playing: false, offset: 0, total: 0, start: 0 });
  const report = (patch: Partial<PlayerState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    onStateRef.current?.(stateRef.current);
  };
  const totalTime = () => playerRef.current?.getMetaData?.()?.totalTime ?? 0;

  useImperativeHandle(ref, () => ({
    seekTo: (timestamp: number) => {
      const player = playerRef.current;
      if (!player || !startRef.current) return;
      const offset = Math.max(0, timestamp - startRef.current);
      const playing = player.getReplayer?.()?.service?.state?.matches?.('playing');
      player.goto(offset, Boolean(playing));
      onTimeRef.current?.(startRef.current + offset);
      report({ offset });
    },
    seekOffset: (offset: number) => {
      const player = playerRef.current;
      if (!player) return;
      const clamped = Math.min(Math.max(0, offset), totalTime());
      player.goto(clamped, stateRef.current.playing);
      onTimeRef.current?.(startRef.current + clamped);
      report({ offset: clamped, total: totalTime() });
    },
    toggle: () => {
      const player = playerRef.current;
      if (!player) return;
      // Replay from the start once it has finished.
      if (!stateRef.current.playing && stateRef.current.offset >= totalTime() - 50) player.goto(0, true);
      else player.toggle();
    },
    setSpeed: (speed: number) => playerRef.current?.setSpeed(speed),
    setSkipInactive: (skip: boolean) => {
      const replayer = playerRef.current?.getReplayer?.();
      replayer?.setConfig?.({ skipInactive: skip });
    },
  }));
  const [playerReady, setPlayerReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(0);

  // Older sessions store rrweb events inline, in the snapshot field.
  const legacyEvents = events
    .filter((e) => e.snapshot != null)
    .map((e) => e.snapshot as RRWebEvent)
    .sort(byTimestamp);
  const hasRecording = legacyEvents.length > 0 || chunks.length > 0;
  const chunkKey = chunks.map((c) => c.id).join(',');

  useEffect(() => {
    if (!containerRef.current || !hasRecording) return;
    let cancelled = false;
    setError(null);
    setLoaded(0);
    setPlayerReady(false);
    report({ ready: false, playing: false, offset: 0, total: 0, start: 0 });

    const destroy = () => {
      if (playerRef.current) {
        try {
          playerRef.current.$destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };

    const createPlayer = (initial: RRWebEvent[]) => {
      const el = containerRef.current;
      if (!el) return;
      destroy();
      const box = el.parentElement ?? el;
      playerRef.current = new rrwebPlayer({
        target: el,
        props: {
          events: initial as any, // eventWithTime; only type/timestamp are inspected here
          width: box.clientWidth || 800,
          height: box.clientHeight || Math.round((box.clientWidth || 800) * 0.5625),
          autoPlay: false,
          showController: false,
          skipInactive: true,
          speedOption: [1, 2, 4, 8],
          // Replays canvas frames recorded with the SDK's recordCanvas option.
          UNSAFE_replayCanvas: true,
        },
      });
      startRef.current = playerRef.current.getReplayer?.()?.getMetaData?.()?.startTime ?? initial[0]?.timestamp ?? 0;
      let last = 0;
      playerRef.current.addEventListener('ui-update-current-time', (e: { payload: number }) => {
        const now = performance.now();
        if (now - last < 200) return; // the player reports every frame
        last = now;
        onTimeRef.current?.(startRef.current + e.payload);
        report({ offset: e.payload, total: totalTime() });
      });
      playerRef.current.addEventListener('ui-update-player-state', (e: { payload: string }) => {
        report({ playing: e.payload === 'playing', total: totalTime() });
      });
      onTimeRef.current?.(startRef.current);
      report({ ready: true, playing: false, offset: 0, total: totalTime(), start: startRef.current });
      setPlayerReady(true);
    };

    // Fetch chunks in order. The player starts as soon as it has a full DOM
    // snapshot; later chunks are appended while it plays.
    let logs: ConsoleEntry[] = consoleEntries(legacyEvents);
    onConsoleRef.current?.(logs);

    const run = async () => {
      let pending: RRWebEvent[] = [...legacyEvents];
      let started = false;
      const tryStart = () => {
        if (!started && pending.some((e) => e?.type === FULL_SNAPSHOT) && pending.length >= 2) {
          createPlayer([...pending].sort(byTimestamp));
          pending = [];
          started = true;
        }
      };
      tryStart();

      for (let i = 0; i < chunks.length; i++) {
        const batch = (await sessionsAPI.getRecordingChunk(sessionId, chunks[i].id)) as RRWebEvent[];
        if (cancelled) return;
        setLoaded(i + 1);
        const found = consoleEntries(batch);
        if (found.length) {
          logs = [...logs, ...found].sort((a, b) => a.timestamp - b.timestamp);
          onConsoleRef.current?.(logs);
        }
        if (started) {
          for (const ev of batch) playerRef.current?.addEvent(ev);
          report({ total: totalTime() });
        } else {
          pending.push(...batch);
          tryStart();
        }
      }
      if (!started && !cancelled) {
        setError(pending.length ? 'The recording has no full page snapshot to start from.' : 'The recording is empty.');
      }
    };

    run().catch((err) => {
      if (cancelled) return;
      console.error('ReplayPlayer load error:', err);
      setError('Failed to load the recording.');
    });

    return () => {
      cancelled = true;
      destroy();
    };
    // Reload only when the session or its chunk list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, chunkKey, legacyEvents.length]);

  // Keep the replay fitted to its box as the window or side panels change.
  useEffect(() => {
    const box = containerRef.current?.parentElement;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const player = playerRef.current;
      if (!player || !box.clientWidth || !box.clientHeight) return;
      player.$set?.({ width: box.clientWidth, height: box.clientHeight });
      player.triggerResize?.();
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [playerReady]);

  if (!hasRecording) {
    return (
      <div className="h-full min-h-[240px] flex items-center justify-center">
        <div className="text-center">
          <svg
            className="w-12 h-12 text-gray-400 mx-auto mb-3"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"
            />
          </svg>
          <p className="text-gray-600 font-medium">No replay available</p>
          <p className="text-sm text-gray-400 mt-1">
            {events.length} interaction event{events.length !== 1 ? 's' : ''} captured — DOM snapshots required for visual replay
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full min-h-[240px] flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 font-medium">Replay player error</p>
          <p className="text-sm text-red-400 mt-1">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="sw-replay relative w-full h-full overflow-hidden">
      {!playerReady && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-slate-500 text-sm">
            Loading replay…{chunks.length > 1 ? ` (${loaded}/${chunks.length})` : ''}
          </div>
        </div>
      )}
      <div ref={containerRef} className={playerReady ? 'block' : 'hidden'} />
    </div>
  );
});

export default ReplayPlayer;
