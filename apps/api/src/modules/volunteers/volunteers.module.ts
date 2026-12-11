import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { VolunteersController } from './volunteers.controller';
import { VolunteersService } from './volunteers.service';

@Module({
  imports: [NotificationsModule.register()],
  controllers: [VolunteersController],
  providers: [VolunteersService],
  exports: [VolunteersService],
})
export class VolunteersModule {}
