import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { InvoiceProcessor } from './processors/invoice.processor';
import { InventoryProcessor } from './processors/inventory.processor';

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        redis: {
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6379),
          password: config.get<string>('redis.password'),
        },
      }),
      inject: [ConfigService],
    }),
    BullModule.registerQueue({ name: 'invoices' }),
    BullModule.registerQueue({ name: 'inventory' }),
  ],
  providers: [InvoiceProcessor, InventoryProcessor],
})
export class QueuesModule {}
