function extractUrl(text) {
  const source = String(text || '')
  // App 的“复制链接”通常是一整段文案；小红书部分版本还会省略协议。
  const explicit = source.match(/https?:\/\/[^\s，,】\u3000]+/i)
  const bare = source.match(/(?:www\.)?(?:xhslink\.(?:com|cn)|xiaohongshu\.(?:com|cn)|rednote\.(?:com|cn)|douyin\.(?:com|cn)|iesdouyin\.(?:com|cn)|kuaishou\.(?:com|cn)|chenzhongtech\.(?:com|cn)|gifshow\.(?:com|cn))\/[^\s，,】\u3000]+/i)
  const value = (explicit && explicit[0]) || (bare && 'https://' + bare[0])
  if (!value) return ''

  const cleaned = value.replace(/[)\]}>"'.,;:!?，。；：！？]+$/, '')
  try {
    const parsed = new URL(cleaned)
    if (parsed.protocol === 'http:' &&
      /(^|\.)(xhslink\.(?:com|cn)|xiaohongshu\.(?:com|cn)|rednote\.(?:com|cn)|douyin\.(?:com|cn)|iesdouyin\.(?:com|cn)|kuaishou\.(?:com|cn)|chenzhongtech\.(?:com|cn)|gifshow\.(?:com|cn))$/.test(parsed.hostname.toLowerCase())) {
      parsed.protocol = 'https:'
    }
    return parsed.href
  } catch (e) {
    return ''
  }
}

module.exports = {
  extractUrl,
}