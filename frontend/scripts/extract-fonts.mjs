// Copies the approved fonts out of the design prototype into public/fonts.
// The prototype stores them as base64 text, so nothing needs to be downloaded.
//
// Run it once from the frontend folder:
//   node scripts/extract-fonts.mjs

import { Buffer } from "node:buffer";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const prototypeUrl = new URL("../../design-prototypes/TaskFlow-Violet-v2.html", import.meta.url);
const fontsFolderUrl = new URL("../public/fonts/", import.meta.url);

// The names are in the same order as the @font-face rules in the prototype.
const fontFileNames = ["dm-sans-regular.woff", "dm-sans-bold.woff", "fraunces-regular.woff"];

const html = readFileSync(prototypeUrl, "utf8");
const embeddedFonts = [...html.matchAll(/url\(data:font\/woff;base64,([A-Za-z0-9+/=]+)\)/g)];

if (embeddedFonts.length !== fontFileNames.length) {
  throw new Error(`Expected ${fontFileNames.length} fonts but found ${embeddedFonts.length}.`);
}

mkdirSync(fontsFolderUrl, { recursive: true });

fontFileNames.forEach((fileName, index) => {
  const base64Text = embeddedFonts[index][1];
  writeFileSync(new URL(fileName, fontsFolderUrl), Buffer.from(base64Text, "base64"));
  console.log(`Saved public/fonts/${fileName}`);
});

// The font licence must travel with the font files.
const licence = html.match(/<!--\s*(Copyright 2018 The Fraunces[\s\S]*?)-->/);
if (licence) {
  writeFileSync(new URL("LICENSE.txt", fontsFolderUrl), licence[1]);
  console.log("Saved public/fonts/LICENSE.txt");
}
