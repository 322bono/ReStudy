import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import GuestWorkspace from "../src/pages/GuestWorkspace";
import { messages } from "../src/features/guest/locale";

describe("guest workspace localization", () => {
  it("has matching, non-empty message keys", () => {
    expect(Object.keys(messages.ko).sort()).toEqual(
      Object.keys(messages.en).sort(),
    );
    expect(Object.values(messages.ko).every(Boolean)).toBe(true);
    expect(Object.values(messages.en).every(Boolean)).toBe(true);
  });
  it("renders an English local workspace without a cloud account", () => {
    const markup = renderToStaticMarkup(
      <GuestWorkspace language="en" onLanguage={() => {}} />,
    );
    expect(markup).toContain("Study from your own PDFs.");
    expect(markup).toContain("Your PDFs and notes stay in this browser.");
    expect(markup).not.toContain("Sign in to cloud");
  });
  it("renders Korean and the optional account entry point", () => {
    const markup = renderToStaticMarkup(
      <GuestWorkspace language="ko" onLanguage={() => {}} onLogin={() => {}} />,
    );
    expect(markup).toContain("나만의 PDF로 공부하세요.");
    expect(markup).toContain("클라우드 로그인");
  });
});
