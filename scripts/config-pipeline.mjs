import {
  buildConfig,
  checkConfig,
  formatViolation,
} from "./lib/config-pipeline.mjs";

const args = process.argv.slice(2);
const mode = args.find((arg) => arg === "build" || arg === "check") ?? "build";
function readOption(name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  return args[index + 1];
}

const options = {
  root: readOption("--root") ?? process.cwd(),
  schemaPath: readOption("--schema") ?? "config/schema.json",
  sourcePath: readOption("--source") ?? undefined,
};

const result =
  mode === "build"
    ? await buildConfig(options)
    : await checkConfig(options);

if (!result.ok) {
  console.error(`config:${mode} FAIL (${result.violations.length} violation${result.violations.length === 1 ? "" : "s"})`);
  for (const item of result.violations) {
    console.error(`- ${formatViolation(item)}`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `config:${mode} PASS (config_version ${result.schema.configVersion}, ${result.outputFiles.size} artifacts, content sha256 ${result.contentDigest})`,
  );
}
