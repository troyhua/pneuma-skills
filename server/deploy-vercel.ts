/**
 * Vercel deployment — build a Reveal.js presentation from slide fragments and deploy via Vercel CLI.
 */

import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, cpSync, rmSync } from "node:fs";
import { join, extname } from "node:path";
import { execSync, exec } from "node:child_process";
import { tmpdir } from "node:os";
import { pathStartsWith } from "./utils.js";

// ── Asset helpers (shared with export.ts) ───────────────────────────────────

const ASSET_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

function readAsDataUri(ref: string, resolveBase: string, workspace: string): string | null {
  let cleaned = ref.split("?")[0].split("#")[0];
  if (cleaned.startsWith("/content/")) cleaned = cleaned.slice(9);
  if (cleaned.startsWith("/")) return null;
  const absPath = join(resolveBase, cleaned);
  if (!pathStartsWith(absPath, workspace) || !existsSync(absPath)) return null;
  try {
    const ext = extname(cleaned).toLowerCase();
    const mime = ASSET_MIME[ext] || "application/octet-stream";
    const data = readFileSync(absPath);
    return `data:${mime};base64,${Buffer.from(data).toString("base64")}`;
  } catch {
    return null;
  }
}

function inlineAssets(html: string, resolveBase: string, workspace: string): string {
  // Inline <link rel="stylesheet" href="..."> as <style> blocks
  html = html.replace(/<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*>/gi, (match) => {
    const hrefMatch = match.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) return match;
    const ref = hrefMatch[1];
    if (/^(https?:|data:|\/\/|#)/i.test(ref)) return match;
    let cleaned = ref.split("?")[0].split("#")[0];
    if (cleaned.startsWith("/content/")) cleaned = cleaned.slice(9);
    if (cleaned.startsWith("/")) return match;
    const absPath = join(resolveBase, cleaned);
    if (!pathStartsWith(absPath, workspace) || !existsSync(absPath)) return match;
    try {
      const css = readFileSync(absPath, "utf-8");
      return `<style>/* inlined: ${cleaned} */\n${css}\n</style>`;
    } catch {
      return match;
    }
  });

  // Inline src="..." attributes
  html = html.replace(/(src\s*=\s*["'])([^"']+)(["'])/gi, (match, prefix, ref, suffix) => {
    if (/^(https?:|data:|\/\/|#)/i.test(ref)) return match;
    const dataUri = readAsDataUri(ref, resolveBase, workspace);
    return dataUri ? `${prefix}${dataUri}${suffix}` : match;
  });

  // Inline url() in CSS
  html = html.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (match, ref) => {
    if (/^(https?:|data:|\/\/|#)/i.test(ref)) return match;
    const dataUri = readAsDataUri(ref, resolveBase, workspace);
    return dataUri ? `url(${dataUri})` : match;
  });

  return html;
}

// ── Reveal.js site builder ──────────────────────────────────────────────────

interface BuildResult {
  outputDir: string;
  title: string;
  slideCount: number;
}

export function buildRevealSite(
  workspace: string,
  opts: { contentSet?: string; slideWidth?: number; slideHeight?: number } = {},
): BuildResult | { error: string } {
  // Resolve base directory
  let baseDir = workspace;
  if (opts.contentSet) {
    baseDir = join(workspace, opts.contentSet);
  } else if (!existsSync(join(workspace, "manifest.json"))) {
    try {
      for (const entry of readdirSync(workspace, { withFileTypes: true })) {
        if (entry.isDirectory() && existsSync(join(workspace, entry.name, "manifest.json"))) {
          baseDir = join(workspace, entry.name);
          break;
        }
      }
    } catch { /* ignore */ }
  }

  const manifestPath = join(baseDir, "manifest.json");
  if (!existsSync(manifestPath)) {
    return { error: "No manifest.json found in workspace" };
  }

  let manifest: { title: string; slides: { file: string; title: string }[] };
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
  } catch {
    return { error: "Failed to parse manifest.json" };
  }
  if (!manifest.slides?.length) {
    return { error: "No slides in manifest.json" };
  }

  const W = opts.slideWidth || 1280;
  const H = opts.slideHeight || 720;
  const title = manifest.title || "Presentation";

  // Read theme.css
  const themePath = join(baseDir, "theme.css");
  let themeCSS = existsSync(themePath) ? readFileSync(themePath, "utf-8") : "";

  // Inline url() references in theme CSS
  themeCSS = themeCSS.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (match, ref) => {
    if (/^(https?:|data:|\/\/|#)/i.test(ref)) return match;
    const dataUri = readAsDataUri(ref, baseDir, workspace);
    return dataUri ? `url(${dataUri})` : match;
  });

  // Build slide sections
  const sections = manifest.slides.map((slide) => {
    const slidePath = join(baseDir, slide.file);
    let html = existsSync(slidePath) ? readFileSync(slidePath, "utf-8") : `<p>Missing: ${slide.file}</p>`;

    // Extract body content from full HTML documents
    if (html.includes("<!DOCTYPE") || html.includes("<html")) {
      const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      if (bodyMatch) {
        html = bodyMatch[1].trim();
      } else {
        html = html
          .replace(/<!DOCTYPE[^>]*>/gi, "")
          .replace(/<\/?html[^>]*>/gi, "")
          .replace(/<head[\s\S]*?<\/head>/gi, "")
          .replace(/<\/?body[^>]*>/gi, "")
          .trim();
      }
    }

    // Inline assets in slide content
    html = inlineAssets(html, baseDir, workspace);

    return `    <section data-title="${escapeAttr(slide.title)}">\n      ${html}\n    </section>`;
  });

  // Build index.html
  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="https://unpkg.com/reveal.js@5/dist/reveal.css">
  <link rel="stylesheet" href="https://unpkg.com/reveal.js@5/dist/theme/black.css" id="theme">
  <style>
    /* Pneuma theme overrides */
    ${themeCSS}

    .reveal .slides section {
      width: ${W}px;
      height: ${H}px;
      padding: 0;
      box-sizing: border-box;
      overflow: hidden;
    }

    /* Reset Reveal defaults that conflict with Pneuma slide styles */
    .reveal .slides section * {
      text-transform: none;
    }
  </style>
</head>
<body>
  <div class="reveal">
    <div class="slides">
${sections.join("\n")}
    </div>
  </div>
  <script src="https://unpkg.com/reveal.js@5/dist/reveal.js"><\/script>
  <script>
    Reveal.initialize({
      hash: true,
      slideNumber: true,
      width: ${W},
      height: ${H},
      margin: 0.04,
      center: true,
      transition: 'slide',
      backgroundTransition: 'fade',
    });
  <\/script>
</body>
</html>`;

  // Write to temp directory
  const outputDir = join(tmpdir(), `pneuma-vercel-${Date.now()}`);
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, "index.html"), indexHtml, "utf-8");
  writeFileSync(join(outputDir, "vercel.json"), JSON.stringify({ buildCommand: "", outputDirectory: "." }, null, 2), "utf-8");

  return { outputDir, title, slideCount: manifest.slides.length };
}

// ── Vercel CLI helpers ──────────────────────────────────────────────────────

export interface VercelStatus {
  installed: boolean;
  authenticated: boolean;
  username?: string;
}

function execAsync(cmd: string, timeout = 10_000): Promise<string> {
  return new Promise((resolve, reject) => {
    exec(cmd, { timeout }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout);
    });
  });
}

export async function checkVercelStatus(): Promise<VercelStatus> {
  // Check if vercel CLI is installed
  try {
    await execAsync("vercel --version", 5_000);
  } catch {
    return { installed: false, authenticated: false };
  }

  // Check if authenticated
  try {
    const out = await execAsync("vercel whoami", 10_000);
    // Output may include "Vercel CLI x.y.z\nusername" — take the last non-empty line
    const lines = out.trim().split("\n").filter(Boolean);
    const lastLine = lines[lines.length - 1]?.trim();
    if (lastLine && !lastLine.includes("Error") && !lastLine.includes("not logged in") && !lastLine.startsWith("Vercel CLI")) {
      return { installed: true, authenticated: true, username: lastLine };
    }
    return { installed: true, authenticated: false };
  } catch {
    return { installed: true, authenticated: false };
  }
}

export interface DeployResult {
  url: string;
}

export function deployToVercel(outputDir: string): DeployResult | { error: string; details?: string } {
  try {
    const stdout = execSync("vercel deploy --yes --prod", {
      cwd: outputDir,
      stdio: "pipe",
      timeout: 120_000,
    }).toString().trim();

    // Vercel CLI outputs the deployment URL as the last line
    const lines = stdout.split("\n").filter(Boolean);
    const url = lines[lines.length - 1]?.trim();
    if (url && url.startsWith("http")) {
      return { url };
    }

    return { error: "deploy_failed", details: `Unexpected output: ${stdout}` };
  } catch (err: any) {
    const stderr = err.stderr?.toString() || err.message || "Unknown error";
    if (stderr.includes("not logged in") || stderr.includes("No credentials found")) {
      return { error: "vercel_not_authenticated" };
    }
    return { error: "deploy_failed", details: stderr };
  }
}

// ── Cleanup ─────────────────────────────────────────────────────────────────

export function cleanupBuildDir(outputDir: string): void {
  try {
    rmSync(outputDir, { recursive: true, force: true });
  } catch { /* ignore */ }
}

// ── Util ────────────────────────────────────────────────────────────────────

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
