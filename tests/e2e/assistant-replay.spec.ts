import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

test("edits a historical prompt with a one-run model, preserves earlier messages and exports the result", async ({ page }) => {
  const base = await tempDir("nexus-replay-ui-");
  const double = await startProviderDouble();
  let service: Service | undefined;
  try {
    service = await startService(join(base, "profile"), join(base, "workspace"), ["--init-sample"], { NEXUS_VAULT_PROTECTION: "file" });
    const api = await apiSession(service);
    for (const [name, model] of [["Fictional default", "nexus-test-double"], ["Fictional alternate", "nexus-test-double-structured"]]) {
      const saved = await api("POST", "/keys", { custom: { name, baseUrl: double.baseUrl, model }, key: "nexus-fake-e2e-replay" });
      expect(saved.status).toBe(201);
      await api("POST", `/key-providers/${saved.body.providerId}/models/test`, { modelId: model });
    }
    await page.goto(await launchUrl(service));
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Chat", exact: true }).click();
    const composer = page.getByRole("form", { name: "Ask about your notes and projects" });
    const initial = "Which action from the kickoff still has no issue?";
    await composer.getByRole("textbox").fill(initial);
    await composer.getByRole("button", { name: "Send", exact: true }).click();
    const answers = page.getByRole("article", { name: "Answer" });
    await expect(answers.last()).toContainText("has no matching issue");
    await page.getByText("Conversation actions", { exact: true }).click();
    const selector = page.getByRole("combobox", { name: "Choose a message" });
    await selector.selectOption({ index: 2 });
    const regen = page.getByRole("button", { name: "Regenerate", exact: true });
    await regen.click();
    const dialog = page.getByRole("dialog", { name: "Regenerate answer" });
    await expect(dialog).toContainText(initial);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(regen).toBeFocused();

    await page.getByRole("button", { name: "Edit and resend" }).click();
    const edit = page.getByRole("dialog", { name: "Edit and resend" });
    const revised = "Which action from the kickoff is already tracked?";
    await edit.getByRole("textbox", { name: "Revised prompt" }).fill(revised);
    await edit.getByRole("combobox", { name: "Model for this answer" }).selectOption({ label: "Fictional alternate · nexus-test-double-structured" });

    const id = new URL(page.url()).pathname.split("/").at(-1);
    await api("PATCH", `/conversations/${id}`, { title: "Fictional renamed conversation" });
    await edit.getByRole("button", { name: "Send revision" }).click();
    await expect(edit.getByRole("alert")).toContainText("conversation changed");
    await edit.getByRole("button", { name: "Reload latest messages" }).click();
    await expect(edit.getByRole("textbox", { name: "Revised prompt" })).toHaveValue(revised);
    await edit.getByRole("button", { name: "Send revision" }).click();
    await expect(answers).toHaveCount(2);
    await expect(answers.first()).toContainText("has no matching issue");
    await expect(answers.last().getByLabel("Answered by")).toContainText("Fictional alternate");
    await expect(page.getByTestId("model-chip").first()).toHaveText(/Model: nexus-test-double via/);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Markdown" }).click();
    const bytes = await readFile((await (await download).path())!, "utf8");
    expect(bytes).toContain(initial);
    expect(bytes).toContain(revised);
    expect(bytes).toContain("kickoff.md");
  } finally {
    await service?.stop();
    await double.close();
    await rm(base, { recursive: true, force: true });
  }
});
