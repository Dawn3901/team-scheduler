# CR-020：团队资源空间拖拽上传

- 日期：2026-12-02
- 状态：**用户要求 · 已实施 · 待 A/B 复核**
- 关联：RESOURCE-2（CR-018）、ADR-008、TEAM-8 多团队隔离

## 1. 需求 RESOURCE-3（用户授权扩展）

用户在团队资源空间上传文件时，除点击「上传文件」选择文件外，还可以把文件**拖入资源空间**完成上传。交互与点击上传保持一致：拖入后先带入上传弹窗，确认后才请求上传；权限、大小与类型限制沿用 RESOURCE-2。

## 2. 范围

做：

- 资源空间整页作为文件拖放区，拖入时显示「释放以上传文件」遮罩；
- 上传弹窗内也提供虚线拖放区，支持拖入或重新拖入；
- 拖入单个文件后预填弹窗，展示文件名/大小，用户点击「上传」才发请求；
- 拖入多个文件时提示逐个上传；扩展名/大小在弹窗内即时校验，非法时不发请求；
- 非文件拖拽（如文本）不触发；拖到页面其他位置时阻止浏览器默认“打开文件”。

不做：

- 不做多文件批量上传、文件夹上传、断点续传与上传进度条；
- 不改上传接口、表结构、错误码与 20 MB / 500 MB 配额；
- 不引入拖拽库或新依赖。

## 3. 契约

无变更：仍调用 `POST /teams/{team_id}/documents/files`（multipart），服务端继续校验扩展名、魔数、大小与配额。前端扩展名白名单与 `ACCEPT` 保持一致，前端校验只用于即时提示，不能替代服务端。

## 4. 实现

- `apps/web/src/lib/uploads.ts`：共享 `ACCEPT`、20 MB、扩展名校验与提示文案；
- `apps/web/src/hooks/useFileDrop.ts`：只接管 `Files` 拖拽、enter/leave 计数、全局阻止浏览器默认打开；
- `UploadFileDialog`：新增 `initialFile` / `initialError` 与拖放区；
- `ResourcesPage`：整页拖放与释放遮罩，拖入后打开上传弹窗。

## 5. 测试

- `apps/web/src/pages/ResourcesPage.drop.test.tsx`：遮罩显示/收起、非文件拖拽、拖入后上传成功、非法类型、多文件、弹窗内拖放；
- `apps/web/src/lib/uploads.test.ts`：扩展名大小写/白名单、无扩展名、20 MB 边界；
- `apps/web/src/pages/ResourcesPage.files.test.tsx` 回归通过；`e2e/resources-files.spec.ts` 本次未运行。

## 6. 验收

- 拖入 PDF 显示遮罩 → 松手弹窗预填 → 上传成功并打开详情；
- 拖入多个/非法类型看到明确提示且上传按钮不可用；
- 点击上传路径与键盘操作不受影响；
- `make check` 全绿。

## 7. A/B 复核

| 角色 | 姓名 | 结论 | 日期 |
|---|---|---|---|
| A 后端/数据/基础设施 | | | |
| B 前端/交互/三端/产品 | | | |

## 8. 实施记录（2026-12-02）

| 阶段 | 内容 |
|---|---|
| P1 | `lib/uploads.ts`、`hooks/useFileDrop.ts`、弹窗与资源页接入、CSS 遮罩/虚线区 |
| P2 | 5 条拖拽用例；既有资源空间用例回归 |
| P3 | 文档同步：`docs/02`、`docs/03`、`docs/ai/02`、CR 索引、用户手册、README、教程/关于文案 |

验证：

- Web `vitest` 全量 **41 文件 / 154 用例通过**：新增 `ResourcesPage.drop.test.tsx` 5 条与 `lib/uploads.test.ts` 3 条，资源空间既有 13 条全部回归；
- `tsc --noEmit` 与 `eslint .` 通过；
- 后端无改动，不涉及迁移与接口测试，未运行后端 `pytest`（当前 `server/.venv` 为 Windows 构建，WSL 下不可执行）；
- `vite build` 未完成：WSL 复用的 `node_modules` 缺少 `lightningcss` 的 linux-x64 原生包，属既有环境问题，与本次改动无关；
- Playwright E2E 未运行（配置使用 Windows Edge，当前 WSL 环境无浏览器），`e2e/resources-files.spec.ts` 需在 Windows 终端回归。

已知限制：一次只能拖入一个文件；无上传进度条；拖拽为鼠标/触控板交互，键盘与移动端仍使用「上传文件」按钮选择。
