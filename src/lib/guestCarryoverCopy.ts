export interface GuestCarryoverCopyState {
  repaired: boolean;
  observed: boolean;
  retestNotRun: boolean;
}

/**
 * Sentence for the first signed-in Today after guest practice.
 *
 * A retest that was not taken is missing evidence, not a negative result.
 * Keep that state ahead of the observed boolean so signup never tells a
 * learner their repair did not transfer when no retest happened.
 */
export function guestCarryoverRepairCopy({
  repaired,
  observed,
  retestNotRun,
}: GuestCarryoverCopyState): string {
  if (!repaired) return "You have not fully repaired it yet.";
  if (retestNotRun) return "You repaired it in the rewrite.";
  if (observed) return "You repaired it, and it showed up again in the guest retest.";
  return "You repaired it in the rewrite, though it did not reappear in the guest retest.";
}
