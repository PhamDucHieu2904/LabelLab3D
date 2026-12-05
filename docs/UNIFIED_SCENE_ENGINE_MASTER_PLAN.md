# UNIFIED STUDIO SCENE ENGINE 2.0 — MASTER ARCHITECTURE & IMPLEMENTATION PLAN

> **Dự án:** Labellab / HyperMockup 3D Web Studio (`3D mockup web version`)
> **Phiên bản tài liệu:** 1.0 · **Ngày lập:** 2026-12-05
> **Trạng thái:** Đã hoàn tất nghiên cứu kỹ thuật đối chiếu `virtualthreads.io` & kiểm toán toàn bộ mã nguồn hiện tại; sẵn sàng triển khai từ **Phase 1**.
> **Phạm vi áp dụng:** Toàn bộ 4 dòng sản phẩm 3D trong Studio (`Bottles & Cans`, `Cups & Pouches`, `Boxes & Trays / Packaging CAD`, `Fashion & Apparel / Garment CAD`), hệ thống xuất ảnh `1K–8K PNG`, lưu dự án `Local / Cloud`, và trang chia sẻ công khai `/s/[token]`.

---

## 0. Hướng Dẫn Nhanh Để Tiếp Tục Công Việc Tại Máy Nhà (Quick Handoff)

Khi bạn `git pull` dự án về máy nhà và mở session AI/IDE mới để bắt đầu code, chỉ cần:
1. Chỉ định đọc file này: `docs/UNIFIED_SCENE_ENGINE_MASTER_PLAN.md`.
2. Chốt 4 quyết định sản phẩm ở **Mục 8 (Open Decisions)** bên dưới (hoặc dùng ngay giá trị mặc định đã đánh dấu `(Recommended)`).
3. Ra lệnh bắt đầu cuốn chiếu từng giai đoạn: **"Triển khai Phase 1 theo `docs/UNIFIED_SCENE_ENGINE_MASTER_PLAN.md`"** → kiểm thử `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` → chuyển tiếp Phase 2, 3, 4.

---

## 1. Báo Cáo Nghiên Cứu & Giải Mã Kỹ Thuật `virtualthreads.io`

Ngày `2026-12-05`, chúng tôi đã khảo sát trực tiếp runtime Three.js, DOM UI, tài nguyên mạng và bundle JS công khai tại `https://www.virtualthreads.io/pro-configerator` (cùng `/walking-t-shirt`, `/products`, `/info`, `/updates`) để giải mã chính xác vì sao hệ thống của họ đạt được đồng thời **3 đặc tính ấn tượng**:
1. **Ánh sáng cực kỳ chân thực và hài hòa, không bao giờ bị gắt/chói mắt ("tức mắt")**.
2. **Bóng đổ sản phẩm và bóng Gobo (tán lá, cửa sổ, rèm) hòa vào phông nền mượt như ảnh chụp studio thật**.
3. **Kiến trúc vận hành siêu mượt 60 FPS và ổn định ngay trên laptop phổ thông**.

### 1.1. Tóm Tắt 7 Bí Mật Kỹ Thuật Đã Kiểm Chứng

| # | Hạng mục kỹ thuật | Thực tế đo đạc trên `virtualthreads.io` | Ý nghĩa kiến trúc cho dự án của ta |
|---|---|---|---|
| **1** | **Engine & Tone Mapping** | Three.js `r186`, `WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false })`, **`THREE.NeutralToneMapping`** (`7`), `toneMappingExposure = 1.35`, `SRGBColorSpace`, DPR cap `min(dpr, 2)` desktop / `1.5` mobile / `3` export | Dùng duy nhất **1 phép chuyển tông chuẩn màu e-commerce** (`Khronos PBR Neutral`) cho toàn bộ hệ thống — không đổi tone mapping lộn xộn giữa các model. |
| **2** | **Procedural Studio IBL (0 KB HDRI)** | **Không tải bất kỳ file `.hdr` hay `.exr` nào.** Sinh cubemap bằng `PMREMGenerator.fromScene(studioScene, 0.03)` từ 1 phòng chụp ảo gồm Gradient Dome + **5 tấm đèn Softbox phát sáng** (chi tiết ở Mục 1.2) | Xóa bỏ hoàn toàn sự phụ thuộc vào các file `.exr` hàng MB (`6.95 MB` + `1.03 MB`), khởi tạo `< 3 ms`, kiểm soát toán học tuyệt đối từng vệt phản xạ. |
| **3** | **Tỉ lệ Key-to-Fill chuẩn nhiếp ảnh** | Chỉ dùng **DUY NHẤT 1 `DirectionalLight` chính** (`#fbfcff`, `intensity = 1.75`, tăng lên `3.2` khi bật Gobo). **KHÔNG có `AmbientLight`, `HemisphereLight`, `SpotLight` hay `PointLight`.** Quan trọng nhất: **`scene.environmentIntensity = 0.30`** (hạ xuống **`0.13`** khi bật Gobo!) | **Bí quyết "không tức mắt"!** Dự án ta đang để `environmentIntensity = 0.85` làm bệt phẳng mọi vùng tối. Hạ fill môi trường xuống `~0.30` và để Key Light dẫn dắt (tỉ lệ `Key:Fill ≈ 5:1 → 8:1`) sẽ tạo khối sâu dịu mắt tức thì. |
| **4** | **Camera-Anchored Lighting Rig** | Cả `scene.environmentRotation.y` và hướng của `DirectionalLight` đều xoay theo góc phương vị camera (`atan2(cam.x - target.x, cam.z - target.z)`) | Khi xoay 360° ra mặt sau sản phẩm, bố cục Key–Fill–Rim vẫn luôn cân đối, không bao giờ tối đen mặt lưng. |
| **5** | **Analytical Ray-Cast Cyclorama + Gobo Wall (`BACKDROP_SHADOW_WALL`)** | Nền studio không phải CSS 2D và không phải mesh tường 3D. Là **1 full-screen NDC quad (`PlaneGeometry(2, 2)`, `renderOrder = -1000`, `depthTest: false`, `toneMapped: false`)** ray-cast phân tích vào phòng Cyclorama ảo (Tường + Cung Cove `1/4` + Sàn) | 1 draw call duy nhất, 0 đường nối (seam), tự co giãn theo kích thước sản phẩm, nhận đồng thời bóng đổ thật của sản phẩm + bóng Gobo 3D + soft highlight rolloff + `1/255` dither chống sọc màu. Màu nền mặc định là **`#D2D0CC`** (xám đá ấm ~81% sáng), không dùng `#FFFFFF` chói mắt. |
| **6** | **Shadow Map & 24-Tap Vogel Disk PCF** | `PCFShadowMap` `2048×2048` (lưu ý: `PCFSoftShadowMap` đã bị gỡ trong Three.js mới), `bias = -4e-4`, `normalBias = 0.15`, frustum siết sát `1.15 × radius`. Patch shader `onBeforeCompile` dùng **24-tap Vogel Disk PCF** (10 taps mobile) xoay per-pixel bằng `interleavedGradientNoise` + slope-aware bias + chiếu cùng hàm Gobo `shadowLightAt(worldPos)` lên cả sản phẩm | Bóng đổ cực mịn, không răng cưa, không shadow acne, và tia sáng qua tán lá/cửa sổ Gobo rơi **liền mạch từ bề mặt sản phẩm xuống bức tường phía sau trong không gian 3D thật**. |
| **7** | **Render-on-Demand + R2 Progressive Refiner** | Đang kéo xoay: **1 sample/frame @ 60 FPS**. Khi thả chuột đứng yên: tích lũy vào `HalfFloat` render target tới **64 samples (Desktop) / 20 samples (Mobile)** theo chuỗi **R2 quasi-random** rung đồng thời camera subpixel AA + khẩu độ Area Light (`dist * tan(softness / 2)`), tự điều tốc `1..4 samples/rAF` theo frame-time (`1/35s` .. `1/55s`) | Đạt cả 2 cực phẩm: **tương tác 60 FPS nhẹ như không** và **ảnh dừng mượt như raytracing offline** (penumbra bóng mềm vật lý + 8× SSAA sắc nét). |

### 1.2. Thông Số Định Lượng Phòng Chụp Ảo Của VirtualThreads (Tham Chiếu Hiệu Chuẩn)

- **Vòm bao quanh (`SphereGeometry(40, 32, 16)`, `BackSide`):**
  - Chuyển sắc `mix(floorBounce, ceiling, smoothstep(0.2, 0.8, up))`
  - `floorBounce = vec3(0.33, 0.325, 0.32)` (ấm nhẹ)
  - `ceiling = vec3(0.30, 0.31, 0.33)` (mát nhẹ)
- **5 tấm đèn Softbox phát sáng (`PlaneGeometry` hướng `lookAt(0,0,0)`, `MeshBasicMaterial` nhân intensity HDR):**
  1. Overhead fill: `#fffcf8`, intensity `9.0`, kích thước `26 × 18`, tọa độ `[0, 26, 8]`
  2. Key-side large softbox: `#fffdfa`, intensity `7.0`, kích thước `16 × 24`, tọa độ `[-22, 6, 20]`
  3. Cool right fill: `#f8faff`, intensity `2.4`, kích thước `18 × 24`, tọa độ `[24, 2, 16]`
  4. Cool left rim/strip: `#f3f6ff`, intensity `8.0`, kích thước `4 × 30`, tọa độ `[-20, 4, -22]`
  5. Warm right rim/strip: `#fff4e8`, intensity `8.0`, kích thước `4 × 30`, tọa độ `[20, 4, -22]`
- **Công thức Backdrop & Gobo Wall (`BACKDROP_SHADOW_WALL`):**
  - Khi tắt Gobo: paper gradient `uColor * mix(1.14, 0.72, smoothstep(0.1, 0.85, distance(vUv, vec2(0.5, 0.56))))` + **Drop Shadow** từ orthographic silhouette `384×384` chạy 2-pass separable 17-tap Gaussian blur (`radii 2.4` và `1.1`, `uOpacity = 0.42`, `renderOrder = -900`).
  - Khi bật Gobo: ray-cast `setHit(uEye, ray, normal)` vào Wall + Floor + Quarter-Circle Cove; lấy mẫu `patterned = shadowLightAt(hit)` (fade ngoài `coreHalf = 0.5` qua `fadeWidth = 0.15` về mean luminance, chặn đáy `minMean = 0.05`); lấy mẫu `wallKeyVisibility(hit)` từ `uKeyShadowMap` bằng 10-tap Vogel disk; trộn `fill = min(uShadowCastFill, patterned); key = fill + (patterned - fill) * vis` (sàn tối thiểu `0.35`); nhân `dot(normal, uKeyDirection)`, trộn `uWallKeyShare = 0.6`; nén highlight mềm:
    $$L_{\text{out}} = \begin{cases} x & \text{if } x \le 1 \\ 1 + \dfrac{x - 1}{1 + 2.5(x - 1)} & \text{if } x > 1 \end{cases}$$
    và cộng screen-space dither `1/255`.
- **Tài nguyên Gobo & Texture quan sát được (tải lười `.webp` từ DigitalOcean Spaces):**
  - 9 file Gobo siêu nhẹ (`9.9 KB` – `40.5 KB`/file): `gobo-window-arched.webp` (`9,954 B`), `gobo-window-four.webp`, `gobo-window-sash.webp`, `gobo-window-industrial.webp`, `gobo-blinds-venetian.webp`, `gobo-blinds-vertical.webp`, `gobo-palm.webp` (`40,496 B`), `gobo-tree.webp`, `gobo-dapple.webp`.
  - Bảng UI `Look` gọn gàng: `Background Color` + `Upload image` + `Reset`; `Shadow (Gobos)` chọn theo nhóm (`None / Window / Blinds / Foliage`), chọn nhanh `Light (45%) / Medium / Strong`, và `More options`: `Shadow strength (0–1)`, `Size (-2..2 => ×0.25..×4)`, `Position X/Y (-1..1)`, `Softness (0.1°–3.0°)`, `Rotation (-180°..+180°)`.

---

## 2. Báo Cáo Kiểm Toán Hiện Trạng Mã Nguồn Dự Án (Codebase Audit)

Kiểm toán trực tiếp các file trong repo cho thấy chính xác 5 điểm phân mảnh tạo nên sự "chắp vá" hiện tại:

### 2.1. Ma trận lỗi kiến trúc hiện tại

| # | Vấn đề cốt lõi | File & dòng mã liên quan | Hệ quả trực tiếp |
|---|---|---|---|
| **1** | **3 hệ thống ánh sáng tách rời theo loại model** | `lib/mockup/runtime.ts` (L211–220, L280–301, L404–496, L1885–1894), `lib/viewer/basil-presentation.ts` (L6–18) | - **Beverage & Cups/Pouches (`active`)**: `renderer.shadowMap.enabled = false`, 3 đèn rất yếu (`0.45 / 0.25 / 0.12`), `environmentIntensity = 0.85` → sản phẩm thiếu bóng đổ thật, bị phẳng và gắt.<br>- **Packaging & Apparel (`procedural && !active`)**: rẽ nhánh `if (!isPackaging)` tự hardcode bộ đèn hoàn toàn khác (`1.42 / 0.44 / 0.34`), bật `PCFSoftShadowMap`, bật riêng `progressive-softbox.ts` 12 samples.<br>- **Basil High glass**: `isBasilHighAsset(asset)` đè thẳng `renderer.toneMapping = ACESFilmicToneMapping`, nạp riêng `6.95 MB` EXR (`label-lab-basil-high.exr`), và vô hiệu hóa toàn bộ 6 environment preset của user (`if (settings === DEFAULT_VIEWER_PRESENTATION)` trở thành `false`!). |
| **2** | **Trùng lặp nguồn HDRI & file EXR quá nặng** | `public/environments/label-lab-basil-high.exr` (`6,951,083 B`), `public/environments/studio-softbox.exr` (`1,033,507 B`), `lib/mockup/environment-presets.ts` (5 procedural HDRI `384×192`), `lib/viewer/environment.ts` (1 procedural daylight HDRI `512×256`) | Tổng `~8 MB` file `.exr` tĩnh; 2 bộ sinh procedural HDRI riêng biệt; không có khái niệm Light Rig chuẩn chung cho toàn hệ thống. |
| **3** | **Sân khấu bị chia cắt `Scene 1 (website)` vs `Scene 2 (studio)`** | `lib/labellab/studio-ground.ts`, `lib/labellab/render-backdrop.ts`, `lib/labellab/style-background.ts`, `components/labellab/ViewportDisplayRail.tsx` | - **Scene 1 (`website`)**: nền CSS DOM Hồng/Trắng/Đen + `MovingGrid` + `.product-highlight` CSS — không có sàn 3D, không có bóng đổ.<br>- **Scene 2 (`studio`)**: ép cứng nền trắng `#FFFFFF` chói mắt + `Fog(0xffffff)` + lưới CAD; Packaging & Apparel bị khóa cứng vào Scene 2 nên hoàn toàn không chỉnh được phông nền/sân khấu. |
| **4** | **Sidebar bên trái mới có 2 tầng, thiếu tầng Scene toàn cục** | `components/labellab/LabellabApp.tsx` (L291–307, L3604–3670, L3868–3946, L4607–5087), `app/globals.css` (L4260–4470) | `.editor-rail` chỉ có 2 card: `editor-rail-primary` (Models) và `editor-rail-props` (Model Properties). Nút `backdrop` ("Scene") bị nhét cuối `beverageRailItems` và hoàn toàn biến mất ở Packaging & Apparel. Ngoài ra, Packaging đang dùng nhầm tool ID `"scene"` cho bảng `PackagingArtworkPanel` ("Box Design"). |
| **5** | **Nền 3D bị trói cứng vào UI Theme** | `components/labellab/LabellabApp.tsx` (L3836–3840), `components/labellab/StudioNeutral.module.css` | Không thể tự do chọn màu nền Studio dịu mắt (`#E5E3DF`, `#DCE4EA`, ảnh upload...) độc lập với màu chrome giao diện (Light/Dark). |

### 2.2. Các Ràng Buộc Phải Bảo Toàn Tuyệt Đối Khi Nâng Cấp
Dự án đã có những mô-đun rất chất lượng cần được **bảo toàn và tích hợp mượt** vào Scene Engine mới (tham khảo tài liệu nội bộ hiện có):
- **Khúc xạ thủy tinh / PET (`docs/TILED_RENDER_REFRACTION.md`):** `lib/mockup/runtime.ts` truyền `opticalBackdrop` vào `setBottleBackdrop(scene, ...)` và `setBasilHighBackdrop(scene, ...)`. Scene Engine mới phải render `stageBackdropTarget` **trước** pass sản phẩm khi có vật liệu khúc xạ để chai thủy tinh nhìn xuyên thấy chính xác phông Cyclorama & bóng Gobo phía sau!
- **Xuất PNG độ phân giải cao 1K / 2K / 4K / 8K Tiled Capture (`lib/mockup/runtime.ts` L2810–3060):** Mọi shader của Stage & Output (Cyclorama ray-cast, Gobo, Vignette, Dither) bắt buộc dùng `outputRegion` UV toàn ảnh + ray camera thế giới để ghép tile không bao giờ lộ đường nối (`0 px seam`).
- **Tích hợp 4 domains + `lib/garment-cad/`:** Toàn bộ 4 domain (`Beverage`, `Cups & Pouches`, `Packaging CAD`, `Apparel / Garment CAD`) đều gắn chung qua `MockupRuntime` và interface `ProceduralSubject` (`lib/mockup/contracts.ts`).
- **Lưu trữ & Chia sẻ (`lib/labellab/project-store.ts`, `lib/projects/contracts.ts`, `lib/share/contracts.ts`, `components/share/SharedProjectViewer.tsx`):** `UnifiedSceneConfig` phải serialize JSON gọn sạch, tương thích ngược hoàn toàn với `ScenePreferences` v1 của project đã lưu trước đây.

---

## 3. Kiến Trúc Mục Tiêu: **Unified Studio Scene Engine 2.0**

### 3.1. Giải Quyết Bài Toán Đa Vật Liệu Trong 1 Hệ Ánh Sáng Duy Nhất

Khác với `virtualthreads.io` (chỉ có 1 vật liệu vải lì `roughness ≈ 0.86, metalness = 0`), hệ thống của bạn phải render xuất sắc **4 họ vật liệu trái ngược nhau trên cùng 1 Scene Engine**:
1. **Thủy tinh & Chai PET lỏng (Beverage):** cần phản xạ dọc sắc nét, khúc xạ nền thật, bóng đổ bán trong suốt.
2. **Lon nhôm, nắp thiếc & ép kim (Cans / Foil):** `metalness = 1.0` — cần dải softbox tương phản HDR + Negative Fill để nổi khối trụ kim loại sáng bạc.
3. **Carton, Kraft, Cốc giấy (Packaging / Cups):** `roughness = 0.55–0.90` — cần bóng tiếp xúc đáy mềm và bóng đổ chuẩn trong nắp/khay.
4. **Vải thời trang (Garment-CAD 2.0):** `roughness = 0.85–0.96`, Charlie cloth sheen — cần Key:Fill dịu mắt, nếp gấp sâu và bóng Gobo nghệ thuật.

**Nguyên tắc quang học cốt lõi:**
> Tách biệt **Năng lượng phản xạ định hướng (Specular Strip-Boxes diện tích hẹp, luminance HDR cao `6.0–12.0` + Negative Fill Flags trong PMREM)** khỏi **Năng lượng khuếch tán nền (Diffuse Dome thấp `~0.28–0.36` + 1 Key Light vật lý chuẩn có bóng đổ)**.
> - Kim loại & Thủy tinh phản chiếu trực tiếp dải Strip-Box → sắc nét, sang trọng như chụp commercial.
> - Vải & Hộp giấy chỉ tích phân năng lượng khuếch tán dịu → nổi khối sâu, không gắt mắt, ăn Gobo tuyệt đẹp.

### 3.2. Sơ Đồ Luồng Render & Dữ Liệu Tổng Thể

```mermaid
flowchart TD
    UI["Left Sidebar Card 3: Global Scene Dock\nStage & Backdrop | Lighting & Gobo | Look & Camera"] --> Store["UnifiedSceneConfig (v2)\nSingle Source of Truth\nLocal / Cloud / Share / Export"]
    Store --> Ctrl["UnifiedSceneController\nlib/scene/scene-controller.ts"]

    Ctrl --> IBL["1. Procedural Studio IBL Builder\nlib/scene/studio-ibl.ts\nPMREMGenerator.fromScene\nGradient Dome + Feathered Softboxes + Negative Fill"]
    Ctrl --> Rig["2. Unified Physical Light Rig\nKey DirectionalLight 2048x2048\nOptional Rim + LTC Area Light\nCamera-Locked or World-Locked"]
    Ctrl --> Gobo["3. World-Space Gobo Projector\nlib/scene/shadow-gobo.ts\n10 Patterns + Auto Exposure Coupling\nShared GLSL Hook for Stage AND Subject"]
    Ctrl --> Stage["4. Analytical Stage Backdrop\nlib/scene/stage-backdrop.ts\nCyclorama Cove | Tabletop+Grid | Seamless | Alpha Catcher"]

    Stage -->|"stageBackdropTarget"| Optics["Glass / PET Optical Refraction Pass\nsetBottleBackdrop & setBasilHighBackdrop"]
    IBL --> Subject["Unified 3D Subject Pass\nBeverage | Cups & Pouches | Packaging CAD | Garment CAD\n24-tap Vogel PCF + Transmissive Glass Shadow"]
    Rig --> Subject
    Gobo --> Subject
    Optics --> Subject

    Subject --> Refiner["5. Universal R2 Progressive Refiner\nlib/scene/progressive-refiner.ts\nInteractive: 1 sample @ 60 FPS\nIdle: 12-48 samples R2 AA + Area Softbox Penumbra"]
    Refiner --> Output["6. Unified Color & Output Stage\nKhronos Neutral or AgX Filmic\nExposure / Contrast / Saturation / Vignette + 1/255 Dither\n100% WYSIWYG Viewport & 1K-8K PNG Export"]
```

### 3.3. Data Contract Chuẩn (`lib/scene/types.ts`)

```typescript
export type StageType = 'cyclorama' | 'tabletop' | 'seamless' | 'transparent';

export type LightingPresetId =
  | 'soft-studio'       // Mặc định: Studio mềm hài hòa (Key:Fill ~5:1), dịu mắt cho mọi sản phẩm
  | 'sunlit-editorial'  // Nắng cửa sổ 5200K + Fill trời mát, tối ưu khi bật Gobo tán lá / cửa sổ
  | 'commercial-crisp'  // Strip-box tương phản cao + Negative Fill cho lon nhôm / chai thủy tinh / ép kim
  | 'daylight-loft'     // Cửa sổ Bắc rộng khuếch tán mềm + bounce sàn gỗ ấm
  | 'dark-luxury'       // Studio tối rim-light tách khối cho chai cao cấp / hộp cứng / áo tối màu
  | 'clean-ecommerce';  // Trắng ngà sạch, chuẩn màu thương hiệu 100%

export type GoboPatternId =
  | 'none'
  | 'window-arched' | 'window-four' | 'window-sash' | 'window-industrial'
  | 'blinds-venetian' | 'blinds-vertical'
  | 'foliage-palm' | 'foliage-tree' | 'foliage-dapple'
  | 'caustic-water';

export type MaterialEnergyProfile = 'specular-beverage' | 'paper-board' | 'matte-cloth';

export interface UnifiedSceneConfig {
  readonly schemaVersion: 2;
  stage: {
    type: StageType;
    /** Màu nền chủ đạo — mặc định '#E5E3DF' (Warm Studio Stone) thay vì '#FFFFFF' gây chói */
    color: string;
    colorSecondary: string;
    backgroundKind: 'solid' | 'gradient' | 'image';
    customImageId?: string | null;
    /** Lưới phối cảnh CAD (ở tabletop) hoặc Brand Moving Grid (ở seamless) */
    showGrid: boolean;
    /** Tham số Cyclorama: độ cong bo góc tường–sàn (0.15..1.0) & khoảng cách tường (1.8..5.0 × radius) */
    coveSoftness: number;
    wallDistance: number;
    /** Khi transparent: giữ bóng đổ nền trên kênh alpha (Shadow Catcher) */
    transparentShadowCatcher: boolean;
  };
  lighting: {
    presetId: LightingPresetId;
    rigAnchor: 'camera-locked' | 'world-locked';
    ambientFill: number;       // 0.0 .. 1.5 (mặc định ~0.34; tự giảm khi bật Gobo)
    iblRotationDeg: number;    // -180 .. +180
    key: {
      intensity: number;       // 0.0 .. 4.0 (mặc định 1.75)
      azimuthDeg: number;      // -180 .. +180 (mặc định -38)
      elevationDeg: number;    // 10 .. 85 (mặc định 42)
      kelvin: number;          // 3200 .. 8500 (mặc định 5800)
      softnessDeg: number;     // 0.1 .. 3.0 (bán kính Area Light + độ mềm penumbra)
    };
    rim: {
      enabled: boolean;        // Thay thế & nâng cấp Spotlight + LTC Area Light cũ
      intensity: number;       // 0.0 .. 3.0
      azimuthDeg: number;
      elevationDeg: number;
      color: string;
      softness: number;        // 0.1 .. 1.0
    };
  };
  shadow: {
    enabled: boolean;
    opacity: number;           // 0.0 .. 1.0 (mặc định 0.62)
    contactStrength: number;   // 0.0 .. 1.0 (mặc định 0.55)
    gobo: {
      patternId: GoboPatternId;
      strength: number;        // 0.0 .. 1.0 (Light 0.42 | Med 0.68 | Strong 0.92)
      scale: number;           // 0.25 .. 4.0 (mặc định 1.0)
      offsetX: number;         // -1.0 .. +1.0
      offsetY: number;         // -1.0 .. +1.0
      rotationDeg: number;     // -180 .. +180
      softnessDeg: number;     // 0.1 .. 3.0
    };
  };
  look: {
    toneMapping: 'neutral' | 'agx';
    exposureEv: number;        // -1.5 .. +1.5 EV (mặc định +0.15 EV)
    contrast: number;          // 0.80 .. 1.25 (mặc định 1.0)
    saturation: number;        // 0.70 .. 1.30 (mặc định 1.0)
    vignette: number;          // 0.00 .. 0.40 (mặc định 0.08)
    focalPreset: 'ultraWide' | 'wide' | 'standard' | 'long' | 'telephoto';
    motion: 'still' | 'showcase' | 'turntable';
    motionSpeed: number;       // 0.2 .. 3.0
  };
}
```

### 3.4. Đặc Tả Kỹ Thuật 5 Mô-đun Lõi (`lib/scene/`)

1. **`lib/scene/studio-ibl.ts` (`StudioIBLBuilder`):**
   - Dựng scene phòng chụp nội bộ: `SphereGeometry(40, 32, 16)` `BackSide` Gradient Dome + tối đa 6 `LightformerPanel` có **feathered edge shader** (mép mềm mượt để phản chiếu trên thành chai cong & lon nhôm không bị cắt cạnh cứng) + 2 **Negative Fill Cards** (cờ đen hấp thụ ánh sáng tạo đường viền tương phản cho thủy tinh/kim loại).
   - Nướng bằng `pmrem.fromScene(rigScene, 0.035)` và cache trong `Map<LightingPresetId, THREE.WebGLRenderTarget>` → chuyển preset `0 ms`, tải mạng `0 KB`.
   - Áp dụng `MaterialEnergyProfile`:
     - `matte-cloth` (Apparel): `iblScale = 0.90`
     - `paper-board` (Packaging / Cups): `iblScale = 1.00`
     - `specular-beverage` (Beverage): `iblScale = 1.20` (tăng độ sắc của phản xạ dọc kim loại/thủy tinh mà không tăng diffuse wash).

2. **`lib/scene/stage-backdrop.ts` (`AnalyticalStageBackdrop`):**
   - **Chế độ `cyclorama`:** Full-screen NDC quad (`PlaneGeometry(2, 2)`, `renderOrder = -1000`, `depthTest = false`, `toneMapped = false`) ray-cast phân tích vào phòng vô cực (`floorY = bounds.min.y`, `coveRadius = radius * 1.45 * coveSoftness`, `wallDistance = radius * wallDistance`).
     - Hỗ trợ cả **sản phẩm đặt trên sàn** (Chai, Lon, Cốc, Hộp chạm `floorY` có contact shadow SDF mềm) và **sản phẩm treo nổi** (Áo thun Ghost-Mannequin đổ bóng mềm lên tường sau).
     - Lấy mẫu bóng từ `uKeyShadowMap` (10-tap Vogel Disk PCF xoay theo screen-space noise) + chiếu Gobo 3D `sampleGoboProjector(hit)` + nén vùng sáng mềm `1 + (x-1)/(1 + 2.5*(x-1))` + dither `1/255`.
   - **Chế độ `tabletop`:** Mặt sàn vô hạn nhận bóng đổ thật + Gobo + lưới phối cảnh CAD `fwidth` nâng cấp từ `studio-ground.ts` (không dùng `Fog(0xffffff)` gây bạc vật thể lớn).
   - **Chế độ `seamless`:** Màu đơn sắc / Gradient / Ảnh upload + tùy chọn `MovingGrid` (Brand Showcase) + Soft Floating Drop Shadow (`384×384` 2-pass 17-tap Gaussian silhouette) hoặc Contact Shadow.
   - **Chế độ `transparent`:** Xuất nền trong suốt tuyệt đối; khi bật `transparentShadowCatcher`, tách riêng độ tối bóng đổ vào kênh `alpha` để ghép lên mọi banner/poster.
   - **Nối mạch Khúc Xạ (Refraction Reservoir):** Render Stage vào `stageBackdropTarget` trước pass sản phẩm khúc xạ (sau bước shadow depth pass) → truyền trực tiếp vào `setBottleBackdrop()` và `setBasilHighBackdrop()`.

3. **`lib/scene/shadow-gobo.ts` (`UnifiedShadowAndGobo`):**
   - Bật `renderer.shadowMap.enabled = true` và `renderer.shadowMap.type = THREE.PCFShadowMap` thống nhất cho **TẤT CẢ 4 domains** (`2048` High/Ultra, `1024` Medium, `512` Low), giữ `shadowMap.autoUpdate = false` + cờ `shadowMapDirty` để khi xoay camera tốn **0 ms** vẽ lại shadow map.
   - Patch shader `onBeforeCompile`:
     - **24-tap Vogel Disk PCF** (10 taps trên mobile/low) xoay theo `interleavedGradientNoise(gl_FragCoord.xy)` + `slope-aware normalBias`.
     - **World-Space Gobo Projection Hook:** chiếu cùng hàm `sampleGoboProjector(vWorldPosition)` lên cả vật liệu sản phẩm (nhãn, hộp, vải, thân chai) để ánh sáng Gobo cắt liền mạch từ vật thể xuống tường/sàn!
   - **Transmissive Glass Shadow Material:** Gắn `customDepthMaterial` alpha-dithered (theo `1 - transmission * 0.72`) cho mesh vỏ thủy tinh/PET trong suốt để chai tạo bóng sáng mờ tự nhiên thay vì khối đen đặc, trong khi nắp, nhãn và chất lỏng đục vẫn đổ bóng đầy đủ.
   - **Auto Exposure-Safe Gobo Coupling:** Tự tính `meanLuma` của ảnh Gobo (chặn đáy `0.08`). Khi Gobo mạnh `s ∈ [0..1]`, tự nội suy `envScale = lerp(1.0, 0.42, s)` và `keyBoost = lerp(1.0, 1.55, s)` → ánh sáng luôn có chiều sâu mà không cháy sáng.

4. **`lib/scene/progressive-refiner.ts` (`UniversalProgressiveRefiner`):**
   - Nâng cấp `lib/mockup/progressive-softbox.ts` cho toàn bộ 4 domains:
     - Chuỗi **R2 Low-Discrepancy** ($\phi_2 \approx 1.3247179572$, $\alpha_1 = 1/\phi_2$, $\alpha_2 = 1/\phi_2^2$) jitter đồng bộ cả **Subpixel Camera AA (`±0.42 px`)** lẫn **Key Area Aperture (`dist * tan(softnessDeg / 2)`)**.
     - **Ngân sách sample thích ứng:**
       - `Ultra`: `48` (Light) / `32` (Medium) / `16` (Heavy Glass), tốc độ `1..4 samples/rAF`
       - `High`: `32` / `24` / `12`, tốc độ `1..3 samples/rAF`
       - `Medium`: `20` / `16` / `8`, tốc độ `1..2 samples/rAF`
       - `Low / Mobile`: `12` / `8` / `0` (1-pass Idle Sharp), tốc độ `1 sample/rAF`
     - **Adaptive Frame-Time Throttling:** nếu `frameDeltaMs > 28 ms` lập tức lùi về `1 sample/rAF`; bất kỳ thao tác chuột/phím/slider nào đều gọi `cancelIdleRefine()` tức thì để giữ **60 FPS interactive**.

5. **`lib/scene/scene-controller.ts` (`UnifiedSceneController`) & Di Chuyển `Basil High`:**
   - Gỡ bỏ đoạn hijack `basilHighPresentation()` trong `lib/mockup/runtime.ts` (L1885–1894) và file `6.95 MB` `label-lab-basil-high.exr`.
   - Cập nhật `lib/viewer/basil-bottle-materials.ts` để dùng chung `scene.environment`, `keyLight` direction và `stageBackdropTarget` của `UnifiedSceneController`, kèm 1 hệ số hiệu chuẩn nội bộ trong shader để bảo toàn độ trong và ánh thủy tinh đặc trưng.
   - Mở rộng `OutputShader` trong `runtime.ts`: hỗ trợ `NEUTRAL_TONE_MAPPING` / `AGX_TONE_MAPPING`, `uExposure`, `uContrast`, `uSaturation`, `uVignette` (tính theo `outputRegion` UV toàn ảnh để không bị seam khi xuất tiled 4K/8K) và `1/255` dither.

---

## 4. Thiết Kế Lại Giao Diện: Left Sidebar 3 Tầng Toàn Cục

### 4.1. Cấu Trúc 3 Card Của `.editor-rail`

Cập nhật `components/labellab/LabellabApp.tsx` (L3868–3946) và `app/globals.css` (L4273–4460):

```text
┌──────────┐
│  CARD 1  │  .editor-rail-primary (flex: 0 0 auto)
│  Select  │  [Models / Templates / Garments]
└──────────┘
     │ (gap 10px)
┌──────────┐
│  CARD 2  │  .editor-rail-props (flex: 1 1 auto, overflow-y: auto)
│  Model   │  Thuộc tính riêng từng dòng sản phẩm:
│  Props   │  • Beverage: Label, Cap, Body, Liquid, Bottom (GỠ nút 'backdrop'!)
│          │  • Cups & Pouches: Size, Label, Sleeve, Lid, Body
│          │  • Boxes & Trays: Size, Pack, Material, Structure, ProCAD, Design (ĐỔI ID 'scene' -> 'pkg-design'!)
│          │  • Fashion & Apparel: Size, Drape, Fabric, Pattern, Print
└──────────┘
     │ (gap 10px)
┌──────────┐
│  CARD 3  │  .editor-rail-scene (flex: 0 0 auto — GHIM CỐ ĐỊNH DƯỚI CÙNG)
│  Global  │  Áp dụng 100% cho MỌI domain; chuyển model/domain KHÔNG bị mất Scene!
│  Scene   │  [Stage]  Sân khấu & Nền (Cyclorama / Tabletop / Seamless / Transparent)
│          │  [Light]  6 Studio Presets + 10 Shadow Gobos + Key/Rim Light Rig
│          │  [Look]   Tone (Neutral/AgX) + Exposure/Contrast + Lens + Motion
└──────────┘
```

- **Concave Metaball Liquid Bridge (`connectorRef`):** Giữ nguyên cơ chế động `activeBtn.closest('.editor-rail-card')` trong `LabellabApp.tsx` (L3762–3827) — tự động trượt mượt trên cả 3 card!
- **Mobile Responsive (`≤ 1000px`):** Xếp thành 1 thanh ngang dưới/trên chia 3 cụm rõ ràng bằng divider (`Models | Props (scroll) | Stage · Light · Look`).
- **Tinh gọn thanh bên phải (`ViewportDisplayRail.tsx`):** Gỡ nút `S1 / S2` cũ gây rối; thay bằng **UI Chrome Theme Toggle (`Light / Dark / Auto`)** tách biệt hoàn toàn khỏi màu nền 3D + **Graphics Quality (`AUTO/LOW/MED/HIGH/ULTRA`)** + **Fullscreen**.

### 4.2. Chi Tiết 3 Global Scene Drawers (`components/labellab/scene/`)

1. **`SceneStagePanel.tsx` (`scene-stage`):**
   - 4 thẻ chọn sân khấu: `Cyclorama` (Mặc định), `Tabletop`, `Seamless`, `Transparent`.
   - 8 Swatches màu Studio chuẩn nhiếp ảnh (`#E5E3DF` Warm Stone, `#EAECEF` Cool Mist, `#F5F4F1` Ivory, `#DCE4EA` Slate Blue, `#E8DFD8` Warm Sand, `#23262D` Charcoal, `#14161A` Obsidian, `#D53660` Brand Pink) + Color Picker + Hex + Gradient 2 màu + Upload ảnh nền tùy chỉnh.
   - Tùy chọn sân khấu: `CAD Floor Grid` / `Brand Grid`, `Wall Distance`, `Cove Curve`, `Shadow Catcher (Alpha PNG)`.
2. **`SceneLightingPanel.tsx` (`scene-lighting`):**
   - 6 Studio Lighting Presets (lưới 2×3 quả cầu preview trực quan, không lộ thuật ngữ "HDRI" thô cứng).
   - **Shadow Gobos:** Lưới thumbnail theo nhóm (`None / Window / Blinds / Foliage / Caustic`), quick presets `Light / Medium / Strong`, accordion `More options` (`Strength`, `Size`, `Offset X/Y`, `Softness 0.1°–3.0°`, `Rotation -180°..+180°`).
   - Accordion `Studio Light Rig`: Key Light (`Intensity`, `Azimuth 360°`, `Elevation`, `Kelvin 3200K–8500K`, `Softness`), `Ambient Fill`, `IBL Rotation`, công tắc `Camera-Locked ↔ World-Locked`, và mục `Rim / Accent Light` (nâng cấp Spotlight cũ).
3. **`SceneLookPanel.tsx` (`scene-look`):**
   - Tone Profile (`Neutral` vs `AgX Filmic`), `Exposure (EV)`, `Contrast`, `Saturation`, `Vignette`.
   - Camera Lens (`24 / 35 / 50 / 85 / 135 mm`), Motion (`Still / Showcase / Turntable` + Speed), nút `Reset Scene`, và (Phase 4) **Custom User Scene Presets**.

---

## 5. Ma Trận File Tạo Mới, Chỉnh Sửa & Gỡ Bỏ

### 5.1. Files tạo mới
```text
lib/scene/
├── types.ts                 # UnifiedSceneConfig (v2), presets & profile types
├── presets.ts               # 6 Studio Lighting Presets + 8 Backdrop Swatches + 10 Gobo metadata
├── sanitize.ts              # Validation, clamping & migration ScenePreferences v1 -> UnifiedSceneConfig v2
├── studio-ibl.ts            # Procedural Studio Light-Box PMREM builder (0 KB download)
├── shadow-gobo.ts           # 24-tap Vogel PCF patch + World-Space Gobo shader hook + Glass shadow depth mat
├── stage-backdrop.ts        # Full-screen Analytical Cyclorama / Tabletop / Seamless / Shadow Catcher
├── progressive-refiner.ts   # Universal R2 Area-Light + Subpixel SSAA accumulator with adaptive rate
└── scene-controller.ts      # UnifiedSceneController điều phối toàn bộ Scene trong MockupRuntime

components/labellab/scene/
├── ScenePanel.module.css
├── SceneStagePanel.tsx
├── SceneLightingPanel.tsx
└── SceneLookPanel.tsx

public/gobos/                # 10 ảnh grayscale .webp (256-512 px, tổng ~220 KB, lazy-load)
├── window-arched.webp       ├── window-four.webp      ├── window-sash.webp      ├── window-industrial.webp
├── blinds-venetian.webp     ├── blinds-vertical.webp
├── foliage-palm.webp        ├── foliage-tree.webp     ├── foliage-dapple.webp   └── caustic-water.webp

scripts/tests/scene-engine.test.cjs   # Unit & migration tests cho toàn bộ lib/scene/
```

### 5.2. Files chỉnh sửa
- `lib/mockup/runtime.ts` — tích hợp `UnifiedSceneController`, gỡ 3 nhánh đèn rời rạc & `basilHighPresentation` hijack.
- `lib/mockup/contracts.ts` — thêm `setSceneConfig(config: UnifiedSceneConfig)` (giữ adapter tương thích ngược cho embed nếu cần).
- `lib/viewer/basil-bottle-materials.ts` — đọc IBL & `stageBackdropTarget` từ `UnifiedSceneController`.
- `lib/labellab/preferences.ts` — thêm trường `scene: UnifiedSceneConfig` và auto-migrate từ v1.
- `components/labellab/LabellabApp.tsx` + `app/globals.css` + `components/labellab/StudioNeutral.module.css` — sidebar 3 card, đổi `"scene"` → `"pkg-design"`, gắn 3 Global Scene drawers, tách UI Theme khỏi màu nền 3D.
- `components/labellab/SceneCanvas.tsx` — đồng bộ `settings.scene` xuống `MockupRuntime`.
- `components/labellab/ViewportDisplayRail.tsx` — bỏ `S1/S2`, thay bằng UI Theme toggle + Quality + Fullscreen.
- `components/share/SharedProjectViewer.tsx` — đọc và hiển thị chính xác `settings.scene` của project được chia sẻ.
- `lib/i18n/studio-messages.ts` — cập nhật đầy đủ chuỗi đa ngữ VI + EN cho Global Scene panels.

### 5.3. Files gỡ bỏ sau khi hoàn tất Phase 4 (Giảm ~8 MB asset & >1,000 dòng code cũ)
- `public/environments/label-lab-basil-high.exr` (`6.95 MB`)
- `public/environments/studio-softbox.exr` (`1.03 MB`)
- `lib/mockup/environment-presets.ts`
- `lib/mockup/progressive-softbox.ts`
- `lib/labellab/studio-ground.ts`
- `lib/viewer/basil-presentation.ts`

---

## 6. Lộ Trình Thực Thi 4 Phases (Task Checklist Để Theo Dõi Tại Nhà)

### Phase 1 — Foundation: Core Scene Engine & Procedural Studio IBL
- [ ] Tạo `lib/scene/types.ts`, `lib/scene/presets.ts`, `lib/scene/sanitize.ts` (kèm `migrateV1ToUnifiedScene()`).
- [ ] Tạo `lib/scene/studio-ibl.ts` (Gradient Dome + Feathered Softboxes + Negative Fill Cards + `PMREMGenerator.fromScene` cache).
- [ ] Tạo `lib/scene/scene-controller.ts` quản lý thống nhất Key Light, Rim/LTC Area Light, `camera-locked`/`world-locked`, `Neutral`/`AgX` Tone Mapping, và `OutputShader` grading + `1/255` dither.
- [ ] Tích hợp `UnifiedSceneController` vào `lib/mockup/runtime.ts`, gỡ `basilHighPresentation` hijack và hiệu chuẩn `lib/viewer/basil-bottle-materials.ts` trên ánh sáng chung.
- [ ] Viết `scripts/tests/scene-engine.test.cjs` kiểm tra schema, clamping, migration v1 → v2 và preset energy calibration.
- **Exit Criteria:** Cả 4 domain chạy 1 hệ ánh sáng thống nhất, không tải `.exr` nặng, `npm run typecheck && npm test` pass 100%.

### Phase 2 — Photoreal Stage, Unified Shadows & 3D Gobo Projection
- [ ] Tạo 10 bộ texture Gobo `.webp` siêu nhẹ trong `public/gobos/` (hoặc sinh procedural high-res bake sẵn ra `.webp`).
- [ ] Tạo `lib/scene/stage-backdrop.ts` (Analytical Ray-Cast Cyclorama Cove + Tabletop/Grid + Seamless/DropShadow + Transparent Shadow Catcher).
- [ ] Tạo `lib/scene/shadow-gobo.ts`: bật `PCFShadowMap` cho cả 4 domains, 24-tap Vogel Disk PCF shader patch, World-Space Gobo hook lên sản phẩm, Transmissive Glass Shadow depth material, và Auto Exposure-Safe Gobo Coupling.
- [ ] Nối `stageBackdropTarget` vào `setBottleBackdrop()` và `setBasilHighBackdrop()` để thủy tinh khúc xạ thấy cả Cyclorama + Gobo.
- [ ] Đảm bảo `capture()` 1K–8K tiled export không bị seam ở Cyclorama, Gobo, Vignette và hỗ trợ Transparent Shadow Catcher.
- **Exit Criteria:** Chai thủy tinh khúc xạ thấy phông & Gobo; bóng đổ mịn trên mọi model; xuất PNG 1K–8K khớp 100% viewport.

### Phase 3 — 3-Tier Left Sidebar UI, Global Scene Drawers & Persistence
- [ ] Cập nhật `.editor-rail` trong `LabellabApp.tsx` và `app/globals.css` thành 3 card (`editor-rail-primary`, `editor-rail-props`, `editor-rail-scene`), giữ mượt liquid bridge connector trên desktop & responsive bar trên mobile.
- [ ] Gỡ nút `backdrop` khỏi `beverageRailItems`; đổi Packaging `"scene"` → `"pkg-design"`.
- [ ] Xây dựng `SceneStagePanel.tsx`, `SceneLightingPanel.tsx`, `SceneLookPanel.tsx` + `ScenePanel.module.css` + i18n VI/EN (`lib/i18n/studio-messages.ts`).
- [ ] Tinh gọn `ViewportDisplayRail.tsx` và tách biệt UI Theme (Light/Dark) khỏi màu nền 3D.
- [ ] Nối `settings.scene` vào `preferences.ts`, `project-store.ts`, Cloud Projects API và `SharedProjectViewer.tsx`.
- **Exit Criteria:** Đổi giữa 4 domain giữ nguyên Scene; lưu/mở project & share link `/s/[token]` tái hiện chính xác 100% Scene.

### Phase 4 — Universal R2 Progressive Refiner, Polish & Legacy Cleanup
- [ ] Tạo `lib/scene/progressive-refiner.ts` (R2 low-discrepancy subpixel AA + Key Area-Light penumbra accumulation, Adaptive Rate `1..4/rAF`, ngưỡng `28 ms`) chạy cho mọi domain.
- [ ] Bổ sung Custom User Scene Presets (lưu/tải preset ánh sáng cá nhân) & Custom Background Image Upload trong `SceneStagePanel`.
- [ ] Gỡ bỏ toàn bộ file cũ (`~8 MB` EXR + 4 file legacy lighting/ground), cập nhật toàn bộ test liên quan.
- [ ] Chạy kiểm tra tổng thể: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` và đối chiếu hình ảnh A/B trên 4 mẫu đại diện (Chai thủy tinh Basil, Lon nhôm, Hộp carton Kraft, Áo thun Cotton).

---

## 7. Quản Trị Rủi Ro Kỹ Thuật

1. **Sắc độ chai thủy tinh (Basil / Aloe / Nata / Glass 290–485 mL):** So sánh A/B trực quan trước/sau khi bỏ `label-lab-basil-high.exr`; dùng `MaterialEnergyProfile = 'specular-beverage'` + hệ số bù cục bộ thay vì tách riêng hệ đèn.
2. **Bóng chai thủy tinh bị đen đặc:** Dùng `customDepthMaterial` alpha-dithered theo độ truyền sáng `transmission` để vỏ thủy tinh đổ bóng bán trong suốt, còn nắp/nhãn/lõi nước đục đổ bóng chuẩn.
3. **Đường nối (seam) khi xuất ảnh 4K / 8K Tiled Export:** Mọi phép tính Cyclorama ray-cast, Gobo projection, Vignette và Dither đều dựa trên `outputRegion` UV toàn ảnh và world-space ray.
4. **Hiệu năng trên laptop iGPU / Mobile:** Shadow map chỉ cập nhật theo `shadowMapDirty` (`0 ms` khi orbit), Vogel PCF tự giảm `24 → 10 taps` trên low/mobile, R2 Refiner tự điều tốc theo frame time và hủy tức thì khi người dùng chạm chuột.

---

## 8. Các Quyết Định Cần Chốt Trước Khi Code Phase 1

- [ ] **Q1 — Số nút ở Card 3 (Global Scene dưới cùng sidebar trái):**
  - `(Recommended)` **3 nút tách bạch**: `Stage` · `Light` · `Look` (mỗi drawer ngắn, thoáng, dễ tìm).
  - *Phương án B:* **2 nút**: `Stage` và `Light & Look`.
- [ ] **Q2 — Scene mặc định khi mở Studio lần đầu:**
  - `(Recommended)` **Cyclorama ấm dịu (`#E5E3DF`) + `Soft Studio` Lighting**; giữ nền Hồng + Lưới động (`Brand Showcase`) làm 1 preset trong `Stage → Seamless`.
  - *Phương án B:* Giữ mặc định nền Hồng Brand Showcase cũ, người dùng tự bật Cyclorama.
- [ ] **Q3 — Khóa hướng đèn mặc định (`Rig Anchor`):**
  - `(Recommended)` **`Camera-Locked` mặc định** (xoay mặt nào cũng sáng đẹp như VirtualThreads) + nút gạt sang **`World-Locked`** cho góc chụp ngược sáng nghệ thuật.
- [ ] **Q4 — Tương thích `Garment-CAD 2.0`:**
  - `(Recommended)` Xây Scene Engine đọc chuẩn qua interface `ProceduralSubject` nên chạy mượt cho cả `lib/apparel/` hiện tại lẫn `lib/garment-cad/` mới mà không cần sửa lại.

---

## 9. Nguồn Tham Khảo & Tài Liệu Đối Chiếu (References)

### A. Nghiên cứu đối thủ & benchmark trực tiếp
1. **VirtualThreads.io 3D Studio (Khảo sát trực tiếp ngày 2026-12-05):**
   - Studio công khai: `https://www.virtualthreads.io/pro-configerator`
   - Walking T-Shirt & Animation showcase: `https://www.virtualthreads.io/walking-t-shirt`, `https://www.virtualthreads.io/info/3d-walking-t-shirt-mockup`
   - Danh mục & ghi chú kỹ thuật: `https://www.virtualthreads.io/products`, `https://www.virtualthreads.io/updates`
   - Ghi chú kiến trúc đã kiểm chứng: Three.js `r186`, `NeutralToneMapping (1.35)`, Procedural `PMREMGenerator.fromScene(studioScene, 0.03)` (5 softbox planes), `environmentIntensity = 0.30 / 0.13`, 1 `DirectionalLight` camera-anchored, `BACKDROP_SHADOW_WALL` analytical ray-cast cyclorama + 9 `.webp` gobos, 24-tap Vogel PCF + R2 64-sample adaptive accumulation refiner.

### B. Chuẩn đồ họa & thuật toán PBR / WebGL
2. **Khronos Group — PBR Neutral Tone Mapper (`THREE.NeutralToneMapping`):** Chuẩn tone mapping thương mại điện tử bảo toàn chính xác màu thương hiệu & hình in (`modelviewer.dev` / Khronos `glTF-Sample-Assets` PBR Neutral spec).
3. **Blender / Three.js — AgX Tone Mapping (`THREE.AgXToneMapping`):** Bộ chuyển tông điện ảnh xử lý highlight mượt cho chế độ nghệ thuật (`three.js` Color Management & ToneMapping docs).
4. **Three.js `PMREMGenerator` & `RoomEnvironment`:** Kỹ thuật dựng phòng Softbox 3D ảo nướng thành Prefiltered Mipmapped Radiance Environment Map trực tiếp trên GPU (`threejs.org/docs/#api/en/extras/PMREMGenerator`).
5. **Vogel Disk Sampling & Interleaved Gradient Noise (Jorge Jimenez — *Next Generation Post Processing in Call of Duty: Advanced Warfare*, SIGGRAPH 2014):** Khử banding và tạo bóng PCF siêu mịn chỉ với 10–24 taps xoay per-pixel.
6. **R2 Low-Discrepancy Quasirandom Sequence (Martin Roberts — *The Unreasonable Effectiveness of Quasirandom Sequences*):** Phân bố mẫu 2D tối ưu cho Temporal SSAA + Progressive Area-Light Soft Shadow accumulation.

### C. Tài liệu nội bộ liên quan trong repository
7. `LABELLAB3D_MASTER_PLAN.md` — Quy hoạch tổng thể nền tảng Labellab 3D.
8. `docs/STUDIO_GROUND.md` — Thiết kế sàn Studio v1 (sẽ được thay thế bởi `lib/scene/stage-backdrop.ts`).
9. `docs/TILED_RENDER_REFRACTION.md` — Kiến trúc khúc xạ thủy tinh khi xuất ảnh 4K/8K dạng tile (bắt buộc tương thích 100%).
10. `docs/LABELLAB_UI_DIRECTION.md` — Định hướng thẩm mỹ giao diện Studio.
11. `docs/PARAMETRIC_PACKAGING_HANDOFF.md` — Kiến trúc `lib/packaging-cad/` và giao diện `ProceduralSubject`.
12. `public/environments/LICENSE.txt` — Ghi nhận bản quyền CC0 của bộ EXR cũ (`studio-softbox.exr` / Poly Haven) trước khi dọn dẹp ở Phase 4.
