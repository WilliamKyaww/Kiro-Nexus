import { Link, useSearchParams } from "react-router";
import { Icon } from "../components/Icon";

/**
 * Shown on a note or issue opened from a citation, so the user can return to the answer. The
 * arrow is drawn; the link keeps its name, "← Back to conversation", for assistive technology.
 */
export function BackToConversation() {
  const [params] = useSearchParams();
  const from = params.get("from");
  if (!from || !/^\/c\/cnv_[0-9A-HJKMNP-TV-Z]{26}$/.test(from)) return null;
  return <p className="back-link"><Link to={from}><Icon name="chevron-left" /><span className="sr-only">← </span>Back to conversation</Link></p>;
}
