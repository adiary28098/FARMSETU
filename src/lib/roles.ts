import type { Role } from "@prisma/client";

const adminRoles: Role[] = [
  "ADMIN",
  "SUPER_ADMIN",
  "OPERATIONS_ADMIN",
  "FINANCE_ADMIN",
  "SUPPORT_ADMIN",
  "MARKETING_ADMIN",
  "PRODUCT_MODERATOR",
  "SELLER_VERIFICATION",
  "CONTENT_MANAGER",
];

export function canAccessWorkspace(primaryRole: Role, grantedRoles: Role[], requested: Role): boolean {
  const effectiveRoles = new Set<Role>([primaryRole, ...grantedRoles]);
  return requested === "ADMIN"
    ? adminRoles.some(role => effectiveRoles.has(role))
    : effectiveRoles.has(requested);
}
