import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(ROOT, "dist");
const PACKAGE_DIR = path.join(DIST_DIR, "douyin");
const META_DIR = path.join(DIST_DIR, "meta");

const STATIC_FILES = [
  ["platform/douyin/game.json", "game.json"],
  ["platform/douyin/project.config.json", "project.config.json"],
  ["config/resources.json", "config/resources.json"],
];

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function manifestDigest(entries) {
  const canonical = entries.map(({ path: filePath, bytes, sha256: digest }) => ({
    path: filePath,
    bytes,
    sha256: digest,
  }));
  return sha256(JSON.stringify(canonical));
}

async function listFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries.sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      files.push(
        ...(await listFiles(path.join(directory, entry.name), relativePath)),
      );
      continue;
    }

    if (!entry.isFile()) {
      throw new Error(`Unsupported output entry: ${relativePath}`);
    }

    const absolutePath = path.join(directory, entry.name);
    const bytes = await readFile(absolutePath);
    files.push({
      path: relativePath,
      bytes: bytes.byteLength,
      sha256: sha256(bytes),
    });
  }

  return files;
}

function classify(filePath) {
  if (filePath === "game.js") {
    return "runtime";
  }
  if (filePath.startsWith("assets/")) {
    return "resources";
  }
  return "config";
}

async function readPackageVersion(packageName) {
  try {
    const packageJsonPath = path.join(
      ROOT,
      "node_modules",
      packageName,
      "package.json",
    );
    const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));
    return typeof packageJson.version === "string" ? packageJson.version : null;
  } catch {
    return null;
  }
}

function readGitInfo() {
  try {
    const commit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const status = execFileSync("git", ["status", "--porcelain"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();

    return {
      commit,
      dirty: status.length > 0,
    };
  } catch {
    return {
      commit: null,
      dirty: null,
    };
  }
}

function readNpmVersion() {
  const userAgent = process.env.npm_config_user_agent ?? "";
  const match = /(?:^|\s)npm\/([^\s]+)/.exec(userAgent);
  return match ? match[1] : null;
}

async function cleanDirectory(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await cleanDirectory(entryPath);
      try {
        await rmdir(entryPath);
      } catch (error) {
        if (!error || !["EBUSY", "EPERM", "ENOTEMPTY"].includes(error.code)) {
          throw error;
        }
      }
      continue;
    }
    await rm(entryPath, { force: true });
  }
}

async function main() {
  await cleanDirectory(DIST_DIR);
  await mkdir(META_DIR, { recursive: true });

  const bundlePath = path.join(PACKAGE_DIR, "game.js");
  const temporarySourcemapPath = path.join(PACKAGE_DIR, "game.js.map");
  const sourcemapPath = path.join(META_DIR, "game.js.map");

  const packageJson = JSON.parse(
    await readFile(path.join(ROOT, "package.json"), "utf8"),
  );
  const clientVersion =
    typeof packageJson.version === "string" ? packageJson.version : "";

  await build({
    absWorkingDir: ROOT,
    entryPoints: ["src/main.ts"],
    outfile: bundlePath,
    define: {
      __APP_VERSION__: JSON.stringify(clientVersion),
    },
    bundle: true,
    format: "iife",
    target: ["es2017"],
    platform: "browser",
    charset: "utf8",
    sourcemap: "external",
    sourcesContent: true,
    legalComments: "none",
    minifyWhitespace: true,
    minifySyntax: true,
    minifyIdentifiers: true,
    logLevel: "info",
  });

  const bundleText = await readFile(bundlePath, "utf8");
  if (/sourceMappingURL\s*=/.test(bundleText)) {
    throw new Error("game.js must not reference a sourcemap");
  }

  await rename(temporarySourcemapPath, sourcemapPath);

  for (const [sourceRelativePath, outputRelativePath] of STATIC_FILES) {
    const sourcePath = path.join(ROOT, sourceRelativePath);
    const outputPath = path.join(PACKAGE_DIR, outputRelativePath);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await copyFile(sourcePath, outputPath);
  }

  const runtimeSourcePath = path.join(ROOT, "config", "runtime.json");
  const runtimeConfig = JSON.parse(await readFile(runtimeSourcePath, "utf8"));
  if (
    runtimeConfig.schemaVersion !== 1 ||
    typeof runtimeConfig.configVersion !== "string" ||
    runtimeConfig.status !== "ready"
  ) {
    throw new Error("config/runtime.json is not a ready generated config index");
  }
  const configCopyList = [
    { source: "config/runtime.json", expectedSha256: null, expectedBytes: null },
    {
      source: runtimeConfig.manifest,
      expectedSha256: runtimeConfig.manifestSha256,
      expectedBytes: null,
    },
    {
      source: runtimeConfig.unconfirmed?.path,
      expectedSha256: runtimeConfig.unconfirmed?.sha256 ?? null,
      expectedBytes: runtimeConfig.unconfirmed?.bytes ?? null,
    },
  ];
  for (const [tableName, tableRef] of Object.entries(
    runtimeConfig.tables ?? {},
  )) {
    if (typeof tableRef?.path !== "string") {
      throw new Error(`config/runtime.json table ${tableName} has no path`);
    }
    configCopyList.push({
      source: tableRef.path,
      expectedSha256: tableRef.sha256 ?? null,
      expectedBytes: tableRef.bytes ?? null,
    });
  }
  for (const entry of configCopyList) {
    if (typeof entry.source !== "string") continue;
    if (
      !entry.source.startsWith("config/") ||
      entry.source.includes("\\") ||
      entry.source.split("/").includes("..")
    ) {
      throw new Error(`config path is not allowed: ${entry.source}`);
    }
    const sourcePath = path.join(ROOT, entry.source);
    const bytes = await readFile(sourcePath);
    if (
      entry.expectedSha256 !== null &&
      sha256(bytes) !== entry.expectedSha256
    ) {
      throw new Error(`config artifact digest mismatch: ${entry.source}`);
    }
    if (
      entry.expectedBytes !== null &&
      bytes.byteLength !== entry.expectedBytes
    ) {
      throw new Error(`config artifact size mismatch: ${entry.source}`);
    }
    const outputPath = path.join(PACKAGE_DIR, entry.source);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await copyFile(sourcePath, outputPath);
  }

  const resourceManifest = JSON.parse(
    await readFile(path.join(ROOT, "config", "resources.json"), "utf8"),
  );
  if (
    resourceManifest.schemaVersion !== 2 ||
    !Array.isArray(resourceManifest.resources)
  ) {
    throw new Error("config/resources.json is not a schemaVersion 2 resource manifest");
  }
  for (const resource of resourceManifest.resources) {
    if (
      typeof resource?.path !== "string" ||
      !resource.path.startsWith("assets/") ||
      resource.path.includes("\\") ||
      resource.path.split("/").includes("..")
    ) {
      throw new Error(`resource path is not allowed: ${resource?.path}`);
    }
    const sourcePath = path.join(ROOT, resource.path);
    const bytes = await readFile(sourcePath);
    if (bytes.byteLength !== resource.bytes) {
      throw new Error(`resource size mismatch: ${resource.path}`);
    }
    if (sha256(bytes) !== resource.sha256) {
      throw new Error(`resource digest mismatch: ${resource.path}`);
    }
    const outputPath = path.join(PACKAGE_DIR, resource.path);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await copyFile(sourcePath, outputPath);
  }

  const packageFiles = await listFiles(PACKAGE_DIR);
  const runtimeFiles = packageFiles.filter(
    (file) => classify(file.path) === "runtime",
  );
  const configFiles = packageFiles.filter(
    (file) => classify(file.path) === "config",
  );
  const resourceFiles = packageFiles.filter(
    (file) => classify(file.path) === "resources",
  );

  const runtime = {
    bytes: runtimeFiles.reduce((total, file) => total + file.bytes, 0),
    sha256: manifestDigest(runtimeFiles),
  };
  const config = {
    bytes: configFiles.reduce((total, file) => total + file.bytes, 0),
    sha256: manifestDigest(configFiles),
  };
  const resources = {
    bytes: resourceFiles.reduce((total, file) => total + file.bytes, 0),
    sha256: manifestDigest(resourceFiles),
  };
  const packageArtifact = {
    fileCount: packageFiles.length,
    bytes: packageFiles.reduce((total, file) => total + file.bytes, 0),
    sha256: manifestDigest(packageFiles),
  };

  const metadata = {
    schemaVersion: 1,
    builtAt: new Date().toISOString(),
    git: readGitInfo(),
    toolchain: {
      node: process.version,
      npm: readNpmVersion(),
      typescript: await readPackageVersion("typescript"),
      esbuild: await readPackageVersion("esbuild"),
    },
    config: {
      version: runtimeConfig.configVersion ?? null,
      contentDigest: runtimeConfig.contentDigest ?? null,
      manifestSha256: runtimeConfig.manifestSha256 ?? null,
      digest: config.sha256,
    },
    artifacts: {
      runtime,
      config,
      resources,
      package: packageArtifact,
    },
    sourcemap: toPosix(path.relative(ROOT, sourcemapPath)),
  };

  await writeFile(
    path.join(META_DIR, "build-meta.json"),
    `${JSON.stringify(metadata, null, 2)}\n`,
    "utf8",
  );

  console.log(
    `build:douyin PASS (${packageArtifact.fileCount} files, ${packageArtifact.bytes} bytes, package sha256 ${packageArtifact.sha256})`,
  );
}

await main();
