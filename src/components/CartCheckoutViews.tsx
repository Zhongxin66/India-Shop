import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Heart,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  FREE_SHIPPING_THRESHOLD,
  PRODUCTS,
  calculateShipping,
  type Product,
} from '../shared/catalog';
import type { Address, HydratedCartItem, User, WishlistEntry } from '../types';
import { ProductMedia } from './ArtisanalArtwork';

interface WishlistViewProps {
  products: Product[];
  wishlistEntries: WishlistEntry[];
  wishlistIds: string[];
  onAddToWishlist: (productId: string) => void;
  onOpenProduct: (product: Product) => void;
  onExplore: () => void;
}

function formatSavedTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Saved recently';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function WishlistView({
  products,
  wishlistEntries,
  wishlistIds,
  onAddToWishlist,
  onOpenProduct,
  onExplore,
}: WishlistViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const trimmedQuery = searchQuery.trim().toLowerCase();

  const searchResults = trimmedQuery
    ? products.filter((product) => {
        if (product.wishlistOnly) {
          return product.code.toLowerCase() === trimmedQuery;
        }
        return (
          product.code.toLowerCase().includes(trimmedQuery) ||
          product.title.toLowerCase().includes(trimmedQuery) ||
          product.category.toLowerCase().includes(trimmedQuery) ||
          product.artisan.toLowerCase().includes(trimmedQuery) ||
          product.origin.toLowerCase().includes(trimmedQuery) ||
          product.description.toLowerCase().includes(trimmedQuery)
        );
      })
    : [];

  const savedItems = wishlistEntries
    .map((entry) => {
      const product = products.find((p) => p.id === entry.productId);
      return product ? { product, createdAt: entry.createdAt } : null;
    })
    .filter((item): item is { product: Product; createdAt: string } => Boolean(item));

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between bg-[#6B1A1E] text-white rounded-2xl px-5 py-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Heart className="w-5 h-5 text-[#E6A82E]" />
          <h1 className="text-lg font-semibold">Wishlist History</h1>
        </div>
        <span className="text-xs font-medium text-[#F3D8A4] tabular-nums">
          {savedItems.length} {savedItems.length === 1 ? 'item' : 'items'}
        </span>
      </div>

      {/* Product Search Box inside Wishlist */}
      <section aria-label="Search product list" className="space-y-4">
        <div className="relative">
          <Search className="w-5 h-5 text-[#76615A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search product list by code (e.g. KK-101), name, or craft..."
            className="w-full min-h-[48px] pl-12 pr-12 rounded-2xl bg-white border border-[#E7DACB] text-sm sm:text-base text-[#1F1614] placeholder:text-[#8E776E] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/20 focus:border-[#6B1A1E] shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear product search"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#76615A] hover:text-[#1F1614] rounded-xl"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Search Results showing Product Image, Detail, Code & Heart Icon */}
        {trimmedQuery && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-bold text-[#1F1614] tabular-nums">
                Search Results ({searchResults.length})
              </h2>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-semibold text-[#6B1A1E] hover:underline"
              >
                Clear Search
              </button>
            </div>

            {searchResults.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E7DACB] p-6 text-center">
                <p className="text-sm font-semibold text-[#1F1614]">
                  No products found for &ldquo;{searchQuery.trim()}&rdquo;
                </p>
                <p className="text-xs text-[#76615A] mt-1">
                  Try searching with a product code (KK-101 to KK-109), craft name, or region.
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {searchResults.map((product) => {
                  const isSaved = wishlistIds.includes(product.id);
                  return (
                    <article
                      key={product.id}
                      className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden flex flex-col shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProduct(product)}
                        className="aspect-[4/3] bg-[#F5ECE2] overflow-hidden block relative"
                        aria-label={`View ${product.title}`}
                      >
                        <ProductMedia
                          image={product.image}
                          svgKey={product.svgKey}
                          alt={product.title}
                          className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                        />
                      </button>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium text-[#76615A] tabular-nums">
                            Code: {product.code} · {product.category} · {product.origin}
                          </p>
                          <button
                            type="button"
                            onClick={() => onOpenProduct(product)}
                            className="text-base font-bold text-[#1F1614] hover:text-[#6B1A1E] text-left mt-0.5"
                          >
                            {product.title}
                          </button>
                          <p className="text-xs text-[#6B544D] mt-1 line-clamp-2 leading-relaxed">
                            {product.description}
                          </p>
                          <p className="text-[11px] text-[#76615A] mt-1 truncate">
                            {product.artisan}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[#F0E6D9] flex items-center justify-between gap-3 tabular-nums">
                          <span className="text-lg font-bold text-[#6B1A1E]">
                            ₹{product.price.toLocaleString('en-IN')}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddToWishlist(product.id)}
                            aria-label={
                              isSaved
                                ? `${product.title} added to wishlist history`
                                : `Add ${product.title} to wishlist history`
                            }
                            className={`min-w-[44px] min-h-[44px] rounded-full border flex items-center justify-center transition-colors ${
                              isSaved
                                ? 'bg-[#6B1A1E]/10 border-[#6B1A1E] text-[#6B1A1E]'
                                : 'bg-[#FAF4EC] border-[#DFD0C0] text-[#5A423B] hover:border-[#6B1A1E] hover:text-[#6B1A1E]'
                            }`}
                          >
                            <Heart
                              className={`w-5 h-5 ${
                                isSaved ? 'fill-[#6B1A1E] text-[#6B1A1E]' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Wishlist History Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-bold text-[#1F1614]">
            Saved Wishlist History
          </h2>
          <span className="text-xs text-[#76615A] tabular-nums">
            {savedItems.length} {savedItems.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {savedItems.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#E7DACB] p-10 text-center max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-[#F6EBDC] flex items-center justify-center mx-auto mb-4">
              <Heart className="w-7 h-7 text-[#6B1A1E]" />
            </div>
            <h3 className="font-display text-2xl font-semibold text-[#1F1614]">
              No wishlist history yet
            </h3>
            <p className="text-sm text-[#76615A] mt-2">
              Search above or tap the heart icon on any handmade product to add it to your wishlist history.
            </p>
            <button
              type="button"
              onClick={onExplore}
              className="mt-5 min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
            >
              Explore Handcrafts
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {savedItems.map(({ product, createdAt }) => (
              <article
                key={product.id}
                className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onOpenProduct(product)}
                  className="aspect-square bg-[#F5ECE2] overflow-hidden block relative"
                >
                  <ProductMedia
                    image={product.image}
                    svgKey={product.svgKey}
                    alt={product.title}
                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <p className="text-xs text-[#76615A] tabular-nums">
                      Code: {product.code} · {product.category} · {product.origin}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product)}
                      className="text-base font-bold text-[#1F1614] hover:text-[#6B1A1E] text-left mt-0.5"
                    >
                      {product.title}
                    </button>
                    <p className="text-xs text-[#6B544D] mt-1 line-clamp-2">
                      {product.description}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[#F0E6D9] flex items-center justify-between gap-2 tabular-nums">
                    <span className="text-base font-bold text-[#6B1A1E]">
                      ₹{product.price.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[11px] text-[#76615A]">
                      Saved {formatSavedTime(createdAt)}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface CartViewProps {
  items: HydratedCartItem[];
  orderError?: string | null;
  confirmingOrder?: boolean;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onClearCart: () => void;
  onConfirmOrder: () => Promise<void> | void;
  onProceedToCheckout: () => void;
  onContinueShopping: () => void;
  onOpenProduct: (product: Product) => void;
}

export function CartView({
  items,
  orderError,
  confirmingOrder = false,
  onUpdateQuantity,
  onClearCart,
  onConfirmOrder,
  onProceedToCheckout,
  onContinueShopping,
  onOpenProduct,
}: CartViewProps) {
  const subtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const shipping = calculateShipping(subtotal);
  const total = subtotal + shipping;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between bg-[#6B1A1E] text-white rounded-2xl px-5 py-3.5 shadow-xs">
        <div className="flex items-center gap-2.5">
          <ShoppingCart className="w-5 h-5" />
          <h1 className="text-lg font-semibold">My Cart</h1>
        </div>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={onClearCart}
            aria-label="Clear cart"
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-[44px]" />
        )}
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E7DACB] p-10 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-[#F6EBDC] flex items-center justify-center mx-auto mb-4">
            <ShoppingBag className="w-7 h-7 text-[#6B1A1E]" />
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#1F1614]">
            Your cart is empty
          </h2>
          <p className="text-sm text-[#76615A] mt-2">
            Add handloom cushions, brassware, or terracotta pieces to get started.
          </p>
          <button
            type="button"
            onClick={onContinueShopping}
            className="mt-5 min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
          >
            Browse Crafts
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Cart Items */}
          <div className="lg:col-span-7 space-y-3">
            {items.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="bg-white rounded-2xl border border-[#E7DACB] p-3.5 sm:p-4 flex items-start sm:items-center gap-3.5 sm:gap-4"
              >
                <button
                  type="button"
                  onClick={() => onOpenProduct(product)}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#F5ECE2] shrink-0"
                >
                  <ProductMedia
                    image={product.image}
                    svgKey={product.svgKey}
                    alt={product.title}
                    className="w-full h-full object-cover"
                  />
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product)}
                      className="text-sm sm:text-base font-bold text-[#1F1614] hover:text-[#6B1A1E] text-left truncate"
                    >
                      {product.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(product.id, 0)}
                      aria-label={`Remove ${product.title}`}
                      className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#FDF2F2] text-[#8E2A2A] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-[#76615A] mt-0.5 truncate tabular-nums">
                    Code: {product.code} · {product.artisan}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                    <span className="text-sm sm:text-base font-bold text-[#6B1A1E] tabular-nums">
                      ₹{product.price.toLocaleString('en-IN')}
                    </span>

                    <div className="inline-flex items-center rounded-xl border border-[#E2D5C6] bg-[#FCF9F5]">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(product.id, quantity - 1)}
                        aria-label={`Decrease ${product.title} quantity`}
                        className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#1F1614] hover:bg-[#EFE4D6] rounded-l-xl transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-semibold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(product.id, quantity + 1)}
                        aria-label={`Increase ${product.title} quantity`}
                        className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#1F1614] hover:bg-[#EFE4D6] rounded-r-xl transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Summary Card */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E7DACB] p-6 space-y-4">
            <h2 className="text-base font-bold text-[#1F1614]">Order Summary</h2>
            <div className="space-y-2.5 text-sm border-b border-[#EFE4D6] pb-4 tabular-nums">
              <div className="flex items-center justify-between text-[#5A423B]">
                <span>Subtotal</span>
                <span className="font-semibold text-[#1F1614]">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#5A423B]">
                <span>Shipping</span>
                <span className="font-semibold text-[#1F1614]">
                  {shipping === 0 ? 'Free' : `₹${shipping.toLocaleString('en-IN')}`}
                </span>
              </div>
              {subtotal < FREE_SHIPPING_THRESHOLD && (
                <p className="text-xs text-[#76615A]">
                  Add ₹{(FREE_SHIPPING_THRESHOLD - subtotal).toLocaleString('en-IN')} more for complimentary shipping.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between text-lg font-bold tabular-nums">
              <span className="text-[#1F1614]">Total</span>
              <span className="text-[#6B1A1E] text-xl">
                ₹{total.toLocaleString('en-IN')}
              </span>
            </div>

            {orderError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-sm font-semibold text-[#8A1C1C]"
              >
                {orderError}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={confirmingOrder}
                onClick={onConfirmOrder}
                className="w-full min-h-[50px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{confirmingOrder ? 'Checking Balance...' : 'Confirm Order'}</span>
              </button>

              <button
                type="button"
                onClick={onProceedToCheckout}
                className="w-full min-h-[44px] px-6 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-[#5A423B] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>Proceed to Address &amp; Payment</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface OrderCountdownModalProps {
  items: HydratedCartItem[];
  onClose: () => void;
  onCompleteDone: () => void;
}

function formatDigitalClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatInr(amount: number): string {
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function OrderCountdownModal({
  items,
  onClose,
  onCompleteDone,
}: OrderCountdownModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(30);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const productSubtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const totalCommission = Math.round(productSubtotal * 0.3 * 100) / 100;
  const progressPercent = Math.round(((30 - secondsLeft) / 30) * 100);
  const isComplete = secondsLeft === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-countdown-title"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-4"
    >
      <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto my-auto bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-8 shadow-xl space-y-5 sm:space-y-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order dialog"
          className="absolute top-4 right-4 min-w-[40px] min-h-[40px] rounded-full bg-[#F3E9DC] hover:bg-[#E7DACB] flex items-center justify-center text-[#1F1614] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {!isComplete ? (
          <div className="text-center space-y-5 pt-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F6EBDC] flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6 text-[#6B1A1E]" />
            </div>

            <div>
              <h2
                id="order-countdown-title"
                className="font-display text-2xl sm:text-3xl font-bold text-[#1F1614]"
              >
                Confirming Your Order
              </h2>
              <p className="text-sm text-[#76615A] mt-1">
                Processing your handmade items and calculating your 30% commission...
              </p>
            </div>

            {/* 30-Second Digital Clock Display */}
            <div className="rounded-2xl bg-[#2C1B19] text-[#FAF4EC] py-4 sm:py-5 px-5 sm:px-6 shadow-inner">
              <div
                aria-live="polite"
                className="font-mono text-4xl sm:text-6xl font-bold tracking-widest tabular-nums text-[#E6A82E]"
              >
                {formatDigitalClock(secondsLeft)}
              </div>
              <p className="text-xs text-[#DFCBB5] mt-2 tabular-nums">
                {secondsLeft} {secondsLeft === 1 ? 'second' : 'seconds'} remaining
              </p>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-2.5 rounded-full bg-[#F3E9DC] overflow-hidden">
              <div
                className="h-full bg-[#6B1A1E] transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-3.5 text-xs text-[#5A423B] flex items-center justify-between tabular-nums">
              <span>Order Product Price</span>
              <span className="font-bold text-[#1F1614] text-sm">
                ₹{formatInr(productSubtotal)}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl border border-[#E2D5C6] hover:bg-[#FAF4EC] text-xs font-semibold text-[#5A423B] transition-colors"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="text-center space-y-5 pt-2">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-[#065F46]" />
            </div>

            <div>
              <h2
                id="order-countdown-title"
                className="font-display text-2xl sm:text-3xl font-bold text-[#1F1614]"
              >
                Order Confirmed
              </h2>
              <p className="text-sm text-[#5A423B] mt-1">
                Countdown complete (<span className="font-mono tabular-nums">00:00</span>). You earned 30% commission from the product price!
              </p>
            </div>

            {/* Commission Highlight Card */}
            <div className="rounded-2xl bg-[#6B1A1E] text-white p-5 space-y-1.5 tabular-nums">
              <p className="text-xs font-medium text-[#F3D8A4]">
                30% Commission Earned
              </p>
              <p className="text-4xl font-bold tracking-tight">
                ₹{formatInr(totalCommission)}
              </p>
              <p className="text-xs text-[#F7E8D8]/85">
                30% of ₹{formatInr(productSubtotal)} product price
              </p>
            </div>

            {/* Per-Product Commission Breakdown */}
            <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-4 text-left space-y-2.5 max-h-48 overflow-y-auto">
              <p className="text-xs font-bold text-[#1F1614]">Product Breakdown</p>
              {items.map(({ product, quantity }) => {
                const linePrice = product.price * quantity;
                const lineCommission = Math.round(linePrice * 0.3 * 100) / 100;
                return (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 text-xs border-t border-[#EFE4D6] pt-2 tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1F1614] truncate">
                        {product.title} × {quantity}
                      </p>
                      <p className="text-[#76615A]">
                        Price: ₹{formatInr(linePrice)}
                      </p>
                    </div>
                    <span className="font-bold text-[#065F46] whitespace-nowrap shrink-0">
                      +₹{formatInr(lineCommission)} (30%)
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onCompleteDone}
              className="w-full min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
            >
              Done &amp; Clear Cart
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface CheckoutViewProps {
  user: User;
  items: HydratedCartItem[];
  addresses: Address[];
  onBack: () => void;
  onAddAddress: (payload: Omit<Address, 'id'>) => Promise<Address>;
  onEnsureFreshBalance?: () => Promise<number>;
  onOrderErrorToast?: (message: string) => void;
  onPlaceOrder: (payload: {
    shippingName: string;
    shippingAddress: string;
    paymentMethod: string;
  }) => Promise<void>;
}

const PAYMENT_OPTIONS = [
  'UPI (Google Pay)',
  'Credit / Debit Card',
  'NetBanking',
  'Cash on Delivery',
];

export function CheckoutView({
  user,
  items,
  addresses,
  onBack,
  onAddAddress,
  onEnsureFreshBalance,
  onOrderErrorToast,
  onPlaceOrder,
}: CheckoutViewProps) {
  const defaultAddr = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

  const [selectedAddressId, setSelectedAddressId] = useState<string>(defaultAddr?.id ?? '');
  const [editingAddress, setEditingAddress] = useState(addresses.length === 0);
  const [recipientName, setRecipientName] = useState(user.name);
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [phone, setPhone] = useState(user.phone || '');
  const [addressLabel, setAddressLabel] = useState('Home');

  const [paymentMethod, setPaymentMethod] = useState(
    user.defaultPaymentMethod || 'UPI (Google Pay)'
  );
  const [editingPayment, setEditingPayment] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeAddress =
    addresses.find((a) => a.id === selectedAddressId) ?? defaultAddr ?? null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const shipping = calculateShipping(subtotal);
  const total = subtotal + shipping;
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  async function handleSaveNewAddress(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingAddress(true);
    try {
      const created = await onAddAddress({
        label: addressLabel || 'Home',
        recipientName,
        street,
        city,
        postalCode,
        phone,
        isDefault: true,
      });
      setSelectedAddressId(created.id);
      setEditingAddress(false);
      setStreet('');
      setCity('');
      setPostalCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save address.');
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleConfirmOrder() {
    setError(null);
    setSubmitting(true);
    try {
      const latestBalance = onEnsureFreshBalance
        ? await onEnsureFreshBalance()
        : user.balance;
      if (latestBalance < subtotal) {
        setError('Not enough balance');
        onOrderErrorToast?.('Not enough balance');
        return;
      }

      if (!activeAddress) {
        setError('Please add a delivery address before placing your order.');
        setEditingAddress(true);
        return;
      }

      await onPlaceOrder({
        shippingName: activeAddress.recipientName,
        shippingAddress: `${activeAddress.street}, ${activeAddress.city} - ${activeAddress.postalCode}`,
        paymentMethod,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not place order.';
      setError(message);
      onOrderErrorToast?.(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 pb-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between bg-[#6B1A1E] text-white rounded-2xl px-4 py-3.5 shadow-xs">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to cart"
          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-semibold">Checkout</h1>
        <div className="w-[44px]" />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-sm text-[#8A1C1C]"
        >
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {/* Delivery Address Card */}
          <div className="bg-white rounded-2xl border border-[#E7DACB] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <MapPin className="w-5 h-5 text-[#6B1A1E]" />
                <h2 className="font-bold text-base text-[#1F1614]">Delivery Address</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingAddress((prev) => !prev)}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#6B1A1E] hover:underline min-h-[36px] px-2"
              >
                <span>{editingAddress ? 'Close' : 'Change'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeAddress && !editingAddress && (
              <div className="text-sm text-[#4B3934] leading-relaxed">
                <p className="font-semibold text-[#1F1614]">
                  {activeAddress.recipientName} · {activeAddress.label}
                </p>
                <p>
                  {activeAddress.street}, {activeAddress.city} - {activeAddress.postalCode}
                </p>
                {activeAddress.phone && (
                  <p className="text-xs text-[#76615A] mt-0.5">
                    Phone: {activeAddress.phone}
                  </p>
                )}
              </div>
            )}

            {editingAddress && (
              <div className="space-y-4 pt-2 border-t border-[#EFE4D6]">
                {addresses.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#76615A]">Saved Addresses</p>
                    {addresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setSelectedAddressId(addr.id);
                          setEditingAddress(false);
                        }}
                        className={`w-full text-left p-3 rounded-xl border text-sm transition-colors ${
                          activeAddress?.id === addr.id
                            ? 'border-[#6B1A1E] bg-[#6B1A1E]/5'
                            : 'border-[#E7DACB] hover:bg-[#FAF4EC]'
                        }`}
                      >
                        <p className="font-semibold text-[#1F1614]">
                          {addr.recipientName} ({addr.label})
                        </p>
                        <p className="text-xs text-[#5A423B]">
                          {addr.street}, {addr.city} - {addr.postalCode}
                        </p>
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSaveNewAddress} className="space-y-3">
                  <p className="text-xs font-semibold text-[#1F1614]">Add New Address</p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Recipient full name"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <input
                      type="text"
                      value={addressLabel}
                      onChange={(e) => setAddressLabel(e.target.value)}
                      placeholder="Label (Home / Studio)"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="Street address (e.g., 123, Green Park)"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City (e.g., New Delhi)"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="PIN / Postal code"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Phone number"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="min-h-[42px] px-5 rounded-xl bg-[#6B1A1E] text-white text-xs font-semibold hover:bg-[#541216] transition-colors"
                  >
                    {savingAddress ? 'Saving...' : 'Save & Use Address'}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Payment Method Card */}
          <div className="bg-white rounded-2xl border border-[#E7DACB] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CreditCard className="w-5 h-5 text-[#6B1A1E]" />
                <h2 className="font-bold text-base text-[#1F1614]">Payment Method</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingPayment((prev) => !prev)}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#6B1A1E] hover:underline min-h-[36px] px-2"
              >
                <span>{editingPayment ? 'Done' : 'Change'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {!editingPayment ? (
              <p className="text-sm text-[#4B3934]">{paymentMethod}</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2 pt-2 border-t border-[#EFE4D6]">
                {PAYMENT_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(option);
                      setEditingPayment(false);
                    }}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-left text-sm font-medium transition-colors ${
                      paymentMethod === option
                        ? 'border-[#6B1A1E] bg-[#6B1A1E]/5 text-[#6B1A1E]'
                        : 'border-[#E7DACB] text-[#4B3934] hover:bg-[#FAF4EC]'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E7DACB] p-6 space-y-4">
          <h2 className="font-bold text-base text-[#1F1614]">Order Summary</h2>
          <div className="space-y-2.5 text-sm border-b border-[#EFE4D6] pb-4 tabular-nums">
            <div className="flex items-center justify-between text-[#5A423B]">
              <span>
                {totalCount} {totalCount === 1 ? 'Item' : 'Items'}
              </span>
              <span className="font-semibold text-[#1F1614]">
                ₹{subtotal.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#5A423B]">
              <span>Shipping</span>
              <span className="font-semibold text-[#1F1614]">
                {shipping === 0 ? 'Free' : `₹${shipping.toLocaleString('en-IN')}`}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-lg font-bold tabular-nums">
            <span>Total</span>
            <span className="text-[#6B1A1E] text-xl">
              ₹{total.toLocaleString('en-IN')}
            </span>
          </div>

          <button
            type="button"
            disabled={submitting || items.length === 0}
            onClick={handleConfirmOrder}
            className="w-full min-h-[50px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-xs"
          >
            {submitting ? 'Placing Order...' : 'Place Order'}
          </button>
        </div>
      </div>
    </div>
  );
}
