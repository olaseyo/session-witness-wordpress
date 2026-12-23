import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '@/store';
import {
  casesAPI,
  integrationsAPI,
  apiErrorMessage,
  isUncertainIssue,
  ISSUE_TRACKERS,
  TRACKER_LABELS,
  type IssueTracker,
} from '@/services/api';
import type { Case, CaseSuggestion } from '@/types';
import { toast } from 'react-hot-toast';

const EMPTY_FORM = {
  title: '',
  description: '',
  severity: 'medium' as Case['severity'],
  category: 'ux' as Case['category'],
  priority: 'medium' as Case['priority'],
};

export default function Cases() {
  const currentProject = useStore((state) => state.currentProject);
  const [cases, setCases] = useState<Case[]>([]);
  const [suggestions, setSuggestions] = useState<CaseSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  // Alerts link to /cases?suggestion=<id>; that suggestion is highlighted.
  const [searchParams, setSearchParams] = useSearchParams();
  const highlighted = searchParams.get('suggestion');
  // Cases and suggestions are separate tabs (?tab=suggestions); a linked suggestion opens its tab.
  const tab: 'cases' | 'suggestions' =
    searchParams.get('tab') === 'suggestions' || highlighted ? 'suggestions' : 'cases';
  const showTab = (next: 'cases' | 'suggestions') =>
    setSearchParams(next === 'suggestions' ? { tab: 'suggestions' } : {}, {
      replace: true,
    });

  useEffect(() => {
    if (highlighted && suggestions.some((s) => s.id === highlighted)) {
      document.getElementById(`suggestion-${highlighted}`)?.scrollIntoView({ block: 'center' });
    }
  }, [highlighted, suggestions]);

  const fileSuggestionIssue = async (suggestionId: string, kind: IssueTracker, force = false): Promise<void> => {
    try {
      const link = await integrationsAPI.createSuggestionIssue(suggestionId, kind, force);
      toast.success(`Created ${link.external_key}`);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      if (isUncertainIssue(err)) {
        if (
          window.confirm(
            'An earlier attempt may already have created this issue. Check the tracker first. Create a new one anyway?',
          )
        ) {
          return fileSuggestionIssue(suggestionId, kind, true);
        }
        return;
      }
      toast.error(apiErrorMessage(err, 'Could not create the issue'));
    }
  };

  useEffect(() => {
    loadCases();
  }, [currentProject]);

  const loadCases = async () => {
    try {
      setLoading(true);
      const projectId = currentProject || 'demo-project';
      const [casesData, suggestionsData] = await Promise.all([
        casesAPI.list(projectId),
        casesAPI.getSuggestions(projectId),
      ]);
      setCases(casesData);
      setSuggestions(suggestionsData);
    } catch (error) {
      console.error('Failed to load cases', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptSuggestion = async (suggestionId: string) => {
    try {
      await casesAPI.acceptSuggestion(suggestionId);
      toast.success('Case created from suggestion');
      loadCases();
    } catch {
      toast.error('Failed to create case');
    }
  };

  const handleDismissSuggestion = async (suggestionId: string) => {
    try {
      await casesAPI.dismissSuggestion(suggestionId);
      toast.success('Suggestion dismissed');
      loadCases();
    } catch {
      toast.error('Failed to dismiss suggestion');
    }
  };

  const handleCreateCase = async () => {
    if (!form.title.trim()) {
      toast.error('Case title is required');
      return;
    }
    try {
      setCreating(true);
      const projectId = currentProject || 'demo-project';
      await casesAPI.create({ ...form, project_id: projectId });
      toast.success('Case created');
      setShowCreateModal(false);
      setForm(EMPTY_FORM);
      loadCases();
    } catch {
      toast.error('Failed to create case');
    } finally {
      setCreating(false);
    }
  };

  const filteredCases = activeFilter === 'all' ? cases : cases.filter((c) => c.status === activeFilter);

  if (loading) {
    return <div className="flex items-center justify-center h-64">Loading cases...</div>;
  }

  return (
    <div>
      <div className="mb-6 sm:mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Cases</h1>
          <p className="mt-2 text-sm text-gray-600">Track and manage user experience issues</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          + Create Case
        </button>
      </div>

      {/* Cases | Suggestions */}
      <div role="tablist" aria-label="Cases" className="mb-6 flex gap-6 border-b border-gray-200">
        {(
          [
            { key: 'cases', label: 'Cases', count: cases.length },
            {
              key: 'suggestions',
              label: 'Suggestions',
              count: suggestions.length,
            },
          ] as const
        ).map(({ key, label, count }) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => showTab(key)}
            className={`-mb-px flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              tab === key ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {label}
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                key === 'suggestions' && count > 0
                  ? 'bg-amber-100 text-amber-800'
                  : tab === key
                    ? 'bg-blue-50 text-blue-600'
                    : 'bg-gray-100 text-gray-600'
              }`}
            >
              {count}
            </span>
          </button>
        ))}
      </div>

      {tab === 'suggestions' &&
        (suggestions.length === 0 ? (
          <div className="bg-white rounded-lg shadow px-6 py-12 text-center">
            <p className="font-medium text-gray-900">No suggestions right now</p>
            <p className="mt-1 text-sm text-gray-500">
              When the same problem keeps affecting visitors, Session Witness suggests a case here.
            </p>
          </div>
        ) : (
          <div>
            <p className="mb-3 text-sm text-gray-600">
              Problems Session Witness found that aren't cases yet. Create a case, file an issue, or dismiss them.
            </p>
            <div className="space-y-3">
              {suggestions.map((suggestion) => (
                <div
                  key={suggestion.id}
                  id={`suggestion-${suggestion.id}`}
                  className={`bg-white rounded-lg p-4 shadow-sm ${highlighted === suggestion.id ? 'ring-2 ring-sky-400' : ''}`}
                >
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-gray-900 [overflow-wrap:anywhere]">{suggestion.title}</h3>
                      <p className="text-sm text-gray-600 mt-1 [overflow-wrap:anywhere]">{suggestion.description}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-xs text-gray-500">
                        <span>{suggestion.impacted_users} users affected</span>
                        <span>Confidence: {(suggestion.confidence * 100).toFixed(0)}%</span>
                        <span className={`px-2 py-1 rounded ${getSeverityColor(suggestion.severity)}`}>
                          {suggestion.severity}
                        </span>
                        <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded">{suggestion.category}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 md:ml-4 md:flex-none">
                      <button
                        onClick={() => handleAcceptSuggestion(suggestion.id)}
                        className="px-3 py-1 bg-primary-600 text-white text-sm rounded hover:bg-primary-700"
                      >
                        Create Case
                      </button>
                      <select
                        aria-label="File an issue"
                        value=""
                        onChange={(e) =>
                          e.target.value && fileSuggestionIssue(suggestion.id, e.target.value as IssueTracker)
                        }
                        className="px-2 py-1 text-sm border border-gray-300 rounded bg-white text-gray-700"
                      >
                        <option value="">File issue…</option>
                        {ISSUE_TRACKERS.map((k) => (
                          <option key={k} value={k}>
                            {TRACKER_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleDismissSuggestion(suggestion.id)}
                        className="px-3 py-1 bg-gray-200 text-gray-700 text-sm rounded hover:bg-gray-300"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

      {/* Cases List */}
      {tab === 'cases' && (
        <div className="bg-white rounded-lg shadow">
          <div className="px-6 py-4 border-b border-gray-200">
            <div className="flex items-center gap-4">
              {[
                { key: 'all', label: `All (${cases.length})` },
                {
                  key: 'open',
                  label: `Open (${cases.filter((c) => c.status === 'open').length})`,
                },
                {
                  key: 'in_progress',
                  label: `In Progress (${cases.filter((c) => c.status === 'in_progress').length})`,
                },
                {
                  key: 'resolved',
                  label: `Resolved (${cases.filter((c) => c.status === 'resolved').length})`,
                },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setActiveFilter(key)}
                  className={`text-sm transition-colors ${
                    activeFilter === key ? 'font-semibold text-blue-600' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-gray-200">
            {filteredCases.length === 0 ? (
              <div className="px-6 py-12 text-center text-gray-500">No cases found</div>
            ) : (
              filteredCases.map((caseItem) => (
                <Link
                  key={caseItem.id}
                  to={`/cases/${caseItem.id}`}
                  className="block px-4 sm:px-6 py-4 hover:bg-gray-50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-gray-900 mb-1.5 [overflow-wrap:anywhere]">{caseItem.title}</h3>
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span
                          className={`px-2 py-0.5 text-xs rounded whitespace-nowrap ${getStatusColor(caseItem.status)}`}
                        >
                          {caseItem.status}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-xs rounded whitespace-nowrap ${getSeverityColor(caseItem.severity)}`}
                        >
                          {caseItem.severity}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 [overflow-wrap:anywhere]">{caseItem.description}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-gray-500">
                        <span>{caseItem.impacted_users} users</span>
                        <span>{caseItem.impacted_sessions} sessions</span>
                        <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded">{caseItem.category}</span>
                        {caseItem.auto_generated && (
                          <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded">Auto-generated</span>
                        )}
                      </div>
                    </div>
                    <div className="flex-none text-xs sm:text-sm text-gray-500">
                      {new Date(caseItem.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      )}

      {/* Create Case Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowCreateModal(false)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Create Case</h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-600 mb-1">Title *</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Describe the issue"
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Additional context…"
                  rows={3}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">Severity</label>
                  <select
                    value={form.severity}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        severity: e.target.value as Case['severity'],
                      }))
                    }
                    className="w-full border border-gray-300 rounded px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        category: e.target.value as Case['category'],
                      }))
                    }
                    className="w-full border border-gray-300 rounded px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="error">Error</option>
                    <option value="ux">UX</option>
                    <option value="performance">Performance</option>
                    <option value="flow_confusion">Flow Confusion</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        priority: e.target.value as Case['priority'],
                      }))
                    }
                    className="w-full border border-gray-300 rounded px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setForm(EMPTY_FORM);
                }}
                className="px-4 py-2 text-sm text-gray-700 hover:text-gray-900"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateCase}
                disabled={creating}
                className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {creating ? 'Creating…' : 'Create Case'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'critical':
      return 'bg-red-100 text-red-700';
    case 'high':
      return 'bg-orange-100 text-orange-700';
    case 'medium':
      return 'bg-yellow-100 text-yellow-700';
    default:
      return 'bg-blue-100 text-blue-700';
  }
}

function getStatusColor(status: string): string {
  switch (status) {
    case 'resolved':
      return 'bg-green-100 text-green-700';
    case 'in_progress':
      return 'bg-blue-100 text-blue-700';
    case 'investigating':
      return 'bg-purple-100 text-purple-700';
    case 'blocked':
      return 'bg-red-100 text-red-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}
