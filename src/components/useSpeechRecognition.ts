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
// The spec's SpeechRecognitionErrorEvent. `error` is the machine code mapped
// to honest UI words below; `message` is implementation-specific and the spec
// says it is intended for debugging, not for the application UI.
interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message: string;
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
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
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

export type SpeechErrorTone = "error" | "notice";

export interface SpeechErrorNotice {
  message: string;
  tone: SpeechErrorTone;
}

// Honest words for each Web Speech API error code (spec enum
// SpeechRecognitionErrorCode, webaudio.github.io/web-speech-api §4.1.6).
// Before this mapping every code showed one generic "check permissions"
// line, so a normal thinking pause blamed the learner's permissions. A
// silence timeout ("no-speech") is a pause, not a failure, so it renders as
// a neutral notice; an intentional abort ("aborted") reports nothing. Every
// real failure still offers the typed path, and words the recogniser already
// confirmed are kept by the composer's end transition either way. The
// fallback for unknown, legacy or missing codes names no cause at all (it
// says only that dictation stopped and offers the typed path), so it can
// never blame permissions for a failure the app cannot diagnose.
export function speechErrorNotice(code: string | null | undefined): SpeechErrorNotice | null {
  switch (code) {
    case "no-speech":
      return { tone: "notice", message: "No speech heard, so dictation stopped. Try again, or type." };
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return { tone: "error", message: "Microphone access is blocked. Allow it in your browser settings, or type your response." };
    case "audio-capture":
      return { tone: "error", message: "No microphone was found. Connect one, or type your response." };
    case "network":
      return { tone: "error", message: "The speech service could not be reached. Check your connection and try again, or type." };
    case "language-not-supported":
      return { tone: "error", message: "Dictation does not support this language. Type your response instead." };
    case "phrases-not-supported":
      return { tone: "error", message: "Dictation does not support that speech pattern. Try again, or type your response." };
    default:
      return { tone: "error", message: "Dictation stopped unexpectedly. Try again, or type your response." };
  }
}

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
  const [errorTone, setErrorTone] = useState<SpeechErrorTone>("error");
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
    setErrorTone("error");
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
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      clearStopWatchdog();
      const notice = speechErrorNotice(event?.error);
      setError(notice ? notice.message : null);
      setErrorTone(notice?.tone ?? "error");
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
      // A synchronous throw from start() is a state error, not a permissions
      // failure: the Web Speech API spec and MDN define the synchronous
      // throws as InvalidStateError (already started, document not fully
      // active, unusable audioTrack), while a blocked microphone arrives
      // asynchronously as an onerror code ("not-allowed") that
      // speechErrorNotice already words honestly. So this catch names no
      // cause the app cannot diagnose, still offers the typed path, and
      // releases the failed session (detach the handlers, clear the ref,
      // best-effort abort) so no late event or the unmount cleanup can
      // touch it and no capture is left open.
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognitionRef.current = null;
      try {
        recognition.abort();
      } catch {
        // The recogniser never started; there is nothing to abort.
      }
      setError("Dictation could not start. Try again, or type your response.");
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

  return { supported, listening, stopping, transcript, interim, error, errorTone, start, stop, resetTranscript: () => { setTranscript(""); setInterim(""); setError(null); setErrorTone("error"); } };
}
