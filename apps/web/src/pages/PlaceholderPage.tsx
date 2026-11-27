// A page with only a title and a sentence, such as Not found. Laid out as a view's title row,
// with an optional way on from it.
import { Link } from "react-router";

export function PlaceholderPage({ title, body, action }: { title: string; body: string; action?: { to: string; label: string } }) {
  return (
    <section className="page placeholder" aria-labelledby="ph-h">
      <h1 id="ph-h">{title}</h1>
      <p className="sub">{body}</p>
      {action ? <p className="placeholder-action"><Link className="btn" to={action.to}>{action.label}</Link></p> : null}
    </section>
  );
}
