/** 50 provinces + Ceuta and Melilla. ccaa codes are used by the transfer-cost calculator. */
export const PROVINCES = [
  ["a-coruna","A Coruña","GA"],["alava","Álava","PV"],["albacete","Albacete","CM"],["alicante","Alicante","VC"],["almeria","Almería","AN"],
  ["asturias","Asturias","AS"],["avila","Ávila","CL"],["badajoz","Badajoz","EX"],["barcelona","Barcelona","CT"],["bizkaia","Bizkaia","PV"],
  ["burgos","Burgos","CL"],["caceres","Cáceres","EX"],["cadiz","Cádiz","AN"],["cantabria","Cantabria","CB"],["castellon","Castellón","VC"],
  ["ceuta","Ceuta","CE"],["ciudad-real","Ciudad Real","CM"],["cordoba","Córdoba","AN"],["cuenca","Cuenca","CM"],["gipuzkoa","Gipuzkoa","PV"],
  ["girona","Girona","CT"],["granada","Granada","AN"],["guadalajara","Guadalajara","CM"],["huelva","Huelva","AN"],["huesca","Huesca","AR"],
  ["illes-balears","Illes Balears","IB"],["jaen","Jaén","AN"],["la-rioja","La Rioja","RI"],["las-palmas","Las Palmas","CN"],["leon","León","CL"],
  ["lleida","Lleida","CT"],["lugo","Lugo","GA"],["madrid","Madrid","MD"],["malaga","Málaga","AN"],["melilla","Melilla","ML"],["murcia","Murcia","MC"],
  ["navarra","Navarra","NC"],["ourense","Ourense","GA"],["palencia","Palencia","CL"],["pontevedra","Pontevedra","GA"],["salamanca","Salamanca","CL"],
  ["santa-cruz-de-tenerife","Santa Cruz de Tenerife","CN"],["segovia","Segovia","CL"],["sevilla","Sevilla","AN"],["soria","Soria","CL"],
  ["tarragona","Tarragona","CT"],["teruel","Teruel","AR"],["toledo","Toledo","CM"],["valencia","Valencia","VC"],["valladolid","Valladolid","CL"],
  ["zamora","Zamora","CL"],["zaragoza","Zaragoza","AR"],
] as const;
export type ProvinceSlug = (typeof PROVINCES)[number][0];
const map = new Map<string, string>(PROVINCES.map((p) => [p[0], p[1]]));
export const isProvince = (s: string | null | undefined): s is ProvinceSlug => !!s && map.has(s);
export const provinceName = (s: string) => map.get(s) ?? s;
export const provinceCcaa = (s: string) => PROVINCES.find((p) => p[0] === s)?.[2];
