import { expect, test } from "@playwright/test";
import { PANEL, placeSlip } from "./helpers";

test.describe("the issue panel for BRL-1", () => {
  test("shows the book, Clive's early warning and the insider note", async ({ page }) => {
    await page.goto(PANEL);

    await expect(page.getByText("Clive, the house quant")).toBeVisible();
    await expect(page.locator(".warning")).toContainText("days early");
    await expect(
      page.getByText("so your trades on this book are filed on the work item"),
    ).toBeVisible();
  });

  test("Back it opens the slip sheet, and Escape closes it", async ({ page }) => {
    await page.goto(PANEL);

    await page.getByRole("button", { name: /^Back it/ }).click();
    const sheet = page.locator("section.dock.sheet");
    await expect(sheet).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Bet slip/ })).toBeVisible();
  });

  test("placing from the sheet files the trade on the work item", async ({ page }) => {
    await page.goto(PANEL);
    await page.getByRole("button", { name: /^Back it/ }).click();
    await expect(page.locator("section.dock.sheet")).toBeVisible();

    await placeSlip(page);

    const receipt = page.locator(".receipt");
    await expect(receipt).toBeVisible();
    await expect(receipt.locator(".stamped")).toHaveText("PLACED");
    await expect(receipt.locator(".filed-box")).toContainText("FILED ON THE WORK ITEM");
  });
});
