# 中英文切换实现方案

## 一、需求理解

你需要实现主题编辑器的中英文切换，涉及：
1. **菜单标签**：桌面 → Desktop、壁纸 → Wallpaper
2. **资源元素标签**：状态栏背景色 → Status Bar Background Color
3. 切换后 UI 立即更新

---

## 二、推荐架构

```
menu-locale/
├── resolve.ts          # 核心：3个导出函数
├── menu-labels.ts      # 菜单节点的中英文映射数据
└── element-labels.ts   # 资源元素的中英文映射数据
```

---

## 三、具体实现

### 3.1 `menu-locale/resolve.ts`

```ts
/**
 * 主题编辑器 - 菜单国际化
 */
import { MENU_LABELS } from './menu-labels'
import { ELEMENT_LABELS } from './element-labels'

// ========== 当前语言状态 ==========
// 默认中文，可从 localStorage 读取用户上次选择
let currentLocale: 'zh' | 'en' =
  (localStorage.getItem('theme_editor_locale') as 'zh' | 'en') || 'zh'

/**
 * 获取当前语言标记
 * 用于菜单缓存 key 和决定显示哪种语言
 */
export const getMenuLocaleTag = (): string => {
  return currentLocale
}

/**
 * 设置当前语言（供 UI 切换时调用）
 */
export const setMenuLocaleTag = (locale: 'zh' | 'en'): void => {
  currentLocale = locale
  localStorage.setItem('theme_editor_locale', locale)
}

/**
 * 给菜单树节点设置双语标签
 * 递归遍历菜单树，根据 mark 匹配翻译
 *
 * @param menuData - 菜单树数组
 * @param locale - 'zh' | 'en'
 */
export const applyMenuBilingualLabels = (
  menuData: Array<{ label: string; mark: string; children?: any[] }>,
  locale: string
): void => {
  for (const menu of menuData) {
    // 保存原始中文标签（首次调用时）
    if (!menu['_label_zh']) {
      menu['_label_zh'] = menu.label
    }

    // 根据 mark 查找翻译
    const translation = MENU_LABELS[menu.mark]
    if (translation) {
      menu.label = locale === 'en' ? translation.en : translation.zh
    } else if (locale === 'zh' && menu['_label_zh']) {
      // 没有翻译映射，回退到原始中文
      menu.label = menu['_label_zh']
    }
    // 如果没有翻译且是英文，保持原始标签不变

    // 递归处理子菜单
    if (Array.isArray(menu.children) && menu.children.length) {
      applyMenuBilingualLabels(menu.children, locale)
    }
  }
}

/**
 * 给单个资源元素设置双语标签
 * 在 genMenu 的 bindMarkToItem 中对每个元素调用
 *
 * @param element - 资源元素对象 (来自 formatItemsData 输出)
 * @param resourceNameKey - 元素的 resourceName 或 propertyName（作为翻译 key）
 * @param locale - 'zh' | 'en'
 */
export const setResourceElementBilingualLabel = (
  element: { label: string; [key: string]: any },
  resourceNameKey: string,
  locale: string
): void => {
  // 保存原始中文标签（首次调用时）
  if (!element['_label_zh']) {
    element['_label_zh'] = element.label
  }

  // 根据 resourceNameKey 查找翻译
  const translation = ELEMENT_LABELS[resourceNameKey]
  if (translation) {
    element.label = locale === 'en' ? translation.en : translation.zh
  } else if (locale === 'zh' && element['_label_zh']) {
    element.label = element['_label_zh']
  }
  // 没有翻译的英文元素保持原始标签（通常是中文，可以考虑显示 resourceName）
}
```

### 3.2 `menu-locale/menu-labels.ts` — 菜单翻译数据

```ts
/**
 * 菜单节点的中英文映射
 * key = menu.mark（菜单的唯一标识）
 *
 * 维护方式：
 * - 数据来源是运营后台的菜单配置
 * - 新增菜单时在这里添加对应翻译
 * - mark 值可以在浏览器控制台通过 localStorage.getItem('menus_global_zh') 查看
 */
export const MENU_LABELS: Record<string, { zh: string; en: string }> = {
  // 一级菜单
  desktop: { zh: '桌面', en: 'Desktop' },
  lockscreen: { zh: '锁屏', en: 'Lock Screen' },
  statusbar: { zh: '状态栏', en: 'Status Bar' },
  notification: { zh: '通知', en: 'Notification' },
  dialer: { zh: '拨号', en: 'Dialer' },
  contacts: { zh: '联系人', en: 'Contacts' },
  messaging: { zh: '短信', en: 'Messaging' },
  settings: { zh: '设置', en: 'Settings' },
  icon: { zh: '图标', en: 'Icons' },

  // 二级菜单
  static_wallpaper: { zh: '静态壁纸', en: 'Static Wallpaper' },
  static_lockscreen: { zh: '锁屏壁纸', en: 'Lock Screen Wallpaper' },

  // 根据你的实际菜单 mark 继续添加...
}
```

### 3.3 `menu-locale/element-labels.ts` — 元素翻译数据

```ts
/**
 * 资源元素的中英文映射
 * key = resourceName 或 propertyName（元素的技术名称）
 *
 * 数据来源选择（推荐方案 B）：
 * A) 手动维护：适合元素较少的情况
 * B) 从 API 获取：后端返回中英文，前端缓存
 * C) 混合：API 为主，本地补充
 */
export const ELEMENT_LABELS: Record<string, { zh: string; en: string }> = {
  // 示例（实际数据量可能很大，建议用方案B动态获取）
  'status_bar_background_color': { zh: '状态栏背景色', en: 'Status Bar Background Color' },
  'nav_bar_color': { zh: '导航栏颜色', en: 'Navigation Bar Color' },
  'home_wallpaper.jpg': { zh: '桌面壁纸', en: 'Home Wallpaper' },
  'lock_wallpaper.jpg': { zh: '锁屏壁纸', en: 'Lock Screen Wallpaper' },

  // ...更多元素
}
```

---

## 四、方案 B（推荐）：从 API 动态获取翻译数据

如果元素很多（几百个），手动维护 ELEMENT_LABELS 不现实。推荐：

```ts
// element-labels.ts - 动态版本

let elementLabelsCache: Record<string, { zh: string; en: string }> | null = null

/**
 * 从 API 或 IndexedDB 获取元素翻译数据
 * 在 initializeBusinessData 时调用一次
 */
export const loadElementLabels = async (): Promise<void> => {
  // 方式1: 从已有的运营数据中提取
  // getAllElements API 返回的 element 里通常有 name(中文) 和 name_en(英文)
  // 在 genItemData 处理时同时提取翻译数据

  // 方式2: 单独的翻译 API
  // const res = await fetchElementTranslations()

  // 方式3: 从 IndexedDB 缓存读取（推荐，配合方式1/2）
  const cached = await get('element_labels_i18n')
  if (cached) {
    elementLabelsCache = cached
  }
}

/**
 * 在 formatItemsData 中调用，收集翻译数据
 * 每处理一个元素就记录其中英文名
 */
export const collectElementLabel = (
  resourceNameKey: string,
  zhLabel: string,
  enLabel?: string
): void => {
  if (!elementLabelsCache) elementLabelsCache = {}
  if (!elementLabelsCache[resourceNameKey]) {
    elementLabelsCache[resourceNameKey] = {
      zh: zhLabel,
      en: enLabel || resourceNameKey  // 没有英文就用技术名称
    }
  }
}

/**
 * 保存收集到的翻译数据到 IndexedDB
 * 在 genItemData 完成后调用一次
 */
export const saveElementLabels = async (): Promise<void> => {
  if (elementLabelsCache) {
    await set('element_labels_i18n', elementLabelsCache)
  }
}

export const getElementLabel = (
  resourceNameKey: string
): { zh: string; en: string } | undefined => {
  return elementLabelsCache?.[resourceNameKey]
}
```

### 在 `item-data.ts` 中收集翻译数据

```ts
// formatItemsData 中，处理每个元素时添加:
const obj = {
  id: item.id,
  label: item.name || '',  // 中文名
  // ...其他字段
}

// 收集翻译数据（如果 API 返回了英文名）
collectElementLabel(
  obj.resourceName || obj.propertyName,
  item.name || '',           // 中文
  item.name_en || undefined  // 英文（如果API有的话）
)
```

---

## 五、UI 层切换语言的调用方式

```ts
import { setMenuLocaleTag } from './menu-locale/resolve'
import { clearMenuDataCache } from './menu-data'
import { getMenuData } from './menu-data'

// 用户点击「切换语言」按钮
const switchLanguage = async (locale: 'zh' | 'en') => {
  // 1. 更新语言设置
  setMenuLocaleTag(locale)

  // 2. 清除菜单缓存（强制重新生成）
  clearMenuDataCache()

  // 3. 重新获取菜单数据（会用新 locale 生成）
  const res = await getMenuData(currentThemeID, currentOsVersion)

  // 4. 更新 UI
  updateMenuUI(res.data.list)
}
```

---

## 六、方案对比

| 方案 | 优点 | 缺点 | 适用场景 |
|------|------|------|---------|
| A: 纯静态映射 | 简单、无网络依赖 | 维护成本高、新元素需手动添加 | 元素少（<50个）|
| B: API动态获取 | 自动覆盖所有元素 | 需要后端支持英文字段 | 元素多、后端已有英文 |
| C: 混合方案 | 灵活、可渐进式 | 代码稍复杂 | **推荐**：先静态，后迁移 |

### 推荐：方案 C 混合方案

```ts
// resolve.ts 中的 setResourceElementBilingualLabel 改为:
export const setResourceElementBilingualLabel = (element, resourceNameKey, locale) => {
  if (!element['_label_zh']) element['_label_zh'] = element.label

  // 优先级: 1. 静态映射 > 2. 动态收集 > 3. 原始标签
  const staticTranslation = ELEMENT_LABELS[resourceNameKey]
  const dynamicTranslation = getElementLabel(resourceNameKey)
  const translation = staticTranslation || dynamicTranslation

  if (translation) {
    element.label = locale === 'en' ? translation.en : translation.zh
  } else if (locale === 'en') {
    // 兜底：没有翻译时英文显示 resourceName（技术名称）
    element.label = resourceNameKey
  } else if (element['_label_zh']) {
    element.label = element['_label_zh']
  }
}
```
