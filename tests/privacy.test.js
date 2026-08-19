const test = require('node:test')
const assert = require('node:assert/strict')
const privacy = require('../utils/privacy')

test('隐私授权接口可用时等待用户同意', async () => {
  global.wx = {
    requirePrivacyAuthorize({ success }) { success() },
  }
  try {
    assert.equal(await privacy.ensurePrivacyAuthorization(), true)
  } finally {
    delete global.wx
  }
})

test('用户拒绝隐私授权时返回 false', async () => {
  global.wx = {
    requirePrivacyAuthorize({ fail }) { fail() },
  }
  try {
    assert.equal(await privacy.ensurePrivacyAuthorization(), false)
  } finally {
    delete global.wx
  }
})
