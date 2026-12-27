/** Coordinates are fractions of the displayed, rotated PDF page, from top left. */
export interface PageTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
  fontName?: string;
  fontSize?: number;
}
export interface PreparedPage {
  number: number;
  width: number;
  height: number;
  text: string;
  items: PageTextItem[];
  kind: "content" | "answers" | "uncertain";
  source: "text" | "ocr";
  image: Blob;
  warnings: string[];
  words?: PageTextItem[];
  numberMarkers?: PageTextItem[];
  numberLayerVersion?: string;
  preparationPurpose?: "textbook" | "workbook";
}
export interface Region {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface ProblemCandidate {
  number: number;
  page: number;
  unit: "";
  text: string;
  regions: Region[];
  confidence: number;
  confirmed: false;
  source: "text" | "ocr";
  sharedRegionCount?: number;
}

export interface SharedContextCheck {
  page: number;
  startNumber: number;
  endNumber: number;
  region: Region;
  linkedNumbers: number[];
  missingNumbers: number[];
  status: "complete" | "partial" | "unmatched";
}

const NUMBER =
  /^\s*(?:(?:문제|Question|Q)\s*)?(\d{1,4})\s*(?:[.．](?!\d)|\)|번(?:\s|$))\s*(.*)$/i;
const BARE = /^\s*(\d{1,4})\s*$/;
const NUMERIC_CELL = /^\s*\d+[.)．]?\s*$/;
const RANGE =
  /^(?:\s*[\[［【(（|｜]|\s*(?:Questions?|문항)\s+)\s*(\d{1,4})\s*[~～\-–—]\s*(\d{1,4})\s*[\]］】)）|｜]?/i;
const BARE_RANGE = /^(\d{1,4})\s*[~～\-–—]\s*(\d{1,4})(?=\s|$)/;
const BRACKETED_RANGE =
  /^[\[［【(（|｜]\s*\d{1,4}\s*[~～\-–—]\s*\d{1,4}\s*[\]］】)）|｜]/;
const ANSWERS =
  /^\s*(?:정답\s*(?:(?:과|및|[·ㆍ/])\s*해설|해설)?|빠른\s*정답|해답|해설(?:지)?|정답표|Answers?(?:\s*(?:key|sheet))?|Solutions?(?:\s+(?:and\s+)?(?:answers?|explanations?))?)(?:\s*[:：-].*|\s*\d+|\s*)$/i;
const ANSWER_ENTRY =
  /^\s*\d{1,4}\s*(?:[.)．]|번)\s*(?:[①-⑤A-EＯＸOX×○]|[-+]?\d+(?:\.\d+)?)(?:\s*[,;]\s*(?:[①-⑤A-EＯＸOX×○]|[-+]?\d+(?:\.\d+)?))*\s*$/i;
const CHOICE_ANSWER_ENTRY =
  /^\s*\d{1,4}\s*(?:[.)．]|번)\s*[①-⑤A-EＯＸOX×○](?:\s*[,;]\s*[①-⑤A-EＯＸOX×○])*\s*$/i;
const NEXT =
  /continued\s+on\s+(?:the\s+)?next\s+page|다음\s*(?:쪽|페이지).{0,8}(?:계속|이어)|뒷면에\s*계속/i;
const CONTINUED =
  /^\s*[\[(]?(?:continued\b|계속(?:\s|[\])]|$)|앞\s*(?:쪽|페이지).{0,8}(?:계속|이어))/i;
const clamp = (value: number, low = 0, high = 1) =>
  Math.max(low, Math.min(high, value));
const right = (item: PageTextItem) => item.x + item.width;
const bottom = (item: PageTextItem) => item.y + item.height;
const order = (a: PageTextItem, b: PageTextItem) => a.y - b.y || a.x - b.x;

/** Rejoin an explicit passage heading without joining ordinary numeric cells. */
function joinRangeHeadings(lines: PageTextItem[]): PageTextItem[] {
  const consumed = new Set<PageTextItem>();
  const headings = new Map<PageTextItem, PageTextItem>();
  for (const opener of lines) {
    if (!/^[\[［【(（|｜]\s*(?:\d{1,4}\s*(?:[~～\-–—]\s*)?)?$/.test(opener.text) || consumed.has(opener)) continue;
    const neighbours = lines.filter((line) =>
      line !== opener && line.x >= right(opener) - .002 &&
      Math.abs(line.y - opener.y) < Math.max(.004, opener.height * .45),
    ).sort((a, b) => a.x - b.x);
    const fragments = [opener];
    let heading = { ...opener };
    for (const part of neighbours.slice(0, 4)) {
      if (consumed.has(part) || part.x - right(heading) > .015) break;
      fragments.push(part);
      heading = {
        ...heading,
        text: heading.text + " " + part.text,
        width: right(part) - opener.x,
        height: Math.max(bottom(heading), bottom(part)) - opener.y,
      };
      if (!BRACKETED_RANGE.test(heading.text)) continue;
      headings.set(opener, heading);
      for (const fragment of fragments.slice(1)) consumed.add(fragment);
      break;
    }
  }
  return lines.filter((line) => !consumed.has(line)).map((line) => headings.get(line) ?? line);
}

/** Keep table cells separate; join adjacent fragments of an ordinary text line. */
function textLines(items: PageTextItem[]): PageTextItem[] {
  const fragments = items
    .filter((item) => item.text.trim() &&
      [item.x, item.y, item.width, item.height].every(Number.isFinite))
    .map((item) => ({ ...item, text: item.text.trim() }))
    .sort(order);
  const lines: PageTextItem[] = [];
  // Generic line joining skips numeric cells, which can move the separator
  // across a narrow number in a split range heading.
  for (const item of joinRangeHeadings(fragments)) {
    const previous = lines.findLast(
      (l) =>
        Math.abs(l.y - item.y) <
          Math.max(0.004, Math.min(l.height, item.height) * 0.5) &&
        item.x >= right(l) - 0.002 &&
        item.x - right(l) < Math.max(0.025, item.height * 1.5) &&
        !NUMERIC_CELL.test(l.text) &&
        !NUMERIC_CELL.test(item.text),
    );
    if (previous) {
      previous.text += `${item.x - right(previous) > 0.003 ? " " : ""}${item.text}`;
      previous.width = Math.max(right(previous), right(item)) - previous.x;
      previous.height = Math.max(bottom(previous), bottom(item)) - previous.y;
      previous.confidence = Math.min(
        previous.confidence ?? 1,
        item.confidence ?? 1,
      );
    } else lines.push(item);
  }
  return lines
    .sort(order)
    .filter((l) => !(l.y > 0.94 && /^[\s\-–—]*\d{1,4}[\s\-–—]*$/.test(l.text)));
}

function pageKind(
  lines: PageTextItem[],
  fallback: PreparedPage["kind"],
  previousAnswers = false,
): PreparedPage["kind"] {
  if (
    fallback === "answers" ||
    lines.some(
      (l) =>
        l.y < 0.2 &&
        (ANSWERS.test(l.text) || ANSWERS.test(l.text.replace(/\s/g, ""))),
    )
  )
    return "answers";
  if (
    lines.length >= 3 &&
    lines.filter((l) => CHOICE_ANSWER_ENTRY.test(l.text)).length >=
      lines.length * 0.8
  )
    return "answers";
  // A continued key is excluded only when the preceding page is itself a key.
  if (
    previousAnswers &&
    lines.length >= 3 &&
    lines.filter((l) => ANSWER_ENTRY.test(l.text)).length >= lines.length * 0.8
  )
    return "answers";
  return fallback;
}

interface Anchor {
  number: number;
  line: PageTextItem;
  bare: boolean;
  column: number;
}
interface Shared {
  start: number;
  end: number;
  column: number;
  top: number;
  region: Region;
  text: string;
  fullWidth: boolean;
}
interface Layout {
  page: PreparedPage;
  lines: PageTextItem[];
  anchors: Anchor[];
  columns: [number, number][];
  shared: Shared[];
  kind: PreparedPage["kind"];
}

const QUESTION_INTENT = /[?？]|(?:구하|고르|쓰|적으|답하|서술하|계산하|찾으|선택하|설명하|비교하|확인하|판단하|읽으|보|연결하)(?:시오|세요|라)|(?:첫|다음|둘째|새로운|왼쪽|오른쪽|번째)\s*문제|\b(?:find|solve|calculate|choose|select|determine|explain|what|which|how|why|fill|complete|write|read|answer)\b/i;
const EXPLICIT_MARKER = /^\s*(?:문제|문항|Question|Q)\s*(\d{1,4})(?:[.:．)]|\s|$)\s*(.*)$/i;
const CHOICE = /^\s*([①-⑤])(?:\s|[가-힣A-Za-z(]|$)/;
const BOX_ENTRY = /^\s*(?:[ㄱ-ㅎ][.)．]|[㉠-㉻][.)．])/;
const BOX_HEADING = /^\s*[<〈《\[【(]?\s*보\s*기\s*[>〉》\]】)]?\s*$/;

/** PDF textbooks often use a separate, large font for isolated number badges.
 * Confirm the style from multiple actual badges on a page, then reuse it on
 * other pages. Local coordinates and an adjacent stem remain mandatory. */
function badgeStyle(line: PageTextItem, lines: PageTextItem[]): string | undefined {
  if (!line.fontName || !/^\d{2,3}$/.test(line.text) || +line.text < 1 ||
      line.y < .045 || line.y > .92 || line.width > .075) return;
  const stem = lines.some((body) =>
    body !== line && body.x >= line.x - .012 && body.x < right(line) + .05 &&
    body.y >= line.y - .009 && body.y < line.y + .053 &&
    body.width > .09 && line.height >= body.height * 1.2 &&
    /[가-힣]{2,}|[a-z]{4,}/i.test(body.text) &&
    !CHOICE.test(body.text) && !BOX_ENTRY.test(body.text) && !marker(body),
  );
  if (stem) return line.fontName;
}

function trustedBadgeStyles(layouts: Layout[]): Set<string> {
  const styles = new Set<string>();
  for (const layout of layouts) {
    if (layout.kind === "answers") continue;
    const byFont = new Map<string, PageTextItem[]>();
    for (const line of layout.lines) {
      const style = badgeStyle(line, layout.lines);
      if (style) byFont.set(style, [...(byFont.get(style) ?? []), line]);
    }
    for (const [font, badges] of byFont) {
      if (badges.some((a) => badges.some((b) => a !== b &&
        Math.abs(a.x - b.x) < .027 && Math.abs(a.y - b.y) > .07 &&
        Math.abs(+a.text - +b.text) === 1))) styles.add(font);
    }
  }
  return styles;
}

function marker(line:PageTextItem): {number:number;tail:string;bare:boolean;explicit:boolean}|undefined {
  const explicit=EXPLICIT_MARKER.exec(line.text),normal=NUMBER.exec(line.text);
  const circle=/^\s*([①-⑳])\s*(.*)$/.exec(line.text);
  const separated=/^\s*(\d{1,4})(?:\s+(.+)|([^\d\s.]{1,5}))?\s*$/.exec(line.text);
  const m=explicit||normal||separated;
  if(circle)return{number:circle[1].charCodeAt(0)-'①'.charCodeAt(0)+1,tail:circle[2],bare:false,explicit:false};
  if(!m||+m[1]<1)return;
  return{number:+m[1],tail:m[2]||'',bare:!!separated&&!explicit&&!normal||NUMERIC_CELL.test(line.text),explicit:!!explicit};
}
function findAnchors(lines: PageTextItem[], badgeStyles: ReadonlySet<string> = new Set()): Anchor[] {
  const candidates: Anchor[] = [];
  const badges = lines.filter((line) => line.fontName && badgeStyles.has(line.fontName) && badgeStyle(line, lines));
  if (badges.length) {
    // Numbered choices and table cells can have the same left edge, but they
    // do not share the badge font. Explicit labels can coexist on this page.
    return [...badges, ...lines.filter((line) => EXPLICIT_MARKER.test(line.text))]
      .map((line) => ({ number: marker(line)!.number, line, bare: badges.includes(line), column: 0 }));
  }
  for (const line of lines) {
    if (RANGE.test(line.text) || BOX_ENTRY.test(line.text)) continue;
    const parsed=marker(line);if(!parsed)continue;
    if(parsed.bare&&(line.y<.035||line.y>.91))continue;
    const aligned=lines.filter(other=>other!==line&&other.x>=line.x-.025&&other.x<=line.x+.09&&other.y>line.y+line.height*.55&&other.y-line.y<Math.max(.055,line.height*3.2)).sort(order);
    const stop=aligned.findIndex(other=>!!marker(other));
    const below=(stop<0?aligned:aligned.slice(0,stop)).slice(0,4);
    const beside=lines.filter(other=>other!==line&&other.x>=right(line)-.001&&other.x-right(line)<.09&&Math.abs(other.y-line.y)<Math.max(.004,line.height*.7));
    const context=[parsed.tail,...beside.map(l=>l.text),...below.map(l=>l.text)].join(' ');
    const firstProse=below.find(l=>/[A-Za-z가-힣]/.test(l.text)&&l.text.length>=4);
    // A circled label inside a choice grid can borrow the next stem's
    // question wording. Require question wording on its own line.
    if (CHOICE.test(line.text) && !QUESTION_INTENT.test(parsed.tail)) continue;
    const prominent=parsed.bare&&parsed.number>=10&&firstProse&&line.height>=firstProse.height*1.18&&Math.abs(firstProse.x-line.x)<.035;
    if(!parsed.explicit&&!QUESTION_INTENT.test(context)&&!prominent)continue;
    // Numeric fragments need an actual nearby stem, never alignment alone.
    if(parsed.bare&&!beside.length&&!firstProse)continue;
    candidates.push({number:parsed.number,line,bare:parsed.bare,column:0});
  }
  // An observed marker may survive bad stem OCR when two nearby question
  // numbers corroborate its style/column. Never synthesize a missing number.
  const proven=[...candidates];
  for(const line of lines){const p=marker(line);if(!p?.bare||line.y<.035||line.y>.91||candidates.some(a=>a.line===line))continue;
    const neighbours=proven.filter(a=>a.number!==p.number&&Math.abs(a.number-p.number)<=2);
    if(new Set(neighbours.map(a=>a.number)).size>=2&&neighbours.some(a=>Math.abs(a.line.x-line.x)<.03&&line.height>=a.line.height*.75&&line.height<=a.line.height*1.6))candidates.push({number:p.number,line,bare:true,column:0});
  }
  const unique:Anchor[]=[];
  const overlaps=(a:Anchor,b:Anchor)=>Math.abs(a.line.x-b.line.x)<.025&&Math.abs(a.line.y-b.line.y)<Math.max(.009,Math.min(a.line.height,b.line.height)*.8);
  const support=(a:Anchor)=>new Set(candidates.filter(b=>!overlaps(a,b)&&b.number!==a.number&&Math.abs(b.number-a.number)<=5).map(b=>b.number)).size;
  for(const candidate of candidates.sort((a,b)=>support(b)-support(a)||(b.line.confidence??1)-(a.line.confidence??1)))if(!unique.some(a=>overlaps(a,candidate)))unique.push(candidate);
  return unique.filter(a=>!(a.number<=10&&unique.some(outer=>outer!==a&&outer.line.y<a.line.y-.006&&a.line.x-outer.line.x>.012&&a.line.x-outer.line.x<.18)));
}

function columns(layout: Layout): void {
  const xs = layout.anchors.map((a) => a.line.x).sort((a, b) => a - b);
  let split: number | undefined;
  let largestGap = 0.27;
  for (let i = 0; i < xs.length - 1; i++) {
    const gap = xs[i + 1] - xs[i];
    if (gap <= largestGap) continue;
    largestGap = gap;
    const leftEnds = layout.lines
      .filter((l) => l.x <= xs[i] + 0.025 && right(l) < xs[i + 1] - 0.015)
      .map(right);
    const edge = Math.max(xs[i] + gap * 0.65, ...leftEnds);
    split = clamp((edge + xs[i + 1]) / 2, xs[i] + 0.04, xs[i + 1] - 0.015);
  }
  layout.columns =
    split === undefined
      ? [[0, 1]]
      : [
          [0, split],
          [split, 1],
        ];
  for (const a of layout.anchors)
    a.column = layout.columns.findIndex(
      ([l, r]) => a.line.x >= l && a.line.x < r,
    );
  layout.anchors.sort((a, b) => a.column - b.column || order(a.line, b.line));
}

function area(
  layout: Layout,
  column: number,
  top: number,
  end: number,
  fullWidth = false,
): { region: Region; text: string } {
  const [left, rightEdge] = fullWidth ? [0, 1] : layout.columns[column];
  const inColumn = (line: PageTextItem) => line.x >= left && line.x < rightEdge;
  const lastChoice = layout.lines.findLast(
    (line) => inColumn(line) && line.y >= top && line.y < end && CHOICE.test(line.text),
  );
  const footer = layout.lines.find((line) =>
    line.y > .9 && line.y > top + .025 && line.y < end &&
    (!lastChoice || line.y - .008 > bottom(lastChoice)) &&
    !layout.anchors.some((anchor) => anchor.line === line) &&
    (BARE.test(line.text) || /^\d{1,4}\s+[^\d]/.test(line.text) || /\s\d{1,4}$/.test(line.text)),
  );
  if (footer) end = footer.y - .004;
  const y = clamp(top - 0.007),
    y1 = clamp(Math.max(y + 0.01, end - 0.004));
  // Full column bands preserve diagrams, equations and tables omitted by OCR.
  const region = {
    page: layout.page.number,
    x: left,
    y,
    w: rightEdge - left,
    h: y1 - y,
  };
  const text = layout.lines
    .filter(
      (l) =>
        l.x < rightEdge - 0.002 &&
        right(l) > left + 0.002 &&
        l.y >= top - 0.003 &&
        l.y < end - 0.002,
    )
    .map((l) => l.text)
    .join("\n");
  return { region, text };
}

function detectPage(layout: Layout, badgeStyles: Set<string>): ProblemCandidate[] {
  if (layout.kind === "answers") return [];
  layout.anchors = findAnchors(layout.lines, badgeStyles);
  layout.lines=layout.lines.filter(line=>{const parsed=marker(line);return !parsed||!layout.anchors.some(a=>a.number!==parsed.number&&Math.abs(a.line.x-line.x)<.025&&Math.abs(a.line.y-line.y)<Math.max(.009,Math.min(a.line.height,line.height)*.8));});
  columns(layout);
  const rangeStarts: { column: number; top: number }[] = [];
  for (const line of layout.lines) {
    const explicit = RANGE.exec(line.text);
    const match = explicit ?? BARE_RANGE.exec(line.text);
    if (
      !match ||
      +match[1] < 1 ||
      +match[2] < +match[1] ||
      +match[2] - +match[1] > 50
    )
      continue;
    const column = Math.max(
      0,
      layout.columns.findIndex(([l, r]) => line.x >= l && line.x < r),
    );
    if (!explicit) {
      // Drawn delimiters can be absent from the text layer. Verify the range
      // against the first following question's badge font and alignment.
      const next = layout.anchors.find((a) => a.column === column && a.line.y > line.y);
      if (+match[1] === +match[2] || !line.fontName || next?.number !== +match[1] ||
          next.line.fontName !== line.fontName || Math.abs(next.line.x - line.x) > .025)
        continue;
    }
    rangeStarts.push({ column, top: line.y });
    // A passage can end a column or page before its first question appears.
    const first = layout.anchors.find(
      (a) => a.column === column && a.line.y > line.y,
    )?.line.y ?? .975;
    const fullWidth =
      layout.columns.length > 1 &&
      layout.lines.some(
        (l) =>
          l.y >= line.y &&
          l.y < first &&
          l.x < layout.columns[column][1] - 0.013 &&
          right(l) > layout.columns[column][1] + 0.013,
      );
    const crop = area(layout, column, line.y, first, fullWidth);
    layout.shared.push({
      start: +match[1],
      end: +match[2],
      column,
      top: line.y,
      ...crop,
      fullWidth,
    });
  }
  return layout.anchors.map((anchor) => {
    const after = layout.anchors
      .filter(
        (a) =>
          a.column === anchor.column &&
          a.line.y > anchor.line.y + Math.max(0.005, anchor.line.height / 2),
      )
      .map((a) => a.line.y);
    after.push(
      ...rangeStarts
        .filter((s) => s.column === anchor.column && s.top > anchor.line.y)
        .map((s) => s.top),
    );
    const crop = area(
      layout,
      anchor.column,
      anchor.line.y,
      Math.min(0.975, ...after),
    );
    return {
      number: anchor.number,
      page: layout.page.number,
      unit: "",
      text: crop.text,
      regions: [crop.region],
      confidence: Math.min(
        layout.page.source === "ocr" ? 0.58 : 0.76,
        anchor.line.confidence ?? 1,
        anchor.bare ? 0.6 : 1,
        layout.kind === "uncertain" ? 0.45 : 1,
      ),
      confirmed: false,
      source: layout.page.source,
      sharedRegionCount: 0,
    };
  });
}

function continuationStart(lines: PageTextItem[], previous: ProblemCandidate | undefined) {
  const first = lines.find((line) => line.y >= .045);
  if (!first || !previous) return;
  const nextChoice = CHOICE.exec(first.text)?.[1];
  const priorLines = previous.text.split("\n");
  const priorChoices = priorLines.flatMap((line) => CHOICE.exec(line)?.[1] ?? []);
  const lastChoice = priorChoices.at(-1);
  if (nextChoice && lastChoice && nextChoice.charCodeAt(0) === lastChoice.charCodeAt(0) + 1) return first;
  if (BOX_ENTRY.test(first.text) && /[\[<〈]\s*보기\s*[\]>〉]|보기에서/.test(previous.text) &&
      (priorLines.some((line) => BOX_HEADING.test(line)) || !priorChoices.length)) return first;
}

/** Finds review candidates from observed markers; never fills missing numbers. */
export function analyzeProblemLayout(pages: PreparedPage[], chapterStarts: number[] = []): {
  problems: ProblemCandidate[];
  sharedContextChecks: SharedContextCheck[];
} {
  const questions: ProblemCandidate[] = [];
  const sharedContextChecks: SharedContextCheck[] = [];
  let active: { shared: Shared; check: SharedContextCheck; lastNumber: number } | undefined;
  const layouts: Layout[] = [];
  for (const page of [...pages].sort((a, b) => a.number - b.number)) {
    const lines = textLines([...page.items,...(page.numberMarkers??[])]);
    const previous = layouts.at(-1);
    layouts.push({
      page,
      lines,
      anchors: [],
      columns: [[0, 1]],
      shared: [],
      kind: pageKind(
        lines,
        page.kind,
        previous?.page.number === page.number - 1 && previous.kind === "answers",
      ),
    });
  }
  const styles = trustedBadgeStyles(layouts);
  const starts = new Set(chapterStarts);
  for (const [index, layout] of layouts.entries()) {
    const previous = layouts[index - 1];
    const page = layout.page, lines = layout.lines;
    const candidates = detectPage(layout, styles);
    if (layout.columns.length === 2) {
      const firstRight = layout.anchors.findIndex((anchor) => anchor.column === 1);
      if (firstRight > 0) {
        const lastLeft = candidates[firstRight - 1];
        const boundary = layout.anchors[firstRight].line.y;
        const topRight = lines.filter((line) => line.x >= layout.columns[1][0] && line.y < boundary - .005);
        const first = continuationStart(topRight, lastLeft);
        if (first) {
          const continuation = area(layout, 1, first.y, boundary);
          lastLeft.regions.push(continuation.region);
          lastLeft.text += `\n${continuation.text}`;
          lastLeft.confidence = Math.min(lastLeft.confidence, .6);
        }
      }
    }
    if (
      previous &&
      previous.page.number === page.number - 1 &&
      !starts.has(page.number) &&
      previous.kind !== "answers" &&
      layout.kind !== "answers"
    ) {
      const priorPageNumber = previous.page.number;
      const last = questions
        .filter((q) => q.regions.at(-1)?.page === priorPageNumber)
        .at(-1);
      const boundary = Math.min(
        0.975,
        ...layout.anchors.filter((a) => a.column === 0).map((a) => a.line.y),
      );
      const topLines = lines.filter(
        (l) => l.x < layout.columns[0][1] && l.y < boundary - 0.005,
      );
      const firstContent = continuationStart(topLines, last);
      if (
        last &&
        topLines.length &&
        (NEXT.test(last.text) || CONTINUED.test(topLines[0].text) || firstContent)
      ) {
        const continuation = area(layout, 0, (firstContent ?? topLines[0]).y, boundary);
        last.regions.push(continuation.region);
        last.text += `\n${continuation.text}`;
        last.confidence = Math.min(last.confidence, 0.6);
      }
    }
    if (previous && (previous.page.number !== page.number - 1 ||
        starts.has(page.number) || previous.kind === "answers" || layout.kind === "answers"))
      active = undefined;
    // Traverse printed reading order once. A new range, numbering reset,
    // chapter or skipped page closes the previous passage's scope.
    const events: { column: number; top: number; shared?: Shared; question?: ProblemCandidate }[] = [
      ...layout.shared.map(shared => ({ column: shared.column, top: shared.top, shared })),
      ...candidates.map((question, i) => ({
        column: layout.anchors[i].column, top: layout.anchors[i].line.y, question,
      })),
    ];
    events.sort((a, b) => a.column - b.column || a.top - b.top);
    for (const event of events) {
      if (event.shared) {
        const shared = event.shared;
        const check: SharedContextCheck = {
          page: page.number, startNumber: shared.start, endNumber: shared.end,
          region: { ...shared.region }, linkedNumbers: [], missingNumbers: [], status: "unmatched",
        };
        sharedContextChecks.push(check);
        active = { shared, check, lastNumber: shared.start - 1 };
        continue;
      }
      const question = event.question;
      if (!question || !active) continue;
      if (question.number < active.shared.start || question.number > active.shared.end ||
          question.number <= active.lastNumber) {
        active = undefined;
        continue;
      }
      question.regions.unshift({ ...active.shared.region });
      question.sharedRegionCount = 1;
      question.text = `${active.shared.text}\n${question.text}`;
      if (active.shared.region.page !== page.number)
        question.confidence = Math.min(question.confidence, .6);
      active.check.linkedNumbers.push(question.number);
      active.lastNumber = question.number;
      if (question.number === active.shared.end) active = undefined;
    }
    questions.push(...candidates);
  }
  for (const check of sharedContextChecks) {
    check.missingNumbers = Array.from(
      { length: check.endNumber - check.startNumber + 1 }, (_, i) => check.startNumber + i,
    ).filter(number => !check.linkedNumbers.includes(number));
    check.status = "complete";
    if (check.missingNumbers.length)
      check.status = check.linkedNumbers.length ? "partial" : "unmatched";
  }
  return { problems: questions, sharedContextChecks };
}

/** Compatibility entry point for callers that only need the extracted questions. */
export function detectProblems(pages: PreparedPage[], chapterStarts: number[] = []): ProblemCandidate[] {
  return analyzeProblemLayout(pages, chapterStarts).problems;
}

export { clamp, order, textLines, pageKind, findAnchors };
