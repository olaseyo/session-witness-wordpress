import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { teamAPI, type TeamMember, type TeamRole } from '@/services/api';
import { useStore } from '@/store';
import { inWordPress, swOrigin } from '@/utils/host';

const ROLE_COLORS: Record<string, string> = {
  admin:  'bg-violet-100 text-violet-700',
  member: 'bg-sky-100 text-sky-700',
  viewer: 'bg-slate-100 text-slate-600',
};

const EMPTY_FORM = { name: '', email: '', password: '', role: 'viewer' as TeamRole };

export default function Team() {
  const user = useStore((state) => state.user);
  const isAdmin = user?.role === 'admin';
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [resending, setResending] = useState<string | null>(null);

  const resend = async (m: TeamMember) => {
    setResending(m.id);
    try {
      await teamAPI.resendInvite(m.id);
      toast.success(`New invitation emailed to ${m.email}`);
      setMembers(await teamAPI.list());
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not send the invitation');
    } finally {
      setResending(null);
    }
  };

  useEffect(() => {
    teamAPI.list()
      .then(setMembers)
      .catch(() => toast.error('Could not load team members'))
      .finally(() => setLoading(false));
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await teamAPI.add({ ...form, password: form.password || undefined });
      if (res.invite_sent) toast.success(`Invitation emailed to ${form.email}`);
      else toast.error(`${form.name} was added, but ${res.invite_error || 'the invitation email could not be sent'}`, { duration: 8000 });
      setShowInvite(false);
      setForm(EMPTY_FORM);
      setMembers(await teamAPI.list());
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to add member');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 sm:mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Team Management</h1>
          <p className="text-slate-500 text-sm mt-1">
            Members of {user?.organization_name ?? 'your organization'} can see all of its projects
          </p>
        </div>
        {isAdmin && !inWordPress() && (
          <button
            onClick={() => setShowInvite(true)}
            className="btn-primary"
          >
            + Invite member
          </button>
        )}
        {isAdmin && inWordPress() && (
          <a href={`${swOrigin()}/team`} target="_blank" rel="noopener noreferrer" className="btn-ghost text-sm">
            Invite members on Session Witness ↗
          </a>
        )}
      </div>

      {/* Invite form */}
      {isAdmin && showInvite && (
        <div className="card p-6 mb-6 border border-sky-200 bg-sky-50/50">
          <h3 className="font-semibold text-slate-900 mb-4">Invite a team member</h3>
          <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
              <input className="input w-full" placeholder="Jane Smith" value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input className="input w-full" type="email" placeholder="jane@company.com" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Password <span className="font-normal text-slate-400">(optional)</span></label>
              <input className="input w-full" type="password" placeholder="Leave blank: they choose one" value={form.password}
                minLength={8} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <p className="text-[11px] text-slate-500 mt-1">We email an invitation either way. Without a password, they set their own from it.</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
              <select className="input w-full" value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as TeamRole })}>
                <option value="admin">Admin — full access</option>
                <option value="member">Member — can work cases</option>
                <option value="viewer">Viewer — read-only</option>
              </select>
            </div>
            <div className="col-span-2 flex justify-end gap-3 mt-2">
              <button type="button" onClick={() => setShowInvite(false)} className="btn-ghost">Cancel</button>
              <button type="submit" disabled={creating} className="btn-primary">
                {creating ? 'Sending…' : 'Send invitation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Members table */}
      <div className="card overflow-x-auto">
        {loading ? (
          <div className="p-12 text-center text-slate-400">Loading…</div>
        ) : members.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <p className="text-slate-500 text-sm">No team members yet. Add your first one above.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Member</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Role</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Joined</th>
                {isAdmin && <th className="px-6 py-3" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/50">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-400 to-indigo-500 flex items-center justify-center text-white text-xs font-bold">
                        {m.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                      </div>
                      <div>
                        <p className="font-medium text-slate-900">{m.name}</p>
                        <p className="text-slate-400 text-xs">{m.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${ROLE_COLORS[m.role] ?? 'bg-slate-100 text-slate-600'}`}>
                      {m.role}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-slate-400">
                    {m.invite_pending ? (
                      <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${m.invite_expired ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                        {m.invite_expired ? 'Invitation expired' : 'Invitation sent'}
                      </span>
                    ) : (
                      new Date(m.created_at).toLocaleDateString()
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-6 py-4 text-right">
                      {m.invite_pending && (
                        <button type="button" onClick={() => resend(m)} disabled={resending === m.id}
                          className="text-xs font-medium text-sky-600 hover:underline disabled:opacity-50 whitespace-nowrap">
                          {resending === m.id ? 'Sending…' : 'Resend invitation'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Role guide */}
      <div className="mt-6 card p-5">
        <h3 className="text-sm font-semibold text-slate-700 mb-3">Role permissions</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-violet-700">Admin</span>
            <ul className="mt-1 space-y-0.5 text-slate-500">
              <li>• Manage team members</li>
              <li>• Create projects, view &amp; rotate API keys</li>
              <li>• All member permissions</li>
            </ul>
          </div>
          <div>
            <span className="font-semibold text-sky-700">Member</span>
            <ul className="mt-1 space-y-0.5 text-slate-500">
              <li>• Create, assign &amp; resolve cases</li>
              <li>• Add comments, act on suggestions</li>
              <li>• Create funnels</li>
            </ul>
          </div>
          <div>
            <span className="font-semibold text-slate-700">Viewer</span>
            <ul className="mt-1 space-y-0.5 text-slate-500">
              <li>• View sessions &amp; replays</li>
              <li>• View cases</li>
              <li>• Read-only analytics</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
