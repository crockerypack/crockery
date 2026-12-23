// Password meter. It refuses common passwords, the name itself, and anything that looks like a date (birthdays).
// The estimate is rough on purpose; it is shown next to the real number of guesses the keepers allow.
import { COMMON } from "./common-passwords.mjs";
const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december";
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz"];
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };
const isDay = (d) => d >= 1 && d <= 31, isMon = (m) => m >= 1 && m <= 12;
function looksLikeDate(pw) {
  const p = pw.toLowerCase();
  if (/(^|\D)(19[0-9]{2}|20[0-3][0-9])(\D|$)/.test(p)) return true; // a year 1900-2039
  if (/\d{1,2}\s*[\/.\- ]\s*\d{1,2}\s*[\/.\- ]\s*\d{2,4}/.test(p)) return true; // 12/05/88, 5-12-1990
  if (new RegExp(`(\\d{1,2}\\s*(${MONTHS}))|((${MONTHS})\\s*\\d{1,2})`).test(p)) return true; // 5may, june 12
  for (const run of p.match(/\d{4,8}/g) ?? []) { // ddmm, mmdd, ddmmyy, ddmmyyyy, yyyymmdd
    const n = (s, i, l) => +s.slice(i, i + l);
    if (run.length === 4 && ((isDay(n(run, 0, 2)) && isMon(n(run, 2, 2))) || (isMon(n(run, 0, 2)) && isDay(n(run, 2, 2))))) return true;
    if (run.length === 6 && ((isDay(n(run, 0, 2)) && isMon(n(run, 2, 2))) || (isMon(n(run, 0, 2)) && isDay(n(run, 2, 2))))) return true;
    if (run.length === 8 && ((isDay(n(run, 0, 2)) && isMon(n(run, 2, 2))) || (isMon(n(run, 4, 2)) && isDay(n(run, 6, 2))))) return true;
  }
  return false;
}
const unleet = (s) => s.replace(/[013457@$!]/g, (c) => LEET[c]);
function isCommon(pw) {
  const p = pw.toLowerCase(), core = p.replace(/^[^a-z]+|[^a-z]+$/g, ""), bare = p.replace(/\s+/g, "");
  return [p, bare, core, unleet(p), unleet(bare)].some((x) => x && COMMON.has(x));
}
function isPattern(pw) {
  const p = pw.toLowerCase().replace(/\s+/g, "");
  if (/^(.)\1+$/.test(p) || /^(.{1,3})\1+$/.test(p)) return true; // aaaa, abab, abcabc
  for (const r of ROWS) for (const s of [r, [...r].reverse().join("")]) if (p.length >= 4 && s.includes(p)) return true;
  return false;
}
/** Rough number of bits an attacker with a good dictionary needs. Words count about 11 bits each. */
export function estimateBits(pw) {
  const words = pw.trim().split(/[\s\-_.]+/).filter(Boolean);
  if (words.length >= 3 && words.every((w) => /^[a-z]+$/i.test(w))) return Math.round(words.length * 11);
  let set = 0;
  if (/[a-z]/.test(pw)) set += 26; if (/[A-Z]/.test(pw)) set += 26; if (/\d/.test(pw)) set += 10; if (/[^a-zA-Z0-9]/.test(pw)) set += 33;
  const uniq = new Set(pw).size;
  return Math.round(Math.log2(Math.max(set, 2)) * Math.min(pw.length, uniq * 2) * 0.6); // people do not pick at random: x0.6
}
/**
 * check(pw, name) -> { ok, problems: [..], bits }. ok is false when any problem is found.
 */
export function check(pw, name = "") {
  const problems = [];
  if (typeof pw !== "string" || pw.length === 0) return { ok: false, problems: ["Type a password."], bits: 0 };
  if ([...pw].length < 10) problems.push("Use at least 10 characters. Three or four unrelated words work well.");
  if (isCommon(pw)) problems.push("This is one of the 10,000 most common passwords. Attackers try those first.");
  const n = String(name).trim().toLowerCase();
  if (n.length >= 3 && pw.toLowerCase().replace(/\s+/g, "").includes(n.replace(/\s+/g, ""))) problems.push("The password contains the name. Anyone who knows the name would try that.");
  if (looksLikeDate(pw)) problems.push("This looks like a date or a year. Birthdays and anniversaries are easy to guess.");
  if (isPattern(pw)) problems.push("This is a keyboard row, a sequence or a repeat.");
  const bits = estimateBits(pw);
  if (!problems.length && bits < 36) problems.push("Too easy to guess. Add another unrelated word.");
  return { ok: problems.length === 0, problems, bits };
}
/** "about 1 in 9 billion" for a chance of guesses / 2^bits. */
export function chanceText(guesses, bits) {
  const odds = 2 ** bits / Math.max(guesses, 1);
  if (odds < 2) return "likely";
  const units = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]];
  for (const [v, w] of units) if (odds >= v) return `about 1 in ${(odds / v).toFixed(odds / v < 10 ? 1 : 0)} ${w}`;
  return `about 1 in ${Math.round(odds)}`;
}
