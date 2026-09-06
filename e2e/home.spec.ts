import { expect, test } from "@playwright/test";

test("홈 페이지가 정상 응답하고 주요 콘텐츠를 표시한다", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("Create Next App");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /To get started, edit the page\.tsx file\./,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Deploy Now" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Documentation", exact: true }),
  ).toBeVisible();
});
