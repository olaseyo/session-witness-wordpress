import { useEffect, useState } from 'react';
import { auditAPI, type AuditEntry } from '@/services/api';

const LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'project.create': 'Created a project',
  'project.update': 'Changed project settings',
  'project.api_key_rotate': 'Rotated the project API key',
  'end_user.erase': "Deleted an end user's data",
  'integration.save': 'Saved an integration',
  'integration.delete': 'Removed an integration',
  'integration.test': 'Tested an integration',
  'export.run': 'Ran an export',
  'insights.generate': 'Generated an AI insights report',
  'survey.create': 'Created a survey',
  'survey.update': 'Changed a survey',
  'survey.delete': 'Deleted a survey',
  'team.member_add': 'Added a team member',
  'case.create': 'Created a case',
  'case.status': 'Changed a case status',
  'case.assign': 'Assigned a case',
  'case.comment': 'Commented on a case',
  'case.issue_file': 'Filed an issue from a case',
  'suggestion.accept': 'Accepted a suggested case',
  'suggestion.dismiss': 'Dismissed a suggested case',
  'suggestion.issue_file': 'Filed an issue from a suggestion',
  'segment.create': 'Saved a segment',
  'segment.update': 'Changed a segment',
  'segment.delete': 'Deleted a segment',
  'event_definition.create': 'Defined an event',
  'event_definition.update': 'Changed an event definition',
  'event_definition.delete': 'Deleted an event definition',
  'funnel.create': 'Created a funnel',
  'api_token.create': 'Created an API token',
  'api_token.revoke': 'Revoked an API token',
};

function describe(e: AuditEntry): string {
  const parts: string[] = [];
  if (e.target_name) parts.push(e.target_name);
  else if (e.target_type === 'end_user' && e.target_id) parts.push(e.target_id);
  const d = e.details ?? {};
  for (const [k, v] of Object.entries(d)) {
    if (k === 'project_id') continue;
    parts.push(`${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  }
  return parts.join(' · ');
}

/** Sign-ins and changes across the organisation, for admins. */
export default function AuditLogCard() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = async (before?: number) => {
    setLoading(true);
    try {
      const page = await auditAPI.list(before, 50);
      setEntries((prev) => (before ? [...prev, ...page] : page));
      setMore(page.length === 50);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  return (
    <div className="card p-4 sm:p-6 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-2">Audit log</h2>
        <p className="text-xs text-slate-500">
          Sign-ins and every change made in the dashboard, across the organisation, kept for three years. Only admins can see it.
        </p>
      </div>
      {failed && <p className="text-sm text-red-600">Could not load the audit log.</p>}
      {!failed && entries.length === 0 && !loading && <p className="text-sm text-slate-400">Nothing recorded yet.</p>}
      {entries.length > 0 && (
        <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
          {entries.map((e) => (
            <li key={e.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4">
              <div className="sm:w-40 flex-shrink-0 text-xs text-slate-500 tabular-nums">{new Date(e.created_at).toLocaleString()}</div>
              <div className="flex-1 min-w-0">
                <div className={`text-sm ${e.action === 'auth.login_failed' ? 'text-red-700' : 'text-slate-800'}`}>
                  <span className="font-medium">{e.actor_name || e.actor_email || 'Someone'}</span>{' '}
                  <span>{(LABELS[e.action] ?? e.action).replace(/^./, (c) => c.toLowerCase())}</span>
                </div>
                {describe(e) && <div className="text-xs text-slate-500 break-words">{describe(e)}</div>}
              </div>
              {e.ip && <div className="text-xs text-slate-400 sm:text-right tabular-nums">{e.ip}</div>}
            </li>
          ))}
        </ul>
      )}
      {more && (
        <button className="btn-ghost" disabled={loading} onClick={() => load(entries[entries.length - 1]?.id)}>
          {loading ? 'Loading…' : 'Load more'}
        </button>
      )}
    </div>
  );
}
