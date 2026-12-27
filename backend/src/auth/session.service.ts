import crypto from 'node:crypto';
import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { sameSecret } from '../common/secrets.js';
import { config } from '../config/config.js';

export const SESSION_MS = 12 * 3600e3;

/** Signed session cookies: "user.expiry.signature". Nothing is stored on the server. */
@Injectable()
export class SessionService {
  /**
   * Demo-only convenience for the judging build. The frontend displays these
   * credentials in locked fields, so this must never be enabled on a real
   * operator console.
   */
  demoCredentials() {
    if (!config.consolePassword || !config.appSecret) throw new ServiceUnavailableException('Set CONSOLE_PASSWORD and APP_SECRET to enable the console');
    return { user: config.consoleUser, password: config.consolePassword };
  }

  signIn(user: unknown, password: unknown): string {
    if (!config.consolePassword || !config.appSecret) throw new ServiceUnavailableException('Set CONSOLE_PASSWORD and APP_SECRET to enable the console');
    if (!sameSecret(user, config.consoleUser) || !sameSecret(password, config.consolePassword)) throw new UnauthorizedException('Wrong user name or password');
    const value = `${config.consoleUser}.${Date.now() + SESSION_MS}`;
    return `${value}.${this.sign(value)}`;
  }

  /** Returns the signed-in user, or null. */
  read(cookieHeader = ''): string | null {
    const raw = /(?:^|;\s*)session=([\w.%-]+)/.exec(cookieHeader)?.[1] ?? '';
    const [user, expires, signature] = raw.split('.');
    const valid = Boolean(config.appSecret && signature) && sameSecret(signature, this.sign(`${user}.${expires}`)) && Number(expires) > Date.now();
    return valid ? user : null;
  }

  private sign(value: string) {
    return crypto.createHmac('sha256', `session:${config.appSecret}`).update(value).digest('base64url');
  }
}
