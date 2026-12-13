import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { authComponent } from "./auth";
import { internal } from "./_generated/api";
import { getCategoryById } from "../config/taxonomy";
import type { AttributeValueMap, CategoryId } from "../config/taxonomy";
import { buildProductSearchText } from "./productSearch";
import { onlyActiveListings } from "./listingStatus";
import { withoutHiddenAuthors } from "./lib/blocks";
import { listingStatusValidator } from "./schema/products";
import { getClosedStatusForType, getListingStatus } from "../config/listing-status";
import { recordDailyView } from "./productStats";
import { isPriceDrop } from "./priceDropAlerts";
import {
    excludePersonalListings,
    resolveTaxonomyFilter,
    shouldExcludePersonalListings,
} from "./taxonomy";

const attributeValueValidator = v.union(
    v.string(),
    v.number(),
    v.boolean(),
    v.array(v.string()),
    v.object({
        min: v.optional(v.number()),
        max: v.optional(v.number()),
    }),
);

const attributesValidator = v.optional(v.record(v.string(), attributeValueValidator));

const normalizeAttributes = (attributes?: AttributeValueMap | null): AttributeValueMap | undefined => {
    if (!attributes) {
        return undefined;
    }

    const normalized: AttributeValueMap = {};
    for (const [key, rawValue] of Object.entries(attributes)) {
        if (rawValue === undefined || rawValue === null) {
            continue;
        }

        if (typeof rawValue === "string") {
            const trimmed = rawValue.trim();
            if (!trimmed) {
                continue;
            }
            normalized[key] = trimmed;
            continue;
        }

        if (Array.isArray(rawValue)) {
            const cleaned = rawValue
                .map((item) => (typeof item === "string" ? item.trim() : item))
                .filter((item): item is string => typeof item === "string" && item.length > 0);
            if (cleaned.length === 0) {
                continue;
            }
            normalized[key] = cleaned;
            continue;
        }

        if (typeof rawValue === "object") {
            const rangeValue = rawValue as { min?: number; max?: number };
            const hasMin = typeof rangeValue.min === "number";
            const hasMax = typeof rangeValue.max === "number";
            if (!hasMin && !hasMax) {
                continue;
            }
            normalized[key] = {
                ...(hasMin ? { min: rangeValue.min } : {}),
                ...(hasMax ? { max: rangeValue.max } : {}),
            };
            continue;
        }

        normalized[key] = rawValue as any;
    }

    return Object.keys(normalized).length > 0 ? normalized : undefined;
};

const getLegacyCategoryLabel = (
    categoryId?: CategoryId,
    fallback?: string | null,
) => {
    if (categoryId) {
        return getCategoryById(categoryId)?.label ?? fallback ?? undefined;
    }
    return fallback ?? undefined;
};

const publicLocationValidator = v.optional(v.object({
    address: v.optional(v.string()),
    label: v.optional(v.string()),
}));

const shareProductValidator = v.object({
    _id: v.id("products"),
    name: v.string(),
    description: v.optional(v.string()),
    price: v.optional(v.number()),
    currency: v.optional(v.string()),
    type: v.union(v.literal("rent"), v.literal("sell")),
    category: v.optional(v.string()),
    familyId: v.optional(v.string()),
    categoryId: v.optional(v.string()),
    location: publicLocationValidator,
    createdAt: v.number(),
    primaryImageUrl: v.optional(v.string()),
    authorDisplayName: v.optional(v.string()),
    status: v.optional(listingStatusValidator),
});

const applyListingTypeFilter = (query: any, listingType?: "rent" | "sell") => {
    if (!listingType) {
        return query;
    }

    return query.filter((q: any) => q.eq(q.field("type"), listingType));
};

// Clients released before 1.2.9 request a single 20-item page with no way to
// load more, so serve them a larger page. Newer clients send clientPaginates.
const MIN_FEED_PAGE_SIZE = 100;

// Create a new product
export const create = mutation({
    args: {
        name: v.string(),
        description: v.optional(v.string()),
        type: v.union(v.literal("rent"), v.literal("sell")),
        category: v.optional(v.string()),
        familyId: v.optional(v.string()),
        categoryId: v.optional(v.string()),
        attributes: attributesValidator,
        price: v.optional(v.number()),
        currency: v.optional(v.string()),
        mediaIds: v.optional(v.array(v.id("_storage"))),
        location: v.optional(v.object({
            latitude: v.number(),
            longitude: v.number(),
            accuracy: v.optional(v.number()),
            address: v.optional(v.string()),
            label: v.optional(v.string()),
        })),
    },
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new Error("Not authenticated");
        }

        if (!args.name.trim()) {
            throw new Error("Product name cannot be empty");
        }

        if (!args.mediaIds || args.mediaIds.length === 0) {
            throw new Error("Debes agregar al menos una foto de portada");
        }

        const { resolvedFamily, resolvedCategory } = resolveTaxonomyFilter(args.familyId, args.categoryId);
        const normalizedAttributes = normalizeAttributes(args.attributes);
        const legacyCategory = getLegacyCategoryLabel(resolvedCategory, args.category);

        const productId = await ctx.db.insert("products", {
            authorId: user._id as string,
            name: args.name.trim(),
            searchText: buildProductSearchText(args.name, args.location, normalizedAttributes),
            description: args.description?.trim(),
            type: args.type,
            category: legacyCategory,
            familyId: resolvedFamily,
            categoryId: resolvedCategory,
            attributes: normalizedAttributes,
            price: args.price,
            currency: args.currency,
            mediaIds: args.mediaIds || [],
            location: args.location,
            viewCount: 0,
            status: "active",
            createdAt: Date.now(),
            updatedAt: Date.now(),
        });

        // Saved-search alerts run in the background so publishing stays fast.
        await ctx.scheduler.runAfter(0, internal.savedSearches.matchNewProduct, { productId });

        return productId;
    },
});

// Get feed of products (chronological) with optional category filter and pagination
export const feed = query({
    args: {
        paginationOpts: paginationOptsValidator,
        familyId: v.optional(v.string()),
        categoryId: v.optional(v.string()),
        legacyCategory: v.optional(v.string()),
        listingType: v.optional(v.union(v.literal("rent"), v.literal("sell"))),
        clientPaginates: v.optional(v.boolean()),
    },
    handler: async (ctx, args) => {
        const { resolvedFamily, resolvedCategory } = resolveTaxonomyFilter(args.familyId, args.categoryId);
        const paginationOpts = args.clientPaginates
            ? args.paginationOpts
            : {
                ...args.paginationOpts,
                numItems: Math.max(args.paginationOpts.numItems, MIN_FEED_PAGE_SIZE),
            };

        if (resolvedCategory) {
            const query = applyListingTypeFilter(
                onlyActiveListings(
                    ctx.db
                        .query("products")
                        .withIndex("by_family_category", (q) =>
                        q.eq("familyId", resolvedFamily as string).eq("categoryId", resolvedCategory as string),
                        ),
                ),
                args.listingType,
            );

            return await withoutHiddenAuthors(
                ctx,
                await query.order("desc").paginate(paginationOpts),
            );
        }

        if (resolvedFamily) {
            const query = applyListingTypeFilter(
                onlyActiveListings(
                    ctx.db
                        .query("products")
                        .withIndex("by_family", (q) => q.eq("familyId", resolvedFamily as string)),
                ),
                args.listingType,
            );

            return await withoutHiddenAuthors(
                ctx,
                await query.order("desc").paginate(paginationOpts),
            );
        }

        const excludePersonal = shouldExcludePersonalListings(args.listingType, resolvedFamily);

        if (args.legacyCategory && args.legacyCategory !== "Todos") {
            let query = applyListingTypeFilter(
                onlyActiveListings(
                    ctx.db
                        .query("products")
                        .withIndex("by_category_createdAt", (q) =>
                        q.eq("category", args.legacyCategory),
                        ),
                ),
                args.listingType,
            );
            if (excludePersonal) {
                query = excludePersonalListings(query);
            }

            return await withoutHiddenAuthors(
                ctx,
                await query.order("desc").paginate(paginationOpts),
            );
        }

        let query = applyListingTypeFilter(
            onlyActiveListings(
                ctx.db
                    .query("products")
                    .withIndex("by_createdAt"),
            ),
            args.listingType,
        );
        if (excludePersonal) {
            query = excludePersonalListings(query);
        }

        return await withoutHiddenAuthors(
            ctx,
            await query.order("desc").paginate(paginationOpts),
        );
    },
});

// Get a single product by ID
export const getById = query({
    args: {
        productId: v.id("products"),
    },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.productId);
    },
});

export const getShareById = query({
    args: {
        productId: v.id("products"),
    },
    returns: v.union(shareProductValidator, v.null()),
    handler: async (ctx, args) => {
        const product = await ctx.db.get(args.productId);
        if (!product) {
            return null;
        }

        const profile = await ctx.db
            .query("profiles")
            .withIndex("by_userId", (q) => q.eq("userId", product.authorId))
            .first();

        const primaryImageId = product.mediaIds?.[0];
        const primaryImageUrl = primaryImageId ? await ctx.storage.getUrl(primaryImageId) ?? undefined : undefined;

        return {
            _id: product._id,
            name: product.name,
            description: product.description,
            price: product.price,
            currency: product.currency,
            type: product.type,
            category: product.category,
            familyId: product.familyId,
            categoryId: product.categoryId,
            location: product.location
                ? {
                    address: product.location.address,
                    label: product.location.label,
                }
                : undefined,
            createdAt: product.createdAt,
            primaryImageUrl,
            authorDisplayName: profile?.displayName,
            status: getListingStatus(product.status),
        };
    },
});

// Get products by a specific user. The author sees all of their listings
// (any status, used by "Mis publicaciones" and the own profile tab); everyone
// else only sees active ones.
export const byUser = query({
    args: {
        userId: v.string(),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const limit = args.limit || 20;

        let viewerId: string | null = null;
        try {
            const user = await authComponent.getAuthUser(ctx);
            viewerId = (user?._id as string | undefined) ?? null;
        } catch {
            viewerId = null;
        }

        const productsQuery = ctx.db
            .query("products")
            .withIndex("by_authorId", (q) => q.eq("authorId", args.userId));

        const visibleQuery = viewerId === args.userId
            ? productsQuery
            : onlyActiveListings(productsQuery);

        return await visibleQuery
            .order("desc")
            .take(limit);
    },
});

// Change the publication status (only by author). Replaces deleting a listing
// when it was sold/rented or the author wants to hide it for a while, keeping
// views, favorites and conversations.
export const updateStatus = mutation({
    args: {
        productId: v.id("products"),
        status: listingStatusValidator,
    },
    returns: v.null(),
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new Error("Not authenticated");
        }

        const product = await ctx.db.get(args.productId);
        if (!product) {
            throw new Error("Product not found");
        }

        if (product.authorId !== (user._id as string)) {
            throw new Error("Not authorized to update this product");
        }

        if (
            (args.status === "sold" || args.status === "rented") &&
            args.status !== getClosedStatusForType(product.type)
        ) {
            throw new Error(
                product.type === "sell"
                    ? "Una publicación de venta solo puede marcarse como vendida"
                    : "Una publicación de servicio solo puede marcarse como alquilada",
            );
        }

        if (getListingStatus(product.status) === args.status) {
            return null;
        }

        await ctx.db.patch(args.productId, {
            status: args.status,
            statusUpdatedAt: Date.now(),
        });

        return null;
    },
});

// Delete a product (only by author)
export const deleteProduct = mutation({
    args: {
        productId: v.id("products"),
    },
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new Error("Not authenticated");
        }

        const product = await ctx.db.get(args.productId);
        if (!product) {
            throw new Error("Product not found");
        }

        if (product.authorId !== (user._id as string)) {
            throw new Error("Not authorized to delete this product");
        }

        await ctx.db.delete(args.productId);
        await ctx.scheduler.runAfter(0, internal.productStats.deleteStatsForProduct, {
            productId: args.productId,
        });
    },
});

// Increment view count for a product
export const incrementViewCount = mutation({
    args: {
        productId: v.id("products"),
    },
    handler: async (ctx, args) => {
        const product = await ctx.db.get(args.productId);
        if (!product) {
            throw new Error("Product not found");
        }

        // The author opening their own listing is not a visit.
        let viewerId: string | null = null;
        try {
            const viewer = await authComponent.safeGetAuthUser(ctx);
            viewerId = viewer ? (viewer._id as string) : null;
        } catch {
            viewerId = null;
        }
        if (viewerId && viewerId === product.authorId) {
            return;
        }

        const currentViewCount = product.viewCount || 0;
        await ctx.db.patch(args.productId, {
            viewCount: currentViewCount + 1,
        });
        await recordDailyView(ctx, product);
    },
});

// Update a product (only by author)
export const update = mutation({
    args: {
        productId: v.id("products"),
        name: v.optional(v.string()),
        description: v.optional(v.string()),
        type: v.optional(v.union(v.literal("rent"), v.literal("sell"))),
        category: v.optional(v.string()),
        familyId: v.optional(v.string()),
        categoryId: v.optional(v.string()),
        attributes: attributesValidator,
        price: v.optional(v.number()),
        currency: v.optional(v.string()),
        mediaIds: v.optional(v.array(v.id("_storage"))),
        location: v.optional(v.object({
            latitude: v.number(),
            longitude: v.number(),
            accuracy: v.optional(v.number()),
            address: v.optional(v.string()),
            label: v.optional(v.string()),
        })),
    },
    handler: async (ctx, args) => {
        const user = await authComponent.getAuthUser(ctx);
        if (!user) {
            throw new Error("Not authenticated");
        }

        const product = await ctx.db.get(args.productId);
        if (!product) {
            throw new Error("Product not found");
        }

        if (product.authorId !== (user._id as string)) {
            throw new Error("Not authorized to update this product");
        }

        const updates: any = {
            updatedAt: Date.now(),
        };

        if (args.name !== undefined) {
            if (!args.name.trim()) {
                throw new Error("Product name cannot be empty");
            }
            updates.name = args.name.trim();
        }

        if (args.description !== undefined) {
            updates.description = args.description?.trim();
        }

        if (args.type !== undefined) {
            updates.type = args.type;
        }

        if (args.attributes !== undefined) {
            updates.attributes = normalizeAttributes(args.attributes);
        }

        if (args.familyId !== undefined || args.categoryId !== undefined || args.category !== undefined) {
            const { resolvedFamily, resolvedCategory } = resolveTaxonomyFilter(
                args.familyId ?? product.familyId,
                args.categoryId ?? product.categoryId,
            );

            updates.familyId = resolvedFamily;
            updates.categoryId = resolvedCategory;
            updates.category = getLegacyCategoryLabel(resolvedCategory, args.category ?? product.category);
        }

        if (args.price !== undefined) {
            updates.price = args.price;
        }

        if (args.currency !== undefined) {
            updates.currency = args.currency;
        }

        if (args.mediaIds !== undefined) {
            updates.mediaIds = args.mediaIds;
        }

        const resultingMediaIds = args.mediaIds ?? product.mediaIds ?? [];
        if (resultingMediaIds.length === 0) {
            throw new Error("Debes mantener al menos una foto de portada");
        }

        if (args.location !== undefined) {
            updates.location = args.location;
        }

        updates.searchText = buildProductSearchText(
            updates.name ?? product.name,
            updates.location ?? product.location,
            updates.attributes ?? product.attributes,
        );

        await ctx.db.patch(args.productId, updates);

        const nextPrice: number | undefined = updates.price ?? product.price;
        const nextCurrency: string | undefined = updates.currency ?? product.currency;
        if (isPriceDrop({
            previousPrice: product.price,
            previousCurrency: product.currency,
            nextPrice,
            nextCurrency,
        })) {
            // Favoriters are notified in the background so saving stays fast.
            await ctx.scheduler.runAfter(0, internal.priceDropAlerts.notifyFavoriters, {
                productId: args.productId,
                previousPrice: product.price!,
                newPrice: nextPrice!,
                currency: nextCurrency!,
            });
        }
    },
});
