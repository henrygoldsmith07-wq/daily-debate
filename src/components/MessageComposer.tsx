"use client";

import { useState, useRef, useEffect } from "react";
import { useSpeechRecognition } from "./useSpeechRecognition";
import { resolveMode } from "@/lib/debateModes";
import { voiceInputEnabled } from "@/lib/featureFlags";
import type { InputMode } from "@/lib/types";
import type { TurnTiming } from "@/lib/speechAnalysis";
import { clearDraft, loadDraft, saveDraft } from "@/lib/composerDraft";
import UiIcon from "@/components/UiIcon";
import DraftCheckPanel from "@/components/DraftCheckPanel";

export interface ComposerSubmitData {
  message: string;
  inputMode: InputMode;
  modeId: string;
  timing: TurnTiming | null;
  elapsedSeconds: number | null;
}

// Text combining for voice dictation, exported so the node-env tests can
// exercise it without a DOM. Dictation appends to what is already written:
// the display joins the typed base, the final transcript and the live interim
// text; a commit joins the base and the final transcript only, because interim
// words were never confirmed by the recogniser.
export function dictationDisplay(base: string, transcript: string, interim: string): string {
  return [base, transcript, interim]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" ");
}

export function dictationCommit(base: string, transcript: string): string {
  return [base, transcript]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" ");
}

// A failed start can leave usedVoice set while the only submitted words are
// the typed base. Label the turn from the dictated text actually submitted:
// confirmed words, or interim words still visible during an active session,
// are voice; a typed-only remainder is text. This keeps failed or empty
// dictation out of the server's speech analysis.
export function dictationSubmissionInputMode(
  usedVoice: boolean,
  dictatedText: string,
): InputMode {
  return usedVoice && dictatedText.trim().length > 0 ? "voice" : "text";
}

export default function MessageComposer({
  onSubmit,
  disabled,
  placeholder,
  modeId = "text",
  startedAtMs = null,
  initialText = "",
  resumeSavedSubmission = false,
  draftKey,
  draftOpponentText,
  draftSuppressKind = null,
}: {
  onSubmit: (data: ComposerSubmitData) => void | boolean | Promise<void | boolean>;
  disabled: boolean;
  placeholder?: string;
  modeId?: string;
  startedAtMs?: number | null;
  initialText?: string;
  resumeSavedSubmission?: boolean;
  /** When set, unsent text survives reloads (this tab only). */
  draftKey?: string;
  /**
   * When provided (solo room only), show the pre-submit draft check against
   * this opponent text. Omitted in PvP and guest surfaces, which keep the
   * plain composer. The check never blocks sending.
   */
  draftOpponentText?: string;
  /** Repair kind under silent retest in this debate; its hint row is hidden. */
  draftSuppressKind?: string | null;
}) {
  const mode = resolveMode(modeId);
  const [text, setText] = useState(() => initialText || (draftKey ? loadDraft(draftKey) : ""));
  useEffect(() => {
    if (draftKey) saveDraft(draftKey, text);
  }, [draftKey, text]);
  const [usedVoice, setUsedVoice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const busy = disabled || submitting;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const voiceStartedAt = useRef<number | null>(null);
  const voiceEndedAt = useRef<number | null>(null);

  // Dictation must never discard what the learner already wrote or said. The
  // base stays fixed for one recognition session. The hook keeps listening
  // true after Stop until the final result and onend arrive, so this base is
  // still the only typed text while the live transcript is being displayed.
  const dictationBaseRef = useRef(text);
  const transcriptRef = useRef("");
  const skipEndCommitRef = useRef(false);
  const wasListeningRef = useRef(false);
  const { supported, listening, stopping, transcript, interim, error: speechError, errorTone: speechErrorTone = "error", start, stop } = useSpeechRecognition({
    onEnd: () => {
      if (voiceStartedAt.current !== null && voiceEndedAt.current === null) voiceEndedAt.current = Date.now();
    },
  });
  const [responseStartedAt, setResponseStartedAt] = useState<number | null>(null);
  const effectiveResponseStartedAt = startedAtMs ?? responseStartedAt;

  // Mirror the latest transcript for the end-of-dictation commit below. This
  // effect is declared first so it runs before that commit in the same flush.
  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  // The hook keeps listening true after Stop until the recogniser's final
  // onresult and onend arrive. This transition therefore commits the latest
  // mirrored transcript for a manual stop, a silence timeout and a mic error.
  // Send releases the hook immediately and uses the skip flag so exactly what
  // was sent remains in the draft, including when that request fails.
  useEffect(() => {
    if (wasListeningRef.current && !listening) {
      if (skipEndCommitRef.current) {
        skipEndCommitRef.current = false;
      } else {
        setText(dictationCommit(dictationBaseRef.current, transcriptRef.current));
      }
    }
    wasListeningRef.current = listening;
  }, [listening]);

  // While listening, including the short finishing window after Stop, text is
  // still the typed base. Mirror it plus the live transcript; only the end
  // transition commits final words, and interim words never enter the draft.
  const displayValue = listening ? dictationDisplay(text, transcript, interim) : text;

  useEffect(() => {
    if (!disabled && !listening) {
      // preventScroll: focusing the composer must not jump a phone past the
      // room's round anchor and the opponent's move on open.
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [disabled, listening]);

  function toggleListening() {
    if (listening) {
      if (stopping) return;
      voiceEndedAt.current = Date.now();
      stop();
    } else {
      setUsedVoice(true);
      dictationBaseRef.current = text;
      transcriptRef.current = "";
      skipEndCommitRef.current = false;
      const wallNow = Date.now();
      voiceStartedAt.current = wallNow;
      voiceEndedAt.current = null;
      if (startedAtMs === null) setResponseStartedAt((current) => current ?? performance.now());
      start();
    }
  }

  function buildTiming(): TurnTiming | null {
    if (!usedVoice || !voiceStartedAt.current) return null;
    const endedAtMs = voiceEndedAt.current ?? Date.now();
    return {
      startedAt: new Date(voiceStartedAt.current).toISOString(),
      endedAt: new Date(endedAtMs).toISOString(),
      durationSeconds: Math.round((endedAtMs - voiceStartedAt.current) / 1000),
    };
  }

  async function submit() {
    const trimmed = displayValue.trim();
    if (!trimmed || busy) return;
    // Capture the mode from the dictated text visible for this submit, before
    // Stop changes listening, and before any await.
    const dictatedText = listening
      ? dictationDisplay("", transcript, interim)
      : transcriptRef.current;
    const inputMode = dictationSubmissionInputMode(usedVoice, dictatedText);
    // Stop the mic before the async parent update remounts this composer on a
    // successful turn. Send releases immediately rather than waiting for the
    // finishing window, and commits exactly what was sent so a failed request
    // keeps the draft. The skip flag keeps the end transition from overwriting
    // it with the pre-send transcript.
    if (listening) {
      skipEndCommitRef.current = true;
      setText(trimmed);
      stop(true);
    }
    setSubmitting(true);
    try {
      const accepted = await onSubmit({
        message: trimmed,
        inputMode,
        modeId,
        timing: inputMode === "voice" ? buildTiming() : null,
        elapsedSeconds: effectiveResponseStartedAt === null
          ? null
          : Math.max(0, Math.round((performance.now() - effectiveResponseStartedAt) / 1000)),
      });
      // Preserve the user's draft when the parent reports a failed request.
      // Losing a response because Wi-Fi dropped is much worse than making the
      // user explicitly retry it.
      if (accepted === false) return;
      setText("");
      if (draftKey) clearDraft(draftKey);
      setUsedVoice(false);
      voiceStartedAt.current = null;
      voiceEndedAt.current = null;
      setResponseStartedAt(null);
      setElapsedSecs(0);
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void submit();
    }
  }

  // Timed modes measure the whole response window, not only microphone time.
  const [elapsedSecs, setElapsedSecs] = useState(0);
  useEffect(() => {
    if (effectiveResponseStartedAt === null || (mode.hardTimeLimitSecs === null && !listening)) return;
    const tick = () => setElapsedSecs(Math.floor((performance.now() - effectiveResponseStartedAt) / 1000));
    const initial = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => { clearTimeout(initial); clearInterval(t); };
  }, [effectiveResponseStartedAt, mode.hardTimeLimitSecs, listening]);

  const isTimed = mode.hardTimeLimitSecs !== null;
  const timeRemaining = (isTimed && mode.hardTimeLimitSecs !== null)
    ? Math.max(0, mode.hardTimeLimitSecs - elapsedSecs)
    : null;
  const timeUrgent = timeRemaining !== null && timeRemaining < 15;
  const timeExpired = !resumeSavedSubmission && timeRemaining === 0;

  return (
    <div className="flex flex-col gap-2 border-t border-[var(--rule)] pt-4">
      {/* Mode badge */}
      <div className="flex items-center gap-2">
        <span
          className="rounded-full px-2 py-0.5 text-xs font-medium"
          style={{ background: `${mode.accent}18`, color: mode.accent }}
        >
          {mode.label}
        </span>
        {isTimed && resumeSavedSubmission ? (
          <span className="text-xs font-medium text-[var(--success)]">✓ response saved</span>
        ) : isTimed ? (
          <span role="timer" className={`tabular text-xs font-medium ${timeUrgent ? "text-[var(--bad)]" : "text-ink3"}`}>
            ⏱ {timeRemaining}s remaining
          </span>
        ) : null}
        {!isTimed && listening && (
          <span className="tabular text-xs text-ink3">{elapsedSecs}s</span>
        )}
      </div>

      <textarea
        ref={textareaRef}
        value={displayValue}
        onChange={(e) => {
          if (startedAtMs === null) setResponseStartedAt((current) => current ?? performance.now());
          setText(e.target.value);
          setUsedVoice(false);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder ?? "Make your case… (Ctrl/⌘+Enter to send)"}
        rows={3}
        maxLength={6000}
        disabled={busy || listening || timeExpired || resumeSavedSubmission}
        aria-label="Your debate response"
        className="w-full resize-none rounded-lg border border-[var(--rule)] bg-transparent px-3 py-2 text-sm disabled:opacity-50"
      />
      {typeof draftOpponentText === "string" && (
        <DraftCheckPanel
          text={displayValue}
          opponentText={draftOpponentText}
          suppressKind={draftSuppressKind}
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          {/* Voice input, on by default where the browser can transcribe
              (Debatable-style voice practice). Browsers without speech
              recognition see nothing rather than a feature they cannot use. */}
          {voiceInputEnabled() && supported && (
            <button
              type="button"
              onClick={toggleListening}
              disabled={busy || stopping || timeExpired || resumeSavedSubmission}
              aria-pressed={listening}
              aria-label={stopping ? "Finishing voice input" : listening ? "Stop listening" : "Start voice input"}
              className={`btn px-3 py-1.5 text-xs disabled:opacity-40 ${listening ? "border border-[var(--bad)] text-[var(--bad)]" : "btn-ghost"}`}
            >
              {listening ? `● Listening… ${elapsedSecs}s` : <span className="inline-flex items-center gap-1.5"><UiIcon name="mic" />Speak instead</span>}
            </button>
          )}
          {stopping && <span className="text-xs text-ink3" role="status">Finishing dictation…</span>}
          {listening && (
            <span className="text-xs text-ink3" data-testid="voice-processor-note">
              Your browser&apos;s speech service turns this into text (in Chrome, that is Google).
            </span>
          )}
          {/* A silence timeout is a notice, not a failure: neutral text with a
              polite status role. Real mic failures stay assertive alerts. */}
          {speechError ? (
            <span
              className={`text-xs ${speechErrorTone === "notice" ? "text-ink3" : "text-[var(--bad)]"}`}
              role={speechErrorTone === "notice" ? "status" : "alert"}
            >
              {speechError}
            </span>
          ) : null}
          {listening && interim ? <span className="text-xs italic text-ink3" aria-live="polite">{interim}</span> : null}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-ink2 tabular">
            {displayValue.trim().length > 0 ? `${displayValue.trim().split(/\s+/).length} words` : ""}
          </span>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !displayValue.trim() || timeExpired}
            className="btn btn-primary room-send px-5 py-2.5 text-sm disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>
      {timeExpired ? (
        <p className="text-xs text-[var(--bad)]" role="status">
          Time expired for {mode.label}. Switch to another mode to continue this round.
        </p>
      ) : null}
    </div>
  );
}
