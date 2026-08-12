// utils/config.js —— 上线前必须修改的配置
//
// 1) cloudEnv:在微信开发者工具「云开发」面板里看你的云环境ID,复制填这里
// 2) adUnitIds:开通「流量主」后,在 mp.weixin.qq.com → 流量主 → 广告位管理 创建广告位,把ID填这里
// 3) debugNoAd:true=跳过广告直接解锁(开发调试用);上线前务必改成 false

module.exports = {
  cloudEnv: 'cloud1-d4gyo5pzyb52f1bca',

  adUnitIds: {
    rewarded: '',     // 激励视频(下载前解锁)—— 收入核心,占60-70%
    interstitial: '',  // 插屏(返回时偶发触发)
    banner: '',        // Banner(首页/结果页底部)
  },

  // 调试模式:上线前改 false
  debugNoAd: true,
}
