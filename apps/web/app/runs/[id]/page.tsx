import { RunInspector } from '@/components/runs/RunInspector';

export default async function RunPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ job?: string | string[] }>;
}) {
  const [{ id }, { job }] = await Promise.all([params, searchParams]);
  return <RunInspector key={id} runId={id} initialJobId={typeof job === 'string' ? job : undefined} />;
}
