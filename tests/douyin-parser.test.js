const test = require('node:test')
const assert = require('node:assert/strict')
const { extractDouyinSsrVideo } = require('../cloudfunctions/parseUrl/douyinSsr')

test('解析新版抖音精选 SSR 数据并优先选择 H.264', () => {
  const videoModel = {
    video_list: [
      {
        main_url: 'https://v.example.com/h265',
        video_meta: { codec_type: 'h265', vwidth: 3840 },
      },
      {
        main_url: 'https://v.example.com/h264-720',
        video_meta: { codec_type: 'h264', vwidth: 1280 },
      },
      {
        main_url: 'https://v.example.com/h264-1080',
        video_meta: { codec_type: 'h264', vwidth: 1920 },
      },
    ],
  }
  const fixture = {
    data: {
      storeState: {
        detail: {
          videoData: {
            result: {
              title: '公开测试视频',
              cover_image_url: 'https://p.example.com/cover.jpg',
              video_model: JSON.stringify(videoModel),
            },
          },
        },
      },
    },
  }
  const html = '<script>window._SSR_DATA = ' + JSON.stringify(fixture) + '</script>'
  const result = extractDouyinSsrVideo(html)

  assert.equal(result.title, '公开测试视频')
  assert.equal(result.cover, 'https://p.example.com/cover.jpg')
  assert.equal(result.url, 'https://v.example.com/h264-1080')
})

test('页面没有新版 SSR 数据时返回 null', () => {
  assert.equal(extractDouyinSsrVideo('<html></html>'), null)
})
