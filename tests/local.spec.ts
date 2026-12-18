import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { once } from "node:events";
export async function local(port: string, home: string) {
  const proc = spawn(process.execPath, ["server/start.ts"], {
    env: { ...process.env, PORT: port, WATCH_HOME: home },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const ready = once(proc.stdout, "data");
  await Promise.race([
    ready,
    once(proc, "exit").then(() => {
      throw Error("Server stopped");
    }),
  ]);
  return async () => {
    const done = once(proc, "exit");
    proc.kill();
    await done;
    await rm(home, { force: true, recursive: true });
    await rm(home + ".lock", { force: true, recursive: true });
  };
}
for (const width of [1360, 390])
  test("local employer journey " + width, async ({ page }, info) => {
    const home = await mkdtemp(join(tmpdir(), "watch-e2e-"));
    const url = "http://127.0.0.1:4687";
    const stop = await local("4687", home);
    try {
      const external: string[] = [];
      page.on("request", (req) => {
        if (!req.url().startsWith(url + "/")) external.push(req.url());
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await expect(button("Add your first company")).toBeVisible();
      await page.screenshot({ path: info.outputPath("empty.png") });
      await button("Add company").press("Enter");
      await page.getByLabel("Company name").fill("Cedar Kite");
      await page.getByLabel("Public page").fill("http://example.org");
      await button("Save company").click();
      await expect(page.getByRole("alert")).toBeVisible();
      await page.getByLabel("Public page").fill("https://example.org");
      await button("Save company").click();
      await page.getByRole("button", { name: /Company Manual/ }).click();
      await page.getByLabel("Next check").fill("Confirm terms");
      await button("Save note").click();
      await expect(page.getByRole("status")).toContainText("Saved locally");
      await page.screenshot({
        path: info.outputPath("detail.png"),
        fullPage: true,
      });
      await button("Dismiss").click();
      await button("Dismissed 1").click();
      await page.getByRole("button", { name: /Company Manual/ }).click();
      await button("Restore").click();
      await expect(page.getByRole("status")).toContainText("Restored");
      await page.reload();
      if (width > 800) {
        await button("Save note").click();
        await expect(page.getByRole("status")).toContainText("Saved locally");
      }
      await page.getByRole("button", { name: /Company Manual/ }).click();
      await expect(page.getByLabel("Next check")).toHaveValue("Confirm terms");
      await button("Import report").click();
      const upload = (content: string) =>
        page.getByLabel("Report file").setInputFiles({
          name: "test.json",
          mimeType: "application/json",
          buffer: Buffer.from(content),
        });
      await upload("bad");
      await expect(page.getByRole("alert")).toBeVisible();
      const report = JSON.stringify({
        checked: "2026-01-01",
        failures: { network: "ignored" },
        results: [1, 2, 3].map((i) => ({
          company: "Ink",
          portal: "jobicy",
          title: "Designer " + i,
          url: "https://jobicy.com/jobs/" + i,
        })),
      });
      await upload(report);
      await expect(page.getByText(/Partial coverage/)).toBeVisible();
      await page.getByRole("checkbox").last().check();
      await page.getByRole("checkbox").nth(1).check();
      await page.getByLabel(/I verified/).check();
      await button("Import selected (2)").click();
      await expect(page.locator(".group", { hasText: "Ink" })).toHaveCount(1);
      await expect(
        page.getByText("Designer 2", { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByText("Designer 1")).toHaveCount(0);
      await expect(button("Research 3")).toBeVisible();
      await page.screenshot({
        path: info.outputPath("list.png"),
        fullPage: true,
      });
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: /Designer 2/ }).click();
      await page.getByText("Review evidence", { exact: true }).click();
      await page
        .getByLabel("Official HTTPS source")
        .fill("https://example.org/post");
      await page
        .getByLabel("Supporting evidence")
        .fill("Open to local applicants");
      await button("Save review").click();
      await expect(page.locator(".decision strong")).toHaveText("Hold");
      for (const sel of ["guard", "location", "open", "requirements"])
        await page.locator("select[name=" + sel + "]").selectOption("Yes");
      await page
        .getByLabel("Evidence and gaps to enable scoring")
        .fill("Design internship and required typography experience");
      await button("Save review").click();
      await expect(page.locator(".decision strong")).toContainText(
        "Qualified · Fit 50/100",
      );
      await page.getByText("Review evidence", { exact: true }).click();
      await page.getByText("Review history (2)").click();
      await expect(page.getByText("open · Unknown → Yes")).toBeVisible();
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath("review.png"),
        fullPage: true,
      });
      await expect(button("Feed inbox")).toHaveCSS("color", "rgb(18, 71, 55)");
      await button("Feed inbox").click();
      await expect(
        page.getByRole("heading", { name: "Research inbox" }),
      ).toBeVisible();
      expect(external).toEqual([]);
    } finally {
      await stop();
    }
  });
