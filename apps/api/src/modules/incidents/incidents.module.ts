import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { IncidentStateMachineService } from './incident-state-machine.service';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';
import { PriorityEngineService } from './priority-engine.service';

@Module({
  imports: [NotificationsModule.register()],
  controllers: [IncidentsController],
  providers: [
    IncidentsService,
    PriorityEngineService,
    IncidentStateMachineService,
  ],
  exports: [
    IncidentsService,
    PriorityEngineService,
    IncidentStateMachineService,
  ],
})
export class IncidentsModule {}
