// cloudfunctions/parseUrl/index.js —— 去水印解析云函数(升级版)
//
// 解析在服务端完成；客户端预览和下载仍需遵守小程序合法域名规则。
// 解析策略：内置多平台适配器（抖音/快手/小红书）。
//
// 平台页面结构时常变动,内置解析会尽量用多正则兜底;
// 本函数不持久化用户链接或解析内容。
const cloud = require('wx-server-sdk')
const https = require('https')
const crypto = require('crypto')
const { resolveAllowedUrl } = require('./security')
const { extractDouyinSsrVideo } = require('./douyinSsr')
const { extractKuaishou } = require('./kuaishou')
const { extractXhsSsr } = require('./xhsSsr')
const { extractUrl } = require('./shareLink')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const MAX_INPUT_LENGTH = 2000
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024
const MAX_REDIRECTS = 6
const RATE_WINDOW_MS = 60 * 1000
const RATE_LIMIT = 12
const MEDIA_CACHE_COLLECTION = 'media_cache_jobs'
const MEDIA_CACHE_TTL_MS = 10 * 60 * 1000
const rateBuckets = new Map()

// ========== 主入口 ==========
exports.main = async (event, context) => {
  const { url: rawUrl } = event
  if (!rawUrl || typeof rawUrl !== 'string') return { code: -1, msg: '请输入链接' }
  if (rawUrl.length > MAX_INPUT_LENGTH) return { code: -1, msg: '链接内容过长' }

  const { OPENID = 'anonymous' } = cloud.getWXContext()
  const clientKey = crypto.createHash('sha256').update(String(OPENID || 'anonymous')).digest('hex').slice(0, 24)
  if (!consumeRateLimit(clientKey)) return { code: -2, msg: '操作过于频繁，请稍后再试' }

  // 从分享文案中提取纯链接(用户常粘贴整段分享文字)
  const cleanUrl = extractUrl(rawUrl.trim())
  if (!cleanUrl) return { code: -1, msg: '无法识别链接,请粘贴完整分享链接' }

  try {
    const data = normalizeResult(await parseVideo(cleanUrl), cleanUrl)
    if (data && (data.url || (data.images && data.images.length))) {
      data.cacheTicketId = await createMediaCacheTicket(data, clientKey)
      return { code: 0, data }
    }
    throw new Error('解析结果为空')
  } catch (e) {
    console.warn('[parseUrl] 解析失败:', e.message)
    return { code: -1, msg: publicErrorMessage(e) }
  }
}

async function createMediaCacheTicket(data, ownerHash) {
  try {
    const result = await db.collection(MEDIA_CACHE_COLLECTION).add({
      data: {
        ownerHash,
        type: data.type,
        title: data.title,
        cover: data.cover,
        mediaUrl: data.url || '',
        imageUrls: Array.isArray(data.images) ? data.images : [],
        fileIDs: [],
        status: 'pending',
        createdAt: db.serverDate(),
        expiresAt: new Date(Date.now() + MEDIA_CACHE_TTL_MS),
      },
    })
    return result._id
  } catch (error) {
    const message = String(error && (error.errMsg || error.message) || '')
    if (/collection.*not exist|-502005|DATABASE_COLLECTION_NOT_EXIST/i.test(message)) {
      throw new Error('临时媒体数据库尚未配置')
    }
    throw error
  }
}

function consumeRateLimit(key) {
  const now = Date.now()
  for (const [bucketKey, bucket] of rateBuckets) {
    if (bucket.resetAt <= now) rateBuckets.delete(bucketKey)
  }
  const bucket = rateBuckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  if (bucket.count >= RATE_LIMIT) return false
  bucket.count++
  return true
}

function publicErrorMessage(error) {
  const message = String(error && error.message || '')
  if (/不支持|无效|无法识别|仅支持|限制|公开|过长|过于频繁|已更新|请重试|已删除|不安全|尚未配置/.test(message)) return message
  return '解析失败，请确认链接有效后重试'
}

// ========== 工具:HTTP GET(带重定向跟随) ==========
async function httpGet(url, headers, maxRedirect) {
  maxRedirect = maxRedirect == null ? MAX_REDIRECTS : maxRedirect
  headers = headers || {}
  const ua = headers['User-Agent'] || 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
  let current = url
  for (let redirectCount = 0; redirectCount <= maxRedirect; redirectCount++) {
    const target = await resolveAllowedUrl(current)
    const response = await requestOnce(target, Object.assign({
      'User-Agent': ua,
      'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    }, headers))
    if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
      if (redirectCount >= maxRedirect) throw new Error('重定向次数过多')
      current = new URL(response.headers.location, current).href
      continue
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`目标页面返回 ${response.statusCode}`)
    }
    const contentType = String(response.headers['content-type'] || '').toLowerCase()
    if (contentType && !/(text\/html|application\/json|text\/plain|application\/javascript)/.test(contentType)) {
      throw new Error('目标页面类型不受支持')
    }
    return Object.assign(response, { finalUrl: current })
  }
  throw new Error('重定向次数过多')
}

function requestOnce(target, headers) {
  return new Promise((resolve, reject) => {
    const pinnedLookup = (hostname, options, callback) => {
      if (typeof options === 'function') callback = options
      if (options && options.all) {
        callback(null, [{ address: target.address, family: target.family }])
      } else {
        callback(null, target.address, target.family)
      }
    }
    const req = https.get(target.url, { headers, lookup: pinnedLookup }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        resolve({ statusCode: res.statusCode, headers: res.headers, body: '' })
        return
      }
      const chunks = []
      let total = 0
      res.on('data', chunk => {
        total += chunk.length
        if (total > MAX_RESPONSE_BYTES) {
          req.destroy(new Error('目标页面响应过大'))
          return
        }
        chunks.push(chunk)
      })
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf-8'),
      }))
    })
    req.on('error', reject)
    req.setTimeout(10000, () => req.destroy(new Error('请求超时')))
  })
}

// ========== 内置多平台解析 ==========
async function parseVideo(rawUrl) {
  const inputHost = new URL(rawUrl).hostname.toLowerCase()
  const isXhs = /(^|\.)(xiaohongshu\.(?:com|cn)|xhslink\.(?:com|cn)|rednote\.(?:com|cn))$/.test(inputHost)
  const headers = {
    'User-Agent': isXhs
      ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0'
      : 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  }
  const info = await httpGet(rawUrl, headers)
  const finalUrl = info.finalUrl || rawUrl
  const body = info.body || ''

  // 根据最终 URL 的主机名判断平台，避免被查询参数中的字符串误导。
  const hostname = new URL(finalUrl).hostname.toLowerCase()
  if (/(^|\.)(douyin\.(?:com|cn)|iesdouyin\.(?:com|cn))$/.test(hostname)) return await parseDouyin(finalUrl, body)
  if (/(^|\.)(kuaishou\.(?:com|cn)|chenzhongtech\.(?:com|cn)|gifshow\.(?:com|cn))$/.test(hostname)) return await parseKuaishou(finalUrl, body)
  if (/(^|\.)(xiaohongshu\.(?:com|cn)|xhslink\.(?:com|cn)|rednote\.(?:com|cn))$/.test(hostname)) return await parseXhs(finalUrl, body)

  throw new Error('暂不支持该平台或域名')
}

function normalizeResult(input, source) {
  if (!input || typeof input !== 'object') throw new Error('解析结果为空')
  const isHttps = value => typeof value === 'string' && /^https:\/\//i.test(value)
  const images = Array.isArray(input.images)
    ? Array.from(new Set(input.images.filter(isHttps))).slice(0, 20)
    : []
  const videoUrl = isHttps(input.url) ? input.url : ''
  const type = videoUrl ? 'video' : (images.length ? 'images' : '')
  if (!type) throw new Error('解析结果中没有有效媒体地址')
  return {
    type,
    title: String(input.title || '已解析内容').replace(/[\r\n\t]+/g, ' ').slice(0, 80),
    cover: isHttps(input.cover) ? input.cover : (images[0] || ''),
    url: videoUrl,
    images,
    source,
    parsedAt: Date.now(),
  }
}

// ========== 抖音解析(多策略兜底) ==========
async function parseDouyin(finalUrl, body) {
  // 提取 aweme_id(视频ID)/ note_id(图文ID)
  let itemId = ''
  let m = finalUrl.match(/\/(?:video|note)\/(\d+)/)
  if (!m) m = finalUrl.match(/\/share\/(?:video|note)\/(\d+)/)
  if (!m) m = finalUrl.match(/mod_id=(\d+)/)
  if (m) itemId = m[1]

  // 也从body中尝试提取
  if (!itemId) {
    const m2 = body.match(/"awemeId"[:\s]*"(\d+)"/) || body.match(/"itemId"[:\s]*"(\d+)"/)
    if (m2) itemId = m2[1]
  }

  const isNote = /\/note\//i.test(finalUrl) || /"awemeType"[:\s]*(68|101)/.test(body)
  const result = isNote
    ? extractDouyinImages(body)
    : (extractDouyinSsrVideo(body) || extractDouyinVideo(body))

  if (result) {
    result.source = finalUrl
    if (!result.title) result.title = '抖音' + (isNote ? '图文' : '视频')
    return result
  }

  // 如果提取失败但有itemId,返回带ID的信息(第三方可据此二次查询)
  throw new Error(itemId ? '抖音解析失败(ID:' + itemId + '),平台结构可能已更新' : '抖音解析失败,请重试或更换链接')
}

// 抖音视频提取:多正则策略
function extractDouyinVideo(body) {
  let videoUrl = ''
  let cover = ''
  let title = ''

  // 策略1:playAddr 数组
  let m = body.match(/"playAddr":\[\{[^}]*"src":"([^"]+)"/)
  if (m) videoUrl = decodeURIComponent(m[1])

  // 策略2:playApi
  if (!videoUrl) {
    m = body.match(/"playApi"[:\s]*"([^"]+)"/)
    if (m) videoUrl = decodeURIComponent(m[1])
  }

  // 策略3:url_list 中的视频地址(排除封面)
  if (!videoUrl) {
    m = body.match(/"video":\{[^}]*"url_list":\["([^"]+\.(?:mp4|mov)[^"]*)"/i)
    if (m) videoUrl = m[1]
  }

  // 策略4:play_addr -> url_list
  if (!videoUrl) {
    m = body.match(/"play_addr":\{[^}]*"url_list":\["([^"]+)"/)
    if (m) videoUrl = m[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')
  }

  // 策略5:直接匹配 mp4 链接
  if (!videoUrl) {
    m = body.match(/(https?:\\?\/\\?\/[^"'\s]+\.mp4[^"'\s]*)/i)
    if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
  }

  if (!videoUrl) return null

  // 封面
  m = body.match(/"cover":\{[^}]*"url_list":\["([^"]+)"/) || body.match(/"originCover":\{[^}]*"url_list":\["([^"]+)"/)
  if (m) cover = m[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')

  // 标题
  m = body.match(/"desc"[:\s]*"([^"]{0,80})"/)
  if (m) title = m[1]

  // 清理转义
  videoUrl = videoUrl.replace(/\\u002F/g, '/').replace(/\\\//g, '/')
  cover = cover.replace(/\\u002F/g, '/').replace(/\\\//g, '/')

  return { type: 'video', title: title || '抖音视频', cover, url: videoUrl, images: [] }
}

// 抖音图文(图集)提取
function extractDouyinImages(body) {
  let images = []
  let cover = ''
  let title = ''

  let collected = new Set()
  for (const match of body.matchAll(/"urlList":\["([^"]+)"\]/g)) {
    const u = match[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')
    // 过滤:只要图片格式且来自抖音CDN
    if (/\.(jpg|jpeg|png|webp)/i.test(u) && /(douyinpic|byteimg|bytecdn|douyinvod|douyin)/i.test(u)) {
      collected.add(u)
    }
  }

  // 如果上面没提取到,用更宽松的方式
  if (collected.size === 0) {
    for (const match of body.matchAll(/"url_list":\["(https?:[^"]*\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
      const u = match[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')
      if (/(douyinpic|byteimg|bytecdn|douyinvod)/i.test(u)) collected.add(u)
    }
  }

  images = Array.from(collected)
  if (images.length === 0) return null

  // 封面取第一张
  cover = images[0]

  // 标题
  const m = body.match(/"desc"[:\s]*"([^"]{0,80})"/)
  if (m) title = m[1]

  return { type: 'images', title: title || '抖音图文', cover, url: '', images }
}

// ========== 快手解析 ==========
async function parseKuaishou(finalUrl, body) {
  const result = extractKuaishou(body, finalUrl)
  if (!result) throw new Error('快手解析失败,平台结构可能已更新')
  return result
}

// ========== 小红书解析 ==========
async function parseXhs(finalUrl, body) {
  const ssrResult = extractXhsSsr(body)
  if (ssrResult) return Object.assign(ssrResult, { source: finalUrl })

  let videoUrl = ''
  let cover = ''
  let title = ''
  let images = []

  // 视频
  let m = body.match(/"url"[:\s]*"(https?:[^"]+\.mp4[^"]*)"/i)
  if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')

  if (!videoUrl) {
    m = body.match(/(https?:\\?\/\\?\/[^"'\s]+\.mp4[^"'\s]*)/i)
    if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
  }

  // 图集
  const imgSet = new Set()
  for (const match of body.matchAll(/"url"[:\s]*"(https?:[^"]*\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
    const u = match[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
    if (/(xhscdn|xiaohongshu)/i.test(u)) imgSet.add(u)
  }
  images = Array.from(imgSet)

  // 封面
  m = body.match(/"traceId"[:\s]*"[^"]*","url"[:\s]*"([^"]+)"/) || body.match(/"image"[:\s]*\[?\{[^}]*"url"[:\s]*"([^"]+)"/)
  if (m) cover = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')

  // 标题
  m = body.match(/"title"[:\s]*"([^"]{0,80})"/) || body.match(/"desc"[:\s]*"([^"]{0,80})"/)
  if (m) title = m[1]

  if (!videoUrl && images.length === 0) {
    if (/\/404(?:\/|[?])|仅支持在小红书\s*APP\s*内查看|当前笔记暂时无法浏览/i.test(finalUrl + body)) {
      throw new Error('小红书限制了当前链接的站外访问，请在 App 内重新复制最新链接')
    }
    throw new Error('小红书解析失败，请确认笔记公开且分享链接仍然有效')
  }

  return {
    type: images.length > 0 && !videoUrl ? 'images' : 'video',
    title: title || '小红书内容',
    cover: cover || (images.length > 0 ? images[0] : ''),
    url: videoUrl,
    images,
    source: finalUrl,
  }
}