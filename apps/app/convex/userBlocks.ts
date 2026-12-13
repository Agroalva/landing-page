import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { authComponent } from "./auth";
import { getOptionalViewerId, hasBlocked } from "./lib/blocks";

const blockedUserValidator = v.object({
    userId: v.string(),
    displayName: v.string(),
    avatarId: v.optional(v.id("_storage")),
    avatarUrl: v.union(v.string(), v.null()),
    blockedAt: v.number(),
});

// Block a user: they can no longer message the current user, and their
// listings disappear from the current user's search. Blocking twice is a no-op.
export const block = mutation({
    args: { userId: v.string() },
    returns: v.null(),
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new ConvexError("Debes iniciar sesión para bloquear a un usuario");
        }
        const blockerId = user._id as string;
        if (blockerId === args.userId) {
            throw new ConvexError("No puedes bloquearte a ti mismo");
        }
        if (await hasBlocked(ctx, blockerId, args.userId)) {
            return null;
        }

        await ctx.db.insert("userBlocks", {
            blockerId,
            blockedId: args.userId,
            createdAt: Date.now(),
        });
        return null;
    },
});

export const unblock = mutation({
    args: { userId: v.string() },
    returns: v.null(),
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new ConvexError("Debes iniciar sesión");
        }

        const blocks = await ctx.db
            .query("userBlocks")
            .withIndex("by_blocker_blocked", (q) =>
                q.eq("blockerId", user._id as string).eq("blockedId", args.userId),
            )
            .collect();
        for (const block of blocks) {
            await ctx.db.delete(block._id);
        }
        return null;
    },
});

// Whether the current user blocked `userId` (false for guests). It does not
// reveal whether `userId` blocked the current user.
export const isBlocked = query({
    args: { userId: v.string() },
    returns: v.boolean(),
    handler: async (ctx, args) => {
        const viewerId = await getOptionalViewerId(ctx);
        if (!viewerId) {
            return false;
        }
        return await hasBlocked(ctx, viewerId, args.userId);
    },
});

// Users blocked by the current user, most recent first (for Settings).
export const listMine = query({
    args: {},
    returns: v.array(blockedUserValidator),
    handler: async (ctx) => {
        const viewerId = await getOptionalViewerId(ctx);
        if (!viewerId) {
            return [];
        }

        const blocks = await ctx.db
            .query("userBlocks")
            .withIndex("by_blocker", (q) => q.eq("blockerId", viewerId))
            .collect();
        blocks.sort((a, b) => b.createdAt - a.createdAt);

        return await Promise.all(blocks.map(async (block) => {
            const profile = await ctx.db
                .query("profiles")
                .withIndex("by_userId", (q) => q.eq("userId", block.blockedId))
                .first();
            return {
                userId: block.blockedId,
                displayName: profile?.displayName || "Usuario de Agroalva",
                avatarId: profile?.avatarId,
                avatarUrl: profile?.avatarId ? await ctx.storage.getUrl(profile.avatarId) : null,
                blockedAt: block.createdAt,
            };
        }));
    },
});
