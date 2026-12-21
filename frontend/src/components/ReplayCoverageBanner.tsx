import { useEffect, useState } from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { replayHealthAPI, type ReplayCoverage } from '@/services/api';

/**
 * Warns when far more of a project's recent sessions than usual recorded no
 * replay: usually a broken, blocked or removed snippet. Shows nothing otherwise.
 */
export default function ReplayCoverageBanner({ projectId }: { projectId: string }) {
  const [cov, setCov] = useState<ReplayCoverage | null>(null);

  useEffect(() => {
    setCov(null);
    if (!projectId) return;
    replayHealthAPI.get(projectId).then(setCov).catch(() => setCov(null));
  }, [projectId]);

  if (!cov?.spike) return null;
  const pct = (f: number) => `${Math.round(f * 100)}%`;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-amber-900">
      <ExclamationTriangleIcon className="w-6 h-6 flex-shrink-0 text-amber-500 mt-0.5" />
      <div className="text-[14px] leading-relaxed">
        <p className="font-semibold">
          {pct(cov.share)} of sessions in the last 24 hours recorded no replay
          {cov.baseline_known ? ` (usually ${pct(cov.baseline)})` : ''}.
        </p>
        <p className="mt-0.5">
          {cov.without_replay.toLocaleString()} of {cov.sessions.toLocaleString()} visits never recorded a page. The Session
          Witness snippet may have been removed, broken by a site update, or blocked (for example by a Content Security
          Policy). Check that it still loads on the site, and look for errors in the sessions marked &ldquo;Page may have
          failed to load&rdquo;.
        </p>
      </div>
    </div>
  );
}
