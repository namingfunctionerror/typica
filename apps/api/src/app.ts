import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import { ApiController } from './api.controller.js';
import { ApiService } from './api.service.js';
import { Database } from './database.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { readConfig } from './config.js';
import { TimedTestsController } from './timed-tests.controller.js';
import { TimedTestsService } from './timed-tests.service.js';

@Module({
  controllers: [ApiController, TimedTestsController, AuthController],
  providers: [ApiService, Database, TimedTestsService, AuthService],
})
class ApiModule {}

export async function createApp(options: { logger?: false } = {}) {
  const config = readConfig();
  const app = await NestFactory.create(ApiModule, { bodyParser: false, ...options });
  app.setGlobalPrefix('api');
  // Railway terminates TLS at its single trusted ingress hop.
  if (process.env['NODE_ENV'] === 'production')
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (request.path === '/api' || request.path.startsWith('/api/'))
      response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    // Apple's cross-site form POST is authenticated by a one-use, browser-bound
    // state cookie and verified identity token; it cannot pass the JSON CSRF gate.
    const appleCallback = request.method === 'POST' && request.path === '/api/auth/apple/callback';
    if (appleCallback) {
      if (
        !request.is('application/x-www-form-urlencoded') ||
        (request.headers.origin && request.headers.origin !== 'https://appleid.apple.com')
      ) {
        response.status(403).json({ message: 'Invalid identity callback' });
        return;
      }
    } else if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      if (!config.webOrigins.includes(request.headers.origin ?? '')) {
        response.status(403).json({ message: 'Untrusted request origin' });
        return;
      }
      if (!request.is('application/json')) {
        response.status(415).json({ message: 'Content-Type must be application/json' });
        return;
      }
    }
    next();
  });
  app.use(
    '/api/auth/apple/callback',
    express.urlencoded({ extended: false, limit: '16kb', parameterLimit: 10 }),
  );
  app.use(express.json({ limit: '128kb', strict: true }));
  app.enableShutdownHooks();
  return app;
}
