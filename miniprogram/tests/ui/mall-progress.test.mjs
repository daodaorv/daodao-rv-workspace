import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const progressUrl = '/pages/mall-sub/progress'
const cleared = 'auth-session-cleared'
const appointmentCancelled = 'mall:viewing-appointment-cancelled'
const listingId = '车源-1'
const slotId = 'slot-1'
const cancelledReceipt = (id, fields = {}) => ({ id, listingId, slotId, status: 'cancelled', ...fields })
const visitor = ''
const accountA = 'session-sentinel-a'
const accountB = 'session-sentinel-b'
const idleIntent = { busy: false, message: '', success: '' }
const uncertainIntent = { ...idleIntent, uncertain: true, message: '未能确认提交结果，请先查看本人进度' }
const idleSell = { busy: false, message: '', success: false, locked: false, canRetry: false }
const emptyProgress = { phase: 'loggedOut', leads: [], appointments: [], applications: [], cancelling: false, message: '' }
const flush = () => new Promise(resolve => setImmediate(resolve))

function fixture(page, bindings, { api = {}, session = visitor, real = false, listing = '车源 1' } = {}) {
  const source = readFileSync(new URL(`../../pages/${page}.vue`, import.meta.url), 'utf8')
  const hooks = new Map()
  const events = new Map()
  const calls = []
  let publish
  let dependencies
  let modal
  let picker
  let account = session
  const record = name => (...args) => { calls.push([name, ...args]) }
  const methods = Object.fromEntries(
    ['show', 'hide', 'dispose', 'lead', 'appointment', 'submit', 'retryImages', 'retry', 'cancel'].map(name => [name, record(name)])
  )
  const factory = options => {
    dependencies = options
    publish = options.onChange
    return methods
  }
  const uni = {
    navigateTo: record('navigateTo'), navigateBack: record('navigateBack'), showToast: record('showToast'),
    showModal(options) { modal = options }, chooseImage(options) { picker = options },
    getStorageSync(key) {
      if (key === 'token') return account
      if (key === 'userInfo') return account ? { id: account } : undefined
    },
    $on: (event, callback) => events.set(event, callback),
    $emit: record('emit'),
    $off(event, callback) { assert.equal(events.get(event), callback); events.delete(event) }
  }
  const context = {
    uni,
    console: { log: record('log'), warn: record('warn'), error: record('error') },
    ref: value => ({ value }),
    computed: getter => ({ get value() { return getter() } }),
    getCurrentPages: () => [{ options: { id: listing } }],
    requireLogin: route => { record('login')(route); return Boolean(account) },
    AUTH_SESSION_CLEARED_EVENT: cleared,
    createMallSession: () => () => account,
    createMallIntent: factory, createMallSell: factory, createMallProgress: factory,
    getMyMallProgress: record('getMyMallProgress'), cancelViewingAppointment: record('cancelViewingAppointment'),
    submitMallLead: record('submitMallLead'), submitViewingAppointment: record('submitViewingAppointment'),
    submitSellApplication: record('submitSellApplication'), uploadSellApplicationImage: record('uploadSellApplicationImage'),
    ...api
  }
  for (const hook of ['onMounted', 'onShow', 'onHide', 'onUnload', 'onShareAppMessage']) {
    context[hook] = fn => hooks.set(hook, fn)
  }
  if (real) {
    for (const [file, exports] of [
      ['mall-intent', ['createMallIntent', 'createMallSell']],
      ['mall-progress', ['createMallProgress', 'createMallSession']]
    ]) {
      const text = readFileSync(new URL(`../../utils/${file}.ts`, import.meta.url), 'utf8')
      const script = stripTypeScriptTypes(text.replace(/^export /gm, ''))
      Object.assign(context, runInNewContext(`${script}\n;({ ${exports.join(', ')} })`, { uni }))
    }
  }
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1].replace(/^import [^\r\n]*\r?\n/gm, '')
  const exposed = runInNewContext(`${stripTypeScriptTypes(script)}\n;({ ${bindings} })`, context)
  return {
    ...exposed,
    template: source.slice(0, source.indexOf('<script')),
    calls,
    events,
    change: value => publish(value),
    get dependencies() { return dependencies },
    hook: name => hooks.get(name)?.(),
    switchTo: value => { account = value },
    clear: () => events.get(cleared)?.(),
    get modal() { return modal },
    get picker() { return picker }
  }
}

function names(fixture) { return fixture.calls.map(([name]) => name) }
function plain(value) { return JSON.parse(JSON.stringify(value)) }

test('取消事件只传四个约定字段，详情按释放结果刷新选槽并在卸载时解绑', async () => {
  const progress = fixture('mall-sub/progress', '', { session: accountA })
  let accepted = false
  let loads = 0
  const detail = fixture('mall-sub/detail', 'selectedSlot, selectSlot, appointment, intent', {
    session: accountA,
    api: { getMallViewingSlots: async () => {
      loads++
      assert.equal(names(detail).at(-1), loads === 1 ? 'show' : 'release')
      return { items: [{ id: 'slot', remaining: 1 }] }
    } }
  })
  detail.intent.releaseCancelled = payload => { detail.calls.push(['release', payload]); return accepted }
  detail.hook('onShow')
  const deliver = id => {
    progress.dependencies.onCancelled(cancelledReceipt(id, { accountId: accountA, session: accountA, idempotencyKey: 'private', extra: true }))
    const event = progress.calls.at(-1)
    assert.deepEqual(plain(event), ['emit', appointmentCancelled, cancelledReceipt(id)])
    detail.events.get(appointmentCancelled)(event[2])
    assert.equal(detail.calls.findLast(([name]) => name === 'release')[1], event[2])
  }
  detail.selectSlot({ detail: { value: 2 } })
  deliver('unrelated')
  assert.equal(detail.selectedSlot.value, 1)
  assert.equal(loads, 0)
  detail.hook('onHide')
  accepted = true
  deliver('appointment-1')
  assert.equal(detail.selectedSlot.value, -1)
  assert.equal(loads, 0)
  detail.hook('onShow')
  await flush()
  assert.equal(loads, 1)
  detail.appointment()
  assert.equal(names(detail).includes('appointment'), false)
  detail.selectSlot({ detail: { value: 1 } })
  detail.appointment()
  assert.deepEqual(detail.calls.at(-1), ['appointment', '车源 1', 'slot'])
  deliver('appointment-2')
  await flush()
  assert.equal(loads, 2)
  assert.equal(detail.selectedSlot.value, -1)
  for (const clearSession of [false, true]) {
    detail.hook('onHide')
    deliver('appointment-old')
    detail.switchTo(clearSession ? visitor : accountB)
    if (clearSession) detail.clear()
    detail.hook('onShow')
    assert.equal(loads, 2)
  }
  detail.hook('onUnload')
  assert.equal(detail.events.size, 0)
})

test('商城入口位于所有车源状态之前，直接导航并保留原入口', () => {
  for (const account of [visitor, accountA]) {
    const page = fixture('mall/index', 'openProgress, entries, visibleEntries, loading, error, items', { session: account })
    assert.match(page.template, /<button[^>]+@tap="openProgress">我的咨询进度<\/button>[\s\S]*?<view v-if="loading"/)
    for (const [loading, error, items] of [[true, '', []], [false, '失败', []], [false, '', []], [false, '', [{ id: '1' }]]]) {
      page.loading.value = loading
      page.error.value = error
      page.items.value = items
      page.openProgress()
    }
    assert.deepEqual(names(page), Array(4).fill('navigateTo'))
    assert.ok(page.calls.every(([, options]) => options.url === progressUrl))
    assert.deepEqual(Array.from(page.entries, entry => entry.title), ['新车', '二手车', '卖车寄售', '房车配件', '维修保养'])
    assert.match(page.template, /v-for="entry in visibleEntries"/)
    assert.doesNotMatch(page.template, /v-for="entry in entries"|房车配件|维修保养/)
    assert.deepEqual(Array.from(page.visibleEntries, entry => entry.title), ['新车', '二手车', '卖车寄售'])
    assert.ok(page.entries.slice(3).every(entry => entry.visible === false && !page.visibleEntries.includes(entry)))
    page.entries[2].action()
    page.entries[3].action()
    page.entries[4].action()
    assert.equal(page.calls[4][1].url, '/pages/mall-sub/sell')
    assert.deepEqual(page.calls.slice(5).map(([, options]) => options.title), ['房车配件即将开放', '维修保养即将开放'])
  }
})

test('详情登录取消不提交，成功才开放手动入口，预约刷新时段', async () => {
  let loads = 0
  const slot = { id: 'slot', remaining: 1 }
  const page = fixture('mall-sub/detail', 'lead, appointment, openProgress, showSlots, slots, selectedSlot', {
    api: { getMallViewingSlots: async () => { loads++; return { items: [slot] } } }
  })
  assert.match(page.template, /v-if="intentState.success \|\| intentState.uncertain" @tap="openProgress"/)
  assert.equal([...page.template.matchAll(/\{\{ intentState\.message \}\}/g)].length, 1)
  assert.doesNotMatch(page.template, /咨询已提交|看车预约已提交/)
  page.hook('onShow')
  page.lead()
  page.hook('onHide')
  page.hook('onShow')
  assert.deepEqual(names(page), ['show', 'login', 'hide', 'show'])
  assert.equal(page.calls[1][1], '/pages/mall-sub/detail?id=%E8%BD%A6%E6%BA%90%201')
  await page.showSlots()
  page.appointment()
  assert.equal(names(page).includes('appointment'), false)
  assert.equal(names(page).includes('navigateTo'), false)
  page.switchTo(accountA)
  page.hook('onShow')
  page.lead()
  page.change({ ...idleIntent, busy: true })
  page.lead()
  page.openProgress()
  assert.equal(names(page).filter(name => name === 'lead').length, 1)
  assert.equal(names(page).includes('navigateTo'), false)
  page.change({ ...idleIntent, success: 'lead' })
  assert.equal(names(page).includes('navigateTo'), false)
  page.openProgress()
  await page.showSlots()
  page.appointment()
  assert.deepEqual(page.calls.at(-1), ['appointment', '车源 1', 'slot'])
  page.change({ ...idleIntent, success: 'appointment' })
  await flush()
  assert.equal(loads, 3)
  assert.equal(names(page).filter(name => name === 'navigateTo').length, 1)
  page.switchTo(visitor)
  page.clear()
  assert.equal(page.slots.value.length, 0)
  assert.equal(page.selectedSlot.value, 0)
  assert.deepEqual(names(page).slice(-2), ['hide', 'show'])
  page.hook('onUnload')
  assert.equal(page.events.size, 0)
  assert.deepEqual(page.calls.at(-1), ['dispose'])
})

test('详情在退出、切号或离开后丢弃迟到时段', async () => {
  let resolve
  const page = fixture('mall-sub/detail', 'showSlots, slots, slotsVisible', {
    session: accountA, api: { getMallViewingSlots: () => new Promise(done => { resolve = done }) }
  })
  page.hook('onShow')
  const request = page.showSlots()
  page.switchTo(accountB)
  page.clear()
  resolve({ items: [{ id: 'previous', remaining: 1 }] })
  await request
  assert.equal(page.slots.value.length, 0)
  assert.equal(page.slotsVisible.value, false)
  page.hook('onHide')
  page.clear()
  assert.deepEqual(names(page).slice(-2), ['hide', 'hide'])
})

test('详情回执未知时仅提示一次，手动查看进度且不刷新时段', () => {
  let loads = 0
  const page = fixture('mall-sub/detail', 'intentState, openProgress', {
    session: accountA,
    api: { getMallViewingSlots: async () => { loads++; return { items: [] } } }
  })
  page.hook('onShow')
  page.change({ ...idleIntent, message: uncertainIntent.message })
  page.openProgress()
  assert.equal(names(page).includes('navigateTo'), false)

  page.change(uncertainIntent)
  assert.deepEqual(plain(page.intentState.value), uncertainIntent)
  assert.match(page.template, /v-if="intentState.success \|\| intentState.uncertain" @tap="openProgress">\{\{ intentState.uncertain \? '查看进度' : '查看咨询进度' \}\}/)
  assert.equal([...page.template.matchAll(/\{\{ intentState\.message \}\}/g)].length, 1)
  assert.doesNotMatch(page.template, /咨询已提交|看车预约已提交|未能确认提交结果/)
  assert.equal(names(page).includes('navigateTo'), false)
  assert.equal(loads, 0)
  page.openProgress()
  assert.deepEqual(plain(page.calls.filter(([name]) => name === 'navigateTo')), [['navigateTo', { url: progressUrl }]])
  assert.equal(loads, 0)
})

test('卖车按状态锁定表单，失败只重试图片，提交成功后手动查看进度', () => {
  const page = fixture('mall-sub/sell', 'submit, chooseImage, retryImages, openProgress, formDisabled, resultUnknown, brandModelText, phone, images')
  assert.match(page.template, /<textarea[^>]+:disabled="formDisabled"/)
  assert.match(page.template, /<input[^>]+:disabled="formDisabled"/)
  assert.match(page.template, /v-if="state.canRetry">卖车意向已提交，部分图片上传失败，请重试/)
  assert.match(page.template, /v-else-if="state.success">卖车意向已提交/)
  assert.match(page.template, /v-if="state.success \|\| state.canRetry" @tap="openProgress"/)
  assert.match(page.template, /v-else-if="resultUnknown" @tap="openProgress">查看进度/)
  assert.match(page.template, /v-else-if="resultUnknown">未能确认提交结果，请先查看进度，避免重复提交。/)
  page.hook('onShow')
  page.brandModelText.value = '合成车辆'
  page.phone.value = '00000000000'
  page.submit()
  page.hook('onHide')
  page.hook('onShow')
  assert.equal(names(page).includes('submit'), false)
  page.switchTo(accountA)
  page.hook('onShow')
  page.chooseImage()
  page.picker.success({ tempFilePaths: ['one', 'two'] })
  page.picker.complete()
  page.submit()
  assert.deepEqual(plain(page.calls.at(-1)), ['submit', { brandModelText: '合成车辆', phone: '00000000000', images: ['one', 'two'] }])
  page.change({ ...idleSell, busy: true, locked: true })
  page.submit()
  page.chooseImage()
  assert.equal(page.formDisabled.value, true)
  page.openProgress()
  assert.equal(names(page).includes('navigateTo'), false)
  page.change({ ...idleSell, locked: true, canRetry: true })
  page.submit()
  page.retryImages()
  assert.equal(names(page).filter(name => name === 'submit').length, 1)
  assert.deepEqual(page.calls.at(-1), ['retryImages'])
  page.openProgress()
  page.change({ ...idleSell, locked: true, success: true })
  assert.equal(names(page).filter(name => name === 'navigateTo').length, 1)
  page.openProgress()
  assert.equal(names(page).includes('navigateBack'), false)
  page.change({ ...idleSell, locked: true, message: '未能确认提交结果，请先查看本人进度，避免重复提交' })
  assert.equal(page.resultUnknown.value, true)
  assert.equal(page.formDisabled.value, true)
  page.submit()
  page.retryImages()
  page.openProgress()
  assert.equal(names(page).filter(name => name === 'submit').length, 1)
  assert.equal(names(page).filter(name => name === 'retryImages').length, 1)
  assert.equal(page.calls.at(-1)[1].url, progressUrl)
  page.switchTo(visitor)
  page.clear()
  assert.deepEqual([page.brandModelText.value, page.phone.value, page.images.value.length], ['', '', 0])
  assert.deepEqual(names(page).slice(-2), ['hide', 'show'])
  page.hook('onUnload')
  assert.equal(page.events.size, 0)
})

test('进度四态、三类最小字段、显式登录及取消接线', () => {
  const page = fixture('mall-sub/progress', 'state, groups, login, cancel')
  for (const phase of ['loggedOut', 'loading', 'error', 'ready']) assert.ok(page.template.includes(`state.phase === '${phase}'`))
  const row = { id: 'row', label: '待确认', time: '2026-12-24 10:00', canCancel: true }
  page.hook('onShow')
  assert.deepEqual(names(page), ['show'])
  page.login()
  assert.deepEqual(page.calls.at(-1), ['login', progressUrl])
  page.hook('onHide')
  page.hook('onShow')
  assert.equal(names(page).includes('navigateTo'), false)
  page.switchTo(accountA)
  page.change({ ...emptyProgress, phase: 'ready', leads: [row], appointments: [row], applications: [row] })
  assert.deepEqual(Array.from(page.groups.value, group => [group.title, group.cancellable]), [['咨询记录', false], ['看车预约', true], ['卖车意向', false]])
  assert.deepEqual([...new Set([...page.template.matchAll(/\brow\.(\w+)/g)].map(match => match[1]))].sort(), ['canCancel', 'id', 'label', 'time'])
  assert.match(page.template, /:disabled="state.cancelling"/)
  assert.match(page.template, /@tap="progress.retry\(\)"/)
  page.cancel(row.id)
  page.change({ ...page.state.value, cancelling: true })
  page.cancel(row.id)
  assert.deepEqual(page.calls.filter(([name]) => name === 'cancel'), [['cancel', row.id]])
  page.switchTo(accountB)
  page.clear()
  assert.deepEqual(names(page).slice(-2), ['hide', 'show'])
  page.hook('onUnload')
  assert.equal(page.events.size, 0)
})

const realTools = ['mall-progress', 'mall-intent'].every(file => existsSync(new URL(`../../utils/${file}.ts`, import.meta.url)))
const realCancellation = realTools && readFileSync(new URL('../../utils/mall-progress.ts', import.meta.url), 'utf8').includes('MallCancelledAppointment')
if (realCancellation) {
  for (const replayStatus of ['cancelled', 'confirmed']) {
    test(`未知创建回执经取消后由用户重约，旧键重放状态为 ${replayStatus}`, async () => {
      const keys = []
      const cancellation = cancelledReceipt('appointment-unknown')
      const appointment = { ...cancellation, startsAt: '2026-12-24T02:00:00Z', status: 'requested' }
      let available = true
      let loads = 0
      const detail = fixture('mall-sub/detail', 'appointment, intentState, selectedSlot, selectSlot, showSlots', {
        session: accountA, real: true, listing: listingId,
        api: {
          getMallViewingSlots: async () => {
            loads++
            return { items: available ? [{ id: slotId, remaining: 1 }] : [] }
          },
          submitViewingAppointment: async input => {
            assert.equal(input.listingId, listingId)
            assert.equal(input.slotId, slotId)
            keys.push(input.idempotencyKey)
            available = false
            if (keys.length === 1) throw new Error('模拟已落库但回执丢失')
            if (keys.length === 2) return {
              ...appointment,
              id: replayStatus === 'cancelled' ? appointment.id : 'appointment-still-active',
              status: replayStatus
            }
            assert.equal(keys.length, 3)
            return { ...appointment, id: 'appointment-rebooked' }
          }
        }
      })
      detail.hook('onShow')
      await detail.showSlots()
      detail.appointment()
      await flush()
      assert.deepEqual(plain(detail.intentState.value), uncertainIntent)
      detail.hook('onHide')

      const progress = fixture('mall-sub/progress', 'cancel', {
        session: accountA, real: true,
        api: {
          getMyMallProgress: async () => ({ leads: [], appointments: available ? [] : [appointment], applications: [] }),
          cancelViewingAppointment: async () => {
            available = true
            return { ...cancellation, session: accountA, idempotencyKey: keys[0], original: true }
          }
        }
      })
      progress.hook('onShow')
      await flush()
      progress.cancel(cancellation.id)
      progress.modal.success({ confirm: true })
      await flush()
      assert.deepEqual(plain(progress.calls), [['emit', appointmentCancelled, cancellation]])
      const deliver = detail.events.get(appointmentCancelled)
      deliver({ ...cancellation, listingId: '另一车源' })
      deliver({ ...cancellation, slotId: '另一时段' })
      assert.equal(detail.selectedSlot.value, 0)
      deliver(progress.calls[0][2])
      assert.equal(detail.selectedSlot.value, -1)
      assert.equal(loads, 1)
      detail.hook('onShow')
      await flush()
      assert.equal(loads, 2)
      detail.appointment()
      assert.equal(keys.length, 1)

      detail.selectSlot({ detail: { value: 1 } })
      detail.appointment()
      await flush()
      assert.equal(keys[1], keys[0])
      assert.equal(keys.length, replayStatus === 'cancelled' ? 3 : 2)
      if (replayStatus === 'cancelled') assert.notEqual(keys[2], keys[0])
      assert.equal(detail.intentState.value.success, 'appointment')
    })
  }

  test('取消回执迟到时切号或退出，不发送事件', async () => {
    const receipt = cancelledReceipt('late-cancel')
    for (const nextSession of [accountB, visitor]) {
      let finishCancel
      const page = fixture('mall-sub/progress', 'cancel', {
        session: accountA, real: true,
        api: {
          getMyMallProgress: async () => ({ leads: [], appointments: [{ ...receipt, status: 'requested', startsAt: '2026-12-24T02:00:00Z' }], applications: [] }),
          cancelViewingAppointment: () => new Promise(resolve => { finishCancel = resolve })
        }
      })
      page.hook('onShow')
      await flush()
      page.cancel(receipt.id)
      page.modal.success({ confirm: true })
      await flush()
      page.switchTo(nextSession)
      if (!nextSession) page.clear()
      finishCancel(receipt)
      await flush()
      assert.equal(names(page).includes('emit'), false)
    }
  })

  test('真实取消回执校验后才释放容量一的同槽预约，并使用新幂等键', async () => {
    const keys = []
    const slot = { id: 'slot-1', remaining: 1 }
    const appointment = { id: 'appointment-1', listingId, slotId, status: 'requested', startsAt: '2026-12-24T02:00:00Z' }
    let available = true
    const detail = fixture('mall-sub/detail', 'appointment, selectedSlot, selectSlot, showSlots', {
      session: accountA, real: true, listing: listingId,
      api: {
        getMallViewingSlots: async () => ({ items: available ? [slot] : [] }),
        submitViewingAppointment: async ({ idempotencyKey }) => {
          assert.equal(available, true)
          available = false
          keys.push(idempotencyKey)
          return { ...appointment, id: `appointment-${keys.length}` }
        }
      }
    })
    detail.hook('onShow')
    await detail.showSlots()
    detail.appointment()
    await flush()
    assert.equal(keys.length, 1)
    detail.hook('onHide')
    const progress = fixture('mall-sub/progress', 'cancel, state', {
      session: accountA, real: true,
      api: {
        getMyMallProgress: async () => ({ leads: [], appointments: available ? [] : [appointment], applications: [] }),
        cancelViewingAppointment: async id => {
          if (receipt instanceof Error) throw receipt
          if (receipt?.id === id && receipt.status === 'cancelled') available = true
          return receipt
        }
      }
    })
    let receipt
    for (const invalid of [undefined, {}, cancelledReceipt('other'), cancelledReceipt(appointment.id, { status: 'confirmed' }), new Error('模拟取消失败')]) {
      receipt = invalid
      progress.hook('onShow')
      await flush()
      progress.cancel(appointment.id)
      progress.modal.success({ confirm: true })
      await flush()
      assert.equal(progress.state.value.phase, 'error')
      assert.equal(names(progress).includes('emit'), false)
      assert.equal(available, false)
    }
    receipt = cancelledReceipt(appointment.id)
    progress.hook('onShow')
    await flush()
    progress.cancel(appointment.id)
    progress.modal.success({ confirm: true })
    await flush()
    assert.deepEqual(plain(progress.calls), [['emit', appointmentCancelled, receipt]])
    detail.events.get(appointmentCancelled)(cancelledReceipt('other-car-or-slot'))
    assert.equal(detail.selectedSlot.value, 0)
    detail.events.get(appointmentCancelled)(receipt)
    detail.hook('onShow')
    await flush()
    assert.equal(detail.selectedSlot.value, -1)
    detail.appointment()
    assert.equal(keys.length, 1)
    detail.selectSlot({ detail: { value: 1 } })
    detail.appointment()
    await flush()
    assert.equal(keys.length, 2)
    assert.notEqual(keys[0], keys[1])
  })
}
if (realTools) {
  test('真实详情工具发布一次成功文案，等待中的咨询结束后仍由用户导航', async () => {
    let resolveLead
    const page = fixture('mall-sub/detail', 'intentState, lead, openProgress', {
      session: accountA, real: true,
      api: { submitMallLead: () => new Promise(resolve => { resolveLead = resolve }) }
    })
    page.hook('onShow')
    page.lead()
    assert.equal(page.intentState.value.busy, true)
    assert.equal(page.intentState.value.success, '')
    resolveLead({ id: 'lead-1' })
    await flush()
    assert.equal(page.intentState.value.success, 'lead')
    assert.equal(page.intentState.value.message, '咨询已提交')
    assert.equal(names(page).includes('navigateTo'), false)
    page.openProgress()
    assert.equal(page.calls.at(-1)[1].url, progressUrl)
  })

  test('真实详情工具锁定未知咨询，同一时段预约重试复用原键', async () => {
    let leads = 0
    let loads = 0
    const keys = []
    const page = fixture('mall-sub/detail', 'intentState, lead, showSlots, appointment, openProgress', {
      session: accountA, real: true, listing: listingId,
      api: {
        submitMallLead: async () => { leads++; return { id: ' ' } },
        getMallViewingSlots: async () => { loads++; return { items: [{ id: 'slot-1', remaining: 1 }] } },
        submitViewingAppointment: async ({ idempotencyKey }) => {
          keys.push(idempotencyKey)
          if (keys.length === 1) throw new Error('模拟回执丢失')
          return { id: 'appointment-1', listingId, slotId, status: 'requested' }
        }
      }
    })
    page.hook('onShow')
    page.lead()
    await flush()
    assert.deepEqual(plain(page.intentState.value), uncertainIntent)
    page.hook('onHide')
    page.hook('onShow')
    page.lead()
    await flush()
    assert.equal(leads, 1)
    assert.deepEqual(plain(page.intentState.value), uncertainIntent)
    assert.equal(loads, 0)
    await page.showSlots()
    page.appointment()
    await flush()
    assert.deepEqual(plain(page.intentState.value), uncertainIntent)
    assert.equal(loads, 1)
    assert.equal(names(page).includes('navigateTo'), false)
    page.openProgress()
    assert.equal(page.calls.at(-1)[1].url, progressUrl)
    page.appointment()
    await flush()
    assert.equal(keys.length, 2)
    assert.ok(keys[0])
    assert.equal(keys[1], keys[0])
    assert.equal(page.intentState.value.success, 'appointment')
    assert.equal(loads, 2)
  })

  test('真实进度工具隔离早期账号响应，映射三类安全字段并锁定取消确认', async () => {
    const pending = []
    let cancels = 0
    const phone = 'phone-sentinel'
    const message = 'message-sentinel'
    const settlement = 'settlement-sentinel'
    const page = fixture('mall-sub/progress', 'state, groups, cancel, progress', {
      session: accountA, real: true,
      api: { getMyMallProgress: () => new Promise(resolve => pending.push(resolve)), cancelViewingAppointment: async id => {
        cancels++
        return cancelledReceipt(id)
      } }
    })
    const record = { id: 'id', status: 'submitted', createdAt: '2026-12-24T02:00:00.000Z', phone, message, settlement }
    page.hook('onShow')
    page.switchTo(accountB)
    page.clear()
    assert.equal(page.state.value.phase, 'loading')
    pending[0]({ leads: [{ ...record, id: 'old' }], appointments: [], applications: [] })
    await flush()
    assert.equal(page.state.value.phase, 'loading')
    pending[1]({ leads: [{ ...record, status: 'new' }], appointments: [{ ...record, listingId, slotId, status: 'requested', startsAt: record.createdAt }], applications: [record] })
    await flush()
    assert.deepEqual(Array.from(page.groups.value, group => group.rows[0].label), ['待跟进', '待确认', '已提交'])
    const ui = JSON.stringify([page.state.value, page.groups.value, page.calls, page.template])
    for (const sentinel of [accountA, accountB, phone, message, settlement]) assert.equal(ui.includes(sentinel), false)
    page.cancel('id')
    const cancelled = page.modal
    page.cancel('id')
    assert.equal(page.modal, cancelled)
    assert.equal(page.state.value.cancelling, true)
    cancelled.success({ confirm: false })
    await flush()
    assert.equal(cancels, 0)
    page.cancel('id')
    page.modal.success({ confirm: true })
    await flush()
    assert.equal(cancels, 1)
    assert.equal(pending.length, 3)
    pending[2]({ leads: null, appointments: [], applications: [] })
    await flush()
    assert.equal(page.state.value.phase, 'error')
    assert.equal(page.state.value.leads.length, 0)
  })

  test('真实卖车工具仅重试失败及未上传图片，整单只创建一次', async () => {
    const uploaded = []
    let submitted = 0
    const page = fixture('mall-sub/sell', 'submit, retryImages, brandModelText, phone, images, state', {
      session: accountA, real: true,
      api: {
        submitSellApplication: async () => { submitted++; return { id: 'id' } },
        uploadSellApplicationImage: async (_id, path) => {
          uploaded.push(path)
          if (uploaded.length === 2) throw new Error('模拟失败')
          return { assetId: 'asset' }
        }
      }
    })
    page.hook('onShow')
    page.brandModelText.value = '车辆'
    page.phone.value = '00000000000'
    page.images.value = ['A', 'B', 'C']
    page.submit()
    page.submit()
    await flush()
    assert.deepEqual(uploaded, ['A', 'B'])
    assert.equal(page.state.value.success, false)
    assert.equal(page.state.value.canRetry, true)
    assert.equal(page.state.value.locked, true)
    page.retryImages()
    await flush()
    assert.deepEqual(uploaded, ['A', 'B', 'B', 'C'])
    assert.equal(submitted, 1)
    assert.equal(page.state.value.success, true)
  })
}
