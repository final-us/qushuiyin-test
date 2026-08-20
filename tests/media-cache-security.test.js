const test = require('node:test')
const assert = require('node:assert/strict')
const { isPrivateAddress, resolvePublicUrl } = require('../cloudfunctions/mediaCache/network')

test('媒体中转拒绝私网和本机地址', () => {
  assert.equal(isPrivateAddress('127.0.0.1'), true)
  assert.equal(isPrivateAddress('10.0.0.8'), true)
  assert.equal(isPrivateAddress('169.254.169.254'), true)
  assert.equal(isPrivateAddress('::1'), true)
  assert.equal(isPrivateAddress('8.8.8.8'), false)
})

test('媒体中转拒绝 HTTP 和携带账号信息的地址', async () => {
  await assert.rejects(resolvePublicUrl('http://example.com/video.mp4'), /HTTPS/)
  await assert.rejects(resolvePublicUrl('https://user:pass@example.com/video.mp4'), /账号信息/)
})
