# CR-018：团队资源空间增强（文件附件与可协作表格）

- 日期：2026-11-29
- 状态：**用户明确授权 · 已实施 · 待 A/B 复核**
- 关联：RESOURCE-1（CR-017 团队 Markdown 资源空间）、ADR-007、ADR-009（预览鉴权）、TEAM-8 多团队隔离
- 前置决策（用户 2026-11-29 确认）：
  1. 表格采用 **A 档**：网格 + 手动保存 + 乐观锁，不做实时协同；
  2. 单文件 **20 MB**、单团队 **500 MB**；**拒绝** `.doc/.xls/.ppt` 旧二进制格式并提示另存为新格式；
  3. 在线预览**仅限图片与 PDF**，其余强制下载；
  4. 在现有 `team_documents` 上增加 `kind`，文件元数据独立成表；
  5. 在 `.worktrees/team-resource-space` 的 `feat/team-resource-space-review` 继续开发。

## 1. 需求 RESOURCE-2（用户授权扩展）

团队成员在资源空间中除 Markdown 外，还可以：

1. **上传文件**（员工手册等办公文件），团队内统一下载、删除；
2. **新建可共同编辑的表格**（轻量网格），导出 CSV；
3. 三类资源同一列表，按类型区分图标、同一套权限与冲突规则。

不改变既有认证、角色模型、多团队隔离与单进程部署。

## 2. 范围

做：

- `team_documents.kind ∈ {markdown, spreadsheet, file}`；迁移只加列与加表，旧数据默认 `markdown`；
- 文件字节存 `server/data/files/<team_id>/<随机名>`，元数据进 `team_document_files`；
- 上传 `POST /teams/{team_id}/documents/files`（multipart）；
- 下载 `GET /teams/{team_id}/documents/{doc_id}/download`，`?inline=1` 仅图片/PDF 生效；
- 表格复用 `content` 存 JSON，编辑走既有 `PATCH`，乐观锁 `version` 不变；
- 前端：类型分流、上传弹窗（大小校验/进度）、文件卡片（预览/下载/删除）、表格编辑器（增删行列、CSV 导入导出）。

不做：

- 不解析/还原 Office 格式（不做 OnlyOffice/Office Online）；
- 不做文件历史版本（`version` 仅并发标记）；
- 不做对象存储、CDN、病毒扫描；
- 不做实时协同（OT/CRDT/Yjs），不做单元格级合并；
- 不做权限细分（团队内全员可读，作者或 Owner/Admin 可删）。

## 3. 数据

```sql
ALTER TABLE team_documents ADD COLUMN kind TEXT NOT NULL DEFAULT 'markdown';
CREATE TABLE team_document_files (
    document_id INTEGER PRIMARY KEY REFERENCES team_documents(id) ON DELETE CASCADE,
    filename    TEXT NOT NULL,
    mime        TEXT NOT NULL,
    size        INTEGER NOT NULL,
    sha256      TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    created_at  DATETIME NOT NULL
);
```

- 迁移 revision 在 `d9e3a17c6b42` 之后；降级只删列/表，Markdown 文档保留；
- 不重建父表，不改变既有列语义。

## 4. 接口（契约 64 → 67）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/teams/{team_id}/documents/files` | multipart `file`，生成本团队下的 `kind=file` 资源，201 |
| GET | `/teams/{team_id}/documents/{document_id}/download` | 二进制；`inline=1` 仅图片/PDF |
| POST | `/teams/{team_id}/documents` | body 增加 `kind`（`markdown`\|`spreadsheet`），默认 `markdown` |

- 文件上限：单文件 20 MB → `413 FILE_TOO_LARGE`；类型不在白名单 → `415 UNSUPPORTED_MEDIA_TYPE`；
- 扩展名与魔数不一致 → `422 UNPROCESSABLE_ENTITY`；团队总量超 500 MB → `422 QUOTA_EXCEEDED`；
- 所有端点走 `MemberContext`，跨团队/非成员 404，删除权限沿用作者或管理员。

## 5. 表格

- `content` 为 `{"columns":[{"id","title"}],"rows":[{"id","cells":{colId:string}}]}`；
- 单表 ≤ 200 行 × 20 列、JSON ≤ 100 KB；
- 保存走既有 `PATCH` + `version` 比较，过期 `409 CONFLICT` 保留草稿；
- CSV 导入导出在前端完成（导出用 `Blob` 下载，不入服务端）。

## 6. 测试

- 后端：上传成功/超限/类型拒绝/魔数不符/路径穿越/跨团队/删除权限/下载头；
- 迁移：升级保旧数据、降级回滚；
- 表格：保存/冲突/边界/CSV；
- 前端：类型图标、上传校验、文件卡片、表格编辑与冲突提示；
- E2E：上传→下载→删除；表格编辑→他人冲突。

## 7. A/B 复核

| 角色 | 姓名 | 结论 | 日期 |
|---|---|---|---|
| A 后端/数据/基础设施 | | | |
| B 前端/交互/三端/产品 | | | |

## 8. 实施记录（2026-11-29）

| 阶段 | 内容 |
|---|---|
| P0 | 本文 + ADR-008 |
| P1 | 迁移 `f3a7c2e91b54`（`kind` 列 + `team_document_files` 表）、模型、迁移测试（升级保旧数据 / 降级回滚） |
| P2 | `services/storage.py`（魔数嗅探、白名单、随机名、路径校验）、上传/下载端点、配额与错误码、`test_document_files.py` 8 条、契约 64→66 |
| P3 | 共享 API（FormData 不覆盖 Content-Type）、`UploadFileDialog`、`FileResourceCard`、列表类型徽标、页头三入口 |
| P4 | `lib/spreadsheet.ts`（模型/CSV/序列化）+ 5 条单测、`SpreadsheetEditor`（手动保存 + 乐观锁 + CSV 导入导出） |
| P5 | `ResourcesPage.files.test.tsx` 5 条、`e2e/resources-files.spec.ts`、用户手册/已知限制/契约文档同步 |

验证：
- 后端 `pytest` **227 passed**，Ruff 通过；
- 共享包 typecheck 通过；Web `vitest` **124 passed**，ESLint、typecheck、构建通过；
- 新增 E2E `resources-files.spec.ts` 通过（上传→内联预览→下载→表格保存→409 冲突→删除后 404）；
- 全量 E2E 36 通过 / 3 失败，失败的 3 条（`collaboration.spec.ts:112、:183`、`personal-calendar.spec.ts:24`）在**未加本分支改动的基线上同样失败**，属既有问题，不在本次范围。

已知限制：不做实时协同与单元格级合并；无文件历史版本；不做病毒扫描；`.doc/.xls/.ppt` 需另存新格式。
