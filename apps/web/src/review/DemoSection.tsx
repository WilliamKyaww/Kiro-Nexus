import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { RunOutcome } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { changeUrl, describeOutcome, setReviewUi } from "./review";

/**
 * Fixed, clearly labelled operations that exercise the real review journal before an LLM does.
 * On Home it is the wireframe's "Try the review flow" block: a dashed strong hairline on the
 * Well, because these changes are not yet real. It is not amber: amber means awaiting review.
 */
export function DemoSection() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const run = useMutation({
    mutationFn: () => api.post<RunOutcome>("/review/demo"),
    onSuccess: (result) => {
      setReviewUi({ message: describeOutcome(result), feedbackFor: null });
      const first = result.changes.find((c) => c.state === "pending" || c.state === "conflicted" || c.state === "prepared");
      if (first) navigate(changeUrl(first));
      // The refresh follows the navigation. When it came first and was slow, the review bar had
      // already appeared and the first change could be accepted (moving on to the next) before
      // this navigation ran and took the page back to the first one.
      void client.invalidateQueries();
    },
  });
  return (
    <section className="try" aria-labelledby="demo-h">
      <div className="try-text">
        <h2 id="demo-h">Try the review flow</h2>
        <p>
          These are <strong>fixed demo operations, not AI</strong>. They tick an item in the kickoff note and move NEX-1's
          due date, writing both to the real files. You can then accept or reject each change on its own page.
        </p>
      </div>
      <button type="button" className="btn" onClick={() => run.mutate()} disabled={run.isPending}>Apply demo changes (fixed, not AI)</button>
      {run.error ? <div className="try-error"><ErrorNote error={run.error} /></div> : null}
    </section>
  );
}
