const test = require('node:test')
const assert = require('node:assert/strict')

test('保存成功后标记首页清空输入并自动返回', () => {
  const app = {
    globalData: {
      parseResult: { type: 'video' },
      resetParserInput: false,
      pendingInterstitial: false,
    },
  }
  let pageConfig
  let navigateBackCalled = false
  const originalSetTimeout = global.setTimeout

  global.getApp = () => app
  global.Page = config => { pageConfig = config }
  global.wx = {
    showToast() {},
    navigateBack() { navigateBackCalled = true },
    reLaunch() {},
  }
  global.setTimeout = callback => {
    callback()
    return 1
  }

  try {
    delete require.cache[require.resolve('../pages/result/result')]
    require('../pages/result/result')
    pageConfig.completeSaveAndReturn.call({}, '已保存到相册')

    assert.equal(navigateBackCalled, true)
    assert.equal(app.globalData.resetParserInput, true)
    assert.equal(app.globalData.pendingInterstitial, true)
    assert.equal(app.globalData.parseResult, null)
  } finally {
    global.setTimeout = originalSetTimeout
    delete global.getApp
    delete global.Page
    delete global.wx
  }
})

test('图集保存成功后停留在结果页并等待用户手动返回', () => {
  const app = {
    globalData: {
      resetParserInput: false,
      pendingInterstitial: false,
    },
  }
  let pageConfig
  let navigateBackCalled = false
  let toast

  global.getApp = () => app
  global.Page = config => { pageConfig = config }
  global.wx = {
    showLoading() {},
    hideLoading() {},
    showToast(options) { toast = options },
    navigateBack() { navigateBackCalled = true },
    downloadFile({ success }) {
      success({ statusCode: 200, tempFilePath: '/tmp/image.jpg' })
    },
    saveImageToPhotosAlbum({ success }) { success() },
  }

  try {
    delete require.cache[require.resolve('../pages/result/result')]
    require('../pages/result/result')
    const page = Object.assign({}, pageConfig, {
      data: { saving: true },
      setData(value) { this.data = Object.assign({}, this.data, value) },
    })
    page.saveImages(['https://img.example.com/one.jpg'])

    assert.equal(navigateBackCalled, false)
    assert.equal(app.globalData.resetParserInput, true)
    assert.equal(app.globalData.pendingInterstitial, true)
    assert.equal(toast.title, '已保存1张，失败0张')
  } finally {
    delete global.getApp
    delete global.Page
    delete global.wx
  }
})

test('复制原始链接时优先复制用户分享链接', () => {
  const app = { globalData: {} }
  let pageConfig
  let copied = ''
  global.getApp = () => app
  global.Page = config => { pageConfig = config }
  global.wx = {
    setClipboardData({ data }) { copied = data },
    showToast() {},
  }

  try {
    delete require.cache[require.resolve('../pages/result/result')]
    require('../pages/result/result')
    pageConfig.onCopy.call({
      data: {
        data: {
          source: 'https://v.douyin.com/user-share/',
          url: 'https://video-cdn.example.com/media.mp4',
        },
      },
    })
    assert.equal(copied, 'https://v.douyin.com/user-share/')
  } finally {
    delete global.getApp
    delete global.Page
    delete global.wx
  }
})
