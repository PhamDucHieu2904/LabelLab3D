# Báo Cáo Nghiên Cứu Chuyên Sâu: Giải Mã Kiến Trúc Client-Side Của `virtualthreads.io`

> **Ngày kiểm chứng:** 2026-12-05
> **Nguồn kiểm chứng trực tiếp:** `https://www.virtualthreads.io/pro-configerator`, `/walking-t-shirt`, `/products`, `/info`, `/updates`, `/2d-mockups`, tệp hình học thực tế `/pro-app/garments/pro-configurator/static.gltf` (`3,438 bytes` + `static.bin` `851 KB`) và các Next.js client bundles (`4111`, `3149`, `7701`, `6973`, `5083`, `5851`, `9179`, `6462`, `webpack`, Web Worker chunk `751`).
> **Mục đích lưu trữ:** Tài liệu tham chiếu kỹ thuật gốc để xây dựng **Apparel V2 Photorealistic Engine** trong dự án `LabelLab3D` đạt ngang tầm chất lượng thị giác & hiệu năng 60 FPS của `virtualthreads.io`, đồng thời mở rộng tích hợp chuẩn **4-Tier Graphics Quality (`Low | Medium | High | Ultra`)** cho cả laptop văn phòng không GPU rời.

---

## 1. Tổng Quan Kiến Trúc: Vì Sao `virtualthreads.io` Đẹp Như Render Offline Nhưng Chạy 60 FPS Trên Laptop?

Bí mật lớn nhất của `virtualthreads.io` là **KHÔNG** cố gắng chạy mô phỏng cloth physics trên CPU/GPU trình duyệt cho từng khung hình, và **KHÔNG** dùng FFD bóp méo lưới thô:

1. **Dữ liệu hình học siêu tinh gọn & chuẩn CLO3D/MD:** Toàn bộ nếp rủ, dáng vai trễ, độ nặng vải ở tư thế đứng/đi/gió đều được mô phỏng 1 lần ở độ phân giải cao (~60k–123k tam giác) rồi nén **1 mesh duy nhất** bằng `glTF-Transform` (`KHR_mesh_quantization` + `EXT_meshopt_compression`) chỉ còn **~440–850 KB**.
2. **Mọi hiệu ứng thời trang (GSM, Vải, Nhăn, 14 kiểu Wash, Seam Fade, Puff, Thêu, Shadow Gobo, Cyclorama) được giải bằng GLSL Fragment/Vertex Shader thông minh + Web Worker + 64-Sample Progressive Temporal Accumulation** khi người dùng dừng xoay chuột.
3. **Ngăn xếp công nghệ client:** Next.js + **Three.js (r186)** (`WebGLRenderer`, `SRGBColorSpace`, `ACESFilmicToneMapping`, `toneMappingExposure: 1.35`) + **Konva.js** cho 2D UV Canvas (`450×450` logical stage → rasterize `2048px` khi kéo, tự động nâng lên `4096px` sau 350 ms nhả chuột).

---

## 2. Cấu Trúc Tệp Hình Học `static.gltf` & Thư Mục Mẫu Áo

### 2.1. Kiểm chứng thực tế `static.gltf` (Pro Configurator Oversized T-Shirt)
- **Công cụ xuất:** `glTF-Transform v4.5.1` (từ DigitalOcean Spaces `garments/v1/<slug>/` qua proxy `/pro-app/garments/...`).
- **Số lượng thành phần:**
  - `1` scene, `1` node (`"garment"`), `1` mesh (`"garment"`), `1` primitive.
  - **`123,562` tam giác** (`370,686` indices), **`62,760` đỉnh**.
  - **`0` material** trong glTF — client tự gán **1 material duy nhất** (`FabricMaterial` kế thừa `THREE.MeshPhysicalMaterial`).
- **Vertex Attributes (Chỉ đúng 3 thuộc tính):**
  - `POSITION` (quantized `SHORT` / `USHORT` normalized)
  - `NORMAL` (quantized)
  - `TEXCOORD_0` (quantized — khớp 1:1 tuyệt đối với mặt phẳng rập 2D!)
  - **Không có** `TEXCOORD_1`, `COLOR_0`, `TANGENT`. `static.gltf` **không chứa** morph targets (morph targets tách sang `walking.gltf` và `waves.gltf` để lazy-load).
- **Nén:** `KHR_mesh_quantization` + `EXT_meshopt_compression` (giải nén phía client bằng `MeshoptDecoder` WASM). Dung lượng: `static.gltf` (`3.4 KB`) + `static.bin` (`851 KB`; mẫu Walking T-Shirt `static.bin` `440 KB`).
- **Đường may, cổ bo, lai áo, phụ kiện:**
  - Không tách thành nhiều sub-mesh rời rạc cho lai/cổ/chỉ may: toàn bộ nếp may, đường chỉ 2 kim coverstitch, gân bo cổ nằm trong **mesh thống nhất + `detail-normal.webp` (2K) + `ao-outside.webp` / `ao-inside.webp`**.
  - Với mẫu có khóa kéo/phụ kiện kim loại (như `zip-hoodie`), vẫn giữ **1 mesh duy nhất** và dùng UV mask (`mask-main.webp`, `mask-metal.webp`, `mask-tape.webp`) để tách PBR kim loại/vải dây khóa ngay trong shader!
  - Móc treo áo (mẫu `hanging-*`) là glTF phụ riêng trong `props` (`plate`, `rope`, metal).

### 2.2. Sơ đồ chuẩn thư mục mỗi mẫu áo (`garments/v1/<slug>/`)
Hệ thống quản lý 20+ template (`pro-configurator`, `polo-shirt`, `sweatshirt`, `hoodie`, `regular-t-shirt`, `zip-hoodie`, `sweatpants`, `cropped-boxy-t-shirt`, `cap`, `hanging-hoodie`, `hanging-t-shirt`, `walking-t-shirt`, `walking-hoodie`, `womens-t-shirt`, `womens-oversized-t-shirt`, `womens-cropped-t-shirt`, `vest`, `mens-hoodie`, `mens-sweatshirt`, `mens-sweatpants`, `free`) bằng đúng 1 schema dữ liệu thống nhất:

```text
garments/v1/<slug>/
├── static.gltf + static.bin            # Mesh chuẩn đứng yên (Meshopt, 1 primitive, 0 material)
├── walking.gltf (+ .bin)               # (Tùy chọn, lazy-load) Morph target animation đi bộ
├── waves.gltf (+ .bin)                 # (Tùy chọn, lazy-load) Morph target animation gió thổi
├── detail-normal.webp                  # (hoặc detail-normal-2k.webp) Đường chỉ 2 kim coverstitch & rãnh seam
├── ao-outside.webp / ao-inside.webp    # Ambient Occlusion bake riêng mặt ngoài & mặt trong (theo từng pose)
├── ao-wind-outside.webp / inside.webp  # Cặp AO khớp pose animation
├── placement-guide.webp / pattern-guide.webp  # Ảnh bản rập 2D phẳng 1:1 khớp TEXCOORD_0
├── mask-main.webp / mask-metal.webp / mask-tape.webp # (Tùy chọn) Mask phụ kiện/khóa kéo
├── props/                              # (Tùy chọn) Móc treo / phụ kiện cứng rời
└── ar/                                 # (Tùy chọn) ar.usdz, ar-shade-outside.webp, ar-shade-inside.webp
```

Đi kèm metadata hiệu chuẩn vật lý:
- `mmPerUv`: kích thước vật lý (mm) tương ứng 1 đơn vị UV `[0..1]` — bắt buộc để mọi sợi vải, đường thêu `0.65 mm`, bán kính Puff `3 mm`, và độ nhăn hiển thị **đúng kích thước thật theo mm trên mọi mẫu áo khác nhau**.
- `unitsPerMetre`: hệ số chuyển đổi đơn vị lưới sang mét.
- `neckTag`: tọa độ UV & kích thước vật lý của nhãn cổ áo dệt (`Woven Neck Label`).

---

## 3. Giải Mã Chi Tiết 10 Hệ Thống Con Trong Client Engine

### 3.1. Weight (`120–1000 gsm`) — Procedural Double-Wall Shell + Rim (0% Z-Fighting)
- **Không đổi mesh, không thay đổi độ sâu nếp gấp.**
- **Công thức chuyển đổi GSM → Độ dày vật lý (mét):**
  $$\text{thickness}(gsm) = \left(gsm - t + 0.5\,t\right) \times 4.5 \times 10^{-6} \times \text{unitsPerMetre}, \quad t = \max(gsm - 500, 0)$$
  (Đường cong tuyến tính từng khúc: tăng tuyến tính từ `120 → 500 gsm`, sau `500 gsm` giảm độ dốc còn một nửa để độ dày ở `1000 gsm` không bị phồng thô.)
- **Tạo 2 mesh đồng hành lúc load (`garment-inner-shell` & `garment-rim`):**
  1. `garment` (mặt ngoài): `uShell = 1`.
  2. `garment-inner-shell` (mặt trong): nhân bản geometry gốc, gán `uShell = 2`.
  3. `garment-rim` (mép vải dày ở cổ, cửa tay, lai áo): hàn đỉnh theo tọa độ lượng tử hóa để tìm toàn bộ **cạnh biên mở (boundary edges)**, đùn mỗi cạnh biên thành 1 dải quad dày 2 đỉnh gắn thuộc tính `shellInner` (`0` = ngoài, `1` = trong), bỏ qua thuộc tính `knitTime`, render với `uShell = 3` và normal phẳng tính qua screen-space derivative: `normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)))`.
- **Vertex Shader (`GARMENT_SHELL`) & Chống Xuyên Lớp:**
  - Đẩy đỉnh lớp trong vào theo hướng `-normalize(objectNormal) * uThickness * smoothstep(0.03, 0.1, textureLod(uAoInside, uv, 0.0).r)`.
  - Nhờ nhân với `smoothstep(0.03, 0.1, aoInside.r)`, các vùng 2 lớp đã gập kín sát nhau (như mặt trong mũ hoodie) có `aoInside ≈ 0` sẽ tự co độ dày về `0` và **không bao giờ xuyên mặt ngoài**.
  - **Triệt tiêu 100% Z-Fighting (`GARMENT_SHELL_DEPTH_SET_BACK`):** Đẩy tọa độ `gl_Position.z` (clip-space) của lớp trong lùi lại theo độ sâu **`1.5 × thickness`** so với lớp ngoài.
- **Độ xuyên sáng vải mỏng (`uThinTransmission`):** Tỉ lệ nghịch với GSM theo hệ số `clamp(referenceGsm[fabric] / gsm, 0.4, 1.6)`, trong đó GSM chuẩn từng loại vải:
  - `jersey`: `180 gsm`
  - `pique`: `200 gsm`
  - `twill`: `260 gsm`
  - `fleece`: `320 gsm`

### 3.2. Vật Liệu Vải (`Jersey / Piqué / Fleece / Twill`) + `Texture Strength` + `Knit Size`
- Dùng bộ ảnh scan vải 4 kênh `.webp` liền mạch (`fabric-jersey.webp`, `fabric-pique.webp`, `fabric-fleece-scan.webp`, `fabric-twill-scan.webp`; có bản `-1k.webp` cho thiết bị yếu/coarse pointer).
- **Lặp UV theo kích thước mm thật:**
  $$uFabricRepeat = \frac{\text{mmPerUv}}{\text{tileMm} \times \text{scale} \times \text{knitSize}}$$
  - `tileMm` chuẩn thực tế: `jersey = 40.2 mm`, `pique = 36.6 mm`, `fleece = 268.4 mm`, `twill = 271.2 mm`.
- **Đóng gói 4 kênh RGBA & Khử răng cưa Anti-Moiré:**
  - `R, G`: Micro-normal sợi dệt (`uWeaveStrength * uTexture`). Khi zoom ra xa, biên độ micro-normal tự mờ dần theo khoảng cách (`garmentStitchVisibility`) rồi chuyển mượt sang hạt vải thô `garmentGrain` + sọc sợi slub `GARMENT_YARN_BIAS` (khi `uTexture > 1`) → **triệt tiêu hoàn toàn hiện tượng nhấp nháy moiré ở góc nhìn xa**.
  - `B`: Điều biến sắc độ sợi dệt (weave tone).
  - `A`: Đốm loang sợi vĩ mô (`uMottle`), lấy mẫu ở tần số thấp hơn `0.29 * uScanFar * garmentTileUv` để phá cảm giác lặp ô gạch (tiling).
  - Mỗi loại vải set bộ thông số PBR riêng: `roughness`, `sheen`, `sheenRoughness`, `thinTransmission`.

### 3.3. Wrinkles (`None / Subtle / Strong` + `Amount` + `Size`)
- **100% Fragment Shader, hoàn toàn không dịch chuyển đỉnh** (nên không bao giờ phá form áo).
- Dùng texture tileable `wrinkles-mixed.webp` (`tileMm = 400`; các biến thể khác: `soft = 480`, `crumple = 260`, `creased = 420`).
- Tỉ lệ lặp: `uWrinkleRepeat = mmPerUv / (tileMm * 1.25 * wrinkleSize)`.
- **Kênh dữ liệu:**
  - `RG`: Giải mã độ dốc tiếp tuyến `n.xy / sqrt(max(1.0 - dot(n.xy, n.xy), 0.01)) / GARMENT_WRINKLE_RELIEF_GAIN`, cộng trực tiếp vào `garmentNormal.xy * garmentNormal.z` trước phép biến đổi TBN.
  - `B`: Tạo bóng rãnh tối & sống nếp sáng đối xứng bảo toàn tông màu trên cả nền vải lẫn mực in, đồng thời tự giảm cường độ trên vùng in nổi Puff và vùng thêu cứng (`GARMENT_STITCH_WRINKLES`).

### 3.4. 14 Kiểu Wash Procedural 3D GLSL + Tự Động Bạc Đường May (`Seam Fade`)
- Danh sách 14 kiểu wash: `Vintage`, `Acid`, `Mineral`, `Bleach`, `Stone`, `Enzyme`, `Ice`, `Snow`, `Pigment`, `Sun Fade`, `Dirty`, `Marble`, `Mud`, `Ombre`.
- **Thứ tự tính toán cực kỳ quan trọng:** Shader `garmentWash` được áp lên màu vải gốc (`uGarmentColor * 0.85`) **TRƯỚC** khi áp weave tone/mottle, lớp artwork `uDesign`, UV mask phụ kiện và wrinkles. Nhờ vậy **hình in, hình thêu và khóa kéo nổi sắc nét hoàn toàn lên trên lớp wash** như ngoài đời thật!
- **Không gian 3D vật lý (Không bị đứt gãy ở đường cắt UV!):**
  - Vertex shader tính tọa độ 3D theo mét thực `vWashPoint` (`uWashFromLocal`), `vWashNormal` và chiều cao chuẩn hóa `vWashHeight ∈ [0..1]` (cho `Ombre`).
  - Fragment shader tính nhiễu 3D đa tỉ lệ (3D gradient + cellular noise `washNoise`) dịch bởi seed ngẫu nhiên `uWashOffset`.
- **Cơ chế Auto UV Seam-Fade (`uWashMask`):**
  - Ngay lúc load 1 mẫu áo mới bất kỳ, client chạy thuật toán phân tích đồ thị cạnh 3D + UV để tìm tất cả **biên đảo UV (UV island borders) & đường may/gấp** → rasterize ra 1 texture trường khoảng cách 2D (`uWashMask`, kênh `RG` lưu khoảng cách đến biên UV & chỉ số rãnh seam).
  - Shader wash đọc `uWashMask` nhân với `uWashSeamFade` để tự động làm bạc/sờn/đậm màu đúng dọc các đường may vai, cổ, lai tay trên **bất kỳ mẫu áo nào mà không cần họa sĩ vẽ mask wash thủ công!**

### 3.5. Fold Shadows & Độ Sâu Mặt Trong Áo (Jimenez GTAO Multi-Bounce)
- Lấy mẫu `aoOutside` (`ao-*.webp`) hoặc `aoInside` (`ao-*-inside.webp`) tùy hướng mặt (`garmentTurned` / `uTurnedBox` / `uInsideBox`), điều chỉnh bằng `saturate(ao + (1.0 - ao) * (1.0 - uFoldShadows * uContrast))`.
- **Mặt ngoài:** Áp AO 100% vào indirect diffuse, sheen và `computeSpecularOcclusion`, và áp **`45%`** vào direct diffuse (để nếp gấp có chiều sâu nhưng không bị đen xì mất khối).
- **Mặt trong (`!garmentFront`):**
  - Không dùng trực tiếp bake AO trong bị sọc mà kẹp về hằng số sạch `GARMENT_INSIDE_AO`, sau đó áp **đa thức đa phản xạ Jimenez et al. GTAO multi-bounce** (`bounceA/B/C` dựa trên màu khuếch tán `diffuseContribution`) cộng thêm ánh sáng hắt nhẹ qua miệng cổ/cửa tay (`GARMENT_INSIDE_BOUNCE`).
  - Kết quả: Khoảng tối bên trong cổ áo có sắc độ mượt mà, bão hòa màu tự nhiên như ảnh studio thực tế.

### 3.6. Ánh Sáng Studio, Phông Cyclorama Giải Tích, Shadow Gobos & 64-Sample Temporal Accumulation
Đây là tổ hợp tạo nên sự khác biệt 1 trời 1 vực so với mọi WebGL viewer thông thường:

1. **Studio IBL (`PMREMGenerator`):**
   - Bake ngay trong bộ nhớ từ 1 scene nội bộ gồm vòm gradient (`#545352` sàn → `#4d4f54` trần) và **5 tấm đèn softbox phát sáng** (`#fffcf8`, `#fffdfa`, `#f8faff`, `#f3f6ff`, `#fff4e8`).
   - Áp ở `environmentIntensity: 0.3`, đặc biệt **`environmentRotation.y` tự xoay theo góc phương vị (azimuth) của camera** để khi người dùng xoay quanh áo, ánh sáng studio luôn giữ đẹp ở mọi góc nhìn.
2. **Đèn chính & 24-Tap Vogel-Disk PCF Soft Shadows:**
   - `DirectionalLight("#fbfcff", 1.75)` đặt tại `[-9, 15, 17]` (cũng khóa azimuth theo camera), shadow map `2048×2048`.
   - Ghi đè bộ lọc bóng chuẩn của Three.js bằng **24-tap Vogel-disk PCF** kết hợp **Interleaved Gradient Noise** (`10` taps trên thiết bị coarse/yếu) → mép bóng đổ mềm mịn không răng cưa.
3. **Analytical Studio Cyclorama & Shadow Gobos (Cửa sổ, Rèm, Lá dừa...):**
   - **Không dùng `SpotLight` cookie nặng và không tạo mesh tường cong!**
   - Chuyển ảnh `gobo-*.webp` thành `DataTexture` có mipmap và nhúng hàm chiếu không gian thế giới giải tích `shadowLightAt(vec3 world)` (`GARMENT_SHADOW_LIGHT`) vào **CẢ HAI**: `FabricMaterial` (trên áo) và shader nền fullscreen (`BACKDROP_SHADOW_WALL`).
   - Lấy mẫu **12-tap Fibonacci disc** (`textureLod`, `6` taps trên tường) có mờ biên mềm (`uShadowExtent`).
   - Khi bật Gobo: tắt plane `dropShadow` mặc định, chuyển `DirectionalLight` thành đèn chiếu mạnh (`keyIntensity: 3.2`, `environmentIntensity: 0.13`), và shader fullscreen tự giải giao điểm tia với **phông cong Studio Cyclorama** (tường đứng + sàn ngang + cung bo góc 1/4 hình tròn) nhận bóng của áo bằng `10-tap Vogel-disk` (`wallKeyVisibility`).
   - Khi tắt Gobo (chế độ Studio mặc định): dùng fullscreen quad `#d2d0cc` có radial vignette `1.14 → 0.72` + 1 mặt phẳng `drop-shadow` xoay theo camera vẽ bóng silhouette orthographic `384×384` đã lọc 2-pass Gaussian blur (`opacity: 0.42`).
4. **64-Sample Progressive Temporal Accumulation (Bí mật độ mịn như Cycles!):**
   - Khi người dùng kéo xoay chuột: chạy 1 sample/frame, khóa 60 FPS cực mượt.
   - Ngay khi người dùng nhả chuột đứng yên: bộ tích lũy chạy **64 khung hình liên tiếp** (`20` trên thiết bị yếu), mỗi khung hình rung camera dưới mức 1 pixel bằng **chuỗi bán ngẫu nhiên R2 (`camera.setViewOffset`)** kết hợp rung vị trí đèn diện tích (`lights.jitterKey`), cộng trung bình tích lũy vào render target!
   - Kết quả: Chỉ sau ~0.5–1 giây đứng yên, ảnh 3D đạt khử răng cưa chuẩn phim + bóng đèn diện tích mềm tan hoàn hảo như render offline.

### 3.7. 2D UV Canvas Editor (`Konva.js`) & Cơ Chế Tự Động Sắc Nét `2048 → 4096` (4× Detail)
- Thư viện 2D: **Konva.js** (`Konva.Stage`, `Konva.Layer`, `Konva.Transformer`) — dùng stage logic `450×450px` hiển thị trên nền rập 2D UV 1:1.
- **Hai chế độ raster hóa thông minh:**
  - **Khi đang kéo thả/vẽ (`interactive`):** xuất CanvasTexture `2048×2048` (`1360×1360` trên coarse pointer) qua `artLayer.getCanvas().setPixelRatio((outputSize + 0.001) / 450)` để thao tác không bị khựng.
  - **Sau khi nhả chuột `350 ms` (`scheduleSharpen`):** tự động rasterize lại ở độ phân giải **`4096×4096`** trên desktop (`2048`–`2720` trên mobile, giới hạn theo `maxTextureSize`) — tăng gấp **4 lần số điểm ảnh**.
  - Đồng thời cập nhật 2 uniform `uDesignTexel = 1 / editSize` và `uDesignBias = 1 + log2(outputWidth / editSize)` giúp độ dày viền nổi Puff/Embroidery giữ nguyên kích thước vật lý không bị thay đổi khi đổi độ phân giải.

### 3.8. Web Worker: In Nổi Puff Print & Thêu Vi Tính Embroidery (Satin / Tatami + Anisotropic GGX)
Chạy hoàn toàn trên **Web Worker** (không bao giờ làm đơ UI), xuất 2 texture tuyến tính `2048×2048` (`1360` trên coarse) cho `FabricMaterial`: `uEffectRelief` và `uEffectThread` (kèm `bakePrintEffects` khi xuất glTF/USDZ).

- **Puff Print (In nổi cao su):**
  - Chạy **morphological `max` dilation** bán kính `~3 mm` (quy đổi theo `mmPerUv`) lên kênh alpha của layer, ghi cường độ phồng vào `uEffectRelief.B`.
  - Fragment shader tính độ dốc 4-tap finite-difference (`3 * uDesignTexel`) cộng vào `garmentNormal.xy`, giảm độ nhám (`roughnessFactor = 0.62 - 0.14 * puff`) tạo độ bóng mờ cao su, và triệt tiêu sợi vải + độ nhăn trên phần mực in nổi.
- **Embroidery (Thêu vi tính thật):**
  - Bước 1: Lượng tử hóa màu ảnh logo bằng **5-bit RGB Median-Cut** (`8` màu coarse / `12` màu full).
  - Bước 2: Phân vùng liên thông (flood-fill region segmentation).
  - Bước 3: Tính khoảng cách đến biên & bán kính trục giữa (**medial-axis half-width**):
    - Nét mảnh `< 6 mm` → phân loại **Satin Stitch** (chỉ bóng chạy ngang ôm nét).
    - Mảng rộng `>= 6 mm` → phân loại **Tatami Fill** (mũi thêu dệt đan lớp nền).
  - Bước 4: Tính hướng sợi chỉ mượt bằng **Structure Tensor** → đóng gói `(cos 2θ, sin 2θ)` vào `uEffectThread.RG`, và `regionSeed + satin/tatami flag` vào `uEffectThread.B` (khi người dùng xoay layer, chỉ cần cập nhật góc qua hàm `orient()`).
  - Bước 5: Ghi chiều cao vật lý vào `uEffectRelief.R` từ **`-0.5 mm`** (rãnh vải bị kim thêu kéo rút nhẹ quanh viền!) đến **`+3.0 mm`** (độ dày chỉ nổi).
  - Bước 6 (Fragment Shader): Tổng hợp từng mũi chỉ bước **`0.65 mm`** theo thủ tục, tính normal 4-tap từ relief, AO theo mipmap, phản xạ **Anisotropic GGX** (bóng ngang sợi `alphaT` khác dọc sợi `alpha` tạo độ óng ánh chỉ thêu thật!) và ánh sheen theo màu chỉ.

### 3.9. Animations (`Walk`, `Waves`, `Play Knit`)
- **`Walk` & `Waves`:**
  - Tải lười (lazy-load) file `walking.gltf` hoặc `waves.gltf` chứa **Morph Target Animations** bake sẵn từ CLO3D/MD, phát bằng `THREE.AnimationMixer` tiêu chuẩn (kèm track quaternion/position `pivotMotion` cho mũ lưỡi trai `cap`) và đổi sang cặp `ao-wind-outside/inside.webp`.
  - **Không dùng** Vertex Animation Texture (VAT) và **không dùng** sóng sin giả trên đỉnh.
- **`Play Knit` (Hiệu ứng đan len 3D gây viral):**
  - **Trường thời gian đan (`knitTime`):** Hoặc theo mặt phẳng (`uKnitPlane` cho kiểu `upward`/`angle`) hoặc tính **khoảng cách trắc địa Dijkstra (geodesic distance)** từ 1 điểm gốc giữa ngực lưu vào vertex attribute `knitTime` (`uKnitField = 1`).
  - **Shader cắt vải (`knitClip()`):** Discard fragment kết hợp **nhiễu gradient 3D 8 octave**, tua sợi mép cắt (`uKnitFrayReach`/`Scale`), đổ bóng/sáng viền (`knitAoLift`), đồng bộ sang custom `MeshDepthMaterial` & `silhouetteMaterial`.
  - **4.000 sợi chỉ 3D hoạt hình:**
    1. Pass `GL_POINTS` MRT chụp tọa độ thế giới & normal thực tế mỗi frame vào 2 texture `oPosition`, `oNormal` (Float/HalfFloat) để sợi chỉ bám đúng ngay cả khi áo đang chạy morph `Walk/Waves`.
    2. Render **4.000 ống chỉ 3D Instanced Bézier** (5 cạnh, 7 vòng/nhịp, rung đa sin `uWiggle`) phân bố đều theo diện tích mặt lưới bằng `256×256` `uDistribution` `DataTexture`.
    3. Sợi chỉ được tô sáng bằng cùng logic PBR của `FabricMaterial` và **tự đổ bóng ngược lên thân áo** qua shadow map orthographic `2048×2048` (`uKnitThreadShadow`, `12-tap Vogel-disk PCF`)!

---

## 4. Điểm Mạnh Tuyệt Đối & Khoảng Trống Của `virtualthreads.io` (Để Hệ Thống Chúng Ta Vượt Lên)

| Hạng mục | Thực tế tại `virtualthreads.io` | Cách `LabelLab3D Apparel V2` làm ngang bằng & vượt trội |
|---|---|---|
| **Chất lượng hiển thị & ánh sáng** | 10/10 — chuẩn studio thương mại | Dựng đầy đủ 100% pipeline này và tích hợp **4-Tier Quality (`Low / Medium / High / Ultra`)** để máy văn phòng không lag |
| **Đổi kích thước (`XS–3XL`) & Form fit** | **Không có** (chỉ 1 size cố định/mẫu) | Bổ sung **Multi-Size Swappable GLB + Topology-Locked Morph + Real-Mannequin Cloth Engine** (chuẩn CLO3D/Browzwear) |
| **Bảng thông số đo POM (cm)** | **Không có** | Bổ sung bảng thông số đo thực tế (`Ngực / Dài / Vai / Tay cm`) cập nhật đồng bộ theo size |
| **Sublimation & Xuất rập 1:1 xưởng may** | **Không có** (chỉ PNG/Video/GLB mockup) | Bổ sung **Smart Physical-cm Logo Grading** + xuất file in **300 DPI đủ bleed** + rập cắt **1:1 SVG / DXF / PDF** (chuẩn CLO3D Produce + Zakeke/Owayo) |
| **Ma-nơ-canh giải phẫu (`Fit`)** | **Không có** (áo rỗng vô hình) | Có sẵn **Ma-nơ-canh Nam & Nữ chuẩn giải phẫu** (65 KB / 72 KB Draco) bật/tắt linh hoạt cho chế độ `Fit` và làm collider thật cho bộ giải vải |
