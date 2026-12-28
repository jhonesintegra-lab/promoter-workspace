# 推广员工作平台

这是双端框架，使用 Node.js 24。本机可直接用 SQLite，部署到 Render 时通过 PostgreSQL 保存数据。

## 启动

Windows 可以运行 `start-windows.cmd`。也可以在本目录运行 `node server.mjs`。保持启动窗口打开，然后访问以下地址。

- 管理后台 [http://127.0.0.1:8787/admin](http://127.0.0.1:8787/admin)
- 推广员端 [http://127.0.0.1:8787/portal](http://127.0.0.1:8787/portal)

首次启动会创建 `admin` 账号，随机密码会显示在启动窗口。登录后台后，可以创建推广员账号并为其分配流水、公告和官方客服的访问权限。推广员使用创建时填写的密码登录。

数据库默认保存在项目的 `data` 目录。可通过 `PLATFORM_DATA` 指定其他目录，通过 `PORT` 指定端口。设置 `PLATFORM_DEMO=1` 后首次进入演示环境时，会创建 `demo` 推广员和样例数据，密码会显示在启动窗口。启动前提供 `PLATFORM_ADMIN_PASSWORD` 或 `PLATFORM_DEMO_PASSWORD` 可以指定相应账号的初始密码。

## 已实现

- 密码登录与退出，按账号角色进入对应页面。后台创建推广员、编辑权限、重置密码、停用、启用和删除账号。
- 服务端校验权限，推广员只可获取本人流水。修改自己密码、被重置密码、被停用或被删除后，原有登录会话失效。
- 推广员工作台、流水筛选和单笔详情，支持查看同一业务单关联的明细。手机端采用卡片，电脑端采用表格。

目前流水和公告页面可用于演示。两个官方系统的接口、公告发布、AI 客服和飞书工单尚待接入。接入流水时，同一业务的官方记录需要映射到经确认的统一业务单号，原始官方流水号由来源系统和编号共同标识。

## Render 与 Supabase

1. 在 Supabase 创建 PostgreSQL 项目，从 Connect 复制 Session pooler 连接串，并填入该项目的数据库密码。
2. 在 Render 用仓库根目录的 `render.yaml` 创建 Blueprint。授权 Render 访问这个 GitHub 仓库，填入私密环境变量 `DATABASE_URL`。Render 会生成 `PLATFORM_ADMIN_PASSWORD`，在服务的环境变量中查看。
3. 应用首次启动会在 PostgreSQL 的 `promoter_workspace` schema 下创建表。部署成功后通过 `/admin` 登录管理员账号，通过 `/portal` 登录推广员账号。健康检查地址是 `/healthz`。

Render 使用持久的外部数据库，启动时要求提供连接串。默认云端没有演示账号和样例数据。本机无 `DATABASE_URL` 时使用自己的 SQLite 数据库。
