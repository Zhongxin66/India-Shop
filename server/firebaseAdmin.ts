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
  createdAt: string;
}

interface FirestoreRestValue {
  stringValue?: string;
  timestampValue?: string;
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

    return {
      uid: firebaseUid,
      displayName: readStringField(fields, 'displayName'),
      email: readStringField(fields, 'email'),
      phone: readStringField(fields, 'phone'),
      linkedAccountId: readStringField(fields, 'linkedAccountId'),
      defaultPaymentMethod: readStringField(fields, 'defaultPaymentMethod'),
      createdAt: readTimestampField(fields, 'createdAt'),
    };
  } catch {
    return null;
  }
}
