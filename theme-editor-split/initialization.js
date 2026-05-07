/**
 * 主题编辑器 - 初始化模块
 */
import stats from '@/track'
import { getVersionList } from '@/api/sync'
import { setEditedData, androidToChrome } from './common'
import { baseOsVersion } from './constants'
import { callMainWhenAvailable } from './utils'
import { genItemDefaultValue } from './item-data'
import { genMenu } from './menu-data'

/**
 * 读取用户本地数据，包括：用户本地的主题列表，本地记录的已编辑数据
 * 此方法需要在整个应用初始化时调用
 */
export const initializeUserData = async() => {
  const res = await callMainWhenAvailable('initializeUserData', null)
  if (res.code === 0) {
    if (res.data.themes) {
      window.localStorage.setItem('themes', JSON.stringify(res.data.themes))
    }
    if (Array.isArray(res.data.editedData) && res.data.editedData.length) {
      const editedData = {}
      const Fns = []
      for (let i = 0; i < res.data.editedData.length; i++) {
        const themeID = res.data.editedData[i].themeID
        const items = { ...res.data.editedData[i].items }
        for (const x in items) {
          const obj = items[x]
          if ([2, 4].includes(parseInt(String(obj.item_type), 10)) || obj.item_type === 'color') {
            obj.content = androidToChrome(obj.content)
          }
        }
        editedData[themeID] = items
        Fns.push(setEditedData(themeID, items, true))
      }
      Promise.all(Fns).then(() => {
        return {
          code: 0, message: '主题数据初始化完成',
          data: { themes: res.data.themes, editedData }
        }
      })
    } else {
      return {
        code: 0, message: '没有已编辑数据',
        data: { themes: res.data.themes, editedData: null }
      }
    }
  } else {
    return { code: 9999, message: '初始化主题失败', data: null }
  }
}

/**
 * 初始化主题的业务数据
 */
export const initializeBusinessData = () => {
  return new Promise(resolve => {
    getVersionList({}).then(res => {
      if (res.code === 0) {
        const createVersions = []
        const validThemes = (res.data.result || [])
          .filter((x) => {
            const os_version = parseInt(String(x.os_version), 10)
            return os_version === 6 || os_version > 8000
          })
          .map((x) => parseInt(String(x.os_version ?? '0'), 10))
          .sort((a, b) => b - a)

        if (validThemes.length) {
          let hasGlobal = false
          const Fns = []
          for (let i = 0; i < validThemes.length; i++) {
            Fns.push(genItemDefaultValue(validThemes[i]))
            if (validThemes[i] === 6) {
              Fns.push(genMenu('desktop', validThemes[i]))
            } else {
              Fns.push(genMenu('global', validThemes[i]))
              if (!hasGlobal) {
                createVersions.push({
                  label: '全局主题',
                  value: validThemes[0] || baseOsVersion
                })
                hasGlobal = true
              }
            }
          }
          window.localStorage.setItem('versionList', JSON.stringify({
            versionList: (res.data.result || []).filter((x) => {
              const os_version = parseInt(String(x.os_version), 10)
              return os_version === 6 || os_version > 8000
            })
          }))
          window.localStorage.setItem('createVersions', JSON.stringify(createVersions))
          window.localStorage.setItem('outputVersions', JSON.stringify(
            validThemes.filter((x) => x > 6).map((x) => ({
              label: `OS ${x / 1000}`, value: x
            }))
          ))
          Promise.all(Fns).then(() => {
            stats.firstEnter()
            resolve({ code: 0, message: 'SUCCESS', data: null })
          })
        } else {
          const msg = ((res || {}).data || {}).message || '业务数据初始化失败'
          stats.failedUpdateCfgs({ code: 9999, message: msg })
          resolve({ code: 9999, message: msg, data: null })
        }
      } else {
        const msg = ((res || {}).data || {}).message || '业务数据初始化失败'
        stats.failedUpdateCfgs({ code: 9999, message: msg })
        resolve({ code: 9999, message: msg, data: null })
      }
    })
  })
}

