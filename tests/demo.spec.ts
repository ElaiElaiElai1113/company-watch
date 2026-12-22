import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
for (const width of [1360, 390]) {
  test("demo review at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name: string) => page.getByRole("button", { name });
    await page.goto("/");
    await button("Feed inbox").press("Enter");
    await expect(
      page.getByRole("heading", { name: "Research inbox" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(button("Simulate timeout")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(button("Inbox 4")).toBeVisible();
    if (width < 800) await button("Northline").click();
    await expect(page.locator("article")).toContainText(
      "Each reservation supports one participant",
    );
    await expect(page.locator("article")).toContainText("regression test");
    await expect(page.locator(".match")).toContainText("How I checked it");
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + "/" + width + ".png",
        fullPage: true,
      });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await button("Save for research").click();
    await button("Simulate timeout").click();
    await expect(page.getByRole("alert")).toContainText("Last success");
    await button("Retry check").click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await button("Saved 1").click();
    if (width < 800) await button("Northline").click();
    const download = page.waitForEvent("download");
    await button("Export brief").click();
    const file = await download;
    expect(file.suggestedFilename()).toContain("sample-");
    const saved = JSON.parse(await readFile(await file.path(), "utf8"));
    expect(saved).toMatchObject({
      format: "company-watch/1",
      demo: true,
      review: "saved",
      hiring: "unknown",
      eligibility: "unknown",
      pay: "unknown",
    });
    expect(saved.matches[0].verification).toContain("same ID");
    await expect(page.locator(".match")).toContainText(
      saved.matches[0].verification,
    );
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    await button("Dismissed 1").click();
    if (width < 800) await button("Northline").click();
    await button("Restore").click();
    await button("Inbox 4").click();
    await page.getByRole("combobox").selectOption({ label: "Arc & Co" });
    await button("Matches only").click();
    await expect(
      page.getByText("No matching updates.", { exact: false }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}

for (const width of [1360, 390, 320]) {
  test("guided practice is isolated at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const unsafe: string[] = [];
    page.on("pageerror", (error) => unsafe.push(error.message));
    page.on("console", (line) => {
      if (line.type() === "error") unsafe.push(line.text());
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin === "http://127.0.0.1:4482" &&
        (url.pathname === "/" || url.pathname.startsWith("/assets/")) &&
        route.request().method() === "GET"
      )
        return route.continue();
      unsafe.push(url.href);
      return route.abort();
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    async function capture(name: string) {
      await expect(page.getByText("Interactive demo · Sample feed")).toBeVisible();
      await expect(
        page.locator("textarea, input, [contenteditable], form"),
      ).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (process.env.CAPTURE) {
        await page.mouse.move(0, 0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: process.env.CAPTURE + "/" + name + "-" + width + ".png",
          fullPage: true,
        });
      }
    }
    await page.goto("/");
    await expect(page.getByText("Hold", { exact: true })).toBeVisible();
    await expect(page.getByText(/One opening, two references/)).toBeVisible();
    await expect(page.getByText(/Finland is eligible/)).toHaveCount(0);
    await capture("hold");
    for (const name of [
      "Developer",
      "Designer",
      "Feed inbox",
      "Reset demo",
      "Reveal careers update",
    ]) {
      await page.keyboard.press("Tab");
      await expect(button(name)).toBeFocused();
    }
    await page.keyboard.press("Enter");
    await expect(page.locator("h1")).toBeFocused();
    await expect(page.getByText("Qualified", { exact: true })).toBeVisible();
    await expect(page.getByText(/Finland is eligible/)).toBeVisible();
    await expect(
      page.getByText(/replayed the same ticket twice/),
    ).toBeVisible();
    await capture("comparison");
    await page.keyboard.press("Tab");
    await expect(button("Back")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(button("Check contact history")).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.locator("h1")).toBeFocused();
    await expect(page.getByText("Blocked", { exact: true })).toBeVisible();
    await expect(page.getByText(/already answered Robin/)).toBeVisible();
    await capture("blocked");
    await button("Try the designer story").press("Enter");
    await expect(page.getByText("Research", { exact: true })).toBeVisible();
    await expect(page.getByText(/Hi Foldleaf/)).toHaveCount(0);
    await button("Read the invitation").press("Enter");
    await expect(page.locator("h1")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(button("Ask about timing")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(
      page.getByText("Would you like to see the layout?"),
    ).toBeVisible();
    await expect(page.getByText(/Check permission/)).toBeVisible();
    await capture("design");
    await button("Try the feed inbox").press("Enter");
    await expect(page.locator("h1")).toBeFocused();
    await button("Run check").press("Enter");
    await expect(button("Inbox 4")).toBeVisible();
    await capture("inbox");
    await page.getByRole("button", { name: /^Reset/ }).press("Enter");
    await expect(page.getByText("Hold", { exact: true })).toBeVisible();
    await button("Designer").click();
    await button("Read the invitation").click();
    await expect(button("Ask about timing")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await button("Feed inbox").click();
    await expect(button("Inbox 3")).toBeVisible();
    expect(
      await page.evaluate(async () => [
        localStorage.length,
        sessionStorage.length,
        (await indexedDB.databases()).length,
        document.cookie,
      ]),
    ).toEqual([0, 0, 0, ""]);
    expect(unsafe).toEqual([]);
  });
}
