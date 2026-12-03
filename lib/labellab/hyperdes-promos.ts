export type HyperDesPromoIcon = "upscale" | "barcode" | "prompt";

export interface HyperDesPromoSlide {
  id: string;
  icon: HyperDesPromoIcon;
  banner: string;
  badgeVi: string;
  badgeEn: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  ctaVi: string;
  ctaEn: string;
  hrefVi: string;
  hrefEn: string;
  secondaryCtaVi: string;
  secondaryCtaEn: string;
  secondaryHrefVi: string;
  secondaryHrefEn: string;
}

export const HYPERDES_ORIGIN = "https://hyperdes.com";
export const HYPERDES_FULL_LOGO = "/home/hyperdes/hyperdes-logo.svg";

export const HYPERDES_PROMO_SLIDES: readonly HyperDesPromoSlide[] = [
  {
    id: "ai-image-upscaler",
    icon: "upscale",
    banner: "/home/hyperdes/upscaler-banner.webp",
    badgeVi: "Miễn phí · 8K AI",
    badgeEn: "Free · 8K AI",
    titleVi: "Phóng nét ảnh AI đến 8K",
    titleEn: "Free AI Image Upscaler",
    descVi: "Khử mờ, làm nét ảnh chân dung, tem nhãn & sản phẩm 2×–4× ngay trên trình duyệt.",
    descEn: "Sharpen portraits, labels & product photos up to 8K right in your browser.",
    ctaVi: "Phóng nét ngay",
    ctaEn: "Upscale Free",
    hrefVi: `${HYPERDES_ORIGIN}/tools/ai-image-upscaler/`,
    hrefEn: `${HYPERDES_ORIGIN}/en/tools/ai-image-upscaler/`,
    secondaryCtaVi: "Tất cả công cụ",
    secondaryCtaEn: "All Tools",
    secondaryHrefVi: `${HYPERDES_ORIGIN}/tools/`,
    secondaryHrefEn: `${HYPERDES_ORIGIN}/en/tools/`,
  },
  {
    id: "barcode-generator",
    icon: "barcode",
    banner: "/home/hyperdes/barcode-banner.webp",
    badgeVi: "Vector SVG · PDF",
    badgeEn: "Vector SVG · PDF",
    titleVi: "Tạo Mã Vạch & QR Chuẩn In",
    titleEn: "Barcode & QR Generator",
    descVi: "Xuất nhanh EAN-13, UPC-A, Code 128, GS1-128 & QR sang SVG, PDF sắc nét cho bao bì.",
    descEn: "Generate print-ready EAN-13, UPC-A, Code 128, GS1-128 & QR in crisp SVG/PDF.",
    ctaVi: "Tạo mã vạch",
    ctaEn: "Create Barcode",
    hrefVi: `${HYPERDES_ORIGIN}/tools/barcode-generator/`,
    hrefEn: `${HYPERDES_ORIGIN}/en/tools/barcode-generator/`,
    secondaryCtaVi: "Tất cả công cụ",
    secondaryCtaEn: "All Tools",
    secondaryHrefVi: `${HYPERDES_ORIGIN}/tools/`,
    secondaryHrefEn: `${HYPERDES_ORIGIN}/en/tools/`,
  },
  {
    id: "poster-prompt-generator",
    icon: "prompt",
    banner: "/home/hyperdes/prompt-showcase-banner.webp",
    badgeVi: "AI Prompt 1 chạm",
    badgeEn: "1-Click Prompts",
    titleVi: "Kho Prompt Poster AI 3D",
    titleEn: "AI Poster Prompt Library",
    descVi: "Tuỳ biến thương hiệu & sao chép nhanh công thức tạo poster đồ uống, F&B chuyên nghiệp.",
    descEn: "Customize & copy studio AI prompt formulas for 3D beverage & product posters.",
    ctaVi: "Lấy Prompt ngay",
    ctaEn: "Explore Prompts",
    hrefVi: `${HYPERDES_ORIGIN}/prompts/`,
    hrefEn: `${HYPERDES_ORIGIN}/en/prompts/`,
    secondaryCtaVi: "Tất cả công cụ",
    secondaryCtaEn: "All Tools",
    secondaryHrefVi: `${HYPERDES_ORIGIN}/tools/`,
    secondaryHrefEn: `${HYPERDES_ORIGIN}/en/tools/`,
  },
];
