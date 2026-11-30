# ADR-007：团队文档存储与安全预览

日期：2026-11-23。关联RESOURCE-1 / CR-017。按用户明确需求实施，最终人类评审待完成。

Markdown原文放SQLite独立team_documents表，使用现有备份机制；不将用户文档保存为服务器任意路径文件，不引入对象存储。独立新增表迁移不重建旧父表；与团队FK关联，团队软删除后通过MemberContext统一拒绝访问。

成员共享编辑，作者/管理员删除。更新和删除使用SQL条件version=N进行原子比较写入，成功+1，冲突409保留本地草稿；不采用最后写入者覆盖。此version仅是并发标记，不承诺历史恢复。接口采用带team_id的完整路径，所有CRUD入口统一require_member，再验证文档team_id与软删除状态。

基础Markdown通过React节点渲染，永不执行HTML，不加载远端图片，链接只接受http/https/mailto并隔离新窗口。没有第三方依赖；与CommonMark/GFM完整规范不等价，嵌套列表、图片、HTML、脚注、数学公式不属于首版。单段超长文本分片扫描、内联嵌套深度限制，避免异常标记使渲染递归耗尽。

编辑器提供独立编辑/预览、明确保存及未保存离开提示。为可靠拦截菜单跳转和浏览器返回，入口改用既有react-router-dom的createBrowserRouter/RouterProvider，App内部路由路径保持不变；测试入口对应使用createMemoryRouter，文档页用useBlocker和beforeunload。未迁移到新的路由库或框架，未引入新依赖。

替代方案：把文档附着在通告body（长度/权限/语义不符）、localStorage单机存储（团队无法共享）、直接HTML预览（XSS风险）、新增富文本框架（增加范围及依赖）均不采用。公网大规模使用前再评估文档数配额和专用全文检索。本次保持单进程SQLite部署。
