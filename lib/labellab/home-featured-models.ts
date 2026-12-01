export interface FeaturedHomeModel {
  readonly id: string;
  readonly href: string;
  readonly modelId?: string;
  readonly templateId?: string;
  readonly poster: string;
  readonly nameVi: string;
  readonly nameEn: string;
  readonly tagVi: string;
  readonly tagEn: string;
  readonly stageTone: "rose" | "amber" | "espresso" | "mint" | "sky";
}

/**
 * Curated multi-industry 3D models showcased in the Home center-top gallery card.
 * Clicking any tile deep-links straight into Studio with that exact model or CAD template.
 */
export const HOME_FEATURED_MODELS: readonly FeaturedHomeModel[] = Object.freeze([
  {
    id: "featured-can-330",
    href: "/studio?model=can-mango#workspace",
    modelId: "can-mango",
    poster: "/models/cans/posters/can-330.webp",
    nameVi: "Lon nhôm 330 mL",
    nameEn: "Aluminum Can 330 mL",
    tagVi: "Đồ uống",
    tagEn: "Beverage",
    stageTone: "rose",
  },
  {
    id: "featured-display-tray",
    href: "/studio?domain=packaging&template=fefco-0421-tray#workspace",
    templateId: "fefco-0421-tray",
    poster: "/models/packaging/fefco-0421-tray-poster.webp",
    nameVi: "Khay trưng bày CAD",
    nameEn: "Display Tray CAD",
    tagVi: "FEFCO 0421",
    tagEn: "FEFCO 0421",
    stageTone: "amber",
  },
  {
    id: "featured-coffee-box",
    href: "/studio?domain=packaging&template=ecma-a21-snap-lock#workspace",
    templateId: "ecma-a21-snap-lock",
    poster: "/models/packaging/ecma-a21-snap-lock-poster.webp",
    nameVi: "Hộp gài nắp CAD",
    nameEn: "Folding Box CAD",
    tagVi: "ECMA A21",
    tagEn: "ECMA A21",
    stageTone: "espresso",
  },
  {
    id: "featured-paper-cup",
    href: "/studio?model=cup-paper-2-12oz#workspace",
    modelId: "cup-paper-2-12oz",
    poster: "/models/cups/paper-cup-2-poster.webp",
    nameVi: "Ly cà phê giấy",
    nameEn: "Paper Coffee Cup",
    tagVi: "F&B · Café",
    tagEn: "F&B · Café",
    stageTone: "amber",
  },
  {
    id: "featured-coffee-stick",
    href: "/studio?model=pouch-stick-18g#workspace",
    modelId: "pouch-stick-18g",
    poster: "/models/pouches/stick-pack-18g-poster.webp",
    nameVi: "Gói cà phê 18g",
    nameEn: "Coffee Stick 18g",
    tagVi: "Túi · Gói",
    tagEn: "Pouch",
    stageTone: "espresso",
  },
  {
    id: "featured-tetra-carton",
    href: "/studio?model=tetra-prisma-1000ml#workspace",
    modelId: "tetra-prisma-1000ml",
    poster: "/models/cartons/tetra-prisma-1000ml-poster.webp",
    nameVi: "Hộp giấy 1000 mL",
    nameEn: "Tetra Prisma 1L",
    tagVi: "Hộp giấy",
    tagEn: "Carton",
    stageTone: "sky",
  },
  {
    id: "featured-glass-290",
    href: "/studio?model=basil-strawberry#workspace",
    modelId: "basil-strawberry",
    poster: "/models/bottles/glass-290-basil-poster.webp",
    nameVi: "Chai thủy tinh 290",
    nameEn: "Glass Bottle 290",
    tagVi: "Thủy tinh",
    tagEn: "Glass",
    stageTone: "rose",
  },
  {
    id: "featured-pet-500",
    href: "/studio?model=pet-aloe#workspace",
    modelId: "pet-aloe",
    poster: "/models/bottles/pet-500-aloe-poster.webp",
    nameVi: "Chai PET 500 mL",
    nameEn: "PET Bottle 500 mL",
    tagVi: "Nhựa PET",
    tagEn: "PET",
    stageTone: "mint",
  },
]);
