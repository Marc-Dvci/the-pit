import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, openFloor, PANEL, PAPER, placeSlip, playJira, priceOf } from "./helpers";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Runs axe for WCAG 2.0 and 2.1 levels A and AA on the page as it stands. On failure the message
 * lists each violation with its impact, the first node's selector and its HTML, so it can be fixed.
 */
async function expectNoAxeViolations(page: Page, label: string) {
  // @axe-core/playwright resolves its own playwright-core (a newer copy than @playwright/test's), so
  // the Page type differs by package path only. The page object is the same at runtime.
  type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];
  const { violations } = await new AxeBuilder({ page: page as unknown as AxePage })
    .withTags(WCAG_TAGS)
    .analyze();
  const report = violations.map((v) => {
    const node = v.nodes[0];
    return [
      `${v.id} [${v.impact ?? "unknown"}] ${v.help} (${v.nodes.length} node${v.nodes.length === 1 ? "" : "s"})`,
      `  target: ${node ? node.target.map(String).join(" ") : "-"}`,
      `  html: ${node ? node.html : "-"}`,
      `  why: ${node?.failureSummary ? node.failureSummary.replace(/\s+/g, " ") : "-"}`,
    ].join("\n");
  });
  expect(report, `axe violations on ${label}`).toEqual([]);
}

test.describe("accessibility (axe, WCAG 2 A and AA)", () => {
  test("the floor has no violations", async ({ page }) => {
    await openFloor(page);
    await expectNoAxeViolations(page, "the floor");
  });

  test("the floor with a selection in the slip has no violations", async ({ page }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Back").click();
    await expect(page.locator("ul.sels li")).toHaveCount(1);
    await expectNoAxeViolations(page, "the floor with a selection in the slip");
  });

  test("the receipt has no violations", async ({ page }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Back").click();
    await placeSlip(page);
    await expect(page.locator(".receipt")).toBeVisible();
    await expectNoAxeViolations(page, "the receipt");
  });

  test("the winner's dialog has no violations", async ({ page }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Back").click();
    await placeSlip(page);
    await page.locator(".receipt").getByRole("button", { name: "Another?" }).click();
    await playJira(page, "BRL-8", "Move to Done");
    await expect(page.getByRole("dialog", { name: "Winner" })).toBeVisible();
    await expectNoAxeViolations(page, "the winner's dialog");
  });

  test("the issue panel has no violations", async ({ page }) => {
    await page.goto(PANEL);
    await expect(page.getByText("Clive, the house quant")).toBeVisible();
    await expectNoAxeViolations(page, "the issue panel for BRL-1");
  });

  test("the Late Edition has no violations", async ({ page }) => {
    await page.goto(PAPER);
    await expect(page.getByRole("article", { name: "The Late Edition" })).toBeVisible();
    await expectNoAxeViolations(page, "the Late Edition");
  });

  test("the back office has no violations", async ({ page }) => {
    await page.goto(ADMIN);
    await expect(page.getByRole("heading", { name: /The demo company/ })).toBeVisible();
    await expectNoAxeViolations(page, "the back office");
  });
});
