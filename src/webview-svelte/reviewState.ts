import type { DiffDocument, DiffFileModel } from "../shared/diff";
import type { FileId } from "../shared/git";
import type { SliceBootstrap } from "../panel/sliceData";
import type { SourceSelection } from "../diff/viewModel";
import type { DiffMode, FileRequest, LoadState } from "./diff/types";
import type { ReviewTransport } from "./transport";

export interface ReviewClientState {
  readonly bootstrap: LoadState<SliceBootstrap>;
  readonly document: LoadState<DiffDocument>;
  readonly files: ReadonlyMap<FileId, LoadState<DiffFileModel>>;
  readonly mode: DiffMode;
  readonly selection?: SourceSelection;
}
export interface ReviewState {
  getSnapshot(): ReviewClientState;
  subscribe(listener: (state: ReviewClientState) => void): () => void;
  load(): Promise<void>;
  refresh(): Promise<void>;
  requestFile(request: FileRequest): Promise<void>;
  select(selection: SourceSelection): void;
  setMode(mode: DiffMode): void;
  dispose(): void;
}
/** Owns only client generations, lazy load state and visual source selection. */
export function createReviewState(_transport: ReviewTransport): ReviewState {
  const state: ReviewClientState = {
    bootstrap: { status: "notLoaded" },
    document: { status: "notLoaded" },
    files: new Map(),
    mode: "split",
  };
  return {
    getSnapshot: () => state,
    subscribe: (_listener) => () => {},
    load: async () => {},
    refresh: async () => {},
    requestFile: async (_request) => {},
    select(_selection) {},
    setMode(_mode) {},
    dispose() {},
  };
}
