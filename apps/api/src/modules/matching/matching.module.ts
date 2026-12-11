import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AssignmentsService } from './assignments.service';
import { MatchingController } from './matching.controller';
import { MatchingEngineService } from './matching-engine.service';

@Module({
  imports: [NotificationsModule.register()],
  controllers: [MatchingController],
  providers: [MatchingEngineService, AssignmentsService],
  exports: [MatchingEngineService, AssignmentsService],
})
export class MatchingModule {}
