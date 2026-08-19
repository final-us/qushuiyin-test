function ensurePrivacyAuthorization() {
  if (typeof wx.requirePrivacyAuthorize !== 'function') return Promise.resolve(true)
  return new Promise(resolve => {
    wx.requirePrivacyAuthorize({
      success: () => resolve(true),
      fail: () => resolve(false),
    })
  })
}

function showPrivacyDenied() {
  wx.showModal({
    title: '需要隐私授权',
    content: '请先阅读并同意隐私保护指引，才能读取剪贴板或保存到相册。',
    confirmText: '查看说明',
    success: res => {
      if (res.confirm) wx.navigateTo({ url: '/pages/privacy/privacy' })
    },
  })
}

module.exports = {
  ensurePrivacyAuthorization,
  showPrivacyDenied,
}
