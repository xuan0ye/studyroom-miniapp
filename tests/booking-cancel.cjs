const fs = require('fs')
const vm = require('vm')
const path = require('path')
const assert = require('assert')
const root = path.resolve(__dirname, '..')
let message
const helper = fs.readFileSync(path.join(root, 'utils/response-message.js'), 'utf8').replace('export function', 'function')
vm.runInNewContext(helper + '\nresult.read=responseMessage', { result: { set read(fn) { message = fn } } })
for (const [input, expected] of [
  [{ data: { code: 200, msg: '已取消预约' } }, '已取消预约'],
  [{ code: 200, msg: '操作成功', data: '已取消预约' }, '已取消预约'],
  [{ msg: '该预约已使用，无法取消' }, '该预约已使用，无法取消'],
  [{ data: { other: {} } }, '默认提示'],
  [{ msg: { invalid: true }, data: {} }, '默认提示'],
  [null, '默认提示'], ['已取消锁座', '已取消锁座']
]) assert.strictEqual(message(input, '默认提示'), expected)
let intercept
const http = { setConfig(fn) { fn({}) }, interceptors: {
  request: { use() {} }, response: { use(success) { intercept = success } }
} }
const sandbox = { module: { exports: {} }, console,
  require(name) { return name.includes('server-capabilities') ? { recordLoginCapabilities() {} } : { prodHost: 'https://example.test' } },
  uni: { $u: { http }, setStorageSync() {} } }
vm.runInNewContext(fs.readFileSync(path.join(root, 'config/request.js'), 'utf8'), sandbox)
sandbox.module.exports({})
const script = fs.readFileSync(path.join(root, 'other_pages_mine/my_bookings/my_bookings.vue'), 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^[ \t]*import[^\n]+\n/gm, '').replace('export default', 'module.exports =')
async function scenario(raw, fail) {
  const toasts = [], dialogs = [], calls = []
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  const other = { id: '12', seatId: '102', seatNum: 10, status: 0 }
  const env = { module: { exports: {} }, console, responseMessage: message,
    cancelBooking(body) { calls.push(body); return pending.then(() => {
      if (fail) throw raw
      return intercept({ data: raw, config: { custom: { auth: true, catch: true } } })
    }) },
    myBookings: async () => ({ data: [other] }),
    uni: { showModal(options) { dialogs.push(options) }, $u: { toast(value) { assert.strictEqual(typeof value, 'string'); toasts.push(value) } } }
  }
  vm.runInNewContext(script, env)
  const component = env.module.exports
  const state = component.data()
  for (const [name, fn] of Object.entries(component.methods)) state[name] = fn.bind(state)
  state.list = [{ id: '11', seatId: '101', status: 0 }, other]
  state.cancelBooking(state.list[0])
  const action = dialogs[0].success({ confirm: true })
  assert.strictEqual(state.cancelLoading, '11')
  state.cancelBooking(state.list[0])
  assert.strictEqual(dialogs.length, 1, 'Pending cancellation must not be submitted twice')
  finish()
  await action
  await Promise.resolve()
  assert.strictEqual(calls.length, 1)
  assert.strictEqual(calls[0].id, '11')
  assert.strictEqual(state.cancelLoading, '')
  assert.strictEqual(toasts[0], fail ? raw.msg : '已取消预约')
  assert.strictEqual(state.list.length, fail ? 2 : 1)
  assert.strictEqual(state.list[state.list.length - 1].id, '12', 'Other seat must stay booked')
}
;(async () => {
  await scenario({ code: 200, msg: '已取消预约' }, false)
  await scenario({ code: 200, msg: '已取消预约', data: '已取消预约' }, false)
  await scenario({ code: 500, msg: '该预约已使用，无法取消' }, true)
  console.log('PASS - text-only messages; legacy and new response envelopes; repeat-submit guard; cancellation keeps the other seat; failed cancellation preserves bookings')
})().catch(error => { console.error(error); process.exit(1) })