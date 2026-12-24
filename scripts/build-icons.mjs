import { Resvg } from "@resvg/resvg-js";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const svg = fs.readFileSync(path.join(root, "assets", "logo.svg"), "utf8");

for (const [width, name] of [
  [1024, "logo.png"],
  [512, "logo-512.png"],
]) {
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  fs.writeFileSync(path.join(root, "assets", name), resvg.render().asPng());
}

fs.mkdirSync(path.join(root, "public"), { recursive: true });
fs.copyFileSync(
  path.join(root, "assets", "logo.svg"),
  path.join(root, "public", "favicon.svg"),
);

console.log("Rendered assets/logo.png, assets/logo-512.png and public/favicon.svg");
console.log("Run `npx tauri icon assets/logo.svg` to regenerate Windows icons.");
