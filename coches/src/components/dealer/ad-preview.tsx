import { common } from "@/i18n/common";
import type { Locale } from "@/i18n";
import type { AdCampaign } from "@/db/schema";
import { media } from "@/lib/media";
/** Same look as AdSlot, without counting an impression or linking out. */
export function AdPreview({ c, locale }: { c: AdCampaign; locale: Locale }) {
  return (
    <div className="rounded-box border border-line bg-paper p-4"><p className="mb-2 text-sm font-bold text-mute">{common[locale].ad}</p>
      <div className="flex flex-wrap items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {c.imageKey && <img src={media(c.imageKey)} alt="" className="h-20 w-32 rounded object-cover" />}
        <span className="grid min-w-0 flex-1 basis-60 gap-0.5 break-words"><strong className="text-lg leading-tight">{c.title}</strong><span>{c.body}</span></span><span className="btn btn-line">{c.cta}</span>
      </div>
    </div>
  );
}
