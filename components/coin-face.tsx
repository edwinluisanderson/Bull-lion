import { coinButtonSvg, type CoinOptions } from "@/lib/coin-button";

export function CoinFace(opts: CoinOptions) {
  return <span className="coin-face" dangerouslySetInnerHTML={{ __html: coinButtonSvg(opts) }} />;
}
