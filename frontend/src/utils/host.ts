// Where the dashboard runs: on Session Witness itself, or inside a
// website's admin (the WordPress plugin). In WordPress the plugin sets
// window.SessionWitnessWP, every API call goes through the plugin's REST endpoint, and
// the session can't manage tokens, the team or single sign-on: those stay on
// Session Witness itself.

declare global {
  interface Window {
    SessionWitnessWP?: {
      /** The plugin's REST endpoint that forwards to /api/v1. */
      apiBase: string;
      /** WordPress REST nonce, sent as X-WP-Nonce. */
      nonce: string;
      /** The Session Witness server, such as https://sessionwitness.xyz. */
      swUrl: string;
      /** The project this site records into. */
      projectId?: string;
    };
  }
}

export const inWordPress = (): boolean => typeof window !== 'undefined' && !!window.SessionWitnessWP;

/** The Session Witness server's address (this page's, outside WordPress). */
export const swOrigin = (): string => (window.SessionWitnessWP?.swUrl ?? window.location.origin).replace(/\/+$/, '');

/** A page on Session Witness itself, for "open in a new tab". */
export const standaloneURL = (path?: string): string => {
  if (path) return swOrigin() + path;
  if (inWordPress()) {
    const p = window.location.hash.replace(/^#/, '') || '/';
    return swOrigin() + p;
  }
  return window.location.origin + window.location.pathname + window.location.search;
};
