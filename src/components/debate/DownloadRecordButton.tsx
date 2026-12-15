"use client";

import { downloadTextFile } from "@/lib/debateRecord";

/**
 * The plain-text export of a finished debate, offered on fresh results and on
 * replays alike. The record text is built by debateRecordText from the same
 * canonical result data; this component only hands it to the browser.
 */
export default function DownloadRecordButton({
  text,
  filename,
  onDownload,
}: {
  text: string;
  filename: string;
  onDownload?: () => void;
}) {
  return (
    <button
      type="button"
      className="btn btn-ghost px-3 py-1.5 text-xs"
      data-testid="download-record"
      onClick={() => {
        onDownload?.();
        downloadTextFile(text, filename);
      }}
    >
      Download record
    </button>
  );
}
