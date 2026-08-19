// pages/result/result.js —— 结果页：预览、保存和自愿分享
const app = getApp()
const config = require('../../utils/config')
const analytics = require('../../utils/analytics')
const privacy = require('../../utils/privacy')
const AUTO_RETURN_DELAY_MS = 500

Page({
  data: {
    data: null,
    saving: false,
    showBanner: true,
    bannerAdId: config.adUnitIds.banner,
  },

  onLoad() {
    const data = app.globalData.parseResult
    if (!data) {
      wx.reLaunch({ url: '/pages/index/index' })
      return
    }
    wx.showShareMenu({ menus: ['shareAppMessage'] })
    this.setData({ data })
  },

  onUnload() {
    clearTimeout(this.returnTimer)
    this.cleanupCloudMedia()
  },

  onShareAppMessage() {
    return {
      title: '视频图集解析工具，仅处理本人或已授权内容',
      path: '/pages/index/index',
    }
  },

  async onSave() {
    if (this.data.saving) return
    const data = this.data.data
    if (!data) return
    const authorized = await privacy.ensurePrivacyAuthorization()
    if (!authorized) {
      privacy.showPrivacyDenied()
      return
    }
    this.setData({ saving: true })
    if (data.type === 'video') {
      this.saveVideo(data.url, data.cloudFileIds && data.cloudFileIds[0], data.originalUrl)
    } else if (Array.isArray(data.images) && data.images.length) {
      this.saveImages(data.images, data.cloudFileIds, data.originalImages)
    } else {
      this.setData({ saving: false })
      wx.showToast({ title: '没有可保存的内容', icon: 'none' })
    }
  },

  saveVideo(url, fileID, fallbackUrl) {
    if (!fileID && !this.isHttpsUrl(url)) {
      this.setData({ saving: false })
      wx.showToast({ title: '视频地址无效或已过期', icon: 'none' })
      return
    }
    wx.showLoading({ title: '下载中…' })
    this.downloadMediaFile({
      fileID,
      url,
      fallbackUrl,
      success: res => {
        if (res.statusCode !== 200 || !res.tempFilePath) {
          wx.hideLoading()
          this.setData({ saving: false })
          wx.showToast({ title: '下载地址已失效', icon: 'none' })
          return
        }
        wx.saveVideoToPhotosAlbum({
          filePath: res.tempFilePath,
          success: () => {
            analytics.report('save_success', { type: 'video' })
            this.completeSaveAndReturn('已保存到相册')
          },
          fail: err => this.handleAlbumError(err),
          complete: () => {
            wx.hideLoading()
            this.setData({ saving: false })
          },
        })
      },
      fail: () => {
        wx.hideLoading()
        this.setData({ saving: false })
        wx.showToast({ title: '下载失败，请检查网络', icon: 'none' })
      },
    })
  },

  saveImages(inputUrls, inputFileIDs, fallbackUrls) {
    const urls = (Array.isArray(inputUrls) ? inputUrls : [])
      .map((url, index) => ({
        url,
        fileID: Array.isArray(inputFileIDs) ? inputFileIDs[index] : '',
        fallbackUrl: Array.isArray(fallbackUrls) ? fallbackUrls[index] : '',
      }))
      .filter(item => item.fileID || this.isHttpsUrl(item.url))
      .slice(0, 20)
    if (!urls.length) {
      this.setData({ saving: false })
      wx.showToast({ title: '图片地址无效或已过期', icon: 'none' })
      return
    }

    let index = 0
    let saved = 0
    let failed = 0
    wx.showLoading({ title: `0/${urls.length}` })

    const finish = () => {
      wx.hideLoading()
      this.setData({ saving: false })
      analytics.report('save_result', { type: 'images', saved, failed })
      const message = '已保存' + saved + '张，失败' + failed + '张'
      if (saved > 0) {
        app.globalData.resetParserInput = true
        app.globalData.pendingInterstitial = true
      }
      wx.showToast({
        title: message,
        icon: saved > 0 && failed === 0 ? 'success' : 'none',
        duration: 1800,
      })
    }

    const step = () => {
      if (index >= urls.length) {
        finish()
        return
      }
      this.downloadMediaFile({
        fileID: urls[index].fileID,
        url: urls[index].url,
        fallbackUrl: urls[index].fallbackUrl,
        success: res => {
          if (res.statusCode !== 200 || !res.tempFilePath) {
            failed++
            index++
            step()
            return
          }
          wx.saveImageToPhotosAlbum({
            filePath: res.tempFilePath,
            success: () => {
              saved++
              index++
              wx.showLoading({ title: `${index}/${urls.length}` })
              step()
            },
            fail: err => {
              if (this.isAlbumPermissionError(err)) {
                wx.hideLoading()
                this.setData({ saving: false })
                this.handleAlbumError(err)
                return
              }
              failed++
              index++
              step()
            },
          })
        },
        fail: () => {
          failed++
          index++
          step()
        },
      })
    }
    step()
  },

  onCopy() {
    const data = this.data.data || {}
    const value = data.source || data.url || (data.images && data.images[0]) || ''
    if (!value) {
      wx.showToast({ title: '没有可复制的链接', icon: 'none' })
      return
    }
    wx.setClipboardData({ data: value })
  },

  completeSaveAndReturn(message) {
    wx.showToast({ title: message, icon: 'success', duration: AUTO_RETURN_DELAY_MS })
    app.globalData.resetParserInput = true
    app.globalData.pendingInterstitial = true
    clearTimeout(this.returnTimer)
    this.returnTimer = setTimeout(() => {
      app.globalData.parseResult = null
      wx.navigateBack({
        delta: 1,
        fail: () => wx.reLaunch({ url: '/pages/index/index' }),
      })
    }, AUTO_RETURN_DELAY_MS)
  },

  downloadMediaFile(options) {
    const request = {
      success: options.success,
      fail: options.fail,
    }
    if (options.fileID && wx.cloud && typeof wx.cloud.downloadFile === 'function') {
      wx.cloud.downloadFile({ fileID: options.fileID }).then(options.success).catch(() => {
        if (this.isHttpsUrl(options.fallbackUrl)) {
          wx.downloadFile(Object.assign({ url: options.fallbackUrl }, request))
        } else {
          options.fail()
        }
      })
      return
    }
    wx.downloadFile(Object.assign({ url: options.url }, request))
  },

  cleanupCloudMedia() {
    if (this.cleanupRequested) return
    const data = this.data.data || {}
    if (!data.cacheTicketId || !wx.cloud) return
    this.cleanupRequested = true
    wx.cloud.callFunction({
      name: 'mediaCache',
      data: { action: 'delete', ticketId: data.cacheTicketId },
    }).catch(() => {
      // 定时清理函数会兜底删除最多保留 10 分钟的临时文件。
    })
  },

  previewImg(e) {
    wx.previewImage({
      urls: this.data.data.images,
      current: e.currentTarget.dataset.url,
    })
  },

  onBannerError() {
    this.setData({ showBanner: false })
  },

  isHttpsUrl(value) {
    return typeof value === 'string' && /^https:\/\//i.test(value)
  },

  isAlbumPermissionError(err) {
    const message = String((err && err.errMsg) || '')
    return /auth deny|authorize:fail|privacy permission/i.test(message)
  },

  handleAlbumError(err) {
    if (!this.isAlbumPermissionError(err)) {
      wx.showToast({ title: '保存失败，请稍后重试', icon: 'none' })
      return
    }
    wx.showModal({
      title: '需要相册权限',
      content: '请在设置中允许保存图片或视频到相册。',
      confirmText: '去设置',
      success: res => {
        if (res.confirm) wx.openSetting({})
      },
    })
  },
})
