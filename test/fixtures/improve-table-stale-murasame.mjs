// 改修表在 2026-12-23 改对了「村雨改二 × 22 号对水上电探」的星期（周日四五六 → 周一二三四），
// 与维护者 11-28 的实测一致。实测压过资料这条规则仍要验，所以把那一格还原成当时的旧值。
export const withStaleMurasame = (table) => {
  const stale = structuredClone(table)
  const helper = stale.find((entry) => entry.eq_id === 28).improvement
    .flatMap((plan) => plan.helpers).find((one) => one.ship_ids.includes(498))
  helper.days = [0, 4, 5, 6]
  return stale
}
