#!/usr/bin/env node
/**
 * pnpm notices — writes apps/web/public/third-party-notices.txt: the licence and copyright notice
 * of every production dependency of the web app (owner review 10, licence self-check). MIT, ISC,
 * BSD, Apache-2.0, Zlib and OFL all ask that their notice travels with copies of the software or
 * font; the built site ships this file and the Attributions page links to it. It lists the whole
 * production dependency tree (a little more than what the bundle uses, never less).
 * `--check` fails if the file is out of date.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "apps/web/public/third-party-notices.txt");
const json = execFileSync(
  "pnpm",
  ["licenses", "list", "--prod", "--json", "--filter", "@zoatomy/web"],
  { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
);
const byLicence = JSON.parse(json);
const packages = Object.values(byLicence)
  .flat()
  .sort((a, b) => a.name.localeCompare(b.name));

const licenceFile = (dir) => {
  if (!dir || !existsSync(dir)) return null;
  const f = readdirSync(dir).find((n) => /^(licen[cs]e|copying|ofl)(\.(md|txt))?$/i.test(n));
  return f ? readFileSync(path.join(dir, f), "utf8").replace(/\r\n?/g, "\n").trim() : null;
};

const missing = [];
const parts = [
  "Third-party software and fonts in Zoatomy",
  "==========================================",
  "",
  "Zoatomy's web app includes the open-source packages below. Each is listed with its version,",
  "licence and the licence text (with its copyright notice) from the package. The anatomy models",
  "and texts have their own licences: see the Attributions page in the app.",
  "",
];
for (const p of packages) {
  const text = licenceFile(p.paths[0]);
  if (!text) missing.push(p.name);
  parts.push(
    "-".repeat(78),
    `${p.name} ${p.versions.join(", ")} (${p.license})`,
    ...(p.homepage ? [p.homepage] : []),
    "",
    text ??
      `Licence: ${p.license}. ${p.author ? `Author: ${typeof p.author === "string" ? p.author : (p.author.name ?? "")}.` : ""} (No licence file in the package.)`,
    "",
  );
}
const body = parts.join("\n") + "\n";

if (process.argv.includes("--check")) {
  const now = existsSync(out) ? readFileSync(out, "utf8") : "";
  if (now !== body) {
    console.error("third-party-notices.txt is out of date: run `pnpm notices`.");
    process.exit(1);
  }
  console.log(`third-party notices up to date: ${packages.length} packages`);
} else {
  writeFileSync(out, body);
  console.log(
    `third-party notices: ${packages.length} packages${missing.length ? `; no licence file in: ${missing.join(", ")}` : ""}`,
  );
}
