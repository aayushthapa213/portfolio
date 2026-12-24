/**
 * The day's Workers AI allowance and the per-visitor limits, in one SQLite-backed Durable Object. Everything resets at
 * 00:00 UTC (05:45 Nepal). Visitors are stored only as an HMAC with a salt that is deleted with the day.
 */
import { VOICE_QUESTIONS, type Quota } from '../src/features/interview/contract.ts';

/** Neurons. The account has 10,000 a day, shared with every other Worker on it, so these are ceilings, not promises. */
export const SPEECH_CAP = 7000;
export const ROBOT_SPEECH_CAP = 1500;
export const CHAT_CAP = 2500;
export const IP_VOICE_QUESTIONS = 40;
export const IP_MODEL_REPLIES = 60;
export const IP_ROBOT_SPEECH = 40;
const SAY_TTL_MS = 120_000;

export interface SqlStorage {
  exec(query: string, ...bindings: (string | number)[]): { toArray(): Record<string, unknown>[] };
}
export interface LedgerOptions {
  now?: () => number;
  robotSpeechCap?: number;
}

export type SpeechRefusal = 'bad-request' | 'budget' | 'limit';
export interface Who {
  ip: string;
  visit?: string;
}

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function hmac(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

/** One IPv6 customer usually holds a whole /64, so that is what gets counted. */
export function ipGroup(ip: string): string {
  if (!ip.includes(':')) return ip;
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1); // IPv4-mapped
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

export const nextMidnightUtc = (now: number) => (Math.floor(now / 86_400_000) + 1) * 86_400_000;

export class Ledger {
  private sql: SqlStorage;
  private now: () => number;
  private robotCap: number;

  constructor(sql: SqlStorage, { now = Date.now, robotSpeechCap = ROBOT_SPEECH_CAP }: LedgerOptions = {}) {
    this.sql = sql;
    this.now = now;
    this.robotCap = robotSpeechCap;
    sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n REAL NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS used (nonce TEXT PRIMARY KEY)');
  }

  private meta(k: string): string | null {
    return (this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]?.v as string | undefined) ?? null;
  }
  private keep(k: string, make: () => string): string {
    this.sql.exec('INSERT OR IGNORE INTO meta (k, v) VALUES (?, ?)', k, make());
    return this.meta(k)!;
  }
  /** Forgets the day that has ended: counts, used permissions and the salt. */
  roll(): void {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (this.meta('day') === today) return;
    this.sql.exec('DELETE FROM counters');
    this.sql.exec('DELETE FROM used');
    this.sql.exec("DELETE FROM meta WHERE k = 'salt'");
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('day', ?)", today);
  }
  private get(k: string): number {
    return (this.sql.exec('SELECT n FROM counters WHERE k = ?', k).toArray()[0]?.n as number | undefined) ?? 0;
  }
  private add(k: string, n: number): void {
    this.sql.exec('INSERT INTO counters (k, n) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET n = MAX(0, n + ?)', k, Math.max(0, n), n);
  }
  private async key(kind: 'ip' | 'visit', value: string): Promise<string> {
    const salt = this.keep('salt', () => random(16));
    return `${kind}:${(await hmac(salt, `${kind}:${kind === 'ip' ? ipGroup(value) : value}`)).slice(0, 32)}`;
  }
  private voiceOpen(): boolean {
    return !this.get('spent') && this.get('speech') < SPEECH_CAP;
  }

  /** Voice questions still open to this visit: its own five, or fewer when its address is near the day's limit. */
  private spokenLeft(visitKey: string, ipKey: string | null): number {
    const mine = VOICE_QUESTIONS - this.get(visitKey);
    return Math.max(0, ipKey ? Math.min(mine, IP_VOICE_QUESTIONS - this.get(ipKey)) : mine);
  }

  async quota(visit: string, ip?: string): Promise<Quota> {
    this.roll();
    const v = `voice:${await this.key('visit', visit)}`;
    const i = ip ? `voice:${await this.key('ip', ip)}` : null;
    return { spokenLeft: this.spokenLeft(v, i), voice: this.voiceOpen() };
  }

  /** One of the visit's voice questions. Not taken when nothing could be spoken anyway. */
  async takeVoice({ visit, ip }: Required<Who>): Promise<{ ok: boolean; quota: Quota }> {
    this.roll();
    const v = `voice:${await this.key('visit', visit)}`;
    const i = `voice:${await this.key('ip', ip)}`;
    const ok = this.voiceOpen() && this.get(v) < VOICE_QUESTIONS && this.get(i) < IP_VOICE_QUESTIONS;
    if (ok) {
      this.add(v, 1);
      this.add(i, 1);
    }
    return { ok, quota: { spokenLeft: this.spokenLeft(v, i), voice: this.voiceOpen() } };
  }

  async refundVoice({ visit, ip }: Required<Who>): Promise<Quota> {
    this.roll();
    this.add(`voice:${await this.key('visit', visit)}`, -1);
    this.add(`voice:${await this.key('ip', ip)}`, -1);
    return this.quota(visit, ip);
  }

  /** Permission to speak exactly this text, once, soon. */
  async sign(visit: string, text: string): Promise<string> {
    const secret = this.keep('secret', () => random(32));
    const head = `${this.now() + SAY_TTL_MS}.${random(12)}`;
    return `${head}.${await hmac(secret, JSON.stringify([head, visit, text]))}`;
  }

  private async permitted(visit: string, text: string, say: string): Promise<string | null> {
    const [expires, nonce, mac] = say.split('.');
    const secret = this.meta('secret');
    if (!secret || !expires || !nonce || !mac || !(Number(expires) >= this.now())) return null;
    const want = await hmac(secret, JSON.stringify([`${expires}.${nonce}`, visit, text]));
    let diff = want.length ^ mac.length;
    for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ mac.charCodeAt(i);
    return diff ? null : nonce;
  }

  async takeChat({ ip }: Who, neurons: number): Promise<boolean> {
    this.roll();
    const i = `chat:${await this.key('ip', ip)}`;
    if (this.get('spent') || this.get('chat') + neurons > CHAT_CAP || this.get(i) >= IP_MODEL_REPLIES) return false;
    this.add('chat', neurons);
    this.add(i, 1);
    return true;
  }

  async refundChat({ ip }: Who, neurons: number): Promise<void> {
    this.roll();
    this.add('chat', -neurons);
    this.add(`chat:${await this.key('ip', ip)}`, -1);
  }

  /**
   * Replaces a finished reply's reservation with what it really used. A reply that began before 00:00 UTC has nothing
   * left to give back: its reservation went with that day.
   */
  async settleChat(reserved: number, used: number, takenAt: number): Promise<void> {
    this.roll();
    const sameDay = Math.floor(takenAt / 86_400_000) === Math.floor(this.now() / 86_400_000);
    if (sameDay || used > reserved) this.add('chat', used - reserved);
  }

  /** The AI Aayush needs a signed permission. The robot does not, and has its own smaller share. */
  async takeSpeech(
    who: Who,
    neurons: number,
    signed?: { visit: string; text: string; say: string },
  ): Promise<SpeechRefusal | null> {
    this.roll();
    const ipKey = `tts:${await this.key('ip', who.ip)}`;
    const nonce = signed ? await this.permitted(signed.visit, signed.text, signed.say) : null;
    // No await from here on: the checks and the writes happen as one step.
    if (signed) {
      if (!nonce || this.sql.exec('SELECT 1 FROM used WHERE nonce = ?', nonce).toArray().length) return 'bad-request';
    }
    if (this.get('spent') || this.get('speech') + neurons > SPEECH_CAP) return 'budget';
    if (!signed) {
      if (this.get(ipKey) >= IP_ROBOT_SPEECH || this.get('speech:robot') + neurons > this.robotCap) return 'limit';
      this.add(ipKey, 1);
      this.add('speech:robot', neurons);
    } else this.sql.exec('INSERT INTO used (nonce) VALUES (?)', nonce!);
    this.add('speech', neurons);
    return null;
  }

  async refundSpeech(neurons: number, robot: boolean): Promise<void> {
    this.roll();
    this.add('speech', -neurons);
    if (robot) this.add('speech:robot', -neurons);
  }

  /** Workers AI said the account's allowance is gone: believe it until 00:00 UTC. */
  async exhausted(): Promise<void> {
    this.roll();
    this.add('spent', 1);
  }
}

const OPS = ['quota', 'takeVoice', 'refundVoice', 'sign', 'takeChat', 'refundChat', 'settleChat', 'takeSpeech', 'refundSpeech', 'exhausted'] as const;
type Op = (typeof OPS)[number];
export type BudgetClient = { [K in Op]: (...args: Parameters<Ledger[K]>) => Promise<Awaited<ReturnType<Ledger[K]>>> };

export interface BudgetNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(url: string, init: RequestInit): Promise<Response> };
}

/** Typed calls to the single object. Any failure throws; the caller decides what is safe. */
export function budgetClient(ns: BudgetNamespace): BudgetClient {
  const stub = ns.get(ns.idFromName('global'));
  return Object.fromEntries(
    OPS.map((op) => [
      op,
      async (...args: unknown[]) => {
        const res = await stub.fetch(`https://budget/${op}`, { method: 'POST', body: JSON.stringify(args) });
        if (!res.ok) throw new Error(`budget ${res.status}`);
        return ((await res.json()) as { r?: unknown }).r;
      },
    ]),
  ) as unknown as BudgetClient;
}

interface ObjectState {
  storage: { sql: SqlStorage; setAlarm(at: number): Promise<void>; getAlarm(): Promise<number | null> };
}

export class Budget {
  private state: ObjectState;
  private ledger: Ledger;

  constructor(state: ObjectState, env?: { ROBOT_SPEECH_CAP?: string }) {
    this.state = state;
    this.ledger = new Ledger(state.storage.sql, { robotSpeechCap: Number(env?.ROBOT_SPEECH_CAP) || ROBOT_SPEECH_CAP });
  }

  async fetch(req: Request): Promise<Response> {
    const op = new URL(req.url).pathname.slice(1) as Op;
    if (!OPS.includes(op)) return new Response(null, { status: 404 });
    if ((await this.state.storage.getAlarm()) === null) await this.state.storage.setAlarm(nextMidnightUtc(Date.now()));
    const method = this.ledger[op] as (...a: unknown[]) => Promise<unknown>;
    return Response.json({ r: await method.apply(this.ledger, (await req.json()) as unknown[]) });
  }

  async alarm(): Promise<void> {
    this.ledger.roll();
  }
}
