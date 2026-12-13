import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { authComponent } from "../auth";

type BlocksCtx = QueryCtx | MutationCtx;

/** Current user ID, or null for guests (never throws). */
export async function getOptionalViewerId(ctx: BlocksCtx) {
    try {
        const user = await authComponent.getAuthUser(ctx);
        return user ? (user._id as string) : null;
    } catch {
        return null;
    }
}

/** True when `blockerId` has blocked `blockedId`. */
export async function hasBlocked(ctx: BlocksCtx, blockerId: string, blockedId: string) {
    const block = await ctx.db
        .query("userBlocks")
        .withIndex("by_blocker_blocked", (q) =>
            q.eq("blockerId", blockerId).eq("blockedId", blockedId),
        )
        .first();
    return block !== null;
}

/** IDs of the users `blockerId` has blocked. */
export async function getBlockedUserIds(ctx: BlocksCtx, blockerId: string) {
    const blocks = await ctx.db
        .query("userBlocks")
        .withIndex("by_blocker", (q) => q.eq("blockerId", blockerId))
        .collect();
    return new Set(blocks.map((block) => block.blockedId));
}

/**
 * Authors whose listings the current viewer shouldn't see in search
 * (the users they blocked). Empty for guests.
 */
export async function getHiddenAuthorIdsForViewer(ctx: BlocksCtx) {
    const viewerId = await getOptionalViewerId(ctx);
    return viewerId ? await getBlockedUserIds(ctx, viewerId) : new Set<string>();
}

export const BLOCKED_BY_OTHER_MESSAGE = "No puedes enviar mensajes a este usuario";
export const BLOCKED_BY_ME_MESSAGE = "Bloqueaste a este usuario. Desbloquéalo para enviarle mensajes";

/**
 * Error message when `senderId` can't message one of `otherMemberIds` because
 * either side blocked the other, or null when messaging is allowed.
 */
export async function getMessagingBlockMessage(
    ctx: BlocksCtx,
    senderId: string,
    otherMemberIds: string[],
) {
    for (const otherId of otherMemberIds) {
        if (otherId === senderId) {
            continue;
        }
        if (await hasBlocked(ctx, otherId, senderId)) {
            return BLOCKED_BY_OTHER_MESSAGE;
        }
        if (await hasBlocked(ctx, senderId, otherId)) {
            return BLOCKED_BY_ME_MESSAGE;
        }
    }
    return null;
}

/** Drops listings by authors the viewer blocked from a page of results. */
export async function withoutHiddenAuthors<T extends { page: Doc<"products">[] }>(
    ctx: BlocksCtx,
    result: T,
): Promise<T> {
    const hiddenAuthorIds = await getHiddenAuthorIdsForViewer(ctx);
    if (hiddenAuthorIds.size === 0) {
        return result;
    }
    return {
        ...result,
        page: result.page.filter((product) => !hiddenAuthorIds.has(product.authorId)),
    };
}
