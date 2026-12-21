import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { authAPI } from '@/services/api';
import { AuthShell, Field, useSignIn } from './Login';
import './auth.css';

type Invite = { email: string; name: string; organization: string; has_password: boolean };

/** Opened from a team invitation email: choose a password and sign in. */
export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const signIn = useSignIn();

  useEffect(() => {
    if (!token) {
      setError('This link is incomplete. Open it straight from the email.');
      return;
    }
    authAPI
      .lookupInvite(token)
      .then(setInvite)
      .catch((e: any) => setError(e.response?.data?.error || 'Something went wrong. Try the link again.'));
  }, [token]);

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authAPI.acceptInvite(token, password);
      await signIn(res.user);
      toast.success(`Welcome to ${invite?.organization ?? 'Session Witness'}`);
      navigate('/', { replace: true });
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not accept the invitation');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      {error ? (
        <div>
          <h2 className="au-title">That invitation didn’t work</h2>
          <p className="au-sub">{error}</p>
          <p className="au-note">Invitations work once and for 7 days. Ask an admin of your team to send a new one.</p>
          <p className="au-switch">
            <Link to="/login">Sign in</Link>
          </p>
        </div>
      ) : !invite ? (
        <div role="status">
          <div className="au-spinner" aria-hidden="true" />
          <h2 className="au-title">Opening your invitation…</h2>
        </div>
      ) : (
        <div>
          <h2 className="au-title">Join {invite.organization}</h2>
          <p className="au-sub">
            {invite.has_password
              ? 'Choose your own password, or keep the one you were given.'
              : 'Choose a password to finish setting up your account.'}
          </p>
          <form onSubmit={accept} className="au-form">
            <Field id="email" label="Email">
              <input id="email" type="email" value={invite.email} readOnly autoComplete="username" />
            </Field>
            <Field id="password" label={invite.has_password ? 'New password' : 'Password'} hint={invite.has_password ? 'optional, at least 8 characters' : 'at least 8 characters'}>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required={!invite.has_password}
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <button type="submit" disabled={saving} className="au-btn">
              {saving ? 'Joining…' : 'Accept invitation'}
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  );
}
