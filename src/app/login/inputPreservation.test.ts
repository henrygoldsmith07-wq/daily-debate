import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// React 19 resets a form when its action settles, even when the action
// returned an error state (verified in the browser on 2026-12-19: every auth
// form wiped its typed fields on a failed request). An uncontrolled input
// loses whatever the user typed; a controlled input survives the reset
// because its default tracks its value. Every user-typed input on the auth
// forms must therefore stay controlled, or the wipe silently returns.
const forms: Array<{ file: string; fields: string[] }> = [
  { file: "src/app/login/AuthForm.tsx", fields: ["displayName", "email", "password"] },
  { file: "src/app/login/forgot-password/ForgotPasswordForm.tsx", fields: ["email"] },
  { file: "src/app/login/reset-password/ResetPasswordForm.tsx", fields: ["newPassword"] },
];

describe("auth forms preserve typed input when the action returns an error", () => {
  for (const { file, fields } of forms) {
    it(`${file} keeps ${fields.join(", ")} controlled`, () => {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      const tags = source.match(/<input\b[\s\S]*?\/>/g) ?? [];
      for (const field of fields) {
        const tag = tags.find((t) => t.includes(`name="${field}"`));
        expect(tag, `input named ${field} in ${file}`).toBeDefined();
        expect(tag!.includes("value={"), `${field} in ${file} must bind value`).toBe(true);
        expect(tag!.includes("onChange="), `${field} in ${file} must bind onChange`).toBe(true);
      }
    });
  }

  it("hidden inputs stay uncontrolled (they carry no typed user input)", () => {
    // The timezone field is written imperatively on submit via its ref; making
    // it controlled would fight that write. Guard the distinction so a future
    // edit cannot "fix" the hidden fields into breaking the timezone capture.
    const source = readFileSync(path.join(process.cwd(), "src/app/login/AuthForm.tsx"), "utf8");
    const tags = source.match(/<input\b[\s\S]*?\/>/g) ?? [];
    const timeZone = tags.find((t) => t.includes('name="timeZone"'));
    expect(timeZone).toBeDefined();
    expect(timeZone!.includes("type=\"hidden\"")).toBe(true);
    expect(timeZone!.includes("defaultValue=")).toBe(true);
  });
});
