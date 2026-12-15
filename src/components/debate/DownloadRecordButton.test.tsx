import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DownloadRecordButton from "./DownloadRecordButton";

describe("DownloadRecordButton", () => {
  it("offers a labelled download action with a stable test hook", () => {
    const html = renderToStaticMarkup(
      <DownloadRecordButton text="record" filename="daily-debate-record-for.txt" />,
    );
    expect(html).toContain('data-testid="download-record"');
    expect(html).toContain('type="button"');
    expect(html).toContain("Download record");
  });
});
