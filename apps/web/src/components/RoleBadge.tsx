import type { TeamRole } from "@teamsync/shared";

import { ROLE_LABELS } from "../lib/copy";

export function RoleBadge({ role }: { role: TeamRole }) {
  return <span className={`badge badge-${role}`}>{ROLE_LABELS[role]}</span>;
}
