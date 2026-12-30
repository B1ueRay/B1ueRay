import type { MetadataRoute } from "next";
import { LOCALES, localePath } from "@/i18n";
import { BRAND, isDemo } from "@/lib/brand";
export const dynamic = "force-dynamic";
const PRIVATE = ["/cuenta", "/admin", "/publicar", "/entrar", "/registro", "/recuperar", "/nueva-contrasena", "/pago", "/desistir/confirmar", "/denunciar/reclamar", "/opiniones/nueva"];
export default function robots(): MetadataRoute.Robots {
  if (isDemo()) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", ...LOCALES.flatMap((l) => PRIVATE.map((p) => localePath(l, p)))] }, sitemap: `${BRAND.url}/sitemap.xml` };
}
