// Each row is a five-bit mask. Keeping the dots on one path avoids a DOM
// node per emitter and keeps the readout sharp at any container size.
const digits: Record<string, number[]> = {
  "0": [14, 17, 17, 17, 17, 17, 17, 17, 14],
  "1": [4, 12, 20, 4, 4, 4, 4, 4, 31],
  "2": [14, 17, 1, 1, 2, 4, 8, 16, 31],
  "3": [30, 1, 1, 1, 14, 1, 1, 1, 30],
  "4": [2, 6, 6, 10, 10, 18, 31, 2, 2],
  "5": [31, 16, 16, 16, 30, 1, 1, 1, 30],
  "6": [14, 16, 16, 16, 30, 17, 17, 17, 14],
  "7": [31, 1, 1, 2, 2, 4, 4, 8, 8],
  "8": [14, 17, 17, 17, 14, 17, 17, 17, 14],
  "9": [14, 17, 17, 17, 15, 1, 1, 1, 14],
  ".": [0, 0, 0, 0, 0, 0, 0, 3, 3],
  ",": [0, 0, 0, 0, 0, 0, 0, 1, 1, 2],
  "-": [0, 0, 0, 0, 31],
};
export function DisplayNumber({ value, className }: { value: string; className?: string }) {
  let path = "";
  let x = 0;
  for (const char of value) {
    const width = char === "." || char === "," ? 2 : 5;
    digits[char]?.forEach((row, y) => {
      for (let bit = width - 1; bit >= 0; bit--) {
        if (row & (1 << bit)) {
          path += `M${(x + width - 1 - bit) * 10 + 5} ${y * 10 + 1}a4 4 0 1 1 0 8a4 4 0 1 1 0-8z`;
        }
      }
    });
    x += width + 1;
  }
  return (
    <svg
      className={className}
      aria-hidden="true"
      viewBox={`0 0 ${Math.max(1, x - 1) * 10} 100`}
      fill="currentColor"
    >
      <path d={path} />
    </svg>
  );
}
