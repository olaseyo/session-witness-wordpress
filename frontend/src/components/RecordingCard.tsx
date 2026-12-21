import { Link } from 'react-router-dom';
import { ExclamationCircleIcon } from '@heroicons/react/24/outline';
import { VideoCameraIcon } from '@heroicons/react/24/solid';
import { pathOf, referrerHost } from '@/utils/journey';
import type { Session } from '@/types';

export const mmss = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export function frustrationStroke(score: number) {
  if (score >= 80) return '#ef4444';
  if (score >= 60) return '#f97316';
  if (score >= 40) return '#eab308';
  return '#22c55e';
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One recording, laid out like Clarity's recording cards. `compact` is the
 * narrower version used in the replay page's side list; `active` marks the
 * recording that is playing.
 */
export default function RecordingCard({
  session,
  compact = false,
  active = false,
}: {
  session: Session;
  compact?: boolean;
  active?: boolean;
}) {
  const j = session.journey;
  const start = new Date(session.start_time);
  const who = session.user_id || session.anonymous_id;
  const chips = [
    `${session.user_id ? 'User' : 'Visitor'}: ${who.length > 14 ? `${who.slice(0, 12)}…` : who}`,
    session.location?.country || 'Unknown location',
    session.device?.browser || 'Unknown browser',
    session.device?.device_type ? titleCase(session.device.device_type) : 'Unknown device',
  ];
  const text = compact ? 'text-[14px]' : 'text-[15px]';
  return (
    <Link
      to={`/sessions/${session.id}`}
      aria-current={active ? 'true' : undefined}
      className={`group block bg-white rounded-2xl border shadow-[0_6px_24px_-12px_rgba(79,70,229,0.25)] transition-colors min-w-0 ${
        compact ? 'px-4 pt-4 pb-2.5' : 'px-5 pt-5 pb-3'
      } ${active ? 'border-[#2f6fd6] ring-2 ring-[#2f6fd6]/20' : 'border-[#e3e8f4] hover:border-[#9fb6e8]'}`}
    >
      <div className="flex gap-3">
        <dl className={`flex-1 min-w-0 space-y-1.5 ${text} text-slate-700`}>
          <div className="truncate"><dt className="inline font-semibold text-slate-900">Entry: </dt><dd className="inline">{j ? pathOf(j.entry_url) || '/' : '—'}</dd></div>
          <div className="truncate"><dt className="inline font-semibold text-slate-900">Exit: </dt><dd className="inline">{j ? pathOf(j.exit_url) || '/' : '—'}</dd></div>
          <div className="truncate"><dt className="inline font-semibold text-slate-900">Referrer: </dt><dd className="inline">{j ? referrerHost(j.referrer) : '—'}</dd></div>
          <div className="flex flex-wrap gap-x-4">
            <span><span className="font-semibold text-slate-900">Duration: </span><span className="tabular-nums">{mmss(session.duration)}</span></span>
            {j && <span><span className="font-semibold text-slate-900">Clicks: </span><span className="tabular-nums">{j.clicks}</span></span>}
            <span><span className="font-semibold text-slate-900">Pages: </span><span className="tabular-nums">{session.page_views}</span></span>
          </div>
        </dl>
        <div className={`text-right ${text} text-slate-800 tabular-nums flex-shrink-0`}>
          {j?.live ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />Live
            </span>
          ) : (
            <>
              <p>{start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</p>
              <p>{start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</p>
            </>
          )}
        </div>
      </div>

      {(session.load_failure || session.replay_status === 'none' || session.replay_status === 'short') && (
        <div className={`flex flex-wrap gap-2 ${compact ? 'mt-2.5' : 'mt-3'}`}>
          {session.load_failure && (
            <span className="inline-flex items-center gap-1 rounded-md bg-red-50 text-red-700 text-[12px] font-semibold px-2 py-0.5" title="Errors in a visit that never drew a page or ended at once">
              <ExclamationCircleIcon className="w-4 h-4" /> Page may have failed to load
            </span>
          )}
          {session.replay_status === 'none' && (
            <span className="rounded-md bg-slate-100 text-slate-600 text-[12px] font-medium px-2 py-0.5" title="No page was recorded, so there is nothing to play. Its events and errors are kept.">
              No replay
            </span>
          )}
          {session.replay_status === 'short' && (
            <span className="rounded-md bg-slate-100 text-slate-600 text-[12px] font-medium px-2 py-0.5" title="Under 3 seconds: usually a bounce, a link preview or a bot">
              Under 3 seconds
            </span>
          )}
        </div>
      )}

      <div className={`grid grid-cols-2 gap-2 ${compact ? 'mt-3' : 'mt-4'}`}>
        {chips.map((c, i) => (
          <span key={i} className={`truncate text-center ${compact ? 'text-[13px] py-1' : 'text-[14px] py-1.5'} text-slate-800 border border-slate-200 rounded-md px-2`} title={c}>{c}</span>
        ))}
      </div>

      <div className={`${compact ? 'mt-3 pt-2.5' : 'mt-4 pt-3'} border-t border-slate-200 flex items-center gap-3`}>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold rounded-full px-2.5 py-1"
          style={{ background: `${frustrationStroke(session.frustration_score)}1a`, color: frustrationStroke(session.frustration_score) }}
          title="Frustration score">
          <span className="w-2 h-2 rounded-full" style={{ background: frustrationStroke(session.frustration_score) }} />
          {session.frustration_score}
        </span>
        {session.error_count > 0 && (
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-red-600">
            <ExclamationCircleIcon className="w-4 h-4" />
            {session.error_count} error{session.error_count !== 1 ? 's' : ''}
          </span>
        )}
        <span className={`ml-auto inline-flex items-center gap-1.5 ${text} font-medium text-[#2f6fd6] ${active ? '' : 'group-hover:underline'}`}>
          {active ? (
            <><span className="w-2 h-2 rounded-full bg-[#2f6fd6] animate-pulse" /> Now playing</>
          ) : session.replay_status === 'none' ? (
            <>View details</>
          ) : (
            <><VideoCameraIcon className="w-5 h-5" /> Watch recording</>
          )}
        </span>
      </div>
    </Link>
  );
}
