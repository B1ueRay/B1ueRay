import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { reportsDict } from "@/i18n/reports";
import type { Locale } from "@/i18n";
import { sendAppeal } from "@/actions/reports";
import { dateTime, day } from "@/lib/format";
import { appealDeadline, canAppeal, describeTarget, type Decision } from "@/lib/moderation";
import { ActionForm, AreaField } from "./form";
/** Statement of reasons (DSA art. 17) with its appeal. */
export async function DecisionCard({ d, locale: l, sig }: { d: Decision; locale: Locale; sig?: string }) {
  const t = reportsDict[l], info = await describeTarget(d.targetType, d.targetId, d.userId);
  const row = "grid gap-0.5 sm:grid-cols-[11rem_1fr] sm:gap-3";
  return (
    <article className="panel grid gap-4" id={`d${d.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg">{label(t.target, d.targetType)}{info && d.targetType !== "user" && `: ${info.title}`}</h2><span className="tag tag-bad">{label(t.action, d.action)}</span></div>
      <dl className="grid gap-3">
        <div className={row}><dt className="font-bold">{t.facts}</dt><dd className="whitespace-pre-line">{d.facts}</dd></div>
        <div className={row}><dt className="font-bold">{t.ground}</dt><dd>{label(t.grounds, d.ground)}</dd></div>
        <div className={row}><dt className="font-bold">{t.scope}</dt><dd>{t.scopeText}</dd></div>
        <div className={row}><dt className="font-bold">{t.how}</dt><dd>{d.automated ? t.auto : t.human}</dd></div>
        <div className={row}><dt className="font-bold">{t.when}</dt><dd>{dateTime(l, d.createdAt)}</dd></div>
        <div className={row}><dt className="font-bold">{t.redress}</dt><dd>{t.redressText(day(l, appealDeadline(d)))}</dd></div>
      </dl>
      {d.targetType === "listing" && d.action === "rejected" && !sig && <Link href={`/publicar/${d.targetId}`} className="btn btn-line justify-self-start">{t.fixListing}</Link>}
      {d.appealStatus && <div className={`note ${d.appealStatus === "reversed" ? "note-ok" : ""}`}><p className="font-bold">{label(t.appealState, d.appealStatus)}</p><p className="whitespace-pre-line">{t.yourAppeal}: {d.appeal}</p>{d.appealResponse && <p className="mt-2 whitespace-pre-line">{t.answer}: {d.appealResponse}</p>}</div>}
      {canAppeal(d) && <ActionForm action={sendAppeal} submit={t.appealSend} tone="btn-line" done={t.appealSent} hideOnDone><input type="hidden" name="decision" value={d.id} />{sig && <input type="hidden" name="sig" value={sig} />}<AreaField name="appeal" label={t.appealLabel} maxLength={5000} /></ActionForm>}
    </article>
  );
}
