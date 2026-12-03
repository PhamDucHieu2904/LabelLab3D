import type { UiLocale } from "@/lib/i18n/locale";
import { EXTENDED_SEO_MOCKUP_PAGES } from "./mockups-extended";

export type SeoMockupCategoryId =
  | "cans"
  | "packaging-cad"
  | "cartons"
  | "glass-bottles"
  | "pet-bottles"
  | "pp-bottles"
  | "cups-pouches";

export interface SeoMockupVariantLink {
  readonly labelEn: string;
  readonly labelVi: string;
  readonly spec: string;
  readonly studioHref: string;
}

export interface SeoMockupFaq {
  readonly q: string;
  readonly a: string;
}

export interface SeoMockupSpecRow {
  readonly labelEn: string;
  readonly labelVi: string;
  readonly valueEn: string;
  readonly valueVi: string;
}

export interface SeoMockupPageEntry {
  readonly slug: string;
  readonly category: SeoMockupCategoryId;
  /** Broad category-overview SEO page; stays indexed via header link while individual model cards fill the /mockups grid. */
  readonly isCategoryHub?: boolean;
  readonly studioHref: string;
  readonly poster: string;
  readonly ogImage?: string;
  readonly priority: number;
  readonly code?: string;
  readonly capacityBadgeEn: string;
  readonly capacityBadgeVi: string;
  readonly titleEn: string;
  readonly titleVi: string;
  readonly metaTitleEn: string;
  readonly metaTitleVi: string;
  readonly metaDescriptionEn: string;
  readonly metaDescriptionVi: string;
  readonly h1En: string;
  readonly h1Vi: string;
  readonly introEn: string;
  readonly introVi: string;
  readonly keywordsEn: readonly string[];
  readonly keywordsVi: readonly string[];
  readonly highlightsEn: readonly string[];
  readonly highlightsVi: readonly string[];
  readonly specs: readonly SeoMockupSpecRow[];
  readonly variants?: readonly SeoMockupVariantLink[];
  readonly faqsEn: readonly SeoMockupFaq[];
  readonly faqsVi: readonly SeoMockupFaq[];
  readonly relatedSlugs: readonly string[];
}

export interface SeoMockupCategoryMeta {
  readonly id: SeoMockupCategoryId;
  readonly nameEn: string;
  readonly nameVi: string;
  readonly descriptionEn: string;
  readonly descriptionVi: string;
}

export const SEO_MOCKUP_CATEGORIES: readonly SeoMockupCategoryMeta[] = Object.freeze([
  {
    id: "cans",
    nameEn: "Aluminum Beverage Can Mockups",
    nameVi: "Mockup Lon Nhôm Đồ Uống 3D",
    descriptionEn:
      "Photorealistic 3D aluminum can mockups from 180 mL mini cans and 250 mL slim cans to 330 mL standard, 330 mL sleek (320 mL), and 500 mL tallboy cans.",
    descriptionVi:
      "Thư viện mockup lon nhôm 3D chân thực từ lon mini 180 mL, lon cao 250 mL slim đến lon tiêu chuẩn 330 mL, lon cao 330 mL sleek (320 mL) và lon bia 500 mL.",
  },
  {
    id: "packaging-cad",
    nameEn: "Parametric CAD Boxes, Trays & Cartons (1:1 mm)",
    nameVi: "Hộp Giấy, Khay Trưng Bày & Thùng Carton CAD (1:1 mm)",
    descriptionEn:
      "Enter custom millimeter dimensions (L × W × H), animate 3D folding, wrap artwork on every panel, and export print-ready 1:1 mm PDF, SVG, and DXF dielines.",
    descriptionVi:
      "Nhập kích thước chính xác theo milimét (Dài × Rộng × Cao), xem mô phỏng gấp 3D trực tiếp, dán thiết kế lên từng mặt và xuất khuôn bế CAD 1:1 PDF, SVG, DXF.",
  },
  {
    id: "cartons",
    nameEn: "Aseptic Drink Carton Mockups (Tetra Prisma)",
    nameVi: "Mockup Hộp Giấy Tiệt Trùng (Tetra Prisma)",
    descriptionEn:
      "Octagonal aseptic beverage cartons with over-edge screw caps and verified 1:1 mm keylines for milk, juice, and plant-based drinks.",
    descriptionVi:
      "Mockup hộp giấy 8 cạnh tiệt trùng kèm nắp vặn và khung keyline chuẩn 1:1 mm cho sữa tươi, nước ép trái cây và sữa hạt.",
  },
  {
    id: "glass-bottles",
    nameEn: "Glass Beverage Bottle Mockups",
    nameVi: "Mockup Chai Thủy Tinh 3D (280 mL – 485 mL)",
    descriptionEn:
      "Refractive 3D glass bottles from 280 mL coffee latte and 290 mL screw/pull-cap basil & chia bottles to 300 mL beaded glass and 485 mL dairy/kombucha bottles.",
    descriptionVi:
      "Chai thủy tinh 3D khúc xạ thực đầy đủ từ 280 mL cà phê latte, 290 mL nắp vặn & nắp giật (hạt é, hạt chia, sữa), 300 mL vân hạt nổi đến 485 mL cỡ lớn.",
  },
  {
    id: "pet-bottles",
    nameEn: "PET Plastic Bottle Mockups",
    nameVi: "Mockup Chai Nhựa PET 3D (320 mL – 1.5 Lít)",
    descriptionEn:
      "Crystal-clear 3D PET bottles across 320 mL, 325 mL, 330 mL sparkling energy, 350 mL, 500 mL, 1 L (2 styles), and 1.5 L with short and full-sleeve labels.",
    descriptionVi:
      "Chai nhựa PET trong suốt 3D đủ dung tích 320 mL, 325 mL, 330 mL tăng lực có gas, 350 mL, 500 mL, 1 Lít (2 dáng) và 1.5 Lít kèm nhãn ngắn & nhãn full thân.",
  },
  {
    id: "pp-bottles",
    nameEn: "PP Opaque Plastic Bottle Mockups",
    nameVi: "Mockup Chai Nhựa PP Đục 3D (500 mL – 2 Lít)",
    descriptionEn:
      "Satin-finish opaque PP / HDPE bottles in 500 mL (2 styles), 1 L (2 styles), 1.25 L, and 2 L with customizable bottle body and cap colors.",
    descriptionVi:
      "Chai nhựa PP / HDPE trắng đục 3D đầy đủ 500 mL (2 dáng), 1 Lít (2 dáng), 1.25 Lít và 2 Lít, đổi màu thân nhựa và màu nắp linh hoạt.",
  },
  {
    id: "cups-pouches",
    nameEn: "Paper Coffee Cups & Flexible Stick Packs",
    nameVi: "Mockup Ly Giấy Cà Phê & Gói Stick Pack",
    descriptionEn:
      "Takeaway coffee paper cups from 4 oz to 22 oz with conical fan dielines and heat sleeves, plus 18 g 3-in-1 coffee stick packs.",
    descriptionVi:
      "Ly giấy cà phê mang đi từ 4 oz đến 22 oz kèm dieline hình quạt & quai giấy cách nhiệt, cùng gói cà phê stick pack 18g chuẩn khuôn in.",
  },
]);

export const CORE_SEO_MOCKUP_PAGES: readonly SeoMockupPageEntry[] = Object.freeze([
  // ==================== ALUMINUM CANS ====================
  {
    slug: "330ml-can-mockup",
    category: "cans",
    studioHref: "/studio?model=can-mango#workspace",
    poster: "/models/cans/posters/can-330.webp",
    priority: 0.92,
    code: "330 mL · 11.2 / 12 oz",
    capacityBadgeEn: "330 mL Standard Can",
    capacityBadgeVi: "Lon 330 mL Tiêu chuẩn",
    titleEn: "330 mL Can Mockup 3D",
    titleVi: "Mockup Lon 330 mL 3D",
    metaTitleEn: "330 mL Can Mockup 3D — Free Online Aluminum Soda & Beer Can Generator",
    metaTitleVi: "Mockup Lon 330 mL 3D Online — Tạo Mockup Lon Nhôm Nước Ngọt & Bia 8K",
    metaDescriptionEn:
      "Create photorealistic 330 mL standard aluminum can mockups (11.2 oz / 12 oz) right in your browser. Upload your 216×114 mm label, add condensation droplets, switch matte or metallic finishes, and export up to 8K PNG.",
    metaDescriptionVi:
      "Tạo mockup lon nhôm 330 mL tiêu chuẩn 3D ngay trên trình duyệt. Tải lên nhãn 216×114 mm, thêm giọt nước lạnh, tùy chỉnh bề mặt mờ/ánh kim và xuất ảnh PNG tách nền tới 8K.",
    h1En: "330 mL Standard Aluminum Can Mockup (3D Online)",
    h1Vi: "Mockup Lon Nhôm 330 mL Tiêu Chuẩn 3D Trực Tuyến",
    introEn:
      "Design and render a classic 330 mL standard aluminum beverage can (216 × 114 mm wrap area) directly in WebGL without Photoshop PSDs or Blender plugins. Ideal for craft beer, soda, sparkling water, juice, and RTD cocktails.",
    introVi:
      "Thiết kế và render lon nhôm tiêu chuẩn 330 mL (khổ nhãn 216 × 114 mm) trực tiếp trên trình duyệt bằng WebGL mà không cần Photoshop PSD hay phần mềm 3D nặng. Phù hợp cho bia thủ công, nước ngọt, nước trái cây và đồ uống đóng lon.",
    keywordsEn: [
      "330 ml can mockup",
      "330ml aluminum can mockup",
      "330ml soda can mockup 3D",
      "330ml beer can mockup online",
      "12 oz standard can mockup",
      "free 3D can mockup generator",
      "beverage can mockup 8K PNG",
    ],
    keywordsVi: [
      "mockup lon 330ml",
      "mockup lon nhôm 330ml 3D",
      "mockup lon bia 330ml",
      "mockup lon nước ngọt 330ml",
      "tạo mockup lon 3D online",
      "kích thước nhãn lon 330ml",
    ],
    highlightsEn: [
      "Calibrated 216 × 114 mm 360° seamless cylindrical label wrap",
      "Real-time PBR metallic aluminum, matte shrink-sleeve, or glossy varnish finishes",
      "Toggle cold condensation water droplets, custom tab/lid colors, and studio lighting",
      "Export transparent-background PNG up to 8K or share an interactive 3D review link",
    ],
    highlightsVi: [
      "Khổ nhãn chuẩn 216 × 114 mm bọc tròn 360° không lệch mép nối",
      "Tùy chỉnh chất liệu nhôm ánh kim, màng co mờ hoặc phủ bóng PBR thời gian thực",
      "Bật/tắt hiệu ứng giọt sương lạnh, đổi màu nắp/khoen kéo và ánh sáng studio",
      "Xuất ảnh PNG tách nền độ phân giải lên tới 8K hoặc gửi link duyệt mẫu 3D tương tác",
    ],
    specs: [
      { labelEn: "Capacity", labelVi: "Dung tích", valueEn: "330 mL (11.2 fl oz / EU & Global standard)", valueVi: "330 mL (Chuẩn lon tiêu chuẩn phổ biến toàn cầu)" },
      { labelEn: "Label Print Area", labelVi: "Khổ nhãn in (Dieline)", valueEn: "216 × 114 mm (360° wrap)", valueVi: "216 × 114 mm (Bọc tròn 360°)" },
      { labelEn: "Bottom Print Disc", labelVi: "Đường kính in đáy lon", valueEn: "Ø 44 mm (date code / batch preview)", valueVi: "Ø 44 mm (hiển thị hạn sử dụng / mã lô)" },
      { labelEn: "Export Formats", labelVi: "Định dạng xuất", valueEn: "2K / 4K / 8K Transparent PNG & 3D Share Link", valueVi: "PNG tách nền 2K / 4K / 8K & Link xem 3D" },
    ],
    faqsEn: [
      {
        q: "What is the exact label size for the 330 mL standard can mockup?",
        a: "The 330 mL standard can in HyperMockup uses a 216 × 114 mm wrap area. You can drop in any PNG, JPG, or SVG artwork and visually align seam position and scaling inside the live 2D/3D editor.",
      },
      {
        q: "Can I pack this 330 mL can inside a 12-pack or 24-pack tray or carton?",
        a: "Yes. After saving your 330 mL can project in Studio, open the Parametric Packaging CAD workspace (FEFCO 0421 Display Tray, FEFCO 0201E Beer Case, or ECMA A10 4-Can Carton) and pack your exact branded cans inside with one click.",
      },
      {
        q: "Do I need Photoshop or Blender to use this 330 mL can mockup?",
        a: "No. HyperMockup runs 100% in your web browser using WebGL2 PBR rendering—just upload your flat label artwork and export crisp transparent PNG renders.",
      },
    ],
    faqsVi: [
      {
        q: "Kích thước nhãn chuẩn của mẫu mockup lon 330 mL là bao nhiêu?",
        a: "Mẫu lon 330 mL tiêu chuẩn trên HyperMockup có vùng in nhãn 216 × 114 mm. Bạn chỉ cần tải file PNG, JPG hoặc SVG và căn chỉnh trực tiếp trên khung 2D/3D.",
      },
      {
        q: "Có thể xếp lon 330 mL này vào khay trưng bày hoặc thùng 24 lon không?",
        a: "Có. Sau khi lưu dự án lon 330 mL trong Studio, bạn chỉ cần chuyển sang mục Hộp & Khay CAD (Khay FEFCO 0421, Thùng bia FEFCO 0201E hoặc Hộp 4 lon ECMA A10) để tự động xếp lon đã dán nhãn vào bên trong.",
      },
      {
        q: "Xuất ảnh mockup lon 330 mL có bị dính nền trắng không?",
        a: "Không. Bạn có thể bật chế độ nền trong suốt (Transparent PNG) ở độ phân giải 2K, 4K hoặc 8K để ghép thẳng vào thiết kế banner, sàn TMĐT và catalogue.",
      },
    ],
    relatedSlugs: ["330ml-sleek-can-mockup", "250ml-slim-can-mockup", "500ml-can-mockup", "tray-mockup", "beer-case-carton-mockup", "seal-end-carton-mockup"],
  },

  {
    slug: "330ml-sleek-can-mockup",
    category: "cans",
    studioHref: "/studio?model=can-320#workspace",
    poster: "/models/cans/posters/can-320.webp",
    priority: 0.92,
    code: "330 mL Sleek · 320 mL Can",
    capacityBadgeEn: "330 mL Sleek / 320 mL Can",
    capacityBadgeVi: "Lon Cao 330 mL Sleek / 320 mL",
    titleEn: "330 mL Sleek Can (320 mL) Mockup 3D",
    titleVi: "Mockup Lon Cao 330 mL Sleek (Lon 320 mL)",
    metaTitleEn: "330 mL Sleek Can Mockup (320 mL Tall Can) — Online 3D Generator",
    metaTitleVi: "Mockup Lon Cao 330 mL Sleek (Lon 320 mL) 3D — Render Chuẩn Studio",
    metaDescriptionEn:
      "Create photorealistic 330 mL sleek can & 320 mL tall aluminum can mockups (11.2 / 12 oz sleek format, 192×143 mm label) online in 3D. Customize metallic foil, matte finish, cold droplets, and export up to 8K PNG.",
    metaDescriptionVi:
      "Tạo mockup lon cao 330 mL sleek / lon nhôm 320 mL 3D trực tuyến chuẩn khổ nhãn 192×143 mm. Tùy chỉnh ánh kim, phủ mờ, giọt sương lạnh và xuất ảnh PNG tách nền lên tới 8K.",
    h1En: "330 mL Sleek Can & 320 mL Tall Can Mockup (3D Online)",
    h1Vi: "Mockup Lon Cao 330 mL Sleek (Lon 320 mL) 3D Online",
    introEn:
      "The tall, narrow-diameter 330 mL sleek can (widely manufactured as the 320 mL / 330 mL sleek beverage can across Europe, North America, and Asia) is the #1 choice for modern sodas, hard seltzers, kombucha, iced tea, and premium energy drinks. Wrap your 192 × 143 mm artwork live in 3D.",
    introVi:
      "Dáng lon cao thon gọn 330 mL sleek (thường gọi là lon cao 320 mL tại Việt Nam & châu Á, và 330 mL sleek can / 12 oz sleek can tại châu Âu & Mỹ) là lựa chọn hàng đầu cho nước ngọt thế hệ mới, trà đóng lon, kombucha, soda và nước giải khát cao cấp. Bọc nhãn 192 × 143 mm trực tiếp trên mô hình 3D.",
    keywordsEn: [
      "330 ml sleek can mockup",
      "330ml sleek can mockup 3D",
      "320 ml can mockup",
      "320ml aluminum can mockup",
      "12 oz sleek can mockup",
      "tall sleek beverage can mockup",
      "hard seltzer can mockup 3D",
      "kombucha sleek can mockup",
    ],
    keywordsVi: [
      "mockup lon 320ml",
      "mockup lon cao 330ml sleek",
      "mockup lon 330ml cao",
      "mockup lon nhôm 320ml 3D",
      "mockup lon nước ngọt dáng cao",
      "kích thước nhãn lon 320ml",
    ],
    highlightsEn: [
      "True sleek-can silhouette (192 × 143 mm label print area) matching 330 mL sleek & 320 mL cans",
      "Realistic brushed aluminum neck, pull-tab lid, and customizable metallic/matte ink response",
      "Instant studio lighting presets, droplet condensation, and interactive 360° orbit",
      "One-click bottle & can packing into 12-pack/24-pack display trays and side-open cartons",
    ],
    highlightsVi: [
      "Tỉ lệ dáng lon cao sleek chuẩn thực tế (khổ nhãn 192 × 143 mm) dùng chung cho cả lon 330 mL sleek và lon 320 mL",
      "Cổ lon nhôm phay xước, nắp bật chân thực, chỉnh độ bóng mờ và ánh kim linh hoạt",
      "Ánh sáng studio chuẩn PBR, hiệu ứng đọng sương lạnh và xoay 360° mượt mà",
      "Hỗ trợ xếp tự động vào khay trưng bày 12/24 lon và thùng carton mở hông",
    ],
    specs: [
      { labelEn: "Format", labelVi: "Quy cách lon", valueEn: "330 mL Sleek Can / 320 mL Tall Can (202/211 sleek profile)", valueVi: "Lon cao 330 mL Sleek / Lon 320 mL (Dáng thon cao)" },
      { labelEn: "Label Print Area", labelVi: "Khổ nhãn in (Dieline)", valueEn: "192 × 143 mm (360° wrap)", valueVi: "192 × 143 mm (Bọc tròn 360°)" },
      { labelEn: "Bottom Print Disc", labelVi: "Đường kính in đáy lon", valueEn: "Ø 41 mm", valueVi: "Ø 41 mm" },
      { labelEn: "Export Quality", labelVi: "Chất lượng xuất file", valueEn: "Up to 8K Transparent PNG + Interactive 3D Link", valueVi: "PNG tách nền tới 8K + Link duyệt mẫu 3D" },
    ],
    faqsEn: [
      {
        q: "Are a 330 mL sleek can and a 320 mL can the same silhouette?",
        a: "Yes. Across Asia and export OEM bottling lines, the tall sleek 58 mm diameter aluminum can is filled to 320 mL or 330 mL depending on market regulations, sharing virtually the same tall sleek proportions (192 × 143 mm wrap).",
      },
      {
        q: "How is a 330 mL sleek can different from a 330 mL standard can?",
        a: "A 330 mL standard can is wider and shorter (216 × 114 mm wrap), whereas a 330 mL sleek / 320 mL can is taller and slimmer (192 × 143 mm wrap), giving beverage brands a modern, ergonomic shelf presence.",
      },
      {
        q: "Can I render metallic foil or matte tactile labels on the sleek can?",
        a: "Yes. Adjust the label Metalness and Roughness sliders inside Studio to simulate direct-to-can metallic print, glossy varnish, or soft-touch matte shrink sleeves.",
      },
    ],
    faqsVi: [
      {
        q: "Lon 330 mL sleek và lon 320 mL khác nhau điểm nào?",
        a: "Cả hai đều sử dụng chung dáng lon nhôm cao thon (sleek can, khổ nhãn 192 × 143 mm). Tại thị trường Việt Nam và châu Á thường định lượng 320 mL, trong khi thị trường châu Âu/Mỹ gọi là 330 mL sleek can hoặc 12 oz sleek can.",
      },
      {
        q: "Khổ nhãn lon 320 mL / 330 mL sleek trên HyperMockup là bao nhiêu?",
        a: "Vùng bọc nhãn chuẩn của mẫu này là 192 × 143 mm. Bạn có thể kéo thả trực tiếp file thiết kế PNG/JPG/SVG vào khung chỉnh sửa 2D và xem ngay trên lon 3D.",
      },
      {
        q: "Tôi có thể đổi màu nắp lon và khoen kéo không?",
        a: "Có. Trong thanh thuộc tính của Studio, bạn tùy chỉnh được màu nắp lon, độ bóng kim loại và hiệu ứng giọt nước lạnh đọng trên thân lon.",
      },
    ],
    relatedSlugs: ["330ml-can-mockup", "250ml-slim-can-mockup", "500ml-can-mockup", "tray-mockup", "beer-case-carton-mockup"],
  },

  {
    slug: "250ml-slim-can-mockup",
    category: "cans",
    studioHref: "/studio?model=can-250-slim#workspace",
    poster: "/models/cans/posters/can-250.webp",
    priority: 0.88,
    code: "250 mL · 8.4 oz Slim",
    capacityBadgeEn: "250 mL Slim Can",
    capacityBadgeVi: "Lon Cao 250 mL Slim",
    titleEn: "250 mL Slim Can Mockup 3D",
    titleVi: "Mockup Lon Cao 250 mL Slim 3D",
    metaTitleEn: "250 mL Slim Can Mockup 3D (8.4 oz Energy Drink Can) — Online Studio",
    metaTitleVi: "Mockup Lon Cao 250 mL Slim 3D (Lon Nước Tăng Lực) — Xuất Ảnh 8K",
    metaDescriptionEn:
      "Create 3D 250 mL slim aluminum can mockups (8.4 fl oz energy drink, sparkling water & iced coffee can, 177×131 mm wrap) in your browser. Render 8K transparent PNGs in seconds.",
    metaDescriptionVi:
      "Tạo mockup lon nhôm cao 250 mL slim 3D (lon nước tăng lực, nước yến, cà phê lon 8.4 oz, khổ nhãn 177×131 mm) ngay trên trình duyệt. Xuất PNG tách nền sắc nét tới 8K.",
    h1En: "250 mL Slim Energy Drink Can Mockup (8.4 oz · 3D)",
    h1Vi: "Mockup Lon Nhôm 250 mL Slim 3D (Nước Tăng Lực / Giải Khát)",
    introEn:
      "Showcase energy drinks, sparkling tonics, vitamin waters, and iced coffee brands on an ultra-slim 250 mL (8.4 oz) aluminum can mockup with a 177 × 131 mm full-wrap label.",
    introVi:
      "Trình diễn thiết kế nhãn nước tăng lực, nước giải khát có gas, cà phê đóng lon và thực phẩm bổ sung trên mẫu lon cao 250 mL slim chuẩn khổ nhãn 177 × 131 mm.",
    keywordsEn: [
      "250 ml slim can mockup",
      "250ml energy drink can mockup",
      "8.4 oz slim can mockup 3D",
      "slim aluminum can mockup online",
      "250ml beverage can mockup",
    ],
    keywordsVi: [
      "mockup lon 250ml slim",
      "mockup lon nước tăng lực 250ml",
      "mockup lon cao 250ml 3D",
      "kích thước nhãn lon 250ml slim",
    ],
    highlightsEn: [
      "Authentic 250 mL / 8.4 oz slim silhouette with 177 × 131 mm wrap area",
      "High-contrast metallic specular highlights ideal for energy drink graphics",
      "Supports condensation droplets, studio lighting moods, and transparent 8K PNG",
      "Compatible with 4-can ECMA A10 multipack cartons and display trays",
    ],
    highlightsVi: [
      "Dáng lon slim 250 mL / 8.4 oz chuẩn quốc tế với khổ nhãn 177 × 131 mm",
      "Phản xạ kim loại sắc nét, nổi bật cho thiết kế nước tăng lực & đồ uống cao cấp",
      "Hỗ trợ giọt nước lạnh, ánh sáng studio và xuất PNG tách nền tới 8K",
      "Tương thích xếp lốc 4 lon (ECMA A10) và khay trưng bày FEFCO 0421",
    ],
    specs: [
      { labelEn: "Capacity", labelVi: "Dung tích", valueEn: "250 mL (8.4 fl oz Slim)", valueVi: "250 mL (Dáng Slim 8.4 oz)" },
      { labelEn: "Label Print Area", labelVi: "Khổ nhãn in", valueEn: "177 × 131 mm", valueVi: "177 × 131 mm" },
      { labelEn: "Bottom Print Disc", labelVi: "Đường kính in đáy", valueEn: "Ø 41 mm", valueVi: "Ø 41 mm" },
      { labelEn: "Export", labelVi: "Định dạng xuất", valueEn: "2K / 4K / 8K PNG & 3D Share Link", valueVi: "PNG 2K / 4K / 8K & Link 3D" },
    ],
    faqsEn: [
      {
        q: "Does this 250 mL slim can match standard Red Bull / energy drink can proportions?",
        a: "Yes. The 250 mL slim model matches the classic 8.4 fl oz slim energy drink format with a 177 × 131 mm wrap surface.",
      },
      {
        q: "Can I compare 250 mL Slim against 250 mL Short in Studio?",
        a: "Yes. Both 250 mL Slim and 250 mL Short aluminum cans are included in HyperMockup Studio so you can test your label on both silhouettes.",
      },
    ],
    faqsVi: [
      {
        q: "Mẫu lon 250 mL slim có đúng tỉ lệ lon nước tăng lực phổ biến không?",
        a: "Đúng. Mô hình 250 mL slim được dựng đúng tỉ lệ chuẩn lon tăng lực 8.4 oz quốc tế với vùng in nhãn 177 × 131 mm.",
      },
      {
        q: "Tôi có thể chuyển nhanh giữa lon 250 mL cao (slim) và 250 mL lùn (short) không?",
        a: "Có. Cả hai mẫu lon 250 mL slim và 250 mL short đều có sẵn trong thư viện Lon nhôm của Studio.",
      },
    ],
    relatedSlugs: ["250ml-short-can-mockup", "330ml-sleek-can-mockup", "330ml-can-mockup", "180ml-mini-can-mockup", "seal-end-carton-mockup"],
  },

  {
    slug: "250ml-short-can-mockup",
    category: "cans",
    studioHref: "/studio?model=can-250-short#workspace",
    poster: "/models/cans/posters/can-250-short.webp",
    priority: 0.84,
    code: "250 mL Short · Stubby",
    capacityBadgeEn: "250 mL Short Can",
    capacityBadgeVi: "Lon Lùn 250 mL (Short)",
    titleEn: "250 mL Short / Stubby Can Mockup 3D",
    titleVi: "Mockup Lon Lùn 250 mL (Short Can) 3D",
    metaTitleEn: "250 mL Short Can Mockup (Stubby Aluminum Can 3D) — Online Generator",
    metaTitleVi: "Mockup Lon Lùn 250 mL 3D — Lon Nước Tăng Lực & Nước Ép Short Can",
    metaDescriptionEn:
      "Render photorealistic 250 mL short / stubby aluminum can mockups (216×90 mm label) online in 3D. Ideal for Asian energy drinks, iced tea, fruit juice, and compact beverage cans.",
    metaDescriptionVi:
      "Tạo mockup lon nhôm lùn 250 mL (short can, khổ nhãn 216×90 mm) 3D online. Phù hợp cho nước tăng lực, nước yến, nước trái cây đóng lon nhỏ gọn.",
    h1En: "250 mL Short / Stubby Aluminum Can Mockup (3D)",
    h1Vi: "Mockup Lon Nhôm Lùn 250 mL (Short Can) 3D",
    introEn:
      "Designed for compact standard-diameter beverage cans (216 × 90 mm label area)—widely used for fruit juices, grass jelly, bird's nest drinks, and classic short energy cans.",
    introVi:
      "Thiết kế dành cho dòng lon đường kính tiêu chuẩn dáng thấp (khổ nhãn 216 × 90 mm) — rất phổ biến cho nước tăng lực lon lùn, nước yến, sương sáo và nước trái cây đóng lon.",
    keywordsEn: [
      "250 ml short can mockup",
      "stubby can mockup 3D",
      "short aluminum can mockup",
      "250ml juice can mockup",
      "compact beverage can mockup",
    ],
    keywordsVi: [
      "mockup lon lùn 250ml",
      "mockup lon 250ml short",
      "mockup lon nước yến 250ml",
      "mockup lon nước tăng lực lùn",
    ],
    highlightsEn: [
      "Standard-diameter 250 mL short/stubby profile with 216 × 90 mm print wrap",
      "Crisp aluminum seam, beveled top rim, and metallic pull-tab geometry",
      "Export transparent 2K/4K/8K PNGs and live 3D review links",
    ],
    highlightsVi: [
      "Tỉ lệ lon lùn 250 mL đường kính tiêu chuẩn, khổ nhãn 216 × 90 mm",
      "Mép cuốn nhôm, gờ vai lon và khoen bật sắc nét ở góc cận cảnh",
      "Xuất ảnh PNG tách nền 2K/4K/8K và link xem 3D cho khách hàng duyệt mẫu",
    ],
    specs: [
      { labelEn: "Capacity", labelVi: "Dung tích", valueEn: "250 mL Short (Stubby standard diameter)", valueVi: "250 mL dáng lùn (đường kính tiêu chuẩn)" },
      { labelEn: "Label Print Area", labelVi: "Khổ nhãn in", valueEn: "216 × 90 mm", valueVi: "216 × 90 mm" },
      { labelEn: "Bottom Print Disc", labelVi: "Đường kính in đáy", valueEn: "Ø 42 mm", valueVi: "Ø 42 mm" },
    ],
    faqsEn: [
      {
        q: "What is the label wrap size for the 250 mL short can?",
        a: "It uses a 216 × 90 mm wrap—same circumference as a 330 mL standard can, with a shorter 90 mm printable height.",
      },
    ],
    faqsVi: [
      {
        q: "Khổ nhãn của lon lùn 250 mL là bao nhiêu?",
        a: "Lon lùn 250 mL có khổ nhãn 216 × 90 mm (cùng chu vi với lon 330 mL tiêu chuẩn nhưng chiều cao thân lon thấp gọn hơn).",
      },
    ],
    relatedSlugs: ["250ml-slim-can-mockup", "180ml-mini-can-mockup", "330ml-can-mockup", "tray-mockup"],
  },

  {
    slug: "500ml-can-mockup",
    category: "cans",
    studioHref: "/studio?model=can-500#workspace",
    poster: "/models/cans/posters/can-500.webp",
    priority: 0.89,
    code: "500 mL · 16.9 oz Tallboy",
    capacityBadgeEn: "500 mL Tallboy Can",
    capacityBadgeVi: "Lon Cao 500 mL (Lon Bia)",
    titleEn: "500 mL Tallboy Beer & Beverage Can Mockup 3D",
    titleVi: "Mockup Lon Nhôm 500 mL (Lon Bia / Đồ Uống) 3D",
    metaTitleEn: "500 mL Can Mockup 3D (16.9 oz Tallboy Beer & Energy Can) — Online",
    metaTitleVi: "Mockup Lon 500 mL 3D Online — Mockup Lon Bia & Nước Tăng Lực Tallboy",
    metaDescriptionEn:
      "Create photorealistic 500 mL (16.9 oz / 16 oz pint) tallboy aluminum beer and energy drink can mockups online. Upload your 216×166 mm label, add ice-cold droplets, and render up to 8K PNG.",
    metaDescriptionVi:
      "Tạo mockup lon nhôm 500 mL 3D (lon bia tallboy, nước tăng lực 16 oz, khổ nhãn 216×166 mm) ngay trên web. Thêm giọt sương lạnh và xuất ảnh PNG tách nền tới 8K.",
    h1En: "500 mL Tallboy Aluminum Can Mockup (Beer & Energy · 3D)",
    h1Vi: "Mockup Lon Nhôm 500 mL 3D (Lon Bia / Nước Tăng Lực)",
    introEn:
      "Present craft beer, lager, cider, and 16 oz / 500 mL energy drinks on a full-height 500 mL tallboy aluminum can (216 × 166 mm print area) with physically accurate aluminum reflections and condensation droplets.",
    introVi:
      "Trình bày thiết kế bia thủ công, bia lager, cider và nước tăng lực dung tích lớn trên mô hình lon nhôm 500 mL chuẩn tỉ lệ (khổ nhãn 216 × 166 mm) với ánh kim và giọt sương lạnh chân thực.",
    keywordsEn: [
      "500 ml can mockup",
      "500ml beer can mockup 3D",
      "tallboy can mockup",
      "16 oz beer can mockup",
      "500ml energy drink can mockup",
      "craft beer can mockup online",
    ],
    keywordsVi: [
      "mockup lon 500ml",
      "mockup lon bia 500ml 3D",
      "mockup lon nước tăng lực 500ml",
      "kích thước nhãn lon 500ml",
    ],
    highlightsEn: [
      "Full 216 × 166 mm tallboy wrap area for craft beer & 16 oz / 500 mL beverages",
      "Instant matte craft-label, glossy varnish, or metallic bare-aluminum effects",
      "Pack directly into a 24-can FEFCO 0201E side-open beer case in Studio",
    ],
    highlightsVi: [
      "Khổ nhãn lớn 216 × 166 mm chuẩn lon bia & đồ uống 500 mL",
      "Hỗ trợ hiệu ứng nhãn giấy nhám craft, phủ bóng hoặc in ánh kim trực tiếp lên nhôm",
      "Xếp trực tiếp vào thùng bia mở hông 24 lon FEFCO 0201E ngay trong Studio",
    ],
    specs: [
      { labelEn: "Capacity", labelVi: "Dung tích", valueEn: "500 mL (16.9 fl oz · Tallboy / Pint format)", valueVi: "500 mL (Lon cao Tallboy)" },
      { labelEn: "Label Print Area", labelVi: "Khổ nhãn in", valueEn: "216 × 166 mm", valueVi: "216 × 166 mm" },
      { labelEn: "Bottom Print Disc", labelVi: "Đường kính in đáy", valueEn: "Ø 42 mm", valueVi: "Ø 42 mm" },
    ],
    faqsEn: [
      {
        q: "Can I use the 500 mL can mockup for US 16 oz craft beer cans?",
        a: "Yes. Both 16 oz (473 mL) and 500 mL tallboy cans share the same 66 mm standard body diameter and dramatic tall silhouette, making the 216 × 166 mm wrap ideal for craft beer presentations.",
      },
    ],
    faqsVi: [
      {
        q: "Lon 500 mL có xếp được vào thùng bia 24 lon trong Studio không?",
        a: "Có. Mẫu thùng bia mở ngang FEFCO 0201E có sẵn preset kích thước chuẩn cho thùng 24 lon 500 mL.",
      },
    ],
    relatedSlugs: ["330ml-can-mockup", "330ml-sleek-can-mockup", "beer-case-carton-mockup", "tray-mockup"],
  },

  {
    slug: "180ml-mini-can-mockup",
    category: "cans",
    studioHref: "/studio?model=can-180#workspace",
    poster: "/models/cans/posters/can-180.webp",
    priority: 0.82,
    code: "180 mL · 6 oz Mini",
    capacityBadgeEn: "180 mL Mini Can",
    capacityBadgeVi: "Lon Mini 180 mL",
    titleEn: "180 mL Mini Aluminum Can Mockup 3D",
    titleVi: "Mockup Lon Nhôm Mini 180 mL 3D",
    metaTitleEn: "180 mL Mini Can Mockup 3D (6 oz Coffee & Juice Shot Can) — Online",
    metaTitleVi: "Mockup Lon Mini 180 mL 3D — Lon Cà Phê Sữa & Nước Trái Cây Đóng Lon",
    metaDescriptionEn:
      "Generate 3D 180 mL mini aluminum can mockups (6 oz RTD coffee, juice shot & mixer can, 170×107 mm wrap) right in your browser with transparent 8K PNG export.",
    metaDescriptionVi:
      "Tạo mockup lon nhôm mini 180 mL 3D (lon cà phê uống liền, nước ép, mixer 6 oz, khổ nhãn 170×107 mm) ngay trên trình duyệt, xuất PNG tách nền tới 8K.",
    h1En: "180 mL Mini Aluminum Can Mockup (RTD Coffee & Mixer · 3D)",
    h1Vi: "Mockup Lon Nhôm Mini 180 mL 3D (Cà Phê / Nước Ép)",
    introEn:
      "Built for ready-to-drink iced coffee, cold brew shots, cocktail mixers, and compact fruit juice cans with a 170 × 107 mm wrap area.",
    introVi:
      "Dành riêng cho cà phê uống liền đóng lon, cold brew, nước ép và đồ uống mixer cỡ nhỏ với khổ nhãn chuẩn 170 × 107 mm.",
    keywordsEn: [
      "180 ml can mockup",
      "mini can mockup 3D",
      "6 oz coffee can mockup",
      "RTD coffee can mockup",
      "small beverage can mockup",
    ],
    keywordsVi: [
      "mockup lon 180ml",
      "mockup lon cà phê 180ml",
      "mockup lon mini 3D",
      "kích thước nhãn lon 180ml",
    ],
    highlightsEn: [
      "Compact 180 mL / 6 oz mini can geometry with 170 × 107 mm print wrap",
      "Customizable metallic/matte label finish, cap tint, and cold droplets",
      "Browser-based WebGL studio with instant transparent PNG export up to 8K",
    ],
    highlightsVi: [
      "Dáng lon mini 180 mL / 6 oz gọn đẹp, khổ nhãn in 170 × 107 mm",
      "Tùy chỉnh hiệu ứng nhãn mờ/bóng/ánh kim, màu nắp và giọt sương lạnh",
      "Chạy trực tiếp trên trình duyệt, xuất PNG tách nền lên tới 8K",
    ],
    specs: [
      { labelEn: "Capacity", labelVi: "Dung tích", valueEn: "180 mL (6 fl oz Mini Can)", valueVi: "180 mL (Lon mini 6 oz)" },
      { labelEn: "Label Print Area", labelVi: "Khổ nhãn in", valueEn: "170 × 107 mm", valueVi: "170 × 107 mm" },
      { labelEn: "Bottom Print Disc", labelVi: "Đường kính in đáy", valueEn: "Ø 42 mm", valueVi: "Ø 42 mm" },
    ],
    faqsEn: [
      {
        q: "What drinks commonly use a 180 mL mini aluminum can?",
        a: "180 mL (6 oz) cans are the go-to format for Japanese/Asian RTD canned coffee, functional wellness shots, cocktail mixers, and airline tonic cans.",
      },
    ],
    faqsVi: [
      {
        q: "Lon mini 180 mL thường dùng cho sản phẩm nào?",
        a: "Lon 180 mL rất phổ biến cho cà phê sữa uống liền, trà bí đao/trà thảo mộc cỡ nhỏ, nước tăng lực mini và đồ uống mixer.",
      },
    ],
    relatedSlugs: ["250ml-short-can-mockup", "250ml-slim-can-mockup", "330ml-can-mockup", "coffee-stick-pack-mockup"],
  },

  // ==================== PARAMETRIC PACKAGING CAD ====================
  {
    slug: "tray-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=fefco-0421-tray#workspace",
    poster: "/models/packaging/fefco-0421-tray-poster.webp",
    priority: 0.94,
    code: "FEFCO 0421",
    capacityBadgeEn: "Parametric CAD · mm",
    capacityBadgeVi: "CAD Tham số · mm",
    titleEn: "Display Tray Mockup & FEFCO 0421 CAD Dieline",
    titleVi: "Mockup Khay Trưng Bày 3D & Dieline FEFCO 0421",
    metaTitleEn: "Tray Mockup 3D & FEFCO 0421 Display Tray Dieline Generator (1:1 mm)",
    metaTitleVi: "Mockup Khay Trưng Bày 3D & Khuôn Bế FEFCO 0421 Tỉ Lệ 1:1 mm",
    metaDescriptionEn:
      "Design custom 3D display tray mockups (FEFCO 0421 / 0422 roll-end corrugated beverage & retail trays) in millimeters. Pack 12 or 24 cans/bottles inside, animate folding, and export 1:1 mm PDF, SVG, DXF dielines + 8K PNG renders.",
    metaDescriptionVi:
      "Tạo mockup khay trưng bày 3D chuẩn FEFCO 0421 / 0422 theo kích thước milimét (mm). Xếp tự động 12 hoặc 24 lon/chai vào khay, xem mô phỏng gấp 3D và xuất khuôn bế 1:1 PDF, SVG, DXF + ảnh render 8K.",
    h1En: "3D Display Tray Mockup & FEFCO 0421 Parametric Dieline",
    h1Vi: "Mockup Khay Trưng Bày 3D & Khuôn Bế FEFCO 0421 (1:1 mm)",
    introEn:
      "Build self-locking double-wall corrugated display trays (FEFCO 0421 / 0422) at any exact millimeter length, width, and height. Ideal for 12-pack & 24-pack aluminum can trays, beverage retail shelf-ready trays, bakery trays, and POS displays.",
    introVi:
      "Tạo khay carton trưng bày gấp tự khóa 2 lớp thành (FEFCO 0421 / 0422) theo bất kỳ kích thước Dài × Rộng × Cao (mm) nào. Chuyên dụng cho khay 12 lon / 24 lon nước ngọt, khay trưng bày siêu thị (SRP), khay bánh kẹo và POSM.",
    keywordsEn: [
      "tray mockup",
      "display tray mockup 3D",
      "beverage tray mockup",
      "can tray mockup 24 pack",
      "corrugated tray mockup",
      "FEFCO 0421 dieline generator",
      "shelf ready packaging mockup",
      "roll end display tray 3D",
    ],
    keywordsVi: [
      "mockup khay trưng bày",
      "mockup khay carton 3D",
      "mockup khay 24 lon",
      "khuôn bế khay FEFCO 0421",
      "dieline khay trưng bày 1:1 mm",
      "thiết kế khay đựng lon nước ngọt",
    ],
    highlightsEn: [
      "Custom L × W × H in millimeters with outer or inner cavity dimension modes",
      "One-click 'Pack Your Bottles & Cans' auto-fills 12-pack or 24-pack 330 mL cans or 290 mL bottles",
      "Optional front display scoop, carry hand holes, lock tab tuning, and corrugated E/B-flute board",
      "Export print-ready 1:1 mm vector dielines (PDF, SVG, DXF) + 8K 3D PNG renders",
    ],
    highlightsVi: [
      "Tùy biến kích thước Dài × Rộng × Cao (mm) chính xác theo kích thước phủ bì hoặc lọt lòng",
      "Tính năng xếp lon/chai tự động vào khay (khay 12 lon, 24 lon 330 mL, 12 chai thủy tinh...)",
      "Bật/tắt rãnh khoét mặt trước trưng bày, lỗ xách tay, số ngàm khóa và chọn sóng giấy E/B",
      "Xuất bản vẽ khuôn bế vector 1:1 mm (PDF, SVG, DXF) + ảnh render 3D lên tới 8K",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Tiêu chuẩn CAD", valueEn: "FEFCO 0421 / 0422 Roll-End Self-Locking Tray", valueVi: "FEFCO 0421 / 0422 (Khay gài tự khóa không keo)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "320 × 200 × 60 mm (fully parametric)", valueVi: "320 × 200 × 60 mm (tùy chỉnh tự do theo mm)" },
      { labelEn: "Included Presets", labelVi: "Preset có sẵn", valueEn: "12-Can 330 mL, 24-Can 330 mL, 12-Glass 290 mL, A4 Gift Tray", valueVi: "Khay 12 lon 330 mL, 24 lon 330 mL, 12 chai 290 mL, Khay quà A4" },
      { labelEn: "Dieline Export", labelVi: "Xuất khuôn bế 1:1", valueEn: "PDF, SVG, DXF (cut, crease, bleed layers)", valueVi: "PDF, SVG, DXF (tách lớp đường cắt, cấn, tràn lề)" },
    ],
    faqsEn: [
      {
        q: "Can I automatically place my branded 330 mL cans inside the display tray?",
        a: "Yes! HyperMockup includes native 1-click bottle & can packing: pick any saved can or bottle project from your Studio library and the tray dimensions and 3D render update automatically.",
      },
      {
        q: "Are the FEFCO 0421 tray dielines accurate to 1:1 millimeter scale for die-cutting?",
        a: "Yes. Every exported PDF, SVG, and DXF file uses exact millimeter geometry with board-thickness bend allowance and cut/crease layer separation ready for Adobe Illustrator, AutoCAD, or Kongsberg sample tables.",
      },
      {
        q: "Does the tray support front display cut-outs (SRP scoop) and corrugated kraft paper?",
        a: "Yes. Toggle Front Display Scoop, Hand Holes, White/Kraft corrugated flute materials, and metallic spot-foil finishes right inside the Studio inspector.",
      },
    ],
    faqsVi: [
      {
        q: "Có thể xếp các lon 330 mL đã dán nhãn vào khay trưng bày 3D không?",
        a: "Có. Tính năng Pack Your Bottles/Cans cho phép chọn mẫu lon hoặc chai bạn đã thiết kế để tự động xếp đều 12 hoặc 24 sản phẩm vào trong khay 3D.",
      },
      {
        q: "File dieline FEFCO 0421 xuất ra có đúng tỉ lệ 1:1 mm để gửi nhà in không?",
        a: "Đúng. File PDF, SVG và DXF đều được tính toán trừ hao độ dày sóng giấy và tách riêng nét cắt/nét cấn đúng tỉ lệ 1:1 mm để mở thẳng trên Illustrator hoặc AutoCAD.",
      },
      {
        q: "Khay trưng bày có cho chỉnh chiều cao thành khay và khoét vòm mặt trước không?",
        a: "Có. Bạn chỉnh được chiều cao từng mm, bật khoét vòm trưng bày mặt trước (Display Scoop), lỗ xách tay và chọn giấy carton trắng hoặc kraft nâu.",
      },
    ],
    relatedSlugs: ["carton-mockup", "beer-case-carton-mockup", "330ml-can-mockup", "330ml-sleek-can-mockup", "mailer-box-mockup"],
  },

  {
    slug: "carton-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=fefco-0201-rsc#workspace",
    poster: "/models/packaging/fefco-0201-rsc-poster.webp",
    priority: 0.94,
    code: "FEFCO 0201 · RSC",
    capacityBadgeEn: "Parametric CAD · mm",
    capacityBadgeVi: "CAD Tham số · mm",
    titleEn: "Shipping Carton Mockup & FEFCO 0201 RSC Dieline",
    titleVi: "Mockup Thùng Carton 3D & Dieline FEFCO 0201 (A1)",
    metaTitleEn: "Carton Mockup 3D & FEFCO 0201 Shipping Box Dieline Generator (1:1 mm)",
    metaTitleVi: "Mockup Thùng Carton 3D & Khuôn Bế FEFCO 0201 (Thùng A1) 1:1 mm",
    metaDescriptionEn:
      "Create custom 3D shipping carton mockups (FEFCO 0201 Regular Slotted Container / A1 master carton) in millimeters. Animate top flaps opening, wrap shipping marks & branding, pack bottles/cans inside, and export 1:1 PDF/SVG/DXF dielines.",
    metaDescriptionVi:
      "Tạo mockup thùng carton 3D (FEFCO 0201 / thùng đối khẩu A1) theo kích thước mm tùy chỉnh. Mô phỏng đóng mở nắp trên 3D, dán thiết kế lên 4 mặt thùng, xếp chai/lon bên trong và xuất khuôn bế 1:1 PDF, SVG, DXF.",
    h1En: "3D Shipping Carton Mockup & FEFCO 0201 RSC Dieline",
    h1Vi: "Mockup Thùng Carton 3D & Khuôn Bế FEFCO 0201 (Thùng A1)",
    introEn:
      "Generate industry-standard FEFCO 0201 Regular Slotted Container (RSC / A1 shipping carton) 3D mockups and print-ready 1:1 mm dielines. Customize exact millimeter dimensions, open/close top flaps smoothly, switch between kraft brown and coated white corrugated board, and render up to 8K.",
    introVi:
      "Thiết kế mockup thùng carton tiêu chuẩn FEFCO 0201 (thùng carton A1 nắp đối khẩu phổ biến nhất trong đóng gói & vận chuyển) với kích thước mm chính xác. Tùy chỉnh đóng mở nắp 3D, chọn giấy carton sóng nâu/trắng, dán artwork từng mặt và xuất file khuôn bế 1:1 mm.",
    keywordsEn: [
      "carton mockup",
      "shipping carton mockup 3D",
      "corrugated box mockup",
      "FEFCO 0201 mockup",
      "FEFCO 0201 dieline generator",
      "RSC carton mockup",
      "master carton 3D mockup",
      "cardboard shipping box mockup online",
    ],
    keywordsVi: [
      "mockup thùng carton",
      "mockup thùng carton 3D",
      "mockup thùng carton A1",
      "khuôn bế thùng carton FEFCO 0201",
      "dieline thùng carton 1:1 mm",
      "tạo mockup thùng hàng online",
    ],
    highlightsEn: [
      "Exact FEFCO 0201 RSC 4-panel wrap-around structure with realistic corrugated flute rim edges",
      "Staged 3D lid/flap animation slider: preview fully sealed, half-open, or flat unfolded dieline",
      "Built-in presets for 24-can cases, 12×500 mL PET cases, 24×290 mL glass cases & master cartons",
      "Export 1:1 mm print-ready PDF, SVG, DXF dielines + transparent 8K PNG renders",
    ],
    highlightsVi: [
      "Cấu trúc chuẩn FEFCO 0201 4 vách đối khẩu với cạnh sóng carton chân thực",
      "Thanh trượt mô phỏng gấp 3D: xem thùng đóng kín, mở hé nắp trên hoặc trải phẳng hoàn toàn",
      "Tích hợp preset thùng 24 lon, thùng 12 chai PET 500 mL, 24 chai thủy tinh 290 mL & thùng master",
      "Xuất bản vẽ khuôn bế 1:1 mm (PDF, SVG, DXF) và ảnh render PNG tách nền 8K",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Tiêu chuẩn CAD", valueEn: "FEFCO 0201 (Top-Open Regular Slotted Container)", valueVi: "FEFCO 0201 (Thùng carton A1 mở nắp trên)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "360 × 240 × 220 mm (custom mm)", valueVi: "360 × 240 × 220 mm (nhập mm tự do)" },
      { labelEn: "Board Materials", labelVi: "Chất liệu giấy sóng", valueEn: "Kraft Corrugated, White Coated Corrugated, Black Board", valueVi: "Carton Kraft nâu, Carton mặt trắng, Bìa đen" },
      { labelEn: "Dieline Export", labelVi: "Xuất khuôn bế 1:1", valueEn: "PDF, SVG, DXF + 2K/4K/8K PNG Render", valueVi: "PDF, SVG, DXF + Ảnh Render 2K/4K/8K" },
    ],
    faqsEn: [
      {
        q: "Can I design custom shipping marks, barcodes, and full-bleed graphics on all panels of the carton?",
        a: "Yes. Click any panel (Front, Back, Left, Right, Top Flaps) in the 3D viewport or use the 2D flat artwork canvas to upload graphics and verify alignment across every crease.",
      },
      {
        q: "What is the difference between FEFCO 0201 and FEFCO 0201E?",
        a: "FEFCO 0201 is a top-open shipping carton (flaps on top and bottom), whereas FEFCO 0201E is an end-load side-open beverage/beer case where flaps open on the narrow ends.",
      },
    ],
    faqsVi: [
      {
        q: "Có thể dán thiết kế riêng cho từng mặt thùng carton (mặt trước, mặt hông, nắp trên) không?",
        a: "Có. Bạn có thể bấm trực tiếp vào từng mặt thùng trong không gian 3D hoặc tải toàn bộ layout mặt phẳng 2D để áp chính xác lên thùng.",
      },
      {
        q: "Thùng FEFCO 0201 khác gì thùng FEFCO 0201E?",
        a: "FEFCO 0201 là thùng carton mở nắp từ phía trên (thùng A1 tiêu chuẩn), còn FEFCO 0201E là thùng mở hông (end-load) thường dùng làm thùng bia hoặc nước ngọt 24 lon.",
      },
    ],
    relatedSlugs: ["beer-case-carton-mockup", "tray-mockup", "mailer-box-mockup", "folding-box-mockup", "seal-end-carton-mockup"],
  },

  {
    slug: "beer-case-carton-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=fefco-0201e-beer-case#workspace",
    poster: "/models/packaging/fefco-0201e-beer-case-poster.webp",
    priority: 0.89,
    code: "FEFCO 0201E",
    capacityBadgeEn: "Side-Open Beverage Case",
    capacityBadgeVi: "Thùng Bia / Nước Ngọt 24 Lon",
    titleEn: "Side-Open Beer Case & Beverage Carton Mockup (FEFCO 0201E)",
    titleVi: "Mockup Thùng Bia / Thùng 24 Lon Mở Ngang (FEFCO 0201E)",
    metaTitleEn: "Beer Case Carton Mockup 3D (FEFCO 0201E 12/24-Can End-Load Box)",
    metaTitleVi: "Mockup Thùng Bia 24 Lon 3D & Dieline FEFCO 0201E (Mở Hông 1:1 mm)",
    metaDescriptionEn:
      "Design 3D side-open beer case & 12/24-can beverage carton mockups (FEFCO 0201E end-load corrugated case) in millimeters. Pack 330 mL, 320 mL sleek, or 500 mL cans inside and export 1:1 PDF/SVG/DXF dielines.",
    metaDescriptionVi:
      "Tạo mockup thùng bia, thùng nước ngọt 12/24 lon mở hông 3D (FEFCO 0201E) chuẩn milimét. Xếp lon 330 mL, 320 mL sleek hoặc 500 mL bên trong và xuất khuôn bế 1:1 PDF, SVG, DXF.",
    h1En: "Side-Open Beer & Beverage Case Carton Mockup (FEFCO 0201E)",
    h1Vi: "Mockup Thùng Bia & Nước Ngọt Mở Ngang 3D (FEFCO 0201E)",
    introEn:
      "Engineered for high-speed end-load beverage lines—showcase 24-can 330 mL beer cases, 12-can fridge packs, 24-can 320 mL sleek cases, and 500 mL tallboy cases with animated side flaps and exact 1:1 mm CAD dielines.",
    introVi:
      "Chuyên dụng cho ngành bia & nước giải khát đóng thùng mở hông (end-load) — sẵn kích thước chuẩn thùng 24 lon 330 mL, 12 lon, 24 lon cao 320 mL sleek và 24 lon 500 mL kèm bản vẽ khuôn bế 1:1 mm.",
    keywordsEn: [
      "beer case mockup 3D",
      "24 can carton mockup",
      "beverage case mockup",
      "end load carton mockup",
      "FEFCO 0201E dieline",
      "12 pack soda carton mockup",
      "side open carton mockup",
    ],
    keywordsVi: [
      "mockup thùng bia 24 lon",
      "mockup thùng nước ngọt 24 lon",
      "mockup thùng carton mở ngang",
      "khuôn bế thùng bia FEFCO 0201E",
      "dieline thùng 24 lon 330ml",
    ],
    highlightsEn: [
      "Ready-made presets for 24×330 mL, 12×330 mL, 24×320 mL sleek, 24×500 mL, and 6-can fridge packs",
      "Smooth end-flap opening animation and optional die-cut carry hand holes",
      "1-click packing of your branded aluminum cans visible when flaps open",
      "Print-ready 1:1 mm PDF, SVG, DXF dielines + 8K transparent PNG export",
    ],
    highlightsVi: [
      "Sẵn preset chuẩn cho thùng 24 lon 330 mL, 12 lon, 24 lon 320 mL sleek, 24 lon 500 mL và lốc 6 lon tủ lạnh",
      "Hiệu ứng mở nắp hông mượt mà, hỗ trợ khoét lỗ xách tay 2 bên",
      "Xếp tự động các lon đã dán nhãn để nhìn thấy hàng lon bên trong khi mở nắp",
      "Xuất khuôn bế 1:1 mm (PDF, SVG, DXF) + ảnh render PNG tách nền 8K",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Tiêu chuẩn CAD", valueEn: "FEFCO 0201E End-Load Side-Open Case", valueVi: "FEFCO 0201E (Thùng mở hông End-Load)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "406 × 272 × 122 mm (24×330 mL standard)", valueVi: "406 × 272 × 122 mm (chuẩn 24 lon 330 mL)" },
      { labelEn: "Dieline Export", labelVi: "Xuất khuôn bế", valueEn: "1:1 mm PDF, SVG, DXF", valueVi: "PDF, SVG, DXF tỉ lệ 1:1 mm" },
    ],
    faqsEn: [
      {
        q: "Does the beer case mockup support 24-pack 330 mL sleek / 320 mL cans?",
        a: "Yes. Select the 24-can 320/330 mL sleek preset or type your exact millimeter internal clearance and pack your sleek cans directly inside.",
      },
    ],
    faqsVi: [
      {
        q: "Thùng mở ngang có preset cho 24 lon cao 320 mL / 330 mL sleek không?",
        a: "Có. Trong Studio đã có sẵn preset cho cả thùng 24 lon 330 mL tiêu chuẩn, 24 lon cao 320 mL sleek và 24 lon 500 mL.",
      },
    ],
    relatedSlugs: ["carton-mockup", "tray-mockup", "330ml-can-mockup", "330ml-sleek-can-mockup", "500ml-can-mockup"],
  },

  {
    slug: "mailer-box-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=fefco-0427-mailer#workspace",
    poster: "/models/packaging/fefco-0427-mailer-poster.webp",
    priority: 0.91,
    code: "FEFCO 0427",
    capacityBadgeEn: "E-Commerce Mailer · mm",
    capacityBadgeVi: "Hộp Ship COD / Quà Tặng",
    titleEn: "Mailer Box Mockup & FEFCO 0427 CAD Dieline",
    titleVi: "Mockup Hộp Mailer / Hộp Ship COD 3D (FEFCO 0427)",
    metaTitleEn: "Mailer Box Mockup 3D & FEFCO 0427 Dieline Generator (1:1 mm Online)",
    metaTitleVi: "Mockup Hộp Mailer / Hộp Ship COD 3D & Khuôn Bế FEFCO 0427 (1:1 mm)",
    metaDescriptionEn:
      "Create custom 3D e-commerce mailer box mockups (FEFCO 0427 roll-end tuck-top corrugated box) with inside & outside print, smooth lid opening animation, and 1:1 mm PDF/SVG/DXF dielines.",
    metaDescriptionVi:
      "Tạo mockup hộp mailer / hộp ship COD nắp gài 3D chuẩn FEFCO 0427 theo kích thước mm. Hỗ trợ in cả mặt ngoài & mặt trong nắp hộp, mô phỏng mở nắp 3D và xuất khuôn bế 1:1 PDF, SVG, DXF.",
    h1En: "3D E-Commerce Mailer Box Mockup & FEFCO 0427 Dieline",
    h1Vi: "Mockup Hộp Mailer / Hộp Ship COD 3D & Khuôn Bế FEFCO 0427",
    introEn:
      "Design unboxing-ready FEFCO 0427 roll-end tuck-top mailer boxes for D2C e-commerce, subscription kits, cosmetics, apparel, and beverage gift packs—complete with inside-lid artwork and exact 1:1 mm CAD dielines.",
    introVi:
      "Thiết kế hộp nắp gài FEFCO 0427 chuẩn thương mại điện tử cho shop online, hộp quà tặng, mỹ phẩm, thời trang và hộp gift set đồ uống — hỗ trợ in cả mặt trong nắp hộp khi mở ra và xuất khuôn bế 1:1 mm.",
    keywordsEn: [
      "mailer box mockup",
      "FEFCO 0427 mockup",
      "FEFCO 0427 dieline generator",
      "corrugated mailer box 3D",
      "subscription box mockup",
      "e-commerce shipping box mockup",
      "unboxing mailer mockup online",
    ],
    keywordsVi: [
      "mockup hộp mailer 3D",
      "mockup hộp ship COD",
      "mockup hộp carton nắp gài",
      "khuôn bế hộp FEFCO 0427",
      "dieline hộp ship hàng 1:1 mm",
    ],
    highlightsEn: [
      "Authentic FEFCO 0427 double-wall sides with curved lid dust wings & front lock ears",
      "Print both exterior and interior lid artwork for realistic unboxing renders",
      "Interactive lid-open fold slider + gift-set presets (3-bottle, 4-can, apparel, square)",
      "1:1 mm PDF, SVG, DXF dieline export + 8K transparent PNG studio renders",
    ],
    highlightsVi: [
      "Chuẩn kết cấu FEFCO 0427 thành đôi chắc chắn, tai gài hông và cánh chống bụi cong mượt",
      "Hỗ trợ thiết kế cả mặt ngoài lẫn mặt trong nắp hộp để tạo ảnh mở hộp (unboxing) ấn tượng",
      "Thanh trượt đóng mở nắp 3D + sẵn preset hộp quà 3 chai, 4 lon, thời trang, hộp vuông",
      "Xuất file khuôn bế 1:1 mm PDF, SVG, DXF và ảnh render PNG 8K tách nền",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Tiêu chuẩn CAD", valueEn: "FEFCO 0427 Roll-End Tuck-Top Mailer", valueVi: "FEFCO 0427 (Hộp carton nắp gài tự khóa)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "240 × 200 × 65 mm (custom mm)", valueVi: "240 × 200 × 65 mm (tùy chỉnh theo mm)" },
      { labelEn: "Dieline Export", labelVi: "Xuất khuôn bế", valueEn: "1:1 mm PDF, SVG, DXF (outside + inside art)", valueVi: "PDF, SVG, DXF tỉ lệ 1:1 mm (in 2 mặt)" },
    ],
    faqsEn: [
      {
        q: "Can I add custom branding inside the mailer box lid?",
        a: "Yes. HyperMockup supports independent outside and inside artwork layers so you can render open-lid unboxing shots showing your welcome message or pattern inside the lid.",
      },
    ],
    faqsVi: [
      {
        q: "Hộp mailer FEFCO 0427 có dán được hình ở mặt trong nắp khi mở ra không?",
        a: "Có. Studio hỗ trợ dán thiết kế độc lập cho cả mặt ngoài và mặt trong hộp để bạn render góc mở nắp unboxing chuyên nghiệp.",
      },
    ],
    relatedSlugs: ["folding-box-mockup", "rigid-gift-box-mockup", "carton-mockup", "tray-mockup"],
  },

  {
    slug: "folding-box-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=ecma-a21-snap-lock#workspace",
    poster: "/models/packaging/ecma-a21-snap-lock-poster.webp",
    priority: 0.92,
    code: "ECMA A21",
    capacityBadgeEn: "Retail Folding Box · mm",
    capacityBadgeVi: "Hộp Giấy Nắp Gài · mm",
    titleEn: "Folding Box Mockup & ECMA A21 Tuck-Top Dieline",
    titleVi: "Mockup Hộp Giấy Nắp Gài Đáy Khóa 3D (ECMA A21)",
    metaTitleEn: "Folding Box Mockup 3D & Tuck-Top Carton Dieline (ECMA A21 · 1:1 mm)",
    metaTitleVi: "Mockup Hộp Giấy 3D & Khuôn Bế Hộp Nắp Gài Đáy Khóa ECMA A21 (1:1 mm)",
    metaDescriptionEn:
      "Design custom 3D tuck-top snap-lock folding box mockups (ECMA A21 / 1-2-3 bottom box) in exact millimeters. Add optional clear PET windows, metallic foil embossing, and export 1:1 PDF/SVG/DXF dielines.",
    metaDescriptionVi:
      "Tạo mockup hộp giấy nắp gài đáy khóa 1-2-3 (ECMA A21) 3D chuẩn kích thước mm. Hỗ trợ khoét cửa sổ bóng kính, ép kim/UV cục bộ và xuất khuôn bế 1:1 PDF, SVG, DXF + ảnh render 8K.",
    h1En: "3D Tuck-Top Folding Box Mockup & ECMA A21 Dieline",
    h1Vi: "Mockup Hộp Giấy Nắp Gài 3D & Khuôn Bế ECMA A21 (1:1 mm)",
    introEn:
      "Create photorealistic retail folding cartons (ECMA A21 tuck-top with glue-free 1-2-3 snap-lock bottom) for cosmetics, supplements, coffee boxes, tea, pharma, and bottled beverages—with custom millimeter sizing, window cutouts, and foil finishes.",
    introVi:
      "Tạo mockup hộp giấy thương mại (ECMA A21 nắp gài trên, đáy khóa 1-2-3 chắc chắn không cần dán keo đáy) cho mỹ phẩm, thực phẩm chức năng, hộp cà phê, trà, dược phẩm và hộp đựng chai lọ — hỗ trợ khoét cửa sổ và ép kim 3D.",
    keywordsEn: [
      "folding box mockup",
      "tuck top box mockup 3D",
      "packaging box mockup online",
      "cosmetic box mockup 3D",
      "ECMA A21 dieline generator",
      "snap lock bottom box mockup",
      "retail carton mockup 1:1 mm",
    ],
    keywordsVi: [
      "mockup hộp giấy 3D",
      "mockup hộp nắp gài",
      "mockup hộp mỹ phẩm 3D",
      "mockup hộp cà phê",
      "khuôn bế hộp giấy ECMA A21",
      "dieline hộp nắp gài đáy khóa",
    ],
    highlightsEn: [
      "Precision ECMA A21 structure with tuck-top lid, thumb notch, and 1-2-3 snap-lock bottom",
      "Toggle die-cut front window with clear film, gold/silver hot foil, and embossed relief",
      "Presets for 2-pack coffee/tea, single glass/PET bottle boxes, cosmetics & wide retail cartons",
      "Export 1:1 mm print-ready PDF, SVG, DXF dielines + 8K transparent PNG renders",
    ],
    highlightsVi: [
      "Chuẩn cấu trúc hộp ECMA A21 nắp gài, khoét ngón tay mở nắp và đáy khóa 1-2-3 chịu lực tốt",
      "Bật/tắt cửa sổ khoét có màng kính trong suốt, hiệu ứng ép kim vàng/bạc và dập nổi",
      "Sẵn preset cho hộp mỹ phẩm, hộp đơn chai thủy tinh/PET, hộp cà phê và hộp bán lẻ",
      "Xuất bản vẽ khuôn bế 1:1 mm (PDF, SVG, DXF) + ảnh render PNG tách nền 8K",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Tiêu chuẩn CAD", valueEn: "ECMA A21 Tuck-Top · 1-2-3 Snap-Lock Bottom", valueVi: "ECMA A21 (Nắp gài trên · Đáy khóa 1-2-3)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "126 × 66 × 167 mm (fully parametric)", valueVi: "126 × 66 × 167 mm (tùy chỉnh mm tự do)" },
      { labelEn: "Special Finishes", labelVi: "Hiệu ứng gia công", valueEn: "Window Cutout + Film, Gold/Silver Foil, Spot UV, Emboss", valueVi: "Cửa sổ bóng kính, Ép kim vàng/bạc, UV cục bộ, Dập nổi" },
    ],
    faqsEn: [
      {
        q: "Can I add a transparent window cutout to this folding box mockup?",
        a: "Yes. Enable Window Cutout in the Packaging Inspector to adjust window width, height, corner radius, and clear window film in real time—both in 3D and in the exported 1:1 mm dieline.",
      },
    ],
    faqsVi: [
      {
        q: "Hộp giấy nắp gài có hỗ trợ khoét cửa sổ bóng kính không?",
        a: "Có. Bạn bật tùy chọn Cửa sổ (Window Cutout) để chỉnh kích thước, bo góc và màng kính trong suốt ngay trên mô hình 3D lẫn file dieline xuất ra.",
      },
    ],
    relatedSlugs: ["seal-end-carton-mockup", "mailer-box-mockup", "rigid-gift-box-mockup", "coffee-stick-pack-mockup", "carton-mockup"],
  },

  {
    slug: "seal-end-carton-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=ecma-a10-seal-end#workspace",
    poster: "/models/packaging/ecma-a10-seal-end-poster.webp",
    priority: 0.87,
    code: "ECMA A10",
    capacityBadgeEn: "Seal-End & 4-Can Multipack",
    capacityBadgeVi: "Hộp Dán Đáy / Lốc 4 Lon",
    titleEn: "Seal-End Folding Carton & 4-Can Multipack Mockup (ECMA A10)",
    titleVi: "Mockup Hộp Giấy Dán Đáy / Hộp Lốc 4 Lon 3D (ECMA A10)",
    metaTitleEn: "Seal-End Carton Mockup 3D & 4-Can Multipack Box (ECMA A10 Dieline)",
    metaTitleVi: "Mockup Hộp Dán Đáy & Lốc 4 Lon 3D — Khuôn Bế ECMA A10 (1:1 mm)",
    metaDescriptionEn:
      "Generate 3D seal-end folding carton mockups (ECMA A10 glue-end box) for 4-can multipacks, cereal boxes, food cartons, and retail packaging with exact 1:1 mm PDF/SVG/DXF dielines.",
    metaDescriptionVi:
      "Tạo mockup hộp giấy dán đầu (ECMA A10) 3D cho hộp lốc 4 lon, hộp ngũ cốc, bánh kẹo và thực phẩm đóng hộp, xuất khuôn bế chuẩn 1:1 PDF, SVG, DXF.",
    h1En: "Seal-End Folding Carton & 4-Can Pack Mockup (ECMA A10)",
    h1Vi: "Mockup Hộp Dán Đáy & Hộp Lốc 4 Lon 3D (ECMA A10)",
    introEn:
      "Built for automated glue-seal retail cartons (ECMA A10)—from 4-can & 6-can beverage multipacks to cereal, snack, pasta, and detergent cartons—with parametric millimeter dimensions and instant 1:1 mm dielines.",
    introVi:
      "Chuyên dụng cho dòng hộp giấy dán keo tự động (ECMA A10) — từ hộp lốc 4 lon / 6 lon đồ uống đến hộp bánh kẹo, ngũ cốc, trà và thực phẩm tiêu dùng — tùy chỉnh mm chính xác và xuất dieline 1:1.",
    keywordsEn: [
      "seal end carton mockup",
      "ECMA A10 mockup",
      "4 pack can carton mockup",
      "cereal box mockup 3D",
      "glue end folding carton dieline",
      "beverage multipack carton mockup",
    ],
    keywordsVi: [
      "mockup hộp lốc 4 lon",
      "mockup hộp dán đáy ECMA A10",
      "mockup hộp bánh kẹo 3D",
      "mockup hộp ngũ cốc",
      "khuôn bế hộp dán keo 1:1 mm",
    ],
    highlightsEn: [
      "Overlap seal-end top & bottom flaps with dust flaps matching ECMA A10",
      "Built-in presets for 4×250 mL slim cans, 4×330 mL cans, 6×250 mL cans & 4×290 mL bottles",
      "Pack your custom branded cans inside and export 1:1 PDF, SVG, DXF dielines",
    ],
    highlightsVi: [
      "Kết cấu nắp dán chồng 2 đầu kèm tai chống bụi chuẩn quốc tế ECMA A10",
      "Sẵn preset cho lốc 4 lon 250 mL slim, 4 lon 330 mL, 6 lon 250 mL và 4 chai 290 mL",
      "Xếp lon/chai đã dán nhãn vào trong hộp và xuất khuôn bế 1:1 PDF, SVG, DXF",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Tiêu chuẩn CAD", valueEn: "ECMA A10 Seal-End Folding Carton", valueVi: "ECMA A10 (Hộp dán keo 2 đầu)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "110 × 110 × 134 mm (custom mm)", valueVi: "110 × 110 × 134 mm (tùy chỉnh theo mm)" },
      { labelEn: "Dieline Export", labelVi: "Xuất khuôn bế", valueEn: "1:1 mm PDF, SVG, DXF", valueVi: "PDF, SVG, DXF tỉ lệ 1:1 mm" },
    ],
    faqsEn: [
      {
        q: "Can I use ECMA A10 for a 4-pack of 250 mL slim or 330 mL cans?",
        a: "Yes. Choose the built-in 4-can presets and click Pack Your Bottles/Cans to render your cans inside the carton.",
      },
    ],
    faqsVi: [
      {
        q: "Mẫu ECMA A10 có làm được hộp lốc 4 lon 330 mL hoặc 250 mL slim không?",
        a: "Có. Studio tích hợp sẵn kích thước chuẩn lốc 4 lon 250 mL slim, 4 lon 330 mL và 6 lon để bạn tạo mockup ngay.",
      },
    ],
    relatedSlugs: ["folding-box-mockup", "330ml-can-mockup", "250ml-slim-can-mockup", "tray-mockup", "carton-mockup"],
  },

  {
    slug: "rigid-gift-box-mockup",
    category: "packaging-cad",
    studioHref: "/studio?domain=packaging&template=rigid-lid-base#workspace",
    poster: "/models/packaging/rigid-lid-base-poster.webp",
    priority: 0.89,
    code: "RIGID 2PC",
    capacityBadgeEn: "2-Piece Luxury Rigid Box",
    capacityBadgeVi: "Hộp Cứng Âm Dương Cao Cấp",
    titleEn: "Luxury Rigid Lid & Base Gift Box Mockup 3D",
    titleVi: "Mockup Hộp Cứng Âm Dương Cao Cấp 3D (Nắp Rời)",
    metaTitleEn: "Rigid Box Mockup 3D — Two-Piece Lid & Base Gift Box Dieline (1:1 mm)",
    metaTitleVi: "Mockup Hộp Cứng Âm Dương 3D & Khuôn Bế Nắp Rời (1:1 mm)",
    metaDescriptionEn:
      "Create photorealistic 3D two-piece rigid lid-and-base gift box mockups (set-up boxes) with custom lid skirt depth, gold foil stamping, and 1:1 mm PDF/SVG/DXF dielines.",
    metaDescriptionVi:
      "Tạo mockup hộp cứng âm dương nắp rời 3D theo kích thước mm tùy chỉnh. Tùy biến độ sâu nắp chụp, hiệu ứng ép kim sang trọng và xuất bản vẽ khuôn bế 1:1 PDF, SVG, DXF.",
    h1En: "Two-Piece Rigid Lid & Base Gift Box Mockup (3D CAD)",
    h1Vi: "Mockup Hộp Cứng Âm Dương Nắp Rời 3D (1:1 mm CAD)",
    introEn:
      "Present luxury spirits, perfumes, skincare gift sets, electronics, jewelry, and corporate gift kits in a true 2-piece telescoping rigid set-up box with customizable lid height, matte/foil paper wraps, and 1:1 mm dielines.",
    introVi:
      "Trình diễn thiết kế hộp quà Tết, rượu cao cấp, nước hoa, mỹ phẩm, trang sức và thiết bị công nghệ với cấu trúc hộp cứng âm dương 2 mảnh (đế + nắp chụp rời) chuẩn từng milimét kèm ép kim vàng/bạc.",
    keywordsEn: [
      "rigid box mockup 3D",
      "lid and base box mockup",
      "luxury gift box mockup",
      "two piece box mockup",
      "set-up box dieline generator",
      "perfume gift box mockup 3D",
    ],
    keywordsVi: [
      "mockup hộp cứng âm dương",
      "mockup hộp quà nắp rời 3D",
      "mockup hộp quà Tết cao cấp",
      "dieline hộp cứng 2 mảnh 1:1 mm",
    ],
    highlightsEn: [
      "True 2-piece telescoping geometry (base tray + accurately oversized lift-off lid)",
      "Adjustable lid skirt depth (mm), optional thumb notch, and top window cutout",
      "Metallic gold/silver hot-foil stamping, embossed relief, and black/white rigid paper stocks",
      "Laid out non-overlapping on a single 1:1 mm PDF/SVG/DXF dieline sheet",
    ],
    highlightsVi: [
      "Cấu trúc hộp cứng 2 mảnh chuẩn kỹ thuật (đáy hộp + nắp chụp tự động tính cộng dung sai ôm khít)",
      "Chỉnh độ sâu nắp chụp (mm), khoét ngón tay và cửa sổ mặt nắp linh hoạt",
      "Hỗ trợ giấy bồi đen/trắng cao cấp, ép kim vàng/bạc và dập nổi logo",
      "Xuất trọn bộ khuôn bế đáy + nắp không chồng đè trên cùng file PDF/SVG/DXF tỉ lệ 1:1 mm",
    ],
    specs: [
      { labelEn: "CAD Standard", labelVi: "Cấu trúc", valueEn: "RIGID 2PC Telescoping Lid & Base Set-Up Box", valueVi: "Hộp cứng âm dương 2 mảnh (Nắp chụp & Đế)" },
      { labelEn: "Default Size", labelVi: "Kích thước mặc định", valueEn: "220 × 160 × 85 mm (2.0 mm greyboard)", valueVi: "220 × 160 × 85 mm (bìa cứng 2.0 mm)" },
      { labelEn: "Included Presets", labelVi: "Preset có sẵn", valueEn: "Standard Gift, 2-Bottle Set, Tech Box, Jewelry Box", valueVi: "Hộp quà chuẩn, Set 2 chai, Hộp công nghệ, Hộp trang sức" },
    ],
    faqsEn: [
      {
        q: "Does the rigid box automatically calculate lid clearance over the base?",
        a: "Yes. The CAD solver automatically oversizes the telescoping lid by 2× board thickness plus slip clearance so the 3D animation and exported 1:1 mm dieline fit cleanly.",
      },
    ],
    faqsVi: [
      {
        q: "Hộp cứng âm dương có tự động tính dung sai nắp rộng hơn đáy không?",
        a: "Có. Bộ giải CAD tự động cộng độ dày bìa cứng và khe trượt hợp lý cho nắp để cả bản render 3D lẫn file dieline 1:1 mm đều khớp thực tế.",
      },
    ],
    relatedSlugs: ["mailer-box-mockup", "folding-box-mockup", "glass-bottle-mockup", "carton-mockup"],
  },

  // ==================== ASEPTIC DRINK CARTONS ====================
  {
    slug: "tetra-prisma-carton-mockup",
    category: "cartons",
    isCategoryHub: true,
    studioHref: "/studio?model=tetra-prisma-1000ml#workspace",
    poster: "/models/cartons/tetra-prisma-1000ml-poster.webp",
    priority: 0.91,
    code: "330 mL · 500 mL · 1 L",
    capacityBadgeEn: "Aseptic Cartons · 3 Sizes",
    capacityBadgeVi: "Hộp Sữa / Nước Ép · 3 Cỡ",
    titleEn: "Tetra Prisma Aseptic Drink Carton Mockup (330 mL / 500 mL / 1 L)",
    titleVi: "Mockup Hộp Sữa / Nước Ép Tetra Prisma 3D (330 mL / 500 mL / 1 L)",
    metaTitleEn: "Tetra Prisma Carton Mockup 3D (330 mL, 500 mL, 1 L Aseptic Drink Pack)",
    metaTitleVi: "Mockup Hộp Sữa & Nước Ép Tetra Prisma 3D (330 mL, 500 mL, 1 Lít)",
    metaDescriptionEn:
      "Create photorealistic 3D Tetra Prisma octagonal aseptic carton mockups in 330 mL (300 mL), 500 mL, and 1 L (1000 mL) sizes with screw caps and verified 1:1 mm keylines. Export up to 8K PNG online.",
    metaDescriptionVi:
      "Tạo mockup hộp giấy tiệt trùng 8 cạnh Tetra Prisma 3D đầy đủ 3 dung tích 330 mL (300 mL), 500 mL và 1 Lít kèm nắp vặn và khung keyline chuẩn 1:1 mm. Xuất PNG tách nền tới 8K.",
    h1En: "Tetra Prisma Aseptic Drink Carton Mockup (330 mL · 500 mL · 1 L)",
    h1Vi: "Mockup Hộp Giấy Tiệt Trùng Tetra Prisma 3D (330 mL · 500 mL · 1 Lít)",
    introEn:
      "Showcase dairy milk, oat & almond plant-based milk, coconut water, and 100% fruit juices on authentic 8-sided octagonal Tetra Prisma aseptic drink packs with over-edge screw caps and exact 1:1 mm flat keylines.",
    introVi:
      "Trình diễn thiết kế hộp sữa tươi, sữa hạt, nước dừa và nước ép trái cây trên mô hình hộp giấy tiệt trùng 8 cạnh Tetra Prisma chân thực kèm nắp vặn và bản vẽ keyline 1:1 mm.",
    keywordsEn: [
      "tetra prisma mockup",
      "tetra pak mockup 3D",
      "aseptic carton mockup",
      "juice carton mockup 1L",
      "milk carton mockup 500ml",
      "330ml coconut water carton mockup",
      "octagonal beverage carton 3D",
    ],
    keywordsVi: [
      "mockup hộp sữa giấy 3D",
      "mockup hộp tetra prisma",
      "mockup hộp nước ép 1 lít",
      "mockup hộp nước dừa 330ml",
      "mockup hộp sữa hạt 500ml",
      "keyline hộp tetra prisma",
    ],
    highlightsEn: [
      "Three calibrated capacities: 330 mL (202×190 mm), 500 mL (227×216 mm), and 1 L (260×305 mm)",
      "Sloped octagonal top shoulders, over-edge screw cap with custom cap color",
      "Included 1:1 mm SVG alignment keyline guides right inside the Artwork Editor",
      "Render up to 8K transparent PNGs or send an interactive 3D client share link",
    ],
    highlightsVi: [
      "Đủ 3 dung tích chuẩn: 330 mL (202×190 mm), 500 mL (227×216 mm) và 1 Lít (260×305 mm)",
      "Vai hộp 8 cạnh vát chéo, nắp vặn sắc nét hỗ trợ đổi màu nắp theo nhận diện thương hiệu",
      "Tích hợp sẵn đường gióng keyline SVG tỉ lệ 1:1 mm ngay trong trình chỉnh sửa Artwork",
      "Xuất ảnh PNG tách nền tới 8K hoặc tạo link 3D tương tác gửi khách duyệt",
    ],
    specs: [
      { labelEn: "330 mL (300 mL) Keyline", labelVi: "Keyline cỡ 330 mL (300 mL)", valueEn: "202 × 190 mm · Over-edge screw cap", valueVi: "202 × 190 mm · Nắp vặn cạnh trên" },
      { labelEn: "500 mL Keyline", labelVi: "Keyline cỡ 500 mL", valueEn: "227 × 216 mm · Sloped-top screw cap", valueVi: "227 × 216 mm · Vai vát nắp vặn" },
      { labelEn: "1 L (1000 mL) Keyline", labelVi: "Keyline cỡ 1 Lít (1000 mL)", valueEn: "260 × 305 mm · Tilted screw cap", valueVi: "260 × 305 mm · Nắp vặn nghiêng" },
    ],
    variants: [
      { labelEn: "Tetra Prisma 300 / 330 mL", labelVi: "Tetra Prisma 300 / 330 mL", spec: "202 × 190 mm", studioHref: "/studio?model=tetra-prisma-330ml#workspace" },
      { labelEn: "Tetra Prisma 500 mL", labelVi: "Tetra Prisma 500 mL", spec: "227 × 216 mm", studioHref: "/studio?model=tetra-prisma-500ml#workspace" },
      { labelEn: "Tetra Prisma 1 L (1000 mL)", labelVi: "Tetra Prisma 1 Lít (1000 mL)", spec: "260 × 305 mm", studioHref: "/studio?model=tetra-prisma-1000ml#workspace" },
    ],
    faqsEn: [
      {
        q: "Does HyperMockup include keyline guides so my front, side, and top panels line up on the Tetra Prisma?",
        a: "Yes. Every Tetra Prisma size loads with its calibrated 1:1 mm SVG crease/panel guide inside the Artwork Editor so logos and nutrition facts never drift across folds.",
      },
    ],
    faqsVi: [
      {
        q: "Có đường gióng keyline để căn đúng mặt chính và cạnh vát của hộp Tetra Prisma không?",
        a: "Có. Cả 3 cỡ 330 mL, 500 mL và 1 Lít đều tích hợp sẵn file khung keyline SVG 1:1 mm ngay trong khung dán nhãn của Studio.",
      },
    ],
    relatedSlugs: ["carton-mockup", "tray-mockup", "glass-bottle-mockup", "pet-bottle-mockup"],
  },

  // ==================== BOTTLES ====================
  {
    slug: "glass-bottle-mockup",
    category: "glass-bottles",
    isCategoryHub: true,
    studioHref: "/studio?model=basil-strawberry#workspace",
    poster: "/models/bottles/glass-290-basil-poster.webp",
    priority: 0.91,
    code: "280 · 290 · 300 · 485 mL",
    capacityBadgeEn: "Glass Bottles · 10 Models",
    capacityBadgeVi: "Chai Thủy Tinh · 10 Mẫu",
    titleEn: "3D Glass Beverage Bottle Mockup (280 mL – 485 mL)",
    titleVi: "Mockup Chai Thủy Tinh 3D (280 mL – 485 mL)",
    metaTitleEn: "Glass Bottle Mockup 3D — Juice, Milk, Coffee & Basil Seed Bottles Online",
    metaTitleVi: "Mockup Chai Thủy Tinh 3D Online — Chai Nước Ép, Sữa, Cà Phê & Hạt É",
    metaDescriptionEn:
      "Create photorealistic 3D glass beverage bottle mockups (280 mL latte, 290 mL screw-cap & pull-cap basil/chia/milk, 300 mL beaded glass, 485 mL milk) with real glass refraction, custom liquid color & 8K PNG export.",
    metaDescriptionVi:
      "Tạo mockup chai thủy tinh 3D chân thực (280 mL cà phê latte, 290 mL nắp vặn & nắp giật hạt é/chia/sữa, 300 mL, 485 mL) với khúc xạ thủy tinh thật, tùy chỉnh màu nước và xuất PNG tới 8K.",
    h1En: "3D Glass Beverage Bottle Mockups (280 mL · 290 mL · 300 mL · 485 mL)",
    h1Vi: "Mockup Chai Thủy Tinh Đồ Uống 3D (280 mL · 290 mL · 300 mL · 485 mL)",
    introEn:
      "Render physically accurate refractive glass bottles directly in WebGL—complete with customizable beverage colors, floating basil/chia seeds, creamy milk & iced latte presets, screw or pull-ring metal caps, and studio condensation.",
    introVi:
      "Render chai thủy tinh có khúc xạ ánh sáng chân thực ngay trên trình duyệt — tùy chỉnh tự do màu nước trái cây, hạt é, hạt chia, sữa tươi, cà phê latte, chọn nắp vặn hoặc nắp giật kim loại cùng hiệu ứng giọt sương lạnh.",
    keywordsEn: [
      "glass bottle mockup 3D",
      "beverage glass bottle mockup",
      "290ml glass bottle mockup",
      "280ml coffee bottle mockup",
      "juice glass bottle mockup online",
      "milk glass bottle mockup 3D",
      "basil seed drink bottle mockup",
    ],
    keywordsVi: [
      "mockup chai thủy tinh 3D",
      "mockup chai nước ép thủy tinh",
      "mockup chai thủy tinh 290ml",
      "mockup chai cà phê thủy tinh 280ml",
      "mockup chai sữa thủy tinh 300ml",
      "mockup chai hạt é hạt chia",
    ],
    highlightsEn: [
      "10 calibrated glass bottle geometries from 280 mL RTD latte to 485 mL dairy/juice bottles",
      "True glass refraction, internal liquid shader (juice, milk, latte, basil seeds, chia seeds)",
      "Screw-cap and ring pull-cap variants with printable cap-top & bottle-bottom zones",
      "Exact millimeter label guides (full label, short label & contoured die-cut label shapes)",
    ],
    highlightsVi: [
      "10 mẫu chai thủy tinh chuẩn thực tế từ 280 mL cà phê latte đến 485 mL sữa/nước ép",
      "Khúc xạ thủy tinh và chất lỏng chân thực (nước ép trong, sữa đục, latte, hạt é, hạt chia)",
      "Đủ biến thể nắp vặn và nắp giật khoen, hỗ trợ in cả mặt trên nắp và đáy chai",
      "Khung dieline nhãn chuẩn milimét (nhãn dài, nhãn ngắn và nhãn uốn cong theo thân chai)",
    ],
    specs: [
      { labelEn: "Capacities", labelVi: "Dung tích có sẵn", valueEn: "280 mL, 290 mL (Screw & Pull-Cap), 300 mL, 485 mL", valueVi: "280 mL, 290 mL (Nắp vặn & Nắp giật), 300 mL, 485 mL" },
      { labelEn: "Liquid Presets", labelVi: "Chất lỏng tích hợp", valueEn: "Fruit Juice, Milk, Coffee/Latte, Basil Seed, Chia Seed", valueVi: "Nước ép, Sữa, Cà phê Latte, Hạt é, Hạt chia" },
      { labelEn: "Export Quality", labelVi: "Chất lượng xuất", valueEn: "Up to 8K Transparent PNG + Interactive 3D Share Link", valueVi: "PNG tách nền tới 8K + Link xem 3D tương tác" },
    ],
    variants: [
      { labelEn: "Glass 280 mL · Latte (Full Label)", labelVi: "Chai thủy tinh 280 mL · Latte", spec: "211 × 156 mm", studioHref: "/studio?model=glass-280-latte#workspace" },
      { labelEn: "Glass 290 mL · Screw Cap (Basil/Chia/Milk)", labelVi: "Chai thủy tinh 290 mL · Nắp vặn", spec: "164 × 108 mm", studioHref: "/studio?model=basil-strawberry#workspace" },
      { labelEn: "Glass 290 mL · Pull Cap", labelVi: "Chai thủy tinh 290 mL · Nắp giật", spec: "169 × 97.5 mm", studioHref: "/studio?model=glass-290-pullcap-basil#workspace" },
      { labelEn: "Glass 300 mL · Molded Bead Texture", labelVi: "Chai thủy tinh 300 mL · Hạt nổi", spec: "193 × 84 mm", studioHref: "/studio?model=glass-300-milk#workspace" },
      { labelEn: "Glass 485 mL · Large Beverage", labelVi: "Chai thủy tinh 485 mL", spec: "166 × 83 mm", studioHref: "/studio?model=glass-485-milk#workspace" },
    ],
    faqsEn: [
      {
        q: "Can I change the drink color inside the glass bottle to match different flavors?",
        a: "Yes! Pick any hex color and adjust clarity/transmission so one bottle model can render mango, strawberry, lychee, matcha latte, cold brew, or milk flavors in seconds.",
      },
    ],
    faqsVi: [
      {
        q: "Có thể đổi màu nước bên trong chai thủy tinh cho nhiều hương vị khác nhau không?",
        a: "Có. Bạn dễ dàng chọn bất kỳ mã màu nào và chỉnh độ trong/đục của chất lỏng để render hàng loạt vị dâu, xoài, vải, matcha hay cà phê sữa chỉ trong vài giây.",
      },
    ],
    relatedSlugs: ["pet-bottle-mockup", "pp-bottle-mockup", "tray-mockup", "carton-mockup", "rigid-gift-box-mockup"],
  },

  {
    slug: "pet-bottle-mockup",
    category: "pet-bottles",
    isCategoryHub: true,
    studioHref: "/studio?model=pet-aloe#workspace",
    poster: "/models/bottles/pet-500-aloe-poster.webp",
    priority: 0.91,
    code: "320 mL → 1.5 L",
    capacityBadgeEn: "PET Bottles · 11 Models",
    capacityBadgeVi: "Chai Nhựa PET · 11 Mẫu",
    titleEn: "3D PET Plastic Beverage Bottle Mockup (320 mL – 1.5 L)",
    titleVi: "Mockup Chai Nhựa PET 3D (320 mL – 1.5 Lít)",
    metaTitleEn: "PET Bottle Mockup 3D — 330 mL, 500 mL, 1 L & 1.5 L Plastic Bottle Studio",
    metaTitleVi: "Mockup Chai Nhựa PET 3D Online — 320 mL, 330 mL, 500 mL, 1 Lít & 1.5 Lít",
    metaDescriptionEn:
      "Create photorealistic 3D PET plastic bottle mockups in 320 mL, 325 mL, 330 mL sparkling energy, 350 mL, 500 mL, 1 L, and 1.5 L sizes. Customize short or full shrink-sleeve labels, sparkling bubbles, aloe/nata inclusions, and 8K PNG export.",
    metaDescriptionVi:
      "Tạo mockup chai nhựa PET 3D đầy đủ dung tích 320 mL, 325 mL, 330 mL tăng lực có gas, 350 mL, 500 mL, 1 Lít và 1.5 Lít. Hỗ trợ nhãn ngắn/full thân, thạch dừa/nha đam, bọt gas và xuất ảnh PNG tới 8K.",
    h1En: "3D PET Plastic Beverage Bottle Mockups (320 mL to 1.5 L)",
    h1Vi: "Mockup Chai Nhựa PET Đồ Uống 3D (320 mL đến 1.5 Lít)",
    introEn:
      "Present bottled water, aloe vera juice, nata de coco drinks, sparkling energy beverages, iced tea, and family-size 1 L / 1.5 L fruit juices on crystal-clear 3D PET bottles with customizable liquid, tamper-ring caps, and short or full-body labels.",
    introVi:
      "Tạo hình ảnh sản phẩm chân thực cho nước nha đam, nước thạch dừa, nước tăng lực có gas, trà đóng chai và nước trái cây cỡ gia đình 1 Lít / 1.5 Lít trên 11 mẫu chai nhựa PET trong suốt kèm vòng niêm phong nắp.",
    keywordsEn: [
      "PET bottle mockup 3D",
      "plastic bottle mockup online",
      "500ml plastic bottle mockup",
      "330ml energy drink bottle mockup",
      "1L juice bottle mockup",
      "1.5L PET bottle mockup",
      "aloe vera bottle mockup",
    ],
    keywordsVi: [
      "mockup chai nhựa PET 3D",
      "mockup chai 500ml",
      "mockup chai nước 1.5 lít",
      "mockup chai nước tăng lực 330ml",
      "mockup chai thạch dừa 320ml",
      "mockup chai nha đam 500ml",
    ],
    highlightsEn: [
      "11 PET bottle models covering 320 mL, 325 mL, 330 mL, 350 mL, 500 mL, 1 L, and 1.5 L",
      "Dedicated sparkling carbonation bubbles (330 mL energy), aloe pulp & nata de coco cubes",
      "Both short band labels and full-height shrink-sleeve label options",
      "Customizable plastic cap color, tamper ring, liquid color & 8K transparent PNG output",
    ],
    highlightsVi: [
      "11 mẫu chai PET từ 320 mL, 325 mL, 330 mL, 350 mL, 500 mL đến 1 Lít và 1.5 Lít",
      "Tích hợp hiệu ứng bọt gas sủi (chai 330 mL), hạt nha đam và thạch dừa bên trong chất lỏng",
      "Hỗ trợ cả phiên bản nhãn quấn thân ngắn lẫn nhãn màng co full thân chai",
      "Đổi màu nắp nhựa, vòng cổ, màu nước và xuất PNG tách nền độ phân giải tới 8K",
    ],
    specs: [
      { labelEn: "Capacities", labelVi: "Dung tích", valueEn: "320, 325, 330, 350, 500 mL, 1 L (2 shapes), 1.5 L", valueVi: "320, 325, 330, 350, 500 mL, 1 Lít (2 dáng), 1.5 Lít" },
      { labelEn: "Popular Label Sizes", labelVi: "Khổ nhãn phổ biến", valueEn: "500 mL Short (220×77 mm), 500 mL Full (220×153 mm), 1.5 L Full (296×257 mm)", valueVi: "500 mL ngắn (220×77 mm), 500 mL dài (220×153 mm), 1.5 L dài (296×257 mm)" },
      { labelEn: "Export", labelVi: "Xuất file", valueEn: "2K / 4K / 8K Transparent PNG + 3D Share Link", valueVi: "PNG tách nền 2K / 4K / 8K + Link duyệt 3D" },
    ],
    variants: [
      { labelEn: "PET 320 mL · Nata de Coco", labelVi: "Chai PET 320 mL · Thạch dừa", spec: "195 × 50 mm / 206 × 125 mm", studioHref: "/studio?model=pet-nata-watermelon#workspace" },
      { labelEn: "PET 330 mL · Sparkling Energy", labelVi: "Chai PET 330 mL · Tăng lực có gas", spec: "183 × 77 mm", studioHref: "/studio?model=pet-330-energy#workspace" },
      { labelEn: "PET 500 mL · Short & Full Label", labelVi: "Chai PET 500 mL · Nhãn ngắn & dài", spec: "220 × 77 mm / 220 × 153 mm", studioHref: "/studio?model=pet-aloe#workspace" },
      { labelEn: "PET 1 L · Juice Bottle", labelVi: "Chai PET 1 Lít · Nước ép", spec: "268 × 217 mm", studioHref: "/studio?model=pet-1000-juice#workspace" },
      { labelEn: "PET 1.5 L · Family Size", labelVi: "Chai PET 1.5 Lít", spec: "296 × 257 mm", studioHref: "/studio?model=pet-1500-juice#workspace" },
    ],
    faqsEn: [
      {
        q: "Can I preview sparkling bubbles inside the 330 mL PET energy bottle?",
        a: "Yes. The 330 mL PET Energy model includes a dedicated sparkling gas bubble shader with adjustable carbonation intensity and liquid color.",
      },
    ],
    faqsVi: [
      {
        q: "Chai PET 500 mL và 1.5 Lít có cả bản nhãn ngắn và nhãn phủ kín thân không?",
        a: "Có. Cả dòng 320 mL, 500 mL và 1.5 Lít đều có 2 biến thể nhãn ngắn và nhãn full thân (shrink sleeve) ngay trong thư viện.",
      },
    ],
    relatedSlugs: ["glass-bottle-mockup", "pp-bottle-mockup", "carton-mockup", "tray-mockup"],
  },

  {
    slug: "pp-bottle-mockup",
    category: "pp-bottles",
    isCategoryHub: true,
    studioHref: "/studio?model=pp-500#workspace",
    poster: "/models/bottles/pp-500-poster.webp",
    priority: 0.85,
    code: "500 mL → 2 L",
    capacityBadgeEn: "Opaque PP · 6 Models",
    capacityBadgeVi: "Chai Nhựa PP · 6 Mẫu",
    titleEn: "3D Opaque PP Bottle Mockup (500 mL – 2 L)",
    titleVi: "Mockup Chai Nhựa PP Đục 3D (500 mL – 2 Lít)",
    metaTitleEn: "PP Bottle Mockup 3D — 500 mL, 1 L, 1.25 L & 2 L Opaque Milk & Jug Bottles",
    metaTitleVi: "Mockup Chai Nhựa PP Đục 3D — 500 mL, 1 Lít, 1.25 Lít & 2 Lít",
    metaDescriptionEn:
      "Create 3D opaque white PP / HDPE plastic bottle mockups in 500 mL, 1 L, 1.25 L, and 2 L sizes for dairy milk, yogurt drinks, sauces, syrups, and household liquids.",
    metaDescriptionVi:
      "Tạo mockup chai nhựa PP/HDPE trắng đục 3D dung tích 500 mL, 1 Lít, 1.25 Lít và 2 Lít cho sữa chua uống, sữa tươi, siro, nước xốt và đồ uống dung tích lớn.",
    h1En: "3D Opaque PP Plastic Bottle Mockups (500 mL · 1 L · 1.25 L · 2 L)",
    h1Vi: "Mockup Chai Nhựa PP Đục 3D (500 mL · 1 Lít · 1.25 Lít · 2 Lít)",
    introEn:
      "Designed for dairy milk, drinking yogurt, plant-based smoothies, culinary syrups, and household bottles—six satin-finish opaque PP bottle silhouettes from 500 mL up to 2 L with customizable bottle body and cap tints.",
    introVi:
      "Phù hợp cho sữa thanh trùng, sữa chua uống, sinh tố đóng chai, siro pha chế và hóa mỹ phẩm — gồm 6 kiểu dáng chai nhựa PP đục từ 500 mL đến 2 Lít, đổi màu thân chai và màu nắp linh hoạt.",
    keywordsEn: [
      "PP bottle mockup 3D",
      "opaque plastic bottle mockup",
      "1L milk bottle mockup",
      "2L plastic bottle mockup",
      "yogurt drink bottle mockup",
      "HDPE bottle mockup online",
    ],
    keywordsVi: [
      "mockup chai nhựa PP 3D",
      "mockup chai sữa 1 lít",
      "mockup chai nhựa 2 lít",
      "mockup chai nhựa trắng đục",
    ],
    highlightsEn: [
      "6 opaque PP bottle molds: 500 mL (2 styles), 1 L (2 styles), 1.25 L, and 2 L",
      "Customize bottle body tint, surface roughness, cap color, and matte/glossy labels",
      "Large-format wrap areas up to 356 × 242 mm (2 L bottle) with 8K PNG export",
    ],
    highlightsVi: [
      "6 khuôn chai PP đục đa dạng: 500 mL (2 dáng), 1 Lít (2 dáng), 1.25 Lít và 2 Lít",
      "Tùy chỉnh màu thân chai nhựa, độ nhám, màu nắp và hiệu ứng nhãn mờ/bóng",
      "Khổ nhãn lớn tới 356 × 242 mm (chai 2 Lít), xuất ảnh PNG tách nền tới 8K",
    ],
    specs: [
      { labelEn: "Capacities", labelVi: "Dung tích", valueEn: "500 mL (2 molds), 1 L (2 molds), 1.25 L, 2 L", valueVi: "500 mL (2 kiểu), 1 Lít (2 kiểu), 1.25 Lít, 2 Lít" },
      { labelEn: "Label Print Areas", labelVi: "Khổ nhãn in", valueEn: "210×185 mm (500 mL) to 356×242 mm (2 L)", valueVi: "Từ 210×185 mm (500 mL) đến 356×242 mm (2 Lít)" },
    ],
    variants: [
      { labelEn: "PP 500 mL (Style 1 & 2)", labelVi: "Chai PP 500 mL (Kiểu 1 & 2)", spec: "210 × 185 mm", studioHref: "/studio?model=pp-500#workspace" },
      { labelEn: "PP 1 L (Style 1 & 2)", labelVi: "Chai PP 1 Lít (Kiểu 1 & 2)", spec: "300 × 182 mm / 272 × 237 mm", studioHref: "/studio?model=pp-1000#workspace" },
      { labelEn: "PP 1.25 L Bottle", labelVi: "Chai PP 1.25 Lít", spec: "300 × 227 mm", studioHref: "/studio?model=pp-1250#workspace" },
      { labelEn: "PP 2 L Large Bottle", labelVi: "Chai PP 2 Lít", spec: "356 × 242 mm", studioHref: "/studio?model=pp-2000#workspace" },
    ],
    faqsEn: [
      {
        q: "Can I tint the opaque PP bottle body to beige, pastel pink, or dark colors?",
        a: "Yes. Use the Body Color picker in Studio to change the molded PP plastic color independently from your label artwork and cap color.",
      },
    ],
    faqsVi: [
      {
        q: "Có thể đổi màu thân chai PP từ trắng sang màu kem, đen hoặc màu pastel không?",
        a: "Có. Bạn chỉnh màu thân chai nhựa (Body Color) và màu nắp độc lập với màu nhãn thiết kế ngay trong Studio.",
      },
    ],
    relatedSlugs: ["pet-bottle-mockup", "glass-bottle-mockup", "tetra-prisma-carton-mockup", "carton-mockup"],
  },

  // ==================== CUPS & POUCHES ====================
  {
    slug: "paper-coffee-cup-mockup",
    category: "cups-pouches",
    studioHref: "/studio?model=cup-paper-2-12oz#workspace",
    poster: "/models/cups/paper-cup-2-poster.webp",
    priority: 0.91,
    code: "4 oz → 22 oz",
    capacityBadgeEn: "Paper Cups · 10 Sizes × 2 Styles",
    capacityBadgeVi: "Ly Giấy Cà Phê · 10 Cỡ × 2 Kiểu",
    titleEn: "Paper Coffee Cup Mockup 3D with Lid & Sleeve (4 oz – 22 oz)",
    titleVi: "Mockup Ly Giấy Cà Phê 3D Kèm Nắp & Quai Giấy (4 oz – 22 oz)",
    metaTitleEn: "Paper Coffee Cup Mockup 3D (8 oz, 12 oz, 16 oz, 22 oz + Cup Sleeve & Dieline)",
    metaTitleVi: "Mockup Ly Giấy Cà Phê 3D (8 oz, 12 oz, 16 oz, 22 oz + Quai Giấy & Dieline)",
    metaDescriptionEn:
      "Create photorealistic 3D paper coffee cup mockups across 10 capacities (4 oz to 22 oz / 120–650 mL) in Classic and Ergonomic lid styles, with removable kraft/printed heat sleeves, conical fan dielines, and 8K PNG export.",
    metaDescriptionVi:
      "Tạo mockup ly giấy cà phê mang đi 3D đủ 10 dung tích (4 oz đến 22 oz / 120–650 mL) với 2 kiểu nắp Classic & Ergonomic, quai giấy cách nhiệt in logo, dieline hình quạt chuẩn mm và xuất ảnh PNG 8K.",
    h1En: "3D Paper Coffee Cup Mockup with Lid & Sleeve (4 oz – 22 oz)",
    h1Vi: "Mockup Ly Giấy Cà Phê 3D Kèm Nắp & Quai Giấy (4 oz – 22 oz)",
    introEn:
      "Design takeaway café branding across 10 industry-standard cup capacities (4, 6, 8, 9, 10, 12, 14, 16, 20, and 22 oz) with live conical-fan dieline warping, toggleable sip lids, and printable corrugated cup sleeves.",
    introVi:
      "Thiết kế nhận diện thương hiệu quán cà phê & trà sữa với đầy đủ 10 cỡ ly tiêu chuẩn (4, 6, 8, 9, 10, 12, 14, 16, 20 và 22 oz), tự động uốn cong artwork theo dieline hình quạt, bật/tắt nắp ly và in riêng quai giấy cách nhiệt.",
    keywordsEn: [
      "paper coffee cup mockup 3D",
      "12 oz coffee cup mockup",
      "16 oz takeaway cup mockup",
      "coffee cup with sleeve mockup",
      "hot beverage paper cup dieline",
      "cafe cup mockup online free",
    ],
    keywordsVi: [
      "mockup ly giấy cà phê 3D",
      "mockup cốc giấy 12oz 16oz",
      "mockup ly cà phê mang đi",
      "mockup quai giấy bọc ly",
      "dieline ly giấy hình quạt",
    ],
    highlightsEn: [
      "20 total cup variations: 10 capacities (4 oz – 22 oz) × 2 lid styles (Classic & Ergonomic sloped lid)",
      "Separate printable artwork slots for both the conical cup body AND the heat-insulating cup sleeve",
      "Toggle cup lid visibility, adjust sip-hole size, and preview live conical fan dieline guides",
      "Export crisp transparent PNGs up to 8K for café menus, pitch decks, and social media",
    ],
    highlightsVi: [
      "20 phiên bản ly giấy: 10 cỡ dung tích (4 oz – 22 oz) × 2 kiểu nắp (Classic & Ergonomic vát miệng)",
      "Tách riêng 2 vùng in artwork độc lập: thân ly hình nón VÀ quai giấy bọc ly (cup sleeve)",
      "Bật/tắt nắp ly, chỉnh kích thước lỗ uống và xem đường gióng dieline hình quạt trực tiếp",
      "Xuất ảnh PNG tách nền tới 8K sắc nét cho menu quán, bộ nhận diện và mạng xã hội",
    ],
    specs: [
      { labelEn: "Capacities", labelVi: "Dung tích", valueEn: "4, 6, 8, 9, 10, 12, 14, 16, 20, 22 oz (120–650 mL)", valueVi: "4, 6, 8, 9, 10, 12, 14, 16, 20, 22 oz (120–650 mL)" },
      { labelEn: "Popular 12 oz Fan Frame", labelVi: "Khổ quạt ly 12 oz", valueEn: "272.2 × 127.5 mm (cup) · 256.4 × 82.4 mm (sleeve)", valueVi: "272.2 × 127.5 mm (thân ly) · 256.4 × 82.4 mm (quai ly)" },
      { labelEn: "Lid & Sleeve Controls", labelVi: "Tùy chỉnh nắp & quai", valueEn: "Removable lid, custom lid color, removable printable sleeve", valueVi: "Ẩn/hiện nắp, đổi màu nắp, ẩn/hiện & in riêng quai giấy" },
    ],
    variants: [
      { labelEn: "8 oz (240 mL) Small Café Cup", labelVi: "Ly giấy 8 oz (240 mL)", spec: "Ergo lid + sleeve", studioHref: "/studio?model=cup-paper-2-8oz#workspace" },
      { labelEn: "12 oz (355 mL) Medium Coffee Cup", labelVi: "Ly giấy 12 oz (355 mL)", spec: "Ergo lid + sleeve", studioHref: "/studio?model=cup-paper-2-12oz#workspace" },
      { labelEn: "16 oz (473 mL) Grande / Large Cup", labelVi: "Ly giấy 16 oz (473 mL)", spec: "Ergo lid + sleeve", studioHref: "/studio?model=cup-paper-2-16oz#workspace" },
      { labelEn: "12 oz Classic Flat-Rim Cup", labelVi: "Ly giấy 12 oz · Nắp Classic", spec: "Classic lid", studioHref: "/studio?model=cup-paper-12oz#workspace" },
    ],
    faqsEn: [
      {
        q: "Can I put one logo on the paper cup and a different design on the kraft sleeve?",
        a: "Yes. Paper Cup 2 provides independent artwork upload slots for both the cup body and the heat sleeve, plus a toggle to hide the sleeve whenever you want a bare cup render.",
      },
    ],
    faqsVi: [
      {
        q: "Có thể in logo riêng trên thân ly và thiết kế khác trên quai giấy bọc ly không?",
        a: "Có. Mẫu Paper Cup 2 hỗ trợ 2 lớp artwork riêng biệt cho thân ly và quai bọc ly, đồng thời cho phép ẩn/hiện quai ly hoặc nắp ly bất kỳ lúc nào.",
      },
    ],
    relatedSlugs: ["coffee-stick-pack-mockup", "folding-box-mockup", "180ml-mini-can-mockup", "mailer-box-mockup"],
  },

  {
    slug: "coffee-stick-pack-mockup",
    category: "cups-pouches",
    studioHref: "/studio?model=pouch-stick-18g#workspace",
    poster: "/models/pouches/stick-pack-18g-poster.webp",
    priority: 0.88,
    code: "18 g · 35×154 mm",
    capacityBadgeEn: "Flexible Stick Pack",
    capacityBadgeVi: "Gói Stick Pack 18g",
    titleEn: "Coffee Stick Pack & Sachet Mockup 3D (18 g · 35×154 mm)",
    titleVi: "Mockup Gói Cà Phê Stick / Túi Sachet 18g 3D",
    metaTitleEn: "Coffee Stick Pack Mockup 3D (18 g Sachet Pouch & 1:1 Flat Dieline)",
    metaTitleVi: "Mockup Gói Cà Phê Stick 3D (Gói Sachet 18g · Dieline 70×154 mm)",
    metaDescriptionEn:
      "Create photorealistic 3D coffee stick pack & powder sachet mockups (18–20 g, 35×154 mm, zig-zag crimped ends, folded back fin seal) with a calibrated 70×154 mm flat roll-film dieline and 8K PNG export.",
    metaDescriptionVi:
      "Tạo mockup gói cà phê hòa tan 3-in-1 / gói bột stick pack 18–20g 3D (kích thước 35×154 mm, mép ép răng cưa & đường hàn lưng) kèm dieline cuộn màng phẳng 70×154 mm chuẩn 1:1 và xuất PNG 8K.",
    h1En: "3D Coffee Stick Pack & Sachet Pouch Mockup (18 g · 35×154 mm)",
    h1Vi: "Mockup Gói Cà Phê Stick & Túi Sachet 18g 3D (35×154 mm)",
    introEn:
      "Built for 3-in-1 instant coffee, collagen & electrolyte powders, matcha sticks, and sugar/supplement sachets—featuring realistic zig-zag crimped top/bottom seals, folded back fin seam, metallic/matte laminate finishes, and a 70 × 154 mm flat roll-film dieline.",
    introVi:
      "Thiết kế dành cho cà phê hòa tan 3-in-1, bột collagen, bột điện giải, matcha stick và thực phẩm bổ sung dạng gói que — có mép hàn răng cưa 2 đầu, đường hàn lưng chân thực, tùy chỉnh màng mờ/bóng/nhôm và dieline cuộn màng 70 × 154 mm.",
    keywordsEn: [
      "stick pack mockup 3D",
      "coffee stick pack mockup",
      "sachet pouch mockup online",
      "3-in-1 coffee sachet mockup",
      "electrolyte stick pack mockup",
      "collagen stick pouch 3D",
    ],
    keywordsVi: [
      "mockup gói cà phê stick",
      "mockup túi sachet 3D",
      "mockup gói cà phê hòa tan 3 in 1",
      "mockup gói bột collagen stick",
      "dieline gói cà phê stick 18g",
    ],
    highlightsEn: [
      "True 18–20 g stick pack proportions (35 × 154 mm finished · 70 × 154 mm flat roll film)",
      "Crisp zig-zag crimped ends and folded back fin seal with realistic laminate sheen",
      "Switch between matte film, glossy laminate, and metallic aluminum-foil finishes",
      "Built-in 1:1 mm SVG roll-film dieline guide inside the Artwork Editor",
    ],
    highlightsVi: [
      "Chuẩn kích thước gói stick 18–20g (thành phẩm 35 × 154 mm · khổ màng phẳng 70 × 154 mm)",
      "Mép hàn răng cưa 2 đầu và đường hàn lưng gập chuẩn thực tế sản xuất",
      "Tùy chỉnh chất liệu màng mờ, màng bóng hoặc màng ghép nhôm ánh kim",
      "Sẵn khung gióng dieline cuộn màng SVG 1:1 mm ngay trong khung chỉnh sửa Artwork",
    ],
    specs: [
      { labelEn: "Finished Size", labelVi: "Kích thước thành phẩm", valueEn: "35 × 154 mm (18–20 g powder stick)", valueVi: "35 × 154 mm (gói bột 18–20 g)" },
      { labelEn: "Flat Roll-Film Dieline", labelVi: "Khổ màng in phẳng", valueEn: "70 × 154 mm (front + back + fin seal)", valueVi: "70 × 154 mm (mặt trước + sau + biên hàn lưng)" },
      { labelEn: "Export", labelVi: "Định dạng xuất", valueEn: "2K / 4K / 8K Transparent PNG & 3D Share Link", valueVi: "PNG tách nền 2K / 4K / 8K & Link 3D" },
    ],
    faqsEn: [
      {
        q: "Does the stick pack mockup show both the front design and back nutrition panel?",
        a: "Yes. Upload one 70 × 154 mm flat roll-film artwork aligned to the built-in SVG guide, and orbit 360° in 3D to inspect both the front face and the folded back fin seam.",
      },
    ],
    faqsVi: [
      {
        q: "Có thể xem cả mặt trước và mặt sau (đường hàn lưng) của gói cà phê stick không?",
        a: "Có. Bạn chỉ cần tải file thiết kế màng phẳng 70 × 154 mm theo khung SVG có sẵn và xoay 360° để kiểm tra cả mặt trước lẫn phần thông tin dinh dưỡng mặt sau.",
      },
    ],
    relatedSlugs: ["paper-coffee-cup-mockup", "folding-box-mockup", "180ml-mini-can-mockup", "mailer-box-mockup"],
  },
]);

/** Full catalog combining all core hub/item pages and all granular per-model pages (42 total). */
export const SEO_MOCKUP_PAGES: readonly SeoMockupPageEntry[] = Object.freeze([
  ...CORE_SEO_MOCKUP_PAGES,
  ...EXTENDED_SEO_MOCKUP_PAGES,
]);

export function getSeoMockupBySlug(slug: string): SeoMockupPageEntry | undefined {
  return SEO_MOCKUP_PAGES.find((item) => item.slug === slug);
}

export function getRelatedSeoMockups(entry: SeoMockupPageEntry): SeoMockupPageEntry[] {
  return entry.relatedSlugs
    .map((slug) => getSeoMockupBySlug(slug))
    .filter((item): item is SeoMockupPageEntry => Boolean(item));
}

export function getSeoMockupText(entry: SeoMockupPageEntry, locale: UiLocale) {
  const en = locale === "en";
  return {
    title: en ? entry.titleEn : entry.titleVi,
    metaTitle: en ? entry.metaTitleEn : entry.metaTitleVi,
    metaDescription: en ? entry.metaDescriptionEn : entry.metaDescriptionVi,
    h1: en ? entry.h1En : entry.h1Vi,
    intro: en ? entry.introEn : entry.introVi,
    capacityBadge: en ? entry.capacityBadgeEn : entry.capacityBadgeVi,
    keywords: en ? entry.keywordsEn : entry.keywordsVi,
    highlights: en ? entry.highlightsEn : entry.highlightsVi,
    faqs: en ? entry.faqsEn : entry.faqsVi,
  };
}
