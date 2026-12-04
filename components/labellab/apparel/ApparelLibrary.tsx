"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import type { GarmentCategory, GarmentTemplateId } from "@/lib/apparel/types";
import {
  APPAREL_ROADMAP_ITEMS,
  APPAREL_TEMPLATES,
} from "@/lib/apparel/templates/registry";
import {
  getCachedApparelThumbnails,
  subscribeApparelTemplateThumbnails,
} from "@/lib/apparel/thumbnail-renderer";
import LibrarySearchFilterBar, { type LibraryFilterOption } from "../LibrarySearchFilterBar";
import { useLocale } from "../LocaleProvider";
import modelLibrary from "../ModelLibrary.module.css";
import pkgStyles from "../packaging/PackagingStudio.module.css";

interface Props {
  activeTemplateId: GarmentTemplateId;
  tone: "neutral" | "pink" | "white" | "dark";
  disabled?: boolean;
  onSelectTemplate: (id: GarmentTemplateId) => void;
}

/** Clean minimalist garment silhouette icons for upcoming roadmap slots inside the unified 2-column grid. */
function RoadmapGarmentSvg({ id }: { id: string }) {
  if (id.includes("trousers")) {
    return (
      <svg viewBox="0 0 80 96" width="58%" height="58%" fill="none" stroke="#9ca3af" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M22 14 H58 L62 84 H45 L40 42 L35 84 H18 Z" fill="#f3f4f6" />
        <line x1="22" y1="22" x2="58" y2="22" />
      </svg>
    );
  }
  if (id.includes("shorts")) {
    return (
      <svg viewBox="0 0 80 96" width="58%" height="58%" fill="none" stroke="#9ca3af" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M20 24 H60 L64 66 H45 L40 46 L35 66 H16 Z" fill="#f3f4f6" />
        <line x1="20" y1="32" x2="60" y2="32" />
      </svg>
    );
  }
  if (id.includes("hoodie")) {
    return (
      <svg viewBox="0 0 80 96" width="60%" height="60%" fill="none" stroke="#9ca3af" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M27 20 C27 10 53 10 53 20 L69 30 L64 66 L55 64 L55 82 H25 V64 L16 66 L11 30 Z" fill="#f3f4f6" />
        <path d="M31 60 H49 L52 72 H28 Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 96" width="60%" height="60%" fill="none" stroke="#9ca3af" strokeWidth="2.4" strokeLinejoin="round">
      <path d="M29 18 L40 26 L51 18 L68 28 L61 44 L55 41 V82 H25 V41 L19 44 L12 28 Z" fill="#f3f4f6" />
      <line x1="40" y1="26" x2="40" y2="41" />
    </svg>
  );
}

function ApparelLibrary({
  activeTemplateId,
  tone,
  disabled = false,
  onSelectTemplate,
}: Props) {
  const { locale, t } = useLocale();
  const isVi = locale === "vi";
  const lib = t.studio.library;

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | GarmentCategory>("all");
  const [thumbnails, setThumbnails] = useState<Record<string, string>>(() =>
    getCachedApparelThumbnails(APPAREL_TEMPLATES),
  );

  useEffect(() => {
    return subscribeApparelTemplateThumbnails(setThumbnails, APPAREL_TEMPLATES);
  }, []);

  const allItems = useMemo(
    () => [
      ...APPAREL_TEMPLATES.map((tpl) => ({
        kind: "active" as const,
        id: tpl.id,
        code: tpl.code,
        category: tpl.category,
        title: isVi ? tpl.shortNameVi : tpl.shortName,
        caption: tpl.modelSrc
          ? isVi
            ? "Cloth 3D · Nam/Nữ"
            : "Cloth 3D · Men/Women"
          : isVi
            ? "Form cơ bản · Nam/Nữ"
            : "Basic Fit · Men/Women",
        description: isVi ? tpl.descriptionVi : tpl.description,
      })),
      ...APPAREL_ROADMAP_ITEMS.map((item) => ({
        kind: "soon" as const,
        id: item.id,
        code: item.code,
        category: item.category,
        title: isVi ? item.nameVi : item.name,
        caption: isVi ? "Sắp ra mắt" : "Coming soon",
        description: isVi ? item.descriptionVi : item.description,
      })),
    ],
    [isVi],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allItems.length };
    for (const item of allItems) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [allItems]);

  const categoryOptions: ReadonlyArray<LibraryFilterOption<"all" | GarmentCategory>> = [
    { id: "all" as const, label: lib.catAll, count: categoryCounts.all ?? 0 },
    { id: "tops" as const, label: isVi ? "Áo" : "Tops", count: categoryCounts.tops ?? 0 },
    { id: "outerwear" as const, label: isVi ? "Áo khoác / Hoodie" : "Outerwear", count: categoryCounts.outerwear ?? 0 },
    { id: "bottoms" as const, label: isVi ? "Quần" : "Bottoms", count: categoryCounts.bottoms ?? 0 },
  ].filter((opt) => opt.id === "all" || opt.count > 0);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [allItems, category, query]);

  return (
    <div className={pkgStyles.templateLibrary} data-tone={tone}>
      <LibrarySearchFilterBar
        tone={tone}
        query={query}
        placeholder={isVi ? "Tìm áo thun, polo, quần..." : "Search tees, hoodies, pants..."}
        category={category}
        allCategoryId="all"
        categories={categoryOptions}
        activeResultCount={visibleItems.length}
        filterLabel={lib.filterModels}
        menuAriaLabel={lib.apparelTemplates}
        resetLabel={lib.resetFilter}
        clearLabel={lib.clearFilters}
        disabled={disabled}
        onQueryChange={setQuery}
        onCategoryChange={setCategory}
      />

      <div className={pkgStyles.templateScroll}>
        <div
          className={`models-grid ${modelLibrary.grid} ${pkgStyles.packagingModelsGrid}`}
          data-tone={tone}
          role="list"
          aria-label={lib.apparelTemplates}
        >
          {visibleItems.map((item) => {
            if (item.kind === "active") {
              const selected = item.id === activeTemplateId;
              const thumbSrc = thumbnails[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`model-card ${modelLibrary.card} ${selected ? "selected" : ""}`}
                  aria-label={`${item.title} (${item.code})`}
                  aria-pressed={selected}
                  disabled={disabled}
                  title={`${item.title} · ${item.description}`}
                  onClick={() => onSelectTemplate(item.id)}
                >
                  <div className={`model-image ${modelLibrary.image}`}>
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={item.title}
                        className={pkgStyles.packagingThumbImg}
                      />
                    ) : (
                      <span className={pkgStyles.packagingThumbPlaceholder} aria-hidden="true" />
                    )}
                    {selected && (
                      <span className="selected-check">
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                  <strong className={modelLibrary.name}>{item.title}</strong>
                  <span className={modelLibrary.caption}>({item.caption})</span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                className={`model-card ${modelLibrary.card}`}
                disabled
                aria-disabled="true"
                title={item.description}
                style={{ opacity: 0.62, cursor: "not-allowed" }}
              >
                <div className={`model-image ${modelLibrary.image}`}>
                  <RoadmapGarmentSvg id={item.id} />
                </div>
                <strong className={modelLibrary.name}>{item.title}</strong>
                <span className={modelLibrary.caption}>({item.caption})</span>
              </button>
            );
          })}
        </div>

        {!visibleItems.length && (
          <div className="empty-state">
            <Search size={24} />
            <p>{lib.noModels}</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCategory("all");
              }}
            >
              {lib.clearFilters}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(ApparelLibrary);
