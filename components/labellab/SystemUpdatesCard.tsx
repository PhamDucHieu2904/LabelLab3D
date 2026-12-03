"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowRight,
  Box,
  Bug,
  CalendarRange,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Crown,
  Gift,
  Info,
  LoaderCircle,
  LogIn,
  Megaphone,
  Pin,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import {
  localizeAnnouncement,
  localizedCategoryLabel,
  OPEN_ANNOUNCEMENT_EVENT,
  type PublicAnnouncement,
} from "@/lib/client/announcements";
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
import { useLocale } from "./LocaleProvider";
import styles from "./SystemUpdatesCard.module.css";

type StageTheme = "launch" | "bounty" | "vip" | "ui" | "cad" | "pink" | "blue" | "mint";

function resolveStageTheme(item: PublicAnnouncement): StageTheme {
  if (item.id === LAUNCH_PROMO_ANNOUNCEMENT_ID || item.url === "/#launch-promo") return "launch";
  if (item.id === BUG_BOUNTY_ANNOUNCEMENT_ID) return "bounty";
  if (item.id === VIP_CUSTOM_MODEL_ANNOUNCEMENT_ID) return "vip";
  if (item.id === UI_WEB_OPTIMIZATION_ANNOUNCEMENT_ID) return "ui";
  if (item.id === "release-cad-boxes") return "cad";
  return item.tone;
}

const THEME_ICONS: Record<StageTheme, typeof Gift> = {
  launch: Gift,
  bounty: Bug,
  vip: Crown,
  ui: Zap,
  cad: Box,
  pink: Gift,
  blue: Megaphone,
  mint: Sparkles,
};

const STAGE_BANNERS: Partial<Record<StageTheme, string>> = {
  launch: "/home/updates/launch-event.webp",
  bounty: "/home/updates/bug-bounty.webp",
  vip: "/home/updates/vip-custom-3d.webp",
  ui: "/home/updates/ui-web-optimization.webp",
  cad: "/home/updates/cad-boxes.webp",
};

function AnnouncementIcon({
  theme,
  size,
}: {
  theme: StageTheme;
  size: number;
}) {
  const Icon = THEME_ICONS[theme] ?? Sparkles;
  return <Icon size={size} aria-hidden="true" />;
}

function resolveStageCopy(
  item: PublicAnnouncement,
  theme: StageTheme,
  localized: ReturnType<typeof localizeAnnouncement>,
  isVi: boolean,
) {
  switch (theme) {
    case "launch":
      return {
        kicker: isVi ? "Quà ra mắt · 27/11 – 04/12" : "Official Launch Gift · Nov 27 – Dec 4",
        headline: isVi
          ? `Nhận ngay +${LAUNCH_PROMO_COINS} Coin`
          : `Claim +${LAUNCH_PROMO_COINS} Free Coins`,
        caption: isVi
          ? "Tặng 1 lần cho tài khoản đăng ký mới — Render 8K & xuất Dieline 1:1 mm."
          : "1× welcome gift for new accounts — 8K renders & 1:1 mm CAD dielines.",
      };
    case "bounty":
      return {
        kicker: isVi ? "Thưởng tìm lỗi · Bug Bounty" : "Bug Bounty Reward",
        headline: isVi ? "Báo bug nhận +1.000 Xu" : "Report a Bug · Get 1,000 Coins",
        caption: isVi
          ? "Gửi lỗi trực tiếp cho Admin qua khung Góp ý để nhận thưởng ngay."
          : "Spot an issue? Send it to Admin via Feedback and earn 1,000 bonus coins.",
      };
    case "vip":
      return {
        kicker: isVi ? "Đặc quyền thành viên VIP" : "VIP Member Perk",
        headline: isVi ? "Yêu cầu vẽ mô hình 3D riêng" : "Request Custom 3D Models",
        caption: isVi
          ? "Gửi chai, lon, hộp bạn hay dùng — Admin dựng chuẩn 3D cho riêng bạn."
          : "Need a specific bottle, can, or box? Admin builds your frequent 3D models.",
      };
    case "ui":
      return {
        kicker: isVi ? "Hệ thống · UI & Tốc độ" : "System · UI & Speed",
        headline: isVi ? "Cập nhật giao diện, tối ưu web" : "UI Refresh & Speed Boost",
        caption: isVi
          ? "Bố cục mới gọn đẹp, bộ lọc kho Mockup nhanh và tối ưu toàn bộ ảnh WebP."
          : "Cleaner homepage layout, instant Mockup search filters & fast WebP visuals.",
      };
    case "cad":
      return {
        kicker: isVi ? "Tính năng mới · CAD 1:1 mm" : "New Feature · 1:1 mm CAD",
        headline: isVi ? "Thùng FEFCO & Vách tổ ong" : "FEFCO Boxes & Honeycomb",
        caption: isVi
          ? "Tự động xếp sản phẩm và xuất khuôn bế SVG, DXF, PDF chuẩn milimét."
          : "Auto-pack cans/bottles inside parametric cartons with 1:1 SVG/DXF/PDF.",
      };
    default:
      return {
        kicker: localizedCategoryLabel(item.category, item.tone, isVi ? "vi" : "en"),
        headline: localized.title,
        caption: localized.body,
      };
  }
}

interface SystemUpdatesCardProps {
  announcements: readonly PublicAnnouncement[];
  hydrated?: boolean;
  unreadCount: number;
  isUnread: (item: PublicAnnouncement) => boolean;
  onMarkRead: (item: PublicAnnouncement) => void;
  onMarkAllRead: (items: readonly PublicAnnouncement[]) => void;
}

export default function SystemUpdatesCard({
  announcements,
  hydrated = true,
  unreadCount,
  isUnread,
  onMarkRead,
  onMarkAllRead,
}: SystemUpdatesCardProps) {
  const { locale, t } = useLocale();
  const isVi = locale === "vi";
  const openAuth = useAuthDialog();
  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  const featuredItem =
    (selectedId ? announcements.find((item) => item.id === selectedId) : undefined) ??
    announcements[0] ??
    null;

  const dialogIndex = dialogItemId ? announcements.findIndex((item) => item.id === dialogItemId) : -1;
  const dialogItem = dialogIndex >= 0 ? announcements[dialogIndex] : null;
  const dialogIsLaunchPromo = Boolean(
    dialogItem &&
      (dialogItem.id === LAUNCH_PROMO_ANNOUNCEMENT_ID || dialogItem.url === "/#launch-promo"),
  );

  const featuredTheme: StageTheme = featuredItem ? resolveStageTheme(featuredItem) : "pink";
  const featuredIsLaunchPromo = featuredTheme === "launch";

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
      // Keep banner interactive if network fails transiently.
    } finally {
      setPromoLoading(false);
    }
  }, []);

  const selectNotice = (item: PublicAnnouncement) => {
    onMarkRead(item);
    setSelectedId(item.id);
    setPromoError("");
  };

  const openDetailDialog = (item: PublicAnnouncement) => {
    onMarkRead(item);
    setSelectedId(item.id);
    setPromoError("");
    setPromoJustClaimed(false);
    setDialogItemId(item.id);
  };

  const closeModal = () => {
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
    if (!featuredIsLaunchPromo && !dialogIsLaunchPromo) return;
    const frame = requestAnimationFrame(() => {
      void loadPromoStatus();
    });
    const onAccountChanged = () => {
      void loadPromoStatus();
    };
    window.addEventListener("labellab-account-changed", onAccountChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("labellab-account-changed", onAccountChanged);
    };
  }, [featuredIsLaunchPromo, dialogIsLaunchPromo, loadPromoStatus]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      if (!detail?.id) return;
      const found = announcements.find((item) => item.id === detail.id);
      if (found) {
        onMarkRead(found);
        setSelectedId(found.id);
        setDialogItemId(found.id);
      }
    };
    window.addEventListener(OPEN_ANNOUNCEMENT_EVENT, handler);
    return () => window.removeEventListener(OPEN_ANNOUNCEMENT_EVENT, handler);
  }, [announcements, onMarkRead]);

  const mapPromoError = (code: string | undefined): string => {
    switch (code) {
      case "LOGIN_REQUIRED":
        return isVi
          ? "Vui lòng đăng nhập tài khoản để nhận thưởng."
          : "Please sign in to claim your bonus.";
      case "PROMO_ALREADY_CLAIMED":
        return isVi
          ? "Tài khoản này đã nhận thưởng +100 Coin sự kiện ra mắt rồi."
          : "This account has already claimed the +100 launch bonus.";
      case "PROMO_ALREADY_CLAIMED_EMAIL":
        return isVi
          ? "Địa chỉ email tương ứng đã nhận ưu đãi sự kiện ra mắt trước đó (giới hạn 1 lần duy nhất)."
          : "This email address has already claimed the launch event bonus (strictly one per person).";
      case "NOT_ELIGIBLE_REGISTRATION_DATE":
        return isVi
          ? "Ưu đãi chỉ áp dụng cho tài khoản đăng ký mới từ 27/11/2026 đến hết 04/12/2026."
          : "This offer applies only to new accounts registered from Nov 27 to Dec 4, 2026.";
      case "EMAIL_NOT_VERIFIED":
        return isVi
          ? "Tài khoản cần xác minh email trước khi nhận thưởng."
          : "Please verify your email address before claiming.";
      case "PROMO_NOT_STARTED":
        return isVi
          ? "Sự kiện bắt đầu từ 00:00 ngày 27/11/2026 (GMT+7)."
          : "The launch event starts on Nov 27, 2026 (00:00 GMT+7).";
      case "PROMO_EXPIRED":
        return isVi
          ? "Chương trình ưu đãi ra mắt đã kết thúc sau ngày 04/12/2026."
          : "The launch event ended after Dec 4, 2026.";
      case "PROMO_IP_LIMIT":
        return isVi
          ? "Mạng/IP hiện tại đã đạt giới hạn tối đa lượt nhận ưu đãi sự kiện."
          : "This network has reached the maximum claim limit for this launch event.";
      default:
        return isVi
          ? "Không thể nhận thưởng lúc này. Vui lòng thử lại sau."
          : "Could not claim bonus right now. Please try again.";
    }
  };

  const handleClaimLaunchCoins = async () => {
    if (promoClaiming) return;
    if (featuredItem && featuredIsLaunchPromo) {
      onMarkRead(featuredItem);
    }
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
        closeModal();
        openAuth("register");
        return;
      }

      if (!response.ok || !payload?.ok) {
        setPromoError(mapPromoError(payload?.error));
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
      setPromoError(mapPromoError(undefined));
    } finally {
      setPromoClaiming(false);
    }
  };

  const featuredLocalized = featuredItem ? localizeAnnouncement(featuredItem, locale) : null;
  const featuredCopy =
    featuredItem && featuredLocalized
      ? resolveStageCopy(featuredItem, featuredTheme, featuredLocalized, isVi)
      : null;

  const dialogLocalized = dialogItem ? localizeAnnouncement(dialogItem, locale) : null;
  const dialogTheme: StageTheme = dialogItem ? resolveStageTheme(dialogItem) : "mint";
  const stageBannerSrc = STAGE_BANNERS[featuredTheme] ?? null;

  const renderInlineStageActions = () => {
    if (!featuredItem || !featuredLocalized) return null;

    if (featuredIsLaunchPromo) {
      if (promoLoading && !promoStatus) {
        return (
          <div className={styles.stageActionRow}>
            <span className={styles.stageStatusPill}>
              <LoaderCircle size={13} className={styles.spinIcon} aria-hidden="true" />
              {isVi ? "Đang kiểm tra…" : "Checking…"}
            </span>
          </div>
        );
      }

      if (promoJustClaimed || promoStatus?.claimed) {
        return (
          <div className={styles.stageActionRow}>
            <span className={`${styles.stageStatusPill} ${styles.stageStatusSuccess}`} role="status">
              <CheckCircle2 size={14} aria-hidden="true" />
              {isVi ? `Đã nhận +${LAUNCH_PROMO_COINS} Coin` : `+${LAUNCH_PROMO_COINS} Coins Claimed`}
            </span>
            <Link
              href="/studio#workspace"
              className={styles.stageGhostAction}
              onClick={() => onMarkRead(featuredItem)}
            >
              <span>{isVi ? "Mở Studio" : "Open Studio"}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        );
      }

      if (!promoStatus || !promoStatus.authenticated) {
        if (promoStatus?.windowState === "ended" || promoStatus?.windowState === "upcoming") {
          return (
            <div className={styles.stageActionRow}>
              <button
                type="button"
                className={styles.stageGhostAction}
                onClick={() => openDetailDialog(featuredItem)}
              >
                <Info size={13} aria-hidden="true" />
                <span>{isVi ? "Xem chi tiết" : "View details"}</span>
              </button>
            </div>
          );
        }
        return (
          <div className={styles.stageActionRow}>
            <button
              type="button"
              className={`${styles.stagePrimaryBtn} home-sheen`}
              onClick={() => {
                onMarkRead(featuredItem);
                openAuth("register");
              }}
            >
              <Gift size={14} aria-hidden="true" />
              <span>{isVi ? `Nhận ngay +${LAUNCH_PROMO_COINS} Coin` : `Claim +${LAUNCH_PROMO_COINS} Coins`}</span>
            </button>
            <button
              type="button"
              className={styles.stageGhostAction}
              onClick={() => {
                onMarkRead(featuredItem);
                openAuth("login");
              }}
            >
              <LogIn size={13} aria-hidden="true" />
              <span>{isVi ? "Đăng nhập" : "Log in"}</span>
            </button>
          </div>
        );
      }

      if (promoStatus.eligible) {
        return (
          <div className={styles.stageActionWrap}>
            <div className={styles.stageActionRow}>
              <button
                type="button"
                className={`${styles.stagePrimaryBtn} home-sheen`}
                disabled={promoClaiming}
                onClick={() => void handleClaimLaunchCoins()}
              >
                {promoClaiming ? (
                  <LoaderCircle size={14} className={styles.spinIcon} aria-hidden="true" />
                ) : (
                  <Gift size={14} aria-hidden="true" />
                )}
                <span>
                  {promoClaiming
                    ? isVi
                      ? "Đang nhận…"
                      : "Claiming…"
                    : isVi
                      ? `Nhận ngay +${LAUNCH_PROMO_COINS} Coin`
                      : `Claim +${LAUNCH_PROMO_COINS} Coins`}
                </span>
              </button>
              <button
                type="button"
                className={styles.stageGhostAction}
                onClick={() => openDetailDialog(featuredItem)}
              >
                <span>{isVi ? "Thể lệ" : "Rules"}</span>
              </button>
            </div>
            {promoError && (
              <span className={styles.stageInlineError} role="alert">
                {promoError}
              </span>
            )}
          </div>
        );
      }

      return (
        <div className={styles.stageActionRow}>
          <span className={styles.stageStatusPill} title={mapPromoError(promoStatus.reason)}>
            <AlertCircle size={13} aria-hidden="true" />
            <span>
              {promoStatus.reason === "NOT_ELIGIBLE_REGISTRATION_DATE"
                ? isVi
                  ? "Dành cho tài khoản mới 27/11–04/12"
                  : "New accounts Nov 27 – Dec 4 only"
                : isVi
                  ? "Xem điều kiện nhận quà"
                  : "See eligibility details"}
            </span>
          </span>
          <button
            type="button"
            className={styles.stageGhostAction}
            onClick={() => openDetailDialog(featuredItem)}
          >
            <span>{isVi ? "Chi tiết" : "Details"}</span>
          </button>
        </div>
      );
    }

    return null;
  };

  const inlineStageActions = renderInlineStageActions();

  return (
    <article className={`home-card home-notices-card ${styles.card}`} id="home-updates">
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <h2>{t.home.updatesHeading}</h2>
          {unreadCount > 0 ? (
            <span className={styles.unreadBadge} aria-label={`${unreadCount} ${t.home.unreadLabel}`}>
              {unreadCount}
            </span>
          ) : hydrated && announcements.length > 0 ? (
            <span
              className={styles.allReadBadge}
              title={isVi ? "Bạn đã xem hết thông báo mới" : "You're all caught up"}
              aria-label={isVi ? "Đã đọc hết thông báo" : "All notifications read"}
            >
              <CheckCheck size={13} aria-hidden="true" />
            </span>
          ) : null}
        </div>

        <div className={styles.headerActions}>
          {unreadCount > 0 ? (
            <button
              type="button"
              className={styles.markAllBtn}
              onClick={() => onMarkAllRead(announcements)}
            >
              <CheckCheck size={14} aria-hidden="true" />
              <span>{t.home.markAllRead}</span>
            </button>
          ) : (
            <Link className={styles.studioLink} href="/studio#workspace">
              <span>{t.home.openStudio}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {announcements.length > 0 && featuredItem && featuredCopy ? (
        <div className={styles.splitBody}>
          {/* Left Panel (~57%): Full-Bleed Visual Banner + Direct Inline Action */}
          <section
            className={`${styles.stage} ${styles[`stage_${featuredTheme}`]} ${stageBannerSrc ? styles.stageHasBanner : ""}`}
            aria-label={featuredCopy.headline}
          >
            {stageBannerSrc && (
              <>
                <Image
                  key={stageBannerSrc}
                  src={stageBannerSrc}
                  alt=""
                  fill
                  priority={featuredTheme === "launch"}
                  sizes="(max-width: 860px) 92vw, 480px"
                  className={styles.stageBannerImg}
                />
                <div className={styles.stageBannerScrim} aria-hidden="true" />
              </>
            )}

            <div className={styles.stageTop}>
              <span className={styles.stageKicker}>
                {featuredItem.pinned && <Pin size={10} aria-hidden="true" />}
                <span>{featuredCopy.kicker}</span>
              </span>
              <button
                type="button"
                className={styles.stageInfoBtn}
                onClick={() => openDetailDialog(featuredItem)}
                title={isVi ? "Xem chi tiết thông báo" : "Read full announcement"}
                aria-label={isVi ? "Xem chi tiết thông báo" : "Read full announcement"}
              >
                <Info size={14} aria-hidden="true" />
              </button>
            </div>

            <div className={stageBannerSrc ? styles.stageMiddleBanner : styles.stageMiddle}>
              <div className={styles.stageCopy}>
                <h3 className={styles.stageHeadline}>{featuredCopy.headline}</h3>
                <p className={styles.stageCaption}>{featuredCopy.caption}</p>
              </div>
              {!stageBannerSrc && (
                <div className={styles.artGeneric} aria-hidden="true">
                  <div className={styles.artGenericOrb}>
                    <AnnouncementIcon theme={featuredTheme} size={34} />
                  </div>
                </div>
              )}
            </div>

            {inlineStageActions && <div className={styles.stageBottom}>{inlineStageActions}</div>}
          </section>

          {/* Right Panel (~43%): Clean Compact Notification Rail */}
          <div className={styles.rail} role="list" aria-label={t.home.updatesHeading}>
            {announcements.map((item) => {
              const rowTheme = resolveStageTheme(item);
              const unread = isUnread(item);
              const selected = featuredItem.id === item.id;
              const localized = localizeAnnouncement(item, locale);
              const catLabel = localizedCategoryLabel(item.category, item.tone, locale);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  aria-current={selected ? "true" : undefined}
                  className={`${styles.railRow} ${selected ? styles.railRowActive : ""} ${
                    unread ? styles.railRowUnread : styles.railRowRead
                  }`}
                  onClick={() => selectNotice(item)}
                >
                  <span className={`${styles.iconBox} ${styles[item.tone]}`}>
                    <AnnouncementIcon theme={rowTheme} size={16} />
                  </span>
                  <span className={styles.railCopy}>
                    <strong className={styles.railTitle}>{localized.title}</strong>
                    <span className={styles.railMeta}>
                      <span className={`${styles.catTag} ${styles[`tag_${item.tone}`]}`}>
                        {item.pinned && <Pin size={9} aria-hidden="true" />}
                        {catLabel}
                      </span>
                      <small className={styles.time}>
                        <Clock3 size={10} aria-hidden="true" />
                        {item.time}
                      </small>
                    </span>
                  </span>
                  <span className={styles.rowEnd}>
                    {unread ? (
                      <span className={styles.unreadDot} aria-label={t.home.unreadLabel} />
                    ) : selected ? (
                      <ChevronRight size={14} className={styles.chevronActive} aria-hidden="true" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className={styles.empty}>{t.home.noAnnouncements}</p>
      )}

      {/* Accessible Full Announcement Detail Dialog (opened via Info / Details / Rules) */}
      {portalTarget &&
        createPortal(
          <dialog
            ref={dialogRef}
            className={`${styles.dialog} ${dialogIsLaunchPromo ? styles.dialogLaunch : ""}`}
            aria-labelledby="announcement-dialog-title"
            onCancel={(event) => {
              event.preventDefault();
              closeModal();
            }}
            onClick={(event) => {
              if (event.target === dialogRef.current) closeModal();
            }}
          >
            {dialogItem && dialogLocalized && dialogIsLaunchPromo ? (
              <div>
                <div className={styles.launchBannerHero}>
                  <div className={styles.launchBannerTop}>
                    <span className={styles.launchKicker}>
                      <Gift size={13} aria-hidden="true" />
                      <span>{isVi ? "Chào mừng ra mắt HyperMockup" : "HyperMockup Launch Event"}</span>
                    </span>
                    <button
                      type="button"
                      className={styles.launchCloseBtn}
                      onClick={closeModal}
                      aria-label={t.home.closeNotice}
                    >
                      <X size={17} aria-hidden="true" />
                    </button>
                  </div>

                  <div className={styles.launchHeroMain}>
                    <div className={styles.launchHeroCopy}>
                      <h3 id="announcement-dialog-title">
                        {isVi
                          ? `Quà chào mừng ra mắt +${LAUNCH_PROMO_COINS} Coin!`
                          : `Official Launch Gift: +${LAUNCH_PROMO_COINS} Free Coins!`}
                      </h3>
                      <p>
                        {isVi
                          ? "Tặng ngay 100 Coin để thoải mái Render ảnh 3D, xuất khuôn Dieline 1:1 mm và tạo Link chia sẻ 3D."
                          : "Claim 100 free coins to render 3D mockups, export 1:1 mm dielines, and share interactive 3D links."}
                      </p>
                    </div>
                    <div className={styles.launchCoinBadge} aria-hidden="true">
                      <Image src="/branding/hypermockup-coin.svg" alt="" width={46} height={46} />
                      <strong>+{LAUNCH_PROMO_COINS}</strong>
                    </div>
                  </div>
                </div>

                <div className={styles.launchBannerBody}>
                  <ul className={styles.launchRules}>
                    <li>
                      <CalendarRange size={16} aria-hidden="true" />
                      <span>
                        {isVi ? (
                          <>
                            <strong>Thời gian áp dụng:</strong> Từ <strong>27/11/2026</strong> đến hết ngày{" "}
                            <strong>04/12/2026</strong> (GMT+7).
                          </>
                        ) : (
                          <>
                            <strong>Event window:</strong> <strong>Nov 27, 2026</strong> through{" "}
                            <strong>Dec 4, 2026</strong> (23:59 GMT+7).
                          </>
                        )}
                      </span>
                    </li>
                    <li>
                      <UserPlus size={16} aria-hidden="true" />
                      <span>
                        {isVi ? (
                          <>
                            <strong>Đối tượng:</strong> Bất kỳ ai <strong>đăng ký tài khoản mới</strong> trong thời gian diễn ra sự kiện.
                          </>
                        ) : (
                          <>
                            <strong>Eligibility:</strong> Everyone who <strong>registers a new account</strong> during the launch window.
                          </>
                        )}
                      </span>
                    </li>
                    <li>
                      <ShieldCheck size={16} aria-hidden="true" />
                      <span>
                        {isVi ? (
                          <>
                            <strong>Giới hạn:</strong> Mỗi tài khoản chỉ được nhận ưu đãi <strong>1 lần duy nhất</strong> (xác thực trực tiếp trên máy chủ).
                          </>
                        ) : (
                          <>
                            <strong>Limit:</strong> Strictly <strong>1 claim per account</strong> (enforced server-side).
                          </>
                        )}
                      </span>
                    </li>
                  </ul>

                  <div className={styles.launchActionArea}>
                    {promoLoading && !promoStatus ? (
                      <div className={`${styles.launchStatusBox} ${styles.launchStatusInfo}`}>
                        <LoaderCircle size={16} className={styles.spinIcon} aria-hidden="true" />
                        <span>
                          {isVi ? "Đang kiểm tra trạng thái nhận thưởng…" : "Checking eligibility…"}
                        </span>
                      </div>
                    ) : promoJustClaimed || promoStatus?.claimed ? (
                      <>
                        <div className={`${styles.launchStatusBox} ${styles.launchStatusSuccess}`} role="status">
                          <CheckCircle2 size={18} aria-hidden="true" />
                          <span>
                            {promoJustClaimed
                              ? isVi
                                ? `Chúc mừng! Đã cộng thành công +${LAUNCH_PROMO_COINS} Coin vào ví của bạn.`
                                : `Success! +${LAUNCH_PROMO_COINS} coins have been added to your wallet.`
                              : isVi
                                ? `Tài khoản của bạn đã nhận thưởng +${LAUNCH_PROMO_COINS} Coin sự kiện ra mắt.`
                                : `You have already claimed your +${LAUNCH_PROMO_COINS} launch bonus coins.`}
                          </span>
                        </div>
                        <Link
                          className={`${styles.launchClaimBtn} home-sheen`}
                          href="/studio#workspace"
                          onClick={closeModal}
                        >
                          <span>{isVi ? "Mở Mockup Studio ngay" : "Open Mockup Studio"}</span>
                          <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                      </>
                    ) : !promoStatus || !promoStatus.authenticated ? (
                      promoStatus?.windowState === "ended" ? (
                        <div className={`${styles.launchStatusBox} ${styles.launchStatusInfo}`}>
                          <AlertCircle size={17} aria-hidden="true" />
                          <span>{mapPromoError("PROMO_EXPIRED")}</span>
                        </div>
                      ) : promoStatus?.windowState === "upcoming" ? (
                        <div className={`${styles.launchStatusBox} ${styles.launchStatusInfo}`}>
                          <Clock3 size={17} aria-hidden="true" />
                          <span>{mapPromoError("PROMO_NOT_STARTED")}</span>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={`${styles.launchClaimBtn} home-sheen`}
                            onClick={() => {
                              closeModal();
                              openAuth("register");
                            }}
                          >
                            <UserPlus size={16} aria-hidden="true" />
                            <span>
                              {isVi
                                ? `Đăng ký tài khoản để nhận ${LAUNCH_PROMO_COINS} Coin`
                                : `Create account to claim ${LAUNCH_PROMO_COINS} Coins`}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={styles.launchSecondaryBtn}
                            onClick={() => {
                              closeModal();
                              openAuth("login");
                            }}
                          >
                            <LogIn size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} aria-hidden="true" />
                            {isVi ? "Đã đăng ký trong đợt sự kiện? Đăng nhập để nhận" : "Already signed up during launch? Log in to claim"}
                          </button>
                        </>
                      )
                    ) : promoStatus.eligible ? (
                      <button
                        type="button"
                        className={`${styles.launchClaimBtn} home-sheen`}
                        disabled={promoClaiming}
                        onClick={() => void handleClaimLaunchCoins()}
                      >
                        {promoClaiming ? (
                          <LoaderCircle size={17} className={styles.spinIcon} aria-hidden="true" />
                        ) : (
                          <Gift size={17} aria-hidden="true" />
                        )}
                        <span>
                          {promoClaiming
                            ? isVi
                              ? "Đang cộng Coin vào ví…"
                              : "Crediting coins…"
                            : isVi
                              ? `Nhận ngay +${LAUNCH_PROMO_COINS} Coin`
                              : `Claim +${LAUNCH_PROMO_COINS} Coins Now`}
                        </span>
                      </button>
                    ) : (
                      <div className={`${styles.launchStatusBox} ${styles.launchStatusInfo}`}>
                        <AlertCircle size={17} aria-hidden="true" />
                        <span>{mapPromoError(promoStatus.reason)}</span>
                      </div>
                    )}

                    {promoError && (
                      <div className={`${styles.launchStatusBox} ${styles.launchStatusError}`} role="alert">
                        <AlertCircle size={17} aria-hidden="true" />
                        <span>{promoError}</span>
                      </div>
                    )}
                  </div>

                  <div className={styles.dialogFooter}>
                    <div className={styles.navBtns}>
                      {announcements.length > 1 && (
                        <>
                          <button
                            type="button"
                            className={styles.navBtn}
                            disabled={dialogIndex <= 0}
                            onClick={() => {
                              if (dialogIndex > 0) openDetailDialog(announcements[dialogIndex - 1]);
                            }}
                            aria-label={t.home.prevNotice}
                          >
                            <ChevronLeft size={16} aria-hidden="true" />
                          </button>
                          <span className={styles.navCount}>
                            {dialogIndex + 1} / {announcements.length}
                          </span>
                          <button
                            type="button"
                            className={styles.navBtn}
                            disabled={dialogIndex >= announcements.length - 1}
                            onClick={() => {
                              if (dialogIndex < announcements.length - 1) openDetailDialog(announcements[dialogIndex + 1]);
                            }}
                            aria-label={t.home.nextNotice}
                          >
                            <ChevronRight size={16} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                    <button type="button" className={styles.ghostBtn} onClick={closeModal}>
                      {t.home.closeNotice}
                    </button>
                  </div>
                </div>
              </div>
            ) : dialogItem && dialogLocalized ? (
              <div className={styles.dialogInner}>
                <div className={styles.dialogHeader}>
                  <div className={styles.dialogBadgeRow}>
                    <span className={`${styles.dialogIcon} ${styles[dialogItem.tone]}`}>
                      <AnnouncementIcon theme={dialogTheme} size={18} />
                    </span>
                    <span className={`${styles.catTag} ${styles[`tag_${dialogItem.tone}`]}`}>
                      {dialogItem.pinned && <Pin size={11} aria-hidden="true" />}
                      {localizedCategoryLabel(dialogItem.category, dialogItem.tone, locale)}
                    </span>
                    <span className={styles.dialogDate}>
                      <Clock3 size={12} aria-hidden="true" />
                      {dialogItem.time}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.closeBtn}
                    onClick={closeModal}
                    aria-label={t.home.closeNotice}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <h3 id="announcement-dialog-title" className={styles.dialogTitle}>
                  {dialogLocalized.title}
                </h3>

                <p className={styles.dialogBody}>{dialogLocalized.body}</p>

                <div className={styles.dialogFooter}>
                  <div className={styles.navBtns}>
                    {announcements.length > 1 && (
                      <>
                        <button
                          type="button"
                          className={styles.navBtn}
                          disabled={dialogIndex <= 0}
                          onClick={() => {
                            if (dialogIndex > 0) openDetailDialog(announcements[dialogIndex - 1]);
                          }}
                          aria-label={t.home.prevNotice}
                        >
                          <ChevronLeft size={16} aria-hidden="true" />
                        </button>
                        <span className={styles.navCount}>
                          {dialogIndex + 1} / {announcements.length}
                        </span>
                        <button
                          type="button"
                          className={styles.navBtn}
                          disabled={dialogIndex >= announcements.length - 1}
                          onClick={() => {
                            if (dialogIndex < announcements.length - 1) openDetailDialog(announcements[dialogIndex + 1]);
                          }}
                          aria-label={t.home.nextNotice}
                        >
                          <ChevronRight size={16} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className={styles.dialogCtas}>
                    <button type="button" className={styles.ghostBtn} onClick={closeModal}>
                      {t.home.closeNotice}
                    </button>
                    {dialogLocalized.href.startsWith("/#") ? (
                      <a
                        className={`${styles.ctaBtn} home-sheen`}
                        href={dialogLocalized.href}
                        onClick={() => closeModal()}
                      >
                        <span>{dialogLocalized.ctaLabel ?? t.home.openStudio}</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </a>
                    ) : dialogLocalized.href.startsWith("/") ? (
                      <Link
                        className={`${styles.ctaBtn} home-sheen`}
                        href={dialogLocalized.href}
                        onClick={closeModal}
                      >
                        <span>{dialogLocalized.ctaLabel ?? t.home.openStudio}</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    ) : (
                      <a
                        className={`${styles.ctaBtn} home-sheen`}
                        href={dialogLocalized.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={closeModal}
                      >
                        <span>{dialogLocalized.ctaLabel ?? t.home.openStudio}</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </dialog>,
          portalTarget,
        )}
    </article>
  );
}
