// @vitest-environment jsdom
// ===================================================================
// 出力画面が、ブラウザ拡張（F-7）に渡す1か月分（2026-10-27・B-12）
//
// 🔴 B-12 の症状は「10/27 を休暇にしたのに、報告サイトの 10/27 が 9:00〜18:00 のまま」だった。
//    出力画面が勤務の日しか渡していなかった。
//    ここでは、出力画面に置いた受け渡し口（#autopunch-transfer）に、休みの日が入っていることを見張る。
//    中身の決め方は lib/transfer.ts（transfer.test.ts）、拡張が空にするところは tests/extension/ が見張る。
// ===================================================================

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fillOffDays } from "@/lib/apply";
import { buildTransfer } from "@/lib/transfer";
import type { DayMap, MonthData } from "@/lib/types";
import ExportView from "../ExportView";

let container: HTMLDivElement;
let root: Root;

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** 2026年10月。平日は勤務、10/27 は休暇（体調不良）。土日と 10/12（スポーツの日）は読むときに補う形のまま */
function october(): DayMap {
  const days: DayMap = {};
  for (let d = 1; d <= 31; d++) {
    const dow = new Date(2026, 9, d).getDay();
    if (dow === 0 || dow === 6 || d === 12) continue;
    days[d] = { kind: "勤務", startAt: "09:30", endAt: "18:30", breakAt: "01:00", place: "在宅", note: "運用設計書作成" };
  }
  days[27] = { kind: "休暇", note: "体調不良" };
  return fillOffDays(2026, 10, days);
}

function render(days: DayMap) {
  // 単価はダミー（実額はコミットしない）
  // 🔴 型で受ける（as で逃がすと、MonthData の形が変わってもここが気づかない）
  const data: MonthData = {
    projectId: 3,
    projectName: "サンプル案件",
    year: 2026,
    month: 10,
    pattern: { start: "09:30", end: "18:30", brk: "01:00", place: "在宅" },
    contract: { kind: "月額", lo: 140 * 60, hi: 180 * 60, base: 500000, underRate: 0, overRate: 0, hourlyRate: 0 },
    baseWorkMinutes: 480,
    days,
  };
  act(() => root.render(<ExportView data={data} />));
  const el = container.querySelector<HTMLElement>("#autopunch-transfer");
  return { raw: el?.dataset.payload ?? "", payload: JSON.parse(el?.dataset.payload ?? "null") };
}

describe("出力画面の受け渡し口（#autopunch-transfer）", () => {
  it("🔴 休みの日（10/27 の休暇・10/12 の祝日・土日）を渡し、備考も渡す（祝日名は渡さない）", () => {
    const { payload } = render(october());
    expect(payload.offDays).toEqual(
      expect.arrayContaining([
        { day: 12, note: "" },
        { day: 27, note: "体調不良" },
        { day: 31, note: "" },
      ]),
    );
    expect(payload.days.map((d: { day: number }) => d.day)).not.toContain(27);
  });

  it("中身は lib/transfer.ts が決めたものと同じ（出力画面で足し引きしない）", () => {
    const days = october();
    const { payload } = render(days);
    expect(payload).toEqual(buildTransfer(2026, 10, days));
  });

  it("🔴 単価・見込み金額・契約時間・作業場所を入れない", () => {
    const { raw } = render(october());
    expect(raw).not.toContain("500000"); // 単価（ダミー）
    expect(raw).not.toContain("在宅"); // 作業場所
    expect(raw).not.toMatch(/"(contract|base|lo|hi|place)"/);
  });
});
