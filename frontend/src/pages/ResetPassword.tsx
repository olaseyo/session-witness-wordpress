import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { authAPI } from '@/services/api';
import { AuthShell, Field, useSignIn } from './Login';
import './auth.css';

/** Asks for the email to send a password reset link to. */
export function ForgotPassword() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await authAPI.forgotPassword(email.trim());
      setSent(true);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not send the email. Try again in a minute.');
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell>
      {sent ? (
        <div>
          <h2 className="au-title">Check your email</h2>
          <p className="au-sub">
            If <strong>{email.trim()}</strong> has a Session Witness account, we've sent it a link to choose a new
            password. The link works for an hour.
          </p>
          <p className="au-note">Nothing arrived? Check spam, or wait a minute and ask again.</p>
          <p className="au-switch">
            <Link to="/login">Back to sign in</Link>
          </p>
        </div>
      ) : (
        <div>
          <h2 className="au-title">Reset your password</h2>
          <p className="au-sub">Enter the email you sign in with and we'll send you a link to choose a new password.</p>
          <form onSubmit={send} className="au-form">
            <Field id="email" label="Email">
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </Field>
            <button type="submit" disabled={sending} className="au-btn">
              {sending ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
          <p className="au-switch">
            Remembered it? <Link to="/login">Sign in</Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}

/** Opened from a password reset email: choose a new password and sign in. */
export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(token ? null : 'This link is incomplete. Open it straight from the email.');
  const navigate = useNavigate();
  const signIn = useSignIn();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      toast.error("The passwords don't match");
      return;
    }
    setSaving(true);
    try {
      const res = await authAPI.resetPassword(token, password);
      await signIn(res.user);
      toast.success('Password changed. You were signed out everywhere else.');
      navigate('/', { replace: true });
    } catch (err: any) {
      if (err.response?.data?.code === 'invalid_link') setError(err.response.data.error);
      else toast.error(err.response?.data?.error || 'Could not change the password');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      {error ? (
        <div>
          <h2 className="au-title">That link didn't work</h2>
          <p className="au-sub">{error}</p>
          <p className="au-note">Reset links work once and for an hour.</p>
          <p className="au-switch">
            <Link to="/forgot-password">Send a new link</Link>
          </p>
        </div>
      ) : (
        <div>
          <h2 className="au-title">Choose a new password</h2>
          <p className="au-sub">You'll be signed in, and signed out on every other device.</p>
          <form onSubmit={save} className="au-form">
            <Field id="password" label="New password" hint="at least 8 characters">
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Field id="confirm" label="Repeat the new password">
              <input
                id="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            <button type="submit" disabled={saving} className="au-btn">
              {saving ? 'Saving…' : 'Change password and sign in'}
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  );
}
