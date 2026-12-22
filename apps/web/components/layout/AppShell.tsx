'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { api, type AuthUser } from '@/lib/api';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const isLanding = pathname === '/';
  const isRunDetail = pathname.startsWith('/runs/');

  useEffect(() => {
    let active = true;
    api.getCurrentUser().then((account) => {
      if (active) setUser(account);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const closeMobileOnDesktop = () => {
      if (desktop.matches) setMobileOpen(false);
    };
    desktop.addEventListener('change', closeMobileOnDesktop);
    return () => desktop.removeEventListener('change', closeMobileOnDesktop);
  }, []);

  async function signOut() {
    if (!(await api.logout())) return false;
    setUser(null);
    setMobileOpen(false);
    router.push('/');
    return true;
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <TopBar
        user={user}
        isLanding={isLanding}
        mobileToggle={mobileToggle}
        mobileOpen={mobileOpen}
        desktopOpen={desktopOpen}
        onOpenMobile={() => setMobileOpen(true)}
        onToggleDesktop={() => setDesktopOpen((open) => !open)}
      />
      {isLanding ? <main id="main-content">{children}</main> : (
        <div className={`md:grid motion-safe:md:transition-[grid-template-columns] motion-safe:md:duration-200 motion-safe:md:ease-out ${desktopOpen ? 'md:grid-cols-[13rem_minmax(0,1fr)]' : 'md:grid-cols-[0rem_minmax(0,1fr)]'} ${isRunDetail ? 'run-shell' : ''}`}>
          <div id="desktop-sidebar" inert={!desktopOpen} className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] min-w-0 overflow-clip md:block">
            <div className="h-full w-52">
              <Sidebar user={user} onSignOut={signOut} />
            </div>
          </div>
          <main id="main-content" className={`mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-6 lg:px-8 ${isRunDetail ? 'py-4 lg:py-6' : 'py-6 lg:py-8'}`}>
            {children}
          </main>
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogContent id="mobile-sidebar" className="inset-y-0 left-0 top-0 h-dvh w-[min(18rem,88vw)] max-w-none translate-x-0 translate-y-0 gap-0 p-0 sm:rounded-none" aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                mobileToggle.current?.focus();
              }}>
              <DialogTitle className="sr-only">Navigation</DialogTitle>
              <Sidebar user={user} onSignOut={signOut} onClose={() => setMobileOpen(false)} />
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  );
}
