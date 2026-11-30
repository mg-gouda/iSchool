import { Module } from "@nestjs/common"
import { APP_GUARD } from "@nestjs/core"
import { AuthGuard } from "./auth/auth.guard"
import { HealthController } from "./health/health.controller"
import { MeController } from "./me/me.controller"
import { CoursesController, CoursesService } from "./lms/courses"
import { OutlineController } from "./lms/outline"
import { NotificationsController, NotificationsService } from "./notify/notifications"
import { OutboxService } from "./outbox/outbox"
import { AcademicController } from "./sms/academic.controller"
import { AttendanceController } from "./sms/attendance.controller"
import { ImportController } from "./sms/import.controller"
import { LoginsController } from "./sms/logins.controller"
import { RostersController } from "./sms/rosters.controller"
import { StaffController } from "./sms/staff.controller"
import { StudentsController } from "./sms/students.controller"
import { TimetableController } from "./sms/timetable.controller"

@Module({
  controllers: [HealthController, MeController, AcademicController, StudentsController, RostersController, ImportController, StaffController, AttendanceController, NotificationsController, TimetableController, CoursesController, OutlineController, LoginsController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }, OutboxService, NotificationsService, CoursesService],
  exports: [OutboxService],
})
export class AppModule {}
