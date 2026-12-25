import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useBranding } from '../lib/branding';
import { AdminView } from './AdminView';
import { KalaKartLotusLogo } from './ArtisanalArtwork';
import { ThemeToggle } from './ThemeToggle';

interface AdminPortalAppProps {
  onOpenStorefront: () => void;
}

export function AdminPortalApp({ onOpenStorefront }: AdminPortalAppProps) {
  const { branding } = useBranding();
  const [hasAdminSession, setHasAdminSession] = useState(false);

  function notifyCatalogSync() {
    try {
      const channel = new BroadcastChannel('kalakart-catalog-sync');
      channel.postMessage({ updatedAt: Date.now() });
      channel.close();
    } catch {
      // BroadcastChannel unavailable
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4EFE8] text-[#1F1614] overflow-x-clip">
      {/* Standalone Admin Top Bar */}
      <header className="sticky top-0 z-30 bg-[#1B1311] text-white border-b border-[#3A2823]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#6B1A1E] border border-[#E6A82E]/50 flex items-center justify-center shrink-0 overflow-hidden p-1">
              <KalaKartLotusLogo className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <span className="font-display text-base sm:text-xl font-bold tracking-tight text-white block leading-none truncate">
                {branding.companyName} Admin Console
              </span>
              <span className="text-[11px] text-[#D7C2B0] hidden sm:block mt-0.5">
                Dedicated Backend Management Portal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle variant="admin" />
            <button
              type="button"
              onClick={onOpenStorefront}
              className="min-h-[40px] px-3 sm:px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <span className="hidden min-[380px]:inline">Open Storefront</span>
              <span className="min-[380px]:hidden">Store</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <AdminView
          hasAdminSession={hasAdminSession}
          onAdminAuthChange={setHasAdminSession}
          onCatalogUpdated={async () => {
            notifyCatalogSync();
          }}
          onCurrentUserMayHaveChanged={async () => {
            // AdminView broadcasts user status updates on BroadcastChannel('kalakart-account-sync')
          }}
          onBackToStore={onOpenStorefront}
        />
      </main>
    </div>
  );
}
