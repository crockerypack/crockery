// Types for crockery-cli used as a library. Not audited.
export type Bytes = Uint8Array;
export interface Params { N: number; T: number; L: number; B: number }
export declare const DEFAULTS: Readonly<Params>;
export declare const PROFILE: string;
export declare const REFUSALS: Readonly<Record<string, string>>;
export declare class Refusal extends Error { code: string; keeper?: number; left?: Record<number, number> }

export interface KeeperState { k: number; [field: string]: unknown }
export interface SetupResult { K: Bytes; states: KeeperState[] }
export declare function setup(opts: { id: string; pw: string; N?: number; T?: number; L?: number; B?: number; random?: (n: number) => Bytes }): SetupResult;
export declare function guessesAllowed(p: Pick<Params, "N" | "T" | "B">, f: number): number;
export declare function combinations(N: number, T: number): number[][];

export interface Conn { call(msg: object): Promise<any> }
export interface Attempt { K: Bytes; j: number; rounds: number; left: Record<number, number> }
export interface Recovery { j: number; rounds: number; attempt(pw: string, opts?: { liar?: number }): Promise<Attempt> }
export declare function beginRecovery(opts: { id: string; S: number[]; conns: Record<number, Conn>; practice?: object; onStep?: (s: object) => void }): Promise<Recovery>;
export declare function recoverWith(opts: { id: string; S: number[]; conns: Record<number, Conn>; pws: string[] }): Promise<Attempt>;
export declare class KeeperCore { constructor(opts: { store: { get(k: string): any; put(k: string, v: any): void; del?(k: string): void }; indexKey: Bytes; practice?: boolean }); handle(sid: string, msg: object): any }

/** Public: keeper addresses, pinned key fingerprints, parameters. No name, no secret. */
export interface Card extends Params { v: string; keepers: { url: string; fp: string; pk: string }[] }
export declare function fetchInfo(base: string, opts?: { fetchImpl?: typeof fetch }): Promise<{ fp: string; pk: Bytes; practice?: boolean }>;
export declare function makeCard(urls: string[], opts?: Partial<Params> & { fetchImpl?: typeof fetch }): Promise<Card>;
export declare function splitKey(opts: { card: Card; id: string; pw: string; fetchImpl?: typeof fetch }): Promise<{ K: Bytes; sent: { k: number; bytes: number; tickets: number }[] }>;
export declare function recoverKey(opts: { card: Card; id: string; pw?: string; pws?: string[]; S: number[]; fetchImpl?: typeof fetch; down?: number[] }): Promise<Attempt>;
export declare function startRecovery(opts: { card: Card; id: string; S: number[]; fetchImpl?: typeof fetch; down?: number[] }): Promise<Recovery>;
export interface Status { per: object[]; groups: { S: number[]; left: number; tickets?: number; attempts?: number }[]; recoveriesLeftAtMost: number; keepersUp: number }
export declare function status(opts: { card: Card; id: string; fetchImpl?: typeof fetch; down?: number[] }): Promise<Status>;
export declare function guessTable(p: Pick<Params, "N" | "T" | "B">): { f: number; guesses: number }[];

export declare function checkPassword(pw: string, name?: string): { ok: boolean; problems: string[]; bits: number };
export declare function chanceText(guesses: number, bits: number): string;

export interface BackupFile { v: "crockery-backup-1"; note: string; salt: string; nonce: string; kcheck: string; box: string }
export declare function lockBackup(K: Bytes, data: string | Bytes, note?: string): BackupFile;
export declare function openBackup(K: Bytes, file: BackupFile, opts?: { asText?: boolean }): string | Bytes;
export declare function keyFingerprint(K: Bytes): string;

export declare function startKeeper(opts: { port?: number; host?: string; dir: string; practice?: boolean; marksPerHour?: number; quiet?: boolean }): Promise<{ server: unknown; url: string; fp: string; close(): Promise<void> }>;
