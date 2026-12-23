// Turns SecLists' 10k-most-common.txt (MIT, Daniel Miessler) into lib/common-passwords.mjs.
// Usage: node scripts/make-common.mjs <path to 10k-most-common.txt>
import fs from "node:fs";
const words = [...new Set(fs.readFileSync(process.argv[2], "utf8").split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter((w) => w && /^[\x21-\x7e]+$/.test(w)))];
fs.writeFileSync("lib/common-passwords.mjs", `// ${words.length} common passwords, lowercased. Source: SecLists Passwords/Common-Credentials/10k-most-common.txt\n// https://github.com/danielmiessler/SecLists (MIT License, Copyright (c) 2018 Daniel Miessler).\nexport const COMMON = new Set(${JSON.stringify(words.join("\n"))}.split("\\n"));\n`);
console.log(words.length);
