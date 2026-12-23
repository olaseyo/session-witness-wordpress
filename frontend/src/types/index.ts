export interface User {
  id: string;
  email: string;
  name: string;
  role: string; // organization role: admin | member | viewer
  organization_id?: string;
  organization_name?: string;
  created_at: string;
  updated_at: string;
  /** Session Witness platform operator: sees the admin screen. */
  is_operator?: boolean;
  /** IANA time zone: the morning summary arrives at 8:00 there. */
  timezone?: string;
  email_digest?: boolean;
  email_alerts?: boolean;
  email_reminders?: boolean;
}

export interface Session {
  id: string;
  project_id: string;
  user_id: string;
  anonymous_id: string;
  start_time: string;
  end_time?: string;
  duration: number;
  page_views: number;
  event_count: number;
  error_count: number;
  frustration_score: number;
  device: DeviceInfo;
  location: LocationInfo;
  performance: PerformanceInfo;
  /** Traits passed to identify() in the SDK (email, name, plan, …). */
  user_traits?: Record<string, string | number | boolean>;
  created_at: string;
  updated_at: string;
  /** Set in session lists: how the visit went. */
  journey?: { entry_url: string; exit_url: string; referrer: string; clicks: number; live: boolean };
  /** A recording with a full page snapshot exists, so the session can play. */
  has_replay?: boolean;
  /** playable; short (a bounce under 3 seconds); none (never recorded a page). */
  replay_status?: 'playable' | 'short' | 'none';
  /** Errors in a session that never drew a page or ended at once. */
  load_failure?: boolean;
}

export interface DeviceInfo {
  browser: string;
  browser_version: string;
  os: string;
  os_version: string;
  device_type: string;
  screen_width: number;
  screen_height: number;
  viewport_width: number;
  viewport_height: number;
}

export interface LocationInfo {
  country: string;
  region: string;
  city: string;
  timezone: string;
}

/** Session performance; a missing metric was not measured. */
export interface PerformanceInfo {
  lcp?: number;
  inp?: number;
  cls?: number;
  fcp?: number;
  ttfb?: number;
  fid?: number;
  dom_load?: number;
  window_load?: number;
}

export interface Event {
  id: string;
  session_id: string;
  project_id: string;
  type: string;
  timestamp: string;
  url: string;
  selector?: string;
  properties: Record<string, any>;
  snapshot?: any;
  created_at: string;
}

export interface ErrorEvent {
  id: string;
  session_id: string;
  project_id: string;
  type: string;
  message: string;
  stack: string;
  url: string;
  line: number;
  column: number;
  timestamp: string;
  metadata: Record<string, any>;
  created_at: string;
}

export interface FrustrationSignal {
  id: string;
  session_id: string;
  project_id: string;
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  url: string;
  selector?: string;
  count: number;
  timestamp: string;
  context: string;
  created_at: string;
}

export interface Case {
  id: string;
  project_id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'investigating' | 'in_progress' | 'blocked' | 'resolved' | 'ignored';
  category: 'error' | 'ux' | 'performance' | 'flow_confusion';
  assigned_to?: string;
  impacted_users: number;
  impacted_sessions: number;
  impacted_pages: string[];
  linked_sessions: string[];
  linked_errors: string[];
  tags: string[];
  auto_generated: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  resolved_at?: string;
}

export interface CaseSuggestion {
  id: string;
  project_id: string;
  title: string;
  description: string;
  severity: string;
  category: string;
  impacted_users: number;
  impacted_pages: string[];
  linked_sessions: string[];
  linked_errors: string[];
  confidence: number;
  status: 'pending' | 'accepted' | 'snoozed' | 'ignored';
  accepted_as_case_id?: string;
  created_at: string;
  updated_at: string;
}

export interface SessionReplayData {
  session: Session;
  events: Event[];
  errors: ErrorEvent[];
  frustration: FrustrationSignal[];
  /** rrweb recording chunks, fetched one by one while the replay plays. */
  recording?: { chunks: RecordingChunk[] };
}

export interface RecordingChunk {
  id: string;
  first_ts: string;
  last_ts: string;
  event_count: number;
  size_bytes: number;
}

export interface Funnel {
  id: string;
  project_id: string;
  name: string;
  steps: FunnelStep[];
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface FunnelStep {
  order: number;
  name: string;
  url_match: string;
  event_type?: string;
  /** A custom event name sent with trackEvent(), such as order_completed. */
  event_name?: string;
}

export interface FunnelAnalysis {
  funnel: Funnel;
  total_sessions: number;
  steps: FunnelStepData[];
}

export interface FunnelStepData {
  step: FunnelStep;
  sessions_entered: number;
  sessions_completed: number;
  dropoff_rate: number;
  avg_time_to_next: number;
}

export interface Heatmap {
  id: string;
  project_id: string;
  url: string;
  type: 'click' | 'scroll' | 'attention';
  data: HeatmapPoint[];
  /** Click heatmap by element: points are relative to the element's box. */
  elements?: HeatmapElement[];
  created_at: string;
  updated_at: string;
}

export interface HeatmapElement {
  /** CSS selector resolvable in the page snapshot. */
  path: string;
  count: number;
  points: HeatmapPoint[];
  /** Average click position as page fractions, for elements not in the snapshot. */
  page_position?: { x: number; y: number };
}

export interface HeatmapPoint {
  x: number;
  y: number;
  intensity: number;
  count: number;
}
