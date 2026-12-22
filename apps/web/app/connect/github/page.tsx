import { redirect } from 'next/navigation';

export default function ConnectGitHubPage() {
  redirect('/repositories/setup');
}
