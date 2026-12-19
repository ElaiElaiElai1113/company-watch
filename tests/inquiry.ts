import { expect, type Locator, type Page } from "@playwright/test";

const claim = "I tested a printed station map.";
const message =
  "Hello, I’m interested in the map design placement. " +
  claim +
  " Are you still accepting samples?";
const saved = "Version 1 · Ready for human review · Unsent · Manual";

// Exercise the real tab order. No mouse, forced focus or DOM edits.
export async function inquiry(page: Page, code: string, returning: boolean) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const label = (name: string) => page.getByLabel(name);
  const summary = (name: string) => page.getByText(name, { exact: true });
  const key = (name: string) => page.keyboard.press(name);
  const fit = async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  };
  async function reach(target: Locator) {
    await expect(target).toBeVisible();
    for (let step = 0; step < 55; ++step) {
      if (await target.evaluate((el) => el === document.activeElement)) {
        await expect(target).toBeInViewport();
        expect(
          await target.evaluate((el) => getComputedStyle(el).outlineStyle),
        ).not.toBe("none");
        return;
      }
      await key("Tab");
    }
    throw new Error("Cannot tab to " + target.toString());
  }
  async function press(target: Locator, action = "Enter") {
    await reach(target);
    await key(action);
  }
  async function type(name: string, text: string) {
    await reach(label(name));
    await key("ControlOrMeta+a");
    await page.keyboard.insertText(text);
  }
  async function pick(name: string, text: string) {
    await reach(label(name));
    await key("Home");
    await page.keyboard.type(text[0]);
    await expect(label(name)).toHaveValue(text);
  }
  if (!returning) {
    await press(button("Add your first company"));
    await type("Company name", "Fictional Transit");
    await type("Public page", "https://transit.example/jobs");
    await pick("What did you find?", "Invitation");
    await press(button("Save company"));
    await expect(label("Search employers")).toBeFocused();
    await type("Search employers", "Missing company");
    await press(button("Clear search"));
    await expect(label("Search employers")).toBeFocused();
  }
  await press(
    page.getByRole("button", { name: /Fictional Transit.*Invitation/ }),
  );
  await expect(
    page.getByRole("heading", { name: "Fictional Transit" }),
  ).toBeFocused();
  if (!returning) {
    await press(summary("Review evidence"));
    await type(
      "Supporting evidence",
      "Local designers welcome. Open now. No prior experience needed.",
    );
    for (const name of [
      "Source and instructions",
      "Explicit invitation",
      "Location and work",
      "Employer, schedule",
    ])
      await pick(name, "Yes");
    await fit();
    await press(button("Save review"));
    await expect(page.locator(".decision").first()).toBeFocused();
    await expect(page.locator(".decision strong")).toHaveText("Invited");
    await press(summary("Review evidence"));
  }
  await press(summary("Route & contact history"));
  await expect(page.locator(".contacts [aria-live]").first()).toBeFocused();
  if (!returning) {
    await type(
      "Exact hiring instructions",
      "Email your own introduction. Use Map design as subject.",
    );
    await pick("What does the employer welcome?", "Introductions");
    await pick("Writing restrictions", "Manual");
    await type("Recruiting email", "jobs@transit.example");
    await type("Published address", "jobs@transit.example");
    await type("Exact subject", "Map design");
    await type("Second official source", "https://transit.example/design");
    await press(label("I confirmed the same"), "Space");
    await reach(label("Have you contacted"));
    await key("End");
    await expect(label("Have you contacted")).toHaveValue(
      "No previous contact",
    );
    await type("Checked by", "Robin");
    await type("Records checked", "Fictional history and exclusions sheet");
    await press(label("I checked all channels"), "Space");
    await fit();
    await press(button("Save contact check"));
  }
  await expect(summary("Manual draft")).toBeVisible();
  await expect(page.locator(".contacts [aria-live]").first()).toBeFocused();
  await press(summary("Writing & outcomes"));
  await type("Private code", code);
  await press(button("Open private records"));
  const status = page.locator(".writing > [aria-live]");
  await expect(status).toBeFocused();
  if (!returning) {
    await type("Unsent message", message);
    await type("Exact claim", claim);
    await type("Proof reference", "Map print log");
    await type("How I verified", "Compared print log with the map");
    await type("Reason for this version", "First inquiry");
    await press(label("I verified every claim"), "Space");
    await pick("Writing verdict", "Ready for human review");
    await press(button("Save unsent version"));
    await expect(page.getByRole("alert")).toContainText(
      "Read the message aloud",
    );
    await expect(status).toBeFocused();
    await press(label("I read this aloud"), "Space");
    await press(button("Save unsent version"));
  }
  await expect(summary(saved)).toBeVisible();
  await expect(label("Unsent message")).toHaveValue(message);
  await expect(summary("Optional local rewrite")).toHaveCount(0);
  await expect(summary("Optional Codex packet")).toHaveCount(0);
  await fit();
}
