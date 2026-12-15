# 十年之约 · 交接

给学习者用的私人导师应用：安卓手机和平板优先，竖屏为主，横屏和平板改成左侧竖排导航。

## 试用与发布
- 试用入口是一个 Claude 页面（只有所有者能看）：https://claude.ai/artifact/DynzXK7zm23dWxFWYMkhQL
- 重新发布：`npm run build:page`，把 `dist-page/` 里的 `index.html` 和 `assets/` 下的文件发布到同一个页面（同一 slug），旧的资源文件用 remove 去掉。
- 页面能力：`db`、`user`、`sample`、`dictation`、`downloads`。页面里只能用 `#名字` 路由，不能弹 alert/confirm。

## 命令
- `npm run dev`：本地开发
- `npm run typecheck` / `npm test` / `npm run e2e`（端到端只写了课堂部分）
- `npm run serve`：自带服务端（模型密钥只放服务端环境变量 `ANTHROPIC_API_KEY`，见 `server/index.ts`）

## 结构
- `src/core/`：内容和规则，不碰界面。第一课在 `lesson1.ts`（题目、选项、每种回答的下一步）；复测题在 `retest.ts`；其余练习在 `notice.ts`、`coast.ts`、`timerPage.ts`。
- `src/ui/`：界面和动效；`src/platform/`：存储、模型、口述、下载、震动。
- 三个档案分开存：`me`（自己）、`sample`（样例）、`test`（可快进时间，记录标为模拟）。

## 写内容时要守的
- 课程分支里导师说的话一律用传进来的 `say()`；它会把这一轮的话统一接到返回的会话上。换到新的一步时，新题目必须说出来（`tests/unit/lesson.test.ts` 里“换到新的一步时，新题目一定说出来”守着）。
- 同一组兄弟元素里 React 的 key 不能重复（选项列表和输入框曾经同用 `stepId` 做 key，导致选项出现两份）。

## 动效约定
- 弹簧统一用 `src/ui/motion.ts` 里的几种：按钮 `press`、卡片 `soft`、面板 `sheet`、整页 `page`、教学形变 `morph`、印章 `stamp`。
- 可点的东西用 `kit.tsx` 的 `Btn`、`Chip`、`IconBtn`、`Row`（自带水波、按下回弹和震动）；新做的按钮也用 `useRipple()`。
- 震动只用 `platform/haptics.ts` 里命名好的几种。
- 实验台（`ui/bench/Bench.tsx`）里小车的位置只由数据决定，动效只加在外观上（停靠回弹、每秒留点、零件随车）。
