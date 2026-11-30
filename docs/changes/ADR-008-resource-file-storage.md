# ADR-008：团队文件资源存储与安全边界

- 日期：2026-11-29
- 关联：RESOURCE-2 / CR-018 / ADR-007
- 状态：**Proposed（随 CR-018 实施，待 A/B 批准）**

## 背景

资源空间已有 Markdown 的“元数据 + 正文入库”方案。要支持员工手册（Word）、PDF、图片等文件，需要决定字节存哪里、如何校验、如何防止 XSS/路径穿越。

## 决策

1. **字节存磁盘，元数据入库**：文件写在 `server/data/files/<team_id>/<随机名>`，与头像（`server/data/avatars`）一致；数据库只存 `filename / mime / size / sha256 / stored_name`。
   - 理由：SQLite BLOB 会让库膨胀、拖慢备份；课程项目不引入对象存储。
   - 备份：`scripts/backup` 已覆盖 `server/data`，需在部署文档确认包含 `files`。
2. **格式白名单 + 魔数校验**：服务端嗅探真实类型，不信任客户端 `Content-Type`；扩展名与嗅探结果不一致即拒绝。
   - 允许：`pdf docx xlsx pptx png jpg jpeg gif webp txt md csv`（jpg/jpeg 同格式）。
   - 拒绝并经 415 提示另存为新格式：`doc xls ppt`（旧二进制 OLE 格式）。
3. **预览边界**：只有图片与 PDF 允许 `Content-Disposition: inline`；其他一律 `attachment`，并统一 `X-Content-Type-Options: nosniff`。这样即使上传了被误判的内容也不会在源站被当作 HTML/SVG 执行。
4. **路径安全**：磁盘文件名由服务端随机生成（`uuid4().hex`），绝不拼接用户输入；拼接后 `resolve()` 校验仍位于 `files_dir` 内。
5. **配额**：单文件 20 MB（读前先 `Content-Length` 与流式累计双检），单团队累计 500 MB；超限提前拒绝，不落盘。
6. **删除**：软删除 `team_documents.deleted_at`；字节文件在软删除时同步移除，避免磁盘泄漏；失败只记日志不回滚业务。
7. **表格**：不做新表，复用 `team_documents.content` 存 JSON，沿用 `version` 乐观锁；并发策略与 Markdown 一致（后保存者 409）。

## 替代方案

| 方案 | 不采用原因 |
|---|---|
| SQLite BLOB | 备份慢、库膨胀 |
| 对象存储 S3/MinIO | 引入外部依赖，超出课程范围 |
| 服务端 Office 转 PDF 预览 | 需 LibreOffice/OnlyOffice，部署成本高 |
| 允许 `.doc/.xls` 原样上传 | 无法安全预览，兼容性差；提示另存为新格式 |
| 实时协同（Yjs） | 需新依赖与 WS 协议，另立 CR |

## 影响

- 新增 1 张表、1 个列、2 个端点；契约 64 → 67；
- 部署需要保证 `server/data/files` 可写且纳入备份；
- 单进程 + SQLite 限制不变；公网大规模使用前需再评估配额与清理策略。
