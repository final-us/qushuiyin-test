function cleanUrl(value) {
  return String(value || '').replace(/\\\//g, '/').replace(/\\u002F/g, '/')
}

function extractKuaishou(body, finalUrl) {
  const source = String(body || '')
  let videoUrl = ''
  let cover = ''
  let title = ''

  let match = source.match(/"photoUrl"[:\s]*"([^"]+)"/)
  if (match) videoUrl = cleanUrl(match[1])

  if (!videoUrl) {
    match = source.match(/"url"[:\s]*"(https?:[^"]+\.mp4[^"]*)"/i)
    if (match) videoUrl = cleanUrl(match[1])
  }

  if (!videoUrl) {
    match = source.match(/"srcNoWater"[:\s]*"([^"]+)"/)
    if (match) videoUrl = cleanUrl(match[1])
  }

  if (!videoUrl) {
    match = source.match(/(https?:\\?\/\\?\/[^"'\s]+\.mp4[^"'\s]*)/i)
    if (match) videoUrl = cleanUrl(match[1])
  }

  match = source.match(/"coverUrl"[:\s]*"([^"]+)"/) || source.match(/"cover"[:\s]*"([^"]+)"/)
  if (match) cover = cleanUrl(match[1])

  match = source.match(/"caption"[:\s]*"([^"]{0,80})"/) || source.match(/"desc"[:\s]*"([^"]{0,80})"/)
  if (match) title = match[1]

  const imageSet = new Set()
  for (const item of source.matchAll(/"url"[:\s]*"(https?:[^"]*\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
    const url = cleanUrl(item[1])
    if (/(kwaicdn|kuaicdn|yxixy|gifshow|kuaishou)/i.test(url)) imageSet.add(url)
  }
  const images = Array.from(imageSet)

  if (images.length > 0 && !videoUrl) {
    return { type: 'images', title: title || '快手图文', cover: images[0], url: '', images, source: finalUrl }
  }
  if (!videoUrl) return null

  return { type: 'video', title: title || '快手视频', cover, url: videoUrl, images: [], source: finalUrl }
}

module.exports = {
  extractKuaishou,
}