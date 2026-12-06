import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Phone } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { syncUserProfileToFirestore } from '../lib/firestoreSync';
import { extractIndianMobileDigits, normalizeIndianPhone } from '../shared/phone';
import type { User } from '../types';
import { KalaKartLotusLogo } from './ArtisanalArtwork';
import { useFirebase } from './FirebaseProvider';

const DEFAULT_INVITATION_CODE = '91168IN';

interface AuthPanelProps {
  initialMode?: 'login' | 'register';
  title?: string;
  subtitle?: string;
  onSuccess: (user: User, token: string) => Promise<void> | void;
  onCancel?: () => void;
}

export function AuthPanel({
  initialMode = 'login',
  title,
  subtitle,
  onSuccess,
  onCancel,
}: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [password, setPassword] = useState('');
  const [invitationCode, setInvitationCode] = useState(DEFAULT_INVITATION_CODE);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [firebaseLoading, setFirebaseLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { signInWithGoogle } = useFirebase();

  function handlePhoneChange(rawValue: string) {
    setPhoneDigits(extractIndianMobileDigits(rawValue));
  }

  async function handleFirebaseAuth() {
    setError(null);
    const trimmedInvitationCode = invitationCode.trim();
    if (mode === 'register' && trimmedInvitationCode !== DEFAULT_INVITATION_CODE) {
      setError('Invalid invitation code. Please enter a valid invitation code to register.');
      return;
    }

    let optionalPhone: string | undefined;
    if (phoneDigits.trim()) {
      const normalized = normalizeIndianPhone(phoneDigits);
      if (!normalized) {
        setError(
          'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9) or leave it blank for Google sign-in.'
        );
        return;
      }
      optionalPhone = normalized;
    }

    setFirebaseLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      if (!fbUser) {
        setError('Google sign-in was cancelled.');
        return;
      }
      const idToken = await fbUser.getIdToken();
      const response = await api.loginWithFirebase({
        idToken,
        mode,
        invitationCode: mode === 'register' ? trimmedInvitationCode : undefined,
        phone: optionalPhone,
      });

      await syncUserProfileToFirestore(fbUser.uid, response.user, {
        loginMethod: 'google',
        invitationCode: mode === 'register' ? trimmedInvitationCode : undefined,
        email: fbUser.email ?? response.user.email,
      });

      setAuthToken(response.token);
      await onSuccess(response.user, response.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Firebase authentication failed.');
    } finally {
      setFirebaseLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const normalizedPhone = normalizeIndianPhone(phoneDigits);
    if (!normalizedPhone) {
      setError(
        'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).'
      );
      return;
    }

    if (password.length < 6 || password.length > 128) {
      setError('Password must be between 6 and 128 characters.');
      return;
    }

    const trimmedInvitationCode = invitationCode.trim();
    if (mode === 'register' && trimmedInvitationCode !== DEFAULT_INVITATION_CODE) {
      setError('Invalid invitation code. Please enter a valid invitation code to register.');
      return;
    }

    setLoading(true);
    try {
      const response =
        mode === 'register'
          ? await api.register({
              phone: normalizedPhone,
              password,
              invitationCode: trimmedInvitationCode,
            })
          : await api.login({ phone: normalizedPhone, password });

      setAuthToken(response.token);
      await onSuccess(response.user, response.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      data-auth-panel="true"
      className="bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-8 shadow-sm max-w-md w-full mx-auto"
    >
      <div className="flex flex-col items-center text-center mb-5 sm:mb-6">
        <div className="w-12 h-12 rounded-2xl bg-[#6B1A1E] flex items-center justify-center mb-3">
          <KalaKartLotusLogo className="w-8 h-8" />
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1F1614] text-balance">
          {title ?? (mode === 'login' ? 'Sign in to KalaKart' : 'Create your KalaKart account')}
        </h2>
        <p className="text-xs sm:text-sm text-[#76615A] mt-1">
          {subtitle ??
            (mode === 'login'
              ? 'Sign in with your Indian mobile number and password.'
              : 'Register with your +91 mobile number and password.')}
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3E9DC] rounded-xl mb-5 sm:mb-6">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            mode === 'login'
              ? 'bg-white text-[#6B1A1E] shadow-xs'
              : 'text-[#76615A] hover:text-[#1F1614]'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError(null);
            if (!invitationCode.trim()) {
              setInvitationCode(DEFAULT_INVITATION_CODE);
            }
          }}
          className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            mode === 'register'
              ? 'bg-white text-[#6B1A1E] shadow-xs'
              : 'text-[#76615A] hover:text-[#1F1614]'
          }`}
        >
          Register
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-xs sm:text-sm text-[#8A1C1C] leading-relaxed"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="auth-phone"
            className="block text-xs font-semibold text-[#5A423B] mb-1.5"
          >
            Phone Number
          </label>
          <div className="flex items-stretch rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] focus-within:ring-2 focus-within:ring-[#6B1A1E]/25 focus-within:border-[#6B1A1E] overflow-hidden">
            <div className="flex items-center gap-1.5 px-3 bg-[#F3E9DC] border-r border-[#DFD0C0] text-xs sm:text-sm font-semibold text-[#5A423B] shrink-0 tabular-nums select-none">
              <Phone className="w-3.5 h-3.5 text-[#6B1A1E]" />
              <span>+91</span>
            </div>
            <input
              id="auth-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              required
              maxLength={20}
              value={phoneDigits}
              onChange={(e) => handlePhoneChange(e.target.value)}
              placeholder="9876543210"
              className="w-full min-h-[46px] px-3.5 bg-transparent text-sm sm:text-base text-[#1F1614] tabular-nums focus:outline-none"
            />
          </div>
          <p className="mt-1 text-[11px] text-[#76615A]">
            Enter your 10-digit Indian phone number (starts with 6, 7, 8, or 9).
          </p>
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-xs font-semibold text-[#5A423B] mb-1.5"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#8C746C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
              className="w-full min-h-[46px] pl-10 pr-12 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm sm:text-base text-[#1F1614] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#76615A] hover:text-[#1F1614] rounded-lg"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-invitation-code"
              className="block text-xs font-semibold text-[#5A423B] mb-1.5"
            >
              Invitation Code
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#8C746C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-invitation-code"
                type="text"
                required
                maxLength={32}
                value={invitationCode}
                onChange={(e) => setInvitationCode(e.target.value)}
                placeholder={DEFAULT_INVITATION_CODE}
                className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm sm:text-base text-[#1F1614] tracking-wide focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
              />
            </div>
            <p className="mt-1 text-[11px] text-[#76615A]">
              Required invitation code for account registration.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || firebaseLoading}
          className="w-full min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center"
        >
          {loading
            ? mode === 'login'
              ? 'Signing in...'
              : 'Creating account...'
            : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
        </button>

        <div className="relative py-1 flex items-center">
          <div className="flex-1 border-t border-[#E7DACB]" />
          <span className="px-3 text-[11px] uppercase tracking-wider text-[#8C746C] font-medium">
            or
          </span>
          <div className="flex-1 border-t border-[#E7DACB]" />
        </div>

        <button
          type="button"
          disabled={loading || firebaseLoading}
          onClick={handleFirebaseAuth}
          className="w-full min-h-[46px] rounded-xl border border-[#DFD0C0] bg-[#FAF4EC] hover:bg-[#F3E9DC] disabled:opacity-60 text-[#1F1614] font-semibold text-sm transition-colors flex items-center justify-center gap-2"
        >
          <span>
            {firebaseLoading
              ? 'Connecting Firebase...'
              : mode === 'login'
                ? 'Continue with Google (Firebase)'
                : 'Register with Google (Firebase)'}
          </span>
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="w-full min-h-[44px] rounded-xl border border-[#E2D5C6] text-sm font-medium text-[#5A423B] hover:bg-[#F7F0E6] transition-colors"
          >
            Continue browsing as guest
          </button>
        )}
      </form>
    </div>
  );
}
