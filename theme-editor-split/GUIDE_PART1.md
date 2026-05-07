# 拆分文件详细解释（第一部分）

---

## 1. `constants.ts` — 常量 & 类型映射

### 作用
集中管理所有静态配置常量，供其他模块引用，避免硬编码散落各处。

### 核心常量

```ts
// 基准版本：所有运营数据以 OS14000 为蓝本
export const baseOsVersion = 14000

// 旧版本映射（desktop/12000 走旧接口）
export const oldOsVersionMap = { desktop: '6.0', 12000: '12.0' }

// 元素类型 → 编辑器类型
export const editableTypeMap = {
  1: 'image',   // 图片
  7: 'image',   // 应用图标
  2: 'color',   // 颜色
  4: 'color',   // 主题色
  3: 'options', // 选单
  6: 'packed',  // 数据包(zip)
  17: 'video'   // 视频
}
```

### 使用示例
```ts
import { editableTypeMap, baseOsVersion } from './constants'

// 判断某个元素是否可编辑
const itemType = 2  // 颜色类型
const type = editableTypeMap[itemType]  // → 'color'
const isEditable = editableTypeMap.hasOwnProperty(itemType)  // → true

// 判断是否需要跨版本转换
const themeOsVersion = 15000
if (baseOsVersion !== themeOsVersion) {
  // 需要做 resourceName 映射
}
```

---

## 2. `utils.ts` — Electron 桥接 + 性能工具

### 作用
提供两类通用工具：(1) 安全调用 Electron 主进程 (2) 性能打点。

### 函数详解

#### `callMainWhenAvailable(funName, params?)`
**场景**：渲染进程调用主进程 IPC，但需要防止 `window.electron` 未就绪时崩溃。

```ts
// 调用主进程的 'openFile' 方法
const result = await callMainWhenAvailable('openFile', { dir: '/path/to/file' })

// 返回值（成功时由主进程决定）:
{ code: 0, message: 'SUCCESS', data: { ... } }

// 返回值（bridge不可用时）:
{ code: 9999, message: 'Electron bridge unavailable' }
```

#### `perfMark(name)` / `perfMeasure(name, start, end)`
**场景**：用 Performance API 打点测量耗时，生产环境也可用。

```ts
perfMark('loadData:start')
const data = await fetchData()
perfMark('loadData:end')
perfMeasure('loadData', 'loadData:start', 'loadData:end')
// 控制台输出: [Performance] loadData: 234.56ms
```

---

## 3. `cross-version-mapping.ts` — 跨版本映射

### 作用
**这是整个系统最核心的模块之一**。解决"同一个元素在不同 OS 版本中名字不同"的问题。

### 核心概念

```
同一个图标在不同版本中：
  OS 12000: resourceName = "icon_home_v12.png"
  OS 14000: resourceName = "icon_home_v14.png"  (基准版本)
  OS 15000: resourceName = "icon_home_v15.png"

但它们的 itemCode 始终是 "icon_home"

存储结构 (IndexedDB 'item_code_id'):
{
  "icon_home": {
    "12000": "icon_home_v12.png",
    "14000": "icon_home_v14.png",
    "15000": "icon_home_v15.png"
  }
}
```

### 函数详解

#### `getCodeIdMap()` — 获取 itemCode→各版本resourceName 映射
```ts
const codeIdMap = await getCodeIdMap()
// 返回:
{
  "icon_home":    { "12000": "icon_home_v12.png", "14000": "icon_home_v14.png" },
  "status_bar_bg": { "12000": "statusbar_bg",     "14000": "status_bar_background" }
}
```

#### `getModuleMap(themeID)` — 获取模块名映射
```ts
const res = await getModuleMap('theme_001')
// 返回:
{
  code: 0,
  message: 'SUCCESS',
  data: {
    moduleMap: {
      "systemui": "SystemUI",     // 基准版本模块名 → 目标版本模块名
      "launcher": "Launcher3"
    }
  }
}
```

#### `buildKeyFromResourcePath(resourcePath, resourceName, itemType)` — 构建存储 key
根据元素类型决定 key 的格式：
```ts
// 图片类型 (itemType=1): key = resourcePath
buildKeyFromResourcePath('launcher/icons/home.png', 'home.png', 1)
// → 'launcher/icons/home.png'

// 颜色类型 (itemType=2): key = resourcePath + '|' + resourceName
buildKeyFromResourcePath('systemui/colors', 'status_bar_color', 2)
// → 'systemui/colors|status_bar_color'
```

#### `findKeyInTE(themeID, item, codeIdMap, moduleMap, editedItems)` — 跨版本查找已编辑数据

**这是性能最敏感的函数**，在 `getMenuData` 中对每个元素调用一次。

```ts
// 场景：用户在 OS12 编辑了 icon_home_v12.png，现在用 OS14 打开主题
const editedItems = {
  'launcher/icons/icon_home_v12.png': { content: 'file:///edited.png', item_type: 1 }
}

const item = {
  resourcePath: 'Launcher3/icons/icon_home_v14.png',  // OS14 的路径
  resourceName: 'icon_home_v14.png',                    // OS14 的名字
  itemType: 1,
  itemCode: 'icon_home'
}

const key = findKeyInTE('theme_001', item, codeIdMap, moduleMap, editedItems)
// 策略一: 直接用 'Launcher3/icons/icon_home_v14.png' 查 → 找不到
// 策略二: 通过 itemCode 'icon_home' 找到 OS12 版本是 'icon_home_v12.png'
//         构建 key 'launcher/icons/icon_home_v12.png' → 找到了！
// 返回: 'launcher/icons/icon_home_v12.png'
```

#### `getOrCreateKeyInTE(...)` — 写入时查找或创建 key
```ts
// 写入编辑数据时使用
const key = getOrCreateKeyInTE('theme_001', item, codeIdMap, moduleMap, editedItems)
// 如果已有编辑数据 → 返回已存在的 key（更新）
// 如果没有 → 返回用当前版本格式创建的新 key
```

---

## 4. `item-data.ts` — 元素数据处理

### 作用
从后端 API 获取原始运营数据，格式化为前端编辑器可用的结构。

### 核心数据流

```
后端 API (getItems / getAllElements)
    ↓
原始数据: [{ id, name, item_type, requirement: { default, extensions, style }, ... }]
    ↓ formatItemsData()
格式化数据: [{ id, label, type:'image', resourceName, defaultUrl, geometry, itemCode, osVersions, ... }]
    ↓ genItemData()
按分类分组: { "category_1": [group1, group2], "category_2": [group3] }
    ↓
存入 localStorage + IndexedDB + 内存缓存
```

### 函数详解

#### `genItemDefaultValue(osVersion)` — 生成默认值
```ts
await genItemDefaultValue(14000)
// 内部流程:
// 1. 调用 getItems({ rule_version: '14.0' })
// 2. 遍历所有元素，提取 requirement.default
// 3. 颜色类型做 androidToChrome 转换 (#AARRGGBB → #RRGGBBAA)
// 4. 存入 IndexedDB: items_default_14000 = { "icon_home.png": "https://cdn/default.png", "status_color": "#FF000080" }
```

#### `getItemDefaultValueByOsVersion(osVersion)` — 读取默认值
```ts
const res = await getItemDefaultValueByOsVersion(15000)
// 返回:
{
  code: 0, message: 'SUCCESS',
  data: {
    defaultValues: {
      "icon_home.png": "https://cdn.example.com/default_home.png",
      "status_bar_color": "#FF000080",
      "font_size": "14"
    }
  }
}
```

#### `formatItemsData(group, elements, realOsVersion, preloadedData)` — 格式化元素
**这是最长的函数（~350行）**，按 item_type 分别处理：

```ts
// 输入: 后端原始元素数据
const rawElement = {
  id: '10001', name: '桌面壁纸', item_type: 1, necessary: 1,
  resource_path: 'wallpaper/default/home_wallpaper.jpg',
  requirement: {
    default: 'https://cdn/default_wallpaper.jpg',
    extensions: { value: '.jpg' },
    style: { value: '1080x1920' }
  }
}

// 输出: 格式化后的元素对象
{
  id: '10001',
  label: '桌面壁纸',
  type: 'image',           // 由 editableTypeMap[1] 得到
  itemType: 1,
  isEdited: false,
  required: true,           // necessary=1
  resourceName: 'home_wallpaper.jpg',
  defaultUrl: 'https://cdn/default_wallpaper.jpg',
  resourceFormat: '.jpg',
  geometry: '1080x1920',
  itemCode: 'home_wallpaper',  // 经过 getCorrectItemCode 校正
  osVersions: ['14000', '15000'],  // 支持的版本列表
  moduleName: 'wallpaper',
  resourcePath: 'wallpaper/default/home_wallpaper.jpg',
  isEditable: true,
  value: ''                 // 未编辑时为空
}
```

**跨版本转换**（realOsVersion=15000 时）:
```ts
// 如果 codeIdMap["home_wallpaper"]["15000"] = "home_wp_v15.jpg"
// 则自动转换:
//   resourceName: 'home_wallpaper.jpg' → 'home_wp_v15.jpg'
//   resourcePath: 'wallpaper/default/home_wallpaper.jpg' → 'wp_module/default/home_wp_v15.jpg'
//   moduleName: 'wallpaper' → 'wp_module' (通过 rawModuleMap)
```

#### `genItemData(osVersion, realOsVersion)` — 生成完整元素数据
```ts
const res = await genItemData('global', 15000)
// 返回:
{
  code: 0, message: 'SUCCESS',
  data: {
    items: {
      "desktop": [          // 分类标识
        {                    // 分组
          title: '图片', elementType: 'image', displayType: 'block',
          totalElementNum: 25, totalRequiredElementNum: 10,
          elements: [ /* 格式化后的元素数组 */ ]
        },
        {
          title: '颜色', elementType: 'color',
          elements: [ /* 颜色元素数组 */ ]
        }
      ],
      "lockscreen": [ /* ... */ ]
    }
  }
}
```

#### `getItemOsVersions()` — 获取每个元素支持的版本列表
```ts
const versions = await getItemOsVersions()
// 返回:
{
  "icon_home": ["12000", "14000", "15000"],
  "new_widget": ["15000"],              // 只有 OS15 才有的新元素
  "old_feature": ["12000"]              // OS12 独有的旧元素
}
```
