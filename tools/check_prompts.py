#!/usr/bin/env python3
"""检查出图文档里每段完整提示词都写了色彩搭配。

完整提示词：代码块里既有风格开头（虚幻引擎5渲染 / Unreal Engine 5 render），
又有风格结尾（宽银幕 / --ar）。中文的要有"色彩搭配："，英文的要有"color scheme:"。

用法：python3 tools/check_prompts.py [文档路径 ...]，默认查 docs 下所有 Markdown 文档。
"""
import pathlib
import re
import sys

DOCS = pathlib.Path(__file__).resolve().parent.parent / "docs"
# (风格开头, 必须有的写法, 怎么补)
LANGS = (
    ("虚幻引擎5渲染", "色彩搭配：",
     "色彩搭配：主色是…（大面积），对比色是…（中等面积），点缀是…（少量）；冷暖或明暗怎么配，"),
    ("Unreal Engine 5 render", "color scheme:",
     "color scheme: … dominant over large areas, … as the secondary color, small accents of …, how they pair,"),
)
TAILS = ("宽银幕", "--ar ")
# 已验证的样板保持出图时的原文，不补色彩搭配。这份名单只许减少，不许新增。
KNOWN = ("巨型鹦鹉螺壳", "giant nautilus shell")


def main(paths, whole_docs=True):
    errors, used = [], set()
    blocks = []
    for path in paths:
        text = pathlib.Path(path).read_text(encoding="utf-8")
        blocks += [(path, text, m) for m in re.finditer(r"^```[^\n]*\n(.*?)^```", text, flags=re.S | re.M)]
    for path, text, m in blocks:
        block = m.group(1)
        if not any(t in block for t in TAILS):
            continue
        known = [k for k in KNOWN if k in block]
        if known:
            used.update(known)
            continue
        line = text.count("\n", 0, m.start()) + 1
        for head, need, fix in LANGS:
            if head in block and need not in block:
                errors.append(f"{path} 第 {line} 行的提示词没写色彩搭配。在世界段里加一句：{fix}（见文档第 6 节世界段）")
    for k in sorted(set(KNOWN) - used) if whole_docs else ():
        errors.append(f"tools/check_prompts.py 的 KNOWN 里还有“{k}”，文档里已经找不到这段样板了，把它从 KNOWN 删掉。")
    for e in errors:
        print(e)
    if not errors:
        print("提示词检查通过：每段完整提示词都写了色彩搭配。")
    return 1 if errors else 0


if __name__ == "__main__":
    args = sys.argv[1:]
    sys.exit(main(args or sorted(DOCS.rglob("*.md")), whole_docs=not args))
