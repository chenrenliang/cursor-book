# 深度解析：cross-version-mapping / item-data / menu-data

> 重点关注：**中英文切换如何影响数据流和显示**

---

## 一、中英文切换的整体机制

### 1.1 核心入口点

中英文切换涉及 3 个来自 `./menu-locale/resolve` 的函数：

```ts
import {
  applyMenuBilingualLabels,      // 给菜单树节点设置双语标签
  getMenuLocaleTag,              // 获取当前语言标记 ('zh' | 'en')
  setResourceElementBilingualLabel  // 给单个资源元素设置双语标签
} from './menu-locale/resolve'
```

### 1.2 语言标记如何影响缓存 key

```
菜单缓存 key 格式: `menus_${osVersion}_${menuLocaleTag}`

例如:
  中文: menus_global_zh     → 菜单标签全是中文
  英文: menus_global_en     → 菜单标签全是英文

切换语言时，cache key 不同 → 重新生成菜单 → 所有标签更新
```

### 1.3 切换语言时的完整数据流

```
用户切换语言 (zh → en)
    ↓
getMenuData(themeID, osVersion) 被调用
    ↓
menuCacheKey = `global_15000_en`  ← 因为 locale 变了，cache miss
    ↓
调用 genMenu('global', 15000) 重新生成
    ↓
genMenu 内部:
  1. applyMenuBilingualLabels(menuData, 'en')  → 菜单节点 label 切换为英文
  2. bindMarkToItem → 对每个元素调 setResourceElementBilingualLabel(el, key, 'en')
    ↓
存储: localStorage['menus_global_en'] = 新菜单
    ↓
返回英文菜单给 UI
```

---

## 二、`cross-version-mapping.ts` 深度解析

### 2.1 为什么需要跨版本映射？

```
现实问题：设计师在 OS14 上创建主题，编辑了 icon_home_v14.png
          后来要导出 OS15 的包，但 OS15 里这个图标叫 icon_home_v15.png
          编辑数据的 key 是 'launcher/icons/icon_home_v14.png'
          但 OS15 要找的 key 是 'Launcher3/icons/icon_home_v15.png'

解决方案：通过 itemCode 作为"通用ID"，桥接不同版本的 resourceName
```

### 2.2 数据存储结构（IndexedDB）

```ts
// 'item_code_id' - itemCode 到各版本 resourceName 的映射
{
  "icon_home": {
    "12000": "icon_home_v12.png",
    "14000": "icon_home_v14.png",   // ← 基准版本
    "15000": "icon_home_v15.png"
  },
  "status_bar_color": {
    "12000": "statusbar_bg_color",
    "14000": "status_bar_background_color",
    "15000": "status_bar_bg_color"
  }
}

// 'module_map' - 模块名的跨版本映射
{
  "module_launcher": {
    "12000": "launcher",
    "14000": "launcher",       // ← 基准版本
    "15000": "Launcher3"       // OS15 改了模块名
  },
  "module_systemui": {
    "14000": "systemui",
    "15000": "SystemUI"
  }
}
```

### 2.3 `findKeyInTE` 完整流程图

```
输入:
  themeID = 'theme_001'
  item = { resourcePath: 'Launcher3/icons/icon_home_v15.png',
           resourceName: 'icon_home_v15.png', itemType: 1, itemCode: 'icon_home' }
  editedItems = {
    'launcher/icons/icon_home_v14.png': { content: 'file:///edited.png', item_type: 1 }
  }

┌─────────────────────────────────────────────────────────┐
│ Step 1: 检查缓存 (findKeyInTECache)                      │
│   cacheKey = 'theme_001_Launcher3/icons/icon_home_v15.png_icon_home_v15.png_1_icon_home' │
│   → 缓存未命中                                           │
└─────────────────────────────────────────────────────────┘
        ↓
┌─────────────────────────────────────────────────────────┐
│ Step 2: 策略一 - 直接匹配                                 │
│   directKey = buildKeyFromResourcePath(                  │
│     'Launcher3/icons/icon_home_v15.png',                 │
│     'icon_home_v15.png', 1)                              │
│   → directKey = 'Launcher3/icons/icon_home_v15.png'      │
│   → editedItems['Launcher3/icons/icon_home_v15.png']     │
│   → undefined (找不到!)                                   │
└─────────────────────────────────────────────────────────┘
        ↓
┌─────────────────────────────────────────────────────────┐
│ Step 3: 策略二 - 通过 itemCode 反向查找                    │
│   codeIdMap['icon_home'] = {                             │
│     "12000": "icon_home_v12.png",                        │
│     "14000": "icon_home_v14.png",                        │
│     "15000": "icon_home_v15.png"                         │
│   }                                                      │
│                                                          │
│   遍历每个版本:                                           │
│   ├─ osVersion="12000", possibleName="icon_home_v12.png" │
│   │  构建 path: 'Launcher3/icons/icon_home_v12.png'      │
│   │  → editedItems 中找不到                               │
│   │  尝试模块名替换: 'launcher/icons/icon_home_v12.png'   │
│   │  → editedItems 中找不到                               │
│   │                                                      │
│   ├─ osVersion="14000", possibleName="icon_home_v14.png" │
│   │  构建 path: 'Launcher3/icons/icon_home_v14.png'      │
│   │  → editedItems 中找不到                               │
│   │  尝试模块名替换: 'launcher/icons/icon_home_v14.png'   │
│   │  → editedItems['launcher/icons/icon_home_v14.png']   │
│   │  → ✅ 找到了！返回这个 key                            │
│   │                                                      │
│   └─ osVersion="15000" → 跳过(与当前相同)                 │
└─────────────────────────────────────────────────────────┘

返回: 'launcher/icons/icon_home_v14.png'
```

### 2.4 `buildKeyFromResourcePath` — 不同类型的 key 格式

```
类型               key 格式                           示例
─────────────────────────────────────────────────────────────
图片 (1,7)        resourcePath                       'launcher/icons/home.png'
视频 (17)         resourcePath                       'wallpaper/video/live.mp4'
颜色 (2,4)        resourcePath + '|' + propertyName  'systemui/colors|status_bar_color'
选单 (3,15)       resourcePath + '|' + propertyName  'systemui/config|blur_enabled'
数据包 (6)        resourcePath                       'lockscreen/data/lockstyle.zip'
```

### 2.5 与中英文切换的关系

```
cross-version-mapping 本身不直接处理中英文。
但它提供的 getCodeIdMap/getRawModuleMap 被 menu-data.ts 使用，
而 menu-data.ts 在生成菜单时会调用 setResourceElementBilingualLabel
给每个元素设置双语标签。

数据流:
  codeIdMap → item.resourceName → setResourceElementBilingualLabel(el, resourceName, locale)
                                   ↓
                              el.label = locale === 'en' ? el.label_en : el.label_zh
```

---

## 三、`item-data.ts` 深度解析

### 3.1 `formatItemsData` — 元素格式化的完整处理链

```
原始 API 数据 (一个元素)
{
  id: '10001',
  name: '状态栏背景色',          ← 中文名(来自运营后台)
  item_type: 2,                  ← 颜色类型
  necessary: 1,                  ← 必须适配
  module_code: 'systemui',
  resource_path: 'systemui/colors/status_bar_bg',
  item_code: 'status_bar_bg',
  requirement: {
    resourceName: 'status_bar_background_color',
    default: '#FF2196F3',        ← Android格式 (#AARRGGBB)
    extensions: {},
    style: {}
  }
}
        ↓ formatItemsData 处理链
        ↓
┌──────────────────────────────────────────────┐
│ Step 1: 基础字段映射                          │
│   type = editableTypeMap[2] = 'color'        │
│   required = (necessary=1) → true            │
│   moduleName = 'systemui'                    │
│   resourcePath = 'systemui/colors/status_bar_bg' │
└──────────────────────────────────────────────┘
        ↓
┌──────────────────────────────────────────────┐
│ Step 2: 按类型处理 (type='color')             │
│   propertyName = 'status_bar_background_color' │
│   defaultValue = androidToChrome('#FF2196F3')  │
│              = '#2196F3FF'  (转为Chrome格式)    │
│   itemCode = getCorrectItemCode(codeIdMap,     │
│     'status_bar_bg', 'status_bar_background_color') │
│            = 'status_bar_bg' (校正后)           │
└──────────────────────────────────────────────┘
        ↓
┌──────────────────────────────────────────────┐
│ Step 3: 跨版本转换 (如果 realOsVersion=15000)  │
│   codeIdMap['status_bar_bg']['15000']         │
│     = 'status_bar_bg_color'                   │
│   → propertyName 更新: 'status_bar_bg_color'  │
│   → moduleName: 'systemui' → 'SystemUI'      │
│   → resourcePath: 'SystemUI/colors/status_bar_bg_color' │
│   → defaultValue: 从 targetDefaultValues 获取  │
└──────────────────────────────────────────────┘
        ↓
┌──────────────────────────────────────────────┐
│ Step 4: 版本过滤                              │
│   osVersions = ['14000', '15000']             │
│   validVersions = ['14000', '15000'] (from LS) │
│   realOsVersion=15000 在 osVersions 中 → 通过  │
│   (如果元素只支持 OS16 但 OS16 不在有效列表     │
│    → 会被过滤掉不显示)                         │
└──────────────────────────────────────────────┘
        ↓
输出对象:
{
  id: '10001',
  label: '状态栏背景色',          ← 注意：此时还是原始中文
  type: 'color',
  itemType: 2,
  isEdited: false,
  required: true,
  propertyName: 'status_bar_bg_color',   ← 已转换为 OS15 版本
  defaultValue: '#2196F3FF',              ← Chrome格式
  itemCode: 'status_bar_bg',
  osVersions: ['14000', '15000'],
  moduleName: 'SystemUI',                ← 已转换
  resourcePath: 'SystemUI/colors/status_bar_bg_color',  ← 已转换
  isEditable: true,
  value: ''
}

注意: label 的中英文切换不在 formatItemsData 中处理！
     而是后续在 menu-data.ts 的 genMenu → bindMarkToItem 中
     调用 setResourceElementBilingualLabel 处理。
```

### 3.2 `genItemData` — 新旧接口数据结构对比

```ts
// ===== 旧接口 (OS6桌面、OS12) =====
// getItems({ rule_version: '12.0' }) 返回:
{
  result: [
    {
      category_id: 'cat_001',
      items: [                    // ← 直接是元素数组，没有分组
        { id: '1', item_type: 1, name: '壁纸', ... },
        { id: '2', item_type: 2, name: '颜色', ... },
        { id: '3', item_type: 5, name: '提示', ... }  // tips类型
      ]
    }
  ]
}
// → genItemData 自动按 item_type 分组:
//   result['cat_001'] = [
//     { title: '图片', elements: [壁纸] },
//     { title: '颜色', elements: [颜色] },
//     { title: '提示-文本', displayType: 'collapse', elements: [提示] }
//   ]

// ===== 新接口 (OS13+) =====
// getAllElements({}) 返回:
{
  result: [
    {
      mark: 'desktop',           // ← 使用 mark 标识
      groups: [                   // ← 已经有分组结构
        {
          name: '桌面图标',
          sort: 1,
          has_switch_status: 0,
          element_list: [
            { id: '1', item_type: 1, name: '图标1', ... },
            { id: '2', item_type: 1, name: '图标2', ... }
          ]
        },
        {
          name: '桌面颜色',
          sort: 2,
          has_switch_status: 1,
          switch_status_list: ['亮色模式', '暗色模式'],  // 有开关状态 → tabs显示
          element_list: [...]
        }
      ]
    }
  ]
}
// → genItemData 直接映射:
//   result['desktop'] = [
//     { title: '桌面图标', displayType: 'block', elements: [...] },
//     { title: '桌面颜色', displayType: 'tabs', elements: [...] }
//   ]
```

### 3.3 与中英文切换的关系

```
item-data.ts 中 label 始终来自 API 的 name 字段（通常是中文）。
中英文切换在后续的 menu-data.ts 中通过以下调用实现:

setResourceElementBilingualLabel(element, resourceNameKey, 'en')

这个函数会根据 resourceNameKey 查找对应的英文名,
然后修改 element.label。

所以 item-data.ts 产出的是"原始中文标签"的元素,
menu-data.ts 负责叠加"双语标签"。
```

---

## 四、`menu-data.ts` 深度解析

### 4.1 `genMenu` 中的语言处理

```ts
// genMenu 内部关键步骤:

// 1. 获取当前语言标记
const menuLocaleTag = getMenuLocaleTag()  // → 'zh' 或 'en'

// 2. 给菜单节点设置双语标签
applyMenuBilingualLabels(menuData, menuLocaleTag)
// 效果: menuData[0].label = '桌面'  →  menuData[0].label = 'Desktop'  (如果 locale='en')

// 3. 给每个资源元素设置双语标签
const bindMarkToItem = (items, mark, name) => {
  for (const el of items) {
    let key = el.resourceName || el.propertyName
    // ...
    setResourceElementBilingualLabel(el, key, menuLocaleTag)
    // 效果: el.label = '状态栏背景色' → el.label = 'Status Bar Background Color'
  }
}

// 4. 按语言标记存储（不同语言不同缓存）
window.localStorage.setItem(`menus_${osVersion}_${menuLocaleTag}`, JSON.stringify(menuData))
// 中文: menus_global_zh = {...}
// 英文: menus_global_en = {...}
```

### 4.2 `getMenuData` 语言感知的缓存策略

```ts
// menuCacheKey 包含 locale:
const menuCacheKey = `${osVersion}_${realOsVersion}_${getMenuLocaleTag()}`

// 切换语言场景:
// 当前是中文: menuCacheKey = 'global_15000_zh' → 缓存命中
// 切换英文:   menuCacheKey = 'global_15000_en' → 缓存未命中 → 重新 genMenu

// 这意味着第一次切换语言会有延迟（需要重新生成），之后就快了
```

### 4.3 `getMenuData` 完整数据流（含语言切换）

```
getMenuData('theme_001', 15000)  ← 用户切换到英文后调用
    │
    ├─ theme = getThemeByID('theme_001')
    ├─ realOsVersion = 15000
    ├─ osVersion = 'global'
    ├─ menuCacheKey = 'global_15000_en'  ← 注意包含 'en'
    │
    ├─ 并行获取（不依赖菜单结构，提前开始）:
    │   ├─ getEditedData('theme_001')           → 已编辑数据
    │   ├─ getModuleMap('theme_001')            → 模块名映射
    │   ├─ getItemMapByThemeID('theme_001')     → 元素名映射
    │   ├─ getItemDefaultValueByOsVersion(15000) → 默认值
    │   ├─ getCodeIdMap()                       → itemCode映射
    │   └─ getRawModuleMap()                    → 原始模块映射
    │
    ├─ menuCache['global_15000_en'] 不存在
    │   → genMenu('global', 15000)
    │     → genMenuData(15000) + genItemData('global', 15000) + getItemMapByOsVersion(15000)
    │     → applyMenuBilingualLabels(menuData, 'en')    ← 菜单标签设为英文
    │     → bindMarkToItem 中 setResourceElementBilingualLabel(el, key, 'en')  ← 元素标签设为英文
    │     → 存储 menus_global_en + 写入缓存
    │
    ├─ 深拷贝菜单（避免修改缓存）
    │
    ├─ bindEditedData(menus):
    │   遍历菜单树中每个元素:
    │   ├─ 设置默认值 (defaultUrl / defaultValue)
    │   ├─ findKeyInTE(themeID, item, codeIdMap, moduleMap, editedItems)
    │   │   → 跨版本查找已编辑数据
    │   ├─ 如果找到: item.isEdited=true, item.value=编辑值
    │   └─ 累加计数 (editedRequiredElementNum 等)
    │
    └─ 返回:
       {
         code: 0,
         data: {
           list: [
             {
               label: 'Desktop',              ← 英文！
               mark: 'desktop',
               totalElementNum: 45,
               editedRequiredElementNum: 8,
               children: [{
                 label: 'Wallpaper',           ← 英文！
                 mark: 'static_wallpaper',
                 relatedGroups: [{
                   elements: [{
                     label: 'Home Wallpaper',  ← 英文！
                     type: 'image',
                     isEdited: true,
                     value: 'file:///edited.jpg?timestamp=...'
                   }]
                 }]
               }]
             }
           ]
         }
       }
```

### 4.4 `mergeData` — 菜单树与元素数据的合并逻辑

```
菜单树 (from API):                    元素数据 (from genItemData):
├─ 桌面 (Desktop)                     desktop: [group1, group2, ...]
│  ├─ 壁纸 (Wallpaper) mark='static_wallpaper'  
│  │  └─ children=[] (叶子节点)        
│  └─ 图标 (Icon) mark='icon'         icon: [group3, group4, ...]
│     └─ children=[] (叶子节点)
├─ 锁屏 (Lock Screen)
│  └─ ...

mergeData 的工作:
1. 递归遍历菜单树
2. 对叶子节点（children=[]），通过 mark 关联元素数据
   arr[i].relatedGroups = itemData[arr[i].mark]
3. 对非叶子节点，累加子节点的计数
4. 对每个元素调 bindMarkToItem → 设置语言标签 + 记录搜索索引
```

### 4.5 实现中英文切换的关键代码路径

```
UI 切换语言
    ↓
调用 clearMenuDataCache()   ← 清除内存缓存（必须！）
    ↓
调用 getMenuData(themeID)   ← 重新获取菜单
    ↓
因为缓存已清 + locale 变了
    → genMenu 重新执行
    → applyMenuBilingualLabels 用新 locale
    → setResourceElementBilingualLabel 用新 locale
    ↓
返回新语言的菜单数据给 UI 渲染
```

---

## 五、中英文切换的影响范围总结

| 受影响的内容 | 处理位置 | 处理方式 |
|---|---|---|
| 菜单节点标签（桌面→Desktop） | `genMenu` → `applyMenuBilingualLabels` | 从 locale 数据源读取 |
| 资源元素标签（状态栏背景色→Status Bar BG） | `genMenu` → `setResourceElementBilingualLabel` | 从 locale 数据源读取 |
| 缓存 key | `getMenuData` | `menuCacheKey` 包含 locale |
| localStorage key | `genMenu` | `menus_${osVersion}_${locale}` |
| 搜索索引 | `genMenu` → `sources` | 搜索时 name 字段随语言变化 |

**不受影响的内容**：
- `resourceName` / `propertyName` — 始终是技术名称，不翻译
- `itemCode` — 跨版本唯一标识，与语言无关
- 已编辑数据的 key — 基于 resourcePath，与语言无关
- `defaultUrl` / `defaultValue` — 技术值，与语言无关
