import type { LegalDocs } from ".";
export const es: LegalDocs = {
  "aviso-legal": (c) => ({ title: "Aviso legal", body: `
## Quién está detrás de este sitio

| Dato | Valor |
|---|---|
| Titular | ${c.name} |
| NIF | ${c.nif} |
| Domicilio | ${c.address} |
| Correo | ${c.email} |${c.phone ? `\n| Teléfono | ${c.phone} |` : ""}${c.registry ? `\n| Datos registrales | ${c.registry} |` : ""}
| Sitio web | ${c.url} |

${c.brand} es un sitio de anuncios de vehículos. Los publican particulares y profesionales. No vendemos los vehículos anunciados, no cobramos comisión por la venta y no guardamos el dinero de la operación.

## Puntos de contacto

El Reglamento (UE) 2022/2065 de Servicios Digitales pide dos puntos de contacto.

- **Para autoridades** (Estados miembros, Comisión y Junta Europea de Servicios Digitales): ${c.email}. Se puede escribir en español o en inglés. Indicad «Autoridad» en el asunto.
- **Para usuarios:** el mismo correo o el [formulario de contacto](/contacto). Lee y responde una persona, no un sistema automático.

Para avisar de un contenido ilegal usa [Denunciar contenido](/denunciar). No hace falta tener cuenta.

## Condiciones que se aplican

- [Condiciones de uso](/legal/condiciones), para todas las personas.
- [Condiciones para profesionales](/legal/condiciones-profesionales), para concesionarios, compraventas y anunciantes.
- [Privacidad](/legal/privacidad) y [cookies](/legal/cookies).

## Propiedad intelectual

El diseño, el código y los textos propios del sitio pertenecen a su titular o se usan con permiso. Las fotos y descripciones de los anuncios pertenecen a quien las publica. No se permite extraer de forma masiva el contenido del sitio ni reutilizar una parte sustancial de su base de datos, salvo en los casos que la ley autoriza.

Los nombres de marcas y modelos se usan solo para describir los vehículos. No indican relación con los fabricantes.

## Enlaces

Enlazamos a páginas oficiales y de terceros para tu información. No controlamos su contenido. Si un enlace lleva a algo ilícito, avísanos y lo revisaremos.

## Reclamaciones

Escríbenos primero: te daremos un número de referencia. Si eres consumidor, también puedes pedir una hoja de reclamaciones, acudir a la oficina de consumo de tu municipio o ir a los tribunales de tu domicilio. La antigua plataforma europea de resolución de litigios en línea cerró en julio de 2025, por eso no la enlazamos.
` }),
  privacidad: (c) => ({ title: "Política de privacidad", body: `
> En corto: usamos tus datos para que puedas publicar, buscar y hablar con otras personas. No los vendemos, no hacemos perfiles publicitarios y no usamos analítica de terceros. Puedes descargar o borrar tus datos desde tu cuenta.

## Responsable

${c.name}, NIF ${c.nif}, ${c.address}. Para cualquier asunto de datos personales: ${c.email}.

## Qué datos tratamos y para qué

| Datos | Para qué | Base legal |
|---|---|---|
| Nombre, correo, contraseña cifrada, idioma, teléfono y provincia si los añades | Crear y mantener tu cuenta | Contrato |
| Datos y fotos del anuncio, historial de precio, visitas agregadas | Publicar y mostrar tu anuncio | Contrato |
| Matrícula y número de bastidor, si los escribes | Detectar anuncios duplicados o fraudulentos. No se publican | Interés legítimo en evitar el fraude |
| Informe de la DGT, si lo subes | Que una persona de moderación compruebe el documento. No se publica | Tu decisión de subirlo, como parte del servicio |
| Mensajes y ofertas | Que comprador y vendedor hablen | Contrato |
| Favoritos y búsquedas guardadas | Mostrártelos y enviarte las alertas que actives | Contrato |
| Datos fiscales y de contacto del profesional | Identificar a quien vende y mostrarlo al público | Obligación legal y contrato |
| Compras: producto, importe, fecha y referencia del pago | Prestar el servicio, gestionar desistimientos y llevar la contabilidad | Contrato y obligación legal |
| Opiniones | Publicarlas y moderarlas | Contrato e interés legítimo en informar a otros compradores |
| Denuncias, decisiones y reclamaciones | Tramitar avisos de contenido ilegal o contrario a las normas | Obligación legal |
| Dirección IP y navegador de cada sesión, contadores de uso | Seguridad, límites contra abusos | Interés legítimo en proteger el servicio |
| Correo para novedades | Enviarte comunicaciones comerciales | Consentimiento, que puedes retirar cuando quieras |

No te pedimos los datos de tu tarjeta. Los escribes en la página de Stripe, que nos comunica solo el resultado del pago.

Los campos marcados como obligatorios son necesarios para el servicio. Si no los das, no podremos prestarlo.

## Qué ven los demás

En un anuncio de particular se ven el nombre de pila, la provincia, la localidad y lo que hayas escrito. El teléfono solo aparece cuando alguien pulsa para verlo, y puedes ocultarlo. En la ficha de un profesional se ven sus datos de empresa. Nunca mostramos la matrícula, el bastidor, el correo ni la dirección de un particular.

Al subir una foto la convertimos y eliminamos sus metadatos, incluida la posición GPS. Tapa tú la matrícula y las caras.

## Mensajes y avisos de estafa

Un programa busca en los mensajes señales de engaño, como la petición de un pago por adelantado, y enseña un aviso a quien los recibe. No bloquea el mensaje, no crea un perfil y no guarda el resultado. Una persona del equipo solo consulta mensajes cuando uno de los participantes los denuncia o lo exige la ley.

## Decisiones automáticas

No tomamos decisiones con efectos jurídicos solo por medios automáticos. Las señales de fraude ordenan el trabajo de moderación, pero decide una persona. La publicidad se elige por la página que miras, no por quién eres.

## Con quién los compartimos

- La otra persona de una conversación, con lo que le escribas.
- Proveedores que trabajan para nosotros: alojamiento, base de datos, almacenamiento de fotos y envío de correo. Solo pueden usar los datos siguiendo nuestras instrucciones.
- Stripe, para cobrar y devolver pagos.${c.google ? "\n- Google, si eliges entrar con tu cuenta de Google." : ""}
- Si activas los avisos en la aplicación del móvil: Expo, Apple y Google, que los entregan. Reciben un identificador del aparato y el texto del aviso, que nunca incluye lo que alguien te escribe. Puedes desactivarlos cuando quieras.
- Autoridades, jueces y policía, cuando la ley obliga.

Puedes pedir la lista vigente de proveedores a ${c.email}. No vendemos ni alquilamos datos.

Algunos proveedores pueden tratar datos fuera del Espacio Económico Europeo. En ese caso exigimos una decisión de adecuación o las cláusulas tipo de la Comisión Europea.

## Cuánto tiempo los guardamos

| Dato | Plazo |
|---|---|
| Cuenta, anuncios, mensajes, favoritos y opiniones | Hasta que los borres o elimines la cuenta |
| Borradores sin cambios | ${c.keep.drafts} días |
| Informe de la DGT ya revisado | El archivo se borra a los 30 días del último cambio del anuncio. Queda el resultado y la fecha |
| Sesiones | Hasta que caducan, 30 días sin uso, o hasta que sales |
| Copia de los correos enviados | ${c.keep.outbox} días. El texto se borra en cuanto el correo se entrega |
| Avisos dentro de la web | ${c.keep.notifications} días |
| Registro de acciones del equipo | ${c.keep.audit} días |
| Compras | Los años que exigen las normas mercantiles y fiscales. Si borras la cuenta, sin tu nombre |
| Denuncias y decisiones | Mientras se tramitan y durante el plazo en que puedan reclamarse responsabilidades |

La limpieza es periódica, así que puede tardar algo más del plazo exacto.

## Qué ocurre al borrar la cuenta

Se eliminan tu perfil, tus anuncios con sus fotos, tus conversaciones y tus opiniones. Las conversaciones desaparecen también para la otra persona. Las compras se conservan sin tu nombre. Una denuncia que enviaste puede conservarse para acreditar cómo se tramitó. Descarga antes una copia si la necesitas.

## Tus derechos

Puedes acceder a tus datos, corregirlos, borrarlos, oponerte, limitar su uso y llevártelos. Desde tu cuenta puedes corregir el perfil, descargar un archivo con tus datos y eliminar la cuenta sin pedir permiso. Para lo demás escribe a ${c.email}. Respondemos en un mes como máximo. Solo pediremos un documento si hay dudas razonables sobre tu identidad.

Si no quedas conforme, puedes reclamar ante la [Agencia Española de Protección de Datos](https://www.aepd.es/).

## Seguridad

La conexión va cifrada, las contraseñas se guardan de forma que no podemos leerlas y el acceso del equipo depende de su función y queda registrado. Ningún sistema es infalible: si una brecha te afecta y supone un riesgo alto, te avisaremos.

## Menores

El servicio es solo para mayores de 18 años. Si crees que un menor ha abierto una cuenta, avísanos y la cerraremos.

## Cambios

Si cambiamos algo importante, te avisaremos por correo o en la web antes de aplicarlo.
` }),
  cookies: (c) => ({ title: "Cookies y almacenamiento", body: `
> Solo usamos lo imprescindible para que el sitio funcione. No hay cookies de analítica, de publicidad ni de redes sociales, y por eso no verás un aviso para aceptarlas.

## Lo que guardamos en tu navegador

| Nombre | Tipo | Para qué | Duración |
|---|---|---|---|
| better-auth.session_token | Cookie propia | Mantener tu sesión abierta. Solo existe si entras en tu cuenta | 30 días, se renueva con el uso |${c.google ? "\n| better-auth.state | Cookie propia | Proteger la entrada con Google mientras se completa | Minutos |" : ""}
| compare | Almacenamiento local | Recordar los coches que eliges comparar | Hasta que los quitas o borras los datos del navegador |
| Caché de la aplicación | Caché del navegador | Cargar más rápido el diseño y las fotos, y enseñar una página si no hay conexión | Hasta la siguiente versión o hasta que la borras |

En una conexión segura el nombre de la cookie puede empezar por «__Secure-».

La caché no guarda páginas de tu cuenta ni conversaciones.

## Por qué no pedimos permiso

La ley no exige consentimiento para lo que es estrictamente necesario para un servicio que has pedido, como mantener la sesión o la comparación. Si un día queremos usar algo más, te preguntaremos antes, con el mismo peso para aceptar que para rechazar, y no lo activaremos sin tu respuesta.

## Páginas de terceros

Al pagar pasas a la página de Stripe, y al pulsar un anuncio o un enlace externo, a la de su dueño. Allí se aplican sus propias reglas.

La publicidad del sitio se sirve desde nuestro servidor. Contamos cuántas veces se muestra y se pulsa cada anuncio, sin guardar quién lo hizo.

## Cómo borrarlo

Cierra la sesión para eliminar la cookie. Desde los ajustes del navegador puedes borrar todo lo demás. Si bloqueas la cookie de sesión podrás mirar anuncios, pero no entrar en tu cuenta.
` }),
  condiciones: (c) => ({ title: "Condiciones de uso", body: `
Estas condiciones son el acuerdo entre tú y ${c.name}, titular de ${c.brand}. Si vendes o te anuncias como empresa, se aplican además las [condiciones para profesionales](/legal/condiciones-profesionales).

## 1. Qué hacemos y qué no

Damos un sitio donde publicar anuncios de vehículos, buscarlos y hablar con quien los publica. No somos parte de la compraventa. No comprobamos físicamente los vehículos, no cobramos el precio, no guardamos señales y no entregamos el vehículo.

Cuando algo se ha comprobado, lo decimos con precisión. Un «informe revisado» significa que una persona vio el documento de la DGT en la fecha indicada. Un «profesional verificado» significa que revisamos los datos de empresa que aportó. Ninguna de las dos cosas garantiza el estado del coche.

## 2. Tu cuenta

Debes tener 18 años o más y dar datos verdaderos. Confirma tu correo, guarda tu contraseña y avísanos si alguien entra en tu cuenta. No la cedas ni abras otra para esquivar un bloqueo.

Mirar anuncios y usar las herramientas no exige cuenta.

## 3. Publicar un anuncio

- Un particular puede tener ${c.freeAds} anuncios activos gratis a la vez.
- Una persona revisa cada anuncio antes de publicarlo. También lo vuelve a revisar si cambias datos importantes, como el modelo, el año, los kilómetros o las fotos.
- El anuncio dura ${c.listingDays} días y puedes renovarlo gratis cuando se acerque el final.
- Marca como vendido o elimina el anuncio en cuanto deje de estar disponible.

Debes ser dueño del vehículo o tener permiso para venderlo. Describe su estado real, incluidos los defectos que conoces. El precio debe ser el total, no una entrada ni una cuota.

Las fotos y los textos siguen siendo tuyos. Nos das permiso para guardarlos, adaptarlos de tamaño y mostrarlos en el servicio mientras el anuncio exista. Debes tener derecho a usarlos.

## 4. Particular o profesional

Si compras y vendes vehículos como actividad, aunque sea a tiempo parcial, debes registrarte como profesional. Es ilegal presentarse como particular para evitar obligaciones con el consumidor.

Cada anuncio indica quién vende. Si es un particular, no se aplica la normativa de protección de los consumidores a esa compraventa: no hay garantía legal de consumo, aunque sí la responsabilidad del Código Civil por vicios ocultos.

## 5. Qué no se puede publicar

- Vehículos robados, embargados sin decirlo o que no puedas vender.
- Kilómetros, dueños, averías o precios falsos.
- Documentos falsos, placas, permisos o servicios para alterar cuentakilómetros o emisiones.
- Fotos de otro coche o copiadas sin permiso.
- Datos personales de otras personas, matrículas a la vista o documentos con datos.
- El mismo vehículo repetido, contenido ajeno a la categoría, cadenas o publicidad encubierta.
- Teléfonos, correos o enlaces dentro del texto del anuncio.
- Insultos, amenazas, odio, contenido sexual o cualquier contenido ilegal.
- Peticiones de pago por adelantado sin haber mostrado el vehículo.

Tampoco se puede acosar por el chat, enviar mensajes masivos, extraer datos de forma automática ni atacar el servicio.

## 6. Cómo moderamos

Un programa marca señales que conviene mirar: un bastidor o una matrícula repetidos, un precio muy inferior al de coches parecidos, un teléfono usado en varias cuentas o frases típicas de estafa. Esas señales solo ayudan a la persona que revisa. La decisión de rechazar, retirar o bloquear la toma siempre una persona.

Según la gravedad y la repetición, podemos no publicar un anuncio, retirarlo, ocultar una opinión, suspender una ficha profesional o bloquear una cuenta. Bloqueamos la cuenta en casos graves, como una estafa, o tras incumplimientos repetidos.

Cuando limitamos algo tuyo te enviamos los hechos, la norma en la que nos basamos, si hubo medios automáticos y cómo reclamar.

## 7. Reclamar una decisión

Puedes reclamar gratis durante **seis meses** desde el enlace del correo o desde tu cuenta. También puede hacerlo quien envió una denuncia y no está de acuerdo con el resultado, escribiéndonos con su número. La revisa una persona, distinta de la que decidió siempre que el equipo lo permita. No pierdes tu derecho a ir a los tribunales.

## 8. Denunciar

Cualquiera puede [denunciar](/denunciar) un anuncio, una opinión, un usuario, un mensaje o una publicidad. Acusamos recibo, lo revisa una persona y comunicamos la decisión. Quien envía de forma repetida denuncias falsas puede perder la posibilidad de que las tramitemos.

Si sospechamos de un delito que amenaza la vida o la seguridad de alguien, lo comunicamos a la policía.

## 9. En qué orden salen los anuncios

Lo explicamos en [Cómo ordenamos los anuncios](/como-ordenamos). Los anuncios pagados llevan siempre la etiqueta «Patrocinado».

La referencia de precio es una estimación estadística, no una tasación. Está en [Cómo calculamos el precio](/como-calculamos-el-precio).

## 10. Opiniones

**Sobre vendedores.** Solo puede opinar un comprador que haya tenido con ese vendedor una conversación en la que escribieron los dos, y sobre una experiencia de los últimos 30 días. Eso es lo que comprobamos. No comprobamos que hubiera una compra. El vendedor puede responder una vez.

**Sobre modelos.** Las escriben usuarios registrados y las lee una persona antes de publicarlas. No comprobamos que hayan tenido ese coche.

Publicamos opiniones buenas y malas. No pagamos por ellas y no aceptamos que alguien ofrezca algo a cambio. Solo retiramos las que incumplen la ley o estas condiciones, no las que molestan.

## 11. Promocionar un anuncio

Publicar es gratis. Promocionar es opcional y se paga una sola vez:

| Producto | Precio con IVA | Qué hace |
|---|---|---|
${c.promos}

- No hay renovación automática ni cargos posteriores.
- Si compras dos veces, los días se suman.
- La promoción mejora la visibilidad, pero no asegura contactos ni la venta.
- El pago se hace en la página de Stripe. Recibirás una confirmación por correo.
- Si retiramos el anuncio por incumplir estas condiciones, la promoción termina con él. Esto no limita los derechos que te da la ley.

## 12. Desistir de una compra

Si compras como consumidor tienes **14 días naturales** desde el pago para desistir sin explicar por qué. Al pagar nos pides que empecemos de inmediato, así que devolvemos la parte que no has disfrutado: el precio multiplicado por el tiempo que queda y dividido entre el tiempo contratado. Si el servicio ya se ha prestado por completo, no cabe desistir.

Hazlo en [Desistir de una compra](/desistir) o en tus compras. También vale cualquier otra declaración clara enviada a ${c.email}. Te devolvemos el dinero por el mismo medio en un máximo de 14 días y sin gastos.

Puedes copiar este texto: «Comunico que desisto del contrato del pedido número (…), pagado el (…). Nombre, correo de la cuenta y fecha.»

## 13. De qué respondemos

Respondemos de prestar nuestro servicio con diligencia. No respondemos del estado del vehículo, de lo que diga un anunciante ni de que cumpla lo pactado, salvo en los casos en que la ley nos haga responsables, por ejemplo si conocemos un contenido ilegal y no actuamos.

Nada de lo que pone aquí excluye nuestra responsabilidad por dolo o culpa grave, por daños personales, ni los derechos que la ley da a los consumidores.

Podemos parar el servicio para mantenerlo. Si hay un corte largo que afecta a una promoción pagada, escríbenos para compensarlo.

## 14. Cerrar la cuenta

Puedes eliminarla cuando quieras desde tu perfil. Explicamos qué se borra en la [política de privacidad](/legal/privacidad). Nosotros podemos cerrarla por los motivos del punto 6, con sus garantías.

## 15. Cambios

Si cambiamos estas condiciones de forma importante, te avisaremos con al menos **15 días** de antelación. Puedes cerrar la cuenta antes si no te convence. Los cambios no afectan a lo que ya hayas comprado. Un cambio que obligue la ley o que corrija un riesgo de seguridad puede aplicarse antes.

## 16. Ley, idioma y conflictos

Se aplica la ley española. Si eres consumidor, puedes acudir a los tribunales de tu domicilio y mantienes la protección de las normas imperativas del país donde vives. Antes, escríbenos a ${c.email}: a menudo se arregla con un mensaje.

La versión en español es la que obliga. Las traducciones están para ayudarte.
` }),
  "condiciones-profesionales": (c) => ({ title: "Condiciones para profesionales", body: `
Se aplican a quien vende vehículos o contrata publicidad en ${c.brand} dentro de su actividad empresarial. Completan las [condiciones de uso](/legal/condiciones). Si se contradicen, mandan estas. Tienen en cuenta el Reglamento (UE) 2019/1150 sobre equidad para los usuarios profesionales.

## 1. Alta y verificación

Pedimos nombre o razón social, NIF, dirección, teléfono, correo y, si existe, inscripción registral. Declaras que solo ofreces vehículos que cumplen la normativa. Una persona revisa los datos antes de darte la marca de profesional verificado. Hasta entonces no aparece esa marca.

La marca significa que revisamos esos datos. No es una recomendación. Si cambian, actualízalos cuanto antes.

Tu ficha muestra al público los datos que identifican al vendedor.

## 2. Tus obligaciones con quien compra

- El precio anunciado es el total, con impuestos y gastos obligatorios. Un precio condicionado a financiar solo puede ir junto al precio sin financiar.
- Un vehículo usado vendido a un consumidor lleva al menos **12 meses** de garantía. No admitimos frases como «sin garantía» o «se vende tal cual».
- En vehículos nuevos indica consumo, emisiones de CO₂ y, en eléctricos, autonomía.
- Si anuncias financiación, da la información que exige la ley de crédito al consumo, incluida la TAE con un ejemplo.
- Si vendes a distancia, informa del derecho de desistimiento y respétalo.
- No uses términos ambientales sin prueba. La etiqueta es la de la DGT.

## 3. Planes

Sin plan de pago puedes tener ${c.dealerFreeAds} vehículos activos. Los planes amplían el límite:

| Plan | Sin IVA | Con IVA (${c.vat}) | Incluye |
|---|---|---|---|
${c.plans}

Algunos planes incluyen importación por CSV y anuncios destacados. La descripción completa está en [Para profesionales](/profesionales).

- Se paga por adelantado y **no se renueva solo**.
- Al terminar siguen visibles tus anuncios más recientes hasta el límite gratuito. El resto queda en pausa, no se borra.
- Contratas para tu negocio, por lo que no se aplica el desistimiento de los consumidores.
- Si necesitas factura, pídela a ${c.email} con tus datos fiscales.

## 4. Orden y trato

Los criterios de orden están en [Cómo ordenamos los anuncios](/como-ordenamos). El plan no mejora la posición por sí mismo. Lo hacen las promociones, siempre etiquetadas.

No vendemos vehículos propios ni damos ventaja a empresas vinculadas. No te impedimos ofrecer el mismo vehículo en otros sitios, con el precio que quieras.

## 5. Datos

Ves las visitas, los teléfonos mostrados y las conversaciones de tus anuncios. No ves datos de quien solo ha mirado ni los de otros profesionales. Nosotros vemos los datos que generas en el servicio y los usamos para prestarlo, prevenir el fraude y calcular referencias de precio. No los vendemos a terceros. Al terminar puedes descargar una copia antes de borrar la cuenta.

Los datos de compradores que recibes son responsabilidad tuya. Úsalos solo para atender su consulta, salvo que tengas otra base legal.

## 6. Limitar, suspender y terminar

Podemos rechazar o retirar un anuncio, suspender tu ficha o terminar el servicio por estos motivos: datos falsos o sin acreditar, contenido ilegal, incumplir obligaciones con consumidores, manipular opiniones, eludir límites o incumplimientos repetidos.

Si limitamos o suspendemos, te enviamos los motivos por correo antes o en el mismo momento. Si terminamos todo el servicio, te avisamos con **30 días** de antelación, salvo obligación legal, orden de una autoridad o incumplimientos repetidos que podamos acreditar.

Tú puedes terminar cuando quieras eliminando la cuenta.

## 7. Reclamaciones

Reclama gratis desde el enlace de la decisión o desde tu cuenta durante seis meses. Responde una persona. Para otros problemas escribe a ${c.email}. Si no llegamos a un acuerdo, estamos dispuestos a estudiar una mediación de común acuerdo. Siempre puedes ir a los tribunales.

## 8. Publicidad

| Impresiones | Sin IVA | Con IVA (${c.vat}) | Plazo máximo |
|---|---|---|---|
${c.adPacks}

- Revisamos cada campaña antes de publicarla y otra vez si la cambias.
- La campaña termina al alcanzar las impresiones o al acabar el plazo, lo que ocurra primero.
- Mostramos que es publicidad, quién anuncia y quién paga.
- Solo se puede elegir por espacio, provincia y marca de la página. No ofrecemos segmentación por persona ni admitimos píxeles o código de seguimiento.
- Las cifras son recuentos de nuestro servidor. No garantizamos clics ni ventas.
- No aceptamos anuncios ilegales, engañosos, para menores, de apuestas, ni de crédito o seguros sin la información y la autorización que exige la ley.
- Eres responsable del contenido y de la página de destino.

## 9. Cambios

Avisamos por correo con al menos **15 días** de antelación, o más si necesitas adaptar algo técnico o comercial. Puedes terminar el contrato antes. No aplicamos cambios con efecto retroactivo, salvo que lo exija la ley o te beneficien.

## 10. Responsabilidad y ley

Entre empresas, no respondemos del beneficio que esperabas ni de daños indirectos, salvo dolo o culpa grave. Tú respondes de los daños que causen tus anuncios ilegales.

Se aplica la ley española. Los conflictos se someten a los tribunales que correspondan según la ley. La versión en español es la que obliga.
` }),
  accesibilidad: (c) => ({ title: "Accesibilidad", body: `
Queremos que cualquiera pueda comprar y vender aquí. Esta página cuenta qué hemos hecho y qué falta.

## Situación

Nuestro objetivo es el nivel AA de las pautas WCAG 2.1, que es la base de la norma europea EN 301 549. **Ninguna entidad externa ha auditado el sitio**, así que no declaramos que lo cumpla por completo. Lo comprobamos nosotros durante el desarrollo.

## Qué hemos cuidado

- Se puede usar con teclado y el foco se ve.
- Hay un enlace para saltar al contenido.
- Los campos tienen etiqueta y los errores aparecen junto a cada uno.
- Los colores de texto y fondo se eligieron con contraste suficiente, y el color no es la única señal.
- El texto se puede ampliar y la página se adapta a pantallas pequeñas.
- Si pides menos movimiento en tu dispositivo, quitamos las animaciones.

## Limitaciones conocidas

- Las fotos las suben los anunciantes. Su texto alternativo es genérico y no describe daños ni detalles.
- Las tablas anchas, como la comparación, se desplazan de lado en el móvil.
- La página de pago es de Stripe y no la controlamos.
- El contrato que se imprime no se ha probado con todos los lectores de PDF.
- Las traducciones de los textos escritos por usuarios no existen: verás el idioma original.

## Si algo te lo pone difícil

Escribe a ${c.email} o usa el [formulario](/contacto) con el tema «Accesibilidad». Di qué página es, qué querías hacer y qué ayuda técnica usas. Te daremos la información por otra vía y te diremos si podemos corregirlo.

Si la respuesta no te sirve, puedes dirigirte a la autoridad de tu comunidad autónoma en materia de accesibilidad o consumo.

Esta declaración se preparó con la versión ${c.version} y se revisa cuando el sitio cambia de forma importante.
` }),
};
