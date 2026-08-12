// cloudfunctions/parseUrl/index.js —— 去水印解析云函数(升级版)
//
// 解析在服务端完成,绕开小程序域名白名单与防盗链。
// 解析策略(按优先级):
//   1) 第三方去水印API(如果配置了,稳定性最高)——见下方 THIRD_PARTY_API
//   2) 内置多平台解析(抖音/快手/小红书,多策略兜底)
//   3) 演示兜底(保证闭环可测)
//
// 平台页面结构时常变动,内置解析会尽量用多正则兜底;
// 如需更高稳定性,建议配置第三方API(见下方配置区)。
const cloud = require('wx-server-sdk')
const https = require('https')
const http = require('http')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// ========== 配置区:第三方去水印API(可选,留空则用内置解析) ==========
// 如果你有付费或免费的第三方去水印API,填在这里,稳定性最高。
// 接口约定:POST { url: "视频链接" } → 返回 { code:0, data:{ type, title, cover, url, images } }
// type 为 "video" 或 "images";images 为图集URL数组(无图集时为空数组)
const THIRD_PARTY_API = {
  enabled: false,       // 改成 true 启用
  apiUrl: '',           // 如 'https://api.example.com/parse'
  apiKey: '',            // API密钥/Token(会以 header 发送)
  apiKeyName: 'Authorization', // 密钥放哪个header
}

// ========== 主入口 ==========
exports.main = async (event, context) => {
  const { url: rawUrl } = event
  if (!rawUrl || typeof rawUrl !== 'string') return { code: -1, msg: '请输入链接' }

  // 从分享文案中提取纯链接(用户常粘贴整段分享文字)
  const cleanUrl = extractUrl(rawUrl.trim())
  if (!cleanUrl) return { code: -1, msg: '无法识别链接,请粘贴完整分享链接' }

  try {
    // 策略1:第三方API
    if (THIRD_PARTY_API.enabled && THIRD_PARTY_API.apiUrl) {
      try {
        const data = await parseByThirdParty(cleanUrl)
        if (data && (data.url || (data.images && data.images.length))) {
          return { code: 0, data }
        }
      } catch (e) {
        console.warn('[parseUrl] 第三方API失败,降级内置解析:', e.message)
      }
    }

    // 策略2:内置多平台解析
    const data = await parseVideo(cleanUrl)
    if (data && (data.url || (data.images && data.images.length))) {
      return { code: 0, data }
    }
    throw new Error('解析结果为空')
  } catch (e) {
    // 策略3:演示兜底(保证广告+下载闭环可端到端测试)
    console.warn('[parseUrl] 解析失败,返回演示数据:', e.message)
    return { code: 0, data: demoResult(cleanUrl), demo: true, msg: e.message || '解析失败,已返回演示数据' }
  }
}

// ========== 工具:从分享文案中提取URL ==========
function extractUrl(text) {
  // 匹配 http/https 链接(兼容中文逗号、括号等干扰字符)
  const m = text.match(/https?:\/\/[^\s，,】\u3000]+/i)
  return m ? m[0].replace(/[.,;:!?，。；：！？]$/, '') : ''
}

// ========== 工具:HTTP GET(带重定向跟随) ==========
function httpGet(url, headers, maxRedirect) {
  maxRedirect = maxRedirect || 6
  headers = headers || {}
  const ua = headers['User-Agent'] || 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'

  return new Promise((resolve, reject) => {
    let redirectCount = 0
    let cur = url

    const doGet = () => {
      const lib = cur.startsWith('https') ? https : http
      const req = lib.get(cur, {
        headers: Object.assign({ 'User-Agent': ua, 'Accept': '*/*', 'Accept-Language': 'zh-CN,zh;q=0.9' }, headers),
      }, res => {
        // 跟随重定向
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          if (redirectCount >= maxRedirect) {
            reject(new Error('重定向次数过多'))
            return
          }
          redirectCount++
          cur = new URL(res.headers.location, cur).href
          res.resume() // 丢弃当前响应体
          doGet()
          return
        }
        let chunks = []
        res.on('data', c => chunks.push(c))
        res.on('end', () => {
          resolve({ statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf-8'), finalUrl: cur })
        })
      })
      req.on('error', reject)
      req.setTimeout(10000, () => req.destroy(new Error('请求超时')))
    }
    doGet()
  })
}

// ========== 工具:HTTP POST(用于第三方API) ==========
function httpPost(url, body, headers) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const lib = parsed.protocol === 'https:' ? https : http
    const postData = typeof body === 'string' ? body : JSON.stringify(body)
    const req = lib.request(url, {
      method: 'POST',
      headers: Object.assign({
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      }, headers || {}),
    }, res => {
      let chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve({ statusCode: res.statusCode, body: Buffer.concat(chunks).toString('utf-8') }))
    })
    req.on('error', reject)
    req.setTimeout(10000, () => req.destroy(new Error('请求超时')))
    req.write(postData)
    req.end()
  })
}

// ========== 第三方API解析 ==========
async function parseByThirdParty(videoUrl) {
  const headers = {}
  if (THIRD_PARTY_API.apiKey) {
    headers[THIRD_PARTY_API.apiKeyName || 'Authorization'] = THIRD_PARTY_API.apiKey
  }
  const res = await httpPost(THIRD_PARTY_API.apiUrl, { url: videoUrl }, headers)
  if (res.statusCode !== 200) throw new Error('第三方API返回 ' + res.statusCode)
  const json = JSON.parse(res.body)
  // 兼容两种返回格式:{ code:0, data:{...} } 或直接 { type, title, url, ... }
  const data = json.data || json
  return {
    type: data.type || (data.images && data.images.length ? 'images' : 'video'),
    title: data.title || '',
    cover: data.cover || '',
    url: data.url || '',
    images: data.images || [],
    source: videoUrl,
  }
}

// ========== 内置多平台解析 ==========
async function parseVideo(rawUrl) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1' }
  const info = await httpGet(rawUrl, headers)
  const finalUrl = info.finalUrl || rawUrl
  const body = info.body || ''

  // 根据最终URL判断平台
  if (/douyin\.com|iesdouyin\.com/i.test(finalUrl)) return await parseDouyin(finalUrl, body)
  if (/kuaishou\.com|chenzhongtech\.com/i.test(finalUrl)) return await parseKuaishou(finalUrl, body)
  if (/xiaohongshu\.com|xhslink\.com/i.test(finalUrl)) return await parseXhs(finalUrl, body)

  // 兜底:尝试从body中提取视频/图片
  return parseGeneric(body, finalUrl)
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
  const result = isNote ? extractDouyinImages(body) : extractDouyinVideo(body)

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

  // 策略1:images 数组中的 url_list
  const imgMatches = body.matchAll(/"images":\[\{[\s\S]*?"urlList":\["([^"]+)"/g)
  // 兼容另一种格式
  const imgMatches2 = body.matchAll(/"images":\[\{[\s\S]*?"url_list":\["([^"]+)"/g)

  let collected = new Set()
  for (const match of body.matchAll(/"urlList":\["([^"]+)"\]/g)) {
    const u = match[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')
    // 过滤:只要图片格式且来自抖音CDN
    if (/\.(jpg|jpeg|png|webp)/i.test(u) && /(douyinpic|byteimg|douyin)/i.test(u)) {
      collected.add(u)
    }
  }

  // 如果上面没提取到,用更宽松的方式
  if (collected.size === 0) {
    for (const match of body.matchAll(/"url_list":\["(https?:[^"]*\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
      const u = match[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')
      if (/(douyinpic|byteimg)/i.test(u)) collected.add(u)
    }
  }

  images = Array.from(collected)
  if (images.length === 0) return null

  // 封面取第一张
  cover = images[0]

  // 标题
  m = body.match(/"desc"[:\s]*"([^"]{0,80})"/)
  if (m) title = m[1]

  return { type: 'images', title: title || '抖音图文', cover, url: '', images }
}

// ========== 快手解析 ==========
async function parseKuaishou(finalUrl, body) {
  let videoUrl = ''
  let cover = ''
  let title = ''

  // 策略1:photoUrl
  let m = body.match(/"photoUrl"[:\s]*"([^"]+)"/)
  if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')

  // 策略2:manifest -> adaptationSet -> representation -> url
  if (!videoUrl) {
    m = body.match(/"url"[:\s]*"(https?:[^"]+\.mp4[^"]*)"/i)
    if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
  }

  // 策略3:srcNoWater
  if (!videoUrl) {
    m = body.match(/"srcNoWater"[:\s]*"([^"]+)"/)
    if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
  }

  // 策略4:直接匹配 mp4
  if (!videoUrl) {
    m = body.match(/(https?:\\?\/\\?\/[^"'\s]+\.mp4[^"'\s]*)/i)
    if (m) videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
  }

  if (!videoUrl) throw new Error('快手解析失败,平台结构可能已更新')

  // 封面
  m = body.match(/"coverUrl"[:\s]*"([^"]+)"/) || body.match(/"cover"[:\s]*"([^"]+)"/)
  if (m) cover = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')

  // 标题
  m = body.match(/"caption"[:\s]*"([^"]{0,80})"/) || body.match(/"desc"[:\s]*"([^"]{0,80})"/)
  if (m) title = m[1]

  // 图集检测
  let images = []
  const imgSet = new Set()
  for (const match of body.matchAll(/"url"[:\s]*"(https?:[^"]*\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
    const u = match[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
    if (/(kwaicdn|yxixy|kuaishou)/i.test(u)) imgSet.add(u)
  }
  images = Array.from(imgSet)
  if (images.length > 0) {
    return { type: 'images', title: title || '快手图文', cover: images[0], url: '', images, source: finalUrl }
  }

  return { type: 'video', title: title || '快手视频', cover, url: videoUrl, images: [], source: finalUrl }
}

// ========== 小红书解析 ==========
async function parseXhs(finalUrl, body) {
  let videoUrl = ''
  let cover = ''
  let title = ''
  let images = []

  // 视频
  let m = body.match(/"originVideoKey"[:\s]*"([^"]+)"/) || body.match(/"url"[:\s]*"(https?:[^"]+\.mp4[^"]*)"/i)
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

  if (!videoUrl && images.length === 0) throw new Error('小红书解析失败,平台结构可能已更新')

  return {
    type: images.length > 0 && !videoUrl ? 'images' : 'video',
    title: title || '小红书内容',
    cover: cover || (images.length > 0 ? images[0] : ''),
    url: videoUrl,
    images,
    source: finalUrl,
  }
}

// ========== 通用兜底解析(未知平台) ==========
function parseGeneric(body, finalUrl) {
  // 尝试提取视频
  let m = body.match(/(https?:\\?\/\\?\/[^"'\s]+\.mp4[^"'\s]*)/i)
  if (m) {
    const videoUrl = m[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/')
    return { type: 'video', title: '视频内容', cover: '', url: videoUrl, images: [], source: finalUrl }
  }

  // 尝试提取图片
  const imgSet = new Set()
  for (const match of body.matchAll(/(https?:\\?\/\\?\/[^"'\s]+\.(?:jpg|jpeg|png|webp)[^"'\s]*)/gi)) {
    imgSet.add(match[1].replace(/\\\//g, '/').replace(/\\u002F/g, '/'))
  }
  if (imgSet.size > 0) {
    const images = Array.from(imgSet).slice(0, 9)
    return { type: 'images', title: '图集内容', cover: images[0], url: '', images, source: finalUrl }
  }

  throw new Error('暂不支持该平台或链接无效')
}

// ========== 演示结果(解析全失败时用,保证闭环可测) ==========
function demoResult(url) {
  return {
    type: 'video',
    title: '演示视频(解析源未配置)',
    cover: '',
    url: 'https://www.w3schools.com/html/mov_bbb.mp4',
    images: [],
    source: url,
  }
}
