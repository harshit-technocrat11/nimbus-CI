'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, ChevronDown, FolderGit2, LayoutDashboard, LogOut, PlaySquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AuthUser } from '@/lib/api';

const navigation = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Repositories', href: '/repositories', icon: FolderGit2 },
  { label: 'Run History', href: '/runs', icon: PlaySquare },
  { label: 'Setup Guide', href: '/repositories/setup', icon: BookOpen },
];

interface SidebarProps {
  user: AuthUser | null;
  onSignOut: () => Promise<boolean>;
  onClose?: () => void;
}

export function Sidebar({ user, onSignOut, onClose }: SidebarProps) {
  const pathname = usePathname();
  const current = navigation.find(({ href }) => pathname === href) ??
    navigation.find(({ href }) => pathname.startsWith(href + '/'));
  const [signOutError, setSignOutError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  return (
    <aside className="flex h-full min-h-0 flex-col justify-between gap-6 overflow-y-auto border-r bg-background px-3 pb-4 pt-14 md:pt-5">
      <nav aria-label="Main navigation" className="space-y-1">
        {navigation.map(({ label, href, icon: Icon }) => {
          const active = current?.href === href;
          return (
            <Link key={href} href={href} onClick={onClose} aria-current={active ? 'page' : undefined}
              className={cn('flex min-h-10 items-center gap-3 rounded-md border border-transparent px-3 text-sm font-medium transition-colors',
                active ? 'border-primary/20 bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>
      {user && <div className="mt-auto border-t pt-3">
        <details className="rounded-lg border bg-card/60">
          <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm [&::-webkit-details-marker]:hidden">
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt="" width={30} height={30} className="size-[30px] shrink-0 rounded-full" />
            ) : (
              <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                {user.githubUsername.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">@{user.githubUsername}</span>
              <span className="block truncate text-xs text-muted-foreground">GitHub account</span>
            </span>
            <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
          </summary>
          <div className="space-y-1 border-t p-1.5">
              <Button variant="ghost" size="sm" className="w-full justify-start gap-2" disabled={signingOut} onClick={async () => {
                setSigningOut(true);
                setSignOutError(!(await onSignOut()));
                setSigningOut(false);
              }}>
                <LogOut size={14} /> Sign out
              </Button>
            {signOutError && <p role="alert" className="px-2 text-xs text-destructive">Could not sign out. Try again.</p>}
          </div>
        </details>
      </div>}
    </aside>
  );
}
