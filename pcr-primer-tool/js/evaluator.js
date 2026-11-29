/**
 * Feature 3: Published Literature Primer Benchmark Evaluation
 * Evaluates Primer3 design concordance blindly against experimentally validated
 * primer pairs reported in peer-reviewed publications.
 *
 * Metrics:
 * - Top-1 Inclusion Rate
 * - Top-5 Inclusion Rate
 * - Top-10 Inclusion Rate
 */

import { cleanSequence, validateDnaSequence } from "./seq-utils.js";
import { designNewPrimers } from "./designer.js";

const CUSTOM_STORAGE_KEY = "pcr_primer_tool_custom_benchmarks_v1";

export async function loadAllBenchmarks() {
  const res = await fetch("./data/benchmark_primers.json", { cache: "no-store" });
  if (!res.ok) {
    throw new Error("기본 논문 벤치마크 데이터셋(data/benchmark_primers.json)을 불러오지 못했습니다.");
  }
  const builtIn = await res.json();
  const custom = getCustomBenchmarks();
  return [...builtIn, ...custom];
}

export function getCustomBenchmarks() {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addCustomBenchmark(entry) {
  const targetSeq = cleanSequence(entry.targetSequence);
  const fwdSeq = cleanSequence(entry.forwardPrimer);
  const revSeq = cleanSequence(entry.reversePrimer);

  const tVal = validateDnaSequence(targetSeq, { label: "Target DNA 서열", minLen: 40 });
  if (!tVal.valid) throw new Error(tVal.error);

  const fVal = validateDnaSequence(fwdSeq, { label: "논문 Forward Primer", minLen: 12, maxLen: 45 });
  if (!fVal.valid) throw new Error(fVal.error);

  const rVal = validateDnaSequence(revSeq, { label: "논문 Reverse Primer", minLen: 12, maxLen: 45 });
  if (!rVal.valid) throw new Error(rVal.error);

  const newEntry = {
    id: `custom-${Date.now()}`,
    isCustom: true,
    title: (entry.title || "사용자 추가 논문 검증 데이터").trim(),
    citation: (entry.citation || "사용자 직접 입력 논문 출처").trim(),
    doi: (entry.doi || "-").trim(),
    accession: (entry.accession || "User Sequence").trim(),
    assayType: (entry.assayType || "PCR").trim(),
    targetSequence: targetSeq,
    forwardPrimer: fwdSeq,
    reversePrimer: revSeq,
    expectedProductSize: Number(entry.expectedProductSize) || null,
    designParams: {
      minSize: Math.min(18, fwdSeq.length, revSeq.length),
      optSize: Math.round((fwdSeq.length + revSeq.length) / 2),
      maxSize: Math.max(26, fwdSeq.length, revSeq.length),
      minGc: 30.0,
      optGc: 50.0,
      maxGc: 70.0,
      minTm: 52.0,
      optTm: 60.0,
      maxTm: 68.0,
      maxTmDiff: 5.0,
      minProduct: Math.max(50, (Number(entry.expectedProductSize) || 100) - 40),
      maxProduct: Math.min(targetSeq.length, (Number(entry.expectedProductSize) || 150) + 40)
    }
  };

  const existing = getCustomBenchmarks();
  existing.push(newEntry);
  localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(existing));
  return newEntry;
}

export function deleteCustomBenchmark(id) {
  const filtered = getCustomBenchmarks().filter((item) => item.id !== id);
  localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(filtered));
}

/**
 * Evaluates a single benchmark item blindly (primer sequences are NOT passed to Primer3).
 */
export async function evaluateSingleBenchmark(benchmark) {
  const refFwd = cleanSequence(benchmark.forwardPrimer);
  const refRev = cleanSequence(benchmark.reversePrimer);

  // Blind call to Feature 2: only targetSequence and general numeric bounds are provided
  const designRes = await designNewPrimers({
    sequenceId: `eval_${benchmark.id}`,
    targetSequence: benchmark.targetSequence,
    ...(benchmark.designParams || {}),
    numReturn: 10
  });

  const candidates = designRes.candidates;

  // Check exact match (both Forward and Reverse sequences match identically)
  let exactRank = null;
  let fwdOnlyRank = null;
  let revOnlyRank = null;
  let nearShiftRank = null;

  for (const cand of candidates) {
    const cFwd = cand.left.sequence;
    const cRev = cand.right.sequence;

    const fwdExact = cFwd === refFwd;
    const revExact = cRev === refRev;

    if (fwdExact && revExact && exactRank === null) {
      exactRank = cand.rank;
    }
    if (fwdExact && fwdOnlyRank === null) {
      fwdOnlyRank = cand.rank;
    }
    if (revExact && revOnlyRank === null) {
      revOnlyRank = cand.rank;
    }

    // Check near-overlap (substring containment or <= 3 nt boundary shift)
    if (
      nearShiftRank === null &&
      (cFwd.includes(refFwd.slice(2, -2)) || refFwd.includes(cFwd.slice(2, -2))) &&
      (cRev.includes(refRev.slice(2, -2)) || refRev.includes(cRev.slice(2, -2)))
    ) {
      nearShiftRank = cand.rank;
    }
  }

  return {
    benchmark,
    totalCandidatesGenerated: candidates.length,
    top1Candidate: candidates[0] || null,
    candidates,
    exactRank,
    inTop1: exactRank !== null && exactRank === 1,
    inTop5: exactRank !== null && exactRank <= 5,
    inTop10: exactRank !== null && exactRank <= 10,
    diagnostics: {
      fwdOnlyRank,
      revOnlyRank,
      nearShiftRank
    }
  };
}

/**
 * Runs benchmark evaluation across a list of benchmark entries and computes Top-1, Top-5, Top-10 rates.
 */
export async function evaluateBenchmarkSuite(benchmarks, onProgress = null) {
  const results = [];

  for (let i = 0; i < benchmarks.length; i++) {
    if (onProgress) {
      onProgress(i + 1, benchmarks.length, benchmarks[i].title);
    }
    const itemResult = await evaluateSingleBenchmark(benchmarks[i]);
    results.push(itemResult);
  }

  const total = results.length;
  const top1Count = results.filter((r) => r.inTop1).length;
  const top5Count = results.filter((r) => r.inTop5).length;
  const top10Count = results.filter((r) => r.inTop10).length;

  return {
    totalCases: total,
    top1Count,
    top5Count,
    top10Count,
    top1Rate: total > 0 ? (top1Count / total) * 100 : 0,
    top5Rate: total > 0 ? (top5Count / total) * 100 : 0,
    top10Rate: total > 0 ? (top10Count / total) * 100 : 0,
    results
  };
}
