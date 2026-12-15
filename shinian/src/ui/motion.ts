// 统一的动效语言：同一类动作用同一种弹簧。学习时安静，探索时活泼，突破时有分寸地庆祝。
import type { Transition } from 'framer-motion';

export const spring = {
  /** 按钮、选项：跟手、几乎不回弹 */
  press: { type: 'spring', stiffness: 700, damping: 42, mass: 0.6 } as Transition,
  /** 卡片、面板展开 */
  soft: { type: 'spring', stiffness: 300, damping: 32 } as Transition,
  /** 底部面板 */
  sheet: { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 } as Transition,
  /** 整页推入 */
  page: { type: 'spring', stiffness: 340, damping: 36, mass: 0.9 } as Transition,
  /** 拉直、定格这类教学形变：慢一点，看得清过程 */
  morph: { type: 'spring', stiffness: 120, damping: 20, mass: 1 } as Transition,
  /** 突破印章：有弹性但很快停下 */
  stamp: { type: 'spring', stiffness: 520, damping: 18, mass: 0.8 } as Transition,
};

export const fade: Transition = { duration: 0.18, ease: [0.2, 0, 0, 1] };

/** 新内容出现：从下方轻轻浮上 */
export const rise = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: spring.soft,
};

export const PLAY_SPEED = 2; // 演示时 1 秒真实时间走 2 秒模拟时间（界面上会标出）
