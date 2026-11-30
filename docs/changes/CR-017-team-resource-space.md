# CR-017：团队资源空间（Markdown 文档）

日期：2026-11-23。用户明确要求“团队加一个团队资源空间，目前先实现可以写md文档”，并要求以最新main开发。本变更据此实现必要的表、迁移、接口和页面；最终人类评审/验收仍待项目成员完成。

需求 RESOURCE-1（用户授权扩展，关联TEAM-8多团队隔离）：团队成员可新建、查看与编辑共享Markdown文档；作者或Owner/Admin可删除。非成员/团队已删除/跨团队文档/文档已删除统一404，成员无删除权403。不改变既有认证、角色模型。

范围：资源列表、按标题搜索、分页、新建、阅读、编辑、Markdown安全预览、删除二次确认、未保存离开提示、版本冲突保护与手动重新加载。首版不做上传文件、目录、附件、公开链接、历史版本浏览、实时共同光标、自动保存或AI读取文档。现有P0不删减。

表 team_documents：id，team_id FK teams（CASCADE），title（1–100字符），content（最多100000字符，可空），created_by/updated_by FK users，version（正整数，初始1），created_at/updated_at/deleted_at（UTC）；索引(team_id,updated_at,id)。软删除。独立新增表，不重建已有父表，不影响旧数据。备份后迁移，降级只移除本表。

API（prefix /api/v1，每个入口必须MemberContext）：
- GET /teams/{team_id}/documents?q&limit=20&offset=0：标题子串搜索，q最多100字符，limit1–100、offset>=0；按updated_at/id倒序。返回{items,total}，每项包含id/team_id/title/excerpt（正文前140字符）/created_by/updated_by/creator_name/editor_name/version/created_at/updated_at/can_delete，不返回完整正文。
- POST /teams/{team_id}/documents：{title,content:""}，201返回详情。
- GET /teams/{team_id}/documents/{document_id}：200详情，在摘要字段上增加content。
- PATCH /teams/{team_id}/documents/{document_id}：{title,content,version}，需完整编辑值，200详情。以version做原子比较更新并+1；过期409 CONFLICT，保留用户草稿，不能静默覆盖。
- DELETE /teams/{team_id}/documents/{document_id}?version=N：作者或管理员，过期409 CONFLICT，成功软删除204。

复用401/404/403/400 VALIDATION_ERROR、422 UNPROCESSABLE_ENTITY（空白标题/超长）、409 CONFLICT，不引入新错误码。新接口与既有团队变更广播共用机制，不增加WS类型。版本是并发检测数字，不是历史版本存储。

Web路径/app/teams/:teamId/resources及/resources/:documentId（new为新建）。独立编辑/预览模式；草稿不写浏览器持久存储；离开页面提示；保存成功后才更新服务器数据。Markdown提供标题、段落、粗体/斜体/删除线、行内代码、围栏代码、列表/任务列表、引用、表格、分隔线、HTTP(S)/mailto链接的基础预览；不执行HTML，不加载图片、不支持任意URL协议。渲染使用React文本节点，无dangerouslySetInnerHTML，无新第三方依赖。

测试：跨团队/退出/已删除团队/软删除权限，CRUD、搜索分页、边界、过期写入/删除、两份草稿冲突；迁移升级降级和旧数据保留；预览XSS/代码围栏/安全链接；浏览器新建→预览→保存→刷新→另一成员编辑→冲突→删除、375px。文档同步PRD/概要设计/契约/README。

风险：没有历史版本恢复；并发冲突需复制草稿或重新加载，不强制覆盖。降级会移除新文档，需先备份。SQLite原有单worker限制不变。
