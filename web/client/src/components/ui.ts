/**
 * Tailwind class lists for the signed-in app's shared page pieces (Virral look, VIRRAL-DASHBOARD-SPEC §4).
 * Plain strings so any element can take them; join extras with cx() from lib/cx.ts. Where two variants of a piece
 * set the same property, each is a full list of its own (Tailwind's order, not the class order, decides conflicts).
 * Headings inside these pieces also get `.vx h2` (letter-spacing -.01em) from the old CSS until it goes.
 */

/** A page's vertical stack: 28px between blocks; the header loses its own margin, tabs tuck under the header. */
export const STACK = "grid gap-7 *:min-w-0 [&>[data-head]]:mb-0 [&>[data-tabs]]:-mt-3";

/** White card with a 1px border. */
export const CARD = "rounded-xl border border-line bg-surface [transition:box-shadow_.15s,border-color_.15s]";

/** Small grey pill (meta line, perks). Icons inside are 13px outlines. */
export const CHIP =
  "inline-flex h-6 items-center gap-[5px] rounded-full bg-sunken px-[9px] text-[12px] font-medium whitespace-nowrap text-ink-muted no-underline [&_svg]:size-[13px] [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2";
export const CHIP_LINK = `${CHIP} hover:text-ink`;

/** Tiny tag after a title ("Sắp có", "2 đang chạy"). */
const TAG = "ml-2 rounded-full px-[7px] py-px align-[1px] text-[11.5px] font-medium not-italic";
export const tag = (live?: boolean) => `${TAG} ${live ? "bg-(--run-soft) text-(--run)" : "bg-sunken text-ink-muted"}`;

export const MUTED = "text-ink-muted";

/** Quiet text link with an arrow ("Lịch sử →"). */
export const LINK = "inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted no-underline hover:text-brand-700";

/** Segmented tabs; on phones they scroll sideways in one line. Mark the strip with data-tabs="" (see STACK). */
export const TABS = "flex w-fit max-w-full flex-wrap gap-1 rounded-[10px] bg-sunken p-[3px] phone:w-full phone:flex-nowrap phone:overflow-x-auto phone:[scrollbar-width:none]";
const TAB = "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border-0 px-3 py-0 [font:500_13.5px_var(--font-sans)] whitespace-nowrap no-underline [&_small]:text-[12px] [&_small]:text-ink-subtle";
export const tab = (on?: boolean) => `${TAB} ${on ? "bg-surface text-ink shadow-[0_1px_2px_rgb(28_25_23/.08)]" : "bg-transparent text-ink-muted hover:text-ink"}`;

/** Tabs on the left, search on the right. */
export const TOOLBAR = "flex flex-wrap items-center justify-between gap-3 phone:items-stretch";
/** Search box: one focus ring on the box, none on the input inside it. */
export const SEARCH_FIELD =
  "flex h-[38px] flex-[0_1_320px] items-center gap-2 rounded-lg border border-line bg-surface px-3 text-ink-subtle focus-within:border-brand-600 focus-within:shadow-[0_0_0_3px_var(--color-brand-50)] phone:flex-[1_1_100%] [&_input]:h-full [&_input]:min-w-0 [&_input]:flex-1 [&_input]:border-0 [&_input]:bg-transparent [&_input]:p-0 [&_input]:text-[14px] [&_input]:shadow-none [&_input]:outline-none";

/** A titled block: h2 on the left, a link or note on the right. */
export const SECTION = "grid gap-3";
export const SECTION_HEAD = "flex flex-wrap items-baseline justify-between gap-3 [&_h2]:m-0 [&_h2]:[font:600_15px_var(--font-sans)] [&_small]:text-[13px] [&_small]:text-ink-subtle";

/** A list of rows inside a card, with a line between rows. */
export const LIST = "m-0 list-none overflow-hidden p-0 [&>*+*]:border-t [&>*+*]:border-line";

/**
 * One list row. "tight" is the compact row of the home cards, "tool" the tools page row (art, title, perks,
 * button), "flush" a tight row with no left padding (the starter tools in an empty card).
 * On phones rows wrap: the title takes the line, a badge lines up under it, a button goes right.
 */
const ROW = "flex items-center hover:bg-[color-mix(in_srgb,var(--color-sunken)_55%,transparent)] phone:[&>.badge]:ml-11 phone:[&>.btn]:ml-auto";
const ROWS = {
  base: "min-h-[60px] gap-3 px-4 py-3 phone:flex-wrap phone:gap-2.5 phone:p-3",
  tight: "min-h-12 gap-3 px-4 py-2 phone:gap-2.5",
  flush: "min-h-12 gap-3 py-2 pr-4 pl-0 phone:gap-2.5",
  tool: "min-h-[60px] gap-3 px-4 py-2.5 phone:flex-wrap phone:gap-2.5 phone:px-3 phone:[&>.btn]:hidden phone:[&_.vx-art]:h-[46px] phone:[&_.vx-art]:w-[72px]",
};
export type RowKind = keyof typeof ROWS;
export const row = (kind: RowKind = "base") => `${ROW} ${ROWS[kind]}`;

/** The row's link: bold title over a muted line, both cut off with an ellipsis. */
const ROW_MAIN =
  "grid min-w-0 flex-1 gap-px text-ink no-underline [&_b]:truncate [&_b]:text-[14px] [&_b]:font-medium [&_small]:truncate [&_small]:text-[13px] [&_small]:text-ink-muted [&:hover_b]:text-brand-700";
const ROW_MAINS: Record<RowKind, string> = {
  base: "phone:basis-[calc(100%-44px)]",
  tight: "phone:basis-auto",
  flush: "phone:basis-auto",
  tool: "phone:basis-0 phone:[&_small]:line-clamp-2 phone:[&_small]:whitespace-normal",
};
export const rowMain = (kind: RowKind = "base") => `${ROW_MAIN} ${ROW_MAINS[kind]}`;

export const ROW_ICON = "grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-muted";

/** "★ 4.4 −0.1" */
export const RATING =
  "inline-flex items-baseline gap-1 text-[14px] font-semibold [&_svg]:text-warning-500 [&_i]:text-[12px] [&_i]:font-medium [&_i]:text-ink-subtle [&_i]:not-italic [&_i.up]:text-success-600 [&_i.down]:text-danger-600";

/** Link at the bottom of a card ("Tất cả 39 công cụ →"). */
export const CARD_FOOT = "flex items-center gap-1.5 border-t border-line px-4 py-3 text-[13px] font-medium text-ink-muted no-underline hover:text-brand-700";

/** Empty states: a full card with a title, text and actions, or one line with a button. */
export const EMPTY =
  "p-7 [&_h2]:mx-0 [&_h2]:mt-0 [&_h2]:mb-1.5 [&_h2]:[font:600_15px_var(--font-sans)] [&_p]:mx-0 [&_p]:mt-0 [&_p]:mb-4 [&_p]:max-w-[60ch] [&_p]:text-ink-muted";
export const EMPTY_SMALL = "flex items-center justify-between gap-3 p-4 [&_p]:m-0 [&_p]:text-ink-muted";

/** Loading placeholder: shimmering bars (§2: skeletons, not spinners). Children are empty <span>s. */
export const SKELETON =
  "grid gap-3 p-4 [&_span]:block [&_span]:h-3.5 [&_span]:rounded-md [&_span]:bg-[linear-gradient(90deg,var(--color-sunken)_25%,color-mix(in_srgb,var(--color-sunken)_40%,var(--color-surface))_50%,var(--color-sunken)_75%)] [&_span]:bg-size-[200%_100%] [&_span]:animate-[sk-shine_1.4s_linear_infinite] [&_span:nth-child(2n)]:w-[72%] [&_span:nth-child(3n)]:w-[86%]";

/** A titled panel (usage charts, billing prices and activity): header row with a small note or link on the right. */
export const PANEL = "grid min-w-0 content-start rounded-xl border border-(--line) bg-(--surface) px-5 py-[18px] shadow-none [&_header]:flex [&_header]:items-baseline [&_header]:justify-between [&_header]:gap-2 [&_header_:is(small,a)]:text-[12.5px] [&_header_:is(small,a)]:text-(--muted) [&_header_a]:no-underline [&_header_a:hover]:text-(--ink)";

// Free design tools (menu board, banner): the form on the left, a sticky preview on the right.
export const TOOL_LAYOUT = "grid grid-cols-[minmax(0,1fr)_minmax(320px,430px)] [align-items:start] gap-[18px] mid:grid-cols-[1fr]";
export const TOOL_PREVIEW = "sticky top-[84px] grid gap-3 rounded-[22px] border border-(--line) bg-(--surface) p-4 mid:static";

/** Round colour swatches (menu board, QR code) and the "+" picker after them. */
export const COLOR_ROW = "flex flex-wrap items-center gap-2.5";
export const colorDot = (on: boolean) => `size-9 cursor-pointer rounded-full border-[3px] border-(--surface) ${on ? "shadow-[0_0_0_3px_var(--ink)]" : "shadow-[0_0_0_1px_var(--line-strong)]"}`;
export const COLOR_PICK = "relative grid size-9 cursor-pointer place-items-center rounded-full border-[1.5px] border-dashed border-(--line-strong) font-extrabold text-(--muted) [&_input]:absolute [&_input]:inset-0 [&_input]:cursor-pointer [&_input]:opacity-0";

/** A small segmented switch (7 / 30 / 90 days). */
export const SEG = "inline-flex rounded-full border border-(--line-strong) bg-(--field) p-[3px]";
export const segBtn = (on: boolean) => `cursor-pointer rounded-full border-0 px-3.5 py-1.5 [font:600_13px_var(--text)] ${on ? "bg-(--ink) text-(--on-ink)" : "bg-transparent text-(--muted)"}`;

/** A row of option cards (photo look, QR kind, banner layout…): name in bold, a short hint under it. */
export const OPTIONS = "grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5";
export const option = (on: boolean, onStyle = "border-(--ink) shadow-[0_0_0_3px_color-mix(in_srgb,var(--ink)_10%,transparent)]") =>
  `grid cursor-pointer justify-items-start gap-1 rounded-[14px] border-[1.5px] bg-(--field) p-3 text-left [font:inherit] text-(--ink) [transition:border-color_.15s,box-shadow_.15s] disabled:cursor-not-allowed disabled:opacity-45 [&_b]:text-[14px] [&_small]:text-[12.5px] [&_small]:leading-[1.35] [&_small]:text-(--muted) ${on ? onStyle : "border-(--line) hover:border-(--line-strong)"}`;
