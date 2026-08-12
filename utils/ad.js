// utils/ad.js —— 广告位封装(激励视频 + 插屏)
// 激励视频:看完(isEnded=true)才算解锁;插屏:show 失败会自动 load 再 show

let _rewarded = null   // 激励视频单例(同一 adUnitId 复用,微信推荐做法)
let _interstitial = null

// 展示激励视频 -> Promise<boolean>(true=看完整)
function showRewarded(adUnitId) {
  return new Promise((resolve, reject) => {
    if (!adUnitId) { reject(new Error('未配置激励视频广告位ID')); return }
    if (!_rewarded) {
      _rewarded = wx.createRewardedVideoAd({ adUnitId })
      _rewarded.onError(err => console.warn('激励视频错误', err))
    }
    const onClose = (res) => {
      _rewarded.offClose(onClose)
      resolve(!!(res && res.isEnded))
    }
    _rewarded.onClose(onClose)
    _rewarded.show().catch(() => {
      // 未准备好,先 load 再 show
      _rewarded.load().then(() => _rewarded.show()).catch(err => {
        _rewarded.offClose(onClose)
        reject(err)
      })
    })
  })
}

// 展示插屏 -> Promise<void>
function showInterstitial(adUnitId) {
  return new Promise((resolve, reject) => {
    if (!adUnitId) { reject(new Error('未配置插屏广告位ID')); return }
    try {
      if (!_interstitial || _interstitial._adUnitId !== adUnitId) {
        _interstitial = wx.createInterstitialAd({ adUnitId })
        _interstitial._adUnitId = adUnitId
        _interstitial.onError(err => console.warn('插屏错误', err))
      }
      _interstitial.show().then(resolve).catch(() => {
        _interstitial.load().then(() => _interstitial.show()).then(resolve).catch(reject)
      })
    } catch (e) { reject(e) }
  })
}

module.exports = { showRewarded, showInterstitial }
