import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { authAPI } from '@/services/api';
import { AuthShell, useSignIn } from './Login';
import './auth.css';

/** Opened from the confirmation email: creates the account and signs it in. */
export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const signIn = useSignIn();
  // A link works once; React's development double-run must not spend it twice.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setError('This link is incomplete. Open it straight from the email.');
      return;
    }
    authAPI
      .verifyEmail(token)
      .then(async (response) => {
        await signIn(response.user);
        toast.success('Email confirmed. Create a project in Settings to get your API key.');
        navigate('/', { replace: true });
      })
      .catch((e: any) => setError(e.response?.data?.error || 'Something went wrong. Try the link again.'));
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AuthShell>
      {error ? (
        <div>
          <h2 className="au-title">That link didn’t work</h2>
          <p className="au-sub">{error}</p>
          <p className="au-note">Links work once and for 24 hours. Sign up again to get a new one.</p>
          <Link to="/login?mode=signup" className="au-btn au-btn-link" style={{ marginTop: 24 }}>
            Sign up again
          </Link>
          <p className="au-switch">
            <Link to="/login">Sign in</Link>
          </p>
        </div>
      ) : (
        <div role="status">
          <div className="au-spinner" aria-hidden="true" />
          <h2 className="au-title">Confirming your email…</h2>
          <p className="au-sub">One moment while we set up your account.</p>
        </div>
      )}
    </AuthShell>
  );
}
