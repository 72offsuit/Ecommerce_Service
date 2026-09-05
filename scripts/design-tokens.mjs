import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { renderTokens } from "./tokens/render.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

try {
  const { values } = parseArgs({ options: { check: { type: "boolean", default: false }, input: { type: "string" }, output: { type: "string" } } });
  const input = resolve(root, values.input ?? "Plan/DESIGN.md");
  const output = resolve(root, values.output ?? "src/styles/tokens.generated.css");
  const expected = renderTokens(await readFile(input, "utf8"));
  let current;
  try {
    current = await readFile(output, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (values.check) {
    if (current !== expected) throw new Error("생성 토큰이 없거나 정본과 다릅니다. npm run tokens:generate를 실행하세요.");
    console.log("디자인 토큰이 정본과 일치합니다.");
  } else {
    if (current !== expected) {
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, expected);
    }
    console.log("디자인 토큰 생성 완료");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
