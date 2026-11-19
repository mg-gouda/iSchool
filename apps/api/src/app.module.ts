import { Module } from "@nestjs/common"
import { APP_GUARD } from "@nestjs/core"
import { AuthGuard } from "./auth/auth.guard"
import { HealthController } from "./health/health.controller"
import { MeController } from "./me/me.controller"

@Module({
  controllers: [HealthController, MeController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
