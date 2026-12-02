/**
 * **The second demo document, `/d/demo2`** (design/DEMO.md §10; Ed,
 * 2026-12-02): built from its own preset beside `/d/demo`, no bots; the
 * QR's link joins at once (`demoAutoJoin`); a visitor's seat **lapses two
 * minutes after their page last asked for the view**, where `/d/demo` keeps
 * its 30 minutes after the last action; its panel's QR is pinned; and each
 * demo's rows act on their own document alone.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'vitest';
import { createDraftServer } from '../src/server.js';
import type { DraftServer } from '../src/server.js';
import { DEMO_COOKIE, mintDemoCookie } from '../src/demo-access.js';
import { FilePersistence } from '../src/persistence.js';
import { DEMO2_VISITOR_LAPSE_MS, VISITOR_LAPSE_MS, VISITOR_PRE_ACKED } from '../src/demo.js';

const DESIGN_DIR = join(import.meta.dirname, '..', '..', '..', 'design');
const KEY = 'demo2-test-key';

interface Booted { base: string; draft: DraftServer }
const booted: Booted[] = [];

async function boot(demo = true): Promise<Booted> {
  const dataDir = mkdtempSync(join(tmpdir(), 'draft-demo2-'));
  const cfg = {
    port: 0, dataDir, baseUrl: 'http://127.0.0.1', designDir: DESIGN_DIR,
    resendApiKey: null as string | null, mailFrom: 'test <t@example.org>', mailOff: false,
    secret: 'test-secret', store: 'file' as const, databaseUrl: null,
    trustProxy: true, buildSha: null, notifyEmail: null,
    engineTuning: { cooldownMs: 0 },
    demo, demoKey: KEY,
  };
  // tests drive the lapse through `tick`, never the 15 s timer
  const draft = await createDraftServer(cfg, new FilePersistence(dataDir), { demo2LapseEveryMs: 0 });
  await new Promise<void>((r) => draft.server.listen(0, '127.0.0.1', r));
  cfg.baseUrl = `http://127.0.0.1:${(draft.server.address() as AddressInfo).port}`;
  const b = { base: cfg.baseUrl, draft };
  booted.push(b);
  return b;
}
afterAll(async () => { for (const b of booted) await b.draft.close(); });

let n = 0;
const ipNext = (): string => `10.8.0.${++n}`;
const cookieOf = (res: Response): string => res.headers.get('set-cookie')!.split(';')[0]!;
const keyCookie = (): string => `${DEMO_COOKIE}=${mintDemoCookie(KEY, Date.now())}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (b: Booted, path: string, body: unknown = {}, cookie?: string) => fetch(b.base + path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'cf-connecting-ip': ipNext(), ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body) });
type View = Record<string, unknown> & { me?: string; stranger?: boolean; preAcked?: string[] };
const view = async (b: Booted, slug: string, cookie?: string): Promise<View> =>
  (await fetch(`${b.base}/api/d/${slug}/view`, { headers: cookie ? { cookie } : {} })).json() as Promise<View>;

describe('/d/demo2 (DEMO.md §10)', () => {
  it('is built from the Top 20s preset beside /d/demo, and /healthz reports both', async () => {
    const b = await boot();
    const two = b.draft.store.bySlug('demo2')!;
    const one = b.draft.store.bySlug('demo')!;
    expect(two.ephemeral).toBe(true);
    expect(two.id).not.toBe(one.id);
    expect(two.cs.titleOf).toBe('Top 20s of All Time');
    expect(b.draft.demo2.status().state).toBe('built');
    const health = await (await fetch(b.base + '/healthz')).json() as Record<string, { state: string }>;
    expect(health.demo2!.state).toBe('built');
    expect(health.demo!.state).toBe('built');
  });

  it('is off with the demo switch, like /d/demo', async () => {
    const b = await boot(false);
    expect(b.draft.store.bySlug('demo2') ?? null).toBeNull();
    expect((await post(b, '/api/demo2/join')).status).toBe(404);
  });

  it('the door names its own join row and joins on the QR link without the tap; /d/demo still taps', async () => {
    const b = await boot();
    const door2 = await view(b, 'demo2');
    expect(door2.stranger).toBe(true);
    expect(door2.demoJoin).toBe(true);
    expect(door2.demoJoinPath).toBe('/api/demo2/join');
    expect(door2.demoAutoJoin).toBe(true);
    const door1 = await view(b, 'demo');
    expect(door1.demoJoinPath).toBe('/api/demo/join');
    expect(door1.demoAutoJoin).toBeUndefined();
  });

  it('a join seats a visitor on /d/demo2 alone, with the grants accepted', async () => {
    const b = await boot();
    const res = await post(b, '/api/demo2/join');
    expect(res.status).toBe(200);
    const out = await res.json() as { member: string; rejoined: boolean };
    expect(out.rejoined).toBe(false);
    const cookie = cookieOf(res);
    const v = await view(b, 'demo2', cookie);
    expect(v.me).toBe(out.member);
    expect(v.preAcked).toEqual([...VISITOR_PRE_ACKED]);
    expect(b.draft.demo2.isVisitor(out.member)).toBe(true);
    expect(b.draft.demo.visitorCount()).toBe(0);
    // the cookie is /d/demo2's: on /d/demo it is a stranger's
    expect((await view(b, 'demo', cookie)).stranger).toBe(true);
  });

  it('a visitor whose page keeps asking for the view stays; ten minutes after the page stops, the seat lapses', async () => {
    const b = await boot();
    const doc = b.draft.store.bySlug('demo2')!;
    const res = await post(b, '/api/demo2/join');
    const tJoined = Date.now();
    const cookie = cookieOf(res);
    const { member } = await res.json() as { member: string };
    await sleep(1500);
    // the page asks for the view (the push stream's backstop asks every 30 s)
    await view(b, 'demo2', cookie);
    // the lapse after the join, but not after the view: still a member
    await b.draft.tick(tJoined + DEMO2_VISITOR_LAPSE_MS + 200);
    expect(doc.cs.memberRecords().get(member)!.removed).toBe(false);
    // the lapse after the last view: gone, and nobody owed the news
    await b.draft.tick(Date.now() + DEMO2_VISITOR_LAPSE_MS + 200);
    expect(doc.cs.memberRecords().get(member)!.removed).toBe(true);
    for (const m of doc.cs.memberRecords().values()) expect(m.departuresOwed.has(member)).toBe(false);
    // the page that comes back meets the door, and joins anew as a new seat
    expect((await view(b, 'demo2', cookie)).stranger).toBe(true);
    const again = await (await post(b, '/api/demo2/join', {}, cookie)).json() as { member: string; rejoined: boolean };
    expect(again.rejoined).toBe(false);
    // the room it left was empty, so it reset (DEMO.md §10): the seat is a new
    // generation's, whatever its member number
    expect(b.draft.demo2.status().generation).toBe(2);
    expect(b.draft.demo2.isVisitor(again.member)).toBe(true);
  });

  it('/d/demo keeps D8: reading does not keep a seat, only acting does, for 30 minutes', async () => {
    const b = await boot();
    const doc = b.draft.store.bySlug('demo')!;
    const res = await post(b, '/api/demo/join');
    const tJoined = Date.now();
    const cookie = cookieOf(res);
    const { member } = await res.json() as { member: string };
    await view(b, 'demo', cookie);
    // /d/demo2's lapse is nothing on /d/demo
    await b.draft.tick(tJoined + DEMO2_VISITOR_LAPSE_MS + 60_000);
    expect(doc.cs.memberRecords().get(member)!.removed).toBe(false);
    await sleep(1500);
    await view(b, 'demo', cookie);
    // 30 minutes after the join, the view notwithstanding: gone
    await b.draft.tick(tJoined + VISITOR_LAPSE_MS + 200);
    expect(doc.cs.memberRecords().get(member)!.removed).toBe(true);
  });

  it('the panel reads /d/demo2\'s rows: no bots, the QR pinned, its own link', async () => {
    const b = await boot();
    const key = keyCookie();
    const v = await view(b, 'demo2', key);
    expect(v.demoPanel).toBe(true);
    expect(v.demoApi).toBe('/api/demo2');
    expect((await view(b, 'demo', key)).demoApi).toBe('/api/demo');
    const panel = await (await fetch(b.base + '/api/demo2/panel', { headers: { cookie: key } })).json() as
      Record<string, unknown>;
    expect(panel.qrPinned).toBe(true);
    expect(panel.bots).toBeUndefined();
    expect(panel.page).toBe('/d/demo2');
    expect(String(panel.joinUrl)).toMatch(/\/d\/demo2\?try=1$/);
    const panel1 = await (await fetch(b.base + '/api/demo/panel', { headers: { cookie: key } })).json() as
      Record<string, unknown>;
    expect(panel1.qrPinned).toBeUndefined();
    expect(panel1.bots).toBeDefined();
    // without the key: the gate, as every Ed-only row
    expect((await fetch(b.base + '/api/demo2/panel')).status).toBe(401);
  });

  it('Reset rebuilds /d/demo2 alone, and the seat switch sits in /d/demo2\'s seats alone', async () => {
    const b = await boot();
    const key = keyCookie();
    const one = b.draft.store.bySlug('demo')!.id;
    const two = b.draft.store.bySlug('demo2')!.id;
    const r = await post(b, '/api/demo2/reset', {}, key);
    expect(r.status).toBe(200);
    expect(b.draft.store.bySlug('demo2')!.id).not.toBe(two);
    expect(b.draft.store.bySlug('demo')!.id).toBe(one);
    expect(b.draft.demo2.status().generation).toBe(2);
    expect(b.draft.demo.status().generation).toBe(1);
    const founder2 = b.draft.store.bySlug('demo2')!.cs.convenorRecord().id;
    const seat = await post(b, '/api/demo2/seat', { member: founder2 }, key);
    expect(seat.status).toBe(200);
    // a /d/demo seat id that /d/demo2 does not hold is no seat there
    const cast1 = b.draft.demo.seats().find((s) => !s.founder)!;
    if (!b.draft.demo2.seats().some((s) => s.id === cast1.id)) {
      expect((await post(b, '/api/demo2/seat', { member: cast1.id }, key)).status).toBe(404);
    }
  });

  it('resets itself once its last visitor has lapsed, and not before; /d/demo never does', async () => {
    const b = await boot();
    const firstId = b.draft.store.bySlug('demo2')!.id;
    const a = await post(b, '/api/demo2/join');
    const tA = Date.now();
    await a.json();
    await sleep(1200);
    const c = await post(b, '/api/demo2/join');
    const tC = Date.now();
    const cookieC = cookieOf(c);
    await c.json();
    // the first visitor lapses, the second is still in the room: no reset
    await b.draft.tick(tA + DEMO2_VISITOR_LAPSE_MS + 200);
    expect(b.draft.demo2.visitorCount()).toBe(1);
    expect(b.draft.store.bySlug('demo2')!.id).toBe(firstId);
    expect(b.draft.demo2.status().generation).toBe(1);
    // the last one lapses: a fresh generation, at a new id, nobody in it
    await b.draft.tick(tC + DEMO2_VISITOR_LAPSE_MS + 200);
    expect(b.draft.demo2.status().generation).toBe(2);
    expect(b.draft.store.bySlug('demo2')!.id).not.toBe(firstId);
    expect(b.draft.demo2.visitorCount()).toBe(0);
    expect((await view(b, 'demo2', cookieC)).stranger).toBe(true);
    // the key-holder's panel is told to watch for it
    const key = keyCookie();
    const p2 = await (await fetch(b.base + '/api/demo2/panel', { headers: { cookie: key } })).json() as Record<string, unknown>;
    expect(p2.autoReset).toBe(true);
    const p1 = await (await fetch(b.base + '/api/demo/panel', { headers: { cookie: key } })).json() as Record<string, unknown>;
    expect(p1.autoReset).toBeUndefined();
    // /d/demo: its last visitor lapsing leaves the generation standing
    const d = await post(b, '/api/demo/join');
    const tD = Date.now();
    await d.json();
    await b.draft.tick(tD + VISITOR_LAPSE_MS + 200);
    expect(b.draft.demo.visitorCount()).toBe(0);
    expect(b.draft.demo.status().generation).toBe(1);
  });

  it('a room nobody joined is never reset by the tick', async () => {
    const b = await boot();
    await b.draft.tick(Date.now() + DEMO2_VISITOR_LAPSE_MS * 3);
    expect(b.draft.demo2.status().generation).toBe(1);
  });
});
