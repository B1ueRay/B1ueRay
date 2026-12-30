import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
const t = { es: ["Esta página no existe", "Puede que el anuncio se haya vendido o retirado.", "Buscar coches"], en: ["This page does not exist", "The ad may have been sold or taken down.", "Search cars"], ru: ["Такой страницы нет", "Возможно, машину продали или объявление сняли.", "Искать авто"] };
export default async function NotFound() { const x = t[await getLocale()]; return <div className="wrap grid justify-items-start gap-4 py-16"><h1>{x[0]}</h1><p>{x[1]}</p><Link href="/coches" className="btn btn-main">{x[2]}</Link></div>; }
