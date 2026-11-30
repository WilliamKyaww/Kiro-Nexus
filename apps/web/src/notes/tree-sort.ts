export type TreeOrder = "name-asc" | "name-desc" | "modified-asc" | "modified-desc" | "created-asc" | "created-desc";
export interface TreeTimes { hasCreation: boolean; times: Record<string, { modified: number; created?: number }> }
export function treeOrder(order: TreeOrder, times?: TreeTimes["times"]) {
  const sign = order.endsWith("asc") ? 1 : -1;
  return (a: string, b: string) => {
    const names = a.localeCompare(b, "en-GB") || (a < b ? -1 : a > b ? 1 : 0);
    if (order.startsWith("name")) return names * sign;
    const field = order.startsWith("created") ? "created" : "modified";
    const x = times?.[a]?.[field], y = times?.[b]?.[field];
    if (x === undefined && y !== undefined) return 1;
    if (x !== undefined && y === undefined) return -1;
    return x !== undefined && y !== undefined && x !== y ? (x - y) * sign : names;
  };
}
