import { FX_SOURCE_URL, parseFxPayload, usdFallbackBook } from "@/lib/fx-rates";

export async function GET() {
  try {
    const response = await fetch(FX_SOURCE_URL, { next: { revalidate: 86_400 } });
    if (!response.ok) {
      return Response.json(usdFallbackBook(), { status: 200 });
    }
    const parsed = parseFxPayload(await response.json());
    return Response.json(parsed ?? usdFallbackBook(), {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600" },
    });
  } catch {
    return Response.json(usdFallbackBook());
  }
}
