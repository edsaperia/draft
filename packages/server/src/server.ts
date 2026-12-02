/**
 * The thin server (Q368): node:http, no framework. Documents are
 * ConstitutionSessions persisted as their own hash-chained logs; identity
 * is an emailed magic link; the cookie is the only actor any command ever
 * gets; view() is the only read a member is ever served. Mail rides the
 * event log — invitations, lapse warnings and the lapse package are sent
 * by watching what the fold emitted, so a host renders notifications and
 * never invents them.
 *
 * Since PRODUCTION.md stage 2 storage sits behind the Persistence seam
 * and every commit runs on a per-document WriteChain: a 200 means the
 * entries are durable, and two commits to one document cannot interleave.
 *
 * What is left here after refactor Q1352 (m) and (n): the boot, the error
 * counters, the request wrapper and its catch, the headers every answer
 * carries, and `route()` — which is now the ordered walk of one route
 * table and nothing else. The rows themselves are `routes-dev`,
 * `routes-admin`, `routes-auth`, `routes-member` and `routes-surface`,
 * over the `RouteContext` made below.
 */
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { Auth } from './auth.js';
import { IDLE_MS, WARM_TAIL } from './config.js';
import { codeVersion } from './code-version.js';
import type { ServerConfig } from './config.js';
import { DocStore } from './store.js';
import { FilePersistence, WriteChain } from './persistence.js';
import type { Persistence } from './persistence.js';
import { PgPersistence } from './pg-persistence.js';
import { Stash } from './stash.js';
import { makeMailer } from './mailer.js';
import { logError, newRaceCounts } from './error-log.js';
import { MailOutbox } from './outbox.js';
import { asEngineDoc, resumeBridge } from './engine-host.js';
import { newSnapshotCounts, parseSnapshotAudit } from './snapshots.js';
import type { SnapshotCounts } from './snapshots.js';
import type { Mailer } from './mailer.js';
import { NotSavedError, PauseState, WritePath } from './write-path.js';
import { json, makeReq, pathOf, routeMatches, sweepBuckets } from './routes.js';
import type { Route, RouteContext } from './routes.js';
import { devLadderTable, devMailTable } from './routes-dev.js';
import { healthTable, operatorTable } from './routes-admin.js';
import { authTable } from './routes-auth.js';
import { memberTable } from './routes-member.js';
import { mineTable } from './routes-mine.js';
import { feedTable } from './routes-feed.js';
import { surfaceTable } from './routes-surface.js';
import { DEMO2_VISITOR_LAPSE_MS, Demo } from './demo.js';
import { DEMO2_SLUG } from './demo-build.js';
import { DEMO2_PRESET_FILE } from './demo-preset.js';
import { demoTable } from './routes-demo.js';
import { demoBotsTable } from './routes-demo-bots.js';
import { eventsTable, lengthsOf } from './routes-events.js';
import { EventHub } from './events.js';
import { seatAlive } from './routes-member.js';
import { DemoBots } from './demo-bots.js';
import type { DemoBotsDeps } from './demo-bots.js';
import { ClaudeDemoModel, modelInfo } from './demo-model.js';
import type { DemoModel, DemoModelInfo } from './demo-model.js';
import { demoTargetOf } from './demo-target.js';
import type { DemoTarget } from './demo-target.js';

/**
 * **The route table, in the chain's own order** (Q1352 (m), (n)). The order
 * is load-bearing and this array is the whole of it: health answered before
 * the dev mail pair, the operator's key-gated routes between the two dev
 * halves, and the static rows last, because a document's page is what
 * `/d/:slug` means only once nothing else has claimed it. Two families are
 * split in two for exactly this reason — the paths they hold are disjoint,
 * so nothing would break if they were joined, but preserving the order
 * costs one extra export apiece and settles the question.
 *
 * The two dev arrays are **empty in the production artifact**: their rows
 * are pushed inside a `DEV:`-labelled statement, which the build drops
 * bodily, so the row, its path and its handler go together.
 */
const ROUTES: Route[] = [
  ...healthTable,
  ...devMailTable,
  ...operatorTable,
  ...devLadderTable,
  ...authTable,
  ...memberTable,
  // the 🪶 menu (Q1603): `/api/mine` and `/api/mine/links`, claimed by no
  // other row
  ...mineTable,
  // the spectator feed (Q1466): its paths are one segment longer than any row
  // below claims, so where it stands among them is free — beside the member
  // read it is the sibling of
  ...feedTable,
  // Ed's demo controls (design/DEMO.md Stage 2): before the static rows, so
  // `/d/demo?demokey=` is claimed ahead of the page; the row declines
  // without the query, and the API paths are disjoint from every other row
  ...demoTable,
  // the demo panel's bot controls (design/DEMO.md Stage 4): `/api/demo/*`
  // and one dev row, claimed by no row above or below
  ...demoBotsTable,
  // the push stream (Scaling Stage 4): `/api/d/:slug/events`, a segment the
  // member row declines (it matches `view` and `cmd` alone)
  ...eventsTable,
  ...surfaceTable,
];

export interface DraftServer {
  server: Server;
  store: DocStore;
  auth: Auth;
  mailer: Mailer;
  /** The durable mail queue and its sender (finding 15). */
  outbox: MailOutbox;
  /** The demo document's host half (design/DEMO.md Stage 1). */
  demo: Demo;
  /** The second demo document, `/d/demo2` (design/DEMO.md §10). */
  demo2: Demo;
  /** The demo's bots (design/DEMO.md Stage 4): idle until the panel's ▶️. */
  demoBots: DemoBots;
  /** The open push streams (Scaling Stage 4). */
  events: EventHub;
  /** what the engine snapshots did since boot (plan-scaling.md Stage 3) */
  snapshots: SnapshotCounts;
  /** Drive the clocks (§9.5/§9.5a): call periodically; safe to call any time. */
  tick(nowMs?: number): Promise<void>;
  /**
   * Graceful shutdown (PRODUCTION.md stage 7): stop accepting, let every
   * in-flight commit land, close idle connections, release the store.
   * A deploy's SIGTERM must never tear an append.
   */
  close(): Promise<void>;
}

/** The storage backend the configuration names (stage 6's two switches):
 *  `pg` connects and migrates; `file` is the JSONL layout under dataDir.
 *  Neither falls back to the other. */
export async function openPersistence(cfg: ServerConfig): Promise<Persistence> {
  if (cfg.store === 'pg') {
    if (cfg.databaseUrl === null) throw new Error('DRAFT_STORE=pg requires DATABASE_URL');
    return PgPersistence.open(cfg.databaseUrl);
  }
  return new FilePersistence(cfg.dataDir);
}

/**
 * What a test may hand the server beside its config (design/DEMO.md Stage 4):
 * the demo bots' brain — so a test never reaches the Claude API — the
 * document they act in, and shorter clocks.
 */
export interface DraftServerOptions {
  demoModel?: (info: DemoModelInfo) => DemoModel;
  demoTarget?: DemoTarget;
  demoBots?: Pick<DemoBotsDeps, 'lapseMs' | 'runMs' | 'capUsd' | 'paceMs' | 'watchMs' | 'log'>;
  /** `/d/demo2`'s visitor lapse (DEMO.md §10); tests shorten it. */
  demo2VisitorLapseMs?: number;
  /** How often `/d/demo2`'s lapse is checked between ticks; 0 turns the timer off (tests drive `tick`). */
  demo2LapseEveryMs?: number;
}

export async function createDraftServer(cfg: ServerConfig,
  injected?: Persistence, options: DraftServerOptions = {}): Promise<DraftServer> {
  const bootedAtMs = Date.now();
  let closing: Promise<void> | null = null;

  /**
   * **Operator visibility during a session** (entry 77, the alpha-readiness
   * pass). There is no error reporting anywhere in this repo — Sentry is
   * PRODUCTION.md stage 16 and is not this — and for a supervised room the
   * minimum is being able to see *that the server threw*, on one endpoint,
   * between sessions. So: a count of the throws nobody handled, by where
   * they happened, served on `/healthz` beside the outbox's two numbers.
   *
   * What counts. A request that ends 500 is one — the route threw something
   * carrying a system code, and the member was told nothing. A tick failure
   * is one — §4.6's metronome missed a document, once a minute, and the
   * repeat is the alarm. An outbox pass failure is one. A **400 is not**:
   * a module refusal is the product working, and counting it would bury the
   * signal under ordinary traffic (a member proposing without a pen).
   *
   * `last` is a **kind** and a moment, not a message and not a stack: the
   * endpoint is public by the same call that made the catalogue public, and
   * the throws counted here are exactly the ones carrying a system code —
   * whose messages are the ones that quote a path (`ENOENT: … open
   * '/var/data/docs/<id>/log.jsonl'`), naming both the host's layout and an
   * opaque document id. So the wire gets the code (or the error's class),
   * which says *which* thing broke, and the full message stays where it was
   * always going anyway: the server's own log line.
   */
  const errors = { total: 0, request: 0, tick: 0, outbox: 0,
    last: null as null | { at: number; where: string; kind: string } };
  // **and beside them, the refusals nobody did anything wrong to meet**
  // (Q1493 (a)): a judgment on a pair that closed, a proposal pressed in the
  // second after somebody else's adoption. The page answers both itself, so
  // they are counted here and kept out of the error log — see `raceRefusal`.
  const races = newRaceCounts();
  const noteError = (where: 'request' | 'tick' | 'outbox', thrown: unknown): void => {
    // a save the store refused (issue #79) is counted as the store's error
    const e = thrown instanceof NotSavedError && thrown.cause !== undefined ? thrown.cause : thrown;
    errors.total += 1;
    errors[where] += 1;
    const code = (e as { code?: unknown }).code;
    errors.last = { at: Date.now(), where,
      kind: typeof code === 'string' ? code
        : e instanceof Error ? e.constructor.name : typeof e };
  };
  // **A pause is announced, never guessed** (Q1345): the state, its two
  // constants and its sentence are `write-path.ts`'s `PauseState`, since
  // what a pause does is stop writing — this instance persists nothing,
  // refuses every command with 503 and ticks nothing. The admin family
  // makes it, lifts it, and carries its payload on every view answer.
  const pause = new PauseState();
  const persistence = injected ?? await openPersistence(cfg);
  const store = new DocStore(persistence);
  // the snapshots' counts (plan-scaling.md Stage 3), on `/healthz`
  const snapshots = newSnapshotCounts();
  const snapshotOpts = { audit: cfg.snapshotAudit ?? parseSnapshotAudit(undefined),
    counts: snapshots };
  // **the load life-cycle** (Scaling Stage 2, issue #219): a document folded
  // from the store has its engine resumed here, and an unload asks the write
  // path for the row it leaves; `writes` is made below and reached long after
  store.lifecycle = {
    afterLoad: async (doc) => {
      try {
        await resumeBridge(persistence, doc, cfg.engineTuning, snapshotOpts);
      } catch (e) {
        // review #2, finding 1: a half-written bridge state or engine log
        // must quarantine this document's engine, never the whole server —
        // the document itself still serves
        console.error(`document '${doc.id}': engine state failed to load — engine quarantined:`, e);
        asEngineDoc(doc).engineQuarantined = true;
      }
    },
    rowOf: (doc, nowMs) => writes.rowOf(doc, nowMs),
  };
  // **boot loads no document** (Stage 2): the registry routes and ticks them,
  // and each loads on its first request or due tick; `DRAFT_LOAD=eager` is
  // the boot before it, every document folded before `/healthz` answers
  if (cfg.load === 'eager') await store.loadAll();
  else {
    // **…except what would hold the loop past the health check**: a document
    // whose engine has no snapshot this code can take and a long log behind
    // it — every convention after a deploy that changed `engine-core` — is
    // folded here, inside the boot window as every document once was, and
    // its fresh snapshot written; it unloads when idle like any other
    const warm = await store.loadRegistry(Date.now(),
      { codeVersion: codeVersion(), minTail: cfg.warmTail ?? WARM_TAIL });
    for (const id of warm) await store.open(id, 'boot');
  }
  const auth = new Auth(cfg.secret, persistence);
  const mailer = makeMailer(cfg);
  const outbox: MailOutbox = new MailOutbox({
    persistence, mailer,
    mailOff: () => cfg.mailOff,
    revoke: (hash) => auth.revoke(hash),
    // **the give-up door** (SURFACE E34): one pass's dead mail, grouped by the
    // document it was about and handed to that document's own log, so an
    // invitation that never arrived stops looking like one nobody has opened.
    // The write path is made below, needing this outbox; the arrow reaches it
    // when a pass gives up, which is long after.
    gaveUp: (rows): Promise<void> => writes.tellGaveUp(rows),
  });
  const stash = new Stash(persistence);
  const commits = new WriteChain();

  /**
   * The write path (refactor Q1352 (l)): the mail door, the fold clock,
   * `commit` and the mail it relays, the outbox's give-up door and §4.6's
   * metronome — `write-path.ts`, made here with exactly what those read.
   * The error counters stay in this file, since the request path counts
   * into them and `/healthz` serialises them; `noteError` is the whole of
   * the write path's reach into them, so nothing there points back here.
   */
  const writes: WritePath = new WritePath({
    cfg, persistence, store, auth, mailer, outbox, commits, pause,
    noteError,
    closing: () => closing !== null,
    now: () => Date.now(),
    snapshots,
    // an open push stream keeps its document loaded (Stage 2); the hub is
    // made below and asked long after
    watched: (doc) => events.watching(doc),
  });

  const httpsOn = cfg.baseUrl.startsWith('https://');

  /**
   * **The demo document** (design/DEMO.md Stage 1; Q1535): built in memory
   * from the preset once the store has loaded, so a real document already
   * wearing the address is seen and never shadowed. Through the write path
   * like any document, which is what drives its engine; nothing of it
   * reaches the store or the outbox (D1, D3).
   */
  const demo = new Demo({
    store, designDir: cfg.designDir, enabled: cfg.demo === true,
    commit: (doc, nowMs) => writes.commit(doc, nowMs),
    // the visitors' join and lapse (Stage 3) write on the write path's clock
    tOf: (doc, nowMs) => writes.tOf(doc, nowMs),
  });
  await demo.boot();

  /**
   * **The second demo document, `/d/demo2`** (design/DEMO.md §10; Ed,
   * 2026-12-02): the four Top 20 lists, built the same way from its own
   * preset, with **no bots** — the room's phones alone. Opening the QR's link
   * joins at once (`autoJoin`), and a visitor's seat lapses ten minutes after
   * their page last asked for the view (`touchOnView`), checked every 15 s;
   * and the lapse that empties the room resets it (`resetWhenEmpty`).
   */
  // a walk shortens the lapse to watch a room empty (dev only, inside the label)
  let demo2LapseMs = options.demo2VisitorLapseMs ?? DEMO2_VISITOR_LAPSE_MS;
  DEV: {
    const lapse2 = Number(process.env.DRAFT_DEMO2_LAPSE_MS);
    if (Number.isFinite(lapse2) && lapse2 > 0) demo2LapseMs = lapse2;
  }
  const demo2 = new Demo({
    store, designDir: cfg.designDir, enabled: cfg.demo === true,
    commit: (doc, nowMs) => writes.commit(doc, nowMs),
    tOf: (doc, nowMs) => writes.tOf(doc, nowMs),
    slug: DEMO2_SLUG,
    presetFile: DEMO2_PRESET_FILE,
    visitorLapseMs: demo2LapseMs,
    touchOnView: true,
    autoJoin: true,
    resetWhenEmpty: true,
  });
  await demo2.boot();

  /**
   * **The demo's bots** (design/DEMO.md Stages 4–5; Q1535). Idle until the
   * panel's ▶️; they act through `applyCommand` over exactly the slice of the
   * host a member's command reads. Their brain is Claude where the host holds
   * `DRAFT_DEMO_ANTHROPIC_KEY` — and **only** there: `ClaudeDemoModel` is never
   * constructed without it (Stage 5 criterion 4). A dev host may run the
   * deterministic stub instead (`DRAFT_DEMO_STUB=1`), reached through a dynamic
   * import inside the label, so the production artifact holds no stub at all.
   * The heartbeat lapse is shortened the same way (`DRAFT_DEMO_LAPSE_MS`).
   *
   * **The target is the demo document** (`demoTargetOf(demo)`,
   * demo-target.ts): its current generation, and the preset's cast minus the
   * Founder as the bots' seats — never a visitor's seat, never the Founder's,
   * which is Ed's. Built after the demo boots, and stopped before every
   * rebuild retires the generation it acts in. A test may name another
   * target; the dev route may re-point it (`POST /api/dev/demo-target`).
   */
  let stubModel = options.demoModel ?? null;
  const tuning: DraftServerOptions['demoBots'] = { ...options.demoBots };
  DEV: {
    if (process.env.DRAFT_DEMO_STUB === '1' && stubModel === null) {
      const { StubDemoModel } = await import('./demo-model-stub.js');
      stubModel = (info) => new StubDemoModel(info);
    }
    const lapse = Number(process.env.DRAFT_DEMO_LAPSE_MS);
    if (Number.isFinite(lapse) && lapse > 0) tuning.lapseMs = lapse;
  }
  const demoBots = new DemoBots({
    host: { store, persistence, pause, writes, races },
    target: options.demoTarget ?? demoTargetOf(demo),
    claudeKey: stubModel !== null || !!cfg.demoAnthropicKey,
    brain: stubModel !== null ? 'stub' : cfg.demoAnthropicKey ? 'claude' : null,
    modelFor: (id) => {
      const info = modelInfo(id);
      if (info === null) return null;
      if (stubModel !== null) return stubModel(info);
      return cfg.demoAnthropicKey ? new ClaudeDemoModel(info, cfg.demoAnthropicKey) : null;
    },
    ...tuning,
  });
  // a rebuild by any road ends the bots' room before the old generation goes
  // (the Reset route also stops them first, before it reads the preset)
  demo.onRebuild(() => demoBots.stop('reset'));

  /**
   * What every route family reads (Q1352 (m)). Made once; the three surface
   * fields are mutable because a surface upload (Q1347) moves where the page
   * files come from and which commit answers in `x-build`, and both the
   * static family and `/healthz` must see the move.
   */
  // the push streams (Scaling Stage 4): what the short answer carries,
  // compared on a scan — the two lengths per document, and host-wide the
  // pause and the build (a surface upload moves `ctx.buildSha`, read live)
  const events: EventHub = new EventHub({
    lengths: lengthsOf,
    hostKey: (nowMs) => JSON.stringify([pause.now(nowMs), ctx.buildSha]),
    build: () => ctx.buildSha,
    alive: (doc, seat, audience) => audience === 'stranger' || seat === null
      ? true
      : seatAlive(doc.cs, seat, audience === 'applicant' ? seat.slice('app:'.length) : null),
  });
  const ctx: RouteContext = {
    cfg, store, persistence, auth, mailer, outbox, stash, commits, writes, pause,
    errors, races, snapshots, demoBots, bootedAtMs, httpsOn, demo, demo2, events,
    designDir: cfg.designDir,
    buildSha: cfg.buildSha,
    surfaceSha: null,
  };

  /**
   * **`/d/demo2`'s lapse** (DEMO.md §10): a visitor whose page has not asked
   * for the view in ten minutes resigns. On the minute tick like `/d/demo`'s,
   * and between ticks on its own 15 s timer, so leaving lands near ten minutes
   * rather than anywhere up to three; paused, it waits with the store.
   */
  let lapsing2 = false;
  const lapseDemo2 = async (nowMs: number): Promise<void> => {
    if (lapsing2 || pause.now(nowMs) !== null) return;
    lapsing2 = true;
    try {
      await demo2.lapseVisitors(nowMs);
    } catch (e) {
      noteError('tick', e);
      console.error('[demo2] the visitor lapse failed:', e);
    } finally {
      lapsing2 = false;
    }
  };
  const demo2Every = options.demo2LapseEveryMs ?? 15_000;
  const demo2Timer = cfg.demo === true && demo2Every > 0
    ? setInterval(() => { void lapseDemo2(Date.now()); }, demo2Every)
    : null;
  demo2Timer?.unref();

  /** The minute's other housekeeping rides the same metronome: the rate
   *  limiter's stale buckets, swept before the documents are driven. */
  const tick = async (nowMs?: number): Promise<void> => {
    // the buckets are the host's, so they sweep on the wall clock; the
    // documents are each asked for their own now, which is that same wall
    // clock everywhere but a document a dev walk has moved (Q1455)
    sweepBuckets(nowMs ?? Date.now());
    // a demo visitor's seat 30 minutes past its last action leaves (DEMO.md
    // D8) before the documents are driven, so the tick counts the room as it
    // now is; paused, the clock waits with the store, as `writes.tick` does
    if (pause.now(nowMs ?? Date.now()) === null) {
      try {
        await demo.lapseVisitors(nowMs ?? Date.now());
      } catch (e) {
        noteError('tick', e);
        console.error('[demo] the visitor lapse failed:', e);
      }
      await lapseDemo2(nowMs ?? Date.now());
    }
    await writes.tick(nowMs);
    // …and what has gone idle is unloaded (Scaling Stage 2), after the tick
    // so a document it has just driven counts as used; never under eager
    // **on the wall clock**, whatever time a test states: idle is how long
    // nobody has asked, which only the real clock measures
    if (cfg.load !== 'eager') await writes.evictIdle(Date.now(), cfg.idleMs ?? IDLE_MS);
  };

  const server = createServer((req, res) => {
    // one line per response (stage 7): method, path, status, duration.
    // The query string is dropped on purpose — magic-link tokens travel
    // there — and the health check is silent, or the platform's pings
    // would be most of the log.
    const startedMs = Date.now();
    const pathOnly = (req.url ?? '/').split('?')[0]!;
    if (pathOnly !== '/healthz') {
      res.on('finish', () => {
        console.log(`${req.method ?? '-'} ${pathOnly} ${res.statusCode} ` +
          `${Date.now() - startedMs}ms`);
      });
    }
    // one request is one scope (Scaling Stage 2): a document it opens is
    // held until it settles, so an unload never lands under it
    void store.scope(() => route(req, res)).catch((e: unknown) => {
      // module and validation errors are written for members and pass
      // through; anything carrying a system code (fs, net) is internal
      // and says nothing about itself (stage 3, defect 9)
      // …and a save the store refused (issue #79) is internal too, counted by
      // its store error, but its own sentence is the one the member reads
      const notSaved = e instanceof NotSavedError;
      const cause = notSaved && e.cause !== undefined ? e.cause : e;
      const internal = notSaved || typeof (e as { code?: unknown }).code === 'string';
      if (internal) {
        noteError('request', cause);
        console.error(`internal error (#${errors.total}) ${req.method ?? '-'} `
          + `${(req.url ?? '/').split('?')[0]}:`, cause);
      }
      const message = e instanceof Error ? e.message : String(e);
      const reason = cause instanceof Error ? cause.message : String(cause);
      // **and every request that failed lands in the error log** (Q1330) —
      // a refusal the cmd route already wrote carries `logged`; everything
      // else is written here with what the catch knows: the path, the
      // status and the reason. The 500's reason is the full message, which
      // the wire never gets (stage 3, defect 9) and the operator's file may.
      if (!(e as { logged?: boolean }).logged) {
        logError(persistence, { kind: internal ? 'failed' : 'refused',
          status: internal ? 500 : 400, method: req.method ?? '-', path: pathOf(req),
          reason: notSaved ? reason : message });
      }
      if (!res.headersSent) {
        if (notSaved) json(res, 500, { error: message, notSaved: true });
        else if (internal) json(res, 500, { error: 'something went wrong' });
        else json(res, 400, { error: message });
      }
    });
  });

  /**
   * The head of the old chain, and the dispatch that replaced its body: the
   * headers every answer carries, the two refusals that must be made before
   * any row sees the request, then the table in order until one row says it
   * has answered. The 404 at the end is the chain's own.
   */
  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const nowMs = Date.now();
    const url = new URL(req.url ?? '/', cfg.baseUrl);
    // the one origin every Origin header on this request is checked against;
    // read per request, since cfg.baseUrl is settled after listen (port 0)
    const baseOrigin = new URL(cfg.baseUrl).origin;
    const r = makeReq(ctx, req, res, nowMs, url, baseOrigin);
    const { seg } = r;

    // security headers on everything (stage 3, defects 2/9); the page
    // ships large inline scripts, so a script CSP waits for the asset
    // pipeline — these directives bite without breaking it
    res.setHeader('x-content-type-options', 'nosniff');
    // which bytes are answering (see cfg.buildSha): CI polls this after a
    // deploy so that "verified" is a statement about the new build. **A
    // surface upload moves it** (Q1347), which is what makes an open page
    // reload — so this header names the page's commit, not the process's.
    // Which *process* is running is `booted` in `/healthz` (issue #8, F1),
    // and that is the field the deploy lane compares against.
    if (ctx.buildSha !== null) res.setHeader('x-build', ctx.buildSha);
    // tokens, views and interstitials must never sit in a cache
    // (review #1, finding 10)
    if (seg[0] === 'api' || seg[0] === 'auth') {
      res.setHeader('cache-control', 'no-store');
    }
    // a cross-site form must not consume tokens or clobber the session
    // (review #1, finding 13): the interstitial posts same-origin, and a
    // browser that sends Origin at all must agree with us
    if (req.method === 'POST' && seg[0] === 'auth') {
      const origin = req.headers.origin;
      if (origin !== undefined && origin !== baseOrigin) {
        json(res, 403, { error: 'cross-site request refused' });
        return;
      }
    }
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy',
      "frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    if (httpsOn) {
      res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
      // behind the proxy, honour the original protocol: http gets one answer
      if (cfg.trustProxy && req.headers['x-forwarded-proto'] === 'http') {
        res.writeHead(301, { location: cfg.baseUrl + (req.url ?? '/') });
        res.end();
        return;
      }
    }

    // the table, first match wins — and a row may still decline, in which
    // case the walk goes on exactly as the old chain's fallthrough did
    for (const entry of ROUTES) {
      if (!routeMatches(entry, r)) continue;
      if (await entry.handler(ctx, r)) return;
    }

    json(res, 404, { error: 'not found' });
  }

  const close = (): Promise<void> => {
    closing ??= (async () => {
      // the bots first: nothing of theirs may start a commit behind the drain
      demoBots.stop('closing');
      // …and `/d/demo2`'s lapse timer, which commits too
      if (demo2Timer !== null) clearInterval(demo2Timer);
      // …and every push stream (Scaling Stage 4, the spike's finding 1): an
      // open stream is never idle, so `server.close()` below would wait on it
      // until its race gave up — 3.0–4.4 s of every deploy's drain, measured
      events.closeAll();
      // stop accepting, drop idle keep-alives, and give requests in flight
      // a moment to finish — but never wait on them indefinitely (review
      // #2, finding 5): one stalled POST must not stop the drain, the store
      // close and the clean exit that the 10s limit would otherwise cut
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeIdleConnections();
      await Promise.race([closed, new Promise<void>((r) => setTimeout(r, 3_000).unref())]);
      await commits.drain();
      // …and the sender with them (finding 15): a send torn in half by a
      // deploy's SIGTERM leaves a row that is still pending, which the next
      // instance re-offers — so the member gets it twice
      await outbox.drain();
      server.closeAllConnections();
      await closed;
      await persistence.close?.();
    })();
    return closing;
  };

  return { server, store, auth, mailer, outbox, demo, demo2, demoBots, events, snapshots, tick, close };
}
