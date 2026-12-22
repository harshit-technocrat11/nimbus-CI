import { redirect } from 'next/navigation';

export default async function JobPage({ params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = await params;
  redirect('/runs/' + encodeURIComponent(id) + '?job=' + encodeURIComponent(jobId));
}
