import Link from "next/link";
import LegalLinks from "@/components/LegalLinks";

/**
 * Quiet footer for the signed-out public pages: the guest home, the shared
 * result page and the public shell (Explore, metrics, research, benchmark).
 * Carries the legal routes, the one route for schools and clubs, and the trust
 * page that states what the judge may claim, so a visitor can always reach the
 * privacy notice, the buyer page and the validation evidence from any public
 * page — the signed-in shell already keeps LegalLinks in its sidebar.
 */
export default function PublicFooter() {
  return (
    <footer className="app-footer" data-testid="public-footer">
      <Link href="/schools" className="underline underline-offset-2 hover:text-ink2">
        For schools and clubs
      </Link>
      <span aria-hidden="true"> · </span>
      <Link href="/research" className="underline underline-offset-2 hover:text-ink2">
        How judging is checked
      </Link>
      <span aria-hidden="true"> · </span>
      <LegalLinks className="text-xs text-ink3" />
    </footer>
  );
}
