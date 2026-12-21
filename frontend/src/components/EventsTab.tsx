import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  eventDefinitionsAPI,
  apiErrorMessage,
  type EventDefinition,
  type EventDefinitionStats,
} from '@/services/api';

const TYPES = [
  { value: 'click', label: 'Click', patternLabel: 'Selector or element path', placeholder: 'button.add-to-cart or *checkout*' },
  { value: 'navigation', label: 'Page view', patternLabel: '', placeholder: '' },
  { value: 'custom', label: 'Tracked event', patternLabel: 'Event name', placeholder: 'purchase' },
  { value: 'error', label: 'Error', patternLabel: '', placeholder: '' },
  { value: 'network_error', label: 'Failed request', patternLabel: '', placeholder: '' },
];

const EMPTY = { name: '', event_type: 'click', selector_pattern: '', url_pattern: '' };

/**
 * Events defined after the fact from recorded clicks, page views and tracked
 * events. Definitions apply to all data already recorded.
 */
export default function EventsTab({ projectId }: { projectId: string }) {
  const [defs, setDefs] = useState<EventDefinition[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [stats, setStats] = useState<EventDefinitionStats | null>(null);
  const [days, setDays] = useState(30);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    eventDefinitionsAPI
      .list(projectId)
      .then((list) => {
        setDefs(list);
        setSelected(list[0]?.id ?? null);
      })
      .catch(() => setDefs([]));
  }, [projectId]);

  useEffect(() => {
    setStats(null);
    if (!selected) return;
    let cancelled = false;
    eventDefinitionsAPI
      .stats(selected, days)
      .then((s) => !cancelled && setStats(s))
      .catch((err) => toast.error(apiErrorMessage(err, 'Could not load event counts')));
    return () => {
      cancelled = true;
    };
  }, [selected, days]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const d = await eventDefinitionsAPI.create({ project_id: projectId, ...form });
      setDefs((list) => [...list, d].sort((a, b) => a.name.localeCompare(b.name)));
      setSelected(d.id);
      setForm(EMPTY);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save the event'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d: EventDefinition) => {
    if (!window.confirm(`Delete the event "${d.name}"? Segments that use it will stop matching.`)) return;
    try {
      await eventDefinitionsAPI.remove(d.id);
      setDefs((list) => list.filter((x) => x.id !== d.id));
      if (selected === d.id) setSelected(null);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not delete the event'));
    }
  };

  const typeDef = TYPES.find((t) => t.value === form.event_type) ?? TYPES[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="space-y-6">
        <form onSubmit={create} className="card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Define an event</h2>
          <input className="input w-full" placeholder="Name, e.g. Added to cart" value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className="input w-full" value={form.event_type}
            onChange={(e) => setForm({ ...form, event_type: e.target.value, selector_pattern: '' })}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          {typeDef.patternLabel && (
            <input className="input w-full" placeholder={typeDef.placeholder} aria-label={typeDef.patternLabel}
              value={form.selector_pattern} onChange={(e) => setForm({ ...form, selector_pattern: e.target.value })} />
          )}
          <input className="input w-full" placeholder="On pages (optional), e.g. /products/*" value={form.url_pattern}
            onChange={(e) => setForm({ ...form, url_pattern: e.target.value })} />
          <p className="text-[11px] text-slate-400">* matches anything. Applies to everything already recorded.</p>
          <button type="submit" disabled={saving || !form.name.trim()} className="btn-primary text-xs w-full">
            {saving ? 'Saving…' : 'Save event'}
          </button>
        </form>

        <div className="card divide-y divide-slate-100">
          {defs.length === 0 ? (
            <p className="p-5 text-sm text-slate-400">No events defined yet.</p>
          ) : (
            defs.map((d) => (
              <div key={d.id}
                className={`flex items-center gap-2 px-4 py-3 cursor-pointer ${selected === d.id ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                onClick={() => setSelected(d.id)}>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{d.name}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {TYPES.find((t) => t.value === d.event_type)?.label ?? d.event_type}
                    {d.selector_pattern && ` · ${d.selector_pattern}`}
                    {d.url_pattern && ` · on ${d.url_pattern}`}
                  </p>
                </div>
                <button onClick={(e) => { e.stopPropagation(); remove(d); }}
                  className="text-xs text-slate-400 hover:text-red-500">Delete</button>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-2 card p-4 sm:p-6 min-w-0">
        {!selected ? (
          <p className="text-sm text-slate-400">Define or choose an event to see how often it happens.</p>
        ) : !stats ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (
          <>
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">{stats.definition.name}</h2>
                <div className="flex gap-6 mt-2 text-sm text-slate-600">
                  <span><strong className="text-slate-900">{stats.total_count.toLocaleString()}</strong> times</span>
                  <span><strong className="text-slate-900">{stats.total_sessions.toLocaleString()}</strong> sessions</span>
                  <span><strong className="text-slate-900">{(stats.session_share * 100).toFixed(1)}%</strong> of sessions</span>
                </div>
              </div>
              <select className="input" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Range">
                <option value={7}>Last 7 days</option>
                <option value={14}>Last 14 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
              </select>
            </div>
            {stats.total_count === 0 ? (
              <p className="text-sm text-slate-400">No matching events in this period. Check the selector and page pattern.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={stats.days}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(d: string) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Events" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="sessions" name="Sessions" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </>
        )}
      </div>
    </div>
  );
}
