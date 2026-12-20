export const PHONE_AUTH_EMAIL_DOMAIN = 'phone.kalakart.app';

const SYNTHETIC_PHONE_EMAIL_REGEX = /^phone([6-9]\d{9})@phone\.kalakart\.app$/i;

/**
 * Converts a normalized Indian phone number (+91XXXXXXXXXX or 10 digits)
 * into a deterministic synthetic email address for Firebase Email/Password Auth.
 * This email is never displayed to users and never verified as a real inbox.
 */
export function phoneToSyntheticEmail(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  let national = '';
  if (digits.length === 10) {
    national = digits;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    national = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    national = digits.slice(2);
  } else {
    return null;
  }
  if (!/^[6-9]\d{9}$/.test(national)) {
    return null;
  }
  return `phone${national}@${PHONE_AUTH_EMAIL_DOMAIN}`;
}

/**
 * Returns true if the given email is a synthetic phone-auth email used
 * internally by Firebase Email/Password Auth.
 */
export function isSyntheticPhoneEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  return SYNTHETIC_PHONE_EMAIL_REGEX.test(email.trim());
}

/**
 * Extracts the canonical +91XXXXXXXXXX phone number from a synthetic phone-auth email,
 * or returns null if the email does not match the strict synthetic format.
 */
export function syntheticEmailToPhone(email: string | null | undefined): string | null {
  if (typeof email !== 'string') return null;
  const match = SYNTHETIC_PHONE_EMAIL_REGEX.exec(email.trim());
  if (!match) return null;
  return `+91${match[1]}`;
}

/**
 * Returns true if a Firebase user is allowed to authenticate against the storefront:
 * either a verified Google/email account OR a password-provider synthetic phone account.
 */
export function isValidStorefrontFirebaseAccount(params: {
  email?: string | null;
  emailVerified?: boolean;
  signInProvider?: string | null;
}): boolean {
  if (params.emailVerified === true) {
    return true;
  }
  if (params.signInProvider === 'password' && isSyntheticPhoneEmail(params.email)) {
    return true;
  }
  return false;
}

/**
 * Checks whether a client-side Firebase User object is a valid storefront account.
 * For client SDK User objects, providerData contains 'password' for phone+password accounts.
 */
export function isValidClientFirebaseUser(
  user: {
    email?: string | null;
    emailVerified?: boolean;
    providerData?: Array<{ providerId?: string | null }>;
  } | null | undefined
): boolean {
  if (!user) return false;
  if (user.emailVerified === true) return true;
  const hasPasswordProvider = Array.isArray(user.providerData)
    ? user.providerData.some((p) => p?.providerId === 'password')
    : false;
  return hasPasswordProvider && isSyntheticPhoneEmail(user.email);
}
