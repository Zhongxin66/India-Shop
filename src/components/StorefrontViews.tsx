import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Leaf,
  MapPin,
  Minus,
  Plus,
  Search,
  Share2,
  ShoppingCart,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  HERO_BANNER_SLIDES,
  PRODUCTS,
  type CategoryId,
  type Product,
} from '../shared/catalog';
import { useBranding } from '../lib/branding';
import { useLanguage } from '../lib/i18n';
import type { SelectedCategoryFilter, User } from '../types';
import { KalaKartLotusLogo, ProductMedia } from './ArtisanalArtwork';
import { LanguageSwitcher } from './LanguageSwitcher';

function formatReviewCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}k`;
  }
  return String(count);
}

interface HomeViewProps {
  products: Product[];
  user: User | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: SelectedCategoryFilter;
  onSelectCategory: (cat: SelectedCategoryFilter) => void;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onOpenProduct: (product: Product) => void;
  onOpenCategories: () => void;
  onAddToCart: (product: Product) => Promise<boolean> | boolean | void;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
}

export function HomeView({
  products,
  user,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  wishlistIds,
  onToggleWishlist,
  onOpenProduct,
  onOpenCategories,
  onAddToCart,
  unreadNotifications,
  onOpenNotifications,
  onOpenAuth,
  onOpenProfile,
}: HomeViewProps) {
  const { t, categoryLabel, heroSlideCopy, productCopy } = useLanguage();
  const { branding } = useBranding();
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const isFiltering = Boolean(searchQuery.trim()) || selectedCategory !== 'All';

  useEffect(() => {
    if (heroPaused || HERO_BANNER_SLIDES.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeroSlideIndex((prev) => (prev + 1) % HERO_BANNER_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [heroPaused]);

  const activeHeroSlide =
    HERO_BANNER_SLIDES[heroSlideIndex] ?? HERO_BANNER_SLIDES[0];
  const activeSlideText = heroSlideCopy(activeHeroSlide);

  const handlePrevHeroSlide = () => {
    setHeroSlideIndex(
      (prev) => (prev - 1 + HERO_BANNER_SLIDES.length) % HERO_BANNER_SLIDES.length
    );
  };

  const handleNextHeroSlide = () => {
    setHeroSlideIndex((prev) => (prev + 1) % HERO_BANNER_SLIDES.length);
  };

  const publicProducts = products.filter((p) => !p.wishlistOnly);

  const displayedProducts = publicProducts.filter((p) => {
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const loc = productCopy(p);
    const localizedCat = categoryLabel(p.category).toLowerCase();
    const matchesQuery =
      !q ||
      p.code.toLowerCase().includes(q) ||
      p.title.toLowerCase().includes(q) ||
      loc.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      localizedCat.includes(q) ||
      p.artisan.toLowerCase().includes(q) ||
      loc.artisan.toLowerCase().includes(q) ||
      p.origin.toLowerCase().includes(q) ||
      loc.origin.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });

  const featuredProducts = isFiltering
    ? displayedProducts
    : publicProducts.filter((p) => p.featured);

  return (
    <div className="space-y-6 sm:space-y-8 pb-8">
      {/* Storefront Hero Banner matching KalaKart Mockup */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#4D1216] text-white shadow-sm">
        <div className="grid lg:grid-cols-12 items-stretch min-h-[280px] lg:min-h-[380px]">
          <div className="relative z-10 lg:col-span-6 p-5 sm:p-8 lg:p-10 flex flex-col justify-between bg-gradient-to-br from-[#6B1A1E] via-[#541216] to-[#3A0C0F]/95">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <KalaKartLotusLogo className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white block leading-none truncate">
                      {branding.companyName}
                    </span>
                    <span className="text-[11px] sm:text-xs text-[#F3D8A4] block truncate">
                      {t.handmadeInIndia}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 md:hidden shrink-0">
                  <button
                    type="button"
                    onClick={user ? onOpenProfile : onOpenAuth}
                    className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white whitespace-nowrap transition-colors"
                  >
                    {user ? user.name.split(' ')[0] : t.signIn}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNotifications}
                    aria-label={t.notificationsTitle}
                    className="relative min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                  >
                    <Bell className="w-5 h-5 text-white" />
                    {unreadNotifications > 0 && (
                      <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[#E6A82E]" />
                    )}
                  </button>
                </div>
              </div>

              <LanguageSwitcher variant="hero" className="shrink-0" />
            </div>

            <div className="mt-5 sm:mt-8 lg:mt-10 max-w-md">
              <h1 className="font-display text-2xl min-[380px]:text-3xl sm:text-4xl lg:text-5xl font-semibold leading-[1.08] text-balance text-white">
                {t.heroTitle}
              </h1>
              <p className="mt-2.5 sm:mt-3 text-xs sm:text-base text-[#F7E8D8]/90 leading-relaxed">
                {t.heroSubtitle}
              </p>
              <div className="mt-5 sm:mt-6">
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('featured-collection');
                    el?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-2 min-h-[48px] px-7 py-2.5 rounded-full bg-[#6B1A1E] border border-[#E6A82E]/50 hover:bg-[#822227] text-white text-sm sm:text-base font-semibold transition-colors whitespace-nowrap shrink-0 shadow-sm"
                >
                  <span>{t.shopNow}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div
            role="region"
            aria-roledescription="carousel"
            aria-label={t.heroCarouselAria}
            onMouseEnter={() => setHeroPaused(true)}
            onMouseLeave={() => setHeroPaused(false)}
            onFocus={() => setHeroPaused(true)}
            onBlur={() => setHeroPaused(false)}
            className="relative lg:col-span-6 min-h-[240px] sm:min-h-[300px] lg:min-h-full bg-[#3A0C0F] overflow-hidden select-none"
          >
            {HERO_BANNER_SLIDES.map((slide, index) => {
              const isActive = index === heroSlideIndex;
              const slideText = heroSlideCopy(slide);
              return (
                <img
                  key={slide.id}
                  src={slide.image}
                  alt={slideText.alt}
                  referrerPolicy="no-referrer"
                  aria-hidden={!isActive}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                    isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
              );
            })}

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1F0709]/90 via-[#1F0709]/30 to-transparent lg:bg-gradient-to-r lg:from-[#3A0C0F]/65 lg:via-transparent lg:to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#180507]/90 via-[#180507]/50 to-transparent" />

            {/* Slide Controls */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevHeroSlide}
                aria-label={t.previousSlide}
                className="min-w-[40px] min-h-[40px] rounded-full bg-[#1F0709]/65 hover:bg-[#1F0709]/85 border border-white/20 text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6A82E]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextHeroSlide}
                aria-label={t.nextSlide}
                className="min-w-[40px] min-h-[40px] rounded-full bg-[#1F0709]/65 hover:bg-[#1F0709]/85 border border-white/20 text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6A82E]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Clean Unboxed Slide Caption & Indicators */}
            <div className="relative z-10 h-full min-h-[240px] sm:min-h-[300px] lg:min-h-full flex flex-col justify-end p-4 sm:p-6">
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0 max-w-md">
                  <p className="text-sm sm:text-base font-semibold text-[#F3D8A4] leading-snug">
                    {activeSlideText.title}
                  </p>
                  <p className="text-xs sm:text-sm text-[#F7E8D8]/95 mt-0.5 line-clamp-2 leading-relaxed">
                    {activeSlideText.caption}
                  </p>
                </div>

                <div
                  className="flex items-center gap-1.5 shrink-0 pb-0.5"
                  role="tablist"
                  aria-label={t.selectSlideAria}
                >
                  {HERO_BANNER_SLIDES.map((slide, index) => {
                    const active = index === heroSlideIndex;
                    const slideText = heroSlideCopy(slide);
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`${index + 1}: ${slideText.title}`}
                        onClick={() => setHeroSlideIndex(index)}
                        className="min-w-[24px] min-h-[32px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6A82E] rounded"
                      >
                        <span
                          className={`block h-1.5 rounded-full transition-all duration-300 ${
                            active
                              ? 'w-5 bg-[#E6A82E]'
                              : 'w-2 bg-white/50 hover:bg-white/80'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <section aria-label={t.searchPlaceholder}>
        <div className="relative">
          <Search className="w-5 h-5 text-[#76615A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full min-h-[48px] pl-12 pr-12 rounded-2xl bg-white border border-[#E7DACB] text-sm sm:text-base text-[#1F1614] placeholder:text-[#8E776E] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/20 focus:border-[#6B1A1E] shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={t.clearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#76615A] hover:text-[#1F1614] rounded-xl"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Shop by Category */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg sm:text-xl font-bold text-[#1F1614]">{t.shopByCategory}</h2>
          <button
            type="button"
            onClick={onOpenCategories}
            className="inline-flex items-center gap-1 min-h-[40px] px-3.5 rounded-xl border border-[#DFD0C0] bg-white hover:bg-[#FAF4EC] text-xs sm:text-sm font-semibold text-[#6B1A1E] transition-colors whitespace-nowrap shrink-0"
          >
            <span>{t.seeAll}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 min-[360px]:grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-4">
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category.id;
            const localizedCat = categoryLabel(category.id);
            return (
              <button
                key={category.id}
                type="button"
                onClick={() =>
                  onSelectCategory(active ? 'All' : category.id)
                }
                className={`group flex flex-col items-center text-center p-1.5 sm:p-2 rounded-2xl transition-colors ${
                  active
                    ? 'bg-[#6B1A1E]/10 ring-1 ring-[#6B1A1E]/35'
                    : 'hover:bg-[#F3E9DC]/80'
                }`}
              >
                <div
                  className={`w-14 h-14 sm:w-18 sm:h-18 lg:w-20 lg:h-20 rounded-full overflow-hidden border-2 transition-transform group-hover:-translate-y-0.5 ${
                    active ? 'border-[#6B1A1E]' : 'border-[#EADBC8]'
                  } bg-[#F5ECE2] shrink-0`}
                >
                  <ProductMedia
                    image={category.image}
                    svgKey={category.svgKey}
                    alt={localizedCat}
                    className="w-full h-full object-cover"
                  />
                </div>
                <span
                  className={`mt-1.5 sm:mt-2 text-[11px] sm:text-sm font-medium leading-tight line-clamp-1 ${
                    active ? 'text-[#6B1A1E] font-semibold' : 'text-[#2D211E]'
                  }`}
                >
                  {localizedCat}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured / Filtered Products */}
      <section id="featured-collection">
        <div className="flex items-center justify-between mb-4 gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[#1F1614] truncate">
              {selectedCategory !== 'All'
                ? `${categoryLabel(selectedCategory)} ${t.collectionSuffix}`
                : searchQuery.trim()
                  ? t.searchResults
                  : t.featuredProducts}
            </h2>
            {isFiltering && (
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('All');
                  onSearchChange('');
                }}
                className="min-h-[38px] px-3 rounded-xl border border-[#DFD0C0] bg-white hover:bg-[#FAF4EC] text-xs font-semibold text-[#6B1A1E] transition-colors whitespace-nowrap shrink-0"
              >
                {t.resetFilter}
              </button>
            )}
          </div>
          {!isFiltering && (
            <button
              type="button"
              onClick={onOpenCategories}
              className="inline-flex items-center gap-1 min-h-[40px] px-3.5 rounded-xl border border-[#DFD0C0] bg-white hover:bg-[#FAF4EC] text-xs sm:text-sm font-semibold text-[#6B1A1E] transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t.seeAll}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {featuredProducts.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E7DACB] p-10 text-center">
            <p className="font-display text-2xl font-semibold text-[#1F1614]">
              {t.noMatchingCrafts}
            </p>
            <p className="text-sm text-[#76615A] mt-1">
              {t.noMatchingCraftsSub}
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All');
                onSearchChange('');
              }}
              className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-[#6B1A1E] text-white text-sm font-semibold hover:bg-[#541216] transition-colors"
            >
              {t.showAllCrafts}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
            {featuredProducts.map((product) => {
              const isWishlisted = wishlistIds.includes(product.id);
              const loc = productCopy(product);
              return (
                <article
                  key={product.id}
                  className="group bg-white rounded-2xl border border-[#EAE0D3] overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative aspect-square bg-[#F5ECE2] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product)}
                      className="w-full h-full block text-left"
                      aria-label={loc.title}
                    >
                      <ProductMedia
                        image={product.image}
                        svgKey={product.svgKey}
                        alt={loc.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(product.id)}
                      aria-label={loc.title}
                      className="absolute top-2.5 right-2.5 min-w-[40px] min-h-[40px] rounded-full bg-white/90 hover:bg-white shadow-xs flex items-center justify-center transition-colors"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isWishlisted
                            ? 'fill-[#6B1A1E] text-[#6B1A1E]'
                            : 'text-[#5A423B]'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium text-[#8C746C] truncate tabular-nums">
                        {t.codeLabel}: {product.code} · {categoryLabel(product.category)} · {loc.origin}
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenProduct(product)}
                        className="mt-1 text-left font-semibold text-sm sm:text-base text-[#1F1614] hover:text-[#6B1A1E] transition-colors line-clamp-1"
                      >
                        {loc.title}
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                        <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                          <span className="text-base sm:text-lg font-bold text-[#1F1614]">
                            ₹{product.price.toLocaleString('en-IN')}
                          </span>
                          {product.originalPrice && (
                            <span className="text-xs text-[#8C746C] line-through">
                              ₹{product.originalPrice.toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-[#5A423B]">
                          <Star className="w-3.5 h-3.5 fill-[#E6A82E] text-[#E6A82E]" />
                          <span className="font-semibold text-[#1F1614]">
                            {product.rating}
                          </span>
                          <span className="text-[#8C746C]">
                            ({formatReviewCount(product.reviewCount)})
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          const added = await onAddToCart(product);
                          if (added === false) return;
                          setJustAddedId(product.id);
                          window.setTimeout(() => {
                            setJustAddedId((curr) => (curr === product.id ? null : curr));
                          }, 1400);
                        }}
                        aria-label={`${t.addToCart} ${loc.title}`}
                        className={`w-full min-h-[44px] px-4 rounded-xl text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 ${
                          justAddedId === product.id
                            ? 'bg-[#2D6A4F] hover:bg-[#23533D]'
                            : 'bg-[#6B1A1E] hover:bg-[#541216]'
                        }`}
                      >
                        {justAddedId === product.id ? (
                          <>
                            <Check className="w-4 h-4" />
                            <span>{t.addedToCart}</span>
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="w-4 h-4" />
                            <span>{t.addToCart}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Craftsmanship Heritage Banner */}
      <section className="rounded-3xl bg-[#F3E9DC] border border-[#E7DACB] p-6 sm:p-8 grid md:grid-cols-3 gap-6">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white border border-[#E7DACB] flex items-center justify-center shrink-0">
            <Heart className="w-5 h-5 text-[#6B1A1E]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1F1614]">{t.heritageHandmadeTitle}</h3>
            <p className="text-xs text-[#6B544D] mt-1 leading-relaxed">
              {t.heritageHandmadeDesc}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white border border-[#E7DACB] flex items-center justify-center shrink-0">
            <Leaf className="w-5 h-5 text-[#2D6A4F]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1F1614]">{t.heritageEcoTitle}</h3>
            <p className="text-xs text-[#6B544D] mt-1 leading-relaxed">
              {t.heritageEcoDesc}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white border border-[#E7DACB] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-[#B57B14]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1F1614]">{t.heritageArtisansTitle}</h3>
            <p className="text-xs text-[#6B544D] mt-1 leading-relaxed">
              {t.heritageArtisansDesc}
            </p>
          </div>
        </div>
      </section>

      {/* Company Detail */}
      <section className="rounded-3xl bg-white border border-[#E7DACB] p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-[#EFE4D6] pb-3.5">
          <div className="w-9 h-9 rounded-xl bg-[#FAF4EC] border border-[#E7DACB] flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4 text-[#6B1A1E]" />
          </div>
          <h2 className="text-base sm:text-lg font-bold text-[#1F1614]">
            Company Detail
          </h2>
        </div>

        <div className="grid md:grid-cols-2 gap-5 text-xs sm:text-sm text-[#4B3934] leading-relaxed">
          <div className="space-y-1.5">
            <p className="font-semibold text-[#1F1614]">Registered Entity</p>
            <p>
              Kalakart (kalakarts.com): Listed on Tracxn under Hawk Kreations Private
              Limited (incorporated June 8, 2021; CIN: U74999UP2021PTC147081),
              registered at 4/228 Vijayant Khand, Gomtinagar, Lucknow, Uttar Pradesh
              226010, India.
            </p>
          </div>

          <div className="space-y-1.5 md:border-l md:border-[#EFE4D6] md:pl-5">
            <div className="flex items-center gap-1.5 font-semibold text-[#1F1614]">
              <MapPin className="w-4 h-4 text-[#6B1A1E] shrink-0" />
              <span>Company Address</span>
            </div>
            <p>
              H2, 107, Lane No. 2, Sri Satyasai Enclave, Khandagiri, Bhubaneswar,
              Odisha 751002, India (also listed in filings as HIG-2/107, Satyasai
              Enclave near AMRI Hospital, Khandagiri, Khordha, 751030)
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

interface CategoriesViewProps {
  products: Product[];
  wishlistIds: string[];
  onBack: () => void;
  onToggleWishlist: (productId: string) => void;
  onOpenProduct: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number) => void;
}

export function CategoriesView({
  products,
  wishlistIds,
  onBack,
  onToggleWishlist,
  onOpenProduct,
  onAddToCart,
}: CategoriesViewProps) {
  const { t, categoryLabel, productCopy } = useLanguage();
  const [activeCategory, setActiveCategory] = useState<'All' | CategoryId>('All');
  const [filterText, setFilterText] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(products.map((p) => [p.id, 1]))
  );

  const handmadeCatalog = products.filter((p) => !p.wishlistOnly);

  const visibleProducts = handmadeCatalog.filter((product) => {
    const matchesCategory =
      activeCategory === 'All' || product.category === activeCategory;
    const q = filterText.trim().toLowerCase();
    const loc = productCopy(product);
    const localizedCat = categoryLabel(product.category).toLowerCase();
    const matchesSearch =
      !q ||
      product.code.toLowerCase().includes(q) ||
      product.title.toLowerCase().includes(q) ||
      loc.title.toLowerCase().includes(q) ||
      product.description.toLowerCase().includes(q) ||
      loc.description.toLowerCase().includes(q) ||
      product.origin.toLowerCase().includes(q) ||
      loc.origin.toLowerCase().includes(q) ||
      product.category.toLowerCase().includes(q) ||
      localizedCat.includes(q);
    return matchesCategory && matchesSearch;
  });

  function setProductQty(productId: string, nextValue: number) {
    const clamped = Math.max(1, Math.min(20, Number.isFinite(nextValue) ? nextValue : 1));
    setQuantities((prev) => ({ ...prev, [productId]: clamped }));
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between gap-2 sm:gap-4 bg-[#6B1A1E] text-white rounded-2xl px-3 sm:px-4 py-3 sm:py-3.5 shadow-xs">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.goBack}
          className="min-h-[44px] px-3 rounded-xl hover:bg-white/10 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.backBtn}</span>
        </button>
        <h1 className="text-base sm:text-lg font-semibold truncate">{t.indianHandmadeCollection}</h1>
        <span className="text-xs font-medium text-[#F3D8A4] pr-1 sm:pr-2 tabular-nums whitespace-nowrap shrink-0">
          {visibleProducts.length} {t.ofLabel} {handmadeCatalog.length}
        </span>
      </div>

      {/* Search + Category Filter Tabs */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#76615A] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={`${t.searchCollectionPlaceholderPrefix} ${handmadeCatalog.length} ${t.searchCollectionPlaceholderSuffix}`}
            className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-white border border-[#E7DACB] text-sm text-[#1F1614] focus:outline-none focus:ring-2 focus:ring-[#6B1A1E]/20"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveCategory('All')}
            className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeCategory === 'All'
                ? 'bg-[#6B1A1E] text-white'
                : 'bg-white border border-[#E7DACB] text-[#5A423B] hover:bg-[#F3E9DC]'
            }`}
          >
            {t.allLabel} ({handmadeCatalog.length})
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeCategory === cat.id
                  ? 'bg-[#6B1A1E] text-white'
                  : 'bg-white border border-[#E7DACB] text-[#5A423B] hover:bg-[#F3E9DC]'
              }`}
            >
              {categoryLabel(cat.id)}
            </button>
          ))}
        </div>
      </div>

      {/* Product Container Boxes */}
      {visibleProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E7DACB] p-10 text-center">
          <p className="font-display text-2xl font-semibold text-[#1F1614]">
            {t.noCraftsMatchFilter}
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('All');
              setFilterText('');
            }}
            className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#6B1A1E] text-white text-sm font-semibold hover:bg-[#541216] transition-colors"
          >
            {t.showAllLabel} {handmadeCatalog.length} {t.productsWord}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleProducts.map((product) => {
            const qty = quantities[product.id] ?? 1;
            const isWishlisted = wishlistIds.includes(product.id);
            const loc = productCopy(product);

            return (
              <article
                key={product.id}
                className="bg-white rounded-2xl border border-[#E7DACB] overflow-hidden flex flex-col shadow-xs"
              >
                <div className="relative aspect-[4/3] bg-[#F5ECE2] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onOpenProduct(product)}
                    className="w-full h-full block"
                    aria-label={loc.title}
                  >
                    <ProductMedia
                      image={product.image}
                      svgKey={product.svgKey}
                      alt={loc.title}
                      className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label={loc.title}
                    className="absolute top-3 right-3 min-w-[40px] min-h-[40px] rounded-full bg-white/95 hover:bg-white shadow-xs flex items-center justify-center transition-colors"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        isWishlisted
                          ? 'fill-[#6B1A1E] text-[#6B1A1E]'
                          : 'text-[#5A423B]'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[#76615A] tabular-nums">
                      {t.codeLabel}: {product.code} · {categoryLabel(product.category)} · {loc.origin}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product)}
                      className="text-left text-base sm:text-lg font-bold text-[#1F1614] hover:text-[#6B1A1E] transition-colors"
                    >
                      {loc.title}
                    </button>
                    <p className="text-xs sm:text-sm text-[#5A423B] leading-relaxed line-clamp-2">
                      {loc.description}
                    </p>
                    <p className="text-[11px] text-[#76615A] line-clamp-1">
                      {t.craftedBy} {loc.artisan} · {loc.dimensions}
                    </p>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-[#F0E6D9]">
                    <div className="flex items-center justify-between gap-2 tabular-nums">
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
                      <div className="flex items-center gap-1 text-xs text-[#5A423B]">
                        <Star className="w-3.5 h-3.5 fill-[#E6A82E] text-[#E6A82E]" />
                        <span className="font-semibold text-[#1F1614]">{product.rating}</span>
                        <span className="text-[#8C746C]">
                          ({formatReviewCount(product.reviewCount)})
                        </span>
                      </div>
                    </div>

                    {/* - / + quantity input and Add to Cart button */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="inline-flex items-center rounded-xl border border-[#DFD0C0] bg-[#FCF9F5]">
                        <button
                          type="button"
                          onClick={() => setProductQty(product.id, qty - 1)}
                          aria-label={`Decrease ${loc.title}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#1F1614] hover:bg-[#EFE4D6] rounded-l-xl transition-colors"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          aria-label={`${loc.title}`}
                          value={qty}
                          onChange={(e) =>
                            setProductQty(product.id, parseInt(e.target.value, 10) || 1)
                          }
                          className="w-11 min-h-[44px] text-center bg-transparent text-sm font-semibold text-[#1F1614] tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => setProductQty(product.id, qty + 1)}
                          aria-label={`Increase ${loc.title}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#1F1614] hover:bg-[#EFE4D6] rounded-r-xl transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAddToCart(product, qty)}
                        className="flex-1 min-w-[140px] min-h-[46px] px-4 rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <ShoppingCart className="w-4 h-4" />
                        <span>{t.addToCart}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ProductDetailViewProps {
  product: Product;
  allProducts: Product[];
  isWishlisted: boolean;
  onBack: () => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: Product, quantity: number) => Promise<boolean> | boolean | void;
  onOpenProduct: (product: Product) => void;
}

export function ProductDetailView({
  product,
  allProducts,
  isWishlisted,
  onBack,
  onToggleWishlist,
  onAddToCart,
  onOpenProduct,
}: ProductDetailViewProps) {
  const { t, categoryLabel, productCopy } = useLanguage();
  const [quantity, setQuantity] = useState(1);
  const [sharedNotice, setSharedNotice] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const loc = productCopy(product);

  useEffect(() => {
    setQuantity(1);
    setJustAdded(false);
  }, [product.id]);

  const related = allProducts.filter(
    (p) => p.id !== product.id && (p.category === product.category || p.featured)
  ).slice(0, 4);

  function handleShare() {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
    }
    setSharedNotice(true);
    setTimeout(() => setSharedNotice(false), 2000);
  }

  return (
    <div className="space-y-10 pb-10">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 bg-[#6B1A1E] text-white rounded-2xl px-3 sm:px-4 py-3 shadow-xs">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.goBack}
          className="min-h-[44px] px-3 rounded-xl hover:bg-white/10 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.backBtn}</span>
        </button>
        <span className="text-sm font-medium truncate px-2">{categoryLabel(product.category)}</span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onToggleWishlist(product.id)}
            aria-label={loc.title}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors"
          >
            <Heart
              className={`w-5 h-5 ${isWishlisted ? 'fill-[#E6A82E] text-[#E6A82E]' : 'text-white'}`}
            />
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label={t.shareBtn}
            className="min-h-[44px] px-3 rounded-xl hover:bg-white/10 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">{t.shareBtn}</span>
          </button>
        </div>
      </div>

      {sharedNotice && (
        <div className="rounded-xl bg-[#F3E9DC] border border-[#DFCBB5] px-4 py-2.5 text-sm text-[#6B1A1E] font-medium">
          {t.productLinkCopied}
        </div>
      )}

      {/* Contiguous Purchase Module */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E7DACB] overflow-hidden aspect-square">
          <ProductMedia
            image={product.image}
            svgKey={product.svgKey}
            alt={loc.title}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="lg:col-span-6 space-y-5 sm:space-y-6 bg-white rounded-3xl border border-[#E7DACB] p-5 sm:p-8">
          <div>
            <p className="text-xs font-medium text-[#76615A] tabular-nums">
              {t.codeLabel}: {product.code} · {loc.artisan} · {loc.origin}
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#1F1614] mt-1 text-balance">
              {loc.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-baseline gap-3 tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-[#6B1A1E]">
                ₹{product.price.toLocaleString('en-IN')}
              </span>
              {product.originalPrice && (
                <span className="text-base text-[#8C746C] line-through">
                  ₹{product.originalPrice.toLocaleString('en-IN')}
                </span>
              )}
              {product.discountLabel && (
                <span className="text-xs font-semibold text-[#B45309] bg-[#FDE8C8] px-2.5 py-1 rounded-md">
                  {product.discountLabel}
                </span>
              )}
            </div>

            <div className="mt-3 flex items-center gap-1.5 text-sm text-[#5A423B] tabular-nums">
              <Star className="w-4 h-4 fill-[#E6A82E] text-[#E6A82E]" />
              <span className="font-semibold text-[#1F1614]">{product.rating}</span>
              <span className="text-[#76615A]">
                ({product.reviewCount.toLocaleString('en-IN')} {t.reviewsWord})
              </span>
            </div>
          </div>

          <p className="text-sm sm:text-base text-[#4B3934] leading-relaxed">
            {loc.description}
          </p>

          <dl className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-[#EFE4D6] text-xs sm:text-sm">
            <div>
              <dt className="font-semibold text-[#1F1614]">{t.materials}</dt>
              <dd className="text-[#6B544D] mt-0.5">{loc.materials}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[#1F1614]">{t.dimensions}</dt>
              <dd className="text-[#6B544D] mt-0.5 tabular-nums">{loc.dimensions}</dd>
            </div>
          </dl>

          {/* Quantity + Add to Cart */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <div className="inline-flex items-center rounded-xl border border-[#DFD0C0] bg-[#FCF9F5] p-1">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="min-w-[44px] min-h-[44px] rounded-lg hover:bg-[#EFE4D6] flex items-center justify-center text-[#1F1614] transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-10 text-center font-semibold text-sm tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                aria-label="Increase quantity"
                className="min-w-[44px] min-h-[44px] rounded-lg hover:bg-[#EFE4D6] flex items-center justify-center text-[#1F1614] transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                const added = await onAddToCart(product, quantity);
                if (added === false) return;
                setJustAdded(true);
                window.setTimeout(() => setJustAdded(false), 1600);
              }}
              className={`flex-1 min-w-[160px] min-h-[52px] px-7 rounded-xl text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors shadow-xs ${
                justAdded
                  ? 'bg-[#2D6A4F] hover:bg-[#23533D]'
                  : 'bg-[#6B1A1E] hover:bg-[#541216]'
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>{t.addedToCart}</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-4 h-4" />
                  <span>{t.addToCart}</span>
                </>
              )}
            </button>
          </div>

          {/* 3 Artisan Promise Tiles */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-4 border-t border-[#EFE4D6]">
            <div className="rounded-2xl bg-[#F8F1E8] p-2.5 sm:p-3 text-center flex flex-col items-center">
              <Heart className="w-5 h-5 text-[#6B1A1E] mb-1.5" />
              <span className="text-[11px] sm:text-xs font-medium text-[#2D211E] leading-tight">
                {t.heritageHandmadeTitle}
              </span>
            </div>
            <div className="rounded-2xl bg-[#F8F1E8] p-2.5 sm:p-3 text-center flex flex-col items-center">
              <Leaf className="w-5 h-5 text-[#2D6A4F] mb-1.5" />
              <span className="text-[11px] sm:text-xs font-medium text-[#2D211E] leading-tight">
                {t.ecoFriendlyShort}
              </span>
            </div>
            <div className="rounded-2xl bg-[#F8F1E8] p-2.5 sm:p-3 text-center flex flex-col items-center">
              <Users className="w-5 h-5 text-[#B57B14] mb-1.5" />
              <span className="text-[11px] sm:text-xs font-medium text-[#2D211E] leading-tight">
                {t.heritageArtisansTitle}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Related Crafts */}
      {related.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-[#1F1614] mb-4">{t.moreArtisanCreations}</h2>
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {related.map((item) => {
              const itemLoc = productCopy(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenProduct(item)}
                  className="bg-white rounded-2xl border border-[#EAE0D3] overflow-hidden text-left hover:-translate-y-0.5 hover:shadow-md transition-all"
                >
                  <div className="aspect-square bg-[#F5ECE2]">
                    <ProductMedia
                      image={item.image}
                      svgKey={item.svgKey}
                      alt={itemLoc.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3">
                    <h3 className="text-sm font-semibold text-[#1F1614] truncate">{itemLoc.title}</h3>
                    <p className="text-sm font-bold text-[#6B1A1E] mt-1 tabular-nums">
                      ₹{item.price.toLocaleString('en-IN')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
