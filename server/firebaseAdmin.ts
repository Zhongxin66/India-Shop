import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

const adminAuth = getAuth(adminApp);

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  return adminAuth.verifyIdToken(idToken);
}

export interface FirestoreUserProfileSnapshot {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  linkedAccountId: string;
  defaultPaymentMethod: string;
  vipLevel: string;
  creditScore: number;
  balance: number;
  accountStatus: 'active' | 'frozen';
  orderOutcomeMode: 'win' | 'lose';
  createdAt: string;
}

interface FirestoreRestValue {
  stringValue?: string;
  timestampValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
}

function readStringField(
  fields: Record<string, FirestoreRestValue> | undefined,
  key: string
): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' ? val.trim() : '';
}

function readTimestampField(
  fields: Record<string, FirestoreRestValue> | undefined,
  key: string
): string {
  const val = fields?.[key]?.timestampValue;
  return typeof val === 'string' ? val.trim() : '';
}

function readNumberField(
  fields: Record<string, FirestoreRestValue> | undefined,
  key: string,
  fallback: number
): number {
  const field = fields?.[key];
  if (!field) return fallback;
  if (typeof field.doubleValue === 'number' && Number.isFinite(field.doubleValue)) {
    return field.doubleValue;
  }
  if (field.integerValue !== undefined) {
    const parsed = Number(field.integerValue);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Fetches the authenticated user's own Firestore profile using their verified
 * Firebase ID token so Firestore Security Rules remain strictly enforced and
 * no IAM / service-account credentials are required.
 */
export async function fetchUserCloudProfileWithIdToken(
  idToken: string,
  firebaseUid: string
): Promise<FirestoreUserProfileSnapshot | null> {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  if (!projectId || !firebaseUid) return null;

  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/${encodeURIComponent(databaseId)}` +
    `/documents/users/${encodeURIComponent(firebaseUid)}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      signal: AbortSignal.timeout(4000),
    });

    if (!response.ok) {
      return null;
    }

    const docData = (await response.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    const fields = docData.fields;
    if (!fields) return null;

    const docUid = readStringField(fields, 'uid');
    if (docUid && docUid !== firebaseUid) {
      return null;
    }

    const vipRaw = readStringField(fields, 'vipLevel');
    const vipLevel = /^VIP [1-5]$/.test(vipRaw) ? vipRaw : 'VIP 1';
    const creditScore = Math.max(
      0,
      Math.min(1000, Math.round(readNumberField(fields, 'creditScore', 100)))
    );
    const rawBalance = Math.round(readNumberField(fields, 'balance', 0) * 100) / 100;
    const balance = Math.max(-10000000, Math.min(10000000, rawBalance));
    const statusRaw = readStringField(fields, 'accountStatus');
    const accountStatus = statusRaw === 'frozen' ? 'frozen' : 'active';
    const outcomeRaw = readStringField(fields, 'orderOutcomeMode');
    const orderOutcomeMode = outcomeRaw === 'lose' ? 'lose' : 'win';

    return {
      uid: firebaseUid,
      displayName: readStringField(fields, 'displayName'),
      email: readStringField(fields, 'email'),
      phone: readStringField(fields, 'phone'),
      linkedAccountId: readStringField(fields, 'linkedAccountId'),
      defaultPaymentMethod: readStringField(fields, 'defaultPaymentMethod'),
      vipLevel,
      creditScore,
      balance,
      accountStatus,
      orderOutcomeMode,
      createdAt: readTimestampField(fields, 'createdAt'),
    };
  } catch {
    return null;
  }
}
