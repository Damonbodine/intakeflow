import { QueryCtx, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";

/** Roles that work inside the organization and may see client records. */
export const STAFF_ROLES = ["Admin", "ProgramManager", "IntakeWorker"];

/** The signed-in person's own user record, whatever its status. */
export async function getCurrentUser(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .first();
}

/** The signed-in user, only if an Admin has activated them. */
export async function getActiveUser(ctx: QueryCtx | MutationCtx) {
  const user = await getCurrentUser(ctx);
  if (!user || !user.isActive) return null;
  return user;
}

/** An active staff member (Admin, Program Manager or Intake Worker), else null. */
export async function getStaffUser(ctx: QueryCtx | MutationCtx) {
  const user = await getActiveUser(ctx);
  if (!user || !STAFF_ROLES.includes(user.role)) return null;
  return user;
}

/** An active user with one of the given roles, or throws. */
export async function requireRole(ctx: QueryCtx | MutationCtx, roles: string[]) {
  const user = await getActiveUser(ctx);
  if (!user) throw new Error("Not authenticated");
  if (!roles.includes(user.role)) throw new Error("Your role does not have permission for this action");
  return user;
}

/**
 * True if the caller may see this client's records: any active staff member,
 * or a Client User whose account an Admin linked to this client.
 */
export async function canSeeClient(ctx: QueryCtx | MutationCtx, clientId: Id<"clients">) {
  const user = await getActiveUser(ctx);
  if (!user) return false;
  if (STAFF_ROLES.includes(user.role)) return true;
  return user.role === "ClientUser" && user.clientId === clientId;
}
