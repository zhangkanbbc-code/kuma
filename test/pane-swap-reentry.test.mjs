// 换掉整块面板的那一下，聚焦中的输入框被移出文档，Chromium 当场派发 change（改过值时）与 blur。
// 「改完即保存」的输入框会在处理函数里重画同一块面板；内层先换完，外层的 innerHTML 就抛
// NotFoundError（2026-12-24 玩家回报，资源面板的储备目标），光标也一起丢。
//
// 这里的 DOM 桩只模拟那一条：换 innerHTML 前先给里面聚焦的控件派发事件，
// 回来发现子节点已被换过就照浏览器抛错。提交口、保位、闸门全是真 kernel。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { clock, cut, dom, evaluate } from './fixtures/zi-refresh-runtime.mjs'
import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'

const setup = () => {
  const base = dom()
  const { document, Element, Input } = base
  let thrown = 0
  class Pane extends Element {
    set innerHTML(html) {
      const before = this.children[0]
      const active = document.activeElement
      if (before && active !== document.body && this.contains(active)) {
        document.activeElement = document.body
        if (active.dirty) active.emit('change')
        active.emit('blur')
        if (this.children[0] !== before) {
          thrown++
          throw Object.assign(new Error('The node to be removed is no longer a child of this node.'), { name: 'NotFoundError' })
        }
      }
      for (const child of this.children) child.isConnected = false
      this.children = []
      this._html = html
      this.writes++
      const app = this.appendChild(new Element('DIV', 'app'))
      const value = /value="([^"]*)"/.exec(html)
      if (value) {
        const input = app.appendChild(new Input('INPUT', 'note', { keep: 'note' }))
        input.value = value[1]
      }
      this.textContent = html.replace(/<[^>]*>/g, '')
    }
    get innerHTML() { return this._html }
  }
  const timer = clock()
  const kernel = runtimeHost().extract('src/renderer/kernel.ts',
    ['deferPassive', 'commitPaneHtml', 'applyPaneHtml', 'swapPaneHtml', 'withViewStateKept'], {
      ...base, ...timer,
      timedRun: (_tag, run) => run(), safeEach: (_tag, rows, run) => rows.forEach(run),
    }).api
  const pane = new Pane('DIV')
  document.body.appendChild(pane)
  return { ...base, kernel, pane, timer, thrown: () => thrown }
}

const scene = (kind, draw) => {
  const env = setup()
  const { kernel, pane, document } = env
  const state = { saved: '', tick: 0, binds: 0, draws: 0 }
  const html = () => `<div class="app"><b>${state.tick}|${state.saved}</b><input value="${state.saved}"></div>`
  const render = () => {
    state.draws++
    if (!draw(kernel, pane, html())) return
    state.binds++
    const input = pane.querySelector('.note')
    input.addEventListener(kind, () => { state.saved = input.value; state.again(render) })
  }
  state.again = (run) => run()
  render()
  const input = pane.querySelector('.note')
  input.focus()
  input.value = '12'
  input.dirty = true
  return { ...env, state, render, document }
}

const WAYS = {
  commitPaneHtml: (kernel, pane, html) => kernel.commitPaneHtml(pane, 'k', html),
  applyPaneHtml: (kernel, pane, html) => {
    let done = false
    kernel.withViewStateKept(pane, () => { done = kernel.applyPaneHtml(pane, 'k', html) })
    return done
  },
  swapPaneHtml: (kernel, pane, html) => {
    let done = false
    kernel.withViewStateKept(pane, () => { done = kernel.swapPaneHtml(pane, html) })
    return done
  },
}

for (const [way, draw] of Object.entries(WAYS)) {
  for (const kind of ['blur', 'change']) {
    test(`${way}：换面板时 ${kind} 里又重画同一块，不抛错、画面是最新、光标还在`, () => {
      const { state, render, pane, document, thrown } = scene(kind, draw)
      state.tick = 1
      render()
      assert.equal(thrown(), 0)
      assert.equal(state.saved, '12', '打的字照样存下')
      assert.equal(pane.textContent, '1|12', '落到画面上的是后算出来的那份')
      const now = pane.querySelector('.note')
      assert.equal(document.activeElement, now, '光标还在新输入框里')
      assert.equal(now.value, '12')
      assert.equal(state.binds, 2, '首次一次、这次一次：重入那次不许绑')
      // 绑的是最终留在画面上的那个输入框
      now.value = '123'
      now.emit(kind)
      assert.equal(state.saved, '123')
    })
  }
}

test('重入那次走被动闸门也一样', () => {
  const env = scene('change', WAYS.commitPaneHtml)
  env.state.again = (run) => env.kernel.deferPassive(env.pane, 'k', run)
  env.state.tick = 1
  env.render()
  assert.equal(env.thrown(), 0)
  assert.equal(env.pane.textContent, '1|12')
})

test('记住的是真正留在画面上的那份：同样的输出不再换，外层那份旧输出要能换回去', () => {
  for (const way of ['commitPaneHtml', 'applyPaneHtml']) {
    const { kernel, pane } = setup()
    kernel[way](pane, 'k', '<input value="">旧')
    const input = pane.querySelector('.note')
    input.addEventListener('blur', () => kernel[way](pane, 'k', '<b>后来</b>'))
    input.focus()
    assert.equal(kernel[way](pane, 'k', '<b>外层</b>'), true)
    assert.equal(pane.textContent, '后来')
    const writes = pane.writes
    assert.equal(kernel[way](pane, 'k', '<b>后来</b>'), false, `${way}：与画面相同，不换`)
    assert.equal(pane.writes, writes)
    assert.equal(kernel[way](pane, 'k', '<b>外层</b>'), true, `${way}：与画面不同，要换`)
    assert.equal(pane.textContent, '外层')
  }
})

test('连着重入两次取最后一次；重入那份与旧画面相同也不能丢；inside 跟着最后那份走', () => {
  const { kernel, pane } = setup()
  const first = '<input value="">旧'
  const calls = []
  kernel.commitPaneHtml(pane, 'k', first)
  let input = pane.querySelector('.note')
  input.dirty = true
  input.addEventListener('change', () => assert.equal(kernel.commitPaneHtml(pane, 'k', '<b>中间</b>', () => calls.push('中间')), false))
  input.addEventListener('blur', () => assert.equal(kernel.commitPaneHtml(pane, 'k', '<b>最后</b>', () => calls.push('最后')), false))
  input.focus()
  kernel.commitPaneHtml(pane, 'k', '<b>外层</b>', () => calls.push('外层'))
  assert.equal(pane.textContent, '最后')
  assert.deepEqual(calls, ['最后'])

  // 处理函数算出来的恰好还是换之前那份：画面要落回那份，不是留在外层那份
  kernel.commitPaneHtml(pane, 'k', first)
  input = pane.querySelector('.note')
  input.addEventListener('blur', () => kernel.commitPaneHtml(pane, 'k', first))
  input.focus()
  kernel.commitPaneHtml(pane, 'k', '<b>外层</b>')
  assert.equal(pane.textContent, '旧')
})

test('还原焦点时又引出的提交，记忆不被外层盖回旧的', () => {
  const { kernel, pane, Input } = setup()
  kernel.commitPaneHtml(pane, 'k', '<input value="">旧')
  pane.querySelector('.note').focus()
  const focus = Input.prototype.focus
  let once = true
  Input.prototype.focus = function () {
    focus.call(this)
    if (once) { once = false; kernel.commitPaneHtml(pane, 'k', '<b>还原时</b>') }
  }
  try { kernel.commitPaneHtml(pane, 'k', '<input value="">外层') } finally { Input.prototype.focus = focus }
  assert.equal(pane.textContent, '还原时')
  assert.equal(kernel.commitPaneHtml(pane, 'k', '<input value="">外层'), true, '画面已不是外层那份，不许被判成没变')
})

test('换面板途中抛错也要收尾：这块面板下次照常能换', () => {
  const { kernel, pane } = setup()
  kernel.commitPaneHtml(pane, 'k', '<b>一</b>')
  const input = pane.children[0].appendChild(new (pane.children[0].constructor)('INPUT', 'x'))
  input.addEventListener('blur', () => { throw new Error('处理函数自己的错') })
  input.focus()
  assert.throws(() => kernel.commitPaneHtml(pane, 'k', '<b>二</b>'), /处理函数自己的错/)
  assert.equal(kernel.commitPaneHtml(pane, 'k', '<b>三</b>'), true)
  assert.equal(pane.textContent, '三')
})

test('储备目标：正在改数值时来了新数据，不重画、不把打了一半的数存下；改完一次补上', () => {
  const source = fs.readFileSync(new URL('../src/renderer/modules/zi.ts', import.meta.url), 'utf8')
  const code = cut(source, 'let targetInput', '\nconst render = (force = false)')
  const guard = cut(source, 'const render = (force = false)', '  void refreshSenkaRewards()')
  const { document, Element, Input } = dom()
  document.createElement = () => {
    const input = new Input('INPUT')
    input.select = () => {}
    return input
  }
  const saves = []
  const pane = new Element('DIV')
  Element.prototype.replaceWith = function (next) { this.parent.children = [next]; next.parent = this.parent }
  const cell = pane.appendChild(new Element('SPAN', 'tg-edit', { target: '3' }))
  let active = true
  pane.classList = { contains: () => active }
  const api = evaluate(`let refreshPending = false\n${code}\n${guard}\n  draws.push(1)\n}`, {
    document, pane, draws: [], TARGETS_KEY: 'k', targetOverrides: {}, getTargets: () => ({ 3: 300000 }),
    uiSet: (_key, value) => saves.push(value),
  }, 'return { editTarget, render, draws, pending: () => refreshPending }')

  api.editTarget(cell)
  const input = pane.children[0]
  assert.equal(document.activeElement, input)
  assert.equal(input.value, '300000')
  input.value = '25'
  api.render()
  assert.equal(api.draws.length, 0, '编辑中不重画')
  assert.deepEqual(saves, [])

  input.value = '250000'
  document.activeElement = document.body
  input.emit('blur')
  assert.deepEqual(saves, [{ 3: 250000 }])
  assert.equal(api.draws.length, 1, '改完当场补画')
  assert.equal(pane.children[0], cell, '输入框换回原来的格子')
  input.emit('blur')
  assert.equal(saves.length, 1, '同一次编辑只存一次')

  // Esc 放弃：不存，照样补画，框不许留在画面上
  api.editTarget(cell)
  pane.children[0].value = '7'
  pane.children[0].emit('keydown', { key: 'Escape' })
  assert.equal(saves.length, 1)
  assert.equal(api.draws.length, 2)
  assert.equal(pane.children[0], cell)

  // 编辑途中面板被切走：画不了，要记下来等切回时补
  api.editTarget(cell)
  api.render()
  active = false
  document.activeElement = document.body
  pane.children[0].emit('blur')
  assert.equal(api.draws.length, 2)
  assert.equal(api.pending(), true)
  assert.equal(pane.children[0], cell)
  active = true

  // 没等到失焦、焦点却已不在框里：不许把面板冻住
  api.editTarget(cell)
  document.activeElement = document.body
  api.render()
  assert.equal(api.draws.length, 3)
})
