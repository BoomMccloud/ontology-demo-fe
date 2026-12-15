// Taking a source in by file: Library's Upload and Delta's Import read a .md or .txt file in the browser, fill the
// dialog to check first, then store it (POST /v1/documents/ingest).
import { test, expect, open, label } from "./fixtures.mjs";

const escapeRe = s => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const stored = new RegExp(`^${escapeRe(label("intake.stored")).replace("\\{count\\}", "\\d+")}$`); // "Stored, N paragraphs."
const file = (name, text) => ({ name, mimeType: name.endsWith(".md") ? "text/markdown" : "text/plain", buffer: Buffer.from(text) });

async function upload(page, button, f) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId(button).click()]);
  await chooser.setFiles(f);
}

test("Library's Upload reads a Markdown file into the dialog and stores it", async ({ page }) => {
  const name = `upload-${Date.now()}`;
  await open(page, "library");
  await upload(page, "intake-upload", file(`${name}.md`, "Uploaded paragraph one (test).\n\nUploaded paragraph two (test)."));
  await expect(page.getByTestId("note-dialog")).toBeVisible();
  await expect(page.locator("#note-heading")).toHaveText(label("intake.upload_h"));
  await expect(page.getByTestId("note-title")).toHaveValue(name);
  await expect(page.getByTestId("note-content")).toHaveValue(/Uploaded paragraph two/);
  await page.getByTestId("note-submit").click();
  await expect(page.getByTestId("note-status")).toHaveText(stored);
  await page.keyboard.press("Escape");
  await open(page, "review");
  await expect(page.getByTestId("unclassified-source").filter({ hasText: name })).toHaveCount(1);
});

test("a file that isn't .md or .txt is refused before anything is stored", async ({ page }) => {
  await open(page, "library");
  await upload(page, "intake-upload", file("report.pdf", "%PDF-1.4 (test)"));
  await expect(page.getByTestId("toast")).toHaveText(label("intake.file_type"));
  await expect(page.getByTestId("note-dialog")).toBeHidden();
});

test("Delta's Import opens the same dialog for a text file", async ({ page }) => {
  const name = `import-${Date.now()}`;
  await open(page, "delta");
  await upload(page, "intake-upload", file(`${name}.txt`, "Imported text (test)."));
  await expect(page.locator("#note-heading")).toHaveText(label("intake.upload_h"));
  await expect(page.getByTestId("note-title")).toHaveValue(name);
  await page.getByTestId("note-submit").click();
  await expect(page.getByTestId("note-status")).toHaveText(stored);
});
