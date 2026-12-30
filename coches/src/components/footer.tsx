import { common } from "@/i18n/common";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { BRAND, isDemo } from "@/lib/brand";
import { labels } from "@/i18n/labels";
import { Logo } from "./logo";
export async function Footer() {
  const l = await getLocale(), t = common[l], f = t.footer, c = labels[l].category;
  const cols: [string, [string, string][]][] = [
    [f.buy, [["/coches", c.coches], ["/motos", c.motos], ["/furgonetas", c.furgonetas], ["/autocaravanas", c.autocaravanas], ["/comparar", f.compare], ["/herramientas/transferencia", f.transfer], ["/herramientas/financiacion", f.finance]]],
    [f.sell, [["/publicar", t.publish], ["/tasacion", t.nav.valuation], ["/herramientas/contrato", f.contract], ["/profesionales", f.pro], ["/publicidad", f.ads]]],
    [f.help, [["/compra-segura", f.safety], ["/contacto", f.contact], ["/denunciar", f.report], ["/desistir", f.withdraw], ["/como-ordenamos", f.ranking], ["/como-calculamos-el-precio", f.priceHow]]],
    [f.legal, [["/legal/aviso-legal", f.notice], ["/legal/privacidad", f.privacy], ["/legal/cookies", f.cookies], ["/legal/condiciones", f.terms], ["/legal/condiciones-profesionales", f.proTerms], ["/legal/accesibilidad", f.accessibility]]],
  ];
  return (
    <footer className="site mt-16 border-t-4 border-via bg-paper pb-24 pt-10 md:pb-10">
      <div className="wrap grid grid-cols-2 gap-8 md:grid-cols-4">
        {cols.map(([h, ls]) => <div key={h}><h2 className="mb-2 text-base">{h}</h2><ul className="grid gap-1">{ls.map(([href, n]) => <li key={href}><Link href={href} className="inline-block py-1 hover:underline">{n}</Link></li>)}</ul></div>)}
      </div>
      <div className="wrap mt-8 grid gap-2 border-t border-line pt-6 text-mute">
        <Logo className="text-ink" /><p>{f.tagline}</p>{isDemo() && <p className="font-bold text-ink">{f.demo}</p>}<p>© {new Date().getFullYear()} {BRAND.name}</p>
      </div>
    </footer>
  );
}
