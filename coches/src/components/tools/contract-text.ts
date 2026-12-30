/** Spanish text of the private sale contract and the reservation. Pure, so it can be tested; runs only in the browser. */
export type Person = { name: string; nif: string; address: string; phone: string };
export type ContractData = {
  kind: "sale" | "deposit"; buyer: Person; seller: Person;
  make: string; plate: string; vin: string; firstReg: string; km: string; itv: string;
  price: string; payment: "transfer" | "cheque" | "cash"; defects: string; charges: "free" | "with"; chargesText: string;
  place: string; date: string; delivery: string; keys: string; amount: string; deadline: string; arras: "penal" | "refund";
};
export const EMPTY: ContractData = {
  kind: "sale", buyer: { name: "", nif: "", address: "", phone: "" }, seller: { name: "", nif: "", address: "", phone: "" },
  make: "", plate: "", vin: "", firstReg: "", km: "", itv: "", price: "", payment: "transfer", defects: "", charges: "free", chargesText: "",
  place: "", date: "", delivery: "", keys: "", amount: "", deadline: "", arras: "penal",
};
const line = (n = 24) => "_".repeat(n);
const or = (s: string, n?: number) => s.trim() || line(n);
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const longDate = (s: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s); return m ? `${Number(m[3])} de ${MONTHS[Number(m[2]) - 1]} de ${m[1]}` : `${line(4)} de ${line(12)} de ${line(6)}`; };
const time = (s: string) => /T(\d\d:\d\d)/.exec(s)?.[1] ?? line(6);
const whole = (s: string) => { const d = s.trim().replace(/[.,]\d{1,2}$/, "").replace(/\D/g, ""); return d ? d.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ".") : ""; };
const euros = (s: string) => (whole(s) ? `${whole(s)} euros` : `${line(12)} euros`);
const PAY = { transfer: "transferencia bancaria a la cuenta que indique la parte vendedora", cheque: "cheque bancario nominativo", cash: "efectivo, del que la parte vendedora entrega recibo" };
const person = (p: Person) => `${or(p.name, 32)}, con DNI o NIE ${or(p.nif, 14)}, domicilio en ${or(p.address, 36)} y teléfono ${or(p.phone, 14)}`;
export function contractText(d: ContractData) {
  const deposit = d.kind === "deposit", charges = d.charges === "free"
    ? "La parte vendedora declara que es la titular del vehículo y que está libre de cargas, embargos, reservas de dominio, precintos y sanciones pendientes que impidan el cambio de titularidad."
    : `La parte vendedora declara que es la titular del vehículo y que existen estas cargas: ${or(d.chargesText, 60)}. Se obliga a cancelarlas a su costa antes de la entrega, salvo que aquí se diga otra cosa.`;
  const defects = d.defects.trim()
    ? `La parte vendedora informa de estos defectos, que la parte compradora conoce y acepta: ${d.defects.trim()}`
    : "Defectos conocidos que declara la parte vendedora (escribir «ninguno» si no los hay):\n" + `${line(76)}\n${line(76)}`;
  const vehicle: [string, string][] = [["Marca, modelo y versión", or(d.make, 30)], ["Matrícula", or(d.plate.toUpperCase(), 14)], ["Número de bastidor (VIN)", or(d.vin.toUpperCase(), 24)], ["Primera matriculación", longDate(d.firstReg)], ["Kilómetros que marca el cuentakilómetros", whole(d.km) || line(12)], ["ITV válida hasta", longDate(d.itv)]];
  const sale: [string, string][] = [
    ["Objeto", "La parte vendedora vende el vehículo descrito a la parte compradora, que lo compra para sí."],
    ["Precio y pago", `El precio es de ${euros(d.price)}. Se paga mediante ${PAY[d.payment]}. La firma de este contrato no acredita por sí sola el pago si no se adjunta justificante o recibo.`],
    ["Titularidad y cargas", charges],
    ["Estado del vehículo", `La parte compradora ha podido examinar y probar el vehículo. La parte vendedora declara que, según su leal saber y entender, los kilómetros indicados son reales y no oculta averías ni accidentes graves que conozca.\n${defects}`],
    ["Entrega", `El vehículo se entrega el ${longDate(d.delivery)} a las ${time(d.delivery)} horas, con ${or(d.keys, 4)} llaves, el permiso de circulación, la ficha técnica con la ITV y el último recibo del impuesto de circulación. Desde ese momento la parte compradora responde del uso del vehículo, de las multas y de los daños, y debe tenerlo asegurado.`],
    ["Cambio de titular", "La parte compradora presentará el impuesto que corresponda y solicitará el cambio de titularidad en la DGT en un plazo máximo de 30 días desde la firma. La parte vendedora podrá notificar la venta a la DGT desde el mismo día de la entrega."],
    ["Gastos", "Salvo pacto escrito distinto, el impuesto de transmisiones y la tasa de cambio de titularidad los paga la parte compradora. El impuesto de circulación del año en curso y las sanciones anteriores a la entrega corresponden a la parte vendedora."],
    ["Vicios ocultos", "La parte vendedora responde de los defectos ocultos en los términos de los artículos 1484 y siguientes del Código Civil, o de la norma civil autonómica que resulte aplicable. No responde de los defectos declarados en este contrato ni de los que estén a la vista."],
    ["Ley aplicable", "Las dos partes actúan como particulares. Este contrato se rige por la ley española. Los conflictos se someten a los tribunales que determine la ley."],
  ];
  const reserve: [string, string][] = [
    ["Objeto", "La parte vendedora reserva el vehículo descrito para la parte compradora y se compromete a no venderlo ni ofrecerlo a otra persona hasta la fecha límite."],
    ["Señal", `La parte compradora entrega ${euros(d.amount)} mediante ${PAY[d.payment]}. Esta cantidad se descontará del precio total, fijado en ${euros(d.price)}.`],
    ["Fecha límite", `La compraventa se firmará como máximo el ${longDate(d.deadline)}. Ese día se pagará el resto del precio y se entregará el vehículo con su documentación.`],
    ["Desistimiento", d.arras === "penal"
      ? "La señal tiene el carácter de arras penitenciales del artículo 1454 del Código Civil. Si la parte compradora desiste, la pierde. Si desiste la parte vendedora, la devuelve doblada."
      : "La señal no tiene carácter penitencial. Si la compraventa no llega a firmarse antes de la fecha límite, la parte vendedora devolverá la cantidad íntegra en un plazo de cinco días naturales."],
    ["Titularidad y cargas", charges],
    ["Condición", "La parte compradora recuperará la señal íntegra si antes de la firma aparecen cargas, embargos, averías graves o diferencias de kilometraje que no se hayan declarado en este documento."],
    ["Estado declarado", defects],
    ["Ley aplicable", "Las dos partes actúan como particulares. Este acuerdo se rige por la ley española. Los conflictos se someten a los tribunales que determine la ley."],
  ];
  return {
    title: deposit ? "Reserva de vehículo con señal" : "Contrato de compraventa de vehículo entre particulares",
    intro: `En ${or(d.place, 20)}, a ${longDate(d.date)}.`,
    parties: [["Parte vendedora", person(d.seller)], ["Parte compradora", person(d.buyer)]] as [string, string][],
    lead: "Las dos partes se reconocen capacidad para firmar este documento y acuerdan lo siguiente.",
    vehicle, clauses: deposit ? reserve : sale,
    end: "Y en prueba de conformidad, firman este documento por duplicado, en todas sus hojas.",
  };
}
