import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { casesAPI, teamAPI, apiErrorMessage, type TeamMember } from '@/services/api';
import type { Case } from '@/types';
import { toast } from 'react-hot-toast';
import IssueLinks from '@/components/IssueLinks';
import { Avatar, CATEGORY, COLUMNS, SEVERITIES, SEVERITY_ICON, caseKey } from '@/components/CaseBoard';
import { useStore } from '@/store';

type CaseEdit = Parameters<typeof casesAPI.update>[1];

const STATUS_LABEL: Record<Case['status'], string> = {
  ...(Object.fromEntries(COLUMNS.map((c) => [c.status, c.label])) as Record<Case['status'], string>),
  ignored: "Won't fix",
};
const PRIORITIES: Case['priority'][] = ['critical', 'high', 'medium', 'low'];

interface Comment {
  id: string;
  content: string;
  user_id: string;
  created_at: string;
}


export default function CaseDetail() {
  const { caseId } = useParams<{ caseId: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<Case | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const me = useStore((s) => s.user);
  const canEdit = me?.role !== 'viewer';

  useEffect(() => {
    teamAPI
      .list()
      .then(setTeam)
      .catch(() => setTeam([]));
  }, []);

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

  /** Saves one edit and shows the case as the server now has it. */
  const save = async (field: string, fields: CaseEdit, message?: string) => {
    if (!caseId || !caseData) return false;
    try {
      setSaving(field);
      const updated = await casesAPI.update(caseId, fields);
      setCaseData((prev) => (prev ? { ...prev, ...updated } : updated));
      if (message) toast.success(message);
      return true;
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save the change'));
      return false;
    } finally {
      setSaving(null);
    }
  };

  const saveTitle = async () => {
    const t = titleDraft.trim();
    if (!t || t === caseData?.title) return setEditingTitle(false);
    if (await save('title', { title: t })) setEditingTitle(false);
  };

  const saveDesc = async () => {
    if (descDraft === (caseData?.description ?? '')) return setEditingDesc(false);
    if (await save('description', { description: descDraft })) setEditingDesc(false);
  };

  const addLabel = async () => {
    const l = labelDraft.trim().toLowerCase();
    if (!l || !caseData) return;
    if ((caseData.tags || []).includes(l)) return setLabelDraft('');
    if (await save('tags', { tags: [...(caseData.tags || []), l] })) setLabelDraft('');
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
          {/* Header: key, editable title and description */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-6">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              {(() => {
                const cat = CATEGORY[caseData.category] ?? CATEGORY.ux;
                return (
                  <span title={cat.label} className={`inline-flex h-4 w-4 items-center justify-center rounded-sm ${cat.color}`}>
                    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
                      {cat.icon}
                    </svg>
                  </span>
                );
              })()}
              <span className="font-medium">{caseKey(caseData.id)}</span>
              {caseData.auto_generated && (
                <span className="rounded-sm bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-violet-700">
                  Auto
                </span>
              )}
            </div>

            {editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                maxLength={500}
                disabled={saving === 'title'}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveTitle();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                aria-label="Title"
                className="w-full rounded border-2 border-blue-500 px-2 py-1 text-xl sm:text-2xl font-semibold text-gray-900 focus:outline-none"
              />
            ) : (
              <h1
                onClick={() => {
                  if (!canEdit) return;
                  setTitleDraft(caseData.title);
                  setEditingTitle(true);
                }}
                title={canEdit ? 'Click to edit' : undefined}
                className={`-mx-2 rounded px-2 py-1 text-xl sm:text-2xl font-semibold text-gray-900 break-words [overflow-wrap:anywhere] ${
                  canEdit ? 'cursor-text hover:bg-slate-100' : ''
                }`}
              >
                {caseData.title}
              </h1>
            )}

            <h2 className="mt-5 mb-1 text-sm font-semibold text-slate-700">Description</h2>
            {editingDesc ? (
              <div>
                <textarea
                  autoFocus
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditingDesc(false);
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveDesc();
                  }}
                  rows={6}
                  aria-label="Description"
                  className="w-full rounded border-2 border-blue-500 px-3 py-2 text-sm text-gray-800 focus:outline-none"
                />
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={saveDesc}
                    disabled={saving === 'description'}
                    className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {saving === 'description' ? 'Saving…' : 'Save'}
                  </button>
                  <button onClick={() => setEditingDesc(false)} className="rounded px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div
                onClick={() => {
                  if (!canEdit) return;
                  setDescDraft(caseData.description ?? '');
                  setEditingDesc(true);
                }}
                className={`-mx-2 min-h-[48px] whitespace-pre-wrap rounded px-2 py-1.5 text-sm [overflow-wrap:anywhere] ${
                  canEdit ? 'cursor-text hover:bg-slate-100' : ''
                } ${caseData.description ? 'text-gray-700' : 'text-slate-400'}`}
              >
                {caseData.description || (canEdit ? 'Add a description…' : 'No description')}
              </div>
            )}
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

          {/* Details: every field editable, Jira style */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-5">
            <h2 className="font-semibold text-gray-900 mb-3">Details</h2>
            <dl className="grid grid-cols-[96px_1fr] items-center gap-x-3 gap-y-2 text-sm">
              <dt className="text-slate-500">Status</dt>
              <dd>
                <select
                  aria-label="Status"
                  value={caseData.status}
                  disabled={!canEdit || saving === 'status'}
                  onChange={(e) => save('status', { status: e.target.value as Case['status'] }, `Moved to ${STATUS_LABEL[e.target.value as Case['status']]}`)}
                  className={`w-full rounded border border-transparent px-2 py-1 text-sm text-slate-800 hover:border-slate-300 focus:border-blue-500 focus:outline-none disabled:opacity-60 disabled:hover:border-transparent font-semibold uppercase tracking-wide text-xs ${getStatusColor(caseData.status)}`}
                >
                  {(Object.keys(STATUS_LABEL) as Case['status'][]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </dd>

              <dt className="text-slate-500">Assignee</dt>
              <dd className="flex items-center gap-2">
                <Avatar member={team.find((m) => m.id === caseData.assigned_to)} size={24} />
                <select
                  aria-label="Assignee"
                  value={caseData.assigned_to ?? ''}
                  disabled={!canEdit || saving === 'assignee'}
                  onChange={(e) => save('assignee', { assigned_to: e.target.value }, e.target.value ? 'Assigned' : 'Unassigned')}
                  className="w-full rounded border border-transparent bg-transparent px-2 py-1 text-sm text-slate-800 hover:border-slate-300 hover:bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 disabled:hover:border-transparent"
                >
                  <option value="">Unassigned</option>
                  {caseData.assigned_to && !team.some((m) => m.id === caseData.assigned_to) && (
                    <option value={caseData.assigned_to}>Former member</option>
                  )}
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </dd>
              {canEdit && me && caseData.assigned_to !== me.id && (
                <>
                  <dt />
                  <dd>
                    <button
                      onClick={() => save('assignee', { assigned_to: me.id }, 'Assigned to you')}
                      className="px-2 text-xs font-medium text-blue-600 hover:underline"
                    >
                      Assign to me
                    </button>
                  </dd>
                </>
              )}

              <dt className="text-slate-500">Severity</dt>
              <dd className="flex items-center gap-1">
                <svg viewBox="0 0 16 16" className={`h-4 w-4 flex-none ${(SEVERITY_ICON[caseData.severity] ?? SEVERITY_ICON.medium).color}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={(SEVERITY_ICON[caseData.severity] ?? SEVERITY_ICON.medium).path} />
                </svg>
                <select
                  aria-label="Severity"
                  value={caseData.severity}
                  disabled={!canEdit || saving === 'severity'}
                  onChange={(e) => save('severity', { severity: e.target.value as Case['severity'] })}
                  className="w-full rounded border border-transparent bg-transparent px-2 py-1 text-sm text-slate-800 hover:border-slate-300 hover:bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 disabled:hover:border-transparent"
                >
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {SEVERITY_ICON[s].label}
                    </option>
                  ))}
                </select>
              </dd>

              <dt className="text-slate-500">Priority</dt>
              <dd>
                <select
                  aria-label="Priority"
                  value={caseData.priority}
                  disabled={!canEdit || saving === 'priority'}
                  onChange={(e) => save('priority', { priority: e.target.value as Case['priority'] })}
                  className="w-full rounded border border-transparent bg-transparent px-2 py-1 text-sm text-slate-800 hover:border-slate-300 hover:bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 disabled:hover:border-transparent capitalize"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p[0].toUpperCase() + p.slice(1)}
                    </option>
                  ))}
                </select>
              </dd>

              <dt className="text-slate-500">Type</dt>
              <dd>
                <select
                  aria-label="Type"
                  value={caseData.category}
                  disabled={!canEdit || saving === 'category'}
                  onChange={(e) => save('category', { category: e.target.value as Case['category'] })}
                  className="w-full rounded border border-transparent bg-transparent px-2 py-1 text-sm text-slate-800 hover:border-slate-300 hover:bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 disabled:hover:border-transparent"
                >
                  {!(caseData.category in CATEGORY) && <option value={caseData.category}>{caseData.category}</option>}
                  {(Object.keys(CATEGORY) as Case['category'][]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY[k].label}
                    </option>
                  ))}
                </select>
              </dd>

              <dt className="self-start pt-1 text-slate-500">Labels</dt>
              <dd className="flex flex-wrap items-center gap-1 px-2">
                {(caseData.tags || []).map((tag) => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded-sm bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                    {tag}
                    {canEdit && (
                      <button
                        aria-label={`Remove label ${tag}`}
                        onClick={() => save('tags', { tags: caseData.tags.filter((t) => t !== tag) })}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {canEdit && (
                  <input
                    value={labelDraft}
                    onChange={(e) => setLabelDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addLabel();
                      }
                    }}
                    onBlur={addLabel}
                    maxLength={40}
                    placeholder="Add label"
                    aria-label="Add label"
                    className="w-24 rounded border border-transparent px-1 py-0.5 text-xs hover:border-slate-300 focus:border-blue-500 focus:outline-none"
                  />
                )}
                {!canEdit && !(caseData.tags || []).length && <span className="text-slate-400">None</span>}
              </dd>
            </dl>
          </div>

          {/* Impact and dates */}
          <div className="bg-white rounded-lg shadow p-4 sm:p-5">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Users affected</dt>
                <dd className="font-semibold text-gray-900">{caseData.impacted_users}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Sessions affected</dt>
                <dd className="font-semibold text-gray-900">{caseData.impacted_sessions}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gray-500">Created</dt>
                <dd className="text-right text-gray-700">{new Date(caseData.created_at).toLocaleString()}</dd>
              </div>
              {caseData.updated_at && (
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-500">Updated</dt>
                  <dd className="text-right text-gray-700">{new Date(caseData.updated_at).toLocaleString()}</dd>
                </div>
              )}
              {caseData.resolved_at && (
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-500">Resolved</dt>
                  <dd className="text-right text-gray-700">{new Date(caseData.resolved_at).toLocaleString()}</dd>
                </div>
              )}
            </dl>
          </div>

          <IssueLinks caseId={caseData.id} />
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
