import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { authComponent } from "./auth";
import { resolveTaxonomyFilter, shouldExcludePersonalListings } from "./taxonomy";
import { onlyActiveListings } from "./listingStatus";
import { productsTable } from "./schema/products";
import { loadUsdArsRate } from "./lib/exchangeRate";
import { getHiddenAuthorIdsForViewer } from "./lib/blocks";
import {
    discoverListings,
    listingFilterFields,
    listingSortValidator,
    parseOffsetCursor,
} from "./lib/listingFilters";

const toPublicProfile = (profile: any) => ({
    _id: profile._id,
    _creationTime: profile._creationTime,
    userId: profile.userId,
    displayName: profile.displayName,
    avatarId: profile.avatarId,
    bio: profile.bio,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
});

// Search across products and profiles with category filtering and pagination
export const querySearch = query({
    args: {
        query: v.string(),
        familyId: v.optional(v.string()),
        categoryId: v.optional(v.string()),
        listingType: v.optional(v.union(v.literal("rent"), v.literal("sell"))),
        legacyCategory: v.optional(v.string()),
        limit: v.optional(v.number()),
        cursor: v.optional(v.string()),
        clientPaginates: v.optional(v.boolean()),
    },
    handler: async (ctx, args) => {
        // Clients released before 1.2.9 can't page search results, so give them a larger page.
        const requestedLimit = args.limit || 20;
        const limit = args.clientPaginates ? requestedLimit : Math.max(requestedLimit, 100);
        const productOffset = (() => {
            if (!args.cursor) {
                return 0;
            }

            const parsedOffset = Number.parseInt(args.cursor.split(/[:-]/)[0] ?? "", 10);
            return Number.isFinite(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;
        })();
        const searchTerm = args.query.toLowerCase().trim();
        let user = null;
        try {
            user = await authComponent.getAuthUser(ctx);
        } catch {
            // Guest search is allowed; unauthenticated users receive public profile fields only.
            user = null;
        }

        // Require minimum 3 characters to avoid expensive queries
        if (!searchTerm || searchTerm.length < 3) {
            return { 
                products: [], 
                profiles: [], 
                nextCursor: null,
                hasMore: false,
            };
        }

        // Use search index for products if available, otherwise fall back to filtered query
        let matchingProducts;
        
        const { resolvedFamily, resolvedCategory } = resolveTaxonomyFilter(args.familyId, args.categoryId);

        let productQuery;

        if (resolvedCategory) {
            if (!resolvedFamily) {
                throw new Error("No se pudo resolver la familia para la categoría seleccionada");
            }
            productQuery = ctx.db
                .query("products")
                .withIndex("by_family_category", (q) =>
                    q.eq("familyId", resolvedFamily as string).eq("categoryId", resolvedCategory as string),
                )
                .order("desc");
        } else if (resolvedFamily) {
            productQuery = ctx.db
                .query("products")
                .withIndex("by_family", (q) => q.eq("familyId", resolvedFamily as string))
                .order("desc");
        } else if (args.legacyCategory && args.legacyCategory !== "Todos") {
            productQuery = ctx.db
                .query("products")
                .withIndex("by_category_createdAt", (q) =>
                    q.eq("category", args.legacyCategory),
                )
                .order("desc");
        } else {
            productQuery = ctx.db
                .query("products")
                .withIndex("by_createdAt")
                .order("desc");
        }

        // Only active listings; filtered before take() so paused/sold ones don't
        // use up the 500-item window.
        const recentProducts: Doc<"products">[] = await onlyActiveListings(productQuery).take(500);
        const excludePersonal = shouldExcludePersonalListings(args.listingType, resolvedFamily);
        // Listings from users the viewer blocked are hidden.
        const hiddenAuthorIds = user
            ? await getHiddenAuthorIdsForViewer(ctx)
            : new Set<string>();
        
        const allMatchingProducts = recentProducts
            .filter(product => 
                !hiddenAuthorIds.has(product.authorId) &&
                (args.listingType ? product.type === args.listingType : true) &&
                (excludePersonal ? product.familyId !== "personal" : true) &&
                (
                    product.name.toLowerCase().includes(searchTerm) ||
                    product.description?.toLowerCase().includes(searchTerm)
                )
            );
        matchingProducts = allMatchingProducts.slice(productOffset, productOffset + limit);

        // Search profiles - limit fetch for performance
        const allProfiles = await ctx.db
            .query("profiles")
            .take(100); // Reduced from 500 for better performance
        
        const matchingProfiles = allProfiles
            .filter(profile =>
                profile.displayName.toLowerCase().includes(searchTerm) ||
                profile.bio?.toLowerCase().includes(searchTerm)
            )
            .slice(0, limit);

        const nextProductOffset = productOffset + matchingProducts.length;
        const hasMore = nextProductOffset < allMatchingProducts.length;
        const nextCursor = hasMore ? String(nextProductOffset) : null;

        return {
            products: matchingProducts,
            profiles: user ? matchingProfiles : matchingProfiles.map(toPublicProfile),
            nextCursor,
            hasMore,
        };
    },
});

const productDocValidator = v.object({
    _id: v.id("products"),
    _creationTime: v.number(),
    ...productsTable.validator.fields,
    // Present only for "near me" searches.
    distanceKm: v.optional(v.number()),
});

const exchangeRateValidator = v.union(
    v.null(),
    v.object({
        usdArs: v.number(),
        source: v.string(),
        updatedAt: v.number(),
    }),
);

const DISCOVER_DEFAULT_LIMIT = 20;
const DISCOVER_MAX_LIMIT = 50;

// Listing search with price/year filters and sorting. Added for clients >= 1.2.11;
// older clients keep using querySearch / products.feed, which are unchanged.
export const discover = query({
    args: {
        ...listingFilterFields,
        sort: v.optional(listingSortValidator),
        limit: v.optional(v.number()),
        cursor: v.optional(v.string()),
    },
    returns: v.object({
        products: v.array(productDocValidator),
        nextCursor: v.union(v.string(), v.null()),
        hasMore: v.boolean(),
        exchangeRate: exchangeRateValidator,
    }),
    handler: async (ctx, args) => {
        const { sort, limit, cursor, ...filters } = args;
        const rate = await loadUsdArsRate(ctx);
        const result = await discoverListings(ctx, {
            filters,
            sort,
            offset: parseOffsetCursor(cursor),
            limit: Math.min(Math.max(limit ?? DISCOVER_DEFAULT_LIMIT, 1), DISCOVER_MAX_LIMIT),
            rate,
            hiddenAuthorIds: await getHiddenAuthorIdsForViewer(ctx),
        });

        return {
            products: result.page.map(({ product, distanceKm }) =>
                distanceKm === undefined ? product : { ...product, distanceKm },
            ),
            nextCursor: result.nextCursor,
            hasMore: result.hasMore,
            exchangeRate: rate,
        };
    },
});

// Profile matches for the search screen (the product side lives in `discover`).
export const searchProfiles = query({
    args: {
        query: v.string(),
        limit: v.optional(v.number()),
    },
    returns: v.array(v.object({
        _id: v.id("profiles"),
        userId: v.string(),
        displayName: v.string(),
    })),
    handler: async (ctx, args) => {
        const searchTerm = args.query.toLowerCase().trim();
        if (searchTerm.length < 3) {
            return [];
        }

        const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);
        const profiles = await ctx.db.query("profiles").take(100);

        return profiles
            .filter((profile) =>
                profile.displayName.toLowerCase().includes(searchTerm) ||
                profile.bio?.toLowerCase().includes(searchTerm),
            )
            .slice(0, limit)
            .map((profile) => ({
                _id: profile._id,
                userId: profile.userId,
                displayName: profile.displayName,
            }));
    },
});
