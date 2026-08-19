function extractDouyinSsrVideo(body) {
  const source = String(body || '')
  const match = source.match(/window\._SSR_DATA\s*=\s*({[\s\S]*?})\s*<\/script>/i)
  if (!match) return null

  try {
    const ssrData = JSON.parse(match[1])
    const detail = ssrData &&
      ssrData.data &&
      ssrData.data.storeState &&
      ssrData.data.storeState.detail &&
      ssrData.data.storeState.detail.videoData &&
      ssrData.data.storeState.detail.videoData.result
    if (!detail) return null

    const videoModel = typeof detail.video_model === 'string'
      ? JSON.parse(detail.video_model)
      : detail.video_model
    const videoList = videoModel && Array.isArray(videoModel.video_list)
      ? videoModel.video_list
      : []

    const playable = videoList
      .filter(item => item && /^https:\/\//i.test(item.main_url || ''))
      .sort((a, b) => {
        const aH264 = a.video_meta && a.video_meta.codec_type === 'h264' ? 1 : 0
        const bH264 = b.video_meta && b.video_meta.codec_type === 'h264' ? 1 : 0
        if (aH264 !== bH264) return bH264 - aH264
        const aWidth = Number(a.video_meta && a.video_meta.vwidth) || 0
        const bWidth = Number(b.video_meta && b.video_meta.vwidth) || 0
        return bWidth - aWidth
      })

    if (!playable.length) return null
    return {
      type: 'video',
      title: detail.title || detail.abstract || '抖音视频',
      cover: /^https:\/\//i.test(detail.cover_image_url || '') ? detail.cover_image_url : '',
      url: playable[0].main_url,
      images: [],
    }
  } catch (e) {
    return null
  }
}

module.exports = {
  extractDouyinSsrVideo,
}
