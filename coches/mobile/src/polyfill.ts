/** Hermes ships without Intl.PluralRules, which the shared texts use. Rules for whole numbers in our three languages. */
type Rules = { select: (n: number) => string };
if (typeof (Intl as { PluralRules?: unknown }).PluralRules === "undefined") {
  (Intl as unknown as { PluralRules: unknown }).PluralRules = class implements Rules {
    constructor(private lang = "es") {}
    select(n: number) {
      if (!this.lang.startsWith("ru")) return n === 1 ? "one" : "other";
      if (!Number.isInteger(n)) return "other";
      const a = Math.abs(n) % 10, b = Math.abs(n) % 100;
      return a === 1 && b !== 11 ? "one" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "few" : "many";
    }
  };
}
export {};
