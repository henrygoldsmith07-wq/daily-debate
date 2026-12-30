import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import GuestArena, { GuestArenaSession } from "./GuestArena";
import { encodeGuestArenaProgress, GUEST_ARENA_STORAGE_KEY } from "@/lib/guestLoop";

// First-visit snags a new user hits on the guest page. The hydrated session is
// rendered statically (node env): a stubbed sessionStorage restores a later
// stage the way a reload does. The default export keeps the server home on its
// first render, so it must not read storage until hydration.

const FLAG = "NEXT_PUBLIC_EXPERIMENTAL_SURFACES";

const LIVE = { title: "Should cities ban private cars from their centres?", prompt: "Weigh access against air.", category: "Policy" };

function renderAtStage(
  progress: Parameters<typeof encodeGuestArenaProgress>[0] | null,
  live: typeof LIVE | null = null,
): string {
  if (progress) {
    vi.stubGlobal("window", {
      location: { href: "http://localhost/" },
      sessionStorage: {
        getItem: (key: string) => (key === GUEST_ARENA_STORAGE_KEY ? encodeGuestArenaProgress(progress) : null),
        setItem: () => {},
        removeItem: () => {},
      },
    });
  }
  return renderToStaticMarkup(<GuestArenaSession canRestore validation={null} liveMotion={live} />);
}

describe("GuestArena first visit", () => {
  const previous = process.env[FLAG];
  afterEach(() => {
    vi.unstubAllGlobals();
    if (previous === undefined) delete process.env[FLAG];
    else process.env[FLAG] = previous;
  });

  it("puts the margin repair example before the motion card, with the loop path after Start", () => {
    const html = renderAtStage(null);
    // The illustrative repair is the first-screen signature: shown before the
    // visitor must commit to a side, not buried under the motion card.
    expect(html.indexOf("One move can change your case.")).toBeGreaterThan(-1);
    expect(html.indexOf("One move can change your case.")).toBeLessThan(html.indexOf("Start a free practice"));
    // The three-step path confirms the loop after the action instead of
    // pushing the Start button down the phone screen.
    expect(html.indexOf("Repair one move")).toBeGreaterThan(html.indexOf("Start a free practice"));
    // No decorative welcome eyebrow or duplicated facts row above the headline.
    expect(html).not.toContain("A little practice. A clearer point.");
    // The guest card carries no rotating daily accent hue.
    expect(html).not.toContain("has-daily-accent");
    // Time and no-account reassurance lives once, under the Start button.
    expect(html).toContain("No account needed. No timer");
    // The account block ends with a sign-up CTA that opens the Create account tab.
    expect(html).toContain("Create a free account");
    expect(html).toContain('href="/login?mode=signup"');
  });

  it("stamps the guest motion card with the day's number", () => {
    const html = renderAtStage(null);
    expect(html).toContain('data-testid="home-motion-daynum"');
    expect(html).toMatch(/No\. \d+/);
  });

  it("gives the guest home a public footer with the legal routes and the schools link", () => {
    const html = renderAtStage(null);
    expect(html).toContain('data-testid="public-footer"');
    expect(html).toContain('href="/schools"');
    expect(html).toContain("For schools and clubs");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it("does not advertise parked PvP on the guest home when the flag is off", () => {
    delete process.env[FLAG];
    const html = renderAtStage(null);
    expect(html).toContain("With an account");
    expect(html).not.toContain("Player vs Player");
    expect(html).not.toContain("Debate other people");
  });

  it("does not overclaim what guest practice checks or what an account measures", () => {
    delete process.env[FLAG];
    const html = renderAtStage(null).toLowerCase();
    expect(html).not.toContain("each round is scored on the same seven");
    expect(html).not.toContain("real skill measurement");
    expect(html).not.toContain("every rep");
    expect(html).not.toContain("argument graph");
    expect(html).not.toContain("observable strength");
  });

  it("labels the auto-assign side option as the app choosing", () => {
    const html = renderAtStage(null);
    expect(html).toContain("Pick for me");
    expect(html).not.toContain("Pick my side");
  });

  it("does not let an unanswered retest be finished as 'not observed'", () => {
    const today = new Date().toISOString().slice(0, 10);
    const html = renderAtStage({
      version: 1,
      motionDate: today,
      stage: "retest",
      side: "for",
      responses: ["one", "two", "three"],
      repair: { kind: "evidence", label: "Evidence", text: "According to a named study, this holds.", succeeded: true },
      retestDemonstrated: null,
    });
    expect(html).toContain("Now argue it again");
    expect(html).not.toContain("Finish guest practice");
    expect(html).toContain("Back to my result");
    // Sign-up CTAs open the Create account tab.
    expect(html).toContain('href="/login?mode=signup"');
  });

  it("keeps a restored failed repair editable instead of unlocking the retest", () => {
    const today = new Date().toISOString().slice(0, 10);
    const base = {
      version: 1 as const,
      motionDate: today,
      side: "for" as const,
      responses: ["one", "two", "three"],
      repair: { kind: "claim" as const, label: "Claim", text: "failed rewrite", succeeded: false },
      retestDemonstrated: null,
    };

    const resultHtml = renderAtStage({ ...base, stage: "result" });
    expect(resultHtml).toContain('data-testid="guest-retest-waiting"');
    expect(resultHtml).not.toContain('data-testid="guest-retest-cta"');
    expect(resultHtml).toContain("failed rewrite");

    for (const stage of ["retest", "done"] as const) {
      const html = renderAtStage({ ...base, stage });
      expect(html).toContain('data-testid="guest-result"');
      expect(html).not.toContain("Now argue it again");
      expect(html).not.toContain("One rep, fully closed");
      expect(html).toContain("failed rewrite");
    }
  });

  it("restores a repair draft without treating it as submitted", () => {
    const today = new Date().toISOString().slice(0, 10);
    const html = renderAtStage({
      version: 1,
      motionDate: today,
      stage: "result",
      side: "for",
      responses: ["one", "two", "three"],
      repair: null,
      retestDemonstrated: null,
      repairAttempt: { response: "Draft repair text", submitted: false },
    });
    expect(html).toContain("Draft repair text");
    expect(html).toContain('data-testid="guest-retest-waiting"');
    expect(html).not.toContain('data-testid="guest-retest-cta"');
    expect(html).not.toContain('data-testid="guest-repair-feedback"');
  });

  it("restores failed repair feedback from a submitted attempt", () => {
    const today = new Date().toISOString().slice(0, 10);
    const html = renderAtStage({
      version: 1,
      motionDate: today,
      stage: "result",
      side: "for",
      responses: ["one", "two", "three"],
      repair: null,
      retestDemonstrated: null,
      repairAttempt: { response: "This rewrite still needs work.", submitted: true },
    });
    expect(html).toContain("This rewrite still needs work.");
    expect(html).toContain("Not there yet.");
    expect(html).toContain('data-testid="guest-repair-feedback"');
    expect(html).toContain('data-testid="guest-retest-waiting"');
    expect(html).not.toContain('data-testid="guest-retest-cta"');
  });

  it("shows the accepted repair again when the learner comes back from the retest", () => {
    const today = new Date().toISOString().slice(0, 10);
    // "one / two / three" has no clear claim, so the weakness is Claim.
    const text = "Cities should scrap parking minimums because they push up the cost of new homes.";
    const html = renderAtStage({
      version: 1,
      motionDate: today,
      stage: "result",
      side: "for",
      responses: ["one", "two", "three"],
      repair: { kind: "claim", label: "Claim", text, succeeded: true },
      retestDemonstrated: null,
    });
    expect(html).toContain("Now prove it in a fresh debate");
    // Restoring the result must show the learner's actual accepted wording,
    // not merely feedback about an invisible rewrite.
    expect(html).toContain('data-testid="guest-accepted-repair"');
    expect(html).toContain(text);
    // The accepted rewrite is the learner's own words too: it sits in the
    // same quoted-artifact shell as the original above it.
    expect(html).toContain('class="guest-original-quote-label">Your improved version');
    expect(html).toContain('data-testid="guest-repair-feedback"');
    // The quoted move and accepted rewrite stay together for comparison.
    expect(html.indexOf('data-testid="guest-original-move"')).toBeGreaterThan(html.indexOf('data-testid="guest-repair"'));
    expect(html.indexOf('data-testid="guest-original-move"')).toBeLessThan(html.indexOf('data-testid="guest-accepted-repair"'));
    // The accepted rewrite is quoted as a corrected proof: words that are not
    // part of the original appear marked, the kept words unmarked.
    expect(html).toContain(`<mark>${text}</mark>`);
    // The marks are styled by .guest-accepted-repair mark, so the shell must
    // carry that class alongside the quoted-artifact one — without it the
    // browser's default yellow highlight leaks through.
    expect(html).toMatch(/class="[^"]*guest-original-quote[^"]*guest-accepted-repair[^"]*"/);
  });

  it("carries the counts in the headline pills and quotes the original move in the house serif", () => {
    const today = new Date().toISOString().slice(0, 10);
    const html = renderAtStage({
      version: 1,
      motionDate: today,
      stage: "result",
      side: "for",
      responses: [
        "Cities should scrap parking minimums because they push up the cost of new homes.",
        "The worry about vans is real, so that the rule keeps loading bays: the shift targets commuter cars.",
        "Parking is cheaper housing for cars than homes are for people; the policy costs a city nothing.",
      ],
      repair: null,
      retestDemonstrated: null,
    });
    // The observation summary lives once, in the headline pills, with the
    // per-response counts; the duplicate per-move grid is gone.
    expect(html).toContain("3/3");
    expect(html).toContain("0/3");
    expect(html).not.toContain("of 3 responses");
    // The pill denominators are response counts: the unit is stated once.
    expect(html).toContain("Counted across your 3 responses");
    // The quoted original move is the learner's own words as the artifact,
    // set in the house serif against a hairline, not another UI box.
    expect(html).toContain("guest-original-quote-text");
    // Before a repair exists the retest slot says so in the same card shell
    // the successful state uses — "Then", not "Now", because the action is
    // not available yet.
    expect(html).toContain('data-testid="guest-retest-waiting"');
    expect(html).toContain("Then prove it in a fresh debate");
    expect(html).toContain("Repair the move above first");
    // The strength is the finding itself, stated in the heading.
    expect(html).not.toContain("One concrete strength");
  });

  it("quotes the retest answer and the repaired move in the house serif, with one verdict line", () => {
    const today = new Date().toISOString().slice(0, 10);
    const repairText =
      "The phone-free hour matters more overall because lost attention compounds across the whole day, compared with one restricted hour that students quickly accept.";
    const base = {
      version: 1 as const,
      motionDate: today,
      side: "for" as const,
      repair: { kind: "impact" as const, label: "Impact comparison", text: repairText, succeeded: true },
      mode: "guided" as const,
    };
    const retestHtml = renderAtStage({
      ...base,
      stage: "retest",
      responses: ["one", "two", "three"],
      retestDemonstrated: null,
      retestAttempt: { response: "The hour matters more overall because lost attention compounds, compared with one short hour.", submitted: true },
    });
    // The verdict reads a response the screen shows: the learner's retest
    // words are quoted as the artifact, not hidden behind the verdict.
    expect(retestHtml).toContain('data-testid="guest-retest-quoted"');
    expect(retestHtml).toContain("guest-original-quote-text");
    expect(retestHtml).toContain("compared with one short hour");
    // One verdict line, carrying the move name; no generic echo above it.
    expect(retestHtml).toContain("Text cue detected in this retest: impact comparison");
    expect(retestHtml).not.toContain(">Text cues detected<");
    // The pressure round is quoted like the room's opponent move, not a bubble.
    expect(retestHtml).toContain("room-quote-ai");
    // The topbar carries the same sign-in entry as the other guest screens,
    // not a duplicate stage pill.
    expect(retestHtml).toContain(">Sign in</a>");
    expect(retestHtml).not.toContain(">Retest</span>");

    const doneHtml = renderAtStage({ ...base, stage: "done", responses: ["one", "two", "three"], retestDemonstrated: true });
    // The closing receipt quotes the work it closes: the repaired move.
    expect(doneHtml).toContain('data-testid="guest-done-repair-quote"');
    expect(doneHtml).toContain(repairText);
    expect(doneHtml).toContain(">Sign in</a>");
    expect(doneHtml).not.toContain(">Rep complete</span>");
  });

  it("ties the debate textarea to its minimum-length counter", () => {
    const today = new Date().toISOString().slice(0, 10);
    const html = renderAtStage({ version: 1, motionDate: today, stage: "debate", side: "for", responses: [], repair: null, retestDemonstrated: null });
    expect(html).toContain('aria-describedby="guest-response-count"');
    expect(html).toContain('id="guest-response-count"');
  });

  it("restores a draft only into the round that owns it", () => {
    const today = new Date().toISOString().slice(0, 10);
    const base = {
      version: 1 as const,
      motionDate: today,
      stage: "debate" as const,
      side: "for" as const,
      responses: ["First submitted answer."],
      repair: null,
      retestDemonstrated: null,
    };
    const restored = renderAtStage({
      ...base,
      responseDraft: { round: 1, text: "Draft for round two" },
    });
    expect(restored).toContain("Round 2 of 3");
    expect(restored).toContain("Draft for round two");

    const stale = renderAtStage({
      ...base,
      responseDraft: { round: 0, text: "Stale round one draft" },
    });
    expect(stale).not.toContain("Stale round one draft");
  });

  it("offers today's motion against the live AI opponent, and says where answers go", () => {
    const html = renderAtStage(null, LIVE);
    expect(html).toContain(LIVE.title);
    expect(html).toContain("Live AI opponent");
    expect(html).toContain("An AI provider receives your answers for replies and may log them");
    expect(html).toContain("Practice is saved only in this browser tab");
    expect(html).toContain("Use a guided case instead");
    // The local-only promise is never shown next to the live opponent.
    expect(html).not.toContain("stays on this device");
  });

  it("stays on the guided case, with its local-only promise, when live is not offered", () => {
    const html = renderAtStage(null, null);
    expect(html).toContain("Guided case");
    expect(html).toContain("Guided practice stays on this device");
    expect(html).not.toContain('data-testid="guest-mode-switch"');
  });

  it("resumes a live sprint only after hydration, then names the opponent", () => {
    const today = new Date().toISOString().slice(0, 10);
    const saved = {
      version: 1 as const,
      motionDate: today,
      stage: "debate" as const,
      side: "for" as const,
      responses: ["Cities should ban cars because clean air protects children."],
      repair: null,
      retestDemonstrated: null,
      mode: "live" as const,
      live: {
        motion: LIVE,
        persona: "lawyer" as const,
        opponents: ["Cars carry people buses cannot.", "Which study shows the health gain?"],
        retest: null,
      },
    };
    const html = renderAtStage(saved, LIVE);
    // The server and the first client render must match: the saved transcript
    // stays out of the initial markup, so hydration cannot mismatch.
    const firstRender = renderToStaticMarkup(<GuestArena live={LIVE} />);
    expect(firstRender).not.toContain("Which study shows the health gain?");
    expect(firstRender).toContain("Start a free practice");
    // Once hydrated, the same session mounts with the saved loop.
    expect(html).toContain(LIVE.title);
    expect(html).toContain("Which study shows the health gain?");
    expect(html).toContain("Opponent · The Lawyer");
  });

  it("renders a native disclosure only for overlong titles and keeps the full heading", () => {
    const longTitle = "Should social media platforms verify every public account holder while keeping readers anonymous and protecting lawful protest and journalism?".slice(0, 140);
    const html = renderAtStage(null, { ...LIVE, title: longTitle });
    expect(longTitle).toHaveLength(140);
    expect(html).toContain('data-testid="guest-motion-disclosure"');
    expect(html).toContain("home-motion-card surface-card home-motion-card-has-disclosure");
    expect(html).toContain('aria-label="Today&#x27;s motion"');
    expect(html).not.toContain('aria-labelledby="guest-motion"');
    expect(html).toContain("Read full motion");
    expect(html).toContain("Show less");
    expect(html).toContain(`<h2 id="guest-motion" class="home-motion-title home-motion-disclosure-full">${longTitle}</h2>`);
    // The preview and the expandable heading both retain the complete source
    // text; CSS, not a JavaScript substring, controls the closed preview.
    expect(html.split(longTitle)).toHaveLength(3);

    const ordinary = renderAtStage(null, LIVE);
    expect(ordinary).not.toContain('data-testid="guest-motion-disclosure"');
    expect(ordinary).toContain('aria-labelledby="guest-motion"');
    expect(ordinary).not.toContain('aria-label="Today&#x27;s motion"');
    expect(ordinary).toContain(`<h2 id="guest-motion" class="home-motion-title">${LIVE.title}</h2>`);
  });

  it("keeps the composer closed until a live opponent has answered", () => {
    const today = new Date().toISOString().slice(0, 10);
    const html = renderAtStage({
      version: 1,
      motionDate: today,
      stage: "debate",
      side: "for",
      responses: [],
      repair: null,
      retestDemonstrated: null,
      mode: "live",
      live: { motion: LIVE, persona: "balanced", opponents: [], retest: null },
    }, LIVE);
    expect(html).toContain("Opponent is thinking");
    expect(html).toMatch(/<textarea[^>]*id="guest-response"[^>]*disabled=""/);
  });
});
