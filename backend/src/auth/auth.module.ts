import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { SignInLimitService } from './sign-in-limit.service.js';
import { SessionService } from './session.service.js';

@Module({ controllers: [AuthController], providers: [SessionService, SignInLimitService], exports: [SessionService, SignInLimitService] })
export class AuthModule {}
