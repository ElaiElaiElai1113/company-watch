import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
for (const width of [1360, 390]) {
  test("demo review at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name: string) => page.getByRole("button", { name });
    await page.goto("/");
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
    await page.waitForTimeout(180);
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
    await page.getByRole("searchbox").fill("no such company");
    await expect(
      page.getByText("No matching updates.", { exact: false }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}
