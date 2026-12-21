import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { integrationsAPI, apiErrorMessage, type ExportRun } from '@/services/api';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Recent nightly exports, and a form to export earlier days. */
export default function ExportRuns({ projectId }: { projectId: string }) {
  const [runs, setRuns] = useState<ExportRun[]>([]);
  const yesterday = isoDay(new Date(Date.now() - 86400000));
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 7 * 86400000)));
  const [to, setTo] = useState(yesterday);

  const load = () => integrationsAPI.exportRuns(projectId).then(setRuns).catch(() => setRuns([]));
  useEffect(() => {
    load();
  }, [projectId]);

  const backfill = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await integrationsAPI.backfillExport(projectId, from, to);
      toast.success('Export started; days already exported are skipped');
      setTimeout(load, 3000);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not start the export'));
    }
  };

  return (
    <div className="mt-3 rounded-lg bg-slate-50 p-3 space-y-3">
      <form onSubmit={backfill} className="flex flex-wrap items-end gap-2 text-xs">
        <label>
          <span className="block text-slate-500 mb-1">Export from</span>
          <input type="date" className="input" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span className="block text-slate-500 mb-1">to</span>
          <input type="date" className="input" value={to} max={yesterday} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button type="submit" className="btn-ghost text-xs">Export these days</button>
      </form>
      {runs.length > 0 && (
        <table className="w-full text-xs">
          <thead className="text-slate-400 text-left">
            <tr><th className="font-medium">Day</th><th className="font-medium">Status</th><th className="font-medium text-right">Sessions</th><th className="font-medium text-right">Events</th></tr>
          </thead>
          <tbody>
            {runs.slice(0, 14).map((r) => (
              <tr key={r.day} title={r.error ?? ''}>
                <td className="py-0.5">{r.day}</td>
                <td className={r.status === 'failed' ? 'text-red-600' : r.status === 'running' ? 'text-amber-600' : 'text-emerald-600'}>
                  {r.status}
                </td>
                <td className="text-right">{r.sessions.toLocaleString()}</td>
                <td className="text-right">{r.events.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
