import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The debate room holds its response clock open while the opponent is read
// aloud. A speech engine that accepts speak() but never fires lifecycle
// events (observed in headless Chromium on Windows) would otherwise leave
// the composer disabled for the rest of the debate. These guards pin the
// watchdogs that make optional speech unable to wedge the room.

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

describe("speech synthesis watchdogs", () => {
  const s = source("src/components/useSpeechSynthesis.ts");

  it("tracks whether the utterance actually started (onstart handler)", () => {
    expect(s).toContain("utterance.onstart");
  });

  it("bounds a never-starting utterance with a start watchdog that opens the clock", () => {
    expect(s).toMatch(/SPEECH_START_TIMEOUT_MS\s*=\s*[0-9_]{3,}/);
    expect(s).toMatch(/setTimeout\(\s*\(\) => \{[\s\S]*?speechSynthesis\.cancel\(\);[\s\S]*?finish\(\);[\s\S]*?\}, SPEECH_START_TIMEOUT_MS\)/);
  });

  it("bounds a mid-speech stall: word boundaries re-arm an idle timer that opens the clock", () => {
    expect(s).toMatch(/SPEECH_SPEAKING_IDLE_MS\s*=\s*[0-9_]{3,}/);
    expect(s).toContain("utterance.onboundary");
    expect(s).toMatch(/idleTimer = setTimeout\(\s*\(\) => \{[\s\S]*?speechSynthesis\.cancel\(\);[\s\S]*?finish\(\);[\s\S]*?\}, SPEECH_SPEAKING_IDLE_MS\)/);
  });

  it("clears both watchdog timers once the utterance settles", () => {
    expect(s).toMatch(/if \(startTimer\) clearTimeout\(startTimer\);/);
    expect(s).toMatch(/if \(idleTimer\) clearTimeout\(idleTimer\);/);
  });

  it("the debate room still disables the composer while the opponent speaks", () => {
    const panel = source("src/components/debate/DebateLivePanel.tsx");
    expect(panel).toMatch(/disabled=\{sending \|\| opponentSpeaking/);
  });
});
