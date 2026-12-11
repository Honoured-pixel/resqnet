import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';

@Module({})
export class NotificationsModule {
  static register(): DynamicModule {
    const bullEnabled = process.env.BULLMQ_ENABLED !== 'false';
    return {
      module: NotificationsModule,
      imports: bullEnabled ? [BullModule.registerQueue({ name: 'notifications' })] : [],
      controllers: [NotificationsController],
      providers: [
        NotificationsService,
        ...(bullEnabled ? [NotificationsProcessor] : []),
      ],
      exports: [NotificationsService],
    };
  }
}
