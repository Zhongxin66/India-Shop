import type { CategoryId, Product, SvgArtKey } from './shared/catalog';
import type { CommissionPackageId } from './shared/commission';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  defaultPaymentMethod: string;
  vipLevel: string;
  creditScore: number;
  balance: number;
  accountStatus: 'active' | 'frozen';
  createdAt: string;
}

export interface Address {
  id: string;
  deliveryId?: string;
  label: string;
  recipientName: string;
  street: string;
  city: string;
  postalCode: string;
  phone: string;
  isDefault: boolean;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface WishlistEntry {
  productId: string;
  createdAt: string;
}

export interface ConfirmedOrderItemSummary {
  productId: string;
  code: string;
  title: string;
  unitPrice: number;
  quantity: number;
  image?: string;
  svgKey?: SvgArtKey;
}

export interface ConfirmedOrderRecord {
  id: string;
  packageId: CommissionPackageId;
  packageTitle: string;
  commissionPercent: number;
  subtotal: number;
  commissionEarned: number;
  itemCount: number;
  items: ConfirmedOrderItemSummary[];
  createdAt: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  title: string;
  unitPrice: number;
  quantity: number;
  image?: string;
  svgKey?: SvgArtKey;
}

export type OrderStatus = 'Order Placed' | 'Packed' | 'Shipped' | 'Delivered';

export interface Order {
  id: string;
  status: OrderStatus;
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: string;
  shippingName: string;
  shippingAddress: string;
  courierName: string;
  trackingCode: string;
  expectedDelivery: string;
  createdAt: string;
  items: OrderItem[];
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export type ViewKey =
  | 'home'
  | 'categories'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'track-order'
  | 'wishlist'
  | 'profile';

export type ProfileSubView =
  | 'menu'
  | 'edit-profile'
  | 'orders'
  | 'addresses'
  | 'withdrawal'
  | 'tracking-delivery'
  | 'about';

export interface HydratedCartItem {
  product: Product;
  quantity: number;
}

export type SelectedCategoryFilter = 'All' | CategoryId;

export interface AdminUserRecord extends User {
  firebaseUid?: string | null;
  orderCount: number;
  addressCount: number;
  wishlistCount: number;
}

export interface AdminAddressRecord extends Address {
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  latestTrackingCode: string | null;
  latestOrderStatus: string | null;
}

export interface TrackingPointPhoto {
  id: string;
  addressId: string;
  userId: string;
  trackingCode: string;
  checkpointStage: string;
  companyOrigin?: string;
  hubLocation: string;
  courierName: string;
  productTitle: string;
  photoUrl: string;
  capturedAt: string;
  recipientName: string;
  recipientPhone?: string;
  street: string;
  city: string;
  postalCode: string;
}

export type AdminRole = 'admin' | 'staff';

export interface StaffAccessConfig {
  staffConfigured: boolean;
  staffUsesEnvPasscode: boolean;
  allowSensitiveUserEdits: boolean;
}

export interface AdminCartItemSummary {
  productId: string;
  code: string;
  title: string;
  price: number;
  quantity: number;
  image?: string;
  svgKey?: SvgArtKey;
}

export interface AdminCartOrderUserRecord {
  user: AdminUserRecord;
  cartItems: AdminCartItemSummary[];
  history: ConfirmedOrderRecord[];
}

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export interface WithdrawalRequestRecord {
  id: string;
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  ifscCode: string;
  status: WithdrawalStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface WithdrawalCodeConfig {
  configured: boolean;
  usesEnvCode: boolean;
}

export interface AdminWithdrawalRequestRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  userBalance: number;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  status: WithdrawalStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyBranding {
  companyName: string;
  logoUrl: string;
}
