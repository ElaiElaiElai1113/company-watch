import { test, expect } from "@playwright/test";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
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
      await page.getByText("Route & contact history").press("Enter");
      await page
        .getByLabel("Exact hiring instructions")
        .fill("Use the official form");
      await page
        .getByLabel("What does the employer welcome?")
        .selectOption("Form only");
      await page.getByLabel("Writing restrictions").selectOption("Unaided");
      await page.getByLabel("Contact channel").selectOption("Form");
      await page
        .getByLabel("Required form URL")
        .fill("https://example.org/apply");
      await page
        .getByLabel("Published form link")
        .fill("https://example.org/apply");
      await page.getByLabel("Checked by").fill("Reviewer");
      await page
        .getByLabel("Records checked")
        .fill("Application ledger, receipts, all messages and exclusions");
      await page.getByLabel("I checked all channels").check();
      await button("Save contact check").click();
      await expect(page.getByText(/Resolve previous/)).toBeVisible();
      await page
        .getByLabel("Have you contacted")
        .selectOption("No previous contact");
      await page.getByLabel("I checked all channels").check();
      await button("Save contact check").click();
      await expect(
        page.getByText("Form checklist", { exact: true }),
      ).toBeVisible();
      await page.locator(".contacts").scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath("contacts.png") });
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.getByText("Record a contact restriction").click();
      await page.getByLabel("History event").selectOption("Opt-out");
      await page
        .getByLabel("Event evidence reference")
        .fill("Employer request");
      await page.getByLabel("Keep this restriction").check();
      await button("Save restriction").click();
      await expect(page.getByText("Blocked", { exact: true })).toBeVisible();
      await button("Recheck records").click();
      await expect(page.getByText(/Possible contact match/)).toContainText(
        "Opt-out",
      );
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
test("connected history requires the per-start private session and same origin", async ({
  page,
}) => {
  const home = await mkdtemp(join(tmpdir(), "watch-secret-"));
  const url = "http://127.0.0.1:4688";
  await writeFile(
    join(home, "config.json"),
    JSON.stringify({
      sources: [],
      projects: [],
      contacts: { connected: true },
    }),
  );
  const stop = await local("4688", home);
  try {
    await page.goto(url);
    const session = await readFile(join(home, "private-session.txt"), "utf8");
    expect(await page.content()).not.toContain(session);
    const headers = {
      "x-watch-action": "1",
      "x-workspace": (await page.locator("html").getAttribute("data-token"))!,
    };
    const data = { op: "contacts", data: { operation: "load" } };
    const post = (extra: Record<string, string>) =>
      page.request.post(url + "/api/workspace", {
        headers: { ...headers, ...extra },
        data,
      });
    expect((await post({ "x-private-session": session })).status()).toBe(403);
    expect((await post({ origin: url })).status()).toBe(401);
    await page.getByRole("button", { name: "Add company" }).click();
    await page.getByLabel("Company name").fill("Ferry");
    await page.getByLabel("Public page").fill("https://ferry.example");
    await page.getByRole("button", { name: "Save company" }).click();
    await page.getByText("Route & contact history").click();
    await page.getByLabel("Session code").fill(session);
    await page.getByRole("button", { name: "Unlock contact review" }).click();
    await expect(
      page.getByText(/Restore a valid contact-history/),
    ).toBeVisible();
    await writeFile(join(home, "contact-history.json"), "[]");
    await page.getByRole("button", { name: "Recheck records" }).click();
    await expect(page.getByText(/Record a dated route/)).toBeVisible();
    await expect(page.getByText(/Restore a valid contact-history/)).toHaveCount(
      0,
    );
  } finally {
    await stop();
  }
});
