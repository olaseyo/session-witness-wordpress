import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { tokensAPI, type APIToken } from '@/services/api';

/** Where AI assistants connect: the dashboard's own origin, except in local development. */
function mcpURL(): string {
  const { protocol, hostname, port, origin } = window.location;
  if (port && port !== '80' && port !== '443') return `${protocol}//${hostname}:8080/mcp`;
  return `${origin}/mcp`;
}

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : 'Never');

function Snippet({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <div className="text-xs font-medium text-slate-600 mb-1">{label}</div>
      <div className="relative">
        <pre className="bg-slate-900 text-slate-300 text-xs font-mono p-4 pt-9 sm:pt-4 sm:pr-16 rounded-xl overflow-x-auto leading-relaxed whitespace-pre">{text}</pre>
        <button
          onClick={() => { navigator.clipboard.writeText(text); toast.success('Copied'); }}
          className="absolute top-2.5 right-3 px-2 py-0.5 rounded bg-slate-800 text-xs text-slate-300 hover:text-white transition-colors"
        >
          Copy
        </button>
      </div>
    </div>
  );
}

/**
 * Personal API tokens and instructions for connecting AI assistants (Claude
 * Code, Cursor and other MCP clients) to this organisation's data.
 */
export default function AssistantAccess() {
  const [tokens, setTokens] = useState<APIToken[] | null>(null);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);

  const load = () => tokensAPI.list().then(setTokens).catch(() => toast.error('Could not load tokens'));
  useEffect(() => { load(); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const { token } = await tokensAPI.create(name.trim());
      setFresh(token);
      setName('');
      load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Could not create token');
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (t: APIToken) => {
    if (!confirm(`Revoke "${t.name}"? Assistants using it will stop working.`)) return;
    try {
      await tokensAPI.revoke(t.id);
      toast.success('Token revoked');
      load();
    } catch {
      toast.error('Could not revoke token');
    }
  };

  const url = mcpURL();
  const shown = fresh ?? 'swp_your_token';

  return (
    <div className="card p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-2">AI assistants (MCP)</h2>
        <p className="text-xs text-slate-500">
          Let Claude, Cursor or another MCP client read your sessions, cases, AI insights and survey results, so you can ask
          things like &ldquo;why are people leaving checkout this week?&rdquo;. Access is read-only and covers every project in
          your organisation that you can see. A token works only for the assistant connection, not for the rest of the API.
        </p>
      </div>

      <form onSubmit={create} className="flex flex-col sm:flex-row gap-3">
        <input className="input flex-1" placeholder="Token name, e.g. Claude on my laptop" maxLength={100}
          value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn-primary flex-shrink-0" disabled={creating || !name.trim()}>
          {creating ? 'Creating…' : 'Create token'}
        </button>
      </form>

      {fresh && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
          <div className="text-sm font-medium text-emerald-800">Copy your token now. It won&apos;t be shown again.</div>
          <div className="flex flex-col sm:flex-row gap-2">
            <code className="flex-1 bg-white border border-emerald-200 text-emerald-900 text-xs font-mono px-3 py-2 rounded-lg break-all">{fresh}</code>
            <button className="btn-ghost flex-shrink-0" onClick={() => { navigator.clipboard.writeText(fresh); toast.success('Token copied'); }}>Copy</button>
          </div>
        </div>
      )}

      {tokens && tokens.length > 0 && (
        <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
          {tokens.map((t) => (
            <li key={t.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-800 break-words">{t.name}</div>
                <div className="text-xs text-slate-500">
                  <code>{t.prefix}…</code> · created {when(t.created_at)} · last used {when(t.last_used_at)}
                </div>
              </div>
              <button className="btn-ghost text-red-600 self-start sm:self-auto" onClick={() => revoke(t)}>Revoke</button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3">
        <div className="text-xs text-slate-500">
          Server address: <code className="bg-slate-100 px-1 rounded break-all">{url}</code>. Send the token as a bearer token.
        </div>
        <Snippet label="Claude Code" text={`claude mcp add --transport http session-witness ${url} \\\n  --header "Authorization: Bearer ${shown}"`} />
        <Snippet label="Cursor and other clients (mcp.json)" text={JSON.stringify({
          mcpServers: { 'session-witness': { url, headers: { Authorization: `Bearer ${shown}` } } },
        }, null, 2)} />
      </div>
    </div>
  );
}
