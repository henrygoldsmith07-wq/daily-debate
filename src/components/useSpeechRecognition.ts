"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Minimal ambient shape for the (non-standard, Chrome-only) Web Speech API
// Safari/Firefox: no SpeechRecognition — composer shows dictation + paste + keyboard path instead. —
// not part of TypeScript's DOM lib.
interface SpeechRecognitionResultLike {
  transcript: string;
}
interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<ArrayLike<SpeechRecognitionResultLike>>;
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function subscribeNoop() {
  return () => {};
}

// Upper bound for the finishing state after a normal Stop. Chrome usually
// fires onend within about a second of stop(), but a browser that never fires
// onend or onerror must not leave the learner trapped with the textarea and
// mic disabled. When the bound releases the state, the composer's listening
// transition commits the transcript received so far, so confirmed words are
// kept and only unconfirmed interim words are dropped.
export const FINISHING_STATE_TIMEOUT_MS = 5000;

export function useSpeechRecognition(opts?: { lang?: string; onEnd?: () => void }) {
  const lang = opts?.lang ?? "en-US";
  const onEnd = opts?.onEnd;
  const supported = useSyncExternalStore(
    subscribeNoop,
    () => getSpeechRecognitionCtor() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const stopWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearStopWatchdog = useCallback(() => {
    if (stopWatchdogRef.current !== null) {
      clearTimeout(stopWatchdogRef.current);
      stopWatchdogRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError("Speech recognition not supported in this browser — try Chrome/Edge, or type your response.");
      return;
    }
    setError(null);
    clearStopWatchdog();
    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      // Ignore late events from a session that has already been replaced.
      if (recognitionRef.current !== recognition) return;
      let combined = "";
      let interimText = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const r = event.results[i] as unknown as { isFinal?: boolean } & ArrayLike<SpeechRecognitionResultLike>;
        const text = (r[0] as SpeechRecognitionResultLike)?.transcript ?? "";
        if (r.isFinal) combined += text + " ";
        else interimText += text;
      }
      if (combined) setTranscript((prev) => (prev ? prev + " " : "") + combined.trim());
      setInterim(interimText);
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      clearStopWatchdog();
      setListening(false);
      setStopping(false);
      onEnd?.();
    };
    recognition.onerror = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      clearStopWatchdog();
      setError("Mic error — check permissions and try again, or type.");
      setListening(false);
      setStopping(false);
      onEnd?.();
    };
    recognitionRef.current = recognition;
    setTranscript("");
    setInterim("");
    setStopping(false);
    setListening(true);
    try {
      recognition.start();
    } catch {
      setError("Could not start microphone — check permissions.");
      setListening(false);
      setStopping(false);
    }
  }, [lang, onEnd, clearStopWatchdog]);

  // A normal stop stays in the finishing state until onend so the final result
  // is not dropped. Send uses immediate=true to release the composer at once.
  // The watchdog bounds that wait: a browser that never fires onend or onerror
  // after stop() releases the state instead of disabling the composer forever.
  const stop = useCallback((immediate = false) => {
    const recognition = recognitionRef.current;
    if (!recognition) {
      clearStopWatchdog();
      setListening(false);
      setStopping(false);
      return;
    }
    if (immediate) {
      clearStopWatchdog();
      setListening(false);
      setStopping(false);
    } else {
      setStopping(true);
      clearStopWatchdog();
      stopWatchdogRef.current = setTimeout(() => {
        stopWatchdogRef.current = null;
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        // Detach the stale session so its late events cannot touch a newer
        // one, and abort so no audio capture is left open.
        recognition.onresult = null;
        recognition.onend = null;
        recognition.onerror = null;
        try {
          recognition.abort();
        } catch {
          // The recogniser is already gone; releasing the state is enough.
        }
        setListening(false);
        setStopping(false);
        onEnd?.();
      }, FINISHING_STATE_TIMEOUT_MS);
    }
    try {
      recognition.stop();
    } catch {
      clearStopWatchdog();
      setListening(false);
      setStopping(false);
      onEnd?.();
    }
  }, [onEnd, clearStopWatchdog]);

  // A live mic must never outlive the component. The debate composer is keyed
  // by round, so a successful send unmounts it mid-dictation; without this
  // cleanup the browser keeps capturing audio with no on-screen indicator.
  useEffect(() => () => {
    clearStopWatchdog();
    recognitionRef.current?.stop();
  }, [clearStopWatchdog]);

  return { supported, listening, stopping, transcript, interim, error, start, stop, resetTranscript: () => { setTranscript(""); setInterim(""); setError(null); } };
}
