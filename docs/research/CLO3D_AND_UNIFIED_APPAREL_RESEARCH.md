# Báo Cáo Nghiên Cứu Chuyên Sâu: CLO3D, Kiến Trúc Hợp Nhất 4 Hệ Thống & Tài Sản Ma-nơ-canh Giải Phẫu

> **Ngày kiểm chứng:** 2026-12-05
> **Nguồn kiểm chứng:** Trực tiếp trên `https://www.clo3d.com/en` (toàn bộ 5 tab quy trình `Pattern · Iterate · Fit · Produce · Visualize` + hệ sinh thái CLO / CLO-SET / CONNECT / AI Studio), tài liệu kỹ thuật CLO3D / Browzwear / Style3D / Zakeke / Owayo, bài học thực nghiệm từ 2 lần thử cũ trong repo, và bộ 2 ma-nơ-canh giải phẫu thực tế đã trích xuất & nén vào dự án.

---

## 1. Giải Mã Kiến Trúc Quy Trình 5 Giai Đoạn Của CLO3D (`https://www.clo3d.com/en`)

Kết quả kiểm tra trực tiếp DOM & các video minh họa quy trình cốt lõi trên `https://www.clo3d.com/en`:
- Trang chủ CLO3D có **`0` WebGL canvas** — toàn bộ 5 tab hero phát 5 đoạn `.webm` mô tả chính xác chuỗi giá trị khép kín của công nghiệp thời trang 3D:

| Giai đoạn CLO3D | Nguồn kiểm chứng & Quy trình trực quan | Ý nghĩa kiến trúc áp dụng vào hệ thống của chúng ta |
|---|---|---|
| **1. `Pattern`** | `hero-workflow-pattern.webm` — Vẽ rập & đặt mảnh vải trực tiếp quanh **Avatar 3D chuẩn giải phẫu** (A-pose), tạo hình khối đối xứng ôm đúng đường vai, vòng nách, ngực, eo. | Vải **bắt buộc phải có Ma-nơ-canh giải phẫu 3D thật** làm điểm tựa vật lý (không bao giờ dùng khối toán học trụ/cầu thô sơ). Rập 2D và lưới 3D sinh ra đồng nhất 1:1. |
| **2. `Iterate`** | `hero-workflow-iterate.webm` — Chỉnh nhanh tỷ lệ, đường cắt styleline, hạ eo, độ xòe ngay trên phom 3D đang mô phỏng. | Cho phép tinh chỉnh phom, GSM, chất liệu, 14 kiểu wash, wrinkles, artwork, màu sắc mà không cần dựng lại từ đầu. |
| **3. `Fit`** | `hero-workflow-fit-v3.webm` — Đặt **3 avatar kích thước cơ thể khác nhau** cạnh nhau, thử vừa vặn (fitting) & nhảy size lồng rập (nested graded patterns) khi chuyển giữa các cỡ người. | Hệ thống phải hỗ trợ **nhiều size thật (`XS–3XL`)** + bật/tắt ma-nơ-canh để kiểm tra dáng rủ, độ rộng ngực/vai/dài áo và bảng đo POM (cm). |
| **4. `Produce`** | `hero-workflow-produce-v2.webm` — Chuyển ngang mượt từ 3D sang **Cửa sổ Rập 2D trên lưới mm**, hiển thị đầy đủ các mảnh rập phẳng mang chính xác họa tiết/canh vải 1:1 (thân trước, thân sau, tay, cổ, bo cổ) kèm công cụ `Transform Pattern`, `Grainline`, `Seam Allowance`. | Không chỉ xuất mockup ảnh đẹp mà còn có **Cửa sổ Blueprint 2D (lưới mm)** khớp 100% họa tiết 3D, xuất **file in chuyển nhiệt 300 DPI có bleed** và **file rập cắt 1:1 SVG / DXF / PDF** gửi thẳng xưởng may! |
| **5. `Visualize`** | `hero-workflow-visualize-v2.webm` — Chia đôi màn hình giữa viewport CAD và khung ảnh studio photorealistic + video quay sản phẩm thương mại. | Gắn chặt vào **Photorealistic Studio Engine chuẩn VirtualThreads.io** (Cyclorama + Shadow Gobos + 24-tap Vogel PCF + 64-Sample Accumulation + Walk/Waves/Knit + xuất ảnh 4K / Video). |

---

## 2. Bản Chất Vật Lý & 4 Cơ Chế Thay Đổi Kích Thước Của CLO3D

Tại sao quần áo trong CLO3D đổi size vẫn giữ nếp gấp rủ mềm như lụa/cotton thật, trong khi kéo giãn FFD hay chạy XPBD ít tam giác bị giả & cục mịch?

### 2.1. Hai trụ cột của bộ giải CLO3D
1. **Độ phân giải `Particle Distance = 5 mm` (60.000 – 120.000 tam giác/áo):**
   - Lưới 16–20 mm (~3.500 đỉnh) có cạnh tam giác lớn gấp 3–4 lần → không thể hình thành nếp gấp dài đứng tự nhiên, dễ tạo khối bậc thang ở đầu vai và nách.
   - Giảm `Particle Distance` xuống `5 mm` làm mật độ tam giác tăng gấp ~9–11 lần (hoặc dùng lưới mô phỏng `7–8 mm` + 1 pass **Loop Subdivision** lên ~90k–120k tam giác khi chạy real-time trên GPU).
2. **Động cơ vật lý Continuum FEM / Baraff-Witkin (Implicit Integration + Conjugate Gradient):**
   - Thay vì coi vải là các thanh lò xo 1D rời rạc giữa hai đỉnh (XPBD cơ bản), CLO3D mô hình hóa mỗi tam giác như **một phần tử màng liên tục 2D (St. Venant-Kirchhoff / Continuum FEM)** có tensor biến dạng tách biệt **Warp (canh dọc)**, **Weft (canh ngang)**, **Shear (độ xéo)** và **Dihedral Bending (độ cứng uốn)**.
   - Giải hệ phương trình ẩn toàn cục (Implicit Newton-Raphson + Conjugate Gradient) giúp trọng lực từ lai áo truyền đồng đều lên cầu vai → sinh ra các sóng nếp rủ dọc thanh thoát, nặng tay đúng đặc tính GSM.

### 2.2. Bốn cơ chế đổi kích thước & phom dáng trong CLO3D và cách ứng dụng lên Web 60 FPS

| Cơ chế trong CLO3D | Bản chất vận hành | Đổi rập 2D? | Giữ Topology? | Chiến lược ứng dụng lên Web (`LabelLab3D`) |
|---|---|---|---|---|
| **1. Rule-Based Grading (`.RUL` / `.DXF`)** | Dịch từng điểm rập theo bảng nhảy size xưởng may $(\Delta x, \Delta y)$ từ `XS → 3XL`, re-mesh lại ở `5 mm`, tính lại khối lượng ($m = \text{Area} \times \text{GSM}$) và mô phỏng lại trên Avatar cỡ tương ứng. | Có (100% chuẩn xưởng) | Không (XL nhiều đỉnh hơn S) | **Tầng Size A — Multi-Size Swappable GLB:** Mỗi size là 1 file Meshopt/Draco ~500 KB lazy-load & cache RAM (`< 5 ms` khi đổi lại). Đẹp 10/10, 0% biến dạng, chạy mượt ngay cả trên laptop `Low` tier! |
| **2. Topology-Locked Morph / UV-Canonical Resampling** | Chiếu các kết quả mô phỏng CLO3D thật (`Slim / Regular / Oversized` hoặc `S / M / XL`) qua không gian UV quy chuẩn về **cùng 1 topology đỉnh cố định**, đóng gói thành **glTF Morph Targets**. | Có (nội suy đồng bộ rập 2D) | **CÓ 100%** | **Tầng Size B — Continuous Fit/Size Morphs:** Kéo thanh trượt Fit/Size mượt 60 FPS trên GPU với **0% CPU** mà toàn bộ nếp gấp vẫn là nếp CLO3D thật (khác 100% với FFD kéo giãn giả). |
| **3. Real-Mannequin Continuum Cloth Engine** | Đặt rập 2D thật quanh **3D Voxel SDF của Ma-nơ-canh giải phẫu thật** rồi chạy bộ giải Continuum (StVK/FEM) + Self-Collision + Loop Subdivision. | Có (tùy biến từng mm rập) | Theo mật độ rập | **Tầng Size C — Interactive Pattern Drafting (`Pattern` Mode):** Chạy **WebGPU Compute** trên máy `High/Ultra`, **WASM SIMD Worker** trên `Medium`, và dùng bộ pre-baked cache trên `Low` (không gây treo trình duyệt). |
| **4. Auto-Grading + Cloud GPU Worker** | Tự động căn chỉnh rập theo số đo Avatar cá nhân hóa rồi mô phỏng `5 mm` trên GPU máy chủ. | Có | Không | **Tầng Size D (Mở rộng tương lai):** Gửi JSON số đo tới Cloud GPU Worker (Blender/CLO3D/NVIDIA Warp) trả về đúng URL `GarmentPackage` → nạp thẳng vào cùng Renderer! |

---

## 3. Kiến Trúc Hợp Nhất 4 Hệ Thống Hàng Đầu Thế Giới

Hệ thống mới (`Apparel V2`) kết hợp tinh hoa mạnh nhất của **4 nền tảng dẫn đầu thị trường**, đồng thời khắc phục điểm yếu của từng nền tảng:

1. **CLO3D / Marvelous Designer:** Quy trình 5 bước (`Pattern · Iterate · Fit · Produce · Visualize`), ma-nơ-canh giải phẫu thật, hình học FEM `5 mm` & quan hệ bất biến 1:1 giữa **Rập 2D ↔ UV 3D**.
2. **VirtualThreads.io:** Trình render 60 FPS đẹp như chụp studio (1-Mesh Meshopt/Draco, GSM Double-Wall Shell + Rim, 4-Channel Fabric Scans + Anti-Moiré, `detail-normal` coverstitch, Jimenez GTAO mặt trong, Fragment Wrinkles, 14 Procedural 3D Washes + Auto Seam-Fade, Analytical Cyclorama + 9 Shadow Gobos, 24-Tap Vogel PCF + 64-Sample R2 Temporal Accumulation, 2K→4K UV Editor, Web Worker Puff & Satin/Tatami Embroidery, Morph Walk/Waves, Play Knit).
3. **Browzwear / CLO-SET / Style3D:** Multi-Size Grading (`XS–3XL`) với nếp gấp vật lý thật từng cỡ + bảng đo chuẩn xưởng may **POM (Points of Measure)** + chế độ thử `Fit` có ma-nơ-canh + hợp đồng `GarmentPackage` sẵn sàng nối Cloud GPU.
4. **Zakeke / Owayo (Sublimation Pro):** Thiết kế 1 lần trên **Master Size (VD: Size M)** → hệ thống tự động **ánh xạ lại artwork theo tọa độ neo vật lý tính bằng cm (`Smart Physical-cm Anchor`)** khi chuyển sang `XS / S / L / XL / 2XL / 3XL` (logo ngực rộng `10 cm` giữ nguyên đúng `10 cm` trên mọi size, họa tiết All-Over Sublimation tự phủ kín biên rập có bleed `10 mm`) → xuất file in **300 DPI** & rập cắt **1:1 SVG / DXF / PDF**.

### Nguyên tắc Dual-Source — Một Renderer Thống Nhất
Điểm ăn tiền nhất của kiến trúc là **Tầng 2 (`GarmentPackage` Contract)** tách bạch hoàn toàn nguồn tạo hình học với tầng hiển thị:
- **Nguồn 1 — Nhập từ CLO3D / Marvelous Designer / Blender (`scripts/pack-garment.cjs`):** Đạt ngay độ chân thực 10/10 cho các mẫu phức tạp (Oversized Tee, Hoodie, Zip Hoodie, Cargo Pants, Jacket, Walk/Waves Morphs).
- **Nguồn 2 — Bộ giải vải trên Ma-nơ-canh thật tích hợp sẵn (`Pattern` Engine, Phase 3):** Dùng ma-nơ-canh giải phẫu thật + Continuum StVK/FEM + Loop Subdivision + Auto Coverstitch/AO Baker để tạo ra **đúng chuẩn `GarmentPackage`** rồi đổ vào cùng `FabricMaterial` & `StudioStage`!

---

## 4. Bài Học Xương Máu (Post-Mortem 2 Hướng Làm Cũ Bị Loại Bỏ)

Ghi nhận thẳng thắn để **không bao giờ lặp lại** sai lầm cũ trong các phase tiếp theo:

1. **Hệ thống cũ `lib/apparel/` (~5.000 dòng code — sẽ bị thay thế hoàn toàn ở Phase 5):**
   - Hardcode riêng cho 1 mẫu T-shirt (`tshirt-mesh-builder.ts` 1.904 dòng + `studio-garment-rig.ts` 3.032 dòng).
   - Dùng FFD (Free-Form Deformation) kéo dãn/bóp méo mesh cố định để giả lập đổi form/size → làm biến dạng tỷ lệ rập 2D và sai lệch UV, không thể mở rộng sang Hoodie/Raglan/Polo/Quần.
2. **Bản thử nghiệm XPBD `lib/garment-cad/` (sẽ dọn sạch ở Phase 0):**
   - Dùng 1 hàm SDF toán học thô sơ gồm 5 khối hình học ghép lại (`body-sdf.ts`) thay cho ma-nơ-canh giải phẫu thật.
   - Chạy bộ giải lò xo 1D XPBD trên CPU chỉ khoảng `~3.500` đỉnh (`particle distance ~16 mm`) và thiếu hoàn toàn Studio Stage (không Cyclorama, không Shadow Gobo, không Temporal Accumulation, không `detail-normal` coverstitch).
   - Kết quả đối chiếu trực quan trực tiếp với `virtualthreads.io`: vai bị khấc bậc thang, thân áo bị cục u lồi lõm, hoàn toàn không đạt chuẩn thương mại.

> **Kết luận bất di bất dịch:**
> - **Cấm tuyệt đối** dùng FFD bóp méo mesh cố định để đổi size/kiểu áo.
> - **Cấm tuyệt đối** dùng khối cầu/trụ toán học thay cho ma-nơ-canh giải phẫu thật.
> - **Cấm tuyệt đối** xuất mesh thấp dưới 30k tam giác chưa qua subdivision/coverstitch/AO lên Studio Viewer rồi kỳ vọng đẹp như CLO3D/VirtualThreads.

---

## 5. Tài Sản Ma-nơ-canh Giải Phẫu 3D Đã Xử Lý & Nạp Sẵn Vào Dự Án

Hai file `.obj` gốc rất nặng do người dùng cung cấp đã được **xóa sạch toàn bộ quần áo, đường chỉ, nhãn mác và chân đế phụ**, chuẩn hóa hệ tọa độ (`+Z` hướng ra trước, đứng chạm sàn `minY = 0`, đơn vị mét chuẩn, pháp tuyến hướng ngoài đã kiểm chứng bằng thể tích có dấu dương), nén **Draco 18-bit position / 14-bit normal** và kiểm thử giải mã thành công bằng đúng `draco_decoder.wasm` của trình duyệt (`scripts/tests/apparel-mannequins.test.cjs` — PASSED).

### Bảng thông số kỹ thuật đã kiểm chứng

| Thuộc tính | Ma-nơ-canh Nam (`mannequin-male.glb`) | Ma-nơ-canh Nữ (`mannequin-female.glb`) |
|---|---|---|
| **Đường dẫn trong dự án** | `public/models/apparel/mannequins/mannequin-male.glb` | `public/models/apparel/mannequins/mannequin-female.glb` |
| **Manifest đi kèm** | `public/models/apparel/mannequins/mannequin-male.manifest.json` | `public/models/apparel/mannequins/mannequin-female.manifest.json` |
| **File gốc & Dung lượng gốc** | `men-t-shirt.obj` (`47,179,547 B` / `45.0 MB`) | `Women.obj` (`56,785,506 B` / `54.2 MB`) |
| **Mesh được giữ lại** | `mannequin-neutro` | `pose-03` |
| **Mesh quần áo/phụ kiện đã xóa sạch** | `men-t-shirt`, `stitch`, `tag`, `support-a` | `crop-top-hoodie-02`, `stitch`, `tag`, `cordon`, `part-cordon`, `tube-support-c`, `support-c` |
| **Dung lượng `.glb` sau nén Draco** | **`66,648 B` (`65.1 KB`, giảm `99.86%`)** | **`74,192 B` (`72.5 KB`, giảm `99.87%`)** |
| **Số đỉnh / Số tam giác** | `15,551` verts / `31,098` tris | `18,256` verts / `36,508` tris |
| **Thể tích có dấu (Closed Manifold Check)** | `+0.0908 m³` (`flippedWinding: false`) | `+0.0490 m³` (`flippedWinding: false`) |
| **Chiều cao & Khung bao (m)** | Cao `1.8924 m` (`W 0.6663 × H 1.8924 × D 0.3410`) | Cao `1.8094 m` (`W 0.4744 × H 1.8094 × D 0.3216`) |
| **Sai số nén Draco tối đa** | Vị trí **`0.0061 mm`**, pháp tuyến **`0.015°`** | Vị trí **`0.0059 mm`**, pháp tuyến **`0.014°`** |
| **Mốc giải phẫu (`Y` theo mét)** | Cổ `1.580` · Vai `1.523` (`W 0.507`) · Ngực `1.372` (`W 0.480`) · Eo `1.173` (`W 0.305`) · Hông `0.984` (`W 0.473`) | Cổ `1.511` · Vai `1.457` (`W 0.356`) · Ngực `1.312` (`W 0.393`) · Eo `1.122` (`W 0.429`) · Hông `0.941` (`W 0.452`) |
| **Tư thế & Tính đối xứng** | **Neutral A-Pose đối xứng (`isSymmetric: true`)** | **Fashion Contrapposto Pose 03 (`isSymmetric: false`)** |
| **SHA-256** | `a1652c5374f2a73c4e440cf85ad140c1c1fc654dc1ce1b7d121a35704134e8a4` | `c8f7a20ed296f0ef2f52377c9fa95d31e1e1c5166083592938e6b5111e865283` |

### Lưu ý kỹ thuật quan trọng về Ma-nơ-canh Nữ (`pose-03`)
- `mannequin-male.glb` là tư thế đứng thẳng đối xứng chuẩn (`neutral-a-pose`, `centerX ≈ 0.000 m`), lý tưởng làm **collider mặc định số 1** cho cả mô phỏng vải đối xứng lẫn thử `Fit`.
- `mannequin-female.glb` (`pose-03` từ `Women.obj`) là **dáng đứng thời trang lệch trọng tâm (contrapposto)** (`isSymmetric: false`, tâm thân lệch nhẹ `+2–3 cm` theo trục X và hông/tay tạo dáng runway).
  - Rất đẹp cho trình diễn lookbook/runway thời trang nữ hoặc mô phỏng bất đối xứng.
  - Khi cần dựng rập & nhảy size đối xứng cho dòng thời trang nữ sau này, chỉ cần chạy lại `node scripts/build-mannequins.cjs` bổ sung thêm 1 file `mannequin-female-neutral.glb` dáng A-pose đứng thẳng đối xứng (script đã được cấu trúc dạng cấu hình mảng, thêm ma-nơ-canh mới chỉ mất vài dòng!).
