// Admin page pieces (Tailwind): cards, tables and lists shared by AdminPage, AdminActivity and AdminOps.

/** A white admin card with a title (accounts, activity, per-tool stats). */
export const ADMIN_CARD = "card px-[22px] py-5 [&_h2]:mx-0 [&_h2]:mt-0 [&_h2]:mb-3";

/** The admin tables: small uppercase headings, a line under every row, notes under a value. */
export const TABLE = "w-full border-collapse text-[14px] [&_th]:border-b [&_th]:border-(--line) [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-left [&_th]:text-[12px] [&_th]:tracking-[.06em] [&_th]:text-(--muted) [&_th]:uppercase [&_td]:border-b [&_td]:border-(--line) [&_td]:p-2.5 [&_td]:align-middle [&_td_small]:block [&_td_small]:text-[12px] [&_td_small]:text-(--muted)";

/** A muted line under a card title (what the card shows, the totals). */
export const NOTE = "mx-0 mt-[-4px] mb-3.5 text-[13.5px] text-(--muted)";

/** The "nothing matched" row. */
export const EMPTY_CELL = "px-2.5! py-[22px]! text-center text-(--muted)";

/** Settings, errors, backups and money cards. */
export const OPS = "card mt-[18px] grid gap-3 [&_.field]:mb-1 [&_h2]:m-0 [&_h2]:[font:600_15px/1.2_var(--display)] [&_h2_small]:ml-1.5 [&_h2_small]:[font:600_13px_var(--text)] [&_h2_small]:text-(--muted)";
export const OPS_HEAD = "flex flex-wrap items-center justify-between gap-3 [&>div]:flex [&>div]:gap-2";

/** A plain list with no bullets. */
export const LIST = "m-0 grid list-none gap-2 p-0";
