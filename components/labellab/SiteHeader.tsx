"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { Layers3, LogIn, LogOut } from "lucide-react";
import { useAccount, useAuthDialog } from "./AuthDialog";
import { readAnalyticsConsent } from "./CookieConsentBanner";
import { useLocale } from "./LocaleProvider";
import { useGuideDialog } from "./UserGuideModal";
import styles from "./SiteHeader.module.css";

type SiteHeaderProps = {
  activePage: "home" | "studio";
  disabled?: boolean;
  onOpenProjects?: () => void;
  isLoggedIn?: boolean;
  onLogin?: () => void;
  onLogout?: () => void;
};

export default function SiteHeader({ activePage, disabled = false, onOpenProjects, isLoggedIn, onLogin, onLogout }: SiteHeaderProps) {
  const { locale, setLocale, t } = useLocale();
  const openAuth = useAuthDialog();
  const openGuide = useGuideDialog();
  const { user } = useAccount();
  const { data: session, status } = useSession();
  const signedIn = isLoggedIn ?? (Boolean(user) || status === "authenticated");
  const accountLabel = signedIn ? t.header.logout : t.header.login;
  const AccountIcon = signedIn ? LogOut : LogIn;

  useEffect(() => {
    const kind = activePage === "studio" ? "studio_session" : "pageview";
    const key = `ll_visit_${kind}`;
    const sendTelemetry = () => {
      if (readAnalyticsConsent() !== "all") return;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, "1");
      } catch {
        // Ignore storage access errors in private browsing.
      }
      void fetch("/api/telemetry/visit", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, path: activePage === "studio" ? "/studio" : "/" }),
      }).catch(() => undefined);
    };
    sendTelemetry();
    const onConsent = () => sendTelemetry();
    window.addEventListener("hypermockup-consent-changed", onConsent);
    return () => window.removeEventListener("hypermockup-consent-changed", onConsent);
  }, [activePage]);

  return (
    <header className={styles.header} inert={disabled}>
      <Link className={styles.wordmark} href="/" aria-label={t.header.brandAria}>
        <Image src="/branding/hypermockup-logo.svg" alt="HyperMockup" width={220} height={32} priority unoptimized />
      </Link>
      <nav className={styles.nav} aria-label={t.header.navAria}>
        <Link href="/" aria-current={activePage === "home" ? "page" : undefined}>{t.header.home}</Link>
        <Link href="/studio#workspace" aria-current={activePage === "studio" ? "page" : undefined}>{t.header.studio}</Link>
        <Link href={`/mockups?lang=${locale}`}>{t.header.mockups}</Link>
      </nav>
      <div className={styles.actions}>
        <Link
          className={styles.projects}
          data-tour="my-projects-btn"
          href="/studio?panel=projects#workspace"
          aria-label={t.header.myProjects}
          onClick={(event) => {
            if (onOpenProjects && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
              event.preventDefault();
              onOpenProjects();
            }
          }}
        >
          <Layers3 className={styles.icon} aria-hidden="true" /><span>{t.header.myProjects}</span>
        </Link>
        <button
          type="button"
          className={styles.guideButton}
          data-tour="header-guide-btn"
          aria-label={t.header.openGuide}
          title={t.header.openGuide}
          onClick={() => openGuide(activePage === "studio" ? "models" : "overview")}
        >
          <span className={styles.guideMark} aria-hidden="true">?</span>
        </button>
        <div className={styles.langSwitch} role="group" aria-label={t.header.langSwitchAria}>
          <button
            type="button"
            className={locale === "vi" ? styles.langActive : undefined}
            aria-pressed={locale === "vi"}
            aria-label={t.header.switchToVi}
            onClick={() => setLocale("vi")}
          >
            VI
          </button>
          <button
            type="button"
            className={locale === "en" ? styles.langActive : undefined}
            aria-pressed={locale === "en"}
            aria-label={t.header.switchToEn}
            onClick={() => setLocale("en")}
          >
            EN
          </button>
        </div>
        {signedIn && (user || session?.user) && (
          <span className={styles.accountName} title={user?.name || session?.user?.name || user?.email || session?.user?.email || undefined}>
            {user?.name || session?.user?.name || user?.email || session?.user?.email}
          </span>
        )}
        <button
          className={styles.start}
          type="button"
          aria-label={accountLabel}
          onClick={signedIn ? (onLogout ?? (() => { void fetch("/api/account/logout", { method: "POST", credentials: "same-origin" }).finally(() => { void signOut({ redirect: false }); window.dispatchEvent(new Event("labellab-account-changed")); }); }))
            : (onLogin ?? (() => openAuth("login")))}
        >
          <span>{accountLabel}</span><AccountIcon className={styles.icon} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
