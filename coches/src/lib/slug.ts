export const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const slugify = (s: string) => normalize(s).replace(/\+/g, " plus").replace(/#/g, "n").replace(/!/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
