# LabelLab 3D — Apparel V2 Master Plan & Tài Liệu Bàn Giao Triển Khai

> **Mục đích:** Kế hoạch tổng thể (Master Plan) đầy đủ, chi tiết và tự chứa 100% để thay thế hoàn toàn hệ thống thời trang cũ (`lib/apparel/`) bằng **Kiến Trúc Thời Trang 3D Hợp Nhất 4 Hệ Thống (`CLO3D + VirtualThreads.io + Browzwear/CLO-SET + Zakeke/Owayo`)**, tối ưu toàn diện trên **4 phân khúc đồ họa (`Low | Medium | High | Ultra` + `Auto`)** từ laptop văn phòng không GPU rời đến máy trạm RTX.
>
> **Bộ 3 tài liệu gốc đi kèm nhau (đọc đủ cả 3 trước khi code):**
> 1. `docs/APPAREL_V2_MASTER_PLAN.md` *(tệp này — Kế hoạch 6 Phase, Ma trận 4-Tier GPU, Contract & Checklist)*
> 2. `docs/research/VIRTUALTHREADS_DEEP_TEARDOWN.md` *(Giải mã chi tiết 10 hệ thống render 60 FPS của `virtualthreads.io`)*
> 3. `docs/research/CLO3D_AND_UNIFIED_APPAREL_RESEARCH.md` *(Phân tích CLO3D 5 giai đoạn, 4 cơ chế đổi size, bài học post-mortem & thông số 2 ma-nơ-canh đã nén)*

---

## 1. Quick Resume Prompt (Dán Vào Phiên Antigravity Mới Trên Laptop Ở Nhà)

Sau khi `git pull` trên laptop ở nhà, mở một cuộc trò chuyện mới và dán chính xác đoạn sau:

```text
Đọc đầy đủ 3 file tài liệu sau trước khi thực hiện bất kỳ thao tác code nào:
1. docs/APPAREL_V2_MASTER_PLAN.md
2. docs/research/VIRTUALTHREADS_DEEP_TEARDOWN.md
3. docs/research/CLO3D_AND_UNIFIED_APPAREL_RESEARCH.md

Ngoài ra đọc thêm docs/PARAMETRIC_PACKAGING_HANDOFF.md (Mục 4 - Invariants) và lib/mockup/quality-tier.ts để đảm bảo tương thích 100% với hệ thống 4 phân khúc đồ họa và không làm ảnh hưởng domain Beverage/Packaging.

Sau khi nắm chắc toàn bộ kiến trúc, hãy báo cáo tóm tắt ngắn gọn hiện trạng Phase 0 và bắt đầu thực thi [ghi rõ Phase muốn chạy, ví dụ: Phase 0 -> Phase 1] thật kỹ lưỡng, không bỏ sót bất kỳ tiêu chí nghiệm thu nào.
```

---

## 2. Tổng Quan Kiến Trúc & Nguyên Tắc Bất Biến

### 2.1. Kiến trúc Dual-Source 4 Tầng (`Unified Apparel V2`)
Toàn bộ hệ thống mới đặt trong `lib/apparel-v2/` (hoàn toàn tách biệt với `lib/apparel/` cũ cho tới khi cutover ở Phase 5) và bám chặt 5 giai đoạn chuẩn công nghiệp của CLO3D (`Pattern · Iterate · Fit · Produce · Visualize`):

```mermaid
flowchart TB
    subgraph SRC["NGUỒN HÌNH HỌC DUAL-SOURCE (Cùng xuất 1 chuẩn GarmentPackage)"]
        S1["Nguồn A: CLO3D / MD / Blender Export\nscripts/pack-garment.cjs\n(Single/Multi-Size XS..3XL + Morphs + Walk/Waves)"]
        S2["Nguồn B: Pattern Cloth Engine (Phase 3)\nMa-nơ-canh thật (Voxel SDF) + Rập 2D 1:1\nContinuum StVK/FEM + Loop Subdiv + Auto AO/Stitch"]
    end

    subgraph PKG["TẦNG 2 — GARMENT PACKAGE CONTRACT (0% Hardcode Mẫu Áo)"]
        P1["public/garments/<slug>/\nmanifest.json · size-M.glb (Meshopt/Draco)\nao-outside/inside.webp · detail-normal.webp\npattern-guide-M.svg · walk/waves.glb"]
    end

    subgraph ENG["TẦNG 3 — PHOTOREALISTIC ENGINE (Chuẩn VirtualThreads.io + 4-Tier Quality)"]
        E1["FabricMaterial GLSL\n• Double-Wall Shell + Rim (GSM 120-1000, 1.5x Depth Set-Back)\n• 4-Channel Scans (Jersey/Piqué/Fleece/Twill) + Anti-Moiré\n• Detail-Normal Coverstitch + Jimenez GTAO Interior\n• Fragment Wrinkles + 14 Procedural 3D Washes + uWashMask"]
        E2["Studio Stage & Look\n• Azimuth-Locked Softbox IBL\n• Vogel-Disk PCF Soft Shadows (10–24 taps)\n• Analytical Studio Cyclorama + 9 Shadow Gobos\n• R2 Progressive Temporal Accumulation (0–64 samples)"]
        E3["Animation & Mannequin\n• Toggleable Male/Female Mannequin (Fit Mode)\n• Morph Target Walk / Waves + Pose-Matched AO\n• Play Knit (Dijkstra Geodesic + 3D Instanced Threads)"]
    end

    subgraph PRO["TẦNG 4 — 2D 4K STUDIO, MULTI-SIZE & PRODUCE (Browzwear + Zakeke/Owayo)"]
        U1["2D UV Studio (Konva 2048 -> 4096 Auto-Sharpen)\n• Layers, Text, Draw, All-Over Sublimation\n• Web Worker Puff Print & Embroidery (Satin/Tatami)\n• Custom Woven Neck Label"]
        U2["Fit & Produce\n• Multi-Size XS-3XL + POM cm Table\n• Smart Physical-cm Logo Re-Mapping\n• 2D Blueprint Window (mm grid) + 300 DPI Print + 1:1 SVG/DXF/PDF"]
    end

    S1 --> PKG
    S2 --> PKG
    PKG --> ENG
    PKG --> PRO
    U1 -->|"uDesign + uEffectRelief + uEffectThread"| E1
    U2 -->|"Active Size Mesh / Morph Weights"| E1
```

### 2.2. Năm nguyên tắc sắt đá (KHÔNG BAO GIỜ VI PHẠM)
1. **0% FFD bóp méo mesh:** Không bao giờ co giãn toán học một mesh 3D cố định để giả lập đổi size hay biến đổi kiểu áo.
2. **1:1 Tuyệt đối giữa Rập 2D ↔ UV 3D (`TEXCOORD_0`):** Mọi mẫu áo (dù từ CLO3D hay từ Pattern Cloth Engine) đều có `TEXCOORD_0` khớp chính xác 1:1 theo tỷ lệ `mmPerUv` thực tế với file rập 2D cắt may.
3. **Ma-nơ-canh giải phẫu thật (`mannequin-male.glb` / `mannequin-female.glb`):** Dùng trực tiếp lưới ma-nơ-canh giải phẫu thật & Voxel SDF bake từ chính chúng — không bao giờ dùng khối cầu/trụ toán học thay thế.
4. **0% Hardcode mẫu áo trong Engine:** Mọi mẫu áo (`Oversized Tee`, `Regular Tee`, `Raglan Sports Jersey`, `Hoodie`, `Polo`, `Zip Hoodie`, `Sweatpants`...) đều nạp theo cùng 1 schema `GarmentPackageManifest`. Thêm mẫu mới = thêm 1 thư mục gói + chạy CLI, không sửa engine.
5. **Chạy mượt cho mọi phân khúc người dùng:** Mọi tính năng nặng (Temporal Accumulation, Vogel PCF, Shadow Gobo, 4K Canvas, Embroidery Worker, Continuum Cloth Solver, Play Knit 3D Threads) đều đọc ngân sách từ **`resolveApparelQualityBudget(tier, capabilities)`** gắn liền bộ chọn chất lượng (`Auto | Low | Medium | High | Ultra`) trên thanh công cụ Studio.

---

## 3. Thiết Kế Phân Khúc Đồ Họa 4 Tier Cho Apparel (`lib/mockup/quality-tier.ts`)

Dự án đã có sẵn bộ phát hiện phần cứng & chống crash TDR rất chuẩn trong `lib/mockup/quality-tier.ts` (`detectHardwareTier`, `QUALITY_STORAGE_KEY = 'labellab.graphics.quality.v1'`, `WEBGL_SAFE_MODE_KEY = 'labellab.webgl.safeMode.v1'`).
Ở **Phase 0**, ta mở rộng thêm `ApparelQualityBudget` và hàm thuần `resolveApparelQualityBudget(tier, caps)` (không sửa bất kỳ hàm hay hành vi nào của Beverage/Packaging!) để toàn bộ Apparel V2 tự thích ứng mượt mà:

### 3.1. Ma trận thông số chi tiết 4 phân khúc đồ họa

| Hạng mục kỹ thuật | **LOW** *(Laptop văn phòng không GPU rời: Intel HD / bare UHD / Software / Safe Mode)* | **MEDIUM** *(iGPU hiện đại: Intel Iris Xe, UHD 7xx, AMD Vega, GTX 1050, Mobile mới)* | **HIGH** *(GPU rời tầm trung & Apple Silicon: GTX 1650+, RTX 3050/4050, M1–M4)* | **ULTRA** *(GPU mạnh: RTX 2060+/3060+/40xx+, RX 6600+, Apple M-Pro/Max)* |
|---|---|---|---|---|
| **Mục tiêu FPS tương tác** | `30 FPS` ổn định, **0% TDR crash** | `45–60 FPS` mượt mà | `60 FPS` khóa cứng | `60 FPS` khóa cứng |
| **Max DPR / Interactive Scale** | `maxDpr: 1.0`, `interactiveScale: 0.80`, `idleScale: 1.0` | `maxDpr: 1.5`, `interactiveScale: 0.90`, `idleScale: 1.0` | `maxDpr: 2.0`, `interactiveScale: 1.0`, `idleScale: 1.0` | `maxDpr: 2.0`, `interactiveScale: 1.0`, `idleScale: 1.0` |
| **Hardware MSAA** | `0` (khử răng cưa qua idle refine nhẹ) | `2×` interactive / `4×` idle | `4×` interactive / `4×` idle | `4×` interactive / `4×` idle |
| **Ngân sách tam giác áo** | LOD `25k–45k` tris *(hoặc base mesh tối giản)* | `60k` tris | `90k–120k` tris | `120k+` tris (full CLO3D) |
| **GSM Double-Wall Shell + Rim** | **Bật** (`inner-shell` + `rim`, vẫn đẹp 100%, chi phí rất thấp!) | **Bật** đầy đủ | **Bật** đầy đủ | **Bật** đầy đủ |
| **Fabric Scan & Detail-Normal** | `1024×1024` (`-1k.webp`), `maxAnisotropy: 1` | `1024–2048px`, `maxAnisotropy: 2` | `2048×2048`, `maxAnisotropy: 4` | `2048×2048`, `maxAnisotropy: 8` |
| **Bóng đổ & Vogel-Disk PCF** | Shadow map `1024px`, PCF chuẩn `4-tap` (không loop nặng gây TDR) | Shadow map `1024–2048px`, **10-tap Vogel-disk** | Shadow map `2048px`, **16-tap Vogel-disk** | Shadow map `2048px`, **24-tap Vogel-disk** + IGN |
| **Studio Cyclorama & Shadow Gobos** | Default: drop-shadow `256px`. Gobo: **4-tap** trên áo & **4-tap** tường | Default: drop-shadow `384px`. Gobo: **6-tap** trên áo & **4-tap** tường | Default: drop-shadow `384px`. Gobo: **12-tap** trên áo & **6-tap** tường | Default: drop-shadow `384px`. Gobo: **12-tap** trên áo & **10-tap Vogel wall** |
| **Progressive Temporal Accumulation (Khi nhả chuột)** | `0` (Safe Mode) hoặc **`8 samples`** (tắt area-light jitter nếu frame > 35ms) | **`20 samples`** (R2 subpixel + area-light jitter) | **`48 samples`** | **`64 samples`** (chuẩn VirtualThreads desktop!) |
| **2D UV Canvas (`Drag → Idle Sharpen`)** | Drag `1024px` → Idle **`2048px`** (450 ms) | Drag `1360px` → Idle **`2048px`** (400 ms) | Drag `2048px` → Idle **`4096px`** (350 ms) | Drag `2048px` → Idle **`4096px`** (350 ms) |
| **Web Worker Puff & Embroidery** | Effect map `1024px`, Embroidery `8` màu, bỏ mip AO phụ nếu cần | Effect map `1360px`, Embroidery `8` màu, đầy đủ Satin/Tatami | Effect map `2048px`, Embroidery `12` màu, full Anisotropic GGX | Effect map `2048px`, Embroidery `12` màu, full Anisotropic GGX |
| **14 Procedural 3D Washes** | Bật đủ 14 wash (giảm octave noise từ 4 → 2 octave để mượt fragment) | Bật đủ 14 wash (3 octave) + `uWashMask` `1024px` | Bật đủ 14 wash (full octave) + `uWashMask` `2048px` | Bật đủ 14 wash (full octave) + `uWashMask` `2048px` |
| **Cloth Solver (`Pattern` Mode, Phase 3)** | **Pre-baked cache / Instant Template GLB** (tùy chọn nút *"Simulate Draft"* chạy Worker `14mm` có thanh tiến độ, không tự chạy nặng gây lag) | **Rust/WASM SIMD Worker** (`10–12 mm` + 1-pass Loop Subdiv → ~45k tris) | **WebGPU Compute** nếu trình duyệt hỗ trợ (`7–8 mm` + Loop Subdiv → ~90k tris), fallback WASM SIMD | **WebGPU Compute** (`5–6 mm` + Self-Collision + Loop Subdiv → ~120k tris) |
| **`Play Knit` Animation (Phase 5)** | **Shader-only Knit Reveal** (`knitClip` + fray viền, `0` instanced thread để tránh MRT Float lỗi trên iGPU cũ) | `1,500` instanced threads, thread shadow `1024px` (`6-tap`) | `3,000` instanced threads, thread shadow `1536px` (`10-tap`) | `4,000` instanced threads, thread shadow `2048px` (`12-tap Vogel`) |

### 3.2. Cơ chế tự bảo vệ chống treo trình duyệt (Auto-Downgrade & Safe Mode Guard)
- Tái sử dụng trực tiếp `loadWebglSafeMode()` / `markWebglSafeMode()` và `stepTierDown(tier)` của `lib/mockup/quality-tier.ts`.
- Nếu `TemporalAccumulation` đo thấy thời gian 1 frame vượt quá `45 ms` trong 3 frame liên tiếp ở chế độ `Auto`, tự động cắt bớt số sample tích lũy hoặc hạ 1 bậc chất lượng mượt mà mà không reload trang.
- Kiểm tra runtime `navigator.gpu` (`supportsWebGPU`), `EXT_color_buffer_float` / `EXT_color_buffer_half_float` (`supportsFloatMRT`), và `maxTextureSize` trước khi bật WebGPU Cloth hoặc MRT Knit Threads — luôn có đường lui an toàn xuống WebGL2 + WASM/Pre-baked.

---

## 4. Kiến Trúc Thư Mục Mục Tiêu & Hợp Đồng Dữ Liệu

### 4.1. Cấu trúc thư mục chuẩn (Sạch sẽ, Mô-đun, Dễ Mở Rộng)

```text
public/
├── models/apparel/mannequins/                    # [ĐÃ XONG] 2 Ma-nơ-canh giải phẫu Draco (<75 KB)
│   ├── mannequin-male.glb                        # 65.1 KB (Neutral A-Pose đối xứng)
│   ├── mannequin-male.manifest.json
│   ├── mannequin-male.sdf.bin                    # [Phase 0] 3D Voxel SDF nén (128x192x96 int16)
│   ├── mannequin-female.glb                      # 72.5 KB (Fashion Pose 03)
│   ├── mannequin-female.manifest.json
│   └── mannequin-female.sdf.bin                  # [Phase 0] 3D Voxel SDF nén
├── textures/apparel/                             # [Phase 1] Tài nguyên vải & gobo dùng chung toàn hệ thống
│   ├── fabrics/
│   │   ├── fabric-jersey.webp / -1k.webp         # 4-channel RG=normal, B=tone, A=mottle (40.2mm)
│   │   ├── fabric-pique.webp / -1k.webp          # (36.6mm)
│   │   ├── fabric-fleece.webp / -1k.webp         # (268.4mm)
│   │   └── fabric-twill.webp / -1k.webp          # (271.2mm)
│   ├── wrinkles/
│   │   └── wrinkles-mixed.webp                   # RG=slope, B=cavity (400mm)
│   └── gobos/                                    # 9 ảnh shadow gobo (window, blinds, palm, leaves...)
└── garments/                                     # [Phase 1+] Thư viện gói mẫu áo (0% hardcode!)
    ├── catalog.json                              # Danh mục đăng ký tất cả mẫu áo
    └── <slug>/                                   # VD: oversized-tee, regular-tee, raglan-jersey, hoodie...
        ├── manifest.json                         # Calibration (mmPerUv, POM, sizes, neckTag, masks)
        ├── meshes/
        │   ├── size-M.glb                        # 1-mesh Meshopt/Draco (mặc định)
        │   ├── size-M-low.glb                    # (Tùy chọn) LOD ~35k tris cho Low tier
        │   ├── size-S.glb / size-L.glb / ...     # [Phase 4] Multi-size CLO3D thật
        │   ├── sizes-morph.glb                   # [Phase 4] (Tùy chọn) Topology-locked fit/size morphs
        │   ├── walk.glb / waves.glb              # [Phase 5] Morph target animations
        └── maps/
            ├── ao-outside-M.webp / ao-inside-M.webp
            ├── detail-normal.webp / -1k.webp     # Đường chỉ 2 kim coverstitch & rãnh seam
            ├── pattern-guide-M.svg               # Bản rập vector 1:1 trích chính xác từ TEXCOORD_0
            └── mask-main/metal/tape.webp         # (Tùy chọn cho Zip Hoodie / phụ kiện)

lib/apparel-v2/                                   # Engine hoàn toàn mới (Zero React/DOM trong core!)
├── contracts/
│   ├── garment-package.ts                        # GarmentPackageManifest, SizeVariant, POM, NeckTag
│   ├── quality-budget.ts                         # ApparelQualityBudget + resolveApparelQualityBudget
│   └── studio-state.ts                           # ApparelStudioState, DesignLayer, SmartAnchorCm
├── loaders/
│   ├── garment-package-loader.ts                 # Tải Meshopt/Draco glTF + cache RAM + LOD theo Tier
│   └── mannequin-loader.ts                       # Tải mannequin-male/female.glb + .sdf.bin
├── geometry/
│   ├── shell-rim-builder.ts                      # Tạo garment-inner-shell & garment-rim (boundary weld)
│   ├── wash-mask-baker.ts                        # [Phase 2] Phân tích cạnh UV -> sinh uWashMask 2D SDF
│   └── geodesic-knit.ts                          # [Phase 5] Dijkstra geodesic knitTime attribute
├── shaders/
│   ├── fabric-material.ts                        # FabricMaterial (extends MeshPhysicalMaterial + GLSL)
│   ├── wash-glsl.ts                              # [Phase 2] 14 Procedural 3D Washes GLSL chunk
│   ├── gobo-projection.ts                        # shadowLightAt(world) 4–12 tap Fibonacci disc
│   ├── vogel-shadows.ts                          # Override Three.js PCF -> 10–24 tap Vogel-disk + IGN
│   ├── cyclorama-backdrop.ts                     # Fullscreen Analytical Studio Cyclorama + Wall Shadow
│   └── embroidery-puff-glsl.ts                   # [Phase 2] Puff slope + Satin/Tatami Anisotropic GGX
├── stage/
│   ├── softbox-ibl.ts                            # PMREM 5-Softbox Studio Scene (azimuth-locked)
│   ├── temporal-accumulator.ts                   # 0–64 Sample R2 Subpixel + Area-Light Jitter Accumulator
│   ├── drop-shadow-plane.ts                      # 256/384px Ortho Silhouette + 2-Pass Gaussian Blur
│   └── apparel-stage-controller.ts               # Quản lý camera, ánh sáng, cyclorama, mannequin Fit toggle
├── design/                                       # [Phase 2]
│   ├── uv-canvas-engine.ts                       # Konva/Canvas2D 2048->4096 Auto-Sharpen (350ms)
│   ├── print-effects.worker.ts                   # Web Worker: Puff dilation & Embroidery Satin/Tatami
│   ├── neck-label-composer.ts                    # Custom Woven Neck Label
│   └── smart-size-remapper.ts                    # [Phase 4] Smart Physical-cm Logo Grading XS–3XL
├── cloth/                                        # [Phase 3] Real-Mannequin Pattern Cloth Engine
│   ├── voxel-sdf-collider.ts                     # Trilinear O(1) lookup trên mannequin-*.sdf.bin
│   ├── pattern-builder.ts                        # Rập 2D chuẩn may (mm) + CDT mesher + seam graph
│   ├── continuum-solver-webgpu.ts                # WebGPU Compute StVK FEM + Dihedral Bend + Self-Collision
│   ├── continuum-solver-wasm.ts                  # WASM/Worker fallback cho Medium/non-WebGPU
│   ├── loop-subdivision.ts                       # 1-pass Loop Subdivision (giữ chặt 1:1 UV)
│   └── auto-map-baker.ts                         # Auto bake ao-outside/inside & coverstitch detail-normal
├── produce/                                      # [Phase 4]
│   ├── blueprint-renderer.ts                     # Cửa sổ 2D Blueprint lưới mm + grainline + seam allowance
│   ├── sublimation-exporter.ts                   # Xuất file in 300 DPI PNG/TIFF đủ bleed từng size
│   └── pattern-cad-exporter.ts                   # Xuất rập cắt 1:1 SVG / DXF R12 / PDF vector
├── animation/                                    # [Phase 5]
│   ├── morph-animation-player.ts                 # Walk / Waves AnimationMixer + AO swap
│   ├── knit-threads-system.ts                    # GL_POINTS MRT + Instanced Bezier Threads + Shadow
│   └── video-glb-exporter.ts                     # PNG 4K, WebM/MP4, Baked GLB export
├── adapter.ts                                    # [Phase 5] ApparelV2SubjectController (ProceduralSubject)
└── preferences.ts                                # Isolated storage key: labellab.apparel.v2.preferences.v1

scripts/
├── build-mannequins.cjs                          # [ĐÃ XONG] Tách quần áo + nén Draco ma-nơ-canh
├── bake-mannequin-sdf.cjs                        # [Phase 0] Bake 3D Voxel SDF từ mannequin-*.glb
├── pack-garment.cjs                              # [Phase 1] Đóng gói FBX/GLB CLO3D -> GarmentPackage chuẩn
└── tests/
    ├── apparel-mannequins.test.cjs               # [ĐÃ XONG] PASSED
    ├── apparel-quality-budget.test.cjs           # [Phase 0]
    ├── apparel-pack-and-shell.test.cjs           # [Phase 1]
    ├── apparel-effects-and-wash.test.cjs         # [Phase 2]
    ├── apparel-cloth-sdf.test.cjs                # [Phase 3]
    └── apparel-grading-produce.test.cjs          # [Phase 4]
```

### 4.2. Hợp đồng dữ liệu cốt lõi (`GarmentPackageManifest` & `MannequinSdfGrid`)

```ts
export type GarmentSizeCode = 'XS' | 'S' | 'M' | 'L' | 'XL' | '2XL' | '3XL';

export interface GarmentPomMeasurementsCm {
  readonly chestWidthCm: number;      // 1/2 vòng ngực phẳng (cm)
  readonly bodyLengthCm: number;      // Dài áo HPS -> lai (cm)
  readonly shoulderWidthCm: number;   // Rộng vai (cm)
  readonly sleeveLengthCm: number;    // Dài tay (cm)
  readonly hemWidthCm?: number;
  readonly collarOpeningCm?: number;
}

export interface GarmentSizeVariant {
  readonly size: GarmentSizeCode;
  readonly meshUrl: string;           // VD: meshes/size-M.glb (Meshopt/Draco, 1 primitive)
  readonly lowLodMeshUrl?: string;    // VD: meshes/size-M-low.glb (~35k tris cho Low tier)
  readonly aoOutsideUrl: string;
  readonly aoInsideUrl: string;
  readonly patternGuideSvgUrl: string;
  readonly mmPerUv: number;           // Quy đổi chính xác 1.0 UV -> mm vật lý
  readonly pomCm: GarmentPomMeasurementsCm;
  readonly anchorsUv: Record<'center-chest' | 'left-chest' | 'center-back' | 'left-sleeve' | 'right-sleeve', {
    readonly u: number;
    readonly v: number;
    readonly upAngleDeg: number;
  }>;
}

export interface GarmentPackageManifest {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly category: 't-shirt' | 'jersey' | 'hoodie' | 'polo' | 'sweatshirt' | 'pants' | 'other';
  readonly source: 'clo3d-import' | 'pattern-engine';
  readonly mannequinId: 'mannequin-male' | 'mannequin-female' | null;
  readonly unitsPerMetre: number;
  readonly defaultSize: GarmentSizeCode;
  readonly defaultFabric: 'jersey' | 'pique' | 'fleece' | 'twill';
  readonly defaultGsm: number;
  readonly detailNormalUrl: string;
  readonly detailNormal1kUrl?: string;
  readonly sizes: readonly GarmentSizeVariant[];
  readonly fitMorphs?: {
    readonly glbUrl: string;          // Tầng Size B: Topology-locked morph targets
    readonly axes: readonly { readonly id: string; readonly label: string; readonly min: number; readonly max: number }[];
  };
  readonly animations?: {
    readonly walk?: { readonly glbUrl: string; readonly aoOutsideUrl: string; readonly aoInsideUrl: string };
    readonly waves?: { readonly glbUrl: string; readonly aoOutsideUrl: string; readonly aoInsideUrl: string };
  };
  readonly neckTag?: { readonly u: number; readonly v: number; readonly widthMm: number; readonly heightMm: number };
  readonly masks?: { readonly main?: string; readonly metal?: string; readonly tape?: string };
}

export interface MannequinSdfGridHeader {
  readonly mannequinId: string;
  readonly dims: readonly [number, number, number]; // [128, 192, 96]
  readonly boundsMinM: readonly [number, number, number];
  readonly boundsMaxM: readonly [number, number, number];
  readonly voxelSizeM: number;
  readonly maxAbsDistanceM: number;   // Int16 quantization scale: dist = (val / 32767) * maxAbsDistanceM
}
```

---

## 5. Lộ Trình Thực Thi Chi Tiết 6 Phase (Phase 0 → Phase 5)

> **Kỷ luật thực thi:** Thực hiện tuần tự từng Phase. Kết thúc mỗi Phase phải đạt **100% tiêu chí nghiệm thu** (kiểm chứng trực quan trên trình duyệt + `typecheck` + `lint` + `test` + `build` xanh toàn bộ) trước khi sang Phase tiếp theo.

---

### PHASE 0 — Dọn Dẹp Nền Móng, Bake 3D Voxel SDF Ma-nơ-canh & Mở Rộng 4-Tier Quality Budget
**Mục tiêu:** Làm sạch nhánh XPBD thử nghiệm đã loại bỏ, chuẩn bị dữ liệu va chạm Voxel SDF siêu nhanh từ 2 ma-nơ-canh giải phẫu thật, và thiết lập hợp đồng 4 phân khúc đồ họa (`Low/Med/High/Ultra`) làm nền tảng cho mọi phase sau.

1. **Dọn dẹp nhánh XPBD bị loại bỏ:**
   - Xóa hoàn toàn: `lib/garment-cad/`, `components/garment-cad/`, `app/garment-cad/`, `scripts/tests/garment-cad.test.cjs`.
   - Kiểm tra `grep` toàn repo bảo đảm không còn import mồ côi nào trỏ tới `garment-cad`.
2. **Mở rộng phân khúc đồ họa (`lib/apparel-v2/contracts/quality-budget.ts`):**
   - Định nghĩa `ApparelQualityBudget`, `ApparelCapabilityProbe` (`supportsWebGPU`, `supportsFloatMRT`, `maxTextureSize`, `isCoarsePointer`), và `resolveApparelQualityBudget(tier: QualityTier, probe)` ánh xạ chính xác Bảng 3.1.
   - Đọc trực tiếp `QualityTier` từ `lib/mockup/quality-tier.ts` mà không phá bất kỳ test hiện có nào của `quality-tier.test.cjs`.
3. **Bake 3D Voxel SDF từ 2 ma-nơ-canh thật (`scripts/bake-mannequin-sdf.cjs`):**
   - Giải mã `mannequin-male.glb` (31,098 tris) & `mannequin-female.glb` (36,508 tris) qua Draco WASM.
   - Xây dựng BVH tam giác + tính khoảng cách có dấu chính xác (Point-to-Triangle distance + generalized winding number / ray parity sign check) trên lưới `128 × 192 × 96` bao phủ khung ma-nơ-canh có đệm `+8 cm` xung quanh.
   - Nén `Int16Array` + gzip (hoặc raw binary gọn nhẹ ~2–4 MB, hoặc `96×144×72` ~1.9 MB với trilinear interpolation sai số `< 0.5 mm`) xuất ra `public/models/apparel/mannequins/mannequin-male.sdf.bin` & `mannequin-female.sdf.bin` (+ metadata vào `.manifest.json`).
4. **Kiểm chứng & Tiêu chí nghiệm thu Phase 0:**
   - `scripts/tests/apparel-quality-budget.test.cjs` xác minh đủ 4 tier + safe mode + không WebGPU fallback.
   - `scripts/tests/apparel-mannequins.test.cjs` bổ sung kiểm tra `.sdf.bin`: điểm tâm ngực có `sdf < 0`, điểm ngoài da 5 cm có `sdf ≈ +0.05 m`, vector gradient `∇sdf` có độ dài `≈ 1.0` hướng ra ngoài.
   - Chạy `npm.cmd run typecheck; npm.cmd run lint; npm.cmd test; npm.cmd run build` → 100% xanh.

---

### PHASE 1 — Core Rendering Parity (Chuẩn `virtualthreads.io`) & CLI Đóng Gói Mẫu `pack-garment.cjs`
**Mục tiêu:** Đạt **100% chất lượng thị giác Studio** (so trực tiếp side-by-side với ảnh `virtualthreads.io`: phom mịn như nhung, viền dày GSM 0 Z-fight, sợi vải sắc nét không moiré, đường chỉ coverstitch sắc lẹm, độ tối sâu trong cổ áo, phông cong Cyclorama + Shadow Gobos + 64-Sample Accumulation) **trên cả 4 Tier đồ họa** trước khi thêm các tính năng phụ!

1. **CLI Đóng Gói Mẫu Chuẩn Hóa (`scripts/pack-garment.cjs`):**
   - Nhận đầu vào là bất kỳ model áo chuẩn nào (`.glb`/`.obj`/`.fbx` từ CLO3D/MD/Blender; giai đoạn đầu nạp thử ngay từ file CLO3D gốc sẵn có trong dự án `public/models/apparel/studio-tshirt.glb` hoặc 1 file Oversized Tee CLO3D do bạn cung cấp thêm!).
   - Xử lý tự động:
     - Chuẩn hóa kích thước thực (`unitsPerMetre`), căn tâm & đáy, loại bỏ material thừa → xuất **1 mesh, 1 primitive duy nhất** nén **Meshopt / Draco** (`< 800 KB`) + bản `low-lod` (~35k tris) cho `Low` tier.
     - Trích xuất rập UV 1:1 chuẩn vector `pattern-guide-M.svg` trực tiếp từ biên đảo của `TEXCOORD_0` (không bao giờ vẽ ước lượng).
     - Bake hoặc tối ưu `ao-outside.webp` / `ao-inside.webp` (raycast hemisphere AO mặt ngoài & mặt trong) và `detail-normal.webp` (kèm bản `-1k.webp`).
     - Xuất `manifest.json` và tự đăng ký vào `public/garments/catalog.json`.
2. **Tạo bộ tài sản dùng chung (`public/textures/apparel/`):**
   - Bộ 4 map scan vải 4 kênh chuẩn (`fabric-jersey`, `fabric-pique`, `fabric-fleece`, `fabric-twill` + bản `-1k.webp`, đóng gói đúng `RG=normal`, `B=tone`, `A=mottle`).
   - Map `wrinkles-mixed.webp` (`RG=slope`, `B=cavity`).
   - Bộ 6–9 ảnh `gobo-*.webp` (cửa sổ, rèm sáo, lá dừa, tán cây, nắng xiên, khung vòm studio).
3. **Xây dựng `FabricMaterial` & Procedural Shell (`lib/apparel-v2/shaders/fabric-material.ts` + `geometry/shell-rim-builder.ts`):**
   - `shell-rim-builder.ts`: Sinh `garment-inner-shell` (`uShell=2`) + hàn đỉnh biên mở tạo `garment-rim` (`uShell=3`, screen-space flat normal).
   - Vertex shader: công thức GSM `120–1000` piecewise `(gsm - t + 0.5*t) * 45e-7`, `smoothstep(0.03, 0.1, aoInside.r)` chống xuyên vùng 2 lớp, và **`1.5× thickness` clip-space Z depth set-back** triệt tiêu 100% Z-fighting.
   - Fragment shader:
     - 4-channel fabric tiling theo `mmPerUv / tileMm / knitSize` + **Anti-Moiré distance fade** (`garmentStitchVisibility` → `garmentGrain` + slub).
     - `detail-normal.webp` đường chỉ coverstitch 2 kim + rãnh đường may.
     - `aoOutside` (45% direct diffuse + 100% indirect/specular) & `aoInside` (**Jimenez GTAO multi-bounce polynomial** + opening light leak).
     - Fragment **Wrinkles** (`None / Subtle / Strong` + Amount/Size) cộng tangent-space slope & cavity shading.
     - `uThinTransmission` tỷ lệ nghịch GSM (`referenceGsm / gsm`).
4. **Xây dựng Studio Stage Chuẩn VirtualThreads (`lib/apparel-v2/stage/`):**
   - `softbox-ibl.ts`: Bake `PMREMGenerator` từ scene vòm gradient + 5 tấm đèn softbox emissive, khóa `environmentRotation.y` theo camera azimuth.
   - `vogel-shadows.ts`: Ghi đè PCF shadow shader với **Vogel-disk PCF** (`4 / 10 / 16 / 24 taps` theo Quality Tier) + Interleaved Gradient Noise.
   - `cyclorama-backdrop.ts` + `gobo-projection.ts`: Fullscreen shader giải tích phông cong **Studio Cyclorama** (tường + sàn + góc bo cung 1/4) + hàm chiếu thế giới `shadowLightAt(world)` (`4 / 6 / 12` Fibonacci taps) chiếu đồng thời lên áo và tường cyclorama; chế độ thường dùng radial vignette + `drop-shadow-plane.ts` (blur orthographic `256/384px`).
   - `temporal-accumulator.ts`: **Progressive Temporal Accumulation** (`0/8 / 20 / 48 / 64 samples` theo Quality Tier) với **chuỗi R2 subpixel jitter (`camera.setViewOffset`) + area-light key jitter** ngay khi dừng xoay chuột.
5. **Trang Preview Kiểm Chứng Riêng (`/apparel-v2-preview`):**
   - Xây 1 trang thử nghiệm gọn tách biệt để kiểm chứng thị giác (chuyển Tier `Low / Med / High / Ultra`, chỉnh màu, GSM 120–1000, 4 loại vải, Wrinkles, bật/tắt Cyclorama + 9 Shadow Gobos, bật/tắt Ma-nơ-canh Nam/Nữ) mà chưa đụng `/studio` production.
6. **Tiêu chí nghiệm thu Phase 1:**
   - Chụp ảnh so trực tiếp với ảnh `virtualthreads.io`: 0% Z-fighting khi xoay mọi góc ở `120 gsm` lẫn `1000 gsm`; cổ áo mặt trong tối sâu mịn mượt; bóng gobo rơi liền mạch từ vai áo xuống phông Cyclorama phía sau; dừng chuột 0.5s ảnh mịn sắc không răng cưa.
   - Chuyển sang `Low` tier: giữ ổn định ≥ 30 FPS, VRAM tối ưu, không warning shader/TDR.
   - Unit test `scripts/tests/apparel-pack-and-shell.test.cjs` + `typecheck / lint / test / build` 100% xanh.

---

### PHASE 2 — 14 Procedural 3D Washes + Auto Seam-Fade + 2D 4K UV Studio + Worker Puff & Embroidery
**Mục tiêu:** Hoàn thiện toàn bộ bộ công cụ thiết kế bề mặt streetwear & sublimation đỉnh cao chuẩn `virtualthreads.io` trên nền 2D UV 1:1 khớp từng pixel.

1. **14 Procedural 3D Washes + Auto UV Seam-Fade (`wash-glsl.ts` + `wash-mask-baker.ts`):**
   - `wash-mask-baker.ts`: Lúc load áo (chạy 1 lần duy nhất trong Worker hoặc offscreen buffer, cache theo slug), quét đồ thị cạnh 3D + UV để tìm mọi biên đảo UV & rãnh may → rasterize 2D distance field `uWashMask` (`1024px` Low/Med, `2048px` High/Ultra).
   - `wash-glsl.ts`: Cài đủ 14 kiểu wash (`Vintage, Acid, Mineral, Bleach, Stone, Enzyme, Ice, Snow, Pigment, Sun Fade, Dirty, Marble, Mud, Ombre`) tính trong không gian mét 3D (`vWashPoint`, `vWashNormal`, `vWashHeight`), đánh giá **trước** lớp `uDesign` (hình in/thêu không bị wash đè mờ), giảm octave noise nhẹ trên `Low` tier.
2. **2D UV Canvas Studio (`Konva.js` — `uv-canvas-engine.ts`):**
   - Cài đặt `konva` (nhẹ, chuẩn xác như VirtualThreads) hoặc kiến trúc tách sạch `UvCanvasEngine` quản lý lớp (`Image`, `All-Over Print`, `Text` đa font, `Freehand Brush`, thứ tự layer, lock/hide, Undo/Redo stack).
   - Hiển thị trực tiếp trên nền rập vector `pattern-guide.svg` 1:1 khớp `TEXCOORD_0` (có nút bật/tắt ranh giới vùng in, lưới mm, trục đối xứng).
   - **Auto-Sharpen 4× Detail:** Kéo thả ở `1024 / 1360 / 2048px` (theo Tier), sau khi nhả chuột `350–450 ms` tự nâng lên **`2048 / 4096px`**, đồng thời cập nhật `uDesignTexel` & `uDesignBias` để độ rộng viền shader bất biến.
3. **Web Worker Puff Print & Embroidery (`print-effects.worker.ts` + `embroidery-puff-glsl.ts`):**
   - Từng layer trên 2D Canvas có thể chọn kiểu mực: `Flat Screen Print` | `Puff Print (In nổi)` | `Embroidery (Thêu vi tính)`.
   - **Puff:** Morphological `max` dilation (`~3 mm` tính từ `mmPerUv`) → `uEffectRelief.B`; fragment shader tính độ dốc 4-tap, hạ roughness cao su (`0.62 - 0.14 * puff`), giảm weave/wrinkles.
   - **Embroidery:** 5-bit RGB Median-Cut quantization (`8` màu Low/Med, `12` màu High/Ultra) → flood-fill → medial-axis (`< 6 mm` = **Satin**, `>= 6 mm` = **Tatami**) → structure tensor `(cos 2θ, sin 2θ)` trong `uEffectThread.RG` + chiều cao `-0.5 mm .. +3.0 mm` trong `uEffectRelief.R` → fragment shader tổng hợp từng mũi chỉ `0.65 mm` + **Anisotropic GGX** + sheen màu chỉ.
4. **Custom Woven Neck Label (`neck-label-composer.ts`):**
   - Cho phép tải logo thương hiệu + chọn màu nền/chữ dệt để áp tự động vào tọa độ `manifest.neckTag` bên trong cổ áo.
5. **Tiêu chí nghiệm thu Phase 2:**
   - Bật `Acid Wash` + `Seam Fade 80%` + dán 1 logo **Puff Print** + 1 chữ **Embroidery** + **Neck Label** → ảnh in không bị wash nuốt, đường may vai/cổ bạc tự nhiên, chỉ thêu có góc phản chiếu ánh sáng óng ánh khi xoay, drag 2D không giật và tự sắc nét 4K sau 350 ms.
   - Unit test `scripts/tests/apparel-effects-and-wash.test.cjs` + `typecheck / lint / test / build` 100% xanh.

---

### PHASE 3 — Real-Mannequin Continuum Cloth Engine (`Pattern` Mode — WebGPU / WASM SIMD / Low Fallback)
**Mục tiêu:** Hiện thực hóa khả năng **tự may áo từ rập 2D thực lên ma-nơ-canh giải phẫu 3D thật** (như CLO3D `Pattern` + `Iterate`) mà đầu ra đạt độ mịn 60k–120k tam giác, xuất chuẩn `GarmentPackage` đổ thẳng vào Renderer Phase 1–2!

1. **Bộ va chạm 3D Voxel SDF thật (`voxel-sdf-collider.ts`):**
   - Nạp `mannequin-male.sdf.bin` (và `mannequin-female.sdf.bin`) — truy vấn khoảng cách & pháp tuyến da bằng **trilinear interpolation $O(1)$** (chỉ tốn vài phép nhân cộng/đỉnh, nhanh gấp ~50× kiểm tra tam giác trực tiếp!).
   - Đồng bộ tuyệt đối với ma-nơ-canh hiển thị trong cảnh 3D (có thể bật ma-nơ-canh để kiểm tra `Fit` hoặc ẩn ma-nơ-canh lấy dáng Ghost Mannequin rỗng ruột).
2. **Hệ thống Rập 2D chuẩn may (`pattern-builder.ts`):**
   - Dựng 2 template nền tảng chuẩn công nghiệp theo đúng đơn vị `mm` (có đường cong Bézier vòng nách, cầu vai, cổ áo, đường may ghép `seamPairs` chính xác chiều dài):
     1. **Oversized / Regular Crewneck T-Shirt** (Thân trước, Thân sau, Tay trái/phải, Bo cổ gập đôi).
     2. **Raglan Sports Jersey** (Thân trước, Thân sau, Tay Raglan chéo vai trái/phải, Bo cổ V/tròn — phục vụ trực tiếp bài toán áo thể thao in chuyển nhiệt!).
   - Người dùng có thể chỉnh trực tiếp thông số rập (Dài áo, Rộng ngực, Hạ vai, Dài tay, Độ mở cổ) → rập 2D thay đổi theo đúng mm thực, **UV 1:1 thay đổi đồng bộ**, không hề bóp méo lưới cũ!
3. **Bộ giải Continuum Cloth đa tầng theo Hardware Tier (`cloth/`):**
   - **Vật lý chuẩn St. Venant-Kirchhoff (2D Triangle Continuum FEM)** tách riêng độ cứng **Warp / Weft / Shear** + **Isometric Dihedral Bending** + **Spatial-Hash Self-Collision** (không dùng lò xo 1D XPBD thô sơ nữa!).
   - **Tier `High` & `Ultra` (`continuum-solver-webgpu.ts`):** Chạy trên **WebGPU Compute Shaders** (Jacobi/Chebyshev GPU solver hoặc Substepped XPBD-Continuum `5–8 mm` đạt 15–30k tam giác mô phỏng xong trong ~1–2 giây mà không chặn main thread).
   - **Tier `Medium` (`continuum-solver-wasm.ts`):** Chạy Web Worker (TypeScript TypedArray / Rust-WASM SIMD) ở lưới `10–12 mm`, trả progress mượt về UI.
   - **Tier `Low` (Office laptop không GPU rời):** Mặc định nạp tức thì kết quả pre-baked sẵn từ `GarmentPackage` (0 ms lag), chỉ chạy simulation draft (`14 mm` trong Worker có thanh tiến độ) khi người dùng chủ động bấm nút *"Mô phỏng rập mới"*.
4. **Hậu xử lý đạt chuẩn Studio (`loop-subdivision.ts` + `auto-map-baker.ts`):**
   - Chạy **1 pass Loop Subdivision** nâng lưới mô phỏng từ ~15k–30k tris lên **~60k–120k tris siêu mượt** trong khi bảo toàn chặt 1:1 `TEXCOORD_0` và ranh giới đường may.
   - Tự động bake `ao-outside` / `ao-inside` (trên GPU/Worker) và tự động vẽ đường chỉ 2 kim coverstitch dọc đường lai/cửa tay/cổ áo vào `detail-normal`!
   - Đóng gói kết quả thành đối tượng `GarmentPackage` trong RAM → nạp thẳng vào **`FabricMaterial` + Cyclorama + Gobo + Accumulation + Wash + Puff/Embroidery của Phase 1–2!**
5. **Tiêu chí nghiệm thu Phase 3:**
   - Mô phỏng thử cả **Crewneck T-Shirt** và **Raglan Sports Jersey** trên `mannequin-male.glb` → vai ôm cong giải phẫu tự nhiên (không có khấc vai!), nếp rủ dọc thanh thoát, 0% xuyên thịt ma-nơ-canh, nhìn cận cảnh mượt như ảnh studio khi chạy qua Phase 1–2 renderer.
   - Khi thay đổi thông số rập (VD: tăng chiều rộng ngực +4 cm, dài tay +5 cm) → rập 2D & mô hình 3D cập nhật đồng bộ 1:1, không hề kéo dãn UV.
   - Unit test `scripts/tests/apparel-cloth-sdf.test.cjs` + `typecheck / lint / test / build` 100% xanh.

---

### PHASE 4 — Multi-Size Grading (`Fit`), Smart Physical-cm Logo Re-Mapping & `Produce` Pipeline
**Mục tiêu:** Đưa vào những tính năng ăn tiền vượt mặt `virtualthreads.io` (tinh hoa của **CLO3D Fit/Produce + Browzwear + Zakeke/Owayo**): đổi size thật không biến dạng, bảng đo POM, tự giữ đúng kích thước vật lý logo khi nhảy size, và xuất file sản xuất cho xưởng may/in.

1. **Multi-Size Swapping & Topology-Locked Fit Morphs:**
   - Hỗ trợ đầy đủ cả **Tầng Size A** (đổi `size-S.glb / size-M.glb / size-L.glb / size-XL.glb / size-2XL.glb` lazy-load + RAM cache `< 5 ms`, kèm cặp AO + rập `pattern-guide-<size>.svg`) và **Tầng Size B** (nếu gói mẫu có `fitMorphs` từ `UV-Canonical Resampling` trong `pack-garment.cjs`, bật thanh trượt Fit `Slim ↔ Regular ↔ Oversized` 60 FPS 0% CPU).
   - Bảng thông số đo **POM (Points of Measure)** trực quan bằng cm (`Ngực / Dài / Vai / Tay / Cổ`), kèm chế độ **Fit Overlay** (bật ma-nơ-canh bên trong áo để xem độ ôm/rộng thực tế).
2. **Smart Physical-cm Artwork Re-Mapping (`smart-size-remapper.ts` — Tinh hoa Zakeke/Owayo):**
   - Lưu mỗi layer đặt chỗ (logo ngực, graphic lưng, số áo, logo tay) bằng **tọa độ vật lý cm so với điểm neo (`SmartAnchorCm`)** thay vì phần trăm UV chết cứng:
     - VD: Logo ngực trái rộng `9.5 cm`, tâm cách trục ngực `+10 cm` và cách chân cổ `-16 cm`.
     - Khi đổi từ `Size M → Size 2XL` (hoặc xuất hàng loạt cả dải `S–3XL`), hệ thống dùng `mmPerUv` + `anchorsUv` của từng size để đặt lại logo ở **đúng kích thước thật `9.5 cm`**, không bị phình to méo tỷ lệ!
   - Với layer chế độ **Full Sublimation (All-Over Print)** (áo thể thao): tự động kéo phủ kín toàn bộ biên mảnh rập mới + mở rộng vùng tràn lề **bleed `10 mm`** quanh mọi đường cắt.
3. **Cửa sổ `Produce` 2D Blueprint & Bộ Xuất File Xưởng May/In (`lib/apparel-v2/produce/`):**
   - **Cửa sổ 2D Blueprint** (lấy cảm hứng trực tiếp từ tab `Produce` của CLO3D và `PackagingDielineViewport` sẵn có của dự án): hiển thị toàn bộ mảnh rập phẳng trên lưới mm mang đúng texture/artwork 1:1 hiện tại + **đường canh sợi (Grainline)** + **đường chừa may (Seam Allowance `10 mm`)** + **dấu bấm khớp (Notches)** + nhãn tên mảnh & size.
   - **Xuất File In Chuyển Nhiệt (`sublimation-exporter.ts`):** Xuất ảnh **300 DPI** đúng kích thước mm thực (có bleed 10 mm, dấu cắt góc, lựa chọn xuất từng size hoặc cả bộ `XS–3XL` ZIP).
   - **Xuất Rập Cắt 1:1 (`pattern-cad-exporter.ts`):** Tái sử dụng chuẩn kỹ thuật đã kiểm chứng của `lib/packaging-cad/exporters/vector-dieline.ts` để xuất **SVG 1:1 mm**, **AutoCAD DXF R12 (`$INSUNITS=4`)**, và **PDF 1.4 vector** (đường cắt đỏ, đường may xanh nét đứt, đường bleed xanh dương, khung tên kỹ thuật & bảng POM).
4. **Tiêu chí nghiệm thu Phase 4:**
   - Chuyển đổi qua lại giữa ít nhất 3 size (`S / M / XL`) → logo ngực `10 cm` đo lại trên file xuất 300 DPI của cả 3 size đều chính xác `10.0 cm (±0.2 mm)`.
   - File DXF / SVG / PDF xuất ra mở kiểm tra chuẩn tỷ lệ 1:1 mm, không thiếu mảnh hay ngược chiều chữ.
   - Unit test `scripts/tests/apparel-grading-produce.test.cjs` + `typecheck / lint / test / build` 100% xanh.

---

### PHASE 5 — Animations (`Walk / Waves / Play Knit`), Export & Thay Thế Chính Thức `/studio?domain=apparel`
**Mục tiêu:** Hoàn thiện trải nghiệm trình diễn chuyển động đỉnh cao, tích hợp trọn vẹn vào `/studio?domain=apparel`, và **xóa sạch hoàn toàn hệ thống `lib/apparel/` cũ (~5.000 dòng)**.

1. **Morph Target Animation Player (`morph-animation-player.ts`):**
   - Lazy-load `walk.glb` / `waves.glb` chạy bằng `THREE.AnimationMixer` (0% CPU tính vải), tự đổi cặp `aoOutside`/`aoInside` khớp pose chuyển động, tạm dừng Temporal Accumulation khi animation đang chạy và tự khởi chạy lại ngay khi Pause.
   - Hỗ trợ chuyển động camera marketing: `Static`, `360° Rotate`, `Rotate + Zoom`.
2. **Hiệu ứng `Play Knit` (`knit-threads-system.ts` + `geodesic-knit.ts`):**
   - `geodesic-knit.ts`: Tính `knitTime` theo mặt phẳng (`upward` / `diagonal`) hoặc **Dijkstra geodesic** từ điểm hạt ngực.
   - Shader `knitClip()` (8-octave 3D noise + tua sợi viền + đồng bộ depth/silhouette).
   - **Tier scaling:**
     - `Low`: Shader-only knit reveal (mượt 30 FPS trên laptop văn phòng không cần Float MRT).
     - `Medium / High / Ultra`: Pass `GL_POINTS` MRT chụp vị trí/normal live + `1,500 / 3,000 / 4,000` **instanced Bezier-tube 3D yarn threads** phân bố theo diện tích mặt lưới + shadow map orthographic (`1024 / 1536 / 2048px`) đổ bóng sợi chỉ lên thân áo!
3. **Xuất Thành Phẩm (`video-glb-exporter.ts`):**
   - Ảnh tĩnh 4K PNG (tận dụng Temporal Accumulation 64 samples để ảnh xuất cực nét!).
   - Video `.webm` / `.mp4` (ghi hình 360° turntable / Walk / Waves / Play Knit qua `captureStream` / MediaRecorder).
   - Xuất `.glb` 3D đã bake màu + wash + artwork + Puff/Embroidery normal map.
4. **Tích Hợp Production `/studio?domain=apparel` & Xóa Di Sản Cũ:**
   - Cài đặt `ApparelV2SubjectController` (`lib/apparel-v2/adapter.ts`) triển khai giao diện `ProceduralSubject` trong `lib/mockup/contracts.ts`.
   - Đăng ký `apparel` là `available: true` trong `lib/domains/registry.ts` (giữ nguyên 100% Domain Switcher & Top-bar Quality Selector của `LabellabApp.tsx`).
   - Dựng bộ UI Studio chuyên nghiệp trong `components/labellab/apparel/` (chuyển mượt 5 tab/chế độ: `Design 2D/3D | Material & Wash | Fit & Size | Produce Blueprint | Animate & Export`, hỗ trợ Split View `2D | 3D` giống Packaging).
   - **Xóa sạch hoàn toàn hệ thống cũ:** xóa `lib/apparel/`, `public/models/apparel/studio-tshirt.glb`, `public/models/apparel/studio-tshirt.manifest.json`, route preview tạm `/apparel-v2-preview` và các component cũ liên quan `lib/apparel`.
5. **Tiêu chí nghiệm thu Phase 5 (Bàn Giao Production):**
   - Kiểm tra đầy đủ hồi quy trên **cả 3 Domain**: `/studio?domain=beverage` (chai thủy tinh/lon nước), `/studio?domain=packaging` (hộp FEFCO/Pack Your Bottles), và `/studio?domain=apparel` (Apparel V2 mới) — 0 lỗi console, 0 hồi quy!
   - Kiểm thử thực tế trên ít nhất 2 mức chất lượng (`Low` và `High/Ultra`), kiểm thử đổi giữa `Auto / Low / Medium / High / Ultra` trực tiếp trên thanh top-bar không bị mất context WebGL.
   - `npm.cmd run typecheck; npm.cmd run lint; npm.cmd test; npm.cmd run build` → **100% PASS**.

---

## 6. Các Bất Biến Kỹ Thuật & Rào Chắn An Toàn (DO NOT BREAK)

1. **Tuyệt đối không làm hỏng Beverage & Packaging:**
   - KHÔNG sửa `lib/labellab/preferences.ts` schema `version: 1` hoặc `DEFAULT_PREFERENCES` (`scripts/tests/preferences.test.cjs` kiểm tra nghiêm ngặt).
   - KHÔNG sửa logic quang học chai thủy tinh (`lib/viewer/`, `lib/labellab/`) hoặc bộ giải hộp (`lib/packaging-cad/`).
   - Apparel V2 dùng storage key riêng biệt `labellab.apparel.v2.preferences.v1`.
2. **Đơn vị & Hệ trục thống nhất:**
   - Toàn bộ không gian 3D Apparel V2 dùng **mét (`m`)**, `+Y` hướng lên, `+Z` hướng về mặt trước áo/ma-nơ-canh, sàn ở `Y = 0`.
   - Toàn bộ rập 2D & thông số may dùng **millimet (`mm`)** (hiển thị UI `cm` hoặc `mm`), quy đổi qua `MM_TO_METRE = 0.001` và `mmPerUv`.
3. **Bất biến chống Z-Fighting Double-Wall Shell:**
   - Lớp trong (`garment-inner-shell`) bắt buộc phải dùng đồng thời: `smoothstep(0.03, 0.1, aoInside.r)` cho độ dày offset **VÀ** `1.5 × thickness` clip-space depth set-back. Không bỏ một trong hai!
4. **Bất biến thứ tự pha trộn màu trong `FabricMaterial`:**
   - `Base Color` → `14 Procedural 3D Washes (+ uWashMask Seam Fade)` → `Fabric Weave Tone & Macro Mottle` → `2D UV Artwork (uDesign)` → `Puff/Embroidery Relief & Anisotropic GGX` → `Fragment Wrinkles (suy giảm trên Puff/Thêu)` → `AO + Jimenez GTAO + Shadow Gobo + Lighting`.
   - Giữ đúng thứ tự này để wash không làm phai logo in/thêu và nếp nhăn tự nhiên trên cả nền vải lẫn mực in mỏng.
5. **Tương thích Draco & Meshopt trình duyệt:**
   - Decoder Draco WASM đã có sẵn tại `public/decoders/draco/draco_decoder.wasm` (đã xác minh giải mã `mannequin-male.glb` & `mannequin-female.glb` với sai số `< 0.0061 mm`).
   - `meshoptimizer` (`0.25.0`) và `draco3dgltf` (`1.5.7`) đã có sẵn trong `package.json`.
6. **Ghi chú môi trường Windows PowerShell 5.1:**
   - Dùng `npm.cmd` / `npx.cmd` thay vì `npm` nếu execution policy chặn `.ps1`; dùng `;` thay vì `&&`.
   - Dev server chạy tại `http://127.0.0.1:3005`.

---

## 7. Trạng Thái Hiện Tại Của Repository (Snapshot Ngày 2026-12-05)

| Hạng mục | Trạng thái | File liên quan |
|---|---|---|
| **Nghiên cứu sâu `virtualthreads.io` (trực tiếp bundle + `static.gltf`)** | **HOÀN THÀNH** | `docs/research/VIRTUALTHREADS_DEEP_TEARDOWN.md` |
| **Nghiên cứu CLO3D 5 giai đoạn + Kiến trúc 4 hệ thống + Post-mortem** | **HOÀN THÀNH** | `docs/research/CLO3D_AND_UNIFIED_APPAREL_RESEARCH.md` |
| **Master Plan 6 Phase + Ma trận 4-Tier GPU + Quick Resume Prompt** | **HOÀN THÀNH** | `docs/APPAREL_V2_MASTER_PLAN.md` |
| **Ma-nơ-canh Nam (đã xóa áo, nén Draco 45 MB → 65.1 KB)** | **HOÀN THÀNH & TEST PASS** | `public/models/apparel/mannequins/mannequin-male.glb` + `.manifest.json` |
| **Ma-nơ-canh Nữ (đã xóa hoodie/phụ kiện, nén Draco 54.2 MB → 72.5 KB)** | **HOÀN THÀNH & TEST PASS** | `public/models/apparel/mannequins/mannequin-female.glb` + `.manifest.json` |
| **Script build & bộ test tự động Draco WASM cho ma-nơ-canh** | **HOÀN THÀNH & TEST PASS** | `scripts/build-mannequins.cjs`, `scripts/tests/apparel-mannequins.test.cjs` |
| **Phase 0** *(Dọn `lib/garment-cad/`, bake Voxel SDF `.sdf.bin`, `ApparelQualityBudget`)* | **SẴN SÀNG BẮT ĐẦU** | Bắt đầu đầu tiên khi mở laptop ở nhà |
| **Phase 1 → Phase 5** | **ĐÃ LẬP KẾ HOẠCH CHI TIẾT** | Thực thi tuần tự từng Phase theo Mục 5 |

### Lệnh kiểm chứng chuẩn cho mọi Phase
```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```
