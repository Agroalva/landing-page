import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { authComponent } from "./auth";
import { productReportReasonValidator } from "./schema/productReports";

const MAX_DETAILS_LENGTH = 500;

async function getOptionalUserId(ctx: Parameters<typeof authComponent.getAuthUser>[0]) {
    try {
        const user = await authComponent.getAuthUser(ctx);
        return user ? (user._id as string) : null;
    } catch {
        return null;
    }
}

// Report someone else's listing. Reporting the same listing twice is a no-op,
// so clients can show the same confirmation without handling a duplicate error.
export const create = mutation({
    args: {
        productId: v.id("products"),
        reason: productReportReasonValidator,
        details: v.optional(v.string()),
    },
    returns: v.null(),
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new ConvexError("Debes iniciar sesión para reportar una publicación");
        }
        const reportedBy = user._id as string;

        const product = await ctx.db.get(args.productId);
        if (!product) {
            throw new ConvexError("No se encontró la publicación");
        }
        if (product.authorId === reportedBy) {
            throw new ConvexError("No puedes reportar tu propia publicación");
        }

        const details = args.details?.trim();
        if (details && details.length > MAX_DETAILS_LENGTH) {
            throw new ConvexError("El detalle no puede superar los 500 caracteres");
        }

        const existingReport = await ctx.db
            .query("productReports")
            .withIndex("by_productId_reportedBy", (q) =>
                q.eq("productId", args.productId).eq("reportedBy", reportedBy),
            )
            .first();
        if (existingReport) {
            return null;
        }

        const now = Date.now();
        await ctx.db.insert("productReports", {
            productId: args.productId,
            reportedBy,
            reason: args.reason,
            details: details || undefined,
            status: "pending",
            createdAt: now,
            updatedAt: now,
        });

        return null;
    },
});

// Whether the current user already reported this listing (false for guests).
export const hasReported = query({
    args: { productId: v.id("products") },
    returns: v.boolean(),
    handler: async (ctx, args) => {
        const userId = await getOptionalUserId(ctx);
        if (!userId) {
            return false;
        }

        const report = await ctx.db
            .query("productReports")
            .withIndex("by_productId_reportedBy", (q) =>
                q.eq("productId", args.productId).eq("reportedBy", userId),
            )
            .first();
        return report !== null;
    },
});
