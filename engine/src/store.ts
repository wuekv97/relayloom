import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg, { type PoolClient } from "pg";
import type { Address, Hash, Hex } from "viem";
import type { Polling } from "./polling.js";
import type { Job, Status } from "./types.js";

export interface Occurrence {
  id: Hash;
  slot: number;
}
export interface Lease extends Occurrence {
  owner: Address;
  lease: string;
  attempts: number;
}
export interface Intent extends Occurrence {
  raw: Hex;
  nonce: number;
  hash: Hash;
  observed: boolean;
  bumps: number;
  age: number;
  lease: string;
}

const schema = `
create table if not exists cursors(scope text primary key, height bigint not null, hash text not null);
create table if not exists workers(scope text, instance uuid primary key, seen timestamptz not null);
alter table workers add column if not exists valid_until timestamptz;
create table if not exists jobs(
  scope text, id text, slot bigint, primary key(scope,id,slot),
  owner text not null, state text not null, attempts int not null default 0,
  lease uuid, retry_at timestamptz not null default now(), error text,
  hash text, height bigint, gas numeric, prepare_ms int,
  updated timestamptz not null default now(), detail text not null default ''
);
create index if not exists eligible on jobs(scope,retry_at,slot)
  where state in ('scheduled','retry','waiting','simulating');
create index if not exists confirming on jobs(scope,height) where state='confirmed';
create index if not exists recent on jobs(scope,updated desc);
create index if not exists owner_history on jobs(scope,lower(owner),updated desc);
create table if not exists transitions(
  scope text,id text,slot bigint,seq bigint generated always as identity,
  primary key(scope,id,slot,seq), at timestamptz, state text, detail text
);
create or replace function stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.state <> old.state or new.hash is distinct from old.hash then
    new.updated := clock_timestamp();
  end if;
  return new;
end $$;
create or replace trigger timestamp_job before insert or update on jobs
  for each row execute function stamp();
create or replace function journal() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.state <> old.state or new.hash is distinct from old.hash then
    insert into transitions(scope,id,slot,at,state,detail) values
      (new.scope,new.id,new.slot,new.updated,new.state,coalesce(new.error,new.detail));
  end if;
  return new;
end $$;
create or replace trigger transition after insert or update on jobs
  for each row execute function journal();
create table if not exists outbox(
  signer text primary key, scope text not null, id text, slot bigint,
  nonce int not null, raw text not null, hash text not null,
  bumps int not null default 0, created timestamptz not null default now(),
  lease uuid, retry_at timestamptz not null default now(),
  foreign key(scope,id,slot) references jobs(scope,id,slot)
);
alter table outbox add column if not exists observed boolean not null default false;`;

// pg parses connectionString after every other option. A password-less URL
// therefore overrides a separate password field. Resolve the file first.
export function connectionString(address: string, passwordFile?: string) {
  if (!passwordFile) return address;
  if (!URL.canParse(address)) throw new Error("Invalid database URL");
  const url = new URL(address);
  if (!url.username || url.searchParams.has("password"))
    throw new Error("Expected role and no password query parameter");
  const secret = readFileSync(passwordFile, "utf8").replace(/\r?\n$/, "");
  if (!secret) throw new Error("Database password file is empty");
  url.password = encodeURIComponent(secret);
  return url.href;
}

export function database() {
  const local = fileURLToPath(new URL("../.state", import.meta.url));
  const pool = new pg.Pool({
    ...(process.env.DATABASE_URL
      ? {
          connectionString: connectionString(process.env.DATABASE_URL, process.env.DB_PASSWORD_FILE),
        }
      : {
          host: process.env.RELAYLOOM_DB_DIR || local,
          user: "relayloom",
          database: "postgres",
          port: 55438,
        }),
    max: 12,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    idle_in_transaction_session_timeout: 30000,
  });
  pool.on("error", () => console.error(JSON.stringify({ event: "database_connection_lost" })));
  return pool;
}

export const finalStates = "('revoked','expired','orphaned','confirmed','finalized')";

export class Store {
  readonly instance = randomUUID();
  constructor(
    readonly pool: pg.Pool,
    readonly scope: string,
    readonly signer: string,
    readonly dailyLimit?: number,
  ) {}

  async transaction<T>(handler: (tx: PoolClient) => Promise<T>) {
    const tx = await this.pool.connect();
    // pg-pool only handles errors for idle connections. Keep this handler
    // installed while the client is checked out, including during RPC waits.
    let broken = false;
    const disconnected = () => {
      broken = true;
    };
    tx.on("error", disconnected);
    try {
      await tx.query("begin");
      const result = await handler(tx);
      await tx.query("commit");
      return result;
    } catch (error) {
      if (!broken) await tx.query("rollback").catch(disconnected);
      throw error;
    } finally {
      tx.off("error", disconnected);
      tx.release(broken);
    }
  }
  async migrate() {
    await this.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock(16357912)");
      // Skip DDL entirely once the migration has committed. Replacing triggers
      // on every replica startup can deadlock with a live worker or status read.
      await tx.query("create table if not exists relayloom_migrations(version int primary key)");
      const migration = await tx.query(
        "insert into relayloom_migrations values(2) on conflict do nothing",
      );
      if (migration.rowCount) await tx.query(schema);
      const budget = await tx.query("insert into relayloom_migrations values(3) on conflict do nothing");
      if (budget.rowCount)
        await tx.query(`create table if not exists daily_intents(
        signer text, day date, used bigint not null, primary key(signer,day))`);
    });
  }
  async canSponsor() {
    if (this.dailyLimit === undefined) return true;
    const result = await this.pool.query(
      "select from daily_intents where signer=$1 and day=(now() at time zone 'UTC')::date and used >= $2",
      [this.signer, this.dailyLimit],
    );
    return result.rowCount === 0;
  }
  async heartbeat(windowMs = 30000) {
    await this.pool.query(
      `insert into workers(scope,instance,seen,valid_until)
         values($1,$2,now(),now()+$3*interval '1 millisecond')
       on conflict(instance) do update set seen=excluded.seen,valid_until=excluded.valid_until`,
      [this.scope, this.instance, windowMs],
    );
  }

  async offline() {
    await this.pool.query("delete from workers where scope=$1 and instance=$2", [
      this.scope,
      this.instance,
    ]);
  }

  /** Chain time controls the lease. A local clock ahead of the tip can only
   * shorten the wake-up delay. PostgreSQL time controls retries and leases. */
  async nextPoll(tip: number, { activeMs, idleMs }: Polling) {
    if (activeMs === idleMs) return activeMs;
    const wake = await this.pool.query<{ busy: boolean; delay: number | null }>(
      `
      select exists(select from outbox where scope=$1)
          or exists(select from jobs where scope=$1 and state='confirmed' and gas is not null) as busy,
        case when exists(select from daily_intents where signer=$4
          and day=(now() at time zone 'UTC')::date and used >= $5) then
          extract(epoch from (date_trunc('day',now() at time zone 'UTC') + interval '1 day' - (now() at time zone 'UTC')))*1000
        else min(greatest(
          slot::float8*1000 - greatest($2::float8,extract(epoch from now())*1000) - $3::float8,
          extract(epoch from retry_at-now())*1000
        )) end::float8 as delay
      from jobs
      where scope=$1 and state in ('scheduled','retry','waiting','simulating')`,
      [this.scope, tip * 1000, 2 * activeMs, this.signer, this.dailyLimit ?? null],
    );
    const { busy, delay } = wake.rows[0]!;
    return busy ? activeMs : Math.max(activeMs, Math.min(idleMs, Math.floor(delay ?? idleMs)));
  }

  async lease(now: number): Promise<Lease | undefined> {
    const result = await this.pool.query(
      `
      with selected as (
        select id,slot from jobs where scope=$1 and slot <= $2 and retry_at <= now()
        and state in ('scheduled','retry','waiting','simulating')
        and not exists(select from outbox where signer=$3)
        and not exists(select from daily_intents where signer=$3
          and day=(now() at time zone 'UTC')::date and used >= $5)
        order by retry_at,slot,id for update skip locked limit 1
      )
      update jobs j set lease=$4, retry_at=now()+interval '60 seconds',
        state='simulating',error=null,detail='Checking eligibility and gas'
      from selected s where j.scope=$1 and j.id=s.id and j.slot=s.slot
      returning j.id,j.slot::float8,j.owner,j.lease,j.attempts`,
      [this.scope, now, this.signer, randomUUID(), this.dailyLimit ?? null],
    );
    return result.rows[0];
  }

  async release(
    item: Lease,
    state: "scheduled" | "expired" | "revoked" | "waiting" | "retry" | "dead",
    detail: string,
    delay: number,
  ) {
    const failure = state === "retry" || state === "dead";
    await this.pool.query(
      `update jobs set state=$5,lease=null,
      error=$6, detail=$7, retry_at=now()+$8*interval '1 second',attempts=attempts+$9
      where scope=$1 and id=$2 and slot=$3 and lease=$4`,
      [
        this.scope,
        item.id,
        item.slot,
        item.lease,
        state,
        failure ? detail : null,
        detail,
        delay,
        failure ? 1 : 0,
      ],
    );
  }

  async reserve(
    item: Lease,
    prepare: () => Promise<Pick<Intent, "raw" | "hash" | "nonce">>,
    start: number,
  ) {
    return this.transaction(async (tx) => {
      const key = [this.scope, item.id, item.slot, item.lease];
      // The lock covers nonce acquisition and durable reservation, never broadcast.
      const lock = await tx.query("select pg_try_advisory_xact_lock(hashtextextended($1, 0)) as ok", [
        this.signer,
      ]);
      if (!lock.rows[0].ok) return false;
      if ((await tx.query("select from outbox where signer=$1", [this.signer])).rowCount) return false;
      const current = await tx.query(
        `select from jobs where scope=$1 and id=$2 and slot=$3
        and lease=$4 and retry_at>now() for update`,
        key,
      );
      if (!current.rowCount) return false;
      // Charge each new nonce reservation once under the same signer lock.
      // Failed preparation rolls back, replacements keep their original nonce.
      if (this.dailyLimit !== undefined) {
        const charged = await tx.query(
          `insert into daily_intents values($1,(now() at time zone 'UTC')::date,1)
          on conflict(signer,day) do update set used=daily_intents.used+1
          where daily_intents.used<$2`,
          [this.signer, this.dailyLimit],
        );
        if (!charged.rowCount) return false;
      }
      const intent = await prepare();
      const result = await tx.query(
        `insert into outbox(scope,id,slot,signer,nonce,raw,hash)
        values($1,$2,$3,$4,$5,$6,$7) on conflict(signer) do nothing`,
        [this.scope, item.id, item.slot, this.signer, intent.nonce, intent.raw, intent.hash],
      );
      if (!result.rowCount) return false;
      await tx.query(
        `update jobs set state='ready',lease=null,attempts=attempts+1,hash=$5,
        detail=$5, prepare_ms=$6 where scope=$1 and id=$2 and slot=$3 and lease=$4`,
        [...key, intent.hash, Math.round(performance.now() - start)],
      );
      return true;
    });
  }

  async takeIntent(): Promise<Intent | undefined> {
    const r = await this.pool.query(
      `update outbox set lease=$3,retry_at=now()+interval '60 seconds'
      where signer=$1 and scope=$2 and retry_at<=now()
      returning id,slot::float8,nonce,raw,hash,bumps,lease,observed,
        extract(epoch from now()-created)::float8 as age`,
      [this.signer, this.scope, randomUUID()],
    );
    return r.rows[0];
  }

  /** Fence every outbox mutation. A newer lease or canonical event always wins. */
  async settle(
    item: Intent,
    state: "pending" | "replaced" | "reconciling" | "retry" | "mined",
    detail: string,
    replacement?: Pick<Intent, "raw" | "hash">,
    observed = state === "pending",
  ) {
    return this.transaction(async (tx) => {
      const key = [this.signer, this.scope, item.lease];
      // A receipt may arrive before the scanner covers its block. If that
      // block disappears before the next scan there is no checkpoint to rewind.
      // Keep the signed bytes until the matching canonical event is durable.
      if (state === "mined") {
        const indexed = await tx.query(
          "select from jobs where scope=$1 and id=$2 and slot=$3 and hash=$4 and height is not null for update",
          [this.scope, item.id, item.slot, item.hash],
        );
        if (!indexed.rowCount) {
          await tx.query(
            "update outbox set lease=null,retry_at=now()+interval '1 second' where signer=$1 and scope=$2 and lease=$3",
            key,
          );
          return;
        }
      }
      const done = state === "mined" || state === "retry";
      const result = await tx.query(
        done
          ? `delete from outbox where signer=$1 and scope=$2 and lease=$3`
          : replacement
            ? `update outbox set raw=$4,hash=$5,bumps=bumps+1,created=now(),retry_at=now(),lease=null
            where signer=$1 and scope=$2 and lease=$3`
            : `update outbox set retry_at=now()+interval '2 seconds',lease=null,observed=observed or $4
            where signer=$1 and scope=$2 and lease=$3`,
        replacement ? [...key, replacement.raw, replacement.hash] : done ? key : [...key, observed],
      );
      if (!result.rowCount || state === "mined") return;
      await tx.query(
        `update jobs set state=case when $4='retry' and attempts>=6 then 'dead' else $4 end,
        error=case when $4 in ('retry','reconciling') then $5 end, detail=$5,hash=$6,
        retry_at=now()+least(60,power(2,least(attempts,6)))*interval '1 second'
        where scope=$1 and id=$2 and slot=$3 and state not in ${finalStates}`,
        [this.scope, item.id, item.slot, state, detail, replacement?.hash ?? item.hash],
      );
    });
  }

  async status(head: number, owner?: Address) {
    const stats = await this.pool.query<
      Pick<Status, "queued" | "pending" | "dead" | "retries" | "workers" | "latencyMs">
    >(
      `
      select count(*) filter(where state in ('scheduled','waiting','simulating','retry'))::int queued,
        count(*) filter(where state in ('ready','pending','replaced','reconciling')
          or (state in ('revoked','expired','orphaned') and exists(
            select from outbox b where (b.scope,b.id,b.slot)=(jobs.scope,jobs.id,jobs.slot)
          )))::int pending,
        count(*) filter(where state='dead')::int dead,
        coalesce(sum(greatest(0,attempts-1)),0)::int retries,round(avg(prepare_ms))::int "latencyMs",
        (select count(*)::int from workers where scope=$1 and coalesce(valid_until,seen+interval '30 seconds')>now()) workers
      from jobs where scope=$1`,
      [this.scope],
    );
    const result = await this.pool.query<Job>(
      `select j.id,j.slot::float8,j.owner,j.state,j.hash,
      j.attempts,j.error,j.updated "updatedAt",j.gas::text "gasUsed",
      greatest(0,$2::bigint-j.height+1)::int confirmations,
      (select json_agg(t order by seq) from
        (select state,at,detail,seq from transitions where scope=$1 and id=j.id and slot=j.slot
        order by seq desc limit 32) t) history
      from jobs j where scope=$1 and ($3::text is null or lower(j.owner)=lower($3))
      order by updated desc,id,slot desc limit 100`,
      [this.scope, head, owner],
    );
    return { ...stats.rows[0]!, jobs: result.rows };
  }
}
