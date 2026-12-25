'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { api, type AuthUser } from '@/lib/api';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const Account = createContext<AuthUser | null | undefined>(undefined);
export const useAccount = () => useContext(Account);

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const [user, setUser] = useState<AuthUser | null>();
  const [sessionError, setSessionError] = useState(false);
  const [retry, setRetry] = useState(0);
  const pathname = usePathname();
  const router = useRouter();
  const isLanding = pathname === '/';
  const isRunDetail = pathname.startsWith('/runs/');

  useEffect(() => {
    let active = true;
    api.getCurrentUser().then((account) => {
      if (active) setUser(account);
    }).catch(() => { if (active) setSessionError(true); });
    return () => { active = false; };
  }, [retry]);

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
    router.replace('/');
    return true;
  }

  return (
    <Account.Provider value={user}>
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
      {sessionError ? (
        <main id="main-content" className="mx-auto max-w-md px-6 py-20 text-center">
          <p role="alert">We couldn’t check your GitHub session.</p>
          <button className="mt-4 text-primary underline" onClick={() => { setSessionError(false); setRetry(n => n + 1); }}>Try again</button>
        </main>
      ) : !isLanding && user === undefined ? (
        <main id="main-content" role="status" className="p-8 text-muted-foreground">Checking your session…</main>
      ) : !isLanding && !user ? (
        <main id="main-content" className="mx-auto max-w-md px-6 py-20 text-center">
          <h1 className="text-2xl font-semibold">Sign in to Nimbus CI</h1>
          <p className="mt-2 text-muted-foreground">Use the GitHub button above to access your repositories and runs.</p>
        </main>
      ) : isLanding ? <main id="main-content">{children}</main> : (
        <div className={`md:grid motion-safe:md:transition-[grid-template-columns] motion-safe:md:duration-200 motion-safe:md:ease-out ${desktopOpen ? 'md:grid-cols-[13rem_minmax(0,1fr)]' : 'md:grid-cols-[0rem_minmax(0,1fr)]'} ${isRunDetail ? 'run-shell' : ''}`}>
          <div id="desktop-sidebar" inert={!desktopOpen} className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] min-w-0 overflow-clip md:block">
            <div className="h-full w-52">
              <Sidebar user={user ?? null} onSignOut={signOut} />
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
              <Sidebar user={user ?? null} onSignOut={signOut} onClose={() => setMobileOpen(false)} />
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
    </Account.Provider>
  );
}
