/**
 * 主题编辑器 - 主题 CRUD 模块
 */
import { del } from 'idb-keyval'
import { getThemesDataSync, getThemeByID, removeThemeByID, clearThemesDataCache } from './common'
import { deviceTypeMap } from './constants'
import { get, set } from 'idb-keyval'

/**
 * 根据themeID查询主题数据
 */
export const getThemeDataByIDSync = (themeID) => {
  const theme = getThemeByID(themeID)
  if (!theme) {
    return { code: 9999, message: `没有查到${themeID}的数据`, data: null }
  } else {
    let dataForEachVersion = theme['dataForEachVersion']
    if (!dataForEachVersion || dataForEachVersion === null || (Array.isArray(dataForEachVersion) && dataForEachVersion.length === 0)) {
      dataForEachVersion = [{
        osVersion: theme['osVersion'] || theme['os_version'],
        themeVersion: theme['themeVersion'] || '1',
        description: theme['description'] || ''
      }]
    }
    return {
      code: 0, message: 'SUCCESS',
      data: {
        name: theme['name'],
        author: theme['author'],
        osVersion: theme['osVersion'] || theme['os_version'],
        themeVersion: theme['themeVersion'] || '1',
        description: theme['description'] || '',
        deviceType: theme['deviceType'] || 'global',
        dataForEachVersion
      }
    }
  }
}

/**
 * 根据版本号，类型，主题名称搜索主题
 */
export const getThemesSync = ({ os_version = '', type = '', name = '' }) => {
  const themes = getThemesDataSync()
  if (!themes) {
    return { code: 9999, message: '主题数据损坏', data: null }
  } else {
    let res = Object.values(themes)
    if (os_version || type) {
      res = res.filter(theme => {
        const rowOs = theme.osVersion ?? theme.os_version
        if (os_version && !type) return parseInt(String(rowOs), 10) === parseInt(String(os_version), 10)
        else if (!os_version && type) return theme.deviceType === type
        else return parseInt(String(rowOs), 10) === parseInt(String(os_version), 10) && theme.deviceType === type
      })
    }
    if (name) {
      res = res.filter(theme => String(theme.name ?? '').indexOf(name) > -1)
    }
    if (res.length) {
      return { code: 0, message: 'SUCCESS', data: { themes: res } }
    } else {
      return { code: 9999, message: '没有符合条件的主题', data: null }
    }
  }
}

/**
 * 修改指定主题的数据
 */
export const setThemeDataByID = async({ themeID, name, author, dataForEachVersion }) => {
  if (!themeID || !name || !author) {
    return { code: 9999, message: 'themeID, name, author 为必传参数', data: null }
  }
  if (!Array.isArray(dataForEachVersion) || dataForEachVersion.length < 1) {
    return { code: 9999, message: 'dataForEachVersion 必须是数组且长度不得小于1', data: null }
  }
  for (const item of dataForEachVersion) {
    if (typeof item.osVersion === 'undefined' || typeof item.themeVersion === 'undefined' || typeof item.description === 'undefined') {
      return { code: 9999, message: 'dataForEachVersion 中每个元素必须包含 osVersion, themeVersion, description', data: null }
    }
  }

  const res = await window.electron.callMain('setThemeDataByID', { themeID, name, author, dataForEachVersion })
  if (res.code !== 0) return res

  const themes = getThemesDataSync()
  if (!themes) return { code: 9999, message: '主题数据损坏', data: null }

  const theme = themes[themeID]
  if (!theme) return { code: 9999, message: `主题${themeID}不存在`, data: null }

  const existingDataForEachVersion = theme.dataForEachVersion || []
  const mergedDataForEachVersion = [...existingDataForEachVersion]

  for (const incomingVersion of dataForEachVersion) {
    const existingIndex = mergedDataForEachVersion.findIndex(
      (v) => parseInt(v.osVersion) === parseInt(String(incomingVersion.osVersion))
    )
    if (existingIndex >= 0) {
      mergedDataForEachVersion[existingIndex] = { ...mergedDataForEachVersion[existingIndex], ...incomingVersion }
    } else {
      mergedDataForEachVersion.push(incomingVersion)
    }
  }

  const currentOsVersion = parseInt(theme.osVersion || 0)
  const currentVersionData = mergedDataForEachVersion.find((v) => parseInt(v.osVersion) === currentOsVersion)
  themes[themeID] = {
    ...themes[themeID],
    name, author,
    themeVersion: currentVersionData ? currentVersionData.themeVersion : null,
    description: currentVersionData ? currentVersionData.description : null,
    dataForEachVersion: mergedDataForEachVersion
  }
  window.localStorage.setItem('themes', JSON.stringify(themes))
  return { code: 0, message: 'SUCCESS', data: null }
}

/**
 * 删除主题
 */
export const deleteThemeByID = async (themeID) => {
  const res = await window.electron.callMain('deleteThemeByID', { themeID })
  if (res.code === 0) {
    return Promise.all([del(`edited_${themeID}`), del(`items_${themeID}`), removeThemeByID(themeID)]).then(() => {
      return { code: 0, message: 'SUCCESS', data: null }
    })
  } else {
    return res
  }
}

/**
 * 获取可用的主题版本
 */
export const getCreateValidVersionsSync = () => {
  const res = JSON.parse(window.localStorage.getItem('createVersions') || '[]')
  return { code: 0, message: 'SUCCESS', data: { versions: res } }
}

/**
 * 获取当前有效的版本数据，用于导出主题时生成版本选项
 */
export const getOutputValidVersionsSync = (themeID) => {
  const theme = getThemeByID(themeID)
  if (!theme) return { code: 9999, message: `主题${themeID}数据损坏`, data: null }

  const osVersion = parseInt(theme.osVersion || 0)
  if (osVersion === 6) {
    return { code: 0, message: 'SUCCESS', data: { versions: [] } }
  } else {
    const res = JSON.parse(window.localStorage.getItem('outputVersions') || '[]')
    return { code: 0, message: 'SUCCESS', data: { versions: res } }
  }
}

/**
 * 复制主题
 */
export const copyTheme = async (themeID) => {
  const theme = getThemeByID(themeID)
  if (theme) {
    const res = await window.electron.callMain('copyTheme', { themeID })
    if (res.code === 0) {
      let themes = window.localStorage.getItem('themes') ? JSON.parse(window.localStorage.getItem('themes')) : null
      if (!themes) themes = {}
      const t = res.data.data
      themes[res.data.themeID] = {
        id: res.data.themeID, autoGenerate: t.autoGenerate, actived: false,
        author: t.author, description: t.description, name: t.name, opened: false,
        osVersion: t.os_version, deviceType: deviceTypeMap[t.type] || 'desktop',
        themeVersion: '1', itemExistsCount: t.itemExistsCount, itemNeedCount: t.itemNeedCount,
        itemNeedExistsCount: t.itemNeedExistsCount, itemTotalCount: t.itemTotalCount,
        thumbnail: t.thumbnail || '', update_time: t.update_time, createdByEditor: t.createdByEditor || false
      }
      window.localStorage.setItem('themes', JSON.stringify(themes))
      clearThemesDataCache()
      const edited = await get(`edited_${themeID}`)
      set(`edited_${res.data.themeID}`, edited)
    }
    return res
  } else {
    return { code: 9999, message: `主题${themeID}数据损坏`, data: null }
  }
}

