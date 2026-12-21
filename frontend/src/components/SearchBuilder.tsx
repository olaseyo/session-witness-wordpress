import { XMarkIcon, PlusIcon } from '@heroicons/react/24/outline';
import type { EventDefinition, SearchCondition, SearchQuery } from '@/services/api';

type Kind = 'url' | 'text' | 'number' | 'enum' | 'keyed' | 'defined';

type FieldDef = {
  field: string;
  label: string;
  kind: Kind;
  placeholder?: string;
  options?: { value: string; label: string }[];
};

const SIGNAL_OPTIONS = [
  { value: 'rage_click', label: 'Rage click' },
  { value: 'dead_click', label: 'Dead click' },
  { value: 'error_click', label: 'Error click' },
  { value: 'thrashed_cursor', label: 'Thrashed cursor' },
  { value: 'error_retry', label: 'Repeated errors' },
  { value: 'quick_back', label: 'Quick back' },
  { value: 'slow_response', label: 'Slow request' },
  { value: 'network_failure', label: 'Failed request' },
];

/** Mirrors search.Fields in the backend. */
export const FIELDS: FieldDef[] = [
  { field: 'url', label: 'Visited page', kind: 'url', placeholder: '/checkout/* or https://…' },
  { field: 'clicked', label: 'Clicked element', kind: 'text', placeholder: 'button.pay or text' },
  { field: 'defined_event', label: 'Did defined event', kind: 'defined' },
  { field: 'custom_event', label: 'Tracked event', kind: 'text', placeholder: 'event name' },
  { field: 'event_property', label: 'Event property', kind: 'keyed' },
  { field: 'signal', label: 'Frustration signal', kind: 'enum', options: SIGNAL_OPTIONS },
  { field: 'error', label: 'Error message', kind: 'text', placeholder: 'TypeError' },
  { field: 'frustration_score', label: 'Frustration score', kind: 'number' },
  { field: 'duration', label: 'Duration (seconds)', kind: 'number' },
  { field: 'page_views', label: 'Page views', kind: 'number' },
  { field: 'error_count', label: 'Error count', kind: 'number' },
  { field: 'user', label: 'User id', kind: 'text' },
  { field: 'trait', label: 'User trait', kind: 'keyed' },
  { field: 'browser', label: 'Browser', kind: 'enum', placeholder: 'Chrome' },
  { field: 'os', label: 'OS', kind: 'enum', placeholder: 'macOS' },
  {
    field: 'device_type',
    label: 'Device type',
    kind: 'enum',
    options: [
      { value: 'desktop', label: 'Desktop' },
      { value: 'mobile', label: 'Mobile' },
      { value: 'tablet', label: 'Tablet' },
    ],
  },
  { field: 'country', label: 'Country', kind: 'enum', placeholder: 'NG' },
];

const fieldDef = (field: string) => FIELDS.find((f) => f.field === field) ?? FIELDS[0];

function defaultCondition(field: string): SearchCondition {
  const def = fieldDef(field);
  switch (def.kind) {
    case 'number':
      return { field, op: 'gte', number: field === 'frustration_score' ? 40 : 1 };
    case 'text':
      return { field, op: field === 'error' || field === 'clicked' ? 'contains' : 'equals', value: '' };
    case 'keyed':
      return { field, op: 'equals', key: '', value: '' };
    case 'enum':
      return { field, value: def.options?.[0]?.value ?? '' };
    default:
      return { field, value: '' };
  }
}

const input =
  'px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400 bg-white';

interface Props {
  query: SearchQuery;
  onChange: (q: SearchQuery) => void;
  definitions: EventDefinition[];
}

export default function SearchBuilder({ query, onChange, definitions }: Props) {
  const setCondition = (i: number, c: SearchCondition) =>
    onChange({ ...query, conditions: query.conditions.map((old, j) => (j === i ? c : old)) });
  const remove = (i: number) => onChange({ ...query, conditions: query.conditions.filter((_, j) => j !== i) });
  const add = () => onChange({ ...query, conditions: [...query.conditions, defaultCondition('url')] });

  return (
    <div className="space-y-2">
      {query.conditions.length > 1 && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          Sessions matching
          <select
            className={input}
            value={query.match ?? 'all'}
            onChange={(e) => onChange({ ...query, match: e.target.value as 'all' | 'any' })}
          >
            <option value="all">all</option>
            <option value="any">any</option>
          </select>
          of these conditions
        </div>
      )}

      {query.conditions.map((c, i) => {
        const def = fieldDef(c.field);
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Field"
              className={input}
              value={c.field}
              onChange={(e) => setCondition(i, defaultCondition(e.target.value))}
            >
              {FIELDS.map((f) => (
                <option key={f.field} value={f.field}>
                  {f.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Include or exclude"
              className={input}
              value={c.negate ? 'not' : 'is'}
              onChange={(e) => setCondition(i, { ...c, negate: e.target.value === 'not' })}
            >
              <option value="is">{def.kind === 'number' || def.kind === 'enum' || def.field === 'user' || def.field === 'trait' ? 'is' : 'did'}</option>
              <option value="not">{def.kind === 'number' || def.kind === 'enum' || def.field === 'user' || def.field === 'trait' ? 'is not' : 'did not'}</option>
            </select>

            {def.kind === 'keyed' && (
              <input
                aria-label="Key"
                className={`${input} w-32`}
                placeholder={c.field === 'trait' ? 'plan' : 'property'}
                value={c.key ?? ''}
                onChange={(e) => setCondition(i, { ...c, key: e.target.value })}
              />
            )}

            {(def.kind === 'text' || def.kind === 'keyed') && (
              <select aria-label="Operator" className={input} value={c.op} onChange={(e) => setCondition(i, { ...c, op: e.target.value })}>
                <option value="equals">equals</option>
                <option value="contains">contains</option>
                {def.kind === 'keyed' && <option value="exists">exists</option>}
              </select>
            )}

            {def.kind === 'number' && (
              <>
                <select aria-label="Operator" className={input} value={c.op} onChange={(e) => setCondition(i, { ...c, op: e.target.value })}>
                  <option value="gte">≥</option>
                  <option value="gt">&gt;</option>
                  <option value="lte">≤</option>
                  <option value="lt">&lt;</option>
                  <option value="eq">=</option>
                </select>
                <input
                  aria-label="Number"
                  type="number"
                  className={`${input} w-24`}
                  value={c.number ?? ''}
                  onChange={(e) => setCondition(i, { ...c, number: e.target.value === '' ? undefined : Number(e.target.value) })}
                />
              </>
            )}

            {def.kind === 'enum' && def.options && (
              <select aria-label="Value" className={input} value={c.value} onChange={(e) => setCondition(i, { ...c, value: e.target.value })}>
                {def.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}

            {def.kind === 'defined' && (
              <select aria-label="Event" className={input} value={c.value} onChange={(e) => setCondition(i, { ...c, value: e.target.value })}>
                <option value="">Choose an event…</option>
                {definitions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            {(def.kind === 'url' ||
              (def.kind === 'text') ||
              (def.kind === 'keyed' && c.op !== 'exists') ||
              (def.kind === 'enum' && !def.options)) && (
              <input
                aria-label="Value"
                className={`${input} flex-1 min-w-[12rem]`}
                placeholder={def.placeholder}
                value={c.value ?? ''}
                onChange={(e) => setCondition(i, { ...c, value: e.target.value })}
              />
            )}

            <button
              type="button"
              onClick={() => remove(i)}
              className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50"
              aria-label="Remove condition"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          </div>
        );
      })}

      <button type="button" onClick={add} className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700">
        <PlusIcon className="w-3.5 h-3.5" /> Add condition
      </button>
    </div>
  );
}
