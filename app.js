// app.js —— 小程序入口,初始化云开发
const config = require('./utils/config')

App({
  globalData: {
    parseResult: null, // 解析结果在页面间传递
    pendingInterstitial: false,
    resetParserInput: false,
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 及以上基础库以支持云开发')
      return
    }
    // 初始化云开发:env 填你的云环境ID(在 utils/config.js 里配置)
    wx.cloud.init({
      env: config.cloudEnv,
      traceUser: true,
    })
  },
})
