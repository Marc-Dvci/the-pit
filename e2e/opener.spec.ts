import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openFloor, toast } from "./helpers";

// Two copies of playwright-core, one page: see a11y.spec.ts.
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

test.describe("opening books, and what chips are worth", () => {
  test("the purse says what chips are worth, in money and at work", async ({ page }) => {
    await openFloor(page);
    const ask = page.getByRole("button", { name: "What are these worth?" });
    await ask.click();
    await expect(ask).toHaveAttribute("aria-expanded", "true");
    const panel = page.getByRole("region", { name: "What chips are worth" });
    await expect(panel).toContainText("In money, nothing.");
    await expect(panel).toContainText("First pick of the next sprint");
    const { violations } = await new AxeBuilder({ page: page as unknown as AxePage })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations).toEqual([]);
    await panel.getByRole("button", { name: "Right you are" }).click();
    await expect(panel).toHaveCount(0);
  });

  test("a project opens in one press, and says what it found", async ({ page }) => {
    await openFloor(page);
    await page.getByText("Open another book", { exact: true }).click();
    await expect(page.getByLabel("Your project")).toHaveValue("BRL");
    await page.getByRole("button", { name: "Open the books" }).click();
    await expect(toast(page, "Open for business on BRL")).toBeVisible();
  });

  test("a question in JQL becomes a book on the board", async ({ page }) => {
    await openFloor(page);
    await page.getByText("Open another book", { exact: true }).click();
    await page.getByLabel("Question").fill("How many stories turn up this week?");
    await page.getByLabel("JQL that answers it").fill("project = BRL AND issuetype = Story");
    await page.getByRole("button", { name: "Open the book", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "How many stories turn up this week?", exact: true }),
    ).toBeVisible();
    const { violations } = await new AxeBuilder({ page: page as unknown as AxePage })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations).toEqual([]);
  });
});
