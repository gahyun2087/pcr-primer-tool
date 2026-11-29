/**
 * Primer3 WebAssembly (WASM) Runtime Manager
 * - Supports self-hosted binaries in ./vendor/primer3/ (for offline/zero-CDN GitHub Pages hosting)
 * - Seamlessly falls back to Biowasm static distribution if local binaries are not yet downloaded
 * - Automatically detects mounted primer3_config thermodynamic parameter path in WASM virtual FS
 */

import { formatBoulderInput, parseBoulderOutput, extractPrimerPairs } from "./boulder-io.js";

let cliInstance = null;
let initPromise = null;
let engineMetadata = {
  sourceMode: "초기화 전",
  thermoParamsPath: null,
  useThermoAlignment: true,
  version: "Primer3 v2.5.0 (WASM)"
};

function loadScriptAsync(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && window.Aioli) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(script);
  });
}

async function checkLocalWasmExists() {
  try {
    const res = await fetch("./vendor/primer3/primer3.wasm", { method: "HEAD", cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

async function detectThermoConfigPath(cli) {
  const candidates = [
    "/primer3_config/",
    "/usr/local/share/primer3_config/",
    "/opt/primer3_config/",
    "./primer3_config/"
  ];

  for (const path of candidates) {
    try {
      const probeInput = formatBoulderInput({
        SEQUENCE_ID: "thermo_probe",
        SEQUENCE_TEMPLATE: "GCTTGCATGCCTGCAGGTCGACTCTAGAGGATCCCCGGGTACCGAGCTCGAATTCGCCCTATAGTGAGTCGTATTACAATTCACTGGCCGTCGTTTTACAACGTCGTGACTGGGAAAACCCTGGCGTTACCCAACTTAATCGCCTTGCAGCACATCCCCCTTTCGCCAGCTGGCGTAATAGCGAAGAGGCCCGCACCGATCGCCCTTCCCAACAGTTGCGCAGCCTGAATGGCGAATGGCGCCTGATGCGGTAT",
        PRIMER_TASK: "generic",
        PRIMER_PICK_LEFT_PRIMER: 1,
        PRIMER_PICK_RIGHT_PRIMER: 1,
        PRIMER_THERMODYNAMIC_OLIGO_ALIGNMENT: 1,
        PRIMER_THERMODYNAMIC_PARAMETERS_PATH: path,
        PRIMER_NUM_RETURN: 1
      });
      await cli.fs.writeFile("probe_thermo.txt", probeInput);
      const res = await cli.exec("primer3_core probe_thermo.txt");
      const parsed = parseBoulderOutput(res.stdout);
      if (!parsed.PRIMER_ERROR) {
        return { path, useThermo: true };
      }
    } catch {
      // Try next candidate path
    }
  }

  return { path: null, useThermo: false };
}

export async function initPrimer3Engine(onStatusChange = null) {
  if (cliInstance) return { cli: cliInstance, meta: engineMetadata };
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const startTime = performance.now();
    if (onStatusChange) onStatusChange("loading", "Primer3 WebAssembly 엔진 로딩 중...");

    const hasLocal = await checkLocalWasmExists();

    if (!window.Aioli) {
      if (hasLocal) {
        await loadScriptAsync("./vendor/primer3/aioli.js");
      } else {
        try {
          await loadScriptAsync("./vendor/primer3/aioli.js");
        } catch {
          await loadScriptAsync("https://biowasm.com/cdn/v3/aioli.js");
        }
      }
    }

    if (!window.Aioli) {
      throw new Error("Aioli WASM 런타임을 로드할 수 없습니다. 네트워크 연결 또는 vendor/primer3/ 파일을 확인하세요.");
    }

    let cli;
    if (hasLocal) {
      const localPrefix = new URL("./vendor/primer3", window.location.href).href;
      cli = await new window.Aioli([
        { tool: "primer3", version: "2.5.0", urlPrefix: localPrefix }
      ]);
      engineMetadata.sourceMode = "Self-Hosted Repository WASM (./vendor/primer3/)";
    } else {
      cli = await new window.Aioli(["primer3/2.5.0"]);
      engineMetadata.sourceMode = "Biowasm Static WASM (primer3/2.5.0)";
    }

    const thermoProbe = await detectThermoConfigPath(cli);
    engineMetadata.thermoParamsPath = thermoProbe.path;
    engineMetadata.useThermoAlignment = thermoProbe.useThermo;

    cliInstance = cli;
    const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);
    if (onStatusChange) {
      onStatusChange(
        "ready",
        `Primer3 WASM 준비 완료 (${elapsed}초 · ${engineMetadata.sourceMode})`
      );
    }

    return { cli: cliInstance, meta: engineMetadata };
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    if (onStatusChange) onStatusChange("error", `Primer3 초기화 오류: ${err.message}`);
    throw err;
  }
}

export function getEngineMetadata() {
  return { ...engineMetadata };
}

/**
 * Executes primer3_core with given Boulder-IO parameters.
 */
export async function runPrimer3(params) {
  const { cli, meta } = await initPrimer3Engine();

  const fullParams = { ...params };
  if (meta.useThermoAlignment && meta.thermoParamsPath) {
    fullParams.PRIMER_THERMODYNAMIC_OLIGO_ALIGNMENT = 1;
    fullParams.PRIMER_THERMODYNAMIC_PARAMETERS_PATH = meta.thermoParamsPath;
  } else {
    fullParams.PRIMER_THERMODYNAMIC_OLIGO_ALIGNMENT = 0;
  }

  const inputFileName = `p3_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`;
  const boulderStr = formatBoulderInput(fullParams);

  await cli.fs.writeFile(inputFileName, boulderStr);
  const execRes = await cli.exec(`primer3_core ${inputFileName}`);

  const rawStdout = execRes.stdout || "";
  const rawStderr = execRes.stderr || "";
  const parsed = parseBoulderOutput(rawStdout);
  const pairs = extractPrimerPairs(parsed);

  return {
    rawInput: boulderStr,
    rawStdout,
    rawStderr,
    parsed,
    pairs,
    engineMeta: { ...meta }
  };
}
