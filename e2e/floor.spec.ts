import { expect, test } from "@playwright/test";
import { bookRow, openFloor, priceOf } from "./helpers";

test.describe("the floor", () => {
  test("loads with the board, Clive's line, the ticker, 12 open books and Clive's nap", async ({
    page,
  }) => {
    await openFloor(page);

    await expect(page.getByRole("heading", { name: "THE PIT", level: 1 })).toBeVisible();
    await expect(page.locator("blockquote.clive-says .who")).toHaveText("Clive says");
    await expect(page.locator("blockquote.clive-says")).not.toHaveText(/^\s*Clive says\s*$/);

    await expect(page.locator('[aria-label="Latest trades"]')).toBeVisible();

    await expect(page.locator("table.board tbody tr.row")).toHaveCount(12);
    await expect(page.getByRole("tab", { name: /Today's books/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await expect(page.locator(".nap-tag")).toHaveText("Clive's nap");
    await expect(page.locator(".nap")).toContainText("Clive says");
    await expect(page.locator(".nap .call")).toContainText(
      /The call BRL-1 is drifting like a shopping trolley, out from \S+ to 9\/2\. The ticket still says In Progress\./,
    );
  });

  test("the odds format switches a price between fractional, decimal and percent", async ({
    page,
  }) => {
    await openFloor(page);
    const odds = priceOf(page, "BRL-8", "Back").locator(".p-odds");

    await page.getByRole("radio", { name: "Fractional odds" }).click();
    await expect(page.getByRole("radio", { name: "Fractional odds" })).toBeChecked();
    await expect(odds).toHaveText(/\/|Evens/);

    await page.getByRole("radio", { name: "Decimal odds" }).click();
    await expect(page.getByRole("radio", { name: "Decimal odds" })).toBeChecked();
    await expect(odds).toHaveText(/^\d+\.\d\d$/);

    await page.getByRole("radio", { name: "Percentages" }).click();
    await expect(page.getByRole("radio", { name: "Percentages" })).toBeChecked();
    await expect(odds).toHaveText(/%$/);
  });

  test("the tabs open the form guide, the jobs board, the draft room and the books", async ({
    page,
  }) => {
    await openFloor(page);

    await page.getByRole("tab", { name: /The form guide/ }).click();
    await expect(page.getByRole("tab", { name: /The form guide/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: /The form guide/ })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Brier" })).toBeVisible();

    await page.getByRole("tab", { name: /Jobs board/ }).click();
    await expect(page.getByRole("tab", { name: /Jobs board/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: /Wanted/ })).toBeVisible();

    await page.getByRole("tab", { name: "Draft room" }).click();
    await expect(page.getByRole("tab", { name: "Draft room" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: /Draft room/ })).toBeVisible();

    await page.getByRole("tab", { name: "The books" }).click();
    await expect(page.getByRole("tab", { name: "The books" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: /The books/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Audit the books" })).toBeVisible();
  });

  test("Audit the books reports a balanced ledger", async ({ page }) => {
    await openFloor(page);
    await page.getByRole("tab", { name: "The books" }).click();

    await page.getByRole("button", { name: "Audit the books" }).click();

    await expect(page.locator("p.empty").filter({ hasText: /balance to the penny/ })).toBeVisible();
    await expect(page.getByText(/mismatches 0/)).toBeVisible();
  });

  test("a book row names its work item and shows the room and Clive", async ({ page }) => {
    await openFloor(page);
    const row = bookRow(page, "BRL-8");
    await expect(row).toContainText("Will BRL-8");
    await expect(row.getByRole("button", { name: /^Back \S+ \d+%, Will BRL-8 / })).toBeVisible();
    await expect(row.getByRole("button", { name: /^Lay \S+ \d+%, Will BRL-8 / })).toBeVisible();
  });
});
