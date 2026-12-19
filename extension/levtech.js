// ===================================================================
// 報告サイト側（作業報告書の入力画面）で動く部分
//
// やること：拡張のボタンから頼まれたら、覚えている1か月分を流し込み、
//           値が残ったか・サイトの計算が動いたか・必須の欄が空でないかを確かめて返す
//
// 🔴 休みの日（AutoPunch で休日・休暇・祝日の日）は、その日の時刻を空にする（2026-10-27・B-12）。
//    勤務の日しか触らない作りだったので、月の初めに反映した値などが、
//    あとから休みに変えた日に残っていた（10/27 を休暇にしたのに 9:00〜18:00 のまま）。
//    作業内容は、AutoPunch の備考（休みの理由など）にする。祝日名は AutoPunch が渡さない。
//
// 🔴 報告サイトの作りに頼るもの（欄の名前・年月の読み方・合図の起こし方）は
//    levtech-screens.js にだけ置く。画面が変わっても、このファイルは触らない。
//
// 🔴 保存ボタンは押さない。最後の確認と保存は人がやる
//    （02_基本設計/07_ブラウザ拡張設計.md §1）
//
// 🔴 画面には何も足さない。
//    2026-08-07：はじめは「保存する」の隣にボタンを差し込んでいたが、
//    サイトは「保存ボタンの箱の中が押された＝保存が始まった」と見なして
//    ぐるぐる（btn-loader）を出し、終わらないので回り続けた。
//    人のサイトの箱に自分のものを入れない、が結論。
// ===================================================================

const STEP_MS = 120; // 1日ごとに空ける間
const SETTLE_MS = 600; // 最後の日を入れて（空にして）から、サイトの描き直しと計算を待つ
const KEYS = ["startAt", "endAt", "breakAt", "note"]; // AutoPunch から届く4つ。この順で入れる

/** "09:30" → 570。時刻でなければ null */
function toMin(s) {
  const m = /^(\d{1,3}):(\d{2})$/.exec(String(s || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * 欄の値として比べる形にそろえる。
 * 1行の入力欄は、入れた値の改行を落とす（AutoPunch の備考は改行できる）。改行を除き、前後の空白も除く
 */
const norm = (v) => String(v || "").replace(/[\r\n]+/g, "").trim();

/** 入れた値が、欄に残っているか（時刻は「9:30」と「09:30」を同じとみなす） */
function kept(el, value) {
  const now = norm(el.value);
  const want = norm(value);
  return now === want || (toMin(want) !== null && toMin(now) === toMin(want));
}

/** その日に作業時間が出るはずか（開始・終了があり、休憩を引いても時間が残る） */
function expectsWork(day) {
  const s = toMin(day.startAt);
  const e = toMin(day.endAt);
  return s !== null && e !== null && e - s - (toMin(day.breakAt) || 0) > 0;
}

/** 入れてよい欄か。無い・押せない・読み取り専用の欄には入れない（報告済みの作業報告書に書き込まないため） */
const usable = (el) => !!el && !el.disabled && !el.readOnly;

/** 小窓を開いたときに、いま開いている画面を答える */
function inspect() {
  const screen = globalThis.AutoPunchScreens.detect(document);
  if (!screen) return { screen: null };
  const { ym, text } = screen.period(document);
  return { screen: screen.label, ym, period: text };
}

/**
 * 1日ずつ、間を空けて入れる。勤務の日を入れ終わったら、休みの日を空にする。
 * 終わったら、サイトが受け取ったかを確かめる。
 */
function apply(payload, done) {
  const screen = globalThis.AutoPunchScreens.detect(document);
  if (!screen) {
    done({ ok: false, reason: "画面ちがい" });
    return;
  }

  // 🔴 年月を照合する。8月分を覚えたまま9月の画面で押す、が起こりうる。
  //    年月が読めないときも止める（読めないまま進むと、別の月の欄に入りうる。設計書 §11.4）
  const { ym, text } = screen.period(document);
  if (!ym) {
    done({ ok: false, reason: "年月が読めない", period: text });
    return;
  }
  if (ym !== payload.ym) {
    done({ ok: false, reason: "月ちがい", pageYm: ym });
    return;
  }

  const find = screen.locate(document, ym);
  const written = []; // 入れた日
  const missing = []; // 欄が見つからない・入れられない欄があった日
  const settled = []; // 直した休みの日
  const stuck = []; // 休みの日なのに、直す欄に入力できない欄（または無い欄）があった日

  // 🔴 この直し（B-12）より前の AutoPunch で送った写しには、休みの日（offDays）が無い。そのときは休みの日に触らない
  const offDays = Array.isArray(payload.offDays) ? payload.offDays : [];
  const jobs = [...payload.days.map((day) => () => fillDay(day)), ...offDays.map((off) => () => fillOffDay(off))];
  let i = 0;

  function step() {
    if (i >= jobs.length) {
      setTimeout(check, SETTLE_MS);
      return;
    }

    jobs[i]();
    i += 1;

    setTimeout(step, STEP_MS);
  }

  /** 勤務の日：AutoPunch の値を入れる */
  function fillDay(day) {
    const fields = find(day.day) || {};
    // 🔴 値が空の欄には触らない（前に入れた値を消さないため。設計書 §6.0）
    const wanted = KEYS.filter((key) => day[key]);
    const cells = wanted.filter((key) => usable(fields[key])).map((key) => ({ key, el: fields[key], value: day[key] }));

    if (cells.length < wanted.length) missing.push(day.day);
    if (cells.length) {
      screen.fill(cells);
      written.push({ day, fields, cells });
    }
  }

  /**
   * 休みの日：その日の行を AutoPunch に合わせる（設計書 §14）。
   *   開始・終了・休憩  空にする
   *   作業内容          届いた備考（休みの理由など。祝日名は届かない）。備考が無ければ空
   * 行が無い日（対象期間の外の日など）と、もう合っている欄には触らない。
   * 合っている欄にまで合図を起こすと、空の行にもサイトの計算を走らせることになる。
   * 🔴 直す欄に1つでも入力できない欄があれば、その行には触らず知らせる。
   *    一部だけ直すと「休憩 01:00 だけ残った行」のような、どちらでもない行ができる。
   */
  function fillOffDay(off) {
    const fields = find(off.day);
    // 9月分までの画面は、行が無くても空の入れ物を返す。欄が1つも無ければ、行が無いのと同じに扱う
    if (!fields || KEYS.every((key) => !fields[key])) return;

    // 備考は、1行の欄に入る形にそろえて入れる（空白だけの備考は、備考なしと同じ）
    const want = { startAt: "", endAt: "", breakAt: "", note: norm(off.note) };
    // 作業内容の欄が無い画面では、備考を入れられない。黙って時刻だけ空にしない
    if (want.note && !fields.note) {
      stuck.push(off.day);
      return;
    }

    const keys = KEYS.filter((key) => fields[key] && norm(fields[key].value) !== want[key]);
    if (!keys.length) return;
    if (!keys.every((key) => usable(fields[key]))) {
      stuck.push(off.day);
      return;
    }

    const cells = keys.map((key) => ({ key, el: fields[key], value: want[key] }));
    screen.fill(cells);
    settled.push({ day: off.day, note: want.note, fields, cells });
  }

  /**
   * 🔴「入れた」ではなく「サイトが受け取った」を数える（設計書 §3）。
   *    画面の仕組みが変わると、欄に値が並んでいても、サイトの計算や保存に届かないことがある。
   *    ① 値が欄に残っているか（描き直しで元に戻されていないか）
   *    ② サイトが作業時間を計算したか
   *    ③ 作業内容が必須の画面で、空のままの日が無いか（拡張は空の値を入れないので、空の日は空のまま残る）
   *    ④ 休みの日が直ったか（描き直しで値が戻っていないか・作業時間が出たままでないか）
   */
  function check() {
    const timed = written.filter((w) => w.cells.some((c) => c.key !== "note"));

    const notKept = written.filter((w) => w.cells.some((c) => !kept(c.el, c.value))).map((w) => w.day.day);

    const notComputed = timed
      .filter((w) => !missing.includes(w.day.day) && expectsWork(w.day))
      .filter((w) => !(toMin(screen.computed(w.fields)) > 0))
      .map((w) => w.day.day);

    const noNote = screen.noteRequired
      ? timed.filter((w) => w.fields.note && !w.fields.note.value.trim()).map((w) => w.day.day)
      : [];

    const leftover = settled
      .filter((s) => s.cells.some((c) => !kept(c.el, c.value)) || toMin(screen.computed(s.fields)) > 0)
      .map((s) => s.day);
    const offFailed = [...new Set([...stuck, ...leftover])].sort((a, b) => a - b);
    const ok = settled.filter((s) => !offFailed.includes(s.day));
    const cleared = ok.filter((s) => !s.note).map((s) => s.day); // 空にした休みの日
    const noted = ok.filter((s) => s.note).map((s) => s.day); // 時刻を空にし、作業内容に備考を入れた休みの日

    done({
      ok: true,
      screen: screen.label,
      filled: timed.length,
      total: payload.days.length,
      missing,
      notKept,
      notComputed,
      noNote,
      cleared,
      noted,
      offFailed,
    });
  }

  step();
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg) return false;

  if (msg.type === "ping") {
    sendResponse(inspect());
    return false;
  }

  if (msg.type === "apply") {
    apply(msg.payload, sendResponse);
    return true; // 数秒かかるので、返事の口を開けたままにする
  }

  return false;
});
