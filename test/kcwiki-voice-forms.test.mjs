import assert from 'node:assert/strict'
import test from 'node:test'

import { formOfMasterIdCode, kcwikiVoiceForms, uniqueShipIdsByName, yieldRowsWithoutJa } from '../scripts/lib/kcwiki-voice.mjs'

const tabber = (rows) => `==舰娘属性==\n<tabber>\n${rows.join('\n|-|\n')}\n</tabber>\n`

test('形态表:模板后缀换过几次都认得,编号各归各的形态', () => {
  for (const template of ['舰娘资料', '舰娘资料改', '舰娘资料改二']) {
    const forms = kcwikiVoiceForms(
      tabber([`时雨={{${template}|编号=080}}`, `时雨改={{${template}|编号=080a}}`, `时雨改二={{ ${template} | 编号 = 145 }}`]),
      '时雨',
    )
    assert.deepEqual([...forms], [['080', '时雨'], ['080a', '时雨改'], ['145', '时雨改二']], template)
  }
})

test('形态表:同一页混用两种模板时一个形态都不漏', () => {
  const forms = kcwikiVoiceForms(
    tabber(['春雨={{舰娘资料|编号=205}}', '春雨改={{舰娘资料|编号=205a}}', '春雨改二={{舰娘资料改二|编号=575}}']),
    '春雨',
  )
  assert.deepEqual([...forms.values()], ['春雨', '春雨改', '春雨改二'])
})

test('形态表:没有 tabber 的单形态页用页面标题,不相干的模板不算', () => {
  assert.deepEqual([...kcwikiVoiceForms('{{舰娘资料改二|编号=699}}', '宗谷特务舰')], [['699', '宗谷特务舰']])
  assert.equal(kcwikiVoiceForms('{{舰娘快速导航}}\n{{舰娘资料/页头|编号=1}}\n{{舰娘资料改二|名=1}}', '页').size, 0)
})

test('缺日文的上游行让位给自译层:只在那一格有日中对照时才让,有日文的照留', () => {
  const slotOfKey = (key) => ({ Intro: 1, '0300': 33, '0400': 34, '0200': 32 })[key.split('-').at(-1)] ?? null
  const out = {
    734: [
      { key: '552a-Intro', ja: 'Hi！', zh: '嗨' },
      { key: '552a-0200', ja: "It's 2! まあいいや！", zh: '两点啦！整段' },
      { key: '552a-0300', ja: '', zh: '三点啦' },
      { key: '552a-0400', ja: '', zh: '四点啦' },
    ],
    182: [{ key: '182-Intro', ja: '', zh: '只有中文' }],
  }
  const self = {
    734: [{ slot: 1, ja: 'Hi!', zh: '嗨！' }, { slot: 32, ja: "It's two! 全文", zh: '两点了' }, { slot: 33, ja: "It's three!", zh: '三点了' }, { slot: 34, ja: '', zh: '没有日文' }],
    9: [{ slot: 1, ja: 'x', zh: 'x' }],
  }
  assert.deepEqual(yieldRowsWithoutJa(out, self, slotOfKey), ['552a-0200', '552a-0300'])
  assert.deepEqual(out[734].map((row) => row.key), ['552a-Intro', '552a-0400'])
  assert.equal(out[182].length, 1)
  assert.deepEqual(yieldRowsWithoutJa({}, undefined, slotOfKey), [])
})

test('档名写成舰船编号的时报归到对应的改型，不落到原型头上', () => {
  // 扶桑页实例：形态表 026/026a/211/211a，时报段却写 286-0000（286 是扶桑改的 api_id）
  const forms = new Map([['026', '扶桑'], ['026a', '扶桑改'], ['211', '扶桑改二'], ['211a', '扶桑改二补']])
  const nameOfId = new Map([[26, '扶桑'], [286, '扶桑改'], [353, '格拉夫·齐柏林改'], [211, '别的舰']])
  assert.deepEqual(formOfMasterIdCode('286', forms, nameOfId), ['026a', '扶桑改'])
  // 图鉴 104 是千岁航，api_id 104 却是千岁改，两个都在千岁页上：形态表里有的编号一律不改判
  const chitose = new Map([['049', '千岁'], ['095', '千岁改'], ['104', '千岁航']])
  assert.equal(formOfMasterIdCode('104', chitose, new Map([[104, '千岁改']])), null)
  assert.equal(formOfMasterIdCode('353', forms, nameOfId), null, '不是本页的舰')
  assert.equal(formOfMasterIdCode('026a', forms, nameOfId), null)
  assert.equal(formOfMasterIdCode(undefined, forms, nameOfId), null)
})

test('舰名对编号只收唯一的：两艘舰同名时宁可对不上', () => {
  const ids = uniqueShipIdsByName([
    { ID: 965, 中文名: '光荣', 日文名: 'Gloire' },
    { ID: 1022, 中文名: '光荣', 日文名: 'Glorious' },
    { ID: 1027, 中文名: '光荣', 日文名: 'Glorious' },
    { ID: 9, 中文名: '吹雪', 日文名: '吹雪' },
  ])
  assert.deepEqual([...ids], [['Gloire', 965], ['吹雪', 9]])
})

test('让位只看那一格的常规台词：季节行、自译只有日文的、上游已补全的都不让', () => {
  const slotOfKey = (key) => (/Sec1/.test(key) ? 2 : { '0200': 32, 1900: 49, 2000: 50 }[key.split('-').at(-1)] ?? null)
  const out = {
    734: [
      { key: '552a-Sec1', ja: '', zh: '常规' },
      { key: '552a-Sec1Christmas2014', ja: '', zh: '圣诞' },
      { key: '552a-0200', ja: "It's 2! まあいいや！後半も", zh: '补全了' },
      { key: '552a-1900', ja: '', zh: '七点' },
      { key: '552a-2000', ja: '', zh: '八点' },
    ],
  }
  const self = { 734: [{ slot: 2, ja: 'a', zh: '甲' }, { slot: 32, ja: 'b', zh: '乙' }, { slot: 49, ja: 'c', zh: '丙' }, { slot: 50, ja: 'd', zh: '' }] }
  assert.deepEqual(yieldRowsWithoutJa(out, self, slotOfKey), ['552a-Sec1', '552a-1900'])
})
