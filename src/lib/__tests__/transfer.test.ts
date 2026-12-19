// ===================================================================
// ブラウザ拡張（F-7）に渡す1か月分（2026-10-27・B-12）
//
// 🔴 B-12 の症状は「10/27 を休暇にしたのに、報告サイトの 10/27 が 9:00〜18:00 のまま」だった。
//    出力画面が勤務の日しか渡さず、拡張は休みの日を知らなかった。
//    ここでは、休みの日（休日・休暇・祝日）が渡ることと、渡してはいけないものが入らないことを見張る。
//    拡張がその日を空にするところは tests/extension/ が見張る。
// ===================================================================

import { describe, expect, it } from "vitest";
import { fillOffDays } from "../apply";
import { buildTransfer } from "../transfer";
import type { Day, DayMap } from "../types";

const WORK: Day = { kind: "勤務", startAt: "09:30", endAt: "18:30", breakAt: "01:00", place: "在宅", note: "運用設計書作成" };

/** 2026年10月。平日は勤務（10/12 スポーツの日は記録しない）、10/27 は休暇。土日と祝日は読むときに補う形のまま */
function october(extra: DayMap = {}): DayMap {
  const days: DayMap = {};
  for (let d = 1; d <= 31; d++) {
    const dow = new Date(2026, 9, d).getDay();
    if (dow !== 0 && dow !== 6 && d !== 12) days[d] = WORK;
  }
  days[27] = { kind: "休暇", note: "体調不良" };
  return fillOffDays(2026, 10, { ...days, ...extra });
}

const WEEKENDS = [3, 4, 10, 11, 17, 18, 24, 25, 31];

/** 休みの日の日にちだけを並べる */
const offDaysOf = (t: ReturnType<typeof buildTransfer>) => t.offDays.map((o) => o.day);

describe("buildTransfer（拡張に渡す1か月分）", () => {
  it("🔴 休みの日（休日・休暇・祝日）の日付を渡す", () => {
    const t = buildTransfer(2026, 10, october());
    expect(offDaysOf(t)).toEqual([...WEEKENDS, 12, 27].sort((a, b) => a - b));
  });

  it("🔴 休みの日の備考（休みの理由など）を渡す。祝日名は渡さない（2026-10-27 段木さん）", () => {
    const t = buildTransfer(2026, 10, october({ 3: { kind: "休日", note: "振替" } }));
    const note = (d: number) => t.offDays.find((o) => o.day === d)?.note;
    expect(note(27)).toBe("体調不良");
    expect(note(12)).toBe(""); // スポーツの日
    expect(note(4)).toBe(""); // 備考の無い土日
  });

  it("🔴 区分が「休日」の平日に書いた備考も渡す（10/27 を休日にしていて「体調不良」が入らなかった）", () => {
    const t = buildTransfer(2026, 10, october({ 27: { kind: "休日", note: "体調不良" }, 3: { kind: "休日", note: "振替" } }));
    const note = (d: number) => t.offDays.find((o) => o.day === d)?.note;
    expect(note(27)).toBe("体調不良");
    expect(note(3)).toBe("振替");
  });

  it("祝日名そのものは、区分を休日に変えた日でも渡さない。祝日に自分で書いた備考は渡す", () => {
    const t = buildTransfer(2026, 10, october({ 12: { kind: "休日", note: "スポーツの日" } }));
    expect(t.offDays.find((o) => o.day === 12)?.note).toBe("");

    const own = buildTransfer(2026, 10, october({ 12: { kind: "祝日", note: "通院" } }));
    expect(own.offDays.find((o) => o.day === 12)?.note).toBe("通院");
  });

  it("備考の無い休暇は、空の文字にする", () => {
    const t = buildTransfer(2026, 10, october({ 27: { kind: "休暇", note: null } }));
    expect(t.offDays.find((o) => o.day === 27)).toEqual({ day: 27, note: "" });
  });

  it("勤務の日は、日にちと報告サイトに入れる4つだけを渡す", () => {
    const t = buildTransfer(2026, 10, october());
    expect(t.ym).toBe("2026-10");
    expect(t.days).toHaveLength(20);
    expect(t.days[0]).toEqual({ day: 1, startAt: "09:30", endAt: "18:30", breakAt: "01:00", note: "運用設計書作成" });
    expect(t.days.map((d) => d.day)).not.toContain(27);
  });

  it("🔴 単価・見込み金額・契約時間・作業場所を入れない（設計書 07 §6.2）", () => {
    const t = buildTransfer(2026, 10, october());
    expect(Object.keys(t).sort()).toEqual(["days", "offDays", "ym"]);
    for (const d of t.days) expect(Object.keys(d).sort()).toEqual(["breakAt", "day", "endAt", "note", "startAt"]);
    for (const o of t.offDays) expect(Object.keys(o).sort()).toEqual(["day", "note"]);
  });

  it("勤務の日と休みの日は重ならない（同じ日を入れてから空にしない）", () => {
    const t = buildTransfer(2026, 10, october());
    const work = new Set(t.days.map((d) => d.day));
    expect(offDaysOf(t).filter((d) => work.has(d))).toEqual([]);
  });

  it("土曜に勤務した日は、勤務の日として渡す（休みの日に入れない）", () => {
    const t = buildTransfer(2026, 10, october({ 31: WORK }));
    expect(t.days.map((d) => d.day)).toContain(31);
    expect(offDaysOf(t)).not.toContain(31);
  });

  it("🔴 記録の無い平日は、どちらにも入れない（勤務か休みか決まっていないので、報告サイトに触らない）", () => {
    const days = october();
    delete days[28];
    const t = buildTransfer(2026, 10, days);
    expect(t.days.map((d) => d.day)).not.toContain(28);
    expect(offDaysOf(t)).not.toContain(28);
  });

  it("何も入れていない月は、土日と祝日だけを休みの日として渡す", () => {
    const t = buildTransfer(2026, 10, fillOffDays(2026, 10, {}));
    expect(t.days).toEqual([]);
    expect(offDaysOf(t)).toEqual([...WEEKENDS, 12].sort((a, b) => a - b));
  });

  it("勤務の日の空の値は、空の文字にする（拡張は空の欄には触らない）", () => {
    const t = buildTransfer(2026, 10, { 1: { kind: "勤務", startAt: "13:00", endAt: "17:00", breakAt: null, note: null } });
    expect(t.days).toEqual([{ day: 1, startAt: "13:00", endAt: "17:00", breakAt: "", note: "" }]);
  });
});
