import {
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsDateString,
  IsUUID,
  Min,
  MaxLength,
} from 'class-validator';
import { EmploymentType, EmployeeStatus } from '@prisma/client';

export class CreateEmployeeDto {
  @IsString()
  @MaxLength(50)
  firstName!: string;

  @IsString()
  @MaxLength(50)
  lastName!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MaxLength(100)
  jobTitle!: string;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @IsOptional()
  @IsEnum(EmployeeStatus)
  status?: EmployeeStatus;

  @IsOptional()
  @IsNumber()
  @Min(0)
  salary?: number;

  @IsDateString()
  hireDate!: string;

  @IsOptional()
  @IsUUID()
  managerId?: string;
}
