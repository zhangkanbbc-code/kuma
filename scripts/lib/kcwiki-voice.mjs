// kcwiki 深海台词档名 → api_mst_ship ID。
// 一期资源使用三位号（556 → 1556），后续已经使用完整四位号（1722 → 1722）。
export const abyssVoiceMstIdFromKey = (key) => {
  const match = /^ShinkaiSeikan(\d+)/i.exec(`${key ?? ''}`.trim())
  if (!match) return null
  const resourceId = Number(match[1])
  if (!Number.isInteger(resourceId) || resourceId <= 0) return null
  const mstId = resourceId >= 1500 ? resourceId : 1000 + resourceId
  return mstId >= 1500 && mstId <= 9999 ? mstId : null
}

/**
 * 舰娘页顶部的形态表 → `编号 → 形态名`。多形态写在 tabber 里
 * （`时雨改 = {{舰娘资料改二|编号=080a}}`），单形态页没有 tabber，回退页面标题。
 *
 * 模板名上游改过几次，同一页里还会混用（春雨页曾是 {{舰娘资料}} 与 {{舰娘资料改}} 并存）：
 *  · 旧正则只认「舰娘资料改」，潮、吹雪那批老舰整页认不出；混用页更糟，形态表只剩一条，
 *    整页台词都算到那一个形态头上；
 *  · 2026-12 整站换成 {{舰娘资料改二}}，又一条都认不到，每页只剩一个形态。
 * 所以后缀不逐个点名：「舰娘资料」开头、第一个参数是编号，就是形态表。
 */
export const kcwikiVoiceForms = (text, pageTitle) => {
  const template = String.raw`\{\{\s*舰娘资料[^\s|{}/]*\s*\|\s*编号\s*=\s*([^}|\s]+)\s*\}\}`
  const formOf = new Map()
  for (const hit of text.matchAll(new RegExp(String.raw`^\s*([^=\n<|{}]+?)\s*=\s*${template}`, 'gm'))) {
    formOf.set(hit[2].trim(), hit[1].trim())
  }
  if (!formOf.size) {
    const solo = new RegExp(template).exec(text)
    if (solo) formOf.set(solo[1].trim(), pageTitle)
  }
  return formOf
}

/**
 * 舰名（中文、日文）→ 舰船编号，只收唯一对得上的。
 * 上游把 Gloire 与 Glorious 都译作「光荣」，后写的会盖掉先写的，台词就落到别的舰头上；
 * 有歧义的名字宁可对不上，抓取时会列进「未匹配」。
 */
export const uniqueShipIdsByName = (ships) => {
  const ids = new Map()
  for (const ship of ships) {
    for (const name of new Set([ship.中文名, ship.日文名])) {
      if (name) ids.set(name, ids.has(name) ? null : ship.ID)
    }
  }
  return new Map([...ids].filter(([, id]) => id != null))
}

/**
 * 档名用了舰船编号而不是图鉴编号的段落 → 本页那个形态，返回 `[图鉴编号, 形态名]`，对不上返回 null。
 *
 * 实例：扶桑页的时报写成 `286-0000`、山城页写成 `287-0000`——286/287 是扶桑改/山城改的
 * api_id，形态表里她们是 026a/027a。不认的话整段会落到页面标题对应的原型头上，
 * 而原型根本没有时报（主数据 api_voicef=0）。
 *
 * 只认「这个 api_id 的舰名就在本页形态表里」这一种；别的外来编号照旧交给运行时归属校正。
 */
export const formOfMasterIdCode = (code, formOf, nameOfId) => {
  if (!/^\d+$/.test(`${code ?? ''}`) || formOf.has(code)) return null
  const name = nameOfId.get(Number(code))
  return name ? [...formOf].find(([, form]) => form === name) ?? null : null
}

/** 有日文、但只抄了开头半句的行（键 → 那半句原文）：自译层有全文，同样让位。逐行核过才列。 */
export const TRUNCATED_JA = Object.freeze({
  '552a-0200': "It's 2! まあいいや！", // Phoenix改 02 时，中文却是整段
})

/**
 * 上游缺日文（或只抄了半句）的行，自译层同一格有日中对照时，把上游那行拿掉（就地改），返回拿掉的键。
 *
 * 运行时一格只摆一行，且 kcwiki 优先：缺日文的行占住槽位，就把对照齐全的自译行整行压掉，
 * 台词卷上只剩中文。上游补上日文（或补全那半句）后这里自然不再命中。
 * 档名在场合后面还带年份的季节行（`Sec1Christmas2014`）不是那一格的常规台词，不让。
 */
export const yieldRowsWithoutJa = (out, selfShips, slotOfKey) => {
  const dropped = []
  for (const [id, rows] of Object.entries(selfShips ?? {})) {
    if (!out[id]) continue
    const covered = new Set(rows
      .filter((row) => row.slot != null && `${row.ja ?? ''}`.trim() && `${row.zh ?? ''}`.trim())
      .map((row) => row.slot))
    out[id] = out[id].filter((row) => {
      const ja = `${row.ja ?? ''}`.trim()
      if (ja && ja !== TRUNCATED_JA[row.key]) return true
      // 年份紧跟在字母后面；整点时报的 `-1900`、`-2000` 不是年份
      if (/[A-Za-z](?:19|20)\d\d/.test(row.key)) return true
      if (!covered.has(slotOfKey(row.key))) return true
      dropped.push(row.key)
      return false
    })
  }
  return dropped
}
