/**
 * Primer3 WebAssembly (WASM) Runtime Manager (v4)
 * - Correctly sets Aioli v3 `urlPrefix` to CDN root ("https://biowasm.com/cdn/v3")
 *   so Aioli resolves `${urlPrefix}/${tool}/${version}/${program}.js`
 *   -> "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3_core.js"
 * - Uses CORS-simple probes (no custom Range header) to avoid preflight blocks
 * - Supports self-hosted binaries in ./vendor/primer3/ when manifest.json installed=true
 */

import { formatBoulderInput, parseBoulderOutput, extractPrimerPairs } from "./boulder-io.js";

let cliInstance = null;
let initPromise = null;
let engineMetadata = {
  sourceMode: "초기화 전",
  thermoParamsPath: null,
  useThermoAlignment: true,
  version: "Primer3 (WASM)"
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
    script.onerror = () => reject(new Error(`스크립트 로드 실패: ${src}`));
    document.head.appendChild(script);
  });
}

async function probeUrlSimple(url) {
  try {
    const res = await fetch(url, { method: "HEAD" });
    if (res.ok) return true;
  } catch {
    // Fallback to CORS-simple GET (no custom headers)
  }
  try {
    const res = await fetch(url, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

async function checkLocalManifest() {
  try {
    const res = await fetch("./vendor/primer3/manifest.json", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.installed === true) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

async function findThermoDirInFs(cli, dir = "/", depth = 0) {
  if (depth > 3) return null;
  try {
    const entries = await cli.fs.readdir(dir);
    for (const entry of entries) {
      if (entry === "." || entry === "..") continue;
      const full = dir === "/" ? `/${entry}` : `${dir}/${entry}`;
      if (entry === "primer3_config") {
        return `${full}/`;
      }
      const nested = await findThermoDirInFs(cli, full, depth + 1);
      if (nested) return nested;
    }
  } catch {
    // Ignore non-directory entries
  }
  return null;
}

async function detectThermoConfigPath(cli) {
  const discoveredDir = await findThermoDirInFs(cli, "/", 0);
  const candidates = [
    ...(discoveredDir ? [discoveredDir] : []),
    "/primer3_config/",
    "/primer3/primer3_config/",
    "/usr/local/share/primer3_config/",
    "/opt/primer3_config/",
    "./primer3_config/"
  ];

  for (const path of candidates) {
    try {
      const probeInput = formatBoulderInput({
        SEQUENCE_ID: "thermo_probe",
        SEQUENCE_TEMPLATE:
          "GCTTGCATGCCTGCAGGTCGACTCTAGAGGATCCCCGGGTACCGAGCTCGAATTCGCCCTATAGTGAGTCGTATTACAATTCACTGGCCGTCGTTTTACAACGTCGTGACTGGGAAAACCCTGGCGTTACCCAACTTAATCGCCTTGCAGCACATCCCCCTTTCGCCAGCTGGCGTAATAGCGAAGAGGCCCGCACCGATCGCCCTTCCCAACAGTTGCGCAGCCTGAATGGCGAATGGCGCCTGATGCGGTAT",
        PRIMER_TASK: "generic",
        PRIMER_PICK_LEFT_PRIMER: 1,
        PRIMER_PICK_RIGHT_PRIMER: 1,
        PRIMER_THERMODYNAMIC_OLIGO_ALIGNMENT: 1,
        PRIMER_THERMODYNAMIC_PARAMETERS_PATH: path,
        PRIMER_NUM_RETURN: 1
      });
      await cli.fs.writeFile("probe_thermo.txt", probeInput);
      const res = await cli.exec("primer3_core probe_thermo.txt");
      const stdoutStr = typeof res === "string" ? res : res?.stdout || "";
      const parsed = parseBoulderOutput(stdoutStr);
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

    const localManifest = await checkLocalManifest();

    if (!window.Aioli) {
      if (localManifest) {
        await loadScriptAsync("./vendor/primer3/aioli.js");
      } else {
        await loadScriptAsync("https://biowasm.com/cdn/v3/aioli.js");
      }
    }

    if (!window.Aioli) {
      throw new Error("Aioli WASM 런타임을 로드할 수 없습니다.");
    }

    let selectedConfig = null;

    if (localManifest) {
      // Aioli appends `/${tool}/${version}/${program}.js` to `urlPrefix`
      const localRoot = new URL("./vendor", window.location.href).href.replace(/\/$/, "");
      const prog = localManifest.program || "primer3_core";
      const ver = localManifest.version || "2.5.0";
      selectedConfig = {
        tool: "primer3",
        version: ver,
        program: prog,
        urlPrefix: localRoot,
        label: `Self-Hosted Repository WASM (./vendor/primer3/${ver}/${prog}.wasm)`
      };
    } else {
      // Aioli v3 constructs `${urlPrefix}/${tool}/${version}/${program}.js`
      // So `urlPrefix` MUST be the CDN root "https://biowasm.com/cdn/v3" (without /primer3/2.5.0!)
      const remoteCandidates = [
        {
          tool: "primer3",
          version: "2.5.0",
          program: "primer3_core",
          urlPrefix: "https://biowasm.com/cdn/v3"
        },
        {
          tool: "primer3",
          version: "2.6.1",
          program: "primer3_core",
          urlPrefix: "https://biowasm.com/cdn/v3"
        },
        {
          tool: "primer3",
          version: "2.6.0",
          program: "primer3_core",
          urlPrefix: "https://biowasm.com/cdn/v3"
        },
        {
          tool: "primer3",
          version: "2.5.0",
          program: "primer3",
          urlPrefix: "https://biowasm.com/cdn/v3"
        }
      ];

      for (const cand of remoteCandidates) {
        const scriptUrl = `${cand.urlPrefix}/${cand.tool}/${cand.version}/${cand.program}.js`;
        const ok = await probeUrlSimple(scriptUrl);
        if (ok) {
          selectedConfig = {
            ...cand,
            label: `Biowasm WASM (${cand.tool} v${cand.version} · ${cand.program})`
          };
          break;
        }
      }

      if (!selectedConfig) {
        selectedConfig = {
          tool: "primer3",
          version: "2.5.0",
          program: "primer3_core",
          urlPrefix: "https://biowasm.com/cdn/v3",
          label: "Biowasm WASM (primer3 v2.5.0 · primer3_core)"
        };
      }
    }

    const cli = await new window.Aioli([
      {
        tool: selectedConfig.tool,
        version: selectedConfig.version,
        program: selectedConfig.program,
        urlPrefix: selectedConfig.urlPrefix
      }
    ]);

    engineMetadata.sourceMode = selectedConfig.label;
    engineMetadata.version = `Primer3 v${selectedConfig.version} (WASM)`;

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

  const rawStdout = typeof execRes === "string" ? execRes : execRes?.stdout || "";
  const rawStderr = typeof execRes === "object" && execRes !== null ? execRes.stderr || "" : "";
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
