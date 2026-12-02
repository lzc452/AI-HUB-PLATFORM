/**
 * C02 前端独立契约快照校验（只读，不回连 SERVER）。
 *
 * 用法：`node scripts/contracts-snapshot-verify.mjs`
 *
 * 校验项：
 *   1. manifest 存在且 schemaVersion=1、kind=contracts-snapshot；
 *   2. 清单内每个快照文件存在，SHA256 与大小一致；
 *   3. 快照目录无未登记的运行时 `.ts`（保留类测试件仅告警）；
 *   4. 快照 `index.ts` 的值/类型导出集合与 manifest 一致；
 *   5. manifest masterFingerprint 自洽。
 *
 * 退出码：0 全部通过；1 存在不一致。
 * 本脚本不读取主副本、不引用 SERVER 源码，可在前端独立构建中运行。
 */

import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

const CONFIG = {
  snapshotDir: path.join(repoRoot, "src", "contracts-snapshot"),
  manifestPath: path.join(repoRoot, "src", "contracts-snapshot", "manifest.json"),
};

const RETAINED_PATTERNS = [/\.test\.ts$/, /\.d\.ts$/];

function sha256Bytes(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function toPosix(relPath) {
  return relPath.replaceAll("\\", "/");
}

function isRetainedNonRuntimeFile(relPath) {
  return RETAINED_PATTERNS.some((pattern) => pattern.test(relPath));
}

async function walkTsFiles(dir) {
  const results = [];
  async function walk(current, relBase) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (["node_modules", "dist", ".turbo"].includes(entry.name)) continue;
        await walk(path.join(current, entry.name), path.join(relBase, entry.name));
        continue;
      }
      if (entry.isFile() && entry.name.endsWith(".ts")) {
        results.push(path.join(relBase, entry.name));
      }
    }
  }
  await walk(dir, "");
  return results.sort();
}

function parseIndexExports(source) {
  const collect = (keyword) => {
    const members = [];
    const regex = new RegExp(
      `export\\s+${keyword}\\s*\\{([\\s\\S]*?)\\}\\s*from\\s*"[^"]+";`,
      "g",
    );
    let match;
    while ((match = regex.exec(source)) !== null) {
      for (const raw of match[1].split(",")) {
        const name = raw.trim();
        if (name) members.push(name);
      }
    }
    return members;
  };
  return { value: collect(""), type: collect("type") };
}

function fingerprintFiles(files) {
  const canonical = JSON.stringify(
    files
      .map((file) => ({ p: file.path, h: file.sha256, s: file.size }))
      .sort((a, b) => a.p.localeCompare(b.p)),
  );
  return sha256Bytes(Buffer.from(canonical, "utf8"));
}

function setEqual(a, b) {
  return a.length === b.length && a.every((item) => b.includes(item));
}

async function verify() {
  const failures = [];
  const warnings = [];
  let fileCount = 0;

  let manifest;
  try {
    manifest = JSON.parse(await readFile(CONFIG.manifestPath, "utf8"));
  } catch (error) {
    failures.push(`manifest 无法读取：${error.message}`);
    return { failures, warnings, fileCount };
  }

  if (manifest.schemaVersion !== 1) {
    failures.push(`manifest.schemaVersion 异常：${manifest.schemaVersion}`);
  }
  if (manifest.kind !== "contracts-snapshot") {
    failures.push(`manifest.kind 异常：${manifest.kind}`);
  }
  fileCount = manifest.files.length;

  const manifestFiles = new Map(manifest.files.map((file) => [file.path, file]));

  for (const file of manifest.files) {
    const abs = path.join(CONFIG.snapshotDir, file.path);
    let buffer;
    try {
      buffer = await readFile(abs);
    } catch {
      failures.push(`快照文件缺失：${file.path}`);
      continue;
    }
    const actual = { sha256: sha256Bytes(buffer), size: buffer.byteLength };
    if (actual.sha256 !== file.sha256) failures.push(`SHA256 不一致：${file.path}`);
    if (actual.size !== file.size) {
      failures.push(`大小不一致：${file.path}（manifest=${file.size}，实际=${actual.size}）`);
    }
  }

  const existingRels = (await walkTsFiles(CONFIG.snapshotDir)).map(toPosix);
  for (const rel of existingRels) {
    if (isRetainedNonRuntimeFile(rel)) {
      warnings.push(`保留非运行时文件：${rel}`);
      continue;
    }
    if (!manifestFiles.has(rel)) failures.push(`存在未登记的运行时快照文件：${rel}`);
  }

  try {
    const indexSource = await readFile(
      path.join(CONFIG.snapshotDir, "index.ts"),
      "utf8",
    );
    const snapshotExports = parseIndexExports(indexSource);
    if (!setEqual(snapshotExports.value, manifest.exports.value)) {
      failures.push("值导出集合与 manifest 不一致");
    }
    if (!setEqual(snapshotExports.type, manifest.exports.type)) {
      failures.push("类型导出集合与 manifest 不一致");
    }
  } catch (error) {
    failures.push(`index.ts 无法读取：${error.message}`);
  }

  if (fingerprintFiles(manifest.files) !== manifest.masterFingerprint) {
    failures.push("manifest masterFingerprint 自洽校验失败");
  }

  return { failures, warnings, fileCount };
}

const { failures, warnings, fileCount } = await verify();
for (const warning of warnings) console.log(`  · ${warning}`);
if (failures.length === 0) {
  console.log(`[contracts-verify] PASS（${fileCount} 个快照文件，独立模式）`);
  process.exit(0);
}
for (const failure of failures) console.error(`  ✗ ${failure}`);
console.error(`[contracts-verify] FAIL：${failures.length} 项不一致`);
process.exit(1);
