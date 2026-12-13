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
import type { CategoryId, Product, SvgArtKey } from '../shared/catalog';
import type { CommissionPackageId } from '../shared/commission';
import type {
  Address,
  AdminUserRecord,
  CartItem,
  ConfirmedOrderRecord,
  Order,
  OrderOutcomeMode,
  TrackingPointPhoto,
  User,
  WishlistEntry,
} from '../types';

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
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const profileProps = firebaseBlueprint.entities.UserCloudProfile.properties;

  const resolvedEmail = boundText(
    options?.email ?? user.email,
    profileProps.email.maxLength,
    ''
  );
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
        orderOutcomeMode: 'win',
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

export async function clearCartInFirestore(uid: string): Promise<void> {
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

export async function syncCommissionHistoryToFirestore(
  uid: string,
  entry: ConfirmedOrderRecord
): Promise<void> {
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
        -10000000,
        Math.min(10000000, Math.round((Number(entry.commissionEarned) || 0) * 100) / 100)
      );
      const outcome: OrderOutcomeMode =
        entry.outcome === 'lose' || signedCommission < 0 ? 'lose' : 'win';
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
        outcome,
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
        typeof data.courierName === 'string' ? data.courierName : 'Delhivery Artisan Express',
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
      const outcome: OrderOutcomeMode =
        data.outcome === 'lose' || commissionEarned < 0 ? 'lose' : 'win';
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
        outcome,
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
  orderOutcomeMode: OrderOutcomeMode;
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
        email: typeof data.email === 'string' ? data.email : '',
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
        orderOutcomeMode: data.orderOutcomeMode === 'lose' ? 'lose' : 'win',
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
  const orderOutcomeMode: OrderOutcomeMode =
    user.orderOutcomeMode === 'lose' ? 'lose' : 'win';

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
        orderOutcomeMode,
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
        orderOutcomeMode,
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
      'Company Storage Dispatch'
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
            : 'Company Storage Dispatch',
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
  outcome?: OrderOutcomeMode;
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
      const outcome: OrderOutcomeMode =
        data.outcome === 'lose' || commissionEarned < 0 ? 'lose' : 'win';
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
        outcome,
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
    -10000000,
    Math.min(10000000, Math.round((Number(entry.commissionEarned) || 0) * 100) / 100)
  );
  const outcome: OrderOutcomeMode =
    entry.outcome === 'lose' || commissionEarned < 0 ? 'lose' : 'win';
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
        outcome,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
