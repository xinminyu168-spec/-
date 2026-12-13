#!/usr/bin/env python3
"""量一张 AI 出图是不是灰蒙蒙：四条合格线全过才算过。

用法：python3 tools/color_check.py 图1.jpg [图2.png ...]
需要 Pillow 和 numpy。有一张不过，退出码就是 1。

四条线来自参考作品和满意样板的实测，见 docs/AI概念场景图制作核心逻辑.md 第 7 节和附录。
"""
import sys

import numpy as np
from PIL import Image

# (名字, 判断, 要求)
LINES = (
    ("最暗 1% 的亮度", lambda v: v <= 8, "≤ 8，最暗处要接近黑"),
    ("最亮 5% 的亮度", lambda v: v >= 75, "≥ 75，亮部要够亮"),
    ("鲜艳面积 %", lambda v: v >= 10, "≥ 10，目标 20"),
    ("中间调饱和度", lambda v: v >= 15, "≥ 15，目标 20"),
)


def srgb_to_lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], 1)


def measure(path):
    im = Image.open(path).convert("RGB")
    im.thumbnail((600, 600))
    lab = srgb_to_lab(np.asarray(im).reshape(-1, 3).astype(float))
    light, chroma = lab[:, 0], np.hypot(lab[:, 1], lab[:, 2])
    p1, p95 = np.percentile(light, [1, 95])
    mid = (light >= 35) & (light < 70)
    return (
        float(p1),
        float(p95),
        float((chroma > 25).mean() * 100),
        float(chroma[mid].mean()) if mid.any() else 0.0,
    )


def main(paths):
    if not paths:
        print(__doc__.strip())
        return 2
    failed = False
    for path in paths:
        values = measure(path)
        marks = [ok(v) for (_, ok, _), v in zip(LINES, values)]
        failed |= not all(marks)
        print(f"{path}：{'合格' if all(marks) else '不合格'}")
        for (name, _, rule), v, good in zip(LINES, values, marks):
            print(f"  {'✓' if good else '✗'} {name} {v:.1f}（要求 {rule}）")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
