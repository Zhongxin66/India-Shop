import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { CategoryId, HeroSlide, Product } from '../shared/catalog';
import type { CommissionPackage } from '../shared/commission';

export type AppLanguage = 'en' | 'hi';

const LANGUAGE_STORAGE_KEY = 'kalakart_language';

function readStoredLanguage(): AppLanguage {
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return raw === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

const CATEGORY_HI: Record<CategoryId, string> = {
  Textiles: 'वस्त्र',
  Pottery: 'मिट्टी के बर्तन',
  Jewelry: 'आभूषण',
  'Home Décor': 'गृह सज्जा',
  'Wooden Crafts': 'लकड़ी की शिल्प',
  Paintings: 'चित्रकला',
  'Handmade Bags': 'हस्तनिर्मित बैग',
  Others: 'अन्य',
};

const HERO_SLIDES_HI: Record<
  string,
  { title: string; caption: string; alt: string }
> = {
  'artisan-loom': {
    title: 'हैंडलूम और वस्त्र निर्माण',
    caption: 'हाथ से कते सूती धागे, ब्लॉक प्रिंट और कच्छ कढ़ाई तैयार करते कारीगर',
    alt: 'धूप से रोशन कार्यशाला में सूती धागे, ब्लॉक-प्रिंट कपड़े और कढ़ाई वाले कुशन तैयार करते भारतीय कारीगर',
  },
  'artisan-pottery': {
    title: 'टेराकोटा और मिट्टी शिल्प',
    caption: 'चाक पर मिट्टी के बर्तन गढ़ते और जयपुर के फूलों वाले फूलदान रंगते कुशल कुम्हार',
    alt: 'खुली कार्यशाला में चाक पर टेराकोटा के बर्तन बनाते और सिरेमिक फूलदान पर हाथ से चित्रकारी करते भारतीय शिल्पकार',
  },
  'artisan-brass': {
    title: 'पीतल और लकड़ी जड़ाई कार्यशाला',
    caption: 'नक्काशीदार पीतल की लालटेन और हाथ से तराशी गई लकड़ी की जड़ाई तैयार करते शिल्पी',
    alt: 'कार्यशाला में पीतल की लालटेन और लकड़ी पर हाथी की नक्काशी तैयार करते भारतीय धातु और काष्ठ कारीगर',
  },
  'heritage-collection': {
    title: 'भारत के हस्तनिर्मित खज़ाने',
    caption: 'राजस्थानी हस्त-चित्रित सिरेमिक और पारंपरिक पीतल शिल्प संग्रह',
    alt: 'नक्काशीदार लकड़ी की मेज पर सजे हस्त-चित्रित राजस्थानी सिरेमिक फूलदान और पीतल के बर्तन',
  },
};

const PRODUCTS_HI: Record<
  string,
  {
    title: string;
    description: string;
    materials: string;
    dimensions: string;
    artisan: string;
    origin: string;
  }
> = {
  'embroidered-cushion': {
    title: 'कशीदाकारी कुशन',
    description:
      'भारतीय कारीगरों द्वारा प्रेम से निर्मित, यह जीवंत कढ़ाई वाला कुशन पारंपरिक कच्छ कशीदाकारी और हाथ से टंके शीशों के साथ आपके घर को पारंपरिक सुंदरता देता है।',
    materials: '100% हाथ से कता जैविक सूती कपड़ा, प्राकृतिक रंगाई वाले रेशमी धागे, कांच के शीशे',
    dimensions: '40 सेमी × 40 सेमी (16" × 16")',
    artisan: 'कच्छ महिला कला संघ',
    origin: 'भुज, गुजरात',
  },
  'brass-elephant': {
    title: 'पीतल का हाथी',
    description:
      'तीसरी पीढ़ी के राजस्थानी धातु शिल्पियों द्वारा ढाला और तराशा गया यह पारंपरिक पीतल का हाथी बारीक फूलों की नक्काशी और प्राचीन चमक दर्शाता है।',
    materials: 'ठोस पुनर्चक्रित बेल-मेटल पीतल, हाथ से उकेरी गई नक्काशी',
    dimensions: '18 सेमी लंबाई × 14 सेमी ऊंचाई',
    artisan: 'जयपुर हेरिटेज मेटल गिल्ड',
    origin: 'जयपुर, राजस्थान',
  },
  'terracotta-matka': {
    title: 'टेराकोटा लोक मटका',
    description:
      'नदी किनारे की खनिज युक्त मिट्टी से चाक पर गढ़ा गया और पारंपरिक भट्ठी में पकाने से पहले हाथ से उकेरा गया। सजावट या प्राकृतिक जल पात्र के लिए उपयुक्त।',
    materials: 'शुद्ध प्राकृतिक टेराकोटा मिट्टी, हाथ से उकेरी गई लोक पट्टियाँ',
    dimensions: '22 सेमी व्यास × 24 सेमी ऊंचाई',
    artisan: 'मोलेला क्ले कोऑपरेटिव',
    origin: 'उदयपुर, राजस्थान',
  },
  'kundan-jhumka': {
    title: 'कुंदन मीनाकारी झुमका',
    description:
      'गहरे लाल मीनाकारी काम, कुंदन पत्थरों और मोतियों की झालर से सजा हल्का और आकर्षक उत्सव झुमका।',
    materials: 'सोने की परत चढ़ा पीतल, हस्त-चित्रित मीनाकारी, मोती की लड़ियाँ',
    dimensions: '5.5 सेमी लंबाई',
    artisan: 'जौहरी बाजार एटेलियर',
    origin: 'जयपुर, राजस्थान',
  },
  'mughal-brass-lantern': {
    title: 'मुगल जाली पीतल लालटेन',
    description:
      'बारीक छेनी से हाथ द्वारा तराशी गई जाली जो दीवारों पर सुंदर ज्यामितीय परछाइयाँ बनाती है। टी-लाइट या मोमबत्ती के लिए हिंज दरवाजे सहित।',
    materials: 'हाथ से तराशी गई पीतल की चादर और पारदर्शी कांच के पैनल',
    dimensions: '14 सेमी चौड़ाई × 30 सेमी ऊंचाई',
    artisan: 'मुरादाबाद मेटलक्राफ्ट कलेक्टिव',
    origin: 'मुरादाबाद, उत्तर प्रदेश',
  },
  'jaipur-painted-vase': {
    title: 'राजस्थानी फूलों वाला मिट्टी का फूलदान',
    description:
      'प्राकृतिक खनिज रंगों से वनस्पति आकृतियों और पारंपरिक मोर किनारों की हस्त-चित्रकारी, चमकदार सिरेमिक ग्लेज़ के साथ।',
    materials: 'प्राकृतिक खनिज रंगों से सजी क्वार्ट्ज़ स्टोनवेयर मिट्टी',
    dimensions: '16 सेमी व्यास × 28 सेमी ऊंचाई',
    artisan: 'नीरजा आर्टिज़न स्टूडियो',
    origin: 'जयपुर, राजस्थान',
  },
  'madhubani-painting': {
    title: 'मधुबनी जीवन वृक्ष चित्रकला',
    description:
      'बांस की कलम और प्राकृतिक रंगों से हस्तनिर्मित सूती कागज़ पर बनाई गई मूल मिथिला लोक चित्रकला, सागौन की लकड़ी के फ्रेम में।',
    materials: 'हस्तनिर्मित लोकता कागज़, प्राकृतिक नील, हल्दी और गेरू रंग',
    dimensions: '30 सेमी × 40 सेमी फ्रेम सहित',
    artisan: 'मिथिला लोक कलेक्टिव',
    origin: 'मधुबनी, बिहार',
  },
  'ajrakh-tote-bag': {
    title: 'अजरख ब्लॉक-प्रिंट टोट बैग',
    description:
      'पारंपरिक ज्यामितीय सितारों के ब्लॉक प्रिंट, क्विल्टेड कॉटन लाइनिंग और गुंथे हुए हैंडल वाला मजबूत कैनवास टोट बैग।',
    materials: 'भारी हैंडलूम कैनवास, मजीठ और नील के प्राकृतिक रंग',
    dimensions: '38 सेमी × 34 सेमी × 12 सेमी',
    artisan: 'धमड़का क्राफ्ट गिल्ड',
    origin: 'कच्छ, गुजरात',
  },
  'mandala-copper-plate': {
    title: 'मंडला हस्त-निर्मित तांबे की थाली',
    description:
      'यूनेस्को मान्यता प्राप्त ठठेरा शिल्पियों द्वारा हाथ से हथौड़े से गढ़ी गई तांबे और मीनाकारी की सजावटी दीवार थाली।',
    materials: 'लाख की परत के साथ शुद्ध हस्त-निर्मित तांबा',
    dimensions: '30 सेमी व्यास',
    artisan: 'ठठेरा क्राफ्ट गिल्ड',
    origin: 'जंडियाला गुरु, पंजाब',
  },
};

const COMMISSION_HI: Record<
  CommissionPackage['id'],
  { title: string; formulaLabel: string }
> = {
  pkg1: { title: 'पैकेज 1', formulaLabel: '40% कमीशन' },
  pkg2: { title: 'पैकेज 2', formulaLabel: '50% कमीशन' },
  pkg3: { title: 'पैकेज 3', formulaLabel: '70% कमीशन' },
};

const ORDER_STATUS_HI: Record<string, string> = {
  'Order Placed': 'ऑर्डर दर्ज हुआ',
  Packed: 'पैक किया गया',
  Shipped: 'भेज दिया गया',
  Delivered: 'डिलीवर हो गया',
};

export interface StorefrontCopy {
  // Language Switcher
  languageLabel: string;
  // Nav & Footer
  navHome: string;
  navCategories: string;
  navWishlist: string;
  navCart: string;
  navProfile: string;
  signIn: string;
  notificationsTitle: string;
  notificationsSignInPrompt: string;
  notificationsEmpty: string;
  footerTagline: string;
  aboutUs: string;
  trackingDelivery: string;
  footerCopyright: string;
  // HomeView Hero
  handmadeInIndia: string;
  heroTitle: string;
  heroSubtitle: string;
  shopNow: string;
  heroCarouselAria: string;
  previousSlide: string;
  nextSlide: string;
  selectSlideAria: string;
  // Search & Catalog
  searchPlaceholder: string;
  clearSearch: string;
  shopByCategory: string;
  seeAll: string;
  featuredProducts: string;
  searchResults: string;
  collectionSuffix: string;
  resetFilter: string;
  noMatchingCrafts: string;
  noMatchingCraftsSub: string;
  showAllCrafts: string;
  codeLabel: string;
  add: string;
  added: string;
  // Heritage Banner
  heritageHandmadeTitle: string;
  heritageHandmadeDesc: string;
  heritageEcoTitle: string;
  heritageEcoDesc: string;
  heritageArtisansTitle: string;
  heritageArtisansDesc: string;
  // CategoriesView
  indianHandmadeCollection: string;
  ofLabel: string;
  searchCollectionPlaceholderPrefix: string;
  searchCollectionPlaceholderSuffix: string;
  allLabel: string;
  noCraftsMatchFilter: string;
  showAllLabel: string;
  productsWord: string;
  craftedBy: string;
  addToCart: string;
  // ProductDetailView
  goBack: string;
  backBtn: string;
  shareBtn: string;
  removeBtn: string;
  deleteBtn: string;
  saveToWishlistBtn: string;
  confirmAndCompleteBtn: string;
  viewProductBtn: string;
  productLinkCopied: string;
  reviewsWord: string;
  materials: string;
  dimensions: string;
  addedToCart: string;
  ecoFriendlyShort: string;
  moreArtisanCreations: string;
  // WishlistView
  wishlistHistory: string;
  itemSingular: string;
  itemPlural: string;
  entrySingular: string;
  entryPlural: string;
  wishlistSearchPlaceholder: string;
  searchBtn: string;
  productSearchResult: string;
  clearSearchBtn: string;
  noProductsFoundFor: string;
  wishlistSearchTip: string;
  artisanLabel: string;
  materialsLabel: string;
  sizeLabel: string;
  saveBtn: string;
  savedWishlistHistory: string;
  noWishlistYet: string;
  noWishlistYetDesc: string;
  exploreHandcrafts: string;
  savedWord: string;
  savedRecently: string;
  // CartView
  myCart: string;
  cartEmptyTitle: string;
  cartEmptyDesc: string;
  browseCrafts: string;
  orderSummary: string;
  subtotal: string;
  shipping: string;
  free: string;
  freeShippingHintPrefix: string;
  freeShippingHintSuffix: string;
  total: string;
  checkingBalance: string;
  confirmOrder: string;
  proceedToCheckout: string;
  confirmedOrderHistory: string;
  orderSingular: string;
  orderPlural: string;
  noConfirmedOrdersTitle: string;
  noConfirmedOrdersDesc: string;
  orderPriceLabel: string;
  confirmedWord: string;
  // Commission Package Modal
  selectCommissionPackage: string;
  choosePackageSubtitle: string;
  orderProductPrice: string;
  cancel: string;
  // Countdown Modal
  confirmingYourOrder: string;
  processingWithPackage: string;
  secondSingular: string;
  secondPlural: string;
  remainingWord: string;
  orderConfirmedTitle: string;
  countdownCompletePrefix: string;
  commissionEarnedLabel: string;
  ofWord: string;
  productPriceLower: string;
  productBreakdown: string;
  priceWord: string;
  confirmBtn: string;
  // CheckoutView
  checkoutTitle: string;
  deliveryAddress: string;
  close: string;
  change: string;
  done: string;
  phoneLabel: string;
  savedAddresses: string;
  addNewAddress: string;
  recipientFullNamePlaceholder: string;
  labelHomeStudioPlaceholder: string;
  streetAddressPlaceholder: string;
  cityPlaceholder: string;
  postalCodePlaceholder: string;
  phoneNumberPlaceholder: string;
  saving: string;
  saveAndUseAddress: string;
  paymentMethod: string;
  itemWordCapSingular: string;
  itemWordCapPlural: string;
  placingOrder: string;
  placeOrder: string;
  addAddressBeforeOrderError: string;
  // TrackOrderView & ProfileView
  trackOrderTitle: string;
  expectedDelivery: string;
  orderWord: string;
  trackingWord: string;
  hideCourierDetails: string;
  trackWithCourier: string;
  updating: string;
  simulateNextMilestone: string;
  shipmentSummary: string;
  deliveringTo: string;
  paymentLabel: string;
  totalPaid: string;
  myProfile: string;
  editProfile: string;
  myOrders: string;
  myAddresses: string;
  aboutKalakart: string;
  noPhoneAdded: string;
  vipLabel: string;
  creditScoreLabel: string;
  balanceLabel: string;
  myWishlist: string;
  signOut: string;
  displayName: string;
  emailGoogleAccount: string;
  phoneNumber: string;
  optionalTag: string;
  saveChanges: string;
  profileUpdatedMsg: string;
  invalidPhoneMsg: string;
  noOrdersYetTitle: string;
  noOrdersYetDesc: string;
  expectedLabel: string;
  defaultBadge: string;
  setDefault: string;
  addDeliveryAddress: string;
  recipientNamePlaceholder: string;
  labelHomeOfficePlaceholder: string;
  streetPlaceholder: string;
  cityShortPlaceholder: string;
  postalShortPlaceholder: string;
  phoneShortPlaceholder: string;
  adding: string;
  addAddressBtn: string;
  trackingDeliverySubtitle: string;
  deliveryIdLabel: string;
  deliveryIdPlaceholder: string;
  searchingDelivery: string;
  deliveryNotFoundMsg: string;
  deliveryRoutePhotoTitle: string;
  deliveryCheckpointLabel: string;
  deliveryOriginLabel: string;
  deliveryRecipientLabel: string;
  deliveryAddressLabel: string;
  deliveryCourierLabel: string;
  deliveryUpdatedLabel: string;
  deliveryPhotoPendingMsg: string;
  downloadDeliveryPhoto: string;
  recentDeliveryCheckpoints: string;
  yourOrderTrackingCodes: string;
  savedDeliveryIdsLabel: string;
  trackThisDeliveryBtn: string;
  traceMyDelivery: string;
  deliveryProgressTitle: string;
  stageStartDelivery: string;
  stageTenPercent: string;
  stageMiddleWay: string;
  stageArriveDoorstep: string;
  loadingTrackingMsg: string;
  noTrackingUpdatesYet: string;
  refreshDeliveryStatus: string;
  boundAddressDeliveryMsg: string;
  aboutTagline: string;
  aboutDescription: string;
  // Withdrawal
  withdrawalMenuTitle: string;
  withdrawalTitle: string;
  withdrawalSubtitle: string;
  bankNameLabel: string;
  bankNamePlaceholder: string;
  accountHolderNameLabel: string;
  accountHolderNamePlaceholder: string;
  accountNumberLabel: string;
  accountNumberPlaceholder: string;
  ifscLabel: string;
  ifscPlaceholder: string;
  withdrawalCodeLabel: string;
  withdrawalCodePlaceholder: string;
  withdrawalCodeRequiredHint: string;
  withdrawalBtn: string;
  submittingWithdrawal: string;
  withdrawalSuccessMessage: string;
  withdrawalHistoryTitle: string;
  noWithdrawalsYet: string;
  withdrawalStatusPending: string;
  withdrawalStatusApproved: string;
  withdrawalStatusRejected: string;
  availableBalanceLabel: string;
  // AuthPanel
  signInTitle: string;
  registerTitle: string;
  signInSubtitle: string;
  registerSubtitle: string;
  registerTab: string;
  connectingGoogle: string;
  registerWithGoogle: string;
  continueWithGoogle: string;
  orUseMobileNumber: string;
  fullNameLabel: string;
  fullNamePlaceholder: string;
  mobileHint: string;
  passwordLabel: string;
  passwordPlaceholderRegister: string;
  passwordPlaceholderLogin: string;
  invitationCodeLabel: string;
  invitationCodePlaceholder: string;
  invitationCodeHint: string;
  signingIn: string;
  creatingAccount: string;
  createAccountBtn: string;
  continueAsGuest: string;
  // Frozen & Toasts
  accountFrozenTitle: string;
  restrictedByAdmin: string;
  accountFrozenDesc: string;
  okBtn: string;
  accountActiveToast: string;
  signedOutToast: string;
  savedToWishlistToast: string;
  removedFromWishlistToast: string;
  addedToWishlistToast: string;
  notEnoughBalanceToast: string;
  deliveryAddressSavedToast: string;
  defaultAddressUpdatedToast: string;
  addressRemovedToast: string;
  profileSavedToast: string;
}

const EN_COPY: StorefrontCopy = {
  languageLabel: 'Language',
  navHome: 'Home',
  navCategories: 'Categories',
  navWishlist: 'Wishlist',
  navCart: 'Cart',
  navProfile: 'Profile',
  signIn: 'Sign In',
  notificationsTitle: 'Notifications',
  notificationsSignInPrompt:
    'Sign in to view notifications for completed orders, deposits, and withdrawal payments.',
  notificationsEmpty: 'No notifications yet.',
  footerTagline: 'Handmade in India · Tradition in Your Hands',
  aboutUs: 'About Us',
  trackingDelivery: 'Tracking Delivery',
  footerCopyright: '© 2026 KalaKart Artisan Guilds',
  handmadeInIndia: 'Handmade in India',
  heroTitle: "Discover India's Handmade Treasures",
  heroSubtitle:
    'Heirloom textiles, etched terracotta, Jaipur brassware, and folk art crafted directly by regional artisan collectives.',
  shopNow: 'Shop Now',
  heroCarouselAria: 'Indian handmade products and artisan workshop showcase',
  previousSlide: 'Previous slide',
  nextSlide: 'Next slide',
  selectSlideAria: 'Select workshop slide',
  searchPlaceholder: 'Search handmade products by name, code (KK-101), or region...',
  clearSearch: 'Clear search',
  shopByCategory: 'Shop by Category',
  seeAll: 'View All',
  featuredProducts: 'Featured Products',
  searchResults: 'Search Results',
  collectionSuffix: 'Collection',
  resetFilter: 'Reset Filter',
  noMatchingCrafts: 'No matching crafts found',
  noMatchingCraftsSub:
    'Try clearing your search or exploring another artisan category.',
  showAllCrafts: 'Show All Crafts',
  codeLabel: 'Code',
  add: 'Add',
  added: 'Added',
  heritageHandmadeTitle: 'Handmade with Love',
  heritageHandmadeDesc:
    'Every piece carries authentic hand-finishing from master workshops across India.',
  heritageEcoTitle: 'Eco-Friendly Materials',
  heritageEcoDesc:
    'Natural mineral pigments, handspun organic cotton, and reclaimed bell-metal brass.',
  heritageArtisansTitle: 'Supports Artisans',
  heritageArtisansDesc:
    'Fair-trade guild partnerships sustaining generational craft communities.',
  indianHandmadeCollection: 'Indian Handmade Collection',
  ofLabel: 'of',
  searchCollectionPlaceholderPrefix: 'Search',
  searchCollectionPlaceholderSuffix: 'handmade Indian products by name or code...',
  allLabel: 'All',
  noCraftsMatchFilter: 'No crafts match your filter',
  showAllLabel: 'Show All',
  productsWord: 'Products',
  craftedBy: 'Crafted by',
  addToCart: 'Add to Cart',
  goBack: 'Go back',
  backBtn: 'Back',
  shareBtn: 'Share',
  removeBtn: 'Remove',
  deleteBtn: 'Delete',
  saveToWishlistBtn: 'Save to Wishlist',
  confirmAndCompleteBtn: 'Done & Claim Commission',
  viewProductBtn: 'View Product',
  productLinkCopied: 'Product link copied to clipboard.',
  reviewsWord: 'reviews',
  materials: 'Materials',
  dimensions: 'Dimensions',
  addedToCart: 'Added to Cart',
  ecoFriendlyShort: 'Eco-Friendly',
  moreArtisanCreations: 'More Artisan Creations',
  wishlistHistory: 'Wishlist History',
  itemSingular: 'item',
  itemPlural: 'items',
  entrySingular: 'entry',
  entryPlural: 'entries',
  wishlistSearchPlaceholder: 'Enter product code (e.g. KK-101)...',
  searchBtn: 'Search',
  productSearchResult: 'Product Search Result',
  clearSearchBtn: 'Clear Search',
  noProductsFoundFor: 'No products found for',
  wishlistSearchTip: 'Enter a valid product code (e.g., KK-101) and click Search.',
  artisanLabel: 'Artisan',
  materialsLabel: 'Materials',
  sizeLabel: 'Size',
  saveBtn: 'Save',
  savedWishlistHistory: 'Saved Wishlist History',
  noWishlistYet: 'No wishlist history yet',
  noWishlistYetDesc:
    'Search above or tap the heart icon on any handmade product to add it to your wishlist history.',
  exploreHandcrafts: 'Explore Handcrafts',
  savedWord: 'Saved',
  savedRecently: 'Saved recently',
  myCart: 'My Cart',
  cartEmptyTitle: 'Your cart is empty',
  cartEmptyDesc:
    'Add handloom cushions, brassware, or terracotta pieces to get started.',
  browseCrafts: 'Browse Crafts',
  orderSummary: 'Order Summary',
  subtotal: 'Subtotal',
  shipping: 'Shipping',
  free: 'Free',
  freeShippingHintPrefix: 'Add ₹',
  freeShippingHintSuffix: 'more for complimentary shipping.',
  total: 'Total',
  checkingBalance: 'Checking Balance...',
  confirmOrder: 'Confirm Order',
  proceedToCheckout: 'Proceed to Address & Payment',
  confirmedOrderHistory: 'Confirmed Order History',
  orderSingular: 'order',
  orderPlural: 'orders',
  noConfirmedOrdersTitle: 'No confirmed orders yet',
  noConfirmedOrdersDesc:
    'After you confirm an order, your completed order and earned commission will appear here.',
  orderPriceLabel: 'Order Price',
  confirmedWord: 'Confirmed',
  selectCommissionPackage: 'Select Commission Package',
  choosePackageSubtitle:
    'Choose one package below before confirming your order.',
  orderProductPrice: 'Order Product Price',
  cancel: 'Cancel',
  confirmingYourOrder: 'Confirming Your Order',
  processingWithPackage: 'Processing your handmade items with',
  secondSingular: 'second',
  secondPlural: 'seconds',
  remainingWord: 'remaining',
  orderConfirmedTitle: 'Order Confirmed',
  countdownCompletePrefix: 'Countdown complete',
  commissionEarnedLabel: 'Commission Earned',
  ofWord: 'of',
  productPriceLower: 'product price',
  productBreakdown: 'Product Breakdown',
  priceWord: 'Price',
  confirmBtn: 'Confirm',
  checkoutTitle: 'Checkout',
  deliveryAddress: 'Delivery Address',
  close: 'Close',
  change: 'Change',
  done: 'Done',
  phoneLabel: 'Phone',
  savedAddresses: 'Saved Addresses',
  addNewAddress: 'Add New Address',
  recipientFullNamePlaceholder: 'Recipient full name',
  labelHomeStudioPlaceholder: 'Label (Home / Studio)',
  streetAddressPlaceholder: 'Street address (e.g., 123, Green Park)',
  cityPlaceholder: 'City (e.g., New Delhi)',
  postalCodePlaceholder: 'PIN / Postal code',
  phoneNumberPlaceholder: 'Phone number',
  saving: 'Saving...',
  saveAndUseAddress: 'Save & Use Address',
  paymentMethod: 'Payment Method',
  itemWordCapSingular: 'Item',
  itemWordCapPlural: 'Items',
  placingOrder: 'Placing Order...',
  placeOrder: 'Place Order',
  addAddressBeforeOrderError:
    'Please add a delivery address before placing your order.',
  trackOrderTitle: 'Track Order',
  expectedDelivery: 'Expected delivery:',
  orderWord: 'Order',
  trackingWord: 'Tracking',
  hideCourierDetails: 'Hide Trace Map & Details',
  trackWithCourier: 'Trace My Delivery',
  updating: 'Updating...',
  simulateNextMilestone: 'Simulate Next Milestone',
  shipmentSummary: 'Shipment Summary',
  deliveringTo: 'Delivering to:',
  paymentLabel: 'Payment:',
  totalPaid: 'Total Paid:',
  myProfile: 'My Profile',
  editProfile: 'Edit Profile',
  myOrders: 'My Orders',
  myAddresses: 'My Addresses',
  aboutKalakart: 'About KalaKart',
  noPhoneAdded: 'No phone number added',
  vipLabel: 'VIP',
  creditScoreLabel: 'Credit Score',
  balanceLabel: 'Balance',
  myWishlist: 'My Wishlist',
  signOut: 'Sign Out',
  displayName: 'Display Name',
  emailGoogleAccount: 'Email Address (Google Account)',
  phoneNumber: 'Phone Number',
  optionalTag: ' (Optional)',
  saveChanges: 'Save Profile Changes',
  profileUpdatedMsg: 'Profile updated.',
  invalidPhoneMsg:
    'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).',
  noOrdersYetTitle: 'No orders yet',
  noOrdersYetDesc:
    'Once you place an order, you can track its artisan packaging and courier delivery here.',
  expectedLabel: 'Expected',
  defaultBadge: '(Default)',
  setDefault: 'Set as Default',
  addDeliveryAddress: 'Add Delivery Address',
  recipientNamePlaceholder: 'Recipient name',
  labelHomeOfficePlaceholder: 'Label (Home / Office)',
  streetPlaceholder: 'Street address',
  cityShortPlaceholder: 'City',
  postalShortPlaceholder: 'Postal code',
  phoneShortPlaceholder: 'Phone',
  adding: 'Adding...',
  addAddressBtn: 'Save New Address',
  trackingDeliverySubtitle:
    'Enter your Delivery ID to view your shipment route map photo and delivery details.',
  deliveryIdLabel: 'Delivery ID',
  deliveryIdPlaceholder: 'Enter Delivery ID (e.g., KK-1234567)...',
  searchingDelivery: 'Searching...',
  deliveryNotFoundMsg: 'No delivery details found for that Delivery ID.',
  deliveryRoutePhotoTitle: 'Delivery Route Map Photo',
  deliveryCheckpointLabel: 'Stage',
  deliveryOriginLabel: 'Origin',
  deliveryRecipientLabel: 'Recipient',
  deliveryAddressLabel: 'Delivery Address',
  deliveryCourierLabel: 'Courier',
  deliveryUpdatedLabel: 'Updated',
  deliveryPhotoPendingMsg:
    'Your order is active, and the route map photo has not been generated yet.',
  downloadDeliveryPhoto: 'Download PNG',
  recentDeliveryCheckpoints: 'All Checkpoints for This Delivery ID',
  yourOrderTrackingCodes: 'Your Order Delivery IDs',
  savedDeliveryIdsLabel: 'Your Delivery IDs',
  trackThisDeliveryBtn: 'Trace My Delivery',
  traceMyDelivery: 'Trace My Delivery',
  deliveryProgressTitle: 'Live Delivery Status & Route Map',
  stageStartDelivery: 'Start delivery',
  stageTenPercent: '10% delivery from company',
  stageMiddleWay: 'Middle way from company and user address',
  stageArriveDoorstep: 'Arrive door step',
  loadingTrackingMsg: 'Loading live delivery status & route map...',
  noTrackingUpdatesYet: 'No active delivery route map yet. Bind an address or enter your Delivery ID above and click Trace My Delivery.',
  refreshDeliveryStatus: 'Refresh Status',
  boundAddressDeliveryMsg:
    'Address bound with this Delivery ID. Your route map photo will appear here once delivery starts.',
  aboutTagline: 'Tradition in Your Hands',
  aboutDescription:
    'Connecting collectors worldwide with regional artisan guilds preserving Kutch embroidery, Jaipur brassware, Molela terracotta, and Mithila folk painting.',
  withdrawalMenuTitle: 'Withdrawal',
  withdrawalTitle: 'Withdrawal',
  withdrawalSubtitle: 'Enter your bank account details and withdrawal code to submit a payout request.',
  bankNameLabel: 'Bank name',
  bankNamePlaceholder: 'Enter bank name (e.g., State Bank of India)',
  accountHolderNameLabel: 'Name',
  accountHolderNamePlaceholder: 'Enter account holder full name',
  accountNumberLabel: 'Account number',
  accountNumberPlaceholder: 'Enter bank account number',
  ifscLabel: 'IFSC',
  ifscPlaceholder: 'e.g., SBIN0001234',
  withdrawalCodeLabel: 'Withdrawal code',
  withdrawalCodePlaceholder: 'Enter withdrawal code',
  withdrawalCodeRequiredHint: 'A valid withdrawal code is required to submit a withdrawal request.',
  withdrawalBtn: 'Submit Withdrawal Request',
  submittingWithdrawal: 'Submitting...',
  withdrawalSuccessMessage:
    'your request for payment withdrawal successfully, Please wait for financial department approved and process to your account',
  withdrawalHistoryTitle: 'Recent Withdrawal Requests',
  noWithdrawalsYet: 'No withdrawal requests submitted yet.',
  withdrawalStatusPending: 'Pending Review',
  withdrawalStatusApproved: 'Approved',
  withdrawalStatusRejected: 'Rejected',
  availableBalanceLabel: 'Available Balance',
  signInTitle: 'Sign in to KalaKart',
  registerTitle: 'Create your KalaKart account',
  signInSubtitle:
    'Sign in with Google Cloud Sync or your +91 mobile number.',
  registerSubtitle:
    'Register with Google Cloud Sync or your +91 mobile number.',
  registerTab: 'Register',
  connectingGoogle: 'Connecting Google...',
  registerWithGoogle: 'Register with Google',
  continueWithGoogle: 'Continue with Google',
  orUseMobileNumber: 'or use mobile number',
  fullNameLabel: 'Full Name',
  fullNamePlaceholder: 'Enter your full name',
  mobileHint:
    'Enter your 10-digit Indian phone number (starts with 6, 7, 8, or 9).',
  passwordLabel: 'Password',
  passwordPlaceholderRegister: 'At least 6 characters',
  passwordPlaceholderLogin: 'Enter your password',
  invitationCodeLabel: 'Invitation Code',
  invitationCodePlaceholder: 'Enter invitation code',
  invitationCodeHint: 'Required invitation code for account registration.',
  signingIn: 'Signing in...',
  creatingAccount: 'Creating account...',
  createAccountBtn: 'Create Account',
  continueAsGuest: 'Continue browsing as guest',
  accountFrozenTitle: 'Account Frozen',
  restrictedByAdmin: 'Restricted by Administrator',
  accountFrozenDesc:
    'Account has been frozen due to wrong and duplicate order from sale data record, Please contact customer service.',
  okBtn: 'OK',
  accountActiveToast: 'Your account is now active.',
  signedOutToast: 'Signed out.',
  savedToWishlistToast: 'Saved to wishlist history',
  removedFromWishlistToast: 'Removed from wishlist history',
  addedToWishlistToast: 'Added to wishlist history',
  notEnoughBalanceToast: 'Not enough balance',
  deliveryAddressSavedToast: 'Delivery address saved',
  defaultAddressUpdatedToast: 'Default address updated',
  addressRemovedToast: 'Address removed',
  profileSavedToast: 'Profile saved',
};

const HI_COPY: StorefrontCopy = {
  languageLabel: 'भाषा',
  navHome: 'होम',
  navCategories: 'श्रेणियाँ',
  navWishlist: 'पसंदीदा',
  navCart: 'कार्ट',
  navProfile: 'प्रोफ़ाइल',
  signIn: 'साइन इन',
  notificationsTitle: 'सूचनाएँ',
  notificationsSignInPrompt:
    'पूर्ण ऑर्डर, जमा और निकासी भुगतान की सूचनाएँ देखने के लिए साइन इन करें।',
  notificationsEmpty: 'अभी तक कोई सूचना नहीं है।',
  footerTagline: 'भारत में हस्तनिर्मित · परंपरा आपके हाथों में',
  aboutUs: 'हमारे बारे में',
  trackingDelivery: 'डिलीवरी ट्रैकिंग',
  footerCopyright: '© 2026 KalaKart कारीगर संघ',
  handmadeInIndia: 'भारत में हस्तनिर्मित',
  heroTitle: 'भारत के हस्तनिर्मित खज़ाने खोजें',
  heroSubtitle:
    'क्षेत्रीय कारीगर समुदायों द्वारा सीधे तैयार किए गए पारंपरिक वस्त्र, टेराकोटा, जयपुर पीतल शिल्प और लोक कला।',
  shopNow: 'अभी खरीदें',
  heroCarouselAria: 'भारतीय हस्तनिर्मित उत्पाद और कारीगर कार्यशाला प्रदर्शनी',
  previousSlide: 'पिछली स्लाइड',
  nextSlide: 'अगली स्लाइड',
  selectSlideAria: 'कार्यशाला स्लाइड चुनें',
  searchPlaceholder: 'नाम, कोड (KK-101) या क्षेत्र से हस्तनिर्मित उत्पाद खोजें...',
  clearSearch: 'खोज साफ़ करें',
  shopByCategory: 'श्रेणी के अनुसार खरीदें',
  seeAll: 'सभी देखें',
  featuredProducts: 'विशेष उत्पाद',
  searchResults: 'खोज परिणाम',
  collectionSuffix: 'संग्रह',
  resetFilter: 'फ़िल्टर हटाएँ',
  noMatchingCrafts: 'कोई मिलता-जुलता शिल्प नहीं मिला',
  noMatchingCraftsSub:
    'अपनी खोज साफ़ करें या किसी अन्य कारीगर श्रेणी को देखें।',
  showAllCrafts: 'सभी शिल्प दिखाएँ',
  codeLabel: 'कोड',
  add: 'जोड़ें',
  added: 'जोड़ा गया',
  heritageHandmadeTitle: 'प्रेम से हस्तनिर्मित',
  heritageHandmadeDesc:
    'हर उत्पाद पर भारत भर के कुशल कारीगरों की प्रामाणिक हस्त-कारीगरी की छाप है।',
  heritageEcoTitle: 'पर्यावरण-अनुकूल सामग्री',
  heritageEcoDesc:
    'प्राकृतिक खनिज रंग, हाथ से कता जैविक सूती कपड़ा और शुद्ध बेल-मेटल पीतल।',
  heritageArtisansTitle: 'कारीगरों का सहयोग',
  heritageArtisansDesc:
    'पीढ़ियों से चली आ रही शिल्प परंपराओं को सशक्त बनाती निष्पक्ष साझेदारी।',
  indianHandmadeCollection: 'भारतीय हस्तनिर्मित संग्रह',
  ofLabel: 'में से',
  searchCollectionPlaceholderPrefix: 'खोजें',
  searchCollectionPlaceholderSuffix: 'भारतीय हस्तनिर्मित उत्पाद नाम या कोड से...',
  allLabel: 'सभी',
  noCraftsMatchFilter: 'आपके फ़िल्टर से कोई शिल्प मेल नहीं खाता',
  showAllLabel: 'सभी दिखाएँ',
  productsWord: 'उत्पाद',
  craftedBy: 'निर्माता:',
  addToCart: 'कार्ट में जोड़ें',
  goBack: 'वापस जाएँ',
  backBtn: 'वापस',
  shareBtn: 'शेयर',
  removeBtn: 'हटाएँ',
  deleteBtn: 'हटाएँ',
  saveToWishlistBtn: 'पसंदीदा में सहेजें',
  confirmAndCompleteBtn: 'पूरा करें और कमीशन पाएं',
  viewProductBtn: 'उत्पाद देखें',
  productLinkCopied: 'उत्पाद का लिंक क्लिपबोर्ड पर कॉपी हो गया।',
  reviewsWord: 'समीक्षाएँ',
  materials: 'सामग्री',
  dimensions: 'आकार',
  addedToCart: 'कार्ट में जोड़ा गया',
  ecoFriendlyShort: 'पर्यावरण-अनुकूल',
  moreArtisanCreations: 'अन्य कारीगर कृतियाँ',
  wishlistHistory: 'पसंदीदा इतिहास',
  itemSingular: 'वस्तु',
  itemPlural: 'वस्तुएँ',
  entrySingular: 'प्रविष्टि',
  entryPlural: 'प्रविष्टियाँ',
  wishlistSearchPlaceholder: 'उत्पाद कोड दर्ज करें (जैसे KK-101)...',
  searchBtn: 'खोजें',
  productSearchResult: 'उत्पाद खोज परिणाम',
  clearSearchBtn: 'खोज हटाएँ',
  noProductsFoundFor: 'कोई उत्पाद नहीं मिला:',
  wishlistSearchTip: 'एक मान्य उत्पाद कोड (जैसे KK-101) दर्ज करें और खोजें पर क्लिक करें।',
  artisanLabel: 'कारीगर',
  materialsLabel: 'सामग्री',
  sizeLabel: 'आकार',
  saveBtn: 'सहेजें',
  savedWishlistHistory: 'सहेजा गया पसंदीदा इतिहास',
  noWishlistYet: 'अभी कोई पसंदीदा इतिहास नहीं है',
  noWishlistYetDesc:
    'पसंदीदा इतिहास में जोड़ने के लिए ऊपर खोजें या किसी भी हस्तनिर्मित उत्पाद पर दिल के आइकन को टैप करें।',
  exploreHandcrafts: 'हस्तशिल्प देखें',
  savedWord: 'सहेजा गया',
  savedRecently: 'हाल ही में सहेजा गया',
  myCart: 'मेरा कार्ट',
  cartEmptyTitle: 'आपका कार्ट खाली है',
  cartEmptyDesc:
    'शुरू करने के लिए हैंडलूम कुशन, पीतल शिल्प या टेराकोटा उत्पाद जोड़ें।',
  browseCrafts: 'शिल्प देखें',
  orderSummary: 'ऑर्डर सारांश',
  subtotal: 'उप-योग',
  shipping: 'शिपिंग',
  free: 'निःशुल्क',
  freeShippingHintPrefix: 'निःशुल्क शिपिंग के लिए ₹',
  freeShippingHintSuffix: 'और जोड़ें।',
  total: 'कुल राशि',
  checkingBalance: 'बैलेंस जाँच रहे हैं...',
  confirmOrder: 'ऑर्डर कन्फर्म करें',
  proceedToCheckout: 'पता और भुगतान पर जाएँ',
  confirmedOrderHistory: 'कन्फर्म ऑर्डर इतिहास',
  orderSingular: 'ऑर्डर',
  orderPlural: 'ऑर्डर',
  noConfirmedOrdersTitle: 'अभी कोई कन्फर्म ऑर्डर नहीं है',
  noConfirmedOrdersDesc:
    'ऑर्डर कन्फर्म करने के बाद, आपका पूरा हुआ ऑर्डर और अर्जित कमीशन यहाँ दिखाई देगा।',
  orderPriceLabel: 'ऑर्डर मूल्य',
  confirmedWord: 'कन्फर्म',
  selectCommissionPackage: 'कमीशन पैकेज चुनें',
  choosePackageSubtitle: 'अपना ऑर्डर कन्फर्म करने से पहले नीचे एक पैकेज चुनें।',
  orderProductPrice: 'ऑर्डर उत्पाद मूल्य',
  cancel: 'रद्द करें',
  confirmingYourOrder: 'आपका ऑर्डर कन्फर्म हो रहा है',
  processingWithPackage: 'आपके हस्तनिर्मित उत्पादों को प्रोसेस किया जा रहा है —',
  secondSingular: 'सेकंड',
  secondPlural: 'सेकंड',
  remainingWord: 'शेष',
  orderConfirmedTitle: 'ऑर्डर कन्फर्म हुआ',
  countdownCompletePrefix: 'काउंटडाउन पूरा हुआ',
  commissionEarnedLabel: 'अर्जित कमीशन',
  ofWord: 'का',
  productPriceLower: 'उत्पाद मूल्य',
  productBreakdown: 'उत्पाद विवरण',
  priceWord: 'मूल्य',
  confirmBtn: 'कन्फर्म करें',
  checkoutTitle: 'चेकआउट',
  deliveryAddress: 'डिलीवरी पता',
  close: 'बंद करें',
  change: 'बदलें',
  done: 'पूर्ण',
  phoneLabel: 'फ़ोन',
  savedAddresses: 'सहेजे गए पते',
  addNewAddress: 'नया पता जोड़ें',
  recipientFullNamePlaceholder: 'प्राप्तकर्ता का पूरा नाम',
  labelHomeStudioPlaceholder: 'लेबल (घर / स्टूडियो)',
  streetAddressPlaceholder: 'गली / मकान का पता (जैसे 123, ग्रीन पार्क)',
  cityPlaceholder: 'शहर (जैसे नई दिल्ली)',
  postalCodePlaceholder: 'पिन कोड',
  phoneNumberPlaceholder: 'फ़ोन नंबर',
  saving: 'सहेज रहे हैं...',
  saveAndUseAddress: 'पता सहेजें और उपयोग करें',
  paymentMethod: 'भुगतान का तरीका',
  itemWordCapSingular: 'वस्तु',
  itemWordCapPlural: 'वस्तुएँ',
  placingOrder: 'ऑर्डर दर्ज हो रहा है...',
  placeOrder: 'ऑर्डर करें',
  addAddressBeforeOrderError: 'कृपया ऑर्डर करने से पहले डिलीवरी पता जोड़ें।',
  trackOrderTitle: 'ऑर्डर ट्रैक करें',
  expectedDelivery: 'अनुमानित डिलीवरी:',
  orderWord: 'ऑर्डर',
  trackingWord: 'ट्रैकिंग',
  hideCourierDetails: 'डिलीवरी मैप और विवरण छिपाएँ',
  trackWithCourier: 'मेरी डिलीवरी ट्रेस करें',
  updating: 'अपडेट हो रहा है...',
  simulateNextMilestone: 'अगला चरण अपडेट करें',
  shipmentSummary: 'शिपमेंट सारांश',
  deliveringTo: 'डिलीवरी स्थान:',
  paymentLabel: 'भुगतान:',
  totalPaid: 'कुल भुगतान:',
  myProfile: 'मेरी प्रोफ़ाइल',
  editProfile: 'प्रोफ़ाइल संपादित करें',
  myOrders: 'मेरे ऑर्डर',
  myAddresses: 'मेरे पते',
  aboutKalakart: 'KalaKart के बारे में',
  noPhoneAdded: 'कोई फ़ोन नंबर नहीं जोड़ा गया',
  vipLabel: 'वीआईपी',
  creditScoreLabel: 'क्रेडिट स्कोर',
  balanceLabel: 'बैलेंस',
  myWishlist: 'मेरी पसंदीदा सूची',
  signOut: 'साइन आउट',
  displayName: 'प्रदर्शित नाम',
  emailGoogleAccount: 'ईमेल पता (Google खाता)',
  phoneNumber: 'फ़ोन नंबर',
  optionalTag: ' (वैकल्पिक)',
  saveChanges: 'प्रोफ़ाइल बदलाव सहेजें',
  profileUpdatedMsg: 'प्रोफ़ाइल अपडेट हो गई।',
  invalidPhoneMsg:
    'कृपया एक मान्य 10-अंकीय भारतीय मोबाइल नंबर दर्ज करें (6, 7, 8, या 9 से शुरू)।',
  noOrdersYetTitle: 'अभी कोई ऑर्डर नहीं है',
  noOrdersYetDesc:
    'एक बार ऑर्डर करने के बाद, आप यहाँ इसकी पैकेजिंग और कूरियर डिलीवरी ट्रैक कर सकते हैं।',
  expectedLabel: 'अनुमानित',
  defaultBadge: '(डिफ़ॉल्ट)',
  setDefault: 'डिफ़ॉल्ट सेट करें',
  addDeliveryAddress: 'डिलीवरी पता जोड़ें',
  recipientNamePlaceholder: 'प्राप्तकर्ता का नाम',
  labelHomeOfficePlaceholder: 'लेबल (घर / कार्यालय)',
  streetPlaceholder: 'सड़क / मकान पता',
  cityShortPlaceholder: 'शहर',
  postalShortPlaceholder: 'पिन कोड',
  phoneShortPlaceholder: 'फ़ोन',
  adding: 'जोड़ रहे हैं...',
  addAddressBtn: 'नया पता सहेजें',
  trackingDeliverySubtitle:
    'अपनी शिपमेंट रूट मैप फ़ोटो और डिलीवरी विवरण देखने के लिए अपनी डिलीवरी आईडी दर्ज करें।',
  deliveryIdLabel: 'डिलीवरी आईडी',
  deliveryIdPlaceholder: 'डिलीवरी आईडी दर्ज करें (जैसे KK-1234567)...',
  searchingDelivery: 'खोज रहे हैं...',
  deliveryNotFoundMsg: 'इस डिलीवरी आईडी के लिए कोई डिलीवरी विवरण नहीं मिला।',
  deliveryRoutePhotoTitle: 'डिलीवरी रूट मैप फ़ोटो',
  deliveryCheckpointLabel: 'चरण',
  deliveryOriginLabel: 'प्रस्थान',
  deliveryRecipientLabel: 'प्राप्तकर्ता',
  deliveryAddressLabel: 'डिलीवरी पता',
  deliveryCourierLabel: 'कूरियर',
  deliveryUpdatedLabel: 'अपडेट समय',
  deliveryPhotoPendingMsg:
    'आपका ऑर्डर सक्रिय है, और रूट मैप फ़ोटो अभी तैयार नहीं हुई है।',
  downloadDeliveryPhoto: 'PNG डाउनलोड करें',
  recentDeliveryCheckpoints: 'इस डिलीवरी आईडी के सभी चरण',
  yourOrderTrackingCodes: 'आपकी ऑर्डर डिलीवरी आईडी',
  savedDeliveryIdsLabel: 'आपकी डिलीवरी आईडी',
  trackThisDeliveryBtn: 'मेरी डिलीवरी ट्रेस करें',
  traceMyDelivery: 'मेरी डिलीवरी ट्रेस करें',
  deliveryProgressTitle: 'लाइव डिलीवरी स्थिति और रूट मैप',
  stageStartDelivery: 'डिलीवरी शुरू (Start delivery)',
  stageTenPercent: 'कंपनी से 10% डिलीवरी (10% delivery from company)',
  stageMiddleWay: 'कंपनी और पते के बीच रास्ते में (Middle way)',
  stageArriveDoorstep: 'दरवाज़े पर पहुँचा (Arrive door step)',
  loadingTrackingMsg: 'लाइव डिलीवरी स्थिति और रूट मैप लोड हो रहा है...',
  noTrackingUpdatesYet: 'अभी कोई सक्रिय डिलीवरी रूट मैप नहीं है। अपनी डिलीवरी आईडी दर्ज करें और मेरी डिलीवरी ट्रेस करें पर क्लिक करें।',
  refreshDeliveryStatus: 'स्थिति रिफ़्रेश करें',
  boundAddressDeliveryMsg:
    'पता इस डिलीवरी आईडी से जुड़ गया है। डिलीवरी शुरू होने पर आपका रूट मैप फ़ोटो यहाँ दिखाई देगा।',
  aboutTagline: 'परंपरा आपके हाथों में',
  aboutDescription:
    'कच्छ की कढ़ाई, जयपुर के पीतल शिल्प, मोलेला टेराकोटा और मिथिला लोक चित्रकला को संजोने वाले क्षेत्रीय कारीगर संघों से संग्राहकों को जोड़ना।',
  withdrawalMenuTitle: 'निकासी (Withdrawal)',
  withdrawalTitle: 'निकासी (Withdrawal)',
  withdrawalSubtitle: 'भुगतान निकासी अनुरोध भेजने के लिए अपने बैंक खाते का विवरण और निकासी कोड दर्ज करें।',
  bankNameLabel: 'बैंक का नाम (Bank name)',
  bankNamePlaceholder: 'बैंक का नाम दर्ज करें (जैसे State Bank of India)',
  accountHolderNameLabel: 'नाम (Name)',
  accountHolderNamePlaceholder: 'खाताधारक का पूरा नाम दर्ज करें',
  accountNumberLabel: 'खाता संख्या (Account number)',
  accountNumberPlaceholder: 'बैंक खाता संख्या दर्ज करें',
  ifscLabel: 'IFSC कोड',
  ifscPlaceholder: 'जैसे SBIN0001234',
  withdrawalCodeLabel: 'निकासी कोड (Withdrawal code)',
  withdrawalCodePlaceholder: 'निकासी कोड दर्ज करें',
  withdrawalCodeRequiredHint: 'निकासी अनुरोध भेजने के लिए मान्य निकासी कोड आवश्यक है।',
  withdrawalBtn: 'निकासी अनुरोध जमा करें',
  submittingWithdrawal: 'सबमिट हो रहा है...',
  withdrawalSuccessMessage:
    'your request for payment withdrawal successfully, Please wait for financial department approved and process to your account',
  withdrawalHistoryTitle: 'हालिया निकासी अनुरोध',
  noWithdrawalsYet: 'अभी तक कोई निकासी अनुरोध नहीं भेजा गया है।',
  withdrawalStatusPending: 'समीक्षाधीन',
  withdrawalStatusApproved: 'स्वीकृत',
  withdrawalStatusRejected: 'अस्वीकृत',
  availableBalanceLabel: 'उपलब्ध बैलेंस',
  signInTitle: 'KalaKart में साइन इन करें',
  registerTitle: 'अपना KalaKart खाता बनाएँ',
  signInSubtitle:
    'Google क्लाउड सिंक या अपने +91 मोबाइल नंबर से साइन इन करें।',
  registerSubtitle:
    'Google क्लाउड सिंक या अपने +91 मोबाइल नंबर से पंजीकरण करें।',
  registerTab: 'पंजीकरण',
  connectingGoogle: 'Google से जुड़ रहे हैं...',
  registerWithGoogle: 'Google से पंजीकरण करें',
  continueWithGoogle: 'Google के साथ जारी रखें',
  orUseMobileNumber: 'या मोबाइल नंबर उपयोग करें',
  fullNameLabel: 'पूरा नाम',
  fullNamePlaceholder: 'अपना पूरा नाम दर्ज करें',
  mobileHint:
    'अपना 10-अंकीय भारतीय फ़ोन नंबर दर्ज करें (6, 7, 8, या 9 से शुरू)।',
  passwordLabel: 'पासवर्ड',
  passwordPlaceholderRegister: 'कम से कम 6 अक्षर',
  passwordPlaceholderLogin: 'अपना पासवर्ड दर्ज करें',
  invitationCodeLabel: 'निमंत्रण कोड',
  invitationCodePlaceholder: 'निमंत्रण कोड दर्ज करें',
  invitationCodeHint: 'खाता पंजीकरण के लिए निमंत्रण कोड आवश्यक है।',
  signingIn: 'साइन इन हो रहा है...',
  creatingAccount: 'खाता बन रहा है...',
  createAccountBtn: 'खाता बनाएँ',
  continueAsGuest: 'अतिथि के रूप में ब्राउज़िंग जारी रखें',
  accountFrozenTitle: 'खाता फ्रीज़ किया गया',
  restrictedByAdmin: 'प्रशासक द्वारा प्रतिबंधित',
  accountFrozenDesc:
    'बिक्री डेटा रिकॉर्ड से गलत और डुप्लिकेट ऑर्डर के कारण खाता फ्रीज़ कर दिया गया है, कृपया ग्राहक सेवा से संपर्क करें।',
  okBtn: 'ठीक है',
  accountActiveToast: 'आपका खाता अब सक्रिय है।',
  signedOutToast: 'साइन आउट हो गया।',
  savedToWishlistToast: 'पसंदीदा इतिहास में सहेजा गया',
  removedFromWishlistToast: 'पसंदीदा इतिहास से हटाया गया',
  addedToWishlistToast: 'पसंदीदा इतिहास में जोड़ा गया',
  notEnoughBalanceToast: 'पर्याप्त बैलेंस नहीं है',
  deliveryAddressSavedToast: 'डिलीवरी पता सहेजा गया',
  defaultAddressUpdatedToast: 'डिफ़ॉल्ट पता अपडेट हुआ',
  addressRemovedToast: 'पता हटाया गया',
  profileSavedToast: 'प्रोफ़ाइल सहेजी गई',
};

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: StorefrontCopy;
  categoryLabel: (category: CategoryId) => string;
  heroSlideCopy: (slide: HeroSlide) => { title: string; caption: string; alt: string };
  productCopy: (product: Product) => {
    title: string;
    description: string;
    materials: string;
    dimensions: string;
    artisan: string;
    origin: string;
  };
  packageCopy: (pkg: CommissionPackage) => { title: string; formulaLabel: string };
  orderStatusLabel: (status: string) => string;
  formatSavedTime: (iso: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readStoredLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore storage quota errors
    }
  }, [lang]);

  function setLang(next: AppLanguage) {
    setLangState(next);
  }

  const t = lang === 'hi' ? HI_COPY : EN_COPY;

  function categoryLabel(category: CategoryId): string {
    return lang === 'hi' ? (CATEGORY_HI[category] ?? category) : category;
  }

  function heroSlideCopy(slide: HeroSlide) {
    if (lang === 'hi' && HERO_SLIDES_HI[slide.id]) {
      return HERO_SLIDES_HI[slide.id];
    }
    return { title: slide.title, caption: slide.caption, alt: slide.alt };
  }

  function productCopy(product: Product) {
    if (lang === 'hi' && PRODUCTS_HI[product.id]) {
      return PRODUCTS_HI[product.id];
    }
    return {
      title: product.title,
      description: product.description,
      materials: product.materials,
      dimensions: product.dimensions,
      artisan: product.artisan,
      origin: product.origin,
    };
  }

  function packageCopy(pkg: CommissionPackage) {
    if (lang === 'hi' && COMMISSION_HI[pkg.id]) {
      return COMMISSION_HI[pkg.id];
    }
    return { title: pkg.title, formulaLabel: pkg.formulaLabel };
  }

  function orderStatusLabel(status: string): string {
    if (lang === 'hi' && ORDER_STATUS_HI[status]) {
      return ORDER_STATUS_HI[status];
    }
    return status;
  }

  function formatSavedTime(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return t.savedRecently;
    return parsed.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  return (
    <LanguageContext.Provider
      value={{
        lang,
        setLang,
        t,
        categoryLabel,
        heroSlideCopy,
        productCopy,
        packageCopy,
        orderStatusLabel,
        formatSavedTime,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
