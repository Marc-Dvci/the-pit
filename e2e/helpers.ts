import { expect, type Locator, type Page } from "@playwright/test";

export const FLOOR = "/#/floor";
export const PANEL = "/#/panel/BRL-1";
export const ADMIN = "/#/admin";
export const PAPER = "/#/paper";

/** Opens the floor and waits for the board of open books. */
export async function openFloor(page: Page) {
  await page.goto(FLOOR);
  await expect(page.getByRole("table", { name: /Open books/ })).toBeVisible();
}

/** The row of the board for a work item, found by its question, e.g. "Will BRL-8 be done by ...?". */
export function bookRow(page: Page, key: string): Locator {
  return page.locator("table.board tbody tr.row").filter({ hasText: new RegExp(`Will ${key} `) });
}

/** The Back or Lay price of a work item's book on the board. Its aria-label names the book. */
export function priceOf(page: Page, key: string, side: "Back" | "Lay"): Locator {
  return bookRow(page, key).getByRole("button", {
    name: new RegExp(`^${side} \\S+( \\d+%)?, Will ${key} `),
  });
}

/** The bet slip docked on the floor, or the sheet over the issue panel. */
export function slipDock(page: Page): Locator {
  return page.locator('section[aria-label="Bet slip"]').first();
}

/** The chip count in the purse. It rolls to its new value, so read it after the roll settles. */
export async function purseChips(page: Page): Promise<number> {
  const text = await page.locator(".purse .chips").innerText();
  return Number(text.replace(/[^\d.]/g, ""));
}

/** Places whatever is on the slip: "Place bet · 25 chips", "Place 2 bets", or "Place accumulator". */
export async function placeSlip(page: Page) {
  await slipDock(page).locator("button.place").click();
}

/** Plays Jira in the Pretend Jira section: picks a work item and presses one of its buttons. */
export async function playJira(page: Page, key: string, action: string) {
  await page.locator("#pk").selectOption(key);
  await page.getByRole("button", { name: action, exact: true }).click();
}

/** The toast whose text contains the given words. */
export function toast(page: Page, words: string | RegExp): Locator {
  return page.locator(".toasts .toast").filter({ hasText: words });
}
