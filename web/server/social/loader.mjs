// Lets this Node server run Skipli Social's TypeScript as is (Node strips the types itself): the Social
// code imports "@social/..." (its alias for client/src/social) and leaves file extensions out, as the
// browser bundle does. This resolve hook fills both in, only for imports made from .ts files.
import { registerHooks } from "node:module";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const SOCIAL = fileURLToPath(new URL("../../client/src/social/", import.meta.url));
const isFile = (p) => existsSync(p) && statSync(p).isFile();

function find(base) {
  for (const p of [base, `${base}.ts`, `${base}/index.ts`]) if (isFile(p)) return p;
  return null;
}

registerHooks({
  resolve(specifier, context, next) {
    const from = context.parentURL ?? "";
    if (from.endsWith(".ts")) {
      let file = null;
      if (specifier.startsWith("@social/")) file = find(SOCIAL + specifier.slice(8));
      else if (specifier.startsWith("./") || specifier.startsWith("../")) file = find(fileURLToPath(new URL(specifier, from)));
      if (file) return next(pathToFileURL(file).href, context);
    }
    return next(specifier, context);
  },
});
