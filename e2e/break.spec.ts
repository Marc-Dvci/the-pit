import { expect, test } from "@playwright/test";
import { openFloor, placeSlip, priceOf, slipDock } from "./helpers";

test.describe("taking a break", () => {
  test("an hour off shows the break line, and a bet made during it is refused", async ({
    page,
  }) => {
    await openFloor(page);

    await page.getByRole("button", { name: "Take a break" }).click();
    await page
      .getByRole("group", { name: "Take a break" })
      .getByRole("button", { name: "An hour" })
      .click();

    await expect(page.locator(".on-break")).toContainText("You are on a break until");
    await expect(page.getByRole("button", { name: "Take a break" })).toHaveCount(0);

    await priceOf(page, "BRL-8", "Back").click();
    await placeSlip(page);

    await expect(slipDock(page).getByRole("alert")).toContainText(/on a break/);
    await expect(page.locator(".receipt")).toHaveCount(0);
  });
});
