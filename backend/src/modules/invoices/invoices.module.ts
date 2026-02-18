import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { InvoicesService } from './invoices.service';
import { InvoicesController } from './invoices.controller';

@Module({
  imports: [BullModule.registerQueue({ name: 'invoices' })],
  controllers: [InvoicesController],
  providers: [InvoicesService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
