# 依赖审计豁免

CI 的 `dependency-audit` 任务运行 `pip-audit` 与 `pnpm audit --prod`。发现漏洞时：

1. 优先升级/替换依赖；
2. 无法立即修复的，登记到 `security/audit-exemptions.json`，并说明原因、负责人和到期日；
3. 到期后必须重新评估，不能永久豁免；
4. 运行时高危漏洞默认阻塞合并；仅开发工具链/无法触达的漏洞可豁免。

## 豁免格式

```json
{
  "exemptions": [
    {
      "ecosystem": "pip",
      "package": "example",
      "id": "PYSEC-2026-0001",
      "reason": "仅测试工具链，运行时不加载；等待上游修复",
      "owner": "A",
      "expires": "2027-01-31"
    },
    {
      "ecosystem": "npm",
      "package": "example",
      "reason": "仅构建期依赖，不进入产物",
      "owner": "B",
      "expires": "2027-01-31"
    }
  ]
}
```

- pip 必须同时匹配 `package` + advisory `id`；npm 可按 `package` 匹配。
- `expires` 必须为 `YYYY-MM-DD`；过期豁免不再生效。
- 当前基线：无豁免。
