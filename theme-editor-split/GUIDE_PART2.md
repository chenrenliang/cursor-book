# 拆分文件详细解释（第二部分）

---

## 5. `menu-data.ts` — 菜单生成 & 数据聚合

### 作用
将 **菜单树结构** + **元素数据** + **已编辑状态** 合并为编辑器 UI 所需的完整数据。这是整个中间层最复杂的模块。

### 核心函数

#### `genMenu(osVersion, realOsVersion)` — 初始化时生成菜单

```ts
const res = await genMenu('global', 14000)
// 内部并行执行3件事:
// 1. genMenuData(14000) — 获取菜单树
// 2. genItemData('global', 14000) — 获取所有元素
// 3. getItemMapByOsVersion(14000) — 获取元素名映射

// 返回: 合并后的完整菜单树
{
  code: 0, message: 'SUCCESS',
  data: {
    list: [
      {
        label: '桌面', mark: 'desktop', id: '1',
        totalElementNum: 45, totalRequiredElementNum: 20,
        children: [
          {
            label: '壁纸', mark: 'static_wallpaper',
            totalElementNum: 3,
            relatedGroups: [
              {
                title: '图片', elementType: 'image',
                elements: [
                  { id: '10001', label: '桌面壁纸', type: 'image', resourceName: 'home_wallpaper.jpg', ... }
                ]
              }
            ]
          },
          { label: '图标', mark: 'icon', children: [...] }
        ]
      },
      { label: '锁屏', mark: 'lockscreen', children: [...] },
      { label: '状态栏', mark: 'statusbar', children: [...] }
    ]
  }
}
```

#### `getMenuData(themeID, overrideOsVersion?)` — 获取带编辑状态的完整菜单

**这是 UI 组件直接调用的主要接口**，每次进入编辑页面都会调用。

```ts
const res = await getMenuData('theme_001', 15000)
// 内部流程:
// 1. 获取主题信息 → 确定 osVersion
// 2. 并行获取: editedData + moduleMap + itemMap + defaultValues + codeIdMap + rawModuleMap
// 3. 获取/生成菜单结构(genMenu)
// 4. 深拷贝菜单 → 遍历所有元素 → 对每个元素调 findKeyInTE 匹配已编辑数据
// 5. 标记 isEdited=true, 填入 value, 累加计数

// 返回: 带编辑状态的菜单
{
  code: 0, message: 'SUCCESS',
  data: {
    list: [
      {
        label: '桌面', mark: 'desktop',
        totalElementNum: 45,
        editedRequiredElementNum: 8,  // 已编辑的必做项
        editedOptionalElementNum: 3,  // 已编辑的选做项
        children: [
          {
            label: '壁纸', mark: 'static_wallpaper',
            relatedGroups: [{
              elements: [
                {
                  label: '桌面壁纸', type: 'image',
                  isEdited: true,                                    // ← 已编辑
                  value: 'file:///path/to/edited.jpg?timestamp=1717..', // ← 编辑后的值
                  defaultUrl: 'https://cdn/default.jpg',
                  required: true
                }
              ],
              editedRequiredElementNum: 1
            }]
          }
        ]
      }
    ]
  }
}
```

#### `searchItems(themeID, text, realOsVersion?)` — 资源搜索

```ts
const res = await searchItems('theme_001', '壁纸', 15000)
// 返回:
{
  code: 0, message: 'SUCCESS',
  data: {
    list: [
      { name: '桌面壁纸', resourceName: 'home_wallpaper.jpg', id: '10001', pathName: '桌面-壁纸' },
      { name: '锁屏壁纸', resourceName: 'lock_wallpaper.jpg', id: '10002', pathName: '锁屏-壁纸' }
    ]
  }
}

// 空文本:
await searchItems('theme_001', '')
// → { code: 9999, message: '请输入资源名或规范命名', data: null }
```

---

## 6. `initialization.ts` — 初始化模块

### 作用
应用启动时调用，加载用户数据和业务配置。

#### `initializeUserData()` — 加载用户本地数据

```ts
// 应用启动时调用一次
const res = await initializeUserData()

// 内部流程:
// 1. callMain('initializeUserData') → 从主进程读取本地 SQLite
// 2. 将 themes 写入 localStorage
// 3. 遍历 editedData，颜色格式 androidToChrome (#AARRGGBB → #RRGGBBAA)
// 4. 每个主题的编辑数据写入 IndexedDB

// 返回（有编辑数据时）:
{ code: 0, message: '主题数据初始化完成',
  data: { themes: { "theme_001": {...}, "theme_002": {...} },
          editedData: { "theme_001": { "path/icon.png": { content: "file://..." } } } } }

// 返回（无编辑数据时）:
{ code: 0, message: '没有已编辑数据',
  data: { themes: {...}, editedData: null } }
```

#### `initializeBusinessData()` — 加载业务配置

```ts
const res = await initializeBusinessData()
// 内部流程:
// 1. getVersionList() → 获取所有支持的 OS 版本 [6, 12000, 14000, 15000]
// 2. 过滤有效版本 (os_version=6 或 >8000)
// 3. 对每个版本并行执行: genItemDefaultValue + genMenu
// 4. 存储 versionList、createVersions、outputVersions 到 localStorage

// 返回:
{ code: 0, message: 'SUCCESS', data: null }

// localStorage 中会写入:
// 'versionList': [{ os_version: 14000 }, { os_version: 15000 }]
// 'createVersions': [{ label: '全局主题', value: 15000 }]
// 'outputVersions': [{ label: 'OS 14', value: 14000 }, { label: 'OS 15', value: 15000 }]
```

---

## 7. `color-set.ts` — 套色 & 颜色管理

### 作用
管理主题的"套色方案"（预设颜色组合）和最近使用颜色。

#### `getColorSetsData(themeID)` — 获取套色方案列表

```ts
const res = await getColorSetsData('theme_001')
// 返回:
{
  code: 0, message: 'SUCCESS',
  data: {
    sets: [
      {
        name: '清新蓝',
        colors: [
          { id: '201', propertyName: 'status_bar_color', value: '#2196F3FF' },
          { id: '202', propertyName: 'nav_bar_color',    value: '#1976D2FF' }
        ]
      },
      {
        name: '暗夜黑',
        colors: [
          { id: '201', propertyName: 'status_bar_color', value: '#212121FF' },
          { id: '202', propertyName: 'nav_bar_color',    value: '#000000FF' }
        ]
      }
    ]
  }
}
```

#### `applyColorSetsData(themeID, colors)` — 应用套色

```ts
const colors = [[
  { propertyName: 'status_bar_color', value: '#2196F3FF' },
  { propertyName: 'nav_bar_color',    value: '#1976D2FF' }
]]
const res = await applyColorSetsData('theme_001', colors)
// 内部: 调用主进程 batchUpdateProperty → 更新 IndexedDB 编辑数据
// 返回: { code: 0, message: 'SUCCESS', data: { items: {...} } }
```

#### `getRecentColors(themeID)` / `setRecentColors(themeID, colors)`

```ts
// 获取最近使用颜色（返回 rgba 格式）
const res = await getRecentColors('theme_001')
// → { code: 0, data: { colors: ['rgba(33,150,243,1)', 'rgba(25,118,210,0.8)'] } }

// 设置最近使用颜色（传入 rgba，内部转为 hex 存储）
await setRecentColors('theme_001', ['rgba(33,150,243,1)', 'rgba(255,0,0,0.5)'])
// → { code: 0, message: 'SUCCESS', data: null }
```

---

## 8. `theme-crud.ts` — 主题增删改查

#### `getThemesSync({ os_version, type, name })` — 搜索主题

```ts
// 按版本搜索
getThemesSync({ os_version: 14000 })
// → { code: 0, data: { themes: [{ name: '深海蓝', osVersion: 14000, deviceType: 'global' }] } }

// 按名称模糊搜索
getThemesSync({ name: '深海' })
// → { code: 0, data: { themes: [{ name: '深海蓝', ... }] } }

// 无结果
getThemesSync({ name: '不存在的主题' })
// → { code: 9999, message: '没有符合条件的主题', data: null }
```

#### `setThemeDataByID({ themeID, name, author, dataForEachVersion })` — 修改主题

```ts
const res = await setThemeDataByID({
  themeID: 'theme_001',
  name: '深海蓝 v2',
  author: '设计师A',
  dataForEachVersion: [
    { osVersion: 14000, themeVersion: 2, description: '更新了图标' },
    { osVersion: 15000, themeVersion: 1, description: '新增 OS15 适配' }
  ]
})
// 内部: 调主进程 → 合并版本数据 → 更新 localStorage
// → { code: 0, message: 'SUCCESS', data: null }
```

#### `deleteThemeByID(themeID)` / `copyTheme(themeID)`

```ts
await deleteThemeByID('theme_001')
// 内部: 调主进程删除 → 清除 IndexedDB(edited_xxx, items_xxx) → 从 localStorage 移除
// → { code: 0, message: 'SUCCESS', data: null }

const res = await copyTheme('theme_001')
// → { code: 0, data: { themeID: 'theme_001_copy', data: { name: '深海蓝(副本)', ... } } }
```

---

## 9. `theme-operations.ts` — 主题操作

#### `autoCrop(themeID, type)` — 壁纸自动裁切

```ts
const res = await autoCrop('theme_001', 'static_wallpaper')
// 内部: 调主进程裁切 → 合并到已编辑数据
// → { code: 0, data: { result: { 'wallpaper/home_1080x1920.jpg': 'file:///cropped.jpg' } } }
```

#### `editPackage(themeID, itemData)` — 调起锁屏编辑器

```ts
await editPackage('theme_001', { resourceName: 'lockstyle.zip', ... })
// 内部: 调主进程打开锁屏编辑器 → 将主题设为非激活状态
```

#### 主题状态管理

```ts
await openTheme('theme_001')     // 标记主题为"已打开"
await activeTheme('theme_001')   // 标记主题为"激活"（正在编辑）
await inactiveTheme('theme_001') // 取消激活

const opened = await getOpenedThemes()   // 获取所有已打开主题列表
const actived = await getActivedThemes() // 获取所有激活中主题列表
```

---

## 10. `index.ts` — 统一入口

### 作用
纯 re-export 文件，保持对外接口不变。

```ts
// 使用方（不需要关心内部拆分）:
import {
  initializeUserData,
  initializeBusinessData,
  getMenuData,
  searchItems,
  createTheme,
  deleteThemeByID,
  importFile,
  autoCrop,
  getColorSetsData,
  // ... 共 63 个导出
} from './theme-editor-split'    // 只需改这一个 import 路径
```

---

## 完整调用流程示例

```ts
// ===== 应用启动 =====
await initializeUserData()       // 1. 加载用户主题列表 + 已编辑数据
await initializeBusinessData()   // 2. 加载版本列表 + 生成各版本菜单

// ===== 进入编辑页面 =====
const menuRes = await getMenuData('theme_001', 15000)
// → 返回带编辑状态的完整菜单树，UI 直接渲染

// ===== 用户编辑颜色 =====
await editProperty('theme_001', { propertyName: 'status_bar_color', value: '#FF0000' })

// ===== 用户搜索资源 =====
const searchRes = await searchItems('theme_001', 'icon', 15000)

// ===== 用户应用套色 =====
const colorSets = await getColorSetsData('theme_001')
await applyColorSetsData('theme_001', [colorSets.data.sets[0].colors])

// ===== 导出主题 =====
await outputTheme('theme_001', { osVersion: 15000 })
```
