# AI 概念场景图：制作核心逻辑

拆解对象：聊天里提供的 11 张参考作品（水印 DiSanXian / MenWangXing，发布在小红书）。原图是他人作品，没有放进仓库；文中 01–11 按发图顺序编号。尺寸和配色数字是对原图实测的；标"推断"的是根据画面做的判断，不是作者本人的说法。

## 结论

这类图好看，靠的是出图之前的四个决定，AI 只负责最后一步：

1. **设定**：一个熟悉的功能 + 一个陌生的形态 + 一个反常的环境。港口很普通，放到云海上就成了新东西。
2. **配色**：大面积压暗、压灰，只留一到两成画面给一两种浓烈的颜色。
3. **镜头**：同一个地方拍三个镜头——全貌、人走进去的视角、材质细节。
4. **包装**：统一电影宽画幅和品牌条，让每组图都像同一部电影的设定截图。

真正花工夫的是两件事：从大量出图里挑出对的那一张，以及让三个镜头看起来是同一个地方。

## 1. 作品形态（实测）

| 版式 | 整图 | 画面区 | 其他 |
|---|---|---|---|
| 竖版三联（01、03、04、07–11） | 1440×1920，3:4 | 三格各 1440×617（约 2.33:1），上下无缝拼接 | 底部 69 像素黑色品牌条 |
| 横版单帧（02、05、06） | 1440×810，16:9 | 1440×602，即 2.39:1 电影宽银幕 | 上下各 104 像素黑边，书法标题压在画面下沿中央 |

品牌条：左右各一个作者标志，中间是书法标题，两侧配横线和圆点。右下角"小红书号"和"小红书"角标是平台保存图片时加的，不是作者的设计。

为什么这样包装（推断）：

- 小红书封面是 3:4。三格竖拼，一个封面同时露出三个镜头，信息量是单张的三倍。
- 2.39:1 宽画幅加黑边是电影画面的标志。同一张图裁成电影画幅后，读者会把它当成"某部电影或游戏的设定"，而不是一张壁纸。

判断为 AI 生成的依据（推断）：09 楼面上那行字母是不成词的乱码；三格之间的细节并不严格对得上；大量重复单元有细碎的不规则变形。

## 2. 设定：熟悉的功能 × 陌生的形态 × 反常的环境

| # | 作品 | 熟悉的功能 | 陌生的形态 | 反常的环境 | 证明"有人在这里"的物件 |
|---|---|---|---|---|---|
| 01 | 雨林鳞片建筑 | 度假建筑、观景平台 | 层层叠叠的鳞片屋顶 | 雨林山脊、云雾 | 廊桥行人、玻璃温室、泳池 |
| 02 05 06 | 林间圆屋村 | 山村、牧场 | 苔藓厚顶的圆石屋，加葫芦、红幡、塔式小顶 | 巨树林、晨雾 | 羊群、晾衣绳、木桶、炊烟、栈道 |
| 03 | 紫色喇叭外星植物 | 一株植物 | 珍珠团 + 触手 + 喇叭口 | 灰白外星荒原 | 根系扎进岩石，远处有同类和巨型伞菌 |
| 04 | 巨树树洞村 | 村口、桥 | 倒伏巨树的空心树干当门洞 | 林谷、峡谷 | 木桥、楼梯、羊、穿斗篷的人 |
| 07 | 峡谷药谷 | 种药、晒药 | 悬崖梯田 + 挂满簸箕的木廊架 | 雾中深峡 | 簸箕里的药材、跌水、远处楼阁 |
| 08 | 红色树形城市 | 住宅、步行街 | 结构是树干树枝，居住舱挂在枝头 | 高楼群中 | 行人、电梯、阳台盆栽、站台 |
| 09 | 珊瑚粉解构学院 | 大学教学楼 | 尖锐三角体，星形平面 | 普通校园 | 台阶、学生、玻璃教室、屋顶花园 |
| 10 | 紫色菌丘荒原 | 一片地貌 | 像发酵面团或真菌的巨型丘体 | 外星荒原 | 穿探险装的人 |
| 11 | 云海灯塔港 | 货运港口 | 白石灯塔、木吊车、环形码头 | 浮在云海上的悬崖岛 | 货箱、吊篮、飞艇、栈桥 |

三条规律：

- **功能必须一眼看懂。** 观众先认出"这是港口、村子、学校"，才会去找哪里不一样。
- **陌生只放一到两处。** 要么改形态（建筑长出鳞片、城市长成树），要么改环境（港口浮在云海、村子藏进树洞），其余照现实来。全部陌生就看不懂了。
- **每张至少三样生活痕迹。** 羊、晾衣绳、木桶、葫芦、货箱、簸箕、行人、温室、泳池。这些东西证明有人住、有人干活，可信度主要靠它们。

想题材时，从下面三列各挑一个组合，再筛掉不好看的：

| 熟悉的功能 | 陌生的形态 | 反常的环境 |
|---|---|---|
| 港口、驿站、集市、学校、寺庙、温泉、车站、图书馆、酒坊、药铺、渔村、牧场 | 鳞片、贝壳、珊瑚、蜂巢、树根、菌褶、羽毛、折纸、骨骼、豆荚、花萼、晶簇 | 云海、悬崖、雨林、冰原、沙海、巨树内部、峡谷、外星荒原、海底、火山口 |

例如：渔村 × 贝壳 × 冰原；图书馆 × 菌褶 × 巨树内部；车站 × 豆荚 × 悬崖。

## 3. 配色：大面积压暗压灰，小面积撞色

![11 张参考作品的实测配色](images/ai-concept-palettes.png)

右侧两列：前一个数是高饱和（颜色明显浓烈）的像素占比，后一个数是接近黑色的像素占比。

11 张里有 10 张的浓烈部分不超过 22%（中位数约 12%）。唯一例外是 09 学院（约 38%），因为它的主角就是那面珊瑚粉墙。具体有四种做法：

1. **撞色型（01、03、10、08）**：一对互补或接近互补的颜色当主角。03 的紫色和黄绿各占约 10%–12%，其余全是珍珠白和灰；10 用紫色铺满，裂缝里藏薄荷绿和金橙；01 是黄绿鳞片 + 紫色边线 + 橙色管道。08 的红和绿本是一对互补色，但酒红和灰薄荷都压低了浓度（浓烈部分只有约 6%），对比强但不刺眼。
2. **单色主角型（09）**：珊瑚粉约占 28%，炭黑做阴影，芥末黄做点缀。
3. **暗调聚光型（02、04、05、06）**：约 40%–56% 的画面是深暗部，只有逆光照到的苔藓亮起来（黄绿约 9%–13%）。暗部本身就是画框，光只给重点。
4. **近单色型（07、11）**：07 浓烈部分只有约 0.3%，只用灰绿石头、深色木头和白雾，靠明暗和雾气分层；11 约 2%，蓝灰云海配暖白石头和木色，只有阳光是暖的。

**值得学的系列做法（推断）**：01 建筑、03 植物、10 地貌用的是同一套紫 + 黄绿/薄荷绿 + 橙金。作者很可能在用一套配色分别做建筑、生物、地貌——配色不变、题材轮换，系列感由此而来。

落到自己的图上：

- 先定三个颜色：主色（给主体）、对比色（与主色互补或接近互补：紫和黄绿、红和绿、橙和蓝）、点缀色（面积最小，放在边线、管道、灯光、人物衣服上）。
- 浓烈的颜色只给主体。天空、雾、岩石、森林保持灰、暗、淡。
- 三个颜色写进提示词，三个镜头用同一句配色描述。

## 4. 镜头：一个地方拍三个镜头

三种镜头分工：

- **全貌**：航拍或远景，交代整体轮廓和它与环境的关系。
- **走进去**：人的视角，常带前景遮挡（树洞、晒药架、飞艇缆绳）或人物背影，回答"人怎么到这里、在这里做什么"。
- **细节**：近景、仰视或室内，交代材质和构造。

8 组三联图的实际排法（从上到下）：

- 01：鳞片屋顶近景（细节）→ 雨林山脊全貌（全貌）→ 屋檐下的廊桥和行人（走进去）
- 03：植物特写（细节）→ 植物与远处巨型伞菌（全貌）→ 正上方俯视（换机位高度）
- 04：树洞里的村子（全貌）→ 从树洞里往外看（走进去）→ 树洞外侧（全貌）
- 07：峡谷全景（全貌）→ 晒药廊架内部往外看（走进去）→ 高处俯瞰到远处楼阁（全貌）
- 08：广场上仰望（走进去）→ 正立面（全貌）→ 半空步道（走进去）
- 09：外立面低角度仰视（全貌）→ 航拍星形平面（全貌）→ 中庭室内（细节）
- 10：航拍荒原和小人（全貌）→ 裂缝前的背影（走进去）→ 过肩远眺（走进去）
- 11：航拍港口加前景吊车（全貌）→ 从吊篮上过肩看灯塔（走进去）→ 侧面看吊车吊货（全貌）

规律：

- 三格的景别和机位高度不重复：至少一张从高处往下、一张在人眼高度。
- 至少一格有清楚的人物，背影最好用，观众会代入。
- 第一格放最抓眼的一张，不一定是全景（01、03 都把特写放第一格）。
- 三格细节不必严格一致，只要材质、配色、光线方向、天气一致，观众就会当成同一个地方。

## 5. 让图"像真的"的六个手法

1. **小人当比例尺**：10 的探险者、11 吊篮上的人、01 廊桥上的行人、07 穿长衫的人。没有人，巨大的东西看不出巨大。
2. **雾分出前中后**：几乎每张都有雾或云，越远越淡。前景暗，中景清楚，远景发白。
3. **前景遮挡、画中画**：02、06 的树干和挂着的葫芦，04 的树洞，07 的晒药架，11 的吊车和飞艇。
4. **同一单元大量重复**：鳞片、居住舱、簸箕、羊、紫色丘体、喇叭口。近处大、远处小，画面细密但不乱。
5. **侧逆光**：太阳低、从侧后方来，带光束（02、06、11）和亮边，形体立刻有体积。
6. **质感对比**：石头和苔藓、珍珠光面和粗糙根系、混凝土和植物。

## 6. 制作流程

**第 0 步：定系列。** 一个系列固定一套配色或一个世界观，连续做多组。配色和包装不变，观众更容易认出是你。

**第 1 步：写设定卡**，每组一张：

```
名称：云海灯塔港
功能：货运港口
形态：白石灯塔、木制吊车、石拱桥
环境：浮在云海上的悬崖岛
三色：白石（主）/ 蓝灰云海（对比）/ 暖金阳光（点缀）
光线：清晨低角度侧逆光，有光束
生活痕迹：货箱、吊篮、飞艇、栈桥、搬运工
人物：飞艇吊篮上的一个旅人（背影）
三个镜头：航拍全貌 / 吊篮上过肩看灯塔 / 侧面看吊车吊货
```

**第 2 步：先出"全貌"定稿。** 同一句提示词出 20–40 张，挑形态最清楚、轮廓最好认的一张。这一张决定整组的材质和配色。

**第 3 步：用定稿出另外两个镜头。** 提示词只改镜头那一段，其余一字不动，同时把定稿当参考图：

- Midjourney：定稿作风格参考（`--sref` 加图片链接）和对象参考（V7 的 `--oref`）。
- 支持多图参考或对话改图的模型（即梦、Gemini 图像、GPT 图像等）：上传定稿，写"同一个场景，换成从飞艇吊篮上越过旅人肩膀看灯塔的角度，其余不变"。
- 各工具的参数会更新，以你用的版本为准。

**第 4 步：三格一起调色。** 三张放在一起用同一套曲线：暗部同一种颜色，高光同一种颜色，整体亮度拉到接近。

**第 5 步：放大、裁切。** 三联每格裁到 1440×617，单帧裁到 1440×602。

**第 6 步：拼版。** 三联：1440×1920 画布，三格从上往下贴在第 0、617、1234 像素处，底部 1851–1920 放品牌条。单帧：1440×810 黑底，画面贴在第 104 像素处。

**第 7 步：过第 9 节的自检清单。**

## 7. 提示词模板

Midjourney（英文更稳）：

```
cinematic concept art, [镜头], [主体：功能 + 形态], [环境], [材质细节],
color palette of [主色], [对比色] and [点缀色], [生活痕迹], tiny people for scale,
[光线], layered atmospheric mist, highly detailed matte painting, photorealistic
--ar 7:3 --style raw --no text
```

单帧横图把 `--ar 7:3` 换成 `--ar 12:5`。`--no text` 用来减少乱码文字。

中文模型（如即梦）：

```
电影感概念设计图，[镜头]，[主体：功能＋形态]，位于[环境]，[材质细节]，
配色以[主色]为主、[对比色]对比、[点缀色]点缀，[生活痕迹]，
画面中有很小的人物体现尺度，[光线]，远处层层雾气，超精细，写实质感，宽银幕比例，画面中不要文字
```

镜头词：

| 镜头 | 英文 | 中文 |
|---|---|---|
| 全貌·航拍 | aerial establishing shot, high angle | 航拍全景，高角度俯瞰 |
| 全貌·远景 | wide shot from a distant ridge | 从远处山脊拍的远景 |
| 走进去·画中画 | eye-level view framed by [前景] | 人眼高度，透过[前景]看出去 |
| 走进去·过肩 | over-the-shoulder view of a traveler looking at [主体] | 越过旅人肩膀看向[主体] |
| 细节·仰视 | low-angle view under the [屋檐/结构] | 在[屋檐/结构]下仰视 |
| 细节·特写 | close-up of the [材质] surface | [材质]表面特写 |
| 细节·室内 | interior atrium view looking up | 室内中庭向上看 |
| 俯视 | top-down view | 正上方俯视 |

光线词：

- golden hour side backlight with god rays（黄金时段侧逆光，有光束）
- soft overcast light（阴天柔光，适合外星、药谷这类灰调）
- morning mist with sun rays through trees（晨雾里穿过树林的光）
- warm low sunlight above a sea of clouds（云海上方的低角度暖阳）

## 8. 逐张反推

下面是根据画面反推的写法，不是原作者的提示词。每张只给"全貌"或主镜头一条，另外两个镜头按第 4 节换镜头词。

### 01 雨林鳞片建筑

雨林山脊上的退台式建筑，屋顶是层层叠叠的黄绿色鳞片，紫色边线，屋檐下有橙色波纹管道。配色：黄绿（主）/ 紫（对比）/ 橙（点缀），环境是深绿森林和白雾。

```
cinematic concept art, aerial establishing shot of a terraced resort building on a misty rainforest ridge, sweeping curved roofs covered in overlapping lime-green scale-shaped tiles, purple fascia edges, orange ribbed tubes running along the eaves, terrace gardens with glass greenhouses and turquoise pools, a curved pedestrian bridge with tiny people, distant city skyline in the valley, soft morning light, layered mist, highly detailed, photorealistic --ar 7:3 --style raw --no text
```

### 02 林间圆屋村（单帧）

巨树林中的牧羊村，蓝灰石墙圆屋，厚苔藓屋顶，树屋平台、绳栏栈道，前景挂葫芦。配色：苔绿（主）/ 灰蓝石墙（对比）/ 葫芦褐（点缀），约四成画面是暗部。

```
cinematic film still, wide shot from a treehouse platform overlooking a village in an ancient forest, round blue-grey stone cottages with thick bright moss roofs, wooden boardwalks with rope railings, a treehouse lookout on a giant trunk, dried gourds hanging in the foreground, a fenced sheep pen in the clearing, villagers on a dirt path, god rays through morning haze, dark forest framing the edges, photorealistic --ar 12:5 --style raw --no text
```

### 03 紫色喇叭外星植物

外星荒原上的植物，中心是珍珠般的白色球团，放射出紫色触手，末端是黄绿色喇叭口。配色：紫（主）/ 黄绿（对比）/ 珍珠白（点缀），环境是灰白岩地和阴天。

```
cinematic concept art, wide shot of an alien plant on a barren grey rocky plain, a pearlescent white spherical core made of clustered pearls, radiating glossy purple tentacle stems with translucent veins, each ending in a lime-green trumpet-shaped funnel, roots gripping the rock, smaller ones nearby, giant mushroom-like trees in the misty distance, overcast silver light, highly detailed, photorealistic --ar 7:3 --style raw --no text
```

### 04 巨树树洞村

倒伏巨树的空心树干横跨林谷，树洞里外是苔藓屋顶的小屋，木桥穿过树洞。配色：暗褐树皮和深黑阴影占一半以上，只有洞口外的阳光草地亮起来。

```
cinematic concept art, wide shot of a colossal fallen hollow tree trunk forming a natural archway over a gorge, a small village of moss-roofed cottages nestled inside and beyond the hollow, a wooden bridge passing through the arch, sheep grazing, cloaked villagers, a sunlit green valley seen through the opening, deep shadows inside the bark, ancient gnarled roots, photorealistic --ar 7:3 --style raw --no text
```

### 05 苔顶塔屋村（单帧）

米色土墙、蓝灰石墙基的圆屋，苔藓屋顶上再叠一层塔式小顶，挂葫芦和红色小幡。配色：苔绿（主）/ 米色土墙和灰蓝石（对比）/ 红幡（点缀）。

```
cinematic film still, eye-level view along a muddy village path in a misty forest, round cottages with cream plaster walls and blue-grey stone bases, thick moss-covered roofs topped with small pagoda-like tiers, wooden porches with steps, hanging gourds and small red banners, a wooden footbridge leading to a treehouse, sheep grazing, a mossy mound in the foreground, soft morning light through fog, photorealistic --ar 12:5 --style raw --no text
```

### 06 炊烟牧羊村（单帧）

同一个世界观的另一处：烟囱冒炊烟，羊群穿过村子，强逆光。配色：苔绿和暖金逆光，暗部约四成。

```
cinematic film still, wide shot of a pastoral village at golden hour, round blue-plastered cottages with thick moss and thatch roofs, stone chimneys with white smoke, a flock of sheep walking through the lane, shepherds in long coats, a small wooden footbridge over a stream, gourds hanging from a branch in the foreground, strong warm backlight with sun rays through the trees, deep shadows, photorealistic --ar 12:5 --style raw --no text
```

### 07 峡谷药谷

雾中深峡两侧是石砌梯田药圃，木廊架下挂满晒药的竹簸箕，水渠层层跌水，远处山顶有楼阁。配色：灰绿石头、深色木头、白雾，几乎不用浓烈颜色，点缀是紫色药花和人物的红衣。

```
cinematic concept art, wide shot of a misty gorge with stone-walled terraced herb gardens on both cliffs, a long covered wooden gallery with hundreds of round bamboo drying baskets full of dried herbs hanging beneath it, small waterfalls cascading between terraces, a rocky stream below, herbalists in robes working, an ancient Chinese pavilion temple in the distance, soft overcast light, muted grey-green palette, highly detailed, photorealistic --ar 7:3 --style raw --no text
```

### 08 红色树形城市

城市里的巨型结构长成树形，酒红色钢结构是树干和树枝，薄荷绿居住舱挂在枝头，空中步道相连。配色：酒红（主）/ 灰薄荷绿（对比），两者都压低浓度，米白楼群做背景。

```
cinematic concept art, eye-level wide shot of a futuristic city plaza beneath giant tree-shaped megastructures, branching crimson-maroon steel trunks and limbs, rounded mint-green habitation pods hanging from the branches, balconies with plants, elevated walkways and glass elevators, crowds of people walking, cream high-rises in the background, bright clear daylight, highly detailed, photorealistic --ar 7:3 --style raw --no text
```

### 09 珊瑚粉解构学院

大学教学楼，珊瑚粉混凝土做成尖锐三角体，平面向外放射成星形，炭黑体块嵌在中间，芥末黄盒子做入口。配色：珊瑚粉（主）/ 炭黑（对比）/ 芥末黄（点缀）。

```
architectural photography, low-angle wide shot of a deconstructivist university building, sharp triangular cantilevered wedges in coral-pink concrete radiating in a star-shaped plan, recessed charcoal-black volumes, mustard-yellow box entrances and accents, rows of narrow slit windows, rooftop gardens, students walking on the plaza, partly cloudy sky, crisp daylight --ar 7:3 --style raw --no text
```

### 10 紫色菌丘荒原

外星荒原上铺满巨大的紫色丘体，裂缝里露出薄荷绿多孔内芯和金橙矿脉，一个探险者站在上面做比例尺。配色：紫（主）/ 薄荷绿（对比）/ 金橙（点缀），灰白沙地做底。

```
cinematic concept art, aerial wide shot of an alien desert covered with countless giant bulbous purple mounds like risen dough or fungus, cracked open to reveal pale mint-green porous interiors and amber mineral veins, winding sandy channels between them, a lone explorer in a purple coat with a green backpack standing on one mound for scale, hazy horizon with mesas, bright diffuse light, highly detailed, photorealistic --ar 7:3 --style raw --no text
```

### 11 云海灯塔港

浮在云海上的悬崖岛港口，白石灯塔、环形石码头、木吊车吊着货箱，飞艇停靠。配色：白石和蓝灰云海，只有阳光是暖金色，几乎不用浓烈颜色。

```
cinematic concept art, aerial establishing shot of a sky harbor built on floating cliff islands above a sea of clouds, white stone lighthouses on ringed stone docks, long wooden piers and gangways, giant timber cranes lowering cargo crates on ropes, wooden airships moored at the docks, a massive crane arm in the foreground, warm low sunlight with god rays, layered clouds, highly detailed, photorealistic --ar 7:3 --style raw --no text
```

## 9. 自检清单

- [ ] 一句话能说清"这是什么地方、哪里不一样"
- [ ] 陌生的部分只有一到两处
- [ ] 画面里至少三样生活痕迹
- [ ] 浓烈颜色只在主体上，大约一到两成面积；环境是灰的或暗的
- [ ] 三格景别不重复，至少一格有人
- [ ] 前、中、后三层能分开（靠雾或明暗）
- [ ] 三格配色、材质、光线方向一致
- [ ] 没有乱码文字、多出来的手脚、断掉的结构线
- [ ] 尺寸和品牌条按第 6 步统一

## 10. 原创和发布

- 学方法，不搬图：不要把这些参考原图当风格参考或垫图直接出图发布；后续镜头用你自己挑出的定稿当参考。
- 02、04、05、06 的苔藓圆屋很接近一部知名奇幻电影里的村庄造型。自己做时多加自己的元素（作者已经加了葫芦、红幡、塔式小顶），提示词里不写电影名和角色名。
- AI 会在建筑上生成假文字（09 楼面那行字母就是），发布前修掉，或在提示词里排除文字。
- 国内平台发布 AI 生成的图片需要标明。《人工智能生成合成内容标识办法》自 2025 年 9 月 1 日起施行，发布时按平台要求声明内容由 AI 生成。

---

统计口径：去掉黑边和品牌条后缩小取样，在 CIELAB 色彩空间统计。浓烈 = 色度 C* > 25；接近黑色 = 明度 L* < 20；配色条 = 8 类聚类，宽度为面积占比。
