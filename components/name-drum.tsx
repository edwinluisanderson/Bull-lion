"use client";

import { useSyncExternalStore, type CSSProperties } from "react";

import {
  nameDrumCellTop,
  nameDrumGearMetrics,
  nameDrumGearRadians,
  nameDrumGearSvg,
  nameDrumInk,
  nameDrumMod,
  nameDrumScrollSvg,
  nameDrumWindowIndices,
  readNameDrum,
  readNameDrumServer,
  subscribeNameDrum,
} from "@/lib/name-drum";

/**
 * Open chamfered brass hole with the weathered name cylinder and end gears.
 * The hole is uncovered. The plate around it stays the melt plate's own brass.
 */
export function NameDrum({ names }: { names: readonly string[] }) {
  const drive = useSyncExternalStore(subscribeNameDrum, readNameDrum, readNameDrumServer);
  const count = names.length;
  const position = drive.position;
  const facing = Math.round(position);
  const phase = nameDrumGearRadians(position, count);
  const gear = nameDrumGearMetrics();
  const cells = count > 0 ? nameDrumWindowIndices(position) : [];

  return (
    <div
      className="name-drum"
      data-testid="name-drum"
      data-drum-position={position}
      data-gear-deg={((phase * 180) / Math.PI).toFixed(2)}
      style={{ "--name-drum-gear-w": `${gear.viewW}px` } as CSSProperties}
    >
      <div className="name-drum-cut">
        <div className="name-drum-cav">
          <span
            className="name-drum-gear is-left"
            style={{ width: gear.viewW }}
            dangerouslySetInnerHTML={{ __html: nameDrumGearSvg("l", phase) }}
          />
          <div className="name-drum-window">
            {cells.map((index) => {
              const name = names[nameDrumMod(index, count)] ?? "";
              const ink = nameDrumInk(name);
              const show = index === facing;
              return (
                <div
                  key={index}
                  className="name-drum-cell"
                  style={{ top: `${nameDrumCellTop(index, position) * 100}%` }}
                  aria-hidden={show ? undefined : true}
                >
                  <span dangerouslySetInnerHTML={{ __html: nameDrumScrollSvg(name) }} />
                  <p className="plate-title" data-metal={name} style={{ color: ink.ink, textShadow: ink.shadow }}>
                    {name}
                  </p>
                </div>
              );
            })}
            <div className="name-drum-shade" />
          </div>
          <span
            className="name-drum-gear is-right"
            style={{ width: gear.viewW }}
            dangerouslySetInnerHTML={{ __html: nameDrumGearSvg("r", phase) }}
          />
        </div>
      </div>
    </div>
  );
}
