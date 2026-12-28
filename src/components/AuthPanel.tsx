import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Phone, User as UserIcon } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { syncUserProfileToFirestore } from '../lib/firestoreSync';
import { useLanguage } from '../lib/i18n';
import { isSyntheticPhoneEmail, phoneToSyntheticEmail } from '../shared/firebasePhoneAuth';
import { extractIndianMobileDigits, normalizeIndianPhone } from '../shared/phone';
import type { User } from '../types';
import { KalaKartLotusLogo } from './ArtisanalArtwork';
import { useFirebase } from './FirebaseProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';

const REQUIRED_INVITATION_CODE = 'INF541';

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
  const { t } = useLanguage();
  const {
    signInWithGoogle,
    registerWithPhoneCredentials,
    signInWithPhoneCredentials,
  } = useFirebase();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [password, setPassword] = useState('');
  const [invitationCode, setInvitationCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  function handlePhoneChange(rawValue: string) {
    setPhoneDigits(extractIndianMobileDigits(rawValue));
  }

  async function handleGoogleAuth() {
    setError(null);
    setInfoNotice(null);

    const trimmedInvitationCode = invitationCode.trim();
    if (mode === 'register' && trimmedInvitationCode !== REQUIRED_INVITATION_CODE) {
      setError('Invalid invitation code. Please enter a valid invitation code to register.');
      return;
    }

    const rawPhone = extractIndianMobileDigits(phoneDigits);
    const optionalPhone = rawPhone ? normalizeIndianPhone(rawPhone) : null;
    if (rawPhone && !optionalPhone) {
      setError(
        'Optional mobile number must be a valid 10-digit Indian number (starting with 6, 7, 8, or 9).'
      );
      return;
    }

    setGoogleLoading(true);
    try {
      if (mode === 'register') {
        await api.checkRegistrationAllowed({
          ...(optionalPhone ? { phone: optionalPhone } : {}),
        });
      }

      const fbUser = await signInWithGoogle();
      if (!fbUser) {
        return;
      }
      if (!fbUser.emailVerified) {
        setError('Your Google account email must be verified to continue.');
        return;
      }

      const idToken = await fbUser.getIdToken();
      const response = await api.loginWithFirebase({
        idToken,
        mode,
        ...(mode === 'register' ? { invitationCode: trimmedInvitationCode } : {}),
        ...(optionalPhone ? { phone: optionalPhone } : {}),
      });

      const resolvedUser: User = {
        ...response.user,
        email: response.user.email || fbUser.email || '',
      };

      setAuthToken(response.token);
      await syncUserProfileToFirestore(fbUser.uid, resolvedUser, {
        loginMethod: 'google',
        invitationCode: mode === 'register' ? trimmedInvitationCode : undefined,
        email: resolvedUser.email,
      }).catch(() => {});

      await onSuccess(resolvedUser, response.token);
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 404 && mode === 'login') {
        setMode('register');
        setInfoNotice(
          'New Google account detected. Please enter your invitation code below and click Register with Google to create your account.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    const trimmedName = name.trim();
    if (mode === 'register' && (trimmedName.length < 2 || trimmedName.length > 80)) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }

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
    if (mode === 'register' && trimmedInvitationCode !== REQUIRED_INVITATION_CODE) {
      setError('Invalid invitation code. Please enter a valid invitation code to register.');
      return;
    }

    const syntheticEmail = phoneToSyntheticEmail(normalizedPhone);
    if (!syntheticEmail) {
      setError(
        'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).'
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        await api.checkRegistrationAllowed({ phone: normalizedPhone });

        const fbUser = await registerWithPhoneCredentials(
          syntheticEmail,
          password,
          trimmedName
        );

        let response;
        try {
          const idToken = await fbUser.getIdToken();
          response = await api.loginWithFirebase({
            idToken,
            mode: 'register',
            invitationCode: trimmedInvitationCode,
            phone: normalizedPhone,
            name: trimmedName,
          });
        } catch (linkErr) {
          // Avoid leaving an unlinked orphan account if backend registration fails
          await fbUser.delete().catch(() => {});
          throw linkErr;
        }

        const resolvedUser: User = {
          ...response.user,
          email: isSyntheticPhoneEmail(response.user.email) ? '' : response.user.email,
          phone: response.user.phone || normalizedPhone,
        };

        setAuthToken(response.token);
        try {
          await syncUserProfileToFirestore(fbUser.uid, resolvedUser, {
            loginMethod: 'phone_linked',
            invitationCode: trimmedInvitationCode,
            email: '',
          });
        } catch (syncErr) {
          console.error('Failed to persist phone profile to Firestore:', syncErr);
          throw new Error(
            'Your account was created, but cloud profile sync failed. Please check your connection and try signing in again.'
          );
        }

        await onSuccess(resolvedUser, response.token);
        return;
      }

      // Login mode: authenticate directly against Firebase Auth first
      let fbUser;
      try {
        fbUser = await signInWithPhoneCredentials(syntheticEmail, password);
      } catch (fbErr) {
        const code = (fbErr as { code?: string })?.code ?? '';
        if (code === 'auth/operation-not-allowed') {
          setError(
            'Permanent phone login requires enabling "Email/Password" in Firebase Console (Authentication → Sign-in method).'
          );
          return;
        }
        if (
          code === 'auth/user-not-found' ||
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password'
        ) {
          // Seamless fallback & cloud migration for legacy accounts saved only in local cache
          try {
            const legacyResponse = await api.login({ phone: normalizedPhone, password });
            let activeToken = legacyResponse.token;
            let activeUser: User = {
              ...legacyResponse.user,
              email: isSyntheticPhoneEmail(legacyResponse.user.email)
                ? ''
                : legacyResponse.user.email,
              phone: legacyResponse.user.phone || normalizedPhone,
            };

            try {
              const migratedFbUser = await registerWithPhoneCredentials(
                syntheticEmail,
                password,
                activeUser.name
              );
              const idToken = await migratedFbUser.getIdToken();
              const linked = await api.loginWithFirebase({
                idToken,
                mode: 'register',
                invitationCode: REQUIRED_INVITATION_CODE,
                phone: normalizedPhone,
                name: activeUser.name,
              });
              activeToken = linked.token;
              activeUser = {
                ...linked.user,
                email: isSyntheticPhoneEmail(linked.user.email) ? '' : linked.user.email,
                phone: linked.user.phone || normalizedPhone,
              };
              await syncUserProfileToFirestore(migratedFbUser.uid, activeUser, {
                loginMethod: 'phone_linked',
                email: '',
              });
            } catch (migrateErr) {
              console.warn('Legacy account cloud migration deferred:', migrateErr);
            }

            setAuthToken(activeToken);
            await onSuccess(activeUser, activeToken);
            return;
          } catch {
            setError('Invalid phone number or password.');
            return;
          }
        }
        throw fbErr;
      }

      const idToken = await fbUser.getIdToken();
      const response = await api.loginWithFirebase({
        idToken,
        mode: 'login',
        phone: normalizedPhone,
      });

      const resolvedUser: User = {
        ...response.user,
        email: isSyntheticPhoneEmail(response.user.email) ? '' : response.user.email,
        phone: response.user.phone || normalizedPhone,
      };

      setAuthToken(response.token);
      try {
        await syncUserProfileToFirestore(fbUser.uid, resolvedUser, {
          loginMethod: 'phone_linked',
          email: '',
        });
      } catch (syncErr) {
        console.error('Failed to sync phone profile on login:', syncErr);
      }

      await onSuccess(resolvedUser, response.token);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Permanent phone registration requires enabling "Email/Password" in Firebase Console (Authentication → Sign-in method).'
        );
      } else if (code === 'auth/email-already-in-use') {
        setError('This phone number is already registered. Please sign in instead.');
      } else if (code === 'auth/weak-password') {
        setError('Password must be at least 6 characters long.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many attempts. Please wait a moment and try again.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network error. Please check your internet connection and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      data-auth-panel="true"
      className="bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-8 shadow-sm max-w-md w-full mx-auto"
    >
      <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
        <LanguageSwitcher variant="surface" />
        <ThemeToggle variant="surface" />
      </div>

      <div className="flex flex-col items-center text-center mb-5 sm:mb-6">
        <div className="w-12 h-12 rounded-2xl bg-[#6B1A1E] flex items-center justify-center mb-3">
          <KalaKartLotusLogo className="w-8 h-8" />
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1F1614] text-balance">
          {title ?? (mode === 'login' ? t.signInTitle : t.registerTitle)}
        </h2>
        <p className="text-xs sm:text-sm text-[#76615A] mt-1">
          {subtitle ??
            (mode === 'login' ? t.signInSubtitle : t.registerSubtitle)}
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3E9DC] rounded-xl mb-5 sm:mb-6">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
            setInfoNotice(null);
          }}
          className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            mode === 'login'
              ? 'bg-white text-[#6B1A1E] shadow-xs'
              : 'text-[#76615A] hover:text-[#1F1614]'
          }`}
        >
          {t.signIn}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError(null);
            setInfoNotice(null);
          }}
          className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
            mode === 'register'
              ? 'bg-white text-[#6B1A1E] shadow-xs'
              : 'text-[#76615A] hover:text-[#1F1614]'
          }`}
        >
          {t.registerTab}
        </button>
      </div>

      {infoNotice && (
        <div
          role="status"
          className="mb-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-xs sm:text-sm text-[#92400E] leading-relaxed"
        >
          {infoNotice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-xs sm:text-sm text-[#8A1C1C] leading-relaxed"
        >
          {error}
        </div>
      )}

      {/* Firebase Google Authentication for Permanent Cloud Persistence */}
      <div className="space-y-3 mb-5">
        <button
          type="button"
          onClick={handleGoogleAuth}
          disabled={googleLoading || loading}
          className="w-full min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] hover:bg-[#F5ECE2] disabled:opacity-60 text-sm font-semibold text-[#1F1614] flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap"
        >
          <svg
            className="w-4 h-4 shrink-0"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
            />
            <path
              fill="#34A853"
              d="M3.5 7.4l3.2 2.3C7.6 7.5 9.6 6 12 6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
            />
            <path
              fill="#FBBC05"
              d="M12 21.6c2.6 0 4.9-.9 6.5-2.4l-3-2.5c-.8.6-1.9 1-3.5 1-3.2 0-5.4-2.1-6-5l-3.3 2.5C4.3 18.8 7.9 21.6 12 21.6z"
            />
            <path
              fill="#4285F4"
              d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2 3.1l3 2.5c1.8-1.6 2.7-4.1 2.7-7.9z"
            />
          </svg>
          <span>
            {googleLoading
              ? t.connectingGoogle
              : mode === 'register'
                ? t.registerWithGoogle
                : t.continueWithGoogle}
          </span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-[#EAE0D5]" />
          <span className="px-3 text-[11px] font-medium text-[#8C746C] uppercase tracking-wider">
            {t.orUseMobileNumber}
          </span>
          <div className="flex-1 border-t border-[#EAE0D5]" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-name"
              className="block text-xs font-semibold text-[#5A423B] mb-1.5"
            >
              {t.fullNameLabel}
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-[#8C746C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.fullNamePlaceholder}
                className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm sm:text-base text-[#1F1614] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
              />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="auth-phone"
            className="block text-xs font-semibold text-[#5A423B] mb-1.5"
          >
            {t.phoneNumber}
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
            {t.mobileHint}
          </p>
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-xs font-semibold text-[#5A423B] mb-1.5"
          >
            {t.passwordLabel}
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
              placeholder={mode === 'register' ? t.passwordPlaceholderRegister : t.passwordPlaceholderLogin}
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
              {t.invitationCodeLabel}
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
                placeholder={t.invitationCodePlaceholder}
                className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm sm:text-base text-[#1F1614] tracking-wide focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
              />
            </div>
            <p className="mt-1 text-[11px] text-[#76615A]">
              {t.invitationCodeHint}
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="w-full min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center"
        >
          {loading
            ? mode === 'login'
              ? t.signingIn
              : t.creatingAccount
            : mode === 'login'
              ? t.signIn
              : t.createAccountBtn}
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="w-full min-h-[44px] rounded-xl border border-[#E2D5C6] text-sm font-medium text-[#5A423B] hover:bg-[#F7F0E6] transition-colors"
          >
            {t.continueAsGuest}
          </button>
        )}
      </form>
    </div>
  );
}
