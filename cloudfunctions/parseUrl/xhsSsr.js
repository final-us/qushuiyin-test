function extractStateObject(source, marker) {
  const text = String(source || '')
  const markerIndex = text.indexOf(marker)
  if (markerIndex < 0) return null

  let start = markerIndex + marker.length
  while (start < text.length && /[\s=]/.test(text[start])) start++
  if (text[start] !== '{') return null

  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const char = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }
    if (char === '"') {
      inString = true
    } else if (char === '{') {
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

function sanitizeJavascriptJson(source) {
  const tokens = ['undefined', '-Infinity', 'Infinity', 'NaN']
  let output = ''
  let inString = false
  let escaped = false

  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (inString) {
      output += char
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }
    if (char === '"') {
      inString = true
      output += char
      continue
    }
    const token = tokens.find(value => source.startsWith(value, i))
    if (token) {
      output += 'null'
      i += token.length - 1
    } else {
      output += char
    }
  }
  return output
}

function bestStream(video) {
  const stream = video && video.media && video.media.stream
  if (!stream) return ''
  const candidates = []
  for (const group of ['h264', 'h265', 'h266', 'av1']) {
    for (const item of Array.isArray(stream[group]) ? stream[group] : []) {
      if (/^https:\/\//i.test(item && item.masterUrl || '')) {
        candidates.push({
          url: item.masterUrl,
          preferred: group === 'h264' ? 1 : 0,
          width: Number(item.width) || 0,
        })
      }
    }
  }
  candidates.sort((a, b) => b.preferred - a.preferred || b.width - a.width)
  return candidates.length ? candidates[0].url : ''
}

function extractXhsSsr(body) {
  const objectText = extractStateObject(body, 'window.__INITIAL_STATE__')
  if (!objectText) return null

  try {
    const state = JSON.parse(sanitizeJavascriptJson(objectText))
    const detailMap = state && state.note && state.note.noteDetailMap
    let note = null
    if (detailMap && typeof detailMap === 'object') {
      const first = Object.values(detailMap)[0]
      note = first && (first.note || first)
    }
    if (!note) {
      note = state && state.noteData && state.noteData.data && state.noteData.data.noteData
    }
    if (!note) return null

    const images = (Array.isArray(note.imageList) ? note.imageList : [])
      .map(item => item && (item.urlDefault || item.url))
      .filter(url => /^https:\/\//i.test(url || ''))
    const videoUrl = bestStream(note.video) ||
      (note.video && /^https:\/\//i.test(note.video.url || '') ? note.video.url : '')
    if (!videoUrl && !images.length) return null

    return {
      type: videoUrl ? 'video' : 'images',
      title: note.title || note.desc || '小红书内容',
      cover: images[0] || '',
      url: videoUrl,
      images,
    }
  } catch (e) {
    return null
  }
}

module.exports = {
  extractStateObject,
  extractXhsSsr,
}
