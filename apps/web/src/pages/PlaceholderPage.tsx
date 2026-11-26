// A page with only a title and a sentence, such as Not found. Laid out as a view's title row.
export function PlaceholderPage({ title, body }: { title: string; body: string }) {
  return (
    <section className="page placeholder" aria-labelledby="ph-h">
      <h1 id="ph-h">{title}</h1>
      <p className="sub">{body}</p>
    </section>
  );
}
