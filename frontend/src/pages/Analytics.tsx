import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '@/store';
import { analyticsAPI } from '@/services/api';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import type { Funnel, FunnelAnalysis, Heatmap, HeatmapElement } from '@/types';
import { toast } from 'react-hot-toast';
import PageSnapshot from '@/components/PageSnapshot';
import EventsTab from '@/components/EventsTab';

type Tab = 'funnels' | 'heatmaps' | 'events' | 'journeys' | 'retention' | 'signals';

interface Journey {
  path: string[];
  count: number;
  avg_duration_seconds?: number;
}

const TAB_LABELS: Record<Tab, string> = {
  funnels: 'Conversion Funnels',
  heatmaps: 'Heatmaps',
  events: 'Events',
  journeys: 'User Flows',
  retention: 'Retention',
  signals: 'Sentiment Signals',
};

export default function Analytics() {
  const currentProject = useStore((state) => state.currentProject);
  const [params] = useSearchParams();
  const wanted = params.get('tab') as Tab | null;
  const [activeTab, setActiveTab] = useState<Tab>(wanted && wanted in TAB_LABELS ? wanted : 'funnels');
  // A link such as /analytics?tab=heatmaps&url=/pricing opens that page's heatmap.
  const heatmapUrl = params.get('url') ?? '';
  const heatmapKind = params.get('type');

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Analytics</h1>
        <p className="mt-1 text-sm text-gray-600">
          Funnels, heatmaps, user journeys, retention, and sentiment signals
        </p>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 mb-6 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto">
        <nav className="-mb-px flex gap-5 sm:gap-6 whitespace-nowrap">
          {(Object.keys(TAB_LABELS) as Tab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`py-3 px-1 border-b-2 text-sm font-medium transition-colors ${
                activeTab === tab
                  ? 'border-sky-500 text-sky-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'funnels' && <FunnelsTab projectId={currentProject || 'demo-project'} />}
      {activeTab === 'heatmaps' && <HeatmapsTab projectId={currentProject || 'demo-project'} initialUrl={heatmapUrl} initialType={heatmapKind === 'scroll' || heatmapKind === 'attention' ? heatmapKind : 'click'} />}
      {activeTab === 'events' && <EventsTab projectId={currentProject || 'demo-project'} />}
      {activeTab === 'journeys' && <JourneysTab projectId={currentProject || 'demo-project'} />}
      {activeTab === 'retention' && <RetentionTab projectId={currentProject || 'demo-project'} />}
      {activeTab === 'signals' && <SignalsTab projectId={currentProject || 'demo-project'} />}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Funnels Tab
───────────────────────────────────────────── */
function FunnelsTab({ projectId }: { projectId: string }) {
  const [funnels, setFunnels] = useState<Funnel[]>([]);
  const [selected, setSelected] = useState<FunnelAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const emptyStep = () => ({ name: '', url_match: '', event_name: '', kind: 'page' as 'page' | 'event' });
  const [form, setForm] = useState({ name: '', steps: [emptyStep()] });
  const [avgOrderValue, setAvgOrderValue] = useState(0);

  // Saved funnels, newest first; the first one is opened.
  useEffect(() => {
    if (!projectId) return;
    analyticsAPI
      .listFunnels(projectId)
      .then((list) => {
        setFunnels(list);
        if (list.length > 0) loadAnalysis(list[0].id);
      })
      .catch(() => setFunnels([]));
  }, [projectId]);

  const addStep = () =>
    setForm((f) => ({ ...f, steps: [...f.steps, emptyStep()] }));
  const removeStep = (i: number) =>
    setForm((f) => ({ ...f, steps: f.steps.filter((_, idx) => idx !== i) }));
  const updateStep = (i: number, field: string, value: string) =>
    setForm((f) => ({
      ...f,
      steps: f.steps.map((s, idx) => (idx === i ? { ...s, [field]: value } : s)),
    }));

  const handleCreate = async () => {
    if (!form.name.trim() || form.steps.some((s) => !s.name || !(s.kind === 'event' ? s.event_name.trim() : s.url_match.trim()))) {
      toast.error('Fill in all funnel fields');
      return;
    }
    try {
      setCreating(true);
      const created: Funnel = await analyticsAPI.createFunnel({
        project_id: projectId,
        name: form.name,
        steps: form.steps.map((s, i) =>
          s.kind === 'event'
            ? { order: i + 1, name: s.name, url_match: '', event_name: s.event_name.trim() }
            : { order: i + 1, name: s.name, url_match: s.url_match.trim() },
        ),
      });
      setFunnels((prev) => [created, ...prev]);
      setShowCreate(false);
      setForm({ name: '', steps: [emptyStep()] });
      toast.success('Funnel created');
      await loadAnalysis(created.id);
    } catch {
      toast.error('Failed to create funnel');
    } finally {
      setCreating(false);
    }
  };

  const loadAnalysis = async (funnelId: string) => {
    try {
      setLoading(true);
      const analysis = await analyticsAPI.analyzeFunnel(funnelId);
      setSelected(analysis);
    } catch {
      toast.error('Failed to load funnel analysis');
    } finally {
      setLoading(false);
    }
  };

  const chartData = selected?.steps.map((s) => ({
    name: s.step.name,
    entered: s.sessions_entered,
    completed: s.sessions_completed,
    dropoff: Math.round(s.dropoff_rate * 100),
  })) ?? [];

  const formatCurrency = (value: number) =>
    '$' + value.toLocaleString('en-US');

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Conversion Funnels</h2>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2 bg-sky-500 text-white text-sm rounded-lg hover:bg-sky-600"
        >
          {showCreate ? 'Cancel' : '+ Create Funnel'}
        </button>
      </div>

      {/* Avg Order Value input */}
      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm text-gray-600 whitespace-nowrap">Avg. Order Value ($)</label>
        <input
          type="number"
          min={0}
          value={avgOrderValue || ''}
          onChange={(e) => setAvgOrderValue(Number(e.target.value))}
          placeholder="0"
          className="w-36 border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        {avgOrderValue > 0 && (
          <span className="text-xs text-gray-400">Lost Revenue column will appear in step table</span>
        )}
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="mb-6 bg-white rounded-lg shadow p-6 border border-sky-100">
          <h3 className="font-medium text-gray-900 mb-4">New Funnel</h3>
          <div className="mb-4">
            <label className="block text-sm text-gray-600 mb-1">Funnel name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Sign Up Flow"
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <div className="space-y-2 mb-4">
            <label className="block text-sm text-gray-600">Steps</label>
            {form.steps.map((step, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs text-gray-400 w-5">{i + 1}</span>
                <input
                  type="text"
                  value={step.name}
                  onChange={(e) => updateStep(i, 'name', e.target.value)}
                  placeholder="Step name"
                  className="flex-1 border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                <select
                  value={step.kind}
                  onChange={(e) => updateStep(i, 'kind', e.target.value)}
                  aria-label="Step matches"
                  className="border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500"
                >
                  <option value="page">Page</option>
                  <option value="event">Event</option>
                </select>
                {step.kind === 'event' ? (
                  <input
                    type="text"
                    value={step.event_name}
                    onChange={(e) => updateStep(i, 'event_name', e.target.value)}
                    placeholder="Event name (e.g. order_completed)"
                    list="funnel-event-names"
                    className="flex-1 border border-gray-300 rounded px-2 py-1.5 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                ) : (
                  <input
                    type="text"
                    value={step.url_match}
                    onChange={(e) => updateStep(i, 'url_match', e.target.value)}
                    placeholder="URL pattern (e.g. /checkout)"
                    className="flex-1 border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                )}
                {form.steps.length > 1 && (
                  <button
                    onClick={() => removeStep(i)}
                    className="text-red-400 hover:text-red-600 text-lg leading-none"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            <datalist id="funnel-event-names">
              {['product_viewed', 'added_to_cart', 'cart_viewed', 'checkout_started', 'order_completed', 'payment_failed', 'form_submitted', 'site_search'].map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <div className="flex flex-wrap items-center gap-4 mt-1">
              <button onClick={addStep} className="text-sm text-sky-600 hover:text-sky-700">
                + Add step
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    name: 'Shop revenue',
                    steps: [
                      ['Viewed a product', 'product_viewed'],
                      ['Added to cart', 'added_to_cart'],
                      ['Started checkout', 'checkout_started'],
                      ['Ordered', 'order_completed'],
                    ].map(([name, ev]) => ({ name, url_match: '', event_name: ev, kind: 'event' as const })),
                  })
                }
                className="text-sm text-sky-600 hover:text-sky-700"
                title="Uses the events the Session Witness WordPress plugin sends from WooCommerce"
              >
                Use the WooCommerce funnel
              </button>
            </div>
          </div>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="px-4 py-2 bg-sky-500 text-white text-sm rounded-lg hover:bg-sky-600 disabled:opacity-50"
          >
            {creating ? 'Creating…' : 'Create Funnel'}
          </button>
        </div>
      )}

      {/* Funnel list */}
      {funnels.length === 0 && !showCreate && (
        <div className="bg-white rounded-lg shadow p-12 text-center">
          <p className="text-gray-500">No funnels yet. Create one to track conversion rates.</p>
        </div>
      )}

      {funnels.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-6">
          {funnels.map((f) => (
            <button
              key={f.id}
              onClick={() => loadAnalysis(f.id)}
              className={`text-left p-3 rounded border text-sm font-medium transition-colors ${
                selected?.funnel.id === f.id
                  ? 'border-sky-500 bg-sky-50 text-sky-700'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-sky-300'
              }`}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}

      {/* Analysis result */}
      {loading && <div className="text-center py-8 text-gray-500">Loading analysis…</div>}
      {selected && !loading && (
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h3 className="font-semibold text-gray-900">{selected.funnel.name}</h3>
            <span className="text-sm text-gray-500">
              {selected.total_sessions} sessions analysed
            </span>
          </div>

          {/* Bar chart */}
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip
                formatter={(value, name) =>
                  name === 'dropoff' ? `${value}% drop-off` : `${value} sessions`
                }
              />
              <Bar dataKey="entered" name="Sessions entered" radius={[4, 4, 0, 0]}>
                {chartData.map((_, idx) => (
                  <Cell
                    key={idx}
                    fill={`hsl(${220 - idx * 20}, 70%, ${55 + idx * 5}%)`}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          {/* Step table */}
          <table className="w-full mt-6 text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-200">
                <th className="pb-2">Step</th>
                <th className="pb-2 text-right">Entered</th>
                <th className="pb-2 text-right">Completed</th>
                <th className="pb-2 text-right">Drop-off</th>
                <th className="pb-2 text-right">Avg time to next</th>
                {avgOrderValue > 0 && (
                  <th className="pb-2 text-right text-red-600">Lost Revenue</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {selected.steps.map((s) => {
                const droppedSessions = s.sessions_entered - s.sessions_completed;
                const lostRevenue = Math.round(droppedSessions * avgOrderValue);
                return (
                  <tr key={s.step.order}>
                    <td className="py-2 font-medium text-gray-900">{s.step.name}</td>
                    <td className="py-2 text-right text-gray-700">{s.sessions_entered}</td>
                    <td className="py-2 text-right text-gray-700">{s.sessions_completed}</td>
                    <td className="py-2 text-right">
                      <span
                        className={`font-semibold ${
                          s.dropoff_rate > 0.5
                            ? 'text-red-600'
                            : s.dropoff_rate > 0.25
                            ? 'text-yellow-600'
                            : 'text-green-600'
                        }`}
                      >
                        {(s.dropoff_rate * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-2 text-right text-gray-600">
                      {s.avg_time_to_next > 0
                        ? `${(s.avg_time_to_next / 1000).toFixed(1)}s`
                        : '—'}
                    </td>
                    {avgOrderValue > 0 && (
                      <td className="py-2 text-right font-semibold text-red-600">
                        {lostRevenue > 0 ? formatCurrency(lostRevenue) : '—'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Heatmaps Tab
───────────────────────────────────────────── */
interface ElementDot {
  key: string;
  left: number;
  top: number;
  intensity: number;
  count: number;
}

/**
 * Places element-relative click points on the rebuilt snapshot: each
 * element is found by its CSS path, and points land inside its box, so they
 * line up whatever the visitor's viewport width was.
 */
function placeElementDots(elements: HeatmapElement[], doc: Document, scale: number) {
  const dots: ElementDot[] = [];
  const unresolved: HeatmapElement[] = [];
  for (const el of elements) {
    let node: Element | null = null;
    try {
      node = doc.querySelector(el.path);
    } catch {
      node = null; // not a valid selector in this document
    }
    const rect = node?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      // Not in this snapshot (it appears after an interaction): place it by
      // its average page position when that was recorded.
      if (el.page_position) {
        const width = doc.documentElement.scrollWidth;
        const height = doc.documentElement.scrollHeight;
        const top = el.points.reduce((a, p) => Math.max(a, p.intensity), 0);
        dots.push({
          key: `${el.path}#page`,
          left: el.page_position.x * width * scale,
          top: el.page_position.y * height * scale,
          intensity: top,
          count: el.count,
        });
        continue;
      }
      unresolved.push(el);
      continue;
    }
    el.points.forEach((p, i) => {
      dots.push({
        key: `${el.path}#${i}`,
        left: (rect.left + p.x * rect.width) * scale,
        top: (rect.top + p.y * rect.height) * scale,
        intensity: p.intensity,
        count: p.count,
      });
    });
  }
  return { dots, unresolved };
}

function HeatmapsTab({ projectId, initialUrl = '', initialType = 'click' }: { projectId: string; initialUrl?: string; initialType?: 'click' | 'scroll' | 'attention' }) {
  const [url, setUrl] = useState(initialUrl);
  const [heatmapType, setHeatmapType] = useState<'click' | 'scroll' | 'attention'>(initialType);
  const [heatmap, setHeatmap] = useState<Heatmap | null>(null);
  const [previewEvents, setPreviewEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState<{ doc: Document; scale: number } | null>(null);
  const urlRef = useRef(url);
  urlRef.current = url;
  useEffect(() => {
    if (initialUrl) handleGenerate();
    // Only when opened from a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl, projectId]);

  const handleGenerate = async () => {
    const url = urlRef.current;
    if (!url.trim()) {
      toast.error('Enter a page path or URL');
      return;
    }
    try {
      setLoading(true);
      setSnapshot(null);
      const [result, preview] = await Promise.all([
        analyticsAPI.generateHeatmap(projectId, url.trim(), heatmapType),
        analyticsAPI.getPagePreview(projectId, url.trim()),
      ]);
      setHeatmap(result);
      setPreviewEvents(preview);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to generate heatmap');
    } finally {
      setLoading(false);
    }
  };

  const elements = heatmap?.elements ?? [];
  const placed = useMemo(
    (): { dots: ElementDot[]; unresolved: HeatmapElement[] } =>
      snapshot && elements.length ? placeElementDots(elements, snapshot.doc, snapshot.scale) : { dots: [], unresolved: [] },
    [elements, snapshot],
  );
  // Clicks recorded before element data existed, positioned by page coordinates.
  const legacyPoints = heatmap?.data ?? [];

  const intensityToColor = (intensity: number) => {
    if (intensity > 0.75) return 'bg-red-500';
    if (intensity > 0.5) return 'bg-orange-400';
    if (intensity > 0.25) return 'bg-yellow-300';
    return 'bg-blue-300';
  };
  const maxLegacy = legacyPoints.reduce((m, p) => Math.max(m, p.intensity), 0) || 1;
  const totalClicks = elements.reduce((n, e) => n + e.count, 0);

  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900 mb-4">Heatmaps</h2>

      {/* Controls */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <div className="flex items-end gap-4">
          <div className="flex-1">
            <label className="block text-sm text-gray-600 mb-1">Page</label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="/pricing, /blog/*, or https://example.com/pricing"
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
            />
            <p className="text-xs text-gray-400 mt-1">
              Matches the exact path or URL (query string ignored). Use * as a wildcard.
            </p>
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">Type</label>
            <select
              value={heatmapType}
              onChange={(e) => setHeatmapType(e.target.value as typeof heatmapType)}
              className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="click">Click</option>
              <option value="scroll">Scroll</option>
              <option value="attention">Attention</option>
            </select>
          </div>
          <button
            onClick={handleGenerate}
            disabled={loading}
            className="px-4 py-2 bg-sky-500 text-white text-sm rounded-lg hover:bg-sky-600 disabled:opacity-50"
          >
            {loading ? 'Generating…' : 'Generate'}
          </button>
        </div>
      </div>

      {/* Results */}
      {heatmap && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="font-medium text-gray-900 mb-4">
              {heatmapType.charAt(0).toUpperCase() + heatmapType.slice(1)} Heatmap
            </h3>
            <div className="relative rounded overflow-hidden border border-gray-200" style={{ height: 400 }}>
              {/* Latest recorded snapshot of the page (sensitive fields masked by the SDK) */}
              {previewEvents.length >= 2 ? (
                <PageSnapshot events={previewEvents} onRender={(doc, scale) => setSnapshot({ doc, scale })} />
              ) : (
                <div className="absolute inset-0 bg-gray-100 flex items-center justify-center">
                  <p className="text-xs text-gray-400">No page snapshot yet — visit the page with the SDK active</p>
                </div>
              )}
              <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.15)' }} />

              {/* Element-anchored clicks */}
              {placed.dots.map((d) => (
                <div
                  key={d.key}
                  title={`${d.count} click${d.count === 1 ? '' : 's'}`}
                  className={`absolute rounded-full opacity-75 ${intensityToColor(d.intensity)}`}
                  style={{
                    left: d.left,
                    top: d.top,
                    width: 10 + d.intensity * 22,
                    height: 10 + d.intensity * 22,
                    transform: 'translate(-50%, -50%)',
                    pointerEvents: 'none',
                  }}
                />
              ))}

              {/* Page-coordinate points (older clicks, scroll, attention) */}
              {legacyPoints.map((point, i) => (
                <div
                  key={i}
                  title={`Count: ${point.count}`}
                  className={`absolute rounded-full opacity-60 ${intensityToColor(point.intensity / maxLegacy)}`}
                  style={{
                    left: `${point.x * 100}%`,
                    top: `${point.y * 100}%`,
                    width: 16 + (point.intensity / maxLegacy) * 24,
                    height: 16 + (point.intensity / maxLegacy) * 24,
                    transform: 'translate(-50%, -50%)',
                    pointerEvents: 'none',
                  }}
                />
              ))}
              <span className="absolute bottom-2 right-2 text-xs text-white bg-black/40 px-1 rounded">
                {elements.length ? `${totalClicks} clicks on ${elements.length} elements` : `${legacyPoints.length} points`} · {heatmap.url}
              </span>
            </div>
            <div className="flex items-center gap-3 mt-3 text-xs text-gray-500">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-300 inline-block" /> Low</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-yellow-300 inline-block" /> Medium</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-orange-400 inline-block" /> High</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block" /> Hot</span>
            </div>
            {placed.unresolved.length > 0 && (
              <p className="text-xs text-gray-500 mt-2">
                {placed.unresolved.length} clicked element{placed.unresolved.length === 1 ? ' is' : 's are'} not in this
                snapshot (the page has changed, or they appear only after interaction).
              </p>
            )}
          </div>

          {/* Most-clicked elements */}
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="font-medium text-gray-900 mb-4">
              {elements.length ? `Most-clicked elements` : `Top hotspots`}
            </h3>
            <table className="w-full text-sm table-fixed">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="pb-2 w-8">#</th>
                  <th className="pb-2">{elements.length ? 'Element' : 'Position'}</th>
                  <th className="pb-2 w-20 text-right">
                    {elements.length || heatmap.type === 'click' ? 'Clicks' : heatmap.type === 'attention' ? 'Sessions' : 'Scrolls'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {elements.length
                  ? elements.slice(0, 20).map((e, i) => (
                      <tr key={e.path}>
                        <td className="py-1.5 text-gray-400">{i + 1}</td>
                        <td className="py-1.5 font-mono text-xs text-gray-700 truncate" title={e.path}>{e.path}</td>
                        <td className="py-1.5 text-right text-gray-700">{e.count}</td>
                      </tr>
                    ))
                  : [...legacyPoints]
                      // Attention ranks by dwell time; its count is sessions.
                      .sort((a, b) => (heatmap.type === 'attention' ? b.intensity - a.intensity : b.count - a.count))
                      .slice(0, 20)
                      .map((p, i) => (
                      <tr key={i}>
                        <td className="py-1.5 text-gray-400">{i + 1}</td>
                        <td className="py-1.5 font-mono text-xs text-gray-700">
                          ({(p.x * 100).toFixed(1)}%, {(p.y * 100).toFixed(1)}%)
                        </td>
                        <td className="py-1.5 text-right text-gray-700">{p.count}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!heatmap && !loading && (
        <div className="bg-white rounded-lg shadow p-12 text-center text-gray-500">
          Enter a page above and click Generate to see where users click, scroll, or focus.
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Journeys Tab (User Flows)
───────────────────────────────────────────── */
function JourneysTab({ projectId }: { projectId: string }) {
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsAPI
      .getUserJourneys(projectId)
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.journeys ?? [];
        setJourneys(list);
      })
      .catch(() => toast.error('Failed to load journeys'))
      .finally(() => setLoading(false));
  }, [projectId]);

  const maxCount = journeys.reduce((m, j) => Math.max(m, j.count), 0) || 1;

  // Build page-to-page transition map from first 3 pages of each journey
  const transitionMap = new Map<string, number>();
  journeys.forEach((journey) => {
    const pages = journey.path.slice(0, 3);
    for (let i = 0; i < pages.length - 1; i++) {
      const key = `${pages[i]}|||${pages[i + 1]}`;
      transitionMap.set(key, (transitionMap.get(key) ?? 0) + journey.count);
    }
  });

  const transitions = Array.from(transitionMap.entries())
    .map(([key, count]) => {
      const [src, dst] = key.split('|||');
      return { src, dst, count };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900 mb-4">User Flows</h2>

      {loading && <div className="text-center py-8 text-gray-500">Loading journeys…</div>}

      {!loading && journeys.length === 0 && (
        <div className="bg-white rounded-lg shadow p-12 text-center text-gray-500">
          No journey data yet. Sessions are analysed as users navigate your application.
        </div>
      )}

      {!loading && journeys.length > 0 && (
        <>
          {/* Flow Map */}
          {transitions.length > 0 && (
            <div className="bg-white rounded-lg shadow p-6 mb-6">
              <h3 className="font-medium text-gray-900 mb-4">Flow Map — Top Page Transitions</h3>
              <div className="space-y-2">
                {transitions.map((t, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="px-3 py-1 bg-sky-50 text-sky-700 rounded-full text-xs font-mono truncate max-w-[200px]">
                      {t.src}
                    </span>
                    <span className="text-gray-400 text-sm">→</span>
                    <span className="inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 bg-slate-900 text-white rounded-full text-xs font-semibold">
                      {t.count}
                    </span>
                    <span className="text-gray-400 text-sm">→</span>
                    <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-mono truncate max-w-[200px]">
                      {t.dst}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Journey list */}
          <div className="bg-white rounded-lg shadow divide-y divide-gray-100">
            <div className="hidden sm:grid px-6 py-3 bg-gray-50 rounded-t-lg grid-cols-12 text-xs font-medium text-gray-500 uppercase tracking-wide">
              <span className="col-span-8">Path</span>
              <span className="col-span-2 text-right">Sessions</span>
              <span className="col-span-2 text-right">Avg duration</span>
            </div>
            {journeys.map((journey, i) => (
              <div key={i} className="px-4 sm:px-6 py-4 grid grid-cols-2 sm:grid-cols-12 items-center gap-2">
                <div className="col-span-2 sm:col-span-8 flex flex-wrap items-center gap-1">
                  {journey.path.map((page, j) => (
                    <span key={j} className="flex items-center gap-1">
                      <span className="px-2 py-0.5 bg-sky-50 text-sky-700 rounded text-xs font-mono">
                        {page}
                      </span>
                      {j < journey.path.length - 1 && (
                        <span className="text-gray-400 text-xs">→</span>
                      )}
                    </span>
                  ))}
                </div>
                <div className="col-span-2 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-500 rounded-full"
                        style={{ width: `${(journey.count / maxCount) * 100}%` }}
                      />
                    </div>
                    <span className="text-sm font-medium text-gray-700">{journey.count}</span>
                  </div>
                </div>
                <div className="col-span-2 text-right text-sm text-gray-500">
                  {journey.avg_duration_seconds
                    ? `${Math.floor(journey.avg_duration_seconds / 60)}m ${Math.round(journey.avg_duration_seconds % 60)}s`
                    : '—'}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Retention Tab
───────────────────────────────────────────── */
type RetentionRow = {
  cohort_week: string;
  week_num: number;
  retained: number;
  cohort_size: number;
  rate: number;
};

function RetentionTab({ projectId }: { projectId: string }) {
  const [rows, setRows] = useState<RetentionRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsAPI
      .getRetention(projectId)
      .then((data) => setRows(data))
      .catch(() => toast.error('Failed to load retention data'))
      .finally(() => setLoading(false));
  }, [projectId]);

  // Build ordered list of unique cohort weeks (already DESC from server)
  const cohortWeeks = Array.from(new Set(rows.map((r) => r.cohort_week)));
  const weekNums = [0, 1, 2, 3, 4, 5, 6, 7];

  // Index rows by cohort_week + week_num for O(1) lookup
  const index = new Map<string, RetentionRow>();
  rows.forEach((r) => index.set(`${r.cohort_week}__${r.week_num}`, r));

  const cellBg = (rate: number) => {
    if (rate === 0) return '#f8fafc';
    return `rgba(14, 165, 233, ${Math.max(0.1, rate)})`;
  };

  const cellText = (rate: number) => {
    return rate > 0.5 ? '#fff' : '#0f172a';
  };

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Retention</h2>
        <p className="text-sm text-gray-500 mt-1">
          Weekly cohort retention — how many users return each week after their first session.
        </p>
      </div>

      {loading && <div className="text-center py-8 text-gray-500">Loading retention data…</div>}

      {!loading && cohortWeeks.length === 0 && (
        <div className="bg-white rounded-lg shadow p-12 text-center text-gray-500">
          No retention data yet. Come back once you have at least two weeks of sessions.
        </div>
      )}

      {!loading && cohortWeeks.length > 0 && (
        <div className="bg-white rounded-lg shadow overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="px-4 py-3 text-left font-medium">Cohort</th>
                {weekNums.map((w) => (
                  <th key={w} className="px-4 py-3 text-center font-medium whitespace-nowrap">
                    Week {w}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cohortWeeks.map((week) => {
                const week0 = index.get(`${week}__0`);
                const cohortSize = week0?.cohort_size ?? 0;
                return (
                  <tr key={week}>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                      <div>{week}</div>
                      {cohortSize > 0 && (
                        <div className="text-xs text-slate-400">{cohortSize} users</div>
                      )}
                    </td>
                    {weekNums.map((w) => {
                      const cell = index.get(`${week}__${w}`);
                      const rate = cell?.rate ?? 0;
                      const hasData = !!cell;
                      return (
                        <td
                          key={w}
                          className="px-4 py-3 text-center"
                          style={{
                            backgroundColor: hasData ? cellBg(rate) : '#f8fafc',
                            color: hasData ? cellText(rate) : '#94a3b8',
                          }}
                        >
                          {hasData ? `${Math.round(rate * 100)}%` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 py-2 border-t border-slate-100 flex items-center gap-4 text-xs text-slate-500">
            <span>Color intensity</span>
            {[0.1, 0.3, 0.5, 0.7, 1.0].map((r) => (
              <span
                key={r}
                className="inline-flex items-center gap-1"
              >
                <span
                  className="inline-block w-4 h-4 rounded"
                  style={{ backgroundColor: cellBg(r) }}
                />
                {Math.round(r * 100)}%
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Signals Tab (Sentiment Signals)
───────────────────────────────────────────── */
type SignalRow = {
  type: string;
  severity: string;
  url: string;
  count: number;
  affected_sessions: number;
};

const SIGNAL_LABELS: Record<string, string> = {
  rage_click: 'Rage Click',
  dead_click: 'Dead Click',
  error_retry: 'Error Retry',
  scroll_frenzy: 'Scroll Frenzy',
  u_turn: 'U-Turn',
};

const SEVERITY_COLORS: Record<string, string> = {
  critical: 'text-red-700 bg-red-50 border-red-200',
  high: 'text-orange-700 bg-orange-50 border-orange-200',
  medium: 'text-yellow-700 bg-yellow-50 border-yellow-200',
  low: 'text-green-700 bg-green-50 border-green-200',
};

function SignalsTab({ projectId }: { projectId: string }) {
  const [signals, setSignals] = useState<SignalRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsAPI
      .getSignalsSummary(projectId)
      .then((data) => setSignals(data))
      .catch(() => toast.error('Failed to load signals'))
      .finally(() => setLoading(false));
  }, [projectId]);

  const totalCount = signals.reduce((s, r) => s + r.count, 0);
  const uniquePages = new Set(signals.map((r) => r.url)).size;

  // Aggregate count by type for chart
  const byType = new Map<string, number>();
  signals.forEach((s) => {
    byType.set(s.type, (byType.get(s.type) ?? 0) + s.count);
  });
  const chartData = Array.from(byType.entries()).map(([type, count]) => ({
    name: SIGNAL_LABELS[type] ?? type,
    count,
  }));

  const mostCommon =
    chartData.length > 0
      ? chartData.reduce((a, b) => (a.count >= b.count ? a : b)).name
      : '—';

  const BAR_COLORS = ['#0ea5e9', '#f97316', '#eab308', '#22c55e', '#8b5cf6'];

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Sentiment Signals</h2>
        <p className="text-sm text-gray-500 mt-1">
          Aggregated frustration and friction signals from the last 7 days.
        </p>
      </div>

      {loading && <div className="text-center py-8 text-gray-500">Loading signals…</div>}

      {!loading && signals.length === 0 && (
        <div className="bg-white rounded-lg shadow p-12 text-center text-gray-500">
          No frustration signals recorded yet. Signals are detected automatically during session replay.
        </div>
      )}

      {!loading && signals.length > 0 && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <div className="bg-white rounded-lg shadow p-5">
              <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Total Signals</p>
              <p className="text-3xl font-bold text-slate-900">{totalCount.toLocaleString()}</p>
            </div>
            <div className="bg-white rounded-lg shadow p-5">
              <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Pages Affected</p>
              <p className="text-3xl font-bold text-slate-900">{uniquePages}</p>
            </div>
            <div className="bg-white rounded-lg shadow p-5">
              <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Most Common</p>
              <p className="text-xl font-bold text-slate-900">{mostCommon}</p>
            </div>
          </div>

          {/* Bar chart */}
          <div className="bg-white rounded-lg shadow p-6 mb-6">
            <h3 className="font-medium text-gray-900 mb-4">Signals by Type</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chartData} barCategoryGap="30%">
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value) => [`${value} signals`, 'Count']} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {chartData.map((_, idx) => (
                    <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Signals table */}
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-left font-medium">Severity</th>
                  <th className="px-4 py-3 text-left font-medium">URL</th>
                  <th className="px-4 py-3 text-right font-medium">Count</th>
                  <th className="px-4 py-3 text-right font-medium">Affected Sessions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {signals.map((s, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {SIGNAL_LABELS[s.type] ?? s.type}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
                          SEVERITY_COLORS[s.severity] ?? 'text-gray-600 bg-gray-50 border-gray-200'
                        }`}
                      >
                        {s.severity}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 max-w-xs truncate">
                      {s.url}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">
                      {s.count.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      {s.affected_sessions.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
