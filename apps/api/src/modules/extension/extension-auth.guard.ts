import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';

@Injectable()
export class ExtensionAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.JOBCOPILOT_EXTENSION_TOKEN?.trim();
    if (!expected) {
      throw new UnauthorizedException(
        'JOBCOPILOT_EXTENSION_TOKEN is not configured on the API',
      );
    }

    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers.authorization ?? '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() ?? '';
    if (!token || token !== expected) {
      throw new UnauthorizedException('Invalid extension token');
    }
    return true;
  }
}
