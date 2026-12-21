import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { ChatBubbleLeftRightIcon, PlayIcon } from '@heroicons/react/24/outline';
import { useStore } from '@/store';
import {
  surveysAPI,
  apiErrorMessage,
  type Survey,
  type SurveyInput,
  type SurveyResults,
  type SurveyResponse,
} from '@/services/api';

const DEFAULT_NPS = 'How likely are you to recommend us to a friend or colleague?';
const DEFAULT_FOLLOW_UP = "What's the main reason for your score?";

const EMPTY: SurveyInput = {
  name: '',
  kind: 'nps',
  question: DEFAULT_NPS,
  follow_up: DEFAULT_FOLLOW_UP,
  url_contains: '',
  delay_seconds: 10,
  sample_percent: 100,
  repeat_days: 90,
  active: true,
};

const PERIODS = [7, 30, 90, 365];

function npsColour(v: number | null | undefined): string {
  if (v === null || v === undefined) return 'text-slate-400';
  if (v >= 30) return 'text-emerald-600';
  if (v >= 0) return 'text-amber-600';
  return 'text-rose-600';
}

function formatNPS(v: number | null | undefined): string {
  if (v === null || v === undefined) return '–';
  return (v > 0 ? '+' : '') + Math.round(v);
}

export default function Surveys() {
  const projectId = useStore((s) => s.currentProject);
  const user = useStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'member';
  const { surveyId } = useParams<{ surveyId: string }>();
  const navigate = useNavigate();
  const [list, setList] = useState<Survey[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Survey | 'new' | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setList(await surveysAPI.list(projectId));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not load surveys'));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const selected = surveyId ? list.find((s) => s.id === surveyId) : undefined;

  if (editing) {
    return (
      <SurveyForm
        initial={editing === 'new' ? undefined : editing}
        onCancel={() => setEditing(null)}
        onSaved={async (s) => {
          setEditing(null);
          await load();
          navigate(`/surveys/${s.id}`);
        }}
      />
    );
  }

  if (selected) {
    return (
      <SurveyDetail
        survey={selected}
        canEdit={canEdit}
        onEdit={() => setEditing(selected)}
        onChanged={load}
        onDeleted={async () => {
          await load();
          navigate('/surveys');
        }}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Surveys</h1>
          <p className="mt-1 text-sm text-slate-500 max-w-2xl">
            Ask visitors a question on your site. Each answer is linked to the visitor's session, so a low
            score takes you straight to the replay of what went wrong.
          </p>
        </div>
        {canEdit && (
          <button className="btn-primary" onClick={() => setEditing('new')}>
            New survey
          </button>
        )}
      </div>

      {loading ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading…</div>
      ) : list.length === 0 ? (
        <div className="card p-10 text-center">
          <ChatBubbleLeftRightIcon className="h-10 w-10 mx-auto text-rose-400" />
          <h2 className="mt-3 font-medium text-slate-900">No surveys yet</h2>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Start with an NPS survey: one question, a 0–10 answer and an optional "why". It appears in a small panel
            in the corner of your site, wherever the SDK is installed.
          </p>
          {canEdit && (
            <button className="btn-primary mt-4" onClick={() => setEditing('new')}>
              Create an NPS survey
            </button>
          )}
        </div>
      ) : (
        <div className="card divide-y divide-slate-100">
          {list.map((s) => (
            <Link key={s.id} to={`/surveys/${s.id}`} className="flex items-center gap-4 px-4 sm:px-6 py-4 hover:bg-slate-50">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{s.name}</span>
                  <span className="badge bg-slate-100 text-slate-600">{s.kind === 'nps' ? 'NPS' : 'Question'}</span>
                  <span className={`badge ${s.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {s.active ? 'Live' : 'Paused'}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-slate-500 truncate">{s.question}</p>
              </div>
              {s.kind === 'nps' && (
                <div className="text-right flex-none">
                  <div className={`text-xl font-semibold ${npsColour(s.nps)}`}>{formatNPS(s.nps)}</div>
                  <div className="text-xs text-slate-400">NPS</div>
                </div>
              )}
              <div className="text-right flex-none w-20">
                <div className="text-sm font-medium text-slate-700">{s.responses}</div>
                <div className="text-xs text-slate-400">answers</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function SurveyForm({ initial, onCancel, onSaved }: {
  initial?: Survey;
  onCancel: () => void;
  onSaved: (s: Survey) => void;
}) {
  const projectId = useStore((s) => s.currentProject);
  const [form, setForm] = useState<SurveyInput>(() => (initial ? { ...initial } : { ...EMPTY }));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof SurveyInput>(k: K, v: SurveyInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    setSaving(true);
    try {
      const s = initial ? await surveysAPI.update(initial.id, form) : await surveysAPI.create(projectId, form);
      toast.success(initial ? 'Survey saved' : 'Survey created');
      onSaved(s);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save the survey'));
    } finally {
      setSaving(false);
    }
  };

  const label = 'block text-sm font-medium text-slate-700 mb-1';
  const hint = 'mt-1 text-xs text-slate-500';

  return (
    <form onSubmit={save} className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{initial ? 'Edit survey' : 'New survey'}</h1>
      </div>

      <div className="card p-4 sm:p-6 space-y-5">
        <div>
          <label className={label} htmlFor="sv-name">Name</label>
          <input id="sv-name" className="input" required maxLength={200} value={form.name}
            placeholder="Checkout NPS" onChange={(e) => set('name', e.target.value)} />
          <p className={hint}>Only you see this.</p>
        </div>

        <fieldset>
          <legend className={label}>Type</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              ['nps', 'NPS', 'A 0–10 score, then an optional "why".'],
              ['question', 'Question', 'One open question with a text answer.'],
            ] as const).map(([value, title, text]) => (
              <label key={value} className={`rounded-xl border p-3 cursor-pointer ${form.kind === value ? 'border-rose-400 bg-rose-50/50' : 'border-slate-200'}`}>
                <input type="radio" name="kind" className="sr-only" checked={form.kind === value}
                  onChange={() => setForm((f) => ({
                    ...f,
                    kind: value,
                    question: value === 'nps' && !f.question ? DEFAULT_NPS : value === 'question' && f.question === DEFAULT_NPS ? '' : f.question,
                    follow_up: value === 'question' ? '' : f.follow_up || DEFAULT_FOLLOW_UP,
                  }))} />
                <div className="font-medium text-slate-900">{title}</div>
                <div className="text-xs text-slate-500">{text}</div>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label className={label} htmlFor="sv-q">Question</label>
          <input id="sv-q" className="input" required maxLength={500} value={form.question}
            placeholder={form.kind === 'nps' ? DEFAULT_NPS : 'What almost stopped you signing up?'}
            onChange={(e) => set('question', e.target.value)} />
        </div>

        {form.kind === 'nps' && (
          <div>
            <label className={label} htmlFor="sv-f">Follow-up question</label>
            <input id="sv-f" className="input" maxLength={500} value={form.follow_up}
              onChange={(e) => set('follow_up', e.target.value)} />
            <p className={hint}>Asked after the score. Leave empty to ask only for the score.</p>
          </div>
        )}
      </div>

      <div className="card p-4 sm:p-6 space-y-5">
        <h2 className="font-semibold text-slate-900">Who sees it</h2>
        <div>
          <label className={label} htmlFor="sv-url">Pages</label>
          <input id="sv-url" className="input" maxLength={500} value={form.url_contains}
            placeholder="Every page" onChange={(e) => set('url_contains', e.target.value)} />
          <p className={hint}>Shown on pages whose address contains this text, for example <code>/checkout</code>. Leave empty for every page.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className={label} htmlFor="sv-delay">Delay (seconds)</label>
            <input id="sv-delay" type="number" min={0} max={3600} className="input" value={form.delay_seconds}
              onChange={(e) => set('delay_seconds', Number(e.target.value))} />
            <p className={hint}>Time on the page before it appears.</p>
          </div>
          <div>
            <label className={label} htmlFor="sv-sample">Visitors (%)</label>
            <input id="sv-sample" type="number" min={1} max={100} className="input" value={form.sample_percent}
              onChange={(e) => set('sample_percent', Number(e.target.value))} />
            <p className={hint}>Share of recorded visitors asked.</p>
          </div>
          <div>
            <label className={label} htmlFor="sv-repeat">Ask again after (days)</label>
            <input id="sv-repeat" type="number" min={0} max={3650} className="input" value={form.repeat_days}
              onChange={(e) => set('repeat_days', Number(e.target.value))} />
            <p className={hint}>0 asks again every visit.</p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} />
          Live (shown to visitors)
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save survey'}</button>
        <button className="btn-ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function SurveyDetail({ survey, canEdit, onEdit, onChanged, onDeleted }: {
  survey: Survey;
  canEdit: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [days, setDays] = useState(30);
  const [group, setGroup] = useState('');
  const [results, setResults] = useState<SurveyResults | null>(null);
  const [responses, setResponses] = useState<SurveyResponse[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([surveysAPI.results(survey.id, days), surveysAPI.responses(survey.id, days, group)])
      .then(([r, list]) => {
        if (!cancelled) {
          setResults(r);
          setResponses(list);
        }
      })
      .catch((err) => toast.error(apiErrorMessage(err, 'Could not load results')));
    return () => { cancelled = true; };
  }, [survey.id, days, group]);

  const toggle = async () => {
    try {
      await surveysAPI.update(survey.id, { ...survey, active: !survey.active });
      toast.success(survey.active ? 'Survey paused' : 'Survey is live');
      onChanged();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not update the survey'));
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${survey.name}" and all its answers?`)) return;
    try {
      await surveysAPI.remove(survey.id);
      toast.success('Survey deleted');
      onDeleted();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not delete the survey'));
    }
  };

  const isNPS = survey.kind === 'nps';
  const maxBar = Math.max(1, ...(results?.distribution ?? [0]));
  const pct = (n: number) => (results && results.responses ? Math.round((n * 100) / results.responses) : 0);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="text-sm text-slate-500">
        <Link to="/surveys" className="hover:text-slate-700">Surveys</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-900">{survey.name}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-slate-900">{survey.name}</h1>
            <span className={`badge ${survey.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {survey.active ? 'Live' : 'Paused'}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">{survey.question}</p>
          <p className="mt-1 text-xs text-slate-500">
            {survey.url_contains ? <>Pages containing <code>{survey.url_contains}</code></> : 'Every page'} · after {survey.delay_seconds}s ·{' '}
            {survey.sample_percent}% of visitors · {survey.repeat_days ? `again after ${survey.repeat_days} days` : 'every visit'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input !w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
            {PERIODS.map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          {canEdit && (
            <>
              <button className="btn-ghost border border-slate-200" onClick={toggle}>{survey.active ? 'Pause' : 'Make live'}</button>
              <button className="btn-ghost border border-slate-200" onClick={onEdit}>Edit</button>
              <button className="btn-ghost text-rose-600" onClick={remove}>Delete</button>
            </>
          )}
        </div>
      </div>

      {results && isNPS && (
        <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
          <div className="card p-5 text-center">
            <div className={`text-5xl font-semibold ${npsColour(results.nps)}`}>{formatNPS(results.nps)}</div>
            <div className="text-xs text-slate-500 mt-1">Net Promoter Score, from −100 to +100</div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
              <Group label="Promoters" sub="9–10" n={results.promoters} pct={pct(results.promoters)} tone="text-emerald-700 bg-emerald-50" onClick={() => setGroup('promoters')} active={group === 'promoters'} />
              <Group label="Passives" sub="7–8" n={results.passives} pct={pct(results.passives)} tone="text-amber-700 bg-amber-50" onClick={() => setGroup('passives')} active={group === 'passives'} />
              <Group label="Detractors" sub="0–6" n={results.detractors} pct={pct(results.detractors)} tone="text-rose-700 bg-rose-50" onClick={() => setGroup('detractors')} active={group === 'detractors'} />
            </div>
            <div className="mt-3 text-xs text-slate-500">{results.responses} answers</div>
          </div>
          <div className="card p-5">
            <h2 className="text-sm font-semibold text-slate-700 mb-3">Scores</h2>
            <div className="flex items-end gap-1 sm:gap-2 h-36" role="img"
              aria-label={`Score distribution: ${results.distribution.map((n, i) => `${i}: ${n}`).join(', ')}`}>
              {results.distribution.map((n, i) => (
                <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                  <div className="text-[10px] text-slate-500 mb-0.5">{n || ''}</div>
                  <div className={`w-full rounded-t ${i >= 9 ? 'bg-emerald-400' : i >= 7 ? 'bg-amber-300' : 'bg-rose-400'}`}
                    style={{ height: `${(n / maxBar) * 100}%`, minHeight: n ? 2 : 0 }} />
                  <div className="text-[11px] text-slate-600 mt-1">{i}</div>
                </div>
              ))}
            </div>
            {results.trend.length > 1 && (
              <div className="mt-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-2">NPS by week</h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {results.trend.map((p) => (
                    <div key={p.week} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <div className="text-slate-500">{new Date(p.week).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div>
                      <div className={`font-semibold ${npsColour(p.nps)}`}>{formatNPS(p.nps)} <span className="font-normal text-slate-400">({p.responses})</span></div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">
            Answers{group ? ` · ${group}` : ''}
          </h2>
          {group && <button className="text-sm text-rose-600 hover:underline" onClick={() => setGroup('')}>Show all</button>}
        </div>
        {responses.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            {survey.active ? 'No answers in this period yet.' : 'No answers in this period. The survey is paused.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {responses.map((r) => (
              <li key={r.id} className="flex gap-3 px-4 sm:px-6 py-4">
                {isNPS && (
                  <div className={`flex-none w-10 h-10 rounded-full flex items-center justify-center font-semibold ${
                    (r.score ?? 0) >= 9 ? 'bg-emerald-50 text-emerald-700' : (r.score ?? 0) >= 7 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                    {r.score}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${r.answer ? 'text-slate-800' : 'text-slate-400 italic'}`}>{r.answer || 'No comment'}</p>
                  <p className="mt-1 text-xs text-slate-500 [overflow-wrap:anywhere]">
                    {new Date(r.created_at).toLocaleString()} · {r.user_id || r.anonymous_id || 'Anonymous'}
                    {r.url && <> · {r.url.replace(/^https?:\/\/[^/]+/, '') || '/'}</>}
                  </p>
                </div>
                {r.session_id && r.has_replay && (
                  <Link to={`/sessions/${r.session_id}`} className="flex-none self-center inline-flex items-center gap-1 text-sm text-rose-600 hover:underline">
                    <PlayIcon className="w-4 h-4" /> Replay
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Group({ label, sub, n, pct, tone, onClick, active }: {
  label: string; sub: string; n: number; pct: number; tone: string; onClick: () => void; active: boolean;
}) {
  return (
    <button type="button" onClick={onClick}
      className={`rounded-lg p-2 ${tone} ${active ? 'ring-2 ring-offset-1 ring-slate-300' : ''}`}>
      <div className="font-semibold text-base">{pct}%</div>
      <div>{label}</div>
      <div className="opacity-70">{sub} · {n}</div>
    </button>
  );
}
