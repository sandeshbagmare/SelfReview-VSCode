import type { DiffDocument, DiffFileModel } from "../../shared/diff";
import type { FileId, SnapshotId } from "../../shared/git";
import type { ReviewThread } from "../../shared/review";
import type { ReviewError } from "../../shared/result";
import type { SourceSelection } from "../../diff/viewModel";

export type DiffMode = "split" | "unified";
export type LoadState<T> =
  | { readonly status: "notLoaded" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly value: T }
  | { readonly status: "error"; readonly error: ReviewError };
export interface FileRequest {
  readonly snapshotId: SnapshotId;
  readonly fileId: FileId;
}
export interface DiffViewProps {
  readonly document: LoadState<DiffDocument>;
  readonly files: ReadonlyMap<FileId, LoadState<DiffFileModel>>;
  readonly mode: DiffMode;
  readonly threads?: readonly ReviewThread[];
  readonly selection?: SourceSelection;
  readonly onRequestDocument: () => void;
  readonly onRequestFile: (request: FileRequest) => void;
  readonly onSelect: (selection: SourceSelection) => void;
  readonly onModeChange: (mode: DiffMode) => void;
  readonly onToggleFile?: (
    request: FileRequest & { expanded: boolean },
  ) => void;
}
