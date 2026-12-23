import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useEffect, useState } from 'react';
import { useStore } from './store';
import Layout from './components/Layout';
import Login from './pages/Login';
import Landing from './pages/Landing';
import VerifyEmail from './pages/VerifyEmail';
import AcceptInvite from './pages/AcceptInvite';
import ResetPassword, { ForgotPassword } from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Sessions from './pages/Sessions';
import SessionReplay from './pages/SessionReplay';
import Cases from './pages/Cases';
import CaseDetail from './pages/CaseDetail';
import Analytics from './pages/Analytics';
import Insights from './pages/Insights';
import Surveys from './pages/Surveys';
import Team from './pages/Team';
import Settings from './pages/Settings';
import Admin from './pages/Admin';
import { authAPI, projectsAPI } from './services/api';
import { inWordPress } from './utils/host';

function App() {
  const user = useStore((state) => state.user);
  const setUser = useStore((state) => state.setUser);
  const setCurrentProject = useStore((state) => state.setCurrentProject);
  const currentProject = useStore((state) => state.currentProject);
  const [initializing, setInitializing] = useState(true);
  const [hostError, setHostError] = useState('');
  const wordpress = inWordPress();

  // Restore session on hard refresh. Inside WordPress the plugin holds the
  // session, so there's no token here: just ask who is signed in.
  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    if (!wordpress && !token) { setInitializing(false); return; }
    authAPI.getCurrentUser()
      .then(async (u) => {
        setUser(u);
        const projects = await projectsAPI.list().catch(() => []);
        const wpProject = window.SessionWitnessWP?.projectId;
        if (wpProject && projects.some((p) => p.id === wpProject)) {
          setCurrentProject(wpProject);
        } else if (!currentProject || !projects.some((p) => p.id === currentProject)) {
          if (projects.length > 0) setCurrentProject(projects[0].id);
        }
      })
      .catch((err) => {
        if (wordpress) {
          setHostError(err?.response?.data?.error ?? 'WordPress couldn’t reach Session Witness. Reload the page in a minute.');
        } else {
          localStorage.removeItem('auth_token');
        }
      })
      .finally(() => setInitializing(false));
  }, []);

  if (hostError) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md text-center bg-white border border-slate-200 rounded-2xl p-8">
          <p className="text-lg font-semibold text-slate-800 mb-2">Session Witness couldn’t open</p>
          <p className="text-sm text-slate-600">{hostError}</p>
        </div>
      </div>
    );
  }

  if (initializing) {
    return (
      <div className={`${wordpress ? 'min-h-[60vh]' : 'min-h-screen bg-slate-50'} flex items-center justify-center`}>
        <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Inside WordPress the app lives on one admin page: addresses go after #.
  const Router = wordpress ? HashRouter : BrowserRouter;

  return (
    <Router>
      <Toaster position="top-right" containerStyle={wordpress ? { top: 48 } : undefined} />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/accept-invite" element={<AcceptInvite />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          path="/*"
          element={
            user ? (
              <Layout>
                <Routes>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/sessions" element={<Sessions />} />
                  <Route path="/sessions/:sessionId" element={<SessionReplay />} />
                  <Route path="/cases" element={<Cases />} />
                  <Route path="/cases/:caseId" element={<CaseDetail />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/insights" element={<Insights />} />
                  <Route path="/surveys" element={<Surveys />} />
                  <Route path="/surveys/:surveyId" element={<Surveys />} />
                  <Route path="/team" element={<Team />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/admin" element={<Admin />} />
                </Routes>
              </Layout>
            ) : (
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="*" element={<Navigate to="/login" replace />} />
              </Routes>
            )
          }
        />
      </Routes>
    </Router>
  );
}

export default App;
