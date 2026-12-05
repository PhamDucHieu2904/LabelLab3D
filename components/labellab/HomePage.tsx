"use client";

import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  ImagePlus,
  Move3d,
  Pause,
  Play,
  RotateCcw,
  SunMedium,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  fetchAccountMeCached,
  fetchCheckInCached,
  fetchSiteConfigCached,
} from "@/lib/client/api-cache";
import {
  DEFAULT_PUBLIC_ANNOUNCEMENTS,
  useAnnouncementReadState,
  type PublicAnnouncement,
} from "@/lib/client/announcements";
import { getLabModel } from "@/lib/labellab/catalog";
import {
  HERO_SHOWCASE_SCENES,
  loadHeroLabelArtworkUrl,
  type HeroLightMoodId,
} from "@/lib/labellab/hero-artwork";
import { createLocalArtwork, releaseLocalArtwork } from "@/lib/labellab/local-artwork";
import type { CoinRegion } from "@/lib/payments/packages";
import {
  DEFAULT_TOPUP_MULTIPLIER,
  sanitizeTopupMultiplier,
  type TopupMultiplierConfig,
} from "@/lib/promotions/topup-multiplier";
import { scheduleIdleModelPrefetch } from "@/lib/viewer/model-prefetch";
import { useAuthDialog } from "./AuthDialog";
import CoinPricing from "./CoinPricing";
import HomeAccountCard, { type HomeCheckInState } from "./HomeAccountCard";
import HomeEditorialSections from "./HomeEditorialSections";
import HomeFloatingHeader from "./HomeFloatingHeader";
import HomeModelDemo from "./HomeModelDemo";
import type { PublicLegalInfo } from "./LegalFooter";
import { useLocale } from "./LocaleProvider";
import styles from "./HomePage.module.css";

const DEFAULT_SCHEDULE = [10, 10, 10, 20, 10, 10, 30];
const LIGHT_MOOD_ORDER: readonly HeroLightMoodId[] = ["studio", "dramatic", "daylight"];
const HERO_COUNT = HERO_SHOWCASE_SCENES.length;
const TOTAL_SCREENS = HERO_COUNT + 3;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function canElementScroll(el: HTMLElement | null, deltaY: number): boolean {
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight + 2
    ) {
      if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 2) {
        return true;
      }
      if (deltaY < 0 && node.scrollTop > 2) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

export default function HomePage({ initialLegal }: { initialLegal?: Partial<PublicLegalInfo> }) {
  const { locale, t } = useLocale();
  const isVi = locale === "vi";
  const openAuth = useAuthDialog();

  // Live Account / Check-in / Site Config state
  const [checkIn, setCheckIn] = useState<HomeCheckInState>({
    enabled: true,
    claimed: false,
    schedule: DEFAULT_SCHEDULE,
    streak: 0,
    nextDayIndex: 0,
    todayReward: DEFAULT_SCHEDULE[0],
  });
  const [liveAnnouncements, setLiveAnnouncements] = useState<PublicAnnouncement[] | null>(null);
  const [visitorRegion, setVisitorRegion] = useState<CoinRegion>("vietnam");
  const [topupMultiplier, setTopupMultiplier] =
    useState<TopupMultiplierConfig>(DEFAULT_TOPUP_MULTIPLIER);
  const [topupOpen, setTopupOpen] = useState(false);
  const [checkinBusy, setCheckinBusy] = useState(false);

  // 3D Stage interactive state
  const [activeScreen, setActiveScreen] = useState(0);
  const [activeHeroIndex, setActiveHeroIndex] = useState(0);
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [lightMood, setLightMood] = useState<HeroLightMoodId>("studio");
  const [boxFoldPlaying, setBoxFoldPlaying] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [customArtworkUrl, setCustomArtworkUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const screenRefs = useRef<Array<HTMLElement | null>>([]);
  const stageVisualRef = useRef<HTMLDivElement>(null);
  const animatingRef = useRef(false);
  const animRafRef = useRef(0);
  const targetHeroRef = useRef<number | null>(null);
  const wheelLockUntilRef = useRef(0);
  const activeScreenRef = useRef(0);
  const activeHeroRef = useRef(0);
  const topupOpenRef = useRef(false);
  const [modelLoading, setModelLoading] = useState(false);

  useEffect(() => {
    topupOpenRef.current = topupOpen;
  }, [topupOpen]);

  const announcements = liveAnnouncements ?? DEFAULT_PUBLIC_ANNOUNCEMENTS;
  const { unreadCount, isUnread, markRead, markAllRead } = useAnnouncementReadState(announcements);

  const registerScreenRef = useCallback((index: number, el: HTMLElement | null) => {
    screenRefs.current[index] = el;
  }, []);

  // Load live site config, user check-in, and region
  const loadLiveHomeData = useCallback(async () => {
    try {
      const [cfg, me] = await Promise.all([
        fetchSiteConfigCached<{
          announcements?: PublicAnnouncement[];
          checkIn?: { enabled: boolean; schedule: number[]; reward: number };
          topupMultiplier?: Partial<TopupMultiplierConfig>;
          visitor?: { region?: CoinRegion };
        }>(),
        fetchAccountMeCached<{ user?: { id?: string; name?: string; email?: string } | null }>(),
      ]);
      const signedIn = Boolean(me?.user);
      const checkInRes = signedIn
        ? await fetchCheckInCached<{
            claimed?: boolean;
            streak?: number;
            nextDayIndex?: number;
            todayReward?: number;
            config?: { enabled: boolean; schedule: number[]; reward: number };
          }>()
        : { ok: false, data: null };

      if (cfg) {
        if (Array.isArray(cfg.announcements)) {
          setLiveAnnouncements(cfg.announcements);
        }
        if (cfg.visitor?.region === "international" || cfg.visitor?.region === "vietnam") {
          setVisitorRegion(cfg.visitor.region);
        }
        if (cfg.topupMultiplier !== undefined) {
          setTopupMultiplier(sanitizeTopupMultiplier(cfg.topupMultiplier));
        }
        if (cfg.checkIn && !checkInRes.ok) {
          const schedule =
            cfg.checkIn.schedule.length > 0 ? cfg.checkIn.schedule : DEFAULT_SCHEDULE;
          setCheckIn((prev) => ({
            ...prev,
            enabled: cfg.checkIn!.enabled,
            claimed: false,
            streak: 0,
            nextDayIndex: 0,
            schedule,
            todayReward: schedule[0] ?? cfg.checkIn!.reward,
          }));
        }
      }
      if (checkInRes.ok && checkInRes.data) {
        const payload = checkInRes.data;
        const schedule = payload.config?.schedule?.length
          ? payload.config.schedule
          : DEFAULT_SCHEDULE;
        setCheckIn({
          enabled: payload.config?.enabled ?? true,
          claimed: Boolean(payload.claimed),
          schedule,
          streak: Number(payload.streak ?? 0),
          nextDayIndex: Number(payload.nextDayIndex ?? 0),
          todayReward: Number(payload.todayReward ?? schedule[0] ?? 10),
        });
      }
    } catch {
      // Keep page interactive on transient network failure.
    }
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void loadLiveHomeData();
    });
    const onChanged = () => {
      void loadLiveHomeData();
    };
    window.addEventListener("labellab-account-changed", onChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("labellab-account-changed", onChanged);
    };
  }, [loadLiveHomeData]);

  // Pre-warm all 3D beverage GLBs and WebP demo labels during idle slices for instant scroll transitions
  useEffect(() => {
    const cancelModels = scheduleIdleModelPrefetch(
      HERO_SHOWCASE_SCENES.filter((s) => s.kind === "beverage").map(
        (s) => getLabModel(s.modelId).asset.src,
      ),
    );
    const labelTimer = window.setTimeout(() => {
      for (const s of HERO_SHOWCASE_SCENES) {
        if (s.kind === "beverage") {
          void loadHeroLabelArtworkUrl(s.id);
        }
      }
    }, 550);
    return () => {
      cancelModels();
      window.clearTimeout(labelTimer);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (customArtworkUrl) releaseLocalArtwork(customArtworkUrl);
    };
  }, [customArtworkUrl]);

  const claimCheckIn = async () => {
    if (checkinBusy || checkIn.claimed || !checkIn.enabled) return;
    setCheckinBusy(true);
    try {
      const response = await fetch("/api/account/check-in", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (response.status === 401 || response.status === 403) {
        openAuth("login");
        return;
      }
      if (!response.ok) throw new Error("check-in failed");
      const payload = (await response.json()) as {
        claimed?: boolean;
        coins?: number;
        streak?: number;
      };
      if (payload.claimed) {
        setCheckIn((prev) => ({
          ...prev,
          claimed: true,
          streak: Number(payload.streak ?? prev.streak + 1),
          todayReward: Number(payload.coins ?? prev.todayReward),
        }));
        window.dispatchEvent(new Event("labellab-account-changed"));
      }
    } catch {
      // Keep UI responsive.
    } finally {
      setCheckinBusy(false);
    }
  };

  // Smooth cubic scroll-to-screen glide
  const scrollToScreen = useCallback((targetIndex: number) => {
    const clampedIndex = clamp(targetIndex, 0, TOTAL_SCREENS - 1);
    const targetEl = screenRefs.current[clampedIndex];
    if (!targetEl) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const targetTop = Math.max(0, Math.round(targetEl.getBoundingClientRect().top + window.scrollY));

    if (reducedMotion) {
      window.scrollTo({ top: targetTop, behavior: "instant" as ScrollBehavior });
      return;
    }

    if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
    const startY = window.scrollY;
    const delta = targetTop - startY;
    if (Math.abs(delta) < 2) return;

    const duration = clamp(540 + Math.min(Math.abs(delta) * 0.14, 240), 540, 760);
    const startTime = performance.now();
    animatingRef.current = true;
    targetHeroRef.current = clampedIndex < HERO_COUNT ? clampedIndex : null;
    wheelLockUntilRef.current = startTime + duration + 160;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = clamp(elapsed / duration, 0, 1);
      const eased = easeInOutCubic(progress);
      if (progress >= 0.45 && targetHeroRef.current !== null && targetHeroRef.current !== activeHeroRef.current) {
        activeHeroRef.current = targetHeroRef.current;
        setActiveHeroIndex(targetHeroRef.current);
      }
      window.scrollTo({
        top: Math.round(startY + delta * eased),
        behavior: "instant" as ScrollBehavior,
      });
      if (progress < 1) {
        animRafRef.current = requestAnimationFrame(step);
      } else {
        animatingRef.current = false;
        targetHeroRef.current = null;
        animRafRef.current = 0;
      }
    };

    animRafRef.current = requestAnimationFrame(step);
  }, []);

  // Continuous Scroll-Driven Fade Out / Fade In + Sticky 3D Cross-Fade Choreography
  useEffect(() => {
    let rafId = 0;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const updateVisuals = () => {
      rafId = 0;
      const scrollY = window.scrollY;
      const vh = Math.max(1, window.innerHeight);
      const isDesktop = window.innerWidth >= 1024;

      setScrolledHeader(scrollY > 24);

      // 1. Determine closest screen & apply smooth scroll-driven fade out / fade in to each screen
      let closestIdx = 0;
      let closestDist = Infinity;

      for (let i = 0; i < TOTAL_SCREENS; i++) {
        const el = screenRefs.current[i];
        if (!el) continue;
        const rectTop = el.getBoundingClientRect().top;
        const normDist = rectTop / vh;
        const absDist = Math.abs(normDist);

        if (absDist < closestDist) {
          closestDist = absDist;
          closestIdx = i;
        }

        if (!isDesktop || reducedMotion) {
          el.style.opacity = "1";
          el.style.transform = "";
          continue;
        }

        // For the final screen (which may extend slightly past 100svh for footer),
        // never fade it out once scrolled into or past its top.
        const effectiveDist = i === TOTAL_SCREENS - 1 && normDist < 0 ? 0 : absDist;
        const fade = clamp(1 - smoothstep(0.08, 0.78, effectiveDist), 0, 1);
        const scale = 1 - smoothstep(0, 0.85, effectiveDist) * 0.024;
        const driftY =
          i === TOTAL_SCREENS - 1 && normDist < 0
            ? 0
            : clamp(normDist, -1, 1) * -18;

        el.style.opacity = fade.toFixed(4);
        el.style.transform = `translate3d(0, ${driftY.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      }

      if (closestIdx !== activeScreenRef.current) {
        activeScreenRef.current = closestIdx;
        setActiveScreen(closestIdx);
      }

      // 2. Drive the Sticky Single-WebGL 3D Stage cross-fade across Screens 0..3
      // Measure actual rendered slide height (instead of assuming 100svh === window.innerHeight).
      const firstHero = screenRefs.current[0];
      const stageEl = stageVisualRef.current;
      if (firstHero && stageEl) {
        const firstRect = firstHero.getBoundingClientRect();
        const slideHeight = Math.max(1, firstRect.height);
        const heroProgress = -firstRect.top / slideHeight;
        const nearestHero = clamp(Math.round(heroProgress), 0, HERO_COUNT - 1);

        // During a programmatic multi-screen jump (e.g. clicking Dot 4 from Screen 1),
        // let scrollToScreen switch directly to the target product without spawning intermediate GLB loads.
        if (targetHeroRef.current === null && nearestHero !== activeHeroRef.current) {
          activeHeroRef.current = nearestHero;
          setActiveHeroIndex(nearestHero);
        }

        if (!isDesktop || reducedMotion) {
          stageEl.style.opacity = "1";
          stageEl.style.transform = "scale(1)";
        } else if (heroProgress <= HERO_COUNT - 1 + 0.05) {
          const distFromSnap = Math.abs(heroProgress - nearestHero);
          const crossFade = clamp(1 - smoothstep(0.14, 0.48, distFromSnap), 0.03, 1);
          const stageScale = 1 - distFromSnap * 0.09;
          stageEl.style.opacity = crossFade.toFixed(4);
          stageEl.style.transform = `scale(${stageScale.toFixed(4)})`;
        } else {
          // Exiting Screen 4 (Rigid Box) downward toward Editorial Screen 5
          const exitFade = clamp(1 - smoothstep(HERO_COUNT - 1, HERO_COUNT - 0.3, heroProgress), 0, 1);
          const exitScale = 1 - (1 - exitFade) * 0.08;
          stageEl.style.opacity = exitFade.toFixed(4);
          stageEl.style.transform = `scale(${exitScale.toFixed(4)})`;
        }
      }
    };

    const scheduleUpdate = () => {
      if (!rafId) rafId = requestAnimationFrame(updateVisuals);
    };

    updateVisuals();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  // Desktop Smooth Wheel-to-Screen Snap Controller & Keyboard Arrows
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (window.innerWidth < 1024) return;
      if (event.ctrlKey || event.metaKey) return;
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      if (topupOpenRef.current || document.querySelector("dialog[open]")) return;

      const target = event.target as HTMLElement | null;
      if (target && canElementScroll(target, event.deltaY)) return;

      const currentIdx = activeScreenRef.current;
      const lastScreen = screenRefs.current[TOTAL_SCREENS - 1];
      const direction = event.deltaY > 0 ? 1 : event.deltaY < 0 ? -1 : 0;
      if (direction === 0) return;

      // Allow natural scrolling inside the bottom overflow of the final screen (to reach LegalFooter)
      if (currentIdx === TOTAL_SCREENS - 1 && lastScreen) {
        const lastTop = lastScreen.getBoundingClientRect().top;
        if (direction > 0) return;
        if (direction < 0 && lastTop < -24) return;
      }

      event.preventDefault();

      const now = performance.now();
      if (animatingRef.current || now < wheelLockUntilRef.current) return;
      if (Math.abs(event.deltaY) < 16) return;

      const nextIdx = clamp(currentIdx + direction, 0, TOTAL_SCREENS - 1);
      if (nextIdx !== currentIdx) {
        scrollToScreen(nextIdx);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (window.innerWidth < 1024) return;
      if (topupOpenRef.current || document.querySelector("dialog[open]")) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea" || activeTag === "select") return;

      if (event.key === "ArrowDown" || event.key === "PageDown") {
        const currentIdx = activeScreenRef.current;
        if (currentIdx < TOTAL_SCREENS - 1) {
          event.preventDefault();
          scrollToScreen(currentIdx + 1);
        }
      } else if (event.key === "ArrowUp" || event.key === "PageUp") {
        const currentIdx = activeScreenRef.current;
        if (currentIdx > 0) {
          event.preventDefault();
          scrollToScreen(currentIdx - 1);
        }
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
    };
  }, [scrollToScreen]);

  // Custom label try-on & lighting controls
  const applyCustomLabelFile = useCallback(
    (file: File | null | undefined) => {
      if (!file || !file.type.startsWith("image/")) return;
      const nextUrl = createLocalArtwork(file);
      setCustomArtworkUrl((prev) => {
        if (prev) releaseLocalArtwork(prev);
        return nextUrl;
      });
      if (HERO_SHOWCASE_SCENES[activeHeroRef.current]?.kind === "packaging") {
        scrollToScreen(0);
      }
      setHasInteracted(true);
    },
    [scrollToScreen],
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    applyCustomLabelFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    applyCustomLabelFile(event.dataTransfer.files?.[0]);
  };

  const cycleLightMood = () => {
    setLightMood((prev) => {
      const nextIndex = (LIGHT_MOOD_ORDER.indexOf(prev) + 1) % LIGHT_MOOD_ORDER.length;
      return LIGHT_MOOD_ORDER[nextIndex];
    });
  };

  const clearCustomArtwork = () => {
    setCustomArtworkUrl((prev) => {
      if (prev) releaseLocalArtwork(prev);
      return null;
    });
  };

  const lightMoodLabel =
    lightMood === "dramatic"
      ? t.home.lightMoodDramatic
      : lightMood === "daylight"
        ? t.home.lightMoodDaylight
        : t.home.lightMoodStudio;

  const activeHeroScene = HERO_SHOWCASE_SCENES[activeHeroIndex] ?? HERO_SHOWCASE_SCENES[0];

  const screenDots = [
    ...HERO_SHOWCASE_SCENES.map((scene) => ({
      id: scene.id,
      label: `${scene.displayTitleEn} ${scene.volumeLabel}`,
    })),
    { id: "catalog", label: isVi ? "Kho Mockup 3D" : "3D Catalog" },
    { id: "engine", label: isVi ? "Công nghệ 3D" : "Studio Engine" },
    { id: "journal", label: isVi ? "Bài viết & Cập nhật" : "Journal & Tools" },
  ];

  return (
    <main className={styles.page}>
      <h1 className="sr-only">{t.home.srTitle}</h1>

      <HomeFloatingHeader
        scrolled={scrolledHeader}
        onScrollHome={() => scrollToScreen(0)}
      />

      {/* Right-Edge Minimalist Screen Progress Rail */}
      <nav
        className={styles.railNav}
        aria-label={isVi ? "Điều hướng các màn hình" : "Section navigation"}
      >
        {screenDots.map((dot, idx) => {
          const isActive = activeScreen === idx;
          return (
            <button
              key={dot.id}
              type="button"
              className={`${styles.railDot} ${isActive ? styles.railDotActive : ""}`}
              aria-label={dot.label}
              aria-current={isActive ? "step" : undefined}
              title={dot.label}
              onClick={() => scrollToScreen(idx)}
            >
              <span className={styles.railTooltip}>{dot.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Hidden File Input for Live Custom Label Preview */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        aria-label={t.home.tryLabel}
        onChange={handleFileChange}
      />

      {/* PART 1: 4 FULL-VIEWPORT 3D PRODUCT SHOWCASE SCREENS + STICKY SINGLE-WEBGL STAGE */}
      <div
        className={styles.showcaseTrack}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Sticky Persistent Single-WebGL 3D Stage */}
        <div
          className={`${styles.stickyStage} ${
            activeHeroIndex === 0 ? styles.stageHeroOffset : styles.stageCentered
          }`}
        >
          <div className={styles.stageViewport} ref={stageVisualRef}>
            <div className={styles.studioGlow} aria-hidden="true" />
            <div className={styles.floorShadow} aria-hidden="true" />

            <div className={`${styles.modelFadeLayer} ${modelLoading ? styles.modelFadeLayerLoading : ""}`}>
              <HomeModelDemo
                scene={activeHeroScene}
                lightMood={lightMood}
                customArtworkUrl={customArtworkUrl}
                boxFoldPlaying={boxFoldPlaying}
                onStatusChange={(s) =>
                  setModelLoading(
                    s.phase === "loading-model" ||
                      s.phase === "loading-label" ||
                      s.phase === "preparing",
                  )
                }
                onUserInteract={() => setHasInteracted(true)}
              />
            </div>
          </div>

          {dragActive && (
            <div className={styles.dropOverlay} aria-live="polite">
              <ImagePlus size={24} aria-hidden="true" />
              <strong>{t.home.dropLabelHint}</strong>
            </div>
          )}
        </div>

        {/* 4 Stacked Full-Viewport Product Screens */}
        <div className={styles.slidesLayer}>
          {HERO_SHOWCASE_SCENES.map((scene, index) => {
            const isHeroFirst = index === 0;
            const title = isVi ? scene.displayTitleVi : scene.displayTitleEn;
            const category = isVi ? scene.categoryVi : scene.categoryEn;
            const spec = isVi ? scene.specVi : scene.specEn;
            const description = isVi ? scene.descriptionVi : scene.descriptionEn;
            const highlights = isVi ? scene.highlightsVi : scene.highlightsEn;

            return (
              <section
                key={scene.id}
                ref={(el) => registerScreenRef(index, el)}
                className={`${styles.productScreen} ${
                  isHeroFirst ? styles.productScreenFirst : ""
                }`}
                aria-label={`${title} ${scene.volumeLabel}`}
                data-screen-index={index}
              >
                <div
                  className={`${styles.screenGrid} ${
                    isHeroFirst ? styles.screenGridFirst : styles.screenGridEditorial
                  }`}
                >
                  {/* Left Editorial Typography & Spec Column */}
                  <div className={styles.leftColumn}>
                    <div className={styles.titleBlock}>
                      {!isHeroFirst && (
                        <span className={styles.categoryEyebrow}>{category}</span>
                      )}
                      <h2 className={styles.productTitle}>{title}</h2>
                      <p className={styles.productVolume}>{scene.volumeLabel}</p>
                      <div className={styles.titleRule} aria-hidden="true" />
                      <p className={styles.productSpec}>{spec}</p>
                      {!isHeroFirst && (
                        <p className={styles.productDesc}>{description}</p>
                      )}
                    </div>

                    {/* Subtle bottom-left orbit hint / scroll prompt */}
                    <div className={styles.leftFooter}>
                      <div
                        className={`${styles.orbitCue} ${
                          hasInteracted ? styles.orbitCueMuted : ""
                        }`}
                      >
                        <Move3d size={14} aria-hidden="true" />
                        <span>
                          {scene.kind === "packaging"
                            ? t.home.dragOrbitBoxHint
                            : t.home.dragOrbitHint}
                        </span>
                      </div>

                      {isHeroFirst && (
                        <button
                          type="button"
                          className={styles.scrollCueBtn}
                          onClick={() => scrollToScreen(1)}
                        >
                          <span>
                            {isVi ? "Cuộn xuống để xem thêm sản phẩm" : "Scroll to explore"}
                          </span>
                          <ChevronDown size={15} className={styles.scrollChevron} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Center Bottom Action Bar (Mở Studio + Try Label / Fold / Light) */}
                  <div className={styles.centerActionDock}>
                    <Link className={styles.openStudioBtn} href={scene.studioHref}>
                      <span>{t.home.openStudio}</span>
                      <ArrowRight size={15} className={styles.btnArrow} aria-hidden="true" />
                    </Link>

                    <div className={styles.microTools}>
                      {scene.kind === "packaging" ? (
                        <button
                          type="button"
                          className={`${styles.microBtn} ${
                            boxFoldPlaying ? styles.microBtnActive : ""
                          }`}
                          onClick={() => setBoxFoldPlaying((v) => !v)}
                          aria-pressed={boxFoldPlaying}
                        >
                          {boxFoldPlaying ? (
                            <Pause size={13} aria-hidden="true" />
                          ) : (
                            <Play size={13} aria-hidden="true" />
                          )}
                          <span>{boxFoldPlaying ? t.home.foldPause : t.home.foldPlay}</span>
                        </button>
                      ) : customArtworkUrl ? (
                        <button
                          type="button"
                          className={`${styles.microBtn} ${styles.microBtnActive}`}
                          onClick={clearCustomArtwork}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>{t.home.resetLabel}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={styles.microBtn}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <ImagePlus size={13} aria-hidden="true" />
                          <span>{t.home.tryLabel}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className={`${styles.microIconBtn} ${
                          lightMood !== "studio" ? styles.microBtnActive : ""
                        }`}
                        onClick={cycleLightMood}
                        aria-label={`${t.home.switchLightAria}: ${lightMoodLabel}`}
                        title={`${t.home.switchLightAria}: ${lightMoodLabel}`}
                      >
                        <SunMedium size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Right Column: Account Hub on Screen 1, Minimal Editorial Spec Deck on Screens 2–4 */}
                  {isHeroFirst ? (
                    <div className={styles.rightAccountWrap}>
                      <HomeAccountCard
                        visitorRegion={visitorRegion}
                        onOpenTopup={() => setTopupOpen(true)}
                        promoMultiplier={topupMultiplier.enabled ? topupMultiplier.multiplier : 1}
                        checkIn={checkIn}
                        checkinBusy={checkinBusy}
                        onClaimCheckIn={claimCheckIn}
                      />
                    </div>
                  ) : (
                    <div className={styles.rightEditorialMeta}>
                      <span className={styles.slideCounter}>
                        {String(index + 1).padStart(2, "0")}
                        <span className={styles.slideCounterTotal}>
                          {" / "}
                          {String(HERO_COUNT).padStart(2, "0")}
                        </span>
                      </span>

                      <ul className={styles.highlightList}>
                        {highlights.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>

                      <button
                        type="button"
                        className={styles.nextProductBtn}
                        onClick={() => scrollToScreen(index + 1)}
                      >
                        <span>
                          {index < HERO_COUNT - 1
                            ? isVi
                              ? "Sản phẩm tiếp theo"
                              : "Next product"
                            : isVi
                              ? "Khám phá thêm"
                              : "Explore studio"}
                        </span>
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* PART 2: VIRTUALTHREADS-INSPIRED EDITORIAL SECTIONS + JOURNAL + WHITE FOOTER */}
      <HomeEditorialSections
        announcements={announcements}
        unreadCount={unreadCount}
        isUnread={isUnread}
        onMarkRead={markRead}
        onMarkAllRead={markAllRead}
        initialLegal={initialLegal}
        registerScreenRef={registerScreenRef}
      />

      <CoinPricing open={topupOpen} onClose={() => setTopupOpen(false)} />
    </main>
  );
}
