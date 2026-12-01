"use client";

import Image from "next/image";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Bell,
  CalendarDays,
  CheckCheck,
  Coins,
  Download,
  ImageIcon,
  LogIn,
  Mail,
  MessageSquareReply,
  Plus,
  Ruler,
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
import styles from "./UserProfileCard.module.css";

type WalletEntry = { id: string; amount: number; kind: string; reference?: string; balance: number; createdAt: string };
type Badge = { id: string; slug?: string; name: string; description: string; awardedAt: string };
type AccountPayload = { user?: { name?: string; email?: string; avatarUrl?: string | null } | null };
type WalletPayload = { balance?: number; entries?: WalletEntry[]; badges?: Badge[] };
type CheckinPayload = { history?: Array<{ day: string; coins: number }>; completedCount?: number };
type UserProfileCardProps = {
  visitorRegion?: CoinRegion;
  onOpenTopup?: () => void;
  promoMultiplier?: number;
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

function resolveDisplayBadge(badges: Badge[] | undefined, fallback: string): string {
  const notable = (badges ?? []).find(
    (b) => b.slug !== "first-checkin" && b.id !== "badge-first-checkin" && b.name.toLowerCase() !== "first check-in",
  );
  return notable?.name || fallback;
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

export default function UserProfileCard({
  visitorRegion = "vietnam",
  onOpenTopup,
  promoMultiplier = 1,
}: UserProfileCardProps) {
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
    badges: Badge[];
    daysLoggedIn: number;
  } | null>(null);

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
          fetchCheckInCached<CheckinPayload>(),
        ]);
        if (!active) return;
        const wallet = walletResponse.ok ? await walletResponse.json() as WalletPayload : {};
        const checkins = checkinResult.ok && checkinResult.data ? checkinResult.data : {};
        setAccount({
          name: accountPayload.user.name || "",
          email: accountPayload.user.email || "",
          avatarUrl: accountPayload.user.avatarUrl ?? null,
          balance: Number(wallet.balance ?? 0),
          entries: wallet.entries ?? [],
          badges: wallet.badges ?? [],
          daysLoggedIn: Number(checkins.completedCount ?? checkins.history?.length ?? 0),
        });
      } catch {
        if (active) setAccount(null);
      }
    };
    const onChanged = () => { void loadAccount(); };
    void loadAccount();
    window.addEventListener("labellab-account-changed", onChanged);
    return () => {
      active = false;
      window.removeEventListener("labellab-account-changed", onChanged);
    };
  }, []);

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
      // Keep UI usable if download fails transiently.
    } finally {
      setExporting(false);
    }
  }

  const signedIn = Boolean(account) || status === "authenticated";
  const displayName = account?.name || (signedIn ? (session?.user?.name || session?.user?.email || pr.yourAccount) : pr.guestAccount);
  const displaySubtitle = account?.email || (signedIn ? (session?.user?.email || pr.signedIn) : pr.guestSubtitle);
  const avatarUrl = account?.avatarUrl || (status === "authenticated" ? (session?.user?.image || null) : null);
  const recentActivity: WalletEntry[] = account ? account.entries.slice(0, 5) : [];
  const badgeTitle = resolveDisplayBadge(account?.badges, pr.defaultBadge);

  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotices, setLoadingNotices] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);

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
      // Keep profile card responsive if notifications fetch fails transiently.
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
    const onAccountChanged = () => {
      void loadNotifications();
    };
    window.addEventListener("labellab-account-changed", onAccountChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("labellab-account-changed", onAccountChanged);
    };
  }, [loadNotifications]);

  const markSingleRead = async (item: UserNotificationItem) => {
    setExpandedId((prev) => (prev === item.id ? null : item.id));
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

  return (
    <article className={`home-card ${styles.card} ${noticesOpen ? styles.cardOpen : ""}`} aria-label={pr.ariaLabel}>
      <div className={styles.heading}>
        <span className={styles.eyebrow}>{pr.eyebrow}</span>
        {signedIn && (
          <span className={styles.badgePill} title={`${pr.badges}: ${badgeTitle}`} aria-label={`${pr.badges}: ${badgeTitle}`}>
            <Award aria-hidden="true" />
            <span>{badgeTitle}</span>
          </span>
        )}
      </div>

      <div className={`${styles.identity} ${noticesOpen ? styles.identityOpen : ""}`}>
        <div className={`${styles.avatar} ${!signedIn ? styles.guestAvatar : styles.initialsAvatar}`}>
          {avatarUrl ? (
            <Image src={avatarUrl} alt="" fill sizes="56px" unoptimized />
          ) : signedIn ? (
            <span>{initialsFrom(displayName)}</span>
          ) : (
            <UserRound size={24} strokeWidth={1.8} aria-hidden="true" />
          )}
        </div>
        <div className={styles.identityText}>
          <h2>{displayName}</h2>
          <p title={displaySubtitle}>
            <Mail aria-hidden="true" />
            <span>{displaySubtitle}</span>
          </p>
        </div>
        <details
          ref={detailsRef}
          className={styles.notifications}
          onToggle={(event) => {
            const isOpen = event.currentTarget.open;
            setNoticesOpen(isOpen);
            if (isOpen && signedIn) {
              void loadNotifications();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              setNoticesOpen(false);
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary
            className={`${styles.notificationButton} ${signedIn && unreadCount > 0 ? styles.notificationButtonUnread : ""}`}
            aria-label={t.header.openNotifications}
            title={t.header.adminUpdates}
          >
            <Bell aria-hidden="true" />
            {signedIn && unreadCount > 0 && (
              <span className={styles.unreadCountBadge} aria-hidden="true">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </summary>
          <div className={styles.notificationPanel} role="region" aria-label={t.header.notificationsRegion}>
            <div className={styles.notificationHeader}>
              <strong>{t.header.adminUpdates}</strong>
              {signedIn && unreadCount > 0 && (
                <button
                  type="button"
                  className={styles.markReadBtn}
                  onClick={() => void markAllRead()}
                >
                  <CheckCheck size={13} aria-hidden="true" />
                  <span>{t.home.markAllRead}</span>
                </button>
              )}
            </div>

            {!signedIn ? (
              <div className={styles.notificationGuestBox}>
                <p>{t.header.notificationsLoginPrompt}</p>
                <button
                  type="button"
                  className={styles.notificationLoginBtn}
                  onClick={() => {
                    if (detailsRef.current) detailsRef.current.open = false;
                    setNoticesOpen(false);
                    openAuth("login");
                  }}
                >
                  <LogIn size={14} aria-hidden="true" />
                  <span>{t.header.login}</span>
                </button>
              </div>
            ) : loadingNotices && notifications.length === 0 ? (
              <p className={styles.notificationEmpty}>{t.header.notificationsLoading}</p>
            ) : notifications.length > 0 ? (
              <ul>
                {notifications.map((notice) => {
                  const unread = !notice.readAt;
                  const expanded = expandedId === notice.id;
                  const isReply = notice.kind === "feedback_reply";
                  return (
                    <li key={notice.id}>
                      <button
                        type="button"
                        className={`${styles.notificationItem} ${unread ? styles.notificationItemUnread : ""}`}
                        onClick={() => void markSingleRead(notice)}
                        aria-expanded={expanded}
                      >
                        <span className={styles.notificationMetaRow}>
                          <span className={`${styles.notificationTag} ${isReply ? styles.notificationTagReply : styles.notificationTagAdmin}`}>
                            {isReply ? <MessageSquareReply size={11} aria-hidden="true" /> : <ShieldCheck size={11} aria-hidden="true" />}
                            <span>{isReply ? t.header.notificationKindReply : t.header.notificationKindAdmin}</span>
                          </span>
                          <small>{formatNotificationTime(notice.createdAt, locale)}</small>
                        </span>
                        <span className={styles.notificationTitle}>
                          {unread && <span className={styles.notificationItemDot} aria-hidden="true" />}
                          <span>{notice.title}</span>
                        </span>
                        <p className={`${styles.notificationBody} ${expanded ? styles.notificationBodyExpanded : ""}`}>
                          {notice.body}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.notificationEmpty}>{t.header.notificationsEmpty}</p>
            )}
          </div>
        </details>
      </div>

      {signedIn ? (
        <>
          <dl className={styles.stats}>
            <div className={styles.stat}>
              <dt><CalendarDays aria-hidden="true" />{pr.daysCheckedIn}</dt>
              <dd>{(account?.daysLoggedIn ?? 0).toLocaleString(numLocale)}<span>{pr.daysUnit}</span></dd>
            </div>
            <div className={`${styles.stat} ${styles.balance}`}>
              <dt>{pr.coinBalance}</dt>
              <dd>
                <span className={styles.balanceValue}>
                  <Image src="/branding/hypermockup-coin.svg" alt="" width={21} height={21} />
                  {(account?.balance ?? 0).toLocaleString(numLocale)}
                </span>
                {onOpenTopup && (
                  <button
                    type="button"
                    className={styles.topupBtn}
                    onClick={onOpenTopup}
                    aria-label={pr.topupAria}
                    title={pr.topupAria}
                  >
                    <Plus strokeWidth={2.6} aria-hidden="true" />
                    <span>{pr.topupCta}</span>
                    {promoMultiplier > 1 && <em className={styles.topupPromo}>×{promoMultiplier}</em>}
                  </button>
                )}
              </dd>
            </div>
          </dl>

          <section className={styles.activity} aria-labelledby="recent-coin-usage-title">
            <div className={styles.activityHeader}>
              <h3 id="recent-coin-usage-title">{pr.recentActivity}</h3>
              <button
                type="button"
                className={styles.statementBtn}
                onClick={() => void downloadStatement()}
                disabled={exporting}
                aria-label={pr.downloadStatementAria}
                title={pr.downloadStatementAria}
              >
                <Download aria-hidden="true" />
                <span>{exporting ? pr.downloadingStatement : pr.downloadStatement}</span>
              </button>
            </div>
            {recentActivity.length > 0 ? (
              <ul className={styles.usageList}>
                {recentActivity.map((entry) => {
                  const isPositive = entry.amount > 0;
                  const isDieline = entry.reference?.startsWith("dieline:");
                  return (
                    <li className={styles.usageRow} key={entry.id}>
                      <span className={`${styles.usageIcon} ${isPositive ? styles.usageIconPositive : styles.usageIconSpend}`} aria-hidden="true">
                        {isPositive ? <Coins /> : isDieline ? <Ruler /> : <ImageIcon />}
                      </span>
                      <span className={styles.usageInfo}>
                        <span className={styles.usageDescription}>{entryLabel(entry, pr)}</span>
                        <span className={styles.usageWhen}>{relativeTime(entry.createdAt, pr)}</span>
                      </span>
                      <span className={`${styles.usageAmount} ${isPositive ? styles.positive : ""}`} aria-label={pr.coinsAria(entry.amount)}>
                        <span aria-hidden="true">{isPositive ? "+" : "−"}{Math.abs(entry.amount).toLocaleString(numLocale)}</span>
                        <Image src="/branding/hypermockup-coin.svg" alt="" width={15} height={15} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.empty}>{pr.emptyActivity}</p>
            )}
          </section>
        </>
      ) : (
        <>
          <dl className={styles.stats}>
            <div className={styles.stat}>
              <dt><CalendarDays aria-hidden="true" />{pr.daysCheckedIn}</dt>
              <dd className={styles.guestMetric}>—<span>{pr.signInShort}</span></dd>
            </div>
            <div className={`${styles.stat} ${styles.balance}`}>
              <dt>{pr.coinBalance}</dt>
              <dd className={styles.guestMetric}>
                <span className={styles.balanceValue}>
                  <Image src="/branding/hypermockup-coin.svg" alt="" width={21} height={21} />
                  —
                </span>
                {onOpenTopup && (
                  <button
                    type="button"
                    className={styles.topupBtn}
                    onClick={onOpenTopup}
                    aria-label={pr.topupAria}
                    title={pr.topupAria}
                  >
                    <Plus strokeWidth={2.6} aria-hidden="true" />
                    <span>{pr.topupCta}</span>
                    {promoMultiplier > 1 && <em className={styles.topupPromo}>×{promoMultiplier}</em>}
                  </button>
                )}
              </dd>
            </div>
          </dl>
          <section className={styles.guestPrompt} aria-label={pr.guestPromptAria}>
            <p>{visitorRegion === "international" ? pr.guestPromptInternational : pr.guestPromptVietnam}</p>
            <div className={styles.guestActions}>
              <button type="button" className={styles.guestLoginBtn} onClick={() => openAuth("login")}>
                <LogIn size={15} aria-hidden="true" />
                <span>{pr.login}</span>
              </button>
              <button type="button" className={styles.guestRegisterBtn} onClick={() => openAuth("register")}>
                <UserPlus size={15} aria-hidden="true" />
                <span>{pr.createAccount}</span>
              </button>
            </div>
          </section>
        </>
      )}
    </article>
  );
}
