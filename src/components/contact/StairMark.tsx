/**
 * Mark C at 16 px inside a button, the working sign of the drafter and the Agenda Builder. At rest it is the mark as
 * it ships; `climbing` loops the climb (each cell fades back to its hairline slot, then the four ink cells rise up the
 * stair and the emerald lands: 600 ms, then a 300 ms hold), and on a fine pointer a hover plays the climb once
 * (contact.css). Reduced motion keeps it still. `dark` is the cut for an ink button, `light` for a white one.
 * Decorative: the button's label names it.
 */
import { useEffect, useRef } from 'react';
import { pauseWhileUnseen } from '../../scripts/pause-unseen';

interface Props {
  tone: 'dark' | 'light';
  climbing?: boolean;
}

/** The five lit cells in climbing order: the four ink cells from the bottom left, then the emerald. */
const LIT = [
  [0, 12],
  [6, 12],
  [6, 6],
  [12, 6],
  [12, 0],
] as const;
/** The four cells that stay empty, drawn as hairline slots. */
const OFF = [
  [0, 0],
  [6, 0],
  [0, 6],
  [12, 12],
] as const;

export default function StairMark({ tone, climbing = false }: Props) {
  const mark = useRef<SVGSVGElement>(null);
  useEffect(() => pauseWhileUnseen(mark.current), []);
  return (
    <svg
      ref={mark}
      className={`stair-mark stair-mark--${tone}${climbing ? ' is-climbing' : ''}`}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      {[...OFF, ...LIT].map(([x, y]) => (
        <rect key={`slot-${x}-${y}`} className="stair-mark__slot" x={x + 0.5} y={y + 0.5} width="3" height="3" />
      ))}
      {LIT.map(([x, y], i) => (
        <rect
          key={`cell-${x}-${y}`}
          className={`stair-mark__cell stair-mark__cell--${i + 1}`}
          x={x}
          y={y}
          width="4"
          height="4"
        />
      ))}
    </svg>
  );
}
