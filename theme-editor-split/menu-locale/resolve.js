/**
 * 主题编辑器 - 菜单与元素的中英文国际化处理
 */
import LOCALES from './locales.json'

// ========== 当前语言状态 ==========
// 默认中文，优先从 localStorage 读取用户的语言偏好
let currentLocale = localStorage.getItem('theme_editor_locale') || 'zh'

/**
 * 获取当前语言标记
 * 被 genMenu / getMenuData 用于生成特定语言的缓存 key
 */
export const getMenuLocaleTag = () => {
  return currentLocale
}

/**
 * 设置当前语言（供 UI 层「切换语言」按钮调用）
 * 调用此函数后，请务必调用 clearMenuDataCache() 并重新执行 getMenuData()
 */
export const setMenuLocaleTag = (locale) => {
  currentLocale = locale
  localStorage.setItem('theme_editor_locale', locale)
}

/**
 * 给菜单树节点设置双语标签
 *
 * @param {Array<{ label: string; mark: string; children?: any[]; [key: string]: any }>} menuData - 菜单树数组 (genMenuData 的输出)
 * @param {string} locale - 语言标记 ('zh' | 'en')
 */
export const applyMenuBilingualLabels = (menuData, locale) => {
  for (const menu of menuData) {
    // 1. 保存原始中文标签作为兜底（仅在第一次处理时保存）
    if (!menu['_original_label']) {
      menu['_original_label'] = menu.label
    }

    // 2. 根据 menu.mark（如 "desktop"）去 locales.json 的 menus 对象里找翻译
    const translation = LOCALES.menus[menu.mark]

    if (translation) {
      // 找到了配置，根据当前语言赋值
      menu.label = locale === 'en' ? translation.en : translation.zh
    } else {
      // 没找到配置
      if (locale === 'en') {
        // 如果切到英文但没配置，这里可以决定是保持中文，还是显示 mark
        // 推荐在开发阶段显示 mark 以便发现遗漏：menu.label = `[${menu.mark}]`
        // 生产阶段可以回退到原始中文
        menu.label = menu['_original_label']
      } else {
        // 中文环境下没找到，恢复原始的 API 下发中文
        menu.label = menu['_original_label']
      }
    }

    // 3. 递归处理所有子菜单
    if (Array.isArray(menu.children) && menu.children.length > 0) {
      applyMenuBilingualLabels(menu.children, locale)
    }
  }
}

/**
 * 给单个资源元素设置双语标签
 *
 * @param {{ label: string; itemCode?: string; [key: string]: any }} element - 单个资源元素对象
 * @param {string} resourceName - (未使用，为了兼容旧签名)
 * @param {string} locale - 语言标记 ('zh' | 'en')
 */
export const setResourceElementBilingualLabel = (element, resourceName, locale) => {
  // 1. 保存原始中文标签作为兜底
  if (!element['_original_label']) {
    element['_original_label'] = element.label
  }

  // 2. 获取元素的 itemCode（跨版本的唯一稳定标识）
  // 备选方案：如果某些极特殊的元素没有 itemCode，退回到使用 resourceName
  const keyToUse = element.itemCode || resourceName

  if (!keyToUse) return

  // 3. 去 locales.json 的 elements 对象里找翻译
  const translation = LOCALES.elements[keyToUse]

  if (translation) {
    element.label = locale === 'en' ? translation.en : translation.zh
  } else {
    // 没找到翻译
    if (locale === 'en') {
      // 如果缺翻译，开发期建议显示 keyToUse，能一眼看出哪个忘了配
      // 生产期建议回退到原始中文
      element.label = element['_original_label']
    } else {
      element.label = element['_original_label']
    }
  }
}

