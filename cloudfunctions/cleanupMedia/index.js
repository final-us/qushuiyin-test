const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const command = db.command
const COLLECTION = 'media_cache_jobs'

exports.main = async () => {
  let removed = 0
  try {
    for (let batch = 0; batch < 5; batch++) {
      const result = await db.collection(COLLECTION)
        .where({ expiresAt: command.lte(new Date()) })
        .limit(50)
        .get()
      const jobs = Array.isArray(result.data) ? result.data : []
      if (!jobs.length) break
      for (const job of jobs) {
        if (Array.isArray(job.fileIDs) && job.fileIDs.length) {
          await cloud.deleteFile({ fileList: job.fileIDs }).catch(() => {})
        }
        await db.collection(COLLECTION).doc(job._id).remove().catch(() => {})
        removed++
      }
      if (jobs.length < 50) break
    }
    return { code: 0, removed }
  } catch (error) {
    const message = String(error && (error.errMsg || error.message) || '')
    if (/collection.*not exist|-502005|DATABASE_COLLECTION_NOT_EXIST/i.test(message)) {
      return { code: 0, removed: 0 }
    }
    console.error('[cleanupMedia]', message)
    return { code: -1, removed, msg: '清理失败' }
  }
}
