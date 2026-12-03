/**
 * The whole journey, against a **running server**: found a document, answer
 * every task the rail offers, begin it, acknowledge the grants, then put a
 * caret in the charter and check that a keystroke opens a proposal.
 *
 * This exists because "can I get from founding a document to proposing an
 * amendment?" is a question about the *live* path, and the two probes and
 * `founding-walk.mjs` all drive the fixture — which never reaches `hydrateS`,
 * never polls, and never sends a command. Every live-only bug this project
 * has hit was invisible to them.
 *
 *   npm run server          # in another shell, with a dev outbox
 *   node scripts/journey-walk.mjs [<base-url>]
 *
 * The base defaults to `DRAFT_BASE_URL`, then `PORT`, then 8140 — the
 * server's own default. Under plan-queue the environment names the slot's
 * own server, which is the one to walk.
 *
 * CI's `walks` job runs this at every push, against a dev server it boots
 * itself and hands to all four walks (Q917 (a)).
 *
 * What it does NOT prove: anything that depends on an animation completing.
 * The automation tab runs backgrounded — rAF never fires, transitions never
 * advance — so no flight is asserted here. The **holds themselves** are a
 * different matter and were wrongly lumped in with them until 2026-08-22: a
 * hold needs a pointer held down, not a running animation, and the propose
 * hold is now driven for its full length with a render forced into the
 * middle of it — the case that used to cancel it in silence.
 * Every commit below is driven by a real pointer press for the same reason a
 * synthetic .click() is not enough, and each control is scrolled into view
 * first: a pointer cannot press what is off screen.
 */
import { assertServerBuild, walkBase } from './lib/assert-server.mjs';
import { say, linkIn, onPage, browserFor, installPaste, followLink, landOn } from './lib/walk.mjs';

const BASE = walkBase(process.argv, process.env, 'http://127.0.0.1:8140');
// --empty-text: found the document on a confirmed-empty text (Q649 (a)) and
// propose its first paragraph into the one empty clause the charter renders.
const EMPTY_TEXT = process.argv.includes('--empty-text');
// --new-clause (backlog 204, Q261): instead of rewriting a clause, press
// Enter at the end of the last one — a **gap site**, `G<nLines>` — and propose
// a new clause into it; the wire then holds a candidate whose hunk is a pure
// insertion (`start === end === nLines`).
const NEW_CLAUSE = process.argv.includes('--new-clause');
// **The three foundings** (Q774). The base walk answers everything itself,
// which is one founder in one mood; the two variants below are the other two,
// and each was written to break something. `--delegate-all` hands every
// delegable setting to the membership as it is served, which is the path that
// found Q775 — a delegated 🌡️ left 🪜 owed and unservable, and not one of the
// eleven questions came back (both settings left the surface with the bar on
// 2026-09-15, Q1362; the walk still drives every question there is). `--proposals-first` takes 🍾 💡 ⚖️ 🏛️ the moment
// any of them is offered rather than in rail order, which is the Q645 shape:
// acknowledging what a question hands you before answering the question.
// A delegating founding cannot *begin* — §9.0b resolves no blind question on
// one voice — so it ends at a served 🍾 that says what it is waiting for,
// which is the whole of what Q773 asks for and is asserted as such.
const DELEGATE_ALL = process.argv.includes('--delegate-all');
// **The sign control** (Q770, plan-queue 59): `--authorship=<rung>` is the 👤
// rung the founding takes, `sealedElective` by default — the rung under which
// the editing card carries the sign choice. The propose step asserts the
// control is there, signs, and reads the founder's name back off the wire;
// under a fixed rung (`--authorship=sealed`) it asserts the control is absent
// and the proposal unsigned.
//
// **The rung is named by its value, never by its words** (entry 136,
// 2026-09-01). This carried a frozen map of the five 👤 labels until Ed's copy
// sweeps of 2026-08-31/09-01 made every rung a clause sentence — after which
// `sealedElective` matched nothing, the walk silently took the *first* option
// on the card (`anonymous`), and the three steps below reported a missing sign
// control as the page's fault. It is the same shape as entry 87's delegate
// rung: copy is Ed's to change, `data-val` is the page's own name for the
// value and survives every rewording of it (CP1 leaves it on the button).
const AUTHORSHIP = (process.argv.find((a) => a.startsWith('--authorship=')) || '').split('=')[1] || 'sealedElective';
const ELECTIVE = AUTHORSHIP === 'anonymousElective' || AUTHORSHIP === 'sealedElective';
const PROPOSALS_FIRST = process.argv.includes('--proposals-first');
// **Which gesture this run drives** (backlog 184): no override by default, so
// the walk follows the page's own `COMMIT_GESTURE`; `--gesture=hold|click`
// pins it, which is how both positions are walked from one build.
const GESTURE = (process.argv.find((a) => a.startsWith('--gesture=')) || '').split('=')[1] || '';
const PROPOSALS = ['begin', 'canpropose', 'canjudge', 'grant-voice'];
/**
 * **SURFACE §2's card lifecycle, L1–L9, each row mapped to the step of this
 * walk that performs it** (Q1239, Ed 2026-09-07; built 2026-09-08).
 * `spec-check`'s `checkLifecycle` reads this literal: every row of the table
 * has a key here and every key is printed by an `L('Ln')` line below, so the
 * table and the walk cannot drift apart in silence. Each line asserts the
 * row's *Close* and *Persistence* cells on the live path — the value is the
 * line's label, the comment the cells it holds. Where a cell reads false the
 * red line is the finding (QUESTIONS 1286), never a line softened to pass.
 */
const LIFECYCLE = {
  L1: 'L1 set',        // a setting of yours is set: on commit; the tab goes grey (every founder set in the loop)
  L2: 'L2 ✋ saved',    // an answer about yourself: on Save; your member row, and still there after a reload
  L3: 'L3 answered',   // a blind question answered (--delegate-all): on ✓; the entry leaves the rail, the card shows the count
  L4: 'L4 judged',     // a judgment cast: ✓ closes; the pair's own entry files as ⏳, the other pairs' stay lit (pairs 3, pairs 7)
  L5: 'L5 proposed',   // a motion committed (and a text proposal, Q1485 (A)): on Propose the card closes; the ✏️ entry pinned
  L6: 'L6 📧 sent',    // 📧 send: the card closes on send; the clause says to check your inbox
  L7: 'L7 owed OK',    // a decision you are owed: on OK, one press, persisted per member; the change's history is its record behind the tab (1564.5 (b))
  L8: 'L8 grant OK',   // a power arrives: on OK; ACK_KEYS per seat — not served again after a reload, the socket held
  L9: 'L9 🗑️',        // 🗑️: always closes; un-actioned input reverted (⏱️'s number, ✋'s text), the set value untouched
};
const L = (k) => LIFECYCLE[k].padEnd(11) + '· ';
// **what the rail says for a few seconds after a press** (Q1485 (A), Ed
// 2026-09-21: *Close, and say so*) — `COPY.session.rail.justProposed`, quoted
// here rather than read out of the page, so a copy edit that drops it reddens
// this walk rather than passing silently
const JUST_PROPOSED = 'Proposed — the members are deciding';
// Q911: a walk on a default port will drive whatever process is listening,
// and a stale one serves today's page over a week-old engine — so the first
// thing this does is refuse a server that is not this tree.
const health = await assertServerBuild(BASE, 'journey-walk');
// which server this run drove, said out loud: the base is now the
// environment's as often as it is a person's (entry 105)
say(`journey-walk against ${BASE} · build ${health.build ?? 'unreported'}`);

const browser = await browserFor().launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
if (GESTURE) await page.addInitScript((g) => { window.COMMIT_GESTURE_OVERRIDE = g; }, GESTURE);
// the three pastes below hand the column their own clipboard: a `DataTransfer`
// on an untrusted event is chromium-only (walk.mjs's `installPaste`)
await installPaste(page);
const errors = [];
/**
 * **A page error a step is *about*** (plan stage 5b), the same discipline as
 * `expectRefused` below: the one throw this walk performs in order to be
 * reported. Named by its message, and only for as long as the step that
 * pushed it is running — a blanket allowance would hide the boot errors
 * this list exists to catch (Q1281).
 */
const expectThrown = [];
const noteThrown = (s) => { if (!expectThrown.some((re) => re.test(s))) errors.push(s); };
page.on('pageerror', (e) => noteThrown(String(e)));
// **A refused command is a failure even when the walk recovers from it**
// (2026-08-22). Both of the day's birth bugs went straight past this walk:
// a held commit fired twice, so the second 📧 send asked for the address the
// first had just reserved and was told 409 *that address is taken* — and the
// page dutifully walked back to 📍, which the walk simply drove through. The
// surface's own recovery is what hid it, so the check belongs at the wire.
const refused = [];
// the propose command, watched at the wire: the page’s own state says a draft
// is "mine" either way, so the only unambiguous answer is what the server was
// asked and what it said back
let proposeStatus = null;
page.on('response', (r) => { if (r.request().method() === 'POST' &&
  /propose-text/.test(r.request().postData() || '')) proposeStatus = r.status(); });
// …and it says **which** command and why. `400 POST /cmd` names the wire and
// nothing else, which on a page that posts every act through one route is a
// line you have to go and reproduce by hand.
/**
 * **A refusal a step is *about*** (plan-queue 43). The rule above stands for
 * everything else; what this excuses is the one act the walk performs in
 * order to be refused — the ❌ door pressed against an invitee after 🍾,
 * whose 400 *is* the assertion. It excuses by naming the command in the
 * body, never by a blanket allowance, and only for as long as the step that
 * pushed the pattern is running: the step that adds one takes it back out.
 */
const expectRefused = [];
page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) {
  const body = String(r.request().postData() || '');
  if (expectRefused.some((re) => re.test(body))) return;
  const at = refused.push(r.status() + ' ' + r.request().method() + ' ' + new URL(r.url()).pathname +
    ' ' + String(r.request().postData() || '').slice(0, 120)) - 1;
  r.text().then((b) => { refused[at] += ' → ' + b.slice(0, 160); }).catch(() => {});
} });
// the page hands — waiting, opening, clicking, typing, the press — are the
// walks' shared ones (scripts/lib/walk.mjs), bound to this page with its own
// timings: a click scrolls the control into view and settles 420ms
const { T, open, clickIn, typeIn, pageGesture, press } = onPage(page);

const rail = () => page.evaluate(() => [...document.querySelectorAll('#rail li')]
  .map((li) => li.dataset.q || ((li.querySelector('[data-card]') || { dataset: {} }).dataset.card) || '?'));
// the page's own founding readout (`window.__founding`): what is served, what
// is owed, where every key in ORDER stands, and the module's `readiness()`.
// The rail is read from the DOM above because that is what a founder sees;
// *why* it holds what it holds cannot be read from the DOM at all.
const founding = () => page.evaluate(() => (window.__founding ? window.__founding() : null));

/* ---- the birth: title, link, address, then the magic link saves it ---- */
const stuck = [];
/* **A control that is not there is a FAIL line, never a TypeError** (item 261,
 * deferred until now). `page.$` answers `null` for a miss, and every
 * `scrollIntoViewIfNeeded()` / `boundingBox()` on that answer threw — which on
 * 2026-08-31 crashed the walk one step after `typing · FAIL`, so the run ended
 * with a stack trace where the report should have been and CI could say only
 * *it died*. Every such handle comes through here: the miss is said, counted,
 * and handed back as `null` for the caller to skip on. */
const handle = async (sel, what) => {
  const h = await page.$(sel);
  if (h) return h;
  say(what.padEnd(11).slice(0, 11) + '· FAIL: no ' + what + ' on the page — ' + sel);
  stuck.push(what);
  return null;
};
const TITLE = 'Journey ' + Date.now();
await page.goto(BASE + '/');
await T(800);
// on its own line, so the gesture is on the record without moving any line
// another check reads (backlog 184)
say('gesture    · ' + (await pageGesture()) + (GESTURE ? ' (--gesture=' + GESTURE + ')' : ' (the page\'s own)'));
await open('title');
await typeIn('.setupcard [data-titlelane]', TITLE);
await press(1250);
// **The birth says which card it has just pressed** (entry 203): the birth is
// four cards in a fixed order and any one of them can stop it, so a walk that
// prints only its end cannot say where it stopped. The lines are this walk's
// too, though it was never the one that stalled — the next card added to the
// order will stall whichever walk was not taught it.
say('birth      · 📝 title pressed');
await open('slug');
await press(1250);
say('birth      · 📍 slug pressed');
await open('myemail');
await typeIn('.setupcard input[type="email"]', 'ada@example.org');
await press(1250);
say('birth      · 📧 sent');
await T(1600);
// L6 — the card closes on send, and the clause reads the cell's own words:
// *checking their email* (the ⏳ it wears is the wait that is about you). Y2's
// re-open on refusal is not driven here: the address is fresh, and a refused
// birth address is `slug-walk`'s ground.
{
  const l6 = await page.evaluate(() => {
    const chip = document.querySelector('.achip[data-chip="myemail"]');
    const para = document.querySelector('.cpara[data-para="myemail"]') || (chip && chip.closest('.cpara'));
    return { card: !!document.querySelector('.setupcard'),
      clause: para ? para.textContent.replace(/\s+/g, ' ').trim() : null };
  });
  const l6Ok = !l6.card && !!l6.clause && /checking their email/i.test(l6.clause);
  say(L('L6') + (l6Ok ? 'the card closed on send; the clause reads “' + l6.clause.slice(0, 80) + '”'
    : 'FAIL: card still open ' + l6.card + ' · clause ' + JSON.stringify(l6.clause)));
  if (!l6Ok) stuck.push('L6: 📧 closes on send and the clause says to check your inbox');
}

const outbox = await (await fetch(BASE + '/api/dev/outbox')).json();
const held = outbox.mails || outbox;
const mails = held.filter((m) => JSON.stringify(m).includes(TITLE));
if (!mails.length) {
  const openCard = await page.evaluate(() => {
    const c = document.querySelector('.setupcard');
    return c ? (c.dataset.k || (c.querySelector('[data-tab]') || { dataset: {} }).dataset.tab || 'some card') : null;
  });
  say('FAIL: no creation mail for ' + TITLE + ' — the outbox held ' + held.length +
    ' mail(s), none for this title; the open card was ' + JSON.stringify(openCard) +
    ' (null means the birth is done and the mail is genuinely missing)');
  await browser.close();
  process.exit(1);
}
const link = linkIn(mails[mails.length - 1]);
await landOn(page, link);
for (let i = 0; i < 40 && !page.url().includes('/d/'); i++) await T(500);
await T(2200);
say('birth      · saved at ' + page.url());
// **The pen, ✋ and 🖼️ are what the save asks for** (Ed, 2026-08-22, widened by
// Q980). Every *setting* below ✒️ in the founding order commits with the pen it
// hands over, so until it is acknowledged they are tasks the founder may not
// action — and a task you may not action is not shown at all. The two personal
// cards are the exception the pen's rule does not reach: they are committed
// with no power at all, so they stand at the save and block nothing (F2, F3).
// **And 🏛️ is the save's too, for a founder who is a member** (Q1365, Ed
// 2026-09-15: *you should get a 🏛️ grant when you first become a member*) — a
// grant is news and blocks nothing, so it stood beside the pen from the save.
// **Since #223 the walk reads the Rules top to bottom** (G6, Ed 2026-10-03):
// 🎩 on the Founded line is the save's question, answered with no power, ✒️
// arrives once it is answered, and the founder-member's 🏛️ at its own place
// after 👥 — an invitee's and an applicant's still on arrival.
const atSave = await rail();
const saveWant = ['hat', 'myname', 'mypic'];
const saveOk = JSON.stringify([...atSave].sort()) === JSON.stringify(saveWant);
say('at save    · rail ' + JSON.stringify(atSave) +
  (saveOk ? '' : '  FAIL: expected 🎩 with ✋ and 🖼️, and nothing else'));
if (!saveOk) stuck.push('rail at save');
// **The column carries the document's name from the save** (backlog 33, Ed:
// *immediately after the birth, when my named document opens for the first
// time, the Text area should already have the title and hairline above it*).
// The hairline and the title are facts about the document, so they stand at
// the head of the column the founder is invited to write in — and since
// backlog 204 the text's 📝 tab stands beside them **from the save**, in the
// riding `#ridetab`, there being no task whose turn it waits for; the
// pre-save heading that said the same thing a screen higher is gone by the
// same act. Checked live because this is the one step the fixture cannot
// reach: the save is a real POST and a real magic link.
const proseHead = await page.evaluate(() => ({
  dochead: (document.getElementById('dochead') || {}).textContent || null,
  hairline: !!document.querySelector('.cpara.docsep'),
  chips: document.querySelectorAll('.cpara.textanchor .achip').length,
  tab: !!document.querySelector('#ridetab .achip[data-tab="text"]'),
  editable: document.getElementById('prose').getAttribute('contenteditable'),
  presave: !!(document.getElementById('titlepara') || {}).offsetParent,
}));
const headOk = proseHead.dochead === TITLE && proseHead.hairline &&
  proseHead.chips === 0 && proseHead.tab && proseHead.editable === 'false' && !proseHead.presave;
say('at save    · prose head ' + JSON.stringify(proseHead) +
  (headOk ? '' : '  FAIL: the column should head with the hairline, the title and the riding 📝 tab, in read mode'));
if (!headOk) stuck.push('the prose column head at the save');

/* ---- the text, written from the save (backlog 204) ----------------------
 * 📄's task is gone: the founder presses 📝, writes, and the row's ✒️ saves
 * — no OK anywhere, and nothing in the founding waits for it. With
 * --empty-text the column is left alone and 🍾 confirms it empty (Q1080). */
if (!EMPTY_TEXT) {
  const wrote = await page.evaluate(() => {
    const tab = document.querySelector('#ridetab .achip[data-tab="text"]');
    if (!tab) return { tab: false };
    tab.click();
    const pr = document.getElementById('prose');
    const ghost = document.querySelector('#charter > .prose');
    const out = { tab: true, editable: pr.getAttribute('contenteditable'),
      editing: document.getElementById('doc').classList.contains('editing'),
      row: !!document.querySelector('#proserow [data-proposalrow]'),
      // the charter's empty pre-🍾 column must stay invisible: no height,
      // no card (Ed's QA, 2026-08-30 — the edit-mode lift once gave it 100vh)
      ghostH: ghost ? Math.round(ghost.getBoundingClientRect().height) : 0 };
    // **a paste first, into the empty column** (Q1314's shape; Q1313): several
    // paragraphs as a ClipboardEvent carrying text/plain — a heading, a bold
    // word, a bullet — through the page's own paste handler, as a founder
    // pasting a starting text does. Into the *empty* column: with the caret
    // in an empty block Chromium's insertHTML flattens the pasted blocks into
    // one line (a finding of 2026-09-11, recorded under Q1314, not fixed here).
    // The two lines the walk has always written lead, so the column's first
    // block stays a paragraph: the geometry rules below (the tab level with
    // the first line, the lift of 24px) are measured against a paragraph,
    // and a lvl1 heading first brings its own top margin and rule.
    pr.focus({ preventScroll: true });
    window.__paste(pr, { text: 'The clubhouse shall be kept open on Tuesdays.\n\nEvery member may bring one guest.\n\n' +
      '# House rules\n\nGuests sign the **book** at the door.\n\n- No dogs' });
    pr.classList.remove('empty');
    pr.dispatchEvent(new InputEvent('input', { bubbles: true }));
    // **the card's geometry before 🍾** (Ed's QA, 2026-08-30): the tab rests
    // centred on the first line box (Q1402 — level with its top while the
    // two were both 30px); at the page's end the card's foot is `.doc`'s
    // own and the row floats over it at the window's foot
    return out;
  });
  await T(300);
  Object.assign(wrote, await page.evaluate(() => {
    const pr = document.getElementById('prose');
    const tab = document.querySelector('#ridetab .achip[data-tab="text"]');
    const row = document.querySelector('#proserow [data-proposalrow]');
    const first = pr.firstElementChild;
    const lineCentre = (el) => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight); const pt = parseFloat(cs.paddingTop) || 0;
      return r.top + pt + (Number.isFinite(lh) ? lh : r.height - pt) / 2;
    };
    const centre = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    const o = { lineDelta: tab && first ? Math.round(centre(tab) - lineCentre(first)) : null };
    window.scrollTo(0, document.body.scrollHeight);
    const doc = document.querySelector('.doc').getBoundingClientRect();
    o.footDelta = Math.round(doc.bottom - pr.getBoundingClientRect().bottom);
    o.rowAtFoot = row ? Math.round(doc.bottom - row.getBoundingClientRect().bottom) : null;
    o.tabRode = tab ? tab.getBoundingClientRect().top < innerHeight / 2 : null;
    window.scrollTo(0, 0);
    return o;
  }));
  await T(300);
  /* ---- the strip before 🍾 (Q1313, Ed 2026-09-11: *same strip as after 🍾*)
   * B · I at the lifted column's top right — the charter's own strip,
   * measured as the edit-mode step measures it after 🍾: 1px inside the card's
   * top edge, --s2 inside its right, no lane controls and no `[]` anywhere; B
   * and I dark until the column holds the caret. Then Q1314's shape — a paste
   * of several paragraphs, as a ClipboardEvent carrying text/plain — after
   * which the row's ✒️ must be live.
   * **And since Q1467 edit mode IS the source** (Ed, 2026-09-19): the column
   * shows the characters — `**book**`, `# House rules`, `- No dogs` — in the
   * document's own face, never monospace, each block still wearing the rank
   * its marker names; B on a word already between `**` takes the marks off,
   * and a second press puts them back. ✒️ then confirms exactly that text. */
  const stripAt = () => page.evaluate(() => {
    const pr = document.getElementById('prose');
    const st = document.querySelector('#prosectl .lanectl');
    if (!st) return null;
    const r = st.getBoundingClientRect(), c = pr.getBoundingClientRect();
    return { order: [...st.querySelectorAll('button')].map((x) => x.textContent.trim()).join(''),
      top: Math.round(r.top - c.top), right: Math.round(c.right - r.right),
      laneCtl: document.querySelectorAll('.lanebox .lanectl').length,
      anyMode: document.querySelectorAll('.lmode, [data-act="col-mode"]').length,
      fmtDark: [...st.querySelectorAll('.lfmt')].every((x) => x.disabled),
      src: pr.classList.contains('mdsrc'),
      mono: /mono|Menlo|Consolas/i.test(getComputedStyle(pr).fontFamily) };
  });
  // select a run of characters inside the block that holds it, by text
  const selectIn = (word) => page.evaluate((w) => {
    const pr = document.getElementById('prose');
    pr.focus({ preventScroll: true });
    const blk = [...pr.children].find((b) => b.textContent.includes(w));
    if (!blk) return false;
    const walk = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
    let node, at = null;
    while ((node = walk.nextNode())) {
      const i = node.nodeValue.indexOf(w);
      if (i >= 0) { at = [node, i]; break; }
    }
    if (!at) return false;
    const r = document.createRange();
    r.setStart(at[0], at[1]); r.setEnd(at[0], at[1] + w.length);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    return true;
  }, word);
  const pressStrip = async (sel) => {
    const box = await page.evaluate((s) => {
      const b = document.querySelector(s);
      if (!b || b.disabled) return null;
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, sel);
    if (!box) return false;
    await page.mouse.click(box.x, box.y);
    await T(300);
    return true;
  };
  // **The founder's column read as the page reads it** (`proseText`): since
  // Q1467 the column shows its source while it is edited and its rendering
  // while it is read, so a raw `textContent` is a fact about the view and
  // never about the text. This is the one read-out both views share.
  const proseSrc = () => page.evaluate(() => {
    const pr = document.getElementById('prose');
    return [...pr.children].map((b) => {
      if (pr.classList.contains('mdsrc')) return b.textContent;
      const m = b.className.match(/lvl(\d)/);
      return (m ? '#'.repeat(+m[1]) + ' ' : b.classList.contains('bullet') ? '- ' : '') + window.CARDS.htmlToMd(b);
    }).join('\n').trim();
  });
  const bookLine = () => page.evaluate(() => {
    const pr = document.getElementById('prose');
    const b = [...pr.children].find((x) => /book/.test(x.textContent));
    return b ? b.textContent : null;
  });
  const stripRest = await stripAt();
  // B and I follow the caret a tick behind focusout, so each state is read
  // after one
  const fmtDark = () => page.evaluate(() => [...document.querySelectorAll('#prosectl .lfmt')].every((x) => x.disabled));
  await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await T(60);
  const wasDark = await fmtDark();
  await page.evaluate(() => document.getElementById('prose').focus({ preventScroll: true }));
  await T(60);
  const darkThenLit = { dark: wasDark, lit: !(await fmtDark()) };
  const pasted = true;
  const afterPaste = await page.evaluate(() => {
    const pr = document.getElementById('prose');
    const b = document.querySelector('#proserow [data-act="row-commit"]');
    return { blocks: pr.children.length, penLive: !!(b && !b.disabled),
      heading: !!pr.querySelector('.docline.lvl1'), rendered: !!pr.querySelector('strong'),
      bullet: !!pr.querySelector('.bullet') };
  });
  const srcChars = await page.evaluate(() => {
    const pr = document.getElementById('prose');
    return { stars: [...pr.children].some((b) => /\*\*book\*\*/.test(b.textContent)),
      hash: [...pr.children].some((b) => /^# House rules$/.test(b.textContent)),
      dash: [...pr.children].some((b) => /^- No dogs$/.test(b.textContent)),
      dressed: !!pr.querySelector('.docline, .bullet') };
  });
  // B on a word the marks already hold takes them off; B again puts them back
  const selected = await selectIn('book');
  const unbolded = (await pressStrip('#prosectl [data-fmt="bold"]')) ? await bookLine() : null;
  const reselected = await selectIn('book');
  const rebolded = (await pressStrip('#prosectl [data-fmt="bold"]')) ? await bookLine() : null;
  const stripPreOk = !!stripRest && stripRest.order === 'BI' && stripRest.top === 1 && stripRest.right === 8 &&
    stripRest.laneCtl === 0 && stripRest.anyMode === 0 && stripRest.src && !stripRest.mono &&
    !!darkThenLit && darkThenLit.dark && darkThenLit.lit &&
    pasted && afterPaste.blocks === 5 && afterPaste.penLive && afterPaste.heading && !afterPaste.rendered && afterPaste.bullet &&
    srcChars.stars && srcChars.hash && srcChars.dash && srcChars.dressed &&
    selected && reselected && unbolded === 'Guests sign the book at the door.' &&
    rebolded === 'Guests sign the **book** at the door.';
  say('strip pre  · ' + (stripPreOk ? 'B · I at the card\'s top right before 🍾, no [], dark until the caret, a pasted text lights ✒️, the column shows the characters in the document\'s own face with every rank kept, and B takes the marks off a bold word and puts them back'
    : 'FAIL: ' + JSON.stringify({ stripRest, darkThenLit, afterPaste, srcChars, selected, unbolded, reselected, rebolded })));
  if (!stripPreOk) stuck.push('the strip before 🍾');
  // the strip rides: at the page's end it is stuck under the navbar and wears
  // its ground — and **the 📝 tab does not ride with it** (Q1516 (2), Ed
  // 2026-09-23): it rests at the text's heading, scrolled off the top with it
  const rode = await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
    return new Promise((res) => requestAnimationFrame(() => setTimeout(() => {
      const st = document.getElementById('prosectl');
      const tab = document.querySelector('#ridetab .achip[data-tab="text"]');
      const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 58;
      const o = { detached: st.classList.contains('detached'),
        stripTop: Math.round(st.querySelector('.lanectl').getBoundingClientRect().top),
        tabBottom: Math.round(tab.getBoundingClientRect().bottom), navH };
      window.scrollTo(0, 0);
      res(o);
    }, 120)));
  });
  await T(200);
  const rodeOk = rode.detached && rode.stripTop >= rode.navH - 1 && rode.tabBottom < rode.navH;
  say('strip ride · ' + (rodeOk ? 'the strip stuck under the navbar, ground on; the 📝 tab left at the text’s heading (' + rode.tabBottom + 'px), not riding' : 'FAIL: ' + JSON.stringify(rode)));
  if (!rodeOk) stuck.push('the strip riding before 🍾');
  // what ✒️ will send: the column read as the page reads it (`proseText`)
  const expectedText = await proseSrc();
  const saved = await page.evaluate(() => {
    const b = document.querySelector('#proserow [data-act="row-commit"]');
    const glyph = b ? window.CARDS.glyphTextOf(b).trim() : null;
    if (!b || b.disabled) return { glyph, live: false };
    b.click();
    return { glyph, live: true };
  });
  await T(600);
  const confirmed = await page.evaluate(() =>
    fetch(location.pathname.replace('/d/', '/api/d/') + '/view').then((r) => r.json())
      .then((v) => ({ textConfirmed: !!v.textConfirmed, text: v.text })));
  const wroteOk = wrote.tab && wrote.editable === 'true' && wrote.editing && wrote.row && wrote.ghostH === 0 &&
    Math.abs(wrote.lineDelta) <= 1 && Math.abs(wrote.footDelta) <= 1 && Math.abs(wrote.rowAtFoot) <= 2 && wrote.tabRode &&
    saved.glyph === '✒️' && saved.live && confirmed.textConfirmed && /Tuesdays/.test(String(confirmed.text || '')) &&
    // …and the text confirmed is the column as read, marks written back as source (Q1313)
    confirmed.text === expectedText && /\*\*book\*\*/.test(confirmed.text) && /^# House rules$/m.test(confirmed.text);
  say('text       · ' + (wroteOk ? '📝 enters edit mode, the row wears ✒️, the charter column stays invisible, and one press saves the column — no OK; the marks saved as source'
    : 'FAIL: ' + JSON.stringify({ wrote, saved, confirmed, expectedText })));
  if (!wroteOk) stuck.push('writing the text from the save');
  /* ---- Q1314's enable path: a paste into a **confirmed** column must light
   * ✒️ (Ed, 2026-09-11: after pasting the starting text the row's ✒️ stayed
   * dark). One paragraph pasted at the end, as a ClipboardEvent carrying
   * text/plain; the row lit through the column's input listener; pressed,
   * the second confirm carries the line. Since #193 (Ed, 2026-10-02) the row
   * is never dark — with nothing changed ✒️ is the way out of edit mode — so
   * *lit* is read from what the press would do: the tooltip says *Saved*
   * while the column matches, *Save the text* once it does not. */
  const pasteLit = await page.evaluate(() => {
    const pr = document.getElementById('prose');
    pr.focus({ preventScroll: true });
    const d = document.createElement('div'); d.innerHTML = '<br>'; pr.appendChild(d);
    const r = document.createRange(); r.setStart(d, 0); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    const b = document.querySelector('#proserow [data-act="row-commit"]');
    const darkBefore = !!(b && b.title === window.COPY.page.proseRow.saved);
    // two paragraphs into an **empty block** — Chromium nests the pasted
    // divs inside it, and the column must unwrap them (Q1314's second shape)
    // with Windows line ends, as Chrome's clipboard hands them over (Q1432): the
    // column strips the return, and the confirmed text below has none
    window.__paste(pr, { text: 'Members pay dues by March.\r\nGuests sign the book.' });
    return { darkBefore };
  });
  await T(400);
  // …and a clipboard carrying **HTML alone** (Q1314's first shape: nothing
  // was inserted and ✒️ stayed dark), on a fresh empty line at the end (a
  // one-line paste into a block that has words stays inline, by design)
  await page.evaluate(() => {
    const pr = document.getElementById('prose');
    const d = document.createElement('div'); d.innerHTML = '<br>'; pr.appendChild(d);
    const r = document.createRange(); r.setStart(d, 0); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    window.__paste(pr, { html: '<p>The bar closes at <b>eleven</b>.</p>' });
  });
  await T(400);
  Object.assign(pasteLit, await page.evaluate(() => {
    const b = document.querySelector('#proserow [data-act="row-commit"]');
    const lit = !!(b && !b.disabled && b.title === window.COPY.page.proseRow.save);
    const blocks = [...document.getElementById('prose').children].map((c) => c.textContent);
    if (lit) b.click();
    return { lit, blocks };
  }));
  await T(700);
  const confirmedAgain = await page.evaluate(() =>
    fetch(location.pathname.replace('/d/', '/api/d/') + '/view').then((r) => r.json()).then((v) => v.text));
  const pasteLitOk = pasteLit.darkBefore && pasteLit.lit &&
    confirmedAgain === expectedText + '\nMembers pay dues by March.\nGuests sign the book.\nThe bar closes at eleven.';
  say('paste ✒️   · ' + (pasteLitOk ? 'a two-paragraph paste into an empty block stands as two lines, an HTML-only clipboard pastes its words, the row lights, and the press confirms all three'
    : 'FAIL: ' + JSON.stringify({ pasteLit, confirmedAgain })));
  if (!pasteLitOk) stuck.push('✒️ after a paste (Q1314)');
  /* ---- a click outside leaves edit mode before 🍾 (Q1315, Ed 2026-09-11:
   * *clicking outside of cards should close them*) — on nothing, in the
   * rail's empty space: the mode off, the row gone, the column's text kept;
   * 📝 again brings the mode back with the same text.
   * **The text is read as the page reads it** (`proseSrc`, `proseText`'s own
   * shape): since Q1467 the column shows its source while it is edited and
   * its rendering while it is read, so a raw `textContent` compared across
   * the boundary compares two views rather than two texts. */
  const outsidePre = await (async () => {
    const before = await proseSrc();
    const pt = await page.evaluate(() => {
      const r = document.querySelector('aside.queue').getBoundingClientRect();
      const x = Math.round(r.x + r.width / 2), y = Math.round(Math.max(40, Math.min(innerHeight - 40, r.bottom - 40)));
      const hit = document.elementFromPoint(x, y);
      return { x, y, hit: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') + '.' + hit.className : null };
    });
    await page.mouse.click(pt.x, pt.y);
    await T(400);
    const left = await page.evaluate(() => ({
      editing: document.getElementById('doc').classList.contains('editing'),
      editable: document.getElementById('prose').getAttribute('contenteditable'),
      row: !!document.querySelector('#proserow [data-proposalrow]'),
      strip: !!document.querySelector('#prosectl .lanectl') }));
    left.text = await proseSrc();
    await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
    await T(300);
    const back = await page.evaluate(() => ({
      editing: document.getElementById('doc').classList.contains('editing'),
      strip: !!document.querySelector('#prosectl .lanectl') }));
    back.text = await proseSrc();
    return { hit: pt.hit, left, back, kept: left.text === before && back.text === before };
  })();
  const outsidePreOk = !outsidePre.left.editing && outsidePre.left.editable === 'false' && !outsidePre.left.row &&
    !outsidePre.left.strip && outsidePre.back.editing && outsidePre.back.strip && outsidePre.kept;
  say('outside pre· ' + (outsidePreOk ? 'a click on ' + outsidePre.hit + ' leaves edit mode — no row, no strip, the text kept — and 📝 brings it back'
    : 'FAIL: ' + JSON.stringify(outsidePre)));
  if (!outsidePreOk) stuck.push('the outside click before 🍾');
  // leaving: 📝 again, the column back to read mode
  await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
  await T(200);
}

/* ---- the founding: whatever the rail asks, one task at a time ---- */
// how many options an open card offers, so the walk can try the next one when
// the first leaves the ✓ dark: a blind answer's rungs are not interchangeable
// (*At a set time* wants a date beside it), and the walk must not assume that
// the first thing it can click is a complete answer.
const options = (wantDelegate) => page.evaluate((del) => {
  const all = [...document.querySelectorAll('.setupcard [data-set],.setupcard [data-ans]')]
    .filter((x) => (x.dataset.val || x.dataset.ansval) && x.offsetParent !== null);
  // **The delegate rung is found by its own class, never by its words.** This
  // read `/delegate/i` over the label until entry 87 renamed it *Let the
  // membership decide this* — after which `--delegate-all` silently handed over
  // nothing at all, answered every question itself, walked to a begun document
  // and failed at its own last line. Copy is Ed's to change; `.delegrung` is the
  // page's own name for the rung and survives every rewording of it.
  const isDel = (x) => !!x.closest('.delegrung');
  const wanted = del ? all.filter(isDel) : all.filter((x) => !isDel(x));
  // **The label is the block's text, not the button's** (CP1, 2026-08-31):
  // every radio reads *Prefer this* now, so the words that name an option
  // live on its `.opttext`; the button is the fallback for a textless block
  // (Indifferent), whose radio names the act itself.
  // **And it is the whole text** (entry 136, 2026-09-01): it was cut to 48
  // characters for the log, and once the rungs became clause sentences 👤's
  // *sealed* and *sealedElective* shared their first 64 — so the walk asked
  // for one and clicked the other, silently. Cutting is the printing's job
  // now (`short`), never the matching's.
  const labelOf = (x) => { const p = x.closest('.pick');
    const t = p && p.querySelector('.opttext');
    return ((t && t.textContent) || x.textContent).trim(); };
  return (wanted.length ? wanted : all).map(labelOf);
}, wantDelegate);
const short = (s) => (s && s.length > 48 ? s.slice(0, 47) + '…' : s);
// the same question the other way round: which of the labels on the open card
// belong to the delegate rung, so *what was chosen* can be told apart from its
// wording at the two sites below that used to match on it
const delegLabels = () => page.evaluate(() =>
  [...document.querySelectorAll('.setupcard .delegrung [data-set],.setupcard .delegrung [data-ans]')]
    .filter((x) => (x.dataset.val || x.dataset.ansval))
    .map((x) => { const p = x.closest('.pick');
      const t = p && p.querySelector('.opttext');
      return ((t && t.textContent) || x.textContent).trim(); }));
// the label a value wears **right now**, read off the open card: the one
// bridge between a run's `--authorship=<rung>` and a picker that works in
// labels, so no wording is ever written down here (see AUTHORSHIP above)
const labelForValue = (key, val) => page.evaluate(([k, v]) => {
  const o = document.querySelector('.setupcard [data-set="' + k + '"][data-val="' + v + '"]');
  if (!o || o.offsetParent === null) return null;
  const p = o.closest('.pick');
  const t = p && p.querySelector('.opttext');
  return ((t && t.textContent) || o.textContent).trim();
}, [key, val]);
const pickOption = (label) => page.evaluate((l) => {
  const labelOf = (x) => { const p = x.closest('.pick');
    const t = p && p.querySelector('.opttext');
    return ((t && t.textContent) || x.textContent).trim(); };
  const o = [...document.querySelectorAll('.setupcard [data-set],.setupcard [data-ans]')]
    .filter((x) => (x.dataset.val || x.dataset.ansval) && x.offsetParent !== null)
    .find((x) => labelOf(x) === l);
  if (!o) return null;
  o.scrollIntoView({ block: 'center' });
  const r = o.getBoundingClientRect();
  return { x: r.x + 14, y: r.y + r.height / 2 };
}, label);
/* **A date the walk types is counted from the run, never written down** (found
 * 2026-09-18 18:00, when the literal below — `2026-09-18T18:00` — became the
 * past and every document the walk founded closed the moment it began: forty
 * FAIL lines from `amendment` onwards, all of them *the document has closed*,
 * and the same on main. A wall-clock literal in a walk is a time bomb with the
 * fuse written on it. `datetime-local` takes local time with no zone, which is
 * what the page's own field holds. */
const dateIn = (days) => {
  const d = new Date(Date.now() + days * 86_400_000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
};
const fillFields = () => page.evaluate((when) => {
  // **One number per choice group** (Q1162): 👥 draws two blocks each with
  // its own box, and filling both would answer in two forms at once — the
  // last claim winning, which committed a count of 5 in a room of 2. The
  // first block is the share form, which is what the walk always answered.
  const takenChoice = new Set();
  return document.querySelectorAll('.setupcard input, .setupcard textarea').forEach((n) => {
    // **A consent slider always has a value and still needs touching** — it is
    // greyed until it is, because a range control with no default still paints
    // its thumb somewhere. So it cannot be skipped for having a `.value` the
    // way every other field is: the walk has to move it and say so.
    // **and both events, because the page listens for both**: a blind answer's
    // own fields (`[data-ansnum]`, `[data-ansdate]`) write on `change`, where
    // every founder-side field writes on `input`. Dispatching only `input` left
    // ⏱️'s answer reading *Not answered yet* beside a filled-in number.
    const fire = () => { for (const e of ['input', 'change'])
      n.dispatchEvent(new Event(e, { bubbles: true })); };
    if (n.type === 'range') {
      // A consent slider always has a value and still needs touching — it is
      // greyed until it is, because a range control with no default still
      // paints its thumb somewhere. So it cannot be skipped for having a
      // `.value` the way every other field is. Snapped to its own step: 👥's
      // share runs 5–100 by 5s, and an off-grid answer is not one a member
      // could give. (🌡️ was the other one until entry 165 made it rungs, and
      // it left the surface altogether with Q1362.)
      const lo = +n.min || 0; const hi = +n.max || 100; const st = +n.step || 1;
      n.value = String(Math.min(hi, lo + Math.round((hi - lo) / 2 / st) * st));
      return fire();
    }
    if (n.value || /^(email|radio|checkbox|file|hidden|color)$/.test(n.type)) return;
    if (n.type === 'number') {
      const ch = n.closest('.choice');
      if (ch && takenChoice.has(ch)) return;
      if (ch) takenChoice.add(ch);
      n.value = String(Math.max(+n.min || 1, 5));
    }
    else if (n.type === 'datetime-local') n.value = when;
    else n.value = 'The club shall meet on the first Tuesday.';
    fire();
  });
}, dateIn(30));
const committable = () => page.evaluate(() =>
  [...document.querySelectorAll('.setupcard .commitrow button')]
    .some((x) => !x.disabled && !/🗑/.test(x.textContent) && !x.querySelector('[data-gl="bin"]')));

/* ---- the invite door (backlog 51, Q811–Q816) ---------------------------
 * Ed, on genesis: *I managed to invite one additional member … and further
 * ones don't work; their names don't appear in the list, and they don't
 * receive emails.* Every act on the 🪪 card was fire-and-forget, so a refusal
 * and a success looked identical — which is why this is checked **here**: the
 * fixture never sends a command, so no refusal exists there to be swallowed.
 * Three things, at the two moments they can each go wrong. */
const STAMP = String(Date.now()).slice(-8);
const GUEST1 = 'bo' + STAMP + '@example.org';
const GUEST2 = 'cy' + STAMP + '@example.org';
// the membership as the clause states it: address and chips, per row
// **and the name and the face on it** (Q850): the register is public, so
// what a row *says* about a person is as checkable as that it is there.
// `.nm` carries the chips too, so the name is its first text node; the face
// is an `.emojiface` glyph or the `.av` that stood in for one.
/* **The register is the document's own text now** (entry 95, Q916). This
 * read `.roster.clauselist .rperson` inside the 🪪 card, and once that
 * markup went it matched nothing at all — so every row assertion in this
 * walk was reading an empty array. Membership is one lvl-3 subsection per
 * status, `.memrow` beneath each. Three consequences worth knowing:
 *
 *  · `memSub` renders **the card instead of its rows** whenever a card in
 *    that subsection's pile is open, so a row can only be read with the
 *    card shut — hence `closeCard` before every read below.
 *  · **an invitation sent is a row under *Members* wearing *invited***
 *    (Q1557, Ed 2026-09-26; *email failed* in its place on the Founder's
 *    page where the mail gave up), so `rowsUnder('invitees')` reads the
 *    *Members* rows that wear one of those two tags, and nothing else.
 *  · `memRow` prints an address only until a name arrives, so an invitee is
 *    found by address and a joined member by name — never both. */
const MEM_SEC = { members: 'cs-mem-members', invitees: 'cs-mem-members',
  applications: 'cs-mem-applications-for-membership', removal: 'cs-mem-proposed-for-removal' };
const INVITED_TAGS = ['invited', 'email failed'];
// **A click on nothing outside the card closes it** (SURFACE C2, Ed
// 2026-09-06): every close in this walk is that gesture, with a real pointer,
// on the blank column left of the document — so the rule is exercised at each
// of its call sites, and a card that stays open under it is a failure that
// names itself. The chip was the old way; it still works, but is not the rule.
const closeCard = async () => {
  const had = await page.evaluate(() => !!document.querySelector('.setupcard'));
  if (!had) return;
  // the spot has to be nothing *now*: the page scrolls as the walk goes, and
  // the column left of the document holds the contents rail's links at the
  // top — so it is searched for, by the page's own test, rather than assumed
  const spot = await page.evaluate(() => {
    const d = document.getElementById('doc').getBoundingClientRect();
    const x = Math.max(8, d.left - 60);
    const control = 'a, button, input, textarea, select, label, [role="button"], [contenteditable="true"], ' +
      '.achip, [data-tab], [data-card], [data-anchor], [data-q], [data-toc], .setupcard, .sugg, nav, aside';
    for (let y = window.innerHeight - 60; y > 80; y -= 40) {
      const el = document.elementFromPoint(x, y);
      if (el && !el.closest(control)) return { x, y };
    }
    return null;
  });
  if (!spot) { stuck.push('no dead spot to click beside the document'); return; }
  await page.mouse.click(spot.x, spot.y);
  await T(480);
  const still = await page.evaluate(() => !!document.querySelector('.setupcard'));
  if (still) {
    stuck.push('a click on nothing outside the open card did not close it (SURFACE C2)');
    await page.evaluate(() => { const a = document.querySelector('.setupcard .chipcol .achip'); if (a) a.click(); });
    await T(420);
  }
};
/** Rows under one Membership subsection, or null if the heading is absent. */
const rowsUnder = (which) => page.evaluate(([id, tags]) => {
  const h = document.getElementById(id);
  if (!h) return null;
  const body = h.nextElementSibling;
  if (!body) return [];
  return [...body.querySelectorAll('.memrow')]
    .filter((r) => !r.classList.contains('nobody'))
    .filter((r) => !tags || [...r.querySelectorAll('.chip')].some((c) => tags.includes(c.textContent.trim())))
    .map((r) => ({
      // the name alone: a tag is read by the filter above, not matched as text
      t: [...((r.querySelector('.mn') || {}).childNodes || [])]
        .filter((n) => !(n.nodeType === 1 && n.classList.contains('chip')))
        .map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim(),
      face: ((r.querySelector('.emojiface') || {}).textContent ||
        ((r.querySelector('.av') || {}).className || '(no avatar)')).trim(),
    }));
}, [MEM_SEC[which], which === 'invitees' ? INVITED_TAGS : null]);
const refusalLine = () => page.evaluate(() =>
  ((document.querySelector('.setupcard .why.refusal') || {}).textContent || '').trim());
// **One box since Q1166** (Ed's card review, 2026-09-02): the single-address
// field and its Enter-sends promise (Q814) retired with it — Enter in a
// multi-line box is a newline — and the send is the commit row's ✒️.
const inviteFrom = async (addr) => {
  await typeIn('.setupcard [data-emails]', addr);
  await T(120);
  await clickIn('.setupcard .commitrow [data-act="invite"]');
  await T(900);
};
const inviteDoorPreBegin = async () => {
  await inviteFrom(GUEST1);
  await inviteFrom(GUEST2);
  // the rows live under *Members*, tagged *invited* (Q1557), beside the open ✉️ card
  // front of — so it is shut to read them, and opened again to carry on
  await closeCard();
  const rows = (await rowsUnder('invitees')) || [];
  // an invitee has given no name, so `memRow` shows the address — as its
  // local part, which is what the row prints and all there is to match on
  const isRowFor = (r, a) => r.t.includes(a) || r.t === a.split('@')[0];
  const listed = [GUEST1, GUEST2].filter((a) => rows.some((r) => isRowFor(r, a)));
  say('invite ×2  · ' + JSON.stringify(rows.map((r) => r.t)) +
    (listed.length === 2 ? '' : '  FAIL: both should be listed under Members, tagged invited'));
  if (listed.length !== 2) stuck.push('two invitations from the single-name field');
  await open('invite');

  const ob = await (await fetch(BASE + '/api/dev/outbox')).json();
  const posted = JSON.stringify(ob.mails || ob);
  const mailed = [GUEST1, GUEST2].filter((a) => posted.includes(a));
  say('their mail · ' + mailed.length + ' of 2 in the outbox' +
    (mailed.length === 2 ? '' : '  FAIL: an invitation with no mail is the reported symptom'));
  if (mailed.length !== 2) stuck.push('invitation mail');

  // **A door that will not open says why** (Q811), and the address is
  // compared the way the store compares it (Q815): the store lowercases
  // every address it takes, so a case variant used to walk past the page's
  // own check into a server refusal nobody could see.
  await inviteFrom(GUEST1.toUpperCase());
  const said = await refusalLine();
  const refusalOk = /already on the membership/i.test(said);
  say('refusal    · ' + (refusalOk ? '“' + said + '”'
    : 'FAIL: a duplicate address said ' + JSON.stringify(said)));
  if (!refusalOk) stuck.push('the refusal sentence on ✉️');
  // and it is about what is in the field, so the next keystroke retires it
  await typeIn('.setupcard [data-emails]', '');
  await T(220);
  const cleared = !(await refusalLine());
  say('cleared    · ' + (cleared ? 'the next keystroke retires it'
    : 'FAIL: the refusal outlived the field'));
  if (!cleared) stuck.push('the refusal did not clear');
  // **A pasted list names every address that did not go** (Q1342, Ed
  // 2026-09-12: *one sentence per refused address, all standing*): three
  // lines, one already on the membership, one that is not an address, one
  // fresh — two refusal lines under the card, each naming its address, the
  // box left holding exactly the two that were refused, the fresh one sent.
  const GUEST3 = 'di' + STAMP + '@example.org';
  expectRefused.push(/not-an-address@/); // the server's refusal of it is the point
  await inviteFrom([GUEST1, 'not-an-address@', GUEST3].join('\n'));
  await T(900);
  const pasted = await page.evaluate(() => ({
    lines: [...document.querySelectorAll('.setupcard .why.refusal')].map((e) => e.textContent.trim()),
    box: ((document.querySelector('.setupcard [data-emails]') || {}).value || '').split('\n').filter(Boolean),
  }));
  // the rows are read with the card closed, as `invite ×2` reads them
  await closeCard();
  const rows3 = (await rowsUnder('invitees')) || [];
  await open('invite');
  const pastedOk = pasted.lines.length === 2 &&
    pasted.lines.some((l) => l.includes(GUEST1) && /already on the membership/i.test(l)) &&
    pasted.lines.some((l) => l.startsWith('not-an-address@') && /not sent/i.test(l)) &&
    pasted.box.join() === [GUEST1, 'not-an-address@'].join() &&
    rows3.some((r) => isRowFor(r, GUEST3));
  say('paste ×3   · ' + (pastedOk ? 'two refusal lines, each naming its address · the box keeps the two · the third is under Members, tagged invited'
    : 'FAIL: ' + JSON.stringify({ ...pasted, rows: rows3.map((r) => r.t) })));
  if (!pastedOk) stuck.push('the pasted list\'s refusals (Q1342)');
  await typeIn('.setupcard [data-emails]', '');
  await T(220);

  // **The mark sits on the act, and the row only closes** (entry 37). The
  // direct ✉️ sends from the field, so the ✒️ belongs on the send; the row's
  // own ✒️ was a pen over a card with no value to set — `invite` is a
  // `DOOR_KEY`, never a `MANAGED_KEY`, so `[data-confirm]` closed the card
  // having done nothing, after running the hold and flying the pen out of the
  // wallet. What is asserted is the whole of the correction: the send wears
  // ✒️, and the row holds 🗑️ and a ✓ that closes and **no** `[data-confirm]`.
  // The button's height rides along because a 52×40 glyph button in a flex row
  // beside a `flex: 1` input is the one thing that could come out a different
  // size from every other pen button on the page.
  // **The send is the row's commit since Q1166** (Ed's card review): the box
  // is the body, ✒️ sends from the commit row, and there is no closing ✓ and
  // no [data-confirm] pen — the mark still sits on the act.
  const marks = await page.evaluate(() => {
    const c = document.querySelector('.setupcard');
    const row = c && c.querySelector('.commitrow');
    const send = row && row.querySelector('[data-act="invite"]');
    return {
      send: send ? window.CARDS.glyphTextOf(send).trim() : '(no send button)',
      h: send ? Math.round(send.getBoundingClientRect().height) : 0,
      title: send ? send.title : '',
      // the box is empty here, so the bin is drawn and dark (1541.9, Q1541
      // stage 5) — and so is the send, over the empty box (Part 4 .18)
      bin: !!(row && row.querySelector('[data-revert], [data-act="bin"]')),
      binDark: !!(row && row.querySelector('[data-act="bin"][disabled]')),
      sendDark: !!(send && send.disabled),
      confirm: !!(row && row.querySelector('[data-confirm]')),
    };
  });
  const marksOk = marks.send === '✒️' && marks.bin && marks.binDark && marks.sendDark && !marks.confirm;
  say('the mark   · send ' + JSON.stringify(marks.send) + ' (' + marks.h + 'px, “' +
    marks.title + '”) · row 🗑️ ' + marks.bin + (marks.binDark ? ' (dark)' : '') + (marks.sendDark ? ' · ✒️ dark' : '') +
    ' confirm ' + marks.confirm +
    (marksOk ? '' : '  FAIL: the ✒️ send belongs on the row, with 🗑️ and no pen — both dark over the empty box'));
  if (!marksOk) stuck.push('the ✒️ on ✉️’s row');
};

/* ---- a second seat (backlog 50, Q842–Q848) ------------------------------
 * Ed's ruling, and the whole of what it changes: *a setting that predates you
 * is simply what the document says; a power handed to you is news addressed
 * to you.* Neither half of it can be seen from the founder's chair, and
 * nothing else in the project drives a second one — `dev-ladder.ts` presses
 * every owed OK for every member in one go at the constitution rung, and
 * `founding-walk.mjs` is the founder alone in the fixture. So an invited
 * member follows their own invitation into a second browser context here,
 * and their seat is asked the two questions:
 *   1 — pre-Begin, is anything the founder set before this arrival being
 *       served as an acknowledgement? (Nine were, on every real document.)
 *   2 — post-Begin, does **one** press of OK dismiss an amendment's task?
 *       It took two: the press sent `give-ok` and re-rendered against the
 *       view fetched before it, which put the task straight back. The
 *       reload is the tell — the second half of the check passed before the
 *       fix only *after* a reload, which is the signature of the mechanism.
 */
// the constitutional settings, in the page's own keys: what a founder settles
// during the founding and what a late arrival used to be handed nine of
const PREDATING = ['ending', 'quorum', 'authorship', 'judgments',
  'chamber', 'lapse', 'applications', 'removal'];
const AMENDED = 'chamber'; // 🌍, constitutional and founder-held after this founding
let guestPage = null;
let guestOks = 0;
// E41's own press (Q1447): `guestOks` counts `give-ok` alone, and a failed
// motion's OK is `ack-held` — a second counter rather than a widened regex,
// so *one press, one command* stays assertable for each of them separately
let guestHeldOks = 0;
// the readout and the rail, read the way `founding()` and `rail()` read the
// founder's — the rail from the DOM, because that is what the member sees
const guestState = () => guestPage.evaluate(() => ({
  f: window.__founding ? window.__founding() : null,
  rail: [...document.querySelectorAll('#rail li')].map((li) => li.dataset.q ||
    ((li.querySelector('[data-card]') || { dataset: {} }).dataset.card) || '?'),
}));
const invitationLink = async (addr) => {
  const ob = await (await fetch(BASE + '/api/dev/outbox')).json();
  const mail = (ob.mails || ob).find((m) => JSON.stringify(m).includes(addr));
  return mail ? linkIn(mail) : null;
};
const guestLand = async (url) => {
  await landOn(guestPage, url);
  for (let i = 0; i < 40 && !guestPage.url().includes('/d/'); i++) {
    await guestPage.waitForTimeout(500);
  }
  await guestPage.waitForTimeout(2600);
};
const secondSeatPreBegin = async () => {
  const link = await invitationLink(GUEST1);
  if (!link) {
    say('second seat· FAIL: no invitation link in the outbox for ' + GUEST1);
    stuck.push('the invitation link'); return;
  }
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  guestPage = await ctx.newPage();
  guestPage.on('pageerror', (e) => noteThrown('[guest] ' + String(e)));
  guestPage.on('response', (r) => { if (r.request().method() === 'POST' &&
    /give-ok/.test(r.request().postData() || '')) guestOks += 1; });
  guestPage.on('response', (r) => { if (r.request().method() === 'POST' &&
    /ack-held/.test(r.request().postData() || '')) guestHeldOks += 1; });
  guestPage.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) {
    // the same allowance as the founder's listener: a refusal a step is
    // *about*, named by its body for as long as the step runs (Q1330's step)
    if (expectRefused.some((re) => re.test(String(r.request().postData() || '')))) return;
    refused.push('[guest] ' + r.status() + ' ' + r.request().method() + ' ' +
      new URL(r.url()).pathname + ' ' + String(r.request().postData() || '').slice(0, 120));
  } });
  await guestLand(link);
  const { f } = await guestState();
  if (!f) {
    say('second seat· FAIL: no window.__founding in the invited seat at ' + guestPage.url());
    stuck.push('the member seat'); return;
  }
  say('second seat· ' + GUEST1.split('@')[0] + ' at ' + guestPage.url() +
    ' · founder=' + f.amFounder + ' begun=' + f.constituted);
  if (f.amFounder || f.constituted) {
    say('             FAIL: the invited seat should be a member of an unbegun document');
    stuck.push('the invited seat');
  }
  const owed = (f.served || []).filter((k) => PREDATING.includes(k));
  say('predates   · ' + (owed.length === 0
    ? 'nothing set before this arrival is served · served ' + JSON.stringify(f.served)
    : 'FAIL: ' + JSON.stringify(owed) + ' are served as acknowledgements before 🍾'));
  if (owed.length) stuck.push('pre-Begin acks in the member seat: ' + owed.join(','));
  /* **…and 🏛️ reaches them as *Accept Constitutional Proposals*** (Q1502,
   * Ed 2026-09-22; the rail matching the card since Q1556 (14)): a body
   * about 🏛️ alone, in Ed's words since #223, and the commit *Accept 🏛️*
   * (Q1541.24). Read
   * and closed, never pressed — what the OK then opens is the member
   * questions walk's. */
  const voice = await guestPage.evaluate(async () => {
    const b = document.querySelector('#rail [data-card="grant-voice"]');
    if (!b) return null;
    b.click();
    await new Promise((r) => setTimeout(r, 900));
    const c = document.querySelector('.setupcard[data-setupcard="grant-voice"]');
    const ok = c && c.querySelector('[data-ok]');
    const out = { title: b.getAttribute('title'),
      word: ok ? window.CARDS.glyphTextOf(ok).replace(/\s+/g, ' ').trim() : null,
      body: c ? c.innerText.replace(/\s+/g, ' ').slice(0, 600) : null };
    const a = c && c.querySelector('.chipcol .achip'); if (a) a.click();
    return out;
  });
  await guestPage.waitForTimeout(400);
  const voiceOk = !!voice && voice.word === 'Accept 🏛️' && /^Accept Constitutional Proposals\b/.test(voice.title || '') &&
    /Members may only make one at a time, and it passes only when all members agree to it\./.test(voice.body || '');
  say('activate   · ' + (voiceOk ? 'the member’s 🏛️ grant reads “' + voice.word + '”, titled ' + voice.title
    : 'FAIL: ' + JSON.stringify(voice)));
  if (!voiceOk) stuck.push('the member’s 🏛️ grant (Q1502)');
};
/* ---- names and faces reach every seat (backlog 42, Q850–Q853) -----------
 * The register is public by the spec's own test — names, pictures, who has
 * arrived — and the module has always projected all three to every seat. The
 * page threw two thirds of it away: it read `rec.name` only on the push that
 * *created* a row, and skipped the founder's row outright, so an invitee read
 * the founder as *Anonymous*, never saw their face, and never saw a name
 * anybody chose after their row already existed.
 *
 * It is a second-seat bug by construction. From the founder's own chair every
 * name on the page is one the founder's page put there, so no fixture walk and
 * no single-seat walk can see it — which is why it is checked here, and why
 * both directions run through the **4s poll** rather than a reload: a reload
 * rebuilds the rows from the module and would pass either way.
 */
const FOUNDER_NAME = 'Ada Lovelace';
const FOUNDER_FACE = 'e🦉';
const GUEST_NAME = 'Bo Marlowe';
const GUEST_FACE = 'e🦊';
// Set at the wire, for the reason the amendment below is: what is under test
// is what the *other* seat renders, and driving ✋ and 🖼️ through their own
// cards would be two more things to go wrong inside one check. Both were
// committed through their own cards earlier in this walk, so the surface half
// of setting an identity is covered where it belongs.
const setIdentityAt = (pg, args) => pg.evaluate((a) =>
  fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: 'set-identity', args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), args);
const identityReachesEverySeat = async () => {
  if (!guestPage) return; // its own failure, already reported
  const said = await setIdentityAt(page, { name: FOUNDER_NAME, picture: FOUNDER_FACE });
  if (said && said.error) {
    say('identity   · FAIL: the founder could not set a name and a face · ' +
      JSON.stringify(said.error));
    stuck.push('set-identity for the founder'); return;
  }
  await T(5500); // one poll in the member's seat, and a little air
  // the Founded line is where the founder appears in the document, and it is
  // drawn from the founder's own roster row — the row that was skipped
  const founded = await guestPage.evaluate(() => {
    const p = document.querySelector('.cpv.founded');
    return p ? { text: p.textContent.replace(/\s+/g, ' ').trim(),
      face: ((p.querySelector('.emojiface') || {}).textContent ||
        ((p.querySelector('.av') || {}).className || '(no avatar)')).trim() } : null;
  });
  if (!founded) {
    say('the founder· FAIL: no Founded line in the invited seat');
    stuck.push('the Founded line in the member seat'); return;
  }
  const named = founded.text.includes(FOUNDER_NAME) && !/Anonymous/.test(founded.text);
  say('the founder· ' + JSON.stringify(founded) +
    (named ? '' : '  FAIL: the invited seat should read the founder’s name, never Anonymous'));
  if (!named) stuck.push('the founder’s name in the member seat');
  const faced = founded.face === FOUNDER_FACE.slice(1);
  say('their face · ' + (faced ? 'the founder’s face reaches the invited seat'
    : 'FAIL: expected ' + FOUNDER_FACE.slice(1) + ', got ' + JSON.stringify(founded.face)));
  if (!faced) stuck.push('the founder’s face in the member seat');

  // …and the other way, which is the half that has nothing to do with the
  // founder at all: a member chooses a name and a face on their own seat,
  // long after their row was pushed, and it reaches the register everybody
  // else is reading.
  const back = await setIdentityAt(guestPage, { name: GUEST_NAME, picture: GUEST_FACE });
  if (back && back.error) {
    say('identity   · FAIL: the member could not set a name and a face · ' +
      JSON.stringify(back.error));
    stuck.push('set-identity for the member'); return;
  }
  await T(5500);
  // the register is document text now (entry 95), so it is read with every
  // card shut — and by this point the guest has joined and named themselves,
  // so they are under *Members* and found by name: `memRow` prints an
  // address only while there is no name to print instead
  await closeCard();
  const rows = await rowsUnder('members');
  if (rows === null) {
    say('their seat · FAIL: no Members subsection to read the register from');
    stuck.push('the Members subsection'); return;
  }
  const row = rows.find((r) => r.t.includes(GUEST_NAME));
  const reached = !!row && row.face === GUEST_FACE.slice(1);
  say('their seat · ' + JSON.stringify(row || rows.map((r) => r.t)) +
    (reached ? '' : '  FAIL: a name and a face chosen after the row existed did not reach the founder'));
  if (!reached) stuck.push('the member’s name and face in the founder’s register');
};

/* ---- L2 and L9 (SURFACE §2, Q1239) --------------------------------------
 * The two presses the walk did not make. **L2**: an answer about yourself is
 * saved — ✋ typed and Saved on the live path closes on Save, lands on your
 * member row, and is still there after a reload. **L9**: 🗑️ on a card with
 * un-actioned input puts it back — ⏱️'s set number typed over and binned is
 * untouched in the document and the reopened card shows the set value; text
 * typed on ✋ and binned is gone on reopen, the row unchanged. Both at the
 * last moment before 🍾, where every founder card is still the founder's own
 * and the register is on the page. Read with the card shut where the rows
 * are read (`memSub` draws the card in place of its rows). */
const lifecycleL2 = async () => {
  if (!(await open('myname'))) { say(L('L2') + 'FAIL: no ✋ tab to open'); stuck.push('L2: the ✋ tab'); return; }
  await typeIn('.setupcard input[data-txt="myname"]', FOUNDER_NAME);
  await T(200);
  const label = await press(1250);
  const closed = !(await page.evaluate(() => !!document.querySelector('.setupcard')));
  const rowNow = ((await rowsUnder('members')) || []).find((r) => r.t.includes(FOUNDER_NAME)) || null;
  await page.reload();
  await T(3200);
  const rowAfter = ((await rowsUnder('members')) || []).find((r) => r.t.includes(FOUNDER_NAME)) || null;
  const ok = !!label && closed && !!rowNow && !!rowAfter;
  say(L('L2') + (ok ? '✋ Saved (' + label + ') closes the card; the member row reads “' + rowNow.t + '” and still does after a reload'
    : 'FAIL: pressed ' + JSON.stringify(label) + ' · closed ' + closed + ' · row ' + JSON.stringify(rowNow) +
      ' · after reload ' + JSON.stringify(rowAfter)));
  if (!ok) stuck.push('L2: ✋ saved on the live path');
};
/* ---- Q1327: a draft on ✋ survives a render ------------------------------
 * The member types a new name and does not commit it; somebody else moves
 * the room (the founder re-sets their own face by wire — `setIdentity`
 * always emits, so the seq moves and nothing else changes); the member's
 * next 4s poll renders. What must hold (Ed, 2026-09-11: *draft jumped to the
 * head block, picker reset*): the field still reads the draft with the caret
 * where it was, no *keep* block wears the draft, the register still reads the
 * committed name, and the card is still open. Second-seat by construction:
 * in a quiet room no render lands between typing and the commit. */
/* **🎩 from a member's seat says what it stands at** (Q1503, Ed's convention
 * observation 2026-09-22: *"Set to [blank]"*). A member opening the founder's
 * 🎩 met `readBody`'s *Set to* line with no `VALUE.hat` behind it. Since
 * Q1541 stage 3b it is the sentence that stands, wearing its pill, and no
 * row — read here on the guest seat, and closed by its tab so the rest of
 * the seat's walk sees the page it always saw. */
const hatFromMemberSeat = async () => {
  if (!guestPage) return;
  const opened = await guestPage.evaluate(() => {
    const el = document.querySelector('#band [data-tab="hat"]');
    if (!el) return false;
    el.click();
    return true;
  });
  await guestPage.waitForTimeout(420);
  if (!opened) { say('hat        · FAIL: no 🎩 tab in the member seat'); stuck.push('Q1503: the 🎩 tab'); return; }
  // **the locked 🎩 is read** (Q1541 stage 3b): its first line the sentence
  // that stands, wearing the pill as a fact; the unchosen sentence is not
  // drawn (1541.6 (a)), and nothing on the card commits (CP9)
  const r = await guestPage.evaluate(() => {
    const c = document.querySelector('.setupcard');
    const line = c?.querySelector('[data-fact="place"]');
    const out = {
      radios: c ? c.querySelectorAll('.choice .pick, .lanepick').length : -1,
      line: (line?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      pill: !!c?.querySelector('.standpill'),
      row: !!c?.querySelector('[data-slot="row"]'),
      setTo: /Set to/.test(c?.textContent ?? ''),
    };
    document.querySelector('.setupcard .chipcol .achip')?.click();
    return out;
  });
  await guestPage.waitForTimeout(400);
  const ok = r.radios === 0 && /^The Founder is (not )?part of the membership\./.test(r.line) && r.pill && !r.row && !r.setTo;
  say('hat        · ' + (ok ? 'ok' : 'FAIL') + ': 🎩 on the member seat — “' + r.line + '”' +
    (r.pill ? ' wearing its pill' : ', NO pill') + ', ' + r.radios + ' radios' + (r.row ? ', a row' : '') + (r.setTo ? ', a *Set to* line' : ''));
  if (!ok) stuck.push('Q1503: 🎩 on the member seat');
};

const DRAFT_NAME = 'Draft Name';
const draftSurvivesRender = async () => {
  if (!guestPage) return; // its own failure, already reported
  const opened = await guestPage.evaluate(() => {
    const el = document.querySelector('#rail [data-card="myname"], #band [data-tab="myname"]');
    if (!el) return false;
    el.click();
    return true;
  });
  await guestPage.waitForTimeout(420);
  if (!opened) { say('draft      · FAIL: no ✋ tab in the member seat'); stuck.push('Q1327: the ✋ tab'); return; }
  const typed = await guestPage.evaluate((v) => {
    const el = document.querySelector('.setupcard input[data-txt="myname"]');
    if (!el) return false;
    el.focus();
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.setSelectionRange(5, 5);
    return true;
  }, DRAFT_NAME);
  if (!typed) { say('draft      · FAIL: no ✋ field in the member seat'); stuck.push('Q1327: the ✋ field'); return; }
  const said = await setIdentityAt(page, { picture: FOUNDER_FACE });
  if (said && said.error) { say('draft      · FAIL: the founder could not move the room · ' + JSON.stringify(said.error)); stuck.push('Q1327: the movement'); return; }
  await T(5500); // one poll in the member's seat, and a little air
  const after = await guestPage.evaluate((v) => {
    const el = document.querySelector('.setupcard input[data-txt="myname"]');
    const blocks = [...document.querySelectorAll('.setupcard .choice .pick .opttext')]
      .map((b) => b.textContent.trim()).filter((t) => t.includes(v));
    return { open: !!document.querySelector('.setupcard'), value: el ? el.value : null,
      focused: !!el && document.activeElement === el, caret: el ? el.selectionStart : null,
      draftAsBlock: blocks.length };
  }, DRAFT_NAME);
  // the register's rows, read the way `rowsUnder` reads them
  const rows = (await guestPage.evaluate(() => [...document.querySelectorAll('.memrow .mn')]
    .map((r) => r.textContent.replace(/\s+/g, ' ').trim()))) || [];
  const ok = after.open && after.value === DRAFT_NAME && after.focused && after.caret === 5 &&
    after.draftAsBlock === 0 && !rows.some((t) => t.includes(DRAFT_NAME));
  say('draft      · ' + (ok ? '✋ typed “' + DRAFT_NAME + '”, the room moved, the poll rendered: the field still reads it at caret 5 and no block wears it'
    : 'FAIL: ' + JSON.stringify(after) + ' · rows with the draft ' + rows.filter((t) => t.includes(DRAFT_NAME)).length));
  if (!ok) stuck.push('Q1327: a draft on ✋ survives a render');
  // 🗑️ puts the draft back and closes, so the seat carries nothing on
  await guestPage.evaluate(() => { const b = document.querySelector('.setupcard [data-revert]'); if (b) b.click(); });
  await guestPage.waitForTimeout(420);
};
const lifecycleL9 = async () => {
  const rateValue = () => page.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json())
    // the module's view rides under `view` on the wire (`cs.v.view` in the page)
    .then((v) => JSON.stringify((((v.view || v).settings || []).find((s) => s.setting === 'rate') || {}).value)));
  const field = (sel) => page.evaluate((s) => (document.querySelector(s) || {}).value, sel);
  const cardOpen = () => page.evaluate(() => !!document.querySelector('.setupcard'));
  // ⏱️ — the set number typed over, then binned
  if (!(await open('rate'))) { say(L('L9') + 'FAIL: no ⏱️ tab to open'); stuck.push('L9: the ⏱️ tab'); return; }
  const before = await rateValue();
  const v0 = await field('.setupcard input[data-num="dripN"]');
  const typed = String((+v0 || 5) + 7);
  await typeIn('.setupcard input[data-num="dripN"]', typed);
  await T(250);
  /* **Closing a card is not discarding, and neither is the 4s poll**
   * (SURFACE C3, issue #11, F4). The typed number is left standing and the
   * card is closed the ordinary way — no 🗑️ — and then the *room* moves, so
   * the next poll carries a full view and hydration runs over every setting
   * but the open one, of which there is now none. The value written into a
   * card the member has not committed is theirs until they commit it or bin
   * it: nothing else may take it back, least of all a timer they cannot see.
   * The room is moved by the other seat's own picture, set and then put
   * back, because it is the one change in this walk that nothing later
   * reads. Confirming Q1161's half of it too: the number is not re-derived
   * from the minutes, so a blank here is the minutes having been reverted
   * underneath it. */
  await closeCard();
  if (guestPage) {
    const moved = await setIdentityAt(guestPage, { picture: 'e🦁' });
    if (moved && moved.error) {
      say(L('L9') + 'FAIL: the room would not move · ' + JSON.stringify(moved.error));
      stuck.push('L9: moving the room');
    }
    await T(5500);
    const kept = (await open('rate')) ? await field('.setupcard input[data-num="dripN"]') : '(would not reopen)';
    const keptOk = kept === typed;
    say(L('L9') + (keptOk
      ? '⏱️ ' + typed + ' typed and the card closed unsent; the room moved twice and the poll left it alone (C3)'
      : 'FAIL: the poll took back what was typed into a closed ⏱️ — reopened reads ' +
        JSON.stringify(kept) + ', expected ' + JSON.stringify(typed) + ' (SURFACE C3)'));
    if (!keptOk) stuck.push('L9: the poll reverted an uncommitted ⏱️');
    await setIdentityAt(guestPage, { picture: GUEST_FACE });
    await T(1200);
    if (!(await cardOpen()) && !(await open('rate'))) {
      say(L('L9') + 'FAIL: ⏱️ would not reopen for the 🗑️'); stuck.push('L9: the ⏱️ tab'); return;
    }
  }
  await clickIn('.setupcard [data-revert]');
  const closed = !(await cardOpen());
  const after = await rateValue();
  const reopened = (await open('rate')) ? await field('.setupcard input[data-num="dripN"]') : '(would not reopen)';
  await closeCard();
  const rateOk = closed && before === after && reopened === v0 && v0 !== undefined;
  say(L('L9') + (rateOk ? '⏱️ ' + v0 + ' typed over as ' + typed + ', 🗑️ closes; the document still holds ' + before +
      ' and the reopened card reads ' + reopened
    : 'FAIL: ⏱️ · closed ' + closed + ' · value ' + before + ' → ' + after + ' · reopened reads ' +
      JSON.stringify(reopened) + ' (set ' + JSON.stringify(v0) + ')'));
  if (!rateOk) stuck.push('L9: 🗑️ on ⏱️');
  // ✋ — text typed, then binned: gone on reopen, the row untouched
  if (!(await open('myname'))) { say(L('L9') + 'FAIL: no ✋ tab to open'); stuck.push('L9: the ✋ tab'); return; }
  const n0 = await field('.setupcard input[data-txt="myname"]');
  await typeIn('.setupcard input[data-txt="myname"]', 'Scratch Name');
  await T(250);
  await clickIn('.setupcard [data-revert]');
  const closed2 = !(await cardOpen());
  const n1 = (await open('myname')) ? await field('.setupcard input[data-txt="myname"]') : '(would not reopen)';
  await closeCard();
  const rows = (await rowsUnder('members')) || [];
  const nameOk = closed2 && n1 === n0 && rows.some((r) => r.t.includes(FOUNDER_NAME)) &&
    !rows.some((r) => r.t.includes('Scratch Name'));
  say(L('L9') + (nameOk ? '✋ typed “Scratch Name”, 🗑️ closes; reopened, the field reads ' + JSON.stringify(n1) +
      ' and the row still reads ' + FOUNDER_NAME
    : 'FAIL: ✋ · closed ' + closed2 + ' · field before ' + JSON.stringify(n0) + ' after ' + JSON.stringify(n1) +
      ' · rows ' + JSON.stringify(rows.map((r) => r.t))));
  if (!nameOk) stuck.push('L9: 🗑️ on ✋');
};

/* ---- an ordinary rule changed by the Founder's ✒️ is news (issue #80) ----
 * The module owes every member an OK for a Founder's change to an ordinary
 * rule once it has a *from* (Q530); the page decides it is news by reading
 * `previousValue`, and the live `settingState` adapter dropped it — so on
 * every real document `changedFrom` read null, the ordinary arm of `news()`
 * never fired, and the owed OK could never be given (and, owed, it wedged the
 * setting's news channel shut). 🪶 is the ordinary rule the Founder still
 * holds a pen on here (⏱️'s is promised away before 🍾, above), changed at
 * the wire as 🌍 is below; what is under test is the member's rail, card and
 * single OK — twice, the second change back to the old name, because an OK
 * given must leave the channel open for the next one. Red on the pre-#80
 * page at *railed: false*. */
const ordinaryAmendmentNews = async () => {
  if (!guestPage) return; // its own failure, already reported
  const setTitle = (text, why) => page.evaluate(([t, w]) =>
    fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cmd: 'set-setting', args: { setting: 'title', value: { text: t }, ...(w ? { why: w } : {}) } }),
    }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [text, why]);
  const owedOf = () => guestPage.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).then((v) => (v.view || {}).owedOks || []).catch(() => null));
  const was = await page.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).then((v) => v.title).catch(() => null));
  const round = async (label, text, why) => {
    const said = await setTitle(text, why);
    if (said && said.error) return { label, error: said.error };
    await T(5000); // one poll in the member's seat
    const s = await guestState();
    const owed0 = await owedOf();
    const railed = (s.rail || []).includes('title');
    let body = '', pressed = false, owed1 = null;
    const oks = guestOks;
    if (railed) {
      await guestPage.evaluate(() => { const el = document.querySelector('#rail [data-card="title"]'); if (el) el.click(); });
      await guestPage.waitForTimeout(900);
      body = await guestPage.evaluate(() => {
        const c = document.querySelector('.setupcard[data-setupcard="title"]');
        return c ? c.innerText.replace(/\s+/g, ' ') : '';
      });
      const ok = await guestPage.$('.setupcard[data-setupcard="title"] [data-ok]:not([disabled])');
      if (ok) { await ok.click(); pressed = true; }
      await guestPage.waitForTimeout(1800);
      owed1 = await owedOf();
    }
    const good = railed && (owed0 || []).includes('title') && pressed && (!why || body.includes(why)) &&
      Array.isArray(owed1) && !owed1.includes('title') && guestOks - oks === 1;
    return { label, good, railed, owed0, pressed, reason: why ? body.includes(why) : null, owed1,
      oks: guestOks - oks, rail: s.rail };
  };
  if (!was) { say('title news · FAIL: no title in the view'); stuck.push('the ordinary amendment (#80)'); return; }
  const WHY = 'A shorter name reads better on the notice board.';
  const r1 = await round('renamed', was + ' (renamed)', WHY);
  const r2 = r1.good ? await round('and back', was, null) : null;
  const good = r1.good && r2 && r2.good;
  say('title news · ' + (good
    ? 'the Founder\'s ✒️ on 🪶 reaches the member as news carrying its reason, one OK clears it, and a second change is news again'
    : 'FAIL: ' + JSON.stringify([r1, r2])));
  if (!good) stuck.push('the Founder\'s change to an ordinary rule is news (#80)');
};
const secondSeatOnAmendment = async () => {
  if (!guestPage) return; // its own failure, already reported
  // the founder amends a constitutional setting they still hold, at the wire:
  // what is under test is the *member's* single press, and driving 🌍's card
  // through the band would be a second thing to go wrong in the same check
  const said = await page.evaluate((k) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: 'set-setting', args: { setting: k,
      value: { rung: 'public' }, why: 'so the cohort can read along' } }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), AMENDED);
  if (said && said.error) {
    say('amendment  · FAIL: the founder could not amend 🌍 · ' + JSON.stringify(said.error));
    stuck.push('the post-start amendment'); return;
  }
  await T(5000); // one poll in the member's seat, and a little air
  const arrived = await guestState();
  const isServed = (s) => ((s.f || {}).served || []).includes(AMENDED) ||
    (s.rail || []).includes(AMENDED);
  say('amendment  · ' + (isServed(arrived)
    ? '🌍 reaches the member as a task · rail ' + JSON.stringify(arrived.rail)
    : 'FAIL: an amendment made after this member arrived is not served · served ' +
      JSON.stringify((arrived.f || {}).served) + ' · rail ' + JSON.stringify(arrived.rail)));
  if (!isServed(arrived)) {
    stuck.push('the amendment did not reach the member'); return;
  }
  // …and the start is not a second chance to serve what predates them: 🍾
  // ends the era in which the founder may re-set freely, so everything they
  // settled before this member arrived is now simply what the document says.
  const before2 = (arrived.f.served || [])
    .filter((k) => PREDATING.includes(k) && k !== AMENDED);
  say('predates 2 · ' + (before2.length === 0
    ? 'and 🍾 serves none of what was settled before this arrival'
    : 'FAIL: ' + JSON.stringify(before2) + ' predate this member and are served · ' +
      JSON.stringify((arrived.f.order || [])
        .filter((l) => before2.some((k) => String(l).startsWith(k + ' ')))) +
      ' · okd ' + JSON.stringify(arrived.f.okd) + ' · owed ' + JSON.stringify(arrived.f.owed)));
  if (before2.length) stuck.push('post-🍾 acks that predate the member: ' + before2.join(','));
  // …and a begun document asks no blind question, and every news card it
  // serves has a rail entry (Q1364 (a), (c)): read on the page that watched
  // 🍾 by its poll, and again after the reload below
  const noPhantoms = (s, when) => {
    const ans = (s.rail || []).filter((k) => /^ans-/.test(k));
    const unserved = ((s.f || {}).unservableNews) || [];
    const ok = !ans.length && !unserved.length;
    say('begun seat · ' + (ok ? 'no answer card and no unservable news ' + when
      : 'FAIL ' + when + ': answer cards ' + JSON.stringify(ans) + ' · unservable news ' + JSON.stringify(unserved)));
    if (!ok) stuck.push('the member seat after 🍾 ' + when);
  };
  noPhantoms(arrived, 'through the poll');
  /* ---- head insertion (Q1477, the nh2026 convention 2026-09-20) ----------
   * **A page that polled across 🍾 must be served the text the engine opened
   * on.** `textVersion` reads 0 on both sides of the cork — over the founder's
   * unversioned text before it, over the engine's document at version 0 after
   * — and the slim view leaves the text out when the page's `tv` matches. 🍾
   * confirms whatever the column holds (R-081), and the column draws no
   * paragraph for a blank line, so at the convention the engine opened on a
   * text two lines shorter than the one the room had been reading: every page
   * kept its own, drew the document in a line space that was not the engine's
   * and aimed five proposals two lines low, all refused by R-136's guard.
   * Two halves, both on the seat that watched 🍾 by its poll: the answer such
   * a poll gets must carry a text, and every block the column draws must name
   * the line the host serves. Repro: `scripts/repro/head-insertion-aim.mjs
   * --case=cork`. */
  const aim = await guestPage.evaluate(async () => {
    const base = location.pathname.replace('/d/', '/api/d/');
    // the seqs a page that had been polling since before the cork still holds:
    // a document seq it has fallen behind, and no engine seq at all
    const slim = await (await fetch(base + '/view?since=1.0&tv=0&rk=0')).json();
    const now = await (await fetch(base + '/view')).json();
    const lines = String(now.text || '').split('\n');
    return {
      named: slim.slim || [], carried: slim.text !== undefined, eseq: slim.eseq,
      wrong: (window.SESSION.DOC || []).filter((l) => !l.gap && /^L\d+$/.test(l.key || ''))
        .filter((l) => lines[Number(l.key.slice(1))] !==
          ((l.t === 'h' ? '#'.repeat(l.level || 1) + ' ' : l.bullet ? '- ' : '') + (l.x || '')))
        .map((l) => l.key),
    };
  });
  const aimOk = aim.carried && !aim.wrong.length;
  say('head inser.· ' + (aimOk
    ? 'a poll from before 🍾 is served the engine’s own text, and every block the column draws names the line the host serves'
    : 'FAIL: ' + (aim.carried ? '' : 'the answer left the text out (slim ' + JSON.stringify(aim.named) + ') · ') +
      (aim.wrong.length ? 'blocks keyed outside the host’s text: ' + JSON.stringify(aim.wrong) : '')));
  if (!aimOk) stuck.push('Q1477: the text a page holds across 🍾');
  // one press, and one only
  const before = guestOks;
  await guestPage.evaluate((k) => {
    const el = document.querySelector('#rail [data-card="' + k + '"]');
    if (el) el.click();
  }, AMENDED);
  await guestPage.waitForTimeout(500);
  const pressed = await guestPage.evaluate(() => {
    const b = document.querySelector('.setupcard [data-ok]');
    if (!b || b.disabled) return false;
    b.scrollIntoView({ block: 'center' });
    b.click();
    return true;
  });
  if (!pressed) {
    say('one press  · FAIL: no OK on the member’s 🌍 card');
    stuck.push('the member’s OK button'); return;
  }
  await T(5000); // >4s: a poll lands, carrying the view the press was not in
  const after = await guestState();
  const gone = !isServed(after);
  say('one press  · ' + (gone ? 'the task leaves and stays gone through a poll'
    : 'FAIL: one press did not dismiss it · served ' + JSON.stringify((after.f || {}).served) +
      ' · rail ' + JSON.stringify(after.rail)));
  if (!gone) stuck.push('the OK took more than one press');
  // …and the module agrees, which is what a reload asks it
  await guestLand(guestPage.url());
  const reloaded = await guestState();
  const stillGone = !isServed(reloaded);
  say('reloaded   · ' + (stillGone ? 'the module has the acknowledgement'
    : 'FAIL: the task came back on a reload · served ' + JSON.stringify((reloaded.f || {}).served)));
  if (!stillGone) stuck.push('the OK did not reach the module');
  noPhantoms(reloaded, 'on a fresh load');
  say('give-ok    · ' + (guestOks - before) + ' sent for one press' +
    (guestOks - before === 1 ? '' : '  FAIL: expected exactly one'));
  if (guestOks - before !== 1) stuck.push('give-ok was sent ' + (guestOks - before) + ' times');
  // L7 — the close and the persistence are the three lines above (one press,
  // gone through a poll, still gone after a reload); what is left is where
  // the change's history lives: **only in its record behind the rule's tab**
  // (Ed, 2026-09-27, 1564.5 (b)). The settled card, opened from its tab after
  // the reload, carries no *has changed … from … to …* line, and the record
  // in its strip states the change — *Changed by the Founder* and the
  // *Previous rule* it replaced.
  const opened = await guestPage.evaluate((k) => {
    const t = document.querySelector('#band [data-tab="' + k + '"]');
    if (!t) return false;
    t.click();
    return true;
  }, AMENDED);
  await guestPage.waitForTimeout(700);
  const l7 = await guestPage.evaluate((k) => {
    const c = document.querySelector('.setupcard');
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    const rec = c && [...c.querySelectorAll('.chipcol [data-tab]')].map((e) => e.dataset.tab)
      .find((t) => t.startsWith('rec:' + k));
    const para = document.querySelector('#band [data-para="' + k + '"]');
    return { card: !!c, line: /has changed|Last amended/.test(txt(c)) || !!(c && c.querySelector('.body.changed')),
      paraLine: /has changed|Last amended/.test(txt(para)), rec: rec || null };
  }, AMENDED);
  let recText = '';
  if (l7.rec) {
    await guestPage.evaluate((t) => document.querySelector('.setupcard .chipcol [data-tab="' + t + '"]')?.click(), l7.rec);
    await guestPage.waitForTimeout(700);
    recText = await guestPage.evaluate(() => (document.querySelector('.setupcard')?.textContent || '').replace(/\s+/g, ' ').trim());
  }
  const recOk = /Changed by the Founder/.test(recText) && /Previous rule/.test(recText);
  const l7Ok = opened && l7.card && !l7.line && !l7.paraLine && recOk;
  say(L('L7') + (l7Ok ? 'one press, kept through a poll and a reload; no change line on the clause or its card, and the record behind the tab carries the change (' + l7.rec + ')'
    : 'FAIL: tab ' + opened + ' · ' + JSON.stringify(l7) + ' · record “' + recText.slice(0, 140) + '”'));
  if (!l7Ok) stuck.push('L7: the change lives in its record behind the tab, and nowhere else');
  await guestPage.evaluate(() => { const a = document.querySelector('.setupcard .chipcol .achip'); if (a) a.click(); });
  await guestPage.waitForTimeout(400);
};

/* ---- a 🏛️ motion in flight fills its rail entry (Q1319) -----------------
 * Ed, 2026-09-11, his bot room: *Constitutional setting proposals don't seem
 * to have the wash progress bar.* A rail entry's `--fill` is how far the
 * room has got on anything that is theirs, and a constitutional motion is
 * the room's — every member answers it (§9.6a) — but the page read "the
 * room's" as "a delegated question" and drew the founder's 100% from the
 * moment the motion was put. So: the member puts 🌍 back to members-only on
 * the assembly route (over the wire, as the amendment above — the composer's
 * hold is powers-walk's), and the founder's entry must read the motion's
 * answers over the electorate — the mover's own accept counts from the put
 * (§9.6) — then move when the founder answers, and give the count back once
 * the motion is withdrawn. Both seats are read: the mover's entry is a ⏳
 * wait with the same bar. Fill and tooltip come off the entry's own
 * attributes (`data-fill`, `title`), which is what the wash reads. */
const motionFillOnAmended = async () => {
  if (!guestPage) return; // its own failure, already reported
  const entryAt = (pg, key) => pg.evaluate((k) => {
    const li = document.querySelector('#rail li[data-q="' + k + '"]');
    const b = li && li.querySelector('button');
    if (!b) return null;
    return { fill: b.dataset.fill || null, title: b.getAttribute('title'),
      // the mark is drawn (Q288): its kind is the `.mk-<kind>` class, never its text
      mark: (b.querySelector('.subj .mk') ? ([...b.querySelector('.subj .mk').classList].find((c) => c.startsWith('mk-')) || '').slice(3)
        : (b.querySelector('.subj') ? window.CARDS.glyphTextOf(b.querySelector('.subj')) : '').trim()),
      state: [...b.classList].find((c) => c.startsWith('st-')) || null };
  }, key);
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  const put = await wire(guestPage, 'open-motion', { payload: { kind: 'set', setting: AMENDED, value: { rung: 'closed' } },
    why: 'reading along is not the same as being in the room' });
  const motion = put && put.result;
  if (!motion || put.error) {
    say('motion fill· FAIL: the member could not put a 🏛️ motion on 🌍 · ' + JSON.stringify(put));
    stuck.push('the 🏛️ motion on 🌍'); return;
  }
  await T(5000); // one poll in each seat
  // the motion's own entry (Q1367), on both pages; 🌍's own entry stays settled
  const mKey = 'mo:' + motion;
  const e1 = await entryAt(page, mKey);
  const g1 = await entryAt(guestPage, mKey);
  const own1 = await entryAt(page, AMENDED);
  const ok1 = !!e1 && e1.fill === '50%' && e1.title === '1 of 2 have answered' && !own1;
  say('motion fill· ' + (ok1 ? 'the founder’s entry for the motion reads its answers: ' + e1.title + ' · fill ' + e1.fill + ' · ' + e1.state + ' · 🌍’s own entry absent'
    : 'FAIL: the founder’s entry for the motion does not read its answers · ' + JSON.stringify({ e1, own1 })));
  /* ---- ⏳ is a vote of yours (Q1376, Ed's 20:27 screenshot 2026-09-15: a
   * 💤 motion's entry wearing ⏳ on grey with nothing chosen on its card). A
   * **fresh load** of the founder's page, the motion unanswered by them: the
   * entry asks, wears 🌍 — the subject glyph, never the hourglass — and the
   * card opens with nothing pressed; the mover's own page, reloaded, still
   * reads ⏳ with their accept from the put pre-pressed. */
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('#rail li'), null, { timeout: 30_000 });
  await T(2600);
  const f1 = await entryAt(page, mKey);
  await open(mKey);
  const fCard = await page.evaluate((k) => {
    const c = document.querySelector('[data-setupcard="' + k + '"]');
    return c ? [...c.querySelectorAll('[data-motion]')].map((b) => b.dataset.motion + ':' + b.getAttribute('aria-pressed')) : null;
  }, mKey);
  await closeCard();
  await guestPage.reload();
  await guestPage.waitForFunction(() => !!document.querySelector('#rail li'), null, { timeout: 30_000 });
  await guestPage.waitForTimeout(2600);
  const fG = await entryAt(guestPage, mKey);
  const freshOk = !!f1 && f1.state === 'st-ask' && f1.mark === '🌍' && !!fCard && fCard.length === 3 && fCard.every((l) => /:false$/.test(l)) &&
    !!fG && fG.mark === 'deciding';
  say('unvoted ⏳ · ' + (freshOk ? 'fresh loads: the founder’s unanswered entry asks and wears 🌍, its card nothing pressed; the mover’s reads ⏳'
    : 'FAIL: ' + JSON.stringify({ f1, fCard, fG })));
  if (!freshOk) stuck.push('⏳ on an unvoted motion (Q1376)');
  if (!ok1) stuck.push('the 🏛️ motion’s fill on the founder’s entry');
  const okG = !!g1 && g1.fill === '50%' && g1.title === '1 of 2 have answered' && g1.mark === 'deciding';
  say('mover’s ⏳ · ' + (okG ? 'the mover’s own entry is a ⏳ wait with the same bar: ' + g1.title
    : 'FAIL: ' + JSON.stringify(g1)));
  if (!okG) stuck.push('the 🏛️ motion’s fill on the mover’s entry');
  /* …and the mover's own card asks them nothing (issue #88, K8): the two
   * blocks inert with the proposed one marked, no lane to press, and 🗑️ —
   * withdrawing — as its one act. Until #88 it drew the live *Keep this*
   * lane first, and a keep kills (Q1473), so the mover could end their own
   * motion as *rejected by the membership*. Red on the pre-#88 page at
   * three lanes. */
  const moverCard = await guestPage.evaluate(async (k) => {
    const t = document.querySelector('#rail [data-card="' + k + '"]');
    if (!t) return null;
    t.click();
    await new Promise((r) => setTimeout(r, 700));
    const c = document.querySelector('[data-setupcard="' + k + '"]');
    if (!c) return { open: false };
    // on the one shell since Q1541 stage 4: the one block labelled
    // *Proposed by you*, no radio anywhere (1541.37), the bare 🗑️ its row
    const out = { open: true, lanes: c.querySelectorAll('[data-motion], .lanepick').length,
      labels: [...c.querySelectorAll('[data-slot="block"] > .glab')].map((l) => l.textContent.trim()),
      answer: !!c.querySelector('[data-confirm]'),
      withdraw: !!c.querySelector('[data-withdrawmotion]'),
      shape: (c.querySelector('[data-slot="row"]') || {}).dataset?.shape || null };
    const a = c.querySelector('.chipcol .achip'); if (a) a.click();
    return out;
  }, mKey);
  await guestPage.waitForTimeout(400);
  const moverOk = !!moverCard && moverCard.open && moverCard.lanes === 0 &&
    JSON.stringify(moverCard.labels) === '["Proposed by you"]' && !moverCard.answer && moverCard.withdraw &&
    moverCard.shape === 'withdraw';
  say('mover’s 🏛️ · ' + (moverOk ? 'the mover’s own card: *Proposed by you*, no radio and no 🏛️, the bare 🗑️ its one act'
    : 'FAIL: ' + JSON.stringify(moverCard)));
  if (!moverOk) stuck.push('the mover’s own 🏛️ card draws no lane (#88)');
  /* **The founder answers *keep*, and that is the end of it** (Q1473, Ed
   * 2026-09-19: *it should fail as soon as someone votes against on a 🏛️*).
   * Until v0.138 a keep blocked and did not kill, and these lines asserted
   * the motion standing with every answer in and its bar full — which is the
   * state a document can no longer be in. What the press does now is settle
   * it: the vote leaves both rails, the mover is served E41's card for it,
   * and their 🏛️ comes back. */
  const kept = await wire(page, 'answer-motion', { motion, answer: 'keep' });
  if (kept && kept.error) {
    say('motion kept· FAIL: the founder could not answer · ' + JSON.stringify(kept));
    stuck.push('the founder’s answer on the 🏛️ motion');
  }
  await T(5000);
  const e2 = await entryAt(page, mKey);
  const g2 = await entryAt(guestPage, mKey);
  const news2 = await entryAt(guestPage, 'held:' + motion);
  const ok2 = !e2 && !g2 && !!news2 && news2.state === 'st-news';
  say('a keep ends· ' + (ok2 ? 'the founder’s vote against settles it: the vote leaves both rails and the mover is served its ✖ news'
    : 'FAIL: ' + JSON.stringify({ e2, g2, news2 })));
  if (!ok2) stuck.push('a keep ends the 🏛️ motion (Q1473)');
  /* …and the 🏛️ comes back with it, which is what lets the withdrawal below
   * be walked at all: one 🏛️ out per member at a time (§9.6). */
  const put2 = await wire(guestPage, 'open-motion', { payload: { kind: 'set', setting: AMENDED, value: { rung: 'link' } },
    why: 'a link is enough, then' });
  const motion2 = put2 && put2.result;
  if (!motion2 || put2.error) {
    say('🏛️ back   · FAIL: the settled motion did not free the mover’s 🏛️ · ' + JSON.stringify(put2));
    stuck.push('the 🏛️ slot after a keep');
    return;
  }
  await T(5000);
  // withdrawn: nothing is in flight, so the entry says the rule again, not a count
  const mKey2 = 'mo:' + motion2;
  const drop = await wire(guestPage, 'withdraw-motion', { motion: motion2 });
  if (drop && drop.error) {
    say('motion gone· FAIL: the member could not withdraw · ' + JSON.stringify(drop));
    stuck.push('withdrawing the 🏛️ motion');
  }
  await T(5000);
  const e3 = await entryAt(page, mKey2);
  const ok3 = !e3 || !/have answered/.test(e3.title || '');
  say('motion gone· ' + (ok3 ? 'withdrawn, and the entry no longer counts answers' + (e3 ? ' · ' + JSON.stringify(e3) : ' · the entry left the rail')
    : 'FAIL: the count survived the withdrawal · ' + JSON.stringify(e3)));
  if (!ok3) stuck.push('the count after the withdrawal');
};

/* ---- **a failed motion tells its mover** (SURFACE E41; Q1447, Ed 2026-09-17:
 * *someone that proposes a motion should get an acknowledgement task if it
 * fails*). The mover puts a second 🏛️ motion on 🌍, the founder **accepts**
 * it, and — 🌍's 🛡️ being the founder's after this founding — it parks at the
 * crown rather than landing, where the founder refuses it.
 *
 * **Not the founder answering *keep***, which is a road of its own since
 * Q1473 (Ed, 2026-09-19) and is walked where it happens — `motionFillOnAmended`
 * above, whose *a keep ends* row reads the ✖ news this same card family
 * raises. Until v0.138 a keep could not fail a motion at all: the settle
 * check skipped any motion carrying one, so the motion simply stood running.
 * The crown's refusal is the road this section takes; an
 * **ordinary** motion is held the moment no answer still to come could carry
 * it (Q1440, `engine-bridge`'s `sync`), which `invite-walk` asserts, and the
 * system's own withdrawal is raised inside `sync` on a path the wire refuses
 * at the door instead. **The close is no longer a road at all** (Q1450, Ed
 * 2026-09-18): it holds its motions with a word of its own and tells nobody,
 * the 🥂 card's batch counting them — `ladder-walk`'s closed rung reads it.
 *
 * Runs immediately after `motionFillOnAmended`, where the room is still two
 * and the mover has just withdrawn their first motion, so the one-🏛️-out
 * rule is clear and the second motion is nobody's twin. */
const heldNewsOnRefusal = async () => {
  if (!guestPage) return; // its own failure, already reported
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  const viewOf = (pg) => pg.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).catch(() => null));
  // a rung that is not the one standing: `openMotion` refuses a motion
  // proposing what already stands, and the walk must not depend on which
  // 🌍 the steps above left behind
  const v0 = await viewOf(guestPage);
  const stands = (((v0 || {}).view || {}).settings || []).find((s) => s.setting === 'chamber');
  const want = ['closed', 'link', 'public'].find((r) =>
    JSON.stringify((stands || {}).value) !== JSON.stringify({ rung: r }));
  const put = await wire(guestPage, 'open-motion', { payload: { kind: 'set', setting: AMENDED, value: { rung: want } },
    why: 'the room should decide who reads it' });
  const motion = put && put.result;
  if (!motion || put.error) {
    say('refused mo· FAIL: the member could not put the second 🏛️ motion on 🌍 · ' + JSON.stringify(put));
    stuck.push('the second 🏛️ motion on 🌍'); return;
  }
  const said = await wire(page, 'answer-motion', { motion, answer: 'accept' });
  if (said && said.error) {
    say('refused mo· FAIL: the founder could not accept · ' + JSON.stringify(said));
    stuck.push('the founder’s accept on the 🏛️ motion'); return;
  }
  // unanimity carries it to the crown, not into the document (§9.7)
  const vq = await viewOf(page);
  const q = (((vq || {}).view || {}).crownTasks || []).find((t) => t.motion === motion);
  if (!q) {
    say('refused mo· FAIL: the carried motion did not reach the crown · ' +
      JSON.stringify(((vq || {}).view || {}).motions || []).slice(0, 300));
    stuck.push('the 👑 question on the carried motion'); return;
  }
  const no = await wire(page, 'answer-crown-question', { question: q.id, outcome: 'reject' });
  if (no && no.error) {
    say('refused mo· FAIL: the founder could not refuse · ' + JSON.stringify(no));
    stuck.push('the founder’s refusal'); return;
  }
  await T(5000); // one poll in each seat
  const hKey = 'held:' + motion;
  const before = guestHeldOks;
  const mine = await guestState();
  const theirs = await rail();
  const owed = mine.rail.includes(hKey);
  const quiet = !theirs.includes(hKey);
  say('rejected   · ' + (owed && quiet
    ? 'the mover’s rail carries ' + hKey + ' and the founder who refused it carries nothing'
    : 'FAIL: mover ' + JSON.stringify(mine.rail) + ' · founder ' + JSON.stringify(theirs)));
  if (!owed || !quiet) stuck.push('E41’s news entry for the mover alone');
  if (!owed) return;
  // one press, and one only — the family's own machinery (Q846)
  await guestPage.evaluate((k) => {
    const el = document.querySelector('#rail [data-card="' + k + '"]');
    if (el) el.click();
  }, hKey);
  await guestPage.waitForTimeout(500);
  // **the record's shape, owed** (Q1522, Ed 2026-09-24): no head, the
  // dateline and *Rejected* first, the rule that stands, the refused wording
  // in a box, and a row holding the OK alone — no 🗑️. The founder refused
  // it with 🛡️ above, so the dateline says so in the Founder's word,
  // *Refused by the Founder* (Q1526 (a), Ed 2026-09-24), and the box reads
  // *Refused proposal* (Q1526 as amended, the same day)
  // …on the one shell since Q1541 stage 4: the outcome and when as the
  // label (answers Part 4 .4), the rule that stood as the first line, the
  // refused wording under its live label, *Proposed by you* (.13), OK alone
  const heldShape = await guestPage.evaluate((k) => {
    const c = document.querySelector('.setupcard[data-setupcard="' + k + '"]');
    if (!c) return null;
    return { kind: c.dataset.kind || null,
      label: ((c.querySelector(':scope > .glabslot .glab') || {}).textContent || '').trim(),
      blocks: [...c.querySelectorAll('[data-slot="block"] > .glab')].map((l) => l.textContent.trim()),
      bin: !!c.querySelector('[data-revert], [data-act="bin"]'),
      row: [...c.querySelectorAll('.commitrow button')].map((b) => b.textContent.trim()) };
  }, hKey);
  const heldShaped = !!heldShape && heldShape.kind === 'failed-motion-news' && /^Refused by the Founder · /.test(heldShape.label) &&
    JSON.stringify(heldShape.blocks) === '["Proposed by you"]' && !heldShape.bin &&
    JSON.stringify(heldShape.row) === '["OK"]';
  say('rejected ▭ · ' + (heldShaped ? 'the record’s shape: *Refused by the Founder* above, the rule that stood, the refused one as *Proposed by you*, OK alone'
    : 'FAIL: ' + JSON.stringify(heldShape)));
  if (!heldShaped) stuck.push('E41’s card in the record’s shape (Q1522)');
  const pressed = await guestPage.evaluate(() => {
    const b = document.querySelector('.setupcard [data-ok]');
    if (!b || b.disabled) return false;
    b.scrollIntoView({ block: 'center' });
    b.click();
    return true;
  });
  if (!pressed) {
    say('rejected OK· FAIL: no OK on the mover’s rejection card');
    stuck.push('the OK on E41’s card'); return;
  }
  await T(5000); // >4s: a poll lands, carrying the view the press was not in
  const after = await guestState();
  const gone = !after.rail.includes(hKey);
  say('rejected OK· ' + (gone ? 'one press clears it, and it stays gone through a poll'
    : 'FAIL: the entry survived the press · ' + JSON.stringify(after.rail)));
  if (!gone) stuck.push('E41’s OK took more than one press');
  await guestLand(guestPage.url());
  const back = await guestState();
  const stillGone = !back.rail.includes(hKey);
  say('rejected OK· ' + (stillGone ? 'the module has the acknowledgement'
    : 'FAIL: the entry came back on a reload · ' + JSON.stringify(back.rail)));
  if (!stillGone) stuck.push('E41’s OK did not reach the module');
  say('ack-held   · ' + (guestHeldOks - before) + ' sent for one press' +
    (guestHeldOks - before === 1 ? '' : '  FAIL: expected exactly one'));
  if (guestHeldOks - before !== 1) stuck.push('ack-held was sent ' + (guestHeldOks - before) + ' times');
  // …and what is left is the grey ✖ record, in the rule's own pile, asking
  // nothing — the same chip every other reader has had since the refusal
  const chip = await guestPage.evaluate((k) => {
    const el = document.querySelector('#band .achip[data-chip="' + k + '"]');
    return el ? el.className : null;
  }, hKey);
  const filed = chip === null;
  say('rejected ✖ · ' + (filed ? 'the news chip is gone from the pile, and the grey record stands in its place'
    : 'FAIL: the news chip survived the OK · ' + chip));
  if (!filed) stuck.push('E41’s chip after the OK');
};

/* ---- one motion, one tab, one entry (Q1367; a deck per setting, Q1348,
 * before it) runs last: the third seat it arrives changes the room every
 * count below it was written against. */
const motionDeckOnAmended = async () => {
  if (!guestPage) return;
  const entryAt = (pg, key = AMENDED) => pg.evaluate((k) => {
    const li = document.querySelector('#rail li[data-q="' + k + '"]');
    const b = li && li.querySelector('button');
    if (!b) return null;
    return { fill: b.dataset.fill || null, title: b.getAttribute('title'),
      // the mark is drawn (Q288): its kind is the `.mk-<kind>` class, never its text
      mark: (b.querySelector('.subj .mk') ? ([...b.querySelector('.subj .mk').classList].find((c) => c.startsWith('mk-')) || '').slice(3)
        : (b.querySelector('.subj') ? window.CARDS.glyphTextOf(b.querySelector('.subj')) : '').trim()),
      state: [...b.classList].find((c) => c.startsWith('st-')) || null };
  }, key);
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  /* ---- one motion, one tab, one entry (Q1367, Ed 2026-09-15: *other
   * proposals should not be shown on the decision card but in tab stack and
   * as more queue cards*; reversing Q1348's deck). Two members put two
   * different values on 🌍 at once — bo re-puts *closed*, cy (the third seat,
   * arriving here by their own invitation) puts *link* — and the founder
   * meets two entries, `mo:<id>` each, both asking; the first's card is that
   * motion alone (three lanes, no ledger of the other); answered, its entry
   * files as ⏳ and the second still asks; answered too, both are ⏳, and the
   * first's card reopens with the answer given pre-pressed. 🌍's own entry
   * never appears: the rule is settled, and the motions are their own. Both
   * are withdrawn afterwards so the steps below meet the room they always
   * met. */
  // cy has usually arrived by now (the askable section seats them and spends
  // their invitation link), so the login door is the way in; a dev server
  // answers the link itself. The invitation link is the fallback.
  const slugNow = new URL(page.url()).pathname.split('/')[2];
  const lj = await fetch(BASE + '/api/d/' + slugNow + '/login', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: GUEST2 }) })
    .then((r) => r.json()).catch(() => null);
  const cyLink = (lj && lj.devLink) || await invitationLink(GUEST2);
  if (!cyLink) { say('mdeck seat · FAIL: no way in for ' + GUEST2); stuck.push('the third seat'); return; }
  const ctx3 = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const cyPage = await ctx3.newPage();
  cyPage.on('pageerror', (e) => errors.push('[cy] ' + String(e)));
  await landOn(cyPage, cyLink);
  for (let i = 0; i < 40 && !cyPage.url().includes('/d/'); i++) await cyPage.waitForTimeout(500);
  await cyPage.waitForTimeout(2600);
  const putA = await wire(guestPage, 'open-motion', { payload: { kind: 'set', setting: AMENDED, value: { rung: 'closed' } }, why: 'members only, again' });
  const putB = await wire(cyPage, 'open-motion', { payload: { kind: 'set', setting: AMENDED, value: { rung: 'link' } }, why: 'a link is enough' });
  const mA = putA && putA.result, mB = putB && putB.result;
  if (!mA || !mB || putA.error || putB.error) {
    say('mdeck put  · FAIL: two motions on 🌍 · ' + JSON.stringify({ putA, putB }));
    stuck.push('two 🏛️ motions on one setting'); return;
  }
  await T(5000);
  const mKA = 'mo:' + mA, mKB = 'mo:' + mB;
  const dA1 = await entryAt(page, mKA), dB1 = await entryAt(page, mKB), dS1 = await entryAt(page);
  const deckOk1 = !!dA1 && dA1.state === 'st-ask' && dA1.title === '1 of 3 have answered' &&
    !!dB1 && dB1.state === 'st-ask' && dB1.title === '1 of 3 have answered' && !dS1;
  say('motions 1  · ' + (deckOk1 ? 'two motions on 🌍, two entries, each asking: ' + dA1.title + ' · ' + dB1.title + ' · 🌍’s own entry absent'
    : 'FAIL: ' + JSON.stringify({ dA1, dB1, dS1 })));
  if (!deckOk1) stuck.push('the two motions’ entries');
  await open(mKA);
  const cardA = await page.evaluate((k) => {
    const c = document.querySelector('[data-setupcard="' + k + '"]');
    if (!c) return null;
    return { lanes: [...c.querySelectorAll('[data-motion]')].map((b) => b.dataset.motion + ':' + b.getAttribute('aria-pressed')),
      opt: [...c.querySelectorAll('.opttext')].map((e) => e.textContent.trim().slice(0, 60)),
      deck: c.querySelectorAll('.mdeck, [data-mpick]').length,
      tabs: [...c.querySelectorAll('.achip')].map((t) => t.dataset.chip) };
  }, mKA);
  const deckOk2 = !!cardA && cardA.lanes.length === 3 && cardA.lanes.every((l) => /:false$/.test(l)) && cardA.deck === 0 &&
    cardA.tabs.includes(mKA) && cardA.tabs.includes(mKB) && cardA.tabs.includes(AMENDED);
  say('motions 2  · ' + (deckOk2 ? 'the first motion’s card: three lanes, nothing pressed, no ledger of the other · the strip holds 🌍, both motions' + (cardA.tabs.length > 3 ? ' and ' + (cardA.tabs.length - 3) + ' more' : '')
    : 'FAIL: ' + JSON.stringify(cardA)));
  if (!deckOk2) stuck.push('the first motion’s card');
  await closeCard();
  /* **The founder abstains rather than keeps** (Q1473): what this step is
   * about is two motions on one setting, each its own tab and entry, each
   * answered and each still running — and since v0.138 a keep settles the
   * motion it is cast on, which would take the entry out of the rail before
   * the next line could read it. An abstention is the answer that leaves a
   * motion collecting, and it leaves the third seat's answer owed. */
  const ansA = await wire(page, 'answer-motion', { motion: mA, answer: 'abstain' });
  if (ansA && ansA.error) { say('motions ansA · FAIL: ' + JSON.stringify(ansA)); stuck.push('the founder’s answer on the first motion'); }
  await T(5000);
  const dA2 = await entryAt(page, mKA), dB2 = await entryAt(page, mKB);
  const deckOk3 = !!dA2 && dA2.mark === 'deciding' && dA2.title === '2 of 3 have answered' &&
    !!dB2 && dB2.state === 'st-ask' && dB2.title === '1 of 3 have answered';
  say('motions 3  · ' + (deckOk3 ? 'the first answered: its entry files as ⏳ ' + dA2.title + ' · the second still asks ' + dB2.title
    : 'FAIL: ' + JSON.stringify({ dA2, dB2 })));
  if (!deckOk3) stuck.push('the entries after the first answer');
  const ansB = await wire(page, 'answer-motion', { motion: mB, answer: 'abstain' });
  if (ansB && ansB.error) { say('motions ansB · FAIL: ' + JSON.stringify(ansB)); stuck.push('the founder’s answer on the second motion'); }
  await T(5000);
  const dA3 = await entryAt(page, mKA), dB3 = await entryAt(page, mKB);
  await open(mKA);
  const cardA3 = await page.evaluate((k) => {
    const c = document.querySelector('[data-setupcard="' + k + '"]');
    return c ? [...c.querySelectorAll('[data-motion][aria-pressed="true"]')].map((b) => b.dataset.motion) : null;
  }, mKA);
  const deckOk4 = !!dA3 && dA3.mark === 'deciding' && !!dB3 && dB3.mark === 'deciding' && /^2 of 3 have answered$/.test(dB3.title || '') &&
    !!cardA3 && cardA3.join() === 'abstain';
  say('motions 4  · ' + (deckOk4 ? 'both answered, both entries ⏳: ' + dB3.title + ' · the first’s card reopens with the answer given pre-pressed'
    : 'FAIL: ' + JSON.stringify({ dA3, dB3, cardA3 })));
  if (!deckOk4) stuck.push('the entries once every motion is answered');
  await closeCard();
  /* **…and a rename stands in the 🪶 clause's own pile like any other** (Q1474,
   * Ed's screenshot 2026-09-19: *name the document proposal not showing
   * correctly*). The title's paragraph is drawn by `titleGovPara` rather than
   * by the section body every other rule goes through, and it built its pile
   * from a list of its own — so a motion on the title had a rail entry, no tab
   * anywhere, and a card that would not open. One motion is enough here: what
   * it asserts is that the title's pile is `chipsFor`'s, and everything else
   * about a motion the four steps above have already walked. `scripts/repro/
   * title-motion-tab.mjs` is the whole reading, from a member's seat too. */
  const putT = await wire(guestPage, 'open-motion',
    { payload: { kind: 'set', setting: 'title', value: { text: 'A Better Name For The Journey' } }, why: 'it deserves a better name' });
  const mT = putT && putT.result;
  if (!mT || putT.error) {
    say('rename put · FAIL: a motion on the title was refused · ' + JSON.stringify(putT));
    stuck.push('a motion on the title');
  } else {
    await T(5000);
    const mKT = 'mo:' + mT;
    const seenT = await page.evaluate((k) => {
      const rule = document.querySelector('#band .achip[data-chip="title"]');
      const para = rule ? rule.closest('.cpara') : null;
      const tab = document.querySelector('#band .achip[data-chip="' + k + '"]');
      return { entry: !!document.querySelector('#rail li[data-q="' + k + '"]'),
        inTitlePile: !!(tab && para && para.contains(tab)),
        front: para && para.querySelector('.achip') ? para.querySelector('.achip').dataset.chip : null };
    }, mKT);
    const renameOk = seenT.entry && seenT.inTitlePile && seenT.front === 'title';
    say('rename tab · ' + (renameOk ? 'a rename has its own rail entry and its own tab in the 🪶 clause’s pile, behind the rule’s own'
      : 'FAIL: ' + JSON.stringify(seenT)));
    if (!renameOk) stuck.push('the rename’s tab in the title’s pile (Q1474)');
    await wire(guestPage, 'withdraw-motion', { motion: mT });
  }
  await wire(guestPage, 'withdraw-motion', { motion: mA });
  await wire(cyPage, 'withdraw-motion', { motion: mB });
  await T(5000);
  await ctx3.close();
};

/* ---- the room, as a row of faces (backlog 15, Q858–Q864) ----------------
 * Ed: *where we currently say "n in the room" in the topbar we should show a
 * row / stack of user avatars.* Two seats is the smallest room in which the
 * row can be wrong in the way that matters — it is built from *other* people,
 * so a page with one member and a page with two are the only two states, and
 * the founder's own chair cannot tell them apart. Checked here rather than in
 * the fixture for the ordinary reason: `members()` on a live document is fed
 * by `syncFromCs`, and only a real arrival sets `in`.
 * Presence, and only presence: an invitation is not an arrival, so GUEST2 —
 * invited above and never opened — is in neither stack. */
const facesIn = (pg) => pg.evaluate(() => ({
  seats: [...document.querySelectorAll('#faces .seat')].map((s) => s.dataset.mid || '?'),
  more: ((document.querySelector('#faces .more') || {}).textContent || '').trim(),
  title: (document.getElementById('faces') || {}).title || '(no #faces)',
  count: (document.getElementById('quorum') || {}).textContent || '',
}));
const topbarAlone = async () => {
  const f = await facesIn(page);
  say('faces ×0   · ' + (f.seats.length === 0
    ? 'a room of one draws no stack — the two addresses above are invitations, not arrivals'
    : 'FAIL: the founder alone sees ' + JSON.stringify(f.seats)));
  if (f.seats.length !== 0) stuck.push('the face row in a room of one');
};
const topbarFaces = async () => {
  if (!guestPage) return;                       // its own failure, already reported
  const mine = await facesIn(page);
  const theirs = await facesIn(guestPage);
  // the founder sees the one member who arrived, and not their own face: that
  // is `me`, two sockets along the same bar
  const founderOk = mine.seats.length === 1 && mine.seats[0] !== 'founder' &&
    mine.seats[0] !== '?' && mine.title === '2 members here';
  say('faces ×1   · the founder sees ' + JSON.stringify(mine.seats) + ' · ' + JSON.stringify(mine.title) +
    (founderOk ? '' : '  FAIL: expected one seat that is not their own, titled “2 members here”'));
  if (!founderOk) stuck.push("the founder's face row");
  // and the member sees the founder, whose row is the one with the minted id
  const guestOk = theirs.seats.length === 1 && theirs.seats[0] === 'founder' &&
    theirs.title === '2 members here';
  say('their view · the member sees ' + JSON.stringify(theirs.seats) + ' · ' + JSON.stringify(theirs.title) +
    (guestOk ? '' : '  FAIL: expected the founder’s face and nobody else’s'));
  if (!guestOk) stuck.push("the member's face row");
  // **the count is still reachable** (Q860): the row replaced the pre-Begin
  // head count, never the quorum reading, which is the engine's and is a fact
  // about a decision rather than about who is here
  const countOk = /^quorum \d+ of \d+$/.test(mine.count.trim());
  say('the count  · ' + JSON.stringify(mine.count) +
    (countOk ? '' : '  FAIL: a begun document must still read quorum k of n'));
  if (!countOk) stuck.push('the quorum reading beside the faces');
};

/* ---- the dead end, and the way out of it (Q826–Q830) --------------------
 * Ed, founding alone: *I did all my open tasks and then got served Begin while
 * being unable to action it. My guess is this is because I delegated things to
 * the members and I'm the only member.* He was right, and he had to guess: the
 * card's counts read *1 of 1 have answered* and said nothing about what would
 * end the wait. `--delegate-all` is the only walk that reaches this state, so
 * everything the state now owes the founder is asserted here — the reason on
 * the module's own readout, the sentence on the card, the remedy in the rail,
 * and that the remedy actually works. */
const oneVoiceState = () => page.evaluate(() => {
  const f = window.__founding ? window.__founding() : null;
  const c = document.querySelector('.setupcard');
  return { served: (f && f.served) || [], rail: (f && f.rail) || [],
    holds: ((f && f.readiness) || {}).holds || [],
    owedUnservable: (f && f.owedUnservable) || [],
    card: c ? c.textContent.replace(/\s+/g, ' ').trim() : '' };
});
const stuckAtBegin = async () => {
  const st = await oneVoiceState();
  // 1 — the module names the reason. Without it no page wording can say why:
  // the id alone is a question that looks finished.
  const oneVoice = st.holds.filter((h) => h.why === 'one-voice').map((h) => h.setting);
  say('one voice  · ' + JSON.stringify(oneVoice) +
    (oneVoice.length ? '' : '  FAIL: readiness gives no `one-voice` reason for a delegating founder alone'));
  if (!oneVoice.length) stuck.push('readiness has no one-voice reason');
  // 2 — and 🍾 says it, naming both acts. Read off the open card, which is what
  // the founder is actually looking at.
  const saysWhy = /delegated to the membership/.test(st.card) &&
    /only member/.test(st.card) && /Invite somebody/.test(st.card) && /take it back|take them back/.test(st.card);
  say('says why   · ' + (saysWhy ? 'names the delegation, the room of one and both remedies'
    : 'FAIL: the 🍾 card does not say why it cannot be pressed · ' + JSON.stringify(st.card.slice(0, 300))));
  if (!saysWhy) stuck.push("🍾's hold sentence");
  // 3 — and the remedy is in the rail, not only in a sentence. Entry 94 moved
  // the invitation box off 🪪 and onto the door, so the remedy task is ✉️.
  say('remedy     · rail ' + JSON.stringify(st.rail) +
    (st.rail.includes('invite') ? '' : '  FAIL: ✉️ is not served while the waiting is one-voice'));
  if (!st.rail.includes('invite')) stuck.push('✉️ is not served as the remedy');
  // 4 — and it works: one address is enough to end the wait it names
  if (await open('invite')) {
    await inviteFrom(GUEST1);
    const after = await oneVoiceState();
    const gone = !after.holds.some((h) => h.why === 'one-voice') && !after.rail.includes('invite');
    say('invited    · ' + (gone ? 'the ✉️ task leaves and the reason is no longer one-voice'
      : 'FAIL: holds ' + JSON.stringify(after.holds) + ' · rail ' + JSON.stringify(after.rail)));
    if (!gone) stuck.push('the ✉️ remedy did not clear after an invitation');
  } else { say('invited    · FAIL: no ✉️ to invite from'); stuck.push('the ✉️ tab at the dead end'); }
  /* 5 — **and while the room answers, 🍾 waits in the open, naming who is
   * still to answer** (issue #76, Ed 2026-09-22: *a ⏳ Begin task in the rail
   * with a list of the usernames/avatars which have answers still due*). The
   * invitee arrives, so every hold is `collecting` and the founder's own part
   * is done: 🍾 must be a ⏳ entry in the rail carrying the invitee's face and
   * name, and its card must open refused. Until #76 the entry stood as an
   * ask with nobody named on it, or — where ✋ or 🖼️ were still served — not
   * at all. */
  const link = await invitationLink(GUEST1);
  const arrived = link ? await followLink(link).then(() => true, () => false) : false;
  await T(5200);                                 // one poll in the founder's seat
  const due = await page.evaluate(() => {
    const li = document.querySelector('#rail li[data-q="begin"]');
    const b = li && li.querySelector('button');
    return b ? { state: [...b.classList].find((c) => c.startsWith('st-')) || null,
      names: [...li.querySelectorAll('.qdue')].map((e) => e.textContent.trim()),
      faces: li.querySelectorAll('.qdue .av, .qdue .emojiface').length } : null;
  });
  const holds5 = ((await founding()) || {}).readiness || {};
  const guestName = GUEST1.split('@')[0];
  const dueOk = arrived && !!due && due.state === 'st-wait' && due.faces >= 1 &&
    due.names.some((n) => n.includes(guestName)) &&
    (holds5.holds || []).every((h) => h.why === 'collecting');
  say('who is due · ' + (dueOk ? '🍾 waits as ⏳ in the rail, naming ' + JSON.stringify(due.names) + ' with their faces'
    : 'FAIL: ' + JSON.stringify({ arrived, due, holds: holds5.holds })));
  if (!dueOk) stuck.push('⏳ Begin names who is still to answer (#76)');
};

/* ---- 🍾's power table (entry 158, Q1018, R-057; per setting since Q1195 (c),
 * R-098) -------------------------------------------------------------------
 * The Begin card carries a toggle per setting × power, and what it collects is
 * handed to one `begin` at one `t`. Two rules are walked here because neither
 * can be seen anywhere else on the surface.
 *
 * **(i) The table reflects the tabs.** A power promised away on one setting's
 * own ✒️ tab must show that setting's cell as **given** — struck and disabled —
 * never as *kept*, and no other setting's cell may move with it: the two
 * controls read one truth (`pwPair`/`pwPend`) and a disagreement between them
 * is a founder told they are keeping something they have already given.
 *
 * **(ii) The press is one act.** The table's *lay down* positions travel as
 * one list, so the holders afterwards are asserted through the ✒️/🛡️ tabs'
 * own head sentences rather than through a readout: a stagehand and a page
 * that disagree are both wrong.
 *
 * ⏱️ is the setting whose pen goes on its own tab — nothing later in this walk
 * needs it, where ✉️'s pen is `doorShuts`' subject and 🌍's is the amendment's.
 * ✉️'s **🛡️** is the cell that moves, for the same reason: its ✒️ has to
 * survive to the door checks after the start. */
// The table's controls are glyph toggles since Q1181 (Ed's card review round
// 3, 2026-09-05), one row per setting since Q1195 (c): each `tr[data-bkey]`
// holds a `.pwtoggle` per power carrying `data-bkey` and `data-bpw`,
// `aria-pressed="true"` for kept, `"false"` for laid down — and a given cell
// (the power promised away on the setting's own tab) is struck and, since
// Q1541 stage 2, a `.given` span rather than a control. `says` reports the word the toggle spells, so every assertion
// below keeps reading what it always read. `brSet` presses only where the
// toggle does not already stand at the wanted position, a toggle being a
// flip rather than a choice.
const BR_SEL = (k, pw) =>
  '.setupcard .begintable .pwtoggle[data-bkey="' + k + '"][data-bpw="' + pw + '"]';
const brRows = () => page.evaluate(() =>
  [...document.querySelectorAll('.setupcard .begintable tr[data-bkey]')].map((r) => ({
    key: r.dataset.bkey,
    name: ((r.querySelector('.bname') || {}).textContent || '').trim(),
    cells: ['u', 'a'].map((pw) => {
      const b = r.querySelector('.pwtoggle[data-bpw="' + pw + '"]');
      const kept = !!b && b.getAttribute('aria-pressed') === 'true';
      const given = !!b && !kept && b.classList.contains('given');
      return { pw, says: kept ? 'Kept' : given ? 'Given' : 'Laid down' };
    }),
  })));
const brSet = async (k, pw, val) => {
  const rows = await brRows();
  const row = rows.find((r) => r.key === k);
  const cell = row && row.cells.find((c) => c.pw === pw);
  const want = val === 'keep' ? 'Kept' : 'Laid down';
  if (cell && cell.says === want) return true;
  return clickIn(BR_SEL(k, pw));
};
// the ✒️/🛡️ tab's own head sentence for one key — the surface's word on who
// holds what, written by `powerHeadLine` off `pwPair`. The tabs are inert
// peeks on a closed pile, so the base card is opened first, exactly as
// `doorShuts` reaches them.
// the head alone: since Q1378 the two blocks beneath it are the clause
// sentence held and given, so the card's whole text always carries both
// *may* and *may not*, and only the head says which stands
const pwSays = async (base, pw) => {
  // from a closed pile every time: `open(base)` on a base card already open
  // toggles it shut, and since Q1404 a read of a laid-down power's tab leaves
  // the base card open behind it — so the next read on the same pile found
  // nothing to open and a held ✒️ read as a missing tab
  await closeCard();
  if (!(await open(base))) return null;
  if (!(await open('pw:' + pw + ':' + base))) return null;
  return page.evaluate(() =>
    ((document.querySelector('.setupcard .headrule') || document.querySelector('.setupcard') || {}).textContent || '')
      .replace(/\s+/g, ' ').trim());
};
let rowsWalked = false;
const beginRowsBeforeStart = async () => {
  rowsWalked = true;
  // one power promised away on its own tab, which is what makes a cell given
  let laid = null;
  if (await open('rate') && await open('pw:u:rate')) {
    const chose = await clickIn('[data-set="pw:u:rate"][data-val="given"]');
    laid = chose ? await press(1250) : null;
  }
  say('row tab    · ' + (laid ? '⏱️’s ✒️ promised away on its own tab (' + laid + ')'
    : 'FAIL: ⏱️’s ✒️ tab would not commit'));
  if (!laid) { stuck.push('laying ⏱️’s pen down before 🍾'); return; }
  if (!(await open('begin'))) {
    say('rows       · FAIL: no 🍾 card to read the power table off');
    stuck.push('the 🍾 card before its power table'); return;
  }
  const rows = await brRows();
  say('rows       · ' + JSON.stringify(rows.map((r) => r.key + ' ' +
    r.cells.map((c) => c.pw + '=' + c.says).join(' '))));
  // one row per power-holder — fifteen: the machines row went first (Ed,
  // 2026-09-09: *we are not having machines*), and 🌡️ and 🪜 followed it off
  // the surface on 2026-09-15 (Q1362). `BEGIN_ROWS` in design/begin.js is the
  // literal. ⏱️'s ✒️ is the one given cell, 📝 alone laid down
  const givenPen = rows.filter((r) => r.cells.some((c) => c.pw === 'u' && c.says === 'Given')).map((r) => r.key);
  const downPen = rows.filter((r) => r.cells.some((c) => c.pw === 'u' && c.says === 'Laid down')).map((r) => r.key);
  const ok = rows.length === 15 && givenPen.join() === 'rate' && downPen.join() === 'text';
  say('given      · ' + (ok ? '⏱️’s ✒️ cell reads Given and no other row’s does; 📝 alone starts laid down'
    : 'FAIL: ' + rows.length + ' rows · given ' + JSON.stringify(givenPen) +
      ' · laid down ' + JSON.stringify(downPen)));
  if (!ok) stuck.push('the 🍾 row holding a promised-away pen did not read given, alone');
  /* **No 🗑️ on 🍾; a toggle is undone by toggling it back** (Q1556 (2), Ed
   * 2026-09-26, reversing stage 2's dark bin; issue #34 F2's bin-restore is
   * moot with the bin). Two kept cells struck and pressed again: the rows
   * must read as they opened, and at no point may the card draw a 🗑️. */
  const said = (rs) => JSON.stringify(rs.map((r) => r.key + ' ' + r.cells.map((c) => c.pw + '=' + c.says).join(' ')));
  const beginBins = () => page.evaluate(() => [...document.querySelectorAll('.setupcard[data-setupcard="begin"] button')]
    .filter((b) => /🗑/.test(window.CARDS.glyphTextOf(b))).length);
  const opening = said(rows);
  const binRounds = [];
  for (const [k, pw] of [['chamber', 'u'], ['quorum', 'a']]) {
    const struck = await brSet(k, pw, 'down');
    const mid = said(await brRows());
    const binsMid = await beginBins();
    const unstruck = await brSet(k, pw, 'keep');
    const back = said(await brRows());
    binRounds.push({ k, pw, struck, moved: mid !== opening, unstruck, restored: back === opening, binsMid });
  }
  const binOk = binRounds.every((r) => r.struck && r.moved && r.unstruck && r.restored && r.binsMid === 0);
  say('begin bin  · ' + (binOk ? 'no 🗑️ on 🍾; a struck cell pressed again reads as it opened — twice'
    : 'FAIL: ' + JSON.stringify(binRounds)));
  if (!binOk) stuck.push('🍾 draws no 🗑️ and a toggle undoes itself (Q1556 (2))');
  // …and one row's 🛡️ set to lay down, which is what the press must carry
  const set = await brSet('invite', 'a', 'down');
  const after = await brRows();
  const door = after.find((r) => r.key === 'invite');
  const down = !!door && door.cells.some((c) => c.pw === 'a' && c.says === 'Laid down');
  say('toggle     · ' + (set && down ? '✉️’s 🛡️ set to lay down at Begin'
    : 'FAIL: set ' + set + ' · reads ' + JSON.stringify(door && door.cells)));
  if (!(set && down)) stuck.push('the ✉️ 🛡️ toggle');
};
/* …and what the press actually did, read back off the same tabs. Four claims:
 * the cell toggled down went, the same row's other power stayed, a row left
 * alone kept its ✒️ (keeping lays nothing further down), and the tab's own
 * pre-start release was spent all the same. */
const beginRowsAfterStart = async () => {
  if (!rowsWalked) return;
  const want = [
    ['invite', 'a', false, 'refuse invitations', '✉️’s 🛡️ went with the toggle'],
    ['invite', 'u', true, 'invite people at will', '…and ✉️’s ✒️ was kept'],
    // the card names its setting since Q1429 (Ed, 2026-09-17); *this* is the document paragraph's
    ['title', 'u', true, 'amend the title at will', 'a row left alone kept its ✒️'],
    ['rate', 'u', false, 'amend the proposal rate at will', '⏱️’s own tab release was spent all the same'],
  ];
  for (const [base, pw, held, phrase, what] of want) {
    const line = await pwSays(base, pw);
    // **a power the start laid down has no tab** (Q1404, Ed 2026-09-16): the
    // proof that it went is that there is nothing to open — before Q1404 the
    // tab stood and its sentence read *may not*, which is what `phrase` was for
    if (!held) {
      const gone = line === null;
      say('after 🍾   · ' + (gone ? what + ' — and its tab is gone (Q1404)'
        : 'FAIL: ' + base + ' ' + pw + ' still has a tab · ' + JSON.stringify(String(line).slice(0, 220))));
      if (!gone) stuck.push('the laid-down ' + pw + ' tab on ' + base + ' still in the pile after 🍾');
      continue;
    }
    if (line === null) {
      say('after 🍾   · FAIL: no ' + (pw === 'u' ? '✒️' : '🛡️') + ' tab on ' + base);
      stuck.push('the ' + pw + ' tab on ' + base + ' after 🍾'); continue;
    }
    const neg = new RegExp('Founder may not ' + phrase);
    const pos = new RegExp('Founder may ' + phrase);
    const ok = held ? (pos.test(line) && !neg.test(line)) : neg.test(line);
    say('after 🍾   · ' + (ok ? what
      : 'FAIL: ' + base + ' ' + pw + ' · ' + JSON.stringify(line.slice(0, 220))));
    if (!ok) stuck.push('the holder on ' + base + '’s ' + pw + ' after 🍾');
  }
  await closeCard();
};

const seen = new Set();
const order = [];
// Ed's list from entry 181 — the Membership section's rules, whose standing is
// the whole of what summons the ✉️ task below
const MEMBERSHIP_RULES = ['admission', 'applications', 'hat', 'lapse', 'removal'];
const handedOver = [];
// L1's ledger: every setting the founder set in the loop, and whether its tab
// went grey (`st-done`) on the commit — said once after the loop
const l1Set = [], l1Miss = [];
let waitingAtBegin = false;
let doorWalked = false;
// **💤 is answered in minutes** (Q1439, ruling j), so this founding sets a
// spell no count of days can hold: the unit is picked, the number typed, and
// the pair is read back after the reload below. True once it is committed.
let lapseSet = false;
for (let i = 0; i < 60; i++) {
  const standing = await rail();
  // --proposals-first: the four tabs of the Proposals opening jump the queue
  const next = (PROPOSALS_FIRST ? PROPOSALS.find((k) => standing.includes(k) && !seen.has(k)) : undefined)
    || standing.find((k) => !seen.has(k));
  if (!next) {
    // **The founding never runs out of tasks before 🍾** (Q773, Ed 2026-08-25:
    // *before begin, there shouldn't be a situation where I don't see any
    // queue-cards*). This loop used to `break` on an empty rail and let
    // everything below report on whatever it found — so a founder left with
    // nothing to do and no way on was, to this walk, simply the end of the
    // founding. It is a failure, and it is printed with the page's own
    // readout: naming the symptom would leave the next reader to reconstruct
    // by hand which card was owed, which was hidden, and what the module was
    // waiting for.
    // Read from the DOM, not from the readout: a page too old to carry
    // `window.__founding` is exactly the page this has to fail on. And the
    // test is *the document has not begun*, not *the rail is empty* — the
    // first pre-fix run left a seen entry standing that the founder could not
    // get past, which is the same dead end wearing one queue card.
    if (!(await page.evaluate(() => !!document.querySelector('.doc.begun')))) {
      const f = await founding();
      say('FAIL: the founding has run out of tasks and the document has not begun · rail ' +
        JSON.stringify(standing));
      say(f ? JSON.stringify(f, null, 1) : '(no window.__founding on this page)');
      stuck.push('the founding ran dry before Begin');
    }
    break;
  }
  // **✉️ is a task before 🍾 now, and the walk asserts it rather than acting on
  // it** (entry 181, F23). Once the Membership rules stand the door stands in
  // the rail beside whatever is being asked next, until an invitation goes out
  // or the document begins. Inviting *here* would cost two assertions that have
  // nowhere else to live: `topbarAlone` below is the only place in this walk
  // where the founder can be said to be alone in a saved document, and in
  // `--delegate-all` an early invitation would clear the one-voice dead end the
  // run exists to reach. So it is asserted where it first appears and walked at
  // 🍾 exactly as before. It stays out of `order` too — that list is the
  // founding's own sequence (Q776), and a task that paces nothing (F3, F7) has
  // no place in it.
  if (next === 'invite' && !(await page.evaluate(() => !!document.querySelector('.doc.begun')))) {
    seen.add('invite');
    const f = (await founding()) || {};
    // **Which of the two reasons is it?** ✉️ is a task for F19's `one-voice`
    // remedy as well, and that one arrives from the founder's first delegation
    // — well before the Membership rules stand, which is exactly what
    // `--delegate-all` produces. Asserting the five rules over both reasons
    // would call the remedy a defect. The remedy names itself in `readiness`,
    // so the reason is read rather than guessed, and only the plain task is
    // held to entry 181's condition.
    const oneVoice = (((f.readiness || {}).holds) || []).filter((h) => h.why === 'one-voice');
    if (oneVoice.length) {
      say('✉️ remedy  · standing as F19 while ' +
        JSON.stringify(oneVoice.map((h) => h.setting)) + ' waits on one voice');
      continue;
    }
    // a hidden rule is a decision nobody has (entry 166) and completes the
    // section by not existing, so `vis=0` counts as standing
    const ord = f.order || [];
    const unsettled = MEMBERSHIP_RULES.filter((k) => {
      const row = ord.find((r) => String(r).split(' ')[0] === k);
      return row && !/ set=1/.test(row) && !/ vis=0/.test(row);
    });
    say('✉️ task    · ' + (unsettled.length
      ? 'FAIL: standing with ' + unsettled.join(',') + ' not yet settled'
      : 'standing — the Membership rules stand and nobody has been invited'));
    if (unsettled.length) stuck.push('the ✉️ task stands with ' + unsettled.join(',') + ' unsettled');
    continue;
  }
  seen.add(next);
  order.push(next);
  // **`owedUnservable` is an assertion now, not a readout** (Q831). It was
  // written to *name* the Q775 shape — a card `mustAct` says is owed that no
  // rail can reach — for whoever came to read the dump after a founding had
  // already run dry. But it is a complete statement of the defect, checkable at
  // every step, and a walk that prints it and passes is a walk that watched the
  // bug go by. Read each turn, because the state that produces it is transient:
  // it appears the moment a setting is handed over and is gone once the rail
  // moves on.
  const fNow = (await founding()) || {};
  const owed = fNow.owedUnservable || [];
  if (owed.length) {
    say('  UNSERVED · at ' + next + ' these are owed and beyond any rail: ' + JSON.stringify(owed));
    stuck.push('owedUnservable at ' + next + ': ' + owed.join(','));
  }
  // …and news the same way (Q1364 (c)): a card in state `news` no rail entry
  // serves is an OK nobody can give, and the gates stage behind it
  const unservedNews = fNow.unservableNews || [];
  if (unservedNews.length) {
    say('  UNSERVED · at ' + next + ' this news is beyond any rail: ' + JSON.stringify(unservedNews));
    stuck.push('unservableNews at ' + next + ': ' + unservedNews.join(','));
  }
  if (!(await open(next))) { stuck.push(next + ' (would not open)'); continue; }
  // **💤's unit is picked before the number is typed** (Q1439). Driven here
  // rather than left to `fillFields`, which fills a box with its own minimum
  // in whatever unit the card opens on and so could never state a spell
  // shorter than a day. The unit select fires `change`, which renders — the
  // box's ends are the unit's — so the number goes in afterwards, and
  // `fillFields` then leaves a filled box alone.
  if (next === 'lapse' && !DELEGATE_ALL) {
    const set = await page.evaluate(() => {
      const c = document.querySelector('.setupcard');
      const u = c && c.querySelector('[data-lapseunit]');
      if (!u) return 'no unit picker';
      u.value = 'minutes';
      u.dispatchEvent(new Event('change', { bubbles: true }));
      return null;
    });
    await T(320);
    const typed = await page.evaluate(() => {
      const c = document.querySelector('.setupcard');
      const n = c && c.querySelector('[data-num="lapseN"]');
      if (!n) return 'no number box';
      n.value = '20';
      for (const e of ['input', 'change']) n.dispatchEvent(new Event(e, { bubbles: true }));
      return null;
    });
    await T(220);
    if (set || typed) {
      say('💤 minutes · FAIL: ' + (set || typed) + ' on the open 💤 card');
      stuck.push('💤’s unit picker');
    } else lapseSet = true;
  }
  // **A heading-over-text card carries no title head, and its entry no
  // subtitle** (Q1373, Q1374 — Ed, 2026-09-15: *founder actions and founder
  // veto decision cards still had titles, and also queue cards had body
  // text*). The five `textcard`s — ✒️ at the save, 💡 ⚖️ 🏛️ after 🍾 — open as
  // the strip, the paragraph and OK; their rail entries are the name and the
  // mark. Read off the DOM at the moment each is open, which is the only
  // moment both the card and its entry stand together.
  if (['grant-pen', 'grant-shield', 'grant-voice', 'canpropose', 'canjudge'].includes(next)) {
    const tc = await page.evaluate((k) => {
      const card = document.querySelector('.setupcard');
      const li = document.querySelector('#rail [data-card="' + k + '"]');
      return { card: card ? card.dataset.setupcard : null,
        title: card ? [...card.querySelectorAll('.headtitle')].map((e) => e.textContent.trim()) : null,
        sub: li ? [...li.querySelectorAll('.qwhy, .qv')].map((e) => e.textContent.trim()) : null };
    }, next);
    const tcOk = tc.card === next && tc.title && tc.title.length === 0 && tc.sub && tc.sub.length === 0;
    say('  textcard · ' + (tcOk ? next + ' opens headless and its entry carries no subtitle'
      : 'FAIL: ' + next + ' · title head ' + JSON.stringify(tc.title) + ' · entry subtitle ' + JSON.stringify(tc.sub)));
    if (!tcOk) stuck.push(next + ': a title head or an entry subtitle (Q1373/Q1374)');
    /* **A grant is accepted, and says so** (Q1501, Q1502; Ed 2026-09-22):
     * until its press the card's commit reads *Accept* and the power —
     * 🏛️'s *Accept 🏛️* since Q1541.24 — and its rail entry and tab wear the *yours* hue,
     * the entry sparkling. Read at the same moment as the line above. */
    const GRANT_WORD = { 'grant-pen': 'Accept ✒️', 'grant-shield': 'Accept 🛡️', 'grant-voice': 'Accept 🏛️',
      canpropose: 'Accept ✏️', canjudge: 'Accept ⚖️' };
    const gw = await page.evaluate((k) => {
      const ok = document.querySelector('.setupcard [data-ok="' + k + '"]');
      const li = document.querySelector('#rail li[data-q="' + k + '"]');
      const b = li && li.querySelector('button');
      const tab = document.querySelector('.setupcard .chipcol [data-chip="' + k + '"]');
      return { word: ok ? window.CARDS.glyphTextOf(ok).replace(/\s+/g, ' ').trim() : null,
        entryHue: b ? /lc-yours/.test(b.getAttribute('style') || '') : null,
        sparkle: !!(li && li.querySelector('.sparkle')),
        tabHue: tab ? /lc-yours/.test(tab.getAttribute('style') || '') : null };
    }, next);
    const gwOk = gw.word === GRANT_WORD[next] && gw.entryHue === true && gw.sparkle && gw.tabHue === true;
    say('  accept   · ' + (gwOk ? next + ' commits with “' + gw.word + '”, its entry and tab in the yours hue, the entry sparkling'
      : 'FAIL: ' + next + ' · ' + JSON.stringify(gw) + ' · wanted “' + GRANT_WORD[next] + '”'));
    if (!gwOk) stuck.push(next + ': the grant’s Accept, hue and sparkle (Q1501/Q1502)');
  }
  // **The door is ✉️, and it stopped being 🪪 on 2026-08-26** (entry 94,
  // Q916). This opened `admission` and typed into an invitation box that used
  // to be drawn there; 🪪 is the *price of admission* now — a constitutional
  // setting with four rungs on `data-set="admission"`, so the old comment
  // here (*🪪 is always settled, having no value to settle*) was doubly
  // wrong — and the box belongs to ✉️, which carries its own ✒️/🛡️ pair
  // over the act. The walk died at `.setupcard [data-add]` for a day.
  //
  // Still walked at the last moment before 🍾, which is the state the door
  // is drawn in: pre-start, `constituted()` false, so ✉️ shows the box
  // rather than the composer whatever the price says.
  if (next === 'begin' && !DELEGATE_ALL && !doorWalked) {
    doorWalked = true;
    if (await open('invite')) {
      await inviteDoorPreBegin();
      await clickIn('.setupcard [data-revert]');
      // the founder is still alone in the room at this exact moment, which is
      // the only place in the walk where that can be said of a saved document
      await topbarAlone();
      // an invitation is a seat, so one of them is taken here: what a member
      // is owed on arrival can only be read from the member's own page
      await secondSeatPreBegin();
      // L2 — ✋ typed and Saved through its own card, before the wire sets
      // the same name below (Q1239)
      await lifecycleL2();
      // …and once there are two seats, whether each of them can see who the
      // other is (Q850–Q853)
      await identityReachesEverySeat();
      // Q1327 — a draft typed on ✋ in the member seat survives the poll's render
      await draftSurvivesRender();
      // Q1503 — 🎩 from the member's seat is the founder's card, locked
      await hatFromMemberSeat();
      // L9 — 🗑️ puts back what was typed and touches nothing set (Q1239)
      await lifecycleL9();
    } else {
      say('invite ×2  · FAIL: no ✉️ tab in the band to invite from');
      stuck.push('the ✉️ tab');
    }
    await open('begin');
  }
  // 🍾's own power table, at the last moment before the press (entry 158).
  // It leaves 🍾 open behind it — re-opening the card that is already open
  // clicks its own tab and closes it, and the press below would find no
  // commit row at all.
  if (next === 'begin' && !DELEGATE_ALL && !rowsWalked) await beginRowsBeforeStart();
  if (next === 'begin') {
    // 🍾 is served either because it can be pressed or because it is the last
    // thing standing (Q773) — or, since Q830, because the document is waiting on
    // something the founding cannot clear by itself. That is this founding: its
    // questions went to a room that is still one person, §9.0b resolves no blind
    // question on one voice, and the card's whole job there is to say so and
    // point at the two acts that end it. Asserted rather than driven through a
    // disabled commit.
    if (!(await committable())) {
      const f = await founding();
      const wait = ((f && f.readiness) || {}).waiting || [];
      say('waiting    · 🍾 is served and cannot be pressed yet — waiting on ' + JSON.stringify(wait));
      if (!wait.length) stuck.push('🍾 is dead and says it is waiting for nothing');
      waitingAtBegin = true;
      if (DELEGATE_ALL) await stuckAtBegin();
      break;
    }
  }
  if (await clickIn('.setupcard [data-ok]')) { say('  ok       · ' + next); continue; }
  // (the text is no task since backlog 204 — it was written at the save, above;
  // a `text` step here would be a finding)
  if (next === 'text') { say('  FAIL     · the text is served as a task'); stuck.push('📝 served as a task'); }
  // --delegate-all hands over what can be handed over. The founder's own
  // questions (✋ 🖼️ 🎩) and the undelegable settings have no such rung, so
  // `options` falls back to the ordinary ones and the walk answers them.
  // **⏰ is held back, and the defect it avoids is no longer reachable**
  // (Q778, and Q1362). It was the one delegable setting anything depended on —
  // 🌡️ and 🪜 were `deps: ['ending']` — and §9.0a refuses an answer to a
  // dependent while its dependency is still collecting (`session.ts:1129`), so
  // handing over both in a room of one put 🌡️'s question in the rail with a
  // live ✓ the module answered `'bar' waits on 'ending'`: a question the spec
  // says is not answerable. Both dependants left the surface on 2026-09-15 and
  // no setting in the catalogue carries a `deps` list now, so nothing can reach
  // that state. The hold stays because the page still has no copy of `deps` and
  // the next setting to declare one would walk straight back into it — and
  // because what this walk is for is the other ten: that every question a
  // founder hands over comes back to them.
  const wantDelegate = DELEGATE_ALL && !next.startsWith('ans-') && next !== 'ending';
  let chose = null;
  let offered = await options(wantDelegate);
  const delegs = await delegLabels();
  // 👤 takes the rung the run asked for (Q770), tried first; the rest stay
  // as the walk's ordinary fallback. The label is read off the card by its
  // `data-val`, so a reworded rung moves the walk with it rather than past it.
  const authLabel = next === 'authorship' && !wantDelegate
    ? await labelForValue('authorship', AUTHORSHIP) : null;
  if (authLabel && offered.includes(authLabel)) {
    offered = [authLabel, ...offered.filter((l) => l !== authLabel)];
  } else if (next === 'authorship' && !wantDelegate) {
    // and a rung the card does not offer is said out loud rather than fallen
    // through: the silent fallback is what hid the stale label map for a day
    say('👤 rung    · FAIL: no rung with data-val=' + AUTHORSHIP + ' on the open card · ' +
      JSON.stringify(offered.map(short)));
    stuck.push('the 👤 rung this run asked for');
  }
  for (const label of offered) {
    const at = await pickOption(label);
    if (!at) continue;
    await page.mouse.click(at.x, at.y);
    await T(320);
    chose = label;
    // **A delegated setting takes no value with it** — picking one is the
    // taking-back — so the fields are left alone on that branch. Filling them
    // is what made the first `--delegate-all` run hand over five of eleven and
    // look like the page's doing.
    if (!delegs.includes(label)) await fillFields();
    await T(220);
    if (await committable()) break;
  }
  if (chose === null) await fillFields();
  await T(220);
  if (chose !== null && delegs.includes(chose)) handedOver.push(next);
  const label = await press(1250);
  const open2 = await page.evaluate((kk) => {
    const c = document.querySelector('.setupcard');
    return !!c && (c.dataset.card === kk || !!c.querySelector('[data-tab="' + kk + '"]'));
  }, next);
  if (!label || open2) {
    stuck.push(next);
    // a stuck card says *why* it is stuck: which controls its commit row holds
    // and which of them are dark. "STUCK: ans-rate" alone is a line somebody
    // has to go and reproduce by hand.
    say('  STUCK    · ' + next + (chose ? ' — ' + short(chose) : '') + ' · commit row ' +
      JSON.stringify(await page.evaluate(() =>
        [...document.querySelectorAll('.setupcard .commitrow button')]
          .map((b) => (b.textContent.trim() || b.getAttribute('title') || '?') + (b.disabled ? ' [dark]' : '')))));
  } else {
    say('  committed· ' + next + ' (' + label + ')' + (chose ? ' — ' + short(chose) : ''));
    // L1 — a setting of yours is set: the tab goes grey on the commit. The
    // personal pair is L2's, the grants L8's, a handed-over setting is
    // waiting rather than set, and the door and 🍾 are neither.
    if (!next.startsWith('ans-') && !next.startsWith('grant-') && !PROPOSALS.includes(next) &&
        !['myname', 'mypic', 'invite'].includes(next) && !handedOver.includes(next)) {
      const cls = await page.evaluate((k) => {
        const t = document.querySelector('.achip[data-chip="' + k + '"]');
        return t ? t.className : null;
      }, next);
      if (cls && /\bst-done\b/.test(cls)) l1Set.push(next); else l1Miss.push(next + ' (' + (cls || 'no tab') + ')');
    }
    // L3 — a blind question answered (--delegate-all): the entry leaves the
    // rail on ✓, and the host's card shows how far the room has got. Where
    // the entry stays, the red line is finding (a) of QUESTIONS 1286.
    if (next.startsWith('ans-')) {
      const host = next.slice(4);
      const left = !(await rail()).includes(next);
      // the count — *(n of E have answered so far)* — is drawn only where the
      // page says a room exists (`roomExists()`, session-view.html); in a room
      // of one there is nobody else to have answered, so the cell's precondition
      // is read off the page rather than assumed, and said on the line
      const room = !!(((await founding()) || {}).roomExists);
      let count = null, text = null;
      if (await open(host)) {
        text = await page.evaluate(() => ((document.querySelector('.setupcard') || {}).textContent || '').replace(/\s+/g, ' ').trim());
        count = (text.match(/\b\d+ of \d+\b/) || [])[0] || null;
        await closeCard();
      }
      const l3Ok = left && (room ? !!count : text !== null);
      say(L('L3') + (l3Ok ? next + ' · the entry left the rail; ' + host + '’s card ' +
          (room ? 'reads “' + count + '”' : 'shows no count yet — roomExists false, a room of one')
        : 'FAIL: ' + next + ' · left the rail ' + left + ' · room ' + room + ' · count ' + JSON.stringify(count) +
          (text === null ? ' · ' + host + ' would not open' : count ? '' : ' · card “' + text.slice(0, 120) + '”')));
      if (!l3Ok) stuck.push('L3: ' + next + (left ? '' : ' stays in the rail') + (room && !count ? ' shows no count' : ''));
    }
  }
}
say('founding   · rail ' + JSON.stringify(await rail()) + (stuck.length ? ' STUCK: ' + stuck.join(', ') : ''));
say(L('L1') + (l1Miss.length ? 'FAIL: committed but the tab is not grey: ' + l1Miss.join(', ')
  : l1Set.length + ' settings set, every tab grey (st-done) on the commit'));
if (l1Miss.length) stuck.push('L1: a set tab not grey: ' + l1Miss.join(','));
// what the press actually laid down, read back off the ✒️/🛡️ tabs
await beginRowsAfterStart();

// L8 — a power arrives and is OK'd (`ok · grant-…` above); the acknowledgement
// is the seat's (`ACK_KEYS` per seat), so after a reload no grant is served
// again and the sockets read held rather than struck. *Re-asked on every
// not-held → held* is not driven here: nothing in this walk takes a power
// back and hands it out again. Under --delegate-all the document has not
// begun, so ✏️ is legitimately not yet held and only the pen is read.
{
  const okd = order.filter((k) => k.startsWith('grant-') || k === 'canpropose' || k === 'canjudge');
  await page.reload();
  await T(3200);
  const l8 = await page.evaluate((keys) => {
    const f = window.__founding ? window.__founding() : null;
    const served = (f && f.served) || [];
    const cls = (id) => ((document.getElementById(id) || {}).className || '(none)');
    return { back: keys.filter((k) => served.includes(k)), served, pen: cls('penwallet'), wallet: cls('wallet') };
  }, okd);
  const struck = (DELEGATE_ALL ? ['pen'] : ['pen', 'wallet']).filter((k) => /\bnotheld\b/.test(l8[k]));
  const l8Ok = okd.length > 0 && l8.back.length === 0 && struck.length === 0;
  say(L('L8') + (l8Ok ? okd.length + ' grants OK’d; after a reload none is served again and the sockets read held (✏️ “' +
      l8.wallet + '”, ✒️ “' + l8.pen + '”)'
    : 'FAIL: OK’d ' + JSON.stringify(okd) + ' · served again ' + JSON.stringify(l8.back) + ' · struck ' +
      JSON.stringify(struck) + ' · served ' + JSON.stringify(l8.served)));
  if (!l8Ok) stuck.push('L8: a grant served again, or a socket struck, after a reload');
  // …and on the same reload: **💤 in minutes survives it** (Q1439, ruling j).
  // The spell was a count of days on the page, so a founder who set twenty
  // minutes would have come back to 0.0139 in the box. Asserted here because
  // the reload is here: the card and the clause are read off the page the
  // server rebuilt, not the one the founder typed into. `lapseSet` is what
  // the founding actually committed — nothing under --delegate-all, where 💤
  // is the room's.
  if (lapseSet) {
    const l = await page.evaluate(() => {
      const p = document.querySelector('[data-para="lapse"]');
      return { clause: p ? p.textContent.replace(/\s+/g, ' ').trim() : null };
    });
    let box = null;
    if (await open('lapse')) {
      box = await page.evaluate(() => {
        const c = document.querySelector('.setupcard');
        const n = c && c.querySelector('[data-num="lapseN"]');
        const u = c && c.querySelector('[data-lapseunit]');
        return { n: n ? n.value : null, unit: u ? u.value : null,
          text: (c ? c.textContent : '').replace(/\s+/g, ' ').trim() };
      });
      await closeCard();
    }
    const clauseOk = !!l.clause && /After 20 minutes,/.test(l.clause);
    // **What stands is not offered back** (Q1293), so the ladder's box is
    // empty on a settled card and the standing rule is its first block: what
    // is asserted is that the *rule* says twenty minutes and that the unit
    // picker opens on the unit the spell was stated in — not days, which is
    // what a page holding a fraction of a day would have come back with.
    const cardOk = !!box && box.unit === 'minutes' && /After 20 minutes,/.test(box.text) &&
      (box.n === '' || box.n === '20');
    say('💤 minutes · ' + (clauseOk && cardOk
      ? 'set to 20 minutes; after the reload the clause reads “After 20 minutes, …” and the card’s standing rule and unit agree'
      : 'FAIL: clause ' + JSON.stringify(l.clause && l.clause.slice(0, 70)) +
        ' · card ' + JSON.stringify(box && { n: box.n, unit: box.unit, text: box.text.slice(0, 80) })));
    if (!(clauseOk && cardOk)) stuck.push('💤 in minutes did not survive the reload');
  }
}

if (DELEGATE_ALL) {
  // **A founder who delegates is asked each question back, in ORDER** (Q776).
  // The founding order is the constitution's order and the answer tasks
  // cascade in it (`ansWaveReady`), so this is checked as a *sequence* and not
  // as a set: arriving in the wrong place is its own failure, the same
  // argument the identity check below makes.
  const f = (await founding()) || { order: [] };
  const ORDER = (f.order || []).map((l) => String(l).split(' ')[0]);
  const asked = order.filter((k) => k.startsWith('ans-'));
  const want = ORDER.filter((k) => handedOver.includes(k)).map((k) => 'ans-' + k);
  const gotAll = JSON.stringify(asked) === JSON.stringify(want);
  say('delegated  · handed over ' + handedOver.length + ', asked back ' + asked.length);
  say('as a member· ' + JSON.stringify(asked) + (gotAll ? '' : '  FAIL: expected ' + JSON.stringify(want)));
  if (!gotAll) stuck.push('the founder-member was not served every delegated question in ORDER');
  // **🏛️ is served the moment it is granted** (Q829, Ed 2026-08-25: *when I (as
  // a founder-member) was granted 🏛️ I did not get a task — the 🏛️ tab was
  // grey*). Its host was the first blind question asking you, else ⚖️, which is
  // hidden until 🍾 — so the grant was reachable only after the very press it
  // stood in front of. Checked as *before* 🍾 rather than merely present.
  const iVoice = order.indexOf('grant-voice');
  const iBegin = order.indexOf('begin');
  const voiceOk = iVoice >= 0 && (iBegin < 0 || iVoice < iBegin);
  say('the voice  · ' + (voiceOk ? 'served as a task before 🍾 (at ' + iVoice + ' of ' + order.length + ')'
    : 'FAIL: 🏛️ was ' + (iVoice < 0 ? 'never served' : 'served only after 🍾')));
  if (!voiceOk) stuck.push('🏛️ was not served to a founder-member before 🍾');
  say('ends at 🍾 · ' + (waitingAtBegin ? 'served, waiting on the room'
    : 'FAIL: the founding did not end at a served 🍾'));
  if (!waitingAtBegin) stuck.push('a delegating founding did not end at 🍾');

say('errors     · ' + (errors.length ? errors.slice(0, 4).join(' / ') : 'none'));
  say('refused    · ' + (refused.length ? refused.join(' / ') : 'none'));
  await browser.close();
  process.exit(stuck.length || errors.length || refused.length ? 1 : 0);
}

// **The founder is asked who they are, before they begin** (Q645, Ed's live
// walk 2026-08-22: *I'm never offered the "Your Name" and "Your Picture"
// tasks*) — and they were dead on every live document, because `hydrateS`
// declared them settled rather than ask the module whether they had ever been
// answered. The assertion belongs **here** and nowhere else: both probes and
// `founding-walk.mjs` drive the fixture, where the pair always worked, so the
// bug was invisible to all three. It is checked as *position*, not mere
// presence, because arriving in the wrong place is its own failure.
// **Served at the save, and never blocking** (Q980): the pair sits between
// 📧 and ✒️ in `ORDER` and neither holds the file, so the position that can be
// asserted is *after the save and before 🌍* rather than adjacency to the pen —
// this walk takes rail entries in document order, so it meets ✒️ first and may
// meet 🛡️ before ✋. Adjacency to each other and their own order still hold:
// 🖼️ follows ✋ and ✋ blocks nothing, which is what makes them arrive together.
const iEmail = order.indexOf('myemail');
const iName = order.indexOf('myname');
const iPic = order.indexOf('mypic');
const iChamber = order.indexOf('chamber');
const identityOk = iName >= 0 && iPic === iName + 1 &&
  (iEmail < 0 || iName > iEmail) && (iChamber < 0 || iPic < iChamber);
say('identity   · the rail asks [' + order.slice(iName, iName + 2).join(',') + '] at ' + iName +
  ', after 📧 (' + iEmail + ') and before 🌍 (' + iChamber + ')' +
  (identityOk ? '' : '  FAIL: expected myname,mypic adjacent, after myemail and before chamber'));
if (!identityOk) stuck.push('identity tasks (order ' + order.join(' ') + ')');

// Asserted, not printed (2026-08-22): this block used to report `begun` and
// pass whatever it said. A begun document hides the founder's pre-start
// editor `#prose` and mounts the charter; the charter is the only column
// that takes a caret, and `#prose` must be neither visible nor editable.
// **And the caret is edit mode's** (backlog 204): the charter mounts in read
// mode — no caret, no row — and 📝 is the door: pressed once the host is
// editable, the column lifted and the row drawn with its commit greyed
// (nothing has changed); pressed again, read mode.
const hostEditable = () => page.evaluate(() =>
  (document.querySelector('#charter .prose') || {}).getAttribute
    ? document.querySelector('#charter .prose').getAttribute('contenteditable') : '(none)');
const state = await page.evaluate(() => ({
  begun: !!document.querySelector('.doc.begun'),
  clauses: document.querySelectorAll('#charter .prose p').length,
  editable: (document.querySelector('#charter .prose') || {}).getAttribute
    ? document.querySelector('#charter .prose').getAttribute('contenteditable') : '(none)',
  row: !!document.querySelector('#charter [data-proposalrow]'),
  tab: !!document.querySelector('#ridetab .achip[data-tab="text"]'),
  proseShown: getComputedStyle(document.getElementById('prose')).display !== 'none',
  proseEditable: document.getElementById('prose').getAttribute('contenteditable'),
}));
const begunOk = state.begun && state.editable === 'false' && !state.row && state.tab && !state.proseShown;
say('begun      · ' + JSON.stringify(state) + (begunOk ? '' : '  FAIL: the charter should mount in read mode with the 📝 tab'));
if (!begunOk) stuck.push('begun state');
await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
await T(300);
// **the rest position is measured at rest** (entry 136). The tab rides with
// the reader by design (K31), so `lineDelta` only means *the tab rests level
// with the document's first line* while the first line is on the page: read
// anywhere else it measures the sticky clamp instead, which is how this step
// began failing at 81px without the page having changed.
await page.evaluate(() => window.scrollTo(0, 0));
await T(200);
const editState = await page.evaluate(() => {
  const b = document.querySelector('#charter [data-proposalrow] [data-act="row-commit"]');
  const row = document.querySelector('#charter [data-proposalrow]');
  const rs = row && getComputedStyle(row);
  const ride = document.querySelector('#ridetab .achip[data-tab="text"]');
  const consTab = document.querySelector('#band .constsec .chipcol .achip');
  const col = document.querySelector('#charter .prose');
  const first = col && col.querySelector('p');
  return { editing: document.getElementById('doc').classList.contains('editing'),
    row: !!b, greyed: !!(b && b.disabled), glyph: b ? b.textContent.trim() : null,
    // Ed's QA of 2026-08-30: the pen-holding founder-member is offered ✒️ *and* ✏️ (entry 161)
    commits: [...document.querySelectorAll('#charter [data-proposalrow] [data-act="row-commit"]')].map((x) => window.CARDS.glyphTextOf(x).trim()),
    // the row has no ground of its own
    rowGround: rs ? { bg: rs.backgroundColor, shadow: rs.boxShadow, border: rs.borderTopStyle } : null,
    // the pile is the strip in edit mode: every tab pressable
    rideTabs: document.querySelectorAll('#ridetab .achip[data-tab]').length,
    // the riding tab's gutter is the constitution's — right edges, since the
    // active 📝 grows 8px out to the left (M12) and a resting tab does not.
    // In edit mode the strip tucks 2px under the card it is attached to, as
    // every clausehead strip does (Ed, 2026-08-17: every tab's right edge
    // lands on the card's left edge; Ed, 2026-08-31: tabs should always
    // tuck) — so the ride tab's right edge is the resting column's plus 2
    rideRight: ride ? Math.round(ride.getBoundingClientRect().right) : null,
    consRight: consTab ? Math.round(consTab.getBoundingClientRect().right) : null,
    // the outline rose above the first line by the gutter, and the text did not move
    padTop: col ? Math.round(first.getBoundingClientRect().top - col.getBoundingClientRect().top) : null,
    // the tab rests on the document's first line, not the title (Ed's QA,
    // 2026-08-30) — centred on its line box since Q1402 (a 30px tab on a
    // 24.8px line sits 2.6px above its top), so centre against centre
    lineDelta: ride && first ? (() => {
      const r = ride.getBoundingClientRect(); const f = first.getBoundingClientRect();
      const cs = getComputedStyle(first); const lh = parseFloat(cs.lineHeight); const pt = parseFloat(cs.paddingTop) || 0;
      return Math.round((r.top + r.height / 2) - (f.top + pt + (Number.isFinite(lh) ? lh : f.height - pt) / 2));
    })() : null,
    // which block the delta above was measured against, said out loud: the
    // page's own rule reads `col.firstElementChild` (`rideLine`), so a walk
    // reading anything else is comparing two different lines
    firstTag: first ? first.tagName + '.' + first.className + (first === col.firstElementChild ? '' : ' (not the column’s first child: ' + col.firstElementChild.tagName + '.' + col.firstElementChild.className + ')') : null,
    // the runway is the card's: no .doc padding under it, and the card's foot is .doc's
    runway: Math.round(parseFloat(getComputedStyle(document.getElementById('doc')).paddingBottom)),
    gap: !!document.querySelector('#charter .prose p.editable.blank.gap[data-key^="G"]'),
    // **the lane controls are the column's one strip** (Q1294 (b), Ed
    // 2026-09-10: *top right of the edit box*): B · I at the card's top
    // right — 1px inside its top edge, --s2 (8px) inside its right — no lane
    // carrying controls of its own, and no [] anywhere since Q1467
    strip: (() => {
      const st = document.querySelector('#charter .editctl .lanectl');
      if (!st || !col) return null;
      const r = st.getBoundingClientRect(), c = col.getBoundingClientRect();
      return { order: [...st.querySelectorAll('button')].map((x) => x.textContent.trim()).join(''),
        top: Math.round(r.top - c.top), right: Math.round(c.right - r.right),
        laneCtl: document.querySelectorAll('.lanebox .lanectl').length,
        anyMode: document.querySelectorAll('.lmode, [data-act="col-mode"]').length };
    })() };
});
// **the pile is 📝 and the Text's held powers, no more** (Q1404): a power 🍾
// laid down has no tab, so the fan is read off the view's own `powers` for
// the Text rather than assumed to be three — on this document the founder
// never opened 🍾's Text row, so both went and the strip is 📝 alone
const textPowersHeld = await page.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
  .then((r) => r.json())
  .then((j) => { const s = (((j.view || j).settings) || []).find((x) => x.setting === 'startingText');
    return s ? (s.powers && s.powers.unilateral ? 1 : 0) + (s.powers && s.powers.assent ? 1 : 0) : null; })
  .catch(() => null));
const wantRide = textPowersHeld === null ? null : 1 + textPowersHeld;
editState.wantRide = wantRide;
const stripOk = !!editState.strip && editState.strip.order === 'BI' && editState.strip.top === 1 &&
  editState.strip.right === 8 && editState.strip.laneCtl === 0 && editState.strip.anyMode === 0;
const rowBare = editState.rowGround && /rgba\(0, 0, 0, 0\)|transparent/.test(editState.rowGround.bg) &&
  editState.rowGround.shadow === 'none' && editState.rowGround.border === 'none';
// ✏️ always; ✒️ only ever *beside* it, never instead (the founder has not
// taken the pen at this step, so one ✏️ is the expected shape here)
const pairOk = editState.commits[editState.commits.length - 1] === '✏️' &&
  (editState.commits.length === 1 || editState.commits.join('') === '✒️✏️');
// **the bare row is live** (#193, Ed 2026-10-02): with nothing changed its ✏️ is
// the way out of edit mode, no longer greyed until a place has changed
const editOk = (await hostEditable()) === 'true' && editState.editing && editState.row && !editState.greyed &&
  pairOk && rowBare && wantRide !== null && editState.rideTabs === wantRide &&
  editState.rideRight === editState.consRight + 2 && editState.padTop === 24 &&
  Math.abs(editState.lineDelta) <= 1 && editState.runway === 0 && stripOk &&
  (EMPTY_TEXT ? !editState.gap : editState.gap);
say('edit mode  · ' + JSON.stringify(editState) + (editOk ? '' : '  FAIL: 📝 should lift the column (24px over the first line), fan the pile to 📝 plus the Text\'s held powers (' + wantRide + ' tabs, Q1404) on the constitution\'s gutter, draw the bare row live with ✏️ — the way out with nothing changed, #193 — (✒️ only beside it), the B · I strip at the card\'s top right with no lane carrying controls, and the trailing gap'));
if (!editOk) stuck.push('edit mode');
/* ---- a click outside leaves edit mode after 🍾 too (Q1315, Ed 2026-09-11:
 * *clicking outside of cards should close them*, ruled for both eras): on
 * nothing in the rail's empty space — the mode off, the row and the strip
 * gone, the column read-only; 📝 brings it back. The draft's survival is
 * asserted at the typing step below, where there is a draft to keep. */
const outsidePost = await (async () => {
  const pt = await page.evaluate(() => {
    const r = document.querySelector('aside.queue').getBoundingClientRect();
    const x = Math.round(r.x + r.width / 2), y = Math.round(Math.max(40, Math.min(innerHeight - 40, r.bottom - 40)));
    const hit = document.elementFromPoint(x, y);
    return { x, y, hit: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') + '.' + hit.className : null };
  });
  await page.mouse.click(pt.x, pt.y);
  await T(400);
  const left = { editing: await page.evaluate(() => document.getElementById('doc').classList.contains('editing')),
    editable: await hostEditable(),
    row: await page.evaluate(() => !!document.querySelector('#charter [data-proposalrow]')),
    strip: await page.evaluate(() => !!document.querySelector('#charter .editctl .lanectl')) };
  await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
  await T(300);
  const back = { editing: await page.evaluate(() => document.getElementById('doc').classList.contains('editing')),
    editable: await hostEditable(),
    strip: await page.evaluate(() => !!document.querySelector('#charter .editctl .lanectl')) };
  return { hit: pt.hit, left, back };
})();
const outsidePostOk = !outsidePost.left.editing && outsidePost.left.editable === 'false' && !outsidePost.left.row &&
  !outsidePost.left.strip && outsidePost.back.editing && outsidePost.back.editable === 'true' && outsidePost.back.strip;
say('outside    · ' + (outsidePostOk ? 'a click on ' + outsidePost.hit + ' leaves edit mode — no row, no strip, no caret — and 📝 brings it back'
  : 'FAIL: ' + JSON.stringify(outsidePost)));
if (!outsidePostOk) stuck.push('the outside click after 🍾');
await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
await T(300);
const readAgain = (await hostEditable()) === 'false' && !(await page.evaluate(() => !!document.querySelector('#charter [data-proposalrow]')));
say('read mode  · ' + (readAgain ? '📝 again leaves edit mode: no caret, no row' : 'FAIL: still in edit mode'));
if (!readAgain) stuck.push('leaving edit mode');
/* ---- the floating 📝 (Q1335, Ed 2026-09-11: *after begin, there should be
 * an additional way to open 📝 edit mode on a floating action button in the
 * bottom right, in the same place and size as the floating ✏️ appears in
 * edit mode*). In read mode after 🍾 the `edit-door` stands at the window's
 * foot for a member who may propose; pressing it is pressing the riding tab
 * — edit mode on, the row drawn, the door gone — and the row's ✏️ takes the
 * door's box to the pixel, so the eye sees one control change role; 📝 on
 * the tab leaves, and the door is back in the same box. */
const door = await (async () => {
  const box = (sel) => page.evaluate((s) => {
    const els = document.querySelectorAll(s);
    const el = els[els.length - 1];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [Math.round(r.left * 100) / 100, Math.round(r.top * 100) / 100, Math.round(r.width * 100) / 100, Math.round(r.height * 100) / 100,
      getComputedStyle(el).fontSize, el.title, getComputedStyle(el).borderRadius];
  }, sel);
  const DOOR = '#editdoor [data-act="edit-door"]', ROW = '#charter [data-proposalrow] [data-act="row-commit"]';
  /* **The door stays beneath the 📝 tab** (Q1380, Ed 2026-09-15: *floating 📝
   * button shouldn't go above the 📝 tab*). At scroll 0 on this page the
   * charter begins below the fold, so the resting tab is lower on the screen
   * than the door and the door must be hidden (its box kept — D1); scrolled
   * so the tab stands above it, the door shows. Both are sampled before the
   * press, and the press is made with the tab up, where the door is visible.
   * The pre-fix page drew the door at the foot with the tab a screen below it. */
  const beneathAt = () => page.evaluate(() => {
    const d = document.querySelector('#editdoor [data-act="edit-door"]');
    const c = document.querySelector('#ridetab .achip[data-tab="text"]');
    if (!d || !c) return null;
    return { chipBottom: Math.round(c.getBoundingClientRect().bottom), doorTop: Math.round(d.getBoundingClientRect().top),
      hidden: getComputedStyle(d).visibility === 'hidden' };
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await T(300);
  const atTop = await beneathAt();
  await page.evaluate(() => { const c = document.querySelector('#ridetab .achip[data-tab="text"]'); if (c) { c.scrollIntoView({ block: 'start' }); window.scrollBy(0, -200); } });
  await T(300);
  const tabUp = await beneathAt();
  const before = await box(DOOR);
  if (!before) return { before, atTop, tabUp };
  /* **The door sparkles until it is first pressed** (Q1516 (1), Ed
   * 2026-09-23): `.sparkle` inside the door before the press, gone after it,
   * and still gone after a reload — the first press is remembered per seat
   * as a grant's acceptance is. The pre-fix page drew no sparkle at all. */
  const sparkles = () => page.evaluate(() => document.querySelectorAll('#editdoor [data-act="edit-door"] .sparkle').length);
  const sparkleBefore = await sparkles();
  const win = await page.evaluate(() => {
    const sh = document.querySelector('.sheet-text');
    const el = sh && sh.offsetWidth ? sh : document.querySelector('.doc');
    return { w: visualViewport.width, h: visualViewport.height, edge: el ? el.getBoundingClientRect().right : null };
  });
  await page.click(DOOR);
  await T(400);
  const entered = { editing: await page.evaluate(() => document.getElementById('doc').classList.contains('editing')),
    editable: await hostEditable(), door: await box(DOOR), commit: await box(ROW), bin: await box('#charter [data-proposalrow] [data-act="row-discard"]') };
  await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
  await T(400);
  const left = { editing: await page.evaluate(() => document.getElementById('doc').classList.contains('editing')),
    row: !!(await box(ROW)), door: await box(DOOR), sparkles: await sparkles() };
  await page.reload();
  await T(3200);
  await page.evaluate(() => { const c = document.querySelector('#ridetab .achip[data-tab="text"]'); if (c) { c.scrollIntoView({ block: 'start' }); window.scrollBy(0, -200); } });
  await T(300);
  const reloaded = { door: await box(DOOR), sparkles: await sparkles() };
  return { before, entered, left, atTop, tabUp, sparkleBefore, reloaded, win };
})();
const sameBox = (a, b) => !!a && !!b && a.slice(0, 4).every((v, i) => Math.abs(v - b[i]) <= 0.5);
// beneath the tab: hidden exactly when the resting tab is below the door's top, shown once it is above (Q1380)
const beneathOk = !!door.atTop && !!door.tabUp &&
  door.atTop.hidden === (door.atTop.chipBottom > door.atTop.doorTop) &&
  !door.tabUp.hidden && door.tabUp.chipBottom <= door.tabUp.doorTop;
// a floating control is a circle (Q1380): width is height, and fully round
const circleOk = !!door.before && door.before[2] === door.before[3] && door.before[6] === '50%' &&
  !!door.entered.commit && door.entered.commit[2] === door.entered.commit[3] && door.entered.commit[6] === '50%';
/* **Its own corner, at the row's circles' size** (Q1516 (3); 1569.2, Ed
 * 2026-09-30 — 1.5× them under Q1516 (4)): the door's right and bottom edges
 * `--s5` (24px) off the window's, its diameter the row's ✏️'s, and its box
 * meeting neither the ✏️ nor the 🗑️ the row
 * draws in edit mode. The pre-fix page stood the door in the ✏️'s own box. */
// …since Ed, 2026-09-24, its centre on the page's right edge, never nearer
// the window's than 24px
const doorRight = !door.before || door.win.edge == null ? 24 : Math.max(24, door.win.w - door.win.edge - door.before[2] / 2);
const cornerOk = !!door.before && Math.abs(door.win.w - (door.before[0] + door.before[2]) - doorRight) <= 0.5 &&
  Math.abs(door.win.h - (door.before[1] + door.before[3]) - 24) <= 0.5;
const sizeOk = !!door.before && !!door.entered.commit && Math.abs(door.before[2] - door.entered.commit[2]) <= 1;
const meets = (a, b) => !!a && !!b && a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const clearOk = !meets(door.before, door.entered.commit) && !meets(door.before, door.entered.bin);
const sparkleOk = door.sparkleBefore === 1 && door.left.sparkles === 0 && !!door.reloaded.door && door.reloaded.sparkles === 0;
const doorOk = beneathOk && circleOk && cornerOk && sizeOk && clearOk && !!door.before && door.before[4] === '43.2px' && door.entered.editing && door.entered.editable === 'true' &&
  !door.entered.door &&
  !door.left.editing && !door.left.row && sameBox(door.before, door.left.door);
say('door       · ' + (doorOk ? 'the floating 📝 at ' + door.before.slice(0, 4).join('×') + ' (“' + door.before[5] + '”), a circle in the window’s corner at the row’s circles’ size, ' + door.entered.commit[2] + 'px (1569.2), clear of the row’s ✏️ and 🗑️, hidden at the top with the tab ' + (door.atTop.chipBottom - door.atTop.doorTop) + 'px below it and shown with it up, enters edit mode, and 📝 on the tab brings it back in the same box'
  : 'FAIL: ' + JSON.stringify({ cornerOk, sizeOk, clearOk, beneathOk, circleOk, door })));
if (!doorOk) stuck.push('the floating 📝 (Q1335, Q1516)');
say('sparkle    · ' + (sparkleOk ? 'the floating 📝 sparkles before its first press, not after it, and not after a reload (Q1516 (1))'
  : 'FAIL: sparkle before the press ' + door.sparkleBefore + ', after it ' + door.left.sparkles + ', after a reload ' + door.reloaded.sparkles + (door.reloaded.door ? '' : ' (no door after the reload)')));
if (!sparkleOk) stuck.push('the floating 📝’s sparkle (Q1516 (1))');

// the other half of backlog 50: what *is* news to a member is a rule changed
// while they were here, and one press of OK is what dismisses it
await secondSeatOnAmendment();

// issue #80: and an *ordinary* rule the Founder changes is news too
await ordinaryAmendmentNews();

// Q1319: with the amendment acknowledged, a member puts 🌍 to the room and
// the founder's rail entry must read the motion's progress
await motionFillOnAmended();

// Q1447: and a motion of the mover's that fails — carried by the room, refused
// at the crown — is news to the mover and to nobody else (SURFACE E41)
await heldNewsOnRefusal();

// and with two seats standing, each of them is the other's face in the topbar
await topbarFaces();

/* ---- each door, once its own pen is laid down (Q812/Q813, Q916) --------
 * The state the backlog report was made in: the founder gives up the ✒️ and
 * keeps the 🛡️, and the card goes on drawing a control that cannot act — a
 * field that could not send, and pressing it did nothing whatever. The
 * direct control must be gone, and the card must say where to go instead.
 *
 * **Both doors, on their own pens** (Ed, 2026-08-26). Until entry 94 this
 * laid down the *register's* pen and then inspected 🪪 — and both halves of
 * that stopped being true on the same day: 🪪 is the price of admission now
 * and never draws a door control at all, while ✉️ and ❌ each carry their
 * own ✒️/🛡️ pair over the act (`door:invite`, `door:remove`). So the check
 * lays down each door's own pen and asks that door.
 *
 * It has to run **after 🍾**: before the start `directInvite` and
 * `directRemove` are both plain `amFounder()` — §9.6a, the convenor
 * re-shapes the roster freely — so no pen laid down pre-begin shuts
 * anything, and the check would pass while asserting nothing. */
// the power tabs are inert peeks on a closed pile — no `data-tab` until the
// pile is the open card's own strip — so the door is opened first and its
// ✒️ tab clicked from that strip, which is the founder's own route to it
const doorShuts = async (k, glyph, direct, label) => {
  await open(k);
  if (!(await open('pw:u:' + k))) {
    say('the pen    · FAIL: no ✒️ tab on ' + glyph + ' to lay its pen down with');
    stuck.push('the ' + glyph + ' pen tab'); return;
  }
  const chose = await clickIn('[data-set="pw:u:' + k + '"][data-val="given"]');
  const laid = chose ? await press(1250) : null;
  say('the pen    · ' + (laid ? 'laid down on ' + glyph + ' (' + laid + ')'
    : 'FAIL: ' + glyph + '’s ✒️ tab would not commit'));
  if (!laid) stuck.push('laying ' + glyph + '’s pen down');
  await open(k);
  const door = await page.evaluate((sel) => {
    const c = document.querySelector('.setupcard');
    // the whole card, not its `.why`: once the pen is down the door draws a
    // composer, and a missing `.why` would otherwise read as a shut door —
    // which is the very confusion this check exists to catch
    return { found: !!c, direct: !!(c && c.querySelector(sel)),
      says: ((c || {}).textContent || '').replace(/\s+/g, ' ').trim() };
  }, direct);
  // what is left must be the collective route: the card is still there, no
  // control that acts alone, and a sentence saying who decides instead
  const ok = door.found && !door.direct && /propos|every/i.test(door.says);
  say('shut ' + label.padEnd(5) + ' · ' + (ok ? 'no ' + label + ', and the card says who decides instead'
    : 'FAIL: found ' + door.found + ' · ' + label + ' ' + door.direct +
      ' · says ' + JSON.stringify(door.says.slice(0, 160))));
  if (!ok) stuck.push('the ' + glyph + ' door after its pen goes');
  await clickIn('.setupcard [data-revert]');
};
/* ---- an invitation cannot be withdrawn after the start (plan-queue 43) ---
 * **Nobody enters or leaves except by the routes the document names** (SPEC
 * §9.7 rule 9, X4). ❌'s subject picker lists members and invitees alike
 * (entry 96) and `data-exile` routes somebody who has not arrived to
 * `cs.uninvite` — which the fold refuses after the start (*uninviting is
 * pre-start only — after the start it is a motion*), while there is no
 * `uninvite` motion payload for the sentence to point at. So an outstanding
 * invitation stands until the close expires it, and the control invites the
 * act all the same.
 *
 * The step **states the fact rather than the wish**: the invitee is offered,
 * the press is refused, the refusal is printed under the control (Y25), and
 * the row is still there afterwards. If the surface ever shuts the door —
 * the invitee dropped from the picker, or a route built for it — this goes
 * red and is rewritten to the new fact rather than deleted.
 *
 * GUEST2 is the one address this walk invites and never stands up, so it is
 * an invitee for the whole run; and this must precede `doorShuts`, which
 * lays ❌'s pen down for good and takes the picker with it. */
const invitationStandsAfterBegin = async () => {
  if (!(await open('remove'))) {
    say('❌ invitee · FAIL: no ❌ card after 🍾');
    stuck.push('the ❌ card after 🍾'); return;
  }
  const offered = await page.evaluate((local) => {
    const sel = document.querySelector('.setupcard [data-removewho]');
    if (!sel) return null;
    const o = [...sel.options].find((x) => x.textContent.includes(local));
    return o ? { value: o.value, label: o.textContent.trim() } : { value: '', label: '' };
  }, GUEST2.split('@')[0]);
  if (!offered) {
    say('❌ invitee · FAIL: ❌ draws no subject picker for a founder holding its ✒️');
    stuck.push('the ❌ subject picker'); return;
  }
  if (!offered.value) {
    say('❌ invitee · FAIL: the picker no longer offers the invitee — the fact has ' +
      'changed, so rewrite this step against the new one');
    stuck.push('the ❌ picker’s invitee row'); return;
  }
  say('❌ invitee · offered as ' + JSON.stringify(offered.label));
  expectRefused.push(/"cmd":"uninvite"/);
  try {
    // the 4s poll can re-render between the two evaluates, so the select is
    // re-found and its absence reported — a bare `sel.value` would throw
    // inside the page and take the whole walk down with it
    const chosen = await page.evaluate((v) => {
      const sel = document.querySelector('.setupcard [data-removewho]');
      if (!sel) return false;
      sel.value = v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return sel.value === v;
    }, offered.value);
    await T(420);
    // **an unsent press is not a refusal** — the ❌ button is disabled until
    // the picker has a subject, and a press that never left the page would
    // otherwise read as an empty refusal line and blame the door's wording
    const pressed = chosen && await clickIn('.setupcard [data-exile]');
    if (!pressed) {
      say('withdrawn? · FAIL: ❌ Remove could not be pressed on the invitee' +
        (chosen ? '' : ' — the picker would not take them'));
      stuck.push('the ❌ press on an invitee after 🍾');
      await closeCard();
      return;
    }
    await T(1600);
    const said = await refusalLine();
    const refusedOk = /pre-start only/.test(said);
    say('withdrawn? · ' + (refusedOk ? 'refused, and the door says why: “' + said + '”'
      : 'FAIL: the press said ' + JSON.stringify(said)));
    if (!refusedOk) stuck.push('the ❌ door’s refusal on an invitee after 🍾');
    await closeCard();
    const left = (await rowsUnder('invitees')) || [];
    const stands = left.some((r) => r.t.includes(GUEST2.split('@')[0]));
    say('stands     · ' + (stands
      ? 'the invitation is still there — nothing withdraws it until the close expires it'
      : 'FAIL: the row went, so the act landed after all'));
    if (!stands) stuck.push('the invitee row after a refused withdrawal');
  } finally {
    // the allowance is the step's, and it ends with the step however it ends
    expectRefused.length = 0;
  }
};
await invitationStandsAfterBegin();

await doorShuts('invite', '✉️', '[data-emails]', 'box');
await doorShuts('remove', '❌', '[data-exile]', 'exile');

/* ---- a caret on the column itself, not in a clause (Ed, 2026-08-22) ----
 * Clicking the charter's whitespace, an empty charter, or select-all puts the
 * selection on the host rather than in a block; the page used to let that
 * keystroke through to the browser, which edited the column in place with no
 * card and no proposal. Refused now: the text must not change and nothing
 * may open or send. */
const hostBefore = await page.evaluate(() => {
  const host = document.querySelector('#charter .prose');
  host.scrollIntoView({ block: 'center' });
  const r = document.createRange();
  r.setStart(host, host.childNodes.length);      // after the last block: the host itself
  r.collapse(true);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  return host.textContent;
});
await page.keyboard.type('Z');
await T(500);
const hostAfter = await page.evaluate(() => ({
  text: document.querySelector('#charter .prose').textContent,
  editCard: !!document.querySelector('.sugg.editcard'),
}));
const hostOk = hostAfter.text === hostBefore && !hostAfter.editCard && proposeStatus === null;
say('host caret · ' + (hostOk ? 'keystroke refused, column unchanged'
  : 'FAIL: changed ' + (hostAfter.text !== hostBefore) + ' · card ' + hostAfter.editCard +
    ' · propose-text ' + proposeStatus));
if (!hostOk) stuck.push('host caret');
await T(4200);                                   // the grant flights and their safety nets
say('wallet     · ' + await page.evaluate(() =>
  getComputedStyle(document.getElementById('wallet')).display + ' ' +
  document.getElementById('wallet').textContent.trim()));

/* ---- proposing: 📝 the door, a caret in the charter, then one keystroke ----
 * **📝 is the door** (SURFACE K13 as amended — Ed, 2026-09-01, choosing between
 * *typing should still work* and *design moved*: **"Design moved: click/📝
 * first."**). The charter mounts in read mode with no caret of its own, and a
 * printable character there is refused at `beforeinput` — which is what the
 * `host caret` step above asserts. So **both** branches enter through the tab
 * and write inside edit mode: the ordinary `'X'` extends a clause into the
 * editing card, and `--new-clause` presses Enter at the end of the last clause
 * for a gap site (K31, Q261). The lane starts empty either way.
 *
 * The tab is re-found rather than assumed: `renderRideTab` empties `#ridetab`
 * while a power tab's card is the open one, and by this point in the walk the
 * doors have opened and reverted several cards. A bare `.click()` on the miss
 * would throw inside the page and take the whole walk down with it, hiding the
 * very FAIL lines below. */
const doorPressed = await page.evaluate(() => {
  const t = document.querySelector('#ridetab .achip[data-tab="text"]');
  if (!t) return false;
  t.click();
  return true;
});
await T(300);
const editAgain = { tab: doorPressed, editable: await hostEditable(),
  editing: await page.evaluate(() => document.getElementById('doc').classList.contains('editing')) };
const editAgainOk = doorPressed && editAgain.editable === 'true' && editAgain.editing;
say('edit again · ' + (editAgainOk ? 'editable=true editing=true'
  : 'FAIL: 📝 did not re-enter edit mode · ' + JSON.stringify(editAgain)));
if (!editAgainOk) stuck.push('edit mode again');
/* ---- the column above the editing card (Q1336, Ed 2026-09-11 on the moon
 * room: *blank gap appears when I am making a text edit proposal*). An open
 * card splits the lifted column into a `.prose` segment before it and one
 * after, and the runway meant for the column's foot (95vh of padding) was
 * given to every segment — so a viewport of blank card stood between the
 * clauses above the card and the card, and the clauses, a screen up, read
 * as gone. Typed into the **last** clause so that blocks stand above the
 * card (the walk's own document has four), then measured: every block of
 * the document before the site is on the page with height, the card follows
 * the last of them within a paragraph's air, and only the segment nothing
 * follows carries the runway. The draft is dropped through the row's own 🗑️
 * afterwards, so the steps below type into the clause they always did. */
const column = await (async () => {
  if (EMPTY_TEXT) return { skipped: 'an empty document has nothing to stand above the card' };
  const at = await page.evaluate(() => {
    const ps = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
      .filter((p) => !p.classList.contains('gap') && !p.closest('.sugg') && p.textContent.trim().length > 5);
    const p = ps[ps.length - 1];
    if (!p) return null;
    p.scrollIntoView({ block: 'center' });
    const tn = [...p.childNodes].find((n) => n.nodeType === 3);
    if (!tn) return null;
    const r = document.createRange(); r.setStart(tn, Math.min(3, tn.length)); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return p.dataset.key;
  });
  if (!at) return { at };
  await page.keyboard.type('Z');
  await T(700);
  const m = await page.evaluate((k) => {
    const card = document.querySelector('.sugg.editcard');
    if (!card) return { card: false };
    const top = card.getBoundingClientRect().top + scrollY;
    const DOC = window.SESSION.DOC;
    const idx = DOC.findIndex((l) => l.key === k);
    const expected = DOC.slice(0, idx).filter((l) => l.key && !l.gap && l.t !== 'title').length;
    const above = [...document.querySelectorAll('#charter .prose .editable[data-key]')]
      .filter((el) => !el.closest('.sugg') && el.getBoundingClientRect().top + scrollY < top);
    const last = above[above.length - 1];
    const segs = [...document.querySelectorAll('#charter > .prose')].map((p) => Math.round(parseFloat(getComputedStyle(p).paddingBottom)));
    return { card: true, expected, above: above.length,
      flat: above.filter((el) => el.getBoundingClientRect().height < 1).length,
      blank: last ? Math.round(top - (last.getBoundingClientRect().bottom + scrollY)) : null,
      segs };
  }, at);
  const binned = await page.evaluate(() => {
    const b = document.querySelector('#charter [data-proposalrow] [data-act="row-discard"]');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });
  await T(500);
  const after = await page.evaluate(() => ({
    draft: !!(window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours'),
    card: !!document.querySelector('.sugg.editcard'),
    editing: document.getElementById('doc').classList.contains('editing') }));
  return { at, ...m, binned, after };
})();
if (column.skipped) {
  say('column     · skipped — ' + column.skipped);
} else {
  const segsOk = !!column.segs && column.segs.length >= 2 &&
    column.segs.slice(0, -1).every((p) => p === 0) && column.segs[column.segs.length - 1] > 0;
  const columnOk = !!column.at && column.card && column.above === column.expected && column.expected > 0 &&
    column.flat === 0 && column.blank !== null && column.blank <= 80 && segsOk &&
    column.binned && !column.after.draft && !column.after.card && column.after.editing;
  say('column     · ' + (columnOk ? 'a draft on ' + column.at + ': ' + column.above + ' blocks stand above the card, all with height, ' +
      'the card ' + column.blank + 'px under the last; the runway is the last segment\'s alone (' + column.segs.join(' · ') + 'px); 🗑️ on the row drops it'
    : 'FAIL: ' + JSON.stringify(column)));
  if (!columnOk) stuck.push('the column above the editing card (Q1336)');
}
/* ---- a new clause typed straight after the Enter that made it (Q1461 (iii),
 * Ed's residency room 2026-09-18: the sentence came out appended to the clause
 * above). Opening the composer used to travel to the card — an animated scroll
 * — and the caret only landed in the lane on its far side, so everything typed
 * meanwhile went on hitting the *column*. The clause is put **low** in the
 * window first, because one already near the reading line makes the travel a
 * no-op and hides the whole thing; then Enter and the sentence with no pause,
 * which is what a person does. Binned through the row's own 🗑️ afterwards,
 * like the column step above. */
const gapKeys = await (async () => {
  if (EMPTY_TEXT) return { skipped: 'an empty document has no clause to press Enter at the end of' };
  const SENT = 'A new clause, typed the instant it was made.';
  /* **Nothing open first.** A card still standing when the Enter lands makes
   * `startDraft` take its own in-place path and the step tests nothing — which
   * is exactly what the step did on its first outing, quietly green against the
   * unfixed page (the step above leaves one open often enough). */
  const was = await page.evaluate(() => {
    const open = window.SESSION.openId;
    if (open != null) window.SESSION.closeCard();
    return open;
  });
  await T(500);
  const found = await page.evaluate(() => {
    const ps = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
      .filter((p) => !p.classList.contains('gap') && !p.closest('.sugg') && p.textContent.trim().length > 5);
    const p = ps[ps.length - 1];
    if (!p) return null;
    p.scrollIntoView({ block: 'center' });
    scrollBy(0, -320);                         // out of bringIntoView's 100–300 band
    return p.dataset.key;
  });
  if (!found) return { at: null, was };
  await T(300);                                // the scroll settles before anything is measured
  /* The caret at the clause's very end — and the recorder that reads the first
   * character's own arrival. **Where it lands is read inside the page**: a
   * `page.evaluate` between the Enter and the next key is a round trip of its
   * own, and on a document this size it outlasts the travel, so the walk would
   * measure the state the reader never typed into. The listener costs nothing
   * and answers the only question there is — when the next character arrived,
   * was the card open and was the caret in the new clause's lane? */
  const at = await page.evaluate((k) => {
    const p = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
      .find((x) => x.dataset.key === k && !x.closest('.sugg'));
    if (!p) return null;
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    window.__firstKey = null;
    document.addEventListener('beforeinput', (ev) => {
      if (window.__firstKey || ev.inputType !== 'insertText') return;
      const el = document.activeElement;
      window.__firstKey = { open: window.SESSION.openId,
        lane: el && el.dataset ? el.dataset.lane || null : null,
        at: el && el.id ? '#' + el.id : null };
    }, true);
    return { key: k, top: Math.round(p.getBoundingClientRect().top) };
  }, found);
  if (!at) return { at };
  await page.keyboard.press('Enter');
  await page.keyboard.type(SENT, { delay: 40 });
  await T(400);
  const m = await page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    const el = document.activeElement;
    return { sites: d ? d.sites.map((x) => x.keys.join('+') + ':' + x.text) : null,
      born: window.__firstKey, lane: el && el.dataset ? el.dataset.lane || null : null };
  });
  const binned = await page.evaluate(() => {
    const b = document.querySelector('#charter [data-proposalrow] [data-act="row-discard"]');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });
  await T(500);
  return { at, ...m, want: SENT, binned,
    draft: await page.evaluate(() => !!(window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours')) };
})();
if (gapKeys.skipped) {
  say('gap keys   · skipped — ' + gapKeys.skipped);
} else {
  const one = gapKeys.sites && gapKeys.sites.length === 1 ? gapKeys.sites[0] : null;
  const gap = one && /^G\d+:/.test(one) ? one.slice(0, one.indexOf(':')) : null;
  const bornOk = !!gapKeys.born && gapKeys.born.open === 'draft-yours' &&
    /^G\d+$/.test(gapKeys.born.lane || '');
  const gapKeysOk = bornOk && !!gap && one.slice(gap.length + 1) === gapKeys.want &&
    gapKeys.lane === gap && gapKeys.binned && !gapKeys.draft;
  say('gap keys   · ' + (gapKeysOk
    ? 'Enter at ' + gapKeys.at.key + ' (' + gapKeys.at.top + 'px down the window) opens the card and lands the caret in ' +
      gap + ' before the next key; typing with no pause puts every character there'
    : 'FAIL: ' + JSON.stringify(gapKeys)));
  if (!gapKeysOk) stuck.push('a new clause typed straight after its Enter (Q1461)');
}
/* ---- Enter at the end of a lane you are already drafting in (issue #78; the
 * twelve-seat integration room, 2026-09-20: *"…of each month.Meetings begin at
 * seven…"* in the signed charter). `readLane` stripped the trailing newline
 * the Enter made, so the lane was redrawn without its new block, the caret
 * came back to line one and the second sentence was glued onto the first.
 * Real key presses: type at a clause's end (the draft opens), Enter, a
 * sentence; the hunk the page would send is read off `SESSION.hunksOf` and
 * must carry two lines. Then Enter alone at the end must leave the draft
 * sending one line — the empty line is the lane's, never the proposal's
 * (`sentText`). Binned through the row's own 🗑️, like the steps above.
 * Red on the pre-#78 page at *one line, glued*. */
const laneKeys = await (async () => {
  if (EMPTY_TEXT) return { skipped: 'an empty document has no clause to draft on' };
  const FIRST = ' Circulated within a week.';
  const SECOND = 'A second sentence on its own line.';
  await page.evaluate(() => { if (window.SESSION.openId != null) window.SESSION.closeCard(); });
  await T(500);
  const at = await page.evaluate(() => {
    const p = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
      .find((x) => !x.classList.contains('gap') && !x.closest('.sugg') &&
        !x.querySelector('.mdmark') && x.textContent.trim().length > 5);
    if (!p) return null;
    p.scrollIntoView({ block: 'center' });
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return p.dataset.key;
  });
  if (!at) return { at };
  await page.keyboard.type(FIRST, { delay: 30 });
  await T(700);
  await page.keyboard.press('Enter');
  await page.keyboard.type(SECOND, { delay: 30 });
  await T(500);
  const read = () => page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    const hunks = d && window.SESSION.hunksOf ? window.SESSION.hunksOf(d) : null;
    return { text: d && d.sites[0] ? d.sites[0].text : null,
      lanes: document.querySelectorAll('.sugg.editcard [data-lane] .lp').length,
      lines: hunks && hunks[0] ? hunks[0].lines : null };
  });
  const two = await read();
  // the second sentence taken back off, and the new line left bare
  for (let i = 0; i < SECOND.length; i++) await page.keyboard.press('Backspace');
  await T(500);
  const bare = await read();
  const binned = await page.evaluate(() => {
    const b = document.querySelector('#charter [data-proposalrow] [data-act="row-discard"]');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });
  await T(500);
  return { at, two, bare, binned, want: [FIRST.trim(), SECOND],
    draft: await page.evaluate(() => !!(window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours')) };
})();
if (laneKeys.skipped) {
  say('lane keys  · skipped — ' + laneKeys.skipped);
} else {
  const l2 = laneKeys.two && laneKeys.two.lines;
  const twoOk = !!l2 && l2.length === 2 && l2[0].endsWith(laneKeys.want[0]) && l2[1] === laneKeys.want[1] &&
    laneKeys.two.lanes === 2;
  const lb = laneKeys.bare && laneKeys.bare.lines;
  const bareOk = !!lb && lb.length === 1 && lb[0].endsWith(laneKeys.want[0]) && laneKeys.bare.lanes === 2;
  const laneKeysOk = !!laneKeys.at && twoOk && bareOk && laneKeys.binned && !laneKeys.draft;
  say('lane keys  · ' + (laneKeysOk
    ? 'Enter at the end of the draft on ' + laneKeys.at + ' makes a second line: the hunk carries two lines, and the new line left bare sends one'
    : 'FAIL: ' + JSON.stringify(laneKeys)));
  if (!laneKeysOk) stuck.push('Enter at the end of a lane you are drafting in (#78)');
}
/* ---- a heading's `#`, from the column, with real key presses (Q1467; Ed,
 * the residency room 2026-09-19: *I can't edit headings in the text. the #s
 * are not editable*). Edit mode is the markdown source, so the marker is
 * ordinary text: a click lands a caret in it, one step right stands the caret
 * behind the `#`, and Backspace takes that character and no other. The draft
 * must be on **that** heading — the failure this replaces put the caret at the
 * end of the paragraph above and opened a draft there, a keystroke aimed at
 * one clause landing on another (Q1461's family). Binned through the row's own
 * 🗑️ afterwards, like the two steps above. */
const headKeys = await (async () => {
  const found = await page.evaluate(() => {
    if (window.SESSION.openId != null) window.SESSION.closeCard();
    const head = [...document.querySelectorAll('#charter .prose [data-key]')]
      .filter((b) => !b.closest('.sugg') && b.getClientRects().length)
      .find((b) => { const m = b.querySelector('.mdmark'); return m && /^#+\s*$/.test(m.textContent); });
    if (!head) return null;
    head.scrollIntoView({ block: 'center' });
    const mark = head.querySelector('.mdmark');
    const c = head.cloneNode(true);
    c.querySelectorAll('.chipcol, .nocaret, .sechint, .mdmark').forEach((el) => el.remove());
    const r = document.createRange(); r.selectNodeContents(mark);
    const q = r.getBoundingClientRect();
    return { key: head.dataset.key, marker: mark.textContent, words: c.textContent,
      furniture: mark.closest('[contenteditable="false"]') != null,
      x: q.left + 2, y: q.top + q.height / 2 };
  });
  if (!found) return { skipped: 'the charter holds no heading with a marker' };
  await T(300);
  await page.mouse.click(found.x, found.y);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Backspace');
  await T(500);
  const m = await page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    return { sites: d ? d.sites.map((x) => x.keys.join('+') + ':' + x.text) : null,
      lane: document.activeElement && document.activeElement.dataset
        ? document.activeElement.dataset.lane || null : null };
  });
  const binned = await page.evaluate(() => {
    const b = document.querySelector('#charter [data-proposalrow] [data-act="row-discard"]');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });
  await T(500);
  return { ...found, ...m, binned,
    draft: await page.evaluate(() => !!(window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours')) };
})();
if (headKeys.skipped) {
  say('head keys  · skipped — ' + headKeys.skipped);
} else {
  const want = headKeys.key + ':' + headKeys.marker.slice(1) + headKeys.words;
  const headKeysOk = !headKeys.furniture && !!headKeys.sites && headKeys.sites.length === 1 &&
    headKeys.sites[0] === want && headKeys.lane === headKeys.key && headKeys.binned && !headKeys.draft;
  say('head keys  · ' + (headKeysOk
    ? 'a click on ' + headKeys.key + '’s ' + JSON.stringify(headKeys.marker.trim()) +
      ' stands a caret in it, and Backspace takes that character on that heading alone'
    : 'FAIL: ' + JSON.stringify(headKeys)));
  if (!headKeysOk) stuck.push('a heading’s marker edited from the column (Q1467)');
}
const caret = await page.evaluate((empty) => {
  const r = document.createRange();
  let p;
  if (empty) {
    // the one empty clause of an empty document (Q649 (a)): no text node,
    // so the caret goes at offset 0 of the block itself
    p = document.querySelector('#charter .prose p.editable.blank[data-key]');
    if (!p) return null;
    p.scrollIntoView({ block: 'center' });
    r.setStart(p, 0);
  } else {
    p = [...document.querySelectorAll('#charter .prose p')].find((x) => x.textContent.trim().length > 5);
    if (!p) return null;
    p.scrollIntoView({ block: 'center' });
    const tn = [...p.childNodes].find((n) => n.nodeType === 3);
    if (!tn) return null;
    r.setStart(tn, Math.min(3, tn.length));
  }
  r.collapse(true);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  return p.dataset.key || '(no key)';
}, EMPTY_TEXT);
/* ---- ✏️ *propose edit* over a run of two lines (Q1483, the nh2026
 * convention 2026-09-20: *the propose edit button doesn't always pick up the
 * right text*) ------------------------------------------------------------
 * Two halves of one defect, on one card:
 *
 *   **a rival's lane** — the draft remembered the rival's wording as what it
 *   replaces, and Q1463's misaim guard compares that to the clause as it
 *   stands, so **every press was refused on the page** with *the text moved
 *   while you were writing*, which was false, and nothing was ever sent;
 *
 *   **the keep lane** — the head of a card over a *run* reads the whole run
 *   (`runTextFor`, Q1308) and ✏️ under it opened a draft on the first block
 *   alone: a card about `[k, k+2)` gave a draft aimed at `[k, k+1)`, so a
 *   candidate's several lines would have replaced one and doubled the rest.
 *
 * Each lane is pressed, the draft read out of the page's own model, and the
 * proposal put with the row's own hold, its hunk read off the wire — the
 * page's own `hunksOf` being closed over inside session-view.html where no
 * walk can reach it. **Each proposal is withdrawn before the next**, so the
 * step asks one spare ✏️ of the seat that reads and one of the seat that puts
 * the rival wording — and it picks both by reading the wallets, because by
 * the end of this walk the founder's is empty, bo's and cy's depend on the
 * drip, and which seat can still pay is not a thing to assume. **Called from
 * inside the proposing section**, where two seats still hold an ✏️: by the
 * end of this walk nobody does. It leaves the clause and both wallets as it
 * found them.
 * It fails on the pre-fix page at *run edit 1 · FAIL: … refused on the page*
 * and at *run edit 2 · FAIL: … opened ["Lk"]*. */
const proposeEditOverRun = async () => {
  if (!guestPage) return;                       // its own failure, already reported
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  const viewOf = (pg) => pg.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).catch(() => null));

  const v0 = await viewOf(page);
  const lines = String((v0 || {}).text || '').split('\n');
  // a clause already racing opens its race rather than a run of its own
  const taken = new Set();
  for (const c of ((v0 || {}).clauses || [])) {
    for (const sp of (c.contested || [])) for (let i = sp.start; i <= sp.end; i++) taken.add(i);
  }
  let k = -1;
  for (let i = 0; i + 1 < lines.length; i++) {
    if (taken.has(i) || taken.has(i + 1) || !lines[i].trim() || !lines[i + 1].trim()) continue;
    k = i; break;
  }
  if (k < 0) {
    say('run edit   · FAIL: every run of two lines is already racing · ' + JSON.stringify([...taken]));
    stuck.push('a free two-line run for the propose-edit run'); return;
  }
  // **the founder reads and bo writes**, and no third seat is minted: cy is
  // seated later in the walk and its page has acknowledged nothing, so it
  // holds no cards to press — and the two gap proposals the `askable` step
  // makes are the whole of cy's wallet.
  const reader = { who: 'ada', pg: page }, author = { who: 'bo', pg: guestPage };
  for (const s of [reader, author]) s.purse = ((await viewOf(s.pg)) || {}).wallet;
  const wallets = { ada: reader.purse, bo: author.purse };
  if (!(reader.purse >= 1 && author.purse >= 1)) {
    say('run edit   · FAIL: an ✏️ apiece is needed and the wallets are ' + JSON.stringify(wallets));
    stuck.push('an ✏️ apiece for the run edit'); return;
  }
  const rp = reader.pg;
  const RIVAL = 'Two lines stand here as one, and the club keeps the shorter.';
  const put = await wire(author.pg, 'propose-text', { baseVersion: (v0 || {}).textVersion,
    hunks: [{ start: k, end: k + 2, lines: [RIVAL], was: [lines[k], lines[k + 1]] }],
    why: 'shorter is plainer' });
  const rival = put && put.result && put.result.id;
  if (!rival) {
    say('run edit   · FAIL: ' + author.who + ' could not put the rival wording on L' + k + '+L' + (k + 1) +
      ' · ' + JSON.stringify(put).slice(0, 160) + ' · wallets ' + JSON.stringify(wallets));
    stuck.push('the rival wording the run edit is read against'); return;
  }
  await T(5600);                                 // one poll in the reader's seat
  // **whatever this step made, it takes away again** — on its way out of any
  // of the failures below as much as at the end, because a rival left
  // standing is an ✏️ of bo's gone and a race on a clause the steps after
  // this one look for
  let outstanding = null;
  try {

  // the page's own model of the draft a press opened — read rather than
  // driven, so a failure names what the page holds
  const draftNow = () => rp.evaluate(() => {
    const S = window.SESSION;
    const d = (S.SUGGS || []).find((x) => x.id === 'draft-yours');
    if (!d || !(d.sites || []).length) return null;
    const s = d.sites[0];
    return { sites: d.sites.length, keys: s.keys.slice(), text: s.text,
      seed: s.seed == null ? null : s.seed, origin: s.origin.map((o) => o.text),
      refusal: d.refusal || null };
  });
  // **what went out, off the wire.** `LIVE_HOOKS` is closed over inside
  // session-view.html and no walk can reach it (head-insertion-aim says the
  // same), so the hunk is read from the request itself — which is the better
  // reading anyway: it is what the host was actually told.
  let sent = null;
  rp.on('response', (r) => {
    const body = r.request().postData() || '';
    if (!/\/cmd$/.test(r.url()) || !/propose-text/.test(body)) return;
    let hunks = null;
    try { hunks = JSON.parse(body).args.hunks.map((h) => [h.start, h.end, (h.lines || []).length]); } catch { /* not ours */ }
    sent = { status: r.status(), hunks };
  });
  // the row's ✏️, held as the propose step holds it (backlog 184: a click in
  // the click position, a real press held down in the hold position)
  const holdCommit = async () => {
    // the floating row where the window has one, else the card's own ✏️ —
    // which is the control a draft opened by ✏️ *propose edit* carries when
    // the reader never went through 📝
    const b = await rp.$('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen]):not([disabled])')
      || await rp.$('.sugg [data-act="draft-propose"]:not([data-pen]):not([disabled])');
    if (!b) return false;
    await b.scrollIntoViewIfNeeded();
    const bx = await b.boundingBox();
    if (!bx) return false;
    await rp.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
    if ((await pageGesture()) === 'click') await rp.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2);
    else { await rp.mouse.down(); await T(1400); await rp.mouse.up(); }
    await T(2600);
    return true;
  };

  for (const lane of ['approve', 'keep']) {
    const n = lane === 'approve' ? 1 : 2;
    const opened = await rp.evaluate(([a, b, ln]) => {
      const S = window.SESSION;
      const it = (S.SUGGS || []).find((x) => !x.mine && (x.keys || []).join('+') === 'L' + a + '+L' + b);
      if (!it) return { found: false, have: (S.SUGGS || []).map((x) => x.id + ':' + (x.keys || []).join('+')) };
      try { S.toggle(it.id, false); } catch { /* already open */ }
      const q = String(it.id).replace(/["\\]/g, '\\$&');
      const card = document.querySelector('.sugg[data-card="' + q + '"]');
      const btn = card && [...card.querySelectorAll('[data-propose-from]')]
        .find((x) => x.dataset.proposeFrom.split('|')[1] === ln);
      if (!btn) return { found: true, id: it.id, btn: false,
        lanes: card ? [...card.querySelectorAll('[data-propose-from]')].map((x) => x.dataset.proposeFrom) : null };
      btn.click();
      return { found: true, id: it.id, btn: true };
    }, [k, k + 1, lane]);
    if (!opened.found || !opened.btn) {
      say('run edit ' + n + ' · FAIL: no ' + lane + ' lane on ' + reader.who + '’s card over L' + k + '+L' + (k + 1) +
        ' · ' + JSON.stringify(opened).slice(0, 220));
      stuck.push('the ' + lane + ' lane of a two-line run’s card'); return;
    }
    await T(1200);
    const d = await draftNow();
    const keysOk = !!d && d.sites === 1 && d.keys.join('+') === 'L' + k + '+L' + (k + 1);
    // the seeded lane starts from the rival's wording and the keep lane from
    // the run's own, and either way the **origin is what the document holds**
    const seedOk = !!d && (lane === 'keep' ? d.seed === null : d.seed === RIVAL);
    const originOk = !!d && d.origin.join('\n') === lines[k] + '\n' + lines[k + 1];
    if (!keysOk || !seedOk || !originOk) {
      say('run edit ' + n + ' · FAIL: ✏️ on the ' + lane + ' lane of L' + k + '+L' + (k + 1) +
        ' opened ' + JSON.stringify(d).slice(0, 300));
      stuck.push('✏️ over a two-line run (' + lane + ')'); return;
    }
    // something of the member's own in it, so what goes out is a wording and
    // not the run put back (Q1479 (b)); typed into the lane by its own key,
    // which is where the caret already is
    const typed = await rp.evaluate((sel) => {
      const box = document.querySelector(sel);
      if (!box) return false;
      box.focus({ preventScroll: true });
      const r = document.createRange(); r.selectNodeContents(box); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      return true;
    }, '.sugg[data-card="draft-yours"] [data-lane="L' + k + '"]');
    if (!typed) {
      say('run edit ' + n + ' · FAIL: no lane keyed L' + k + ' on the draft card to type into');
      stuck.push('the lane of a draft ✏️ opened over a run (' + lane + ')'); return;
    }
    await rp.keyboard.type(' zz');
    await T(900);
    sent = null;
    const held = await holdCommit();
    // **what lands is the minimum it changes** (SPEC §2.1, issue #144): the
    // page sends the whole run, and the engine keeps only the lines the
    // proposal changes — both for the rival's seed, the run's last line alone
    // for the keep lane, whose ` zz` lands at the end of the run's text — so
    // the proposal is the one of ours keyed inside the run
    const landed = await rp.evaluate(([a, b]) => {
      const S = window.SESSION;
      const inRun = (ks) => ks.length > 0 && ks.every((x) => x === 'L' + a || x === 'L' + b);
      const m = (S.SUGGS || []).find((x) => x.mine && x.unproposed !== true && inRun(x.keys || []));
      const dr = (S.SUGGS || []).find((x) => x.id === 'draft-yours' && (x.sites || []).length);
      const just = document.querySelector('#rail .qjust');
      const doc0 = document.getElementById('doc');
      return { id: m ? m.id : null, cand: m ? m.candidate : null, edits: S.editsHeld,
        draft: !!dr, refusal: dr ? (dr.refusal || null) : null,
        // **the card closes at Propose and the rail says so** (Q1485 (A))
        open: S.openId, just: just ? just.textContent.trim() : null,
        editing: !!(doc0 && doc0.classList.contains('editing')) };
    }, [k, k + 1]);
    // **the whole run, in one hunk**: a draft on the first block alone sends
    // `[k, k+1)` and the lines it leaves behind are doubled
    const aim = sent && sent.hunks;
    const aimOk = !!aim && aim.length === 1 && aim[0][0] === k && aim[0][1] === k + 2;
    // **and the page still knows it by the name it proposed it under**
    // (Q1485 (D)): the command's own refresh rebuilds every item out of the
    // fresh view, and until the page has been handed the new candidate's id
    // it rebuilds the proposal under the view's own name — which is not the
    // open card's, so the card vanished with no animation a round trip after
    // it said *Submitted*. `mine:` is that other name.
    const named = !!landed.id && !String(landed.id).startsWith('mine:');
    // **the card closes at the press, and the rail says the thing went out**
    // (Q1485 (A), Ed 2026-09-21: *Close, and say so*). Red on the pre-fix
    // page: the card stayed open under the proposal's own id wearing a
    // pressed *✏️ Submitted*, and no entry anywhere carried a sentence.
    const shutOk = landed.open === null && !landed.editing && landed.just === JUST_PROPOSED;
    const sentOk = held && !!sent && sent.status < 400 && aimOk && !!landed.id && !landed.draft && named && shutOk;
    say('run edit ' + n + ' · ' + (sentOk
      ? '✏️ on the ' + lane + ' lane of a card over L' + k + '+L' + (k + 1) + ' opens the whole run' +
        (lane === 'keep' ? '' : ', seeded from the rival’s wording') +
        ', and ' + reader.who + '’s proposal goes out as [' + k + ', ' + (k + 2) + ') · propose-text ' + sent.status +
        ' · the card closed, edit mode ended, the rail says “' + landed.just + '”'
      : 'FAIL: ' + (sent ? 'propose-text ' + sent.status + ' · sent ' + JSON.stringify(aim) +
          ' for [' + k + ', ' + (k + 2) + ')' : 'nothing was sent') +
        ' · held ' + held + ' · ' + JSON.stringify(landed).slice(0, 260)));
    outstanding = landed.cand;
    if (!sentOk) { stuck.push('sending a draft ✏️ opened over a run (' + lane + ')'); return; }
    // **withdrawn before the next**, so the second half asks the same one ✏️
    // of the same wallet and the rival's card is served again
    await rp.evaluate(() => { try { window.SESSION.toggle(window.SESSION.openId, false); } catch { /* none open */ } });
    if (outstanding) { await wire(rp, 'withdraw-text', { candidate: outstanding }); outstanding = null; }
    await T(5600);
  }

  /* **An empty wallet darkens the ✏️, and says when the next one lands**
   * (Q1486 (E), Ed 2026-09-21, widening his own question: *dark, with ✏️
   * hh:mm countdown (for proposals as well as rule changes, the same
   * anywhere you would want to press the button but you have no ✏️s)*).
   *
   * The reader's wallet is spent dry on the wire — ordinary title motions,
   * one ✏️ each — and then a draft is opened on the run this step already
   * owns. Red before the fix at *the row's ✏️ is live with an empty wallet*:
   * the button was dark already (that much was right), but nothing said
   * when it would wake, and pressing it was the only way to find out.
   *
   * *The countdown's text moving* is driven rather than waited for: a ten
   * minute drip does not change its minutes inside a walk, so the step moves
   * the note's own deadline — the one absolute instant the clock reads —
   * and lets the **page's own 1 s timer** repaint it, then asserts the
   * figures moved and that it is the very same element, which is the whole
   * claim (one timer patching in place, never a render). */
  const spent = [];
  const trail = { purse: null, puts: [], dry: null, back: null, purse2: null };
  try {
    trail.purse = ((await viewOf(rp)) || {}).wallet || 0;
    for (let i = 0; i < trail.purse; i++) {
      const r = await wire(rp, 'open-motion', { payload: { kind: 'set', setting: 'title',
        value: { text: 'Broke Row Probe ' + (i + 1) } } });
      trail.puts.push(r && (r.result || r.error || r.ok));
      if (r && r.result) spent.push(r.result.motion || r.result.id || r.result);
    }
    await T(5600);
    trail.dry = ((await viewOf(rp)) || {}).wallet;
    // a draft on the run this step owns, opened the way the lanes above do
    await rp.evaluate(([a, b]) => {
      const S = window.SESSION;
      const it = (S.SUGGS || []).find((x) => !x.mine && (x.keys || []).join('+') === 'L' + a + '+L' + b) ||
        (S.SUGGS || []).find((x) => !x.mine);
      if (it) { try { S.toggle(it.id, false); } catch { /* already open */ } }
      const q = it ? String(it.id).replace(/["\\]/g, '\\$&') : '';
      const card = q && document.querySelector('.sugg[data-card="' + q + '"]');
      const btn = card && card.querySelector('[data-propose-from]');
      if (btn) btn.click();
    }, [k, k + 1]);
    await T(1000);
    await rp.evaluate((sel) => {
      const box = document.querySelector(sel);
      if (!box) return;
      box.focus({ preventScroll: true });
      const r = document.createRange(); r.selectNodeContents(box); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }, '.sugg[data-card="draft-yours"] [data-lane]');
    await rp.keyboard.type(' zz');
    await T(700);
    const dark = await rp.evaluate(() => {
      const b = document.querySelector('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen])') ||
        document.querySelector('.sugg [data-act="draft-propose"]:not([data-pen])');
      const n = document.querySelector('#charter .pdrip, .sugg .pdrip');
      // the ✏️ in the note is a drawn glyph, so the characters come back
      // through `glyphTextOf` — `textContent` would print the figures alone
      return { there: !!b, disabled: !!(b && b.disabled), title: b ? b.title : null,
        note: n ? (window.CARDS.glyphTextOf(n) || '').trim() : null,
        at: n ? +n.getAttribute('data-abstain-at') : null };
    });
    sent = null;
    const held = await holdCommit();          // no enabled ✏️ to hold: nothing goes out
    await T(900);
    // the page's own clock, driven: the deadline moved, the timer repaints it
    const ticked = await rp.evaluate(() => {
      const n = document.querySelector('#charter .pdrip, .sugg .pdrip');
      if (!n) return null;
      n.__mark = 1;                                    // the same element, or it is a render
      const was = (window.CARDS.glyphTextOf(n) || '').trim();
      n.setAttribute('data-abstain-at', String(Date.now() + 3 * 3600_000));
      return { was };
    });
    await T(1400);
    const now2 = await rp.evaluate(() => {
      const n = document.querySelector('#charter .pdrip, .sugg .pdrip');
      return n ? { text: (window.CARDS.glyphTextOf(n) || '').trim(), same: n.__mark === 1 } : null;
    });
    // and it wakes when an ✏️ comes back: a withdrawal returns the stake whole
    if (spent.length) { trail.back = await wire(rp, 'withdraw-motion', { motion: spent.pop() }); }
    await T(5600);
    trail.purse2 = ((await viewOf(rp)) || {}).wallet;
    const woke = await rp.evaluate(() => {
      const b = document.querySelector('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen])') ||
        document.querySelector('.sugg [data-act="draft-propose"]:not([data-pen])');
      return { there: !!b, disabled: !!(b && b.disabled), note: !!document.querySelector('#charter .pdrip, .sugg .pdrip') };
    });
    const clock = /^✏️ \d\d:\d\d$/.test(dark.note || '') && dark.at > Date.now();
    const moved = !!ticked && !!now2 && now2.same && now2.text !== ticked.was && /^✏️ \d\d:\d\d$/.test(now2.text);
    const brokeOk = dark.there && dark.disabled && clock && !held && sent === null &&
      moved && woke.there && !woke.disabled && !woke.note;
    say('broke row  · ' + (brokeOk
      ? 'an empty wallet darkens the row’s ✏️ and stands “' + dark.note + '” beside it; nothing is sent on a press; ' +
        'the page’s own clock repaints the same note “' + ticked.was + '” → “' + now2.text + '”; ' +
        'and a returned ✏️ wakes the button and takes the countdown away'
      : 'FAIL: dark ' + JSON.stringify(dark) + ' · held ' + held + ' · sent ' + JSON.stringify(sent) +
        ' · ticked ' + JSON.stringify(ticked) + ' → ' + JSON.stringify(now2) + ' · woke ' + JSON.stringify(woke) +
        ' · wallet ' + JSON.stringify(trail).slice(0, 400)));
    if (!brokeOk) stuck.push('the empty wallet’s dark ✏️ and its countdown');
  } finally {
    for (const m of spent) await wire(rp, 'withdraw-motion', { motion: m });
    await T(1200);
  }

  } finally {
    // …and any draft of the reader's that never went out: an unproposed draft
    // left standing is a card and a rail entry the steps after this one count
    await rp.evaluate(() => {
      const b = document.querySelector('#charter [data-proposalrow] [data-act="row-discard"]') ||
        document.querySelector('.sugg [data-act="draft-cancel"]');
      if (b && !b.disabled) b.click();
      try { window.SESSION.toggle(window.SESSION.openId, false); } catch { /* none open */ }
    });
    await T(600);
    if (outstanding) await wire(rp, 'withdraw-text', { candidate: outstanding });
    await wire(author.pg, 'withdraw-text', { candidate: rival });
    await T(1200);
  }
};
say('caret      · ' + (caret || 'FAIL: no charter paragraph to type in'));
if (caret) {
  /* Inside edit mode the ordinary `'X'` is applied by `typeAt` to the block the
   * selection stands in and opens the editing card; `--new-clause` puts the
   * caret at the **end of the last clause** and presses Enter instead, the gap
   * branch hanging off `beforeinput`'s `insertParagraph`, which only fires on
   * an editable host. Both need the door above, and neither reaches the page
   * without it. */
  if (NEW_CLAUSE && !EMPTY_TEXT) {
    /* The last clause is looked for, never assumed — the same discipline as the
     * 📝 tab above (F18, deferred from backlog 261). An unexpected document
     * state left `ps` empty and the deref threw inside the page, which takes the
     * whole walk down and hides every FAIL line below it: an exception says
     * *something happened in a browser*, where a named step says which step
     * wanted what. */
    const lastClause = await page.evaluate(() => {
      const ps = [...document.querySelectorAll('#charter .prose p.editable[data-key]')].filter((p) => !p.classList.contains('gap'));
      const p = ps[ps.length - 1];
      if (!p) return null;
      p.scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      return p.dataset.key || '(no key)';
    });
    /* …and the step that could not find its caret does not press anything.
     * Enter with no selection lands wherever focus happens to be, which is a
     * keystroke into the document under test — and the gap assertion below
     * would then fail a second time over the same one cause, so the run
     * names two broken things where there is one. */
    if (!lastClause) {
      say('clause end · FAIL: no clause to press Enter at — #charter .prose p.editable[data-key] (not .gap) matched nothing');
      stuck.push('the last clause');
    } else {
      await page.keyboard.press('Enter');
      await T(700);
      const g = await page.evaluate(() => {
        const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
        const head = document.querySelector('.sugg.editcard .clausehead .headlab');
        return { key: d && d.sites[0] ? d.sites[0].keys[0] : null, text: d && d.sites[0] ? d.sites[0].text : null,
          insertAfter: d && d.sites[0] ? d.sites[0].insertAfterKey : null, label: head ? head.textContent.trim() : null,
          anchor: !!document.querySelector('.insert-anchor[data-anchor="draft-yours"]') };
      });
      const gapOk = /^G\d+$/.test(g.key || '') && g.text === '' && /new clause/i.test(g.label || '');
      say('new clause · ' + (gapOk ? 'Enter at the end opens a draft on ' + g.key + ' — “' + g.label + '”'
        : 'FAIL: ' + JSON.stringify(g)));
      if (!gapOk) stuck.push('the gap site');
      await page.keyboard.type('A new clause, proposed into the gap.');
      await T(300);
    }
  } else {
    await page.keyboard.type('X');
    await T(700);
  }
  const r = await page.evaluate(() => ({
    editCard: !!document.querySelector('.sugg.editcard'),
    proposeBtn: !!document.querySelector('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen]):not([disabled])'),
  }));
  say('typing     · ' + (r.editCard ? 'opens the editing card' : 'FAIL: no editing card') +
    ' · propose control ' + (r.proposeBtn ? 'present and live' : 'MISSING'));
  /* ---- the draft survives a click outside (Q1315, K31: leaving is not
   * discarding): with the editing card open, a click on nothing in the
   * rail's empty space leaves edit mode and closes the card into its clause;
   * the draft stands, unproposed, with its typing; 📝 brings the mode back
   * and the row's commit reopens the card on it (Q1296), which is where the
   * steps below expect to find it. */
  const draftKept = await (async () => {
    const draftOf = () => page.evaluate(() => {
      const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
      return d ? { text: d.sites[0] ? d.sites[0].text : null, unproposed: !!d.unproposed, sites: d.sites.length } : null;
    });
    const before = await draftOf();
    const pt = await page.evaluate(() => {
      const r = document.querySelector('aside.queue').getBoundingClientRect();
      const x = Math.round(r.x + r.width / 2), y = Math.round(Math.max(40, Math.min(innerHeight - 40, r.bottom - 40)));
      const hit = document.elementFromPoint(x, y);
      return { x, y, hit: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') + '.' + hit.className : null };
    });
    await page.mouse.click(pt.x, pt.y);
    await T(700);
    const left = await page.evaluate(() => ({
      editing: document.getElementById('doc').classList.contains('editing'),
      card: !!document.querySelector('.sugg.editcard'), openId: window.SESSION.openId }));
    const after = await draftOf();
    await page.evaluate(() => document.querySelector('#ridetab .achip[data-tab="text"]').click());
    await T(300);
    const reopened = await page.evaluate(() => {
      const bs = document.querySelectorAll('#charter [data-proposalrow] [data-act="row-commit"]');
      const b = bs[bs.length - 1];
      if (!b) return { row: false };
      b.click();
      return { row: true };
    });
    await T(700);
    Object.assign(reopened, await page.evaluate(() => ({
      editing: document.getElementById('doc').classList.contains('editing'),
      card: !!document.querySelector('.sugg.editcard'), openId: window.SESSION.openId })));
    const again = await draftOf();
    return { hit: pt.hit, before, left, after, reopened, again };
  })();
  const draftKeptOk = !!draftKept.before && !draftKept.left.editing && !draftKept.left.card && draftKept.left.openId == null &&
    !!draftKept.after && draftKept.after.text === draftKept.before.text && draftKept.after.unproposed &&
    draftKept.reopened.row && draftKept.reopened.editing && draftKept.reopened.card && draftKept.reopened.openId === 'draft-yours' &&
    !!draftKept.again && draftKept.again.text === draftKept.before.text;
  say('outside+dr · ' + (draftKeptOk ? 'a click on ' + draftKept.hit + ' leaves edit mode with the card closed and the draft kept; 📝 and the row\'s commit reopen it'
    : 'FAIL: ' + JSON.stringify(draftKept)));
  if (!draftKeptOk) stuck.push('the draft across an outside click');
  /* ---- **🗑️ per site on a patch** (Q1306 (a), Ed 2026-09-10: *the 🗑️ for the
   * edit in one place should only discard that edit, not the whole patch*).
   * A second site makes the draft a patch — two cards, one draft — and the
   * second card's 🗑️ must take its own place alone: one site left, the first
   * card still open on what it holds, edit mode still on. The second site is
   * a clause two blocks clear of the first where the document has one (a
   * neighbour would join the run instead, K15), and otherwise **a gap** after
   * the last clause outside the draft, since a gap never joins a run (Q261) —
   * which is this walk's own case, its document being two adjacent clauses.
   * When the first site is the gap (`--new-clause`) any clause serves. The
   * **second** site is the one discarded so that what the walk goes on to
   * propose is the site it typed first, in both branches. Before the fix the
   * press dropped the whole draft, which this reads as `sites 0`. An empty
   * document has one clause and nowhere for a second site, so the step
   * stands down there rather than inventing one. */
  if (EMPTY_TEXT) {
    say('site bin   · skipped — an empty document has one clause, so there is no patch to make');
  } else {
    // a paragraph's words without its gutter: the tab and the fold are text too
    const second = await page.evaluate(() => {
      const strip = (p) => { const c = p.cloneNode(true); c.querySelectorAll('.chipcol, .nocaret').forEach((el) => el.remove()); return c.textContent.trim(); };
      const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
      if (!d || d.sites.length !== 1) return null;
      const DOC = window.SESSION.DOC;
      const idx = (k) => DOC.findIndex((l) => l.key === k);
      const first = { key: d.sites[0].keys[0], text: d.sites[0].text };
      const gapFirst = /^G\d+$/.test(first.key);
      const held = d.sites[0].keys.map(idx);
      const ps = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
        .filter((p) => !p.closest('.sugg') && !p.classList.contains('gap') && strip(p).length > 5);
      const sel = (r) => { const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
      const p = gapFirst ? ps[0] : ps.find((x) => held.every((i) => Math.abs(idx(x.dataset.key) - i) > 1));
      if (p) {
        const tn = [...p.childNodes].find((n) => n.nodeType === 3);
        if (!tn) return null;
        p.scrollIntoView({ block: 'center' });
        const r = document.createRange(); r.setStart(tn, Math.min(3, tn.length)); r.collapse(true); sel(r);
        return { kind: 'clause', key: p.dataset.key, text: strip(p), first };
      }
      const last = ps[ps.length - 1];
      if (gapFirst || !last || d.keys.includes(last.dataset.key)) return null;
      last.scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.selectNodeContents(last); r.collapse(false); sel(r);
      return { kind: 'gap', key: null, text: null, first, after: last.dataset.key };
    });
    if (!second) {
      say('site bin   · FAIL: nowhere to make a second site — no clause clear of the draft, and no clause end outside it');
      stuck.push('a second site');
    } else {
      if (second.kind === 'gap') {
        await page.keyboard.press('Enter');
        await T(700);
        second.key = await page.evaluate((firstKey) => {
          const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
          const s = d && d.sites.find((x) => x.keys[0] !== firstKey);
          return s ? s.keys[0] : null;
        }, second.first.key);
      }
      await page.keyboard.type('Y');
      await T(700);
      const two = await page.evaluate(() => {
        const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
        return { sites: d ? d.sites.length : 0, cards: document.querySelectorAll('.sugg.editcard').length,
          keys: d ? d.sites.map((s) => s.keys[0]) : [] };
      });
      const twoOk = two.sites === 2 && two.cards === 2 && !!second.key && two.keys.includes(second.key);
      const bin = twoOk && await handle('.sugg.editcard[data-site="' + second.key + '"] [data-act="draft-cancel"]',
        'the second card’s 🗑️');
      let binTitle = null;
      if (bin) {
        binTitle = await bin.getAttribute('title');
        await bin.scrollIntoViewIfNeeded();
        await bin.click();
        await T(700);
      }
      const one = await page.evaluate((k) => {
        const strip = (p) => { const c = p.cloneNode(true); c.querySelectorAll('.chipcol, .nocaret').forEach((el) => el.remove()); return c.textContent.trim(); };
        const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
        const p = document.querySelector('#charter .prose p.editable[data-key="' + k + '"]');
        return { sites: d ? d.sites.length : 0, first: d && d.sites[0] ? d.sites[0].keys[0] : null,
          firstText: d && d.sites[0] ? d.sites[0].text : null,
          cards: document.querySelectorAll('.sugg.editcard').length,
          back: !!(p && !p.closest('.sugg')), paraText: p ? strip(p) : null,
          // the gap bookkeeping is each site's own since Q1311, never the draft's
          gapKeys: d ? d.sites.filter((s) => s.gapKey).map((s) => s.gapKey) : [],
          anchor: !!document.querySelector('.insert-anchor[data-anchor="draft-yours"]'),
          openId: window.SESSION.openId, editing: document.getElementById('doc').classList.contains('editing'),
          row: !!document.querySelector('#charter [data-proposalrow]') };
      }, second.key);
      // its own place back: a clause's words as they were, a gap closed with its anchor gone
      const placeBack = second.kind === 'clause' ? one.back && one.paraText === second.text
        : !one.anchor && !one.gapKeys.includes(second.key);
      const oneOk = twoOk && !!bin && one.sites === 1 && one.first === second.first.key && one.firstText === second.first.text &&
        one.cards === 1 && placeBack && one.openId === 'draft-yours' && one.editing && one.row;
      say('site bin   · ' + (oneOk
        ? 'two sites, and the second card’s 🗑️ takes its own: ' + (second.kind === 'gap' ? 'the gap ' + second.key + ' after ' + second.after + ' closed' : second.key + ' back in the column') +
          ', ' + one.first + ' still open · “' + binTitle + '”'
        : 'FAIL: ' + JSON.stringify({ two, one, second: { kind: second.kind, key: second.key, firstKey: second.first.key } })));
      if (!oneOk) stuck.push('🗑️ per site');
    }
  }
  /* ---- **two gap sites, each on its own anchor** (Q1311, Ed 2026-09-10) ----
   * A patch may hold two gaps — a new clause after clause 2 and another after
   * clause 6 — and until this the gap bookkeeping (`gapKey`, `insertAfterKey`)
   * sat on the draft, so a second gap had nowhere to stand: one anchor, one
   * card, whichever gap wrote last. It is each site's own now. The step adds
   * gaps until the draft holds two, at the edges of clauses outside it (Enter
   * at a clause's start makes the gap before it, at its end the gap after —
   * K31), which on this walk's two-clause document means, in the default
   * shape, the gap **after the clause the draft has swallowed** (`G1` after
   * `L0` — no anchor was drawn there before this, the column's writing branch
   * leaving the loop above the anchors) and the gap after the last; under
   * `--new-clause`, whose draft already holds the last gap, the gap before
   * `L0` (the head anchor, `insertAfterKey` null) and the one between. Two
   * anchors keyed by site, a card on each with its own typing, a rail entry
   * per site, none hidden, and nothing on the draft itself; then the
   * first-added gap's card 🗑️ takes its own — the other gap's anchor, card
   * and text stand — and the rest of what was added is binned the same way,
   * so the draft is back to the site it typed first and what the walk goes on
   * to propose is unchanged. */
  if (EMPTY_TEXT) {
    say('two gaps   · skipped — an empty document has one clause, so there is no gap to add');
  } else {
    const before = await page.evaluate(() => {
      const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
      return d ? { sites: d.sites.map((s) => ({ key: s.keys[0], text: s.text })), gaps: d.sites.filter((s) => s.gapKey).map((s) => s.gapKey) } : null;
    });
    // where the gaps can go: each clause outside the draft offers the gap
    // before it and the gap after, less any the draft already holds
    const plan = before && before.sites.length === 1 ? await page.evaluate((need) => {
      const strip = (p) => { const c = p.cloneNode(true); c.querySelectorAll('.chipcol, .nocaret').forEach((el) => el.remove()); return c.textContent.trim(); };
      const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
      const held = new Set(d.sites.map((s) => s.keys[0]));
      const num = (k) => { const m = /(\d+)$/.exec(k); return m ? +m[1] : -1; };
      const ps = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
        .filter((p) => !p.closest('.sugg') && !p.classList.contains('gap') && strip(p).length > 5);
      const out = [];
      for (const p of ps) for (const edge of ['start', 'end']) {
        const gap = 'G' + (num(p.dataset.key) + (edge === 'end' ? 1 : 0));
        if (held.has(gap) || out.some((o) => o.gap === gap)) continue;
        out.push({ key: p.dataset.key, edge, gap });
      }
      return out.slice(0, need);
    }, 2 - before.gaps.length) : null;
    if (!before || before.sites.length !== 1 || !plan || plan.length !== 2 - before.gaps.length) {
      say('two gaps   · FAIL: no draft of one site to add gaps to, or nowhere to add them · ' + JSON.stringify({ before, plan }));
      stuck.push('two gaps');
    } else {
      const added = [];
      for (const step of plan) {
        await page.evaluate(({ key, edge }) => {
          const p = document.querySelector('#charter .prose p.editable[data-key="' + key + '"]');
          p.scrollIntoView({ block: 'center' });
          const r = document.createRange();
          if (edge === 'end') { r.selectNodeContents(p); r.collapse(false); }
          else { const tn = [...p.childNodes].find((n) => n.nodeType === 3); r.setStart(tn, 0); r.collapse(true); }
          const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        }, step);
        await page.keyboard.press('Enter');
        await T(700);
        await page.keyboard.type('New clause in ' + step.gap + '.');
        await T(500);
        added.push(step.gap);
      }
      const read = () => page.evaluate(() => {
        const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
        const lanes = {};
        document.querySelectorAll('.sugg.editcard[data-site]').forEach((c) => { const l = c.querySelector('[data-lane]'); lanes[c.dataset.site] = l ? l.textContent : null; });
        return {
          sites: d ? d.sites.map((s) => ({ key: s.keys[0], text: s.text, gapKey: s.gapKey ?? null, after: s.insertAfterKey === undefined ? 'undef' : s.insertAfterKey })) : [],
          gaps: d ? d.sites.filter((s) => s.gapKey).map((s) => s.gapKey) : [],
          onDraft: d ? ('gapKey' in d) || ('insertAfterKey' in d) : false,
          anchors: [...document.querySelectorAll('.insert-anchor[data-anchor="draft-yours"]')].map((a) => a.dataset.site || null),
          cards: [...document.querySelectorAll('.sugg.editcard')].map((c) => c.dataset.site),
          rail: [...document.querySelectorAll('.qitem[data-q="draft-yours"]')].map((q) => ({ site: q.dataset.site, shown: q.style.display !== 'none' })),
          lanes,
        };
      });
      const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
      const two = await read();
      const gapsHere = [...before.gaps, ...added];
      const gapsOk = same(two.gaps, gapsHere) && two.sites.every((s) => !s.gapKey || s.after !== 'undef') && !two.onDraft;
      const twoOk = gapsOk && two.gaps.length === 2 && same(two.anchors, two.gaps) && same(two.cards, two.sites.map((s) => s.key)) &&
        two.rail.length === two.sites.length && two.rail.every((r) => r.shown) &&
        added.every((g) => two.lanes[g] === 'New clause in ' + g + '.');
      say('two gaps   · ' + (twoOk
        ? 'two gap sites ' + two.gaps.join(' and ') + ' (after ' + two.sites.filter((s) => s.gapKey).map((s) => s.after === null ? 'the start' : s.after).join(', ') +
          '), two anchors keyed by site, ' + two.cards.length + ' cards, ' + two.rail.length + ' rail entries shown, nothing on the draft'
        : 'FAIL: ' + JSON.stringify({ two, added, before })));
      if (!twoOk) stuck.push('two gap sites');
      // the first-added gap's own 🗑️, and the other stands
      const other = gapsHere.find((g) => g !== added[0]);
      let stood = null;
      const bin1 = twoOk && await handle('.sugg.editcard[data-site="' + added[0] + '"] [data-act="draft-cancel"]', 'the first gap’s 🗑️');
      if (bin1) {
        await bin1.scrollIntoViewIfNeeded();
        await bin1.click();
        await T(700);
        stood = await read();
        const otherText = before.gaps.includes(other) ? before.sites.find((s) => s.key === other).text : 'New clause in ' + other + '.';
        const stoodOk = same(stood.gaps, [other]) && same(stood.anchors, [other]) && stood.cards.includes(other) && !stood.cards.includes(added[0]) &&
          stood.lanes[other] === otherText && stood.sites.length === two.sites.length - 1 && !stood.onDraft;
        say('gap bin    · ' + (stoodOk
          ? added[0] + '’s 🗑️ takes its own: its anchor and card gone, ' + other + ' standing on its anchor with its text'
          : 'FAIL: ' + JSON.stringify({ stood, added, other })));
        if (!stoodOk) stuck.push('the other gap standing');
      }
      // …and what this step added goes the same way, so the draft is what it was
      for (const g of added.slice(1)) {
        const b = await handle('.sugg.editcard[data-site="' + g + '"] [data-act="draft-cancel"]', 'the gap’s 🗑️');
        if (!b) break;
        await b.scrollIntoViewIfNeeded();
        await b.click();
        await T(700);
      }
      const after = await read();
      const backOk = same(after.sites.map((s) => s.key), before.sites.map((s) => s.key)) &&
        before.sites.every((s) => after.sites.find((x) => x.key === s.key && x.text === s.text)) && same(after.anchors, before.gaps);
      say('gaps back  · ' + (backOk ? 'the draft is its first site again, ' + before.sites.map((s) => s.key).join(', ')
        : 'FAIL: ' + JSON.stringify({ before, after })));
      if (!backOk) stuck.push('the draft back to one site');
    }
  }
  /* ---- **the door in both directions** (Q1133, Ed's QA 2026-09-02) ---------
   * The walk already leaves edit mode twice, above — but both from a column
   * with **no draft on it**, and that is the half that worked. Ed's step 5 is
   * this one: press 📝 with an editing card open. K31 says one press leaves —
   * the card closes into its clause, the lift and the caret go, the row goes —
   * and that **the draft is kept**, leaving not being discarding. The pre-fix
   * page reported `editing=true editable=true` here: the editing card closed
   * underneath a column that stayed lifted and writable, so the door opened
   * and did not close.
   *
   * The draft is read off `SUGGS` on both sides of the press rather than
   * assumed from what was typed, since the two branches above type different
   * things into different kinds of site; and then it is **found again** the
   * way a member would find it — 📝 back in, its own chip in the gutter — which
   * is also what hands the steps below the open card they expect. */
  const beforeLeave = await page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    return d ? (d.sites || []).map((s) => s.text).join('¶') : null;
  });
  await page.evaluate(() => {
    const t = document.querySelector('#ridetab .achip[data-tab="text"]');
    if (t) t.click();
  });
  await T(400);
  const left = await page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    return {
      editing: document.getElementById('doc').classList.contains('editing'),
      editable: (document.querySelector('#charter .prose') || {}).getAttribute
        ? document.querySelector('#charter .prose').getAttribute('contenteditable') : '(none)',
      card: !!document.querySelector('.sugg.editcard'),
      row: !!document.querySelector('#charter [data-proposalrow]'),
      openId: window.SESSION.openId,
      draft: d ? (d.sites || []).map((s) => s.text).join('¶') : null,
    };
  });
  const leftOk = !left.editing && left.editable === 'false' && !left.card && !left.row &&
    left.openId == null && left.draft !== null && left.draft === beforeLeave;
  say('leave draft· ' + (leftOk ? '📝 with a draft open leaves edit mode and keeps the draft'
    : 'FAIL: ' + JSON.stringify(left) + ' · the draft was ' + JSON.stringify(beforeLeave)));
  if (!leftOk) stuck.push('leaving edit mode with a draft open');
  /* ---- **the reload waits until nothing is unsent** (issue #12; Ed,
   * 2026-09-17: *defer the reload until nothing is unsent*). A push moves
   * `x-build`, and `noteBuild` used to reload every open page the moment it
   * saw a new one — so a member several paragraphs into a proposal lost the
   * lot within 4s, an unproposed draft living nowhere but in `SUGGS`. The
   * state driven here is exactly the one that cost the work, and it is the
   * state this block already stands in: a draft typed and not proposed, edit
   * mode left, no card open. The header is overridden on the poll's own
   * answer, which is where the page reads it.
   *
   * **Two halves, because a deferral must not become a never** (Q1347 still
   * stands): this page holds the draft and must sit still, and a second page
   * on the same document in the same seat — nothing unsent on it — must
   * reload within a poll or two. On the pre-fix page the first half navigates
   * within 4s and the draft is gone. A server with no `DRAFT_BUILD_SHA`
   * sends no `x-build` at all and there is nothing here to drive. */
  if (!health.build) {
    say('build wait · skipped — this server reports no x-build, so no build can change under the page');
  } else {
    const FAKE_BUILD = 'deadbeefdeadbeef';
    const VIEWS = '**/api/d/*/view*';
    // the poll's own answer, with one header moved: the body is re-sent as
    // text and the two transfer headers are dropped rather than replayed,
    // since what is fulfilled is the decoded body.
    // `gate(seen)` says which answers are faked, `seen` counting from zero —
    // the halves below want *every* answer, *every answer after the boot's*
    // (Q1438), and *every answer once the walk says so*, and a gate decided
    // in the route rather than by a timer is the only way the last two are
    // not a race against the 4s poll
    const fakeBuild = (p, gate = () => true) => {
      let seen = 0;
      return p.route(VIEWS, async (route) => {
        if (!gate(seen++)) { await route.fallback(); return; }
        try {
          const res = await route.fetch();
          const headers = { ...res.headers(), 'x-build': FAKE_BUILD };
          delete headers['content-encoding']; delete headers['content-length'];
          await route.fulfill({ status: res.status(), headers, body: await res.text() });
        } catch { await route.fallback(); }
      });
    };
    // **A faked build is half a build** (2026-12-03): the route moves
    // `x-build` on views alone, while the page also reads the build off its
    // push stream's `hello`, which says the real one. A page that boots
    // under the fake therefore takes the fake from its boot's view, meets
    // the real build a moment later on the stream, and reloads — every boot,
    // five to nine times in four seconds. Production cannot do this (both
    // carry `ctx.buildSha`); here, closing a page in the middle of that loop
    // sometimes never returned, and CI cut the journey off at 30 minutes
    // between *build reload* and *build hand*. So a page the fake has run on
    // is taken off the route first — its next boot then reads one build on
    // both — and closed only once it has gone 2.5 s without a navigation.
    // Parking it on about:blank instead raced the loop: the page's own reload
    // interrupted the goto, and the close hung all the same.
    const quiet = async (p) => {
      await p.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
      let last = Date.now();
      const on = (f) => { if (f === p.mainFrame()) last = Date.now(); };
      p.on('framenavigated', on);
      const t0 = Date.now();
      while (Date.now() - last < 2500 && Date.now() - t0 < 20_000) await p.waitForTimeout(250);
      p.off('framenavigated', on);
    };
    let navs = 0;
    const onNav = (f) => { if (f === page.mainFrame()) navs++; };
    page.on('framenavigated', onNav);
    // a mark the reload would take with it: `navs` says the frame moved and
    // this says the document did, and neither is the other's restatement
    await page.evaluate(() => { window.__i12 = 1; });
    await fakeBuild(page);
    await T(9500);                    // two whole 4s polls and the change
    const held = await page.evaluate(() => {
      const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
      return { mark: window.__i12 || 0, unproposed: !!(d && d.unproposed),
        draft: d ? (d.sites || []).map((s) => s.text).join('¶') : null };
    });
    // …and the real build answering again disarms the pending reload, so the
    // steps below run on the page they have always run on
    await page.unroute(VIEWS);
    await T(4600);
    const disarmed = await page.evaluate(() => window.__i12 || 0);
    page.off('framenavigated', onNav);
    const heldOk = navs === 0 && held.mark === 1 && disarmed === 1 &&
      held.unproposed && held.draft === beforeLeave;
    say('build wait · ' + (heldOk
      ? 'a new x-build under an unproposed draft moved nothing for two polls, and the draft is where it was'
      : 'FAIL: ' + JSON.stringify({ navs, ...held, disarmed, was: beforeLeave })));
    if (!heldOk) stuck.push('the deferred reload under a draft');
    // the other half, on a second page in the same seat: nothing unsent, so
    // the same change reloads it — a page must not run the old surface for ever
    const clean = await (async () => {
      // the walk's own page owns its context (`browser.newPage`), so the
      // second seat is a context of its own carrying the same cookie
      const ctxB = await browser.newContext({ storageState: await page.context().storageState() });
      const p2 = await ctxB.newPage();
      try {
        // **the build a page holds comes from its boot** (Q1438): the boot's
        // own view fetch goes through `noteBuild` like every other answer, so
        // the real build is the page's own from the first answer it gets and
        // the very next poll can move it. The route is installed *before* the
        // load and lets exactly one answer — the boot's — through untouched,
        // so nothing here races the 4s timer.
        //
        // This is the shape the hole used to force: until the fix the boot
        // told `noteBuild` nothing, `HOST.build` was first set by the poll,
        // and a page whose first poll carried a build other than its own
        // bytes' simply adopted it and sat still for ever — a hole in
        // Q1347's `surface-reload`, and pre-fix this half waits out its
        // twenty half-seconds and reports no navigation at all.
        let n = 0;
        p2.on('framenavigated', (f) => { if (f === p2.mainFrame()) n++; });
        await fakeBuild(p2, (seen) => seen >= 1);
        await landOn(p2, page.url());
        await p2.waitForFunction(() => !!window.SESSION, null, { timeout: 30_000 });
        n = 0;                          // the load itself is a navigation
        for (let i = 0; i < 20 && !n; i++) await p2.waitForTimeout(500);
        return n;
      } finally { await quiet(p2); await p2.close(); await ctxB.close(); }
    })();
    say('build reload· ' + (clean > 0
      ? 'a second page with nothing unsent takes the same change within a poll'
      : 'FAIL: a page holding nothing unsent never reloaded on a new x-build'));
    if (!clean) stuck.push('the reload on a clean page');
    /* ---- **…and a value typed into a card that was then closed** (issue
     * #12's last hole, issue #11's F4 half; Ed, 2026-09-17: *as you
     * recommend*). `unsent()` asked `openCardDirty`, which reads the open
     * card alone — and closing a card is not discarding, so a number typed
     * into a settings card and left there while the member looked elsewhere
     * is work that exists nowhere but in `S`. The poll has known that since
     * F4, which leaves such a setting alone until the hand is committed or
     * binned; the reload did not, and threw it away.
     *
     * Driven on a third page in the same seat, so the only unsent thing on it
     * is the closed card: a number bumped in one of the founder's own settled
     * cards, the card closed by its own tab, then the build moved — nothing
     * may navigate. Then the same value **binned**, which is the F4 rule's
     * other end and the trap the predicate must not fall into: a deferral
     * that cannot end is a page that never reloads at all. 🗑️ rather than ✓
     * on purpose — a commit here would move a real setting under the rest of
     * the walk, where the bin changes nothing on the server.
     *
     * ⏱️ is not the card: this walk lays its ✒️ down on its own tab before
     * 🍾 (`beginRowsBeforeStart`), so past the start it draws the composer
     * rather than the founder's field. The three tried below are settings
     * whose pen the founder keeps, and the step names the one it used. */
    const hand = await (async () => {
      const ctxC = await browser.newContext({ storageState: await page.context().storageState() });
      const p3 = await ctxC.newPage();
      const H = onPage(p3, { open: { settleMs: 520 } });
      let faking = false;
      try {
        let n = 0;
        p3.on('framenavigated', (f) => { if (f === p3.mainFrame()) n++; });
        await fakeBuild(p3, () => faking);
        await landOn(p3, page.url());
        await p3.waitForFunction(() => !!window.SESSION, null, { timeout: 30_000 });
        n = 0;
        // **Every box on the card, not one** — through the page's own
        // listeners (`[data-num]` writes `S[key]` on input, and the page
        // listens for both events, `fillFields`' own note). Which box holds
        // the value cannot be read off the card here: a settled card draws
        // the founder's ladder with what stands **blank** (Q1293, so the
        // standing rule is not offered back to them lit), and 👥 draws a box
        // per form of which only one is the form that stands (Q1162). So the
        // step moves them all, one of which is certainly the key hydration
        // writes — and 🗑️ puts every one of them back, `cardKeys()` naming
        // each from the card's own DOM.
        //
        // **And the number has to differ from the one that stands**, which
        // the card cannot be asked: a box drawn blank says nothing about the
        // rule behind it. So the standing values come off the wire and every
        // number they contain is avoided — a typed value that happens to
        // equal what stands is not a hand at all, and is exactly the case
        // F4's *a room that moves to what you typed* clause allows through.
        const slug = new URL(page.url()).pathname.split('/')[2];
        const standing = await p3.evaluate(async (s) => {
          const v = await (await fetch('/api/d/' + s + '/view')).json();
          const out = {};
          for (const row of (v.view && v.view.settings) || []) out[row.setting] = row.value;
          return out;
        }, slug);
        let used = null, moved = null;
        for (const k of ['quorum', 'lapse', 'ending']) {
          if (!(await H.open(k))) continue;
          const avoid = Object.values(standing[k] || {}).filter((x) => typeof x === 'number');
          const r = await p3.evaluate(({ nos, when }) => {
            const out = [];
            for (const f of [...document.querySelectorAll('.setupcard input')]) {
              if (f.offsetParent === null) continue;
              if (f.type !== 'number' && f.type !== 'datetime-local') continue;
              const before = f.value;
              if (f.type === 'number') {
                const lo = +f.min || 0, hi = +f.max || 1e9, st = +f.step || 1;
                let nx = null;
                for (let c = lo; c <= hi && nx === null; c += st) if (!nos.includes(c)) nx = c;
                if (nx === null) continue;
                f.value = String(nx);
              } else f.value = when;              // counted from the run, never written down
              for (const e of ['input', 'change']) f.dispatchEvent(new Event(e, { bubbles: true }));
              if (f.value !== before) out.push((f.dataset.num || f.dataset.txt || '?') + ' ' +
                JSON.stringify(before) + '→' + JSON.stringify(f.value));
            }
            return out;
          }, { nos: avoid, when: dateIn(61) });
          if (r && r.length) { used = k; moved = r; break; }
          await p3.evaluate(() => { const a = document.querySelector('.setupcard .chipcol .achip'); if (a) a.click(); });
          await H.T(420);
        }
        if (!used) return { why: 'no founder-held card on this page took a typed number' };
        await H.T(320);
        // closed by its own tab, which is the one close that needs no dead
        // spot to aim at — and never 🗑️, which is the whole point
        await p3.evaluate(() => { const a = document.querySelector('.setupcard .chipcol .achip'); if (a) a.click(); });
        await H.T(520);
        const shut = await p3.evaluate(() => !document.querySelector('.setupcard'));
        if (!shut) return { why: 'the card would not close on its own tab' };
        faking = true;
        for (let i = 0; i < 18 && !n; i++) await p3.waitForTimeout(500);  // two whole polls
        const stayed = n === 0;
        // …and the bin ends it: the value goes back to the room's own, the
        // page holds nothing unsent, and the pending reload lands
        if (!(await H.open(used))) return { why: 'the card would not reopen to be binned', used, stayed };
        const binned = await p3.evaluate(() => {
          const b = [...document.querySelectorAll('.setupcard .commitrow button')]
            .find((x) => /🗑/.test(x.textContent) || x.querySelector('[data-gl="bin"]'));
          if (!b) return false;
          b.click();
          return true;
        });
        if (!binned) return { why: 'the card offered no 🗑️', used, stayed };
        await H.T(420);
        await p3.evaluate(() => { const a = document.querySelector('.setupcard .chipcol .achip'); if (a) a.click(); });
        for (let i = 0; i < 20 && !n; i++) await p3.waitForTimeout(500);
        return { used, moved, stayed, then: n };
      } finally { await quiet(p3); await p3.close(); await ctxC.close(); }
    })();
    const handOk = !hand.why && hand.stayed && hand.then > 0;
    say('build hand · ' + (handOk
      ? 'a value typed into ' + hand.used + ' and left on a closed card held the reload for two polls, and 🗑️ let it land'
      : 'FAIL: ' + JSON.stringify(hand)));
    if (!handOk) stuck.push('the deferred reload under a closed card’s unsent value');
  }
  /* …and back in: the draft is still on the page, reachable from its own chip,
   * with the text it had. A leave that quietly dropped the draft would pass
   * every assertion above and fail here. */
  const foundAgain = await page.evaluate(() => {
    const t = document.querySelector('#ridetab .achip[data-tab="text"]');
    if (t) t.click();
    return !!t;
  });
  await T(400);
  const reopened = await page.evaluate(() => {
    const chip = document.querySelector('.achip[data-anchor="draft-yours"]');
    if (chip) chip.click();
    return !!chip;
  });
  await T(400);
  const back = await page.evaluate(() => {
    const lane = document.querySelector('.sugg.editcard [data-lane]');
    return { editing: document.getElementById('doc').classList.contains('editing'),
      card: !!document.querySelector('.sugg.editcard'),
      lane: lane ? lane.textContent : null };
  });
  const backOk = foundAgain && reopened && back.editing && back.card && !!back.lane;
  say('draft kept · ' + (backOk ? '📝 again, its chip in the gutter, and the draft is where it was'
    : 'FAIL: ' + JSON.stringify({ foundAgain, reopened, ...back })));
  if (!backOk) stuck.push('the draft did not survive the leave');
  /* ---- the sign control (Q770; issue #173, Ed 2026-10-02): one *Anonymous*
   * switch on the *Your proposal* line under an elective 👤 rung, absent
   * under a fixed one; **off — signed — by default**. Pressing it flips the
   * draft without a render (the lane keeps its caret) and the ✏️ hold's title
   * says what leaves; pressed again it is signed once more, as the rest of
   * this walk expects. */
  const swState = () => page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    // the row's ✏️ carries the hold and its tooltip since Q1382 — the card commits nothing
    const pb = document.querySelector('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen])');
    const lane = document.querySelector('.sugg.editcard [data-lane]');
    const sws = [...document.querySelectorAll('.sugg.editcard .anonsw [data-act="draft-sign"]')];
    return { present: sws.length > 0, base: (document.querySelector('.sugg.editcard .anonsw') || { dataset: {} }).dataset.signbase || null,
      signed: !!(d && d.signed), title: pb ? pb.title : '',
      checked: sws.map((b) => b.getAttribute('aria-checked')),
      role: sws.map((b) => b.getAttribute('role')),
      laneText: lane ? lane.textContent : null };
  });
  const sc = await swState();
  if (ELECTIVE) {
    const shape = sc.present && sc.role.every((r) => r === 'switch') && sc.checked.every((c) => c === 'false') &&
      sc.signed && / — signed — /.test(sc.title);
    say('sign ctl   · ' + (shape ? 'the Anonymous switch under ' + AUTHORSHIP + ' (base ' + sc.base + '), off — signed — by default'
      : 'FAIL: no sign switch, or not signed by default · ' + JSON.stringify(sc)));
    if (!shape) stuck.push('no sign switch');
    const flip = async () => {
      const b = await handle('.sugg.editcard .anonsw [data-act="draft-sign"]', 'anonymous switch');
      if (!b) return null;
      await b.scrollIntoViewIfNeeded();
      await b.click();
      await T(300);
      return swState();
    };
    const anon = shape && await flip();
    const okAnon = anon && !anon.signed && anon.checked.every((c) => c === 'true') && !/ — signed/.test(anon.title) &&
      anon.laneText === sc.laneText;
    say('anonymous  · ' + (okAnon ? 'the switch on makes the draft anonymous, the card patched in place, the lane untouched'
      : 'FAIL: ' + JSON.stringify(anon)));
    if (shape && !okAnon) stuck.push('the switch did not make the draft anonymous');
    const back = okAnon && await flip();
    const okFlip = back && back.signed && / — signed — /.test(back.title) && back.checked.every((c) => c === 'false');
    say('signed     · ' + (okFlip ? 'off again: the draft is signed · title “' + back.title.slice(0, 60) + '…”'
      : 'FAIL: ' + JSON.stringify(back)));
    if (okAnon && !okFlip) stuck.push('the sign choice did not take');
  } else {
    say('sign ctl   · ' + (!sc.present ? 'absent under ' + AUTHORSHIP + ', as a fixed rung offers no choice'
      : 'FAIL: a sign switch under ' + AUTHORSHIP + ' · ' + JSON.stringify(sc)));
    if (sc.present) stuck.push('a sign switch under a fixed rung');
  }
  /* **And now the hold itself** (2026-08-22). This step used to say the
   * gesture could not be exercised here, and the bug it could not see cost
   * two live proposals: the hold released on `pointerleave`, so a render
   * mid-hold — or `.holding`’s own 0.78px shrink under a stationary cursor —
   * cancelled it in silence. What that reasoning got wrong is that the hold
   * does not need an *animation*: it needs a **pointer held down**, which
   * Playwright can do exactly and for as long as it likes. The flight cannot
   * be judged here and is not asserted; the commit can, and now is.
   * A render is forced in the middle on purpose — that is the failing case. */
  // **The hold is the proposal-row's ✏️** (Q1382): the site card carries its 🗑️ and nothing else
  const pb = await handle('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen]):not([disabled])', 'propose ctl');
  if (pb) await pb.scrollIntoViewIfNeeded();
  const bx = pb ? await pb.boundingBox() : null;
  let ok = false;
  if (bx) {
    await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
    /* Under `click` the click is the whole gesture and there is nothing to let
     * go of (backlog 184), but everything this step asserts is the same in both
     * positions: 500ms in the flight is in the air (`holding` true, a
     * `.flypencil` on the page), the forced render happens *under* it, and the
     * commit lands from a button that render destroyed. */
    const proposeGesture = await pageGesture();
    if (proposeGesture === 'click') await page.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2);
    else await page.mouse.down();
    await T(500);
    /* **and the held button does not move** (entry 59). Two things on this page
     * answered to `holding` — the hold's own class and the stranger's sentence,
     * whose `margin: … auto …` rule centred the ✏️ in its own commit row for the
     * length of the hold. Sampled here, *before* the forced render: after it the
     * node under the pointer is a new one, and what this asserts is the held
     * button. Both axes of the box, because the sentence's rule also carried a
     * max-width — a button that keeps its centre and loses its width has moved
     * just as surely. */
    const mid = await page.evaluate(() => {
      const b = document.querySelector('#charter [data-proposalrow] [data-act="row-commit"]:not([data-pen])');
      const r = b && b.getBoundingClientRect();
      return { holding: window.SESSION.holding,
        flying: !!document.querySelector('.flypencil'), edits: window.SESSION.editsHeld,
        cx: r ? r.x + r.width / 2 : null, w: r ? r.width : null };
    });
    // scale(0.97) moves each edge by under a pixel and the centre by none, so
    // 2px is a margin rather than a tolerance for drift; the width is allowed
    // the 3% the transform takes off it
    const movedX = mid.cx === null ? Infinity : Math.abs(mid.cx - (bx.x + bx.width / 2));
    const movedW = mid.w === null ? Infinity : Math.abs(mid.w - bx.width);
    const stillThere = movedX < 2 && movedW < bx.width * 0.05 + 1;
    await page.evaluate(() => window.SESSION && window.SESSION.renderAll());
    await T(3200);
    if (proposeGesture !== 'click') await page.mouse.up();
    await T(900);
    const after = await page.evaluate(() => ({ edits: window.SESSION.editsHeld,
      mine: (window.SESSION.SUGGS || []).filter((x) => x.mine && x.unproposed !== true).length }));
    ok = proposeStatus !== null && proposeStatus < 400 && after.edits < mid.edits
      && stillThere;
    say('propose    · ' + (ok
      ? 'held through a render · propose-text ' + proposeStatus + ' · wallet ' +
        mid.edits + '→' + after.edits + ' · ' + after.mine + ' of mine standing · stayed put'
      : 'FAIL: propose-text ' + proposeStatus + ' · wallet ' + mid.edits + '→' + after.edits +
        ' · held ' + mid.holding + ' · flying ' + mid.flying +
        (stillThere ? '' : ' · moved ' + Math.round(movedX) + 'px while held (width ' +
          Math.round(bx.width) + '→' + Math.round(mid.w) + ')')));
  }
  if (!ok) stuck.push('propose hold');
  // L5 — committed on Propose (the hold above): the proposal's ✏️ entry stands
  // in the rail, pinned (M1). *Answered 🏛️ leaves the rail* is the row's other
  // half and is not driven here: this walk raises no constitutional motion.
  if (ok) {
    await T(600);
    const l5 = await page.evaluate(() => {
      const d = (window.SESSION.SUGGS || []).find((x) => x.mine && x.unproposed !== true);
      if (!d) return { id: null };
      const q = String(d.id).replace(/["\\]/g, '\\$&');
      const li = document.querySelector('#rail li[data-q="' + q + '"]');
      const mk = li && li.querySelector('.qmark .mk');
      return { id: d.id, entry: !!li, mark: mk ? ([...mk.classList].find((c) => c.startsWith('mk-')) || '').slice(3) : null,
        pinned: !!(li && li.classList.contains('pinned')) };
    });
    const l5Ok = l5.entry && l5.mark === 'propose' && l5.pinned;
    say(L('L5') + (l5Ok ? 'the proposal’s ✏️ entry is in the rail and pinned' : 'FAIL: ' + JSON.stringify(l5)));
    if (!l5Ok) stuck.push('L5: the ✏️ entry pinned');
  }

  /* ---- --new-clause: the wire holds a pure insertion at the end ---------- */
  if (ok && NEW_CLAUSE && !EMPTY_TEXT) {
    await T(1200);
    const ins = await page.evaluate(() => {
      const api = location.pathname.replace('/d/', '/api/d/');
      return fetch(api + '/view').then((r) => r.json()).then((v) => {
        const n = v.text === '' ? 0 : String(v.text).split('\n').length;
        const hunks = (v.clauses || []).flatMap((c) => c.candidates).flatMap((c) => c.hunks || []);
        return { n, hunks: hunks.map((h) => [h.start, h.end]) };
      });
    });
    const insOk = ins.hunks.some((h) => h[0] === h[1] && h[0] === ins.n);
    say('insertion  · ' + (insOk ? 'the candidate is a pure insertion at [' + ins.n + ', ' + ins.n + ')'
      : 'FAIL: ' + JSON.stringify(ins)));
    if (!insOk) stuck.push('the insertion hunk');
  }

  /* ---- what left (Q770): the standing `mine` item carries the choice, and
   * the wire names the founder on that clause's candidate exactly when it was
   * signed — the one reveal rule, read at the server, never on the page. */
  if (ok) {
    await T(1200);                                 // the propose's own refresh
    const wire = await page.evaluate(() => {
      const mine = (window.SESSION.SUGGS || []).filter((x) => x.mine && x.unproposed !== true);
      const api = location.pathname.replace('/d/', '/api/d/');
      return fetch(api + '/view').then((r) => r.json()).then((v) => ({
        mine: mine.map((m) => ({ signed: !!m.signed, cap: m.cap })),
        wireMine: (v.mine || []).map((m) => ({ id: m.id, signed: !!m.signed })),
        authors: (v.clauses || []).flatMap((c) => c.candidates).map((c) => (c.author && c.author.name) || null),
        // **the face travels with the name** (K30): one `authorVisible` gate,
        // two fields, so an author the wire names is one it also faces
        faces: (v.clauses || []).flatMap((c) => c.candidates)
          .filter((c) => c.author && c.author.name).map((c) => c.author.picture || null),
      }));
    });
    const named = wire.authors.filter(Boolean);
    const faced = wire.faces.every((p) => p === FOUNDER_FACE);
    const okWire = ELECTIVE
      ? wire.mine.length > 0 && wire.mine.every((m) => m.signed && / · signed$/.test(m.cap)) &&
        wire.wireMine.every((m) => m.signed) && named.length === wire.authors.length &&
        named.length > 0 && faced
      : wire.mine.every((m) => !m.signed) && wire.wireMine.every((m) => !m.signed) && named.length === 0;
    say('named      · ' + (okWire
      ? (ELECTIVE ? 'signed: the mine line says so and the wire names ' + JSON.stringify(named) +
        ', with ' + FOUNDER_FACE.slice(1) + ' on it'
        : 'unsigned under ' + AUTHORSHIP + ': the wire names nobody')
      : 'FAIL: ' + JSON.stringify(wire)));
    if (!okWire) stuck.push('the signed proposal on the wire');

    /* ---- and the face on your own line (K30) ------------------------------
     * The `minecard` is your only reading of a proposal that has left you, so
     * it has to be the *room's* reading of it: signed, so the disc gives way
     * to the founder's own picture. Read by opening the card the page's own
     * way, as the 👤 block below does — a click needs a gutter tab the reader
     * may have scrolled past, and what is under test is the card's contents. */
    if (ELECTIVE) {
      const seen = await page.evaluate(() => {
        const d = (window.SESSION.SUGGS || []).find((x) => x.mine && x.unproposed !== true);
        if (!d) return { found: false };
        try { window.SESSION.toggle(d.id, false); } catch { /* already open */ }
        const q = String(d.id).replace(/["\\]/g, '\\$&');
        const card = document.querySelector('.sugg[data-card="' + q + '"]');
        if (!card) return { found: false, id: d.id };
        const sp = card.querySelector('.speaker');
        return { found: true, id: d.id, revealed: !!(sp && sp.classList.contains('revealed')),
          face: sp ? (sp.querySelector('.spkface .emojiface, .spkface .av') || {}).textContent : null };
      });
      const okFace = seen.found && seen.revealed && seen.face === FOUNDER_FACE.slice(1);
      say('your face  · ' + (okFace
        ? 'the signed line wears ' + seen.face + ' where the sealed disc stands unsigned'
        : 'FAIL: ' + JSON.stringify(seen)));
      if (!okFace) stuck.push('the face on your own signed line');
      await page.evaluate(() => {
        const d = (window.SESSION.SUGGS || []).find((x) => x.mine && x.unproposed !== true);
        if (d) { try { window.SESSION.toggle(d.id, false); } catch { /* already shut */ } }
      });
      await T(600);
    }
  }

  /* ---- 👤 the sealed speaker: somebody else's proposal, read by a member --
   * Promise coverage for 👤 (backlog 83, batch L). What the rung governs is
   * what everybody *else* sees, so the assertion needs a proposer who is not
   * the reader. The founder proposed above, so here the **guest** proposes and
   * the **founder's** page is the reader — the founder as an ordinary member,
   * which §3.5a gives no exception to. Y9 exempts the founder's own ✒️
   * rationale from the seal and is not in play: this block is the guest's.
   *
   * The guest proposes **at the wire**, the way `secondSeatOnAmendment` amends
   * at the wire and for the same reason — what is under test is the *reader's*
   * card, and driving the guest's composer would be a second thing to go wrong
   * in one check. (It is also the only route open: the ⚖️ gate is never served
   * to a member who reloads past 🍾, so their charter withholds every race —
   * a finding of its own, filed, and nothing to do with 👤.)
   *
   * **The assertion is rung-blind, deliberately.** `design/session.js` calls
   * `speakerHtml(c.why)` with no `who` for every live proposal block at every
   * rung — no code path draws a name on a live card, `public` included, though
   * `raceCards` carries the author id under `public` (locked in
   * `packages/server/test/server.test.ts`). So this guards the seal itself and
   * prints the rung standing, so a reader can see which promise it was under. */
  if (guestPage && ok) {
    // **Its own clause, deliberately.** The founder proposed on line 0 above,
    // and a rival on the same lines joins that race — where the founder's
    // served card is the **rival pair**, their own text against the incumbent
    // being the one pair an author is never asked (backlog 253), so that card
    // draws the guest's block beside theirs. On the second line the guest's
    // proposal is a race of its own, and the founder's card for it holds
    // exactly one block: the guest's, which is what this step needs.
    const line = EMPTY_TEXT ? 0 : 1;
    const sent = await guestPage.evaluate((n) => {
      const api = location.pathname.replace('/d/', '/api/d/');
      return fetch(api + '/view').then((r) => r.json()).then((v) => fetch(api + '/cmd', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        // `was` states the wording this hunk replaces, which the door requires
        // of every client (Q1463 (1)) — read off the very view just fetched
        body: JSON.stringify({ cmd: 'propose-text', args: { baseVersion: v.textVersion,
          hunks: [{ start: n, end: n + 1, lines: ['Every member may bring two guests.'],
            was: [String(v.text || '').split('\n')[n]] }],
          why: 'Sundays are the point' } }),
      })).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) }));
    }, line);
    if (sent && sent.error) {
      say('their draft· FAIL: the member could not propose · ' + JSON.stringify(sent.error));
      stuck.push('the second seat’s proposal');
    } else {
      // **The poll does not land under an open card** (`remoteCS`), and the
      // propose step leaves the founder's own editing card open — so the card
      // is closed *first* and the poll waited for afterwards, or the reader's
      // `SUGGS` still holds the field as it stood before the guest proposed.
      await closeCard();
      await T(5600);                               // one poll in the founder's seat
      say('their draft· the member proposes at the wire · ' +
        JSON.stringify(sent.result || sent).slice(0, 60));
      // Every card in the column, until the one carrying the guest's own
      // rationale. `toggle` is the page's own opener and the one `card-audit`
      // drives; a click needs a live gutter tab, which the reader may have
      // scrolled past, and what is under test is the card's contents.
      const ids = await page.evaluate(() => (window.SESSION.SUGGS || []).map((x) => x.id));
      let seen = { ids, theirs: false };
      const all = [];
      for (const id of ids) {
        await page.evaluate((k) => { try { window.SESSION.toggle(k, false); } catch { /* already open, or already shut */ } }, id);
        await T(900);
        const r = await page.evaluate(([k, name]) => {
          const q = String(k).replace(/["\\]/g, '\\$&');
          const card = document.querySelector('.sugg[data-card="' + q + '"]');
          if (!card) return { id: k, card: false };
          // what the card is, in one line, so a failure names the card it read
          const said = card.textContent.replace(/\s+/g, ' ').trim().slice(0, 90);
          // **Every** speaker in the card, not one of them: the rung is a
          // promise about the whole card, and reading one block would let a
          // named one hide behind an unnamed incumbent.
          const sps = [...card.querySelectorAll('.speaker')];
          const rung = (document.querySelector('.cpara[data-para="authorship"]') || {}).textContent;
          return { id: k, card: true, said, speakers: sps.length,
            revealed: sps.some((s) => s.classList.contains('revealed')),
            // a byline naming somebody: since #173 a sealed comment's byline
            // is the drawn disc and *Anonymous*, which names nobody
            who: sps.some((s) => { const w = s.querySelector('.who');
              return !!w && w.textContent.trim() !== window.COPY.grammar.speaker.anonymous; }),
            face: sps.some((s) => !!s.querySelector('.av, .emojiface')),
            named: sps.some((s) => s.textContent.includes(name)),
            // the guest's rationale is visible at every rung (§3.5a), and
            // finding it is what says this block is theirs, not the incumbent's
            theirs: sps.some((s) => s.textContent.includes('Sundays are the point')),
            rung: (rung || '').replace(/\s+/g, ' ').trim().slice(0, 80) };
        }, [id, GUEST_NAME]);
        await page.evaluate((k) => { try { window.SESSION.toggle(k, false); } catch { /* already open, or already shut */ } }, id);
        all.push(r);
        if (r && r.theirs) { seen = r; break; }
      }
      if (!seen.theirs) seen = { ids, all };
      const blank = seen.card && seen.theirs &&
        !seen.revealed && !seen.who && !seen.face && !seen.named;
      say('speaker    · ' + (blank
        ? 'blank on the reader’s page — the guest’s reason is there, their name is not' +
          ' (' + seen.speakers + ' speakers, none revealed) · rung: “' + seen.rung + '”'
        : 'FAIL: ' + JSON.stringify(seen)));
      if (!blank) stuck.push('the sealed speaker on somebody else’s proposal');
      await closeCard();
    }
  }

  await proposeEditOverRun();

  /* ---- races wait behind the ⚖️ OK (Q1328) --------------------------------
   * Ed, 2026-09-11: *I shouldn't be served a task until I can do its main
   * action, so until I accept ⚖️ I shouldn't be given races.* Two races stand
   * by now — the founder's on line 0 and the guest's on line 1 — and the guest
   * has never acknowledged ⚖️ (their OK is remembered per seat and per
   * browser, and this context has never given one). So their rail must hold
   * no race entry and their gutter no tab for one, whatever the race's state;
   * their own proposal is a *yours* line and stands in either state. Then the
   * OK is pressed on the ⚖️ card and the founder's race must arrive — the
   * capability is part of the charter column's data key, so the acknowledgment
   * re-keys and hands the full set back (`withheld`, session.js; SURFACE C9).
   * Read off the DOM and off `SESSION.SUGGS` both: the rail is what the
   * member sees, the array is what every other column draws from. */
  if (guestPage && ok) {
    // **A setting motion waits behind the same OK** (Q1344, Ed 2026-09-11 on
    // the moon room: *seeing proposals before I've accepted any powers*). The
    // founder moves ⏱️ — ordinary, so its main action is a judgment — and
    // the guest's rail must not hold ⏱️'s entry until the ⚖️ OK, then must.
    {
      const slug = new URL(page.url()).pathname.replace(/^\/d\//, '');
      const jar = (await page.context().cookies(BASE)).map((c) => c.name + '=' + c.value).join('; ');
      const moved = await fetch(BASE + '/api/d/' + slug + '/cmd', { method: 'POST',
        headers: { 'content-type': 'application/json', cookie: jar },
        body: JSON.stringify({ cmd: 'open-motion', args: { payload: { kind: 'set', setting: 'rate',
          value: { grant: 3, cap: 9, dripMinutes: 300 } }, why: 'a slower drip for a smaller room' } }) })
        .then((r) => r.json()).catch((e) => ({ error: String(e && e.message) }));
      if (moved && moved.error) {
        say('⏱️ motion  · FAIL: could not put the ordinary motion · ' + JSON.stringify(moved.error));
        stuck.push('the ⏱️ motion (Q1344)');
      }
      await T(4600);                                 // the guest's poll takes the motion
    }
    // **💡 and ⚖️ wait for 🏛️'s OK** (Q1540, Ed 2026-09-24: *until you've
    // accepted 🏛️, you're not shown ✏️ or ⚖️*): before it the member's rail
    // holds neither, after it both
    {
      const before = await guestPage.evaluate(() => ['canpropose', 'canjudge']
        .filter((k) => document.querySelector('#rail [data-card="' + k + '"]')));
      const pressed = await guestPage.evaluate(async () => {
        const b = document.querySelector('#rail [data-card="grant-voice"]');
        if (!b) return 'no 🏛️ entry';
        b.click();
        await new Promise((r) => setTimeout(r, 900));
        const ok = document.querySelector('.setupcard[data-setupcard="grant-voice"] [data-ok]');
        if (!ok) return 'no Accept 🏛️';
        ok.click();
        return null;
      });
      await T(1500);
      const after = await guestPage.evaluate(() => ['canpropose', 'canjudge']
        .filter((k) => document.querySelector('#rail [data-card="' + k + '"]')));
      const gated = !pressed && before.length === 0 && after.length === 2;
      say('🏛️ first   · ' + (gated ? 'neither 💡 nor ⚖️ is served before 🏛️ is activated, both after'
        : 'FAIL: ' + (pressed || 'before ' + JSON.stringify(before) + ' · after ' + JSON.stringify(after))));
      if (!gated) stuck.push('💡 ⚖️ before 🏛️ (Q1540)');
    }
    const railOf = () => guestPage.evaluate(() => ({
      rail: [...document.querySelectorAll('#rail li')].map((li) => li.dataset.q ||
        ((li.querySelector('[data-card]') || { dataset: {} }).dataset.card) || '?'),
      motion: !!document.querySelector('#rail [data-q^="mo:"], #rail [data-card^="mo:"]'),
      suggs: (window.SESSION.SUGGS || []).map((g) => g.kind + ':' + g.state + (g.mine ? ':mine' : '')),
      tabs: document.querySelectorAll('#charter .achip').length,
      // **the two populations of tab** (Q1413, Ed 2026-09-17): a live tab is a
      // control and carries `data-anchor`; a **greyed** one stands for a
      // question this member may not act on yet, drawn so the document does
      // not read as empty behind their OKs — and it is not a control at all
      live: document.querySelectorAll('#charter .achip[data-anchor]').length,
      held: document.querySelectorAll('#charter .achip.held').length,
      judgeServed: !!document.querySelector('#rail [data-card="canjudge"]'),
    }));
    // a race's rail id is the race's (`r:<candidate>`), a sealed record's `rec:`;
    // a park is `park:` and the member's own proposal `mine:` — neither is a race entry
    const isRace = (q) => /^(r:|rec:)/.test(q);
    const g0 = await railOf();
    const none = !g0.rail.some(isRace) && !g0.motion && g0.suggs.every((s) => /^(park|draft|crown):/.test(s)) &&
      g0.held > 0;
    say('⚖️ waits   · ' + (none
      ? 'before the OK the member’s rail holds no race and no ⏱️ motion, and the ' + g0.held +
        ' question' + (g0.held === 1 ? '' : 's') +
        ' held back stands greyed in the gutter (Q1413) · rail ' + JSON.stringify(g0.rail) +
        ' · suggs ' + JSON.stringify(g0.suggs) + ' · tabs ' + g0.tabs
      : 'FAIL: ' + (g0.held ? 'a race is served before ⚖️ is acknowledged'
        : 'no greyed tab stands for the races held back (Q1413)') + ' · rail ' + JSON.stringify(g0.rail) +
        ' · suggs ' + JSON.stringify(g0.suggs) + ' · held ' + g0.held));
    if (!none) stuck.push('a race served before the ⚖️ OK (Q1328)');
    // **A gate's entry is its name and its mark** (Q1374, Ed 2026-09-15:
    // *queue cards had body text*). The founder never meets 💡 ⚖️ as cards
    // (a gate never withholds from the seat that set it), so the member's
    // rail after 🍾 is the one place their entries stand: no *Open* beneath
    // 💡, no *Waiting on the constitution* beneath ⚖️.
    const gateSubs = await guestPage.evaluate(() => ['canpropose', 'canjudge'].map((k) => {
      const li = document.querySelector('#rail [data-card="' + k + '"]');
      return [k, li ? [...li.querySelectorAll('.qwhy, .qv')].map((e) => e.textContent.trim()) : null];
    }));
    const gateSubsOk = gateSubs.every(([, subs]) => subs && subs.length === 0);
    say('gate entry · ' + (gateSubsOk ? '💡 and ⚖️ stand as their names alone, no subtitle'
      : 'FAIL: a gate entry carries a subtitle · ' + JSON.stringify(gateSubs)));
    if (!gateSubsOk) stuck.push('a gate entry carries a subtitle (Q1374)');
    // **…and each wears *yours* and sparkles until accepted** (Q1501): the
    // member's 💡 and ⚖️ are the two grants no founder meets as cards
    const gateLook = await guestPage.evaluate(() => ['canpropose', 'canjudge'].map((k) => {
      const li = document.querySelector('#rail li[data-q="' + k + '"]');
      const b = li && li.querySelector('button');
      return [k, !!b && /lc-yours/.test(b.getAttribute('style') || ''), !!(li && li.querySelector('.sparkle'))];
    }));
    const gateLookOk = gateLook.every(([, hue, sp]) => hue && sp);
    say('gate hue   · ' + (gateLookOk ? '💡 and ⚖️ wait in the yours hue, sparkling, until accepted'
      : 'FAIL: ' + JSON.stringify(gateLook)));
    if (!gateLookOk) stuck.push('💡 ⚖️ unaccepted: the yours hue and the sparkle (Q1501)');
    if (!g0.judgeServed) {
      say('⚖️ OK      · FAIL: ⚖️ is not served to the member, so its OK cannot be walked · rail ' + JSON.stringify(g0.rail));
      stuck.push('⚖️ is not served to the member (Q1328)');
    } else {
      await guestPage.evaluate(() => document.querySelector('#rail [data-card="canjudge"]').click());
      await guestPage.waitForTimeout(500);
      const judgeWord = await guestPage.evaluate(() => {
        const b = document.querySelector('.setupcard [data-ok]');
        return b ? window.CARDS.glyphTextOf(b).replace(/\s+/g, ' ').trim() : null;
      });
      say('⚖️ accept  · ' + (judgeWord === 'Accept ⚖️' ? 'the member’s ⚖️ commits with “Accept ⚖️” (Q1501)' : 'FAIL: ' + JSON.stringify(judgeWord)));
      if (judgeWord !== 'Accept ⚖️') stuck.push('the member’s ⚖️ commit word (Q1501)');
      const pressed = await guestPage.evaluate(() => {
        const b = document.querySelector('.setupcard [data-ok]');
        if (!b || b.disabled) return false;
        b.scrollIntoView({ block: 'center' });
        b.click();
        return true;
      });
      await T(2500);                             // the OK's own round trip and refresh
      const g1 = await railOf();
      // **the grey turns live** (Q1413): the tab count no longer grows — the
      // questions were already drawn in the gutter — so what the OK changes is
      // *which kind* of tab stands there: every greyed one becomes a control
      const arrived = pressed && g1.rail.some(isRace) && g1.motion &&
        g1.live > g0.live && g1.held === 0 &&
        g1.suggs.some((s) => !/^(park|draft|crown):/.test(s));
      say('⚖️ OK      · ' + (arrived
        ? 'the OK lands and the races arrive, the ⏱️ motion with them; every greyed tab becomes a control (' +
          g0.live + '→' + g1.live + ' live, ' + g0.held + '→' + g1.held + ' greyed) · rail ' + JSON.stringify(g1.rail) +
          ' · suggs ' + JSON.stringify(g1.suggs)
        : 'FAIL: pressed ' + pressed + ' · rail ' + JSON.stringify(g1.rail) +
          ' · suggs ' + JSON.stringify(g1.suggs) + ' · live ' + g0.live + '→' + g1.live +
          ' · greyed ' + g0.held + '→' + g1.held));
      if (!arrived) stuck.push('the races did not arrive on the ⚖️ OK (Q1328)');
    }
  }

  /* ---- a refusal prints (Q1330) ---------------------------------------------
   * Ed, 2026-09-11: *refusals should print an error on screen with a debug
   * message*. The member sends the moon room's own refusal through the page's
   * wire — an `answer` on 🌍, which the founder holds and which is collecting
   * nothing — with a card open, so both channels are exercised: the sentence
   * under the card that was open when the command left (Y25's mechanism,
   * *That was refused: …*) and the stagehand's line at the foot of the
   * window carrying the command, its arguments, the document and the seat.
   * A click on the line dismisses it. The wire's 400 is expected here and is
   * not a walk failure: the listener above counts it off. */
  if (guestPage && ok) {
    await guestPage.evaluate(() => { const t = document.querySelector('#rail [data-card="canpropose"]'); if (t) t.click(); });
    await guestPage.waitForTimeout(500);
    expectRefused.push(/"cmd":"answer".*"setting":"chamber"/);
    let sent = null;
    try {
      sent = await guestPage.evaluate(() => window.__cmd('answer', { setting: 'chamber', value: { rung: 'link' } }));
      await guestPage.waitForTimeout(400);
    } finally { expectRefused.length = 0; }
    const shown = await guestPage.evaluate(() => {
      const line = document.getElementById('errline');
      const onCard = document.querySelector('.setupcard .why.refusal');
      return { line: line ? line.textContent.replace(/\s+/g, ' ').trim() : null,
        card: onCard ? onCard.textContent.trim() : null,
        open: document.querySelector('.setupcard') ? document.querySelector('.setupcard').dataset.setupcard : null };
    });
    const refusedOk = !!(sent && sent.error) && !!shown.line &&
      shown.line.includes(String(sent.error).replace(/\s*\(§[^)]*\)\s*$/, '').replace(/\.$/, '')) &&
      /answer \{"setting":"chamber"/.test(shown.line) && /seat /.test(shown.line) &&
      !!shown.card && /That was refused/.test(shown.card);
    say('refusal    · ' + (refusedOk
      ? 'printed under the card “' + shown.card + '” and at the foot “' + shown.line.slice(0, 120) + '…”'
      : 'FAIL: ' + JSON.stringify({ sent, shown })));
    if (!refusedOk) stuck.push('a refusal did not print (Q1330)');
    // the line goes on a click; the card's sentence retires on the next keystroke there (Y25)
    await guestPage.evaluate(() => { const l = document.getElementById('errline'); if (l) l.click(); });
    const gone = await guestPage.evaluate(() => !document.getElementById('errline'));
    say('dismissed  · ' + (gone ? 'the foot line goes on a click' : 'FAIL: the foot line stayed'));
    if (!gone) stuck.push('the refusal line did not dismiss (Q1330)');
    await guestPage.evaluate(() => { const a = document.querySelector('.setupcard .chipcol .achip'); if (a) a.click(); });
    await guestPage.waitForTimeout(400);
  }

  /* ---- the page reports its own errors (plan stage 5b) ----------------------
   * A refusal has been written down on the host since Q1330; an error the
   * page *threw* was written down nowhere at all, and the only two this
   * project ever caught were found by hand — Q1281's swallowed boot error,
   * months later, and the `?debug=1` strip's, on a phone Ed was holding.
   * So the guest's page throws one on purpose and the walk reads it back off
   * the host through the dev route: `kind: 'page'`, the seat the cookie
   * stands for and not the body's word, and the page's path **without its
   * query**, a magic link's token travelling in one. The throw is expected
   * here and is not a walk failure — `expectThrown` counts it off, for this
   * step only. */
  if (guestPage && ok) {
    const PROBE = 'journey page error probe';
    const REJECT = 'journey page rejection probe';
    expectThrown.push(new RegExp(PROBE), new RegExp(REJECT));
    let tail = null;
    try {
      // from a script of the page's own rather than the walk's `evaluate`
      // handle, so both handlers meet an ordinary page error. (`source` is
      // empty for an inline script whatever it is appended to — the field's
      // own parsing, capping and origin-stripping are `errors.test.ts`'s.)
      await guestPage.evaluate(([m, j]) => {
        const s = document.createElement('script');
        s.textContent = 'setTimeout(function () { throw new Error(' + JSON.stringify(m) + '); }, 0);' +
          'setTimeout(function () { Promise.reject(new Error(' + JSON.stringify(j) + ')); }, 0);';
        document.head.appendChild(s);
      }, [PROBE, REJECT]);
      await guestPage.waitForTimeout(1200);
      tail = await (await fetch(BASE + '/api/dev/errors')).json();
    } catch (e) { tail = { errors: [], fetchFailed: String(e) }; }
    finally { expectThrown.length = 0; }
    const here = new URL(guestPage.url()).pathname.replace(/^\/d\//, '');
    const rows = (tail && tail.errors) || [];
    const row = rows.find((r) => r.kind === 'page' && String(r.reason).includes(PROBE));
    const rej = rows.find((r) => r.kind === 'page' && String(r.reason).includes(REJECT));
    const pageOk = !!row && !!rej && typeof row.seat === 'string' && row.seat.length > 0 &&
      String(row.path).startsWith('/d/') && !String(row.path).includes('?') &&
      row.slug === here && !('args' in row) && !('cmd' in row) &&
      typeof row.line === 'number' && /^rejection: /.test(String(rej.reason));
    say('page error · ' + (pageOk
      ? 'a throw and a rejection reported and read back off the host · seat ' + row.seat +
        ' · path ' + row.path + ' · line ' + row.line + ' · ' + (row.source || 'no source')
      : 'FAIL: ' + JSON.stringify({ row, rej, some: rows.slice(0, 3), fetchFailed: tail && tail.fetchFailed })));
    if (!pageOk) stuck.push('the page did not report its own uncaught error (stage 5b)');
  }

  /* ---- one pair, one tab, one entry (Q1367; the deck of Q1200 and the
   * ledger of Q1201 before it) --------------------------------------------
   * The guest proposes a **second** wording on the same clause as their
   * first, so the founder's race holds two incumbent pairs and the rival
   * pair — and each is its own rail entry and its own tab, its teaser its
   * own pair's case, opening that pair alone: no ledger beneath, no next
   * press. Judging one turns *that* entry ⏳ and leaves the others lit;
   * once every pair is judged the race is three ⏳ entries. Before Q1200 the
   * page kept the first served card and filed the race on any standing
   * vote, so a member got one comparison per race for its life; under the
   * deck one entry re-lit with the next pair and the judged pairs were a
   * ledger beneath the card, which Ed's screenshots of 2026-09-15 retired.
   *
   * Then the revision: a **reload** empties the page's provisional maps, so
   * what a judged pair's tab opens is the view's own `myJudgments` — that
   * pair with the verdict given pre-selected and ✓ pressed; choosing the
   * other lane and ✓ sends the revision on the same pair, and a second
   * reload shows the new verdict pre-selected, off the wire alone.
   *
   * Everything is read off the DOM — the entries' marks, tooltips and
   * `.qwhy` teasers, the card's blocks and radios — never off `S`; the race
   * id comes from the wire, which is the one name the rail and the view
   * share, and a pair's entry is keyed `<race>#<a>:<b>`. */
  if (guestPage && ok) {
    const line = EMPTY_TEXT ? 0 : 1;
    const WHY1 = 'Sundays are the point', WHY2 = 'One is plenty';
    // **The floor goes above the room first.** Under this walk's founding
    // the floor is one (quorum 1 of 2), and an author's
    // derived preference is a mover (§8.2) — so the first judgment anywhere
    // sweeps the *other* challenger in at p ≈ 0.83, and the deck is gone
    // with the race (two runs of this step sealed it exactly so). The founder
    // still holds ✒️ on 👥 here, so a count of three — above E — holds every
    // race at the floor for the rest of the walk, which is this step. Sent
    // from Node with the page's own cookie, so a refusal is printed here
    // rather than counted as the page's.
    const slug = new URL(page.url()).pathname.replace(/^\/d\//, '');
    const jar = (await page.context().cookies(BASE)).map((c) => c.name + '=' + c.value).join('; ');
    const floored = await fetch(BASE + '/api/d/' + slug + '/cmd', { method: 'POST',
      headers: { 'content-type': 'application/json', cookie: jar },
      body: JSON.stringify({ cmd: 'set-setting', args: { setting: 'quorum', value: { form: 'share', n: 50 } } }) })
      .then((r) => r.json()).catch((e) => ({ error: String(e && e.message) }));
    if (floored && floored.error) {
      say('deck       · FAIL: could not set the floor above one voice · ' + JSON.stringify(floored.error));
      stuck.push('the deck’s floor');
    }
    // **And a third seat, since Q1439** (R-126). The count above used to be
    // *above the room* and hold every race at the floor; a quorum is read
    // against the group now, so a number out of reach is no help — and since
    // Q1490 (R-139) it is worse than none, a count at or above the group
    // being unanimity, which closes a candidate the moment anybody prefers
    // the current text (§4.4). **A share of 50 is the number**: ⌈G/2⌉ is
    // exactly what the old cap produced at every size this walk reaches, it
    // sits above the author's own lone approval, and the race stands to be
    // judged rather than carried or closed out from under the step. cy is
    // invited already; the login door seats them, which is what the askable
    // section below does a few steps later anyway.
    const cySeat = await fetch(BASE + '/api/d/' + slug + '/login', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: GUEST2 }) })
      .then((r) => r.json()).catch(() => null);
    const cySeatLink = (cySeat && cySeat.devLink) || await invitationLink(GUEST2);
    if (!cySeatLink) {
      say('deck seat  · FAIL: no way in for ' + GUEST2 + ' — the floor cannot be held at two');
      stuck.push('the deck’s third seat');
    } else {
      const ctxDeck = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
      const deckPage = await ctxDeck.newPage();
      deckPage.on('pageerror', (e) => errors.push('[cy] ' + String(e)));
      await landOn(deckPage, cySeatLink);
      for (let i = 0; i < 40 && !deckPage.url().includes('/d/'); i++) await deckPage.waitForTimeout(500);
      await deckPage.waitForTimeout(2600);
      say('deck seat  · ' + (deckPage.url().includes('/d/')
        ? 'a third seat is here, so a share of 50 is above one voice and below the room, and holds the race'
        : 'FAIL: the third seat never landed'));
    }
    await T(4600);                                   // the founder's poll takes the new floor
    const sent2 = await guestPage.evaluate(([n, why]) => {
      const api = location.pathname.replace('/d/', '/api/d/');
      return fetch(api + '/view').then((r) => r.json()).then((v) => fetch(api + '/cmd', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cmd: 'propose-text', args: { baseVersion: v.textVersion,
          hunks: [{ start: n, end: n + 1, lines: ['Every member may bring one guest, on Sundays.'],
            was: [String(v.text || '').split('\n')[n]] }],
          why } }),
      })).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) }));
    }, [line, WHY2]);
    if (sent2 && sent2.error) {
      say('deck       · FAIL: the member could not propose a second wording · ' + JSON.stringify(sent2.error));
      stuck.push('the second seat’s second proposal');
    } else {
      await closeCard();
      await T(5600);                               // one poll in the founder's seat
      const raceId = await page.evaluate((n) => {
        const api = location.pathname.replace('/d/', '/api/d/');
        return fetch(api + '/view').then((r) => r.json()).then((v) =>
          ((v.clauses || []).find((c) => (c.contested || []).some((sp) => sp.start === n)) || {}).id || null);
      }, line);
      // the race's entries as the founder sees them: one per pair (Q1367),
      // each its id, mark, tooltip and teasers
      const entries = (id = raceId) => page.evaluate((id) => {
        const q = String(id).replace(/["\\]/g, '\\$&');
        return [...document.querySelectorAll('#rail li[data-q="' + q + '"], #rail li[data-q^="' + q + '#"]')].map((li) => {
          const b = li.querySelector('button');
          const mk = li.querySelector('.qmark .mk');
          return { id: li.dataset.q, mark: mk ? ([...mk.classList].find((c) => c.startsWith('mk-')) || '').slice(3) : '',
            cap: b ? b.title : '', teasers: [...li.querySelectorAll('.qwhy')].map((e) => e.textContent.trim()),
            // the queue card stack's depth (Q1462): how many rivals are still
            // to come on this race, capped at five, 0 where there is no pile
            pile: +(li.dataset.pile || 0),
            // **the abstention clock on the entry** (Q1460 (e)): the figures
            // as drawn, or null where the entry carries none — a live pair
            // inside 💤's last day wears one, a pair this seat has answered
            // does not. The button's own box goes with it, so a clock that
            // pushed the entry about would be read here too.
            abs: ((n) => (n ? (n.querySelector('.abst') || n).textContent.trim() : null))(li.querySelector('.absnote')),
            box: ((r) => (r ? [Math.round(r.width), Math.round(r.height)] : null))(
              b ? b.getBoundingClientRect() : null) };
        });
      }, id);
      // the race's one lit entry, as the older steps read it: by the race id,
      // the pair's entry that still asks — else the last ⏳ — with `n` the
      // count of the race's entries
      const entry = async (id = raceId) => {
        const es = await entries(id);
        const e = es.find((x) => x.mark === 'needs' || x.mark === 'urgent') || es[es.length - 1] || null;
        return e ? { ...e, n: es.length } : { n: 0, mark: '', cap: '', teasers: [] };
      };
      // open one entry from the rail — the page's own route in — and read
      // the card: its kind, the reasons on its blocks, the radios. By a
      // pair's own id, or by the race id — the pair's entry that still asks
      const openEntry = async (id) => {
        await page.evaluate((id) => {
          const q = String(id).replace(/["\\]/g, '\\$&');
          const lis = [...document.querySelectorAll('#rail li[data-q="' + q + '"], #rail li[data-q^="' + q + '#"]')];
          const lit = lis.find((li) => li.querySelector('.qmark .mk-needs, .qmark .mk-urgent')) || lis[0];
          const b = lit && lit.querySelector('button');
          if (b) b.click();
        }, id);
        await T(1400);
        return page.evaluate((id) => {
          const q = String(id).replace(/["\\]/g, '\\$&');
          const card = document.querySelector('.sugg[data-card="' + q + '"], .sugg[data-card^="' + q + '#"]');
          if (!card) return { card: false };
          return { card: true, cls: card.className,
            whys: [...card.querySelectorAll('.field .propblock .speaker .said, .gblocks .propblock .speaker .said')].map((e) => e.textContent.trim()),
            keepLane: !!card.querySelector('.clausehead [data-v="keep"]'),
            // a decision card's lanes are `role="radio"` since Q1395 (a), so
            // what is chosen reads `aria-checked`; anything else wearing
            // `data-v` is still a button and still says `aria-pressed`
            pressed: [...card.querySelectorAll('[data-v][aria-pressed="true"], [data-v][aria-checked="true"]')].map((b) => b.dataset.v),
            cast: (card.querySelector('[data-act="submit"]') || {}).getAttribute
              ? card.querySelector('[data-act="submit"]').getAttribute('aria-pressed') : null,
            ledger: card.querySelectorAll('.ledger, .ledgerpair').length,
            // **💤's countdown on the Indifferent row** (Q1460): the hh:mm as
            // drawn, or null where the row carries none — an unjudged pair
            // this seat is awaited on wears one, a pair it has answered does not
            abstain: ((n) => (n ? n.querySelector('.abst').textContent : null))(
              card.querySelector('.vinblock .absnote')),
            // a template printing a field nobody set (Q1385, Ed's screenshot
            // of 2026-09-11: the word *undefined* under a proposed block on a
            // live race card): the stretch of card text around the word, or null
            bare: ((t) => { const m = /\b(undefined|NaN)\b/.exec(t); return m ? t.slice(Math.max(0, m.index - 40), m.index + 30) : null; })(card.textContent.replace(/\s+/g, ' ')) };
        }, id);
      };
      const VERDICTS = ['approve', 'keep', 'a', 'b', 'indifferent'];
      const judge = async (id0, v0) => {
        const [id, v] = VERDICTS.includes(id0) ? [v0, id0] : [id0, v0];
        const okJ = await page.evaluate(([id, val]) => {
          const q = String(id).replace(/["\\]/g, '\\$&');
          const card = document.querySelector('.sugg[data-card="' + q + '"], .sugg[data-card^="' + q + '#"]');
          const lane = card && card.querySelector('[data-v="' + val + '"]');
          if (!lane) return false;
          lane.click();
          const s = card.querySelector('[data-act="submit"]');
          if (!s || s.disabled) return false;
          s.click();
          return true;
        }, [id, v]);
        await T(2400);                             // the receipt, the command, its refresh
        return okJ;
      };
      const lit = (e) => !!e && (e.mark === 'needs' || e.mark === 'urgent');
      const isNeeds = lit;
      const quickOf = (es, why) => es.find((e) => e.teasers.length === 1 && e.teasers[0] === why);
      const rivalOf = (es) => es.find((e) => e.teasers.length === 2);
      const byId = (es, id) => es.find((e) => e.id === id);
      if (!raceId) {
        say('pairs      · FAIL: no race on line ' + line + ' in the wire');
        stuck.push('the race');
      } else {
        // 1 — a lit entry per dealt pair, each its own pair's case. The router
        // deals one pair per race at a time (the hand is ten cards over the
        // hot set), so the ordinary case is one lit entry here and the next
        // pair's entry arriving as its own once this one is judged
        const e1 = await entries();
        const q1 = quickOf(e1, WHY1) || quickOf(e1, WHY2);
        const ok1 = lit(q1) && e1.every((e) => e.id.startsWith(raceId + '#')) && e1.every(lit);
        say('pairs 1    · ' + (ok1 ? e1.length + ' lit ' + (e1.length === 1 ? 'entry' : 'entries') + ', one per dealt pair, its own case: “' + q1.teasers[0] + '”' +
          (quickOf(e1, WHY1) && quickOf(e1, WHY2) ? ' and “' + (q1.teasers[0] === WHY1 ? WHY2 : WHY1) + '”' : '') +
          (rivalOf(e1) ? ' · and the rival pair, two teasers' : '')
          : 'FAIL: ' + JSON.stringify(e1)));
        if (!ok1) stuck.push('the entries before any judgment');
        // **The queue card stack** (Q1462, Ed 2026-09-18). Two challengers
        // stand on this clause and the router deals them one pair at a time,
        // so what is not dealt is beneath: lit incumbent pairs plus the pile
        // on the front one must come to two, however the hand fell. Where
        // both pairs are dealt at once there is genuinely nothing hidden and
        // the pile is rightly absent — the branch is named in the line, since
        // a step that cannot say which case it ran is a step that can go
        // quietly green (the gap-keys lesson). A rival-against-rival pair
        // asks something else and never wears one.
        const stand1 = e1.filter((e) => e.teasers.length === 1);
        const deep1 = Math.max(0, ...stand1.map((e) => e.pile));
        const okP1 = ok1 && stand1.length + deep1 === 2 &&
          stand1.filter((e) => e.pile > 0).length <= 1 && (rivalOf(e1) || { pile: 0 }).pile === 0;
        say('pile 1     · ' + (okP1
          ? (deep1 ? 'one pair dealt, the other beneath it — the entry wears ' + deep1 + ' edge'
            : 'both pairs dealt as their own entries, nothing beneath — no pile, and none on the rival pair')
          : 'FAIL: ' + JSON.stringify(e1.map((e) => [e.id, e.teasers.length, e.pile]))));
        if (!okP1) stuck.push('the queue card stack before any judgment (Q1462)');
        if (ok1) {
          const first = q1.teasers[0], other = first === WHY1 ? WHY2 : WHY1;
          // 2 — open the first pair's own entry: a quick card, that pair alone,
          // nothing of any other pair on it
          const c1 = await openEntry(q1.id);
          const ok2 = c1.card && /quick-open/.test(c1.cls) && c1.keepLane && c1.whys.length === 1 && c1.whys[0] === first && c1.ledger === 0;
          say('pairs 2    · ' + (ok2 ? 'its card is that pair, quick, its reason “' + first + '”, no ledger' : 'FAIL: ' + JSON.stringify(c1)));
          if (!ok2) stuck.push('the first pair’s card');
          // **Q1460 — 💤's countdown, on a pair still asking you.** This
          // founding sets 💤 to twenty minutes (`lapseSet`), and the proposal
          // was made moments ago, so the row reads 00:20 or 00:19 and never
          // 00:00. Under `--delegate-all` nothing sets 💤 and there is no
          // clock to draw, which is the *never* case and not a failure.
          if (lapseSet) {
            const okA = ok2 && /^00:(19|20)$/.test(c1.abstain || '');
            say('abstain 1  · ' + (okA ? 'the Indifferent row carries its own countdown, ' + c1.abstain + ' of 💤’s twenty minutes'
              : 'FAIL: ' + JSON.stringify(c1.abstain)));
            if (!okA) stuck.push('the abstention countdown on an unjudged pair (Q1460)');
            // **Q1460 (e) — and the rail entry carries the same figures**,
            // twenty minutes being well inside the last day (Ed, 2026-09-19:
            // *the rail should only show the clock when it's less than 24
            // hrs*). Read off the entries as they stood before the card was
            // opened, so it is the rail's own line and not the card's; the
            // entry's box is read with it, because a clock that pushed the
            // entry about would be a rail that moves when a minute passes.
            const eAbs = e1.filter((x) => x.abs !== null);
            const okR = eAbs.length === e1.length && e1.every((x) => /^00:(19|20)$/.test(x.abs))
              && e1.every((x) => x.box && x.box[0] === e1[0].box[0]);
            say('abstain 3  · ' + (okR ? e1.length + ' lit ' + (e1.length === 1 ? 'entry' : 'entries') +
              ', each carrying the same clock in the rail, ' + e1[0].abs + ', every button ' + e1[0].box[0] + 'px wide'
              : 'FAIL: ' + JSON.stringify(e1.map((x) => [x.id, x.abs, x.box]))));
            if (!okR) stuck.push('the abstention clock on the rail entry (Q1460 (e))');
          }
          // **Keep, deliberately** — *the current text*, on both pairs. A room
          // of two has a floor of one, so one approving vote adopts the
          // challenger on the spot and the race seals into a record (the first
          // run of this step did exactly that), taking with it everything
          // there was left to judge.
          //
          // It was *Indifferent* until Q1439, on the reasoning that a tie
          // leaves every posterior at 0.5 and the race standing. That is no
          // longer enough: **an indifferent member steps out of the group the
          // quorum is a share of** (ruling i), so two ties leave a group of
          // one — the author — and a floor of one, which the author's own
          // derived preference meets the moment anybody measures the leader at
          // all. *Keep* holds the race open for the reason a room actually
          // holds one open: it prefers the text it has (R-114's asymmetry).
          /* **A vote the host refused is not filed** (issue #37). The press
           * files the pair ⏳ before the answer, and nothing took it back:
           * the entry read *still deciding* and reopened with the verdict
           * pressed while the server held no judgment and still asked for
           * one — until a reload. The wire answers this judgment with a 500;
           * two polls later the entry must be asking again. Red on the
           * pre-#37 page at *deciding*. */
          expectRefused.push(/"cmd":"judge-race"/);
          const refuse = (r) => ((r.request().postData() || '').includes('"judge-race"')
            ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"refused by the walk"}' })
            : r.continue());
          await page.route('**/api/d/*/cmd', refuse);
          let r0 = null;
          try {
            const jr = await judge(q1.id, 'keep');
            await T(9200);                          // two polls
            const er = byId(await entries(), q1.id);
            r0 = { judged: jr, mark: er && er.mark, cap: er && er.cap };
          } finally {
            await page.unroute('**/api/d/*/cmd', refuse);
            expectRefused.length = 0;
          }
          const okR0 = !!r0 && r0.judged && (r0.mark === 'needs' || r0.mark === 'urgent');
          say('refused    · ' + (okR0 ? 'a judgment the host refused leaves its entry asking (' + r0.mark + '), not filed ⏳'
            : 'FAIL: ' + JSON.stringify(r0)));
          if (!okR0) stuck.push('a refused judgment is not filed (#37)');
          // **…and says so under its card** (Q1505, SURFACE Y25): the card is
          // re-opened once its press's own close has run, carrying the
          // sentence above its commit row — so the step below finds it open
          // rather than opening it (a second open would close it)
          const said = await page.evaluate((id) => {
            const q = String(id).replace(/["\\]/g, '\\$&');
            const card = document.querySelector('.sugg[data-card="' + q + '"], .sugg[data-card^="' + q + '#"]');
            const f = card && card.querySelector('.foot.refusal');
            return card ? (f ? f.textContent.trim() : '') : null;
          }, q1.id);
          const okR1 = said === 'That was refused: refused by the walk.';
          say('refused ¶  · ' + (okR1 ? 'the card came back open, saying “' + said + '”' : 'FAIL: ' + JSON.stringify(said)));
          if (!okR1) stuck.push('a refused vote says so under its card (Q1505)');
          if (said === null) await openEntry(q1.id);  // back where the step below expects to be
          // 3 — judged: that entry is ⏳ now, and the other pair's entry is lit
          // beside it — its own, not the same one re-lit
          const j1 = await judge(q1.id, 'keep');
          const e2 = await entries();
          const q2 = quickOf(e2, other);
          const ok3 = j1 && byId(e2, q1.id) && byId(e2, q1.id).mark === 'deciding' && lit(q2) && q2.id !== q1.id;
          say('pairs 3    · ' + (ok3 ? 'judged · its entry files as ⏳ “' + byId(e2, q1.id).cap + '” · the other pair’s own entry is ' + q2.mark + ' “' + other + '”'
            : 'FAIL: judged ' + j1 + ' · ' + JSON.stringify(e2)));
          if (!ok3) stuck.push('the entries after the first judgment');
          // the pile is one shallower for it (Q1462): the second challenger
          // is its own lit entry now, so there is nothing left beneath and no
          // entry on the race wears an edge — a judged pair's ⏳ never does
          const okP2 = ok3 && e2.every((e) => e.pile === 0);
          say('pile 2     · ' + (okP2 ? 'judged · the other pair is its own entry now, nothing beneath it, no pile anywhere on the race'
            : 'FAIL: ' + JSON.stringify(e2.map((e) => [e.id, e.mark, e.pile]))));
          if (!okP2) stuck.push('the queue card stack after the first judgment (Q1462)');
          // **Q1460 (e) — and the answered pair's entry loses its clock**, the
          // other one keeping its own: the entry is the card's own rule read
          // one column over, and a ⏳ is not asking you anything
          if (lapseSet) {
            const judged = byId(e2, q1.id), stillAsking = byId(e2, q2.id);
            const okR2 = ok3 && judged && judged.abs === null && stillAsking && /^00:(19|20)$/.test(stillAsking.abs || '');
            say('abstain 4  · ' + (okR2 ? 'judged · that entry carries no clock, the pair still asking keeps ' + stillAsking.abs
              : 'FAIL: ' + JSON.stringify(e2.map((e) => [e.id, e.mark, e.abs]))));
            if (!okR2) stuck.push('the rail clock after a judgment (Q1460 (e))');
          }
          // 4 — the other pair by its own entry, never by a second press on
          // the first; judge it
          const c2 = ok3 ? await openEntry(q2.id) : { card: false };
          const ok4 = c2.card && /quick-open/.test(c2.cls) && c2.whys.length === 1 && c2.whys[0] === other && c2.ledger === 0;
          say('pairs 4    · ' + (ok4 ? 'the other pair’s own entry opens it, its reason “' + other + '”' : 'FAIL: ' + JSON.stringify(c2)));
          if (!ok4) stuck.push('the second pair’s card');
          const j2 = ok3 ? await judge(q2.id, 'keep') : false;
          const e3 = await entries();
          const r3 = rivalOf(e3);
          const ok5 = j2 && byId(e3, q2.id) && byId(e3, q2.id).mark === 'deciding' && byId(e3, q1.id).mark === 'deciding' && lit(r3);
          say('pairs 5    · ' + (ok5 ? 'judged · ⏳ too · the rival pair’s own entry is lit with two teasers'
            : 'FAIL: judged ' + j2 + ' · ' + JSON.stringify(e3)));
          if (!ok5) stuck.push('the entries after the second judgment');
          // 5 — the rival pair: a race card, two blocks, no keep lane; judge it
          const c3 = ok5 ? await openEntry(r3.id) : { card: false };
          const ok6 = c3.card && /race-open/.test(c3.cls) && !c3.keepLane && c3.whys.length === 2 &&
            c3.whys.includes(WHY1) && c3.whys.includes(WHY2) && c3.ledger === 0;
          say('pairs 6    · ' + (ok6 ? 'the rival pair’s entry opens a race card: two blocks, no keep lane, no ledger'
            : 'FAIL: ' + JSON.stringify(c3)));
          if (!ok6) stuck.push('the rival card');
          // Q1385 — no card prints a bare *undefined*: the race card as it opens
          say('bare word  · ' + (c3.card && !c3.bare ? 'the race card prints no bare undefined or NaN'
            : 'FAIL: ' + JSON.stringify(c3.bare)));
          if (c3.card && c3.bare) stuck.push('a bare word on the race card (Q1385)');
          const j3 = ok5 ? await judge(r3.id, 'a') : false;
          const e4 = await entries();
          const ok7 = j3 && e4.length === 3 && e4.every((e) => e.mark === 'deciding');
          say('pairs 7    · ' + (ok7 ? 'judged · three ⏳ entries, one per pair — nothing on the race is left to ask'
            : 'FAIL: judged ' + j3 + ' · ' + JSON.stringify(e4)));
          if (!ok7) stuck.push('the entries once every pair is judged');
          // L4 — the row's close and persistence are pairs 3 and 7: ✓ closes
          // the card and the pair's own entry files as ⏳, the other pairs'
          // entries untouched; every pair judged, every entry is ⏳
          say(L('L4') + (ok3 && ok7 ? '✓ closes the card and files that pair’s entry as ⏳, the other pairs’ entries staying lit (pairs 3); every pair judged, every entry is ⏳ (pairs 7)'
            : 'FAIL: pairs 3 ' + ok3 + ' · pairs 7 ' + ok7 + ' — see the lines above'));

          // 6 — after a reload a judged pair's own tab opens it with the
          // verdict given pre-selected and ✓ pressed — the view's own record
          await page.reload();
          await page.waitForFunction(() => !!(window.SESSION && window.SESSION.SUGGS && window.SESSION.SUGGS.length &&
            document.querySelector('#rail li')), null, { timeout: 30_000 });
          await T(1500);
          const e5 = await entries();
          const l1 = await openEntry(q1.id);
          const okL1 = e5.length === 3 && e5.every((e) => e.mark === 'deciding') && l1.card && /quick-open/.test(l1.cls) &&
            l1.keepLane && l1.pressed.join() === 'keep' && l1.cast === 'true' && l1.ledger === 0;
          say('revise 1   · ' + (okL1 ? 'after a reload three ⏳ entries stand; the first pair’s tab opens it with the current text pre-selected and ✓ pressed'
            : 'FAIL: ' + JSON.stringify({ e5, l1 })));
          if (!okL1) stuck.push('a judged pair after a reload');
          // Q1385 — the 11th's shape exactly: a judged pair's card on a fresh load
          say('bare word  · ' + (l1.card && !l1.bare ? 'the judged pair’s card after a reload prints no bare undefined or NaN'
            : 'FAIL: ' + JSON.stringify(l1.bare)));
          if (l1.card && l1.bare) stuck.push('a bare word on the reloaded judged card (Q1385)');
          // **Q1460 — and a pair you have answered wears none.** The card is
          // not asking you anything, so there is nothing for a countdown to
          // be about; the same read as `abstain 1`, on the other side of a
          // judgment and a reload.
          if (lapseSet) {
            const okB = l1.card && l1.abstain === null;
            say('abstain 2  · ' + (okB ? 'the judged pair’s card carries no countdown'
              : 'FAIL: ' + JSON.stringify(l1.abstain)));
            if (!okB) stuck.push('the countdown on a judged pair (Q1460)');
          }
          // 7 — choose the other lane, ✓: the revision goes on the same pair.
          //
          // **On the rival pair since Q1439**, where it was the first quick
          // pair. The revision has to leave the race standing for the entries
          // to be read after it, and neither lane of a quick pair does that
          // any more in a room this size: pressing *this wording* is an
          // approval and meets the floor, and pressing *Indifferent* takes
          // the member **out of the group the quorum is a share of** (ruling
          // i), which drops the floor to one and lets the author's own derived
          // preference carry it. Flipping the rival pair changes which
          // challenger leads and approves neither of them (ruling k), so the
          // race stands and the claim is the claim it always was: the other
          // lane revises that pair, and the revision comes off the wire.
          // its own tab first: the card open above is the quick pair's
          await openEntry(r3.id);
          const jr = await judge(r3.id, 'b');
          await T(1500);
          await page.reload();
          await page.waitForFunction(() => !!(window.SESSION && window.SESSION.SUGGS && window.SESSION.SUGGS.length &&
            document.querySelector('#rail li')), null, { timeout: 30_000 });
          await T(1500);
          const e6 = await entries();
          const l3 = await openEntry(r3.id);
          const okL3 = jr && e6.length === 3 && l3.card && l3.pressed.join() === 'b' && l3.cast === 'true';
          say('revise 2   · ' + (okL3 ? 'the rival pair revised to its other wording, and after a reload its own tab opens with that block pre-selected — off the wire alone; still three entries'
            : 'FAIL: judged ' + jr + ' · ' + JSON.stringify({ e6, l3 })));
          if (!okL3) stuck.push('the revision of a judged pair');
          await closeCard();
        }

        /* ---- askable but undealt (Q1202) ----------------------------------
         * Ed, 2026-09-07: *⏳ should mean "waiting for other people to vote".
         * If there are things you can do, it should show the symbol of that
         * action, even if it's not urgent.* The hand is ten cards drawn from a
         * hot set of three races, so a race can hold an unjudged pair for the
         * founder and be out of their hand — and until this the entry filed
         * ⏳ the moment the hand was empty on it, hiding a vote they could
         * still cast (the deck step above never meets it: two races, both
         * hot). The shape: the second invitee lands with three unspent
         * proposals and puts two wordings on the gap after the last clause —
         * the target, T — and one on the gap before it (A); the founder puts
         * one on the gap at the top (B). Five races. The founder approves A's
         * challenger, whose value climbs, and keeps the text against both of
         * T's, whose leader then sits at the coin flip, below every other
         * race's — so T is fifth of five by value and out of the hot set
         * while its rival pair is still unjudged by the founder. Read off the
         * view: the hand holds no card on T. Asserted: the entry is lit, not
         * ⏳; the press opens the rival pair as a race card; the judgment
         * lands; and only then does the entry file as ⏳ — the ruling's other
         * half. The floor goes to two first — a third seat makes E three, so
         * two is above the author's own lone approval and below the room.
         * **It asked for four until Q1490** (R-139), when the old cap at half
         * the group read that as ⌈3/2⌉ = 2; the cap is the whole group now,
         * so four would be unanimity and every wording here would close on
         * the founder's first keep (§4.4). Skipped, and said, under
         * --new-clause and --empty-text, whose own gap proposals stand where
         * T would go. */
        if (NEW_CLAUSE || EMPTY_TEXT) {
          say('askable    · skipped under --new-clause / --empty-text (the gaps are taken)');
        } else {
          const floored4 = await fetch(BASE + '/api/d/' + slug + '/cmd', { method: 'POST',
            headers: { 'content-type': 'application/json', cookie: jar },
            body: JSON.stringify({ cmd: 'set-setting', args: { setting: 'quorum', value: { form: 'count', n: 2 } } }) })
            .then((r) => r.json()).catch((e) => ({ error: String(e && e.message) }));
          if (floored4 && floored4.error) {
            say('askable    · FAIL: could not set the floor above one voice · ' + JSON.stringify(floored4.error));
            stuck.push('the askable case’s floor');
          }
          // **The login door first, the invitation as the fallback** — the
          // shape the ⏳-deck section below already uses. cy is seated by the
          // pairs section now (Q1439: the floor cannot be put above the room,
          // so that step needs a third seat), which spends their invitation
          // and leaves a login mail in the outbox beside it; a walk that
          // reaches for *the* mail matching an address after that can pick
          // either one. Minting a fresh link asks for exactly what is wanted.
          const lj2 = await fetch(BASE + '/api/d/' + slug + '/login', { method: 'POST',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: GUEST2 }) })
            .then((r) => r.json()).catch(() => null);
          const link2 = (lj2 && lj2.devLink) || await invitationLink(GUEST2);
          let cyPage = null;
          if (!link2) {
            say('askable    · FAIL: no way in for ' + GUEST2);
            stuck.push('the third seat’s link');
          } else {
            const ctx2 = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
            cyPage = await ctx2.newPage();
            cyPage.on('pageerror', (e) => errors.push('[cy] ' + String(e)));
            await landOn(cyPage, link2);
            for (let i = 0; i < 40 && !cyPage.url().includes('/d/'); i++) await cyPage.waitForTimeout(500);
            await cyPage.waitForTimeout(2600);
          }
          // a proposal at the wire from whichever seat, on a gap: a pure
          // insertion at line n, `start === end` (Q261)
          const proposeGap = (from, n, text, why) => from.evaluate(([n, text, why]) => {
            const api = location.pathname.replace('/d/', '/api/d/');
            return fetch(api + '/view').then((r) => r.json()).then((v) => fetch(api + '/cmd', {
              method: 'POST', headers: { 'content-type': 'application/json' },
              // a pure insertion attests with `after`, the line it follows (Q1463 (1))
              body: JSON.stringify({ cmd: 'propose-text', args: { baseVersion: v.textVersion,
                hunks: [{ start: n, end: n, lines: [text],
                  after: n === 0 ? null : String(v.text || '').split('\n')[n - 1] }], why } }),
            })).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) }));
          }, [n, text, why]);
          const nLines = await page.evaluate(() => {
            const api = location.pathname.replace('/d/', '/api/d/');
            return fetch(api + '/view').then((r) => r.json()).then((v) => String(v.text || '').split('\n').length);
          });
          const WHY_T1 = 'Dogs are welcome', WHY_T2 = 'Cats are welcome', WHY_A = 'The book matters';
          const sends = cyPage ? [
            await proposeGap(cyPage, nLines, 'A member may bring a dog.', WHY_T1),
            await proposeGap(cyPage, nLines, 'A member may bring a cat.', WHY_T2),
            await proposeGap(cyPage, nLines - 1, 'Guests sign the book.', WHY_A),
            await proposeGap(page, 0, 'The club is a club.', 'Tautology'),
          ] : [];
          const bad = sends.filter((s) => !s || s.error);
          const tId = sends[0] && sends[0].result && sends[0].result.raceId;
          const aId = sends[2] && sends[2].result && sends[2].result.raceId;
          if (!cyPage) { /* said above */ }
          else if (bad.length || !tId || !aId || (sends[1].result || {}).raceId !== tId) {
            say('askable    · FAIL: the four gap proposals did not land · ' + JSON.stringify(sends));
            stuck.push('the askable case’s proposals');
          } else {
            await closeCard();
            await T(5600);                               // one poll in the founder's seat
            // where T stands as the founder's view has it: dealt, askable, judged
            const tRow = () => page.evaluate((id) => {
              const api = location.pathname.replace('/d/', '/api/d/');
              return fetch(api + '/view').then((r) => r.json()).then((v) => {
                const r = (v.clauses || []).find((c) => c.id === id) || {};
                return { dealt: (v.raceCards || []).filter((c) => c.kind === 'edge' && c.raceId === id).length,
                  askable: r.askable, ask: !!r.ask, judged: !!r.judged,
                  judgments: (r.myJudgments || []).length };
              });
            }, tId);
            // 1 — A: approve its challenger; its value climbs
            const cA = await openEntry(aId);
            const jA = cA.card && /quick-open/.test(cA.cls) && await judge('approve', aId);
            say('askable 1  · ' + (jA ? 'A approved from its quick card' : 'FAIL: ' + JSON.stringify(cA)));
            if (!jA) stuck.push('the askable case’s A');
            // 2 — T: keep against both wordings, one press each; lit between
            let okT = true;
            for (const k of [1, 2]) {
              const e = await entry(tId);
              const c = await openEntry(tId);
              const j = c.card && /quick-open/.test(c.cls) && c.keepLane && await judge('keep', tId);
              const ok = isNeeds(e) && j;
              say('askable 2' + (k === 1 ? 'a' : 'b') + ' · ' + (ok ? 'T ' + e.mark + ' · kept the text against “' + (c.whys[0] || '') + '”'
                : 'FAIL: entry ' + JSON.stringify(e) + ' · card ' + JSON.stringify(c) + ' · judged ' + j));
              if (!ok) { stuck.push('the askable case’s T, pair ' + k); okT = false; break; }
            }
            if (okT) {
              // 3 — the precondition, off the wire: no card on T in the hand
              const t3 = await tRow();
              const setUp = t3.dealt === 0 && t3.judged;
              say('askable 3  · ' + (setUp ? 'T is out of the hand (' + t3.judgments + ' judged) — the case stands'
                : 'FAIL: the case was not exercised · ' + JSON.stringify(t3)));
              if (!setUp) stuck.push('the askable case’s precondition (T stayed in the hand)');
              // 4 — the ruling: the entry is lit, not ⏳, with the rival pair's two cases
              const e4 = await entry(tId);
              const ok4 = isNeeds(e4) && e4.teasers.length === 2 && e4.teasers.includes(WHY_T1) && e4.teasers.includes(WHY_T2);
              say('askable 4  · ' + (ok4 ? 'the entry stays ' + e4.mark + ' “' + e4.cap + '” with the rival pair’s two cases — nothing dealt, still askable'
                : 'FAIL: ' + JSON.stringify(e4) + ' · view ' + JSON.stringify(t3)));
              if (!ok4) stuck.push('the askable entry (lit on what can still be asked, not on the hand)');
              // 5 — the press opens that pair as a race card, and the judgment lands
              const c5 = await openEntry(tId);
              const ok5 = c5.card && /race-open/.test(c5.cls) && !c5.keepLane && c5.whys.length === 2 &&
                c5.whys.includes(WHY_T1) && c5.whys.includes(WHY_T2);
              say('askable 5  · ' + (ok5 ? 'the press opens the rival pair: a race card, two blocks, no keep lane'
                : 'FAIL: ' + JSON.stringify(c5)));
              if (!ok5) stuck.push('the askable case’s card');
              const j5 = ok5 && await judge('a', tId);
              const t5 = await tRow();
              const e5 = await entry(tId);
              const landed = j5 && t5.judged && t5.judgments === 3 && t5.askable === false && !t5.ask;
              const ok6 = landed && e5.mark === 'deciding' && e5.n === 3;
              say('askable 6  · ' + (ok6 ? 'judged · 3 pairs of the founder’s stand on T · nothing left to ask, and only now every entry is ⏳ “' + e5.cap + '”'
                : 'FAIL: judged ' + j5 + ' · view ' + JSON.stringify(t5) + ' · entry ' + JSON.stringify(e5)));
              if (!ok6) stuck.push('the askable case’s judgment' + (landed ? '’s ⏳ afterwards' : ''));
              await closeCard();
            }
          }
          if (cyPage) await cyPage.context().close();
        }
      }
    }
  }
}
await motionDeckOnAmended();

/* ---- no road back to a laid-down power (Q1404, Ed 2026-09-16) ------------
 * *When a founder relinquishes a power ✒️🛡️, that power tab should disappear
 * from the tab stack (so there's no longer a route to regaining it).* This
 * reverses Q386, whose walk stood here: bo opened ⏱️'s ✒️ tab, met one block
 * and held 🏛️ on a `reserve`, and the founder answered it on that tab.
 *
 * ⏱️'s ✒️ is the pen this walk lays down before 🍾, on its own tab
 * (`beginRowsBeforeStart`), so the state is standing here by itself: after
 * the start that tab must be **gone** — from bo's pile and from the founder's
 * — while the 🛡️ the start kept keeps its tab on both; and nowhere on bo's
 * page does the return's block (*The Founder may amend this at will.*) stand
 * as something to choose. Which tabs a power *should* have is read off the
 * view's own `powers`, never assumed, so a 🍾 that one day lays 🛡️ down too
 * fails this line for the right reason.
 *
 * It fails on the pre-Q1404 page at *return gone · FAIL: … still holds
 * pw:u:rate*. */
const noRoadBack = async () => {
  if (!guestPage) return; // its own failure, already reported
  const G = onPage(guestPage, { open: { settleMs: 520 } });
  const pwTabsOf = (pg) => pg.evaluate(() =>
    [...document.querySelectorAll('#band .achip')].map((a) => a.dataset.chip || '')
      .filter((x) => /^pw:[ua]:rate$/.test(x)));
  // what ⏱️ holds, off the founder's own view
  const powers = await page.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json())
    .then((j) => { const s = (((j.view || j).settings) || []).find((x) => x.setting === 'rate');
      return s ? { holder: s.holder, u: !!(s.powers && s.powers.unilateral), a: !!(s.powers && s.powers.assent) } : null; })
    .catch(() => null));
  if (!powers || powers.u) {
    say('return gone· FAIL: ⏱️’s ✒️ is not laid down on the view — ' + JSON.stringify(powers));
    stuck.push('the laid-down pen this line stands on'); return;
  }
  const want = (powers.a ? ['pw:a:rate'] : []).sort();
  // bo's pile, then the founder's: the open card's strip lists the tabs
  const seen = {};
  for (const [who, pg, opener] of [['bo', guestPage, G.open], ['founder', page, open]]) {
    if (!(await opener('rate'))) { say('return gone· FAIL: ' + who + ' cannot open ⏱️'); stuck.push(who + '’s ⏱️ card'); return; }
    seen[who] = (await pwTabsOf(pg)).sort();
  }
  const goneOk = ['bo', 'founder'].every((w) => seen[w].join() === want.join());
  say('return gone· ' + (goneOk
    ? '⏱️’s ✒️ tab is gone from bo’s pile and the founder’s; the tabs left are ' + JSON.stringify(want) + ', exactly the powers held'
    : 'FAIL: ' + JSON.stringify({ want, seen })));
  if (!goneOk) stuck.push('a laid-down power’s tab still in the pile');
  // …and nothing on bo's page composes the return: the tab will not open, and
  // the return's block is nowhere offered — on ⏱️'s own card (the composer's
  // blocks are ⏱️'s values) or anywhere else
  await G.open('rate');
  const offered = async () => guestPage.evaluate(() =>
    [...document.querySelectorAll('.setupcard .pick .opttext, .setupcard .rtext')]
      .map((e) => e.textContent.trim()).filter((t) => /^The Founder may amend this at will.$/.test(t)).length);
  const onCard = await offered();
  const opens = await G.open('pw:u:rate');
  const afterOpen = opens ? await offered() : 0;
  const railed = await guestPage.evaluate(() => !!document.querySelector('#rail li[data-q="pw:u:rate"]'));
  const roadOk = !onCard && !opens && !afterOpen && !railed;
  say('return tab · ' + (roadOk ? 'bo’s page offers no way to propose the power back — no tab to open, no block, no rail entry'
    : 'FAIL: ' + JSON.stringify({ onCard, opens, afterOpen, railed })));
  if (!roadOk) stuck.push('a road back to a laid-down power');
  await G.clickIn('.setupcard [data-revert]');
  await closeCard();
};
await noRoadBack();
  /* ---- a proposal that can never win is closed (Q1440, Ed 2026-09-18) ------
 * *As soon as it's dominated by another option (e.g. it can never win unless
 * people change votes they already cast) then it should be counted as
 * closed.* Nothing closed before this: a wording the room had plainly refused
 * kept its rail entry, its tabs and its pairs until T=0.
 *
 * The room here is three (the pairs step seated cy), and the quorum is a
 * count of two — what the old cap at half the group produced out of the
 * numbers the two steps above used to ask for, and what they ask for plainly
 * since Q1490 (R-139). bo proposes on a
 * line nothing is racing on; the founder prefers the text that stands, and
 * the proposal is still live — a = 1, o = 1, w = 1, and cy could still make
 * it two against one. cy prefers the text as well, and now no answer still to
 * come could carry it: a + w = 1 against o = 2. It retires at that same
 * sweep, its race seals with the current text standing, and three things
 * follow on the page — bo's *yours* line goes, the clause's record stands in
 * its place, and the record says **why**.
 *
 * It fails on the pre-Q1440 page at *dominated · FAIL: … state live*. */
const dominatedProposal = async () => {
  if (!guestPage) return; // its own failure, already reported
  const slug = new URL(page.url()).pathname.replace(/^\/d\//, '');
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  const viewOf = (pg) => pg.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).catch(() => null));

  // a third seat, minted fresh: cy's invitation is long spent, and reaching
  // for *the* mail matching the address would find either of two
  const lj = await fetch(BASE + '/api/d/' + slug + '/login', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: GUEST2 }) })
    .then((r) => r.json()).catch(() => null);
  const link = (lj && lj.devLink) || await invitationLink(GUEST2);
  if (!link) {
    say('dominated  · FAIL: no way in for ' + GUEST2 + ' — the second refusal cannot be cast');
    stuck.push('the third seat this line stands on'); return;
  }
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const cyPage = await ctx.newPage();
  cyPage.on('pageerror', (e) => errors.push('[cy] ' + String(e)));
  await landOn(cyPage, link);
  for (let i = 0; i < 40 && !cyPage.url().includes('/d/'); i++) await cyPage.waitForTimeout(500);
  await cyPage.waitForTimeout(2600);

  // **a line nothing is racing on**, read off the wire: the steps above leave
  // races on several clauses, and a proposal that joined one of them would be
  // asking a different question
  const v0 = await viewOf(page);
  const lines = String((v0 || {}).text || '').split('\n');
  const taken = new Set();
  for (const c of ((v0 || {}).clauses || [])) {
    for (const sp of (c.contested || [])) for (let i = sp.start; i <= sp.end; i++) taken.add(i);
  }
  let at = -1;
  for (let i = 0; i < lines.length; i++) if (!taken.has(i) && lines[i].trim()) { at = i; break; }
  if (at < 0) {
    say('dominated  · FAIL: every line is already racing · ' + JSON.stringify([...taken]));
    stuck.push('a free clause for the domination'); await ctx.close(); return;
  }
  const WORDING = 'The clubhouse keeps a visitors’ book.';
  const put = await guestPage.evaluate(([n, text, base, was]) => fetch(
    location.pathname.replace('/d/', '/api/d/') + '/cmd', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      // `was` is the wording it replaces, off the same view `at` was chosen from (Q1463 (1))
      body: JSON.stringify({ cmd: 'propose-text', args: { baseVersion: base,
        hunks: [{ start: n, end: n + 1, lines: [text], was }], why: 'we should know who came' } }),
    }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })),
  [at, WORDING, (v0 || {}).textVersion, [lines[at]]]);
  const cand = put && put.result && put.result.id;
  if (!cand || put.error) {
    say('dominated  · FAIL: the member could not propose · ' + JSON.stringify(put));
    stuck.push('the proposal this line closes'); await ctx.close(); return;
  }
  await T(5200); // a poll in each seat

  const raceOf = async () => {
    const v = await viewOf(page);
    const r = ((v || {}).clauses || []).find((c) => (c.candidates || []).some((x) => x.id === cand));
    return r || null;
  };
  const r0 = await raceOf();
  if (!r0) {
    say('dominated  · FAIL: the proposal reached no race');
    stuck.push('the proposal’s race'); await ctx.close(); return;
  }
  const alone = r0.candidates.length === 1;
  // -- the founder prefers the clause as it stands; it is not closed yet ----
  const no1 = await wire(page, 'judge-race', { a: cand, b: r0.incumbentId, outcome: 'b' });
  if (no1 && no1.error) {
    say('dominated  · FAIL: the founder could not judge · ' + JSON.stringify(no1));
    stuck.push('the first refusal'); await ctx.close(); return;
  }
  const mid = await viewOf(guestPage);
  const midState = ((mid || {}).mine || []).find((m) => m.id === cand);
  const stillLive = midState && midState.state === 'live';
  say('dominated 1· ' + (stillLive
    ? 'one refusal of three, and the proposal stands: the third seat could still make it two against one'
    : 'FAIL: it went on the first refusal · ' + JSON.stringify(midState)));
  if (!stillLive) stuck.push('a proposal closed while somebody could still carry it');

  // -- and the third seat refuses it too -----------------------------------
  const no2 = await wire(cyPage, 'judge-race', { a: cand, b: r0.incumbentId, outcome: 'b' });
  if (no2 && no2.error) {
    say('dominated  · FAIL: the third seat could not judge · ' + JSON.stringify(no2));
    stuck.push('the second refusal'); await ctx.close(); return;
  }
  await T(5200);
  const after = await viewOf(guestPage);
  const state = ((after || {}).mine || []).find((m) => m.id === cand);
  const closed = state && state.state === 'retired';
  const raceGone = !((after || {}).clauses || []).some((c) => (c.candidates || []).some((x) => x.id === cand));
  say('dominated 2· ' + (closed && raceGone
    ? 'no answer still to come could carry it, so it is closed and its race sealed with the clause standing'
    : 'FAIL: state ' + JSON.stringify(state && state.state) + ' · race gone ' + raceGone));
  if (!closed || !raceGone) stuck.push('the domination');

  // -- the author's own line leaves the rail -------------------------------
  const yours = await guestPage.evaluate((id) =>
    [...document.querySelectorAll('#rail li')].map((li) => li.dataset.q
      || ((li.querySelector('[data-card]') || { dataset: {} }).dataset.card) || '')
      // the record's own key holds the candidate id too (a one-member race is
      // named for its member), and the record is the thing that replaces the
      // line — what must be gone is the *yours* entry
      .filter((k) => k.includes(id) && !k.startsWith('rec:')), cand);
  say('dominated 3· ' + (yours.length === 0
    ? 'the author’s *yours* line is gone from their rail'
    : 'FAIL: it is still there · ' + JSON.stringify(yours)));
  if (yours.length > 0) stuck.push('the closed proposal’s *yours* entry');

  // -- and the record says why ---------------------------------------------
  // only where the race was this proposal's alone: a record waits for its
  // race to finish, so a clause with a rival still on it has none yet
  if (alone) {
    // the wire first: the record's own field carries the engine's reason
    const onWire = ((after || {}).records || []).flatMap((r) => r.field || [])
      .find((f) => f.candidateId === cand);
    const wireOk = onWire && onWire.outcome === 'retired' && onWire.reason === 'dominated';
    say('dominated 4· ' + (wireOk
      ? 'the record’s own field carries the reason the engine gave it'
      : 'FAIL: ' + JSON.stringify(onWire) + ' · records '
        + JSON.stringify(((after || {}).records || []).map((r) => r.raceId))));
    if (!wireOk) stuck.push('the record’s reason on the wire');
    // then the page: the record's rail entry, and the sentence under it
    // a rail entry's key is its own `data-q`, or the `data-card` of the
    // element inside it — the shape `guestState` reads
    const keys = await guestPage.evaluate(() =>
      [...document.querySelectorAll('#rail li')].map((li) => li.dataset.q
        || ((li.querySelector('[data-card]') || { dataset: {} }).dataset.card) || ''));
    const key = keys.find((k) => k.startsWith('rec:')) || ('rec:' + r0.id);
    const opened = await guestPage.evaluate((k) => {
      const q = String(k).replace(/["\\]/g, '\\$&');
      const li = document.querySelector('#rail li[data-q="' + q + '"]');
      const b = li && li.querySelector('button');
      if (!b) return false;
      b.click();
      return true;
    }, key);
    await T(1600);
    const note = opened ? await guestPage.evaluate((k) => {
      const q = String(k).replace(/["\\]/g, '\\$&');
      const card = document.querySelector('.sugg[data-card="' + q + '"]');
      return card ? [...card.querySelectorAll('.rsub')].map((e) => e.textContent.trim()) : [];
    }, key) : [];
    const readsIt = note.some((t) => /could no longer pass/.test(t));
    const card = readsIt ? null : await guestPage.evaluate((k) => {
      const q = String(k).replace(/["\\]/g, '\\$&');
      const c = document.querySelector('.sugg[data-card="' + q + '"]');
      return c ? c.textContent.replace(/\s+/g, ' ').trim().slice(0, 300) : null;
    }, key);
    say('dominated 5· ' + (readsIt
      ? 'the record stands in its place and says why: “' + note.find((t) => /could no longer pass/.test(t)) + '”'
      : 'FAIL: key ' + JSON.stringify(key) + ' · opened ' + opened
        + ' · notes ' + JSON.stringify(note) + ' · card ' + JSON.stringify(card)));
    if (!readsIt) stuck.push('the record’s *why* on a closed proposal');
    // **and the author is told, though they judged nothing** (Q1451, Ed
    // 2026-09-18: *you should know the outcome of things you propose*). bo is
    // the author here and never judged — an author is never asked to judge
    // their own lone proposal — so before this the record filed for them as a
    // drained grey ✖ that asked nothing. It pins now: the entry wears the ✖
    // that wants a reading (`mk-retired`, never the character — Q288) and the
    // card offers the OK. It fails on the pre-fix page at *mark mk-filedNo*.
    const own = await guestPage.evaluate((k) => {
      const q = String(k).replace(/["\\]/g, '\\$&');
      const li = document.querySelector('#rail li[data-q="' + q + '"]');
      const mk = li && li.querySelector('.mk');
      const card = document.querySelector('.sugg[data-card="' + q + '"]');
      return { mark: mk ? [...mk.classList].find((c) => c.startsWith('mk-')) : null,
        ok: !!(card && card.querySelector('.okbtn')) };
    }, key);
    const ownOk = own.mark === 'mk-retired' && own.ok;
    say('dominated 6· ' + (ownOk
      ? 'the author judged nothing and is told anyway: the ✖ wants a reading and the card offers the OK'
      : 'FAIL: mark ' + JSON.stringify(own.mark) + ' · OK ' + own.ok));
    if (!ownOk) stuck.push('the author’s ✖ on a record holding a wording of theirs');
  } else {
    say('dominated 4· the clause held a rival too, so the record waits for it — not read here');
  }
  await ctx.close();
};
await dominatedProposal();

/* ---- a draft follows its paragraph (Q1463, Ed 2026-09-18: *follow the
 * paragraph, and refuse if lost*) -----------------------------------------
 * A draft's sites are keyed by engine line and the hunks it sends are read
 * off those keys, while the version is read fresh at the press — so a line
 * adopted *above* an unproposed draft used to leave the key naming somebody
 * else's clause, and the proposal went out against that one and was taken,
 * the version being current. In a busy room that is the ordinary case for
 * anybody who drafts for longer than it takes something above them to pass.
 *
 * The founder puts a draft on the last free clause, then proposes a new clause
 * near the top and bo prefers it: E is three here, so the quorum is two, and
 * the author's own preference is the first of them. Then the founder's site
 * must read one line further down, with the wording it was written against
 * untouched. It is the first of `stale-key`'s three cases, on the live path,
 * and it fails on the pre-fix page at *follow · FAIL: … L8 → L8*. Binned
 * afterwards through the row's own 🗑️.
 *
 * **Last, deliberately**: it adopts, and an adoption leaves a record in every
 * rail — which is one more record than the steps above are counting. */
const draftFollowsClause = async () => {
  if (!guestPage) return;                       // its own failure, already reported
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  const viewOf = (pg) => pg.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).catch(() => null));

  // **the last line nothing is racing on**, read off the wire: a contested
  // clause opens its race rather than a caret, and this step is about the
  // caret
  const v0 = await viewOf(page);
  const lines = String((v0 || {}).text || '').split('\n');
  const taken = new Set();
  for (const c of ((v0 || {}).clauses || [])) {
    for (const sp of (c.contested || [])) for (let i = sp.start; i <= sp.end; i++) taken.add(i);
  }
  let dk = -1;
  for (let i = lines.length - 1; i > 1; i--) if (!taken.has(i) && lines[i].trim()) { dk = i; break; }
  if (dk < 2) {
    say('follow     · FAIL: no free clause low in the document to draft on · ' + JSON.stringify([...taken]));
    stuck.push('a free clause for the follow'); return;
  }
  // …and the caret at its end, one character typed, which is the draft
  const started = await page.evaluate((k) => {
    const t = document.querySelector('#ridetab .achip[data-tab="text"]') ||
      document.querySelector('#editdoor [data-act="edit-door"]');
    if (t && !document.getElementById('doc').classList.contains('editing')) t.click();
    const p = [...document.querySelectorAll('#charter .prose p.editable[data-key]')]
      .find((x) => x.dataset.key === k && !x.closest('.sugg'));
    if (!p) return null;
    p.scrollIntoView({ block: 'center' });
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return k;
  }, 'L' + dk);
  if (!started) {
    say('follow     · FAIL: no paragraph L' + dk + ' to put a caret in');
    stuck.push('the caret for the follow'); return;
  }
  await T(400);
  await page.keyboard.type('Z');
  await T(700);
  const site = () => page.evaluate(() => {
    const d = (window.SESSION.SUGGS || []).find((x) => x.id === 'draft-yours');
    return d && d.sites.length === 1
      ? { keys: d.sites[0].keys.join('+'), origin: d.sites[0].origin.map((o) => o.text).join(' | '),
        text: d.sites[0].text, lost: !!d.sites[0].lost, stranded: !!d.stranded } : null;
  });
  const was = await site();
  if (!was || was.keys !== 'L' + dk) {
    say('follow     · FAIL: the draft did not land on L' + dk + ' · ' + JSON.stringify(was));
    stuck.push('the draft the follow is about'); return;
  }

  // **a seat with an edit left to spend.** By the end of this walk the
  // founder's wallet and bo's are both empty; cy has judged and never
  // proposed, so the new clause is cy's — seated again over the login route,
  // `dominatedProposal` having closed the page it used.
  const slug = new URL(page.url()).pathname.replace(/^\/d\//, '');
  const lj = await fetch(BASE + '/api/d/' + slug + '/login', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: GUEST2 }) })
    .then((r) => r.json()).catch(() => null);
  const link = (lj && lj.devLink) || await invitationLink(GUEST2);
  if (!link) {
    say('follow     · FAIL: no way back in for ' + GUEST2 + ' — nobody left to propose the new clause');
    stuck.push('the seat the follow rides on'); return;
  }
  const cyCtx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const cyPage = await cyCtx.newPage();
  cyPage.on('pageerror', (e) => errors.push('[cy] ' + String(e)));
  await landOn(cyPage, link);
  for (let i = 0; i < 40 && !cyPage.url().includes('/d/'); i++) await cyPage.waitForTimeout(500);
  await cyPage.waitForTimeout(2600);

  const AT = 2;
  // a pure insertion attests with `after`, the line it follows (Q1463 (1))
  const put = await wire(cyPage, 'propose-text', { baseVersion: (v0 || {}).textVersion,
    hunks: [{ start: AT, end: AT, lines: ['Nothing in this charter excuses unkindness.'],
      after: String((v0 || {}).text || '').split('\n')[AT - 1] }],
    why: 'it belongs near the front' });
  const cand = put && put.result && put.result.id;
  if (!cand || put.error) {
    say('follow     · FAIL: the new clause could not be proposed · ' + JSON.stringify(put));
    stuck.push('the insertion the follow rides on'); await cyCtx.close(); return;
  }
  await T(5200);
  const vr = await viewOf(guestPage);
  const race = ((vr || {}).clauses || []).find((c) => (c.candidates || []).some((x) => x.id === cand));
  if (!race) {
    say('follow     · FAIL: the new clause reached no race');
    stuck.push('the insertion’s race'); await cyCtx.close(); return;
  }
  // **the author's own preference is one of the two** (Q1440's arithmetic on
  // this same room): cy wrote it, so a = 1 already, and the founder preferring
  // it makes a = 2 — the quorum at a group of three
  const yes = await wire(page, 'judge-race', { a: cand, b: race.incumbentId, outcome: 'a' });
  if (yes && yes.error) {
    say('follow     · FAIL: the room could not carry it · ' + JSON.stringify(yes));
    stuck.push('carrying the insertion'); await cyCtx.close(); return;
  }
  await T(6000);                                 // the adoption batch, then a poll in each seat
  const v1 = await viewOf(page);
  const grew = String((v1 || {}).text || '').split('\n').length - lines.length;
  const now = await site();
  const followed = grew === 1 && now && now.keys === 'L' + (dk + 1) && now.origin === was.origin &&
    now.text === was.text && !now.lost && !now.stranded;
  say('follow     · ' + (followed
    ? 'a clause adopted above the draft: the site moved L' + dk + ' → ' + now.keys +
      ', its wording and its origin untouched'
    : 'FAIL: the text grew by ' + grew + ' · ' + JSON.stringify(was) + ' → ' + JSON.stringify(now)));
  if (!followed) stuck.push('a draft following its paragraph (Q1463)');
  await page.evaluate(() => {
    const b = document.querySelector('#charter [data-proposalrow] [data-act="row-discard"]');
    if (b && !b.disabled) b.click();
  });
  await T(500);
  await cyCtx.close();
};
await draftFollowsClause();

/* ---- a rival covering the winner stays in the race (Q1534, Ed 2026-09-24;
 * SPEC §2.4, §4.4 → why: R-141; SURFACE E14, E16, E38) ---------------------
 * Two seats propose rival wordings of one free clause — di (the invitee the
 * paste step sent, arriving only now) and cy — and the founder prefers di's to
 * cy's and di's to the clause as it stands, which carries di's: E is four and
 * the quorum a count of two, di's own preference the first of them. cy's
 * rewrote exactly the lines di's did, so it **covers** the change and stays in
 * the race against the words di's put there: cy's own entry stays the blue
 * ✏️ *yours* line, never the red ↻ of a stranded proposal (E38), and the
 * founder's answer on cy's against di's is their answer on cy's against what
 * now stands — the pair's own ⏳ tab kept, *keep* pre-selected, with no ↻.
 *
 * **Last, and on seats of its own**: it adopts, and it seats a fourth member,
 * which would move every count the steps above make. It fails on the pre-fix
 * page at *rivals 1 · FAIL: … rebase-pending*. */
const rivalsStay = async () => {
  if (!guestPage) return;                       // its own failure, already reported
  const slug = new URL(page.url()).pathname.replace(/^\/d\//, '');
  const wire = (pg, cmd, args) => pg.evaluate(([c, a]) => fetch(location.pathname.replace('/d/', '/api/d/') + '/cmd', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: c, args: a }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e && e.message) })), [cmd, args]);
  const viewOf = (pg) => pg.evaluate(() => fetch(location.pathname.replace('/d/', '/api/d/') + '/view')
    .then((r) => r.json()).catch(() => null));
  const seat = async (addr, tag) => {
    const lj = await fetch(BASE + '/api/d/' + slug + '/login', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: addr }) })
      .then((r) => r.json()).catch(() => null);
    const link = (lj && lj.devLink) || await invitationLink(addr);
    if (!link) return null;
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push('[' + tag + '] ' + String(e)));
    await landOn(pg, link);
    for (let i = 0; i < 40 && !pg.url().includes('/d/'); i++) await pg.waitForTimeout(500);
    await pg.waitForTimeout(2600);
    return { ctx, pg };
  };
  const di = await seat('di' + STAMP + '@example.org', 'di');
  const cy = await seat(GUEST2, 'cy');
  if (!di || !cy) {
    say('rivals     · FAIL: no way in for ' + (di ? 'cy' : 'di') + ' — the two rivals need two seats');
    stuck.push('the seats the rivals ride on');
    if (di) await di.ctx.close(); if (cy) await cy.ctx.close();
    return;
  }
  const done = async () => { await di.ctx.close(); await cy.ctx.close(); };

  // **a line nothing is racing on**, off the wire, as the steps above choose one
  const v0 = await viewOf(page);
  const lines = String((v0 || {}).text || '').split('\n');
  const taken = new Set();
  for (const c of ((v0 || {}).clauses || [])) {
    for (const sp of (c.contested || [])) for (let i = sp.start; i <= sp.end; i++) taken.add(i);
  }
  let at = -1;
  for (let i = 1; i < lines.length; i++) {
    if (!taken.has(i) && lines[i].trim() && !/^#/.test(lines[i])) { at = i; break; }
  }
  if (at < 0) {
    say('rivals     · FAIL: every clause is already racing · ' + JSON.stringify([...taken]));
    stuck.push('a free clause for the rivals'); await done(); return;
  }
  const propose = (who, text, why) => wire(who.pg, 'propose-text', { baseVersion: (v0 || {}).textVersion,
    hunks: [{ start: at, end: at + 1, lines: [text], was: [lines[at]] }], why });
  const pw = await propose(di, 'Guests sign the visitors’ book on arrival.', 'we should know who came');
  const px = await propose(cy, 'Guests are welcomed by whoever is on duty.', 'a person, not a book');
  const W = pw && pw.result && pw.result.id;
  const X = px && px.result && px.result.id;
  if (!W || !X) {
    say('rivals     · FAIL: the two rivals could not be proposed · ' + JSON.stringify([pw, px]));
    stuck.push('the two rival wordings'); await done(); return;
  }
  await T(5200);
  const r0 = ((await viewOf(page)) || { clauses: [] }).clauses
    .find((c) => (c.candidates || []).some((x) => x.id === W));
  if (!r0 || !r0.candidates.some((x) => x.id === X)) {
    say('rivals     · FAIL: the two did not race · ' + JSON.stringify(r0 && r0.candidates));
    stuck.push('the rivals’ race'); await done(); return;
  }
  // the founder prefers di's to cy's, then di's to the clause as it stands
  const j1 = await wire(page, 'judge-race', { a: X, b: W, outcome: 'b' });
  const j2 = await wire(page, 'judge-race', { a: W, b: r0.incumbentId, outcome: 'a' });
  if ((j1 && j1.error) || (j2 && j2.error)) {
    say('rivals     · FAIL: the founder could not judge · ' + JSON.stringify([j1, j2]));
    stuck.push('the judgments that carry di’s'); await done(); return;
  }
  // **the rival bar** (Q1538 → why: R-142): di's has met its floor and waits
  // until the pair with cy's is measured — two answers, the floor — so the
  // race is live and its bar short of full, whichever way the votes went
  await T(5200);
  const vw = await viewOf(page);
  const rw = ((vw || {}).clauses || []).find((c) => (c.candidates || []).some((x) => x.id === W));
  const barPct = await page.evaluate((rid) => {
    const g = (window.SESSION.SUGGS || []).find((x) => x.race === rid || x.raceId === rid || x.id === rid);
    return g && typeof g.pct === 'number' ? g.pct : null;
  }, rw && rw.id);
  const ok0 = !!rw && rw.closeness < 1 && (barPct === null || barPct < 100);
  say('rivals 0   · ' + (ok0
    ? 'di’s at its floor waits on its pair with cy’s: still live, the bar at ' + Math.round(rw.closeness * 100) + '%' +
      (barPct === null ? '' : ' (the rail entry ' + barPct + '%)') + ', never full'
    : 'FAIL: ' + JSON.stringify({ live: !!rw, closeness: rw && rw.closeness, barPct })));
  if (!ok0) stuck.push('the rival bar short of full while the leader waits (Q1538)');
  // cy answers the pair, preferring their own: measured and level, and di's —
  // the stronger on the founder's two answers — carries
  const j3 = await wire(cy.pg, 'judge-race', { a: X, b: W, outcome: 'a' });
  if (j3 && j3.error) {
    say('rivals     · FAIL: cy could not answer the rival pair · ' + JSON.stringify(j3));
    stuck.push('the rival pair di’s waits on'); await done(); return;
  }
  await T(6000);                                 // the adoption batch, then a poll in each seat
  const vf = await viewOf(page);
  const carried = String((vf || {}).text || '').split('\n')[at] === 'Guests sign the visitors’ book on arrival.';
  if (!carried) {
    say('rivals     · FAIL: di’s wording did not carry · line ' + JSON.stringify(String((vf || {}).text || '').split('\n')[at]));
    stuck.push('the adoption the rivals step turns on'); await done(); return;
  }

  // 1 — cy's rival is live, re-aimed, and its own entry is the blue ✏️, not ↻
  const vc = await viewOf(cy.pg);
  const mineX = ((vc || {}).mine || []).find((m) => m.id === X);
  const xRace = ((vc || {}).clauses || []).find((c) => (c.candidates || []).some((x) => x.id === X));
  const onPage = await cy.pg.evaluate((id) => {
    const g = (window.SESSION.SUGGS || []).find((x) => x.candidate === id);
    const li = g && document.querySelector('#rail li[data-q="' + String(g.id).replace(/["\\]/g, '\\$&') + '"]');
    const mk = li && li.querySelector('.mk');
    return { item: !!g, stranded: g ? !!g.stranded : null,
      mark: mk ? [...mk.classList].find((c) => c.startsWith('mk-')) : null };
  }, X);
  const ok1 = mineX && mineX.state === 'live' && !!xRace && onPage.item && onPage.stranded === false &&
    onPage.mark !== 'mk-stranded';
  say('rivals 1   · ' + (ok1
    ? 'di’s wording carried; cy’s covered it and stays in the race against it — live, the blue ✏️ line (' + onPage.mark + '), not ↻'
    : 'FAIL: ' + JSON.stringify({ state: mineX && mineX.state, race: !!xRace, onPage })));
  if (!ok1) stuck.push('a rival covering the winner staying in the race (Q1534)');

  // 2 — the founder's answer on cy's against di's is kept, as cy's against what stands
  const fx = ((vf || {}).clauses || []).find((c) => (c.candidates || []).some((x) => x.id === X));
  const row = fx && (fx.myJudgments || []).find((j) => j.a === X || j.b === X);
  const tab = fx ? await page.evaluate(([rid, a, b]) => {
    const id = rid + '#' + [a, b].sort().join(':');
    const g = (window.SESSION.SUGGS || []).find((x) => x.id === id);
    return g ? { state: g.state, pick: g.pick || null, shifted: !!g.shifted } : null;
  }, [fx.id, X, fx.incumbentId]) : null;
  const ok2 = !!fx && fx.judged && !fx.shifted && row && !row.locked &&
    [row.a, row.b].sort().join() === [X, fx.incumbentId].sort().join() &&
    tab && tab.state === 'deciding' && tab.pick === 'keep' && !tab.shifted;
  say('rivals 2   · ' + (ok2
    ? 'the founder’s answer on the two rivals is their answer on cy’s against what now stands: its ⏳ tab kept, *keep* pre-selected, no ↻'
    : 'FAIL: ' + JSON.stringify({ judged: fx && fx.judged, shifted: fx && fx.shifted, row, tab })));
  if (!ok2) stuck.push('a carried judgment kept on its pair (Q1534)');
  await done();
};
await rivalsStay();

say('errors     · ' + (errors.length ? errors.slice(0, 4).join(' / ') : 'none'));
say('refused    · ' + (refused.length ? refused.join(' / ') : 'none'));
await browser.close();
process.exit(stuck.length || !caret || errors.length || refused.length ? 1 : 0);
