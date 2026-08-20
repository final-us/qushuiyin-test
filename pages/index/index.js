// pages/index/index.js —— 首页:输入链接 → 云函数解析 → 结果页
const app = getApp()
const config = require('../../utils/config')
const ad = require('../../utils/ad')
const access = require('../../utils/access')
const analytics = require('../../utils/analytics')
const privacy = require('../../utils/privacy')

Page({
  data: {
    inputUrl: '',
    parsing: false,
    adLoading: false,
    accessActive: false,
    accessText: '尚未解锁',
    history: [],
    showBanner: true,
    bannerAdId: config.adUnitIds.banner,
  },

  onLoad() {
    wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
    this.loadHistory()
    this.refreshAccess()
  },

  onShow() {
    this.refreshAccess()
    if (app.globalData.resetParserInput) {
      app.globalData.resetParserInput = false
      this.setData({ inputUrl: '' })
      wx.pageScrollTo({ scrollTop: 0, duration: 200 })
    }
    this.showPendingInterstitial()
    clearInterval(this.accessTimer)
    this.accessTimer = setInterval(() => this.refreshAccess(), 60 * 1000)
  },

  onHide() {
    clearInterval(this.accessTimer)
    clearTimeout(this.interstitialTimer)
  },

  onUnload() {
    clearInterval(this.accessTimer)
    clearTimeout(this.interstitialTimer)
  },

  showPendingInterstitial() {
    if (!app.globalData.pendingInterstitial) return
    app.globalData.pendingInterstitial = false
    if (!config.adUnitIds.interstitial) return
    clearTimeout(this.interstitialTimer)
    this.interstitialTimer = setTimeout(() => {
      analytics.report('interstitial_request', {})
      ad.showInterstitial(config.adUnitIds.interstitial).catch(() => {})
    }, config.interstitial.delayMs)
  },

  onInput(e) {
    this.setData({ inputUrl: e.detail.value })
  },

  async onPaste() {
    const authorized = await privacy.ensurePrivacyAuthorization()
    if (!authorized) {
      privacy.showPrivacyDenied()
      return
    }
    wx.getClipboardData({
      success: res => {
        const value = String(res.data || '').trim()
        if (!value) {
          wx.showToast({ title: '剪贴板中没有内容', icon: 'none' })
          return
        }
        this.setData({ inputUrl: value.slice(0, 2000) })
      },
      fail: () => wx.showToast({ title: '无法读取剪贴板，请手动粘贴', icon: 'none' }),
    })
  },

  async onParse() {
    if (this.data.parsing || this.data.adLoading) return
    const url = (this.data.inputUrl || '').trim()
    if (!url) {
      wx.showToast({ title: '请粘贴链接', icon: 'none' })
      return
    }
    if (url.length > 2000) {
      wx.showToast({ title: '链接内容过长', icon: 'none' })
      return
    }
    if (!access.hasAccess()) {
      const granted = await this.unlockSixHours()
      if (!granted) return
    }
    this.parseUrl(url)
  },

  async unlockSixHours() {
    if (config.access.debugGrantWithoutAd) {
      const until = access.grantAccess()
      this.refreshAccess(until)
      analytics.report('access_granted', { source: 'debug' })
      wx.showToast({ title: '调试模式：已解锁6小时', icon: 'none' })
      return true
    }
    if (!config.adUnitIds.rewarded) {
      wx.showToast({ title: '激励视频广告位尚未配置', icon: 'none' })
      return false
    }
    this.setData({ adLoading: true })
    try {
      const ended = await ad.showRewarded(config.adUnitIds.rewarded)
      if (!ended) {
        wx.showToast({ title: '需看完广告才能解锁', icon: 'none' })
        return false
      }
      const until = access.grantAccess()
      this.refreshAccess(until)
      analytics.report('access_granted', { source: 'rewarded_ad' })
      wx.showToast({ title: '已解锁6小时', icon: 'success' })
      return true
    } catch (e) {
      wx.showToast({ title: '广告暂不可用，请稍后再试', icon: 'none' })
      return false
    } finally {
      this.setData({ adLoading: false })
    }
  },

  parseUrl(url) {
    this.setData({ parsing: true })
    wx.cloud.callFunction({
      name: 'parseUrl',
      data: { url },
    })
      .then(r => {
        const res = r.result || {}
        if (res.code !== 0 || !res.data) {
          analytics.report('parse_failed', { reason: String(res.code || -1) })
          wx.showToast({ title: res.msg || '解析失败', icon: 'none' })
          return
        }
        return this.prepareCloudMedia(res.data).then(data => {
          app.globalData.parseResult = data
          analytics.report('parse_success', { platform: this.platformFromSource(data.source) })
          this.addHistory(data)
          wx.navigateTo({ url: '/pages/result/result' })
        })
      })
      .catch(err => {
        console.error(err)
        analytics.report('parse_failed', { reason: 'network' })
        const message = String(err && err.message || '')
        wx.showToast({
          title: /媒体|临时/.test(message) ? message.slice(0, 30) : '网络错误,请重试',
          icon: 'none',
        })
      })
      .finally(() => this.setData({ parsing: false }))
  },

  prepareCloudMedia(data) {
    if (!data || !data.cacheTicketId) return Promise.reject(new Error('缺少临时媒体任务'))
    const originalUrl = data.url || ''
    const originalImages = Array.isArray(data.images) ? data.images.slice() : []
    return wx.cloud.callFunction({
      name: 'mediaCache',
      data: { action: 'prepare', ticketId: data.cacheTicketId },
    }).then(response => {
      const result = response.result || {}
      const cache = result.data || {}
      const files = Array.isArray(cache.files) ? cache.files : []
      if (result.code !== 0 || !files.length) {
        throw new Error(result.msg || '媒体准备失败')
      }
      const prepared = Object.assign({}, data, {
        originalUrl,
        originalImages,
        cloudFileIds: files.map(item => item.fileID),
        cacheExpiresAt: cache.expiresAt,
      })
      if (data.type === 'video') {
        prepared.url = files[0].tempFileURL
        prepared.images = []
      } else {
        prepared.url = ''
        prepared.images = files.map(item => item.tempFileURL)
        prepared.cover = prepared.images[0] || ''
      }
      return prepared
    }).catch(error => {
      analytics.report('media_cache_failed', {})
      throw new Error(String(error && error.message || '媒体准备失败，请稍后重试'))
    })
  },

  refreshAccess(until) {
    const accessUntil = until || access.getAccessUntil()
    this.setData({
      accessActive: accessUntil > Date.now(),
      accessText: access.formatRemaining(accessUntil),
    })
  },

  loadHistory() {
    this.setData({ history: wx.getStorageSync('history') || [] })
  },

  onClearHistory() {
    wx.showModal({
      title: '清除本机记录',
      content: '只会删除这台设备上的最近解析记录。',
      success: res => {
        if (!res.confirm) return
        wx.removeStorageSync('history')
        this.setData({ history: [] })
      },
    })
  },

  openPrivacy() {
    wx.navigateTo({ url: '/pages/privacy/privacy' })
  },

  addHistory(data) {
    let h = wx.getStorageSync('history') || []
    h.unshift({
      title: data.title || '已解析',
      data,
      ts: Date.now(),
      tsText: this.fmt(Date.now()),
    })
    h = h.slice(0, 20)
    wx.setStorageSync('history', h)
    this.setData({ history: h })
  },

  onHistoryTap(e) {
    const item = this.data.history[e.currentTarget.dataset.idx]
    if (!item || !item.data) return
    app.globalData.parseResult = item.data
    wx.navigateTo({ url: '/pages/result/result' })
  },

  onBannerError() {
    this.setData({ showBanner: false })
  },

  onShareAppMessage() {
    return {
      title: '视频图集解析工具，仅处理本人或已授权内容',
      path: '/pages/index/index',
    }
  },

  onShareTimeline() {
    return {
      title: '视频图集解析工具，仅处理本人或已授权内容',
    }
  },

  fmt(ts) {
    const d = new Date(ts)
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0')
  },

  platformFromSource(source) {
    const value = String(source || '')
    if (/douyin|iesdouyin/i.test(value)) return 'douyin'
    if (/kuaishou|chenzhongtech|gifshow/i.test(value)) return 'kuaishou'
    if (/xiaohongshu|xhslink|rednote/i.test(value)) return 'xiaohongshu'
    return 'unknown'
  },
})
