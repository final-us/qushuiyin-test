const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { downloadToFile } = require('./network')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const COLLECTION = 'media_cache_jobs'
const VIDEO_MAX_BYTES = 100 * 1024 * 1024
const IMAGE_MAX_BYTES = 20 * 1024 * 1024
const MAX_IMAGES = 20

exports.main = async event => {
  const action = String(event && event.action || 'prepare')
  const ticketId = String(event && event.ticketId || '')
  if (!ticketId || ticketId.length > 80) return { code: -1, msg: '临时任务无效' }

  const { OPENID = 'anonymous' } = cloud.getWXContext()
  const ownerHash = hashOwner(OPENID)
  try {
    if (action === 'delete') return await deleteTicket(ticketId, ownerHash)
    if (action !== 'prepare') return { code: -1, msg: '不支持的操作' }
    return await prepareTicket(ticketId, ownerHash)
  } catch (error) {
    console.warn('[mediaCache]', error && error.message)
    const message = String(error && error.message || '')
    if (/无效|过期|大小|超时|不安全|HTTPS|端口|服务器|重定向|正在/.test(message)) {
      return { code: -1, msg: message }
    }
    return { code: -1, msg: '媒体准备失败，请稍后重试' }
  }
}

function hashOwner(openid) {
  return crypto.createHash('sha256').update(String(openid || 'anonymous')).digest('hex').slice(0, 24)
}

async function getOwnedTicket(ticketId, ownerHash) {
  const result = await db.collection(COLLECTION).doc(ticketId).get()
  const ticket = result && result.data
  if (!ticket || ticket.ownerHash !== ownerHash) throw new Error('临时任务无效')
  const expiresAt = ticket.expiresAt && new Date(ticket.expiresAt).getTime()
  if (!expiresAt || expiresAt <= Date.now()) throw new Error('临时任务已过期，请重新解析')
  return ticket
}

async function prepareTicket(ticketId, ownerHash) {
  const ticket = await getOwnedTicket(ticketId, ownerHash)
  if (ticket.status === 'caching') throw new Error('媒体正在准备，请稍后重试')
  if (ticket.status === 'ready' && Array.isArray(ticket.fileIDs) && ticket.fileIDs.length) {
    return await readyResult(ticket, ticketId)
  }

  await db.collection(COLLECTION).doc(ticketId).update({ data: { status: 'caching' } })
  const urls = ticket.type === 'video'
    ? [ticket.mediaUrl]
    : (Array.isArray(ticket.imageUrls) ? ticket.imageUrls.slice(0, MAX_IMAGES) : [])
  if (!urls.length) throw new Error('临时任务中没有媒体文件')

  const batchId = Date.now() + '-' + crypto.randomBytes(6).toString('hex')
  const fileIDs = []
  try {
    for (let index = 0; index < urls.length; index++) {
      const isVideo = ticket.type === 'video'
      const tempPath = path.join(os.tmpdir(), batchId + '-' + index)
      const info = await downloadToFile(urls[index], tempPath, isVideo ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES)
      const extension = chooseExtension(info.contentType, isVideo)
      const cloudPath = `media-temp/${ownerHash}/${batchId}/${String(index + 1).padStart(2, '0')}${extension}`
      try {
        const uploaded = await cloud.uploadFile({
          cloudPath,
          fileContent: fs.createReadStream(tempPath),
        })
        fileIDs.push(uploaded.fileID)
      } finally {
        try { fs.unlinkSync(tempPath) } catch (error) {}
      }
    }
    await db.collection(COLLECTION).doc(ticketId).update({
      data: {
        status: 'ready',
        fileIDs,
        mediaUrl: '',
        imageUrls: [],
      },
    })
    return await readyResult(Object.assign({}, ticket, { status: 'ready', fileIDs }), ticketId)
  } catch (error) {
    if (fileIDs.length) await cloud.deleteFile({ fileList: fileIDs }).catch(() => {})
    await db.collection(COLLECTION).doc(ticketId).update({ data: { status: 'pending', fileIDs: [] } }).catch(() => {})
    throw error
  }
}

async function readyResult(ticket, ticketId) {
  const tempResult = await cloud.getTempFileURL({ fileList: ticket.fileIDs })
  const tempFiles = Array.isArray(tempResult.fileList) ? tempResult.fileList : []
  const files = ticket.fileIDs.map(fileID => {
    const item = tempFiles.find(candidate => candidate.fileID === fileID) || {}
    return { fileID, tempFileURL: item.tempFileURL || '' }
  })
  if (files.some(file => !file.tempFileURL)) throw new Error('媒体临时地址生成失败')
  return {
    code: 0,
    data: {
      ticketId,
      type: ticket.type,
      files,
      expiresAt: ticket.expiresAt,
    },
  }
}

async function deleteTicket(ticketId, ownerHash) {
  let ticket
  try {
    ticket = await getOwnedTicket(ticketId, ownerHash)
  } catch (error) {
    if (/过期|无效/.test(String(error && error.message || ''))) return { code: 0 }
    throw error
  }
  if (Array.isArray(ticket.fileIDs) && ticket.fileIDs.length) {
    await cloud.deleteFile({ fileList: ticket.fileIDs }).catch(() => {})
  }
  await db.collection(COLLECTION).doc(ticketId).remove().catch(() => {})
  return { code: 0 }
}

function chooseExtension(contentType, isVideo) {
  if (isVideo) return '.mp4'
  if (/png/.test(contentType)) return '.png'
  if (/webp/.test(contentType)) return '.webp'
  if (/gif/.test(contentType)) return '.gif'
  return '.jpg'
}
