const test = require('node:test')
const assert = require('node:assert/strict')
const { isAllowedHostname, isPrivateAddress, resolveAllowedUrl } = require('../cloudfunctions/parseUrl/security')

test('只允许支持平台及其子域名', () => {
  assert.equal(isAllowedHostname('v.douyin.com'), true)
  assert.equal(isAllowedHostname('douyin.cn'), true)
  assert.equal(isAllowedHostname('douyinvod.com'), true)
  assert.equal(isAllowedHostname('bytecdn.cn'), true)
  assert.equal(isAllowedHostname('kuaicdn.com'), true)
  assert.equal(isAllowedHostname('xhscdn.com'), true)
  assert.equal(isAllowedHostname('www.xiaohongshu.com'), true)
  assert.equal(isAllowedHostname('xiaohongshu.cn'), true)
  assert.equal(isAllowedHostname('xhslink.com'), true)
  assert.equal(isAllowedHostname('xhslink.cn'), true)
  assert.equal(isAllowedHostname('www.xhslink.cn'), true)
  assert.equal(isAllowedHostname('www.rednote.com'), true)
  assert.equal(isAllowedHostname('xhslink.cn.example.com'), false)
  assert.equal(isAllowedHostname('douyin.com.example.com'), false)
  assert.equal(isAllowedHostname('example.com'), false)
})

test('识别常见私网和本机地址', () => {
  assert.equal(isPrivateAddress('127.0.0.1'), true)
  assert.equal(isPrivateAddress('10.0.0.8'), true)
  assert.equal(isPrivateAddress('192.168.1.1'), true)
  assert.equal(isPrivateAddress('::1'), true)
  assert.equal(isPrivateAddress('8.8.8.8'), false)
})

test('拒绝非 HTTPS 和白名单外域名', async () => {
  await assert.rejects(resolveAllowedUrl('http://v.douyin.com/test'), /仅支持 HTTPS/)
  await assert.rejects(resolveAllowedUrl('https://example.com/test'), /暂不支持该域名/)
})