import type { DiffFileSummary } from "../shared/diff";
import type { FileTreeNode } from "./viewModel";
interface Folder {
  kind: "folder";
  id: string;
  name: string;
  path: string;
  additions: number;
  deletions: number;
  children: (Folder | Extract<FileTreeNode, { kind: "file" }>)[];
}
/** Build a literal forward-slash display tree without resolving filesystem paths. */
export function buildFileTree(
  files: readonly DiffFileSummary[],
): readonly FileTreeNode[] {
  const roots: Folder["children"] = [];
  const folders = new Map<string, Folder>();
  for (const file of files) {
    const path = file.newPath ?? file.oldPath ?? "";
    const segments = path.split("/");
    let children = roots,
      prefix = "";
    for (let i = 0; i < segments.length - 1; i++) {
      const name = segments[i] ?? "";
      prefix += (i === 0 ? "" : "/") + name;
      let folder = folders.get(prefix);
      if (!folder) {
        folder = {
          kind: "folder",
          id: `folder:${prefix}`,
          name,
          path: prefix,
          additions: 0,
          deletions: 0,
          children: [],
        };
        folders.set(prefix, folder);
        children.push(folder);
      }
      folder.additions += file.additions;
      folder.deletions += file.deletions;
      children = folder.children;
    }
    children.push({
      kind: "file",
      id: `file:${JSON.stringify([file.snapshotId, file.fileId])}`,
      name: segments[segments.length - 1] ?? "",
      path,
      additions: file.additions,
      deletions: file.deletions,
      file,
    });
  }
  const pending = [roots];
  while (pending.length > 0) {
    const nodes = pending.pop();
    if (!nodes) break;
    nodes.sort((a, b) =>
      a.kind !== b.kind
        ? a.kind === "folder"
          ? -1
          : 1
        : a.name < b.name
          ? -1
          : a.name > b.name
            ? 1
            : a.id < b.id
              ? -1
              : a.id > b.id
                ? 1
                : 0,
    );
    for (const node of nodes)
      if (node.kind === "folder") pending.push(node.children);
  }
  return roots;
}
