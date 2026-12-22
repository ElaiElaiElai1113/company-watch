import { test, expect } from "@playwright/test";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { inquiry } from "./inquiry.ts";
export async function local(port: string, home: string, mockWriter = false) {
  const args = ["--import", "./tests/fixtures/feeds.mjs"];
  if (mockWriter) args.push("--import", "./tests/fixtures/writer.mjs");
  const proc = spawn(process.execPath, [...args, "server/start.ts"], {
    env: {
      ...process.env,
      PORT: port,
      WATCH_HOME: home,
      WATCH_OLLAMA_MODEL: mockWriter ? "sample" : "",
    },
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
test("offline first inquiry by keyboard at narrow and wide widths", async ({
  page,
}, info) => {
  const home = await mkdtemp(join(tmpdir(), "inquiry-"));
  const url = "http://127.0.0.1:4692";
  const stop = await local("4692", home);
  try {
    // Report the stalled action before the whole journey hits its deadline.
    page.setDefaultTimeout(7000);
    const external: string[] = [];
    await page.route("**/*", (route) => {
      if (
        route
          .request()
          .url()
          .startsWith(url + "/")
      )
        return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    const code = (
      await readFile(join(home, "private-session.txt"), "utf8")
    ).trim();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 690 });
    await page.goto(url);
    await expect(
      page.getByRole("button", { name: "Add your first company" }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: info.outputPath("first-steps.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 320, height: 800 });
    await test.step("Save by keyboard at 320px", () =>
      inquiry(page, code, false));
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.reload();
    await test.step("Reopen by keyboard at 1280px", () =>
      inquiry(page, code, true));
    await page.evaluate(() => document.fonts.ready);
    const writing = page.locator(".writing");
    await writing.evaluate((el) => el.scrollIntoView());
    const bounds = (await writing.boundingBox())!;
    await page.screenshot({
      path: info.outputPath("inquiry.png"),
      clip: { x: bounds.x - 15, y: 0, width: bounds.width + 30, height: 575 },
    });
    // Lose connectivity before sending a local save request. Keep the unsaved change.
    const body = page.getByLabel("Unsent message");
    const edited = (await body.inputValue()) + " Thank you.";
    await body.fill(edited);
    await page.getByLabel("Reason for this version").fill("Polite closing");
    await page.getByLabel("I verified every claim").check();
    const save = page.getByRole("button", { name: "Save unsent version" });
    await page.route(url + "/api/workspace", (route) => route.abort(), {
      times: 1,
    });
    await save.press("Enter");
    await expect(page.getByRole("alert")).toContainText("Connection lost");
    await expect(body).toHaveValue(edited);
    await save.press("Enter");
    await expect(
      page.getByText(/Version 2 · Changes needed · Unsent/),
    ).toBeVisible();
    await expect(body).toHaveValue(edited);
    expect(external).toEqual([]);
  } finally {
    // Release open browser connections before waiting for server.close().
    try {
      await page.close();
    } finally {
      await test.step("Stop the isolated workspace", stop);
    }
  }
});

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
      await page
        .getByText("Route & contact history", { exact: true })
        .press("Enter");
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
      const config = await readFile(join(home, "config.json"), "utf8");
      const address = page.getByLabel("Public feed URL");
      await expect(button("Run check")).toBeDisabled();
      await page.getByLabel("Company name").fill("Cedar Kite");
      await address.fill("https://127.1/rss");
      await button("Add feed").press("Enter");
      await expect(page.getByRole("alert")).toContainText("public HTTPS");
      await expect(address).toHaveValue("https://127.1/rss");
      await address.fill("https://example.org/news.xml");
      await address.press("Enter");
      await expect(page.getByText(/Feed added locally/)).toBeVisible();
      await expect(button("Run check")).toBeEnabled();
      await expect(page.getByText(/Unchecked/)).toBeVisible();
      await button("Run check").click();
      await expect(page.getByText("Cedar Kite update").first()).toBeVisible();
      await page.getByLabel("Company name").fill("Same");
      await address.fill("https://EXAMPLE.org:443/news.xml#again");
      await button("Add feed").click();
      await expect(page.getByRole("alert")).toContainText(
        "already on your list",
      );
      await page.screenshot({
        path: info.outputPath("feeds.png"),
        fullPage: true,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await button("Remove Cedar Kite feed").press("Enter");
      await expect(page.getByText(/Feed removed/)).toBeVisible();
      await expect(button("Run check")).toBeDisabled();
      expect(await readFile(join(home, "config.json"), "utf8")).toBe(config);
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
    await page.getByText("Route & contact history", { exact: true }).click();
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
    const stop = await local("4689", home, true);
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
      await expect(button("Add your first company")).toBeVisible();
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
      await page
        .getByText("Route & contact history", { exact: true })
        .press("Enter");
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
        .getByText("Writing & outcomes", { exact: true })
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
      await page.getByText("Route & contact history", { exact: true }).click();
      await page.getByText("Writing & outcomes", { exact: true }).click();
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
      const rewrites: string[] = [];
      page.on("request", (req) => {
        if (req.url() !== url + "/api/workspace" || !req.postData()) return;
        const body = req.postDataJSON();
        if (body.op === "writing") rewrites.push(body.data.operation);
      });
      await page.getByText("Optional local rewrite").press("Enter");
      await fill("Exact passage to rewrite", claim);
      for (const pattern of [/no usable sentence/, /usage limit/, null]) {
        await button("Preview request").press("Enter");
        const payload = page.locator(".local-writer code");
        await expect(payload).toContainText(claim);
        expect(rewrites[0]).toBe("preview");
        await expect(payload).not.toContainText("Maple");
        const consent = page.getByLabel("I removed private");
        await expect(consent).not.toBeChecked();
        await consent.check();
        await button("Ask Ollama once").press("Enter");
        if (pattern) {
          await expect(page.getByText(pattern)).toBeVisible();
          await expect(page.getByLabel("Unsent message")).toHaveValue(
            /Hi Maple, I checked/,
          );
          await expect(consent).toHaveCount(0);
        }
      }
      await expect(page.locator(".comparison")).toContainText(
        "I reviewed the printed flyer.",
      );
      await page
        .locator(".local-writer")
        .screenshot({ path: info.outputPath("comparison.png") });
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await fill("Proof for the proposed claim", "New proof check");
      await fill("How I checked the new wording", "Rechecked original");
      await page.getByLabel("I verified every factual addition").check();
      await button("Save assisted version for editing").press("Enter");
      await expect(
        page.getByText(
          /Version 2 · Changes needed · Unsent · Assisted by Ollama/,
        ),
      ).toBeVisible();
      await expect(page.getByLabel("Unsent message")).toHaveValue(
        /Hi Maple, I reviewed/,
      );
      await expect(page.getByText("Optional Codex packet")).toHaveCount(0);
      const draftTab = await page.context().newPage();
      await draftTab.goto(url);
      await draftTab
        .getByRole("button", { name: /Invitation Invited Manual/ })
        .click();
      await draftTab
        .getByText("Route & contact history", { exact: true })
        .click();
      await draftTab.getByText("Writing & outcomes", { exact: true }).click();
      await draftTab
        .getByLabel("Private code")
        .fill(await readFile(join(home, "private-session.txt"), "utf8"));
      await draftTab
        .getByRole("button", { name: "Open private records" })
        .click();
      const unsaved = "I reviewed the printed flyer. Unsaved change.";
      await draftTab.getByLabel("Unsent message").fill(unsaved);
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
      await expect(recovered).toHaveValue(unsaved);
      await expect(recovered).toHaveJSProperty("readOnly", true);
      await expect(
        draftTab.getByRole("button", { name: "Save unsent version" }),
      ).toHaveCount(0);
      await expect(draftTab.getByText("Optional Codex packet")).toHaveCount(0);
      await expect(draftTab.getByText("Optional local rewrite")).toHaveCount(0);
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
      let empty = true;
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
                  existing: empty ? [] : [true, false, false],
                  skips: {
                    duplicate: 1,
                    invalid: 0,
                    paused: 0,
                    unsupported: 0,
                  },
                  rows: empty
                    ? []
                    : [1, 2, 3].map((i) => ({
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
      await expect(page.getByText(/No listings to import/)).toBeVisible();
      await button("Add a company manually").press("Enter");
      await expect(
        page.getByRole("heading", { name: "Add a company" }),
      ).toBeFocused();
      await button("Back to employers").click();
      empty = false;
      refreshed = false;
      await button("Find jobs").press("Enter");
      await expect(button("Search Jobicy")).toBeEnabled();
      await page.getByLabel("Keywords").fill("design, Figma");
      await page.getByLabel("Region").fill("apac");
      await button("Search Jobicy").press("Enter");
      await expect(page.getByText(/Partial coverage/)).toBeVisible();
      await expect(page.getByText(/Jobicy rate limit/)).toBeVisible();
      await expect.poll(() => refreshed).toBe(true);
      expect(calls).toEqual([
        { geo: "apac", industry: "", tag: "design, Figma" },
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
      expect(calls).toHaveLength(2);
      expect(external).toEqual([]);
    } finally {
      await stop();
    }
  });

// Synthetic PDF with a URI annotation. Text extraction must never visit it.
function samplePdf(line: string, pages = 1) {
  const content = "BT /F1 14 Tf 50 700 Td (" + line + ") Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count " +
      pages +
      " /Kids [" +
      "3 0 R ".repeat(pages) +
      "] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [6 0 R] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream",
    "<< /Type /Annot /Subtype /Link /Rect [0 0 30 40] /A << /S /URI /URI (https://untrusted.example/) >> >>",
  ];
  let file = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = file.length;
    file += i + 1 + " 0 obj\n" + body + "\nendobj\n";
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  const start = file.length;
  return Buffer.from(
    file +
      "xref\n0 7\n0000000000 65535 f \n" +
      offsets.join("") +
      "trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n" +
      start +
      "\n%%EOF\n",
  );
}
for (const width of [1360, 390])
  test(
    "guided profile and local suggestions " + width,
    async ({ page }, info) => {
      const home = await mkdtemp(join(tmpdir(), "guided-"));
      const stop = await local("4693", home);
      page.setDefaultTimeout(4000);
      const url = "http://127.0.0.1:4693";
      const external: string[] = [],
        posts: string[] = [];
      page.on("request", (r) => {
        if (!r.url().startsWith(url + "/")) external.push(r.url());
        if (r.method() === "POST") posts.push(r.postData()!);
      });
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const label = (name: string) => page.getByLabel(name, { exact: true });
      const fit = async () =>
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      try {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(url);
        await button("Practice with a sample").press("Enter");
        await button("Reveal careers update").click();
        await button("Reset demo").click();
        await expect(button("Reveal careers update")).toBeVisible();
        await button("Return to private workspace").click();
        await button("Open existing workspace").click();
        await button("Reload this workspace").click();
        await button("Start my search").press("Enter");
        await button("Skip setup").click();
        await button("My profile").click();
        const session = await readFile(
          join(home, "private-session.txt"),
          "utf8",
        );
        const unlock = async () => {
          await label("Session code").fill(session);
          await button("Unlock profile").click();
          await expect(label("Role")).toBeVisible();
        };
        await label("Session code").fill("invalid");
        await button("Unlock profile").click();
        await expect(page.getByRole("alert")).toContainText("current code");
        await unlock();
        await label("Role").fill("Garden planner");
        await page
          .getByRole("combobox", { name: "Role priority", exact: true })
          .selectOption("Preferred");
        await page
          .getByRole("combobox", { name: "Work arrangement", exact: true })
          .selectOption("Remote");
        await page
          .getByRole("combobox", {
            name: "Work arrangement priority",
            exact: true,
          })
          .selectOption("Required");
        await label("Time zone").fill("Bad zone");
        await button("Save profile").click();
        await expect(page.getByRole("alert")).toContainText("time zone");
        await expect(label("Role")).toHaveValue("Garden planner");
        await label("Time zone").fill("UTC");
        await fit();
        await page.screenshot({
          path: info.outputPath("profile.png"),
          fullPage: true,
        });
        await page.getByText("Use a résumé · optional").press("Enter");
        const input = label("Résumé file");
        const upload = (buffer: Buffer, name = "test.pdf") =>
          input.setInputFiles({
            buffer,
            name,
            mimeType: name.endsWith("pdf") ? "application/pdf" : "text/plain",
          });
        const invalid = async (buffer: Buffer) => {
          await upload(buffer);
          await expect(page.getByText(/Could not read/)).toBeVisible();
        };
        await invalid(Buffer.from("broken"));
        await invalid(samplePdf("Oversized", 11));
        await invalid(Buffer.alloc(2000001));
        await upload(
          Buffer.from("Created an orchard layout\nDiscard this private line"),
          "test.txt",
        );
        await expect(button("Discard")).toHaveCount(2);
        await button("Discard").last().click();
        await button("Discard remaining suggestions").click();
        await upload(samplePdf("Planned a garden and paths"));
        await expect(
          page.getByRole("textbox", { name: "My action" }),
        ).toHaveValue("Planned a garden and paths");
        await page
          .getByRole("textbox", { name: "My action" })
          .fill("Mapped the orchard");
        await expect(
          page.locator(".suggestion p", {
            hasText: "Planned a garden and paths",
          }),
        ).toBeVisible();
        await fit();
        await button("Confirm this action").press("Enter");
        await page
          .getByRole("combobox", { name: "Source", exact: true })
          .selectOption("School");
        await label("Task").fill("Campus orchard");
        await label("Result or how I checked it").fill("Checked sight lines");
        await expect(page.getByRole("checkbox").first()).not.toBeChecked();
        await button("Save profile").click();
        await expect(button("Resume setup")).toBeVisible();
        expect(posts.join("")).not.toMatch(
          /Discard this private|Planned a garden|Created an orchard/,
        );
        const headers = {
          "x-workspace": (await page
            .locator("html")
            .getAttribute("data-token"))!,
          "x-watch-action": "1",
          origin: url,
        };
        const api = async (op: string, data?: unknown) =>
          page.request.post(url + "/api/workspace", {
            headers,
            data: { op, data },
          });
        expect((await api("profile")).status()).toBe(401);
        expect(
          (await api("profile", { version: 1, profile: {} })).status(),
        ).toBe(401);
        expect(await (await api("list")).text()).not.toMatch(
          /Garden planner|Mapped the orchard/,
        );
        await page.reload();
        await button("Resume setup").click();
        await unlock();
        await expect(label("What I did")).toHaveValue("Mapped the orchard");
        await expect(label("Role")).toHaveValue("Garden planner");
        await button("Continue to employers").click();
        await button("Add company").click();
        await label("Company name").fill("Cedar Grove");
        await label("Public page").fill("https://cedar.example/jobs");
        await page.getByLabel("What did you find?").selectOption("Vacancy");
        await button("Save company").click();
        await page.getByRole("button", { name: /Vacancy Manual/ }).click();
        await page.getByText("Review evidence", { exact: true }).click();
        await page
          .getByLabel("Supporting evidence")
          .fill("Remote within permitted territories");
        for (const key of [
          "guard",
          "open",
          "location",
          "requirements",
          "roleMatch",
        ])
          await page.locator('select[name="' + key + '"]').selectOption("Yes");
        await button("Save review").click();
        await expect(page.locator(".decision strong")).toHaveText("Hold");
        await page
          .locator('select[name="arrangementMatch"]')
          .selectOption("Yes");
        await button("Save review").click();
        await expect(page.locator(".decision strong")).toHaveText("Qualified");
        await page.getByText("My work examples").click();
        await expect(page.getByText("Mapped the orchard")).toBeVisible();
        await button("My profile").click();
        await button("Unlock profile").click();
        await label("Role").fill("Landscape planner");
        await button("Save profile").click();
        await page.getByRole("button", { name: /Vacancy Hold/ }).click();
        await expect(
          page.getByText(/Search preferences changed/),
        ).toBeVisible();
        await page.reload();
        await page.getByRole("button", { name: /Vacancy Hold/ }).click();
        await expect(
          button("Unlock my profile to review evidence"),
        ).toBeVisible();
        expect(await page.content()).not.toContain("Mapped the orchard");
        expect(external).toEqual([]);
      } finally {
        await stop();
      }
    },
  );

for (const width of [1360, 390])
  test(
    "profession guidance and private filters " + width,
    async ({ page }, info) => {
      const home = await mkdtemp(join(tmpdir(), "professions-"));
      const stop = await local("4697", home);
      const url = "http://127.0.0.1:4697";
      const sent: unknown[] = [],
        external: string[] = [];
      // Hold the initial local availability response until the user has
      // chosen keywords. The preview must not depend on provider readiness.
      let release!: () => void;
      const availability = new Promise<void>((resolve) => {
        release = resolve;
      });
      try {
        await page.route("**/*", async (route) => {
          const request = route.request();
          if (!request.url().startsWith(url + "/")) {
            external.push(request.url());
            return route.abort();
          }
          if (request.url() === url + "/api/workspace") {
            const { op, data } = request.postDataJSON();
            if (op === "discover" && !data) await availability;
            if (op === "discover" && data) {
              sent.push(data);
              return route.fulfill({ status: 400 });
            }
          }
          return route.continue();
        });
        const session = await readFile(
          join(home, "private-session.txt"),
          "utf8",
        );
        const button = (name: string) =>
          page.getByRole("button", { name, exact: true });
        const field = (name: string) =>
          page.getByRole(
            [
              "Profession",
              "Career stage",
              "Role priority",
              "Type of work",
              "Type of work priority",
              "Profession for this search",
              "History event",
            ].includes(name)
              ? "combobox"
              : "textbox",
            { name, exact: true },
          );
        const fit = async () =>
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(url);
        await button("Start my search").click();
        await field("Session code").fill(session);
        await button("Unlock profile").press("Enter");
        await field("Profession").selectOption("Graphic designer");
        await field("Career stage").selectOption("Recent graduate");
        await button("Use role · Graphic designer").press("Enter");
        await field("Role priority").selectOption("Required");
        await field("Type of work").selectOption("Internship");
        await field("Type of work priority").selectOption("Required");
        await field("Home location").fill("Private Harbor");
        await expect(page.getByText(/printed proof/)).toBeVisible();
        await fit();
        await page
          .locator("fieldset")
          .first()
          .screenshot({ path: info.outputPath("profession.png") });
        await button("Save profile").click();
        await button("Find jobs").click();
        const choice = field("Profession for this search");
        await expect(choice).toHaveValue("Graphic designer");
        await expect(page.getByText(/graduate programs/)).toBeVisible();
        await expect(page.getByText(/next intake/)).toBeVisible();
        await expect(page.getByText(/portfolio site/)).toBeVisible();
        await expect(field("Industry")).toHaveValue("");
        await expect(field("Keywords")).toHaveValue("");
        await expect(button("Check availability")).toBeDisabled();
        await expect(button("Use suggested keywords")).toBeEnabled();
        await button("Use suggested keywords").press("Enter");
        await expect(field("Keywords")).toBeFocused();
        await expect(page.locator("code")).toContainText("graphic+designer");
        expect(sent).toEqual([]);
        release();
        await expect(button("Search Jobicy")).toBeEnabled();
        await expect(field("Keywords")).toBeFocused();
        await expect(field("Keywords")).toHaveValue(/graphic designer/i);
        await expect(page.locator("code")).toContainText("graphic+designer");
        await fit();
        await page
          .locator(".sheet")
          .screenshot({ path: info.outputPath("search.png") });
        await choice.selectOption("Operations coordinator");
        await expect(page.getByText(/coordinate handovers/)).toBeVisible();
        await expect(page.getByText(/portfolio site/)).toHaveCount(0);
        await expect(field("Keywords")).toHaveValue("");
        await button("Use suggested keywords").click();
        await field("Keywords").fill("operations assistant");
        await field("Keywords").press("Enter");
        await expect(page.locator("code")).toHaveText(
          "https://jobicy.com/api/jobs?count=100&tag=operations+assistant",
        );
        expect(sent).toEqual([]);
        await button("Search Jobicy").press("Enter");
        await expect(page.getByRole("alert")).toContainText(
          "Check the filters",
        );
        await expect(field("Keywords")).toHaveValue("operations assistant");
        expect(sent).toEqual([
          { industry: "", geo: "", tag: "operations assistant" },
        ]);
        await button("Add company").click();
        await field("Company name").fill("Cedar Kite");
        await field("Public page").fill("https://cedar.example/jobs");
        await button("Save company").click();
        const employer = page.getByRole("button", { name: /Company Manual/ });
        await employer.click();
        await page
          .getByText("Route & contact history", { exact: true })
          .click();
        await page.getByText("Record a contact restriction").click();
        await field("History event").selectOption("Opt-out");
        await field("Event evidence reference").fill("Employer request");
        await page.getByLabel("Keep this restriction").check();
        await button("Save restriction").click();
        await expect(page.getByText("Blocked", { exact: true })).toBeVisible();
        await button("My profile").click();
        await button("Unlock profile").click();
        await field("Profession").selectOption("Software developer");
        await expect(page.getByText(/a test that checked/)).toBeVisible();
        await expect(page.getByText(/printed proof/)).toHaveCount(0);
        await expect(field("Role")).toHaveValue("Graphic designer");
        await expect(field("Role priority")).toHaveValue("Required");
        await expect(field("Type of work")).toHaveValue("Internship");
        await expect(field("Career stage")).toHaveValue("Recent graduate");
        await field("Type of work").selectOption("Freelance");
        await field("Career stage").selectOption("Career changer");
        await button("Replace role with Software developer").click();
        await button("Save profile").click();
        await button("Find jobs").click();
        await expect(page.getByText(/deliverables, fee/)).toBeVisible();
        await expect(page.getByText(/transferable skill/)).toBeVisible();
        await expect(page.getByText(/new developer/)).toBeVisible();
        await expect(page.getByText(/next intake/)).toHaveCount(0);
        await button("Back to employers").click();
        await employer.click();
        await page
          .getByText("Route & contact history", { exact: true })
          .click();
        await expect(page.getByText(/Possible contact match/)).toContainText(
          "Opt-out",
        );
        await expect(page.getByText("Blocked", { exact: true })).toBeVisible();
        await button("My profile").click();
        await button("Unlock profile").click();
        await field("Profession").selectOption("Custom role");
        await field("Role").fill("Private Harbor gardener");
        await field("Type of work").selectOption("Contract");
        await button("Save profile").click();
        await button("Find jobs").click();
        await expect(choice).toHaveValue("Custom role");
        await expect(page.getByText(/duration confirmed/)).toBeVisible();
        await expect(page.getByText(/new developer/)).toHaveCount(0);
        await expect(page.locator("code")).toHaveText(
          "https://jobicy.com/api/jobs?count=100",
        );
        await expect(page.locator(".sheet")).not.toContainText(
          "Private Harbor",
        );
        await page.reload();
        await button("Find jobs").click();
        await expect(
          page.getByText(/resume your saved guidance/),
        ).toBeVisible();
        await expect(page.getByText(/duration confirmed/)).toHaveCount(0);
        expect(sent).toHaveLength(1);
        expect(external).toEqual([]);
      } finally {
        release();
        await stop();
      }
    },
  );
test("private client research, import, refusal, milestones and reload", async ({
  page,
}, info) => {
  const home = await mkdtemp(join(tmpdir(), "clients-"));
  const stop = await local("4697", home);
  try {
    page.setDefaultTimeout(4000);
    const origin = "http://127.0.0.1:4697";
    const outside: string[] = [];
    await page.route("**/*", (route) => {
      if (
        route
          .request()
          .url()
          .startsWith(origin + "/")
      )
        return route.continue();
      outside.push(route.request().url());
      return route.abort();
    });
    const code = (
      await readFile(join(home, "private-session.txt"), "utf8")
    ).trim();
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const field = (name: string) => page.getByLabel(name, { exact: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(origin);
    await expect(button("Find clients")).toBeEnabled();
    await button("Find clients").press("Enter");
    await field("Private session code").fill("wrong");
    await button("Unlock pipeline").press("Enter");
    await expect(page.getByRole("alert")).toContainText("code");
    await field("Private session code").fill(code);
    await button("Unlock pipeline").press("Enter");
    const upload = async (data: unknown) =>
      field("Preview research file").setInputFiles({
        name: "research.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
      });
    await upload({ items: [] });
    await expect(page.getByRole("alert")).toBeVisible();
    await upload({
      format: "client-research/1",
      items: [
        {
          company: "North",
          source: "Agency site",
          url: "https://north.example/partner",
          lane: "Agency",
          need: "We need help automating bookings",
        },
      ],
    });
    await button("Review North").press("Enter");
    await expect(
      page.getByRole("combobox", { name: "Service", exact: true }),
    ).toHaveValue("Automation");
    await page
      .getByRole("combobox", { name: "Route evidence", exact: true })
      .selectOption("Invited");
    await button("Save prospect").press("Enter");
    await expect(page.getByRole("alert")).toContainText("permission");
    await field("Decision maker and remit").fill("Partner lead");
    await field("Required channel").fill("Partner form");
    await field("Invitation and evidence").fill(
      "Agency partner page invites applications",
    );
    await field("Conversation").check();
    await field("Collected USD").fill("145.50");
    await button("Save prospect").press("Enter");
    await expect(button("Open North")).toBeVisible();
    await expect(page.getByText("$145.50", { exact: true })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(360);
    await page.screenshot({
      path: info.outputPath("client-mobile.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 880 });
    await page.reload();
    await button("Find clients").click();
    await field("Private session code").fill(code);
    await button("Unlock pipeline").press("Enter");
    await button("Open North").click();
    await expect(field("Collected USD")).toHaveValue("145.50");
    await page.screenshot({
      path: info.outputPath("client-wide.png"),
      fullPage: true,
    });
    expect(outside).toEqual([]);
  } finally {
    await stop();
  }
});
