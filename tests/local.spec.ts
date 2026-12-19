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

for (const width of [1360, 390])
  test("private writing journey " + width, async ({ page }, info) => {
    const home = await mkdtemp(join(tmpdir(), "writing-"));
    const url = "http://127.0.0.1:4689";
    const stop = await local("4689", home);
    try {
      const external: string[] = [];
      page.on("request", (req) => {
        if (!req.url().startsWith(url + "/")) external.push(req.url());
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const fill = (name: string, v: string) => page.getByLabel(name).fill(v);
      await button("Add company").press("Enter");
      await fill("Company name", "Maple");
      await fill("Public page", "https://maple.example/jobs");
      await page.getByLabel("What did you find?").selectOption("Invitation");
      await button("Save company").click();
      await page.getByRole("button", { name: /Invitation Manual/ }).click();
      await page.getByText("Review evidence", { exact: true }).click();
      await fill("Official HTTPS source", "https://maple.example/jobs");
      await fill("Supporting evidence", "Design interns welcome");
      for (const name of ["guard", "location", "open", "requirements"])
        await page.locator("select[name=" + name + "]").selectOption("Yes");
      await button("Save review").click();
      await expect(page.locator(".decision strong")).toHaveText("Invited");
      await page.getByText("Route & contact history").press("Enter");
      await fill("Exact hiring instructions", "Introduce yourself");
      await page
        .getByLabel("What does the employer welcome?")
        .selectOption("Introductions");
      await page
        .getByLabel("Writing restrictions")
        .selectOption("Assistance permitted");
      await fill("Recruiting email", "jobs@maple.example");
      await fill("Published address", "jobs@maple.example");
      await fill("Exact subject", "Intern");
      await fill("Second official source", "https://maple.example/team");
      await page.getByLabel("I confirmed the same").check();
      await page
        .getByLabel("Have you contacted")
        .selectOption("No previous contact");
      await fill("Checked by", "Editor");
      await fill("Records checked", "All receipts");
      await page.getByLabel("I checked all channels").check();
      await button("Save contact check").click();
      await expect(
        page.getByText("Manual draft", { exact: true }),
      ).toBeVisible();
      await page
        .getByText("Writing & outcomes")
        .press("Enter", { timeout: 3000 });
      await fill("Private code", "incorrect");
      await button("Open private records").click();
      await expect(page.getByText(/Check the private code/)).toBeVisible();
      await fill(
        "Private code",
        await readFile(join(home, "private-session.txt"), "utf8"),
      );
      await button("Open private records").click();
      const claim = "I checked the printed flyer.";
      await fill(
        "Unsent message",
        "Hi Maple, " + claim + " Are you still taking interns?",
      );
      await fill("Exact claim", "Missing");
      await fill("Proof reference", "Local print log");
      await fill("How I verified", "Compared paper sizes");
      await fill("Reason for this version", "First draft");
      await page.getByLabel("I verified every claim").check();
      await button("Save unsent version").press("Enter");
      await expect(page.getByText(/Include that exact/)).toBeVisible();
      await expect(page.getByLabel("Unsent message")).toHaveValue(
        /printed flyer/,
      );
      await fill("Exact claim", claim);
      await page
        .getByLabel("Writing verdict")
        .selectOption("Ready for human review");
      await page.getByLabel("I read this aloud").check();
      await button("Save unsent version").press("Enter");
      await expect(page.getByText(/Version 1 · Ready/)).toBeVisible();
      await page.locator(".writing").scrollIntoViewIfNeeded();
      await page
        .locator(".writing")
        .screenshot({ path: info.outputPath("writing.png") });
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.reload();
      await page
        .getByRole("button", { name: /Invitation Invited Manual/ })
        .click();
      await page.getByText("Route & contact history").click();
      await page.getByText("Writing & outcomes").click();
      await fill(
        "Private code",
        await readFile(join(home, "private-session.txt"), "utf8"),
      );
      await button("Open private records").press("Enter");
      await expect(page.getByLabel("Unsent message")).toHaveValue(
        /printed flyer/,
      );
      await page.getByText("Optional Codex packet").click();
      await page.getByLabel("I approve this claim").check();
      const download = page.waitForEvent("download", { timeout: 5000 });
      await button("Download local packet").click();
      const packet = JSON.parse(
        await readFile(await (await download).path(), "utf8"),
      );
      expect(packet.excerpt).toBe(claim);
      const draftTab = await page.context().newPage();
      await draftTab.goto(url);
      await draftTab
        .getByRole("button", { name: /Invitation Invited Manual/ })
        .click();
      await draftTab.getByText("Route & contact history").click();
      await draftTab.getByText("Writing & outcomes").click();
      await draftTab
        .getByLabel("Private code")
        .fill(await readFile(join(home, "private-session.txt"), "utf8"));
      await draftTab
        .getByRole("button", { name: "Open private records" })
        .click();
      await draftTab
        .getByLabel("Unsent message")
        .fill(claim + " Unsaved change.");
      await draftTab.getByLabel("Reason for this version").fill("Editing");
      await draftTab.getByLabel("I verified every claim").check();
      await page.getByText("Record an interaction").click();
      await page.getByLabel("Interaction type").selectOption("Sent");
      await fill("Receipt reference", "Notice");
      await fill("Thread reference", "Letter");
      await fill("Recorded by", "Reviewer");
      await fill("Occurred at", "2025-05-01T12:00:00Z");
      await fill("Original text reference", "Archive");
      await page.locator(".writing select").last().selectOption("");
      await page.getByLabel("I directly verified").check();
      await button("Record locally").click();
      const check = page.getByText("Review the original conversation", {
        exact: true,
      });
      const suggestion = page.getByText(/Consider one check-in/);
      await expect(check).toBeVisible();
      if (width > 800) {
        await check.click();
        await fill("Exact original thread", "Letter");
        await page.locator(".writing input[name=reference]").fill("Archive");
        await page.locator(".writing input[name=actor]").first().fill("Editor");
        await page.getByLabel("I checked this thread").check();
        await button("Evaluate once").click();
        await expect(suggestion).toBeVisible();
      }
      await page.getByText("Record a contact restriction").click();
      const status = width > 800 ? "Opt-out" : "Reply";
      await page.getByLabel("History event").selectOption(status);
      await fill("Event evidence reference", "Refusal");
      await page.getByLabel("Keep this restriction").check();
      await button("Save restriction").click();
      await expect(page.getByText(/Possible contact match/)).toContainText(
        status,
      );
      await expect.soft(suggestion).toHaveCount(0);
      await expect.soft(check).toHaveCount(0);
      await draftTab
        .getByRole("button", { name: "Save unsent version" })
        .click();
      await expect(draftTab.getByText(/Preparation stopped/)).toBeVisible();
      const recovered = draftTab.getByLabel("Unsent message");
      await expect(recovered).toHaveValue(claim + " Unsaved change.");
      await expect(recovered).toHaveJSProperty("readOnly", true);
      await expect(
        draftTab.getByRole("button", { name: "Save unsent version" }),
      ).toHaveCount(0);
      await expect(draftTab.getByText("Optional Codex packet")).toHaveCount(0);
      await draftTab.close();
      expect(external).toEqual([]);
    } finally {
      await stop();
    }
  });

for (const width of [1360, 390])
  test("Jobicy discovery " + width, async ({ page }, info) => {
    const home = await mkdtemp(join(tmpdir(), "jobs-e2e-"));
    const url = "http://127.0.0.1:4696";
    const stop = await local("4696", home);
    try {
      const calls: unknown[] = [],
        external: string[] = [];
      let refreshed = false;
      let paused = false;
      await page.route("**/*", async (route) => {
        const req = route.request();
        if (!req.url().startsWith(url + "/")) {
          external.push(req.url());
          return route.abort();
        }
        if (req.url() !== url + "/api/workspace") return route.continue();
        const { op, data } = req.postDataJSON();
        if (op === "list" && calls.length) refreshed = true;
        if (op !== "discover") return route.continue();
        if (!data && !paused) return route.continue();
        if (data) calls.push(data);
        const checked = "2026-01-01T12:00:00Z";
        await route.fulfill({
          json: {
            paused,
            health: {
              message: "Jobicy rate limit reached. Wait before trying again.",
              attempt: Date.now(),
              until: Date.now() + 3600000,
              pages: 1,
            },
            report: data
              ? {
                  checked,
                  partial: true,
                  existing: [true, false, false],
                  skips: {
                    duplicate: 1,
                    invalid: 0,
                    paused: 0,
                    unsupported: 0,
                  },
                  rows: [1, 2, 3].map((i) => ({
                    kind: "Vacancy",
                    provider: "Jobicy",
                    company: "Cedar Kite",
                    jobicyId: i,
                    title: "Designer " + i,
                    published: checked,
                    checked,
                    url: "https://jobicy.com/jobs/" + i + "-design",
                  })),
                }
              : undefined,
          },
        });
      });
      await page.setViewportSize({ width, height: 930 });
      await page.goto(url);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await expect(button("Find jobs")).toBeEnabled();
      await button("Find jobs").press("Enter");
      await expect(button("Search Jobicy")).toBeEnabled();
      await page.getByLabel("Keywords").fill("design, Figma");
      await page.getByLabel("Region").fill("apac");
      await page.getByLabel("Industry").fill("");
      await expect(page.locator("code")).toHaveText(
        "https://jobicy.com/api/jobs?count=100&geo=apac&tag=design%2C+Figma",
      );
      expect(calls).toEqual([]);
      await button("Search Jobicy").press("Enter");
      await expect(page.getByText(/Partial coverage/)).toBeVisible();
      await expect(page.getByText(/Jobicy rate limit/)).toBeVisible();
      await expect.poll(() => refreshed).toBe(true);
      expect(calls).toEqual([
        { geo: "apac", industry: "", tag: "design, Figma" },
      ]);
      await expect(page.getByRole("checkbox").first()).toBeDisabled();
      await page.getByRole("checkbox").nth(1).check();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath("discovery.png"),
        fullPage: true,
      });
      await button("Import selected (1)").click();
      await expect(button("Research 1")).toBeVisible();
      await page.getByRole("button", { name: /Designer 2/ }).click();
      await expect(page.getByRole("link", { name: /Jobicy/i })).toHaveAttribute(
        "href",
        "https://jobicy.com/jobs/2-design",
      );
      paused = true;
      await button("Find jobs").click();
      await expect(button("Search Jobicy")).toBeDisabled();
      await expect(page.getByText(/Jobicy is paused/)).toBeVisible();
      await button("Add company").click();
      await expect(page.getByLabel("Company name")).toBeVisible();
      expect(calls).toHaveLength(1);
      expect(external).toEqual([]);
    } finally {
      await stop();
    }
  });
