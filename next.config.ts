// ===================================================================
// Next.js の設定
//
// 🔴 バージョンは package.json だけが正（`docs/md/02_基本設計/09_バージョンと改訂履歴.md`）。
//    ここは「読んで画面へ渡す」だけ。**この行に数字を直接書かない。**
//    書くと、package.json と画面で別々の番号を持つことになり、必ずずれる。
//    （同じことが2か所にあると直し忘れる場所が2つできる ＝ 8/8 に実際にやらかした）
//
//    package.json  "version"          ← 🔴 書き換えるのはここだけ
//         │
//         └─→ NEXT_PUBLIC_APP_VERSION ← ビルド時に焼き込む
//                  │
//                  └─→ getAppVersion()（src/lib/version.ts）→ ⚙設定の画面
//
//    ⚠️ `NEXT_PUBLIC_` を付けているのは、画面（ブラウザ側）で読むため。
//       バージョン番号は秘密ではないので付けてよい。
//       🔴 APIキーには絶対に付けない（`src/server/claude.ts` の決めごと）。
// ===================================================================

import type { NextConfig } from "next";
import { version } from "./package.json";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },

  // 🔴 exceljs は束ねずに、Node.js の require でそのまま読む（2026-12-19）。
  //    exceljs の中の unzipper は、脆弱性（GHSA-2756-j7rr-9464・high）が直った 0.12.5 に固定した（package.json の overrides）。
  //    0.12.5 は、S3 から zip を開くための @aws-sdk/client-s3 を、関数の中で require している。
  //    束ねると、入っていないこの部品を探して `next build` が止まる。
  //    AutoPunch は Excel を書くだけで、zip を開く道は通らないので、この部品は要らない。
  serverExternalPackages: ["exceljs"],
};

export default nextConfig;
