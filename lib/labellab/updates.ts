import {
  LAUNCH_PROMO_ANNOUNCEMENT_ID,
  LAUNCH_PROMO_COINS,
  LAUNCH_PROMO_END_DATE,
  LAUNCH_PROMO_START_DATE,
} from "@/lib/promotions/launch-event";

export type AnnouncementTone = "pink" | "blue" | "mint";
export type AnnouncementCategory = "Tính năng mới" | "Nâng cấp" | "Ưu đãi" | "Hệ thống";

export interface DefaultAnnouncementSeed {
  readonly id: string;
  readonly tone: AnnouncementTone;
  readonly category: AnnouncementCategory;
  readonly pinned: boolean;
  readonly title: string;
  readonly body: string;
  readonly titleEn: string;
  readonly bodyEn: string;
  readonly ctaLabel: string;
  readonly ctaLabelEn: string;
  readonly url: string;
  readonly time: string;
  readonly start?: string;
  readonly end?: string;
  readonly unread: boolean;
}

/** Exact legacy placeholder titles seeded in early demos, detected cleanly for 1-time upgrade. */
export const LEGACY_DEMO_ANNOUNCEMENT_TITLES: ReadonlySet<string> = new Set([
  "Weekend top-up bonus is live",
  "New 3D packaging bottles added to the library",
  "Parametric CAD boxes & dielines ready in Studio",
]);

export const BUG_BOUNTY_ANNOUNCEMENT_ID = "promo-bug-bounty-1000";
export const VIP_CUSTOM_MODEL_ANNOUNCEMENT_ID = "vip-custom-3d-model";
export const UI_WEB_OPTIMIZATION_ANNOUNCEMENT_ID = "release-ui-web-optimization";

/** Retired built-in system notices removed once from existing databases during migration. */
export const RETIRED_ANNOUNCEMENT_IDS = [
  "release-hdri-cloud",
  "promo-checkin-streak",
] as const;

export const LABELLAB_UPDATES: readonly DefaultAnnouncementSeed[] = Object.freeze([
  {
    id: LAUNCH_PROMO_ANNOUNCEMENT_ID,
    tone: "pink",
    category: "Ưu đãi",
    pinned: true,
    title: `Chào mừng ra mắt HyperMockup: Tặng ngay +${LAUNCH_PROMO_COINS} Coin`,
    body: `Sự kiện chào mừng chính thức ra mắt website! Tặng ngay ${LAUNCH_PROMO_COINS} Coin miễn phí cho bất kỳ ai đăng ký tài khoản từ 27/11/2026 đến hết 04/12/2026 (mỗi tài khoản nhận 1 lần duy nhất). Bấm để mở banner và nhận xu ngay!`,
    titleEn: `HyperMockup Launch Event: Claim +${LAUNCH_PROMO_COINS} Free Coins`,
    bodyEn: `Celebrate the official HyperMockup launch! Every new account registered from Nov 27 to Dec 4, 2026 gets +${LAUNCH_PROMO_COINS} free Studio coins (strictly one claim per account). Open to claim now!`,
    ctaLabel: `Nhận ngay ${LAUNCH_PROMO_COINS} Coin`,
    ctaLabelEn: `Claim ${LAUNCH_PROMO_COINS} Coins`,
    url: "/#launch-promo",
    time: "27/11/2026",
    start: LAUNCH_PROMO_START_DATE,
    end: LAUNCH_PROMO_END_DATE,
    unread: true,
  },
  {
    id: BUG_BOUNTY_ANNOUNCEMENT_ID,
    tone: "pink",
    category: "Ưu đãi",
    pinned: true,
    title: "Phát hiện bug báo Admin — Tặng ngay 1.000 xu",
    body: "Ai phát hiện bug trong quá trình sử dụng hãy báo lỗi lên Admin qua khung Góp ý ở trang chủ hoặc trang Liên hệ để được kiểm tra và tặng ngay 1.000 xu thưởng vào tài khoản!",
    titleEn: "Bug Bounty: Report a Bug to Admin & Get 1,000 Coins",
    bodyEn: "Spot a bug while using HyperMockup? Report it directly to Admin via the homepage Feedback box or Contact page to receive 1,000 bonus coins once verified!",
    ctaLabel: "Báo lỗi cho Admin",
    ctaLabelEn: "Report Bug to Admin",
    url: "/#home-feedback",
    time: "27/11/2026",
    unread: true,
  },
  {
    id: VIP_CUSTOM_MODEL_ANNOUNCEMENT_ID,
    tone: "blue",
    category: "Hệ thống",
    pinned: true,
    title: "Đặc quyền User VIP: Liên hệ Admin vẽ mô hình 3D thường dùng",
    body: "Đối với các User VIP, các bạn có thể liên hệ trực tiếp Admin để yêu cầu vẽ mô hình 3D mà bạn thường dùng (chai, lon, hộp, túi...). Gửi thông số hoặc mẫu tham khảo qua trang Liên hệ hay khung Góp ý để được hỗ trợ dựng riêng.",
    titleEn: "VIP Perk: Contact Admin for Custom 3D Models You Frequently Use",
    bodyEn: "For VIP users: you can contact Admin directly to request custom 3D packaging models that you use frequently. Share your reference or dimensions via the Contact page or Feedback box!",
    ctaLabel: "Liên hệ Admin",
    ctaLabelEn: "Contact Admin",
    url: "/contact",
    time: "27/11/2026",
    unread: true,
  },
  {
    id: UI_WEB_OPTIMIZATION_ANNOUNCEMENT_ID,
    tone: "blue",
    category: "Hệ thống",
    pinned: true,
    title: "Cập nhật giao diện, tối ưu web",
    body: "Làm mới bố cục trang chủ trực quan hơn, bổ sung thanh tìm kiếm & bộ lọc danh mục cho kho Mockup 3D và chuyển toàn bộ hình ảnh sang định dạng WebP siêu nhẹ giúp tăng tốc độ tải trang.",
    titleEn: "UI Refresh & Web Performance Optimization",
    bodyEn: "Refreshed the homepage layout for cleaner visual browsing, added instant search & category filtering to the 3D Mockup catalog, and optimized visual assets to lightweight WebP for faster page loads.",
    ctaLabel: "Khám phá kho Mockup",
    ctaLabelEn: "Browse 3D Mockups",
    url: "/mockups",
    time: "03/12/2026",
    unread: true,
  },
  {
    id: "release-cad-boxes",
    tone: "mint",
    category: "Tính năng mới",
    pinned: true,
    title: "Ra mắt Hộp CAD 3D: FEFCO 0201, 0201E & Vách tổ ong",
    body: "Thiết kế thùng carton nắp trên FEFCO 0201, thùng carton mở hông FEFCO 0201E, khay trưng bày FEFCO 0421 và hộp cứng 2 mảnh có vách ngăn tổ ong tự động xếp sản phẩm — xuất bản vẽ Dieline 1:1 mm (SVG, DXF, PDF).",
    titleEn: "Parametric 3D Boxes: FEFCO 0201, 0201E & Honeycomb Dividers",
    bodyEn: "Design top-open FEFCO 0201 shipping cartons, side-open FEFCO 0201E cartons, FEFCO 0421 display trays, and luxury 2-piece rigid boxes with automatic product packing, honeycomb dividers, and 1:1 mm SVG/DXF/PDF dielines.",
    ctaLabel: "Mở Studio hộp CAD",
    ctaLabelEn: "Open CAD Box Studio",
    url: "/studio?domain=packaging#workspace",
    time: "26/11/2026",
    unread: true,
  },
]);
