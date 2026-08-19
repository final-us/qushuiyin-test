const config = require('./config')

const STORAGE_KEY = 'parseAccessUntil'

function getAccessUntil() {
  const value = Number(wx.getStorageSync(STORAGE_KEY) || 0)
  if (!Number.isFinite(value) || value <= Date.now()) {
    if (value) wx.removeStorageSync(STORAGE_KEY)
    return 0
  }
  return value
}

function hasAccess() {
  return getAccessUntil() > Date.now()
}

function grantAccess() {
  const until = Date.now() + config.access.durationMs
  wx.setStorageSync(STORAGE_KEY, until)
  return until
}

function formatRemaining(until) {
  const remain = Math.max(0, Number(until || 0) - Date.now())
  if (!remain) return '尚未解锁'
  const totalMinutes = Math.ceil(remain / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours > 0 && minutes > 0) return `剩余 ${hours} 小时 ${minutes} 分钟`
  if (hours > 0) return `剩余 ${hours} 小时`
  return `剩余 ${minutes} 分钟`
}

module.exports = { getAccessUntil, hasAccess, grantAccess, formatRemaining }
