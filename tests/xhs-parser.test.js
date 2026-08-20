const test = require('node:test')
const assert = require('node:assert/strict')
const { extractXhsSsr } = require('../cloudfunctions/parseUrl/xhsSsr')
const { extractUrl } = require('../cloudfunctions/parseUrl/shareLink')

test('识别小红书复制文案、无协议短链并自动升级 HTTPS', () => {
  assert.equal(
    extractUrl('88 复制后打开小红书 http://xhslink.com/o/AbC123  查看笔记'),
    'https://xhslink.com/o/AbC123'
  )
  assert.equal(
    extractUrl('打开小红书查看 xhslink.com/m/1gJ5tOG6M1b'),
    'https://xhslink.com/m/1gJ5tOG6M1b'
  )
  assert.equal(
    extractUrl('复制后打开小红书 http://xhslink.cn/o/AbC123 查看笔记'),
    'https://xhslink.cn/o/AbC123'
  )
  assert.equal(
    extractUrl('打开小红书查看 xhslink.cn/m/1gJ5tOG6M1b'),
    'https://xhslink.cn/m/1gJ5tOG6M1b'
  )
  assert.match(
    extractUrl('https://www.xiaohongshu.com/explore/1234567890abcdef12345678?xsec_token=test'),
    /xsec_token=test/
  )
})

test('解析小红书新版 INITIAL_STATE 图文笔记', () => {
  const state = {
    note: {
      noteDetailMap: {
        id1: {
          note: {
            noteId: 'id1',
            title: '公开图文笔记',
            imageList: [
              { urlDefault: 'https://sns-img.example.com/one' },
              { url: 'https://sns-img.example.com/two' },
            ],
          },
        },
      },
    },
  }
  const html = '<script>window.__INITIAL_STATE__=' + JSON.stringify(state) + '</script>'
  const result = extractXhsSsr(html)

  assert.equal(result.type, 'images')
  assert.equal(result.title, '公开图文笔记')
  assert.deepEqual(result.images, [
    'https://sns-img.example.com/one',
    'https://sns-img.example.com/two',
  ])
})

test('解析小红书新版 INITIAL_STATE 视频并优先 H.264', () => {
  const state = {
    note: {
      noteDetailMap: {
        id2: {
          note: {
            noteId: 'id2',
            desc: '公开视频笔记',
            imageList: [{ urlDefault: 'https://sns-img.example.com/cover' }],
            video: {
              media: {
                stream: {
                  h265: [{ masterUrl: 'https://sns-video.example.com/h265', width: 2160 }],
                  h264: [{ masterUrl: 'https://sns-video.example.com/h264', width: 1080 }],
                },
              },
            },
          },
        },
      },
    },
  }
  const html = '<script>window.__INITIAL_STATE__=' + JSON.stringify(state) + '</script>'
  const result = extractXhsSsr(html)

  assert.equal(result.type, 'video')
  assert.equal(result.url, 'https://sns-video.example.com/h264')
  assert.equal(result.cover, 'https://sns-img.example.com/cover')
})