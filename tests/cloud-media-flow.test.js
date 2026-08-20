const test = require('node:test')
const assert = require('node:assert/strict')

test('媒体中转结果保留原始地址并替换为云存储预览地址', async () => {
  const app = { globalData: {} }
  let pageConfig
  global.getApp = () => app
  global.Page = config => { pageConfig = config }
  global.wx = {
    reportEvent() {},
    cloud: {
      callFunction() {
        return Promise.resolve({
          result: {
            code: 0,
            data: {
              files: [
                { fileID: 'cloud://env/media-temp/a.jpg', tempFileURL: 'https://cloud.example.com/a.jpg' },
                { fileID: 'cloud://env/media-temp/b.jpg', tempFileURL: 'https://cloud.example.com/b.jpg' },
              ],
              expiresAt: '2026-08-19T12:00:00.000Z',
            },
          },
        })
      },
    },
  }

  try {
    delete require.cache[require.resolve('../pages/index/index')]
    require('../pages/index/index')
    const result = await pageConfig.prepareCloudMedia({
      type: 'images',
      source: 'https://xhslink.com/o/demo',
      cacheTicketId: 'ticket-1',
      url: '',
      images: ['https://origin.example.com/a.jpg', 'https://origin.example.com/b.jpg'],
    })

    assert.deepEqual(result.originalImages, [
      'https://origin.example.com/a.jpg',
      'https://origin.example.com/b.jpg',
    ])
    assert.deepEqual(result.cloudFileIds, [
      'cloud://env/media-temp/a.jpg',
      'cloud://env/media-temp/b.jpg',
    ])
    assert.deepEqual(result.images, [
      'https://cloud.example.com/a.jpg',
      'https://cloud.example.com/b.jpg',
    ])
  } finally {
    delete global.getApp
    delete global.Page
    delete global.wx
  }
})
