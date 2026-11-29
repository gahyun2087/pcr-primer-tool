/**
 * Sequence Validation, Reverse Complement, Binding Coordinate Mapping,
 * Amplicon Extraction, and Secondary Structure Schematic Visualizer.
 * Separated explicitly from Primer3 thermodynamic calculations.
 */

const COMPLEMENT_MAP = {
  A: "T", T: "A", G: "C", C: "G",
  R: "Y", Y: "R", S: "S", W: "W",
  K: "M", M: "K", B: "V", V: "B",
  D: "H", H: "D", N: "N"
};

/**
 * Strips FASTA headers (>...), whitespace, and digits; returns uppercase DNA string.
 */
export function cleanSequence(rawInput) {
  if (!rawInput || typeof rawInput !== "string") return "";
  const lines = rawInput.split(/\r?\n/);
  const seqLines = lines.filter((line) => !line.trim().startsWith(">"));
  return seqLines.join("").replace(/[\s0-9]/g, "").toUpperCase();
}

/**
 * Validates DNA sequence characters and length bounds.
 */
export function validateDnaSequence(seq, { label = "DNA 서열", minLen = 10, maxLen = 50000, allowAmbiguous = false } = {}) {
  if (!seq || seq.length === 0) {
    return { valid: false, error: `${label}이(가) 비어 있습니다.` };
  }
  if (seq.length < minLen) {
    return { valid: false, error: `${label} 길이가 너무 짧습니다 (${seq.length} nt). 최소 ${minLen} nt 이상 입력해주세요.` };
  }
  if (seq.length > maxLen) {
    return { valid: false, error: `${label} 길이가 허용 한도(${maxLen.toLocaleString()} nt)를 초과했습니다.` };
  }

  const invalidMatch = seq.match(/[^ACGTRYSWKMBDHVN]/);
  if (invalidMatch) {
    return {
      valid: false,
      error: `${label}에 허용되지 않는 문자('${invalidMatch[0]}')가 포함되어 있습니다. 표준 염기(A, T, G, C)만 입력해주세요.`
    };
  }

  const ambiguousMatch = seq.match(/[RYSWKMBDHVN]/g);
  if (ambiguousMatch && !allowAmbiguous) {
    const uniqueAmb = [...new Set(ambiguousMatch)].join(", ");
    return {
      valid: false,
      error: `${label}에 축퇴 염기(${uniqueAmb})가 포함되어 있습니다. 정확한 열역학 분석을 위해 A, T, G, C 염기만 입력해주세요.`
    };
  }

  return { valid: true, error: null, hasAmbiguous: Boolean(ambiguousMatch) };
}

/**
 * Computes 5' -> 3' Reverse Complement of a DNA sequence.
 */
export function reverseComplement(seq) {
  let out = "";
  for (let i = seq.length - 1; i >= 0; i--) {
    const ch = seq[i];
    out += COMPLEMENT_MAP[ch] || "N";
  }
  return out;
}

/**
 * Calculates GC content percentage (0-100).
 */
export function calcGcPercent(seq) {
  if (!seq || seq.length === 0) return 0;
  let gc = 0;
  for (let i = 0; i < seq.length; i++) {
    if (seq[i] === "G" || seq[i] === "C") gc++;
  }
  return (gc / seq.length) * 100;
}

/**
 * Counts G/C bases in the 3'-terminal 5 nucleotides (GC Clamp).
 */
export function calcGcClamp(seq) {
  const tail = seq.slice(-5);
  let count = 0;
  for (const ch of tail) {
    if (ch === "G" || ch === "C") count++;
  }
  return { tail, count };
}

/**
 * Detects homopolymer runs of length >= minRun (e.g., GGGG, AAAA).
 */
export function findHomopolymers(seq, minRun = 4) {
  const runs = [];
  let i = 0;
  while (i < seq.length) {
    let j = i + 1;
    while (j < seq.length && seq[j] === seq[i]) j++;
    const runLen = j - i;
    if (runLen >= minRun) {
      runs.push({ base: seq[i], start1: i + 1, length: runLen, motif: seq.slice(i, j) });
    }
    i = j;
  }
  return runs;
}

/**
 * Finds exact and approximate (mismatch) binding coordinates on Target DNA (1-based).
 * - For Forward Primer: searches sense strand (5' -> 3') directly.
 * - For Reverse Primer: searches sense strand (5' -> 3') for reverseComplement(primerSeq).
 * Also checks wrong-orientation binding to help users catch reversed inputs.
 */
export function findBindingSites(template, primerSeq, isReverse = false, maxMismatches = 3) {
  const querySense = isReverse ? reverseComplement(primerSeq) : primerSeq;
  const wrongOrientSense = isReverse ? primerSeq : reverseComplement(primerSeq);
  const L = querySense.length;

  const exactMatches = [];
  let idx = template.indexOf(querySense, 0);
  while (idx !== -1) {
    exactMatches.push({
      start1: idx + 1,
      end1: idx + L,
      mismatches: 0,
      mismatchDetails: [],
      has3PrimeMismatch: false,
      matchedTemplateSlice: template.slice(idx, idx + L)
    });
    idx = template.indexOf(querySense, idx + 1);
  }

  if (exactMatches.length > 0) {
    return {
      querySense,
      exactMatches,
      approxMatches: [],
      wrongOrientationFound: false
    };
  }

  // Approximate scan (up to maxMismatches)
  const approxMatches = [];
  for (let i = 0; i <= template.length - L; i++) {
    let mm = 0;
    const details = [];
    for (let j = 0; j < L; j++) {
      if (template[i + j] !== querySense[j]) {
        mm++;
        if (mm > maxMismatches) break;
        // Primer 5'->3' position (1-based)
        const primerPos5to3 = isReverse ? L - j : j + 1;
        const distFrom3Prime = L - primerPos5to3; // 0 means 3'-terminal base
        details.push({
          primerPos5to3,
          distFrom3Prime,
          primerBase: primerSeq[primerPos5to3 - 1],
          templateSenseBase: template[i + j]
        });
      }
    }
    if (mm <= maxMismatches) {
      approxMatches.push({
        start1: i + 1,
        end1: i + L,
        mismatches: mm,
        mismatchDetails: details,
        has3PrimeMismatch: details.some((d) => d.distFrom3Prime < 5),
        matchedTemplateSlice: template.slice(i, i + L)
      });
    }
  }

  approxMatches.sort((a, b) => a.mismatches - b.mismatches);

  const wrongOrientationFound = template.includes(wrongOrientSense);

  return {
    querySense,
    exactMatches: [],
    approxMatches: approxMatches.slice(0, 3),
    wrongOrientationFound
  };
}

function isComplement(b1, b2) {
  return (
    (b1 === "A" && b2 === "T") ||
    (b1 === "T" && b2 === "A") ||
    (b1 === "G" && b2 === "C") ||
    (b1 === "C" && b2 === "G")
  );
}

/**
 * Generates an ASCII base-pairing alignment schematic for Dimer (Self or Cross).
 * Note: Thermodynamic Tm/scores come from Primer3; this schematic visualizes maximum base overlap.
 */
export function buildDimerSchematic(seqA, seqB, labelA = "Primer A", labelB = "Primer B") {
  const revB = seqB.split("").reverse().join(""); // 3' -> 5'
  const lenA = seqA.length;
  const lenB = revB.length;

  let bestScore = -1;
  let bestShift = 0;
  let bestMatches = 0;

  // Shift revB relative to seqA: shift in [-(lenB - 1), lenA - 1]
  for (let shift = -(lenB - 1); shift <= lenA - 1; shift++) {
    let matches = 0;
    let threePrimeBonus = 0;
    for (let j = 0; j < lenB; j++) {
      const i = shift + j;
      if (i >= 0 && i < lenA) {
        if (isComplement(seqA[i], revB[j])) {
          matches++;
          // Check if near 3' end of seqA (i >= lenA - 3) or 3' end of revB (j <= 2)
          if (i >= lenA - 3 || j <= 2) threePrimeBonus += 0.5;
        }
      }
    }
    const score = matches + threePrimeBonus;
    if (score > bestScore) {
      bestScore = score;
      bestShift = shift;
      bestMatches = matches;
    }
  }

  const minPos = Math.min(0, bestShift);
  const maxPos = Math.max(lenA, bestShift + lenB);
  const width = maxPos - minPos;

  let topLine = "";
  let midLine = "";
  let botLine = "";

  for (let p = minPos; p < maxPos; p++) {
    const idxA = p;
    const idxB = p - bestShift;
    const chA = idxA >= 0 && idxA < lenA ? seqA[idxA] : " ";
    const chB = idxB >= 0 && idxB < lenB ? revB[idxB] : " ";
    topLine += chA;
    botLine += chB;
    if (chA !== " " && chB !== " " && isComplement(chA, chB)) {
      midLine += "|";
    } else {
      midLine += " ";
    }
  }

  return {
    matchedPairs: bestMatches,
    diagram: [
      `${labelA.padEnd(10)} 5'-${topLine}-3'`,
      `${"".padEnd(10)}    ${midLine}`,
      `${labelB.padEnd(10)} 3'-${botLine}-5'`
    ].join("\n")
  };
}

/**
 * Generates an ASCII stem-loop schematic for Hairpin self-folding.
 */
export function buildHairpinSchematic(seq) {
  const L = seq.length;
  let bestStem = 0;
  let bestFold = Math.floor(L / 2);

  // Test fold points with minimum 3-nt hairpin loop
  for (let fold = 4; fold <= L - 4; fold++) {
    let stem = 0;
    let offset = 0;
    while (fold - 2 - offset >= 0 && fold + 1 + offset < L) {
      const leftBase = seq[fold - 2 - offset];
      const rightBase = seq[fold + 1 + offset];
      if (isComplement(leftBase, rightBase)) {
        stem++;
        offset++;
      } else {
        break;
      }
    }
    if (stem > bestStem) {
      bestStem = stem;
      bestFold = fold;
    }
  }

  if (bestStem < 2) {
    return {
      stemLength: bestStem,
      diagram: `5'-${seq}-3'\n(유의미한 상보적 스템-루프 접힘 구조가 탐지되지 않음)`
    };
  }

  const upper = seq.slice(0, bestFold);
  const lower = seq.slice(bestFold).split("").reverse().join("");
  const padLen = Math.max(0, lower.length - upper.length);
  const paddedUpper = " ".repeat(padLen) + upper;
  const paddedLower = " ".repeat(Math.max(0, upper.length - lower.length)) + lower;

  let bonds = "";
  for (let i = 0; i < paddedUpper.length; i++) {
    if (
      paddedUpper[i] !== " " &&
      paddedLower[i] !== " " &&
      isComplement(paddedUpper[i], paddedLower[i])
    ) {
      bonds += "|";
    } else {
      bonds += " ";
    }
  }

  return {
    stemLength: bestStem,
    diagram: [
      `5'-${paddedUpper}\`,
      `   ${bonds} ) Loop`,
      `3'-${paddedLower}/`
    ].join("\n")
  };
}

/**
 * Builds a readable amplicon alignment view showing Forward & Reverse primer binding on Target DNA.
 */
export function buildAmpliconMap(template, fwdStart1, fwdEnd1, revStart1, revEnd1) {
  const f0 = fwdStart1 - 1;
  const f1 = fwdEnd1;
  const r0 = revStart1 - 1;
  const r1 = revEnd1;

  const prefix = template.slice(Math.max(0, f0 - 15), f0);
  const fwdSeq = template.slice(f0, f1);
  const middle = template.slice(f1, r0);
  const revSenseSeq = template.slice(r0, r1);
  const suffix = template.slice(r1, Math.min(template.length, r1 + 15));

  const markerLine =
    " ".repeat(prefix.length) +
    ">".repeat(fwdSeq.length) +
    ".".repeat(middle.length) +
    "<".repeat(revSenseSeq.length);

  const seqLine = `${prefix}${fwdSeq}${middle}${revSenseSeq}${suffix}`;

  return {
    ampliconSequence: template.slice(f0, r1),
    ampliconLength: r1 - f0,
    visualMap: [
      `Target (5'->3') [${Math.max(1, f0 - 14)}..${Math.min(template.length, r1 + 15)}]:`,
      seqLine,
      markerLine,
      `Legend: >>> Forward Primer (${fwdStart1}..${fwdEnd1}) | ... Insert (${middle.length} bp) | <<< Reverse Binding (${revStart1}..${revEnd1})`
    ].join("\n")
  };
}
