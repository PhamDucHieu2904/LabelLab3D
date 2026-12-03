"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import type { UiLocale } from "@/lib/i18n/locale";
import type { SeoMockupCategoryId } from "@/lib/seo/mockups";
import styles from "./mockups.module.css";

export interface CatalogCardItem {
  readonly slug: string;
  readonly category: SeoMockupCategoryId;
  readonly studioHref: string;
  readonly detailHref: string;
  readonly poster: string;
  readonly capacityBadge: string;
  readonly title: string;
  readonly intro: string;
  readonly searchBlob: string;
}

export interface CatalogCategoryGroup {
  readonly id: SeoMockupCategoryId;
  readonly name: string;
  readonly description: string;
  readonly hubHref?: string;
  readonly hubLabel?: string;
  readonly items: readonly CatalogCardItem[];
}

interface Props {
  readonly locale: UiLocale;
  readonly categories: readonly CatalogCategoryGroup[];
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

export default function MockupsCatalogClient({ locale, categories }: Props) {
  const en = locale === "en";
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"all" | SeoMockupCategoryId>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const filterWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!filterOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (filterWrapRef.current && target && !filterWrapRef.current.contains(target)) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFilterOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [filterOpen]);

  const totalCount = useMemo(
    () => categories.reduce((sum, cat) => sum + cat.items.length, 0),
    [categories],
  );

  const normalizedQuery = useMemo(() => normalizeSearch(query), [query]);

  const filteredCategories = useMemo(() => {
    const tokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];
    return categories
      .filter((cat) => selectedCategory === "all" || cat.id === selectedCategory)
      .map((cat) => {
        if (tokens.length === 0) return cat;
        const matched = cat.items.filter((item) =>
          tokens.every((token) => item.searchBlob.includes(token)),
        );
        return { ...cat, items: matched };
      })
      .filter((cat) => cat.items.length > 0);
  }, [categories, selectedCategory, normalizedQuery]);

  const visibleCount = useMemo(
    () => filteredCategories.reduce((sum, cat) => sum + cat.items.length, 0),
    [filteredCategories],
  );

  const activeCategoryObj = categories.find((cat) => cat.id === selectedCategory);
  const hasFilter = selectedCategory !== "all" || normalizedQuery.length > 0;

  return (
    <>
      <div className={styles.searchFilterBar}>
        <div className={styles.searchInputWrap}>
          <Search size={17} aria-hidden="true" className={styles.searchIcon} />
          <input
            type="search"
            className={styles.searchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              en
                ? "Search 3D mockups (e.g. 330 ml can, FEFCO 0421, PET 500 ml, rigid box, cup...)"
                : "Tìm mẫu mockup 3D (vd: lon 330 ml, khay FEFCO 0421, chai PET 500 ml, hộp cứng...)"
            }
            aria-label={en ? "Search 3D mockups" : "Tìm mẫu mockup 3D"}
          />
          {query && (
            <button
              type="button"
              className={styles.searchClearBtn}
              onClick={() => setQuery("")}
              aria-label={en ? "Clear search" : "Xóa từ khóa"}
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div ref={filterWrapRef} className={styles.filterDropdownWrap}>
          <button
            type="button"
            className={`${styles.filterTriggerBtn} ${selectedCategory !== "all" ? styles.filterTriggerBtnActive : ""}`}
            aria-haspopup="menu"
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>
              {activeCategoryObj
                ? activeCategoryObj.name
                : en
                  ? "Filter category"
                  : "Bộ lọc danh mục"}
            </span>
            <span className={styles.filterTriggerCount}>
              {activeCategoryObj ? activeCategoryObj.items.length : totalCount}
            </span>
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={`${styles.filterChevron} ${filterOpen ? styles.filterChevronOpen : ""}`}
            />
          </button>

          {filterOpen && (
            <div
              className={styles.filterPopover}
              role="menu"
              aria-label={en ? "Filter mockup categories" : "Lọc danh mục mockup"}
            >
              <div className={styles.filterPopoverHeader}>
                <span>{en ? "Categories" : "Danh mục bao bì"}</span>
                {selectedCategory !== "all" && (
                  <button
                    type="button"
                    className={styles.filterResetLink}
                    onClick={() => {
                      setSelectedCategory("all");
                      setFilterOpen(false);
                    }}
                  >
                    {en ? "Reset" : "Đặt lại"}
                  </button>
                )}
              </div>
              <div className={styles.filterOptionList}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={selectedCategory === "all"}
                  className={`${styles.filterOption} ${selectedCategory === "all" ? styles.filterOptionActive : ""}`}
                  onClick={() => {
                    setSelectedCategory("all");
                    setFilterOpen(false);
                  }}
                >
                  <span className={styles.filterOptionLeft}>
                    <span className={styles.filterCheckSlot} aria-hidden="true">
                      {selectedCategory === "all" && <Check size={14} />}
                    </span>
                    <span>{en ? "All 3D Mockups" : "Tất cả mẫu Mockup 3D"}</span>
                  </span>
                  <span className={styles.filterOptionCount}>{totalCount}</span>
                </button>

                {categories.map((cat) => {
                  const selected = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className={`${styles.filterOption} ${selected ? styles.filterOptionActive : ""}`}
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setFilterOpen(false);
                      }}
                    >
                      <span className={styles.filterOptionLeft}>
                        <span className={styles.filterCheckSlot} aria-hidden="true">
                          {selected && <Check size={14} />}
                        </span>
                        <span>{cat.name}</span>
                      </span>
                      <span className={styles.filterOptionCount}>{cat.items.length}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {hasFilter && (
        <div className={styles.activeFilterStatus}>
          <span className={styles.activeFilterSummary}>
            {en
              ? `Showing ${visibleCount} of ${totalCount} 3D mockups`
              : `Đang hiển thị ${visibleCount} / ${totalCount} mẫu mockup 3D`}
          </span>
          {selectedCategory !== "all" && activeCategoryObj && (
            <button
              type="button"
              className={styles.activeFilterChip}
              onClick={() => setSelectedCategory("all")}
            >
              <span>{activeCategoryObj.name}</span>
              <X size={12} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className={styles.activeFilterClearAll}
            onClick={() => {
              setQuery("");
              setSelectedCategory("all");
            }}
          >
            {en ? "Clear all" : "Xóa bộ lọc"}
          </button>
        </div>
      )}

      {filteredCategories.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            {en
              ? `No 3D mockups matched "${query.trim()}". Try searching for "330 ml", "FEFCO", "PET", "glass", or "cup".`
              : `Không tìm thấy mẫu mockup 3D nào khớp "${query.trim()}". Thử tìm với từ khóa "330 ml", "FEFCO", "PET", "thủy tinh" hoặc "ly".`}
          </p>
          <button
            type="button"
            className={styles.cardPrimaryBtn}
            onClick={() => {
              setQuery("");
              setSelectedCategory("all");
            }}
          >
            {en ? "Show all mockups" : "Xem tất cả mẫu"}
          </button>
        </div>
      ) : (
        filteredCategories.map((cat) => (
          <section
            key={cat.id}
            id={`cat-${cat.id}`}
            className={styles.categorySection}
            aria-labelledby={`heading-${cat.id}`}
          >
            <div className={styles.categoryHeader}>
              <div className={styles.categoryTitleRow}>
                <h2 id={`heading-${cat.id}`}>{cat.name}</h2>
                {cat.hubHref && cat.hubLabel && (
                  <Link href={cat.hubHref} className={styles.categoryHubLink}>
                    <span>{cat.hubLabel}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                )}
              </div>
              <p>{cat.description}</p>
            </div>

            <div className={styles.grid}>
              {cat.items.map((item) => (
                <article key={item.slug} className={styles.card}>
                  <Link href={item.detailHref} className={styles.cardStage}>
                    <span className={styles.cardBadge}>{item.capacityBadge}</span>
                    <Image
                      src={item.poster}
                      alt={item.title}
                      fill
                      sizes="(max-width: 640px) 92vw, (max-width: 1024px) 44vw, 310px"
                      className={styles.cardImage}
                    />
                  </Link>
                  <div className={styles.cardBody}>
                    <h3 className={styles.cardTitle}>
                      <Link href={item.detailHref}>{item.title}</Link>
                    </h3>
                    <p className={styles.cardDesc}>{item.intro}</p>
                    <div className={styles.cardActions}>
                      <Link href={item.studioHref} className={styles.cardPrimaryBtn}>
                        <span>{en ? "Customize 3D" : "Mở trong Studio"}</span>
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                      <Link href={item.detailHref} className={styles.cardDetailLink}>
                        {en ? "Specs & Dieline →" : "Thông số & Dieline →"}
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}
