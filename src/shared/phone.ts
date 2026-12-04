const INDIA_TEN_DIGIT_REGEX = /^[6-9]\d{9}$/;

/**
 * Extracts up to 10 Indian national mobile digits from arbitrary user input
 * (handles pasted +91, 91, 0 prefixes, spaces, hyphens, and parentheses).
 */
export function extractIndianMobileDigits(input: string): string {
  const trimmed = input.trim();
  const withoutPlus91 = trimmed.startsWith('+91') ? trimmed.slice(3) : trimmed;
  const digits = withoutPlus91.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

/**
 * Normalizes an Indian mobile number into canonical E.164 format (+91XXXXXXXXXX),
 * or returns null if it is not a valid 10-digit Indian mobile number starting with 6-9.
 */
export function normalizeIndianPhone(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, '');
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

  if (!INDIA_TEN_DIGIT_REGEX.test(national)) {
    return null;
  }

  return `+91${national}`;
}

/**
 * Formats canonical +91XXXXXXXXXX (or 10-digit string) as "+91 XXXXX XXXXX" for display.
 */
export function formatIndianPhoneDisplay(phone: string | undefined | null): string {
  if (!phone) return '';
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return phone;
  const national = normalized.slice(3);
  return `+91 ${national.slice(0, 5)} ${national.slice(5)}`;
}
