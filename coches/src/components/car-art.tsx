import { carInner } from "@/lib/car-svg";
export function CarArt({ body, color, className }: { body: string; color: string; className?: string }) {
  return <svg viewBox="20 0 600 236" className={className} aria-hidden dangerouslySetInnerHTML={{ __html: carInner(body, color) }} />;
}
