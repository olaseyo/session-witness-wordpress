import { useState, useEffect } from 'react';
import SignalSettingsForm from '@/components/SignalSettingsForm';
import IntegrationsForm from '@/components/IntegrationsForm';
import AssistantAccess from '@/components/AssistantAccess';
import EmailPreferencesCard from '@/components/EmailPreferencesCard';
import UsageCard from '@/components/UsageCard';
import PlanCard from '@/components/PlanCard';
import AuditLogCard from '@/components/AuditLogCard';
import SSOCard from '@/components/SSOCard';
import { inWordPress, swOrigin } from '@/utils/host';
import { toast } from 'react-hot-toast';
import { useStore } from '@/store';
import { projectsAPI, type ProjectSummary } from '@/services/api';

export default function Settings() {
  const currentProject = useStore((state) => state.currentProject);
  const setCurrentProject = useStore((state) => state.setCurrentProject);
  const isAdmin = useStore((state) => state.user?.role === 'admin');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  // API keys are only readable by admins and are fetched per project on demand.
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [projectForm, setProjectForm] = useState({ domain: '', retention_days: 90 });
  const [savingProject, setSavingProject] = useState(false);
  const [endUserId, setEndUserId] = useState('');
  const [erasing, setErasing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', domain: '' });
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);

  const active = projects.find((p) => p.id === currentProject) ?? projects[0] ?? null;

  useEffect(() => {
    projectsAPI.list()
      .then(setProjects)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    setApiKey(null);
    if (!active || !isAdmin) return;
    let cancelled = false;
    projectsAPI.getApiKey(active.id)
      .then((key) => { if (!cancelled) setApiKey(key); })
      .catch(() => { if (!cancelled) toast.error('Could not load the API key'); });
    return () => { cancelled = true; };
  }, [active?.id, isAdmin]);

  useEffect(() => {
    if (active) setProjectForm({ domain: active.domain, retention_days: active.retention_days });
  }, [active?.id, active?.domain, active?.retention_days]);

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    setSavingProject(true);
    try {
      const updated = await projectsAPI.update(active.id, projectForm);
      setProjects((list) => list.map((p) => (p.id === updated.id ? updated : p)));
      toast.success('Project settings saved');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save project settings');
    } finally {
      setSavingProject(false);
    }
  };

  const [pausing, setPausing] = useState(false);
  const togglePause = async () => {
    if (!active) return;
    const pause = !active.paused;
    if (pause && !confirm(`Pause recording for ${active.name}? Visitors' sessions won't be recorded and surveys won't show until you resume.`)) return;
    setPausing(true);
    try {
      const updated = await projectsAPI.update(active.id, { paused: pause });
      setProjects((list) => list.map((p) => (p.id === updated.id ? updated : p)));
      toast.success(pause ? 'Recording paused' : 'Recording resumed');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not change recording');
    } finally {
      setPausing(false);
    }
  };

  const handleErase = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = endUserId.trim();
    if (!active || !id) return;
    if (!window.confirm(
      `Permanently delete every session recorded for "${id}" in "${active.name}"?\n\nThis cannot be undone.`
    )) return;
    setErasing(true);
    try {
      const n = await projectsAPI.deleteEndUserData(active.id, id);
      toast.success(n === 0 ? 'No sessions found for that user' : `Deleted ${n} session${n === 1 ? '' : 's'}`);
      setEndUserId('');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to delete data');
    } finally {
      setErasing(false);
    }
  };

  const handleRotate = async () => {
    if (!active) return;
    if (!window.confirm(
      `Rotate the API key for "${active.name}"?\n\nThe current key stops working within a minute. ` +
      'Every site using it must be updated with the new key.'
    )) return;
    setRotating(true);
    try {
      setApiKey(await projectsAPI.rotateApiKey(active.id));
      toast.success('API key rotated');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to rotate API key');
    } finally {
      setRotating(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await projectsAPI.create(form.name, form.domain);
      const updated = await projectsAPI.list();
      setProjects(updated);
      setCurrentProject(res.id);
      setShowCreate(false);
      setForm({ name: '', domain: '' });
      toast.success(`Project "${res.name}" created`);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const copyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopied(true);
    toast.success('API key copied');
    setTimeout(() => setCopied(false), 2000);
  };

  // In production the dashboard's own address also serves /sdk.js and /ingest
  // (see deploy/single-host); the Vite dev server doesn't, so use the backend's port.
  const backendUrl = inWordPress()
    ? swOrigin()
    : import.meta.env.DEV
      ? `${window.location.protocol}//${window.location.hostname}:8080`
      : window.location.origin;
  const sdkSnippet = active
    ? `<script src="${backendUrl}/sdk.js"></script>\n<script>\n  SessionWitness.init({\n    apiKey: '${apiKey ?? 'YOUR_API_KEY'}',\n    apiEndpoint: '${backendUrl}',\n  });\n</script>`
    : '';

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-slate-500 text-sm mt-1">Manage your projects and SDK configuration</p>
      </div>

      {loading ? (
        <div className="card p-12 text-center text-slate-400">Loading…</div>
      ) : (
        <div className="space-y-6">

          {/* Projects list */}
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Projects</h2>
              {isAdmin && (
                <button onClick={() => setShowCreate(true)} className="btn-primary text-xs px-3 py-1.5">
                  + New Project
                </button>
              )}
            </div>

            {/* Create form */}
            {showCreate && (
              <form onSubmit={handleCreate} className="mb-4 p-4 bg-sky-50 border border-sky-200 rounded-xl">
                <p className="text-sm font-medium text-slate-700 mb-3">New Project</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Project Name</label>
                    <input className="input w-full" placeholder="My App" value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Domain</label>
                    <input className="input w-full" placeholder="myapp.com, localhost" value={form.domain}
                      onChange={(e) => setForm({ ...form, domain: e.target.value })} required />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Only pages on these domains (and their subdomains) can send data. Separate several with commas.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-3">
                  <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost text-xs">Cancel</button>
                  <button type="submit" disabled={creating} className="btn-primary text-xs">
                    {creating ? 'Creating…' : 'Create Project'}
                  </button>
                </div>
              </form>
            )}

            {projects.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-slate-400 text-sm mb-3">No projects yet</p>
                {isAdmin ? (
                  <button onClick={() => setShowCreate(true)} className="btn-primary">
                    Create your first project
                  </button>
                ) : (
                  <p className="text-xs text-slate-400">Ask an organization admin to create one.</p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => setCurrentProject(p.id)}
                    className={`flex items-center gap-4 p-3 rounded-xl cursor-pointer border transition-all ${
                      p.id === (active?.id) ? 'border-sky-300 bg-sky-50' : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${p.id === active?.id ? 'bg-sky-500' : 'bg-slate-300'}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-400 truncate">{p.domain}</p>
                    </div>
                    {p.id === active?.id && (
                      <span className="text-xs text-sky-600 font-medium bg-sky-100 px-2 py-0.5 rounded-full">Active</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {active && (
            <>
              {/* API Key */}
              <div className="card p-6">
                <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-3">API Key — {active.name}</h2>
                {isAdmin ? (
                  <>
                    <p className="text-xs text-slate-500 mb-3">
                      Use it in your SDK initialisation. Only requests from this project's domains are accepted.
                    </p>
                    <div className="flex items-center gap-3">
                      <code className="flex-1 bg-slate-900 text-sky-400 text-sm font-mono px-4 py-3 rounded-xl truncate">
                        {apiKey ?? 'Loading…'}
                      </code>
                      <button onClick={() => apiKey && copyKey(apiKey)} disabled={!apiKey} className="btn-ghost flex-shrink-0">
                        {copied ? '✓ Copied' : 'Copy'}
                      </button>
                      {!inWordPress() && (
                        <button onClick={handleRotate} disabled={!apiKey || rotating} className="btn-ghost flex-shrink-0 text-red-600">
                          {rotating ? 'Rotating…' : 'Rotate'}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Only organization admins can view the API key.</p>
                )}
              </div>

              {/* SDK Snippet (inside WordPress the plugin adds the recorder) */}
              {inWordPress() ? (
                <div className="card p-6">
                  <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-3">Recorder</h2>
                  <p className="text-sm text-slate-600">
                    The Session Witness plugin adds the recorder to your WordPress site with this project&apos;s key. Who is
                    recorded, privacy and WooCommerce events are set in WordPress under Session Witness → Plugin settings.
                  </p>
                </div>
              ) : (
              <div className="card p-6">
                <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-3">SDK Installation</h2>
                <p className="text-xs text-slate-500 mb-3">
                  Paste this into the <code className="bg-slate-100 px-1 rounded">&lt;head&gt;</code> of every page you want to track.
                </p>
                <div className="relative">
                  <pre className="bg-slate-900 text-slate-300 text-xs font-mono p-4 pt-9 sm:pt-4 sm:pr-16 rounded-xl overflow-x-auto leading-relaxed whitespace-pre">{sdkSnippet}</pre>
                  <button
                    onClick={() => { navigator.clipboard.writeText(sdkSnippet); toast.success('Snippet copied'); }}
                    className="absolute top-2.5 right-3 px-2 py-0.5 rounded bg-slate-800 text-xs text-slate-300 hover:text-white transition-colors"
                  >
                    Copy
                  </button>
                </div>
              </div>
              )}

              {/* Project settings (admins) */}
              {isAdmin && (
                <form onSubmit={handleSaveProject} className="card p-6">
                  <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-4">Data collection</h2>
                  <div className={`mb-5 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${active.paused ? 'bg-amber-50' : 'bg-slate-50'}`}>
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm font-medium ${active.paused ? 'text-amber-800' : 'text-slate-800'}`}>
                        {active.paused ? 'Recording is paused' : 'Recording is on'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {active.paused
                          ? `Paused since ${active.paused_at ? new Date(active.paused_at).toLocaleString() : 'now'}. New sessions and survey answers are refused; recorded data is kept.`
                          : 'Pause to stop recording this site without removing the snippet. Recorded data is kept.'}
                      </div>
                    </div>
                    <button type="button" onClick={togglePause} disabled={pausing}
                      className={`flex-shrink-0 ${active.paused ? 'btn-primary' : 'btn-ghost text-amber-700'}`}>
                      {pausing ? 'Saving…' : active.paused ? 'Resume recording' : 'Pause recording'}
                    </button>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Allowed domains</label>
                      <input className="input w-full" value={projectForm.domain}
                        onChange={(e) => setProjectForm({ ...projectForm, domain: e.target.value })} required />
                      <p className="text-[11px] text-slate-400 mt-1">
                        The SDK only accepts data from pages on these domains and their subdomains. Separate several with commas.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Keep recorded data for</label>
                      <select className="input w-full" value={projectForm.retention_days}
                        onChange={(e) => setProjectForm({ ...projectForm, retention_days: Number(e.target.value) })}>
                        {[7, 30, 90, 180, 365, 730, 1095].map((d) => (
                          <option key={d} value={d}>{d >= 365 ? `${d / 365} year${d > 365 ? 's' : ''}` : `${d} days`}</option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Sessions older than this are deleted automatically, within about an hour.
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end mt-4">
                    <button type="submit" disabled={savingProject} className="btn-primary text-xs">
                      {savingProject ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </form>
              )}

              {isAdmin && (
                <SignalSettingsForm
                  project={active}
                  onSaved={(updated) => setProjects((list) => list.map((p) => (p.id === updated.id ? updated : p)))}
                />
              )}

              {isAdmin && <IntegrationsForm projectId={active.id} />}

              {/* Privacy defaults (what the SDK does) */}
              <div className="card p-6">
                <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-3">Privacy</h2>
                <ul className="text-xs text-slate-600 space-y-2">
                  <li>
                    <span className="font-medium text-slate-800">Sensitive data masked.</span>{' '}
                    Passwords, PINs and one-time codes, card and bank details, and API keys and tokens are masked in the
                    visitor&apos;s browser; the rest of the page is recorded as shown. Add{' '}
                    <code className="bg-slate-100 px-1 rounded">data-private</code> to mask anything else, or set{' '}
                    <code className="bg-slate-100 px-1 rounded">privacyMasking: true</code> to mask all text.
                  </li>
                  <li>
                    <span className="font-medium text-slate-800">Excluded elements.</span>{' '}
                    Elements with <code className="bg-slate-100 px-1 rounded">data-sw-block</code> are not recorded at all.
                  </li>
                  <li>
                    <span className="font-medium text-slate-800">URLs and errors.</span>{' '}
                    Query strings (except <code className="bg-slate-100 px-1 rounded">utm_*</code>), tokens, emails and card
                    numbers are removed from recorded URLs and error messages.
                  </li>
                  <li>
                    <span className="font-medium text-slate-800">Consent.</span>{' '}
                    Use <code className="bg-slate-100 px-1 rounded">requireConsent: true</code> with
                    {' '}<code className="bg-slate-100 px-1 rounded">consent(true)</code>, and
                    {' '}<code className="bg-slate-100 px-1 rounded">SessionWitness.optOut()</code> for visitors who opt out.
                  </li>
                </ul>
              </div>

              {/* Erasure (admins) */}
              {isAdmin && (
                <form onSubmit={handleErase} className="card p-6">
                  <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-2">Delete a user&apos;s data</h2>
                  <p className="text-xs text-slate-500 mb-3">
                    For erasure requests: deletes every session in this project recorded for the user ID passed to
                    {' '}<code className="bg-slate-100 px-1 rounded">identify()</code> or the visitor&apos;s anonymous ID.
                    Stop recording that user first, or new sessions may be created.
                  </p>
                  <div className="flex items-center gap-3">
                    <input className="input flex-1" placeholder="User ID or anonymous ID" value={endUserId}
                      onChange={(e) => setEndUserId(e.target.value)} />
                    <button type="submit" disabled={erasing || !endUserId.trim()} className="btn-ghost text-red-600 flex-shrink-0">
                      {erasing ? 'Deleting…' : 'Delete data'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          <PlanCard />

          <UsageCard />

          <EmailPreferencesCard />

          {inWordPress() ? (
            <div className="card p-5 text-sm text-slate-600">
              <p className="font-semibold text-slate-800 mb-1">Account security</p>
              API tokens, single sign-on and team invitations are managed on Session Witness itself, not from your
              website&apos;s admin.{' '}
              <a href={`${swOrigin()}/settings`} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">
                Open Settings in a new tab ↗
              </a>
            </div>
          ) : (
            <>
              <AssistantAccess />
              {isAdmin && <SSOCard />}
            </>
          )}

          {isAdmin && <AuditLogCard />}
        </div>
      )}
    </div>
  );
}
