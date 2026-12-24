import { getPriceBook } from "@/lib/prices";
import { SPOT_CSV_CACHE_CONTROL, SPOT_CSV_CONTENT_TYPE, spotPricesToCsv } from "@/lib/spot-csv";

/** Public live spot CSV for Google Sheets IMPORTDATA. No authentication. */
export async function GET() {
  const book = await getPriceBook();
  return new Response(spotPricesToCsv(book), {
    headers: {
      "Content-Type": SPOT_CSV_CONTENT_TYPE,
      "Cache-Control": SPOT_CSV_CACHE_CONTROL,
    },
  });
}
