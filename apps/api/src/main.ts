import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import { API_SECRET_HEADER } from './common/api-secret.guard';

export function resolveAllowedOrigins(): string[] {
  const defaults = ['http://localhost:3000', 'http://127.0.0.1:3000'];
  const fromEnv = [
    ...(process.env.CORS_ALLOWED_ORIGINS?.split(',') ?? []),
    process.env.EXTENSION_ORIGIN ?? '',
  ]
    .map((origin) => origin.trim())
    .filter(Boolean);

  return [...new Set([...defaults, ...fromEnv])];
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(json({ limit: '2mb' }));
  app.use(urlencoded({ limit: '2mb', extended: true }));

  const allowedOrigins = resolveAllowedOrigins();
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} is not allowed by CORS`), false);
    },
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      API_SECRET_HEADER,
    ],
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));

  const host = process.env.API_HOST?.trim() || '127.0.0.1';
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port, host);
  console.log(`API is running on http://${host}:${port}`);
}
bootstrap();
