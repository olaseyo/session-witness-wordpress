import { useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { authAPI } from '@/services/api';
import { useStore } from '@/store';
import { TZ_MANUAL_KEY } from '@/components/Layout';

type Pref = 'email_digest' | 'email_alerts' | 'email_reminders';

const PREFS: { key: Pref; title: string; text: string; adminOnly?: boolean }[] = [
  { key: 'email_digest', title: 'Morning summary', text: "Every morning at 8:00: yesterday's sessions, frustration, errors and replay health for each project." },
  { key: 'email_alerts', title: 'Alerts', text: 'When a site stops sending sessions for a day, which usually means the snippet broke. Sent to admins.', adminOnly: true },
  { key: 'email_reminders', title: 'Reminders', text: "If you haven't signed in for two weeks: what happened while you were away. At most every two weeks." },
];

/** The signed-in user's scheduled emails and time zone. */
export default function EmailPreferencesCard() {
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const [saving, setSaving] = useState<string | null>(null);
  const zones = useMemo(() => {
    const list: string[] = (Intl as any).supportedValuesOf?.('timeZone') ?? [];
    const own = user?.timezone ?? 'Africa/Lagos';
    return list.includes(own) ? list : [own, ...list];
  }, [user?.timezone]);

  if (!user) return null;

  const save = async (patch: Partial<Record<Pref, boolean>> & { timezone?: string }, what: string) => {
    setSaving(what);
    try {
      await authAPI.updatePreferences(patch);
      setUser({ ...user, ...patch });
      if (patch.timezone) localStorage.setItem(TZ_MANUAL_KEY, '1');
      toast.success('Saved');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not save');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="card p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-1">Emails</h2>
        <p className="text-xs text-slate-500">Sent to {user.email}. Every email also has an unsubscribe link.</p>
      </div>
      <div className="divide-y divide-slate-100">
        {PREFS.filter((p) => !p.adminOnly || user.role === 'admin').map((p) => {
          const on = user[p.key] ?? true;
          return (
            <label key={p.key} className="flex items-start gap-4 py-3 cursor-pointer">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-900">{p.title}</div>
                <div className="text-xs text-slate-500 mt-0.5">{p.text}</div>
              </div>
              <input
                type="checkbox"
                className="sr-only peer"
                checked={on}
                disabled={saving === p.key}
                onChange={(e) => save({ [p.key]: e.target.checked }, p.key)}
              />
              <span className="relative mt-0.5 w-10 h-6 flex-shrink-0 rounded-full bg-slate-300 peer-checked:bg-sky-500 transition-colors after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4 peer-disabled:opacity-50" />
            </label>
          );
        })}
      </div>
      <div>
        <label htmlFor="tz" className="block text-xs font-medium text-slate-600 mb-1">Your time zone</label>
        <select
          id="tz"
          className="input w-full sm:max-w-sm"
          value={user.timezone ?? 'Africa/Lagos'}
          disabled={saving === 'tz'}
          onChange={(e) => save({ timezone: e.target.value }, 'tz')}
        >
          {zones.map((z) => (
            <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>
          ))}
        </select>
        <p className="text-[11px] text-slate-500 mt-1">The morning summary arrives at 8:00 here.</p>
      </div>
    </div>
  );
}
