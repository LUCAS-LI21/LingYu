/**
 * 负载均衡验证：通过 nginx 请求统计接口，统计响应头 X-Instance-Id 的分布。
 *
 * 用法：node scripts/verify-load-balance.mjs [base=http://127.0.0.1:8081] [次数=30]
 */
const BASE = (process.argv[2] || process.env.WEB_BASE || 'http://127.0.0.1:8081').replace(
  /\/+$/,
  '',
)
const COUNT = Number(process.argv[3] || 30)

const seen = new Map()
let failed = 0
for (let i = 0; i < COUNT; i++) {
  try {
    const response = await fetch(`${BASE}/api/v1/stats`)
    const instance = response.headers.get('x-instance-id') || 'unknown'
    seen.set(instance, (seen.get(instance) || 0) + 1)
    if (!response.ok) failed += 1
  } catch {
    failed += 1
  }
}
console.log('X-Instance-Id 分布：')
for (const [instance, count] of [...seen.entries()].sort()) {
  console.log(`  ${instance}: ${count}/${COUNT}`)
}
console.log(`失败：${failed}/${COUNT}`)
process.exit(failed === 0 && seen.size > 1 ? 0 : 1)
