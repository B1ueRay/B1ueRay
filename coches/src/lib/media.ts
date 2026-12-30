/** Public URL of a stored image. Safe on client. */
export const media = (key: string, size: "s" | "l" = "s") => `${process.env.NEXT_PUBLIC_MEDIA_URL || "/media"}/${key}-${size}.webp`;
