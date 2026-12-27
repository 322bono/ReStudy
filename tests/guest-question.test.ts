import { expect, it } from "vitest";
import { questionLabel } from "../src/features/guest/question";

it.each(["1. Find the force", "01) Find x", "1번 다음 중", "Q1. Find x", "1\nFind x"])(
  "preserves the original marker in %s", (text) => {
    expect(questionLabel({number: 1, text})).toBe(text);
  }
);
it.each(["Find x", "1.5 kg", "11. Another label"])("adds a missing marker to %s", (text) => {
  expect(questionLabel({number: 1, text})).toBe("1. " + text);
});
