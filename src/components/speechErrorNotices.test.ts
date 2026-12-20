import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { speechErrorNotice } from "./useSpeechRecognition";

// The Web Speech API spec (webaudio.github.io/web-speech-api, §4.1.6
// SpeechRecognitionErrorCode) defines what each error code means. Before this
// fix the hook showed one generic "check permissions" line for every code, so
// a normal thinking pause (no-speech) blamed the learner's permissions and an
// intentional abort (aborted) raised a scary error. These tests pin the honest
// mapping and the wiring that feeds the event's code into it.

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

describe("speechErrorNotice mapping (spec codes)", () => {
  it("treats a silence timeout as a neutral notice, not an error", () => {
    const notice = speechErrorNotice("no-speech");
    expect(notice?.tone).toBe("notice");
    expect(notice?.message).toMatch(/no speech/i);
    expect(notice?.message).not.toMatch(/permission/i);
  });

  it("reports an intentional abort as nothing at all", () => {
    expect(speechErrorNotice("aborted")).toBeNull();
  });

  it("names blocked microphone access for not-allowed and service-not-allowed", () => {
    for (const code of ["not-allowed", "service-not-allowed"]) {
      const notice = speechErrorNotice(code);
      expect(notice?.tone).toBe("error");
      expect(notice?.message).toMatch(/microphone access is blocked/i);
    }
  });

  it("names a missing microphone for audio-capture", () => {
    const notice = speechErrorNotice("audio-capture");
    expect(notice?.tone).toBe("error");
    expect(notice?.message).toMatch(/no microphone/i);
  });

  it("names the connection for network", () => {
    const notice = speechErrorNotice("network");
    expect(notice?.tone).toBe("error");
    expect(notice?.message).toMatch(/connection/i);
  });

  it("names the language for language-not-supported", () => {
    const notice = speechErrorNotice("language-not-supported");
    expect(notice?.tone).toBe("error");
    expect(notice?.message).toMatch(/language/i);
  });

  it("names the unsupported speech pattern for phrases-not-supported", () => {
    // Spec §4.1.6: the recognition model does not support phrases for
    // contextual biasing. Nothing to do with permissions, so the message
    // must not blame them.
    const notice = speechErrorNotice("phrases-not-supported");
    expect(notice?.tone).toBe("error");
    expect(notice?.message).toMatch(/speech pattern/i);
    expect(notice?.message).not.toMatch(/permission/i);
  });

  it("keeps a cause-neutral fallback for unknown, legacy or missing codes", () => {
    for (const code of ["something-new", "bad-grammar", undefined, null]) {
      const notice = speechErrorNotice(code);
      expect(notice?.tone).toBe("error");
      expect(notice?.message.length).toBeGreaterThan(0);
      // The old fallback said "check permissions" for every unmapped code,
      // blaming the learner for a cause the app cannot know. A fallback must
      // name no cause at all and still offer the typed path.
      expect(notice?.message).not.toMatch(/permission/i);
      expect(notice?.message).toMatch(/type/i);
    }
  });

  it("always offers the typed path", () => {
    for (const code of ["no-speech", "not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported", "phrases-not-supported", "unknown"]) {
      expect(speechErrorNotice(code)?.message).toMatch(/type/i);
    }
  });
});

describe("wiring guards", () => {
  it("the hook reads the error event's code, not a fixed message", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    expect(s).toMatch(/recognition\.onerror = \(event[^)]*\) => \{/);
    expect(s).toContain("speechErrorNotice(event");
    expect(s).not.toContain('setError("Mic error — check permissions and try again, or type.");');
  });

  it("the hook returns the tone so the composer can render it honestly", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    expect(s).toContain("errorTone");
  });

  it("the composer renders a notice as a polite status and an error as an alert", () => {
    const s = source("src/components/MessageComposer.tsx");
    expect(s).toContain('speechErrorTone === "notice" ? "status" : "alert"');
  });
});

// A synchronous throw from recognition.start() is a state error, not a
// permissions failure. The Web Speech API spec (webaudio.github.io/web-speech-api,
// start() steps) and MDN (SpeechRecognition.start() exceptions) define the
// synchronous throws as InvalidStateError: already started, document not
// fully active, or an unusable audioTrack. A blocked microphone is not a
// synchronous throw at all; it arrives asynchronously as an onerror code
// ("not-allowed"), which speechErrorNotice already words honestly above.
// Before this fix the start() catch still blamed permissions, a cause a
// synchronous throw cannot indicate.
describe("start() failure honesty", () => {
  function startTail(): string {
    const s = source("src/components/useSpeechRecognition.ts");
    return s.slice(
      s.indexOf("recognition.start();"),
      s.indexOf("}, [lang, onEnd, clearStopWatchdog]);"),
    );
  }

  it("never blames permissions for a synchronous start() throw and keeps the typed path", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    expect(s).not.toContain("Could not start microphone");
    const m = startTail().match(/setError\("([^"]+)"\)/);
    expect(m).not.toBeNull();
    expect(m?.[1]).not.toMatch(/permission/i);
    expect(m?.[1]).toMatch(/type/i);
  });

  it("releases the failed session so no late event or unmount cleanup can touch it", () => {
    const tail = startTail();
    expect(tail).toContain("recognition.onresult = null;");
    expect(tail).toContain("recognition.onend = null;");
    expect(tail).toContain("recognition.onerror = null;");
    expect(tail).toContain("recognitionRef.current = null;");
    expect(tail).toMatch(/setListening\(false\);\s*setStopping\(false\);/);
  });
});
