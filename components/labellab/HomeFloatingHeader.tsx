"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { Menu, X } from "lucide-react";
import { useAccount, useAuthDialog } from "./AuthDialog";
import { readAnalyticsConsent } from "./CookieConsentBanner";
import { useLocale } from "./LocaleProvider";
import { useGuideDialog } from "./UserGuideModal";
import styles from "./HomeFloatingHeader.module.css";

type HomeFloatingHeaderProps = {
  scrolled?: boolean;
  onScrollHome?: () => void;
};

export default function HomeFloatingHeader({
  scrolled = false,
  onScrollHome,
}: HomeFloatingHeaderProps) {
  const { locale, setLocale, t } = useLocale();
  const openAuth = useAuthDialog();
  const openGuide = useGuideDialog();
  const { user } = useAccount();
  const { data: session, status } = useSession();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const signedIn = Boolean(user) || status === "authenticated";
  const accountLabel = signedIn ? t.header.logout : t.header.login;
  const accountTitle = user?.name || session?.user?.name || user?.email || session?.user?.email || undefined;

  useEffect(() => {
    const key = "ll_visit_pageview";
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
        body: JSON.stringify({ kind: "pageview", path: "/" }),
      }).catch(() => undefined);
    };
    sendTelemetry();
    const onConsent = () => sendTelemetry();
    window.addEventListener("hypermockup-consent-changed", onConsent);
    return () => window.removeEventListener("hypermockup-consent-changed", onConsent);
  }, []);

  const handleAuthAction = () => {
    setMobileMenuOpen(false);
    if (signedIn) {
      void fetch("/api/account/logout", { method: "POST", credentials: "same-origin" }).finally(() => {
        void signOut({ redirect: false });
        window.dispatchEvent(new Event("labellab-account-changed"));
      });
    } else {
      openAuth("login");
    }
  };

  return (
    <header className={`${styles.wrap} ${scrolled ? styles.wrapScrolled : ""}`}>
      <div className={styles.bar}>
        <Link
          className={styles.brand}
          href="/"
          aria-label={t.header.brandAria}
          onClick={(event) => {
            if (onScrollHome) {
              event.preventDefault();
              onScrollHome();
            }
          }}
        >
          <Image
            src="/branding/hypermockup-logo.svg"
            alt="HyperMockup"
            width={168}
            height={25}
            priority
            unoptimized
            className={styles.logoImg}
          />
        </Link>

        <nav className={styles.nav} aria-label={t.header.navAria}>
          <Link
            href="/"
            aria-current="page"
            className={styles.navLinkActive}
            onClick={(event) => {
              if (onScrollHome) {
                event.preventDefault();
                onScrollHome();
              }
            }}
          >
            {t.header.home}
          </Link>
          <Link href="/studio#workspace" className={styles.navLink}>
            {t.header.studio}
          </Link>
          <Link href={`/mockups?lang=${locale}`} className={styles.navLink}>
            {t.header.mockups}
          </Link>
          <Link
            href="/studio?panel=projects#workspace"
            className={styles.navLink}
            data-tour="my-projects-btn"
          >
            {t.header.myProjects}
          </Link>
        </nav>

        <div className={styles.controls}>
          <button
            type="button"
            className={styles.guideBtn}
            data-tour="header-guide-btn"
            aria-label={t.header.openGuide}
            title={t.header.openGuide}
            onClick={() => openGuide("overview")}
          >
            ?
          </button>

          <div className={styles.langSwitch} role="group" aria-label={t.header.langSwitchAria}>
            <button
              type="button"
              className={`${styles.langBtn} ${locale === "vi" ? styles.langBtnActive : ""}`}
              aria-pressed={locale === "vi"}
              aria-label={t.header.switchToVi}
              onClick={() => setLocale("vi")}
            >
              VI
            </button>
            <button
              type="button"
              className={`${styles.langBtn} ${locale === "en" ? styles.langBtnActive : ""}`}
              aria-pressed={locale === "en"}
              aria-label={t.header.switchToEn}
              onClick={() => setLocale("en")}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            className={styles.authBtn}
            aria-label={accountLabel}
            title={accountTitle}
            onClick={handleAuthAction}
          >
            {accountLabel}
          </button>

          <button
            type="button"
            className={styles.mobileToggle}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav className={styles.mobileDrawer} aria-label={t.header.navAria}>
          <Link
            href="/"
            aria-current="page"
            className={styles.mobileLinkActive}
            onClick={(event) => {
              setMobileMenuOpen(false);
              if (onScrollHome) {
                event.preventDefault();
                onScrollHome();
              }
            }}
          >
            {t.header.home}
          </Link>
          <Link href="/studio#workspace" className={styles.mobileLink} onClick={() => setMobileMenuOpen(false)}>
            {t.header.studio}
          </Link>
          <Link href={`/mockups?lang=${locale}`} className={styles.mobileLink} onClick={() => setMobileMenuOpen(false)}>
            {t.header.mockups}
          </Link>
          <Link
            href="/studio?panel=projects#workspace"
            className={styles.mobileLink}
            onClick={() => setMobileMenuOpen(false)}
          >
            {t.header.myProjects}
          </Link>
          <button type="button" className={styles.mobileAuthBtn} onClick={handleAuthAction}>
            {accountLabel}
          </button>
        </nav>
      )}
    </header>
  );
}
