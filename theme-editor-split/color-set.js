/**
 * 主题编辑器 - 套色 & 颜色管理模块
 */
import hexToRgba from 'hex-to-rgba'
import { get, set } from 'idb-keyval'
import stats from '@/track'
import { rgba2hex } from '@/common/util'
import { getColorSetData } from './operationalData'
import { getThemeByID, androidToChrome, getColorData, chromeToAndroid } from './common'
import { getModuleMap, getItemMapByThemeID } from './cross-version-mapping'

// ===================== 套色数据缓存 =====================
const colorSet = {}

/**
 * 写入套色数据
 */
export const writeSetData = async(data = null) => {
  if (data) {
    set('colorSet', data)
  }
}

/**
 * 获取套色数据
 */
export const getColorSetsData = async (themeID) => {
  const theme = getThemeByID(themeID)
  if (!theme) {
    return { code: 9999, message: `没有查到${themeID}的数据`, data: null }
  }
  const osVersion = theme.osVersion
  if (Array.isArray(colorSet[osVersion]) && colorSet[osVersion].length) {
    return { code: 0, message: 'SUCCESS', data: { sets: colorSet[osVersion] } }
  } else {
    return Promise.all([
      getColorData(osVersion),
      getColorSetData(osVersion),
      getModuleMap(themeID),
      getItemMapByThemeID(themeID)
    ]).then(res => {
      const colorItem = res[0]
      const setData = res[1]
      const itemMap = res[3].data.itemMap
      if (!colorItem) {
        return { code: 9999, message: `主题${themeID}没有颜色数据`, data: null }
      }
      if (setData.length < 1) {
        return { code: 9999, message: `没有套色数据`, data: null }
      }
      for (let i = 0; i < setData.length; i++) {
        if (setData[i] && setData[i].colors) {
          setData[i].colors = setData[i].colors.map((color) => {
            const raw = colorItem[color.name]
            const item = raw !== null && raw !== undefined && typeof raw === 'object'
              ? raw
              : {}
            const idRaw = item.id
            return {
              id: idRaw !== undefined && idRaw !== null && idRaw !== '' ? String(idRaw) : '99999',
              propertyName: itemMap[color.name] || color.name,
              value: color.value
            }
          })
        }
      }
      colorSet[osVersion] = setData
      return { code: 0, message: 'SUCCESS', data: { sets: colorSet[osVersion] } }
    })
  }
}

/**
 * 应用套色
 */
export const applyColorSetsData = async(themeID, colors) => {
  const { setEditedData, getEditedData, androidToChrome: a2c } = await import('./common')
  const res = await window.electron.callMain('batchUpdateProperty', {
    themeID,
    itemDataArr: colors[0]
  })
  if (res.code !== 9999) {
    let items = {}
    const res2 = await getEditedData(themeID)
    if (res2.code === 0) {
      items = { ...items, ...res2.data.items }
    }
    const result = { ...res.data.items }
    for (const i in result) {
      result[i].content = a2c(result[i].content)
    }
    items = { ...items, ...result }
    setEditedData(themeID, items)
    return { code: res.code, message: 'SUCCESS', data: { items: res.data.items } }
  }
  return res
}

/**
 * 获取最近使用的颜色
 */
export const getRecentColors = async (themeID) => {
  const colors = await get('recent_colors')
  if (colors) {
    return {
      code: 0,
      message: 'SUCCESS',
      data: {
        colors: (colors[themeID] || []).map((color) => hexToRgba(androidToChrome(color)))
      }
    }
  } else {
    const res = await window.electron.callMain('getRecentColors', {})
    if (res.code !== 0) {
      return { code: 0, message: 'SUCCESS', data: { colors: [] } }
    } else {
      const colors = res.data.colors
      if (colors) {
        return {
          code: 0,
          message: 'SUCCESS',
          data: {
            colors: (colors[themeID] || []).map((color) => hexToRgba(androidToChrome(color)))
          }
        }
      } else {
        return { code: 0, message: 'SUCCESS', data: { colors: [] } }
      }
    }
  }
}

/**
 * 设置最近使用的颜色
 */
export const setRecentColors = async(themeID, colors) => {
  const formattedColors = colors.map(color => chromeToAndroid(`#${rgba2hex(color)}`))
  const recent_colors = (await get('recent_colors')) || {}
  recent_colors[themeID] = formattedColors
  set('recent_colors', recent_colors)
  window.electron.callMain('setRecentColors', { colors: recent_colors })
  const theme = getThemeByID(themeID)
  stats.setCustomColors({
    moduleid: window.currentMenu,
    ruleversion: theme.osVersion
  })
  return { code: 0, message: 'SUCCESS', data: null }
}

