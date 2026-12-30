import { TEMPLATE } from "@/components/dealer/csv";
export const GET = () => new Response(TEMPLATE, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="plantilla-vehiculos.csv"' } });
