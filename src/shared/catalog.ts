export type CategoryId =
  | 'Textiles'
  | 'Pottery'
  | 'Jewelry'
  | 'Home Décor'
  | 'Wooden Crafts'
  | 'Paintings'
  | 'Handmade Bags'
  | 'Others';

export type SvgArtKey =
  | 'madhubani'
  | 'bag'
  | 'textiles'
  | 'others'
  | 'woodcraft';

export interface CategoryInfo {
  id: CategoryId;
  name: CategoryId;
  subtitle: string;
  image?: string;
  svgKey?: SvgArtKey;
}

export interface Product {
  id: string;
  code: string;
  title: string;
  category: CategoryId;
  price: number;
  originalPrice?: number;
  discountLabel?: string;
  rating: number;
  reviewCount: number;
  artisan: string;
  origin: string;
  description: string;
  materials: string;
  dimensions: string;
  featured: boolean;
  wishlistOnly?: boolean;
  image?: string;
  svgKey?: SvgArtKey;
}

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_kalakart_artisan_1796291370173.jpg';

export interface HeroSlide {
  id: string;
  image: string;
  title: string;
  caption: string;
  alt: string;
}

export const HERO_BANNER_SLIDES: HeroSlide[] = [
  {
    id: 'artisan-loom',
    image: '/src/assets/images/hero_artisan_loom_weaving_1796898580178.jpg',
    title: 'Handloom & Textile Assembly',
    caption: 'Artisans assembling handspun cotton yarns, block prints, and Kutch embroidery',
    alt: 'Indian artisans assembling natural cotton yarns, block-printed fabrics, and hand-embroidered cushions in a sunlit workshop',
  },
  {
    id: 'artisan-pottery',
    image: '/src/assets/images/hero_artisan_pottery_workshop_1796898581128.jpg',
    title: 'Terracotta & Pottery Craft',
    caption: 'Master potters throwing clay vessels and hand-painting Jaipur floral vases',
    alt: 'Indian craftspeople throwing terracotta pots on a wheel and hand-painting ceramic vases in an open-air workshop',
  },
  {
    id: 'artisan-brass',
    image: '/src/assets/images/hero_artisan_brass_craft_1796898583664.jpg',
    title: 'Brass & Wood Inlay Workshop',
    caption: 'Craftspeople assembling hammered brass lanterns and hand-carved wooden inlays',
    alt: 'Indian metalcraft and wood artisans assembling pierced brass lanterns and carving wooden elephant inlays together at a craft bench',
  },
  {
    id: 'heritage-collection',
    image: '/src/assets/images/hero_kalakart_artisan_1796291370173.jpg',
    title: 'Handmade Indian Treasures',
    caption: 'Finished Rajasthani hand-painted ceramics and heirloom hammered brassware',
    alt: 'Hand-painted Rajasthani ceramic vases and artisan brass vessels arranged on a carved wooden table',
  },
];

export const CATEGORIES: CategoryInfo[] = [
  {
    id: 'Textiles',
    name: 'Textiles',
    subtitle: 'Handloom & Kutch embroidery',
    image: '/src/assets/images/product_embroidered_cushion_1796291370504.jpg',
  },
  {
    id: 'Pottery',
    name: 'Pottery',
    subtitle: 'Terracotta & Jaipur blue ware',
    image: '/src/assets/images/product_terracotta_pottery_1796291371755.jpg',
  },
  {
    id: 'Jewelry',
    name: 'Jewelry',
    subtitle: 'Kundan & Meenakari heirlooms',
    image: '/src/assets/images/product_kundan_jhumka_1796291372159.jpg',
  },
  {
    id: 'Home Décor',
    name: 'Home Décor',
    subtitle: 'Pierced brass & festival lights',
    image: '/src/assets/images/product_brass_lantern_1796291372296.jpg',
  },
  {
    id: 'Wooden Crafts',
    name: 'Wooden Crafts',
    subtitle: 'Carved figurines & brass inlay',
    image: '/src/assets/images/product_brass_elephant_1796291370650.jpg',
  },
  {
    id: 'Paintings',
    name: 'Paintings',
    subtitle: 'Madhubani & miniature folk art',
    svgKey: 'madhubani',
  },
  {
    id: 'Handmade Bags',
    name: 'Handmade Bags',
    subtitle: 'Ajrakh block-printed totes',
    svgKey: 'bag',
  },
  {
    id: 'Others',
    name: 'Others',
    subtitle: 'Mandalas & hammered copper',
    svgKey: 'others',
  },
];

export const PRODUCTS: Product[] = [
  {
    id: 'embroidered-cushion',
    code: 'KK-101',
    title: 'Embroidered Cushion',
    category: 'Textiles',
    price: 799,
    originalPrice: 999,
    discountLabel: '20% OFF',
    rating: 4.8,
    reviewCount: 1245,
    artisan: 'Kutch Mahila Kala Sangh',
    origin: 'Bhuj, Gujarat',
    description:
      'Handcrafted with love by Indian artisans, this vibrant embroidered cushion combines traditional Kutch floral needlework and hand-stitched shisha mirrors to bring warmth and heritage to your living space.',
    materials: '100% handspun organic cotton, natural dyed silk threads, glass mirrors',
    dimensions: '40 cm x 40 cm (16" x 16")',
    featured: true,
    image: '/src/assets/images/product_embroidered_cushion_1796291370504.jpg',
  },
  {
    id: 'brass-elephant',
    code: 'KK-102',
    title: 'Brass Elephant',
    category: 'Wooden Crafts',
    price: 1499,
    originalPrice: 1799,
    discountLabel: '17% OFF',
    rating: 4.9,
    reviewCount: 856,
    artisan: 'Jaipur Heritage Metal Guild',
    origin: 'Jaipur, Rajasthan',
    description:
      'Sand-cast and hand-engraved by third-generation Rajasthani metalsmiths, this ceremonial brass elephant showcases intricate floral filigree along the caparison and an heirloom antique patina.',
    materials: 'Solid recycled bell-metal brass with hand-chiseled floral relief',
    dimensions: '18 cm length x 14 cm height',
    featured: true,
    image: '/src/assets/images/product_brass_elephant_1796291370650.jpg',
  },
  {
    id: 'terracotta-matka',
    code: 'KK-103',
    title: 'Terracotta Folk Matka',
    category: 'Pottery',
    price: 649,
    originalPrice: 799,
    discountLabel: '19% OFF',
    rating: 4.7,
    reviewCount: 542,
    artisan: 'Molela Clay Cooperative',
    origin: 'Udaipur, Rajasthan',
    description:
      'Wheel-thrown from mineral-rich riverbed clay and hand-etched before firing in a traditional wood kiln. Ideal as a sculptural centerpiece or natural water vessel.',
    materials: 'Unbleached natural terracotta clay, hand-incised folk bands',
    dimensions: '22 cm diameter x 24 cm height',
    featured: true,
    image: '/src/assets/images/product_terracotta_pottery_1796291371755.jpg',
  },
  {
    id: 'kundan-jhumka',
    code: 'KK-104',
    title: 'Kundan Meenakari Jhumka',
    category: 'Jewelry',
    price: 1299,
    originalPrice: 1599,
    discountLabel: '19% OFF',
    rating: 4.9,
    reviewCount: 684,
    artisan: 'Johari Bazaar Atelier',
    origin: 'Jaipur, Rajasthan',
    description:
      'Hand-enameled crimson meenakari bell drops crowned with uncut glass kundan stones and freshwater pearl fringes. Lightweight enough for festive evenings.',
    materials: 'Gold-plated brass alloy, hand-painted enamel, faux seed pearls',
    dimensions: '5.5 cm drop length',
    featured: true,
    image: '/src/assets/images/product_kundan_jhumka_1796291372159.jpg',
  },
  {
    id: 'mughal-brass-lantern',
    code: 'KK-105',
    title: 'Mughal Jaali Brass Lantern',
    category: 'Home Décor',
    price: 1850,
    originalPrice: 2200,
    discountLabel: '16% OFF',
    rating: 4.8,
    reviewCount: 419,
    artisan: 'Moradabad Metalcraft Collective',
    origin: 'Moradabad, Uttar Pradesh',
    description:
      'Pierced by hand using fine chisels to cast delicate geometric lattice shadows across walls. Includes a hinged door for tea lights or pillar candles.',
    materials: 'Hand-pierced sheet brass with clear glass panels',
    dimensions: '14 cm width x 30 cm height',
    featured: true,
    image: '/src/assets/images/product_brass_lantern_1796291372296.jpg',
  },
  {
    id: 'jaipur-painted-vase',
    code: 'KK-106',
    title: 'Rajasthani Floral Clay Vase',
    category: 'Pottery',
    price: 1349,
    originalPrice: 1650,
    discountLabel: '18% OFF',
    rating: 4.8,
    reviewCount: 390,
    artisan: 'Neerja Artisan Studio',
    origin: 'Jaipur, Rajasthan',
    description:
      'Hand-painted with botanical motifs and traditional peacock borders using mineral pigments sealed under a luminous ceramic glaze.',
    materials: 'Quartz stoneware with natural mineral pigments',
    dimensions: '16 cm diameter x 28 cm height',
    featured: false,
    image: '/src/assets/images/hero_kalakart_artisan_1796291370173.jpg',
  },
  {
    id: 'madhubani-painting',
    code: 'KK-107',
    title: 'Madhubani Tree of Life Art',
    category: 'Paintings',
    price: 1199,
    originalPrice: 1450,
    discountLabel: '17% OFF',
    rating: 4.9,
    reviewCount: 312,
    artisan: 'Mithila Folk Collective',
    origin: 'Madhubani, Bihar',
    description:
      'Original Mithila folk painting rendered with bamboo nibs and natural earth pigments on handmade cotton rag paper, framed in seasoned teak.',
    materials: 'Handmade lokta paper, natural indigo, turmeric & ochre pigments',
    dimensions: '30 cm x 40 cm framed',
    featured: false,
    svgKey: 'madhubani',
  },
  {
    id: 'ajrakh-tote-bag',
    code: 'KK-108',
    title: 'Ajrakh Block-Print Tote',
    category: 'Handmade Bags',
    price: 899,
    originalPrice: 1100,
    discountLabel: '18% OFF',
    rating: 4.7,
    reviewCount: 278,
    artisan: 'Dhamadka Craft Guild',
    origin: 'Kutch, Gujarat',
    description:
      'Double-sided resist block-printed canvas tote featuring traditional geometric stars, quilted cotton lining, and braided leather-free handles.',
    materials: 'Heavyweight handloom canvas, madder root & indigo natural dyes',
    dimensions: '38 cm x 34 cm x 12 cm',
    featured: false,
    svgKey: 'bag',
  },
  {
    id: 'mandala-copper-plate',
    code: 'KK-109',
    title: 'Mandala Hammered Wall Plate',
    category: 'Others',
    price: 949,
    originalPrice: 1150,
    discountLabel: '17% OFF',
    rating: 4.8,
    reviewCount: 205,
    artisan: 'Thathera Craft Guild',
    origin: 'Jandiala Guru, Punjab',
    description:
      'UNESCO-recognized Thathera hand-hammered copper and enamel decorative plate with concentric lotus mandala patterns and rear wall hook.',
    materials: 'Pure hand-planished copper with lacquer seal',
    dimensions: '30 cm diameter',
    featured: false,
    svgKey: 'others',
  },
];

export const SHIPPING_FEE = 99;
export const FREE_SHIPPING_THRESHOLD = 3000;

export function calculateShipping(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
}

export function getProductById(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}
