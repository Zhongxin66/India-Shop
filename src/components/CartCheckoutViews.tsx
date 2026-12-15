import { useEffect, useState } from 'react';
import {
  AlertTriangle,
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
import {
  COMMISSION_PACKAGES,
  type CommissionPackage,
  type CommissionPackageId,
} from '../shared/commission';
import { useLanguage } from '../lib/i18n';
import type {
  Address,
  ConfirmedOrderRecord,
  HydratedCartItem,
  OrderOutcomeMode,
  User,
  WishlistEntry,
} from '../types';
import { ProductMedia } from './ArtisanalArtwork';

interface WishlistViewProps {
  products: Product[];
  wishlistEntries: WishlistEntry[];
  wishlistIds: string[];
  onAddToWishlist: (productId: string) => void;
  onOpenProduct: (product: Product) => void;
  onExplore: () => void;
}

export function WishlistView({
  products,
  wishlistEntries,
  wishlistIds,
  onAddToWishlist,
  onOpenProduct,
  onExplore,
}: WishlistViewProps) {
  const { t, categoryLabel, productCopy, formatSavedTime } = useLanguage();
  const [searchInput, setSearchInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const allMatchedResults = submittedQuery
    ? products.filter((product) => {
        if (product.wishlistOnly) {
          return product.code.toLowerCase() === submittedQuery;
        }
        return (
          product.code.toLowerCase() === submittedQuery ||
          product.code.toLowerCase().includes(submittedQuery) ||
          product.title.toLowerCase().includes(submittedQuery) ||
          product.category.toLowerCase().includes(submittedQuery) ||
          product.artisan.toLowerCase().includes(submittedQuery) ||
          product.origin.toLowerCase().includes(submittedQuery) ||
          product.description.toLowerCase().includes(submittedQuery)
        );
      })
    : [];

  const visibleSearchResults = allMatchedResults.filter(
    (product) => !dismissedIds.includes(product.id)
  );

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = searchInput.trim().toLowerCase();
    setDismissedIds([]);
    setSubmittedQuery(cleaned);
  }

  function handleClearSearch() {
    setSearchInput('');
    setSubmittedQuery('');
    setDismissedIds([]);
  }

  function handleHeartProduct(productId: string) {
    onAddToWishlist(productId);
    if (visibleSearchResults.length <= 1) {
      setSearchInput('');
      setSubmittedQuery('');
      setDismissedIds([]);
    } else {
      setDismissedIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
    }
  }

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
          <h1 className="text-lg font-semibold">{t.wishlistHistory}</h1>
        </div>
        <span className="text-xs font-medium text-[#F3D8A4] tabular-nums">
          {savedItems.length} {savedItems.length === 1 ? t.itemSingular : t.itemPlural}
        </span>
      </div>

      {/* Product Code Search Box + Explicit Search Button */}
      <section aria-label={t.wishlistSearchPlaceholder} className="space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-[#76615A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                const next = e.target.value;
                setSearchInput(next);
                if (!next.trim()) {
                  setSubmittedQuery('');
                  setDismissedIds([]);
                }
              }}
              placeholder={t.wishlistSearchPlaceholder}
              className="w-full min-h-[48px] pl-12 pr-11 rounded-2xl bg-white border border-[#E7DACB] text-sm sm:text-base text-[#1F1614] placeholder:text-[#8E776E] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/20 focus:border-[#6B1A1E] shadow-xs"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={t.clearSearchBtn}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#76615A] hover:text-[#1F1614] rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[48px] px-6 rounded-2xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-xs transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>{t.searchBtn}</span>
          </button>
        </form>

        {/* Search Results showing Product Image, Full Detail, Code & Heart Icon */}
        {submittedQuery && (visibleSearchResults.length > 0 || allMatchedResults.length === 0) && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-bold text-[#1F1614] tabular-nums">
                {t.productSearchResult} ({visibleSearchResults.length})
              </h2>
              <button
                type="button"
                onClick={handleClearSearch}
                className="text-xs font-semibold text-[#6B1A1E] hover:underline"
              >
                {t.clearSearchBtn}
              </button>
            </div>

            {allMatchedResults.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E7DACB] p-6 text-center">
                <p className="text-sm font-semibold text-[#1F1614]">
                  {t.noProductsFoundFor} &ldquo;{submittedQuery.toUpperCase()}&rdquo;
                </p>
                <p className="text-xs text-[#76615A] mt-1">
                  {t.wishlistSearchTip}
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {visibleSearchResults.map((product) => {
                  const isSaved = wishlistIds.includes(product.id);
                  const loc = productCopy(product);
                  return (
                    <article
                      key={product.id}
                      className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden grid sm:grid-cols-12 shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProduct(product)}
                        className="sm:col-span-5 aspect-[4/3] sm:aspect-auto sm:min-h-[220px] bg-[#F5ECE2] overflow-hidden block relative"
                        aria-label={loc.title}
                      >
                        <ProductMedia
                          image={product.image}
                          svgKey={product.svgKey}
                          alt={loc.title}
                          className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                        />
                      </button>

                      <div className="sm:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-[#6B1A1E] tabular-nums">
                            {t.codeLabel}: {product.code} · {categoryLabel(product.category)} · {loc.origin}
                          </p>
                          <button
                            type="button"
                            onClick={() => onOpenProduct(product)}
                            className="text-lg font-bold text-[#1F1614] hover:text-[#6B1A1E] text-left block"
                          >
                            {loc.title}
                          </button>
                          <p className="text-xs sm:text-sm text-[#5A423B] leading-relaxed">
                            {loc.description}
                          </p>
                          <div className="pt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#76615A]">
                            <span>{t.artisanLabel}: {loc.artisan}</span>
                            {loc.materials && <span>{t.materialsLabel}: {loc.materials}</span>}
                            {loc.dimensions && <span>{t.sizeLabel}: {loc.dimensions}</span>}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#F0E6D9] flex items-center justify-between gap-3 tabular-nums">
                          <div className="flex items-baseline gap-2">
                            <span className="text-xl font-bold text-[#6B1A1E]">
                              ₹{product.price.toLocaleString('en-IN')}
                            </span>
                            {product.originalPrice && (
                              <span className="text-xs text-[#8C746C] line-through">
                                ₹{product.originalPrice.toLocaleString('en-IN')}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleHeartProduct(product.id)}
                            aria-label={loc.title}
                            className="min-w-[46px] min-h-[46px] px-4 rounded-full border border-[#6B1A1E] bg-[#6B1A1E]/10 hover:bg-[#6B1A1E] text-[#6B1A1E] hover:text-white flex items-center justify-center gap-2 transition-colors"
                          >
                            <Heart
                              className={`w-5 h-5 ${isSaved ? 'fill-current' : ''}`}
                            />
                            <span className="text-xs font-semibold">{t.saveBtn}</span>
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
            {t.savedWishlistHistory}
          </h2>
          <span className="text-xs text-[#76615A] tabular-nums">
            {savedItems.length} {savedItems.length === 1 ? t.entrySingular : t.entryPlural}
          </span>
        </div>

        {savedItems.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#E7DACB] p-10 text-center max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-[#F6EBDC] flex items-center justify-center mx-auto mb-4">
              <Heart className="w-7 h-7 text-[#6B1A1E]" />
            </div>
            <h3 className="font-display text-2xl font-semibold text-[#1F1614]">
              {t.noWishlistYet}
            </h3>
            <p className="text-sm text-[#76615A] mt-2">
              {t.noWishlistYetDesc}
            </p>
            <button
              type="button"
              onClick={onExplore}
              className="mt-5 min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
            >
              {t.exploreHandcrafts}
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E7DACB] divide-y divide-[#EFE4D6] overflow-hidden">
            {savedItems.map(({ product, createdAt }) => {
              const loc = productCopy(product);
              return (
                <article
                  key={product.id}
                  className="p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 hover:bg-[#FCF9F5] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProduct(product)}
                    aria-label={loc.title}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#F5ECE2] overflow-hidden shrink-0 block border border-[#EFE4D6]"
                  >
                    <ProductMedia
                      image={product.image}
                      svgKey={product.svgKey}
                      alt={loc.title}
                      className="w-full h-full object-cover hover:scale-[1.04] transition-transform duration-300"
                    />
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4">
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-[#76615A] truncate tabular-nums">
                        {t.codeLabel}: {product.code} · {categoryLabel(product.category)} · {loc.origin}
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenProduct(product)}
                        className="text-sm sm:text-base font-bold text-[#1F1614] hover:text-[#6B1A1E] text-left block truncate max-w-full"
                      >
                        {loc.title}
                      </button>
                      <p className="text-xs text-[#6B544D] truncate mt-0.5">
                        {loc.description}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 tabular-nums">
                      <span className="text-sm sm:text-base font-bold text-[#6B1A1E]">
                        ₹{product.price.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[11px] text-[#76615A] whitespace-nowrap">
                        {t.savedWord} {formatSavedTime(createdAt)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

interface CartViewProps {
  items: HydratedCartItem[];
  products: Product[];
  confirmedHistory: ConfirmedOrderRecord[];
  orderError?: string | null;
  confirmingOrder?: boolean;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onConfirmOrder: () => Promise<void> | void;
  onProceedToCheckout: () => void;
  onContinueShopping: () => void;
  onOpenProduct: (product: Product) => void;
}

export function CartView({
  items,
  products,
  confirmedHistory,
  orderError,
  confirmingOrder = false,
  onUpdateQuantity,
  onConfirmOrder,
  onProceedToCheckout,
  onContinueShopping,
  onOpenProduct,
}: CartViewProps) {
  const { t, productCopy, formatSavedTime } = useLanguage();
  const subtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const shipping = calculateShipping(subtotal);
  const total = subtotal + shipping;
  const totalCartQty = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between bg-[#6B1A1E] text-white rounded-2xl px-5 py-3.5 shadow-xs">
        <div className="flex items-center gap-2.5">
          <ShoppingCart className="w-5 h-5" />
          <h1 className="text-lg font-semibold">{t.myCart}</h1>
        </div>
        <span className="text-xs font-medium text-[#F3D8A4] tabular-nums">
          {totalCartQty} {totalCartQty === 1 ? t.itemSingular : t.itemPlural}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E7DACB] p-10 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-[#F6EBDC] flex items-center justify-center mx-auto mb-4">
            <ShoppingBag className="w-7 h-7 text-[#6B1A1E]" />
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#1F1614]">
            {t.cartEmptyTitle}
          </h2>
          <p className="text-sm text-[#76615A] mt-2">
            {t.cartEmptyDesc}
          </p>
          <button
            type="button"
            onClick={onContinueShopping}
            className="mt-5 min-h-[46px] px-6 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
          >
            {t.browseCrafts}
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Cart Items */}
          <div className="lg:col-span-7 space-y-3">
            {items.map(({ product, quantity }) => {
              const loc = productCopy(product);
              return (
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
                      alt={loc.title}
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
                        {loc.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(product.id, 0)}
                        aria-label={`Remove ${loc.title}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#FDF2F2] text-[#8E2A2A] flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-[#76615A] mt-0.5 truncate tabular-nums">
                      {t.codeLabel}: {product.code} · {loc.artisan}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                      <span className="text-sm sm:text-base font-bold text-[#6B1A1E] tabular-nums">
                        ₹{product.price.toLocaleString('en-IN')}
                      </span>

                      <div className="inline-flex items-center rounded-xl border border-[#E2D5C6] bg-[#FCF9F5]">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(product.id, quantity - 1)}
                          aria-label={`Decrease ${loc.title}`}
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
                          aria-label={`Increase ${loc.title}`}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#1F1614] hover:bg-[#EFE4D6] rounded-r-xl transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Summary Card */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E7DACB] p-6 space-y-4">
            <h2 className="text-base font-bold text-[#1F1614]">{t.orderSummary}</h2>
            <div className="space-y-2.5 text-sm border-b border-[#EFE4D6] pb-4 tabular-nums">
              <div className="flex items-center justify-between text-[#5A423B]">
                <span>{t.subtotal}</span>
                <span className="font-semibold text-[#1F1614]">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#5A423B]">
                <span>{t.shipping}</span>
                <span className="font-semibold text-[#1F1614]">
                  {shipping === 0 ? t.free : `₹${shipping.toLocaleString('en-IN')}`}
                </span>
              </div>
              {subtotal < FREE_SHIPPING_THRESHOLD && (
                <p className="text-xs text-[#76615A]">
                  {t.freeShippingHintPrefix}
                  {(FREE_SHIPPING_THRESHOLD - subtotal).toLocaleString('en-IN')}{' '}
                  {t.freeShippingHintSuffix}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between text-lg font-bold tabular-nums">
              <span className="text-[#1F1614]">{t.total}</span>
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
                <span>{confirmingOrder ? t.checkingBalance : t.confirmOrder}</span>
              </button>

              <button
                type="button"
                onClick={onProceedToCheckout}
                className="w-full min-h-[44px] px-6 rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-[#5A423B] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>{t.proceedToCheckout}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmed Order History Section */}
      <section aria-label={t.confirmedOrderHistory} className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-bold text-[#1F1614]">
            {t.confirmedOrderHistory}
          </h2>
          <span className="text-xs text-[#76615A] tabular-nums">
            {confirmedHistory.length} {confirmedHistory.length === 1 ? t.orderSingular : t.orderPlural}
          </span>
        </div>

        {confirmedHistory.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E7DACB] p-6 text-center">
            <p className="text-sm font-semibold text-[#1F1614]">
              {t.noConfirmedOrdersTitle}
            </p>
            <p className="text-xs text-[#76615A] mt-1">
              {t.noConfirmedOrdersDesc}
            </p>
          </div>
        ) : (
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

              const isLoseEntry = entry.outcome === 'lose' || entry.commissionEarned < 0;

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
                        {entry.id} · {entry.packageTitle} ·{' '}
                        {isLoseEntry ? t.minusWord : `${entry.commissionPercent}%`}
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
                        {codesLine ? `${t.codeLabel}: ${codesLine} · ` : ''}{t.orderPriceLabel}: ₹{formatInr(entry.subtotal)}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1.5 shrink-0 tabular-nums">
                      <span
                        className={`text-sm sm:text-base font-bold ${
                          isLoseEntry ? 'text-[#9B1C1C]' : 'text-[#065F46]'
                        }`}
                      >
                        {isLoseEntry
                          ? `-₹${formatInr(Math.abs(entry.commissionEarned))}`
                          : `+₹${formatInr(entry.commissionEarned)}`}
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
        )}
      </section>
    </div>
  );
}

interface CommissionPackageModalProps {
  items: HydratedCartItem[];
  selectedPackageId: CommissionPackageId;
  confirming?: boolean;
  error?: string | null;
  onSelectPackage: (packageId: CommissionPackageId) => void;
  onConfirmPackage: () => Promise<void> | void;
  onClose: () => void;
}

export function CommissionPackageModal({
  items,
  selectedPackageId,
  confirming = false,
  error,
  onSelectPackage,
  onConfirmPackage,
  onClose,
}: CommissionPackageModalProps) {
  const { t, packageCopy } = useLanguage();
  const productSubtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="package-select-title"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-4"
    >
      <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto my-auto bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-7 shadow-xl space-y-5">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute top-4 right-4 min-w-[40px] min-h-[40px] rounded-full bg-[#F3E9DC] hover:bg-[#E7DACB] flex items-center justify-center text-[#1F1614] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="pr-10">
          <h2
            id="package-select-title"
            className="font-display text-2xl font-bold text-[#1F1614]"
          >
            {t.selectCommissionPackage}
          </h2>
          <p className="text-xs sm:text-sm text-[#76615A] mt-1">
            {t.choosePackageSubtitle}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] px-4 py-3 flex items-center justify-between text-xs sm:text-sm tabular-nums">
          <span className="text-[#5A423B] font-medium">{t.orderProductPrice}</span>
          <span className="font-bold text-[#1F1614]">
            ₹{formatInr(productSubtotal)}
          </span>
        </div>

        <div className="space-y-3" role="radiogroup" aria-label={t.selectCommissionPackage}>
          {COMMISSION_PACKAGES.map((pkg) => {
            const isSelected = pkg.id === selectedPackageId;
            const estimatedCommission = Math.round(productSubtotal * pkg.rate * 100) / 100;
            const locPkg = packageCopy(pkg);
            return (
              <button
                key={pkg.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onSelectPackage(pkg.id)}
                className={`w-full text-left rounded-2xl border p-4 transition-all flex items-center justify-between gap-3 ${
                  isSelected
                    ? 'border-[#6B1A1E] bg-[#6B1A1E]/[0.06] ring-2 ring-[#6B1A1E]/20'
                    : 'border-[#E7DACB] bg-white hover:border-[#CBB6A0] hover:bg-[#FCF9F5]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'border-[#6B1A1E] bg-[#6B1A1E]'
                        : 'border-[#CBB6A0] bg-white'
                    }`}
                  >
                    {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1F1614]">
                      {locPkg.title} · {pkg.percent}%
                    </p>
                    <p className="text-xs text-[#76615A] mt-0.5">
                      {locPkg.formulaLabel}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-sm font-bold text-[#065F46]">
                    +₹{formatInr(estimatedCommission)}
                  </p>
                  <p className="text-[11px] font-semibold text-[#6B1A1E]">
                    {pkg.percent}%
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-[#FDF2F2] border border-[#F2C6C6] px-4 py-3 text-sm font-semibold text-[#8A1C1C]"
          >
            {error}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={confirming}
            onClick={onConfirmPackage}
            className="w-full min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{confirming ? t.checkingBalance : t.confirmOrder}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] rounded-xl border border-[#E2D5C6] hover:bg-[#FAF4EC] text-xs font-semibold text-[#5A423B] transition-colors"
          >
            {t.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface OrderCountdownModalProps {
  items: HydratedCartItem[];
  commissionPackage: CommissionPackage;
  orderOutcomeMode?: OrderOutcomeMode;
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
  commissionPackage,
  orderOutcomeMode = 'win',
  onClose,
  onCompleteDone,
}: OrderCountdownModalProps) {
  const { t, packageCopy, productCopy } = useLanguage();
  const [secondsLeft, setSecondsLeft] = useState(30);
  const locPkg = packageCopy(commissionPackage);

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
  const totalCommission =
    Math.round(productSubtotal * commissionPackage.rate * 100) / 100;
  const progressPercent = Math.round(((30 - secondsLeft) / 30) * 100);
  const isComplete = secondsLeft === 0;
  const isLoseMode = orderOutcomeMode === 'lose';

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
          aria-label={t.close}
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
                {t.confirmingYourOrder}
              </h2>
              <p className="text-sm text-[#76615A] mt-1">
                {t.processingWithPackage} {locPkg.title} ({locPkg.formulaLabel})...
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
                {secondsLeft} {secondsLeft === 1 ? t.secondSingular : t.secondPlural} {t.remainingWord}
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
              <span>{t.orderProductPrice} ({locPkg.title})</span>
              <span className="font-bold text-[#1F1614] text-sm">
                ₹{formatInr(productSubtotal)}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl border border-[#E2D5C6] hover:bg-[#FAF4EC] text-xs font-semibold text-[#5A423B] transition-colors"
            >
              {t.cancel}
            </button>
          </div>
        ) : (
          <div className="text-center space-y-5 pt-2">
            {isLoseMode ? (
              <div className="w-14 h-14 rounded-2xl bg-[#FDF2F2] border border-[#F2C6C6] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-7 h-7 text-[#9B1C1C]" />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7 text-[#065F46]" />
              </div>
            )}

            <div>
              <h2
                id="order-countdown-title"
                className={`font-display text-2xl sm:text-3xl font-bold ${
                  isLoseMode ? 'text-[#9B1C1C]' : 'text-[#1F1614]'
                }`}
              >
                {isLoseMode ? t.orderDeductedTitle : t.orderConfirmedTitle}
              </h2>
              <p className="text-sm text-[#5A423B] mt-1">
                {t.countdownCompletePrefix} (<span className="font-mono tabular-nums">00:00</span>).{' '}
                {locPkg.title}
                {!isLoseMode ? ` (${commissionPackage.percent}%)` : ''}
              </p>
            </div>

            {/* Outcome Highlight Card */}
            {isLoseMode ? (
              <div className="rounded-2xl bg-[#9B1C1C] text-white p-5 space-y-1.5 tabular-nums">
                <p className="text-xs font-medium text-[#FECACA]">
                  {t.orderDeductedLabel}
                </p>
                <p className="text-4xl font-bold tracking-tight">
                  -₹{formatInr(productSubtotal)}
                </p>
                <p className="text-xs text-[#FEE2E2]">
                  ₹{formatInr(productSubtotal)} {t.deductedFromBalanceSuffix}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#6B1A1E] text-white p-5 space-y-1.5 tabular-nums">
                <p className="text-xs font-medium text-[#F3D8A4]">
                  {locPkg.title} · {commissionPackage.percent}% {t.commissionEarnedLabel}
                </p>
                <p className="text-4xl font-bold tracking-tight">
                  +₹{formatInr(totalCommission)}
                </p>
                <p className="text-xs text-[#F7E8D8]/85">
                  {commissionPackage.percent}% {t.ofWord} ₹{formatInr(productSubtotal)} {t.productPriceLower}
                </p>
              </div>
            )}

            {/* Per-Product Breakdown */}
            <div className="rounded-2xl bg-[#FAF4EC] border border-[#E7DACB] p-4 text-left space-y-2.5 max-h-48 overflow-y-auto">
              <p className="text-xs font-bold text-[#1F1614]">{t.productBreakdown}</p>
              {items.map(({ product, quantity }) => {
                const linePrice = product.price * quantity;
                const lineCommission =
                  Math.round(linePrice * commissionPackage.rate * 100) / 100;
                const loc = productCopy(product);
                return (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 text-xs border-t border-[#EFE4D6] pt-2 tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1F1614] truncate">
                        {loc.title} × {quantity}
                      </p>
                      <p className="text-[#76615A]">
                        {t.priceWord}: ₹{formatInr(linePrice)}
                      </p>
                    </div>
                    {isLoseMode ? (
                      <span className="font-bold text-[#9B1C1C] whitespace-nowrap shrink-0">
                        -₹{formatInr(linePrice)}
                      </span>
                    ) : (
                      <span className="font-bold text-[#065F46] whitespace-nowrap shrink-0">
                        +₹{formatInr(lineCommission)} ({commissionPackage.percent}%)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onCompleteDone}
              className="w-full min-h-[48px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
            >
              {t.confirmBtn}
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
    addressId?: string;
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
  const { t } = useLanguage();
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
        setError(t.notEnoughBalanceToast);
        onOrderErrorToast?.(t.notEnoughBalanceToast);
        return;
      }

      if (!activeAddress) {
        setError(t.addAddressBeforeOrderError);
        setEditingAddress(true);
        return;
      }

      await onPlaceOrder({
        shippingName: activeAddress.recipientName,
        shippingAddress: `${activeAddress.street}, ${activeAddress.city} - ${activeAddress.postalCode}`,
        paymentMethod,
        addressId: activeAddress.id,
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
          aria-label={t.goBack}
          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-semibold">{t.checkoutTitle}</h1>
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
                <h2 className="font-bold text-base text-[#1F1614]">{t.deliveryAddress}</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingAddress((prev) => !prev)}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#6B1A1E] hover:underline min-h-[36px] px-2"
              >
                <span>{editingAddress ? t.close : t.change}</span>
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
                    {t.phoneLabel}: {activeAddress.phone}
                  </p>
                )}
                {activeAddress.deliveryId && (
                  <p className="text-xs font-bold text-[#6B1A1E] mt-1 tabular-nums">
                    {t.deliveryIdLabel}: {activeAddress.deliveryId}
                  </p>
                )}
              </div>
            )}

            {editingAddress && (
              <div className="space-y-4 pt-2 border-t border-[#EFE4D6]">
                {addresses.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#76615A]">{t.savedAddresses}</p>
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
                        {addr.deliveryId && (
                          <p className="text-xs font-bold text-[#6B1A1E] mt-0.5 tabular-nums">
                            {t.deliveryIdLabel}: {addr.deliveryId}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSaveNewAddress} className="space-y-3">
                  <p className="text-xs font-semibold text-[#1F1614]">{t.addNewAddress}</p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder={t.recipientFullNamePlaceholder}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <input
                      type="text"
                      value={addressLabel}
                      onChange={(e) => setAddressLabel(e.target.value)}
                      placeholder={t.labelHomeStudioPlaceholder}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder={t.streetAddressPlaceholder}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                  />
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder={t.cityPlaceholder}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder={t.postalCodePlaceholder}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder={t.phoneNumberPlaceholder}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="min-h-[42px] px-5 rounded-xl bg-[#6B1A1E] text-white text-xs font-semibold hover:bg-[#541216] transition-colors"
                  >
                    {savingAddress ? t.saving : t.saveAndUseAddress}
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
                <h2 className="font-bold text-base text-[#1F1614]">{t.paymentMethod}</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingPayment((prev) => !prev)}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#6B1A1E] hover:underline min-h-[36px] px-2"
              >
                <span>{editingPayment ? t.done : t.change}</span>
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
          <h2 className="font-bold text-base text-[#1F1614]">{t.orderSummary}</h2>
          <div className="space-y-2.5 text-sm border-b border-[#EFE4D6] pb-4 tabular-nums">
            <div className="flex items-center justify-between text-[#5A423B]">
              <span>
                {totalCount} {totalCount === 1 ? t.itemWordCapSingular : t.itemWordCapPlural}
              </span>
              <span className="font-semibold text-[#1F1614]">
                ₹{subtotal.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#5A423B]">
              <span>{t.shipping}</span>
              <span className="font-semibold text-[#1F1614]">
                {shipping === 0 ? t.free : `₹${shipping.toLocaleString('en-IN')}`}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-lg font-bold tabular-nums">
            <span>{t.total}</span>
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
            {submitting ? t.placingOrder : t.placeOrder}
          </button>
        </div>
      </div>
    </div>
  );
}
