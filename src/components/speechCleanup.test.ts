import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

describe("speech lifecycle cleanup", () => {
  it("stops a live microphone when the recognition hook unmounts", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    expect(s).toContain("useEffect");
    expect(s).toMatch(/useEffect\(\(\) => \(\) => \{[\s\S]{0,200}?recognitionRef\.current\?\.stop\(\);[\s\S]{0,80}?\}, \[clearStopWatchdog\]\)/);
  });

  it("cancels speech synthesis when the speaker unmounts", () => {
    const s = source("src/components/useSpeechSynthesis.ts");
    expect(s).toContain("useEffect");
    expect(s).toMatch(/useEffect\(\(\) => \(\) => \{[\s\S]{0,200}speechSynthesis\.cancel\(\)/);
  });

  it("releases dictation immediately before a send remounts the composer", () => {
    const s = source("src/components/MessageComposer.tsx");
    const submit = s.slice(s.indexOf("async function submit()"), s.indexOf("function handleKeyDown"));
    expect(submit).toMatch(/setText\(trimmed\);\s*stop\(true\);/);
    expect(submit.indexOf("stop(true)")).toBeLessThan(submit.indexOf("await onSubmit"));
  });

  it("keeps a normal Stop open until the final result and end event", () => {
    const hook = source("src/components/useSpeechRecognition.ts");
    const composer = source("src/components/MessageComposer.tsx");
    expect(hook).toMatch(/const stop = useCallback\(\(immediate = false\) => \{/);
    expect(hook).toMatch(/if \(immediate\) \{\s*clearStopWatchdog\(\);\s*setListening\(false\);\s*setStopping\(false\);\s*\}\s*else \{\s*setStopping\(true\);/);
    expect(hook).toMatch(/recognition\.onend = \(\) => \{\s*if \(recognitionRef\.current !== recognition\) return;\s*recognitionRef\.current = null;\s*clearStopWatchdog\(\);\s*setListening\(false\);\s*setStopping\(false\);/);
    expect(hook).toMatch(/recognition\.onerror = \([^)]*\) => \{[\s\S]{0,400}?setListening\(false\);\s*setStopping\(false\);/);
    const toggle = composer.slice(composer.indexOf("function toggleListening()"), composer.indexOf("function buildTiming"));
    expect(toggle).toContain("stop();");
    expect(toggle).not.toContain("stop(true)");
    expect(toggle).not.toContain("setText(");
  });

  it("shows and announces the finishing state while the final result is pending", () => {
    const composer = source("src/components/MessageComposer.tsx");
    expect(composer).toContain("disabled={busy || stopping || timeExpired || resumeSavedSubmission}");
    expect(composer).toContain('aria-label={stopping ? "Finishing voice input"');
    expect(composer).toContain('role="status">Finishing dictation…</span>');
  });

  it("bounds the finishing state so a missing end event cannot trap the composer", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    const m = s.match(/export const FINISHING_STATE_TIMEOUT_MS = (\d+);/);
    expect(m).not.toBeNull();
    const ms = Number(m?.[1]);
    expect(ms).toBeGreaterThanOrEqual(1000);
    expect(ms).toBeLessThanOrEqual(10000);
    const stopBody = s.slice(s.indexOf("const stop = useCallback"), s.indexOf("// A live mic must never outlive"));
    expect(stopBody).toContain("stopWatchdogRef.current = setTimeout(() => {");
    expect(stopBody).toContain("}, FINISHING_STATE_TIMEOUT_MS);");
    expect(stopBody).toMatch(/setListening\(false\);\s*setStopping\(false\);\s*onEnd\?\.\(\);/);
  });

  it("releases the composer and detaches the stale session when the watchdog fires", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    const watchdog = s.slice(
      s.indexOf("stopWatchdogRef.current = setTimeout"),
      s.indexOf("}, FINISHING_STATE_TIMEOUT_MS);"),
    );
    expect(watchdog).toContain("if (recognitionRef.current !== recognition) return;");
    expect(watchdog).toContain("recognitionRef.current = null;");
    expect(watchdog).toContain("recognition.onresult = null;");
    expect(watchdog).toContain("recognition.onend = null;");
    expect(watchdog).toContain("recognition.onerror = null;");
    expect(watchdog).toContain("recognition.abort();");
    expect(watchdog).toMatch(/setListening\(false\);\s*setStopping\(false\);\s*onEnd\?\.\(\);/);
  });

  it("clears the finishing watchdog on every exit path", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    const onend = s.slice(s.indexOf("recognition.onend ="), s.indexOf("recognition.onerror ="));
    const onerror = s.slice(s.indexOf("recognition.onerror ="), s.indexOf("recognitionRef.current = recognition;"));
    const startBody = s.slice(s.indexOf("const start = useCallback"), s.indexOf("recognition.onresult ="));
    const stopBody = s.slice(s.indexOf("const stop = useCallback"), s.indexOf("// A live mic must never outlive"));
    const unmount = s.slice(s.lastIndexOf("useEffect(() => () => {"));
    expect(onend).toContain("clearStopWatchdog();");
    expect(onerror).toContain("clearStopWatchdog();");
    expect(startBody).toContain("clearStopWatchdog();");
    expect(stopBody).toMatch(/if \(immediate\) \{\s*clearStopWatchdog\(\);/);
    expect(stopBody).toMatch(/if \(!recognition\) \{\s*clearStopWatchdog\(\);/);
    expect(stopBody).toMatch(/catch \{\s*clearStopWatchdog\(\);/);
    expect(unmount).toContain("clearStopWatchdog();");
  });

  it("ignores late events from a recognition session that has been replaced", () => {
    const s = source("src/components/useSpeechRecognition.ts");
    const onresult = s.slice(s.indexOf("recognition.onresult ="), s.indexOf("recognition.onend ="));
    const onend = s.slice(s.indexOf("recognition.onend ="), s.indexOf("recognition.onerror ="));
    const onerror = s.slice(s.indexOf("recognition.onerror ="), s.indexOf("recognitionRef.current = recognition;"));
    for (const block of [onresult, onend, onerror]) {
      expect(block).toContain("if (recognitionRef.current !== recognition) return;");
    }
  });
});
