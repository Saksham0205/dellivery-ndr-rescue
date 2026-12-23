import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class StartConversationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  awb!: string;

  @IsString()
  @IsNotEmpty()
  tms_api_key!: string;
}

export class EvalMessageDto {
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  text!: string;
}
