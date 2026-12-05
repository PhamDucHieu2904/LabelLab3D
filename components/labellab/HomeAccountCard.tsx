"use client";

import Image from "next/image";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Coins,
  Download,
  Gift,
  ImageIcon,
  LogIn,
  MessageSquareReply,
  Plus,
  RotateCcw,
  Ruler,
  Send,
  ShieldCheck,
  UserPlus,
  UserRound,
} from "lucide-react";
import { numberLocale } from "@/lib/i18n/locale";
import type { UiMessages } from "@/lib/i18n/messages";
import type { CoinRegion } from "@/lib/payments/packages";
import type { UserNotificationItem } from "@/lib/server/notifications";
import { fetchAccountMeCached, fetchCheckInCached } from "@/lib/client/api-cache";
import { useAuthDialog } from "./AuthDialog";
import { useLocale } from "./LocaleProvider";
import styles from "./HomeAccountCard.module.css";

type WalletEntry = {
  id: string;
  amount: number;
  kind: string;
  reference?: string;
  balance: number;
  createdAt: string;
};

type AccountPayload = {
  user?: { name?: string; email?: string; avatarUrl?: string | null } | null;
};

type WalletPayload = {
  balance?: number;
  entries?: WalletEntry[];
};

type CheckinHistoryPayload = {
  history?: Array<{ day: string; coins: number }>;
  completedCount?: number;
};

type FeedbackCategory = "suggestion" | "bug" | "model_request";

export type HomeCheckInState = {
  enabled: boolean;
  claimed: boolean;
  schedule: number[];
  streak: number;
  nextDayIndex: number;
  todayReward: number;
};

type HomeAccountCardProps = {
  visitorRegion?: CoinRegion;
  onOpenTopup?: () => void;
  promoMultiplier?: number;
  checkIn: HomeCheckInState;
  checkinBusy: boolean;
  onClaimCheckIn: () => Promise<void> | void;
};

function entryLabel(entry: WalletEntry, pr: UiMessages["profile"]) {
  if (entry.kind === "welcome_bonus") return pr.entryWelcome;
  if (entry.kind === "promo_bonus") return pr.entryLaunchPromo;
  if (entry.kind === "event_gift") return pr.entryEventGift;
  if (entry.kind === "daily_checkin") return pr.entryCheckin;
  if (entry.kind === "purchase") return pr.entryPurchase;
  if (entry.kind === "admin_adjustment") return pr.entryAdmin;
  if (entry.kind === "refund") return pr.entryRefund;
  if (entry.kind === "render" || entry.kind === "reservation") {
    return entry.reference?.startsWith("dieline:") ? pr.entryDieline : pr.entryRender;
  }
  if (entry.kind === "reservation_release") {
    return entry.reference?.startsWith("dieline:") ? pr.entryDielineRefund : pr.entryRenderRefund;
  }
  return entry.amount >= 0 ? pr.entryReward : pr.entrySpend;
}

function relativeTime(value: string, pr: UiMessages["profile"]) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(1, Math.round((Date.now() - time) / 60000));
  if (minutes < 60) return pr.minutesAgo(minutes);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return pr.hoursAgo(hours);
  const days = Math.round(hours / 24);
  return pr.daysAgo(days);
}

function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HM";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatNotificationTime(iso: string, locale: "vi" | "en"): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  try {
    return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function HomeAccountCard({
  visitorRegion = "vietnam",
  onOpenTopup,
  promoMultiplier = 1,
  checkIn,
  checkinBusy,
  onClaimCheckIn,
}: HomeAccountCardProps) {
  const { locale, t } = useLocale();
  const pr = t.profile;
  const numLocale = numberLocale(locale);
  const openAuth = useAuthDialog();
  const { data: session, status } = useSession();

  const [exporting, setExporting] = useState(false);
  const [account, setAccount] = useState<{
    name: string;
    email: string;
    avatarUrl?: string | null;
    balance: number;
    entries: WalletEntry[];
    daysLoggedIn: number;
  } | null>(null);

  // Notifications state
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotices, setLoadingNotices] = useState(false);
  const [expandedNoticeId, setExpandedNoticeId] = useState<string | null>(null);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);

  // Feedback state
  const [category, setCategory] = useState<FeedbackCategory>("suggestion");
  const [message, setMessage] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  useEffect(() => {
    let active = true;
    const loadAccount = async () => {
      try {
        const accountPayload = (await fetchAccountMeCached<AccountPayload>()) ?? { user: null };
        if (!active) return;
        if (!accountPayload.user) {
          setAccount(null);
          return;
        }
        const [walletResponse, checkinResult] = await Promise.all([
          fetch("/api/account/wallet", { credentials: "same-origin", cache: "no-store" }),
          fetchCheckInCached<CheckinHistoryPayload>(),
        ]);
        if (!active) return;
        const wallet = walletResponse.ok ? ((await walletResponse.json()) as WalletPayload) : {};
        const checkins = checkinResult.ok && checkinResult.data ? checkinResult.data : {};
        setAccount({
          name: accountPayload.user.name || "",
          email: accountPayload.user.email || "",
          avatarUrl: accountPayload.user.avatarUrl ?? null,
          balance: Number(wallet.balance ?? 0),
          entries: wallet.entries ?? [],
          daysLoggedIn: Number(checkins.completedCount ?? checkins.history?.length ?? 0),
        });
      } catch {
        if (active) setAccount(null);
      }
    };
    const onChanged = () => {
      void loadAccount();
    };
    void loadAccount();
    window.addEventListener("labellab-account-changed", onChanged);
    return () => {
      active = false;
      window.removeEventListener("labellab-account-changed", onChanged);
    };
  }, []);

  const signedIn = Boolean(account) || status === "authenticated";
  const displayName =
    account?.name ||
    (signedIn ? session?.user?.name || session?.user?.email || pr.yourAccount : pr.guestAccount);
  const displaySubtitle =
    account?.email || (signedIn ? session?.user?.email || pr.signedIn : pr.guestSubtitle);
  const avatarUrl =
    account?.avatarUrl || (status === "authenticated" ? session?.user?.image || null : null);
  const recentActivity = account ? account.entries.slice(0, 4) : [];

  const loadNotifications = useCallback(async () => {
    if (!signedIn) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoadingNotices(true);
    try {
      const response = await fetch("/api/account/notifications", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        notifications?: UserNotificationItem[];
        unreadCount?: number;
      };
      setNotifications(data.notifications ?? []);
      setUnreadCount(Number(data.unreadCount ?? 0));
    } catch {
      // Keep UI usable on transient failure.
    } finally {
      setLoadingNotices(false);
    }
  }, [signedIn]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && detailsRef.current?.open) {
        detailsRef.current.open = false;
        setNoticesOpen(false);
        detailsRef.current.querySelector("summary")?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const el = detailsRef.current;
      if (el?.open && !el.contains(event.target as Node | null)) {
        el.open = false;
        setNoticesOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void loadNotifications();
    });
    const onChanged = () => {
      void loadNotifications();
    };
    window.addEventListener("labellab-account-changed", onChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("labellab-account-changed", onChanged);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  const markSingleRead = async (item: UserNotificationItem) => {
    setExpandedNoticeId((prev) => (prev === item.id ? null : item.id));
    if (item.readAt) return;
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, readAt: now } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await fetch("/api/account/notifications", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
    } catch {
      // Keep optimistic state.
    }
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    setUnreadCount(0);
    try {
      await fetch("/api/account/notifications", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
    } catch {
      // Keep optimistic state.
    }
  };

  async function downloadStatement() {
    if (exporting) return;
    setExporting(true);
    try {
      const response = await fetch(`/api/account/wallet/statement?lang=${locale}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) return;
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const today = new Date().toISOString().slice(0, 10);
      const fallbackName =
        locale === "vi"
          ? `hypermockup-sao-ke-coin-${today}.csv`
          : `hypermockup-coin-statement-${today}.csv`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = match?.[1] || fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignore transient failure.
    } finally {
      setExporting(false);
    }
  }

  const trimmedFeedback = message.trim();
  const canSubmitFeedback =
    signedIn && !feedbackBusy && cooldownLeft === 0 && trimmedFeedback.length >= 3;

  const feedbackCategories: { id: FeedbackCategory; label: string }[] = [
    { id: "suggestion", label: t.home.feedbackCatIdea },
    { id: "bug", label: t.home.feedbackCatBug },
    { id: "model_request", label: t.home.feedbackCatModel },
  ];

  async function handleFeedbackSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (feedbackBusy) return;
    if (!signedIn) {
      openAuth("login");
      return;
    }
    if (cooldownLeft > 0) {
      setFeedbackError(t.home.feedbackCooldown(cooldownLeft));
      return;
    }
    if (trimmedFeedback.length < 3) {
      setFeedbackError(t.home.feedbackTooShort);
      return;
    }
    setFeedbackBusy(true);
    setFeedbackError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          message: trimmedFeedback,
          pagePath: "/",
          locale,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        retryAfterSec?: number;
        cooldownSeconds?: number;
        limit?: number;
      } | null;

      if (response.status === 401 || payload?.error === "LOGIN_REQUIRED") {
        openAuth("login");
        return;
      }
      if (!response.ok || !payload?.ok) {
        if (payload?.error === "FEEDBACK_COOLDOWN") {
          const waitSec = Math.max(1, Number(payload.retryAfterSec ?? 120));
          setCooldownLeft(waitSec);
          setFeedbackError(t.home.feedbackCooldown(waitSec));
        } else if (payload?.error === "FEEDBACK_DAILY_LIMIT") {
          setFeedbackError(t.home.feedbackDailyLimit(Number(payload.limit ?? 10)));
        } else if (response.status === 429 || payload?.error === "AUTH_RATE_LIMIT") {
          setFeedbackError(t.home.feedbackRateLimit);
        } else if (payload?.error === "INVALID_INPUT") {
          setFeedbackError(t.home.feedbackInvalidInput);
        } else {
          setFeedbackError(t.home.feedbackFailed);
        }
        return;
      }
      setFeedbackSent(true);
      setMessage("");
      setFeedbackError("");
      setCooldownLeft(Number(payload.cooldownSeconds ?? 120));
    } catch {
      setFeedbackError(t.home.feedbackFailed);
    } finally {
      setFeedbackBusy(false);
    }
  }

  const baseDayCoins = checkIn.schedule[0] ?? 10;
  const weekItems = checkIn.schedule.slice(0, 7).map((coins, index) => {
    const isBonus = index === 6 || (coins > baseDayCoins && index > 0);
    return {
      day: t.home.dayLabel(index + 1),
      shortDay: `D${index + 1}`,
      coins,
      reward: isBonus ? `+${coins}` : `${coins}`,
      icon: isBonus ? ("gift" as const) : ("coin" as const),
    };
  });

  return (
    <aside
      className={`${styles.card} ${noticesOpen ? styles.cardElevated : ""}`}
      aria-label={t.home.rightColumnAria}
      data-scroll-passthrough="true"
    >
      {/* 1. Identity & Notification Bell */}
      <div className={styles.identityRow}>
        <div className={`${styles.avatar} ${!signedIn ? styles.avatarGuest : ""}`}>
          {avatarUrl ? (
            <Image src={avatarUrl} alt="" fill sizes="46px" unoptimized />
          ) : signedIn ? (
            <span>{initialsFrom(displayName)}</span>
          ) : (
            <UserRound size={20} strokeWidth={1.7} aria-hidden="true" />
          )}
        </div>

        <div className={styles.identityCopy}>
          <h2 className={styles.name}>{displayName}</h2>
          <p className={styles.email} title={displaySubtitle}>
            {displaySubtitle}
          </p>
        </div>

        <details
          ref={detailsRef}
          className={styles.notices}
          onToggle={(event) => {
            const isOpen = event.currentTarget.open;
            setNoticesOpen(isOpen);
            if (isOpen && signedIn) void loadNotifications();
          }}
        >
          <summary
            className={styles.bellBtn}
            aria-label={t.header.openNotifications}
            title={t.header.adminUpdates}
          >
            <Bell size={16} strokeWidth={1.8} aria-hidden="true" />
            {signedIn && unreadCount > 0 && (
              <span className={styles.bellBadge} aria-hidden="true">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </summary>

          <div
            className={styles.noticePopover}
            role="region"
            aria-label={t.header.notificationsRegion}
            data-scroll-passthrough="true"
          >
            <div className={styles.noticeHead}>
              <strong>{t.header.adminUpdates}</strong>
              {signedIn && unreadCount > 0 && (
                <button
                  type="button"
                  className={styles.markAllBtn}
                  onClick={() => void markAllRead()}
                >
                  <CheckCheck size={12} aria-hidden="true" />
                  <span>{t.home.markAllRead}</span>
                </button>
              )}
            </div>

            {!signedIn ? (
              <div className={styles.noticeGuest}>
                <p>{t.header.notificationsLoginPrompt}</p>
                <button
                  type="button"
                  className={styles.blackPillBtn}
                  onClick={() => {
                    if (detailsRef.current) detailsRef.current.open = false;
                    setNoticesOpen(false);
                    openAuth("login");
                  }}
                >
                  <LogIn size={13} aria-hidden="true" />
                  <span>{t.header.login}</span>
                </button>
              </div>
            ) : loadingNotices && notifications.length === 0 ? (
              <p className={styles.noticeEmpty}>{t.header.notificationsLoading}</p>
            ) : notifications.length > 0 ? (
              <ul className={styles.noticeList}>
                {notifications.map((notice) => {
                  const unread = !notice.readAt;
                  const expanded = expandedNoticeId === notice.id;
                  const isReply = notice.kind === "feedback_reply";
                  return (
                    <li key={notice.id}>
                      <button
                        type="button"
                        className={`${styles.noticeItem} ${unread ? styles.noticeItemUnread : ""}`}
                        onClick={() => void markSingleRead(notice)}
                        aria-expanded={expanded}
                      >
                        <span className={styles.noticeMeta}>
                          <span className={styles.noticeTag}>
                            {isReply ? (
                              <MessageSquareReply size={10} aria-hidden="true" />
                            ) : (
                              <ShieldCheck size={10} aria-hidden="true" />
                            )}
                            <span>
                              {isReply
                                ? t.header.notificationKindReply
                                : t.header.notificationKindAdmin}
                            </span>
                          </span>
                          <small>{formatNotificationTime(notice.createdAt, locale)}</small>
                        </span>
                        <span className={styles.noticeTitle}>
                          {unread && <span className={styles.noticeDot} aria-hidden="true" />}
                          <span>{notice.title}</span>
                        </span>
                        <p
                          className={`${styles.noticeBody} ${expanded ? styles.noticeBodyExpanded : ""}`}
                        >
                          {notice.body}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.noticeEmpty}>{t.header.notificationsEmpty}</p>
            )}
          </div>
        </details>
      </div>

      {/* 2. Metrics Row: Day check in + Solid Black Coin Balance Pill */}
      <div className={styles.metricsRow}>
        <div className={styles.streakInline}>
          <span className={styles.metricLabel}>{pr.daysCheckedIn}</span>
          <strong className={styles.streakCount}>
            {signedIn ? (account?.daysLoggedIn ?? 0).toLocaleString(numLocale) : "—"}
          </strong>
          <span className={styles.metricUnit}>{pr.daysUnit}</span>
        </div>

        <div className={styles.coinPill}>
          <span className={styles.coinPillLabel}>{pr.coinBalance}</span>
          <Image
            src="/branding/hypermockup-coin.svg"
            alt=""
            width={16}
            height={16}
            className={styles.coinIcon}
          />
          <strong className={styles.coinAmount}>
            {signedIn ? (account?.balance ?? 0).toLocaleString(numLocale) : "—"}
          </strong>
          {onOpenTopup && (
            <button
              type="button"
              className={styles.topupPlus}
              onClick={onOpenTopup}
              aria-label={pr.topupAria}
              title={pr.topupAria}
            >
              <Plus size={13} strokeWidth={2.6} aria-hidden="true" />
              {promoMultiplier > 1 && <em className={styles.promoTag}>×{promoMultiplier}</em>}
            </button>
          )}
        </div>
      </div>

      <hr className={styles.divider} />

      {/* 3. Daily 7-Day Check-In */}
      <section className={styles.checkinSection} id="home-checkin" aria-label={t.home.checkinTitle}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionLabel}>
            {locale === "vi" ? "Điểm danh" : "Check in"}
          </span>
          <span
            className={`${styles.statusChip} ${
              !checkIn.enabled
                ? styles.statusPaused
                : checkIn.claimed
                  ? styles.statusDone
                  : styles.statusReady
            }`}
            aria-live="polite"
          >
            {!checkIn.enabled ? (
              t.home.checkinPausedBadge
            ) : checkIn.claimed ? (
              <>
                <Check size={11} aria-hidden="true" />
                <span>{t.home.checkinClaimedBadge(checkIn.todayReward)}</span>
              </>
            ) : (
              t.home.checkinTapTodayBadge(checkIn.todayReward)
            )}
          </span>
        </div>

        <div className={styles.weekGrid} role="group" aria-label={t.home.checkinGroupAria}>
          {weekItems.map((item, index) => {
            const isToday = index === checkIn.nextDayIndex;
            const isCompleted = index < checkIn.nextDayIndex || (isToday && checkIn.claimed);
            const isClaimable = isToday && !checkIn.claimed && checkIn.enabled && !checkinBusy;

            return (
              <button
                key={item.shortDay}
                type="button"
                className={`${styles.dayTile} ${isToday ? styles.dayToday : ""} ${
                  isCompleted ? styles.dayCompleted : ""
                } ${isClaimable ? styles.dayClaimable : ""}`}
                aria-label={t.home.dayAria(item.day, item.coins, isCompleted)}
                title={isClaimable ? t.home.checkinClaimCta(item.coins) : item.day}
                onClick={() => {
                  if (isClaimable) void onClaimCheckIn();
                }}
              >
                <span className={styles.dayIcon}>
                  {isCompleted ? (
                    <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                  ) : item.icon === "gift" ? (
                    <Gift size={14} strokeWidth={1.9} aria-hidden="true" />
                  ) : (
                    <Image src="/branding/hypermockup-coin.svg" alt="" width={16} height={16} />
                  )}
                </span>
                <strong className={styles.dayValue}>{item.reward}</strong>
                <small className={styles.daySub}>
                  {isToday ? (locale === "vi" ? "Nay" : "Now") : item.shortDay}
                </small>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Feedback Box */}
      <section className={styles.feedbackBox} id="home-feedback" aria-label={t.home.feedbackTitle}>
        <div className={styles.feedbackHead}>
          <span className={styles.sectionLabel}>
            {locale === "vi" ? "Góp ý" : "Feedback"}
          </span>
          {signedIn && (
            <div className={styles.catGroup} role="group" aria-label={t.home.feedbackCategoryAria}>
              {feedbackCategories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.catPill} ${category === item.id ? styles.catPillActive : ""}`}
                  aria-pressed={category === item.id}
                  onClick={() => {
                    setCategory(item.id);
                    if (feedbackSent) setFeedbackSent(false);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {!signedIn ? (
          <div className={styles.feedbackGuest}>
            <p>{t.home.feedbackLoginPrompt}</p>
            <button
              type="button"
              className={styles.feedbackGuestBtn}
              onClick={() => openAuth("login")}
            >
              <LogIn size={12} aria-hidden="true" />
              <span>{t.header.login}</span>
            </button>
          </div>
        ) : feedbackSent ? (
          <div className={styles.feedbackSuccess} role="status" aria-live="polite">
            <div className={styles.feedbackSuccessRow}>
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{t.home.feedbackSentTitle}</span>
            </div>
            <button
              type="button"
              className={styles.feedbackResetBtn}
              onClick={() => setFeedbackSent(false)}
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>
                {cooldownLeft > 0
                  ? `${t.home.feedbackSendAnother} (${formatCountdown(cooldownLeft)})`
                  : t.home.feedbackSendAnother}
              </span>
            </button>
          </div>
        ) : (
          <form className={styles.feedbackForm} onSubmit={(e) => void handleFeedbackSubmit(e)}>
            <textarea
              className={styles.textarea}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (feedbackError) setFeedbackError("");
              }}
              placeholder={t.home.feedbackPlaceholder}
              maxLength={1500}
              rows={2}
              aria-label={t.home.feedbackPlaceholder}
            />
            <div className={styles.feedbackFoot}>
              <span className={styles.feedbackHint}>
                {feedbackError ? (
                  <span className={styles.feedbackError} role="alert">
                    {feedbackError}
                  </span>
                ) : (
                  t.home.feedbackQuotaHint
                )}
              </span>
              <button
                type="submit"
                className={styles.sendBtn}
                disabled={!canSubmitFeedback}
              >
                <Send size={11} aria-hidden="true" />
                <span>
                  {feedbackBusy
                    ? t.home.feedbackSending
                    : cooldownLeft > 0
                      ? t.home.feedbackCooldownBtn(formatCountdown(cooldownLeft))
                      : t.home.feedbackSend}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 5. Recent Coin Activity / Guest Onboarding */}
      <section className={styles.activitySection} aria-labelledby="home-recent-activity-title">
        <div className={styles.sectionHead}>
          <h3 id="home-recent-activity-title" className={styles.sectionLabel}>
            {pr.recentActivity}
          </h3>
          {signedIn && (
            <button
              type="button"
              className={styles.csvBtn}
              onClick={() => void downloadStatement()}
              disabled={exporting}
              aria-label={pr.downloadStatementAria}
              title={pr.downloadStatementAria}
            >
              <Download size={12} aria-hidden="true" />
              <span>{exporting ? "…" : pr.downloadStatement}</span>
            </button>
          )}
        </div>

        {signedIn ? (
          recentActivity.length > 0 ? (
            <ul className={styles.activityList} data-scroll-passthrough="true">
              {recentActivity.map((entry) => {
                const isPositive = entry.amount > 0;
                const isDieline = entry.reference?.startsWith("dieline:");
                return (
                  <li key={entry.id} className={styles.activityRow}>
                    <span className={styles.activityIcon} aria-hidden="true">
                      {isPositive ? (
                        <Coins size={13} />
                      ) : isDieline ? (
                        <Ruler size={13} />
                      ) : (
                        <ImageIcon size={13} />
                      )}
                    </span>
                    <span className={styles.activityMeta}>
                      <span className={styles.activityTitle}>{entryLabel(entry, pr)}</span>
                      <span className={styles.activityTime}>
                        {relativeTime(entry.createdAt, pr)}
                      </span>
                    </span>
                    <span
                      className={`${styles.activityDelta} ${
                        isPositive ? styles.activityPositive : ""
                      }`}
                      aria-label={pr.coinsAria(entry.amount)}
                    >
                      {isPositive ? "+" : "−"}
                      {Math.abs(entry.amount).toLocaleString(numLocale)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.emptyText}>{pr.emptyActivity}</p>
          )
        ) : (
          <div className={styles.guestFooter}>
            <p className={styles.guestPrompt}>
              {visitorRegion === "international"
                ? pr.guestPromptInternational
                : pr.guestPromptVietnam}
            </p>
            <div className={styles.guestBtnRow}>
              <button
                type="button"
                className={styles.blackPillBtn}
                onClick={() => openAuth("login")}
              >
                <LogIn size={13} aria-hidden="true" />
                <span>{pr.login}</span>
              </button>
              <button
                type="button"
                className={styles.outlinePillBtn}
                onClick={() => openAuth("register")}
              >
                <UserPlus size={13} aria-hidden="true" />
                <span>{pr.createAccount}</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </aside>
  );
}
