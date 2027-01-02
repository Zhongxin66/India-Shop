import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Crown,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Heart,
  Info,
  Landmark,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  extractIndianMobileDigits,
  formatIndianPhoneDisplay,
  normalizeIndianPhone,
} from '../shared/phone';
import { api } from '../lib/api';
import { useBranding } from '../lib/branding';
import { useLanguage } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { ThemeToggle } from './ThemeToggle';
import type { Product } from '../shared/catalog';
import type {
  Address,
  ConfirmedOrderRecord,
  Order,
  ProfileSubView,
  TrackingPointPhoto,
  User,
  WithdrawalRequestRecord,
} from '../types';
import {
  DeliveryTruckIllustration,
  HeritageTajBackdrop,
  KalaKartLotusLogo,
  ProductMedia,
} from './ArtisanalArtwork';
import { AuthPanel } from './AuthPanel';

const TRACK_STAGES = ['Order Placed', 'Packed', 'Shipped', 'Delivered'] as const;

interface DeliveryRouteStageMeta {
  index: number;
  percent: number;
  rawStage: string;
}

function resolveDeliveryRouteStage(checkpointStage: string): DeliveryRouteStageMeta {
  switch (checkpointStage) {
    case 'Start delivery':
    case 'Origin Dispatch Hub':
      return { index: 0, percent: 2, rawStage: checkpointStage };
    case '10% delivery from company':
      return { index: 1, percent: 10, rawStage: checkpointStage };
    case 'Middle way from company and user address':
    case 'Regional Transit Hub':
    case 'Out for Delivery':
      return { index: 2, percent: 50, rawStage: checkpointStage };
    case 'Arrive door step':
    case 'Doorstep Delivered':
      return { index: 3, percent: 100, rawStage: checkpointStage };
    default:
      return { index: 1, percent: 10, rawStage: checkpointStage };
  }
}

async function downloadTrackingPhotoPng(photo: TrackingPointPhoto) {
  const canvas = document.createElement('canvas');
  canvas.width = 880;
  canvas.height = 820;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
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
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `kalakart-delivery-${photo.trackingCode}.png`;
  link.click();
}

function DeliveryTrackingMapCard({
  activePhoto,
  photos,
  activePhotoIndex,
  onSelectPhotoIndex,
}: {
  activePhoto: TrackingPointPhoto;
  photos: TrackingPointPhoto[];
  activePhotoIndex: number;
  onSelectPhotoIndex: (idx: number) => void;
}) {
  const { t, formatSavedTime } = useLanguage();
  const stageMeta = resolveDeliveryRouteStage(activePhoto.checkpointStage);
  const stageSteps = [
    { label: t.stageStartDelivery, pct: '2%' },
    { label: t.stageTenPercent, pct: '10%' },
    { label: t.stageMiddleWay, pct: '50%' },
    { label: t.stageArriveDoorstep, pct: '100%' },
  ];

  return (
    <div className="bg-white rounded-3xl border border-[#E7DACB] overflow-hidden shadow-xs">
      {/* Live Backend Checkpoint Progress Banner */}
      <div className="p-5 sm:p-6 border-b border-[#EFE4D6] bg-[#FAF4EC]/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B1A1E]">
              {t.deliveryProgressTitle}
            </p>
            <h3 className="text-base sm:text-lg font-bold text-[#1F1614] mt-0.5">
              {activePhoto.checkpointStage}
            </h3>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#6B1A1E] text-white text-xs font-bold tabular-nums">
            {stageMeta.percent}% · {activePhoto.trackingCode}
          </span>
        </div>

        <div className="space-y-2">
          <div className="w-full h-2.5 rounded-full bg-[#EADCCB] overflow-hidden">
            <div
              className="h-full bg-[#6B1A1E] rounded-full transition-all duration-500"
              style={{ width: `${Math.max(4, stageMeta.percent)}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {stageSteps.map((step, idx) => {
              const reached = idx <= stageMeta.index;
              const current = idx === stageMeta.index;
              return (
                <div
                  key={step.label}
                  className={`rounded-xl border px-2.5 py-2 text-[11px] transition-colors ${
                    current
                      ? 'border-[#6B1A1E] bg-[#6B1A1E] text-white font-semibold'
                      : reached
                        ? 'border-[#6B1A1E]/35 bg-white text-[#1F1614] font-medium'
                        : 'border-[#E7DACB] bg-white/60 text-[#8C746C]'
                  }`}
                >
                  <span className="block font-bold tabular-nums">
                    {idx + 1}. {step.pct}
                  </span>
                  <span className="block leading-snug mt-0.5">{step.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Header & Download */}
      <div className="px-5 py-3.5 border-b border-[#EFE4D6] flex flex-wrap items-center justify-between gap-2 bg-[#FCF9F5]">
        <div>
          <p className="text-xs font-semibold text-[#6B1A1E] uppercase tracking-wide">
            {t.deliveryRoutePhotoTitle}
          </p>
          <p className="text-sm font-bold text-[#1F1614] tabular-nums">
            {activePhoto.trackingCode} · {activePhoto.checkpointStage}
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadTrackingPhotoPng(activePhoto)}
          className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t.downloadDeliveryPhoto}</span>
        </button>
      </div>

      {/* Backend-generated India Route Map */}
      <div className="aspect-[88/82] bg-[#CFE5FB]">
        <img
          src={activePhoto.photoUrl}
          alt={`${t.deliveryRoutePhotoTitle} — ${activePhoto.trackingCode}`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
        />
      </div>

      <div className="p-5 sm:p-6 border-t border-[#EFE4D6] grid sm:grid-cols-2 gap-3.5 text-xs sm:text-sm">
        <div>
          <span className="text-[#76615A] block text-xs">{t.deliveryIdLabel}</span>
          <span className="font-bold text-[#1F1614] tabular-nums">
            {activePhoto.trackingCode}
          </span>
        </div>
        <div>
          <span className="text-[#76615A] block text-xs">{t.deliveryCheckpointLabel}</span>
          <span className="font-bold text-[#6B1A1E]">{activePhoto.checkpointStage}</span>
        </div>
        <div>
          <span className="text-[#76615A] block text-xs">{t.deliveryOriginLabel}</span>
          <span className="font-semibold text-[#1F1614]">
            {activePhoto.companyOrigin || 'Company Storage (Jaipur)'}
          </span>
        </div>
        <div>
          <span className="text-[#76615A] block text-xs">{t.deliveryCourierLabel}</span>
          <span className="font-semibold text-[#1F1614]">{activePhoto.courierName}</span>
        </div>
        <div>
          <span className="text-[#76615A] block text-xs">{t.deliveryRecipientLabel}</span>
          <span className="font-semibold text-[#1F1614]">
            {activePhoto.recipientName}
            {activePhoto.recipientPhone
              ? ` (${formatIndianPhoneDisplay(activePhoto.recipientPhone)})`
              : ''}
          </span>
        </div>
        <div>
          <span className="text-[#76615A] block text-xs">{t.deliveryUpdatedLabel}</span>
          <span className="font-semibold text-[#1F1614] tabular-nums">
            {formatSavedTime(activePhoto.capturedAt)}
          </span>
        </div>
        <div className="sm:col-span-2">
          <span className="text-[#76615A] block text-xs">{t.deliveryAddressLabel}</span>
          <span className="font-semibold text-[#1F1614]">
            {activePhoto.street}, {activePhoto.city} -{' '}
            <span className="tabular-nums">{activePhoto.postalCode}</span>
          </span>
        </div>
      </div>

      {photos.length > 1 && (
        <div className="px-5 pb-5 pt-3 border-t border-[#EFE4D6] space-y-2">
          <p className="text-xs font-bold text-[#5A423B]">
            {t.recentDeliveryCheckpoints} ({photos.length})
          </p>
          <div className="space-y-2">
            {photos.map((tp, idx) => (
              <button
                key={tp.id}
                type="button"
                onClick={() => onSelectPhotoIndex(idx)}
                className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-colors ${
                  idx === activePhotoIndex
                    ? 'border-[#6B1A1E] bg-[#6B1A1E]/5'
                    : 'border-[#EFE4D6] hover:bg-[#FAF4EC]'
                }`}
              >
                <img
                  src={tp.photoUrl}
                  alt={tp.checkpointStage}
                  referrerPolicy="no-referrer"
                  className="w-16 h-10 rounded-lg object-cover bg-[#CFE5FB] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#1F1614] truncate tabular-nums">
                    {tp.trackingCode} · {tp.checkpointStage}
                  </p>
                  <p className="text-[11px] text-[#76615A] truncate">
                    {formatSavedTime(tp.capturedAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface TrackOrderViewProps {
  order: Order;
  onBack: () => void;
  onAdvanceOrder: (orderId: string) => Promise<void>;
}

export function TrackOrderView({ order, onBack, onAdvanceOrder }: TrackOrderViewProps) {
  const { lang, t, orderStatusLabel } = useLanguage();
  const [advancing, setAdvancing] = useState(false);
  const [showCourierLog, setShowCourierLog] = useState(false);
  const [loadingTrace, setLoadingTrace] = useState(false);
  const [tracePhotos, setTracePhotos] = useState<TrackingPointPhoto[]>([]);
  const [activeTraceIndex, setActiveTraceIndex] = useState(0);

  async function fetchOrderTrace(openPanel: boolean) {
    setLoadingTrace(true);
    try {
      const res = await api.lookupDeliveryTracking(order.trackingCode || order.id);
      setTracePhotos(res.photos ?? (res.photo ? [res.photo] : []));
      setActiveTraceIndex(0);
    } catch {
      try {
        const myRes = await api.getMyDeliveryTracking();
        setTracePhotos(myRes.photos ?? (myRes.photo ? [myRes.photo] : []));
        setActiveTraceIndex(0);
      } catch {
        // Keep existing state if tracking photo is not yet created
      }
    } finally {
      setLoadingTrace(false);
      if (openPanel) {
        setShowCourierLog(true);
      }
    }
  }

  useEffect(() => {
    void fetchOrderTrace(false);
  }, [order.id, order.trackingCode]);

  const activeTracePhoto = tracePhotos[activeTraceIndex] ?? tracePhotos[0] ?? null;

  const currentStageIndex = Math.max(
    0,
    TRACK_STAGES.indexOf(order.status as (typeof TRACK_STAGES)[number])
  );

  const headlineMap: Record<string, string> =
    lang === 'hi'
      ? {
          'Order Placed': 'आपका ऑर्डर कन्फर्म हो गया है!',
          Packed: 'कारीगरों द्वारा सावधानीपूर्वक पैक किया गया!',
          Shipped: 'आपका ऑर्डर रास्ते में है!',
          Delivered: 'आपके दरवाज़े पर डिलीवर हो गया!',
        }
      : {
          'Order Placed': 'Your order is confirmed!',
          Packed: 'Carefully packed by artisans!',
          Shipped: 'Your order is on the way!',
          Delivered: 'Delivered to your doorstep!',
        };

  async function handleRefreshStatus() {
    setAdvancing(true);
    try {
      await onAdvanceOrder(order.id);
    } finally {
      setAdvancing(false);
    }
  }

  return (
    <div className="space-y-6 pb-8 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2 bg-[#6B1A1E] text-white rounded-2xl px-3 sm:px-4 py-3.5 shadow-xs">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.goBack}
          className="min-h-[44px] px-3 rounded-xl hover:bg-white/10 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.backBtn}</span>
        </button>
        <h1 className="text-lg font-semibold truncate">{t.trackOrderTitle}</h1>
        <button
          type="button"
          onClick={handleRefreshStatus}
          disabled={advancing || order.status === 'Delivered'}
          title={t.simulateNextMilestone}
          aria-label={t.simulateNextMilestone}
          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 disabled:opacity-40 flex items-center justify-center transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${advancing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="bg-white rounded-3xl border border-[#E7DACB] p-4 sm:p-8 space-y-6 sm:space-y-8">
        {/* 4-Step Progress Bar */}
        <div className="relative">
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2 relative z-10">
            {TRACK_STAGES.map((stage, idx) => {
              const completed = idx <= currentStageIndex;
              return (
                <div key={stage} className="flex flex-col items-center text-center">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors ${
                      completed
                        ? 'bg-[#2C1B19] border-[#2C1B19] text-white'
                        : 'bg-white border-[#D6C7B8] text-transparent'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                  </div>
                  <span
                    className={`mt-2 text-[10px] sm:text-xs font-medium leading-tight ${
                      completed ? 'text-[#1F1614] font-semibold' : 'text-[#8C746C]'
                    }`}
                  >
                    {orderStatusLabel(stage)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="hidden sm:block absolute top-4 left-[12.5%] right-[12.5%] h-0.5 bg-[#E7DACB] -z-0" />
        </div>

        {/* Illustration & Status Copy */}
        <div className="text-center space-y-2 py-2">
          <DeliveryTruckIllustration />
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1614] pt-2">
            {headlineMap[order.status] ?? orderStatusLabel(order.status)}
          </h2>
          <p className="text-sm text-[#5A423B]">
            {t.expectedDelivery}{' '}
            <span className="font-semibold text-[#1F1614]">{order.expectedDelivery}</span>
          </p>
          <p className="text-xs text-[#76615A] tabular-nums">
            {t.orderWord} {order.id} · {order.courierName} · {t.trackingWord} {order.trackingCode}
          </p>
          {activeTracePhoto && (
            <div className="pt-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF4EC] border border-[#DFD0C0] text-xs font-bold text-[#6B1A1E]">
                <Truck className="w-3.5 h-3.5" />
                <span>{activeTracePhoto.checkpointStage}</span>
              </span>
            </div>
          )}
        </div>

        {/* Trace My Delivery & Next Milestone Actions */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            disabled={loadingTrace}
            onClick={() => {
              if (!showCourierLog) {
                void fetchOrderTrace(true);
              } else {
                setShowCourierLog(false);
              }
            }}
            className="flex-1 min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-70 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Truck className="w-4 h-4" />
            <span>
              {loadingTrace
                ? t.loadingTrackingMsg
                : showCourierLog
                  ? t.hideCourierDetails
                  : t.trackWithCourier}
            </span>
          </button>
          {order.status !== 'Delivered' && (
            <button
              type="button"
              disabled={advancing}
              onClick={handleRefreshStatus}
              className="min-h-[48px] px-5 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-sm font-semibold text-[#5A423B] transition-colors"
            >
              {advancing ? t.updating : t.simulateNextMilestone}
            </button>
          )}
        </div>

        {showCourierLog && (
          <div className="space-y-4">
            {activeTracePhoto ? (
              <DeliveryTrackingMapCard
                activePhoto={activeTracePhoto}
                photos={tracePhotos}
                activePhotoIndex={activeTraceIndex}
                onSelectPhotoIndex={setActiveTraceIndex}
              />
            ) : (
              <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] px-4 py-3 text-xs text-[#5A423B]">
                {t.deliveryPhotoPendingMsg}
              </div>
            )}

            <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-4 space-y-2.5 text-sm">
              <p className="font-bold text-[#1F1614]">{t.shipmentSummary}</p>
              <p className="text-xs text-[#5A423B]">
                {t.deliveringTo} {order.shippingName} — {order.shippingAddress}
              </p>
              <p className="text-xs text-[#5A423B] tabular-nums">
                {t.paymentLabel} {order.paymentMethod} · {t.totalPaid} ₹{order.total.toLocaleString('en-IN')}
              </p>
              <div className="pt-2 border-t border-[#E7DACB] space-y-2">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-white border border-[#E7DACB]">
                        <ProductMedia
                          image={item.image}
                          svgKey={item.svgKey}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="font-medium text-[#1F1614]">
                        {item.title} × {item.quantity}
                      </span>
                    </div>
                    <span className="font-semibold text-[#1F1614] tabular-nums">
                      ₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface ProfileViewProps {
  user: User | null;
  subView: ProfileSubView;
  onChangeSubView: (view: ProfileSubView) => void;
  orders: Order[];
  confirmedHistory: ConfirmedOrderRecord[];
  products: Product[];
  addresses: Address[];
  wishlistCount: number;
  onAuthSuccess: (user: User, token: string) => Promise<void>;
  onLogout: () => void;
  onUpdateProfile: (payload: {
    name?: string;
    phone?: string;
    defaultPaymentMethod?: string;
  }) => Promise<void>;
  onAddAddress: (payload: Omit<Address, 'id'>) => Promise<Address>;
  onSetDefaultAddress: (id: string) => Promise<void>;
  onDeleteAddress: (id: string) => Promise<void>;
  onOpenOrderTrack: (order: Order) => void;
  onOpenProduct: (product: Product) => void;
  onOpenWishlist: () => void;
}

export function ProfileView({
  user,
  subView,
  onChangeSubView,
  orders,
  confirmedHistory,
  products,
  addresses,
  wishlistCount,
  onAuthSuccess,
  onLogout,
  onUpdateProfile,
  onAddAddress,
  onSetDefaultAddress,
  onDeleteAddress,
  onOpenOrderTrack,
  onOpenProduct,
  onOpenWishlist,
}: ProfileViewProps) {
  const { lang, t, orderStatusLabel, formatSavedTime } = useLanguage();
  const { branding } = useBranding();
  const { isDark } = useTheme();
  const [editName, setEditName] = useState(user?.name ?? '');
  const [editPhoneDigits, setEditPhoneDigits] = useState(
    extractIndianMobileDigits(user?.phone ?? '')
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState('Home');
  const [newRecipient, setNewRecipient] = useState(user?.name ?? '');
  const [newStreet, setNewStreet] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newPostal, setNewPostal] = useState('');
  const [newPhone, setNewPhone] = useState(user?.phone ?? '');
  const [savingAddress, setSavingAddress] = useState(false);

  const [deliveryIdInput, setDeliveryIdInput] = useState('');
  const [searchingDelivery, setSearchingDelivery] = useState(false);
  const [deliverySearchError, setDeliverySearchError] = useState<string | null>(null);
  const [deliveryResult, setDeliveryResult] = useState<{
    deliveryId: string;
    photo: TrackingPointPhoto | null;
    photos: TrackingPointPhoto[];
    order: Order | null;
    address?: Address | null;
  } | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [skipAutoLoadDelivery, setSkipAutoLoadDelivery] = useState(false);

  // Withdrawal form & history state
  const [withdrawBankName, setWithdrawBankName] = useState('');
  const [withdrawHolderName, setWithdrawHolderName] = useState(user?.name ?? '');
  const [withdrawAccountNumber, setWithdrawAccountNumber] = useState('');
  const [withdrawIfsc, setWithdrawIfsc] = useState('');
  const [withdrawCode, setWithdrawCode] = useState('');
  const [showWithdrawCode, setShowWithdrawCode] = useState(false);
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const [withdrawalError, setWithdrawalError] = useState<string | null>(null);
  const [withdrawalSuccess, setWithdrawalSuccess] = useState<string | null>(null);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequestRecord[]>([]);
  const [loadingWithdrawals, setLoadingWithdrawals] = useState(false);

  async function loadMyWithdrawals() {
    if (!user) return;
    setLoadingWithdrawals(true);
    try {
      const res = await api.getMyWithdrawals();
      setWithdrawalRequests(res.requests ?? []);
    } catch {
      // Keep UI ready for new request
    } finally {
      setLoadingWithdrawals(false);
    }
  }

  async function loadMyLatestDelivery() {
    if (!user) return;
    setDeliverySearchError(null);
    setSearchingDelivery(true);
    try {
      const res = await api.getMyDeliveryTracking();
      setDeliveryResult(res);
      setActivePhotoIndex(0);
      if (res.deliveryId) {
        setDeliveryIdInput((prev) => prev || res.deliveryId);
      }
    } catch {
      // Keep UI ready for manual Delivery ID lookup
    } finally {
      setSearchingDelivery(false);
    }
  }

  useEffect(() => {
    if (!user || subView !== 'tracking-delivery') {
      setSkipAutoLoadDelivery(false);
      return;
    }
    if (skipAutoLoadDelivery) return;
    void loadMyLatestDelivery();
  }, [user?.id, subView]);

  useEffect(() => {
    if (!user || subView !== 'withdrawal') return;
    setWithdrawHolderName((prev) => prev || user.name);
    void loadMyWithdrawals();
  }, [user?.id, subView]);

  if (!user) {
    return (
      <div className="py-4 pb-10">
        <AuthPanel onSuccess={onAuthSuccess} />
      </div>
    );
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMessage(null);
    setProfileError(null);

    const trimmedDigits = editPhoneDigits.trim();
    let normalizedPhone: string | undefined;
    if (trimmedDigits || user?.phone) {
      const parsed = normalizeIndianPhone(trimmedDigits);
      if (!parsed) {
        setProfileError(t.invalidPhoneMsg);
        return;
      }
      normalizedPhone = parsed;
    }

    setSavingProfile(true);
    try {
      await onUpdateProfile({
        name: editName,
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
      });
      setProfileMessage(t.profileUpdatedMsg);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleCreateAddress(e: React.FormEvent) {
    e.preventDefault();
    setSavingAddress(true);
    try {
      await onAddAddress({
        label: newLabel || 'Home',
        recipientName: newRecipient || user!.name,
        street: newStreet,
        city: newCity,
        postalCode: newPostal,
        phone: newPhone,
        isDefault: addresses.length === 0,
      });
      setNewStreet('');
      setNewCity('');
      setNewPostal('');
    } finally {
      setSavingAddress(false);
    }
  }

  async function runDeliveryLookup(rawCode: string) {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      await loadMyLatestDelivery();
      return;
    }
    setDeliverySearchError(null);
    setSearchingDelivery(true);
    try {
      const res = await api.lookupDeliveryTracking(trimmed);
      setDeliveryResult(res);
      setActivePhotoIndex(0);
    } catch (err) {
      setDeliveryResult(null);
      setDeliverySearchError(
        err instanceof Error ? err.message : t.deliveryNotFoundMsg
      );
    } finally {
      setSearchingDelivery(false);
    }
  }

  async function handleSearchDelivery(e: React.FormEvent) {
    e.preventDefault();
    await runDeliveryLookup(deliveryIdInput);
  }

  async function handleSubmitWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    setWithdrawalError(null);
    setWithdrawalSuccess(null);

    const bankName = withdrawBankName.trim();
    const accountHolderName = withdrawHolderName.trim();
    const accountNumber = withdrawAccountNumber.replace(/[\s-]/g, '');
    const ifscCode = withdrawIfsc.trim().toUpperCase();
    const withdrawalCode = withdrawCode.trim();

    if (bankName.length < 2) {
      setWithdrawalError('Please enter a valid bank name.');
      return;
    }
    if (accountHolderName.length < 2) {
      setWithdrawalError('Please enter the account holder name.');
      return;
    }
    if (!/^\d{6,24}$/.test(accountNumber)) {
      setWithdrawalError('Please enter a valid account number (6 to 24 digits).');
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) {
      setWithdrawalError('Please enter a valid 11-character IFSC code (e.g., SBIN0001234).');
      return;
    }
    if (!withdrawalCode) {
      setWithdrawalError(t.withdrawalCodeRequiredHint);
      return;
    }

    setSubmittingWithdrawal(true);
    try {
      const res = await api.submitWithdrawal({
        bankName,
        accountHolderName,
        accountNumber,
        ifscCode,
        withdrawalCode,
      });
      setWithdrawalSuccess(res.message || t.withdrawalSuccessMessage);
      setWithdrawalRequests((prev) => [res.request, ...prev]);
      setWithdrawBankName('');
      setWithdrawAccountNumber('');
      setWithdrawIfsc('');
      setWithdrawCode('');
    } catch (err) {
      setWithdrawalError(
        err instanceof Error ? err.message : 'Unable to submit withdrawal request.'
      );
    } finally {
      setSubmittingWithdrawal(false);
    }
  }

  const headerTitleMap: Record<ProfileSubView, string> = {
    menu: t.myProfile,
    'edit-profile': t.editProfile,
    orders: t.myOrders,
    addresses: t.myAddresses,
    withdrawal: t.withdrawalTitle,
    'tracking-delivery': t.trackingDelivery,
    about: t.aboutKalakart,
  };

  function formatBalance(amount: number): string {
    return amount.toLocaleString('en-IN', {
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  }

  return (
    <div className="space-y-6 pb-8 max-w-3xl mx-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 bg-[#6B1A1E] text-white rounded-2xl px-3 sm:px-4 py-3.5 shadow-xs">
        {subView !== 'menu' ? (
          <button
            type="button"
            onClick={() => onChangeSubView('menu')}
            aria-label={t.goBack}
            className="min-h-[44px] px-3 rounded-xl hover:bg-white/10 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.backBtn}</span>
          </button>
        ) : (
          <div className="w-[68px] shrink-0" />
        )}
        <h1 className="text-lg font-semibold truncate">{headerTitleMap[subView]}</h1>
        <div className="w-[68px] shrink-0" />
      </div>

      {subView === 'menu' && (
        <div className="space-y-5">
          {/* Single Unified Profile Summary Box */}
          <section className="rounded-3xl bg-gradient-to-br from-[#6B1A1E] via-[#561317] to-[#3B0B0E] text-white p-5 sm:p-7 shadow-sm border border-[#8A262C]/40">
            {/* Username & Phone Number */}
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              <div
                role="img"
                aria-label={user.name}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-[#FAF4EC] to-[#F3E2C7] border-2 border-[#E6A82E] flex items-end justify-center shrink-0 shadow-xs overflow-hidden"
              >
                <svg
                  viewBox="0 0 64 64"
                  fill="none"
                  aria-hidden="true"
                  className="w-full h-full"
                >
                  <circle cx="32" cy="24" r="11.5" fill="#6B1A1E" />
                  <path
                    d="M11 60c0-11.6 9.4-21 21-21s21 9.4 21 21v4H11v-4z"
                    fill="#6B1A1E"
                  />
                  <circle
                    cx="32"
                    cy="24"
                    r="11.5"
                    fill="none"
                    stroke="#E6A82E"
                    strokeOpacity="0.45"
                    strokeWidth="1.5"
                  />
                </svg>
              </div>
              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white truncate leading-tight">
                  {user.name}
                </h2>
                {user.email && (
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm text-[#F7E8D8]">
                    <Mail className="w-3.5 h-3.5 shrink-0 text-[#E6A82E]" />
                    <span className="truncate">{user.email}</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-xs sm:text-sm text-[#F3D8A4]">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums truncate">
                    {user.phone ? formatIndianPhoneDisplay(user.phone) : t.noPhoneAdded}
                  </span>
                </div>
              </div>
            </div>

            {/* VIP, Credit Score, Balance inside the same summary box */}
            <div className="mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-white/15 grid grid-cols-3 gap-2 sm:gap-6">
              <div className="min-w-0">
                <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[#F7E8D8]/80">
                  <Crown className="w-3.5 h-3.5 text-[#E6A82E] shrink-0" />
                  <span className="truncate">{t.vipLabel}</span>
                </div>
                <p className="text-sm sm:text-xl font-bold text-white mt-1 tabular-nums truncate">
                  {user.vipLevel}
                </p>
              </div>

              <div className="min-w-0 border-l border-white/15 pl-2.5 sm:pl-5">
                <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[#F7E8D8]/80">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#86EFAC] shrink-0" />
                  <span className="truncate">{t.creditScoreLabel}</span>
                </div>
                <div className="flex items-baseline gap-1 mt-1 tabular-nums">
                  <span className="text-sm sm:text-xl font-bold text-white">
                    {user.creditScore}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-[#F7E8D8]/70">/ 100</span>
                </div>
              </div>

              <div className="min-w-0 border-l border-white/15 pl-2.5 sm:pl-5">
                <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[#F7E8D8]/80">
                  <Wallet className="w-3.5 h-3.5 text-[#F3D8A4] shrink-0" />
                  <span className="truncate">{t.balanceLabel}</span>
                </div>
                <p
                  className={`text-sm sm:text-xl font-bold mt-1 tabular-nums truncate ${
                    user.balance < 0 ? 'text-[#FCA5A5]' : 'text-[#F3D8A4]'
                  }`}
                >
                  {user.balance < 0
                    ? `-₹${formatBalance(Math.abs(user.balance))}`
                    : `₹${formatBalance(user.balance)}`}
                </p>
              </div>
            </div>
          </section>

          {/* Clean Navigation Menu */}
          <section className="bg-white rounded-3xl border border-[#E7DACB] overflow-hidden divide-y divide-[#F2E7DA]">
            <button
              type="button"
              onClick={() => {
                setEditName(user.name);
                setEditPhoneDigits(extractIndianMobileDigits(user.phone));
                setProfileMessage(null);
                setProfileError(null);
                onChangeSubView('edit-profile');
              }}
              className="w-full min-h-[64px] px-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Edit3 className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.editProfile}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#76615A]" />
            </button>

            <button
              type="button"
              onClick={() => onChangeSubView('orders')}
              className="w-full min-h-[64px] px-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.myOrders}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#76615A] tabular-nums">
                <span>{confirmedHistory.length + orders.length}</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenWishlist}
              className="w-full min-h-[64px] px-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Heart className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.myWishlist}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#76615A] tabular-nums">
                <span>{wishlistCount}</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewRecipient(user.name);
                setNewPhone(user.phone);
                onChangeSubView('addresses');
              }}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <MapPin className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.myAddresses}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#76615A] tabular-nums">
                <span>{addresses.length}</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setWithdrawalError(null);
                setWithdrawalSuccess(null);
                onChangeSubView('withdrawal');
              }}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Landmark className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.withdrawalMenuTitle}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#76615A]" />
            </button>

            <button
              type="button"
              onClick={() => {
                setDeliverySearchError(null);
                onChangeSubView('tracking-delivery');
              }}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Truck className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.trackingDelivery}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#76615A]" />
            </button>

            <button
              type="button"
              onClick={() => onChangeSubView('about')}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Info className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {t.aboutKalakart}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#76615A]" />
            </button>

            <div className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  {isDark ? (
                    <Sun className="w-4 h-4 text-[#E6A82E]" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#6B1A1E]" />
                  )}
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  {lang === 'hi' ? 'थीम (डार्क / लाइट)' : 'Appearance'}
                </span>
              </div>
              <ThemeToggle variant="surface" />
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FDF2F2] transition-colors text-left text-[#8A1C1C]"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#FDF2F2] flex items-center justify-center">
                  <LogOut className="w-4 h-4 text-[#8A1C1C]" />
                </div>
                <span className="text-sm sm:text-base font-semibold">{t.signOut}</span>
              </div>
            </button>
          </section>
        </div>
      )}

      {subView === 'edit-profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-4"
        >
          {profileMessage && (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-2.5 text-sm text-[#065F46]">
              {profileMessage}
            </div>
          )}
          {profileError && (
            <div
              role="alert"
              className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-2.5 text-sm text-[#8A1C1C]"
            >
              {profileError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
              {t.displayName}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
            />
          </div>
          {user.email && (
            <div>
              <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
                {t.emailGoogleAccount}
              </label>
              <div className="flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-[#EAE0D5] bg-[#F8F1E8] text-sm text-[#5A423B]">
                <Mail className="w-4 h-4 text-[#6B1A1E] shrink-0" />
                <span className="truncate">{user.email}</span>
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
              {t.phoneNumber}{!user.phone ? t.optionalTag : ''}
            </label>
            <div className="flex items-stretch rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] focus-within:ring-2 focus-within:ring-[#6B1A1E]/25 focus-within:border-[#6B1A1E] overflow-hidden">
              <div className="flex items-center gap-1.5 px-3 bg-[#F3E9DC] border-r border-[#DFD0C0] text-xs sm:text-sm font-semibold text-[#5A423B] shrink-0 tabular-nums select-none">
                <Phone className="w-3.5 h-3.5 text-[#6B1A1E]" />
                <span>+91</span>
              </div>
              <input
                type="tel"
                inputMode="numeric"
                required={Boolean(user.phone || editPhoneDigits.trim())}
                maxLength={20}
                value={editPhoneDigits}
                onChange={(e) => setEditPhoneDigits(extractIndianMobileDigits(e.target.value))}
                placeholder="9876543210"
                className="w-full min-h-[44px] px-3.5 bg-transparent text-sm text-[#1F1614] tabular-nums focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
          >
            {savingProfile ? t.saving : t.saveChanges}
          </button>
        </form>
      )}

      {subView === 'orders' && (
        <div className="space-y-5">
          {confirmedHistory.length === 0 && orders.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#E7DACB] p-10 text-center">
              <Package className="w-8 h-8 text-[#6B1A1E] mx-auto mb-3" />
              <p className="font-display text-2xl font-semibold text-[#1F1614]">
                {t.noOrdersYetTitle}
              </p>
              <p className="text-sm text-[#76615A] mt-1">
                {t.noOrdersYetDesc}
              </p>
            </div>
          ) : (
            <>
              {/* Confirmed Order History (same as Cart Confirmed Order History) */}
              {confirmedHistory.length > 0 && (
                <section aria-label={t.confirmedOrderHistory} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm sm:text-base font-bold text-[#1F1614]">
                      {t.confirmedOrderHistory}
                    </h2>
                    <span className="text-xs text-[#76615A] tabular-nums">
                      {confirmedHistory.length}{' '}
                      {confirmedHistory.length === 1 ? t.orderSingular : t.orderPlural}
                    </span>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E7DACB] divide-y divide-[#EFE4D6] overflow-hidden">
                    {confirmedHistory.map((entry) => {
                      const leadItem = entry.items[0];
                      const linkedProduct = leadItem
                        ? products.find((p) => p.id === leadItem.productId)
                        : undefined;
                      const itemsLine = entry.items
                        .map((item) => `${item.title} × ${item.quantity}`)
                        .join(', ');
                      const codesLine = entry.items.map((item) => item.code).join(', ');

                      return (
                        <article
                          key={entry.id}
                          className="p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 hover:bg-[#FCF9F5] transition-colors"
                        >
                          {linkedProduct ? (
                            <button
                              type="button"
                              onClick={() => onOpenProduct(linkedProduct)}
                              aria-label={leadItem.title}
                              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#F5ECE2] overflow-hidden shrink-0 block border border-[#EFE4D6]"
                            >
                              <ProductMedia
                                image={leadItem.image ?? linkedProduct.image}
                                svgKey={leadItem.svgKey ?? linkedProduct.svgKey}
                                alt={leadItem.title}
                                className="w-full h-full object-cover hover:scale-[1.04] transition-transform duration-300"
                              />
                            </button>
                          ) : (
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#F5ECE2] overflow-hidden shrink-0 border border-[#EFE4D6] flex items-center justify-center">
                              {leadItem ? (
                                <ProductMedia
                                  image={leadItem.image}
                                  svgKey={leadItem.svgKey}
                                  alt={leadItem.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ShoppingBag className="w-6 h-6 text-[#6B1A1E]" />
                              )}
                            </div>
                          )}

                          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4">
                            <div className="min-w-0">
                              <p className="text-[11px] sm:text-xs text-[#6B1A1E] font-semibold truncate tabular-nums">
                                {entry.id} · {entry.packageTitle} · {entry.commissionPercent}%
                              </p>
                              {linkedProduct ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenProduct(linkedProduct)}
                                  className="text-sm sm:text-base font-bold text-[#1F1614] hover:text-[#6B1A1E] text-left block truncate max-w-full"
                                >
                                  {itemsLine || entry.packageTitle}
                                </button>
                              ) : (
                                <p className="text-sm sm:text-base font-bold text-[#1F1614] truncate">
                                  {itemsLine || entry.packageTitle}
                                </p>
                              )}
                              <p className="text-xs text-[#6B544D] truncate mt-0.5 tabular-nums">
                                {codesLine ? `${t.codeLabel}: ${codesLine} · ` : ''}
                                {t.orderPriceLabel}: ₹{formatBalance(entry.subtotal)}
                              </p>
                              {linkedProduct && (
                                <button
                                  type="button"
                                  onClick={() => onOpenProduct(linkedProduct)}
                                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#6B1A1E] hover:underline"
                                >
                                  <span>{t.viewProductBtn}</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1.5 shrink-0 tabular-nums">
                              <span className="text-sm sm:text-base font-bold text-[#065F46]">
                                +₹{formatBalance(entry.commissionEarned)}
                              </span>
                              <span className="text-[11px] text-[#76615A] whitespace-nowrap">
                                {t.confirmedWord} {formatSavedTime(entry.createdAt)}
                              </span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Regular Tracked Checkout Orders */}
              {orders.length > 0 && (
                <section className="space-y-3">
                  {confirmedHistory.length > 0 && (
                    <h2 className="text-sm sm:text-base font-bold text-[#1F1614]">
                      {t.trackOrderTitle}
                    </h2>
                  )}
                  <div className="space-y-3">
                    {orders.map((order) => (
                      <div
                        key={order.id}
                        className="bg-white rounded-2xl border border-[#E7DACB] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#1F1614] tabular-nums">
                            <span>{t.orderWord} {order.id}</span>
                            <span className="text-[#8C746C]">·</span>
                            <span className="text-[#6B1A1E]">{orderStatusLabel(order.status)}</span>
                          </div>
                          <p className="text-xs text-[#76615A]">
                            {order.items.map((i) => `${i.title} × ${i.quantity}`).join(', ')}
                          </p>
                          <p className="text-xs text-[#5A423B] tabular-nums">
                            {t.total}: ₹{order.total.toLocaleString('en-IN')} · {t.expectedLabel} {order.expectedDelivery}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenOrderTrack(order)}
                          className="min-h-[46px] px-5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
                        >
                          {t.trackOrderTitle}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {subView === 'addresses' && (
        <div className="space-y-5">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className="bg-white rounded-2xl border border-[#E7DACB] p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1F1614]">
                  {addr.recipientName} · {addr.label}{' '}
                  {addr.isDefault && (
                    <span className="text-xs font-semibold text-[#6B1A1E]">{t.defaultBadge}</span>
                  )}
                </p>
                <p className="text-xs text-[#5A423B] mt-1">
                  {addr.street}, {addr.city} - {addr.postalCode}
                </p>
                {addr.phone && (
                  <p className="text-xs text-[#76615A] mt-0.5 tabular-nums">
                    {formatIndianPhoneDisplay(addr.phone)}
                  </p>
                )}
                {addr.deliveryId && (
                  <p className="text-xs font-bold text-[#6B1A1E] mt-1 tabular-nums">
                    {t.deliveryIdLabel}: {addr.deliveryId}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {addr.deliveryId && (
                  <button
                    type="button"
                    onClick={() => {
                      const code = addr.deliveryId!;
                      setSkipAutoLoadDelivery(true);
                      setDeliveryIdInput(code);
                      onChangeSubView('tracking-delivery');
                      void runDeliveryLookup(code);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>{t.traceMyDelivery}</span>
                  </button>
                )}
                {!addr.isDefault && (
                  <button
                    type="button"
                    onClick={() => onSetDefaultAddress(addr.id)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[#CBB6A0] bg-[#FAF4EC]/60 hover:bg-[#FAF4EC] text-xs font-semibold text-[#5A423B] transition-colors"
                  >
                    {t.setDefault}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDeleteAddress(addr.id)}
                  aria-label={t.deleteBtn}
                  className="min-h-[44px] px-3 rounded-xl border border-[#F2C6C6] bg-[#FDF2F2]/70 hover:bg-[#FDF2F2] text-[#8A1C1C] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.deleteBtn}</span>
                </button>
              </div>
            </div>
          ))}

          <form
            onSubmit={handleCreateAddress}
            className="bg-white rounded-2xl border border-[#E7DACB] p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#1F1614]">{t.addDeliveryAddress}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder={t.recipientNamePlaceholder}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder={t.labelHomeOfficePlaceholder}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
            </div>
            <input
              type="text"
              required
              value={newStreet}
              onChange={(e) => setNewStreet(e.target.value)}
              placeholder={t.streetPlaceholder}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
            />
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder={t.cityShortPlaceholder}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
              <input
                type="text"
                required
                value={newPostal}
                onChange={(e) => setNewPostal(e.target.value)}
                placeholder={t.postalShortPlaceholder}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder={t.phoneShortPlaceholder}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingAddress}
              className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-[#6B1A1E] text-white text-sm font-semibold hover:bg-[#541216] transition-colors"
            >
              {savingAddress ? t.adding : t.addAddressBtn}
            </button>
          </form>
        </div>
      )}

      {subView === 'withdrawal' && (
        <div className="space-y-5">
          {/* Available Balance Summary */}
          <div className="rounded-3xl bg-gradient-to-br from-[#6B1A1E] via-[#561317] to-[#3B0B0E] text-white p-5 sm:p-6 flex items-center justify-between gap-4 border border-[#8A262C]/40 shadow-xs">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#F7E8D8]/85">
                <Wallet className="w-3.5 h-3.5 text-[#F3D8A4]" />
                <span>{t.availableBalanceLabel}</span>
              </div>
              <p
                className={`text-2xl sm:text-3xl font-bold tabular-nums ${
                  user.balance < 0 ? 'text-[#FCA5A5]' : 'text-[#F3D8A4]'
                }`}
              >
                {user.balance < 0
                  ? `-₹${formatBalance(Math.abs(user.balance))}`
                  : `₹${formatBalance(user.balance)}`}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Landmark className="w-6 h-6 text-[#F3D8A4]" />
            </div>
          </div>

          {/* Bank Account Details & Withdrawal Code Form */}
          <form
            onSubmit={handleSubmitWithdrawal}
            className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#1F1614]">
                {t.withdrawalTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#76615A] mt-0.5">
                {t.withdrawalSubtitle}
              </p>
            </div>

            {withdrawalSuccess && (
              <div
                role="status"
                className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3.5 text-sm text-[#065F46] flex items-start gap-2.5"
              >
                <Check className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">{withdrawalSuccess}</p>
              </div>
            )}

            {withdrawalError && (
              <div
                role="alert"
                className="rounded-2xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-sm text-[#8A1C1C]"
              >
                {withdrawalError}
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="withdraw-bank-name"
                  className="block text-xs font-semibold text-[#5A423B] mb-1.5"
                >
                  1. {t.bankNameLabel}
                </label>
                <input
                  id="withdraw-bank-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={withdrawBankName}
                  onChange={(e) => {
                    setWithdrawBankName(e.target.value);
                    if (withdrawalError) setWithdrawalError(null);
                  }}
                  placeholder={t.bankNamePlaceholder}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
                />
              </div>

              <div>
                <label
                  htmlFor="withdraw-holder-name"
                  className="block text-xs font-semibold text-[#5A423B] mb-1.5"
                >
                  2. {t.accountHolderNameLabel}
                </label>
                <input
                  id="withdraw-holder-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={withdrawHolderName}
                  onChange={(e) => {
                    setWithdrawHolderName(e.target.value);
                    if (withdrawalError) setWithdrawalError(null);
                  }}
                  placeholder={t.accountHolderNamePlaceholder}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
                />
              </div>

              <div>
                <label
                  htmlFor="withdraw-account-number"
                  className="block text-xs font-semibold text-[#5A423B] mb-1.5"
                >
                  3. {t.accountNumberLabel}
                </label>
                <input
                  id="withdraw-account-number"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={24}
                  value={withdrawAccountNumber}
                  onChange={(e) => {
                    setWithdrawAccountNumber(e.target.value.replace(/[^\d]/g, '').slice(0, 24));
                    if (withdrawalError) setWithdrawalError(null);
                  }}
                  placeholder={t.accountNumberPlaceholder}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
                />
              </div>

              <div>
                <label
                  htmlFor="withdraw-ifsc"
                  className="block text-xs font-semibold text-[#5A423B] mb-1.5"
                >
                  4. {t.ifscLabel}
                </label>
                <input
                  id="withdraw-ifsc"
                  type="text"
                  required
                  maxLength={11}
                  value={withdrawIfsc}
                  onChange={(e) => {
                    setWithdrawIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11));
                    if (withdrawalError) setWithdrawalError(null);
                  }}
                  placeholder={t.ifscPlaceholder}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614] uppercase tracking-wider tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
                />
              </div>
            </div>

            {/* Withdrawal Code & Submit Button */}
            <div className="pt-4 border-t border-[#EFE4D6] space-y-3.5">
              <div>
                <label
                  htmlFor="withdraw-code"
                  className="block text-xs font-semibold text-[#5A423B] mb-1.5"
                >
                  {t.withdrawalCodeLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B1A1E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="withdraw-code"
                    type={showWithdrawCode ? 'text' : 'password'}
                    autoComplete="off"
                    maxLength={64}
                    value={withdrawCode}
                    onChange={(e) => {
                      setWithdrawCode(e.target.value);
                      if (withdrawalError) setWithdrawalError(null);
                    }}
                    placeholder={t.withdrawalCodePlaceholder}
                    className="w-full min-h-[46px] pl-10 pr-11 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowWithdrawCode((prev) => !prev)}
                    aria-label={showWithdrawCode ? 'Hide withdrawal code' : 'Show withdrawal code'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-lg hover:bg-[#EFE4D6] flex items-center justify-center text-[#76615A]"
                  >
                    {showWithdrawCode ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#76615A] mt-1.5">
                  {t.withdrawalCodeRequiredHint}
                </p>
              </div>

              <button
                type="submit"
                disabled={submittingWithdrawal || !withdrawCode.trim()}
                className="w-full min-h-[52px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-50 disabled:cursor-not-allowed text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Landmark className="w-5 h-5" />
                <span>{submittingWithdrawal ? t.submittingWithdrawal : t.withdrawalBtn}</span>
              </button>
            </div>
          </form>

          {/* Recent Withdrawal Requests */}
          <div className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#1F1614]">
                {t.withdrawalHistoryTitle}
              </h3>
              <button
                type="button"
                disabled={loadingWithdrawals}
                onClick={() => void loadMyWithdrawals()}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingWithdrawals ? 'animate-spin' : ''}`} />
                <span>{t.refreshDeliveryStatus}</span>
              </button>
            </div>

            {loadingWithdrawals && withdrawalRequests.length === 0 ? (
              <p className="text-xs text-[#76615A] py-2">Loading...</p>
            ) : withdrawalRequests.length === 0 ? (
              <p className="text-xs text-[#76615A] py-2">{t.noWithdrawalsYet}</p>
            ) : (
              <div className="divide-y divide-[#F2E7DA]">
                {withdrawalRequests.map((reqItem) => {
                  const statusLabel =
                    reqItem.status === 'approved'
                      ? t.withdrawalStatusApproved
                      : reqItem.status === 'rejected'
                        ? t.withdrawalStatusRejected
                        : t.withdrawalStatusPending;
                  const statusClass =
                    reqItem.status === 'approved'
                      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                      : reqItem.status === 'rejected'
                        ? 'bg-[#FDF2F2] text-[#8A1C1C] border-[#F2C6C6]'
                        : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';
                  return (
                    <div key={reqItem.id} className="py-3 first:pt-1 last:pb-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#1F1614] truncate">
                            {reqItem.bankName} · {reqItem.accountHolderName}
                          </p>
                          <p className="text-xs text-[#5A423B] tabular-nums">
                            {reqItem.id} · {reqItem.accountNumberMasked} · {reqItem.ifscCode}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 ${statusClass}`}
                        >
                          {reqItem.status === 'pending' && <Clock className="w-3 h-3" />}
                          {reqItem.status === 'approved' && <Check className="w-3 h-3" />}
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#76615A]">
                        {formatSavedTime(reqItem.createdAt)}
                        {reqItem.adminNote ? ` · ${reqItem.adminNote}` : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subView === 'tracking-delivery' && (() => {
        const photos = deliveryResult?.photos ?? [];
        const activePhoto = photos[activePhotoIndex] ?? deliveryResult?.photo ?? null;
        const matchedOrder = deliveryResult?.order ?? null;
        const matchedAddress = deliveryResult?.address ?? null;
        const quickDeliveryIds = Array.from(
          new Set([
            ...addresses.map((a) => a.deliveryId ?? ''),
            ...orders.map((o) => o.trackingCode ?? ''),
          ].filter(Boolean))
        );

        return (
          <div className="space-y-5">
            <form
              onSubmit={handleSearchDelivery}
              className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base sm:text-lg text-[#1F1614]">
                    {t.trackingDelivery}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#76615A] mt-1">
                    {t.trackingDeliverySubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={searchingDelivery}
                  onClick={() => {
                    if (deliveryIdInput.trim()) {
                      void runDeliveryLookup(deliveryIdInput);
                    } else {
                      void loadMyLatestDelivery();
                    }
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${searchingDelivery ? 'animate-spin' : ''}`} />
                  <span>{t.refreshDeliveryStatus}</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-delivery-id-input"
                  className="block text-xs font-semibold text-[#5A423B]"
                >
                  {t.deliveryIdLabel}
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#76615A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="profile-delivery-id-input"
                      type="text"
                      maxLength={64}
                      value={deliveryIdInput}
                      onChange={(e) => {
                        setDeliveryIdInput(e.target.value);
                        if (deliverySearchError) setDeliverySearchError(null);
                      }}
                      placeholder={t.deliveryIdPlaceholder}
                      className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm text-[#1F1614] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/25 focus:border-[#6B1A1E]"
                    />
                    {deliveryIdInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryIdInput('');
                          setDeliveryResult(null);
                          setDeliverySearchError(null);
                        }}
                        aria-label={t.clearSearchBtn}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-lg hover:bg-[#EFE4D6] flex items-center justify-center text-[#76615A]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={searchingDelivery}
                    className="min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Truck className="w-4 h-4" />
                    <span>{searchingDelivery ? t.searchingDelivery : t.traceMyDelivery}</span>
                  </button>
                </div>
              </div>

              {quickDeliveryIds.length > 0 && (
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-[#76615A]">
                    {t.savedDeliveryIdsLabel}:
                  </span>
                  {quickDeliveryIds.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setDeliveryIdInput(code);
                        void runDeliveryLookup(code);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF4EC] hover:bg-[#EFE4D6] border border-[#DFD0C0] text-xs font-semibold text-[#6B1A1E] tabular-nums transition-colors"
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}

              {deliverySearchError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-sm text-[#8A1C1C]"
                >
                  {deliverySearchError}
                </div>
              )}
            </form>

            {searchingDelivery && !activePhoto && (
              <div className="bg-white rounded-3xl border border-[#E7DACB] p-6 text-center text-sm text-[#76615A]">
                {t.loadingTrackingMsg}
              </div>
            )}

            {activePhoto && (
              <DeliveryTrackingMapCard
                activePhoto={activePhoto}
                photos={photos}
                activePhotoIndex={activePhotoIndex}
                onSelectPhotoIndex={setActivePhotoIndex}
              />
            )}

            {!searchingDelivery && !activePhoto && !matchedOrder && !matchedAddress && !deliverySearchError && (
              <div className="bg-white rounded-3xl border border-[#E7DACB] p-6 text-center text-sm text-[#76615A]">
                {t.noTrackingUpdatesYet}
              </div>
            )}

            {!activePhoto && matchedOrder && (
              <div className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#6B1A1E] tabular-nums">
                      {t.orderWord} {matchedOrder.id} · {matchedOrder.trackingCode}
                    </p>
                    <h3 className="text-base font-bold text-[#1F1614]">
                      {orderStatusLabel(matchedOrder.status)}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenOrderTrack(matchedOrder)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs font-semibold"
                  >
                    {t.trackOrderTitle}
                  </button>
                </div>
                <div className="text-xs sm:text-sm text-[#4B3934] space-y-1">
                  <p>
                    <span className="text-[#76615A]">{t.deliveringTo}</span>{' '}
                    <span className="font-semibold text-[#1F1614]">
                      {matchedOrder.shippingName}
                    </span>{' '}
                    — {matchedOrder.shippingAddress}
                  </p>
                  <p>
                    <span className="text-[#76615A]">{t.expectedDelivery}</span>{' '}
                    <span className="font-semibold text-[#1F1614]">
                      {matchedOrder.expectedDelivery}
                    </span>
                  </p>
                </div>
                <p className="text-xs text-[#76615A] rounded-xl bg-[#FAF4EC] border border-[#E7DACB] px-3.5 py-2.5">
                  {t.deliveryPhotoPendingMsg}
                </p>
              </div>
            )}

            {!activePhoto && !matchedOrder && matchedAddress && (
              <div className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#6B1A1E] tabular-nums">
                      {t.deliveryIdLabel}: {matchedAddress.deliveryId}
                    </p>
                    <h3 className="text-base font-bold text-[#1F1614]">
                      {matchedAddress.recipientName} · {matchedAddress.label}
                    </h3>
                  </div>
                </div>
                <div className="text-xs sm:text-sm text-[#4B3934] space-y-1">
                  <p>
                    <span className="text-[#76615A]">{t.deliveryAddressLabel}:</span>{' '}
                    <span className="font-semibold text-[#1F1614]">
                      {matchedAddress.street}, {matchedAddress.city} - {matchedAddress.postalCode}
                    </span>
                  </p>
                  {matchedAddress.phone && (
                    <p>
                      <span className="text-[#76615A]">{t.phoneLabel}:</span>{' '}
                      <span className="font-semibold text-[#1F1614] tabular-nums">
                        {formatIndianPhoneDisplay(matchedAddress.phone)}
                      </span>
                    </p>
                  )}
                </div>
                <p className="text-xs text-[#76615A] rounded-xl bg-[#FAF4EC] border border-[#E7DACB] px-3.5 py-2.5">
                  {t.boundAddressDeliveryMsg}
                </p>
              </div>
            )}
          </div>
        );
      })()}

      {subView === 'about' && (
        <div className="rounded-3xl border border-[#E7DACB] bg-gradient-to-b from-[#FBF1E3] to-[#F5E4CD] overflow-hidden text-center">
          <div className="p-8 sm:p-10 space-y-3">
            <div className="flex justify-center">
              <KalaKartLotusLogo className="w-12 h-12" />
            </div>
            <h2 className="font-display text-4xl font-bold text-[#6B1A1E]">
              {branding.companyName}
            </h2>
            <p className="text-sm font-semibold text-[#5A181B]">{t.handmadeInIndia}</p>
            <p className="text-lg font-display italic text-[#4B3934]">
              {t.aboutTagline}
            </p>
            <p className="text-xs sm:text-sm text-[#5A423B] max-w-md mx-auto pt-2 leading-relaxed">
              {t.aboutDescription}
            </p>
          </div>
          <HeritageTajBackdrop />
        </div>
      )}
    </div>
  );
}
