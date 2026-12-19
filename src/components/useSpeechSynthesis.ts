"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

function subscribeNoop() {
  return () => {};
}

/**
 * Watchdogs for speech engines that accept `speak()` but never settle
 * (observed in headless Chromium on Windows: `speechSynthesis` exists, and an
 * utterance either never starts, or starts and then never fires `onend` —
 * `speechSynthesis.speaking` stays true forever). The debate room holds its
 * response clock open while the opponent "speaks", so a wedged engine would
 * leave the composer disabled for the rest of the debate. Speech is optional,
 * so it must never wedge the room. Measured healthy timings the bounds are
 * built from: a real engine starts in ~0.3-0.5s and fires word `boundary`
 * events every ~0.1-0.3s while reading.
 *
 *   - SPEECH_START_TIMEOUT_MS: if the utterance has not started within this
 *     window, no audio is coming — cancel and open the response clock;
 *   - SPEECH_SPEAKING_IDLE_MS: once started, any word boundary re-arms this
 *     idle timer; if neither an end nor a boundary arrives within it, the
 *     engine is stalled (silent mid-utterance) — cancel and open the clock.
 *     A healthy engine never trips it; a stalled one releases the room in
 *     seconds instead of holding the composer until the debate ends.
 */
export const SPEECH_START_TIMEOUT_MS = 1_200;
export const SPEECH_SPEAKING_IDLE_MS = 2_500;

export function useSpeechSynthesis() {
  const supported = useSyncExternalStore(
    subscribeNoop,
    () => typeof window !== "undefined" && "speechSynthesis" in window,
    () => false,
  );

  const speak = useCallback((text: string, onDone?: () => void) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onDone?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1;
    let settled = false;
    let started = false;
    const startTimer = setTimeout(() => {
      if (started || settled) return;
      // The engine accepted the utterance but never started it: no audio is
      // coming (cancel also clears any queued-but-silent utterance so it
      // cannot start over the next turn). Open the response clock.
      window.speechSynthesis.cancel();
      finish();
    }, SPEECH_START_TIMEOUT_MS);
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const clearTimers = () => {
      if (startTimer) clearTimeout(startTimer);
      if (idleTimer) clearTimeout(idleTimer);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimers();
      onDone?.();
    };
    utterance.onstart = () => {
      if (settled) return;
      started = true;
      if (startTimer) clearTimeout(startTimer);
      // Reading has begun: hold the clock only while the engine keeps
      // showing signs of life (word boundaries), never for a silent stall.
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (settled) return;
        window.speechSynthesis.cancel();
        finish();
      }, SPEECH_SPEAKING_IDLE_MS);
    };
    utterance.onboundary = () => {
      if (settled) return;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (settled) return;
        window.speechSynthesis.cancel();
        finish();
      }, SPEECH_SPEAKING_IDLE_MS);
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  }, []);

  const cancel = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  // Stop reading aloud when the speaker leaves the page; otherwise the
  // opponent's turn keeps talking into a component that no longer exists.
  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  return { supported, speak, cancel };
}
