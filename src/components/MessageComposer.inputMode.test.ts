import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dictationSubmissionInputMode } from "./MessageComposer";

function composerSource(): string {
  return readFileSync(path.join(process.cwd(), "src/components/MessageComposer.tsx"), "utf8");
}

describe("dictation submission input mode", () => {
  it("keeps a typed-only answer as text after a failed or empty dictation attempt", () => {
    // The old path set usedVoice before start(), so a synchronous start()
    // failure could submit the untouched typed base as voice with timing.
    expect(dictationSubmissionInputMode(true, "")).toBe("text");
    expect(dictationSubmissionInputMode(true, "   ")).toBe("text");
  });

  it("marks confirmed dictated words as voice after the mic ends", () => {
    expect(dictationSubmissionInputMode(true, "dictated words")).toBe("voice");
  });

  it("marks visible interim dictation as voice before final results arrive", () => {
    expect(dictationSubmissionInputMode(true, "interim fra")).toBe("voice");
  });

  it("keeps manual typing as text even after an earlier voice session", () => {
    expect(dictationSubmissionInputMode(false, "dictated words")).toBe("text");
  });
});

describe("dictation submission wiring", () => {
  it("uses the submitted dictated text for both the API label and speech timing", () => {
    const source = composerSource();
    const submit = source.slice(
      source.indexOf("async function submit()"),
      source.indexOf("function handleKeyDown"),
    );
    expect(submit).toContain('const dictatedText = listening');
    expect(submit).toContain('? dictationDisplay("", transcript, interim)');
    expect(submit).toContain(': transcriptRef.current;');
    expect(submit).toContain('const inputMode = dictationSubmissionInputMode(usedVoice, dictatedText);');
    expect(submit).toContain("inputMode,");
    expect(submit).toContain('timing: inputMode === "voice" ? buildTiming() : null');
    expect(submit).not.toContain('inputMode: usedVoice ? "voice" : "text"');
    expect(submit).not.toContain("timing: usedVoice ? buildTiming() : null");
  });
});
