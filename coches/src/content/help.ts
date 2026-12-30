import type { Locale } from "@/i18n";
import { LISTING_DAYS } from "@/lib/listings";
import { MIN_SAMPLE } from "@/lib/pricing";
import { RENEW_WINDOW_DAYS } from "@/lib/listing-rules";
/**
 * Explanations that must match the code: ranking = searchListings() in src/lib/listings.ts,
 * price = src/lib/pricing.ts and estimate(). Change both sides together.
 */
type Doc = { title: string; intro: string; body: string };
const D = LISTING_DAYS, W = RENEW_WINDOW_DAYS, N = MIN_SAMPLE;
export const ranking: Record<Locale, Doc> = {
  es: { title: "Cómo ordenamos los anuncios", intro: "Los criterios completos, incluido lo que cambia cuando alguien paga.", body: `
## Primero filtramos

Solo salen anuncios revisados, activos y sin caducar que cumplen **todos** los filtros que has elegido. El orden no añade ni quita ninguno.

## Orden por relevancia

Es el que ves si no eliges otro. Tiene dos pasos:

1. **Anuncios pagados con primeros puestos.** Van arriba mientras dura la promoción y llevan la etiqueta «Patrocinado».
2. **El resto, por fecha de renovación.** Primero los publicados o renovados hace menos tiempo.

Dentro de cada grupo cuenta lo mismo: la fecha de renovación más reciente.

## Qué mueve esa fecha

- Publicar el anuncio por primera vez.
- Renovarlo gratis. Un anuncio dura ${D} días y se puede renovar en los últimos ${W} o cuando ha caducado.
- Comprar una promoción.

Editar el texto, las fotos o el precio no hace subir el anuncio.

## Cuando eliges otro orden

En los demás órdenes **el pago no influye en la posición**.

| Orden | Criterio |
|---|---|
| Más recientes | Fecha de la primera publicación |
| Precio | Precio total anunciado, de menor a mayor o al revés |
| Menos kilómetros | Kilómetros declarados |
| Más nuevos | Año |
| Mejor precio frente al mercado | Precio dividido entre nuestra [referencia de mercado](/como-calculamos-el-precio). Los que no tienen referencia van al final |

Si dos anuncios empatan, sale antes el creado después.

## Qué se puede pagar

- **Primeros puestos** en el orden por relevancia.
- **Color destacado.** Cambia el aspecto, no la posición, y también lleva la etiqueta «Patrocinado».
- **Portada.** Un bloque marcado como espacio de pago, con anuncios elegidos al azar entre los que lo tienen contratado.

La publicidad de empresas aparece aparte y marcada como «Publicidad». Se elige por la página que miras, no por tus datos.

## Qué no influye

- Tu historial, tu ubicación o tu dispositivo. Dos personas con los mismos filtros ven el mismo orden.
- Que venda un particular o un profesional, ni el plan que tenga contratado.
- Las opiniones, las visitas o los favoritos.
- Que tengamos relación con el anunciante. No vendemos coches propios.
` },
  en: { title: "How we rank ads", intro: "The full criteria, including what changes when someone pays.", body: `
## First we filter

You see only ads that have been reviewed, are active and have not expired, and that match **all** the filters you chose. The order adds and removes none.

## Sorting by relevance

This is what you see unless you choose another order. It has two steps:

1. **Paid ads with top positions.** They go first while the promotion lasts and carry the "Sponsored" label.
2. **The rest, by renewal date.** The most recently posted or renewed come first.

Within each group the same thing counts: the most recent renewal date.

## What moves that date

- Posting the ad for the first time.
- Renewing it for free. An ad lasts ${D} days and can be renewed in the last ${W} or once it has expired.
- Buying a promotion.

Editing the text, photos or price does not move the ad up.

## When you choose another order

In every other order **payment has no effect on position**.

| Order | Criterion |
|---|---|
| Newest ads | Date first posted |
| Price | Total advertised price, low to high or the other way round |
| Lowest mileage | Declared mileage |
| Newest cars | Year |
| Best price against the market | Price divided by our [market reference](/como-calculamos-el-precio). Ads with no reference go last |

If two ads tie, the one created later comes first.

## What can be paid for

- **Top positions** when sorting by relevance.
- **Highlight colour.** It changes the look, not the position, and also carries the "Sponsored" label.
- **Home page.** A block marked as paid placement, with ads picked at random among those that bought it.

Company advertising appears separately and is marked "Advertising". It is chosen by the page you are viewing, not by your data.

## What has no effect

- Your history, location or device. Two people with the same filters see the same order.
- Whether a private person or a dealer sells, or which plan they have.
- Reviews, views or favourites.
- Any relationship between us and the advertiser. We sell no cars of our own.
` },
  ru: { title: "Как мы сортируем объявления", intro: "Все критерии, включая то, что меняется, когда кто-то платит.", body: `
## Сначала фильтр

Показываются только проверенные, активные и не истёкшие объявления, которые подходят под **все** выбранные фильтры. Порядок ничего не добавляет и не убирает.

## Порядок по релевантности

Он стоит, пока вы не выбрали другой. В нём два шага:

1. **Оплаченные первые места.** Они сверху, пока длится продвижение, и помечены словом «Реклама».
2. **Остальные по дате обновления.** Сначала те, что опубликованы или продлены недавно.

Внутри каждой группы действует одно правило: чем свежее дата обновления, тем выше.

## Что меняет эту дату

- Первая публикация.
- Бесплатное продление. Объявление действует ${D} дней, продлить его можно в последние ${W} или после истечения.
- Покупка продвижения.

Правка текста, фото или цены объявление не поднимает.

## Если выбрать другой порядок

Во всех остальных вариантах **оплата на место не влияет**.

| Порядок | Критерий |
|---|---|
| Сначала новые объявления | Дата первой публикации |
| Цена | Полная цена, по возрастанию или убыванию |
| Меньше пробег | Заявленный пробег |
| Новее машины | Год |
| Лучшая цена относительно рынка | Цена, делённая на наш [рыночный ориентир](/como-calculamos-el-precio). Объявления без ориентира идут в конце |

При равенстве выше то, что создано позже.

## Что можно оплатить

- **Первые места** при сортировке по релевантности.
- **Выделение цветом.** Меняет вид, а не место, и тоже помечено словом «Реклама».
- **Главную страницу.** Это блок с пометкой о платном размещении, объявления в нём выбираются случайно среди оплативших.

Реклама компаний показывается отдельно и помечена. Она зависит от страницы, которую вы смотрите, а не от ваших данных.

## Что не влияет

- Ваша история, местоположение и устройство. Двое с одинаковыми фильтрами видят одинаковый порядок.
- Продаёт частник или дилер и какой у него тариф.
- Отзывы, просмотры и избранное.
- Связь рекламодателя с нами. Своих машин мы не продаём.
` },
};
export const pricing: Record<Locale, Doc> = {
  es: { title: "Cómo calculamos el precio de mercado", intro: "Una cuenta sencilla con anuncios de este mismo sitio. Aquí está entera, con sus límites.", body: `
## Con qué comparamos

Buscamos anuncios activos de la misma marca y modelo, con hasta tres años de diferencia y sin averías declaradas. Si hay al menos ${N} con el mismo combustible, usamos solo esos. Si no, usamos todos.

Con menos de **${N} anuncios** no damos ninguna cifra. Preferimos no decir nada antes que inventarla. El anuncio que estás viendo nunca se compara consigo mismo.

## Cómo los igualamos

Llevamos cada coche al año y a los kilómetros del tuyo:

- **Año:** un 8 % por cada año de diferencia.
- **Kilómetros:** un 0,35 % por cada 1.000 km de diferencia, con un límite del 40 % arriba o abajo.

Después ordenamos los precios resultantes y tomamos el del medio, la mediana. Así un anuncio disparatado apenas influye. El rango que enseñamos es la mitad central: deja fuera el cuarto más barato y el cuarto más caro. Redondeamos a 50 €.

## Un ejemplo

Tu coche es de 2019 y tiene 80.000 km. Otro igual, de 2018 y con 100.000 km, se anuncia por 12.000 €.

1. Un año más nuevo: 12.000 × 1,08 = 12.960 €.
2. 20.000 km menos: 12.960 × 1,07 = 13.867 €.

Repetimos la cuenta con todos y nos quedamos con el valor central.

## Las etiquetas

| Etiqueta | Diferencia con la referencia |
|---|---|
| Precio muy bueno | 12 % por debajo o más |
| Buen precio | Entre un 4 % y un 12 % por debajo |
| Precio de mercado | Entre un 4 % por debajo y un 8 % por encima |
| Por encima del mercado | Más de un 8 % por encima |

Se recalculan de forma periódica. Nadie puede pagar para cambiarlas.

## Lo que esta cuenta no sabe

- Usa precios **anunciados**, no los de venta. Al cerrar el trato suelen bajar.
- No tiene en cuenta la versión, la potencia, el equipamiento, la provincia, el estado ni el historial.
- Los porcentajes son una regla general, igual para todos los modelos. Un clásico o un eléctrico pueden comportarse de otra manera.
- Con una muestra pequeña, un par de anuncios pueden moverla. Por eso enseñamos siempre cuántos hemos usado.

Un precio muy bajo también puede ser señal de estafa. Lee [Compra segura](/compra-segura) antes de alegrarte.

No es una tasación oficial y no sirve para bancos, seguros ni Hacienda. Para el impuesto de transmisiones se usan otras tablas: mira la [calculadora de transferencia](/herramientas/transferencia).

Prueba la cuenta con tu coche en [Tasar coche](/tasacion).
` },
  en: { title: "How we estimate the market price", intro: "A simple sum using ads from this same site. Here it is in full, with its limits.", body: `
## What we compare with

We look for active ads of the same make and model, within three years of age and with no declared faults. If at least ${N} have the same fuel, we use only those. If not, we use them all.

With fewer than **${N} ads** we give no figure. We would rather say nothing than make one up. The ad you are viewing is never compared with itself.

## How we put them on equal terms

We move each car to the year and mileage of yours:

- **Year:** 8% for each year of difference.
- **Mileage:** 0.35% for each 1,000 km of difference, up to 40% either way.

Then we sort the resulting prices and take the one in the middle, the median. That way an absurd ad has little influence. The range we show is the middle half: it leaves out the cheapest quarter and the dearest quarter. We round to €50.

## An example

Your car is from 2019 with 80,000 km. Another one like it, from 2018 with 100,000 km, is advertised at €12,000.

1. One year newer: 12,000 × 1.08 = €12,960.
2. 20,000 km less: 12,960 × 1.07 = €13,867.

We repeat the sum with all of them and keep the middle value.

## The labels

| Label | Difference from the reference |
|---|---|
| Very good price | 12% below or more |
| Good price | Between 4% and 12% below |
| Market price | Between 4% below and 8% above |
| Above market | More than 8% above |

They are recalculated periodically. Nobody can pay to change them.

## What this sum does not know

- It uses **advertised** prices, not sale prices. The final deal is usually lower.
- It ignores version, power, equipment, province, condition and history.
- The percentages are a general rule, the same for every model. A classic or an electric car may behave differently.
- With a small sample, a couple of ads can move it. That is why we always show how many we used.

A very low price can also be a sign of a scam. Read [Buy safely](/compra-segura) before you celebrate.

It is not an official appraisal and is not valid for banks, insurers or the tax office. The transfer tax uses other tables: see the [transfer calculator](/herramientas/transferencia).

Try the sum with your own car in [Value a car](/tasacion).
` },
  ru: { title: "Как мы считаем рыночную цену", intro: "Простой расчёт по объявлениям этого же сайта. Здесь он целиком, вместе с ограничениями.", body: `
## С чем сравниваем

Берём активные объявления той же марки и модели с разницей до трёх лет и без заявленных поломок. Если хотя бы ${N} из них с тем же топливом, используем только их. Если нет, берём все.

Если объявлений меньше **${N}**, цифру не показываем. Лучше промолчать, чем придумать. Объявление, которое вы смотрите, никогда не сравнивается само с собой.

## Как приводим к одному виду

Пересчитываем каждую машину на год и пробег вашей:

- **Год:** 8 % за каждый год разницы.
- **Пробег:** 0,35 % за каждую 1000 км разницы, но не больше 40 % в любую сторону.

Затем располагаем цены по порядку и берём среднюю в ряду, медиану. Так одно нелепое объявление почти не влияет. Диапазон показывает среднюю половину: без самой дешёвой и самой дорогой четверти. Округляем до 50 €.

## Пример

Ваша машина 2019 года с пробегом 80 000 км. Похожая 2018 года с пробегом 100 000 км стоит 12 000 €.

1. На год новее: 12 000 × 1,08 = 12 960 €.
2. На 20 000 км меньше: 12 960 × 1,07 = 13 867 €.

Повторяем для всех и берём среднее в ряду значение.

## Пометки

| Пометка | Разница с ориентиром |
|---|---|
| Очень хорошая цена | На 12 % ниже или больше |
| Хорошая цена | Ниже на 4-12 % |
| Рыночная цена | От 4 % ниже до 8 % выше |
| Выше рынка | Больше чем на 8 % выше |

Они периодически пересчитываются. Заплатить, чтобы их изменить, нельзя.

## Чего расчёт не знает

- Берутся цены **из объявлений**, а не цены сделок. В итоге обычно платят меньше.
- Не учитываются версия, мощность, комплектация, провинция, состояние и история.
- Проценты это общее правило для всех моделей. Классика или электромобиль могут вести себя иначе.
- При маленькой выборке пара объявлений может сдвинуть результат. Поэтому мы всегда пишем, сколько их было.

Очень низкая цена бывает и признаком обмана. Прочитайте [Безопасную покупку](/compra-segura), прежде чем радоваться.

Это не официальная оценка, для банков, страховых и налоговой она не подходит. Для налога при переоформлении используются другие таблицы: смотрите [калькулятор](/herramientas/transferencia).

Попробуйте расчёт на своей машине: [Оценить авто](/tasacion).
` },
};
export const safety: Record<Locale, Doc> = {
  es: { title: "Compra segura", intro: "Qué comprobar, en qué orden y cuándo parar. Léelo antes de enviar dinero.", body: `
> Nunca pagues por un coche que no has visto ni a alguien cuya identidad no has comprobado. No guardamos el dinero de la compra ni ofrecemos envío o pago protegido: quien lo diga en nuestro nombre miente.

## Antes de la visita

1. Habla por el chat del sitio. Así queda constancia y el equipo puede actuar si denuncias.
2. Pide la matrícula y consulta el [informe de la DGT](https://sede.dgt.gob.es/es/vehiculos/informacion-de-vehiculos/informe-de-un-vehiculo/). El reducido es gratis. El completo muestra cargas, titulares y kilómetros.
3. Compara el precio. Si está muy por debajo de coches parecidos, pregunta por qué.
4. Calcula el [coste de la transferencia](/herramientas/transferencia).

## Durante la visita

- Queda de día en un lugar con gente y ve acompañado.
- Compara el DNI del vendedor con el titular del coche.
- Comprueba que el número de bastidor coincide con los papeles.
- Sigue la [lista de revisión](/guias/revisar-coche-antes-de-comprar).

## Papeles que deben entregarte

- Permiso de circulación.
- Ficha técnica con la ITV en vigor.
- Recibo del impuesto de circulación del año anterior.
- Contrato firmado por los dos en todas las hojas, con fecha y hora. Puedes [crearlo aquí](/herramientas/contrato).
- Copia del DNI o NIE del vendedor.
- Factura en lugar de contrato, si vende un profesional.
- Todas las llaves, facturas de taller y manuales.

## Al pagar

1. Repite el informe reducido de la DGT el mismo día.
2. Haz una transferencia a una cuenta a nombre del vendedor, estando los dos presentes.
3. Escribe la matrícula en el concepto y guarda el justificante.
4. Evita el efectivo. Si pagas algo en mano, pide un recibo firmado.
5. Contrata el seguro antes de conducir.

## Señales de alarma

- Prisa, otro comprador a punto de llegar o una señal antes de ver el coche.
- El dueño está en el extranjero y lo envía un transportista.
- Quiere seguir en otra aplicación nada más empezar.
- Te manda un enlace para cobrar o pide un código que te ha llegado por SMS.
- Se niega a darte la matrícula o a que lo mire un taller.
- Quiere escribir en el contrato un precio menor.

## Qué significan nuestras marcas

| Marca | Qué comprobamos | Qué no significa |
|---|---|---|
| Informe revisado | Una persona vio el documento de la DGT en la fecha indicada | Que siga igual hoy ni que el coche esté bien |
| Profesional verificado | Una persona revisó los datos de la empresa | Que respondamos por ella |
| Buen precio | La [cuenta](/como-calculamos-el-precio) sale por debajo de coches parecidos | Que sea una ganga |

## Después de comprar

Tienes 30 días para cambiar el titular: aquí están [los pasos](/guias/cambio-de-titularidad-paso-a-paso). Si aparece una avería, guarda pruebas antes de repararla y lee [cómo reclamar](/guias/vicios-ocultos-como-reclamar).

## Si te han engañado

Llama a tu banco, guarda todos los mensajes y denuncia a la policía. Después [avísanos](/denunciar). El 017 de INCIBE atiende gratis dudas sobre estafas en internet. En una emergencia, llama al 112.
` },
  en: { title: "Buy safely", intro: "What to check, in which order and when to stop. Read it before sending money.", body: `
> Never pay for a car you have not seen or to someone whose identity you have not checked. We do not hold the money of a sale or offer delivery or protected payment: anyone who says so in our name is lying.

## Before the visit

1. Talk through the site's chat. It leaves a record and lets the team act if you report it.
2. Ask for the plate and get the [DGT report](https://sede.dgt.gob.es/es/vehiculos/informacion-de-vehiculos/informe-de-un-vehiculo/). The reduced one is free. The full one shows charges, owners and mileage.
3. Compare the price. If it is far below similar cars, ask why.
4. Work out the [transfer cost](/herramientas/transferencia).

## During the visit

- Meet in daylight in a place with people and take someone with you.
- Compare the seller's ID with the registered owner of the car.
- Check that the chassis number matches the papers.
- Follow the [checklist](/guias/revisar-coche-antes-de-comprar-en).

## Papers you should receive

- Registration certificate (permiso de circulación).
- Technical sheet (ficha técnica) with a valid ITV.
- Last year's road tax receipt.
- Contract signed by both on every page, with date and time. You can [create it here](/herramientas/contrato).
- Copy of the seller's DNI or NIE.
- An invoice instead of a contract, if a dealer sells.
- All keys, garage invoices and manuals.

## When you pay

1. Repeat the reduced DGT report on the same day.
2. Make a transfer to an account in the seller's name, with both of you present.
3. Write the plate in the reference and keep the receipt.
4. Avoid cash. If you pay anything by hand, ask for a signed receipt.
5. Take out insurance before driving.

## Warning signs

- Hurry, another buyer about to arrive or a deposit before seeing the car.
- The owner is abroad and a carrier will deliver it.
- They want to move to another app straight away.
- They send you a link to get paid or ask for a code you received by SMS.
- They refuse to give you the plate or to let a garage look at it.
- They want to write a lower price in the contract.

## What our marks mean

| Mark | What we checked | What it does not mean |
|---|---|---|
| Report reviewed | A person saw the DGT document on the date shown | That it is still the same today or that the car is fine |
| Verified dealer | A person reviewed the business details | That we answer for it |
| Good price | The [sum](/como-calculamos-el-precio) comes out below similar cars | That it is a bargain |

## After buying

You have 30 days to change the owner: here are [the steps](/guias/cambio-de-titularidad-paso-a-paso-en). If a fault appears, keep evidence before repairing it and read [how to claim](/guias/vicios-ocultos-como-reclamar-en).

## If you have been scammed

Call your bank, keep every message and report it to the police. Then [tell us](/denunciar). INCIBE's 017 line answers questions about online scams free of charge. In an emergency, call 112.
` },
  ru: { title: "Безопасная покупка", intro: "Что проверить, в каком порядке и когда остановиться. Прочитайте до отправки денег.", body: `
> Никогда не платите за машину, которую не видели, и человеку, чью личность не проверили. Мы не храним деньги сделки и не предлагаем доставку или защищённую оплату: кто говорит это от нашего имени, тот лжёт.

## До встречи

1. Общайтесь в чате сайта. Останется запись, и команда сможет помочь, если вы пожалуетесь.
2. Попросите номер и закажите [отчёт DGT](https://sede.dgt.gob.es/es/vehiculos/informacion-de-vehiculos/informe-de-un-vehiculo/). Краткий бесплатный. Полный показывает обременения, владельцев и пробег.
3. Сравните цену. Если она намного ниже похожих машин, спросите почему.
4. Посчитайте [стоимость переоформления](/herramientas/transferencia).

## На встрече

- Встречайтесь днём в людном месте и не приходите в одиночку.
- Сравните документ продавца с владельцем машины.
- Проверьте, что номер кузова совпадает с бумагами.
- Идите по [списку проверки](/guias/revisar-coche-antes-de-comprar-ru).

## Какие бумаги вам должны отдать

- Permiso de circulación (свидетельство о регистрации).
- Ficha técnica (техпаспорт) с действующим ITV.
- Квитанцию о дорожном налоге за прошлый год.
- Договор с обеими подписями на каждом листе, датой и временем. Его можно [составить здесь](/herramientas/contrato).
- Копию DNI или NIE продавца.
- Счёт вместо договора, если продаёт дилер.
- Все ключи, счета из сервиса и инструкции.

## При оплате

1. В тот же день ещё раз закажите краткий отчёт DGT.
2. Сделайте перевод на счёт на имя продавца, когда вы оба рядом.
3. Укажите госномер в назначении и сохраните квитанцию.
4. Избегайте наличных. Если платите часть из рук в руки, попросите подписанную расписку.
5. Оформите страховку до поездки.

## Тревожные признаки

- Спешка, «другой покупатель уже едет», задаток до осмотра.
- Хозяин за границей, машину привезёт перевозчик.
- Сразу зовут в другое приложение.
- Присылают ссылку для получения денег или просят код из SMS.
- Не дают номер или не пускают в сервис.
- Хотят указать в договоре меньшую цену.

## Что значат наши отметки

| Отметка | Что мы проверили | Чего она не значит |
|---|---|---|
| Отчёт проверен | Человек видел документ DGT в указанную дату | Что сегодня всё так же и что машина в порядке |
| Проверенный дилер | Человек посмотрел данные компании | Что мы за неё отвечаем |
| Хорошая цена | [Расчёт](/como-calculamos-el-precio) дал цену ниже похожих машин | Что это находка |

## После покупки

На смену владельца есть 30 дней, вот [все шаги](/guias/cambio-de-titularidad-paso-a-paso-ru). Если появилась поломка, до ремонта соберите доказательства и прочитайте, [как предъявить претензию](/guias/vicios-ocultos-como-reclamar-ru).

## Если вас обманули

Позвоните в банк, сохраните все сообщения и подайте заявление в полицию. Затем [напишите нам](/denunciar). Линия 017 INCIBE бесплатно отвечает на вопросы об интернет-мошенниках. В экстренном случае звоните 112.
` },
};
