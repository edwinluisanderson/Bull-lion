import type { CSSProperties } from "react";

import { AssayDialog } from "@/components/assay-dialog";
import { CoinFace } from "@/components/coin-face";
import {
  COIN_PX,
  GEAR_COIN,
  HEADER_ART_H,
  HEADER_ART_W,
  HEADER_TAGLINE,
  HEADER_TITLE,
  INFO_COIN,
  LOGO_ASSET,
  LOGO_BOX,
  LOGO_SRC,
  PLAQUE_H,
  PLAQUE_W,
  STAGE_H,
  STAGE_W,
  headerPlaqueSvg,
  wingSvg,
} from "@/lib/header-plate";

function Wing({ flip }: { flip?: boolean }) {
  return <span className="hp-wing" dangerouslySetInnerHTML={{ __html: wingSvg(38, flip === true) }} />;
}

export function HeaderNameplate() {
  return (
    <div className="cabinet-crest hp-crest">
      <div
        className="hp-fit"
        style={{ "--hp-art-w": `${HEADER_ART_W}px`, "--hp-art-h": `${HEADER_ART_H}px` } as CSSProperties}
      >
        <div className="hp-art" style={{ width: HEADER_ART_W, height: HEADER_ART_H }}>
          <div className="A-stage" style={{ width: STAGE_W, height: STAGE_H }}>
            <img
              className="hp-logo"
              src={LOGO_SRC}
              alt=""
              width={LOGO_ASSET.width}
              height={LOGO_ASSET.height}
              draggable={false}
              style={{ left: LOGO_BOX.left, top: LOGO_BOX.top, width: LOGO_BOX.width }}
            />
            <AssayDialog
              trigger={
                <button
                  type="button"
                  className="hp-coin assay-info"
                  aria-label="Operator's Manual"
                  style={{ left: INFO_COIN.left, top: INFO_COIN.top, width: COIN_PX, height: COIN_PX }}
                >
                  <CoinFace v="D" g="info" color="amber" lit id="hp-info" px={COIN_PX} />
                </button>
              }
            />
            <button
              type="button"
              className="hp-coin hp-settings"
              aria-label="Settings"
              style={{ right: GEAR_COIN.right, top: GEAR_COIN.top, width: COIN_PX, height: COIN_PX }}
            >
              <CoinFace v="D" g="gear" color="yellow" lit id="hp-gear" px={COIN_PX} />
            </button>
          </div>
          <div className="A-plaque" style={{ width: PLAQUE_W, height: PLAQUE_H }}>
            <span className="hp-plaque" dangerouslySetInnerHTML={{ __html: headerPlaqueSvg() }} />
            <i className="hp-rv is-tl" aria-hidden="true" />
            <i className="hp-rv is-tr" aria-hidden="true" />
            <i className="hp-rv is-bl" aria-hidden="true" />
            <i className="hp-rv is-br" aria-hidden="true" />
            <div className="hp-title">{HEADER_TITLE}</div>
            <div className="A-row">
              <Wing flip />
              <span className="hp-tag">{HEADER_TAGLINE}</span>
              <Wing />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
