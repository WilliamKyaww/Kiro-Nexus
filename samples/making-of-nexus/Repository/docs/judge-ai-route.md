# How judges can try the AI workflow (Q1 and Q5, PRD-091)

- **Status (2026-12-01): Q1 is closed by a live pass.** A live check,
  `npm run live:check -- --from-profile`, ran against Will's own free keys, imported
  into his profile's key vault (DEC-045), through the Auto fallback chain
  (DEC-046). Exit 0: both turns passed every check. Google AI Studio
  `gemini-flash-lite-latest` answered in tool mode (3.8 s and 3.0 s, about
  9,200 and 7,700 tokens in), with no fallback needed. The sanitised report
  is `.tmp/live-check/live-check-2026-12-01T19-36-58-891Z.json`.
  - The judge route (Q5) is still a proposal, below.
- **Rule (DEC-014):** the distributable never contains a private provider
  key. A scripted replay or the test double can show the interface, but
  neither is evidence of live AI behaviour.

## What has been verified

| Route | Status | Evidence |
| --- | --- | --- |
| Deterministic test double (`tools/provider-double/server.mjs`) | Tested. It is a fixture, not AI | `npm test` and `npm run test:e2e` (the C1 to C4 specs) |
| Google AI Studio, `gemini-flash-lite-latest`, via the Auto chain | **Tested live, 1 December 2026: exit 0** | `live-check-2026-12-01T19-36-58-891Z.json`; tool calling and structured output probed yes |
| Groq `openai/gpt-oss-120b`, Cohere `command-a-03-2025`, Cloudflare `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, Agnes `agnes-3.0-flash` | **Probed live, 1 December 2026**: tool calling and structured output yes | The Keys page's model test on Will's profile; next in his chain |
| Groq free plan, `openai/gpt-oss-20b` (Settings template) | Not tested on its own | Superseded by the chain above |
| Team-provided relay (Option A below) | **Proposed, not built** | None |

## Live check (for Will, using his own free key)

1. Create a free key at <https://console.groq.com/keys>. No card is needed
   for the free plan.
2. In the Nexus folder, in a PowerShell window, run:

   ```powershell
   npm run build
   npm run live:check
   ```

3. When asked, paste the key and press Enter. The prompt shows `*` for
   each character, so the key never appears on screen, in your PowerShell
   history or in an environment variable. Esc or Ctrl+C cancels without
   sending anything.
4. The script works on a disposable copy of the fictional sample:
   1. It starts a separate Nexus service with a temporary profile. The
      key goes to that service over its local API, and from there only to
      the provider.
   2. It probes tool calling and structured output.
   3. It asks "Which action from the kickoff still has no issue?" through
      the normal Ask path. Nexus must confirm, from the evidence of that
      run, that "Will writes the judge instructions" is untracked and
      that NEX-1 tracks "Hein builds the calendar view". Both must come
      from the kickoff's Actions heading, and both citations must open.
   4. It creates "Write the judge instructions" through the ordinary issue
      API, which makes NEX-2, then asks again in the same conversation.
      NEX-2 must now track the judge instructions.
   5. Before and after each Ask, it hashes the notes, `projects.json` and
      `issues.json`, and fails if Ask changed any of them.
   6. It stops the service and deletes the temporary profile, whatever
      the outcome. The key, any fragment of it and key-shaped strings are
      removed from the console output and from the report in
      `.tmp/live-check/`.
5. Read the result line and the exit status:

   | Exit | Meaning |
   | --- | --- |
   | 0 | Live pass |
   | 1 | The answer failed a check (for example insufficient evidence or a missing citation) |
   | 2 | Set-up problem (no key given, service not built, unexpected HTTP response) |
   | 3 | The provider rejected the key |
   | 4 | Timed out |
   | 5 | The model showed neither tool calling nor structured output |
   | 6 | The local test double answered: a fixture never counts as a live pass |
   | 7 | Other provider error |

6. Only on exit 0, record the provider, model, date and observed
   capabilities here and in `STATE.md`, and close Q1.

Optional: set `NEXUS_LIVE_MODEL` or `NEXUS_LIVE_BASE_URL` before the
command to try another model or route.

You can also run the check in the UI:

1. In **Settings → Add a provider**, choose the Groq template.
2. Paste the key and select **Add provider**. Nexus tests it
   automatically.
3. On Home, ask the question.

## Proposed routes for judges

### Option A: team-provided relay (proposed for PRD-091, not built)

- The team hosts a tiny OpenAI-compatible relay on a free serverless tier,
  for example a Cloudflare Worker. It holds the team's free-plan provider
  key as a server-side secret, which never reaches judges or the build.
- Judges get a per-judge **access code** through the private
  testing-instructions field of the Devpost form. In Settings they add a
  profile with:
  - the relay's `https://…/v1` URL as the base URL;
  - the pinned model;
  - the access code as the "key".
- The relay:
  - accepts only `/chat/completions` for the pinned model;
  - caps requests and tokens per code per day;
  - rejects large bodies;
  - stores no prompts;
  - stops working after the judging period ends (29 January 2027).
- Nexus needs no code changes, because the relay is an ordinary
  OpenAI-compatible profile.
- **Open checks before building:**
  - Do the provider's terms allow relaying a free-plan key for other
    people's use?
  - Is the free quota enough for the expected number of judges?
  - How are misuse and code revocation handled?

### Option B: the judge's own free key

The judge follows the Groq steps in the live check. This costs nothing, but
it needs an account.

### Option C: a local model, with no account

Ollama's OpenAI-compatible endpoint (`http://127.0.0.1:11434/v1`) is
allowed, because it runs on the same computer. It needs a model download
and suitable hardware, and the quality of its tool calls varies. It is
untested here.

### Not a route: replay or the test double

Fixture output is always labelled in the UI. It shows the interface only.
