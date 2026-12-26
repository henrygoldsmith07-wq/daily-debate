import Link from "next/link";
import LegalLinks from "@/components/LegalLinks";

/**
 * Quiet footer for the signed-out public pages: the guest home, the shared
 * result page and the public shell (Explore, metrics, research, benchmark).
 * Carries the legal routes and the one route for schools and clubs, so a
 * visitor can always reach the privacy notice and the buyer page from any
 * public page — the signed-in shell already keeps LegalLinks in its sidebar.
 */
export default function PublicFooter() {
  return (
    <footer className="app-footer" data-testid="public-footer">
      <Link href="/schools" className="underline underline-offset-2 hover:text-ink2">
        For schools and clubs
      </Link>
      <span aria-hidden="true"> · </span>
      <LegalLinks className="text-xs text-ink3" />
    </footer>
  );
}
