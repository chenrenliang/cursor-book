/**
 * 主题编辑器 - 菜单生成 & 数据聚合模块
 */
import stats from '@/track'
import { get, set } from 'idb-keyval'
import { getRoutes, getMenu } from '@/api/sync'
import { getEditedData, getThemeByID, getRandomInt } from './common'
import { oldOsVersionMap, editableTypeMap, uneditableTypeMap, markMap } from './constants'
import { perfMark, perfMeasure } from './utils'
import { genItemData, getItemDefaultValueByOsVersion } from './item-data'
import {
  getCodeIdMap, getRawModuleMap, getModuleMap,
  getItemMapByThemeID, getItemMapByOsVersion,
  findKeyInTE
} from './cross-version-mapping'
import {
  remoteItemCache, menuCache, menuIdbPrimed,
  clearMenuDataCache, takeThemeDesktopAllElementsPrefetchIfAny
} from './cache-manager'
import { applyMenuBilingualLabels, getMenuLocaleTag, setResourceElementBilingualLabel } from './menu-locale/resolve'

export { clearMenuDataCache }

// ===================== 菜单缓存 =====================
const remoteMenuCache = {}
const sourcesCache = {}

// ===================== 格式化菜单 =====================
const formatMenuData = (arr) => {
  for (let i = 0; i < arr.length; i++) {
    const obj = {
      label: arr[i].name || '', id: arr[i].id || '',
      mark: markMap[arr[i].mark] || arr[i].mark || '',
      scope: arr[i].scope || 0,
      totalRequiredElementNum: 0, totalOptionalElementNum: 0, totalElementNum: 0,
      editedRequiredElementNum: 0, editedOptionalElementNum: 0, editedItemsNum: 0,
      children: Array.isArray(arr[i].children) && arr[i].children.length ? formatMenuData(arr[i].children) : [],
      relatedGroups: []
    }
    arr[i] = obj
  }
  return arr
}

// ===================== 生成菜单原始数据 =====================
const genMenuData = async (osVersion) => {
  if (remoteMenuCache[osVersion]) {
    return { code: 0, message: 'SUCCESS', data: { list: remoteMenuCache[osVersion] } }
  }
  let menus = []
  if (oldOsVersionMap[osVersion]) {
    const res = await getRoutes({ theme_type: 1, rule_version: oldOsVersionMap[osVersion] })
    if (res.code === 0 && res.data && Array.isArray(res.data.result)) {
      menus = res.data.result
    } else {
      return { code: 9999, message: `${osVersion}下没有菜单数据`, data: null }
    }
  } else {
    const res = await getMenu({ type: 1 })
    if (res.code === 0 && res.data && Array.isArray(res.data.result)) {
      menus = res.data.result
    } else {
      return { code: 9999, message: `${osVersion}下没有菜单数据`, data: null }
    }
  }
  formatMenuData(menus)
  window.electron.callMain('setMark', { osVersion, menu: menus })
  remoteMenuCache[osVersion] = menus
  return { code: 0, message: 'SUCCESS', data: { list: menus } }
}

// ===================== 生成菜单整合数据 =====================
/**
 * 生成菜单整合数据（需要在应用初始化调用）
 */
export const genMenu = (osVersion, realOsVersion) => {
  perfMark('genMenu:start')

  return Promise.all([
    genMenuData(realOsVersion),
    genItemData(osVersion, realOsVersion),
    getItemMapByOsVersion(realOsVersion)
  ]).then(res => {
    if (res[0].code === 0 && res[1].code === 0) {
      const menuData = res[0].data.list.filter((menu) => menu.mark !== 'material')
      const menuLocaleTag = getMenuLocaleTag()
      applyMenuBilingualLabels(menuData, menuLocaleTag)

      const itemData = res[1].data.items
      const itemMap = res[2].data.itemMap
      const resourceNameMark = {}
      const sources = []

      const bindMarkToItem = (items, mark, name) => {
        if (!items || !Array.isArray(items)) return
        for (let i = 0; i < items.length; i++) {
          const el = items[i]
          if (!el) continue
          let key = el.resourceName || el.propertyName || ''
          if (itemMap[el.resourceName]) key = itemMap[el.resourceName]
          if (itemMap[el.propertyName]) key = itemMap[el.propertyName]
          if (key) {
            setResourceElementBilingualLabel(el, key, menuLocaleTag)
            resourceNameMark[key] = mark
            sources.push({
              name: el.label || '', resourceName: key,
              id: el.id || '99999', pathName: name || '',
              relatedLeafMenuMark: mark
            })
          }
        }
      }

      const mergeData = (arr, parent_name = '') => {
        for (let i = 0; i < arr.length; i++) {
          if (arr[i].mark === 'material') continue
          arr[i].totalRequiredElementNum = 0
          arr[i].totalOptionalElementNum = 0
          arr[i].totalElementNum = 0
          if (arr[i].children.length) {
            arr[i].children = mergeData(arr[i].children, arr[i].label)
            arr[i].children.forEach((x) => {
              arr[i].totalRequiredElementNum += x.totalRequiredElementNum
              arr[i].totalOptionalElementNum += x.totalOptionalElementNum
              arr[i].totalElementNum += x.totalElementNum
            })
          } else {
            const name = (parent_name && `${parent_name}-`) + arr[i].label
            if (osVersion === 'global') {
              if (arr[i].mark && itemData[arr[i].mark]) {
                let unstable_supportUploadZipBlock = false
                arr[i].relatedGroups = itemData[arr[i].mark]
                arr[i].relatedGroups.forEach((x) => {
                  x.id = getRandomInt(9)
                  arr[i].totalRequiredElementNum += x.totalRequiredElementNum
                  arr[i].totalOptionalElementNum += x.totalOptionalElementNum
                  arr[i].totalElementNum += x.totalElementNum
                  if (x.imageNum > 1) unstable_supportUploadZipBlock = true
                  bindMarkToItem(x.elements, arr[i].mark, name)
                })
                arr[i]['unstable_supportUploadZipBlock'] = unstable_supportUploadZipBlock
              }
            } else {
              if (arr[i].id && itemData[arr[i].id]) {
                let unstable_supportUploadZipBlock = false
                arr[i].relatedGroups = itemData[arr[i].id]
                if (['static_wallpaper', 'static_lockscreen'].includes(arr[i].mark)) {
                  arr[i].relatedGroups.map((g) => {
                    if (g.elementType === 'image') {
                      g.elements = [g.elements[0]]
                      g.totalElementNum = 1
                      g.totalRequiredElementNum = 1
                    }
                    return g
                  })
                }
                arr[i].relatedGroups.forEach((x) => {
                  x.id = getRandomInt(9)
                  arr[i].totalRequiredElementNum += x.totalRequiredElementNum
                  arr[i].totalOptionalElementNum += x.totalOptionalElementNum
                  arr[i].totalElementNum += x.totalElementNum
                  if (x.imageNum > 1) unstable_supportUploadZipBlock = true
                  bindMarkToItem(x.elements, arr[i].mark, name)
                })
                arr[i]['unstable_supportUploadZipBlock'] = unstable_supportUploadZipBlock
              }
            }
          }
        }
        return arr
      }
      mergeData(menuData)

      window.localStorage.setItem(`menus_${osVersion}_${menuLocaleTag}`, JSON.stringify(menuData))

      const osKey = String(realOsVersion)
      menuIdbPrimed.itemsMarkByOs[osKey] = resourceNameMark
      menuIdbPrimed.sourcesByOs[osKey] = sources

      // 将数据写入 IndexedDB（尽量避开主流程热点路径）
      const runPersist = () => {
        void Promise.all([
          set(`items_mark_${realOsVersion}`, resourceNameMark),
          set(`sources_${realOsVersion}`, sources)
        ]).catch(err => console.error('[Theme] genMenu IndexedDB persist failed', err))
      }

      if (typeof requestIdleCallback !== 'undefined') {
        requestIdleCallback(() => runPersist(), { timeout: 5000 })
      } else {
        setTimeout(runPersist, 0)
      }

      perfMark('genMenu:end')
      perfMeasure('genMenu', 'genMenu:start', 'genMenu:end')

      return Promise.resolve({ code: 0, message: 'SUCCESS', data: { list: menuData } })
    } else {
      return { code: 9999, message: `生成菜单整合数据失败，${res[0].message}，${res[1].message}`, data: null }
    }
  })
}

// ===================== 同步获取菜单 =====================
export const getMenuSync = (themeID) => {
  let menus = null
  const theme = getThemeByID(themeID)
  if (theme) {
    const osVersion = theme.osVersion || ''
    if (osVersion) {
      const ver = 'global'
      const menuLsKey = `${ver}_${getMenuLocaleTag()}`
      if (menuCache[menuLsKey]) {
        menus = menuCache[menuLsKey]
      } else {
        let raw = window.localStorage.getItem(`menus_${menuLsKey}`)
        if (!raw) raw = window.localStorage.getItem(`menus_${ver}`)
        if (raw) {
          menuCache[menuLsKey] = JSON.parse(raw)
          menus = JSON.parse(raw)
        }
      }
      if (parseInt(osVersion) === 6) {
        if (menus.filter((item) => item.scope === 1).length < 1) {
          menus = menus.filter((item) => ['desktop', 'icon', 'lockscreen'].includes(item.mark))
        } else {
          menus = menus.filter((item) => item.scope === 1)
        }
      }
      return { code: 0, message: 'SUCCESS', data: { list: menus, osVersion } }
    } else {
      return { code: 9999, message: `主题${themeID}数据缺失`, data: null }
    }
  } else {
    return { code: 9999, message: `主题${themeID}不存在`, data: null }
  }
}

// ===================== 获取带编辑状态的菜单数据 =====================
export const getMenuData = async(themeID, overrideOsVersion = null) => {
  perfMark('getMenuData:start')
  const theme = getThemeByID(themeID)
  if (!theme) return { code: 9999, message: `主题${themeID}不存在`, data: null }

  const realOsVersion = overrideOsVersion !== null ? overrideOsVersion : (theme.osVersion || '')
  const osVersion = parseInt(String(realOsVersion)) === 6 ? 'desktop' : 'global'
  const menuCacheKey = `${osVersion}_${realOsVersion}_${getMenuLocaleTag()}`
  let menus = null

  // 并行获取数据
  const parallelDataFetchPromise = Promise.all([
    getEditedData(themeID),
    getModuleMap(themeID),
    getItemMapByThemeID(themeID),
    getItemDefaultValueByOsVersion(realOsVersion),
    getCodeIdMap(),
    getRawModuleMap()
  ])

  if (menuCache[menuCacheKey]) {
    menus = menuCache[menuCacheKey]
  } else {
    const genMenuResult = await genMenu(osVersion, realOsVersion)
    if (genMenuResult.code !== 0) return genMenuResult
    menus = genMenuResult.data.list
    menuCache[menuCacheKey] = menus
  }

  const [editedDataRes, moduleMapRes, itemMapRes, defaultValuesRes, codeIdMap, rawModuleMap] =
    await parallelDataFetchPromise

  // 深拷贝
  const menusCopy = typeof structuredClone !== 'undefined'
    ? structuredClone(menus)
    : JSON.parse(JSON.stringify(menus))

  return Promise.resolve([
    { code: 0, message: 'SUCCESS', data: { list: menusCopy } },
    editedDataRes, moduleMapRes, itemMapRes, defaultValuesRes, codeIdMap, rawModuleMap
  ]).then(res => {
    if (res[0].code !== 0) return res[0]

    const menus = res[0].data.list
    if (!menus.length) return { code: 9999, message: `主题${themeID}没有菜单数据`, data: null }

    if (res[1].code !== 0) return res[0]
    if (res[1].data && !res[1].data.items) return res[0]

    const moduleMap = res[2].data.moduleMap
    const itemMap = res[3].data.itemMap
    const editedItems = res[1].data.items
    const defaultValues = res[4].code === 0 && res[4].data ? res[4].data.defaultValues : {}
    const codeIdMapData = res[5] || {}
    const operationItems = {}

    // 绑定已编辑数据
    const bindEditedData = (arr) => {
      for (let i = 0; i < arr.length; i++) {
        const preservedTotal = arr[i].totalElementNum
        const preservedRequired = arr[i].totalRequiredElementNum
        const preservedOptional = arr[i].totalOptionalElementNum

        if (arr[i].children.length) {
          arr[i].children = bindEditedData(arr[i].children)
          arr[i].children.forEach((x) => {
            arr[i].editedRequiredElementNum += x.editedRequiredElementNum
            arr[i].editedOptionalElementNum += x.editedOptionalElementNum
          })
          arr[i].totalElementNum = preservedTotal
          arr[i].totalRequiredElementNum = preservedRequired
          arr[i].totalOptionalElementNum = preservedOptional
        } else {
          if (arr[i].relatedGroups.length) {
            for (let j = 0; j < arr[i].relatedGroups.length; j++) {
              const group = arr[i].relatedGroups[j]
              const gTotal = group.totalElementNum
              const gRequired = group.totalRequiredElementNum
              const gOptional = group.totalOptionalElementNum

              group.elements = (group.elements || [])
                .map((item) => {
                  if (item.id) {
                    const finalResourceName = item.resourceName || item.propertyName
                    const itemType = parseInt(item.itemType || 0)
                    const isImgVid = [1, 7, 17].includes(itemType)

                    // 默认值兜底
                    if (finalResourceName && defaultValues[finalResourceName] !== undefined) {
                      if (isImgVid && !item.defaultUrl) item.defaultUrl = defaultValues[finalResourceName]
                      else if (!isImgVid && item.defaultValue === undefined) item.defaultValue = defaultValues[finalResourceName]
                    }

                    item.mark = arr[i].mark
                    const keyInTE = findKeyInTE(themeID, item, codeIdMapData, moduleMap, editedItems)
                    if (keyInTE && editedItems[keyInTE] && editedItems[keyInTE].content) {
                      const editedValue = editedItems[keyInTE].content
                      item.isEdited = true
                      item.value = [1, 7, 17].includes(parseInt(item.itemType))
                        ? `${editedValue}?timestamp=${Date.now()}`
                        : editedValue
                      if (item.required) group.editedRequiredElementNum++
                      else group.editedOptionalElementNum++
                    }
                    operationItems[item.resourceName || item.propertyName] = {
                      resourcePath: item.resourcePath, required: item.required,
                      moduleName: item.moduleName, itemCode: item.itemCode
                    }
                  }
                  return item
                })
                .filter((item) => {
                  if (parseInt(item.itemType || 0) !== 7) return true
                  if (item.required) return true
                  return item.isEdited
                })

              group.totalElementNum = gTotal
              group.totalRequiredElementNum = gRequired
              group.totalOptionalElementNum = gOptional
            }
          }
          arr[i].relatedGroups.forEach((x) => {
            arr[i].editedRequiredElementNum += x.editedRequiredElementNum
            arr[i].editedOptionalElementNum += x.editedOptionalElementNum
          })
          arr[i].totalElementNum = preservedTotal
          arr[i].totalRequiredElementNum = preservedRequired
          arr[i].totalOptionalElementNum = preservedOptional
        }
      }
      return arr
    }
    bindEditedData(menus)
    window.operationItems = operationItems

    perfMark('getMenuData:end')
    perfMeasure('getMenuData', 'getMenuData:start', 'getMenuData:end')

    return { code: 0, message: 'SUCCESS', data: { list: menus } }
  })
}

// ===================== 资源搜索 =====================
const getSourcesByThemeID = async(themeID, realOsVersion = null) => {
  let targetOsVersion = realOsVersion
  if (!targetOsVersion) {
    const theme = getThemeByID(themeID)
    if (theme) targetOsVersion = theme.osVersion
    else return []
  }
  const cacheKey = String(targetOsVersion)
  const primedSources = menuIdbPrimed.sourcesByOs[cacheKey]
  if (Array.isArray(primedSources) && primedSources.length) {
    sourcesCache[cacheKey] = primedSources
    return primedSources
  }
  if (sourcesCache[cacheKey]) return sourcesCache[cacheKey]
  const items = await get(`sources_${targetOsVersion}`)
  if (Array.isArray(items) && items.length) {
    sourcesCache[cacheKey] = items
    return sourcesCache[cacheKey]
  }
  return []
}

export const searchItems = async(themeID, text, realOsVersion = null) => {
  if (text === '') return { code: 9999, message: '请输入资源名或规范命名', data: null }
  stats.goSelect()
  const items = await getSourcesByThemeID(themeID, realOsVersion)
  const arr = items.filter((i) => i.name.indexOf(text) > -1 || i.resourceName.indexOf(text) > -1)
  if (arr.length) return { code: 0, message: 'SUCCESS', data: { list: arr } }
  return { code: 9999, message: '未找到相关资源', data: null }
}

