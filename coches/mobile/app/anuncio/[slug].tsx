import { Redirect, useLocalSearchParams } from "expo-router";
/** Links shared from the web: /anuncio/seat-ibiza-2019-123 */
export default function Shared() { const id = /-?(\d{1,9})$/.exec(useLocalSearchParams<{ slug: string }>().slug ?? "")?.[1]; return <Redirect href={id ? `/listing/${id}` : "/"} />; }
