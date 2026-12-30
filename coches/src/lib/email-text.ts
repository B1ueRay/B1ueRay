import { isLocale, type Locale } from "@/i18n";
import { BRAND } from "./brand";
const b = BRAND.name;
const m = {
  es: {
    verify: (u: string) => ({ subject: `Confirma tu correo en ${b}`, text: `Hola:\n\nAbre este enlace para activar tu cuenta:\n${u}\n\nSi no te has registrado, ignora este mensaje.\n\n${b}` }),
    reset: (u: string) => ({ subject: `Cambia tu contraseña de ${b}`, text: `Hola:\n\nCrea una contraseña nueva aquí (caduca en una hora):\n${u}\n\nSi no lo has pedido, no hagas nada.\n\n${b}` }),
    message: (car: string, u: string) => ({ subject: `Mensaje nuevo sobre ${car}`, text: `Tienes un mensaje nuevo sobre ${car}.\n\nResponde aquí:\n${u}\n\nPuedes desactivar estos avisos en Mi cuenta > Perfil.\n\n${b}` }),
    matches: (name: string, list: string, u: string) => ({ subject: `Anuncios nuevos: ${name}`, text: `Coinciden con tu búsqueda «${name}»:\n\n${list}\n\nVer todos: ${u}\n\nPuedes desactivar la alerta en Mi cuenta > Búsquedas.\n\n${b}` }),
    priceDrop: (car: string, from: string, to: string, u: string) => ({ subject: `Baja de precio: ${car}`, text: `${car} ha pasado de ${from} a ${to}.\n\n${u}\n\n${b}` }),
    decision: (title: string, facts: string, ground: string, u: string) => ({ subject: `Decisión sobre «${title}»`, text: `Hemos tomado una decisión sobre «${title}».\n\nHechos: ${facts}\nFundamento: ${ground}\n\nPuedes reclamar gratis durante seis meses en:\n${u}\n\nTambién puedes acudir a los tribunales.\n\n${b}` }),
    approved: (title: string, u: string) => ({ subject: `Tu anuncio ya está publicado`, text: `«${title}» ya se puede ver en ${b}:\n${u}\n\n${b}` }),
    paid: (product: string, amount: string, u: string) => ({ subject: `Pago recibido: ${product}`, text: `Hemos recibido ${amount} (IVA incluido) por «${product}». El servicio ya está activo porque pediste que empezara de inmediato.\n\nTus compras: ${u}\n\n${b}` }),
    expiring: (title: string, u: string) => ({ subject: `Tu anuncio caduca pronto`, text: `«${title}» caduca en 3 días. Renuévalo gratis:\n${u}\n\n${b}` }),
  },
  en: {
    verify: (u: string) => ({ subject: `Confirm your email for ${b}`, text: `Hello,\n\nOpen this link to activate your account:\n${u}\n\nIf you did not sign up, ignore this message.\n\n${b}` }),
    reset: (u: string) => ({ subject: `Change your ${b} password`, text: `Hello,\n\nSet a new password here (the link expires in one hour):\n${u}\n\nIf you did not ask for this, do nothing.\n\n${b}` }),
    message: (car: string, u: string) => ({ subject: `New message about ${car}`, text: `You have a new message about ${car}.\n\nReply here:\n${u}\n\nTurn these emails off in My account > Profile.\n\n${b}` }),
    matches: (name: string, list: string, u: string) => ({ subject: `New ads: ${name}`, text: `These match your search "${name}":\n\n${list}\n\nSee all: ${u}\n\nTurn the alert off in My account > Searches.\n\n${b}` }),
    priceDrop: (car: string, from: string, to: string, u: string) => ({ subject: `Price drop: ${car}`, text: `${car} went from ${from} to ${to}.\n\n${u}\n\n${b}` }),
    decision: (title: string, facts: string, ground: string, u: string) => ({ subject: `Decision about "${title}"`, text: `We have made a decision about "${title}".\n\nFacts: ${facts}\nGround: ${ground}\n\nYou can appeal free of charge for six months at:\n${u}\n\nYou can also go to court.\n\n${b}` }),
    approved: (title: string, u: string) => ({ subject: `Your ad is live`, text: `"${title}" is now visible on ${b}:\n${u}\n\n${b}` }),
    paid: (product: string, amount: string, u: string) => ({ subject: `Payment received: ${product}`, text: `We received ${amount} (VAT included) for "${product}". The service is already active because you asked for it to start immediately.\n\nYour purchases: ${u}\n\n${b}` }),
    expiring: (title: string, u: string) => ({ subject: `Your ad expires soon`, text: `"${title}" expires in 3 days. Renew it for free:\n${u}\n\n${b}` }),
  },
  ru: {
    verify: (u: string) => ({ subject: `Подтвердите почту на ${b}`, text: `Здравствуйте!\n\nОткройте ссылку, чтобы активировать аккаунт:\n${u}\n\nЕсли вы не регистрировались, просто не обращайте внимания.\n\n${b}` }),
    reset: (u: string) => ({ subject: `Смена пароля ${b}`, text: `Здравствуйте!\n\nЗадайте новый пароль по ссылке (действует час):\n${u}\n\nЕсли вы этого не просили, ничего не делайте.\n\n${b}` }),
    message: (car: string, u: string) => ({ subject: `Новое сообщение: ${car}`, text: `У вас новое сообщение по объявлению ${car}.\n\nОтветить:\n${u}\n\nОтключить письма можно в разделе «Мой кабинет > Профиль».\n\n${b}` }),
    matches: (name: string, list: string, u: string) => ({ subject: `Новые объявления: ${name}`, text: `Подходят под ваш поиск «${name}»:\n\n${list}\n\nПосмотреть все: ${u}\n\nОтключить уведомления можно в разделе «Мой кабинет > Поиски».\n\n${b}` }),
    priceDrop: (car: string, from: string, to: string, u: string) => ({ subject: `Цена снижена: ${car}`, text: `${car}: было ${from}, стало ${to}.\n\n${u}\n\n${b}` }),
    decision: (title: string, facts: string, ground: string, u: string) => ({ subject: `Решение по «${title}»`, text: `Мы приняли решение по «${title}».\n\nФакты: ${facts}\nОснование: ${ground}\n\nОбжаловать бесплатно можно в течение шести месяцев:\n${u}\n\nВы также можете обратиться в суд.\n\n${b}` }),
    approved: (title: string, u: string) => ({ subject: `Объявление опубликовано`, text: `«${title}» уже видно на ${b}:\n${u}\n\n${b}` }),
    paid: (product: string, amount: string, u: string) => ({ subject: `Оплата получена: ${product}`, text: `Мы получили ${amount} (с НДС) за «${product}». Услуга уже работает, потому что вы попросили начать сразу.\n\nВаши покупки: ${u}\n\n${b}` }),
    expiring: (title: string, u: string) => ({ subject: `Объявление скоро закончится`, text: `«${title}» закончится через 3 дня. Продлите бесплатно:\n${u}\n\n${b}` }),
  },
};
export const emailText = (l: string | null | undefined) => m[isLocale(l) ? (l as Locale) : "es"];
