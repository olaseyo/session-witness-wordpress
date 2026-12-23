import { useEffect, useMemo, useState, type DragEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { casesAPI, teamAPI, type TeamMember } from '@/services/api';
import { useStore } from '@/store';
import type { Case } from '@/types';

/** Board columns, left to right. "Ignored" cases sit in Done's "Won't fix" lane, shown on request. */
export const COLUMNS: { status: Case['status']; label: string }[] = [
  { status: 'open', label: 'To do' },
  { status: 'investigating', label: 'Investigating' },
  { status: 'in_progress', label: 'In progress' },
  { status: 'blocked', label: 'Blocked' },
  { status: 'resolved', label: 'Done' },
];

export const SEVERITIES: Case['severity'][] = ['critical', 'high', 'medium', 'low'];

export const CATEGORY: Record<Case['category'], { label: string; color: string; icon: JSX.Element }> = {
  error: {
    label: 'Error',
    color: 'bg-red-500',
    icon: <circle cx="6" cy="6" r="2.5" fill="white" />,
  },
  ux: {
    label: 'UX',
    color: 'bg-violet-500',
    icon: <path d="M3 6.5l2 2 4-5" stroke="white" strokeWidth="1.6" fill="none" strokeLinecap="round" />,
  },
  performance: {
    label: 'Performance',
    color: 'bg-amber-500',
    icon: <path d="M6.6 2L3.5 6.8h2.2L5.4 10l3.1-4.8H6.3z" fill="white" />,
  },
  flow_confusion: {
    label: 'Flow',
    color: 'bg-sky-500',
    icon: <path d="M3 4h6M3 6h4M3 8h5" stroke="white" strokeWidth="1.3" strokeLinecap="round" />,
  },
};

export const SEVERITY_ICON: Record<Case['severity'], { color: string; label: string; path: string }> = {
  critical: { color: 'text-red-600', label: 'Critical', path: 'M3 9l5-4 5 4M3 5l5-4 5 4' },
  high: { color: 'text-red-500', label: 'High', path: 'M3 10l5-5 5 5' },
  medium: { color: 'text-amber-500', label: 'Medium', path: 'M3 6h10M3 10h10' },
  low: { color: 'text-sky-500', label: 'Low', path: 'M3 6l5 5 5-5' },
};

/** A short, stable reference for a case, shown like an issue key. */
export const caseKey = (id: string) => `SW-${id.replace(/-/g, '').slice(0, 5).toUpperCase()}`;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';

const AVATAR_COLORS = ['bg-sky-600', 'bg-violet-600', 'bg-emerald-600', 'bg-rose-600', 'bg-amber-600', 'bg-indigo-600'];
const avatarColor = (id: string) => AVATAR_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length];

export function Avatar({ member, size = 24, ring = false }: { member?: TeamMember; size?: number; ring?: boolean }) {
  const style = { width: size, height: size, fontSize: size * 0.42 };
  if (!member) {
    return (
      <span
        title="Unassigned"
        style={style}
        className={`inline-flex flex-none items-center justify-center rounded-full bg-slate-200 text-slate-500 ${ring ? 'ring-2 ring-white' : ''}`}
      >
        <svg viewBox="0 0 16 16" width={size * 0.6} height={size * 0.6} fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="5.5" r="3" />
          <path d="M2.5 14c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5z" />
        </svg>
      </span>
    );
  }
  return (
    <span
      title={member.name}
      style={style}
      className={`inline-flex flex-none items-center justify-center rounded-full font-semibold text-white ${avatarColor(member.id)} ${ring ? 'ring-2 ring-white' : ''}`}
    >
      {initials(member.name)}
    </span>
  );
}

type Props = { cases: Case[]; onChange: (cases: Case[]) => void };

export default function CaseBoard({ cases, onChange }: Props) {
  const navigate = useNavigate();
  const me = useStore((s) => s.user);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [query, setQuery] = useState('');
  const [assignees, setAssignees] = useState<string[]>([]); // member ids, or 'none'
  const [severity, setSeverity] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // The menu is fixed to the window so the board's scroll area doesn't clip it.
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; maxHeight: number }>({ top: 0, left: 0, maxHeight: 400 });
  const canEdit = me?.role !== 'viewer';

  // Close the card menu on any click outside it, or Escape.
  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close);
    };
  }, [menuFor]);

  useEffect(() => {
    teamAPI
      .list()
      .then(setTeam)
      .catch(() => setTeam([]));
  }, []);

  const memberById = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter((c) => {
      if (q && !`${c.title} ${c.description} ${caseKey(c.id)}`.toLowerCase().includes(q)) return false;
      if (severity && c.severity !== severity) return false;
      if (category && c.category !== category) return false;
      if (onlyMine && c.assigned_to !== me?.id) return false;
      if (assignees.length) {
        const who = c.assigned_to || 'none';
        if (!assignees.includes(who)) return false;
      }
      return true;
    });
  }, [cases, query, severity, category, onlyMine, assignees, me?.id]);

  const active = query || severity || category || onlyMine || assignees.length > 0;
  const clear = () => {
    setQuery('');
    setSeverity('');
    setCategory('');
    setOnlyMine(false);
    setAssignees([]);
  };
  const toggleAssignee = (id: string) =>
    setAssignees((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const columns = showIgnored ? [...COLUMNS, { status: 'ignored' as const, label: "Won't fix" }] : COLUMNS;

  /** Changes a case straight away and saves it; puts it back if the save fails. */
  const patch = async (id: string, fields: Parameters<typeof casesAPI.update>[1]) => {
    const before = cases.find((c) => c.id === id);
    if (!before) return;
    const local = { ...fields, assigned_to: fields.assigned_to === '' ? undefined : fields.assigned_to ?? before.assigned_to };
    onChange(cases.map((c) => (c.id === id ? { ...c, ...local } : c)));
    try {
      const updated = await casesAPI.update(id, fields);
      onChange(cases.map((c) => (c.id === id ? { ...c, ...updated } : c)));
    } catch {
      onChange(cases.map((c) => (c.id === id ? before : c)));
      toast.error('Could not update the case');
    }
  };

  const move = (id: string, status: Case['status']) => {
    const before = cases.find((c) => c.id === id);
    if (before && before.status !== status) patch(id, { status });
  };

  const menuPick = (e: MouseEvent, id: string, fields: Parameters<typeof casesAPI.update>[1]) => {
    e.stopPropagation();
    setMenuFor(null);
    patch(id, fields);
  };

  const onDrop = (e: DragEvent, status: Case['status']) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    setOverColumn(null);
    setDragId(null);
    if (id) move(id, status);
  };

  const select =
    'h-8 rounded border border-slate-300 bg-white px-2 text-sm text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500/40';

  return (
    <div>
      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative">
          <span className="sr-only">Search this board</span>
          <svg
            viewBox="0 0 16 16"
            className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this board"
            className="h-8 w-48 rounded border border-slate-300 bg-white pl-8 pr-2 text-sm focus:w-64 focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-[width]"
          />
        </label>

        {/* Assignee avatars, Jira style: click to filter, overlapping stack */}
        <div className="flex items-center" role="group" aria-label="Filter by assignee">
          {team.slice(0, 6).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => toggleAssignee(m.id)}
              aria-pressed={assignees.includes(m.id)}
              className={`-ml-1 first:ml-0 rounded-full transition-transform hover:-translate-y-0.5 hover:z-10 ${
                assignees.includes(m.id) ? 'z-10 ring-2 ring-blue-600 ring-offset-1' : ''
              }`}
            >
              <Avatar member={m} size={30} ring />
            </button>
          ))}
          {team.length > 6 && (
            <span className="-ml-1 inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-full bg-slate-200 px-1.5 text-xs font-medium text-slate-600 ring-2 ring-white">
              +{team.length - 6}
            </span>
          )}
          <button
            type="button"
            onClick={() => toggleAssignee('none')}
            aria-pressed={assignees.includes('none')}
            className={`-ml-1 rounded-full ${team.length === 0 ? 'ml-0' : ''} ${
              assignees.includes('none') ? 'z-10 ring-2 ring-blue-600 ring-offset-1' : ''
            }`}
          >
            <Avatar size={30} ring />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOnlyMine((v) => !v)}
          aria-pressed={onlyMine}
          className={`h-8 rounded px-3 text-sm font-medium ${
            onlyMine ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Only my cases
        </button>

        <select aria-label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value)} className={select}>
          <option value="">Severity</option>
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {SEVERITY_ICON[s].label}
            </option>
          ))}
        </select>

        <select aria-label="Type" value={category} onChange={(e) => setCategory(e.target.value)} className={select}>
          <option value="">Type</option>
          {(Object.keys(CATEGORY) as Case['category'][]).map((k) => (
            <option key={k} value={k}>
              {CATEGORY[k].label}
            </option>
          ))}
        </select>

        {active && (
          <button type="button" onClick={clear} className="h-8 rounded px-2 text-sm text-slate-600 hover:bg-slate-100">
            Clear filters
          </button>
        )}

        <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={showIgnored}
            onChange={(e) => setShowIgnored(e.target.checked)}
            className="rounded border-slate-300"
          />
          Show won't fix
        </label>
      </div>

      {/* Columns */}
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2" onScroll={() => menuFor && setMenuFor(null)}>
        {columns.map((col) => {
          const items = filtered.filter((c) => c.status === col.status);
          const over = overColumn === col.status;
          return (
            <section
              key={col.status}
              aria-label={col.label}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (overColumn !== col.status) setOverColumn(col.status);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverColumn(null);
              }}
              onDrop={(e) => onDrop(e, col.status)}
              className={`flex min-h-[420px] min-w-[250px] flex-1 basis-0 flex-col rounded-md transition-colors ${
                over ? 'bg-blue-50 ring-2 ring-inset ring-blue-300' : 'bg-slate-200/60'
              }`}
            >
              <header className="flex items-center gap-2 px-3 pb-2 pt-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{col.label}</h3>
                <span className="text-xs font-medium text-slate-500">{items.length}</span>
                {col.status === 'resolved' && (
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </header>
              <div className="flex flex-1 flex-col gap-2 px-2 pb-2">
                {items.map((c) => {
                  const cat = CATEGORY[c.category] ?? CATEGORY.ux;
                  const sev = SEVERITY_ICON[c.severity] ?? SEVERITY_ICON.medium;
                  const done = c.status === 'resolved' || c.status === 'ignored';
                  return (
                    <article
                      key={c.id}
                      draggable={canEdit}
                      tabIndex={0}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', c.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDragId(c.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverColumn(null);
                      }}
                      onClick={() => navigate(`/cases/${c.id}`)}
                      onKeyDown={(e) => e.key === 'Enter' && navigate(`/cases/${c.id}`)}
                      className={`group relative cursor-pointer rounded bg-white p-3 shadow-[0_1px_1px_rgba(9,30,66,.25),0_0_1px_rgba(9,30,66,.31)] transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        dragId === c.id ? 'opacity-40' : ''
                      }`}
                    >
                      {canEdit && (
                        <button
                          type="button"
                          aria-label="Card actions"
                          aria-haspopup="menu"
                          aria-expanded={menuFor === c.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (menuFor === c.id) return setMenuFor(null);
                            const r = e.currentTarget.getBoundingClientRect();
                            const width = 224;
                            const below = window.innerHeight - r.bottom - 12;
                            const openUp = below < 260 && r.top > below;
                            setMenuPos({
                              left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)),
                              top: openUp ? Math.max(8, r.top - Math.min(480, r.top - 8) - 4) : r.bottom + 4,
                              maxHeight: openUp ? Math.min(480, r.top - 12) : Math.min(480, below),
                            });
                            setMenuFor(c.id);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className={`absolute right-1.5 top-1.5 rounded px-1.5 text-base leading-6 text-slate-500 hover:bg-slate-200 focus:opacity-100 ${
                            menuFor === c.id ? 'bg-slate-200 opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                          }`}
                        >
                          ⋯
                        </button>
                      )}
                      {menuFor === c.id && (
                        <div
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{ top: menuPos.top, left: menuPos.left, maxHeight: menuPos.maxHeight }}
                          className="fixed z-50 w-56 cursor-default overflow-y-auto rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg"
                        >
                          <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Move to</p>
                          {[...COLUMNS, { status: 'ignored' as const, label: "Won't fix" }]
                            .filter((col) => col.status !== c.status)
                            .map((col) => (
                              <button key={col.status} role="menuitem" onClick={(e) => menuPick(e, c.id, { status: col.status })} className="block w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100">
                                {col.label}
                              </button>
                            ))}
                          <p className="mt-1 border-t border-slate-100 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Assignee</p>
                          {me && c.assigned_to !== me.id && (
                            <button role="menuitem" onClick={(e) => menuPick(e, c.id, { assigned_to: me.id })} className="block w-full px-3 py-1.5 text-left font-medium text-blue-600 hover:bg-slate-100">
                              Assign to me
                            </button>
                          )}
                          {team
                            .filter((m) => m.id !== c.assigned_to && m.id !== me?.id)
                            .map((m) => (
                              <button key={m.id} role="menuitem" onClick={(e) => menuPick(e, c.id, { assigned_to: m.id })} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100">
                                <Avatar member={m} size={18} />
                                {m.name}
                              </button>
                            ))}
                          {c.assigned_to && (
                            <button role="menuitem" onClick={(e) => menuPick(e, c.id, { assigned_to: '' })} className="block w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100">
                              Unassign
                            </button>
                          )}
                          <p className="mt-1 border-t border-slate-100 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Severity</p>
                          <div className="flex gap-1 px-2 pb-1.5">
                            {SEVERITIES.map((sv) => (
                              <button
                                key={sv}
                                role="menuitemradio"
                                aria-checked={c.severity === sv}
                                title={SEVERITY_ICON[sv].label}
                                onClick={(e) => menuPick(e, c.id, { severity: sv })}
                                className={`flex-1 rounded py-1 hover:bg-slate-100 ${c.severity === sv ? 'bg-blue-50 ring-1 ring-blue-200' : ''}`}
                              >
                                <svg viewBox="0 0 16 16" className={`mx-auto h-4 w-4 ${SEVERITY_ICON[sv].color}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d={SEVERITY_ICON[sv].path} />
                                </svg>
                                <span className="sr-only">{SEVERITY_ICON[sv].label}</span>
                              </button>
                            ))}
                          </div>
                          <button role="menuitem" onClick={(e) => { e.stopPropagation(); navigate(`/cases/${c.id}`); }} className="block w-full border-t border-slate-100 px-3 py-2 text-left text-slate-700 hover:bg-slate-100">
                            Open case…
                          </button>
                        </div>
                      )}
                      <p className={`pr-6 text-sm leading-snug text-slate-800 [overflow-wrap:anywhere] ${done ? 'line-through decoration-slate-400' : ''}`}>
                        {c.title}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {c.auto_generated && (
                          <span className="rounded-sm bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-violet-700">
                            Auto
                          </span>
                        )}
                        {(c.tags || []).slice(0, 2).map((t) => (
                          <span key={t} className="rounded-sm bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
                            {t}
                          </span>
                        ))}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <span title={cat.label} className={`inline-flex h-4 w-4 items-center justify-center rounded-sm ${cat.color}`}>
                          <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
                            {cat.icon}
                          </svg>
                        </span>
                        <span className={`text-xs font-medium text-slate-500 ${done ? 'line-through' : ''}`}>{caseKey(c.id)}</span>
                        <span className="ml-auto flex items-center gap-2">
                          <span
                            title={`${c.impacted_users} users affected`}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 text-[11px] font-medium text-slate-600"
                          >
                            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor" aria-hidden="true">
                              <circle cx="8" cy="5.5" r="3" />
                              <path d="M2.5 14c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5z" />
                            </svg>
                            {c.impacted_users}
                          </span>
                          <svg viewBox="0 0 16 16" className={`h-4 w-4 ${sev.color}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={`${sev.label} severity`}>
                            <title>{sev.label}</title>
                            <path d={sev.path} />
                          </svg>
                          <Avatar member={c.assigned_to ? memberById.get(c.assigned_to) : undefined} size={22} />
                        </span>
                      </div>
                    </article>
                  );
                })}
                {items.length === 0 && (
                  <div className={`flex flex-1 items-start justify-center rounded border-2 border-dashed pt-6 text-xs ${over ? 'border-blue-300 text-blue-600' : 'border-transparent text-slate-400'}`}>
                    {over ? 'Drop here' : active ? 'No matching cases' : ''}
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {canEdit ? 'Drag a card, or use its ⋯ menu, to change it. Click a card to open the case and edit every field.' : 'Click a card to open the case.'}
      </p>
    </div>
  );
}
