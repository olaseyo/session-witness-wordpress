import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { casesAPI } from '@/services/api';
import type { Case } from '@/types';
import { toast } from 'react-hot-toast';
import IssueLinks from '@/components/IssueLinks';

interface Comment {
  id: string;
  content: string;
  user_id: string;
  created_at: string;
}

const STATUS_OPTIONS: Case['status'][] = [
  'open',
  'investigating',
  'in_progress',
  'blocked',
  'resolved',
  'ignored',
];

export default function CaseDetail() {
  const { caseId } = useParams<{ caseId: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<Case | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (caseId) load(caseId);
  }, [caseId]);

  const load = async (id: string) => {
    try {
      setLoading(true);
      const [c, cmts] = await Promise.all([
        casesAPI.get(id),
        casesAPI.getComments(id).catch(() => []),
      ]);
      setCaseData(c);
      setComments(cmts);
    } catch {
      toast.error('Failed to load case');
      navigate('/cases');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (status: Case['status']) => {
    if (!caseId || !caseData) return;
    try {
      setUpdatingStatus(true);
      await casesAPI.updateStatus(caseId, status);
      setCaseData((prev) => prev ? { ...prev, status } : prev);
      toast.success(`Status updated to ${status.replace(/_/g, ' ')}`);
    } catch {
      toast.error('Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddComment = async () => {
    if (!caseId || !commentText.trim()) return;
    try {
      setSubmitting(true);
      await casesAPI.addComment(caseId, commentText.trim());
      // Optimistically add comment
      setComments((prev) => [
        ...prev,
        {
          id: `temp-${Date.now()}`,
          content: commentText.trim(),
          user_id: 'you',
          created_at: new Date().toISOString(),
        },
      ]);
      setCommentText('');
      toast.success('Comment added');
    } catch {
      toast.error('Failed to add comment');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-gray-500">Loading case…</div>;
  }

  if (!caseData) return null;

  return (
    <div>
      {/* Breadcrumb */}
      <div className="mb-4 text-sm text-gray-500">
        <Link to="/cases" className="hover:text-gray-700">Cases</Link>
        <span className="mx-2">/</span>
        <span className="text-gray-900 break-all">{caseData.title}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-6 min-w-0">
          {/* Header */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="flex-1 min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2 break-words [overflow-wrap:anywhere]">{caseData.title}</h1>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-2 py-1 text-xs rounded font-medium ${getStatusColor(caseData.status)}`}>
                    {caseData.status.replace(/_/g, ' ')}
                  </span>
                  <span className={`px-2 py-1 text-xs rounded ${getSeverityColor(caseData.severity)}`}>
                    {caseData.severity}
                  </span>
                  <span className="px-2 py-1 text-xs rounded bg-gray-100 text-gray-700">
                    {caseData.category.replace(/_/g, ' ')}
                  </span>
                  {caseData.auto_generated && (
                    <span className="px-2 py-1 text-xs rounded bg-purple-100 text-purple-700">
                      Auto-generated
                    </span>
                  )}
                </div>
              </div>

              {/* Status selector */}
              <select
                value={caseData.status}
                onChange={(e) => handleStatusChange(e.target.value as Case['status'])}
                disabled={updatingStatus}
                className="w-full sm:w-auto sm:ml-4 flex-none border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <p className="mt-4 text-gray-600 [overflow-wrap:anywhere]">{caseData.description}</p>
          </div>

          {/* Affected pages */}
          {caseData.impacted_pages?.length > 0 && (
            <div className="bg-white rounded-lg shadow p-4 sm:p-6">
              <h2 className="font-semibold text-gray-900 mb-3">Affected Pages</h2>
              <div className="flex flex-wrap gap-2">
                {caseData.impacted_pages.map((page) => (
                  <span key={page} className="max-w-full px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs sm:text-sm font-mono break-all">
                    {page}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Linked sessions */}
          {caseData.linked_sessions?.length > 0 && (
            <div className="bg-white rounded-lg shadow p-4 sm:p-6">
              <h2 className="font-semibold text-gray-900 mb-3">Linked Sessions ({caseData.linked_sessions.length})</h2>
              <div className="space-y-1">
                {caseData.linked_sessions.map((sid) => (
                  <Link
                    key={sid}
                    to={`/sessions/${sid}`}
                    className="block px-3 py-2 bg-gray-50 hover:bg-blue-50 rounded text-sm font-mono text-blue-600 hover:text-blue-700"
                  >
                    {sid}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Comments */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-6">
            <h2 className="font-semibold text-gray-900 mb-4">
              Comments ({comments.length})
            </h2>

            {comments.length > 0 && (
              <div className="space-y-4 mb-6">
                {comments.map((c) => (
                  <div key={c.id} className="flex gap-3">
                    <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 text-sm font-semibold flex-shrink-0">
                      {c.user_id.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-baseline gap-2 mb-1">
                        <span className="text-sm font-medium text-gray-900">{c.user_id}</span>
                        <span className="text-xs text-gray-400">
                          {new Date(c.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">{c.content}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Add comment */}
            <div>
              <textarea
                ref={commentInputRef}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add a comment…"
                rows={3}
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAddComment();
                }}
              />
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-gray-400">⌘↵ to submit</span>
                <button
                  onClick={handleAddComment}
                  disabled={submitting || !commentText.trim()}
                  className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? 'Posting…' : 'Post Comment'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <IssueLinks caseId={caseData.id} />

          {/* Impact */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-6">
            <h2 className="font-semibold text-gray-900 mb-4">Impact</h2>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Users affected</dt>
                <dd className="font-semibold text-gray-900">{caseData.impacted_users}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Sessions affected</dt>
                <dd className="font-semibold text-gray-900">{caseData.impacted_sessions}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Priority</dt>
                <dd>
                  <span className={`px-2 py-0.5 rounded text-xs ${getPriorityColor(caseData.priority)}`}>
                    {caseData.priority}
                  </span>
                </dd>
              </div>
            </dl>
          </div>

          {/* Details */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-6">
            <h2 className="font-semibold text-gray-900 mb-4">Details</h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-gray-500">Created</dt>
                <dd className="text-gray-700 mt-0.5">{new Date(caseData.created_at).toLocaleString()}</dd>
              </div>
              {caseData.resolved_at && (
                <div>
                  <dt className="text-gray-500">Resolved</dt>
                  <dd className="text-gray-700 mt-0.5">{new Date(caseData.resolved_at).toLocaleString()}</dd>
                </div>
              )}
              {caseData.tags?.length > 0 && (
                <div>
                  <dt className="text-gray-500 mb-1">Tags</dt>
                  <dd className="flex flex-wrap gap-1">
                    {caseData.tags.map((tag) => (
                      <span key={tag} className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">
                        {tag}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}

function getStatusColor(status: string): string {
  switch (status) {
    case 'resolved': return 'bg-green-100 text-green-700';
    case 'in_progress': return 'bg-blue-100 text-blue-700';
    case 'investigating': return 'bg-purple-100 text-purple-700';
    case 'blocked': return 'bg-red-100 text-red-700';
    case 'ignored': return 'bg-gray-100 text-gray-500';
    default: return 'bg-yellow-100 text-yellow-700';
  }
}

function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'critical': return 'bg-red-100 text-red-700';
    case 'high': return 'bg-orange-100 text-orange-700';
    case 'medium': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-blue-100 text-blue-700';
  }
}

function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'high': return 'bg-red-100 text-red-700';
    case 'medium': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-gray-100 text-gray-600';
  }
}
