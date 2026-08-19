const test = require('node:test')
const assert = require('node:assert/strict')

test('剩余时间不会显示为 1 小时 60 分钟', () => {
  global.wx = {}
  const now = 1700000000000
  const originalNow = Date.now
  Date.now = () => now
  try {
    delete require.cache[require.resolve('../utils/access')]
    const { formatRemaining } = require('../utils/access')
    assert.equal(formatRemaining(now + 119.5 * 60 * 1000), '剩余 2 小时')
  } finally {
    Date.now = originalNow
    delete global.wx
  }
})
