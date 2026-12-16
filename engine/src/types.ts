import type { Address, Hash } from "viem";

export type State =
  | "scheduled"
  | "paused"
  | "waiting"
  | "simulating"
  | "ready"
  | "pending"
  | "confirmed"
  | "finalized"
  | "retry"
  | "dead"
  | "revoked"
  | "expired"
  | "replaced"
  | "reconciling"
  | "orphaned";

export type Transition = { state: State; at: string; detail: string };

export interface Job {
  id: Hash;
  owner: Address;
  slot: number;
  state: State;
  attempts: number;
  hash: Hash | null;
  error: string | null;
  gasUsed: string | null;
  confirmations: number;
  updatedAt: string;
  history: Transition[];
}

export interface Status {
  chainId: number;
  head: number;
  executor: Address;
  /** Whether the requested owner is within the configured gas sponsorship policy. */
  sponsored: boolean;
  workers: number;
  queued: number;
  pending: number;
  retries: number;
  dead: number;
  /** Average preparation time for jobs signed here, in ms. */
  latencyMs: number | null;
  providers: { name: string; ok: boolean; latencyMs: number | null }[];
  jobs: Job[];
}
