import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { useOnlineStatus, usePWAInstall } from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'surface' | 'hero';
  className?: string;
}

export function PWAInstallButton({
  variant = 'surface',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { lang } = useLanguage();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const label = lang === 'hi' ? 'ऐप इंस्टॉल करें' : 'Install App';

  const variantClass =
    variant === 'hero'
      ? 'bg-[#E6A82E]/95 hover:bg-[#E6A82E] border border-[#F3D8A4]/60 text-[#2C1B19]'
      : 'bg-[#F3E9DC] hover:bg-[#E7DACB] border border-[#E2D5C6] text-[#6B1A1E]';

  if (isInstallable) {
    return (
      <button
        type="button"
        data-pwa-install="true"
        onClick={() => void install()}
        className={`min-h-[42px] sm:min-h-[40px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${variantClass} ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-pwa-install="true"
          onClick={() => setShowIOSGuide(true)}
          className={`min-h-[42px] sm:min-h-[40px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${variantClass} ${className}`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{label}</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            data-pwa-install="true"
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="bg-white rounded-3xl border border-[#E7DACB] w-full max-w-sm p-6 space-y-4 shadow-2xl text-[#1F1614]">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-xl font-bold text-[#6B1A1E]">
                  {lang === 'hi'
                    ? 'iPhone / iPad पर इंस्टॉल करें'
                    : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#FAF4EC] flex items-center justify-center text-[#5A423B]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-sm text-[#5A423B] space-y-2.5 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#6B1A1E] shrink-0">1.</span>
                  <span>
                    {lang === 'hi' ? (
                      <>
                        Safari में नीचे <strong>Share</strong> बटन टैप करें।
                      </>
                    ) : (
                      <>
                        Tap the{' '}
                        <Share className="inline w-3.5 h-3.5 mx-0.5 -mt-0.5 text-[#6B1A1E]" />{' '}
                        <strong>Share</strong> button in Safari.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#6B1A1E] shrink-0">2.</span>
                  <span>
                    {lang === 'hi' ? (
                      <>
                        नीचे स्क्रॉल करें और <strong>Add to Home Screen</strong>{' '}
                        चुनें।
                      </>
                    ) : (
                      <>
                        Scroll down and tap <strong>Add to Home Screen</strong>.
                      </>
                    )}
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
              >
                {lang === 'hi' ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { lang } = useLanguage();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#92400E] border border-[#F59E0B]/40 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-[#FCD34D] animate-pulse" />
      <span>
        {lang === 'hi'
          ? 'ऑफ़लाइन मोड — कैश किया गया डेटा दिख रहा है।'
          : 'Offline Mode — Showing cached content.'}
      </span>
    </div>
  );
}
