/** Path of a recorded URL, without its origin, query or fragment. */
export function pathOf(url: string | undefined): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    return u.pathname || '/';
  } catch {
    return url.split(/[?#]/)[0] || '/';
  }
}

/** Host a visit came from, without "www.", or "Direct" when there was none. */
export function referrerHost(ref: string | undefined): string {
  if (!ref) return 'Direct';
  try {
    return new URL(ref).hostname.replace(/^www\./, '') || 'Direct';
  } catch {
    return 'Direct';
  }
}

/** Fields the Sessions page accepts in its address, as search conditions. */
export const SESSION_LINK_FIELDS = ['user', 'signal', 'browser', 'os', 'device_type', 'url', 'error'] as const;

type LinkCondition = { field: string; op?: string; value?: string; number?: number; key?: string; negate?: boolean };

/** How each field's condition is written when it comes from a simple link. */
function simpleCondition(field: string, value: string): LinkCondition {
  if (field === 'user') return { field, op: 'equals', value };
  if (field === 'error') return { field, op: 'contains', value };
  return { field, value };
}

/**
 * Link to the Sessions page showing only matching sessions: the dashboard's
 * own filters (when they all must match) plus the row's, as `q` JSON.
 */
export function sessionsLink(
  filters: Partial<Record<(typeof SESSION_LINK_FIELDS)[number], string>>,
  days?: number,
  base?: { match?: 'all' | 'any'; conditions: LinkCondition[] },
  extra: LinkCondition[] = [],
): string {
  const row = [
    ...Object.entries(filters).filter(([, v]) => v).map(([k, v]) => simpleCondition(k, v as string)),
    ...extra,
  ];
  // "Any" filters can't be combined with the row's condition, so only the row's apply then.
  const keepBase = base && base.conditions.length > 0 && (base.match !== 'any' || row.length === 0);
  const conditions = [...(keepBase ? base.conditions : []), ...row];
  const p = new URLSearchParams();
  if (conditions.length > 0) {
    p.set('q', JSON.stringify({ match: keepBase && row.length === 0 ? base?.match ?? 'all' : 'all', conditions }));
  }
  if (days) p.set('days', String(days));
  return `/sessions?${p.toString()}`;
}

/** Reads a Sessions-page address: `q` JSON, or the simple field=value form. */
export function linkedQuery(params: URLSearchParams): { match: 'all' | 'any'; conditions: LinkCondition[] } {
  const raw = params.get('q');
  if (raw) {
    try {
      const q = JSON.parse(raw);
      if (Array.isArray(q?.conditions)) return { match: q.match === 'any' ? 'any' : 'all', conditions: q.conditions };
    } catch {
      /* fall through to the simple form */
    }
  }
  const conditions: LinkCondition[] = [];
  for (const field of SESSION_LINK_FIELDS) {
    const value = params.get(field);
    if (value) conditions.push(simpleCondition(field, value));
  }
  return { match: 'all', conditions };
}

/** Where the Sessions page keeps its last search, for the replay page's side list. */
export const LAST_SEARCH_KEY = 'sw:last-session-search';
