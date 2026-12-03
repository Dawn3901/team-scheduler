/** 桌面壳的服务器地址解析；纯函数，便于单测。 */

export interface DesktopConfig {
  serverUrl?: string;
}

export interface ServerUrlSources {
  /** --server-url= 或兼容的 --web-url= */
  argument?: string;
  /** TEAMSYNC_SERVER_URL */
  env?: string;
  /** 旧变量 TEAMSYNC_WEB_URL，保留兼容 */
  legacyEnv?: string;
  /** desktop.config.json */
  config?: string;
  /** 打包产物中必须使用 HTTPS */
  packaged: boolean;
}

/**
 * 校验并规范化远程地址。
 *
 * - 只接受 http/https；
 * - 生产包强制 HTTPS，避免把密码和 Cookie 发到明文 HTTP；
 * - 拒绝 URL 中携带账号密码，避免误配置泄露。
 */
export function normalizeServerUrl(raw: string, packaged: boolean): string {
  const value = raw.trim();
  if (!value) {
    throw new Error("服务器地址不能为空");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`服务器地址不是合法 URL：${value}`);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("服务器地址只支持 http/https");
  }
  if (url.username || url.password) {
    throw new Error("服务器地址不能包含账号或密码");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("服务器地址必须是站点根地址，不能带路径、查询参数或锚点");
  }
  if (packaged && url.protocol !== "https:") {
    throw new Error("安装包只能连接 HTTPS 服务器；请检查 desktop.config.json");
  }

  return url.toString();
}

/** 按“命令行 > 环境变量 > 配置文件”的顺序取地址；都没有则返回 null。 */
export function resolveServerUrl(sources: ServerUrlSources): string | null {
  const raw = [sources.argument, sources.env, sources.legacyEnv, sources.config]
    .find((value) => typeof value === "string" && value.trim() !== "");
  if (!raw) {
    return null;
  }
  return normalizeServerUrl(raw, sources.packaged);
}
