import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { TmsError } from '../tms/tms.client.js';
import { log, messageOf } from './log.js';

/** Every error leaves the API as { error: "message" }, and unexpected ones say nothing about our insides. */
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const status = statusOf(error);
    if (status >= 500) log('request.failed', { path: http.getRequest<Request>().route?.path ?? 'unknown', reason: error instanceof TmsError ? error.code : messageOf(error) });
    const known = error instanceof HttpException || error instanceof TmsError || status < 500;
    http.getResponse<Response>().status(status).json({ error: known ? messageOf(error) : 'Something went wrong' });
  }
}

function statusOf(error: unknown): number {
  if (error instanceof HttpException) return error.getStatus();
  if (error instanceof TmsError) return { 0: 503, 401: 401, 404: 404 }[error.status] ?? 502;
  const status = (error as { status?: unknown } | null)?.status; // body-parser: too large, bad encoding
  return typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
}
