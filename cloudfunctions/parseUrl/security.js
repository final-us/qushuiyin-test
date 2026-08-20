const dns = require('dns').promises
const net = require('net')

// 只允许用户提交这些平台及其子域名。遇到平台新增官方分享域名时在这里追加。
const ALLOWED_HOST_ROOTS = [
  'douyin.com',
  'iesdouyin.com',
  'douyin.cn',
  'iesdouyin.cn',
  'kuaishou.com',
  'kuaishou.cn',
  'chenzhongtech.com',
  'chenzhongtech.cn',
  'gifshow.com',
  'gifshow.cn',
  'xiaohongshu.com',
  'xiaohongshu.cn',
  'xhslink.com',
  'xhslink.cn',
  'rednote.com',
  'rednote.cn',
  // 平台媒体 CDN；仅用于重定向链路校验，不作为分享页解析入口。
  'douyinvod.com',
  'douyinpic.com',
  'byteimg.com',
  'bytecdn.cn',
  'kuaicdn.com',
  'yxixy.com',
  'xhscdn.com',
  'douyinvod.cn',
  'douyinpic.cn',
  'byteimg.cn',
  'bytecdn.com',
  'yxixy.cn',
]

function isAllowedHostname(hostname) {
  const value = String(hostname || '').toLowerCase().replace(/\.$/, '')
  return ALLOWED_HOST_ROOTS.some(root => value === root || value.endsWith(`.${root}`))
}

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

async function resolveAllowedUrl(rawUrl) {
  let url
  try {
    url = new URL(rawUrl)
  } catch (e) {
    throw new Error('链接格式无效')
  }
  if (url.protocol !== 'https:') throw new Error('仅支持 HTTPS 分享链接')
  if (url.username || url.password) throw new Error('链接中不能包含账号信息')
  if (url.port && url.port !== '443') throw new Error('链接端口不受支持')
  if (!isAllowedHostname(url.hostname)) throw new Error(`暂不支持该域名：${url.hostname}`)

  const addresses = await dns.lookup(url.hostname, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new Error('目标地址不安全')
  }
  return { url, address: addresses[0].address, family: addresses[0].family }
}

module.exports = {
  ALLOWED_HOST_ROOTS,
  isAllowedHostname,
  isPrivateAddress,
  resolveAllowedUrl,
}