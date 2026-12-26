import { test, expect } from "@playwright/test";
test("private dashboard, validation, persistence and sign out", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Password").fill("Local-only-123!");
  await page.getByRole("button", { name: "Sign in" }).click();
  const input = page.getByLabel("Note title");
  await input.fill("   ");
  await page.getByText("Add note").click();
  await expect(page.locator('form span[role="status"]')).toContainText(
    "Enter a title",
  );
  const title = "Release " + Date.now();
  await input.fill(title);
  await page.getByText("Add note").click();
  await expect(page.getByText(title)).toBeVisible();
  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
  await page.getByText("Sign out").click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/");
});
