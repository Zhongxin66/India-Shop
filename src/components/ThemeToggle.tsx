import { Moon, Sun } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { useTheme } from '../lib/theme';

interface ThemeToggleProps {
  variant?: 'surface' | 'hero' | 'admin';
  className?: string;
}

export function ThemeToggle({
  variant = 'surface',
  className = '',
}: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();
  const { lang } = useLanguage();

  const label = isDark
    ? lang === 'hi'
      ? 'लाइट'
      : 'Light'
    : lang === 'hi'
      ? 'डार्क'
      : 'Dark';

  const ariaLabel = isDark
    ? lang === 'hi'
      ? 'लाइट मोड पर स्विच करें'
      : 'Switch to light mode'
    : lang === 'hi'
      ? 'डार्क मोड पर स्विच करें'
      : 'Switch to dark mode';

  const variantClass =
    variant === 'hero'
      ? 'bg-[#3A0C0F]/75 hover:bg-[#3A0C0F] border border-white/20 text-[#F7E8D8]'
      : variant === 'admin'
        ? 'bg-white/10 hover:bg-white/20 border border-white/15 text-white'
        : 'bg-[#F3E9DC] hover:bg-[#E7DACB] border border-[#E2D5C6] text-[#1F1614]';

  return (
    <button
      type="button"
      data-theme-toggle="true"
      onClick={toggleTheme}
      aria-pressed={isDark}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`min-h-[42px] sm:min-h-[40px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${variantClass} ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[#E6A82E] shrink-0" />
      ) : (
        <Moon className="w-4 h-4 shrink-0" />
      )}
      <span>{label}</span>
    </button>
  );
}
