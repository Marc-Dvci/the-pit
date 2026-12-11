import { expect, test } from "@playwright/test";
import { openFloor, placeSlip, playJira, priceOf, slipDock } from "./helpers";

test.describe("settling a book", () => {
  test("a winning back settles on Move to Done, pays once, and shows as W in My bets", async ({
    page,
  }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Back").click();
    await placeSlip(page);
    await page.locator(".receipt").getByRole("button", { name: "Another?" }).click();

    await playJira(page, "BRL-8", "Move to Done");

    const winner = page.getByRole("dialog", { name: "Winner" });
    await expect(winner).toBeVisible();
    await expect(winner.locator(".win-amount")).toHaveText(/^\+\d/);

    await winner.getByRole("button", { name: "Collect" }).click();
    await expect(winner).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("table", { name: /Open books/ })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Winner" })).toHaveCount(0);

    const dock = slipDock(page);
    await dock.getByRole("tab", { name: /^My bets/ }).click();
    await expect(
      dock.locator(".bet").filter({ hasText: "Will BRL-8" }).locator(".pip.won"),
    ).toHaveText("W");
  });

  test("a laid book that settles on Move to Done shows a toast and no winner's dialog", async ({
    page,
  }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Lay").click();
    await placeSlip(page);
    await page.locator(".receipt").getByRole("button", { name: "Another?" }).click();

    await playJira(page, "BRL-8", "Move to Done");

    await expect(page.locator(".toast.lost").filter({ hasText: "Will BRL-8" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Winner" })).toHaveCount(0);
  });
});
