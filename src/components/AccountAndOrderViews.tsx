import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Cloud,
  Crown,
  Edit3,
  Heart,
  HelpCircle,
  Info,
  LogOut,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  extractIndianMobileDigits,
  formatIndianPhoneDisplay,
  normalizeIndianPhone,
} from '../shared/phone';
import type { Address, Order, ProfileSubView, User } from '../types';
import {
  DeliveryTruckIllustration,
  HeritageTajBackdrop,
  KalaKartLotusLogo,
  ProductMedia,
} from './ArtisanalArtwork';
import { AuthPanel } from './AuthPanel';
import { useFirebase } from './FirebaseProvider';

const TRACK_STAGES = ['Order Placed', 'Packed', 'Shipped', 'Delivered'] as const;

interface TrackOrderViewProps {
  order: Order;
  onBack: () => void;
  onAdvanceOrder: (orderId: string) => Promise<void>;
}

export function TrackOrderView({ order, onBack, onAdvanceOrder }: TrackOrderViewProps) {
  const [advancing, setAdvancing] = useState(false);
  const [showCourierLog, setShowCourierLog] = useState(false);

  const currentStageIndex = Math.max(
    0,
    TRACK_STAGES.indexOf(order.status as (typeof TRACK_STAGES)[number])
  );

  const headlineMap: Record<string, string> = {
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
      <div className="flex items-center justify-between bg-[#6B1A1E] text-white rounded-2xl px-4 py-3.5 shadow-xs">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-semibold">Track Order</h1>
        <button
          type="button"
          onClick={handleRefreshStatus}
          disabled={advancing || order.status === 'Delivered'}
          title="Update courier stage"
          aria-label="Update courier stage"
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
                    {stage}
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
            {headlineMap[order.status] ?? 'Order update'}
          </h2>
          <p className="text-sm text-[#5A423B]">
            Expected delivery:{' '}
            <span className="font-semibold text-[#1F1614]">{order.expectedDelivery}</span>
          </p>
          <p className="text-xs text-[#76615A] tabular-nums">
            Order {order.id} · {order.courierName} · Tracking {order.trackingCode}
          </p>
        </div>

        {/* Courier Action */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => setShowCourierLog((prev) => !prev)}
            className="flex-1 min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white font-semibold text-sm transition-colors"
          >
            {showCourierLog ? 'Hide Courier Details' : 'Track with Courier'}
          </button>
          {order.status !== 'Delivered' && (
            <button
              type="button"
              disabled={advancing}
              onClick={handleRefreshStatus}
              className="min-h-[48px] px-5 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-sm font-semibold text-[#5A423B] transition-colors"
            >
              {advancing ? 'Updating...' : 'Simulate Next Milestone'}
            </button>
          )}
        </div>

        {showCourierLog && (
          <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-4 space-y-2.5 text-sm">
            <p className="font-bold text-[#1F1614]">Shipment Summary</p>
            <p className="text-xs text-[#5A423B]">
              Delivering to: {order.shippingName} — {order.shippingAddress}
            </p>
            <p className="text-xs text-[#5A423B] tabular-nums">
              Payment: {order.paymentMethod} · Total Paid: ₹{order.total.toLocaleString('en-IN')}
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
  onOpenWishlist: () => void;
}

export function ProfileView({
  user,
  subView,
  onChangeSubView,
  orders,
  addresses,
  wishlistCount,
  onAuthSuccess,
  onLogout,
  onUpdateProfile,
  onAddAddress,
  onSetDefaultAddress,
  onDeleteAddress,
  onOpenOrderTrack,
  onOpenWishlist,
}: ProfileViewProps) {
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
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const { firebaseUser, signInWithGoogle, signOutFirebase } = useFirebase();

  async function handleConnectCloudSync() {
    setCloudError(null);
    setCloudBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Unable to connect Google cloud backup.'
      );
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleDisconnectCloudSync() {
    setCloudError(null);
    setCloudBusy(true);
    try {
      await signOutFirebase();
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Unable to disconnect cloud backup.'
      );
    } finally {
      setCloudBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="py-4 pb-10">
        <AuthPanel onSuccess={onAuthSuccess} />
      </div>
    );
  }

  const initials = user.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMessage(null);
    setProfileError(null);

    const normalizedPhone = normalizeIndianPhone(editPhoneDigits);
    if (!normalizedPhone) {
      setProfileError(
        'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).'
      );
      return;
    }

    setSavingProfile(true);
    try {
      await onUpdateProfile({ name: editName, phone: normalizedPhone });
      setProfileMessage('Profile updated.');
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

  const headerTitleMap: Record<ProfileSubView, string> = {
    menu: 'My Profile',
    'edit-profile': 'Edit Profile',
    orders: 'My Orders',
    addresses: 'My Addresses',
    help: 'Help & Support',
    about: 'About KalaKart',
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
      <div className="flex items-center justify-between bg-[#6B1A1E] text-white rounded-2xl px-4 py-3.5 shadow-xs">
        {subView !== 'menu' ? (
          <button
            type="button"
            onClick={() => onChangeSubView('menu')}
            aria-label="Back to profile"
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-[44px]" />
        )}
        <h1 className="text-lg font-semibold">{headerTitleMap[subView]}</h1>
        <div className="w-[44px]" />
      </div>

      {subView === 'menu' && (
        <div className="space-y-5">
          {/* Single Unified Profile Summary Box */}
          <section className="rounded-3xl bg-gradient-to-br from-[#6B1A1E] via-[#561317] to-[#3B0B0E] text-white p-5 sm:p-7 shadow-sm border border-[#8A262C]/40">
            {/* Username & Phone Number */}
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#FAF4EC] border-2 border-[#E6A82E] flex items-center justify-center text-xl sm:text-2xl font-display font-bold text-[#6B1A1E] shrink-0 shadow-xs">
                {initials}
              </div>
              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white truncate leading-tight">
                  {user.name}
                </h2>
                <div className="flex items-center gap-1.5 text-xs sm:text-sm text-[#F3D8A4]">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums truncate">
                    {user.phone ? formatIndianPhoneDisplay(user.phone) : 'No phone number added'}
                  </span>
                </div>
              </div>
            </div>

            {/* VIP, Credit Score, Balance inside the same summary box */}
            <div className="mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-white/15 grid grid-cols-3 gap-2 sm:gap-6">
              <div className="min-w-0">
                <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[#F7E8D8]/80">
                  <Crown className="w-3.5 h-3.5 text-[#E6A82E] shrink-0" />
                  <span className="truncate">VIP</span>
                </div>
                <p className="text-sm sm:text-xl font-bold text-white mt-1 tabular-nums truncate">
                  {user.vipLevel}
                </p>
              </div>

              <div className="min-w-0 border-l border-white/15 pl-2.5 sm:pl-5">
                <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[#F7E8D8]/80">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#86EFAC] shrink-0" />
                  <span className="truncate">Credit Score</span>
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
                  <span className="truncate">Balance</span>
                </div>
                <p className="text-sm sm:text-xl font-bold text-[#F3D8A4] mt-1 tabular-nums truncate">
                  ₹{formatBalance(user.balance)}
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
              className="w-full min-h-[60px] sm:min-h-[64px] px-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Edit3 className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  Edit Profile
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#76615A]" />
            </button>

            <button
              type="button"
              onClick={() => onChangeSubView('orders')}
              className="w-full min-h-[60px] sm:min-h-[64px] px-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  My Orders
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#76615A] tabular-nums">
                <span>{orders.length}</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenWishlist}
              className="w-full min-h-[60px] sm:min-h-[64px] px-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <Heart className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  My Wishlist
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
                  My Addresses
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#76615A] tabular-nums">
                <span>{addresses.length}</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeSubView('help')}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FAF4EC] transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8F1E8] flex items-center justify-center">
                  <HelpCircle className="w-4 h-4 text-[#6B1A1E]" />
                </div>
                <span className="text-sm sm:text-base font-medium text-[#1F1614]">
                  Help &amp; Support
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
                  About KalaKart
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#76615A]" />
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[64px] px-5 sm:px-6 flex items-center justify-between hover:bg-[#FDF2F2] transition-colors text-left text-[#8A1C1C]"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#FDF2F2] flex items-center justify-center">
                  <LogOut className="w-4 h-4 text-[#8A1C1C]" />
                </div>
                <span className="text-sm sm:text-base font-semibold">Sign Out</span>
              </div>
            </button>
          </section>

          {/* Firebase Cloud Backup & Sync */}
          <section className="bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-6 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F8F1E8] flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5 text-[#6B1A1E]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-semibold text-[#1F1614]">
                    Cloud Backup
                  </h3>
                  <p className="text-xs text-[#76615A] mt-0.5">
                    {firebaseUser
                      ? `Synced with ${firebaseUser.email || firebaseUser.displayName || 'Google Account'}`
                      : 'Back up your addresses, wishlist, and orders with Firebase.'}
                  </p>
                </div>
              </div>
              {firebaseUser ? (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handleDisconnectCloudSync}
                  className="min-h-[42px] px-4 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] disabled:opacity-60 text-xs sm:text-sm font-semibold text-[#5A423B] transition-colors shrink-0"
                >
                  {cloudBusy ? 'Disconnecting...' : 'Disconnect'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handleConnectCloudSync}
                  className="min-h-[42px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-xs sm:text-sm font-semibold text-white transition-colors shrink-0"
                >
                  {cloudBusy ? 'Connecting...' : 'Connect Google Backup'}
                </button>
              )}
            </div>
            {cloudError && (
              <p role="alert" className="text-xs text-[#8A1C1C]">
                {cloudError}
              </p>
            )}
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
              Display Name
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
          <div>
            <label className="block text-xs font-semibold text-[#5A423B] mb-1.5">
              Phone Number
            </label>
            <div className="flex items-stretch rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] focus-within:ring-2 focus-within:ring-[#6B1A1E]/25 focus-within:border-[#6B1A1E] overflow-hidden">
              <div className="flex items-center gap-1.5 px-3 bg-[#F3E9DC] border-r border-[#DFD0C0] text-xs sm:text-sm font-semibold text-[#5A423B] shrink-0 tabular-nums select-none">
                <Phone className="w-3.5 h-3.5 text-[#6B1A1E]" />
                <span>+91</span>
              </div>
              <input
                type="tel"
                inputMode="numeric"
                required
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
            className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
          >
            {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      )}

      {subView === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#E7DACB] p-10 text-center">
              <Package className="w-8 h-8 text-[#6B1A1E] mx-auto mb-3" />
              <p className="font-display text-2xl font-semibold text-[#1F1614]">
                No orders yet
              </p>
              <p className="text-sm text-[#76615A] mt-1">
                Once you place an order, you can track its artisan packaging and courier delivery here.
              </p>
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-[#E7DACB] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#1F1614] tabular-nums">
                    <span>Order {order.id}</span>
                    <span className="text-[#8C746C]">·</span>
                    <span className="text-[#6B1A1E]">{order.status}</span>
                  </div>
                  <p className="text-xs text-[#76615A]">
                    {order.items.map((i) => `${i.title} × ${i.quantity}`).join(', ')}
                  </p>
                  <p className="text-xs text-[#5A423B] tabular-nums">
                    Total: ₹{order.total.toLocaleString('en-IN')} · Expected {order.expectedDelivery}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenOrderTrack(order)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  Track Order
                </button>
              </div>
            ))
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
                    <span className="text-xs font-semibold text-[#6B1A1E]">(Default)</span>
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
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!addr.isDefault && (
                  <button
                    type="button"
                    onClick={() => onSetDefaultAddress(addr.id)}
                    className="min-h-[38px] px-3 rounded-lg border border-[#E2D5C6] text-xs font-medium text-[#5A423B] hover:bg-[#FAF4EC]"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDeleteAddress(addr.id)}
                  aria-label="Delete address"
                  className="min-w-[38px] min-h-[38px] rounded-lg hover:bg-[#FDF2F2] text-[#8A1C1C] flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          <form
            onSubmit={handleCreateAddress}
            className="bg-white rounded-2xl border border-[#E7DACB] p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#1F1614]">Add Delivery Address</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="Recipient name"
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Label (Home / Office)"
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
            </div>
            <input
              type="text"
              required
              value={newStreet}
              onChange={(e) => setNewStreet(e.target.value)}
              placeholder="Street address"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
            />
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder="City"
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
              <input
                type="text"
                required
                value={newPostal}
                onChange={(e) => setNewPostal(e.target.value)}
                placeholder="Postal code"
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Phone"
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingAddress}
              className="min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] text-white text-xs font-semibold hover:bg-[#541216] transition-colors"
            >
              {savingAddress ? 'Adding...' : 'Add Address'}
            </button>
          </form>
        </div>
      )}

      {subView === 'help' && (
        <div className="bg-white rounded-3xl border border-[#E7DACB] p-6 space-y-4 text-sm text-[#4B3934] leading-relaxed">
          <h2 className="font-bold text-base text-[#1F1614]">Care, Shipping &amp; Returns</h2>
          <p>
            <strong>Artisan Dispatch:</strong> All handcrafted pieces ship directly from verified artisan hubs in 2–4 business days with protective eco-packaging.
          </p>
          <p>
            <strong>Free Shipping:</strong> Complimentary shipping applies automatically on orders of ₹3,000 or more; a flat ₹99 fee applies below ₹3,000.
          </p>
          <p>
            <strong>Support Desk:</strong> Reach our craft concierge at{' '}
            <span className="font-semibold text-[#6B1A1E]">care@kalakart.example</span>.
          </p>
        </div>
      )}

      {subView === 'about' && (
        <div className="rounded-3xl border border-[#E7DACB] bg-gradient-to-b from-[#FBF1E3] to-[#F5E4CD] overflow-hidden text-center">
          <div className="p-8 sm:p-10 space-y-3">
            <div className="flex justify-center">
              <KalaKartLotusLogo className="w-12 h-12" />
            </div>
            <h2 className="font-display text-4xl font-bold text-[#6B1A1E]">KalaKart</h2>
            <p className="text-sm font-semibold text-[#5A181B]">Handmade in India</p>
            <p className="text-lg font-display italic text-[#4B3934]">
              Tradition in Your Hands
            </p>
            <p className="text-xs sm:text-sm text-[#5A423B] max-w-md mx-auto pt-2 leading-relaxed">
              Connecting collectors worldwide with regional artisan guilds preserving Kutch embroidery, Jaipur brassware, Molela terracotta, and Mithila folk painting.
            </p>
          </div>
          <HeritageTajBackdrop />
        </div>
      )}
    </div>
  );
}
