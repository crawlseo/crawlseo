import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative, resolve } from "path";
import { describe, expect, it } from "vitest";

// Static guards for docs/design/system.md: one button, mono never on a
// button, colours only from the theme, IconMCP icons at one size, one icon
// per nav item. The theme file itself (app/globals.css) is where the raw
// values live.

const root = resolve(__dirname, "..");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const button = readFileSync(join(root, "components/ui/button.tsx"), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = [...sourceFiles(join(root, "app")), ...sourceFiles(join(root, "components"))];
const THEME = new Set(["app/globals.css"]);

/** Source without comments, so a colour named in a comment is not flagged. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Value of a custom property in globals.css, following var() references. */
function token(name: string): string {
  const match = css.match(new RegExp(`\\s${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`${name} is not declared`);
  const value = match[1].trim();
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  return ref ? token(ref[1]) : value;
}

describe("buttons", () => {
  it("has exactly four variants and three sizes", () => {
    const block = (name: string) => button.match(new RegExp(`\\n      ${name}: \\{([\\s\\S]*?)\\n      \\},`))?.[1] ?? "";
    const keys = (body: string) => [...body.matchAll(/^\s{8}(\w+):/gm)].map((m) => m[1]);
    expect(keys(block("variant"))).toEqual(["primary", "secondary", "ghost", "danger"]);
    expect(keys(block("size"))).toEqual(["sm", "md", "lg"]);
  });

  it("labels buttons in Inter, never mono or uppercase", () => {
    const base = button.match(/cva\(\s*"([^"]+)"/)?.[1] ?? "";
    expect(base).toContain("font-sans");
    expect(base).not.toMatch(/font-mono|font-data|mono-label|uppercase|tracking-/);
  });

  it("has no uppercase mono button anywhere", () => {
    // The mono-button utility is gone, and no button, link-as-button or
    // segment carries mono or uppercase classes.
    expect(css).not.toMatch(/mono-button/);
    for (const file of files) {
      const text = code(file);
      expect(text, relative(root, file)).not.toMatch(/mono-button/);
      for (const tag of text.matchAll(/<(button|Button)\b[^>]*>/g)) {
        expect(tag[0], relative(root, file)).not.toMatch(/mono-label|uppercase|font-mono/);
      }
      for (const call of text.matchAll(/buttonVariants\([^)]*\)[^"}]*"[^"]*"/g)) {
        expect(call[0], relative(root, file)).not.toMatch(/mono-label|uppercase|font-mono/);
      }
    }
  });
});

describe("colours", () => {
  it("come from the theme: no hex, rgb, hsl or palette classes outside it", () => {
    for (const file of files) {
      const rel = relative(root, file);
      if (THEME.has(rel)) continue;
      const text = code(file);
      // Hex colours (an HTML entity such as &#8211; is not one).
      const hex = [...text.matchAll(/(?<![&\w])#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]);
      const allowed = ALLOWED_LITERALS[rel] ?? [];
      expect(hex.filter((h) => !allowed.includes(h.toLowerCase())), rel).toEqual([]);
      expect(text, rel).not.toMatch(/\b(rgba?|hsla?|oklch)\(/);
      // Tailwind's default palette and arbitrary colour values.
      expect(text, rel).not.toMatch(
        /\b(bg|text|border|fill|stroke|ring|outline|divide|from|to|via|decoration|shadow)-(white|black|(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/
      );
      expect(text, rel).not.toMatch(/-\[(#|rgb|hsl|oklch)/);
    }
  });

  it("keeps the browser chrome colour, which cannot read a CSS variable, equal to the sidebar token", () => {
    const sidebar = token("--surface-sidebar").toLowerCase();
    expect(ALLOWED_LITERALS["app/layout.tsx"]).toEqual([sidebar]);
    expect(ALLOWED_LITERALS["app/manifest.ts"]).toEqual([sidebar]);
  });
});

/** Values that must be literal (viewport and manifest metadata), checked against the theme above. */
const ALLOWED_LITERALS: Record<string, string[]> = {
  "app/layout.tsx": ["#ffffff"],
  "app/manifest.ts": ["#ffffff"],
};

describe("icons", () => {
  const iconDir = join(root, "components/icons");
  const iconFiles = readdirSync(iconDir).filter((name) => /^[a-z0-9-]+\.tsx$/.test(name) && name !== "icon.tsx");
  const tsSources = [...files, ...sourceFiles(join(root, "lib"))].filter((file) => /\.tsx?$/.test(file));

  it("come from IconMCP, never lucide", () => {
    const hits = tsSources.filter((file) => /from\s+["']lucide-react["']|require\(["']lucide-react["']\)/.test(readFileSync(file, "utf8")));
    expect(hits.map((file) => relative(root, file))).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("lucide-react");
    expect(readFileSync(join(iconDir, "LICENSE"), "utf8")).toMatch(/IconMCP[\s\S]*MIT[\s\S]*Copyright \(c\) 2026 UI8/);
  });

  it("draws every icon on the 16-unit grid through the one Icon wrapper, in currentColor", () => {
    const base = readFileSync(join(iconDir, "icon.tsx"), "utf8");
    expect(base).toMatch(/export type IconSize = 16 \| 32;/);
    expect(base).toMatch(/viewBox="0 0 16 16"/);
    expect(base).toMatch(/stroke="currentColor"/);
    const index = readFileSync(join(iconDir, "index.ts"), "utf8");
    expect(iconFiles.length).toBeGreaterThan(0);
    for (const name of iconFiles) {
      const source = readFileSync(join(iconDir, name), "utf8");
      const component = name.replace(/\.tsx$/, "").split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join("") + "Icon";
      expect(source, name).toMatch(new RegExp(`export function ${component}\\(props: IconProps\\)[\\s\\S]*<Icon \\{\\.\\.\\.props\\}>`));
      expect(source, name).not.toMatch(/\b(viewBox|strokeWidth|className|style)=|<svg/);
      expect(source.replace(/(fill|stroke)="(currentColor|none)"/g, ""), name).not.toMatch(/\b(fill|stroke)=/);
      expect(index, name).toContain(`export { ${component} } from "./${name.replace(/\.tsx$/, "")}";`);
    }
  });

  it("renders every icon at one size: no size, width or height classes, 32 only by prop", () => {
    const hits: string[] = [];
    for (const file of files.filter((f) => f.endsWith(".tsx") && !f.startsWith(iconDir))) {
      const source = code(file);
      for (const tag of source.match(/<(?:[A-Z]\w*Icon|Icon)\b[^<>]*?\/>/g) ?? []) {
        if (/(?<![\w-])(size|h|w)-[\d.[]/.test(tag) || /\bsize=\{(?!32\})/.test(tag)) hits.push(`${relative(root, file)}: ${tag}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("gives every nav item one icon, none repeated within a nav", () => {
    for (const nav of ["components/layout/sidebar-nav.tsx"]) {
      const items = readFileSync(join(root, nav), "utf8").match(/\{[^{}]*\bhref:[^{}]*\blabel:[^{}]*\}/g) ?? [];
      expect(items.length, nav).toBeGreaterThan(0);
      const icons = items.map((item) => item.match(/\bicon:\s*(\w+)/)?.[1]);
      expect(icons.filter((icon) => !icon), nav).toEqual([]);
      expect(new Set(icons).size, nav).toBe(icons.length);
    }
  });
});

describe("focus", () => {
  // Tailwind v4's outline-none sets --tw-outline-style: none, and
  // focus-visible:outline-2 reads that variable, so the outline stays
  // invisible on keyboard focus unless focus-visible:outline-solid puts the
  // style back. A class list with outline-none either restores the outline
  // or shows focus another way.
  const OTHER_INDICATOR = [
    /(^|\s)focus:border-/, // text fields: the border changes colour on focus
    /(^|\s)focus-visible:border-/,
    /(^|\s)focus-visible:ring-/, // Select trigger: a ring on focus
    /(^|\s)data-highlighted:/, // menu items: Base UI moves a highlight, not DOM focus styles
    /(^|\s)bg-popover(\s|$)/, // popup surfaces: focus sits on the items inside
    /(^|\s)isolate z-50 outline-none$/, // Base UI positioners, never focused
  ];

  it("restores the outline wherever outline-none is used", () => {
    const offenders: string[] = [];
    for (const file of files) {
      if (!file.endsWith(".tsx")) continue;
      const text = code(file);
      for (const [, list] of text.matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
        if (!/(^|\s)outline-none(\s|$)/.test(list)) continue;
        if (/(^|\s)focus-visible:outline-solid(\s|$)/.test(list)) continue;
        if (OTHER_INDICATOR.some((re) => re.test(list))) continue;
        offenders.push(`${relative(root, file)}: ${list.slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("never sets an outline width on focus without its style", () => {
    const offenders: string[] = [];
    for (const file of files) {
      if (!file.endsWith(".tsx")) continue;
      for (const [, list] of code(file).matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
        if (/(^|\s)focus-visible:outline-\d/.test(list) && !/(^|\s)focus-visible:outline-solid(\s|$)/.test(list)) {
          offenders.push(`${relative(root, file)}: ${list.slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("form fields", () => {
  it("draw their border in --input, which has enough contrast to find the field", () => {
    // A text field is recognised by its focus border; its resting border is border-input.
    const offenders: string[] = [];
    for (const file of files) {
      if (!file.endsWith(".tsx")) continue;
      for (const [, list] of code(file).matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
        if (/(^|\s)focus:border-brand-500(\s|$)/.test(list) && !/(^|\s)border-input(\s|$)/.test(list)) {
          offenders.push(`${relative(root, file)}: ${list.slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
    expect(token("--input").toLowerCase()).toBe("#868d92");
  });
});
