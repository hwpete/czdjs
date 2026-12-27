import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import readXlsxFile from "read-excel-file/node";

export const DEFAULT_SCHEMA_PATH = "config/schema.json";
export const VERSIONS_PATH = "config/versions.json";
export const RUNTIME_PATH = "config/runtime.json";
export const GENERATED_DIR = "config/generated";
export const CSV_DIR = "config/csv";

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function relPosix(root, filePath) {
  return toPosix(path.relative(root, filePath));
}

function isBlank(value) {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  );
}

function jsonString(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function violation({
  rule,
  file,
  table = null,
  row = null,
  column = null,
  key = null,
  message,
}) {
  return { rule, file, table, row, column, key, message };
}

function classifyStatus(status) {
  if (typeof status !== "string" || status.length === 0) {
    return null;
  }
  if (status.startsWith("待确认") || status.startsWith("建议")) {
    return "pending";
  }
  if (status === "样机初值") {
    return "provisional";
  }
  if (/^(v\d|已定|已确认)/.test(status)) {
    return "confirmed";
  }
  return null;
}

function trimTrailingEmptyColumns(rows) {
  const trimmed = rows.map((row) => {
    const copy = Array.isArray(row) ? [...row] : [row];
    while (
      copy.length > 0 &&
      (copy[copy.length - 1] === null ||
        copy[copy.length - 1] === undefined)
    ) {
      copy.pop();
    }
    return copy;
  });
  return trimmed;
}

function formatCsvCell(value) {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function formatCsv(header, rows) {
  const lines = [header.map(formatCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(formatCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function countDecimalPlaces(text) {
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

function decimalToScaled(text, scaleDigits) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    return null;
  }
  const [, sign, intPart, fracPart = ""] = match;
  const padded = fracPart.padEnd(scaleDigits, "0");
  if (padded.length !== scaleDigits) {
    return null;
  }
  const scaled = Number(intPart) * 10 ** scaleDigits + Number(padded || "0");
  const signed = sign === "-" ? -scaled : scaled;
  return Number.isSafeInteger(signed) ? signed : null;
}

function numberDecimalText(raw) {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return null;
    }
    const text = String(raw);
    if (/e/i.test(text)) {
      return null;
    }
    return text;
  }
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) {
      return null;
    }
    return text;
  }
  return null;
}

function ruleKeyFromRow(row, table) {
  const keyFields = table.primaryKey ?? ["id"];
  const parts = keyFields.map((field) => {
    const value = row.rawByColumn[field];
    return `${field}=${isBlank(value) ? "<missing>" : String(value)}`;
  });
  return parts.join(",");
}

function readRawRowObject(table, rawRow) {
  const rawByColumn = {};
  table.columns.forEach((column, index) => {
    rawByColumn[column] = index < rawRow.length ? rawRow[index] : null;
  });
  return rawByColumn;
}

function parseFieldValue(spec, raw, context) {
  const { push, tableName, sheetFile, rowNumber, column, key } = context;
  const type = spec.type;

  if (type !== "provenance" && isBlank(raw) && spec.required === false) {
    return { ok: true, value: null };
  }

  if (type === "provenance") {
    if (isBlank(raw) || typeof raw !== "string") {
      push(
        violation({
          rule: spec.required ? "REQUIRED_MISSING" : "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `status/provenance must be a non-empty string (got ${JSON.stringify(raw)})`,
        }),
      );
      return { ok: false };
    }
    const category = classifyStatus(raw);
    if (!category) {
      push(
        violation({
          rule: "STATUS_CATEGORY_VALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `unknown status "${raw}"; expected v*, 已定*, 样机初值, or 待确认*`,
        }),
      );
      return { ok: false, status: raw };
    }
    return { ok: true, value: raw, status: raw, category };
  }

  if (spec.type === "string") {
    if (isBlank(raw)) {
      if (spec.required) {
        push(
          violation({
            rule: "REQUIRED_MISSING",
            file: sheetFile,
            table: tableName,
            row: rowNumber,
            column,
            key,
            message: "required value is missing",
          }),
        );
        return { ok: false };
      }
      return { ok: true, value: null };
    }
    if (typeof raw !== "string") {
      push(
        violation({
          rule: "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `expected string, got ${typeof raw} (${JSON.stringify(raw)})`,
        }),
      );
      return { ok: false };
    }
    if (spec.minLength !== undefined && raw.length < spec.minLength) {
      push(
        violation({
          rule: "RANGE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `string length ${raw.length} < minLength ${spec.minLength}`,
        }),
      );
      return { ok: false };
    }
    if (spec.maxLength !== undefined && raw.length > spec.maxLength) {
      push(
        violation({
          rule: "RANGE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `string length ${raw.length} > maxLength ${spec.maxLength}`,
        }),
      );
      return { ok: false };
    }
    if (spec.pattern && !new RegExp(spec.pattern).test(raw)) {
      push(
        violation({
          rule: "PATTERN_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value "${raw}" does not match pattern ${spec.pattern}`,
        }),
      );
      return { ok: false };
    }
    return { ok: true, value: raw };
  }

  if (spec.type === "enum") {
    if (isBlank(raw)) {
      push(
        violation({
          rule: spec.required === false ? "TYPE_INVALID" : "REQUIRED_MISSING",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: "required enum value is missing",
        }),
      );
      return { ok: false };
    }
    if (typeof raw !== "string" || !spec.values.includes(raw)) {
      push(
        violation({
          rule: "ENUM_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${JSON.stringify(raw)} is not in [${spec.values.join(", ")}]`,
        }),
      );
      return { ok: false };
    }
    return { ok: true, value: raw };
  }

  if (spec.type === "boolean") {
    let value;
    if (raw === true || raw === 1 || raw === "1" || raw === "true") {
      value = true;
    } else if (raw === false || raw === 0 || raw === "0" || raw === "false") {
      value = false;
    } else {
      push(
        violation({
          rule: isBlank(raw) ? "REQUIRED_MISSING" : "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `expected boolean/0/1, got ${JSON.stringify(raw)}`,
        }),
      );
      return { ok: false };
    }
    return { ok: true, value };
  }

  if (spec.type === "integer") {
    if (isBlank(raw)) {
      push(
        violation({
          rule: "REQUIRED_MISSING",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: "required integer is missing",
        }),
      );
      return { ok: false };
    }
    let value;
    if (typeof raw === "number") {
      if (!Number.isInteger(raw)) {
        push(
          violation({
            rule: "TYPE_INVALID",
            file: sheetFile,
            table: tableName,
            row: rowNumber,
            column,
            key,
            message: `expected integer, got ${raw}`,
          }),
        );
        return { ok: false };
      }
      value = raw;
    } else if (typeof raw === "string" && /^-?\d+$/.test(raw.trim())) {
      value = Number(raw.trim());
    } else {
      push(
        violation({
          rule: "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `expected integer, got ${JSON.stringify(raw)}`,
        }),
      );
      return { ok: false };
    }
    if (!Number.isSafeInteger(value)) {
      push(
        violation({
          rule: "SAFE_INTEGER",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `integer ${value} is outside the safe integer range`,
        }),
      );
      return { ok: false };
    }
    if (spec.min !== undefined && value < spec.min) {
      push(
        violation({
          rule: "RANGE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${value} < min ${spec.min}`,
        }),
      );
      return { ok: false };
    }
    if (spec.max !== undefined && value > spec.max) {
      push(
        violation({
          rule: "RANGE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${value} > max ${spec.max}`,
        }),
      );
      return { ok: false };
    }
    if (spec.mustEqual !== undefined && value !== spec.mustEqual) {
      push(
        violation({
          rule: "FIXED_VALUE_MISMATCH",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${value} must equal ${spec.mustEqual}`,
        }),
      );
      return { ok: false };
    }
    return { ok: true, value };
  }

  if (spec.type === "fixed") {
    if (isBlank(raw)) {
      push(
        violation({
          rule: "REQUIRED_MISSING",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: "required fixed-point value is missing",
        }),
      );
      return { ok: false };
    }
    const text = numberDecimalText(raw);
    if (text === null) {
      push(
        violation({
          rule: "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `expected plain decimal number, got ${JSON.stringify(raw)}`,
        }),
      );
      return { ok: false };
    }
    const scale = spec.scale ?? 1000;
    const scaleDigits = Math.round(Math.log10(scale));
    const maxDecimals = spec.maxDecimals ?? scaleDigits;
    const decimals = countDecimalPlaces(text);
    if (decimals > maxDecimals) {
      push(
        violation({
          rule: "PRECISION_EXCEEDED",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${text} has ${decimals} decimal places; max ${maxDecimals}`,
        }),
      );
      return { ok: false };
    }
    const scaled = decimalToScaled(text, scaleDigits);
    if (scaled === null) {
      push(
        violation({
          rule: "SAFE_INTEGER",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${text} cannot be represented as safe scaled integer ×${scale}`,
        }),
      );
      return { ok: false };
    }
    if (spec.min !== undefined) {
      const minText = numberDecimalText(spec.min);
      const minScaled =
        minText === null ? null : decimalToScaled(minText, scaleDigits);
      if (minScaled === null) {
        throw new Error(`Invalid schema min for ${tableName}.${column}`);
      }
      if (scaled < minScaled) {
        push(
          violation({
            rule: "RANGE_INVALID",
            file: sheetFile,
            table: tableName,
            row: rowNumber,
            column,
            key,
            message: `value ${text} < min ${spec.min}`,
          }),
        );
        return { ok: false };
      }
    }
    if (spec.max !== undefined) {
      const maxText = numberDecimalText(spec.max);
      const maxScaled =
        maxText === null ? null : decimalToScaled(maxText, scaleDigits);
      if (maxScaled === null) {
        throw new Error(`Invalid schema max for ${tableName}.${column}`);
      }
      if (scaled > maxScaled) {
        push(
          violation({
            rule: "RANGE_INVALID",
            file: sheetFile,
            table: tableName,
            row: rowNumber,
            column,
            key,
            message: `value ${text} > max ${spec.max}`,
          }),
        );
        return { ok: false };
      }
    }
    return { ok: true, value: scaled };
  }

  if (spec.type === "number") {
    if (isBlank(raw)) {
      push(
        violation({
          rule: "REQUIRED_MISSING",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: "required number is missing",
        }),
      );
      return { ok: false };
    }
    const text = numberDecimalText(raw);
    if (text === null) {
      push(
        violation({
          rule: "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `expected number, got ${JSON.stringify(raw)}`,
        }),
      );
      return { ok: false };
    }
    const decimals = countDecimalPlaces(text);
    if (spec.maxDecimals !== undefined && decimals > spec.maxDecimals) {
      push(
        violation({
          rule: "PRECISION_EXCEEDED",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${text} has ${decimals} decimal places; max ${spec.maxDecimals}`,
        }),
      );
      return { ok: false };
    }
    const value = Number(text);
    if (!Number.isSafeInteger(Math.trunc(value)) || !Number.isFinite(value)) {
      push(
        violation({
          rule: "SAFE_INTEGER",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `number ${text} is not finite/safe`,
        }),
      );
      return { ok: false };
    }
    if (spec.min !== undefined && value < spec.min) {
      push(
        violation({
          rule: "RANGE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${text} < min ${spec.min}`,
        }),
      );
      return { ok: false };
    }
    if (spec.max !== undefined && value > spec.max) {
      push(
        violation({
          rule: "RANGE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `value ${text} > max ${spec.max}`,
        }),
      );
      return { ok: false };
    }
    return { ok: true, value };
  }

  if (spec.type === "string-list") {
    if (isBlank(raw)) {
      if (spec.required) {
        push(
          violation({
            rule: "REQUIRED_MISSING",
            file: sheetFile,
            table: tableName,
            row: rowNumber,
            column,
            key,
            message: "required list is missing",
          }),
        );
        return { ok: false };
      }
      return { ok: true, value: null };
    }
    if (typeof raw !== "string") {
      push(
        violation({
          rule: "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `expected separated string, got ${JSON.stringify(raw)}`,
        }),
      );
      return { ok: false };
    }
    const separator = spec.separator ?? "|";
    const items = raw.split(separator);
    if (items.some((item) => item.length === 0)) {
      push(
        violation({
          rule: "TYPE_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `list "${raw}" contains an empty item`,
        }),
      );
      return { ok: false };
    }
    if (
      spec.itemPattern &&
      items.some((item) => !new RegExp(spec.itemPattern).test(item))
    ) {
      push(
        violation({
          rule: "PATTERN_INVALID",
          file: sheetFile,
          table: tableName,
          row: rowNumber,
          column,
          key,
          message: `list "${raw}" has an item not matching ${spec.itemPattern}`,
        }),
      );
      return { ok: false };
    }
    return { ok: true, value: items };
  }

  throw new Error(`Unsupported schema type: ${type}`);
}

function validateSchema(schema, schemaFile) {
  const violations = [];
  const fail = (message) =>
    violations.push(
      violation({
        rule: "SCHEMA_INVALID",
        file: schemaFile,
        message,
      }),
    );

  if (!schema || typeof schema !== "object") {
    fail("schema root must be an object");
    return violations;
  }
  if (schema.schemaVersion !== 1) {
    fail("schemaVersion must be 1");
  }
  if (typeof schema.configVersion !== "string" || !schema.configVersion) {
    fail("configVersion must be a non-empty string");
  }
  if (!schema.source || typeof schema.source !== "object") {
    fail("source must be an object");
  } else {
    if (typeof schema.source.path !== "string" || !schema.source.path) {
      fail("source.path must be a non-empty string");
    }
    if (!/^[0-9a-f]{64}$/.test(schema.source.sha256 ?? "")) {
      fail("source.sha256 must be lowercase 64-hex SHA-256");
    }
    const sheets = schema.source.tableSheets;
    const ignored = schema.source.ignoredSheets;
    if (!Array.isArray(sheets) || !Array.isArray(ignored)) {
      fail("source.tableSheets and source.ignoredSheets must be arrays");
    } else {
      const all = [...sheets, ...ignored];
      if (new Set(all).size !== all.length) {
        fail("source sheet lists contain duplicates");
      }
      if (all.length !== schema.source.expectedSheetCount) {
        fail(
          `source expectedSheetCount ${schema.source.expectedSheetCount} != ${all.length}`,
        );
      }
    }
  }
  if (!schema.tables || typeof schema.tables !== "object") {
    fail("tables must be an object");
    return violations;
  }
  const tableNames = Object.keys(schema.tables);
  const sourceSheetList = schema.source?.tableSheets ?? [];
  if (JSON.stringify(tableNames) !== JSON.stringify(sourceSheetList)) {
    fail("tables order/keys must match source.tableSheets");
  }
  const paramKeys = new Map();
  for (const [tableName, table] of Object.entries(schema.tables)) {
    if (!table || typeof table !== "object") {
      fail(`tables.${tableName} must be an object`);
      continue;
    }
    if (!Array.isArray(table.columns) || !Array.isArray(table.runtimeFields)) {
      fail(`tables.${tableName} columns/runtimeFields must be arrays`);
      continue;
    }
    for (const field of table.runtimeFields) {
      if (!table.columns.includes(field)) {
        fail(`tables.${tableName}.runtimeFields contains unknown column ${field}`);
      }
    }
    if (table.statusColumn !== null && !table.columns.includes(table.statusColumn)) {
      fail(`tables.${tableName}.statusColumn ${table.statusColumn} is not a column`);
    }
    if (table.kind === "entities") {
      for (const column of table.columns) {
        if (!table.fields || !table.fields[column]) {
          fail(`tables.${tableName}.fields is missing ${column}`);
        }
      }
      for (const pk of table.primaryKey ?? []) {
        if (!table.columns.includes(pk)) {
          fail(`tables.${tableName}.primaryKey contains unknown column ${pk}`);
        }
      }
    } else if (table.kind === "params") {
      for (const column of table.columns) {
        const valueFields = [
          table.keyField,
          table.valueField,
          "unit",
          "note",
          "status",
          "source",
        ];
        if (!valueFields.includes(column)) {
          fail(`tables.${tableName} has undeclared column ${column}`);
        }
      }
      for (const [key, spec] of Object.entries(table.params ?? {})) {
        if (paramKeys.has(key)) {
          fail(`duplicate param key ${key} in ${tableName} and ${paramKeys.get(key)}`);
        }
        paramKeys.set(key, tableName);
        if (!spec || typeof spec.type !== "string") {
          fail(`param ${tableName}.${key} has no type`);
        }
      }
      for (const key of table.duplicateSourceKeys ?? []) {
        const owner = schema.dedupe?.[key];
        if (!owner) {
          fail(`duplicateSourceKeys ${tableName}.${key} missing from dedupe`);
        } else if (owner === tableName) {
          fail(`duplicateSourceKeys ${tableName}.${key} is owned by itself`);
        }
      }
    } else {
      fail(`tables.${tableName}.kind must be entities or params`);
    }
  }
  for (const [key, owner] of Object.entries(schema.dedupe ?? {})) {
    const ownerTable = schema.tables?.[owner];
    if (!ownerTable || ownerTable.kind !== "params" || !ownerTable.params?.[key]) {
      fail(`dedupe key ${key} owner ${owner} does not define the param`);
      continue;
    }
    const appearances = [];
    for (const [tableName, table] of Object.entries(schema.tables)) {
      if (table.kind !== "params") continue;
      if (table.params?.[key]) appearances.push(tableName);
      if ((table.duplicateSourceKeys ?? []).includes(key)) appearances.push(tableName);
    }
    const nonOwners = Object.entries(schema.tables)
      .filter(
        ([, table]) =>
          table.kind === "params" &&
          (table.duplicateSourceKeys ?? []).includes(key),
      )
      .map(([name]) => name);
    if (!nonOwners.includes(owner) && ownerTable.params?.[key]) {
      // owner itself is expected to define params, not duplicateSourceKeys
    }
    if (new Set(appearances).size < 2) {
      fail(`dedupe key ${key} must appear in owner and a duplicateSourceKeys list`);
    }
  }
  return violations;
}

export async function runPipeline({
  root,
  schemaPath = DEFAULT_SCHEMA_PATH,
  sourcePath = null,
} = {}) {
  const resolvedRoot = path.resolve(root ?? process.cwd());
  const resolvedSchemaPath = path.resolve(resolvedRoot, schemaPath);
  const schemaFile = relPosix(resolvedRoot, resolvedSchemaPath);
  const schemaBytes = await readFile(resolvedSchemaPath);
  const schemaSha = sha256(schemaBytes);
  let schema;
  try {
    schema = JSON.parse(schemaBytes.toString("utf8"));
  } catch (error) {
    return {
      ok: false,
      violations: [
        violation({
          rule: "SCHEMA_INVALID",
          file: schemaFile,
          message: `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
        }),
      ],
      schema,
      root: resolvedRoot,
    };
  }

  const violations = validateSchema(schema, schemaFile);
  if (violations.length > 0) {
    return { ok: false, violations, schema, root: resolvedRoot };
  }

  const resolvedSourcePath = path.resolve(
    resolvedRoot,
    sourcePath ?? schema.source.path,
  );
  const sourceFile = relPosix(resolvedRoot, resolvedSourcePath);
  let sourceBytes;
  try {
    sourceBytes = await readFile(resolvedSourcePath);
  } catch (error) {
    violations.push(
      violation({
        rule: "SOURCE_MISSING",
        file: sourceFile,
        message: `cannot read source xlsx: ${error instanceof Error ? error.message : String(error)}`,
      }),
    );
    return { ok: false, violations, schema, root: resolvedRoot };
  }
  const sourceSha = sha256(sourceBytes);
  if (sourceSha !== schema.source.sha256) {
    violations.push(
      violation({
        rule: "SOURCE_SHA_MISMATCH",
        file: sourceFile,
        key: "source.sha256",
        message: `expected ${schema.source.sha256}, got ${sourceSha}`,
      }),
    );
    return { ok: false, violations, schema, root: resolvedRoot };
  }

  let sheets;
  try {
    sheets = await readXlsxFile(resolvedSourcePath);
  } catch (error) {
    violations.push(
      violation({
        rule: "WORKBOOK_READ_FAILED",
        file: sourceFile,
        message: `cannot parse source xlsx: ${error instanceof Error ? error.message : String(error)}`,
      }),
    );
    return { ok: false, violations, schema, root: resolvedRoot };
  }

  const sheetNames = sheets.map((entry) => entry.sheet);
  const expectedSheets = [
    ...schema.source.tableSheets,
    ...schema.source.ignoredSheets,
  ];
  if (sheetNames.length !== schema.source.expectedSheetCount) {
    violations.push(
      violation({
        rule: "SHEET_COUNT_MISMATCH",
        file: sourceFile,
        message: `expected ${schema.source.expectedSheetCount} sheets, got ${sheetNames.length}`,
      }),
    );
  }
  for (const expected of expectedSheets) {
    if (!sheetNames.includes(expected)) {
      violations.push(
        violation({
          rule: "SHEET_MISSING",
          file: `${sourceFile}#${expected}`,
          table: expected,
          message: `sheet "${expected}" is missing`,
        }),
      );
    }
  }
  for (const actual of sheetNames) {
    if (!expectedSheets.includes(actual)) {
      violations.push(
        violation({
          rule: "SHEET_UNEXPECTED",
          file: `${sourceFile}#${actual}`,
          table: actual,
          message: `unexpected sheet "${actual}" not in frozen table list`,
        }),
      );
    }
  }
  if (violations.length > 0) {
    return { ok: false, violations, schema, root: resolvedRoot };
  }

  const sheetMap = new Map(sheets.map((entry) => [entry.sheet, entry.data]));

  const entityRowsByTable = {};
  const paramRowsByTable = {};
  const tableMeta = {};
  const globalIds = new Map();
  const paramOwnership = schema.dedupe ?? {};

  for (const tableName of Object.keys(schema.tables)) {
    const table = schema.tables[tableName];
    const sheetFile = `${sourceFile}#${tableName}`;
    const rawRows = trimTrailingEmptyColumns(sheetMap.get(table.sheet) ?? []);
    const header = rawRows[0] ?? [];
    const expectedHeader = table.sourceHeader ?? table.columns;
    if (
      header.length !== expectedHeader.length ||
      header.some((cell, index) => cell !== expectedHeader[index])
    ) {
      violations.push(
        violation({
          rule: "HEADER_MISMATCH",
          file: sheetFile,
          table: tableName,
          row: 1,
          column: null,
          key: "header",
          message: `expected [${expectedHeader.join(", ")}], got [${header.map((cell) => String(cell ?? "")).join(", ")}]`,
        }),
      );
      continue;
    }

    const rawDataRows = rawRows.slice(1);
    const normalizeRow = (row) => {
      if (table.rowNormalization === "map-unit-column") {
        if (row.length === table.sourceHeader.length) {
          return [row[0], row[1], null, row[2], row[3]];
        }
        return row;
      }
      return row;
    };
    const dataRows = rawDataRows.map(normalizeRow);
    if (dataRows.length !== table.expectedSourceRows) {
      violations.push(
        violation({
          rule: "ROW_COUNT_MISMATCH",
          file: sheetFile,
          table: tableName,
          row: null,
          column: null,
          key: `rows=${dataRows.length}`,
          message: `expected ${table.expectedSourceRows} data rows, got ${dataRows.length}`,
        }),
      );
    }

    const parsedRows = [];
    const primaryKeys = new Map();
    const tableParamKeys = new Set();
    const duplicateSourceKeys = new Set(table.duplicateSourceKeys ?? []);

    for (let index = 0; index < dataRows.length; index += 1) {
      const rawRow = dataRows[index];
      const rowNumber = index + 2;
      const rawByColumn = readRawRowObject(table, rawRow);
      const rowKey = ruleKeyFromRow({ rawByColumn }, table);
      const push = (item) => violations.push(item);

      if (rawRow.length !== table.columns.length) {
        push(
          violation({
            rule: "ROW_WIDTH_MISMATCH",
            file: sheetFile,
            table: tableName,
            row: rowNumber,
            column: null,
            key: rowKey,
            message: `expected ${table.columns.length} columns, got ${rawRow.length}`,
          }),
        );
      }

      if (table.kind === "entities") {
        const values = {};
        let rowOk = true;
        let category = table.statusColumn === null ? "confirmed" : null;
        let statusRaw = null;
        for (const column of table.columns) {
          const spec = table.fields[column];
          const result = parseFieldValue(spec, rawByColumn[column], {
            push,
            tableName,
            sheetFile,
            rowNumber,
            column,
            key: rowKey,
          });
          if (table.statusColumn !== null && column === table.statusColumn) {
            statusRaw = result.status ?? rawByColumn[column];
            category = result.category ?? null;
          }
          if (!result.ok) {
            rowOk = false;
            continue;
          }
          if (table.runtimeFields.includes(column)) {
            values[column] = result.value;
          }
        }
        if (!rowOk) {
          continue;
        }
        const pkKey = table.primaryKey
          .map((field) => `${field}=${String(values[field])}`)
          .join(",");
        const keyText = ruleKeyFromRow({ rawByColumn }, table);
        if (primaryKeys.has(pkKey)) {
          push(
            violation({
              rule:
                table.primaryKey.length > 1
                  ? "DUPLICATE_COMPOSITE_KEY"
                  : "DUPLICATE_PRIMARY_KEY",
              file: sheetFile,
              table: tableName,
              row: rowNumber,
              column: table.primaryKey.join(","),
              key: keyText,
              message: `duplicate key already used at row ${primaryKeys.get(pkKey)}`,
            }),
          );
          continue;
        }
        primaryKeys.set(pkKey, rowNumber);
        if (table.globalId) {
          const idField = table.primaryKey[0];
          const idValue = values[idField];
          if (globalIds.has(idValue)) {
            const previous = globalIds.get(idValue);
            push(
              violation({
                rule: "UNIQUE_GLOBAL_ID",
                file: sheetFile,
                table: tableName,
                row: rowNumber,
                column: idField,
                key: `${idField}=${idValue}`,
                message: `global id already defined in ${previous.table} row ${previous.row}`,
              }),
            );
            continue;
          }
          globalIds.set(idValue, {
            table: tableName,
            row: rowNumber,
            column: idField,
          });
        }
        parsedRows.push({
          table: tableName,
          rowNumber,
          rawByColumn,
          values,
          statusRaw,
          category,
          key: keyText,
          pkKey,
        });
      } else {
        const keyRaw = rawByColumn[table.keyField];
        if (isBlank(keyRaw) || typeof keyRaw !== "string") {
          push(
            violation({
              rule:
                isBlank(keyRaw) ? "REQUIRED_MISSING" : "TYPE_INVALID",
              file: sheetFile,
              table: tableName,
              row: rowNumber,
              column: table.keyField,
              key: rowKey,
              message: "param key must be a non-empty string",
            }),
          );
          continue;
        }
        const key = keyRaw;
        const keyText = `${table.keyField}=${key}`;
        const isDuplicateSource = duplicateSourceKeys.has(key);
        const owner = paramOwnership[key];
        let spec;
        if (table.params[key]) {
          if (isDuplicateSource) {
            push(
              violation({
                rule: "SCHEMA_INVALID",
                file: schemaFile,
                message: `${tableName}.${key} cannot be both owned and duplicate`,
              }),
            );
          }
          spec = table.params[key];
        } else if (isDuplicateSource && owner) {
          spec = schema.tables[owner]?.params?.[key];
        } else {
          push(
            violation({
              rule: "PARAM_EXTRA",
              file: sheetFile,
              table: tableName,
              row: rowNumber,
              column: table.keyField,
              key: keyText,
              message: `key "${key}" is not owned by ${tableName} and not a declared duplicate`,
            }),
          );
          continue;
        }
        if (!spec) {
          push(
            violation({
              rule: "PARAM_OWNERSHIP_RULE",
              file: sheetFile,
              table: tableName,
              row: rowNumber,
              column: table.keyField,
              key: keyText,
              message: `key "${key}" has no owning schema spec`,
            }),
          );
          continue;
        }
        if (tableParamKeys.has(key)) {
          push(
            violation({
              rule: "DUPLICATE_PRIMARY_KEY",
              file: sheetFile,
              table: tableName,
              row: rowNumber,
              column: table.keyField,
              key: keyText,
              message: `duplicate param key "${key}" in ${tableName}`,
            }),
          );
          continue;
        }
        tableParamKeys.add(key);
        const valueResult = parseFieldValue(
          { ...spec, required: true },
          rawByColumn[table.valueField],
          {
            push,
            tableName,
            sheetFile,
            rowNumber,
            column: table.valueField,
            key: keyText,
          },
        );
        const statusSpec = { type: "provenance", required: true };
        const statusResult = parseFieldValue(
          statusSpec,
          rawByColumn[table.statusColumn],
          {
            push,
            tableName,
            sheetFile,
            rowNumber,
            column: table.statusColumn,
            key: keyText,
          },
        );
        if (!valueResult.ok || !statusResult.ok) {
          continue;
        }
        parsedRows.push({
          table: tableName,
          rowNumber,
          rawByColumn,
          key,
          keyText,
          spec,
          isDuplicateSource,
          owner: isDuplicateSource ? owner : tableName,
          value: valueResult.value,
          statusRaw: statusResult.status,
          category: statusResult.category,
        });
      }
    }

    if (table.kind === "params") {
      for (const key of Object.keys(table.params)) {
        if (!tableParamKeys.has(key)) {
          violations.push(
            violation({
              rule: "PARAM_MISSING",
              file: sheetFile,
              table: tableName,
              row: null,
              column: table.keyField,
              key: `${table.keyField}=${key}`,
              message: `required key "${key}" is missing`,
            }),
          );
        }
      }
      paramRowsByTable[tableName] = parsedRows;
    } else {
      entityRowsByTable[tableName] = parsedRows;
    }
    tableMeta[tableName] = {
      sourceRows: dataRows.length,
      header,
      dataRows,
    };
  }

  if (violations.length > 0) {
    return { ok: false, violations, schema, root: resolvedRoot };
  }

  // Reference existence, enabled dependency, and global entity lookups.
  const entityIndex = new Map();
  for (const [tableName, rows] of Object.entries(entityRowsByTable)) {
    entityIndex.set(tableName, new Map(rows.map((row) => [row.values.id, row])));
  }
  for (const [tableName, rows] of Object.entries(entityRowsByTable)) {
    const table = schema.tables[tableName];
    const sheetFile = `${sourceFile}#${tableName}`;
    for (const row of rows) {
      for (const column of table.columns) {
        const spec = table.fields[column];
        if (!spec.ref) continue;
        if (!table.runtimeFields.includes(column)) continue;
        const targetValue = row.values[column];
        if (targetValue === null || targetValue === undefined) continue;
        if (spec.specialValues?.includes(targetValue)) continue;
        const [targetTable, targetField] = spec.ref.split(".");
        const targetRows = entityRowsByTable[targetTable] ?? [];
        const targetRow = targetRows.find(
          (candidate) => candidate.values[targetField] === targetValue,
        );
        if (!targetRow) {
          violations.push(
            violation({
              rule: "REF_NOT_FOUND",
              file: sheetFile,
              table: tableName,
              row: row.rowNumber,
              column,
              key: row.key,
              message: `reference ${spec.ref}=${targetValue} does not exist`,
            }),
          );
          // Continue after recording; disabled check requires target row.
          continue;
        }
        if (targetRow.values.enabled === false && row.values.enabled !== false) {
          violations.push(
            violation({
              rule: "REF_DISABLED",
              file: sheetFile,
              table: tableName,
              row: row.rowNumber,
              column,
              key: row.key,
              message: `reference ${spec.ref}=${targetValue} is disabled`,
            }),
          );
        }
      }
    }
  }

  // Dynamic target_id reference for drops_unlocks.
  for (const row of entityRowsByTable.drops_unlocks ?? []) {
    const targetType = row.values.target_type;
    const targetId = row.values.target_id;
    const targetTable =
      targetType === "general" ? "generals" : "equipment";
    const targetRow = (entityRowsByTable[targetTable] ?? []).find(
      (candidate) => candidate.values.id === targetId,
    );
    if (!targetRow) {
      violations.push(
        violation({
          rule: "REF_NOT_FOUND",
          file: `${sourceFile}#drops_unlocks`,
          table: "drops_unlocks",
          row: row.rowNumber,
          column: "target_id",
          key: row.key,
          message: `target_id=${targetId} (${targetType}) does not exist in ${targetTable}`,
        }),
      );
    } else if (targetType === "weapon" || targetType === "armor") {
      const expectedSlot = targetType;
      if (targetRow.values.slot !== expectedSlot) {
        violations.push(
          violation({
            rule: "DROP_TARGET_CONSISTENCY",
            file: `${sourceFile}#drops_unlocks`,
            table: "drops_unlocks",
            row: row.rowNumber,
            column: "target_type",
            key: row.key,
            message: `target_type=${targetType} but ${targetId}.slot=${targetRow.values.slot}`,
          }),
        );
      }
    }
  }

  // Param duplicate consistency and dedupe.
  const canonicalParamValue = new Map();
  for (const tableName of Object.keys(schema.tables)) {
    const table = schema.tables[tableName];
    if (table.kind !== "params") continue;
    for (const row of paramRowsByTable[tableName] ?? []) {
      if (!row.isDuplicateSource) {
        canonicalParamValue.set(row.key, {
          table: tableName,
          value: row.value,
          rowNumber: row.rowNumber,
        });
      }
    }
  }
  const deduplicatedKeys = [];
  for (const [key, owner] of Object.entries(paramOwnership)) {
    const ownerEntry = canonicalParamValue.get(key);
    const removedFrom = [];
    const occurrences = [];
    for (const [tableName, table] of Object.entries(schema.tables)) {
      if (table.kind !== "params") continue;
      if (!(table.duplicateSourceKeys ?? []).includes(key)) continue;
      const rows = (paramRowsByTable[tableName] ?? []).filter(
        (row) => row.key === key,
      );
      for (const row of rows) {
        occurrences.push({ tableName, row });
        removedFrom.push(tableName);
        if (!ownerEntry) {
          violations.push(
            violation({
              rule: "PARAM_DUPLICATE_MISMATCH",
              file: `${sourceFile}#${tableName}`,
              table: tableName,
              row: row.rowNumber,
              column: table.valueField,
              key: row.keyText,
              message: `duplicate key "${key}" cannot be compared: owner ${owner} is missing`,
            }),
          );
          continue;
        }
        if (row.value !== ownerEntry.value) {
          violations.push(
            violation({
              rule: "PARAM_DUPLICATE_MISMATCH",
              file: `${sourceFile}#${tableName}`,
              table: tableName,
              row: row.rowNumber,
              column: table.valueField,
              key: row.keyText,
              message: `duplicate key "${key}" value ${JSON.stringify(row.value)} != owner ${owner}.${key}=${JSON.stringify(ownerEntry.value)}`,
            }),
          );
        }
      }
    }
    if (!ownerEntry) {
      // Missing owner param already reported as PARAM_MISSING; add ownership rule.
      violations.push(
        violation({
          rule: "PARAM_OWNERSHIP_RULE",
          file: schemaFile,
          key: `key=${key}`,
          message: `duplicate key "${key}" owner ${owner} is missing from source`,
        }),
      );
      continue;
    }
    if (removedFrom.length === 0) {
      violations.push(
        violation({
          rule: "PARAM_OWNERSHIP_RULE",
          file: schemaFile,
          key: `key=${key}`,
          message: `duplicate key "${key}" has no non-owner occurrence`,
        }),
      );
      continue;
    }
    deduplicatedKeys.push({
      key,
      owner,
      removedFrom: [...removedFrom].sort(),
      value: ownerEntry.value,
    });
  }
  deduplicatedKeys.sort((left, right) =>
    left.key < right.key ? -1 : left.key > right.key ? 1 : 0,
  );

  // Cross-table contract checks.
  const pushViolation = (item) => violations.push(item);
  const rowsOf = (table) => entityRowsByTable[table] ?? [];
  const paramMap = (table) => {
    const map = new Map();
    for (const row of paramRowsByTable[table] ?? []) {
      if (!row.isDuplicateSource) {
        map.set(row.key, row);
      }
    }
    return map;
  };

  // CHARACTER_CONDITIONAL_FIELDS + CHARACTER_WEIGHT_RULE
  for (const row of rowsOf("characters")) {
    const { char_type, unit_id, general_id, char_slot } = row.values;
    const fail = (column, message, rule = "CONDITIONAL_FIELD_VIOLATION") =>
      pushViolation(
        violation({
          rule,
          file: `${sourceFile}#characters`,
          table: "characters",
          row: row.rowNumber,
          column,
          key: row.key,
          message,
        }),
      );
    if (char_type === "unit") {
      if (!unit_id) fail("unit_id", "char_type=unit requires unit_id");
      if (general_id !== null) fail("general_id", "char_type=unit requires general_id=null");
      if (char_slot !== null) fail("char_slot", "char_type=unit requires char_slot=null");
    } else if (char_type === "name") {
      if (general_id === null && char_slot !== null) {
        fail("char_slot", "shared name char (general_id=null) requires char_slot=null");
      }
      if (general_id !== null && char_slot === null) {
        fail("char_slot", "exclusive name char requires char_slot");
      }
      if (unit_id !== null) fail("unit_id", "char_type=name requires unit_id=null");
    } else if (char_type === "farm") {
      if (unit_id !== null) fail("unit_id", "char_type=farm requires unit_id=null");
      if (general_id !== null) fail("general_id", "char_type=farm requires general_id=null");
      if (char_slot !== null) fail("char_slot", "char_type=farm requires char_slot=null");
    }
    const expectedWeight = { unit: 16, name: 8, farm: 4 }[char_type];
    if (expectedWeight !== undefined && row.values.draw_weight !== expectedWeight) {
      fail(
        "draw_weight",
        `char_type=${char_type} requires draw_weight=${expectedWeight}, got ${row.values.draw_weight}`,
        "CHARACTER_WEIGHT_RULE",
      );
    }
    const expectedGuaranteed = char_type === "unit";
    if (row.values.is_guaranteed !== expectedGuaranteed) {
      fail(
        "is_guaranteed",
        `char_type=${char_type} requires is_guaranteed=${expectedGuaranteed}`,
        "CHARACTER_WEIGHT_RULE",
      );
    }
  }

  // FORMATION_SIZE_RULES + GENERAL_FORMATION_CONSISTENCY + FORMATION_SLOT_COMPLETENESS
  for (const row of rowsOf("formations")) {
    const { min_total, max_total, maintain_threshold, size_class } = row.values;
    const fail = (column, message, rule) =>
      pushViolation(
        violation({
          rule,
          file: `${sourceFile}#formations`,
          table: "formations",
          row: row.rowNumber,
          column,
          key: row.key,
          message,
        }),
      );
    if (min_total > max_total) {
      fail("min_total", `min_total ${min_total} > max_total ${max_total}`, "FORMATION_SIZE_RULES");
    }
    if (maintain_threshold > max_total) {
      fail("maintain_threshold", `maintain_threshold ${maintain_threshold} > max_total ${max_total}`, "FORMATION_SIZE_RULES");
    }
    if (size_class === "small") {
      if (min_total < 3 || max_total > 4) {
        fail("size_class", `small formation requires 3-4 slots, got [${min_total}, ${max_total}]`, "FORMATION_SIZE_RULES");
      }
      if (maintain_threshold !== 0) {
        fail("maintain_threshold", "small formation requires maintain_threshold=0", "FORMATION_SIZE_RULES");
      }
    }
    if (size_class === "large") {
      if (min_total < 5 || max_total > 8) {
        fail("size_class", `large formation requires 5-8 slots, got [${min_total}, ${max_total}]`, "FORMATION_SIZE_RULES");
      }
      if (maintain_threshold < 1 || maintain_threshold !== 4) {
        fail("maintain_threshold", "large formation requires maintain_threshold=4", "FORMATION_SIZE_RULES");
      }
    }
  }
  for (const general of rowsOf("generals")) {
    const formation = rowsOf("formations").find(
      (row) => row.values.id === general.values.formation_id,
    );
    if (formation && formation.values.general_id !== general.values.id) {
      pushViolation(
        violation({
          rule: "GENERAL_FORMATION_CONSISTENCY",
          file: `${sourceFile}#generals`,
          table: "generals",
          row: general.rowNumber,
          column: "formation_id",
          key: general.key,
          message: `formation ${formation.values.id} is led by ${formation.values.general_id}, not ${general.values.id}`,
        }),
      );
    }
  }
  for (const formation of rowsOf("formations")) {
    const general = rowsOf("generals").find(
      (row) => row.values.id === formation.values.general_id,
    );
    if (general && general.values.formation_id !== formation.values.id) {
      pushViolation(
        violation({
          rule: "GENERAL_FORMATION_CONSISTENCY",
          file: `${sourceFile}#formations`,
          table: "formations",
          row: formation.rowNumber,
          column: "general_id",
          key: formation.key,
          message: `general ${general.values.id} is bound to ${general.values.formation_id}, not ${formation.values.id}`,
        }),
      );
    }
    const slots = rowsOf("formation_slots")
      .filter((row) => row.values.formation_id === formation.values.id)
      .sort((left, right) => left.values.slot_index - right.values.slot_index);
    const slotIndices = slots.map((row) => row.values.slot_index);
    const expectedIndices = Array.from({ length: slots.length }, (_, i) => i + 1);
    if (JSON.stringify(slotIndices) !== JSON.stringify(expectedIndices)) {
      pushViolation(
        violation({
          rule: "FORMATION_SLOT_COMPLETENESS",
          file: `${sourceFile}#formation_slots`,
          table: "formation_slots",
          row: null,
          column: "slot_index",
          key: `formation_id=${formation.values.id}`,
          message: `slot_index must be contiguous 1..N, got [${slotIndices.join(", ")}]`,
        }),
      );
    }
    if (formation.values.enabled && slots.length !== formation.values.max_total) {
      pushViolation(
        violation({
          rule: "FORMATION_SLOT_COMPLETENESS",
          file: `${sourceFile}#formation_slots`,
          table: "formation_slots",
          row: null,
          column: "slot_index",
          key: `formation_id=${formation.values.id}`,
          message: `formation max_total=${formation.values.max_total} but has ${slots.length} slots`,
        }),
      );
    }
    const generalSlots = slots.filter(
      (row) => row.values.required_unit_id === "@general",
    );
    if (generalSlots.length !== 1) {
      pushViolation(
        violation({
          rule: "FORMATION_SLOT_COMPLETENESS",
          file: `${sourceFile}#formation_slots`,
          table: "formation_slots",
          row: null,
          column: "required_unit_id",
          key: `formation_id=${formation.values.id}`,
          message: `expected exactly 1 @general slot, got ${generalSlots.length}`,
        }),
      );
    }
  }

  // NAME_RECIPE_CONSISTENCY (supports shared surname chars with general_id=null)
  const recipeRows = rowsOf("name_recipes");
  const allNameChars = rowsOf("characters").filter(
    (row) => row.values.char_type === "name",
  );
  for (const general of rowsOf("generals")) {
    const recipes = recipeRows
      .filter((row) => row.values.general_id === general.values.id)
      .sort((left, right) => left.values.char_slot - right.values.char_slot);
    const exclusiveChars = allNameChars
      .filter((row) => row.values.general_id === general.values.id)
      .sort((left, right) => left.values.char_slot - right.values.char_slot);
    const recipeSlots = recipes.map((row) => row.values.char_slot);
    for (const recipe of recipes) {
      const char = allNameChars.find(
        (row) => row.values.id === recipe.values.char_id,
      );
      const shared = char !== undefined && char.values.general_id === null;
      const exclusiveMatch =
        char !== undefined &&
        char.values.general_id === general.values.id &&
        char.values.char_slot === recipe.values.char_slot;
      if (!char || (!shared && !exclusiveMatch)) {
        pushViolation(
          violation({
            rule: "NAME_RECIPE_CONSISTENCY",
            file: `${sourceFile}#name_recipes`,
            table: "name_recipes",
            row: recipe.rowNumber,
            column: "char_id",
            key: recipe.key,
            message: `char_id=${recipe.values.char_id} does not match name character for slot ${recipe.values.char_slot}`,
          }),
        );
      }
    }
    for (const char of exclusiveChars) {
      const used = recipes.some((recipe) => recipe.values.char_id === char.values.id);
      if (!used) {
        pushViolation(
          violation({
            rule: "NAME_RECIPE_CONSISTENCY",
            file: `${sourceFile}#characters`,
            table: "characters",
            row: char.rowNumber,
            column: "id",
            key: char.key,
            message: `exclusive name char ${char.values.id} is not referenced by any recipe of ${general.values.id}`,
          }),
        );
      }
    }
    const expectedSlots = Array.from(
      { length: recipes.length },
      (_, index) => index + 1,
    );
    if (JSON.stringify(recipeSlots) !== JSON.stringify(expectedSlots)) {
      pushViolation(
        violation({
          rule: "NAME_RECIPE_CONSISTENCY",
          file: `${sourceFile}#name_recipes`,
          table: "name_recipes",
          row: null,
          column: "char_slot",
          key: `general_id=${general.values.id}`,
          message: `recipe slots must be contiguous 1..N, got [${recipeSlots.join(", ")}]`,
        }),
      );
    }
  }
  for (const recipe of recipeRows) {
    if (!rowsOf("generals").some((row) => row.values.id === recipe.values.general_id)) {
      pushViolation(
        violation({
          rule: "NAME_RECIPE_CONSISTENCY",
          file: `${sourceFile}#name_recipes`,
          table: "name_recipes",
          row: recipe.rowNumber,
          column: "general_id",
          key: recipe.key,
          message: `general_id=${recipe.values.general_id} has no general row`,
        }),
      );
    }
  }

  // TECH_FAMILY_TIER_COMPLETENESS + TECH_GENERIC_RULE
  const techRows = rowsOf("techs");
  const techFamilies = new Map();
  for (const row of techRows) {
    const family = row.values.id.replace(/_t[123]$/, "");
    if (!techFamilies.has(family)) techFamilies.set(family, []);
    techFamilies.get(family).push(row);
    const expectedGeneric = row.values.direction === "generic";
    if (row.values.is_generic !== expectedGeneric) {
      pushViolation(
        violation({
          rule: "TECH_GENERIC_RULE",
          file: `${sourceFile}#techs`,
          table: "techs",
          row: row.rowNumber,
          column: "is_generic",
          key: row.key,
          message: `is_generic must be ${expectedGeneric} for direction=${row.values.direction}`,
        }),
      );
    }
  }
  if (techFamilies.size !== 13) {
    pushViolation(
      violation({
        rule: "TECH_FAMILY_TIER_COMPLETENESS",
        file: `${sourceFile}#techs`,
        table: "techs",
        row: null,
        column: "id",
        key: "families",
        message: `expected 13 tech families, got ${techFamilies.size}`,
      }),
    );
  }
  for (const [family, rows] of [...techFamilies.entries()].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    const sorted = [...rows].sort(
      (left, right) => left.values.tier - right.values.tier,
    );
    const tiers = sorted.map((row) => row.values.tier);
    if (JSON.stringify(tiers) !== JSON.stringify([1, 2, 3])) {
      pushViolation(
        violation({
          rule: "TECH_FAMILY_TIER_COMPLETENESS",
          file: `${sourceFile}#techs`,
          table: "techs",
          row: null,
          column: "tier",
          key: `family=${family}`,
          message: `family ${family} must have tiers [1, 2, 3], got [${tiers.join(", ")}]`,
        }),
      );
      continue;
    }
    const base = sorted[0].values;
    for (const row of sorted) {
      if (row.values.name !== base.name) {
        pushViolation(
          violation({
            rule: "TECH_FAMILY_TIER_COMPLETENESS",
            file: `${sourceFile}#techs`,
            table: "techs",
            row: row.rowNumber,
            column: "name",
            key: row.key,
            message: `family ${family} tier ${row.values.tier} name ${row.values.name} != ${base.name}`,
          }),
        );
      }
      if (
        row.values.direction !== base.direction ||
        row.values.effect_type !== base.effect_type ||
        row.values.default_weight !== base.default_weight ||
        row.values.is_generic !== base.is_generic
      ) {
        pushViolation(
          violation({
            rule: "TECH_FAMILY_TIER_COMPLETENESS",
            file: `${sourceFile}#techs`,
            table: "techs",
            row: row.rowNumber,
            column: "effect_type",
            key: row.key,
            message: `family ${family} tier ${row.values.tier} must share direction/effect_type/default_weight/is_generic`,
          }),
        );
      }
    }
    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].values.effect_value <= sorted[index - 1].values.effect_value) {
        pushViolation(
          violation({
            rule: "TECH_FAMILY_TIER_COMPLETENESS",
            file: `${sourceFile}#techs`,
            table: "techs",
            row: sorted[index].rowNumber,
            column: "effect_value",
            key: sorted[index].key,
            message: `family ${family} tier ${sorted[index].values.tier} effect_value ${sorted[index].values.effect_value} must be greater than tier ${sorted[index - 1].values.tier}`,
          }),
        );
      }
    }
  }

  // FRAGMENT_TARGET_CONSISTENCY
  const dropRows = rowsOf("drops_unlocks");
  for (const general of rowsOf("generals")) {
    const drop = dropRows.find(
      (row) => row.values.fragment_id === general.values.unlock_fragment_id,
    );
    if (
      !drop ||
      drop.values.target_type !== "general" ||
      drop.values.target_id !== general.values.id
    ) {
      pushViolation(
        violation({
          rule: "FRAGMENT_TARGET_CONSISTENCY",
          file: `${sourceFile}#generals`,
          table: "generals",
          row: general.rowNumber,
          column: "unlock_fragment_id",
          key: general.key,
          message: `unlock_fragment_id=${general.values.unlock_fragment_id} must map to target_type=general, target_id=${general.values.id}`,
        }),
      );
    }
  }
  for (const equipment of rowsOf("equipment")) {
    const drop = dropRows.find(
      (row) => row.values.fragment_id === equipment.values.unlock_fragment_id,
    );
    if (
      !drop ||
      drop.values.target_type !== equipment.values.slot ||
      drop.values.target_id !== equipment.values.id
    ) {
      pushViolation(
        violation({
          rule: "FRAGMENT_TARGET_CONSISTENCY",
          file: `${sourceFile}#equipment`,
          table: "equipment",
          row: equipment.rowNumber,
          column: "unlock_fragment_id",
          key: equipment.key,
          message: `unlock_fragment_id=${equipment.values.unlock_fragment_id} must map to target_type=${equipment.values.slot}, target_id=${equipment.values.id}`,
        }),
      );
    }
  }
  for (const drop of dropRows) {
    const targetRows =
      drop.values.target_type === "general"
        ? rowsOf("generals")
        : rowsOf("equipment");
    const target = targetRows.find(
      (row) => row.values.id === drop.values.target_id,
    );
    if (!target) {
      pushViolation(
        violation({
          rule: "FRAGMENT_TARGET_CONSISTENCY",
          file: `${sourceFile}#drops_unlocks`,
          table: "drops_unlocks",
          row: drop.rowNumber,
          column: "target_id",
          key: drop.key,
          message: `target_id=${drop.values.target_id} not found for target_type=${drop.values.target_type}`,
        }),
      );
    } else if (target.values.unlock_fragment_id !== drop.values.fragment_id) {
      pushViolation(
        violation({
          rule: "FRAGMENT_TARGET_CONSISTENCY",
          file: `${sourceFile}#drops_unlocks`,
          table: "drops_unlocks",
          row: drop.rowNumber,
          column: "fragment_id",
          key: drop.key,
          message: `fragment_id=${drop.values.fragment_id} not referenced by ${drop.values.target_id}.unlock_fragment_id`,
        }),
      );
    }
  }

  // ECONOMY_GOLD_CONSISTENCY
  const economyMap = paramMap("economy_params");
  const goldStart = economyMap.get("gold_start")?.value;
  const goldPerRound = economyMap.get("gold_per_round")?.value;
  const goldFirst = economyMap.get("gold_first_round")?.value;
  const goldTotal = economyMap.get("gold_10_round_total")?.value;
  if (
    typeof goldStart === "number" &&
    typeof goldPerRound === "number" &&
    goldFirst !== goldStart + goldPerRound
  ) {
    pushViolation(
      violation({
        rule: "ECONOMY_GOLD_CONSISTENCY",
        file: `${sourceFile}#economy_params`,
        table: "economy_params",
        row: economyMap.get("gold_first_round")?.rowNumber ?? null,
        column: "value",
        key: "key=gold_first_round",
        message: `gold_first_round=${goldFirst} != gold_start(${goldStart})+gold_per_round(${goldPerRound})`,
      }),
    );
  }
  if (
    typeof goldStart === "number" &&
    typeof goldPerRound === "number" &&
    goldTotal !== goldStart + 10 * goldPerRound
  ) {
    pushViolation(
      violation({
        rule: "ECONOMY_GOLD_CONSISTENCY",
        file: `${sourceFile}#economy_params`,
        table: "economy_params",
        row: economyMap.get("gold_10_round_total")?.rowNumber ?? null,
        column: "value",
        key: "key=gold_10_round_total",
        message: `gold_10_round_total=${goldTotal} != gold_start(${goldStart})+10*gold_per_round(${goldPerRound})`,
      }),
    );
  }

  // HEX_GRID_CONSISTENCY
  const hexMap = paramMap("hex_grid");
  const hexCols = hexMap.get("hex_cols")?.value;
  const hexRows = hexMap.get("hex_rows")?.value;
  const hexPassable = hexMap.get("hex_passable_cells")?.value;
  const hexLanePassable = hexMap.get("hex_lane_passable")?.value;
  if (hexCols * hexRows !== 600) {
    pushViolation(
      violation({
        rule: "HEX_GRID_CONSISTENCY",
        file: `${sourceFile}#hex_grid`,
        table: "hex_grid",
        row: null,
        column: "value",
        key: "key=hex_cols,hex_rows",
        message: `hex_cols(${hexCols})*hex_rows(${hexRows}) must equal 600`,
      }),
    );
  }
  if (hexPassable !== 448) {
    pushViolation(
      violation({
        rule: "HEX_GRID_CONSISTENCY",
        file: `${sourceFile}#hex_grid`,
        table: "hex_grid",
        row: hexMap.get("hex_passable_cells")?.rowNumber ?? null,
        column: "value",
        key: "key=hex_passable_cells",
        message: `hex_passable_cells must be 448, got ${hexPassable}`,
      }),
    );
  }
  if (hexLanePassable !== 320) {
    pushViolation(
      violation({
        rule: "HEX_GRID_CONSISTENCY",
        file: `${sourceFile}#hex_grid`,
        table: "hex_grid",
        row: hexMap.get("hex_lane_passable")?.rowNumber ?? null,
        column: "value",
        key: "key=hex_lane_passable",
        message: `hex_lane_passable must be 320, got ${hexLanePassable}`,
      }),
    );
  }

  // Barracks/character/economy duplicate parameter consistency.
  const barracksMap = paramMap("barracks");
  if (barracksMap.get("barracks_slots")?.value !== 8) {
    pushViolation(
      violation({
        rule: "PARAM_DUPLICATE_CONSISTENCY",
        file: `${sourceFile}#barracks`,
        table: "barracks",
        row: barracksMap.get("barracks_slots")?.rowNumber ?? null,
        column: "value",
        key: "key=barracks_slots",
        message: "barracks_slots must be 8",
      }),
    );
  }
  if (
    barracksMap.get("char_weight_unit")?.value !== 16 ||
    barracksMap.get("char_weight_name")?.value !== 8 ||
    barracksMap.get("char_weight_farm")?.value !== 4
  ) {
    pushViolation(
      violation({
        rule: "PARAM_DUPLICATE_CONSISTENCY",
        file: `${sourceFile}#barracks`,
        table: "barracks",
        row: barracksMap.get("char_weight_unit")?.rowNumber ?? null,
        column: "value",
        key: "key=char_weight_*",
        message: "char_weight_unit/name/farm must be 16/8/4",
      }),
    );
  }

  if (violations.length > 0) {
    return { ok: false, violations, schema, root: resolvedRoot };
  }

  // Build canonical runtime tables, CSV, unconfirmed registry.
  const outputFiles = new Map();
  const runtimeTables = {};
  const unconfirmed = {
    schemaVersion: 1,
    configVersion: schema.configVersion,
    pending: [],
    provisional: [],
  };
  const tableManifest = {};

  for (const tableName of Object.keys(schema.tables)) {
    const table = schema.tables[tableName];
    const sheetFile = `${sourceFile}#${tableName}`;
    const meta = tableMeta[tableName];
    let canonicalRawRows;
    let runtimeRows;
    const excludedDuplicates = [];
    const excludedPending = [];
    const provenanceCounts = { confirmed: 0, provisional: 0, pending: 0 };

    if (table.kind === "entities") {
      const rows = entityRowsByTable[tableName] ?? [];
      canonicalRawRows = rows.map((row) =>
        table.columns.map((column) => row.rawByColumn[column]),
      );
      runtimeRows = rows.map((row) => {
        const object = {};
        for (const field of table.runtimeFields) {
          object[field] = row.values[field];
        }
        return object;
      });
      for (const row of rows) {
        provenanceCounts[row.category] += 1;
        const unconfirmedEntry = {
          table: tableName,
          keyField: table.primaryKey.join(","),
          key: row.key,
          status: row.statusRaw,
          category: row.category,
          includedInRuntime: true,
          value: Object.fromEntries(
            table.runtimeFields.map((field) => [field, row.values[field]]),
          ),
        };
        if (row.category === "pending") {
          unconfirmed.pending.push(unconfirmedEntry);
        } else if (row.category === "provisional") {
          unconfirmed.provisional.push(unconfirmedEntry);
        }
      }
    } else {
      const rows = paramRowsByTable[tableName] ?? [];
      canonicalRawRows = [];
      runtimeRows = [];
      for (const row of rows) {
        if (row.isDuplicateSource) {
          excludedDuplicates.push(row.key);
          continue;
        }
        canonicalRawRows.push(
          table.columns.map((column) => row.rawByColumn[column]),
        );
        provenanceCounts[row.category] += 1;
        const isPendingExcluded =
          row.category === "pending" && table.pendingPolicy === "exclude";
        const entry = {
          table: tableName,
          keyField: table.keyField,
          key: row.keyText,
          status: row.statusRaw,
          category: row.category,
          includedInRuntime: !isPendingExcluded,
          value: row.value,
        };
        if (row.category === "pending") {
          unconfirmed.pending.push(entry);
        } else if (row.category === "provisional") {
          unconfirmed.provisional.push(entry);
        }
        if (isPendingExcluded) {
          excludedPending.push(row.key);
          continue;
        }
        runtimeRows.push({ [table.keyField]: row.key, [table.valueField]: row.value });
      }
    }

    const csvPath = `${CSV_DIR}/${tableName}.csv`;
    const jsonPath = `${GENERATED_DIR}/tables/${tableName}.json`;
    const csvText = formatCsv(table.columns, canonicalRawRows);
    const jsonText = jsonString(runtimeRows);
    outputFiles.set(csvPath, Buffer.from(csvText, "utf8"));
    outputFiles.set(jsonPath, Buffer.from(jsonText, "utf8"));
    runtimeTables[tableName] = runtimeRows;
    tableManifest[tableName] = {
      kind: table.kind,
      csv: csvPath,
      json: jsonPath,
      sourceRows: meta.sourceRows,
      runtimeRows: runtimeRows.length,
      excludedDuplicates,
      excludedPending,
      provenance: provenanceCounts,
    };
  }

  const unconfirmedText = jsonString(unconfirmed);
  const unconfirmedBytes = Buffer.from(unconfirmedText, "utf8");
  const unconfirmedPath = `${GENERATED_DIR}/unconfirmed.json`;
  outputFiles.set(unconfirmedPath, unconfirmedBytes);

  const fileEntries = [...outputFiles.entries()]
    .map(([filePath, bytes]) => ({
      path: filePath,
      bytes: bytes.byteLength,
      sha256: sha256(bytes),
    }))
    .sort((left, right) =>
      left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
    );
  const contentDigest = sha256(
    JSON.stringify(
      fileEntries.map(({ path: filePath, bytes, sha256: digest }) => ({
        path: filePath,
        bytes,
        sha256: digest,
      })),
    ),
  );

  for (const tableName of Object.keys(tableManifest)) {
    const entry = tableManifest[tableName];
    const csvEntry = fileEntries.find((item) => item.path === entry.csv);
    const jsonEntry = fileEntries.find((item) => item.path === entry.json);
    entry.csvBytes = csvEntry.bytes;
    entry.csvSha256 = csvEntry.sha256;
    entry.jsonBytes = jsonEntry.bytes;
    entry.jsonSha256 = jsonEntry.sha256;
  }

  const manifest = {
    schemaVersion: 1,
    configVersion: schema.configVersion,
    digestAlgorithm:
      "sha256(canonical JSON array of {path,bytes,sha256} sorted by path)",
    contentDigest,
    source: {
      path: sourceFile,
      sha256: sourceSha,
      tableSheets: schema.source.tableSheets,
      ignoredSheets: schema.source.ignoredSheets,
    },
    schema: {
      path: schemaFile,
      sha256: schemaSha,
    },
    tables: tableManifest,
    deduplicatedKeys,
    unconfirmed: {
      path: unconfirmedPath,
      bytes: unconfirmedBytes.byteLength,
      sha256: sha256(unconfirmedBytes),
      pendingCount: unconfirmed.pending.length,
      provisionalCount: unconfirmed.provisional.length,
    },
    files: fileEntries,
  };
  const manifestText = jsonString(manifest);
  const manifestBytes = Buffer.from(manifestText, "utf8");
  const manifestPath = `${GENERATED_DIR}/manifest.json`;
  outputFiles.set(manifestPath, manifestBytes);

  const runtime = {
    schemaVersion: 1,
    status: "ready",
    configVersion: schema.configVersion,
    contentDigest,
    manifest: manifestPath,
    manifestSha256: sha256(manifestBytes),
    tables: Object.fromEntries(
      Object.keys(schema.tables).map((tableName) => {
        const entry = tableManifest[tableName];
        return [
          tableName,
          {
            path: entry.json,
            rows: entry.runtimeRows,
            bytes: entry.jsonBytes,
            sha256: entry.jsonSha256,
          },
        ];
      }),
    ),
    unconfirmed: {
      path: unconfirmedPath,
      bytes: unconfirmedBytes.byteLength,
      sha256: sha256(unconfirmedBytes),
    },
    resourcesManifest: "config/resources.json",
  };
  const runtimeText = jsonString(runtime);
  outputFiles.set(RUNTIME_PATH, Buffer.from(runtimeText, "utf8"));

  return {
    ok: true,
    violations: [],
    schema,
    schemaPath: resolvedSchemaPath,
    schemaFile,
    schemaSha,
    sourcePath: resolvedSourcePath,
    sourceFile,
    sourceSha,
    root: resolvedRoot,
    contentDigest,
    manifest,
    runtime,
    unconfirmed,
    runtimeTables,
    outputFiles,
  };
}

async function pathExists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function readVersions(root) {
  const versionsPath = path.join(root, VERSIONS_PATH);
  try {
    const parsed = JSON.parse(await readFile(versionsPath, "utf8"));
    if (parsed?.schemaVersion !== 1 || typeof parsed.versions !== "object") {
      throw new Error("invalid versions registry shape");
    }
    return parsed;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return { schemaVersion: 1, versions: {} };
    }
    throw error;
  }
}

export async function buildConfig({ root, schemaPath, sourcePath } = {}) {
  const result = await runPipeline({ root, schemaPath, sourcePath });
  if (!result.ok) {
    return result;
  }
  const resolvedRoot = result.root;
  let versions;
  try {
    versions = await readVersions(resolvedRoot);
  } catch (error) {
    return {
      ...result,
      ok: false,
      violations: [
        violation({
          rule: "VERSION_REGISTRY_INVALID",
          file: VERSIONS_PATH,
          message: error instanceof Error ? error.message : String(error),
        }),
      ],
    };
  }
  const existingDigest = versions.versions[result.schema.configVersion];
  if (existingDigest && existingDigest !== result.contentDigest) {
    return {
      ...result,
      ok: false,
      violations: [
        violation({
          rule: "VERSION_CONTENT_MISMATCH",
          file: VERSIONS_PATH,
          key: `configVersion=${result.schema.configVersion}`,
          message: `config_version ${result.schema.configVersion} is already bound to ${existingDigest}, new content is ${result.contentDigest}; bump configVersion instead of reusing it`,
        }),
      ],
    };
  }
  const nextVersions = {
    schemaVersion: 1,
    versions: {
      ...versions.versions,
      [result.schema.configVersion]: result.contentDigest,
    },
  };

  const stagingRoot = path.join(resolvedRoot, "config", `.staging-${process.pid}-${Date.now()}`);
  const backupRoot = path.join(resolvedRoot, "config", `.backup-${process.pid}-${Date.now()}`);
  const targets = [
    { rel: CSV_DIR, stagedRel: "csv", kind: "dir" },
    { rel: GENERATED_DIR, stagedRel: "generated", kind: "dir" },
    { rel: RUNTIME_PATH, stagedRel: "runtime.json", kind: "file" },
    { rel: VERSIONS_PATH, stagedRel: "versions.json", kind: "file" },
  ];

  const movedOld = [];
  const placedNew = [];
  try {
    await mkdir(path.join(stagingRoot, "csv"), { recursive: true });
    await mkdir(path.join(stagingRoot, "generated", "tables"), { recursive: true });
    for (const [relPath, bytes] of result.outputFiles.entries()) {
      const stagedPath = path.join(
        stagingRoot,
        relPath === RUNTIME_PATH ? "runtime.json" : relPath.replace(/^config\//, ""),
      );
      await mkdir(path.dirname(stagedPath), { recursive: true });
      await writeFile(stagedPath, bytes);
    }
    await writeFile(
      path.join(stagingRoot, "versions.json"),
      jsonString(nextVersions),
      "utf8",
    );

    await mkdir(backupRoot, { recursive: true });
    for (const target of targets) {
      const targetPath = path.join(resolvedRoot, target.rel);
      if (await pathExists(targetPath)) {
        const backupPath = path.join(backupRoot, target.rel.replaceAll("/", "__"));
        await rename(targetPath, backupPath);
        movedOld.push({ target, targetPath, backupPath });
      }
    }
    for (const target of targets) {
      const stagedPath = path.join(stagingRoot, target.stagedRel);
      const targetPath = path.join(resolvedRoot, target.rel);
      await mkdir(path.dirname(targetPath), { recursive: true });
      await rename(stagedPath, targetPath);
      placedNew.push({ target, targetPath });
    }
  } catch (error) {
    for (const placed of placedNew.reverse()) {
      await rm(placed.targetPath, { recursive: true, force: true });
    }
    for (const old of movedOld.reverse()) {
      if (await pathExists(old.backupPath)) {
        await mkdir(path.dirname(old.targetPath), { recursive: true });
        await rename(old.backupPath, old.targetPath);
      }
    }
    await rm(stagingRoot, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
    throw error;
  }
  await rm(stagingRoot, { recursive: true, force: true });
  await rm(backupRoot, { recursive: true, force: true });

  return {
    ...result,
    versions: nextVersions,
  };
}

export async function checkConfig({ root, schemaPath, sourcePath } = {}) {
  const result = await runPipeline({ root, schemaPath, sourcePath });
  if (!result.ok) {
    return result;
  }
  const resolvedRoot = result.root;
  const violations = [];

  let versions;
  try {
    versions = await readVersions(resolvedRoot);
  } catch (error) {
    violations.push(
      violation({
        rule: "VERSION_REGISTRY_INVALID",
        file: VERSIONS_PATH,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    versions = null;
  }
  if (versions) {
    const registered = versions.versions[result.schema.configVersion];
    if (!registered) {
      violations.push(
        violation({
          rule: "VERSION_UNBOUND",
          file: VERSIONS_PATH,
          key: `configVersion=${result.schema.configVersion}`,
          message: "config_version is not bound in versions registry; run config:build",
        }),
      );
    } else if (registered !== result.contentDigest) {
      violations.push(
        violation({
          rule: "VERSION_CONTENT_MISMATCH",
          file: VERSIONS_PATH,
          key: `configVersion=${result.schema.configVersion}`,
          message: `registry has ${registered} but generated content digest is ${result.contentDigest}`,
        }),
      );
    }
  }

  for (const [relPath, expectedBytes] of result.outputFiles.entries()) {
    const targetPath = path.join(resolvedRoot, relPath);
    let actualBytes;
    try {
      actualBytes = await readFile(targetPath);
    } catch (error) {
      if (error && error.code === "ENOENT") {
        violations.push(
          violation({
            rule: "ARTIFACT_MISSING",
            file: relPath,
            message: "generated artifact is missing; run config:build",
          }),
        );
        continue;
      }
      throw error;
    }
    if (!actualBytes.equals(expectedBytes)) {
      violations.push(
        violation({
          rule: "ARTIFACT_DRIFT",
          file: relPath,
          message: `artifact differs from regenerated bytes (expected sha256 ${sha256(expectedBytes)}, actual ${sha256(actualBytes)})`,
        }),
      );
    }
  }

  return {
    ...result,
    ok: violations.length === 0,
    violations,
  };
}

export async function listConfigFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries.map((entry) => entry.name).sort();
}

export async function copyDirectory(source, destination) {
  await cp(source, destination, { recursive: true });
}

export function formatViolation(item) {
  const parts = [
    item.rule,
    item.file ?? "<unknown-file>",
    `row=${item.row ?? "-"}`,
    `column=${item.column ?? "-"}`,
    `key=${item.key ?? "-"}`,
  ];
  return `${parts.join(" ")}: ${item.message ?? ""}`;
}
