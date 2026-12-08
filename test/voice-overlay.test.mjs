import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

import voiceOverlay from '../dist/shared/voice-overlay.js'
import voiceText from '../dist/shared/voice-text.js'

const {
  applyVoiceOverlay,
  buildVoiceZhByJa,
  resolveFirstPartyAbyssZh,
  resolveFirstPartyVoiceZh,
  voiceOverlayAbyssJaIndex,
  voiceOverlayJaIndex,
} = voiceOverlay
const { isUntranslatedVoiceText } = voiceText

test('缺译判据只认空白与没有 CJK 的拉丁字母文本', () => {
  assert.equal(isUntranslatedVoiceText(''), true)
  assert.equal(isUntranslatedVoiceText(' \t\n'), true)
  assert.equal(isUntranslatedVoiceText('Burning Love!!'), true)
  assert.equal(isUntranslatedVoiceText('……'), false)
  assert.equal(isUntranslatedVoiceText('♪'), false)
  assert.equal(isUntranslatedVoiceText('开火！'), false)
})

test('v2 第一方优先覆盖（byJa 与 scoped），未接管行无缝回退上游，不改传入的上游行表', () => {
  const upstream = {
    78: [
      { key: '021-Atk1', scene: '攻击1', ja: ' Burning Love！！ ', zh: '上游旧译文' },
      { key: '021-Atk2', scene: '攻击2', ja: 'Open fire!', zh: '上游原有译文' },
      { key: '021-Sec1', scene: '秘书舰1', ja: '未接管的原文', zh: '保留的上游中文' },
    ],
  }
  const result = applyVoiceOverlay(
    upstream,
    {
      schemaVersion: 2,
      byJa: {
        'Openfire!': '第一方按句译文',
      },
      scoped: {
        'kcwiki-voice': {
          '021-Atk1': {
            ja: 'Burning Love！！',
            zh: '第一方精确覆写译文',
          },
        },
      },
    },
    'kcwiki-voice',
  )

  assert.equal(result.data[78][0].zh, '第一方精确覆写译文')
  assert.equal(result.data[78][1].zh, '第一方按句译文')
  assert.equal(result.data[78][2].zh, '保留的上游中文')
  // 不改传入的上游对象
  assert.equal(upstream[78][0].zh, '上游旧译文')
  assert.equal(upstream[78][1].zh, '上游原有译文')
  assert.deepEqual(result.appliedKeys, ['021-Atk1', '021-Atk2'])
  assert.deepEqual(result.retiredKeys, [])
  assert.deepEqual(result.warnings, [])
})

test('兼容 v1 entries 读取，且第一方优先覆盖上游已有中文（不再退役）', () => {
  const result = applyVoiceOverlay(
    {
      78: [{ key: '021-Atk1', scene: '攻击1', ja: 'Burning Love！！', zh: '燃烧的爱！！' }],
    },
    {
      schemaVersion: 1,
      entries: {
        '021-Atk1': {
          pack: 'kcwiki-voice',
          ja: 'Burning Love！！',
          zh: '第一方自译覆盖',
        },
      },
      byJa: [],
    },
    'kcwiki-voice',
  )

  assert.equal(result.data[78][0].zh, '第一方自译覆盖')
  assert.deepEqual(result.appliedKeys, ['021-Atk1'])
  assert.deepEqual(result.retiredKeys, [])
  assert.deepEqual(result.warnings, [])
})

test('scoped/entries 上游日文原文漂移时跳过并告警，原样保留上游译文', () => {
  const result = applyVoiceOverlay(
    {
      78: [{ key: '021-Atk1', scene: '攻击1', ja: 'Burning Love!', zh: '上游译文' }],
    },
    {
      schemaVersion: 2,
      byJa: {},
      scoped: {
        'kcwiki-voice': {
          '021-Atk1': {
            ja: 'Burning Love！！',
            zh: '燃烧的爱！！',
          },
        },
      },
    },
    'kcwiki-voice',
  )

  assert.equal(result.data[78][0].zh, '上游译文')
  assert.deepEqual(result.appliedKeys, [])
  assert.deepEqual(result.retiredKeys, [])
  assert.deepEqual(result.warnings, [
    {
      key: '021-Atk1',
      pack: 'kcwiki-voice',
      upstreamJa: 'Burning Love!',
      overlayJa: 'Burning Love！！',
    },
  ])
})

test('上游 ja 为空且 zh 误填日文时叠上译文；scoped 空 ja 锚定行跳过漂移校验', () => {
  const result = applyVoiceOverlay(
    {
      993: [
        {
          key: '593-DockMedDmg',
          scene: '中破入渠',
          ja: '',
          zh: 'やっべ、こりゃーダメだ。休むぜ～いいだろ？',
        },
        {
          key: '593-EmptyAnchor',
          scene: '空日文行',
          ja: '',
          zh: '上游旧中文',
        },
      ],
    },
    {
      schemaVersion: 2,
      byJa: {},
      scoped: {
        'kcwiki-voice': {
          '593-DockMedDmg': {
            ja: 'やっべ、こりゃーダメだ。休むぜ～いいだろ？',
            zh: '糟了，这下真不行了。让我歇会儿～可以吧？',
          },
          '593-EmptyAnchor': {
            ja: '',
            zh: '空日文锚定第一方译文',
          },
        },
      },
    },
    'kcwiki-voice',
  )

  assert.equal(result.data[993][0].zh, '糟了，这下真不行了。让我歇会儿～可以吧？')
  assert.equal(result.data[993][1].zh, '空日文锚定第一方译文')
  assert.deepEqual(result.appliedKeys, ['593-DockMedDmg', '593-EmptyAnchor'])
  assert.deepEqual(result.retiredKeys, [])
  assert.deepEqual(result.warnings, [])
})

test('v2 日文索引同时收 byJa 与 scoped/entries，且深海 abyssByJa 严格隔离不污染舰娘', () => {
  const overlay = {
    schemaVersion: 2,
    byJa: { 'Openfire!': '开火！' },
    scoped: {
      'kcwiki-voice': {
        '021-Atk1': { ja: ' Burning　Love！！ ', zh: '燃烧的爱！！' },
      },
      subtitle: {
        '78:15': { ja: 'Open fire!', zh: '金刚专属开火！' },
      },
    },
    abyssByJa: {
      'シズンデ？': '沉下去吧？',
    },
  }
  const shipIndex = voiceOverlayJaIndex(overlay)
  const abyssIndex = voiceOverlayAbyssJaIndex(overlay)

  assert.equal(shipIndex.get('BurningLove!!'), '燃烧的爱！！')
  assert.equal(shipIndex.get('Openfire!'), '开火！')
  assert.equal(shipIndex.has('シズンデ?'), false, '深海译文污染了舰娘索引')
  assert.equal(abyssIndex.get('シズンデ?'), '沉下去吧？')
  assert.equal(abyssIndex.has('Openfire!'), false)

  // resolveFirstPartyVoiceZh：scoped 优先于 byJa，且绝不读 abyssByJa
  assert.equal(
    resolveFirstPartyVoiceZh(overlay, { pack: 'subtitle', mstId: 78, slot: 15, ja: 'Open fire!' }),
    '金刚专属开火！',
  )
  assert.equal(
    resolveFirstPartyVoiceZh(overlay, { pack: 'subtitle', mstId: 100, slot: 15, ja: 'Open fire!' }),
    '开火！',
  )
  assert.equal(resolveFirstPartyVoiceZh(overlay, { ja: 'シズンデ？' }), '')
  assert.equal(resolveFirstPartyAbyssZh(overlay, 'シズンデ？'), '沉下去吧？')

  // kcwiki-voice 深海组（>=1500）只走 abyssByJa，不吃舰娘 byJa
  const abyssApplied = applyVoiceOverlay(
    {
      1501: [
        { key: '900-Atk', scene: '攻击', ja: 'シズンデ？', zh: '旧深海译文' },
        { key: '900-Atk2', scene: '攻击2', ja: 'Open fire!', zh: '保留深海译文' },
      ],
    },
    overlay,
    'kcwiki-voice',
  )
  assert.equal(abyssApplied.data[1501][0].zh, '沉下去吧？')
  assert.equal(abyssApplied.data[1501][1].zh, '保留深海译文')
})

test('buildVoiceZhByJa 优先级为 overlay → kuma-voice → subtitle → kcwiki，且不混入深海', () => {
  const ja = '同じ台詞'
  const index = buildVoiceZhByJa(
    { 100: { 1: ja } },
    { 100: { 1: '字幕中文' } },
    { 100: [{ ja, zh: '百科中文' }], 1500: [{ ja: '深海のみ', zh: '深海中文' }] },
    { schemaVersion: 2, byJa: { [ja]: '第一方覆盖层中文' }, abyssByJa: { 深海のみ: '第一方深海中文' } },
    { 100: [{ ja, zh: '第一方自译中文' }] },
  )
  assert.equal(index.get(ja), '第一方覆盖层中文')
  assert.equal(index.has('深海のみ'), false)

  const withoutOverlay = buildVoiceZhByJa(
    { 100: { 1: ja } },
    { 100: { 1: '字幕中文' } },
    { 100: [{ ja, zh: '百科中文' }] },
    null,
    { 100: [{ ja, zh: '第一方自译中文' }] },
  )
  assert.equal(withoutOverlay.get(ja), '第一方自译中文')
})

test('图鉴常规行、图鉴季节行与实时字幕共用译文 overlay（先原包分拣再叠第一方）', () => {
  const catalog = fs.readFileSync(
    new URL('../src/renderer/modules/ji.ts', import.meta.url),
    'utf8',
  )
  const subtitle = fs.readFileSync(
    new URL('../src/renderer/voice-subtitle.ts', import.meta.url),
    'utf8',
  )

  assert.match(catalog, /queryLode\('kuma-voice-zh'\)/)
  assert.match(catalog, /applyVoiceOverlay\([\s\S]*?'kcwiki-voice'/)
  assert.match(catalog, /applyVoiceOverlay\([\s\S]*?'kcwiki-seasonal-voice'/)
  assert.match(
    catalog,
    /lodeCreditMark\(kumaVoiceZhLode\.meta, '中文译文来源：kuma 自译'\)/,
  )
  assert.match(subtitle, /queryLode\('kuma-voice-zh'\)/)
  assert.match(subtitle, /resolveFirstPartyVoiceZh\(voiceOverlayData,/)
  assert.equal(
    [...catalog.matchAll(/voiceZhByJa = buildVoiceZhByJa\(/g)].length,
    1,
  )
  assert.equal(
    [...subtitle.matchAll(/voiceZhByJa = buildVoiceZhByJa\(/g)].length,
    1,
  )
})
