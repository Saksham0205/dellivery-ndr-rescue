import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { ErrorsFilter } from './common/errors.filter.js';

/** Builds the whole application. Used by main.ts and by the tests. */
export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: ['error', 'warn'] });
  app.useBodyParser('json', { limit: '20kb' });
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_: Request, response: Response, next: NextFunction) => {
    response.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    next();
  });
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    exceptionFactory: ([first]) => {
      const problems = first?.constraints ?? {};
      return new BadRequestException(problems.isString ?? Object.values(problems)[0] ?? 'Bad request');
    },
  }));
  app.useGlobalFilters(new ErrorsFilter());
  app.enableShutdownHooks();
  return app;
}
