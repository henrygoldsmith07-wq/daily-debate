"use client";

import { useState } from "react";

/**
 * Copy today's motion so a teacher can paste it into a slide, worksheet or
 * lesson plan. The text is the motion exactly as the board shows it; nothing
 * is sent anywhere.
 */
export default function CopyMotionButton({ motion }: { motion: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(motion);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <span className="schools-copy">
      <button type="button" onClick={() => void copy()} className="schools-copy-button" data-testid="copy-motion">
        {state === "copied" ? "Copied" : "Copy today\u2019s motion"}
      </button>
      <span className="schools-copy-status" role="status" aria-live="polite">
        {state === "copied"
          ? "Motion copied to your clipboard."
          : state === "failed"
            ? "Could not copy from this browser."
            : ""}
      </span>
    </span>
  );
}
