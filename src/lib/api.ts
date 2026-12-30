import type { Product } from '../shared/catalog';
import type { CommissionPackageId } from '../shared/commission';
import type {
  Address,
  AdminAddressRecord,
  AdminCartOrderUserRecord,
  AdminRole,
  AdminUserRecord,
  AdminWithdrawalRequestRecord,
  AppNotification,
  CartItem,
  CompanyBranding,
  ConfirmedOrderRecord,
  Order,
  StaffAccessConfig,
  TrackingPointPhoto,
  User,
  WishlistEntry,
  WithdrawalCodeConfig,
  WithdrawalRequestRecord,
  WithdrawalStatus,
} from '../types';

const AUTH_TOKEN_STORAGE_KEY = 'kalakart_auth_token';

function readStoredAuthToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

let inMemoryToken: string | null = typeof window !== 'undefined' ? readStoredAuthToken() : null;
let inMemoryAdminToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}

export function getAdminToken(): string | null {
  return inMemoryAdminToken;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  useAdminToken = false
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const activeToken = useAdminToken ? inMemoryAdminToken : inMemoryToken;
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed (${response.status})`;
    const err = new Error(message) as Error & { status?: number; code?: string };
    err.status = response.status;
    if (typeof data?.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }

  return data as T;
}

export const api = {
  getBranding() {
    return apiRequest<{ branding: CompanyBranding }>('/api/branding');
  },

  getCatalog() {
    return apiRequest<{ products: Product[] }>('/api/catalog');
  },

  checkRegistrationAllowed(payload: { phone?: string }) {
    return apiRequest<{ allowed: boolean }>('/api/auth/check-registration', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  register(payload: {
    phone: string;
    password: string;
    invitationCode: string;
    name?: string;
  }) {
    return apiRequest<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { phone: string; password: string }) {
    return apiRequest<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginWithFirebase(payload: {
    idToken: string;
    mode: 'login' | 'register';
    invitationCode?: string;
    phone?: string;
    name?: string;
  }) {
    return apiRequest<{ token: string; user: User }>('/api/auth/firebase', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getProfile() {
    return apiRequest<{ user: User }>('/api/auth/me');
  },

  updateProfile(payload: {
    name?: string;
    phone?: string;
    defaultPaymentMethod?: string;
  }) {
    return apiRequest<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getAddresses() {
    return apiRequest<{ addresses: Address[] }>('/api/addresses');
  },

  createAddress(payload: Omit<Address, 'id'>) {
    return apiRequest<{ address: Address }>('/api/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  setDefaultAddress(id: string) {
    return apiRequest<{ ok: boolean }>(`/api/addresses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isDefault: true }),
    });
  },

  deleteAddress(id: string) {
    return apiRequest<{ ok: boolean }>(`/api/addresses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getWishlist() {
    return apiRequest<{ productIds: string[]; items: WishlistEntry[] }>('/api/wishlist');
  },

  toggleWishlist(productId: string) {
    return apiRequest<{
      wishlisted: boolean;
      productIds: string[];
      items: WishlistEntry[];
    }>('/api/wishlist/toggle', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    });
  },

  addToWishlist(productId: string) {
    return apiRequest<{
      wishlisted: boolean;
      productIds: string[];
      items: WishlistEntry[];
    }>('/api/wishlist/add', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    });
  },

  getCart() {
    return apiRequest<{ items: CartItem[] }>('/api/cart');
  },

  setCartItem(productId: string, quantity: number) {
    return apiRequest<{ items: CartItem[] }>('/api/cart/item', {
      method: 'PUT',
      body: JSON.stringify({ productId, quantity }),
    });
  },

  syncCart(items: CartItem[]) {
    return apiRequest<{ items: CartItem[] }>('/api/cart/sync', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },

  clearCart() {
    return apiRequest<{ items: CartItem[] }>('/api/cart', {
      method: 'DELETE',
    });
  },

  getOrders() {
    return apiRequest<{ orders: Order[] }>('/api/orders');
  },

  createOrder(payload: {
    shippingName: string;
    shippingAddress: string;
    paymentMethod: string;
    addressId?: string;
  }) {
    return apiRequest<{ order: Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  advanceOrder(orderId: string) {
    return apiRequest<{ order: Order }>(
      `/api/orders/${encodeURIComponent(orderId)}/advance`,
      { method: 'POST' }
    );
  },

  getMyDeliveryTracking() {
    return apiRequest<{
      deliveryId: string;
      photo: TrackingPointPhoto | null;
      photos: TrackingPointPhoto[];
      order: Order | null;
      address?: Address | null;
    }>('/api/tracking/my');
  },

  lookupDeliveryTracking(deliveryId: string) {
    const params = new URLSearchParams({ deliveryId: deliveryId.trim() });
    return apiRequest<{
      deliveryId: string;
      photo: TrackingPointPhoto | null;
      photos: TrackingPointPhoto[];
      order: Order | null;
      address?: Address | null;
    }>(`/api/tracking/lookup?${params.toString()}`);
  },

  getNotifications() {
    return apiRequest<{ notifications: AppNotification[] }>('/api/notifications');
  },

  markNotificationsRead() {
    return apiRequest<{ ok: boolean }>('/api/notifications/read-all', {
      method: 'POST',
    });
  },

  getCommissionHistory() {
    return apiRequest<{ history: ConfirmedOrderRecord[] }>('/api/auth/commission-history');
  },

  claimCommission(
    items: CartItem[],
    packageId: CommissionPackageId = 'pkg1',
    orderAmount?: number
  ) {
    return apiRequest<{
      commissionEarned: number;
      commissionPercent: number;
      balanceDelta?: number;
      user: User;
      historyEntry: ConfirmedOrderRecord;
    }>('/api/auth/claim-commission', {
      method: 'POST',
      body: JSON.stringify({
        items,
        packageId,
        ...(orderAmount !== undefined ? { orderAmount } : {}),
      }),
    });
  },

  getMyWithdrawals() {
    return apiRequest<{ requests: WithdrawalRequestRecord[] }>('/api/withdrawals/my');
  },

  submitWithdrawal(payload: {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    ifscCode: string;
    withdrawalCode: string;
  }) {
    return apiRequest<{ message: string; request: WithdrawalRequestRecord }>(
      '/api/withdrawals',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  // Admin endpoints
  adminStatus() {
    return apiRequest<{
      initialized: boolean;
      usesEnvPasscode: boolean;
      staffConfigured: boolean;
      staffUsesEnvPasscode: boolean;
    }>('/api/admin/status');
  },

  adminSetup(passcode: string) {
    return apiRequest<{
      token: string;
      role: AdminRole;
      staffPermissions: { allowSensitiveUserEdits: boolean };
    }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  adminLogin(passcode: string) {
    return apiRequest<{
      token: string;
      role: AdminRole;
      staffPermissions: { allowSensitiveUserEdits: boolean };
    }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  adminGetStaffConfig() {
    return apiRequest<StaffAccessConfig>('/api/admin/staff-config', {}, true);
  },

  adminUpdateStaffConfig(payload: {
    staffPasscode?: string;
    clearStaffPasscode?: boolean;
    allowSensitiveUserEdits?: boolean;
  }) {
    return apiRequest<StaffAccessConfig>(
      '/api/admin/staff-config',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminGetUsers(q = '', searchBy: 'all' | 'email' | 'phone' | 'name' = 'all') {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (searchBy !== 'all') params.set('searchBy', searchBy);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiRequest<{
      users: AdminUserRecord[];
      role?: AdminRole;
      staffPermissions?: { allowSensitiveUserEdits: boolean };
    }>(`/api/admin/users${qs}`, {}, true);
  },

  adminUpdateUser(
    id: string,
    payload: {
      name: string;
      email?: string;
      phone: string;
      vipLevel: string;
      creditScore: number;
      accountStatus?: 'active' | 'frozen';
      balanceAction?: 'add' | 'deduct';
      balanceAmount?: number;
      newPassword?: string;
    }
  ) {
    return apiRequest<{ user: AdminUserRecord }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminGetProducts() {
    return apiRequest<{ products: Product[] }>('/api/admin/products', {}, true);
  },

  adminCreateProduct(payload: {
    code: string;
    title: string;
    category: string;
    price: number;
    originalPrice?: number | null;
    discountLabel?: string;
    artisan: string;
    origin: string;
    description: string;
    materials: string;
    dimensions: string;
    featured: boolean;
    wishlistOnly?: boolean;
    image?: string;
  }) {
    return apiRequest<{ product: Product }>(
      '/api/admin/products',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminUpdateProduct(
    id: string,
    payload: {
      code: string;
      title: string;
      category: string;
      price: number;
      originalPrice?: number | null;
      discountLabel?: string;
      artisan: string;
      origin: string;
      description: string;
      materials: string;
      dimensions: string;
      featured: boolean;
      wishlistOnly?: boolean;
      image?: string;
    }
  ) {
    return apiRequest<{ product: Product }>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminUploadProductImage(payload: { filename: string; dataUrl: string }) {
    return apiRequest<{ imageUrl: string }>(
      '/api/admin/products/upload-image',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminGetAddresses(q = '', searchBy: 'all' | 'email' | 'phone' | 'name' = 'all') {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (searchBy !== 'all') params.set('searchBy', searchBy);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiRequest<{ addresses: AdminAddressRecord[] }>(
      `/api/admin/addresses${qs}`,
      {},
      true
    );
  },

  adminGetTrackingPhotos() {
    return apiRequest<{ photos: TrackingPointPhoto[] }>(
      '/api/admin/tracking-photos',
      {},
      true
    );
  },

  adminGenerateTrackingPhoto(
    addressId: string,
    payload: {
      checkpointStage: string;
      companyOrigin?: string;
      trackingCode?: string;
      courierName?: string;
      productTitle?: string;
    }
  ) {
    return apiRequest<{ photo: TrackingPointPhoto }>(
      `/api/admin/addresses/${encodeURIComponent(addressId)}/tracking-photo`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminGetCartOrders(q = '', searchBy: 'all' | 'phone' | 'email' = 'all') {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (searchBy !== 'all') params.set('searchBy', searchBy);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiRequest<{ users: AdminCartOrderUserRecord[] }>(
      `/api/admin/cart-orders${qs}`,
      {},
      true
    );
  },

  adminAdjustCartOrderHistory(
    historyId: string,
    payload: {
      action: 'add' | 'reduce';
      quantity: number;
      productId?: string;
    }
  ) {
    return apiRequest<{
      historyEntry: ConfirmedOrderRecord;
      user: AdminUserRecord | null;
    }>(
      `/api/admin/cart-orders/history/${encodeURIComponent(historyId)}/adjust`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminCreateUserCartOrderHistory(
    userId: string,
    payload: {
      productId?: string;
      quantity: number;
      packageId?: CommissionPackageId;
    }
  ) {
    return apiRequest<{
      historyEntry: ConfirmedOrderRecord;
      user: AdminUserRecord | null;
    }>(
      `/api/admin/cart-orders/user/${encodeURIComponent(userId)}/history`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminExportCloud() {
    return apiRequest<{
      phoneUsers: Array<{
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
      }>;
      addresses: Array<
        Address & {
          ownerId: string;
          userId: string;
          createdAt: string;
        }
      >;
      commissionHistory: Array<{
        ownerId: string;
        userId: string;
        entry: ConfirmedOrderRecord;
      }>;
      products: Product[];
      withdrawalRequests: Array<{
        id: string;
        userId: string;
        userName?: string;
        userEmail?: string;
        userPhone?: string;
        bankName: string;
        accountHolderName: string;
        accountNumber: string;
        ifscCode: string;
        status: WithdrawalStatus;
        adminNote: string;
        createdAt: string;
        updatedAt: string;
      }>;
      withdrawalCodeHash: string;
      branding: CompanyBranding;
      uploadedMedia: Array<{
        mediaId: string;
        filename: string;
        contentType: 'image/png' | 'image/jpeg' | 'image/jpg' | 'image/webp' | 'image/gif';
        dataUrl: string;
      }>;
      blockedRegistrations: Array<{
        key: string;
        kind: 'ip' | 'phone' | 'phone_prefix';
        reason: string;
        blockedAt: string;
      }>;
      registrationIps: Array<{
        ip: string;
        userId: string;
        phone: string;
        createdAt: string;
      }>;
    }>('/api/admin/cloud/export', {}, true);
  },

  adminRestoreCloud(payload: {
    users: unknown[];
    phoneUsers?: unknown[];
    addresses: unknown[];
    products: unknown[];
    trackingPhotos: unknown[];
    commissionHistory?: unknown[];
    withdrawalRequests?: unknown[];
    withdrawalCodeHash?: string;
    branding?: { companyName: string; logoUrl: string; logoDataUrl?: string };
    uploadedMedia?: unknown[];
    blockedRegistrations?: unknown[];
    registrationIps?: unknown[];
  }) {
    return apiRequest<{
      restoredUsers: number;
      restoredAddresses: number;
      restoredProducts: number;
      restoredPhotos: number;
      restoredHistory?: number;
      restoredWithdrawals?: number;
      restoredMedia?: number;
      restoredBranding?: boolean;
      restoredBlocks?: number;
      restoredRegistrationIps?: number;
    }>(
      '/api/admin/cloud/restore',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminGetSecurityBlocks() {
    return apiRequest<{
      blocks: Array<{
        key: string;
        kind: string;
        reason: string;
        blocked_at: string;
      }>;
    }>('/api/admin/security/blocks', {}, true);
  },

  adminBlockIp(ip: string, reason?: string) {
    return apiRequest<{
      ok: boolean;
      blocks: Array<{
        key: string;
        kind: string;
        reason: string;
        blocked_at: string;
      }>;
    }>(
      '/api/admin/security/block',
      {
        method: 'POST',
        body: JSON.stringify({ ip, reason }),
      },
      true
    );
  },

  adminUnblockSecurityKey(key: string) {
    return apiRequest<{ ok: boolean; removed: boolean }>(
      '/api/admin/security/unblock',
      {
        method: 'POST',
        body: JSON.stringify({ key }),
      },
      true
    );
  },

  adminGetWithdrawals(q = '', status: 'all' | WithdrawalStatus = 'all') {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (status !== 'all') params.set('status', status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiRequest<{
      codeConfig: WithdrawalCodeConfig;
      requests: AdminWithdrawalRequestRecord[];
    }>(`/api/admin/withdrawals${qs}`, {}, true);
  },

  adminUpdateWithdrawalCode(payload: { code?: string; clearCode?: boolean }) {
    return apiRequest<{ codeConfig: WithdrawalCodeConfig }>(
      '/api/admin/withdrawals/code',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminUpdateWithdrawalStatus(
    id: string,
    payload: { status: WithdrawalStatus; adminNote?: string }
  ) {
    return apiRequest<{ request: AdminWithdrawalRequestRecord }>(
      `/api/admin/withdrawals/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminGetBranding() {
    return apiRequest<{ branding: CompanyBranding }>('/api/admin/branding', {}, true);
  },

  adminUploadBrandLogo(payload: { filename: string; dataUrl: string }) {
    return apiRequest<{ logoUrl: string }>(
      '/api/admin/branding/upload-logo',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  adminUpdateBranding(payload: CompanyBranding) {
    return apiRequest<{ branding: CompanyBranding }>(
      '/api/admin/branding',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      true
    );
  },
};
