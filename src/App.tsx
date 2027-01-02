import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Grid2x2,
  Heart,
  Home,
  Lock,
  ShoppingCart,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, getAuthToken, setAuthToken } from './lib/api';
import { auth } from './firebase';
import {
  deleteAddressFromFirestore,
  listPublicCloudProducts,
  loadUserCloudSnapshot,
  subscribeUserCloudActivity,
  syncAccountSnapshotToFirestore,
  syncAddressToFirestore,
  syncCartItemToFirestore,
  syncCommissionHistoryToFirestore,
  syncOrderToFirestore,
  syncUserProfileToFirestore,
  syncWishlistItemToFirestore,
} from './lib/firestoreSync';
import { useFirebase } from './components/FirebaseProvider';
import { ThemeToggle } from './components/ThemeToggle';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { useBranding } from './lib/branding';
import { useLanguage } from './lib/i18n';
import { PRODUCTS, type Product } from './shared/catalog';
import {
  COMMISSION_PACKAGES,
  getCommissionPackage,
  type CommissionPackageId,
} from './shared/commission';
import {
  isSyntheticPhoneEmail,
  isValidClientFirebaseUser,
} from './shared/firebasePhoneAuth';
import type {
  Address,
  AppNotification,
  CartItem,
  ConfirmedOrderRecord,
  HydratedCartItem,
  Order,
  ProfileSubView,
  SelectedCategoryFilter,
  User,
  ViewKey,
  WishlistEntry,
} from './types';
import { KalaKartLotusLogo } from './components/ArtisanalArtwork';
import { AuthPanel } from './components/AuthPanel';
import {
  CartView,
  CheckoutView,
  CommissionPackageModal,
  OrderCountdownModal,
  WishlistView,
} from './components/CartCheckoutViews';
import { ProfileView, TrackOrderView } from './components/AccountAndOrderViews';
import { CategoriesView, HomeView, ProductDetailView } from './components/StorefrontViews';

export default function App() {
  const { branding } = useBranding();
  const [view, setView] = useState<ViewKey>('home');
  const [previousView, setPreviousView] = useState<ViewKey>('home');
  const [profileSubView, setProfileSubView] = useState<ProfileSubView>('menu');

  const [user, setUser] = useState<User | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [confirmedHistory, setConfirmedHistory] = useState<ConfirmedOrderRecord[]>([]);
  const [wishlistEntries, setWishlistEntries] = useState<WishlistEntry[]>([]);
  const wishlistIds = wishlistEntries.map((entry) => entry.productId);

  const [products, setProducts] = useState<Product[]>(PRODUCTS);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<SelectedCategoryFilter>('All');
  const [selectedProduct, setSelectedProduct] = useState<Product>(PRODUCTS[0]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingCheckoutAfterAuth, setPendingCheckoutAfterAuth] = useState(false);
  const [showPackageSelectModal, setShowPackageSelectModal] = useState(false);
  const [selectedCommissionPkgId, setSelectedCommissionPkgId] =
    useState<CommissionPackageId>('pkg1');
  const [customOrderAmount, setCustomOrderAmount] = useState<string>('');
  const [packageModalError, setPackageModalError] = useState<string | null>(null);
  const [showConfirmCountdown, setShowConfirmCountdown] = useState(false);
  const [cartOrderError, setCartOrderError] = useState<string | null>(null);
  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const [frozenModalOpen, setFrozenModalOpen] = useState(false);
  const [frozenAttentionTick, setFrozenAttentionTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const { firebaseUser, authReady, signOutFirebase } = useFirebase();
  const { lang, t, productCopy, packageCopy, orderStatusLabel } = useLanguage();

  const isAccountFrozen = user?.accountStatus === 'frozen';
  const activeFirebaseUid =
    authReady && isValidClientFirebaseUser(firebaseUser) && firebaseUser
      ? firebaseUser.uid
      : null;
  const [sessionResolved, setSessionResolved] = useState(false);
  const sessionRestoreAttemptedRef = useRef(false);
  const kk106ClickPendingRef = useRef(false);
  const redirectedToLoginRef = useRef(false);
  const userBalanceRef = useRef<number | undefined>(undefined);
  userBalanceRef.current = user?.balance;
  const viewRef = useRef<ViewKey>(view);
  viewRef.current = view;

  async function syncCurrentUserStatus(forceHistoryRefresh = false) {
    if (!user) return;
    try {
      const me = await api.getProfile();
      const balanceChanged =
        userBalanceRef.current !== undefined && me.user.balance !== userBalanceRef.current;
      userBalanceRef.current = me.user.balance;
      setUser((prev) => {
        if (!prev) return me.user;
        if (
          prev.accountStatus === me.user.accountStatus &&
          prev.balance === me.user.balance &&
          prev.vipLevel === me.user.vipLevel &&
          prev.creditScore === me.user.creditScore &&
          prev.name === me.user.name &&
          prev.email === me.user.email &&
          prev.phone === me.user.phone
        ) {
          return prev;
        }
        return me.user;
      });
      if (
        (forceHistoryRefresh || balanceChanged || viewRef.current === 'cart') &&
        me.user.accountStatus !== 'frozen'
      ) {
        const [histRes, notifRes] = await Promise.all([
          api.getCommissionHistory().catch(() => null),
          api.getNotifications().catch(() => null),
        ]);
        if (histRes) setConfirmedHistory(histRes.history);
        if (notifRes) setNotifications(notifRes.notifications);
      }
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401) {
        setAuthToken(null);
        setUser(null);
      }
    }
  }

  const prevAccountStatusRef = useRef<User['accountStatus'] | undefined>(undefined);

  useEffect(() => {
    const prevStatus = prevAccountStatusRef.current;
    const nextStatus = user?.accountStatus;
    prevAccountStatusRef.current = nextStatus;

    if (prevStatus === 'frozen' && nextStatus === 'active') {
      void hydrateAccountData([], []).catch(() => {});
      showToast(t.accountActiveToast);
    }
  }, [user?.accountStatus]);

  useEffect(() => {
    if (isAccountFrozen) {
      setFrozenModalOpen(true);
    } else {
      setFrozenModalOpen(false);
    }
  }, [isAccountFrozen]);

  useEffect(() => {
    if (user?.id && view === 'cart') {
      void syncCurrentUserStatus(true);
    }
  }, [user?.id, view]);

  useEffect(() => {
    if (!user?.id) return;
    const currentUserId = user.id;

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('kalakart-account-sync');
      channel.onmessage = (event) => {
        if (event.data?.userId === currentUserId) {
          void syncCurrentUserStatus(Boolean(event.data?.commissionHistoryUpdated));
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncCurrentUserStatus(true);
      }
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const interval = window.setInterval(() => {
      void syncCurrentUserStatus();
    }, 2500);

    return () => {
      channel?.close();
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(interval);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!isAccountFrozen) return;

    function blockAndShowFrozen(e: Event) {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-frozen-modal="true"]')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setFrozenModalOpen(true);
      setFrozenAttentionTick((t) => t + 1);
    }

    document.addEventListener('click', blockAndShowFrozen, true);
    document.addEventListener('submit', blockAndShowFrozen, true);
    return () => {
      document.removeEventListener('click', blockAndShowFrozen, true);
      document.removeEventListener('submit', blockAndShowFrozen, true);
    };
  }, [isAccountFrozen]);

  useEffect(() => {
    if (user) return;
    if (!sessionResolved && getAuthToken()) return;

    function redirectGuestToLogin(e: Event) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest('[data-auth-panel="true"]') ||
          target.closest('[data-language-switcher="true"]') ||
          target.closest('[data-pwa-install="true"]') ||
          target.closest('[data-theme-toggle="true"]'))
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      redirectedToLoginRef.current = true;
      setAuthModalOpen(false);
      setShowNotifications(false);
      setProfileSubView('menu');
      setView('profile');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    document.addEventListener('click', redirectGuestToLogin, true);
    document.addEventListener('submit', redirectGuestToLogin, true);
    return () => {
      document.removeEventListener('click', redirectGuestToLogin, true);
      document.removeEventListener('submit', redirectGuestToLogin, true);
    };
  }, [user, sessionResolved]);

  function showToast(message: string) {
    setToast(message);
  }

  async function refreshCatalog() {
    try {
      const [res, cloudProducts] = await Promise.all([
        api.getCatalog(),
        listPublicCloudProducts().catch(() => []),
      ]);
      const baseProducts = res.products.length > 0 ? [...res.products] : [...PRODUCTS];
      const existingIds = new Set(baseProducts.map((p) => p.id));
      const existingCodes = new Set(baseProducts.map((p) => p.code.toUpperCase()));
      for (const cp of cloudProducts) {
        if (!cp.wishlistOnly && !existingIds.has(cp.id) && !existingCodes.has(cp.code.toUpperCase())) {
          baseProducts.push(cp);
          existingIds.add(cp.id);
          existingCodes.add(cp.code.toUpperCase());
        }
      }
      if (baseProducts.length > 0) {
        setProducts(baseProducts);
        setSelectedProduct((prev) => {
          const updated = baseProducts.find((p) => p.id === prev.id);
          return updated ?? baseProducts[0];
        });
      }
    } catch {
      // keep existing catalog snapshot on transient errors
    }
  }

  useEffect(() => {
    refreshCatalog();

    let catalogChannel: BroadcastChannel | null = null;
    try {
      catalogChannel = new BroadcastChannel('kalakart-catalog-sync');
      catalogChannel.onmessage = () => {
        void refreshCatalog();
      };
    } catch {
      // BroadcastChannel unavailable
    }
    return () => {
      catalogChannel?.close();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    setCartOrderError(null);
  }, [cartItems, view]);

  const hydratedCart: HydratedCartItem[] = cartItems
    .map((ci) => {
      const product = products.find((p) => p.id === ci.productId);
      return product ? { product, quantity: ci.quantity } : null;
    })
    .filter((x): x is HydratedCartItem => Boolean(x));

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  async function hydrateAccountData(
    guestCart: CartItem[],
    guestWishlist: string[],
    firebaseUidOverride?: string | null
  ) {
    let syncedCart =
      guestCart.length > 0
        ? (await api.syncCart(guestCart)).items
        : (await api.getCart()).items;

    for (const pid of guestWishlist) {
      await api.toggleWishlist(pid).catch(() => {});
    }

    const [wishRes, addrRes, ordRes, notifRes, histRes] = await Promise.all([
      api.getWishlist(),
      api.getAddresses(),
      api.getOrders(),
      api.getNotifications(),
      api.getCommissionHistory().catch(() => ({ history: [] })),
    ]);

    let finalWishlist = wishRes.items;
    let finalAddresses = addrRes.addresses;
    let finalOrders = ordRes.orders;
    let finalConfirmedHistory = histRes.history;

    const cloudUid =
      firebaseUidOverride ??
      activeFirebaseUid ??
      (isValidClientFirebaseUser(auth.currentUser) && auth.currentUser
        ? auth.currentUser.uid
        : null);

    if (
      cloudUid &&
      (finalAddresses.length === 0 ||
        finalWishlist.length === 0 ||
        syncedCart.length === 0 ||
        finalOrders.length === 0 ||
        finalConfirmedHistory.length === 0)
    ) {
      const cloud = await loadUserCloudSnapshot(cloudUid).catch(() => null);
      if (cloud) {
        if (finalAddresses.length === 0 && cloud.addresses.length > 0) {
          const restoredAddresses: Address[] = [];
          for (const addr of cloud.addresses) {
            try {
              const created = await api.createAddress({
                label: addr.label,
                recipientName: addr.recipientName,
                street: addr.street,
                city: addr.city,
                postalCode: addr.postalCode,
                phone: addr.phone,
                deliveryId: addr.deliveryId,
                isDefault: addr.isDefault,
              });
              restoredAddresses.push(created.address);
            } catch {
              // skip invalid/unreachable restore entries
            }
          }
          if (restoredAddresses.length > 0) {
            finalAddresses = restoredAddresses;
          }
        }

        if (finalWishlist.length === 0 && cloud.wishlist.length > 0) {
          for (const entry of cloud.wishlist) {
            try {
              const added = await api.addToWishlist(entry.productId);
              finalWishlist = added.items;
            } catch {
              // skip missing product
            }
          }
        }

        if (syncedCart.length === 0 && cloud.cart.length > 0) {
          for (const item of cloud.cart) {
            try {
              const updated = await api.setCartItem(item.productId, item.quantity);
              syncedCart = updated.items;
            } catch {
              // skip missing product
            }
          }
        }

        if (finalOrders.length === 0 && cloud.orders.length > 0) {
          finalOrders = cloud.orders;
        }

        if (finalConfirmedHistory.length === 0 && cloud.commissionHistory.length > 0) {
          finalConfirmedHistory = cloud.commissionHistory;
        }
      }
    }

    setCartItems(syncedCart);
    setWishlistEntries(finalWishlist);
    setAddresses(finalAddresses);
    setOrders(finalOrders);
    setConfirmedHistory(finalConfirmedHistory);
    setNotifications(notifRes.notifications);
  }

  useEffect(() => {
    if (!authReady || user || sessionRestoreAttemptedRef.current) {
      return;
    }
    sessionRestoreAttemptedRef.current = true;

    async function restoreSession() {
      try {
        const existingToken = getAuthToken();
        if (existingToken) {
          try {
            const me = await api.getProfile();
            const restoredUser =
              !me.user.email &&
              firebaseUser?.emailVerified &&
              firebaseUser.email &&
              !isSyntheticPhoneEmail(firebaseUser.email)
                ? { ...me.user, email: firebaseUser.email }
                : isSyntheticPhoneEmail(me.user.email)
                  ? { ...me.user, email: '' }
                  : me.user;
            setUser(restoredUser);
            if (me.user.accountStatus !== 'frozen') {
              await hydrateAccountData(
                [],
                [],
                isValidClientFirebaseUser(firebaseUser) && firebaseUser
                  ? firebaseUser.uid
                  : null
              );
            }
            return;
          } catch {
            setAuthToken(null);
          }
        }

        if (isValidClientFirebaseUser(firebaseUser) && firebaseUser) {
          try {
            const idToken = await firebaseUser.getIdToken();
            const res = await api.loginWithFirebase({ idToken, mode: 'login' });
            setAuthToken(res.token);
            setUser(
              isSyntheticPhoneEmail(res.user.email)
                ? { ...res.user, email: '' }
                : res.user
            );
            if (res.user.accountStatus !== 'frozen') {
              await hydrateAccountData([], [], firebaseUser.uid);
            }
          } catch {
            setAuthToken(null);
          }
        }
      } finally {
        setSessionResolved(true);
      }
    }

    void restoreSession();
  }, [authReady, firebaseUser?.uid]);

  useEffect(() => {
    if (!activeFirebaseUid || !user || user.accountStatus === 'frozen') {
      return;
    }

    const loginMethod: 'google' | 'phone_linked' = isSyntheticPhoneEmail(firebaseUser?.email)
      ? 'phone_linked'
      : 'google';

    void syncAccountSnapshotToFirestore(activeFirebaseUid, {
      user,
      addresses,
      wishlist: wishlistEntries,
      cart: cartItems,
      orders,
      commissionHistory: confirmedHistory,
      loginMethod,
    }).catch(() => {});

    const unsubscribe = subscribeUserCloudActivity(activeFirebaseUid);
    return () => {
      unsubscribe();
    };
  }, [activeFirebaseUid, user?.id]);

  async function handleAuthSuccess(loggedInUser: User, token: string) {
    setAuthToken(token);
    setUser(loggedInUser);
    setAuthModalOpen(false);

    if (loggedInUser.accountStatus === 'frozen') {
      setPendingCheckoutAfterAuth(false);
      setFrozenModalOpen(true);
      return;
    }

    const guestCart = [...cartItems];
    const guestWishlist = [...wishlistIds];

    await hydrateAccountData(
      guestCart,
      guestWishlist,
      isValidClientFirebaseUser(auth.currentUser) && auth.currentUser
        ? auth.currentUser.uid
        : activeFirebaseUid
    );
    showToast(lang === 'hi' ? `वापसी पर स्वागत है, ${loggedInUser.name}!` : `Welcome back, ${loggedInUser.name}!`);

    if (pendingCheckoutAfterAuth) {
      setPendingCheckoutAfterAuth(false);
      redirectedToLoginRef.current = false;
      setView('checkout');
    } else if (redirectedToLoginRef.current) {
      redirectedToLoginRef.current = false;
      setView('home');
    }
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setAddresses([]);
    setOrders([]);
    setActiveOrder(null);
    setNotifications([]);
    setCartItems([]);
    setConfirmedHistory([]);
    setWishlistEntries([]);
    setProfileSubView('menu');
    void signOutFirebase().catch(() => {});
    showToast(t.signedOutToast);
  }

  function navigateTo(nextView: ViewKey) {
    kk106ClickPendingRef.current = false;
    if (nextView !== view) {
      setPreviousView(view);
      setView(nextView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleOpenProduct(product: Product) {
    kk106ClickPendingRef.current = false;
    setSelectedProduct(product);
    navigateTo('product');
  }

  async function recoverFirebaseSessionIfAvailable(): Promise<boolean> {
    if (!isValidClientFirebaseUser(firebaseUser) || !firebaseUser) {
      return false;
    }
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await api.loginWithFirebase({ idToken, mode: 'login' });
      setAuthToken(res.token);
      setUser(
        isSyntheticPhoneEmail(res.user.email)
          ? { ...res.user, email: '' }
          : res.user
      );
      return true;
    } catch {
      return false;
    }
  }

  async function handleToggleWishlist(productId: string) {
    if (!user) {
      const exists = wishlistIds.includes(productId);
      setWishlistEntries((prev) =>
        exists
          ? prev.filter((item) => item.productId !== productId)
          : [{ productId, createdAt: new Date().toISOString() }, ...prev]
      );
      showToast(exists ? t.removedFromWishlistToast : t.savedToWishlistToast);
      return;
    }

    try {
      const res = await api.toggleWishlist(productId);
      setWishlistEntries(res.items);
      showToast(res.wishlisted ? t.savedToWishlistToast : t.removedFromWishlistToast);
      if (activeFirebaseUid) {
        void syncWishlistItemToFirestore(activeFirebaseUid, productId, res.wishlisted).catch(
          () => {}
        );
      }
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401 && (await recoverFirebaseSessionIfAvailable())) {
        const retried = await api.toggleWishlist(productId).catch(() => null);
        if (retried) {
          setWishlistEntries(retried.items);
          showToast(
            retried.wishlisted ? t.savedToWishlistToast : t.removedFromWishlistToast
          );
          if (activeFirebaseUid) {
            void syncWishlistItemToFirestore(
              activeFirebaseUid,
              productId,
              retried.wishlisted
            ).catch(() => {});
          }
          return;
        }
      }
      showToast(err instanceof Error ? err.message : 'Unable to update wishlist.');
    }
  }

  async function handleAddToWishlist(productId: string) {
    if (!user) {
      const now = new Date().toISOString();
      setWishlistEntries((prev) => [
        { productId, createdAt: now },
        ...prev.filter((item) => item.productId !== productId),
      ]);
      showToast(t.addedToWishlistToast);
      return;
    }

    try {
      const res = await api.addToWishlist(productId);
      setWishlistEntries(res.items);
      showToast(t.addedToWishlistToast);
      if (activeFirebaseUid) {
        void syncWishlistItemToFirestore(activeFirebaseUid, productId, true).catch(() => {});
      }
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401 && (await recoverFirebaseSessionIfAvailable())) {
        const retried = await api.addToWishlist(productId).catch(() => null);
        if (retried) {
          setWishlistEntries(retried.items);
          showToast(t.addedToWishlistToast);
          if (activeFirebaseUid) {
            void syncWishlistItemToFirestore(activeFirebaseUid, productId, true).catch(() => {});
          }
          return;
        }
      }
      showToast(err instanceof Error ? err.message : 'Unable to save to wishlist.');
    }
  }

  async function handleAddToCart(
    product: Product,
    quantity = 1,
    redirectToCart = false
  ): Promise<boolean> {
    const isKK106 = product.code.trim().toUpperCase() === 'KK-106';
    if (isKK106) {
      if (!kk106ClickPendingRef.current) {
        kk106ClickPendingRef.current = true;
        return false;
      }
      kk106ClickPendingRef.current = false;
    } else {
      kk106ClickPendingRef.current = false;
    }

    const safeQuantity = Math.max(1, Math.min(50, Math.round(quantity) || 1));
    const existingQty = cartItems.find((i) => i.productId === product.id)?.quantity ?? 0;
    const nextQty = Math.min(50, existingQty + safeQuantity);

    const localizedProductTitle = productCopy(product).title;
    const addedCartMsg =
      lang === 'hi'
        ? `${localizedProductTitle} कार्ट में जोड़ा गया`
        : `Added ${localizedProductTitle} to cart`;

    const applyGuestCartAdd = () => {
      setCartItems((prev) => {
        const current = prev.find((i) => i.productId === product.id)?.quantity ?? 0;
        const updatedQty = Math.min(50, current + safeQuantity);
        const exists = prev.some((i) => i.productId === product.id);
        if (exists) {
          return prev.map((i) =>
            i.productId === product.id ? { ...i, quantity: updatedQty } : i
          );
        }
        return [...prev, { productId: product.id, quantity: updatedQty }];
      });
      showToast(addedCartMsg);
      if (redirectToCart) {
        navigateTo('cart');
      }
    };

    if (!user) {
      applyGuestCartAdd();
      return true;
    }

    try {
      const res = await api.setCartItem(product.id, nextQty);
      setCartItems(res.items);
      showToast(addedCartMsg);
      if (redirectToCart) {
        navigateTo('cart');
      }
      if (activeFirebaseUid) {
        void syncCartItemToFirestore(activeFirebaseUid, product.id, nextQty).catch(() => {});
      }
      return true;
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401) {
        const recovered = await recoverFirebaseSessionIfAvailable();
        if (recovered) {
          try {
            const retried = await api.setCartItem(product.id, nextQty);
            setCartItems(retried.items);
            showToast(addedCartMsg);
            if (redirectToCart) {
              navigateTo('cart');
            }
            if (activeFirebaseUid) {
              void syncCartItemToFirestore(activeFirebaseUid, product.id, nextQty).catch(() => {});
            }
            return true;
          } catch {
            // fall through to guest cart fallback below
          }
        }
        setAuthToken(null);
        setUser(null);
        applyGuestCartAdd();
        return true;
      }
      showToast(err instanceof Error ? err.message : 'Unable to add item to cart.');
      return false;
    }
  }

  async function handleUpdateCartQuantity(productId: string, quantity: number) {
    if (!user) {
      setCartItems((prev) =>
        quantity <= 0
          ? prev.filter((i) => i.productId !== productId)
          : prev.map((i) => (i.productId === productId ? { ...i, quantity } : i))
      );
      return;
    }

    const boundedQty = Math.max(0, quantity);
    try {
      const res = await api.setCartItem(productId, boundedQty);
      setCartItems(res.items);
      if (activeFirebaseUid) {
        void syncCartItemToFirestore(activeFirebaseUid, productId, boundedQty).catch(() => {});
      }
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401 && (await recoverFirebaseSessionIfAvailable())) {
        const retried = await api.setCartItem(productId, boundedQty).catch(() => null);
        if (retried) {
          setCartItems(retried.items);
          if (activeFirebaseUid) {
            void syncCartItemToFirestore(activeFirebaseUid, productId, boundedQty).catch(() => {});
          }
          return;
        }
      }
      showToast(err instanceof Error ? err.message : 'Unable to update cart quantity.');
    }
  }

  async function refreshUserAndGet(): Promise<User | null> {
    if (!user) return null;
    try {
      const me = await api.getProfile();
      setUser(me.user);
      return me.user;
    } catch {
      return user;
    }
  }

  async function refreshBalanceAndGet(): Promise<number> {
    const latest = await refreshUserAndGet();
    return latest?.balance ?? 0;
  }

  function handleConfirmOrder() {
    setCartOrderError(null);
    setPackageModalError(null);
    setCustomOrderAmount('');
    if (hydratedCart.length === 0) return;
    setShowPackageSelectModal(true);
  }

  async function handleConfirmSelectedPackage() {
    setCartOrderError(null);
    setPackageModalError(null);
    if (hydratedCart.length === 0) return;

    const rawAmount = Number(customOrderAmount);
    if (!customOrderAmount.trim() || !Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 10000000) {
      setPackageModalError(
        lang === 'hi'
          ? 'कृपया मान्य ऑर्डर राशि दर्ज करें।'
          : 'Please enter a valid order amount.'
      );
      return;
    }
    const orderAmountValue = Math.round(rawAmount * 100) / 100;

    setConfirmingOrder(true);
    try {
      const latestUser = await refreshUserAndGet();
      const latestBalance = latestUser?.balance ?? 0;
      if (latestBalance < orderAmountValue) {
        setPackageModalError(t.notEnoughBalanceToast);
        setCartOrderError(t.notEnoughBalanceToast);
        showToast(t.notEnoughBalanceToast);
        return;
      }
      setShowPackageSelectModal(false);
      setShowConfirmCountdown(true);
    } finally {
      setConfirmingOrder(false);
    }
  }

  function handleProceedToCheckout() {
    if (!user) {
      setPendingCheckoutAfterAuth(true);
      setAuthModalOpen(true);
      return;
    }
    navigateTo('checkout');
  }

  async function handleAddAddress(payload: Omit<Address, 'id'>): Promise<Address> {
    const res = await api.createAddress(payload);
    const refreshed = await api.getAddresses();
    setAddresses(refreshed.addresses);
    if (activeFirebaseUid) {
      await syncAddressToFirestore(activeFirebaseUid, res.address).catch(() => {});
    }
    showToast(t.deliveryAddressSavedToast);
    return res.address;
  }

  async function handleSetDefaultAddress(id: string) {
    await api.setDefaultAddress(id);
    const refreshed = await api.getAddresses();
    setAddresses(refreshed.addresses);
    if (activeFirebaseUid) {
      for (const addr of refreshed.addresses) {
        await syncAddressToFirestore(activeFirebaseUid, addr).catch(() => {});
      }
    }
    showToast(t.defaultAddressUpdatedToast);
  }

  async function handleDeleteAddress(id: string) {
    await api.deleteAddress(id);
    const refreshed = await api.getAddresses();
    setAddresses(refreshed.addresses);
    if (activeFirebaseUid) {
      await deleteAddressFromFirestore(activeFirebaseUid, id).catch(() => {});
    }
    showToast(t.addressRemovedToast);
  }

  async function handleUpdateProfile(payload: {
    name?: string;
    phone?: string;
    defaultPaymentMethod?: string;
  }) {
    const res = await api.updateProfile(payload);
    setUser(res.user);
    if (activeFirebaseUid) {
      await syncUserProfileToFirestore(activeFirebaseUid, res.user, {
        loginMethod: isSyntheticPhoneEmail(firebaseUser?.email)
          ? 'phone_linked'
          : 'google',
      }).catch((err) => {
        console.error('Failed to sync updated profile to Firestore:', err);
      });
    }
    showToast(t.profileSavedToast);
  }

  async function handlePlaceOrder(payload: {
    shippingName: string;
    shippingAddress: string;
    paymentMethod: string;
    addressId?: string;
  }) {
    const previousCart = [...cartItems];
    const res = await api.createOrder(payload);
    setOrders((prev) => [res.order, ...prev]);
    setActiveOrder(res.order);
    setCartItems([]);
    if (activeFirebaseUid) {
      await syncOrderToFirestore(activeFirebaseUid, res.order).catch(() => {});
      for (const item of previousCart) {
        await syncCartItemToFirestore(activeFirebaseUid, item.productId, 0).catch(() => {});
      }
    }
    const notifRes = await api.getNotifications();
    setNotifications(notifRes.notifications);
    setView('track-order');
    showToast(
      lang === 'hi'
        ? `ऑर्डर ${res.order.id} दर्ज हो गया!`
        : `Order ${res.order.id} placed!`
    );
  }

  async function handleAdvanceOrder(orderId: string) {
    const res = await api.advanceOrder(orderId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
    setActiveOrder(res.order);
    if (activeFirebaseUid) {
      await syncOrderToFirestore(activeFirebaseUid, res.order).catch(() => {});
    }
    const localizedStatus = orderStatusLabel(res.order.status);
    showToast(
      lang === 'hi'
        ? `ऑर्डर स्थिति अपडेट हुई: ${localizedStatus}`
        : `Order status updated to ${localizedStatus}`
    );
  }

  async function handleOpenNotifications() {
    setShowNotifications(true);
    if (user && unreadCount > 0) {
      await api.markNotificationsRead().catch(() => {});
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF4EC] text-[#1F1614] overflow-x-clip">
      {/* Desktop Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="hidden md:block sticky top-0 z-30 bg-[#FAF4EC]/95 backdrop-blur-md border-b border-[#E7DACB]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Wordmark only */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <KalaKartLotusLogo className="w-7 h-7" />
            <span className="font-display text-2xl font-bold tracking-tight text-[#6B1A1E]">
              {branding.companyName}
            </span>
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="flex items-center gap-7 text-sm font-medium text-[#5A423B]">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                view === 'home'
                  ? 'border-[#6B1A1E] text-[#6B1A1E] font-semibold'
                  : 'border-transparent hover:text-[#1F1614]'
              }`}
            >
              {t.navHome}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('categories')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                view === 'categories'
                  ? 'border-[#6B1A1E] text-[#6B1A1E] font-semibold'
                  : 'border-transparent hover:text-[#1F1614]'
              }`}
            >
              {t.navCategories}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('wishlist')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                view === 'wishlist'
                  ? 'border-[#6B1A1E] text-[#6B1A1E] font-semibold'
                  : 'border-transparent hover:text-[#1F1614]'
              }`}
            >
              {t.navWishlist}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('cart')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors tabular-nums ${
                view === 'cart' || view === 'checkout'
                  ? 'border-[#6B1A1E] text-[#6B1A1E] font-semibold'
                  : 'border-transparent hover:text-[#1F1614]'
              }`}
            >
              {t.navCart} ({cartCount})
            </button>
          </nav>

          {/* Zone 3: Install App + Theme switch + Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="surface" />
            <ThemeToggle variant="surface" />
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setProfileSubView('menu');
                  navigateTo('profile');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <UserIcon className="w-4 h-4" />
                <span>{t.navProfile} · {user.name.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {t.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-12">
        {view === 'home' && (
          <HomeView
            products={products}
            user={user}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            wishlistIds={wishlistIds}
            onToggleWishlist={handleToggleWishlist}
            onOpenProduct={handleOpenProduct}
            onOpenCategories={() => navigateTo('categories')}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            unreadNotifications={unreadCount}
            onOpenNotifications={handleOpenNotifications}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenProfile={() => {
              setProfileSubView('menu');
              navigateTo('profile');
            }}
          />
        )}

        {view === 'categories' && (
          <CategoriesView
            products={products}
            wishlistIds={wishlistIds}
            onBack={() => navigateTo('home')}
            onToggleWishlist={handleToggleWishlist}
            onOpenProduct={handleOpenProduct}
            onAddToCart={(product, quantity) => handleAddToCart(product, quantity, true)}
          />
        )}

        {view === 'product' && (
          <ProductDetailView
            product={selectedProduct}
            allProducts={products}
            isWishlisted={wishlistIds.includes(selectedProduct.id)}
            onBack={() => navigateTo(previousView === 'product' ? 'home' : previousView)}
            onToggleWishlist={handleToggleWishlist}
            onAddToCart={handleAddToCart}
            onOpenProduct={handleOpenProduct}
          />
        )}

        {view === 'wishlist' && (
          <WishlistView
            products={products}
            wishlistEntries={wishlistEntries}
            wishlistIds={wishlistIds}
            onAddToWishlist={handleAddToWishlist}
            onOpenProduct={handleOpenProduct}
            onExplore={() => navigateTo('home')}
          />
        )}

        {view === 'cart' && (
          <CartView
            items={hydratedCart}
            products={products}
            confirmedHistory={confirmedHistory}
            orderError={cartOrderError}
            confirmingOrder={confirmingOrder}
            onUpdateQuantity={handleUpdateCartQuantity}
            onConfirmOrder={handleConfirmOrder}
            onProceedToCheckout={handleProceedToCheckout}
            onContinueShopping={() => navigateTo('home')}
            onOpenProduct={handleOpenProduct}
          />
        )}

        {view === 'checkout' && user && (
          <CheckoutView
            user={user}
            items={hydratedCart}
            addresses={addresses}
            onBack={() => navigateTo('cart')}
            onAddAddress={handleAddAddress}
            onEnsureFreshBalance={refreshBalanceAndGet}
            onOrderErrorToast={showToast}
            onPlaceOrder={handlePlaceOrder}
          />
        )}

        {view === 'track-order' && activeOrder && (
          <TrackOrderView
            order={activeOrder}
            onBack={() => {
              setProfileSubView('orders');
              navigateTo('profile');
            }}
            onAdvanceOrder={handleAdvanceOrder}
          />
        )}

        {view === 'profile' && (
          <ProfileView
            user={user}
            subView={profileSubView}
            onChangeSubView={setProfileSubView}
            orders={orders}
            confirmedHistory={confirmedHistory}
            products={products}
            addresses={addresses}
            wishlistCount={wishlistIds.length}
            onAuthSuccess={handleAuthSuccess}
            onLogout={handleLogout}
            onUpdateProfile={handleUpdateProfile}
            onAddAddress={handleAddAddress}
            onSetDefaultAddress={handleSetDefaultAddress}
            onDeleteAddress={handleDeleteAddress}
            onOpenOrderTrack={(order) => {
              setActiveOrder(order);
              navigateTo('track-order');
            }}
            onOpenProduct={handleOpenProduct}
            onOpenWishlist={() => navigateTo('wishlist')}
          />
        )}
      </main>

      {/* Desktop Footer */}
      <footer className="hidden md:block border-t border-[#E7DACB] bg-[#F5ECE2] py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B544D]">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-bold text-[#6B1A1E]">
              {branding.companyName}
            </span>
            <span>·</span>
            <span>{t.footerTagline}</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setProfileSubView('about');
                navigateTo('profile');
              }}
              className="min-h-[40px] px-3 rounded-lg hover:bg-[#EAE0D3] hover:text-[#1F1614] font-medium transition-colors"
            >
              {t.aboutUs}
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileSubView('tracking-delivery');
                navigateTo('profile');
              }}
              className="min-h-[40px] px-3 rounded-lg hover:bg-[#EAE0D3] hover:text-[#1F1614] font-medium transition-colors"
            >
              {t.trackingDelivery}
            </button>
            <span>{t.footerCopyright.replace(/KalaKart/g, branding.companyName)}</span>
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Tab Bar matching mockup (Home, Categories, Cart, Wishlist, Profile) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E7DACB] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              view === 'home' ? 'text-[#6B1A1E]' : 'text-[#5A423B]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>{t.navHome}</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('categories')}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              view === 'categories' ? 'text-[#6B1A1E]' : 'text-[#5A423B]'
            }`}
          >
            <Grid2x2 className="w-5 h-5" />
            <span>{t.navCategories}</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('cart')}
            className={`relative min-h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              view === 'cart' || view === 'checkout'
                ? 'text-[#6B1A1E]'
                : 'text-[#5A423B]'
            }`}
          >
            <div className="relative">
              <ShoppingCart className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#6B1A1E] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </div>
            <span>{t.navCart}</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('wishlist')}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              view === 'wishlist' ? 'text-[#6B1A1E]' : 'text-[#5A423B]'
            }`}
          >
            <Heart className="w-5 h-5" />
            <span>{t.navWishlist}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfileSubView('menu');
              navigateTo('profile');
            }}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              view === 'profile' || view === 'track-order'
                ? 'text-[#6B1A1E]'
                : 'text-[#5A423B]'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            <span>{t.navProfile}</span>
          </button>
        </div>
      </nav>

      {/* Sign In / Register Modal */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto overscroll-contain flex items-start sm:items-center justify-center p-4 py-6"
        >
          <div className="relative w-full max-w-md my-auto">
            <button
              type="button"
              onClick={() => {
                setAuthModalOpen(false);
                setPendingCheckoutAfterAuth(false);
              }}
              aria-label="Close sign in dialog"
              className="absolute top-3 right-3 z-10 min-w-[44px] min-h-[44px] rounded-full bg-[#F3E9DC] hover:bg-[#E7DACB] flex items-center justify-center text-[#1F1614]"
            >
              <X className="w-4 h-4" />
            </button>
            <AuthPanel
              initialMode="login"
              onSuccess={handleAuthSuccess}
              onCancel={() => {
                setAuthModalOpen(false);
                setPendingCheckoutAfterAuth(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Notifications Drawer */}
      {showNotifications && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white rounded-3xl border border-[#E7DACB] w-full max-w-md max-h-[85dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#6B1A1E]" />
                <h2 className="font-bold text-base text-[#1F1614]">{t.notificationsTitle}</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                aria-label={t.close}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-[#FAF4EC] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user ? (
              <p className="text-sm text-[#76615A] py-4">
                {t.notificationsSignInPrompt}
              </p>
            ) : notifications.length === 0 ? (
              <p className="text-sm text-[#76615A] py-4">{t.notificationsEmpty}</p>
            ) : (
              <div className="space-y-3 max-h-80 overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-3.5"
                  >
                    <p className="text-sm font-semibold text-[#1F1614]">{n.title}</p>
                    <p className="text-xs text-[#5A423B] mt-1 leading-relaxed">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3-Option Commission Package Selection Modal */}
      {showPackageSelectModal && hydratedCart.length > 0 && (
        <CommissionPackageModal
          items={hydratedCart}
          orderAmount={customOrderAmount}
          onChangeOrderAmount={(val) => {
            setCustomOrderAmount(val);
            setPackageModalError(null);
          }}
          selectedPackageId={selectedCommissionPkgId}
          confirming={confirmingOrder}
          error={packageModalError}
          onSelectPackage={(pkgId) => {
            setSelectedCommissionPkgId(pkgId);
            setPackageModalError(null);
          }}
          onConfirmPackage={handleConfirmSelectedPackage}
          onClose={() => {
            if (!confirmingOrder) {
              setShowPackageSelectModal(false);
              setPackageModalError(null);
            }
          }}
        />
      )}

      {/* 30-Second Confirm Order Countdown Modal */}
      {showConfirmCountdown && hydratedCart.length > 0 && (() => {
        const activeCommissionPackage =
          getCommissionPackage(selectedCommissionPkgId) ?? COMMISSION_PACKAGES[0];
        const parsedOrderAmount = Math.round(Number(customOrderAmount) * 100) / 100;
        const confirmedOrderAmount =
          Number.isFinite(parsedOrderAmount) && parsedOrderAmount > 0
            ? parsedOrderAmount
            : 0;
        return (
          <OrderCountdownModal
            items={hydratedCart}
            orderAmount={confirmedOrderAmount}
            commissionPackage={activeCommissionPackage}
            onClose={() => setShowConfirmCountdown(false)}
            onCompleteDone={async () => {
              setShowConfirmCountdown(false);
              const previousCart = [...cartItems];
              if (user) {
                try {
                  const res = await api.claimCommission(
                    previousCart,
                    activeCommissionPackage.id,
                    confirmedOrderAmount
                  );
                  setUser(res.user);
                  setCartItems([]);
                  if (res.historyEntry) {
                    setConfirmedHistory((prev) => [
                      res.historyEntry,
                      ...prev.filter((entry) => entry.id !== res.historyEntry.id),
                    ]);
                  }
                  if (activeFirebaseUid) {
                    if (res.historyEntry) {
                      void syncCommissionHistoryToFirestore(
                        activeFirebaseUid,
                        res.historyEntry
                      ).catch(() => {});
                    }
                    for (const item of previousCart) {
                      void syncCartItemToFirestore(
                        activeFirebaseUid,
                        item.productId,
                        0
                      ).catch(() => {});
                    }
                  }
                  const notifRes = await api.getNotifications();
                  setNotifications(notifRes.notifications);
                  const absDelta = Math.abs(res.commissionEarned).toLocaleString('en-IN');
                  showToast(
                    lang === 'hi'
                      ? `ऑर्डर कन्फर्म (${activeCommissionPackage.percent}%)! ₹${absDelta} आपके बैलेंस में जोड़ा गया।`
                      : `Order confirmed (${activeCommissionPackage.percent}%)! ₹${absDelta} added to your balance.`
                  );
                } catch (err) {
                  const message =
                    err instanceof Error ? err.message : 'Unable to confirm order.';
                  setCartOrderError(message);
                  showToast(message);
                }
              } else {
                const subtotal = confirmedOrderAmount;
                const commissionEarned =
                  Math.round(subtotal * activeCommissionPackage.rate * 100) / 100;
                const localEntry: ConfirmedOrderRecord = {
                  id: `CM-${Date.now()}`,
                  packageId: activeCommissionPackage.id,
                  packageTitle: packageCopy(activeCommissionPackage).title,
                  commissionPercent: activeCommissionPackage.percent,
                  subtotal,
                  commissionEarned,
                  itemCount: hydratedCart.reduce((sum, item) => sum + item.quantity, 0),
                  createdAt: new Date().toISOString(),
                  items: hydratedCart.map(({ product, quantity }) => ({
                    productId: product.id,
                    code: product.code,
                    title: productCopy(product).title,
                    unitPrice: 0,
                    quantity,
                    image: product.image,
                    svgKey: product.svgKey,
                  })),
                };
                setConfirmedHistory((prev) => [localEntry, ...prev]);
                setCartItems([]);
                showToast(
                  lang === 'hi'
                    ? `ऑर्डर कन्फर्म हुआ! ${activeCommissionPackage.percent}% कमीशन अर्जित।`
                    : `Order confirmed! ${activeCommissionPackage.percent}% commission earned.`
                );
              }
            }}
          />
        );
      })()}

      {/* Frozen Account Blocking Pop-Up */}
      {isAccountFrozen && frozenModalOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="frozen-account-title"
          aria-describedby="frozen-account-desc"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto overscroll-contain flex items-start sm:items-center justify-center p-4 py-6"
        >
          <div
            key={frozenAttentionTick}
            data-frozen-modal="true"
            className="bg-white rounded-3xl border-2 border-[#C83E3E] w-full max-w-md max-h-[90dvh] overflow-y-auto my-auto p-5 sm:p-7 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#FDF2F2] border border-[#F2C6C6] flex items-center justify-center text-[#9B1C1C] shrink-0">
                  <Lock className="w-6 h-6" />
                </div>
                <div>
                  <h2
                    id="frozen-account-title"
                    className="font-display text-xl font-bold text-[#9B1C1C]"
                  >
                    {t.accountFrozenTitle}
                  </h2>
                  <p className="text-xs font-medium text-[#76615A] mt-0.5">
                    {t.restrictedByAdmin}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFrozenModalOpen(false)}
                aria-label={t.close}
                className="min-w-[36px] min-h-[36px] rounded-xl hover:bg-[#FAF4EC] flex items-center justify-center text-[#5A423B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#FDF2F2] border border-[#F2C6C6] p-4 space-y-1.5">
              <p
                id="frozen-account-desc"
                className="text-sm font-medium text-[#7B1717] leading-relaxed"
              >
                {t.accountFrozenDesc}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setFrozenModalOpen(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#9B1C1C] hover:bg-[#7B1717] text-white text-sm font-semibold transition-colors"
            >
              {t.okBtn}
            </button>
          </div>
        </div>
      )}

      {/* Action Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 sm:px-5 py-2.5 rounded-2xl sm:rounded-full bg-[#2C1B19] text-white text-xs sm:text-sm font-medium shadow-lg text-center leading-snug"
        >
          {toast}
        </div>
      )}
      {/* Offline Banner */}
      <OfflineIndicator />
    </div>
  );
}
