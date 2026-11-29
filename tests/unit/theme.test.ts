import { describe, expect, it } from "vitest";
import {
  validateTheme,
  validateThemeSnapshot,
  type ThemeToken,
} from "../../src/shared/theme";

const tokens: ThemeToken[] = [
  "canvas",
  "subtle",
  "border",
  "controlBorder",
  "text",
  "muted",
  "accent",
  "accentText",
  "focusRing",
  "hover",
  "selection",
  "addedBackground",
  "deletedBackground",
  "addedGutter",
  "deletedGutter",
  "addedWord",
  "deletedWord",
  "addedText",
  "deletedText",
  "hunkBackground",
  "hunkText",
  "commentBackground",
  "commentBorder",
  "blockerForeground",
  "blockerBackground",
  "majorForeground",
  "majorBackground",
  "minorForeground",
  "minorBackground",
  "nitForeground",
  "nitBackground",
  "suggestionForeground",
  "suggestionBackground",
  "questionForeground",
  "questionBackground",
];

const validTheme = {
  schemaVersion: 1,
  name: "Sample",
  base: "github-light",
  colors: Object.fromEntries(tokens.map((token) => [token, "#ffffff"])),
};

describe("theme contract validation", () => {
  it("accepts a complete closed theme token map", () => {
    expect(validateTheme(validTheme)).toMatchObject({ ok: true });
  });

  it("rejects missing tokens, unknown tokens and CSS values", () => {
    const missing = { ...validTheme, colors: { ...validTheme.colors } };
    delete missing.colors.canvas;
    const unknown = {
      ...validTheme,
      colors: { ...validTheme.colors, arbitraryCss: "#ffffff" },
    };
    const unsafe = {
      ...validTheme,
      colors: { ...validTheme.colors, canvas: "url(https://example.test)" },
    };
    expect(validateTheme(missing)).toMatchObject({ ok: false });
    expect(validateTheme(unknown)).toMatchObject({ ok: false });
    expect(validateTheme(unsafe)).toMatchObject({ ok: false });
  });
});

it("rejects unknown theme fields and empty names", () => {
  expect(validateTheme({ ...validTheme, executable: "bad" }).ok).toBe(false);
  expect(validateTheme({ ...validTheme, name: "" }).ok).toBe(false);
});
it("validates snapshot schema, source and literal tokens", () => {
  const snapshot = {
    schemaVersion: 1,
    source: "vscode",
    colors: validTheme.colors,
    editorFontFamily: "Consolas",
    editorFontSize: 13,
  };
  expect(validateThemeSnapshot(snapshot).ok).toBe(true);
  expect(validateThemeSnapshot({ ...snapshot, schemaVersion: 2 }).ok).toBe(
    false,
  );
  expect(validateThemeSnapshot({ ...snapshot, source: "untrusted" }).ok).toBe(
    false,
  );
});

it("rejects array/object theme enums without coercion", () => {
  const snapshot = {
    schemaVersion: 1,
    source: "vscode",
    colors: validTheme.colors,
    editorFontFamily: "Consolas",
    editorFontSize: 13,
  };
  expect(validateTheme({ ...validTheme, base: ["github-light"] }).ok).toBe(
    false,
  );
  expect(validateThemeSnapshot({ ...snapshot, source: ["vscode"] }).ok).toBe(
    false,
  );
  expect(() =>
    validateTheme({ ...validTheme, base: { toString: null } }),
  ).not.toThrow();
  expect(() =>
    validateThemeSnapshot({ ...snapshot, source: { toString: null } }),
  ).not.toThrow();
});
