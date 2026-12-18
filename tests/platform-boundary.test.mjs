import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const SRC_DIR = path.join(ROOT, "src");
const DOUYIN_DIR = path.join(SRC_DIR, "platform", "douyin");

const RAW_HOST_PATTERNS = [
  /\btt\s*\./,
  /\btt\s*\[/,
  /declare\s+const\s+tt\b/,
];

async function listTsFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = prefix
      ? `${prefix}/${entry.name}`
      : entry.name;
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(
        ...(await listTsFiles(absolutePath, relativePath)),
      );
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push({ relativePath, absolutePath });
    }
  }
  return files;
}

test("raw tt calls stay inside the Douyin adapter directory", async () => {
  const files = await listTsFiles(SRC_DIR);
  const violations = [];
  for (const file of files) {
    const normalized = file.relativePath.replaceAll("\\", "/");
    if (normalized.startsWith("platform/douyin/")) {
      continue;
    }
    const content = await readFile(file.absolutePath, "utf8");
    for (const pattern of RAW_HOST_PATTERNS) {
      if (pattern.test(content)) {
        violations.push(`${normalized} matches ${pattern}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("Douyin adapter is the only src module touching the raw host", async () => {
  const adapterFiles = await listTsFiles(DOUYIN_DIR);
  assert.ok(adapterFiles.length >= 1);
  const contents = await Promise.all(
    adapterFiles.map((file) => readFile(file.absolutePath, "utf8")),
  );
  assert.ok(contents.some((content) => /\btt\./.test(content)));
});

test("core modules depend on the unified platform interface only", async () => {
  const files = await listTsFiles(path.join(SRC_DIR, "core"));
  const violations = [];
  for (const file of files) {
    const content = await readFile(file.absolutePath, "utf8");
    if (/platform\/douyin/.test(content)) {
      violations.push(file.relativePath);
    }
    for (const pattern of RAW_HOST_PATTERNS) {
      if (pattern.test(content)) {
        violations.push(`${file.relativePath} matches ${pattern}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});
