import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

// 深海舰与深海装备的 id 同在 1500+ 段、会撞号（港湾棲姫 1573 ＝ 深海潜水下駄履き 1573）。
// 深海图鉴的详情按 abyssState.tab 决定去哪张表取 selected，所以任何一条跳进来的路由都得把页签切到自己那一卷，
// 否则停在「深海装备」页签时点深海舰链接，会拿舰 id 打开同号的装备（维护者 2026-12-02 报）。
// 切栏还要照点页签的规矩清掉搜索词、收起分类面板（两栏共用一个搜索框）。
// 路由登记是 ji.ts 顶层副作用，import 会起整套渲染层；这里用语法树抽出 open 方法与 enterAbyssTab，配替身真跑。
const file = new URL('../src/renderer/modules/ji.ts', import.meta.url)
const source = ts.createSourceFile('ji.ts', fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const routes = {}
let enterAbyssTab = null
const visit = (node) => {
  if (ts.isCallExpression(node) && node.expression.getText(source) === 'registerEntityRoute') {
    routes[node.arguments[0].text] = node.arguments[1]
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some((d) => d.name.getText(source) === 'enterAbyssTab')) {
    enterAbyssTab = node.getText(source)
  }
  ts.forEachChild(node, visit)
}
visit(source)

const openOf = (type) => {
  const method = routes[type].properties.find((prop) => prop.name?.getText(source) === 'open')
  assert.ok(method && ts.isMethodDeclaration(method), `${type} 路由缺 open`)
  assert.ok(enterAbyssTab, 'ji.ts 里找不到 enterAbyssTab')
  const js = ts.transpile(`${enterAbyssTab}\nfunction ${method.getText(source)}`, { target: ts.ScriptTarget.ES2022 })
  return (env) => new Function(
    'abyssalShips', 'abyssalEquips', 'abyssState', 'activateModule', 'render', 'showMissNotice', 'initialMore',
    `let missNotice = null, activeBook = '', moreCategoriesOpen = initialMore\n${js}\n` +
      'return (ref) => { open(ref); return { activeBook, moreCategoriesOpen } }',
  )(env.ships, env.equips, env.state, () => {}, () => { env.renders += 1 }, () => { env.missed += 1 }, env.more)
}

const collide = 1573
const envFrom = (tab) => ({
  ships: new Map([[collide, { api_id: collide, api_name: '港湾棲姫' }]]),
  equips: new Map([[collide, { api_id: collide, api_name: '深海潜水下駄履き' }]]),
  state: { tab, selected: 0, open: false, search: '下駄' },
  more: true,
  renders: 0,
  missed: 0,
})

test('深海舰路由：停在装备页签时点进来，切回深海舰页签再打开同号舰，搜索词与分类面板照点页签的规矩清掉', () => {
  const env = envFrom('equip')
  const after = openOf('abyssShip')(env)({ num: collide })
  assert.equal(after.activeBook, 'abyss')
  assert.deepEqual(env.state, { tab: 'ship', selected: collide, open: true, search: '' })
  assert.equal(after.moreCategoriesOpen, false)
  assert.equal(env.renders, 1)
})

test('深海装备路由：停在深海舰页签时点进来，切到装备页签再打开同号装备', () => {
  const env = envFrom('ship')
  const after = openOf('abyssEquip')(env)({ num: collide })
  assert.equal(after.activeBook, 'abyss')
  assert.deepEqual(env.state, { tab: 'equip', selected: collide, open: true, search: '' })
  assert.equal(after.moreCategoriesOpen, false)
  assert.equal(env.renders, 1)
})

test('已经在同一栏时只换选中，不动搜索词与分类面板', () => {
  const env = envFrom('ship')
  const after = openOf('abyssShip')(env)({ num: collide })
  assert.deepEqual(env.state, { tab: 'ship', selected: collide, open: true, search: '下駄' })
  assert.equal(after.moreCategoriesOpen, true)
})

test('深海舰路由：主数据里没有这只舰时不动页签与选中', () => {
  const env = envFrom('equip')
  env.ships.clear()
  openOf('abyssShip')(env)({ num: collide })
  assert.deepEqual(env.state, { tab: 'equip', selected: 0, open: false, search: '下駄' })
  assert.equal(env.missed, 1)
  assert.equal(env.renders, 0)
})
