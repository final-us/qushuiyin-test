// 使用微信后台自定义分析，不向自建数据库写入 OpenID、链接或媒体内容。
function report(eventName, data) {
  if (typeof wx.reportEvent !== 'function') return
  try {
    wx.reportEvent(eventName, data || {})
  } catch (e) {
    console.warn('[analytics] 上报失败', eventName)
  }
}

module.exports = { report }
