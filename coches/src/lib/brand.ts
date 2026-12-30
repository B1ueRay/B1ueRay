/** Single place to rename the product. Legal identity comes from env so nothing false is ever hard-coded. */
export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND || "Rodavo",
  url: (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, ""),
};
export const isDemo = () => process.env.DEMO_MODE === "true";
export const operator = () => ({
  name: process.env.OPERATOR_NAME || "",
  nif: process.env.OPERATOR_NIF || "",
  address: process.env.OPERATOR_ADDRESS || "",
  registry: process.env.OPERATOR_REGISTRY || "",
  email: process.env.OPERATOR_EMAIL || "",
  phone: process.env.OPERATOR_PHONE || "",
});
/** Bump when terms change materially: users are asked to accept again. */
export const TERMS_VERSION = "2026-12";
