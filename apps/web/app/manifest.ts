import type { MetadataRoute } from "next";

// Web app manifest: lets the site be added to the home screen as a standalone
// app, which iOS requires before it allows web push notifications.
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "Agroalva - Mercado del Agro Argentino",
        short_name: "Agroalva",
        description:
            "Conectamos productores, distribuidores y prestadores de servicios. Alquilá maquinaria, comprá insumos y vendé tu producción en un solo lugar.",
        lang: "es-AR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#f7f6ef",
        theme_color: "#1f5b3b",
        icons: [
            {
                src: "/icon-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/favicon-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/icon-maskable-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
            },
        ],
    };
}
