import test from "node:test";
import assert from "node:assert/strict";
import {detectProblems} from "restudy-question-layout";

const items = ["1. Find the area of the circle.", "2. 삼각형의 넓이를 구하시오."].map(
  (text, i) => ({text, x: .08, y: .12 + i * .4, width: .4, height: .025})
);
const page = {number: 1, width: 600, height: 800, items, text: items.map(i => i.text).join("\n"),
  source: "text", kind: "content", image: new Blob(), warnings: []};
test("mixed language page produces unconfirmed regions", () => {
  const result = detectProblems([page]);
  assert.deepEqual(result.map(q => q.number), [1,2]);
  assert.ok(result.every(q => !q.confirmed && q.regions[0].page === 1));
});
test("empty input", () => assert.deepEqual(detectProblems([]), []));
