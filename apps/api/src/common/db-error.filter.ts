import { ArgumentsHost, BadRequestException, Catch, ConflictException } from "@nestjs/common"
import { BaseExceptionFilter } from "@nestjs/core"

// Postgres constraint errors → proper 4xx instead of 500. Drizzle wraps the driver error in `cause`.
const map: Record<string, () => Error> = {
  "23505": () => new ConflictException("Already exists"),
  "23503": () => new BadRequestException("Referenced record does not exist"),
  "23514": () => new BadRequestException("Value not allowed"),
}

@Catch()
export class DbErrorFilter extends BaseExceptionFilter {
  catch(err: unknown, host: ArgumentsHost) {
    const e = err as { code?: string; cause?: { code?: string } }
    const mapped = map[e?.cause?.code ?? e?.code ?? ""]
    super.catch(mapped ? mapped() : err, host)
  }
}
