// 漏えいパスワードのローカルの辞書（security.md §3.2、FR-092）。ネットワークを使わない。
// いまの中身は偽の語だけ `[assumed]`。本番の辞書の中身はデプロイの前に決める（gaps.md G-097）。
// 語は NFKC にそろえて小文字にした形で書く（password-policy.ts が同じ形にそろえてから比べる）。
export const LEAKED_PASSWORDS: ReadonlySet<string> = new Set([
  'example-leaked-password-0001',
  'example-leaked-password-0002',
  'example-leaked-password-0003',
]);
