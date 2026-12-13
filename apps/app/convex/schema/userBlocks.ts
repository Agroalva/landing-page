import { defineTable } from "convex/server";
import { v } from "convex/values";

// `blockerId` blocked `blockedId` (both Better Auth user IDs).
export const userBlocksTable = defineTable({
    blockerId: v.string(),
    blockedId: v.string(),
    createdAt: v.number(),
})
    .index("by_blocker", ["blockerId"])
    .index("by_blocker_blocked", ["blockerId", "blockedId"])
    .index("by_blocked", ["blockedId"]);
