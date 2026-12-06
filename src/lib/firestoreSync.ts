import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseBlueprint from '../../firebase-blueprint.json';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Address, CartItem, Order, User, WishlistEntry } from '../types';

const ID_PATTERN = new RegExp(
  firebaseBlueprint.entities.UserCloudProfile.properties.uid.pattern
);

const ALLOWED_PAYMENT_METHODS = new Set<string>(
  firebaseBlueprint.entities.UserCloudProfile.properties.defaultPaymentMethod.enum
);

const ALLOWED_ORDER_STATUSES = new Set<string>(
  firebaseBlueprint.entities.CloudOrder.properties.status.enum
);

function boundText(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (value ?? '').trim();
  const resolved = trimmed.length > 0 ? trimmed : fallback;
  return resolved.slice(0, maxLen);
}

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length > 0 && ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return 'item_1';
}

function resolvePaymentMethod(method: string | undefined): string {
  if (method && ALLOWED_PAYMENT_METHODS.has(method)) {
    return method;
  }
  return 'UPI (Google Pay)';
}

function resolveOrderStatus(status: string | undefined): string {
  if (status && ALLOWED_ORDER_STATUSES.has(status)) {
    return status;
  }
  return 'Order Placed';
}

export async function syncUserProfileToFirestore(
  uid: string,
  user: User,
  options?: {
    loginMethod?: 'google' | 'phone_linked';
    invitationCode?: string;
    email?: string;
  }
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const profileProps = firebaseBlueprint.entities.UserCloudProfile.properties;

  const resolvedEmail = boundText(
    options?.email ?? user.email,
    profileProps.email.maxLength,
    ''
  );
  const resolvedLoginMethod = options?.loginMethod ?? 'phone_linked';
  const resolvedInvitationCode = boundText(
    options?.invitationCode,
    profileProps.invitationCode.maxLength,
    ''
  );

  const basePayload = {
    uid: safeUid,
    displayName: boundText(user.name, profileProps.displayName.maxLength, 'KalaKart Member'),
    phone: boundText(user.phone, profileProps.phone.maxLength, ''),
    loginMethod: resolvedLoginMethod,
    linkedAccountId: boundText(user.id, profileProps.linkedAccountId.maxLength, ''),
    defaultPaymentMethod: resolvePaymentMethod(user.defaultPaymentMethod),
    ...(resolvedEmail ? { email: resolvedEmail } : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...basePayload,
        ...(resolvedInvitationCode ? { invitationCode: resolvedInvitationCode } : {}),
        lastLoginAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: basePayload.displayName,
        phone: basePayload.phone,
        loginMethod: basePayload.loginMethod,
        linkedAccountId: basePayload.linkedAccountId,
        defaultPaymentMethod: basePayload.defaultPaymentMethod,
        ...(resolvedEmail ? { email: resolvedEmail } : {}),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAddressToFirestore(
  uid: string,
  address: Address
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeAddressId = sanitizeDocId(address.id);
  const path = `users/${safeUid}/addresses/${safeAddressId}`;
  const ref = doc(db, 'users', safeUid, 'addresses', safeAddressId);
  const addrProps = firebaseBlueprint.entities.SavedAddress.properties;

  const payload = {
    ownerId: safeUid,
    label: boundText(address.label, addrProps.label.maxLength, 'Home'),
    recipientName: boundText(
      address.recipientName,
      addrProps.recipientName.maxLength,
      'Recipient'
    ),
    street: boundText(address.street, addrProps.street.maxLength, 'Address'),
    city: boundText(address.city, addrProps.city.maxLength, 'India'),
    postalCode: boundText(address.postalCode, addrProps.postalCode.maxLength, '000000'),
    phone: boundText(address.phone, addrProps.phone.maxLength, ''),
    isDefault: Boolean(address.isDefault),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        label: payload.label,
        recipientName: payload.recipientName,
        street: payload.street,
        city: payload.city,
        postalCode: payload.postalCode,
        phone: payload.phone,
        isDefault: payload.isDefault,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAddressFromFirestore(
  uid: string,
  addressId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeAddressId = sanitizeDocId(addressId);
  const path = `users/${safeUid}/addresses/${safeAddressId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'addresses', safeAddressId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncWishlistItemToFirestore(
  uid: string,
  productId: string,
  wishlisted: boolean
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeProductId = sanitizeDocId(productId);
  const path = `users/${safeUid}/wishlist/${safeProductId}`;
  const ref = doc(db, 'users', safeUid, 'wishlist', safeProductId);

  try {
    if (wishlisted) {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: safeUid,
          productId: safeProductId,
          createdAt: serverTimestamp(),
        });
      }
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      wishlisted ? OperationType.WRITE : OperationType.DELETE,
      path
    );
  }
}

export async function syncCartItemToFirestore(
  uid: string,
  productId: string,
  quantity: number
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeProductId = sanitizeDocId(productId);
  const path = `users/${safeUid}/cart/${safeProductId}`;
  const ref = doc(db, 'users', safeUid, 'cart', safeProductId);

  try {
    if (quantity <= 0) {
      await deleteDoc(ref);
      return;
    }

    const boundedQty = Math.max(1, Math.min(50, Math.round(quantity)));
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: safeUid,
        productId: safeProductId,
        quantity: boundedQty,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        quantity: boundedQty,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      quantity <= 0 ? OperationType.DELETE : OperationType.WRITE,
      path
    );
  }
}

export async function syncOrderToFirestore(uid: string, order: Order): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeOrderId = sanitizeDocId(order.id);
  const path = `users/${safeUid}/orders/${safeOrderId}`;
  const ref = doc(db, 'users', safeUid, 'orders', safeOrderId);
  const orderProps = firebaseBlueprint.entities.CloudOrder.properties;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
      await setDoc(ref, {
        ownerId: safeUid,
        orderNumber: boundText(order.id, orderProps.orderNumber.maxLength, safeOrderId),
        status: 'Order Placed',
        subtotal: Math.max(0, Number(order.subtotal) || 0),
        shipping: Math.max(0, Number(order.shipping) || 0),
        total: Math.max(0, Number(order.total) || 0),
        paymentMethod: resolvePaymentMethod(order.paymentMethod),
        shippingName: boundText(order.shippingName, orderProps.shippingName.maxLength, 'Customer'),
        shippingAddress: boundText(
          order.shippingAddress,
          orderProps.shippingAddress.maxLength,
          'India'
        ),
        courierName: boundText(
          order.courierName,
          orderProps.courierName.maxLength,
          'Delhivery Artisan Express'
        ),
        trackingCode: boundText(
          order.trackingCode,
          orderProps.trackingCode.maxLength,
          safeOrderId
        ),
        expectedDelivery: boundText(
          order.expectedDelivery,
          orderProps.expectedDelivery.maxLength,
          '5-7 days'
        ),
        itemCount: Math.max(1, Math.min(100, Math.round(totalItems || 1))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const nextStatus = resolveOrderStatus(order.status);
      await updateDoc(ref, {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAccountSnapshotToFirestore(
  uid: string,
  data: {
    user: User;
    addresses: Address[];
    wishlist: WishlistEntry[];
    cart: CartItem[];
    orders: Order[];
  }
): Promise<void> {
  await syncUserProfileToFirestore(uid, data.user);
  for (const addr of data.addresses) {
    await syncAddressToFirestore(uid, addr);
  }
  for (const entry of data.wishlist) {
    await syncWishlistItemToFirestore(uid, entry.productId, true);
  }
  for (const item of data.cart) {
    await syncCartItemToFirestore(uid, item.productId, item.quantity);
  }
  for (const order of data.orders) {
    await syncOrderToFirestore(uid, order);
  }
}

export async function loadUserCloudSnapshot(uid: string): Promise<{
  addresses: Address[];
  wishlist: WishlistEntry[];
  cart: CartItem[];
  orders: Order[];
}> {
  const safeUid = sanitizeDocId(uid);

  const [addrSnap, wishSnap, cartSnap, orderSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'users', safeUid, 'addresses'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    ).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/addresses`);
    }),
    getDocs(
      query(
        collection(db, 'users', safeUid, 'wishlist'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    ).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/wishlist`);
    }),
    getDocs(
      query(
        collection(db, 'users', safeUid, 'cart'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    ).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/cart`);
    }),
    getDocs(
      query(
        collection(db, 'users', safeUid, 'orders'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    ).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/orders`);
    }),
  ]);

  const addresses: Address[] = addrSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      label: typeof data.label === 'string' ? data.label : 'Home',
      recipientName: typeof data.recipientName === 'string' ? data.recipientName : 'Customer',
      street: typeof data.street === 'string' ? data.street : '',
      city: typeof data.city === 'string' ? data.city : '',
      postalCode: typeof data.postalCode === 'string' ? data.postalCode : '',
      phone: typeof data.phone === 'string' ? data.phone : '',
      isDefault: Boolean(data.isDefault),
    };
  });

  const wishlist: WishlistEntry[] = wishSnap.docs.map((d) => {
    const data = d.data();
    const createdAtTs = data.createdAt as { toDate?: () => Date } | undefined;
    const createdAt =
      createdAtTs && typeof createdAtTs.toDate === 'function'
        ? createdAtTs.toDate().toISOString()
        : new Date().toISOString();
    return {
      productId: typeof data.productId === 'string' ? data.productId : d.id,
      createdAt,
    };
  });

  const cart: CartItem[] = cartSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        productId: typeof data.productId === 'string' ? data.productId : d.id,
        quantity: typeof data.quantity === 'number' && data.quantity > 0 ? data.quantity : 1,
      };
    })
    .filter((item) => item.quantity > 0);

  const orders: Order[] = orderSnap.docs.map((d) => {
    const data = d.data();
    const createdAtTs = data.createdAt as { toDate?: () => Date } | undefined;
    const createdAt =
      createdAtTs && typeof createdAtTs.toDate === 'function'
        ? createdAtTs.toDate().toISOString()
        : new Date().toISOString();
    return {
      id: typeof data.orderNumber === 'string' ? data.orderNumber : d.id,
      status: resolveOrderStatus(typeof data.status === 'string' ? data.status : undefined) as Order['status'],
      subtotal: typeof data.subtotal === 'number' ? data.subtotal : 0,
      shipping: typeof data.shipping === 'number' ? data.shipping : 0,
      total: typeof data.total === 'number' ? data.total : 0,
      paymentMethod:
        typeof data.paymentMethod === 'string' ? data.paymentMethod : 'UPI (Google Pay)',
      shippingName: typeof data.shippingName === 'string' ? data.shippingName : 'Customer',
      shippingAddress: typeof data.shippingAddress === 'string' ? data.shippingAddress : 'India',
      courierName:
        typeof data.courierName === 'string' ? data.courierName : 'Delhivery Artisan Express',
      trackingCode: typeof data.trackingCode === 'string' ? data.trackingCode : d.id,
      expectedDelivery:
        typeof data.expectedDelivery === 'string' ? data.expectedDelivery : '5-7 days',
      createdAt,
      items: [],
    };
  });

  return { addresses, wishlist, cart, orders };
}

export function subscribeUserCloudActivity(
  uid: string,
  onSyncCount?: (counts: {
    addresses: number;
    wishlist: number;
    orders: number;
  }) => void
): () => void {
  const safeUid = sanitizeDocId(uid);
  const counts = { addresses: 0, wishlist: 0, orders: 0 };

  const addressesPath = `users/${safeUid}/addresses`;
  const wishlistPath = `users/${safeUid}/wishlist`;
  const ordersPath = `users/${safeUid}/orders`;

  const unsubAddresses = onSnapshot(
    query(collection(db, 'users', safeUid, 'addresses'), where('ownerId', '==', safeUid)),
    (snap) => {
      counts.addresses = snap.size;
      onSyncCount?.({ ...counts });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, addressesPath);
    }
  );

  const unsubWishlist = onSnapshot(
    query(collection(db, 'users', safeUid, 'wishlist'), where('ownerId', '==', safeUid)),
    (snap) => {
      counts.wishlist = snap.size;
      onSyncCount?.({ ...counts });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, wishlistPath);
    }
  );

  const unsubOrders = onSnapshot(
    query(collection(db, 'users', safeUid, 'orders'), where('ownerId', '==', safeUid)),
    (snap) => {
      counts.orders = snap.size;
      onSyncCount?.({ ...counts });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, ordersPath);
    }
  );

  return () => {
    unsubAddresses();
    unsubWishlist();
    unsubOrders();
  };
}
