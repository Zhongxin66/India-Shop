import { useEffect, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  Cloud,
  Download,
  Edit3,
  Landmark,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShoppingCart,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api, setAdminToken } from '../lib/api';
import { useBranding } from '../lib/branding';
import {
  adminDeleteBlockedRegistrationFromFirestore,
  adminGetWithdrawalCodeHashFromFirestore,
  adminListBlockedRegistrationsFromFirestore,
  adminListCloudProducts,
  adminListCloudUsers,
  adminListPhoneUsersFromFirestore,
  adminListRegistrationIpsFromFirestore,
  adminListTrackingPhotosFromFirestore,
  adminListUploadedMediaFromFirestore,
  adminListUserAddresses,
  adminListUserCommissionHistory,
  adminListWithdrawalRequestsFromFirestore,
  adminSaveBlockedRegistrationToFirestore,
  adminSaveBrandingToFirestore,
  adminSaveCommissionHistoryInFirestore,
  adminSavePhoneUserToFirestore,
  adminSaveRegistrationIpToFirestore,
  adminSaveTrackingPhotoToFirestore,
  adminSaveUploadedMediaToFirestore,
  adminSaveWithdrawalCodeHashToFirestore,
  adminSaveWithdrawalRequestToFirestore,
  adminSyncProductToFirestore,
  adminUpdateCloudUserProfile,
  fetchPublicBrandingFromFirestore,
  syncAddressToFirestore,
} from '../lib/firestoreSync';
import { CATEGORIES, PRODUCTS, type CategoryId, type Product } from '../shared/catalog';
import { COMMISSION_PACKAGES, type CommissionPackageId } from '../shared/commission';
import { formatIndianPhoneDisplay } from '../shared/phone';
import type {
  AdminAddressRecord,
  AdminCartOrderUserRecord,
  AdminRole,
  AdminUserRecord,
  AdminWithdrawalRequestRecord,
  StaffAccessConfig,
  TrackingPointPhoto,
  WithdrawalCodeConfig,
  WithdrawalStatus,
} from '../types';
import { KalaKartLotusLogo, ProductMedia } from './ArtisanalArtwork';
import { useFirebase } from './FirebaseProvider';

const ADMIN_GOOGLE_EMAIL = 'longliza199@gmail.com';

type AdminTab =
  | 'users'
  | 'products'
  | 'addresses'
  | 'cart-orders'
  | 'withdrawals'
  | 'branding'
  | 'staff';

const VIP_LEVELS = ['VIP 1', 'VIP 2', 'VIP 3', 'VIP 4', 'VIP 5'];
const CHECKPOINT_STAGES = [
  'Start delivery',
  '10% delivery from company',
  'Middle way from company and user address',
  'Arrive door step',
];

const CHECKPOINT_STAGE_OPTIONS = [
  { num: 1, value: 'Start delivery', label: '1- Start delivery' },
  { num: 2, value: '10% delivery from company', label: '2- 10% delivery from company' },
  {
    num: 3,
    value: 'Middle way from company and user address',
    label: '3- Middle way from company and user address',
  },
  { num: 4, value: 'Arrive door step', label: '4- Arrive door step' },
];
const PRESET_PRODUCT_IMAGES = [
  {
    label: 'Embroidered Cushion',
    path: '/src/assets/images/product_embroidered_cushion_1796291370504.jpg',
  },
  {
    label: 'Brass Elephant',
    path: '/src/assets/images/product_brass_elephant_1796291370650.jpg',
  },
  {
    label: 'Terracotta Pottery',
    path: '/src/assets/images/product_terracotta_pottery_1796291371755.jpg',
  },
  {
    label: 'Kundan Jhumka',
    path: '/src/assets/images/product_kundan_jhumka_1796291372159.jpg',
  },
  {
    label: 'Mughal Brass Lantern',
    path: '/src/assets/images/product_brass_lantern_1796291372296.jpg',
  },
  {
    label: 'Painted Clay Vase',
    path: '/src/assets/images/hero_kalakart_artisan_1796291370173.jpg',
  },
];

interface AdminViewProps {
  hasAdminSession: boolean;
  onAdminAuthChange: (authenticated: boolean) => void;
  onCatalogUpdated: () => Promise<void>;
  onCurrentUserMayHaveChanged: () => Promise<void>;
  onBackToStore: () => void;
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSignedBalance(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-IN');
  return amount < 0 ? `-₹${abs}` : `₹${abs}`;
}

async function downloadCompositeTrackingPhoto(photo: TrackingPointPhoto) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#2C1B19';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  canvas.width = 880;
  canvas.height = 820;

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load tracking photo'));
      img.src = photo.photoUrl;
    });
    ctx.drawImage(img, 0, 0, 880, 820);
  } catch {
    ctx.fillStyle = '#CFE5FB';
    ctx.fillRect(0, 0, 880, 820);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `kalakart-india-map-${photo.trackingCode}.png`;
  link.click();
}

export function AdminView({
  hasAdminSession,
  onAdminAuthChange,
  onCatalogUpdated,
  onCurrentUserMayHaveChanged,
  onBackToStore,
}: AdminViewProps) {
  const { branding, broadcastBrandingUpdate } = useBranding();
  const [statusLoading, setStatusLoading] = useState(!hasAdminSession);
  const [initialized, setInitialized] = useState(true);
  const [usesEnvPasscode, setUsesEnvPasscode] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const { firebaseUser, signInWithGoogle, signOutFirebase } = useFirebase();
  const isCloudAdminConnected = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      firebaseUser.email?.toLowerCase() === ADMIN_GOOGLE_EMAIL
  );

  const [adminRole, setAdminRole] = useState<AdminRole>('admin');
  const [staffAllowSensitive, setStaffAllowSensitive] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudSyncedOnce, setCloudSyncedOnce] = useState(false);
  const [cloudSummary, setCloudSummary] = useState<string | null>(null);

  // Staff Access settings (Full Admin only)
  const [staffConfig, setStaffConfig] = useState<StaffAccessConfig>({
    staffConfigured: false,
    staffUsesEnvPasscode: false,
    allowSensitiveUserEdits: true,
  });
  const [staffConfigLoading, setStaffConfigLoading] = useState(false);
  const [newStaffPasscode, setNewStaffPasscode] = useState('');
  const [staffAllowSensitiveDraft, setStaffAllowSensitiveDraft] = useState(true);
  const [savingStaffConfig, setSavingStaffConfig] = useState(false);

  // Anti-spam blocked IPs & prefixes state (Full Admin only, cloud-synced)
  const [securityBlocks, setSecurityBlocks] = useState<
    Array<{ key: string; kind: string; reason: string; blocked_at: string }>
  >([]);
  const [securityBlocksLoading, setSecurityBlocksLoading] = useState(false);
  const [newBlockIp, setNewBlockIp] = useState('');
  const [newBlockReason, setNewBlockReason] = useState('');
  const [savingSecurityBlock, setSavingSecurityBlock] = useState(false);

  // Withdrawals state (Full Admin only)
  const [withdrawalCodeConfig, setWithdrawalCodeConfig] = useState<WithdrawalCodeConfig>({
    configured: false,
    usesEnvCode: false,
  });
  const [withdrawalRequests, setWithdrawalRequests] = useState<AdminWithdrawalRequestRecord[]>([]);
  const [withdrawalsLoading, setWithdrawalsLoading] = useState(false);
  const [withdrawalSearch, setWithdrawalSearch] = useState('');
  const [withdrawalStatusFilter, setWithdrawalStatusFilter] = useState<'all' | WithdrawalStatus>('all');
  const [newWithdrawalCode, setNewWithdrawalCode] = useState('');
  const [savingWithdrawalCode, setSavingWithdrawalCode] = useState(false);
  const [updatingWithdrawalId, setUpdatingWithdrawalId] = useState<string | null>(null);

  // Company Branding state (Full Admin only)
  const [brandingLoading, setBrandingLoading] = useState(false);
  const [brandNameDraft, setBrandNameDraft] = useState(branding.companyName);
  const [brandLogoDraft, setBrandLogoDraft] = useState(branding.logoUrl);
  const [brandLogoDataUrlDraft, setBrandLogoDataUrlDraft] = useState<string>('');
  const [uploadingBrandLogo, setUploadingBrandLogo] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);

  // User Management state
  const [userSearch, setUserSearch] = useState('');
  const [userSearchBy, setUserSearchBy] = useState<'all' | 'email' | 'phone' | 'name'>('all');
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    phone: '',
    vipLevel: 'VIP 1',
    creditScore: '100',
    accountStatus: 'active' as 'active' | 'frozen',
    balanceAction: 'add' as 'add' | 'deduct',
    balanceAmount: '',
    newPassword: '',
  });
  const [savingUser, setSavingUser] = useState(false);

  // Product Management state
  const [productSearch, setProductSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productEditorMode, setProductEditorMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState({
    code: '',
    title: '',
    category: 'Textiles' as CategoryId,
    price: '',
    originalPrice: '',
    discountLabel: '',
    artisan: '',
    origin: '',
    description: '',
    materials: '',
    dimensions: '',
    featured: false,
    wishlistOnly: true,
    image: PRESET_PRODUCT_IMAGES[0].path,
  });
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Address Search & Tracking Photo state
  const [addressSearch, setAddressSearch] = useState('');
  const [addressSearchBy, setAddressSearchBy] = useState<'all' | 'email' | 'phone' | 'name'>('all');
  const [addresses, setAddresses] = useState<AdminAddressRecord[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [trackingPhotos, setTrackingPhotos] = useState<TrackingPointPhoto[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<AdminAddressRecord | null>(null);
  const [photoStage, setPhotoStage] = useState(CHECKPOINT_STAGES[2]);
  const [photoTrackingCode, setPhotoTrackingCode] = useState('');
  const [generatingPhoto, setGeneratingPhoto] = useState(false);
  const [latestGeneratedPhoto, setLatestGeneratedPhoto] = useState<TrackingPointPhoto | null>(
    null
  );

  // Cart Order Management state
  const [cartOrderSearch, setCartOrderSearch] = useState('');
  const [cartOrderSearchBy, setCartOrderSearchBy] = useState<'all' | 'phone' | 'email'>('all');
  const [cartOrderUsers, setCartOrderUsers] = useState<AdminCartOrderUserRecord[]>([]);
  const [cartOrdersLoading, setCartOrdersLoading] = useState(false);
  const [historyAdjustInputs, setHistoryAdjustInputs] = useState<
    Record<string, { quantity: string; productId: string }>
  >({});
  const [adjustingHistoryId, setAdjustingHistoryId] = useState<string | null>(null);
  const [newHistoryUserId, setNewHistoryUserId] = useState<string | null>(null);
  const [newHistoryForm, setNewHistoryForm] = useState<{
    productId: string;
    quantity: string;
    packageId: CommissionPackageId;
  }>({
    productId: PRODUCTS[0]?.id ?? '',
    quantity: '1',
    packageId: 'pkg1',
  });
  const [creatingHistory, setCreatingHistory] = useState(false);

  useEffect(() => {
    if (hasAdminSession) {
      setStatusLoading(false);
      return;
    }
    let mounted = true;
    api
      .adminStatus()
      .then((res) => {
        if (!mounted) return;
        setInitialized(res.initialized);
        setUsesEnvPasscode(res.usesEnvPasscode);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setStatusLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [hasAdminSession]);

  async function loadUsers(query = userSearch, searchBy = userSearchBy) {
    setUsersLoading(true);
    setErrorBanner(null);
    try {
      const res = await api.adminGetUsers(query, searchBy);
      setUsers(res.users);
      if (res.role) {
        setAdminRole(res.role);
      }
      if (res.staffPermissions) {
        setStaffAllowSensitive(res.staffPermissions.allowSensitiveUserEdits);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setUsersLoading(false);
    }
  }

  async function loadStaffConfig() {
    setStaffConfigLoading(true);
    setErrorBanner(null);
    try {
      const cfg = await api.adminGetStaffConfig();
      setStaffConfig(cfg);
      setStaffAllowSensitiveDraft(cfg.allowSensitiveUserEdits);
      setStaffAllowSensitive(cfg.allowSensitiveUserEdits);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load staff settings.');
    } finally {
      setStaffConfigLoading(false);
    }
  }

  async function loadSecurityBlocks() {
    setSecurityBlocksLoading(true);
    try {
      const res = await api.adminGetSecurityBlocks();
      setSecurityBlocks(res.blocks);
    } catch {
      // keep current list on transient errors
    } finally {
      setSecurityBlocksLoading(false);
    }
  }

  async function handleBlockIp(e: React.FormEvent) {
    e.preventDefault();
    const ip = newBlockIp.trim();
    const reason = newBlockReason.trim() || 'Manually blocked by admin';
    if (!ip) return;
    setNotice(null);
    setErrorBanner(null);
    setSavingSecurityBlock(true);
    try {
      const res = await api.adminBlockIp(ip, reason);
      setSecurityBlocks(res.blocks);
      if (isCloudAdminConnected) {
        const added = res.blocks.find((b) => b.key === `ip:${ip}`);
        await adminSaveBlockedRegistrationToFirestore({
          key: `ip:${ip}`,
          kind: 'ip',
          reason,
          blockedAt: added?.blocked_at ?? new Date().toISOString(),
        }).catch(() => {});
      }
      setNewBlockIp('');
      setNewBlockReason('');
      setNotice(
        isCloudAdminConnected
          ? `Blocked IP ${ip} and saved to Cloud Firestore.`
          : `Blocked IP ${ip}. Connect Firebase Cloud to persist across restarts.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not block IP.');
    } finally {
      setSavingSecurityBlock(false);
    }
  }

  async function handleUnblockKey(key: string) {
    setNotice(null);
    setErrorBanner(null);
    try {
      await api.adminUnblockSecurityKey(key);
      if (isCloudAdminConnected) {
        await adminDeleteBlockedRegistrationFromFirestore(key).catch(() => {});
      }
      setSecurityBlocks((prev) => prev.filter((b) => b.key !== key));
      setNotice(
        isCloudAdminConnected
          ? `Unblocked ${key} from server and Cloud Firestore.`
          : `Unblocked ${key}.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not unblock entry.');
    }
  }

  async function handleSaveStaffConfig(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorBanner(null);
    const trimmedPasscode = newStaffPasscode.trim();
    if (trimmedPasscode && (trimmedPasscode.length < 6 || trimmedPasscode.length > 128)) {
      setErrorBanner('Staff passcode must be 6–128 characters.');
      return;
    }

    setSavingStaffConfig(true);
    try {
      const updated = await api.adminUpdateStaffConfig({
        ...(trimmedPasscode ? { staffPasscode: trimmedPasscode } : {}),
        allowSensitiveUserEdits: staffAllowSensitiveDraft,
      });
      setStaffConfig(updated);
      setStaffAllowSensitive(updated.allowSensitiveUserEdits);
      setNewStaffPasscode('');
      setNotice(
        trimmedPasscode
          ? 'Staff passcode and permissions updated.'
          : 'Staff user permissions updated.'
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not update staff access.');
    } finally {
      setSavingStaffConfig(false);
    }
  }

  async function handleClearStaffPasscode() {
    setNotice(null);
    setErrorBanner(null);
    setSavingStaffConfig(true);
    try {
      const updated = await api.adminUpdateStaffConfig({
        clearStaffPasscode: true,
        allowSensitiveUserEdits: staffAllowSensitiveDraft,
      });
      setStaffConfig(updated);
      setNewStaffPasscode('');
      setNotice('Staff passcode removed. Staff login is now disabled.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not disable staff login.');
    } finally {
      setSavingStaffConfig(false);
    }
  }

  async function loadProducts() {
    setProductsLoading(true);
    setErrorBanner(null);
    try {
      const res = await api.adminGetProducts();
      setProducts(res.products);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load products.');
    } finally {
      setProductsLoading(false);
    }
  }

  async function loadAddressesAndPhotos(query = addressSearch, searchBy = addressSearchBy) {
    setAddressesLoading(true);
    setErrorBanner(null);
    try {
      const [addrRes, photoRes] = await Promise.all([
        api.adminGetAddresses(query, searchBy),
        api.adminGetTrackingPhotos(),
      ]);
      setAddresses(addrRes.addresses);
      setTrackingPhotos(photoRes.photos);
      if (photoRes.photos.length > 0 && !latestGeneratedPhoto) {
        setLatestGeneratedPhoto(photoRes.photos[0]);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load addresses.');
    } finally {
      setAddressesLoading(false);
    }
  }

  async function syncWithFirebaseCloud(quiet = false) {
    if (!isCloudAdminConnected) return;
    setCloudSyncing(true);
    if (!quiet) {
      setErrorBanner(null);
      setNotice(null);
    }
    try {
      const [
        cloudUsers,
        cloudPhoneUsers,
        cloudProducts,
        cloudPhotos,
        cloudWithdrawals,
        cloudWithdrawalCodeHash,
        cloudBranding,
        cloudMedia,
        cloudBlocks,
        cloudRegIps,
      ] = await Promise.all([
        adminListCloudUsers(),
        adminListPhoneUsersFromFirestore().catch(() => []),
        adminListCloudProducts(),
        adminListTrackingPhotosFromFirestore(),
        adminListWithdrawalRequestsFromFirestore().catch(() => []),
        adminGetWithdrawalCodeHashFromFirestore().catch(() => ''),
        fetchPublicBrandingFromFirestore().catch(() => null),
        adminListUploadedMediaFromFirestore().catch(() => []),
        adminListBlockedRegistrationsFromFirestore().catch(() => []),
        adminListRegistrationIpsFromFirestore().catch(() => []),
      ]);

      const ownerIdsToFetch = new Set<string>();
      for (const u of cloudUsers) ownerIdsToFetch.add(u.uid);
      for (const pu of cloudPhoneUsers) {
        ownerIdsToFetch.add(pu.firebaseUid || pu.userId);
      }
      const uniqueOwnerIds = Array.from(ownerIdsToFetch);

      const [addressBatches, historyBatches] = await Promise.all([
        Promise.all(
          uniqueOwnerIds.map((uid) => adminListUserAddresses(uid).catch(() => []))
        ),
        Promise.all(
          uniqueOwnerIds.map((uid) => adminListUserCommissionHistory(uid).catch(() => []))
        ),
      ]);
      const cloudAddresses = addressBatches.flat();
      const cloudHistory = historyBatches.flat();

      const restoreRes = await api.adminRestoreCloud({
        users: cloudUsers,
        phoneUsers: cloudPhoneUsers,
        addresses: cloudAddresses,
        products: cloudProducts,
        trackingPhotos: cloudPhotos,
        commissionHistory: cloudHistory,
        withdrawalRequests: cloudWithdrawals,
        withdrawalCodeHash: cloudWithdrawalCodeHash || undefined,
        branding: cloudBranding || undefined,
        uploadedMedia: cloudMedia,
        blockedRegistrations: cloudBlocks,
        registrationIps: cloudRegIps,
      });

      const [exportData, localPhotosRes] = await Promise.all([
        api.adminExportCloud(),
        api.adminGetTrackingPhotos(),
      ]);

      // Push local phone/password users (with scrypt hashes) up to Firestore
      for (const pu of exportData.phoneUsers) {
        await adminSavePhoneUserToFirestore(pu).catch(() => {});
      }

      // Push any local addresses missing in Firestore
      const cloudAddrIds = new Set(cloudAddresses.map((a) => a.id));
      for (const localAddr of exportData.addresses) {
        if (!cloudAddrIds.has(localAddr.id)) {
          await syncAddressToFirestore(localAddr.ownerId, localAddr).catch(() => {});
        }
      }

      // Push any local confirmed order history missing in Firestore
      const cloudHistIds = new Set(cloudHistory.map((h) => h.orderNumber || h.id));
      for (const localHist of exportData.commissionHistory) {
        if (!cloudHistIds.has(localHist.entry.id)) {
          await adminSaveCommissionHistoryInFirestore(
            localHist.ownerId,
            localHist.entry
          ).catch(() => {});
        }
      }

      // Push custom or missing products up to Firestore
      const cloudProductCodes = new Set(cloudProducts.map((p) => p.code.toUpperCase()));
      const staticProductCodes = new Set(PRODUCTS.map((p) => p.code.toUpperCase()));
      for (const localProd of exportData.products) {
        const upperCode = localProd.code.toUpperCase();
        if (!staticProductCodes.has(upperCode) && !cloudProductCodes.has(upperCode)) {
          await adminSyncProductToFirestore(localProd).catch(() => {});
        }
      }

      // Push any local uploaded product/logo media files missing in Firestore
      const cloudMediaIds = new Set(cloudMedia.map((m) => m.mediaId));
      const mediaByFilename = new Map(exportData.uploadedMedia.map((m) => [m.filename, m]));
      for (const asset of exportData.uploadedMedia) {
        if (!cloudMediaIds.has(asset.mediaId)) {
          await adminSaveUploadedMediaToFirestore(asset).catch(() => {});
        }
      }

      // Push local branding up to Firestore if customized locally and missing/outdated in cloud
      const localBranding = exportData.branding;
      const localHasCustomBranding =
        localBranding.companyName !== 'KalaKart' || Boolean(localBranding.logoUrl);
      if (
        localHasCustomBranding &&
        (!cloudBranding ||
          cloudBranding.companyName !== localBranding.companyName ||
          cloudBranding.logoUrl !== localBranding.logoUrl ||
          (localBranding.logoUrl.startsWith('/uploads/') && !cloudBranding.logoDataUrl))
      ) {
        const logoFilename = localBranding.logoUrl.startsWith('/uploads/')
          ? localBranding.logoUrl.slice('/uploads/'.length)
          : '';
        const logoDataUrl = logoFilename
          ? mediaByFilename.get(logoFilename)?.dataUrl
          : undefined;
        await adminSaveBrandingToFirestore({
          companyName: localBranding.companyName,
          logoUrl: localBranding.logoUrl,
          logoDataUrl,
        }).catch(() => {});
      }

      // Push withdrawal requests up to Firestore
      for (const wr of exportData.withdrawalRequests) {
        await adminSaveWithdrawalRequestToFirestore(wr).catch(() => {});
      }

      // Push withdrawal code hash up to Firestore if set locally
      if (exportData.withdrawalCodeHash && exportData.withdrawalCodeHash !== cloudWithdrawalCodeHash) {
        await adminSaveWithdrawalCodeHashToFirestore(exportData.withdrawalCodeHash).catch(() => {});
      }

      // Push missing tracking route maps
      const localUserFirebaseUidMap = new Map(
        exportData.phoneUsers
          .filter((u) => u.firebaseUid)
          .map((u) => [u.userId, u.firebaseUid as string])
      );
      const cloudPhotoIds = new Set(cloudPhotos.map((tp) => tp.id));
      for (const localPhoto of localPhotosRes.photos) {
        if (!cloudPhotoIds.has(localPhoto.id)) {
          await adminSaveTrackingPhotoToFirestore(
            localPhoto,
            localUserFirebaseUidMap.get(localPhoto.userId)
          ).catch(() => {});
        }
      }

      // Push any local blocked IPs/prefixes and registered IPs missing in Firestore
      const cloudBlockKeys = new Set(cloudBlocks.map((b) => b.key));
      for (const block of exportData.blockedRegistrations ?? []) {
        if (!cloudBlockKeys.has(block.key)) {
          await adminSaveBlockedRegistrationToFirestore(block).catch(() => {});
        }
      }
      const cloudRegIpSet = new Set(cloudRegIps.map((r) => r.ip));
      for (const regIp of exportData.registrationIps ?? []) {
        if (!cloudRegIpSet.has(regIp.ip)) {
          await adminSaveRegistrationIpToFirestore(regIp).catch(() => {});
        }
      }

      await Promise.all([
        loadUsers(userSearch, userSearchBy),
        loadProducts(),
        loadAddressesAndPhotos(addressSearch, addressSearchBy),
        loadCartOrders(cartOrderSearch, cartOrderSearchBy),
        loadWithdrawals(withdrawalSearch, withdrawalStatusFilter),
        loadSecurityBlocks(),
        onCatalogUpdated(),
      ]);

      if (restoreRes.restoredBranding) {
        const refreshedBrand = await api.getBranding().catch(() => null);
        if (refreshedBrand?.branding) {
          broadcastBrandingUpdate(refreshedBrand.branding);
          setBrandNameDraft(refreshedBrand.branding.companyName);
          setBrandLogoDraft(refreshedBrand.branding.logoUrl);
        }
      }

      const restoredBlockCount = restoreRes.restoredBlocks ?? 0;
      const restoredIpCount = restoreRes.restoredRegistrationIps ?? 0;
      const totalRestored =
        restoreRes.restoredUsers +
        restoreRes.restoredAddresses +
        restoreRes.restoredProducts +
        restoreRes.restoredPhotos +
        (restoreRes.restoredHistory ?? 0) +
        (restoreRes.restoredWithdrawals ?? 0) +
        (restoreRes.restoredMedia ?? 0) +
        restoredBlockCount +
        restoredIpCount +
        (restoreRes.restoredBranding ? 1 : 0);
      const summaryText =
        totalRestored > 0
          ? `Restored ${restoreRes.restoredUsers} users, ${restoreRes.restoredAddresses} addresses, ${restoreRes.restoredProducts} products, ${restoreRes.restoredMedia ?? 0} photos, ${restoreRes.restoredWithdrawals ?? 0} withdrawals, ${restoreRes.restoredHistory ?? 0} orders, ${restoredBlockCount} blocked entries, and ${restoredIpCount} registered IPs from Cloud Firestore.`
          : `Cloud synced (${exportData.phoneUsers.length} users, ${exportData.products.length} products, ${exportData.uploadedMedia.length} photos, ${(exportData.blockedRegistrations ?? []).length} blocked IPs, ${(exportData.registrationIps ?? []).length} registered IPs).`;
      setCloudSummary(summaryText);
      if (!quiet || totalRestored > 0) {
        setNotice(summaryText);
      }
    } catch (err) {
      if (!quiet) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Could not sync with Cloud Firestore.'
        );
      }
    } finally {
      setCloudSyncing(false);
    }
  }

  async function loadCartOrders(
    query = cartOrderSearch,
    searchBy = cartOrderSearchBy
  ) {
    setCartOrdersLoading(true);
    setErrorBanner(null);
    try {
      const [res, prodRes] = await Promise.all([
        api.adminGetCartOrders(query, searchBy),
        products.length === 0 ? api.adminGetProducts().catch(() => null) : Promise.resolve(null),
      ]);
      setCartOrderUsers(res.users);
      if (prodRes?.products) {
        setProducts(prodRes.products);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to load user cart orders.'
      );
    } finally {
      setCartOrdersLoading(false);
    }
  }

  function broadcastAccountSync(
    userId: string,
    accountStatus?: 'active' | 'frozen'
  ) {
    try {
      const channel = new BroadcastChannel('kalakart-account-sync');
      channel.postMessage({
        userId,
        accountStatus,
        commissionHistoryUpdated: true,
      });
      channel.close();
    } catch {
      // BroadcastChannel unavailable in older contexts
    }
  }

  async function handleAdjustHistoryProductQuantity(
    entry: AdminCartOrderUserRecord['history'][number],
    ownerUser: AdminUserRecord,
    action: 'add' | 'reduce',
    explicitQuantity?: number
  ) {
    setNotice(null);
    setErrorBanner(null);

    const inputState = historyAdjustInputs[entry.id] ?? {
      quantity: '1',
      productId: entry.items[0]?.productId ?? '',
    };
    const quantity =
      explicitQuantity !== undefined
        ? explicitQuantity
        : Number(inputState.quantity.trim() || '1');

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      setErrorBanner('Please enter a whole product quantity between 1 and 100.');
      return;
    }

    const targetProductId =
      inputState.productId || entry.items[0]?.productId || undefined;

    setAdjustingHistoryId(entry.id);
    try {
      const res = await api.adminAdjustCartOrderHistory(entry.id, {
        action,
        quantity,
        productId: targetProductId,
      });

      setCartOrderUsers((prev) =>
        prev.map((record) => {
          if (record.user.id !== ownerUser.id) return record;
          return {
            ...record,
            user: res.user ?? record.user,
            history: record.history.map((h) =>
              h.id === entry.id ? res.historyEntry : h
            ),
          };
        })
      );

      if (res.user) {
        setUsers((prev) => prev.map((u) => (u.id === res.user!.id ? res.user! : u)));
        broadcastAccountSync(res.user.id, res.user.accountStatus);
      } else {
        broadcastAccountSync(ownerUser.id, ownerUser.accountStatus);
      }

      await onCurrentUserMayHaveChanged();
      if (isCloudAdminConnected && (res.user?.firebaseUid || ownerUser.firebaseUid)) {
        const fbUid = (res.user?.firebaseUid || ownerUser.firebaseUid)!;
        await adminSaveCommissionHistoryInFirestore(fbUid, res.historyEntry).catch(() => {});
      }

      const unitWord = quantity === 1 ? 'product unit' : 'product units';
      setNotice(
        `${action === 'add' ? 'Added' : 'Reduced'} ${quantity} ${unitWord} ${action === 'add' ? 'to' : 'from'} ${entry.id} for ${ownerUser.name} (total qty: ${res.historyEntry.itemCount}).`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Could not update product order quantity.'
      );
    } finally {
      setAdjustingHistoryId(null);
    }
  }

  async function handleCreateHistoryEntry(e: React.FormEvent, ownerUser: AdminUserRecord) {
    e.preventDefault();
    setNotice(null);
    setErrorBanner(null);

    const quantity = Number(newHistoryForm.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      setErrorBanner('Please enter a whole product quantity between 1 and 100.');
      return;
    }

    setCreatingHistory(true);
    try {
      const res = await api.adminCreateUserCartOrderHistory(ownerUser.id, {
        productId: newHistoryForm.productId || undefined,
        quantity,
        packageId: newHistoryForm.packageId,
      });

      setCartOrderUsers((prev) =>
        prev.map((record) => {
          if (record.user.id !== ownerUser.id) return record;
          return {
            ...record,
            user: res.user ?? record.user,
            history: [res.historyEntry, ...record.history],
          };
        })
      );

      if (res.user) {
        setUsers((prev) => prev.map((u) => (u.id === res.user!.id ? res.user! : u)));
        broadcastAccountSync(res.user.id, res.user.accountStatus);
      } else {
        broadcastAccountSync(ownerUser.id, ownerUser.accountStatus);
      }

      setNewHistoryUserId(null);
      setNewHistoryForm({
        productId: (products[0] ?? PRODUCTS[0])?.id ?? '',
        quantity: '1',
        packageId: 'pkg1',
      });

      await onCurrentUserMayHaveChanged();
      if (isCloudAdminConnected && (res.user?.firebaseUid || ownerUser.firebaseUid)) {
        const fbUid = (res.user?.firebaseUid || ownerUser.firebaseUid)!;
        await adminSaveCommissionHistoryInFirestore(fbUid, res.historyEntry).catch(() => {});
      }

      const addedTitle = res.historyEntry.items[0]?.title ?? 'Product order';
      setNotice(
        `Added ${addedTitle} × ${quantity} to ${ownerUser.name}'s order history.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Could not add product order to user history.'
      );
    } finally {
      setCreatingHistory(false);
    }
  }

  async function handleConnectCloudAdmin() {
    setErrorBanner(null);
    setNotice(null);
    try {
      const fbUser = await signInWithGoogle();
      if (!fbUser) return;
      if (fbUser.email?.toLowerCase() !== ADMIN_GOOGLE_EMAIL) {
        await signOutFirebase().catch(() => {});
        setErrorBanner(
          `Please sign in with the authorized admin Google account (${ADMIN_GOOGLE_EMAIL}) to access Cloud Firestore records.`
        );
        return;
      }
      setCloudSyncedOnce(true);
      await syncWithFirebaseCloud(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Google Firebase connection failed.'
      );
    }
  }

  useEffect(() => {
    if (!hasAdminSession || adminRole !== 'admin' || !isCloudAdminConnected || cloudSyncedOnce) {
      return;
    }
    setCloudSyncedOnce(true);
    void syncWithFirebaseCloud(true);
  }, [hasAdminSession, adminRole, isCloudAdminConnected, cloudSyncedOnce]);

  async function loadWithdrawals(q = withdrawalSearch, status = withdrawalStatusFilter) {
    setWithdrawalsLoading(true);
    try {
      const data = await api.adminGetWithdrawals(q, status);
      setWithdrawalCodeConfig(data.codeConfig);
      setWithdrawalRequests(data.requests);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load withdrawal requests.');
    } finally {
      setWithdrawalsLoading(false);
    }
  }

  async function handleSaveWithdrawalCode(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorBanner(null);
    const trimmed = newWithdrawalCode.trim();
    if (trimmed.length < 4 || trimmed.length > 64) {
      setErrorBanner('Withdrawal code must be between 4 and 64 characters.');
      return;
    }
    setSavingWithdrawalCode(true);
    try {
      const res = await api.adminUpdateWithdrawalCode({ code: trimmed });
      setWithdrawalCodeConfig(res.codeConfig);
      setNewWithdrawalCode('');
      if (isCloudAdminConnected) {
        const exp = await api.adminExportCloud().catch(() => null);
        if (exp?.withdrawalCodeHash) {
          await adminSaveWithdrawalCodeHashToFirestore(exp.withdrawalCodeHash).catch(() => {});
        }
      }
      setNotice('Withdrawal code updated securely.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update withdrawal code.');
    } finally {
      setSavingWithdrawalCode(false);
    }
  }

  async function handleClearWithdrawalCode() {
    setNotice(null);
    setErrorBanner(null);
    setSavingWithdrawalCode(true);
    try {
      const res = await api.adminUpdateWithdrawalCode({ clearCode: true });
      setWithdrawalCodeConfig(res.codeConfig);
      setNewWithdrawalCode('');
      if (isCloudAdminConnected) {
        await adminSaveWithdrawalCodeHashToFirestore('').catch(() => {});
      }
      setNotice('Withdrawal code disabled. Users cannot submit withdrawals until a new code is set.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to clear withdrawal code.');
    } finally {
      setSavingWithdrawalCode(false);
    }
  }

  async function handleUpdateWithdrawalStatus(id: string, status: WithdrawalStatus) {
    setNotice(null);
    setErrorBanner(null);
    setUpdatingWithdrawalId(id);
    try {
      const res = await api.adminUpdateWithdrawalStatus(id, { status });
      setWithdrawalRequests((prev) =>
        prev.map((item) => (item.id === id ? res.request : item))
      );
      if (isCloudAdminConnected) {
        await adminSaveWithdrawalRequestToFirestore({
          id: res.request.id,
          userId: res.request.userId,
          userName: res.request.userName,
          userEmail: res.request.userEmail,
          userPhone: res.request.userPhone,
          bankName: res.request.bankName,
          accountHolderName: res.request.accountHolderName,
          accountNumber: res.request.accountNumber,
          ifscCode: res.request.ifscCode,
          status: res.request.status,
          adminNote: res.request.adminNote,
          createdAt: res.request.createdAt,
        }).catch(() => {});
      }
      setNotice(`Withdrawal request ${id} marked as ${status}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update withdrawal status.');
    } finally {
      setUpdatingWithdrawalId(null);
    }
  }

  async function loadBrandingSettings() {
    setBrandingLoading(true);
    try {
      const res = await api.adminGetBranding();
      setBrandNameDraft(res.branding.companyName);
      setBrandLogoDraft(res.branding.logoUrl);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load company branding.');
    } finally {
      setBrandingLoading(false);
    }
  }

  async function handleBrandLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setErrorBanner('Please select a PNG, JPG, WebP, or GIF logo image.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorBanner('Logo file must be under 3 MB.');
      return;
    }

    setErrorBanner(null);
    setNotice(null);
    setUploadingBrandLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Could not read logo image file.'));
          }
        };
        reader.onerror = () => reject(new Error('Could not read logo image file.'));
        reader.readAsDataURL(file);
      });
      const res = await api.adminUploadBrandLogo({ filename: file.name, dataUrl });
      setBrandLogoDraft(res.logoUrl);
      setBrandLogoDataUrlDraft(dataUrl);
      if (isCloudAdminConnected && res.logoUrl.startsWith('/uploads/')) {
        const uploadedFilename = res.logoUrl.slice('/uploads/'.length);
        const mediaId = uploadedFilename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        await adminSaveUploadedMediaToFirestore({
          mediaId,
          filename: uploadedFilename,
          contentType: (file.type || 'image/png') as 'image/png' | 'image/jpeg' | 'image/jpg' | 'image/webp' | 'image/gif',
          dataUrl,
        }).catch(() => {});
      }
      setNotice('Logo uploaded. Click Save Company Branding to apply it across the app.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to upload company logo.');
    } finally {
      setUploadingBrandLogo(false);
    }
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorBanner(null);
    const trimmedName = brandNameDraft.trim();
    const trimmedLogo = brandLogoDraft.trim();

    if (trimmedName.length < 2) {
      setErrorBanner('Company name must be at least 2 characters.');
      return;
    }

    setSavingBranding(true);
    try {
      const res = await api.adminUpdateBranding({
        companyName: trimmedName,
        logoUrl: trimmedLogo,
      });
      setBrandNameDraft(res.branding.companyName);
      setBrandLogoDraft(res.branding.logoUrl);
      broadcastBrandingUpdate(res.branding);
      if (isCloudAdminConnected) {
        let logoDataUrl = brandLogoDataUrlDraft || undefined;
        if (!logoDataUrl && res.branding.logoUrl.startsWith('/uploads/')) {
          const exp = await api.adminExportCloud().catch(() => null);
          const fn = res.branding.logoUrl.slice('/uploads/'.length);
          logoDataUrl = exp?.uploadedMedia.find((m) => m.filename === fn)?.dataUrl;
        }
        await adminSaveBrandingToFirestore({
          companyName: res.branding.companyName,
          logoUrl: res.branding.logoUrl,
          logoDataUrl: res.branding.logoUrl ? logoDataUrl : undefined,
        }).catch(() => {});
      }
      setNotice('Company name and logo saved and updated across the storefront.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save company branding.');
    } finally {
      setSavingBranding(false);
    }
  }

  useEffect(() => {
    if (!hasAdminSession) return;
    if (adminRole === 'staff' && activeTab !== 'users') {
      setActiveTab('users');
      return;
    }
    if (activeTab === 'users') {
      loadUsers(userSearch, userSearchBy);
    } else if (activeTab === 'products') {
      loadProducts();
    } else if (activeTab === 'addresses') {
      loadAddressesAndPhotos(addressSearch, addressSearchBy);
    } else if (activeTab === 'cart-orders') {
      loadCartOrders(cartOrderSearch, cartOrderSearchBy);
    } else if (activeTab === 'withdrawals') {
      loadWithdrawals(withdrawalSearch, withdrawalStatusFilter);
    } else if (activeTab === 'branding') {
      loadBrandingSettings();
    } else if (activeTab === 'staff') {
      loadStaffConfig();
      loadSecurityBlocks();
    }
  }, [hasAdminSession, activeTab, adminRole]);

  useEffect(() => {
    if (!hasAdminSession || adminRole !== 'admin' || activeTab !== 'addresses') return;
    if (!addressSearch.trim()) return;
    const timer = window.setTimeout(() => {
      void loadAddressesAndPhotos(addressSearch, addressSearchBy);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [addressSearch, addressSearchBy, hasAdminSession, activeTab, adminRole]);

  async function handleAdminSetupOrLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if (!initialized && passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = initialized
        ? await api.adminLogin(passcode)
        : await api.adminSetup(passcode);
      setAdminToken(res.token);
      setAdminRole(res.role);
      setStaffAllowSensitive(res.staffPermissions?.allowSensitiveUserEdits ?? true);
      setActiveTab('users');
      setPasscode('');
      setConfirmPasscode('');
      setInitialized(true);
      onAdminAuthChange(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  function handleAdminLogout() {
    setAdminToken(null);
    setAdminRole('admin');
    setActiveTab('users');
    onAdminAuthChange(false);
    setEditingUser(null);
    setProductEditorMode('closed');
    setSelectedAddress(null);
    setNewStaffPasscode('');
  }

  function startEditUser(u: AdminUserRecord) {
    setEditingUser(u);
    setUserForm({
      name: u.name,
      email: u.email,
      phone: u.phone,
      vipLevel: u.vipLevel,
      creditScore: String(u.creditScore),
      accountStatus: u.accountStatus === 'frozen' ? 'frozen' : 'active',
      balanceAction: 'add',
      balanceAmount: '',
      newPassword: '',
    });
    setNotice(null);
    setErrorBanner(null);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setNotice(null);
    setErrorBanner(null);

    const canEditSensitive = adminRole === 'admin' || staffAllowSensitive;
    const parsedAmount =
      userForm.balanceAmount.trim() === '' ? 0 : Number(userForm.balanceAmount);
    if (canEditSensitive) {
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        setErrorBanner('Balance amount must be 0 or greater.');
        return;
      }
      const nextBalancePreview =
        userForm.balanceAction === 'deduct'
          ? editingUser.balance - parsedAmount
          : editingUser.balance + parsedAmount;
      if (nextBalancePreview < -10000000 || nextBalancePreview > 10000000) {
        setErrorBanner('Resulting balance exceeds allowed limit.');
        return;
      }
    }

    setSavingUser(true);
    try {
      const res = await api.adminUpdateUser(editingUser.id, {
        name: userForm.name,
        email: userForm.email.trim().toLowerCase(),
        phone: userForm.phone,
        vipLevel: userForm.vipLevel,
        creditScore: parseInt(userForm.creditScore, 10),
        ...(canEditSensitive
          ? {
              accountStatus: userForm.accountStatus,
              balanceAction: userForm.balanceAction,
              balanceAmount: parsedAmount,
              ...(userForm.newPassword ? { newPassword: userForm.newPassword } : {}),
            }
          : {}),
      });
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setCartOrderUsers((prev) =>
        prev.map((record) =>
          record.user.id === res.user.id ? { ...record, user: res.user } : record
        )
      );
      setEditingUser(res.user);
      setUserForm((prev) => ({
        ...prev,
        name: res.user.name,
        email: res.user.email,
        phone: res.user.phone,
        vipLevel: res.user.vipLevel,
        creditScore: String(res.user.creditScore),
        accountStatus: res.user.accountStatus === 'frozen' ? 'frozen' : 'active',
        balanceAmount: '',
        newPassword: '',
      }));
      broadcastAccountSync(res.user.id, res.user.accountStatus);
      await onCurrentUserMayHaveChanged();
      if (isCloudAdminConnected) {
        if (res.user.firebaseUid) {
          await adminUpdateCloudUserProfile(res.user.firebaseUid, res.user).catch(() => {});
        }
        const exp = await api.adminExportCloud().catch(() => null);
        const match = exp?.phoneUsers.find((pu) => pu.userId === res.user.id);
        if (match) {
          await adminSavePhoneUserToFirestore(match).catch(() => {});
        }
      }
      setNotice(`Updated user ${res.user.name}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not update user.');
    } finally {
      setSavingUser(false);
    }
  }

  function openAddProductForm() {
    const nextNum = 101 + products.length;
    setProductEditorMode('add');
    setEditingProductId(null);
    setProductForm({
      code: `KK-${nextNum}`,
      title: '',
      category: 'Textiles',
      price: '',
      originalPrice: '',
      discountLabel: '',
      artisan: '',
      origin: '',
      description: '',
      materials: '',
      dimensions: '',
      featured: false,
      wishlistOnly: true,
      image: PRESET_PRODUCT_IMAGES[0].path,
    });
    setNotice(null);
    setErrorBanner(null);
  }

  function openEditProductForm(p: Product) {
    setProductEditorMode('edit');
    setEditingProductId(p.id);
    setProductForm({
      code: p.code,
      title: p.title,
      category: p.category,
      price: String(p.price),
      originalPrice: p.originalPrice ? String(p.originalPrice) : '',
      discountLabel: p.discountLabel ?? '',
      artisan: p.artisan,
      origin: p.origin,
      description: p.description,
      materials: p.materials,
      dimensions: p.dimensions,
      featured: p.featured,
      wishlistOnly: Boolean(p.wishlistOnly),
      image: p.image ?? PRESET_PRODUCT_IMAGES[0].path,
    });
    setNotice(null);
    setErrorBanner(null);
  }

  async function handleProductImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'].includes(file.type)) {
      setErrorBanner('Please select a PNG, JPG, WebP, or GIF image file.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorBanner('Image file must be under 3 MB.');
      return;
    }

    setUploadingImage(true);
    setErrorBanner(null);
    setNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Could not read selected file.'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const res = await api.adminUploadProductImage({
        filename: file.name,
        dataUrl,
      });
      setProductForm((prev) => ({ ...prev, image: res.imageUrl }));
      if (isCloudAdminConnected && res.imageUrl.startsWith('/uploads/')) {
        const uploadedFilename = res.imageUrl.slice('/uploads/'.length);
        const mediaId = uploadedFilename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        await adminSaveUploadedMediaToFirestore({
          mediaId,
          filename: uploadedFilename,
          contentType: (file.type || 'image/jpeg') as 'image/png' | 'image/jpeg' | 'image/jpg' | 'image/webp' | 'image/gif',
          dataUrl,
        }).catch(() => {});
      }
      setNotice('Image uploaded and ready to save.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not upload image.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    setNotice(null);
    setErrorBanner(null);

    const payload = {
      code: productForm.code.trim().toUpperCase(),
      title: productForm.title.trim(),
      category: productForm.category,
      price: parseInt(productForm.price, 10),
      originalPrice: productForm.originalPrice.trim()
        ? parseInt(productForm.originalPrice, 10)
        : null,
      discountLabel: productForm.discountLabel.trim() || undefined,
      artisan: productForm.artisan.trim(),
      origin: productForm.origin.trim(),
      description: productForm.description.trim(),
      materials: productForm.materials.trim(),
      dimensions: productForm.dimensions.trim(),
      featured: productForm.wishlistOnly ? false : productForm.featured,
      wishlistOnly: productForm.wishlistOnly,
      image: productForm.image.trim() || undefined,
    };

    try {
      let savedProduct: Product | null = null;
      if (productEditorMode === 'add') {
        const res = await api.adminCreateProduct(payload);
        savedProduct = res.product;
        setProducts((prev) => [...prev, res.product]);
        setNotice(`Added product ${res.product.code} — ${res.product.title}.`);
      } else if (productEditorMode === 'edit' && editingProductId) {
        const res = await api.adminUpdateProduct(editingProductId, payload);
        savedProduct = res.product;
        setProducts((prev) =>
          prev.map((item) => (item.id === res.product.id ? res.product : item))
        );
        setNotice(`Updated product ${res.product.code} — ${res.product.title}.`);
      }
      if (savedProduct && isCloudAdminConnected) {
        await adminSyncProductToFirestore(savedProduct).catch(() => {});
      }
      setProductEditorMode('closed');
      setEditingProductId(null);
      await onCatalogUpdated();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  }

  function openGeneratePhotoForAddress(addr: AdminAddressRecord) {
    setSelectedAddress(addr);
    setPhotoTrackingCode(addr.deliveryId || addr.latestTrackingCode || '');
    setPhotoStage(
      addr.latestOrderStatus === 'Delivered'
        ? CHECKPOINT_STAGES[3]
        : CHECKPOINT_STAGES[0]
    );
    setNotice(null);
    setErrorBanner(null);
  }

  async function handleGenerateTrackingPhoto(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAddress) return;
    setGeneratingPhoto(true);
    setNotice(null);
    setErrorBanner(null);
    try {
      const res = await api.adminGenerateTrackingPhoto(selectedAddress.id, {
        checkpointStage: photoStage,
        companyOrigin: 'Company Storage (Jaipur)',
        trackingCode: photoTrackingCode.trim() || undefined,
      });
      setLatestGeneratedPhoto(res.photo);
      setTrackingPhotos((prev) => [res.photo, ...prev]);
      if (isCloudAdminConnected) {
        const matchedUid = users.find((u) => u.id === res.photo.userId)?.firebaseUid;
        await adminSaveTrackingPhotoToFirestore(res.photo, matchedUid).catch(() => {});
      }
      setNotice(
        `Generated navigation route map photo for ${res.photo.recipientName} (${res.photo.trackingCode}).`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Could not generate tracking photo.'
      );
    } finally {
      setGeneratingPhoto(false);
    }
  }

  if (!hasAdminSession) {
    return (
      <div className="max-w-md mx-auto py-6 pb-12">
        <div className="bg-white rounded-3xl border border-[#E7DACB] p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#6B1A1E] text-white flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1F1614]">
                {statusLoading
                  ? 'Admin Portal'
                  : initialized
                    ? 'Admin & Staff Sign In'
                    : 'Claim Admin Passcode'}
              </h1>
              <p className="text-xs text-[#76615A]">
                {initialized
                  ? 'Enter your Full Admin passcode or limited Staff passcode'
                  : 'Create your primary Full Admin passcode'}
              </p>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-2.5 text-sm text-[#8A1C1C]"
            >
              {authError}
            </div>
          )}

          {!statusLoading && (
            <form onSubmit={handleAdminSetupOrLogin} className="space-y-4">
              {!initialized && !usesEnvPasscode && (
                <p className="text-xs text-[#5A423B] bg-[#FAF4EC] border border-[#E7DACB] rounded-xl p-3 leading-relaxed">
                  First-time setup: create your Admin passcode below. You can also set{' '}
                  <span className="font-mono font-semibold">ADMIN_PASSCODE</span> in Settings → Secrets.
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                  {initialized ? 'Admin or Staff Passcode' : 'Admin Passcode'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter at least 6 characters"
                  className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                />
              </div>

              {!initialized && !usesEnvPasscode && (
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                    Confirm Admin Passcode
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter admin passcode"
                    className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {authSubmitting
                      ? 'Verifying...'
                      : initialized
                        ? 'Enter Admin Portal'
                        : 'Save & Enter Admin'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onBackToStore}
                  className="min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] text-sm font-medium text-[#5A423B] hover:bg-[#FAF4EC]"
                >
                  Store
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const filteredProducts = products.filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.code.toLowerCase().includes(q) ||
      p.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.artisan.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-10">
      {/* Top Admin Header */}
      <div className="bg-[#2C1B19] text-white rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#6B1A1E] border border-[#E6A82E]/40 flex items-center justify-center shrink-0 overflow-hidden p-1">
            <KalaKartLotusLogo className="w-full h-full" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold leading-tight">
                {adminRole === 'staff'
                  ? `${branding.companyName} Staff Console`
                  : `${branding.companyName} Admin`}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${
                  adminRole === 'staff'
                    ? 'bg-[#E6A82E] text-[#1F1614]'
                    : 'bg-white/15 text-[#F3D8A4]'
                }`}
              >
                {adminRole === 'staff' ? 'Staff · Users Only' : 'Full Admin'}
              </span>
            </div>
            <p className="text-xs text-[#DFCBB5]">
              {adminRole === 'staff'
                ? staffAllowSensitive
                  ? 'User management access only (profile, VIP, balance & freeze controls)'
                  : 'User management access only (basic profile details)'
                : 'User management, product catalog, delivery tracking photos & staff access'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAdminLogout}
          className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-2 self-start sm:self-auto whitespace-nowrap transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>{adminRole === 'staff' ? 'Sign Out' : 'Lock Admin'}</span>
        </button>
      </div>

      {/* Cloud Firestore Connection & Permanent Storage Sync (Full Admin Only) */}
      {adminRole === 'admin' && (
        <div className="bg-white rounded-2xl border border-[#E7DACB] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isCloudAdminConnected
                  ? 'bg-[#ECFDF5] text-[#065F46]'
                  : 'bg-[#FAF4EC] text-[#6B1A1E]'
              }`}
            >
              <Cloud className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#1F1614] truncate">
                {isCloudAdminConnected
                  ? `Cloud Firestore Connected (${firebaseUser?.email})`
                  : 'Cloud Firestore Permanent Storage'}
              </p>
              <p className="text-[11px] sm:text-xs text-[#76615A]">
                {isCloudAdminConnected
                  ? cloudSummary ??
                    'Users, phone logins, orders, products, uploaded photos, company branding, and withdrawals sync permanently across republishes.'
                  : `Connect ${ADMIN_GOOGLE_EMAIL} to permanently save & restore users, phone logins, photos, branding, and withdrawals in Cloud Firestore.`}
              </p>
            </div>
          </div>

          {isCloudAdminConnected ? (
            <button
              type="button"
              disabled={cloudSyncing}
              onClick={() => void syncWithFirebaseCloud(false)}
              className="min-h-[40px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
              <span>{cloudSyncing ? 'Syncing Cloud...' : 'Sync & Restore Cloud'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={cloudSyncing}
              onClick={handleConnectCloudAdmin}
              className="min-h-[40px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Connect Firebase Cloud</span>
            </button>
          )}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-[#EFE4D6] rounded-2xl w-full sm:w-fit">
        <button
          type="button"
          onClick={() => {
            setActiveTab('users');
            setNotice(null);
            setErrorBanner(null);
          }}
          className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'users'
              ? 'bg-[#6B1A1E] text-white shadow-xs'
              : 'text-[#5A423B] hover:text-[#1F1614]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Users</span>
        </button>

        {adminRole === 'admin' && (
          <>
            <button
              type="button"
              onClick={() => {
                setActiveTab('products');
                setNotice(null);
                setErrorBanner(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'products'
                  ? 'bg-[#6B1A1E] text-white shadow-xs'
                  : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>Products</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('addresses');
                setNotice(null);
                setErrorBanner(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'addresses'
                  ? 'bg-[#6B1A1E] text-white shadow-xs'
                  : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              <MapPin className="w-4 h-4" />
              <span>Address &amp; Tracking Photo</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('cart-orders');
                setNotice(null);
                setErrorBanner(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'cart-orders'
                  ? 'bg-[#6B1A1E] text-white shadow-xs'
                  : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Cart Order</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('withdrawals');
                setNotice(null);
                setErrorBanner(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'withdrawals'
                  ? 'bg-[#6B1A1E] text-white shadow-xs'
                  : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              <Landmark className="w-4 h-4" />
              <span>Withdrawals</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('branding');
                setNotice(null);
                setErrorBanner(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'branding'
                  ? 'bg-[#6B1A1E] text-white shadow-xs'
                  : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Branding</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('staff');
                setNotice(null);
                setErrorBanner(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'staff'
                  ? 'bg-[#6B1A1E] text-white shadow-xs'
                  : 'text-[#5A423B] hover:text-[#1F1614]'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>Staff Access</span>
            </button>
          </>
        )}
      </div>

      {notice && (
        <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-sm text-[#065F46] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="p-1 rounded-lg hover:bg-[#D1FAE5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-sm text-[#8A1C1C]"
        >
          {errorBanner}
        </div>
      )}

      {/* TAB 1: USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className={`${editingUser ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadUsers(userSearch, userSearchBy);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <select
                aria-label="Search user field"
                value={userSearchBy}
                onChange={(e) => {
                  const nextField = e.target.value as 'all' | 'email' | 'phone' | 'name';
                  setUserSearchBy(nextField);
                  void loadUsers(userSearch, nextField);
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E7DACB] text-xs sm:text-sm font-medium text-[#4B3934]"
              >
                <option value="all">All Fields</option>
                <option value="email">Email Address</option>
                <option value="phone">Phone Number</option>
                <option value="name">Name</option>
              </select>
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#76615A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => {
                    const next = e.target.value;
                    setUserSearch(next);
                    if (!next.trim()) {
                      void loadUsers('', userSearchBy);
                    }
                  }}
                  placeholder={
                    userSearchBy === 'email'
                      ? 'Search by email address (e.g., user@gmail.com)...'
                      : userSearchBy === 'phone'
                        ? 'Search by phone number (e.g., 9876543210)...'
                        : userSearchBy === 'name'
                          ? 'Search by user name...'
                          : 'Search users by email, name, phone, VIP, or status...'
                  }
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#E7DACB] text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                Search
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden">
              {usersLoading ? (
                <div className="p-8 text-center text-sm text-[#76615A]">
                  Loading users...
                </div>
              ) : users.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#76615A]">
                  No registered users match your search.
                </div>
              ) : (
                <>
                  {/* Mobile Card List */}
                  <div className="md:hidden divide-y divide-[#F2E7DA] tabular-nums">
                    {users.map((u) => {
                      const selected = editingUser?.id === u.id;
                      const isFrozen = u.accountStatus === 'frozen';
                      return (
                        <div
                          key={u.id}
                          className={`p-4 space-y-2.5 ${selected ? 'bg-[#6B1A1E]/5' : ''}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-[#1F1614] truncate">
                                {u.name}
                              </p>
                              {u.email && (
                                <p className="text-xs text-[#6B1A1E] flex items-center gap-1 mt-0.5 truncate">
                                  <Mail className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{u.email}</span>
                                </p>
                              )}
                              <p className="text-xs text-[#5A423B] mt-0.5">
                                {u.phone ? formatIndianPhoneDisplay(u.phone) : 'No phone'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => startEditUser(u)}
                              className="min-h-[38px] px-3 rounded-lg border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5 shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Manage</span>
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                            <span className="font-semibold text-[#6B1A1E]">{u.vipLevel}</span>
                            {isFrozen ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#9B1C1C]">
                                <Lock className="w-3.5 h-3.5" />
                                <span>Frozen</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#1B6B3A]">
                                <Check className="w-3.5 h-3.5" />
                                <span>Active</span>
                              </span>
                            )}
                            <span className="text-[#5A423B]">Credit: {u.creditScore}</span>
                            <span
                              className={`font-semibold ${
                                u.balance < 0 ? 'text-[#9B1C1C]' : 'text-[#1F1614]'
                              }`}
                            >
                              Balance: {formatSignedBalance(u.balance)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#EFE4D6] bg-[#FAF4EC] text-xs font-semibold text-[#5A423B]">
                          <th className="py-3 px-4">User</th>
                          <th className="py-3 px-4">Contact</th>
                          <th className="py-3 px-4">VIP</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Credit</th>
                          <th className="py-3 px-4 text-right">Balance</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F2E7DA] tabular-nums">
                        {users.map((u) => {
                          const selected = editingUser?.id === u.id;
                          const isFrozen = u.accountStatus === 'frozen';
                          return (
                            <tr
                              key={u.id}
                              className={selected ? 'bg-[#6B1A1E]/5' : 'hover:bg-[#FCF9F5]'}
                            >
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#1F1614]">{u.name}</p>
                                <p className="text-xs text-[#76615A]">
                                  Orders: {u.orderCount} · Addresses: {u.addressCount}
                                </p>
                              </td>
                              <td className="py-3 px-4 text-xs text-[#4B3934]">
                                {u.email && (
                                  <p className="font-medium text-[#6B1A1E] truncate max-w-[200px]">
                                    {u.email}
                                  </p>
                                )}
                                <p className="whitespace-nowrap text-[#5A423B]">
                                  {u.phone ? formatIndianPhoneDisplay(u.phone) : u.email ? 'No phone' : '—'}
                                </p>
                              </td>
                              <td className="py-3 px-4 text-xs font-semibold text-[#6B1A1E] whitespace-nowrap">
                                {u.vipLevel}
                              </td>
                              <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                                {isFrozen ? (
                                  <span className="inline-flex items-center gap-1 text-[#9B1C1C]">
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>Frozen</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[#1B6B3A]">
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Active</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-medium text-[#1F1614]">
                                {u.creditScore}
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-semibold whitespace-nowrap ${
                                  u.balance < 0 ? 'text-[#9B1C1C]' : 'text-[#1F1614]'
                                }`}
                              >
                                {formatSignedBalance(u.balance)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => startEditUser(u)}
                                  className="min-h-[36px] px-3 rounded-lg border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Manage</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>

          {editingUser && (() => {
            const rawAdj =
              userForm.balanceAmount.trim() === ''
                ? 0
                : Number(userForm.balanceAmount);
            const validAdj = Number.isFinite(rawAdj) && rawAdj >= 0 ? rawAdj : 0;
            const previewBalance =
              userForm.balanceAction === 'deduct'
                ? Math.round((editingUser.balance - validAdj) * 100) / 100
                : Math.round((editingUser.balance + validAdj) * 100) / 100;

            return (
              <form
                onSubmit={handleSaveUser}
                className="lg:col-span-5 bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#EFE4D6] pb-3">
                  <div>
                    <h2 className="text-base font-bold text-[#1F1614]">
                      Manage User
                    </h2>
                    <p className="text-xs text-[#76615A] tabular-nums">
                      Orders: {editingUser.orderCount} · Addresses: {editingUser.addressCount} · Wishlist: {editingUser.wishlistCount}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    aria-label="Close user editor"
                    className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#FAF4EC] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={userForm.name}
                      onChange={(e) =>
                        setUserForm((prev) => ({ ...prev, name: e.target.value }))
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                      India Phone Number{!editingUser.phone ? ' (Optional)' : ''}
                    </label>
                    <input
                      type="tel"
                      required={Boolean(editingUser.phone || userForm.phone.trim())}
                      value={userForm.phone}
                      onChange={(e) =>
                        setUserForm((prev) => ({ ...prev, phone: e.target.value }))
                      }
                      placeholder="+91 9876543210"
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={userForm.email}
                    onChange={(e) =>
                      setUserForm((prev) => ({ ...prev, email: e.target.value }))
                    }
                    placeholder="user@gmail.com"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                      VIP Input
                    </label>
                    <input
                      type="text"
                      list="vip-level-options"
                      required
                      maxLength={24}
                      value={userForm.vipLevel}
                      onChange={(e) =>
                        setUserForm((prev) => ({ ...prev, vipLevel: e.target.value }))
                      }
                      placeholder="e.g., VIP 1"
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <datalist id="vip-level-options">
                      {VIP_LEVELS.map((vip) => (
                        <option key={vip} value={vip} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                      Credit Score (0–100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={userForm.creditScore}
                      onChange={(e) =>
                        setUserForm((prev) => ({ ...prev, creditScore: e.target.value }))
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm tabular-nums"
                    />
                  </div>
                </div>

                {adminRole === 'admin' || staffAllowSensitive ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                        Account Status (Active / Frozen)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={userForm.accountStatus === 'active'}
                          onClick={() =>
                            setUserForm((prev) => ({ ...prev, accountStatus: 'active' }))
                          }
                          className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            userForm.accountStatus === 'active'
                              ? 'bg-[#1B6B3A] border-[#1B6B3A] text-white'
                              : 'bg-[#FCF9F5] border-[#DFD0C0] text-[#4B3934] hover:bg-[#FAF4EC]'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                          <span>Active User</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={userForm.accountStatus === 'frozen'}
                          onClick={() =>
                            setUserForm((prev) => ({ ...prev, accountStatus: 'frozen' }))
                          }
                          className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            userForm.accountStatus === 'frozen'
                              ? 'bg-[#9B1C1C] border-[#9B1C1C] text-white'
                              : 'bg-[#FCF9F5] border-[#DFD0C0] text-[#4B3934] hover:bg-[#FAF4EC]'
                          }`}
                        >
                          <Lock className="w-4 h-4" />
                          <span>Frozen User</span>
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E7DACB] bg-[#FCF9F5] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-semibold text-[#5A423B]">
                          Balance Adjustment
                        </span>
                        <span className="text-[#5A423B]">
                          Current:{' '}
                          <strong
                            className={
                              editingUser.balance < 0 ? 'text-[#9B1C1C]' : 'text-[#1F1614]'
                            }
                          >
                            {formatSignedBalance(editingUser.balance)}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={userForm.balanceAction === 'add'}
                          onClick={() =>
                            setUserForm((prev) => ({ ...prev, balanceAction: 'add' }))
                          }
                          className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            userForm.balanceAction === 'add'
                              ? 'bg-[#6B1A1E] border-[#6B1A1E] text-white'
                              : 'bg-white border-[#DFD0C0] text-[#4B3934] hover:bg-[#FAF4EC]'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Balance</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={userForm.balanceAction === 'deduct'}
                          onClick={() =>
                            setUserForm((prev) => ({ ...prev, balanceAction: 'deduct' }))
                          }
                          className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            userForm.balanceAction === 'deduct'
                              ? 'bg-[#6B1A1E] border-[#6B1A1E] text-white'
                              : 'bg-white border-[#DFD0C0] text-[#4B3934] hover:bg-[#FAF4EC]'
                          }`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                          <span>Deduct Balance</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={userForm.balanceAmount}
                          onChange={(e) =>
                            setUserForm((prev) => ({
                              ...prev,
                              balanceAmount: e.target.value,
                            }))
                          }
                          placeholder="Enter amount (₹)"
                          className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-white text-sm tabular-nums"
                        />
                        <div className="text-right text-xs tabular-nums shrink-0">
                          <p className="text-[#76615A]">After Save</p>
                          <p
                            className={`font-bold ${
                              previewBalance < 0 ? 'text-[#9B1C1C]' : 'text-[#1F1614]'
                            }`}
                          >
                            {formatSignedBalance(previewBalance)}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                        Reset Password (Optional)
                      </label>
                      <input
                        type="password"
                        minLength={6}
                        value={userForm.newPassword}
                        onChange={(e) =>
                          setUserForm((prev) => ({ ...prev, newPassword: e.target.value }))
                        }
                        placeholder="Leave blank to keep"
                        className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                      />
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-[#E7DACB] bg-[#FAF4EC] p-3.5 text-xs text-[#5A423B] leading-relaxed">
                    Basic profile mode is active. Balance adjustments, freeze status, and password resets require Full Admin access.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingUser}
                  className="w-full min-h-[46px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {savingUser ? 'Saving User...' : 'Save User Details'}
                </button>
              </form>
            );
          })()}
        </div>
      )}

      {/* TAB 2: PRODUCT MANAGEMENT (ADD & EDIT) */}
      {adminRole === 'admin' && activeTab === 'products' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div
            className={`${
              productEditorMode !== 'closed' ? 'lg:col-span-7' : 'lg:col-span-12'
            } space-y-4`}
          >
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#76615A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Filter products by code, title, category, or artisan..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#E7DACB] text-sm"
                />
              </div>
              <button
                type="button"
                onClick={openAddProductForm}
                className="min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Product</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden">
              {productsLoading ? (
                <div className="p-8 text-center text-sm text-[#76615A]">
                  Loading products...
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#76615A]">
                  No products found.
                </div>
              ) : (
                <div className="divide-y divide-[#F2E7DA]">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:bg-[#FCF9F5]"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#F5ECE2] border border-[#E7DACB] shrink-0">
                          <ProductMedia
                            image={p.image}
                            svgKey={p.svgKey}
                            alt={p.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#76615A] tabular-nums truncate">
                            Code: {p.code} · {p.category} · {p.origin}
                            {p.wishlistOnly ? ' · Wishlist Code Search Only' : ''}
                          </p>
                          <p className="text-sm sm:text-base font-bold text-[#1F1614] truncate">
                            {p.title}
                          </p>
                          <p className="text-xs font-semibold text-[#6B1A1E] tabular-nums">
                            ₹{p.price.toLocaleString('en-IN')}{' '}
                            <span className="text-[#76615A] font-normal">
                              · {p.artisan}
                            </span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditProductForm(p)}
                        className="min-h-[38px] px-3.5 rounded-lg border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center justify-center gap-1.5 self-start sm:self-auto shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {productEditorMode !== 'closed' && (
            <form
              onSubmit={handleSaveProduct}
              className="lg:col-span-5 bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#EFE4D6] pb-3">
                <h2 className="text-base font-bold text-[#1F1614]">
                  {productEditorMode === 'add' ? 'Add New Product' : 'Edit Product Detail'}
                </h2>
                <button
                  type="button"
                  onClick={() => setProductEditorMode('closed')}
                  aria-label="Close product form"
                  className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#FAF4EC] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Code
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.code}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, code: e.target.value }))
                    }
                    placeholder="KK-110"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm uppercase tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Category
                  </label>
                  <select
                    value={productForm.category}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        category: e.target.value as CategoryId,
                      }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                  Product Title
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={productForm.title}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="e.g., Handwoven Banarasi Cushion"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Price (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={productForm.price}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, price: e.target.value }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Original (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={productForm.originalPrice}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        originalPrice: e.target.value,
                      }))
                    }
                    placeholder="Optional"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Discount Tag
                  </label>
                  <input
                    type="text"
                    value={productForm.discountLabel}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        discountLabel: e.target.value,
                      }))
                    }
                    placeholder="15% OFF"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Artisan Guild
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.artisan}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, artisan: e.target.value }))
                    }
                    placeholder="e.g., Jaipur Craft Collective"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Origin Region
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.origin}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, origin: e.target.value }))
                    }
                    placeholder="e.g., Jaipur, Rajasthan"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Materials
                  </label>
                  <input
                    type="text"
                    value={productForm.materials}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, materials: e.target.value }))
                    }
                    placeholder="Organic cotton, brass, etc."
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                    Dimensions
                  </label>
                  <input
                    type="text"
                    value={productForm.dimensions}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, dimensions: e.target.value }))
                    }
                    placeholder="e.g., 30 cm x 30 cm"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[#5A423B]">
                  Product Image (Upload File, Preset, or URL)
                </label>

                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#F5ECE2] border border-[#E7DACB] shrink-0">
                    <ProductMedia
                      image={productForm.image || undefined}
                      alt={productForm.title || 'Product preview'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <label
                      className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-xl border border-[#6B1A1E] text-xs font-semibold text-[#6B1A1E] hover:bg-[#6B1A1E]/5 cursor-pointer transition-colors ${
                        uploadingImage ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'Uploading...' : 'Upload Image File'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        disabled={uploadingImage}
                        onChange={handleProductImageUpload}
                        className="sr-only"
                      />
                    </label>
                    <p className="text-[11px] text-[#76615A]">
                      PNG, JPG, WebP, or GIF up to 3 MB stored on backend.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PRESET_PRODUCT_IMAGES.map((preset) => (
                    <button
                      key={preset.path}
                      type="button"
                      onClick={() =>
                        setProductForm((prev) => ({ ...prev, image: preset.path }))
                      }
                      className={`p-1.5 rounded-xl border text-[11px] font-medium truncate transition-colors ${
                        productForm.image === preset.path
                          ? 'border-[#6B1A1E] bg-[#6B1A1E]/10 text-[#6B1A1E]'
                          : 'border-[#E7DACB] text-[#5A423B] hover:bg-[#FAF4EC]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={productForm.image}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, image: e.target.value }))
                  }
                  placeholder="/uploads/..., /src/assets/images/..., or https://..."
                  className="w-full min-h-[40px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                  Description
                </label>
                <textarea
                  required
                  rows={3}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Describe craftsmanship and details..."
                  className="w-full p-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-sm text-[#1F1614] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.wishlistOnly}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        wishlistOnly: e.target.checked,
                        featured: e.target.checked ? false : prev.featured,
                      }))
                    }
                    className="w-4 h-4 accent-[#6B1A1E]"
                  />
                  <span>Wishlist code search only (hide from Product list)</span>
                </label>

                {!productForm.wishlistOnly && (
                  <label className="flex items-center gap-2.5 text-sm text-[#1F1614] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.featured}
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, featured: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#6B1A1E]"
                    />
                    <span>Show in Home Featured Products</span>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={savingProduct}
                className="w-full min-h-[46px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {savingProduct
                  ? 'Saving Product...'
                  : productEditorMode === 'add'
                    ? 'Create Product'
                    : 'Save Product Changes'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: ADDRESS SEARCH & DELIVERY TRACKING POINT PHOTO */}
      {adminRole === 'admin' && activeTab === 'addresses' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Address Search & List */}
          <div className="lg:col-span-6 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadAddressesAndPhotos(addressSearch, addressSearchBy);
              }}
              className="bg-white rounded-2xl border border-[#E7DACB] p-4 space-y-2.5"
            >
              <label
                htmlFor="admin-address-phone-search"
                className="block text-xs font-semibold text-[#5A423B]"
              >
                Search User Delivery ID, Email, or Phone Number
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Search address field"
                  value={addressSearchBy}
                  onChange={(e) => {
                    const nextField = e.target.value as 'all' | 'email' | 'phone' | 'name';
                    setAddressSearchBy(nextField);
                    void loadAddressesAndPhotos(addressSearch, nextField);
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-[#FCF9F5] border border-[#DFD0C0] text-xs sm:text-sm font-medium text-[#4B3934]"
                >
                  <option value="all">All Fields</option>
                  <option value="email">Email Address</option>
                  <option value="phone">Phone Number</option>
                  <option value="name">Name</option>
                </select>
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#76615A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-address-phone-search"
                    type="search"
                    value={addressSearch}
                    onChange={(e) => {
                      const next = e.target.value;
                      setAddressSearch(next);
                      if (!next.trim()) {
                        void loadAddressesAndPhotos('', addressSearchBy);
                      }
                    }}
                    placeholder={
                      addressSearchBy === 'email'
                        ? 'Enter user email address (e.g., user@gmail.com)...'
                        : addressSearchBy === 'phone'
                          ? 'Enter user phone number (e.g., 9876543210)...'
                          : addressSearchBy === 'name'
                            ? 'Enter account or recipient name...'
                            : 'Enter Delivery ID (KK-...), email, phone, name, or PIN...'
                    }
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#FCF9F5] border border-[#DFD0C0] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
                >
                  Search
                </button>
              </div>
            </form>

            <div className="space-y-3">
              {addressesLoading ? (
                <div className="bg-white rounded-2xl border border-[#E7DACB] p-8 text-center text-sm text-[#76615A]">
                  Searching user addresses...
                </div>
              ) : addresses.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#E7DACB] p-8 text-center text-sm text-[#76615A]">
                  No saved user addresses match your search. Users can add addresses during checkout or in Profile → My Addresses.
                </div>
              ) : (
                addresses.map((addr) => {
                  const isSelected = selectedAddress?.id === addr.id;
                  return (
                    <div
                      key={addr.id}
                      className={`bg-white rounded-2xl border p-4 space-y-3 transition-colors ${
                        isSelected ? 'border-[#6B1A1E] bg-[#6B1A1E]/[0.02]' : 'border-[#E7DACB]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs text-[#76615A]">
                            Account: <span className="font-semibold text-[#1F1614]">{addr.userName}</span>{' '}
                            {addr.userPhone ? `(${formatIndianPhoneDisplay(addr.userPhone)})` : ''}
                          </p>
                          {addr.userEmail && (
                            <p className="text-xs text-[#6B1A1E] flex items-center gap-1 truncate">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span className="truncate">{addr.userEmail}</span>
                            </p>
                          )}
                          <p className="text-sm font-bold text-[#1F1614]">
                            {addr.recipientName} · {addr.label}
                          </p>
                          <p className="text-xs text-[#4B3934]">
                            {addr.street}, {addr.city} - <span className="tabular-nums">{addr.postalCode}</span>
                          </p>
                          {addr.phone && (
                            <p className="text-xs text-[#76615A] tabular-nums">
                              Phone: {formatIndianPhoneDisplay(addr.phone)}
                            </p>
                          )}
                          {addr.deliveryId && (
                            <p className="text-xs font-bold text-[#6B1A1E] tabular-nums">
                              Delivery ID: {addr.deliveryId}
                            </p>
                          )}
                          {addr.latestTrackingCode && addr.latestTrackingCode !== addr.deliveryId && (
                            <p className="text-xs text-[#5A423B] font-medium tabular-nums">
                              Latest Tracking: {addr.latestTrackingCode}
                              {addr.latestOrderStatus ? ` (${addr.latestOrderStatus})` : ''}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => openGeneratePhotoForAddress(addr)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors self-start"
                        >
                          <Camera className="w-4 h-4" />
                          <span>Generate Photo</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Delivery Tracking Point Photo Generator & Preview */}
          <div className="lg:col-span-6 space-y-5">
            {selectedAddress && (
              <form
                onSubmit={handleGenerateTrackingPhoto}
                className="bg-white rounded-2xl border border-[#E7DACB] p-5 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#EFE4D6] pb-3">
                  <div>
                    <h2 className="text-base font-bold text-[#1F1614]">
                      Generate Delivery Tracking Point Photo
                    </h2>
                    <p className="text-xs text-[#76615A]">
                      {selectedAddress.recipientName} · {selectedAddress.city} ({selectedAddress.postalCode})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAddress(null)}
                    aria-label="Close generator"
                    className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#FAF4EC] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-xl bg-[#FAF4EC] border border-[#E7DACB] p-3.5 space-y-1 text-xs">
                  <p className="font-semibold text-[#6B1A1E]">
                    Default Delivery Route
                  </p>
                  <p className="text-[#1F1614]">
                    <span className="font-semibold">From:</span> Company Storage (Jaipur)
                  </p>
                  <p className="text-[#1F1614]">
                    <span className="font-semibold">To:</span> {selectedAddress.recipientName} —{' '}
                    {selectedAddress.street}, {selectedAddress.city} - {selectedAddress.postalCode}
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                      Choose Delivery Route Stage (1–4)
                    </label>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {CHECKPOINT_STAGE_OPTIONS.map((stage) => {
                        const active = photoStage === stage.value;
                        return (
                          <button
                            key={stage.value}
                            type="button"
                            onClick={() => setPhotoStage(stage.value)}
                            className={`text-left min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-[#6B1A1E] text-white border-[#6B1A1E]'
                                : 'bg-[#FCF9F5] text-[#4B3934] border-[#DFD0C0] hover:bg-[#FAF4EC]'
                            }`}
                          >
                            {stage.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#5A423B] mb-1">
                      Delivery ID / Tracking Code
                    </label>
                    <input
                      type="text"
                      value={photoTrackingCode}
                      onChange={(e) => setPhotoTrackingCode(e.target.value)}
                      placeholder={selectedAddress.deliveryId || 'Auto-generate KK-...'}
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm tabular-nums"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={generatingPhoto}
                  className="w-full min-h-[46px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {generatingPhoto
                      ? 'Generating Route Map Photo...'
                      : 'Generate Route Map Photo'}
                  </span>
                </button>
              </form>
            )}

            {latestGeneratedPhoto ? (
              <div className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden shadow-xs">
                <div className="aspect-[88/82] bg-[#CFE5FB]">
                  <img
                    src={latestGeneratedPhoto.photoUrl}
                    alt={`India delivery map for ${latestGeneratedPhoto.recipientName}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-3 border-t border-[#EFE4D6]">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1F1614] truncate">
                      {latestGeneratedPhoto.trackingCode} · {latestGeneratedPhoto.checkpointStage}
                    </p>
                    <p className="text-xs text-[#76615A] truncate">
                      Company Storage → {latestGeneratedPhoto.recipientName} ({latestGeneratedPhoto.city} -{' '}
                      {latestGeneratedPhoto.postalCode})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadCompositeTrackingPhoto(latestGeneratedPhoto)}
                    className="min-h-[40px] px-4 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PNG</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[#E7DACB] p-8 text-center space-y-2">
                <Camera className="w-8 h-8 text-[#6B1A1E] mx-auto" />
                <p className="font-semibold text-sm text-[#1F1614]">
                  Select a user address to generate a route map photo
                </p>
                <p className="text-xs text-[#76615A]">
                  Click Generate Photo on any address on the left to capture a navigation map from Company Storage to the user&apos;s address.
                </p>
              </div>
            )}

            {trackingPhotos.length > 1 && (
              <div className="bg-white rounded-2xl border border-[#E7DACB] p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#5A423B]">
                  Recent Route Map Photos ({trackingPhotos.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {trackingPhotos.map((tp) => (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => setLatestGeneratedPhoto(tp)}
                      className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-colors ${
                        latestGeneratedPhoto?.id === tp.id
                          ? 'border-[#6B1A1E] bg-[#6B1A1E]/5'
                          : 'border-[#EFE4D6] hover:bg-[#FAF4EC]'
                      }`}
                    >
                      <img
                        src={tp.photoUrl}
                        alt={tp.checkpointStage}
                        referrerPolicy="no-referrer"
                        className="w-16 h-10 rounded-lg object-cover bg-[#F3EFE6] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#1F1614] truncate tabular-nums">
                          {tp.trackingCode} · {tp.checkpointStage}
                        </p>
                        <p className="text-[11px] text-[#76615A] truncate">
                          Company Storage → {tp.recipientName} ({tp.city} - {tp.postalCode})
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CART ORDER MANAGEMENT (SEARCH PHONE OR GMAIL & ADJUST PRODUCT ORDER QUANTITY) */}
      {adminRole === 'admin' && activeTab === 'cart-orders' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadCartOrders(cartOrderSearch, cartOrderSearchBy);
            }}
            className="bg-white rounded-2xl border border-[#E7DACB] p-4 space-y-2.5"
          >
            <label
              htmlFor="admin-cart-order-search"
              className="block text-xs font-semibold text-[#5A423B]"
            >
              Search User by Phone Number or Gmail
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                aria-label="Search cart order user field"
                value={cartOrderSearchBy}
                onChange={(e) => {
                  const nextField = e.target.value as 'all' | 'phone' | 'email';
                  setCartOrderSearchBy(nextField);
                  void loadCartOrders(cartOrderSearch, nextField);
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#FCF9F5] border border-[#DFD0C0] text-xs sm:text-sm font-medium text-[#4B3934]"
              >
                <option value="all">Phone or Gmail</option>
                <option value="phone">Phone Number</option>
                <option value="email">Gmail / Email</option>
              </select>
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#76615A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-cart-order-search"
                  type="search"
                  value={cartOrderSearch}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCartOrderSearch(next);
                    if (!next.trim()) {
                      void loadCartOrders('', cartOrderSearchBy);
                    }
                  }}
                  placeholder={
                    cartOrderSearchBy === 'phone'
                      ? 'Enter user phone number (e.g., 9876543210)...'
                      : cartOrderSearchBy === 'email'
                        ? 'Enter user Gmail address (e.g., user@gmail.com)...'
                        : 'Enter phone number or Gmail address...'
                  }
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#FCF9F5] border border-[#DFD0C0] text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                Search
              </button>
            </div>
          </form>

          {cartOrdersLoading ? (
            <div className="bg-white rounded-2xl border border-[#E7DACB] p-8 text-center text-sm text-[#76615A]">
              Loading user cart orders &amp; history...
            </div>
          ) : cartOrderUsers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E7DACB] p-8 text-center text-sm text-[#76615A]">
              No users match that phone number or Gmail address.
            </div>
          ) : (
            <div className="space-y-5">
              {cartOrderUsers.map(({ user: recordUser, cartItems, history }) => {
                const isFrozen = recordUser.accountStatus === 'frozen';
                const totalHistoryProducts = history.reduce(
                  (sum, h) => sum + (h.itemCount || 0),
                  0
                );
                const isAddingNewEntry = newHistoryUserId === recordUser.id;
                const catalogOptions = products.length > 0 ? products : PRODUCTS;

                return (
                  <section
                    key={recordUser.id}
                    className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden shadow-xs"
                  >
                    {/* User Summary Header */}
                    <div className="p-4 sm:p-5 bg-[#FAF4EC] border-b border-[#E7DACB] flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-[#1F1614] truncate">
                            {recordUser.name}
                          </h2>
                          <span className="px-2 py-0.5 rounded-md bg-[#6B1A1E]/10 text-[#6B1A1E] text-[11px] font-semibold">
                            {recordUser.vipLevel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              isFrozen
                                ? 'bg-[#FDF2F2] text-[#9B1C1C]'
                                : 'bg-[#ECFDF5] text-[#065F46]'
                            }`}
                          >
                            {isFrozen ? 'Frozen' : 'Active'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5A423B]">
                          {recordUser.email && (
                            <span className="inline-flex items-center gap-1 text-[#6B1A1E] font-medium">
                              <Mail className="w-3.5 h-3.5 shrink-0" />
                              <span>{recordUser.email}</span>
                            </span>
                          )}
                          <span className="tabular-nums">
                            Phone:{' '}
                            {recordUser.phone
                              ? formatIndianPhoneDisplay(recordUser.phone)
                              : 'Not set'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0 tabular-nums">
                        <div className="rounded-xl bg-white border border-[#DFD0C0] px-3 py-1.5">
                          <p className="text-[10px] text-[#76615A]">Balance</p>
                          <p
                            className={`text-sm font-bold ${
                              recordUser.balance < 0 ? 'text-[#9B1C1C]' : 'text-[#1F1614]'
                            }`}
                          >
                            {formatSignedBalance(recordUser.balance)}
                          </p>
                        </div>

                        <div className="rounded-xl bg-white border border-[#DFD0C0] px-3 py-1.5">
                          <p className="text-[10px] text-[#76615A]">Ordered Products</p>
                          <p className="text-sm font-bold text-[#1F1614]">
                            {totalHistoryProducts}{' '}
                            {totalHistoryProducts === 1 ? 'unit' : 'units'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (isAddingNewEntry) {
                              setNewHistoryUserId(null);
                            } else {
                              setNewHistoryUserId(recordUser.id);
                              setNewHistoryForm({
                                productId:
                                  cartItems[0]?.productId ??
                                  catalogOptions[0]?.id ??
                                  '',
                                quantity: '1',
                                packageId: 'pkg1',
                              });
                            }
                          }}
                          className="min-h-[42px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {isAddingNewEntry
                              ? 'Cancel Add Order'
                              : 'Add Product Order'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Active Cart Snapshot */}
                    {cartItems.length > 0 && (
                      <div className="px-4 sm:px-5 py-3 bg-[#FCF9F5] border-b border-[#EFE4D6] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-[#5A423B]">
                          <ShoppingCart className="w-3.5 h-3.5 text-[#6B1A1E]" />
                          <span className="font-semibold text-[#1F1614]">
                            Current Cart ({cartItems.reduce((s, i) => s + i.quantity, 0)}{' '}
                            products):
                          </span>
                          <span>
                            {cartItems
                              .map((ci) => `${ci.code} ${ci.title} × ${ci.quantity}`)
                              .join(', ')}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Optional Inline Form to Add New Product Order Entry */}
                    {isAddingNewEntry && (
                      <form
                        onSubmit={(e) => void handleCreateHistoryEntry(e, recordUser)}
                        className="p-4 sm:p-5 bg-[#FFFDF9] border-b border-[#E7DACB] space-y-3"
                      >
                        <p className="text-xs font-bold text-[#1F1614]">
                          Add Product Order to {recordUser.name}&apos;s History (Product Qty Only)
                        </p>
                        <div className="grid sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-[#5A423B] mb-1">
                              Product
                            </label>
                            <select
                              value={newHistoryForm.productId}
                              onChange={(e) =>
                                setNewHistoryForm((prev) => ({
                                  ...prev,
                                  productId: e.target.value,
                                }))
                              }
                              className="w-full min-h-[40px] px-3 rounded-xl border border-[#DFD0C0] bg-white text-sm"
                            >
                              {catalogOptions.map((prod) => (
                                <option key={prod.id} value={prod.id}>
                                  {prod.code} · {prod.title}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#5A423B] mb-1">
                              Product Order Quantity
                            </label>
                            <input
                              type="number"
                              required
                              min={1}
                              max={100}
                              step={1}
                              value={newHistoryForm.quantity}
                              onChange={(e) =>
                                setNewHistoryForm((prev) => ({
                                  ...prev,
                                  quantity: e.target.value,
                                }))
                              }
                              placeholder="1"
                              className="w-full min-h-[40px] px-3 rounded-xl border border-[#DFD0C0] bg-white text-sm tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#5A423B] mb-1">
                              Package
                            </label>
                            <select
                              value={newHistoryForm.packageId}
                              onChange={(e) =>
                                setNewHistoryForm((prev) => ({
                                  ...prev,
                                  packageId: e.target.value as CommissionPackageId,
                                }))
                              }
                              className="w-full min-h-[40px] px-3 rounded-xl border border-[#DFD0C0] bg-white text-sm"
                            >
                              {COMMISSION_PACKAGES.map((pkg) => (
                                <option key={pkg.id} value={pkg.id}>
                                  {pkg.title} ({pkg.percent}%)
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={creatingHistory}
                            className="min-h-[40px] px-4 rounded-xl bg-[#065F46] hover:bg-[#054E3A] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {creatingHistory
                                ? 'Adding...'
                                : 'Add Product to User History'}
                            </span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* User Cart Order History List */}
                    <div className="divide-y divide-[#F2E7DA]">
                      {history.length === 0 ? (
                        <div className="p-5 text-xs text-[#76615A]">
                          No product order history for this user yet. Use &ldquo;Add Product Order&rdquo; above to add a product order, or wait until the user confirms an order.
                        </div>
                      ) : (
                        history.map((entry) => {
                          const leadItem = entry.items[0];
                          const itemsText = entry.items
                            .map((item) => `${item.title} × ${item.quantity}`)
                            .join(', ');
                          const codesText = entry.items
                            .map((item) => item.code)
                            .join(', ');
                          const adjustState = historyAdjustInputs[entry.id] ?? {
                            quantity: '1',
                            productId: leadItem?.productId ?? '',
                          };
                          const isBusy = adjustingHistoryId === entry.id;

                          return (
                            <div
                              key={entry.id}
                              className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                            >
                              <div className="flex items-start gap-3.5 min-w-0">
                                <div className="w-14 h-14 rounded-xl bg-[#F5ECE2] border border-[#E7DACB] overflow-hidden shrink-0 flex items-center justify-center">
                                  {leadItem ? (
                                    <ProductMedia
                                      image={leadItem.image}
                                      svgKey={leadItem.svgKey}
                                      alt={leadItem.title}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <ShoppingCart className="w-5 h-5 text-[#6B1A1E]" />
                                  )}
                                </div>
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-[11px] font-semibold text-[#6B1A1E] tabular-nums">
                                    {entry.id} · {entry.packageTitle} ·{' '}
                                    {formatDateTime(entry.createdAt)}
                                  </p>
                                  <p className="text-sm font-bold text-[#1F1614] truncate">
                                    {itemsText || entry.packageTitle}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                                    {codesText && (
                                      <span className="text-[#76615A]">
                                        Code: {codesText}
                                      </span>
                                    )}
                                    <span className="text-[#1F1614] font-bold">
                                      Product Order Qty: {entry.itemCount}{' '}
                                      {entry.itemCount === 1 ? 'unit' : 'units'}
                                    </span>
                                    {entry.commissionEarned > 0 && (
                                      <span className="font-semibold text-[#065F46]">
                                        Commission: +₹{entry.commissionEarned.toLocaleString('en-IN')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Add / Reduce Product Order Quantity Controls */}
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {entry.items.length > 1 && (
                                  <select
                                    aria-label={`Select product in order ${entry.id}`}
                                    value={adjustState.productId || leadItem?.productId || ''}
                                    onChange={(e) =>
                                      setHistoryAdjustInputs((prev) => ({
                                        ...prev,
                                        [entry.id]: {
                                          ...adjustState,
                                          productId: e.target.value,
                                        },
                                      }))
                                    }
                                    className="min-h-[40px] max-w-[180px] px-2.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-xs font-medium text-[#4B3934]"
                                  >
                                    {entry.items.map((item) => (
                                      <option key={item.productId} value={item.productId}>
                                        {item.code} · {item.title} (×{item.quantity})
                                      </option>
                                    ))}
                                  </select>
                                )}

                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  step={1}
                                  aria-label={`Product quantity to add or reduce for ${entry.id}`}
                                  value={adjustState.quantity}
                                  onChange={(e) =>
                                    setHistoryAdjustInputs((prev) => ({
                                      ...prev,
                                      [entry.id]: {
                                        ...adjustState,
                                        quantity: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Qty"
                                  className="w-20 min-h-[40px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm tabular-nums text-center"
                                />

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleAdjustHistoryProductQuantity(
                                      entry,
                                      recordUser,
                                      'add'
                                    )
                                  }
                                  className="min-h-[40px] px-3.5 rounded-xl bg-[#065F46] hover:bg-[#054E3A] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Add Product</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleAdjustHistoryProductQuantity(
                                      entry,
                                      recordUser,
                                      'reduce'
                                    )
                                  }
                                  className="min-h-[40px] px-3.5 rounded-xl border border-[#E5B8B8] bg-[#FDF2F2] hover:bg-[#FBE4E4] disabled:opacity-60 text-[#9B1C1C] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                  <span>Reduce Product</span>
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: WITHDRAWALS MANAGEMENT (FULL ADMIN ONLY) */}
      {adminRole === 'admin' && activeTab === 'withdrawals' && (
        <div className="space-y-5">
          {/* Withdrawal Code Control Card */}
          <div className="max-w-2xl bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFE4D6] pb-3.5">
              <div>
                <h2 className="text-base font-bold text-[#1F1614]">
                  Customer Withdrawal Code
                </h2>
                <p className="text-xs text-[#76615A] mt-0.5">
                  Users must enter this code in Profile → Withdrawal before submitting a payout request. Stored securely hashed on the server.
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-semibold shrink-0 self-start ${
                  withdrawalCodeConfig.configured
                    ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                    : 'bg-[#FDF2F2] text-[#8A1C1C] border border-[#F2C6C6]'
                }`}
              >
                {withdrawalCodeConfig.configured ? 'Code Active' : 'No Code Set'}
              </span>
            </div>

            {withdrawalCodeConfig.usesEnvCode ? (
              <div className="rounded-xl bg-[#FAF4EC] border border-[#E7DACB] p-3.5 text-xs text-[#5A423B]">
                Withdrawal code is currently managed by the{' '}
                <span className="font-mono font-semibold">WITHDRAWAL_CODE</span>{' '}
                environment variable on the server.
              </div>
            ) : (
              <form onSubmit={handleSaveWithdrawalCode} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                    {withdrawalCodeConfig.configured
                      ? 'New Withdrawal Code (replaces current code)'
                      : 'Set Withdrawal Code (4–64 characters)'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    maxLength={64}
                    value={newWithdrawalCode}
                    onChange={(e) => setNewWithdrawalCode(e.target.value)}
                    placeholder="Enter withdrawal code to give to approved users"
                    className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingWithdrawalCode || newWithdrawalCode.trim().length < 4}
                    className="min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    {savingWithdrawalCode ? 'Saving...' : 'Save Withdrawal Code'}
                  </button>
                  {withdrawalCodeConfig.configured && (
                    <button
                      type="button"
                      disabled={savingWithdrawalCode}
                      onClick={() => void handleClearWithdrawalCode()}
                      className="min-h-[44px] px-4 rounded-xl border border-[#F2C6C6] bg-[#FDF2F2] hover:bg-[#FBE4E4] text-xs font-semibold text-[#8A1C1C]"
                    >
                      Disable Withdrawals
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>

          {/* Withdrawal Requests List */}
          <div className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#EFE4D6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1F1614]">
                  Withdrawal Requests ({withdrawalRequests.length})
                </h2>
                <p className="text-xs text-[#76615A]">
                  Review bank account details and approve or reject submitted requests.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#76615A] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={withdrawalSearch}
                    onChange={(e) => setWithdrawalSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void loadWithdrawals(withdrawalSearch, withdrawalStatusFilter);
                      }
                    }}
                    placeholder="Search name, bank, IFSC..."
                    className="min-h-[40px] pl-9 pr-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-xs sm:text-sm"
                  />
                </div>
                <select
                  value={withdrawalStatusFilter}
                  onChange={(e) => {
                    const next = e.target.value as 'all' | WithdrawalStatus;
                    setWithdrawalStatusFilter(next);
                    void loadWithdrawals(withdrawalSearch, next);
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-xs sm:text-sm font-medium text-[#5A423B]"
                >
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
                <button
                  type="button"
                  disabled={withdrawalsLoading}
                  onClick={() => void loadWithdrawals(withdrawalSearch, withdrawalStatusFilter)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${withdrawalsLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {withdrawalsLoading && withdrawalRequests.length === 0 ? (
              <p className="p-6 text-sm text-[#76615A]">Loading withdrawal requests...</p>
            ) : withdrawalRequests.length === 0 ? (
              <p className="p-6 text-sm text-[#76615A]">No withdrawal requests found.</p>
            ) : (
              <div className="divide-y divide-[#EFE4D6]">
                {withdrawalRequests.map((reqItem) => {
                  const statusClass =
                    reqItem.status === 'approved'
                      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                      : reqItem.status === 'rejected'
                        ? 'bg-[#FDF2F2] text-[#8A1C1C] border-[#F2C6C6]'
                        : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';
                  return (
                    <div key={reqItem.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#1F1614]">
                              {reqItem.userName}
                            </span>
                            <span className="text-xs font-semibold text-[#6B1A1E] tabular-nums">
                              {reqItem.id}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold capitalize ${statusClass}`}
                            >
                              {reqItem.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#76615A] tabular-nums">
                            {reqItem.userPhone ? formatIndianPhoneDisplay(reqItem.userPhone) : reqItem.userEmail || 'No contact'} · Balance: ₹{reqItem.userBalance.toLocaleString('en-IN')} · {new Date(reqItem.createdAt).toLocaleString()}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={updatingWithdrawalId === reqItem.id || reqItem.status === 'approved'}
                            onClick={() => void handleUpdateWithdrawalStatus(reqItem.id, 'approved')}
                            className="min-h-[36px] px-3 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-45 text-white text-xs font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={updatingWithdrawalId === reqItem.id || reqItem.status === 'rejected'}
                            onClick={() => void handleUpdateWithdrawalStatus(reqItem.id, 'rejected')}
                            className="min-h-[36px] px-3 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 text-white text-xs font-semibold"
                          >
                            Reject
                          </button>
                          {reqItem.status !== 'pending' && (
                            <button
                              type="button"
                              disabled={updatingWithdrawalId === reqItem.id}
                              onClick={() => void handleUpdateWithdrawalStatus(reqItem.id, 'pending')}
                              className="min-h-[36px] px-3 rounded-lg border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#5A423B]"
                            >
                              Mark Pending
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-4 gap-2.5 text-xs bg-[#FAF4EC] rounded-xl p-3 border border-[#EFE4D6]">
                        <div>
                          <span className="block text-[#76615A]">Bank Name</span>
                          <span className="font-semibold text-[#1F1614]">{reqItem.bankName}</span>
                        </div>
                        <div>
                          <span className="block text-[#76615A]">Account Name</span>
                          <span className="font-semibold text-[#1F1614]">{reqItem.accountHolderName}</span>
                        </div>
                        <div>
                          <span className="block text-[#76615A]">Account Number</span>
                          <span className="font-semibold text-[#1F1614] tabular-nums">{reqItem.accountNumber}</span>
                        </div>
                        <div>
                          <span className="block text-[#76615A]">IFSC</span>
                          <span className="font-semibold text-[#1F1614] uppercase tabular-nums">{reqItem.ifscCode}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: COMPANY BRANDING (FULL ADMIN ONLY) */}
      {adminRole === 'admin' && activeTab === 'branding' && (
        <div className="max-w-2xl bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-6 space-y-5">
          <div className="border-b border-[#EFE4D6] pb-4">
            <h2 className="text-base font-bold text-[#1F1614]">
              Company Logo &amp; Company Name
            </h2>
            <p className="text-xs text-[#76615A] mt-0.5">
              Customize the storefront header, homepage hero, footer, About page, and Admin Console branding.
            </p>
          </div>

          {brandingLoading ? (
            <p className="text-sm text-[#76615A] py-4">Loading company branding...</p>
          ) : (
            <form onSubmit={handleSaveBranding} className="space-y-5">
              {/* Live Previews */}
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[#6B1A1E] text-white p-4 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/10 border border-[#E6A82E]/40 flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                    <KalaKartLotusLogo
                      className="w-full h-full"
                      overrideLogoUrl={brandLogoDraft.trim()}
                      overrideName={brandNameDraft.trim() || 'Company'}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-[#F3D8A4]">
                      Dark Header Preview
                    </p>
                    <p className="font-display text-lg font-bold truncate">
                      {brandNameDraft.trim() || 'KalaKart'}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-4 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white border border-[#E7DACB] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                    <KalaKartLotusLogo
                      className="w-full h-full"
                      overrideLogoUrl={brandLogoDraft.trim()}
                      overrideName={brandNameDraft.trim() || 'Company'}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-[#76615A]">
                      Light Bar Preview
                    </p>
                    <p className="font-display text-lg font-bold text-[#6B1A1E] truncate">
                      {brandNameDraft.trim() || 'KalaKart'}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-company-name"
                  className="block text-xs font-semibold text-[#5A423B] mb-1.5"
                >
                  Company Name
                </label>
                <input
                  id="admin-company-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={brandNameDraft}
                  onChange={(e) => setBrandNameDraft(e.target.value)}
                  placeholder="Enter company name (e.g., KalaKart)"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614]"
                />
              </div>

              <div className="space-y-3">
                <label
                  htmlFor="admin-company-logo-url"
                  className="block text-xs font-semibold text-[#5A423B]"
                >
                  Company Logo
                </label>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="min-h-[44px] px-4 rounded-xl border border-[#6B1A1E] bg-[#6B1A1E]/10 hover:bg-[#6B1A1E]/15 text-[#6B1A1E] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingBrandLogo ? 'Uploading...' : 'Upload Logo Image'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingBrandLogo}
                      onChange={handleBrandLogoUpload}
                    />
                  </label>

                  {brandLogoDraft && (
                    <button
                      type="button"
                      onClick={() => setBrandLogoDraft('')}
                      className="min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#5A423B] transition-colors"
                    >
                      Reset to Default Logo
                    </button>
                  )}
                </div>

                <input
                  id="admin-company-logo-url"
                  type="text"
                  maxLength={500}
                  value={brandLogoDraft}
                  onChange={(e) => setBrandLogoDraft(e.target.value)}
                  placeholder="Or paste an https:// logo image URL (leave blank for default lotus logo)"
                  className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614]"
                />
                <p className="text-[11px] text-[#76615A]">
                  Supports PNG, JPG, WebP, or GIF up to 3 MB. Square or horizontal logos with transparent backgrounds look best.
                </p>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingBranding || uploadingBrandLogo}
                  className="min-h-[48px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingBranding ? 'Saving...' : 'Save Company Branding'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 7: STAFF ACCESS SETTINGS (FULL ADMIN ONLY) */}
      {adminRole === 'admin' && activeTab === 'staff' && (
        <div className="max-w-2xl bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFE4D6] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#1F1614]">
                Staff Login &amp; User-Only Permissions
              </h2>
              <p className="text-xs text-[#76615A] mt-0.5">
                Create a separate Staff passcode so team members can sign in at /admin and manage users without access to Products or Addresses.
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-lg text-xs font-semibold shrink-0 self-start ${
                staffConfig.staffConfigured
                  ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                  : 'bg-[#FAF4EC] text-[#76615A] border border-[#E7DACB]'
              }`}
            >
              {staffConfig.staffConfigured ? 'Staff Login Active' : 'Staff Login Disabled'}
            </span>
          </div>

          {staffConfigLoading ? (
            <p className="text-sm text-[#76615A] py-4">Loading staff settings...</p>
          ) : (
            <form onSubmit={handleSaveStaffConfig} className="space-y-5">
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[#5A423B]">
                  What can Staff edit inside User Management?
                </label>

                <button
                  type="button"
                  onClick={() => setStaffAllowSensitiveDraft(true)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    staffAllowSensitiveDraft
                      ? 'border-[#6B1A1E] bg-[#6B1A1E]/5'
                      : 'border-[#E7DACB] hover:bg-[#FAF4EC]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#1F1614]">
                    All User Details (Including Balance &amp; Freeze Status)
                  </p>
                  <p className="text-xs text-[#5A423B] mt-0.5">
                    Staff can edit username, phone, VIP, credit score, balance add/deduct, active/frozen status, and reset user passwords.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setStaffAllowSensitiveDraft(false)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    !staffAllowSensitiveDraft
                      ? 'border-[#6B1A1E] bg-[#6B1A1E]/5'
                      : 'border-[#E7DACB] hover:bg-[#FAF4EC]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#1F1614]">
                    Basic Profile Details Only
                  </p>
                  <p className="text-xs text-[#5A423B] mt-0.5">
                    Staff can only view users and edit username, phone, VIP level, and credit score. Balance, freeze status, and password reset stay locked to Full Admin.
                  </p>
                </button>
              </div>

              {staffConfig.staffUsesEnvPasscode ? (
                <div className="rounded-xl bg-[#FAF4EC] border border-[#E7DACB] p-3.5 text-xs text-[#5A423B]">
                  Staff passcode is currently managed by the{' '}
                  <span className="font-mono font-semibold">STAFF_ADMIN_PASSCODE</span>{' '}
                  environment variable on the server.
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                    {staffConfig.staffConfigured
                      ? 'New Staff Passcode (leave blank to keep existing)'
                      : 'Set Staff Passcode (6+ characters)'}
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={newStaffPasscode}
                    onChange={(e) => setNewStaffPasscode(e.target.value)}
                    placeholder={
                      staffConfig.staffConfigured
                        ? 'Enter new passcode to replace current staff passcode'
                        : 'Enter a passcode to share with staff'
                    }
                    className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingStaffConfig}
                  className="min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {savingStaffConfig ? 'Saving...' : 'Save Staff Settings'}
                </button>

                {staffConfig.staffConfigured && !staffConfig.staffUsesEnvPasscode && (
                  <button
                    type="button"
                    disabled={savingStaffConfig}
                    onClick={handleClearStaffPasscode}
                    className="min-h-[46px] px-4 rounded-xl border border-[#F2C6C6] bg-[#FDF2F2] hover:bg-[#FBE4E4] text-xs font-semibold text-[#8A1C1C] transition-colors"
                  >
                    Disable Staff Login
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      )}

      {adminRole === 'admin' && activeTab === 'staff' && (
        <div className="max-w-2xl bg-white rounded-2xl border border-[#E7DACB] p-5 sm:p-6 space-y-5 mt-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFE4D6] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#1F1614]">
                Anti-Spam &amp; Blocked IPs (Cloud Synced)
              </h2>
              <p className="text-xs text-[#76615A] mt-0.5">
                Blocked spam IPs, sequential phone prefixes, and one-account-per-IP records back up to Cloud Firestore when you connect &amp; sync above.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSecurityBlocks()}
              disabled={securityBlocksLoading}
              className="min-h-[38px] px-3 rounded-xl border border-[#DFD0C0] bg-[#FAF4EC] hover:bg-[#EFE4D6] text-xs font-semibold text-[#5A423B] inline-flex items-center gap-1.5 shrink-0 self-start transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${securityBlocksLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          <form onSubmit={handleBlockIp} className="grid sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newBlockIp}
              onChange={(e) => setNewBlockIp(e.target.value)}
              placeholder="IP address to block (e.g. 203.0.113.5)"
              required
              className="sm:col-span-5 min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
            />
            <input
              type="text"
              value={newBlockReason}
              onChange={(e) => setNewBlockReason(e.target.value)}
              placeholder="Reason (optional)"
              className="sm:col-span-4 min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
            />
            <button
              type="submit"
              disabled={savingSecurityBlock}
              className="sm:col-span-3 min-h-[42px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              {savingSecurityBlock ? 'Blocking...' : 'Block IP'}
            </button>
          </form>

          {securityBlocksLoading ? (
            <p className="text-sm text-[#76615A] py-2">Loading blocked entries...</p>
          ) : securityBlocks.length === 0 ? (
            <div className="rounded-xl bg-[#FAF4EC] border border-[#E7DACB] p-4 text-xs text-[#76615A]">
              No blocked IPs or phone prefixes yet.
            </div>
          ) : (
            <div className="space-y-2">
              {securityBlocks.map((entry) => (
                <div
                  key={entry.key}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-[#E7DACB] bg-[#FCF9F5]"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-mono font-semibold text-[#1F1614] truncate">
                      {entry.key}
                    </p>
                    <p className="text-[11px] text-[#76615A] truncate">
                      {entry.reason || 'Blocked for spam'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnblockKey(entry.key)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#F2C6C6] bg-[#FDF2F2] hover:bg-[#FBE4E4] text-xs font-semibold text-[#8A1C1C] shrink-0 self-start sm:self-auto transition-colors"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
