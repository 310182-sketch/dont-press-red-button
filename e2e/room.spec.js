import { expect, test } from "@playwright/test";

async function createRoom(page, name = "房主") {
  await page.goto("/");
  await page.getByLabel("你的暱稱").fill(name);
  await page.getByRole("button", { name: "建立新房間" }).click();
  await expect(page.getByRole("heading", { name: "揪團忍住！" })).toBeVisible();
  return page.locator(".room-code-box strong").innerText();
}

async function joinRoom(page, code, name) {
  await page.goto(`/?room=${code}`);
  await page.getByLabel("你的暱稱").fill(name);
  await page.getByRole("button", { name: "加入", exact: true }).click();
  await expect(page.getByRole("heading", { name: "揪團忍住！" })).toBeVisible();
}

test("多人挑戰同步星星，勝負仍由紅色按鈕決定", async ({ browser }) => {
  const hostContext = await browser.newContext();
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const otherContext = await browser.newContext();
  try {
    const host = await hostContext.newPage();
    const guest = await mobileContext.newPage();
    const other = await otherContext.newPage();
    const code = await createRoom(host);
    await joinRoom(guest, code, "訪客");
    await joinRoom(other, code, "朋友");
    await expect(host.getByText("3 / 8")).toBeVisible();
    await host.getByRole("button", { name: "30 秒", exact: true }).click();
    await expect(guest.getByRole("button", { name: "30 秒", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(guest.getByRole("button", { name: "90 秒", exact: true })).toBeDisabled();
    await host.getByRole("button", { name: "開始挑戰" }).click();
    await expect(guest.locator(".challenge-card")).toBeVisible();
    const prompt = await guest.locator(".challenge-card p").innerText();
    const label = prompt.match(/「(.+?)」/)[1];
    await guest.getByRole("button", { name: `選擇${label}` }).click();
    await expect(guest.getByText("答對了，獲得一顆星！")).toBeVisible();
    await expect(host.locator(".player").filter({ hasText: "訪客" }).locator(".player-stars")).toHaveText("✦ 1");
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await guest.getByRole("button", { name: "按下紅色按鈕會立即出局" }).click();
    await expect(guest.getByText("你已出局，繼續觀戰")).toBeVisible();
    await other.getByRole("button", { name: "按下紅色按鈕會立即出局" }).click();
    await expect(host.getByText("最後的忍者！")).toBeVisible();
    await expect(host.locator(".winners")).toHaveText("房主");
    await host.getByRole("button", { name: "再玩一次" }).click();
    await expect(guest.locator(".challenge-heading strong")).toHaveText("✦ 0");
  } finally {
    await Promise.all([hostContext.close(), mobileContext.close(), otherContext.close()]);
  }
});

test("重新整理時遇到暫時性錯誤，恢復後會回到原本的房間", async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    const code = await createRoom(host);
    await joinRoom(guest, code, "訪客");
    await expect(host.getByText("2 / 8")).toBeVisible();
    await host.getByRole("button", { name: "開始挑戰" }).click();
    await expect(host.getByRole("heading", { name: "忍住，別按。" })).toBeVisible();
    const playerId = await host.evaluate(() => JSON.parse(sessionStorage.getItem("red-button-session")).playerId);

    let temporarilyUnavailable = true;
    await host.route("**/api/rooms/**", async (route) => {
      if (temporarilyUnavailable && route.request().method() === "GET") {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "暫時無法連線" }) });
      } else await route.continue();
    });
    await host.reload();
    await expect(host.getByRole("heading", { name: "正在找回房間" })).toBeVisible();
    await expect(host.getByText("連線暫時中斷，正在重新連線……")).toBeVisible();
    temporarilyUnavailable = false;
    await expect(host.getByRole("heading", { name: "忍住，別按。" })).toBeVisible({ timeout: 10_000 });
    await expect(host.getByText("2 / 8")).toBeVisible();
    expect(await host.evaluate(() => JSON.parse(sessionStorage.getItem("red-button-session")).playerId)).toBe(playerId);
  } finally {
    await Promise.all([hostContext.close(), guestContext.close()]);
  }
});
