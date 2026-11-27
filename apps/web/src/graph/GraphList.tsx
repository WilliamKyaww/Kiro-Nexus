// "Show as list": the same nodes and links as the drawing, as nested lists, for anyone who
// cannot use the drawing (wireframe features, Requirement 12.5). The filters apply here too.
// Since the UI port each group is a boxed list, one row per item with its links under it.
import { Link } from "react-router";
import "./graph.css";
import { Icon } from "../components/Icon";
import { describeItem, NeighbourList } from "./GraphSide";
import { linkCount, type GraphItem, type GraphModel } from "./model";

function Group({ title, items, model }: { title: string; items: GraphItem[]; model: GraphModel }) {
  if (items.length === 0) return null;
  const id = `graph-list-${title.toLowerCase()}`;
  return (
    <section className="graph-list-group" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className="graph-list-items">
        {items.map((item) => (
          <li key={item.id}>
            <p className="graph-list-head">
              <Icon name={item.kind === "note" ? "note" : "board"} />
              <Link to={item.href}>{item.label}</Link>{" "}
              <span className="graph-relation">{describeItem(item)}, {linkCount(item.neighbours.length)}</span>
            </p>
            {item.neighbours.length ? <NeighbourList item={item} model={model} label={`Links of ${item.label}`} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GraphList({ items, model }: { items: GraphItem[]; model: GraphModel }) {
  return (
    <div className="graph-list">
      <Group title="Notes" items={items.filter((i) => i.kind === "note")} model={model} />
      <Group title="Issues" items={items.filter((i) => i.kind === "issue")} model={model} />
    </div>
  );
}
