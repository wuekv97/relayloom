import { useId } from "react";
import { plannerOnly } from "./routes";

// Two ink separations. Paper is reserved for knockouts where parts overlap.
const black = "#272722",
  spot = "#ee4817",
  paper = "#f8f6ed";
type Plate = { hatch: string };
const series = (n: number) => Array.from({ length: n }, (_, i) => i);
function Screw({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} strokeWidth="1.3">
      <circle r="3.3" fill={paper} />
      <path d="M-2 2 2-2" />
    </g>
  );
}
function Mark() {
  return (
    <g stroke="none">
      <path
        fill={black}
        d="M0 0h19a10 10 0 0 1 4 19l7 7h-10L8 14h10a4 4 0 0 0 0-8H0ZM0 8h18a2 2 0 1 1 0 4H0Z"
      />
      <path fill={spot} d="M0 14h4l4 4v8H0Z" />
    </g>
  );
}
// Work in the top plane of the instrument. The wall is offset along its
// local vertical, leaving a separate seam and a band of engraved hatching.
function Casing({ w, h, hatch }: { w: number; h: number; hatch: string }) {
  return (
    <>
      <rect x="-4" y="23" width={w} height={h} rx="14" stroke="none" fill={hatch} />
      <rect x="-7" y="18" width={w} height={h} rx="13" fill={black} />
      <rect x="-6" y="15" width={w} height={h} rx="13" fill={paper} />
      <rect x="-6" y="15" width={w} height={h} rx="13" fill={hatch} />
      <rect x="-3" y="8" width={w} height={h} rx="13" fill={paper} />
      <rect width={w} height={h} rx="13" fill={paper} strokeWidth="2.8" />
    </>
  );
}
function Dial({ angle }: { angle: number }) {
  return (
    <g>
      {series(39).map((i) => (
        <path
          key={i * 7.5}
          transform={`translate(1 -2) rotate(${(i - 19) * 7.5})`}
          d={i % 2 ? "M0-60v5" : "M0-60v3"}
          strokeWidth={i % 2 ? 1.8 : 1}
        />
      ))}
      <circle r="46" fill={paper} strokeWidth="2.5" />
      <circle r="43" fill={black} />
      <path
        stroke={paper}
        strokeWidth="1.15"
        d={series(43)
          .map((i) => {
            const a = (i / 42) * Math.PI;
            const x = Math.cos(a) * 42,
              y = Math.sin(a) * 42;
            return `M${x},${y}l3,-13`;
          })
          .join("")}
      />
      <g transform="translate(3 -13)">
        <circle r="42" strokeWidth="2.5" fill={paper} />
        <circle r="38.5" strokeWidth="1.1" />
        <path transform={`rotate(${angle})`} d="M-3-42H3V-17H-3Z" fill={spot} stroke="none" />
      </g>
    </g>
  );
}

function Deck({ hatch }: Plate) {
  return (
    <g transform="matrix(.98 -.159 .535 .69 38 66)">
      <Casing w={348} h={214} hatch={hatch} />
      <g transform="translate(17 10) scale(.52)">
        <Mark />
      </g>
      <g fill={black} stroke="none" fontWeight="bold" fontSize="14">
        <text x="36" y="22">
          Relayloom
        </text>
        <text x="287" y="22">
          PS–08
        </text>
      </g>
      <path d="M135 12h100M135 19h100" strokeDasharray=".5 6" strokeWidth="3.3" />
      <rect x="17" y="33" width="189" height="103" rx="8" fill={black} />
      <rect x="22" y="38" width="179" height="93" rx="5" stroke={paper} strokeWidth="1.2" />
      <g stroke={paper}>
        <path d="M32 54h57m-57 53h159" strokeWidth="1.2" />
        <path d="M112 51h60" strokeDasharray="5 5" strokeLinecap="butt" strokeWidth="5" />
        <path d="M172 51h19" strokeDasharray="5 5" strokeLinecap="butt" strokeWidth="5" opacity=".3" />
        <path d="M33 118h16m5 0h10m94 0h10m5 0h16" strokeWidth="3" />
        <path
          d="M33 65h21v16H33v16h21 M83 65H62v16h21v16H62 M92 65h21v32H92Z M130 65h21v32h-21Z M159 65h21v32h-21Z"
          strokeWidth="4.4"
          strokeDasharray=".6 5"
        />
        <circle cx="121" cy="96" r="2" fill={paper} />
      </g>
      <g transform="translate(274 88)">
        <Dial angle={-8} />
        <path d="M-33 48h7m52 0h7m-3.5-3.5v7" />
      </g>
      <rect x="16" y="152" width="316" height="43" rx="6" fill={black} />
      {series(9).map((i) => (
        <g key={i * 34} transform={`translate(${19 + i * 34} 147)`}>
          <rect x="-2" y="7" width={i === 8 ? 39 : 31} height="39" rx="4" fill={paper} />
          <rect x="-2" y="7" width={i === 8 ? 39 : 31} height="39" rx="4" fill={hatch} />
          <rect width={i === 8 ? 39 : 31} height="39" rx="4" fill={i === 8 ? spot : paper} />
          {i === 8 ? (
            <path d="M16 12v15l12-7Z" fill={black} stroke="none" />
          ) : (
            <>
              <path d="M11 8h9" stroke={i < 6 ? spot : black} strokeWidth="3.5" />
              <text
                x="15.5"
                y="30"
                textAnchor="middle"
                fontSize="16"
                fontWeight="bold"
                stroke="none"
                fill={black}
              >
                {i + 1}
              </text>
            </>
          )}
        </g>
      ))}
      <Screw x={9} y={200} />
      <Screw x={339} y={200} />
    </g>
  );
}
function Wallet({ hatch }: Plate) {
  const cable = "M291 94 379 63C509 18 545 134 454 160L399 177";
  return (
    <>
      <path d={cable} strokeWidth="14" />
      <path d={cable} stroke={paper} strokeWidth="9" />
      <path d={cable} strokeWidth="1.3" transform="translate(0 3)" />
      <g transform="translate(403 175) rotate(-17)">
        <rect x="-93" y="-13" width="44" height="31" fill={hatch} />
        <rect x="-93" y="-16" width="44" height="28" fill={paper} />
        <path d="M-82-9h7v4h-7zM-82 2h7v4h-7z" fill={black} />
        <rect x="-18" y="-10" width="19" height="20" rx="3" fill={paper} />
        <path d="M-11-9V9M-6-9V9" />
        <rect x="-57" y="-20" width="41" height="43" rx="4" fill={black} />
        <rect x="-55" y="-22" width="41" height="37" rx="4" fill={paper} />
        <path d="M-43-15v23m5-23v23m5-23v23m5-23v23" strokeWidth="1.4" />
      </g>
      <g transform="matrix(.96 -.30 .48 .74 27 123)">
        <rect x="246" y="42" width="71" height="33" rx="4" fill={paper} />
        <rect x="303" y="48" width="24" height="20" rx="3" fill={paper} />
        <path d="M310 49v18m6-18v18m6-18v18M269 42v33m7-33v33" />
        <Casing w={262} h={112} hatch={hatch} />
        <path d="M59 1v110M64 1v110" />
        <circle cx="30" cy="57" r="18" fill={hatch} />
        <circle cx="30" cy="57" r="14" fill={paper} />
        <g transform="translate(21 49) scale(.65)">
          <Mark />
        </g>
        <rect x="74" y="15" width="112" height="82" rx="6" fill={black} />
        <rect x="78" y="19" width="104" height="74" rx="4" stroke={paper} strokeWidth="1" />
        <g stroke={paper}>
          <rect x="92" y="50" width="28" height="22" rx="3" strokeWidth="2.7" />
          <path d="M98 50v-7a8 8 0 0 1 16 0v7m-8 9v5M132 45h34m-34 10h25m-25 10h14" strokeWidth="3" />
        </g>
        {[0, 1].map((n) => (
          <g key={n * 40} transform={`translate(219 ${36 + 42 * n})`}>
            <circle r="16" fill={black} />
            <circle cx="2" cy="-5" r="16" fill={n ? spot : paper} />
            <path d={n ? "M-5-5l5 5 9-10" : "M-3-10 7 0m-10 0 10-10"} strokeWidth="3" />
          </g>
        ))}
        <Screw x={248} y={12} />
        <Screw x={248} y={100} />
      </g>
    </>
  );
}
function Vault({ hatch }: Plate) {
  return (
    <>
      <path d="M34 185 202 225 304 179 122 149Z" stroke="none" fill={hatch} />
      <g transform="matrix(1 .18 0 .99 33 37)">
        <path d="M0 0 48-37H223L175 0Z" fill={paper} />
        <path d="M175 0 223-37V118L175 155Z" fill={hatch} />
        <path d="M181-3v152m33-178v153" strokeWidth="1.2" />
        <rect width="175" height="155" rx="3" fill={paper} strokeWidth="3" />
        <rect x="9" y="9" width="157" height="137" rx="6" fill={hatch} />
        <rect x="13" y="13" width="151" height="130" rx="4" fill={paper} />
        {[28, 97].map((y) => (
          <g key={y} transform={`translate(4 ${y})`}>
            <rect width="18" height="31" rx="3" fill={paper} />
            <path d="M1 6h16M1 23h16M6 7v15" />
          </g>
        ))}
        <g transform="translate(89 78)">
          <circle r="54" fill={hatch} />
          <circle r="51" fill={paper} />
          <circle r="40" />
          {series(10).map((i) => (
            <circle key={i * 36} cy="-45.5" r="2" transform={`rotate(${i * 36})`} fill={black} />
          ))}
          <circle r="15" fill={hatch} />
          <g transform="translate(-9 6)">
            {[0, 120, 240].map((angle) => (
              <g key={angle} transform={`rotate(${angle})`}>
                <rect x="-5" y="-36" width="10" height="38" rx="5" fill={paper} />
                <circle cy="-34" r="6" fill={black} />
              </g>
            ))}
            <circle r="13" fill={spot} />
            <circle r="7" fill={paper} />
          </g>
        </g>
        <circle cx="151" cy="78" r="8" fill={paper} />
        <path d="M151 74v8" strokeWidth="3" />
      </g>
      <path strokeDasharray="4 5" d="M192 142 347 104" />
      <g transform="translate(274 122) rotate(-14)">
        <path d="M0 3h146v22H42v14H31V28H22v15H9V25H0Z" fill={hatch} />
        <path d="M0-3h146v22H42v14H31V22H22v15H9V19H0Z" fill={paper} strokeWidth="2.7" />
        <path d="M6 5h128M6 11h128" strokeWidth="1.3" />
        <path d="M114-16 146-38h54l17 18v58l-17 19h-54l-32-22Z" fill={black} />
        <path d="M115-23 147-45h54l17 18v58l-17 19h-54l-32-22Z" fill={spot} strokeWidth="2.6" />
        <path d="M122-19 149-39h49l14 15v52l-14 16h-49l-27-20Z" strokeWidth="1.3" />
        <ellipse cx="187" cy="3" rx="10" ry="17" fill={paper} />
        <path d="M133-11v27m7-32v37m7-41v46" />
      </g>
    </>
  );
}
function Timing() {
  return (
    <>
      <g transform="matrix(1.82 -.20 .3 1.53 132 131)">
        <Dial angle={38} />
        <path d="M-46-50A68 68 0 0 1 43-53" stroke={spot} strokeWidth="2.2" />
        <path d="M38-61 46-50 33-52Z" fill={spot} stroke="none" />
        <path d="M-33 48h7m52 0h7m-3.5-3.5v7" />
      </g>
      <path
        d="M260 86h35V51h26v35h79V51h26v35h66M260 172h67v-35h26v35h79v-35h26v35h34"
        strokeWidth="3"
      />
      <path d="M295 33v160m105-160v160M327 38v168m105-168v168" strokeDasharray="4 5" strokeWidth="1.3" />
      <path
        d="M295 102v12h32m-10-7 10 7-10 7M400 102v12h32m-10-7 10 7-10 7"
        strokeWidth="3.2"
        stroke={spot}
      />
      <path d="M328.5 138.5h23v32h-23zm105 0h23v32h-23z" stroke="none" fill={spot} />
      <path d="M260 191h234m-9-5 9 5-9 5m-159 13h107m-98-5-9 5 9 5m89-10 9 5-9 5" strokeWidth="1.5" />
    </>
  );
}
function Permission({ hatch }: Plate) {
  return (
    <>
      <g transform="matrix(.96 -.17 .43 .87 39 61)">
        <path d="M-7 12H168l34 34V193H-7Z" fill={hatch} />
        <path d="M-4 6H172l34 34V187H-4Z" fill={paper} />
        <path d="M0 0H176l34 34V181H0Z" fill={paper} strokeWidth="2.7" />
        <path d="M176 0v34h34" fill={hatch} />
        <g transform="translate(18 15) scale(.86)">
          <Mark />
        </g>
        <path d="M57 23h88M57 32h53" strokeWidth="4" />
        <path
          d="M18 53h171m-171 9h146m-146 9h160m-160 9h95m-95 19h171m-171 9h158m-158 9h79"
          strokeWidth="1.3"
        />
        <path d="M18 160h110" strokeDasharray="3 4" />
        <path
          d="M21 151c65-16 27-43 20 1-3 23 32-35 28-17-1 7-13 30 3 14s9-4 14-1 15-6 28-5"
          strokeWidth="3.1"
        />
        <circle cx="165" cy="144" r="23" strokeWidth="3" />
        <circle cx="165" cy="144" r="18" strokeDasharray="2 3" />
        <path d="M155 144l7 7 13-15" strokeWidth="3" />
      </g>
      <path d="M263 81 387 82" strokeDasharray="5 5" />
      <g transform="matrix(.97 -.19 .38 .83 304 90)">
        <Casing w={164} h={102} hatch={hatch} />
        <rect x="16" y="19" rx="30" width="132" height="64" fill={black} />
        <circle cx="117" cy="51" r="16" stroke={paper} strokeWidth="3" />
        <circle cx="48" cy="51" r="29" fill={hatch} stroke={paper} />
        <circle cx="52" cy="43" r="29" fill={paper} strokeWidth="2.7" />
        <circle cx="52" cy="43" r="24" />
        <path d="M39 30l26 26m0-26L39 56" stroke={spot} strokeWidth="7" />
        <Screw x={12} y={11} />
        <Screw x={152} y={90} />
      </g>
    </>
  );
}
function Calendar({ hatch }: Plate) {
  return (
    <>
      <g transform="matrix(.96 -.14 .36 .86 46 53)">
        <Casing w={256} h={184} hatch={hatch} />
        <path d="M2 36h252" strokeWidth="3" />
        {series(7).map((i) => (
          <g key={i * 32} transform={`translate(${32 + i * 32} 9)`}>
            <circle r="6" fill={black} />
            <path d="M0 0v-19a4 4 0 0 0-8 0v7" strokeWidth="6" />
            <path d="M0 0v-19a4 4 0 0 0-8 0v7" stroke={paper} strokeWidth="2" />
          </g>
        ))}
        <g transform="translate(16 48)">
          {series(35).map((i) => (
            <rect
              key={i * 32}
              x={(i % 7) * 32}
              y={Math.floor(i / 7) * 25}
              width="27"
              height="20"
              rx="3"
              fill={i % 7 === 2 ? spot : i < 2 || i > 32 ? hatch : paper}
            />
          ))}
        </g>
      </g>
      <g transform="matrix(.97 -.15 .18 .95 313 68)">
        <path d="M-5 10H114l33 33v112H-5Z" fill={hatch} />
        <path d="M0 0H115l32 32v115H0Z" fill={paper} strokeWidth="2.7" />
        <path d="M115 0v32h32" fill={hatch} />
        <path d="M16 48h114M16 61h114M16 74h114M16 87h114" strokeWidth="1.3" />
        <path d="M39 41v53m46-53v53" strokeWidth="1.2" />
        <text x="15" y="31" fontSize="21" fontWeight="bold" fill={black} stroke="none">
          CSV
        </text>
        <circle cx="92" cy="117" r="20" fill={spot} />
        <path d="M92 106v22m-9-9 9 9 9-9" strokeWidth="3" />
      </g>
    </>
  );
}
const drawings = [Deck, Wallet, Vault, Timing, plannerOnly ? Calendar : Permission];
export function ManualDiagram({ topic }: { topic: number }) {
  const Device = drawings[topic] ?? Deck;
  const id = useId();
  return (
    <svg
      className="manual-diagram"
      aria-hidden="true"
      viewBox="0 0 528 240"
      width="100%"
      fill="none"
      stroke={black}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fontFamily="Arial, sans-serif"
    >
      <defs>
        <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M-1 1 1-1M0 4 4 0M3 5 5 3" stroke={black} strokeWidth=".95" />
        </pattern>
      </defs>
      <Device hatch={`url(#${id})`} />
    </svg>
  );
}
