const dns = require('dns').promises
const https = require('https')
const net = require('net')
const fs = require('fs')

const MAX_REDIRECTS = 5

function isPrivateIPv4(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b] = parts
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
}

function isPrivateAddress(address) {
  const value = String(address || '').toLowerCase().split('%')[0]
  const family = net.isIP(value)
  if (family === 4) return isPrivateIPv4(value)
  if (family !== 6) return true
  if (value.startsWith('::ffff:')) return isPrivateIPv4(value.slice(7))
  return value === '::' || value === '::1' || value.startsWith('fc') || value.startsWith('fd') ||
    /^fe[89ab]/.test(value) || value.startsWith('ff')
}

async function resolvePublicUrl(rawUrl) {
  let url
  try {
    url = new URL(rawUrl)
  } catch (error) {
    throw new Error('媒体地址无效')
  }
  if (url.protocol !== 'https:') throw new Error('媒体地址必须使用 HTTPS')
  if (url.username || url.password) throw new Error('媒体地址不能包含账号信息')
  if (url.port && url.port !== '443') throw new Error('媒体地址端口不受支持')
  const addresses = await dns.lookup(url.hostname, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new Error('媒体地址不安全')
  }
  return { url, address: addresses[0].address, family: addresses[0].family }
}

function requestOnce(target, headers) {
  return new Promise((resolve, reject) => {
    const lookup = (hostname, options, callback) => {
      if (typeof options === 'function') callback = options
      if (options && options.all) {
        callback(null, [{ address: target.address, family: target.family }])
      } else {
        callback(null, target.address, target.family)
      }
    }
    const request = https.get(target.url, { headers, lookup }, response => resolve({ request, response }))
    request.on('error', reject)
    request.setTimeout(30000, () => request.destroy(new Error('媒体下载超时')))
  })
}

async function downloadToFile(rawUrl, filePath, maxBytes) {
  let current = rawUrl
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    const target = await resolvePublicUrl(current)
    const { request, response } = await requestOnce(target, {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      'Accept': 'video/*,image/*,application/octet-stream;q=0.8,*/*;q=0.5',
    })
    if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
      response.resume()
      current = new URL(response.headers.location, current).href
      continue
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      response.resume()
      throw new Error('媒体服务器返回 ' + response.statusCode)
    }
    const declaredSize = Number(response.headers['content-length'] || 0)
    if (declaredSize > maxBytes) {
      response.resume()
      throw new Error('媒体文件超过大小限制')
    }
    return new Promise((resolve, reject) => {
      let total = 0
      let settled = false
      const output = fs.createWriteStream(filePath)
      const fail = error => {
        if (settled) return
        settled = true
        request.destroy()
        output.destroy()
        fs.unlink(filePath, () => {})
        reject(error)
      }
      response.on('data', chunk => {
        total += chunk.length
        if (total > maxBytes) fail(new Error('媒体文件超过大小限制'))
      })
      response.on('error', fail)
      output.on('error', fail)
      output.on('finish', () => {
        if (settled) return
        settled = true
        resolve({
          bytes: total,
          contentType: String(response.headers['content-type'] || '').toLowerCase(),
        })
      })
      response.pipe(output)
    })
  }
  throw new Error('媒体重定向次数过多')
}

module.exports = {
  downloadToFile,
  isPrivateAddress,
  resolvePublicUrl,
}
