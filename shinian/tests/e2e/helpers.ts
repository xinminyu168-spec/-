import { expect, type Page } from '@playwright/test';

export const PHONE = 'phone-360';

/** 打开一个干净的应用（每个测试各自一份浏览器存储） */
export async function fresh(page: Page, hash = 'today') {
  await page.goto('/#' + hash);
  await expect(page.locator('.app')).toBeVisible();
}

export async function stepLabel(page: Page) {
  return (await page.locator('.screen.lesson .topbar-title .sub').textContent())?.trim();
}

/** 今天页的主按钮。换推荐时旧卡片会淡出一小会儿，等只剩一张再点 */
export async function heroGo(page: Page) {
  const l = page.locator('#hero-go');
  await expect(l).toHaveCount(1);
  return l;
}

export async function startLesson(page: Page) {
  await fresh(page);
  await (await heroGo(page)).click();
  await expect(page.locator('#answer-input')).toBeVisible();
}

/** 在课堂里说一句话（打字发送） */
export async function say(page: Page, text: string) {
  const box = page.locator('#answer-input');
  await box.fill(text);
  await box.press('Enter');
}

/** 切到测试档案（时间可以快进，记录标为模拟） */
export async function useTestProfile(page: Page) {
  await fresh(page, 'me');
  await page.locator('#profile-test').click();
  await expect(page.locator('#profile-band')).toContainText('测试档案');
}

export async function noHorizontalOverflow(page: Page) {
  const over = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.app *'));
    const w = window.innerWidth;
    return els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        const st = getComputedStyle(e);
        if (st.position === 'fixed' || st.visibility === 'hidden') return false;
        // 横向可滚的工具条和隐藏在屏外的整页不算
        if (e.closest('.bench-tools, .scroll, .full[style*="translateX(100%)"]')) return false;
        return r.right > w + 1;
      })
      .map((e) => `${e.tagName.toLowerCase()}.${e.className}`.slice(0, 80))
      .slice(0, 5);
  });
  expect(over, '有元素超出屏幕右边：' + over.join('，')).toEqual([]);
}
