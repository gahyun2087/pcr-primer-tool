# PCR Primer Design & Evaluation Tool

별도의 백엔드 서버나 Python 설치 없이 **웹 브라우저에서 직접 실행되는 PCR 프라이머 분석 · 설계 · 평가 도구**입니다.  
실제 **Primer3 (`primer3_core` v2.5.0) WebAssembly** 엔진을 내장하여 GitHub Pages에서 정적 웹사이트로 즉시 배포할 수 있습니다.

---

## 주요 기능

### 1. 기존 프라이머 분석 (Primer Analysis)
* **입력**: Target DNA Sequence (FASTA 지원), Forward Primer (`5' → 3'`), Reverse Primer (`5' → 3'`)
* **분석 항목**:
  * DNA 서열 유효성 및 IUPAC 염기 검증
  * Reverse Primer의 정확한 역상보(Reverse Complement) 변환
  * Target DNA 내 1-based 결합 좌표 탐색, 다중 결합(비특이 결합) 탐지, 불일치(Mismatch) 및 3' 말단 불일치 진단
  * 예상 PCR 산물(Amplicon) 길이 계산 및 서열 구간 시각화
  * **Primer3 (`PRIMER_TASK=check_primers`)** 기반 SantaLucia (1998) Nearest-Neighbor $T_m$, GC%, Hairpin $T_m$, Homodimer(Self-Any/Self-End), Heterodimer(Pair-Any/Pair-End) 계산
  * Hairpin · Homodimer · Heterodimer 상보 염기쌍 결합 도식 시각화

### 2. 신규 프라이머 후보 설계 (Primer Design)
* **입력**: Target DNA Sequence, Primer Length 범위(Min/Opt/Max), GC% 범위, $T_m$ 범위, 최대 $\Delta T_m$, PCR Product Size 범위, 생성할 후보 개수(1–20개), 선택적 Target/Excluded 구간
* **처리**: 임의의 규칙이 아닌 실제 **Primer3 (`PRIMER_TASK=generic`)** 설계 알고리즘을 실행하여 최적 후보 쌍을 Penalty 점수 순으로 정렬
* **연계 기능**: 설계된 후보 행에서 **정밀 분석** 버튼을 클릭하면 기능 1 탭으로 서열이 자동 전달되어 2차 구조 및 Amplicon 상세 분석을 즉시 수행

### 3. 논문 프라이머 기반 Blind 설계 평가 (Primer Evaluation)
* **검증된 논문 벤치마크 데이터셋 내장** (`data/benchmark_primers.json`):
  1. SARS-CoV-2 N Gene — US CDC `2019-nCoV_N1` (Lu et al., *Emerg Infect Dis*, 2020)
  2. SARS-CoV-2 N Gene — US CDC `2019-nCoV_N2` (Lu et al., *Emerg Infect Dis*, 2020)
  3. SARS-CoV-2 E Gene — Charité/WHO `E_Sarbeco` (Corman et al., *Euro Surveill*, 2020)
  4. Human `ACTB` Reference Gene — PrimerBank `4501885a1` (Spandidos et al., *Nucleic Acids Res*, 2010)
  5. Human `GAPDH` Reference Gene — PrimerBank `378404907c1` (Spandidos et al., *Nucleic Acids Res*, 2010)
* **Blind 평가 절차**: 논문 프라이머 서열을 숨긴 채 Target DNA와 일반 범위 조건만 Primer3에 입력하여 상위 10개 후보를 생성한 뒤, 실제 논문 프라이머와의 **100% 정확 일치 순위** 및 **Top-1 / Top-5 / Top-10 Inclusion Rate**를 산출합니다.

---

## Primer3 엔진과 자체 JavaScript 모듈의 역할 구분

| 구분 | 담당 파일 | 수행 알고리즘 및 기능 |
| :--- | :--- | :--- |
| **Primer3 WASM 엔진** | `js/primer3-engine.js`<br>`js/boulder-io.js` | • `PRIMER_TASK=generic` 기반 실제 프라이머 후보 탐색 및 Penalty 순위화<br>• `PRIMER_TASK=check_primers` 기반 SantaLucia (1998) $T_m$, Hairpin $T_m$, Self-Any/End, Pair-Any/End 열역학 계산 |
| **자체 JavaScript 모듈** | `js/seq-utils.js`<br>`js/analyzer.js`<br>`js/designer.js`<br>`js/evaluator.js` | • FASTA 파싱, 염기 유효성 검증, Reverse Complement 변환<br>• Target DNA 내 1-based 결합 좌표 및 Mismatch/3' 말단 오류 탐지<br>• Amplicon 구간 추출 및 Hairpin/Dimer 상보 결합 ASCII 도식 렌더링<br>• 논문 벤치마크 Blind 평가 및 Top-1/5/10 Inclusion Rate 통계 산출 |

---

## GitHub 저장소 업로드 및 GitHub Pages 배포 방법

1. 압축을 해제한 폴더 내 모든 파일을 본인의 GitHub 저장소(`pcr-primer-tool` 등)에 업로드(Push)합니다.
2. *(선택 권장)* 외부 CDN 의존성을 완전히 제거하고 저장소 자체에서 WASM 바이너리를 서빙하려면 아래 스크립트를 한 번 실행한 뒤 `vendor/primer3/` 폴더를 함께 커밋합니다:
   * **Windows PowerShell**: `.\scripts\fetch_wasm.ps1`
   * **macOS / Linux**: `bash ./scripts/fetch_wasm.sh`
3. GitHub 저장소 상단 **Settings → Pages** 메뉴로 이동합니다.
4. **Source**를 `Deploy from a branch`로 선택하고, 브랜치를 `main` (폴더: `/ (root)`)으로 지정한 뒤 **Save**를 누릅니다.
5. 약 1~2분 후 생성되는 `https://<사용자아이디>.github.io/<저장소이름>/` 링크로 접속하면 별도 설치 없이 바로 사용할 수 있습니다.
