export interface HealthStatus {
  status: "ok" | "error";
  db: "ok" | "error";
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface UserSummary {
  id: number;
  username: string;
  display_name: string;
  avatar_color: string;
  /** AUTH-8：上传头像地址；未上传为 null，前端回退首字母 + avatar_color。 */
  avatar_url?: string | null;
  /** 用户时区（IANA）；旧服务端可能不返回，前端用浏览器时区兜底。 */
  timezone?: string;
}

export type TeamRole = "owner" | "admin" | "member";

export interface TeamSummary {
  id: number;
  name: string;
  description: string | null;
  invite_code: string;
  owner_id: number;
  timezone: string;
  my_role: TeamRole;
  member_count: number;
}

/** 契约：所有列表都返回 { items, total }，不是裸数组。 */
export interface Paginated<T> {
  items: T[];
  total: number;
}
