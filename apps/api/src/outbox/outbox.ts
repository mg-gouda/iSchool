import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common"
import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm"
import { db, pg, type Tx } from "../db/client"
import { outbox } from "../db/schema/core"

export type OutboxEvent = { id: number; tenantId: string; topic: string; payload: unknown }
export type Handler = (event: OutboxEvent) => Promise<void>

const MAX_ATTEMPTS = 10

// Call inside withTenant(), in the same tx as the change it announces → event exists iff the change committed.
export const emit = (tx: Tx, topic: string, payload: unknown) =>
  tx.insert(outbox).values({ tenantId: sql`current_setting('app.tenant_id')::uuid`, topic, payload })

// One batch. Only topics with a handler are claimed, so events wait (not fail) until their consumer is deployed.
// Failures back off 2^n s; after MAX_ATTEMPTS the row stays as a dead letter (processed_at null, inspect last_error).
export async function drainOutbox(handlers: Map<string, Handler>, batch = 50): Promise<number> {
  if (!handlers.size) return 0
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(outbox)
      .where(and(isNull(outbox.processedAt), inArray(outbox.topic, [...handlers.keys()]), lte(outbox.availableAt, sql`now()`), sql`${outbox.attempts} < ${MAX_ATTEMPTS}`))
      .orderBy(outbox.id)
      .limit(batch)
      .for("update", { skipLocked: true })

    for (const row of rows) {
      try {
        await handlers.get(row.topic)!(row)
        await tx.update(outbox).set({ processedAt: sql`now()` }).where(eq(outbox.id, row.id))
      } catch (err) {
        await tx
          .update(outbox)
          .set({ attempts: row.attempts + 1, lastError: String(err), availableAt: sql`now() + make_interval(secs => ${2 ** row.attempts})` })
          .where(eq(outbox.id, row.id))
      }
    }
    return rows.length
  })
}

// Runs in the API process: LISTEN for instant wake-up, 5s poll as backstop (missed notifies, retries coming due).
// ponytail: in-process worker; split into its own deployment (same code) when handler load warrants.
@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger("Outbox")
  private readonly handlers = new Map<string, Handler>()
  private timer?: NodeJS.Timeout
  private unlisten?: () => Promise<void>
  private draining = false

  on(topic: string, handler: Handler) {
    this.handlers.set(topic, handler)
  }

  async onApplicationBootstrap() {
    this.unlisten = (await pg.listen("outbox", () => void this.tick())).unlisten
    this.timer = setInterval(() => void this.tick(), 5000)
    void this.tick()
  }

  async onApplicationShutdown() {
    clearInterval(this.timer)
    await this.unlisten?.()
  }

  private async tick() {
    if (this.draining) return
    this.draining = true
    try {
      while ((await drainOutbox(this.handlers)) > 0);
    } catch (err) {
      this.log.error(err)
    } finally {
      this.draining = false
    }
  }
}
