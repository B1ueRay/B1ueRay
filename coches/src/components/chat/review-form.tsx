"use client";
import { useActionState } from "react";
import { Star } from "lucide-react";
import { createSellerReview, replySellerReview } from "@/actions/reviews";
import { Field } from "@/components/ui";
import { chat } from "@/i18n/chat";
import { useLocale } from "@/i18n/client";

export function ReviewForm({ id, min, max }: { id: number; min: string; max: string }) {
  const t = chat[useLocale()].review, [s, go, p] = useActionState(createSellerReview, null), e = s?.fields ?? {};
  return (
    <details className="panel" open={!!s?.error || undefined}><summary className="text-lg font-extrabold">{t.title}</summary>
      <form action={go} className="mt-3 grid max-w-xl gap-4">
        <p>{t.text}</p><input type="hidden" name="conversationId" value={id} />
        <fieldset aria-describedby={e.rating ? "rating-err" : undefined}><legend className="mb-1 font-bold">{t.rating}</legend>
          {/* Filled up to the chosen star with CSS: the row runs 5 to 1 so that "following siblings" are the lower ones */}
          <div className="inline-flex flex-row-reverse">{[5, 4, 3, 2, 1].map((n) => <label key={n} className="peer relative grid h-11 w-11 cursor-pointer place-items-center rounded text-line has-checked:text-via peer-has-checked:text-via has-focus-visible:outline-3 has-focus-visible:outline-obra"><input type="radio" name="rating" value={n} required className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /><Star size={30} aria-hidden className="fill-current" strokeWidth={1.5} stroke="var(--color-mute)" /><span className="sr-only">{t.stars(n)}</span></label>)}</div>
          {e.rating && <p className="err" id="rating-err" role="alert">{e.rating}</p>}
        </fieldset>
        <Field id="body" label={t.body} hint={t.bodyHint} error={e.body}><textarea id="body" name="body" rows={4} minLength={20} maxLength={1500} required className="input" aria-invalid={!!e.body} aria-describedby={e.body ? "body-hint body-err" : "body-hint"} /></Field>
        <Field id="experienceDate" label={t.date} hint={t.dateHint} error={e.experienceDate}><input id="experienceDate" name="experienceDate" type="date" min={min} max={max} defaultValue={max} required className="input max-w-52" aria-invalid={!!e.experienceDate} aria-describedby={e.experienceDate ? "experienceDate-hint experienceDate-err" : "experienceDate-hint"} /></Field>
        {s?.error && <p className="err" role="alert">{s.error}</p>}
        <button className="btn btn-main justify-self-start" disabled={p}>{t.send}</button>
      </form>
    </details>
  );
}
export function ReplyForm({ id }: { id: number }) {
  const t = chat[useLocale()].review, [s, go, p] = useActionState(replySellerReview, null);
  return (
    <form action={go} className="grid max-w-xl gap-3"><input type="hidden" name="reviewId" value={id} />
      <Field id="reply" label={t.reply} hint={t.replyHint} error={s?.fields?.reply}><textarea id="reply" name="reply" rows={3} minLength={2} maxLength={1000} required className="input" aria-invalid={!!s?.fields?.reply} aria-describedby="reply-hint" /></Field>
      {s?.error && !s.fields && <p className="err" role="alert">{s.error}</p>}<button className="btn btn-line justify-self-start" disabled={p}>{t.replySend}</button>
    </form>
  );
}
