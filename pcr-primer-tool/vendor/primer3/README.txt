Primer3 WebAssembly (WASM) Self-Hosting Directory
==================================================

이 폴더(`vendor/primer3/`)에 다음 4개 파일을 배치하면 외부 CDN 연결 없이
GitHub Pages 저장소 자체에서 Primer3 v2.5.0 엔진을 100% 독립적으로 서빙합니다:
  1. aioli.js
  2. primer3.js
  3. primer3.wasm
  4. primer3.data

자동 다운로드 스크립트 실행 방법:
- Windows (PowerShell):  .\scripts\fetch_wasm.ps1
- macOS / Linux (Bash):  bash ./scripts/fetch_wasm.sh

참고: 위 파일들을 아직 다운로드하지 않은 상태에서도 웹사이트는 자동으로
Biowasm 정적 배포 경로에서 Primer3 WASM을 로드하여 즉시 정상 작동합니다.
