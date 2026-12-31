// Onboarding intake — "What's holding your case back?".
//
// The guest home asks one question before it asks for a practice: what is
// getting in the way? Each answer names a real feature of the product and what
// it gives the learner (the payoff), and the choice is kept on the device so
// the returning home can lead with the same focus.
//
// Pure: no storage access here. GuestArena reads and writes the storage key.

export type GuestHoldback = "same-mistakes" | "how-to-argue" | "freeze" | "improve-fast";

export interface GuestHoldbackOption {
  id: GuestHoldback;
  /** The learner's own words — the answer they pick. */
  label: string;
  /** The real feature that answers it (named, not marketing). */
  feature: string;
  /** What that feature gives them, in one line. */
  payoff: string;
}

export const GUEST_HOLDBACK_KEY = "daily-debate:guest-holdback";

export const GUEST_HOLDBACKS: GuestHoldbackOption[] = [
  {
    id: "same-mistakes",
    label: "I keep making the same mistakes",
    feature: "One weakness named after the debate",
    payoff: "Your result names the one move to fix — an unsupported claim, a missed reply — and shows the sentence to rewrite.",
  },
  {
    id: "how-to-argue",
    label: "I don't know how to argue",
    feature: "Guided practice rounds",
    payoff: "A sample opposing case you answer in a few sentences, with feedback on the one thing to do next.",
  },
  {
    id: "freeze",
    label: "I freeze in a round",
    feature: "Round prompts that keep you moving",
    payoff: "Each round tells you what to answer — claim, reason, reply — so you never face a blank box.",
  },
  {
    id: "improve-fast",
    label: "I want to improve fast",
    feature: "Your progress over time",
    payoff: "Every debate leaves a trace: rebuttal coverage, evidence grounding and the moves you used, one practice at a time.",
  },
];

export function findHoldback(id: GuestHoldback): GuestHoldbackOption {
  return GUEST_HOLDBACKS.find((option) => option.id === id) ?? GUEST_HOLDBACKS[0];
}

export function parseGuestHoldback(raw: string | null | undefined): GuestHoldback | null {
  if (!raw) return null;
  const hit = GUEST_HOLDBACKS.find((option) => option.id === raw.trim());
  return hit ? hit.id : null;
}

// Storage bridge for the client: one snapshot reader, one writer and one
// subscriber, so a choice made in this tab re-renders the home the same way
// another tab's change does (useSyncExternalStore, like the guest-days reader).
export const GUEST_HOLDBACK_EVENT = "daily-debate:guest-holdback-change";

export function readGuestHoldback(): GuestHoldback | null {
  try {
    return parseGuestHoldback(window.localStorage.getItem(GUEST_HOLDBACK_KEY));
  } catch {
    return null;
  }
}

export function writeGuestHoldback(id: GuestHoldback): void {
  try {
    window.localStorage.setItem(GUEST_HOLDBACK_KEY, id);
  } catch {
    // Storage can be unavailable (private mode, quota); the choice still holds for this visit.
  }
  window.dispatchEvent(new Event(GUEST_HOLDBACK_EVENT));
}

export function subscribeGuestHoldback(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(GUEST_HOLDBACK_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(GUEST_HOLDBACK_EVENT, onChange);
  };
}
