import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: `${BRAND.name}: coches de segunda mano`, short_name: BRAND.name, description: "Compra y vende coches, motos, furgonetas y autocaravanas en España.",
    start_url: "/", scope: "/", display: "standalone", lang: "es", background_color: "#eef2f6", theme_color: "#0a4a9e", categories: ["shopping", "auto"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Buscar coches", url: "/coches", icons: [{ src: "/icon-192.png", sizes: "192x192" }] }, { name: "Vender mi coche", url: "/publicar", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Mensajes", url: "/cuenta/mensajes", icons: [{ src: "/icon-192.png", sizes: "192x192" }] }, { name: "Favoritos", url: "/cuenta/favoritos", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
