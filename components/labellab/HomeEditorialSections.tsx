"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  CheckCircle2,
  Clock3,
  Gift,
  LoaderCircle,
  LogIn,
  Pin,
  X,
} from "lucide-react";
import {
  localizeAnnouncement,
  localizedCategoryLabel,
  OPEN_ANNOUNCEMENT_EVENT,
  type PublicAnnouncement,
} from "@/lib/client/announcements";
import { HOME_FEATURED_MODELS } from "@/lib/labellab/home-featured-models";
import {
  HYPERDES_ORIGIN,
  HYPERDES_PROMO_SLIDES,
} from "@/lib/labellab/hyperdes-promos";
import {
  BUG_BOUNTY_ANNOUNCEMENT_ID,
  UI_WEB_OPTIMIZATION_ANNOUNCEMENT_ID,
  VIP_CUSTOM_MODEL_ANNOUNCEMENT_ID,
} from "@/lib/labellab/updates";
import {
  LAUNCH_PROMO_ANNOUNCEMENT_ID,
  LAUNCH_PROMO_COINS,
  type LaunchPromoStatusResponse,
} from "@/lib/promotions/launch-event";
import { useAuthDialog } from "./AuthDialog";
import LegalFooter, { type PublicLegalInfo } from "./LegalFooter";
import { useLocale } from "./LocaleProvider";
import styles from "./HomeEditorialSections.module.css";

const UPDATE_BANNERS: Record<string, string> = {
  [LAUNCH_PROMO_ANNOUNCEMENT_ID]: "/home/updates/launch-event.webp",
  [BUG_BOUNTY_ANNOUNCEMENT_ID]: "/home/updates/bug-bounty.webp",
  [VIP_CUSTOM_MODEL_ANNOUNCEMENT_ID]: "/home/updates/vip-custom-3d.webp",
  [UI_WEB_OPTIMIZATION_ANNOUNCEMENT_ID]: "/home/updates/ui-web-optimization.webp",
  "release-cad-boxes": "/home/updates/cad-boxes.webp",
};

type CapabilityCard = {
  id: string;
  image: string;
  goboClass: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  href: string;
};

const CAPABILITY_CARDS: readonly CapabilityCard[] = [
  {
    id: "wrap-360",
    image: "/models/cans/posters/can-330.webp",
    goboClass: "goboBlinds",
    titleVi: "Bọc nhãn 360°",
    titleEn: "360° Wrap",
    descVi: "Tải file nhãn PNG, JPG hoặc SVG và căn chỉnh trực tiếp lên bề mặt 3D.",
    descEn: "Drop your label artwork and see crisp metallic or matte wraps update live.",
    href: "/studio?model=can-mango#workspace",
  },
  {
    id: "optics",
    image: "/models/bottles/glass-290-basil-poster.webp",
    goboClass: "goboWindow",
    titleVi: "Quang học thực",
    titleEn: "Real Optics",
    descVi: "Mô phỏng khúc xạ thủy tinh, nhựa PET trong suốt và màu chất lỏng tùy biến.",
    descEn: "Physical glass refraction, translucent PET walls, and live liquid tints.",
    href: "/studio?model=basil-strawberry#workspace",
  },
  {
    id: "cad-dieline",
    image: "/models/packaging/rigid-lid-base-poster.webp",
    goboClass: "goboSoft",
    titleVi: "Khuôn CAD 1:1",
    titleEn: "1:1 CAD Box",
    descVi: "Hộp cứng & thùng FEFCO chuẩn milimét, gấp mở 3D và xuất SVG, DXF, PDF.",
    descEn: "Millimeter-accurate FEFCO & rigid boxes with 3D folding and print dielines.",
    href: "/studio?domain=packaging&template=rigid-lid-base#workspace",
  },
  {
    id: "export-8k",
    image: "/models/packaging/fefco-0421-tray-poster.webp",
    goboClass: "goboArch",
    titleVi: "Xuất ảnh 8K",
    titleEn: "8K & Share",
    descVi: "Render PNG nền trong siêu nét hoặc tạo link 3D tương tác gửi khách duyệt.",
    descEn: "Export crystal-clear 8K transparent PNGs or interactive 3D client review links.",
    href: "/studio#workspace",
  },
];

type BentoCatalogItem = {
  id: string;
  href: string;
  poster: string;
  nameVi: string;
  nameEn: string;
  specVi: string;
  specEn: string;
  tagVi: string;
  tagEn: string;
};

const EXTRA_BENTO_ITEMS: readonly BentoCatalogItem[] = [
  {
    id: "bento-tetra-330",
    href: "/studio?model=tetra-prisma-330#workspace",
    poster: "/models/cartons/tetra-prisma-330ml-poster.webp",
    nameVi: "Hộp giấy Tetra Prisma",
    nameEn: "Tetra Prisma 330 mL",
    specVi: "Hộp giấy tiệt trùng · 8 mặt",
    specEn: "Aseptic carton · 8-panel wrap",
    tagVi: "Hộp giấy",
    tagEn: "Carton",
  },
  {
    id: "bento-coffee-pouch",
    href: "/studio?model=coffee-bag-gusset#workspace",
    poster: "/models/pouches/coffee-bag-gusset-poster.webp",
    nameVi: "Túi cà phê đáy đứng",
    nameEn: "Gusset Coffee Bag",
    specVi: "Giấy kraft / mờ · Kích thước tùy biến",
    specEn: "Matte pouch · Parametric size",
    tagVi: "Túi bao bì",
    tagEn: "Pouch",
  },
];

export interface EditorialSectionProps {
  announcements: readonly PublicAnnouncement[];
  unreadCount: number;
  isUnread: (item: PublicAnnouncement) => boolean;
  onMarkRead: (item: PublicAnnouncement) => void;
  onMarkAllRead: (items: readonly PublicAnnouncement[]) => void;
  initialLegal?: Partial<PublicLegalInfo>;
  registerScreenRef: (index: number, el: HTMLElement | null) => void;
}

export default function HomeEditorialSections({
  announcements,
  unreadCount,
  isUnread,
  onMarkRead,
  onMarkAllRead,
  initialLegal,
  registerScreenRef,
}: EditorialSectionProps) {
  const { locale, t } = useLocale();
  const isVi = locale === "vi";
  const openAuth = useAuthDialog();

  const [dialogItemId, setDialogItemId] = useState<string | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [promoStatus, setPromoStatus] = useState<LaunchPromoStatusResponse | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoClaiming, setPromoClaiming] = useState(false);
  const [promoError, setPromoError] = useState("");
  const [promoJustClaimed, setPromoJustClaimed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setPortalTarget(document.body));
    return () => cancelAnimationFrame(frame);
  }, []);

  const dialogItem = dialogItemId
    ? announcements.find((item) => item.id === dialogItemId) ?? null
    : null;
  const dialogIsLaunchPromo = Boolean(
    dialogItem &&
      (dialogItem.id === LAUNCH_PROMO_ANNOUNCEMENT_ID || dialogItem.url === "/#launch-promo"),
  );
  const dialogLocalized = dialogItem ? localizeAnnouncement(dialogItem, locale) : null;

  const loadPromoStatus = useCallback(async (preserveError = false) => {
    setPromoLoading(true);
    if (!preserveError) setPromoError("");
    try {
      const response = await fetch("/api/account/promo/launch", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) return;
      const payload = (await response.json()) as LaunchPromoStatusResponse;
      setPromoStatus(payload);
    } catch {
      // Keep UI usable.
    } finally {
      setPromoLoading(false);
    }
  }, []);

  const openArticle = (item: PublicAnnouncement) => {
    onMarkRead(item);
    setPromoError("");
    setPromoJustClaimed(false);
    setDialogItemId(item.id);
  };

  const closeArticle = () => {
    dialogRef.current?.close();
    setDialogItemId(null);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogItem) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [dialogItem]);

  useEffect(() => {
    if (!dialogIsLaunchPromo) return;
    const frame = requestAnimationFrame(() => void loadPromoStatus());
    const onChanged = () => void loadPromoStatus();
    window.addEventListener("labellab-account-changed", onChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("labellab-account-changed", onChanged);
    };
  }, [dialogIsLaunchPromo, loadPromoStatus]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      if (!detail?.id) return;
      const found = announcements.find((item) => item.id === detail.id);
      if (found) {
        onMarkRead(found);
        setDialogItemId(found.id);
      }
    };
    window.addEventListener(OPEN_ANNOUNCEMENT_EVENT, handler);
    return () => window.removeEventListener(OPEN_ANNOUNCEMENT_EVENT, handler);
  }, [announcements, onMarkRead]);

  const handleClaimLaunchCoins = async () => {
    if (promoClaiming) return;
    setPromoClaiming(true);
    setPromoError("");
    try {
      const response = await fetch("/api/account/promo/launch", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        claimedAt?: string;
      } | null;

      if (response.status === 401 || payload?.error === "LOGIN_REQUIRED") {
        closeArticle();
        openAuth("register");
        return;
      }
      if (!response.ok || !payload?.ok) {
        setPromoError(
          isVi
            ? "Tài khoản chưa đủ điều kiện hoặc đã nhận thưởng."
            : "Account is not eligible or has already claimed this reward.",
        );
        void loadPromoStatus(true);
        return;
      }
      setPromoJustClaimed(true);
      setPromoStatus((prev) =>
        prev
          ? {
              ...prev,
              eligible: false,
              claimed: true,
              claimedAt: payload.claimedAt ?? new Date().toISOString(),
              reason: "ALREADY_CLAIMED",
            }
          : prev,
      );
      window.dispatchEvent(new Event("labellab-account-changed"));
    } catch {
      setPromoError(
        isVi ? "Không thể nhận thưởng lúc này." : "Could not claim bonus right now.",
      );
    } finally {
      setPromoClaiming(false);
    }
  };

  // Combine featured 4 models + 2 extra editorial items for the VirtualThreads-style bento showcase
  const catalogHero = HOME_FEATURED_MODELS[0];
  const catalogTriplet: BentoCatalogItem[] = [
    ...HOME_FEATURED_MODELS.slice(1, 4),
    ...EXTRA_BENTO_ITEMS,
  ].slice(0, 3);

  const visibleArticles = announcements.slice(0, 4);

  return (
    <>
      {/* SCREEN 5 — VirtualThreads-inspired Catalog Bento Showcase */}
      <section
        ref={(el) => registerScreenRef(4, el)}
        className={styles.screen}
        aria-labelledby="home-catalog-heading"
        data-screen-index="4"
      >
        <div className={styles.container}>
          <div className={styles.sectionHeaderSplit}>
            <div>
              <span className={styles.eyebrow}>
                <span className={styles.dash} aria-hidden="true" />
                {isVi ? "Kho Mockup 3D" : "3D Catalog"}
              </span>
              <h2 id="home-catalog-heading" className={styles.displayHeading}>
                {isVi
                  ? "Bao bì chuẩn studio. Sẵn sàng trong vài giây."
                  : "Studio-grade packaging. Ready in seconds."}
              </h2>
            </div>

            <div className={styles.headerRight}>
              <p className={styles.subtitle}>
                {isVi
                  ? "Đồ uống, F&B, cà phê, túi bao bì đến thùng CAD 1:1 mm — bấm vào bất kỳ mẫu nào để mở ngay trong Studio."
                  : "Beverage cans, glass bottles, coffee cups, pouches, and millimeter CAD cartons — click any model to customize live."}
              </p>
              <Link href={`/mockups?lang=${locale}`} className={styles.blackCta}>
                <span>{isVi ? "Xem toàn bộ kho mẫu" : "Explore full catalog"}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className={styles.bentoGrid}>
            {catalogHero && (
              <Link
                href={catalogHero.href}
                className={styles.bentoFeature}
                aria-label={t.home.featuredOpenModelAria(
                  isVi ? catalogHero.nameVi : catalogHero.nameEn,
                )}
              >
                <div className={`${styles.bentoVisual} ${styles.goboWindow}`}>
                  <Image
                    src={catalogHero.poster}
                    alt={isVi ? catalogHero.nameVi : catalogHero.nameEn}
                    fill
                    sizes="(max-width: 960px) 94vw, 48vw"
                    className={styles.bentoImg}
                  />
                </div>
                <div className={styles.bentoCaption}>
                  <div>
                    <span className={styles.bentoTag}>
                      {isVi ? catalogHero.tagVi : catalogHero.tagEn}
                    </span>
                    <strong>{isVi ? catalogHero.nameVi : catalogHero.nameEn}</strong>
                    <span>{isVi ? catalogHero.specVi : catalogHero.specEn}</span>
                  </div>
                  <span className={styles.circleArrow} aria-hidden="true">
                    <ArrowUpRight size={16} />
                  </span>
                </div>
              </Link>
            )}

            <div className={styles.bentoSideGrid}>
              {catalogTriplet.map((item, idx) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className={styles.bentoCard}
                  aria-label={t.home.featuredOpenModelAria(isVi ? item.nameVi : item.nameEn)}
                >
                  <div
                    className={`${styles.bentoCardVisual} ${
                      idx === 0
                        ? styles.goboBlinds
                        : idx === 1
                          ? styles.goboSoft
                          : styles.goboArch
                    }`}
                  >
                    <Image
                      src={item.poster}
                      alt={isVi ? item.nameVi : item.nameEn}
                      fill
                      sizes="(max-width: 960px) 46vw, 24vw"
                      className={styles.bentoImg}
                    />
                  </div>
                  <div className={styles.bentoCardMeta}>
                    <div>
                      <strong>{isVi ? item.nameVi : item.nameEn}</strong>
                      <span>{isVi ? item.specVi : item.specEn}</span>
                    </div>
                    <ArrowUpRight size={15} className={styles.subtleArrow} aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SCREEN 6 — VirtualThreads-inspired "Bring it to life." 4-Column Capabilities */}
      <section
        ref={(el) => registerScreenRef(5, el)}
        className={styles.screen}
        aria-labelledby="home-capabilities-heading"
        data-screen-index="5"
      >
        <div className={styles.containerCentered}>
          <div className={styles.centeredHeader}>
            <span className={styles.eyebrow}>
              <span className={styles.dash} aria-hidden="true" />
              {isVi ? "Công nghệ Studio 3D" : "Studio Engine"}
            </span>
            <h2 id="home-capabilities-heading" className={styles.displayHeadingCenter}>
              {isVi ? "Thổi hồn vào từng thiết kế." : "Bring it to life."}
            </h2>
            <p className={styles.subtitleCenter}>
              {isVi
                ? "Biến file nhãn phẳng 2D thành hình ảnh studio 3D, khuôn bế chuẩn in ấn và liên kết trình bày tương tác."
                : "Turn the same flat label into photorealistic 3D renders, print dielines, and interactive client links."}
            </p>
          </div>

          <div className={styles.capGrid}>
            {CAPABILITY_CARDS.map((card) => (
              <Link key={card.id} href={card.href} className={styles.capCard}>
                <div className={`${styles.capVisual} ${styles[card.goboClass]}`}>
                  <Image
                    src={card.image}
                    alt={isVi ? card.titleVi : card.titleEn}
                    fill
                    sizes="(max-width: 960px) 46vw, 22vw"
                    className={styles.capImg}
                  />
                </div>
                <div className={styles.capBody}>
                  <h3>{isVi ? card.titleVi : card.titleEn}</h3>
                  <p>{isVi ? card.descVi : card.descEn}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SCREEN 7 — Journal, Releases, Ecosystem Tools & Minimalist White Footer */}
      <section
        ref={(el) => registerScreenRef(6, el)}
        className={`${styles.screen} ${styles.screenFinal}`}
        aria-labelledby="home-journal-heading"
        data-screen-index="6"
      >
        <div className={styles.finalInner}>
          <div className={styles.container}>
            {/* Articles & System Updates */}
            <div className={styles.journalHeader}>
              <div>
                <span className={styles.eyebrow}>
                  <span className={styles.dash} aria-hidden="true" />
                  {isVi ? "Bài viết & Cập nhật" : "Journal & Releases"}
                </span>
                <h2 id="home-journal-heading" className={styles.journalHeading}>
                  {isVi ? "Tin mới từ HyperMockup." : "Latest releases & notes."}
                </h2>
              </div>

              <div className={styles.journalActions}>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className={styles.ghostPillBtn}
                    onClick={() => onMarkAllRead(announcements)}
                  >
                    <CheckCheck size={14} aria-hidden="true" />
                    <span>{t.home.markAllRead}</span>
                  </button>
                )}
                <Link href="/studio#workspace" className={styles.blackCtaSmall}>
                  <span>{t.home.openStudio}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className={styles.articlesGrid}>
              {visibleArticles.map((item) => {
                const localized = localizeAnnouncement(item, locale);
                const catLabel = localizedCategoryLabel(item.category, item.tone, locale);
                const unread = isUnread(item);
                const banner = UPDATE_BANNERS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.articleCard}
                    onClick={() => openArticle(item)}
                  >
                    <div className={styles.articleThumb}>
                      {banner ? (
                        <Image
                          src={banner}
                          alt=""
                          fill
                          sizes="(max-width: 960px) 92vw, 24vw"
                          className={styles.articleImg}
                        />
                      ) : (
                        <div className={styles.articleFallback} />
                      )}
                      {unread && (
                        <span className={styles.unreadPill}>
                          {isVi ? "Mới" : "New"}
                        </span>
                      )}
                    </div>
                    <div className={styles.articleBody}>
                      <div className={styles.articleMeta}>
                        <span className={styles.articleCat}>
                          {item.pinned && <Pin size={10} aria-hidden="true" />}
                          {catLabel}
                        </span>
                        <span className={styles.articleTime}>
                          <Clock3 size={10} aria-hidden="true" />
                          {item.time}
                        </span>
                      </div>
                      <h3 className={styles.articleTitle}>{localized.title}</h3>
                      <p className={styles.articleExcerpt}>{localized.body}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* HyperDes Partner Tools Strip */}
            <div className={styles.ecosystemBlock}>
              <div className={styles.ecosystemHead}>
                <span className={styles.ecosystemLabel}>
                  {isVi ? "Hệ sinh thái công cụ miễn phí · HyperDes" : "Free Design Tools · HyperDes"}
                </span>
                <a
                  href={isVi ? `${HYPERDES_ORIGIN}/tools/` : `${HYPERDES_ORIGIN}/en/tools/`}
                  target="_blank"
                  rel="noopener"
                  className={styles.ecosystemLink}
                >
                  <span>{isVi ? "Tất cả công cụ" : "All tools"}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              </div>

              <div className={styles.toolsGrid}>
                {HYPERDES_PROMO_SLIDES.map((slide) => (
                  <a
                    key={slide.id}
                    href={isVi ? slide.hrefVi : slide.hrefEn}
                    target="_blank"
                    rel="noopener"
                    className={styles.toolCard}
                  >
                    <div className={styles.toolThumb}>
                      <Image
                        src={slide.banner}
                        alt={isVi ? slide.titleVi : slide.titleEn}
                        fill
                        unoptimized
                        sizes="(max-width: 960px) 92vw, 30vw"
                        className={styles.toolImg}
                      />
                    </div>
                    <div className={styles.toolCopy}>
                      <div className={styles.toolTitleRow}>
                        <strong>{isVi ? slide.titleVi : slide.titleEn}</strong>
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </div>
                      <p>{isVi ? slide.descVi : slide.descEn}</p>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.footerWrap}>
            <LegalFooter initialLegal={initialLegal} />
          </div>
        </div>
      </section>

      {/* Monochrome Editorial Article & Launch Promo Reader Dialog */}
      {portalTarget &&
        createPortal(
          <dialog
            ref={dialogRef}
            className={styles.dialog}
            aria-labelledby="editorial-article-title"
            onCancel={(event) => {
              event.preventDefault();
              closeArticle();
            }}
            onClick={(event) => {
              if (event.target === dialogRef.current) closeArticle();
            }}
          >
            {dialogItem && dialogLocalized && (
              <div className={styles.dialogCard}>
                <div className={styles.dialogTop}>
                  <span className={styles.dialogTag}>
                    {localizedCategoryLabel(dialogItem.category, dialogItem.tone, locale)}
                    {" · "}
                    {dialogItem.time}
                  </span>
                  <button
                    type="button"
                    className={styles.dialogClose}
                    onClick={closeArticle}
                    aria-label={t.home.closeNotice}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                {UPDATE_BANNERS[dialogItem.id] && (
                  <div className={styles.dialogBanner}>
                    <Image
                      src={UPDATE_BANNERS[dialogItem.id]}
                      alt=""
                      fill
                      sizes="560px"
                      className={styles.dialogBannerImg}
                    />
                  </div>
                )}

                <h3 id="editorial-article-title" className={styles.dialogTitle}>
                  {dialogLocalized.title}
                </h3>
                <p className={styles.dialogBody}>{dialogLocalized.body}</p>

                {dialogIsLaunchPromo ? (
                  <div className={styles.dialogPromoBox}>
                    {promoLoading && !promoStatus ? (
                      <span className={styles.promoStatusLine}>
                        <LoaderCircle size={14} className={styles.spin} aria-hidden="true" />
                        {isVi ? "Đang kiểm tra trạng thái..." : "Checking eligibility..."}
                      </span>
                    ) : promoJustClaimed || promoStatus?.claimed ? (
                      <span className={styles.promoStatusLine}>
                        <CheckCircle2 size={15} aria-hidden="true" />
                        {isVi
                          ? `Đã nhận +${LAUNCH_PROMO_COINS} Coin sự kiện ra mắt.`
                          : `+${LAUNCH_PROMO_COINS} launch coins claimed.`}
                      </span>
                    ) : !promoStatus?.authenticated ? (
                      <button
                        type="button"
                        className={styles.blackCtaSmall}
                        onClick={() => {
                          closeArticle();
                          openAuth("register");
                        }}
                      >
                        <LogIn size={14} aria-hidden="true" />
                        <span>
                          {isVi
                            ? `Đăng ký nhận +${LAUNCH_PROMO_COINS} Coin`
                            : `Sign up for +${LAUNCH_PROMO_COINS} Coins`}
                        </span>
                      </button>
                    ) : promoStatus.eligible ? (
                      <button
                        type="button"
                        className={styles.blackCtaSmall}
                        disabled={promoClaiming}
                        onClick={() => void handleClaimLaunchCoins()}
                      >
                        <Gift size={14} aria-hidden="true" />
                        <span>
                          {isVi
                            ? `Nhận ngay +${LAUNCH_PROMO_COINS} Coin`
                            : `Claim +${LAUNCH_PROMO_COINS} Coins`}
                        </span>
                      </button>
                    ) : (
                      <span className={styles.promoStatusLine}>
                        {isVi
                          ? "Ưu đãi áp dụng cho tài khoản đăng ký mới trong thời gian sự kiện."
                          : "Available for newly registered accounts during the launch window."}
                      </span>
                    )}
                    {promoError && <p className={styles.promoError}>{promoError}</p>}
                  </div>
                ) : (
                  dialogItem.url && (
                    <div className={styles.dialogFoot}>
                      <Link
                        href={dialogItem.url}
                        className={styles.blackCtaSmall}
                        onClick={closeArticle}
                      >
                        <span>{t.home.openStudio}</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  )
                )}
              </div>
            )}
          </dialog>,
          portalTarget,
        )}
    </>
  );
}
