import { useEffect, useState, FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { authAPI, projectsAPI } from '@/services/api';
import { useStore } from '@/store';
import type { User } from '@/types';
import './auth.css';

export default function Login() {
  const [searchParams, setSearchParams] = useSearchParams();
  const signup = searchParams.get('mode') === 'signup';
  const ssoMode = searchParams.get('mode') === 'sso';
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  // Set when a confirmation email is waiting in this address's inbox.
  const [checkEmail, setCheckEmail] = useState<string | null>(null);
  const navigate = useNavigate();
  const signIn = useSignIn();
  const [finishingSSO, setFinishingSSO] = useState(() => window.location.hash.startsWith('#sso_token='));

  // Coming back from the identity provider: the token is in the fragment, so
  // it never reached a server log. Store it, clear it from the address bar.
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#sso_token=')) return;
    const token = decodeURIComponent(hash.slice('#sso_token='.length));
    window.history.replaceState(null, '', window.location.pathname);
    localStorage.setItem('auth_token', token);
    authAPI.getCurrentUser()
      .then(async (user) => { await signIn(user); navigate('/'); })
      .catch(() => {
        localStorage.removeItem('auth_token');
        setFinishingSSO(false);
        toast.error('Single sign-on failed. Try again.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const code = searchParams.get('sso_error');
    if (!code) return;
    const messages: Record<string, string> = {
      not_configured: 'Single sign-on isn’t set up for that email domain. Sign in with your password, or ask your admin.',
      expired: 'That sign-in took too long or was already used. Try again.',
      email: 'Your identity provider didn’t confirm an email address on your organisation’s domain.',
      other_org: 'That email address belongs to a different organisation.',
      denied: 'Sign-in was cancelled at your identity provider.',
      provider: 'Your identity provider couldn’t be reached or refused the sign-in. Try again, or ask your admin.',
    };
    toast.error(messages[code] ?? 'Single sign-on failed.');
    setSearchParams({ mode: 'sso' }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startSSO = (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    window.location.href = `/api/v1/auth/sso/start?email=${encodeURIComponent(email.trim())}`;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (signup) {
        const response = await authAPI.register(email, password, name, organization);
        if ('verification_required' in response) {
          setCheckEmail(email.trim());
          return;
        }
        await signIn(response.user);
        toast.success('Account created. Create a project in Settings to get your API key.');
      } else {
        const response = await authAPI.login(email, password);
        await signIn(response.user);
      }
      navigate('/');
    } catch (error: any) {
      if (error.response?.data?.code === 'email_not_verified') {
        setCheckEmail(email.trim());
        return;
      }
      if (error.response?.data?.code === 'sso_required') {
        toast.error('Your organisation requires single sign-on.');
        setSearchParams({ mode: 'sso' });
        return;
      }
      toast.error(error.response?.data?.error || (signup ? 'Could not create the account' : 'Sign-in failed'));
    } finally {
      setLoading(false);
    }
  };

  if (finishingSSO) {
    return (
      <AuthShell>
        <h2 className="au-title">Signing you in…</h2>
        <p className="au-sub">Finishing single sign-on.</p>
      </AuthShell>
    );
  }

  if (ssoMode) {
    return (
      <AuthShell>
        <h2 className="au-title">Sign in with SSO</h2>
        <p className="au-sub">Enter your work email. We’ll send you to your organisation’s sign-in page.</p>
        <form onSubmit={startSSO} className="au-form">
          <Field id="sso-email" label="Work email">
            <input id="sso-email" type="email" required autoComplete="email"
              value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          </Field>
          <button type="submit" disabled={loading} className="au-btn">{loading ? 'Redirecting…' : 'Continue'}</button>
        </form>
        <p className="au-switch">
          <button type="button" onClick={() => setSearchParams({})}>Sign in with a password instead</button>
        </p>
      </AuthShell>
    );
  }

  if (checkEmail) {
    return (
      <AuthShell>
        <CheckInbox email={checkEmail} onBack={() => setCheckEmail(null)} />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h2 className="au-title">{signup ? 'Create your account' : 'Sign in'}</h2>
      <p className="au-sub">{signup ? 'We’ll email you a link to confirm your address.' : 'Welcome back.'}</p>

      <form onSubmit={handleSubmit} className="au-form">
        {signup && (
          <>
            <Field id="name" label="Name">
              <input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field id="organization" label="Organisation" hint="optional">
              <input
                id="organization"
                autoComplete="organization"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
              />
            </Field>
          </>
        )}
        <Field id="email" label="Email">
          <input
            type="email"
            id="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
        </Field>
        <Field id="password" label="Password" hint={signup ? 'at least 8 characters' : undefined}>
          {!signup && (
            <Link to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="au-forgot">
              Forgot password?
            </Link>
          )}
          <input
            type="password"
            id="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            required
            minLength={signup ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>

        <button type="submit" disabled={loading} className="au-btn">
          {loading ? (signup ? 'Creating account…' : 'Signing in…') : signup ? 'Create account' : 'Sign in'}
        </button>
        {signup && (
          <p className="au-legal">
            By creating an account you agree to the <a href="/terms/" target="_blank" rel="noopener">Terms of Service</a> and{' '}
            <a href="/privacy/" target="_blank" rel="noopener">Privacy Policy</a>.
          </p>
        )}
      </form>

      <p className="au-switch">
        {signup ? 'Already have an account?' : 'New to Session Witness?'}{' '}
        <button type="button" onClick={() => setSearchParams(signup ? {} : { mode: 'signup' })}>
          {signup ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </AuthShell>
  );
}

/** Stores the signed-in user and picks their first project. */
export function useSignIn() {
  const setUser = useStore((state) => state.setUser);
  const setCurrentProject = useStore((state) => state.setCurrentProject);
  return async (user: User) => {
    setUser(user);
    // The sign-in reply doesn't say whether this is a platform operator.
    authAPI.getCurrentUser().then(setUser).catch(() => {});
    try {
      const projects = await projectsAPI.list();
      if (projects.length > 0) setCurrentProject(projects[0].id);
    } catch {
      // The dashboard asks for a project when there is none.
    }
  };
}

const RESEND_WAIT = 60;

function CheckInbox({ email, onBack }: { email: string; onBack: () => void }) {
  const [wait, setWait] = useState(RESEND_WAIT);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    setSending(true);
    try {
      await authAPI.resendVerification(email);
      toast.success('If a sign-up is waiting for this address, a new link is on its way.');
      setWait(RESEND_WAIT);
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Could not send the email');
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <div className="au-envelope" aria-hidden="true">
        <span />
      </div>
      <h2 className="au-title">Check your inbox</h2>
      <p className="au-sub">
        We sent a link to <strong>{email}</strong>. Open it to finish creating your account. It works for 24 hours.
      </p>
      <p className="au-note">Nothing there? Look in spam, or send a new link.</p>
      <button type="button" className="au-btn au-btn-line" onClick={resend} disabled={wait > 0 || sending}>
        {sending ? 'Sending…' : wait > 0 ? `Send a new link in ${wait}s` : 'Send a new link'}
      </button>
      <p className="au-switch">
        <button type="button" onClick={onBack}>
          Use a different email
        </button>
      </p>
    </div>
  );
}

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="au-field">
      <label htmlFor={id}>
        {label}
        {hint && <span> ({hint})</span>}
      </label>
      {children}
    </div>
  );
}

/** Two-panel layout shared by sign-in, sign-up and email verification. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="au">
      <aside className="au-side">
        <Mark />
        <div>
          <p className="au-quote">See the moment a visitor gives up.</p>
          <div className="au-band" aria-hidden="true">
            <i style={{ background: '#ff8fa3' }} />
            <i style={{ background: '#ffb38a' }} />
            <i style={{ background: '#ffd36e' }} />
            <i style={{ background: '#7fd8be' }} />
            <i style={{ background: '#b9a3e3' }} />
          </div>
        </div>
        <p className="au-foot">Beta</p>
      </aside>
      <main className="au-main">
        <div className="au-card">
          <div className="au-mobile-mark">
            <Mark />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

function Mark() {
  return (
    <Link to="/" className="au-mark">
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <path d="M2 14c3.2-5.6 7.2-8.4 12-8.4s8.8 2.8 12 8.4c-3.2 5.6-7.2 8.4-12 8.4S5.2 19.6 2 14z" fill="#8f7aa8" />
        <circle cx="14" cy="14" r="5" fill="#ff8fa3" />
        <circle cx="12.3" cy="12.3" r="1.5" fill="#fff" />
      </svg>
      Session Witness
    </Link>
  );
}
