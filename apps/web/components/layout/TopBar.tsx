import { GitHubIcon } from '@/components/common/GitHubIcon';
import Link from 'next/link';
import type { Ref } from 'react';
import { CloudLightning, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, type AuthUser } from '@/lib/api';

interface TopBarProps {
  user: AuthUser | null | undefined;
  isLanding: boolean;
  mobileToggle: Ref<HTMLButtonElement>;
  mobileOpen: boolean;
  desktopOpen: boolean;
  onOpenMobile: () => void;
  onToggleDesktop: () => void;
}

export function TopBar({ user, isLanding, mobileToggle, mobileOpen, desktopOpen, onOpenMobile, onToggleDesktop }: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b bg-card px-4 sm:px-6">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded focus:bg-card focus:p-2">
        Skip to content
      </a>
      <div className="flex min-w-0 items-center gap-2">
        {!isLanding && (
          <>
            <Button ref={mobileToggle} variant="ghost" size="icon" className="md:hidden" onClick={onOpenMobile}
              aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={mobileOpen} aria-controls={mobileOpen ? 'mobile-sidebar' : undefined}>
              <Menu size={18} />
            </Button>
            <Button variant="ghost" size="icon" className="hidden md:inline-flex" onClick={onToggleDesktop}
              aria-label={desktopOpen ? 'Hide sidebar' : 'Show sidebar'} title={desktopOpen ? 'Hide sidebar' : 'Show sidebar'}
              aria-controls="desktop-sidebar" aria-expanded={desktopOpen}>
              {desktopOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </Button>
          </>
        )}
        <Link href={isLanding ? '/' : '/dashboard'} className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary"><CloudLightning size={18} /></span>
          <span>Nimbus CI</span>
        </Link>
      </div>
      {user === null && !isLanding && (
        <Button asChild variant="outline" size="sm" className="gap-2">
          <a href={api.getLoginUrl()}><GitHubIcon size={15} /> Sign in with GitHub</a>
        </Button>
      )}
    </header>
  );
}
