const test = require('node:test')
const assert = require('node:assert/strict')

test('保存后返回首页只请求一次插屏', async () => {
  const app = { globalData: { pendingInterstitial: true } }
  let pageConfig
  let showCount = 0
  const originalSetTimeout = global.setTimeout
  const config = require('../utils/config')
  const originalAdUnitId = config.adUnitIds.interstitial

  global.getApp = () => app
  global.Page = value => { pageConfig = value }
  global.setTimeout = callback => { callback(); return 1 }
  global.wx = {
    reportEvent() {},
    createInterstitialAd() {
      return {
        onError() {},
        show() { showCount++; return Promise.resolve() },
        load() { return Promise.resolve() },
      }
    },
  }
  config.adUnitIds.interstitial = 'adunit-test'

  try {
    delete require.cache[require.resolve('../utils/ad')]
    delete require.cache[require.resolve('../pages/index/index')]
    require('../pages/index/index')
    pageConfig.showPendingInterstitial.call({})
    await Promise.resolve()

    assert.equal(app.globalData.pendingInterstitial, false)
    assert.equal(showCount, 1)
  } finally {
    config.adUnitIds.interstitial = originalAdUnitId
    global.setTimeout = originalSetTimeout
    delete global.getApp
    delete global.Page
    delete global.wx
  }
})
