import type { Result } from "./result";
import type { RepositoryId } from "./git";

export type ProviderId = "github" | "bitbucket" | "gitlab";

export interface RemoteRepository {
  readonly provider: ProviderId;
  readonly origin: string;
  readonly namespace: readonly string[];
  readonly name: string;
}

export interface PullRequestLocator {
  readonly repository: RemoteRepository;
  readonly number: number;
}

export interface RemoteBranch {
  readonly repository: RemoteRepository;
  readonly name: string;
}

export interface PullRequestQuery {
  readonly repository: RemoteRepository;
  readonly source: RemoteBranch;
  readonly target: RemoteBranch;
}

export interface RemoteRevision {
  readonly token: string;
  readonly mode: "conditional" | "preflight";
}

export interface DescriptionSnapshot {
  readonly markdown: string;
  readonly revision: RemoteRevision;
  readonly updatedAt?: string;
}

export interface PullRequestSummary {
  readonly locator: PullRequestLocator;
  readonly url: string;
  readonly title: string;
  readonly state: "open" | "merged" | "closed";
  readonly source: RemoteBranch;
  readonly target: RemoteBranch;
  readonly reviewers: readonly { readonly id: string; readonly name: string }[];
}

export interface PullRequestDetails {
  readonly summary: PullRequestSummary;
  readonly description: DescriptionSnapshot;
}

export interface RemoteCapabilities {
  readonly descriptionWrite: boolean;
  readonly conditionalDescriptionWrite: boolean;
  readonly reviewerDisplay: boolean;
}

export interface RemoteRequestContext {
  readonly signal: AbortSignal;
  readonly interactiveAuthentication: boolean;
}

export interface DescriptionWrite {
  readonly locator: PullRequestLocator;
  readonly markdown: string;
  readonly expected: RemoteRevision;
}

export interface RemoteProvider {
  readonly id: ProviderId;
  capabilities(repository: RemoteRepository): RemoteCapabilities;
  findPullRequests(
    query: PullRequestQuery,
    context: RemoteRequestContext,
  ): Promise<Result<readonly PullRequestSummary[]>>;
  getPullRequest(
    locator: PullRequestLocator,
    context: RemoteRequestContext,
  ): Promise<Result<PullRequestDetails>>;
  updateDescription(
    write: DescriptionWrite,
    context: RemoteRequestContext,
  ): Promise<Result<DescriptionSnapshot>>;
}

export interface DescriptionState {
  readonly repositoryId: RepositoryId;
  readonly localMarkdown: string;
  readonly baseMarkdown?: string;
  readonly remoteRevision?: RemoteRevision;
  readonly pairing?: PullRequestLocator;
  readonly syncState:
    "unpaired" | "inSync" | "localChanges" | "remoteChanged" | "conflict";
}
