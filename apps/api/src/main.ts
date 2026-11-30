import { HttpAdapterHost, NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { AppModule } from "./app.module"
import { DbErrorFilter } from "./common/db-error.filter"

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)
  // CSV imports post the file as JSON: ~2,000 rows fits well under this.
  app.useBodyParser("json", { limit: "8mb" })
  app.setGlobalPrefix("v1")
  app.useGlobalFilters(new DbErrorFilter(app.get(HttpAdapterHost).httpAdapter))
  app.enableShutdownHooks()
  await app.listen(process.env.API_PORT ?? 4000)
}
void bootstrap()
