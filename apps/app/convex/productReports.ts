import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { authComponent } from "./auth";
import { requireAdmin } from "./lib/admin";
import { listingStatusValidator } from "./schema/products";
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

async function getDisplayName(ctx: QueryCtx, userId: string) {
    const profile = await ctx.db
        .query("profiles")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .first();
    return profile?.displayName || "Usuario de Agroalva";
}

// Admin panel: pending listing reports, oldest first.
export const listPending = query({
    args: { limit: v.optional(v.number()) },
    returns: v.array(v.object({
        _id: v.id("productReports"),
        productId: v.id("products"),
        reportedBy: v.string(),
        reporterName: v.string(),
        reason: productReportReasonValidator,
        details: v.optional(v.string()),
        createdAt: v.number(),
        product: v.union(v.object({
            name: v.string(),
            description: v.optional(v.string()),
            authorId: v.string(),
            authorName: v.string(),
            status: v.optional(listingStatusValidator),
            imageUrl: v.union(v.string(), v.null()),
        }), v.null()),
    })),
    handler: async (ctx, args) => {
        await requireAdmin(ctx);
        const reports = await ctx.db
            .query("productReports")
            .withIndex("by_status_createdAt", (q) => q.eq("status", "pending"))
            .order("asc")
            .take(Math.min(Math.max(args.limit || 50, 1), 100));

        return await Promise.all(reports.map(async (report) => {
            const product = await ctx.db.get(report.productId);
            const firstImageId = product?.mediaIds?.[0];
            return {
                _id: report._id,
                productId: report.productId,
                reportedBy: report.reportedBy,
                reporterName: await getDisplayName(ctx, report.reportedBy),
                reason: report.reason,
                details: report.details,
                createdAt: report.createdAt,
                product: product ? {
                    name: product.name,
                    description: product.description,
                    authorId: product.authorId,
                    authorName: await getDisplayName(ctx, product.authorId),
                    status: product.status,
                    imageUrl: firstImageId ? await ctx.storage.getUrl(firstImageId) : null,
                } : null,
            };
        }));
    },
});

export const resolve = mutation({
    args: {
        reportId: v.id("productReports"),
        status: v.union(v.literal("reviewed"), v.literal("dismissed")),
    },
    returns: v.null(),
    handler: async (ctx, args) => {
        await requireAdmin(ctx);
        const report = await ctx.db.get(args.reportId);
        if (!report) {
            return null;
        }

        await ctx.db.patch(report._id, {
            status: args.status,
            updatedAt: Date.now(),
        });
        return null;
    },
});

async function markPendingReportsReviewed(ctx: MutationCtx, productId: Id<"products">) {
    const reports = await ctx.db
        .query("productReports")
        .withIndex("by_productId", (q) => q.eq("productId", productId))
        .collect();
    const now = Date.now();
    for (const report of reports) {
        if (report.status === "pending") {
            await ctx.db.patch(report._id, { status: "reviewed", updatedAt: now });
        }
    }
}

// Pauses the reported listing (it disappears from the feed and search, like
// when its author pauses it) and marks every pending report on it as reviewed.
export const pauseProduct = mutation({
    args: { reportId: v.id("productReports") },
    returns: v.null(),
    handler: async (ctx, args) => {
        await requireAdmin(ctx);
        const report = await ctx.db.get(args.reportId);
        if (!report) {
            return null;
        }

        const product = await ctx.db.get(report.productId);
        if (product && (product.status ?? "active") === "active") {
            await ctx.db.patch(product._id, {
                status: "paused",
                statusUpdatedAt: Date.now(),
            });
        }
        await markPendingReportsReviewed(ctx, report.productId);
        return null;
    },
});
