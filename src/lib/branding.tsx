import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api } from './api';
import { fetchPublicBrandingFromFirestore } from './firestoreSync';
import type { CompanyBranding } from '../types';

export const DEFAULT_BRANDING: CompanyBranding = {
  companyName: 'KalaKart',
  logoUrl: '',
};

interface BrandingContextValue {
  branding: CompanyBranding;
  setBranding: (next: CompanyBranding) => void;
  refreshBranding: () => Promise<void>;
  broadcastBrandingUpdate: (next: CompanyBranding) => void;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  setBranding: () => {},
  refreshBranding: async () => {},
  broadcastBrandingUpdate: () => {},
});

const BRANDING_CHANNEL = 'kalakart-branding-sync';

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBrandingState] = useState<CompanyBranding>(DEFAULT_BRANDING);

  const applyBranding = useCallback((next: CompanyBranding) => {
    const cleanName = next.companyName?.trim() || DEFAULT_BRANDING.companyName;
    const cleanLogo = next.logoUrl?.trim() || '';
    setBrandingState({ companyName: cleanName, logoUrl: cleanLogo });
  }, []);

  const refreshBranding = useCallback(async () => {
    let serverBranding: CompanyBranding | null = null;
    try {
      const res = await api.getBranding();
      if (res.branding) {
        serverBranding = res.branding;
        applyBranding(res.branding);
      }
    } catch {
      // Fall back to Firestore below
    }

    const isDefaultServer =
      !serverBranding ||
      (serverBranding.companyName === DEFAULT_BRANDING.companyName && !serverBranding.logoUrl);

    if (isDefaultServer) {
      const cloudBranding = await fetchPublicBrandingFromFirestore();
      if (cloudBranding) {
        const useLogo = cloudBranding.logoDataUrl || cloudBranding.logoUrl;
        applyBranding({
          companyName: cloudBranding.companyName,
          logoUrl: useLogo,
        });
      }
    }
  }, [applyBranding]);

  const broadcastBrandingUpdate = useCallback(
    (next: CompanyBranding) => {
      applyBranding(next);
      try {
        const channel = new BroadcastChannel(BRANDING_CHANNEL);
        channel.postMessage({ branding: next, updatedAt: Date.now() });
        channel.close();
      } catch {
        // BroadcastChannel unavailable
      }
    },
    [applyBranding]
  );

  useEffect(() => {
    void refreshBranding();
  }, [refreshBranding]);

  useEffect(() => {
    const name = branding.companyName || DEFAULT_BRANDING.companyName;
    document.title = `${name} — Handmade in India`;
  }, [branding.companyName]);

  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(BRANDING_CHANNEL);
      channel.onmessage = (event) => {
        if (event.data?.branding) {
          applyBranding(event.data.branding);
        } else {
          void refreshBranding();
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }
    return () => {
      channel?.close();
    };
  }, [applyBranding, refreshBranding]);

  return (
    <BrandingContext.Provider
      value={{
        branding,
        setBranding: applyBranding,
        refreshBranding,
        broadcastBrandingUpdate,
      }}
    >
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext);
}
