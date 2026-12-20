import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const PACKAGE_DIR = path.join(ROOT, "dist", "douyin");
const REPORT_PATH = path.join(ROOT, "dist", "meta", "package-report.json");

const REQUIRED_FILES = [
  "game.js",
  "game.json",
  "project.config.json",
  "config/runtime.json",
  "config/resources.json",
];
const REQUIRED_FILE_SET = new Set(REQUIRED_FILES);
const BUDGETS = Object.freeze({
  firstPackageBytes: 4 * 1024 * 1024,
  totalPackageBytes: 20 * 1024 * 1024,
  categories: Object.freeze({
    code: 1500000,
    config: 200000,
    image: 1500000,
    audio: 1024000,
  }),
});
const EXPECTED_APP_ID = "ttaa97dc2a34e6bc3f02";

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function classify(relativePath) {
  if (relativePath === "game.js") {
    return "code";
  }
  if (relativePath.startsWith("config/")) {
    return "config";
  }
  if (relativePath.startsWith("assets/")) {
    const lower = relativePath.toLowerCase();
    if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
      return "image";
    }
    if (lower.endsWith(".m4a") || lower.endsWith(".mp3") || lower.endsWith(".wav") || lower.endsWith(".aac")) {
      return "audio";
    }
    return "config";
  }
  return "config";
}

function manifestDigest(entries) {
  const canonical = entries.map(({ path: filePath, bytes, sha256: digest }) => ({
    path: filePath,
    bytes,
    sha256: digest,
  }));
  return sha256(JSON.stringify(canonical));
}

async function collectPackageFiles(directory, violations, prefix = "") {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") {
      violations.push("required package directory is missing: dist/douyin");
      return [];
    }
    throw error;
  }

  const files = [];

  for (const entry of entries.sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(
        ...(await collectPackageFiles(absolutePath, violations, relativePath)),
      );
      continue;
    }

    if (entry.isSymbolicLink() || !entry.isFile()) {
      violations.push(`non-regular file is not allowed: ${relativePath}`);
      continue;
    }

    const stats = await lstat(absolutePath);
    const bytes = await readFile(absolutePath);
    files.push({
      path: relativePath,
      category: classify(relativePath),
      bytes: stats.size,
      sha256: sha256(bytes),
      text: bytes.toString("utf8"),
    });
  }

  return files;
}

function validateRelativeResourcePath(relativePath, violations, label) {
  if (typeof relativePath !== "string" || relativePath.length === 0) {
    violations.push(`${label}: every resource path must be a non-empty string`);
    return false;
  }
  if (
    relativePath.includes("\\") ||
    relativePath.startsWith("/") ||
    relativePath.split("/").includes("..") ||
    !relativePath.startsWith("assets/")
  ) {
    violations.push(
      `${label}: resource path must stay under assets/: ${relativePath}`,
    );
    return false;
  }
  return true;
}

async function main() {
  const violations = [];
  const rawFiles = await collectPackageFiles(PACKAGE_DIR, violations);
  const files = rawFiles.map(({ text: _text, ...file }) => file);
  const filesByPath = new Map(rawFiles.map((file) => [file.path, file]));

  for (const requiredPath of REQUIRED_FILES) {
    if (!filesByPath.has(requiredPath)) {
      violations.push(`required file is missing: ${requiredPath}`);
    }
  }

  const parsedJson = new Map();
  for (const configPath of REQUIRED_FILES.filter((filePath) =>
    filePath.endsWith(".json"),
  )) {
    const file = filesByPath.get(configPath);
    if (!file) {
      continue;
    }
    try {
      parsedJson.set(configPath, JSON.parse(file.text));
    } catch (error) {
      violations.push(
        `${configPath}: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }

  const gameScript = filesByPath.get("game.js");
  if (gameScript) {
    if (gameScript.bytes === 0) {
      violations.push("game.js: bundle must not be empty");
    }
    if (/\/\/[#@]\s*sourceMappingURL\s*=/.test(gameScript.text)) {
      violations.push("game.js: sourcemap references are not allowed in the package");
    }
  }

  const gameConfig = parsedJson.get("game.json");
  if (gameConfig && typeof gameConfig === "object" && gameConfig !== null) {
    if (gameConfig.deviceOrientation !== "portrait") {
      violations.push('game.json: deviceOrientation must be "portrait"');
    }
  } else if (parsedJson.has("game.json")) {
    violations.push("game.json: root value must be an object");
  }

  const projectConfig = parsedJson.get("project.config.json");
  if (
    projectConfig &&
    typeof projectConfig === "object" &&
    projectConfig !== null
  ) {
    if (projectConfig.appid !== EXPECTED_APP_ID) {
      violations.push(
        `project.config.json: appid must be ${EXPECTED_APP_ID}`,
      );
    }
    if (projectConfig.compileType !== "game") {
      violations.push('project.config.json: compileType must be "game"');
    }
  } else if (parsedJson.has("project.config.json")) {
    violations.push("project.config.json: root value must be an object");
  }

  const runtimeConfig = parsedJson.get("config/runtime.json");
  const generatedConfigFiles = new Map();
  if (
    runtimeConfig &&
    typeof runtimeConfig === "object" &&
    runtimeConfig !== null
  ) {
    if (runtimeConfig.schemaVersion !== 1) {
      violations.push("config/runtime.json: schemaVersion must be 1");
    }
    if (runtimeConfig.resourcesManifest !== "config/resources.json") {
      violations.push(
        'config/runtime.json: resourcesManifest must be "config/resources.json"',
      );
    }
    if (runtimeConfig.status !== "ready") {
      violations.push('config/runtime.json: status must be "ready"');
    }
    if (
      typeof runtimeConfig.configVersion !== "string" ||
      runtimeConfig.configVersion.length === 0
    ) {
      violations.push("config/runtime.json: configVersion must be a non-empty string");
    }
    if (!/^[0-9a-f]{64}$/.test(runtimeConfig.contentDigest ?? "")) {
      violations.push("config/runtime.json: contentDigest must be a sha256 digest");
    }
    if (typeof runtimeConfig.manifest !== "string") {
      violations.push("config/runtime.json: manifest must be a path string");
    }
    if (!/^[0-9a-f]{64}$/.test(runtimeConfig.manifestSha256 ?? "")) {
      violations.push("config/runtime.json: manifestSha256 must be a sha256 digest");
    }
    if (!runtimeConfig.tables || typeof runtimeConfig.tables !== "object") {
      violations.push("config/runtime.json: tables must be an object");
    } else {
      for (const [tableName, tableRef] of Object.entries(runtimeConfig.tables)) {
        if (
          !tableRef ||
          typeof tableRef !== "object" ||
          typeof tableRef.path !== "string"
        ) {
          violations.push(
            `config/runtime.json: tables.${tableName} has no path`,
          );
          continue;
        }
        generatedConfigFiles.set(tableRef.path, {
          label: `config table ${tableName}`,
          sha256: tableRef.sha256,
          bytes: tableRef.bytes,
        });
      }
    }
    if (runtimeConfig.unconfirmed?.path) {
      generatedConfigFiles.set(runtimeConfig.unconfirmed.path, {
        label: "unconfirmed registry",
        sha256: runtimeConfig.unconfirmed.sha256,
        bytes: runtimeConfig.unconfirmed.bytes,
      });
    }
    if (runtimeConfig.manifest) {
      const manifestFile = filesByPath.get(runtimeConfig.manifest);
      if (!manifestFile) {
        violations.push(
          `required generated config file is missing: ${runtimeConfig.manifest}`,
        );
      } else {
        if (manifestFile.sha256 !== runtimeConfig.manifestSha256) {
          violations.push(
            "config/runtime.json: manifestSha256 does not match manifest file",
          );
        }
        let manifestJson = null;
        try {
          manifestJson = JSON.parse(manifestFile.text);
        } catch (error) {
          violations.push(
            `${runtimeConfig.manifest}: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
          );
        }
        if (manifestJson && typeof manifestJson === "object") {
          if (manifestJson.configVersion !== runtimeConfig.configVersion) {
            violations.push(
              "manifest.json: configVersion differs from config/runtime.json",
            );
          }
          if (manifestJson.contentDigest !== runtimeConfig.contentDigest) {
            violations.push(
              "manifest.json: contentDigest differs from config/runtime.json",
            );
          }
        }
      }
      for (const [generatedPath, expected] of generatedConfigFiles) {
        if (
          !generatedPath.startsWith("config/") ||
          generatedPath.includes("\\") ||
          generatedPath.split("/").includes("..")
        ) {
          violations.push(
            `config/runtime.json: unsafe generated config path: ${generatedPath}`,
          );
          continue;
        }
        const generatedFile = filesByPath.get(generatedPath);
        if (!generatedFile) {
          violations.push(
            `required generated config file is missing: ${generatedPath}`,
          );
          continue;
        }
        if (expected.sha256 && generatedFile.sha256 !== expected.sha256) {
          violations.push(
            `${generatedPath}: sha256 does not match ${expected.label}`,
          );
        }
        if (
          typeof expected.bytes === "number" &&
          generatedFile.bytes !== expected.bytes
        ) {
          violations.push(
            `${generatedPath}: byte size does not match ${expected.label}`,
          );
        }
      }
    }
  } else if (parsedJson.has("config/runtime.json")) {
    violations.push("config/runtime.json: root value must be an object");
  }

  const resourceManifest = parsedJson.get("config/resources.json");
  const declaredResources = new Set();
  const resourceIds = new Set();
  if (
    resourceManifest &&
    typeof resourceManifest === "object" &&
    resourceManifest !== null
  ) {
    if (resourceManifest.schemaVersion !== 2) {
      violations.push("config/resources.json: schemaVersion must be 2");
    }
    if (!Array.isArray(resourceManifest.resources)) {
      violations.push("config/resources.json: resources must be an array");
    } else {
      for (const resource of resourceManifest.resources) {
        if (!resource || typeof resource !== "object") {
          violations.push("config/resources.json: resource entry must be an object");
          continue;
        }
        if (typeof resource.id !== "string" || resource.id.length === 0) {
          violations.push("config/resources.json: resource id is required");
        } else if (resourceIds.has(resource.id)) {
          violations.push(`config/resources.json: duplicate resource id: ${resource.id}`);
        } else {
          resourceIds.add(resource.id);
        }
        if (!["image", "audio", "map-data", "json"].includes(resource.kind)) {
          violations.push(
            `config/resources.json: unsupported resource kind: ${String(resource.kind)}`,
          );
        }
        if (
          !validateRelativeResourcePath(
            resource.path,
            violations,
            "config/resources.json",
          )
        ) {
          continue;
        }
        if (declaredResources.has(resource.path)) {
          violations.push(
            `config/resources.json: duplicate resource entry: ${resource.path}`,
          );
          continue;
        }
        declaredResources.add(resource.path);
        const packaged = filesByPath.get(resource.path);
        if (!packaged) {
          violations.push(
            `declared runtime resource is missing: ${resource.path}`,
          );
          continue;
        }
        if (
          typeof resource.bytes === "number" &&
          packaged.bytes !== resource.bytes
        ) {
          violations.push(
            `${resource.path}: byte size does not match config/resources.json`,
          );
        }
        if (
          typeof resource.sha256 !== "string" ||
          packaged.sha256 !== resource.sha256
        ) {
          violations.push(
            `${resource.path}: sha256 does not match config/resources.json`,
          );
        }
      }
    }
    if (Array.isArray(resourceManifest.files)) {
      const manifestPaths = new Set();
      for (const resourcePath of resourceManifest.files) {
        if (!validateRelativeResourcePath(resourcePath, violations, "config/resources.json files")) {
          continue;
        }
        if (manifestPaths.has(resourcePath)) {
          violations.push(
            `config/resources.json: duplicate files entry: ${resourcePath}`,
          );
        }
        manifestPaths.add(resourcePath);
      }
      for (const resourcePath of manifestPaths) {
        if (!declaredResources.has(resourcePath)) {
          violations.push(
            `config/resources.json: files entry is not declared in resources: ${resourcePath}`,
          );
        }
      }
      for (const resourcePath of declaredResources) {
        if (!manifestPaths.has(resourcePath)) {
          violations.push(
            `config/resources.json: declared resource is missing from files: ${resourcePath}`,
          );
        }
      }
    } else {
      violations.push("config/resources.json: files must be an array");
    }
    if (
      resourceManifest.budgets &&
      typeof resourceManifest.budgets === "object"
    ) {
      for (const [key, value] of Object.entries(BUDGETS.categories)) {
        if (resourceManifest.budgets[`${key}Bytes`] !== value) {
          violations.push(
            `config/resources.json: budgets.${key}Bytes must equal ${value}`,
          );
        }
      }
    } else {
      violations.push("config/resources.json: budgets must be an object");
    }
  } else if (parsedJson.has("config/resources.json")) {
    violations.push("config/resources.json: root value must be an object");
  }

  for (const file of files) {
    if (
      !REQUIRED_FILE_SET.has(file.path) &&
      !declaredResources.has(file.path) &&
      !generatedConfigFiles.has(file.path) &&
      file.path !== runtimeConfig?.manifest
    ) {
      violations.push(`file is not in the package allowlist: ${file.path}`);
    }
  }

  const categories = {
    code: { fileCount: 0, bytes: 0 },
    config: { fileCount: 0, bytes: 0 },
    image: { fileCount: 0, bytes: 0 },
    audio: { fileCount: 0, bytes: 0 },
  };
  for (const file of files) {
    categories[file.category].fileCount += 1;
    categories[file.category].bytes += file.bytes;
  }

  const categoryBudgets = {};
  for (const [category, budget] of Object.entries(BUDGETS.categories)) {
    const actual = categories[category].bytes;
    categoryBudgets[category] = {
      budgetBytes: budget,
      actualBytes: actual,
      deltaBytes: budget - actual,
      withinBudget: actual <= budget,
    };
    if (actual > budget) {
      violations.push(
        `package category ${category} exceeds budget: ${actual} > ${budget} bytes`,
      );
    }
  }

  const totalBytes = files.reduce((total, file) => total + file.bytes, 0);
  if (totalBytes > BUDGETS.firstPackageBytes) {
    violations.push(
      `package exceeds first-package budget: ${totalBytes} > ${BUDGETS.firstPackageBytes} bytes`,
    );
  }
  if (totalBytes > BUDGETS.totalPackageBytes) {
    violations.push(
      `package exceeds total-package budget: ${totalBytes} > ${BUDGETS.totalPackageBytes} bytes`,
    );
  }

  const status = violations.length === 0 ? "pass" : "fail";
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status,
    packageDir: "dist/douyin",
    budgets: BUDGETS,
    categoryBudgets,
    totals: {
      fileCount: files.length,
      bytes: totalBytes,
      sha256: manifestDigest(files),
    },
    categories,
    declaredResources: [...declaredResources].sort(),
    resources: Array.isArray(resourceManifest?.resources)
      ? resourceManifest.resources.map((resource) => ({
          id: resource.id,
          kind: resource.kind,
          path: resource.path,
          bytes: resource.bytes,
          sha256: resource.sha256,
          category: classify(resource.path),
        }))
      : [],
    files,
    violations,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(
    REPORT_PATH,
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8",
  );

  if (status === "pass") {
    console.log(
      `package:check PASS (${files.length} files, ${totalBytes} bytes, sha256 ${report.totals.sha256})`,
    );
    return;
  }

  console.error("package:check FAIL");
  for (const violation of violations) {
    console.error(`- ${violation}`);
  }
  process.exitCode = 1;
}

await main();
