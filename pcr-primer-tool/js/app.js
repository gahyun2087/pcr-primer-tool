/**
 * Main UI Controller for PCR Primer Design & Evaluation Tool
 * Integrates:
 * - Tab 1: Existing Primer Analysis (Feature 1)
 * - Tab 2: New Primer Candidate Design (Feature 2)
 * - Tab 3: Literature Primer Benchmark Evaluation (Feature 3)
 */

import { initPrimer3Engine } from "./primer3-engine.js";
import { analyzeExistingPrimers } from "./analyzer.js";
import { designNewPrimers, DEFAULT_DESIGN_PARAMS } from "./designer.js";
import {
  loadAllBenchmarks,
  addCustomBenchmark,
  deleteCustomBenchmark,
  evaluateBenchmarkSuite
} from "./evaluator.js";

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(val, digits = 1, unit = "") {
  if (val === null || val === undefined || !Number.isFinite(val)) return "-";
  return `${val.toFixed(digits)}${unit}`;
}

// Sample sequences for instant one-click testing
const SAMPLE_CASES = {
  sarsN1: {
    target:
      ">NC_045512.2_SARS-CoV-2_N_gene_region\nAACGTTTATGACCCCAAAATCAGCGAAATGCACCCCGCATTACGTTTGGTGGACCCTCAGATTCAACTGGCAGTAACCAGAATGGAGAACGCAGTGGGGCGCGATC",
    fwd: "GACCCCAAAATCAGCGAAAT",
    rev: "TCTGGTTACTGCCAGTTGAATCTG"
  },
  humanActb: {
    target:
      ">NM_001101.5_Homo_sapiens_ACTB_exon3_4\nCCAGCCATGTACGTTGCTATCCAGGCTGTGCTATCCCTGTACGCCTCTGGCCGTACCACTGGCATCGTGATGGACTCCGGTGACGGGGTCACCCACACTGTGCCCATCTACGAGGGGTATGCCCTCCCCCATGCCATCCTGCGTCTGGACCTGGCTGGCCGGGACCTGACTGACTACCTCATGAAGATCCTCACCGAGCGCGGCTACAGCTTCACCACCACGGCCGAGCGGGAAATCGTGCGTGACATTAAGGAGAAGCTGTGC",
    fwd: "CATGTACGTTGCTATCCAGGC",
    rev: "CTCCTTAATGTCACGCACGAT"
  }
};

document.addEventListener("DOMContentLoaded", async () => {
  // 1. Engine Status Banner Initialization
  const engineBanner = document.getElementById("engineStatusBanner");
  const updateEngineBanner = (state, msg) => {
    engineBanner.className = `engine-banner status-${state}`;
    engineBanner.textContent = msg;
  };

  initPrimer3Engine(updateEngineBanner).catch((err) => {
    console.error("Engine preload failed:", err);
  });

  // 2. Tab Navigation
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");

  function switchTab(targetTabId) {
    tabButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === targetTabId);
    });
    tabPanels.forEach((panel) => {
      panel.classList.toggle("active", panel.id === targetTabId);
    });
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // =========================================================================
  // TAB 1: EXISTING PRIMER ANALYSIS (Feature 1)
  // =========================================================================
  const anaTarget = document.getElementById("anaTargetSeq");
  const anaFwd = document.getElementById("anaFwdPrimer");
  const anaRev = document.getElementById("anaRevPrimer");
  const anaRunBtn = document.getElementById("anaRunBtn");
  const anaResultBox = document.getElementById("anaResultContainer");

  document.getElementById("anaLoadSampleN1").addEventListener("click", () => {
    anaTarget.value = SAMPLE_CASES.sarsN1.target;
    anaFwd.value = SAMPLE_CASES.sarsN1.fwd;
    anaRev.value = SAMPLE_CASES.sarsN1.rev;
  });

  document.getElementById("anaLoadSampleActb").addEventListener("click", () => {
    anaTarget.value = SAMPLE_CASES.humanActb.target;
    anaFwd.value = SAMPLE_CASES.humanActb.fwd;
    anaRev.value = SAMPLE_CASES.humanActb.rev;
  });

  document.getElementById("anaClearBtn").addEventListener("click", () => {
    anaTarget.value = "";
    anaFwd.value = "";
    anaRev.value = "";
    anaResultBox.innerHTML = "";
  });

  anaRunBtn.addEventListener("click", async () => {
    anaRunBtn.disabled = true;
    anaResultBox.innerHTML = `<div class="card loading-card">Primer3 WASM 열역학 분석 및 서열 결합 좌표 계산 중...</div>`;

    try {
      const res = await analyzeExistingPrimers({
        targetRaw: anaTarget.value,
        forwardRaw: anaFwd.value,
        reverseRaw: anaRev.value
      });
      renderAnalysisResult(res);
    } catch (err) {
      anaResultBox.innerHTML = `<div class="alert alert-error"><strong>입력/분석 오류:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      anaRunBtn.disabled = false;
    }
  });

  function renderAnalysisResult(res) {
    const { forward, reverse, pair, diagnostics, engineMeta } = res;
    const statusClass =
      diagnostics.overallStatus.level === "ok"
        ? "alert-success"
        : diagnostics.overallStatus.level === "warn"
        ? "alert-warn"
        : "alert-error";

    const issuesList = [
      ...diagnostics.errors.map((e) => `<li class="issue-err">[오류] ${escapeHtml(e)}</li>`),
      ...diagnostics.warnings.map((w) => `<li class="issue-warn">[주의] ${escapeHtml(w)}</li>`),
      ...diagnostics.notes.map((n) => `<li class="issue-note">[참고] ${escapeHtml(n)}</li>`)
    ].join("");

    const fwdPosText =
      forward.binding.exactMatches.length > 0
        ? forward.binding.exactMatches.map((m) => `${m.start1}..${m.end1} (100% 일치)`).join(", ")
        : forward.binding.approxMatches.length > 0
        ? `${forward.binding.approxMatches[0].start1}..${forward.binding.approxMatches[0].end1} (${forward.binding.approxMatches[0].mismatches}개 불일치)`
        : "결합 위치 없음";

    const revPosText =
      reverse.binding.exactMatches.length > 0
        ? reverse.binding.exactMatches.map((m) => `${m.start1}..${m.end1} (100% 일치)`).join(", ")
        : reverse.binding.approxMatches.length > 0
        ? `${reverse.binding.approxMatches[0].start1}..${reverse.binding.approxMatches[0].end1} (${reverse.binding.approxMatches[0].mismatches}개 불일치)`
        : "결합 위치 없음";

    anaResultBox.innerHTML = `
      <div class="alert ${statusClass}">
        <strong>종합 판정: ${escapeHtml(diagnostics.overallStatus.label)}</strong>
        ${issuesList ? `<ul class="issue-list">${issuesList}</ul>` : "<p>모든 길이, GC%, Tm, 결합 위치 및 2차 구조 기준이 양호합니다.</p>"}
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">예상 PCR 산물 길이</div>
          <div class="kpi-value">${pair.productSize !== null ? `${pair.productSize} bp` : "산출 불가"}</div>
          <div class="kpi-sub">${pair.isExactAmplicon ? "정상 수렴형 증폭 구간 확인" : "결합 오류로 증폭 불확실"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">프라이머 간 Tm 차이 (ΔTm)</div>
          <div class="kpi-value">${fmtNum(pair.deltaTm, 1, " °C")}</div>
          <div class="kpi-sub">Fwd ${fmtNum(forward.tm, 1, "°C")} / Rev ${fmtNum(reverse.tm, 1, "°C")}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Heterodimer (3' 말단)</div>
          <div class="kpi-value">${fmtNum(pair.complEndTh, 1, " °C")}</div>
          <div class="kpi-sub">전체 상보 결합 Tm: ${fmtNum(pair.complAnyTh, 1, " °C")}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Target DNA 길이</div>
          <div class="kpi-value">${res.targetLength.toLocaleString()} nt</div>
          <div class="kpi-sub">${escapeHtml(engineMeta.version)}</div>
        </div>
      </div>

      <div class="card">
        <h3>개별 프라이머 정밀 분석 비교표</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>분석 항목</th>
                <th>Forward Primer</th>
                <th>Reverse Primer</th>
                <th>계산 알고리즘 및 기준</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>입력 서열 (5' → 3')</strong></td>
                <td><code class="seq-code">${escapeHtml(forward.sequence)}</code></td>
                <td><code class="seq-code">${escapeHtml(reverse.sequence)}</code></td>
                <td>사용자 입력 정제 서열</td>
              </tr>
              <tr>
                <td><strong>역상보 서열 (5' → 3')</strong></td>
                <td><code>-</code> (Sense 가닥 직접 결합)</td>
                <td><code class="seq-code">${escapeHtml(reverse.reverseComplement)}</code></td>
                <td>Watson-Crick Reverse Complement (JS)</td>
              </tr>
              <tr>
                <td><strong>프라이머 길이 (Length)</strong></td>
                <td>${forward.length} nt</td>
                <td>${reverse.length} nt</td>
                <td>권장: 18–28 nt</td>
              </tr>
              <tr>
                <td><strong>GC 함량 (GC%)</strong></td>
                <td>${fmtNum(forward.gcPercent, 1, "%")}</td>
                <td>${fmtNum(reverse.gcPercent, 1, "%")}</td>
                <td>Primer3 계산 (권장: 40–60%)</td>
              </tr>
              <tr>
                <td><strong>용융 온도 (Tm)</strong></td>
                <td><strong>${fmtNum(forward.tm, 2, " °C")}</strong></td>
                <td><strong>${fmtNum(reverse.tm, 2, " °C")}</strong></td>
                <td>Primer3 SantaLucia (1998) Nearest-Neighbor</td>
              </tr>
              <tr>
                <td><strong>Target DNA 결합 위치 (1-based)</strong></td>
                <td>${escapeHtml(fwdPosText)}</td>
                <td>${escapeHtml(revPosText)}</td>
                <td>Sense 가닥 기준 1-based 좌표 매핑 (JS)</td>
              </tr>
              <tr>
                <td><strong>3' GC Clamp (말단 5 nt 내 G/C)</strong></td>
                <td>${forward.gcClamp.count}개 (<code>${escapeHtml(forward.gcClamp.tail)}</code>)</td>
                <td>${reverse.gcClamp.count}개 (<code>${escapeHtml(reverse.gcClamp.tail)}</code>)</td>
                <td>권장: 1–2개 (과다 시 비특이 결합 증가)</td>
              </tr>
              <tr>
                <td><strong>Hairpin 안정성 (Hairpin Tm)</strong></td>
                <td>${fmtNum(forward.hairpinTh, 1, " °C")}</td>
                <td>${fmtNum(reverse.hairpinTh, 1, " °C")}</td>
                <td>Primer3 열역학 접힘 모델 (주의: &gt; 45°C)</td>
              </tr>
              <tr>
                <td><strong>Homodimer 전체 / 3' 말단</strong></td>
                <td>${fmtNum(forward.selfAnyTh, 1, " °C")} / ${fmtNum(forward.selfEndTh, 1, " °C")}</td>
                <td>${fmtNum(reverse.selfAnyTh, 1, " °C")} / ${fmtNum(reverse.selfEndTh, 1, " °C")}</td>
                <td>Primer3 Self-Any / Self-End Tm</td>
              </tr>
              <tr>
                <td><strong>3' 말단 ΔG 안정성</strong></td>
                <td>${fmtNum(forward.endStability, 2, " kcal/mol")}</td>
                <td>${fmtNum(reverse.endStability, 2, " kcal/mol")}</td>
                <td>Primer3 End Stability</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      ${
        pair.ampliconMap
          ? `<div class="card">
              <h3>Target DNA 내 결합 위치 및 예상 Amplicon 시각화</h3>
              <pre class="mono-box">${escapeHtml(pair.ampliconMap.visualMap)}</pre>
              <details>
                <summary>예상 PCR 산물 전체 서열 보기 (${pair.ampliconMap.ampliconLength} bp)</summary>
                <pre class="mono-box wrap-seq">${escapeHtml(pair.ampliconMap.ampliconSequence)}</pre>
              </details>
            </div>`
          : ""
      }

      <div class="card">
        <h3>2차 구조 (Hairpin / Homodimer / Heterodimer) 상보 결합 도식</h3>
        <p class="method-note">
          ※ 열역학적 Tm 및 안정성 지수는 <strong>Primer3 v2.5.0</strong> 엔진에서 산출되었으며, 아래 염기쌍 정렬 도식은 최대 상보 결합 구간을 직관적으로 확인하기 위한 보조 시각화입니다.
        </p>
        <div class="structure-grid">
          <div class="structure-item">
            <h4>Forward Hairpin (Tm: ${fmtNum(forward.hairpinTh, 1, "°C")})</h4>
            <pre class="mono-box">${escapeHtml(forward.hairpinDiagram.diagram)}</pre>
          </div>
          <div class="structure-item">
            <h4>Reverse Hairpin (Tm: ${fmtNum(reverse.hairpinTh, 1, "°C")})</h4>
            <pre class="mono-box">${escapeHtml(reverse.hairpinDiagram.diagram)}</pre>
          </div>
          <div class="structure-item">
            <h4>Forward Homodimer (3' Tm: ${fmtNum(forward.selfEndTh, 1, "°C")})</h4>
            <pre class="mono-box">${escapeHtml(forward.homodimerDiagram.diagram)}</pre>
          </div>
          <div class="structure-item">
            <h4>Reverse Homodimer (3' Tm: ${fmtNum(reverse.selfEndTh, 1, "°C")})</h4>
            <pre class="mono-box">${escapeHtml(reverse.homodimerDiagram.diagram)}</pre>
          </div>
          <div class="structure-item full-span">
            <h4>Forward–Reverse Heterodimer (3' Tm: ${fmtNum(pair.complEndTh, 1, "°C")})</h4>
            <pre class="mono-box">${escapeHtml(pair.heterodimerDiagram.diagram)}</pre>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // TAB 2: NEW PRIMER CANDIDATE DESIGN (Feature 2)
  // =========================================================================
  const desTarget = document.getElementById("desTargetSeq");
  const desRunBtn = document.getElementById("desRunBtn");
  const desResultBox = document.getElementById("desResultContainer");

  document.getElementById("desLoadSampleBtn").addEventListener("click", () => {
    desTarget.value = SAMPLE_CASES.humanActb.target;
    document.getElementById("desMinProd").value = 120;
    document.getElementById("desMaxProd").value = 255;
  });

  document.getElementById("desResetDefaultsBtn").addEventListener("click", () => {
    document.getElementById("desMinSize").value = DEFAULT_DESIGN_PARAMS.minSize;
    document.getElementById("desOptSize").value = DEFAULT_DESIGN_PARAMS.optSize;
    document.getElementById("desMaxSize").value = DEFAULT_DESIGN_PARAMS.maxSize;
    document.getElementById("desMinGc").value = DEFAULT_DESIGN_PARAMS.minGc;
    document.getElementById("desOptGc").value = DEFAULT_DESIGN_PARAMS.optGc;
    document.getElementById("desMaxGc").value = DEFAULT_DESIGN_PARAMS.maxGc;
    document.getElementById("desMinTm").value = DEFAULT_DESIGN_PARAMS.minTm;
    document.getElementById("desOptTm").value = DEFAULT_DESIGN_PARAMS.optTm;
    document.getElementById("desMaxTm").value = DEFAULT_DESIGN_PARAMS.maxTm;
    document.getElementById("desMaxTmDiff").value = DEFAULT_DESIGN_PARAMS.maxTmDiff;
    document.getElementById("desMinProd").value = DEFAULT_DESIGN_PARAMS.minProduct;
    document.getElementById("desMaxProd").value = DEFAULT_DESIGN_PARAMS.maxProduct;
    document.getElementById("desNumReturn").value = DEFAULT_DESIGN_PARAMS.numReturn;
    document.getElementById("desTargetRegion").value = "";
    document.getElementById("desExcludedRegion").value = "";
  });

  desRunBtn.addEventListener("click", async () => {
    desRunBtn.disabled = true;
    desResultBox.innerHTML = `<div class="card loading-card">Primer3 WASM (PRIMER_TASK=generic) 최적 프라이머 후보 탐색 중...</div>`;

    try {
      const result = await designNewPrimers({
        targetRaw: desTarget.value,
        minSize: document.getElementById("desMinSize").value,
        optSize: document.getElementById("desOptSize").value,
        maxSize: document.getElementById("desMaxSize").value,
        minGc: document.getElementById("desMinGc").value,
        optGc: document.getElementById("desOptGc").value,
        maxGc: document.getElementById("desMaxGc").value,
        minTm: document.getElementById("desMinTm").value,
        optTm: document.getElementById("desOptTm").value,
        maxTm: document.getElementById("desMaxTm").value,
        maxTmDiff: document.getElementById("desMaxTmDiff").value,
        minProduct: document.getElementById("desMinProd").value,
        maxProduct: document.getElementById("desMaxProd").value,
        numReturn: document.getElementById("desNumReturn").value,
        targetRegion: document.getElementById("desTargetRegion").value,
        excludedRegion: document.getElementById("desExcludedRegion").value
      });
      renderDesignResult(result);
    } catch (err) {
      desResultBox.innerHTML = `<div class="alert alert-error"><strong>설계 오류:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      desRunBtn.disabled = false;
    }
  });

  function renderDesignResult(res) {
    if (res.candidates.length === 0) {
      desResultBox.innerHTML = `
        <div class="alert alert-warn">
          <strong>조건을 만족하는 프라이머 후보를 찾지 못했습니다.</strong>
          <p>설정한 길이, GC%, Tm 또는 PCR 산물 크기 범위를 조금 넓혀 다시 시도해보세요.</p>
          <ul class="issue-list">
            ${res.explain.left ? `<li><strong>Left Explain:</strong> ${escapeHtml(res.explain.left)}</li>` : ""}
            ${res.explain.right ? `<li><strong>Right Explain:</strong> ${escapeHtml(res.explain.right)}</li>` : ""}
            ${res.explain.pair ? `<li><strong>Pair Explain:</strong> ${escapeHtml(res.explain.pair)}</li>` : ""}
            ${res.explain.error ? `<li><strong>Primer3 Error:</strong> ${escapeHtml(res.explain.error)}</li>` : ""}
          </ul>
        </div>
      `;
      return;
    }

    const rowsHtml = res.candidates
      .map(
        (c) => `
      <tr>
        <td><span class="rank-badge">#${c.rank}</span></td>
        <td><strong>${fmtNum(c.pairPenalty, 3)}</strong></td>
        <td>
          <div><strong>Fwd:</strong> <code class="seq-code">${escapeHtml(c.left.sequence)}</code></div>
          <div class="sub-line">위치 ${c.left.start1}..${c.left.end1} (${c.left.length} nt) · Tm ${fmtNum(c.left.tm, 1)}°C · GC ${fmtNum(c.left.gcPercent, 1)}%</div>
          <div style="margin-top:4px;"><strong>Rev:</strong> <code class="seq-code">${escapeHtml(c.right.sequence)}</code></div>
          <div class="sub-line">위치 ${c.right.start1}..${c.right.end1} (${c.right.length} nt) · Tm ${fmtNum(c.right.tm, 1)}°C · GC ${fmtNum(c.right.gcPercent, 1)}%</div>
        </td>
        <td><strong>${c.productSize} bp</strong><br><span class="sub-line">ΔTm ${fmtNum(c.deltaTm, 1)}°C</span></td>
        <td>
          <div class="sub-line">Fwd Hairpin: ${fmtNum(c.left.hairpinTh, 1)}°C</div>
          <div class="sub-line">Rev Hairpin: ${fmtNum(c.right.hairpinTh, 1)}°C</div>
          <div class="sub-line">3' Heterodimer: ${fmtNum(c.complEndTh, 1)}°C</div>
        </td>
        <td>
          <button class="btn-secondary btn-sm send-to-analysis-btn"
            data-fwd="${escapeHtml(c.left.sequence)}"
            data-rev="${escapeHtml(c.right.sequence)}">
            정밀 분석
          </button>
        </td>
      </tr>
    `
      )
      .join("");

    const top1 = res.candidates[0];

    desResultBox.innerHTML = `
      <div class="alert alert-success">
        <strong>Primer3 설계 완료:</strong> 총 <strong>${res.candidates.length}개</strong>의 최적 프라이머 쌍 후보가 생성되었습니다 (Penalty 점수가 낮을수록 최적 조건에 근접).
      </div>

      <div class="card">
        <h3>설계된 프라이머 후보 순위 비교표</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>순위</th>
                <th>Pair Penalty<br><span style="font-weight:400;font-size:11px;">(낮을수록 우수)</span></th>
                <th>프라이머 쌍 서열 (5' → 3') 및 상세 제원</th>
                <th>예상 산물<br>/ ΔTm</th>
                <th>2차 구조 안정성</th>
                <th>연계 작업</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </div>

      ${
        top1 && top1.ampliconMap
          ? `<div class="card">
              <h3>1순위 후보 (#1) Target DNA 결합 위치 시각화</h3>
              <pre class="mono-box">${escapeHtml(top1.ampliconMap.visualMap)}</pre>
            </div>`
          : ""
      }

      <details class="card">
        <summary><strong>Primer3 엔진 원본 출력 (Raw Boulder-IO stdout) 확인</strong></summary>
        <pre class="mono-box">${escapeHtml(res.rawStdout)}</pre>
      </details>
    `;

    // Bind "정밀 분석" buttons to transfer candidate directly into Tab 1
    desResultBox.querySelectorAll(".send-to-analysis-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        anaTarget.value = res.targetSequence;
        anaFwd.value = btn.dataset.fwd;
        anaRev.value = btn.dataset.rev;
        switchTab("tab-analysis");
        anaRunBtn.click();
      });
    });
  }

  // =========================================================================
  // TAB 3: PUBLISHED LITERATURE PRIMER EVALUATION (Feature 3)
  // =========================================================================
  const evalDatasetList = document.getElementById("evalDatasetList");
  const evalRunAllBtn = document.getElementById("evalRunAllBtn");
  const evalProgressBox = document.getElementById("evalProgressBox");
  const evalResultBox = document.getElementById("evalResultContainer");
  let loadedBenchmarks = [];

  async function refreshBenchmarkList() {
    try {
      loadedBenchmarks = await loadAllBenchmarks();
      evalDatasetList.innerHTML = loadedBenchmarks
        .map(
          (b, idx) => `
        <div class="benchmark-item">
          <label class="benchmark-check">
            <input type="checkbox" class="bench-checkbox" value="${escapeHtml(b.id)}" checked />
            <div>
              <strong>[${idx + 1}] ${escapeHtml(b.title)}</strong>
              ${b.isCustom ? '<span class="badge-custom">사용자 추가</span>' : '<span class="badge-ref">검증 논문</span>'}
              <div class="sub-line">${escapeHtml(b.citation)} (DOI: ${escapeHtml(b.doi)})</div>
              <div class="sub-line">
                실제 Fwd: <code>${escapeHtml(b.forwardPrimer)}</code> |
                실제 Rev: <code>${escapeHtml(b.reversePrimer)}</code> |
                예상 산물: ${b.expectedProductSize ? b.expectedProductSize + " bp" : "-"}
              </div>
            </div>
          </label>
          ${
            b.isCustom
              ? `<button class="btn-danger btn-sm del-custom-bench" data-id="${escapeHtml(b.id)}">삭제</button>`
              : ""
          }
        </div>
      `
        )
        .join("");

      evalDatasetList.querySelectorAll(".del-custom-bench").forEach((btn) => {
        btn.addEventListener("click", () => {
          deleteCustomBenchmark(btn.dataset.id);
          refreshBenchmarkList();
        });
      });
    } catch (err) {
      evalDatasetList.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  await refreshBenchmarkList();

  // Add Custom Benchmark Form
  document.getElementById("addCustomBenchBtn").addEventListener("click", async () => {
    try {
      addCustomBenchmark({
        title: document.getElementById("custTitle").value,
        citation: document.getElementById("custCitation").value,
        doi: document.getElementById("custDoi").value,
        targetSequence: document.getElementById("custTargetSeq").value,
        forwardPrimer: document.getElementById("custFwdPrimer").value,
        reversePrimer: document.getElementById("custRevPrimer").value,
        expectedProductSize: document.getElementById("custProdSize").value
      });
      document.getElementById("custTitle").value = "";
      document.getElementById("custCitation").value = "";
      document.getElementById("custDoi").value = "";
      document.getElementById("custTargetSeq").value = "";
      document.getElementById("custFwdPrimer").value = "";
      document.getElementById("custRevPrimer").value = "";
      document.getElementById("custProdSize").value = "";
      await refreshBenchmarkList();
    } catch (err) {
      alert(`데이터 추가 오류: ${err.message}`);
    }
  });

  evalRunAllBtn.addEventListener("click", async () => {
    const selectedIds = new Set(
      [...document.querySelectorAll(".bench-checkbox:checked")].map((cb) => cb.value)
    );
    const selectedBenchmarks = loadedBenchmarks.filter((b) => selectedIds.has(b.id));

    if (selectedBenchmarks.length === 0) {
      evalResultBox.innerHTML = `<div class="alert alert-warn">평가할 논문 데이터를 최소 1개 이상 선택해주세요.</div>`;
      return;
    }

    evalRunAllBtn.disabled = true;
    evalResultBox.innerHTML = "";

    try {
      const suiteRes = await evaluateBenchmarkSuite(selectedBenchmarks, (cur, total, title) => {
        evalProgressBox.style.display = "block";
        evalProgressBox.textContent = `평가 진행 중 (${cur} / ${total}): ${title} — 논문 프라이머 정보 없이 Blind 설계 실행 중...`;
      });
      evalProgressBox.style.display = "none";
      renderEvaluationResult(suiteRes);
    } catch (err) {
      evalProgressBox.style.display = "none";
      evalResultBox.innerHTML = `<div class="alert alert-error"><strong>평가 실행 오류:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      evalRunAllBtn.disabled = false;
    }
  });

  function renderEvaluationResult(suite) {
    const rowsHtml = suite.results
      .map((r, i) => {
        const b = r.benchmark;
        let rankBadge = `<span class="rank-miss">Top-10 미포함</span>`;
        if (r.exactRank !== null) {
          rankBadge = `<span class="rank-hit">일치: #${r.exactRank}위</span>`;
        }

        const diagNotes = [];
        if (r.exactRank === null) {
          if (r.diagnostics.fwdOnlyRank) diagNotes.push(`Fwd 단독 일치 (#${r.diagnostics.fwdOnlyRank}위)`);
          if (r.diagnostics.revOnlyRank) diagNotes.push(`Rev 단독 일치 (#${r.diagnostics.revOnlyRank}위)`);
          if (r.diagnostics.nearShiftRank) diagNotes.push(`인접 위치 후보 (#${r.diagnostics.nearShiftRank}위)`);
        }

        const top1Text = r.top1Candidate
          ? `Fwd: <code>${escapeHtml(r.top1Candidate.left.sequence)}</code><br>Rev: <code>${escapeHtml(r.top1Candidate.right.sequence)}</code>`
          : "후보 생성 안됨";

        return `
          <tr>
            <td>${i + 1}</td>
            <td>
              <strong>${escapeHtml(b.title)}</strong>
              <div class="sub-line">${escapeHtml(b.accession)} · DOI: ${escapeHtml(b.doi)}</div>
            </td>
            <td>
              <div>Fwd: <code class="seq-code">${escapeHtml(b.forwardPrimer)}</code></div>
              <div>Rev: <code class="seq-code">${escapeHtml(b.reversePrimer)}</code></div>
            </td>
            <td>
              ${rankBadge}
              ${diagNotes.length > 0 ? `<div class="sub-line" style="margin-top:4px;">${escapeHtml(diagNotes.join(" / "))}</div>` : ""}
            </td>
            <td>${top1Text}</td>
          </tr>
        `;
      })
      .join("");

    evalResultBox.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">평가 데이터 개수 (N)</div>
          <div class="kpi-value">${suite.totalCases}건</div>
          <div class="kpi-sub">Blind 설계 검증 완료</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Top-1 Inclusion Rate</div>
          <div class="kpi-value">${suite.top1Rate.toFixed(1)}%</div>
          <div class="kpi-sub">${suite.top1Count} / ${suite.totalCases}건 1순위 정확 일치</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Top-5 Inclusion Rate</div>
          <div class="kpi-value">${suite.top5Rate.toFixed(1)}%</div>
          <div class="kpi-sub">${suite.top5Count} / ${suite.totalCases}건 상위 5위 내 포함</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Top-10 Inclusion Rate</div>
          <div class="kpi-value">${suite.top10Rate.toFixed(1)}%</div>
          <div class="kpi-sub">${suite.top10Count} / ${suite.totalCases}건 상위 10위 내 포함</div>
        </div>
      </div>

      <div class="card">
        <h3>논문별 실제 프라이머 vs Primer3 Blind 설계 후보 비교 결과</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>논문 및 타겟 유전자 정보</th>
                <th>논문 실제 사용 프라이머 (5' → 3')</th>
                <th>후보 내 정확 일치 순위</th>
                <th>프로그램 1순위(#1) 설계 후보</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </div>

      <div class="alert alert-info">
        <strong>평가 결과 해석 기준 안내:</strong>
        <p>
          본 평가는 논문에서 실제 PCR에 사용된 프라이머 서열을 설계 과정에 전혀 제공하지 않은 상태(Blind Design)에서
          Primer3가 생성한 상위 10개 후보와 실제 서열의 <strong>100% 정확 일치 여부</strong>를 측정한 지표입니다.
          특정 Target DNA에서는 열역학적으로 동등하게 우수한 여러 프라이머 조합이 존재할 수 있으므로,
          <strong>서열이 정확히 일치하지 않았다고 해서 설계된 후보가 실제 PCR 실험에 실패하는 것을 의미하지 않으며</strong>,
          Inclusion Rate 역시 실제 실험적 증폭 성공률과는 구분되는 알고리즘 일치도 지표입니다.
        </p>
      </div>
    `;
  }
});
