import { test, expect, type Page } from '@playwright/test';
import { fresh, heroGo, say, startLesson, useTestProfile } from './helpers';

const SUB = '.screen.lesson .topbar-title .sub';

async function label(page: Page, text: string) {
  await expect(page.locator(SUB)).toHaveText(text);
}

test.describe('T01 不填问卷就开始；外观猜不出答案', () => {
  test('一下进第一课，选项长相一样、题目不泄题', async ({ page }) => {
    await fresh(page);
    // 首页没有问卷：没有表单、下拉和单选
    await expect(page.locator('.app form select, .app input[type=radio], .app select')).toHaveCount(0);
    await (await heroGo(page)).click();
    await expect(page).toHaveURL(/#lesson$/);
    await expect(page.locator('#answer-input')).toBeVisible();
    await label(page, '第 1 步：派哪辆车');

    const opts = page.locator('.options [id^="opt-"]');
    await expect(opts).toHaveCount(3);
    const look = await opts.evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return { cls: e.className, w: Math.round(r.width), h: Math.round(r.height), bg: s.backgroundColor, color: s.color, fw: s.fontWeight, len: e.textContent!.trim().length };
      }),
    );
    expect(new Set(look.map((l) => l.cls)).size, '三个选项的样式类一样').toBe(1);
    expect(new Set(look.map((l) => l.bg + l.color + l.fw)).size, '颜色和字重一样').toBe(1);
    expect(new Set(look.map((l) => l.len)).size, '字数一样').toBe(1);
    expect(Math.max(...look.map((l) => l.h)) - Math.min(...look.map((l) => l.h))).toBeLessThanOrEqual(1);
    // 题目标题只说步骤，不出现答案
    await expect(page.locator('.screen.lesson .topbar-title')).not.toContainText(/甲|乙/);
  });

  test('正确选项的位置每次开课都可能不同', async ({ page }) => {
    const seen = new Set<number>();
    for (let i = 0; i < 10 && seen.size < 2; i++) {
      await page.goto('/#today');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await (await heroGo(page)).click();
      const ids = await page.locator('.options [id^="opt-"]').evaluateAll((els) => els.map((e) => e.id));
      seen.add(ids.indexOf('opt-A'));
    }
    expect(seen.size, '「派甲车」至少出现在两个不同位置').toBeGreaterThan(1);
  });
});

test.describe('T02 同一题不同回答，下一步各自合适', () => {
  test.beforeEach(async ({ page }) => {
    await startLesson(page);
  });

  test('正确且有依据 → 换条件', async ({ page }) => {
    await say(page, '甲，它6秒就到了，乙要8秒');
    await label(page, '第 2 步：换个条件');
    await expect(page.locator('.lesson-talk')).toContainText('6秒就到了');
  });

  test('只猜中结论 → 追问依据', async ({ page }) => {
    await say(page, '甲');
    await label(page, '第 1 步：说说依据');
  });

  test('合理异议 → 存成待验证想法，仍停在原题', async ({ page }) => {
    await say(page, '载重会不会影响速度？');
    await expect(page.getByText('记成了一个待验证的想法')).toBeVisible();
    await label(page, '第 1 步：派哪辆车');
  });

  test('答偏 → 在第 6 秒定格，图上标出乙还差 5 米', async ({ page }) => {
    await say(page, '乙，因为速度快');
    await label(page, '第 1 步：看第 6 秒');
    await expect(page.locator('#bench .freeze-stamp')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#bench')).toContainText('乙还差 5 米');
    await expect(page.locator('.lesson-talk')).toContainText('第 6 秒按下暂停');
  });

  test('只摆数字没说选哪辆 → 不替他选，接着问', async ({ page }) => {
    await say(page, '乙要8秒，甲6秒');
    await label(page, '第 1 步：派哪辆车');
    await expect(page.locator('.turn.tutor').last()).toContainText('你派哪辆车');
  });

  test('想看示范 → 示范后把下一题交给我', async ({ page }) => {
    await page.locator('#act-demo').click();
    await label(page, '第 2 步：换个条件');
    await expect(page.locator('.lesson-talk')).toContainText('我示范一遍');
  });

  test('脑子空白 → 退一小步，题目不变', async ({ page }) => {
    await page.locator('#act-blank').click();
    await label(page, '第 1 步：派哪辆车');
    await expect(page.locator('.turn.tutor').last()).toContainText('先只看一个数');
  });

  test('讲透 → 完整讲解后进下一题', async ({ page }) => {
    await page.locator('#act-full').click();
    await label(page, '第 2 步：换个条件');
  });

  test('先停 → 保存、不再前进，可以接着做', async ({ page }) => {
    await page.locator('#answer-input').fill('乙更快所以');
    await page.locator('#act-pause').click();
    await expect(page.locator('.answer-area.paused')).toContainText('没发出的话：「乙更快所以」');
    await page.locator('#lesson-resume').click();
    await label(page, '第 1 步：派哪辆车');
    await expect(page.locator('#answer-input')).toHaveValue('乙更快所以');
  });

  test('以后都别提醒 → 提醒全关', async ({ page }) => {
    await page.locator('#lesson-menu').click();
    await page.locator('#menu-stop').click();
    await expect(page.getByText('所有学习提醒已关闭')).toBeVisible();
    await page.goto('/#me');
    await expect(page.locator('#reminders-restore')).toBeVisible();
  });

  test('不回复时不会自己跳题', async ({ page }) => {
    const before = await page.locator('.turn').count();
    await page.waitForTimeout(6000);
    await label(page, '第 1 步：派哪辆车');
    expect(await page.locator('.turn').count()).toBe(before);
  });
});

test.describe('T03 半句话退出、重开后恢复', () => {
  test('原题、草稿、提示和当前问题都在；跨两个提醒周期不重置不补债', async ({ page, context }) => {
    await useTestProfile(page);
    await page.goto('/#today');
    await (await heroGo(page)).click();
    await say(page, '乙，因为速度快');
    await label(page, '第 1 步：看第 6 秒');
    await expect(page.locator('#bench .freeze-stamp')).toBeVisible({ timeout: 15_000 });
    await page.locator('#answer-input').fill('第6秒的时候乙还');
    await page.waitForTimeout(900); // 草稿写进存储
    await page.close(); // 结束“进程”

    const p2 = await context.newPage();
    await p2.goto('/#today');
    await expect(p2.locator('#profile-band')).toContainText('测试档案');
    await expect(await heroGo(p2)).toHaveText('接着做');
    await (await heroGo(p2)).click();
    await label(p2, '第 1 步：看第 6 秒');
    await expect(p2.locator('#answer-input')).toHaveValue('第6秒的时候乙还');
    await expect(p2.locator('#bench .freeze-stamp')).toBeVisible();
    await expect(p2.locator('.lesson-talk')).toContainText('第 6 秒按下暂停');

    // 跨过两个提醒周期
    await p2.goto('/#me');
    await p2.locator('#clock-1d').click();
    await p2.locator('#clock-1d').click();
    await p2.locator('#clock-30m').click();
    await p2.goto('/#today');
    await expect(p2.locator('.app')).not.toContainText(/欠|补做|补上|扣分|落下/);
    expect(await p2.locator('#reminder-banner').count()).toBeLessThanOrEqual(1);
    await (await heroGo(p2)).click();
    await label(p2, '第 1 步：看第 6 秒');
    await expect(p2.locator('#answer-input')).toHaveValue('第6秒的时候乙还');
    await p2.goto('/#progress');
    await expect(p2.locator('#all-attempts')).toContainText('1 次');
  });
});

test.describe('T04 看过答案后复述', () => {
  test('留下成果但不算独立首答；推进到复测点，换题并带反例', async ({ page }) => {
    await useTestProfile(page);
    await page.goto('/#today');
    await (await heroGo(page)).click();
    await page.locator('#act-full').click();
    await label(page, '第 2 步：换个条件');
    await say(page, '乙，因为路一样长，乙速度快');
    await label(page, '收尾：回想题');
    await say(page, '比用时，谁用时短谁先到');
    await expect(page.locator('.answer-area.done')).toContainText('下次见面');

    // 成果：笔记里有这张卡；进展里“独立首答”没有亮
    await page.goto('/#notes');
    await expect(page.locator('.app')).toContainText('什么时候看速度，什么时候看用时');
    await page.goto('/#progress');
    await expect(page.locator('#level-understood').locator('..')).toHaveClass(/\byes\b/);
    await expect(page.locator('#level-independent').locator('..')).not.toHaveClass(/\byes\b/);

    // 推进到回想点
    await page.goto('/#me');
    await page.locator('#clock-3d').click();
    await page.goto('/#today');
    await expect(await heroGo(page)).toHaveText('开始');
    await (await heroGo(page)).click();
    await expect(page).toHaveURL(/#recall$/);
    await page.locator('#recall-input').fill('比用时，6秒比8秒短，甲先到');
    await page.locator('#recall-input').press('Enter');
    await expect(page.locator('#recall-result')).toContainText('自己想起来了');

    // 再推进到复测点：换数字，带一个“条件不够”的反例
    let reached = false;
    for (let i = 0; i < 6 && !reached; i++) {
      await page.goto('/#me');
      await page.locator('#clock-3d').click();
      await page.goto('/#today');
      if ((await (await heroGo(page)).textContent()) === '开始') {
        await (await heroGo(page)).click();
        reached = /#retest$/.test(page.url());
        if (!reached) await page.goto('/#today');
      }
    }
    expect(reached, '到了复测点，今天页给出复测').toBe(true);
    await expect(page.locator('.screen.retest')).toContainText('这组复测发生在模拟时间里');
    for (let k = 0; k < 6; k++) {
      if (await page.locator('#rt-finish').isVisible()) break;
      await expect(page.locator('.item')).toHaveCount(1); // 上一题滑走了再点
      await page.locator('.item .options [id^="rt-"]').first().click();
      await page.locator('#rt-submit').click();
    }
    await page.locator('#rt-finish').click();
    await expect(page.locator('.results-list')).toContainText('条件够不够');
    await expect(page.locator('.results-list')).not.toContainText('12 米 · 6 秒');
  });
});

test.describe('T05 AI 误评时凭材料申诉', () => {
  test('模型听错 → 申诉更正，能力记录和修订记录一起改', async ({ page }) => {
    await useTestProfile(page);
    await page.goto('/#me');
    await page.locator('#model-mode-test_misread').click();
    await page.goto('/#today');
    await (await heroGo(page)).click();
    await say(page, '不选乙，选甲，6秒到');
    await page.locator('#consent-model-yes').click();
    // 模型把“乙”当成了选择：判成答偏
    await label(page, '第 1 步：看第 6 秒');
    await page.locator('#lesson-menu').click();
    await page.locator('#menu-appeal').click();
    await expect(page.locator('#appeal-sheet')).toContainText('不选乙，选甲，6秒到');
    await expect(page.locator('#appeal-sheet')).toContainText('由模型得出');
    await page.locator('#claim-A').click();
    await page.locator('#appeal-submit').click();
    await expect(page.locator('#appeal-result')).toContainText('已更正');
    await expect(page.locator('#appeal-sheet .revisions')).toContainText('wrong');
    await page.keyboard.press('Escape');
    await expect(page.locator('.lesson-talk')).toContainText('刚才我理解错了');

    await page.goto('/#progress');
    await expect(page.locator('#level-understood').locator('..')).toHaveClass(/\byes\b/);
  });

  test('原话里没有的意思不能事后改口', async ({ page }) => {
    await startLesson(page);
    await say(page, '乙，因为速度快');
    await label(page, '第 1 步：看第 6 秒');
    await page.locator('#lesson-menu').click();
    await page.locator('#menu-appeal').click();
    await page.locator('#claim-A').click();
    await page.locator('#appeal-submit').click();
    await expect(page.locator('#appeal-result')).not.toContainText('已更正');
  });
});

