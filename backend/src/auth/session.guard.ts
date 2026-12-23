import { CanActivate, createParamDecorator, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { SessionService } from './session.service.js';

type SignedIn = Request & { user?: string };

/** Lets a request through only with a valid session cookie. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<SignedIn>();
    const user = this.sessions.read(request.headers.cookie);
    if (!user) throw new UnauthorizedException('Please sign in');
    request.user = user;
    return true;
  }
}

/** The signed-in desk member, as a controller argument. */
export const User = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<SignedIn>().user);
