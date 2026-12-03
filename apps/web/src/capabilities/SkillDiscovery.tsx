// The skills hub (Will, 3 December; DEC-110). Recommended skills, any repository a link names, and
// starred collections on GitHub, all previewed at an exact commit before anything is saved. In the
// desktop app a hub can open in the web pane, and Nexus offers the skill on the page it shows.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { GitSkillSource, InstalledSkill, SkillCatalogueEntry, SkillCollection, SkillMetadata, SkillPreview, SkillRepositoryView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon, type IconName } from "../components/Icon";
import { Modal } from "../components/Modal";

export type InstalledSkillView = InstalledSkill & { modified: boolean };

const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });
const listed = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
const part = (text: string) => encodeURIComponent(text);
const repositoryUrl = (owner: string, repository: string) => `https://github.com/${part(owner)}/${part(repository)}`;
const fileUrl = (source: GitSkillSource, commit: string) =>
  `${repositoryUrl(source.owner, source.repository)}/blob/${commit}/${source.path.split("/").map(part).join("/")}`;

/** Skill text as inert Markdown: no raw HTML, links shown but not followed, images as their description. */
export function SkillMarkdown({ text }: { text: string }) {
  const body = text.replace(/^\s*---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  return (
    <div className="cap-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        a: ({ children, href }) => <span className="cap-md-link" title={href}>{children}</span>,
        img: ({ alt }) => <span className="cap-md-image">[{alt || "image"}]</span>,
      }}>{body}</ReactMarkdown>
    </div>
  );
}

/** A public page in the web pane when Nexus runs as the desktop app, otherwise in a new tab. */
function WebLink({ href, className, children, label }: { href: string; className?: string; children: ReactNode; label?: string }) {
  return (
    <a href={href} className={className} target="_blank" rel="noreferrer" aria-label={label} onClick={(event) => {
      if (!window.nexusWeb) return;
      event.preventDefault();
      window.dispatchEvent(new CustomEvent("nexus-open-web", { detail: href }));
    }}>{children}</a>
  );
}

export function SkillFacts({ metadata, source, commit }: { metadata: SkillMetadata; source: GitSkillSource; commit: string }) {
  return (
    <ul className="cap-facts" aria-label="About this skill">
      <li><Icon name="shield" />{metadata.licence ?? "Licence unknown"}</li>
      <li><WebLink href={repositoryUrl(source.owner, source.repository)}>{source.owner}/{source.repository}</WebLink></li>
      {metadata.author ? <li>By {metadata.author}</li> : null}
      {metadata.version ? <li>Version {metadata.version}</li> : null}
      <li title={commit}>Pinned to {commit.slice(0, 7)}</li>
    </ul>
  );
}

export function SkillNotices({ metadata, optionalAssets }: { metadata: SkillMetadata; optionalAssets: boolean }) {
  const notes: string[] = [];
  if (metadata.compatibility) notes.push(`The skill says it needs: “${metadata.compatibility}”. Nexus agents read and draft; they do not run programs.`);
  if (metadata.ignoredTools?.length) notes.push(`It asks for tools Nexus agents do not have (${listed.format(metadata.ignoredTools)}). Nexus ignores them; the agent keeps only its own tools.`);
  if (optionalAssets) notes.push("Its folder has other files. Nexus installs only SKILL.md, so steps that point to those files may not work.");
  return notes.length ? <ul className="cap-notices" aria-label="Before you install">{notes.map((note) => <li key={note}>{note}</li>)}</ul> : null;
}

export function SkillProvenance({ metadata, source, commit, digest }: { metadata: SkillMetadata; source: GitSkillSource; commit: string; digest: string }) {
  return (
    <details className="cap-provenance">
      <summary>Source and licence</summary>
      <dl className="cap-meta">
        <dt>File</dt><dd><WebLink href={fileUrl(source, commit)}>{source.owner}/{source.repository}/{source.path}</WebLink></dd>
        <dt>Revision</dt><dd><code>{commit}</code></dd>
        <dt>Digest</dt><dd><code>{digest}</code></dd>
        <dt>Licence</dt><dd>{metadata.licence ?? "Unknown"}{metadata.licenceFile ? ` (from ${metadata.licenceFile})` : ""}</dd>
        <dt>Tools requested</dt><dd>{metadata.tools.length ? metadata.tools.join(", ") : "None"}</dd>
        {metadata.ignoredFields?.length ? <><dt>Fields Nexus ignores</dt><dd>{metadata.ignoredFields.join(", ")}</dd></> : null}
      </dl>
      {metadata.licenceNotice ? <pre className="cap-skill-text">{metadata.licenceNotice}</pre> : null}
    </details>
  );
}

function SkillDiff({ before, after }: { before: string; after: string }) {
  if (before === after) return <p>The Markdown is identical.</p>;
  const older = before.split(/\r?\n/), newer = after.split(/\r?\n/);
  let first = 0;
  let tail = 0;
  while (first < Math.min(older.length, newer.length) && older[first] === newer[first]) first++;
  while (tail < Math.min(older.length, newer.length) - first && older.at(-1 - tail) === newer.at(-1 - tail)) tail++;
  const changed = (lines: string[]) => lines.slice(first, lines.length - tail).join("\n");
  return (
    <div className="cap-diff">
      <section><h4>Installed text</h4><pre className="cap-skill-text">{changed(older) || "No lines"}</pre></section>
      <section><h4>Proposed text</h4><pre className="cap-skill-text">{changed(newer) || "No lines"}</pre></section>
    </div>
  );
}

/** The one place a skill is installed or updated: its exact text, source and licence first. */
export function SkillPreviewDialog({ preview, query, onClose, onSaved }: {
  preview: SkillPreview; query: string; onClose: () => void; onSaved: (item: InstalledSkill) => Promise<void>;
}) {
  const install = useMutation({
    mutationFn: () => api.post<InstalledSkill>(`/skill-installs?${query}`, { previewId: preview.id, digest: preview.digest }),
    onSuccess: onSaved,
  });
  const metadata = preview.metadata;
  return (
    <Modal open onClose={onClose} title={preview.previous ? `Update ${metadata.name}` : metadata.name} wide className="cap-preview" footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-primary" disabled={install.isPending || preview.previous?.modified === true} onClick={() => install.mutate()}>
        {preview.previous ? "Apply update" : <><Icon name="plus" />Install skill</>}
      </button>
    </>}>
      <p className="cap-lede">{metadata.description}</p>
      <SkillFacts metadata={metadata} source={preview.source} commit={preview.commit} />
      <SkillNotices metadata={metadata} optionalAssets={preview.optionalAssets} />
      {preview.previous
        ? (preview.previous.modified ? <p className="notice">The local copy has changed. Its text is preserved.</p> : null)
        : <p className="sub">It installs switched off. Then switch it on for each agent that should use it.</p>}
      {preview.previous ? <SkillDiff before={preview.previous.content} after={preview.content} /> : <SkillMarkdown text={preview.content} />}
      <SkillProvenance metadata={metadata} source={preview.source} commit={preview.commit} digest={preview.digest} />
      {install.error ? <ErrorNote error={install.error} /> : null}
    </Modal>
  );
}

const CATEGORY_ICON: Record<string, IconName> = { "Notes and writing": "note", "Projects and planning": "board", "Research and review": "search" };

function SkillCard({ title, description, meta, icon, installed, problem, busy, onPreview }: {
  title: string; description: string; meta: ReactNode; icon: IconName; installed: boolean; problem?: string | null; busy: boolean; onPreview: () => void;
}) {
  return (
    <li className={`cap-card${problem ? " is-blocked" : ""}`}>
      <div className="cap-card-head">
        <span className="cap-card-mark" aria-hidden="true"><Icon name={icon} /></span>
        <h3>{title}</h3>
        {installed ? <span className="cap-badge"><Icon name="check" />Installed</span> : null}
      </div>
      <p className="cap-card-text">{description}</p>
      <div className="cap-card-foot">
        <span className="cap-card-meta">{meta}</span>
        {problem ? null : <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Preview ${title}`} onClick={onPreview}>Preview</button>}
      </div>
      {problem ? <p className="cap-card-problem">{problem}</p> : null}
    </li>
  );
}

const HUBS = [
  { name: "skills.sh", url: "https://skills.sh/", text: "The open skills directory, ranked by installs." },
  { name: "Agent Skills Hub", url: "https://agentskillshub.top/", text: "Skills with a security grade for each." },
  { name: "GitHub", url: "https://github.com/topics/agent-skills", text: "Every public repository tagged agent-skills." },
  { name: "Agent Skills format", url: "https://agentskills.io/", text: "What a SKILL.md can contain." },
];

const looksLikeLink = (text: string) => /[/@]|^npx\s|^git\s/i.test(text.trim());
const skillPage = (url: string) =>
  /^https:\/\/(?:www\.)?(?:github\.com\/[^/]+\/[^/?#]+|skills\.sh\/[^/]+\/[^/?#]+|agentskillshub\.top\/skill\/[^/]+\/[^/?#]+)/i.test(url);

/** The page the desktop web pane shows, when it names a repository of skills. */
function useWebPaneSkill(workspaceId: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const web = window.nexusWeb;
    if (!web) return;
    const off = web.subscribe((state) => {
      if (state.scope !== workspaceId) return;
      const page = state.tabs.find((tab) => tab.id === state.active);
      setUrl(page && skillPage(page.url) ? page.url : null);
    });
    void web.command("state", workspaceId).catch(() => undefined);
    return off;
  }, [workspaceId]);
  return url;
}

export function SkillBrowser({ query, workspaceId, installed, onSaved }: {
  query: string; workspaceId: string; installed: ReadonlySet<string>; onSaved: (item: InstalledSkill) => Promise<void>;
}) {
  const [input, setInput] = useState("");
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [repository, setRepository] = useState<SkillRepositoryView | null>(null);
  const [showing, setShowing] = useState<SkillPreview | null>(null);
  const [allCollections, setAllCollections] = useState(false);
  const paneUrl = useWebPaneSkill(workspaceId);
  const catalogue = useQuery({ queryKey: ["skill-catalogue"], queryFn: () => api.get<{ entries: SkillCatalogueEntry[] }>("/skills/catalogue"), retry: false });
  const collections = useQuery({
    queryKey: ["skill-collections", search],
    queryFn: () => api.get<{ collections: SkillCollection[] }>(`/skills/collections?${new URLSearchParams({ q: search })}`),
    retry: false, staleTime: 10 * 60_000,
  });
  const preview = useMutation({ mutationFn: (source: GitSkillSource) => api.post<SkillPreview>(`/skill-installs/preview?${query}`, source), onSuccess: setShowing });
  const browse = useMutation({
    mutationFn: (link: string) => api.post<SkillRepositoryView>("/skills/browse", { link }),
    onSuccess: (view) => {
      setRepository(view);
      if (view.focus) preview.mutate({ owner: view.owner, repository: view.repository, ref: view.commit, path: view.focus });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    if (looksLikeLink(text)) browse.mutate(text);
    else { setSearch(text); setAllCollections(false); }
  };
  const needle = looksLikeLink(input) ? "" : input.trim().toLocaleLowerCase("en-GB");
  const entries = catalogue.data?.entries ?? [];
  const categories = ["All", ...new Set(entries.map((entry) => entry.category))];
  const recommended = entries.filter((entry) => (category === "All" || entry.category === category)
    && `${entry.title} ${entry.description} ${entry.name} ${entry.category}`.toLocaleLowerCase("en-GB").includes(needle));
  const busy = preview.isPending || browse.isPending;

  return (
    <div className="cap-hub">
      <form className="cap-find" role="search" aria-label="Find skills" onSubmit={submit}>
        <label className="cap-find-field">
          <Icon name="search" />
          <input className="input" type="search" aria-label="Search skills or paste a link" value={input} onChange={(event) => setInput(event.target.value)}
            placeholder="Search skills, or paste a link from GitHub, skills.sh or another hub" />
        </label>
        <button type="submit" className="btn" disabled={busy || !input.trim()}>{looksLikeLink(input) ? "Open link" : "Search GitHub"}</button>
      </form>
      <p className="sub cap-find-hint">A link can be a repository, a folder or a SKILL.md on GitHub, a skills.sh or Agent Skills Hub page, or an <code>npx skills add</code> command.</p>

      {paneUrl ? (
        <div className="cap-pane-offer" role="status">
          <Icon name="panel" />
          <p>The web pane shows <strong>{paneUrl.replace(/^https:\/\/(www\.)?/, "")}</strong></p>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => browse.mutate(paneUrl)}>Show its skills</button>
        </div>
      ) : null}
      {busy ? <p role="status" className="sub">{browse.isPending ? "Reading the repository…" : "Verifying the source and revision…"}</p> : null}
      {browse.error ? <ErrorNote error={browse.error} /> : null}
      {preview.error ? <ErrorNote error={preview.error} /> : null}

      {repository ? (
        <section className="cap-section cap-repo" aria-label={`Skills in ${repository.owner}/${repository.repository}`}>
          <div className="cap-section-head">
            <div>
              <h2>{repository.owner}/{repository.repository}</h2>
              {repository.description ? <p className="sub">{repository.description}</p> : null}
              <ul className="cap-facts">
                {repository.stars !== null ? <li><Icon name="star" />{compact.format(repository.stars)}</li> : null}
                <li><Icon name="shield" />{repository.licence ?? "No repository licence"}</li>
                <li>{repository.skills.length + repository.more} {repository.skills.length + repository.more === 1 ? "skill" : "skills"}</li>
                <li title={repository.commit}>{repository.ref} at {repository.commit.slice(0, 7)}</li>
              </ul>
            </div>
            <button type="button" className="icon-btn" aria-label="Close this repository" onClick={() => setRepository(null)}><Icon name="x" /></button>
          </div>
          {repository.skills.length ? (
            <ul className="cap-cards">
              {repository.skills.map((skill) => (
                <SkillCard key={skill.path} title={skill.name} description={skill.description ?? ""} meta={skill.path.split("/").slice(0, -1).join("/")} icon="bookmark"
                  installed={installed.has(skill.name)} problem={skill.problem} busy={busy}
                  onPreview={() => preview.mutate({ owner: repository.owner, repository: repository.repository, ref: repository.commit, path: skill.path })} />
              ))}
            </ul>
          ) : <p className="cap-empty">No skills here. A skill is a folder that holds a SKILL.md file.</p>}
          {repository.more ? <p className="sub">And {repository.more} more. Paste a link to one of its folders to see them.</p> : null}
        </section>
      ) : null}

      <section className="cap-section" aria-labelledby="cap-recommended">
        <div className="cap-section-head">
          <div>
            <h2 id="cap-recommended">Recommended for Nexus agents</h2>
            <p className="sub">Openly licensed skills for notes, boards, plans and reviews, pinned to a checked revision.</p>
          </div>
        </div>
        {categories.length > 2 ? (
          <div className="cap-chips" role="group" aria-label="Skill category">
            {categories.map((name) => <button type="button" key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}
          </div>
        ) : null}
        {catalogue.isPending ? <p role="status">Loading recommendations…</p> : null}
        {catalogue.error ? <><ErrorNote error={catalogue.error} /><button className="btn" type="button" onClick={() => void catalogue.refetch()}>Retry recommendations</button></> : null}
        {catalogue.isSuccess && !recommended.length ? <p className="cap-empty">No recommended skills match. Press Search GitHub to look further.</p> : null}
        {recommended.length ? (
          <ul className="cap-cards">
            {recommended.map((entry) => (
              <SkillCard key={entry.id} title={entry.title} description={entry.description} icon={CATEGORY_ICON[entry.category] ?? "bookmark"} installed={installed.has(entry.name)} busy={busy}
                meta={<>{entry.source.owner} · {entry.licence}</>} onPreview={() => preview.mutate(entry.source)} />
            ))}
          </ul>
        ) : null}
      </section>

      <section className="cap-section" aria-labelledby="cap-github">
        <div className="cap-section-head">
          <div>
            <h2 id="cap-github">Popular on GitHub</h2>
            <p className="sub">{search
              ? `Public repositories tagged agent-skills that match “${search}”, most starred first.`
              : "Public repositories tagged agent-skills about notes, planning, writing and meetings, most starred first."}</p>
          </div>
          {search ? <button type="button" className="btn btn-sm" onClick={() => { setSearch(""); setAllCollections(false); }}>Show popular</button> : null}
        </div>
        {collections.isPending ? <p role="status">Searching GitHub…</p> : null}
        {collections.error ? <><ErrorNote error={collections.error} /><button className="btn btn-sm" type="button" onClick={() => void collections.refetch()}>Retry the search</button></> : null}
        {collections.data && !collections.data.collections.length ? <p className="cap-empty">GitHub found no tagged repositories for that search.</p> : null}
        {collections.data?.collections.length ? (
          <ul className="cap-collections">
            {collections.data.collections.slice(0, allCollections ? undefined : 8).map((item) => (
              <li key={`${item.owner}/${item.repository}`}>
                <span className="cap-stars" title={`${item.stars} stars`}><Icon name="star" />{compact.format(item.stars)}</span>
                <div className="cap-collection-text">
                  <WebLink href={repositoryUrl(item.owner, item.repository)}>{item.owner}/{item.repository}</WebLink>
                  {item.description ? <p>{item.description}</p> : null}
                </div>
                <span className="cap-collection-licence">{item.licence ?? "No licence"}</span>
                <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Browse ${item.owner}/${item.repository}`} onClick={() => browse.mutate(`${item.owner}/${item.repository}`)}>Browse</button>
              </li>
            ))}
          </ul>
        ) : null}
        {!allCollections && (collections.data?.collections.length ?? 0) > 8 ? (
          <button type="button" className="btn btn-sm cap-more" onClick={() => setAllCollections(true)}>Show all {collections.data!.collections.length}</button>
        ) : null}
      </section>

      <section className="cap-section" aria-labelledby="cap-web">
        <div className="cap-section-head">
          <div>
            <h2 id="cap-web">Find more on the web</h2>
            <p className="sub">{window.nexusWeb
              ? "Hubs open in the web pane beside Nexus. When a page shows a skill, Nexus offers it here."
              : "Hubs open in a new tab. When a page shows a skill, copy its link and paste it above."}</p>
          </div>
        </div>
        <ul className="cap-hubs">
          {HUBS.map((hub) => (
            <li key={hub.url}>
              <WebLink href={hub.url} className="cap-hub-link" label={`Open ${hub.name}`}>
                <strong>{hub.name}<Icon name="external" /></strong>
                <span>{hub.text}</span>
              </WebLink>
            </li>
          ))}
        </ul>
      </section>

      {showing ? <SkillPreviewDialog key={showing.id} preview={showing} query={query} onClose={() => setShowing(null)} onSaved={async (item) => { setShowing(null); await onSaved(item); }} /> : null}
    </div>
  );
}

/** An installed skill's source, with update and uninstall. */
export function InstalledExternalSkill({ item, query, onSaved, onRemoved, children }: {
  item: InstalledSkillView; query: string; onSaved: (item: InstalledSkill) => Promise<void>; onRemoved: (preserved: boolean) => Promise<void>; children?: ReactNode;
}) {
  const update = useMutation({ mutationFn: () => api.post<SkillPreview>(`/skill-installs/${item.id}/update-preview?${query}`, {}) });
  const remove = useMutation({ mutationFn: () => api.del<{ preserved: boolean }>(`/skill-installs/${item.id}?${query}`), onSuccess: (result) => onRemoved(result.preserved) });
  return (
    <div className="cap-installed-source">
      <SkillFacts metadata={item.metadata} source={item.source} commit={item.commit} />
      <SkillNotices metadata={item.metadata} optionalAssets={item.optionalAssets} />
      {item.modified ? <p className="notice">Edited here or missing. Uninstalling keeps any changed Markdown.</p> : null}
      <div className="row cap-installed-actions">
        {children}
        <button className="btn btn-sm" type="button" disabled={update.isPending || remove.isPending} onClick={() => update.mutate()}>
          <Icon name="refresh" />Check for an update
        </button>
        <button className="icon-btn agent-tool-danger cap-uninstall" type="button" aria-label="Uninstall skill" disabled={remove.isPending || update.isPending} onClick={() => remove.mutate()}>
          <Icon name="trash" />
        </button>
      </div>
      {update.isPending ? <p role="status" className="sub">Checking the source…</p> : null}
      {update.error || remove.error ? <ErrorNote error={update.error ?? remove.error} /> : null}
      <SkillProvenance metadata={item.metadata} source={item.source} commit={item.commit} digest={item.digest} />
      {update.data ? <SkillPreviewDialog key={update.data.id} preview={update.data} query={query} onClose={() => update.reset()}
        onSaved={async (saved) => { update.reset(); await onSaved(saved); }} /> : null}
    </div>
  );
}
