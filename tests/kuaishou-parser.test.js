const test = require('node:test')
const assert = require('node:assert/strict')
const { extractKuaishou } = require('../cloudfunctions/parseUrl/kuaishou')

test('解析快手视频直链和标题', () => {
  const body = JSON.stringify({
    photoUrl: 'https://video.kwaicdn.com/demo.mp4',
    coverUrl: 'https://img.kwaicdn.com/cover.jpg',
    caption: '公开视频',
  })
  const result = extractKuaishou(body, 'https://www.kuaishou.com/short-video/demo')

  assert.equal(result.type, 'video')
  assert.equal(result.url, 'https://video.kwaicdn.com/demo.mp4')
  assert.equal(result.title, '公开视频')
})

test('解析快手图集并去重', () => {
  const body = '{"url":"https://img.kwaicdn.com/1.jpg","url":"https://img.kwaicdn.com/1.jpg","url":"https://img.kwaicdn.com/2.webp"}'
  const result = extractKuaishou(body, 'https://www.kuaishou.com/short-video/demo')

  assert.equal(result.type, 'images')
  assert.deepEqual(result.images, [
    'https://img.kwaicdn.com/1.jpg',
    'https://img.kwaicdn.com/2.webp',
  ])
})
