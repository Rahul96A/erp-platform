import {
  IsString,
  IsEmail,
  IsOptional,
  IsDateString,
  IsNumber,
  IsPositive,
  IsArray,
  ValidateNested,
  Min,
  IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePurchaseOrderLineItemDto {
  @IsString()
  description!: string;

  @IsNumber()
  @IsPositive()
  quantity!: number;

  @IsNumber()
  @IsPositive()
  unitPrice!: number; // dollars — converted to cents in service

  @IsUUID()
  @IsOptional()
  productId?: string;
}

export class CreatePurchaseOrderDto {
  @IsString()
  supplierName!: string;

  @IsEmail()
  @IsOptional()
  supplierEmail?: string;

  @IsDateString()
  @IsOptional()
  expectedDate?: string;

  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderLineItemDto)
  lineItems!: CreatePurchaseOrderLineItemDto[];
}
