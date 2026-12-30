import { reviewDgt } from "@/actions/admin";
import { ActionForm, TextField } from "@/components/pay/form";
import { adminDict } from "@/i18n/admin";
import type { Locale } from "@/i18n";
export function DgtForm({ id, locale }: { id: number; locale: Locale }) {
  const t = adminDict[locale].dgt;
  return (
    <div className="grid gap-3"><a href={`/api/admin/informe/${id}`} target="_blank" rel="noopener" className="btn btn-line justify-self-start">{t.pdf}</a>
      <ActionForm action={reviewDgt} submit={t.ok} className="grid gap-3" footer={<button className="btn btn-bad" name="verdict" value="rejected">{t.bad}</button>}><input type="hidden" name="id" value={id} /><TextField name="date" type="date" label={t.date} max={new Date().toISOString().slice(0, 10)} className="max-w-56" /></ActionForm>
    </div>
  );
}
