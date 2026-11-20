import { HttpAdapterHost, NestFactory } from "@nestjs/core"
import { AppModule } from "./app.module"
import { DbErrorFilter } from "./common/db-error.filter"

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.setGlobalPrefix("v1")
  app.useGlobalFilters(new DbErrorFilter(app.get(HttpAdapterHost).httpAdapter))
  app.enableShutdownHooks()
  await app.listen(process.env.API_PORT ?? 4000)
}
void bootstrap()
