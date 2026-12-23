import { Transform } from 'class-transformer';
import { IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** A chat message typed by a customer or a desk member. */
export class MessageDto {
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  text!: string;
}
