// pages/result/result.js —— 结果页:预览 → 看广告/分享解锁 → 保存到相册
const app = getApp()
const config = require('../../utils/config')
const ad = require('../../utils/ad')

Page({
  data: {
    data: null,
    unlocked: false,
    adLoading: false,
    saving: false,
    showBanner: true,
    bannerAdId: config.adUnitIds.banner,
    // 分享解锁
    shareFreeLimit: config.share.freeUnlockPerDay,
    shareFreeUsed: 0,
    shareFreeRemain: 0,
    pendingShareUnlock: false,  // 标记:本次分享是否为了解锁
  },

  onLoad() {
    const data = app.globalData.parseResult
    if (!data) {
      wx.navigateBack()
      return
    }
    // 启用分享菜单(右上角胶囊菜单 + 分享到朋友圈)
    wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] })

    // 加载今日分享解锁次数
    this.loadShareCount()

    // 调试模式直接解锁;上线前 debugNoAd=false 则必须看广告或分享解锁
    this.setData({ data, unlocked: !!config.debugNoAd })
  },

  onShow() {
    // 分享解锁回调:用户从分享面板返回时触发
    if (this.data.pendingShareUnlock) {
      this.setData({ pendingShareUnlock: false })
      if (this.data.shareFreeRemain > 0) {
        const used = this.data.shareFreeUsed + 1
        this.setData({
          unlocked: true,
          shareFreeUsed: used,
          shareFreeRemain: this.data.shareFreeLimit - used,
        })
        this.saveShareCount(used)
        wx.showToast({ title: '分享成功!已解锁', icon: 'success' })
      } else {
        wx.showToast({ title: '今日分享解锁已用完,看广告解锁吧', icon: 'none' })
      }
      return
    }
    // 返回时偶发插屏(调试模式跳过,避免无广告位时报错)
    if (config.debugNoAd) return
    if (Math.random() < 0.4) {
      ad.showInterstitial(config.adUnitIds.interstitial).catch(() => {})
    }
  },

  // ========== 分享相关 ==========
  onShareAppMessage() {
    const d = this.data.data
    return {
      title: d && d.title ? d.title : '超好用的去水印工具,支持抖音/快手/小红书',
      path: '/pages/index/index',
      imageUrl: d && d.cover ? d.cover : '',
    }
  },

  onShareTimeline() {
    const d = this.data.data
    return {
      title: '超好用的去水印工具,支持抖音/快手/小红书',
      query: '',
      imageUrl: d && d.cover ? d.cover : '',
    }
  },

  // 分享到群解锁1次(按钮 open-type="share" 触发)
  onShareToUnlock() {
    if (this.data.shareFreeRemain <= 0) {
      wx.showToast({ title: '今日分享解锁已用完,看广告解锁吧', icon: 'none' })
      return
    }
    // 设置标记,onShow 回调里据此发放免费解锁
    this.setData({ pendingShareUnlock: true })
    // open-type="share" 会自动弹出分享面板
  },

  // 普通分享(不消耗解锁次数)
  onShareNormal() {
    this.setData({ pendingShareUnlock: false })
    // open-type="share" 会自动弹出分享面板
  },

  // 今日分享解锁计数(本地存储,按自然日重置)
  loadShareCount() {
    const today = this.todayStr()
    const stored = wx.getStorageSync('shareUnlock') || {}
    const used = stored.date === today ? (stored.count || 0) : 0
    this.setData({
      shareFreeUsed: used,
      shareFreeRemain: Math.max(0, this.data.shareFreeLimit - used),
    })
  },

  saveShareCount(count) {
    wx.setStorageSync('shareUnlock', { date: this.todayStr(), count })
  },

  todayStr() {
    const d = new Date()
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  },

  // ========== 广告解锁 ==========
  onUnlock() {
    if (config.debugNoAd) {
      this.setData({ unlocked: true })
      return
    }
    this.setData({ adLoading: true })
    ad.showRewarded(config.adUnitIds.rewarded)
      .then(ended => {
        if (ended) {
          this.setData({ unlocked: true })
          wx.showToast({ title: '已解锁', icon: 'success' })
        } else {
          wx.showToast({ title: '需看完广告才能解锁', icon: 'none' })
        }
      })
      .catch(() => wx.showToast({ title: '广告加载失败,稍后再试', icon: 'none' }))
      .finally(() => this.setData({ adLoading: false }))
  },

  // ========== 下载保存 ==========
  onSave() {
    const d = this.data.data
    if (!d) return
    this.setData({ saving: true })
    if (d.type === 'video') {
      this.saveVideo(d.url)
    } else if (d.images && d.images.length) {
      this.saveImages(d.images)
    } else {
      this.setData({ saving: false })
    }
  },

  saveVideo(url) {
    wx.showLoading({ title: '下载中…' })
    wx.downloadFile({
      url,
      success: res => {
        wx.saveVideoToPhotosAlbum({
          filePath: res.tempFilePath,
          success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
          fail: () => wx.showToast({ title: '保存失败,请授权相册', icon: 'none' }),
          complete: () => {
            wx.hideLoading()
            this.setData({ saving: false })
          },
        })
      },
      fail: () => {
        wx.hideLoading()
        this.setData({ saving: false })
        wx.showToast({ title: '下载失败', icon: 'none' })
      },
    })
  },

  saveImages(urls) {
    let i = 0
    const total = urls.length
    wx.showLoading({ title: '0/' + total })
    const step = () => {
      if (i >= total) {
        wx.hideLoading()
        this.setData({ saving: false })
        wx.showToast({ title: '已保存 ' + total + ' 张', icon: 'success' })
        return
      }
      wx.downloadFile({
        url: urls[i],
        success: res => {
          wx.saveImageToPhotosAlbum({
            filePath: res.tempFilePath,
            success: () => {
              i++
              wx.showLoading({ title: i + '/' + total })
              step()
            },
            fail: () => {
              wx.hideLoading()
              this.setData({ saving: false })
              wx.showToast({ title: '授权失败', icon: 'none' })
            },
          })
        },
        fail: () => {
          wx.hideLoading()
          this.setData({ saving: false })
          wx.showToast({ title: '下载失败', icon: 'none' })
        },
      })
    }
    step()
  },

  onCopy() {
    wx.setClipboardData({ data: this.data.data.url })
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
})
