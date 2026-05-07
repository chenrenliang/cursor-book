## theme-editor-split 三个核心文件解读

本文整理并解释以下三个文件的职责与实现细节：

- `electron/theme-editor-split/cross-version-mapping.js`
- `electron/theme-editor-split/item-data.js`
- `electron/theme-editor-split/menu-data.js`

目标是回答两个问题：

- 这些文件分别“做什么”，输入输出是什么？
- 它们如何串起来完成“菜单 + 元素 + 已编辑数据”的渲染与跨版本兼容？

---

## 1. 总体架构与调用链（你可以先看这段）

UI 要拿到“可渲染的菜单树（包含元素、编辑态、计数）”时，典型调用链是：

1. `menu-data.js/getMenuData(themeID)`
2. 若菜单缓存未命中：`menu-data.js/genMenu(osVersion, realOsVersion)`
3. `genMenu()` 内部并行：
   - 拉菜单树：`genMenuData(realOsVersion)`
   - 拉元素数据：`item-data.js/genItemData(osVersion, realOsVersion)`
   - 拉元素名映射：`cross-version-mapping.js/getItemMapByOsVersion(realOsVersion)`
4. `getMenuData()` 拿到已编辑数据 `editedItems` 后，遍历每个元素：
   - 用 `cross-version-mapping.js/findKeyInTE(...)` 在 `editedItems` 中找“真实存在的 key”
   - 找到则标记 `item.isEdited=true`、填 `item.value`（图片追加 timestamp 防缓存）
   - 同时累计 `editedRequiredElementNum / editedOptionalElementNum` 等统计字段

这三份文件分别负责：

- **`item-data.js`**：把“运营下发的元素原始数据”加工成统一元素结构，并做跨版本资源名/模块名转换、默认值补齐、版本过滤。
- **`cross-version-mapping.js`**：提供跨版本映射表，以及最关键的 `findKeyInTE()`：在历史已编辑数据中找到兼容的 key。
- **`menu-data.js`**：把菜单树与元素组绑定、持久化索引，并把“已编辑数据”绑定进菜单/元素，最终返回 UI 可渲染数据结构。

---

## 2. `cross-version-mapping.js`：跨版本映射与 key 兼容

### 2.1 它解决的核心问题

同一个元素在不同 OS 版本里，可能出现：

- `resourceName` 变了（比如字段改名、图片文件名变更）
- `moduleName` 变了（比如资源路径前缀模块调整）
- `resourcePath` 变了（通常由上述两者导致）

但历史编辑数据（`editedItems`）里存储的 key 往往是“旧版本拼出来的 key”。因此如果 UI 直接用“当前版本的 key”去查，有可能查不到，导致 **看起来像“编辑丢失”**。

该文件的目标就是：

- 用 `itemCode`（跨版本稳定标识）作为锚点
- 从 `codeIdMap` 找到各版本的候选 `resourceName`
- 构造多个可能的 key 去 `editedItems` 里试探命中

### 2.2 关键持久化数据（IndexedDB）

#### `item_code_id` → `codeIdMap`

`getCodeIdMap()` 读取 IndexedDB 的 `item_code_id`：

- key：`itemCode`
- value：`{ [osVersion]: resourceName }`

示意：

```js
{
  "status_bar_bg": { "14000": "status_bar_bg", "15000": "status_bar_background" }
}
```

#### `module_map` → `rawModuleMap` → `moduleMap`

- `getRawModuleMap()` 读取 IndexedDB 的 `module_map`，是“记录 id → 多版本模块名”的结构
- `getModuleMap(themeID)` 会把它转换为“**基准版本(baseOsVersion)模块名 → 当前主题 osVersion 模块名**”的字典

`moduleMap` 的作用是：当 `resourcePath` 的模块段在不同版本变化时，`findKeyInTE()` 会尝试替换模块名再拼 key。

### 2.3 `buildKeyFromResourcePath()`：定义编辑数据 key 规则

不同 `itemType` 的 key 规则不同：

- 颜色/选项/主题色（2/3/4）：`resourcePath + '|' + resourceName`
- 图片/图标/视频（1/7/17）：`resourcePath`（并规整 `//`）
- 数据包（6）：`resourcePath`

这点非常重要：排查“命中失败”时，先看它属于哪种 itemType。

### 2.4 `findKeyInTE()`：最关键的跨版本查找

输入：

- `themeID`
- `item`：当前元素对象（通常来自 `item-data.js` 的 `formatItemsData()` 输出）
- `codeIdMap`：`itemCode -> 各版本 resourceName`
- `moduleMap`：模块名映射（可选）
- `editedItems`：`TE${themeID}` 的已编辑数据对象（key → { content, ... }）

输出：

- `string | null`：返回 `editedItems` 中真实存在的 key，找不到返回 `null`

策略：

1. **策略一：直接匹配**  
   用当前 `item.resourcePath/resourceName/itemType` 直接拼 key，命中就返回。
2. **策略二：反向查找**（跨版本兼容）  
   如果策略一失败，使用 `item.itemCode` 找到所有版本的 `possibleResourceName`，逐个尝试：
   - 图片/视频类型：替换路径中的文件名部分
   - 颜色/选项类型：替换 `resourceName`，并按 `resourcePath + '|' + resourceName` 规则拼 key
   - 若提供 `moduleMap`：再尝试替换模块名后拼 key

性能点：

- `findKeyInTECache`：用组合 key（themeID + path + name + type + code）缓存结果，避免菜单遍历时重复计算
- `MAX_CACHE_SIZE`：限制缓存容量，防止长会话内存膨胀

### 2.5 `getOrCreateKeyInTE()`：写入时用

写入编辑数据时：

- 先调用 `findKeyInTE()` 看历史是否已经存在 key（更新旧数据）
- 如果不存在，按当前版本规则 `buildKeyFromResourcePath()` 生成新 key（新增数据）

---

## 3. `item-data.js`：元素数据生成与跨版本转换

这个文件做三类事：

1. 拉取元素数据（旧接口/新接口）
2. 把每个元素标准化成统一结构（`formatItemsData()`）
3. 对统一结构做跨版本转换、默认值补齐、版本过滤，最终由 `genItemData()` 返回

### 3.1 关键：统一元素对象 `obj` 的结构

在 `formatItemsData()` 里，会把 API 的 `item` 变成 `obj`，常见字段：

- `resourcePath`：资源路径
- `resourceName`：图片/视频等用（通常是路径最后一段文件名）
- `propertyName`：颜色/选项等用（配置项名）
- `itemType`：数字类型（来自 `item.item_type`）
- `type`：字符串类型（由 `editableTypeMap/uneditableTypeMap` 映射：image/color/options/packed/video/tips…）
- `itemCode`：跨版本稳定标识（用于 `cross-version-mapping.js`）
- `moduleName`：模块名（来自 `module_code` 或由 `resource_path` 提取）
- `defaultUrl/defaultValue/options`：默认值与选项（按类型填充）

### 3.2 `itemCode` 的容错推断（非常关键）

`itemCode` 理想来自 `item.item_code`，但不可靠时会兜底：

- `candidateCode = item.item_code || resourceName || propertyName`
- `getCorrectItemCode(codeIdMap, candidateCode, resourceName)`：
  - 若 `candidateCode` 在 `codeIdMap` 中存在：直接使用
  - 否则通过 `resourceName` 在 `codeIdMap` 中反查 itemCode

这样能避免 “某些元素 item_code 缺失或不一致” 导致跨版本无法匹配。

### 3.3 默认值管理

- `genItemDefaultValue(osVersion)`：从 API 拉默认值并写入 IndexedDB：`items_default_${osVersion}`
- `getItemDefaultValueByOsVersion(osVersion)`：读取 IndexedDB 默认值映射，给 UI 和后续兜底使用

### 3.4 跨版本转换（把基准版本字段改写为目标版本字段）

在 `formatItemsData()` 中，如果传入 `realOsVersion`：

- 若 `codeIdMap[obj.itemCode][realOsVersion]` 存在：
  - 替换 `obj.resourceName / obj.propertyName`
  - 替换 `obj.moduleName`（使用 `rawModuleMap`，以 `baseOsVersion` 为参照）
  - 替换 `obj.resourcePath`（模块段 + 资源名段）
  - 依据新资源名补齐默认值（`targetDefaultValues`）

这一步保证：**最终给 UI 的元素字段符合目标主题版本**。

### 3.5 版本过滤（只保留当前 OS 支持的元素）

它会构造 `obj.osVersions`：

- 优先用 `getItemOsVersions()`（从 `item_code_id` 派生，有缓存）
- fallback：用 `Object.keys(codeIdMap[obj.itemCode])`

再结合 localStorage 的 `versionList` 做过滤，确保：

- 不支持当前 `realOsVersion` 的元素会被 `continue` 掉

### 3.6 `genItemData(osVersion, realOsVersion)`：入口

两套数据源：

- 旧接口：`getItems({ rule_version: oldOsVersionMap[osVersion] })`
- 新接口：`getAllElements({})`（可能有桌面预取 `takeThemeDesktopAllElementsPrefetchIfAny()`）

主要步骤：

1. 内存缓存 `remoteItemCache[cacheKey]` 命中直接返回
2. 拉取元素原始数据 items
3. 并行预加载公共数据：
   - `itemCodeOsVersions`、`codeIdMap`、`rawModuleMap`、`defaultValues`
4. 构造 `result`：
   - 旧接口按 `category_id` 分组
   - 新接口按 `mark` 分组
5. 对每个 group 调用 `formatItemsData()`（并行 Promise）
6. 持久化与缓存：
   - `localStorage items_${osVersion}`
   - IndexedDB：`item_code_${osVersion}`、`item_resourcename_${osVersion}`
   - 内存：`remoteItemCache[cacheKey]`

---

## 4. `menu-data.js`：菜单生成、绑定元素与绑定编辑态

这个文件最终交付给 UI 的核心函数是 `getMenuData(themeID)`。

### 4.1 菜单树生成：`genMenuData(realOsVersion)`

- 若 `oldOsVersionMap[osVersion]` 存在，用 `getRoutes(...)`
- 否则用 `getMenu({ type: 1 })`
- 再 `formatMenuData(menus)` 统一节点结构字段
- 缓存到 `remoteMenuCache[osVersion]`

### 4.2 菜单整合：`genMenu(osVersion, realOsVersion)`

并行拉取：

- 菜单树：`genMenuData(realOsVersion)`
- 元素数据：`genItemData(osVersion, realOsVersion)`（已跨版本转换过）
- 元素名映射：`getItemMapByOsVersion(realOsVersion)`

随后：

- `mergeData(menuData)` 将叶子菜单与元素组绑定到 `relatedGroups`
- `bindMarkToItem` 生成搜索索引 `sources`，用于后续 `searchItems`
- 将 `resourceNameMark`、`sources` 写入 `menuIdbPrimed`（内存预热）
- 在空闲时写入 IndexedDB（避免阻塞主流程）：
  - `items_mark_${realOsVersion}`
  - `sources_${realOsVersion}`

### 4.3 绑定编辑态：`getMenuData(themeID, overrideOsVersion?)`

关键点：

- `menuCacheKey` 包含 locale：`${osVersion}_${realOsVersion}_${getMenuLocaleTag()}`
- 并行拉取“绑定编辑态所需的全部依赖”：
  - `editedData`、`moduleMap`、`itemMap`、`defaultValues`、`codeIdMap`、`rawModuleMap`
- 深拷贝菜单树（避免污染缓存）
- 遍历每个元素，调用：
  - `findKeyInTE(themeID, item, codeIdMap, moduleMap, editedItems)`
  - 命中后标 `isEdited/value`，并累计计数
- 对图片/视频类型追加 `?timestamp=${Date.now()}`，避免浏览器缓存导致 UI 不刷新
- 同时构建 `operationItems` 并挂到 `window.operationItems`，供后续主进程操作（如打开本地图片）使用

### 4.4 搜索：`searchItems(themeID, text, realOsVersion?)`

`getSourcesByThemeID` 优先使用：

1. `menuIdbPrimed.sourcesByOs`（内存预热）
2. `sourcesCache`（内存缓存）
3. IndexedDB `sources_${osVersion}`

然后用 `name/resourceName` 做 substring filter 返回。

---

## 5. 常见排错清单（实战很有用）

- **看起来“编辑丢失”**：
  - 检查 `item.itemCode` 是否存在且能在 `codeIdMap` 中找到映射
  - 检查 `itemType` 属于哪种 key 规则（2/3/4 vs 1/7/17 vs 6）
  - 检查 `moduleMap` 是否为空（模块名变化时需要它辅助匹配）
- **图片替换后 UI 不刷新**：
  - `menu-data.js` 已对图片/视频追加 timestamp；若你绕开该路径渲染，可能会缓存
- **某些版本元素不出现**：
  - 看 `formatItemsData()` 的版本过滤逻辑：`obj.osVersions` 与 `realOsVersion` 是否匹配
- **性能问题（菜单加载慢）**：
  - `findKeyInTECache` 是否被清空过（`clearFindKeyInTECache`）
  - IndexedDB 写入是否放在 idle callback（`genMenu` 里已经处理）

