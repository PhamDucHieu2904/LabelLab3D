export interface FeaturedHomeModel {
  readonly id: string;
  readonly href: string;
  readonly modelId?: string;
  readonly templateId?: string;
  readonly poster: string;
  readonly nameVi: string;
  readonly nameEn: string;
  readonly specVi: string;
  readonly specEn: string;
  readonly tagVi: string;
  readonly tagEn: string;
  readonly stageTone: "rose" | "amber" | "indigo" | "emerald";
}

/**
 * 4 curated flagship 3D models showcased in the Home center-top studio gallery.
 * Clicking any card deep-links straight into Studio with that exact model or CAD template.
 */
export const HOME_FEATURED_MODELS: readonly FeaturedHomeModel[] = Object.freeze([
  {
    id: "featured-can-330",
    href: "/studio?model=can-mango#workspace",
    modelId: "can-mango",
    poster: "/models/cans/posters/can-330.webp",
    nameVi: "Lon nhôm 330 mL",
    nameEn: "Can 330 mL",
    specVi: "Nhãn màng 360°",
    specEn: "360° film wrap",
    tagVi: "Đồ uống",
    tagEn: "Beverage",
    stageTone: "rose",
  },
  {
    id: "featured-display-tray",
    href: "/studio?domain=packaging&template=fefco-0421-tray#workspace",
    templateId: "fefco-0421-tray",
    poster: "/models/packaging/fefco-0421-tray-poster.webp",
    nameVi: "Khay trưng bày",
    nameEn: "Display Tray",
    specVi: "Dieline CAD 1:1 mm",
    specEn: "1:1 mm CAD dieline",
    tagVi: "FEFCO 0421",
    tagEn: "FEFCO 0421",
    stageTone: "amber",
  },
  {
    id: "featured-paper-cup",
    href: "/studio?model=cup-paper-2-12oz#workspace",
    modelId: "cup-paper-2-12oz",
    poster: "/models/cups/paper-cup-2-poster.webp",
    nameVi: "Ly cà phê giấy",
    nameEn: "Coffee Cup",
    specVi: "4–22 oz · Quai giấy",
    specEn: "4–22 oz · Sleeve",
    tagVi: "F&B · Café",
    tagEn: "F&B · Café",
    stageTone: "indigo",
  },
  {
    id: "featured-pet-500",
    href: "/studio?model=pet-aloe#workspace",
    modelId: "pet-aloe",
    poster: "/models/bottles/pet-500-aloe-poster.webp",
    nameVi: "Chai PET 500 mL",
    nameEn: "PET 500 mL",
    specVi: "Trong suốt · Đổi màu nước",
    specEn: "Clear PET · Live liquid",
    tagVi: "Nhựa PET",
    tagEn: "PET Bottle",
    stageTone: "emerald",
  },
]);
