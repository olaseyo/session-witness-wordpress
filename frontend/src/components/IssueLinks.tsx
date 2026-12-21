import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import {
  integrationsAPI,
  apiErrorMessage,
  isUncertainIssue,
  ISSUE_TRACKERS,
  TRACKER_LABELS as LABELS,
  type IssueLink,
  type IssueTracker,
} from '@/services/api';

type Props = { caseId: string; suggestionId?: never } | { suggestionId: string; caseId?: never };

/** Issues filed in Jira, Linear or Azure DevOps from a case or suggestion, with buttons to file one. */
export default function IssueLinks(props: Props) {
  const [links, setLinks] = useState<IssueLink[]>([]);
  const [creating, setCreating] = useState<IssueTracker | null>(null);

  useEffect(() => {
    const load = props.caseId
      ? integrationsAPI.caseIssues(props.caseId)
      : integrationsAPI.suggestionIssues(props.suggestionId!);
    load.then(setLinks).catch(() => setLinks([]));
  }, [props.caseId, props.suggestionId]);

  const create = async (kind: IssueTracker, force = false) => {
    setCreating(kind);
    try {
      const link = props.caseId
        ? await integrationsAPI.createCaseIssue(props.caseId, kind, force)
        : await integrationsAPI.createSuggestionIssue(props.suggestionId!, kind, force);
      setLinks((l) => [...l.filter((x) => x.kind !== kind), link]);
      toast.success(`Created ${link.external_key}`);
    } catch (err) {
      if (isUncertainIssue(err)) {
        const again = window.confirm(
          `An earlier attempt to create the ${LABELS[kind]} issue didn't finish, so it may already exist.\n\n` +
            `Check ${LABELS[kind]} first. Create a new issue anyway?`,
        );
        if (again) {
          setCreating(null);
          return create(kind, true);
        }
      } else {
        toast.error(apiErrorMessage(err, `Could not create the ${LABELS[kind]} issue`));
      }
    } finally {
      setCreating(null);
    }
  };

  // Created and in-flight issues block a new one; uncertain ones can be retried.
  const filed = new Set(links.filter((l) => l.status !== 'unknown').map((l) => l.kind));

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h2 className="font-semibold text-gray-900 mb-4">Issues</h2>
      {links.length > 0 && (
        <ul className="space-y-2 mb-4">
          {links.map((l) => (
            <li key={l.id}>
              {l.status !== 'created' ? (
                <span className="text-sm text-amber-700">
                  {LABELS[l.kind]}: {l.status === 'pending' ? 'creating…' : 'outcome unknown — check the tracker'}
                </span>
              ) : (
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline"
              >
                {LABELS[l.kind]} {l.external_key}
                <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
              </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {ISSUE_TRACKERS
          .filter((k) => !filed.has(k))
          .map((k) => (
            <button
              key={k}
              onClick={() => create(k)}
              disabled={creating !== null}
              className="px-3 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50"
            >
              {creating === k ? 'Creating…' : `Create ${LABELS[k]} issue`}
            </button>
          ))}
      </div>
      <p className="text-xs text-gray-400 mt-3">
        The issue includes replay links, frustration signals and errors from the linked sessions.
      </p>
    </div>
  );
}
