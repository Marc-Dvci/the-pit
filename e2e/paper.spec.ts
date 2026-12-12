import { expect, test } from "@playwright/test";
import { openFloor, PANEL, PAPER } from "./helpers";

test.describe("the Late Edition", () => {
  test("is a tab on the floor, and leads on the ticket the room has stopped believing", async ({
    page,
  }) => {
    await openFloor(page);
    await page.getByRole("tab", { name: "The Late Edition" }).click();

    const paper = page.getByRole("article", { name: "The Late Edition" });
    await expect(paper.locator(".splash")).toHaveText("‘In Progress’, claims ticket");
    await expect(paper.locator(".standfirst")).toContainText("The room says 19%. Clive says 73%.");
    await expect(paper.locator(".chase li")).toHaveCount(2);
  });

  test("flags a ticket in Jira in one click, and stops the press", async ({ page }) => {
    await page.goto(PAPER);
    await page.getByRole("button", { name: "Flag it in Jira: BRL-4" }).click();

    await expect(page.locator(".toast")).toContainText("BRL-4 is flagged in Jira");
    await expect(page.locator(".stop-press")).toContainText("BRL-4 has been flagged");
    await expect(page.locator(".chase li")).toHaveCount(1);
  });

  test("the flag shows on the ticket's own book", async ({ page }) => {
    await page.goto(PANEL.replace("BRL-1", "BRL-4"));
    await page.getByRole("button", { name: "Flag it in Jira" }).click();

    await expect(page.locator(".ok-line")).toContainText("Flagged in Jira");
    await expect(page.getByRole("button", { name: "Flag it in Jira" })).toHaveCount(0);
  });
});
