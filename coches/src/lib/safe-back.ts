/** Only same-site paths: "//evil", "/\evil" and absolute URLs fall back to the account page. */
export function safeBack(v: unknown): string {
  return typeof v === "string" && /^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(v) && v.length < 1000 ? v : "/cuenta";
}
