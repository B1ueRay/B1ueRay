"use client";
import { useLocale } from "@/i18n/client";
const t = { es: ["No hemos podido cargar la página", "Volver a intentar"], en: ["We could not load the page", "Try again"], ru: ["Не удалось загрузить страницу", "Попробовать ещё раз"] };
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) { const x = t[useLocale()]; return <div className="wrap grid justify-items-start gap-4 py-16"><h1>{x[0]}</h1><button className="btn btn-main" onClick={reset}>{x[1]}</button></div>; }
