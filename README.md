# 视频图集去水印工具小程序

微信小程序原生开发 + 云开发，激励视频解锁下载做广告变现。

## 技术栈

- 前端：微信小程序原生（WXML/WXSS/JS）
- 后端：微信云开发（云函数 + 云数据库）
- 变现：激励视频（核心）+ 插屏 + Banner

## 项目结构

```
quShuiYin-miniapp/
├── app.js                 入口：初始化云开发
├── app.json               全局路由 + 窗口样式
├── app.wxss               全局样式
├── pages/
│   ├── index/             首页：输入链接 + Banner + 历史记录
│   └── result/            结果页：预览 + 看广告/分享解锁 + 下载
├── cloudfunctions/
│   ├── parseUrl/          去水印解析（多平台 + 第三方API钩子）
│   └── recordLog/         UV/行为统计
├── utils/
│   ├── config.js          配置：云环境ID / 广告位 / 调试开关
│   └── ad.js              广告封装：激励视频 + 插屏
└── sitemap.json           搜索索引
```

## 上线前必改

1. `utils/config.js` → 填 `cloudEnv`（云环境ID）
2. 部署云函数：右键 `cloudfunctions/parseUrl` 和 `recordLog` → 上传并部署
3. 云开发控制台 → 数据库 → 新建 `logs` 集合
4. 开通流量主后 → `config.js` 填广告位 ID，`debugNoAd` 改 `false`
