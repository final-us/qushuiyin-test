// utils/config.js —— 上线前必须修改的配置
//
// 1) cloudEnv:在微信开发者工具「云开发」面板里看你的云环境ID,复制填这里
// 2) adUnitIds:开通「流量主」后,在 mp.weixin.qq.com → 流量主 → 广告位管理 创建广告位,把ID填这里
// 3) access.debugGrantWithoutAd:true=无广告位时直接授予6小时权限;上线前务必改成 false

module.exports = {
  cloudEnv: 'cloud1-d4gyo5pzyb52f1bca',

  adUnitIds: {
    rewarded: '',      // 激励视频：看完后获得 6 小时无限解析
    interstitial: '',  // 插屏：保存成功返回首页后尝试展示一次
    banner: '',        // Banner(首页/结果页底部)
  },

  access: {
    durationMs: 6 * 60 * 60 * 1000,
    // 尚未开通流量主时用于开发测试。提交审核前必须改为 false。
    debugGrantWithoutAd: true,
  },

  interstitial: {
    // 首页恢复后稍作停顿，让页面跳转和输入重置先完成。
    delayMs: 300,
  },
}
