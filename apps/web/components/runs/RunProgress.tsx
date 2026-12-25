import { Check, X } from 'lucide-react';
import type { Job } from '@/types/ci';

export function RunProgress({ jobs }: { jobs: Job[] }) {
  if (!jobs.length) return null;

  const passed = jobs.filter((job) => job.status === 'SUCCESS').length;
  const failed = jobs.filter((job) => job.status === 'FAILED').length;
  const cancelled = jobs.filter((job) => job.status === 'CANCELLED').length;
  const finished = passed + failed + cancelled;

  return (
    <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-muted-foreground">
      <span aria-label={finished + ' of ' + jobs.length + ' jobs finished'}>{finished}/{jobs.length} done</span>
      {passed > 0 && <span className="inline-flex items-center gap-0.5 text-success" aria-label={passed + ' passed'}><Check size={12} aria-hidden="true" />{passed}</span>}
      {failed > 0 && <span className="inline-flex items-center gap-0.5 text-destructive" aria-label={failed + ' failed'}><X size={12} aria-hidden="true" />{failed}</span>}
      {cancelled > 0 && <span>{cancelled} cancelled</span>}
    </div>
  );
}
