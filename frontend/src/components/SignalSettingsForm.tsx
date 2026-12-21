import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { projectsAPI, type ProjectSummary, type SignalSettings } from '@/services/api';

/** Defaults from backend/internal/signals (DefaultWeights). */
const SIGNALS: { type: string; label: string; weight: number }[] = [
  { type: 'rage_click', label: 'Rage click', weight: 20 },
  { type: 'error_click', label: 'Error click', weight: 20 },
  { type: 'network_failure', label: 'Failed request', weight: 20 },
  { type: 'error_retry', label: 'Repeated errors', weight: 25 },
  { type: 'dead_click', label: 'Dead click', weight: 8 },
  { type: 'thrashed_cursor', label: 'Thrashed cursor', weight: 10 },
  { type: 'slow_response', label: 'Slow request', weight: 10 },
  { type: 'quick_back', label: 'Quick back', weight: 8 },
];

/** 4xx statuses a project may opt in to counting as errors. */
const OPT_IN_STATUSES = [401, 403, 404, 409, 422, 429];

interface Props {
  project: ProjectSummary;
  onSaved: (p: ProjectSummary) => void;
}

export default function SignalSettingsForm({ project, onSaved }: Props) {
  const [domains, setDomains] = useState('');
  const [statuses, setStatuses] = useState<number[]>([]);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const s = project.signal_settings ?? {};
    setDomains((s.first_party_domains ?? []).join(', '));
    setStatuses(s.network_error_statuses ?? []);
    setWeights(Object.fromEntries(Object.entries(s.weights ?? {}).map(([k, v]) => [k, String(v)])));
  }, [project.id, project.signal_settings]);

  const toggleStatus = (code: number) =>
    setStatuses((list) => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code].sort()));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const settings: SignalSettings = {
      first_party_domains: domains.split(',').map((d) => d.trim()).filter(Boolean),
      network_error_statuses: statuses,
      weights: Object.fromEntries(
        Object.entries(weights)
          .filter(([, v]) => v.trim() !== '')
          .map(([k, v]) => [k, Number(v)]),
      ),
    };
    setSaving(true);
    try {
      const updated = await projectsAPI.update(project.id, { signal_settings: settings });
      onSaved(updated);
      toast.success('Frustration settings saved');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save frustration settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card p-6">
      <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-4">Frustration signals</h2>
      <div className="space-y-5">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Other first-party domains</label>
          <input
            className="input w-full"
            value={domains}
            placeholder="api.example.net, payments.example.io"
            onChange={(e) => setDomains(e.target.value)}
          />
          <p className="text-[11px] text-slate-400 mt-1">
            Failed or slow requests count only for your own site and the domains above. Requests to other
            domains (ads, analytics, widgets) are ignored.
          </p>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1">Also count these responses as errors</span>
          <div className="flex flex-wrap gap-3">
            {OPT_IN_STATUSES.map((code) => (
              <label key={code} className="flex items-center gap-1.5 text-xs text-slate-700">
                <input type="checkbox" checked={statuses.includes(code)} onChange={() => toggleStatus(code)} />
                {code}
              </label>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Failed requests and 5xx responses always count. Other 4xx responses are often expected (for example
            401 before login), so they count only if selected.
          </p>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1">Signal weights</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
            {SIGNALS.map((s) => (
              <label key={s.type} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                {s.label}
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="input w-20 text-right"
                  placeholder={String(s.weight)}
                  value={weights[s.type] ?? ''}
                  onChange={(e) => setWeights({ ...weights, [s.type]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            How much one signal adds to a session&apos;s frustration score. Leave blank for the default; 0 turns a
            signal off. Applies to scores computed from now on.
          </p>
        </div>
      </div>
      <div className="flex justify-end mt-4">
        <button type="submit" disabled={saving} className="btn-primary text-xs">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
