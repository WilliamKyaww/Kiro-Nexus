import { createContext, useContext, useMemo, type ReactNode } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Root } from "mdast";
import { Link } from "react-router";
import { parseHeadings, placePreviewLinks, resolveNoteTarget, slugOf } from "@nexus/markdown";
import type { IssueStatus } from "@nexus/schema";
import { notePathParam } from "../api";
import { attachmentUrl, relativeAttachment } from "../notes/attachments";
import { githubLabel } from "../notes/github";
import githubMark from "../assets/brands/github.svg";
import { statusLabel } from "../format";
import { StatusIcon } from "./Icon";

/**
 * Turn [[wikilinks]], known issue keys and #tags into nexus: links. They are found in the note's text
 * by the rule the backlinks and the graph use, and placed in the tree at their offsets, so the
 * preview links exactly what those count (R7-14). Raw HTML is never rendered.
 */
function remarkNexusLinks(options: { issueKeys: ReadonlySet<string> }) {
  return (tree: Root, file: { value?: unknown }) => {
    placePreviewLinks(tree, typeof file.value === "string" ? file.value : String(file.value ?? ""), options.issueKeys);
  };
}

export interface PendingBlock { start: number; end: number; changeId: string; state: string }

interface PreviewData {
  slugByLine: Map<number, string>;
  targetSlug: string | null;
  pending: PendingBlock[];
  notes: readonly string[];
  /** The open note, so a shared name resolves to the closest note (backlinks-completion 1.2). */
  from: string | null;
  /** A zero-based source line to mark, from a backlink (backlinks-completion 2.2). */
  targetLine: number | null;
  /** Each known issue's status, so a mention shows its status ring (UI port). */
  issueStatus: ReadonlyMap<string, IssueStatus>;
}
// Renderers are module-level and stable, so React never remounts the DOM nodes
// (a remount would drop focus from a highlighted change). Data flows through context.
const noStatus: ReadonlyMap<string, IssueStatus> = new Map();
const PreviewContext = createContext<PreviewData>({ slugByLine: new Map(), targetSlug: null, pending: [], notes: [], from: null, targetLine: null, issueStatus: noStatus });

type NodeProps = { node?: { position?: { start: { line: number }; end?: { line: number } } }; children?: ReactNode; className?: string };

function HeadingRenderer({ tag: Tag, node, children }: NodeProps & { tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" }) {
  const { slugByLine, targetSlug, targetLine } = useContext(PreviewContext);
  const slug = slugByLine.get(node?.position?.start.line ?? -1);
  const isTarget = slug !== undefined && slug === targetSlug;
  const isLine = targetLine !== null && (node?.position?.start.line ?? -1) - 1 === targetLine;
  const classes = [isTarget ? "heading-target" : null, isLine ? "line-target" : null].filter(Boolean).join(" ") || undefined;
  return (
    <Tag id={slug ? `h-${slug}` : undefined} tabIndex={isTarget || isLine ? -1 : undefined} className={classes} data-heading-slug={slug}>
      {children}
      {isTarget ? <span className="target-label">Linked heading</span> : null}
    </Tag>
  );
}

function BlockRenderer({ tag: Tag, node, children, className }: NodeProps & { tag: "li" | "p" }) {
  const { pending, targetLine } = useContext(PreviewContext);
  const line = node?.position?.start.line;
  const end = node?.position?.end?.line ?? line;
  const hit = line === undefined ? undefined : pending.find((b) => line - 1 >= b.start && line - 1 <= b.end);
  // A list item is the passage when its own first line holds the link; a paragraph when any of its lines does.
  const isLine = targetLine !== null && line !== undefined && (Tag === "li" ? line - 1 === targetLine : line - 1 <= targetLine && targetLine <= (end ?? line) - 1);
  const classes = [className, hit ? "pending-block" : null, hit?.state === "conflicted" ? "conflicted" : null, isLine ? "line-target" : null].filter(Boolean).join(" ") || undefined;
  return (
    <Tag className={classes} data-change-id={hit?.changeId} tabIndex={hit || isLine ? -1 : undefined}>
      {children}
      {hit ? <span className="pending-badge">{hit.state === "conflicted" ? "Conflict" : "Pending review"}</span> : null}
      {isLine ? <span className="target-label">Linked passage</span> : null}
    </Tag>
  );
}

const noteName = (p: string) => p.replace(/\.md$/i, "");

function LinkRenderer({ href, children }: { href?: string; children?: ReactNode }) {
  const { notes, from, issueStatus } = useContext(PreviewContext);
  if (href?.startsWith("nexus-note:")) {
    const [rawName = "", rawHeading] = href.slice("nexus-note:".length).split("#");
    const name = decodeURIComponent(rawName);
    const r = resolveNoteTarget(name, notes, from);
    if (r.status === "missing") return <span className="broken-link" title="No note with this name">{children}</span>;
    // Several notes are equally close: say so, and do not guess which one was meant.
    if (r.status === "ambiguous") {
      return (
        <span className="broken-link ambiguous-link" title={`Several notes are called “${name}”: ${r.candidates.map(noteName).join(", ")}. Write the folder in the link to choose one.`}>
          {children}<span className="link-flag"> (ambiguous link)</span>
        </span>
      );
    }
    return <Link to={notePathParam(r.path, rawHeading ? slugOf(decodeURIComponent(rawHeading)) : null)} className="wikilink">{children}</Link>;
  }
  if (href?.startsWith("nexus-issue:")) {
    // The mention chip, led by the issue's status ring. The name says the status in words; the
    // text stays the key alone, as written in the note.
    const key = href.slice("nexus-issue:".length);
    const status = issueStatus.get(key);
    return (
      <Link to={`/issues/${key}`} className="mention issue-mention" aria-label={status ? `${key}, ${statusLabel[status]}` : undefined}>
        {status ? <StatusIcon status={status} decorative /> : null}{children}
      </Link>
    );
  }
  if (href?.startsWith("nexus-tag:")) {
    // A #tag (after Obsidian): opens the graph showing the notes that have it.
    const tag = decodeURIComponent(href.slice("nexus-tag:".length));
    return <Link to={`/graph?search=${encodeURIComponent(`tag:${tag}`)}`} className="tag-pill" title={`Show the notes tagged #${tag} in the graph`}>{children}</Link>;
  }
  const attachment = from && href ? relativeAttachment(href, from) : null;
  if (attachment) return <Link to={attachmentUrl(attachment)}>{children}</Link>;
  // GitHub, as Manuscript shows it (DEC-123): its mark, then a short name for a bare address
  // or the link's own words. The mark is GitHub's own, unchanged (docs/licences.md).
  const github = href ? githubLabel(href) : null;
  const words = typeof children === "string" ? children : Array.isArray(children) && children.length === 1 && typeof children[0] === "string" ? children[0] as string : null;
  const bare = !!github && words !== null && [href, href?.replace(/^https?:\/\//, "")].includes(words);
  if (github) children = <span className={`gh-chip${bare ? " is-bare" : ""}`}><img className="gh-mark" src={githubMark} alt="" width={14} height={14} draggable={false} />{bare ? <strong>{github}</strong> : children}</span>;
  return <span className="link-inspection"><a href={href} title={href} target="_blank" rel="noreferrer noopener" onClick={e => {
    if (from && window.nexusWeb && href?.startsWith("https://") && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault(); window.dispatchEvent(new CustomEvent("nexus-open-web", { detail: href }));
    }
  }}>{children}</a>
    <span className="link-destination">{href}</span></span>;
}

const components: Components = {
  h1: (p) => <HeadingRenderer tag="h1" {...p} />,
  h2: (p) => <HeadingRenderer tag="h2" {...p} />,
  h3: (p) => <HeadingRenderer tag="h3" {...p} />,
  h4: (p) => <HeadingRenderer tag="h4" {...p} />,
  h5: (p) => <HeadingRenderer tag="h5" {...p} />,
  h6: (p) => <HeadingRenderer tag="h6" {...p} />,
  li: (p) => <BlockRenderer tag="li" {...p} />,
  p: (p) => <BlockRenderer tag="p" {...p} />,
  a: (p) => <LinkRenderer href={p.href}>{p.children}</LinkRenderer>,
};

const urlTransform = (url: string) => (/^nexus-(?:note|issue|tag):/.test(url) ? url : defaultUrlTransform(url));

export function MarkdownPreview({ content, notes, issueKeys, issueStatus = noStatus, targetSlug, pending = [], path = null, targetLine = null }: {
  content: string;
  notes: readonly string[];
  issueKeys: ReadonlySet<string>;
  /** Each known issue's status, for the ring on its mention chip. */
  issueStatus?: ReadonlyMap<string, IssueStatus>;
  targetSlug: string | null;
  /** Zero-based source line ranges of changes awaiting review. */
  pending?: PendingBlock[];
  /** The note being shown, for resolving shared names to the closest note. */
  path?: string | null;
  /** A zero-based source line to mark as the linked passage. */
  targetLine?: number | null;
}) {
  const slugByLine = useMemo(() => new Map(parseHeadings(content).map((h) => [h.line + 1, h.slug])), [content]);
  const data = useMemo(() => ({ slugByLine, targetSlug, pending, notes, from: path, targetLine, issueStatus }), [slugByLine, targetSlug, pending, notes, path, targetLine, issueStatus]);
  const plugins = useMemo(() => [remarkGfm, [remarkNexusLinks, { issueKeys }]] as NonNullable<Parameters<typeof Markdown>[0]["remarkPlugins"]>, [issueKeys]);
  return (
    <PreviewContext.Provider value={data}>
      <div className="preview">
        <Markdown remarkPlugins={plugins} components={components} urlTransform={urlTransform}>{content}</Markdown>
      </div>
    </PreviewContext.Provider>
  );
}
