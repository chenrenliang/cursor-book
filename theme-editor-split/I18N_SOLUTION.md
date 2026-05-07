## Theme Editor（菜单 + 右侧元素）前端国际化完整方案

适用范围：

- **左侧菜单树**（菜单 label）
- **右侧元素编辑区**（元素 label：图片/颜色/选项/数据包/视频等）
- **不依赖后端 API**：翻译数据由前端维护 `json`（中/英）
- 需要兼容你当前的跨版本机制：`itemCode` / `codeIdMap` / `findKeyInTE`

本方案以“**稳定 key → 翻译字典**”为核心，以最低维护成本覆盖跨 OS 版本的资源名变化。

---

## 1. 设计目标与约束

### 1.1 目标

- **稳定**：OS 版本升级、resourceName/moduleName/resourcePath 变化时，翻译仍能命中
- **一致**：同一元素在不同入口、不同版本展示同一套翻译
- **性能好**：菜单和元素量大时，翻译查找开销可控（O(1)）
- **可维护**：新增/缺失翻译可快速发现、快速补齐，且不影响线上中文体验

### 1.2 约束

- 不依赖后端翻译 API
- 翻译数据由前端整理成 JSON（可拆分文件）
- 当前数据链路：
  - 元素来自 `item-data.js/genItemData()` → `formatItemsData()`
  - 菜单来自 `menu-data.js/genMenuData()` → `formatMenuData()`
  - 编辑态绑定依赖 `cross-version-mapping.js/findKeyInTE()`

---

## 2. 最合适的方案：稳定 key 字典映射（推荐）

### 2.1 为什么它最合适

在你的系统里，真正跨版本稳定的标识主要是：

- **菜单**：`menu.mark`
- **元素**：`itemCode`（跨版本稳定锚点），其次才是 `resourceName/propertyName`

而 `resourceName/propertyName` 之所以“不稳定”，在代码层面已经被证明：

- `item_code_id`（`codeIdMap`）存在：同一 `itemCode` 在不同 OS 的 `resourceName` 不同
- `module_map` 存在：模块名在不同 OS 也可能不同

所以最稳的做法是：

- 菜单翻译 key：`menu.mark`
- 元素翻译 key：优先 `itemCode`，缺失时兜底 `resourceName/propertyName`

这样才能避免：

- 版本升级后大量翻译失效
- 需要维护“每个 OS 一份翻译表”的爆炸式成本

---

## 3. 数据模型（前端 JSON 约定）

建议维持你当前已有结构：`menu-locale/locales.json`（可扩展）。

### 3.1 推荐 JSON 结构（单文件）

```json
{
  "version": 1,
  "menus": {
    "desktop": { "zh": "桌面", "en": "Desktop" },
    "lockscreen": { "zh": "锁屏", "en": "Lock screen" }
  },
  "elements": {
    "status_bar_bg": { "zh": "状态栏背景色", "en": "Status bar background" },
    "wallpaper_default": { "zh": "默认壁纸", "en": "Default wallpaper" }
  }
}
```

说明：

- `menus` 的 key 必须是 `menu.mark`
- `elements` 的 key 优先使用 `itemCode`
- `version` 仅用于你们后续做结构变更或迁移（非必须，但建议保留）

### 3.2 可选拆分（多人协作更友好）

当元素翻译规模很大时，推荐拆分为：

- `menu-locale/menus.json`
- `menu-locale/elements.json`
- `menu-locale/locales.json` 作为聚合（或用构建时脚本合并）

拆分的好处：

- 减少同一个 JSON 文件的冲突
- 更容易按模块分工维护（比如壁纸、图标、颜色等）

---

## 4. key 选择规范（必须统一，否则维护成本飙升）

### 4.1 菜单 key（唯一推荐）

- **使用 `menu.mark`** 作为翻译 key
- 禁止使用 `menu.label`（label 会随语言变化，且可能非唯一）

你当前 `applyMenuBilingualLabels()` 已是按 `menu.mark` 查字典，这是正确方向。

### 4.2 元素 key（强烈推荐优先 itemCode）

元素翻译 key 选择顺序：

1. `element.itemCode`（最优，跨版本稳定）
2. `element.resourceName`（图片/视频/数据包类的文件名）
3. `element.propertyName`（颜色/选项配置项名）

备注：

- 右侧编辑区元素对象来自 `item-data.js/formatItemsData()`，其中 `itemCode` 是通过 `codeIdMap` 容错推断出来的，应尽量保证它存在。
- `resourceName/propertyName` 作为兜底只用于：
  - 极少数没有 itemCode 的元素
  - 或历史数据/旧接口缺失 item_code 的情况

---

## 5. 运行时流程（菜单与元素如何被翻译）

### 5.1 菜单翻译（菜单树生成阶段）

建议位置：`menu-data.js/genMenu()` 中，在 `mergeData(menuData)` 前后均可。

当前实现（已存在）：

- 生成菜单树后获取 locale（`getMenuLocaleTag()`）
- 对整棵树应用翻译：`applyMenuBilingualLabels(menuData, locale)`

效果：

- 菜单树缓存 key 中包含 locale（你们现在是 `${osVersion}_${realOsVersion}_${locale}`），能做到“中英文分别缓存”

### 5.2 元素翻译（元素绑定阶段）

推荐位置：

1) **元素生成时翻译（可选）**：`item-data.js/formatItemsData()` 末尾
- 优点：一处生成，多处复用
- 缺点：会把语言逻辑放进数据层，且需要考虑切换语言时重新生成/缓存失效

2) **菜单整合时翻译（你们现在的做法，推荐保留）**：`menu-data.js/genMenu()` 的 `bindMarkToItem()` 中
- 你们当前已在这里调用 `setResourceElementBilingualLabel(el, key, menuLocaleTag)`
- 优点：只影响展示 label，不干扰跨版本 key/编辑态逻辑
- 语言切换时通过 `menuCacheKey` 重新生成菜单即可

建议继续使用第 2 种（更符合你们当前缓存与渲染链路）。

---

## 6. 缺失翻译的发现与维护流程（前端整理 JSON 的关键）

只靠“人工维护 JSON”会不可避免出现缺项，因此需要一套可持续的发现机制。

### 6.1 缺失翻译时的展示策略（推荐）

- **中文模式（zh）**：永远优先使用当前 `label`（即 API 下发中文），翻译缺失不影响体验
- **英文模式（en）**：
  - 若命中字典：显示英文
  - 若未命中：回退显示中文（或原始 label），同时记录缺失 key（用于补齐）

你们当前 `resolve.js` 的策略已经接近此思路。

### 6.2 缺失 key 收集（强烈建议加）

建议在英文模式下，对未命中的 key 做“仅开发态”采集：

- 菜单缺失：收集 `menu.mark`
- 元素缺失：收集 `itemCode`（或兜底 key）

输出方式建议：

- 控制台 `console.warn('[i18n-miss]', {...})`
- 或累计到 `window.__THEME_I18N_MISS__`，便于一次性复制到 JSON 补齐

这样你们补翻译的闭环会非常顺畅：

1. 切英文
2. 点一遍关键菜单
3. 复制 miss 列表
4. 补进 JSON

---

## 7. 与跨版本逻辑的关系（避免“翻译影响编辑态匹配”）

必须明确一点：

- **翻译只应该改 `label`（展示字段）**
- 不要改 `resourceName/propertyName/resourcePath/itemCode` 这类逻辑字段

原因：

- `menu-data.js/getMenuData()` 绑定编辑态依赖 `findKeyInTE()`，它会用 `resourcePath/resourceName/itemType/itemCode` 去匹配 `editedItems`
- 任何对这些字段的改写都会破坏编辑态命中

因此，国际化落点应当是：

- 菜单：`menu.label`
- 元素：`element.label`

---

## 8. 最小落地改造清单（基于现有代码）

你们已有：

- `menu-locale/locales.json`
- `menu-locale/resolve.js`
- `menu-data.js` 在 `genMenu()` 中调用 `applyMenuBilingualLabels` 和 `setResourceElementBilingualLabel`

建议的最小增强是：

- **元素翻译 key 强制优先 itemCode**：确保 `setResourceElementBilingualLabel` 内部始终优先 `element.itemCode`
- **英文缺失收集**：在 `resolve.js` 中对缺项做开发态收集（见第 6 节）
- **JSON 扩展规范**：明确 `menus` 用 mark、`elements` 用 itemCode；并逐步把历史用 resourceName 的 key 迁移到 itemCode

---

## 9. 不推荐方案（说明原因）

### 9.1 用 label 做 key

- label 会随语言变化，且不唯一，无法做稳定索引

### 9.2 用 resourceName/propertyName 做唯一 key

- 跨版本会变化（你们已经有 `codeIdMap` 去映射它）
- 一旦变化，翻译命中率会骤降，需要频繁维护

### 9.3 按 OS 版本维护多份翻译

- 文件数量与维护成本爆炸
- 同一元素不同版本翻译容易不一致，质量不可控

---

## 10. 结论（推荐落地）

最合适方案是：

- **菜单**：`menu.mark` → `locales.menus[mark]`
- **元素**：`itemCode` → `locales.elements[itemCode]`（缺失时兜底 `resourceName/propertyName`）
- **运行时**：只改 `label` 字段，不改逻辑字段
- **维护闭环**：英文模式缺项收集 → 补 JSON → 逐步覆盖全量

