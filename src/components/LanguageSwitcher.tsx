import { Globe } from 'lucide-react';
import { useLanguage, type AppLanguage } from '../lib/i18n';

interface LanguageSwitcherProps {
  variant?: 'hero' | 'surface';
  className?: string;
}

const OPTIONS: readonly { id: AppLanguage; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी (Hindi)' },
];

export function LanguageSwitcher({
  variant = 'hero',
  className = '',
}: LanguageSwitcherProps) {
  const { lang, setLang, t } = useLanguage();

  const isHero = variant === 'hero';

  return (
    <div
      data-language-switcher="true"
      className={`inline-flex flex-wrap items-center gap-1.5 sm:gap-2 ${className}`}
    >
      <span
        className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium shrink-0 ${
          isHero ? 'text-[#F3D8A4]' : 'text-[#5A423B]'
        }`}
      >
        <Globe className="w-3.5 h-3.5 shrink-0" />
        <span>{t.languageLabel}:</span>
      </span>

      <div
        role="group"
        aria-label={t.languageLabel}
        className={`inline-flex items-center p-0.5 rounded-xl border ${
          isHero
            ? 'bg-[#3A0C0F]/75 border-white/20'
            : 'bg-[#F3E9DC] border-[#E2D5C6]'
        }`}
      >
        {OPTIONS.map((option) => {
          const active = lang === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => setLang(option.id)}
              className={`min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? isHero
                    ? 'bg-[#E6A82E] text-[#2C1B19] shadow-xs'
                    : 'bg-[#6B1A1E] text-white shadow-xs'
                  : isHero
                    ? 'text-[#F7E8D8] hover:bg-white/10'
                    : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
