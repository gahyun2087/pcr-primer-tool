/**
 * Feature 2: New PCR Primer Candidate Design
 * Uses authentic Primer3 WASM (PRIMER_TASK=generic) to pick and rank primer pairs.
 */

import { cleanSequence, validateDnaSequence, buildAmpliconMap } from "./seq-utils.js";
import { runPrimer3 } from "./primer3-engine.js";

export const DEFAULT_DESIGN_PARAMS = {
  minSize: 18,
  optSize: 20,
  maxSize: 25,
  minGc: 40.0,
  optGc: 50.0,
  maxGc: 60.0,
  minTm: 57.0,
  optTm: 60.0,
  maxTm: 63.0,
  maxTmDiff: 3.0,
  minProduct: 80,
  maxProduct: 250,
  numReturn: 5,
  targetRegion: "",
  excludedRegion: ""
};

export async function designNewPrimers(rawOptions) {
  const opts = { ...DEFAULT_DESIGN_PARAMS, ...rawOptions };
  const targetSeq = cleanSequence(opts.targetRaw || opts.targetSequence || "");

  const val = validateDnaSequence(targetSeq, {
    label: "Target DNA 서열",
    minLen: 40,
    maxLen: 50000
  });
  if (!val.valid) throw new Error(val.error);

  const minSize = Number(opts.minSize) || 18;
  const optSize = Number(opts.optSize) || 20;
  const maxSize = Number(opts.maxSize) || 25;
  if (minSize > optSize || optSize > maxSize) {
    throw new Error("프라이머 길이 범위가 올바르지 않습니다 (Min ≤ Opt ≤ Max 이어야 합니다).");
  }

  const minGc = Number(opts.minGc) || 40.0;
  const optGc = Number(opts.optGc) || 50.0;
  const maxGc = Number(opts.maxGc) || 60.0;
  if (minGc > maxGc) {
    throw new Error("GC% 범위가 올바르지 않습니다 (Min ≤ Max 이어야 합니다).");
  }

  const minTm = Number(opts.minTm) || 57.0;
  const optTm = Number(opts.optTm) || 60.0;
  const maxTm = Number(opts.maxTm) || 63.0;
  if (minTm > optTm || optTm > maxTm) {
    throw new Error("Tm 범위가 올바르지 않습니다 (Min ≤ Opt ≤ Max 이어야 합니다).");
  }

  const minProduct = Number(opts.minProduct) || 80;
  const maxProduct = Number(opts.maxProduct) || 250;
  if (minProduct > maxProduct) {
    throw new Error("PCR Product Size 범위가 올바르지 않습니다 (Min ≤ Max 이어야 합니다).");
  }
  if (minProduct > targetSeq.length) {
    throw new Error(`최소 PCR 산물 길이(${minProduct} bp)가 입력된 Target DNA 길이(${targetSeq.length} nt)보다 큽니다.`);
  }

  const numReturn = Math.min(20, Math.max(1, parseInt(opts.numReturn, 10) || 5));

  const p3Params = {
    SEQUENCE_ID: opts.sequenceId || "primer3_design_job",
    SEQUENCE_TEMPLATE: targetSeq,
    PRIMER_TASK: "generic",
    PRIMER_PICK_LEFT_PRIMER: 1,
    PRIMER_PICK_RIGHT_PRIMER: 1,
    PRIMER_MIN_SIZE: minSize,
    PRIMER_OPT_SIZE: optSize,
    PRIMER_MAX_SIZE: maxSize,
    PRIMER_MIN_GC: minGc,
    PRIMER_OPT_GC_PERCENT: optGc,
    PRIMER_MAX_GC: maxGc,
    PRIMER_MIN_TM: minTm,
    PRIMER_OPT_TM: optTm,
    PRIMER_MAX_TM: maxTm,
    PRIMER_PAIR_MAX_DIFF_TM: Number(opts.maxTmDiff) || 3.0,
    PRIMER_PRODUCT_SIZE_RANGE: `${minProduct}-${maxProduct}`,
    PRIMER_NUM_RETURN: numReturn
  };

  if (opts.targetRegion && /^\d+,\d+$/.test(opts.targetRegion.trim())) {
    p3Params.SEQUENCE_TARGET = opts.targetRegion.trim();
  }
  if (opts.excludedRegion && /^\d+,\d+$/.test(opts.excludedRegion.trim())) {
    p3Params.SEQUENCE_EXCLUDED_REGION = opts.excludedRegion.trim();
  }

  const p3Result = await runPrimer3(p3Params);

  const enrichedPairs = p3Result.pairs.map((pair) => {
    const deltaTm =
      pair.left.tm !== null && pair.right.tm !== null
        ? Math.abs(pair.left.tm - pair.right.tm)
        : null;

    const mapObj =
      pair.left.start1 && pair.left.end1 && pair.right.start1 && pair.right.end1
        ? buildAmpliconMap(
            targetSeq,
            pair.left.start1,
            pair.left.end1,
            pair.right.start1,
            pair.right.end1
          )
        : null;

    return {
      ...pair,
      deltaTm,
      ampliconMap: mapObj
    };
  });

  return {
    targetSequence: targetSeq,
    targetLength: targetSeq.length,
    appliedParams: p3Params,
    candidates: enrichedPairs,
    explain: {
      left: p3Result.parsed.PRIMER_LEFT_EXPLAIN || "",
      right: p3Result.parsed.PRIMER_RIGHT_EXPLAIN || "",
      pair: p3Result.parsed.PRIMER_PAIR_EXPLAIN || "",
      error: p3Result.parsed.PRIMER_ERROR || "",
      warning: p3Result.parsed.PRIMER_WARNING || ""
    },
    engineMeta: p3Result.engineMeta,
    rawStdout: p3Result.rawStdout
  };
}
