import { useEffect, useState } from 'react';
import ReplayCoverageBanner from '@/components/ReplayCoverageBanner';
import { Link } from 'react-router-dom';
import { useStore } from '@/store';
import { sessionsAPI, casesAPI } from '@/services/api';
import type { Session, CaseSuggestion } from '@/types';
import { toast } from 'react-hot-toast';
import Overview from '@/components/Overview';
import {
  FireIcon,
  LightBulbIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export default function Dashboard() {
  const currentProject = useStore((state) => state.currentProject);
  const [recentSessions, setRecentSessions] = useState<Session[]>([]);
  const [suggestions, setSuggestions] = useState<CaseSuggestion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadDashboardData(); }, [currentProject]);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const projectId = currentProject || 'demo-project';
      const [sessions, caseSuggestions] = await Promise.all([
        sessionsAPI.list(projectId, { limit: 10 }),
        casesAPI.getSuggestions(projectId),
      ]);
      const safeSessions = sessions ?? [];
      const safeSuggestions = caseSuggestions ?? [];
      setRecentSessions(safeSessions);
      setSuggestions(safeSuggestions);
    } catch (error) {
      console.error('Failed to load dashboard data', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCase = async (suggestion: CaseSuggestion) => {
    try {
      await casesAPI.acceptSuggestion(suggestion.id);
      toast.success('Case created');
      setSuggestions((prev) => prev.filter((s) => s.id !== suggestion.id));
    } catch {
      toast.error('Failed to create case');
    }
  };

  const handleDismiss = async (suggestionId: string) => {
    try {
      await casesAPI.dismissSuggestion(suggestionId);
      setSuggestions((prev) => prev.filter((s) => s.id !== suggestionId));
    } catch {
      toast.error('Failed to dismiss');
    }
  };

  const highFrustrationSessions = recentSessions.filter((s) => s.frustration_score > 50).slice(0, 6);

  return (
    <div className="max-w-[1680px] mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Overview</h1>
        <p className="text-sm text-slate-500 mt-0.5">Monitor frustration signals and open issues</p>
      </div>

      {currentProject && <ReplayCoverageBanner projectId={currentProject} />}
      {currentProject && <Overview projectId={currentProject} />}

      {/* Rule-based case suggestions */}
      {suggestions.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 text-amber-600">
                <LightBulbIcon className="w-3 h-3" />
              </span>
              Suggested Cases (rule-based)
              <span className="ml-1 px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-semibold">
                {suggestions.length}
              </span>
            </h2>
            <Link to="/cases" className="text-xs text-sky-600 hover:text-sky-700 font-medium flex items-center gap-1">
              View all <ArrowRightIcon className="w-3 h-3" />
            </Link>
          </div>

          <div className="space-y-2">
            {suggestions.slice(0, 3).map((s) => (
              <div key={s.id} className="card p-4 flex items-start justify-between gap-4 hover:border-amber-200 transition-colors">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div className={`mt-0.5 w-2 h-2 rounded-full flex-shrink-0 ${severityDot(s.severity)}`} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{s.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{s.description}</p>
                    <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
                      <span>{s.impacted_users} users</span>
                      <span>{(s.confidence * 100).toFixed(0)}% confidence</span>
                      <span className={`badge ${severityBadge(s.severity)}`}>{s.severity}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => handleCreateCase(s)}
                    title="Create case"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-medium rounded-lg transition-colors"
                  >
                    <CheckCircleIcon className="w-3.5 h-3.5" />
                    Create
                  </button>
                  <button
                    onClick={() => handleDismiss(s.id)}
                    title="Dismiss"
                    className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* High-frustration sessions */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-red-100 text-red-600">
              <FireIcon className="w-3 h-3" />
            </span>
            High Frustration Sessions
          </h2>
          <Link to="/sessions" className="text-xs text-sky-600 hover:text-sky-700 font-medium flex items-center gap-1">
            All sessions <ArrowRightIcon className="w-3 h-3" />
          </Link>
        </div>

        {loading ? (
          <div className="card p-8 text-center text-slate-400 text-sm">Loading…</div>
        ) : highFrustrationSessions.length === 0 ? (
          <div className="card p-8 text-center">
            <p className="text-slate-400 text-sm">No high-frustration sessions yet. 🎉</p>
          </div>
        ) : (
          <div className="card divide-y divide-slate-50 overflow-hidden">
            {highFrustrationSessions.map((session) => (
              <Link
                key={session.id}
                to={`/sessions/${session.id}`}
                className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors"
              >
                {/* Frustration ring */}
                <div className="relative w-10 h-10 flex-shrink-0">
                  <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="15" fill="none" stroke="#f1f5f9" strokeWidth="3" />
                    <circle
                      cx="18" cy="18" r="15" fill="none"
                      stroke={session.frustration_score >= 80 ? '#ef4444' : session.frustration_score >= 60 ? '#f97316' : '#eab308'}
                      strokeWidth="3"
                      strokeDasharray={`${session.frustration_score * 0.942} 94.2`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-slate-700">
                    {session.frustration_score}
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-slate-800 truncate">
                      {session.user_id || session.anonymous_id}
                    </p>
                    {session.error_count > 0 && (
                      <span className="badge bg-red-50 text-red-600 flex-shrink-0">
                        {session.error_count} error{session.error_count !== 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {session.device.browser} · {session.device.os} · {session.event_count} events
                  </p>
                </div>

                <div className="text-right flex-shrink-0">
                  <p className="text-xs text-slate-400">
                    {new Date(session.start_time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </p>
                  <p className="text-xs text-slate-300">
                    {new Date(session.start_time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Sub-components ── */

function severityDot(s: string) {
  return s === 'critical' ? 'bg-red-500' : s === 'high' ? 'bg-orange-500' : s === 'medium' ? 'bg-amber-400' : 'bg-blue-400';
}
function severityBadge(s: string) {
  return s === 'critical' ? 'bg-red-100 text-red-700' : s === 'high' ? 'bg-orange-100 text-orange-700' : s === 'medium' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700';
}
