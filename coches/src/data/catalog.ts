import { slugify } from "@/lib/slug";
export const CATEGORIES = ["coches", "motos", "furgonetas", "autocaravanas"] as const;
export type Category = (typeof CATEGORIES)[number];
export const isCategory = (s: string): s is Category => (CATEGORIES as readonly string[]).includes(s);

const cars: Record<string, string> = {
  "Abarth": "500,595,600e,124 Spider", "Alfa Romeo": "Giulia,Giulietta,Junior,MiTo,Stelvio,Tonale,147,159",
  "Audi": "A1,A3,A4,A5,A6,A7,A8,Q2,Q3,Q4 e-tron,Q5,Q7,Q8,TT,R8,e-tron", "BMW": "Serie 1,Serie 2,Serie 3,Serie 4,Serie 5,Serie 7,X1,X2,X3,X4,X5,X6,Z4,i3,i4,iX,iX1,iX3",
  "BYD": "Atto 3,Dolphin,Dolphin Surf,Seal,Seal U,Sealion 7", "Chevrolet": "Aveo,Captiva,Cruze,Kalos,Matiz,Spark", "Chrysler": "300C,Grand Voyager,PT Cruiser",
  "Citroën": "C1,C2,C3,C3 Aircross,C4,C4 Cactus,C4 Picasso,C4 SpaceTourer,C4 X,C5,C5 Aircross,Berlingo,DS3,Saxo,Xsara,Xsara Picasso,Ami",
  "Cupra": "Ateca,Born,Formentor,León,Tavascan,Terramar", "Dacia": "Duster,Jogger,Lodgy,Logan,Sandero,Spring,Bigster,Dokker", "DS": "DS 3,DS 4,DS 5,DS 7,DS 9",
  "Ebro": "s400,s700,s800", "Fiat": "500,500e,500L,500X,600,Bravo,Doblò,Grande Punto,Panda,Punto,Stilo,Tipo,Topolino", "Ford": "B-Max,C-Max,EcoSport,Edge,Explorer,Fiesta,Focus,Galaxy,Ka,Ka+,Kuga,Mondeo,Mustang,Mustang Mach-E,Puma,S-Max,Tourneo Connect",
  "Honda": "Accord,Civic,CR-V,HR-V,Jazz,ZR-V,e:Ny1", "Hyundai": "Accent,Bayon,Getz,i10,i20,i30,i40,Inster,Ioniq,Ioniq 5,Ioniq 6,ix20,ix35,Kona,Santa Fe,Tucson", "Infiniti": "FX,Q30,Q50,QX30", "Jaecoo": "5,7", "Jaguar": "E-Pace,F-Pace,F-Type,I-Pace,XE,XF",
  "Jeep": "Avenger,Cherokee,Compass,Grand Cherokee,Renegade,Wrangler", "Kia": "Carens,Ceed,EV3,EV6,EV9,Niro,Optima,Picanto,ProCeed,Rio,Sorento,Soul,Sportage,Stonic,Venga,XCeed",
  "Land Rover": "Defender,Discovery,Discovery Sport,Freelander,Range Rover,Range Rover Evoque,Range Rover Sport,Range Rover Velar", "Lancia": "Delta,Musa,Ypsilon", "Leapmotor": "B10,C10,T03", "Lexus": "CT,ES,IS,LBX,NX,RX,UX",
  "Lynk & Co": "01,02,08", "Maserati": "Ghibli,Grecale,Levante,Quattroporte", "Mazda": "2,3,5,6,CX-3,CX-30,CX-5,CX-60,MX-30,MX-5",
  "Mercedes-Benz": "Clase A,Clase B,Clase C,Clase E,Clase G,Clase S,CLA,CLK,CLS,EQA,EQB,EQC,EQE,GLA,GLB,GLC,GLE,SLK,Vaneo", "MG": "3,4,5,EHS,HS,Marvel R,ZS", "MINI": "Aceman,Cabrio,Clubman,Cooper,Countryman,Paceman",
  "Mitsubishi": "ASX,Colt,Eclipse Cross,Lancer,Montero,Outlander,Space Star", "Nissan": "350Z,Almera,Ariya,Juke,Leaf,Micra,Note,Pathfinder,Primera,Qashqai,X-Trail", "Omoda": "5,7,9",
  "Opel": "Adam,Agila,Antara,Astra,Combo,Corsa,Crossland,Frontera,Grandland,Insignia,Karl,Meriva,Mokka,Vectra,Zafira", "Peugeot": "106,107,108,2008,205,206,207,208,3008,307,308,406,407,408,5008,508,807,Rifter,RCZ",
  "Polestar": "2,3,4", "Porsche": "718,911,Boxster,Cayenne,Cayman,Macan,Panamera,Taycan", "Renault": "5,Arkana,Austral,Captur,Clio,Espace,Fluence,Grand Scénic,Kadjar,Koleos,Laguna,Mégane,Rafale,Scénic,Symbioz,Talisman,Twingo,Twizy,ZOE",
  "Rover": "25,45,75", "Saab": "9-3,9-5", "SEAT": "Alhambra,Altea,Arona,Arosa,Ateca,Córdoba,Exeo,Ibiza,León,Marbella,Mii,Tarraco,Toledo", "Skoda": "Citigo,Elroq,Enyaq,Fabia,Kamiq,Karoq,Kodiaq,Octavia,Rapid,Roomster,Scala,Superb,Yeti",
  "Smart": "#1,#3,Forfour,Fortwo", "SsangYong / KGM": "Actyon,Korando,Rexton,Rodius,Tivoli,Torres", "Subaru": "BRZ,Crosstrek,Forester,Impreza,Outback,Solterra,XV", "Suzuki": "Across,Baleno,Celerio,Grand Vitara,Ignis,Jimny,S-Cross,Swace,Swift,SX4,Vitara",
  "Tesla": "Model 3,Model S,Model X,Model Y", "Toyota": "Auris,Avensis,Aygo,Aygo X,bZ4X,C-HR,Corolla,Corolla Cross,GR86,GR Yaris,Highlander,Land Cruiser,Prius,Prius+,RAV4,Supra,Verso,Yaris,Yaris Cross",
  "Volkswagen": "Arteon,Beetle,Bora,Caddy,Fox,Golf,ID.3,ID.4,ID.5,ID.7,ID. Buzz,Jetta,Lupo,Passat,Polo,Scirocco,Sharan,T-Cross,T-Roc,Taigo,Tayron,Tiguan,Touareg,Touran,up!", "Volvo": "C30,C40,EX30,EX90,S40,S60,S80,S90,V40,V50,V60,V70,V90,XC40,XC60,XC70,XC90",
};
const motos: Record<string, string> = {
  "Aprilia": "RS 125,RS 660,SR GT,Tuareg 660,Tuono 660", "Benelli": "BN 125,Leoncino 500,TRK 502,TRK 702", "BMW": "C 400 X,CE 04,F 750 GS,F 800 GS,F 900 R,F 900 XR,G 310 GS,R 1200 GS,R 1250 GS,R 1300 GS,R nineT,S 1000 RR",
  "CFMOTO": "450MT,450SR,700CL-X,800MT", "Ducati": "Diavel,Hypermotard,Monster,Multistrada V2,Multistrada V4,Panigale V2,Scrambler", "Harley-Davidson": "Fat Bob,Forty-Eight,Iron 883,Pan America,Softail,Sportster S,Street Glide",
  "Honda": "ADV 350,Africa Twin,CB125R,CB500F,CB500X,CB650R,CBR650R,Forza 125,Forza 350,NC750X,PCX 125,SH125i,SH350i,Transalp,X-ADV", "Husqvarna": "Norden 901,Svartpilen 401,Vitpilen 401", "Kawasaki": "Ninja 400,Ninja 650,Versys 650,Vulcan S,Z650,Z900,ZX-6R",
  "KTM": "125 Duke,390 Adventure,390 Duke,790 Adventure,790 Duke,890 Adventure", "Kymco": "AK 550,Agility City 125,Super Dink 125,Super Dink 350", "Moto Guzzi": "V7,V85 TT,V100 Mandello", "Peugeot": "Metropolis,Pulsion 125,XP400", "Piaggio": "Beverly 300,Liberty 125,Medley 125,MP3",
  "Royal Enfield": "Classic 350,Continental GT 650,Himalayan,Interceptor 650", "Silence": "S01,S02", "Suzuki": "Burgman 400,GSX-8S,GSX-R750,SV650,V-Strom 650,V-Strom 800", "SYM": "Cruisym 125,Joymax 300,Maxsym TL,Symphony 125",
  "Triumph": "Bonneville T100,Bonneville T120,Speed Triple,Speed Twin,Street Triple,Tiger 660,Tiger 900,Trident 660", "Vespa": "GTS 125,GTS 300,Primavera 125,Sprint 125,PX 125", "Voge": "300 Rally,500DSX,525DSX,900DSX", "Yamaha": "MT-07,MT-09,MT-125,NMAX 125,R1,R7,Ténéré 700,TMAX,Tracer 7,Tracer 9,XMAX 125,XMAX 300,XSR700", "Zontes": "125-U,310-M,350-D,368-G",
};
const vans: Record<string, string> = {
  "Citroën": "Berlingo Van,Jumper,Jumpy", "Dacia": "Dokker Van,Duster Pro", "Fiat": "Doblò Cargo,Ducato,Fiorino,Scudo,Talento", "Ford": "Ranger,Transit,Transit Connect,Transit Courier,Transit Custom", "Isuzu": "D-Max", "Iveco": "Daily", "MAN": "TGE", "Maxus": "Deliver 9,eDeliver 3,T90",
  "Mercedes-Benz": "Citan,Sprinter,Vito,Clase V", "Mitsubishi": "L200", "Nissan": "Interstar,Navara,NV200,NV300,Primastar,Townstar", "Opel": "Combo Cargo,Movano,Vivaro", "Peugeot": "Bipper,Boxer,Expert,Partner", "Renault": "Express,Kangoo,Master,Trafic", "Toyota": "Hilux,Proace,Proace City,Proace Max", "Volkswagen": "Amarok,Caddy Cargo,California,Caravelle,Crafter,Multivan,Transporter",
};
const campers: Record<string, string> = {
  "Adria": "Compact,Coral,Matrix,Twin", "Benimar": "Benivan,Mileo,Sport,Tessoro", "Bürstner": "Campeo,Ixeo,Lyseo", "Carado": "A,T,V", "Challenger": "Graphite,Vany", "Chausson": "Exaltis,S697,Titanium", "Dethleffs": "Globebus,Just,Trend", "Hymer": "B-Klasse,Exsis,Free,Grand Canyon", "Knaus": "BoxStar,L!VE TI,Sky TI,Van TI",
  "Mclouis": "Fusion,Menfys,Mc4", "Pilote": "Galaxy,Pacific,Vega", "Rapido": "Serie 6,Serie 8,Serie V", "Roller Team": "Kronos,Livingstone,Zefiro", "Sunlight": "A,Cliff,T,V", "Volkswagen": "California,Grand California", "Weinsberg": "CaraBus,CaraCompact,CaraSuite",
};
export type MakeDef = { slug: string; name: string; models: { slug: string; name: string }[] };
const build = (r: Record<string, string>): MakeDef[] => Object.entries(r).map(([name, m]) => ({
  slug: slugify(name), name, models: m.split(",").map((n) => ({ slug: slugify(n), name: n })),
}));
export const CATALOG: Record<Category, MakeDef[]> = { coches: build(cars), motos: build(motos), furgonetas: build(vans), autocaravanas: build(campers) };
export const findMake = (c: Category, make: string) => CATALOG[c].find((m) => m.slug === make);
export const findModel = (c: Category, make: string, model: string) => findMake(c, make)?.models.find((m) => m.slug === model);
const allMakes = new Map(Object.values(CATALOG).flat().map((m) => [m.slug, m.name]));
export const makeName = (slug: string) => allMakes.get(slug) ?? slug;
export const POPULAR_MAKES = ["seat", "volkswagen", "renault", "peugeot", "audi", "bmw", "mercedes-benz", "toyota", "ford", "citroen", "hyundai", "dacia"];

export const FUELS = ["gasolina", "diesel", "hibrido", "phev", "electrico", "glp", "gnc"] as const;
export const TRANSMISSIONS = ["manual", "automatico"] as const;
export const BODIES: Record<Category, readonly string[]> = {
  coches: ["utilitario", "compacto", "berlina", "familiar", "suv", "monovolumen", "coupe", "cabrio", "pickup"],
  motos: ["scooter", "naked", "trail", "deportiva", "custom", "touring", "enduro"],
  furgonetas: ["furgon", "combi", "pickup", "chasis"],
  autocaravanas: ["camper", "perfilada", "capuchina", "integral"],
};
export const DRIVETRAINS = ["delantera", "trasera", "4x4"] as const;
export const BADGES = ["0", "ECO", "C", "B", "none"] as const;
export const COLORS = ["blanco", "negro", "gris", "plata", "azul", "rojo", "verde", "amarillo", "naranja", "marron", "beige", "otro"] as const;
export const COLOR_HEX: Record<string, string> = { blanco: "#f2f4f5", negro: "#22262b", gris: "#767d85", plata: "#b9c0c6", azul: "#23569b", rojo: "#b3282d", verde: "#33694c", amarillo: "#e2b203", naranja: "#d8681c", marron: "#6b4a34", beige: "#cdbd9f", otro: "#8a6fae" };
export const EQUIPMENT = {
  seguridad: ["abs", "esp", "airbags", "isofix", "frenada_emergencia", "angulo_muerto", "aviso_carril", "lectura_senales"],
  confort: ["climatizador", "aire", "asientos_calefactados", "cuero", "techo_panoramico", "llave_manos_libres", "maletero_electrico", "crucero", "crucero_adaptativo", "volante_multifuncion"],
  tecnologia: ["navegador", "carplay", "android_auto", "bluetooth", "camara_trasera", "sensores_aparcamiento", "cuadro_digital", "carga_inalambrica", "sonido_premium", "faros_led"],
  exterior: ["llantas", "bola_remolque", "barras_techo", "lunas_tintadas"],
} as const;
export const ALL_EQUIPMENT: readonly string[] = Object.values(EQUIPMENT).flat();
