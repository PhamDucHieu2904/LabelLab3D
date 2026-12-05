import type { EnvironmentPresetId, StudioSpotLightConfig } from "@/lib/mockup/environment-presets";
import { createLocalArtwork } from "@/lib/labellab/local-artwork";

export type HeroLightMoodId = "studio" | "dramatic" | "daylight";

export interface HeroShowcaseScene {
  readonly id: string;
  readonly kind: "beverage" | "packaging";
  readonly modelId: string;
  readonly templateId?: string;
  readonly poster?: string;
  readonly demoLabelUrl?: string;
  readonly displayTitleEn: string;
  readonly displayTitleVi: string;
  readonly volumeLabel: string;
  readonly categoryEn: string;
  readonly categoryVi: string;
  readonly shortVi: string;
  readonly shortEn: string;
  readonly badgeVi: string;
  readonly badgeEn: string;
  readonly specVi: string;
  readonly specEn: string;
  readonly descriptionVi: string;
  readonly descriptionEn: string;
  readonly highlightsVi: readonly string[];
  readonly highlightsEn: readonly string[];
  readonly studioHref: string;
  readonly accent: string;
  readonly stageGradient: string;
  readonly haloGradient: string;
  readonly refractionStops: readonly [string, string, string];
  readonly defaultEnvironment: EnvironmentPresetId;
  readonly spotLight: StudioSpotLightConfig;
  readonly displayScale: number;
  readonly labelOffset?: number;
}

export const HERO_SHOWCASE_SCENES: readonly HeroShowcaseScene[] = Object.freeze([
  {
    id: "can-mango",
    kind: "beverage",
    modelId: "can-mango",
    poster: "/models/cans/posters/can-330.webp?v=thumb-v2",
    demoLabelUrl: "/home/demo-labels/can-330-sparkling.webp?v=1",
    displayTitleEn: "ALU CAN",
    displayTitleVi: "ALU CAN",
    volumeLabel: "330 ml",
    categoryEn: "Beverage · 01",
    categoryVi: "Đồ uống · 01",
    shortVi: "Lon 330",
    shortEn: "Can 330",
    badgeVi: "Alu Can 330 ml",
    badgeEn: "Alu Can 330 ml",
    specVi: "Kim loại PBR · In màng 360°",
    specEn: "PBR Aluminum · 360° Sleeve Print",
    descriptionVi:
      "Bề mặt nhôm xước chân thực chuẩn vật lý, hiển thị ánh kim và lớp mực in ngay trên trình duyệt.",
    descriptionEn:
      "Physically accurate brushed aluminum with crisp metallic reflections and instant 360° sleeve previews.",
    highlightsVi: ["Nhôm PBR thực", "Tùy chỉnh bóng/mờ", "Xuất ảnh 8K PNG"],
    highlightsEn: ["True PBR Metal", "Matte & Gloss Finishes", "8K Transparent PNG"],
    studioHref: "/studio?model=can-mango#workspace",
    accent: "#111111",
    stageGradient:
      "radial-gradient(ellipse 74% 64% at 50% 48%, #ffffff 0%, #fafafa 62%, #f4f4f5 100%)",
    haloGradient:
      "radial-gradient(circle, rgba(255, 255, 255, 0.92) 0%, rgba(244, 244, 246, 0.45) 52%, transparent 76%)",
    refractionStops: ["#ffffff", "#f5f5f7", "#e5e5e8"],
    defaultEnvironment: "softbox-contrast",
    spotLight: {
      enabled: true,
      intensity: 1.38,
      azimuthDeg: -42,
      elevationDeg: 40,
      color: "#ffffff",
      softness: 0.62,
    },
    displayScale: 1.18,
  },
  {
    id: "basil-strawberry",
    kind: "beverage",
    modelId: "basil-strawberry",
    poster: "/models/bottles/glass-290-basil-poster.webp?v=thumb-v2",
    demoLabelUrl: "/home/demo-labels/glass-290-basil-strawberry.webp?v=1",
    displayTitleEn: "GLASS BOTTLE",
    displayTitleVi: "GLASS BOTTLE",
    volumeLabel: "290 ml",
    categoryEn: "Glassware · 02",
    categoryVi: "Thủy tinh · 02",
    shortVi: "Thủy tinh",
    shortEn: "Glass 290",
    badgeVi: "Glass Bottle 290 ml",
    badgeEn: "Glass Bottle 290 ml",
    specVi: "Khúc xạ thủy tinh thực · Hạt é 3D",
    specEn: "Physical Glass Optics · 3D Basil Seeds",
    descriptionVi:
      "Mô phỏng khúc xạ thủy tinh dày, màu chất lỏng tùy biến và chi tiết hạt nổi bên trong ở 60 FPS.",
    descriptionEn:
      "Real-time thick glass refraction, live liquid tinting, and suspended interior textures at 60 FPS.",
    highlightsVi: ["Khúc xạ quang học", "Đổi màu chất lỏng", "Hạt é & giọt sương"],
    highlightsEn: ["Optical Refraction", "Custom Liquid Color", "Condensation & Seeds"],
    studioHref: "/studio?model=basil-strawberry#workspace",
    accent: "#111111",
    stageGradient:
      "radial-gradient(ellipse 74% 64% at 50% 48%, #ffffff 0%, #fafaf9 62%, #f4f3f0 100%)",
    haloGradient:
      "radial-gradient(circle, rgba(255, 255, 255, 0.94) 0%, rgba(245, 244, 240, 0.5) 52%, transparent 76%)",
    refractionStops: ["#ffffff", "#f7f6f3", "#ebe9e4"],
    defaultEnvironment: "studio-original",
    spotLight: {
      enabled: true,
      intensity: 1.3,
      azimuthDeg: -36,
      elevationDeg: 46,
      color: "#fffefb",
      softness: 0.68,
    },
    displayScale: 1.15,
  },
  {
    id: "pet-aloe",
    kind: "beverage",
    modelId: "pet-aloe",
    poster: "/models/bottles/pet-500-aloe-poster.webp?v=thumb-v2",
    demoLabelUrl: "/home/demo-labels/pet-500-aloe.webp?v=1",
    displayTitleEn: "PET BOTTLE",
    displayTitleVi: "PET BOTTLE",
    volumeLabel: "500 ml",
    categoryEn: "Clear PET · 03",
    categoryVi: "Nhựa PET · 03",
    shortVi: "PET 500",
    shortEn: "PET 500",
    badgeVi: "PET Bottle 500 ml",
    badgeEn: "PET Bottle 500 ml",
    specVi: "Nhựa PET trong suốt · Thạch nha đam",
    specEn: "Crystal Clear PET · Suspended Aloe Pulp",
    descriptionVi:
      "Vòng cổ chai PET sắc nét, ánh sáng xuyên thấu trong trẻo và căn chỉnh vị trí nhãn theo milimét.",
    descriptionEn:
      "Precision molded neck rings, translucent PET clarity, and exact wrap placement for retail bottles.",
    highlightsVi: ["Nhựa PET siêu trong", "Đổi màu nắp chai", "Nhãn màng trong/mờ"],
    highlightsEn: ["Crystal PET Shader", "Custom Cap Tints", "Clear & Matte Labels"],
    studioHref: "/studio?model=pet-aloe#workspace",
    accent: "#111111",
    stageGradient:
      "radial-gradient(ellipse 74% 64% at 50% 48%, #ffffff 0%, #f9fafb 62%, #f2f4f5 100%)",
    haloGradient:
      "radial-gradient(circle, rgba(255, 255, 255, 0.94) 0%, rgba(242, 244, 246, 0.45) 52%, transparent 76%)",
    refractionStops: ["#ffffff", "#f5f7f8", "#e8ecef"],
    defaultEnvironment: "daylight-window",
    spotLight: {
      enabled: true,
      intensity: 1.26,
      azimuthDeg: -34,
      elevationDeg: 48,
      color: "#ffffff",
      softness: 0.7,
    },
    displayScale: 1.14,
    labelOffset: 3,
  },
  {
    id: "rigid-lid-base",
    kind: "packaging",
    modelId: "basil-strawberry",
    templateId: "rigid-lid-base",
    poster: "/models/packaging/rigid-lid-base-poster.webp",
    displayTitleEn: "RIGID BOX",
    displayTitleVi: "RIGID BOX",
    volumeLabel: "CAD 1:1 mm",
    categoryEn: "Packaging CAD · 04",
    categoryVi: "Bao bì CAD · 04",
    shortVi: "Hộp 3D",
    shortEn: "Box 3D",
    badgeVi: "Rigid Box 3D",
    badgeEn: "Rigid Box 3D",
    specVi: "Ép kim ánh vàng · Dieline 1:1 mm",
    specEn: "Gold Foil Emboss · 1:1 mm Dieline",
    descriptionVi:
      "Thiết kế hộp cứng, thùng FEFCO và vách tổ ong theo thông số milimét, xem gấp 3D trực tiếp và xuất khuôn in.",
    descriptionEn:
      "Parametric luxury boxes, FEFCO cartons, and dividers with real-time 3D folding and print-ready dielines.",
    highlightsVi: ["Gấp mở 3D trực tiếp", "Xuất SVG / DXF / PDF", "Ép kim & dập nổi"],
    highlightsEn: ["Live 3D Folding", "SVG / DXF / PDF Export", "Foil & Emboss Finish"],
    studioHref: "/studio?domain=packaging&template=rigid-lid-base#workspace",
    accent: "#111111",
    stageGradient:
      "radial-gradient(ellipse 74% 64% at 50% 48%, #ffffff 0%, #fafafa 62%, #f4f4f5 100%)",
    haloGradient:
      "radial-gradient(circle, rgba(255, 255, 255, 0.94) 0%, rgba(244, 244, 245, 0.45) 52%, transparent 76%)",
    refractionStops: ["#ffffff", "#f6f6f7", "#e6e6e9"],
    defaultEnvironment: "softbox-contrast",
    spotLight: {
      enabled: true,
      intensity: 1.48,
      azimuthDeg: -40,
      elevationDeg: 48,
      color: "#fffcf7",
      softness: 0.58,
    },
    displayScale: 0.98,
  },
]);

export function resolveHeroEnvironment(
  scene: HeroShowcaseScene,
  lightMood: HeroLightMoodId,
): { environment: EnvironmentPresetId; spotLight: StudioSpotLightConfig } {
  if (lightMood === "dramatic") {
    return {
      environment: "softbox-contrast",
      spotLight: {
        ...scene.spotLight,
        enabled: true,
        intensity: Math.min(2.05, scene.spotLight.intensity + 0.36),
        azimuthDeg: 142,
        elevationDeg: 34,
        color: "#ffffff",
        softness: 0.46,
      },
    };
  }
  if (lightMood === "daylight") {
    return {
      environment: "daylight-window",
      spotLight: {
        ...scene.spotLight,
        enabled: true,
        intensity: 1.12,
        azimuthDeg: -26,
        elevationDeg: 58,
        color: "#ffffff",
        softness: 0.78,
      },
    };
  }
  return {
    environment: scene.defaultEnvironment,
    spotLight: scene.spotLight,
  };
}

// ---------------------------------------------------------------------------
// Static WebP demo label loader (cached & registered via createLocalArtwork)
// ---------------------------------------------------------------------------

const labelArtworkCache = new Map<string, string>();
const labelArtworkPending = new Map<string, Promise<string | undefined>>();

export function getCachedHeroLabelArtworkUrl(sceneId: string): string | undefined {
  return labelArtworkCache.get(sceneId);
}

/**
 * Fetch (and cache) the optimized WebP demo label for a hero beverage scene,
 * registering its Blob URL via `createLocalArtwork` so viewer-config's strict
 * `isLocalArtwork` security gate accepts it cleanly.
 */
export async function loadHeroLabelArtworkUrl(sceneId: string): Promise<string | undefined> {
  if (typeof window === "undefined") return undefined;
  const cached = labelArtworkCache.get(sceneId);
  if (cached) return cached;

  const inflight = labelArtworkPending.get(sceneId);
  if (inflight) return inflight;

  const scene = HERO_SHOWCASE_SCENES.find((item) => item.id === sceneId);
  if (!scene?.demoLabelUrl) return undefined;

  const task = fetch(scene.demoLabelUrl)
    .then(async (response) => {
      if (!response.ok) return undefined;
      const blob = await response.blob();
      const blobUrl = createLocalArtwork(blob);
      labelArtworkCache.set(sceneId, blobUrl);
      return blobUrl;
    })
    .catch(() => undefined)
    .finally(() => {
      labelArtworkPending.delete(sceneId);
    });

  labelArtworkPending.set(sceneId, task);
  return task;
}
