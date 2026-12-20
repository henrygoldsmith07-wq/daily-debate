import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MessageComposer, { dictationCommit, dictationDisplay } from "./MessageComposer";

// Voice dictation must never discard what the learner already wrote or said.
// Before this fix the textarea mirrored only the live transcript while
// listening, so starting dictation hid typed text and stopping overwrote it,
// and a mic that ended on its own (silence timeout) or errored (permission,
// network) reverted the display to the pre-dictation text, losing the dictated
// words. The combining rules below are the fix; the composer wires them into
// the display, the stop button, the end-of-dictation effect and the submit
// path. Node env has no DOM, so the click-level walk itself is not run here;
// the listening display is verified through a mocked speech hook.

const mic = vi.hoisted(() => ({
  listening: false,
  stopping: false,
  transcript: "",
  interim: "",
  error: null as string | null,
  errorTone: "error" as string,
}));

vi.mock("./useSpeechRecognition", () => ({
  useSpeechRecognition: () => ({
    supported: true,
    listening: mic.listening,
    stopping: mic.stopping,
    transcript: mic.transcript,
    interim: mic.interim,
    error: mic.error,
    errorTone: mic.errorTone,
    start: () => {},
    stop: () => {},
    resetTranscript: () => {},
  }),
}));

afterEach(() => {
  mic.listening = false;
  mic.stopping = false;
  mic.transcript = "";
  mic.interim = "";
  mic.error = null;
  mic.errorTone = "error";
});

describe("dictation display while listening", () => {
  it("appends the transcript to typed text instead of replacing it", () => {
    expect(dictationDisplay("Tariffs raise prices", "because consumers pay", "")).toBe(
      "Tariffs raise prices because consumers pay",
    );
  });

  it("shows interim words after the final transcript", () => {
    expect(dictationDisplay("Base", "final words", "interim fra")).toBe("Base final words interim fra");
  });

  it("keeps the pure-voice display unchanged when nothing was typed", () => {
    expect(dictationDisplay("", "final words", "interim")).toBe("final words interim");
    expect(dictationDisplay("", "final words", "")).toBe("final words");
    expect(dictationDisplay("", "", "")).toBe("");
  });

  it("never returns whitespace-only text", () => {
    expect(dictationDisplay(" ", " ", " ")).toBe("");
  });
});

describe("dictation commit when the mic ends", () => {
  it("keeps typed text and adds the final transcript", () => {
    expect(dictationCommit("Typed base", "dictated words")).toBe("Typed base dictated words");
  });

  it("commits a pure-voice dictation unchanged", () => {
    expect(dictationCommit("", "dictated words")).toBe("dictated words");
  });

  it("keeps the typed text when the mic ends before any words arrive", () => {
    expect(dictationCommit("Typed base", "")).toBe("Typed base");
  });

  it("drops unconfirmed interim words and edge whitespace", () => {
    expect(dictationCommit("  Typed base  ", "  dictated words  ")).toBe("Typed base dictated words");
    expect(dictationCommit("   ", "  ")).toBe("");
  });
});

describe("MessageComposer wiring", () => {
  it("still shows typed text in the textarea when not listening", () => {
    const html = renderToStaticMarkup(
      <MessageComposer onSubmit={() => {}} disabled={false} initialText="Typed base" />,
    );
    expect(html).toContain("Typed base");
  });

  it("shows typed text plus the live transcript while listening, not a replacement", () => {
    mic.listening = true;
    mic.transcript = "dictated words";
    mic.interim = "interim fra";
    const html = renderToStaticMarkup(
      <MessageComposer onSubmit={() => {}} disabled={false} initialText="Typed base" />,
    );
    expect(html).toContain("Typed base dictated words interim fra");
  });

  it("shows only the transcript while listening when nothing was typed", () => {
    mic.listening = true;
    mic.transcript = "dictated words";
    const html = renderToStaticMarkup(<MessageComposer onSubmit={() => {}} disabled={false} />);
    expect(html).toContain("dictated words");
    expect(html).not.toContain("Typed base");
  });
});

describe("dictation finishing window", () => {
  it("keeps typed and dictated words visible while the final result is pending", () => {
    mic.listening = true;
    mic.stopping = true;
    mic.transcript = "dictated words";
    const html = renderToStaticMarkup(
      <MessageComposer onSubmit={() => {}} disabled={false} initialText="Typed base" />,
    );
    expect(html).toContain("Typed base dictated words");
    expect(html).toContain("Finishing dictation");
    expect(html).toContain("Finishing voice input");
  });
});

describe("dictation error honesty", () => {
  it("renders a silence timeout as a neutral notice, not an alert", () => {
    mic.error = "No speech heard, so dictation stopped. Try again, or type.";
    mic.errorTone = "notice";
    const html = renderToStaticMarkup(<MessageComposer onSubmit={() => {}} disabled={false} />);
    expect(html).toContain("No speech heard, so dictation stopped.");
    expect(html).toContain('role="status"');
    expect(html).toContain("text-ink3");
    expect(html).not.toContain('role="alert"');
  });

  it("renders a real mic failure as an assertive alert", () => {
    mic.error = "Microphone access is blocked. Allow it in your browser settings, or type your response.";
    mic.errorTone = "error";
    const html = renderToStaticMarkup(<MessageComposer onSubmit={() => {}} disabled={false} />);
    expect(html).toContain("Microphone access is blocked.");
    expect(html).toContain('role="alert"');
    expect(html).toContain("text-[var(--bad)]");
  });
});
