import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import './landing.css';

// Session Witness records its own landing page. The project key is set at
// build time (VITE_SW_LANDING_KEY); without one nothing is loaded.
const SDK_ORIGIN = 'https://sessionwitness.xyz';
const LANDING_KEY = import.meta.env.VITE_SW_LANDING_KEY;

interface SessionWitnessInstance {
  init(): void;
  shutdown(): void;
}
type SessionWitnessCtor = new (config: { apiKey: string; apiEndpoint: string }) => SessionWitnessInstance;

/** Loads the SDK while the landing page is shown, and stops it when the visitor moves on (into the app). */
function useRecordLanding() {
  useEffect(() => {
    if (!LANDING_KEY) return;
    let sw: SessionWitnessInstance | undefined;
    let cancelled = false;
    const start = () => {
      const Ctor = (window as unknown as { SessionWitness?: SessionWitnessCtor }).SessionWitness;
      if (cancelled || !Ctor) return;
      sw = new Ctor({ apiKey: LANDING_KEY, apiEndpoint: SDK_ORIGIN });
      sw.init();
    };
    let script = document.querySelector<HTMLScriptElement>('script[data-sw-sdk]');
    if (script?.dataset.loaded) {
      start();
    } else {
      if (!script) {
        script = document.createElement('script');
        script.src = `${SDK_ORIGIN}/sdk.js`;
        script.async = true;
        script.dataset.swSdk = '';
        script.addEventListener('load', () => {
          script!.dataset.loaded = '1';
        });
        document.head.appendChild(script);
      }
      script.addEventListener('load', start, { once: true });
    }
    return () => {
      cancelled = true;
      sw?.shutdown();
    };
  }, []);
}

/** Public landing page, shown at / to visitors who aren't signed in. */
export default function Landing() {
  useRecordLanding();
  return (
    <div className="lp">
      <div className="lp-wrap">
        <Nav />
        <Hero />
      </div>
      <Signals />
      <Workflow />
      <Install />
      <Privacy />
      <Plans />
      <Closing />
    </div>
  );
}

// ── Pieces ─────────────────────────────────────────────────────────────────

function Mark() {
  // A witness's eye: a dusk lens with a rose pupil.
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path d="M2 14c3.2-5.6 7.2-8.4 12-8.4s8.8 2.8 12 8.4c-3.2 5.6-7.2 8.4-12 8.4S5.2 19.6 2 14z" fill="#8f7aa8" />
      <circle cx="14" cy="14" r="5" fill="#ff8fa3" />
      <circle cx="12.3" cy="12.3" r="1.5" fill="#fff" />
    </svg>
  );
}

function Nav() {
  return (
    <nav className="lp-nav" aria-label="Main">
      <a href="#top" className="lp-mark">
        <Mark />
        Session Witness
      </a>
      <div className="lp-links">
        <a href="#signals" className="lp-hide-sm">Signals</a>
        <a href="#privacy" className="lp-hide-sm">Privacy</a>
        <a href="#plans" className="lp-hide-sm">Plans</a>
        <Link to="/login">Sign in</Link>
      </div>
    </nav>
  );
}

function Hero() {
  return (
    <section id="top" className="lp-hero">
      <div>
        <h1>See the moment a visitor gives up.</h1>
        <p className="lp-lede">
          Session Witness records real visits and replays them with the console and network beside the player. It
          scores every session for frustration, so the problems worth fixing reach you as cases, with the evidence
          attached.
        </p>
        <div className="lp-ctas">
          <Link to="/login?mode=signup" className="lp-btn lp-btn-main">
            Create an account
          </Link>
          <a href="#how" className="lp-btn lp-btn-line">
            How it works
          </a>
        </div>
        <p className="lp-facts">Free plan, no card needed · Passwords and payment details masked in the browser</p>
      </div>
      <Replay />
    </section>
  );
}

/** A drawn replay: the cursor's path across a checkout page, ending in a rage click on Pay. */
function Replay() {
  return (
    <figure
      className="lp-replay"
      style={{ margin: 0 }}
      aria-label="A session replay: the cursor wanders across a checkout form and ends in a rage click on the Pay button, scored 72 out of 100."
    >
      <svg viewBox="0 0 720 440" aria-hidden="true">
        {/* Window, with a flat shadow below it */}
        <rect x="18" y="30" width="690" height="404" rx="22" fill="#0f0812" />
        <rect x="8" y="14" width="690" height="404" rx="22" fill="#24152a" />
        <circle cx="38" cy="40" r="6" fill="#3a2742" />
        <circle cx="58" cy="40" r="6" fill="#3a2742" />
        <circle cx="78" cy="40" r="6" fill="#3a2742" />
        <rect x="104" y="30" width="430" height="20" rx="10" fill="#2f1f37" />

        {/* The recorded page: light, with its own shadow plane */}
        <rect x="34" y="72" width="638" height="324" rx="12" fill="#d9cfe0" />
        <rect x="30" y="66" width="638" height="324" rx="12" fill="#ffffff" />
        <rect x="30" y="66" width="638" height="44" rx="12" fill="#f4eff7" />
        <rect x="30" y="98" width="638" height="12" fill="#f4eff7" />
        <rect x="54" y="82" width="90" height="12" rx="6" fill="#d8cde0" />
        <rect x="560" y="82" width="40" height="12" rx="6" fill="#e6def0" />
        <rect x="612" y="82" width="36" height="12" rx="6" fill="#e6def0" />

        {/* Form: masked text shows as bars */}
        <rect x="54" y="132" width="120" height="12" rx="6" fill="#cdbfd8" />
        {[160, 214, 268].map((y) => (
          <g key={y}>
            <rect x="54" y={y} width="330" height="40" rx="8" fill="#faf7fc" stroke="#e3d9ea" />
            <rect x="70" y={y + 15} width={y === 214 ? 170 : 130} height="10" rx="5" fill="#ddd2e6" />
          </g>
        ))}
        <rect x="54" y="322" width="158" height="40" rx="8" fill="#faf7fc" stroke="#e3d9ea" />
        <rect x="226" y="322" width="158" height="40" rx="8" fill="#faf7fc" stroke="#e3d9ea" />

        {/* Order summary and the Pay button */}
        <rect x="416" y="132" width="228" height="230" rx="12" fill="#f4eff7" />
        <rect x="436" y="152" width="90" height="12" rx="6" fill="#cdbfd8" />
        {[184, 208, 232].map((y) => (
          <g key={y}>
            <rect x="436" y={y} width="96" height="9" rx="4.5" fill="#ddd2e6" />
            <rect x="584" y={y} width="40" height="9" rx="4.5" fill="#ddd2e6" />
          </g>
        ))}
        <rect x="436" y="258" width="188" height="1.5" fill="#e3d9ea" />
        <rect x="436" y="300" width="188" height="44" rx="10" fill="#1a0f1f" />
        <text x="496" y="328" textAnchor="middle" fill="#ffffff" fontFamily="Inter, sans-serif" fontSize="15" fontWeight="600">
          Pay now
        </text>

        {/* The cursor's path, with the moments it paused */}
        <path
          className="lp-trail"
          d="M120 120 C 160 150, 300 150, 300 180 S 180 236, 230 236 S 380 250, 360 290 S 300 330, 410 318 S 540 318, 588 322"
          fill="none"
          stroke="#ff8fa3"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="8 8"
        />
        {[
          [300, 180],
          [230, 236],
          [360, 290],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="6" fill="#ffffff" stroke="#ff8fa3" strokeWidth="3" />
        ))}

        {/* Rage click: six clicks in a tight cluster */}
        <circle className="lp-ring" cx="588" cy="322" r="22" fill="none" stroke="#ff8fa3" strokeWidth="3" />
        <circle className="lp-ring r2" cx="588" cy="322" r="22" fill="none" stroke="#ff8fa3" strokeWidth="3" />
        <circle className="lp-ring r3" cx="588" cy="322" r="22" fill="none" stroke="#ff8fa3" strokeWidth="3" />
        {[
          [580, 316],
          [593, 314],
          [598, 326],
          [584, 330],
          [575, 324],
          [590, 322],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3.5" fill="#ff8fa3" />
        ))}

        {/* Cursor */}
        <path
          d="M588 322 l0 26 l7 -7 l5 11 l5 -2 l-5 -11 l10 0 z"
          fill="#1a0f1f"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>

      <p className="lp-callout">
        Rage click on Pay now
        <span>6 clicks in 1.2 s, then a TypeError</span>
      </p>

      <figcaption className="lp-track">
        <div>
          <div className="lp-bar">
            <i style={{ left: '8%', background: '#8f7aa8' }} />
            <i style={{ left: '61%', background: '#ff8fa3' }} />
            <i style={{ left: '64%', background: '#ffffff' }} />
            <i style={{ left: '86%', background: '#8f7aa8' }} />
          </div>
          <div className="lp-keys">
            <span><b style={{ background: '#8f7aa8' }} />Page view</span>
            <span><b style={{ background: '#ff8fa3' }} />Rage click</span>
            <span><b style={{ background: '#ffffff' }} />Error</span>
            <span><b style={{ background: '#8f7aa8' }} />Quick back</span>
          </div>
        </div>
        <p className="lp-score">
          <strong>72</strong>
          <span>frustration, out of 100</span>
        </p>
      </figcaption>
    </figure>
  );
}

const SIGNALS: [string, string, string][] = [
  ['Rage clicks', 'Repeated clicks on the same spot.', 'browser'],
  ['Dead clicks', 'Clicks that change nothing on the page.', 'browser'],
  ['Error clicks', 'A click followed by an error.', 'browser'],
  ['Thrashed cursor', 'Erratic movement, searching for something.', 'browser'],
  ['Repeated errors', 'The same error, again and again.', 'server'],
  ['Quick back', 'Leaving a page within seconds of arriving.', 'server'],
  ['Slow requests', 'Requests that keep people waiting.', 'server'],
  ['Failed requests', 'Your own API answering with errors.', 'server'],
];

function Signals() {
  return (
    <section id="signals" className="lp-band lp-rule">
      <div className="lp-wrap lp-split">
        <div>
          <h2>It notices what people never report.</h2>
          <p className="lp-lede">
            Eight signals feed one score from 0 to 100. Signals fade with time and are weighed against the length of
            the visit, so a long, calm session doesn't outrank a short, painful one. You can tune the weights per
            project.
          </p>
          <div className="lp-meter" aria-hidden="true">
            <div className="lp-scale">
              <i />
            </div>
            <div className="lp-ends">
              <span>Calm</span>
              <span>Gave up</span>
            </div>
          </div>
        </div>
        <ul className="lp-list">
          {SIGNALS.map(([name, desc, where]) => (
            <li key={name}>
              <span className="lp-where">{where === 'browser' ? 'In the browser' : 'On the server'}</span>
              <h3>{name}</h3>
              <p>{desc}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Workflow() {
  const steps = [
    ['Replay', 'Console and network panels follow the playhead. Click a row to jump to that moment.'],
    ['Signals', 'Every session is scored, and the signals are marked on its timeline.'],
    ['Suggested case', 'The same signals or errors on the same page become a case to accept, assign and discuss.'],
    ['Your tracker', 'File it in Jira, Linear or Azure DevOps with replay links, signal counts and the top errors.'],
  ];
  const more = [
    ['Search and segments', 'Filter by pages, clicks, events, traits, signals, errors, device and country.'],
    ['Heatmaps that line up', "Clicks are placed on the page's own elements, so the map fits any screen width."],
    ['Events defined after the fact', 'Name a click or page view today. It applies to everything already recorded.'],
    ['Funnels, journeys, retention', 'Where people drop out, the paths they take, and who comes back.'],
    ['Alerts', 'Slack and signed webhooks fire once when a case becomes critical.'],
    ['Nightly export', 'Sessions and events as Parquet, in your own S3 bucket.'],
  ];
  return (
    <section id="how" className="lp-band lp-rule">
      <div className="lp-wrap">
        <h2 style={{ maxWidth: '14em' }}>From a bad session to a filed issue.</h2>
        <ol className="lp-steps">
          {steps.map(([title, body]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ol>
        <ul className="lp-list" style={{ marginTop: 56 }}>
          {more.map(([title, body]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Install() {
  return (
    <section className="lp-band lp-rule">
      <div className="lp-wrap lp-split">
        <div>
          <h2>Two script tags.</h2>
          <p className="lp-lede">
            Paste them into your site. The project key can only send data, and only from your project's own domain.
          </p>
        </div>
        <div className="lp-code">
          <header>index.html</header>
          <pre>
            <code>
              <span className="t">{'<script src='}</span>
              <span className="s">"https://sessionwitness.xyz/sdk.js"</span>
              <span className="t">{'></script>'}</span>
              {'\n'}
              <span className="t">{'<script>'}</span>
              {'\n  SessionWitness.init({\n    apiKey: '}
              <span className="s">'PROJECT_API_KEY'</span>
              {',\n    apiEndpoint: '}
              <span className="s">'https://sessionwitness.xyz'</span>
              {',\n  });\n'}
              <span className="t">{'</script>'}</span>
            </code>
          </pre>
        </div>
      </div>
    </section>
  );
}

function Privacy() {
  const points = [
    ['Masked in the browser', 'Passwords, PINs, card and bank details, keys and tokens are masked before anything leaves the page.'],
    ['Redacted again on the server', 'URLs, errors and console output pass a second redaction step.'],
    ['No bodies, no headers', 'Network requests keep method, URL, status and timing. Never the payload.'],
    ['Retention you set', 'Old sessions are deleted on schedule, and one person’s data can be erased on request.'],
    ['Credentials sealed', 'Integration secrets are encrypted with AES-256-GCM and never returned by the API.'],
    ['Pause any time', 'Stop recording a site from Settings without touching its code. What you have is kept.'],
  ];
  return (
    <section id="privacy" className="lp-band lp-light">
      <div className="lp-wrap lp-split">
        <div>
          <h2>You see what people see, not their passwords.</h2>
        </div>
        <ul className="lp-list">
          {points.map(([title, body]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const PLANS = [
  {
    name: 'Free', price: '$0', per: 'forever', blurb: 'Try it on a side project.',
    items: ['100 sessions a month', '1 project', '1 team member', '7 days of history', 'Replays, signals and cases'],
  },
  {
    name: 'Starter', price: '$19', per: 'a month', blurb: 'For a live site with real visitors.',
    items: ['5,000 sessions a month', '2 projects', '3 team members', '30 days of history', 'Jira, Linear, Azure DevOps and Slack'],
  },
  {
    name: 'Growth', price: '$49', per: 'a month', blurb: 'For teams that fix things every week.', featured: true,
    items: ['50,000 sessions a month', '5 projects', '15 team members', '90 days of history', 'AI insights and expert opinions', 'Everything in Starter'],
  },
  {
    name: 'Enterprise', price: 'Custom', per: '', blurb: 'For scale, security reviews and compliance.',
    items: ['Unlimited sessions, projects and seats', 'Up to 3 years of history', 'Single sign-on', 'Audit log', 'S3 export', 'Everything in Growth'],
  },
];

function Plans() {
  return (
    <section id="plans" className="lp-band lp-rule">
      <div className="lp-wrap">
        <h2>Plans</h2>
        <p className="lp-lede" style={{ marginTop: 20 }}>
          Every plan records full replays with the console and network, scores frustration and turns repeated problems into cases.
        </p>
        <div className="lp-plans">
          {PLANS.map((p) => (
            <article key={p.name} className={`lp-plan${p.featured ? ' lp-plan-hot' : ''}`}>
              {p.featured && <span className="lp-plan-tag">Most teams</span>}
              <h3>{p.name}</h3>
              <p className="lp-plan-blurb">{p.blurb}</p>
              <p className="lp-plan-price">
                <strong>{p.price}</strong>
                {p.per && <span> {p.per}</span>}
              </p>
              <ul>
                {p.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
              <Link to="/login?mode=signup" className={`lp-btn ${p.featured ? 'lp-btn-main' : 'lp-btn-line'}`}>
                {p.name === 'Free' ? 'Start free' : 'Create an account'}
              </Link>
            </article>
          ))}
        </div>
        <p className="lp-small" style={{ marginTop: 24 }}>Prices in US dollars. Every account starts on Free and can move up at any time.</p>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <>
      <section className="lp-band lp-rule lp-end">
        <div className="lp-wrap">
          <h2>Watch your first session today.</h2>
          <p className="lp-lede" style={{ margin: '20px auto 0' }}>
            Create an account, add the snippet, and see what your visitors see.
          </p>
          <div className="lp-ctas">
            <Link to="/login?mode=signup" className="lp-btn lp-btn-main">
              Create an account
            </Link>
            <Link to="/login" className="lp-btn lp-btn-line">
              Sign in
            </Link>
          </div>
        </div>
      </section>
      <footer className="lp-rule">
        <div className="lp-wrap lp-foot">
          <span className="lp-mark">
            <Mark />
            Session Witness
          </span>
          <span className="lp-foot-links">
            <a href="/terms/">Terms</a>
            <a href="/privacy/">Privacy</a>
            <a href="mailto:hello@sessionwitness.xyz">Contact</a>
          </span>
        </div>
      </footer>
    </>
  );
}
