import type { CommitMetadata } from '@/hooks/useCommitMetadata';

export function CommitAuthor({ authorName, avatarUrl }: Pick<CommitMetadata, 'authorName' | 'avatarUrl'>) {
  if (!authorName) return null;

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={'Commit author: ' + authorName}>
      {avatarUrl ? <img src={avatarUrl} alt="" width={20} height={20} loading="lazy" className="size-5 shrink-0 rounded-full" /> : (
        <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-secondary text-[9px] font-semibold">
          {authorName.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="truncate">{authorName}</span>
    </span>
  );
}
