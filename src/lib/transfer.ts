// ===================================================================
// ブラウザ拡張（F-7）に渡す1か月分
//
// 出力画面（S-4）が #autopunch-transfer に置き、拡張が［この月を拡張に送る］で写し取る。
// 形を変えるときは、受け取る側（extension/ の、報告サイトで動くファイル）も同じ形にする。
// テストの道具（tests/extension/harness.ts）は、ここの型をそのまま使う。
//
// 🔴 単価・見込み金額・契約時間は入れない（02_基本設計/07_ブラウザ拡張設計.md §6.2）。
//
// 🔴 休みの日（休日・休暇・祝日）の日付も渡す（2026-10-27・B-12）。
//    拡張は、報告サイトのその日の時刻を空にする。
//    渡さないと、月の初めに反映した値などが、あとから休みに変えた日に残る。
//    10/27 を休暇にしたのに、報告サイトでは 9:00〜18:00 のままだった。
//
// 休みの日の備考（休みの理由など）も渡し、拡張は報告サイトの作業内容に入れる（2026-10-27 段木さん）。
// 🔴 祝日名そのものは渡さない（AutoPunch が祝日表から入れる名前で、報告サイトの側でも分かる）。
//    はじめは「休暇の日だけ」渡していた（案A）。本物の10月分で、10/27 を「休日」にしていたため
//    「体調不良」が入らなかった。区分で入る・入らないが分かれるのは気づきにくいので、案2 に広げた。
// ===================================================================

import { daysIn, ymKey } from "./calendar";
import { holidayOf } from "./holidays";
import type { DayMap } from "./types";

/** 勤務の日1日分。報告サイトに入れる4つと日にち */
export type TransferDay = {
  day: number;
  startAt: string;
  endAt: string;
  breakAt: string;
  note: string;
};

/** 休みの日1日分。note はその日の備考（休みの理由など）。祝日名そのものは空にする */
export type TransferOffDay = {
  day: number;
  note: string;
};

export type Transfer = {
  /** どの月の分か（'YYYY-MM'）。報告サイトの年月と照合する */
  ym: string;
  /** 勤務の日。拡張は値がある欄だけを入れる */
  days: TransferDay[];
  /** 休みの日（休日・休暇・祝日）。拡張は報告サイトのその日の時刻を空にし、作業内容を note にする */
  offDays: TransferOffDay[];
};

export function buildTransfer(year: number, month: number, days: DayMap): Transfer {
  const all = Array.from({ length: daysIn(year, month) }, (_, i) => i + 1);

  return {
    ym: ymKey(year, month),
    days: all
      .filter((d) => days[d]?.kind === "勤務")
      .map((d) => ({
        day: d,
        startAt: days[d]?.startAt ?? "",
        endAt: days[d]?.endAt ?? "",
        breakAt: days[d]?.breakAt ?? "",
        note: days[d]?.note ?? "",
      })),
    // 記録の無い土日・祝日（読むときに補った日・auto）は入れる。
    // AutoPunch は合計にも Excel にも休みとして数えているので、報告サイトもそれにそろえる。
    // 🔴 記録の無い平日は入れない。AutoPunch でも勤務か休みか決まっていないので、報告サイトの行に触らない
    offDays: all
      .filter((d) => {
        const kind = days[d]?.kind;
        return kind !== undefined && kind !== "勤務";
      })
      .map((d) => ({
        day: d,
        // 祝日名そのものは渡さない（区分を「祝日」から「休日」に変えた日に残った祝日名も）。祝日に自分で書いた備考は渡す
        note: days[d]?.note === holidayOf(year, month, d) ? "" : (days[d]?.note ?? ""),
      })),
  };
}
