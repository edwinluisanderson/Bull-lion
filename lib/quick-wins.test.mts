import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { coinButtonSvg } from "@/lib/coin-button";
import { flapTalkHeldOpen, playFlapSound, setFlapTalkHeld } from "@/lib/flap-sound";
import {
  HAPTIC_PRESS_MS,
  HAPTIC_REEL_LANDING_MS,
  HAPTIC_STAGE_MS,
  hapticPressTick,
  iosSwitchTick,
  resetHapticQueue,
  setHapticsEnabled,
} from "@/lib/haptics";
import { pullArmHidden, pullBallScale, pullBallShadow } from "@/lib/lever-motion";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");

const rest = {
  info: coinButtonSvg({ v: "D", g: "info", color: "emerald", lit: true, id: "hp-info" }),
  gear: coinButtonSvg({ v: "D", g: "gear", color: "emerald", lit: true, id: "hp-gear" }),
  down: coinButtonSvg({ v: "D", g: "down", color: "emerald", lit: true, id: "stack-down" }),
};
const open = {
  info: coinButtonSvg({ v: "D", g: "info", color: "emerald", enamel: "cobalt", lit: true, id: "hp-info-open" }),
  gear: coinButtonSvg({ v: "D", g: "gear", color: "emerald", enamel: "iron", lit: true, id: "hp-gear-open" }),
  down: coinButtonSvg({ v: "D", g: "down", color: "emerald", enamel: "ink", lit: true, id: "stack-down-ink" }),
};

test("resting coins stay emerald and keep the gold rim", () => {
  for (const svg of Object.values(rest)) {
    assert.match(svg, /#3f9f7a/);
    assert.match(svg, /#f7dc82/);
    assert.equal(svg.includes("#3f70d8"), false);
    assert.equal(svg.includes("#ff8e25"), false);
    assert.equal(svg.includes("#4a7a50"), false);
  }
  assert.match(header, /enamel="cobalt"/);
  assert.match(header, /enamel="iron"/);
});

test("an open Info coin is a quartz i on a cobalt dish, without the old sparkle", () => {
  assert.match(open.info, /#3f70d8/);
  assert.match(open.info, /#1e4fb8/);
  assert.match(open.info, /#0d2a6a/);
  assert.match(open.info, /#ffffff/);
  assert.match(open.info, /#f8f8f7/);
  assert.match(open.info, /#efefec/);
  assert.match(open.info, /stroke="#d2d2cd"/);
  assert.match(open.info, /opacity="\.5"/);
  assert.match(open.info, /#1a1d22/);
  assert.match(open.info, /translate\(44\.6 45\.6\)/);
  assert.match(open.info, /M0 -3\.25Q/);
  assert.match(open.info, /x1="45\.4"/);
  assert.match(open.info, /x2="49\.2"/);
  assert.match(open.info, /stop-opacity="0\.6"/);
  assert.equal(open.info.includes('opacity="0.95"'), false, "the old sparkle is gone");
  assert.match(open.info, /#f7dc82/, "the gold rim stays");
});

test("an open gear is a quartz gear on the construction-orange dish", () => {
  assert.match(open.gear, /#ffb366/);
  assert.match(open.gear, /#ff8e25/);
  assert.match(open.gear, /#b85406/);
  assert.match(open.gear, /#ffffff/);
  assert.match(open.gear, /#f8f8f7/);
  assert.match(open.gear, /#efefec/);
  assert.match(open.gear, /stroke="#d2d2cd"/);
  assert.match(open.gear, /rgba\(255,255,255,\.45\)/);
  assert.match(open.gear, /rgba\(20,22,26,\.24\)/);
  assert.match(open.gear, /stroke-opacity="\.35"/);
  assert.match(open.gear, /class="hq-gear-outline"/);
  assert.match(open.gear, /stroke="#2a1a10"/);
  assert.match(open.gear, /stroke-width="2\.18"/);
  assert.match(open.gear, /translate\(34\.44 36\.08\)/);
  assert.match(open.gear, /M0 -3\.25Q/);
  assert.equal(open.gear.includes("M34.44 32.08Q") || open.gear.includes('opacity="0.95"'), false);
  assert.match(open.gear, /#f7dc82/);
});

test("an open Download coin is a quartz arrow on a hunter-green dish", () => {
  assert.match(open.down, /#4a7a50/);
  assert.match(open.down, /#355e3b/);
  assert.match(open.down, /#1f3d24/);
  assert.match(open.down, /offset="\.5" stop-color="#355e3b"/);
  assert.match(open.down, /#ffffff/);
  assert.match(open.down, /#f8f8f7/);
  assert.match(open.down, /#efefec/);
  assert.match(open.down, /flood-color="#ffffff"/);
  assert.match(open.down, /opacity="0\.85"/);
  assert.match(open.down, /stroke="#d2d2cd"/);
  assert.match(open.down, /fill="#fff" opacity="\.45"/);
  assert.match(open.down, /fill="#1a1d22" opacity="\.17"/);
  assert.match(open.down, /fill="#fff" opacity="\.4"/);
  assert.match(open.down, /fill="#1a1d22" opacity="\.2"/);
  assert.match(open.down, /opacity="\.07"/);
  assert.match(open.down, /translate\(44\.6 26\.2\)/);
  assert.match(open.down, /r="4"/);
  assert.equal(open.down.includes("mix-blend-mode:screen"), false);
  assert.equal(open.down.includes("#1b2c44"), false);
  assert.equal(open.down.includes("M44.6 22.2Q"), false);
  assert.equal(open.down.includes("dish-lit"), false);
  assert.match(open.down, /#f7dc82/);
});

test("each open coin grows a pack-ice ring clipped to its socket", () => {
  assert.match(header, /className="pack-ice-ring is-info"/);
  assert.match(header, /className="pack-ice-ring is-gear"/);
  const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
  assert.match(table, /className="pack-ice-ring"/);
  const ring = css.match(/\.pack-ice-ring \{[^}]*\}/)?.[0] ?? "";
  assert.match(ring, /opacity:\s*0/);
  assert.match(ring, /transition:\s*opacity 350ms ease-in/);
  assert.match(ring, /clip-path:\s*circle\(50% at 50% 50%\)/);
  assert.match(ring, /color-mix\(in srgb, var\(--pack-ice\) 90%, transparent\)/);
  assert.match(ring, /color-mix\(in srgb, var\(--pack-ice\) 55%, transparent\)/);
  assert.match(ring, /color-mix\(in srgb, var\(--pack-ice-soft\) 30%, transparent\)/);
  assert.match(
    css,
    /\.A-stage:has\(\.assay-info\[aria-expanded="true"\]\) > \.pack-ice-ring\.is-info,\s*\.A-stage:has\(\[aria-pressed="true"\]\) > \.pack-ice-ring\.is-gear,\s*\.split-stack-head:has\(\.stack-download\.is-ice\) > \.pack-ice-ring \{[^}]*opacity:\s*1[^}]*350ms ease-out/,
  );
});

test("Info and Gear wear a soft underglow, and the gear glow hides while Info is open", () => {
  const plaque = header.slice(header.indexOf('className="A-plaque"'), header.indexOf('className="hp-plaque"'));
  assert.match(plaque, /className="pack-ice-spill is-info"/);
  assert.match(plaque, /className="pack-ice-spill is-gear"/);
  assert.match(css, /--ug-spill:\s*3\.5px/);
  const gap = css.match(/\.A-stage > \.pack-ice-ring \{[^}]*background:[^}]*\}/)?.[0] ?? "";
  assert.match(gap, /clip-path:\s*none/);
  assert.match(gap, /box-shadow:\s*none/);
  assert.equal(/box-shadow:\s*inset/.test(gap), false);
  const download = css.match(/\.split-stack-head > \.pack-ice-ring \{[^}]*\}/)?.[0] ?? "";
  assert.equal(download.includes("clip-path"), false);
  assert.equal(download.includes("box-shadow"), false);
  assert.match(
    css,
    /\.hp-crest\.is-info-open \.A-stage > \.pack-ice-ring\.is-gear,\s*\.hp-crest\.is-info-open \.hp-fit \.A-plaque > \.pack-ice-spill\.is-gear \{\s*opacity:\s*0;/,
  );
  assert.match(css, /\.pack-ice-ring,\s*\.pack-ice-spill,/);
  const faint = css.indexOf('.hp-coin[aria-expanded="true"] svg');
  const pressed = css.indexOf(".hp-coin:active > .coin-face svg");
  assert.ok(faint > 0 && pressed > faint, "the press filter comes after the fainter on-state shadow");
});

test("reduced motion kills every pack-ice ring and spill transition", () => {
  const sheet = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: { prelude: string; body: string; reduced: boolean }[] = [];
  const walk = (start: number, end: number, reduced: boolean) => {
    let i = start;
    while (i < end) {
      while (i < end && /\s/.test(sheet[i])) i += 1;
      if (i >= end || sheet[i] === "}") break;
      let j = i;
      let paren = 0;
      while (j < end && !(sheet[j] === "{" && paren === 0)) {
        if (sheet[j] === "(") paren += 1;
        else if (sheet[j] === ")") paren -= 1;
        j += 1;
      }
      const prelude = sheet.slice(i, j).trim();
      let depth = 1;
      let k = j + 1;
      while (k < end && depth > 0) {
        if (sheet[k] === "{") depth += 1;
        else if (sheet[k] === "}") depth -= 1;
        k += 1;
      }
      const body = sheet.slice(j + 1, k - 1);
      if (prelude.startsWith("@media") || prelude.startsWith("@supports")) {
        walk(j + 1, k - 1, reduced || /prefers-reduced-motion\s*:\s*reduce/.test(prelude));
      } else if (prelude && !prelude.startsWith("@")) {
        rules.push({ prelude, body, reduced });
      }
      i = k;
    }
  };
  walk(0, sheet.length, false);

  const splitCommas = (selector: string) => {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < selector.length; i += 1) {
      if (selector[i] === "(") depth += 1;
      else if (selector[i] === ")") depth -= 1;
      else if (selector[i] === "," && depth === 0) {
        parts.push(selector.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(selector.slice(start).trim());
    return parts.filter(Boolean);
  };
  const normalize = (selector: string) => selector.replace(/\s+/g, " ").replace(/\s*([>+~])\s*/g, " $1 ").trim();
  const closeParen = (selector: string, open: number) => {
    let depth = 0;
    for (let i = open; i < selector.length; i += 1) {
      if (selector[i] === "(") depth += 1;
      else if (selector[i] === ")") {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return selector.length - 1;
  };
  const specificity = (selector: string): [number, number, number] => {
    let ids = 0;
    let classes = 0;
    let elements = 0;
    let i = 0;
    while (i < selector.length) {
      const ch = selector[i];
      if (ch === " " || ch === ">" || ch === "+" || ch === "~") {
        i += 1;
        continue;
      }
      if (selector.startsWith(":where(", i)) {
        i = closeParen(selector, i + 6) + 1;
        continue;
      }
      if (selector.startsWith(":has(", i) || selector.startsWith(":is(", i) || selector.startsWith(":not(", i)) {
        const open = selector.indexOf("(", i);
        const close = closeParen(selector, open);
        let best = [0, 0, 0];
        for (const part of splitCommas(selector.slice(open + 1, close))) {
          const next = specificity(part);
          if (next[0] > best[0] || (next[0] === best[0] && (next[1] > best[1] || (next[1] === best[1] && next[2] > best[2])))) best = next;
        }
        ids += best[0];
        classes += best[1];
        elements += best[2];
        i = close + 1;
        continue;
      }
      if (ch === "#") {
        ids += 1;
        i += 1;
        while (i < selector.length && /[-\w]/.test(selector[i])) i += 1;
        continue;
      }
      if (ch === ".") {
        classes += 1;
        i += 1;
        while (i < selector.length && /[-\w]/.test(selector[i])) i += 1;
        continue;
      }
      if (ch === "[") {
        classes += 1;
        i = selector.indexOf("]", i) + 1;
        continue;
      }
      if (ch === ":") {
        if (selector[i + 1] === ":") elements += 1;
        else classes += 1;
        i += selector[i + 1] === ":" ? 2 : 1;
        while (i < selector.length && /[-\w]/.test(selector[i])) i += 1;
        if (selector[i] === "(") i = closeParen(selector, i) + 1;
        continue;
      }
      if (/[a-zA-Z*]/.test(ch)) {
        if (ch !== "*") elements += 1;
        while (i < selector.length && /[-\w]/.test(selector[i])) i += 1;
        continue;
      }
      i += 1;
    }
    return [ids, classes, elements];
  };
  const atLeast = (left: number[], right: number[]) => left[0] > right[0] || (left[0] === right[0] && (left[1] > right[1] || (left[1] === right[1] && left[2] >= right[2])));
  const tokens = (selector: string): string[] => selector.match(/[.#][-\w]+|\[[^\]]+\]|::?[-\w]+/g) ?? [];
  const transitionOf = (body: string) => body.match(/(?:^|;)\s*transition\s*:\s*([^;]+)/)?.[1].trim() ?? null;
  const targets = [".pack-ice-ring", ".pack-ice-spill", ".coin-enamel"];
  const subjectOf = (selector: string) => {
    let depth = 0;
    let last = 0;
    for (let i = 0; i < selector.length; i += 1) {
      if (selector[i] === "(") depth += 1;
      else if (selector[i] === ")") depth -= 1;
      else if (depth === 0 && (selector[i] === ">" || selector[i] === "+" || selector[i] === "~" || selector[i] === " ")) last = i + 1;
    }
    return selector.slice(last).trim();
  };
  const reduced = rules.filter((rule) => rule.reduced);
  const live: string[] = [];
  for (const rule of rules) {
    const value = transitionOf(rule.body);
    if (!value || /^none\b/.test(value) || rule.reduced) continue;
    for (const part of splitCommas(rule.prelude)) {
      const subject = subjectOf(part);
      if (targets.some((name) => subject.includes(name))) live.push(part);
    }
  }
  assert.ok(live.length >= 6, `expected the ring, spill, and enamel transitions, found ${live.length}`);
  for (const source of live) {
    const covered = reduced.some((rule) => {
      const value = transitionOf(rule.body);
      if (!value || !/^none\b/.test(value)) return false;
      const important = /!important/.test(value);
      return splitCommas(rule.prelude).some((part) => {
        if (normalize(part) === normalize(source)) return atLeast(specificity(part), specificity(source));
        if (!important) return false;
        const broad = tokens(part);
        return broad.length > 0 && broad.every((token: string) => tokens(source).includes(token));
      });
    });
    assert.equal(covered, true, source);
  }
});

test("the pull ball scale follows position and the arm hides behind the ball", () => {
  assert.equal(pullBallScale(0), 1);
  assert.ok(Math.abs(pullBallScale(0.5) - 1.12) < 1e-9);
  assert.ok(Math.abs(pullBallScale(1) - 1.04) < 1e-9);
  assert.match(pullBallShadow(0), /0 6\.0px 8\.0px/);
  assert.match(pullBallShadow(0.5), /0 14\.0px 24\.0px/);
  assert.match(pullBallShadow(1), /0 8\.7px 13\.3px/);
  assert.equal(pullArmHidden(1, 200), false);
  assert.equal(pullArmHidden(0, 200), true);
  assert.equal(pullArmHidden(24 / 200, 200), true);
  assert.match(lever, /pullBallScale\(progress\)/);
  assert.match(lever, /pullArmHidden/);
  assert.match(css, /polygon\(21% 0, 79% 0, 100% 100%, 0 100%\)/);
});

test("a coin press is a 10ms tick, lighter than the lever and reel buzzes, and it obeys the haptics gate", () => {
  assert.equal(HAPTIC_PRESS_MS, 10);
  assert.ok(HAPTIC_PRESS_MS < HAPTIC_REEL_LANDING_MS);
  assert.ok(HAPTIC_PRESS_MS < HAPTIC_STAGE_MS);
  const calls: Array<number | number[]> = [];
  Object.defineProperty(Navigator.prototype, "vibrate", {
    configurable: true,
    value: (pattern: number | number[]) => {
      calls.push(pattern);
      return true;
    },
  });
  resetHapticQueue();
  assert.equal(hapticPressTick(), true);
  assert.deepEqual(calls, [10]);
  setHapticsEnabled(false);
  assert.equal(hapticPressTick(), false);
  assert.deepEqual(calls, [10]);
  resetHapticQueue();
});

test("an iPhone direct tap uses the hidden switch and does not vibrate", () => {
  const previous = navigator.userAgent;
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  });
  const calls: number[] = [];
  Object.defineProperty(Navigator.prototype, "vibrate", {
    configurable: true,
    value: () => {
      calls.push(1);
      return true;
    },
  });
  const clicks: string[] = [];
  const body = {
    appendChild(node: { click: () => void }) {
      clicks.push("append");
      node.click = () => clicks.push("click");
    },
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: (tag: string) => ({
        tag,
        className: "",
        tabIndex: 0,
        children: [] as unknown[],
        setAttribute() {},
        appendChild(child: unknown) {
          this.children.push(child);
        },
        querySelector() {
          return this.children[0];
        },
        click() {
          clicks.push("label");
        },
      }),
      body,
    },
  });
  resetHapticQueue();
  assert.equal(iosSwitchTick(), true);
  assert.equal(hapticPressTick(), true);
  assert.deepEqual(calls, []);
  assert.equal(clicks.filter((entry) => entry === "click").length, 2);
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: previous });
  delete (globalThis as { document?: unknown }).document;
  resetHapticQueue();
});

test("flap ticks stay silent while Download is holding them", () => {
  setFlapTalkHeld(true);
  assert.equal(flapTalkHeldOpen(), true);
  assert.equal(playFlapSound(), false);
  setFlapTalkHeld(false);
  const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
  assert.match(table, /setFlapTalkHeld\(opening \|\| downloadOpen\.current\)/);
  assert.ok(table.indexOf("setFlapTalkHeld") < table.indexOf("setExportOpen(true)"));
});

test("the Info open face uses the same notch scale and rim shift as the rest face", () => {
  assert.match(
    css,
    /\.hp-coin > \.coin-face svg,\s*\.hp-coin > \.coin-enamel svg \{\s*width:\s*calc\(44px \* var\(--hp-coin-k\)\);\s*height:\s*calc\(44px \* var\(--hp-coin-k\)\);\s*--r8k:\s*1\.0056;\s*--r8dy:\s*2\.74;/,
  );
  assert.match(css, /\.r8-face \{[^}]*translateY\(calc\(-1px \* var\(--r8dy\)\)\) scale\(var\(--r8k\)\)/);
  assert.match(
    css,
    /\.hp-coin > \.coin-face,\s*\.hp-coin > \.coin-enamel > \.coin-face \{\s*display:\s*grid;\s*place-items:\s*center;\s*width:\s*44px;\s*height:\s*44px;/,
  );
});

test("the iPhone switch gives focus back to whatever held it", () => {
  const previousUa = navigator.userAgent;
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  });
  const lever = {
    focused: false,
    focus(options?: { preventScroll?: boolean }) {
      this.focused = true;
      focusOptions = options ?? null;
      active = lever;
    },
    blur() {
      this.focused = false;
    },
  };
  let active: unknown = lever;
  let focusOptions: { preventScroll?: boolean } | null = null;
  const input = {
    tabIndex: 0,
    setAttribute() {},
    focus() {
      active = input;
    },
    blur() {
      if (active === input) active = document.body;
    },
  };
  const label = {
    className: "",
    tabIndex: 0,
    setAttribute() {},
    appendChild() {},
    querySelector() {
      return input;
    },
    click() {
      active = input;
    },
  };
  const body = { appendChild() {} };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      body,
      get activeElement() {
        return active;
      },
      createElement(tag: string) {
        return tag === "input" ? input : label;
      },
    },
  });
  resetHapticQueue();
  assert.equal(iosSwitchTick(), true);
  assert.equal(active, lever);
  assert.equal(lever.focused, true);
  assert.deepEqual(focusOptions, { preventScroll: true });
  assert.equal(input.tabIndex, -1);
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: previousUa });
  delete (globalThis as { document?: unknown }).document;
  resetHapticQueue();
});

test("a tap on the gear coin toggles aria-pressed and shows the iron face, with no panel", () => {
  assert.match(header, /const \[gearOpen, setGearOpen\] = useState\(false\)/);
  const gearStart = header.indexOf("Switch back to aria-expanded when the Settings tray lands");
  const gear = header.slice(gearStart, header.indexOf("{infoOpen ? <AssayPanel"));
  assert.match(gear, /onClick=\{\(\) => setGearOpen\(\(open\) => !open\)\}/);
  assert.match(gear, /aria-pressed=\{gearOpen\}/);
  assert.equal(/aria-expanded=/.test(gear), false);
  assert.match(gear, /color="emerald" lit id="hp-gear"/);
  assert.match(gear, /enamel="iron"/);
  assert.equal(gear.includes("AssayPanel"), false);
  assert.equal(gear.includes("BlurVeil"), false);
  assert.equal(gear.includes("setInfoOpen"), false);
  assert.equal(gear.includes("setExportOpen"), false);
  const shown = css.match(
    /\.hp-coin\[aria-expanded="true"\] \.coin-enamel,\s*\.hp-coin\[aria-pressed="true"\] \.coin-enamel,\s*\.stack-download\.is-ice \.coin-enamel \{[^}]*\}/,
  )?.[0] ?? "";
  assert.match(shown, /opacity:\s*1/);
  assert.match(shown, /transition:\s*opacity 350ms ease-out/);
  assert.match(
    css,
    /\.hp-coin > \.coin-enamel svg \{\s*width:\s*calc\(44px \* var\(--hp-coin-k\)\)/,
  );
  assert.match(
    css,
    /\.hp-coin > \.coin-face,\s*\.hp-coin > \.coin-enamel > \.coin-face \{\s*display:\s*grid;\s*place-items:\s*center;\s*width:\s*44px;\s*height:\s*44px;/,
  );
});

test("the operator manual is a dark well with brass headings and a masked glass sheen", () => {
  const dialog = readFileSync(new URL("../components/assay-dialog.tsx", import.meta.url), "utf8");
  const well = css.match(/\.info-plate-well \{[^}]*\}/)?.[0] ?? "";
  assert.match(well, /#120e0a/);
  assert.match(well, /radial-gradient\(ellipse 58% 46% at 50% 52%, rgba\(255, 170, 70, 0\.075\), transparent 72%\)/);
  assert.match(well, /0 0 0 1\.5px rgba\(255, 240, 190, 0\.8\)/);
  assert.match(well, /0 0 0 4px #b98b30/);
  const scroll = css.match(/\.info-plate-scroll \{[^}]*\}/)?.[0] ?? "";
  assert.match(scroll, /position:\s*relative/);
  assert.match(scroll, /z-index:\s*1/);
  assert.match(scroll, /color:\s*var\(--foreground\)/);
  assert.match(scroll, /overscroll-behavior:\s*contain/);
  assert.match(css, /\.info-plate-scroll \.assay-copy h3 \{[^}]*color:\s*#ffc24a/);
  assert.match(css, /\.info-plate-scroll \.assay-copy strong \{[^}]*color:\s*#ffc24a/);
  assert.match(css, /\.info-plate-well::before,\s*\.info-plate-well::after \{[^}]*z-index:\s*2/);
  assert.match(css, /\.info-plate-well::before \{[^}]*rgba\(0, 0, 0, 0\.7\)/);
  assert.match(css, /\.info-plate-well::after \{[^}]*rgba\(0, 0, 0, 0\.7\)/);
  const sheen = css.match(/\.manual-sheen \{[^}]*\}/)?.[0] ?? "";
  assert.match(sheen, /z-index:\s*0/);
  assert.match(sheen, /-webkit-mask-image:\s*linear-gradient\(to bottom, #000 0, #000 20px, rgba\(0, 0, 0, 0\.55\) 70px, transparent 125px\)/);
  assert.match(sheen, /mask-image:\s*linear-gradient\(to bottom, #000 0, #000 20px, rgba\(0, 0, 0, 0\.55\) 70px, transparent 125px\)/);
  const wellMarkup = dialog.slice(dialog.indexOf('className="info-plate-well"'), dialog.indexOf("info-plate-scroll"));
  assert.match(wellMarkup, /className="manual-sheen" aria-hidden="true"/);
});

test("the info well fades at both inner edges and the scrap plate has no rivets", () => {
  assert.match(css, /\.info-plate-well::before,\s*\.info-plate-well::after \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.info-plate-scroll \{[^}]*overscroll-behavior:\s*contain/);
  const panel = machine.slice(machine.indexOf('className="gear-panel"'));
  const cabinet = machine.slice(machine.indexOf('className="cabinet"'), machine.indexOf('className="gear-panel"'));
  assert.equal(panel.includes('className="rivet"'), false);
  assert.match(cabinet, /className="rivet"/);
});
