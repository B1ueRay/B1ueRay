import { CATALOG } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { saveCampaign } from "@/actions/ads";
import { dealerDict } from "@/i18n/dealer";
import type { Locale } from "@/i18n";
import type { AdCampaign } from "@/db/schema";
import { ActionForm, FileField, SelectField, TextField } from "@/components/pay/form";
export function CampaignForm({ c, locale }: { c?: AdCampaign; locale: Locale }) {
  const t = dealerDict[locale].camp, places = dealerDict[locale].ads.places;
  const makes = [...new Map(Object.values(CATALOG).flat().map((m) => [m.slug, m.name] as const))].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <ActionForm action={saveCampaign} submit={t.save} className="panel grid gap-4 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <TextField name="advertiser" label={t.advertiser} hint={t.advertiserHint} defaultValue={c?.advertiser} maxLength={100} /><TextField name="payer" label={t.payer} hint={t.advertiserHint} defaultValue={c?.payer} maxLength={100} />
      <TextField name="title" label={t.ttl} defaultValue={c?.title} maxLength={60} className="sm:col-span-2" /><TextField name="body" label={t.body} defaultValue={c?.body} maxLength={120} className="sm:col-span-2" />
      <TextField name="cta" label={t.cta} defaultValue={c?.cta} maxLength={24} /><TextField name="url" type="url" label={t.url} hint={t.urlHint} defaultValue={c?.url} />
      <div className="sm:col-span-2"><FileField name="image" label={t.image} hint={t.imageHint} accept="image/jpeg,image/png,image/webp" maxBytes={1_500_000} tooBig={dealerDict[locale].acc.tooBig} /></div>
      <SelectField name="placement" label={t.placement} defaultValue={c?.placement ?? "results"} options={(["home", "results", "listing"] as const).map((p) => [p, places[p]] as const)} className="sm:col-span-2" />
      <SelectField name="make" label={t.make} defaultValue={c?.make} empty={t.any} options={makes} /><SelectField name="province" label={t.province} defaultValue={c?.province} empty={t.any} options={PROVINCES.map(([s, n]) => [s, n] as const)} />
      <p className="hint sm:col-span-2">{t.target}{c && c.status !== "draft" && ` ${t.reapprove}`}</p>
    </ActionForm>
  );
}
