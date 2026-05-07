/**
 * 主题编辑器 - 主题操作模块
 * 包含编辑包、打开文件、自动裁切、预览等操作
 */
import stats from '@/track'
import { getEditedData, setEditedData, getThemeByID } from './common'
import { typeMap } from './constants'
import { callMainWhenAvailable } from './utils'

// 云真机预览占位实现（cloudPreview.ts 已移除）
export const getCloudDevice = async(_themeID, _clientID, _clientSecret) => ({
  code: 9999, message: '云真机预览已停用', data: null
})
export const previewOnCloudDevice = async(_themeID, _device, _token, _userID) => ({
  code: 9999, message: '云真机预览已停用', data: null
})
export const closeCloudDevice = async(_deviceId, _token) => ({
  code: 9999, message: '云真机预览已停用', data: null
})

/**
 * 调起锁屏编辑器
 */
export const editPackage = async(themeID = '', itemData) => {
  if (themeID) {
    const res = await window.electron.callMain('editPackage', { themeID, itemData })
    if (res.code === 0) {
      await window.electron.callMain('inactiveThemeByID', { themeID })
      const themes = JSON.parse(window.localStorage.getItem('themes') || '{}')
      if (themes[themeID]) {
        themes[themeID].actived = false
        window.localStorage.setItem('themes', JSON.stringify(themes))
      }
    }
    return res
  } else {
    return { code: 9999, message: '请输入themeID', data: null }
  }
}

/**
 * 打开本地文件
 */
export const openFile = async (dir) => {
  return window.electron.callMain('openFile', { dir })
}

/**
 * 关闭服务
 */
export const closeServer = async() => {
  return window.electron.callMain('closeServer', {})
}

/**
 * 壁纸自动裁切
 */
export const autoCrop = async(themeID, type = 'wallpaper') => {
  const res = await window.electron.callMain('autoCrop', {
    themeID, type: typeMap[type] || type
  })
  if (res.code !== 9999) {
    let items = {}
    const res2 = await getEditedData(themeID)
    if (res2.code === 0) {
      items = { ...items, ...res2.data.items }
    }
    items = { ...items, ...res.data.result }
    setEditedData(themeID, items)
    const result = {}
    for (const r in res.data.result) {
      result[r] = res.data.result[r].content
    }
    return { code: res.code, message: 'SUCCESS', data: { result } }
  }
  return res
}

/**
 * 打开默认图片
 */
export const openDefaultImage = async(itemData) => {
  const res = await window.electron.callMain('openDefaultImage', {
    itemData: JSON.parse(JSON.stringify(itemData))
  })
  stats.downloadDefaultPackage({
    moduleid: window.currentMenu,
    itemid: itemData.resourceName || ''
  })
  return res
}

/**
 * 打开本地图片
 */
export const openLocalImage = async(themeID, itemData, operationItems, osVersion) => {
  return callMainWhenAvailable('openLocalImage', {
    themeID,
    itemData: JSON.parse(JSON.stringify(itemData)),
    operationItems: JSON.parse(JSON.stringify(operationItems ?? {})),
    osVersion
  })
}

/**
 * 在主进程数据库中打开主题
 */
export const openTheme = async(theme_id) => {
  return callMainWhenAvailable('openThemePayload', { theme_id })
}

/**
 * 在主进程数据库中关闭主题
 */
export const closeTheme = async(theme_id) => {
  return callMainWhenAvailable('closeThemePayload', { theme_id })
}

/**
 * 在主进程数据库中激活主题
 */
export const activeTheme = async(theme_id, updated_time) => {
  return callMainWhenAvailable('activeThemePayload', { theme_id, updated_time })
}

/**
 * 在主进程数据库中取消激活主题
 */
export const inactiveTheme = async(theme_id) => {
  return callMainWhenAvailable('inactiveThemePayload', { theme_id })
}

/**
 * 从主进程获取 opened === true 的主题列表
 */
export const getOpenedThemes = async() => {
  const r = await callMainWhenAvailable('getOpenedThemesPayload', {})
  if (r && r.code === 9999 && r.data === undefined) return { ...r, data: [] }
  return r
}

/**
 * 从主进程获取 actived === true 的主题列表
 */
export const getActivedThemes = async() => {
  const r = await callMainWhenAvailable('getActivedThemesPayload', {})
  if (r && r.code === 9999 && r.data === undefined) return { ...r, data: [] }
  return r
}

/**
 * 下载并导入 Web 打包的主题到本地存储
 */
export const syncThemeFromWeb = async(payload) => {
  return callMainWhenAvailable('syncThemeFromWeb', payload)
}

