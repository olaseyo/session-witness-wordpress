import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import ExportRuns from './ExportRuns';
import {
  integrationsAPI,
  apiErrorMessage,
  type Integration,
  type IntegrationKind,
} from '@/services/api';

type Field = { name: string; label: string; secret?: boolean; placeholder?: string; type?: 'text' | 'list' };

/** What each integration asks for. Secret fields are never shown again after saving. */
const KINDS: { kind: IntegrationKind; title: string; help: string; fields: Field[]; testable?: boolean }[] = [
  {
    kind: 'jira',
    title: 'Jira',
    help: 'Create Jira issues from cases. Use an API token from id.atlassian.com.',
    fields: [
      { name: 'base_url', label: 'Site URL', placeholder: 'https://your-team.atlassian.net' },
      { name: 'email', label: 'Account email' },
      { name: 'project_key', label: 'Project key', placeholder: 'WEB' },
      { name: 'issue_type', label: 'Issue type', placeholder: 'Task' },
      { name: 'api_token', label: 'API token', secret: true },
    ],
  },
  {
    kind: 'linear',
    title: 'Linear',
    help: 'Create Linear issues from cases. Use a personal API key (Settings → API).',
    fields: [
      { name: 'team_id', label: 'Team ID' },
      { name: 'api_key', label: 'API key', secret: true },
    ],
  },
  {
    kind: 'azure_devops',
    title: 'Azure DevOps',
    help: 'Create Azure Boards work items from cases. Use a personal access token with the Work Items (Read & write) scope.',
    fields: [
      { name: 'organization_url', label: 'Organization URL', placeholder: 'https://dev.azure.com/your-org' },
      { name: 'project', label: 'Project' },
      { name: 'work_item_type', label: 'Work item type', placeholder: 'Task' },
      { name: 'area_path', label: 'Area path (optional)', placeholder: 'Web\\Checkout' },
      { name: 'personal_access_token', label: 'Personal access token', secret: true },
    ],
  },
  {
    kind: 'slack',
    title: 'Slack alerts',
    help: 'Post to a channel when a case or suggestion becomes critical or affects 10+ users.',
    fields: [{ name: 'webhook_url', label: 'Incoming webhook URL', secret: true, placeholder: 'https://hooks.slack.com/services/…' }],
    testable: true,
  },
  {
    kind: 'webhook',
    title: 'Webhook',
    help: 'Signed JSON POSTs for escalations and finished exports. See docs/SELF_HOSTING.md for verifying signatures.',
    fields: [
      { name: 'url', label: 'Endpoint URL', placeholder: 'https://example.com/hooks/session-witness' },
      { name: 'events', label: 'Events (comma-separated, empty = all)', type: 'list', placeholder: 'escalation, replay.coverage_drop, export.completed' },
      { name: 'signing_secret', label: 'Signing secret (16+ characters)', secret: true },
    ],
    testable: true,
  },
  {
    kind: 's3_export',
    title: 'Nightly export (S3)',
    help: "Each night, the previous UTC day's sessions and events are written as Parquet to this bucket.",
    fields: [
      { name: 'endpoint', label: 'Endpoint', placeholder: 's3.amazonaws.com' },
      { name: 'bucket', label: 'Bucket' },
      { name: 'region', label: 'Region', placeholder: 'us-east-1' },
      { name: 'prefix', label: 'Key prefix (optional)', placeholder: 'session-witness/' },
      { name: 'access_key', label: 'Access key', secret: true },
      { name: 'secret_key', label: 'Secret key', secret: true },
    ],
  },
];

export default function IntegrationsForm({ projectId }: { projectId: string }) {
  const [saved, setSaved] = useState<Integration[]>([]);
  const [open, setOpen] = useState<IntegrationKind | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    integrationsAPI.list(projectId).then(setSaved).catch(() => setSaved([]));
    setOpen(null);
  }, [projectId]);

  const edit = (kind: IntegrationKind) => {
    const existing = saved.find((s) => s.kind === kind);
    const v: Record<string, string> = {};
    for (const [k, val] of Object.entries(existing?.config ?? {})) {
      v[k] = Array.isArray(val) ? val.join(', ') : String(val ?? '');
    }
    setValues(v);
    setOpen(kind);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const def = KINDS.find((k) => k.kind === open)!;
    const config: Record<string, any> = {};
    const secret: Record<string, string> = {};
    for (const f of def.fields) {
      const v = (values[f.name] ?? '').trim();
      if (f.secret) {
        if (v) secret[f.name] = v;
      } else if (f.type === 'list') {
        config[f.name] = v ? v.split(',').map((x) => x.trim()).filter(Boolean) : [];
      } else if (v) {
        config[f.name] = v;
      }
    }
    setBusy(true);
    try {
      await integrationsAPI.save(projectId, def.kind, config, secret);
      setSaved(await integrationsAPI.list(projectId));
      setOpen(null);
      toast.success(`${def.title} saved`);
    } catch (err) {
      toast.error(apiErrorMessage(err, `Could not save ${def.title}`));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (kind: IntegrationKind, title: string) => {
    if (!window.confirm(`Disconnect ${title}? Stored credentials are deleted.`)) return;
    try {
      await integrationsAPI.remove(projectId, kind);
      setSaved((list) => list.filter((s) => s.kind !== kind));
      setOpen(null);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not disconnect'));
    }
  };

  const test = async (kind: IntegrationKind) => {
    try {
      await integrationsAPI.test(projectId, kind);
      toast.success('Test notification delivered');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Test delivery failed'));
    }
  };

  return (
    <div className="card p-6">
      <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-1">Integrations</h2>
      <p className="text-xs text-slate-500 mb-4">Credentials are encrypted and can't be read back; leave a secret blank to keep it.</p>
      <ul className="divide-y divide-slate-100">
        {KINDS.map((def) => {
          const connected = saved.some((s) => s.kind === def.kind);
          return (
            <li key={def.kind} className="py-3">
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800">
                    {def.title}
                    {connected && <span className="ml-2 text-[11px] font-medium text-emerald-600">Connected</span>}
                  </p>
                  <p className="text-xs text-slate-500">{def.help}</p>
                </div>
                {connected && def.testable && (
                  <button type="button" onClick={() => test(def.kind)} className="btn-ghost text-xs">
                    Send test
                  </button>
                )}
                <button type="button" onClick={() => (open === def.kind ? setOpen(null) : edit(def.kind))} className="btn-ghost text-xs">
                  {open === def.kind ? 'Cancel' : connected ? 'Edit' : 'Connect'}
                </button>
              </div>

              {connected && def.kind === 's3_export' && open !== def.kind && <ExportRuns projectId={projectId} />}

              {open === def.kind && (
                <form onSubmit={save} className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {def.fields.map((f) => (
                    <label key={f.name} className={f.type === 'list' || f.name.endsWith('url') ? 'sm:col-span-2' : ''}>
                      <span className="block text-xs font-medium text-slate-600 mb-1">{f.label}</span>
                      <input
                        className="input w-full"
                        type={f.secret ? 'password' : 'text'}
                        autoComplete="off"
                        placeholder={f.secret && connected ? '•••••••• (unchanged)' : f.placeholder}
                        value={values[f.name] ?? ''}
                        onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                      />
                    </label>
                  ))}
                  <div className="sm:col-span-2 flex justify-between">
                    {connected ? (
                      <button type="button" onClick={() => remove(def.kind, def.title)} className="btn-ghost text-xs text-red-600">
                        Disconnect
                      </button>
                    ) : (
                      <span />
                    )}
                    <button type="submit" disabled={busy} className="btn-primary text-xs">
                      {busy ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
