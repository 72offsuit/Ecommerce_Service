"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

function subscribeEnvironment(onChange: () => void) {
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  motion?.addEventListener("change", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    motion?.removeEventListener("change", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

function environmentPausesRotation() {
  return document.hidden || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

export default function useHeroCarousel(count: number, interactionLocked: boolean) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoplayEnabled, setAutoplayEnabled] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const environmentPaused = useSyncExternalStore(subscribeEnvironment, environmentPausesRotation, () => true);
  const rotating = autoplayEnabled && !hovered && !focused && !environmentPaused && !interactionLocked;

  useEffect(() => {
    if (!rotating || count < 2) return;
    const timer = window.setTimeout(() => setActiveIndex((index) => (index + 1) % count), 5000);
    return () => window.clearTimeout(timer);
  }, [activeIndex, rotating, count]);

  return {
    activeIndex,
    autoplayEnabled,
    rotating,
    setHovered,
    setFocused,
    toggleAutoplay: () => setAutoplayEnabled((enabled) => !enabled),
    showSlide: (index: number) => setActiveIndex((index + count) % count),
  };
}
