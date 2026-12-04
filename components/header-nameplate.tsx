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
  LOGO_SRC,
  PLAQUE_H,
  PLAQUE_W,
  STAGE_H,
  STAGE_W,
  headerPlaqueSvg,
} from "@/lib/header-plate";

export function HeaderNameplate() {
  return (
    <div className="cabinet-crest hp-crest">
      <div
        className="hp-fit"
        style={{ "--hp-art-w": `${HEADER_ART_W}px`, "--hp-art-h": `${HEADER_ART_H}px` } as CSSProperties}
      >
        <div className="hp-art" style={{ width: HEADER_ART_W, height: HEADER_ART_H }}>
          <div className="A-stage" style={{ width: STAGE_W, height: STAGE_H }}>
            <span className="hp-logo-coin" aria-hidden="true">
              <img
                className="hp-logo"
                src={LOGO_SRC}
                alt=""
                width={LOGO_ASSET.width}
                height={LOGO_ASSET.height}
                draggable={false}
              />
            </span>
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
              <CoinFace v="D" g="gear" color="orange" lit id="hp-gear" px={COIN_PX} />
            </button>
          </div>
          <div className="A-plaque" style={{ width: PLAQUE_W, height: PLAQUE_H }}>
            <span className="hp-plaque" dangerouslySetInnerHTML={{ __html: headerPlaqueSvg() }} />
            <div className="hp-title">{HEADER_TITLE}</div>
            <div className="A-row">
              <span className="hp-tag">{HEADER_TAGLINE}</span>
            </div>
          </div>
        </div>
        <span className="rivet" data-corner="tl" />
        <span className="rivet" data-corner="tr" />
        <span className="rivet" data-corner="bl" />
        <span className="rivet" data-corner="br" />
      </div>
    </div>
  );
}
