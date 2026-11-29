/**
 * Boulder-IO Formatter & Parser for Primer3 (primer3_core v2.5.0)
 * Converts JavaScript parameter objects into Primer3 Boulder-IO format
 * and parses primer3_core stdout key=value records into structured objects.
 */

export function formatBoulderInput(params) {
  const lines = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      lines.push(`${key}=${value}`);
    }
  }
  lines.push("=");
  return lines.join("\n") + "\n";
}

export function parseBoulderOutput(stdoutText) {
  const record = {};
  if (!stdoutText) return record;

  const lines = stdoutText.split(/\r?\n/);
  for (const line of lines) {
    if (!line || line === "=") continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx > 0) {
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();
      record[key] = val;
    }
  }
  return record;
}

function numOrNull(val) {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function parseCoordPair(coordStr) {
  if (!coordStr || !coordStr.includes(",")) return null;
  const [posStr, lenStr] = coordStr.split(",");
  const pos0 = parseInt(posStr, 10);
  const length = parseInt(lenStr, 10);
  if (!Number.isFinite(pos0) || !Number.isFinite(length)) return null;
  return { pos0, length };
}

/**
 * Extracts ranked primer pairs from parsed Primer3 Boulder-IO output.
 * Coordinate convention in Primer3:
 * - PRIMER_LEFT_i = start0,length -> 1-based [start0 + 1, start0 + length]
 * - PRIMER_RIGHT_i = right5Prime0,length -> 1-based [right5Prime0 - length + 2, right5Prime0 + 1]
 */
export function extractPrimerPairs(parsed) {
  const pairs = [];
  let i = 0;

  while (
    parsed[`PRIMER_LEFT_${i}_SEQUENCE`] !== undefined ||
    parsed[`PRIMER_RIGHT_${i}_SEQUENCE`] !== undefined
  ) {
    const leftSeq = parsed[`PRIMER_LEFT_${i}_SEQUENCE`] || "";
    const rightSeq = parsed[`PRIMER_RIGHT_${i}_SEQUENCE`] || "";
    const leftCoord = parseCoordPair(parsed[`PRIMER_LEFT_${i}`]);
    const rightCoord = parseCoordPair(parsed[`PRIMER_RIGHT_${i}`]);

    const leftStart1 = leftCoord ? leftCoord.pos0 + 1 : null;
    const leftEnd1 = leftCoord ? leftCoord.pos0 + leftCoord.length : null;

    const rightEnd1 = rightCoord ? rightCoord.pos0 + 1 : null;
    const rightStart1 = rightCoord ? rightCoord.pos0 - rightCoord.length + 2 : null;

    const pair = {
      rank: i + 1,
      pairPenalty: numOrNull(parsed[`PRIMER_PAIR_${i}_PENALTY`]),
      productSize: numOrNull(parsed[`PRIMER_PAIR_${i}_PRODUCT_SIZE`]),
      productTm: numOrNull(parsed[`PRIMER_PAIR_${i}_PRODUCT_TM`]),
      complAnyTh: numOrNull(
        parsed[`PRIMER_PAIR_${i}_COMPL_ANY_TH`] ?? parsed[`PRIMER_PAIR_${i}_COMPL_ANY`]
      ),
      complEndTh: numOrNull(
        parsed[`PRIMER_PAIR_${i}_COMPL_END_TH`] ?? parsed[`PRIMER_PAIR_${i}_COMPL_END`]
      ),
      left: {
        sequence: leftSeq,
        length: leftCoord ? leftCoord.length : leftSeq.length,
        pos0: leftCoord ? leftCoord.pos0 : null,
        start1: leftStart1,
        end1: leftEnd1,
        tm: numOrNull(parsed[`PRIMER_LEFT_${i}_TM`]),
        gcPercent: numOrNull(parsed[`PRIMER_LEFT_${i}_GC_PERCENT`]),
        hairpinTh: numOrNull(parsed[`PRIMER_LEFT_${i}_HAIRPIN_TH`]),
        selfAnyTh: numOrNull(
          parsed[`PRIMER_LEFT_${i}_SELF_ANY_TH`] ?? parsed[`PRIMER_LEFT_${i}_SELF_ANY`]
        ),
        selfEndTh: numOrNull(
          parsed[`PRIMER_LEFT_${i}_SELF_END_TH`] ?? parsed[`PRIMER_LEFT_${i}_SELF_END`]
        ),
        endStability: numOrNull(parsed[`PRIMER_LEFT_${i}_END_STABILITY`]),
        penalty: numOrNull(parsed[`PRIMER_LEFT_${i}_PENALTY`])
      },
      right: {
        sequence: rightSeq,
        length: rightCoord ? rightCoord.length : rightSeq.length,
        pos0: rightCoord ? rightCoord.pos0 : null,
        start1: rightStart1,
        end1: rightEnd1,
        tm: numOrNull(parsed[`PRIMER_RIGHT_${i}_TM`]),
        gcPercent: numOrNull(parsed[`PRIMER_RIGHT_${i}_GC_PERCENT`]),
        hairpinTh: numOrNull(parsed[`PRIMER_RIGHT_${i}_HAIRPIN_TH`]),
        selfAnyTh: numOrNull(
          parsed[`PRIMER_RIGHT_${i}_SELF_ANY_TH`] ?? parsed[`PRIMER_RIGHT_${i}_SELF_ANY`]
        ),
        selfEndTh: numOrNull(
          parsed[`PRIMER_RIGHT_${i}_SELF_END_TH`] ?? parsed[`PRIMER_RIGHT_${i}_SELF_END`]
        ),
        endStability: numOrNull(parsed[`PRIMER_RIGHT_${i}_END_STABILITY`]),
        penalty: numOrNull(parsed[`PRIMER_RIGHT_${i}_PENALTY`])
      }
    };

    pairs.push(pair);
    i += 1;
  }

  return pairs;
}
