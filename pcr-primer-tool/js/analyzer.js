/**
 * Feature 1: Existing PCR Primer Analysis
 * Combines:
 * 1. JS Sequence Validation, Reverse Complement, Binding Coordinate Mapping, Amplicon Extraction
 * 2. Primer3 WASM (PRIMER_TASK=check_primers) SantaLucia 1998 Tm, GC%, Hairpin, Homodimer, Heterodimer
 * 3. Visual ASCII Secondary Structure & Amplicon Alignment Schematics
 */

import {
  cleanSequence,
  validateDnaSequence,
  reverseComplement,
  calcGcPercent,
  calcGcClamp,
  findHomopolymers,
  findBindingSites,
  buildDimerSchematic,
  buildHairpinSchematic,
  buildAmpliconMap
} from "./seq-utils.js";
import { runPrimer3 } from "./primer3-engine.js";

function classifyStatus(warnings, errors) {
  if (errors.length > 0) return { level: "error", label: "심각한 구조/결합 오류 발견" };
  if (warnings.length > 0) return { level: "warn", label: "주의 필요 (일부 조건 권장 범위 이탈)" };
  return { level: "ok", label: "양호 (표준 PCR 조건에 적합)" };
}

export async function analyzeExistingPrimers({ targetRaw, forwardRaw, reverseRaw }) {
  const targetSeq = cleanSequence(targetRaw);
  const fwdSeq = cleanSequence(forwardRaw);
  const revSeq = cleanSequence(reverseRaw);

  // 1. Validate inputs
  const targetVal = validateDnaSequence(targetSeq, { label: "Target DNA 서열", minLen: 30, maxLen: 50000 });
  if (!targetVal.valid) throw new Error(targetVal.error);

  const fwdVal = validateDnaSequence(fwdSeq, { label: "Forward Primer", minLen: 10, maxLen: 60 });
  if (!fwdVal.valid) throw new Error(fwdVal.error);

  const revVal = validateDnaSequence(revSeq, { label: "Reverse Primer", minLen: 10, maxLen: 60 });
  if (!revVal.valid) throw new Error(revVal.error);

  const revCompSeq = reverseComplement(revSeq);

  // 2. Map binding coordinates on Target DNA
  const fwdBinding = findBindingSites(targetSeq, fwdSeq, false, 3);
  const revBinding = findBindingSites(targetSeq, revSeq, true, 3);

  const hasExactFwd = fwdBinding.exactMatches.length > 0;
  const hasExactRev = revBinding.exactMatches.length > 0;

  // 3. Run Primer3 check_primers for thermodynamic Tm, Hairpin, Homodimer, Heterodimer
  // Note: If exact template match exists, pass SEQUENCE_TEMPLATE so Primer3 also verifies pair context.
  // If mismatch exists on template, evaluate oligos directly with check_primers (omitting template)
  // so Primer3 still computes exact oligo Tm, Hairpin, Homodimer, and Heterodimer without aborting.
  const p3Params = {
    SEQUENCE_ID: "primer_analysis_check",
    SEQUENCE_PRIMER: fwdSeq,
    SEQUENCE_PRIMER_REVCOMP: revSeq,
    PRIMER_TASK: "check_primers",
    PRIMER_PICK_LEFT_PRIMER: 1,
    PRIMER_PICK_RIGHT_PRIMER: 1,
    PRIMER_MIN_SIZE: 10,
    PRIMER_MAX_SIZE: 60,
    PRIMER_MIN_TM: 0.0,
    PRIMER_MAX_TM: 100.0,
    PRIMER_MIN_GC: 0.0,
    PRIMER_MAX_GC: 100.0,
    PRIMER_MAX_POLY_X: 10,
    PRIMER_MAX_SELF_ANY_TH: 100.0,
    PRIMER_MAX_SELF_END_TH: 100.0,
    PRIMER_MAX_HAIRPIN_TH: 100.0,
    PRIMER_PAIR_MAX_COMPL_ANY_TH: 100.0,
    PRIMER_PAIR_MAX_COMPL_END_TH: 100.0,
    PRIMER_PAIR_MAX_DIFF_TM: 100.0,
    PRIMER_PRODUCT_SIZE_RANGE: `30-${Math.max(500, targetSeq.length)}`
  };

  if (hasExactFwd && hasExactRev) {
    p3Params.SEQUENCE_TEMPLATE = targetSeq;
  }

  let p3Result = await runPrimer3(p3Params);
  let p3Pair = p3Result.pairs[0] || null;

  // Fallback if template-constrained check_primers failed due to multi-site ambiguity
  if (!p3Pair && p3Params.SEQUENCE_TEMPLATE) {
    delete p3Params.SEQUENCE_TEMPLATE;
    p3Result = await runPrimer3(p3Params);
    p3Pair = p3Result.pairs[0] || null;
  }

  // Extract Primer3 thermodynamic stats (with transparent JS fallback only if Primer3 returned null)
  const fwdGc = p3Pair?.left?.gcPercent ?? calcGcPercent(fwdSeq);
  const revGc = p3Pair?.right?.gcPercent ?? calcGcPercent(revSeq);

  const fwdTm = p3Pair?.left?.tm ?? null;
  const revTm = p3Pair?.right?.tm ?? null;
  const deltaTm = fwdTm !== null && revTm !== null ? Math.abs(fwdTm - revTm) : null;

  const fwdHairpinTh = p3Pair?.left?.hairpinTh ?? null;
  const revHairpinTh = p3Pair?.right?.hairpinTh ?? null;

  const fwdSelfAny = p3Pair?.left?.selfAnyTh ?? null;
  const fwdSelfEnd = p3Pair?.left?.selfEndTh ?? null;
  const revSelfAny = p3Pair?.right?.selfAnyTh ?? null;
  const revSelfEnd = p3Pair?.right?.selfEndTh ?? null;

  const pairComplAny = p3Pair?.complAnyTh ?? null;
  const pairComplEnd = p3Pair?.complEndTh ?? null;

  // 4. Calculate Amplicon & Binding Coordinates
  let productSize = null;
  let ampliconMap = null;
  let primaryFwdPos = null;
  let primaryRevPos = null;

  if (hasExactFwd && hasExactRev) {
    // Pick valid convergent pair (fwdStart1 < revStart1)
    let chosenPair = null;
    for (const f of fwdBinding.exactMatches) {
      for (const r of revBinding.exactMatches) {
        if (f.start1 < r.start1) {
          chosenPair = { f, r };
          break;
        }
      }
      if (chosenPair) break;
    }

    if (chosenPair) {
      primaryFwdPos = chosenPair.f;
      primaryRevPos = chosenPair.r;
      productSize = chosenPair.r.end1 - chosenPair.f.start1 + 1;
      ampliconMap = buildAmpliconMap(
        targetSeq,
        chosenPair.f.start1,
        chosenPair.f.end1,
        chosenPair.r.start1,
        chosenPair.r.end1
      );
    } else {
      primaryFwdPos = fwdBinding.exactMatches[0];
      primaryRevPos = revBinding.exactMatches[0];
    }
  } else {
    primaryFwdPos = fwdBinding.exactMatches[0] || fwdBinding.approxMatches[0] || null;
    primaryRevPos = revBinding.exactMatches[0] || revBinding.approxMatches[0] || null;
    if (primaryFwdPos && primaryRevPos && primaryFwdPos.start1 < primaryRevPos.start1) {
      productSize = primaryRevPos.end1 - primaryFwdPos.start1 + 1;
    }
  }

  // 5. Secondary Structure Diagrams (JS complementary alignment schematics)
  const fwdHairpinDiagram = buildHairpinSchematic(fwdSeq);
  const revHairpinDiagram = buildHairpinSchematic(revSeq);
  const fwdHomodimerDiagram = buildDimerSchematic(fwdSeq, fwdSeq, "Fwd (5'->3')", "Fwd (3'<-5')");
  const revHomodimerDiagram = buildDimerSchematic(revSeq, revSeq, "Rev (5'->3')", "Rev (3'<-5')");
  const heterodimerDiagram = buildDimerSchematic(fwdSeq, revSeq, "Fwd (5'->3')", "Rev (3'<-5')");

  // 6. Diagnostic Rules & Warnings
  const errors = [];
  const warnings = [];
  const notes = [];

  if (!hasExactFwd) {
    if (fwdBinding.wrongOrientationFound) {
      errors.push("Forward Primer가 입력된 Target DNA의 역상보(Reverse Complement) 방향으로 일치합니다. 5'→3' Sense 서열인지 확인하세요.");
    } else if (fwdBinding.approxMatches.length > 0) {
      const best = fwdBinding.approxMatches[0];
      errors.push(
        `Forward Primer가 Target DNA와 100% 일치하지 않습니다 (최소 ${best.mismatches}개 불일치, 위치 ${best.start1}..${best.end1}${best.has3PrimeMismatch ? " — 3' 말단 인접 불일치 포함" : ""}).`
      );
    } else {
      errors.push("Forward Primer 결합 위치를 Target DNA 내에서 찾을 수 없습니다.");
    }
  } else if (fwdBinding.exactMatches.length > 1) {
    warnings.push(`Forward Primer가 Target DNA 내 ${fwdBinding.exactMatches.length}곳에 중복 결합합니다 (비특이적 증폭 위험).`);
  }

  if (!hasExactRev) {
    if (revBinding.wrongOrientationFound) {
      errors.push("Reverse Primer가 Reverse Complement 변환 없이 Sense 가닥에 그대로 일치합니다. Reverse Primer는 5'→3' 역가닥 서열로 입력해야 합니다.");
    } else if (revBinding.approxMatches.length > 0) {
      const best = revBinding.approxMatches[0];
      errors.push(
        `Reverse Primer(역상보 기준)가 Target DNA와 100% 일치하지 않습니다 (최소 ${best.mismatches}개 불일치, 위치 ${best.start1}..${best.end1}${best.has3PrimeMismatch ? " — 3' 말단 인접 불일치 포함" : ""}).`
      );
    } else {
      errors.push("Reverse Primer 결합 위치를 Target DNA 내에서 찾을 수 없습니다.");
    }
  } else if (revBinding.exactMatches.length > 1) {
    warnings.push(`Reverse Primer가 Target DNA 내 ${revBinding.exactMatches.length}곳에 중복 결합합니다 (비특이적 증폭 위험).`);
  }

  if (hasExactFwd && hasExactRev && !ampliconMap) {
    errors.push("Forward Primer가 Reverse Primer보다 하류(3' 방향)에 위치하여 정상적인 수렴형(Convergent) PCR 증폭이 불가능합니다.");
  }

  if (fwdSeq.length < 18 || fwdSeq.length > 28) {
    warnings.push(`Forward Primer 길이(${fwdSeq.length} nt)가 일반 권장 범위(18–28 nt)를 벗어납니다.`);
  }
  if (revSeq.length < 18 || revSeq.length > 28) {
    warnings.push(`Reverse Primer 길이(${revSeq.length} nt)가 일반 권장 범위(18–28 nt)를 벗어납니다.`);
  }

  if (fwdGc < 40 || fwdGc > 60) {
    warnings.push(`Forward Primer GC 함량(${fwdGc.toFixed(1)}%)이 일반 권장 범위(40–60%)를 벗어납니다.`);
  }
  if (revGc < 40 || revGc > 60) {
    warnings.push(`Reverse Primer GC 함량(${revGc.toFixed(1)}%)이 일반 권장 범위(40–60%)를 벗어납니다.`);
  }

  if (deltaTm !== null && deltaTm > 3.0) {
    warnings.push(`두 프라이머의 Tm 차이(ΔTm = ${deltaTm.toFixed(1)}°C)가 권장 기준(≤ 3.0°C)보다 큽니다.`);
  }

  // Thermodynamic hairpin & dimer threshold checks (Primer3 Tm threshold ~45°C)
  if (fwdHairpinTh !== null && fwdHairpinTh > 45.0) {
    warnings.push(`Forward Hairpin 녹는점(${fwdHairpinTh.toFixed(1)}°C)이 높아 2차 구조 형성 위험이 있습니다.`);
  }
  if (revHairpinTh !== null && revHairpinTh > 45.0) {
    warnings.push(`Reverse Hairpin 녹는점(${revHairpinTh.toFixed(1)}°C)이 높아 2차 구조 형성 위험이 있습니다.`);
  }
  if ((fwdSelfEnd !== null && fwdSelfEnd > 45.0) || (revSelfEnd !== null && revSelfEnd > 45.0)) {
    warnings.push("3' 말단 상보성 기반 Homodimer 형성 가능성이 높습니다 (Primer-dimer 위험).");
  }
  if (pairComplEnd !== null && pairComplEnd > 45.0) {
    warnings.push(`Forward–Reverse 3' Heterodimer 녹는점(${pairComplEnd.toFixed(1)}°C)이 높아 비특이적 이합체 형성 위험이 있습니다.`);
  }

  const fwdClamp = calcGcClamp(fwdSeq);
  const revClamp = calcGcClamp(revSeq);
  if (fwdClamp.count === 0 || fwdClamp.count >= 4) {
    notes.push(`Forward 3' 말단 5 nt('${fwdClamp.tail}') 내 G/C 개수: ${fwdClamp.count}개 (권장: 1–2개).`);
  }
  if (revClamp.count === 0 || revClamp.count >= 4) {
    notes.push(`Reverse 3' 말단 5 nt('${revClamp.tail}') 내 G/C 개수: ${revClamp.count}개 (권장: 1–2개).`);
  }

  const fwdHomopolymers = findHomopolymers(fwdSeq, 4);
  const revHomopolymers = findHomopolymers(revSeq, 4);
  if (fwdHomopolymers.length > 0) {
    warnings.push(`Forward Primer에 4개 이상 연속 동일 염기(${fwdHomopolymers.map((h) => h.motif).join(", ")})가 존재합니다.`);
  }
  if (revHomopolymers.length > 0) {
    warnings.push(`Reverse Primer에 4개 이상 연속 동일 염기(${revHomopolymers.map((h) => h.motif).join(", ")})가 존재합니다.`);
  }

  const overallStatus = classifyStatus(warnings, errors);

  return {
    targetLength: targetSeq.length,
    forward: {
      sequence: fwdSeq,
      length: fwdSeq.length,
      gcPercent: fwdGc,
      tm: fwdTm,
      hairpinTh: fwdHairpinTh,
      selfAnyTh: fwdSelfAny,
      selfEndTh: fwdSelfEnd,
      endStability: p3Pair?.left?.endStability ?? null,
      gcClamp: fwdClamp,
      homopolymers: fwdHomopolymers,
      binding: fwdBinding,
      primaryPos: primaryFwdPos,
      hairpinDiagram: fwdHairpinDiagram,
      homodimerDiagram: fwdHomodimerDiagram
    },
    reverse: {
      sequence: revSeq,
      reverseComplement: revCompSeq,
      length: revSeq.length,
      gcPercent: revGc,
      tm: revTm,
      hairpinTh: revHairpinTh,
      selfAnyTh: revSelfAny,
      selfEndTh: revSelfEnd,
      endStability: p3Pair?.right?.endStability ?? null,
      gcClamp: revClamp,
      homopolymers: revHomopolymers,
      binding: revBinding,
      primaryPos: primaryRevPos,
      hairpinDiagram: revHairpinDiagram,
      homodimerDiagram: revHomodimerDiagram
    },
    pair: {
      deltaTm,
      productSize,
      isExactAmplicon: Boolean(ampliconMap),
      ampliconMap,
      complAnyTh: pairComplAny,
      complEndTh: pairComplEnd,
      heterodimerDiagram
    },
    diagnostics: {
      overallStatus,
      errors,
      warnings,
      notes
    },
    engineMeta: p3Result.engineMeta,
    rawStdout: p3Result.rawStdout
  };
}
