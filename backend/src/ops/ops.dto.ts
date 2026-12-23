import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString } from 'class-validator';
import type { WriteBody } from '../agent/types.js';

const short = () => Transform(({ value }) => String(value ?? '').trim().slice(0, 200));

export const DESK_ACTIONS = ['reattempt', 'address', 'payment-mode', 'rto'] as const;

/** A change made by the desk. Each action uses only its own fields. */
export class DeskActionDto {
  @IsIn(DESK_ACTIONS)
  action!: (typeof DESK_ACTIONS)[number];

  @short() date = '';
  @short() slot = '';
  @short() line1 = '';
  @short() landmark = '';
  @short() city = '';
  @short() pincode = '';
  @short() reason = '';

  toBody(): WriteBody {
    switch (this.action) {
      case 'reattempt':
        return { date: this.date, slot: this.slot, note: 'Booked by NDR desk' };
      case 'address':
        return { line1: this.line1, landmark: this.landmark, city: this.city, pincode: this.pincode };
      case 'payment-mode':
        return { mode: 'prepaid' };
      case 'rto':
        return { reason: this.reason || 'Confirmed by NDR desk' };
    }
  }
}

export class SandboxNdrDto {
  @IsOptional() @IsString() reason_code?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @IsString() customer_name?: string;
}
