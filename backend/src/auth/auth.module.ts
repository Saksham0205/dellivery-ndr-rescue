import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { SessionService } from './session.service.js';

@Module({ controllers: [AuthController], providers: [SessionService], exports: [SessionService] })
export class AuthModule {}
