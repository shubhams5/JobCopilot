import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { didFormChange, isFinalSubmitLabel, optionMatches } from "./fill-policy.ts";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures");

test("final submit labels are recognized and next-step labels are not", () => {
  assert.equal(isFinalSubmitLabel("submit", "Send"), true);
  assert.equal(isFinalSubmitLabel("button", "Submit application"), true);
  assert.equal(isFinalSubmitLabel("button", "Easy Apply"), true);
  assert.equal(isFinalSubmitLabel("button", "Next"), false);
  assert.equal(isFinalSubmitLabel("button", "Save"), false);
});

test("dynamic questions change the field signature", () => {
  assert.equal(didFormChange(["Email"], ["Email"]), false);
  assert.equal(didFormChange(["Email"], ["Email", "Years of Node.js experience?"]), true);
});

test("option matching stays exact enough for yes/no and dropdowns", () => {
  assert.equal(optionMatches("Yes", "yes"), true);
  assert.equal(optionMatches("30 days", "45 days"), false);
  assert.equal(optionMatches("Pune, India", "Pune"), true);
});

test("fixtures keep final submission controls manual", () => {
  const files = readdirSync(fixtureDir).filter((file) => file.endsWith(".html"));
  assert.ok(files.length >= 10);
  for (const file of files) {
    const html = readFileSync(join(fixtureDir, file), "utf8");
    assert.match(html, /data-final-submit="manual"/);
    const buttons = [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/gi)].map((match) => match[1].trim());
    const submits = buttons.filter((label) => isFinalSubmitLabel("button", label));
    assert.ok(submits.length >= 1, `${file} should show a manual submit control`);
  }
});
