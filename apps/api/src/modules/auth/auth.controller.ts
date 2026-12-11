import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response, CookieOptions } from 'express';
import {
  LoginInput,
  loginSchema,
  RefreshTokenInput,
  refreshTokenSchema,
  RegisterInput,
  registerSchema,
} from '@resqnet/validation';
import { AuthSessionResponseDto } from '@resqnet/shared-types';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser, AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { AuthService, RequestClientContext } from './auth.service';

const REFRESH_COOKIE_NAME = 'resqnet_refresh_token';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new citizen or volunteer account' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: RequestWithMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.register(body, this.extractContext(req));
    return this.sendSessionWithCookie(req, res, session);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({ summary: 'Authenticate and receive access + rotating refresh token' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: RequestWithMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.login(body, this.extractContext(req));
    return this.sendSessionWithCookie(req, res, session);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token and issue a new access token' })
  async refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
    @Req() req: RequestWithMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const rawRefreshToken =
      body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    const session = await this.authService.refresh(
      rawRefreshToken,
      this.extractContext(req),
    );
    return this.sendSessionWithCookie(req, res, session);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiOperation({ summary: 'Revoke active refresh token family and clear session cookie' })
  async logout(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @Req() req: RequestWithMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefreshToken =
      body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    res.clearCookie(REFRESH_COOKIE_NAME, this.getBaseCookieOptions());
    return this.authService.logout(rawRefreshToken, user?.userId, this.extractContext(req));
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post('logout-all')
  @ApiOperation({ summary: 'Revoke all refresh token sessions for the current user' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: RequestWithMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.clearCookie(REFRESH_COOKIE_NAME, this.getBaseCookieOptions());
    return this.authService.logoutAll(user.userId, this.extractContext(req));
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile, roles, and permissions' })
  getMe(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.authService.getMe(user.userId);
  }

  private getBaseCookieOptions(): CookieOptions {
    const isSecure = this.configService.get<boolean>('COOKIE_SECURE', false);
    const configuredSameSite = this.configService.get<'lax' | 'strict' | 'none'>(
      'COOKIE_SAME_SITE',
    );
    const sameSite = configuredSameSite ?? (isSecure ? 'none' : 'lax');
    const domain = this.configService.get<string>('COOKIE_DOMAIN')?.trim() || undefined;

    return {
      httpOnly: true,
      secure: isSecure || sameSite === 'none',
      sameSite,
      path: '/',
      ...(domain ? { domain } : {}),
    };
  }

  private sendSessionWithCookie(
    req: Request,
    res: Response,
    session: AuthSessionResponseDto & { refreshToken: string },
  ): AuthSessionResponseDto {
    const isMobileClient = req.headers['x-client-type'] === 'mobile';

    res.cookie(REFRESH_COOKIE_NAME, session.refreshToken, {
      ...this.getBaseCookieOptions(),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    if (isMobileClient) {
      return session;
    }

    const { refreshToken: _omit, ...webSafeSession } = session;
    return webSafeSession;
  }

  private extractContext(req: RequestWithMeta): RequestClientContext {
    return {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    };
  }
}
