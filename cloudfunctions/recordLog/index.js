// cloudfunctions/recordLog/index.js —— 自有运营统计
// 记录 visit / 等行为(注意:微信流量主的 UV 由微信官方统计,与本函数无关)。
// 需在云开发控制台手动创建集合「logs」(权限设为:所有用户可读,仅创建者可写)。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { openid } = cloud.getWXContext()
  const { action = 'visit', extra = {} } = event
  try {
    await db.collection('logs').add({
      data: { openid, action, extra, ts: db.serverDate() },
    })
    return { code: 0 }
  } catch (e) {
    return { code: -1, msg: String(e) }
  }
}
