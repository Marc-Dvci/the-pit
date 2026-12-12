import { expect, test } from "@playwright/test";
import { openFloor, placeSlip, priceOf, purseChips, slipDock, toast } from "./helpers";

test.describe("the bet slip", () => {
  test("tapping a price adds it to the slip, and tapping it again removes it", async ({ page }) => {
    await openFloor(page);
    const dock = slipDock(page);
    const price = priceOf(page, "BRL-8", "Back");

    await price.click();
    await expect(price).toHaveAttribute("aria-pressed", "true");
    await expect(dock.getByRole("tab", { name: /^Bet slip/ }).locator(".count")).toHaveText("1");
    await expect(dock.locator("ul.sels li")).toHaveCount(1);

    await price.click();
    await expect(price).toHaveAttribute("aria-pressed", "false");
    await expect(dock.getByRole("tab", { name: /^Bet slip/ }).locator(".count")).toHaveCount(0);
    await expect(dock.locator("p.slip-empty").first()).toBeVisible();
  });

  test("a single bet places, shows the receipt, drops the chips and gets the room's answer", async ({
    page,
  }) => {
    await openFloor(page);
    const before = await purseChips(page);

    await priceOf(page, "BRL-8", "Back").click();
    await placeSlip(page);

    const receipt = page.locator(".receipt");
    await expect(receipt).toBeVisible();
    await expect(receipt.locator(".stamped")).toHaveText("PLACED");
    await expect(receipt).toContainText("Will BRL-8");
    await expect(receipt.locator(".answers .fine")).toHaveText("The room answers");
    await expect.poll(() => purseChips(page)).toBeLessThan(before);

    await receipt.getByRole("button", { name: "Another?" }).click();
    await expect(receipt).toHaveCount(0);
    await expect(slipDock(page).locator("p.slip-empty").first()).toBeVisible();
  });

  test("two selections on different books make an accumulator that places", async ({ page }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Back").click();
    await priceOf(page, "BRL-2", "Back").click();

    const dock = slipDock(page);
    const accumulator = dock.getByRole("radio", { name: "Accumulator" });
    await expect(accumulator).toBeEnabled();
    await accumulator.click();
    await expect(accumulator).toHaveAttribute("aria-checked", "true");

    await expect(dock.locator(".acca-name")).toHaveText("Double");
    await expect(dock.locator(".acca-odds")).toHaveText(/^(Evens|\d+\/\d+)$/);

    await placeSlip(page);
    const receipt = page.locator(".receipt");
    await expect(receipt).toBeVisible();
    await expect(receipt.locator(".stamped")).toHaveText("PLACED");
    await expect(receipt.locator(".rline strong")).toHaveText("Double");
  });

  test("your own work cannot go in an accumulator", async ({ page }) => {
    await openFloor(page);
    // BRL-1 is assigned to the trader, so a leg on it is their own work.
    await priceOf(page, "BRL-8", "Back").click();
    await priceOf(page, "BRL-1", "Back").click();

    const dock = slipDock(page);
    await dock.getByRole("radio", { name: "Accumulator" }).click();
    await expect(dock.locator(".acca-box p.bad")).toContainText(
      "Your own work cannot go in an accumulator",
    );
    await expect(dock.locator(".acca-name")).toHaveText("Accumulator");
  });

  test("My bets lists the open single with a Cash out button, and cashing out shows a toast", async ({
    page,
  }) => {
    await openFloor(page);
    await priceOf(page, "BRL-8", "Back").click();
    await placeSlip(page);
    const receipt = page.locator(".receipt");
    await expect(receipt).toBeVisible();
    await receipt.getByRole("button", { name: "Another?" }).click();

    const dock = slipDock(page);
    await dock.getByRole("tab", { name: /^My bets/ }).click();
    const bet = dock.locator(".bet").filter({ hasText: "Will BRL-8" });
    await expect(bet).toBeVisible();

    await bet.getByRole("button", { name: /^Cash out/ }).click();
    await expect(toast(page, "Cashed out for")).toBeVisible();
    await expect(bet).toHaveCount(0);
  });
});
