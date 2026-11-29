import type { Result } from "./result";
import { exactKeys, isStringEnum } from "./validation";

export type ThemeId =
  | "vscode"
  | "github-light"
  | "github-dark"
  | "bitbucket-light"
  | "bitbucket-dark"
  | "high-contrast";
export type HexColor = string;
export type ThemeSelection =
  | { readonly kind: "builtin"; readonly id: ThemeId }
  | { readonly kind: "custom"; readonly id: string };
export type ThemeToken =
  | "canvas"
  | "subtle"
  | "border"
  | "controlBorder"
  | "text"
  | "muted"
  | "accent"
  | "accentText"
  | "focusRing"
  | "hover"
  | "selection"
  | "addedBackground"
  | "deletedBackground"
  | "addedGutter"
  | "deletedGutter"
  | "addedWord"
  | "deletedWord"
  | "addedText"
  | "deletedText"
  | "hunkBackground"
  | "hunkText"
  | "commentBackground"
  | "commentBorder"
  | "blockerForeground"
  | "blockerBackground"
  | "majorForeground"
  | "majorBackground"
  | "minorForeground"
  | "minorBackground"
  | "nitForeground"
  | "nitBackground"
  | "suggestionForeground"
  | "suggestionBackground"
  | "questionForeground"
  | "questionBackground";

export interface ThemeDocument {
  readonly schemaVersion: 1;
  readonly name: string;
  readonly base: ThemeId;
  readonly colors: Readonly<Record<ThemeToken, HexColor>>;
}

export interface ThemeEnvironment {
  readonly kind: "light" | "dark" | "high-contrast" | "high-contrast-light";
  readonly editorFontFamily: string;
  readonly editorFontSize: number;
}

export interface ThemeSnapshot {
  readonly schemaVersion: 1;
  readonly source: ThemeId;
  readonly colors: Readonly<Record<ThemeToken, HexColor>>;
  readonly editorFontFamily: string;
  readonly editorFontSize: number;
}

export type ThemeColorMap = Readonly<Record<ThemeToken, HexColor>>;

export function validateTheme(input: unknown): Result<ThemeDocument> {
  const error = {
    code: "invalidInput" as const,
    messageKey: "theme.invalid",
    retryable: false,
  };
  if (typeof input !== "object" || input === null || Array.isArray(input))
    return { ok: false, error };
  const value = input as Record<string, unknown>;
  if (
    !exactKeys(value, ["schemaVersion", "name", "base", "colors"]) ||
    value.schemaVersion !== 1 ||
    typeof value.name !== "string" ||
    value.name.trim().length === 0 ||
    value.name.length > 256 ||
    !isStringEnum(value.base, [
      "vscode",
      "github-light",
      "github-dark",
      "bitbucket-light",
      "bitbucket-dark",
      "high-contrast",
    ]) ||
    typeof value.colors !== "object" ||
    value.colors === null ||
    Array.isArray(value.colors)
  )
    return { ok: false, error };
  const colors = value.colors as Record<string, unknown>;
  const keys = Object.keys(colors);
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
  if (
    keys.length !== tokens.length ||
    keys.some((key) => !tokens.includes(key as ThemeToken)) ||
    tokens.some(
      (token) =>
        typeof colors[token] !== "string" ||
        !/^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/.test(colors[token] as string),
    )
  ) {
    return { ok: false, error };
  }
  return { ok: true, value: value as unknown as ThemeDocument };
}

export function validateThemeSnapshot(input: unknown): Result<ThemeSnapshot> {
  const error = {
    code: "invalidInput" as const,
    messageKey: "theme.invalidSnapshot",
    retryable: false,
  };
  if (typeof input !== "object" || input === null || Array.isArray(input))
    return { ok: false, error };
  const value = input as Record<string, unknown>;
  const keys = Object.keys(value);
  if (
    keys.length !== 5 ||
    value.schemaVersion !== 1 ||
    !isStringEnum(value.source, [
      "vscode",
      "github-light",
      "github-dark",
      "bitbucket-light",
      "bitbucket-dark",
      "high-contrast",
    ]) ||
    !keys.includes("colors") ||
    !keys.includes("editorFontFamily") ||
    !keys.includes("editorFontSize") ||
    typeof value.editorFontFamily !== "string" ||
    value.editorFontFamily.length > 512 ||
    typeof value.editorFontSize !== "number" ||
    !Number.isFinite(value.editorFontSize) ||
    value.editorFontSize < 6 ||
    value.editorFontSize > 72
  ) {
    return { ok: false, error };
  }
  const theme = validateTheme({
    schemaVersion: 1,
    name: "snapshot",
    base: "vscode",
    colors: value.colors,
  });
  if (!theme.ok) return { ok: false, error };
  return { ok: true, value: value as unknown as ThemeSnapshot };
}
