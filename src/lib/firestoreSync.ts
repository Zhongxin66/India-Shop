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
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { CategoryId, Product, SvgArtKey } from '../shared/catalog';
import type { CommissionPackageId } from '../shared/commission';
import { isSyntheticPhoneEmail } from '../shared/firebasePhoneAuth';
import type {
  Address,
  AdminUserRecord,
  CartItem,
  ConfirmedOrderRecord,
  Order,
  TrackingPointPhoto,
  User,
  WishlistEntry,
} from '../types';

const ADMIN_GOOGLE_EMAIL = 'longliza199@gmail.com';

function isVerifiedAdminSession(): boolean {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    return false;
  }
  return (current.email ?? '').trim().toLowerCase() === ADMIN_GOOGLE_EMAIL;
}

const ID_PATTERN = new RegExp(
  firebaseBlueprint.entities.UserCloudProfile.properties.uid.pattern
);

const ALLOWED_PAYMENT_METHODS = new Set<string>(
  firebaseBlueprint.entities.UserCloudProfile.properties.defaultPaymentMethod.enum
);

const ALLOWED_ORDER_STATUSES = new Set<string>(
  firebaseBlueprint.entities.CloudOrder.properties.status.enum
);

const ALLOWED_VIP_LEVELS = new Set<string>(
  firebaseBlueprint.entities.UserCloudProfile.properties.vipLevel.enum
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

function resolveVipLevel(vipLevel: string | undefined): string {
  if (vipLevel && ALLOWED_VIP_LEVELS.has(vipLevel)) {
    return vipLevel;
  }
  return 'VIP 1';
}

function toIsoTimestamp(value: unknown, fallback?: string): string {
  const ts = value as { toDate?: () => Date } | undefined;
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return fallback ?? new Date().toISOString();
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
  if (!isVerifiedAdminSession()) {
    return;
  }
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const profileProps = firebaseBlueprint.entities.UserCloudProfile.properties;

  const candidateEmail = boundText(
    options?.email ?? user.email,
    profileProps.email.maxLength,
    ''
  );
  const resolvedEmail = isSyntheticPhoneEmail(candidateEmail) ? '' : candidateEmail;
  const resolvedLoginMethod = options?.loginMethod ?? 'google';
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
        vipLevel: 'VIP 1',
        creditScore: 100,
        balance: 0,
        accountStatus: 'active',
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
  if (!isVerifiedAdminSession()) {
    return;
  }
  const safeUid = sanitizeDocId(uid);
  const safeAddressId = sanitizeDocId(address.id);
  const path = `users/${safeUid}/addresses/${safeAddressId}`;
  const ref = doc(db, 'users', safeUid, 'addresses', safeAddressId);
  const addrProps = firebaseBlueprint.entities.SavedAddress.properties;

  const safeDeliveryId = address.deliveryId
    ? boundText(address.deliveryId, addrProps.deliveryId?.maxLength ?? 64, '')
    : '';

  const payload: {
    ownerId: string;
    label: string;
    recipientName: string;
    street: string;
    city: string;
    postalCode: string;
    phone: string;
    isDefault: boolean;
    deliveryId?: string;
  } = {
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

  if (safeDeliveryId) {
    payload.deliveryId = safeDeliveryId;
  }

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      const updatePayload: Record<string, unknown> = {
        label: payload.label,
        recipientName: payload.recipientName,
        street: payload.street,
        city: payload.city,
        postalCode: payload.postalCode,
        phone: payload.phone,
        isDefault: payload.isDefault,
        updatedAt: serverTimestamp(),
      };
      if (safeDeliveryId && !existingData.deliveryId) {
        updatePayload.deliveryId = safeDeliveryId;
      }
      await updateDoc(ref, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAddressFromFirestore(
  uid: string,
  addressId: string
): Promise<void> {
  if (!isVerifiedAdminSession()) {
    return;
  }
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
  if (!isVerifiedAdminSession()) {
    return;
  }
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
  if (!isVerifiedAdminSession()) {
    return;
  }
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

export async function clearCartInFirestore(uid: string): Promise<void> {
  if (!isVerifiedAdminSession()) {
    return;
  }
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/cart`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'cart'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    );
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncOrderToFirestore(uid: string, order: Order): Promise<void> {
  if (!isVerifiedAdminSession()) {
    return;
  }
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
          'Kalakart'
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

export async function syncCommissionHistoryToFirestore(
  uid: string,
  entry: ConfirmedOrderRecord
): Promise<void> {
  if (!isVerifiedAdminSession()) {
    return;
  }
  const safeUid = sanitizeDocId(uid);
  const safeHistoryId = sanitizeDocId(entry.id);
  const path = `users/${safeUid}/commissionHistory/${safeHistoryId}`;
  const ref = doc(db, 'users', safeUid, 'commissionHistory', safeHistoryId);
  const histProps = firebaseBlueprint.entities.CommissionHistoryRecord.properties;

  const leadItem = entry.items[0];
  const extraCount = Math.max(0, entry.items.length - 1);
  const rawSummaryTitle = leadItem
    ? extraCount > 0
      ? `${leadItem.title} + ${extraCount} more`
      : leadItem.title
    : entry.packageTitle;

  const leadImage = boundText(leadItem?.image, histProps.leadImage.maxLength, '');
  const leadSvgKey = boundText(leadItem?.svgKey, histProps.leadSvgKey.maxLength, '');
  const pkgId: CommissionPackageId =
    entry.packageId === 'pkg2' || entry.packageId === 'pkg3' ? entry.packageId : 'pkg1';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const signedCommission = Math.max(
        0,
        Math.min(10000000, Math.round((Number(entry.commissionEarned) || 0) * 100) / 100)
      );
      await setDoc(ref, {
        ownerId: safeUid,
        orderNumber: boundText(entry.id, histProps.orderNumber.maxLength, safeHistoryId),
        packageId: pkgId,
        packageTitle: boundText(entry.packageTitle, histProps.packageTitle.maxLength, 'Package 1'),
        commissionPercent: Math.max(0, Math.min(100, Number(entry.commissionPercent) || 30)),
        subtotal: Math.max(0, Number(entry.subtotal) || 0),
        commissionEarned: signedCommission,
        itemCount: Math.max(1, Math.min(100, Math.round(entry.itemCount || 1))),
        summaryTitle: boundText(rawSummaryTitle, histProps.summaryTitle.maxLength, 'Confirmed Order'),
        leadProductId: sanitizeDocId(leadItem?.productId || 'kk_item'),
        leadProductCode: boundText(leadItem?.code, histProps.leadProductCode.maxLength, 'KK'),
        ...(leadImage ? { leadImage } : {}),
        ...(leadSvgKey ? { leadSvgKey } : {}),
        createdAt: serverTimestamp(),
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
    commissionHistory?: ConfirmedOrderRecord[];
    loginMethod?: 'google' | 'phone_linked';
  }
): Promise<void> {
  if (!isVerifiedAdminSession()) {
    return;
  }
  await syncUserProfileToFirestore(uid, data.user, {
    loginMethod: data.loginMethod ?? 'google',
  });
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
  for (const hist of data.commissionHistory ?? []) {
    await syncCommissionHistoryToFirestore(uid, hist);
  }
}

export async function loadUserCloudSnapshot(uid: string): Promise<{
  addresses: Address[];
  wishlist: WishlistEntry[];
  cart: CartItem[];
  orders: Order[];
  commissionHistory: ConfirmedOrderRecord[];
}> {
  const safeUid = sanitizeDocId(uid);

  const [addrSnap, wishSnap, cartSnap, orderSnap, histSnap] = await Promise.all([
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
    getDocs(
      query(
        collection(db, 'users', safeUid, 'commissionHistory'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    ).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/commissionHistory`);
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
      deliveryId: typeof data.deliveryId === 'string' && data.deliveryId ? data.deliveryId : undefined,
      isDefault: Boolean(data.isDefault),
    };
  });

  const wishlist: WishlistEntry[] = wishSnap.docs.map((d) => {
    const data = d.data();
    return {
      productId: typeof data.productId === 'string' ? data.productId : d.id,
      createdAt: toIsoTimestamp(data.createdAt),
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
    return {
      id: typeof data.orderNumber === 'string' ? data.orderNumber : d.id,
      status: resolveOrderStatus(
        typeof data.status === 'string' ? data.status : undefined
      ) as Order['status'],
      subtotal: typeof data.subtotal === 'number' ? data.subtotal : 0,
      shipping: typeof data.shipping === 'number' ? data.shipping : 0,
      total: typeof data.total === 'number' ? data.total : 0,
      paymentMethod:
        typeof data.paymentMethod === 'string' ? data.paymentMethod : 'UPI (Google Pay)',
      shippingName: typeof data.shippingName === 'string' ? data.shippingName : 'Customer',
      shippingAddress: typeof data.shippingAddress === 'string' ? data.shippingAddress : 'India',
      courierName:
        typeof data.courierName === 'string' ? data.courierName : 'Kalakart',
      trackingCode: typeof data.trackingCode === 'string' ? data.trackingCode : d.id,
      expectedDelivery:
        typeof data.expectedDelivery === 'string' ? data.expectedDelivery : '5-7 days',
      createdAt: toIsoTimestamp(data.createdAt),
      items: [],
    };
  });

  const commissionHistory: ConfirmedOrderRecord[] = histSnap.docs
    .map((d) => {
      const data = d.data();
      const pkgId: CommissionPackageId =
        data.packageId === 'pkg2' || data.packageId === 'pkg3' ? data.packageId : 'pkg1';
      const itemCount =
        typeof data.itemCount === 'number' && data.itemCount > 0 ? Math.round(data.itemCount) : 1;
      const subtotal = typeof data.subtotal === 'number' ? data.subtotal : 0;
      const commissionEarned =
        typeof data.commissionEarned === 'number' ? data.commissionEarned : 0;
      return {
        id: typeof data.orderNumber === 'string' ? data.orderNumber : d.id,
        packageId: pkgId,
        packageTitle:
          typeof data.packageTitle === 'string' ? data.packageTitle : 'Package 1',
        commissionPercent:
          typeof data.commissionPercent === 'number' ? data.commissionPercent : 30,
        subtotal,
        commissionEarned,
        itemCount,
        createdAt: toIsoTimestamp(data.createdAt),
        items: [
          {
            productId:
              typeof data.leadProductId === 'string' ? data.leadProductId : 'kk_item',
            code: typeof data.leadProductCode === 'string' ? data.leadProductCode : 'KK',
            title:
              typeof data.summaryTitle === 'string'
                ? data.summaryTitle
                : 'Confirmed Order',
            unitPrice: subtotal,
            quantity: itemCount,
            ...(typeof data.leadImage === 'string' && data.leadImage
              ? { image: data.leadImage }
              : {}),
            ...(typeof data.leadSvgKey === 'string' && data.leadSvgKey
              ? { svgKey: data.leadSvgKey as SvgArtKey }
              : {}),
          },
        ],
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return { addresses, wishlist, cart, orders, commissionHistory };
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

function docToProduct(id: string, data: Record<string, unknown>): Product {
  const price = typeof data.price === 'number' && data.price > 0 ? Math.round(data.price) : 999;
  const originalPrice =
    typeof data.originalPrice === 'number' && data.originalPrice >= price
      ? Math.round(data.originalPrice)
      : undefined;
  return {
    id,
    code: typeof data.code === 'string' ? data.code : id.toUpperCase(),
    title: typeof data.title === 'string' ? data.title : 'Handmade Artisan Craft',
    category: (typeof data.category === 'string' ? data.category : 'Others') as CategoryId,
    price,
    ...(originalPrice !== undefined ? { originalPrice } : {}),
    ...(typeof data.discountLabel === 'string' && data.discountLabel
      ? { discountLabel: data.discountLabel }
      : {}),
    rating: typeof data.rating === 'number' ? data.rating : 4.8,
    reviewCount: typeof data.reviewCount === 'number' ? Math.round(data.reviewCount) : 0,
    artisan: typeof data.artisan === 'string' ? data.artisan : 'KalaKart Artisan Guild',
    origin: typeof data.origin === 'string' ? data.origin : 'India',
    description: typeof data.description === 'string' ? data.description : '',
    materials:
      typeof data.materials === 'string' && data.materials
        ? data.materials
        : 'Handcrafted natural materials',
    dimensions:
      typeof data.dimensions === 'string' && data.dimensions
        ? data.dimensions
        : 'Standard artisan edition',
    featured: Boolean(data.featured),
    wishlistOnly: Boolean(data.wishlistOnly),
    ...(typeof data.image === 'string' && data.image ? { image: data.image } : {}),
    ...(typeof data.svgKey === 'string' && data.svgKey
      ? { svgKey: data.svgKey as SvgArtKey }
      : {}),
  };
}

export async function listPublicCloudProducts(): Promise<Product[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'products'), where('wishlistOnly', '==', false), limit(100))
    );
    return snap.docs.map((d) => docToProduct(d.id, d.data() as Record<string, unknown>));
  } catch {
    return [];
  }
}

export interface CloudUserRecord {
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
  createdAt: string;
}

export interface CloudAddressRecord extends Address {
  ownerId: string;
  createdAt: string;
}

export async function adminListCloudUsers(): Promise<CloudUserRecord[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data();
      const rawBalance =
        typeof data.balance === 'number' && Number.isFinite(data.balance)
          ? Math.round(data.balance * 100) / 100
          : 0;
      return {
        uid: typeof data.uid === 'string' ? data.uid : d.id,
        displayName:
          typeof data.displayName === 'string' ? data.displayName : 'KalaKart Member',
        email:
          typeof data.email === 'string' && !isSyntheticPhoneEmail(data.email)
            ? data.email
            : '',
        phone: typeof data.phone === 'string' ? data.phone : '',
        linkedAccountId: typeof data.linkedAccountId === 'string' ? data.linkedAccountId : '',
        defaultPaymentMethod: resolvePaymentMethod(
          typeof data.defaultPaymentMethod === 'string'
            ? data.defaultPaymentMethod
            : undefined
        ),
        vipLevel: resolveVipLevel(
          typeof data.vipLevel === 'string' ? data.vipLevel : undefined
        ),
        creditScore:
          typeof data.creditScore === 'number' && Number.isFinite(data.creditScore)
            ? Math.max(0, Math.min(1000, Math.round(data.creditScore)))
            : 100,
        balance: Math.max(-10000000, Math.min(10000000, rawBalance)),
        accountStatus: data.accountStatus === 'frozen' ? 'frozen' : 'active',
        createdAt: toIsoTimestamp(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListUserAddresses(uid: string): Promise<CloudAddressRecord[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/addresses`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'addresses'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: safeUid,
        label: typeof data.label === 'string' ? data.label : 'Home',
        recipientName:
          typeof data.recipientName === 'string' ? data.recipientName : 'Customer',
        street: typeof data.street === 'string' ? data.street : '',
        city: typeof data.city === 'string' ? data.city : '',
        postalCode: typeof data.postalCode === 'string' ? data.postalCode : '',
        phone: typeof data.phone === 'string' ? data.phone : '',
        deliveryId: typeof data.deliveryId === 'string' && data.deliveryId ? data.deliveryId : undefined,
        isDefault: Boolean(data.isDefault),
        createdAt: toIsoTimestamp(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateCloudUserProfile(
  uid: string,
  user: AdminUserRecord
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const profileProps = firebaseBlueprint.entities.UserCloudProfile.properties;

  const displayName = boundText(user.name, profileProps.displayName.maxLength, 'KalaKart Member');
  const email = boundText(user.email, profileProps.email.maxLength, '');
  const phone = boundText(user.phone, profileProps.phone.maxLength, '');
  const defaultPaymentMethod = resolvePaymentMethod(user.defaultPaymentMethod);
  const vipLevel = resolveVipLevel(user.vipLevel);
  const creditScore = Math.max(0, Math.min(1000, Math.round(Number(user.creditScore) || 0)));
  const balance = Math.max(
    -10000000,
    Math.min(10000000, Math.round((Number(user.balance) || 0) * 100) / 100)
  );
  const accountStatus: 'active' | 'frozen' =
    user.accountStatus === 'frozen' ? 'frozen' : 'active';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        displayName,
        email,
        phone,
        loginMethod: 'google',
        linkedAccountId: boundText(user.id, profileProps.linkedAccountId.maxLength, ''),
        defaultPaymentMethod,
        vipLevel,
        creditScore,
        balance,
        accountStatus,
        lastLoginAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        phone,
        defaultPaymentMethod,
        vipLevel,
        creditScore,
        balance,
        accountStatus,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminSyncProductToFirestore(product: Product): Promise<void> {
  const safeId = sanitizeDocId(product.id);
  const path = `products/${safeId}`;
  const ref = doc(db, 'products', safeId);
  const prodProps = firebaseBlueprint.entities.CatalogProduct.properties;

  const price = Math.max(1, Math.round(Number(product.price) || 1));
  const originalPrice =
    typeof product.originalPrice === 'number' && product.originalPrice >= price
      ? Math.round(product.originalPrice)
      : undefined;
  const discountLabel = boundText(product.discountLabel, prodProps.discountLabel.maxLength, '');
  const description = boundText(product.description, prodProps.description.maxLength, '');
  const materials = boundText(product.materials, prodProps.materials.maxLength, '');
  const dimensions = boundText(product.dimensions, prodProps.dimensions.maxLength, '');
  const image = boundText(product.image, prodProps.image.maxLength, '');
  const svgKey = boundText(product.svgKey, prodProps.svgKey.maxLength, '');

  const payload = {
    code: boundText(product.code, prodProps.code.maxLength, safeId.toUpperCase()),
    title: boundText(product.title, prodProps.title.maxLength, 'Handmade Product'),
    category: boundText(product.category, prodProps.category.maxLength, 'Others'),
    price,
    ...(originalPrice !== undefined ? { originalPrice } : {}),
    ...(discountLabel ? { discountLabel } : {}),
    rating: Math.max(0, Math.min(5, Number(product.rating ?? 4.8))),
    reviewCount: Math.max(0, Math.round(Number(product.reviewCount ?? 0))),
    artisan: boundText(product.artisan, prodProps.artisan.maxLength, 'KalaKart Artisan Guild'),
    origin: boundText(product.origin, prodProps.origin.maxLength, 'India'),
    ...(description ? { description } : {}),
    ...(materials ? { materials } : {}),
    ...(dimensions ? { dimensions } : {}),
    ...(image ? { image } : {}),
    ...(svgKey ? { svgKey } : {}),
    wishlistOnly: Boolean(product.wishlistOnly),
    featured: Boolean(product.wishlistOnly ? false : product.featured),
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
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminListCloudProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(200)));
    return snap.docs.map((d) => docToProduct(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveTrackingPhotoToFirestore(
  photo: TrackingPointPhoto,
  firebaseOwnerUid?: string | null
): Promise<void> {
  const safeId = sanitizeDocId(photo.id);
  const path = `trackingPhotos/${safeId}`;
  const ref = doc(db, 'trackingPhotos', safeId);
  const tpProps = firebaseBlueprint.entities.TrackingPhotoRecord.properties;

  const ownerOrUserId = sanitizeDocId(firebaseOwnerUid || photo.userId);
  const payload = {
    addressId: sanitizeDocId(photo.addressId),
    userId: ownerOrUserId,
    trackingCode: boundText(photo.trackingCode, tpProps.trackingCode.maxLength, safeId),
    checkpointStage: boundText(
      photo.checkpointStage,
      tpProps.checkpointStage.maxLength,
      'Out for Delivery'
    ),
    companyOrigin: boundText(
      photo.companyOrigin,
      tpProps.companyOrigin.maxLength,
      'Company Storage (Jaipur)'
    ),
    hubLocation: boundText(
      photo.hubLocation,
      tpProps.hubLocation.maxLength,
      'Company Storage -> Delivery Address'
    ),
    courierName: boundText(
      photo.courierName,
      tpProps.courierName.maxLength,
      'Kalakart'
    ),
    productTitle: boundText(
      photo.productTitle,
      tpProps.productTitle.maxLength,
      'Handmade Order'
    ),
    photoUrl: boundText(photo.photoUrl, tpProps.photoUrl.maxLength, `/uploads/track-map-${safeId}.svg`),
    recipientName: boundText(photo.recipientName, tpProps.recipientName.maxLength, 'Customer'),
    recipientPhone: boundText(photo.recipientPhone, tpProps.recipientPhone.maxLength, ''),
    street: boundText(photo.street, tpProps.street.maxLength, 'Address'),
    city: boundText(photo.city, tpProps.city.maxLength, 'India'),
    postalCode: boundText(photo.postalCode, tpProps.postalCode.maxLength, '000000'),
    capturedAt: boundText(
      photo.capturedAt,
      tpProps.capturedAt.maxLength,
      new Date().toISOString()
    ),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        checkpointStage: payload.checkpointStage,
        hubLocation: payload.hubLocation,
        trackingCode: payload.trackingCode,
        photoUrl: payload.photoUrl,
        capturedAt: payload.capturedAt,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminListTrackingPhotosFromFirestore(): Promise<TrackingPointPhoto[]> {
  const path = 'trackingPhotos';
  try {
    const snap = await getDocs(query(collection(db, 'trackingPhotos'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        addressId: typeof data.addressId === 'string' ? data.addressId : '',
        userId: typeof data.userId === 'string' ? data.userId : '',
        trackingCode: typeof data.trackingCode === 'string' ? data.trackingCode : '',
        checkpointStage:
          typeof data.checkpointStage === 'string' ? data.checkpointStage : 'Out for Delivery',
        companyOrigin:
          typeof data.companyOrigin === 'string'
            ? data.companyOrigin
            : 'Company Storage (Jaipur)',
        hubLocation: typeof data.hubLocation === 'string' ? data.hubLocation : '',
        courierName:
          typeof data.courierName === 'string'
            ? data.courierName
            : 'Kalakart',
        productTitle: typeof data.productTitle === 'string' ? data.productTitle : '',
        photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : '',
        capturedAt:
          typeof data.capturedAt === 'string'
            ? data.capturedAt
            : toIsoTimestamp(data.createdAt),
        recipientName: typeof data.recipientName === 'string' ? data.recipientName : 'Customer',
        recipientPhone: typeof data.recipientPhone === 'string' ? data.recipientPhone : '',
        street: typeof data.street === 'string' ? data.street : '',
        city: typeof data.city === 'string' ? data.city : '',
        postalCode: typeof data.postalCode === 'string' ? data.postalCode : '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CloudCommissionHistoryRecord {
  id: string;
  ownerId: string;
  orderNumber: string;
  packageId: CommissionPackageId;
  packageTitle: string;
  commissionPercent: number;
  subtotal: number;
  commissionEarned: number;
  itemCount: number;
  summaryTitle: string;
  leadProductId: string;
  leadProductCode: string;
  createdAt: string;
}

export async function adminListUserCommissionHistory(
  uid: string
): Promise<CloudCommissionHistoryRecord[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/commissionHistory`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'commissionHistory'),
        where('ownerId', '==', safeUid),
        limit(100)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      const pkgId: CommissionPackageId =
        data.packageId === 'pkg2' || data.packageId === 'pkg3' ? data.packageId : 'pkg1';
      const commissionEarned =
        typeof data.commissionEarned === 'number' ? data.commissionEarned : 0;
      return {
        id: d.id,
        ownerId: safeUid,
        orderNumber: typeof data.orderNumber === 'string' ? data.orderNumber : d.id,
        packageId: pkgId,
        packageTitle:
          typeof data.packageTitle === 'string' ? data.packageTitle : 'Package 1',
        commissionPercent:
          typeof data.commissionPercent === 'number' ? data.commissionPercent : 30,
        subtotal: typeof data.subtotal === 'number' ? data.subtotal : 0,
        commissionEarned,
        itemCount:
          typeof data.itemCount === 'number' && data.itemCount > 0 ? Math.round(data.itemCount) : 1,
        summaryTitle:
          typeof data.summaryTitle === 'string' ? data.summaryTitle : 'Confirmed Order',
        leadProductId:
          typeof data.leadProductId === 'string' ? data.leadProductId : 'kk_item',
        leadProductCode:
          typeof data.leadProductCode === 'string' ? data.leadProductCode : 'KK',
        createdAt: toIsoTimestamp(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveCommissionHistoryInFirestore(
  uid: string,
  entry: ConfirmedOrderRecord
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeHistoryId = sanitizeDocId(entry.id);
  const path = `users/${safeUid}/commissionHistory/${safeHistoryId}`;
  const ref = doc(db, 'users', safeUid, 'commissionHistory', safeHistoryId);
  const histProps = firebaseBlueprint.entities.CommissionHistoryRecord.properties;

  const subtotal = Math.max(0, Math.round((Number(entry.subtotal) || 0) * 100) / 100);
  const commissionEarned = Math.max(
    0,
    Math.min(10000000, Math.round((Number(entry.commissionEarned) || 0) * 100) / 100)
  );
  const itemCount = Math.max(1, Math.min(100, Math.round(entry.itemCount || 1)));
  const leadItem = entry.items[0];
  const extraCount = Math.max(0, entry.items.length - 1);
  const rawSummaryTitle = leadItem
    ? extraCount > 0
      ? `${leadItem.title} + ${extraCount} more`
      : leadItem.title
    : entry.packageTitle;
  const summaryTitle = boundText(
    rawSummaryTitle,
    histProps.summaryTitle.maxLength,
    'Confirmed Order'
  );

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        itemCount,
        summaryTitle,
      });
    } else {
      const leadImage = boundText(leadItem?.image, histProps.leadImage.maxLength, '');
      const leadSvgKey = boundText(leadItem?.svgKey, histProps.leadSvgKey.maxLength, '');
      const pkgId: CommissionPackageId =
        entry.packageId === 'pkg2' || entry.packageId === 'pkg3' ? entry.packageId : 'pkg1';

      await setDoc(ref, {
        ownerId: safeUid,
        orderNumber: boundText(entry.id, histProps.orderNumber.maxLength, safeHistoryId),
        packageId: pkgId,
        packageTitle: boundText(entry.packageTitle, histProps.packageTitle.maxLength, 'Package 1'),
        commissionPercent: Math.max(0, Math.min(100, Number(entry.commissionPercent) || 30)),
        subtotal,
        commissionEarned,
        itemCount,
        summaryTitle,
        leadProductId: sanitizeDocId(leadItem?.productId || 'kk_item'),
        leadProductCode: boundText(leadItem?.code, histProps.leadProductCode.maxLength, 'KK'),
        ...(leadImage ? { leadImage } : {}),
        ...(leadSvgKey ? { leadSvgKey } : {}),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudBrandingRecord {
  companyName: string;
  logoUrl: string;
  logoDataUrl?: string;
}

export interface CloudPhoneUserRecord {
  userId: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  defaultPaymentMethod: string;
  vipLevel: string;
  creditScore: number;
  balance: number;
  accountStatus: 'active' | 'frozen';
  firebaseUid?: string;
  createdAt: string;
}

export interface CloudWithdrawalRequestRecord {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  userPhone?: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: string;
}

export interface CloudUploadedMediaRecord {
  mediaId: string;
  filename: string;
  contentType: 'image/png' | 'image/jpeg' | 'image/jpg' | 'image/webp' | 'image/gif';
  dataUrl: string;
}

/**
 * Compresses an image data URL on the client via canvas so uploaded logos and
 * product photos fit safely inside Firestore's 1 MB document limit.
 */
export async function compressDataUrlForCloud(
  dataUrl: string,
  maxDimension: number,
  maxChars: number
): Promise<string> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return dataUrl.slice(0, maxChars);
  }
  if (dataUrl.length <= maxChars) {
    return dataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        const largest = Math.max(width, height);
        if (largest > maxDimension && largest > 0) {
          const scale = maxDimension / largest;
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl.length <= maxChars ? dataUrl : '');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const qualities = [0.85, 0.72, 0.6, 0.45, 0.35];
        for (const q of qualities) {
          const webp = canvas.toDataURL('image/webp', q);
          if (webp.length <= maxChars && webp.startsWith('data:image/webp')) {
            resolve(webp);
            return;
          }
          const jpeg = canvas.toDataURL('image/jpeg', q);
          if (jpeg.length <= maxChars) {
            resolve(jpeg);
            return;
          }
        }

        // Second pass downscale if still over budget
        const smallCanvas = document.createElement('canvas');
        smallCanvas.width = Math.max(1, Math.round(width * 0.6));
        smallCanvas.height = Math.max(1, Math.round(height * 0.6));
        const sctx = smallCanvas.getContext('2d');
        if (!sctx) {
          resolve('');
          return;
        }
        sctx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
        const fallback = smallCanvas.toDataURL('image/jpeg', 0.6);
        resolve(fallback.length <= maxChars ? fallback : '');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

function resolveImageMimeFromDataUrl(
  dataUrl: string,
  fallback: CloudUploadedMediaRecord['contentType']
): CloudUploadedMediaRecord['contentType'] {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,/i.exec(dataUrl);
  if (m) {
    return m[1].toLowerCase() as CloudUploadedMediaRecord['contentType'];
  }
  return fallback;
}

export async function fetchPublicBrandingFromFirestore(): Promise<CloudBrandingRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'branding'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const companyName = typeof data.companyName === 'string' ? data.companyName.trim() : '';
    if (companyName.length < 2) return null;
    const logoUrl = typeof data.logoUrl === 'string' ? data.logoUrl.trim() : '';
    const logoDataUrl =
      typeof data.logoDataUrl === 'string' && data.logoDataUrl.startsWith('data:image/')
        ? data.logoDataUrl
        : undefined;
    return { companyName, logoUrl, logoDataUrl };
  } catch {
    return null;
  }
}

export async function adminSaveBrandingToFirestore(
  branding: CloudBrandingRecord
): Promise<void> {
  const path = 'settings/branding';
  const ref = doc(db, 'settings', 'branding');
  const brandProps = firebaseBlueprint.entities.CompanyBranding.properties;

  const companyName = boundText(branding.companyName, brandProps.companyName.maxLength, 'KalaKart');
  const logoUrl = boundText(branding.logoUrl, brandProps.logoUrl.maxLength, '');
  let logoDataUrl: string | undefined;
  if (branding.logoDataUrl && branding.logoDataUrl.startsWith('data:image/')) {
    const compressed = await compressDataUrlForCloud(
      branding.logoDataUrl,
      512,
      brandProps.logoDataUrl.maxLength
    );
    if (compressed) {
      logoDataUrl = compressed;
    }
  }

  try {
    const snap = await getDoc(ref);
    const payload = {
      companyName,
      logoUrl,
      ...(logoDataUrl ? { logoDataUrl } : {}),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminGetWithdrawalCodeHashFromFirestore(): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'withdrawal'));
    if (!snap.exists()) return '';
    const data = snap.data();
    return typeof data.codeHash === 'string' ? data.codeHash : '';
  } catch {
    return '';
  }
}

export async function adminSaveWithdrawalCodeHashToFirestore(codeHash: string): Promise<void> {
  const path = 'settings/withdrawal';
  const ref = doc(db, 'settings', 'withdrawal');
  const safeHash = boundText(codeHash, 300, '');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { codeHash: safeHash, updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { codeHash: safeHash, updatedAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminSavePhoneUserToFirestore(
  user: CloudPhoneUserRecord
): Promise<void> {
  const safeUserId = sanitizeDocId(user.userId);
  const path = `phoneUsers/${safeUserId}`;
  const ref = doc(db, 'phoneUsers', safeUserId);
  const props = firebaseBlueprint.entities.PhoneUserCredential.properties;

  const email = boundText(user.email, props.email.maxLength, '');
  const firebaseUid = boundText(user.firebaseUid, props.firebaseUid.maxLength, '');
  const payload = {
    userId: safeUserId,
    name: boundText(user.name, props.name.maxLength, 'KalaKart Member'),
    ...(email ? { email } : {}),
    phone: boundText(user.phone, props.phone.maxLength, safeUserId),
    passwordHash: boundText(user.passwordHash, props.passwordHash.maxLength, ''),
    defaultPaymentMethod: resolvePaymentMethod(user.defaultPaymentMethod),
    vipLevel: resolveVipLevel(user.vipLevel),
    creditScore: Math.max(0, Math.min(1000, Math.round(Number(user.creditScore) || 0))),
    balance: Math.max(
      -10000000,
      Math.min(10000000, Math.round((Number(user.balance) || 0) * 100) / 100)
    ),
    accountStatus: user.accountStatus === 'frozen' ? 'frozen' : 'active',
    ...(firebaseUid ? { firebaseUid } : {}),
    createdAt: boundText(user.createdAt, props.createdAt.maxLength, new Date().toISOString()),
    updatedAt: serverTimestamp(),
  };

  if (!payload.passwordHash) return;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        name: payload.name,
        ...(email ? { email } : {}),
        phone: payload.phone,
        passwordHash: payload.passwordHash,
        defaultPaymentMethod: payload.defaultPaymentMethod,
        vipLevel: payload.vipLevel,
        creditScore: payload.creditScore,
        balance: payload.balance,
        accountStatus: payload.accountStatus,
        ...(firebaseUid ? { firebaseUid } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminListPhoneUsersFromFirestore(): Promise<CloudPhoneUserRecord[]> {
  const path = 'phoneUsers';
  try {
    const snap = await getDocs(query(collection(db, 'phoneUsers'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data();
      const rawBalance =
        typeof data.balance === 'number' && Number.isFinite(data.balance)
          ? Math.round(data.balance * 100) / 100
          : 0;
      return {
        userId: typeof data.userId === 'string' ? data.userId : d.id,
        name: typeof data.name === 'string' ? data.name : 'KalaKart Member',
        email: typeof data.email === 'string' ? data.email : '',
        phone: typeof data.phone === 'string' ? data.phone : '',
        passwordHash: typeof data.passwordHash === 'string' ? data.passwordHash : '',
        defaultPaymentMethod: resolvePaymentMethod(
          typeof data.defaultPaymentMethod === 'string'
            ? data.defaultPaymentMethod
            : undefined
        ),
        vipLevel: resolveVipLevel(
          typeof data.vipLevel === 'string' ? data.vipLevel : undefined
        ),
        creditScore:
          typeof data.creditScore === 'number' && Number.isFinite(data.creditScore)
            ? Math.max(0, Math.min(1000, Math.round(data.creditScore)))
            : 100,
        balance: Math.max(-10000000, Math.min(10000000, rawBalance)),
        accountStatus: data.accountStatus === 'frozen' ? 'frozen' : 'active',
        firebaseUid: typeof data.firebaseUid === 'string' && data.firebaseUid ? data.firebaseUid : undefined,
        createdAt:
          typeof data.createdAt === 'string' && data.createdAt
            ? data.createdAt
            : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveWithdrawalRequestToFirestore(
  reqRecord: CloudWithdrawalRequestRecord
): Promise<void> {
  const safeId = sanitizeDocId(reqRecord.id);
  const path = `withdrawalRequests/${safeId}`;
  const ref = doc(db, 'withdrawalRequests', safeId);
  const props = firebaseBlueprint.entities.WithdrawalRequestCloud.properties;

  const userName = boundText(reqRecord.userName, props.userName.maxLength, '');
  const userEmail = boundText(reqRecord.userEmail, props.userEmail.maxLength, '');
  const userPhone = boundText(reqRecord.userPhone, props.userPhone.maxLength, '');
  const status =
    reqRecord.status === 'approved' || reqRecord.status === 'rejected'
      ? reqRecord.status
      : 'pending';

  const payload = {
    id: safeId,
    userId: boundText(reqRecord.userId, props.userId.maxLength, safeId),
    ...(userName ? { userName } : {}),
    ...(userEmail ? { userEmail } : {}),
    ...(userPhone ? { userPhone } : {}),
    bankName: boundText(reqRecord.bankName, props.bankName.maxLength, 'Bank'),
    accountHolderName: boundText(
      reqRecord.accountHolderName,
      props.accountHolderName.maxLength,
      'Account Holder'
    ),
    accountNumber: boundText(reqRecord.accountNumber, props.accountNumber.maxLength, '0000'),
    ifscCode: boundText(reqRecord.ifscCode, props.ifscCode.maxLength, 'IFSC'),
    status,
    adminNote: boundText(reqRecord.adminNote, props.adminNote.maxLength, ''),
    createdAt: boundText(reqRecord.createdAt, props.createdAt.maxLength, new Date().toISOString()),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        ...(userName ? { userName } : {}),
        ...(userEmail ? { userEmail } : {}),
        ...(userPhone ? { userPhone } : {}),
        bankName: payload.bankName,
        accountHolderName: payload.accountHolderName,
        accountNumber: payload.accountNumber,
        ifscCode: payload.ifscCode,
        status: payload.status,
        adminNote: payload.adminNote,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminListWithdrawalRequestsFromFirestore(): Promise<
  CloudWithdrawalRequestRecord[]
> {
  const path = 'withdrawalRequests';
  try {
    const snap = await getDocs(query(collection(db, 'withdrawalRequests'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: typeof data.id === 'string' ? data.id : d.id,
        userId: typeof data.userId === 'string' ? data.userId : '',
        userName: typeof data.userName === 'string' ? data.userName : '',
        userEmail: typeof data.userEmail === 'string' ? data.userEmail : '',
        userPhone: typeof data.userPhone === 'string' ? data.userPhone : '',
        bankName: typeof data.bankName === 'string' ? data.bankName : '',
        accountHolderName:
          typeof data.accountHolderName === 'string' ? data.accountHolderName : '',
        accountNumber: typeof data.accountNumber === 'string' ? data.accountNumber : '',
        ifscCode: typeof data.ifscCode === 'string' ? data.ifscCode : '',
        status:
          data.status === 'approved' || data.status === 'rejected'
            ? data.status
            : 'pending',
        adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
        createdAt:
          typeof data.createdAt === 'string' && data.createdAt
            ? data.createdAt
            : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveUploadedMediaToFirestore(
  asset: CloudUploadedMediaRecord
): Promise<boolean> {
  const safeMediaId = sanitizeDocId(asset.mediaId || asset.filename);
  const path = `uploadedMedia/${safeMediaId}`;
  const ref = doc(db, 'uploadedMedia', safeMediaId);
  const maxChars = firebaseBlueprint.entities.UploadedMediaAsset.properties.dataUrl.maxLength;

  const compressed = await compressDataUrlForCloud(asset.dataUrl, 960, maxChars);
  if (!compressed) return false;

  const contentType = resolveImageMimeFromDataUrl(compressed, asset.contentType);
  const payload = {
    mediaId: safeMediaId,
    filename: boundText(asset.filename, 128, safeMediaId),
    contentType,
    dataUrl: compressed,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        filename: payload.filename,
        contentType: payload.contentType,
        dataUrl: payload.dataUrl,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminListUploadedMediaFromFirestore(): Promise<
  CloudUploadedMediaRecord[]
> {
  const path = 'uploadedMedia';
  try {
    const snap = await getDocs(query(collection(db, 'uploadedMedia'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        mediaId: typeof data.mediaId === 'string' ? data.mediaId : d.id,
        filename: typeof data.filename === 'string' ? data.filename : d.id,
        contentType: (typeof data.contentType === 'string'
          ? data.contentType
          : 'image/png') as CloudUploadedMediaRecord['contentType'],
        dataUrl: typeof data.dataUrl === 'string' ? data.dataUrl : '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CloudBlockedRegistrationRecord {
  key: string;
  kind: 'ip' | 'phone' | 'phone_prefix';
  reason: string;
  blockedAt: string;
}

export interface CloudRegistrationIpRecord {
  ip: string;
  userId: string;
  phone: string;
  createdAt: string;
}

function buildSecurityDocId(rawKey: string): string {
  const normalized = rawKey
    .trim()
    .replace(/^phone_prefix:/, 'prefix_')
    .replace(/^phone:/, 'phone_')
    .replace(/^ip:/, 'ip_')
    .replace(/\+/g, 'p')
    .replace(/[:.]/g, '_')
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return sanitizeDocId(normalized);
}

export async function adminSaveBlockedRegistrationToFirestore(
  entry: CloudBlockedRegistrationRecord
): Promise<void> {
  const docId = buildSecurityDocId(entry.key);
  const path = `blockedRegistrations/${docId}`;
  const ref = doc(db, 'blockedRegistrations', docId);
  const safeKind: CloudBlockedRegistrationRecord['kind'] =
    entry.kind === 'phone' || entry.kind === 'phone_prefix' ? entry.kind : 'ip';
  const payload = {
    id: docId,
    key: boundText(entry.key, 200, docId),
    kind: safeKind,
    reason: boundText(entry.reason, 240, ''),
    blockedAt: boundText(entry.blockedAt, 40, new Date().toISOString()),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        kind: payload.kind,
        reason: payload.reason,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteBlockedRegistrationFromFirestore(
  key: string
): Promise<void> {
  const docId = buildSecurityDocId(key);
  const path = `blockedRegistrations/${docId}`;
  try {
    await deleteDoc(doc(db, 'blockedRegistrations', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminListBlockedRegistrationsFromFirestore(): Promise<
  CloudBlockedRegistrationRecord[]
> {
  const path = 'blockedRegistrations';
  try {
    const snap = await getDocs(query(collection(db, 'blockedRegistrations'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data();
      const kind: CloudBlockedRegistrationRecord['kind'] =
        data.kind === 'phone' || data.kind === 'phone_prefix' ? data.kind : 'ip';
      return {
        key: typeof data.key === 'string' ? data.key : d.id,
        kind,
        reason: typeof data.reason === 'string' ? data.reason : '',
        blockedAt:
          typeof data.blockedAt === 'string' && data.blockedAt
            ? data.blockedAt
            : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveRegistrationIpToFirestore(
  entry: CloudRegistrationIpRecord
): Promise<void> {
  const docId = buildSecurityDocId(`ip:${entry.ip}`);
  const path = `registrationIps/${docId}`;
  const ref = doc(db, 'registrationIps', docId);
  const payload = {
    id: docId,
    ip: boundText(entry.ip, 80, docId),
    userId: boundText(entry.userId, 128, 'unknown'),
    phone: boundText(entry.phone, 20, ''),
    createdAt: boundText(entry.createdAt, 40, new Date().toISOString()),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        userId: payload.userId,
        phone: payload.phone,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminListRegistrationIpsFromFirestore(): Promise<
  CloudRegistrationIpRecord[]
> {
  const path = 'registrationIps';
  try {
    const snap = await getDocs(query(collection(db, 'registrationIps'), limit(500)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ip: typeof data.ip === 'string' ? data.ip : d.id,
        userId: typeof data.userId === 'string' ? data.userId : '',
        phone: typeof data.phone === 'string' ? data.phone : '',
        createdAt:
          typeof data.createdAt === 'string' && data.createdAt
            ? data.createdAt
            : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
