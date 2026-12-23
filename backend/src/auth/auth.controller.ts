import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SignInLimitService } from './sign-in-limit.service.js';
import { SESSION_MS, SessionService } from './session.service.js';

@Controller('api')
export class AuthController {
  constructor(private readonly sessions: SessionService, private readonly limit: SignInLimitService) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { user?: unknown; password?: unknown } | undefined, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    // The site and the host add their own addresses after the visitor's, so the first one is theirs.
    const visitor = request.get('x-forwarded-for')?.split(',')[0].trim() || request.ip || 'unknown';
    const session = await this.limit.attempt(visitor, () => this.sessions.signIn(body?.user, body?.password));
    response.cookie('session', session, { httpOnly: true, sameSite: 'strict', secure: request.secure, maxAge: SESSION_MS });
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie('session');
    return { ok: true };
  }
}
