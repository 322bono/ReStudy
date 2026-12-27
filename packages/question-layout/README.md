# restudy-question-layout

Detect question numbers and crop regions on Korean and English worksheets from positioned text. The same code powers RE:STUDY. This ES module has no runtime dependencies. Use Node 22+ or a modern browser. Supply text boxes from a PDF reader or OCR engine separately.

From the repository root, run `npm ci`, then `npm pack ./packages/question-layout`. In your project install the resulting archive with `npm install /path/to/restudy-question-layout-1.0.0.tgz`.

```js
import { detectProblems } from "restudy-question-layout";

const items = ["1. Find the area of the circle.", "2. 삼각형의 넓이를 구하시오."].map(
  (text, i) => ({ text, x: .08, y: .12 + i * .4, width: .4, height: .025 })
);
const page = {
  number: 1, width: 600, height: 800, items,
  text: items.map(i => i.text).join("\n"), kind: "content",
  source: "text", image: new Blob(), warnings: []
};
console.log(detectProblems([page]).map(q => q.number)); // [1, 2]
```

Use one-based page numbers. Normalize x and width by displayed page width, y and height by displayed page height, measured from the top left after rotation. The layout algorithm only reads text and geometry. The image placeholder can be empty. Pass chapter start page numbers as a second argument to separate numbering sequences. Use `analyzeProblemLayout` for shared passage checks.

Each candidate includes a number, page, text, confidence and regions with normalized x, y, w and h. Candidates start unconfirmed. Check tables, ambiguous number labels and continuation pages against the original. MIT licensed.
