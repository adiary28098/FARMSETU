import type { Role } from "@prisma/client";

export const STAFF_ROLES = [
  "OPERATIONS_ADMIN",
  "FINANCE_ADMIN",
  "SUPPORT_ADMIN",
  "MARKETING_ADMIN",
  "PRODUCT_MODERATOR",
  "SELLER_VERIFICATION",
  "CONTENT_MANAGER",
] as const satisfies readonly Role[];

const adminRoles: Role[] = [
  "ADMIN",
  "SUPER_ADMIN",
  ...STAFF_ROLES,
];

export function isAdminWorkspaceRole(role: Role): boolean {
  return adminRoles.includes(role);
}

export function isMasterAdmin(primaryRole: Role): boolean {
  return primaryRole === "ADMIN" || primaryRole === "SUPER_ADMIN";
}

export function canAccessWorkspace(primaryRole: Role, grantedRoles: Role[], requested: Role): boolean {
  const effectiveRoles = new Set<Role>([primaryRole, ...grantedRoles]);
  return requested === "ADMIN"
    ? adminRoles.some(role => effectiveRoles.has(role))
    : effectiveRoles.has(requested);
}
