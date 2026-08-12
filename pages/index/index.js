// pages/index/index.js —— 首页:输入链接 → 云函数解析 → 结果页
const app = getApp()
const config = require('../../utils/config')

Page({
  data: {
    inputUrl: '',
    parsing: false,
    history: [],
    showBanner: true,
    bannerAdId: config.adUnitIds.banner,
  },

  onLoad() {
    wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] })
    this.recordUV()
    this.loadHistory()
  },

  onInput(e) {
    this.setData({ inputUrl: e.detail.value })
  },

  onParse() {
    const url = (this.data.inputUrl || '').trim()
    if (!url) {
      wx.showToast({ title: '请粘贴链接', icon: 'none' })
      return
    }
    this.setData({ parsing: true })
    wx.cloud.callFunction({
      name: 'parseUrl',
      data: { url },
    })
      .then(r => {
        const res = r.result || {}
        if (res.code !== 0 || !res.data) {
          wx.showToast({ title: res.msg || '解析失败', icon: 'none' })
          return
        }
        app.globalData.parseResult = res.data
        if (res.demo) {
          wx.showToast({ title: '演示数据·解析源待配置', icon: 'none', duration: 2000 })
        }
        this.addHistory(res.data)
        wx.navigateTo({ url: '/pages/result/result' })
      })
      .catch(err => {
        console.error(err)
        wx.showToast({ title: '网络错误,请重试', icon: 'none' })
      })
      .finally(() => this.setData({ parsing: false }))
  },

  // 自有运营统计(微信流量主 UV 由微信官方统计,与这里无关)
  recordUV() {
    wx.cloud.callFunction({ name: 'recordLog', data: { action: 'visit' } }).catch(() => {})
  },

  loadHistory() {
    this.setData({ history: wx.getStorageSync('history') || [] })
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
      title: '超好用的去水印工具,支持抖音/快手/小红书',
      path: '/pages/index/index',
    }
  },

  onShareTimeline() {
    return {
      title: '超好用的去水印工具,支持抖音/快手/小红书',
    }
  },

  fmt(ts) {
    const d = new Date(ts)
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0')
  },
})
