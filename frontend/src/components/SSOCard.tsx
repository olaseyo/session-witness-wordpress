import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { ssoAPI, type SSOConfig } from '@/services/api';

const errMsg = (e: any, fallback: string) => e?.response?.data?.error ?? fallback;

function Copyable({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-2 max-w-full">
      <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs break-all">{text}</code>
      <button type="button" className="text-xs text-sky-700 hover:underline flex-shrink-0"
        onClick={() => { navigator.clipboard.writeText(text); toast.success('Copied'); }}>Copy</button>
    </span>
  );
}

/** OpenID Connect single sign-on for the organisation (admins only). */
export default function SSOCard() {
  const [cfg, setCfg] = useState<SSOConfig | null>(null);
  const [form, setForm] = useState({ issuer: '', client_id: '', client_secret: '', default_role: 'member', require_sso: false });
  const [saving, setSaving] = useState(false);
  const [domain, setDomain] = useState('');
  const [busyDomain, setBusyDomain] = useState<string | null>(null);

  const load = () => ssoAPI.get().then((c) => {
    setCfg(c);
    setForm({ issuer: c.issuer, client_id: c.client_id, client_secret: '', default_role: c.default_role, require_sso: c.require_sso });
  }).catch(() => toast.error('Could not load single sign-on settings'));
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const c = await ssoAPI.save({ ...form, client_secret: form.client_secret || undefined });
      setCfg(c);
      setForm((f) => ({ ...f, client_secret: '' }));
      toast.success('Single sign-on saved');
    } catch (err) {
      toast.error(errMsg(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const turnOff = async () => {
    if (!confirm('Turn off single sign-on? People will need a password to sign in.')) return;
    await ssoAPI.remove().then(load).catch((err) => toast.error(errMsg(err, 'Could not turn it off')));
  };

  const addDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await ssoAPI.addDomain(domain);
      setDomain('');
      load();
    } catch (err) {
      toast.error(errMsg(err, 'Could not add the domain'));
    }
  };

  const verify = async (d: string) => {
    setBusyDomain(d);
    try {
      await ssoAPI.verifyDomain(d);
      toast.success(`${d} verified`);
      load();
    } catch (err) {
      toast.error(errMsg(err, 'Could not verify'));
    } finally {
      setBusyDomain(null);
    }
  };

  const removeDomain = async (d: string) => {
    if (!confirm(`Remove ${d}?`)) return;
    await ssoAPI.removeDomain(d).then(load).catch((err) => toast.error(errMsg(err, 'Could not remove')));
  };

  if (!cfg) return null;

  return (
    <div className="card p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-2">Single sign-on</h2>
        <p className="text-xs text-slate-500">
          Let people sign in through your identity provider (Google Workspace, Microsoft Entra ID, Okta or any OpenID Connect
          provider). Anyone with an address on a verified domain can sign in, and their account is created on first sign-in.
        </p>
      </div>

      <div className="text-xs text-slate-600 space-y-1">
        <div>1. In your provider, create a web application (OpenID Connect) with this redirect URI:</div>
        <div className="pl-4"><Copyable text={cfg.redirect_url} /></div>
        <div>2. Enter its issuer URL, client ID and client secret below.</div>
        <div>3. Add your email domain and verify it with a DNS record.</div>
      </div>

      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Issuer URL</span>
            <input className="input w-full mt-1" placeholder="https://accounts.google.com" required
              value={form.issuer} onChange={(e) => setForm({ ...form, issuer: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Client ID</span>
            <input className="input w-full mt-1" required value={form.client_id}
              onChange={(e) => setForm({ ...form, client_id: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Client secret</span>
            <input className="input w-full mt-1" type="password" autoComplete="new-password"
              placeholder={cfg.has_secret ? 'Saved. Leave empty to keep it' : ''}
              value={form.client_secret} onChange={(e) => setForm({ ...form, client_secret: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Role for new people</span>
            <select className="input w-full mt-1" value={form.default_role}
              onChange={(e) => setForm({ ...form, default_role: e.target.value })}>
              <option value="member">Member</option>
              <option value="viewer">Viewer</option>
            </select>
          </label>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" checked={form.require_sso}
            onChange={(e) => setForm({ ...form, require_sso: e.target.checked })} />
          <span>
            Require single sign-on
            <span className="block text-xs text-slate-500">
              Members and viewers on a verified domain can&apos;t use a password. Admins still can, so you can&apos;t be locked out.
            </span>
          </span>
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Checking provider…' : 'Save'}</button>
          {cfg.configured && <button type="button" className="btn-ghost text-red-600" onClick={turnOff}>Turn off</button>}
        </div>
      </form>

      <div className="space-y-3">
        <div className="text-sm font-medium text-slate-700">Email domains</div>
        {cfg.domains.length > 0 && (
          <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
            {cfg.domains.map((d) => (
              <li key={d.domain} className="px-4 py-3 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 min-w-0 text-sm text-slate-800 break-all">
                    {d.domain}{' '}
                    {d.verified
                      ? <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">Verified</span>
                      : <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Not verified</span>}
                  </div>
                  <div className="flex gap-2">
                    {!d.verified && (
                      <button className="btn-ghost" disabled={busyDomain === d.domain} onClick={() => verify(d.domain)}>
                        {busyDomain === d.domain ? 'Checking…' : 'Verify'}
                      </button>
                    )}
                    <button className="btn-ghost text-red-600" onClick={() => removeDomain(d.domain)}>Remove</button>
                  </div>
                </div>
                {!d.verified && (
                  <div className="text-xs text-slate-600 space-y-1">
                    <div>Add a TXT record at your DNS provider, then press Verify:</div>
                    <div>Name: <Copyable text={d.record_name} /></div>
                    <div>Value: <Copyable text={d.record_value} /></div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addDomain} className="flex flex-col sm:flex-row gap-2">
          <input className="input flex-1" placeholder="company.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
          <button type="submit" className="btn-ghost flex-shrink-0" disabled={!domain.trim()}>Add domain</button>
        </form>
      </div>
    </div>
  );
}
