import axios from 'axios';
import { inWordPress } from '@/utils/host';
import type {
  User,
  Session,
  SessionReplayData,
  Case,
  CaseSuggestion,
  Funnel,
  FunnelAnalysis,
  Heatmap,
  FrustrationSignal,
} from '@/types';

const api = axios.create({
  // Inside WordPress every call goes through the plugin, which forwards it
  // to the Session Witness API.
  baseURL: window.SessionWitnessWP?.apiBase ?? '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use((config) => {
  if (window.SessionWitnessWP) {
    config.headers['X-WP-Nonce'] = window.SessionWitnessWP.nonce;
    return config;
  }
  const token = localStorage.getItem('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// An operator disabled this account: sign out at once (on Session Witness
// itself; inside WordPress the plugin shows the error).
api.interceptors.response.use(undefined, (error) => {
  const disabled = error.response?.status === 403 && error.response?.data?.code === 'account_disabled';
  // A sign-in ended elsewhere (password reset, signed out everywhere, expired).
  const ended =
    error.response?.status === 401 && !inWordPress() && localStorage.getItem('auth_token') && !String(error.config?.url ?? '').startsWith('/auth/');
  if (disabled || ended) {
    localStorage.removeItem('auth_token');
    if (!inWordPress() && window.location.pathname !== '/login') window.location.href = '/login';
  }
  return Promise.reject(error);
});

// Auth
export const authAPI = {
  login: async (email: string, password: string) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('auth_token', data.token);
    return data;
  },

  /**
   * Creates an account. When the server requires email verification it
   * returns { verification_required: true } and nothing is signed in yet.
   */
  register: async (
    email: string,
    password: string,
    name: string,
    organization = '',
  ): Promise<{ token: string; user: User } | { verification_required: true; email: string }> => {
    const { data } = await api.post('/auth/register', { email, password, name, organization });
    if (data.token) localStorage.setItem('auth_token', data.token);
    return data;
  },

  lookupInvite: async (token: string): Promise<{ email: string; name: string; organization: string; has_password: boolean }> =>
    (await api.get('/auth/invite', { params: { token } })).data,
  acceptInvite: async (token: string, password: string): Promise<{ token: string; user: User }> => {
    const { data } = await api.post('/auth/accept-invite', { token, password });
    localStorage.setItem('auth_token', data.token);
    return data;
  },
  updatePreferences: async (prefs: { timezone?: string; email_digest?: boolean; email_alerts?: boolean; email_reminders?: boolean }): Promise<void> => {
    await api.patch('/auth/me/preferences', prefs);
  },
  verifyEmail: async (token: string): Promise<{ token: string; user: User }> => {
    const { data } = await api.post('/auth/verify-email', { token });
    localStorage.setItem('auth_token', data.token);
    return data;
  },

  resendVerification: async (email: string) => {
    await api.post('/auth/resend-verification', { email });
  },
  forgotPassword: async (email: string): Promise<void> => {
    await api.post('/auth/forgot-password', { email });
  },
  resetPassword: async (token: string, password: string): Promise<{ token: string; user: User }> => {
    const { data } = await api.post('/auth/reset-password', { token, password });
    localStorage.setItem('auth_token', data.token);
    return data;
  },

  logout: () => {
    localStorage.removeItem('auth_token');
  },

  getCurrentUser: async (): Promise<User> => {
    const { data } = await api.get('/auth/me');
    return data;
  },
};

// Projects
/** A project's frustration rules (see docs/FRUSTRATION_SCORE.md). */
export type SignalSettings = {
  first_party_domains?: string[];
  network_error_statuses?: number[];
  weights?: Record<string, number>;
};

export type ProjectSummary = {
  id: string;
  name: string;
  domain: string;
  retention_days: number;
  signal_settings?: SignalSettings;
  created_at?: string;
  /** Recording is paused: the SDK's data is refused. */
  paused?: boolean;
  paused_at?: string;
};

export const projectsAPI = {
  // Listings never include API keys; admins fetch them with getApiKey.
  list: async (): Promise<ProjectSummary[]> => {
    const { data } = await api.get('/projects');
    return data;
  },
  create: async (name: string, domain: string): Promise<ProjectSummary & { api_key: string }> => {
    const { data } = await api.post('/projects', { name, domain });
    return data;
  },
  getApiKey: async (projectId: string): Promise<string> => {
    const { data } = await api.get(`/projects/${projectId}/api-key`);
    return data.api_key;
  },
  rotateApiKey: async (projectId: string): Promise<string> => {
    const { data } = await api.post(`/projects/${projectId}/api-key/rotate`);
    return data.api_key;
  },
  update: async (
    projectId: string,
    changes: Partial<Pick<ProjectSummary, 'name' | 'domain' | 'retention_days' | 'signal_settings' | 'paused'>>
  ): Promise<ProjectSummary> => {
    const { data } = await api.patch(`/projects/${projectId}`, changes);
    return data;
  },
  /** Erases all sessions recorded for one end user (identify() id or anonymous id). */
  deleteEndUserData: async (projectId: string, endUserId: string): Promise<number> => {
    const { data } = await api.delete(
      `/projects/${projectId}/end-users/${encodeURIComponent(endUserId)}`
    );
    return data.sessions_deleted;
  },
};

// Team (members of the current user's organization)
export type TeamRole = 'admin' | 'member' | 'viewer';
export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  created_at: string;
  /** Invited by email and hasn't accepted yet. */
  invite_pending?: boolean;
  invite_expired?: boolean;
};

export interface APIToken {
  id: string;
  name: string;
  prefix: string;
  last_used_at?: string;
  created_at: string;
}

export interface UsageMonth {
  month: string; // YYYY-MM
  project_id: string;
  project_name: string;
  sessions: number;
  /** Sessions with a replay worth watching; these count toward the plan. */
  billable_sessions: number;
  active_users: number;
  identified_users: number;
}

/** Monthly active users and sessions for the organisation. */
export const usageAPI = {
  get: async (months = 6): Promise<{ current_month: string; usage: UsageMonth[] }> =>
    (await api.get('/usage', { params: { months } })).data,
};

export interface AuditEntry {
  id: number;
  user_id?: string;
  actor_email: string;
  actor_name?: string;
  action: string;
  target_type?: string;
  target_id?: string;
  target_name?: string;
  details?: Record<string, unknown>;
  ip?: string;
  user_agent?: string;
  created_at: string;
}

/** The organisation's audit log (admins only), newest first. */
export const auditAPI = {
  list: async (before?: number, limit = 50): Promise<AuditEntry[]> =>
    (await api.get('/audit-log', { params: { before, limit } })).data.entries,
};

export interface SSODomain {
  domain: string;
  verified: boolean;
  verified_at?: string;
  record_name: string;
  record_value: string;
}

export interface SSOConfig {
  configured: boolean;
  issuer: string;
  client_id: string;
  has_secret: boolean;
  default_role: 'member' | 'viewer';
  require_sso: boolean;
  redirect_url: string;
  domains: SSODomain[];
}

/** Single sign-on settings (admins only). */
export const ssoAPI = {
  get: async (): Promise<SSOConfig> => (await api.get('/sso')).data,
  save: async (input: { issuer: string; client_id: string; client_secret?: string; default_role: string; require_sso: boolean }): Promise<SSOConfig> =>
    (await api.put('/sso', input)).data,
  remove: async () => { await api.delete('/sso'); },
  addDomain: async (domain: string): Promise<SSODomain> => (await api.post('/sso/domains', { domain })).data,
  verifyDomain: async (domain: string) => { await api.post(`/sso/domains/${encodeURIComponent(domain)}/verify`); },
  removeDomain: async (domain: string) => { await api.delete(`/sso/domains/${encodeURIComponent(domain)}`); },
};

export type OverviewCount = { key: string; sessions: number };
type OverviewVital = { p75: number | null; rating: 'good' | 'needs_improvement' | 'poor' | ''; samples: number };
export interface Overview {
  days: number;
  sessions: number;
  pages_per_session: number;
  scroll_depth: number;
  avg_duration: number;
  error_session_pct: number;
  users: { live: number; unique: number; new_sessions: number; returning_sessions: number };
  signals: OverviewCount[];
  referrers: OverviewCount[];
  channels: OverviewCount[];
  campaigns: OverviewCount[];
  sources: OverviewCount[];
  browsers: OverviewCount[];
  devices: OverviewCount[];
  operating_systems: OverviewCount[];
  performance: {
    score: number | null; good: number; needs_improvement: number; poor: number; samples: number;
    lcp: OverviewVital; inp: OverviewVital; cls: OverviewVital;
  };
  top_pages: OverviewCount[];
  entry_pages: OverviewCount[];
  exit_pages: OverviewCount[];
  errors: { total: number; sessions: number; top: OverviewCount[] };
  /** Sessions by time on site: under 15 s, 15 s–2 min, 2 min or more. */
  engagement: { quick: number; engaged: number; deep: number };
  defined_events: { id: string; name: string; sessions: number }[];
  trend: { start: string; sessions: number; pages_per_session: number; scroll_depth: number; avg_duration: number }[];
  bucket: 'hour' | 'day';
}

/** The dashboard overview for a project over the last `days` days. */
/** Recent sessions that recorded no replay, and whether that is unusual. */
export interface ReplayCoverage {
  sessions: number;
  without_replay: number;
  share: number;
  baseline: number;
  baseline_known: boolean;
  spike: boolean;
  last_alerted_at: string | null;
}

export const replayHealthAPI = {
  get: async (projectId: string): Promise<ReplayCoverage> =>
    (await api.get('/replay-health', { params: { project_id: projectId } })).data,
};

export const overviewAPI = {
  get: async (projectId: string, days: number, filters?: Pick<SearchQuery, 'match' | 'conditions'>): Promise<Overview> =>
    (await api.post('/overview', { project_id: projectId, days, match: filters?.match, conditions: filters?.conditions ?? [] })).data,
};

export interface PlanInfo {
  id: 'free' | 'starter' | 'growth' | 'enterprise';
  name: string;
  monthly_price_usd: number;
  custom_price: boolean;
  sessions_per_month: number; // -1: unlimited
  projects: number;
  seats: number;
  max_retention_days: number;
  ai_insights: boolean;
  integrations: boolean;
  s3_export: boolean;
  sso: boolean;
  audit_log: boolean;
}

/** The organisation's plan and this month's usage against it. */
export interface AdminOrg {
  id: string;
  name: string;
  plan: PlanInfo['id'];
  created_at: string;
  members: number;
  projects: number;
  sessions_this_month: number;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  org_id?: string;
  org_name?: string;
  org_plan?: PlanInfo['id'];
  role?: string;
  created_at: string;
  last_sign_in?: string;
  disabled_at?: string;
  operator: boolean;
}

export interface AdminStats {
  organizations: number;
  users: number;
  disabled_users: number;
  pending_signups: number;
  signups_7d: number;
  by_plan: Record<string, number>;
}

/** Platform admin API: only operators named in PLATFORM_ADMINS get answers. */
export const adminAPI = {
  stats: async (): Promise<AdminStats> => (await api.get('/admin/stats')).data,
  organizations: async (q = ''): Promise<{ organizations: AdminOrg[]; plans: PlanInfo[] }> =>
    (await api.get('/admin/organizations', { params: { q } })).data,
  setPlan: async (orgId: string, plan: PlanInfo['id']): Promise<void> => {
    await api.patch(`/admin/organizations/${orgId}`, { plan });
  },
  users: async (q = ''): Promise<AdminUser[]> => (await api.get('/admin/users', { params: { q } })).data.users,
  setDisabled: async (userId: string, disabled: boolean): Promise<void> => {
    await api.post(`/admin/users/${userId}/${disabled ? 'disable' : 'enable'}`);
  },
  overview: async (days = 30): Promise<AdminOverview> => (await api.get('/admin/overview', { params: { days } })).data,
  organization: async (id: string): Promise<AdminOrgDetail> => (await api.get(`/admin/organizations/${id}`)).data,
  updateOrganization: async (
    id: string,
    fields: { name?: string; admin_note?: string; limit_overrides?: LimitOverrides },
  ): Promise<void> => {
    await api.patch(`/admin/organizations/${id}/settings`, fields);
  },
  setOrgProjectsPaused: async (id: string, paused: boolean): Promise<{ changed: number }> =>
    (await api.post(`/admin/organizations/${id}/${paused ? 'pause' : 'resume'}-projects`)).data,
  projects: async (q = ''): Promise<AdminProject[]> => (await api.get('/admin/projects', { params: { q } })).data.projects,
  setProjectPaused: async (id: string, paused: boolean): Promise<void> => {
    await api.post(`/admin/projects/${id}/${paused ? 'pause' : 'resume'}`);
  },
  signups: async (q = ''): Promise<AdminSignup[]> => (await api.get('/admin/signups', { params: { q } })).data.signups,
  resendSignup: async (email: string): Promise<void> => {
    await api.post('/admin/signups/resend', { email });
  },
  deleteSignup: async (email: string): Promise<void> => {
    await api.delete('/admin/signups', { params: { email } });
  },
  sendPasswordReset: async (userId: string): Promise<{ email: string }> =>
    (await api.post(`/admin/users/${userId}/reset-password`)).data,
  signOutUser: async (userId: string): Promise<void> => {
    await api.post(`/admin/users/${userId}/sign-out`);
  },
  audit: async (params: { q?: string; action?: string; org_id?: string; operator?: boolean; before?: string }): Promise<{
    entries: AdminAuditEntry[];
    next_before: string;
  }> =>
    (await api.get('/admin/audit', { params: { ...params, operator: params.operator ? '1' : undefined } })).data,
  system: async (): Promise<AdminSystem> => (await api.get('/admin/system')).data,
};

export interface LimitOverrides {
  sessions_per_month?: number;
  projects?: number;
  seats?: number;
  max_retention_days?: number;
}

export interface AdminLimitUse {
  org_id: string;
  org_name: string;
  plan: string;
  limit: 'sessions' | 'projects' | 'seats';
  used: number;
  allowed: number;
  ratio: number;
  override: boolean;
}

export interface AdminOverview {
  days: number;
  totals: Record<
    | 'organizations' | 'paid_organizations' | 'users' | 'disabled_users' | 'active_users_7d' | 'projects'
    | 'active_projects_7d' | 'paused_projects' | 'sessions_today' | 'sessions_7d' | 'sessions_30d'
    | 'billable_sessions_this_month' | 'signups_7d' | 'pending_signups' | 'wordpress_sites',
    number
  >;
  series: { day: string; signups: number; orgs: number; sessions: number }[];
  by_plan: Record<string, number>;
  mrr_usd: number;
  custom_price_orgs: number;
  near_limits: AdminLimitUse[];
  top_organizations: { id: string; name: string; plan: string; sessions_this_month: number }[];
}

export interface AdminProject {
  id: string;
  name: string;
  domain: string;
  org_id: string;
  org_name: string;
  org_plan: string;
  created_at: string;
  paused_at?: string;
  retention_days: number;
  sessions_30d: number;
  sessions_this_month: number;
  last_session?: string;
  site_connections: number;
}

export interface AdminAuditEntry {
  id: number;
  org_id: string;
  org_name: string;
  actor_email: string;
  action: string;
  target_type?: string;
  target_id?: string;
  details?: Record<string, unknown>;
  ip?: string;
  created_at: string;
}

export interface AdminOrgDetail {
  id: string;
  name: string;
  created_at: string;
  admin_note: string;
  plan: PlanInfo;
  effective_plan: PlanInfo;
  limit_overrides: LimitOverrides;
  plans: PlanInfo[];
  usage: { sessions_this_month: number; projects: number; seats: number };
  limits: AdminLimitUse[];
  members: AdminUser[];
  projects: AdminProject[];
  months: { month: string; sessions: number; billable: number }[];
  activity: AdminAuditEntry[];
}

export interface AdminSignup {
  email: string;
  name: string;
  organization: string;
  created_at: string;
  last_sent_at: string;
  sends: number;
  expires_at: string;
  expired: boolean;
}

export interface AdminSystem {
  version: string;
  started_at: string;
  uptime_seconds: number;
  goroutines: number;
  memory_mb: number;
  mail: boolean;
  operators: number;
  redis: string;
  database: { size_bytes: number };
  ingest: {
    last_session?: string;
    last_event?: string;
    sessions_last_hour: number;
    events_last_hour: number;
    errors_last_hour: number;
  };
  tables: { name: string; size_bytes: number; rows: number }[];
  recordings: { store: string; size_bytes: number; disk_total_bytes?: number; disk_free_bytes?: number };
}

export const planAPI = {
  get: async (): Promise<{ plan: PlanInfo; plans: PlanInfo[]; usage: { sessions_this_month: number; projects: number; seats: number }; enforced: boolean }> =>
    (await api.get('/plan')).data,
};

/** Personal API tokens, used by AI assistants over MCP. */
export const tokensAPI = {
  list: async (): Promise<APIToken[]> => (await api.get('/auth/tokens')).data.tokens,
  create: async (name: string): Promise<{ token: string; info: APIToken }> =>
    (await api.post('/auth/tokens', { name })).data,
  revoke: async (id: string) => { await api.delete(`/auth/tokens/${id}`); },
};

export const teamAPI = {
  list: async (): Promise<TeamMember[]> => {
    const { data } = await api.get('/team/members');
    return data;
  },
  /** Without a password the member chooses one from the invitation email. */
  add: async (member: { name: string; email: string; password?: string; role: TeamRole }): Promise<{ invite_sent: boolean; invite_error?: string }> => {
    const { data } = await api.post('/team/members', member);
    return data;
  },
  resendInvite: async (userId: string): Promise<void> => {
    await api.post(`/team/members/${userId}/invite`);
  },
};

// Sessions
export const sessionsAPI = {
  list: async (projectId: string, filters?: Record<string, any>): Promise<Session[]> => {
    const { data } = await api.get('/sessions', {
      params: { project_id: projectId, ...filters },
    });
    return data;
  },

  /** One recording chunk: rrweb events in time order (served gzipped). */
  getRecordingChunk: async (sessionId: string, chunkId: string): Promise<unknown[]> => {
    const { data } = await api.get(`/sessions/${sessionId}/recording/${chunkId}`);
    return Array.isArray(data) ? data : [];
  },

  getReplay: async (sessionId: string): Promise<SessionReplayData> => {
    const { data } = await api.get(`/sessions/${sessionId}/replay`);
    return data;
  },
};

// Cases
export const casesAPI = {
  list: async (projectId: string): Promise<Case[]> => {
    const { data } = await api.get('/cases', {
      params: { project_id: projectId },
    });
    return data;
  },

  get: async (caseId: string): Promise<Case> => {
    const { data } = await api.get(`/cases/${caseId}`);
    return data;
  },

  evidence: async (caseId: string): Promise<CaseEvidence> => {
    const { data } = await api.get(`/cases/${caseId}/evidence`);
    return data;
  },
  getComments: async (caseId: string): Promise<{ id: string; content: string; user_id: string; created_at: string }[]> => {
    const { data } = await api.get(`/cases/${caseId}/comments`);
    return data;
  },

  create: async (caseData: Partial<Case>): Promise<Case> => {
    const { data } = await api.post('/cases', caseData);
    return data;
  },

  /** Edits any of a case's fields; assigned_to '' unassigns. Returns the updated case. */
  update: async (
    caseId: string,
    fields: Partial<Pick<Case, 'title' | 'description' | 'severity' | 'priority' | 'category' | 'status' | 'tags'>> & {
      assigned_to?: string;
    },
  ): Promise<Case> => {
    const { data } = await api.patch(`/cases/${caseId}`, fields);
    return data;
  },
  updateStatus: async (caseId: string, status: string): Promise<void> => {
    await api.patch(`/cases/${caseId}/status`, { status });
  },

  assign: async (caseId: string, userId: string): Promise<void> => {
    await api.patch(`/cases/${caseId}/assign`, { user_id: userId });
  },

  addComment: async (caseId: string, content: string): Promise<void> => {
    await api.post(`/cases/${caseId}/comments`, { content });
  },

  getSuggestions: async (projectId: string): Promise<CaseSuggestion[]> => {
    const { data } = await api.get('/case-suggestions', {
      params: { project_id: projectId },
    });
    return data;
  },

  acceptSuggestion: async (suggestionId: string): Promise<Case> => {
    const { data } = await api.post(`/case-suggestions/${suggestionId}/accept`);
    return data;
  },

  dismissSuggestion: async (suggestionId: string): Promise<void> => {
    await api.post(`/case-suggestions/${suggestionId}/dismiss`);
  },
};

// Analytics
export const analyticsAPI = {
  createFunnel: async (funnel: any) => {
    const { data } = await api.post('/funnels', funnel);
    return data;
  },

  listFunnels: async (projectId: string): Promise<Funnel[]> =>
    (await api.get('/funnels', { params: { project_id: projectId } })).data,

  analyzeFunnel: async (
    funnelId: string,
    startDate?: string,
    endDate?: string
  ): Promise<FunnelAnalysis> => {
    const { data } = await api.get(`/funnels/${funnelId}/analysis`, {
      params: { start_date: startDate, end_date: endDate },
    });
    return data;
  },

  generateHeatmap: async (
    projectId: string,
    url: string,
    type: 'click' | 'scroll' | 'attention'
  ): Promise<Heatmap> => {
    const { data } = await api.post('/heatmaps', {
      project_id: projectId,
      url,
      type,
    });
    return data;
  },

  getUserJourneys: async (projectId: string) => {
    const { data } = await api.get('/journeys', {
      params: { project_id: projectId },
    });
    return data;
  },
  getRetention: async (projectId: string) => {
    const { data } = await api.get('/retention', { params: { project_id: projectId } });
    return data as { cohort_week: string; week_num: number; retained: number; cohort_size: number; rate: number }[];
  },
  getSignalsSummary: async (projectId: string) => {
    const { data } = await api.get('/signals/summary', { params: { project_id: projectId } });
    return data as { type: string; severity: string; url: string; count: number; affected_sessions: number }[];
  },

  /** rrweb meta + full snapshot events for the page, or [] if none was recorded. */
  getPagePreview: async (projectId: string, url: string): Promise<any[]> => {
    try {
      const { data } = await api.get('/page-preview', { params: { project_id: projectId, url } });
      return Array.isArray(data.events) ? data.events : [];
    } catch {
      return [];
    }
  },
};

// Frustration
export const frustrationAPI = {
  getSessionFrustration: async (sessionId: string): Promise<FrustrationSignal[]> => {
    const { data } = await api.get(`/frustration/session/${sessionId}`);
    return data;
  },
};

// Session search and segments (see backend/internal/search)
export type SearchCondition = {
  field: string;
  op?: string;
  value?: string;
  number?: number;
  key?: string;
  negate?: boolean;
};

export type SearchQuery = {
  match?: 'all' | 'any';
  conditions: SearchCondition[];
  start?: string;
  end?: string;
  sort?: 'recent' | 'frustration' | 'duration' | 'errors';
  /** List sessions without a replay or under 3 seconds, hidden by default. */
  include_unplayable?: boolean;
  limit?: number;
  offset?: number;
};

export type Segment = { id: string; project_id: string; name: string; filters: SearchQuery; created_at: string };

export const searchAPI = {
  search: async (projectId: string, query: SearchQuery): Promise<{ sessions: Session[]; has_more: boolean; hidden_unplayable?: number }> => {
    const { data } = await api.post('/sessions/search', { project_id: projectId, ...query });
    return data;
  },
  listSegments: async (projectId: string): Promise<Segment[]> => {
    const { data } = await api.get('/segments', { params: { project_id: projectId } });
    return data;
  },
  createSegment: async (projectId: string, name: string, filters: SearchQuery): Promise<Segment> => {
    const { data } = await api.post('/segments', { project_id: projectId, name, filters });
    return data;
  },
  updateSegment: async (id: string, name: string, filters: SearchQuery): Promise<Segment> => {
    const { data } = await api.put(`/segments/${id}`, { name, filters });
    return data;
  },
  deleteSegment: async (id: string): Promise<void> => {
    await api.delete(`/segments/${id}`);
  },
};

// Event definitions
export type EventDefinition = {
  id: string;
  project_id: string;
  name: string;
  event_type: string;
  selector_pattern: string;
  url_pattern: string;
  created_at: string;
};

export type EventDefinitionStats = {
  definition: EventDefinition;
  days: { day: string; count: number; sessions: number }[];
  total_count: number;
  total_sessions: number;
  session_share: number;
};

export const eventDefinitionsAPI = {
  list: async (projectId: string): Promise<EventDefinition[]> => {
    const { data } = await api.get('/event-definitions', { params: { project_id: projectId } });
    return data;
  },
  create: async (def: Omit<EventDefinition, 'id' | 'created_at'>): Promise<EventDefinition> => {
    const { data } = await api.post('/event-definitions', def);
    return data;
  },
  update: async (id: string, def: Partial<EventDefinition>): Promise<EventDefinition> => {
    const { data } = await api.put(`/event-definitions/${id}`, def);
    return data;
  },
  remove: async (id: string): Promise<void> => {
    await api.delete(`/event-definitions/${id}`);
  },
  stats: async (id: string, days = 30): Promise<EventDefinitionStats> => {
    const { data } = await api.get(`/event-definitions/${id}/stats`, { params: { days } });
    return data;
  },
};

// Integrations (admin) and issues
/** Trackers an issue can be filed in from a case or suggestion. */
export type IssueTracker = 'jira' | 'linear' | 'azure_devops';
export const TRACKER_LABELS: Record<IssueTracker, string> = { jira: 'Jira', linear: 'Linear', azure_devops: 'Azure DevOps' };
export const ISSUE_TRACKERS = Object.keys(TRACKER_LABELS) as IssueTracker[];

export type IntegrationKind = IssueTracker | 'slack' | 'webhook' | 's3_export';
export type Integration = {
  kind: IntegrationKind;
  config: Record<string, any>;
  secrets_set: string[];
  updated_at: string;
};
export type IssueLink = {
  id: string;
  case_id?: string;
  suggestion_id?: string;
  kind: IssueTracker;
  external_key: string;
  url: string;
  /** created; pending (in flight); unknown (an attempt failed without an answer — the issue may exist). */
  status: 'created' | 'pending' | 'unknown';
  created_at: string;
};

export type ExportRun = {
  day: string;
  status: 'running' | 'done' | 'failed';
  sessions: number;
  events: number;
  error?: string;
  started_at: string;
  finished_at?: string;
};

export type EndUserProfile = {
  user_id: string;
  traits: Record<string, string | number | boolean>;
  first_seen: string;
  last_seen: string;
  session_count: number;
};

export const integrationsAPI = {
  list: async (projectId: string): Promise<Integration[]> => {
    const { data } = await api.get(`/projects/${projectId}/integrations`);
    return data;
  },
  save: async (
    projectId: string,
    kind: IntegrationKind,
    config: Record<string, any>,
    secret: Record<string, string>
  ): Promise<void> => {
    await api.put(`/projects/${projectId}/integrations/${kind}`, { config, secret });
  },
  remove: async (projectId: string, kind: IntegrationKind): Promise<void> => {
    await api.delete(`/projects/${projectId}/integrations/${kind}`);
  },
  test: async (projectId: string, kind: IntegrationKind): Promise<void> => {
    await api.post(`/projects/${projectId}/integrations/${kind}/test`);
  },
  caseIssues: async (caseId: string): Promise<IssueLink[]> => {
    const { data } = await api.get(`/cases/${caseId}/issues`);
    return data;
  },
  createCaseIssue: async (caseId: string, kind: IssueTracker, force = false): Promise<IssueLink> => {
    const { data } = await api.post(`/cases/${caseId}/issues`, { kind, force });
    return data;
  },
  suggestionIssues: async (suggestionId: string): Promise<IssueLink[]> => {
    const { data } = await api.get(`/case-suggestions/${suggestionId}/issues`);
    return data;
  },
  createSuggestionIssue: async (suggestionId: string, kind: IssueTracker, force = false): Promise<IssueLink> => {
    const { data } = await api.post(`/case-suggestions/${suggestionId}/issues`, { kind, force });
    return data;
  },
  exportRuns: async (projectId: string): Promise<ExportRun[]> => {
    const { data } = await api.get(`/projects/${projectId}/exports`);
    return data;
  },
  backfillExport: async (projectId: string, from: string, to: string): Promise<void> => {
    await api.post(`/projects/${projectId}/exports`, { from, to });
  },
  endUser: async (projectId: string, userId: string): Promise<EndUserProfile> => {
    const { data } = await api.get(`/projects/${projectId}/end-users/${encodeURIComponent(userId)}`);
    return data;
  },
};

/** True when an issue request was refused because an earlier attempt may have created it. */
// AI insights
export interface InsightMetric { metric: string; value: string; trend: string; observation: string }
export interface InsightFinding { title: string; detail: string; evidence: string[]; pages: string[] }
export interface InsightProblem {
  title: string; severity: string; impact: string; likely_cause: string;
  evidence: string[]; session_ids: string[];
}
export interface InsightExpert { expert: string; focus: string; opinion: string; recommendations: string[] }
export interface InsightAction {
  priority: number; title: string; why: string; how: string; expected_impact: string;
  effort: string; owner: string; timeframe: string;
}
export interface InsightReport {
  headline: string;
  health: { score: number; verdict: string };
  overview: string;
  key_metrics: InsightMetric[];
  whats_happening: InsightFinding[];
  problems: InsightProblem[];
  expert_opinions: InsightExpert[];
  action_plan: InsightAction[];
  watch_next: string[];
  data_caveats: string[];
}
export interface Insight {
  id: string;
  status: 'running' | 'done' | 'failed';
  period_start: string;
  period_end: string;
  model: string;
  report?: InsightReport;
  error?: string;
  created_at: string;
  finished_at?: string;
}

// In-app surveys
export interface Survey {
  id: string;
  project_id: string;
  name: string;
  kind: 'nps' | 'question';
  question: string;
  follow_up: string;
  url_contains: string;
  delay_seconds: number;
  sample_percent: number;
  repeat_days: number;
  active: boolean;
  created_at: string;
  updated_at: string;
  responses: number;
  nps?: number | null;
}
export type SurveyInput = Pick<Survey, 'name' | 'kind' | 'question' | 'follow_up' | 'url_contains' |
  'delay_seconds' | 'sample_percent' | 'repeat_days' | 'active'>;
export interface SurveyResults {
  responses: number;
  promoters: number;
  passives: number;
  detractors: number;
  nps: number | null;
  distribution: number[];
  trend: { week: string; responses: number; nps: number | null }[];
}
export interface SurveyResponse {
  id: string;
  survey_id: string;
  session_id?: string;
  user_id?: string;
  anonymous_id?: string;
  score?: number | null;
  answer: string;
  url: string;
  created_at: string;
  has_replay: boolean;
}

export const surveysAPI = {
  list: async (projectId: string): Promise<Survey[]> => (await api.get(`/projects/${projectId}/surveys`)).data,
  create: async (projectId: string, input: SurveyInput): Promise<Survey> =>
    (await api.post(`/projects/${projectId}/surveys`, input)).data,
  update: async (id: string, input: SurveyInput): Promise<Survey> => (await api.put(`/surveys/${id}`, input)).data,
  remove: async (id: string): Promise<void> => { await api.delete(`/surveys/${id}`); },
  results: async (id: string, days: number): Promise<SurveyResults> =>
    (await api.get(`/surveys/${id}/results`, { params: { days } })).data,
  responses: async (id: string, days: number, group = ''): Promise<SurveyResponse[]> =>
    (await api.get(`/surveys/${id}/responses`, { params: { days, group, limit: 200 } })).data,
};

export const insightsAPI = {
  latest: async (projectId: string): Promise<{ enabled: boolean; insight: Insight | null }> => {
    const { data } = await api.get(`/projects/${projectId}/insights/latest`);
    return data;
  },
  get: async (projectId: string, id: string): Promise<Insight> => {
    const { data } = await api.get(`/projects/${projectId}/insights/${id}`);
    return data;
  },
  generate: async (projectId: string, days: number): Promise<Insight> => {
    const { data } = await api.post(`/projects/${projectId}/insights`, { days });
    return data;
  },
};

export function isUncertainIssue(err: unknown): boolean {
  return Boolean((err as any)?.response?.data?.uncertain);
}

/** The message from an API error response, or a fallback. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const anyErr = err as any;
  return anyErr?.response?.data?.error || fallback;
}

export default api;

export interface EvidenceCount { name: string; count: number }
export interface CaseEvidence {
  sessions_linked: number;
  sessions_analyzed: number;
  summary: {
    users: number; avg_frustration: number; avg_duration: number; page_views: number; events: number;
    errors: number; with_replay: number; first_seen: string | null; last_seen: string | null;
  };
  browsers: EvidenceCount[]; os: EvidenceCount[]; devices: EvidenceCount[]; screens: EvidenceCount[];
  locations: EvidenceCount[]; pages: EvidenceCount[]; entry_pages: EvidenceCount[]; exit_pages: EvidenceCount[];
  errors: {
    message: string; type: string; occurrences: number; sessions: number; occurrences_with_stack: number;
    stack?: string; source?: string; pages: string[]; last_seen: string; session_id: string;
  }[];
  failed_requests: EvidenceRequest[];
  slow_requests: EvidenceRequest[];
  frustration: {
    type: string; severity: string; selector?: string; page: string; context?: string;
    occurrences: number; sessions: number; session_id: string;
  }[];
  vitals: { metric: string; p75: number; good: number; needs_improvement: number; poor: number }[];
  sessions: {
    id: string; user: string; start_time: string; duration: number; page_views: number; events: number; errors: number;
    frustration_score: number; browser: string; os: string; device: string; screen: string; location: string;
    entry_page: string; exit_page: string; has_replay: boolean;
  }[];
}
export interface EvidenceRequest {
  method: string; url: string; status?: string; error?: string; occurrences: number; sessions: number;
  avg_ms?: number; max_ms?: number; session_id: string;
}
