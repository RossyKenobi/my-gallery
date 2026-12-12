/**
 * hero-scroll.ts — Hero section scroll effects (glassmorphism blur + nav transitions).
 * Shared by index.astro and /u/[username].astro.
 */

export interface HeroScrollOptions {
  baseOpacity?: number;
}

export function initHeroScroll(options?: HeroScrollOptions) {
  let baseOpacity =
    typeof options?.baseOpacity === 'number' && Number.isFinite(options.baseOpacity)
      ? Math.max(0, Math.min(0.75, options.baseOpacity))
      : 0.2;

  let heroOverlay = document.querySelector('.hero-overlay-blur') as HTMLElement | null;
  if (!heroOverlay) {
    heroOverlay = document.createElement('div');
    heroOverlay.className = 'hero-overlay-blur';
    document.body.prepend(heroOverlay);
  }

  const minimalNav = document.querySelector('.minimal-nav') as HTMLElement | null;
  const heroDivider = document.querySelector('.hero-divider');
  let isTicking = false;

  const applyScrollFrame = () => {
    const scrollY = window.scrollY;
    const viewportHeight = window.innerHeight || 1;
    const progress = Math.min(scrollY / (viewportHeight * 0.8), 1);
    const opacity = Math.min(baseOpacity + progress * 0.1, 0.82);
    if (heroOverlay) {
      heroOverlay.style.background = `rgba(0, 0, 0, ${opacity})`;
      heroOverlay.style.backdropFilter = `blur(${progress * 5}px)`;
      (heroOverlay.style as any).webkitBackdropFilter = `blur(${progress * 5}px)`;
    }

    if (minimalNav) {
      const navTransitionThreshold = viewportHeight * 0.66;
      const navProgress = Math.min(scrollY / navTransitionThreshold, 1);

      const navGlassBg = document.getElementById('nav-glass-bg');
      if (navGlassBg) {
        navGlassBg.style.backgroundColor = `rgba(0, 0, 0, ${navProgress * 0.05})`;
        navGlassBg.style.backdropFilter = `blur(${navProgress * 2}px)`;
        (navGlassBg.style as any).webkitBackdropFilter = `blur(${navProgress * 2}px)`;
      }

      if (scrollY > 20) minimalNav.classList.add('is-scrolled');
      else minimalNav.classList.remove('is-scrolled');

      // Sync custom user menu glassmorphism with navbar
      const userMenu = document.getElementById('user-menu-popover');
      if (userMenu) {
        userMenu.style.background = `rgba(0, 0, 0, ${navProgress * 0.05})`;
        userMenu.style.backdropFilter = `blur(${navProgress * 2}px)`;
        (userMenu.style as any).webkitBackdropFilter = `blur(${navProgress * 2}px)`;
      }

      // Sync mobile menu overlay glassmorphism with navbar
      const mobileOverlay = document.getElementById('mobile-menu-overlay');
      if (mobileOverlay) {
        mobileOverlay.style.background = `rgba(0, 0, 0, ${navProgress * 0.05})`;
        mobileOverlay.style.backdropFilter = `blur(${navProgress * 2}px)`;
        (mobileOverlay.style as any).webkitBackdropFilter = `blur(${navProgress * 2}px)`;
      }
    }

    if (heroDivider) {
      if (scrollY > 20) heroDivider.classList.add('visible');
      else heroDivider.classList.remove('visible');
    }
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!isTicking) {
        window.requestAnimationFrame(() => {
          applyScrollFrame();
          isTicking = false;
        });
        isTicking = true;
      }
    },
    { passive: true }
  );

  // Initial state
  applyScrollFrame();

  return {
    setBaseOpacity(next: number) {
      if (typeof next === 'number' && Number.isFinite(next)) {
        baseOpacity = Math.max(0, Math.min(0.75, next));
        applyScrollFrame();
      }
    },
  };
}
