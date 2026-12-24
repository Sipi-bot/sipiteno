import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const destDir = join(root, "dist/nodes/Sipiteno");
mkdirSync(destDir, { recursive: true });
copyFileSync(join(root, "nodes/Sipiteno/sipiteno.svg"), join(destDir, "sipiteno.svg"));
